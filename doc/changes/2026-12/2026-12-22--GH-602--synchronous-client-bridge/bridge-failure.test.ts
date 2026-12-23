/**
 * GH-602 failure-behaviour tests for the recommended candidate 1 prototype:
 * an in-process Worker thread that owns the daemon connection and answers the
 * main thread synchronously.
 *
 * Run with:
 *   bun test doc/changes/2026-12/2026-12-22--GH-602--synchronous-client-bridge/bridge-failure.test.ts
 *
 * One test per ticket exit item 3 behaviour. The test daemon runs in its own
 * Worker thread so it can answer while the client's main thread blocks in
 * Atomics.wait; it is local-only and synthetic (no credential, no real state
 * record and no secret crosses the wire).
 */
import { describe, expect, test } from "bun:test";
import { rmSync } from "node:fs";
import {
  Candidate1WorkerClient,
  type ClientIdentity,
  CONTROL_READY,
  CONTROL_REPLY,
  CONTROL_REQUEST,
  currentProcessIdentity,
  encodeControlFrame,
  type HelloObservation,
  type RequestObservation,
  SCRATCH_ROOT,
} from "./bridge-prototypes.ts";

const prototypeUrl = new URL("./bridge-prototypes.ts", import.meta.url);
const prototypePath = prototypeUrl.pathname;
const workerUrl = prototypeUrl;

const socketPathFor = (label: string): string =>
  `${SCRATCH_ROOT}/failure-${label}-${String(process.pid)}.sock`;

const identityFor = (): ClientIdentity => ({
  ...currentProcessIdentity(),
  buildId: "gh602-failure-prototype",
});

const cleanupSocket = (socketPath: string): void => {
  rmSync(socketPath, { force: true });
};

const withTimeout = async <T>(
  promise: Promise<T>,
  timeoutMs: number,
  label: string,
): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`timeout: ${label}`)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
};

type ControlFrame = { readonly type: number; readonly body: Uint8Array };

class StreamFrameReader {
  private buffer = Buffer.alloc(0);
  private readonly reader: ReadableStreamDefaultReader<Uint8Array>;

  constructor(stream: ReadableStream<Uint8Array>) {
    this.reader = stream.getReader();
  }

  async readFrame(timeoutMs = 5000): Promise<ControlFrame> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      if (this.buffer.length >= 4) {
        const declared = this.buffer.readUInt32BE(0);
        if (this.buffer.length >= 4 + declared) {
          const payload = this.buffer.subarray(4, 4 + declared);
          this.buffer = this.buffer.subarray(4 + declared);
          if (payload.length === 0) throw new Error("empty control frame");
          return {
            type: payload[0] as number,
            body: new Uint8Array(payload.subarray(1)),
          };
        }
      }
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw new Error("stream read timeout");
      const result = await withTimeout(this.reader.read(), remaining, "child stdout read");
      if (result.done) throw new Error("stream ended");
      const chunk = Buffer.from(result.value);
      this.buffer = Buffer.concat([this.buffer, chunk]);
    }
  }
}

type DaemonReply = {
  readonly id: number;
  readonly ok: boolean;
  readonly error?: string;
  readonly hellos?: readonly HelloObservation[];
  readonly requests?: readonly RequestObservation[];
};

class TestDaemonWorker {
  readonly socketPath: string;
  private readonly worker: Worker;
  private nextId = 1;
  private readonly pending = new Map<number, (reply: DaemonReply) => void>();

  constructor(socketPath: string) {
    this.socketPath = socketPath;
    this.worker = new Worker(prototypeUrl);
    this.worker.onmessage = (event: MessageEvent) => {
      const reply = event.data as DaemonReply;
      const resolve = this.pending.get(reply.id);
      if (resolve !== undefined) {
        this.pending.delete(reply.id);
        resolve(reply);
      }
    };
  }

  private call(op: "start" | "stop" | "observe"): Promise<DaemonReply> {
    const id = this.nextId;
    this.nextId += 1;
    return new Promise<DaemonReply>((resolve) => {
      this.pending.set(id, resolve);
      this.worker.postMessage({
        mode: "daemon-test",
        id,
        op,
        socketPath: this.socketPath,
      });
    });
  }

  async start(): Promise<void> {
    const reply = await withTimeout(this.call("start"), 5000, "daemon start");
    expect(reply.ok).toBe(true);
  }

  async stop(): Promise<void> {
    const reply = await withTimeout(this.call("stop"), 5000, "daemon stop");
    expect(reply.ok).toBe(true);
  }

  async observe(): Promise<{
    readonly hellos: readonly HelloObservation[];
    readonly requests: readonly RequestObservation[];
  }> {
    const reply = await withTimeout(this.call("observe"), 5000, "daemon observe");
    expect(reply.ok).toBe(true);
    return {
      hellos: reply.hellos ?? [],
      requests: reply.requests ?? [],
    };
  }

  close(): void {
    this.worker.terminate();
  }
}

const isProcessAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

const startDaemon = async (
  label: string,
): Promise<{ daemon: TestDaemonWorker; socketPath: string }> => {
  const socketPath = socketPathFor(label);
  cleanupSocket(socketPath);
  const daemon = new TestDaemonWorker(socketPath);
  await daemon.start();
  return { daemon, socketPath };
};

const stopDaemon = async (daemon: TestDaemonWorker, socketPath: string): Promise<void> => {
  try {
    await daemon.stop();
  } finally {
    daemon.close();
    cleanupSocket(socketPath);
  }
};

const startClient = (socketPath: string, timeoutMs = 4000): Candidate1WorkerClient => {
  const client = new Candidate1WorkerClient({
    socketPath,
    identity: identityFor(),
    workerUrl,
    timeoutMs,
  });
  const started = client.start();
  expect(started.ok).toBe(true);
  return client;
};

describe("GH-602 recommended candidate 1 failure behaviour", () => {
  test("bridge exits when its input ends with no lingering process", async () => {
    const { daemon, socketPath } = await startDaemon("eof");
    const proc = Bun.spawn([process.execPath, prototypePath, "c1-stdio", "--socket", socketPath], {
      stdin: "pipe",
      stdout: "pipe",
      stderr: "pipe",
    });
    const stdoutReader = new StreamFrameReader(proc.stdout);
    const stderrText = new Response(proc.stderr).text();
    try {
      const ready = await withTimeout(stdoutReader.readFrame(5000), 5000, "ready frame");
      expect(ready.type).toBe(CONTROL_READY);

      proc.stdin.write(encodeControlFrame(CONTROL_REQUEST));
      await proc.stdin.flush();
      const reply = await withTimeout(stdoutReader.readFrame(5000), 5000, "reply frame");
      expect(reply.type).toBe(CONTROL_REPLY);
      const replyJson = JSON.parse(new TextDecoder().decode(reply.body)) as {
        readonly requestId?: number;
      };
      expect(typeof replyJson.requestId).toBe("number");
      const observed = await daemon.observe();
      expect(observed.hellos.length).toBe(1);
      expect(observed.requests.length).toBe(1);

      const pid = proc.pid;
      await proc.stdin.end();
      const exitCode = await withTimeout(proc.exited, 2000, "bridge process exit");
      expect(exitCode).toBe(0);
      expect(isProcessAlive(pid)).toBe(false);
      const stderr = await stderrText;
      expect(stderr).toBe("");
    } finally {
      try {
        proc.kill();
      } catch {
        // already exited
      }
      await stopDaemon(daemon, socketPath);
    }
  }, 15000);

  test("client maps the death of the bridge to typed error state.service.unavailable", async () => {
    const { daemon, socketPath } = await startDaemon("death");
    const client = new Candidate1WorkerClient({
      socketPath,
      identity: identityFor(),
      workerUrl,
      timeoutMs: 400,
    });
    try {
      expect(client.start().ok).toBe(true);
      const alive = client.exchange();
      expect(alive.ok).toBe(true);

      // Terminate the bridge worker abruptly (no client flag), then call the
      // synchronous exchange path: the client must map the death to the typed
      // state.service.unavailable code rather than throwing or hanging.
      client.terminateWorkerAbruptly();
      const dead = client.exchange();
      expect(dead.ok).toBe(false);
      if (!dead.ok) {
        expect(dead.error.code).toBe("state.service.unavailable");
      }
    } finally {
      client.terminateWorker();
      await stopDaemon(daemon, socketPath);
    }
  }, 15000);

  test("after daemon restart the bridge reconnects and runs hello again with the same process identity", async () => {
    const { daemon, socketPath } = await startDaemon("rehello");
    const identity = identityFor();
    const client = new Candidate1WorkerClient({
      socketPath,
      identity,
      workerUrl,
      timeoutMs: 4000,
    });
    try {
      expect(client.start().ok).toBe(true);
      const first = client.exchange();
      expect(first.ok).toBe(true);
      const before = await daemon.observe();
      expect(before.hellos.length).toBe(1);
      const firstHello = before.hellos[0];

      await daemon.stop();
      await daemon.start();

      const second = client.exchange();
      expect(second.ok).toBe(true);
      const after = await daemon.observe();
      expect(after.hellos.length).toBe(2);
      const secondHello = after.hellos[1];
      expect(secondHello?.connectionIndex).not.toBe(firstHello?.connectionIndex);
      expect(secondHello?.client).toEqual(firstHello?.client);
      expect(secondHello?.client).toEqual({
        pid: identity.pid,
        processStartMs: identity.processStartMs,
        buildId: identity.buildId,
      });
    } finally {
      client.terminateWorker();
      await stopDaemon(daemon, socketPath);
    }
  }, 15000);

  test("request ids are not reset across reconnect and daemon restart", async () => {
    const { daemon, socketPath } = await startDaemon("ids");
    const client = startClient(socketPath);
    try {
      const first = client.exchange();
      expect(first.ok).toBe(true);
      const before = await daemon.observe();
      expect(before.hellos.length).toBe(1);
      expect(before.requests.length).toBe(1);
      const firstHelloId = before.hellos[0]?.requestId as number;
      const firstRequestId = before.requests[0]?.requestId as number;
      expect(firstHelloId).toBe(1);
      expect(firstRequestId).toBeGreaterThan(firstHelloId);

      await daemon.stop();
      await daemon.start();

      const second = client.exchange();
      expect(second.ok).toBe(true);
      const third = client.exchange();
      expect(third.ok).toBe(true);

      const after = await daemon.observe();
      expect(after.hellos.length).toBe(2);
      expect(after.requests.length).toBe(3);
      const ids = [
        ...before.hellos.map((hello) => hello.requestId),
        ...before.requests.map((request) => request.requestId),
        ...after.hellos.slice(before.hellos.length).map((hello) => hello.requestId),
        ...after.requests.slice(before.requests.length).map((request) => request.requestId),
      ];
      const unique = new Set(ids);
      expect(unique.size).toBe(ids.length);
      const secondHelloId = after.hellos[1]?.requestId as number;
      const newRequestIds = after.requests
        .slice(before.requests.length)
        .map((request) => request.requestId);
      expect(secondHelloId).toBeGreaterThan(firstRequestId);
      expect(newRequestIds[0]).toBeGreaterThan(secondHelloId);
      expect(newRequestIds[1]).toBeGreaterThan(newRequestIds[0] as number);
      // The only request id equal to the initial id is the first hello; no id
      // resets to 1 after the reconnect and restart.
      expect(ids.filter((id) => id === firstHelloId).length).toBe(1);
      expect(after.requests.every((request) => request.requestId !== firstHelloId)).toBe(true);
    } finally {
      client.terminateWorker();
      await stopDaemon(daemon, socketPath);
    }
  }, 15000);
});
