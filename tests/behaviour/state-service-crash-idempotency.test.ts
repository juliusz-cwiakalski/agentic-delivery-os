/**
 * TC-12 — a crash between the WAL write and the acknowledgement loses nothing
 * acked and duplicates nothing; a replay of the same (client instance, request
 * id) or the same (kind, key, payload digest) returns the prior sequence and
 * checksum and lands nothing (GH-489 AC-12, DEC-06).
 */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  appendCloseoutWithEffects,
  appendEffectsOnly,
  appendWithEffects,
  closeoutSpendRowAsyncIntent,
} from "../../packages/core/src/app/outbox";
import {
  createOutboxConsumer,
  drainOutboxOnce,
  storeShardPort,
} from "../../packages/core/src/app/outbox-drainer";
import type {
  StateServiceHelloFrame,
  StateServiceOperationRequest,
  StateServiceRequestFrame,
} from "../../packages/core/src/contracts/index";
import { STATE_SCHEMA_VERSION } from "../../packages/core/src/contracts/index";
import { telemetryAsyncIntent } from "../../packages/core/src/domain/outbox-async";
import {
  createStateServiceClient,
  decodeStateServiceFrame,
} from "../../packages/core/src/state/service/index";
import { openStore } from "../fixtures/state/harness";
import {
  buildServiceBackend,
  createMemoryEdge,
  createSyncClientTransport,
  openServiceClient,
  responseBody,
  TEST_CLIENT_IDENTITY,
} from "../fixtures/state/service-harness";

const ROOT = "/virtual/state/idempotency";
const IDENTITY = {
  level: "local" as const,
  workspaceId: "default",
  fenceNamespace: "cli",
  schemaVersion: STATE_SCHEMA_VERSION,
  stateDirectory: ROOT,
};

type SeenIds = { readonly helloId?: number; readonly requestId?: number };

const idsOf = (bytes: Uint8Array): SeenIds[] => {
  const ids: SeenIds[] = [];
  let offset = 0;
  while (offset + 4 <= bytes.length) {
    const view = new DataView(bytes.buffer, bytes.byteOffset + offset, 4);
    const length = view.getUint32(0, false);
    const frameBytes = bytes.slice(offset, offset + 4 + length);
    offset += 4 + length;
    const decoded = decodeStateServiceFrame(frameBytes);
    if (!decoded.ok) continue;
    const frame = decoded.value;
    if (frame.frame === "hello") ids.push({ helloId: (frame as StateServiceHelloFrame).requestId });
    if (frame.frame === "request") {
      ids.push({ requestId: (frame as StateServiceRequestFrame).requestId });
    }
  }
  return ids;
};

describe("TC-12 a lost acknowledgement replays the same ids and lands nothing", () => {
  test("an append retried after a lost ack returns the prior sequence and lands one record", () => {
    const backend = buildServiceBackend({ edge: createMemoryEdge(), root: ROOT });
    let lost = false;
    const exchanges: readonly SeenIds[][] = [];
    const transport = createSyncClientTransport(backend.server, {
      onExchange: (bytes) => {
        (exchanges as SeenIds[][]).push(idsOf(bytes));
      },
      loseAck: (operation) => {
        if (operation === "append" && !lost) {
          lost = true;
          return true;
        }
        return false;
      },
    });
    const client = createStateServiceClient({
      identity: IDENTITY,
      transport,
      client: TEST_CLIENT_IDENTITY,
    });
    const acquired = client.acquireFence("fence-1");
    if (!acquired.ok) throw new Error("fence refused");

    const appended = client.append(acquired.value.handle, {
      kind: "park",
      recordKey: "park:1",
      payload: { v: 1 },
    });
    expect(appended.ok).toBe(true);
    if (!appended.ok) throw new Error("append refused");
    expect(appended.value.sequence).toBe(1);
    expect(appended.value.checksum.length).toBeGreaterThan(0);
    expect(backend.engine.recordCount()).toBe(1);

    const lines = (backend.edge.text(backend.ledgerPath) ?? "").trim().split("\n");
    expect(lines).toHaveLength(1);

    // The lost exchange and its retry carry the SAME hello and request ids.
    const requestIds = exchanges
      .filter((frames) => frames.some((frame) => frame.requestId !== undefined))
      .map((frames) => frames.find((frame) => frame.requestId !== undefined)?.requestId)
      .filter((value): value is number => value !== undefined);
    expect(requestIds.length).toBeGreaterThanOrEqual(3);
    const lastTwo = requestIds.slice(-2);
    expect(lastTwo[0]).toBe(lastTwo[1]);
  });

  test("the same (kind, key, payload digest) replays across a restart", () => {
    const first = buildServiceBackend({ edge: createMemoryEdge(), root: ROOT });
    const transport = createSyncClientTransport(first.server);
    const client = createStateServiceClient({
      identity: IDENTITY,
      transport,
      client: TEST_CLIENT_IDENTITY,
    });
    const acquired = client.acquireFence("fence-1");
    if (!acquired.ok) throw new Error("fence refused");
    const original = client.append(acquired.value.handle, {
      kind: "park",
      recordKey: "park:1",
      payload: { v: 1 },
    });
    expect(original.ok).toBe(true);
    if (!original.ok) throw new Error("append refused");

    // A restart rebuilds the shard from the verified records.
    const read = first.engine.readRecordsAt(first.engine.currentSeq());
    if (!read.ok) throw new Error("records unreadable");
    const restarted = buildServiceBackend({
      edge: createMemoryEdge(),
      root: ROOT,
      records: read.value.records,
    });
    const restartTransport = createSyncClientTransport(restarted.server);
    const restartedClient = createStateServiceClient({
      identity: IDENTITY,
      transport: restartTransport,
      client: TEST_CLIENT_IDENTITY,
    });
    const replayFence = restartedClient.acquireFence("fence-2");
    if (!replayFence.ok) throw new Error("fence refused after restart");
    const replay = restartedClient.append(replayFence.value.handle, {
      kind: "park",
      recordKey: "park:1",
      payload: { v: 1 },
    });
    expect(replay.ok).toBe(true);
    if (!replay.ok) throw new Error("replay refused");
    expect(replay.value.sequence).toBe(original.value.sequence);
    expect(replay.value.checksum).toBe(original.value.checksum);
    expect(restarted.engine.recordCount()).toBe(1);
    // The restarted writer landed nothing new: no ledger line was written.
    expect(restarted.edge.exists(restarted.ledgerPath)).toBe(false);
  });

  test("a lost batch ack replays every member and duplicates none", () => {
    const backend = buildServiceBackend({ edge: createMemoryEdge(), root: ROOT });
    let lost = false;
    const transport = createSyncClientTransport(backend.server, {
      loseAck: (operation) => {
        if (operation === "appendBatch" && !lost) {
          lost = true;
          return true;
        }
        return false;
      },
    });
    const client = createStateServiceClient({
      identity: IDENTITY,
      transport,
      client: TEST_CLIENT_IDENTITY,
    });
    const acquired = client.acquireFence("fence-1");
    if (!acquired.ok) throw new Error("fence refused");
    const batch = client.appendBatch;
    if (batch === undefined) throw new Error("appendBatch is not implemented");
    const appended = batch(acquired.value.handle, [
      { kind: "park", recordKey: "park:1", payload: { v: 1 } },
      { kind: "park", recordKey: "park:2", payload: { v: 2 } },
    ]);
    expect(appended.ok).toBe(true);
    if (!appended.ok) throw new Error("batch refused");
    expect(appended.value.map((outcome) => outcome.sequence)).toEqual([1, 2]);
    expect(backend.engine.recordCount()).toBe(2);
    expect((backend.edge.text(backend.ledgerPath) ?? "").trim().split("\n")).toHaveLength(2);
  });
});

/* -------------- AC-15 a sync record and its intent are one batch ---------- */

const BATCH_ROOT = "/memory/gh490-outbox-batch";
const BATCH_REF = "GH-490";
const BATCH_INTENT_KEY = `outbox.async:${BATCH_REF}:effect-1`;

type ShardTargetedRequest = StateServiceOperationRequest & {
  readonly shard: { readonly root: string; readonly shard: string };
};

const syncAndIntentBatch = (): ShardTargetedRequest => ({
  operation: "appendBatch",
  shard: { root: BATCH_ROOT, shard: BATCH_REF },
  appendBatch: {
    requests: [
      {
        kind: "phase.transition",
        recordKey: "phase.transitions:GH-490",
        workItemRef: BATCH_REF,
        payload: {
          changeRef: BATCH_REF,
          phaseId: "delivery",
          operation: "complete",
          intent: "atomic",
        } as never,
      },
      {
        kind: "outbox.effect",
        recordKey: BATCH_INTENT_KEY,
        workItemRef: BATCH_REF,
        payload: {
          schema: "delivery.outbox.effect.async.v1",
          effectId: "effect-1",
          class: "telemetry",
          ref: BATCH_REF,
          target: `commit.telemetry:${BATCH_REF}`,
          state: "queued",
          attempts: 0,
        } as never,
      },
    ],
  },
});

describe("AC-15 a sync record and its async intent replay exactly once", () => {
  test("the retry a lost acknowledgement produces returns the same sequences and lands nothing", () => {
    const backend = buildServiceBackend({
      edge: createMemoryEdge(),
      root: BATCH_ROOT,
      shardRecords: { [BATCH_REF]: [] },
    });
    const shardLedgerPath = backend.shardLedgerPath(BATCH_REF);
    const client = openServiceClient(backend.server, {
      pid: 60_001,
      processStartMs: 1,
      buildId: "batch-writer",
      changeRef: BATCH_REF,
    });
    client.hello(1);

    client.request(2, syncAndIntentBatch());
    const first = client.reply(2);
    // RED on the base tree: the outbox.effect member of a change-shard batch is
    // refused as group-scoped, so the paired batch never lands.
    expect(first?.frame).toBe("response");
    const firstBody = responseBody(first) as
      | { outcomes?: readonly { sequence: number; shard?: string; replayed: boolean }[] }
      | undefined;
    expect(firstBody?.outcomes?.map((outcome) => outcome.sequence)).toEqual([1, 2]);
    expect(firstBody?.outcomes?.every((outcome) => outcome.shard === BATCH_REF)).toBe(true);
    expect(firstBody?.outcomes?.every((outcome) => outcome.replayed === false)).toBe(true);

    const landed = backend.edge.text(shardLedgerPath) ?? "";
    expect(landed.trim().split("\n").filter(Boolean)).toHaveLength(2);
    // Sync record first, its intent second, in one positioned write.
    const sequenceOf = (kind: string): number | undefined => {
      const line = landed
        .trim()
        .split("\n")
        .find((entry) => entry.includes(`"kind":"${kind}"`));
      return line === undefined
        ? undefined
        : (JSON.parse(line) as { readonly sequence: number }).sequence;
    };
    expect(sequenceOf("phase.transition")).toBe(1);
    expect(sequenceOf("outbox.effect")).toBe(2);

    // The client retries the identical batch after a lost acknowledgement.
    client.request(3, syncAndIntentBatch());
    const retried = client.reply(3);
    expect(retried?.frame).toBe("response");
    const retriedBody = responseBody(retried) as
      | { outcomes?: readonly { sequence: number; replayed: boolean }[] }
      | undefined;
    expect(retriedBody?.outcomes?.map((outcome) => outcome.sequence)).toEqual([1, 2]);
    expect(retriedBody?.outcomes?.every((outcome) => outcome.replayed === true)).toBe(true);

    // Nothing new landed: no second effect, no second receipt.
    const afterRetry = backend.edge.text(shardLedgerPath) ?? "";
    expect(afterRetry).toBe(landed);
    expect(afterRetry).not.toContain("command.receipts:");
    expect(afterRetry.split(BATCH_INTENT_KEY)).toHaveLength(2);
  });
});

/* -------- GH-490 AC-01 / TC-01: the real co-built seam, one flush -------- */

describe("TC-01 the real seam lands the sync record and its intents in one live flush", () => {
  const REF = "GH-490";
  const liveStore = (
    root: string,
    transport: Parameters<typeof createStateServiceClient>[0]["transport"],
  ) => {
    const identity = { ...IDENTITY, stateDirectory: root };
    return createStateServiceClient({
      identity,
      transport,
      client: { ...TEST_CLIENT_IDENTITY, changeRef: REF },
    });
  };
  const intentOf = (effectId: string) =>
    telemetryAsyncIntent({
      ref: REF,
      phaseId: "delivery",
      commitSha: "abc123",
      transitionId: `transition-${effectId}`,
      recordedAt: "2026-12-13T10:00:00.000Z",
      content: {
        schemaId: "delivery.commit.telemetry.v1",
        changeRef: REF,
        phaseId: "delivery",
        commitSha: "abc123",
        transitionId: `transition-${effectId}`,
      },
    });
  const syncRequest = {
    kind: "phase.transition",
    recordKey: `phase.transitions:${REF}`,
    workItemRef: REF,
    payload: { changeRef: REF, phaseId: "delivery", operation: "complete" },
  } as const;

  test("the phase-transition seam writes one batch, the sync record first, with one flush", () => {
    const root = "/virtual/gh490-seam-transition";
    const edge = createMemoryEdge();
    const backend = buildServiceBackend({ edge, root, shardRecords: { [REF]: [] } });
    const transport = createSyncClientTransport(backend.server);
    const store = liveStore(root, transport);
    const intent = intentOf("e1");
    const seam = appendWithEffects({
      store,
      fenceToken: "fence-seam",
      workItemRef: REF,
      sync: syncRequest,
      intents: [intent],
      liveService: true,
    });
    expect(seam).toMatchObject({
      ok: true,
      committed: [syncRequest.recordKey],
      queued: [intent.effectId],
      dropped: [],
    });
    const lines = (edge.text(backend.shardLedgerPath(REF)) ?? "")
      .trim()
      .split("\n")
      .filter(Boolean);
    expect(lines).toHaveLength(2);
    const records = lines.map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(records.map((record) => record.kind)).toEqual(["phase.transition", "outbox.effect"]);
    expect(records.map((record) => record.sequence)).toEqual([1, 2]);
    // One positioned write and one flush for the pair.
    expect(edge.syncCount()).toBe(1);
  });

  test("the closeout seam co-builds its operation record with the spend-row intent", () => {
    const root = "/virtual/gh490-seam-closeout";
    const edge = createMemoryEdge();
    const backend = buildServiceBackend({ edge, root, shardRecords: { [REF]: [] } });
    const store = liveStore(root, createSyncClientTransport(backend.server));
    const spend = closeoutSpendRowAsyncIntent({ ref: REF, recordedAt: "2026-12-13T10:00:00.000Z" });
    const closeoutSync = {
      kind: "closeout.operation",
      recordKey: `closeout.operations:${REF}`,
      workItemRef: REF,
      payload: { schemaId: "delivery.closeout.operation.v1", operationId: "op-1" },
    } as const;
    const seam = appendCloseoutWithEffects({
      store,
      fenceToken: "fence-closeout",
      workItemRef: REF,
      sync: closeoutSync,
      intents: [spend],
      liveService: true,
    });
    expect(seam).toMatchObject({ ok: true, queued: [spend.effectId] });
    const records = (edge.text(backend.shardLedgerPath(REF)) ?? "")
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(records.map((record) => record.kind)).toEqual(["closeout.operation", "outbox.effect"]);
    expect(edge.syncCount()).toBe(1);
  });

  test("a crash before the flush lands nothing; a crash after it lands both once", () => {
    const rootBefore = "/virtual/gh490-seam-crash-before";
    const edgeBefore = createMemoryEdge();
    const backendBefore = buildServiceBackend({
      edge: edgeBefore,
      root: rootBefore,
      shardRecords: { [REF]: [] },
    });
    const inner = createSyncClientTransport(backendBefore.server);
    const crashing = {
      exchange: (input: Parameters<typeof inner.exchange>[0]) => {
        const decoded = decodeStateServiceFrame(input.request);
        const operation =
          decoded.ok && decoded.value.frame === "request" ? decoded.value.operation : undefined;
        if (operation === "appendBatch") throw new Error("crash before the flush");
        return inner.exchange(input);
      },
    };
    const storeBefore = liveStore(rootBefore, crashing);
    const crashed = appendWithEffects({
      store: storeBefore,
      fenceToken: "fence-crash-before",
      workItemRef: REF,
      sync: syncRequest,
      intents: [intentOf("e-before")],
      liveService: true,
    });
    expect(crashed.ok).toBe(false);
    expect((edgeBefore.text(backendBefore.shardLedgerPath(REF)) ?? "").trim()).toBe("");

    const rootAfter = "/virtual/gh490-seam-crash-after";
    const edgeAfter = createMemoryEdge();
    const backendAfter = buildServiceBackend({
      edge: edgeAfter,
      root: rootAfter,
      shardRecords: { [REF]: [] },
    });
    let lost = false;
    const losing = createSyncClientTransport(backendAfter.server, {
      // The flush lands and only its acknowledgement is lost: the client
      // retries with the same request ids and the replay appends nothing.
      loseAck: (operation) => {
        if (operation !== "appendBatch" || lost) return false;
        lost = true;
        return true;
      },
    });
    const storeAfter = liveStore(rootAfter, losing);
    const landed = appendWithEffects({
      store: storeAfter,
      fenceToken: "fence-crash-after",
      workItemRef: REF,
      sync: syncRequest,
      intents: [intentOf("e-after")],
      liveService: true,
    });
    expect(landed.ok).toBe(true);
    const lines = (edgeAfter.text(backendAfter.shardLedgerPath(REF)) ?? "")
      .trim()
      .split("\n")
      .filter(Boolean);
    expect(lines).toHaveLength(2);
    expect(edgeAfter.syncCount()).toBe(1);
  });

  test("with no live service the intent is written first and a drain replays it once", async () => {
    const root = mkdtempSync(join(tmpdir(), "gh490-tc01-offline-"));
    try {
      const identity = { ...IDENTITY, stateDirectory: root, workspaceId: "offline" };
      const { store } = openStore(identity);
      const intent = intentOf("e-offline");
      const effects = appendEffectsOnly({
        store,
        fenceToken: "fence-offline-intent",
        workItemRef: REF,
        intents: [intent],
      });
      expect(effects).toMatchObject({ ok: true, queued: [intent.effectId] });
      const acquired = store.acquireFence("fence-offline-sync", REF);
      if (!acquired.ok) throw new Error("sync fence refused");
      const sync = store.append(acquired.value.handle, syncRequest);
      store.releaseFence(acquired.value.handle);
      expect(sync.ok).toBe(true);
      const ordered = store.readRecords("phase.transitions:");
      const order = ordered.ok ? ordered.value.records : [];
      expect(order.map((record) => record.kind)).toEqual(["phase.transition"]);
      const all = store.readRecords();
      const kinds = all.ok ? all.value.records.map((record) => record.kind) : [];
      expect(kinds.indexOf("phase.transition")).toBeGreaterThan(kinds.indexOf("outbox.effect"));

      const consumer = createOutboxConsumer({
        append: (request) => {
          const fence = store.acquireFence("fence-apply", REF);
          if (!fence.ok) return false;
          const appended = store.append(fence.value.handle, {
            kind: request.kind,
            recordKey: request.recordKey,
            payload: request.payload as never,
            ...(request.workItemRef === undefined ? {} : { workItemRef: request.workItemRef }),
          });
          store.releaseFence(fence.value.handle);
          return appended.ok;
        },
        records: (prefix) => {
          const read = store.readRecords(prefix);
          return read.ok
            ? read.value.records.map((record) => ({
                key: record.key,
                kind: record.kind,
                payload: record.payload,
              }))
            : [];
        },
      });
      const drain = async () =>
        drainOutboxOnce({
          shard: storeShardPort(store, REF, () => "drain-fence"),
          shardKey: REF,
          consumer,
          nowMs: () => 0,
          newFenceToken: () => "drain-fence",
        });
      expect(await drain()).toMatchObject({ applied: 1 });
      const telemetry = store.readRecords("commit.telemetry:");
      expect(telemetry.ok ? telemetry.value.records.length : 0).toBe(1);
      // A second drain applies nothing and appends no second row.
      expect(await drain()).toMatchObject({ applied: 0 });
      const again = store.readRecords("commit.telemetry:");
      expect(again.ok ? again.value.records.length : 0).toBe(1);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
