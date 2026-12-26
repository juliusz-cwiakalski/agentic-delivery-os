/**
 * GH-565 data and contract acceptance — engine-owned landing, gate wake and
 * held handoff (AC-10, AC-12, AC-13; contract revision 25).
 *
 * The `data` and `contract` flags are active, so this suite is authored in
 * PH-01 before any coder phase. It compiles against the base tree through the
 * delivered config, command, fixture and production-composition seams and
 * loads new contracts dynamically: where the base tree lacks a new export,
 * flag, record kind or route, the behavioural assertions fail red instead of
 * the file failing to load.
 *
 * Acceptance coverage:
 *
 * 1. `landing.engine-owned` catalog/default false, boolean acceptance,
 *    non-boolean refusal (`config.value.invalid`), key count 159 and the
 *    delivered daemon cadence / lane CI-wait defaults.
 * 2. Command-level classification vectors through the write-capable
 *    `verify gates` path: ready, gate (owner gate precedence over red CI),
 *    held `ci-not-green`, and no class off pr.
 * 3. Flag-off shadow record: one closed `merge.landing-decision` record with
 *    class, action, `applied: false`, `engineOwned: false` and verdict facts,
 *    no landing call/transaction/wake, repeat no-append, and the routed kind
 *    counts 64/16.
 * 4. Flag-on ready landing through the delivered merge transaction at the
 *    verified head naming the consumed verdict, with replay performing no
 *    second landing.
 * 5. Gate wake once through the delivered owner-audience question
 *    `q-landing-<ref>-<headSha12>` with bounded brief/verification, never
 *    landing, surfaced on status typed-questions, blockers list and board.
 * 6. Held handoff to the delivered GH-568 evaluator with no landing wake and
 *    the existing budget wake.
 * 7. Unfinished landing state: landing-unverified transaction preserved,
 *    definite sync-required refusal with no transaction, no retry and failure
 *    disclosure.
 * 8. Resident-daemon landing duty cadence and production composition
 *    `mergeCodePath` present/absent.
 * 9. Retro `--level window` landingShadow listing with the closed ceoDecision
 *    mapping and agreement table.
 * 10. Concurrent landing and wake rehearsals yielding one decision record,
 *     at most one landing and one deterministic wake question.
 */
import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createDaemonCommandDefinition } from "../../packages/cli/src/commands/daemon";
import { createDaemonCommandRuntime } from "../../packages/cli/src/daemon-compose";
import { createMergeCommandRuntime } from "../../packages/cli/src/edge";
import { runCli } from "../../packages/cli/src/index";
import { createProductionComposer } from "../../packages/cli/src/production";
import { createDaemonRuntime } from "../../packages/core/src/app/index";
import type { StateStorePort } from "../../packages/core/src/contracts/index";
import { PRODUCTION_CATALOG, resolveConfig } from "../../packages/core/src/index";
import {
  appendBlockerAnswer,
  appendBlockerQuestion,
  appendMergeHeldLanding,
  appendMergeTransaction,
  appendMergeWaiver,
  appendPhaseTransition,
} from "../../packages/core/src/state/index";
import { fileFacts } from "../fixtures/config/facts";
import { createMountHarness, mountComposition } from "../fixtures/daemon/mount-harness";
import { appendHeartbeat, appendInstance, scopeOf } from "../fixtures/daemon/mount-states";
import { CONTRACT_BASELINE } from "../fixtures/dispatch/operator/contract-baseline";
import { transactionRecord, waiverRecord } from "../fixtures/merge/harness";
import { brandOf, stateOverrideVariable } from "../fixtures/projects/state-scope";
import {
  createBareOrigin,
  createRepository,
  git,
  removeDirectory,
} from "../fixtures/projects/temp-repos";
import {
  createVerifyGatesProductionHarness,
  type VerifyGatesProductionHarness,
  type VerifyGatesProductionRun,
  type VerifyGatesProviderReply,
  type VerifyGatesTransportRequest,
  VG_PROD_JOBS,
  VG_PROD_REF,
} from "../fixtures/verify-gates/production-composition";

type JsonRecord = Record<string, unknown>;

const REF = VG_PROD_REF;
const LANDING_PREFIX = "merge.landing-decision:";
const LANDING_KIND = "merge.landing-decision";
const LANDING_SCHEMA = "delivery.merge.landing-decision.v1";
const QUESTION_PREFIX = "blockers.questions:";
const QUESTION_SCHEMA = "delivery.blocker.question.v1";
const ANSWER_SCHEMA = "delivery.blocker.answer.v1";
const HELD_SCHEMA = "delivery.merge.held-landing.v1";
const GATE_SET_SCHEMA_VERSION = "delivery.merge.gates.v1";
const MINUTE_MS = 60_000;
const BUDGET_MS = 1_800_000;

const isRecord = (value: unknown): value is JsonRecord =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const asRecord = (value: unknown): JsonRecord => (isRecord(value) ? value : {});

const asString = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;

const moduleUrl = (relative: string): string => new URL(relative, import.meta.url).href;

const loadModule = async (relative: string): Promise<JsonRecord> => {
  try {
    const loaded: unknown = await import(moduleUrl(relative));
    return isRecord(loaded) ? loaded : {};
  } catch {
    return {};
  }
};

const rootModule = async (): Promise<JsonRecord> => {
  const root = await loadModule("../../packages/core/src/index.ts");
  const contracts = await loadModule("../../packages/core/src/contracts/index.ts");
  return { ...contracts, ...root };
};

const requireExport = (mod: JsonRecord, names: readonly string[], label: string): unknown => {
  for (const name of names) {
    if (mod[name] !== undefined) return mod[name];
  }
  throw new Error(`${label} is not exported (expected one of: ${names.join(", ")})`);
};

// ---------------------------------------------------------------------------
// Shared store / record helpers.
// ---------------------------------------------------------------------------

type StoreLike = {
  readonly readRecords: (prefix?: string) => unknown;
  readonly acquireFence: (
    token: string,
    workItemRef?: string,
  ) => {
    readonly ok?: boolean;
    readonly value?: { readonly handle?: unknown };
    readonly error?: unknown;
  };
  readonly releaseFence: (handle: unknown) => unknown;
  readonly append: (
    handle: unknown,
    request: JsonRecord,
  ) => { readonly ok?: boolean; readonly error?: unknown };
};

const readPayloads = (store: unknown, prefix: string): JsonRecord[] => {
  const result = (store as StoreLike).readRecords(prefix) as {
    readonly ok?: boolean;
    readonly value?: { readonly records?: readonly JsonRecord[] };
    readonly error?: unknown;
  };
  if (result.ok !== true) {
    throw new Error(`store read for ${prefix} refused: ${JSON.stringify(result.error ?? result)}`);
  }
  const records = result.value?.records ?? [];
  return records.map((record) => {
    const payload = record.payload;
    return isRecord(payload) ? payload : record;
  });
};

const readLandingDecisions = (store: unknown): JsonRecord[] =>
  readPayloads(store, LANDING_PREFIX).filter(
    (payload) => payload.schema === LANDING_SCHEMA || payload.verdict !== undefined,
  );

const readBlockersQuestions = (store: unknown): JsonRecord[] =>
  readPayloads(store, QUESTION_PREFIX).filter(
    (payload) => payload.schemaId === QUESTION_SCHEMA || payload.type !== undefined,
  );

const readTransactions = (store: unknown): JsonRecord[] =>
  readPayloads(store, "merge.transaction:").filter(
    (payload) => payload.schema === "delivery.merge.transaction.v1" || payload.result !== undefined,
  );

const readHeldRecords = (store: unknown): JsonRecord[] =>
  readPayloads(store, "merge.held-landing:").filter(
    (payload) => payload.schema === HELD_SCHEMA || payload.failureClass !== undefined,
  );

const landingQuestionOf = (store: unknown): JsonRecord[] =>
  readBlockersQuestions(store).filter(
    (question) => asString(question.id)?.startsWith("q-landing-") === true,
  );

const heldQuestionOf = (store: unknown): JsonRecord[] =>
  readBlockersQuestions(store).filter(
    (question) => asString(question.id)?.startsWith("q-held-") === true,
  );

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

const openItemsText = (ref: string): string =>
  [
    'schemaVersion: "change.open-items.v1"',
    `changeRef: "${ref}"`,
    "revision: 1",
    'generatedBy: "blockers publish@0.1.0"',
    "blockers: []",
    "questions:",
    "  - ref: 1",
    '    text: "Approve the landing policy gate for this change"',
    '    owner: "owner"',
    '    askedAt: "2026-11-23T09:00:00Z"',
    "decisions: []",
    "",
  ].join("\n");

const FOLDER = `doc/changes/2026-11/2026-11-23--${REF}--verify-gates-persistence`;

const writeFixtureContract = (harness: VerifyGatesProductionHarness): string => {
  const folder = join(harness.checkout, FOLDER);
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, `chg-${REF}-contract.yaml`), fixtureContractText(REF), "utf8");
  return folder;
};

const writeOpenOwnerGate = (harness: VerifyGatesProductionHarness): void => {
  const folder = writeFixtureContract(harness);
  writeFileSync(join(folder, `chg-${REF}-open-items.yaml`), openItemsText(REF), "utf8");
};

const seedPrState = (store: unknown, ref: string, baseMs: number): void => {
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

const verifyHarness = (
  label: string,
  options: {
    readonly configYaml?: string;
    readonly withPrState?: boolean;
    readonly withOpenGate?: boolean;
    readonly withContract?: boolean;
    readonly stateStoreWrap?: (store: StateStorePort) => StateStorePort;
  } = {},
): VerifyGatesProductionHarness => {
  const harness = createVerifyGatesProductionHarness({
    label,
    ...(options.configYaml === undefined ? {} : { configYaml: options.configYaml }),
    ...(options.stateStoreWrap === undefined ? {} : { stateStoreWrap: options.stateStoreWrap }),
  });
  if (options.withOpenGate === true) {
    writeOpenOwnerGate(harness);
  } else if (options.withContract !== false) {
    writeFixtureContract(harness);
  }
  if (options.withPrState !== false) {
    seedPrState(harness.store, REF, Date.parse("2026-11-23T09:50:00.000Z"));
  }
  harness.setClock(() => "2026-11-23T10:00:00.000Z");
  return harness;
};

const landingConfig = (enabled: boolean): string =>
  `landing:\n  engine-owned: ${enabled ? "true" : "false"}\n`;

const failingReply =
  (harness: VerifyGatesProductionHarness): ((url: string) => VerifyGatesProviderReply) =>
  (url) => {
    if (url.includes("/check-runs")) {
      return {
        status: 200,
        body: {
          check_runs: VG_PROD_JOBS.map((name, index) => ({
            id: 8101 + index,
            name,
            status: "completed",
            conclusion: name === VG_PROD_JOBS[0] ? "failure" : "success",
          })),
        },
      };
    }
    return harness.defaultReply(url);
  };

const seedRawLandingDecision = (store: unknown, payload: JsonRecord, token: string): void => {
  const s = store as StoreLike;
  const changeRef = asString(payload.changeRef) ?? REF;
  const acquired = s.acquireFence(token, changeRef);
  if (acquired.ok !== true || acquired.value?.handle === undefined) {
    throw new Error(`landing seed fence refused: ${JSON.stringify(acquired.error ?? acquired)}`);
  }
  try {
    const appended = s.append(acquired.value.handle, {
      kind: LANDING_KIND,
      recordKey: `${LANDING_PREFIX}${changeRef}`,
      payload,
      workItemRef: changeRef,
    });
    if (appended.ok !== true) {
      throw new Error(`landing seed append refused: ${JSON.stringify(appended.error ?? appended)}`);
    }
  } finally {
    s.releaseFence(acquired.value.handle);
  }
};

const shadowLandingRecord = (input: {
  readonly ref: string;
  readonly headSha: string;
  readonly landingClass: string;
  readonly action: string;
  readonly reason?: string;
  readonly recordedAt: string;
}): JsonRecord => ({
  schema: LANDING_SCHEMA,
  changeRef: input.ref,
  headSha: input.headSha,
  class: input.landingClass,
  ...(input.reason === undefined ? {} : { reason: input.reason }),
  action: input.action,
  applied: false,
  engineOwned: false,
  verdict: {
    gateSet: {
      schemaVersion: GATE_SET_SCHEMA_VERSION,
      ids: [
        "lifecycle-finalization",
        "ci-green",
        "push-parity",
        "owner-gate",
        "squash-preflight",
        "tracker-freshness",
      ],
    },
    verifiedAt: input.recordedAt,
    headSha: input.headSha,
    result: "verified",
  },
  recordedAt: input.recordedAt,
});

const questionRecord = (input: {
  readonly id: string;
  readonly ref: string;
  readonly text: string;
  readonly options: readonly string[];
  readonly askedAt: string;
}): JsonRecord => ({
  schemaId: QUESTION_SCHEMA,
  id: input.id,
  type: "decision-needed",
  audience: "owner",
  lane: "acceptance",
  ref: input.ref,
  question: input.text,
  options: [...input.options],
  askedAt: input.askedAt,
});

const seedQuestion = (
  store: unknown,
  input: {
    readonly id: string;
    readonly ref: string;
    readonly text: string;
    readonly options: readonly string[];
    readonly askedAt: string;
  },
  token: string,
): void => {
  const appended = appendBlockerQuestion(store as never, {
    record: questionRecord(input) as never,
    fenceToken: token,
  });
  if (!appended.ok) {
    throw new Error(
      `question seed refused for ${input.id}: ${JSON.stringify(appended.error ?? appended)}`,
    );
  }
};

const seedAnswer = (
  store: unknown,
  input: {
    readonly questionId: string;
    readonly choice: string;
    readonly answeredAt: string;
  },
  token: string,
): void => {
  const appended = appendBlockerAnswer(store as never, {
    record: {
      schemaId: ANSWER_SCHEMA,
      questionId: input.questionId,
      answeringAudience: "owner",
      choice: input.choice,
      answeredAt: input.answeredAt,
      applied: false,
      laneResume: {
        mode: "boundary-note",
        sessionReentry: false,
        capabilitySource: "adapter-declared",
      },
    } as never,
    fenceToken: token,
  });
  if (!appended.ok) {
    throw new Error(
      `answer seed refused for ${input.questionId}: ${JSON.stringify(appended.error ?? appended)}`,
    );
  }
};

const heldRecordPayload = (input: {
  readonly ref: string;
  readonly headSha: string;
  readonly recordedAt: string;
}): JsonRecord => ({
  schema: HELD_SCHEMA,
  changeRef: input.ref,
  headSha: input.headSha,
  heldSince: input.recordedAt,
  observedAt: input.recordedAt,
  ageMs: 0,
  budgetSeconds: 1800,
  status: "held",
  failureClass: "own",
  classificationBasis: "observed",
  failingChecks: ["CI / test"],
  recordedAt: input.recordedAt,
});

const withVerifyHarness = async (
  label: string,
  options: Parameters<typeof verifyHarness>[1],
  body: (harness: VerifyGatesProductionHarness) => Promise<void>,
): Promise<void> => {
  const harness = verifyHarness(label, options);
  try {
    await body(harness);
  } finally {
    harness.dispose();
  }
};

// ---------------------------------------------------------------------------
// Command-composition probe for workflow-next and PR-tail push hooks.
// ---------------------------------------------------------------------------

const PROBE_BRANCH = "fix/GH-388/verify-gates-persistence";

const capsuleEventLine = (
  sequence: number,
  kind: string,
  writer: string,
  payload: JsonRecord,
): string =>
  `${JSON.stringify({
    schemaId: "delivery.capsule.event.v3",
    sequence,
    eventKey: `acceptance-seed-${String(sequence)}`,
    workItemRef: REF,
    runId: "acceptance-seed",
    kind,
    writer,
    occurredAt: "2026-11-23T09:00:00.000Z",
    payload,
  })}\n`;

const probeEvents = (includePr: boolean): string => {
  const lines = [
    capsuleEventLine(1, "capsule.opened", "contract", {
      contractVersion: "delivery.capsule.v1",
      workItemRef: REF,
    }),
    capsuleEventLine(2, "change.classified", "contract", {
      flag: "",
      flags: [],
      revision: 1,
      reason: "confirmed none; removed none; kind feature; shape 1 phase",
      changeRef: REF,
    }),
  ];
  const states = [
    "intake",
    "contract",
    "preflight",
    "pre_code_read",
    "delivery",
    "review",
    "gates",
    "dod",
    ...(includePr ? ["pr"] : []),
  ];
  for (const [index, state] of states.entries()) {
    lines.push(
      capsuleEventLine(index + 3, "phase.transition", "phase", {
        phaseId: state,
        operation: "complete",
        outcome: "landed",
      }),
    );
  }
  return lines.join("");
};

const probePmNotes = (): string =>
  [
    `change_id: ${REF}`,
    'title: "Acceptance probe GH-388"',
    "delivery_mode: autonomous",
    `branch: "${PROBE_BRANCH}"`,
    "phases:",
    '  clarify_scope: { started: null, completed: "2026-11-23T09:00:00.000Z" }',
    '  specification: { started: null, completed: "2026-11-23T09:00:00.000Z" }',
    '  test_planning: { started: null, completed: "2026-11-23T09:00:00.000Z" }',
    '  delivery_planning: { started: null, completed: "2026-11-23T09:00:00.000Z" }',
    '  dor_check: { started: null, completed: "2026-11-23T09:00:00.000Z" }',
    '  delivery: { started: null, completed: "2026-11-23T09:00:00.000Z" }',
    "open_questions: []",
    "blockers: []",
    "notes:",
    '  - text: "pull request https://example.test/owner/verify-gates-persistence/pull/388 is open"',
    "    type: info",
    '    date: "2026-11-23"',
    "",
  ].join("\n");

const probeProviderReply =
  (input: { readonly branch: string; readonly headSha: string }) =>
  (url: string): VerifyGatesProviderReply => {
    if (url.includes("/issues?")) return { status: 200, body: [] };
    if (url.includes("/issues/")) {
      const number = Number(/issues\/(\d+)/u.exec(url)?.[1] ?? 388);
      return {
        status: 200,
        body: {
          number,
          title: "Acceptance probe GH-388",
          state: "open",
          labels: [],
          updated_at: "2026-11-23T09:00:00Z",
        },
      };
    }
    if (url.includes("/check-runs")) {
      return {
        status: 200,
        body: {
          check_runs: VG_PROD_JOBS.map((name, index) => ({
            id: 8401 + index,
            name,
            status: "completed",
            conclusion: "success",
          })),
        },
      };
    }
    if (url.includes("/pulls?")) {
      return {
        status: 200,
        body: [
          {
            number: 388,
            state: "open",
            head: { ref: input.branch, sha: input.headSha },
            base: { ref: "main-tools" },
            commits: 1,
            changed_files: 1,
          },
        ],
      };
    }
    if (url.includes("/graphql")) return { status: 200, body: { data: {} } };
    if (url.endsWith("/merge")) return { status: 200, body: { merged: false } };
    if (url.includes("/pulls/")) {
      return {
        status: 200,
        body: {
          number: 388,
          state: "open",
          draft: false,
          head: { ref: input.branch, sha: input.headSha },
          base: { ref: "main-tools" },
          commits: 1,
          changed_files: 1,
          mergeable: true,
          mergeable_state: "clean",
        },
      };
    }
    if (url.includes("/commits/")) return { status: 200, body: { sha: input.headSha } };
    if (url.includes("/git/ref") || url.includes("/branches/")) {
      return { status: 200, body: { object: { sha: input.headSha } } };
    }
    return { status: 404, body: {} };
  };

type LandingCommandProbe = {
  readonly branch: string;
  readonly headSha: string;
  readonly store: () => StoreLike;
  readonly transportRequests: readonly VerifyGatesTransportRequest[];
  readonly waits: readonly { readonly ms: number; readonly reason: string }[];
  readonly run: (argv: readonly string[]) => Promise<VerifyGatesProductionRun>;
  readonly dispose: () => void;
};

const createLandingCommandProbe = (
  label: string,
  options: { readonly includePr: boolean },
): LandingCommandProbe => {
  mkdirSync(join(process.cwd(), "tmp", "tmpdir"), { recursive: true });
  const base = mkdtempSync(join(process.cwd(), "tmp", "tmpdir", `${label}-`));
  const envKeys = [
    "GIT_AUTHOR_NAME",
    "GIT_AUTHOR_EMAIL",
    "GIT_COMMITTER_NAME",
    "GIT_COMMITTER_EMAIL",
    "GIT_CONFIG_GLOBAL",
    "GIT_CONFIG_SYSTEM",
  ] as const;
  const previousEnv = new Map<string, string | undefined>();
  for (const key of envKeys) previousEnv.set(key, process.env[key]);
  process.env.GIT_AUTHOR_NAME = "GH-565 fixture";
  process.env.GIT_AUTHOR_EMAIL = "fixture@example.invalid";
  process.env.GIT_COMMITTER_NAME = "GH-565 fixture";
  process.env.GIT_COMMITTER_EMAIL = "fixture@example.invalid";
  process.env.GIT_CONFIG_GLOBAL = "/dev/null";
  process.env.GIT_CONFIG_SYSTEM = "/dev/null";
  const repo = createRepository(base, "checkout");
  const brand = brandOf();
  git(repo, ["branch", "-m", "main-tools"]);
  const landingConfigText = "landing:\n  engine-owned: true\nlane:\n  ci-wait: 0\n";
  mkdirSync(join(repo, brand.configDirectoryName), { recursive: true });
  writeFileSync(join(repo, brand.configDirectoryName, "config.yaml"), landingConfigText, "utf8");
  mkdirSync(join(repo, ".jaiship"), { recursive: true });
  writeFileSync(join(repo, ".jaiship", "config.yaml"), landingConfigText, "utf8");
  mkdirSync(join(repo, ".github", "workflows"), { recursive: true });
  writeFileSync(
    join(repo, ".github", "workflows", "ci.yml"),
    ["jobs:", ...VG_PROD_JOBS.map((name) => `  '${name}':\n    steps: [echo]`), ""].join("\n"),
    "utf8",
  );
  git(repo, ["add", "-A"]);
  git(repo, ["commit", "-m", "chore: seed landing probe base"]);
  git(repo, ["checkout", "-B", PROBE_BRANCH, "main-tools"]);
  const folder = join(repo, FOLDER);
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, `chg-${REF}-contract.yaml`), fixtureContractText(REF), "utf8");
  writeFileSync(join(folder, `chg-${REF}-pm-notes.yaml`), probePmNotes(), "utf8");
  writeFileSync(join(folder, "events.jsonl"), probeEvents(options.includePr), "utf8");
  git(repo, ["add", "-A"]);
  git(repo, ["commit", "-m", `feat: fixture work (${REF})`]);
  const headSha = git(repo, ["rev-parse", "HEAD"]).trim();
  const remote = createBareOrigin(base, "remote");
  git(repo, ["remote", "add", "origin", remote]);
  const home = join(base, "home");
  mkdirSync(home, { recursive: true });
  const hostRoot = join(base, "host");
  mkdirSync(hostRoot, { recursive: true });
  const requests: VerifyGatesTransportRequest[] = [];
  const waits: { readonly ms: number; readonly reason: string }[] = [];
  const reply = probeProviderReply({ branch: PROBE_BRANCH, headSha });
  let capturedStore: StoreLike | undefined;
  const environment = {
    HOME: home,
    PATH: process.env.PATH ?? "/usr/bin:/bin",
    [stateOverrideVariable(brand)]: hostRoot,
    GIT_AUTHOR_NAME: "GH-565 fixture",
    GIT_AUTHOR_EMAIL: "fixture@example.invalid",
    GIT_COMMITTER_NAME: "GH-565 fixture",
    GIT_COMMITTER_EMAIL: "fixture@example.invalid",
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_SYSTEM: "/dev/null",
  };
  const program = createProductionComposer({
    harnessVersionProbe: async () => ({ status: "answered" as const, stdout: "opencode v2.3.2" }),
    environment,
    cwd: repo,
    homeDirectory: home,
    workingName: brand.binaryName,
    repositoryFacts: { originUrl: "https://github.com/owner/verify-gates-persistence" },
    harnessSpawnRunner: async () => ({ stdout: "", stderr: "", status: 0, timedOut: false }),
    credentials: {
      resolve: () => ({ ok: true, material: { value: "synthetic-acceptance-read" } }),
    },
    githubTransport: {
      send: async (request) => {
        const recorded: VerifyGatesTransportRequest = {
          method: request.method,
          url: request.url,
          ...(request.body === undefined ? {} : { body: request.body }),
        };
        requests.push(recorded);
        const result = reply(request.url);
        if ("throw" in result) throw new Error("synthetic transport failure");
        return { status: result.status, body: result.body };
      },
    },
    clock: {
      nowMs: () => Date.parse("2026-11-23T10:00:00.000Z"),
      nowIso: () => "2026-11-23T10:00:00.000Z",
    },
    dispatchDelay: async (ms: number, reason: string) => {
      waits.push({ ms, reason });
    },
    stateStoreWrap: (opened: StateStorePort): StateStorePort => {
      capturedStore = opened as unknown as StoreLike;
      return opened;
    },
  } as never);
  let ordinal = 0;
  const run = async (argv: readonly string[]): Promise<VerifyGatesProductionRun> => {
    const out: string[] = [];
    const err: string[] = [];
    ordinal += 1;
    const exitCode = await runCli(
      argv,
      {
        stdout: { write: (chunk: string) => out.push(chunk) },
        stderr: { write: (chunk: string) => err.push(chunk) },
      },
      {
        brand,
        clock: { now: () => Date.parse("2026-11-23T10:00:00.000Z") },
        newRunId: () => `run-acceptance-${String(ordinal)}`,
        secrets: [],
        program: program(brand),
      },
    );
    const stdout = out.join("");
    const stderr = err.join("");
    const trimmed = stdout.trim();
    return {
      exitCode,
      stdout,
      stderr,
      ...(trimmed.startsWith("{") && trimmed.endsWith("}")
        ? { envelope: JSON.parse(trimmed) as Record<string, unknown> }
        : {}),
    };
  };
  return {
    branch: PROBE_BRANCH,
    headSha,
    store: () => {
      if (capturedStore === undefined) throw new Error("the probe store was not captured");
      return capturedStore;
    },
    transportRequests: requests,
    waits,
    run,
    dispose: () => {
      removeDirectory(base);
      for (const key of envKeys) {
        const value = previousEnv.get(key);
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    },
  };
};

// ---------------------------------------------------------------------------
// AC-02 — typed landing.engine-owned policy flag and baselines.
// ---------------------------------------------------------------------------

describe("AC-02 landing.engine-owned configuration policy", () => {
  test("absent resolves false, true/false are accepted, a non-boolean refuses config.value.invalid and the key count is 162", async () => {
    const catalogRoot = asRecord(PRODUCTION_CATALOG as unknown as JsonRecord);
    const landingBranch = asRecord(catalogRoot.landing);
    expect(landingBranch.type).toBe("object");
    const landingFields = asRecord(landingBranch.fields);
    expect(Object.keys(landingFields)).toEqual(["engine-owned"]);
    expect(asRecord(landingFields["engine-owned"]).type).toBe("boolean");

    const resolved = resolveConfig();
    expect(resolved.ok).toBe(true);
    if (resolved.ok) {
      expect(asRecord(resolved.value.values.landing)["engine-owned"]).toBe(false);
      expect(resolved.value.origins["landing.engine-owned"]).toMatchObject({
        layer: "defaults",
      });
      expect(asRecord(resolved.value.values.daemon)["heartbeat-cycle"]).toBe(60_000);
      expect(asRecord(resolved.value.values.lane)["ci-wait"]).toBe(1_800_000);
    }

    const enabled = resolveConfig({
      sources: [fileFacts("system", { landing: { "engine-owned": true } }, 3)],
    });
    expect(enabled.ok).toBe(true);
    if (enabled.ok) {
      expect(asRecord(enabled.value.values.landing)["engine-owned"]).toBe(true);
      expect(enabled.value.origins["landing.engine-owned"]).toMatchObject({ layer: "system" });
    }

    const disabled = resolveConfig({
      sources: [fileFacts("system", { landing: { "engine-owned": false } }, 3)],
    });
    expect(disabled.ok).toBe(true);
    if (disabled.ok) {
      expect(asRecord(disabled.value.values.landing)["engine-owned"]).toBe(false);
    }

    for (const invalid of ["true", 1, null]) {
      const refused = resolveConfig({
        sources: [fileFacts("system", { landing: { "engine-owned": invalid } }, 3)],
      });
      expect(refused.ok, String(invalid)).toBe(false);
      if (!refused.ok) {
        expect(refused.error.code).toBe("config.value.invalid");
        expect(refused.error).not.toHaveProperty("key");
      }
    }
    expect(CONTRACT_BASELINE.configurationKeyCount).toBe(162);

    // The delivered merge command runtime resolves the same typed branch.
    const read = createMergeCommandRuntime({
      values: () => ({ landing: { "engine-owned": "yes" } }),
    } as never).readConfig(REF);
    expect(read).toMatchObject({ ok: false, code: "config.value.invalid" });
  }, 60_000);
});

// ---------------------------------------------------------------------------
// AC-01 / AC-03 — command-level classification vectors and flag-off shadow.
// ---------------------------------------------------------------------------

describe("AC-01/AC-03 command-level classification vectors and flag-off shadow record", () => {
  test("flag-off records one closed ready shadow record with no landing or wake, a repeat appends nothing, and routed counts are 64/16", async () => {
    await withVerifyHarness("gh565-shadow-ready", {}, async (harness) => {
      const beforeLanding = harness.transportRequests.length;
      const run = await harness.run(["verify", "gates", REF, "--json"]);
      expect(run.exitCode, run.stderr).toBe(0);
      // No landing call occurred on the shadow pass.
      expect(
        harness.transportRequests
          .slice(beforeLanding)
          .filter((request) => request.url.endsWith("/merge")),
      ).toHaveLength(0);
      expect(readTransactions(harness.store)).toHaveLength(0);
      expect(landingQuestionOf(harness.store)).toHaveLength(0);

      const decisions = readLandingDecisions(harness.store);
      expect(decisions).toHaveLength(1);
      const record = decisions[0] ?? {};
      const allowedKeys = [
        "schema",
        "changeRef",
        "headSha",
        "class",
        "reason",
        "action",
        "applied",
        "engineOwned",
        "verdict",
        "wake",
        "landing",
        "failure",
        "recordedAt",
      ];
      for (const key of Object.keys(record)) expect(allowedKeys).toContain(key);
      expect(record).toMatchObject({
        schema: LANDING_SCHEMA,
        changeRef: REF,
        headSha: harness.headSha,
        class: "ready",
        action: "land",
        applied: false,
        engineOwned: false,
      });
      expect(record.reason).toBeUndefined();
      const verdict = asRecord(record.verdict);
      expect(asString(verdict.headSha)).toBe(harness.headSha);
      expect(asString(verdict.verifiedAt)).toBeDefined();
      expect(asString(verdict.result)).toBe("verified");
      const gateSet = asRecord(verdict.gateSet);
      expect(asString(gateSet.schemaVersion)).toBe(GATE_SET_SCHEMA_VERSION);
      expect(Array.isArray(gateSet.ids)).toBe(true);
      expect((gateSet.ids as readonly unknown[]).includes("ci-green")).toBe(true);
      expect(typeof record.recordedAt).toBe("string");

      // A repeat pass at the same change and head appends nothing.
      const repeat = await harness.run(["verify", "gates", REF, "--json"]);
      expect(repeat.exitCode, repeat.stderr).toBe(0);
      expect(readLandingDecisions(harness.store)).toHaveLength(1);
      expect(readTransactions(harness.store)).toHaveLength(0);

      const root = await rootModule();
      expect(requireExport(root, ["LANDING_CLASSES"], "LANDING_CLASSES")).toEqual([
        "ready",
        "gate",
        "held",
      ]);
      expect(requireExport(root, ["LANDING_ACTIONS"], "LANDING_ACTIONS")).toEqual([
        "land",
        "wake",
        "hold",
      ]);
      expect(
        requireExport(root, ["LANDING_WAKE_BRIEF_MAX_CHARS"], "LANDING_WAKE_BRIEF_MAX_CHARS"),
      ).toBe(400);
      expect(
        requireExport(
          root,
          ["LANDING_WAKE_VERIFICATION_MAX_CHARS"],
          "LANDING_WAKE_VERIFICATION_MAX_CHARS",
        ),
      ).toBe(400);
      expect(requireExport(root, ["RETRO_MAX_LANDING_SHADOWS"], "RETRO_MAX_LANDING_SHADOWS")).toBe(
        100,
      );
      expect(requireExport(root, ["STATE_ROUTED_KIND_COUNT"], "STATE_ROUTED_KIND_COUNT")).toBe(64);
      const changeKinds = requireExport(
        root,
        ["STATE_CHANGE_SHARD_KINDS"],
        "STATE_CHANGE_SHARD_KINDS",
      );
      expect(Array.isArray(changeKinds)).toBe(true);
      if (Array.isArray(changeKinds)) {
        expect(changeKinds).toHaveLength(16);
        expect(changeKinds).toContain(LANDING_KIND);
      }
    });
  }, 60_000);

  test("gate takes precedence over red CI, red CI yields held ci-not-green, and a non-pr state records no class or action", async () => {
    await withVerifyHarness("gh565-vector-gate", { withOpenGate: true }, async (harness) => {
      harness.setReply(failingReply(harness));
      await harness.run(["verify", "gates", REF, "--json"]);
      const decisions = readLandingDecisions(harness.store);
      expect(decisions).toHaveLength(1);
      expect(decisions[0]).toMatchObject({
        changeRef: REF,
        headSha: harness.headSha,
        class: "gate",
        action: "wake",
        applied: false,
        engineOwned: false,
      });
      expect(landingQuestionOf(harness.store)).toHaveLength(0);
      expect(readTransactions(harness.store)).toHaveLength(0);
    });

    await withVerifyHarness("gh565-vector-ci-red", {}, async (harness) => {
      harness.setReply(failingReply(harness));
      await harness.run(["verify", "gates", REF, "--json"]);
      // The shadow record may exist before/after; the landing classification
      // for the observed red head is held ci-not-green.
      const decisions = readLandingDecisions(harness.store);
      expect(decisions.length).toBeGreaterThanOrEqual(1);
      const current = decisions.at(-1) ?? {};
      expect(current).toMatchObject({
        changeRef: REF,
        headSha: harness.headSha,
        class: "held",
        reason: "ci-not-green",
        action: "hold",
        applied: false,
        engineOwned: false,
      });
      expect(readTransactions(harness.store)).toHaveLength(0);
      expect(landingQuestionOf(harness.store)).toHaveLength(0);
    });

    await withVerifyHarness("gh565-vector-off-pr", { withPrState: false }, async (harness) => {
      const run = await harness.run(["verify", "gates", REF, "--json"]);
      expect(run.exitCode).toBeDefined();
      expect(readLandingDecisions(harness.store)).toHaveLength(0);
      expect(readTransactions(harness.store)).toHaveLength(0);
      expect(landingQuestionOf(harness.store)).toHaveLength(0);
    });
  }, 60_000);
});

// ---------------------------------------------------------------------------
// AC-04 — flag-on ready engine-owned landing naming the verdict.
// ---------------------------------------------------------------------------

describe("AC-04 flag-on ready engine-owned landing", () => {
  test("lands through the delivered merge transaction at the verified head, names the verdict relied on, and replays with no second landing", async () => {
    await withVerifyHarness(
      "gh565-ready-landing",
      { configYaml: landingConfig(true) },
      async (harness) => {
        let landingCalls = 0;
        harness.setReply((url) => {
          if (url.endsWith("/merge")) landingCalls += 1;
          return harness.defaultReply(url);
        });
        const run = await harness.run(["verify", "gates", REF, "--json"]);
        expect(run.exitCode, run.stderr).toBe(0);
        expect(landingCalls).toBe(1);
        const transactions = readTransactions(harness.store);
        expect(transactions).toHaveLength(1);
        const transaction = transactions[0] ?? {};
        expect(transaction).toMatchObject({
          schema: "delivery.merge.transaction.v1",
          changeRef: REF,
          result: "merged",
        });
        const mergedSha = asString(transaction.squashSha);
        expect(mergedSha).toBeDefined();

        const decisions = readLandingDecisions(harness.store);
        expect(decisions).toHaveLength(1);
        const record = decisions[0] ?? {};
        expect(record).toMatchObject({
          schema: LANDING_SCHEMA,
          changeRef: REF,
          headSha: harness.headSha,
          class: "ready",
          action: "land",
          applied: true,
          engineOwned: true,
        });
        const verdict = asRecord(record.verdict);
        expect(verdict.headSha).toBe(harness.headSha);
        expect(asString(verdict.verifiedAt)).toBeDefined();
        expect(asString(verdict.result)).toBe("verified");
        const gateSet = asRecord(verdict.gateSet);
        expect(asString(gateSet.schemaVersion)).toBe(GATE_SET_SCHEMA_VERSION);
        expect(Array.isArray(gateSet.ids)).toBe(true);
        expect((gateSet.ids as readonly unknown[]).includes("ci-green")).toBe(true);
        const landing = asRecord(record.landing);
        expect(asString(landing.transactionKey)).toBeDefined();
        expect(asString(landing.squashSha)).toBe(mergedSha);
        expect(landingQuestionOf(harness.store)).toHaveLength(0);
        expect(heldQuestionOf(harness.store)).toHaveLength(0);

        // Re-invoking the delivered merge replays the recorded merged
        // transaction with no second landing call and no duplicate record.
        const replay = await harness.run(["merge", REF, "--json"]);
        expect(replay.exitCode, replay.stderr).toBe(0);
        expect(landingCalls).toBe(1);
        expect(readTransactions(harness.store)).toHaveLength(1);
        expect(readLandingDecisions(harness.store)).toHaveLength(1);
      },
    );
  }, 60_000);
});

// ---------------------------------------------------------------------------
// AC-05 — gate wake once through the delivered owner-audience question.
// ---------------------------------------------------------------------------

describe("AC-05 gate class never lands and wakes once through the owner-audience question", () => {
  test("appends one bounded q-landing question, no landing transaction, surfaces once on status typed-questions/blockers/board, and is idempotent", async () => {
    await withVerifyHarness(
      "gh565-gate-wake",
      { configYaml: landingConfig(true), withOpenGate: true },
      async (harness) => {
        let landingCalls = 0;
        harness.setReply((url) => {
          if (url.endsWith("/merge")) landingCalls += 1;
          return harness.defaultReply(url);
        });
        const run = await harness.run(["verify", "gates", REF, "--json"]);
        expect(run.exitCode, run.stderr).toBe(0);
        expect(landingCalls).toBe(0);
        expect(readTransactions(harness.store)).toHaveLength(0);

        const expectedId = `q-landing-${REF}-${harness.headSha.slice(0, 12)}`;
        const questions = landingQuestionOf(harness.store);
        expect(questions).toHaveLength(1);
        const question = questions[0] ?? {};
        expect(question.id).toBe(expectedId);
        expect(question.type).toBe("decision-needed");
        expect(question.audience).toBe("owner");
        const questionText = String(question.question ?? "");
        expect(questionText.length).toBeLessThanOrEqual(120);
        expect(questionText).toContain(REF);
        expect(questionText.toLowerCase()).toContain("gate");
        expect(Array.isArray(question.options)).toBe(true);
        const options = ((question.options as readonly unknown[]) ?? []).map((value) =>
          String(value),
        );
        expect(options).toEqual([
          "sign the owner gate",
          "waive with recorded reason",
          "bounce with resume prompt",
        ]);
        for (const option of options) expect(option.length).toBeLessThanOrEqual(60);

        const decisions = readLandingDecisions(harness.store);
        expect(decisions).toHaveLength(1);
        const record = decisions[0] ?? {};
        expect(record).toMatchObject({
          schema: LANDING_SCHEMA,
          changeRef: REF,
          headSha: harness.headSha,
          class: "gate",
          action: "wake",
        });
        const wake = asRecord(record.wake);
        const questionId = asString(wake.questionId) ?? asString(record.wakeQuestionId);
        expect(questionId).toBe(expectedId);
        const wokenAt = asString(wake.wokenAt) ?? asString(record.wokenAt);
        expect(typeof wokenAt).toBe("string");
        const brief = asString(wake.brief) ?? asString(record.brief) ?? "";
        expect(brief.length).toBeGreaterThan(0);
        expect(brief.length).toBeLessThanOrEqual(400);
        expect(brief).toContain(REF);
        expect(brief.toLowerCase()).toContain("gate");
        const verification = asString(wake.verification) ?? asString(record.verification) ?? "";
        expect(verification.length).toBeGreaterThan(0);
        expect(verification.length).toBeLessThanOrEqual(400);
        expect(verification).toContain(harness.headSha.slice(0, 12));
        const verdict = asRecord(record.verdict);
        const verifiedAt = asString(verdict.verifiedAt);
        expect(verifiedAt).toBeDefined();
        expect(verification).toContain(String(verifiedAt));
        const verdictGateSet = asRecord(verdict.gateSet);
        const verdictGateIds = Array.isArray(verdictGateSet.ids)
          ? (verdictGateSet.ids as readonly unknown[]).map((value) => String(value))
          : [];
        expect(verdictGateIds.length).toBeGreaterThan(0);
        for (const gateId of verdictGateIds) expect(verification).toContain(gateId);
        // Failing gate ids and reasons ride the bounded verification output.
        expect(verification.toLowerCase()).toContain("owner-gate");
        expect(verification).toContain("open-items");

        // Mode A's next-iteration status read observes the one open ask in the
        // delivered typed-questions section.
        const statusRun = await harness.run(["status", "--json"]);
        expect(statusRun.exitCode, statusRun.stderr).toBe(0);
        const statusData = asRecord(statusRun.envelope?.data);
        const sections = Array.isArray(statusData.sections)
          ? (statusData.sections as readonly JsonRecord[])
          : [];
        const typed = sections.find((section) => section.id === "typed-questions");
        expect(typed?.state).toBe("observed");
        const typedQuestions = Array.isArray(typed?.questions)
          ? (typed.questions as readonly JsonRecord[])
          : [];
        expect(typedQuestions.filter((entry) => entry.id === expectedId)).toHaveLength(1);

        const blockersRun = await harness.run(["blockers", "list", REF, "--json"]);
        expect(blockersRun.exitCode, blockersRun.stderr).toBe(0);
        expect(blockersRun.stdout).toContain(expectedId);
        const boardRun = await harness.run(["board", "--json"]);
        expect(boardRun.exitCode, boardRun.stderr).toBe(0);
        expect(boardRun.stdout).toContain(expectedId);

        // Repeat pass appends no second question, record or landing.
        const repeat = await harness.run(["verify", "gates", REF, "--json"]);
        expect(repeat.exitCode, repeat.stderr).toBe(0);
        expect(landingCalls).toBe(0);
        expect(readTransactions(harness.store)).toHaveLength(0);
        expect(landingQuestionOf(harness.store)).toHaveLength(1);
        expect(readLandingDecisions(harness.store)).toHaveLength(1);
      },
    );
  }, 60_000);

  test("wake-append failure is carried in the decision failure fields and warned, and a wake-less gate record does not cover a later retry", async () => {
    let failWakeAppend = true;
    const harness = verifyHarness("gh565-gate-wake-append-fails", {
      configYaml: landingConfig(true),
      withOpenGate: true,
      stateStoreWrap: (inner) =>
        ({
          ...inner,
          append: (handle: unknown, request: JsonRecord) => {
            if (failWakeAppend && request.kind === "blocker.question") {
              return {
                ok: false as const,
                error: {
                  kind: "state" as const,
                  code: "state.write.failed" as const,
                  consequence: "not_landed" as const,
                  location: { path: "synthetic-store" },
                },
              };
            }
            return inner.append(handle as never, request as never);
          },
        }) as unknown as StateStorePort,
    });
    try {
      let landingCalls = 0;
      harness.setReply((url) => {
        if (url.endsWith("/merge")) landingCalls += 1;
        return harness.defaultReply(url);
      });
      const expectedId = `q-landing-${REF}-${harness.headSha.slice(0, 12)}`;
      const first = await harness.run(["verify", "gates", REF, "--json"]);
      expect(first.exitCode, first.stderr).toBe(0);
      expect(landingCalls).toBe(0);
      expect(readTransactions(harness.store)).toHaveLength(0);
      expect(landingQuestionOf(harness.store)).toHaveLength(0);

      const failedDecisions = readLandingDecisions(harness.store);
      expect(failedDecisions).toHaveLength(1);
      const failedRecord = failedDecisions[0] ?? {};
      expect(failedRecord).toMatchObject({
        changeRef: REF,
        headSha: harness.headSha,
        class: "gate",
        action: "wake",
      });
      const failure = asRecord(failedRecord.failure);
      const failureCode = asString(failure.code);
      expect(typeof failureCode).toBe("string");
      expect((failureCode ?? "").length).toBeGreaterThan(0);
      const failureOutcome = asString(failure.outcome);
      expect(typeof failureOutcome).toBe("string");
      expect((failureOutcome ?? "").length).toBeGreaterThan(0);
      expect(asRecord(failedRecord.wake).questionId).toBeUndefined();
      // The failure is disclosed through the delivered warning channel.
      expect(first.stderr).toContain(failureCode ?? "state.write.failed");

      // A wake-less gate record must not cover the next pass: the retry
      // attempts the wake again and appends the deterministic question once.
      failWakeAppend = false;
      const retry = await harness.run(["verify", "gates", REF, "--json"]);
      expect(retry.exitCode, retry.stderr).toBe(0);
      expect(landingCalls).toBe(0);
      const questions = landingQuestionOf(harness.store);
      expect(questions).toHaveLength(1);
      expect(questions[0]?.id).toBe(expectedId);
      const retriedDecisions = readLandingDecisions(harness.store);
      expect(retriedDecisions.length).toBeGreaterThan(1);
      const wakeRecord = retriedDecisions.find(
        (record) => asRecord(record.wake).questionId === expectedId,
      );
      expect(wakeRecord).toBeDefined();
      expect(asString(asRecord(wakeRecord?.failure).code)).toBeUndefined();
    } finally {
      harness.dispose();
    }
  }, 60_000);
});

// ---------------------------------------------------------------------------
// AC-06 — held handoff to GH-568.
// ---------------------------------------------------------------------------

describe("AC-06 held class hands off to GH-568 with no landing and no landing wake", () => {
  test("records held ci-not-green, lands nothing, appends no q-landing, and keeps the delivered q-held budget wake", async () => {
    await withVerifyHarness(
      "gh565-held-handoff",
      { configYaml: landingConfig(true) },
      async (harness) => {
        let landingCalls = 0;
        harness.setReply((url) => {
          if (url.endsWith("/merge")) landingCalls += 1;
          return failingReply(harness)(url);
        });
        const startMs = Date.parse("2026-11-23T10:00:00.000Z");
        harness.setClock(() => new Date(startMs).toISOString());
        await harness.run(["verify", "gates", REF, "--json"]);
        expect(landingCalls).toBe(0);
        expect(readTransactions(harness.store)).toHaveLength(0);
        expect(landingQuestionOf(harness.store)).toHaveLength(0);
        // Before the merged held budget no owner question is appended.
        expect(heldQuestionOf(harness.store)).toHaveLength(0);
        const decisions = readLandingDecisions(harness.store);
        expect(decisions).toHaveLength(1);
        expect(decisions[0]).toMatchObject({
          schema: LANDING_SCHEMA,
          changeRef: REF,
          headSha: harness.headSha,
          class: "held",
          reason: "ci-not-green",
          action: "hold",
          applied: false,
        });

        // At the delivered GH-568 budget, the delivered evaluator appends the
        // deterministic owner question once; the landing pass adds no second wake.
        const budgetMs = startMs + BUDGET_MS + MINUTE_MS;
        harness.setClock(() => new Date(budgetMs).toISOString());
        await harness.run(["verify", "gates", REF, "--json"]);
        const heldQuestions = heldQuestionOf(harness.store);
        expect(heldQuestions).toHaveLength(1);
        expect(heldQuestions[0]?.id).toBe(`q-held-${REF}-${harness.headSha.slice(0, 12)}`);
        expect(heldQuestions[0]?.audience).toBe("owner");
        expect(heldQuestions[0]?.type).toBe("decision-needed");
        expect(landingQuestionOf(harness.store)).toHaveLength(0);
        expect(landingCalls).toBe(0);
        expect(readTransactions(harness.store)).toHaveLength(0);
        expect(readLandingDecisions(harness.store)).toHaveLength(1);

        // Repeat at/after the budget appends no second question or decision.
        harness.setClock(() => new Date(budgetMs + MINUTE_MS).toISOString());
        await harness.run(["verify", "gates", REF, "--json"]);
        expect(heldQuestionOf(harness.store)).toHaveLength(1);
        expect(landingQuestionOf(harness.store)).toHaveLength(0);
        expect(readLandingDecisions(harness.store)).toHaveLength(1);
        expect(readHeldRecords(harness.store).length).toBeGreaterThanOrEqual(1);
      },
    );
  }, 60_000);
});

// ---------------------------------------------------------------------------
// AC-07 — unfinished engine-started landing state and reporting.
// ---------------------------------------------------------------------------

describe("AC-07 unfinished landing keeps the delivered merge-transaction state and reports without retry", () => {
  test("a 2xx without merged truth records one landing-unverified transaction, reports the failure and performs no second landing", async () => {
    await withVerifyHarness(
      "gh565-unfinished-unverified",
      { configYaml: landingConfig(true) },
      async (harness) => {
        let landingCalls = 0;
        const base = harness.defaultReply;
        harness.setReply((url) => {
          if (url.endsWith("/merge")) {
            landingCalls += 1;
            return { status: 200, body: { merged: false } };
          }
          return base(url);
        });
        const run = await harness.run(["verify", "gates", REF, "--json"]);
        expect(landingCalls).toBe(1);
        const transactions = readTransactions(harness.store);
        expect(transactions).toHaveLength(1);
        expect(transactions[0]).toMatchObject({
          changeRef: REF,
          result: "landing-unverified",
        });
        const decisions = readLandingDecisions(harness.store);
        expect(decisions).toHaveLength(1);
        const failure = asRecord(decisions[0]?.failure);
        expect(asString(failure.code)).toBe("merge.landing-unverified");
        expect(asString(failure.outcome)).toBeDefined();
        const combined = `${run.stdout}\n${run.stderr}`;
        expect(run.stderr).toContain("merge.landing-unverified");
        expect(combined).not.toContain("result=merged");

        // The recorded unverified transaction is terminal: a repeat invocation
        // issues no second landing call and leaves the transaction unchanged.
        await harness.run(["verify", "gates", REF, "--json"]);
        expect(landingCalls).toBe(1);
        expect(readTransactions(harness.store)).toHaveLength(1);
      },
    );
  }, 60_000);

  test("workflow-next pr completion surfaces the unfinished landing failure on the warning channel", async () => {
    const probe = createLandingCommandProbe("gh565-workflow-next-unfinished", {
      includePr: false,
    });
    try {
      const run = await probe.run(["workflow", "next", REF, "--json"]);
      expect(run.exitCode, run.stderr).toBe(0);
      const data = asRecord(run.envelope?.data);
      expect(data.completed).toMatchObject({ state: "pr", verdict: "pass" });
      const store = probe.store();
      const transactions = readTransactions(store);
      expect(transactions).toHaveLength(1);
      expect(transactions[0]).toMatchObject({ changeRef: REF, result: "landing-unverified" });
      const decisions = readLandingDecisions(store).filter(
        (record) => record.changeRef === REF && record.headSha === probe.headSha,
      );
      expect(decisions.length).toBeGreaterThanOrEqual(1);
      const failure = asRecord(decisions.at(-1)?.failure);
      expect(asString(failure.code)).toBe("merge.landing-unverified");
      expect(run.stderr).toContain("merge.landing-unverified");
      expect(
        probe.transportRequests.filter((request) => request.url.endsWith("/merge")),
      ).toHaveLength(1);
    } finally {
      probe.dispose();
    }
  }, 60_000);

  test("PR-tail push surfaces the unfinished landing failure on the warning channel while keeping the pushed verdict", async () => {
    const probe = createLandingCommandProbe("gh565-push-unfinished", { includePr: true });
    try {
      const run = await probe.run(["push", REF, "--json"]);
      expect(run.exitCode, run.stderr).toBe(0);
      const data = asRecord(run.envelope?.data);
      expect(asRecord(data.lanePush).verdict).toBe("pushed");
      // GH-659: the PR-tail push performs zero waits and returns one observation.
      expect(probe.waits).toEqual([]);
      expect(asRecord(data.prOutcome)).toMatchObject({
        kind: "observed",
        head: probe.headSha,
        status: "green",
      });
      const store = probe.store();
      const transactions = readTransactions(store);
      expect(transactions).toHaveLength(1);
      expect(transactions[0]).toMatchObject({ changeRef: REF, result: "landing-unverified" });
      const decisions = readLandingDecisions(store).filter(
        (record) => record.changeRef === REF && record.headSha === probe.headSha,
      );
      expect(decisions.length).toBeGreaterThanOrEqual(1);
      const failure = asRecord(decisions.at(-1)?.failure);
      expect(asString(failure.code)).toBe("merge.landing-unverified");
      expect(run.stderr).toContain("merge.landing-unverified");
      expect(
        probe.transportRequests.filter((request) => request.url.endsWith("/merge")),
      ).toHaveLength(1);
    } finally {
      probe.dispose();
    }
  }, 60_000);

  test("a definite 409 sync-required refusal appends no transaction, records the closed failure, reports it and makes no second landing call", async () => {
    await withVerifyHarness(
      "gh565-unfinished-sync-required",
      { configYaml: landingConfig(true) },
      async (harness) => {
        let landingCalls = 0;
        const base = harness.defaultReply;
        harness.setReply((url) => {
          if (url.endsWith("/merge")) {
            landingCalls += 1;
            return { status: 409, body: { message: "Head branch is not up to date" } };
          }
          return base(url);
        });
        const run = await harness.run(["verify", "gates", REF, "--json"]);
        expect(landingCalls).toBe(1);
        expect(readTransactions(harness.store)).toHaveLength(0);
        const decisions = readLandingDecisions(harness.store);
        expect(decisions).toHaveLength(1);
        const failure = asRecord(decisions[0]?.failure);
        expect(asString(failure.code)).toBe("merge.sync-required");
        expect(asString(failure.outcome)).toBeDefined();
        expect(`${run.stdout}\n${run.stderr}`).toContain("merge.sync-required");
        await harness.run(["verify", "gates", REF, "--json"]);
        expect(landingCalls).toBe(1);
        expect(readTransactions(harness.store)).toHaveLength(0);
      },
    );
  }, 60_000);
});

// ---------------------------------------------------------------------------
// AC-13 — session-free resident-daemon landing duty and mergeCodePath.
// ---------------------------------------------------------------------------

describe("AC-13 resident-daemon landing duty cadence and production mergeCodePath", () => {
  test("landingPass runs only when the clock passes the daemon.heartbeat-cycle cadence and the composed runtime reports mergeCodePath present/absent", async () => {
    // Delivered daemon default cadence and lane CI-wait bound.
    const config = resolveConfig();
    expect(config.ok).toBe(true);
    if (config.ok) {
      expect(asRecord(config.value.values.daemon)["heartbeat-cycle"]).toBe(60_000);
      expect(asRecord(config.value.values.lane)["ci-wait"]).toBe(1_800_000);
    }

    const root = await rootModule();
    expect(requireExport(root, ["STATUS_SOURCE_ITEM_LIMIT"], "STATUS_SOURCE_ITEM_LIMIT")).toBe(100);

    const harness = createMountHarness({ label: "gh565-daemon-duty" });
    try {
      const calls: number[] = [];
      const runtime = createDaemonRuntime({
        store: harness.store,
        lock: harness.lock,
        clock: harness.clock,
        settings: {
          ...harness.settings,
          heartbeatIntervalMs: 5_000,
          heartbeatCycleMs: 60_000,
        },
        restartBound: 3,
        recover: {
          readRestarts: () => ({ ok: true, records: [] }),
          appendRestart: (record: unknown) => ({ ok: true, appended: true, record }),
          ensureExhaustion: (record: unknown) => ({ ok: true, appended: true, record }),
          raiseQuestion: () => ({ ok: true, questionId: "q" }),
        },
        newFenceToken: (() => {
          let token = 0;
          return () => {
            token += 1;
            return `fence-${token}`;
          };
        })(),
        newLockToken: (() => {
          let token = 0;
          return () => {
            token += 1;
            return `lock-${token}`;
          };
        })(),
        newInstanceId: () => "instance-gh565",
        pid: 4242,
        openServer: async () => ({
          start: async () => ({ close: () => undefined }),
          expire: () => undefined,
          publishState: () => undefined,
          connections: () => 1,
          stop: () => undefined,
        }),
        landingPass: async () => {
          calls.push(harness.clock.nowMs());
          return { ok: true };
        },
      } as never);
      const started = await runtime.start();
      expect(started.ok).toBe(true);
      if (!started.ok) return;
      await runtime.tick();
      expect(calls).toHaveLength(0);
      harness.clock.advance(30_000);
      await runtime.tick();
      expect(calls).toHaveLength(0);
      harness.clock.advance(30_001);
      await runtime.tick();
      expect(calls).toHaveLength(1);
      harness.clock.advance(60_000);
      await runtime.tick();
      expect(calls).toHaveLength(2);
    } finally {
      harness.dispose();
    }

    const statusHarness = createMountHarness({ label: "gh565-daemon-status" });
    try {
      appendInstance(statusHarness.store, { scope: scopeOf(statusHarness.stateDirectory) });
      appendHeartbeat(statusHarness.store);
      const unreachableTransport = {
        listen: async () => {
          throw { code: "daemon.socket-unreachable" };
        },
        connect: async () => {
          throw { code: "daemon.socket-unreachable" };
        },
      };
      const readMergeCodePath = async (withLanding: boolean): Promise<string> => {
        const composition = mountComposition(statusHarness, {
          transport: unreachableTransport,
          ...(withLanding ? { landingPass: async () => ({ ok: true }) } : {}),
        });
        const runtime = createDaemonCommandRuntime(composition);
        const definition = createDaemonCommandDefinition(runtime);
        const result = (await definition.handler?.({
          positionals: ["status"],
          flags: {},
          global: {},
        } as never)) as JsonRecord;
        const data = asRecord(result.data);
        return asString(data.mergeCodePath) ?? "";
      };
      expect(await readMergeCodePath(true)).toBe("present");
      expect(await readMergeCodePath(false)).toBe("absent");
    } finally {
      statusHarness.dispose();
    }
  }, 60_000);
});

// ---------------------------------------------------------------------------
// AC-08 — retro report --level window landingShadow comparison.
// ---------------------------------------------------------------------------

describe("AC-08 retro window landingShadow listing with closed ceoDecision mapping and agreement table", () => {
  test("derives landed/signed/waived/bounced/held/unobserved by precedence and applies the closed agreement table", async () => {
    await withVerifyHarness("gh565-retro-shadow", {}, async (harness) => {
      const baseMs = Date.parse("2026-12-16T10:00:00.000Z");
      const at = (minutes: number): string => new Date(baseMs + minutes * MINUTE_MS).toISOString();
      const headOf = (digit: string): string => digit.repeat(40);
      const gateOptions = [
        "sign the owner gate",
        "waive with recorded reason",
        "bounce with resume prompt",
      ];
      const heldOptions = [
        "resume lane with CI result",
        "waive with fix ticket as reference",
        "wait for named fix",
      ];
      const seedShadow = (
        ref: string,
        digit: string,
        landingClass: string,
        action: string,
        recordedAt: string,
        reason?: string,
      ): void => {
        seedRawLandingDecision(
          harness.store,
          shadowLandingRecord({
            ref,
            headSha: headOf(digit),
            landingClass,
            action,
            recordedAt,
            ...(reason === undefined ? {} : { reason }),
          }),
          `seed-shadow-${ref}`,
        );
      };
      const seedQuestionWithAnswer = (
        ref: string,
        digit: string,
        prefix: "q-landing" | "q-held",
        options: readonly string[],
        choice: string,
        askedAt: string,
        answeredAt: string,
      ): void => {
        const id = `${prefix}-${ref}-${headOf(digit).slice(0, 12)}`;
        seedQuestion(
          harness.store,
          {
            id,
            ref,
            text: `${prefix === "q-landing" ? "Landing gate open" : "Held landing budget reached"} for ${ref}`,
            options,
            askedAt,
          },
          `seed-q-${ref}`,
        );
        seedAnswer(harness.store, { questionId: id, choice, answeredAt }, `seed-a-${ref}`);
      };
      const seedHeld = (ref: string, digit: string, recordedAt: string): void => {
        const appended = appendMergeHeldLanding(harness.store as never, {
          record: heldRecordPayload({
            ref,
            headSha: headOf(digit),
            recordedAt,
          }) as never,
          fenceToken: `seed-held-${ref}`,
        });
        if (!appended.ok) {
          throw new Error(`held seed refused for ${ref}: ${JSON.stringify(appended.error)}`);
        }
      };

      // GH-901: ready/land + merged transaction (headless, recordedAt >= shadow).
      seedShadow("GH-901", "1", "ready", "land", at(0));
      const tx = appendMergeTransaction(harness.store as never, {
        record: transactionRecord({
          changeRef: "GH-901",
          recordedAt: at(5),
        }) as never,
        fenceToken: "seed-tx-GH-901",
      });
      if (!tx.ok) throw new Error(`transaction seed refused: ${JSON.stringify(tx.error)}`);

      // GH-902: gate/wake + answered q-landing "sign the owner gate" -> signed.
      seedShadow("GH-902", "2", "gate", "wake", at(1));
      seedQuestionWithAnswer(
        "GH-902",
        "2",
        "q-landing",
        gateOptions,
        "sign the owner gate",
        at(1),
        at(2),
      );

      // GH-903: held/hold + merge.held-landing held record -> held.
      seedShadow("GH-903", "3", "held", "hold", at(2), "ci-not-green");
      seedHeld("GH-903", "3", at(3));

      // GH-904: gate/wake + answered q-landing waive choice -> waived (agree).
      seedShadow("GH-904", "4", "gate", "wake", at(3));
      seedQuestionWithAnswer(
        "GH-904",
        "4",
        "q-landing",
        gateOptions,
        "waive with recorded reason",
        at(3),
        at(4),
      );

      // GH-905: ready/land + answered q-landing bounce choice -> bounced (disagree).
      seedShadow("GH-905", "5", "ready", "land", at(4));
      seedQuestionWithAnswer(
        "GH-905",
        "5",
        "q-landing",
        gateOptions,
        "bounce with resume prompt",
        at(4),
        at(5),
      );

      // GH-906: gate/wake + merge.held-landing held -> held (disagree for gate).
      seedShadow("GH-906", "6", "gate", "wake", at(5));
      seedHeld("GH-906", "6", at(6));

      // GH-907: held/hold + q-held resume choice -> bounced (disagree).
      seedShadow("GH-907", "7", "held", "hold", at(6), "finding-open");
      seedQuestionWithAnswer(
        "GH-907",
        "7",
        "q-held",
        heldOptions,
        "resume lane with CI result",
        at(6),
        at(7),
      );

      // GH-908: ready/land with no CEO evidence -> unobserved.
      seedShadow("GH-908", "8", "ready", "land", at(7));

      // GH-909: gate/wake + unanswered/unknown choice -> unobserved fallthrough.
      seedShadow("GH-909", "9", "gate", "wake", at(8));
      seedQuestionWithAnswer(
        "GH-909",
        "9",
        "q-landing",
        gateOptions,
        "an unknown choice",
        at(8),
        at(9),
      );

      // GH-910: held/hold + q-held wait choice -> held (agree).
      seedShadow("GH-910", "a", "held", "hold", at(9), "evidence-unavailable");
      seedQuestionWithAnswer(
        "GH-910",
        "a",
        "q-held",
        heldOptions,
        "wait for named fix",
        at(9),
        at(10),
      );

      // GH-911: gate/wake + q-held waive choice -> waived (agree for gate).
      seedShadow("GH-911", "b", "gate", "wake", at(10));
      seedQuestionWithAnswer(
        "GH-911",
        "b",
        "q-held",
        heldOptions,
        "waive with fix ticket as reference",
        at(10),
        at(11),
      );

      // GH-912: ready/land with both a merged transaction and a waiver:
      // transaction precedence yields landed (agree).
      seedShadow("GH-912", "c", "ready", "land", at(11));
      const tx2 = appendMergeTransaction(harness.store as never, {
        record: transactionRecord({
          changeRef: "GH-912",
          recordedAt: at(12),
        }) as never,
        fenceToken: "seed-tx-GH-912",
      });
      if (!tx2.ok) throw new Error(`transaction2 seed refused: ${JSON.stringify(tx2.error)}`);
      const waiverAppend = appendMergeWaiver(harness.store as never, {
        record: waiverRecord({
          changeRef: "GH-912",
          authorizedAt: at(12),
        }) as never,
        fenceToken: "seed-waiver-GH-912",
      });
      if (!waiverAppend.ok) {
        throw new Error(`waiver seed refused: ${JSON.stringify(waiverAppend.error)}`);
      }

      harness.setClock(() => at(20));
      const report = await harness.run(["retro", "report", "--level", "window", "--json"]);
      expect(report.exitCode, report.stderr).toBe(0);
      const data = asRecord(report.envelope?.data);
      expect(data.level).toBe("window");
      const listing = data.landingShadow;
      expect(Array.isArray(listing)).toBe(true);
      const entries = Array.isArray(listing) ? (listing as readonly JsonRecord[]) : [];
      expect(entries).toHaveLength(12);
      expect(data.landingShadowOmitted).toBe(0);
      expect(data.landingShadowCounts).toMatchObject({
        agree: 7,
        disagree: 3,
        unobserved: 2,
      });
      const byRef = new Map<string, JsonRecord>();
      for (const entry of entries) {
        const ref = asString(entry.ref);
        if (ref !== undefined) byRef.set(ref, entry);
      }
      const expected: readonly (readonly [string, string, string, string, string, string])[] = [
        ["GH-901", "ready", "land", "landed", "agree", headOf("1")],
        ["GH-902", "gate", "wake", "signed", "agree", headOf("2")],
        ["GH-903", "held", "hold", "held", "agree", headOf("3")],
        ["GH-904", "gate", "wake", "waived", "agree", headOf("4")],
        ["GH-905", "ready", "land", "bounced", "disagree", headOf("5")],
        ["GH-906", "gate", "wake", "held", "disagree", headOf("6")],
        ["GH-907", "held", "hold", "bounced", "disagree", headOf("7")],
        ["GH-908", "ready", "land", "unobserved", "unobserved", headOf("8")],
        ["GH-909", "gate", "wake", "unobserved", "unobserved", headOf("9")],
        ["GH-910", "held", "hold", "held", "agree", headOf("a")],
        ["GH-911", "gate", "wake", "waived", "agree", headOf("b")],
        ["GH-912", "ready", "land", "landed", "agree", headOf("c")],
      ];
      for (const [ref, cls, action, ceoDecision, agreement, headSha] of expected) {
        const entry = byRef.get(ref);
        expect(entry, ref).toBeDefined();
        expect(entry, ref).toMatchObject({
          ref,
          headSha,
          class: cls,
          engineAction: action,
          ceoDecision,
          agreement,
        });
      }
      // Change report keeps its four delivered keys plus optional spend, and
      // collect --level window keeps the owning-story refusal.
      const change = await harness.run(["retro", "report", "--level", "change", "--json"]);
      expect(change.exitCode, change.stderr).toBe(0);
      const changeData = asRecord(change.envelope?.data);
      expect(
        Object.keys(changeData)
          .filter((key) => key !== "spend")
          .sort(),
      ).toEqual(["evidenceRefs", "findings", "followThrough", "level"]);
      const collect = await harness.run(["retro", "collect", "--level", "window", "--json"]);
      expect(collect.exitCode).toBe(1);
      expect(asRecord(collect.envelope?.error).code).toBe("input.value.rejected");
    });
  }, 60_000);
});

// ---------------------------------------------------------------------------
// AC-12 — concurrent landing and wake rehearsal.
// ---------------------------------------------------------------------------

describe("AC-12 concurrent landing and wake rehearsal", () => {
  test("concurrent ready passes yield one decision record, one transaction and at most one landing call with no torn record", async () => {
    await withVerifyHarness(
      "gh565-concurrent-ready",
      { configYaml: landingConfig(true) },
      async (harness) => {
        let landingCalls = 0;
        harness.setReply((url) => {
          if (url.endsWith("/merge")) landingCalls += 1;
          return harness.defaultReply(url);
        });
        const [first, second] = await Promise.all([
          harness.run(["verify", "gates", REF, "--json"]),
          harness.run(["verify", "gates", REF, "--json"]),
        ]);
        expect(first.exitCode).toBeDefined();
        expect(second.exitCode).toBeDefined();
        expect(landingCalls).toBeLessThanOrEqual(1);
        expect(landingCalls).toBe(1);
        const decisions = readLandingDecisions(harness.store).filter(
          (record) => record.changeRef === REF && record.headSha === harness.headSha,
        );
        expect(decisions).toHaveLength(1);
        expect(decisions[0]).toMatchObject({
          class: "ready",
          action: "land",
          applied: true,
          engineOwned: true,
        });
        expect(readTransactions(harness.store)).toHaveLength(1);
        const rawRead = (harness.store as unknown as StoreLike).readRecords(LANDING_PREFIX);
        expect(asRecord(rawRead).ok).toBe(true);
      },
    );
  }, 60_000);

  test("concurrent gate passes yield one decision record and exactly one deterministic wake question with no landing", async () => {
    await withVerifyHarness(
      "gh565-concurrent-wake",
      { configYaml: landingConfig(true), withOpenGate: true },
      async (harness) => {
        let landingCalls = 0;
        harness.setReply((url) => {
          if (url.endsWith("/merge")) landingCalls += 1;
          return harness.defaultReply(url);
        });
        const [first, second] = await Promise.all([
          harness.run(["verify", "gates", REF, "--json"]),
          harness.run(["verify", "gates", REF, "--json"]),
        ]);
        expect(first.exitCode).toBeDefined();
        expect(second.exitCode).toBeDefined();
        expect(landingCalls).toBe(0);
        expect(readTransactions(harness.store)).toHaveLength(0);
        const expectedId = `q-landing-${REF}-${harness.headSha.slice(0, 12)}`;
        const questions = landingQuestionOf(harness.store).filter(
          (question) => question.id === expectedId,
        );
        expect(questions).toHaveLength(1);
        const decisions = readLandingDecisions(harness.store).filter(
          (record) => record.changeRef === REF && record.headSha === harness.headSha,
        );
        expect(decisions).toHaveLength(1);
        expect(decisions[0]).toMatchObject({ class: "gate", action: "wake" });
        const rawRead = (harness.store as unknown as StoreLike).readRecords(LANDING_PREFIX);
        expect(asRecord(rawRead).ok).toBe(true);
      },
    );
  }, 60_000);
});
