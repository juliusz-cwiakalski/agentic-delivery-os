/**
 * GH-568 data and contract acceptance — held landing budget and non-own CI
 * waiver (AC-13, AC-14; contract revision 17).
 *
 * The `data` and `contract` flags are active, so this suite is authored in
 * PH-01 before any coder phase. It compiles against the base tree through the
 * delivered config, command, fixture and production-composition seams and
 * loads the new domain/state surfaces dynamically: where the base tree lacks
 * a new export, flag, record kind or route, the behavioural assertions fail
 * red instead of the file failing to load.
 *
 * Acceptance coverage:
 *
 * 1. `merge.held-landing-budget` catalog/default 1800 seconds and invalid
 *    negative/non-finite refusal (`config.value.invalid`).
 * 2. Closed contract data: CI failure classes, held-landing schema and key
 *    prefix, evidence/request caps, refresh cache window, retro episode cap
 *    and routed-kind/change-shard counts.
 * 3. Pure CI failure classifier vectors with precedence infrastructure >
 *    systemic > flaky > own, including episode-level flaky.
 * 4. Command-level held landing through `verify gates` at the pr state:
 *    first red anchors heldSince, unchanged red appends nothing inside the
 *    refresh cache window, budget wake appends exactly one deterministic
 *    owner-audience decision-needed question with three ordered options,
 *    repeat wake appends none, green clears once, earlier workflow state
 *    records nothing, and workflow start_failure records
 *    `workflow-start:<name>` with class infrastructure.
 * 5. `merge --waive ci-green` refusal of own, missing fix ticket and empty
 *    reason, dry-run no listing/no record/no landing, failed listing leaves
 *    no record and no landing, and non-dry-run systemic authorization writes
 *    one bounded fix-ticket comment before the waiver record and landing.
 * 6. Board HELD section ordering/projection and lanes `held` state, counts
 *    and bounded block with delivered precedence.
 * 7. Retro report `--level window` heldLandings listing (open age, newest
 *    sequence, sort, cap) while `retro collect --level window` keeps the
 *    owning-story refusal and change report keeps its four keys.
 * 8. AC-14 concurrency rehearsals: concurrent held/wake evaluations yield
 *    one current held state and one deterministic wake question; concurrent
 *    authorized CI waiver runs yield one listing comment and one waiver
 *    record with no duplicate, torn or partial record.
 */
import { describe, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { createLanesCommandDefinition } from "../../packages/cli/src/commands/lanes";
import { createMergeCommandRuntime } from "../../packages/cli/src/edge";
import { projectBoard, renderBoardHuman } from "../../packages/core/src/domain/owner-gate-sla";
import { foldLanes } from "../../packages/core/src/domain/queue-lanes";
import { PRODUCTION_CATALOG, resolveConfig } from "../../packages/core/src/index";
import {
  appendMergeGateVerification,
  appendPhaseTransition,
  readMergeGateVerifications,
  readMergeHeldLandings,
  readMergeWaivers,
} from "../../packages/core/src/state/index";
import { shippedPolicy } from "../fixtures/board/matrix";
import { allFourRepository } from "../fixtures/board/sections";
import { createParityHarness } from "../fixtures/dispatch/parity/harness";
import { verificationRecord } from "../fixtures/merge/harness";
import {
  createMergeProductionHarness,
  MERGE_PROD_BASE,
  MERGE_PROD_REF,
  type MergeProductionHarness,
  type MergeProviderReply,
} from "../fixtures/merge/production-composition";
import { laneFacts } from "../fixtures/queue/lanes/harness";
import { runProgram } from "../fixtures/queue-ready/harness";
import {
  createVerifyGatesProductionHarness,
  VG_PROD_DEFAULT_CONTRACT_YAML,
  type VerifyGatesProductionHarness,
  VG_PROD_JOBS,
  VG_PROD_REF,
} from "../fixtures/verify-gates/production-composition";
import { git } from "../fixtures/projects/temp-repos";
import { SYNTHETIC_BRAND } from "../golden/helpers";

type JsonRecord = Record<string, unknown>;

const REF = "GH-568";
const PR_REF = VG_PROD_REF;
const HELD_PREFIX = "merge.held-landing:";
const HELD_SCHEMA = "delivery.merge.held-landing.v1";
const HELD_KIND = "merge.held-landing";
const QUESTION_KIND = "blocker.question";
const QUESTION_PREFIX = "blockers.questions:";
const MINUTE_MS = 60_000;
const BUDGET_MS = 1_800_000;
const WAIVE_FIX_REF = "GH-900";
const WAIVE_REASON = "non-own flake covered by tracked fix";
const WAIVE_PRINCIPAL = "reviewer-principal";

const isRecord = (value: unknown): value is JsonRecord =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const asRecord = (value: unknown): JsonRecord => (isRecord(value) ? value : {});

const moduleUrl = (relative: string): string => new URL(relative, import.meta.url).href;

const loadModule = async (relative: string): Promise<JsonRecord> => {
  try {
    const loaded: unknown = await import(moduleUrl(relative));
    return isRecord(loaded) ? loaded : {};
  } catch {
    return {};
  }
};

const contractModule = async (): Promise<JsonRecord> => {
  const contracts = await loadModule("../../packages/core/src/contracts/index.ts");
  const root = await loadModule("../../packages/core/src/index.ts");
  return { ...contracts, ...root };
};

const domainHeldModule = async (): Promise<JsonRecord> =>
  await loadModule("../../packages/core/src/domain/merge-held-landing.ts");

const requireExport = (mod: JsonRecord, names: readonly string[], label: string): unknown => {
  for (const name of names) {
    if (mod[name] !== undefined) return mod[name];
  }
  throw new Error(`${label} is not exported (expected one of: ${names.join(", ")})`);
};

const asNumber = (value: unknown): number | undefined =>
  typeof value === "number" ? value : undefined;

const asString = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;

// ---------------------------------------------------------------------------
// Shared record / store helpers.
// ---------------------------------------------------------------------------

const readPayloads = (
  store: { readRecords: (prefix?: string) => unknown },
  prefix: string,
  kind: string,
): JsonRecord[] => {
  const result = store.readRecords(prefix) as {
    readonly ok?: boolean;
    readonly value?: { readonly records?: readonly JsonRecord[] };
    readonly error?: unknown;
  };
  if (result.ok !== true) {
    throw new Error(`store read for ${prefix} refused: ${JSON.stringify(result.error ?? result)}`);
  }
  const records = result.value?.records ?? [];
  return records
    .filter((record) => record.kind === kind || isRecord(record.payload))
    .map((record) => {
      const payload = record.payload;
      return isRecord(payload) ? payload : record;
    })
    .filter((payload) => {
      if (kind === HELD_KIND && payload.schema === HELD_SCHEMA) return true;
      if (kind === QUESTION_KIND && payload.type !== undefined) return true;
      return kind !== HELD_KIND && kind !== QUESTION_KIND;
    });
};

const fixtureContractText = (ref: string): string =>
  [
    'schemaVersion: "change.contract.v1"',
    `changeRef: "${ref}"`,
    "revision: 1",
    'generatedBy: "contract set@0.1.0"',
    `title: "Acceptance fixture ${ref}"`,
    'kind: "feature"',
    "milestone: none",
    "goal:",
    '  statement: "Acceptance fixture over the delivered production composition."',
    "  docs: none",
    "  scope:",
    "    in:",
    '      - "One acceptance fixture."',
    "    interfaces: []",
    "  nonGoals: []",
    "criteria:",
    '  - { id: "AC-01", type: "property", statement: "The fixture parses." }',
    "facts: []",
    "decisions:",
    "  taken: []",
    "  openQuestions: []",
    "proofs:",
    "  obligations: []",
    "  tests: []",
    "work:",
    "  phases:",
    '    - id: "PH-01"',
    '      title: "Fixture phase"',
    '      goal: "One fixture phase."',
    '      criteria: ["AC-01"]',
    "      paths:",
    '        - "tests/fixtures/contract/valid/minimal.yaml"',
    "      steps:",
    '        - id: "PH-01-S01"',
    '          action: "Assert the fixture parses."',
    '          verify: [{ gate: "bun test" }]',
    '      verify: [{ gate: "bun test" }]',
    "      dependsOn: []",
    "      handover:",
    "        required: false",
    "        nextInputs: []",
    "flags:",
    "  active: []",
    "  removed: []",
    "  risks: []",
    "notes:",
    '  - { name: "reader", readBy: ["coder"], text: "Acceptance fixture note." }',
    "",
  ].join("\n");

const writeFixtureContract = (input: {
  readonly root: string;
  readonly folder: string;
  readonly ref: string;
}): void => {
  const folder = join(input.root, input.folder);
  mkdirSync(folder, { recursive: true });
  writeFileSync(
    join(folder, `chg-${input.ref}-contract.yaml`),
    fixtureContractText(input.ref),
    "utf8",
  );
};

const seedPrState = (
  store: {
    acquireFence: (
      token: string,
      workItemRef?: string,
    ) => {
      readonly ok?: boolean;
      readonly value?: { readonly handle?: unknown };
      readonly error?: unknown;
    };
    releaseFence: (handle: unknown) => unknown;
  },
  ref: string,
  baseMs: number,
): void => {
  const states = [
    "intake",
    "contract",
    "preflight",
    "pre_code_read",
    "delivery",
    "review",
    "gates",
    "dod",
    "pr",
  ] as const;
  for (let index = 0; index < states.length; index += 1) {
    const state = states[index] as string;
    const appended = appendPhaseTransition(store as never, {
      changeRef: ref,
      phaseId: state,
      operation: "complete",
      timestamp: new Date(baseMs + index * 1000).toISOString(),
      fenceToken: `acceptance-pr-state-${ref}-${String(index)}`,
    });
    if (!appended.ok) {
      throw new Error(`pr transition seed refused: ${appended.error.code}`);
    }
  }
};

const heldPayload = (overrides: JsonRecord): JsonRecord => ({
  schema: HELD_SCHEMA,
  changeRef: REF,
  headSha: "a".repeat(40),
  heldSince: "2026-12-16T10:00:00.000Z",
  observedAt: "2026-12-16T10:00:00.000Z",
  ageMs: 0,
  budgetSeconds: 1800,
  status: "held",
  failureClass: "own",
  classificationBasis: "observed",
  failingChecks: ["CI / test"],
  recordedAt: "2026-12-16T10:00:00.000Z",
  ...overrides,
});

const seedHeldRecord = (
  store: {
    acquireFence: (
      token: string,
      workItemRef?: string,
    ) => {
      readonly ok?: boolean;
      readonly value?: { readonly handle?: unknown };
      readonly error?: unknown;
    };
    releaseFence: (handle: unknown) => unknown;
    append: (
      handle: unknown,
      request: JsonRecord,
    ) => {
      readonly ok?: boolean;
      readonly error?: unknown;
    };
  },
  record: JsonRecord,
  token: string,
): void => {
  const changeRef = asString(record.changeRef) ?? REF;
  const acquired = store.acquireFence(token, changeRef);
  if (acquired.ok !== true || acquired.value?.handle === undefined) {
    throw new Error(`held seed fence refused: ${JSON.stringify(acquired.error ?? acquired)}`);
  }
  try {
    const appended = store.append(acquired.value.handle, {
      kind: HELD_KIND,
      recordKey: `${HELD_PREFIX}${changeRef}`,
      payload: record,
      workItemRef: changeRef,
    });
    if (appended.ok !== true) {
      throw new Error(`held seed append refused: ${JSON.stringify(appended.error ?? appended)}`);
    }
  } finally {
    store.releaseFence(acquired.value.handle);
  }
};

const questionPayloads = (harness: VerifyGatesProductionHarness): JsonRecord[] =>
  readPayloads(harness.store as never, QUESTION_PREFIX, QUESTION_KIND);

const heldPayloads = (store: unknown): JsonRecord[] =>
  readPayloads(store as never, HELD_PREFIX, HELD_KIND);

// ---------------------------------------------------------------------------
// Production provider reply fixtures (synthetic GitHub transport).
// ---------------------------------------------------------------------------

type ReplyMode = {
  readonly headSha: string;
  readonly failing: boolean;
  readonly failingCheckName: string;
  readonly baseFailsSameName: boolean;
  readonly startupFailure: boolean;
  readonly rerunFlaky: boolean;
  readonly commentStatus: number;
};

const checkRunsBody = (names: readonly string[], conclusion: "success" | "failure") => ({
  check_runs: names.map((name, index) => ({
    id: 7001 + index,
    name,
    status: "completed",
    conclusion,
  })),
});

type ReplyResult = { readonly status: number; readonly body: unknown } | { readonly throw: true };

const ghReply =
  (mode: ReplyMode, fallback?: (url: string) => ReplyResult): ((url: string) => ReplyResult) =>
  (url) => {
    const respond = (status: number, body: unknown): ReplyResult => ({ status, body });
    if (url.includes("/actions/runs")) {
      const path = url.split("?")[0] ?? url;
      if (mode.startupFailure) {
        const run = {
          id: 900,
          name: "CI",
          workflow_id: 1,
          head_sha: mode.headSha,
          run_attempt: 1,
          status: "completed",
          conclusion: "startup_failure",
          event: "push",
          created_at: "2026-12-16T10:00:00Z",
          updated_at: "2026-12-16T10:01:00Z",
        };
        if (
          /\/actions\/runs\/\d+\/attempts\/\d+\/jobs$/u.test(path) ||
          /\/actions\/runs\/\d+\/jobs$/u.test(path)
        ) {
          return respond(200, { total_count: 0, jobs: [] });
        }
        if (/\/actions\/runs\/\d+\/attempts$/u.test(path)) {
          return respond(200, { total_count: 1, workflow_runs: [run] });
        }
        return respond(200, { total_count: 1, workflow_runs: [run] });
      }
      if (mode.rerunFlaky) {
        const run = {
          id: 800,
          name: "CI",
          workflow_id: 1,
          head_sha: mode.headSha,
          run_attempt: 2,
          status: "completed",
          conclusion: "failure",
          event: "push",
          created_at: "2026-12-16T10:00:00Z",
          updated_at: "2026-12-16T10:05:00Z",
        };
        const attemptJob = (attempt: number, conclusion: "failure" | "success") => ({
          id: 100 + attempt,
          run_id: 800,
          run_attempt: attempt,
          name: "CI / test",
          status: "completed",
          conclusion,
        });
        const jobsMatch = /\/actions\/runs\/\d+\/attempts\/(\d+)\/jobs$/u.exec(path);
        if (jobsMatch !== null) {
          const attempt = Number(jobsMatch[1]);
          return respond(200, {
            total_count: 1,
            jobs: [attemptJob(attempt, attempt === 1 ? "failure" : "success")],
          });
        }
        if (/\/actions\/runs\/\d+\/jobs$/u.test(path)) {
          return respond(200, { total_count: 1, jobs: [attemptJob(1, "failure")] });
        }
        if (/\/actions\/runs\/\d+\/attempts$/u.test(path)) {
          return respond(200, {
            total_count: 2,
            workflow_runs: [
              { ...run, run_attempt: 2, conclusion: "failure" },
              { ...run, run_attempt: 1, conclusion: "success" },
            ],
          });
        }
        return respond(200, { total_count: 1, workflow_runs: [run] });
      }
      return respond(200, { total_count: 0, workflow_runs: [] });
    }
    if (url.includes("/issues/") && url.includes("/comments")) {
      if (mode.commentStatus >= 400) {
        return respond(mode.commentStatus, { message: "synthetic comment write failure" });
      }
      return respond(201, { id: 501, body: "listing" });
    }
    if (url.includes("/check-runs")) {
      if (url.includes(mode.headSha)) {
        if (!mode.failing) {
          return respond(200, checkRunsBody(VG_PROD_JOBS, "success"));
        }
        return respond(200, {
          check_runs: [
            { id: 7101, name: mode.failingCheckName, status: "completed", conclusion: "failure" },
            { id: 7102, name: "CI / lint", status: "completed", conclusion: "success" },
          ],
        });
      }
      if (mode.baseFailsSameName) {
        return respond(200, {
          check_runs: [
            { id: 7201, name: mode.failingCheckName, status: "completed", conclusion: "failure" },
            { id: 7202, name: "CI / lint", status: "completed", conclusion: "success" },
          ],
        });
      }
      return respond(200, checkRunsBody(VG_PROD_JOBS, "success"));
    }
    if (url.includes("/commits/") && !url.includes("/check-runs")) {
      return respond(200, { sha: "b".repeat(40) });
    }
    if (url.includes("/git/ref") || url.includes("/branches/")) {
      return respond(200, {
        ref: `refs/heads/${MERGE_PROD_BASE}`,
        object: { sha: "b".repeat(40) },
      });
    }
    if (fallback !== undefined) {
      const result = fallback(url);
      return "throw" in result ? result : { status: result.status, body: result.body };
    }
    return respond(404, {});
  };

const heldReplyMode = (
  harness: VerifyGatesProductionHarness,
  overrides: Partial<ReplyMode> = {},
): ReplyMode => ({
  headSha: harness.headSha,
  failing: true,
  failingCheckName: "CI / test",
  baseFailsSameName: false,
  startupFailure: false,
  rerunFlaky: false,
  commentStatus: 201,
  ...overrides,
});

// ---------------------------------------------------------------------------
// AC-01 / AC-10 — configuration and closed contract data.
// ---------------------------------------------------------------------------

describe("AC-13 held landing budget configuration and closed data", () => {
  test("merge.held-landing-budget is catalogued, defaults to 1800 seconds, and refuses negative/non-finite values", async () => {
    expect(JSON.stringify(PRODUCTION_CATALOG)).toContain("held-landing-budget");
    const resolved = resolveConfig();
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    const merge = asRecord(resolved.value.values.merge);
    expect(merge["held-landing-budget"]).toBe(1800);

    for (const invalid of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
      const runtime = createMergeCommandRuntime({
        values: () => ({ merge: { "held-landing-budget": invalid } }),
      } as never);
      const read = runtime.readConfig("GH-301");
      expect(read.ok, String(invalid)).toBe(false);
      if (read.ok) continue;
      expect(read.code).toBe("config.value.invalid");
    }
  }, 30_000);

  test("the closed failure classes, caps, record constants and routed counts are declared", async () => {
    const contracts = await contractModule();
    expect(requireExport(contracts, ["CI_FAILURE_CLASSES"], "CI_FAILURE_CLASSES")).toEqual([
      "own",
      "systemic",
      "flaky",
      "infrastructure",
    ]);
    expect(
      requireExport(contracts, ["MERGE_HELD_LANDING_SCHEMA"], "MERGE_HELD_LANDING_SCHEMA"),
    ).toBe(HELD_SCHEMA);
    expect(
      asNumber(
        requireExport(contracts, ["MERGE_EVIDENCE_MAX_REQUESTS"], "MERGE_EVIDENCE_MAX_REQUESTS"),
      ),
    ).toBe(16);
    expect(
      asNumber(
        requireExport(contracts, ["CI_EVIDENCE_PEER_PR_LIMIT"], "CI_EVIDENCE_PEER_PR_LIMIT"),
      ),
    ).toBe(3);
    expect(
      asNumber(
        requireExport(
          contracts,
          ["MERGE_EVIDENCE_WORKFLOW_RUN_LIMIT"],
          "MERGE_EVIDENCE_WORKFLOW_RUN_LIMIT",
        ),
      ),
    ).toBe(10);
    expect(
      asNumber(
        requireExport(contracts, ["MERGE_EVIDENCE_ATTEMPT_LIMIT"], "MERGE_EVIDENCE_ATTEMPT_LIMIT"),
      ),
    ).toBe(5);
    expect(
      asNumber(requireExport(contracts, ["HELD_EVIDENCE_REFRESH_MS"], "HELD_EVIDENCE_REFRESH_MS")),
    ).toBe(300_000);
    expect(
      asNumber(requireExport(contracts, ["RETRO_MAX_HELD_EPISODES"], "RETRO_MAX_HELD_EPISODES")),
    ).toBe(100);
    const routed = requireExport(contracts, ["STATE_ROUTED_KIND_COUNT"], "STATE_ROUTED_KIND_COUNT");
    expect(routed).toBe(64);
    const changeKinds = requireExport(
      contracts,
      ["STATE_CHANGE_SHARD_KINDS"],
      "STATE_CHANGE_SHARD_KINDS",
    );
    expect(Array.isArray(changeKinds)).toBe(true);
    if (Array.isArray(changeKinds)) {
      expect(changeKinds.length).toBe(16);
      expect(changeKinds).toContain(HELD_KIND);
    }
    const allWaiverRefusalTokens = [
      "own-failure-class",
      "fix-ticket-required",
      "reason-required",
      "fix-ticket-listing-unsupported",
    ];
    const refusalModule = await loadModule("../../packages/core/src/contracts/merge.ts");
    for (const token of allWaiverRefusalTokens) {
      expect(JSON.stringify(refusalModule), token).toContain(token);
    }
  }, 30_000);

  test("the pure CI failure classifier returns every declared class and basis vector with declared precedence", async () => {
    const domain = await domainHeldModule();
    const baseBundle = (bundle: JsonRecord): JsonRecord => ({
      failingChecks: ["CI / test"],
      sameFailuresOnIntegrationBranch: [],
      sameFailuresOnOtherOpenPrs: [],
      rerunPassedChecks: [],
      workflowStartFailed: false,
      ...bundle,
    });
    const normalizeAnswer = (
      answer: unknown,
    ): { readonly failureClass: string | undefined; readonly basis: string | undefined } => {
      if (typeof answer === "string") return { failureClass: answer, basis: "observed" };
      const record = asRecord(answer);
      return {
        failureClass: asString(record.failureClass ?? record.class ?? record.classification),
        basis: asString(record.basis ?? record.classificationBasis ?? record.reason),
      };
    };
    const candidates = Object.entries(domain).filter(
      ([name, value]) => typeof value === "function" && /classif/i.test(name),
    );
    let classify: ((bundle: JsonRecord) => unknown) | undefined;
    for (const [, candidate] of candidates) {
      const fn = candidate as (bundle: JsonRecord) => unknown;
      try {
        if (normalizeAnswer(fn(baseBundle({}))).failureClass === "own") {
          classify = fn;
          break;
        }
      } catch {
        // Not the classifier entry point; try the next matching export.
      }
    }
    if (classify === undefined) {
      throw new Error(
        "packages/core/src/domain/merge-held-landing.ts must export the pure CI failure classifier",
      );
    }
    const normalized = (
      bundle: JsonRecord,
    ): { readonly failureClass: string | undefined; readonly basis: string | undefined } => {
      const answer = classify(baseBundle(bundle));
      if (typeof answer === "string") return { failureClass: answer, basis: "observed" };
      return normalizeAnswer(answer);
    };
    expect(normalized({})).toMatchObject({ failureClass: "own", basis: "observed" });
    expect(normalized({ sameFailuresOnIntegrationBranch: ["CI / test"] })).toMatchObject({
      failureClass: "systemic",
      basis: "observed",
    });
    expect(normalized({ sameFailuresOnOtherOpenPrs: ["CI / test"] })).toMatchObject({
      failureClass: "systemic",
      basis: "observed",
    });
    // Episode-level flaky: a still-red episode whose rerun-passed check name
    // differs from the currently failing check name is still flaky.
    expect(
      normalized({
        failingChecks: ["CI / test"],
        rerunPassedChecks: ["CI / lint"],
      }),
    ).toMatchObject({ failureClass: "flaky", basis: "observed" });
    // Infrastructure precedes systemic and flaky precedence.
    expect(
      normalized({
        workflowStartFailed: true,
        sameFailuresOnIntegrationBranch: ["CI / test"],
        rerunPassedChecks: ["CI / lint"],
      }),
    ).toMatchObject({ failureClass: "infrastructure", basis: "observed" });
    // Systemic precedes flaky.
    expect(
      normalized({
        sameFailuresOnIntegrationBranch: ["CI / test"],
        rerunPassedChecks: ["CI / lint"],
      }),
    ).toMatchObject({ failureClass: "systemic", basis: "observed" });
  }, 30_000);
});

// ---------------------------------------------------------------------------
// AC-01 / AC-07 — command-level held lifecycle and budget wake.
// ---------------------------------------------------------------------------

describe("AC-13 held landing lifecycle and once-only budget wake through verify gates", () => {
  test("first red anchors heldSince, cache window appends nothing, at-budget wakes once, green clears once, and questions surface on status/blockers/board", async () => {
    const harness = createVerifyGatesProductionHarness({ label: "gh568-held-lifecycle" });
    try {
      const startMs = Date.parse("2026-12-16T10:00:00.000Z");
      writeFixtureContract({
        root: harness.checkout,
        folder: "doc/changes/2026-11/2026-11-23--GH-388--verify-gates-persistence",
        ref: PR_REF,
      });
      seedPrState(harness.store as never, PR_REF, startMs - 60_000);
      let mode = heldReplyMode(harness);
      harness.setReply(ghReply(mode, harness.defaultReply));

      // First observed red at T0: one held record anchored at heldSince.
      harness.setClock(() => new Date(startMs).toISOString());
      const beforeFirstRun = harness.transportRequests.length;
      await harness.run(["verify", "gates", PR_REF, "--json"]);
      const firstRunRequests = harness.transportRequests.slice(beforeFirstRun);
      const firstRunWorkflowRequests = firstRunRequests.filter((request) =>
        request.url.includes("/actions/runs"),
      );
      expect(firstRunWorkflowRequests.length).toBeGreaterThanOrEqual(1);
      expect(firstRunWorkflowRequests.length).toBeLessThanOrEqual(9);
      const first = heldPayloads(harness.store);
      expect(first.length).toBeGreaterThanOrEqual(1);
      const latestFirst = first.at(-1) ?? {};
      expect(latestFirst.schema).toBe(HELD_SCHEMA);
      expect(latestFirst.changeRef).toBe(PR_REF);
      expect(latestFirst.headSha).toBe(harness.headSha);
      expect(latestFirst.heldSince).toBe(new Date(startMs).toISOString());
      expect(latestFirst.status).toBe("held");
      expect(latestFirst.failureClass).toBe("own");
      expect(latestFirst.failingChecks).toContain("CI / test");
      expect(questionPayloads(harness)).toHaveLength(0);
      const countAfterFirst = first.length;

      // Unchanged red at the same head inside HELD_EVIDENCE_REFRESH_MS: no append
      // and the same-head cache suppresses evaluator evidence HTTP reads.
      harness.setClock(() => new Date(startMs + MINUTE_MS).toISOString());
      const beforeSecondRun = harness.transportRequests.length;
      await harness.run(["verify", "gates", PR_REF, "--json"]);
      const secondRunRequests = harness.transportRequests.slice(beforeSecondRun);
      expect(
        secondRunRequests.filter((request) => request.url.includes("/actions/runs")),
      ).toHaveLength(0);
      expect(heldPayloads(harness.store).length).toBe(countAfterFirst);

      // At the >= budget boundary: one deterministic owner decision-needed wake.
      const budgetMs = startMs + BUDGET_MS;
      harness.setClock(() => new Date(budgetMs).toISOString());
      await harness.run(["verify", "gates", PR_REF, "--json"]);
      const questions = questionPayloads(harness);
      expect(questions).toHaveLength(1);
      const question = questions[0] ?? {};
      const expectedId = `q-held-${PR_REF}-${harness.headSha.slice(0, 12)}`;
      expect(question.id).toBe(expectedId);
      expect(question.type).toBe("decision-needed");
      expect(question.audience).toBe("owner");
      const questionText = String(question.question ?? "");
      expect(questionText.length).toBeLessThanOrEqual(120);
      expect(questionText).toContain(PR_REF);
      expect(Array.isArray(question.options)).toBe(true);
      const options = (question.options as readonly unknown[]).map((value) =>
        typeof value === "string" ? value : JSON.stringify(value),
      );
      expect(options).toHaveLength(3);
      expect(options[0]?.toLowerCase()).toContain("resume");
      expect(options[1]?.toLowerCase()).toContain("waive");
      expect(options[2]?.toLowerCase()).toContain("wait");
      for (const option of options) expect(option.length).toBeLessThanOrEqual(60);
      const latestAtBudget = heldPayloads(harness.store).at(-1) ?? {};
      const wake = asRecord(latestAtBudget.wake ?? latestAtBudget);
      expect(wake.questionId ?? latestAtBudget.wakeQuestionId).toBe(expectedId);
      const wokenAt = wake.wokenAt !== undefined ? wake.wokenAt : latestAtBudget.wokenAt;
      expect(typeof wokenAt).toBe("string");

      // Repeat at/after budget appends no second question.
      harness.setClock(() => new Date(budgetMs + MINUTE_MS).toISOString());
      await harness.run(["verify", "gates", PR_REF, "--json"]);
      expect(questionPayloads(harness)).toHaveLength(1);

      // The owner ask surfaces once on blockers list and board ASKS via the
      // composed read-only surfaces (no evaluator write from a read-only read).
      const blockersRun = await harness.run(["blockers", "list", PR_REF, "--json"]);
      expect(blockersRun.exitCode, blockersRun.stderr).toBe(0);
      expect(blockersRun.stdout).toContain(expectedId);
      const boardRun = await harness.run(["board", "--json"]);
      expect(boardRun.exitCode, boardRun.stderr).toBe(0);
      expect(boardRun.stdout).toContain(expectedId);
      expect(boardRun.stdout).toContain("decision-needed");

      // Green observation clears once; a repeat green appends nothing further.
      mode = { ...mode, failing: false, startupFailure: false };
      harness.setReply(ghReply(mode, harness.defaultReply));
      const clearMs = budgetMs + 2 * MINUTE_MS;
      harness.setClock(() => new Date(clearMs).toISOString());
      await harness.run(["verify", "gates", PR_REF, "--json"]);
      const afterClear = heldPayloads(harness.store);
      const latestCleared = afterClear.at(-1) ?? {};
      expect(latestCleared.status).toBe("cleared");
      expect(latestCleared.headSha).toBe(harness.headSha);
      const countAfterClear = afterClear.length;
      harness.setClock(() => new Date(clearMs + MINUTE_MS).toISOString());
      await harness.run(["verify", "gates", PR_REF, "--json"]);
      expect(heldPayloads(harness.store).length).toBe(countAfterClear);
      expect(questionPayloads(harness)).toHaveLength(1);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("an earlier workflow state or unavailable CI evidence records no held state or wake", async () => {
    const harness = createVerifyGatesProductionHarness({ label: "gh568-held-ineligible" });
    try {
      writeFixtureContract({
        root: harness.checkout,
        folder: "doc/changes/2026-11/2026-11-23--GH-388--verify-gates-persistence",
        ref: PR_REF,
      });
      let mode = heldReplyMode(harness);
      harness.setReply(ghReply(mode, harness.defaultReply));
      harness.setClock(() => "2026-12-16T10:00:00.000Z");
      // No pr phase transition was seeded: the folded lifecycle is not pr.
      await harness.run(["verify", "gates", PR_REF, "--json"]);
      expect(heldPayloads(harness.store)).toHaveLength(0);
      expect(questionPayloads(harness)).toHaveLength(0);

      // At workflow state pr with an unavailable evidence source, the bundle is
      // incomplete (unavailable-own): nothing is appended and nothing clears.
      seedPrState(harness.store as never, PR_REF, Date.parse("2026-12-16T09:59:00.000Z"));
      mode = heldReplyMode(harness);
      harness.setReply((url) => {
        if (url.includes("/actions/runs")) return { status: 503, body: { message: "unavailable" } };
        return ghReply(mode, harness.defaultReply)(url);
      });
      await harness.run(["verify", "gates", PR_REF, "--json"]);
      expect(heldPayloads(harness.store)).toHaveLength(0);
      expect(questionPayloads(harness)).toHaveLength(0);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("a workflow start_failure records workflow-start:<name> with class infrastructure", async () => {
    const harness = createVerifyGatesProductionHarness({ label: "gh568-held-startup" });
    try {
      const startMs = Date.parse("2026-12-16T10:00:00.000Z");
      writeFixtureContract({
        root: harness.checkout,
        folder: "doc/changes/2026-11/2026-11-23--GH-388--verify-gates-persistence",
        ref: PR_REF,
      });
      seedPrState(harness.store as never, PR_REF, startMs - 60_000);
      const mode = heldReplyMode(harness, { failing: false, startupFailure: true });
      harness.setReply(ghReply(mode, harness.defaultReply));
      harness.setClock(() => new Date(startMs).toISOString());
      await harness.run(["verify", "gates", PR_REF, "--json"]);
      const records = heldPayloads(harness.store);
      expect(records.length).toBeGreaterThanOrEqual(1);
      const latest = records.at(-1) ?? {};
      expect(latest.failureClass).toBe("infrastructure");
      const checks = latest.failingChecks;
      expect(Array.isArray(checks)).toBe(true);
      if (Array.isArray(checks)) {
        expect(checks.some((name) => String(name).startsWith("workflow-start:"))).toBe(true);
      }
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

// ---------------------------------------------------------------------------
// AC-07 / AC-13 — PR-tail push bounded CI/budget wait, no supervisor.
// ---------------------------------------------------------------------------

const parityPushConfig = (checkout: string, brandDirectory: string): void => {
  const path = join(checkout, brandDirectory, "config.yaml");
  const current = readFileSync(path, "utf8");
  const rewritten = current.replace(
    /lane:\n {2}disable-worktrees: true\n/u,
    [
      "lane:",
      "  disable-worktrees: true",
      "  ci-wait: 0",
      "merge:",
      "  held-landing-budget: 0",
      "",
    ].join("\n"),
  );
  writeFileSync(path, rewritten, "utf8");
};

type PushProviderMode = {
  readonly headSha: string;
  readonly state: "failing" | "pending";
};

const pushProviderTransport = (mode: PushProviderMode) => ({
  send: async (request: { readonly url: string; readonly method: string }) => {
    const url = request.url;
    const respond = (status: number, body: unknown) => ({ status, body });
    if (url.includes("/actions/runs")) {
      const path = url.split("?")[0] ?? url;
      if (
        /\/actions\/runs\/\d+\/attempts\/\d+\/jobs$/u.test(path) ||
        /\/actions\/runs\/\d+\/jobs$/u.test(path)
      ) {
        return respond(200, { total_count: 0, jobs: [] });
      }
      if (/\/actions\/runs\/\d+\/attempts$/u.test(path)) {
        return respond(200, { total_count: 0, workflow_runs: [] });
      }
      return respond(200, { total_count: 0, workflow_runs: [] });
    }
    if (url.includes("/check-runs")) {
      if (url.includes(mode.headSha)) {
        const runs =
          mode.state === "pending"
            ? [{ id: 8301, name: "CI / test", status: "in_progress", conclusion: null }]
            : [
                {
                  id: 8301,
                  name: "CI / test",
                  status: "completed",
                  conclusion: "failure",
                },
              ];
        return respond(200, { check_runs: runs });
      }
      return respond(200, checkRunsBody(VG_PROD_JOBS, "success"));
    }
    if (url.includes("/issues/")) {
      const number = Number(/\/issues\/(\d+)/u.exec(url)?.[1] ?? 347);
      return respond(200, {
        number,
        title: "Parity held tail",
        state: "open",
        labels: [],
        updated_at: "2026-11-19T00:00:00Z",
      });
    }
    if (url.includes("/pulls?")) {
      return respond(200, [
        {
          number: 347,
          state: "open",
          head: { ref: "feat/GH-347/parity", sha: mode.headSha },
          base: { ref: "main-tools" },
          commits: 1,
          changed_files: 1,
        },
      ]);
    }
    if (url.includes("/pulls/")) {
      return respond(200, {
        number: 347,
        state: "open",
        draft: false,
        head: { ref: "feat/GH-347/parity", sha: mode.headSha },
        base: { ref: "main-tools" },
        commits: 1,
        changed_files: 1,
        mergeable: true,
        mergeable_state: "clean",
      });
    }
    if (url.includes("/commits/")) return respond(200, { sha: "b".repeat(40) });
    if (url.includes("/git/ref") || url.includes("/branches/")) {
      return respond(200, { object: { sha: "b".repeat(40) } });
    }
    return respond(200, { items: [] });
  },
});

describe("AC-13 PR-tail push observes red and wakes in the same invocation without a supervisor", () => {
  test("a pushed PR-tail head with red CI appends held state and one wake question in the push invocation while keeping the pushed verdict", async () => {
    const headSha = "1".repeat(40);
    const harness = createParityHarness({
      label: "gh568-push-tail-red",
      ref: "GH-347",
      pmNotes: "complete",
      pmNotesBranch: "feat/GH-347/parity",
      localHead: headSha,
      transport: pushProviderTransport({ headSha, state: "failing" }),
      push: () => ({ stdout: "", stderr: "", status: 0, timedOut: false }),
    });
    try {
      writeFixtureContract({
        root: harness.checkout,
        folder: "doc/changes/2026-11/2026-11-19--GH-347--parity-fixture",
        ref: "GH-347",
      });
      parityPushConfig(harness.checkout, harness.brand.configDirectoryName);
      seedPrState(harness.store as never, "GH-347", harness.clock.nowMs() - 60_000);
      const run = await harness.run(["push", "GH-347", "--json"]);
      expect(run.exit, run.stderr).toBe(0);
      const data = asRecord(run.envelope?.data);
      const lanePush = asRecord(data.lanePush);
      expect(lanePush.verdict).toBe("pushed");
      expect(lanePush.head).toBe(headSha);
      expect(harness.guarded.pushes).toBe(1);
      // GH-659: zero waits and one bounded red observation.
      expect(harness.waits).toEqual([]);
      expect(asRecord(data.prOutcome)).toMatchObject({
        kind: "observed",
        head: headSha,
        status: "red",
      });
      const held = heldPayloads(harness.store);
      expect(held.length).toBeGreaterThanOrEqual(1);
      expect(held.at(-1)).toMatchObject({
        changeRef: "GH-347",
        headSha,
        status: "held",
        failureClass: "own",
      });
      const questions = readPayloads(harness.store as never, QUESTION_PREFIX, QUESTION_KIND);
      expect(questions).toHaveLength(1);
      expect(questions[0]?.id).toBe(`q-held-GH-347-${headSha.slice(0, 12)}`);
      expect(questions[0]?.audience).toBe("owner");
      expect(questions[0]?.type).toBe("decision-needed");
      // No supervisor/session spawn or loop cycle was needed for the wake.
      expect(harness.guarded.spawns).toBe(0);
      expect(harness.guarded.resumes).toBe(0);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("a non-terminal check-run page at the PR tail records no held state or wake and keeps the pushed verdict", async () => {
    const headSha = "2".repeat(40);
    const harness = createParityHarness({
      label: "gh568-push-tail-pending",
      ref: "GH-347",
      pmNotes: "complete",
      pmNotesBranch: "feat/GH-347/parity",
      localHead: headSha,
      transport: pushProviderTransport({ headSha, state: "pending" }),
      push: () => ({ stdout: "", stderr: "", status: 0, timedOut: false }),
    });
    try {
      writeFixtureContract({
        root: harness.checkout,
        folder: "doc/changes/2026-11/2026-11-19--GH-347--parity-fixture",
        ref: "GH-347",
      });
      parityPushConfig(harness.checkout, harness.brand.configDirectoryName);
      seedPrState(harness.store as never, "GH-347", harness.clock.nowMs() - 60_000);
      const run = await harness.run(["push", "GH-347", "--json"]);
      expect(run.exit, run.stderr).toBe(0);
      const data = asRecord(run.envelope?.data);
      const lanePush = asRecord(data.lanePush);
      expect(lanePush.verdict).toBe("pushed");
      expect(harness.guarded.pushes).toBe(1);
      // GH-659: zero waits and one bounded pending observation.
      expect(harness.waits).toEqual([]);
      expect(asRecord(data.prOutcome)).toMatchObject({
        kind: "observed",
        head: headSha,
        status: "pending",
      });
      expect(heldPayloads(harness.store)).toHaveLength(0);
      expect(readPayloads(harness.store as never, QUESTION_PREFIX, QUESTION_KIND)).toHaveLength(0);
      expect(harness.guarded.spawns).toBe(0);
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

// ---------------------------------------------------------------------------
// AC-05 / AC-06 — ci-green waiver refusal, authorization, listing, dry-run.
// ---------------------------------------------------------------------------

const seedCiFailureVerification = (harness: MergeProductionHarness, checkName: string): void => {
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
              names: [{ kind: "failed-jobs" as const, values: [checkName], omitted: 0 }],
              reasons: ["ci-failed" as const],
            },
          }
        : gate,
    ),
  };
  const appended = appendMergeGateVerification(harness.store as never, {
    record: record as never,
    fenceToken: "acceptance-seed-ci-failure",
  });
  if (!appended.ok) {
    throw new Error(`ci failure seed refused: ${appended.error.code}`);
  }
};

const mergeReplyMode = (harness: MergeProductionHarness): ReplyMode => ({
  headSha: harness.headSha,
  failing: true,
  failingCheckName: "CI / test",
  baseFailsSameName: false,
  startupFailure: false,
  rerunFlaky: false,
  commentStatus: 201,
});

const waiverArgs = (extra: readonly string[] = []): readonly string[] => [
  "merge",
  MERGE_PROD_REF,
  "--waive",
  "ci-green",
  "--waived-by",
  WAIVE_PRINCIPAL,
  "--waive-reason",
  WAIVE_REASON,
  "--waive-fix-ticket",
  WAIVE_FIX_REF,
  ...extra,
  "--json",
];

const commentRequests = (harness: MergeProductionHarness) =>
  harness.transportRequests.filter((request) => request.url.includes("/issues/900/comments"));

describe("AC-13 ci-green waiver authorization, refusal, listing and dry-run", () => {
  test("own failure, missing ticket, empty reason, dry-run, failed listing and authorization + ordering", async () => {
    const events: string[] = [];
    const wrappedStore = (store: {
      append: (handle: unknown, request: JsonRecord) => unknown;
    }) => ({
      ...store,
      append: (handle: unknown, request: JsonRecord) => {
        const kind = asString(request.kind) ?? "unknown";
        events.push(`append:${kind}`);
        return store.append(handle, request);
      },
    });
    const harness = createMergeProductionHarness({
      label: "gh568-waiver-ci",
      stateStoreWrap: wrappedStore as never,
    });
    try {
      seedCiFailureVerification(harness, "CI / test");
      const mode = mergeReplyMode(harness);
      let activeMode: ReplyMode = mode;
      const fallback = (url: string) => harness.defaultReply(url);
      const reply = (url: string): MergeProviderReply => {
        if (url.endsWith("/merge")) events.push("provider:land");
        if (url.includes("/issues/900/comments")) events.push("provider:comment");
        return ghReply(activeMode, fallback)(url) as MergeProviderReply;
      };
      harness.setReply(reply);
      events.length = 0;

      // Own class refusal: no waiver record, no listing comment, no landing.
      activeMode = { ...mode, baseFailsSameName: false, failingCheckName: "CI / unique-own" };
      harness.setClock(() => "2026-11-18T10:00:00.000Z");
      const own = await harness.run(waiverArgs());
      expect(own.exitCode).toBe(1);
      const ownError = asRecord(own.envelope?.error);
      expect(ownError.code).toBe("merge.waiver-unauthorized");
      expect(JSON.stringify(own.envelope?.error ?? "")).toContain("own-failure-class");
      expect(readMergeWaivers(harness.store as never, MERGE_PROD_REF)).toMatchObject({
        ok: true,
        records: [],
      });
      expect(harness.transportRequests.some((r) => r.url.includes("/issues/900/comments"))).toBe(
        false,
      );
      expect(harness.transportRequests.some((r) => r.url.endsWith("/merge"))).toBe(false);

      // Missing fix ticket refuses with fix-ticket-required.
      activeMode = { ...mode, baseFailsSameName: true };
      const noTicket = await harness.run([
        "merge",
        MERGE_PROD_REF,
        "--waive",
        "ci-green",
        "--waived-by",
        WAIVE_PRINCIPAL,
        "--waive-reason",
        WAIVE_REASON,
        "--json",
      ]);
      expect(noTicket.exitCode).toBe(1);
      expect(asRecord(noTicket.envelope?.error).code).toBe("merge.waiver-unauthorized");
      expect(JSON.stringify(noTicket.envelope?.error ?? "")).toContain("fix-ticket-required");
      expect(readMergeWaivers(harness.store as never, MERGE_PROD_REF)).toMatchObject({
        ok: true,
        records: [],
      });

      // Empty/whitespace reason refuses with reason-required.
      const noReason = await harness.run([
        "merge",
        MERGE_PROD_REF,
        "--waive",
        "ci-green",
        "--waived-by",
        WAIVE_PRINCIPAL,
        "--waive-reason",
        "   ",
        "--waive-fix-ticket",
        WAIVE_FIX_REF,
        "--json",
      ]);
      expect(noReason.exitCode).toBe(1);
      expect(asRecord(noReason.envelope?.error).code).toBe("merge.waiver-unauthorized");
      expect(JSON.stringify(noReason.envelope?.error ?? "")).toContain("reason-required");

      // Dry-run authorization writes no comment, no waiver record, no landing.
      const beforeDryRun = harness.transportRequests.length;
      const dry = await harness.run(waiverArgs(["--dry-run"]));
      expect(dry.exitCode, dry.stderr).toBe(0);
      const dryRequests = harness.transportRequests.slice(beforeDryRun);
      expect(dryRequests.some((r) => r.url.includes("/issues/900/comments"))).toBe(false);
      expect(dryRequests.some((r) => r.url.endsWith("/merge"))).toBe(false);
      expect(readMergeWaivers(harness.store as never, MERGE_PROD_REF)).toMatchObject({
        ok: true,
        records: [],
      });

      // Failed listing write leaves no waiver record and no landing.
      activeMode = { ...mode, baseFailsSameName: true, commentStatus: 500 };
      const beforeFailed = harness.transportRequests.length;
      const failed = await harness.run(waiverArgs());
      expect(failed.exitCode).not.toBe(0);
      expect(readMergeWaivers(harness.store as never, MERGE_PROD_REF)).toMatchObject({
        ok: true,
        records: [],
      });
      const failedRequests = harness.transportRequests.slice(beforeFailed);
      expect(failedRequests.some((r) => r.url.endsWith("/merge"))).toBe(false);

      // Authorized systemic waiver writes one bounded listing before the waiver
      // record and landing; the record carries the additive audited fields.
      activeMode = { ...mode, baseFailsSameName: true, commentStatus: 201 };
      events.length = 0;
      const ok = await harness.run(waiverArgs());
      expect(ok.exitCode, ok.stderr).toBe(0);
      const waiversRead = readMergeWaivers(harness.store as never, MERGE_PROD_REF);
      expect(waiversRead.ok).toBe(true);
      if (!waiversRead.ok) return;
      expect(waiversRead.records).toHaveLength(1);
      const waiver = asRecord(waiversRead.records[0]);
      expect(waiver.gateId).toBe("ci-green");
      expect(waiver.authorizer).toBe(WAIVE_PRINCIPAL);
      expect(waiver.reason).toBe(WAIVE_REASON);
      expect(waiver.failureClass).toBe("systemic");
      expect(waiver.fixTicket).toBe(WAIVE_FIX_REF);
      expect(waiver.checks).toContain("CI / test");
      expect(typeof waiver.authorizedAt).toBe("string");
      const posts = commentRequests(harness);
      expect(posts).toHaveLength(1);
      const post = posts[0] as { readonly method?: string; readonly body?: string } | undefined;
      expect(String(post?.method ?? "").toUpperCase()).toBe("POST");
      const commentBody = String(post?.body ?? "");
      for (const token of [
        MERGE_PROD_REF,
        WAIVE_PRINCIPAL,
        "systemic",
        "CI / test",
        WAIVE_FIX_REF,
        WAIVE_REASON,
      ]) {
        expect(commentBody, token).toContain(token);
      }
      expect(commentBody).toMatch(/2026-11-18T10:00:00/u);
      const commentIndex = events.indexOf("provider:comment");
      const waiverIndex = events.indexOf("append:merge.waiver");
      const landIndex = events.indexOf("provider:land");
      expect(commentIndex).toBeGreaterThanOrEqual(0);
      expect(waiverIndex).toBeGreaterThan(commentIndex);
      expect(landIndex).toBeGreaterThan(waiverIndex);
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

// ---------------------------------------------------------------------------
// AC-03 / AC-04 — board HELD and lanes held projections.
// ---------------------------------------------------------------------------

describe("AC-13 board HELD and lanes held projections", () => {
  test("board adds HELD immediately after LANES with its row fields, omission counter and unchanged delivered sections", () => {
    const nowMs = Date.parse("2026-11-06T12:00:00Z");
    const heldSince = new Date(nowMs - 120_000).toISOString();
    const row = {
      repository: "example-repository",
      ref: "GH-3001",
      changeRef: "GH-3001",
      state: "held",
      headSha: "c".repeat(40),
      heldSince,
      ageMs: 120_000,
      budgetSeconds: 1800,
      failingChecks: ["CI / test"],
      failureClass: "own",
      wakeQuestionId: "q-held-GH-3001-cccccccccccc",
      wake: { questionId: "q-held-GH-3001-cccccccccccc", wokenAt: heldSince },
      status: "held",
    };
    const repository = {
      ...allFourRepository(),
      decisions: [],
      held: [row],
      heldLandings: [row],
    } as never;
    const projected = projectBoard({
      audience: "owner",
      scope: "repository",
      selection: "current",
      omittedRepositories: 0,
      repositories: [repository],
      ownerHold: { active: false },
      policy: shippedPolicy(),
      nowMs,
      nowIso: new Date(nowMs).toISOString(),
    });
    const data = projected.data as unknown as JsonRecord;
    const held = data.held;
    expect(Array.isArray(held)).toBe(true);
    const heldRows = Array.isArray(held) ? (held as readonly JsonRecord[]) : [];
    expect(heldRows).toHaveLength(1);
    expect(heldRows[0]).toMatchObject({
      repository: "example-repository",
      ref: "GH-3001",
      state: "held",
      headSha: "c".repeat(40),
      heldSince,
      ageMs: 120_000,
      budgetSeconds: 1800,
      failureClass: "own",
      failingChecks: ["CI / test"],
      wakeQuestionId: "q-held-GH-3001-cccccccccccc",
    });
    expect(asRecord(data.omittedBySection).held).toBe(0);
    const human = renderBoardHuman(projected.data, SYNTHETIC_BRAND);
    const lines = human.split("\n");
    const labelIndex = (label: string) => lines.findIndex((line) => line.startsWith(label));
    const lanesIndex = labelIndex("LANES");
    const heldIndex = labelIndex("HELD");
    const gatesIndex = labelIndex("GATES");
    const asksIndex = labelIndex("ASKS");
    const actionsIndex = labelIndex("ACTIONS");
    const parkedIndex = labelIndex("PARKED");
    expect(lanesIndex).toBeGreaterThanOrEqual(0);
    expect(heldIndex).toBeGreaterThan(lanesIndex);
    expect(gatesIndex).toBeGreaterThan(heldIndex);
    expect(asksIndex).toBeGreaterThan(gatesIndex);
    expect(actionsIndex).toBeGreaterThan(asksIndex);
    expect(parkedIndex).toBeGreaterThan(actionsIndex);
    expect(human).toContain("GH-3001");
    expect(human).toContain("state=held");

    // A cleared/absent held list yields no row and keeps delivered sections.
    const cleared = projectBoard({
      audience: "owner",
      scope: "repository",
      selection: "current",
      omittedRepositories: 0,
      repositories: [{ ...allFourRepository(), decisions: [] } as never],
      ownerHold: { active: false },
      policy: shippedPolicy(),
      nowMs,
      nowIso: new Date(nowMs).toISOString(),
    });
    const clearedData = cleared.data as unknown as JsonRecord;
    expect(Array.isArray(clearedData.held) ? clearedData.held.length : 0).toBe(0);
    expect(asRecord(clearedData.omittedBySection).held).toBe(0);
  }, 30_000);

  test("lanes folds a held landing onto the lane row, counts.held, keeps delivered precedence and leaves queue-entry held/lease-held unchanged", async () => {
    const base = laneFacts();
    const { computeQueueSchedule } = await import(
      "../../packages/core/src/domain/queue-precedence"
    );
    // GH-323 is the close-item lane: merge-ready so a held record can override
    // it; GH-320 is delivering, GH-321 parked and GH-322 failed and all three
    // keep precedence over any held record for their ref.
    const facts = {
      ...base.facts,
      close: { ...base.facts.close, "GH-323": "merge-ready" as const },
    };
    const schedule = computeQueueSchedule(facts, { next: 20 });
    const heldRecord = heldPayload({
      changeRef: "GH-323",
      headSha: "d".repeat(40),
      heldSince: "2026-12-16T10:00:00.000Z",
      ageMs: 60_000,
      failingChecks: ["CI / test"],
      failureClass: "systemic",
      wake: { questionId: "q-held-GH-323-dddddddddddd", wokenAt: "2026-12-16T10:30:00.000Z" },
    });
    const records: readonly JsonRecord[] = [
      heldPayload({ changeRef: "GH-320", headSha: "a".repeat(40), failureClass: "flaky" }),
      heldPayload({ changeRef: "GH-321", headSha: "b".repeat(40), failureClass: "own" }),
      heldPayload({ changeRef: "GH-322", headSha: "c".repeat(40), failureClass: "infrastructure" }),
      heldRecord,
    ];
    const byRef: JsonRecord = {};
    const byRefWithRef: JsonRecord = {};
    const recordsWithRef: JsonRecord[] = [];
    for (const record of records) {
      const ref = String(record.changeRef);
      byRef[ref] = record;
      byRefWithRef[ref] = { ...record, ref };
      recordsWithRef.push({ ...record, ref });
    }
    const wrappedRecords = records.map((record) => ({ ref: record.changeRef, record }));
    const candidates: readonly (() => JsonRecord)[] = [
      () => ({ heldLandings: byRef }),
      () => ({ heldLandings: records }),
      () => ({ heldLandings: wrappedRecords }),
      () => ({ heldLandingsByRef: byRef }),
      () => ({ heldLandingsByLane: byRef }),
      () => ({ heldLandingByRef: byRef }),
      () => ({ heldLandingsByChangeRef: byRef }),
      () => ({ heldByRef: byRef }),
      () => ({ heldByRef: byRefWithRef }),
      () => ({ heldByLane: byRef }),
      () => ({ heldByChangeRef: byRef }),
      () => ({ held: byRef }),
      () => ({ held: records }),
      () => ({ heldRecords: records }),
      () => ({ heldRecords: recordsWithRef }),
      () => ({ heldLandingRecords: records }),
      () => ({ held: wrappedRecords }),
    ];
    let folded: ReturnType<typeof foldLanes> | undefined;
    let lane: JsonRecord | undefined;
    for (const candidate of candidates) {
      const input = {
        schedule,
        economics: base.economics,
        degraded: base.degraded,
        ...candidate(),
      };
      const data = foldLanes(input as never);
      const target = (data.lanes as unknown as readonly JsonRecord[]).find(
        (entry) => entry.ref === "GH-323",
      );
      if (target?.state === "held") {
        folded = data;
        lane = target;
        break;
      }
    }
    if (folded === undefined || lane === undefined) {
      throw new Error(
        "foldLanes did not project the held landing onto the lane row (expected a held join input)",
      );
    }
    expect(lane.state).toBe("held");
    const block = asRecord(lane.held);
    expect(block.headSha).toBe("d".repeat(40));
    expect(block.failingChecks).toEqual(["CI / test"]);
    expect(block.failureClass).toBe("systemic");
    expect(block.budgetSeconds).toBe(1800);
    expect(Number(block.ageMs ?? 0)).toBeGreaterThanOrEqual(0);
    expect(block.wakeQuestionId ?? asRecord(block.wake).questionId).toBe(
      "q-held-GH-323-dddddddddddd",
    );
    expect(asRecord(folded.counts).held).toBe(1);
    // Delivered precedence: delivering, parked and failed lanes keep their state
    // and only the held merge-ready lane counts in counts.held.
    const lanes = folded.lanes as unknown as readonly JsonRecord[];
    const stateOf = (ref: string) => lanes.find((entry) => entry.ref === ref)?.state;
    expect(stateOf("GH-320")).toBe("delivering");
    expect(stateOf("GH-321")).toBe("parked");
    expect(stateOf("GH-322")).toBe("failed");
    expect(stateOf("GH-323")).toBe("held");
    expect(asRecord(folded.counts).held).toBe(1);

    // lanes show carries state/held block; lanes list carries the same state
    // and count, and any held block it carries must be the recorded bounded
    // block rather than an invented one.
    const lanesDefinition = createLanesCommandDefinition({
      readLanes: () => ({ ok: true, data: folded as never }),
    } as never);
    const show = await runProgram(["lanes", "show", "GH-323", "--json"], {
      commands: { lanes: lanesDefinition } as never,
    });
    expect(show.exitCode).toBe(0);
    const showData = asRecord(JSON.parse(show.stdout).data);
    const showLane = asRecord((showData.lanes as readonly JsonRecord[])[0]);
    expect(showLane.state).toBe("held");
    expect(isRecord(showLane.held)).toBe(true);
    expect(asRecord(showData.counts).held).toBe(1);
    const list = await runProgram(["lanes", "list", "--json"], {
      commands: { lanes: lanesDefinition } as never,
    });
    expect(list.exitCode).toBe(0);
    const listData = asRecord(JSON.parse(list.stdout).data);
    const listLane = (listData.lanes as readonly JsonRecord[]).find(
      (entry) => entry.ref === "GH-323",
    );
    expect(listLane?.state).toBe("held");
    expect(asRecord(listData.counts).held).toBe(1);
    if (listLane?.held !== undefined) {
      const listBlock = asRecord(listLane.held);
      expect(listBlock.headSha).toBe("d".repeat(40));
      expect(listBlock.failingChecks).toEqual(["CI / test"]);
      expect(listBlock.failureClass).toBe("systemic");
      expect(listBlock.budgetSeconds).toBe(1800);
    }

    const contracts = await contractModule();
    const laneStates = requireExport(contracts, ["QUEUE_LANE_STATES"], "QUEUE_LANE_STATES");
    expect(Array.isArray(laneStates) && laneStates.includes("held")).toBe(true);
    const entryStates = requireExport(contracts, ["QUEUE_ENTRY_STATES"], "QUEUE_ENTRY_STATES");
    expect(Array.isArray(entryStates) && entryStates.includes("held")).toBe(true);
    const idleReasons = requireExport(
      contracts,
      ["QUEUE_LANE_IDLE_REASONS"],
      "QUEUE_LANE_IDLE_REASONS",
    );
    expect(Array.isArray(idleReasons) && idleReasons.includes("lease-held")).toBe(true);
  }, 30_000);
});

// ---------------------------------------------------------------------------
// AC-08 / AC-09 — retro window listing and collect/change boundaries.
// ---------------------------------------------------------------------------

describe("AC-13 retro window held-landings listing and level boundaries", () => {
  test("retro report --level window lists capped, sorted episodes with open/cleared ages; collect window refuses and change report keeps four keys", async () => {
    const harness = createVerifyGatesProductionHarness({ label: "gh568-retro-window" });
    try {
      const nowMs = Date.parse("2026-12-16T12:00:00.000Z");
      harness.setClock(() => new Date(nowMs).toISOString());
      const older = "2026-12-16T09:00:00.000Z";
      const newer = "2026-12-16T11:00:00.000Z";
      // Open episode at NEW-ref with newest sequence supplying wake reference.
      seedHeldRecord(
        harness.store as never,
        heldPayload({
          changeRef: "GH-700",
          headSha: "e".repeat(40),
          heldSince: newer,
          observedAt: newer,
          status: "held",
          failureClass: "flaky",
          failingChecks: ["CI / lint"],
          wake: { questionId: "q-held-GH-700-eeeeeeeeeeee", wokenAt: newer },
        }),
        "seed-held-1",
      );
      // Cleared episode at OLD-ref: the newest sequence record supplies its
      // cleared status and preserves its cleared-record ageMs.
      seedHeldRecord(
        harness.store as never,
        heldPayload({
          changeRef: "GH-701",
          headSha: "f".repeat(40),
          heldSince: older,
          observedAt: older,
          status: "held",
          failureClass: "own",
          failingChecks: ["CI / test"],
        }),
        "seed-held-2",
      );
      seedHeldRecord(
        harness.store as never,
        heldPayload({
          changeRef: "GH-701",
          headSha: "f".repeat(40),
          heldSince: older,
          observedAt: older,
          status: "cleared",
          ageMs: 123_000,
          failureClass: "own",
          failingChecks: ["CI / test"],
        }),
        "seed-held-3",
      );

      const report = await harness.run(["retro", "report", "--level", "window", "--json"]);
      expect(report.exitCode, report.stderr).toBe(0);
      const data = asRecord(report.envelope?.data);
      expect(data.level).toBe("window");
      const listed = data.heldLandings;
      expect(Array.isArray(listed)).toBe(true);
      const entries = Array.isArray(listed) ? (listed as readonly JsonRecord[]) : [];
      expect(entries).toHaveLength(2);
      expect(data.heldLandingsOmitted).toBe(0);
      // Newest heldSince first (GH-700 then GH-701).
      expect(entries[0]?.ref).toBe("GH-700");
      expect(entries[0]).toMatchObject({
        headSha: "e".repeat(40),
        heldSince: newer,
        ageMs: nowMs - Date.parse(newer),
        failureClass: "flaky",
        failingChecks: ["CI / lint"],
        status: "held",
        wakeQuestionId: "q-held-GH-700-eeeeeeeeeeee",
      });
      expect(entries[1]).toMatchObject({
        ref: "GH-701",
        headSha: "f".repeat(40),
        heldSince: older,
        ageMs: 123_000,
        failureClass: "own",
        failingChecks: ["CI / test"],
        status: "cleared",
      });
      expect(Object.keys(entries[1] ?? {})).not.toContain("wakeQuestionId");

      // Change report keeps exactly the four delivered keys (plus optional spend).
      const change = await harness.run(["retro", "report", "--level", "change", "--json"]);
      expect(change.exitCode, change.stderr).toBe(0);
      const changeData = asRecord(change.envelope?.data);
      const keys = Object.keys(changeData)
        .filter((key) => key !== "spend")
        .sort();
      expect(keys).toEqual(["evidenceRefs", "findings", "followThrough", "level"]);
      expect(changeData.level).toBe("change");

      // retro collect --level window still refuses input.value.rejected with the owning story hint.
      const collect = await harness.run(["retro", "collect", "--level", "window", "--json"]);
      expect(collect.exitCode).toBe(1);
      const err = asRecord(collect.envelope?.error);
      expect(err.code).toBe("input.value.rejected");
      expect(String(err.summary ?? "")).toContain("owning story");
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

// ---------------------------------------------------------------------------
// AC-14 — concurrency rehearsal, both halves end-to-end.
// ---------------------------------------------------------------------------

describe("AC-14 concurrent held/wake and CI waiver listing rehearsal", () => {
  test("concurrent held-landing evaluations and wake appends for one change/head yield one current held state and one wake question", async () => {
    const harness = createVerifyGatesProductionHarness({
      label: "gh568-ac14-held",
      configYaml: "merge:\n  held-landing-budget: 0\n",
    });
    try {
      const t0 = Date.parse("2026-12-16T10:00:00.000Z");
      writeFixtureContract({
        root: harness.checkout,
        folder: "doc/changes/2026-11/2026-11-23--GH-388--verify-gates-persistence",
        ref: PR_REF,
      });
      seedPrState(harness.store as never, PR_REF, t0 - 60_000);
      const mode = heldReplyMode(harness);
      harness.setReply(ghReply(mode, harness.defaultReply));
      // At budget already: both concurrent evaluations observe red and attempt
      // the held record and deterministic wake append under the state transaction/fence.
      harness.setClock(() => new Date(t0 + BUDGET_MS).toISOString());
      const [a, b] = await Promise.all([
        harness.run(["verify", "gates", PR_REF, "--json"]),
        harness.run(["verify", "gates", PR_REF, "--json"]),
      ]);
      expect(a.exitCode).toBeDefined();
      expect(b.exitCode).toBeDefined();
      const held = heldPayloads(harness.store);
      expect(held.length).toBeGreaterThanOrEqual(1);
      const current = held.at(-1) ?? {};
      expect(current.changeRef).toBe(PR_REF);
      expect(current.headSha).toBe(harness.headSha);
      expect(current.status).toBe("held");
      const currentStates = held.filter(
        (record) => record.changeRef === PR_REF && record.headSha === harness.headSha,
      );
      // Exactly one current state record for the one change/head episode at the
      // zero-second budget: the concurrent loser appends nothing extra.
      expect(currentStates).toHaveLength(1);
      expect(Number(current.ageMs ?? 0)).toBeGreaterThanOrEqual(0);
      const questions = questionPayloads(harness).filter(
        (question) => question.id === `q-held-${PR_REF}-${harness.headSha.slice(0, 12)}`,
      );
      expect(questions).toHaveLength(1);
      // No torn or partially-written store record.
      const storeRead = harness.store.readRecords(HELD_PREFIX);
      expect(storeRead.ok).toBe(true);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("concurrent authorized CI waiver runs for the same failing check and fix ticket emit one listing comment and one waiver record with no torn record", async () => {
    const harness = createMergeProductionHarness({
      label: "gh568-ac14-waiver",
      stateStoreWrap: (store) => store,
    });
    try {
      seedCiFailureVerification(harness, "CI / test");
      const mode: ReplyMode = {
        ...mergeReplyMode(harness),
        baseFailsSameName: true,
        commentStatus: 201,
      };
      harness.setReply(ghReply(mode, harness.defaultReply));
      harness.setClock(() => "2026-11-18T10:00:00.000Z");
      const args = waiverArgs();
      const [first, second] = await Promise.all([harness.run(args), harness.run(args)]);
      expect(first.exitCode).toBeDefined();
      expect(second.exitCode).toBeDefined();
      const posts = commentRequests(harness);
      expect(posts).toHaveLength(1);
      const waivers = readMergeWaivers(harness.store as never, MERGE_PROD_REF);
      expect(waivers.ok).toBe(true);
      if (!waivers.ok) return;
      expect(waivers.records).toHaveLength(1);
      const post = posts[0] as { readonly method?: string; readonly body?: string } | undefined;
      expect(String(post?.method ?? "").toUpperCase()).toBe("POST");
      expect(String(post?.body ?? "")).toContain(MERGE_PROD_REF);
      expect(String(post?.body ?? "")).toContain(WAIVE_FIX_REF);
      // Exactly one landing PUT /merge request.
      const landingCalls = harness.transportRequests.filter(
        (request) =>
          request.url.endsWith("/merge") && String(request.method).toUpperCase() === "PUT",
      );
      expect(landingCalls).toHaveLength(1);
      // No torn or partial store record.
      const heldRead = harness.store.readRecords(HELD_PREFIX);
      expect(heldRead.ok).toBe(true);
      const waiverRead = harness.store.readRecords("merge.waiver:");
      expect(waiverRead.ok).toBe(true);
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

// ---------------------------------------------------------------------------
// GH-667 — confirmed systemic pre-slot refusal is never a pass or merge record.
// ---------------------------------------------------------------------------

describe("AC-13 GH-667 systemic pre-slot refusal appends no pass or merge record", () => {
  const NOW_ISO = "2026-12-26T10:00:00.000Z";
  const BASE_ISO = "2026-12-26T08:00:00.000Z";
  const CANDIDATE_ISO = "2026-12-26T09:59:00.000Z";
  const SYSTEMIC_RECORD_SCHEMA = "delivery.systemic-base-failure.v1";
  const SYSTEMIC_CONFIG_YAML = [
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

  test("a confirmed systemic refusal appends no pass gate.outcome, merge.gate-verification, held-landing or waiver record and keeps classifier constants and routed counts unchanged", async () => {
    const contracts = await contractModule();
    expect(requireExport(contracts, ["CI_FAILURE_CLASSES"], "CI_FAILURE_CLASSES")).toEqual([
      "own",
      "systemic",
      "flaky",
      "infrastructure",
    ]);
    expect(requireExport(contracts, ["STATE_ROUTED_KIND_COUNT"], "STATE_ROUTED_KIND_COUNT")).toBe(
      64,
    );
    const changeKinds = requireExport(
      contracts,
      ["STATE_CHANGE_SHARD_KINDS"],
      "STATE_CHANGE_SHARD_KINDS",
    );
    expect(Array.isArray(changeKinds)).toBe(true);
    if (Array.isArray(changeKinds)) expect(changeKinds.length).toBe(16);

    const harness = createVerifyGatesProductionHarness({
      label: "gh667-ac04-systemic-no-pass",
      packageJson: { scripts: { check: "bun test" } },
      configYaml: SYSTEMIC_CONFIG_YAML,
      contractYaml: VG_PROD_DEFAULT_CONTRACT_YAML,
      spawnRunner: async () => {
        throw new Error("the aggregate battery must not spawn on a confirmed refusal");
      },
      clockIso: () => NOW_ISO,
    });
    try {
      const baseSha = git(harness.checkout, ["merge-base", "HEAD", "main-tools"]).trim();
      mkdirSync(harness.stateLocation, { recursive: true, mode: 0o700 });
      const recordPath = join(harness.stateLocation, "systemic-base-failures.json");
      writeFileSync(
        recordPath,
        JSON.stringify({
          schemaId: SYSTEMIC_RECORD_SCHEMA,
          entries: [
            {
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
          ],
        }),
        { encoding: "utf8", mode: 0o600 },
      );
      chmodSync(recordPath, 0o600);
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
        return harness.defaultReply(url) as {
          readonly status: number;
          readonly body: unknown;
        };
      });
      const run = await harness.run(["--json", "verify", "gates", PR_REF, "--quality-gates"]);
      expect(run.exitCode).toBe(1);
      const error = asRecord(run.envelope?.error);
      expect(error.code).toBe("verify.gates.failed");
      expect(run.envelope?.data).toBeUndefined();
      const report = asRecord(asRecord(run.envelope?.detail).report);
      expect(asRecord(report.systemicBaseFailure).integrationSha).toBe(baseSha);

      const eventsPath = join(
        harness.checkout,
        `doc/changes/2026-11/2026-11-23--${PR_REF}--verify-gates-persistence/events.jsonl`,
      );
      const eventKinds = existsSync(eventsPath)
        ? readFileSync(eventsPath, "utf8")
            .split("\n")
            .filter((line) => line.length > 0)
            .flatMap((line) => {
              try {
                return [asString(asRecord(JSON.parse(line)).kind)];
              } catch {
                return [];
              }
            })
        : [];
      expect(eventKinds).not.toContain("gate.outcome");
      expect(eventKinds).not.toContain("merge.gate-verification");
      expect(eventKinds).not.toContain("merge.held-landing");
      expect(eventKinds).not.toContain("merge.waiver");

      const verifications = readMergeGateVerifications(harness.store as never, PR_REF);
      expect(verifications.ok).toBe(true);
      if (verifications.ok) expect(verifications.records).toEqual([]);
      const held = readMergeHeldLandings(harness.store as never, PR_REF);
      expect(held.ok).toBe(true);
      if (held.ok) expect(held.records).toEqual([]);
      const waivers = readMergeWaivers(harness.store as never, PR_REF);
      expect(waivers.ok).toBe(true);
      if (waivers.ok) expect(waivers.records).toEqual([]);
      const allRecords = harness.store.readRecords();
      expect(allRecords.ok).toBe(true);
      if (allRecords.ok) {
        const forbidden = new Set([
          "merge.gate-verification",
          "merge.held-landing",
          "merge.waiver",
        ]);
        expect(
          allRecords.value.records.filter((record) => forbidden.has(String(record.kind))),
        ).toEqual([]);
      }
    } finally {
      harness.dispose();
    }
  }, 60_000);
});
