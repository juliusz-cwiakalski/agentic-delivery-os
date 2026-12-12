/**
 * GH-493 TC-03/TC-04 — the definite-versus-indeterminate landing split and the
 * re-mergeable definite refusal.
 *
 * A definite 4xx landing refusal appends no transaction and is classified by the
 * one bounded post-refusal re-read, so a synced branch with a fresh verification
 * lands on the next run. An indeterminate landing (the provider did not assert
 * merged truth) appends exactly one `landing-unverified` transaction carrying the
 * delivery request identity and stays terminal without `--reland`.
 */
import { describe, expect, test } from "bun:test";
import {
  baseCheckRuns,
  baseRequest,
  createMergeHarness,
  MERGE_CLOCK_MS,
  transactionRecord,
  verificationRecord,
} from "../fixtures/merge/harness";

const MINUTE = 60_000;
const isoAt = (offsetMs: number): string => new Date(MERGE_CLOCK_MS + offsetMs).toISOString();

const SECOND_HEAD = "a1a2a3a4a5a6a7a8a9b0b1b2b3b4b5b6b7b8b9c0";
const SECOND_LANDING_SHA = "c1c2c3d4e5f60718293a4b5c6d7e8f9012345678";

const errorOf = (run: { envelope?: Record<string, unknown> }) =>
  run.envelope?.error as Record<string, unknown> | undefined;
const dataOf = (run: { envelope?: Record<string, unknown> }) =>
  run.envelope?.data as Record<string, unknown> | undefined;

describe("TC-03 a definite 4xx refusal appends no transaction and the synced branch re-merges", () => {
  test("the refused run appends nothing and the post-sync run lands once at the new verified head", async () => {
    let landedOutcome:
      | { readonly ok: false; readonly code: string; readonly httpStatus: number }
      | { readonly ok: true; readonly requestState: string; readonly mergeCommitSha: string } = {
      ok: false,
      code: "provider.payload.invalid",
      httpStatus: 409,
    };
    const harness = createMergeHarness({ landing: () => landedOutcome });
    try {
      harness.seedVerification(verificationRecord({ verifiedAt: isoAt(-2 * MINUTE) }));

      const behind = await harness.run();
      expect(behind.exitCode).toBe(1);
      expect(errorOf(behind)?.code).toBe("merge.sync-required");
      expect(String(errorOf(behind)?.summary)).toContain("evidence=behind-unconfirmed");
      expect(harness.transactions()).toHaveLength(0);
      expect(harness.counts.landing).toBe(1);

      // The branch is synced and a fresh verify gates passes on the new head.
      harness.setRequest(
        baseRequest({
          headSha: SECOND_HEAD,
          sourceHeadSha: SECOND_HEAD,
          mergeableState: "mergeable",
        }),
      );
      harness.setCheckRuns({ ...baseCheckRuns(), sha: SECOND_HEAD });
      harness.seedVerification(
        verificationRecord({ headSha: SECOND_HEAD, verifiedAt: isoAt(0) }),
      );
      landedOutcome = {
        ok: true,
        requestState: "merged",
        mergeCommitSha: SECOND_LANDING_SHA,
      };

      const converged = await harness.run();
      expect(converged.exitCode).toBe(0);
      expect(dataOf(converged)?.result).toBe("merged");
      expect(dataOf(converged)?.squashSha).toBe(SECOND_LANDING_SHA);
      expect(harness.counts.landing).toBe(2);
      expect(harness.landings[1]?.expectedHeadSha).toBe(SECOND_HEAD);
      const transactions = harness.transactions();
      expect(transactions).toHaveLength(1);
      expect(transactions[0]?.result).toBe("merged");
      expect(transactions[0]?.deliveryRequest).toBe("99");
    } finally {
      harness.cleanup();
    }
  });
});

describe("TC-04 an indeterminate landing records one landing-unverified transaction and stays terminal", () => {
  test("the record carries the delivery request identity and a re-run without --reland lands nothing", async () => {
    const harness = createMergeHarness({
      landing: { ok: true, requestState: "unknown" },
    });
    try {
      harness.seedVerification(verificationRecord({ verifiedAt: isoAt(-2 * MINUTE) }));

      const unverified = await harness.run();
      expect(unverified.exitCode).toBe(2);
      expect(errorOf(unverified)?.code).toBe("merge.landing-unverified");
      expect(errorOf(unverified)?.consequence).toBe("unknown");
      expect(harness.counts.landing).toBe(1);
      const transactions = harness.transactions();
      expect(transactions).toHaveLength(1);
      expect(transactions[0]?.result).toBe("landing-unverified");
      expect(transactions[0]?.deliveryRequest).toBe("99");

      // Without --reland the recorded unverified landing is terminal: no second
      // landing call and no second record.
      const terminal = await harness.run();
      expect(terminal.exitCode).toBe(2);
      expect(errorOf(terminal)?.code).toBe("merge.landing-unverified");
      expect(harness.counts.landing).toBe(1);
      expect(harness.transactions()).toHaveLength(1);
    } finally {
      harness.cleanup();
    }
  });
});

describe("TC-05 merge --reland re-lands a recorded unverified landing exactly once", () => {
  test("a recorded landing-unverified plus a fresh verification lands once at the verified head", async () => {
    const relandSha = "d1d2d3d4e5f60718293a4b5c6d7e8f9012345678";
    const harness = createMergeHarness({
      landing: { ok: true, requestState: "merged", mergeCommitSha: relandSha },
    });
    try {
      harness.seedTransaction(
        transactionRecord({
          result: "landing-unverified",
          replayed: false,
          landing: { shaOnBase: "unknown", requestState: "unknown" },
          deliveryRequest: "99",
        }),
      );
      harness.seedVerification(verificationRecord({ verifiedAt: isoAt(-2 * MINUTE) }));

      const result = await harness.run([harness.ref, "--reland"]);
      expect(result.exitCode).toBe(0);
      expect(dataOf(result)?.result).toBe("merged");
      expect(harness.counts.landing).toBe(1);
      const transactions = harness.transactions();
      // The seeded unverified record stays as history; exactly one merged
      // transaction is appended.
      expect(transactions).toHaveLength(2);
      expect(transactions[1]?.result).toBe("merged");
      expect(transactions[1]?.replayed).toBe(false);
      expect(transactions[1]?.deliveryRequest).toBe("99");
    } finally {
      harness.cleanup();
    }
  });

  test("--reland with no recorded landing-unverified refuses merge.transaction-aborted and lands nothing", async () => {
    const harness = createMergeHarness();
    try {
      harness.seedVerification(verificationRecord({ verifiedAt: isoAt(-2 * MINUTE) }));
      const result = await harness.run([harness.ref, "--reland"]);
      expect(result.exitCode).toBe(1);
      expect(errorOf(result)?.code).toBe("merge.transaction-aborted");
      expect(String(errorOf(result)?.summary)).toContain("evidence=no-landing-unverified");
      expect(harness.counts.landing).toBe(0);
      expect(harness.transactions()).toHaveLength(0);
    } finally {
      harness.cleanup();
    }
  });
});
