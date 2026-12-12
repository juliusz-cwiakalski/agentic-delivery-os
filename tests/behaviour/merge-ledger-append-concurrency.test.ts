/**
 * GH-493 TC-09 — the merge ledger verifies its own landed record by sequence and
 * payload identity, never by a global record count, so a concurrent foreign lane
 * append cannot report a correct own append as `state.store.torn`; a genuinely
 * absent own record still refuses.
 */
import { describe, expect, test } from "bun:test";
import type {
  MergeGateVerificationRecord,
  StateStorePort,
} from "../../packages/core/src/contracts/index";
import { appendMergeGateVerification } from "../../packages/core/src/state/index";
import {
  createMergeHarness,
  MERGE_CLOCK_ISO,
  MERGE_HEAD,
  MERGE_REF,
  verificationRecord,
} from "../fixtures/merge/harness";

const FOREIGN_REF = "GH-494";
const FOREIGN_HEAD = "f".repeat(40);

const interleavingStore = (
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
        const appended = appendMergeGateVerification(base, {
          record: foreign,
          fenceToken: "concurrency-foreign-lane",
        });
        if (!appended.ok) throw new Error(`foreign append refused: ${appended.error.code}`);
      }
      return snapshot;
    },
  };
};

const withholdingStore = (base: StateStorePort): StateStorePort => ({
  ...base,
  append: () => ({
    ok: true,
    value: { sequence: 9_999, checksum: "0".repeat(64), path: "concurrency-absent-record" },
  }),
});

describe("TC-09 a concurrent foreign append is accepted, an absent own record still refuses", () => {
  test("a foreign append between the pre-read and the fence does not report the own append as torn", () => {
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
        verifiedAt: "2026-11-06T12:05:00Z",
      });
      const result = appendMergeGateVerification(interleavingStore(harness.store, foreign), {
        record: own,
        fenceToken: "concurrency-own-lane",
      });
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error(`own append refused: ${result.error.code}`);
      expect(result.value.appended).toBe(true);
      expect(Number.isInteger(result.value.sequence)).toBe(true);

      const read = harness.store.readRecords("merge.gate-verification:");
      if (!read.ok) throw new Error(`ledger read failed: ${read.error.code}`);
      const refs = read.value.records
        .map((record) => {
          const payload = record.payload;
          return typeof payload === "object" && payload !== null && !Array.isArray(payload)
            ? (payload as Record<string, unknown>).changeRef
            : undefined;
        })
        .filter((ref): ref is string => typeof ref === "string");
      expect(refs).toContain(MERGE_REF);
      expect(refs).toContain(FOREIGN_REF);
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
      const result = appendMergeGateVerification(withholdingStore(harness.store), {
        record: own,
        fenceToken: "concurrency-absent-lane",
      });
      expect(result.ok).toBe(false);
      if (result.ok) throw new Error("a withheld own append was accepted");
      expect(result.error.code).toBe("state.store.torn");
    } finally {
      harness.cleanup();
    }
  });
});
