/**
 * TC-SELECT-001..006 — the union selector and its fail-open arms.
 *
 * Every child is scripted through the injected seam; the git reader is injected;
 * no case runs a real test and no case narrows silently.
 */
import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import {
  AFFECTED_TIMING_PATH_RELATIVE,
  batteryIgnorePatterns,
  type ChildRunner,
  DATA_FILE_RELATIVE,
  DEFAULT_TEST_PARALLEL_WORKERS,
  FAIL_OPEN_CONDITIONS,
  type GitReader,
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
const PARITY_BATTERY_SUITE = "tests/conformance/dispatch/dispatch-parity-battery.test.ts";
const BASE = "refs/heads/example-base";
const MAP = (name: string): string => `tests/fixtures/gate/maps/${name}`;
const PATHS = (name: string): string => `tests/fixtures/gate/changed-paths/${name}`;

const fixtureText = (relativePath: string): string =>
  readFileSync(join(ROOT, relativePath), "utf8");

const pathList = (name: string): string[] =>
  fixtureText(PATHS(name))
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

const loadMapOf =
  (text: string | undefined) =>
  (path: string): string | undefined =>
    path === DATA_FILE_RELATIVE ? text : undefined;

type GitScript = {
  committed?: string[];
  working?: string[];
};

const scriptedGit =
  (script: GitScript): GitReader =>
  (arguments_) => {
    const target = arguments_[2] ?? "";
    const paths = target.endsWith("...HEAD") ? (script.committed ?? []) : (script.working ?? []);
    return { status: 0, stdout: paths.length === 0 ? "" : `${paths.join("\n")}\n` };
  };

const failingGit: GitReader = () => undefined;

type ChildStep = {
  readonly code: number;
  readonly suites?: readonly string[];
  readonly garbage?: boolean;
};

/** A scripted child that records its arguments and writes the step's timing document. */
const scriptedChild =
  (steps: readonly ChildStep[], calls: string[][]): ChildRunner =>
  (input) => {
    const index = calls.length;
    calls.push([...input.arguments]);
    const step: ChildStep = steps[index] ?? { code: 0 };
    const absolute = resolve(input.root, input.timingPath);
    mkdirSync(dirname(absolute), { recursive: true });
    if (step.garbage === true) {
      writeFileSync(absolute, "not json at all", "utf8");
    } else if (step.suites !== undefined) {
      const files: Record<string, number> = {};
      for (const suite of step.suites) files[suite] = 1000;
      writeFileSync(absolute, JSON.stringify({ version: 1, files }), "utf8");
    }
    return { code: step.code };
  };

const mkScratch = (): string => mkdtempSync(join(ROOT, "tmp/tmpdir/gate-424-select-"));

type RunOnce = {
  readonly exitCode: number;
  readonly out: string;
  readonly calls: string[][];
};

const runSelective = async (input: {
  readonly changed: readonly string[];
  readonly map?: string | undefined;
  readonly git?: GitReader;
  readonly steps: readonly ChildStep[];
  readonly arguments?: readonly string[];
  readonly isolatedSuites?: readonly string[];
}): Promise<RunOnce> => {
  const root = mkScratch();
  try {
    const calls: string[][] = [];
    const lines: string[] = [];
    const outcome = await runAffected({
      base: BASE,
      root,
      git: input.git ?? scriptedGit({ committed: [...input.changed] }),
      loadMap: loadMapOf(input.map),
      pathExists: () => true,
      childRunner: scriptedChild(input.steps, calls),
      ...(input.arguments === undefined ? {} : { arguments: input.arguments }),
      ...(input.isolatedSuites === undefined ? {} : { isolatedSuites: input.isolatedSuites }),
      write: (line) => lines.push(line),
      writeDiagnostic: () => undefined,
    });
    return { exitCode: outcome.exitCode, out: lines.join("\n"), calls };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
};

const countLine = (out: string, prefix: string): number =>
  out.split("\n").filter((line) => line.startsWith(prefix)).length;

describe("TC-SELECT-001 the declared remainder runs after --changed", () => {
  test("three invocations in order with the remainder as step two and the budget suites final", async () => {
    const { exitCode, out, calls } = await runSelective({
      changed: ["packages/core/src/example.ts"],
      map: fixtureText(MAP("valid.yaml")),
      steps: [{ code: 0, suites: ["tests/structure"] }, { code: 0 }],
    });
    expect(calls.length).toBe(2);
    expect(calls[0]).toContain(`--changed=${BASE}`);
    expect(calls[0]).toContain(`${TIMING_FLAGS[0]}=${AFFECTED_TIMING_PATH_RELATIVE}`);
    expect(calls[0]).toContain(TIMING_FLAGS[1]);
    expect(calls[0]).toContain(`--parallel=${DEFAULT_TEST_PARALLEL_WORKERS}`);
    expect(calls[0]).toContain(`${PATH_IGNORE_PATTERNS_FLAG}=${DAEMON_LATENCY_SUITE}`);
    expect(calls[0]).toContain(`${PATH_IGNORE_PATTERNS_FLAG}=${PROJECTS_PERFORMANCE_SUITE}`);
    expect(calls[1]).toEqual([
      "test",
      `--parallel=${DEFAULT_TEST_PARALLEL_WORKERS}`,
      ...IGNORE_ARGUMENTS,
      "tests/behaviour",
      "tests/boundaries",
    ]);
    expect(calls.some((call) => call.includes(DAEMON_LATENCY_SUITE))).toBe(false);
    expect(calls.some((call) => call.includes(PROJECTS_PERFORMANCE_SUITE))).toBe(false);
    expect(exitCode).toBe(0);
    expect(out).toContain("executed via --changed (1)");
    expect(out).toContain("declared remainder (2)");
    expect(out).not.toContain("all tests passed");
  });
});

describe("TC-SELECT-002 a changed data file runs its mapped suite in the remainder", () => {
  test("--changed selects nothing and the declared remainder supplies the suite", async () => {
    const { exitCode, out, calls } = await runSelective({
      changed: pathList("data-file.txt"),
      map: fixtureText(MAP("valid.yaml")),
      steps: [{ code: 0, suites: [] }, { code: 1 }],
    });
    expect(calls.length).toBe(3);
    expect(calls[0]).toContain(`--changed=${BASE}`);
    expect(calls[1]).toEqual([
      "test",
      `--parallel=${DEFAULT_TEST_PARALLEL_WORKERS}`,
      ...IGNORE_ARGUMENTS,
      "tests/checks/conformance-workflow.test.ts",
      "tests/conformance",
    ]);
    expect(calls[2]).toEqual(["test", "--max-concurrency=1", PARITY_BATTERY_SUITE]);
    expect(calls[2]).not.toContain("--parallel");
    expect(exitCode).toBe(1);
    expect(out).toContain("--changed selected nothing; the declared remainder supplies the suites");
    expect(out).toContain("executed via --changed (0)");
    expect(out).toContain("declared remainder (2)");
    expect(out).not.toContain("passed");
  });
});

describe("TC-SELECT-003 an unreadable step-1 report runs the whole declared set", () => {
  test("the declared set is not reduced and the reason is printed", async () => {
    const { exitCode, out, calls } = await runSelective({
      changed: ["packages/core/src/example.ts"],
      map: fixtureText(MAP("valid.yaml")),
      steps: [{ code: 0, garbage: true }, { code: 0 }],
    });
    expect(calls.length).toBe(2);
    expect(calls[1]).toEqual([
      "test",
      `--parallel=${DEFAULT_TEST_PARALLEL_WORKERS}`,
      ...IGNORE_ARGUMENTS,
      "tests/behaviour",
      "tests/boundaries",
      "tests/structure",
    ]);
    expect(calls.some((call) => call.includes(DAEMON_LATENCY_SUITE))).toBe(false);
    expect(calls.some((call) => call.includes(PROJECTS_PERFORMANCE_SUITE))).toBe(false);
    expect(exitCode).toBe(0);
    expect(out).toContain("was unreadable; the whole declared set runs");
    expect(out).not.toContain("whole battery");
  });
});

describe("TC-SELECT-004 both sets empty says nothing selected and never a pass", () => {
  test("the explicit sentence, exit 0, and no zero-test success wording", async () => {
    const { exitCode, out, calls } = await runSelective({
      changed: pathList("docs-only.txt"),
      map: fixtureText(MAP("docs-only.yaml")),
      steps: [{ code: 0, suites: [] }],
    });
    expect(calls.length).toBe(1);
    expect(calls[0]?.length).toBeGreaterThan(1);
    expect(exitCode).toBe(0);
    expect(out).toContain("nothing selected");
    expect(out).not.toContain("passed");
    expect(out).not.toContain("green");
    expect(out).not.toContain("0 failed");
    expect(calls[1]).toBeUndefined();
  });
});

describe("TC-SELECT-005 all five fail-open conditions run the whole battery", () => {
  type Arm = {
    readonly name: string;
    readonly changed: readonly string[];
    readonly map?: string | undefined;
    readonly git?: GitReader;
    readonly subject: string;
  };

  const arms: readonly Arm[] = [
    {
      name: "unplaced-path",
      changed: pathList("fixture-only.txt"),
      map: fixtureText(MAP("valid.yaml")),
      subject: "tests/fixtures/gate/data/example.json",
    },
    {
      name: "absent-map",
      changed: ["doc/example.md"],
      map: undefined,
      subject: DATA_FILE_RELATIVE,
    },
    {
      name: "unparseable-map",
      changed: ["doc/example.md"],
      map: fixtureText(MAP("unparseable.yaml")),
      subject: DATA_FILE_RELATIVE,
    },
    {
      name: "unknown-version",
      changed: ["doc/example.md"],
      map: fixtureText(MAP("unknown-version.yaml")),
      subject: "2",
    },
    {
      name: "unresolvable-base",
      changed: [],
      git: failingGit,
      subject: BASE,
    },
  ];

  test("each condition prints a distinct reason and runs the whole battery", async () => {
    const reasons: string[] = [];
    for (const arm of arms) {
      const { exitCode, out, calls } = await runSelective({
        changed: arm.changed,
        map: arm.map,
        ...(arm.git === undefined ? {} : { git: arm.git }),
        steps: [{ code: 3 }],
      });
      expect(calls.length, arm.name).toBe(3);
      expect(calls[0], arm.name).toEqual([
        "test",
        `--parallel=${DEFAULT_TEST_PARALLEL_WORKERS}`,
        `${TIMING_FLAGS[0]}=${TIMING_PATH_RELATIVE}`,
        TIMING_FLAGS[1],
        ...IGNORE_ARGUMENTS,
      ]);
      expect(calls[1], arm.name).toEqual([
        "test",
        "--max-concurrency=1",
        `${TIMING_FLAGS[0]}=${TIMING_PATH_RELATIVE}`,
        TIMING_FLAGS[1],
        ...PARALLEL_ISOLATED_SUITES,
      ]);
      expect(calls[1], arm.name).not.toContain("--parallel");
      expect(calls[2], arm.name).toEqual([
        "test",
        "--max-concurrency=1",
        `${TIMING_FLAGS[0]}=${TIMING_PATH_RELATIVE}`,
        TIMING_FLAGS[1],
        ...WALL_CLOCK_BUDGET_SUITES,
      ]);
      expect(calls[2], arm.name).not.toContain("--parallel");
      expect(calls[0], arm.name).not.toContain(`--changed=${BASE}`);
      expect(exitCode, arm.name).toBe(3);
      const reason = out.split("\n").find((line) => line.startsWith("whole battery will run: "));
      expect(reason, arm.name).toBeDefined();
      expect(reason ?? "", arm.name).toContain(arm.subject);
      reasons.push(reason ?? "");
    }
    expect(new Set(reasons).size).toBe(5);
    expect(FAIL_OPEN_CONDITIONS.length).toBe(5);
    expect([...FAIL_OPEN_CONDITIONS].sort()).toEqual([
      "absent-map",
      "unknown-version",
      "unparseable-map",
      "unplaced-path",
      "unresolvable-base",
    ]);
    expect(arms.map((arm) => arm.name)).toEqual([...FAIL_OPEN_CONDITIONS]);
  });
});

describe("TC-SELECT-006 the selective path aggregates codes across its children", () => {
  const combos: ReadonlyArray<{ readonly stepOne: number; readonly stepTwo: number }> = [
    { stepOne: 0, stepTwo: 0 },
    { stepOne: 0, stepTwo: 1 },
    { stepOne: 1, stepTwo: 0 },
    { stepOne: 1, stepTwo: 1 },
  ];

  test("a non-zero child makes the aggregate non-zero across the selective children", async () => {
    for (const combo of combos) {
      const { exitCode, calls } = await runSelective({
        changed: ["packages/core/src/example.ts"],
        map: fixtureText(MAP("valid.yaml")),
        steps: [{ code: combo.stepOne, suites: ["tests/structure"] }, { code: combo.stepTwo }],
      });
      expect(calls.length, `${combo.stepOne}/${combo.stepTwo}`).toBe(2);
      expect(
        calls.some(
          (call) =>
            call.includes(DAEMON_LATENCY_SUITE) || call.includes(PROJECTS_PERFORMANCE_SUITE),
        ),
        `${combo.stepOne}/${combo.stepTwo}`,
      ).toBe(false);
      if (combo.stepOne === 0 && combo.stepTwo === 0) expect(exitCode).toBe(0);
      else expect(exitCode).not.toBe(0);
    }
  });

  test("a step-1 failure still runs step 2 and the counts reflect it", async () => {
    const { exitCode, out, calls } = await runSelective({
      changed: ["packages/core/src/example.ts"],
      map: fixtureText(MAP("valid.yaml")),
      steps: [{ code: 1, suites: ["tests/structure"] }, { code: 0 }],
    });
    expect(calls.length).toBe(2);
    expect(calls[1]).toEqual([
      "test",
      `--parallel=${DEFAULT_TEST_PARALLEL_WORKERS}`,
      ...IGNORE_ARGUMENTS,
      "tests/behaviour",
      "tests/boundaries",
    ]);
    expect(calls.some((call) => call.includes(DAEMON_LATENCY_SUITE))).toBe(false);
    expect(calls.some((call) => call.includes(PROJECTS_PERFORMANCE_SUITE))).toBe(false);
    expect(exitCode).toBe(1);
    expect(out).toContain("executed via --changed (1)");
    expect(out).toContain("declared remainder (2)");
  });

  test("the affected set is named as a subset and the full gate is named", async () => {
    const { out } = await runSelective({
      changed: ["packages/core/src/example.ts"],
      map: fixtureText(MAP("valid.yaml")),
      steps: [{ code: 1, suites: ["tests/structure"] }, { code: 0 }],
    });
    expect(out).toContain("affected set only");
    expect(out).toContain("the full pnpm check is the gate");
    expect(out).not.toContain("all tests passed");
  });

  test("the scripted red child's timing document is still rendered", async () => {
    const { out } = await runSelective({
      changed: ["packages/core/src/example.ts"],
      map: fixtureText(MAP("valid.yaml")),
      steps: [{ code: 1, suites: ["tests/structure"] }, { code: 0 }],
    });
    expect(countLine(out, "Per-file test durations")).toBe(1);
    expect(out).toContain("this run: 1 file");
  });
});

describe("a flag-like --base value is refused before any child", () => {
  test("exit 2 with a diagnostic and zero invocations", async () => {
    const root = mkScratch();
    try {
      const calls: string[][] = [];
      const diagnostics: string[] = [];
      const outcome = await runAffected({
        base: "--not-a-ref",
        root,
        git: scriptedGit({ committed: ["doc/example.md"] }),
        loadMap: loadMapOf(fixtureText(MAP("valid.yaml"))),
        childRunner: scriptedChild([{ code: 0 }], calls),
        write: () => undefined,
        writeDiagnostic: (line) => diagnostics.push(line),
      });
      expect(outcome.exitCode).toBe(2);
      expect(calls.length).toBe(0);
      expect(diagnostics.join("\n")).toContain("--not-a-ref");
      expect(diagnostics.join("\n")).toContain("not a usable base reference");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("the selector never spawns an empty-argument child", () => {
  test("the both-empty arm invokes only the flagged step-1 child", async () => {
    const { calls } = await runSelective({
      changed: pathList("docs-only.txt"),
      map: fixtureText(MAP("docs-only.yaml")),
      steps: [{ code: 0, suites: [] }],
    });
    expect(calls.length).toBe(1);
    expect(calls[0]).toContain(`--changed=${BASE}`);
  });
});

describe("GH-639 run-affected default parallel workers and isolated suites", () => {
  const parallelTokens = (call: readonly string[]): string[] =>
    call.filter((token) => token === "--parallel" || token.startsWith("--parallel="));

  test("both non-final children carry exactly one --parallel=2 unless a caller override replaces it once", async () => {
    const defaults = await runSelective({
      changed: ["packages/core/src/example.ts"],
      map: fixtureText(MAP("valid.yaml")),
      steps: [{ code: 0, suites: ["tests/structure"] }, { code: 0 }],
    });
    expect(parallelTokens(defaults.calls[0] ?? [])).toEqual([
      `--parallel=${DEFAULT_TEST_PARALLEL_WORKERS}`,
    ]);
    expect(parallelTokens(defaults.calls[1] ?? [])).toEqual([
      `--parallel=${DEFAULT_TEST_PARALLEL_WORKERS}`,
    ]);
    expect(parallelTokens(defaults.calls[2] ?? [])).toEqual([]);

    for (const override of ["--parallel=3", "--parallel"]) {
      const overridden = await runSelective({
        changed: ["packages/core/src/example.ts"],
        map: fixtureText(MAP("valid.yaml")),
        steps: [{ code: 0, suites: ["tests/structure"] }, { code: 0 }],
        arguments: [override],
      });
      expect(parallelTokens(overridden.calls[0] ?? []), override).toEqual([override]);
      expect(parallelTokens(overridden.calls[1] ?? []), override).toEqual([override]);
      expect(overridden.calls.length, override).toBe(2);
    }
  });

  test("selected isolated suites are excluded from the step children and run serially between step two and the final child", async () => {
    const custom = ["tests/checks/planted-a.test.ts", "tests/checks/planted-b.test.ts"];
    const root = mkScratch();
    try {
      const calls: string[][] = [];
      const existsCalls: string[] = [];
      const outcome = await runAffected({
        base: BASE,
        root,
        arguments: ["--parallel=2"],
        isolatedSuites: custom,
        git: scriptedGit({ committed: ["scripts/checks/example.ts"] }),
        loadMap: loadMapOf(fixtureText(MAP("valid.yaml"))),
        pathExists: (suite) => {
          existsCalls.push(suite);
          return true;
        },
        childRunner: scriptedChild([{ code: 0 }, { code: 0 }, { code: 0 }], calls),
        write: () => undefined,
        writeDiagnostic: () => undefined,
      });
      expect(outcome.exitCode).toBe(0);
      expect(calls.length).toBe(3);
      expect(parallelTokens(calls[0] ?? [])).toEqual(["--parallel=2"]);
      expect(parallelTokens(calls[1] ?? [])).toEqual(["--parallel=2"]);
      for (const suite of custom) {
        expect(calls[0]).toContain(`${PATH_IGNORE_PATTERNS_FLAG}=${suite}`);
        expect(calls[1]).toContain(`${PATH_IGNORE_PATTERNS_FLAG}=${suite}`);
      }
      expect(calls[1]).toContain("tests/checks");
      expect(calls[2]).toEqual([
        "test",
        "--max-concurrency=1",
        `${TIMING_FLAGS[0]}=${AFFECTED_TIMING_PATH_RELATIVE}`,
        TIMING_FLAGS[1],
        ...custom,
      ]);
      expect(parallelTokens(calls[2] ?? [])).toEqual([]);
      expect(existsCalls).toEqual(custom);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("a missing selected isolated suite refuses non-zero naming it before the isolated child", async () => {
    const custom = ["tests/checks/planted-a.test.ts", "tests/checks/planted-missing.test.ts"];
    const missing = "tests/checks/planted-missing.test.ts";
    const root = mkScratch();
    try {
      const calls: string[][] = [];
      const diagnostics: string[] = [];
      const outcome = await runAffected({
        base: BASE,
        root,
        isolatedSuites: custom,
        git: scriptedGit({ committed: ["scripts/checks/example.ts"] }),
        loadMap: loadMapOf(fixtureText(MAP("valid.yaml"))),
        pathExists: (suite) => suite !== missing,
        childRunner: scriptedChild([{ code: 0 }, { code: 0 }], calls),
        write: () => undefined,
        writeDiagnostic: (line) => diagnostics.push(line),
      });
      expect(calls.length).toBe(2);
      expect(outcome.exitCode).toBe(2);
      expect(diagnostics.join("\n")).toContain(missing);
      expect(calls.some((call) => call.includes("--max-concurrency=1"))).toBe(false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
