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
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

import {
  createNodeServiceClientTransport,
  createNodeServiceEdge,
} from "../../packages/adapters/src/service/index";
import { type CommandProgram, runCli } from "../../packages/cli/src/index";
import { createProductionComposer } from "../../packages/cli/src/production";
import {
  appendCommandReceipt,
  appendDaemonLane,
  claimQueueLease,
  declareQueueEntry,
  queueLaneLeaseRecordKey,
  readDaemonLanes,
  readQueueLeases,
  reconcileDaemon,
} from "../../packages/core/src/app/index";
import { resolveBrandIdentity } from "../../packages/core/src/branding";
import {
  COMMAND_RECEIPT_SCHEMA,
  DAEMON_LANE_PAYLOAD_SCHEMA,
  type DaemonRecoveryPort,
  type EconomicsExhaustionRecord,
  type EconomicsRestartRecord,
  QUEUE_LEASE_RECORD_KIND,
  QUEUE_LEASE_SCHEMA,
  STATE_PROTOCOL_VERSION,
  type StateServiceFrame,
} from "../../packages/core/src/contracts/index";
import { daemonScopeDigest } from "../../packages/core/src/domain/daemon-lock";
import {
  decodeStateServiceFrame,
  encodeStateServiceFrame,
} from "../../packages/core/src/state/service/index";
import { productionStateRoot } from "../fixtures/daemon/mount-harness";
import { createRepository } from "../fixtures/projects/temp-repos";
import { makeAuditStore, removeRoot } from "../fixtures/state/harness";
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

/* ------------------------------ GH-417 acceptance ------------------------ */

const GH417_REPO = "github.com/acme/widgets";
const GH417_NOW_ISO = "2026-12-29T10:00:00Z";
const GH417_NOW_MS = Date.parse(GH417_NOW_ISO);
const GH417_TTL_MS = 90_000;
const gh417ResolvedBrand = resolveBrandIdentity({ workingName: "jaiship" });
if (!gh417ResolvedBrand.ok) throw new Error("fixture: jaiship brand did not resolve");
const GH417_BRAND = gh417ResolvedBrand.value;
const GH417_STATE_ENV = `${GH417_BRAND.environmentPrefix.replace(/_+$/u, "").toUpperCase()}_STATE_DIR`;
const GH417_BIN = join(process.cwd(), "packages", "cli", "bin", "jaiship.ts");
const GH417_SEED_COUNT = 90;
const GH417_SEED_PAYLOAD = "y".repeat(8_000);

const gh417Exchange = (
  hostRoot: string,
  socketPath: string,
  request: Record<string, unknown>,
  timeoutMs = 30_000,
): readonly StateServiceFrame[] => {
  const helloEncoded = encodeStateServiceFrame({
    frame: "hello",
    requestId: 1,
    minVersion: STATE_PROTOCOL_VERSION,
    maxVersion: STATE_PROTOCOL_VERSION,
    client: { pid: 4242, processStartMs: 1, buildId: "gh417-accept" },
  });
  if (!helloEncoded.ok) throw new Error(helloEncoded.error.detail);
  const requestEncoded = encodeStateServiceFrame({
    frame: "request",
    requestId: 2,
    ...request,
  } as never);
  if (!requestEncoded.ok) throw new Error(requestEncoded.error.detail);
  const transport = createNodeServiceClientTransport({
    root: hostRoot,
    socketPath,
    environment: { PATH: "/usr/bin:/bin" },
    timeoutMs,
  });
  const frames = transport.exchange({ hello: helloEncoded.value, request: requestEncoded.value });
  const decodedFrames: StateServiceFrame[] = [];
  for (const frame of frames) {
    const decoded = decodeStateServiceFrame(frame);
    if (decoded.ok) decodedFrames.push(decoded.value);
  }
  return decodedFrames;
};

const gh417FindNamedEntries = (root: string, names: readonly string[]): string[] => {
  if (!existsSync(root)) return [];
  const found: string[] = [];
  const walk = (directory: string): void => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) {
        walk(path);
      } else if (names.includes(entry.name)) {
        found.push(path);
      }
    }
  };
  walk(root);
  return found;
};

const gh417ClientSource = (): string => `import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
const transportModule = await import(${JSON.stringify(fileUrl("packages/adapters/src/service/index.ts"))});
const serviceModule = await import(${JSON.stringify(fileUrl("packages/core/src/state/service/index.ts"))});
const config = JSON.parse(readFileSync(process.argv[2], "utf8"));
const encode = (frame) => {
  const encoded = serviceModule.encodeStateServiceFrame(frame);
  if (!encoded.ok) throw new Error(encoded.error.detail);
  return encoded.value;
};
const hello = encode({ frame: "hello", requestId: 1, minVersion: "state.protocol.v1", maxVersion: "state.protocol.v1", client: { pid: 4242, processStartMs: 1, buildId: "gh417-client" } });
const request = encode({ frame: "request", requestId: 2, shard: { root: config.root, shard: "group" }, operation: "readRecords", readRecords: { atSeq: config.atSeq, keyPrefix: "shard:" } });
const transport = transportModule.createNodeServiceClientTransport({ root: config.hostRoot, socketPath: config.socketPath, environment: { PATH: "/usr/bin:/bin" }, timeoutMs: 30000 });
try {
  const frames = transport.exchange({ hello: hello, request: request });
  if (frames.length !== 2) {
    writeFileSync(config.resultPath, JSON.stringify({ ok: false, detail: "frame-count:" + frames.length }));
    process.exit(2);
  }
  const response = frames[1];
  const declared = new DataView(response.buffer, response.byteOffset, 4).getUint32(0, false);
  if (declared !== response.length - 4) {
    writeFileSync(config.resultPath, JSON.stringify({ ok: false, detail: "frame-boundary" }));
    process.exit(3);
  }
  const decoded = serviceModule.decodeStateServiceFrame(response);
  if (!decoded.ok || decoded.value.frame !== "response") {
    writeFileSync(config.resultPath, JSON.stringify({ ok: false, detail: decoded.ok ? String(decoded.value.frame) : decoded.error.detail }));
    process.exit(4);
  }
  const body = decoded.value.body;
  const records = body && Array.isArray(body.records) ? body.records : [];
  const lastIndex = records.length - 1;
  const result = {
    ok: true,
    frameBytes: response.length,
    recordCount: records.length,
    firstKey: records.length > 0 ? records[0].key : null,
    lastKey: lastIndex >= 0 ? records[lastIndex].key : null,
    digest: createHash("sha256").update(response).digest("hex"),
  };
  writeFileSync(config.resultPath, JSON.stringify(result));
} catch (error) {
  writeFileSync(config.resultPath, JSON.stringify({ ok: false, detail: String(error) }));
  process.exit(5);
}
`;

describe("GH-417 AC-19 data — host service concurrency rehearsal", () => {
  test("concurrent root-addressed clients on two roots plus a lazily admitted third root share one host service, lock and socket with byte-exact large replies, no cross-root write and a concurrent second start refused", async () => {
    mkdirSync(TMP, { recursive: true });
    const base = mkdtempSync(join(TMP, "gh417-accept-rehearsal-"));
    const hostRoot = makeHostRoot(base);
    const home = join(base, "home");
    mkdirSync(home, { recursive: true, mode: 0o700 });
    const repoA = createRepository(base, "repo-a");
    const repoB = createRepository(base, "repo-b");
    const environment: Record<string, string> = {
      HOME: home,
      PATH: `${dirname(process.execPath)}:${process.env.PATH ?? "/usr/local/bin:/usr/bin:/bin"}`,
      [GH417_STATE_ENV]: hostRoot,
    };
    const stateRootA = productionStateRoot({
      environment,
      cwd: repoA,
      homeDirectory: home,
      brand: GH417_BRAND,
    });
    const stateRootB = productionStateRoot({
      environment,
      cwd: repoB,
      homeDirectory: home,
      brand: GH417_BRAND,
    });
    mkdirSync(stateRootA, { recursive: true, mode: 0o700 });
    mkdirSync(stateRootB, { recursive: true, mode: 0o700 });
    const socketPath = join(hostRoot, "state-service.sock");
    const lockPath = join(hostRoot, "state-service.lock");
    const spawned: ReturnType<typeof Bun.spawn>[] = [];
    const service = Bun.spawn(
      [process.execPath, GH417_BIN, "--json", "state", "service", "start", "--foreground"],
      { cwd: repoA, env: environment, stdout: "ignore", stderr: "ignore" },
    );
    spawned.push(service);
    try {
      let readyLock: Record<string, unknown> | undefined;
      const deadline = Date.now() + 15_000;
      for (;;) {
        if (service.exitCode !== null) throw new Error("state service exited before ready");
        if (existsSync(lockPath) && existsSync(socketPath)) {
          try {
            const frames = gh417Exchange(hostRoot, socketPath, {
              operation: "status",
              shard: { root: stateRootA, shard: "group" },
            });
            if (
              frames.some((frame) => frame.frame === "response" && frame.operation === "status")
            ) {
              const parsed: unknown = JSON.parse(readFileSync(lockPath, "utf8"));
              if (isObject(parsed)) {
                readyLock = parsed;
                break;
              }
            }
          } catch {
            // service still starting
          }
        }
        if (Date.now() >= deadline) throw new Error("timed out waiting for the host state service");
        await Bun.sleep(50);
      }
      expect(readyLock).toBeDefined();
      if (readyLock === undefined) return;

      const initialFrames = gh417Exchange(hostRoot, socketPath, { operation: "status" });
      const initialHello = initialFrames.find((frame) => frame.frame === "hello-reply");
      const initialRoots =
        initialHello !== undefined && initialHello.frame === "hello-reply"
          ? initialHello.reply.shards.map((shard) => shard.root)
          : [];
      expect(initialRoots).toContain(stateRootA);
      expect(initialRoots).toContain(stateRootB);
      expect(readyLock["scope"]).toBe(daemonScopeDigest(hostRoot));

      const repoC = createRepository(base, "repo-c");
      const stateRootC = productionStateRoot({
        environment,
        cwd: repoC,
        homeDirectory: home,
        brand: GH417_BRAND,
      });
      mkdirSync(stateRootC, { recursive: true, mode: 0o700 });
      const afterLazy = gh417Exchange(hostRoot, socketPath, {
        operation: "status",
        shard: { root: stateRootC, shard: "group" },
      });
      expect(
        afterLazy.some((frame) => frame.frame === "response" && frame.operation === "status"),
      ).toBe(true);
      const lazyHello = afterLazy.find((frame) => frame.frame === "hello-reply");
      const lazyRoots =
        lazyHello !== undefined && lazyHello.frame === "hello-reply"
          ? lazyHello.reply.shards.map((shard) => shard.root)
          : [];
      expect(lazyRoots).toContain(stateRootC);

      const seedRoot = (root: string): void => {
        const requests = Array.from({ length: GH417_SEED_COUNT }, (_value, index) => ({
          kind: "park",
          recordKey: `shard:${String(index + 1)}`,
          payload: { chunk: GH417_SEED_PAYLOAD },
        }));
        const frames = gh417Exchange(hostRoot, socketPath, {
          shard: { root, shard: "group" },
          operation: "appendBatch",
          appendBatch: { requests },
        });
        const response = frames.find(
          (frame) => frame.frame === "response" && frame.operation === "appendBatch",
        );
        expect(response, `appendBatch refused for root ${root}`).toBeDefined();
        if (response === undefined || response.frame !== "response") return;
        const body = response.body;
        const outcomes = isObject(body) && Array.isArray(body["outcomes"]) ? body["outcomes"] : [];
        expect(outcomes).toHaveLength(GH417_SEED_COUNT);
      };
      seedRoot(stateRootA);
      seedRoot(stateRootB);
      seedRoot(stateRootC);

      const markers: readonly (readonly [string, string])[] = [
        [stateRootA, "root-a-only"],
        [stateRootB, "root-b-only"],
        [stateRootC, "root-c-only"],
      ];
      for (const [root, marker] of markers) {
        const frames = gh417Exchange(hostRoot, socketPath, {
          shard: { root, shard: "group" },
          operation: "append",
          append: { kind: "park", recordKey: "gh417:marker", payload: { marker } },
        });
        expect(
          frames.some((frame) => frame.frame === "response" && frame.operation === "append"),
        ).toBe(true);
      }

      const clientScript = join(base, "gh417-client.ts");
      writeFileSync(clientScript, gh417ClientSource());
      const rootsToRead = [stateRootA, stateRootB, stateRootC];
      const clientProcs = rootsToRead.map((root, index) => {
        const resultPath = join(base, `client-${String(index)}.json`);
        const configPath = join(base, `client-${String(index)}-config.json`);
        writeFileSync(
          configPath,
          JSON.stringify({
            hostRoot,
            socketPath,
            root,
            atSeq: GH417_SEED_COUNT + 1,
            resultPath,
          }),
        );
        const proc = Bun.spawn([process.execPath, clientScript, configPath], {
          cwd: process.cwd(),
          stdout: "ignore",
          stderr: "ignore",
        });
        spawned.push(proc);
        return proc;
      });
      const secondStart = Bun.spawn(
        [process.execPath, GH417_BIN, "--json", "state", "service", "start", "--foreground"],
        { cwd: repoB, env: environment, stdout: "ignore", stderr: "ignore" },
      );
      spawned.push(secondStart);
      const exits = await Promise.all([
        ...clientProcs.map((proc) => proc.exited),
        secondStart.exited,
      ]);
      for (const index of [0, 1, 2]) {
        expect(exits[index], `client-${String(index)} exit`).toBe(0);
      }
      expect(exits[3]).not.toBe(0);
      for (const index of [0, 1, 2]) {
        const resultPath = join(base, `client-${String(index)}.json`);
        const result: unknown = JSON.parse(readFileSync(resultPath, "utf8"));
        expect(isObject(result) ? result["ok"] : undefined).toBe(true);
        expect(isObject(result) ? result["recordCount"] : undefined).toBe(GH417_SEED_COUNT);
        expect(Number(isObject(result) ? result["frameBytes"] : 0)).toBeGreaterThan(
          LARGE_REPLY_FRAME_BYTES,
        );
        expect(typeof (isObject(result) ? result["digest"] : undefined)).toBe("string");
      }

      for (const [root, marker] of markers) {
        const frames = gh417Exchange(hostRoot, socketPath, {
          shard: { root, shard: "group" },
          operation: "readRecords",
          readRecords: { atSeq: GH417_SEED_COUNT + 1, keyPrefix: "gh417:" },
        });
        const response = frames.find(
          (frame) => frame.frame === "response" && frame.operation === "readRecords",
        );
        expect(response).toBeDefined();
        const text = JSON.stringify(response);
        expect(text).toContain(marker);
        for (const [, otherMarker] of markers) {
          if (otherMarker === marker) continue;
          expect(text).not.toContain(otherMarker);
        }
      }

      const lockAfter: unknown = JSON.parse(readFileSync(lockPath, "utf8"));
      expect(isObject(lockAfter) ? lockAfter["pid"] : undefined).toBe(readyLock["pid"]);
      expect(isObject(lockAfter) ? lockAfter["token"] : undefined).toBe(readyLock["token"]);
      const named = gh417FindNamedEntries(hostRoot, ["state-service.lock", "state-service.sock"]);
      expect(named.sort()).toEqual([lockPath, socketPath].sort());
    } finally {
      for (const proc of spawned) {
        try {
          proc.kill();
        } catch {
          // already exited
        }
      }
      for (const proc of spawned) {
        try {
          await proc.exited;
        } catch {
          // already exited
        }
      }
      rmSync(base, { recursive: true, force: true });
    }
  }, 120_000);
});

describe("GH-417 AC-19 data — concurrent restart reconciliation and lane lease claim", () => {
  test("a lease claim issued with restart reconciliation parks an unvouchable lane, preserves its identity and counts quarantined capacity until provider evidence", async () => {
    const fixture = makeAuditStore("gh417-reconcile-rehearsal");
    try {
      const { store } = fixture;
      const laneRef = "GH-417";
      const otherRef = "GH-418";
      const effectId = "effect-gh417-concurrent";
      const seededLane = {
        schema: DAEMON_LANE_PAYLOAD_SCHEMA,
        ref: laneRef,
        state: "delivering" as const,
        sessionId: "session-gh417",
        processId: process.pid,
        spawnOrdinal: 1,
        recordedAt: GH417_NOW_ISO,
        executionIdentity: {
          launchToken: `launch-${laneRef}`,
          processGroupId: process.pid,
          leaderProcessStartMs: 1,
          leaderStartMs: 1,
          processStartMs: 1,
          root: fixture.root,
        },
      };
      expect(appendDaemonLane(store, "seed-gh417", seededLane).ok).toBe(true);
      for (const ref of [laneRef, otherRef]) {
        const declared = declareQueueEntry(store, {
          ref,
          repository: GH417_REPO,
          repositoryRoot: "/work/widgets",
          priority: 1,
          recordedAt: GH417_NOW_ISO,
          fenceToken: `seed-${ref}`,
        });
        expect(declared.ok).toBe(true);
      }
      const acquired = store.acquireFence("seed-gh417-external-lease");
      expect(acquired.ok).toBe(true);
      if (acquired.ok) {
        const leaseRecord = {
          schema: QUEUE_LEASE_SCHEMA,
          leaseId: `${GH417_REPO}#dispatch@${GH417_NOW_ISO}`,
          scope: "worktree" as const,
          repository: GH417_REPO,
          holder: "dispatch",
          ref: laneRef,
          runner: "dispatch",
          weightClass: "standard" as const,
          operation: "acquired" as const,
          acquiredAt: GH417_NOW_ISO,
          heartbeatAt: GH417_NOW_ISO,
          ttlMs: GH417_TTL_MS,
          recordedAt: GH417_NOW_ISO,
          capacityBasis: "external-operation" as const,
          effectId,
        };
        const appended = store.append(acquired.value.handle, {
          kind: QUEUE_LEASE_RECORD_KIND,
          recordKey: queueLaneLeaseRecordKey(GH417_REPO, laneRef),
          payload: leaseRecord,
        });
        expect(appended.ok).toBe(true);
        store.releaseFence(acquired.value.handle);
      }

      const recovery: DaemonRecoveryPort = {
        readRestarts: () => ({ ok: true, records: [] }),
        appendRestart: (record: EconomicsRestartRecord) => ({
          ok: true,
          appended: true,
          record,
        }),
        ensureExhaustion: (record: EconomicsExhaustionRecord) => ({
          ok: true,
          appended: true,
          record,
        }),
        raiseQuestion: ({ ref }) => ({ ok: true, questionId: `q-${ref}` }),
      };
      const staleMs = GH417_NOW_MS + GH417_TTL_MS + 1_000;
      const staleIso = new Date(staleMs).toISOString();
      const [reconciled, claimed] = await Promise.all([
        Promise.resolve().then(() =>
          reconcileDaemon({
            store,
            fenceToken: "recon-gh417",
            instanceId: "instance-gh417",
            nowIso: GH417_NOW_ISO,
            restartBound: 3,
            reconcileMaxLanes: 200,
            recover: recovery,
          }),
        ),
        Promise.resolve().then(() =>
          claimQueueLease(store, {
            ref: otherRef,
            holder: "dispatch",
            runner: "dispatch",
            weightClass: "standard",
            nowIso: staleIso,
            nowMs: staleMs,
            fenceToken: "claim-gh418",
            noRenewal: true,
            lane: { maxConcurrentLanes: 1, minPaidBalancePerLane: 0 },
          }),
        ),
      ]);
      expect(reconciled.ok).toBe(true);
      if (reconciled.ok) {
        const decision = reconciled.decisions.find((entry) => entry.ref === laneRef);
        expect(decision?.action).toBe("park");
      }
      const lanes = readDaemonLanes(store);
      expect(lanes.ok).toBe(true);
      if (lanes.ok) {
        const latest: unknown = lanes.records.at(-1);
        expect(isObject(latest) ? latest["state"] : undefined).toBe("parked");
        expect(JSON.stringify(latest)).toContain(`launch-${laneRef}`);
      }
      expect(claimed.ok).toBe(false);
      if (!claimed.ok) expect(claimed.code).toBe("queue.lease-conflict");

      const receipt = appendCommandReceipt(store, "receipt-gh417-concurrent", {
        schema: COMMAND_RECEIPT_SCHEMA,
        effectId,
        attempt: 1,
        queryVerdict: "found",
        status: "applied",
        evidence: [{ key: "provider", value: "ok" }],
        recordedAt: GH417_NOW_ISO,
      });
      expect(receipt.ok).toBe(true);
      const leases = readQueueLeases(store);
      expect(leases.ok).toBe(true);
      if (leases.ok) {
        const releasedEvidence = leases.records.some((record) => {
          const raw: unknown = record;
          if (!isObject(raw) || raw["ref"] !== laneRef) return false;
          const evidence = raw["releaseEvidence"];
          return Array.isArray(evidence) && evidence.length > 0;
        });
        expect(releasedEvidence).toBe(true);
      }
      const admitted = claimQueueLease(store, {
        ref: otherRef,
        holder: "dispatch",
        runner: "dispatch",
        weightClass: "standard",
        nowIso: staleIso,
        nowMs: staleMs,
        fenceToken: "claim-gh418-after-evidence",
        noRenewal: true,
        lane: { maxConcurrentLanes: 1, minPaidBalancePerLane: 0 },
      });
      expect(admitted.ok).toBe(true);
    } finally {
      removeRoot(fixture.root);
    }
  }, 30_000);
});
