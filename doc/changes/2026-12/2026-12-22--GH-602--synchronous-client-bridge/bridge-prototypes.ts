/**
 * GH-602 throwaway prototypes for three synchronous client bridge candidates
 * against a local test daemon over a unix byte stream.
 *
 * This file is a discovery artifact in the change folder: it is never imported
 * by production code and proposes no production protocol. The framing is a
 * minimal length-prefixed JSON envelope used only by the local test daemon.
 *
 * Candidates:
 *   1. In-process Worker thread owning the connection; the main thread blocks
 *      on a SharedArrayBuffer + Atomics.wait for each exchange.
 *   2. A compiled binary re-executing itself in bridge mode, returning before
 *      the production composer runs (one persistent bridge child per command
 *      call, connected to the parent over a local control socket).
 *   3. One separate bridge child process per command call (a Bun runtime child
 *      running this file in bridge-child mode), same persistent bridge loop.
 *
 * Everything here is local-only: no credential, no real state record and no
 * secret crosses the wire. Test sockets live under the git-ignored scratch
 * directory `tmp/tmpdir/` and are given relative paths.
 */

import { dlopen, FFIType, ptr } from "bun:ffi";
import {
  accessSync,
  constants as fsConstants,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeSync,
} from "node:fs";
import { createServer, type Server, type Socket } from "node:net";
import { join } from "node:path";

export const PROTOTYPE_PROTOCOL_VERSION = "state.protocol.v1";
export const STATE_SERVICE_UNAVAILABLE_CODE = "state.service.unavailable";
export const PROTOTYPE_BUILD_ID = "gh602-bridge-prototype";
export const DEFAULT_DAEMON_SOCKET = "tmp/tmpdir/gh602-prototypes/daemon.sock";
export const SCRATCH_ROOT = "tmp/tmpdir/gh602-prototypes";
export const PROTOTYPE_SCRIPT_RELATIVE =
  "doc/changes/2026-12/2026-12-22--GH-602--synchronous-client-bridge/bridge-prototypes.ts";
export const STATUS_REPLY_PAYLOAD_BYTES = 4096;
export const EXCHANGE_TIMEOUT_MS = 10_000;

export type ClientIdentity = {
  readonly pid: number;
  readonly processStartMs: number;
  readonly buildId: string;
};

export const currentProcessIdentity = (): ClientIdentity => ({
  pid: process.pid,
  processStartMs: Math.round(performance.timeOrigin),
  buildId: PROTOTYPE_BUILD_ID,
});

export type ExchangeResult =
  | {
      readonly ok: true;
      readonly payload: Uint8Array;
      readonly requestId: number;
      readonly payloadJson: Record<string, unknown>;
    }
  | {
      readonly ok: false;
      readonly error: { readonly code: string; readonly detail: string };
    };

export const unavailable = (detail: string): ExchangeResult => ({
  ok: false,
  error: { code: STATE_SERVICE_UNAVAILABLE_CODE, detail },
});

/* --------------------------------- framing -------------------------------- */

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export const encodeFrame = (value: unknown): Uint8Array => {
  const payload = textEncoder.encode(JSON.stringify(value));
  const frame = new Uint8Array(4 + payload.length);
  new DataView(frame.buffer, frame.byteOffset, 4).setUint32(0, payload.length, false);
  frame.set(payload, 4);
  return frame;
};

export const encodeFramePayload = (payload: Uint8Array): Uint8Array => {
  const frame = new Uint8Array(4 + payload.length);
  new DataView(frame.buffer, frame.byteOffset, 4).setUint32(0, payload.length, false);
  frame.set(payload, 4);
  return frame;
};

export const buildStatusReplyPayload = (requestId: number): Uint8Array => {
  const skeleton = {
    frame: "response",
    requestId,
    ok: true,
    body: {
      operation: "status",
      root: "<state-root>",
      shardCount: 1,
      recordCount: 0,
      sequence: requestId,
      note: "gh602 synthetic status body; no real record",
      padding: "",
    },
  };
  const base = JSON.stringify(skeleton);
  const paddingLength = Math.max(0, STATUS_REPLY_PAYLOAD_BYTES - base.length);
  skeleton.body.padding = "x".repeat(paddingLength);
  return textEncoder.encode(JSON.stringify(skeleton));
};

export const buildRequestPayload = (requestId: number): Uint8Array =>
  textEncoder.encode(
    JSON.stringify({
      frame: "request",
      requestId,
      operation: "status",
      changeRef: "GH-602",
      laneId: "lane-prototype",
    }),
  );

/* ------------------------------ libc FFI I/O ------------------------------ */

type Libc = {
  readonly socket: (domain: number, type: number, protocol: number) => number;
  readonly connect: (fd: number, address: unknown, length: number) => number;
  readonly bind: (fd: number, address: unknown, length: number) => number;
  readonly listen: (fd: number, backlog: number) => number;
  readonly accept: (fd: number, address: unknown, length: unknown) => number;
  readonly write: (fd: number, buffer: unknown, count: number) => number;
  readonly read: (fd: number, buffer: unknown, count: number) => number;
  readonly poll: (descriptors: unknown, count: number, timeoutMs: number) => number;
  readonly close: (fd: number) => number;
};

let cachedLibc: Libc | undefined;
const libc = (): Libc => {
  if (cachedLibc !== undefined) return cachedLibc;
  const opened = dlopen("libc.so.6", {
    socket: {
      args: [FFIType.i32, FFIType.i32, FFIType.i32],
      returns: FFIType.i32,
    },
    connect: {
      args: [FFIType.i32, FFIType.ptr, FFIType.i32],
      returns: FFIType.i32,
    },
    bind: {
      args: [FFIType.i32, FFIType.ptr, FFIType.i32],
      returns: FFIType.i32,
    },
    listen: {
      args: [FFIType.i32, FFIType.i32],
      returns: FFIType.i32,
    },
    accept: {
      args: [FFIType.i32, FFIType.ptr, FFIType.ptr],
      returns: FFIType.i32,
    },
    write: {
      args: [FFIType.i32, FFIType.ptr, FFIType.i32],
      returns: FFIType.i32,
    },
    read: {
      args: [FFIType.i32, FFIType.ptr, FFIType.i32],
      returns: FFIType.i32,
    },
    poll: {
      args: [FFIType.ptr, FFIType.i32, FFIType.i32],
      returns: FFIType.i32,
    },
    close: {
      args: [FFIType.i32],
      returns: FFIType.i32,
    },
  });
  cachedLibc = opened.symbols as unknown as Libc;
  return cachedLibc;
};

const AF_UNIX = 1;
const SOCK_STREAM = 1;
const SOCK_DGRAM = 2;
const POLLIN = 1;

type UnixAddress = { readonly bytes: Uint8Array; readonly length: number };

export const unixSockaddr = (path: string): UnixAddress => {
  const bytes = new Uint8Array(110);
  bytes[0] = AF_UNIX;
  bytes[1] = 0;
  if (path.startsWith("@")) {
    const name = textEncoder.encode(path.slice(1));
    if (name.length > 107) throw new Error("unix abstract socket name too long");
    bytes[2] = 0;
    bytes.set(name, 3);
    return { bytes, length: 3 + name.length };
  }
  const name = textEncoder.encode(path);
  if (name.length > 107) throw new Error("unix socket path too long");
  bytes.set(name, 2);
  return { bytes, length: 2 + name.length + 1 };
};

export class BridgeEofError extends Error {}
export class BridgeTimeoutError extends Error {}

const pollReadable = (fd: number, timeoutMs: number): boolean => {
  const descriptors = new Uint8Array(8);
  const view = new DataView(descriptors.buffer);
  view.setInt32(0, fd, true);
  view.setInt16(4, POLLIN, true);
  const result = libc().poll(ptr(descriptors), 1, timeoutMs);
  return result > 0;
};

export const writeAll = (fd: number, bytes: Uint8Array): void => {
  let written = 0;
  while (written < bytes.length) {
    const count = libc().write(fd, ptr(bytes.subarray(written)), bytes.length - written);
    if (count <= 0) throw new Error(`write failed on fd ${String(fd)}`);
    written += count;
  }
};

export class FdFrameReader {
  private pending = new Uint8Array(0);
  private readonly fd: number;
  private readonly deadlineMs: number;

  constructor(fd: number, deadlineMs = EXCHANGE_TIMEOUT_MS) {
    this.fd = fd;
    this.deadlineMs = deadlineMs;
  }

  readPayload(timeoutMs = this.deadlineMs): Uint8Array {
    const deadline = Date.now() + timeoutMs;
    const scratch = new Uint8Array(65_536);
    for (;;) {
      if (this.pending.length >= 4) {
        const declared = new DataView(this.pending.buffer, this.pending.byteOffset, 4).getUint32(
          0,
          false,
        );
        if (this.pending.length >= 4 + declared) {
          const payload = this.pending.slice(4, 4 + declared);
          this.pending = this.pending.slice(4 + declared);
          return payload;
        }
      }
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw new BridgeTimeoutError("read timeout");
      if (!pollReadable(this.fd, Math.min(remaining, 2_147_483_647))) {
        throw new BridgeTimeoutError("poll timeout");
      }
      const count = libc().read(this.fd, ptr(scratch), scratch.length);
      if (count === 0) throw new BridgeEofError("eof");
      if (count < 0) throw new Error("read failed");
      const chunk = scratch.slice(0, count);
      const merged = new Uint8Array(this.pending.length + chunk.length);
      merged.set(this.pending, 0);
      merged.set(chunk, this.pending.length);
      this.pending = merged;
    }
  }
}

export const isEofError = (error: unknown): boolean => error instanceof BridgeEofError;

const connectUnixFd = (path: string): number => {
  const address = unixSockaddr(path);
  const fd = libc().socket(AF_UNIX, SOCK_STREAM, 0);
  if (fd < 0) throw new Error("socket() failed");
  const connected = libc().connect(fd, ptr(address.bytes), address.length);
  if (connected !== 0) {
    libc().close(fd);
    throw new Error("connect() failed");
  }
  return fd;
};

export const listenUnixFd = (path: string): number => {
  mkdirSync(SCRATCH_ROOT, { recursive: true });
  rmSync(path, { force: true });
  const address = unixSockaddr(path);
  const fd = libc().socket(AF_UNIX, SOCK_STREAM, 0);
  if (fd < 0) throw new Error("socket() failed");
  if (libc().bind(fd, ptr(address.bytes), address.length) !== 0) {
    libc().close(fd);
    throw new Error("bind() failed");
  }
  if (libc().listen(fd, 4) !== 0) {
    libc().close(fd);
    throw new Error("listen() failed");
  }
  return fd;
};

export const acceptUnixFd = (listenFd: number, timeoutMs = EXCHANGE_TIMEOUT_MS): number => {
  if (!pollReadable(listenFd, timeoutMs)) throw new BridgeTimeoutError("accept timeout");
  const fd = libc().accept(listenFd, null, null);
  if (fd < 0) throw new Error("accept() failed");
  return fd;
};

export const closeFd = (fd: number | undefined): void => {
  if (fd !== undefined && fd >= 0) libc().close(fd);
};

export const sendUnixDatagram = (socketPath: string, message: string): void => {
  const address = unixSockaddr(socketPath);
  const bytes = textEncoder.encode(message);
  const fd = libc().socket(AF_UNIX, SOCK_DGRAM, 0);
  if (fd < 0) throw new Error("socket() failed");
  try {
    const connected = libc().connect(fd, ptr(address.bytes), address.length);
    if (connected !== 0) throw new Error(`connect() failed (return ${String(connected)})`);
    const written = libc().write(fd, ptr(bytes), bytes.length);
    if (written !== bytes.length) {
      throw new Error(`write() failed (return ${String(written)})`);
    }
  } finally {
    libc().close(fd);
  }
};

export const bindUnixDatagramFd = (socketPath: string): number => {
  const address = unixSockaddr(socketPath);
  const fd = libc().socket(AF_UNIX, SOCK_DGRAM, 0);
  if (fd < 0) throw new Error("socket() failed");
  if (libc().bind(fd, ptr(address.bytes), address.length) !== 0) {
    libc().close(fd);
    throw new Error("bind() failed");
  }
  return fd;
};

export const readUnixDatagram = (fd: number, timeoutMs: number): string | undefined => {
  if (!pollReadable(fd, timeoutMs)) return undefined;
  const buffer = new Uint8Array(4096);
  const count = libc().read(fd, ptr(buffer), buffer.length);
  if (count <= 0) return undefined;
  return textDecoder.decode(buffer.slice(0, count));
};

export const socketWaitReadable = pollReadable;

/* -------------------------- sync unix daemon client ----------------------- */

export class SyncBridgeCore {
  private readonly socketPath: string;
  private readonly identity: ClientIdentity;
  private readonly timeoutMs: number;
  private fd: number | undefined;
  private reader: FdFrameReader | undefined;
  private nextId = 1;
  helloCount = 0;
  requestCount = 0;

  constructor(options: {
    readonly socketPath: string;
    readonly identity: ClientIdentity;
    readonly timeoutMs?: number;
  }) {
    this.socketPath = options.socketPath;
    this.identity = options.identity;
    this.timeoutMs = options.timeoutMs ?? EXCHANGE_TIMEOUT_MS;
  }

  get connected(): boolean {
    return this.fd !== undefined;
  }

  get currentNextId(): number {
    return this.nextId;
  }

  connectAndHello(): void {
    this.close();
    const fd = connectUnixFd(this.socketPath);
    this.fd = fd;
    this.reader = new FdFrameReader(fd, this.timeoutMs);
    const helloId = this.nextId;
    this.nextId += 1;
    writeAll(
      fd,
      encodeFrame({
        frame: "hello",
        requestId: helloId,
        minVersion: PROTOTYPE_PROTOCOL_VERSION,
        maxVersion: PROTOTYPE_PROTOCOL_VERSION,
        client: this.identity,
      }),
    );
    const payload = this.reader.readPayload(this.timeoutMs);
    const reply = JSON.parse(textDecoder.decode(payload)) as {
      readonly frame?: string;
      readonly requestId?: number;
      readonly reply?: { readonly version?: string };
    };
    if (reply.frame !== "hello-reply" || reply.requestId !== helloId) {
      throw new Error("hello-reply mismatch");
    }
    if (reply.reply?.version !== PROTOTYPE_PROTOCOL_VERSION) {
      throw new Error("protocol version mismatch");
    }
    this.helloCount += 1;
  }

  private writeRequestOnce(): ExchangeResult {
    if (this.fd === undefined || this.reader === undefined) {
      throw new Error("not connected");
    }
    const requestId = this.nextId;
    this.nextId += 1;
    writeAll(this.fd, encodeFramePayload(buildRequestPayload(requestId)));
    const payload = this.reader.readPayload(this.timeoutMs);
    const parsed = JSON.parse(textDecoder.decode(payload)) as {
      readonly frame?: string;
      readonly requestId?: number;
    };
    if (parsed.frame !== "response" || parsed.requestId !== requestId) {
      throw new Error("response mismatch");
    }
    this.requestCount += 1;
    return {
      ok: true,
      payload,
      requestId,
      payloadJson: parsed as Record<string, unknown>,
    };
  }

  exchange(): ExchangeResult {
    try {
      if (!this.connected) this.connectAndHello();
      return this.writeRequestOnce();
    } catch {
      // The connection died (for example the daemon restarted): reconnect and
      // run hello again with the same identity and a continuing request id.
      try {
        this.connectAndHello();
        return this.writeRequestOnce();
      } catch {
        this.close();
        return unavailable("bridge-unavailable");
      }
    }
  }

  close(): void {
    closeFd(this.fd);
    this.fd = undefined;
    this.reader = undefined;
  }
}

/* ------------------------------- test daemon ------------------------------ */

export type HelloObservation = {
  readonly connectionIndex: number;
  readonly requestId: number;
  readonly client: ClientIdentity;
};

export type RequestObservation = {
  readonly connectionIndex: number;
  readonly requestId: number;
  readonly operation: string | undefined;
};

export type TestDaemon = {
  readonly socketPath: string;
  readonly hellos: readonly HelloObservation[];
  readonly requests: readonly RequestObservation[];
  start(): Promise<void>;
  stop(): Promise<void>;
};

export const createTestDaemon = (socketPath: string): TestDaemon => {
  const hellos: HelloObservation[] = [];
  const requests: RequestObservation[] = [];
  let server: Server | undefined;
  let connectionCounter = 0;
  const sockets = new Set<Socket>();

  const handleFrame = (socket: Socket, connectionIndex: number, payload: Uint8Array): void => {
    const frame = JSON.parse(textDecoder.decode(payload)) as {
      readonly frame?: string;
      readonly requestId?: number;
      readonly client?: ClientIdentity;
      readonly operation?: string;
    };
    if (frame.frame === "hello") {
      const requestId = Number(frame.requestId ?? 0);
      hellos.push({
        connectionIndex,
        requestId,
        client: {
          pid: Number(frame.client?.pid ?? 0),
          processStartMs: Number(frame.client?.processStartMs ?? 0),
          buildId: String(frame.client?.buildId ?? ""),
        },
      });
      socket.write(
        encodeFrame({
          frame: "hello-reply",
          requestId,
          reply: {
            version: PROTOTYPE_PROTOCOL_VERSION,
            shards: [],
            buildId: "gh602-test-daemon",
          },
        }),
      );
      return;
    }
    if (frame.frame === "request") {
      const requestId = Number(frame.requestId ?? 0);
      requests.push({
        connectionIndex,
        requestId,
        operation: frame.operation,
      });
      socket.write(encodeFramePayload(buildStatusReplyPayload(requestId)));
      return;
    }
    const refusal = textEncoder.encode(
      JSON.stringify({
        frame: "refusal",
        reason: "frame-malformed",
        detail: "unknown frame",
      }),
    );
    socket.write(encodeFramePayload(refusal));
  };

  return {
    socketPath,
    hellos,
    requests,
    start: () =>
      new Promise<void>((resolve, reject) => {
        mkdirSync(SCRATCH_ROOT, { recursive: true });
        rmSync(socketPath, { force: true });
        server = createServer((socket) => {
          connectionCounter += 1;
          const connectionIndex = connectionCounter;
          sockets.add(socket);
          let pending = Buffer.alloc(0);
          socket.on("data", (chunk: Buffer) => {
            pending = Buffer.concat([pending, chunk]);
            for (;;) {
              if (pending.length < 4) break;
              const declared = pending.readUInt32BE(0);
              if (pending.length < 4 + declared) break;
              const payload = new Uint8Array(pending.subarray(4, 4 + declared));
              pending = pending.subarray(4 + declared);
              try {
                handleFrame(socket, connectionIndex, payload);
              } catch {
                socket.destroy();
                break;
              }
            }
          });
          socket.on("error", () => socket.destroy());
          socket.on("close", () => sockets.delete(socket));
        });
        server.once("error", reject);
        server.listen(socketPath, () => resolve());
      }),
    stop: () =>
      new Promise<void>((resolve) => {
        for (const socket of sockets) socket.destroy();
        sockets.clear();
        const current = server;
        server = undefined;
        if (current === undefined) {
          rmSync(socketPath, { force: true });
          resolve();
          return;
        }
        current.close(() => {
          rmSync(socketPath, { force: true });
          resolve();
        });
      }),
  };
};

/* ----------------------- candidate 1: Worker thread ----------------------- */

const SAB_HEADER_INTS = 8;
const SAB_HEADER_BYTES = 32;
const SAB_DATA_BYTES = 16_384;
const IDX_PHASE = 0;
const IDX_REQ_GEN = 1;
const IDX_ACK_GEN = 2;
const IDX_STATUS = 3;
const IDX_REPLY_LEN = 5;
const IDX_SHUTDOWN = 6;
const PHASE_READY = 1;
const PHASE_ERROR = 2;

export type Candidate1WorkerInit = {
  readonly socketPath: string;
  readonly identity: ClientIdentity;
  readonly sab: SharedArrayBuffer;
  readonly timeoutMs?: number;
};

export const candidate1WorkerMain = (init: Candidate1WorkerInit): void => {
  const ctrl = new Int32Array(init.sab, 0, SAB_HEADER_INTS);
  const data = new Uint8Array(init.sab, SAB_HEADER_BYTES);
  const core = new SyncBridgeCore({
    socketPath: init.socketPath,
    identity: init.identity,
    ...(init.timeoutMs === undefined ? {} : { timeoutMs: init.timeoutMs }),
  });
  try {
    core.connectAndHello();
    Atomics.store(ctrl, IDX_PHASE, PHASE_READY);
    Atomics.notify(ctrl, IDX_PHASE);
  } catch {
    Atomics.store(ctrl, IDX_PHASE, PHASE_ERROR);
    Atomics.notify(ctrl, IDX_PHASE);
    return;
  }
  let handledGen = 0;
  for (;;) {
    if (Atomics.load(ctrl, IDX_SHUTDOWN) === 1) break;
    const gen = Atomics.load(ctrl, IDX_REQ_GEN);
    if (gen === handledGen) {
      const observed = Atomics.load(ctrl, IDX_REQ_GEN);
      Atomics.wait(ctrl, IDX_REQ_GEN, observed, 25);
      continue;
    }
    handledGen = gen;
    const result = core.exchange();
    if (result.ok) {
      if (result.payload.length <= data.length) {
        data.set(result.payload, 0);
        Atomics.store(ctrl, IDX_REPLY_LEN, result.payload.length);
        Atomics.store(ctrl, IDX_STATUS, 0);
      } else {
        Atomics.store(ctrl, IDX_REPLY_LEN, 0);
        Atomics.store(ctrl, IDX_STATUS, 1);
      }
    } else {
      Atomics.store(ctrl, IDX_REPLY_LEN, 0);
      Atomics.store(ctrl, IDX_STATUS, 1);
    }
    Atomics.store(ctrl, IDX_ACK_GEN, gen);
    Atomics.notify(ctrl, IDX_ACK_GEN);
  }
  core.close();
};

export type Candidate1WorkerClientOptions = {
  readonly socketPath: string;
  readonly identity?: ClientIdentity;
  readonly workerUrl?: string | URL;
  readonly timeoutMs?: number;
};

export class Candidate1WorkerClient {
  private readonly worker: Worker;
  private readonly sab: SharedArrayBuffer;
  private readonly ctrl: Int32Array;
  private readonly data: Uint8Array;
  private readonly timeoutMs: number;
  private seq = 0;
  private dead = false;

  constructor(options: Candidate1WorkerClientOptions) {
    this.timeoutMs = options.timeoutMs ?? EXCHANGE_TIMEOUT_MS;
    this.sab = new SharedArrayBuffer(SAB_HEADER_BYTES + SAB_DATA_BYTES);
    this.ctrl = new Int32Array(this.sab, 0, SAB_HEADER_INTS);
    this.data = new Uint8Array(this.sab, SAB_HEADER_BYTES);
    const workerUrl = options.workerUrl ?? new URL("./bridge-prototypes.ts", import.meta.url);
    this.worker = new Worker(workerUrl);
    this.worker.onerror = () => {
      this.dead = true;
      Atomics.store(this.ctrl, IDX_ACK_GEN, this.seq + 1);
      Atomics.notify(this.ctrl, IDX_ACK_GEN);
    };
    this.worker.postMessage({
      socketPath: options.socketPath,
      identity: options.identity ?? currentProcessIdentity(),
      sab: this.sab,
      timeoutMs: this.timeoutMs,
    });
  }

  start():
    | { readonly ok: true }
    | { readonly ok: false; readonly error: { code: string; detail: string } } {
    const deadline = Date.now() + this.timeoutMs;
    for (;;) {
      const phase = Atomics.load(this.ctrl, IDX_PHASE);
      if (phase === PHASE_READY) return { ok: true };
      if (phase === PHASE_ERROR)
        return {
          ok: false,
          error: { code: STATE_SERVICE_UNAVAILABLE_CODE, detail: "bridge-start-failed" },
        };
      const remaining = deadline - Date.now();
      if (remaining <= 0)
        return {
          ok: false,
          error: { code: STATE_SERVICE_UNAVAILABLE_CODE, detail: "bridge-start-timeout" },
        };
      Atomics.wait(this.ctrl, IDX_PHASE, phase, Math.min(remaining, 1000));
    }
  }

  get isDead(): boolean {
    return this.dead;
  }

  exchange(): ExchangeResult {
    if (this.dead) return unavailable("bridge-dead");
    this.seq += 1;
    const gen = this.seq;
    Atomics.store(this.ctrl, IDX_REQ_GEN, gen);
    Atomics.notify(this.ctrl, IDX_REQ_GEN);
    const deadline = Date.now() + this.timeoutMs;
    for (;;) {
      if (this.dead) return unavailable("bridge-dead");
      const ack = Atomics.load(this.ctrl, IDX_ACK_GEN);
      if (ack === gen) break;
      const remaining = deadline - Date.now();
      if (remaining <= 0) return unavailable("bridge-timeout");
      Atomics.wait(this.ctrl, IDX_ACK_GEN, ack, Math.min(remaining, 1000));
    }
    if (Atomics.load(this.ctrl, IDX_STATUS) !== 0) return unavailable("bridge-unavailable");
    const replyLength = Atomics.load(this.ctrl, IDX_REPLY_LEN);
    const payload = this.data.slice(0, replyLength);
    const parsed = JSON.parse(textDecoder.decode(payload)) as Record<string, unknown>;
    return {
      ok: true,
      payload,
      requestId: Number(parsed.requestId ?? 0),
      payloadJson: parsed,
    };
  }

  terminateWorker(): void {
    this.dead = true;
    Atomics.store(this.ctrl, IDX_SHUTDOWN, 1);
    Atomics.notify(this.ctrl, IDX_REQ_GEN);
    this.worker.terminate();
  }

  /** Test seam: abruptly terminate the bridge worker without clearing the flag. */
  terminateWorkerAbruptly(): void {
    this.worker.terminate();
  }
}

/* ------------------------- bridge child control IPC ----------------------- */

export const CONTROL_READY = 1;
export const CONTROL_REQUEST = 2;
export const CONTROL_REPLY = 3;
export const CONTROL_ERROR = 4;
export const CONTROL_STATS = 5;
export const CONTROL_SHUTDOWN = 6;

export const encodeControlFrame = (
  type: number,
  body: Uint8Array = new Uint8Array(0),
): Uint8Array => {
  const payload = new Uint8Array(1 + body.length);
  payload[0] = type;
  payload.set(body, 1);
  return encodeFramePayload(payload);
};

export type ControlFrame = { readonly type: number; readonly body: Uint8Array };

export const readControlFrame = (reader: FdFrameReader, timeoutMs?: number): ControlFrame => {
  const payload = timeoutMs === undefined ? reader.readPayload() : reader.readPayload(timeoutMs);
  if (payload.length === 0) throw new Error("empty control frame");
  return { type: payload[0] as number, body: payload.slice(1) };
};

const controlJson = (value: unknown): Uint8Array => textEncoder.encode(JSON.stringify(value));

export type BridgeChildEnv = {
  readonly controlSocket: string;
  readonly daemonSocket: string;
  readonly identity: ClientIdentity;
};

export const bridgeChildEnvFromProcess = (environment = process.env): BridgeChildEnv => {
  const controlSocket = environment.GH602_CONTROL_SOCKET;
  const daemonSocket = environment.GH602_DAEMON_SOCKET;
  const identityText = environment.GH602_IDENTITY;
  if (!controlSocket || !daemonSocket || !identityText) {
    throw new Error("missing GH602_CONTROL_SOCKET/GH602_DAEMON_SOCKET/GH602_IDENTITY");
  }
  const identity = JSON.parse(identityText) as ClientIdentity;
  return { controlSocket, daemonSocket, identity };
};

export const bridgeChildMain = async (environment = process.env): Promise<number> => {
  const init = bridgeChildEnvFromProcess(environment);
  const controlFd = connectUnixFd(init.controlSocket);
  const controlReader = new FdFrameReader(controlFd);
  const core = new SyncBridgeCore({
    socketPath: init.daemonSocket,
    identity: init.identity,
  });
  try {
    core.connectAndHello();
    writeAll(
      controlFd,
      encodeControlFrame(
        CONTROL_READY,
        controlJson({
          pid: process.pid,
          identity: init.identity,
          nextId: core.currentNextId,
          helloCount: core.helloCount,
        }),
      ),
    );
  } catch (error) {
    writeAll(
      controlFd,
      encodeControlFrame(
        CONTROL_ERROR,
        controlJson({
          code: STATE_SERVICE_UNAVAILABLE_CODE,
          detail: error instanceof Error ? error.message : String(error),
        }),
      ),
    );
    core.close();
    closeFd(controlFd);
    return 1;
  }

  for (;;) {
    let frame: ControlFrame;
    try {
      frame = readControlFrame(controlReader);
    } catch (error) {
      if (isEofError(error)) break;
      break;
    }
    if (frame.type === CONTROL_REQUEST) {
      const result = core.exchange();
      if (result.ok) {
        writeAll(controlFd, encodeControlFrame(CONTROL_REPLY, result.payload));
      } else {
        writeAll(
          controlFd,
          encodeControlFrame(
            CONTROL_ERROR,
            controlJson({
              code: result.error.code,
              detail: result.error.detail,
              nextId: core.currentNextId,
              helloCount: core.helloCount,
            }),
          ),
        );
      }
      continue;
    }
    if (frame.type === CONTROL_SHUTDOWN) {
      const maxRssBytes = peakRssBytes();
      writeAll(
        controlFd,
        encodeControlFrame(
          CONTROL_STATS,
          controlJson({
            pid: process.pid,
            maxRssBytes,
            nextId: core.currentNextId,
            helloCount: core.helloCount,
            requestCount: core.requestCount,
            identity: init.identity,
          }),
        ),
      );
      break;
    }
  }
  core.close();
  closeFd(controlFd);
  return 0;
};

/* ---------------------- candidates 2/3 parent client ---------------------- */

type RuntimePathCheck = {
  readonly pathEntryCount: number;
  readonly bunOnPath: boolean;
  readonly nodeOnPath: boolean;
  readonly bunWhichFound: boolean;
  readonly nodeWhichFound: boolean;
};

const isExecutableFile = (path: string): boolean => {
  try {
    const stats = statSync(path);
    if (!stats.isFile()) return false;
    accessSync(path, fsConstants.X_OK);
    return true;
  } catch {
    return false;
  }
};

export const pathRuntimeCheck = (environment = process.env): RuntimePathCheck => {
  const pathValue = environment.PATH ?? "";
  const entries = pathValue.split(":").filter((entry) => entry.length > 0);
  let bunOnPath = false;
  let nodeOnPath = false;
  for (const entry of entries) {
    if (isExecutableFile(join(entry, "bun"))) bunOnPath = true;
    if (isExecutableFile(join(entry, "node"))) nodeOnPath = true;
  }
  const bunWhich = Bun.which("bun");
  const nodeWhich = Bun.which("node");
  return {
    pathEntryCount: entries.length,
    bunOnPath,
    nodeOnPath,
    bunWhichFound: bunWhich !== null,
    nodeWhichFound: nodeWhich !== null,
  };
};

export const quantile = (values: readonly number[], q: number): number => {
  if (values.length === 0) return Number.NaN;
  const sorted = [...values].sort((left, right) => left - right);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1));
  return sorted[index] as number;
};

const peakRssBytes = (): number => {
  try {
    const status = readFileSync("/proc/self/status", "utf8");
    const match = /VmHWM:\s+(\d+)\s+kB/u.exec(status);
    if (match !== null) return Number(match[1]) * 1024;
  } catch {
    // fall back to the runtime resource usage below
  }
  return process.resourceUsage().maxRSS * 1024;
};

export const CANDIDATE3_BRIDGE_SCRIPT = String.raw`
const net = require("node:net");
const controlPath = process.env.GH602_CONTROL_SOCKET;
const daemonPath = process.env.GH602_DAEMON_SOCKET;
const identity = JSON.parse(process.env.GH602_IDENTITY || "{}");
let nextId = 1;
let helloCount = 0;
let requestCount = 0;
let control = null;
let controlBuf = Buffer.alloc(0);
let daemon = null;
let daemonBuf = Buffer.alloc(0);
const daemonWaiters = [];
function frame(obj) {
  const payload = Buffer.from(JSON.stringify(obj), "utf8");
  const out = Buffer.alloc(4 + payload.length);
  out.writeUInt32BE(payload.length, 0);
  payload.copy(out, 4);
  return out;
}
function controlFrame(type, body) {
  const b = body ? Buffer.from(body) : Buffer.alloc(0);
  const payload = Buffer.alloc(1 + b.length);
  payload[0] = type;
  b.copy(payload, 1);
  const out = Buffer.alloc(4 + payload.length);
  out.writeUInt32BE(payload.length, 0);
  payload.copy(out, 4);
  return out;
}
function writeControl(type, body) {
  if (control && !control.destroyed) control.write(controlFrame(type, body));
}
function takeDaemonFrames() {
  for (;;) {
    if (daemonBuf.length < 4) return;
    const len = daemonBuf.readUInt32BE(0);
    if (daemonBuf.length < 4 + len) return;
    const payload = daemonBuf.subarray(4, 4 + len);
    daemonBuf = daemonBuf.subarray(4 + len);
    const waiter = daemonWaiters.shift();
    if (waiter) waiter.resolve(payload);
  }
}
function failWaiters() {
  while (daemonWaiters.length) daemonWaiters.shift().reject(new Error("daemon-closed"));
}
function attachDaemon(socket) {
  daemon = socket;
  daemonBuf = Buffer.alloc(0);
  socket.on("data", (chunk) => {
    daemonBuf = Buffer.concat([daemonBuf, chunk]);
    takeDaemonFrames();
  });
  socket.on("close", () => {
    if (daemon === socket) {
      daemon = null;
      failWaiters();
    }
  });
  socket.on("error", () => {
    if (daemon === socket) {
      daemon = null;
      failWaiters();
    }
  });
}
function readDaemonFrame(timeoutMs) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      const idx = daemonWaiters.indexOf(waiter);
      if (idx >= 0) daemonWaiters.splice(idx, 1);
      reject(new Error("timeout"));
    }, timeoutMs);
    const waiter = {
      resolve: (value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(value);
      },
      reject: (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(error);
      },
    };
    daemonWaiters.push(waiter);
    takeDaemonFrames();
  });
}
function connectDaemon() {
  return new Promise((resolve, reject) => {
    const sock = net.createConnection(daemonPath);
    let done = false;
    sock.once("connect", () => {
      if (done) return;
      done = true;
      attachDaemon(sock);
      resolve();
    });
    sock.once("error", (err) => {
      if (done) return;
      done = true;
      try { sock.destroy(); } catch {}
      reject(err);
    });
  });
}
async function hello() {
  await connectDaemon();
  const helloId = nextId++;
  daemon.write(frame({
    frame: "hello",
    requestId: helloId,
    minVersion: "state.protocol.v1",
    maxVersion: "state.protocol.v1",
    client: identity,
  }));
  const payload = await readDaemonFrame(15000);
  const reply = JSON.parse(payload.toString("utf8"));
  if (reply.frame !== "hello-reply" || reply.requestId !== helloId) throw new Error("hello-mismatch");
  helloCount += 1;
}
async function requestOnce() {
  if (!daemon) await hello();
  const requestId = nextId++;
  daemon.write(frame({
    frame: "request",
    requestId,
    operation: "status",
    changeRef: "GH-602",
    laneId: "lane-prototype",
  }));
  const payload = await readDaemonFrame(15000);
  const parsed = JSON.parse(payload.toString("utf8"));
  if (parsed.frame !== "response" || parsed.requestId !== requestId) throw new Error("response-mismatch");
  requestCount += 1;
  return payload;
}
async function exchange() {
  try {
    return await requestOnce();
  } catch {
    if (daemon) {
      try { daemon.destroy(); } catch {}
      daemon = null;
    }
    await hello();
    return await requestOnce();
  }
}
function handleControlFrame(payload) {
  const type = payload[0];
  if (type === 2) {
    exchange().then(
      (bytes) => writeControl(3, bytes),
      (err) => writeControl(4, JSON.stringify({
        code: "state.service.unavailable",
        detail: err && err.message ? err.message : "bridge-unavailable",
        nextId,
        helloCount,
      })),
    );
  } else if (type === 6) {
    let maxRssBytes = 0;
    try {
      const fs = require("node:fs");
      const status = fs.readFileSync("/proc/self/status", "utf8");
      const match = /VmHWM:\s+(\d+)\s+kB/.exec(status);
      if (match) maxRssBytes = Number(match[1]) * 1024;
    } catch {}
    writeControl(5, JSON.stringify({
      pid: process.pid,
      maxRssBytes,
      nextId,
      helloCount,
      requestCount,
      identity,
    }));
    setTimeout(() => process.exit(0), 10);
  }
}
control = net.createConnection(controlPath);
control.on("connect", async () => {
  try {
    await hello();
    writeControl(1, JSON.stringify({ pid: process.pid, identity, nextId, helloCount }));
  } catch (err) {
    writeControl(4, JSON.stringify({
      code: "state.service.unavailable",
      detail: err && err.message ? err.message : "bridge-start-failed",
    }));
    process.exit(1);
  }
});
control.on("data", (chunk) => {
  controlBuf = Buffer.concat([controlBuf, chunk]);
  for (;;) {
    if (controlBuf.length < 4) return;
    const len = controlBuf.readUInt32BE(0);
    if (controlBuf.length < 4 + len) return;
    const payload = controlBuf.subarray(4, 4 + len);
    controlBuf = controlBuf.subarray(4 + len);
    handleControlFrame(payload);
  }
});
control.on("end", () => {
  if (daemon) { try { daemon.destroy(); } catch {} }
  process.exit(0);
});
control.on("close", () => {
  if (daemon) { try { daemon.destroy(); } catch {} }
  process.exit(0);
});
control.on("error", () => process.exit(0));
process.on("SIGTERM", () => process.exit(0));
`;

export type CandidateParentOptions = {
  readonly candidate: "c2" | "c3";
  readonly socketPath: string;
  readonly exchanges: number;
  readonly warmup: number;
  readonly identity?: ClientIdentity;
  readonly prototypeScript?: string;
  readonly timeoutMs?: number;
};

type ChildSpawnSpec = {
  readonly command: readonly string[];
  readonly environment: Record<string, string | undefined>;
};

const spawnSpecForChild = (
  candidate: "c2" | "c3",
  options: CandidateParentOptions,
  controlSocket: string,
  identity: ClientIdentity,
): ChildSpawnSpec => {
  const baseEnv: Record<string, string | undefined> = {
    ...process.env,
    GH602_CONTROL_SOCKET: controlSocket,
    GH602_DAEMON_SOCKET: options.socketPath,
    GH602_IDENTITY: JSON.stringify(identity),
  };
  if (candidate === "c2") {
    return { command: [process.execPath, "--gh602-bridge-child"], environment: baseEnv };
  }
  return { command: ["bun", "-e", CANDIDATE3_BRIDGE_SCRIPT], environment: baseEnv };
};

type CandidateParentResult = {
  readonly candidate: "c2" | "c3";
  readonly ok: boolean;
  readonly exchangesRequested: number;
  readonly warmup: number;
  readonly childEntryMs: number;
  readonly exchangeMsList: readonly number[];
  readonly maxRssBytes: number;
  readonly childStats: Record<string, unknown> | null;
  readonly pathCheck: RuntimePathCheck;
  readonly identity: ClientIdentity;
  readonly error?: string;
};

export const candidateParentCommand = async (
  options: CandidateParentOptions,
): Promise<CandidateParentResult> => {
  const identity = options.identity ?? currentProcessIdentity();
  const timeoutMs = options.timeoutMs ?? EXCHANGE_TIMEOUT_MS;
  const uniq = `${String(process.pid)}-${String(Date.now())}-${Math.random().toString(16).slice(2)}`;
  const controlSocket = `${SCRATCH_ROOT}/ctrl-${uniq}.sock`;
  const listenFd = listenUnixFd(controlSocket);
  let acceptedFd: number | undefined;
  const exchangeMsList: number[] = [];
  let childEntryMs = 0;
  let childStats: Record<string, unknown> | null = null;
  let ok = false;
  let error: string | undefined;
  let proc: ReturnType<typeof Bun.spawn> | undefined;
  try {
    const spec = spawnSpecForChild(options.candidate, options, controlSocket, identity);
    const spawnStart = performance.now();
    proc = Bun.spawn([...spec.command], {
      env: spec.environment,
      stdin: "ignore",
      stdout: "ignore",
      stderr: "inherit",
    });
    acceptedFd = acceptUnixFd(listenFd, timeoutMs);
    const reader = new FdFrameReader(acceptedFd, timeoutMs);
    const ready = readControlFrame(reader, timeoutMs);
    childEntryMs = performance.now() - spawnStart;
    if (ready.type !== CONTROL_READY) {
      if (ready.type === CONTROL_ERROR) {
        const detail = JSON.parse(textDecoder.decode(ready.body)) as { detail?: string };
        throw new Error(`child-start-failed:${String(detail.detail ?? "unknown")}`);
      }
      throw new Error(`unexpected-ready-frame:${String(ready.type)}`);
    }
    const total = options.warmup + options.exchanges;
    for (let index = 0; index < total; index += 1) {
      const requestStart = performance.now();
      writeAll(acceptedFd, encodeControlFrame(CONTROL_REQUEST));
      const reply = readControlFrame(reader, timeoutMs);
      const elapsed = performance.now() - requestStart;
      if (reply.type === CONTROL_REPLY) {
        const parsed = JSON.parse(textDecoder.decode(reply.body)) as {
          readonly requestId?: number;
        };
        if (typeof parsed.requestId !== "number") throw new Error("reply missing requestId");
      } else if (reply.type === CONTROL_ERROR) {
        const detail = JSON.parse(textDecoder.decode(reply.body)) as { detail?: string };
        throw new Error(`exchange-error:${String(detail.detail ?? "unknown")}`);
      } else {
        throw new Error(`unexpected-reply-frame:${String(reply.type)}`);
      }
      if (index >= options.warmup) exchangeMsList.push(elapsed);
    }
    writeAll(acceptedFd, encodeControlFrame(CONTROL_SHUTDOWN));
    const statsFrame = readControlFrame(reader, timeoutMs);
    if (statsFrame.type === CONTROL_STATS) {
      childStats = JSON.parse(textDecoder.decode(statsFrame.body)) as Record<string, unknown>;
    }
    ok = true;
  } catch (caught) {
    error = caught instanceof Error ? caught.message : String(caught);
  } finally {
    closeFd(acceptedFd);
    closeFd(listenFd);
    rmSync(controlSocket, { force: true });
  }
  if (proc !== undefined) {
    try {
      await proc.exited;
    } catch {
      // The child exit is measured only to avoid a lingering process.
    }
  }
  const maxRssBytes = peakRssBytes();
  return {
    candidate: options.candidate,
    ok,
    exchangesRequested: options.exchanges,
    warmup: options.warmup,
    childEntryMs,
    exchangeMsList,
    maxRssBytes,
    childStats,
    pathCheck: pathRuntimeCheck(),
    identity,
    ...(error === undefined ? {} : { error }),
  };
};

/* ------------------------- candidate 1 command API ------------------------ */

export type Candidate1CommandOptions = {
  readonly socketPath: string;
  readonly exchanges: number;
  readonly warmup: number;
  readonly workerUrl: string | URL;
  readonly identity?: ClientIdentity;
  readonly timeoutMs?: number;
};

export type Candidate1CommandResult = {
  readonly candidate: "c1";
  readonly ok: boolean;
  readonly exchangesRequested: number;
  readonly warmup: number;
  readonly workerReadyMs: number;
  readonly exchangeMsList: readonly number[];
  readonly maxRssBytes: number;
  readonly pathCheck: RuntimePathCheck;
  readonly identity: ClientIdentity;
  readonly error?: string;
};

export const candidate1Command = (options: Candidate1CommandOptions): Candidate1CommandResult => {
  const start = performance.now();
  const identity = options.identity ?? currentProcessIdentity();
  const client = new Candidate1WorkerClient({
    socketPath: options.socketPath,
    identity,
    workerUrl: options.workerUrl,
    ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
  });
  const exchangeMsList: number[] = [];
  let ok = false;
  let error: string | undefined;
  let workerReadyMs = 0;
  try {
    const ready = client.start();
    workerReadyMs = performance.now() - start;
    if (!ready.ok) throw new Error(ready.error.detail);
    const total = options.warmup + options.exchanges;
    for (let index = 0; index < total; index += 1) {
      const exchangeStart = performance.now();
      const result = client.exchange();
      const elapsed = performance.now() - exchangeStart;
      if (!result.ok) throw new Error(result.error.detail);
      if (index >= options.warmup) exchangeMsList.push(elapsed);
    }
    ok = true;
  } catch (caught) {
    error = caught instanceof Error ? caught.message : String(caught);
  } finally {
    client.terminateWorker();
  }
  const maxRssBytes = peakRssBytes();
  return {
    candidate: "c1",
    ok,
    exchangesRequested: options.exchanges,
    warmup: options.warmup,
    workerReadyMs,
    exchangeMsList,
    maxRssBytes,
    pathCheck: pathRuntimeCheck(),
    identity,
    ...(error === undefined ? {} : { error }),
  };
};

/* --------------------- candidate 1 stdio bridge process ------------------- */

export const candidate1StdioBridge = (options: {
  readonly socketPath: string;
  readonly workerUrl: string | URL;
}): Promise<number> => {
  const client = new Candidate1WorkerClient({
    socketPath: options.socketPath,
    workerUrl: options.workerUrl,
  });
  const ready = client.start();
  if (!ready.ok) {
    writeSync(1, encodeControlFrame(CONTROL_ERROR, controlJson(ready.error)));
    return Promise.resolve(1);
  }
  try {
    writeAll(
      1,
      encodeControlFrame(
        CONTROL_READY,
        controlJson({ pid: process.pid, identity: currentProcessIdentity() }),
      ),
    );
    const reader = new FdFrameReader(0, 60_000);
    for (;;) {
      const frame = readControlFrame(reader, 60_000);
      if (frame.type === CONTROL_REQUEST) {
        const result = client.exchange();
        if (result.ok) {
          writeAll(1, encodeControlFrame(CONTROL_REPLY, result.payload));
        } else {
          writeAll(1, encodeControlFrame(CONTROL_ERROR, controlJson(result.error)));
        }
        continue;
      }
      if (frame.type === CONTROL_SHUTDOWN) break;
    }
  } catch (error) {
    if (!isEofError(error)) {
      client.terminateWorker();
      return Promise.resolve(1);
    }
  }
  client.terminateWorker();
  return Promise.resolve(0);
};

/* ---------------------------- benchmark harness --------------------------- */

const readProcChildren = (pid: number): readonly number[] => {
  try {
    const text = readFileSync(`/proc/${String(pid)}/task/${String(pid)}/children`, "utf8").trim();
    if (text.length === 0) return [];
    return text
      .split(/\s+/u)
      .map((value) => Number(value))
      .filter((value) => Number.isFinite(value) && value > 0);
  } catch {
    return [];
  }
};

const readProcRssBytes = (pid: number): number => {
  try {
    const status = readFileSync(`/proc/${String(pid)}/status`, "utf8");
    const match = /VmRSS:\s+(\d+)\s+kB/u.exec(status);
    if (match === null) return 0;
    return Number(match[1]) * 1024;
  } catch {
    return 0;
  }
};

const readTreeRssBytes = (rootPid: number): number => {
  const queue = [rootPid];
  const seen = new Set<number>();
  let total = 0;
  while (queue.length > 0) {
    const pid = queue.shift() as number;
    if (seen.has(pid)) continue;
    seen.add(pid);
    total += readProcRssBytes(pid);
    for (const child of readProcChildren(pid)) queue.push(child);
  }
  return total;
};

type CommandSample = {
  readonly wallMs: number;
  readonly exitCode: number;
  readonly sampledTreePeakBytes: number;
  readonly reportedTreePeakBytes: number;
  readonly client: Record<string, unknown> | null;
  readonly stderr: string;
};

const runOneCommandSample = async (options: {
  readonly command: readonly string[];
  readonly environment: Record<string, string | undefined>;
  readonly timeoutMs: number;
}): Promise<CommandSample> => {
  const start = performance.now();
  const proc = Bun.spawn([...options.command], {
    env: options.environment,
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });
  let sampledPeak = 0;
  let sampling = true;
  const monitor = (async () => {
    while (sampling) {
      const rss = readTreeRssBytes(proc.pid);
      if (rss > sampledPeak) sampledPeak = rss;
      await Bun.sleep(1);
    }
  })();
  const stdoutPromise = new Response(proc.stdout).text();
  const stderrPromise = new Response(proc.stderr).text();
  const exitCode = await proc.exited;
  const wallMs = performance.now() - start;
  sampling = false;
  await monitor;
  const stdout = await stdoutPromise;
  const stderr = await stderrPromise;
  let client: Record<string, unknown> | null = null;
  const line = stdout
    .split("\n")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0)
    .at(-1);
  if (line !== undefined) {
    try {
      client = JSON.parse(line) as Record<string, unknown>;
    } catch {
      client = null;
    }
  }
  const own = typeof client?.maxRssBytes === "number" ? client.maxRssBytes : 0;
  const childStats = client?.childStats as Record<string, unknown> | null | undefined;
  const childRss =
    childStats && typeof childStats.maxRssBytes === "number" ? childStats.maxRssBytes : 0;
  const reported = client?.candidate === "c1" ? own : own + childRss;
  return {
    wallMs,
    exitCode,
    sampledTreePeakBytes: sampledPeak,
    reportedTreePeakBytes: reported,
    client,
    stderr: stderr.trim(),
  };
};

const summarizeNumbers = (values: readonly number[]): Record<string, number> => {
  const sorted = [...values].sort((left, right) => left - right);
  return {
    count: values.length,
    p50: quantile(sorted, 0.5),
    p95: quantile(sorted, 0.95),
    min: sorted[0] ?? Number.NaN,
    max: sorted[sorted.length - 1] ?? Number.NaN,
  };
};

const runSpawnWallBenchmark = async (options: {
  readonly command: readonly string[];
  readonly environment: Record<string, string | undefined>;
  readonly samples: number;
  readonly warmup: number;
}): Promise<Record<string, unknown>> => {
  for (let index = 0; index < options.warmup; index += 1) {
    const proc = Bun.spawn([...options.command], {
      env: options.environment,
      stdin: "ignore",
      stdout: "ignore",
      stderr: "ignore",
    });
    await proc.exited;
  }
  const walls: number[] = [];
  let failures = 0;
  for (let index = 0; index < options.samples; index += 1) {
    const start = performance.now();
    const proc = Bun.spawn([...options.command], {
      env: options.environment,
      stdin: "ignore",
      stdout: "ignore",
      stderr: "ignore",
    });
    const code = await proc.exited;
    walls.push(performance.now() - start);
    if (code !== 0) failures += 1;
  }
  return {
    kind: "entrycost",
    command: options.command,
    samples: options.samples,
    warmup: options.warmup,
    failures,
    wallMs: summarizeNumbers(walls),
    pathCheck: pathRuntimeCheck(),
  };
};

export type BridgeBenchOptions = {
  readonly candidate: "c1" | "c2" | "c3";
  readonly clientBinary: string;
  readonly socketPath: string;
  readonly samples: number;
  readonly warmup: number;
  readonly exchangesPerCommand?: number;
  readonly steadyExchanges?: number;
  readonly steadyWarmup?: number;
};

export const runBridgeBenchmark = async (
  options: BridgeBenchOptions,
): Promise<Record<string, unknown>> => {
  const daemon = createTestDaemon(options.socketPath);
  await daemon.start();
  const environment: Record<string, string | undefined> = {
    ...process.env,
    GH602_PROTOTYPE_SCRIPT: PROTOTYPE_SCRIPT_RELATIVE,
  };
  const exchangesPerCommand = options.exchangesPerCommand ?? 1;
  const candidateArg =
    options.candidate === "c1"
      ? "--gh602-c1"
      : options.candidate === "c2"
        ? "--gh602-c2"
        : "--gh602-c3";
  const command = [
    options.clientBinary,
    candidateArg,
    "--socket",
    options.socketPath,
    "--exchanges",
    String(exchangesPerCommand),
    "--warmup",
    "0",
  ];
  const samples: CommandSample[] = [];
  try {
    for (let index = 0; index < options.warmup; index += 1) {
      const sample = await runOneCommandSample({
        command,
        environment,
        timeoutMs: 30_000,
      });
      if (sample.exitCode !== 0) {
        throw new Error(`warm-up sample failed: ${sample.stderr}`);
      }
    }
    for (let index = 0; index < options.samples; index += 1) {
      const sample = await runOneCommandSample({
        command,
        environment,
        timeoutMs: 30_000,
      });
      samples.push(sample);
    }
  } finally {
    await daemon.stop();
  }
  const failed = samples.filter((sample) => sample.exitCode !== 0 || !(sample.client?.ok === true));
  const wallMs = summarizeNumbers(samples.map((sample) => sample.wallMs));
  const sampledTreePeakBytes = summarizeNumbers(
    samples.map((sample) => sample.sampledTreePeakBytes),
  );
  const reportedTreePeakBytes = summarizeNumbers(
    samples.map((sample) => sample.reportedTreePeakBytes),
  );
  const exchangeMs: number[] = [];
  const entryMs: number[] = [];
  for (const sample of samples) {
    const client = sample.client ?? {};
    const list = client.exchangeMsList;
    if (Array.isArray(list)) {
      for (const value of list) if (typeof value === "number") exchangeMs.push(value);
    }
    if (options.candidate === "c1" && typeof client.workerReadyMs === "number") {
      entryMs.push(client.workerReadyMs);
    }
    if (options.candidate !== "c1" && typeof client.childEntryMs === "number") {
      entryMs.push(client.childEntryMs);
    }
  }
  const firstClient = samples.find((sample) => sample.client !== null)?.client ?? {};
  const result: Record<string, unknown> = {
    kind: "bridge-bench",
    candidate: options.candidate,
    method:
      "fresh client command invocation per measured sample, one command-shaped exchange per invocation, wall measured by the orchestrator around the child process; peak RSS sampled from /proc process tree every 1 ms and cross-checked against per-process maxRSS sums",
    clientBinary: options.clientBinary,
    host: hostFacts(),
    socket: options.socketPath,
    samples: options.samples,
    warmup: options.warmup,
    failures: failed.length,
    wallMs,
    sampledTreePeakBytes,
    reportedTreePeakBytes,
    exchangeMs: summarizeNumbers(exchangeMs),
    entryMs: summarizeNumbers(entryMs),
    pathCheck: firstClient.pathCheck ?? pathRuntimeCheck(environment),
    daemonObservations: {
      hellos: daemon.hellos.length,
      requests: daemon.requests.length,
    },
  };
  if (options.steadyExchanges !== undefined) {
    const steadyCommand = [
      options.clientBinary,
      candidateArg,
      "--socket",
      options.socketPath,
      "--exchanges",
      String(options.steadyExchanges),
      "--warmup",
      String(options.steadyWarmup ?? 20),
    ];
    const steadyDaemon = createTestDaemon(options.socketPath);
    await steadyDaemon.start();
    try {
      const steady = await runOneCommandSample({
        command: steadyCommand,
        environment,
        timeoutMs: 60_000,
      });
      const client = steady.client ?? {};
      const list = Array.isArray(client.exchangeMsList)
        ? (client.exchangeMsList as readonly number[])
        : [];
      result.steady = {
        command: steadyCommand,
        exitCode: steady.exitCode,
        client,
        exchangeMs: summarizeNumbers(list),
        wallMs: steady.wallMs,
        sampledTreePeakBytes: steady.sampledTreePeakBytes,
      };
    } finally {
      await steadyDaemon.stop();
    }
  }
  return result;
};

export const hostFacts = (): Record<string, unknown> => {
  let cpuModel = "unknown";
  try {
    const cpuInfo = readFileSync("/proc/cpuinfo", "utf8");
    const match = /^model name\s*:\s*(.+)$/mu.exec(cpuInfo);
    if (match !== null) cpuModel = (match[1] as string).trim();
  } catch {
    // host facts fall back to unknown
  }
  let memoryBytes = 0;
  try {
    const memInfo = readFileSync("/proc/meminfo", "utf8");
    const match = /^MemTotal:\s+(\d+)\s+kB$/mu.exec(memInfo);
    if (match !== null) memoryBytes = Number(match[1]) * 1024;
  } catch {
    // host facts fall back to zero
  }
  let kernel = "unknown";
  try {
    kernel = readFileSync("/proc/sys/kernel/osrelease", "utf8").trim();
  } catch {
    // host facts fall back to unknown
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

/* --------------------------------- CLI ------------------------------------ */

const parseFlags = (argv: readonly string[]): Record<string, string> => {
  const flags: Record<string, string> = {};
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index] as string;
    if (!token.startsWith("--")) continue;
    const next = argv[index + 1];
    const name = token.slice(2);
    const takesVerbatimNext = name === "arg" || name === "childarg" || name === "client";
    if (next === undefined || (!takesVerbatimNext && next.startsWith("--"))) {
      flags[name] = "true";
    } else {
      flags[name] = next;
      index += 1;
    }
  }
  return flags;
};

const numberFlag = (flags: Record<string, string>, name: string, fallback: number): number => {
  const raw = flags[name];
  if (raw === undefined) return fallback;
  const value = Number(raw);
  return Number.isFinite(value) ? value : fallback;
};

const printJson = (value: unknown): void => {
  process.stdout.write(`${JSON.stringify(value)}\n`);
};

const runCli = async (argv: readonly string[]): Promise<number> => {
  const mode = argv[0];
  const flags = parseFlags(argv.slice(1));
  if (mode === "daemon") {
    const socketPath = flags.socket ?? DEFAULT_DAEMON_SOCKET;
    const daemon = createTestDaemon(socketPath);
    await daemon.start();
    printJson({ kind: "daemon", state: "ready", socketPath, pid: process.pid });
    await new Promise<void>((resolve) => {
      process.once("SIGTERM", () => resolve());
      process.once("SIGINT", () => resolve());
    });
    await daemon.stop();
    return 0;
  }
  if (mode === "bench") {
    const candidate = (flags.candidate ?? "c1") as "c1" | "c2" | "c3";
    const result = await runBridgeBenchmark({
      candidate,
      clientBinary: flags.client ?? "",
      socketPath: flags.socket ?? DEFAULT_DAEMON_SOCKET,
      samples: numberFlag(flags, "samples", 120),
      warmup: numberFlag(flags, "warmup", 15),
      exchangesPerCommand: numberFlag(flags, "exchanges", 1),
      ...(flags.steady === undefined
        ? {}
        : {
            steadyExchanges: numberFlag(flags, "steady", 120),
            steadyWarmup: numberFlag(flags, "steady-warmup", 20),
          }),
    });
    if (flags.out !== undefined) {
      writeSync(1, `${JSON.stringify(result)}\n`);
      await Bun.write(flags.out, `${JSON.stringify(result, null, 2)}\n`);
    } else {
      printJson(result);
    }
    return 0;
  }
  if (mode === "entrycost") {
    const client = flags.client ?? "";
    const argText = flags.arg ?? "";
    const command =
      flags.runtime === "bun"
        ? ["bun", argText, ...(flags.childarg !== undefined ? [flags.childarg] : [])]
        : [client, ...(argText.length > 0 ? [argText] : [])];
    const result = await runSpawnWallBenchmark({
      command,
      environment: { ...process.env, GH602_PROTOTYPE_SCRIPT: PROTOTYPE_SCRIPT_RELATIVE },
      samples: numberFlag(flags, "samples", 120),
      warmup: numberFlag(flags, "warmup", 15),
    });
    if (flags.out !== undefined) {
      await Bun.write(flags.out, `${JSON.stringify(result, null, 2)}\n`);
    }
    printJson(result);
    return 0;
  }
  if (mode === "c1-stdio") {
    return candidate1StdioBridge({
      socketPath: flags.socket ?? DEFAULT_DAEMON_SOCKET,
      workerUrl: new URL("./bridge-prototypes.ts", import.meta.url),
    });
  }
  if (mode === "--bridge-child" || mode === "bridge-child") {
    return bridgeChildMain();
  }
  if (mode === "--bridge-entry-only" || mode === "bridge-entry-only") {
    return 0;
  }
  process.stderr.write(
    "usage: bridge-prototypes.ts daemon|bench|entrycost|c1-stdio|--bridge-child|--bridge-entry-only\n",
  );
  return 2;
};

/* -------------------------- worker auto-detection ------------------------- */

const entryArgument = process.argv[1] ?? "";
const isPrototypeEntry =
  entryArgument.endsWith("bridge-prototypes.ts") ||
  entryArgument.endsWith("bridge-prototypes.js") ||
  entryArgument.endsWith("/bridge-prototypes");

type TestDaemonWorkerMessage = {
  readonly id: number;
  readonly op: "start" | "stop" | "observe";
  readonly socketPath: string;
};

const runTestDaemonWorker = (first: TestDaemonWorkerMessage): void => {
  const daemon = createTestDaemon(first.socketPath);
  const post = (value: unknown): void => {
    (globalThis as unknown as { postMessage: (message: unknown) => void }).postMessage(value);
  };
  const processMessage = (message: TestDaemonWorkerMessage): void => {
    const respond = (value: Record<string, unknown>): void => {
      post({ id: message.id, ...value });
    };
    if (message.op === "start") {
      void daemon.start().then(
        () => respond({ ok: true, kind: "start" }),
        (error: unknown) => respond({ ok: false, error: String(error) }),
      );
      return;
    }
    if (message.op === "stop") {
      void daemon.stop().then(
        () => respond({ ok: true, kind: "stop" }),
        (error: unknown) => respond({ ok: false, error: String(error) }),
      );
      return;
    }
    respond({
      ok: true,
      kind: "observe",
      hellos: daemon.hellos,
      requests: daemon.requests,
    });
  };
  globalThis.onmessage = (event: MessageEvent) => {
    processMessage(event.data as TestDaemonWorkerMessage);
  };
  processMessage(first);
};

if (isPrototypeEntry && !import.meta.main) {
  globalThis.onmessage = (event: MessageEvent) => {
    const data = event.data as {
      readonly mode?: string;
      readonly id?: number;
      readonly op?: "start" | "stop" | "observe";
      readonly socketPath?: string;
    };
    if (data && data.mode === "daemon-test" && typeof data.socketPath === "string") {
      runTestDaemonWorker({
        id: Number(data.id ?? 0),
        op: data.op ?? "start",
        socketPath: data.socketPath,
      });
      return;
    }
    const init = event.data as Candidate1WorkerInit;
    candidate1WorkerMain(init);
  };
} else if (isPrototypeEntry && import.meta.main) {
  void runCli(process.argv.slice(2)).then((exitCode) => {
    if (exitCode !== 0) process.exitCode = exitCode;
  });
}

export { sendUnixDatagram as sendDatagram };
