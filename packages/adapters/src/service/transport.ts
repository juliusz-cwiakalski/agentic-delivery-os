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
import { chmodSync, closeSync, existsSync, openSync, readSync, rmSync, statSync } from "node:fs";
import { connect, createServer, type Server, type Socket } from "node:net";
import { spawnSync } from "node:child_process";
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
): string => {
  const base = process.execPath.split("/").pop() ?? "";
  if (base === "bun" || base === "node") return process.execPath;
  const fromEntry = runtimeFromEntry(daemonEntry, environment);
  if (fromEntry !== undefined) return fromEntry;
  const found = executableOnPath("bun", environment) ?? executableOnPath("node", environment);
  if (found !== undefined) return found;
  throw { code: "state.service.unavailable", detail: "no-request-runtime" } as const;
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
      const runtime = requestRuntime(environment, options.daemonEntry);
      const hello = _input.hello;
      const request = _input.request;
      const payload = new Uint8Array(hello.length + request.length);
      payload.set(hello, 0);
      payload.set(request, hello.length);
      const result = spawnSync(runtime, ["-e", CLIENT_EXCHANGE_SCRIPT], {
        input: payload,
        env: { ...environment, STATE_SERVICE_SOCKET: options.socketPath },
        maxBuffer: 32 * 1024 * 1024,
        timeout: options.timeoutMs ?? 10_000,
      });
      if (result.error !== undefined || result.status !== 0) {
        throw { code: "state.service.unavailable", detail: "socket-unreachable" } as const;
      }
      const frames = splitFrames(new Uint8Array(result.stdout));
      if (frames.length < 2) {
        throw { code: "state.service.unavailable", detail: "incomplete-reply" } as const;
      }
      return [frames[0] as Uint8Array, frames[1] as Uint8Array];
    },
  };
};
