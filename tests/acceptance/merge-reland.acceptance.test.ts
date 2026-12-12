/**
 * GH-493 acceptance — TC-10 (AC-10): command-level data integrity for the merge
 * ledger's concurrent append and the converged replay append.
 *
 * AC-10 has two halves. The first is the shipped merge ledger append over a
 * `StateStorePort` whose append seam interleaves a foreign record landed by
 * another lane between the pre-read and this append: the own record must still
 * land with its expected sequence and payload and report no `state.store.torn`,
 * while a genuinely absent own record still refuses `state.store.torn`. The
 * second is the convergence replay over the merge fixture harness: a recorded
 * `landing-unverified` transaction whose delivery request the provider now
 * asserts merged appends exactly one `merged` record with `replayed: true` and
 * the delivery request identity, while a recorded `merged` transaction replays
 * with no second record.
 *
 * Every case runs over the real temp state ledger and the harness's recording
 * ports. No live provider, no network, and no hand-edited event: the foreign
 * lane appends through the same shipped `appendMergeGateVerification`.
 */
import { describe, expect, test } from "bun:test";
import type {
  MergeGateVerificationRecord,
  StateStorePort,
} from "../../packages/core/src/contracts/index";
import { runMergeTransaction } from "../../packages/core/src/domain/merge-transaction";
import { appendMergeGateVerification } from "../../packages/core/src/state/index";
import {
  baseRequest,
  createMergeHarness,
  MERGE_CLOCK_ISO,
  MERGE_HEAD,
  MERGE_LANDING_SHA,
  MERGE_REF,
  type MergeHarness,
  transactionRecord,
  verificationRecord,
} from "../fixtures/merge/harness";

/** A distinct change ref standing in for the concurrent foreign lane. */
const FOREIGN_REF = "GH-494";
const FOREIGN_HEAD = "f".repeat(40);
const FOREIGN_CLOCK_ISO = "2026-11-06T12:05:00Z";
/** The delivery request identity the converged replay must carry forward. */
const MERGED_REQUEST_IDENTITY = "991";

const asRecord = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;

/**
 * A store whose first `readRecords()` (the ledger pre-read) interleaves a
 * foreign lane's append through the same shipped append before returning the
 * pre-read snapshot. The outer append therefore races a real second append that
 * landed between the pre-read and the fence, exactly as another lane would.
 */
const createInterleavingLedger = (
  base: StateStorePort,
  foreign: MergeGateVerificationRecord,
): StateStorePort => {
  let interleaved = false;
  return {
    ...base,
    readRecords: (prefix?: string) => {
      const snapshot = base.readRecords(prefix);
      if (!interleaved) {
        interleaved = true;
        const foreignAppend = appendMergeGateVerification(base, {
          record: foreign,
          fenceToken: "acceptance-foreign-lane",
        });
        if (!foreignAppend.ok) {
          throw new Error(`foreign lane append refused: ${foreignAppend.error.code}`);
        }
      }
      return snapshot;
    },
  };
};

/**
 * A store whose own append is silently lost, so the record genuinely never
 * lands even though the append reports an outcome. This isolates the
 * absent-own-record refusal from any concurrent append.
 */
const createWithholdingLedger = (base: StateStorePort): StateStorePort => ({
  ...base,
  append: () => ({
    ok: true,
    value: { sequence: 9_999, checksum: "0".repeat(64), path: "acceptance-absent-record" },
  }),
});

/** Compose the production transaction over the harness's recording ports. */
const transactionOf = async (harness: MergeHarness) => {
  const configRead = harness.runtime.readConfig(harness.ref);
  if (!configRead.ok) throw new Error(`fixture config failed: ${configRead.code}`);
  return runMergeTransaction({
    changeRef: harness.ref,
    dryRun: false,
    waiverDeclarations: [],
    config: configRead.config,
    ports: harness.runtime.createPorts(harness.ref),
  });
};

const mergedRequest = () =>
  baseRequest({
    identity: { systemName: "github", entityId: MERGED_REQUEST_IDENTITY },
    reviewState: "merged",
    headSha: MERGE_LANDING_SHA,
  });

/** The recorded indeterminate landing the provider later merged. */
const landingUnverifiedRecord = () =>
  transactionRecord({
    result: "landing-unverified",
    replayed: false,
    landing: { shaOnBase: "unknown", requestState: "unknown" },
  });

/** Every raw transaction payload in the ledger, oldest first. */
const rawTransactionPayloads = (harness: MergeHarness): Record<string, unknown>[] => {
  const read = harness.store.readRecords("merge.transaction:");
  if (!read.ok) throw new Error(`ledger read failed: ${read.error.code}`);
  const payloads: Record<string, unknown>[] = [];
  for (const record of read.value.records) {
    const payload = asRecord(record.payload);
    if (payload !== undefined) payloads.push(payload);
  }
  return payloads;
};

describe("AC-10 a concurrent merge-ledger append lands without state.store.torn", () => {
  test("a foreign lane append between the pre-read and the fence leaves the own record landed and not torn", () => {
    const harness = createMergeHarness();
    try {
      const own = verificationRecord({
        changeRef: MERGE_REF,
        headSha: MERGE_HEAD,
        verifiedAt: MERGE_CLOCK_ISO,
      });
      const foreign = verificationRecord({
        changeRef: FOREIGN_REF,
        headSha: FOREIGN_HEAD,
        verifiedAt: FOREIGN_CLOCK_ISO,
      });

      const result = appendMergeGateVerification(createInterleavingLedger(harness.store, foreign), {
        record: own,
        fenceToken: "acceptance-own-lane",
      });

      // The own append is accepted on its own landed record (its sequence plus
      // payload), never by the global record count the foreign append advanced.
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error(`own append refused: ${result.error.code}`);
      expect(result.value.appended).toBe(true);
      expect(Number.isInteger(result.value.sequence)).toBe(true);

      // Both lanes' records are in the one shared ledger.
      const read = harness.store.readRecords("merge.gate-verification:");
      if (!read.ok) throw new Error(`ledger read failed: ${read.error.code}`);
      const changeRefs = read.value.records
        .map((record) => asRecord(record.payload)?.changeRef)
        .filter((changeRef): changeRef is string => typeof changeRef === "string");
      expect(changeRefs).toContain(MERGE_REF);
      expect(changeRefs).toContain(FOREIGN_REF);
    } finally {
      harness.cleanup();
    }
  });

  test("a genuinely absent own record still refuses state.store.torn", () => {
    const harness = createMergeHarness();
    try {
      const own = verificationRecord({
        changeRef: MERGE_REF,
        headSha: MERGE_HEAD,
        verifiedAt: MERGE_CLOCK_ISO,
      });

      const result = appendMergeGateVerification(createWithholdingLedger(harness.store), {
        record: own,
        fenceToken: "acceptance-absent-lane",
      });

      expect(result.ok).toBe(false);
      if (result.ok) throw new Error("a withheld own append was accepted");
      expect(result.error.code).toBe("state.store.torn");
    } finally {
      harness.cleanup();
    }
  });
});

describe("AC-10 the converged replay appends exactly one merged record", () => {
  test("a recorded landing-unverified request the provider now asserts merged appends one merged replayed record carrying the identity", async () => {
    const harness = createMergeHarness();
    try {
      harness.seedTransaction(landingUnverifiedRecord());
      harness.setRequest(mergedRequest());

      const outcome = await transactionOf(harness);
      expect(outcome.kind).toBe("merged");
      if (outcome.kind !== "merged") throw new Error(`expected merged, got ${outcome.kind}`);
      expect(outcome.report.result).toBe("merged");
      // No second landing: the provider already holds the request merged.
      expect(harness.counts.landing).toBe(0);

      // Exactly one merged+replayed record is appended (the seeded
      // landing-unverified record stays as history), carrying the delivery
      // request identity the replay resolved.
      const mergedReplays = rawTransactionPayloads(harness).filter(
        (payload) => payload.result === "merged" && payload.replayed === true,
      );
      expect(mergedReplays).toHaveLength(1);
      expect(mergedReplays[0]?.deliveryRequest).toBe(MERGED_REQUEST_IDENTITY);
    } finally {
      harness.cleanup();
    }
  });

  test("a recorded merged transaction replays with no second record", async () => {
    const harness = createMergeHarness();
    try {
      harness.seedTransaction(transactionRecord());
      harness.setRequest(mergedRequest());

      const outcome = await transactionOf(harness);
      expect(outcome.kind).toBe("merged");
      if (outcome.kind !== "merged") throw new Error(`expected merged, got ${outcome.kind}`);
      expect(outcome.report.result).toBe("merged");
      expect(harness.counts.landing).toBe(0);
      // The delivered no-duplicate idempotence holds: exactly the one seeded
      // merged transaction and no appended second record.
      expect(harness.transactions()).toHaveLength(1);
      expect(rawTransactionPayloads(harness)).toHaveLength(1);
    } finally {
      harness.cleanup();
    }
  });
});
