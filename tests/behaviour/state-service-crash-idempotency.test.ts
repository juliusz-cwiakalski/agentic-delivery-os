/**
 * TC-12 — a crash between the WAL write and the acknowledgement loses nothing
 * acked and duplicates nothing; a replay of the same (client instance, request
 * id) or the same (kind, key, payload digest) returns the prior sequence and
 * checksum and lands nothing (GH-489 AC-12, DEC-06).
 */
import { describe, expect, test } from "bun:test";
import type {
  StateServiceHelloFrame,
  StateServiceOperationRequest,
  StateServiceRequestFrame,
} from "../../packages/core/src/contracts/index";
import { STATE_SCHEMA_VERSION } from "../../packages/core/src/contracts/index";
import {
  createStateServiceClient,
  decodeStateServiceFrame,
} from "../../packages/core/src/state/service/index";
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
