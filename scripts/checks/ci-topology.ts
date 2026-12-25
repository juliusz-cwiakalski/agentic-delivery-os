/**
 * TC-SCAFFOLD-023 — CI topology: binding TypeScript jobs beside byte-unchanged
 * bash jobs, on PRs to main-tools and pushes to delivery branches.
 */
import { spawnSync } from "node:child_process";
import { type Dirent, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

export const FAN_IN_JOB_ID = "ts-fan-in";
export const FAN_IN_DISPLAY_NAME = "TS required CI fan-in";
export const FAN_IN_EVALUATOR_STEP = "Evaluate mapped execution results";
export const FAN_IN_COMPLETION_CONDITION = "always()";

export const BASH_JOBS = [
  "verify-claude-build",
  "doc-distribution-guard",
  "inception-doc-consistency",
  "result-tuple-guard",
  "mutation-sandbox",
  "bash-tests",
  "shellcheck",
];

export const TS_JOBS = [
  "ts-fresh-clone",
  "ts-invariants",
  "ts-typecheck",
  "ts-lint",
  "ts-format",
  "ts-test",
  "ts-boundaries",
  "ts-build",
  "ts-exports",
  "ts-pins",
  "ts-publish-guard",
  "ts-license-audit",
  "ts-vuln",
  "ts-aggregate",
  "ts-commitlint",
  "ts-forbidden-literals",
  "ts-namespace-tree",
  "ts-retired-checks",
  "ts-wall-clock-budgets",
];

/** Every baseline job that owns a mapped execution in the coverage matrix. */
export const MAPPED_EXECUTION_JOBS: readonly string[] = [
  ...TS_JOBS.filter((job) => job !== FAN_IN_JOB_ID),
  ...BASH_JOBS,
].sort();

export const SCAN_JOB_ID = "ts-forbidden-literals";
export const SCAN_COMMAND = "bun run scripts/checks/forbidden-literals.ts";
export const TREE_JOB_ID = "ts-namespace-tree";
export const TREE_COMMAND = "bun run scripts/checks/namespace-tree.ts";

type WorkflowStep = {
  name?: string;
  uses?: string;
  run?: string;
  with?: Record<string, unknown>;
  env?: Record<string, unknown>;
  if?: unknown;
  "continue-on-error"?: unknown;
};

type WorkflowJob = {
  name?: string;
  needs?: string[] | string;
  if?: unknown;
  "runs-on"?: string;
  permissions?: Record<string, unknown>;
  steps?: WorkflowStep[];
  "continue-on-error"?: unknown;
};

/**
 * GH-665: the shadow/landed fail-closed fan-in job shape. When absent
 * (branch b) no failure is raised here; bindingness owns the reverted
 * allowance in that branch.
 */
export const fanInJobFailures = (workflow: { jobs?: Record<string, unknown> }): string[] => {
  const jobs = (workflow.jobs ?? {}) as Record<string, WorkflowJob>;
  const job = jobs[FAN_IN_JOB_ID];
  if (job === undefined) return [];
  const failures: string[] = [];
  const shaPinned = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+@[0-9a-f]{40}$/;
  if (job.name !== FAN_IN_DISPLAY_NAME) {
    failures.push(`ci.yml: ${FAN_IN_JOB_ID} display name must be ${FAN_IN_DISPLAY_NAME}`);
  }
  if (job["continue-on-error"] !== undefined) {
    failures.push(`ci.yml: ${FAN_IN_JOB_ID} must not be advisory (continue-on-error)`);
  }
  if (job.if !== FAN_IN_COMPLETION_CONDITION) {
    failures.push(
      `ci.yml: ${FAN_IN_JOB_ID} must declare the explicit completion condition if: ${FAN_IN_COMPLETION_CONDITION}`,
    );
  }
  if (job.permissions?.contents !== "read") {
    failures.push(`ci.yml: ${FAN_IN_JOB_ID} must declare permissions.contents: read`);
  }
  const needsList = Array.isArray(job.needs)
    ? job.needs
    : typeof job.needs === "string"
      ? [job.needs]
      : [];
  for (const mapped of MAPPED_EXECUTION_JOBS) {
    if (!needsList.includes(mapped)) {
      failures.push(`ci.yml: ${FAN_IN_JOB_ID} needs mapped execution job ${mapped}`);
    }
  }
  for (const need of needsList) {
    if (!MAPPED_EXECUTION_JOBS.includes(need)) {
      failures.push(`ci.yml: ${FAN_IN_JOB_ID} needs unexpected member ${need}`);
    }
  }
  const steps = job.steps ?? [];
  for (const step of steps) {
    if (step.uses !== undefined && !shaPinned.test(step.uses)) {
      failures.push(`ci.yml: ${FAN_IN_JOB_ID} action ${step.uses} is not SHA-pinned`);
    }
    if (step.if !== undefined) {
      failures.push(
        `ci.yml: ${FAN_IN_JOB_ID} step ${step.name ?? "?"} must not declare a step condition`,
      );
    }
    if (step["continue-on-error"] !== undefined) {
      failures.push(`ci.yml: ${FAN_IN_JOB_ID} step ${step.name ?? "?"} must not be advisory`);
    }
  }
  const evaluator = steps.find((step) => step.name === FAN_IN_EVALUATOR_STEP);
  if (evaluator === undefined) {
    failures.push(
      `ci.yml: ${FAN_IN_JOB_ID} must declare the needs evaluator step ${FAN_IN_EVALUATOR_STEP}`,
    );
    return failures;
  }
  const needsJson = String(evaluator.env?.NEEDS_JSON ?? "");
  if (!needsJson.includes("toJSON(needs)")) {
    failures.push(`ci.yml: ${FAN_IN_JOB_ID} evaluator must serialize needs with toJSON(needs)`);
  }
  const evaluatedSha = String(evaluator.env?.EVALUATED_SHA ?? "");
  if (
    !evaluatedSha.includes("github.event.pull_request.head.sha") ||
    !evaluatedSha.includes("github.sha")
  ) {
    failures.push(
      `ci.yml: ${FAN_IN_JOB_ID} evaluator must resolve the evaluated SHA from pull_request head or push github.sha`,
    );
  }
  const expectedMembers = String(evaluator.env?.EXPECTED_MEMBERS ?? "")
    .split(/\s+/)
    .filter((member) => member.length > 0);
  for (const mapped of MAPPED_EXECUTION_JOBS) {
    if (!expectedMembers.includes(mapped)) {
      failures.push(`ci.yml: ${FAN_IN_JOB_ID} evaluator expected members omit ${mapped}`);
    }
  }
  const evaluatorRun = evaluator.run ?? "";
  if (!evaluatorRun.includes("process.exit(1)")) {
    failures.push(
      `ci.yml: ${FAN_IN_JOB_ID} evaluator must exit non-zero on any non-success member`,
    );
  }
  if (!evaluatorRun.includes('result !== "success"')) {
    failures.push(`ci.yml: ${FAN_IN_JOB_ID} evaluator must require result === success`);
  }
  if (!evaluatorRun.includes("evaluated SHA")) {
    failures.push(`ci.yml: ${FAN_IN_JOB_ID} evaluator failure must name the evaluated SHA`);
  }
  if (!evaluatorRun.includes("failing members")) {
    failures.push(`ci.yml: ${FAN_IN_JOB_ID} evaluator failure must name the failing members`);
  }
  return failures;
};

export const scanJobFailures = (
  root: string,
  workflow: { jobs?: Record<string, unknown> },
): string[] => gateJobFailures(root, workflow, SCAN_JOB_ID, SCAN_COMMAND);

/** The tree arm's CI binding: the same non-advisory posture and baseline fetch. */
export const treeJobFailures = (
  root: string,
  workflow: { jobs?: Record<string, unknown> },
): string[] => gateJobFailures(root, workflow, TREE_JOB_ID, TREE_COMMAND);

const gateJobFailures = (
  root: string,
  workflow: { jobs?: Record<string, unknown> },
  jobId: string,
  command: string,
): string[] => {
  const jobs = (workflow.jobs ?? {}) as Record<string, WorkflowJob>;
  const job = jobs[jobId];
  if (job === undefined) return [];

  const failures: string[] = [];
  if (job["continue-on-error"] !== undefined) {
    failures.push(`ci.yml: ${jobId} must not be advisory (continue-on-error)`);
  }
  if (job.permissions?.contents !== "read") {
    failures.push(`ci.yml: ${jobId} must declare permissions.contents: read`);
  }
  const steps = job.steps ?? [];
  const checkout = steps.find((step) => step.uses?.startsWith("actions/checkout@"));
  if (checkout === undefined || String(checkout.with?.["fetch-depth"]) !== "0") {
    failures.push(`ci.yml: ${jobId} must check out full history (fetch-depth: 0)`);
  }

  let baseline = "";
  try {
    baseline =
      (
        JSON.parse(
          readFileSync(join(root, "scripts/checks/forbidden-literals.registry.json"), "utf8"),
        ) as { corpusBaseline?: string }
      ).corpusBaseline ?? "";
  } catch {
    failures.push(`ci.yml: ${jobId} cannot resolve the registry corpusBaseline`);
  }
  if (!/^[0-9a-f]{40}$/.test(baseline)) {
    failures.push(`ci.yml: ${jobId} registry corpusBaseline is not a full commit SHA`);
  } else {
    const fetchStep = steps.find((step) => (step.run ?? "").includes("git fetch"));
    if (fetchStep === undefined || !(fetchStep.run ?? "").includes(baseline)) {
      failures.push(
        `ci.yml: ${jobId} must fetch the recorded corpusBaseline commit (missing baseline fetch)`,
      );
    }
  }

  if (!steps.some((step) => (step.run ?? "").includes(command))) {
    failures.push(`ci.yml: ${jobId} must run ${command}`);
  }
  return failures;
};

type Workflow = {
  on?: {
    push?: { branches?: string[] };
    pull_request?: { branches?: string[] };
  };
  concurrency?: unknown;
  jobs?: Record<string, unknown>;
};

/** The one head-keyed group: a push and a pull_request of one branch share it. */
export const CONCURRENCY_GROUP =
  "${{ github.workflow }}-${{ github.head_ref || github.ref_name }}" as const;

/** The refs whose runs are never cancelled. */
export const CONCURRENCY_PROTECTED_REFS = ["refs/heads/main", "refs/heads/main-tools"] as const;

/** The declared cancellation expression: false on the protected refs, true otherwise. */
export const CONCURRENCY_CANCEL_EXPRESSION =
  "${{ !(github.ref == 'refs/heads/main' || github.ref == 'refs/heads/main-tools') }}" as const;

/**
 * GH-520 DEC-06/DEC-07: the workflow-level concurrency posture. A group that is
 * not head-keyed and a cancellation that can fire on an integration ref are
 * both refused; the block declares exactly its two keys.
 */
export const concurrencyFailures = (concurrency: unknown): string[] => {
  const failures: string[] = [];
  if (typeof concurrency !== "object" || concurrency === null || Array.isArray(concurrency)) {
    return ["ci.yml: concurrency must declare a group and a cancellation"];
  }
  const block = concurrency as Readonly<Record<string, unknown>>;
  const keys = Object.keys(block).sort();
  if (keys.length !== 2 || keys[0] !== "cancel-in-progress" || keys[1] !== "group") {
    failures.push("ci.yml: concurrency must declare exactly group and cancel-in-progress");
  }
  if (block.group !== CONCURRENCY_GROUP) {
    failures.push(`ci.yml: concurrency group must be head-keyed (${CONCURRENCY_GROUP})`);
  }
  if (block["cancel-in-progress"] !== CONCURRENCY_CANCEL_EXPRESSION) {
    failures.push(
      `ci.yml: cancel-in-progress must be false on ${CONCURRENCY_PROTECTED_REFS.join(" and ")} and true otherwise`,
    );
  }
  return failures;
};

export type CoverageSource = "local-check" | "ci-job";
export type CoverageOwner = {
  readonly jobId: string;
  readonly step: string;
  readonly command: string;
};
export type DuplicateDisposition = "removed-in-branch-a" | "retained-baseline-duplicate";
export type DuplicateOccurrence = {
  readonly jobId: string;
  readonly step: string;
  readonly command: string;
  readonly disposition: DuplicateDisposition;
};
export type CoverageEntry = {
  readonly operation: string;
  readonly source: CoverageSource;
  readonly authoritativeOwner: CoverageOwner;
  readonly duplicateOccurrences: readonly DuplicateOccurrence[];
};
export type BranchAReplacement = {
  readonly jobId: string;
  readonly removedOperationOrLine: string;
  readonly survivingAuthoritativeOwner: string;
};
export type LocalCheckStep = {
  readonly operation: string;
  readonly token: string;
};

/** The byte-unchanged 21-step local `pnpm check` chain, in order. */
export const LOCAL_CHECK_STEPS: readonly LocalCheckStep[] = [
  { operation: "lint", token: "pnpm lint" },
  { operation: "format:check", token: "pnpm format:check" },
  { operation: "typecheck", token: "pnpm typecheck" },
  { operation: "changeset-precheck", token: "bun run scripts/checks/changeset-precheck.ts" },
  { operation: "test", token: "pnpm test" },
  { operation: "check:boundaries", token: "pnpm check:boundaries" },
  { operation: "allowlist-tripwire", token: "bun run scripts/checks/allowlist-tripwire.ts" },
  { operation: "check:memory", token: "pnpm check:memory" },
  { operation: "check:forbidden-literals", token: "pnpm check:forbidden-literals" },
  { operation: "new-code-naming", token: "bun run scripts/checks/new-code-naming.ts" },
  { operation: "check:vocabulary-prose", token: "pnpm check:vocabulary-prose" },
  { operation: "check:namespace-tree", token: "pnpm check:namespace-tree" },
  { operation: "id-prefix-register", token: "bun run scripts/checks/id-prefix-register.ts" },
  { operation: "harness-seat-binding", token: "bun run scripts/checks/harness-seat-binding.ts" },
  { operation: "prompt-conformance", token: "bun run scripts/checks/prompt-conformance.ts" },
  { operation: "v1-frontmatter", token: "bun run scripts/checks/v1-frontmatter.ts" },
  { operation: "help-guide-coverage", token: "bun run scripts/checks/help-guide-coverage.ts" },
  {
    operation: "contract-schema-examples",
    token: "bun run scripts/checks/contract-schema-examples.ts",
  },
  { operation: "surface-map", token: "bun run scripts/checks/surface-map.ts" },
  { operation: "retired-phase-callers", token: "bun run scripts/checks/retired-phase-callers.ts" },
  { operation: "exports-parity", token: "bun run scripts/checks/exports-parity.ts" },
];

const AGGREGATE_STEP = "Run the single aggregate check and record duration";
const STATIC_INVARIANTS_STEP = "Run static invariant checks";
const PROMPT_HELP_STEP = "Run deterministic prompt and help/guide conformance scans";

const retained = (jobId: string, step: string, command: string): DuplicateOccurrence => ({
  jobId,
  step,
  command,
  disposition: "retained-baseline-duplicate",
});

/**
 * GH-665: every unique operation of the baseline 26-job workflow and the
 * 21-step local chain maps to exactly one authoritative execution, with each
 * baseline duplicate occurrence declared beside it.
 */
export const CI_OPERATION_COVERAGE: readonly CoverageEntry[] = [
  {
    operation: "lint",
    source: "local-check",
    authoritativeOwner: { jobId: "ts-lint", step: "pnpm lint", command: "pnpm lint" },
    duplicateOccurrences: [retained("ts-aggregate", AGGREGATE_STEP, "pnpm lint")],
  },
  {
    operation: "format:check",
    source: "local-check",
    authoritativeOwner: {
      jobId: "ts-format",
      step: "pnpm format:check",
      command: "pnpm format:check",
    },
    duplicateOccurrences: [retained("ts-aggregate", AGGREGATE_STEP, "pnpm format:check")],
  },
  {
    operation: "typecheck",
    source: "local-check",
    authoritativeOwner: {
      jobId: "ts-typecheck",
      step: "pnpm typecheck",
      command: "pnpm typecheck",
    },
    duplicateOccurrences: [retained("ts-aggregate", AGGREGATE_STEP, "pnpm typecheck")],
  },
  {
    operation: "changeset-precheck",
    source: "local-check",
    authoritativeOwner: {
      jobId: "ts-aggregate",
      step: AGGREGATE_STEP,
      command: "bun run scripts/checks/changeset-precheck.ts",
    },
    duplicateOccurrences: [],
  },
  {
    operation: "test",
    source: "local-check",
    authoritativeOwner: { jobId: "ts-test", step: "pnpm test", command: "pnpm test" },
    duplicateOccurrences: [retained("ts-aggregate", AGGREGATE_STEP, "pnpm test")],
  },
  {
    operation: "check:boundaries",
    source: "local-check",
    authoritativeOwner: {
      jobId: "ts-boundaries",
      step: "pnpm check:boundaries",
      command: "pnpm check:boundaries",
    },
    duplicateOccurrences: [retained("ts-aggregate", AGGREGATE_STEP, "pnpm check:boundaries")],
  },
  {
    operation: "allowlist-tripwire",
    source: "local-check",
    authoritativeOwner: {
      jobId: "ts-aggregate",
      step: AGGREGATE_STEP,
      command: "bun run scripts/checks/allowlist-tripwire.ts",
    },
    duplicateOccurrences: [],
  },
  {
    operation: "check:memory",
    source: "local-check",
    authoritativeOwner: {
      jobId: "ts-invariants",
      step: STATIC_INVARIANTS_STEP,
      command: "bun run scripts/checks/memory-lint.ts",
    },
    duplicateOccurrences: [retained("ts-aggregate", AGGREGATE_STEP, "pnpm check:memory")],
  },
  {
    operation: "check:forbidden-literals",
    source: "local-check",
    authoritativeOwner: {
      jobId: "ts-forbidden-literals",
      step: "Run the forbidden-literal scan",
      command: "bun run scripts/checks/forbidden-literals.ts",
    },
    duplicateOccurrences: [
      retained("ts-aggregate", AGGREGATE_STEP, "pnpm check:forbidden-literals"),
    ],
  },
  {
    operation: "new-code-naming",
    source: "local-check",
    authoritativeOwner: {
      jobId: "ts-aggregate",
      step: AGGREGATE_STEP,
      command: "bun run scripts/checks/new-code-naming.ts",
    },
    duplicateOccurrences: [],
  },
  {
    operation: "check:vocabulary-prose",
    source: "local-check",
    authoritativeOwner: {
      jobId: "ts-aggregate",
      step: AGGREGATE_STEP,
      command: "pnpm check:vocabulary-prose",
    },
    duplicateOccurrences: [],
  },
  {
    operation: "check:namespace-tree",
    source: "local-check",
    authoritativeOwner: {
      jobId: "ts-namespace-tree",
      step: "Run the namespace tree arm",
      command: "bun run scripts/checks/namespace-tree.ts",
    },
    duplicateOccurrences: [retained("ts-aggregate", AGGREGATE_STEP, "pnpm check:namespace-tree")],
  },
  {
    operation: "id-prefix-register",
    source: "local-check",
    authoritativeOwner: {
      jobId: "ts-invariants",
      step: STATIC_INVARIANTS_STEP,
      command: "bun run scripts/checks/id-prefix-register.ts",
    },
    duplicateOccurrences: [
      retained("ts-aggregate", AGGREGATE_STEP, "bun run scripts/checks/id-prefix-register.ts"),
    ],
  },
  {
    operation: "harness-seat-binding",
    source: "local-check",
    authoritativeOwner: {
      jobId: "ts-invariants",
      step: "Verify the committed seat-binding block",
      command: "bun run scripts/checks/harness-seat-binding.ts",
    },
    duplicateOccurrences: [
      retained("ts-aggregate", AGGREGATE_STEP, "bun run scripts/checks/harness-seat-binding.ts"),
    ],
  },
  {
    operation: "prompt-conformance",
    source: "local-check",
    authoritativeOwner: {
      jobId: "ts-aggregate",
      step: PROMPT_HELP_STEP,
      command: "bun run scripts/checks/prompt-conformance.ts",
    },
    duplicateOccurrences: [
      retained("ts-aggregate", AGGREGATE_STEP, "bun run scripts/checks/prompt-conformance.ts"),
    ],
  },
  {
    operation: "v1-frontmatter",
    source: "local-check",
    authoritativeOwner: {
      jobId: "ts-invariants",
      step: "Verify definition files are wholly V2",
      command: "bun run scripts/checks/v1-frontmatter.ts",
    },
    duplicateOccurrences: [
      retained("ts-aggregate", AGGREGATE_STEP, "bun run scripts/checks/v1-frontmatter.ts"),
    ],
  },
  {
    operation: "help-guide-coverage",
    source: "local-check",
    authoritativeOwner: {
      jobId: "ts-aggregate",
      step: PROMPT_HELP_STEP,
      command: "bun run scripts/checks/help-guide-coverage.ts",
    },
    duplicateOccurrences: [
      retained("ts-aggregate", AGGREGATE_STEP, "bun run scripts/checks/help-guide-coverage.ts"),
    ],
  },
  {
    operation: "contract-schema-examples",
    source: "local-check",
    authoritativeOwner: {
      jobId: "ts-invariants",
      step: STATIC_INVARIANTS_STEP,
      command: "bun run scripts/checks/contract-schema-examples.ts",
    },
    duplicateOccurrences: [
      retained(
        "ts-aggregate",
        AGGREGATE_STEP,
        "bun run scripts/checks/contract-schema-examples.ts",
      ),
    ],
  },
  {
    operation: "surface-map",
    source: "local-check",
    authoritativeOwner: {
      jobId: "ts-aggregate",
      step: AGGREGATE_STEP,
      command: "bun run scripts/checks/surface-map.ts",
    },
    duplicateOccurrences: [],
  },
  {
    operation: "retired-phase-callers",
    source: "local-check",
    authoritativeOwner: {
      jobId: "ts-retired-checks",
      step: "Run retired-surface checks",
      command: "bun run scripts/checks/retired-phase-callers.ts",
    },
    duplicateOccurrences: [
      retained("ts-aggregate", AGGREGATE_STEP, "bun run scripts/checks/retired-phase-callers.ts"),
    ],
  },
  {
    operation: "exports-parity",
    source: "local-check",
    authoritativeOwner: {
      jobId: "ts-aggregate",
      step: AGGREGATE_STEP,
      command: "bun run scripts/checks/exports-parity.ts",
    },
    duplicateOccurrences: [],
  },
  {
    operation: "workspace-entrypoints",
    source: "ci-job",
    authoritativeOwner: {
      jobId: "ts-boundaries",
      step: "pnpm check:boundaries",
      command: "bun run scripts/checks/workspace-entrypoints.ts",
    },
    duplicateOccurrences: [
      retained(
        "ts-invariants",
        STATIC_INVARIANTS_STEP,
        "bun run scripts/checks/workspace-entrypoints.ts",
      ),
    ],
  },
  {
    operation: "secret-read-boundary",
    source: "ci-job",
    authoritativeOwner: {
      jobId: "ts-boundaries",
      step: "pnpm check:boundaries",
      command: "bun run scripts/checks/secret-read-boundary.ts",
    },
    duplicateOccurrences: [
      retained(
        "ts-invariants",
        STATIC_INVARIANTS_STEP,
        "bun run scripts/checks/secret-read-boundary.ts",
      ),
    ],
  },
  {
    operation: "ambient-globals",
    source: "ci-job",
    authoritativeOwner: {
      jobId: "ts-boundaries",
      step: "pnpm check:boundaries",
      command: "bun run scripts/checks/ambient-globals.ts",
    },
    duplicateOccurrences: [],
  },
  {
    operation: "dependency-boundaries",
    source: "ci-job",
    authoritativeOwner: {
      jobId: "ts-boundaries",
      step: "pnpm check:boundaries",
      command: "depcruise packages",
    },
    duplicateOccurrences: [],
  },
  {
    operation: "store-conformance",
    source: "ci-job",
    authoritativeOwner: {
      jobId: "ts-test",
      step: "Store conformance suite (implementations: file-store)",
      command: "bun test --timeout 30000 tests/behaviour/store-conformance.test.ts",
    },
    duplicateOccurrences: [
      retained("ts-test", "pnpm test", "pnpm test"),
      retained("ts-aggregate", AGGREGATE_STEP, "pnpm test"),
    ],
  },
  {
    operation: "fresh-clone-install",
    source: "ci-job",
    authoritativeOwner: {
      jobId: "ts-fresh-clone",
      step: "Install from the committed pins only",
      command: 'pnpm install --frozen-lockfile\ntest -z "$(git status --porcelain)"',
    },
    duplicateOccurrences: [],
  },
  {
    operation: "plugin-build",
    source: "ci-job",
    authoritativeOwner: {
      jobId: "verify-claude-build",
      step: "Build Claude Code plugin",
      command: "./scripts/build-claude-plugin.sh --verbose",
    },
    duplicateOccurrences: [],
  },
  {
    operation: "plugin-diff-check",
    source: "ci-job",
    authoritativeOwner: {
      jobId: "verify-claude-build",
      step: "Check for changes",
      command: "git diff --cached --exit-code .ados-claude/",
    },
    duplicateOccurrences: [],
  },
  {
    operation: "doc-distribution",
    source: "ci-job",
    authoritativeOwner: {
      jobId: "doc-distribution-guard",
      step: "Run doc-distribution drift guard",
      command: "bash scripts/.tests/test-doc-distribution.sh",
    },
    duplicateOccurrences: [],
  },
  {
    operation: "doc-distribution-modes",
    source: "ci-job",
    authoritativeOwner: {
      jobId: "doc-distribution-guard",
      step: "Run doc-distribution negative-mode self-tests",
      command: "bash scripts/.tests/test-doc-distribution-modes.sh",
    },
    duplicateOccurrences: [],
  },
  {
    operation: "inception-doc-set",
    source: "ci-job",
    authoritativeOwner: {
      jobId: "inception-doc-consistency",
      step: "Run inception doc-set consistency guard",
      command: "bash scripts/.tests/test-inception-doc-consistency.sh",
    },
    duplicateOccurrences: [],
  },
  {
    operation: "result-tuple",
    source: "ci-job",
    authoritativeOwner: {
      jobId: "result-tuple-guard",
      step: "Run result-tuple guard",
      command: "bash scripts/.tests/test-deliver-ticket-result-tuples.sh",
    },
    duplicateOccurrences: [],
  },
  {
    operation: "result-tuple-modes",
    source: "ci-job",
    authoritativeOwner: {
      jobId: "result-tuple-guard",
      step: "Run result-tuple negative-mode self-tests",
      command: "bash scripts/.tests/test-deliver-ticket-result-tuples-modes.sh",
    },
    duplicateOccurrences: [],
  },
  {
    operation: "mutation-sandbox",
    source: "ci-job",
    authoritativeOwner: {
      jobId: "mutation-sandbox",
      step: "Run delivery mutation sandbox",
      command: "bash scripts/.tests/test-delivery-mutation-sandbox.sh",
    },
    duplicateOccurrences: [],
  },
  {
    operation: "bash-suites",
    source: "ci-job",
    authoritativeOwner: {
      jobId: "bash-tests",
      step: "Run all bash test suites",
      command: "bash scripts/run-bash-suites.sh",
    },
    duplicateOccurrences: [],
  },
  {
    operation: "shellcheck",
    source: "ci-job",
    authoritativeOwner: {
      jobId: "shellcheck",
      step: "Run shellcheck on scripts and tools",
      command: "ludeeus/action-shellcheck@master",
    },
    duplicateOccurrences: [],
  },
  {
    operation: "build",
    source: "ci-job",
    authoritativeOwner: { jobId: "ts-build", step: "pnpm build", command: "pnpm build" },
    duplicateOccurrences: [
      retained("doc-distribution-guard", "Build workspace packages", "pnpm build"),
      retained("bash-tests", "Build workspace packages", "pnpm build"),
      retained("ts-test", "Build workspace packages for the store conformance suite", "pnpm build"),
      retained("ts-boundaries", "pnpm build", "pnpm build"),
      retained("ts-exports", "pnpm build", "pnpm build"),
      retained("ts-wall-clock-budgets", "pnpm build", "pnpm build"),
    ],
  },
  {
    operation: "exports-discipline",
    source: "ci-job",
    authoritativeOwner: {
      jobId: "ts-exports",
      step: "bun run scripts/checks/exports-discipline.ts",
      command: "bun run scripts/checks/exports-discipline.ts",
    },
    duplicateOccurrences: [],
  },
  {
    operation: "structure-tests",
    source: "ci-job",
    authoritativeOwner: {
      jobId: "ts-exports",
      step: "bun test tests/structure",
      command: "bun test tests/structure",
    },
    duplicateOccurrences: [],
  },
  {
    operation: "publint",
    source: "ci-job",
    authoritativeOwner: {
      jobId: "ts-exports",
      step: "publint (five publishables)",
      command: "pnpm exec publint",
    },
    duplicateOccurrences: [],
  },
  {
    operation: "attw",
    source: "ci-job",
    authoritativeOwner: {
      jobId: "ts-exports",
      step: "attw (recorded esm-only allowance profile)",
      command: "pnpm exec attw --pack . --profile esm-only",
    },
    duplicateOccurrences: [],
  },
  {
    operation: "pin-equality",
    source: "ci-job",
    authoritativeOwner: {
      jobId: "ts-pins",
      step: "bun run scripts/checks/pin-equality.ts",
      command: "bun run scripts/checks/pin-equality.ts",
    },
    duplicateOccurrences: [],
  },
  {
    operation: "publish-guard",
    source: "ci-job",
    authoritativeOwner: {
      jobId: "ts-publish-guard",
      step: "bun test tests/checks/publish-guard.test.ts",
      command: "bun test tests/checks/publish-guard.test.ts",
    },
    duplicateOccurrences: [],
  },
  {
    operation: "license-audit",
    source: "ci-job",
    authoritativeOwner: {
      jobId: "ts-license-audit",
      step: "bun run scripts/checks/license-audit.ts",
      command: "bun run scripts/checks/license-audit.ts",
    },
    duplicateOccurrences: [],
  },
  {
    operation: "vulnerability-gate",
    source: "ci-job",
    authoritativeOwner: {
      jobId: "ts-vuln",
      step: "bun run scripts/checks/vulnerability-gate.ts",
      command: "bun run scripts/checks/vulnerability-gate.ts",
    },
    duplicateOccurrences: [],
  },
  {
    operation: "commitlint-authority",
    source: "ci-job",
    authoritativeOwner: {
      jobId: "ts-commitlint",
      step: "Assert one root commitlint config",
      command: "bun run scripts/checks/commitlint-authority.ts",
    },
    duplicateOccurrences: [],
  },
  {
    operation: "commitlint",
    source: "ci-job",
    authoritativeOwner: {
      jobId: "ts-commitlint",
      step: "commitlint against the PR base",
      command: "pnpm exec commitlint",
    },
    duplicateOccurrences: [
      retained(
        "ts-commitlint",
        "commitlint against the delivery-branch base",
        "pnpm exec commitlint",
      ),
      retained(
        "ts-commitlint",
        "commitlint against the merge-base range (push)",
        "pnpm exec commitlint",
      ),
    ],
  },
  {
    operation: "retired-consumer-inventory",
    source: "ci-job",
    authoritativeOwner: {
      jobId: "ts-retired-checks",
      step: "Run retired-surface checks",
      command: "bun run scripts/checks/retired-consumer-inventory.ts",
    },
    duplicateOccurrences: [],
  },
  {
    operation: "wall-clock-suites",
    source: "ci-job",
    authoritativeOwner: {
      jobId: "ts-wall-clock-budgets",
      step: "Run wall-clock latency suites",
      command:
        "bun test tests/behaviour/daemon-foreground-stop-latency.test.ts tests/behaviour/projects-performance.test.ts",
    },
    duplicateOccurrences: [],
  },
  {
    operation: "pnpm-install",
    source: "ci-job",
    authoritativeOwner: {
      jobId: "ts-fresh-clone",
      step: "Install from the committed pins only",
      command: "pnpm install --frozen-lockfile",
    },
    duplicateOccurrences: [
      retained(
        "doc-distribution-guard",
        "Install workspace dependencies",
        "pnpm install --frozen-lockfile",
      ),
      retained("bash-tests", "Install workspace dependencies", "pnpm install --frozen-lockfile"),
      retained("ts-invariants", "Install dependencies", "pnpm install --frozen-lockfile"),
      retained("ts-typecheck", "pnpm install --frozen-lockfile", "pnpm install --frozen-lockfile"),
      retained("ts-lint", "pnpm install --frozen-lockfile", "pnpm install --frozen-lockfile"),
      retained("ts-format", "pnpm install --frozen-lockfile", "pnpm install --frozen-lockfile"),
      retained("ts-test", "pnpm install --frozen-lockfile", "pnpm install --frozen-lockfile"),
      retained("ts-boundaries", "pnpm install --frozen-lockfile", "pnpm install --frozen-lockfile"),
      retained("ts-build", "pnpm install --frozen-lockfile", "pnpm install --frozen-lockfile"),
      retained("ts-exports", "pnpm install --frozen-lockfile", "pnpm install --frozen-lockfile"),
      retained("ts-pins", "pnpm install --frozen-lockfile", "pnpm install --frozen-lockfile"),
      retained(
        "ts-publish-guard",
        "pnpm install --frozen-lockfile",
        "pnpm install --frozen-lockfile",
      ),
      retained(
        "ts-license-audit",
        "pnpm install --frozen-lockfile",
        "pnpm install --frozen-lockfile",
      ),
      retained("ts-vuln", "pnpm install --frozen-lockfile", "pnpm install --frozen-lockfile"),
      retained("ts-aggregate", "pnpm install --frozen-lockfile", "pnpm install --frozen-lockfile"),
      retained("ts-commitlint", "pnpm install --frozen-lockfile", "pnpm install --frozen-lockfile"),
      retained("ts-forbidden-literals", "Install dependencies", "pnpm install --frozen-lockfile"),
      retained("ts-namespace-tree", "Install dependencies", "pnpm install --frozen-lockfile"),
      retained("ts-retired-checks", "Install dependencies", "pnpm install --frozen-lockfile"),
      retained(
        "ts-wall-clock-budgets",
        "pnpm install --frozen-lockfile",
        "pnpm install --frozen-lockfile",
      ),
    ],
  },
  {
    operation: "git-fetch-main-tools",
    source: "ci-job",
    authoritativeOwner: {
      jobId: "ts-invariants",
      step: "Fetch base branch for the topology diff",
      command: "git fetch --no-tags origin main-tools",
    },
    duplicateOccurrences: [
      retained(
        "ts-test",
        "Fetch base branch for the topology check",
        "git fetch --no-tags origin main-tools",
      ),
      retained(
        "ts-aggregate",
        "Fetch base branch for the topology check",
        "git fetch --no-tags origin main-tools",
      ),
      retained(
        "ts-commitlint",
        "commitlint against the delivery-branch base",
        "git fetch --no-tags origin main-tools",
      ),
      retained(
        "ts-commitlint",
        "commitlint against the merge-base range (push)",
        "git fetch --no-tags origin main-tools",
      ),
    ],
  },
  {
    operation: "git-fetch-corpus-baseline",
    source: "ci-job",
    authoritativeOwner: {
      jobId: "ts-forbidden-literals",
      step: "Fetch the recorded corpus baseline",
      command: "git fetch --no-tags origin 32784affbb8a1b82a57b6c4578a331b8bd99b4c4",
    },
    duplicateOccurrences: [
      retained(
        "ts-namespace-tree",
        "Fetch the recorded corpus baseline",
        "git fetch --no-tags origin 32784affbb8a1b82a57b6c4578a331b8bd99b4c4",
      ),
    ],
  },
  {
    operation: "fresh-clone-checkout",
    source: "ci-job",
    authoritativeOwner: {
      jobId: "ts-fresh-clone",
      step: "Clone into an empty directory",
      command:
        'rm -rf "$RUNNER_TEMP/fresh-clone"\ngit clone --local "$GITHUB_WORKSPACE" "$RUNNER_TEMP/fresh-clone"\ngit -C "$RUNNER_TEMP/fresh-clone" checkout --detach "$GITHUB_SHA"',
    },
    duplicateOccurrences: [],
  },
  {
    operation: "plugin-chmod",
    source: "ci-job",
    authoritativeOwner: {
      jobId: "verify-claude-build",
      step: "Make build script executable",
      command: "chmod +x scripts/build-claude-plugin.sh",
    },
    duplicateOccurrences: [],
  },
  {
    operation: "install-jq",
    source: "ci-job",
    authoritativeOwner: {
      jobId: "bash-tests",
      step: "Install jq",
      command: "sudo apt-get update && sudo apt-get install -y jq",
    },
    duplicateOccurrences: [],
  },
  {
    operation: "node-version-record",
    source: "ci-job",
    authoritativeOwner: {
      jobId: "ts-test",
      step: "Record the Node version used by the MCP smoke",
      command: "node --version",
    },
    duplicateOccurrences: [],
  },
  ...[
    "pnpm-foundation",
    "ignore-rules",
    "manifest-privacy",
    "script-surface",
    "tsconfig-strictness",
    "changesets-group",
    "testkit-exclusion",
    "ci-topology",
    "ci-bindingness",
    "ci-supply-chain",
    "error-table-sync",
    "exit-code-literals",
    "boundary-ci-parity",
    "privacy-literals",
    "retro-render-purity",
    "retro-key-containment",
  ].map(
    (name): CoverageEntry => ({
      operation: name,
      source: "ci-job",
      authoritativeOwner: {
        jobId: "ts-invariants",
        step: STATIC_INVARIANTS_STEP,
        command: `bun run scripts/checks/${name}.ts`,
      },
      duplicateOccurrences: [],
    }),
  ),
];

/** Every declared operation that must have exactly one matrix entry. */
export const REQUIRED_OPERATIONS: readonly string[] = [
  ...LOCAL_CHECK_STEPS.map((step) => step.operation),
  "workspace-entrypoints",
  "secret-read-boundary",
  "ambient-globals",
  "dependency-boundaries",
  "store-conformance",
  "fresh-clone-install",
  "plugin-build",
  "plugin-diff-check",
  "doc-distribution",
  "doc-distribution-modes",
  "inception-doc-set",
  "result-tuple",
  "result-tuple-modes",
  "mutation-sandbox",
  "bash-suites",
  "shellcheck",
  "build",
  "exports-discipline",
  "structure-tests",
  "publint",
  "attw",
  "pin-equality",
  "publish-guard",
  "license-audit",
  "vulnerability-gate",
  "commitlint-authority",
  "commitlint",
  "retired-consumer-inventory",
  "wall-clock-suites",
  "pnpm-install",
  "git-fetch-main-tools",
  "git-fetch-corpus-baseline",
  "fresh-clone-checkout",
  "plugin-chmod",
  "install-jq",
  "node-version-record",
  "pnpm-foundation",
  "ignore-rules",
  "manifest-privacy",
  "script-surface",
  "tsconfig-strictness",
  "changesets-group",
  "testkit-exclusion",
  "ci-topology",
  "ci-bindingness",
  "ci-supply-chain",
  "error-table-sync",
  "exit-code-literals",
  "boundary-ci-parity",
  "privacy-literals",
  "retro-render-purity",
  "retro-key-containment",
];

/**
 * GH-665 branch-(a) additions-only replacement set: only these exact
 * duplicate lines may be removed once real-run parity is demonstrated.
 */
export const BRANCH_A_REPLACEMENTS: readonly BranchAReplacement[] = [
  {
    jobId: "ts-aggregate",
    removedOperationOrLine: "pnpm check",
    survivingAuthoritativeOwner:
      "ts-lint, ts-format, ts-typecheck, ts-test, ts-boundaries, ts-invariants, ts-forbidden-literals, ts-namespace-tree, ts-retired-checks, ts-aggregate",
  },
  {
    jobId: "ts-invariants",
    removedOperationOrLine: "bun run scripts/checks/workspace-entrypoints.ts",
    survivingAuthoritativeOwner: "ts-boundaries",
  },
  {
    jobId: "ts-invariants",
    removedOperationOrLine: "bun run scripts/checks/secret-read-boundary.ts",
    survivingAuthoritativeOwner: "ts-boundaries",
  },
  {
    jobId: "ts-test",
    removedOperationOrLine: "bun test --timeout 30000 tests/behaviour/store-conformance.test.ts",
    survivingAuthoritativeOwner: "ts-test",
  },
];

const ALLOWED_BRANCH_A_REPLACEMENTS: readonly { readonly jobId: string; readonly line: string }[] =
  [
    { jobId: "ts-aggregate", line: "pnpm check" },
    { jobId: "ts-invariants", line: "bun run scripts/checks/workspace-entrypoints.ts" },
    { jobId: "ts-invariants", line: "bun run scripts/checks/secret-read-boundary.ts" },
    {
      jobId: "ts-test",
      line: "bun test --timeout 30000 tests/behaviour/store-conformance.test.ts",
    },
  ];

export type CoveragePosture = "baseline" | "shadow" | "branch-a" | "branch-b";
export type CoverageValidationOptions = {
  readonly root?: string;
  readonly coverage?: readonly CoverageEntry[];
  readonly replacements?: readonly BranchAReplacement[];
  readonly workflowText?: string;
  readonly scripts?: Readonly<Record<string, string>>;
  readonly posture?: CoveragePosture;
};

type ParsedCoverageWorkflow = {
  readonly jobs?: Record<string, unknown>;
};

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const normalizeRun = (value: string): string =>
  value
    .split("\n")
    .map((line) => line.trim())
    .join("\n")
    .trim();

const stepLabel = (step: WorkflowStep): string => {
  if (typeof step.name === "string" && step.name.length > 0) return step.name;
  return (step.run ?? "").trim().split("\n")[0]?.trim() ?? "";
};

const runContainsCommand = (step: WorkflowStep, command: string): boolean => {
  if (step.run === undefined) return step.uses === command;
  const normalized = normalizeRun(step.run);
  if (command.includes("\n")) return normalized.includes(normalizeRun(command));
  const pattern = new RegExp(`(^|[\\s;&|(])${escapeRegExp(command)}(?![A-Za-z0-9_:-])`, "m");
  return pattern.test(normalized);
};

const resolvePnpmScript = (
  token: string,
  scripts: Readonly<Record<string, string>>,
): string | undefined => {
  const match = /^pnpm (?:run )?([A-Za-z0-9:_-]+)$/.exec(token);
  if (match === null) return undefined;
  return scripts[match[1] as string];
};

const commandEquivalent = (
  left: string,
  right: string,
  scripts: Readonly<Record<string, string>>,
): boolean => {
  if (left === right) return true;
  const resolvedLeft = resolvePnpmScript(left, scripts);
  const resolvedRight = resolvePnpmScript(right, scripts);
  if (resolvedLeft !== undefined && (resolvedLeft === right || resolvedLeft === resolvedRight)) {
    return true;
  }
  return resolvedRight !== undefined && resolvedRight === left;
};

const stepExpansionTokens = (
  step: WorkflowStep,
  scripts: Readonly<Record<string, string>>,
): readonly string[] => {
  if (step.run === undefined) return [];
  const lines = normalizeRun(step.run)
    .split("\n")
    .map((line) => line.trim());
  if (lines.includes("pnpm check")) {
    const chain = scripts.check;
    return chain === undefined ? [] : chain.split("&&").map((part) => part.trim());
  }
  if (lines.includes("pnpm check:boundaries")) {
    const chain = scripts["check:boundaries"];
    return chain === undefined ? [] : chain.split("&&").map((part) => part.trim());
  }
  return [];
};

const stepExecutesCommand = (
  step: WorkflowStep,
  command: string,
  scripts: Readonly<Record<string, string>>,
): boolean => {
  if (step.uses === command) return true;
  if (runContainsCommand(step, command)) return true;
  return stepExpansionTokens(step, scripts).some((token) =>
    commandEquivalent(token, command, scripts),
  );
};

const workflowJobs = (workflowText: string): Record<string, unknown> =>
  (parse(workflowText) as ParsedCoverageWorkflow).jobs ?? {};

const jobOf = (jobs: Record<string, unknown>, jobId: string): WorkflowJob | undefined => {
  const candidate = jobs[jobId];
  if (typeof candidate !== "object" || candidate === null || Array.isArray(candidate)) {
    return undefined;
  }
  return candidate as WorkflowJob;
};

const findStep = (job: WorkflowJob, label: string): WorkflowStep | undefined =>
  (job.steps ?? []).find((step) => stepLabel(step) === label);

const hasBaselineAggregate = (jobs: Record<string, unknown>): boolean => {
  const aggregate = jobOf(jobs, "ts-aggregate");
  if (aggregate === undefined) return false;
  return (aggregate.steps ?? []).some((step) =>
    normalizeRun(step.run ?? "")
      .split("\n")
      .map((line) => line.trim())
      .includes("pnpm check"),
  );
};

const lineMatchesReplacement = (line: string, operation: string): boolean => {
  const trimmed = line.trim();
  const expected = operation.trim();
  return trimmed === expected || trimmed === `run: ${expected}` || trimmed === `- run: ${expected}`;
};

const replacementCovers = (
  replacement: BranchAReplacement,
  duplicate: DuplicateOccurrence,
  scripts: Readonly<Record<string, string>>,
): boolean => {
  if (replacement.jobId !== duplicate.jobId) return false;
  const removed = replacement.removedOperationOrLine;
  if (removed === duplicate.command) return true;
  if (removed === "pnpm check") {
    return (scripts.check ?? "")
      .split("&&")
      .map((part) => part.trim())
      .some((token) => commandEquivalent(token, duplicate.command, scripts));
  }
  return false;
};

const coverageEntryFailures = (
  entry: CoverageEntry,
  jobs: Record<string, unknown>,
  scripts: Readonly<Record<string, string>>,
  replacements: readonly BranchAReplacement[],
  branchADelivered: boolean,
): string[] => {
  const failures: string[] = [];
  const operation = entry.operation;
  const owner = entry.authoritativeOwner;
  const ownerJob = jobOf(jobs, owner.jobId);
  if (ownerJob === undefined) {
    failures.push(
      `coverage: operation ${operation} authoritative owner job ${owner.jobId} is missing`,
    );
  } else {
    const ownerStep = findStep(ownerJob, owner.step);
    if (ownerStep === undefined) {
      failures.push(
        `coverage: operation ${operation} authoritative owner step ${owner.step} is missing in ${owner.jobId}`,
      );
    } else if (!stepExecutesCommand(ownerStep, owner.command, scripts)) {
      failures.push(
        `coverage: operation ${operation} authoritative owner ${owner.jobId}/${owner.step} does not run ${owner.command}`,
      );
    }
  }

  const duplicateKeys = new Set<string>();
  for (const duplicate of entry.duplicateOccurrences) {
    const key = `${duplicate.jobId}|${duplicate.step}`;
    if (duplicateKeys.has(key)) {
      failures.push(
        `coverage: operation ${operation} declares duplicate mapping ${duplicate.jobId}/${duplicate.step} more than once`,
      );
    }
    duplicateKeys.add(key);
    if (
      duplicate.disposition !== "retained-baseline-duplicate" &&
      duplicate.disposition !== "removed-in-branch-a"
    ) {
      failures.push(
        `coverage: operation ${operation} has an unknown duplicate disposition at ${duplicate.jobId}/${duplicate.step}`,
      );
      continue;
    }
    if (!branchADelivered && duplicate.disposition === "removed-in-branch-a") {
      failures.push(
        `coverage: operation ${operation} must declare baseline/shadow duplicate ${duplicate.jobId}/${duplicate.step} as retained-baseline-duplicate`,
      );
      continue;
    }
    if (duplicate.disposition === "removed-in-branch-a") {
      const covered = replacements.some((replacement) =>
        replacementCovers(replacement, duplicate, scripts),
      );
      if (!covered) {
        failures.push(
          `coverage: operation ${operation} removal ${duplicate.jobId}/${duplicate.step} is not declared in BRANCH_A_REPLACEMENTS`,
        );
      }
    }
    const duplicateJob = jobOf(jobs, duplicate.jobId);
    const duplicateStep =
      duplicateJob === undefined ? undefined : findStep(duplicateJob, duplicate.step);
    const live =
      duplicateStep !== undefined && stepExecutesCommand(duplicateStep, duplicate.command, scripts);
    if (duplicate.disposition === "retained-baseline-duplicate" && !live) {
      failures.push(
        `coverage: operation ${operation} retained duplicate ${duplicate.jobId}/${duplicate.step} does not execute ${duplicate.command}`,
      );
    }
    if (duplicate.disposition === "removed-in-branch-a" && live) {
      failures.push(
        `coverage: operation ${operation} removed duplicate ${duplicate.jobId}/${duplicate.step} still executes ${duplicate.command}`,
      );
    }
  }

  const commands = new Set<string>();
  commands.add(owner.command);
  for (const duplicate of entry.duplicateOccurrences) commands.add(duplicate.command);
  const declaredKeys = new Set<string>();
  declaredKeys.add(`${owner.jobId}|${owner.step}`);
  for (const duplicate of entry.duplicateOccurrences) {
    declaredKeys.add(`${duplicate.jobId}|${duplicate.step}`);
  }
  for (const [jobId, rawJob] of Object.entries(jobs)) {
    const job = jobOf(jobs, jobId);
    if (job === undefined) continue;
    for (const step of job.steps ?? []) {
      const label = stepLabel(step);
      const matches = [...commands].some((command) => stepExecutesCommand(step, command, scripts));
      if (!matches) continue;
      const key = `${jobId}|${label}`;
      if (!declaredKeys.has(key)) {
        failures.push(
          `coverage: operation ${operation} has undeclared occurrence at ${jobId}/${label}`,
        );
      }
    }
  }
  return failures;
};

/**
 * Validate the committed coverage matrix and replacement declaration against
 * the live workflow and package.json scripts. Pure seam so planted fixtures can
 * inject a mutated matrix, workflow or package scripts.
 */
export const coverageViolations = (options: CoverageValidationOptions = {}): string[] => {
  const root = options.root ?? process.cwd();
  const coverage = options.coverage ?? CI_OPERATION_COVERAGE;
  const replacements = options.replacements ?? BRANCH_A_REPLACEMENTS;
  const scripts =
    options.scripts ??
    (
      JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
        scripts?: Record<string, string>;
      }
    ).scripts ??
    {};
  const workflowText =
    options.workflowText ?? readFileSync(join(root, ".github/workflows/ci.yml"), "utf8");
  const jobs = workflowJobs(workflowText);
  const failures: string[] = [];

  const localChain = (scripts.check ?? "")
    .split("&&")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  const expectedTokens = LOCAL_CHECK_STEPS.map((step) => step.token);
  if (localChain.length !== expectedTokens.length) {
    failures.push(
      `coverage: local pnpm check chain must have ${expectedTokens.length} steps, found ${localChain.length}`,
    );
  }
  for (const [index, step] of LOCAL_CHECK_STEPS.entries()) {
    if (!localChain.includes(step.token)) {
      failures.push(`coverage: local check step ${step.operation} is missing (${step.token})`);
    } else if (localChain[index] !== step.token) {
      failures.push(
        `coverage: local check step ${step.operation} is out of order at position ${index + 1}`,
      );
    }
  }

  const seen = new Set<string>();
  for (const entry of coverage) {
    if (seen.has(entry.operation)) {
      failures.push(
        `coverage: operation ${entry.operation} has duplicate mapping (more than one matrix entry)`,
      );
    }
    seen.add(entry.operation);
  }
  for (const required of REQUIRED_OPERATIONS) {
    if (!seen.has(required)) {
      failures.push(`coverage: operation ${required} is unmapped (missing matrix entry)`);
    }
  }
  for (const entry of coverage) {
    if (!REQUIRED_OPERATIONS.includes(entry.operation)) {
      failures.push(`coverage: operation ${entry.operation} is not a declared baseline operation`);
    }
    if (entry.source !== "local-check" && entry.source !== "ci-job") {
      failures.push(`coverage: operation ${entry.operation} has an unknown source`);
    }
  }
  for (const step of LOCAL_CHECK_STEPS) {
    const entry = coverage.find((candidate) => candidate.operation === step.operation);
    if (entry === undefined) {
      failures.push(`coverage: local check step ${step.operation} has no matrix entry`);
    } else if (entry.source !== "local-check") {
      failures.push(`coverage: operation ${step.operation} must declare source local-check`);
    }
  }

  const detectedBranchA = !hasBaselineAggregate(jobs);
  const branchADelivered =
    options.posture === "branch-a" || (options.posture === undefined && detectedBranchA);
  if (
    options.posture === "baseline" ||
    options.posture === "shadow" ||
    options.posture === "branch-b"
  ) {
    if (detectedBranchA) {
      failures.push(
        "coverage: baseline/shadow/branch-b posture requires ts-aggregate to keep the pnpm check line",
      );
    }
  }

  for (const entry of coverage) {
    failures.push(...coverageEntryFailures(entry, jobs, scripts, replacements, branchADelivered));
  }

  // Enumerate every live workflow run step so a step that no matrix entry owns
  // or declares as a retained duplicate fails closed as an unmapped operation.
  const claimedSteps = new Set<string>();
  for (const entry of coverage) {
    claimedSteps.add(`${entry.authoritativeOwner.jobId}|${entry.authoritativeOwner.step}`);
    for (const duplicate of entry.duplicateOccurrences) {
      claimedSteps.add(`${duplicate.jobId}|${duplicate.step}`);
    }
  }
  for (const [jobId, rawJob] of Object.entries(jobs)) {
    const job = jobOf(jobs, jobId);
    if (job === undefined) continue;
    for (const step of job.steps ?? []) {
      if (step.run === undefined) continue;
      const label = stepLabel(step);
      if (claimedSteps.has(`${jobId}|${label}`)) continue;
      const firstLine = normalizeRun(step.run).split("\n")[0] ?? "";
      failures.push(
        `coverage: live operation at ${jobId}/${label} (${firstLine}) is unmapped (no matrix entry owns or declares it)`,
      );
    }
  }

  const replacementKeys = new Set<string>();
  const baseLines = workflowText.split("\n");
  for (const allowed of ALLOWED_BRANCH_A_REPLACEMENTS) {
    const declared = replacements.some(
      (replacement) =>
        replacement.jobId === allowed.jobId && replacement.removedOperationOrLine === allowed.line,
    );
    if (!declared) {
      failures.push(
        `coverage: BRANCH_A_REPLACEMENTS omits the declared replacement ${allowed.jobId}:${allowed.line}`,
      );
    }
  }
  for (const replacement of replacements) {
    const allowed = ALLOWED_BRANCH_A_REPLACEMENTS.some(
      (candidate) =>
        candidate.jobId === replacement.jobId &&
        candidate.line === replacement.removedOperationOrLine,
    );
    if (!allowed) {
      failures.push(
        `coverage: replacement ${replacement.jobId}:${replacement.removedOperationOrLine} is not in the declared branch-a replacement set`,
      );
    }
    const key = `${replacement.jobId}|${replacement.removedOperationOrLine}`;
    if (replacementKeys.has(key)) {
      failures.push(
        `coverage: replacement for ${replacement.jobId} ${replacement.removedOperationOrLine} is declared more than once`,
      );
    }
    replacementKeys.add(key);
    const job = jobOf(jobs, replacement.jobId);
    if (job === undefined) {
      failures.push(
        `coverage: replacement job ${replacement.jobId} is missing for removed line ${replacement.removedOperationOrLine}`,
      );
      continue;
    }
    if (replacement.removedOperationOrLine.trim().length === 0) {
      failures.push(`coverage: replacement in ${replacement.jobId} has an empty removed line`);
    }
    const ownerTokens = replacement.survivingAuthoritativeOwner.match(/ts-[a-z0-9-]+/g) ?? [];
    if (ownerTokens.length === 0) {
      failures.push(
        `coverage: replacement in ${replacement.jobId} names no surviving authoritative owner`,
      );
    }
    for (const ownerToken of ownerTokens) {
      if (!(ownerToken in jobs)) {
        failures.push(
          `coverage: replacement in ${replacement.jobId} names absent surviving owner ${ownerToken}`,
        );
      }
    }
    const range = jobBlockRange(baseLines, replacement.jobId);
    const linePresent =
      range !== undefined &&
      baseLines
        .slice(range.start, range.end)
        .some((line) => lineMatchesReplacement(line, replacement.removedOperationOrLine));
    if (!branchADelivered && !linePresent) {
      failures.push(
        `coverage: replacement line ${replacement.removedOperationOrLine} is absent from ${replacement.jobId} in baseline/shadow posture`,
      );
    }
    if (branchADelivered && linePresent) {
      failures.push(
        `coverage: replacement line ${replacement.removedOperationOrLine} still present in ${replacement.jobId}`,
      );
    }
  }
  return failures;
};

export type RemovedLinePolicy = {
  /**
   * Test-only seam for the DEC-7 non-vacuity fixtures. Production callers use
   * the default (allowance enabled); the pure function stays the only place
   * that knows the classification rule.
   */
  readonly allowBashTestsExecutionBlockRemovals?: boolean;
  /**
   * GH-665: admit only the exact lines named in BRANCH_A_REPLACEMENTS inside
   * their declared job block. Any other removal still fails.
   */
  readonly allowBranchAReplacements?: boolean;
  readonly replacements?: readonly BranchAReplacement[];
};

type RemovedLine = {
  readonly line: number;
  readonly text: string;
};

const parseRemovedLines = (diffText: string): RemovedLine[] => {
  const removed: RemovedLine[] = [];
  let oldLine = 0;
  for (const line of diffText.split("\n")) {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+\d+(?:,\d+)? @@/.exec(line);
    if (hunk) {
      oldLine = Number(hunk[1]);
      continue;
    }
    if (line.startsWith("---") || line.startsWith("+++")) continue;
    if (line.startsWith("-")) {
      removed.push({ line: oldLine, text: line.slice(1) });
      oldLine += 1;
    } else if (line.startsWith("+")) {
      // Added lines do not consume a base line.
    } else if (line.startsWith(" ")) {
      oldLine += 1;
    }
  }
  return removed;
};

const jobBlockRange = (
  lines: readonly string[],
  jobId: string,
): { readonly start: number; readonly end: number } | undefined => {
  const start = lines.findIndex((line) => line === `  ${jobId}:`);
  if (start < 0) return undefined;
  let end = lines.length;
  for (let index = start + 1; index < lines.length; index += 1) {
    if (/^ {2}[a-z0-9-]+:\s*$/.test(lines[index] as string)) {
      end = index;
      break;
    }
  }
  return { start, end };
};

const runBlockLineNumbers = (
  lines: readonly string[],
  range: { readonly start: number; readonly end: number },
): Set<number> => {
  const allowed = new Set<number>();
  for (let index = range.start; index < range.end; index += 1) {
    const match = /^(\s*)run:\s*(.*)$/.exec(lines[index] as string);
    if (!match) continue;
    const indent = (match[1] ?? "").length;
    allowed.add(index + 1);
    const inline = (match[2] ?? "").trim();
    if (inline.length > 0 && inline !== "|" && inline !== ">") continue;
    for (let body = index + 1; body < range.end; body += 1) {
      const line = lines[body] as string;
      if (line.trim().length === 0) {
        allowed.add(body + 1);
        continue;
      }
      const bodyIndent = line.length - line.trimStart().length;
      if (bodyIndent <= indent) break;
      allowed.add(body + 1);
    }
  }
  return allowed;
};

/**
 * DEC-7: a removed ci.yml line is ignored only when it belongs to the
 * bash-tests job's execution block (a `run:` step body) or that job's comment
 * lines. Everything else stays fatal, so the allowance cannot generalize.
 */
export const removedLineViolations = (
  baseText: string,
  diffText: string,
  policy: RemovedLinePolicy = {},
): string[] => {
  const allow = policy.allowBashTestsExecutionBlockRemovals ?? true;
  const allowed = new Set<number>();
  if (allow) {
    const baseLines = baseText.split("\n");
    const range = jobBlockRange(baseLines, "bash-tests");
    if (range !== undefined) {
      for (let index = range.start; index < range.end; index += 1) {
        if ((baseLines[index] as string).trimStart().startsWith("#")) allowed.add(index + 1);
      }
      for (const line of runBlockLineNumbers(baseLines, range)) allowed.add(line);
    }
  }
  const allowReplacements = policy.allowBranchAReplacements ?? false;
  if (allowReplacements) {
    const baseLines = baseText.split("\n");
    for (const replacement of policy.replacements ?? BRANCH_A_REPLACEMENTS) {
      const range = jobBlockRange(baseLines, replacement.jobId);
      if (range === undefined) continue;
      for (let index = range.start; index < range.end; index += 1) {
        if (
          lineMatchesReplacement(baseLines[index] as string, replacement.removedOperationOrLine)
        ) {
          allowed.add(index + 1);
        }
      }
    }
  }

  const violations: string[] = [];
  for (const removed of parseRemovedLines(diffText)) {
    if (allowed.has(removed.line)) continue;
    violations.push(`ci.yml removes a base line (additions only): -${removed.text}`);
  }
  return violations;
};

export type WorkflowWiring = {
  readonly files: readonly string[];
  readonly text: string;
  readonly failures: readonly string[];
};

/**
 * The wiring set spans every workflow file, not only ci.yml: a check may be
 * invoked by a dedicated workflow (for example the issue-event milestone
 * check) instead of the aggregate chain. Names are read in sorted order so the
 * concatenated text is deterministic; an unreadable directory or file fails
 * closed rather than silently dropping the coverage.
 */
export const collectWorkflowWiring = (root: string): WorkflowWiring => {
  const directory = join(root, ".github/workflows");
  const failures: string[] = [];
  let entries: string[];
  try {
    entries = readdirSync(directory)
      .filter((entry) => entry.endsWith(".yml"))
      .sort();
  } catch {
    return {
      files: [],
      text: "",
      failures: [".github/workflows is unreadable; cannot verify scripts/checks wiring"],
    };
  }

  const files: string[] = [];
  const texts: string[] = [];
  for (const entry of entries) {
    try {
      texts.push(readFileSync(join(directory, entry), "utf8"));
      files.push(entry);
    } catch {
      failures.push(
        `.github/workflows/${entry} is unreadable; cannot verify scripts/checks wiring`,
      );
    }
  }
  return { files, text: texts.join("\n"), failures };
};

const includesDeliveryBranch = (patterns: string[]): boolean =>
  patterns.some(
    (pattern) =>
      pattern === "feat/**" ||
      pattern === "feat/*" ||
      pattern === "feat/GH-170/**" ||
      pattern === "**",
  );

/**
 * Read the committed branch decision from the change-folder fan-in evidence
 * record; the branch-(a) replacement allowance is enabled only when the
 * evidence declares branch (a). Missing or unreadable evidence fails closed.
 */
const evidenceDeclaresBranchA = (root: string): boolean => {
  let evidencePath: string | undefined;
  const visit = (directory: string): void => {
    if (evidencePath !== undefined) return;
    let entries: Dirent[];
    try {
      entries = readdirSync(directory, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (evidencePath !== undefined) return;
      const full = join(directory, entry.name);
      if (entry.isDirectory()) visit(full);
      else if (entry.isFile() && entry.name === "ci-fan-in-evidence.md") evidencePath = full;
    }
  };
  visit(join(root, "doc", "changes"));
  if (evidencePath === undefined) return false;
  try {
    const match = /branch decision:\s*\(([ab])\)/i.exec(readFileSync(evidencePath, "utf8"));
    return match?.[1]?.toLowerCase() === "a";
  } catch {
    return false;
  }
};

export const validate = (root: string): string[] => {
  const failures: string[] = [];
  const path = join(root, ".github/workflows/ci.yml");
  const text = readFileSync(path, "utf8");
  const workflow = parse(text) as Workflow;
  const jobs = workflow.jobs ?? {};

  for (const job of BASH_JOBS) {
    if (!(job in jobs)) failures.push(`ci.yml: existing bash job ${job} is missing`);
  }
  for (const job of TS_JOBS) {
    if (!(job in jobs)) failures.push(`ci.yml: required TypeScript job ${job} is missing`);
  }

  failures.push(...scanJobFailures(root, workflow));
  failures.push(...treeJobFailures(root, workflow));
  failures.push(...concurrencyFailures(workflow.concurrency));
  failures.push(...coverageViolations({ root }));
  failures.push(...fanInJobFailures(workflow));

  const branches = workflow.on?.pull_request?.branches ?? [];
  if (!branches.includes("main-tools")) {
    failures.push("ci.yml: pull_request must target main-tools");
  }
  const pushBranches = workflow.on?.push?.branches ?? [];
  if (!includesDeliveryBranch(pushBranches)) {
    failures.push("ci.yml: push trigger must cover the delivery branch");
  }

  const base = spawnSync("git", ["rev-parse", "--verify", "origin/main-tools"], {
    cwd: root,
    encoding: "utf8",
  });
  if (base.status !== 0) {
    failures.push("origin/main-tools is unavailable; fetch the base branch before this check");
  } else {
    const baseFile = spawnSync("git", ["show", "origin/main-tools:.github/workflows/ci.yml"], {
      cwd: root,
      encoding: "utf8",
    });
    const diff = spawnSync(
      "git",
      ["diff", "--unified=0", "origin/main-tools...HEAD", "--", ".github/workflows/ci.yml"],
      { cwd: root, encoding: "utf8" },
    );
    if (baseFile.status !== 0) {
      failures.push(
        "origin/main-tools:.github/workflows/ci.yml is unavailable; fetch the base branch before this check",
      );
    } else {
      failures.push(
        ...removedLineViolations(baseFile.stdout ?? "", diff.stdout ?? "", {
          allowBranchAReplacements: evidenceDeclaresBranchA(root),
        }),
      );
    }
  }

  const checkDirectory = join(root, "scripts/checks");
  const workflows = collectWorkflowWiring(root);
  failures.push(...workflows.failures);
  const wiring = [text, readFileSync(join(root, "package.json"), "utf8"), workflows.text].join(
    "\n",
  );
  for (const entry of readdirSync(checkDirectory)) {
    if (!entry.endsWith(".ts")) continue;
    const name = entry.slice(0, -3);
    if (!wiring.includes(name)) {
      failures.push(
        `scripts/checks/${entry} is not invoked by the aggregate check or a named CI job`,
      );
    }
  }

  return failures;
};

if (import.meta.main) {
  const failures = validate(process.cwd());
  if (failures.length > 0) {
    for (const message of failures) console.error(`FAIL ci-topology: ${message}`);
    process.exit(1);
  }
  console.log(
    `OK ci-topology: ${BASH_JOBS.length} bash jobs intact, ${TS_JOBS.length} TS jobs present, triggers cover delivery`,
  );
}
