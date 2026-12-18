/**
 * The local-only unix socket transport for the state service (GH-489 API-3,
 * DEC-02; AC-08, AC-13).
 *
 * Binds `<host root>/state-service.sock` only after verifying the 0700 host
 * root, applies 0600 to the socket, refuses a socket path outside the root, and
 * removes a stale socket file only when the caller owns the service lock. There
 * is no TCP or abstract-namespace listener: the connection is a raw byte pipe and
 * the length-prefixed JSON framing lives in the core codec.
 *
 * This subpath imports `@delivery-os/core/contracts` only.
 */
import { spawnSync } from "node:child_process";
import { chmodSync, closeSync, existsSync, openSync, readSync, rmSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { connect, createServer, type Server, type Socket } from "node:net";
import type {
  StateServiceClientExchange,
  StateServiceClientTransportPort,
  StateServiceConnectionPort,
  StateServiceTransportPort,
} from "@delivery-os/core/contracts";

export type NodeServiceTransportOptions = {
  /** The verified 0700 host root the socket must stay inside. */
  readonly root: string;
  readonly socketPath: string;
  /** True only when this process owns the single-instance service lock. */
  readonly lockOwned?: () => boolean;
};

const isInside = (path: string, directory: string): boolean =>
  path === directory || path.startsWith(`${directory.replace(/\/+$/u, "")}/`);

const verifyRoot = (root: string): void => {
  if (!existsSync(root)) {
    throw { code: "state.store.unknown", detail: "host-root-missing" } as const;
  }
  const mode = statSync(root).mode & 0o777;
  if ((mode & 0o077) !== 0) {
    throw { code: "state.permission.denied", detail: "host-root-not-private" } as const;
  }
};

const connectionFrom = (socket: Socket, id: string): StateServiceConnectionPort => ({
  id,
  write: (bytes) => {
    if (!socket.destroyed) socket.write(bytes);
  },
  onBytes: (handler) => {
    socket.on("data", (chunk: Buffer) => handler(new Uint8Array(chunk)));
  },
  onClose: (handler) => {
    socket.once("close", handler);
    socket.once("error", handler);
  },
  close: () => socket.destroy(),
});

const socketIdFactory = (): (() => string) => {
  let counter = 0;
  return () => {
    counter += 1;
    return `service-${counter}`;
  };
};

/** Create the node transport over the verified host root. */
export const createNodeServiceTransport = (
  options: NodeServiceTransportOptions,
): StateServiceTransportPort => {
  if (!isInside(options.socketPath, options.root)) {
    throw { code: "config.value.invalid", detail: "socket-outside-state-directory" } as const;
  }
  const nextId = socketIdFactory();
  let server: Server | undefined;
  return {
    listen: async (onConnection) => {
      verifyRoot(options.root);
      if (existsSync(options.socketPath)) {
        if (options.lockOwned?.() !== true) {
          throw { code: "state.lock.busy", detail: "socket-in-use" } as const;
        }
        rmSync(options.socketPath, { force: true });
      }
      server = createServer((socket) => onConnection(connectionFrom(socket, nextId())));
      await new Promise<void>((resolve, reject) => {
        server?.once("error", reject);
        server?.listen(options.socketPath, () => resolve());
      });
      chmodSync(options.socketPath, 0o600);
    },
    connect: async () =>
      new Promise<StateServiceConnectionPort>((resolve, reject) => {
        const socket = connect(options.socketPath);
        socket.once("error", reject);
        socket.once("connect", () => resolve(connectionFrom(socket, nextId())));
      }),
    close: () =>
      new Promise<void>((resolve) => {
        server?.close(() => resolve());
        server = undefined;
      }),
  };
};

/**
 * The synchronous client bridge for the resident state service (GH-489 API-4;
 * AC-06, AC-14). The core client owns the codec, the hello negotiation and the
 * request ids; this adapter owns one local connection per exchange. A short-lived
 * child reads the two encoded frames on stdin, writes them to the local-only
 * socket, and returns the two reply frames; the parent blocks on `spawnSync`, so
 * the synchronous `StateStorePort` surface is preserved with no TCP, no shell,
 * and no second writer.
 *
 * The child runtime is the invoking Bun/Node executable when it is one, and the
 * first `bun`/`node` on PATH otherwise; with neither, the transport refuses
 * `state.service.unavailable` rather than silently falling back.
 */
const CLIENT_EXCHANGE_SCRIPT = `
const net = require("node:net");
const path = process.env.STATE_SERVICE_SOCKET;
if (!path) process.exit(5);
const timer = setTimeout(() => process.exit(4), 10000);
process.stdout.on("error", () => process.exit(2));
const chunks = [];
process.stdin.on("data", (chunk) => chunks.push(chunk));
process.stdin.on("end", () => {
  const payload = Buffer.concat(chunks);
  let buffer = Buffer.alloc(0);
  const output = [];
  let finished = false;
  const socket = net.connect(path);
  socket.on("connect", () => socket.write(payload));
  socket.on("data", (chunk) => {
    if (finished) return;
    buffer = Buffer.concat([buffer, chunk]);
    for (;;) {
      if (buffer.length < 4) return;
      const declared = buffer.readUInt32BE(0);
      if (buffer.length < 4 + declared) return;
      output.push(buffer.subarray(0, 4 + declared));
      buffer = buffer.subarray(4 + declared);
      if (output.length === 2) {
        finished = true;
        clearTimeout(timer);
        socket.destroy();
        process.stdout.end(Buffer.concat(output));
        return;
      }
    }
  });
  socket.on("error", () => {
    if (!finished) process.exit(3);
  });
});
`;

const executableOnPath = (
  name: string,
  environment: Readonly<Record<string, string | undefined>>,
): string | undefined => {
  const pathValue = environment.PATH;
  if (typeof pathValue !== "string" || pathValue.length === 0) return undefined;
  for (const directory of pathValue.split(":")) {
    if (directory.length === 0) continue;
    const candidate = `${directory}/${name}`;
    try {
      if (statSync(candidate).isFile()) return candidate;
    } catch {
      // Keep scanning the declared PATH.
    }
  }
  return undefined;
};

const runtimeFromEntry = (
  entry: string | undefined,
  environment: Readonly<Record<string, string | undefined>>,
): string | undefined => {
  if (entry === undefined || entry.length === 0) return undefined;
  try {
    const fd = openSync(entry, "r");
    const buffer = Buffer.alloc(256);
    let bytes = 0;
    try {
      bytes = readSync(fd, buffer, 0, buffer.length, 0);
    } finally {
      closeSync(fd);
    }
    const text = buffer.subarray(0, bytes).toString("utf8");
    if (!text.startsWith("#!")) return undefined;
    const line = text.slice(2).split(/\r?\n/u)[0]?.trim() ?? "";
    if (line.length === 0) return undefined;
    const parts = line.split(/\s+/u);
    const interpreter = parts[0];
    if (interpreter === undefined) return undefined;
    if (interpreter === "/usr/bin/env") {
      const name = parts.slice(1).find((part) => !part.startsWith("-"));
      return name === undefined ? undefined : executableOnPath(name, environment);
    }
    return existsSync(interpreter) ? interpreter : undefined;
  } catch {
    return undefined;
  }
};

const requestRuntime = (
  environment: Readonly<Record<string, string | undefined>>,
  daemonEntry?: string,
): {
  readonly command: string;
  readonly environment: Readonly<Record<string, string | undefined>>;
} => {
  const base = process.execPath.split("/").pop() ?? "";
  if (base === "bun" || base === "node") {
    return { command: process.execPath, environment };
  }
  const runtimeVersions = process.versions as { readonly bun?: string };
  if (typeof runtimeVersions.bun === "string") {
    // A Bun-compiled artifact (or a renamed Bun runtime) is its own request
    // runtime: BUN_BE_BUN makes the binary answer as the Bun CLI, so no bun or
    // node need exist on PATH (GH-542 RFIND-40).
    return {
      command: process.execPath,
      environment: { ...environment, BUN_BE_BUN: "1" },
    };
  }
  const fromEntry = runtimeFromEntry(daemonEntry, environment);
  if (fromEntry !== undefined) return { command: fromEntry, environment };
  const found = executableOnPath("bun", environment) ?? executableOnPath("node", environment);
  if (found !== undefined) return { command: found, environment };
  throw { code: "state.service.unavailable", detail: "no-request-runtime" } as const;
};

type BunFfiSymbols = {
  readonly socket: (domain: number, type: number, protocol: number) => number;
  readonly connect: (descriptor: number, address: unknown, length: number) => number;
  readonly write: (descriptor: number, buffer: unknown, count: number) => number;
  readonly read: (descriptor: number, buffer: unknown, count: number) => number;
  readonly close: (descriptor: number) => number;
  readonly poll: (descriptors: unknown, count: number, timeoutMs: number) => number;
  readonly open: (path: unknown, flags: number, mode: number) => number;
};

type BunFfi = {
  readonly dlopen: (
    library: string,
    symbols: Readonly<
      Record<string, { readonly args: readonly unknown[]; readonly returns: unknown }>
    >,
  ) => { readonly symbols: BunFfiSymbols };
  readonly ptr: (value: Uint8Array) => unknown;
  readonly FFIType: { readonly i32: unknown; readonly ptr: unknown };
};

let cachedFfi: BunFfi | null | undefined;
const loadBunFfi = (): BunFfi | undefined => {
  if (cachedFfi !== undefined) return cachedFfi ?? undefined;
  if (process.platform !== "linux") {
    cachedFfi = null;
    return undefined;
  }
  try {
    const loader = createRequire(import.meta.url);
    const loaded: unknown = loader("bun:ffi");
    if (typeof loaded !== "object" || loaded === null) {
      cachedFfi = null;
      return undefined;
    }
    const candidate = loaded as Partial<BunFfi>;
    if (
      typeof candidate.dlopen !== "function" ||
      typeof candidate.ptr !== "function" ||
      typeof candidate.FFIType !== "object" ||
      candidate.FFIType === null
    ) {
      cachedFfi = null;
      return undefined;
    }
    cachedFfi = candidate as BunFfi;
    return cachedFfi;
  } catch {
    cachedFfi = null;
    return undefined;
  }
};

let cachedLibc: { readonly ffi: BunFfi; readonly symbols: BunFfiSymbols } | null | undefined;
const loadLibc = (): { readonly ffi: BunFfi; readonly symbols: BunFfiSymbols } | undefined => {
  if (cachedLibc !== undefined) return cachedLibc ?? undefined;
  const ffi = loadBunFfi();
  if (ffi === undefined) {
    cachedLibc = null;
    return undefined;
  }
  try {
    const opened = ffi.dlopen("libc.so.6", {
      socket: {
        args: [ffi.FFIType.i32, ffi.FFIType.i32, ffi.FFIType.i32],
        returns: ffi.FFIType.i32,
      },
      connect: {
        args: [ffi.FFIType.i32, ffi.FFIType.ptr, ffi.FFIType.i32],
        returns: ffi.FFIType.i32,
      },
      write: {
        args: [ffi.FFIType.i32, ffi.FFIType.ptr, ffi.FFIType.i32],
        returns: ffi.FFIType.i32,
      },
      read: {
        args: [ffi.FFIType.i32, ffi.FFIType.ptr, ffi.FFIType.i32],
        returns: ffi.FFIType.i32,
      },
      close: { args: [ffi.FFIType.i32], returns: ffi.FFIType.i32 },
      poll: {
        args: [ffi.FFIType.ptr, ffi.FFIType.i32, ffi.FFIType.i32],
        returns: ffi.FFIType.i32,
      },
      open: {
        args: [ffi.FFIType.ptr, ffi.FFIType.i32, ffi.FFIType.i32],
        returns: ffi.FFIType.i32,
      },
    });
    cachedLibc = { ffi, symbols: opened.symbols };
    return cachedLibc;
  } catch {
    cachedLibc = null;
    return undefined;
  }
};

const serviceUnavailable = (
  detail: "socket-unreachable" | "incomplete-reply" | "no-request-runtime",
): never => {
  throw { code: "state.service.unavailable", detail } as const;
};

const AF_UNIX = 1;
const SOCK_STREAM = 1;
const POLLIN = 1;
const O_RDONLY_DIRECTORY_CLOEXEC = 0x90000;
const UNIX_SOCKET_PATH_MAX = 107;
const MAX_FRAME_BYTES = 32 * 1024 * 1024;

/**
 * The synchronous in-process exchange over the local socket (GH-542 RFIND-40):
 * libc supplies the blocking connect/write/poll/read on one local socket, so no
 * child runtime or PATH entry is consulted. Returns undefined when no in-process
 * facility is available (a non-Bun host), where the caller falls back to the
 * declared spawn bridge.
 */
const exchangeInProcess = (
  socketPath: string,
  payload: Uint8Array,
  timeoutMs: number,
): readonly Uint8Array[] | undefined => {
  const libc = loadLibc();
  if (libc === undefined) return undefined;
  const { ffi, symbols } = libc;
  const descriptor = symbols.socket(AF_UNIX, SOCK_STREAM, 0);
  if (descriptor < 0) return serviceUnavailable("socket-unreachable");
  let directoryDescriptor = -1;
  try {
    let connectPath = socketPath;
    let pathBytes = new TextEncoder().encode(connectPath);
    if (pathBytes.length > UNIX_SOCKET_PATH_MAX) {
      const separator = socketPath.lastIndexOf("/");
      if (separator < 0) return serviceUnavailable("socket-unreachable");
      const directory = socketPath.slice(0, separator) || "/";
      const base = socketPath.slice(separator + 1);
      if (base.length === 0) return serviceUnavailable("socket-unreachable");
      const directoryBytes = new TextEncoder().encode(`${directory}\0`);
      directoryDescriptor = symbols.open(ffi.ptr(directoryBytes), O_RDONLY_DIRECTORY_CLOEXEC, 0);
      if (directoryDescriptor < 0) return serviceUnavailable("socket-unreachable");
      connectPath = `/proc/self/fd/${String(directoryDescriptor)}/${base}`;
      pathBytes = new TextEncoder().encode(connectPath);
      if (pathBytes.length > UNIX_SOCKET_PATH_MAX) return serviceUnavailable("socket-unreachable");
    }
    const address = new Uint8Array(110);
    address[0] = AF_UNIX;
    address[1] = 0;
    address.set(pathBytes, 2);
    const connected = symbols.connect(descriptor, ffi.ptr(address), 2 + pathBytes.length + 1);
    if (directoryDescriptor >= 0) {
      symbols.close(directoryDescriptor);
      directoryDescriptor = -1;
    }
    if (connected !== 0) return serviceUnavailable("socket-unreachable");
    let written = 0;
    while (written < payload.length) {
      const count = symbols.write(
        descriptor,
        ffi.ptr(payload.subarray(written)),
        payload.length - written,
      );
      if (count <= 0) return serviceUnavailable("socket-unreachable");
      written += count;
    }
    const deadline = Date.now() + timeoutMs;
    let pending = new Uint8Array(0);
    const frames: Uint8Array[] = [];
    const pollDescriptor = new Uint8Array(8);
    const pollView = new DataView(pollDescriptor.buffer);
    pollView.setInt32(0, descriptor, true);
    pollView.setInt16(4, POLLIN, true);
    const scratch = new Uint8Array(65_536);
    while (frames.length < 2) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) return serviceUnavailable("socket-unreachable");
      const polled = symbols.poll(ffi.ptr(pollDescriptor), 1, Math.min(remaining, 2_147_483_647));
      if (polled <= 0) return serviceUnavailable("socket-unreachable");
      const count = symbols.read(descriptor, ffi.ptr(scratch), scratch.length);
      if (count < 0) return serviceUnavailable("socket-unreachable");
      if (count === 0) break;
      const chunk = scratch.slice(0, count);
      const merged = new Uint8Array(pending.length + chunk.length);
      merged.set(pending, 0);
      merged.set(chunk, pending.length);
      pending = merged;
      let offset = 0;
      while (offset + 4 <= pending.length) {
        const declared = new DataView(pending.buffer, pending.byteOffset + offset, 4).getUint32(
          0,
          false,
        );
        if (declared > MAX_FRAME_BYTES) return serviceUnavailable("incomplete-reply");
        const end = offset + 4 + declared;
        if (end > pending.length) break;
        frames.push(pending.slice(offset, end));
        offset = end;
      }
      pending = pending.slice(offset);
    }
    if (frames.length < 2) return serviceUnavailable("incomplete-reply");
    return frames;
  } finally {
    if (directoryDescriptor >= 0) symbols.close(directoryDescriptor);
    symbols.close(descriptor);
  }
};

/** Split the child's concatenated reply frames by their declared lengths. */
const splitFrames = (bytes: Uint8Array): readonly Uint8Array[] => {
  const frames: Uint8Array[] = [];
  let offset = 0;
  while (offset + 4 <= bytes.length) {
    const view = new DataView(bytes.buffer, bytes.byteOffset + offset, 4);
    const declared = view.getUint32(0, false);
    const end = offset + 4 + declared;
    if (end > bytes.length) break;
    frames.push(bytes.slice(offset, end));
    offset = end;
  }
  return frames;
};

export type NodeServiceClientTransportOptions = {
  /** The verified 0700 host root the socket must stay inside. */
  readonly root: string;
  readonly socketPath: string;
  /** The composition-injected environment; no ambient read exists here. */
  readonly environment?: Readonly<Record<string, string | undefined>>;
  /** The daemon entry whose shebang may name the request runtime. */
  readonly daemonEntry?: string;
  /** A bounded wait for one exchange; the parent blocks synchronously. */
  readonly timeoutMs?: number;
};

/** Create the synchronous local client transport over the service socket. */
export const createNodeServiceClientTransport = (
  options: NodeServiceClientTransportOptions,
): StateServiceClientTransportPort => {
  if (!isInside(options.socketPath, options.root)) {
    throw { code: "config.value.invalid", detail: "socket-outside-state-directory" } as const;
  }
  const environment = options.environment ?? {};
  return {
    exchange: (_input: StateServiceClientExchange): readonly Uint8Array[] => {
      const hello = _input.hello;
      const request = _input.request;
      const payload = new Uint8Array(hello.length + request.length);
      payload.set(hello, 0);
      payload.set(request, hello.length);
      const timeoutMs = options.timeoutMs ?? 10_000;
      const inProcess = exchangeInProcess(options.socketPath, payload, timeoutMs);
      if (inProcess !== undefined) return inProcess;
      const runtime = requestRuntime(environment, options.daemonEntry);
      const result = spawnSync(runtime.command, ["-e", CLIENT_EXCHANGE_SCRIPT], {
        input: payload,
        env: {
          ...runtime.environment,
          STATE_SERVICE_SOCKET: options.socketPath,
        },
        maxBuffer: MAX_FRAME_BYTES,
        timeout: timeoutMs,
      });
      if (result.error !== undefined || result.status !== 0) {
        return serviceUnavailable("socket-unreachable");
      }
      const frames = splitFrames(new Uint8Array(result.stdout));
      if (frames.length < 2) {
        return serviceUnavailable("incomplete-reply");
      }
      return [frames[0] as Uint8Array, frames[1] as Uint8Array];
    },
  };
};
