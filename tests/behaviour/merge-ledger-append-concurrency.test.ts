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
import {
  appendMergeGateVerification,
  readMergeTransactions,
  readMergeWaivers,
} from "../../packages/core/src/state/index";
import {
  createMergeHarness,
  MERGE_CLOCK_ISO,
  MERGE_HEAD,
  MERGE_REF,
  verificationRecord,
} from "../fixtures/merge/harness";
import {
  createMergeProductionHarness,
  MERGE_PROD_REF,
  type MergeProductionHarness,
  type MergeProviderReply,
} from "../fixtures/merge/production-composition";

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

const seedCiFailureVerification = (harness: MergeProductionHarness): void => {
  const base = verificationRecord();
  const record = {
    ...base,
    changeRef: MERGE_PROD_REF,
    headSha: harness.headSha,
    verifiedAt: "2026-11-18T09:59:00.000Z",
    gates: base.gates.map((gate) =>
      gate.id === "ci-green"
        ? {
            ...gate,
            verdict: "fail" as const,
            reason: "ci-failed",
            citation: {
              ...gate.citation,
              identity: { changeRef: MERGE_PROD_REF, headSha: harness.headSha },
              names: [{ kind: "failed-jobs" as const, values: ["CI / test"], omitted: 0 }],
              reasons: ["ci-failed" as const],
            },
          }
        : gate,
    ),
  };
  const appended = appendMergeGateVerification(harness.store, {
    record: record as never,
    fenceToken: "concurrency-ci-waiver-seed",
  });
  if (!appended.ok) throw new Error(`ci failure seed refused: ${appended.error.code}`);
};

describe("GH-568 TC-14 concurrent authorized CI waiver runs serialize listing, record and landing", () => {
  test("two concurrent runs for one failing check and fix ticket yield one listing comment, one waiver record and one landing", async () => {
    const harness = createMergeProductionHarness({
      label: "gh568-tc14-ci-waiver",
    });
    try {
      seedCiFailureVerification(harness);
      harness.setReply((url): MergeProviderReply => {
        if (url.includes("/issues/900/comments")) {
          return { status: 201, body: { id: 501, body: "listing" } };
        }
        if (url.includes("/actions/runs")) {
          return { status: 200, body: { total_count: 0, workflow_runs: [] } };
        }
        if (url.includes("/check-runs")) {
          return {
            status: 200,
            body: {
              check_runs: [
                { id: 7101, name: "CI / test", status: "completed", conclusion: "failure" },
                { id: 7102, name: "CI / lint", status: "completed", conclusion: "success" },
              ],
            },
          };
        }
        return harness.defaultReply(url);
      });
      harness.setClock(() => "2026-11-18T10:00:00.000Z");
      const args = [
        "merge",
        MERGE_PROD_REF,
        "--waive",
        "ci-green",
        "--waived-by",
        "reviewer-principal",
        "--waive-reason",
        "systemic CI failure",
        "--waive-fix-ticket",
        "GH-900",
        "--json",
      ];
      const [first, second] = await Promise.all([harness.run(args), harness.run(args)]);
      expect(first.exitCode).toBeDefined();
      expect(second.exitCode).toBeDefined();

      const comments = harness.transportRequests.filter((request) =>
        request.url.includes("/issues/900/comments"),
      );
      expect(comments).toHaveLength(1);
      expect(comments[0]?.method).toBe("POST");
      expect(String(comments[0]?.body ?? "")).toContain(MERGE_PROD_REF);
      expect(String(comments[0]?.body ?? "")).toContain("GH-900");

      const landings = harness.transportRequests.filter(
        (request) =>
          request.url.endsWith("/merge") && String(request.method).toUpperCase() === "PUT",
      );
      expect(landings).toHaveLength(1);

      const waivers = readMergeWaivers(harness.store, MERGE_PROD_REF);
      expect(waivers.ok).toBe(true);
      if (!waivers.ok) return;
      expect(waivers.records).toHaveLength(1);
      expect(waivers.records[0]).toMatchObject({
        gateId: "ci-green",
        gateClass: "ci-failure",
        authorizer: "reviewer-principal",
        failureClass: "systemic",
        fixTicket: "GH-900",
      });
      const transactions = readMergeTransactions(harness.store, MERGE_PROD_REF);
      expect(transactions.ok).toBe(true);
      if (!transactions.ok) return;
      expect(transactions.records).toHaveLength(1);
      expect(transactions.records[0]?.result).toBe("merged");

      const rawWaivers = harness.store.readRecords("merge.waiver:");
      expect(rawWaivers.ok).toBe(true);
      if (rawWaivers.ok) expect(rawWaivers.value.records).toHaveLength(1);
      const rawTransactions = harness.store.readRecords("merge.transaction:");
      expect(rawTransactions.ok).toBe(true);
      if (rawTransactions.ok) expect(rawTransactions.value.records).toHaveLength(1);
    } finally {
      harness.dispose();
    }
  });
});
