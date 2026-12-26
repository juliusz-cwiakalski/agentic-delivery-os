/**
 * TC-MERGE-018 / TC-MERGE-019 / TC-MERGE-021 — waivers are verified before
 * recording, recorded before landing, durable across a later refusal, and the
 * missing-declaration refusal is its own identity.
 */
import { describe, expect, test } from "bun:test";
import { basename } from "node:path";
import {
  MERGE_WAIVER_SCHEMA,
  OWNER_GATE_SLA_POLICY,
} from "../../packages/core/src/contracts/index";
import { classifyCiFailure } from "../../packages/core/src/domain/merge-held-landing";
import { authorizeMergeWaiver } from "../../packages/core/src/domain/merge-waiver";
import { readMergeWaivers } from "../../packages/core/src/state/index";
import {
  baseCheckRuns,
  baseWorkItem,
  createMergeHarness,
  MERGE_CLOCK_ISO,
  MERGE_CLOCK_MS,
  MERGE_LANDING_SHA,
  verificationRecord,
  waiverRecord,
} from "../fixtures/merge/harness";
import { git } from "../fixtures/projects/temp-repos";
import {
  createVerifyGatesProductionHarness,
  systemicBaseFailureStoreForRehearsal,
  VG_PROD_DEFAULT_CONTRACT_YAML,
  VG_PROD_REF,
} from "../fixtures/verify-gates/production-composition";

const MINUTE = 60_000;
const isoAt = (offsetMs: number): string => new Date(MERGE_CLOCK_MS + offsetMs).toISOString();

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
          identity: { changeRef: "GH-301" },
          counts: [],
          names: [{ kind: "owner-labels", values: ["hand-back"], omitted: 0 }],
          reasons: ["owner-gate-present"],
        },
      },
    ],
  });

const authorizedFlags = ["--waive", "owner-gate", "--waived-by", "owner-principal"];

const failingCiCheckRuns = (): ReturnType<typeof baseCheckRuns> => {
  const page = baseCheckRuns();
  return {
    ...page,
    items: page.items.map((run, index) =>
      index === 0
        ? {
            ...run,
            jobs: [{ jobName: run.pipelineName, jobState: "failed" as const }],
          }
        : run,
    ),
  };
};

const ciWaiverFlags = (
  overrides: Partial<{
    authorizer: string | undefined;
    reason: string | undefined;
    fixTicket: string | undefined;
  }> = {},
): string[] => {
  const authorizer = "authorizer" in overrides ? overrides.authorizer : "reviewer-principal";
  const reason = "reason" in overrides ? overrides.reason : "systemic CI failure";
  const fixTicket = "fixTicket" in overrides ? overrides.fixTicket : "GH-900";
  return [
    "--waive",
    "ci-green",
    ...(authorizer === undefined ? [] : ["--waived-by", authorizer]),
    ...(reason === undefined ? [] : ["--waive-reason", reason]),
    ...(fixTicket === undefined ? [] : ["--waive-fix-ticket", fixTicket]),
  ];
};

/** The gated record whose recorded CI verdict also reports a job not green. */
const gatedRecordWithRedCi = (): ReturnType<typeof verificationRecord> => {
  const base = gatedRecord();
  return {
    ...base,
    gates: base.gates.map((gate) =>
      gate.id === "ci-green"
        ? {
            ...gate,
            verdict: "fail" as const,
            reason: "ci-failed",
            citation: {
              ...gate.citation,
              names: [{ kind: "failed-jobs" as const, values: ["CI / test (18)"], omitted: 0 }],
              reasons: ["ci-failed" as const],
            },
          }
        : gate,
    ),
  };
};

const errorOf = (run: { envelope?: Record<string, unknown> }) =>
  run.envelope?.error as Record<string, unknown> | undefined;

describe("TC-MERGE-018 an authorized waiver is recorded before landing and persists", () => {
  test(
    "the waiver record precedes the provider landing and the gate passes under it",
    async () => {
      const harness = createMergeHarness({
        workItem: gatedWorkItem(),
        ownerPrincipal: "owner-principal",
      });
      try {
        harness.seedVerification(gatedRecord());
        const result = await harness.run([harness.ref, ...authorizedFlags]);
        expect(result.exitCode).toBe(0);
        expect(harness.waivers()).toHaveLength(1);
        const waiver = harness.waivers()[0];
        expect(waiver?.schema).toBe(MERGE_WAIVER_SCHEMA);
        expect(waiver?.gateId).toBe("owner-gate");
        expect(waiver?.gateClass).toBe("owner-review");
        expect(waiver?.changeRef).toBe("GH-301");
        expect(waiver?.authorizer).toBe("owner-principal");
        expect(waiver?.authorizedAt).toBe(MERGE_CLOCK_ISO);
        // Recording precedes the one composed landing call, which is the
        // provider-side operation (GH-349) and not a local squash.
        const waiverIndex = harness.events.indexOf("append-waiver");
        const landingIndex = harness.events.indexOf("provider-land");
        expect(waiverIndex).toBeGreaterThanOrEqual(0);
        expect(landingIndex).toBeGreaterThan(waiverIndex);
        expect(harness.events).not.toContain("git-squash-land");
        const record = harness.transactions()[0];
        expect(record?.waiverRefs).toEqual(["owner-gate"]);
        // The recorded landing identity is the provider's merge commit, and the
        // containment answer is the local read's own answer.
        expect(record?.squashSha).toBe(MERGE_LANDING_SHA);
        expect(record?.landing.requestState).toBe("merged");
        expect(record?.landing.shaOnBase).toBe(true);
        expect(harness.waivers()).toHaveLength(1);
      } finally {
        harness.cleanup();
      }
    },
    { timeout: 30_000 },
  );

  test(
    "a later gate refusal leaves the waiver record durable and lands nothing",
    async () => {
      const harness = createMergeHarness({
        workItem: gatedWorkItem(),
        ownerPrincipal: "owner-principal",
      });
      try {
        // The waiver covers the owner gate; the recorded CI verdict is the
        // remaining, independent refusal, so the later refusal is still reached.
        harness.seedVerification(gatedRecordWithRedCi());
        const result = await harness.run([harness.ref, ...authorizedFlags]);
        expect(result.exitCode).toBe(1);
        expect(harness.waivers()).toHaveLength(1);
        expect(harness.transactions()).toHaveLength(0);
        expect(harness.counts.landing).toBe(0);
        expect(harness.events).not.toContain("git-squash-land");
      } finally {
        harness.cleanup();
      }
    },
    { timeout: 30_000 },
  );

  test(
    "the authorization decision is deterministic per record and policy",
    () => {
      const input = {
        declaration: { gateId: "owner-gate", authorizer: "owner-principal", reason: "  over  " },
        changeRef: "GH-301",
        entry: {
          id: "owner-gate",
          recipe: "owner-gate" as const,
          surface: "battery" as const,
          class: "owner-review" as const,
        },
        policy: {
          comparator: ">=" as const,
          escalationThresholdMs: 1,
          expiryThresholdMs: 2,
          rows: [
            {
              kind: "owner-review" as const,
              class: "owner-review" as const,
              neverMerge: true,
              defaultable: false,
              default: null,
              waiverAuthorization: "owner-authored" as const,
            },
          ],
        },
        ownerPrincipal: "owner-principal",
        authorizedAt: isoAt(0),
      };
      expect(authorizeMergeWaiver(input)).toEqual(authorizeMergeWaiver(input));
    },
    { timeout: 30_000 },
  );
});

describe("TC-MERGE-019 an unauthorized or unresolvable authorizer records no waiver", () => {
  const variants = [
    {
      id: "unauthorized",
      owner: "owner-principal",
      authorizer: "someone-else",
      flags: ["--waive", "owner-gate", "--waived-by", "someone-else"],
    },
    { id: "unresolvable", owner: undefined, authorizer: "owner-principal", flags: authorizedFlags },
    {
      id: "non-waivable",
      owner: "owner-principal",
      authorizer: "owner-principal",
      flags: ["--waive", "ci-green", "--waived-by", "owner-principal"],
    },
  ];

  for (const variant of variants) {
    test(
      `${variant.id}: refused at exit 1 with no waiver and an audited attempt`,
      async () => {
        const harness = createMergeHarness({
          workItem: gatedWorkItem(),
          ...(variant.owner === undefined ? {} : { ownerPrincipal: variant.owner }),
        });
        try {
          harness.seedVerification(gatedRecord());
          const result = await harness.run([harness.ref, ...variant.flags], { json: false });
          expect(result.exitCode).toBe(1);
          expect(result.stderr).toContain("merge.waiver-unauthorized");
          expect(result.stderr).toContain(variant.authorizer);
          expect(harness.waivers()).toHaveLength(0);
          expect(harness.transactions()).toHaveLength(0);
          expect(harness.events).not.toContain("git-squash-land");
          expect(harness.auditRecords).toHaveLength(1);
          expect(harness.auditRecords[0]?.exitCode).toBe(1);
        } finally {
          harness.cleanup();
        }
      },
      { timeout: 30_000 },
    );
  }

  test(
    "the principal is rendered as an identity reference, never a credential",
    async () => {
      const harness = createMergeHarness({
        workItem: gatedWorkItem(),
        ownerPrincipal: "owner-principal",
      });
      try {
        harness.seedVerification(gatedRecord());
        const result = await harness.run(
          [harness.ref, "--waive", "owner-gate", "--waived-by", "someone-else"],
          { json: false },
        );
        expect(result.stderr).toContain("authorizer=someone-else");
        expect(result.stderr).not.toContain("token=");
      } finally {
        harness.cleanup();
      }
    },
    { timeout: 30_000 },
  );

  test(
    "the authorized principal passes through the same declaration grammar",
    async () => {
      const harness = createMergeHarness({
        workItem: gatedWorkItem(),
        ownerPrincipal: "owner-principal",
      });
      try {
        harness.seedVerification(gatedRecord());
        expect((await harness.run([harness.ref, ...authorizedFlags])).exitCode).toBe(0);
      } finally {
        harness.cleanup();
      }
    },
    { timeout: 30_000 },
  );
});

describe("TC-MERGE-021 the missing declaration is its own identity", () => {
  test(
    "an owner-gate failure with no declaration refuses override-without-waiver",
    async () => {
      const harness = createMergeHarness({
        workItem: gatedWorkItem(),
        ownerPrincipal: "owner-principal",
      });
      try {
        harness.seedVerification(gatedRecord());
        const result = await harness.run([harness.ref], { json: false });
        expect(result.exitCode).toBe(1);
        expect(result.stderr).toContain("merge.owner-gate-override-without-waiver");
        expect(result.stderr).toContain("override=");
        expect(result.stderr).not.toContain("merge.waiver-unauthorized");
        expect(harness.waivers()).toHaveLength(0);
        expect(harness.transactions()).toHaveLength(0);
        expect(harness.events).not.toContain("git-squash-land");
      } finally {
        harness.cleanup();
      }
    },
    { timeout: 30_000 },
  );

  test(
    "adding the authorized declaration changes the outcome to a landing",
    async () => {
      const harness = createMergeHarness({
        workItem: gatedWorkItem(),
        ownerPrincipal: "owner-principal",
      });
      try {
        harness.seedVerification(gatedRecord());
        const refused = await harness.run([harness.ref], { json: false });
        expect(refused.stderr).toContain("merge.owner-gate-override-without-waiver");
        const landed = await harness.run([harness.ref, ...authorizedFlags]);
        expect(landed.exitCode).toBe(0);
        expect(harness.waivers()).toHaveLength(1);
      } finally {
        harness.cleanup();
      }
    },
    { timeout: 30_000 },
  );

  test(
    "the two waiver identities are mutually exclusive",
    async () => {
      const missing = createMergeHarness({
        workItem: gatedWorkItem(),
        ownerPrincipal: "owner-principal",
      });
      const unauthorized = createMergeHarness({
        workItem: gatedWorkItem(),
        ownerPrincipal: "owner-principal",
      });
      try {
        missing.seedVerification(gatedRecord());
        unauthorized.seedVerification(gatedRecord());
        const a = await missing.run([missing.ref]);
        const b = await unauthorized.run([
          unauthorized.ref,
          "--waive",
          "owner-gate",
          "--waived-by",
          "someone-else",
        ]);
        expect(errorOf(a)?.code).toBe("merge.owner-gate-override-without-waiver");
        expect(errorOf(b)?.code).toBe("merge.waiver-unauthorized");
      } finally {
        missing.cleanup();
        unauthorized.cleanup();
      }
    },
    { timeout: 30_000 },
  );
});

describe("GH-568 TC-05 ci-green waiver policy, refusals and additive record", () => {
  for (const failureClass of ["systemic", "flaky", "infrastructure"] as const) {
    test(
      `${failureClass}: any resolvable principal authorizes and records the audited fields`,
      async () => {
        const listings: Array<{ readonly fixTicket: string; readonly body: string }> = [];
        const harness = createMergeHarness({
          ownerPrincipal: "owner-principal",
          checkRuns: failingCiCheckRuns(),
          readCiFailureEvidence: async () => ({
            ok: true,
            failureClass,
            checks: ["CI / test (18)"],
          }),
          readFixTicketListingGap: () => undefined,
          writeFixTicketListing: async (input) => {
            listings.push(input);
            return { ok: true };
          },
        });
        try {
          harness.seedVerification(verificationRecord({ verifiedAt: isoAt(-2 * MINUTE) }));
          const result = await harness.run([harness.ref, ...ciWaiverFlags()]);
          expect(result.exitCode, result.stderr).toBe(0);
          const waivers = harness.waivers();
          expect(waivers).toHaveLength(1);
          expect(waivers[0]).toMatchObject({
            schema: MERGE_WAIVER_SCHEMA,
            changeRef: "GH-301",
            gateId: "ci-green",
            gateClass: "ci-failure",
            authorizer: "reviewer-principal",
            authorizedAt: MERGE_CLOCK_ISO,
            reason: "systemic CI failure",
            checks: ["CI / test (18)"],
            failureClass,
            fixTicket: "GH-900",
          });
          expect(listings).toHaveLength(1);
          expect(listings[0]?.fixTicket).toBe("GH-900");
          expect(listings[0]?.body).toContain("GH-301");
          expect(listings[0]?.body).toContain("reviewer-principal");
          expect(listings[0]?.body).toContain(failureClass);
          expect(listings[0]?.body).toContain("CI / test (18)");
          expect(listings[0]?.body).toContain("GH-900");
          expect(listings[0]?.body).toContain("systemic CI failure");
          const listingIndex = harness.events.indexOf("fix-ticket-listing");
          const waiverIndex = harness.events.indexOf("append-waiver");
          const landingIndex = harness.events.indexOf("provider-land");
          expect(listingIndex).toBeGreaterThanOrEqual(0);
          expect(waiverIndex).toBeGreaterThan(listingIndex);
          expect(landingIndex).toBeGreaterThan(waiverIndex);
          expect(harness.transactions()[0]?.waiverRefs).toEqual(["ci-green"]);
        } finally {
          harness.cleanup();
        }
      },
      { timeout: 30_000 },
    );
  }

  test(
    "own and unavailable-own evidence refuse every principal with own-failure-class and record nothing",
    async () => {
      const principals = ["owner-principal", "reviewer-principal", "someone-else"];
      const evidenceVariants: readonly {
        readonly name: string;
        readonly read?: () => Promise<
          | { readonly ok: true; readonly failureClass: "own"; readonly checks: readonly string[] }
          | { readonly ok: false; readonly reason: string }
        >;
      }[] = [
        {
          name: "own",
          read: async () => ({ ok: true, failureClass: "own", checks: ["CI / test (18)"] }),
        },
        { name: "unavailable", read: async () => ({ ok: false, reason: "unavailable" }) },
        { name: "absent" },
      ];
      for (const principal of principals) {
        for (const variant of evidenceVariants) {
          const listings: string[] = [];
          const harness = createMergeHarness({
            workItem: gatedWorkItem(),
            ownerPrincipal: "owner-principal",
            checkRuns: failingCiCheckRuns(),
            ...(variant.read === undefined ? {} : { readCiFailureEvidence: variant.read }),
            readFixTicketListingGap: () => undefined,
            writeFixTicketListing: async (input) => {
              listings.push(input.fixTicket);
              return { ok: true };
            },
          });
          try {
            harness.seedVerification(gatedRecord());
            const result = await harness.run([
              harness.ref,
              ...ciWaiverFlags({ authorizer: principal }),
            ]);
            expect(result.exitCode, `${principal}:${variant.name}`).toBe(1);
            const error = errorOf(result);
            expect(error?.code).toBe("merge.waiver-unauthorized");
            expect(JSON.stringify(error ?? ""), `${principal}:${variant.name}`).toContain(
              "own-failure-class",
            );
            expect(harness.waivers()).toHaveLength(0);
            expect(harness.transactions()).toHaveLength(0);
            expect(listings).toHaveLength(0);
            expect(harness.counts.landing).toBe(0);
          } finally {
            harness.cleanup();
          }
        }
      }
    },
    { timeout: 30_000 },
  );

  test(
    "missing principal, empty reason and missing fix ticket refuse with their tokens and record nothing",
    async () => {
      const cases: readonly { readonly refusal: string; readonly flags: readonly string[] }[] = [
        {
          refusal: "unresolvable-principal",
          flags: ciWaiverFlags({ authorizer: undefined }),
        },
        {
          refusal: "reason-required",
          flags: ciWaiverFlags({ reason: "   " }),
        },
        {
          refusal: "reason-required",
          flags: ciWaiverFlags({ reason: undefined }),
        },
        {
          refusal: "fix-ticket-required",
          flags: ciWaiverFlags({ fixTicket: undefined }),
        },
      ];
      for (const testCase of cases) {
        const listings: string[] = [];
        const harness = createMergeHarness({
          workItem: gatedWorkItem(),
          ownerPrincipal: "owner-principal",
          checkRuns: failingCiCheckRuns(),
          readCiFailureEvidence: async () => ({
            ok: true,
            failureClass: "systemic",
            checks: ["CI / test (18)"],
          }),
          readFixTicketListingGap: () => undefined,
          writeFixTicketListing: async (input) => {
            listings.push(input.fixTicket);
            return { ok: true };
          },
        });
        try {
          harness.seedVerification(gatedRecord());
          const result = await harness.run([harness.ref, ...testCase.flags]);
          expect(result.exitCode, testCase.refusal).toBe(1);
          const error = errorOf(result);
          expect(error?.code).toBe("merge.waiver-unauthorized");
          expect(JSON.stringify(error ?? ""), testCase.refusal).toContain(testCase.refusal);
          expect(harness.waivers()).toHaveLength(0);
          expect(harness.transactions()).toHaveLength(0);
          expect(listings).toHaveLength(0);
          expect(harness.counts.landing).toBe(0);
        } finally {
          harness.cleanup();
        }
      }
    },
    { timeout: 30_000 },
  );

  test(
    "malformed fix-ticket references are refused at grammar time (OQ-01)",
    async () => {
      const harness = createMergeHarness({
        workItem: gatedWorkItem(),
        ownerPrincipal: "owner-principal",
        readCiFailureEvidence: async () => ({
          ok: true,
          failureClass: "systemic",
          checks: ["CI / test (18)"],
        }),
      });
      try {
        for (const bad of [
          "   ",
          "feature-branch",
          "GH-900/slug",
          "https://github.com/owner/repo/issues/900",
          "900",
        ]) {
          const result = await harness.run([harness.ref, ...ciWaiverFlags({ fixTicket: bad })]);
          expect(result.exitCode, JSON.stringify(bad)).toBe(1);
          expect(errorOf(result)?.code, JSON.stringify(bad)).toBe("input.value.rejected");
          expect(harness.waivers()).toHaveLength(0);
        }
      } finally {
        harness.cleanup();
      }
    },
    { timeout: 30_000 },
  );

  test(
    "dry-run evaluates authorization and writes no listing, waiver or landing",
    async () => {
      const listings: string[] = [];
      const harness = createMergeHarness({
        ownerPrincipal: "owner-principal",
        checkRuns: failingCiCheckRuns(),
        readCiFailureEvidence: async () => ({
          ok: true,
          failureClass: "systemic",
          checks: ["CI / test (18)"],
        }),
        readFixTicketListingGap: () => undefined,
        writeFixTicketListing: async (input) => {
          listings.push(input.fixTicket);
          return { ok: true };
        },
      });
      try {
        harness.seedVerification(verificationRecord({ verifiedAt: isoAt(-2 * MINUTE) }));
        const result = await harness.run([harness.ref, ...ciWaiverFlags(), "--dry-run"]);
        expect(result.exitCode, result.stderr).toBe(0);
        const authorizations = (
          result.envelope?.data as
            | {
                readonly authorizations?: readonly Record<string, unknown>[];
              }
            | undefined
        )?.authorizations;
        expect(authorizations?.[0]).toMatchObject({
          gateId: "ci-green",
          authorized: true,
          gateClass: "ci-failure",
        });
        expect(listings).toHaveLength(0);
        expect(harness.waivers()).toHaveLength(0);
        expect(harness.transactions()).toHaveLength(0);
        expect(harness.counts.landing).toBe(0);
      } finally {
        harness.cleanup();
      }
    },
    { timeout: 30_000 },
  );

  test(
    "legacy owner-gate and extended ci-green waiver records both round-trip while owner-gate shape stays unchanged",
    () => {
      const harness = createMergeHarness({
        workItem: gatedWorkItem(),
        ownerPrincipal: "owner-principal",
      });
      try {
        harness.seedWaiver(waiverRecord());
        harness.seedWaiver(
          waiverRecord({
            gateId: "ci-green",
            gateClass: "ci-failure",
            checks: ["CI / test (18)"],
            failureClass: "systemic",
            fixTicket: "GH-900",
            reason: "systemic CI failure",
          }),
        );
        const records = harness.waivers();
        expect(records).toHaveLength(2);
        expect(records[0]).toMatchObject({
          gateId: "owner-gate",
          gateClass: "owner-review",
        });
        expect(Object.hasOwn(records[0] ?? {}, "checks")).toBe(false);
        expect(Object.hasOwn(records[0] ?? {}, "failureClass")).toBe(false);
        expect(Object.hasOwn(records[0] ?? {}, "fixTicket")).toBe(false);
        expect(records[1]).toMatchObject({
          schema: MERGE_WAIVER_SCHEMA,
          gateId: "ci-green",
          gateClass: "ci-failure",
          checks: ["CI / test (18)"],
          failureClass: "systemic",
          fixTicket: "GH-900",
        });
      } finally {
        harness.cleanup();
      }
    },
    { timeout: 30_000 },
  );
});

describe("GH-667 systemic pre-slot admission leaves waiver rules and listings unchanged", () => {
  const NOW_ISO = "2026-12-26T10:00:00.000Z";
  const BASE_ISO = "2026-12-26T08:00:00.000Z";
  const CANDIDATE_ISO = "2026-12-26T09:59:00.000Z";
  const SUITE_MAP_CONFIG = [
    "commandPolicy:",
    "  allow:",
    "    - [bun, test]",
    "surfaceMap:",
    "  schemaVersion: delivery.surface-map.v1",
    "  flags:",
    "    contract:",
    "      - packages/core/src/contracts/**",
    "  protected:",
    "    - packages/core/src/contracts/**",
    "verify:",
    "  suite-map:",
    "    schemaVersion: delivery.verify.suite-map.v1",
    "    jobs:",
    "      - job: local",
    "        suites:",
    "          - tests",
    "    local:",
    "      - tests",
    "",
  ].join("\n");

  test(
    "PROOF-11 own and unavailable-own refuse every principal with own-failure-class and non-own classes keep the delivered authorization",
    () => {
      const ciEntry = { id: "ci-green", recipe: "ci-green", surface: "battery" } as const;
      const declaration = {
        gateId: "ci-green",
        authorizer: "owner-principal",
        reason: "tracked fix",
        fixTicket: "GH-900",
      };
      const ownClassifications = [
        classifyCiFailure({
          failingChecks: ["CI / test"],
          sameFailuresOnIntegrationBranch: [],
          sameFailuresOnOtherOpenPrs: [],
          rerunPassedChecks: [],
          workflowStartFailed: false,
        }),
        classifyCiFailure({
          failingChecks: ["CI / test"],
          sameFailuresOnIntegrationBranch: [],
          sameFailuresOnOtherOpenPrs: [],
          rerunPassedChecks: [],
          workflowStartFailed: false,
          unavailable: true,
        }),
      ];
      expect(ownClassifications[0]).toEqual({ failureClass: "own", basis: "observed" });
      expect(ownClassifications[1]).toEqual({ failureClass: "own", basis: "unavailable-own" });
      for (const principal of ["owner-principal", "reviewer-principal", "someone-else"]) {
        for (const classification of ownClassifications) {
          const verdict = authorizeMergeWaiver({
            declaration: { ...declaration, authorizer: principal },
            changeRef: "GH-568",
            entry: ciEntry,
            policy: OWNER_GATE_SLA_POLICY,
            ownerPrincipal: "owner-principal",
            authorizedAt: NOW_ISO,
            ciClassification: {
              failureClass: classification.failureClass,
              checks: ["tests"],
            },
          });
          expect(verdict).toMatchObject({
            ok: false,
            code: "merge.waiver-unauthorized",
            reason: "own-failure-class",
          });
        }
      }
      for (const failureClass of ["systemic", "flaky", "infrastructure"] as const) {
        const authorized = authorizeMergeWaiver({
          declaration,
          changeRef: "GH-568",
          entry: ciEntry,
          policy: OWNER_GATE_SLA_POLICY,
          ownerPrincipal: "owner-principal",
          authorizedAt: NOW_ISO,
          ciClassification: { failureClass, checks: ["tests"] },
        });
        expect(authorized).toMatchObject({ ok: true, gateClass: "ci-failure" });
        const missingReason = authorizeMergeWaiver({
          declaration: { ...declaration, reason: "  " },
          changeRef: "GH-568",
          entry: ciEntry,
          policy: OWNER_GATE_SLA_POLICY,
          ownerPrincipal: "owner-principal",
          authorizedAt: NOW_ISO,
          ciClassification: { failureClass, checks: ["tests"] },
        });
        expect(missingReason).toMatchObject({
          ok: false,
          code: "merge.waiver-unauthorized",
          reason: "reason-required",
        });
        const missingFix = authorizeMergeWaiver({
          declaration: { gateId: "ci-green", authorizer: "owner-principal", reason: "tracked" },
          changeRef: "GH-568",
          entry: ciEntry,
          policy: OWNER_GATE_SLA_POLICY,
          ownerPrincipal: "owner-principal",
          authorizedAt: NOW_ISO,
          ciClassification: { failureClass, checks: ["tests"] },
        });
        expect(missingFix).toMatchObject({
          ok: false,
          code: "merge.waiver-unauthorized",
          reason: "fix-ticket-required",
        });
      }
    },
    { timeout: 30_000 },
  );

  test("PROOF-11 a confirmed systemic pre-slot refusal creates no waiver record and no listing request", async () => {
    const harness = createVerifyGatesProductionHarness({
      label: "gh667-proof11-no-waiver",
      packageJson: { scripts: { check: "bun test" } },
      configYaml: SUITE_MAP_CONFIG,
      contractYaml: VG_PROD_DEFAULT_CONTRACT_YAML,
      spawnRunner: async () => {
        throw new Error("the aggregate battery must not spawn on a confirmed refusal");
      },
      clockIso: () => NOW_ISO,
    });
    try {
      const baseSha = git(harness.checkout, ["merge-base", "HEAD", "main-tools"]).trim();
      const recorded = systemicBaseFailureStoreForRehearsal({
        stateDirectory: harness.stateLocation,
        entry: {
          repository: basename(harness.stateLocation),
          integrationSha: baseSha,
          checks: ["tests"],
          evidence: {
            kind: "integration-base-observation",
            baseSha,
            observedAt: BASE_ISO,
          },
          fixRef: "GH-651",
          classifiedAt: BASE_ISO,
          expiresAt: new Date(Date.parse(BASE_ISO) + 86_400_000).toISOString(),
        },
      });
      expect(recorded.record?.ok).toBe(true);
      harness.setReply((url: string) => {
        if (url.includes(`/commits/${baseSha}/check-runs`)) {
          return {
            status: 200,
            body: {
              check_runs: [
                {
                  id: 1,
                  name: "tests",
                  status: "completed",
                  conclusion: "success",
                  started_at: BASE_ISO,
                  completed_at: BASE_ISO,
                },
              ],
            },
          };
        }
        if (url.includes(`/commits/${harness.headSha}/check-runs`)) {
          return {
            status: 200,
            body: {
              check_runs: [
                {
                  id: 2,
                  name: "tests",
                  status: "completed",
                  conclusion: "failure",
                  started_at: CANDIDATE_ISO,
                  completed_at: CANDIDATE_ISO,
                },
              ],
            },
          };
        }
        return harness.defaultReply(url) as { readonly status: number; readonly body: unknown };
      });
      const run = await harness.run(["--json", "verify", "gates", VG_PROD_REF, "--quality-gates"]);
      expect(run.exitCode).toBe(1);
      expect((run.envelope?.error as Record<string, unknown> | undefined)?.code).toBe(
        "verify.gates.failed",
      );
      const waivers = readMergeWaivers(harness.store as never, VG_PROD_REF);
      expect(waivers.ok).toBe(true);
      if (waivers.ok) expect(waivers.records).toEqual([]);
      const mutating = harness.transportRequests.filter(
        (request) => String(request.method).toUpperCase() !== "GET",
      );
      expect(mutating).toEqual([]);
    } finally {
      harness.dispose();
    }
  }, 60_000);
});
