/**
 * GH-602 discovery probe: can a compiled binary send READY=1 and WATCHDOG=1
 * to the unix datagram socket named in NOTIFY_SOCKET?
 *
 * The probe binds its own local abstract unix datagram test socket (no live
 * service manager is required), sets NOTIFY_SOCKET to that address, and tries
 * three means from the same compiled binary:
 *   1. the runtime datagram socket (node:dgram),
 *   2. a libc foreign function call (socket/connect/write via bun:ffi),
 *   3. spawning `systemd-notify --no-block <message>`.
 *
 * It records per means and per message whether the datagram arrived, the exact
 * error when a means fails, and the measured cost per message for each working
 * means. This is a throwaway discovery probe: no production code imports it.
 */

import { dlopen, FFIType, ptr } from "bun:ffi";
import { createSocket } from "node:dgram";
import { accessSync, constants as fsConstants, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

type Libc = {
  readonly socket: (domain: number, type: number, protocol: number) => number;
  readonly connect: (fd: number, address: unknown, length: number) => number;
  readonly bind: (fd: number, address: unknown, length: number) => number;
  readonly write: (fd: number, buffer: unknown, count: number) => number;
  readonly read: (fd: number, buffer: unknown, count: number) => number;
  readonly poll: (descriptors: unknown, count: number, timeoutMs: number) => number;
  readonly close: (fd: number) => number;
};

let cachedLibc: Libc | undefined;
const libc = (): Libc => {
  if (cachedLibc !== undefined) return cachedLibc;
  const opened = dlopen("libc.so.6", {
    socket: { args: [FFIType.i32, FFIType.i32, FFIType.i32], returns: FFIType.i32 },
    connect: { args: [FFIType.i32, FFIType.ptr, FFIType.i32], returns: FFIType.i32 },
    bind: { args: [FFIType.i32, FFIType.ptr, FFIType.i32], returns: FFIType.i32 },
    write: { args: [FFIType.i32, FFIType.ptr, FFIType.i32], returns: FFIType.i32 },
    read: { args: [FFIType.i32, FFIType.ptr, FFIType.i32], returns: FFIType.i32 },
    poll: { args: [FFIType.ptr, FFIType.i32, FFIType.i32], returns: FFIType.i32 },
    close: { args: [FFIType.i32], returns: FFIType.i32 },
  });
  cachedLibc = opened.symbols as unknown as Libc;
  return cachedLibc;
};

const AF_UNIX = 1;
const SOCK_DGRAM = 2;
const POLLIN = 1;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

type UnixAddress = { readonly bytes: Uint8Array; readonly length: number };

const unixSockaddr = (address: string): UnixAddress => {
  const bytes = new Uint8Array(110);
  bytes[0] = AF_UNIX;
  bytes[1] = 0;
  if (address.startsWith("@")) {
    const name = encoder.encode(address.slice(1));
    bytes[2] = 0;
    bytes.set(name, 3);
    return { bytes, length: 3 + name.length };
  }
  const name = encoder.encode(address);
  bytes.set(name, 2);
  return { bytes, length: 2 + name.length + 1 };
};

const errorMessage = (error: unknown): string => {
  if (error instanceof Error) {
    const code = (error as { readonly code?: unknown }).code;
    return code === undefined ? error.message : `${error.message} (${String(code)})`;
  }
  return String(error);
};

const pollReadable = (fd: number, timeoutMs: number): boolean => {
  const descriptors = new Uint8Array(8);
  const view = new DataView(descriptors.buffer);
  view.setInt32(0, fd, true);
  view.setInt16(4, POLLIN, true);
  return libc().poll(ptr(descriptors), 1, timeoutMs) > 0;
};

const bindDatagramReceiver = (address: string): number => {
  const target = unixSockaddr(address);
  const fd = libc().socket(AF_UNIX, SOCK_DGRAM, 0);
  if (fd < 0) throw new Error("socket() failed");
  if (libc().bind(fd, ptr(target.bytes), target.length) !== 0) {
    libc().close(fd);
    throw new Error("bind() failed");
  }
  return fd;
};

const readDatagrams = (fd: number, timeoutMs: number): readonly string[] => {
  const messages: string[] = [];
  const buffer = new Uint8Array(4096);
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    if (!pollReadable(fd, Math.min(remaining, 1000))) break;
    const count = libc().read(fd, ptr(buffer), buffer.length);
    if (count <= 0) break;
    messages.push(decoder.decode(buffer.slice(0, count)));
  }
  return messages;
};

const drainDatagrams = (fd: number): void => {
  const buffer = new Uint8Array(4096);
  while (pollReadable(fd, 0)) {
    const count = libc().read(fd, ptr(buffer), buffer.length);
    if (count <= 0) break;
  }
};

type SendAttempt = {
  readonly ok: boolean;
  readonly error?: string;
};

const sendViaRuntimeDatagramSocket = (message: string, address: string): SendAttempt => {
  let socket: ReturnType<typeof createSocket> | undefined;
  try {
    // The runtime datagram socket module is asked for a unix datagram socket.
    socket = createSocket("unix_dgram" as never);
    // Some runtime may create the socket; attempt a connect/send path if it did.
    const sender = socket as unknown as {
      connect?: (path: string, callback?: () => void) => void;
      send?: (payload: string, callback?: (error: Error | null) => void) => void;
      close?: () => void;
    };
    if (typeof sender.connect !== "function" || typeof sender.send !== "function") {
      return { ok: false, error: "runtime socket lacks unix datagram send capability" };
    }
    let sendError: Error | null | undefined;
    sender.connect(address);
    sender.send(message, (error) => {
      sendError = error;
    });
    sender.close?.();
    return sendError ? { ok: false, error: errorMessage(sendError) } : { ok: true };
  } catch (error) {
    try {
      socket?.close();
    } catch {
      // ignore close failure on the unsupported socket
    }
    return { ok: false, error: errorMessage(error) };
  }
};

const sendViaFfi = (message: string, address: string): SendAttempt => {
  let fd = -1;
  try {
    const target = unixSockaddr(address);
    const bytes = encoder.encode(message);
    fd = libc().socket(AF_UNIX, SOCK_DGRAM, 0);
    if (fd < 0) return { ok: false, error: "socket() returned a negative descriptor" };
    const connected = libc().connect(fd, ptr(target.bytes), target.length);
    if (connected !== 0) {
      return { ok: false, error: `connect() returned ${String(connected)}` };
    }
    const written = libc().write(fd, ptr(bytes), bytes.length);
    if (written !== bytes.length) {
      return {
        ok: false,
        error: `write() returned ${String(written)} for ${String(bytes.length)} bytes`,
      };
    }
    return { ok: true };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  } finally {
    if (fd >= 0) libc().close(fd);
  }
};

const systemdNotifyPresence = (): {
  readonly present: boolean;
  readonly pathExecutable: boolean;
  readonly version: string | null;
} => {
  const found = Bun.which("systemd-notify");
  let pathExecutable = false;
  if (found !== null) {
    try {
      pathExecutable = statSync(found).isFile();
      accessSync(found, fsConstants.X_OK);
    } catch {
      pathExecutable = false;
    }
  }
  const pathEntries = (process.env.PATH ?? "").split(":").filter((entry) => entry.length > 0);
  let scanned = false;
  for (const entry of pathEntries) {
    try {
      const candidate = join(entry, "systemd-notify");
      accessSync(candidate, fsConstants.X_OK);
      scanned = true;
    } catch {
      // not present in this PATH entry
    }
  }
  let version: string | null = null;
  if (found !== null) {
    try {
      const result = Bun.spawnSync([found, "--version"], {
        stdout: "pipe",
        stderr: "pipe",
        timeout: 2000,
      });
      const text =
        result.exitCode === 0
          ? decoder.decode(result.stdout).trim()
          : `${decoder.decode(result.stderr).trim()} (exit ${String(result.exitCode)})`;
      version = text.length > 0 ? (text.split("\n")[0] ?? null) : null;
    } catch (error) {
      version = `error: ${errorMessage(error)}`;
    }
  }
  return { present: found !== null || scanned, pathExecutable, version };
};

const sendViaSystemdNotify = (
  message: string,
  notifySocket: string,
): SendAttempt & { readonly durationMs: number } => {
  const start = performance.now();
  try {
    const result = Bun.spawnSync(["systemd-notify", "--no-block", message], {
      env: { ...process.env, NOTIFY_SOCKET: notifySocket },
      stdout: "pipe",
      stderr: "pipe",
      timeout: 5000,
    });
    const durationMs = performance.now() - start;
    if (result.exitCode !== 0) {
      const stderr = decoder.decode(result.stderr).trim();
      const stdout = decoder.decode(result.stdout).trim();
      return {
        ok: false,
        error: `exit ${String(result.exitCode)}: ${
          stderr.length > 0 ? stderr : stdout.length > 0 ? stdout : "no stderr"
        }`,
        durationMs,
      };
    }
    return { ok: true, durationMs };
  } catch (error) {
    return { ok: false, error: errorMessage(error), durationMs: performance.now() - start };
  }
};

const quantile = (values: readonly number[], q: number): number => {
  if (values.length === 0) return Number.NaN;
  const sorted = [...values].sort((left, right) => left - right);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1));
  return sorted[index] as number;
};

const summarize = (values: readonly number[]): Record<string, number> => {
  const sorted = [...values].sort((left, right) => left - right);
  return {
    count: values.length,
    p50: quantile(sorted, 0.5),
    p95: quantile(sorted, 0.95),
    min: sorted[0] ?? Number.NaN,
    max: sorted[sorted.length - 1] ?? Number.NaN,
  };
};

const hostFacts = (): Record<string, unknown> => {
  let cpuModel = "unknown";
  try {
    const match = /^model name\s*:\s*(.+)$/mu.exec(readFileSync("/proc/cpuinfo", "utf8"));
    if (match !== null) cpuModel = (match[1] as string).trim();
  } catch {
    // fallback
  }
  let memoryBytes = 0;
  try {
    const match = /^MemTotal:\s+(\d+)\s+kB$/mu.exec(readFileSync("/proc/meminfo", "utf8"));
    if (match !== null) memoryBytes = Number(match[1]) * 1024;
  } catch {
    // fallback
  }
  let kernel = "unknown";
  try {
    kernel = readFileSync("/proc/sys/kernel/osrelease", "utf8").trim();
  } catch {
    // fallback
  }
  return {
    os: process.platform,
    arch: process.arch,
    kernel,
    cpuModel,
    memoryBytes,
    bunVersion: process.versions.bun ?? null,
  };
};

type MessageProbe = {
  readonly message: string;
  readonly means: Record<
    string,
    {
      readonly delivered: boolean;
      readonly received: readonly string[];
      readonly error?: string;
      readonly costMs?: Record<string, number>;
    }
  >;
};

const parseSamples = (argv: readonly string[]): { samples: number; warmup: number } => {
  const flag = (name: string, fallback: number): number => {
    const index = argv.indexOf(name);
    if (index < 0 || index + 1 >= argv.length) return fallback;
    const value = Number(argv[index + 1]);
    return Number.isFinite(value) && value >= 0 ? value : fallback;
  };
  return { samples: flag("--samples", 100), warmup: flag("--warmup", 10) };
};

const main = async (): Promise<number> => {
  const { samples, warmup } = parseSamples(process.argv.slice(2));
  const notifySocket = `@gh602-notify-${String(process.pid)}`;
  const receiverFd = bindDatagramReceiver(notifySocket);
  process.env.NOTIFY_SOCKET = notifySocket;
  const messages = ["READY=1", "WATCHDOG=1"] as const;
  const systemd = systemdNotifyPresence();
  const lines: string[] = [];
  const probes: MessageProbe[] = [];
  const costs: Record<string, Record<string, Record<string, number>>> = {
    ffi: {},
    systemd_notify: {},
  };

  const verifyReceived = (expected: string): readonly string[] => {
    const received: string[] = [];
    const deadline = Date.now() + 600;
    while (Date.now() < deadline) {
      const batch = readDatagrams(receiverFd, 100);
      for (const entry of batch) received.push(entry);
      if (received.includes(expected)) break;
    }
    drainDatagrams(receiverFd);
    return received;
  };

  try {
    // 1. runtime datagram socket
    const runtimeResults: Record<string, unknown> = {};
    for (const message of messages) {
      const attempt = sendViaRuntimeDatagramSocket(message, notifySocket);
      const received = attempt.ok ? verifyReceived(message) : [];
      runtimeResults[message] = {
        delivered: attempt.ok && received.includes(message),
        received,
        ...(attempt.error === undefined ? {} : { error: attempt.error }),
      };
      lines.push(
        `runtime-dgram ${message}: ${attempt.ok ? "created" : "failed"}: ${
          attempt.error ?? "sent"
        }`,
      );
    }

    // working means verification and measured cost per message
    for (const message of messages) {
      const ffiAttempt = sendViaFfi(message, notifySocket);
      const ffiReceived = ffiAttempt.ok ? verifyReceived(message) : [];
      const ffiCost: number[] = [];
      if (ffiAttempt.ok && ffiReceived.includes(message)) {
        for (let index = 0; index < warmup; index += 1) {
          sendViaFfi(message, notifySocket);
        }
        drainDatagrams(receiverFd);
        for (let index = 0; index < samples; index += 1) {
          const start = performance.now();
          const result = sendViaFfi(message, notifySocket);
          ffiCost.push(performance.now() - start);
          if (!result.ok) throw new Error(result.error ?? "ffi send failed");
        }
        drainDatagrams(receiverFd);
        costs.ffi = {
          ...costs.ffi,
          [message]: summarize(ffiCost),
        };
      }

      const systemdAttempt = sendViaSystemdNotify(message, notifySocket);
      const systemdReceived = systemdAttempt.ok ? verifyReceived(message) : [];
      const systemdCost: number[] = [];
      if (systemdAttempt.ok && systemdReceived.includes(message)) {
        for (let index = 0; index < warmup; index += 1) {
          sendViaSystemdNotify(message, notifySocket);
        }
        drainDatagrams(receiverFd);
        for (let index = 0; index < samples; index += 1) {
          const result = sendViaSystemdNotify(message, notifySocket);
          systemdCost.push(result.durationMs);
          if (!result.ok) throw new Error(result.error ?? "systemd-notify failed");
        }
        drainDatagrams(receiverFd);
        costs.systemd_notify = {
          ...costs.systemd_notify,
          [message]: summarize(systemdCost),
        };
      }
      lines.push(
        `ffi ${message}: ${ffiAttempt.ok ? "sent" : "failed"}: ${
          ffiAttempt.error ?? (ffiReceived.includes(message) ? "delivered" : "not-received")
        }`,
      );
      lines.push(
        `systemd-notify ${message}: ${systemdAttempt.ok ? "sent" : "failed"}: ${
          systemdAttempt.error ?? (systemdReceived.includes(message) ? "delivered" : "not-received")
        }`,
      );
      probes.push({
        message,
        means: {
          runtime_dgram: runtimeResults[message] as {
            readonly delivered: boolean;
            readonly received: readonly string[];
            readonly error?: string;
          },
          ffi: {
            delivered: ffiAttempt.ok && ffiReceived.includes(message),
            received: ffiReceived,
            ...(ffiAttempt.error === undefined ? {} : { error: ffiAttempt.error }),
            ...(ffiCost.length > 0 ? { costMs: summarize(ffiCost) } : {}),
          },
          systemd_notify: {
            delivered: systemdAttempt.ok && systemdReceived.includes(message),
            received: systemdReceived,
            ...(systemdAttempt.error === undefined ? {} : { error: systemdAttempt.error }),
            ...(systemdCost.length > 0 ? { costMs: summarize(systemdCost) } : {}),
          },
        },
      });
    }
  } finally {
    libc().close(receiverFd);
  }

  const output = {
    kind: "notify-probe",
    host: hostFacts(),
    notifySocket,
    receiver: "local abstract unix datagram socket bound by the probe; no live service manager",
    samples,
    warmup,
    systemdNotifyPresence: systemd,
    probes,
    costs,
    lines,
  };
  process.stdout.write(`${JSON.stringify(output)}\n`);
  return 0;
};

if (import.meta.main) {
  const exitCode = await main();
  if (exitCode !== 0) process.exitCode = exitCode;
}
