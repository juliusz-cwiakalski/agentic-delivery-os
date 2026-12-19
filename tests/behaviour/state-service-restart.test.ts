/**
 * TC-04 / AC-04 / PROOF-04 (GH-489 PH-02) — a service killed after a snapshot
 * and restarted over a ledger tail replays to its first served read in under one
 * second, every acknowledged record survives, and none is duplicated.
 *
 * The composed start is driven through `createStateServiceRuntime().start`
 * (which runs `runForeground`), not only the bare loader: the in-memory shard is
 * seeded from the snapshot's full record projection plus the ledger suffix, so
 * `readRecords`, the four folds, `status.records` and a cross-restart replay
 * stay correct for pre-snapshot history (RFIND-26). A counting edge proves a
 * fresh start reads only the bounded tail and the suffix, never the whole
 * ledger (RFIND-27).
 */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createNodeServiceEdge } from "../../packages/adapters/src/service/index";
import {
  createStateServiceRuntime,
  type StateServiceComposition,
} from "../../packages/cli/src/service-main";
import {
  createOutboxConsumer,
  drainOutboxOnce,
  intentsOfShard,
  storeShardPort,
} from "../../packages/core/src/app/outbox-drainer";
import type { AsyncEffectIntent } from "../../packages/core/src/contracts/index";
import {
  STATE_SCHEMA_VERSION,
  type StateJsonValue,
  type StateServiceConnectionPort,
  type StateServiceEdgePort,
  type StateServiceFrame,
  type StateServiceOperationRequest,
  type StateServiceTransportPort,
  type StateStoreIdentity,
  type StateStorePort,
} from "../../packages/core/src/contracts/index";
import { buildRecord, serializeRecord, verifyLedger } from "../../packages/core/src/state/ledger";
import {
  createStateServiceEngine,
  createStateServiceGroupCommitWriter,
  decodeStateServiceFrame,
  encodeStateServiceFrame,
  encodeStateServiceSnapshot,
  loadStateServiceShard,
  stateServiceDigest,
} from "../../packages/core/src/state/service/index";

const SNAPSHOT_AT = 2_000;
const TAIL_RECORDS = 500;
const REPLAY_BOUND_MS = 1_000;

type AppendSpec = {
  readonly kind: string;
  readonly recordKey: string;
  readonly payload: StateJsonValue;
};

const payloadOf = (ordinal: number): { readonly ordinal: number } => ({ ordinal });

const appendRange = (
  writer: ReturnType<typeof createStateServiceGroupCommitWriter>,
  ledgerPath: string,
  from: number,
  to: number,
): void => {
  for (let start = from; start <= to; start += 100) {
    const end = Math.min(start + 99, to);
    const requests: AppendSpec[] = [];
    for (let ordinal = start; ordinal <= end; ordinal += 1) {
      requests.push({
        kind: "restart",
        recordKey: `restart:${ordinal}`,
        payload: payloadOf(ordinal),
      });
    }
    const committed = writer.appendBatch({ path: ledgerPath }, requests);
    if (!committed.ok) throw new Error(`append failed: ${committed.detail}`);
  }
};

/* ----------------------- composed start test harness ---------------------- */

type ComposedHarness = {
  readonly composition: StateServiceComposition;
  readonly edge: StateServiceEdgePort;
  readonly listening: Promise<void>;
  readonly release: () => void;
  readonly connectionHandler: () => ((connection: StateServiceConnectionPort) => void) | undefined;
  readonly ledgerReadTexts: () => number;
  readonly ledgerReadFromOffsets: () => readonly number[];
  readonly ledgerBytesRead: () => number;
  readonly backupReadTexts: () => number;
  readonly backupReadFroms: () => number;
  readonly backupBytesRead: () => number;
  readonly readFromCalls: () => number;
  readonly extentReads: () => number;
};

/** A store stub: the composed start serves admin operations through it only. */
const stubStore = (identity: StateStoreIdentity): StateStorePort => {
  const refuse = () => ({
    ok: false as const,
    error: {
      kind: "state" as const,
      code: "state.store.unknown" as const,
      consequence: "not_landed" as const,
      location: { path: identity.stateDirectory },
    },
  });
  return {
    identity,
    read: refuse,
    readRecords: refuse,
    append: refuse,
    appendBatch: refuse,
    replaceDocument: refuse,
    acquireFence: refuse,
    releaseFence: refuse,
    fenceStatus: () => ({ held: false, stale: false }),
    recoverFence: refuse,
    checkIntegrity: refuse,
    repairTornTail: refuse,
    salvage: refuse,
    readStoreArtifact: refuse,
    ensureStoreArtifact: refuse,
  };
};

/**
 * Build the runtime composition over a real node edge, counting the ledger
 * bytes any load reads, and a transport whose `listen` captures the server's
 * connection handler so the test can speak the wire protocol directly.
 */
const buildComposedHarness = (input: {
  readonly root: string;
  readonly hostRoot: string;
  readonly ledgerPath: string;
  readonly snapshotPath: string;
  readonly markerByteCount?: number;
  readonly backupPath?: string;
  readonly outboxConsumerFactory?: StateServiceComposition["outboxConsumerFactory"];
}): ComposedHarness => {
  const base = createNodeServiceEdge();
  const counters = {
    readTexts: 0,
    bytes: 0,
    offsets: [] as number[],
    backupReadTexts: 0,
    backupReadFroms: 0,
    backupBytes: 0,
    readFromCalls: 0,
    extentReads: 0,
  };
  const counted: StateServiceEdgePort = {
    ...base,
    readText: (path) => {
      if (path === input.ledgerPath) counters.readTexts += 1;
      if (input.backupPath !== undefined && path === input.backupPath) {
        counters.backupReadTexts += 1;
      }
      return base.readText(path);
    },
    readFrom: (path, offset) => {
      const bytes = base.readFrom(path, offset);
      counters.readFromCalls += 1;
      if (input.backupPath !== undefined && path === input.backupPath) {
        counters.backupReadFroms += 1;
        counters.backupBytes += bytes.length;
      }
      if (path === input.ledgerPath) {
        counters.offsets.push(offset);
        counters.bytes += bytes.length;
        if (input.markerByteCount !== undefined && offset < input.markerByteCount) {
          counters.extentReads += 1;
        }
      }
      return bytes;
    },
  };

  let release: (() => void) | undefined;
  const stopped = new Promise<void>((resolve) => {
    release = resolve;
  });
  const edge: StateServiceEdgePort = { ...counted, waitForStopSignal: () => stopped };

  let handler: ((connection: StateServiceConnectionPort) => void) | undefined;
  let markListening: (() => void) | undefined;
  const listening = new Promise<void>((resolve) => {
    markListening = resolve;
  });
  const transport: StateServiceTransportPort = {
    listen: async (onConnection) => {
      handler = onConnection;
      markListening?.();
    },
    connect: async () => {
      throw new Error("the composed test opens a connection on the captured handler");
    },
    close: async () => undefined,
  };

  const identity: StateStoreIdentity = {
    level: "local",
    workspaceId: "default",
    fenceNamespace: "cli",
    schemaVersion: STATE_SCHEMA_VERSION,
    stateDirectory: input.root,
  };

  const composition: StateServiceComposition = {
    buildId: "restart-test",
    primaryRoot: input.root,
    workspaceId: "default",
    hostRoot: input.hostRoot,
    socketPath: join(input.hostRoot, "state-service.sock"),
    lockPath: join(input.hostRoot, "state-service.lock"),
    snapshotPath: input.snapshotPath,
    ledgerPath: input.ledgerPath,
    migrationPath: join(input.root, "migration.default.json"),
    telemetryPath: join(input.root, "service-telemetry.default.jsonl"),
    auditPath: join(input.root, "service-audit.default.jsonl"),
    edge,
    transport,
    store: stubStore(identity),
    unit: "jaiship-state.service",
    newToken: () => "restart-token",
    ...(input.outboxConsumerFactory === undefined
      ? {}
      : { outboxConsumerFactory: input.outboxConsumerFactory }),
  };

  return {
    composition,
    edge,
    listening,
    release: () => release?.(),
    connectionHandler: () => handler,
    ledgerReadTexts: () => counters.readTexts,
    ledgerReadFromOffsets: () => [...counters.offsets],
    ledgerBytesRead: () => counters.bytes,
    backupReadTexts: () => counters.backupReadTexts,
    backupReadFroms: () => counters.backupReadFroms,
    backupBytesRead: () => counters.backupBytes,
    readFromCalls: () => counters.readFromCalls,
    extentReads: () => counters.extentReads,
  };
};

type ServiceTestClient = {
  readonly replies: StateServiceFrame[];
  readonly request: (requestId: number, request: StateServiceOperationRequest) => void;
};

/** Speak the wire protocol over one captured server connection. */
const openComposedClient = (
  handler: (connection: StateServiceConnectionPort) => void,
): ServiceTestClient => {
  const replies: StateServiceFrame[] = [];
  let receive: ((bytes: Uint8Array) => void) | undefined;
  const connection: StateServiceConnectionPort = {
    id: "restart-client",
    write: (bytes) => {
      const decoded = decodeStateServiceFrame(bytes);
      if (decoded.ok) replies.push(decoded.value);
    },
    onBytes: (next) => {
      receive = next;
    },
    onClose: () => undefined,
    close: () => undefined,
  };
  handler(connection);
  const send = (frame: StateServiceFrame): void => {
    const encoded = encodeStateServiceFrame(frame);
    if (encoded.ok) receive?.(encoded.value);
  };
  send({
    frame: "hello",
    requestId: 1,
    minVersion: "state.protocol.v1",
    maxVersion: "state.protocol.v1",
    client: { pid: 4_100, processStartMs: 1, buildId: "restart-client" },
  });
  return {
    replies,
    request: (requestId, request) =>
      send({ frame: "request", requestId, ...request } as StateServiceFrame),
  };
};

const replyBody = (
  client: ServiceTestClient,
  requestId: number,
): Readonly<Record<string, StateJsonValue>> | undefined => {
  const frame = client.replies.find(
    (candidate) => "requestId" in candidate && candidate.requestId === requestId,
  );
  return frame !== undefined && frame.frame === "response"
    ? (frame.body as Readonly<Record<string, StateJsonValue>>)
    : undefined;
};

const withTimeout = async <T>(promise: Promise<T>, label: string): Promise<T> =>
  Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error(`${label} timed out`)), 10_000);
    }),
  ]);

describe("TC-04 snapshot-bounded restart", () => {
  test("replay from the snapshot is under one second and loses nothing acked", () => {
    const root = mkdtempSync(join(tmpdir(), "gh489-restart-"));
    try {
      const edge = createNodeServiceEdge();
      edge.ensurePrivateDirectory(root);
      const ledgerPath = join(root, "ledger.default.jsonl");
      const snapshotPath = join(root, "snapshot.default.json");

      const engine = createStateServiceEngine();
      const writer = createStateServiceGroupCommitWriter(edge, engine);
      appendRange(writer, ledgerPath, 1, SNAPSHOT_AT);
      expect(engine.currentSeq()).toBe(SNAPSHOT_AT);

      edge.writeSnapshotAtomically(snapshotPath, encodeStateServiceSnapshot(engine.snapshot()));
      appendRange(writer, ledgerPath, SNAPSHOT_AT + 1, SNAPSHOT_AT + TAIL_RECORDS);
      expect(engine.currentSeq()).toBe(SNAPSHOT_AT + TAIL_RECORDS);

      // "Kill" the process: a fresh edge and a fresh load over the same bytes.
      const restartedEdge = createNodeServiceEdge();
      const started = performance.now();
      const loaded = loadStateServiceShard({
        port: restartedEdge,
        snapshotPath,
        ledgerPath,
        createEngine: (options) => createStateServiceEngine(options),
      });
      const replayMs = performance.now() - started;

      expect(loaded.ok).toBe(true);
      if (!loaded.ok) return;
      expect(loaded.value.usedSnapshot).toBe(true);
      expect(loaded.value.replayedRecords).toBe(TAIL_RECORDS);
      expect(loaded.value.engine.currentSeq()).toBe(SNAPSHOT_AT + TAIL_RECORDS);
      // The record projection survives the restart: kinds are real, not a seed.
      const records = loaded.value.engine.readRecordsAt(SNAPSHOT_AT + TAIL_RECORDS);
      expect(records.ok).toBe(true);
      if (records.ok) {
        expect(records.value.records).toHaveLength(SNAPSHOT_AT + TAIL_RECORDS);
        expect(records.value.records.every((record) => record.kind === "restart")).toBe(true);
      }
      console.log(
        `TC-04 restart: snapshotAt=${SNAPSHOT_AT} tail=${TAIL_RECORDS} ` +
          `replay=${replayMs.toFixed(3)}ms (loaded report=${loaded.value.replayMs}ms)`,
      );
      expect(replayMs).toBeLessThan(REPLAY_BOUND_MS);

      // A read at the first served sequence answers the snapshot's value.
      const seed = loaded.value.engine.readAt(SNAPSHOT_AT, ["restart:1"]);
      expect(seed.ok).toBe(true);
      if (seed.ok) expect(seed.value.values["restart:1"]).toEqual(payloadOf(1));

      // A read of the last tail record answers its payload, and no record is
      // duplicated: the whole ledger still verifies with one contiguous frame per
      // acknowledged write.
      const tail = loaded.value.engine.readAt(SNAPSHOT_AT + TAIL_RECORDS, [
        `restart:${SNAPSHOT_AT + TAIL_RECORDS}`,
      ]);
      expect(tail.ok).toBe(true);
      if (tail.ok) {
        expect(tail.value.values[`restart:${SNAPSHOT_AT + TAIL_RECORDS}`]).toEqual(
          payloadOf(SNAPSHOT_AT + TAIL_RECORDS),
        );
      }
      const verification = verifyLedger(restartedEdge.readText(ledgerPath) ?? "");
      expect(verification.status).toBe("verified");
      if (verification.status === "verified") {
        expect(verification.records).toHaveLength(SNAPSHOT_AT + TAIL_RECORDS);
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

/* ------------------- composed runForeground/start coverage ---------------- */

const PHASE_RECORD: AppendSpec = {
  kind: "phase.transition",
  recordKey: "phase.transition:GH-1",
  payload: {
    changeRef: "GH-1",
    phaseId: "PH-01",
    operation: "complete",
    timestamp: "2026-01-01T00:00:00Z",
    outcome: "landed",
  },
};

const COMPOSED_PRE_SNAPSHOT: readonly AppendSpec[] = [
  PHASE_RECORD,
  {
    kind: "queue.entry",
    recordKey: "queue.entries:GH-1",
    payload: {
      schema: "delivery.queue.entry.v1",
      ref: "GH-1",
      priority: 100,
      recordedAt: "2026-01-01T00:00:01Z",
    },
  },
  {
    kind: "queue.entry",
    recordKey: "queue.entries:GH-2",
    payload: {
      schema: "delivery.queue.entry.v1",
      ref: "GH-2",
      priority: 100,
      recordedAt: "2026-01-01T00:00:02Z",
    },
  },
  {
    kind: "queue.removal",
    recordKey: "queue.removals:GH-2",
    payload: {
      schema: "delivery.queue.removal.v1",
      ref: "GH-2",
      reason: "landed",
      recordedAt: "2026-01-01T00:00:03Z",
    },
  },
  {
    kind: "queue.lease",
    recordKey: "queue.leases:repo",
    payload: {
      schema: "delivery.queue.lease.v1",
      repository: "repo",
      ref: "GH-1",
      operation: "claimed",
      recordedAt: "2026-01-01T00:00:04Z",
    },
  },
  {
    kind: "queue.park",
    recordKey: "queue.parks:GH-1",
    payload: {
      schema: "delivery.queue.park.v1",
      ref: "GH-1",
      recoveryState: "parked",
      recordedAt: "2026-01-01T00:00:05Z",
    },
  },
];

const COMPOSED_TAIL: readonly AppendSpec[] = ["GH-3", "GH-4", "GH-5", "GH-6"].map((ref) => ({
  kind: "queue.entry",
  recordKey: `queue.entries:${ref}`,
  payload: {
    schema: "delivery.queue.entry.v1",
    ref,
    priority: 100,
    recordedAt: "2026-01-01T00:00:06Z",
  },
}));

const COMPOSED_SEQ = COMPOSED_PRE_SNAPSHOT.length + COMPOSED_TAIL.length;

describe("TC-04 composed start keeps pre-snapshot history", () => {
  test("records, the four folds, status and a pre-snapshot replay survive a restart", async () => {
    const base = mkdtempSync(join(tmpdir(), "gh489-composed-"));
    let harness: ComposedHarness | undefined;
    let startPromise: Promise<unknown> | undefined;
    try {
      const root = join(base, "shard");
      const hostRoot = join(base, "host");
      const ledgerPath = join(root, "ledger.default.jsonl");
      const snapshotPath = join(root, "snapshot.default.json");

      const writerEdge = createNodeServiceEdge();
      writerEdge.ensurePrivateDirectory(root);
      writerEdge.ensurePrivateDirectory(hostRoot);
      const engine = createStateServiceEngine();
      const writer = createStateServiceGroupCommitWriter(writerEdge, engine);
      const pre = writer.appendBatch({ path: ledgerPath }, COMPOSED_PRE_SNAPSHOT);
      expect(pre.ok).toBe(true);
      writerEdge.writeSnapshotAtomically(
        snapshotPath,
        encodeStateServiceSnapshot(engine.snapshot()),
      );
      const tail = writer.appendBatch({ path: ledgerPath }, COMPOSED_TAIL);
      expect(tail.ok).toBe(true);

      harness = buildComposedHarness({ root, hostRoot, ledgerPath, snapshotPath });
      const runtime = createStateServiceRuntime(harness.composition);
      startPromise = runtime.start({ foreground: true });
      await withTimeout(harness.listening, "composed start listen");

      const handler = harness.connectionHandler();
      if (handler === undefined)
        throw new Error("the service did not register a connection handler");
      const client = openComposedClient(handler);

      // readRecords returns the real pre-snapshot kinds, never a synthetic seed.
      client.request(2, { operation: "readRecords", readRecords: { atSeq: COMPOSED_SEQ } });
      const recordsBody = replyBody(client, 2);
      const records = recordsBody?.records as
        | readonly { readonly kind: string; readonly schemaVersion: string }[]
        | undefined;
      expect(records?.length).toBe(COMPOSED_SEQ);
      const kinds = new Set((records ?? []).map((record) => record.kind));
      expect(kinds.has("__snapshot")).toBe(false);
      for (const kind of [
        "phase.transition",
        "queue.entry",
        "queue.removal",
        "queue.lease",
        "queue.park",
      ]) {
        expect(kinds.has(kind)).toBe(true);
      }
      expect((records ?? []).every((record) => record.schemaVersion === STATE_SCHEMA_VERSION)).toBe(
        true,
      );

      // The workflow fold sees the pre-snapshot completion.
      client.request(3, { operation: "fold", fold: { atSeq: COMPOSED_SEQ, fold: "workflow" } });
      const workflow = replyBody(client, 3)?.value as unknown as {
        readonly changes: readonly {
          readonly changeRef: string;
          readonly phases: Readonly<Record<string, { readonly completed: string | null }>>;
        }[];
      };
      const change = workflow.changes.find((candidate) => candidate.changeRef === "GH-1");
      expect(change?.phases["PH-01"]?.completed).not.toBeNull();

      // The queue fold keeps the entry and drops the removed ref.
      client.request(4, { operation: "fold", fold: { atSeq: COMPOSED_SEQ, fold: "queue" } });
      const queue = replyBody(client, 4)?.value as unknown as { readonly refs: readonly string[] };
      expect([...queue.refs]).toEqual(["GH-1", "GH-3", "GH-4", "GH-5", "GH-6"]);

      // The lease and park folds see their pre-snapshot records.
      client.request(5, { operation: "fold", fold: { atSeq: COMPOSED_SEQ, fold: "leases" } });
      const leases = replyBody(client, 5)?.value as unknown as {
        readonly leases: readonly { readonly ref: string }[];
      };
      expect(leases.leases.map((lease) => lease.ref)).toEqual(["GH-1"]);

      client.request(6, { operation: "fold", fold: { atSeq: COMPOSED_SEQ, fold: "parks" } });
      const parks = replyBody(client, 6)?.value as unknown as {
        readonly parks: readonly { readonly ref: string }[];
      };
      expect(parks.parks.map((park) => park.ref)).toEqual(["GH-1"]);

      // status.records counts the whole shard, not the seed projection.
      client.request(7, { operation: "status" });
      const status = replyBody(client, 7) as
        | { readonly records: number; readonly seq: number }
        | undefined;
      expect(status?.records).toBe(COMPOSED_SEQ);
      expect(status?.seq).toBe(COMPOSED_SEQ);

      // A replay of a pre-snapshot append lands nothing new. GH-487: the probe
      // uses the first group-scoped pre-snapshot record; a change-scoped record
      // now requires its shard selector (AC-28) and is covered by the service
      // shard proofs.
      const probe = COMPOSED_PRE_SNAPSHOT[1];
      expect(probe).toBeDefined();
      if (probe === undefined) return;
      const before = harness.edge.byteSize(ledgerPath);
      client.request(8, {
        operation: "append",
        append: {
          kind: probe.kind,
          recordKey: probe.recordKey,
          payload: probe.payload,
        },
      });
      const replay = replyBody(client, 8) as
        | { readonly sequence: number; readonly replayed: boolean }
        | undefined;
      expect(replay?.replayed).toBe(true);
      expect(replay?.sequence).toBe(2);
      expect(harness.edge.byteSize(ledgerPath)).toBe(before);

      client.request(9, { operation: "status" });
      const after = replyBody(client, 9) as { readonly seq: number } | undefined;
      expect(after?.seq).toBe(COMPOSED_SEQ);
    } finally {
      harness?.release();
      if (startPromise !== undefined) await startPromise.catch(() => undefined);
      rmSync(base, { recursive: true, force: true });
    }
  });
});

const LARGE_RECORDS = 50_000;
const LARGE_TAIL = 200;

describe("TC-04 composed snapshot load is snapshot-bounded", () => {
  test("a 50k-record fresh snapshot loads in under one second without reading the whole ledger", async () => {
    const base = mkdtempSync(join(tmpdir(), "gh489-composed-large-"));
    let harness: ComposedHarness | undefined;
    let bootstrapHarness: ComposedHarness | undefined;
    let startPromise: ReturnType<ReturnType<typeof createStateServiceRuntime>["start"]> | undefined;
    try {
      const root = join(base, "shard");
      const hostRoot = join(base, "host");
      const ledgerPath = join(root, "ledger.default.jsonl");
      const snapshotPath = join(root, "snapshot.default.json");
      const markerPath = join(root, "migration.default.json");

      const writerEdge = createNodeServiceEdge();
      writerEdge.ensurePrivateDirectory(root);
      writerEdge.ensurePrivateDirectory(hostRoot);
      const engine = createStateServiceEngine();
      const writer = createStateServiceGroupCommitWriter(writerEdge, engine);

      // Migrate a small seed extent once so the marker/backup name the seed;
      // then append the 50k records and refresh the snapshot. A fresh-snapshot
      // start over this migrated appended store must read neither the leading
      // extent, the whole ledger, nor the backup (TDR-0095 C-9, D-2.2/D-2.5).
      const seedRequests: AppendSpec[] = [1, 2].map((ordinal) => ({
        kind: "queue.entry",
        recordKey: `queue.entries:seed-${ordinal}`,
        payload: { n: ordinal },
      }));
      const seeded = writer.appendBatch({ path: ledgerPath }, seedRequests);
      if (!seeded.ok) throw new Error(`seed append failed: ${seeded.detail}`);
      bootstrapHarness = buildComposedHarness({ root, hostRoot, ledgerPath, snapshotPath });
      const bootstrap = createStateServiceRuntime(bootstrapHarness.composition);
      const migrated = await bootstrap.migrate({ dryRun: false });
      if ("error" in migrated) throw new Error(`seed migrate failed: ${migrated.error.summary}`);
      const markerBefore = readFileSync(markerPath);
      const marker = JSON.parse(markerBefore.toString("utf8")) as {
        readonly byteCount: number;
        readonly backupPath: string;
      };
      const backupPath = join(root, marker.backupPath);
      const backupBefore = readFileSync(backupPath);
      bootstrapHarness.release();

      const largeRequests: AppendSpec[] = [];
      for (let ordinal = 3; ordinal <= LARGE_RECORDS + 2; ordinal += 1) {
        largeRequests.push({
          kind: "queue.entry",
          recordKey: `queue.entries:${ordinal % 1_000}`,
          payload: { n: ordinal },
        });
      }
      const written = writer.appendBatch({ path: ledgerPath }, largeRequests);
      if (!written.ok) throw new Error(`large append failed: ${written.detail}`);
      const tailRequests: AppendSpec[] = [];
      for (let ordinal = 1; ordinal <= LARGE_TAIL; ordinal += 1) {
        tailRequests.push({
          kind: "queue.entry",
          recordKey: `queue.entries:tail-${ordinal}`,
          payload: { n: LARGE_RECORDS + ordinal },
        });
      }
      const tailWritten = writer.appendBatch({ path: ledgerPath }, tailRequests);
      if (!tailWritten.ok) throw new Error(`large tail failed: ${tailWritten.detail}`);

      const refresh = await bootstrap.migrate({ dryRun: false });
      if ("error" in refresh) throw new Error(`snapshot refresh failed: ${refresh.error.summary}`);
      expect(refresh.data.result).toBe("already-current");
      expect(readFileSync(markerPath).equals(markerBefore)).toBe(true);
      expect(readFileSync(backupPath).equals(backupBefore)).toBe(true);

      const ledgerSize = writerEdge.byteSize(ledgerPath);
      harness = buildComposedHarness({
        root,
        hostRoot,
        ledgerPath,
        snapshotPath,
        markerByteCount: marker.byteCount,
        backupPath,
      });
      const runtime = createStateServiceRuntime(harness.composition);
      const startedAt = performance.now();
      startPromise = runtime.start({ foreground: true });
      await harness.listening;
      const composedLoadMs = performance.now() - startedAt;
      harness.release();
      const started = await startPromise;
      startPromise = undefined;
      expect("data" in started).toBe(true);
      expect(started.data.shards.length).toBeGreaterThan(0);

      const ledgerBytesRead = harness.ledgerBytesRead();
      const wholeLedgerReads = harness.ledgerReadTexts();
      console.log(
        `TC-04 composed restart: records=${LARGE_RECORDS} tail=${LARGE_TAIL} ` +
          `ledger=${ledgerSize}B start=${composedLoadMs.toFixed(1)}ms ` +
          `ledgerBytesRead=${ledgerBytesRead}B wholeLedgerReads=${wholeLedgerReads}`,
      );
      expect(composedLoadMs).toBeLessThan(REPLAY_BOUND_MS);
      // The fresh path never reads the whole ledger: no `readText`, no extent
      // read below the marker's byte count, no backup read, only the bounded
      // freshness window plus the suffix.
      expect(wholeLedgerReads).toBe(0);
      expect(harness.extentReads()).toBe(0);
      expect(harness.backupReadTexts()).toBe(0);
      expect(harness.backupReadFroms()).toBe(0);
      expect(ledgerBytesRead).toBeLessThan(ledgerSize * 0.2);
      expect(harness.ledgerReadFromOffsets().every((offset) => offset > 0)).toBe(true);
      expect(readFileSync(markerPath).equals(markerBefore)).toBe(true);
      expect(readFileSync(backupPath).equals(backupBefore)).toBe(true);
    } finally {
      harness?.release();
      bootstrapHarness?.release();
      if (startPromise !== undefined) await startPromise.catch(() => undefined);
      rmSync(base, { recursive: true, force: true });
    }
  });
});

/* ---------------- GH-490 AC-02/AC-04: the outbox drains per shard --------- */

describe("AC-02/AC-04 the drain starts with each shard, resumes the epoch, and dead-letters at the bound", () => {
  const intent = (effectId: string, ref: string): AsyncEffectIntent => ({
    schema: "delivery.outbox.effect.async.v1",
    effectId,
    class: "telemetry",
    ref,
    target: `commit.telemetry:${ref}`,
    state: "queued",
    attempts: 0,
    idempotencyKey: `outbox-async:telemetry:commit.telemetry:${ref}:${effectId}`,
    content: { schemaId: "delivery.commit.telemetry.v1" },
    recordedAt: "2026-12-13T10:00:00.000Z",
  });

  test("the group drain applies once, a change shard drains when it loads, and a restart resumes the epoch", async () => {
    const { makeRoot, removeRoot, identityFor } = await import("../fixtures/state/shard-harness");
    const { createStateStore, createNodeStateEdge } = await import(
      "../../packages/core/src/state/index"
    );
    const root = makeRoot("gh490-outbox-drain");
    try {
      const store = createStateStore(identityFor(root), {
        driver: "jsonl" as const,
        edge: createNodeStateEdge(),
      });
      const seed = (workItemRef: string, value: AsyncEffectIntent): void => {
        const acquired = store.acquireFence(
          `seed-${value.effectId}`,
          workItemRef === "" ? undefined : workItemRef,
        );
        if (!acquired.ok) throw new Error("seed fence refused");
        const appended = store.append(acquired.value.handle, {
          kind: "outbox.effect",
          recordKey: `outbox.async:${workItemRef}:${value.effectId}`,
          payload: value as never,
          workItemRef,
        });
        store.releaseFence(acquired.value.handle);
        if (!appended.ok) throw new Error("seed append failed");
      };
      seed("", { ...intent("group-effect", ""), ref: "" });
      seed("GH-491", { ...intent("change-effect", "GH-491"), ref: "GH-491" });

      const applied: string[] = [];
      const consumer = {
        apply: async (value: AsyncEffectIntent) => {
          applied.push(value.effectId);
          return { status: "applied" as const };
        },
      };
      let clock = 1_000;
      const nowMs = () => clock;

      // The group store drains at start; the change shard is not loaded yet.
      const group = await drainOutboxOnce({
        shard: storeShardPort(store, "group", () => `group-${String(clock)}`),
        shardKey: "group",
        consumer,
        nowMs,
        newFenceToken: () => `drain-${String(clock)}`,
      });
      expect(group.applied).toBe(1);
      expect(applied).toEqual(["group-effect"]);

      // The change shard's drain starts when that shard first loads.
      const change = await drainOutboxOnce({
        shard: storeShardPort(store, "GH-491", () => `change-${String(clock)}`),
        shardKey: "GH-491",
        consumer,
        nowMs,
        newFenceToken: () => `drain-${String(clock)}`,
      });
      expect(change.applied).toBe(1);
      expect(applied).toEqual(["group-effect", "change-effect"]);

      // A second drain over an applied effect applies nothing.
      const again = await drainOutboxOnce({
        shard: storeShardPort(store, "group", () => `group-again-${String(clock)}`),
        shardKey: "group",
        consumer,
        nowMs,
        newFenceToken: () => `drain-again-${String(clock)}`,
      });
      expect(again.applied).toBe(0);
      expect(applied).toHaveLength(2);

      // A failing apply retries with the declared backoff and the epoch is
      // durable: a restart resumes the attempt count and reaches the bound.
      clock = 2_000;
      seed("", { ...intent("failing", ""), effectId: "failing", ref: "" });
      const failing = {
        apply: async () => ({ status: "failed" as const, failure: "boom" }),
      };
      const waits: number[] = [];
      const firstFailure = await drainOutboxOnce({
        shard: storeShardPort(store, "group", () => `fail-${String(clock)}`),
        shardKey: "group",
        consumer: failing,
        nowMs,
        newFenceToken: () => `fail-${String(clock)}`,
        wait: async (milliseconds) => {
          waits.push(milliseconds);
        },
      });
      expect(firstFailure.failed).toBe(1);
      expect(waits).toEqual([1_000]);
      const afterFirst = intentsOfShard(
        storeShardPort(store, "group", () => `read-${String(clock)}`),
      ).find((value) => value.effectId === "failing");
      expect(afterFirst).toMatchObject({ state: "queued", attempts: 1, lastFailure: "boom" });

      // Each later drain resumes the durable count; the fifth attempt
      // dead-letters and no later drain retries it.
      for (let attempt = 2; attempt <= 5; attempt += 1) {
        clock += 2_000;
        await drainOutboxOnce({
          shard: storeShardPort(store, "group", () => `fail-${String(clock)}`),
          shardKey: "group",
          consumer: failing,
          nowMs,
          newFenceToken: () => `fail-${String(clock)}`,
          wait: async (milliseconds) => {
            clock += milliseconds;
          },
        });
      }
      const deadLettered = intentsOfShard(
        storeShardPort(store, "group", () => `read-${String(clock)}`),
      ).find((value) => value.effectId === "failing");
      expect(deadLettered).toMatchObject({
        state: "dead-lettered",
        attempts: 5,
        lastFailure: "boom",
      });
      clock += 60_000;
      const afterDeadLetter = await drainOutboxOnce({
        shard: storeShardPort(store, "group", () => `final-${String(clock)}`),
        shardKey: "group",
        consumer: failing,
        nowMs,
        newFenceToken: () => `final-${String(clock)}`,
      });
      expect(afterDeadLetter.applied + afterDeadLetter.failed + afterDeadLetter.deadLettered).toBe(
        0,
      );
    } finally {
      removeRoot(root);
    }
  });
});

/* ------- GH-490 RFIND-20: the production consumer drains for real -------- */

describe("RFIND-20 the composed service drains a durable intent through the concrete consumer", () => {
  test("a started service applies a seeded change-shard intent with no fake consumer", async () => {
    const base = mkdtempSync(join(tmpdir(), "gh490-drain-e2e-"));
    let harness: ComposedHarness | undefined;
    let startPromise: Promise<unknown> | undefined;
    try {
      const ref = "GH-490";
      const root = join(base, "shard");
      const hostRoot = join(base, "host");
      const edge = createNodeServiceEdge();
      edge.ensurePrivateDirectory(root);
      edge.ensurePrivateDirectory(hostRoot);
      const shardDirectory = join(root, "changes", ref);
      edge.ensurePrivateDirectory(shardDirectory);
      const shardLedger = join(shardDirectory, "ledger.default.jsonl");
      const intent = {
        schema: "delivery.outbox.effect.async.v1",
        effectId: "seeded-1",
        class: "telemetry",
        ref,
        target: `commit.telemetry:${ref}`,
        state: "queued",
        attempts: 0,
        idempotencyKey: "outbox-async:telemetry:seeded-1",
        recordedAt: "2026-12-13T10:00:00.000Z",
        content: {
          schemaId: "delivery.commit.telemetry.v1",
          changeRef: ref,
          phaseId: "delivery",
          commitSha: "abc123",
          messageSource: "model",
          transport: "core-inference",
          tokenSpend: { inputTokens: 1, outputTokens: 1 },
          landedAt: "2026-12-13T10:00:00.000Z",
          transitionId: "t-seed",
        },
      };
      const seedWriter = createStateServiceGroupCommitWriter(edge, createStateServiceEngine());
      const seeded = seedWriter.appendBatch({ path: shardLedger }, [
        {
          kind: "outbox.effect",
          recordKey: `outbox.async:${ref}:seeded-1`,
          workItemRef: ref,
          payload: intent as never,
        },
      ]);
      expect(seeded.ok).toBe(true);

      harness = buildComposedHarness({
        root,
        hostRoot,
        ledgerPath: join(root, "ledger.default.jsonl"),
        snapshotPath: join(root, "snapshot.default.json"),
        outboxConsumerFactory: (ports) =>
          createOutboxConsumer({ append: ports.append, records: ports.records }),
      });
      const runtime = createStateServiceRuntime(harness.composition);
      startPromise = runtime.start({ foreground: true });
      await withTimeout(harness.listening, "drain start");
      const handler = harness.connectionHandler();
      if (handler === undefined) throw new Error("the service registered no connection handler");
      const client = openComposedClient(handler);
      // The touch loads the change shard, which starts its drain.
      client.request(2, {
        operation: "readRecords",
        shard: { root, shard: ref },
        readRecords: { atSeq: 1, keyPrefix: `outbox.async:${ref}:` },
      } as never);

      const deadline = Date.now() + 8_000;
      const readShard = (): string => edge.readText(shardLedger) ?? "";
      const drained = (): boolean => {
        const text = readShard();
        return text.includes("commit.telemetry") && text.includes('"state":"applied"');
      };
      while (!drained() && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      const text = readShard();
      expect(text).toContain("commit.telemetry");
      const records = text
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line) as Record<string, unknown>);
      const telemetry = records.filter((record) => record.kind === "commit.telemetry");
      expect(telemetry).toHaveLength(1);
      const telemetryPayload = telemetry[0]?.payload as Record<string, unknown>;
      expect(telemetryPayload.transitionId).toBe("t-seed");
      const intents = records
        .filter((record) => record.kind === "outbox.effect")
        .map((record) => record.payload as Record<string, unknown>);
      expect(intents.at(-1)?.state).toBe("applied");
    } finally {
      harness?.release();
      await startPromise;
      rmSync(base, { recursive: true, force: true });
    }
  });
});

/* ---------------- GH-542 reported read cost and digest bound -------------- */

describe("GH-542 reported read cost over an 8 MiB migrated store", () => {
  test("status performs two digest passes over the extent and backup within 1,000 ms", async () => {
    const base = mkdtempSync(join(tmpdir(), "gh542-reported-8mib-"));
    try {
      const root = join(base, "shard");
      const hostRoot = join(base, "host");
      const edge = createNodeServiceEdge();
      edge.ensurePrivateDirectory(root);
      edge.ensurePrivateDirectory(hostRoot);
      const ledgerPath = join(root, "ledger.default.jsonl");
      const snapshotPath = join(root, "snapshot.default.json");
      const markerPath = join(root, "migration.default.json");
      const record = buildRecord("queue.entry", "queue.entries:GH-1800", 1, {
        schema: "delivery.queue.entry.v1",
        ref: "GH-1800",
        repository: "github.com/acme/widgets",
        repositoryRoot: "/tmp/acme-repo",
        priority: 1,
        recordedAt: "2026-12-15T10:00:00Z",
        note: "x".repeat(8 * 1024 * 1024),
      });
      const text = serializeRecord(record);
      writeFileSync(
        join(root, "header.default.json"),
        `${JSON.stringify({ schemaVersion: STATE_SCHEMA_VERSION })}\n`,
        { mode: 0o600 },
      );
      writeFileSync(ledgerPath, text, { mode: 0o600 });
      const expectedDigest = stateServiceDigest(new TextEncoder().encode(text));

      const migrationHarness = buildComposedHarness({ root, hostRoot, ledgerPath, snapshotPath });
      const migrated = await createStateServiceRuntime(migrationHarness.composition).migrate({
        dryRun: false,
      });
      expect("data" in migrated, JSON.stringify(migrated)).toBe(true);
      if ("error" in migrated) throw new Error(migrated.error.summary);
      const marker = JSON.parse(readFileSync(markerPath, "utf8")) as {
        readonly byteCount: number;
        readonly recordCount: number;
        readonly sourceDigest: string;
        readonly backupPath: string;
        readonly backupDigest: string;
      };
      expect(marker.sourceDigest).toBe(expectedDigest);
      expect(marker.backupDigest).toBe(expectedDigest);
      expect(marker.recordCount).toBe(1);
      const backupPath = join(root, marker.backupPath);
      expect(readFileSync(backupPath).equals(Buffer.from(text))).toBe(true);

      const harness = buildComposedHarness({
        root,
        hostRoot,
        ledgerPath,
        snapshotPath,
        markerByteCount: marker.byteCount,
        backupPath,
      });
      const runtime = createStateServiceRuntime(harness.composition);
      const startedAt = performance.now();
      const status = await runtime.status();
      const elapsedMs = performance.now() - startedAt;
      expect("data" in status, JSON.stringify(status)).toBe(true);
      if ("data" in status) expect(status.data.shard).toEqual({ state: "migrated" });
      console.log(
        `GH-542 reported status: ledger=${marker.byteCount}B ` +
          `read=${elapsedMs.toFixed(1)}ms rate=${(elapsedMs / 8).toFixed(1)}ms/MiB`,
      );
      expect(elapsedMs).toBeLessThan(REPLAY_BOUND_MS);
      expect(harness.readFromCalls()).toBe(2);
      expect(harness.backupReadFroms()).toBe(1);
      expect(harness.ledgerReadFromOffsets()).toEqual([0]);
      expect(harness.ledgerReadTexts()).toBe(0);
      expect(harness.backupReadTexts()).toBe(0);
      expect(harness.ledgerBytesRead() + harness.backupBytesRead()).toBeLessThanOrEqual(
        marker.byteCount + Buffer.byteLength(text),
      );
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  }, 60_000);
});
