/**
 * TC-43 (GH-436, AC-44; PROOF-45) — the tool records each state's completion
 * itself through the shipped entrypoint.
 *
 * A PM drives `workflow next` over one real scratch checkout. Each run whose
 * folded state's guard passes appends exactly one `phase.transition` with
 * operation `complete` for the state it leaves and commits it; the fold advances
 * and `workflow status` shows the next state. A red or unknown guard, and a
 * state already complete, append nothing, and no step event is backfilled.
 *
 * The producer reads the facts a delivered surface supplies: the capsule events
 * (gate outcomes, step.done, review.verdict, phase.transition), the contract, the
 * handover store and the PM's pm-notes PR-URL note. The scratch seeds the intake,
 * preflight and review states as already recorded so the five runs exercise the
 * producer across contract, delivery, gates, dod and pr in one sequence; the PR
 * URL is simulated by the pm-notes note the lifecycle already records, because a
 * scratch checkout has no tracker to read.
 */
import { afterEach, describe, expect, test } from "bun:test";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import {
  buildReviewVerdict,
  capsulePhaseEventKey,
  DELIVERY_STATIC_CHECK_BUDGET_MS,
  evidenceVaultRules,
  extractFirstFailingFile,
  failingDiagnosticExcerpt,
  gateRunOutputTail,
  obligationEnvironmentFingerprint,
} from "@delivery-os/core";
import type {
  BrandIdentity,
  CapsuleEvent,
  ContractDocument,
  ContractYamlPort,
  CredentialPort,
} from "@delivery-os/core/contracts";
import { parseDocument } from "yaml";
import { createNodeEvidenceVaultStore } from "../../packages/adapters/src/host/evidence-vault";
import {
  createWorkflowCommandDefinition,
  type WorkflowCommandRuntime,
  type WorkflowStaticCheckRunner,
} from "../../packages/cli/src/commands/workflow";
import { runEntrypoint } from "../../packages/cli/src/entrypoint";
import type { CommandProgram } from "../../packages/cli/src/index";
import { runCli } from "../../packages/cli/src/index";
import {
  createProductionComposer,
  type ProductionCompositionFacts,
} from "../../packages/cli/src/production";
import { parseContractDocument } from "../../packages/core/src/domain/contract-document";
import { createRepository, git } from "../fixtures/projects/temp-repos";
import { bufferSink, SYNTHETIC_BRAND } from "../golden/helpers";

const MILESTONE = "M4: test milestone";

const CONFIG = [
  "commandPolicy:",
  "  allow:",
  "    - [git, diff]",
  "verify:",
  "  suite-map:",
  '    schemaVersion: "delivery.verify.suite-map.v1"',
  "    jobs:",
  '      - job: "bun check"',
  "        suites:",
  "          - tests",
  "          - lint",
  "    local:",
  "      - tests",
  "      - lint",
  "provider:",
  "  profiles:",
  "    profiles:",
  "      delivery:",
  "        tier: standard",
  "        providers: []",
  "        seats:",
  "          coder: {model: deepseek/deepseek-flash, pacingClass: judgment, capability: text-only}",
  "",
].join("\n");

const CI = [
  "jobs:",
  "  check:",
  "    name: pnpm check",
  "    runs-on: ubuntu-latest",
  "    steps:",
  "      - run: git diff --check",
  "      - run: pnpm check",
  "",
].join("\n");

const CLEAN_STATIC_RUNNER: WorkflowStaticCheckRunner = async () => ({
  exitCode: 0,
  timedOut: false,
  stdout: "",
  stderr: "",
});

const STATIC_CHECK_FAILURE_HINT = "Fix the reported static-check failure and re-run workflow next.";

const CONTRACT = (
  ref: string,
  activeFlags: readonly string[] = [],
  staticChecks?: readonly string[],
): string =>
  [
    'schemaVersion: "change.contract.v1"',
    `changeRef: "${ref}"`,
    "revision: 1",
    'generatedBy: "contract set@0.1.0"',
    'title: "the guard completion probe"',
    'kind: "feature"',
    `milestone: "${MILESTONE}"`,
    "goal:",
    '  statement: "the guard completion probe"',
    "  docs: none",
    "  scope:",
    "    in:",
    '      - "the probe"',
    "    interfaces: []",
    "  nonGoals: []",
    "criteria:",
    '  - {id: "AC-01", type: "example", statement: "the probe runs"}',
    "facts: []",
    "decisions:",
    "  taken: []",
    "  openQuestions: []",
    "proofs:",
    "  obligations:",
    '    - {id: "PROOF-01", criterion: "AC-01", establishes: "the probe runs", observable: "the test result", predicate: "it exits zero", method: "test", notProven: "an unrun probe", test: "TC-01", expectedOnBase: "red", requiredForMerge: true}',
    "  tests:",
    '    - {id: "TC-01", path: "tests/behaviour/probe.test.ts", case: "the probe runs"}',
    "work:",
    "  phases:",
    '    - id: "PH-01"',
    '      title: "Deliver the probe"',
    '      goal: "the probe lands"',
    '      criteria: ["AC-01"]',
    "      paths:",
    '        - "src/probe.ts"',
    "      steps:",
    '        - id: "PH-01-S01"',
    '          action: "Write the probe"',
    '          verify: [{gate: "pnpm check"}]',
    '        - id: "PH-01-S02"',
    '          action: "Test the probe"',
    '          verify: [{gate: "pnpm check"}]',
    '      verify: [{gate: "pnpm check"}]',
    "      dependsOn: []",
    "      handover:",
    "        required: true",
    "        nextInputs: []",
    ...(staticChecks === undefined
      ? []
      : [`  staticChecks: [${staticChecks.map((check) => `"${check}"`).join(", ")}]`]),
    "flags:",
    `  active: [${activeFlags.map((flag) => `"${flag}"`).join(", ")}]`,
    "  removed: []",
    "  risks: []",
    "",
  ].join("\n");

const PM_NOTES = (ref: string): string =>
  [
    `change_id: ${ref}`,
    'title: "the guard completion probe"',
    "notes:",
    '  - text: "pull request https://example.test/acme/probe/pull/7 is open"',
    "    type: info",
    '    date: "2026-12-07"',
    "",
  ].join("\n");

const HANDOVERS = (ref: string): string =>
  [
    'schemaVersion: "change.handover.v1"',
    `changeRef: "${ref}"`,
    "revision: 1",
    'generatedBy: "step handover@0.1.0"',
    "handovers:",
    '  - {phase: "PH-01", done: ["the probe is written"], deviations: [],',
    "     openRisks: [], nextInputs: []}",
    "",
  ].join("\n");

const SEED_TIME = "2026-12-07T10:00:00.000Z";

const seedLine = (
  ref: string,
  sequence: number,
  kind: CapsuleEvent["kind"],
  writer: string,
  payload: Readonly<Record<string, unknown>>,
  eventKey = `seed-${sequence}`,
): string =>
  `${JSON.stringify({
    schemaId: "delivery.capsule.event.v3",
    sequence,
    eventKey,
    workItemRef: ref,
    runId: "seed",
    kind,
    writer,
    occurredAt: SEED_TIME,
    payload,
  })}\n`;

const complete = (ref: string, sequence: number, state: string): string =>
  seedLine(ref, sequence, "phase.transition", "phase", {
    phaseId: state,
    operation: "complete",
    outcome: "landed",
  });

const lintGate = (ref: string, sequence: number, verdict: "pass" | "fail"): string =>
  seedLine(ref, sequence, "gate.outcome", "verify", {
    gateSet: "change.lint.v1",
    headSha: "0".repeat(40),
    gates: [{ gateId: "parse-and-schema", verdict, reason: verdict === "pass" ? "clean" : "red" }],
  });

const mergeGate = (ref: string, sequence: number): string =>
  seedLine(ref, sequence, "gate.outcome", "verify", {
    gateSet: "delivery.merge.gates.v1:check",
    headSha: "0".repeat(40),
    gates: [{ gateId: "check", verdict: "pass", reason: "clean" }],
  });

const waiverGate = (ref: string, sequence: number): string =>
  seedLine(ref, sequence, "gate.run", "verify", {
    subject: "PROOF-01",
    leg: "candidate",
    tree: "waiver",
    candidate: "waiver",
    command: [],
    status: "WAIVED",
    counts: { selected: 0, executed: 0, passed: 0, failed: 0, skipped: 0 },
    durationMs: 0,
    environment: "waiver",
    evidence: `waiver:${ref}:PROOF-01:2099-12-31`,
    waiverReason: "the probe's proof is covered by a recorded exception",
    waiverExpiresAt: "2099-12-31",
    waiverApprovedBy: "owner",
  });

const preflightGate = (ref: string, sequence: number): string =>
  seedLine(ref, sequence, "gate.outcome", "verify", {
    gateSet: "change.preflight.v1",
    headSha: "0".repeat(40),
    gates: [{ gateId: "citations", verdict: "pass", reason: "clean" }],
  });

const flagConfirmed = (
  ref: string,
  sequence: number,
  revision: number | undefined,
  flag = "contract",
): string =>
  seedLine(ref, sequence, "change.classified", "contract", {
    flag,
    flags: [flag],
    ...(revision === undefined ? {} : { revision }),
    reason: `confirmed ${flag}`,
    changeRef: ref,
  });

/** A seed whose nine lifecycle states are all recorded complete. */
const allCompleteEvents = (ref: string): string =>
  [
    seedLine(ref, 1, "capsule.opened", "contract", {
      contractVersion: "delivery.capsule.v1",
      workItemRef: ref,
    }),
    complete(ref, 2, "intake"),
    complete(ref, 3, "preflight"),
    complete(ref, 4, "contract"),
    complete(ref, 5, "pre_code_read"),
    complete(ref, 6, "delivery"),
    complete(ref, 7, "review"),
    complete(ref, 8, "gates"),
    complete(ref, 9, "dod"),
    complete(ref, 10, "pr"),
  ].join("");

const stepDone = (ref: string, sequence: number, step: string): string =>
  seedLine(ref, sequence, "step.done", "step", {
    step,
    phase: "PH-01",
    role: "coder",
  });

type ReviewVerdictSeed = {
  readonly reader?: string;
  readonly round?: number;
  readonly verdict?: "pass" | "fail";
  readonly eventKey?: string;
};

const reviewVerdict = (ref: string, sequence: number, options: ReviewVerdictSeed = {}): string => {
  const reader = options.reader ?? "reviewer";
  const round = options.round ?? 1;
  const verdict = options.verdict ?? "pass";
  const built = buildReviewVerdict({ changeRef: ref, reader, round, verdict });
  if (!built.ok) throw new Error(`${built.code}: ${built.detail}`);
  return seedLine(
    ref,
    sequence,
    "review.verdict",
    "review",
    { iteration: round, verdict },
    options.eventKey ?? built.request.eventKey,
  );
};

const reviewFinding = (
  ref: string,
  sequence: number,
  options: {
    readonly id: string;
    readonly raisedBy: "pre-code-reader" | "reviewer";
    readonly status?: "raised" | "resolved" | "closed" | "withdrawn" | "accepted";
    readonly round?: number;
    readonly materiality?: "material" | "useful" | "cosmetic";
  },
): string =>
  seedLine(ref, sequence, "review.finding", "review", {
    id: options.id,
    status: options.status ?? "closed",
    category: "code",
    raisedBy: options.raisedBy,
    materiality: options.materiality ?? "material",
    round: options.round ?? 1,
    summary: `a ${options.raisedBy} material finding`,
  });

/**
 * The full seed: intake, preflight and review already recorded, the contract's
 * lint gate green, the merge gates green, both steps done and the review passed.
 */
const passingEvents = (ref: string): string =>
  [
    seedLine(ref, 1, "capsule.opened", "contract", {
      contractVersion: "delivery.capsule.v1",
      workItemRef: ref,
    }),
    complete(ref, 2, "intake"),
    complete(ref, 3, "preflight"),
    complete(ref, 4, "review"),
    stepDone(ref, 5, "PH-01-S01"),
    stepDone(ref, 6, "PH-01-S02"),
    lintGate(ref, 7, "pass"),
    mergeGate(ref, 8),
    reviewVerdict(ref, 9),
    waiverGate(ref, 10),
  ].join("");

/** The delivery-ready seed for the GH-581 static-check gate (light shape, state delivery). */
const deliveryReadyEvents = (ref: string): string =>
  [
    seedLine(ref, 1, "capsule.opened", "contract", {
      contractVersion: "delivery.capsule.v1",
      workItemRef: ref,
    }),
    complete(ref, 2, "intake"),
    complete(ref, 3, "preflight"),
    complete(ref, 4, "contract"),
    stepDone(ref, 5, "PH-01-S01"),
    stepDone(ref, 6, "PH-01-S02"),
  ].join("");

const eventsFromJsonl = (text: string): CapsuleEvent[] =>
  text
    .split("\n")
    .filter((line) => line.length > 0)
    .map((line) => JSON.parse(line) as CapsuleEvent);

/**
 * The GH-517 seed: every state before gates is complete, both steps landed, the
 * review passed, and no delivery gate outcome is recorded yet.
 */
const gatesReadyEvents = (ref: string): string =>
  [
    seedLine(ref, 1, "capsule.opened", "contract", {
      contractVersion: "delivery.capsule.v1",
      workItemRef: ref,
    }),
    complete(ref, 2, "intake"),
    complete(ref, 3, "preflight"),
    complete(ref, 4, "contract"),
    complete(ref, 5, "delivery"),
    complete(ref, 6, "review"),
    stepDone(ref, 7, "PH-01-S01"),
    stepDone(ref, 8, "PH-01-S02"),
    reviewVerdict(ref, 9),
    waiverGate(ref, 10),
  ].join("");

/** A minimal seed whose current state is `contract` and no other progress. */
const contractOnlyEvents = (ref: string, lint: "pass" | "fail" | "absent"): string => {
  const lines = [
    seedLine(ref, 1, "capsule.opened", "contract", {
      contractVersion: "delivery.capsule.v1",
      workItemRef: ref,
    }),
    complete(ref, 2, "intake"),
  ];
  if (lint !== "absent") lines.push(lintGate(ref, 3, lint));
  return lines.join("");
};

type Probe = {
  readonly root: string;
  readonly home: string;
  readonly stateRoot: string;
  readonly program: CommandProgram;
  readonly verifyProgram: CommandProgram;
  readonly reviewProgram: CommandProgram;
  readonly brand: BrandIdentity;
};

let root: string | undefined;
const SAVED = {
  GIT_CONFIG_GLOBAL: process.env.GIT_CONFIG_GLOBAL,
  GIT_CONFIG_SYSTEM: process.env.GIT_CONFIG_SYSTEM,
  GIT_AUTHOR_NAME: process.env.GIT_AUTHOR_NAME,
  GIT_AUTHOR_EMAIL: process.env.GIT_AUTHOR_EMAIL,
  GIT_COMMITTER_NAME: process.env.GIT_COMMITTER_NAME,
  GIT_COMMITTER_EMAIL: process.env.GIT_COMMITTER_EMAIL,
};
afterEach(() => {
  if (root !== undefined) rmSync(root, { recursive: true, force: true });
  root = undefined;
  for (const [key, value] of Object.entries(SAVED)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

const folderOf = (ref: string): string =>
  `doc/changes/2026-12/2026-12-07--${ref}--guard-completion-probe`;

/** Seed one change whose contract, notes, handovers and events are committed. */
const seedChange = (
  repo: string,
  ref: string,
  events: string,
  options: {
    readonly lint: "pass" | "fail" | "absent";
    readonly flags?: readonly string[];
    readonly staticChecks?: readonly string[];
  } = {
    lint: "pass",
  },
): void => {
  const folder = folderOf(ref);
  mkdirSync(join(repo, folder), { recursive: true });
  writeFileSync(
    join(repo, folder, `chg-${ref}-contract.yaml`),
    CONTRACT(ref, options.flags ?? [], options.staticChecks),
    "utf8",
  );
  writeFileSync(join(repo, folder, `chg-${ref}-pm-notes.yaml`), PM_NOTES(ref), "utf8");
  writeFileSync(join(repo, folder, `chg-${ref}-handovers.yaml`), HANDOVERS(ref), "utf8");
  writeFileSync(join(repo, folder, "events.jsonl"), events, "utf8");
  void options;
};

type BuildProbeOptions = {
  /** `null` omits the seam so production's real-child default runner runs. */
  readonly staticCheckRunner?: WorkflowStaticCheckRunner | null;
  /** A small budget seam for the production default real-child timeout proof. */
  readonly staticCheckBudgetMs?: number;
  readonly clock?: { readonly nowMs: () => number; readonly nowIso: () => string };
  readonly environment?: (context: {
    readonly home: string;
    readonly stateRoot: string;
    readonly repo: string;
  }) => Readonly<Record<string, string | undefined>>;
};

const buildProbe = async (
  refs: readonly string[],
  seed: (repo: string) => void,
  options: BuildProbeOptions = {},
): Promise<Probe> => {
  process.env.GIT_CONFIG_GLOBAL = "/dev/null";
  process.env.GIT_CONFIG_SYSTEM = "/dev/null";
  process.env.GIT_AUTHOR_NAME = "GH-436 fixture";
  process.env.GIT_AUTHOR_EMAIL = "fixture@example.invalid";
  process.env.GIT_COMMITTER_NAME = "GH-436 fixture";
  process.env.GIT_COMMITTER_EMAIL = "fixture@example.invalid";
  mkdirSync(join(process.cwd(), "tmp", "tmpdir"), { recursive: true });
  const base = mkdtempSync(join(process.cwd(), "tmp", "tmpdir", "gh436-guard-"));
  const repo = createRepository(base, "checkout");
  git(repo, ["branch", "-m", "main-tools"]);
  mkdirSync(join(repo, ".jaiship"), { recursive: true });
  writeFileSync(join(repo, ".jaiship/config.yaml"), CONFIG, "utf8");
  mkdirSync(join(repo, SYNTHETIC_BRAND.configDirectoryName), { recursive: true });
  writeFileSync(join(repo, SYNTHETIC_BRAND.configDirectoryName, "config.yaml"), CONFIG, "utf8");
  writeFileSync(
    join(repo, "package.json"),
    JSON.stringify({
      name: "gh517-fixture",
      private: true,
      scripts: { check: "printf '1 pass\\n0 fail\\nRan 1 test across 1 file.\\n'" },
    }),
    "utf8",
  );
  mkdirSync(join(repo, ".github/workflows"), { recursive: true });
  writeFileSync(join(repo, ".github/workflows/ci.yml"), CI, "utf8");
  mkdirSync(join(repo, "src"), { recursive: true });
  writeFileSync(join(repo, "src/probe.ts"), "export const probe = 1;\n", "utf8");
  mkdirSync(join(repo, "doc/planning/concepts"), { recursive: true });
  copyFileSync(
    join(process.cwd(), "doc/planning/concepts/id-prefix-register.yaml"),
    join(repo, "doc/planning/concepts/id-prefix-register.yaml"),
  );
  seed(repo);
  git(repo, ["add", "-A"]);
  git(repo, ["commit", "-m", "chore: seed the production inputs", "-m", "Role: contract-author"]);
  git(repo, ["checkout", "-B", `feat/${refs[0]}/guard-completion-probe`]);
  const home = join(base, "home");
  mkdirSync(home, { recursive: true });
  const stateRoot = join(base, "state");
  mkdirSync(stateRoot, { recursive: true });
  const brand = SYNTHETIC_BRAND;
  const extraEnvironment = options.environment?.({ home, stateRoot, repo }) ?? {};
  const composer = createProductionComposer({
    harnessVersionProbe: async () => ({ status: "answered" as const, stdout: "opencode v2.3.2" }),
    ...(options.staticCheckRunner === null
      ? {}
      : { staticCheckRunner: options.staticCheckRunner ?? CLEAN_STATIC_RUNNER }),
    ...(options.staticCheckBudgetMs === undefined
      ? {}
      : { staticCheckBudgetMs: options.staticCheckBudgetMs }),
    ...(options.clock === undefined ? {} : { clock: options.clock }),
    environment: {
      HOME: home,
      PATH: `${dirname(process.execPath)}:/usr/bin:/bin`,
      GIT_CONFIG_GLOBAL: "/dev/null",
      GIT_CONFIG_SYSTEM: "/dev/null",
      EXAMPLE_PRODUCT_STATE_DIR: stateRoot,
      ...extraEnvironment,
    },
    cwd: repo,
    homeDirectory: home,
    workingName: brand.binaryName,
    processId: 4242,
    signalHost: { once: () => undefined, removeListener: () => undefined },
  });
  const program = await composer(brand, { command: "workflow", groupScoped: false });
  const verifyProgram = await composer(brand, { command: "verify", groupScoped: false });
  const reviewProgram = await composer(brand, { command: "review", groupScoped: false });
  root = repo;
  return {
    root: repo,
    home,
    stateRoot,
    program: program as CommandProgram,
    verifyProgram: verifyProgram as CommandProgram,
    reviewProgram: reviewProgram as CommandProgram,
    brand,
  };
};

/** Seed one fresh PASS candidate gate.run with a matching vault body. */
const seedFreshProof = (probe: Probe, ref: string, obligationId: string): void => {
  const marker = JSON.parse(
    readFileSync(join(probe.root, ".git", "project-identity.json"), "utf8"),
  ) as Record<string, unknown>;
  const keyField = ["project", "Key"].join("");
  const cloneKey = typeof marker[keyField] === "string" ? (marker[keyField] as string) : undefined;
  if (cloneKey === undefined) throw new Error("the probe's project marker is unreadable");
  const candidate = git(probe.root, ["rev-parse", "HEAD"]).trim();
  const tree = git(probe.root, ["rev-parse", "HEAD^{tree}"]).trim();
  const environmentFingerprint = obligationEnvironmentFingerprint({
    platform: process.platform,
    arch: process.arch,
    bunVersion: process.versions.bun ?? "unknown",
    pnpmVersion: "unknown",
    nodeVersion: process.versions.node ?? "unknown",
  });
  const body = Buffer.from("1 pass\n0 fail\n", "utf8");
  const vault = createNodeEvidenceVaultStore({
    stateRoot: join(probe.stateRoot, "projects", cloneKey),
    rules: evidenceVaultRules,
  });
  const nowIso = "2026-12-07T10:00:00.000Z";
  const put = vault.put({
    context: {
      repositoryId: cloneKey,
      changeRef: ref,
      changeId: `${cloneKey}:${ref}`,
      commit: candidate,
      tree,
      environmentFingerprint,
      attemptId: "seed-proof",
      nowMs: Date.parse(nowIso),
      nowIso,
    },
    kind: "test-execution",
    summary: "the obligation passes on the candidate",
    body: new Uint8Array(body),
    trustLevel: "tool-observed",
    producer: { role: "tool", command: "obligation run", toolVersion: "0.0.0" },
  });
  if (!put.ok) throw new Error(`the probe vault refused the proof body: ${put.detail}`);
  const eventsFile = join(probe.root, folderOf(ref), "events.jsonl");
  const existing = readFileSync(eventsFile, "utf8");
  const lines = existing.split("\n").filter((line) => line.length > 0);
  const gateRun = seedLine(ref, lines.length + 1, "gate.run", "verify", {
    subject: obligationId,
    leg: "candidate",
    tree,
    candidate,
    command: ["bun", "test"],
    status: "PASS",
    counts: { selected: 1, executed: 1, passed: 1, failed: 0, skipped: 0 },
    durationMs: 1,
    environment: environmentFingerprint,
    evidence: put.ref,
  });
  const mergeBase = git(probe.root, ["merge-base", "HEAD", "main-tools"]).trim();
  const baseRun = seedLine(ref, lines.length + 2, "gate.run", "verify", {
    subject: obligationId,
    leg: "base",
    tree,
    candidate,
    mergeBase,
    command: ["bun", "test"],
    status: "FAIL",
    counts: { selected: 1, executed: 1, passed: 0, failed: 1, skipped: 0 },
    durationMs: 1,
    environment: environmentFingerprint,
    evidence: put.ref,
  });
  writeFileSync(eventsFile, `${existing}${gateRun}${baseRun}`, "utf8");
};

type Run = { readonly exitCode: number; readonly envelope?: Record<string, unknown> };

const runWith = async (
  program: CommandProgram,
  probe: Probe,
  argv: readonly string[],
): Promise<Run> => {
  const stdout = bufferSink();
  const stderr = bufferSink();
  const exitCode = await runCli(
    ["--json", ...argv],
    { stdout, stderr },
    {
      brand: probe.brand,
      clock: { now: () => 1 },
      newRunId: () => "run-guard-completion",
      secrets: [],
      program,
    },
  );
  const text = stdout.value.trim();
  return {
    exitCode,
    ...(text.length === 0 ? {} : { envelope: JSON.parse(text) as Record<string, unknown> }),
  };
};

const run = (probe: Probe, argv: readonly string[]): Promise<Run> =>
  runWith(probe.program, probe, argv);

const runReview = (probe: Probe, argv: readonly string[]): Promise<Run> =>
  runWith(probe.reviewProgram, probe, argv);

const dataOf = (outcome: Run): Record<string, unknown> =>
  (outcome.envelope?.data ?? {}) as Record<string, unknown>;

const factById = (
  data: Record<string, unknown>,
  id: string,
): Record<string, unknown> | undefined => {
  const facts = data.facts;
  if (!Array.isArray(facts)) return undefined;
  return (facts as Record<string, unknown>[]).find((fact) => fact.id === id);
};

const eventsOf = (repo: string, ref: string): CapsuleEvent[] => {
  const file = join(repo, folderOf(ref), "events.jsonl");
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8")
    .split("\n")
    .filter((line) => line.length > 0)
    .map((line) => JSON.parse(line) as CapsuleEvent);
};

const completionsOf = (events: readonly CapsuleEvent[]): Map<string, number> => {
  const counts = new Map<string, number>();
  for (const event of events) {
    if (event.kind !== "phase.transition") continue;
    const payload = event.payload as Record<string, unknown>;
    if (payload.operation !== "complete") continue;
    const state = typeof payload.phaseId === "string" ? payload.phaseId : "";
    counts.set(state, (counts.get(state) ?? 0) + 1);
  }
  return counts;
};

const stepDoneCount = (events: readonly CapsuleEvent[]): number =>
  events.filter((event) => event.kind === "step.done").length;

describe("TC-43 the tool records each state completion when its guard passes", () => {
  test("a PM leaves contract, delivery, gates, dod and pr through the shipped entrypoint", async () => {
    const ref = "GH-901";
    const probe = await buildProbe([ref], (repo) => {
      seedChange(repo, ref, passingEvents(ref));
    });
    const stepsBefore = stepDoneCount(eventsOf(probe.root, ref));
    expect(stepsBefore).toBe(2);

    const planned: readonly { readonly leaves: string; readonly next: string }[] = [
      { leaves: "contract", next: "delivery" },
      { leaves: "delivery", next: "gates" },
      { leaves: "gates", next: "dod" },
      { leaves: "dod", next: "pr" },
      { leaves: "pr", next: "pr" },
    ];

    const before = eventsOf(probe.root, ref).length;
    for (const [index, step] of planned.entries()) {
      const runResult = await run(probe, ["workflow", "next", ref]);
      expect(runResult.exitCode).toBe(0);
      const data = dataOf(runResult);
      // The command prints the state that now stands, one step on.
      expect(data.state).toBe(step.next);
      // The events-only path discloses its own event read (AC-47, TC-46).
      if (step.leaves === "delivery") {
        expect(data.factSource).toBe("events");
        expect(data.factSources).toBeUndefined();
      }
      expect(data.completed).toEqual({
        state: step.leaves,
        verdict: "pass",
        ordinal: expect.any(Number),
      });

      const events = eventsOf(probe.root, ref);
      // Exactly one new event, and it is the completion for the state it left.
      expect(events.length).toBe(before + index + 1);
      const appended = events[events.length - 1];
      expect(appended?.kind).toBe("phase.transition");
      expect(appended?.writer).toBe("phase");
      const payload = appended?.payload as Record<string, unknown>;
      expect(payload).toEqual({
        phaseId: step.leaves,
        operation: "complete",
        outcome: "landed",
      });
      // The time is the tool's, stamped on the envelope, never in the payload.
      expect(Object.keys(payload).sort()).toEqual(["operation", "outcome", "phaseId"]);
      expect(appended?.occurredAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u);

      // `workflow status` reads the same fold and shows the advanced state.
      const status = dataOf(await run(probe, ["workflow", "status", ref]));
      expect(status.state).toBe(step.next);
    }

    // The five states each carry exactly one completion.
    const completions = completionsOf(eventsOf(probe.root, ref));
    for (const state of ["contract", "delivery", "gates", "dod", "pr"]) {
      expect(completions.get(state)).toBe(1);
    }
    // No step event was backfilled: the producer wrote completions only.
    expect(stepDoneCount(eventsOf(probe.root, ref))).toBe(stepsBefore);

    // Re-evaluation appends nothing: every state is now complete.
    const settled = eventsOf(probe.root, ref).length;
    const again = await run(probe, ["workflow", "next", ref]);
    expect(again.exitCode).toBe(0);
    expect(dataOf(again).completed).toBeUndefined();
    expect(eventsOf(probe.root, ref).length).toBe(settled);
  }, 30_000);

  test("the lifecycle quality-gates outcome advances gates, dod and pr", async () => {
    const ref = "GH-904";
    const probe = await buildProbe([ref], (repo) => {
      seedChange(repo, ref, gatesReadyEvents(ref));
    });
    seedFreshProof(probe, ref, "PROOF-01");
    const before = eventsOf(probe.root, ref).length;

    // At gates with no accepted outcome the projection appends nothing and
    // names the lifecycle recorder (GH-517 API-1).
    const pending = await run(probe, ["workflow", "next", ref]);
    expect(pending.exitCode).toBe(0);
    expect(dataOf(pending).state).toBe("gates");
    expect(dataOf(pending).completed).toBeUndefined();
    expect(dataOf(pending).bundle).toBe(`example-product verify gates ${ref} --quality-gates`);
    expect(eventsOf(probe.root, ref).length).toBe(before);

    // The two identities stay distinct: the recorder writes the lifecycle
    // identity and never the merge battery (GH-517 API-7).
    const recorded = await runWith(probe.verifyProgram, probe, [
      "verify",
      "gates",
      ref,
      "--quality-gates",
    ]);
    expect(recorded.exitCode).toBe(0);
    const data = dataOf(recorded);
    expect(data.mode).toBe("quality-gates");
    expect(data.gateSet).toBe("delivery.quality-gates.v1:tests,lint");
    const evidenceReason =
      "aggregate-check-passed with execution evidence (selected 1, executed 1, passed 1, skipped 0); evidence PROOF-01=20c179dbc8fab66b4edf6cb4551c012ee49bd8eb288c77e1b27409a1533be2a4";
    expect(data.gates).toEqual([
      { id: "tests", verdict: "pass", reason: evidenceReason },
      { id: "lint", verdict: "pass", reason: evidenceReason },
    ]);
    expect(data.capsule).toMatchObject({ appended: true });

    const events = eventsOf(probe.root, ref);
    expect(events.length).toBe(before + 1);
    const appended = events[events.length - 1];
    expect(appended?.kind).toBe("gate.outcome");
    expect(appended?.writer).toBe("verify");
    expect(appended?.payload).toEqual({
      gateSet: "delivery.quality-gates.v1:tests,lint",
      headSha: expect.any(String),
      gates: [
        { gateId: "tests", verdict: "pass", reason: evidenceReason },
        { gateId: "lint", verdict: "pass", reason: evidenceReason },
      ],
      elapsedMs: expect.any(Number),
      steps: [],
      waitSeconds: 0,
    });

    // The real fold completes gates over the recorded outcome. The completion
    // advances the candidate tip, so the dod proof is freshly recorded on that
    // candidate before dod and pr are folded over the same durable events.
    const gatesDone = await run(probe, ["workflow", "next", ref]);
    expect(gatesDone.exitCode).toBe(0);
    expect(dataOf(gatesDone).state).toBe("dod");
    seedFreshProof(probe, ref, "PROOF-01");
    for (const next of ["pr", "pr"]) {
      const advanced = await run(probe, ["workflow", "next", ref]);
      expect(advanced.exitCode).toBe(0);
      expect(dataOf(advanced).state).toBe(next);
    }
    const completions = completionsOf(eventsOf(probe.root, ref));
    for (const state of ["gates", "dod", "pr"]) {
      expect(completions.get(state)).toBe(1);
    }
  }, 30_000);

  test("GH-574 main-tools advancing without moving the merge base leaves the proof fresh", async () => {
    const ref = "GH-914";
    const probe = await buildProbe([ref], (repo) => {
      seedChange(repo, ref, `${gatesReadyEvents(ref)}${complete(ref, 11, "gates")}`);
    });
    seedFreshProof(probe, ref, "PROOF-01");

    const branch = git(probe.root, ["rev-parse", "--abbrev-ref", "HEAD"]).trim();
    git(probe.root, ["checkout", "main-tools"]);
    writeFileSync(join(probe.root, "UNRELATED.md"), "an unrelated change\n", "utf8");
    git(probe.root, ["add", "UNRELATED.md"]);
    git(probe.root, ["commit", "-m", "chore: unrelated change on main-tools"]);
    git(probe.root, ["checkout", branch]);

    const status = await run(probe, ["workflow", "status", ref]);
    expect(status.exitCode).toBe(0);
    const data = dataOf(status);
    expect(data.state).toBe("dod");
    const fact = factById(data, "criteriaProved");
    expect(fact?.met).toBe(true);
    expect(String(fact?.reason ?? "")).not.toContain("STALE");
    expect(String(fact?.reason ?? "")).not.toContain("the merge base moved");
  }, 30_000);

  test("GH-574 main-tools including the branch commit makes the base leg STALE", async () => {
    const ref = "GH-915";
    const probe = await buildProbe([ref], (repo) => {
      seedChange(repo, ref, `${gatesReadyEvents(ref)}${complete(ref, 11, "gates")}`);
    });
    git(probe.root, ["commit", "--allow-empty", "-m", "feat: advance the branch"]);
    const branch = git(probe.root, ["rev-parse", "--abbrev-ref", "HEAD"]).trim();
    seedFreshProof(probe, ref, "PROOF-01");

    git(probe.root, ["checkout", "main-tools"]);
    git(probe.root, ["merge", "--ff-only", branch]);
    git(probe.root, ["checkout", branch]);

    const status = await run(probe, ["workflow", "status", ref]);
    expect(status.exitCode).toBe(0);
    const data = dataOf(status);
    expect(data.state).toBe("dod");
    const fact = factById(data, "criteriaProved");
    expect(fact?.met).toBe(false);
    expect(String(fact?.reason ?? "")).toContain("STALE base leg");
    expect(String(fact?.reason ?? "")).toContain("the merge base moved");
  }, 30_000);

  test("a red or unknown guard, and a state already complete, append nothing", async () => {
    const redRef = "GH-902";
    const unknownRef = "GH-903";
    const probe = await buildProbe([redRef, unknownRef], (repo) => {
      seedChange(repo, redRef, contractOnlyEvents(redRef, "fail"), { lint: "fail" });
      seedChange(repo, unknownRef, contractOnlyEvents(unknownRef, "absent"), { lint: "absent" });
    });

    // Red: the lint gate is recorded failing, so `contract` cannot complete.
    const redBefore = eventsOf(probe.root, redRef).length;
    const red = await run(probe, ["workflow", "next", redRef]);
    expect(red.exitCode).toBe(0);
    expect(dataOf(red).state).toBe("contract");
    expect(dataOf(red).completed).toBeUndefined();
    expect(eventsOf(probe.root, redRef).length).toBe(redBefore);
    expect(dataOf(await run(probe, ["workflow", "status", redRef])).state).toBe("contract");

    // Unknown: no lint gate is recorded at all, so the guard cannot be read.
    const unknownBefore = eventsOf(probe.root, unknownRef).length;
    const unknown = await run(probe, ["workflow", "next", unknownRef]);
    expect(unknown.exitCode).toBe(0);
    expect(dataOf(unknown).state).toBe("contract");
    expect(dataOf(unknown).completed).toBeUndefined();
    expect(eventsOf(probe.root, unknownRef).length).toBe(unknownBefore);
    expect(dataOf(await run(probe, ["workflow", "status", unknownRef])).state).toBe("contract");

    // Already complete: a fifth run over GH-901 equivalent is covered above; here
    // the same unknown ref is re-evaluated and still records nothing.
    const reread = await run(probe, ["workflow", "next", unknownRef]);
    expect(dataOf(reread).completed).toBeUndefined();
    expect(eventsOf(probe.root, unknownRef).length).toBe(unknownBefore);
  }, 30_000);
});

// ---------------------------------------------------------------------------
// TC-43b (GH-436, AC-44; PROOF-45) — the e2e case seeds NO phase state.
//
// The first TC-43 case pre-records intake, preflight and review so the producer
// can be exercised in one sequence. This case records no `phase.transition` at
// all: it records only the facts the delivered read surfaces observe — a bound
// ticket on the tracker, a diagnosed contract with a real docs page, the
// `change.classified` flags, the lint/preflight/merge gate outcomes, every
// declared step (one landed by the doc-syncer), and one review verdict — then
// lets `workflow next` through the shipped entrypoint record every completion
// from intake to pr. A guard whose genuine fact cannot be observed records
// nothing, so if this case cannot leave a state the missing fact is reported.
// ---------------------------------------------------------------------------

const E2E_REF = "GH-913";

const E2E_CONTRACT = (ref: string): string =>
  [
    'schemaVersion: "change.contract.v1"',
    `changeRef: "${ref}"`,
    "revision: 1",
    'generatedBy: "contract set@0.1.0"',
    'title: "the no-state end-to-end probe"',
    'kind: "feature"',
    "milestone: none",
    "goal:",
    '  statement: "the probe advances from intake to pr on its own facts"',
    "  docs:",
    '    - "doc/spec/features/feature-merge-probe.md"',
    "  scope:",
    "    in:",
    '      - "the probe"',
    "    interfaces: []",
    "  nonGoals: []",
    "criteria:",
    '  - {id: "AC-01", type: "example", statement: "the probe advances"}',
    "facts:",
    '  - {id: "VFACT-01", statement: "the probe source exists",',
    '     check: {kind: "read", target: "src/one.ts", observed: "the file exists"}}',
    "decisions:",
    "  taken: []",
    "  openQuestions: []",
    "proofs:",
    "  obligations:",
    '    - {id: "PROOF-01", criterion: "AC-01", establishes: "the probe advances", observable: "the state fold", predicate: "it reaches pr", method: "test", notProven: "an unrun probe", test: "TC-01", expectedOnBase: "red", requiredForMerge: true}',
    "  tests:",
    '    - {id: "TC-01", path: "tests/behaviour/probe.test.ts", case: "the probe advances"}',
    "work:",
    "  phases:",
    '    - id: "PH-01"',
    '      title: "First"',
    '      goal: "one"',
    '      criteria: ["AC-01"]',
    "      paths:",
    '        - "src/one.ts"',
    "      steps:",
    '        - id: "PH-01-S01"',
    '          action: "One"',
    '          verify: [{gate: "pnpm check"}]',
    '      verify: [{gate: "pnpm check"}]',
    "      dependsOn: []",
    "      handover:",
    "        required: false",
    "        nextInputs: []",
    '    - id: "PH-02"',
    '      title: "Docs"',
    '      goal: "two"',
    '      criteria: ["AC-01"]',
    "      paths:",
    '        - "doc/spec/features/feature-merge-probe.md"',
    "      steps:",
    '        - id: "PH-02-S01"',
    '          action: "Two"',
    '          verify: [{gate: "pnpm check"}]',
    '      verify: [{gate: "pnpm check"}]',
    "      dependsOn: []",
    "      handover:",
    "        required: false",
    "        nextInputs: []",
    '      executor: "doc-syncer"',
    '    - id: "PH-03"',
    '      title: "Third"',
    '      goal: "three"',
    '      criteria: ["AC-01"]',
    "      paths:",
    '        - "src/three.ts"',
    "      steps:",
    '        - id: "PH-03-S01"',
    '          action: "Three"',
    '          verify: [{gate: "pnpm check"}]',
    '      verify: [{gate: "pnpm check"}]',
    "      dependsOn: []",
    "      handover:",
    "        required: false",
    "        nextInputs: []",
    "flags:",
    "  active: []",
    "  removed: []",
    "  risks: []",
    "",
  ].join("\n");

const E2E_PM_NOTES = (ref: string): string =>
  [
    `change_id: ${ref}`,
    'title: "the no-state end-to-end probe"',
    "notes:",
    '  - text: "pull request https://example.test/acme/probe/pull/9 is open"',
    "    type: info",
    '    date: "2026-12-07"',
    "",
  ].join("\n");

const E2E_DOCS_PAGE = "doc/spec/features/feature-merge-probe.md";

/** One `change.preflight.v1` gate entry as the preflight command emits it. */
type SeededGate = { readonly gateId: string; readonly verdict: string; readonly reason: string };

const E2E_DEFAULT_PREFLIGHT_GATES: readonly SeededGate[] = [
  { gateId: "citations", verdict: "pass", reason: "clean" },
];

/** The facts the delivered surfaces observe; there is no `phase.transition`. */
const e2eFacts = (
  ref: string,
  preflightGates: readonly SeededGate[] = E2E_DEFAULT_PREFLIGHT_GATES,
): string =>
  [
    seedLine(ref, 1, "capsule.opened", "contract", {
      contractVersion: "delivery.capsule.v1",
      workItemRef: ref,
    }),
    seedLine(ref, 2, "change.classified", "contract", {
      flag: "",
      flags: [],
      revision: 1,
      reason: "confirmed none; removed none; kind feature; shape 3 phases",
      changeRef: ref,
    }),
    lintGate(ref, 3, "pass"),
    seedLine(ref, 4, "gate.outcome", "verify", {
      gateSet: "change.preflight.v1",
      headSha: "0".repeat(40),
      gates: preflightGates,
    }),
    stepDone(ref, 5, "PH-01-S01"),
    seedLine(ref, 6, "step.done", "step", {
      step: "PH-02-S01",
      phase: "PH-02",
      role: "doc-syncer",
    }),
    stepDone(ref, 7, "PH-03-S01"),
    reviewVerdict(ref, 8),
    mergeGate(ref, 9),
    waiverGate(ref, 10),
  ].join("");

type E2eProbe = {
  readonly root: string;
  readonly facts: ProductionCompositionFacts;
  readonly brand: BrandIdentity;
};

/** A synthetic credential port so the tracker read reaches the injected transport. */
const SYNTHETIC_CREDENTIALS: CredentialPort = {
  resolve: () => ({ ok: true, material: { value: "synthetic-e2e" } }),
};

/** The tracker read the e2e composes: one open work item with no comments page. */
const E2E_GITHUB_TRANSPORT = {
  send: async (request: { readonly url: string }) => {
    if (/\/issues\/913$/u.test(request.url)) {
      return {
        status: 200,
        body: { number: 913, title: "The no-state probe", state: "open", labels: [] },
      };
    }
    return { status: 404, body: {} };
  },
};

const buildE2eProbe = (ref: string, seed: { readonly events?: string } = {}): E2eProbe => {
  process.env.GIT_CONFIG_GLOBAL = "/dev/null";
  process.env.GIT_CONFIG_SYSTEM = "/dev/null";
  process.env.GIT_AUTHOR_NAME = "GH-436 fixture";
  process.env.GIT_AUTHOR_EMAIL = "fixture@example.invalid";
  process.env.GIT_COMMITTER_NAME = "GH-436 fixture";
  process.env.GIT_COMMITTER_EMAIL = "fixture@example.invalid";
  mkdirSync(join(process.cwd(), "tmp", "tmpdir"), { recursive: true });
  const base = mkdtempSync(join(process.cwd(), "tmp", "tmpdir", "gh436-e2e-"));
  const repo = createRepository(base, "checkout");
  git(repo, ["branch", "-m", "main-tools"]);
  mkdirSync(join(repo, ".jaiship"), { recursive: true });
  writeFileSync(join(repo, ".jaiship/config.yaml"), CONFIG, "utf8");
  mkdirSync(join(repo, ".github/workflows"), { recursive: true });
  writeFileSync(join(repo, ".github/workflows/ci.yml"), CI, "utf8");
  mkdirSync(join(repo, "doc/planning/concepts"), { recursive: true });
  copyFileSync(
    join(process.cwd(), "doc/planning/concepts/id-prefix-register.yaml"),
    join(repo, "doc/planning/concepts/id-prefix-register.yaml"),
  );
  git(repo, ["add", "-A"]);
  git(repo, ["commit", "-m", "chore: seed the base"]);
  // The change lives on its own branch, so the diff against the merge base is
  // the change's own and `diffComplete` can observe it.
  git(repo, ["checkout", "-B", `feat/${ref}/no-state-e2e`]);
  const folder = folderOf(ref);
  mkdirSync(join(repo, folder), { recursive: true });
  writeFileSync(join(repo, folder, `chg-${ref}-contract.yaml`), E2E_CONTRACT(ref), "utf8");
  writeFileSync(join(repo, folder, `chg-${ref}-pm-notes.yaml`), E2E_PM_NOTES(ref), "utf8");
  writeFileSync(join(repo, folder, "events.jsonl"), seed.events ?? e2eFacts(ref), "utf8");
  mkdirSync(join(repo, "src"), { recursive: true });
  writeFileSync(join(repo, "src/one.ts"), "export const one = 1;\n", "utf8");
  writeFileSync(join(repo, "src/three.ts"), "export const three = 3;\n", "utf8");
  mkdirSync(join(repo, "doc/spec/features"), { recursive: true });
  writeFileSync(
    join(repo, E2E_DOCS_PAGE),
    "# Feature: Merge Probe\n\nThe probe page the e2e declares.\n",
    "utf8",
  );
  git(repo, ["add", "-A"]);
  git(repo, ["commit", "-m", "feat: seed the no-state probe"]);
  const home = join(base, "home");
  mkdirSync(home, { recursive: true });
  const brand = SYNTHETIC_BRAND;
  const environment = {
    HOME: home,
    PATH: "/usr/bin:/bin",
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_SYSTEM: "/dev/null",
  };
  const facts: ProductionCompositionFacts = {
    harnessVersionProbe: async () => ({ status: "answered" as const, stdout: "opencode v2.3.2" }),
    staticCheckRunner: CLEAN_STATIC_RUNNER,
    environment,
    cwd: repo,
    homeDirectory: home,
    workingName: brand.binaryName,
    processId: 4242,
    signalHost: { once: () => undefined, removeListener: () => undefined },
    repositoryFacts: { originUrl: "https://github.com/example-org/example-repo" },
    credentials: SYNTHETIC_CREDENTIALS,
    githubTransport: E2E_GITHUB_TRANSPORT,
  };
  root = repo;
  return { root: repo, facts, brand };
};

const runE2e = async (probe: E2eProbe, argv: readonly string[]): Promise<Run> => {
  const stdout = bufferSink();
  const stderr = bufferSink();
  const exitCode = await runEntrypoint(["--json", ...argv], {
    streams: { stdout, stderr },
    environment: probe.facts.environment,
    declaredWorkingName: probe.brand.binaryName,
    composeProgram: (brand) =>
      createProductionComposer(probe.facts)(brand, { command: "workflow", groupScoped: false }),
    clock: { now: () => 1 },
    newRunId: () => "run-no-state-e2e",
  });
  const text = stdout.value.trim();
  return {
    exitCode,
    ...(text.length === 0 ? {} : { envelope: JSON.parse(text) as Record<string, unknown> }),
  };
};

describe("TC-43b the tool records every completion from intake to pr on facts alone", () => {
  test("a change that seeds no phase state leaves intake through pr through the entrypoint", async () => {
    const probe = buildE2eProbe(E2E_REF);
    const stepsBefore = stepDoneCount(eventsOf(probe.root, E2E_REF));
    expect(stepsBefore).toBe(3);
    expect(completionsOf(eventsOf(probe.root, E2E_REF)).size).toBe(0);

    // The state the producer leaves, in order. The change is phased (three
    // phases), so `pre_code_read` runs; the docs goal is real, so delivery and
    // dod observe the page and the doc-syncer step.
    const planned: readonly { readonly leaves: string; readonly next: string }[] = [
      { leaves: "intake", next: "contract" },
      { leaves: "contract", next: "preflight" },
      { leaves: "preflight", next: "pre_code_read" },
      { leaves: "pre_code_read", next: "delivery" },
      { leaves: "delivery", next: "review" },
      { leaves: "review", next: "gates" },
      { leaves: "gates", next: "dod" },
      { leaves: "dod", next: "pr" },
      { leaves: "pr", next: "pr" },
    ];

    const before = eventsOf(probe.root, E2E_REF).length;
    for (const [index, step] of planned.entries()) {
      const outcome = await runE2e(probe, ["workflow", "next", E2E_REF]);
      expect(outcome.exitCode).toBe(0);
      const data = dataOf(outcome);
      expect(data.state).toBe(step.next);
      // The fresh, no-seeded-state lane reads its facts from its own events.
      if (step.leaves === "delivery") {
        expect(data.factSource).toBe("events");
        expect(data.factSources).toBeUndefined();
      }
      expect(data.completed).toEqual({
        state: step.leaves,
        verdict: "pass",
        ordinal: expect.any(Number),
      });
      const events = eventsOf(probe.root, E2E_REF);
      expect(events.length).toBe(before + index + 1);
      const appended = events[events.length - 1];
      expect(appended?.kind).toBe("phase.transition");
      expect(appended?.writer).toBe("phase");
      expect(appended?.payload).toEqual({
        phaseId: step.leaves,
        operation: "complete",
        outcome: "landed",
      });
    }

    // Every state carries exactly one completion, and no step was backfilled.
    const completions = completionsOf(eventsOf(probe.root, E2E_REF));
    for (const state of [
      "intake",
      "contract",
      "preflight",
      "pre_code_read",
      "delivery",
      "review",
      "gates",
      "dod",
      "pr",
    ]) {
      expect(completions.get(state)).toBe(1);
    }
    expect(stepDoneCount(eventsOf(probe.root, E2E_REF))).toBe(stepsBefore);

    // A settled change appends nothing more.
    const settled = eventsOf(probe.root, E2E_REF).length;
    const again = await runE2e(probe, ["workflow", "next", E2E_REF]);
    expect(again.exitCode).toBe(0);
    expect(dataOf(again).state).toBe("pr");
    expect(dataOf(again).completed).toBeUndefined();
    expect(eventsOf(probe.root, E2E_REF).length).toBe(settled);
  }, 180_000);
});

describe("GH-517 TC-06 flag confirmation before preflight and the late reopen", () => {
  const preflightReady = (ref: string): string =>
    [
      seedLine(ref, 1, "capsule.opened", "contract", {
        contractVersion: "delivery.capsule.v1",
        workItemRef: ref,
      }),
      complete(ref, 2, "intake"),
      complete(ref, 3, "contract"),
      preflightGate(ref, 4),
    ].join("");

  test("an unconfirmed flag records no preflight completion and names the confirmation command", async () => {
    const ref = "GH-905";
    const probe = await buildProbe([ref], (repo) => {
      seedChange(repo, ref, preflightReady(ref), { lint: "pass", flags: ["contract"] });
    });
    const before = eventsOf(probe.root, ref).length;
    const outcome = await run(probe, ["workflow", "next", ref]);
    expect(outcome.exitCode).toBe(0);
    expect(dataOf(outcome).state).toBe("preflight");
    expect(dataOf(outcome).completed).toBeUndefined();
    expect(dataOf(outcome).bundle).toBe(`example-product contract classify ${ref} --confirm`);
    expect(eventsOf(probe.root, ref).length).toBe(before);
  }, 30_000);

  test("a confirmation after a completed preflight reopens it once with the commit-body reason", async () => {
    const ref = "GH-906";
    const probe = await buildProbe([ref], (repo) => {
      seedChange(repo, ref, `${preflightReady(ref)}${flagConfirmed(ref, 5, 1)}`, {
        lint: "pass",
        flags: ["contract"],
      });
    });
    const completed = await run(probe, ["workflow", "next", ref]);
    expect(completed.exitCode).toBe(0);
    expect(dataOf(completed).completed).toMatchObject({ state: "preflight" });
    expect(dataOf(completed).state).toBe("pre_code_read");

    // The late confirmation lands after the recorded preflight completion.
    const folder = join(probe.root, folderOf(ref));
    writeFileSync(
      join(folder, "events.jsonl"),
      `${readFileSync(join(folder, "events.jsonl"), "utf8")}${flagConfirmed(ref, 7, 2)}`,
      "utf8",
    );

    const reopened = await run(probe, ["workflow", "next", ref]);
    expect(reopened.exitCode).toBe(0);
    expect(dataOf(reopened).state).toBe("preflight");
    expect(dataOf(reopened).reopened).toMatchObject({
      state: "preflight",
      operation: "reopen",
      ordinal: 0,
    });
    const events = eventsOf(probe.root, ref);
    const reopenEvents = events.filter((event) => {
      const payload = event.payload as Record<string, unknown>;
      return (
        event.kind === "phase.transition" &&
        payload.phaseId === "preflight" &&
        payload.operation === "reopen"
      );
    });
    expect(reopenEvents).toHaveLength(1);
    expect(reopenEvents[0]?.payload).toEqual({
      phaseId: "preflight",
      operation: "reopen",
      outcome: "landed",
    });
    expect(git(probe.root, ["log", "-1", "--format=%B"])).toContain("reason flag-confirmed:seed-7");

    // A replay appends nothing: the next run completes the reopened preflight
    // over the recorded outcome and confirmation, and no second reopen lands.
    const replayed = await run(probe, ["workflow", "next", ref]);
    expect(replayed.exitCode).toBe(0);
    expect(dataOf(replayed).completed).toMatchObject({ state: "preflight" });
    expect(
      eventsOf(probe.root, ref).filter((event) => {
        const payload = event.payload as Record<string, unknown>;
        return (
          event.kind === "phase.transition" &&
          payload.phaseId === "preflight" &&
          payload.operation === "reopen"
        );
      }),
    ).toHaveLength(1);
  }, 30_000);

  test("a 64-hex confirmation key shortens the displayed commit-body token while deriving the event key from the full key", async () => {
    const ref = "GH-908";
    const confirmationKey = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
    const probe = await buildProbe([ref], (repo) => {
      seedChange(repo, ref, `${preflightReady(ref)}${flagConfirmed(ref, 5, 1)}`, {
        lint: "pass",
        flags: ["contract"],
      });
    });
    const completed = await run(probe, ["workflow", "next", ref]);
    expect(completed.exitCode).toBe(0);
    expect(dataOf(completed).completed).toMatchObject({ state: "preflight" });
    expect(dataOf(completed).state).toBe("pre_code_read");

    // The late confirmation carries a full 64-hex event key.
    const folder = join(probe.root, folderOf(ref));
    const lateConfirmation = `${JSON.stringify({
      schemaId: "delivery.capsule.event.v3",
      sequence: 7,
      eventKey: confirmationKey,
      workItemRef: ref,
      runId: "seed",
      kind: "change.classified",
      writer: "contract",
      occurredAt: "2026-12-07T10:00:00.000Z",
      payload: {
        flag: "contract",
        flags: ["contract"],
        revision: 2,
        reason: "confirmed contract",
        changeRef: ref,
      },
    })}\n`;
    writeFileSync(
      join(folder, "events.jsonl"),
      `${readFileSync(join(folder, "events.jsonl"), "utf8")}${lateConfirmation}`,
      "utf8",
    );

    const reopened = await run(probe, ["workflow", "next", ref]);
    expect(reopened.exitCode).toBe(0);
    expect(dataOf(reopened).state).toBe("preflight");
    expect(dataOf(reopened).reopened).toMatchObject({
      state: "preflight",
      operation: "reopen",
      ordinal: 0,
    });
    const reopenEvents = eventsOf(probe.root, ref).filter((event) => {
      const payload = event.payload as Record<string, unknown>;
      return (
        event.kind === "phase.transition" &&
        payload.phaseId === "preflight" &&
        payload.operation === "reopen"
      );
    });
    expect(reopenEvents).toHaveLength(1);
    expect(reopenEvents[0]?.payload).toEqual({
      phaseId: "preflight",
      operation: "reopen",
      outcome: "landed",
    });
    expect(reopenEvents[0]?.eventKey).toBe(
      capsulePhaseEventKey({
        changeRef: ref,
        phaseId: "preflight",
        operation: "reopen",
        transitionId: `flag-confirmed:${confirmationKey}`,
      }),
    );
    const body = git(probe.root, ["log", "-1", "--format=%B"]);
    const reasonLines = body
      .split("\n")
      .filter((line) => line.startsWith("reason flag-confirmed:"));
    expect(reasonLines).toHaveLength(1);
    expect(reasonLines[0]?.length ?? Infinity).toBeLessThanOrEqual(72);
    expect(reasonLines[0]).toBe(`reason flag-confirmed:${confirmationKey.slice(0, 16)}`);

    // A replay appends no second reopen.
    const replayed = await run(probe, ["workflow", "next", ref]);
    expect(replayed.exitCode).toBe(0);
    expect(dataOf(replayed).completed).toMatchObject({ state: "preflight" });
    expect(
      eventsOf(probe.root, ref).filter((event) => {
        const payload = event.payload as Record<string, unknown>;
        return (
          event.kind === "phase.transition" &&
          payload.phaseId === "preflight" &&
          payload.operation === "reopen"
        );
      }),
    ).toHaveLength(1);
  }, 30_000);

  test("a revision-less owner signature after preflight appends no reopen", async () => {
    const ref = "GH-907";
    const probe = await buildProbe([ref], (repo) => {
      seedChange(
        repo,
        ref,
        `${allCompleteEvents(ref)}${flagConfirmed(ref, 11, undefined, "irreversible")}`,
        {
          lint: "pass",
          flags: ["irreversible"],
        },
      );
    });
    const before = eventsOf(probe.root, ref).length;
    const outcome = await run(probe, ["workflow", "next", ref]);
    expect(outcome.exitCode).toBe(0);
    expect(dataOf(outcome).state).toBe("pr");
    expect(dataOf(outcome).reopened).toBeUndefined();
    expect(eventsOf(probe.root, ref).length).toBe(before);
  }, 30_000);
});

// ---------------------------------------------------------------------------
// TC-43c (GH-473, AC-01..AC-04; PROOF-01..PROOF-04) — the preflight guard
// treats a skipped check as non-failing while a miss still refuses.
//
// The seed carries a full `change.preflight.v1` gate outcome with all eight
// check ids the preflight command emits. Intake and contract are driven to
// completion so the fold sits at `preflight`; the third `workflow next` runs
// the real admission preflight (which writes no gate outcome) and then the
// folded guard reads the seeded outcome. A skipped typed-block entry must admit
// beside a passing one; a missed typed-block, or a miss on any other check,
// must refuse and record nothing.
// ---------------------------------------------------------------------------

const PREFLIGHT_CHECK_IDS = [
  "citations",
  "versions",
  "commands",
  "literals",
  "gates",
  "obligations",
  "impact",
  "typed-block",
] as const;

type PreflightCheckId = (typeof PREFLIGHT_CHECK_IDS)[number];

/** Every one of the eight checks, each `pass` unless the case overrides it. */
const preflightGates = (
  overrides: Partial<Record<PreflightCheckId, string>>,
): readonly SeededGate[] =>
  PREFLIGHT_CHECK_IDS.map((gateId) => {
    const verdict = overrides[gateId] ?? "pass";
    return {
      gateId,
      verdict,
      reason: verdict === "pass" ? "clean" : `${gateId}.${verdict}`,
    };
  });

/** Drive intake and contract to completion so the fold sits at `preflight`. */
const advanceToPreflight = async (probe: E2eProbe, ref: string): Promise<void> => {
  const leavesIntake = await runE2e(probe, ["workflow", "next", ref]);
  expect(leavesIntake.exitCode).toBe(0);
  expect(dataOf(leavesIntake).state).toBe("contract");
  const leavesContract = await runE2e(probe, ["workflow", "next", ref]);
  expect(leavesContract.exitCode).toBe(0);
  expect(dataOf(leavesContract).state).toBe("preflight");
};

describe("TC-43c the preflight guard admits a skipped check and refuses a miss", () => {
  test("a seeded typed-block verdict skipped with every other check pass completes the preflight state and prints pre_code_read", async () => {
    const ref = E2E_REF;
    const probe = buildE2eProbe(ref, {
      events: e2eFacts(ref, preflightGates({ "typed-block": "skipped" })),
    });
    await advanceToPreflight(probe, ref);

    const before = eventsOf(probe.root, ref).length;
    const outcome = await runE2e(probe, ["workflow", "next", ref]);
    expect(outcome.exitCode).toBe(0);
    const data = dataOf(outcome);
    expect(data.completed).toEqual({
      state: "preflight",
      verdict: "pass",
      ordinal: expect.any(Number),
    });
    expect(data.state).toBe("pre_code_read");

    const events = eventsOf(probe.root, ref);
    expect(events.length).toBe(before + 1);
    const appended = events[events.length - 1];
    expect(appended?.kind).toBe("phase.transition");
    expect(appended?.writer).toBe("phase");
    expect(appended?.payload).toEqual({
      phaseId: "preflight",
      operation: "complete",
      outcome: "landed",
    });
  }, 180_000);

  test("a seeded typed-block verdict pass with every other check pass completes the preflight state and prints pre_code_read", async () => {
    const ref = E2E_REF;
    const probe = buildE2eProbe(ref, {
      events: e2eFacts(ref, preflightGates({ "typed-block": "pass" })),
    });
    await advanceToPreflight(probe, ref);

    const before = eventsOf(probe.root, ref).length;
    const outcome = await runE2e(probe, ["workflow", "next", ref]);
    expect(outcome.exitCode).toBe(0);
    const data = dataOf(outcome);
    expect(data.completed).toEqual({
      state: "preflight",
      verdict: "pass",
      ordinal: expect.any(Number),
    });
    expect(data.state).toBe("pre_code_read");

    const events = eventsOf(probe.root, ref);
    expect(events.length).toBe(before + 1);
    expect(events[events.length - 1]?.kind).toBe("phase.transition");
  }, 180_000);

  test("a seeded typed-block verdict miss refuses, records no completion and the state stays preflight", async () => {
    const ref = E2E_REF;
    const probe = buildE2eProbe(ref, {
      events: e2eFacts(ref, preflightGates({ "typed-block": "miss" })),
    });
    await advanceToPreflight(probe, ref);

    const before = eventsOf(probe.root, ref).length;
    const outcome = await runE2e(probe, ["workflow", "next", ref]);
    expect(outcome.exitCode).toBe(0);
    const data = dataOf(outcome);
    expect(data.completed).toBeUndefined();
    expect(data.state).toBe("preflight");
    expect(eventsOf(probe.root, ref).length).toBe(before);
    expect(dataOf(await runE2e(probe, ["workflow", "status", ref])).state).toBe("preflight");
  }, 180_000);

  test("a seeded citations verdict miss with typed-block pass refuses, records no completion and the state stays preflight", async () => {
    const ref = E2E_REF;
    const probe = buildE2eProbe(ref, {
      events: e2eFacts(ref, preflightGates({ citations: "miss", "typed-block": "pass" })),
    });
    await advanceToPreflight(probe, ref);

    const before = eventsOf(probe.root, ref).length;
    const outcome = await runE2e(probe, ["workflow", "next", ref]);
    expect(outcome.exitCode).toBe(0);
    const data = dataOf(outcome);
    expect(data.completed).toBeUndefined();
    expect(data.state).toBe("preflight");
    expect(eventsOf(probe.root, ref).length).toBe(before);
    expect(dataOf(await runE2e(probe, ["workflow", "status", ref])).state).toBe("preflight");
  }, 180_000);
});

const CONTRACT_PORT: ContractYamlPort = {
  parse: (text) => {
    const parsed = parseDocument(text, { schema: "core", uniqueKeys: true, prettyErrors: false });
    if (parsed.errors.length > 0) return { ok: false, reason: "parse" };
    return { ok: true, value: parsed.toJS() };
  },
};

const contractDocumentOf = (ref: string, staticChecks?: readonly string[]): ContractDocument => {
  const parsed = parseContractDocument(CONTRACT(ref, [], staticChecks), CONTRACT_PORT);
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.failures));
  return parsed.document;
};

type DirectRuntimeOptions = {
  readonly ref: string;
  readonly document?: ContractDocument;
  readonly events?: CapsuleEvent[];
  readonly staticCheckRunner?: WorkflowStaticCheckRunner;
  readonly nowMs?: () => number;
  readonly onAppend?: () => void;
  readonly onCommit?: () => void;
};

const directRuntimeOf = (options: DirectRuntimeOptions): WorkflowCommandRuntime => {
  const events = options.events ?? eventsFromJsonl(deliveryReadyEvents(options.ref));
  let sequence = events.length;
  return {
    read: () => ({
      ok: true,
      ref: options.ref,
      document: options.document ?? contractDocumentOf(options.ref),
    }),
    events: () => ({
      ok: true,
      events: [...events],
      folder: `doc/changes/2026-12/2026-12-07--${options.ref}--probe`,
      file: `doc/changes/2026-12/2026-12-07--${options.ref}--probe/events.jsonl`,
    }),
    branch: () => `feat/${options.ref}/probe`,
    guardFacts: () => ({
      facts: { stepsComplete: true, handoversConfirmed: true, docsReconciled: true },
      observations: [],
      factSource: "events",
    }),
    ...(options.staticCheckRunner === undefined
      ? {}
      : { staticCheckRunner: options.staticCheckRunner }),
    ...(options.nowMs === undefined ? {} : { nowMs: options.nowMs }),
    append: (request) => {
      options.onAppend?.();
      sequence += 1;
      events.push({
        schemaId: "delivery.capsule.event.v3",
        sequence,
        eventKey: request.eventKey,
        workItemRef: options.ref,
        runId: "run",
        kind: request.kind,
        writer: request.writer,
        occurredAt: SEED_TIME,
        payload: request.payload,
      });
      return { ok: true, appended: true, eventKey: request.eventKey, sequence };
    },
    commit: async () => {
      options.onCommit?.();
      return { ok: true, sha: "commit-static-check" };
    },
    nowIso: () => SEED_TIME,
    runId: "workflow-write",
  };
};

const runDirectNext = async (
  runtime: WorkflowCommandRuntime,
  ref: string,
): Promise<Record<string, unknown>> => {
  const definition = createWorkflowCommandDefinition(runtime);
  return (await definition.handler({
    command: "workflow",
    flags: {},
    argv: [],
    positionals: ["next", ref],
    brand: { binaryName: "jaiship" } as never,
  })) as Record<string, unknown>;
};

const writeExecutable = (path: string, body: string): void => {
  writeFileSync(path, `#!/bin/sh\n${body}\n`, "utf8");
  chmodSync(path, 0o755);
};

const fakeStaticCheckEnvironment = (
  context: { readonly home: string; readonly stateRoot: string },
  options: { readonly lintFails?: boolean; readonly lintHangs?: boolean } = {},
): { readonly path: string; readonly log: string } => {
  const bin = join(context.home, "fake-bin");
  mkdirSync(bin, { recursive: true });
  const log = join(context.home, "spawn.log");
  const common = `printf '%s|%s|%s\\n' "\${0##*/}" "$PWD" "$*" >> "$GH581_SPAWN_LOG"`;
  const pnpmBody =
    options.lintHangs === true
      ? [
          common,
          'if [ "$1" = "lint" ]; then',
          "  sleep 20 &",
          '  echo $! > "$GH581_SLEEP_PID"',
          "  wait",
          "  exit 1",
          "fi",
          "exit 0",
        ].join("\n")
      : options.lintFails === true
        ? [
            common,
            'if [ "$1" = "lint" ]; then',
            '  echo "src/bad.ts:3:3 lint/suspicious/noDebugger  ━━━━━━━━━━━━━━━━━━━━"',
            '  echo "  × This is an unexpected use of the debugger statement."',
            '  echo "  $HOME/host-root-secret.ts"',
            '  echo "  $GH581_HOST_ROOT/state-root-secret.ts"',
            '  echo "ELIFECYCLE  Command failed with exit code 1."',
            "  exit 1",
            "fi",
            "exit 0",
          ].join("\n")
        : [common, "exit 0"].join("\n");
  writeExecutable(join(bin, "pnpm"), pnpmBody);
  writeExecutable(join(bin, "bun"), [common, "exit 0"].join("\n"));
  return { path: bin, log };
};

type SpawnRecord = {
  readonly binary: string;
  readonly cwd: string;
  readonly args: string;
};

const spawnRecordsOf = (log: string): readonly SpawnRecord[] => {
  if (!existsSync(log)) return [];
  return readFileSync(log, "utf8")
    .split("\n")
    .filter((line) => line.length > 0)
    .map((line) => {
      const [binary = "", cwd = "", ...args] = line.split("|");
      return { binary, cwd, args: args.join("|") };
    });
};

const tailOfSummary = (summary: string): string | undefined => {
  const marker = "output tail: ";
  const start = summary.indexOf(marker);
  if (start < 0) return undefined;
  const rest = summary.slice(start + marker.length);
  const hintSuffix = ` ${STATIC_CHECK_FAILURE_HINT}`;
  return rest.endsWith(hintSuffix) ? rest.slice(0, -hintSuffix.length) : rest;
};

// Recorded real output shapes from Biome 2.6.4, depcruise and the workspace
// checks on GH-581 (trimmed to the diagnostic blocks each format emits).
const RECORDED_PROBE_ROOT = ["", "home", "runner", "gh581-probe"].join("/");
const REAL_MULTI_DIAGNOSTIC_LINT_OUTPUT = [
  `> gh581-probe@0.0.0 lint ${RECORDED_PROBE_ROOT}`,
  "> biome lint .",
  "",
  "packages/cli/src/commands/message.ts:65:28 lint/complexity/useLiteralKeys  FIXABLE  ━━━━━━━━━━━━━━━━",
  "",
  "  i The computed expression can be simplified without the use of a string literal.",
  '  > 65 │   isRecord(value) && value["schema"] === "delivery.message.context.v1";',
  "",
  "packages/zz/bad2.ts:1:22 lint/style/noNonNullAssertion ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━",
  "  ! Forbidden non-null assertion.",
  "",
  "packages/core/src/domain/static-checks.ts:98:22 lint/suspicious/noControlCharactersInRegex ━━━━━━━━━━",
  "",
  "  × Unexpected control character in a regular expression.",
  "  > 98 │ const ANSI_ESCAPE = /\\u001b\\[[0-9;]*m/gu;",
  "",
  "packages/zz/bad.ts:2:3 lint/suspicious/noDebugger  FIXABLE  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━",
  "  × This is an unexpected use of the debugger statement.",
  "",
  "Found 2 errors.",
  "Found 2 warnings.",
  "Found 53 infos.",
  "lint ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━",
  "",
  "  × Some errors were emitted while running checks.",
  "",
  "ELIFECYCLE  Command failed with exit code 1.",
].join("\n");

const REAL_FORMAT_OUTPUT = [
  `> gh581-probe@0.0.0 format:check ${RECORDED_PROBE_ROOT}`,
  "> biome format .",
  "",
  "package.json format ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━",
  "",
  "  × Formatter would have printed the following content:",
  '  > 1 │ { "name": "gh581-biome-probe", "private": true }',
  "",
  "packages/core/src/domain/static-checks.ts format ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━",
  "  × Formatter would have printed the following content:",
  "",
  "ELIFECYCLE  Command failed with exit code 1.",
].join("\n");

const REAL_DEPCRUISE_OUTPUT = [
  "",
  "  error no-relative-cross-package-import: packages/core/src/a.ts → packages/adapters/src/b.ts",
  "  error matrix-core-importer: packages/core/src/a.ts → packages/adapters/src/b.ts",
  "",
  "x 2 dependency violations (2 errors, 0 warnings). 3 modules, 3 dependencies cruised.",
].join("\n");

const REAL_WORKSPACE_ENTRYPOINTS_FAIL_OUTPUT = [
  "FAIL workspace-entrypoints: packages/cli/src/commands/x.ts: import @delivery-os/core is not declared in packages/cli/workspaceImports",
].join("\n");

const REAL_NEW_CODE_NAMING_OUTPUT = [
  "FAIL new-code-naming: packages/core/src/domain/bad.ts:12: bare token namingToken in a file absent at base 51923fbf1b3e186c64d73f1b31aebf075d555502 without a scripts/checks/new-code-naming.baseline.json entry",
  "FAIL new-code-naming: stale baseline entry packages/gone.ts: the file does not exist on the governed surface",
].join("\n");

describe("GH-581 the delivery completion static-check gate", () => {
  test("the production default runner refuses a lint failure with check, file, redacted bounded tail and no completion or commit", async () => {
    const ref = "GH-931";
    let spawnLog = "";
    const probe = await buildProbe(
      [ref],
      (repo) => {
        seedChange(repo, ref, deliveryReadyEvents(ref));
      },
      {
        staticCheckRunner: null,
        environment: (context) => {
          const fake = fakeStaticCheckEnvironment(context, { lintFails: true });
          spawnLog = fake.log;
          return {
            PATH: `${fake.path}:${dirname(process.execPath)}:/usr/bin:/bin`,
            GH581_SPAWN_LOG: fake.log,
            GH581_HOST_ROOT: context.stateRoot,
          };
        },
      },
    );
    const beforeEvents = eventsOf(probe.root, ref);
    const beforeHead = git(probe.root, ["rev-parse", "HEAD"]).trim();

    const outcome = await run(probe, ["workflow", "next", ref]);
    expect(outcome.exitCode).toBe(1);
    const error = outcome.envelope?.error as Record<string, unknown> | undefined;
    expect(error?.code).toBe("verify.gates.failed");
    expect(error?.remediationHint).toBe(STATIC_CHECK_FAILURE_HINT);
    const summary = typeof error?.summary === "string" ? error.summary : "";
    expect(summary).toContain("lint");
    expect(summary).toContain("src/bad.ts");
    expect(summary).toContain("output tail: ");
    expect(summary).not.toContain(probe.home);
    expect(summary).not.toContain(probe.stateRoot);
    expect(summary).toMatch(/<state>|<path>|~/u);
    const tail = tailOfSummary(summary);
    expect(tail).toBeDefined();
    expect((tail ?? "").length).toBeLessThanOrEqual(512);

    expect(spawnRecordsOf(spawnLog)).toEqual([{ binary: "pnpm", cwd: probe.root, args: "lint" }]);
    const afterEvents = eventsOf(probe.root, ref);
    expect(afterEvents.length).toBe(beforeEvents.length);
    expect(completionsOf(afterEvents).get("delivery")).toBeUndefined();
    expect(completionsOf(afterEvents).get("review")).toBeUndefined();
    expect(git(probe.root, ["rev-parse", "HEAD"]).trim()).toBe(beforeHead);
  }, 180_000);

  test("a clean delivery-ready change spawns the four default checks in order in repository cwd and completes to review without gate.outcome or full-battery spawn", async () => {
    const ref = "GH-932";
    let spawnLog = "";
    const probe = await buildProbe(
      [ref],
      (repo) => {
        seedChange(repo, ref, deliveryReadyEvents(ref));
      },
      {
        staticCheckRunner: null,
        environment: (context) => {
          const fake = fakeStaticCheckEnvironment(context);
          spawnLog = fake.log;
          return {
            PATH: `${fake.path}:${dirname(process.execPath)}:/usr/bin:/bin`,
            GH581_SPAWN_LOG: fake.log,
          };
        },
      },
    );
    const beforeEvents = eventsOf(probe.root, ref);
    const gateOutcomesBefore = beforeEvents.filter((event) => event.kind === "gate.outcome").length;

    const outcome = await run(probe, ["workflow", "next", ref]);
    expect(outcome.exitCode).toBe(0);
    const data = dataOf(outcome);
    expect(data.state).toBe("review");
    expect(data.completed).toEqual({
      state: "delivery",
      verdict: "pass",
      ordinal: expect.any(Number),
    });

    const afterEvents = eventsOf(probe.root, ref);
    expect(afterEvents.length).toBe(beforeEvents.length + 1);
    const appended = afterEvents[afterEvents.length - 1];
    expect(appended?.kind).toBe("phase.transition");
    expect(appended?.payload).toEqual({
      phaseId: "delivery",
      operation: "complete",
      outcome: "landed",
    });
    expect(afterEvents.filter((event) => event.kind === "gate.outcome").length).toBe(
      gateOutcomesBefore,
    );

    const records = spawnRecordsOf(spawnLog);
    expect(records).toEqual([
      { binary: "pnpm", cwd: probe.root, args: "lint" },
      { binary: "pnpm", cwd: probe.root, args: "format:check" },
      { binary: "pnpm", cwd: probe.root, args: "check:boundaries" },
      { binary: "bun", cwd: probe.root, args: "run scripts/checks/new-code-naming.ts" },
    ]);
    expect(records.some((record) => record.binary === "pnpm" && record.args === "check")).toBe(
      false,
    );
    expect(
      records.some((record) => record.binary === "bun" && record.args.startsWith("test")),
    ).toBe(false);
  }, 180_000);

  test("a cited work.staticChecks subset runs its ordered vectors and invalid citations never spawn", async () => {
    const validRef = "GH-933";
    let validLog = "";
    const validProbe = await buildProbe(
      [validRef],
      (repo) => {
        seedChange(repo, validRef, deliveryReadyEvents(validRef), {
          lint: "pass",
          staticChecks: ["check:boundaries", "format:check"],
        });
      },
      {
        staticCheckRunner: null,
        environment: (context) => {
          const fake = fakeStaticCheckEnvironment(context);
          validLog = fake.log;
          return {
            PATH: `${fake.path}:${dirname(process.execPath)}:/usr/bin:/bin`,
            GH581_SPAWN_LOG: fake.log,
          };
        },
      },
    );
    const validOutcome = await run(validProbe, ["workflow", "next", validRef]);
    expect(validOutcome.exitCode).toBe(0);
    expect(dataOf(validOutcome).state).toBe("review");
    expect(spawnRecordsOf(validLog)).toEqual([
      { binary: "pnpm", cwd: validProbe.root, args: "check:boundaries" },
      { binary: "pnpm", cwd: validProbe.root, args: "format:check" },
    ]);

    const invalidRefs = ["GH-934", "GH-935", "GH-936"] as const;
    const invalidValues = [["typecheck"], ["test-structure"], ["test"]] as const;
    let invalidLog = "";
    const invalidProbe = await buildProbe(
      invalidRefs,
      (repo) => {
        for (const [index, ref] of invalidRefs.entries()) {
          seedChange(repo, ref, deliveryReadyEvents(ref), {
            lint: "pass",
            staticChecks: invalidValues[index],
          });
        }
      },
      {
        staticCheckRunner: null,
        environment: (context) => {
          const fake = fakeStaticCheckEnvironment(context);
          invalidLog = fake.log;
          return {
            PATH: `${fake.path}:${dirname(process.execPath)}:/usr/bin:/bin`,
            GH581_SPAWN_LOG: fake.log,
          };
        },
      },
    );
    for (const ref of invalidRefs) {
      const outcome = await run(invalidProbe, ["workflow", "next", ref]);
      expect(outcome.exitCode).toBe(1);
      const error = outcome.envelope?.error as Record<string, unknown> | undefined;
      expect(error?.code).toBe("change.schema.invalid");
      const summary = typeof error?.summary === "string" ? error.summary : "";
      expect(summary).toContain("work.staticChecks");
    }
    expect(spawnRecordsOf(invalidLog)).toEqual([]);
  }, 180_000);

  test("the runtime assigns remaining budget on the injected clock and stops on timeout without inventing a file", async () => {
    const ref = "GH-941";
    let fakeNow = 0;
    let appends = 0;
    let commits = 0;
    const events = eventsFromJsonl(deliveryReadyEvents(ref));
    const seen: string[] = [];
    const timeouts: number[] = [];
    const runtime = directRuntimeOf({
      ref,
      events,
      nowMs: () => fakeNow,
      staticCheckRunner: async (check, context) => {
        seen.push(check.id);
        timeouts.push(context.timeoutMs);
        fakeNow += 1000;
        return { exitCode: 0, timedOut: false, stdout: "", stderr: "" };
      },
      onAppend: () => {
        appends += 1;
      },
      onCommit: () => {
        commits += 1;
      },
    });
    const result = await runDirectNext(runtime, ref);
    const data = result.data as Record<string, unknown>;
    expect(data.state).toBe("review");
    expect(seen).toEqual(["lint", "format:check", "check:boundaries", "new-code-naming"]);
    expect(timeouts).toEqual([
      DELIVERY_STATIC_CHECK_BUDGET_MS,
      DELIVERY_STATIC_CHECK_BUDGET_MS - 1000,
      DELIVERY_STATIC_CHECK_BUDGET_MS - 2000,
      DELIVERY_STATIC_CHECK_BUDGET_MS - 3000,
    ]);
    expect(appends).toBe(1);
    expect(commits).toBe(1);
    expect(events.some((event) => event.kind === "gate.outcome")).toBe(false);

    const timeoutRef = "GH-942";
    let timeoutNow = 0;
    let timeoutAppends = 0;
    let timeoutCommits = 0;
    const timeoutEvents = eventsFromJsonl(deliveryReadyEvents(timeoutRef));
    const timeoutSeen: string[] = [];
    const timeoutRuntime = directRuntimeOf({
      ref: timeoutRef,
      events: timeoutEvents,
      nowMs: () => timeoutNow,
      staticCheckRunner: async (check, context) => {
        timeoutSeen.push(check.id);
        void context;
        timeoutNow += 500;
        if (check.id === "format:check") {
          return { exitCode: 1, timedOut: true, stdout: "", stderr: "" };
        }
        return { exitCode: 0, timedOut: false, stdout: "", stderr: "" };
      },
      onAppend: () => {
        timeoutAppends += 1;
      },
      onCommit: () => {
        timeoutCommits += 1;
      },
    });
    const timeoutResult = await runDirectNext(timeoutRuntime, timeoutRef);
    const timeoutError = timeoutResult.error as Record<string, unknown> | undefined;
    expect(timeoutError?.code).toBe("verify.gates.failed");
    expect(timeoutError?.remediationHint).toBe(STATIC_CHECK_FAILURE_HINT);
    const timeoutSummary = typeof timeoutError?.summary === "string" ? timeoutError.summary : "";
    expect(timeoutSummary).toContain("format:check");
    expect(timeoutSummary).toContain("timed out");
    expect(timeoutSummary).not.toContain("failing file");
    expect(timeoutSeen).toEqual(["lint", "format:check"]);
    expect(timeoutAppends).toBe(0);
    expect(timeoutCommits).toBe(0);
    expect(timeoutEvents.some((event) => event.kind === "gate.outcome")).toBe(false);
  }, 30_000);

  test("the refusal tail is redacted and bounded to 512 characters", async () => {
    const ref = "GH-943";
    const events = eventsFromJsonl(deliveryReadyEvents(ref));
    const hostRoot = ["", "home", "person"].join("/");
    const rawOutput = [
      "src/bad.ts:10:2 lint/suspicious/noDebugger ━━━━━━━━━━━━━━━━━━━━",
      "  × Unexpected use of the debugger statement.",
      `  ${hostRoot}/secret/leak.ts`,
      "x".repeat(900),
    ].join("\n");
    const excerpt = failingDiagnosticExcerpt(rawOutput, 512);
    expect(excerpt).toBeDefined();
    const expected = gateRunOutputTail(excerpt ?? rawOutput);
    expect(expected.outputTail.length).toBeLessThanOrEqual(512);
    expect(expected.outputTail).toContain("<path>");
    let appends = 0;
    const runtime = directRuntimeOf({
      ref,
      events,
      staticCheckRunner: async () => ({
        exitCode: 1,
        timedOut: false,
        stdout: rawOutput,
        stderr: "",
      }),
      onAppend: () => {
        appends += 1;
      },
    });
    const result = await runDirectNext(runtime, ref);
    const error = result.error as Record<string, unknown> | undefined;
    expect(error?.code).toBe("verify.gates.failed");
    const summary = typeof error?.summary === "string" ? error.summary : "";
    expect(summary).toContain("src/bad.ts");
    expect(summary).toContain(`output tail: ${expected.outputTail}`);
    expect(summary).not.toContain(hostRoot);
    expect(tailOfSummary(summary)).toBe(expected.outputTail);
    expect(appends).toBe(0);
  }, 30_000);

  test("GH-581 failing-file extraction over recorded real outputs of Biome lint, Biome format, depcruise and new-code-naming returns the first repository-relative file, skips absolute or redacted paths and never fabricates a path", () => {
    expect(extractFirstFailingFile(REAL_MULTI_DIAGNOSTIC_LINT_OUTPUT)).toBe(
      "packages/core/src/domain/static-checks.ts",
    );
    const warningBlock = [
      "packages/cli/src/commands/message.ts:65:28 lint/complexity/useLiteralKeys  FIXABLE  ━━━━━━━━━━━━━━━━",
      "  i The computed expression can be simplified without the use of a string literal.",
    ].join("\n");
    const hundredsOfWarningsThenError = [
      ...Array.from({ length: 250 }, () => warningBlock),
      REAL_MULTI_DIAGNOSTIC_LINT_OUTPUT,
    ].join("\n");
    expect(extractFirstFailingFile(hundredsOfWarningsThenError)).toBe(
      "packages/core/src/domain/static-checks.ts",
    );
    expect(extractFirstFailingFile(REAL_FORMAT_OUTPUT)).toBe("package.json");
    expect(extractFirstFailingFile(REAL_DEPCRUISE_OUTPUT)).toBe("packages/core/src/a.ts");
    expect(extractFirstFailingFile(REAL_WORKSPACE_ENTRYPOINTS_FAIL_OUTPUT)).toBe(
      "packages/cli/src/commands/x.ts",
    );
    expect(extractFirstFailingFile(REAL_NEW_CODE_NAMING_OUTPUT)).toBe(
      "packages/core/src/domain/bad.ts",
    );
    expect(
      extractFirstFailingFile(
        "FAIL new-code-naming: stale baseline entry packages/gone.ts: the file does not exist on the governed surface",
      ),
    ).toBe("packages/gone.ts");

    // Warnings and infos are not errors; a warning-only output names no file.
    expect(
      extractFirstFailingFile(
        [
          "packages/cli/src/commands/message.ts:65:28 lint/complexity/useLiteralKeys  FIXABLE  ━━━",
          "  i The computed expression can be simplified without the use of a string literal.",
          "packages/zz/bad2.ts:1:22 lint/style/noNonNullAssertion ━━━",
          "  ! Forbidden non-null assertion.",
          "Found 2 warnings.",
          "ELIFECYCLE  Command failed with exit code 1.",
        ].join("\n"),
      ),
    ).toBeUndefined();

    // An interrupted diagnostic without its severity marker is never fabricated.
    expect(
      extractFirstFailingFile(
        "packages/core/src/domain/static-checks.ts:98:22 lint/suspicious/noControlCharactersInRegex ━━━",
      ),
    ).toBeUndefined();

    // Absolute, parent-relative and redacted paths are skipped.
    const absoluteUserRoot = ["", "home", "person", "repo"].join("/");
    for (const line of [
      `${absoluteUserRoot}/packages/x.ts:1:1 lint/suspicious/noDebugger ━━━\n  × error`,
      "<repo>/packages/x.ts:1:1 lint/suspicious/noDebugger ━━━\n  × error",
      "~/secret/x.ts:1:1 lint/suspicious/noDebugger ━━━\n  × error",
      "../outside/x.ts:1:1 lint/suspicious/noDebugger ━━━\n  × error",
      "error no-circular: /abs/a.ts → /abs/b.ts",
    ]) {
      expect(extractFirstFailingFile(line), line).toBeUndefined();
    }
    for (const output of [
      "",
      "ELIFECYCLE  Command failed with exit code 1.",
      "lint/suspicious/noDebugger unexpected",
      'FAIL workspace-entrypoints: packages/cli: workspaceImports keys ["a"] != ["b"]',
    ]) {
      expect(extractFirstFailingFile(output), output).toBeUndefined();
    }

    const excerpt = failingDiagnosticExcerpt(REAL_MULTI_DIAGNOSTIC_LINT_OUTPUT, 512);
    expect(excerpt).toBeDefined();
    expect(excerpt).toContain(
      "packages/core/src/domain/static-checks.ts:98:22 lint/suspicious/noControlCharactersInRegex",
    );
    expect(excerpt).toContain("× Unexpected control character in a regular expression.");
    expect(excerpt).not.toContain("ELIFECYCLE");
    expect((excerpt ?? "").length).toBeLessThanOrEqual(512);
  }, 30_000);

  test("the refusal over recorded real multi-diagnostic lint output names the error diagnostic and carries its block, not the ELIFECYCLE footer", async () => {
    const ref = "GH-950";
    const events = eventsFromJsonl(deliveryReadyEvents(ref));
    const runtime = directRuntimeOf({
      ref,
      events,
      staticCheckRunner: async () => ({
        exitCode: 1,
        timedOut: false,
        stdout: REAL_MULTI_DIAGNOSTIC_LINT_OUTPUT,
        stderr: "",
      }),
    });
    const result = await runDirectNext(runtime, ref);
    const error = result.error as Record<string, unknown> | undefined;
    expect(error?.code).toBe("verify.gates.failed");
    const summary = typeof error?.summary === "string" ? error.summary : "";
    expect(summary).toContain("lint");
    expect(summary).toContain("packages/core/src/domain/static-checks.ts");
    expect(summary).toContain("Unexpected control character in a regular expression.");
    expect(summary).not.toContain("packages/cli/src/commands/message.ts");
    expect(summary).not.toContain("ELIFECYCLE");
    expect((tailOfSummary(summary) ?? "").length).toBeLessThanOrEqual(512);
  }, 30_000);

  test("the exhausted static-check budget refuses accurately before the next check runs", async () => {
    const ref = "GH-952";
    let fakeNow = 0;
    const seen: string[] = [];
    const events = eventsFromJsonl(deliveryReadyEvents(ref));
    let appends = 0;
    const runtime = directRuntimeOf({
      ref,
      events,
      nowMs: () => fakeNow,
      staticCheckRunner: async (check) => {
        seen.push(check.id);
        fakeNow += DELIVERY_STATIC_CHECK_BUDGET_MS + 1;
        return { exitCode: 0, timedOut: false, stdout: "", stderr: "" };
      },
      onAppend: () => {
        appends += 1;
      },
    });
    const result = await runDirectNext(runtime, ref);
    const error = result.error as Record<string, unknown> | undefined;
    expect(error?.code).toBe("verify.gates.failed");
    const summary = typeof error?.summary === "string" ? error.summary : "";
    expect(summary).toContain("static-check budget exhausted");
    expect(summary).toContain("before format:check ran");
    expect(summary).not.toContain("timed out");
    expect(summary).not.toContain("output tail:");
    expect(seen).toEqual(["lint"]);
    expect(appends).toBe(0);
  }, 30_000);

  test("the production default runner bounds a real child process tree at the budget deadline and kills it promptly", async () => {
    const ref = "GH-951";
    let spawnLog = "";
    let sleepPidFile = "";
    const probe = await buildProbe(
      [ref],
      (repo) => {
        seedChange(repo, ref, deliveryReadyEvents(ref));
      },
      {
        staticCheckRunner: null,
        staticCheckBudgetMs: 1000,
        environment: (context) => {
          const fake = fakeStaticCheckEnvironment(context, { lintHangs: true });
          spawnLog = fake.log;
          sleepPidFile = join(context.home, "sleep.pid");
          return {
            PATH: `${fake.path}:${dirname(process.execPath)}:/usr/bin:/bin`,
            GH581_SPAWN_LOG: fake.log,
            GH581_SLEEP_PID: sleepPidFile,
          };
        },
      },
    );
    const beforeEvents = eventsOf(probe.root, ref);
    const beforeHead = git(probe.root, ["rev-parse", "HEAD"]).trim();
    const startedAt = Date.now();
    const outcome = await run(probe, ["workflow", "next", ref]);
    const elapsedMs = Date.now() - startedAt;
    expect(outcome.exitCode).toBe(1);
    const error = outcome.envelope?.error as Record<string, unknown> | undefined;
    expect(error?.code).toBe("verify.gates.failed");
    const summary = typeof error?.summary === "string" ? error.summary : "";
    expect(summary).toContain("lint");
    expect(summary).toContain("timed out");
    expect(summary).not.toContain("failing file");
    expect(elapsedMs).toBeLessThan(8000);
    expect(spawnRecordsOf(spawnLog)).toEqual([{ binary: "pnpm", cwd: probe.root, args: "lint" }]);
    const afterEvents = eventsOf(probe.root, ref);
    expect(afterEvents.length).toBe(beforeEvents.length);
    expect(completionsOf(afterEvents).get("delivery")).toBeUndefined();
    expect(completionsOf(afterEvents).get("review")).toBeUndefined();
    expect(git(probe.root, ["rev-parse", "HEAD"]).trim()).toBe(beforeHead);

    expect(existsSync(sleepPidFile)).toBe(true);
    const childPid = Number(readFileSync(sleepPidFile, "utf8").trim());
    expect(Number.isInteger(childPid) && childPid > 0).toBe(true);
    let alive = true;
    for (let attempt = 0; attempt < 40 && alive; attempt += 1) {
      try {
        process.kill(childPid, 0);
        await new Promise((resolve) => setTimeout(resolve, 50));
      } catch {
        alive = false;
      }
    }
    expect(alive).toBe(false);
  }, 180_000);

  test("the host tree runner escalates a SIGTERM-ignoring child tree to SIGKILL when the deadline fires", async () => {
    const base = mkdtempSync(join(process.cwd(), "tmp", "tmpdir", "gh581-tree-"));
    const pidFile = join(base, "child.pid");
    const driverPath = join(base, "driver.ts");
    let driver: ReturnType<typeof Bun.spawn> | undefined;
    try {
      const hostModule = join(process.cwd(), "packages", "adapters", "src", "host", "index.ts");
      const command =
        `sh -c 'trap "" TERM; while true; do sleep 20; done' & ` +
        'echo $! > "$GH581_CHILD_PID"; wait';
      writeFileSync(
        driverPath,
        [
          `import { createHostSpawnTreeRunner } from ${JSON.stringify(hostModule)};`,
          "const runner = createHostSpawnTreeRunner();",
          `const result = await runner("sh", ["-c", ${JSON.stringify(command)}], {`,
          "  cwd: process.argv[2],",
          '  env: { PATH: "/usr/bin:/bin", GH581_CHILD_PID: process.argv[3] },',
          "  timeout: 800,",
          "});",
          "process.stdout.write(JSON.stringify(result));",
        ].join("\n"),
        "utf8",
      );
      driver = Bun.spawn([process.execPath, driverPath, base, pidFile], {
        cwd: process.cwd(),
        stdout: "pipe",
        stderr: "ignore",
      });
      const output = await new Response(driver.stdout).text();
      expect(await driver.exited).toBe(0);
      expect((JSON.parse(output) as { timedOut: boolean }).timedOut).toBe(true);
      expect(existsSync(pidFile)).toBe(true);
      const childPid = Number(readFileSync(pidFile, "utf8").trim());
      expect(Number.isInteger(childPid) && childPid > 0).toBe(true);
      let alive = true;
      for (let attempt = 0; attempt < 20 && alive; attempt += 1) {
        try {
          process.kill(childPid, 0);
          await new Promise((resolve) => setTimeout(resolve, 25));
        } catch {
          alive = false;
        }
      }
      expect(alive).toBe(false);
    } finally {
      if (driver !== undefined) {
        try {
          driver.kill("SIGKILL");
        } catch {
          // already exited
        }
      }
      if (existsSync(pidFile)) {
        const pid = Number(readFileSync(pidFile, "utf8").trim());
        if (Number.isInteger(pid) && pid > 0) {
          try {
            process.kill(pid, "SIGKILL");
          } catch {
            // already gone
          }
        }
      }
      rmSync(base, { recursive: true, force: true });
    }
  }, 30_000);

  test("the host tree runner forwards SIGTERM from its CLI process to the check process group", async () => {
    const base = mkdtempSync(join(process.cwd(), "tmp", "tmpdir", "gh581-signal-"));
    const pidFile = join(base, "child.pid");
    const driverPath = join(base, "driver.ts");
    let driver: ReturnType<typeof Bun.spawn> | undefined;
    try {
      const hostModule = join(process.cwd(), "packages", "adapters", "src", "host", "index.ts");
      const command =
        `sh -c 'trap "" TERM; while true; do sleep 20; done' </dev/null >/dev/null 2>&1 & ` +
        'echo $! > "$GH581_CHILD_PID"; sleep 20';
      writeFileSync(
        driverPath,
        [
          `import { createHostSpawnTreeRunner } from ${JSON.stringify(hostModule)};`,
          "const runner = createHostSpawnTreeRunner();",
          `const result = await runner("sh", ["-c", ${JSON.stringify(command)}], {`,
          "  cwd: process.argv[2],",
          '  env: { PATH: "/usr/bin:/bin", GH581_CHILD_PID: process.argv[3] },',
          "  timeout: 30000,",
          "});",
          "process.stdout.write(JSON.stringify(result));",
        ].join("\n"),
        "utf8",
      );
      driver = Bun.spawn([process.execPath, driverPath, base, pidFile], {
        cwd: process.cwd(),
        stdout: "ignore",
        stderr: "ignore",
      });
      let childPid = 0;
      for (let attempt = 0; attempt < 100 && childPid <= 0; attempt += 1) {
        if (existsSync(pidFile)) childPid = Number(readFileSync(pidFile, "utf8").trim());
        if (childPid <= 0) await new Promise((resolve) => setTimeout(resolve, 30));
      }
      expect(childPid).toBeGreaterThan(0);
      const signaledAt = Date.now();
      driver.kill("SIGTERM");
      let boundTimer: ReturnType<typeof setTimeout> | undefined;
      const exited = await Promise.race([
        driver.exited.then(() => true),
        new Promise<boolean>((resolve) => {
          boundTimer = setTimeout(() => resolve(false), 3000);
        }),
      ]);
      if (boundTimer !== undefined) clearTimeout(boundTimer);
      expect(exited).toBe(true);
      expect(Date.now() - signaledAt).toBeLessThan(3000);
      const exitCode =
        driver.exitCode ??
        (driver.signalCode === "SIGTERM" ? 143 : driver.signalCode === "SIGINT" ? 130 : null);
      expect(exitCode).toBe(143);
      let alive = true;
      for (let attempt = 0; attempt < 40 && alive; attempt += 1) {
        try {
          process.kill(childPid, 0);
          await new Promise((resolve) => setTimeout(resolve, 25));
        } catch {
          alive = false;
        }
      }
      expect(alive).toBe(false);
    } finally {
      if (driver !== undefined) {
        try {
          driver.kill("SIGKILL");
        } catch {
          // already exited
        }
      }
      if (existsSync(pidFile)) {
        const pid = Number(readFileSync(pidFile, "utf8").trim());
        if (Number.isInteger(pid) && pid > 0) {
          try {
            process.kill(pid, "SIGKILL");
          } catch {
            // already gone
          }
        }
      }
      rmSync(base, { recursive: true, force: true });
    }
  }, 30_000);

  test("delivery completion without a static-check runner fails closed verify.gates.unavailable with no event or commit", async () => {
    const ref = "GH-944";
    const events = eventsFromJsonl(deliveryReadyEvents(ref));
    let appends = 0;
    let commits = 0;
    const runtime = directRuntimeOf({
      ref,
      events,
      onAppend: () => {
        appends += 1;
      },
      onCommit: () => {
        commits += 1;
      },
    });
    const result = await runDirectNext(runtime, ref);
    const error = result.error as Record<string, unknown> | undefined;
    expect(error?.code).toBe("verify.gates.unavailable");
    expect(error?.kind).toBe("verify");
    expect(error?.remediationHint).toBe(
      "Configure the static-check runner and re-run workflow next.",
    );
    const summary = typeof error?.summary === "string" ? error.summary : "";
    expect(summary).toContain("static-check runner");
    expect(appends).toBe(0);
    expect(commits).toBe(0);
    expect(events.length).toBe(eventsFromJsonl(deliveryReadyEvents(ref)).length);
  }, 30_000);
});

// ---------------------------------------------------------------------------
// GH-704 — the review guard reads only reviewer-seat review.verdict events
// keyed by the real review-command identity, never a pre-code-reader or
// closeout-ingested verdict.
// ---------------------------------------------------------------------------

const reviewStateEvents = (ref: string, tail: readonly string[]): string =>
  [
    seedLine(ref, 1, "capsule.opened", "contract", {
      contractVersion: "delivery.capsule.v1",
      workItemRef: ref,
    }),
    complete(ref, 2, "intake"),
    complete(ref, 3, "contract"),
    complete(ref, 4, "preflight"),
    stepDone(ref, 5, "PH-01-S01"),
    stepDone(ref, 6, "PH-01-S02"),
    complete(ref, 7, "delivery"),
    lintGate(ref, 8, "pass"),
    ...tail,
  ].join("");

const largeReviewStateEvents = (ref: string, tail: readonly string[]): string =>
  [
    seedLine(ref, 1, "capsule.opened", "contract", {
      contractVersion: "delivery.capsule.v1",
      workItemRef: ref,
    }),
    complete(ref, 2, "intake"),
    complete(ref, 3, "contract"),
    complete(ref, 4, "preflight"),
    stepDone(ref, 5, "PH-01-S01"),
    stepDone(ref, 6, "PH-01-S02"),
    complete(ref, 7, "pre_code_read"),
    complete(ref, 8, "delivery"),
    lintGate(ref, 9, "pass"),
    ...tail,
  ].join("");

const gatesStateEvents = (ref: string, tail: readonly string[]): string =>
  [
    seedLine(ref, 1, "capsule.opened", "contract", {
      contractVersion: "delivery.capsule.v1",
      workItemRef: ref,
    }),
    complete(ref, 2, "intake"),
    complete(ref, 3, "contract"),
    complete(ref, 4, "preflight"),
    stepDone(ref, 5, "PH-01-S01"),
    stepDone(ref, 6, "PH-01-S02"),
    complete(ref, 7, "delivery"),
    complete(ref, 8, "review"),
    lintGate(ref, 9, "pass"),
    mergeGate(ref, 10),
    ...tail,
  ].join("");

const commitBranchChange = (probe: Probe, ref: string): void => {
  const path = `src/${ref.toLowerCase()}-branch-change.ts`;
  writeFileSync(join(probe.root, path), `export const branchChange = "${ref}";\n`, "utf8");
  git(probe.root, ["add", path]);
  git(probe.root, ["commit", "-m", `feat: branch change for ${ref}`]);
};

describe("GH-704 the workflow review guard reads only reviewer-seat verdicts", () => {
  test("TC-01 a pre-code-reader pass and a closeout-ingested key alone leave the review guard unknown and append nothing", async () => {
    const ref = "GH-971";
    const preCode = buildReviewVerdict({
      changeRef: ref,
      reader: "pre-code-reader",
      round: 3,
      verdict: "pass",
    });
    expect(preCode.ok).toBe(true);
    if (!preCode.ok) return;
    const probe = await buildProbe([ref], (repo) => {
      seedChange(
        repo,
        ref,
        reviewStateEvents(ref, [
          seedLine(
            ref,
            9,
            "review.verdict",
            "review",
            { iteration: 3, verdict: "pass" },
            preCode.request.eventKey,
          ),
          seedLine(
            ref,
            10,
            "review.verdict",
            "closeout",
            { iteration: 1, verdict: "pass" },
            `${ref}:review:1`,
          ),
        ]),
      );
    });
    commitBranchChange(probe, ref);

    const seeded = eventsOf(probe.root, ref);
    expect(seeded.find((event) => event.eventKey === preCode.request.eventKey)?.kind).toBe(
      "review.verdict",
    );
    expect(seeded.find((event) => event.eventKey === `${ref}:review:1`)?.kind).toBe(
      "review.verdict",
    );

    const status = await run(probe, ["workflow", "status", ref]);
    expect(status.exitCode).toBe(0);
    const statusData = dataOf(status);
    expect(statusData.state).toBe("review");
    expect(factById(statusData, "noFurtherRound")?.met).toBe("unknown");

    const before = eventsOf(probe.root, ref).length;
    const outcome = await run(probe, ["workflow", "next", ref]);
    expect(outcome.exitCode).toBe(0);
    const data = dataOf(outcome);
    expect(data.completed).toBeUndefined();
    expect(data.state).toBe("review");
    const after = eventsOf(probe.root, ref);
    expect(after.length).toBe(before);
    expect(
      after.some((event) => {
        if (event.kind !== "phase.transition") return false;
        const payload = event.payload as Record<string, unknown>;
        return payload.phaseId === "review" && payload.operation === "complete";
      }),
    ).toBe(false);
  }, 30_000);

  test("TC-02 a reviewer-seat pass keyed by buildReviewVerdict completes review and reviewVerdictStands reads true", async () => {
    const ref = "GH-972";
    const reviewerPass = buildReviewVerdict({
      changeRef: ref,
      reader: "reviewer",
      round: 1,
      verdict: "pass",
    });
    expect(reviewerPass.ok).toBe(true);
    if (!reviewerPass.ok) return;
    const probe = await buildProbe([ref], (repo) => {
      seedChange(repo, ref, reviewStateEvents(ref, [reviewVerdict(ref, 9)]));
    });
    commitBranchChange(probe, ref);

    const seededReview = eventsOf(probe.root, ref).find((event) => event.kind === "review.verdict");
    expect(seededReview?.eventKey).toBe(reviewerPass.request.eventKey);
    expect(seededReview?.payload).toEqual({ iteration: 1, verdict: "pass" });

    const before = eventsOf(probe.root, ref).length;
    const outcome = await run(probe, ["workflow", "next", ref]);
    expect(outcome.exitCode).toBe(0);
    const data = dataOf(outcome);
    expect(data.completed).toEqual({
      state: "review",
      verdict: "pass",
      ordinal: expect.any(Number),
    });
    expect(data.state).toBe("gates");
    const after = eventsOf(probe.root, ref);
    expect(after.length).toBe(before + 1);
    expect(after[after.length - 1]?.kind).toBe("phase.transition");
    expect(after[after.length - 1]?.payload).toEqual({
      phaseId: "review",
      operation: "complete",
      outcome: "landed",
    });

    const status = await run(probe, ["workflow", "status", ref]);
    expect(status.exitCode).toBe(0);
    const statusData = dataOf(status);
    expect(statusData.state).toBe("gates");
    expect(factById(statusData, "reviewVerdictStands")?.met).toBe(true);
  }, 30_000);

  test("TC-02 a large-change reviewer-seat pass with a closed pre-code-reader material finding completes review while a reviewer-raised material finding refuses", async () => {
    const largeFlags = ["thin-coverage", "irreversible"];
    const preCodeRef = "GH-974";
    const preCodeProbe = await buildProbe([preCodeRef], (repo) => {
      seedChange(
        repo,
        preCodeRef,
        largeReviewStateEvents(preCodeRef, [
          reviewVerdict(preCodeRef, 10),
          reviewFinding(preCodeRef, 11, { id: "RFIND-01", raisedBy: "pre-code-reader" }),
        ]),
        { lint: "pass", flags: largeFlags },
      );
    });
    commitBranchChange(preCodeProbe, preCodeRef);

    const preCodeStatus = await run(preCodeProbe, ["workflow", "status", preCodeRef]);
    expect(preCodeStatus.exitCode).toBe(0);
    const preCodeStatusData = dataOf(preCodeStatus);
    expect(preCodeStatusData.state).toBe("review");
    expect(factById(preCodeStatusData, "noFurtherRound")?.met).toBe(true);

    const preCodeBefore = eventsOf(preCodeProbe.root, preCodeRef).length;
    const preCodeOutcome = await run(preCodeProbe, ["workflow", "next", preCodeRef]);
    expect(preCodeOutcome.exitCode).toBe(0);
    const preCodeData = dataOf(preCodeOutcome);
    expect(preCodeData.completed).toEqual({
      state: "review",
      verdict: "pass",
      ordinal: expect.any(Number),
    });
    expect(preCodeData.state).toBe("gates");
    const preCodeAfter = eventsOf(preCodeProbe.root, preCodeRef);
    expect(preCodeAfter.length).toBe(preCodeBefore + 1);
    expect(preCodeAfter[preCodeAfter.length - 1]?.kind).toBe("phase.transition");

    const preCodeFinalStatus = await run(preCodeProbe, ["workflow", "status", preCodeRef]);
    expect(preCodeFinalStatus.exitCode).toBe(0);
    const preCodeFinalData = dataOf(preCodeFinalStatus);
    expect(preCodeFinalData.state).toBe("gates");
    expect(factById(preCodeFinalData, "reviewVerdictStands")?.met).toBe(true);

    const reviewerRef = "GH-975";
    const reviewerProbe = await buildProbe([reviewerRef], (repo) => {
      seedChange(
        repo,
        reviewerRef,
        largeReviewStateEvents(reviewerRef, [
          reviewVerdict(reviewerRef, 10),
          reviewFinding(reviewerRef, 11, { id: "RFIND-01", raisedBy: "reviewer" }),
        ]),
        { lint: "pass", flags: largeFlags },
      );
    });
    commitBranchChange(reviewerProbe, reviewerRef);

    const reviewerStatus = await run(reviewerProbe, ["workflow", "status", reviewerRef]);
    expect(reviewerStatus.exitCode).toBe(0);
    const reviewerStatusData = dataOf(reviewerStatus);
    expect(reviewerStatusData.state).toBe("review");
    expect(factById(reviewerStatusData, "noFurtherRound")?.met).toBe(false);

    const reviewerBefore = eventsOf(reviewerProbe.root, reviewerRef).length;
    const reviewerOutcome = await run(reviewerProbe, ["workflow", "next", reviewerRef]);
    expect(reviewerOutcome.exitCode).toBe(0);
    const reviewerData = dataOf(reviewerOutcome);
    expect(reviewerData.completed).toBeUndefined();
    expect(reviewerData.state).toBe("review");
    expect(eventsOf(reviewerProbe.root, reviewerRef).length).toBe(reviewerBefore);
  }, 30_000);

  test("TC-05 review rounds allowed --reader reviewer scopes earned-round findings to the reviewer seat on a large change", async () => {
    const ref = "GH-976";
    const preCodeProbe = await buildProbe([ref], (repo) => {
      seedChange(
        repo,
        ref,
        largeReviewStateEvents(ref, [
          reviewFinding(ref, 10, { id: "RFIND-01", raisedBy: "pre-code-reader" }),
        ]),
        { lint: "pass", flags: ["thin-coverage", "irreversible"] },
      );
    });

    const refused = await runReview(preCodeProbe, [
      "review",
      "rounds",
      "allowed",
      ref,
      "--reader",
      "reviewer",
      "--round",
      "2",
    ]);
    expect(refused.exitCode).toBe(0);
    const refusedData = dataOf(refused);
    expect(refusedData.allowed).toBe(false);
    expect(refusedData.materialFindings).toBe(0);
    expect(refusedData.recorded).toBe(false);
    expect(String(refusedData.reason)).toContain("not earned");

    const preCode = await runReview(preCodeProbe, [
      "review",
      "rounds",
      "allowed",
      ref,
      "--reader",
      "pre-code-reader",
      "--round",
      "2",
    ]);
    expect(preCode.exitCode).toBe(0);
    const preCodeData = dataOf(preCode);
    expect(preCodeData.allowed).toBe(true);
    expect(preCodeData.materialFindings).toBe(1);

    const reviewerRef = "GH-977";
    const reviewerProbe = await buildProbe([reviewerRef], (repo) => {
      seedChange(
        repo,
        reviewerRef,
        largeReviewStateEvents(reviewerRef, [
          reviewFinding(reviewerRef, 10, { id: "RFIND-01", raisedBy: "reviewer" }),
        ]),
        { lint: "pass", flags: ["thin-coverage", "irreversible"] },
      );
    });

    const allowed = await runReview(reviewerProbe, [
      "review",
      "rounds",
      "allowed",
      reviewerRef,
      "--reader",
      "reviewer",
      "--round",
      "2",
    ]);
    expect(allowed.exitCode).toBe(0);
    const allowedData = dataOf(allowed);
    expect(allowedData.allowed).toBe(true);
    expect(allowedData.materialFindings).toBe(1);
    expect(allowedData.recorded).toBe(false);
    expect(String(allowedData.reason)).toContain("earned");
  }, 30_000);

  test("TC-03 a later pre-code-reader pass does not mask an earlier reviewer-seat fail", async () => {
    const ref = "GH-973";
    const reviewerFail = buildReviewVerdict({
      changeRef: ref,
      reader: "reviewer",
      round: 1,
      verdict: "fail",
    });
    const preCodePass = buildReviewVerdict({
      changeRef: ref,
      reader: "pre-code-reader",
      round: 2,
      verdict: "pass",
    });
    expect(reviewerFail.ok && preCodePass.ok).toBe(true);
    if (!reviewerFail.ok || !preCodePass.ok) return;
    expect(reviewerFail.request.eventKey).not.toBe(preCodePass.request.eventKey);

    const probe = await buildProbe([ref], (repo) => {
      seedChange(
        repo,
        ref,
        gatesStateEvents(ref, [
          reviewVerdict(ref, 11, { reader: "reviewer", round: 1, verdict: "fail" }),
          reviewVerdict(ref, 12, { reader: "pre-code-reader", round: 2, verdict: "pass" }),
        ]),
      );
    });
    const verdicts = eventsOf(probe.root, ref).filter((event) => event.kind === "review.verdict");
    expect(verdicts.map((event) => event.eventKey)).toEqual([
      reviewerFail.request.eventKey,
      preCodePass.request.eventKey,
    ]);

    const status = await run(probe, ["workflow", "status", ref]);
    expect(status.exitCode).toBe(0);
    const statusData = dataOf(status);
    expect(statusData.state).toBe("gates");
    expect(factById(statusData, "reviewVerdictStands")?.met).toBe(false);
  }, 30_000);
});
