/**
 * TC-NORMALIZE-007, TC-REFUSE-001..006 — the pre-landing landing-subject
 * refusal (GH-445 F-5, DM-3, DEC-8).
 *
 * Every arm proves exit 1, one closed reason, zero landing calls, no
 * transaction record, and the path-scoped waiver fact in the harness and in the
 * production composition. The reason is read from the rendered
 * `error.summary` `subject-reason=` line; no envelope key is added.
 */
import { describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createMergeCommandDefinition } from "../../packages/cli/src/commands/merge";
import { MERGE_LANDING_SUBJECT_REFUSAL_REASONS } from "../../packages/core/src/contracts/index";
import { assertLandingSubjectReason } from "../../packages/core/src/domain/merge-landing-subject";
import {
  baseRequest,
  baseWorkItem,
  createMergeHarness,
  MERGE_CLOCK_MS,
  MERGE_REF,
  type MergeHarness,
  verificationRecord,
} from "../fixtures/merge/harness";
import { CORPUS_PREFIX, LANDING_SUBJECT_UNUSABLE } from "../fixtures/merge/landing-subject-corpus";
import {
  createMergeProductionHarness,
  MERGE_PROD_BRANCH,
  MERGE_PROD_REF,
  type MergeProviderReply,
} from "../fixtures/merge/production-composition";

const MINUTE = 60_000;
const isoAt = (offsetMs: number): string => new Date(MERGE_CLOCK_MS + offsetMs).toISOString();

/** The unfittable description: one unbroken word, no word boundary. */
const UNFITTABLE_TITLE = `${CORPUS_PREFIX}${"x".repeat(120)}`;
/** The prefix alone is exactly 100 code units. */
const PREFIX_100_TITLE = `feat(${"s".repeat(92)}): x`;
/** The prefix alone is 104 code units. */
const PREFIX_104_TITLE = `feat(${"s".repeat(96)}): x`;
/** A single trailing full stop is not repairable by the normalization. */
const FULL_STOP_TITLE = "feat(GH-1): ends with a full stop.";

const errorOf = (run: { envelope?: Record<string, unknown> }) =>
  run.envelope?.error as Record<string, unknown> | undefined;

const reasonOf = (run: { envelope?: Record<string, unknown> }): string | undefined => {
  const summary = String(errorOf(run)?.summary ?? "");
  const match = /^subject-reason=([a-z-]+)$/mu.exec(summary);
  return match?.[1];
};

const gatedWorkItem = () =>
  baseWorkItem({ labels: ["change", "hand-back"], updatedAt: isoAt(-3 * MINUTE) });

const gatedRecord = () =>
  verificationRecord({
    verifiedAt: isoAt(-2 * MINUTE),
    trackerPosture: { labels: ["change", "hand-back"], ownerLabels: ["hand-back"] },
    gates: [
      ...verificationRecord().gates.filter((gate) => gate.id !== "owner-gate"),
      {
        id: "owner-gate",
        verdict: "fail",
        reason: "owner-gate-present",
        citation: {
          sources: [],
          identity: { changeRef: MERGE_REF },
          counts: [],
          names: [{ kind: "owner-labels", values: ["hand-back"], omitted: 0 }],
          reasons: ["owner-gate-present"],
        },
      },
    ],
  });

const refusalHarness = (title: string, options: Parameters<typeof createMergeHarness>[0] = {}) =>
  createMergeHarness({ ...options, request: baseRequest({ title }) });

const assertRefusal = (
  harness: MergeHarness,
  run: { exitCode: number; envelope?: Record<string, unknown>; stderr: string },
  reason: string,
): void => {
  expect(run.exitCode, run.stderr).toBe(1);
  const error = errorOf(run);
  expect(error?.code).toBe(LANDING_SUBJECT_UNUSABLE);
  expect(reasonOf(run)).toBe(reason);
  expect(MERGE_LANDING_SUBJECT_REFUSAL_REASONS).toContain(reason);
  expect(harness.counts.landing).toBe(0);
  expect(harness.landings).toEqual([]);
  expect(harness.transactions()).toEqual([]);
  expect(JSON.stringify(run.envelope)).not.toContain("x".repeat(20));
};

describe("TC-NORMALIZE-007 a description ending in a single full stop refuses residual-non-conforming", () => {
  test("exit 1, one reason, zero landings, no records", async () => {
    const harness = refusalHarness(FULL_STOP_TITLE);
    try {
      harness.seedVerification(verificationRecord({ verifiedAt: isoAt(-2 * MINUTE) }));
      const run = await harness.run();
      assertRefusal(harness, run, "residual-non-conforming");
      const summary = String(errorOf(run)?.summary ?? "");
      expect(summary).toContain("remediation=");
      expect(summary).not.toContain("full stop.");
    } finally {
      harness.cleanup();
    }
  }, 30_000);
});

describe("TC-REFUSE-001 description-unfittable", () => {
  test("an unbroken description refuses before the landing call", async () => {
    const harness = refusalHarness(UNFITTABLE_TITLE);
    try {
      harness.seedVerification(verificationRecord({ verifiedAt: isoAt(-2 * MINUTE) }));
      const run = await harness.run();
      assertRefusal(harness, run, "description-unfittable");
      expect(harness.waivers()).toEqual([]);
    } finally {
      harness.cleanup();
    }
  }, 30_000);
});

describe("TC-REFUSE-002 prefix-over-budget", () => {
  test("a 100-code-unit prefix and a 104-code-unit prefix both refuse", async () => {
    for (const title of [PREFIX_100_TITLE, PREFIX_104_TITLE]) {
      const harness = refusalHarness(title);
      try {
        harness.seedVerification(verificationRecord({ verifiedAt: isoAt(-2 * MINUTE) }));
        const run = await harness.run();
        assertRefusal(harness, run, "prefix-over-budget");
        // The scope is never truncated in a refusal's favour.
        expect(JSON.stringify(run.envelope)).not.toContain("s".repeat(92));
      } finally {
        harness.cleanup();
      }
    }
  }, 30_000);
});

describe("TC-REFUSE-003 one identity, three closed reasons, exit 1 for each", () => {
  test("the constant and the observed reasons are exactly the three declared tokens", async () => {
    expect(MERGE_LANDING_SUBJECT_REFUSAL_REASONS).toEqual([
      "prefix-over-budget",
      "description-unfittable",
      "residual-non-conforming",
    ]);
    expect(MERGE_LANDING_SUBJECT_REFUSAL_REASONS).toHaveLength(3);
    const observed: string[] = [];
    for (const [title, reason] of [
      [UNFITTABLE_TITLE, "description-unfittable"],
      [PREFIX_100_TITLE, "prefix-over-budget"],
      [FULL_STOP_TITLE, "residual-non-conforming"],
    ] as const) {
      const harness = refusalHarness(title);
      try {
        harness.seedVerification(verificationRecord({ verifiedAt: isoAt(-2 * MINUTE) }));
        const run = await harness.run();
        assertRefusal(harness, run, reason);
        observed.push(reasonOf(run) ?? "");
      } finally {
        harness.cleanup();
      }
    }
    expect(new Set(observed).size).toBe(3);
    expect([...observed].sort()).toEqual([...MERGE_LANDING_SUBJECT_REFUSAL_REASONS].sort());
  }, 30_000);

  test("the render-time validator accepts each declared token and rejects any other", () => {
    for (const token of MERGE_LANDING_SUBJECT_REFUSAL_REASONS) {
      expect(assertLandingSubjectReason(token)).toBe(token);
    }
    expect(assertLandingSubjectReason(undefined)).toBeUndefined();
    expect(() => assertLandingSubjectReason("some-other-reason")).toThrow(
      "outside the closed vocabulary",
    );
  }, 30_000);

  test("the envelope key set equals a delivered refusal's key set", async () => {
    const refused = await (async () => {
      const harness = refusalHarness(UNFITTABLE_TITLE);
      try {
        harness.seedVerification(verificationRecord({ verifiedAt: isoAt(-2 * MINUTE) }));
        return await harness.run();
      } finally {
        harness.cleanup();
      }
    })();
    const conflicting = createMergeHarness({
      request: baseRequest({ mergeableState: "conflicting" }),
    });
    const delivered = await (async () => {
      try {
        conflicting.seedVerification(verificationRecord({ verifiedAt: isoAt(-2 * MINUTE) }));
        return await conflicting.run();
      } finally {
        conflicting.cleanup();
      }
    })();
    expect(delivered.exitCode).toBe(1);
    expect(Object.keys(errorOf(refused) ?? {}).sort()).toEqual(
      Object.keys(errorOf(delivered) ?? {}).sort(),
    );
    expect(Object.keys(errorOf(refused) ?? {})).not.toContain("evidence");
  }, 30_000);
});

describe("TC-REFUSE-004 the production composition refuses with zero provider landing calls", () => {
  const providerMergeSha = "4444444444444444444444444444444444444444";

  const pullOf = (headSha: string, title: string): Record<string, unknown> => ({
    number: 301,
    state: "open",
    title,
    head: { ref: MERGE_PROD_BRANCH, sha: headSha },
    base: { ref: "main-tools" },
    commits: 1,
    changed_files: 1,
    mergeable: true,
    mergeable_state: "clean",
  });

  const replyWithTitle =
    (headSha: string, title: string) =>
    (url: string): MergeProviderReply => {
      if (url.endsWith("/merge"))
        return { status: 200, body: { merged: true, sha: providerMergeSha } };
      if (/\/pulls\/\d+$/u.test(url)) return { status: 200, body: pullOf(headSha, title) };
      if (url.includes("/pulls?")) return { status: 200, body: [pullOf(headSha, title)] };
      if (url.includes("/issues/")) {
        return {
          status: 200,
          body: {
            number: 293,
            title: "Engine-first operations",
            state: "open",
            labels: [],
            updated_at: "2026-11-18T09:59:00Z",
          },
        };
      }
      if (url.includes("/check-runs")) {
        return {
          status: 200,
          body: {
            check_runs: [
              { id: 7001, name: "CI / test", status: "completed", conclusion: "success" },
              { id: 7002, name: "CI / lint", status: "completed", conclusion: "success" },
            ],
          },
        };
      }
      if (url.includes("/graphql")) return { status: 200, body: { data: {} } };
      return { status: 404, body: {} };
    };

  const plantCiWorkflow = (checkout: string): void => {
    mkdirSync(join(checkout, ".github", "workflows"), { recursive: true });
    writeFileSync(
      join(checkout, ".github", "workflows", "ci.yml"),
      "jobs:\n  'CI / test':\n    steps: [echo]\n  'CI / lint':\n    steps: [echo]\n",
    );
  };

  test("zero PUT .../merge requests and the delivered refusal shape at exit 1", async () => {
    for (const [title, reason] of [
      [UNFITTABLE_TITLE, "description-unfittable"],
      [PREFIX_100_TITLE, "prefix-over-budget"],
    ] as const) {
      const harness = createMergeProductionHarness({ label: `gh445-refusal-${reason}` });
      plantCiWorkflow(harness.checkout);
      try {
        harness.setReply(replyWithTitle(harness.headSha, title));
        const dry = await harness.run(["merge", MERGE_PROD_REF, "--dry-run", "--json"]);
        expect(dry.exitCode, dry.stderr).toBe(0);
        const run = await harness.run(["merge", MERGE_PROD_REF, "--json"]);
        expect(run.exitCode, run.stderr).toBe(1);
        expect(errorOf(run)?.code).toBe(LANDING_SUBJECT_UNUSABLE);
        expect(reasonOf(run)).toBe(reason);
        const mergeCalls = harness.transportRequests.filter(
          (request) => request.method === "PUT" && request.url.endsWith("/merge"),
        );
        expect(mergeCalls, title).toEqual([]);
        const updateCalls = harness.transportRequests.filter(
          (request) => request.method === "PATCH" || request.method === "POST",
        );
        expect(updateCalls.filter((request) => /\/(pulls|issues)\//u.test(request.url))).toEqual(
          [],
        );
      } finally {
        harness.dispose();
      }
    }
  }, 30_000);
});

describe("TC-REFUSE-005 the subject refusal follows the delivered pre-landing refusals", () => {
  test("a declared landing gap keeps its precedence", async () => {
    const harness = createMergeHarness({
      request: baseRequest({ title: UNFITTABLE_TITLE }),
      landingGap: "adapter-not-implemented",
    });
    try {
      harness.seedVerification(verificationRecord({ verifiedAt: isoAt(-2 * MINUTE) }));
      const run = await harness.run();
      expect(run.exitCode).toBe(1);
      expect(errorOf(run)?.code).toBe("merge.transaction-aborted");
      expect(harness.counts.landing).toBe(0);
    } finally {
      harness.cleanup();
    }
  }, 30_000);

  test("a conflicting request keeps the sync refusal", async () => {
    const harness = createMergeHarness({
      request: baseRequest({ title: UNFITTABLE_TITLE, mergeableState: "conflicting" }),
    });
    try {
      harness.seedVerification(verificationRecord({ verifiedAt: isoAt(-2 * MINUTE) }));
      const run = await harness.run();
      expect(run.exitCode).toBe(1);
      expect(errorOf(run)?.code).toBe("merge.sync-required");
      expect(harness.counts.landing).toBe(0);
    } finally {
      harness.cleanup();
    }
  }, 30_000);

  test("the subject refusal is never merge.transaction-aborted", async () => {
    const harness = refusalHarness(UNFITTABLE_TITLE);
    try {
      harness.seedVerification(verificationRecord({ verifiedAt: isoAt(-2 * MINUTE) }));
      const run = await harness.run();
      expect(errorOf(run)?.code).toBe(LANDING_SUBJECT_UNUSABLE);
      expect(errorOf(run)?.code).not.toBe("merge.transaction-aborted");
    } finally {
      harness.cleanup();
    }
  }, 30_000);
});

describe("TC-REFUSE-006 a waived run appends exactly the declared waiver and nothing more", () => {
  test("the declared waiver exists, the transaction collection does not grow, and nothing lands", async () => {
    const harness = createMergeHarness({
      workItem: gatedWorkItem(),
      ownerPrincipal: "owner-principal",
      request: baseRequest({ title: UNFITTABLE_TITLE }),
    });
    try {
      harness.seedVerification(gatedRecord());
      const seededWaivers = harness.waivers().length;
      const seededTransactions = harness.transactions().length;
      const run = await harness.run([
        harness.ref,
        "--waive",
        "owner-gate",
        "--waived-by",
        "owner-principal",
      ]);
      expect(run.exitCode, run.stderr).toBe(1);
      expect(errorOf(run)?.code).toBe(LANDING_SUBJECT_UNUSABLE);
      expect(reasonOf(run)).toBe("description-unfittable");
      expect(harness.counts.landing).toBe(0);
      const waivers = harness.waivers();
      expect(waivers).toHaveLength(seededWaivers + 1);
      const waiver = waivers.at(-1);
      expect(waiver?.gateId).toBe("owner-gate");
      expect(waiver?.authorizer).toBe("owner-principal");
      expect(waiver?.changeRef).toBe(MERGE_REF);
      expect(harness.transactions()).toHaveLength(seededTransactions);
    } finally {
      harness.cleanup();
    }
  }, 30_000);
});

describe("TC-REFUSE-001 the command surface still declares no landing-subject input", () => {
  test("the flag set is exactly the delivered four", () => {
    const harness = createMergeHarness();
    try {
      const definition = createMergeCommandDefinition(harness.runtime);
      const declared = [
        ...new Set([...definition.flags, ...(definition.requiresValue ?? [])]),
      ].sort();
      expect(declared).toEqual([
        "--dry-run",
        "--reland",
        "--waive",
        "--waive-fix-ticket",
        "--waive-reason",
        "--waived-by",
      ]);
    } finally {
      harness.cleanup();
    }
  }, 30_000);
});
