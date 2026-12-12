/**
 * GH-493 TC-06 — the convergence replay by delivery-request identity.
 *
 * A recorded indeterminate landing whose delivery request the provider now
 * asserts merged converges to `merged` with zero landing calls, appends exactly
 * one replayed merged record carrying the delivery request identity, and a
 * recorded merged transaction replays with no second record.
 */
import { describe, expect, test } from "bun:test";
import {
  baseRequest,
  createMergeHarness,
  MERGE_LANDING_SHA,
  transactionRecord,
} from "../fixtures/merge/harness";

const MERGED_REQUEST_IDENTITY = "991";

const mergedRequest = () =>
  baseRequest({
    identity: { systemName: "github", entityId: MERGED_REQUEST_IDENTITY },
    reviewState: "merged",
    headSha: MERGE_LANDING_SHA,
  });

const dataOf = (run: { envelope?: Record<string, unknown> }) =>
  run.envelope?.data as Record<string, unknown> | undefined;

const rawPayloads = (harness: ReturnType<typeof createMergeHarness>) => {
  const read = harness.store.readRecords("merge.transaction:");
  if (!read.ok) throw new Error(`ledger read failed: ${read.error.code}`);
  return read.value.records
    .map((record) => record.payload)
    .filter(
      (payload): payload is Record<string, unknown> =>
        typeof payload === "object" && payload !== null && !Array.isArray(payload),
    );
};

describe("TC-06 a recorded indeterminate landing the provider now reports merged converges", () => {
  test("it reports merged with zero landings and appends one replayed record carrying the identity", async () => {
    const harness = createMergeHarness();
    try {
      harness.seedTransaction(
        transactionRecord({
          result: "landing-unverified",
          replayed: false,
          landing: { shaOnBase: "unknown", requestState: "unknown" },
        }),
      );
      harness.setRequest(mergedRequest());

      const result = await harness.run();
      expect(result.exitCode).toBe(0);
      expect(dataOf(result)?.result).toBe("merged");
      expect(dataOf(result)?.replayed).toBe(true);
      expect(harness.counts.landing).toBe(0);

      const replayed = rawPayloads(harness).filter(
        (payload) => payload.result === "merged" && payload.replayed === true,
      );
      expect(replayed).toHaveLength(1);
      expect(replayed[0]?.deliveryRequest).toBe(MERGED_REQUEST_IDENTITY);
    } finally {
      harness.cleanup();
    }
  });

  test("a recorded merged transaction replays with no second record", async () => {
    const harness = createMergeHarness();
    try {
      harness.seedTransaction(transactionRecord({ deliveryRequest: MERGED_REQUEST_IDENTITY }));
      harness.setRequest(mergedRequest());

      const result = await harness.run();
      expect(result.exitCode).toBe(0);
      expect(dataOf(result)?.result).toBe("merged");
      expect(harness.counts.landing).toBe(0);
      expect(harness.transactions()).toHaveLength(1);
      expect(rawPayloads(harness)).toHaveLength(1);
    } finally {
      harness.cleanup();
    }
  });

  test("a record-less converged replay appends one merged record with the resolved identity", async () => {
    const harness = createMergeHarness();
    try {
      harness.setRequest(mergedRequest());

      const result = await harness.run();
      expect(result.exitCode).toBe(0);
      expect(dataOf(result)?.result).toBe("merged");
      expect(harness.counts.landing).toBe(0);
      const payloads = rawPayloads(harness);
      expect(payloads).toHaveLength(1);
      expect(payloads[0]?.replayed).toBe(true);
      expect(payloads[0]?.deliveryRequest).toBe(MERGED_REQUEST_IDENTITY);
    } finally {
      harness.cleanup();
    }
  });
});
