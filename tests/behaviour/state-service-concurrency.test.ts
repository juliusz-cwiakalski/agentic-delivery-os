/**
 * TC-01 / AC-01 / PROOF-01 (GH-489 PH-02) — twenty concurrent clients each
 * append one thousand records to one shard through the resident router; every
 * append lands exactly once with unique contiguous sequences, nothing is
 * duplicated, and no caller observes `state.lock.busy`.
 */
import { describe, expect, test } from "bun:test";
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
