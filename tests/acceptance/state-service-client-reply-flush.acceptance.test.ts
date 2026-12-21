/**
 * GH-540 acceptance — AC-05 (PROOF-05, TC-04): command-level security and data
 * acceptance for the resident state service synchronous client transport reply
 * flush.
 *
 * Security half: an unreachable socket path or socket error, a non-responding
 * socket under a configured bounded timeout, and a reply that never supplies
 * two complete frames all throw `state.service.unavailable` (never returning
 * partial frames), and the thrown code and detail literals leak neither an
 * injected secret value nor the socket path.
 *
 * Data half: a real Unix-socket readRecords reply frame above 600,000 bytes
 * driven through `createNodeServiceClientTransport.exchange` yields exactly
 * two byte-exact complete frames and decodes every seeded record without
 * `incomplete-reply`; and live-service `queue list --json` and
 * `queue add GH-901 --json` through the production CLI composition over a store
 * whose queue read reply frame exceeds 600,000 bytes exit 0 without
 * `state.service.unavailable` and preserve record integrity.
 *
 * The synchronous exchange blocks the parent event loop, so every socket
 * service (including the test doubles for hang and partial reply) runs in a
 * separate child process. On the base the large-reply cases fail with the
 * transport's truncated reply; the refusal and leakage cases stay covered. The
 * file is authored before any coder phase (PH-01).
 */
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import {
  createNodeServiceClientTransport,
  createNodeServiceEdge,
} from "../../packages/adapters/src/service/index";
import { type CommandProgram, runCli } from "../../packages/cli/src/index";
import { createProductionComposer } from "../../packages/cli/src/production";
import { STATE_PROTOCOL_VERSION } from "../../packages/core/src/contracts/index";
import { daemonScopeDigest } from "../../packages/core/src/domain/daemon-lock";
import {
  decodeStateServiceFrame,
  encodeStateServiceFrame,
} from "../../packages/core/src/state/service/index";
import { productionStateRoot } from "../fixtures/daemon/mount-harness";
import { createRepository } from "../fixtures/projects/temp-repos";
import { bufferSink, SYNTHETIC_BRAND } from "../golden/helpers";

setDefaultTimeout(180_000);

const TMP = join(process.cwd(), "tmp", "tmpdir");
const PIPE_BUFFER_BYTES = 65_536;
const LARGE_REPLY_FRAME_BYTES = 600_000;
const LEAK_CANARY = "GH540-INJECTED-LEAK_CANARY-5f4d2c";
const LARGE_RECORD_COUNT = 90;
const LARGE_RECORD_PAYLOAD = "x".repeat(8_000);
const QUEUE_SEEDED_ENTRY_COUNT = 420;
const QUEUE_ENTRY_REPOSITORY_BYTES = 1_500;
const QUEUE_FILLER_PRIORITY = 200;
const CLIENT_IDENTITY = { pid: 4242, processStartMs: 1, buildId: "test-client" } as const;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const fileUrl = (relativePath: string): string =>
  pathToFileURL(join(process.cwd(), relativePath)).href;

const frameBoundary = (frame: Uint8Array): void => {
  expect(frame.length).toBeGreaterThanOrEqual(4);
  if (frame.length < 4) return;
  const declared = new DataView(frame.buffer, frame.byteOffset, 4).getUint32(0, false);
  expect(declared).toBe(frame.length - 4);
};

const splitFrames = (bytes: Uint8Array): readonly Uint8Array[] => {
  const frames: Uint8Array[] = [];
  let offset = 0;
  while (offset + 4 <= bytes.length) {
    const declared = new DataView(bytes.buffer, bytes.byteOffset + offset, 4).getUint32(0, false);
    const end = offset + 4 + declared;
    if (end > bytes.length) break;
    frames.push(bytes.slice(offset, end));
    offset = end;
  }
  return frames;
};

const helloFrame = (requestId = 1): Uint8Array => {
  const encoded = encodeStateServiceFrame({
    frame: "hello",
    requestId,
    minVersion: STATE_PROTOCOL_VERSION,
    maxVersion: STATE_PROTOCOL_VERSION,
    client: CLIENT_IDENTITY,
  });
  if (!encoded.ok) throw new Error(encoded.error.detail);
  return encoded.value;
};

const readRecordsRequestFrame = (requestId: number, atSeq: number): Uint8Array => {
  const encoded = encodeStateServiceFrame({
    frame: "request",
    requestId,
    operation: "readRecords",
    readRecords: { atSeq },
  });
  if (!encoded.ok) throw new Error(encoded.error.detail);
  return encoded.value;
};

type ChildConfig = {
  readonly base: string;
  readonly mode: "service" | "hang" | "partial";
  readonly hostRoot: string;
  readonly stateRoot: string;
  readonly socketPath: string;
  readonly captureDir: string;
  readonly recordsKind?: "large-records" | "queue";
};

const childSource = (): string => `const { readFileSync, writeFileSync } = await import("node:fs");
const { join } = await import("node:path");
const { createServer } = await import("node:net");
const config = JSON.parse(readFileSync(process.argv[2], "utf8"));
if (config.mode === "hang") {
  const server = createServer(() => {});
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(config.socketPath, resolve);
  });
  process.stdout.write("READY\\n");
} else if (config.mode === "partial") {
  const payload = Buffer.from(JSON.stringify({ frame: "hello-reply", requestId: 1, reply: { version: "state.protocol.v1", shards: [] } }));
  const frame = Buffer.alloc(4 + payload.length);
  frame.writeUInt32BE(payload.length, 0);
  payload.copy(frame, 4);
  const server = createServer((socket) => {
    socket.once("data", () => {
      socket.write(frame);
    });
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(config.socketPath, resolve);
  });
  process.stdout.write("READY\\n");
} else {
  const { createNodeServiceTransport } = await import(${JSON.stringify(fileUrl("packages/adapters/src/service/index.ts"))});
  const { createStateServiceServer, createStateServiceGroupCommitWriter } = await import(${JSON.stringify(fileUrl("packages/core/src/state/service/index.ts"))});
  const { foldOutboxLag } = await import(${JSON.stringify(fileUrl("packages/core/src/domain/outbox-async.ts"))});
  const { buildRecord } = await import(${JSON.stringify(fileUrl("packages/core/src/state/ledger.ts"))});
  const { buildServiceBackend, createMemoryEdge } = await import(${JSON.stringify(fileUrl("tests/fixtures/state/service-harness.ts"))});
  const records = config.recordsKind === "queue"
    ? Array.from({ length: ${QUEUE_SEEDED_ENTRY_COUNT} }, (_value, index) => {
        const ref = index === 0 ? "GH-320" : "GH-" + String(9100 + index);
        return buildRecord("queue.entry", "queue.entries:" + ref, index + 1, {
          schema: "delivery.queue.entry.v1",
          ref,
          repository: "github.com/acme/" + "r".repeat(${QUEUE_ENTRY_REPOSITORY_BYTES}),
          repositoryRoot: "/tmp/acme-repo",
          priority: index === 0 ? 1 : ${QUEUE_FILLER_PRIORITY},
          recordedAt: "2026-11-07T10:00:00Z",
        });
      })
    : Array.from({ length: ${LARGE_RECORD_COUNT} }, (_value, index) => buildRecord("park", "shard:" + String(index + 1), index + 1, { chunk: "x".repeat(${LARGE_RECORD_PAYLOAD.length}) }));
  const edge = createMemoryEdge();
  const baseBackend = buildServiceBackend({ edge, root: config.stateRoot, records });
  const writer = createStateServiceGroupCommitWriter(baseBackend.edge, baseBackend.engine);
  const server = createStateServiceServer({
    buildId: "test-build",
    primaryRoot: config.stateRoot,
    servedRoots: [config.stateRoot],
    now: baseBackend.edge.now,
    foldOutboxLag,
    load: () => ({ ok: true, value: baseBackend.engine }),
    commit: (_root, _engine, requests) => {
      const committed = writer.appendBatch({ path: baseBackend.ledgerPath }, requests);
      return committed.ok
        ? { ok: true, value: { outcomes: committed.value.outcomes, records: committed.value.records.length, fsyncLatencyMs: committed.value.fsyncLatencyMs } }
        : { ok: false, error: { reason: "service-unavailable", detail: committed.detail } };
    },
    admin: (_root, request) => {
      if (request.operation === "fence") return { ok: true, value: { held: false, stale: false } };
      if (request.operation === "replaceDocument") {
        return {
          ok: true,
          value: {
            name: request.document.name,
            path: config.stateRoot + "/documents.default/" + request.document.name,
            sequence: baseBackend.engine.currentSeq(),
          },
        };
      }
      return { ok: false, error: { reason: "service-unavailable", detail: "admin operation not composed by the acceptance fixture" } };
    },
    status: (root, engine) => ({
      root,
      seq: engine.currentSeq(),
      byteOffset: engine.currentByteOffset(),
      lastChecksum: engine.currentChecksum(),
      records: engine.recordCount(),
    }),
  });
  const transport = createNodeServiceTransport({ root: config.hostRoot, socketPath: config.socketPath, lockOwned: () => true });
  let connectionIndex = 0;
  await transport.listen((connection) => {
    connectionIndex += 1;
    const index = connectionIndex;
    const captured = [];
    const wrapped = {
      id: connection.id,
      write: (bytes) => {
        captured.push(Buffer.from(bytes));
        writeFileSync(join(config.captureDir, "connection-" + String(index) + ".bin"), Buffer.concat(captured));
        connection.write(bytes);
      },
      onBytes: (handler) => connection.onBytes(handler),
      onClose: (handler) => connection.onClose(handler),
      close: () => connection.close(),
    };
    const session = server.openConnection(wrapped);
    wrapped.onBytes((bytes) => {
      for (const encoded of session.receive(bytes)) wrapped.write(encoded);
    });
    wrapped.onClose(() => session.close());
  });
  process.stdout.write("READY\\n");
}
`;

const readReady = async (proc: ReturnType<typeof Bun.spawn>): Promise<void> => {
  const reader = proc.stdout.getReader();
  const decoder = new TextDecoder();
  let text = "";
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) {
      const stderr = await new Response(proc.stderr).text();
      throw new Error(`service child exited before READY: ${stderr}`);
    }
    text += decoder.decode(chunk.value, { stream: true });
    if (text.includes("READY")) {
      reader.releaseLock();
      return;
    }
  }
};

const startChild = async (
  config: ChildConfig,
): Promise<{
  readonly process: ReturnType<typeof Bun.spawn>;
  readonly dispose: () => Promise<void>;
}> => {
  const scriptPath = join(config.base, "service-child.ts");
  writeFileSync(scriptPath, childSource());
  const configPath = join(config.base, "service-child-config.json");
  writeFileSync(configPath, JSON.stringify(config));
  const proc = Bun.spawn([process.execPath, scriptPath, configPath], {
    cwd: process.cwd(),
    stdout: "pipe",
    stderr: "pipe",
  });
  try {
    await readReady(proc);
  } catch (error) {
    proc.kill();
    throw error;
  }
  return {
    process: proc,
    dispose: async () => {
      proc.kill();
      await proc.exited;
    },
  };
};

const makeHostRoot = (base: string): string => {
  const hostRoot = join(base, "host");
  mkdirSync(hostRoot, { recursive: true, mode: 0o700 });
  chmodSync(hostRoot, 0o700);
  return hostRoot;
};

const makeCaptureDir = (base: string): string => {
  const captureDir = join(base, "captures");
  mkdirSync(captureDir, { recursive: true });
  return captureDir;
};

describe("AC-05 security — refusal outcomes and no secret or socket-path leakage", () => {
  test("an unreachable socket path and a socket error throw state.service.unavailable socket-unreachable without leaking the secret or socket path", async () => {
    mkdirSync(TMP, { recursive: true });
    const root = mkdtempSync(join(TMP, "gh540-accept-unreachable-"));
    chmodSync(root, 0o700);
    try {
      const secretSocketPath = join(root, `secret-${LEAK_CANARY}.sock`);
      const missingTransport = createNodeServiceClientTransport({
        root,
        socketPath: secretSocketPath,
        environment: { PATH: process.env.PATH ?? "/usr/bin:/bin", GH540_TEST_CANARY: LEAK_CANARY },
        timeoutMs: 2_000,
      });
      let missingThrown: unknown;
      let missingReturned: readonly Uint8Array[] | undefined;
      try {
        missingReturned = missingTransport.exchange({
          hello: helloFrame(1),
          request: readRecordsRequestFrame(2, 1),
        });
      } catch (error) {
        missingThrown = error;
      }
      expect(missingReturned).toBeUndefined();
      expect(isObject(missingThrown)).toBe(true);
      if (!isObject(missingThrown)) return;
      expect(missingThrown["code"]).toBe("state.service.unavailable");
      expect(missingThrown["detail"]).toBe("socket-unreachable");
      const missingText = JSON.stringify(missingThrown);
      expect(missingText).not.toContain(LEAK_CANARY);
      expect(missingText).not.toContain(secretSocketPath);
      expect(missingText).not.toContain(root);

      const regularFileSocket = join(root, "not-a-socket");
      writeFileSync(regularFileSocket, "not a socket");
      const errorTransport = createNodeServiceClientTransport({
        root,
        socketPath: regularFileSocket,
        environment: { PATH: process.env.PATH ?? "/usr/bin:/bin", GH540_TEST_CANARY: LEAK_CANARY },
        timeoutMs: 2_000,
      });
      let errorThrown: unknown;
      let errorReturned: readonly Uint8Array[] | undefined;
      try {
        errorReturned = errorTransport.exchange({
          hello: helloFrame(1),
          request: readRecordsRequestFrame(2, 1),
        });
      } catch (error) {
        errorThrown = error;
      }
      expect(errorReturned).toBeUndefined();
      expect(isObject(errorThrown)).toBe(true);
      if (!isObject(errorThrown)) return;
      expect(errorThrown["code"]).toBe("state.service.unavailable");
      expect(errorThrown["detail"]).toBe("socket-unreachable");
      const errorText = JSON.stringify(errorThrown);
      expect(errorText).not.toContain(LEAK_CANARY);
      expect(errorText).not.toContain(regularFileSocket);
      expect(errorText).not.toContain(root);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);

  test("a non-responding socket throws state.service.unavailable socket-unreachable within the configured timeout bound", async () => {
    mkdirSync(TMP, { recursive: true });
    const base = mkdtempSync(join(TMP, "gh540-accept-timeout-"));
    const hostRoot = makeHostRoot(base);
    const stateRoot = join(base, "state");
    mkdirSync(stateRoot, { recursive: true, mode: 0o700 });
    const captureDir = makeCaptureDir(base);
    const socketPath = join(hostRoot, `secret-${LEAK_CANARY}.sock`);
    const child = await startChild({
      base,
      mode: "hang",
      hostRoot,
      stateRoot,
      socketPath,
      captureDir,
    });
    try {
      const timeoutMs = 500;
      const transport = createNodeServiceClientTransport({
        root: hostRoot,
        socketPath,
        environment: { PATH: process.env.PATH ?? "/usr/bin:/bin", GH540_TEST_CANARY: LEAK_CANARY },
        timeoutMs,
      });
      const started = Date.now();
      let thrown: unknown;
      let returned: readonly Uint8Array[] | undefined;
      try {
        returned = transport.exchange({
          hello: helloFrame(1),
          request: readRecordsRequestFrame(2, 1),
        });
      } catch (error) {
        thrown = error;
      }
      const elapsedMs = Date.now() - started;
      expect(returned).toBeUndefined();
      expect(isObject(thrown)).toBe(true);
      if (!isObject(thrown)) return;
      expect(thrown["code"]).toBe("state.service.unavailable");
      expect(thrown["detail"]).toBe("socket-unreachable");
      expect(elapsedMs).toBeLessThan(10_000);
      const text = JSON.stringify(thrown);
      expect(text).not.toContain(LEAK_CANARY);
      expect(text).not.toContain(socketPath);
      expect(text).not.toContain(hostRoot);
    } finally {
      await child.dispose();
      rmSync(base, { recursive: true, force: true });
    }
  }, 30_000);

  test("a reply with only one complete frame throws state.service.unavailable and never returns partial frames", async () => {
    mkdirSync(TMP, { recursive: true });
    const base = mkdtempSync(join(TMP, "gh540-accept-partial-"));
    const hostRoot = makeHostRoot(base);
    const stateRoot = join(base, "state");
    mkdirSync(stateRoot, { recursive: true, mode: 0o700 });
    const captureDir = makeCaptureDir(base);
    const socketPath = join(hostRoot, `secret-${LEAK_CANARY}.sock`);
    const child = await startChild({
      base,
      mode: "partial",
      hostRoot,
      stateRoot,
      socketPath,
      captureDir,
    });
    try {
      const transport = createNodeServiceClientTransport({
        root: hostRoot,
        socketPath,
        environment: { PATH: process.env.PATH ?? "/usr/bin:/bin", GH540_TEST_CANARY: LEAK_CANARY },
        timeoutMs: 500,
      });
      let thrown: unknown;
      let returned: readonly Uint8Array[] | undefined;
      try {
        returned = transport.exchange({
          hello: helloFrame(1),
          request: readRecordsRequestFrame(2, 1),
        });
      } catch (error) {
        thrown = error;
      }
      expect(returned).toBeUndefined();
      expect(isObject(thrown)).toBe(true);
      if (!isObject(thrown)) return;
      expect(thrown["code"]).toBe("state.service.unavailable");
      expect(typeof thrown["detail"]).toBe("string");
      const text = JSON.stringify(thrown);
      expect(text).not.toContain(LEAK_CANARY);
      expect(text).not.toContain(socketPath);
      expect(text).not.toContain(hostRoot);
    } finally {
      await child.dispose();
      rmSync(base, { recursive: true, force: true });
    }
  }, 30_000);
});

describe("AC-05 data — a readRecords reply larger than the pipe buffer arrives intact", () => {
  test("exchange returns two byte-exact complete frames and decodes every seeded record for a reply frame above 600,000 bytes", async () => {
    mkdirSync(TMP, { recursive: true });
    const base = mkdtempSync(join(TMP, "gh540-accept-large-read-"));
    const hostRoot = makeHostRoot(base);
    const stateRoot = join(base, "state");
    mkdirSync(stateRoot, { recursive: true, mode: 0o700 });
    const captureDir = makeCaptureDir(base);
    const socketPath = join(hostRoot, "state-service.sock");
    const child = await startChild({
      base,
      mode: "service",
      hostRoot,
      stateRoot,
      socketPath,
      captureDir,
      recordsKind: "large-records",
    });
    try {
      expect(LARGE_REPLY_FRAME_BYTES).toBeGreaterThan(PIPE_BUFFER_BYTES);
      const transport = createNodeServiceClientTransport({
        root: hostRoot,
        socketPath,
        environment: { PATH: process.env.PATH ?? "/usr/bin:/bin" },
      });
      const frames = transport.exchange({
        hello: helloFrame(1),
        request: readRecordsRequestFrame(2, LARGE_RECORD_COUNT),
      });
      expect(frames).toHaveLength(2);
      const helloReply = frames[0];
      const response = frames[1];
      expect(helloReply).toBeDefined();
      expect(response).toBeDefined();
      if (helloReply === undefined || response === undefined) return;

      expect(response.length).toBeGreaterThan(LARGE_REPLY_FRAME_BYTES);
      frameBoundary(helloReply);
      frameBoundary(response);

      const capturedFrames = splitFrames(
        new Uint8Array(readFileSync(join(captureDir, "connection-1.bin"))),
      );
      expect(capturedFrames).toHaveLength(2);
      const capturedHello = capturedFrames[0];
      const capturedResponse = capturedFrames[1];
      expect(capturedHello).toBeDefined();
      expect(capturedResponse).toBeDefined();
      if (capturedHello === undefined || capturedResponse === undefined) return;
      expect(Buffer.compare(Buffer.from(helloReply), Buffer.from(capturedHello))).toBe(0);
      expect(Buffer.compare(Buffer.from(response), Buffer.from(capturedResponse))).toBe(0);

      const decodedHello = decodeStateServiceFrame(helloReply);
      expect(decodedHello.ok).toBe(true);
      if (decodedHello.ok) expect(decodedHello.value.frame).toBe("hello-reply");

      const decoded = decodeStateServiceFrame(response);
      expect(decoded.ok).toBe(true);
      if (!decoded.ok) return;
      expect(decoded.value.frame).toBe("response");
      if (decoded.value.frame !== "response") return;
      expect(decoded.value.operation).toBe("readRecords");
      const body = decoded.value.body;
      expect(isObject(body)).toBe(true);
      if (!isObject(body)) return;
      const records = body["records"];
      expect(Array.isArray(records)).toBe(true);
      if (!Array.isArray(records)) return;
      expect(records).toHaveLength(LARGE_RECORD_COUNT);
      const typedRecords = records.filter(isObject);
      expect(typedRecords).toHaveLength(LARGE_RECORD_COUNT);
      expect(typedRecords.map((record) => record["key"])).toEqual(
        Array.from({ length: LARGE_RECORD_COUNT }, (_value, index) => `shard:${index + 1}`),
      );
      expect(typedRecords.map((record) => record["sequence"])).toEqual(
        Array.from({ length: LARGE_RECORD_COUNT }, (_value, index) => index + 1),
      );
      for (const record of typedRecords) {
        const payload = record["payload"];
        expect(isObject(payload)).toBe(true);
        if (isObject(payload)) expect(payload["chunk"]).toBe(LARGE_RECORD_PAYLOAD);
      }
    } finally {
      await child.dispose();
      rmSync(base, { recursive: true, force: true });
    }
  }, 30_000);
});

describe("AC-05 data — live-service queue commands over a large queue read frame", () => {
  test("queue list --json and queue add GH-901 --json exit 0 with no state.service.unavailable and preserve record integrity", async () => {
    mkdirSync(TMP, { recursive: true });
    const base = mkdtempSync(join(TMP, "gh540-accept-queue-"));
    const cwd = createRepository(base, "checkout");
    const home = join(base, "home");
    mkdirSync(home, { recursive: true });
    const hostRoot = makeHostRoot(base);
    const captureDir = makeCaptureDir(base);
    const brand = SYNTHETIC_BRAND;
    const stateRootEnv = `${brand.environmentPrefix.toUpperCase().replace(/_+$/u, "")}_STATE_DIR`;
    const environment: Readonly<Record<string, string>> = {
      HOME: home,
      PATH: "/usr/bin:/bin",
      [stateRootEnv]: hostRoot,
    };
    const stateRoot = productionStateRoot({
      environment,
      cwd,
      homeDirectory: home,
      brand,
    });
    mkdirSync(stateRoot, { recursive: true, mode: 0o700 });
    const socketPath = join(hostRoot, "state-service.sock");
    const liveStartMs = createNodeServiceEdge().processStartTimeMs?.(process.pid);
    if (liveStartMs === undefined) throw new Error("fixture: process start time unavailable");
    writeFileSync(
      join(hostRoot, "state-service.lock"),
      `${JSON.stringify({
        token: "lock-live",
        pid: process.pid,
        processStartMs: liveStartMs,
        buildId: "test-client",
        acquiredAtMs: 1,
        scope: daemonScopeDigest(stateRoot),
      })}\n`,
    );
    const child = await startChild({
      base,
      mode: "service",
      hostRoot,
      stateRoot,
      socketPath,
      captureDir,
      recordsKind: "queue",
    });
    try {
      const program = (await createProductionComposer({
        harnessVersionProbe: async () => ({
          status: "answered" as const,
          stdout: "opencode v2.3.2",
        }),
        environment,
        cwd,
        homeDirectory: home,
        workingName: brand.binaryName,
        processId: 4242,
        signalHost: { once: () => undefined, removeListener: () => undefined },
      })(brand)) as CommandProgram;
      let tick = 0;
      const run = async (
        argv: readonly string[],
      ): Promise<{
        readonly exitCode: number;
        readonly stdout: string;
        readonly stderr: string;
      }> => {
        tick += 1;
        const stdout = bufferSink();
        const stderr = bufferSink();
        const exitCode = await runCli(
          argv,
          { stdout, stderr },
          {
            brand,
            clock: { now: () => 1_700_000_000_000 + tick },
            newRunId: () => `run-gh540-accept-${tick}`,
            secrets: [],
            program,
          },
        );
        return { exitCode, stdout: stdout.value, stderr: stderr.value };
      };

      const listed = await run(["queue", "list", "--json"]);
      expect(listed.exitCode, `${listed.stdout}\n${listed.stderr}`).toBe(0);
      expect(`${listed.stdout}${listed.stderr}`).not.toContain("state.service.unavailable");

      const added = await run(["queue", "add", "GH-901", "--json"]);
      expect(added.exitCode, `${added.stdout}\n${added.stderr}`).toBe(0);
      expect(`${added.stdout}${added.stderr}`).not.toContain("state.service.unavailable");

      const relisted = await run(["queue", "list", "--json"]);
      expect(relisted.exitCode, `${relisted.stdout}\n${relisted.stderr}`).toBe(0);
      expect(`${relisted.stdout}${relisted.stderr}`).not.toContain("state.service.unavailable");
      const listData = JSON.parse(relisted.stdout) as {
        readonly data?: { readonly entries?: readonly { readonly ref?: string }[] };
      };
      const refs = (listData.data?.entries ?? []).map((entry) => entry.ref);
      expect(refs).toContain("GH-320");
      expect(refs).toContain("GH-901");

      const captureFiles = readdirSync(captureDir)
        .filter((name) => name.endsWith(".bin"))
        .sort();
      expect(captureFiles.length).toBeGreaterThan(0);
      let queueReadResponseFrames = 0;
      let largestQueueReadFrame = 0;
      let observedSeededQueueRecord = false;
      for (const file of captureFiles) {
        const frames = splitFrames(new Uint8Array(readFileSync(join(captureDir, file))));
        for (const frame of frames) {
          frameBoundary(frame);
          const decoded = decodeStateServiceFrame(frame);
          expect(decoded.ok).toBe(true);
          if (!decoded.ok) continue;
          if (decoded.value.frame !== "response") continue;
          if (decoded.value.operation !== "readRecords") continue;
          queueReadResponseFrames += 1;
          largestQueueReadFrame = Math.max(largestQueueReadFrame, frame.length);
          const body = decoded.value.body;
          if (!isObject(body)) continue;
          const records = body["records"];
          if (!Array.isArray(records)) continue;
          for (const record of records) {
            if (isObject(record) && record["key"] === "queue.entries:GH-320") {
              observedSeededQueueRecord = true;
            }
          }
        }
      }
      expect(queueReadResponseFrames).toBeGreaterThan(0);
      expect(largestQueueReadFrame).toBeGreaterThan(LARGE_REPLY_FRAME_BYTES);
      expect(observedSeededQueueRecord).toBe(true);
    } finally {
      await child.dispose();
      rmSync(base, { recursive: true, force: true });
    }
  }, 30_000);
});
