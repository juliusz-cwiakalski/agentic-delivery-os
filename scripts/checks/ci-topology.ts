/**
 * TC-SCAFFOLD-023 — CI topology: binding TypeScript jobs beside byte-unchanged
 * bash jobs, on PRs to main-tools and pushes to delivery branches.
 */
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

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

export const SCAN_JOB_ID = "ts-forbidden-literals";
export const SCAN_COMMAND = "bun run scripts/checks/forbidden-literals.ts";
export const TREE_JOB_ID = "ts-namespace-tree";
export const TREE_COMMAND = "bun run scripts/checks/namespace-tree.ts";

type WorkflowStep = {
  name?: string;
  uses?: string;
  run?: string;
  with?: Record<string, unknown>;
};

type WorkflowJob = {
  permissions?: Record<string, unknown>;
  steps?: WorkflowStep[];
  "continue-on-error"?: unknown;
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

export type RemovedLinePolicy = {
  /**
   * Test-only seam for the DEC-7 non-vacuity fixtures. Production callers use
   * the default (allowance enabled); the pure function stays the only place
   * that knows the classification rule.
   */
  readonly allowBashTestsExecutionBlockRemovals?: boolean;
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
      failures.push(...removedLineViolations(baseFile.stdout ?? "", diff.stdout ?? ""));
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
