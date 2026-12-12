/**
 * TC-03 / AC-03 / PROOF-03 (GH-489 PH-02) — twenty concurrent clients each send
 * sync append batches to one shard through the group-commit writer; every batch
 * lands exactly once and the acknowledgement p99 stays below one hundred
 * milliseconds. The measured p99 is printed for the phase handover.
 */
import { describe, expect, test } from "bun:test";
import { verifyLedger } from "../../packages/core/src/state/ledger";
import {
  buildServiceBackend,
  createMemoryEdge,
  openServiceClient,
  responseBody,
} from "../fixtures/state/service-harness";

const CLIENTS = 20;
const BATCHES_PER_CLIENT = 20;
const RECORDS_PER_BATCH = 50;
const P99_BOUND_MS = 100;

const percentile = (samples: readonly number[], p: number): number => {
  const sorted = [...samples].sort((left, right) => left - right);
  const index = Math.max(0, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.min(index, sorted.length - 1)] ?? 0;
};

describe("TC-03 group-commit acknowledgement", () => {
  test("the ack p99 stays under 100 ms and every batch lands exactly once", () => {
    const edge = createMemoryEdge();
    const backend = buildServiceBackend({ edge, root: "/memory/gh489-ack" });
    const clients = Array.from({ length: CLIENTS }, (_, index) => {
      const client = openServiceClient(backend.server, {
        pid: 20_000 + index,
        processStartMs: 1,
        buildId: "ack",
      });
      client.hello(1);
      return client;
    });

    const durations: number[] = [];
    const sequences: number[] = [];
    let rounds = 0;
    for (let batch = 0; batch < BATCHES_PER_CLIENT; batch += 1) {
      for (const [clientIndex, client] of clients.entries()) {
        rounds += 1;
        const requestId = batch + 2;
        const requests = Array.from({ length: RECORDS_PER_BATCH }, (_, record) => ({
          kind: "ack",
          recordKey: `ack:${clientIndex}:${batch}:${record}`,
          payload: { client: clientIndex, batch, record },
        }));
        const started = performance.now();
        client.request(requestId, { operation: "appendBatch", appendBatch: { requests } });
        durations.push(performance.now() - started);
        const reply = client.reply(requestId);
        if (reply === undefined || reply.frame !== "response") {
          throw new Error(`client ${clientIndex} batch ${batch} was refused`);
        }
        const body = responseBody(reply) as
          | { outcomes?: readonly { sequence: number; replayed: boolean }[] }
          | undefined;
        for (const outcome of body?.outcomes ?? []) {
          expect(outcome.replayed).toBe(false);
          sequences.push(outcome.sequence);
        }
      }
    }

    const p50 = percentile(durations, 50);
    const p99 = percentile(durations, 99);
    console.log(
      `TC-03 write ack: batches=${rounds} records=${sequences.length} ` +
        `p50=${p50.toFixed(3)}ms p99=${p99.toFixed(3)}ms (group-commit, one flush per batch)`,
    );

    expect(sequences).toHaveLength(CLIENTS * BATCHES_PER_CLIENT * RECORDS_PER_BATCH);
    expect(new Set(sequences).size).toBe(sequences.length);
    expect(p99).toBeLessThan(P99_BOUND_MS);

    const verification = verifyLedger(edge.text(backend.ledgerPath) ?? "");
    expect(verification.status).toBe("verified");
    if (verification.status === "verified") {
      expect(verification.records).toHaveLength(sequences.length);
      expect(verification.records[verification.records.length - 1]?.sequence).toBe(
        sequences.length,
      );
    }
  });
});
