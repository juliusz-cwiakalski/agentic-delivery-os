/**
 * TC-MERGE-017 — the owner-gate classification is readable from declared
 * policy data and is the authority merge consults; the GH-229 vocabulary is
 * consumed unchanged and proven live by mutation.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { evaluateMergeLanding } from "../../packages/core/src/app/merge-landing-decision";
import {
  evaluateHeldLanding,
  type HeldLandingCheckRunPage,
  type HeldLandingCheckRunsRead,
  type HeldLandingEvaluationPorts,
  type HeldLandingOpenRequest,
  type HeldLandingOpenRequestsRead,
  type HeldLandingWorkflowEvidenceRead,
} from "../../packages/core/src/app/merge-held-landing";
import {
  HELD_EVIDENCE_REFRESH_MS,
  MERGE_HELD_LANDING_SCHEMA,
  OWNER_GATE_CLASSES,
  OWNER_GATE_KINDS,
  OWNER_GATE_SLA_POLICY,
  type MergeHeldLandingRecord,
  type MergeWorkflowRunEvidence,
  type OwnerGateSlaPolicy,
} from "../../packages/core/src/contracts/index";
import {
  classifyCiFailure,
  evaluateSystemicBaseFailureAdmission,
} from "../../packages/core/src/domain/merge-held-landing";
import { authorizeMergeWaiver } from "../../packages/core/src/domain/merge-waiver";
import {
  readMergeGateVerifications,
  readMergeHeldLandings,
  readMergeWaivers,
} from "../../packages/core/src/state/index";
import {
  baseWorkItem,
  createMergeHarness,
  MERGE_CLOCK_MS,
  MERGE_HEAD,
  MERGE_REF,
  verificationRecord,
} from "../fixtures/merge/harness";
import { git } from "../fixtures/projects/temp-repos";
import {
  createVerifyGatesProductionHarness,
  systemicBaseFailureStoreForRehearsal,
  VG_PROD_DEFAULT_CONTRACT_YAML,
  VG_PROD_REF,
} from "../fixtures/verify-gates/production-composition";

const ROOT = process.cwd();
const MINUTE = 60_000;
const isoAt = (offsetMs: number): string => new Date(MERGE_CLOCK_MS + offsetMs).toISOString();
const HELD_NOW = Date.parse("2026-12-16T10:00:00.000Z");
const heldIsoAt = (offsetMs: number): string => new Date(HELD_NOW + offsetMs).toISOString();
const HEAD_A = "a".repeat(40);
const HEAD_B = "b".repeat(40);
const HEAD_C = "c".repeat(40);

const redPage = (names: readonly string[] = ["CI / test"]): HeldLandingCheckRunPage => ({
  items: [
    {
      pipelineName: "CI",
      jobs: names.map((jobName) => ({ jobName, jobState: "failed" })),
    },
  ],
  pageItemCount: 1,
});

const greenPage = (): HeldLandingCheckRunPage => ({
  items: [{ pipelineName: "CI", jobs: [{ jobName: "CI / test", jobState: "succeeded" }] }],
  pageItemCount: 1,
});

const pendingPage = (): HeldLandingCheckRunPage => ({
  items: [{ pipelineName: "CI", jobs: [{ jobName: "CI / test", jobState: "running" }] }],
  pageItemCount: 1,
});

const workflowEvidence = (
  overrides: Partial<MergeWorkflowRunEvidence> = {},
): MergeWorkflowRunEvidence => ({
  runs: [],
  workflowStartFailed: false,
  startupFailureWorkflows: [],
  rerunPassedChecks: [],
  pageItemCount: 0,
  truncated: false,
  requestsUsed: 1,
  ...overrides,
});

const openRequestsAt = (
  head: string,
  extra: readonly HeldLandingOpenRequest[] = [],
): HeldLandingOpenRequestsRead => ({
  ok: true,
  items: [
    { entityId: "568", sourceRef: "feat/GH-568/held-fixture", sourceHeadSha: head },
    ...extra,
  ],
});

type PortsFixtureOptions = {
  readonly workflowState?: () => string;
  readonly openRequests?: () => HeldLandingOpenRequestsRead;
  readonly checkRuns?: (sha: string) => HeldLandingCheckRunsRead;
  readonly integrationHead?: () => string | undefined;
  readonly workflow?: () => HeldLandingWorkflowEvidenceRead;
  readonly records?: MergeHeldLandingRecord[];
};

const portsFixture = (options: PortsFixtureOptions = {}) => {
  const records = options.records ?? [];
  const appended: MergeHeldLandingRecord[] = [];
  const appendedQuestions: import("../../packages/core/src/contracts/index").BlockerQuestionRecord[] =
    [];
  const calls = {
    checkRuns: [] as string[],
    openRequests: 0,
    integrationHead: 0,
    workflow: 0,
  };
  const ports: HeldLandingEvaluationPorts = {
    readWorkflowState: () => (options.workflowState ?? (() => "pr"))(),
    readOpenRequests: () => {
      calls.openRequests += 1;
      return (options.openRequests ?? (() => openRequestsAt(HEAD_A)))();
    },
    readHeldRecords: () => ({ ok: true, records: [...records] }),
    appendHeldRecord: (record) => {
      records.push(record);
      appended.push(record);
      return { ok: true };
    },
    appendWakeQuestion: (question) => {
      if (!appendedQuestions.some((entry) => entry.id === question.id)) {
        appendedQuestions.push(question);
      }
      return { ok: true };
    },
    readCheckRuns: (sha) => {
      calls.checkRuns.push(sha);
      return (
        options.checkRuns ??
        ((value: string) => ({
          ok: true as const,
          value: value === HEAD_A ? redPage() : greenPage(),
        }))
      )(sha);
    },
    readIntegrationHead: () => {
      calls.integrationHead += 1;
      return (options.integrationHead ?? (() => HEAD_B))();
    },
    readWorkflowRunEvidence: async () => {
      calls.workflow += 1;
      return (options.workflow ?? (() => ({ ok: true as const, value: workflowEvidence() })))();
    },
  };
  return { ports, records, appended, appendedQuestions, calls };
};

const ownerEntry = {
  id: "owner-gate",
  recipe: "owner-gate" as const,
  surface: "battery" as const,
  class: "owner-review" as const,
};

const spendText = (value: string | undefined): string => value ?? "";

const withAuthorization = (
  authorization: "owner-authored" | "defaultable",
): OwnerGateSlaPolicy => ({
  ...OWNER_GATE_SLA_POLICY,
  rows: OWNER_GATE_SLA_POLICY.rows.map((row) =>
    row.class === "owner-review" ? { ...row, waiverAuthorization: authorization } : row,
  ),
});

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

const gatedWorkItem = () =>
  baseWorkItem({ labels: ["change", "hand-back"], updatedAt: isoAt(-3 * MINUTE) });

describe("TC-02 a definite 4xx landing refusal is classified by the one bounded post-refusal re-read", () => {
  for (const status of [405, 409] as const) {
    test(
      `a parsed ${String(status)} refusal appends no transaction and refuses merge.sync-required behind-unconfirmed`,
      async () => {
        const harness = createMergeHarness({
          landing: { ok: false, code: "provider.payload.invalid", httpStatus: status },
        });
        try {
          harness.seedVerification(verificationRecord({ verifiedAt: isoAt(-2 * MINUTE) }));
          const result = await harness.run();
          const error = result.envelope?.error as Record<string, unknown> | undefined;
          expect(result.exitCode).toBe(1);
          expect(error?.code).toBe("merge.sync-required");
          expect(String(error?.summary)).toContain("evidence=behind-unconfirmed");
          // A definite refusal is never an indeterminate landing and never the
          // declared provider outage: it appends no transaction and lands nothing.
          expect(error?.code).not.toBe("merge.landing-unverified");
          expect(error?.code).not.toBe("provider.outage");
          expect(harness.transactions()).toHaveLength(0);
          expect(harness.counts.landing).toBe(1);
          // The mergeability decision read plus exactly one post-refusal re-read.
          expect(harness.counts.requestDetail).toBe(2);
        } finally {
          harness.cleanup();
        }
      },
      { timeout: 30_000 },
    );
  }

  test(
    "a 401 refusal keeps provider.auth.rejected and never re-reads through the refusal path",
    async () => {
      const harness = createMergeHarness({
        landing: { ok: false, code: "provider.auth.rejected" },
      });
      try {
        harness.seedVerification(verificationRecord({ verifiedAt: isoAt(-2 * MINUTE) }));
        const result = await harness.run();
        const error = result.envelope?.error as Record<string, unknown> | undefined;
        expect(result.exitCode).toBe(1);
        expect(error?.code).toBe("provider.auth.rejected");
        expect(error?.code).not.toBe("merge.sync-required");
        expect(harness.transactions()).toHaveLength(0);
        expect(harness.counts.requestDetail).toBe(1);
      } finally {
        harness.cleanup();
      }
    },
    { timeout: 30_000 },
  );
});
describe("TC-MERGE-017 classification is policy data and merge authority", () => {
  test(
    "the policy resolves a class and its authorization without evaluation logic",
    () => {
      const ownerReview = OWNER_GATE_SLA_POLICY.rows.find((row) => row.class === "owner-review");
      expect(ownerReview).toMatchObject({
        class: "owner-review",
        neverMerge: true,
        waiverAuthorization: "owner-authored",
      });
      const waiver = OWNER_GATE_SLA_POLICY.rows.find((row) => row.class === "waiver");
      expect(waiver).toMatchObject({ class: "waiver", defaultable: true });
      expect([...OWNER_GATE_KINDS]).toEqual(["owner-review", "waiver"]);
      expect([...OWNER_GATE_CLASSES]).toEqual(["owner-review", "waiver"]);
    },
    { timeout: 30_000 },
  );

  test(
    "merge imports the same exported policy object (no fork, no duplicate literal)",
    () => {
      const edge = readFileSync(join(ROOT, "packages/cli/src/edge.ts"), "utf8");
      expect(edge).toContain("const policy = OWNER_GATE_SLA_POLICY;");
      for (const file of [
        "packages/core/src/domain/merge-waiver.ts",
        "packages/core/src/domain/merge-transaction.ts",
        "packages/core/src/domain/merge-gate-set.ts",
      ]) {
        const text = readFileSync(join(ROOT, file), "utf8");
        expect(text.includes('"owner-review"'), file).toBe(false);
        expect(text.includes('"waiver"'), file).toBe(false);
      }
    },
    { timeout: 30_000 },
  );

  test(
    "a non-owner authorizer refuses a never-merge gate; the owner principal passes",
    () => {
      const nonOwner = authorizeMergeWaiver({
        declaration: { gateId: "owner-gate", authorizer: "someone-else" },
        changeRef: "GH-301",
        entry: ownerEntry,
        policy: OWNER_GATE_SLA_POLICY,
        ownerPrincipal: "owner-principal",
        authorizedAt: isoAt(0),
      });
      expect(nonOwner.ok).toBe(false);
      if (!nonOwner.ok) expect(nonOwner.reason).toBe("unauthorized-principal");
      const owner = authorizeMergeWaiver({
        declaration: { gateId: "owner-gate", authorizer: "owner-principal" },
        changeRef: "GH-301",
        entry: ownerEntry,
        policy: OWNER_GATE_SLA_POLICY,
        ownerPrincipal: "owner-principal",
        authorizedAt: isoAt(0),
      });
      expect(owner.ok).toBe(true);
    },
    { timeout: 30_000 },
  );

  test(
    "mutating the authorization datum flips the observed merge outcome",
    async () => {
      const flippable = createMergeHarness({
        workItem: gatedWorkItem(),
        ownerPrincipal: "owner-principal",
        policy: withAuthorization("defaultable"),
      });
      try {
        flippable.seedVerification(gatedRecord());
        const result = await flippable.run([
          flippable.ref,
          "--waive",
          "owner-gate",
          "--waived-by",
          "someone-else",
        ]);
        expect(result.exitCode).toBe(0);
      } finally {
        flippable.cleanup();
      }
      const restricted = createMergeHarness({
        workItem: gatedWorkItem(),
        ownerPrincipal: "owner-principal",
      });
      try {
        restricted.seedVerification(gatedRecord());
        const result = await restricted.run([
          restricted.ref,
          "--waive",
          "owner-gate",
          "--waived-by",
          "someone-else",
        ]);
        expect(result.exitCode).toBe(1);
        expect((result.envelope?.error as Record<string, unknown> | undefined)?.code).toBe(
          "merge.waiver-unauthorized",
        );
      } finally {
        restricted.cleanup();
      }
    },
    { timeout: 30_000 },
  );

  test(
    "a gate with no class binding is never waivable and never defaults",
    () => {
      const verdict = authorizeMergeWaiver({
        declaration: { gateId: "ci-green", authorizer: "owner-principal" },
        changeRef: "GH-301",
        entry: { id: "ci-green", recipe: "ci-green", surface: "battery" },
        policy: OWNER_GATE_SLA_POLICY,
        ownerPrincipal: "owner-principal",
        authorizedAt: isoAt(0),
      });
      expect(verdict.ok).toBe(false);
      if (!verdict.ok) expect(verdict.reason).toBe("non-waivable-gate");
    },
    { timeout: 30_000 },
  );
});

describe("GH-568 held-landing evaluator pass and recorded ci-green failure hook", () => {
  test(
    "first red anchors heldSince with concrete fields, cache suppresses reads, unchanged red appends nothing, and green clears once",
    async () => {
      let headPage: HeldLandingCheckRunPage = redPage();
      const fixture = portsFixture({
        checkRuns: (sha) => ({
          ok: true,
          value: sha === HEAD_A ? headPage : greenPage(),
        }),
      });
      const first = await evaluateHeldLanding(
        { changeRef: "GH-568", nowMs: HELD_NOW, nowIso: heldIsoAt(0), budgetSeconds: 1800 },
        fixture.ports,
      );
      expect(first.outcome).toBe("held");
      expect(first.record).toEqual({
        schema: MERGE_HELD_LANDING_SCHEMA,
        changeRef: "GH-568",
        headSha: HEAD_A,
        heldSince: heldIsoAt(0),
        observedAt: heldIsoAt(0),
        ageMs: 0,
        budgetSeconds: 1800,
        failingChecks: ["CI / test"],
        failureClass: "own",
        classificationBasis: "observed",
        status: "held",
        recordedAt: heldIsoAt(0),
      });
      expect(fixture.appended).toHaveLength(1);
      const checkRunsAfterFirst = fixture.calls.checkRuns.length;
      const workflowAfterFirst = fixture.calls.workflow;

      const cached = await evaluateHeldLanding(
        {
          changeRef: "GH-568",
          nowMs: HELD_NOW + MINUTE,
          nowIso: heldIsoAt(MINUTE),
          budgetSeconds: 1800,
        },
        fixture.ports,
      );
      expect(cached.outcome).toBe("cache-fresh");
      expect(cached.heldSince).toBe(heldIsoAt(0));
      expect(cached.ageMs).toBe(MINUTE);
      expect(fixture.calls.checkRuns).toHaveLength(checkRunsAfterFirst);
      expect(fixture.calls.workflow).toBe(workflowAfterFirst);
      expect(fixture.appended).toHaveLength(1);

      const unchanged = await evaluateHeldLanding(
        {
          changeRef: "GH-568",
          nowMs: HELD_NOW + HELD_EVIDENCE_REFRESH_MS,
          nowIso: heldIsoAt(HELD_EVIDENCE_REFRESH_MS),
          budgetSeconds: 1800,
        },
        fixture.ports,
      );
      expect(unchanged.outcome).toBe("unchanged");
      expect(unchanged.heldSince).toBe(heldIsoAt(0));
      expect(fixture.appended).toHaveLength(1);
      expect(fixture.calls.checkRuns.length).toBeGreaterThan(checkRunsAfterFirst);

      headPage = greenPage();
      const cleared = await evaluateHeldLanding(
        {
          changeRef: "GH-568",
          nowMs: HELD_NOW + HELD_EVIDENCE_REFRESH_MS + MINUTE,
          nowIso: heldIsoAt(HELD_EVIDENCE_REFRESH_MS + MINUTE),
          budgetSeconds: 1800,
        },
        fixture.ports,
      );
      expect(cleared.outcome).toBe("cleared");
      expect(fixture.appended).toHaveLength(2);
      expect(fixture.appended[1]).toMatchObject({
        schema: MERGE_HELD_LANDING_SCHEMA,
        changeRef: "GH-568",
        headSha: HEAD_A,
        heldSince: heldIsoAt(0),
        observedAt: heldIsoAt(HELD_EVIDENCE_REFRESH_MS + MINUTE),
        ageMs: HELD_EVIDENCE_REFRESH_MS + MINUTE,
        failingChecks: ["CI / test"],
        failureClass: "own",
        status: "cleared",
      });

      const repeatedGreen = await evaluateHeldLanding(
        {
          changeRef: "GH-568",
          nowMs: HELD_NOW + HELD_EVIDENCE_REFRESH_MS + 2 * MINUTE,
          nowIso: heldIsoAt(HELD_EVIDENCE_REFRESH_MS + 2 * MINUTE),
          budgetSeconds: 1800,
        },
        fixture.ports,
      );
      expect(repeatedGreen.outcome).toBe("cache-fresh");
      expect(fixture.appended).toHaveLength(2);
    },
    { timeout: 30_000 },
  );

  test(
    "evaluates pushed head only when the open request matches, and a changed head starts a new episode",
    async () => {
      let openHead = HEAD_B;
      const fixture = portsFixture({
        openRequests: () => openRequestsAt(openHead),
        checkRuns: (sha) => ({ ok: true, value: redPage([`${sha.slice(0, 4)} / test`]) }),
      });
      const ineligible = await evaluateHeldLanding(
        {
          changeRef: "GH-568",
          nowMs: HELD_NOW,
          nowIso: heldIsoAt(0),
          budgetSeconds: 1800,
          pushedHead: HEAD_A,
        },
        fixture.ports,
      );
      expect(ineligible.outcome).toBe("ineligible-head");
      expect(fixture.appended).toHaveLength(0);

      openHead = HEAD_A;
      const first = await evaluateHeldLanding(
        {
          changeRef: "GH-568",
          nowMs: HELD_NOW,
          nowIso: heldIsoAt(0),
          budgetSeconds: 1800,
          pushedHead: HEAD_A,
        },
        fixture.ports,
      );
      expect(first.outcome).toBe("held");
      expect(first.record?.headSha).toBe(HEAD_A);

      openHead = HEAD_C;
      const next = await evaluateHeldLanding(
        {
          changeRef: "GH-568",
          nowMs: HELD_NOW + MINUTE,
          nowIso: heldIsoAt(MINUTE),
          budgetSeconds: 1800,
        },
        fixture.ports,
      );
      expect(next.outcome).toBe("held");
      expect(next.record?.headSha).toBe(HEAD_C);
      expect(next.heldSince).toBe(heldIsoAt(MINUTE));
      expect(fixture.appended).toHaveLength(2);
    },
    { timeout: 30_000 },
  );

  test(
    "workflow-start failure is infrastructure, rerun under cap is flaky, and unavailable or over-budget evidence appends nothing",
    async () => {
      const startup = portsFixture({
        checkRuns: () => ({ ok: true, value: pendingPage() }),
        workflow: () => ({
          ok: true,
          value: workflowEvidence({
            workflowStartFailed: true,
            startupFailureWorkflows: ["CI"],
            requestsUsed: 1,
          }),
        }),
      });
      const startupResult = await evaluateHeldLanding(
        { changeRef: "GH-568", nowMs: HELD_NOW, nowIso: heldIsoAt(0), budgetSeconds: 1800 },
        startup.ports,
      );
      expect(startupResult.outcome).toBe("held");
      expect(startupResult.record).toMatchObject({
        failureClass: "infrastructure",
        classificationBasis: "observed",
        failingChecks: ["workflow-start:CI"],
      });

      const flaky = portsFixture({
        integrationHead: () => HEAD_A,
        checkRuns: () => ({ ok: true, value: redPage() }),
        workflow: () => ({
          ok: true,
          value: workflowEvidence({
            rerunPassedChecks: ["CI / lint"],
            requestsUsed: 9,
          }),
        }),
      });
      const flakyResult = await evaluateHeldLanding(
        { changeRef: "GH-568", nowMs: HELD_NOW, nowIso: heldIsoAt(0), budgetSeconds: 1800 },
        flaky.ports,
      );
      expect(flakyResult.outcome).toBe("held");
      expect(flakyResult.record).toMatchObject({
        failureClass: "flaky",
        classificationBasis: "observed",
        failingChecks: ["CI / test"],
      });

      for (const workflow of [
        workflowEvidence({ truncated: true, requestsUsed: 1 }),
        workflowEvidence({ requestsUsed: 10 }),
      ]) {
        const unavailable = portsFixture({
          checkRuns: () => ({ ok: true, value: redPage() }),
          workflow: () => ({ ok: true, value: workflow }),
        });
        const result = await evaluateHeldLanding(
          { changeRef: "GH-568", nowMs: HELD_NOW, nowIso: heldIsoAt(0), budgetSeconds: 1800 },
          unavailable.ports,
        );
        expect(result.outcome).toBe("unavailable");
        expect(unavailable.appended).toHaveLength(0);
      }

      const failedRead = portsFixture({
        checkRuns: () => ({ ok: true, value: redPage() }),
        workflow: () => ({ ok: false, code: "provider.payload.invalid" }),
      });
      const readResult = await evaluateHeldLanding(
        { changeRef: "GH-568", nowMs: HELD_NOW, nowIso: heldIsoAt(0), budgetSeconds: 1800 },
        failedRead.ports,
      );
      expect(readResult.outcome).toBe("unavailable");
      expect(failedRead.appended).toHaveLength(0);

      const earlierState = portsFixture({
        workflowState: () => "gates",
        checkRuns: () => ({ ok: true, value: redPage() }),
      });
      const earlyResult = await evaluateHeldLanding(
        { changeRef: "GH-568", nowMs: HELD_NOW, nowIso: heldIsoAt(0), budgetSeconds: 1800 },
        earlierState.ports,
      );
      expect(earlyResult.outcome).toBe("not-eligible");
      expect(earlierState.calls.checkRuns).toHaveLength(0);
      expect(earlierState.appended).toHaveLength(0);
    },
    { timeout: 30_000 },
  );

  test(
    "budget wake appends one owner decision-needed question and wake reference once, including cache-fresh due and budget 0",
    async () => {
      const budgetZero = portsFixture({
        checkRuns: () => ({ ok: true, value: redPage() }),
      });
      const first = await evaluateHeldLanding(
        { changeRef: "GH-568", nowMs: HELD_NOW, nowIso: heldIsoAt(0), budgetSeconds: 0 },
        budgetZero.ports,
      );
      expect(first.outcome).toBe("held");
      expect(first.record?.wake).toEqual({
        questionId: `q-held-GH-568-${HEAD_A.slice(0, 12)}`,
        wokenAt: heldIsoAt(0),
      });
      expect(budgetZero.appended).toHaveLength(1);
      expect(budgetZero.appendedQuestions).toHaveLength(1);
      expect(budgetZero.appendedQuestions[0]).toMatchObject({
        schemaId: "delivery.blocker.question.v1",
        id: `q-held-GH-568-${HEAD_A.slice(0, 12)}`,
        type: "decision-needed",
        audience: "owner",
        lane: "GH-568",
        ref: "GH-568",
        options: [
          "resume lane with CI result",
          "waive with fix ticket as reference",
          "wait for named fix",
        ],
      });
      const questionText = spendText(budgetZero.appendedQuestions[0]?.question);
      expect(questionText.length).toBeLessThanOrEqual(120);
      expect(questionText).toContain("GH-568");
      expect(questionText).toContain("CI / test");

      const repeat = await evaluateHeldLanding(
        {
          changeRef: "GH-568",
          nowMs: HELD_NOW + MINUTE,
          nowIso: heldIsoAt(MINUTE),
          budgetSeconds: 0,
        },
        budgetZero.ports,
      );
      expect(repeat.outcome).toBe("cache-fresh");
      expect(budgetZero.appendedQuestions).toHaveLength(1);
      expect(budgetZero.appended).toHaveLength(1);

      // Cache-fresh due check: budget 60s is due before the 300s evidence refresh.
      const cacheDue = portsFixture({
        checkRuns: () => ({ ok: true, value: redPage() }),
      });
      const held = await evaluateHeldLanding(
        { changeRef: "GH-568", nowMs: HELD_NOW, nowIso: heldIsoAt(0), budgetSeconds: 60 },
        cacheDue.ports,
      );
      expect(held.outcome).toBe("held");
      expect(held.record?.wake).toBeUndefined();
      expect(cacheDue.appendedQuestions).toHaveLength(0);
      const checkRunsAfterHeld = cacheDue.calls.checkRuns.length;
      const woken = await evaluateHeldLanding(
        {
          changeRef: "GH-568",
          nowMs: HELD_NOW + MINUTE,
          nowIso: heldIsoAt(MINUTE),
          budgetSeconds: 60,
        },
        cacheDue.ports,
      );
      expect(woken.outcome).toBe("cache-fresh");
      expect(woken.record?.wake).toEqual({
        questionId: `q-held-GH-568-${HEAD_A.slice(0, 12)}`,
        wokenAt: heldIsoAt(MINUTE),
      });
      expect(cacheDue.appendedQuestions).toHaveLength(1);
      expect(cacheDue.appended).toHaveLength(2);
      expect(cacheDue.calls.checkRuns.length).toBe(checkRunsAfterHeld);
    },
    { timeout: 30_000 },
  );

  test(
    "unavailable evidence never clears an existing held episode",
    async () => {
      const existing: MergeHeldLandingRecord = {
        schema: MERGE_HELD_LANDING_SCHEMA,
        changeRef: "GH-568",
        headSha: HEAD_A,
        heldSince: heldIsoAt(0),
        observedAt: heldIsoAt(0),
        ageMs: 0,
        budgetSeconds: 1800,
        failingChecks: ["CI / test"],
        failureClass: "own",
        classificationBasis: "observed",
        status: "held",
        recordedAt: heldIsoAt(0),
      };
      const fixture = portsFixture({
        records: [existing],
        checkRuns: () => ({ ok: false, code: "provider.payload.invalid" }),
      });
      const result = await evaluateHeldLanding(
        {
          changeRef: "GH-568",
          nowMs: HELD_NOW + HELD_EVIDENCE_REFRESH_MS + MINUTE,
          nowIso: heldIsoAt(HELD_EVIDENCE_REFRESH_MS + MINUTE),
          budgetSeconds: 1800,
        },
        fixture.ports,
      );
      expect(result.outcome).toBe("unavailable");
      expect(result.record).toEqual(existing);
      expect(fixture.appended).toHaveLength(0);
    },
    { timeout: 30_000 },
  );

  test(
    "merge invokes the held-landing hook on a recorded ci-green failure without gating the refusal",
    async () => {
      const observed: Array<{ readonly changeRef: string; readonly headSha: string }> = [];
      const harness = createMergeHarness({
        afterRecordedCiGreenFailure: (input) => {
          observed.push(input);
          throw new Error("held hook failure is non-gating");
        },
      });
      try {
        const base = verificationRecord();
        const record = {
          ...base,
          verifiedAt: isoAt(-2 * MINUTE),
          gates: base.gates.map((gate) =>
            gate.id === "ci-green"
              ? {
                  ...gate,
                  verdict: "fail" as const,
                  reason: "ci-failed",
                  citation: {
                    ...gate.citation,
                    names: [{ kind: "failed-jobs" as const, values: ["CI / test"], omitted: 0 }],
                    reasons: ["ci-failed" as const],
                  },
                }
              : gate,
          ),
        };
        harness.seedVerification(record);
        const result = await harness.run();
        expect(observed).toEqual([{ changeRef: MERGE_REF, headSha: MERGE_HEAD }]);
        expect(result.exitCode).toBe(1);
      } finally {
        harness.cleanup();
      }
    },
    { timeout: 30_000 },
  );
});

describe("GH-565 AC-06 flag-on held classification hands off without a landing wake", () => {
  test(
    "held flag-on records applied false and calls the handoff action without wake or landing",
    async () => {
      const head = "a".repeat(40);
      const now = "2026-12-20T14:00:00.000Z";
      const gateSet = {
        schemaVersion: "delivery.merge.gates.v1",
        ids: [
          "lifecycle-finalization",
          "ci-green",
          "push-parity",
          "owner-gate",
          "squash-preflight",
          "tracker-freshness",
        ],
      };
      const records: Record<string, unknown>[] = [];
      let actionCalls = 0;
      const result = await evaluateMergeLanding(
        { changeRef: "GH-565", nowMs: Date.parse(now), nowIso: now },
        {
          readWorkflowState: () => "pr",
          readConfig: () => ({ ok: true as const, engineOwned: true, gateSet }),
          readHead: () => ({ ok: true as const, headSha: head }),
          readVerdict: () => ({
            ok: true as const,
            ready: false,
            result: "merge.gate.ci-green.failed",
            verifiedAt: now,
            headSha: head,
            gateSet,
            refusalCode: "merge.gate.ci-green.failed",
            failingGateIds: ["ci-green"],
          }),
          readCi: () => ({ ok: true as const, green: false, failingChecks: ["CI / test"] }),
          readFindings: () => ({ ok: true as const, findings: [] }),
          readOwnerGates: () => ({
            ok: true,
            openItemsOwnerGate: false,
            activeFlags: [],
            signedFlags: [],
            touchesMap: false,
            trackerLabels: [],
          }),
          readLandingDecisions: () => ({ ok: true as const, records: records as never }),
          appendLandingDecision: (record: unknown) => {
            records.push(record as Record<string, unknown>);
            return { ok: true as const };
          },
          performAction: () => {
            actionCalls += 1;
            return { applied: false, engineOwned: true };
          },
        } as never,
      );
      expect(result.outcome).toBe("recorded");
      expect(actionCalls).toBe(1);
      expect(records[0]).toMatchObject({
        class: "held",
        reason: "ci-not-green",
        action: "hold",
        applied: false,
        engineOwned: true,
        verdict: { result: "merge.gate.ci-green.failed", headSha: head },
      });
      expect(records[0]).not.toHaveProperty("wake");
      expect(records[0]).not.toHaveProperty("landing");
    },
    { timeout: 30_000 },
  );
});

describe("GH-667 systemic base-failure admission separation from merge classification", () => {
  const NOW_MS = Date.parse("2026-12-26T10:00:00.000Z");
  const NOW_ISO = "2026-12-26T10:00:00.000Z";
  const SHA = "a".repeat(40);
  const BASE_ISO = "2026-12-26T08:00:00.000Z";
  const CANDIDATE_ISO = "2026-12-26T09:59:00.000Z";
  const RECORD_SCHEMA = "delivery.systemic-base-failure.v1";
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
    "PROOF-10 the systemic model is exercised without classifyCiFailure, keeps classifier precedence and own/unavailable-own non-waivable, and never emits a pass",
    () => {
      const entry = {
        repository: "repo-clone-key",
        integrationSha: SHA,
        checks: ["tests"],
        evidence: {
          kind: "integration-base-observation" as const,
          baseSha: SHA,
          observedAt: BASE_ISO,
        },
        fixRef: "GH-651",
        classifiedAt: BASE_ISO,
        expiresAt: new Date(Date.parse(BASE_ISO) + 86_400_000).toISOString(),
      };
      const lookup = {
        status: "read" as const,
        repository: "repo-clone-key",
        integrationSha: SHA,
        record: { schemaId: RECORD_SCHEMA as never, entries: [entry] },
      };
      const refused = evaluateSystemicBaseFailureAdmission({
        repository: "repo-clone-key",
        integrationSha: SHA,
        checks: ["tests"],
        nowMs: NOW_MS,
        lookup,
        confirmation: {
          status: "confirmed",
          checks: ["tests"],
          source: "same-candidate-evidence",
          observedAt: CANDIDATE_ISO,
        },
      });
      expect(refused).toMatchObject({
        verdict: "refuse",
        integrationSha: SHA,
        checks: ["tests"],
        fixRef: "GH-651",
        confirmationSource: "same-candidate-evidence",
      });

      // The merge classifier independently classes the same check as own when
      // no branch/peer evidence exists; the systemic verdict is not derived from it.
      expect(
        classifyCiFailure({
          failingChecks: ["tests"],
          sameFailuresOnIntegrationBranch: [],
          sameFailuresOnOtherOpenPrs: [],
          rerunPassedChecks: [],
          workflowStartFailed: false,
        }),
      ).toEqual({ failureClass: "own", basis: "observed" });
      expect(
        classifyCiFailure({
          failingChecks: ["tests"],
          sameFailuresOnIntegrationBranch: ["tests"],
          sameFailuresOnOtherOpenPrs: [],
          rerunPassedChecks: ["tests"],
          workflowStartFailed: false,
        }),
      ).toEqual({ failureClass: "systemic", basis: "observed" });
      expect(
        classifyCiFailure({
          failingChecks: ["tests"],
          sameFailuresOnIntegrationBranch: ["tests"],
          sameFailuresOnOtherOpenPrs: [],
          rerunPassedChecks: [],
          workflowStartFailed: true,
        }),
      ).toEqual({ failureClass: "infrastructure", basis: "observed" });
      for (const variant of [
        { unavailable: true },
        { timedOut: true },
        { truncated: true },
        { overBudget: true },
        { evidenceStatus: "unavailable" as const },
        { requestsUsed: 17 },
      ]) {
        expect(
          classifyCiFailure({
            failingChecks: ["tests"],
            sameFailuresOnIntegrationBranch: ["tests"],
            sameFailuresOnOtherOpenPrs: [],
            rerunPassedChecks: [],
            workflowStartFailed: false,
            ...variant,
          }),
        ).toEqual({ failureClass: "own", basis: "unavailable-own" });
        const ownWaiver = authorizeMergeWaiver({
          declaration: {
            gateId: "ci-green",
            authorizer: "owner-principal",
            reason: "tracked fix",
            fixTicket: "GH-900",
          },
          changeRef: "GH-568",
          entry: { id: "ci-green", recipe: "ci-green", surface: "battery" },
          policy: OWNER_GATE_SLA_POLICY,
          ownerPrincipal: "owner-principal",
          authorizedAt: NOW_ISO,
          ciClassification: { failureClass: "own", checks: ["tests"] },
        });
        expect(ownWaiver).toMatchObject({
          ok: false,
          code: "merge.waiver-unauthorized",
          reason: "own-failure-class",
        });
      }

      // Every non-refusal decision is proceed, never pass.
      for (const input of [
        { ...lookup, status: "absent" as const },
        { ...lookup, status: "unavailable" as const, detail: "corrupt" },
      ]) {
        const decision = evaluateSystemicBaseFailureAdmission({
          repository: "repo-clone-key",
          integrationSha: SHA,
          checks: ["tests"],
          nowMs: NOW_MS,
          lookup: input as never,
        });
        expect(decision.verdict).toBe("proceed");
        expect(decision.verdict).not.toBe("pass");
      }
      const cleared = evaluateSystemicBaseFailureAdmission({
        repository: "repo-clone-key",
        integrationSha: SHA,
        checks: ["tests"],
        nowMs: NOW_MS,
        lookup,
        confirmation: { status: "cleared" },
      });
      expect(cleared.verdict).toBe("proceed");
      const expired = evaluateSystemicBaseFailureAdmission({
        repository: "repo-clone-key",
        integrationSha: SHA,
        checks: ["tests"],
        nowMs: NOW_MS,
        lookup: {
          ...lookup,
          record: {
            schemaId: RECORD_SCHEMA as never,
            entries: [
              {
                ...entry,
                classifiedAt: "2026-12-25T08:00:00.000Z",
                expiresAt: "2026-12-26T09:00:00.000Z",
              },
            ],
          },
        },
        confirmation: {
          status: "confirmed",
          checks: ["tests"],
          source: "same-candidate-evidence",
          observedAt: CANDIDATE_ISO,
        },
      });
      expect(expired.verdict).toBe("proceed");

      const source = readFileSync(
        join(ROOT, "packages/core/src/domain/merge-held-landing.ts"),
        "utf8",
      );
      const section = source.slice(
        source.indexOf("GH-667 — pure systemic base-failure classification model"),
      );
      expect(section.length).toBeGreaterThan(0);
      expect(section).not.toContain("classifyCiFailure(");
    },
    { timeout: 30_000 },
  );

  test("PROOF-10 a confirmed pre-slot refusal creates no merge gate-verification, held-landing, waiver or pass gate.outcome record", async () => {
    const harness = createVerifyGatesProductionHarness({
      label: "gh667-proof10-no-records",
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
      const verifications = readMergeGateVerifications(harness.store as never, VG_PROD_REF);
      expect(verifications.ok).toBe(true);
      if (verifications.ok) expect(verifications.records).toEqual([]);
      const held = readMergeHeldLandings(harness.store as never, VG_PROD_REF);
      expect(held.ok).toBe(true);
      if (held.ok) expect(held.records).toEqual([]);
      const waivers = readMergeWaivers(harness.store as never, VG_PROD_REF);
      expect(waivers.ok).toBe(true);
      if (waivers.ok) expect(waivers.records).toEqual([]);
      const eventsPath = join(
        harness.checkout,
        `doc/changes/2026-11/2026-11-23--${VG_PROD_REF}--verify-gates-persistence/events.jsonl`,
      );
      if (existsSync(eventsPath)) {
        expect(readFileSync(eventsPath, "utf8")).not.toContain("gate.outcome");
      }
    } finally {
      harness.dispose();
    }
  }, 60_000);
});
