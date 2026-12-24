/**
 * TC-ADOPT-001/002 (foundation slice) — PM, coder, committer, commit, and
 * run-plan use the phase family and the commit primitive, and the committer is a
 * thin executor with no direct staging or message composition.
 */
import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parse as parseYaml } from "yaml";
import {
  AFFECTED_TIMING_PATH_RELATIVE,
  batteryIgnorePatterns,
  type ChildRunner,
  DATA_FILE_RELATIVE,
  DEFAULT_TEST_PARALLEL_WORKERS,
  FAIL_OPEN_CONDITIONS,
  type GitReader,
  loadMap,
  PARALLEL_ISOLATED_SUITES,
  PATH_IGNORE_PATTERNS_FLAG,
  runAffected,
  TIMING_FLAGS,
  TIMING_PATH_RELATIVE,
  WALL_CLOCK_BUDGET_SUITES,
} from "../../scripts/gate/battery-durations";

const ROOT = process.cwd();
const IGNORE_ARGUMENTS = batteryIgnorePatterns().map(
  (pattern) => `${PATH_IGNORE_PATTERNS_FLAG}=${pattern}`,
);
const DAEMON_LATENCY_SUITE = "tests/behaviour/daemon-foreground-stop-latency.test.ts";
const PROJECTS_PERFORMANCE_SUITE = "tests/behaviour/projects-performance.test.ts";
const read = (relative: string): string => readFileSync(join(ROOT, relative), "utf8");

const pm = read(".opencode/agents/pm.md");
const coder = read(".opencode/agents/coder.md");
const committer = read(".opencode/agents/committer.md");
const commitCommand = read(".opencode/commands/commit.md");
const runPlan = read(".opencode/commands/run-plan.md");

describe("TC-ADOPT-001 PM and coder use the phase family and commit primitive", () => {
  test("PM reads and writes lifecycle state through the workflow family", () => {
    expect(pm).toContain("workflow status <workItemRef>");
    expect(pm).toContain("workflow next <workItemRef>");
    expect(pm).toContain("workflow reopen <workItemRef>");
    expect(pm).toContain("plan validate <workItemRef>");
    expect(pm).toContain("blockers publish");
    expect(pm).not.toContain("phase complete <workItemRef>");
    expect(pm).not.toContain("phase list <workItemRef>");
  });

  test("coder commits per plan phase and follows the tool-recorded transition at the boundary", () => {
    expect(coder).toContain("commit <workItemRef>");
    expect(coder).toContain("workflow next <workItemRef>");
    expect(coder).toContain("step done <workItemRef>");
    expect(coder).toContain("blockers publish");
    expect(coder.toLowerCase()).toContain("pm-notes");
    expect(coder).not.toContain("phase complete <workItemRef>");
  });

  test("run-plan commits through the primitive and records pm-notes evidence", () => {
    expect(runPlan).toContain("commit <workItemRef>");
    expect(runPlan).toContain("workflow next <workItemRef>");
    expect(runPlan).toContain("pm-notes");
    expect(runPlan).not.toContain("phase complete <workItemRef>");
  });

  test("the PM records the PR URL as a pm-notes note, not phase state", () => {
    expect(pm).toContain("pm-notes `notes:` entry");
    expect(pm).not.toContain("phases.pr_creation.url");
  });
});

describe("TC-ADOPT-002 the committer is a thin executor", () => {
  test("it invokes the commit primitive", () => {
    expect(committer).toContain("commit <workItemRef>");
    expect(committer).toContain("commit <workItemRef> --from-phase <id>");
    expect(committer).not.toContain("--phase <phase>");
    expect(committer).toContain("Never run `git add`, `git commit`");
  });

  test("it performs no direct staging, commit, amend, or message composition", () => {
    expect(committer).toContain(
      "Never stage, re-stage, amend, or compose a commit message by hand",
    );
    expect(committer).toContain("The primitive owns the message");
    expect(committer).toContain("The primitive owns staging precision");
  });

  test("the commit command points at the primitive rather than raw git", () => {
    expect(commitCommand).toContain("commit");
    expect(commitCommand.toLowerCase()).toContain("primitive");
    expect(commitCommand).not.toContain("git add");
    expect(commitCommand).not.toContain("git commit");
  });
});

describe("coordination role conformance", () => {
  const ceo = read(".opencode/agents/ceo.md");
  const reviewer = read(".opencode/agents/reviewer.md");
  const readiness = read(".opencode/agents/readiness-reviewer.md");
  const docSyncer = read(".opencode/agents/doc-syncer.md");
  const contractAuthor = read(".opencode/agents/contract-author.md");
  const acceptanceAuthor = read(".opencode/agents/acceptance-author.md");
  const prManager = read(".opencode/agents/pr-manager.md");
  const reviewFeedback = read(".opencode/agents/review-feedback-applier.md");

  test("the coordinator uses merge, closeout, status, and queue plan", () => {
    for (const token of [
      "status",
      "blockers answer",
      "verify change",
      "workflow status",
      "merge <ref>",
      "closeout --apply",
      "queue plan --next",
    ]) {
      expect(ceo).toContain(token);
    }
    expect(ceo).not.toContain("phase list");
  });

  test("read-only roles do not commit", () => {
    expect(reviewer).toContain("pure writer");
    expect(reviewer).toContain("zero commit operations");
    expect(reviewer).toContain("Read-only git inspection");
    expect(reviewer).toContain("blockers publish");
    expect(readiness).toContain("zero git operations");
    expect(reviewFeedback).toContain("No commit or push made by this agent");
  });

  test("writer roles delegate commits to the primitive", () => {
    for (const text of [docSyncer, contractAuthor, acceptanceAuthor]) {
      expect(text).toContain("`commit` primitive");
    }
  });

  test("the PR manager never merges and commits dirty work through the primitive", () => {
    expect(prManager).toContain("Never merge");
    expect(prManager).toContain("`commit` primitive");
    expect(prManager).toContain("push");
  });

  test("the pre-code reader reproduces the ticket and the reviewer mutates through the obligation family", () => {
    expect(readiness).toContain("light change");
    expect(readiness).toContain("reproduce");
    expect(readiness).toContain(
      "review rounds allowed <workItemRef> --reader pre-code-reader --round <n>",
    );
    expect(reviewer).toContain("obligation mutate <workItemRef> --id PROOF-<nn>");
    expect(reviewer).toContain("--role reviewer");
    expect(reviewer).toContain("source tree, the contract and the capsule stay unchanged");
  });

  test("the second reviewer seat is round-one security-only on a distinct model", () => {
    expect(reviewer).toContain("round 1 only for a change whose flags include `security`");
    expect(reviewer).toContain("resolved model value is equal");
    expect(pm).toContain("second reviewer seat");
    expect(pm).toContain("only in round 1");
    expect(pm).toContain("naming the seat rows");
  });
});

/** GH-519: the runner, the committer and the PM carry the hardened seat rules. */
const runner = read(".opencode/agents/runner.md");

/** The repository's negated-sentence exemption (prompt-inventory lifetimes). */
const NEGATION = /\b(?:never|not|do not|don't|must not|no)\b/iu;

/**
 * Split a definition into sentences: a line break ends one, as do `!`, `?` and
 * `.` when whitespace follows. A token such as `.pid` keeps its dot because no
 * whitespace follows it, so the split never hides an unnegated hit.
 */
const sentences = (text: string): readonly string[] =>
  text
    .split(/\n+|(?<=[.!?])\s+/u)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 0);

/** The sentences that carry a token without the negation the exemption requires. */
const unexemptedHits = (text: string, pattern: RegExp): readonly string[] =>
  sentences(text).filter((sentence) => pattern.test(sentence) && !NEGATION.test(sentence));

describe("GH-519 AC-03 the runner runs one foreground blocking call", () => {
  test("every removed-mode token sits in a sentence that negates it", () => {
    for (const [name, pattern] of [
      ["run_mode", /\brun_mode\b/u],
      ["background mode", /\bbackground\b/iu],
      [".pid artifact", /\.pid\b/u],
      ["log tail", /\btail\b/iu],
      ["kill follow-up", /\bkill\b/iu],
    ] as const) {
      expect(unexemptedHits(runner, pattern), name).toEqual([]);
    }
  });

  test("it mandates one foreground blocking call with a bounded report and the log path", () => {
    expect(runner).toContain("One command, one foreground blocking call.");
    expect(runner).toContain("at most **1,500 characters**");
    expect(runner).toContain("The log file is the evidence; the report points to it.");
  });

  test("the output contract's status is SUCCESS or FAILED only", () => {
    expect(runner).toContain("- **Status**: `SUCCESS` | `FAILED`");
    expect(runner).not.toContain("RUNNING");
  });
});

describe("GH-519 AC-04/AC-06 the committer stays thin and the PM never implements directly", () => {
  test("the committer states the no-preflight rule and the direct-invocation permission", () => {
    expect(committer).toContain(
      "No staging, branch-state, identity or commitlint preflight runs before `jaiship commit`",
    );
    expect(committer).toContain(
      "A calling agent may invoke `jaiship commit <workItemRef>` directly",
    );
    expect(committer).toContain("owns the staging set and the message");
  });

  test("the PM never implements source directly and names the delegation", () => {
    expect(pm).toContain("never a reason to implement source code directly");
    expect(pm).toContain("`@coder`");
    expect(pm).toContain("`@fixer`");
  });
});

/**
 * GH-574 — a lane's post-fix re-run uses the affected selection, the runner
 * record names the battery-form selection and fail-open condition, and the
 * current quality-gates behavior stays stated. Unchanged seam arms stay covered
 * by `tests/gate/affected-select.test.ts` TC-SELECT-001..006; the lifecycle
 * guide `### 9) quality_gates` window is asserted in PH-04-S01 after PH-03.
 */
const flat = (text: string): string => text.replace(/\s+/gu, " ");

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const LAST_GREEN = "0123456789abcdef0123456789abcdef01234567";
const affectedMapText = read(DATA_FILE_RELATIVE);

const fixtureFixer = read(".opencode/agents/fixer.md");
const fixtureRule = read(".ai/rules/testing-strategy.md");

const scriptedGitFor =
  (changedPaths: readonly string[]): GitReader =>
  (arguments_) => {
    const target = arguments_[2] ?? "";
    const paths = target.endsWith("...HEAD") ? changedPaths : [];
    return { status: 0, stdout: paths.length === 0 ? "" : `${paths.join("\n")}\n` };
  };

type FixtureRun = {
  readonly calls: string[][];
  readonly outcome: Awaited<ReturnType<typeof runAffected>>;
};

const runLaneFixture = async (
  changedPaths: readonly string[],
  stepSuites: readonly string[],
): Promise<FixtureRun> => {
  mkdirSync(join(ROOT, "tmp/tmpdir"), { recursive: true });
  const root = mkdtempSync(join(ROOT, "tmp/tmpdir/gh-574-role-"));
  try {
    const calls: string[][] = [];
    const childRunner: ChildRunner = (input) => {
      calls.push([...input.arguments]);
      const files: Record<string, number> = {};
      for (const suite of stepSuites) files[suite] = 1000;
      const absolute = resolve(input.root, input.timingPath);
      mkdirSync(dirname(absolute), { recursive: true });
      writeFileSync(absolute, JSON.stringify({ version: 1, files }), "utf8");
      return { code: 0 };
    };
    const outcome = await runAffected({
      base: LAST_GREEN,
      root,
      git: scriptedGitFor(changedPaths),
      loadMap: (path) => (path === DATA_FILE_RELATIVE ? affectedMapText : undefined),
      pathExists: () => true,
      childRunner,
      write: () => undefined,
      writeDiagnostic: () => undefined,
    });
    return { calls, outcome };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
};

describe("GH-574 PH-02 the lane post-fix affected selection", () => {
  test("TC-01 runAffected selects --changed and the declared remainder for a placed fixture path", async () => {
    const loaded = loadMap({ path: DATA_FILE_RELATIVE, text: affectedMapText });
    expect("kind" in loaded).toBe(false);
    const { calls, outcome } = await runLaneFixture(
      ["packages/core/src/example.ts"],
      ["tests/structure"],
    );
    expect(outcome.failOpen).toBeUndefined();
    expect(outcome.exitCode).toBe(0);
    expect(outcome.executed).toEqual(["tests/structure"]);
    expect(calls.length).toBe(2);
    expect(calls[0]).toEqual([
      "test",
      `--parallel=${DEFAULT_TEST_PARALLEL_WORKERS}`,
      `--changed=${LAST_GREEN}`,
      `${TIMING_FLAGS[0]}=${AFFECTED_TIMING_PATH_RELATIVE}`,
      TIMING_FLAGS[1],
      ...IGNORE_ARGUMENTS,
    ]);
    expect(calls[1]).toEqual([
      "test",
      `--parallel=${DEFAULT_TEST_PARALLEL_WORKERS}`,
      ...IGNORE_ARGUMENTS,
      "tests/behaviour",
      "tests/boundaries",
    ]);
    expect(calls[0]).toContain(`${PATH_IGNORE_PATTERNS_FLAG}=${DAEMON_LATENCY_SUITE}`);
    expect(calls[0]).toContain(`${PATH_IGNORE_PATTERNS_FLAG}=${PROJECTS_PERFORMANCE_SUITE}`);
    expect(
      calls.some(
        (call) => call.includes(DAEMON_LATENCY_SUITE) || call.includes(PROJECTS_PERFORMANCE_SUITE),
      ),
    ).toBe(false);
    const wholeBatteryArgs = `${TIMING_FLAGS[0]}=${TIMING_PATH_RELATIVE}`;
    for (const call of calls) {
      expect(call).not.toEqual(["test", wholeBatteryArgs, TIMING_FLAGS[1]]);
      expect(call).not.toContain(wholeBatteryArgs);
    }
  });

  test("TC-01 fixer, runner and rule state the command, last-green lookup, nothing-selected rule and record contract", () => {
    for (const text of [fixtureFixer, fixtureRule]) {
      const body = flat(text);
      expect(body).toContain("pnpm test:affected:run --base <the last green commit of the lane>");
      expect(body).toContain(
        "head SHA of the latest green `delivery.quality-gates.v1` record read from the change's `events.jsonl` `gate.outcome` events",
      );
      expect(body).toContain("merge base with the integration branch `main-tools`");
      expect(body).toContain("never reported green");
      expect(body).toContain("full battery runs before claiming green");
      expect(body).toContain("`nothing selected`");
      expect(body).toContain("`FAIL_OPEN_CONDITIONS`");
      expect(body).toContain("unplaced path still runs the whole battery");
      for (const condition of FAIL_OPEN_CONDITIONS) expect(body).toContain(condition);
    }
    for (const text of [runner, fixtureRule]) {
      const body = flat(text);
      expect(body).toContain("battery-form test runs only");
      expect(body).toContain("`selection`");
      expect(body).toContain("`base`");
      expect(body).toContain("`failOpenCondition`");
      expect(body).toContain("`affected`");
      expect(body).toContain("`full`");
      expect(body).toContain("omitted for narrow single-suite test commands and non-test commands");
      for (const condition of FAIL_OPEN_CONDITIONS) expect(body).toContain(condition);
    }
    expect(flat(runner)).toContain("`selection`: written for battery-form test runs only");
    expect(flat(runner)).toContain("`affected` for `pnpm test:affected:run --base <ref>`");
    expect(flat(runner)).toContain("`full` for an explicitly requested whole-battery run");
    expect(flat(runner)).toContain("`base`: when the affected selection ran");
    expect(flat(runner)).toContain(
      "`failOpenCondition`: when the affected selection failed open to the whole battery",
    );
  });

  test("TC-02 fixer and rule state current quality-gates behavior and out-of-scope follow-ups", () => {
    for (const text of [fixtureFixer, fixtureRule]) {
      const body = flat(text);
      expect(body).toContain(
        "`verify gates <workItemRef> --quality-gates` runs the full battery on every record",
      );
      expect(body).toContain(
        "one green full quality-gates record is required before the pull request",
      );
      expect(body).toContain("After a red record the fixer verifies with the affected selection");
      expect(body).toContain("does not add a whole-battery run of its own");
      expect(body).toContain("the PM then takes one fresh full record");
      expect(body).toContain("out-of-scope follow-ups");
      expect(body).toContain("gates-state conventions run");
      expect(body).toContain("@pm invokes @runner");
      expect(body).toContain("Delegate to @runner to run builds/tests/lint per repo conventions");
      expect(body).toContain("one-run cap");
      expect(body).not.toContain("pm.md:459");
      expect(body).not.toContain("line 410");
    }
  });

  test("TC-03 an unplaced fixture path fails open to the whole battery with unplaced-path", async () => {
    const { calls, outcome } = await runLaneFixture(
      ["tests/fixtures/example.json"],
      ["tests/conformance/example.test.ts"],
    );
    expect(outcome.failOpen).toBe("unplaced-path");
    expect([...FAIL_OPEN_CONDITIONS]).toContain("unplaced-path");
    expect(calls.length).toBe(3);
    expect(calls[0]).toEqual([
      "test",
      `--parallel=${DEFAULT_TEST_PARALLEL_WORKERS}`,
      `${TIMING_FLAGS[0]}=${TIMING_PATH_RELATIVE}`,
      TIMING_FLAGS[1],
      ...IGNORE_ARGUMENTS,
    ]);
    expect(calls[1]).toEqual([
      "test",
      "--max-concurrency=1",
      `${TIMING_FLAGS[0]}=${TIMING_PATH_RELATIVE}`,
      TIMING_FLAGS[1],
      ...PARALLEL_ISOLATED_SUITES,
    ]);
    expect(calls[1]).not.toContain("--parallel");
    expect(calls[2]).toEqual([
      "test",
      "--max-concurrency=1",
      `${TIMING_FLAGS[0]}=${TIMING_PATH_RELATIVE}`,
      TIMING_FLAGS[1],
      ...WALL_CLOCK_BUDGET_SUITES,
    ]);
    expect(calls[2]).not.toContain("--parallel");
    expect(calls.every((call) => !call.some((arg) => arg.startsWith("--changed=")))).toBe(true);
    expect(flat(fixtureFixer)).toContain("the whole battery still runs");
    expect(flat(fixtureFixer)).toContain("unplaced path still runs the whole battery");
    expect(flat(fixtureRule)).toContain("unplaced path still runs the whole battery");
    expect(flat(runner)).toContain("`affected` for `pnpm test:affected:run --base <ref>`");
    expect(flat(runner)).toContain(
      "`failOpenCondition`: when the affected selection failed open to the whole battery, exactly one of the five `FAIL_OPEN_CONDITIONS`",
    );
  });

  test("TC-01..03 cite tests/gate/affected-select.test.ts TC-SELECT-001..006 for unchanged seam arms", () => {
    const selector = read("tests/gate/affected-select.test.ts");
    for (const id of [
      "TC-SELECT-001",
      "TC-SELECT-002",
      "TC-SELECT-003",
      "TC-SELECT-004",
      "TC-SELECT-005",
      "TC-SELECT-006",
    ]) {
      expect(selector).toContain(id);
    }
  });
});

describe("GH-574 PH-02 plugin regeneration and changeset", () => {
  const CHANGESET = ".changeset/gh-574-lane-affected-test-selection-minor.md";
  const FIVE_PACKAGES = [
    "@delivery-os/adapters",
    "@delivery-os/cli",
    "@delivery-os/core",
    "@delivery-os/mcp",
    "@delivery-os/opencode",
  ];

  test("TC-04 the regenerated plugin carries the authored selection text", () => {
    const genFixer = flat(read(".ados-claude/agents/fixer.md"));
    const genRunner = flat(read(".ados-claude/agents/runner.md"));
    expect(genFixer).toContain("pnpm test:affected:run --base <the last green commit of the lane>");
    expect(genFixer).toContain("`verify gates <workItemRef> --quality-gates`");
    expect(genFixer).toContain("an unplaced path still runs the whole battery");
    expect(genRunner).toContain("`selection`: written for battery-form test runs only");
    expect(genRunner).toContain(
      "`failOpenCondition`: when the affected selection failed open to the whole battery",
    );
    for (const condition of FAIL_OPEN_CONDITIONS) expect(genRunner).toContain(condition);
  });

  test("TC-04 the changeset declares exactly the five fixed packages at minor with a non-empty body", () => {
    const lines = read(CHANGESET).split("\n");
    expect(lines[0]).toBe("---");
    const close = lines.indexOf("---", 1);
    expect(close).toBeGreaterThan(1);
    const parsed: unknown = parseYaml(lines.slice(1, close).join("\n"));
    if (!isRecord(parsed)) throw new Error("the changeset front matter is not a mapping");
    expect(Object.keys(parsed).sort()).toEqual([...FIVE_PACKAGES]);
    expect(parsed["@delivery-os/testkit"]).toBeUndefined();
    for (const pkg of FIVE_PACKAGES) expect(parsed[pkg]).toBe("minor");
    expect(
      lines
        .slice(close + 1)
        .join("\n")
        .trim().length,
    ).toBeGreaterThan(0);
  });
});

/** GH-574 PH-04-S01 — the reconciled current-truth docs state the lane rule. */
describe("GH-574 PH-04 the current-truth guide, spec pages and README", () => {
  const guide = read("doc/guides/change-lifecycle.md");
  const windowStart = guide.indexOf("### 9) quality_gates");
  const windowEnd = guide.indexOf("\n### ", windowStart + 1);
  const guideWindow = flat(guide.slice(windowStart, windowEnd < 0 ? undefined : windowEnd));

  test("TC-02 the guide ### 9) quality_gates window states the current lane and quality-gates behavior", () => {
    expect(windowStart).toBeGreaterThanOrEqual(0);
    expect(guideWindow).toContain("verify gates <workItemRef> --quality-gates");
    expect(guideWindow).toContain("runs the full battery on every record");
    expect(guideWindow).toContain(
      "green full quality-gates record is required before the pull request",
    );
    expect(guideWindow).toContain(
      "After a red record the fixer verifies with the affected selection",
    );
    expect(guideWindow).toContain(
      "does not add a whole-battery run of its own; the PM then takes one fresh full record",
    );
    expect(guideWindow).toContain(
      "pnpm test:affected:run --base <the last green commit of the lane>",
    );
    expect(guideWindow).toContain(
      "head SHA of the latest green `delivery.quality-gates.v1` record read from the change's `events.jsonl` `gate.outcome` events",
    );
    expect(guideWindow).toContain("merge base with the integration branch `main-tools`");
    expect(guideWindow).toContain("nothing selected");
    expect(guideWindow).toContain("never reported green");
    expect(guideWindow).toContain("full battery runs before claiming green");
    expect(guideWindow).toContain("`FAIL_OPEN_CONDITIONS`");
    for (const condition of FAIL_OPEN_CONDITIONS) expect(guideWindow).toContain(condition);
    expect(guideWindow).toContain("`@pm invokes @runner`");
    expect(guideWindow).toContain(
      "`Delegate to @runner to run builds/tests/lint per repo conventions` instruction in `pm.md` step 8",
    );
    expect(guideWindow).toContain("gates-state conventions run");
    expect(guideWindow).toContain("one-run cap");
    expect(guideWindow).toContain("out-of-scope follow-ups");
    expect(guideWindow).not.toContain("pm.md:459");
    expect(guideWindow).not.toContain("line 410");
  });

  const truthDocs = [
    ["feature-agents-and-commands.md", read("doc/spec/features/feature-agents-and-commands.md")],
    ["feature-quality-gates-and-pr.md", read("doc/spec/features/feature-quality-gates-and-pr.md")],
    [".opencode/README.md", read(".opencode/README.md")],
  ] as const;

  test("TC-04 the spec pages and README carry the selection, record, conditions, quality-gates and neutral-executor truth", () => {
    for (const [name, text] of truthDocs) {
      const body = flat(text);
      expect(body, name).toContain(
        "pnpm test:affected:run --base <the last green commit of the lane>",
      );
      expect(body, name).toMatch(/after a fix in a lane/iu);
      expect(body, name).toContain("events.jsonl");
      expect(body, name).toContain("gate.outcome");
      expect(body, name).toContain("delivery.quality-gates.v1");
      expect(body, name).toContain("main-tools");
      expect(body, name).toMatch(/merge[ -]base/u);
      expect(body, name).toMatch(/nothing[ -]selected/iu);
      expect(body, name).toContain("never reported green");
      expect(body, name).toContain("battery-form test runs only");
      expect(body, name).toContain("`selection`");
      expect(body, name).toContain("`affected`");
      expect(body, name).toContain("`full`");
      expect(body, name).toContain("`base`");
      expect(body, name).toContain("`failOpenCondition`");
      expect(body, name).toContain("`FAIL_OPEN_CONDITIONS`");
      for (const condition of FAIL_OPEN_CONDITIONS) expect(body, name).toContain(condition);
      expect(body, name).toContain("verify gates <workItemRef> --quality-gates");
      expect(body, name).toContain("runs the full battery on every record");
      expect(body, name).toContain("does not add a whole-battery run of its own");
      expect(body, name).toContain("one fresh full record");
      expect(body, name).toContain("out-of-scope follow-ups");
      expect(body, name).toContain("neutral executor");
      expect(body, name).toContain("carries no command-choice guidance");
    }
  });
});

describe("GH-581 static-check rule and release boundary", () => {
  const STATIC_LINE_FRAGMENT =
    "At the end of the delivery phase the repository's static checks run before review";
  const CHANGESET = ".changeset/gh-581-static-checks-at-phase-end-minor.md";
  const FIVE_PACKAGES = [
    "@delivery-os/adapters",
    "@delivery-os/cli",
    "@delivery-os/core",
    "@delivery-os/mcp",
    "@delivery-os/opencode",
  ];

  test("the coder definition carries the one-line static-check rule beside the narrowest-check rule", () => {
    const lines = coder.split("\n");
    const narrowestIndex = lines.findIndex((line) =>
      line.includes("Iterate with the narrowest check that covers the edit"),
    );
    expect(narrowestIndex).toBeGreaterThanOrEqual(0);
    expect(lines[narrowestIndex + 1]).toContain(STATIC_LINE_FRAGMENT);
    expect(lines[narrowestIndex + 1]).toContain(
      "a failure stops the lane naming the check and the file",
    );
    expect(lines[narrowestIndex + 1]).toContain(
      "the full battery stays in the gates state and belongs to `@runner`",
    );
    expect(coder.split(STATIC_LINE_FRAGMENT)).toHaveLength(2);
  });

  test("the regenerated plugin carries the static-check rule", () => {
    const generated = read(".ados-claude/agents/coder.md");
    expect(flat(generated)).toContain(STATIC_LINE_FRAGMENT);
    expect(generated.split(STATIC_LINE_FRAGMENT)).toHaveLength(2);
  });

  test("the changeset declares exactly the five fixed packages at minor with a non-empty body", () => {
    const lines = read(CHANGESET).split("\n");
    expect(lines[0]).toBe("---");
    const close = lines.indexOf("---", 1);
    expect(close).toBeGreaterThan(1);
    const parsed: unknown = parseYaml(lines.slice(1, close).join("\n"));
    if (!isRecord(parsed)) throw new Error("the changeset front matter is not a mapping");
    expect(Object.keys(parsed).sort()).toEqual([...FIVE_PACKAGES]);
    expect(parsed["@delivery-os/testkit"]).toBeUndefined();
    for (const pkg of FIVE_PACKAGES) expect(parsed[pkg]).toBe("minor");
    expect(
      lines
        .slice(close + 1)
        .join("\n")
        .trim().length,
    ).toBeGreaterThan(0);
  });
});

/** GH-616 PH-03 AC-05 — both coder definitions ask once for a longer wait on state.lock.busy. */
describe("GH-616 AC-05 the coder turn-discipline asks once for a longer wait", () => {
  const definitions = [
    [".opencode/agents/coder.md", flat(coder)],
    [".ados-claude/agents/coder.md", flat(read(".ados-claude/agents/coder.md"))],
  ] as const;

  test("TC-05 both files instruct asking once for a longer wait and a typed blocker on a second refusal", () => {
    for (const [name, body] of definitions) {
      expect(body, name).toContain("`state.lock.busy`");
      expect(body, name).toContain(
        "ask for a longer wait once with `--wait-ms` up to 30000 ms or `JAISHIP_STATE_FENCE_WAIT_MS`",
      );
      expect(body, name).toContain("rerun the command with that wait");
      expect(body, name).toContain("a second refusal is a typed blocker");
      expect(body, name).toContain("never loop on the refusal");
    }
  });

  test("TC-05 both files reject the old same-command-once-more retry-loop wording", () => {
    for (const [name, body] of definitions) {
      expect(body, name).not.toMatch(/same command once more/iu);
    }
  });
});

/** GH-627 PH-01 — non-material finding settlement in PM and contract-author definitions. */
describe("GH-627 non-material finding settlement definitions", () => {
  const contractAuthorSource = read(".opencode/agents/contract-author.md");
  const contractAuthorGenerated = read(".ados-claude/agents/contract-author.md");
  const pmGenerated = read(".ados-claude/agents/pm.md");
  const GENERATED_HEADER = "# GENERATED FILE — DO NOT EDIT DIRECTLY.";
  const SETTLEMENT_SENTENCE =
    "Settle every useful or cosmetic finding with jaiship review finding accept <workItemRef> <RFIND-nn> --by pm --reason <text> --expires <YYYY-MM-DD> or jaiship review finding withdraw <workItemRef> <RFIND-nn> --by <role>; do not reopen a state or delegate a contract revision for a non-material finding; re-delegate to the matching author or run jaiship workflow reopen only for a material finding.";
  const DISPOSITION_SENTENCE =
    "A contract revision names the material finding it answers (RFIND-<nn>); a non-material finding (useful or cosmetic) is deferred with its reason and never written.";
  const STEP_8_SENTENCE =
    "name the material finding the revision answers and defer any non-material finding with its reason, never write it";

  const pmStepSection = (text: string, stepId: 5 | 7): string => {
    const match = text.match(new RegExp(`<step id="${stepId}">([\\s\\S]*?)</step>`, "u"));
    if (!match?.[1]) throw new Error(`missing PM definition step ${stepId}`);
    return flat(match[1]);
  };

  const tagSection = (text: string, tag: string): string => {
    const match = text.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, "u"));
    if (!match?.[1]) throw new Error(`missing <${tag}> section`);
    return flat(match[1]);
  };

  const processStep = (text: string, step: number): string => {
    const process = text.match(/<process>([\s\S]*?)<\/process>/u)?.[1];
    if (!process) throw new Error("missing <process> section");
    const match = process.match(new RegExp(`^${step}\\. ([^\\n]+)$`, "mu"));
    if (!match?.[1]) throw new Error(`missing process step ${step}`);
    return flat(match[1]);
  };

  test("TC-01 both PM definitions settle non-material findings in step 5 and step 7 and qualify reopen on material findings", () => {
    for (const [name, text] of [
      [".opencode/agents/pm.md", pm],
      [".ados-claude/agents/pm.md", pmGenerated],
    ] as const) {
      for (const stepId of [5, 7] as const) {
        const section = pmStepSection(text, stepId);
        expect(section, `${name} step ${stepId}`).toContain(flat(SETTLEMENT_SENTENCE));
        expect(section, `${name} step ${stepId}`).toContain("every useful or cosmetic finding");
        expect(section, `${name} step ${stepId}`).toContain(
          "jaiship review finding accept <workItemRef> <RFIND-nn> --by pm --reason <text> --expires <YYYY-MM-DD>",
        );
        expect(section, `${name} step ${stepId}`).toContain(
          "jaiship review finding withdraw <workItemRef> <RFIND-nn> --by <role>",
        );
        expect(section, `${name} step ${stepId}`).toContain(
          "do not reopen a state or delegate a contract revision for a non-material finding",
        );
        expect(section, `${name} step ${stepId}`).toContain(
          "re-delegate to the matching author or run jaiship workflow reopen only for a material finding",
        );
      }
      const readiness = pmStepSection(text, 5);
      expect(readiness, `${name} step 5`).toContain("On `NOT_READY` for a material finding");
      expect(readiness, `${name} step 5`).toContain(
        "A non-material finding never reopens a state or earns a contract revision.",
      );
      const review = pmStepSection(text, 7);
      expect(review, `${name} step 7`).toContain(
        "On `Status=FAIL` or added remediation for a material finding",
      );
      expect(review, `${name} step 7`).toContain(
        "A non-material finding never reopens a state, earns a contract revision or changes code.",
      );
    }
  });

  test("TC-02 both contract-author definitions name the material finding a revision answers and defer non-material findings", () => {
    for (const [name, text] of [
      [".opencode/agents/contract-author.md", contractAuthorSource],
      [".ados-claude/agents/contract-author.md", contractAuthorGenerated],
    ] as const) {
      const disposition = tagSection(text, "finding_disposition");
      expect(disposition, `${name} <finding_disposition>`).toContain(flat(DISPOSITION_SENTENCE));
      const stepEight = processStep(text, 8);
      expect(stepEight, `${name} process step 8`).toContain(flat(STEP_8_SENTENCE));
    }
  });

  test("TC-05 generated Claude counterparts carry the GENERATED FILE header and the same GH-627 settlement sentences", () => {
    expect(pmGenerated).toContain(GENERATED_HEADER);
    expect(pmGenerated).toContain("# Source of truth: .opencode/agents/pm.md");
    expect(contractAuthorGenerated).toContain(GENERATED_HEADER);
    expect(contractAuthorGenerated).toContain(
      "# Source of truth: .opencode/agents/contract-author.md",
    );
    for (const stepId of [5, 7] as const) {
      expect(pmStepSection(pmGenerated, stepId)).toBe(pmStepSection(pm, stepId));
      expect(pmStepSection(pmGenerated, stepId)).toContain(flat(SETTLEMENT_SENTENCE));
    }
    expect(tagSection(contractAuthorGenerated, "finding_disposition")).toBe(
      tagSection(contractAuthorSource, "finding_disposition"),
    );
    expect(tagSection(contractAuthorGenerated, "finding_disposition")).toContain(
      flat(DISPOSITION_SENTENCE),
    );
    expect(processStep(contractAuthorGenerated, 8)).toBe(processStep(contractAuthorSource, 8));
    expect(processStep(contractAuthorGenerated, 8)).toContain(flat(STEP_8_SENTENCE));
  });
});

/** GH-597 — the runner starts every gate battery, the orchestrator starts none, and anchors are phrase-based. */
describe("GH-597 the gate-battery starter rule and phrase-based anchors", () => {
  const ORCHESTRATOR_RULE =
    "The orchestrator delegates every gate run to `@runner` and starts none itself";
  const STARTER_RULE = "`@runner` is the role that starts a gate battery";
  const HEAD_READ_RULE =
    "CI-only `jaiship verify gates <workItemRef> --head <sha>` read remains a read, not a battery";
  const ORCHESTRATOR_SURFACES = [
    ".opencode/agents/pm.md",
    ".opencode/agents/coder.md",
    ".opencode/commands/run-plan.md",
  ] as const;
  const GENERATED_ORCHESTRATOR_SURFACES = [
    { path: ".ados-claude/agents/pm.md", text: read(".ados-claude/agents/pm.md") },
    { path: ".ados-claude/agents/coder.md", text: read(".ados-claude/agents/coder.md") },
    {
      path: ".ados-claude/skills/run-plan/SKILL.md",
      text: read(".ados-claude/skills/run-plan/SKILL.md"),
    },
  ] as const;

  test("TC-03 pm, coder and run-plan delegate every gate run to the runner and keep --head a read", () => {
    for (const path of ORCHESTRATOR_SURFACES) {
      const text = read(path);
      expect(text, path).toContain(ORCHESTRATOR_RULE);
      expect(text, path).toContain(STARTER_RULE);
      expect(text, path).toContain(HEAD_READ_RULE);
    }
    for (const { path, text } of GENERATED_ORCHESTRATOR_SURFACES) {
      expect(text, path).toContain(ORCHESTRATOR_RULE);
      expect(text, path).toContain(STARTER_RULE);
      expect(text, path).toContain(HEAD_READ_RULE);
    }
  });

  test("TC-03 the runner definition is the gate-battery starter and stays a neutral executor for requested commands", () => {
    const runnerText = read(".opencode/agents/runner.md");
    const genRunner = read(".ados-claude/agents/runner.md");
    for (const [path, text] of [
      [".opencode/agents/runner.md", runnerText],
      [".ados-claude/agents/runner.md", genRunner],
    ] as const) {
      expect(text, path).toContain("You are the role that starts a gate battery");
      expect(text, path).toContain("You stay a neutral executor for requested commands");
      expect(text, path).toContain(
        "the orchestrator delegates every gate run to `@runner` and starts none itself",
      );
      expect(text, path).not.toContain("changeset before the first gate run");
    }
  });

  test("TC-03 fixer and the generated counterpart replace stale anchors with phrase-based anchors and keep the follow-up boundary", () => {
    for (const [path, text] of [
      [".opencode/agents/fixer.md", flat(read(".opencode/agents/fixer.md"))],
      [".ados-claude/agents/fixer.md", flat(read(".ados-claude/agents/fixer.md"))],
    ] as const) {
      expect(text, path).toContain("@pm invokes @runner");
      expect(text, path).toContain(
        "Delegate to @runner to run builds/tests/lint per repo conventions",
      );
      expect(text, path).toContain("gates-state conventions run");
      expect(text, path).toContain("one-run cap");
      expect(text, path).toContain("out-of-scope follow-ups");
      expect(text, path).not.toContain("pm.md:459");
      expect(text, path).not.toContain("line 410");
    }
  });

  test("TC-03 the guide and testing-strategy rule carry the same phrase-based anchors and the runner rule", () => {
    for (const [path, text] of [
      ["doc/guides/change-lifecycle.md", flat(read("doc/guides/change-lifecycle.md"))],
      [".ai/rules/testing-strategy.md", flat(read(".ai/rules/testing-strategy.md"))],
    ] as const) {
      expect(text, path).toContain(ORCHESTRATOR_RULE);
      expect(text, path).toContain(STARTER_RULE);
      expect(text, path).toContain("@pm invokes @runner");
      expect(text, path).toContain(
        "Delegate to @runner to run builds/tests/lint per repo conventions",
      );
      expect(text, path).toContain("gates-state conventions run");
      expect(text, path).toContain("one-run cap");
      expect(text, path).toContain("out-of-scope follow-ups");
      expect(text, path).not.toContain("pm.md:459");
      expect(text, path).not.toContain("line 410");
    }
  });
});

/** GH-599 PH-03 TC-04 — reviewer seat resolution rules and the review_seat schema. */
describe("GH-599 PH-03 TC-04 reviewer seat resolution rules in the pm and reviewer definitions", () => {
  const GENERATED_HEADER = "# GENERATED FILE — DO NOT EDIT DIRECTLY.";
  const MODEL_PROVIDER_LITERAL = /\b(?:zai-coding-plan|deepseek|openai|anthropic|gemini)\//u;
  const MODEL_ID_LITERAL =
    /\b(?:claude-(?:opus|sonnet|haiku|[0-9])|gemini-[0-9]|gpt-[0-9]|glm-[0-9]|deepseek-[a-z0-9])/u;
  const ROUND_START_RULE =
    "Before delegating each review round, invoke `jaiship review round-start <ref> --round <n> --role reviewer` and pass the returned resolved model to the `@reviewer` subagent launch.";
  const LAUNCH_REFUSED_RULE =
    "When a launch is refused on a quota or availability error, invoke `jaiship review launch-refused <ref> --round <n> --provider <name> --failure-class <quota|availability> [--wait-seconds <n>]`.";
  const UNAVAILABLE_RULE =
    "A `provider.profile.unavailable` refusal at exit 2 naming the seat and provider means the lane waits and never launches another role or general-purpose agent as reviewer.";
  const SUBSTITUTION_RULE =
    "Report a round run by any role other than the reviewer seat as a substitution that does not satisfy independent review.";
  const VERDICT_PRODUCER_RULE =
    "`jaiship review verdict` records or merges the optional `review_seat` block from the round-start receipt `code-review/round-start-<n>.yaml` rather than the reviewer inventing it.";
  const RULES = [ROUND_START_RULE, LAUNCH_REFUSED_RULE, UNAVAILABLE_RULE, SUBSTITUTION_RULE];

  const pmSource = read(".opencode/agents/pm.md");
  const reviewerSource = read(".opencode/agents/reviewer.md");
  const pmGenerated = read(".ados-claude/agents/pm.md");
  const reviewerGenerated = read(".ados-claude/agents/reviewer.md");
  const DEFINITIONS = [
    { path: ".opencode/agents/pm.md", text: pmSource, role: "pm" as const },
    { path: ".opencode/agents/reviewer.md", text: reviewerSource, role: "reviewer" as const },
    { path: ".ados-claude/agents/pm.md", text: pmGenerated, role: "pm" as const },
    { path: ".ados-claude/agents/reviewer.md", text: reviewerGenerated, role: "reviewer" as const },
  ] as const;

  const tagText = (text: string, tag: string): string => {
    const match = text.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, "u"));
    if (!match?.[1]) throw new Error(`missing <${tag}> section`);
    return flat(match[1]);
  };

  const stepSevenText = (text: string): string => {
    const match = text.match(/<step id="7">([\s\S]*?)<\/step>/u);
    if (!match?.[1]) throw new Error("missing PM definition step 7");
    return flat(match[1]);
  };

  const reviewSeatBlock = (text: string): string => {
    const schema = text.match(/<review_yaml_schema>([\s\S]*?)<\/review_yaml_schema>/u)?.[1];
    if (!schema) throw new Error("missing <review_yaml_schema> section");
    const match = schema.match(/\n(review_seat:[^\n]*\n[\s\S]*?)\npublication:/u);
    if (!match?.[1]) throw new Error("missing review_seat block");
    return match[1];
  };

  test("TC-04 the definitions state the round-start, launch-refused, refusal, lane-wait and substitution rules", () => {
    for (const { path, text, role } of DEFINITIONS) {
      const body = role === "pm" ? stepSevenText(text) : tagText(text, "second_seat");
      for (const rule of RULES) {
        expect(body, `${path} ${rule}`).toContain(flat(rule));
      }
    }
    for (const [path, text] of [
      [".opencode/agents/reviewer.md", reviewerSource],
      [".ados-claude/agents/reviewer.md", reviewerGenerated],
    ] as const) {
      expect(tagText(text, "second_seat"), path).toContain(flat(VERDICT_PRODUCER_RULE));
    }
  });

  test("TC-04 generated counterparts carry the GENERATED FILE header and the source-of-truth line", () => {
    for (const [path, text, source] of [
      [".ados-claude/agents/pm.md", pmGenerated, ".opencode/agents/pm.md"],
      [".ados-claude/agents/reviewer.md", reviewerGenerated, ".opencode/agents/reviewer.md"],
    ] as const) {
      expect(text, path).toContain(GENERATED_HEADER);
      expect(text, path).toContain(`# Source of truth: ${source}`);
    }
  });

  test("TC-04 the reviewer review_yaml_schema declares optional review_seat with exact keys and names verdict as producer", () => {
    const expectedTop = [
      "seat",
      "role",
      "provider",
      "model",
      "profile",
      "substituted",
      "replacedSeat",
    ];
    const expectedReplaced = ["profile", "seat", "provider", "model"];
    for (const [path, text] of [
      [".opencode/agents/reviewer.md", reviewerSource],
      [".ados-claude/agents/reviewer.md", reviewerGenerated],
    ] as const) {
      const block = reviewSeatBlock(text);
      const header = block.split("\n")[0] ?? "";
      expect(header, path).toContain("optional");
      expect(block, path).toContain(
        "`jaiship review verdict` records/merges this block from the round-start receipt",
      );
      expect(block, path).toContain("rather than the reviewer inventing it");
      const lines = block.split("\n").slice(1);
      const topLevel = lines
        .filter((line) => /^ {2}[A-Za-z]+:/u.test(line))
        .map((line) => line.trim().split(":")[0]);
      expect(topLevel, path).toEqual(expectedTop);
      const replacedAt = lines.findIndex((line) => /^ {2}replacedSeat:/u.test(line));
      expect(replacedAt, path).toBeGreaterThanOrEqual(0);
      const nested = lines
        .slice(replacedAt + 1)
        .filter((line) => /^ {4}[A-Za-z]+:/u.test(line))
        .map((line) => line.trim().split(":")[0]);
      expect(nested, path).toEqual(expectedReplaced);
      expect(block, path).toContain("seat: <seat-name>");
      expect(block, path).toContain("role: reviewer");
      expect(block, path).toContain("provider: <provider>");
      expect(block, path).toContain("model: <model>");
      expect(block, path).toContain("profile: <profile-name>");
      expect(block, path).toContain("substituted: false");
    }
    expect(reviewSeatBlock(reviewerGenerated)).toBe(reviewSeatBlock(reviewerSource));
  });

  test("TC-04 no definition carries a model literal and the existing second-seat text is preserved", () => {
    for (const { path, text } of DEFINITIONS) {
      expect(text, path).not.toMatch(MODEL_PROVIDER_LITERAL);
      expect(text, path).not.toMatch(MODEL_ID_LITERAL);
    }
    // Non-vacuity: a planted model literal is reported by both classes.
    expect("zai-coding-plan/glm-9.9").toMatch(MODEL_PROVIDER_LITERAL);
    expect("claude-opus-5").toMatch(MODEL_ID_LITERAL);
    for (const [path, text] of [
      [".opencode/agents/reviewer.md", reviewerSource],
      [".ados-claude/agents/reviewer.md", reviewerGenerated],
    ] as const) {
      const secondSeat = tagText(text, "second_seat");
      expect(secondSeat, path).toContain(
        "A second seat joins round 1 only for a change whose flags include `security`; no other flag adds one, and no round after the first does.",
      );
      expect(secondSeat, path).toContain("resolved model value is equal");
      expect(secondSeat, path).toContain(
        "a second seat whose resolved model equals the first seat's is refused, naming the seat rows in the profile configuration.",
      );
    }
    for (const [path, text] of [
      [".opencode/agents/pm.md", pmSource],
      [".ados-claude/agents/pm.md", pmGenerated],
    ] as const) {
      const stepSeven = stepSevenText(text);
      expect(stepSeven, path).toContain(
        "Dispatch the second reviewer seat only when the change carries `security`, only in round 1",
      );
      expect(stepSeven, path).toContain("naming the seat rows in the profile configuration");
    }
  });
});
