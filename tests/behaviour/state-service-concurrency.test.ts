/**
 * TC-01 / AC-01 / PROOF-01 (GH-489 PH-02) — twenty concurrent clients each
 * append one thousand records to one shard through the resident router; every
 * append lands exactly once with unique contiguous sequences, nothing is
 * duplicated, and no caller observes `state.lock.busy`.
 */
import { describe, expect, test } from "bun:test";
import type { StateServiceOperationRequest } from "../../packages/core/src/contracts/index";
import { analyzeTear, verifyLedger } from "../../packages/core/src/state/ledger";
import {
  buildServiceBackend,
  createMemoryEdge,
  openServiceClient,
  responseBody,
} from "../fixtures/state/service-harness";

const CLIENTS = 20;
const APPENDS_PER_CLIENT = 1_000;

describe("TC-01 twenty concurrent clients", () => {
  test("every append lands once with contiguous sequences and no caller-visible busy", () => {
    const edge = createMemoryEdge();
    const backend = buildServiceBackend({ edge, root: "/memory/gh489-concurrency" });
    const clients = Array.from({ length: CLIENTS }, (_, index) => {
      const client = openServiceClient(backend.server, {
        pid: 10_000 + index,
        processStartMs: 1,
        buildId: "concurrency",
      });
      client.hello(1);
      return client;
    });

    const sequences: number[] = [];
    let refusals = 0;
    for (let round = 0; round < APPENDS_PER_CLIENT; round += 1) {
      for (const [clientIndex, client] of clients.entries()) {
        const requestId = round + 2;
        client.request(requestId, {
          operation: "append",
          append: {
            kind: "concurrent",
            recordKey: `concurrent:${clientIndex}:${round}`,
            payload: { client: clientIndex, round },
          },
        });
        const reply = client.reply(requestId);
        if (reply === undefined) throw new Error(`client ${clientIndex} lost its reply`);
        if (reply.frame === "refusal") {
          refusals += 1;
          continue;
        }
        const body = responseBody(reply) as { sequence?: number } | undefined;
        if (body?.sequence !== undefined) sequences.push(body.sequence);
      }
    }

    expect(refusals).toBe(0);
    expect(sequences).toHaveLength(CLIENTS * APPENDS_PER_CLIENT);
    const unique = [...new Set(sequences)].sort((left, right) => left - right);
    expect(unique).toHaveLength(CLIENTS * APPENDS_PER_CLIENT);
    expect(unique[0]).toBe(1);
    expect(unique[unique.length - 1]).toBe(CLIENTS * APPENDS_PER_CLIENT);
    for (let index = 0; index < unique.length; index += 1) {
      expect(unique[index]).toBe(index + 1);
    }

    const ledger = edge.text(backend.ledgerPath) ?? "";
    const verification = verifyLedger(ledger);
    expect(verification.status).toBe("verified");
    if (verification.status === "verified") {
      expect(verification.records).toHaveLength(CLIENTS * APPENDS_PER_CLIENT);
    }
    expect(analyzeTear(ledger)).toBeUndefined();

    // No frame anywhere carries a lock-busy refusal: the service serialises the
    // one shard without exposing a fence to a caller.
    for (const client of clients) {
      expect(
        client
          .frames()
          .some(
            (frame) => frame.frame === "refusal" && frame.refusal.reason === "service-unavailable",
          ),
      ).toBe(false);
    }
  });
});

/* ------------------- AC-14 per-shard writer isolation -------------------- */

const ISOLATION_ROOT = "/memory/gh490-outbox-isolation";
const ISOLATION_REF = "GH-490";
const ISOLATION_ROUNDS = 20;

type ShardTargetedRequest = StateServiceOperationRequest & {
  readonly shard: { readonly root: string; readonly shard: string };
};

const asyncIntentBatch = (ordinal: number): ShardTargetedRequest => ({
  operation: "appendBatch",
  shard: { root: ISOLATION_ROOT, shard: ISOLATION_REF },
  appendBatch: {
    requests: [
      {
        kind: "outbox.effect",
        recordKey: `outbox.async:${ISOLATION_REF}:effect-${ordinal}`,
        workItemRef: ISOLATION_REF,
        payload: {
          schema: "delivery.outbox.effect.async.v1",
          effectId: `effect-${ordinal}`,
          class: "telemetry",
          ref: ISOLATION_REF,
          target: `commit.telemetry:${ISOLATION_REF}`,
          state: "queued",
          attempts: 0,
        } as never,
      },
    ],
  },
});

const groupEffectAppend = (ordinal: number): StateServiceOperationRequest => ({
  operation: "appendBatch",
  appendBatch: {
    requests: [
      {
        kind: "outbox.effect",
        recordKey: `outbox.effects:group-${ordinal}`,
        payload: {
          schema: "delivery.outbox.effect.v1",
          effectId: `group-${ordinal}`,
          effectKind: "commit",
          state: "accepted",
        } as never,
      },
    ],
  },
});

describe("AC-14 two served shards keep separate sequences, flushes and ledgers", () => {
  test("concurrent writers never share a sequence, a flush or a ledger", () => {
    const edge = createMemoryEdge();
    const backend = buildServiceBackend({
      edge,
      root: ISOLATION_ROOT,
      shardRecords: { [ISOLATION_REF]: [] },
    });
    const shardLedgerPath = backend.shardLedgerPath(ISOLATION_REF);
    const changeWriter = openServiceClient(backend.server, {
      pid: 50_001,
      processStartMs: 1,
      buildId: "change-writer",
      changeRef: ISOLATION_REF,
    });
    const groupWriter = openServiceClient(backend.server, {
      pid: 50_002,
      processStartMs: 1,
      buildId: "group-writer",
    });
    changeWriter.hello(1);
    groupWriter.hello(1);

    const changeSequences: number[] = [];
    const groupSequences: number[] = [];
    let refusals = 0;
    for (let ordinal = 1; ordinal <= ISOLATION_ROUNDS; ordinal += 1) {
      const requestId = ordinal + 1;
      changeWriter.request(requestId, asyncIntentBatch(ordinal));
      groupWriter.request(requestId, groupEffectAppend(ordinal));
      for (const [client, target] of [
        [changeWriter, changeSequences],
        [groupWriter, groupSequences],
      ] as const) {
        const reply = client.reply(requestId);
        expect(reply).toBeDefined();
        if (reply?.frame !== "response") {
          refusals += 1;
          continue;
        }
        const body = responseBody(reply) as
          | { outcomes?: readonly { sequence: number; replayed: boolean }[] }
          | undefined;
        const sequence = body?.outcomes?.[0]?.sequence;
        if (sequence === undefined) {
          refusals += 1;
          continue;
        }
        target.push(sequence);
      }
    }

    // RED on the base tree: the delivered router keeps every outbox.effect in
    // the group store, so each change-shard batch is refused.
    expect(refusals).toBe(0);
    const expected = Array.from({ length: ISOLATION_ROUNDS }, (_, index) => index + 1);
    expect(changeSequences).toEqual(expected);
    expect(groupSequences).toEqual(expected);
    // One accepted batch is one positioned write and one flush, never a shared one.
    expect(edge.syncCount()).toBe(ISOLATION_ROUNDS * 2);

    const changeText = edge.text(shardLedgerPath) ?? "";
    const groupText = edge.text(backend.ledgerPath) ?? "";
    const changeLines = changeText.trim().split("\n").filter(Boolean);
    const groupLines = groupText.trim().split("\n").filter(Boolean);
    expect(changeLines).toHaveLength(ISOLATION_ROUNDS);
    expect(groupLines).toHaveLength(ISOLATION_ROUNDS);
    expect(changeLines.every((line) => line.includes(`outbox.async:${ISOLATION_REF}:`))).toBe(true);
    expect(groupLines.every((line) => line.includes("outbox.effects:"))).toBe(true);

    const changeVerification = verifyLedger(changeText);
    expect(changeVerification.status).toBe("verified");
    if (changeVerification.status === "verified") {
      expect(changeVerification.records.map((record) => record.sequence)).toEqual(expected);
    }
    const groupVerification = verifyLedger(groupText);
    expect(groupVerification.status).toBe("verified");
    if (groupVerification.status === "verified") {
      expect(groupVerification.records.map((record) => record.sequence)).toEqual(expected);
    }

    // A lost acknowledgement's retry replays at the shard's own sequence and
    // lands nothing: no duplicate effect and no duplicate receipt.
    const retryId = ISOLATION_ROUNDS + 2;
    changeWriter.request(retryId, asyncIntentBatch(ISOLATION_ROUNDS));
    const retried = changeWriter.reply(retryId);
    expect(retried?.frame).toBe("response");
    const retriedBody = responseBody(retried) as
      | { outcomes?: readonly { sequence: number; replayed: boolean }[] }
      | undefined;
    expect(retriedBody?.outcomes?.[0]?.sequence).toBe(ISOLATION_ROUNDS);
    expect(retriedBody?.outcomes?.[0]?.replayed).toBe(true);
    expect(edge.text(shardLedgerPath)).toBe(changeText);
    expect(edge.text(backend.ledgerPath)).toBe(groupText);
  });
});
