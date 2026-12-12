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
import { chmodSync, existsSync, rmSync, statSync } from "node:fs";
import { connect, createServer, type Server, type Socket } from "node:net";
import type {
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
