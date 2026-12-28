/**
 * TC-RUN-001..008 — the `run` wrapper and the standalone `render` entry.
 *
 * Every child is an injected seam that writes a committed fixture document; the
 * explicit-isolated case spawns the real wrapper once against a hermetic
 * fixture repository, and every real directory is a `mkdtemp` root beneath the
 * repository scratch root `tmp/tmpdir/`.
 */
import { describe, expect, test } from "bun:test";
import { spawn, spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { resourceAccountingFilePath } from "../../packages/adapters/src/host/index";
import { resolveBrandIdentity } from "../../packages/core/src/branding/index";
import {
  type HarnessSpawnRunner,
  RESOURCE_SAMPLE_SCHEMA_ID,
  RESOURCE_SPAN_SCHEMA_ID,
  type ResourceSpanRecord,
} from "../../packages/core/src/contracts/index";
import {
  buildResourceSampleRecord,
  buildResourceSpanRecord,
  joinResourceSamples,
} from "../../packages/core/src/domain/resources";
import {
  AFFECTED_TIMING_PATH_RELATIVE,
  BUNFIG_IGNORE_PATTERNS,
  batteryIgnorePatterns,
  type ChildRunner,
  DATA_FILE_RELATIVE,
  DEDICATED_CI_ONLY_SUITES,
  DEFAULT_TEST_PARALLEL_WORKERS,
  EMPTY_TIMING_DOCUMENT,
  PARALLEL_ISOLATED_SUITES,
  PATH_IGNORE_PATTERNS_FLAG,
  renderBattery,
  runAffected,
  runBattery,
  TIMING_FLAGS,
  TIMING_PATH_RELATIVE,
  WALL_CLOCK_BUDGET_SUITES,
  wallClockIgnorePatterns,
} from "../../scripts/gate/battery-durations";
import { resolveProductionStateRoot } from "../../scripts/gate/resource-spans";
import { createReleaseRepo } from "../checks/changeset-support";
import { childGreen } from "../fixtures/gate/scripts/child-green";
import { childRed } from "../fixtures/gate/scripts/child-red";
import { childWritesFixture } from "../fixtures/gate/scripts/child-writes-fixture";
import { childWritesGarbage } from "../fixtures/gate/scripts/child-writes-garbage";
import {
  createVerifyGatesProductionHarness,
  VG_PROD_REF,
} from "../fixtures/verify-gates/production-composition";
import { GH664_RECORDED_OUTCOME as GH664_OUTCOME } from "../structure/build-artifact-entry-support";

const ROOT = process.cwd();
const IGNORE_ARGUMENTS = batteryIgnorePatterns().map(
  (pattern) => `${PATH_IGNORE_PATTERNS_FLAG}=${pattern}`,
);
const TWELVE = "tests/fixtures/gate/timings/twelve-files.json";
const THREE = "tests/fixtures/gate/timings/three-files.json";
const STALE = "tests/fixtures/gate/timings/stale-seed.json";
const NO_BUDGET = "tests/fixtures/gate/maps/no-budget.yaml";
const DECLARED_BUDGET = 300000;
const DECLARED_MAP = "version: 1\nbudgetMs: 300000\nentries: []\n";

const fixtureText = (relativePath: string): string =>
  readFileSync(join(ROOT, relativePath), "utf8");

const loadMapOf =
  (text: string | undefined) =>
  (path: string): string | undefined =>
    path === DATA_FILE_RELATIVE ? text : undefined;

const scratchRoot = (): string => mkdtempSync(join(ROOT, "tmp/tmpdir/gate-424-run-"));

const listFiles = (root: string): string[] => {
  const found: string[] = [];
  const walk = (directory: string): void => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const absolute = join(directory, entry.name);
      const shown = relative(root, absolute);
      if (entry.isDirectory()) {
        found.push(`${shown}/`);
        walk(absolute);
      } else {
        found.push(shown);
      }
    }
  };
  walk(root);
  return found.sort();
};

const recording =
  (calls: string[][], delegate: ChildRunner): ChildRunner =>
  (input) => {
    calls.push([...input.arguments]);
    return delegate(input);
  };

const mainRows = (table: string): string[][] => {
  const rows: string[][] = [];
  for (const line of table.split("\n")) {
    if (line.trim().length === 0) break;
    const cells = line.trim().split(/\s{2,}/);
    if (cells.length === 4 && /^\d+$/.test(cells[0] ?? "")) rows.push(cells);
  }
  return rows;
};

describe("TC-RUN-001 the scratch file is truncated before the child runs", () => {
  test("a seeded stale row cannot survive, and the child observes the canonical empty document", async () => {
    const root = scratchRoot();
    try {
      const timingAbsolute = resolve(root, TIMING_PATH_RELATIVE);
      mkdirSync(join(root, "tmp", "tmpdir"), { recursive: true });
      const observed: string[] = [];
      const child: ChildRunner = (input) => {
        const at = resolve(input.root, input.timingPath);
        observed.push(readFileSync(at, "utf8"));
        writeFileSync(at, fixtureText(THREE), "utf8");
        return { code: 0 };
      };
      writeFileSync(timingAbsolute, fixtureText(STALE), "utf8");
      const lines: string[] = [];
      const outcome = await runBattery({
        root,
        pathExists: () => true,
        childRunner: child,
        loadMap: loadMapOf(DECLARED_MAP),
        write: (line) => lines.push(line),
        writeDiagnostic: () => undefined,
      });
      expect(observed[0]).toBe(EMPTY_TIMING_DOCUMENT);
      expect(observed[0]).not.toContain("ghost");
      expect(outcome.exitCode).toBe(0);
      const table = lines.join("\n");
      expect(table).not.toContain("ghost");
      expect(table).toContain("tests/behaviour/example-a.test.ts");
      expect(outcome.childArguments[0]).toBe("test");
      expect(outcome.childArguments[1]).toBe(`--parallel=${DEFAULT_TEST_PARALLEL_WORKERS}`);
      expect(outcome.childArguments[2]).toBe(`${TIMING_FLAGS[0]}=${TIMING_PATH_RELATIVE}`);
      expect(outcome.childArguments[3]).toBe(TIMING_FLAGS[1]);
      expect(listFiles(root)).toEqual([
        "tmp/",
        "tmp/tmpdir/",
        "tmp/tmpdir/gate-battery-timings.json",
      ]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);
});

describe("TC-RUN-002 the main child, wrapper-owned timing flags, forwarded positionals", () => {
  test("no extra arguments means the main child and the final serial child with the declared arguments", async () => {
    const root = scratchRoot();
    try {
      const calls: string[][] = [];
      const outcome = await runBattery({
        root,
        pathExists: () => true,
        childRunner: recording(calls, childGreen(fixtureText(THREE))),
        loadMap: loadMapOf(DECLARED_MAP),
        write: () => undefined,
        writeDiagnostic: () => undefined,
      });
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
      expect(calls[2]).toEqual([
        "test",
        "--max-concurrency=1",
        `${TIMING_FLAGS[0]}=${TIMING_PATH_RELATIVE}`,
        TIMING_FLAGS[1],
        ...WALL_CLOCK_BUDGET_SUITES,
      ]);
      expect(outcome.exitCode).toBe(0);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);

  test("a positional filter is forwarded after the wrapper's flags", async () => {
    const root = scratchRoot();
    try {
      const calls: string[][] = [];
      await runBattery({
        root,
        pathExists: () => true,
        arguments: ["tests/behaviour/example-a.test.ts"],
        childRunner: recording(calls, childGreen(fixtureText(THREE))),
        loadMap: loadMapOf(DECLARED_MAP),
        write: () => undefined,
        writeDiagnostic: () => undefined,
      });
      expect(calls.length).toBe(2);
      expect(calls[0]?.at(-1)).toBe("tests/behaviour/example-a.test.ts");
      expect(calls[0]?.slice(1, 4)).toEqual([
        `--parallel=${DEFAULT_TEST_PARALLEL_WORKERS}`,
        `${TIMING_FLAGS[0]}=${TIMING_PATH_RELATIVE}`,
        TIMING_FLAGS[1],
      ]);
      expect(calls[1]).toEqual([
        "test",
        "--max-concurrency=1",
        `${TIMING_FLAGS[0]}=${TIMING_PATH_RELATIVE}`,
        TIMING_FLAGS[1],
        ...WALL_CLOCK_BUDGET_SUITES,
      ]);
      expect(calls[1]).not.toContain("tests/behaviour/example-a.test.ts");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);

  test("a caller-supplied timing flag is refused before the spawn", async () => {
    for (const supplied of [
      "--timings=elsewhere.json",
      "--update-timings",
      "--changed=refs/heads/example-base",
      "--filter=x",
      "--passWithNoTests",
      "--bail",
      "--shard",
      "--shard=1/2",
    ]) {
      const root = scratchRoot();
      try {
        const calls: string[][] = [];
        const diagnostics: string[] = [];
        const outcome = await runBattery({
          root,
          pathExists: () => true,
          arguments: [supplied],
          childRunner: recording(calls, childGreen(fixtureText(THREE))),
          loadMap: loadMapOf(DECLARED_MAP),
          write: () => undefined,
          writeDiagnostic: (line) => diagnostics.push(line),
        });
        expect(calls.length, supplied).toBe(0);
        expect(outcome.exitCode, supplied).not.toBe(0);
        expect(diagnostics.join("\n"), supplied).toContain(supplied.split("=")[0] ?? supplied);
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    }
  }, 30_000);

  test("the child never sees a bypass flag and the wrapper adds no shell", async () => {
    const root = scratchRoot();
    try {
      const calls: string[][] = [];
      await runBattery({
        root,
        pathExists: () => true,
        childRunner: recording(calls, childGreen(fixtureText(THREE))),
        loadMap: loadMapOf(DECLARED_MAP),
        write: () => undefined,
        writeDiagnostic: () => undefined,
      });
      const joined = calls.flat().join(" ");
      for (const token of ["--passWithNoTests", "--filter", "--bail", "--shard", "||", ";"]) {
        expect(joined).not.toContain(token);
      }
      expect(
        calls.map((call) => call.filter((token) => token.startsWith("--timings")).length),
      ).toEqual([1, 1, 1]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);
});

describe("TC-RUN-003/004 the table prints on green and red with the child's code", () => {
  test("a green child stays green and its table carries the declared target", async () => {
    const root = scratchRoot();
    try {
      const events: string[] = [];
      const child: ChildRunner = (input) => {
        events.push("child");
        const result = childGreen(fixtureText(TWELVE))(input);
        events.push("child-done");
        return result;
      };
      const lines: string[] = [];
      const outcome = await runBattery({
        root,
        pathExists: () => true,
        childRunner: child,
        loadMap: loadMapOf(DECLARED_MAP),
        write: (line) => {
          lines.push(line);
          events.push("out");
        },
        writeDiagnostic: () => undefined,
      });
      expect(outcome.exitCode).toBe(0);
      const table = outcome.table ?? "";
      const rows = mainRows(table);
      expect(rows.length).toBe(12);
      const files = JSON.parse(fixtureText(TWELVE)) as { files: Record<string, number> };
      for (const row of rows) {
        const raw = files.files[row[1] ?? ""] ?? -1;
        expect(row[3], row[1]).toBe(raw > DECLARED_BUDGET ? "over" : "ok");
      }
      expect(table).toContain("target = 5.0m");
      expect(table).toContain("Ten slowest");
      expect(table).not.toContain("target unset");
      expect(lines.filter((line) => line.startsWith("Per-file test durations")).length).toBe(1);
      expect(events.indexOf("child-done")).toBeLessThan(events.indexOf("out"));
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);

  test("a red child keeps its non-zero code and still prints the table", async () => {
    const root = scratchRoot();
    try {
      const red = await runBattery({
        root,
        pathExists: () => true,
        childRunner: childRed(fixtureText(TWELVE)),
        loadMap: loadMapOf(DECLARED_MAP),
        write: () => undefined,
        writeDiagnostic: () => undefined,
      });
      expect(red.exitCode).toBe(1);
      expect(red.table).toContain("target = 5.0m");
      expect(mainRows(red.table ?? "").length).toBe(12);
      expect(red.table).not.toContain("target unset");

      const other: ChildRunner = (input) => {
        childGreen(fixtureText(TWELVE))(input);
        return { code: 2 };
      };
      const two = await runBattery({
        root,
        pathExists: () => true,
        childRunner: other,
        loadMap: loadMapOf(DECLARED_MAP),
        write: () => undefined,
        writeDiagnostic: () => undefined,
      });
      expect(two.exitCode).toBe(2);
      expect(two.table).not.toContain("passed");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);
});

describe("TC-RUN-005 a pre-spawn failure exits 2 and prints no table", () => {
  test("a failed directory setup fails closed", async () => {
    const root = scratchRoot();
    try {
      let calls = 0;
      const diagnostics: string[] = [];
      const lines: string[] = [];
      const outcome = await runBattery({
        root,
        pathExists: () => true,
        childRunner: () => {
          calls += 1;
          return { code: 0 };
        },
        ensureDirectory: () => {
          throw new Error("permission denied");
        },
        loadMap: loadMapOf(DECLARED_MAP),
        write: (line) => lines.push(line),
        writeDiagnostic: (line) => diagnostics.push(line),
      });
      expect(outcome.exitCode).toBe(2);
      expect(calls).toBe(0);
      expect(diagnostics.join("\n")).toContain(TIMING_PATH_RELATIVE);
      expect(diagnostics.join("\n")).toContain("could not prepare");
      expect(lines.join("\n")).not.toContain("Per-file test durations");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);
});

describe("TC-RUN-006 a broken report never hides or invents a verdict", () => {
  test("a green child with an unrenderable file keeps 0 and prints a loud diagnostic", async () => {
    const root = scratchRoot();
    try {
      const diagnostics: string[] = [];
      const lines: string[] = [];
      const outcome = await runBattery({
        root,
        pathExists: () => true,
        childRunner: childWritesGarbage,
        loadMap: loadMapOf(DECLARED_MAP),
        write: (line) => lines.push(line),
        writeDiagnostic: (line) => diagnostics.push(line),
      });
      expect(outcome.exitCode).toBe(0);
      expect(diagnostics.join("\n")).toContain("report unavailable");
      expect(diagnostics.join("\n")).toContain("not valid JSON");
      expect(lines.join("\n")).not.toContain("Per-file test durations");
      expect(lines.join("\n")).not.toContain("0 files");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);

  test("the red counterpart keeps its non-zero code", async () => {
    const root = scratchRoot();
    try {
      const redGarbage: ChildRunner = (input) => {
        const result = childWritesGarbage(input);
        return { code: result.code === 0 ? 1 : result.code };
      };
      const outcome = await runBattery({
        root,
        pathExists: () => true,
        childRunner: redGarbage,
        loadMap: loadMapOf(DECLARED_MAP),
        write: () => undefined,
        writeDiagnostic: () => undefined,
      });
      expect(outcome.exitCode).toBe(1);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);
});

describe("TC-RUN-007 the scratch parent is created and stays under tmp/", () => {
  test("a fresh root gains tmp/tmpdir, a second run is idempotent, and nothing escapes it", async () => {
    const root = scratchRoot();
    try {
      expect(existsSync(join(root, "tmp"))).toBe(false);
      const first = await runBattery({
        root,
        pathExists: () => true,
        childRunner: childGreen(fixtureText(THREE)),
        loadMap: loadMapOf(DECLARED_MAP),
        write: () => undefined,
        writeDiagnostic: () => undefined,
      });
      expect(first.exitCode).toBe(0);
      expect(existsSync(join(root, "tmp", "tmpdir"))).toBe(true);
      expect(existsSync(join(root, TIMING_PATH_RELATIVE))).toBe(true);
      const second = await runBattery({
        root,
        pathExists: () => true,
        childRunner: childGreen(fixtureText(THREE)),
        loadMap: loadMapOf(DECLARED_MAP),
        write: () => undefined,
        writeDiagnostic: () => undefined,
      });
      expect(second.exitCode).toBe(0);
      const timingAbsolute = resolve(root, TIMING_PATH_RELATIVE);
      expect(timingAbsolute.startsWith(`${resolve(root, "tmp")}${sep}`)).toBe(true);
      expect(timingAbsolute.includes("..")).toBe(false);
      expect(listFiles(root)).toEqual([
        "tmp/",
        "tmp/tmpdir/",
        "tmp/tmpdir/gate-battery-timings.json",
      ]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);
});

describe("TC-RUN-008 run/render without the map or without budgetMs", () => {
  test("an absent map renders the whole table with `target unset`, one naming line, and the child's code", async () => {
    const root = scratchRoot();
    try {
      const lines: string[] = [];
      const outcome = await runBattery({
        root,
        pathExists: () => true,
        childRunner: childGreen(fixtureText(TWELVE)),
        loadMap: () => undefined,
        write: (line) => lines.push(line),
        writeDiagnostic: () => undefined,
      });
      expect(outcome.exitCode).toBe(0);
      const table = outcome.table ?? "";
      expect(table).toContain("Per-file test durations");
      expect(table).toContain("this run: 12 files");
      expect(table).toContain("Ten slowest");
      expect(table.split("\n").filter((line) => line === "target unset").length).toBe(1);
      expect(mainRows(table).some((row) => row[3] === "over")).toBe(false);
      const naming = lines.filter((line) => line.includes(DATA_FILE_RELATIVE));
      expect(naming.length).toBe(1);
      expect(naming[0]).toContain("budgetMs");
      expect(naming[0]).not.toContain("target unset");
      expect(table).not.toContain("target =");
      expect(listFiles(root)).toEqual([
        "tmp/",
        "tmp/tmpdir/",
        "tmp/tmpdir/gate-battery-timings.json",
      ]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);

  test("the unset row sequence equals the measured-budget arm's sequence", async () => {
    const root = scratchRoot();
    try {
      const unset = await runBattery({
        root,
        pathExists: () => true,
        childRunner: childGreen(fixtureText(TWELVE)),
        loadMap: () => undefined,
        write: () => undefined,
        writeDiagnostic: () => undefined,
      });
      const measured = await runBattery({
        root,
        pathExists: () => true,
        childRunner: childGreen(fixtureText(TWELVE)),
        loadMap: loadMapOf(DECLARED_MAP),
        write: () => undefined,
        writeDiagnostic: () => undefined,
      });
      const sequence = (table: string): string[][] =>
        mainRows(table).map((row) => [row[0] ?? "", row[1] ?? "", row[2] ?? ""]);
      expect(sequence(unset.table ?? "")).toEqual(sequence(measured.table ?? ""));
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);

  test("a red child without a map keeps its code and the same unset table plus naming line", async () => {
    const root = scratchRoot();
    try {
      const red = await runBattery({
        root,
        pathExists: () => true,
        childRunner: childRed(fixtureText(TWELVE)),
        loadMap: () => undefined,
        write: () => undefined,
        writeDiagnostic: () => undefined,
      });
      expect(red.exitCode).toBe(1);
      expect(red.table).toContain("target unset");
      expect(red.table).toContain("Ten slowest");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);

  test("a valid map without budgetMs renders identically to the absent map", async () => {
    const root = scratchRoot();
    try {
      const armA: string[] = [];
      await runBattery({
        root,
        pathExists: () => true,
        childRunner: childGreen(fixtureText(TWELVE)),
        loadMap: () => undefined,
        write: (line) => armA.push(line),
        writeDiagnostic: () => undefined,
      });
      const armB: string[] = [];
      const outcome = await runBattery({
        root,
        pathExists: () => true,
        childRunner: childGreen(fixtureText(TWELVE)),
        loadMap: loadMapOf(fixtureText(NO_BUDGET)),
        write: (line) => armB.push(line),
        writeDiagnostic: () => undefined,
      });
      expect(outcome.exitCode).toBe(0);
      expect(armB.join("\n")).toBe(armA.join("\n"));
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);

  test("render over the same timing file is byte-identical to the run table and exits 0", async () => {
    const root = scratchRoot();
    try {
      const run = await runBattery({
        root,
        pathExists: () => true,
        childRunner: childGreen(fixtureText(TWELVE)),
        loadMap: () => undefined,
        write: () => undefined,
        writeDiagnostic: () => undefined,
      });
      const rendered: string[] = [];
      const code = renderBattery({
        root,
        loadMap: () => undefined,
        readTimingText: () => fixtureText(TWELVE),
        write: (line) => rendered.push(line),
        writeDiagnostic: () => undefined,
      });
      expect(code).toBe(0);
      expect(rendered[0]).toBe(run.table ?? "");
      expect(rendered.filter((line) => line.includes(DATA_FILE_RELATIVE)).length).toBe(1);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);

  test("the phase-4 measurement state is executable: no map still yields a table", async () => {
    const root = scratchRoot();
    try {
      const lines: string[] = [];
      const outcome = await runBattery({
        root,
        pathExists: () => true,
        childRunner: childGreen(fixtureText(TWELVE)),
        loadMap: () => undefined,
        write: (line) => lines.push(line),
        writeDiagnostic: () => undefined,
      });
      expect(outcome.exitCode).toBe(0);
      expect(outcome.table).toBeDefined();
      expect(lines.length).toBeGreaterThan(0);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);
});

describe("the scripted fixture children are usable through the seam", () => {
  test("childWritesFixture writes the three-row fixture and exits 1", async () => {
    const root = scratchRoot();
    try {
      const outcome = await runBattery({
        root,
        pathExists: () => true,
        childRunner: childWritesFixture,
        loadMap: loadMapOf(DECLARED_MAP),
        write: () => undefined,
        writeDiagnostic: () => undefined,
      });
      expect(outcome.exitCode).toBe(1);
      expect(outcome.table).toContain("this run: 3 files");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);
});

describe("GH-615 the declared wall-clock budget suites run in one final serial child", () => {
  const mergeTiming = (
    rootPath: string,
    timingPath: string,
    files: Record<string, number>,
  ): void => {
    const absolute = resolve(rootPath, timingPath);
    mkdirSync(join(rootPath, "tmp", "tmpdir"), { recursive: true });
    let existing: Record<string, number> = {};
    if (existsSync(absolute)) {
      const parsed = JSON.parse(readFileSync(absolute, "utf8")) as {
        files?: Record<string, number>;
      };
      existing = parsed.files ?? {};
    }
    writeFileSync(
      absolute,
      JSON.stringify({ version: 1, files: { ...existing, ...files } }),
      "utf8",
    );
  };

  test("TC-01 declared list, main exclusions, one pre-check before any child, final serial child, merged timing report and declared order", async () => {
    const root = scratchRoot();
    try {
      expect(WALL_CLOCK_BUDGET_SUITES).toEqual([
        "tests/conformance/dispatch/dispatch-parity-battery.test.ts",
      ]);
      expect(DEDICATED_CI_ONLY_SUITES).toEqual([
        "tests/behaviour/daemon-foreground-stop-latency.test.ts",
        "tests/behaviour/projects-performance.test.ts",
      ]);
      expect(WALL_CLOCK_BUDGET_SUITES).not.toContain("tests/behaviour/state-fence-wait.test.ts");
      expect(BUNFIG_IGNORE_PATTERNS).toEqual(["tmp/**", "node_modules/**", "**/dist/**"]);
      expect(wallClockIgnorePatterns()).toEqual([
        ...BUNFIG_IGNORE_PATTERNS,
        ...WALL_CLOCK_BUDGET_SUITES,
        ...DEDICATED_CI_ONLY_SUITES,
      ]);
      expect(batteryIgnorePatterns()).toEqual([
        ...BUNFIG_IGNORE_PATTERNS,
        ...WALL_CLOCK_BUDGET_SUITES,
        ...DEDICATED_CI_ONLY_SUITES,
        ...PARALLEL_ISOLATED_SUITES,
      ]);
      expect(
        batteryIgnorePatterns().slice(
          BUNFIG_IGNORE_PATTERNS.length,
          -PARALLEL_ISOLATED_SUITES.length,
        ),
      ).toEqual([...WALL_CLOCK_BUDGET_SUITES, ...DEDICATED_CI_ONLY_SUITES]);

      const calls: string[][] = [];
      const events: string[] = [];
      const existsCalls: string[] = [];
      const lines: string[] = [];
      let preChecks = 0;
      const child: ChildRunner = (input) => {
        events.push(`child-${String(calls.length)}`);
        calls.push([...input.arguments]);
        if (calls.length === 1) {
          mergeTiming(input.root, input.timingPath, {
            "tests/behaviour/main-only.test.ts": 1200,
          });
        } else if (calls.length === 2) {
          mergeTiming(input.root, input.timingPath, {
            "tests/checks/privacy-release.test.ts": 2400,
          });
        } else {
          mergeTiming(input.root, input.timingPath, {
            "tests/behaviour/daemon-foreground-stop-latency.test.ts": 3000,
          });
        }
        return { code: 0 };
      };
      const outcome = await runBattery({
        root,
        pathExists: (suite) => {
          existsCalls.push(suite);
          events.push(`exists-${String(existsCalls.length)}`);
          return true;
        },
        preCheck: () => {
          preChecks += 1;
          events.push("precheck");
          return { verdict: "satisfied", exitCode: 0, message: "satisfied" };
        },
        childRunner: child,
        loadMap: loadMapOf(DECLARED_MAP),
        write: (line) => lines.push(line),
        writeDiagnostic: () => undefined,
      });

      expect(preChecks).toBe(1);
      expect(events[0]).toBe("precheck");
      expect(events.filter((event) => event === "precheck").length).toBe(1);
      expect(calls.length).toBe(3);
      expect(existsCalls).toEqual([...PARALLEL_ISOLATED_SUITES, ...WALL_CLOCK_BUDGET_SUITES]);
      expect(events.indexOf("child-0")).toBeLessThan(events.indexOf("exists-1"));
      expect(events.indexOf(`exists-${String(PARALLEL_ISOLATED_SUITES.length)}`)).toBeLessThan(
        events.indexOf("child-1"),
      );
      expect(events.indexOf("child-1")).toBeLessThan(
        events.indexOf(`exists-${String(PARALLEL_ISOLATED_SUITES.length + 1)}`),
      );
      expect(
        events.indexOf(
          `exists-${String(PARALLEL_ISOLATED_SUITES.length + WALL_CLOCK_BUDGET_SUITES.length)}`,
        ),
      ).toBeLessThan(events.indexOf("child-2"));
      expect(outcome.exitCode).toBe(0);

      const main = calls[0] ?? [];
      expect(main[0]).toBe("test");
      expect(main[1]).toBe(`--parallel=${DEFAULT_TEST_PARALLEL_WORKERS}`);
      expect(main.slice(2, 4)).toEqual([
        `${TIMING_FLAGS[0]}=${TIMING_PATH_RELATIVE}`,
        TIMING_FLAGS[1],
      ]);
      expect(main.filter((token) => token.startsWith("--parallel"))).toEqual([
        `--parallel=${DEFAULT_TEST_PARALLEL_WORKERS}`,
      ]);
      const ignoreTokens = main.filter((token) =>
        token.startsWith(`${PATH_IGNORE_PATTERNS_FLAG}=`),
      );
      expect(ignoreTokens).toHaveLength(
        BUNFIG_IGNORE_PATTERNS.length +
          WALL_CLOCK_BUDGET_SUITES.length +
          DEDICATED_CI_ONLY_SUITES.length +
          PARALLEL_ISOLATED_SUITES.length,
      );
      const ignoreValues = ignoreTokens.map((token) =>
        token.slice(`${PATH_IGNORE_PATTERNS_FLAG}=`.length),
      );
      expect(ignoreValues).toEqual([
        ...BUNFIG_IGNORE_PATTERNS,
        ...WALL_CLOCK_BUDGET_SUITES,
        ...DEDICATED_CI_ONLY_SUITES,
        ...PARALLEL_ISOLATED_SUITES,
      ]);
      for (const value of ignoreValues) {
        expect(value).not.toContain(",");
        expect(value).not.toContain(" ");
      }
      for (const pattern of BUNFIG_IGNORE_PATTERNS) {
        expect(ignoreTokens).toContain(`${PATH_IGNORE_PATTERNS_FLAG}=${pattern}`);
      }
      for (const suite of WALL_CLOCK_BUDGET_SUITES) {
        expect(ignoreTokens).toContain(`${PATH_IGNORE_PATTERNS_FLAG}=${suite}`);
      }
      for (const suite of DEDICATED_CI_ONLY_SUITES) {
        expect(ignoreTokens).toContain(`${PATH_IGNORE_PATTERNS_FLAG}=${suite}`);
      }
      for (const suite of PARALLEL_ISOLATED_SUITES) {
        expect(ignoreTokens).toContain(`${PATH_IGNORE_PATTERNS_FLAG}=${suite}`);
      }
      expect(main).not.toContain("tests/behaviour/state-fence-wait.test.ts");

      const isolated = calls[1] ?? [];
      expect(isolated).toEqual([
        "test",
        "--max-concurrency=1",
        `${TIMING_FLAGS[0]}=${TIMING_PATH_RELATIVE}`,
        TIMING_FLAGS[1],
        ...PARALLEL_ISOLATED_SUITES,
      ]);
      expect(isolated).not.toContain("--parallel");

      const final = calls[2] ?? [];
      expect(final[0]).toBe("test");
      expect(final).toContain("--max-concurrency=1");
      expect(final).not.toContain("--changed");
      expect(final).not.toContain("--parallel");
      const finalPaths = final.filter((token) => token.endsWith(".test.ts"));
      expect(finalPaths).toEqual([...WALL_CLOCK_BUDGET_SUITES]);
      expect(final).toContain(`${TIMING_FLAGS[0]}=${TIMING_PATH_RELATIVE}`);
      expect(final).toContain(TIMING_FLAGS[1]);

      const rows = mainRows(outcome.table ?? "");
      expect(rows.filter((row) => row[1] === "tests/behaviour/main-only.test.ts")).toHaveLength(1);
      expect(rows.filter((row) => row[1] === "tests/checks/privacy-release.test.ts")).toHaveLength(
        1,
      );
      expect(
        rows.filter((row) => row[1] === "tests/behaviour/daemon-foreground-stop-latency.test.ts"),
      ).toHaveLength(1);
      const output = lines.join("\n");
      expect(output).toContain("declared order");
      expect(output).toContain(WALL_CLOCK_BUDGET_SUITES.join(", "));
      expect(output).toContain("not Bun's sorted execution order");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);

  test("the first non-zero child code is the run exit code", async () => {
    const combos: ReadonlyArray<{
      readonly main: number;
      readonly final: number;
      readonly exit: number;
    }> = [
      { main: 0, final: 4, exit: 4 },
      { main: 3, final: 0, exit: 3 },
      { main: 5, final: 6, exit: 5 },
    ];
    for (const combo of combos) {
      const root = scratchRoot();
      try {
        let calls = 0;
        const outcome = await runBattery({
          root,
          pathExists: () => true,
          childRunner: () => {
            calls += 1;
            return { code: calls === 1 ? combo.main : combo.final };
          },
          loadMap: loadMapOf(DECLARED_MAP),
          write: () => undefined,
          writeDiagnostic: () => undefined,
        });
        expect(calls).toBe(3);
        expect(outcome.exitCode, `${String(combo.main)}/${String(combo.final)}`).toBe(combo.exit);
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    }
  }, 30_000);

  test("a missing declared path fails non-zero naming it before the final child spawns; all present spawns it", async () => {
    const missingSuite = "tests/conformance/dispatch/dispatch-parity-battery.test.ts";
    const root = scratchRoot();
    try {
      const calls: string[][] = [];
      let preChecks = 0;
      const outcome = await runBattery({
        root,
        pathExists: (suite) => suite !== missingSuite,
        preCheck: () => {
          preChecks += 1;
          return { verdict: "satisfied", exitCode: 0, message: "" };
        },
        childRunner: recording(calls, () => ({ code: 0 })),
        loadMap: loadMapOf(DECLARED_MAP),
        write: () => undefined,
        writeDiagnostic: () => undefined,
      });
      expect(preChecks).toBe(1);
      expect(calls.length).toBe(2);
      expect(outcome.exitCode).not.toBe(0);
      expect(outcome.diagnostic ?? "").toContain(missingSuite);

      const presentCalls: string[][] = [];
      const present = await runBattery({
        root,
        pathExists: () => true,
        childRunner: recording(presentCalls, () => ({ code: 0 })),
        loadMap: loadMapOf(DECLARED_MAP),
        write: () => undefined,
        writeDiagnostic: () => undefined,
      });
      expect(present.exitCode).toBe(0);
      expect(presentCalls.length).toBe(3);
      expect(presentCalls[2]).toContain("--max-concurrency=1");
      expect((presentCalls[2] ?? []).filter((token) => token.endsWith(".test.ts"))).toEqual([
        ...WALL_CLOCK_BUDGET_SUITES,
      ]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);

  test("affected selection routes the remaining declared wall-clock budget suite to the final serial child", async () => {
    const suite = "tests/conformance/dispatch/dispatch-parity-battery.test.ts";
    const root = scratchRoot();
    try {
      const calls: string[][] = [];
      const outcome = await runAffected({
        base: "refs/heads/example-base",
        root,
        git: (arguments_) => ({
          status: 0,
          stdout: arguments_[2]?.endsWith("...HEAD") ? `${suite}\n` : "",
        }),
        loadMap: loadMapOf("version: 1\nbudgetMs: 300000\nentries: []\n"),
        pathExists: () => true,
        childRunner: (input) => {
          calls.push([...input.arguments]);
          if (calls.length === 1) {
            writeFileSync(resolve(input.root, input.timingPath), EMPTY_TIMING_DOCUMENT, "utf8");
          }
          return { code: 0 };
        },
        write: () => undefined,
        writeDiagnostic: () => undefined,
      });
      expect(outcome.exitCode).toBe(0);
      expect(calls.length).toBe(2);
      const stepOne = calls[0] ?? [];
      expect(stepOne).toContain("--changed=refs/heads/example-base");
      expect(stepOne).toContain(`--parallel=${DEFAULT_TEST_PARALLEL_WORKERS}`);
      const stepOneIgnores = stepOne.filter((token) =>
        token.startsWith(`${PATH_IGNORE_PATTERNS_FLAG}=`),
      );
      expect(stepOneIgnores).toEqual(IGNORE_ARGUMENTS);
      expect(stepOne).toContain(`${PATH_IGNORE_PATTERNS_FLAG}=${suite}`);
      expect(calls[1]).toEqual(["test", "--max-concurrency=1", suite]);
      expect(outcome.remainder).toEqual([suite]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }

    const missingRoot = scratchRoot();
    try {
      const calls: string[][] = [];
      const diagnostics: string[] = [];
      const outcome = await runAffected({
        base: "refs/heads/example-base",
        root: missingRoot,
        git: (arguments_) => ({
          status: 0,
          stdout: arguments_[2]?.endsWith("...HEAD") ? `${suite}\n` : "",
        }),
        loadMap: loadMapOf("version: 1\nbudgetMs: 300000\nentries: []\n"),
        pathExists: (path) => path !== suite,
        childRunner: (input) => {
          calls.push([...input.arguments]);
          writeFileSync(resolve(input.root, input.timingPath), EMPTY_TIMING_DOCUMENT, "utf8");
          return { code: 0 };
        },
        write: () => undefined,
        writeDiagnostic: (line) => diagnostics.push(line),
      });
      expect(calls.length).toBe(1);
      expect(outcome.exitCode).not.toBe(0);
      expect(diagnostics.join("\n")).toContain(suite);
    } finally {
      rmSync(missingRoot, { recursive: true, force: true });
    }
  }, 30_000);

  test("affected selection no longer routes the transferred dedicated-CI-only suites from a directory map suite and keeps the remainder regular", async () => {
    const daemon = "tests/behaviour/daemon-foreground-stop-latency.test.ts";
    const projects = "tests/behaviour/projects-performance.test.ts";
    const mapText =
      'version: 1\nbudgetMs: 300000\nentries:\n  - prefix: "packages/"\n    suites: ["tests/structure", "tests/behaviour", "tests/boundaries"]\n';
    const directories = ["tests/behaviour", "tests/boundaries", "tests/structure"];
    const root = scratchRoot();
    try {
      const calls: string[][] = [];
      const existsCalls: string[] = [];
      const outcome = await runAffected({
        base: "refs/heads/example-base",
        root,
        git: (arguments_) => ({
          status: 0,
          stdout: arguments_[2]?.endsWith("...HEAD") ? "packages/core/src/x.ts\n" : "",
        }),
        loadMap: loadMapOf(mapText),
        pathExists: (suite) => {
          existsCalls.push(suite);
          return true;
        },
        childRunner: (input) => {
          calls.push([...input.arguments]);
          if (calls.length === 1) {
            writeFileSync(resolve(input.root, input.timingPath), EMPTY_TIMING_DOCUMENT, "utf8");
          }
          return { code: 0 };
        },
        write: () => undefined,
        writeDiagnostic: () => undefined,
      });
      expect(outcome.exitCode).toBe(0);
      expect(calls.length).toBe(2);
      const ignoreTokens = wallClockIgnorePatterns().map(
        (pattern) => `${PATH_IGNORE_PATTERNS_FLAG}=${pattern}`,
      );
      const stepOne = calls[0] ?? [];
      expect(stepOne).toContain("--changed=refs/heads/example-base");
      expect(stepOne).toContain(`--parallel=${DEFAULT_TEST_PARALLEL_WORKERS}`);
      expect(stepOne.filter((token) => token.startsWith(`${PATH_IGNORE_PATTERNS_FLAG}=`))).toEqual(
        IGNORE_ARGUMENTS,
      );

      const stepTwo = calls[1] ?? [];
      expect(stepTwo[0]).toBe("test");
      expect(stepTwo).not.toContain("--max-concurrency=1");
      expect(stepTwo).toContain(`--parallel=${DEFAULT_TEST_PARALLEL_WORKERS}`);
      expect(stepTwo.filter((token) => token.startsWith(`${PATH_IGNORE_PATTERNS_FLAG}=`))).toEqual(
        IGNORE_ARGUMENTS,
      );
      expect(stepTwo).toContain(`${PATH_IGNORE_PATTERNS_FLAG}=${daemon}`);
      expect(stepTwo).toContain(`${PATH_IGNORE_PATTERNS_FLAG}=${projects}`);
      for (const wallClockSuite of WALL_CLOCK_BUDGET_SUITES) {
        expect(ignoreTokens).toContain(`${PATH_IGNORE_PATTERNS_FLAG}=${wallClockSuite}`);
      }
      for (const isolatedSuite of PARALLEL_ISOLATED_SUITES) {
        expect(stepTwo).toContain(`${PATH_IGNORE_PATTERNS_FLAG}=${isolatedSuite}`);
      }
      expect(
        stepTwo
          .filter(
            (token) =>
              token !== "test" &&
              !token.startsWith(`--parallel=${DEFAULT_TEST_PARALLEL_WORKERS}`) &&
              !token.startsWith(`${PATH_IGNORE_PATTERNS_FLAG}=`),
          )
          .sort(),
      ).toEqual(directories);

      expect(calls.some((call) => call.includes(daemon) || call.includes(projects))).toBe(false);
      expect(existsCalls).toEqual([]);
      expect(outcome.remainder).toEqual(directories);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }

    const missingRoot = scratchRoot();
    try {
      const calls: string[][] = [];
      const diagnostics: string[] = [];
      const outcome = await runAffected({
        base: "refs/heads/example-base",
        root: missingRoot,
        git: (arguments_) => ({
          status: 0,
          stdout: arguments_[2]?.endsWith("...HEAD") ? "packages/core/src/x.ts\n" : "",
        }),
        loadMap: loadMapOf(mapText),
        pathExists: (path) => path !== projects,
        childRunner: (input) => {
          calls.push([...input.arguments]);
          if (calls.length === 1) {
            writeFileSync(resolve(input.root, input.timingPath), EMPTY_TIMING_DOCUMENT, "utf8");
          }
          return { code: 0 };
        },
        write: () => undefined,
        writeDiagnostic: (line) => diagnostics.push(line),
      });
      expect(outcome.exitCode).toBe(0);
      expect(diagnostics.join("\n")).not.toContain(projects);
      expect(calls.length).toBe(2);
      expect(calls.some((call) => call.includes("--max-concurrency=1"))).toBe(false);
    } finally {
      rmSync(missingRoot, { recursive: true, force: true });
    }
  }, 30_000);

  test("affected selection planted controls route an exact map declared wall-clock suite to the final child and leave non-declared suites regular", async () => {
    const wallClock = "tests/conformance/dispatch/dispatch-parity-battery.test.ts";
    const exactMap =
      'version: 1\nbudgetMs: 300000\nentries:\n  - prefix: "packages/"\n    suites: ["tests/conformance/dispatch/dispatch-parity-battery.test.ts"]\n';
    const exactRoot = scratchRoot();
    try {
      const calls: string[][] = [];
      const existsCalls: string[] = [];
      const outcome = await runAffected({
        base: "refs/heads/example-base",
        root: exactRoot,
        git: (arguments_) => ({
          status: 0,
          stdout: arguments_[2]?.endsWith("...HEAD") ? "packages/core/src/x.ts\n" : "",
        }),
        loadMap: loadMapOf(exactMap),
        pathExists: (suite) => {
          existsCalls.push(suite);
          return true;
        },
        childRunner: (input) => {
          calls.push([...input.arguments]);
          if (calls.length === 1) {
            writeFileSync(resolve(input.root, input.timingPath), EMPTY_TIMING_DOCUMENT, "utf8");
          }
          return { code: 0 };
        },
        write: () => undefined,
        writeDiagnostic: () => undefined,
      });
      expect(outcome.exitCode).toBe(0);
      expect(calls.length).toBe(2);
      expect(calls[1]).toEqual(["test", "--max-concurrency=1", wallClock]);
      expect(existsCalls).toEqual([wallClock]);
    } finally {
      rmSync(exactRoot, { recursive: true, force: true });
    }

    const regularMap =
      'version: 1\nbudgetMs: 300000\nentries:\n  - prefix: "packages/"\n    suites: ["tests/checks", "tests/behaviour/state-fence-wait.test.ts"]\n';
    const regularRoot = scratchRoot();
    try {
      const calls: string[][] = [];
      const existsCalls: string[] = [];
      const outcome = await runAffected({
        base: "refs/heads/example-base",
        root: regularRoot,
        git: (arguments_) => ({
          status: 0,
          stdout: arguments_[2]?.endsWith("...HEAD") ? "packages/core/src/x.ts\n" : "",
        }),
        loadMap: loadMapOf(regularMap),
        pathExists: (suite) => {
          existsCalls.push(suite);
          return true;
        },
        childRunner: (input) => {
          calls.push([...input.arguments]);
          if (calls.length === 1) {
            writeFileSync(resolve(input.root, input.timingPath), EMPTY_TIMING_DOCUMENT, "utf8");
          }
          return { code: 0 };
        },
        write: () => undefined,
        writeDiagnostic: () => undefined,
      });
      expect(outcome.exitCode).toBe(0);
      expect(calls.length).toBe(3);
      expect(calls[1]).toContain("tests/checks");
      expect(calls[1]).toContain("tests/behaviour/state-fence-wait.test.ts");
      expect(calls[1]).toContain(`--parallel=${DEFAULT_TEST_PARALLEL_WORKERS}`);
      expect(calls[1]).not.toContain("--max-concurrency=1");
      expect(calls[1]).toContain(
        `${PATH_IGNORE_PATTERNS_FLAG}=tests/checks/privacy-release.test.ts`,
      );
      expect(calls[2]).toEqual([
        "test",
        "--max-concurrency=1",
        `${TIMING_FLAGS[0]}=${AFFECTED_TIMING_PATH_RELATIVE}`,
        TIMING_FLAGS[1],
        ...PARALLEL_ISOLATED_SUITES,
      ]);
      expect(calls[2]).not.toContain("--parallel");
      expect(existsCalls).toEqual([...PARALLEL_ISOLATED_SUITES]);
    } finally {
      rmSync(regularRoot, { recursive: true, force: true });
    }
  }, 30_000);

  test("the fail-open whole-battery arm runs the same two children with exclusions, existence seam, one pre-check and merged timing", async () => {
    const root = scratchRoot();
    try {
      const calls: string[][] = [];
      const events: string[] = [];
      const existsCalls: string[] = [];
      const lines: string[] = [];
      let preChecks = 0;
      const outcome = await runAffected({
        base: "refs/heads/example-base",
        root,
        git: (arguments_) => ({
          status: 0,
          stdout: arguments_[2]?.endsWith("...HEAD") ? "docs/unplaced.md\n" : "",
        }),
        loadMap: loadMapOf(DECLARED_MAP),
        pathExists: (suite) => {
          existsCalls.push(suite);
          events.push(`exists-${String(existsCalls.length)}`);
          return true;
        },
        preCheck: () => {
          preChecks += 1;
          events.push("precheck");
          return { verdict: "satisfied", exitCode: 0, message: "satisfied" };
        },
        childRunner: (input) => {
          events.push(`child-${String(calls.length)}`);
          calls.push([...input.arguments]);
          if (calls.length === 1) {
            mergeTiming(input.root, input.timingPath, {
              "tests/behaviour/main-only.test.ts": 1200,
            });
          } else {
            mergeTiming(input.root, input.timingPath, {
              "tests/behaviour/daemon-foreground-stop-latency.test.ts": 3000,
            });
          }
          return { code: 0 };
        },
        write: (line) => lines.push(line),
        writeDiagnostic: () => undefined,
      });

      expect(outcome.failOpen).toBe("unplaced-path");
      expect(preChecks).toBe(1);
      expect(events[0]).toBe("precheck");
      expect(events.filter((event) => event === "precheck")).toHaveLength(1);
      expect(calls.length).toBe(3);
      expect(existsCalls).toEqual([...PARALLEL_ISOLATED_SUITES, ...WALL_CLOCK_BUDGET_SUITES]);
      expect(events.indexOf("child-0")).toBeLessThan(events.indexOf("exists-1"));
      expect(events.indexOf(`exists-${String(PARALLEL_ISOLATED_SUITES.length)}`)).toBeLessThan(
        events.indexOf("child-1"),
      );
      expect(events.indexOf("child-1")).toBeLessThan(
        events.indexOf(`exists-${String(PARALLEL_ISOLATED_SUITES.length + 1)}`),
      );
      expect(
        events.indexOf(
          `exists-${String(PARALLEL_ISOLATED_SUITES.length + WALL_CLOCK_BUDGET_SUITES.length)}`,
        ),
      ).toBeLessThan(events.indexOf("child-2"));
      expect(outcome.exitCode).toBe(0);

      const main = calls[0] ?? [];
      expect(main[0]).toBe("test");
      expect(main).not.toContain("--changed=refs/heads/example-base");
      expect(main).toContain(`--parallel=${DEFAULT_TEST_PARALLEL_WORKERS}`);
      expect(main).toContain(`${TIMING_FLAGS[0]}=${TIMING_PATH_RELATIVE}`);
      expect(main).toContain(TIMING_FLAGS[1]);
      const ignoreTokens = main.filter((token) =>
        token.startsWith(`${PATH_IGNORE_PATTERNS_FLAG}=`),
      );
      expect(ignoreTokens).toEqual(IGNORE_ARGUMENTS);
      expect(main).not.toContain("tests/behaviour/state-fence-wait.test.ts");

      const isolated = calls[1] ?? [];
      expect(isolated).toEqual([
        "test",
        "--max-concurrency=1",
        `${TIMING_FLAGS[0]}=${TIMING_PATH_RELATIVE}`,
        TIMING_FLAGS[1],
        ...PARALLEL_ISOLATED_SUITES,
      ]);
      expect(isolated).not.toContain("--parallel");

      const final = calls[2] ?? [];
      expect(final).toEqual([
        "test",
        "--max-concurrency=1",
        `${TIMING_FLAGS[0]}=${TIMING_PATH_RELATIVE}`,
        TIMING_FLAGS[1],
        ...WALL_CLOCK_BUDGET_SUITES,
      ]);
      expect(final).not.toContain("--parallel");
      expect(outcome.invocations).toEqual([main, isolated, final]);

      const output = lines.join("\n");
      expect(output).toContain("whole battery will run: ");
      expect(output).toContain("declared order");
      const table = lines.find((line) => line.includes("Per-file test durations")) ?? "";
      const rows = mainRows(table);
      expect(rows.filter((row) => row[1] === "tests/behaviour/main-only.test.ts")).toHaveLength(1);
      expect(
        rows.filter((row) => row[1] === "tests/behaviour/daemon-foreground-stop-latency.test.ts"),
      ).toHaveLength(1);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);

  test("the fail-open whole-battery arm refuses a missing declared path by name before the final child", async () => {
    const missingSuite = "tests/conformance/dispatch/dispatch-parity-battery.test.ts";
    const root = scratchRoot();
    try {
      const calls: string[][] = [];
      const diagnostics: string[] = [];
      const outcome = await runAffected({
        base: "refs/heads/example-base",
        root,
        git: (arguments_) => ({
          status: 0,
          stdout: arguments_[2]?.endsWith("...HEAD") ? "docs/unplaced.md\n" : "",
        }),
        loadMap: loadMapOf(DECLARED_MAP),
        pathExists: (suite) => suite !== missingSuite,
        childRunner: (input) => {
          calls.push([...input.arguments]);
          return { code: 0 };
        },
        write: () => undefined,
        writeDiagnostic: (line) => diagnostics.push(line),
      });
      expect(calls.length).toBe(2);
      expect(calls[0]).not.toContain("--changed=refs/heads/example-base");
      expect(calls[1]).toEqual([
        "test",
        "--max-concurrency=1",
        `${TIMING_FLAGS[0]}=${TIMING_PATH_RELATIVE}`,
        TIMING_FLAGS[1],
        ...PARALLEL_ISOLATED_SUITES,
      ]);
      expect(outcome.exitCode).not.toBe(0);
      expect(diagnostics.join("\n")).toContain(missingSuite);
      expect(outcome.failOpen).toBe("unplaced-path");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);
});

describe("GH-639 default parallel workers and serial isolation", () => {
  test("DEFAULT_TEST_PARALLEL_WORKERS is 2 and PARALLEL_ISOLATED_SUITES declares existing contention-sensitive suites", () => {
    expect(DEFAULT_TEST_PARALLEL_WORKERS).toBe(2);
    expect([...PARALLEL_ISOLATED_SUITES]).toContain("tests/checks/forbidden-literals.test.ts");
    expect([...PARALLEL_ISOLATED_SUITES]).toContain("tests/checks/privacy-release.test.ts");
    expect([...PARALLEL_ISOLATED_SUITES]).toContain("tests/checks/namespace-gate-binding.test.ts");
    for (const suite of PARALLEL_ISOLATED_SUITES) {
      expect(suite.endsWith(".test.ts"), suite).toBe(true);
      expect(existsSync(join(ROOT, suite)), suite).toBe(true);
    }
  }, 30_000);

  test("GH-662 pins the exact three-suite isolation list and worker default with no suite breadth change", () => {
    expect(DEFAULT_TEST_PARALLEL_WORKERS).toBe(2);
    expect([...PARALLEL_ISOLATED_SUITES]).toEqual([
      "tests/checks/forbidden-literals.test.ts",
      "tests/checks/privacy-release.test.ts",
      "tests/checks/namespace-gate-binding.test.ts",
    ]);
    expect(PARALLEL_ISOLATED_SUITES).toHaveLength(3);
  }, 30_000);

  test("the main child carries exactly one default --parallel=2 and no serial child carries --parallel", async () => {
    const root = scratchRoot();
    try {
      const calls: string[][] = [];
      await runBattery({
        root,
        pathExists: () => true,
        childRunner: recording(calls, childGreen(fixtureText(THREE))),
        loadMap: loadMapOf(DECLARED_MAP),
        write: () => undefined,
        writeDiagnostic: () => undefined,
      });
      expect(calls.length).toBe(3);
      const mainParallel = (calls[0] ?? []).filter(
        (token) => token === "--parallel" || token.startsWith("--parallel="),
      );
      expect(mainParallel).toEqual([`--parallel=${DEFAULT_TEST_PARALLEL_WORKERS}`]);
      for (const serial of calls.slice(1)) {
        expect(
          serial.filter((token) => token === "--parallel" || token.startsWith("--parallel=")),
        ).toEqual([]);
        expect(serial).toContain("--max-concurrency=1");
        expect(serial).not.toContain("--changed");
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);

  test("a caller --parallel override replaces the default once and is forwarded once", async () => {
    for (const override of ["--parallel=3", "--parallel"]) {
      const root = scratchRoot();
      try {
        const calls: string[][] = [];
        await runBattery({
          root,
          pathExists: () => true,
          arguments: [override, "tests/behaviour/example-a.test.ts"],
          childRunner: recording(calls, childGreen(fixtureText(THREE))),
          loadMap: loadMapOf(DECLARED_MAP),
          write: () => undefined,
          writeDiagnostic: () => undefined,
        });
        expect(calls.length, override).toBe(2);
        const main = calls[0] ?? [];
        expect(
          main.filter((token) => token === "--parallel" || token.startsWith("--parallel=")),
          override,
        ).toEqual([override]);
        expect(main, override).not.toContain(`--parallel=${DEFAULT_TEST_PARALLEL_WORKERS}`);
        expect(main.at(-1), override).toBe("tests/behaviour/example-a.test.ts");
        for (const serial of calls.slice(1)) {
          expect(serial, override).not.toContain(override);
          expect(
            serial.filter((token) => token.startsWith("--parallel")),
            override,
          ).toEqual([]);
        }
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    }
  }, 30_000);

  test("--shard, narrowing flags and owned timing flags fail before spawn with exit 2", async () => {
    for (const supplied of [
      "--shard",
      "--shard=1/2",
      "--filter",
      "--filter=x",
      "--passWithNoTests",
      "--bail",
      "--bail=1",
      "--changed",
      "--changed=main",
      "--timings=x",
      "--update-timings",
    ]) {
      const root = scratchRoot();
      try {
        const calls: string[][] = [];
        const diagnostics: string[] = [];
        const outcome = await runBattery({
          root,
          pathExists: () => true,
          arguments: [supplied],
          childRunner: recording(calls, childGreen(fixtureText(THREE))),
          loadMap: loadMapOf(DECLARED_MAP),
          write: () => undefined,
          writeDiagnostic: (line) => diagnostics.push(line),
        });
        expect(calls.length, supplied).toBe(0);
        expect(outcome.exitCode, supplied).toBe(2);
        expect(outcome.childArguments, supplied).toEqual([]);
        expect(diagnostics.join("\n"), supplied).toContain(supplied.split("=")[0] ?? supplied);
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    }
  }, 30_000);

  test("injected isolatedSuites are excluded from the main child, existence-checked, run once serially after main and before the final wall-clock child", async () => {
    const root = scratchRoot();
    try {
      const custom = ["tests/checks/planted-a.test.ts", "tests/checks/planted-b.test.ts"];
      const calls: string[][] = [];
      const events: string[] = [];
      const existsCalls: string[] = [];
      const outcome = await runBattery({
        root,
        isolatedSuites: custom,
        pathExists: (suite) => {
          existsCalls.push(suite);
          events.push(`exists-${suite}`);
          return true;
        },
        childRunner: (input) => {
          events.push(`child-${String(calls.length)}`);
          calls.push([...input.arguments]);
          return { code: 0 };
        },
        loadMap: loadMapOf(DECLARED_MAP),
        write: () => undefined,
        writeDiagnostic: () => undefined,
      });
      expect(outcome.exitCode).toBe(0);
      expect(calls.length).toBe(3);
      const main = calls[0] ?? [];
      for (const suite of custom) {
        expect(
          main.filter((token) => token === `${PATH_IGNORE_PATTERNS_FLAG}=${suite}`),
        ).toHaveLength(1);
      }
      expect(main).toContain(`--parallel=${DEFAULT_TEST_PARALLEL_WORKERS}`);
      expect(calls[1]).toEqual([
        "test",
        "--max-concurrency=1",
        `${TIMING_FLAGS[0]}=${TIMING_PATH_RELATIVE}`,
        TIMING_FLAGS[1],
        ...custom,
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
      expect(existsCalls).toEqual([...custom, ...WALL_CLOCK_BUDGET_SUITES]);
      expect(events.indexOf("child-0")).toBeLessThan(events.indexOf(`exists-${custom[0]}`));
      expect(events.indexOf(`exists-${custom[0]}`)).toBeLessThan(events.indexOf("child-1"));
      expect(events.indexOf("child-1")).toBeLessThan(
        events.indexOf(`exists-${WALL_CLOCK_BUDGET_SUITES[0]}`),
      );
      expect(events.indexOf(`exists-${WALL_CLOCK_BUDGET_SUITES[0]}`)).toBeLessThan(
        events.indexOf("child-2"),
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);

  test("an empty isolatedSuites list keeps the main plus final wall-clock children", async () => {
    const root = scratchRoot();
    try {
      const calls: string[][] = [];
      const outcome = await runBattery({
        root,
        isolatedSuites: [],
        pathExists: () => true,
        childRunner: recording(calls, childGreen(fixtureText(THREE))),
        loadMap: loadMapOf(DECLARED_MAP),
        write: () => undefined,
        writeDiagnostic: () => undefined,
      });
      expect(outcome.exitCode).toBe(0);
      expect(calls.length).toBe(2);
      expect(calls[1]).toEqual([
        "test",
        "--max-concurrency=1",
        `${TIMING_FLAGS[0]}=${TIMING_PATH_RELATIVE}`,
        TIMING_FLAGS[1],
        ...WALL_CLOCK_BUDGET_SUITES,
      ]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);

  test("a missing isolated suite path refuses non-zero naming it without spawning the isolated or final child", async () => {
    const missing = "tests/checks/planted-missing.test.ts";
    const root = scratchRoot();
    try {
      const calls: string[][] = [];
      const diagnostics: string[] = [];
      const outcome = await runBattery({
        root,
        isolatedSuites: ["tests/checks/planted-a.test.ts", missing],
        pathExists: (suite) => suite !== missing,
        childRunner: recording(calls, () => ({ code: 0 })),
        loadMap: loadMapOf(DECLARED_MAP),
        write: () => undefined,
        writeDiagnostic: (line) => diagnostics.push(line),
      });
      expect(calls.length).toBe(1);
      expect(outcome.exitCode).toBe(2);
      expect(outcome.exitCode).not.toBe(0);
      expect(outcome.diagnostic ?? "").toContain(missing);
      expect(diagnostics.join("\n")).toContain(missing);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);

  test("an isolated child failure carries its non-zero code when main and final are green", async () => {
    const root = scratchRoot();
    try {
      let calls = 0;
      const outcome = await runBattery({
        root,
        isolatedSuites: ["tests/checks/planted-a.test.ts"],
        pathExists: () => true,
        childRunner: () => {
          calls += 1;
          return { code: calls === 2 ? 4 : 0 };
        },
        loadMap: loadMapOf(DECLARED_MAP),
        write: () => undefined,
        writeDiagnostic: () => undefined,
      });
      expect(calls).toBe(3);
      expect(outcome.exitCode).toBe(4);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);

  test("(a) forwarded non-isolated targets spawn no isolated child and run no unselected isolated suite", async () => {
    const root = scratchRoot();
    try {
      const calls: string[][] = [];
      const existsCalls: string[] = [];
      const outcome = await runBattery({
        root,
        arguments: ["tests/behaviour/example-a.test.ts", "tests/behaviour/example-b.test.ts"],
        pathExists: (suite) => {
          existsCalls.push(suite);
          return true;
        },
        childRunner: recording(calls, () => ({ code: 0 })),
        loadMap: loadMapOf(DECLARED_MAP),
        write: () => undefined,
        writeDiagnostic: () => undefined,
      });
      expect(outcome.exitCode).toBe(0);
      expect(calls.length).toBe(2);
      expect(calls[0]).toContain("tests/behaviour/example-a.test.ts");
      expect(calls[0]).toContain("tests/behaviour/example-b.test.ts");
      expect(calls[1]).toEqual([
        "test",
        "--max-concurrency=1",
        `${TIMING_FLAGS[0]}=${TIMING_PATH_RELATIVE}`,
        TIMING_FLAGS[1],
        ...WALL_CLOCK_BUDGET_SUITES,
      ]);
      expect(
        calls.some(
          (call) =>
            call.includes("--max-concurrency=1") &&
            PARALLEL_ISOLATED_SUITES.some((suite) => call.includes(suite)),
        ),
      ).toBe(false);
      expect(existsCalls).toEqual([...WALL_CLOCK_BUDGET_SUITES]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);

  test("(b) a forwarded target naming or containing an isolated suite runs just the selected isolated suite(s) serially", async () => {
    const exactRoot = scratchRoot();
    try {
      const exact = "tests/checks/privacy-release.test.ts";
      expect(PARALLEL_ISOLATED_SUITES).toContain(exact);
      const calls: string[][] = [];
      const existsCalls: string[] = [];
      const outcome = await runBattery({
        root: exactRoot,
        arguments: [exact],
        pathExists: (suite) => {
          existsCalls.push(suite);
          return true;
        },
        childRunner: recording(calls, () => ({ code: 0 })),
        loadMap: loadMapOf(DECLARED_MAP),
        write: () => undefined,
        writeDiagnostic: () => undefined,
      });
      expect(outcome.exitCode).toBe(0);
      expect(calls.length).toBe(2);
      expect(calls[0]).toEqual([
        "test",
        "--max-concurrency=1",
        `${TIMING_FLAGS[0]}=${TIMING_PATH_RELATIVE}`,
        TIMING_FLAGS[1],
        exact,
      ]);
      expect(calls[0]).not.toContain("--parallel");
      expect(calls[1]).toEqual([
        "test",
        "--max-concurrency=1",
        `${TIMING_FLAGS[0]}=${TIMING_PATH_RELATIVE}`,
        TIMING_FLAGS[1],
        ...WALL_CLOCK_BUDGET_SUITES,
      ]);
      expect(existsCalls).toEqual([exact, ...WALL_CLOCK_BUDGET_SUITES]);
    } finally {
      rmSync(exactRoot, { recursive: true, force: true });
    }

    const directoryRoot = scratchRoot();
    try {
      const calls: string[][] = [];
      const outcome = await runBattery({
        root: directoryRoot,
        arguments: ["tests/checks"],
        pathExists: () => true,
        childRunner: recording(calls, () => ({ code: 0 })),
        loadMap: loadMapOf(DECLARED_MAP),
        write: () => undefined,
        writeDiagnostic: () => undefined,
      });
      expect(outcome.exitCode).toBe(0);
      expect(calls.length).toBe(3);
      expect(calls[0]).toContain("tests/checks");
      for (const suite of PARALLEL_ISOLATED_SUITES) {
        expect(calls[0]).not.toContain(suite);
      }
      expect(calls[1]).toEqual([
        "test",
        "--max-concurrency=1",
        `${TIMING_FLAGS[0]}=${TIMING_PATH_RELATIVE}`,
        TIMING_FLAGS[1],
        ...PARALLEL_ISOLATED_SUITES,
      ]);
    } finally {
      rmSync(directoryRoot, { recursive: true, force: true });
    }
  }, 30_000);

  test("(b2) mixed explicit targets forward only the non-isolated target to main and only the selected isolated suite serially", async () => {
    const root = scratchRoot();
    try {
      const isolated = "tests/checks/namespace-gate-binding.test.ts";
      const regular = "tests/behaviour/example-a.test.ts";
      expect(PARALLEL_ISOLATED_SUITES).toContain(isolated);
      const calls: string[][] = [];
      const outcome = await runBattery({
        root,
        arguments: [isolated, regular],
        pathExists: () => true,
        childRunner: recording(calls, () => ({ code: 0 })),
        loadMap: loadMapOf(DECLARED_MAP),
        write: () => undefined,
        writeDiagnostic: () => undefined,
      });
      expect(outcome.exitCode).toBe(0);
      expect(calls.length).toBe(3);
      const main = calls[0] ?? [];
      expect(main).toContain(regular);
      expect(main).not.toContain(isolated);
      for (const suite of PARALLEL_ISOLATED_SUITES) {
        expect(main).not.toContain(suite);
      }
      expect(main).toContain(`--parallel=${DEFAULT_TEST_PARALLEL_WORKERS}`);
      expect(calls[1]).toEqual([
        "test",
        "--max-concurrency=1",
        `${TIMING_FLAGS[0]}=${TIMING_PATH_RELATIVE}`,
        TIMING_FLAGS[1],
        isolated,
      ]);
      expect(calls[2]).toEqual([
        "test",
        "--max-concurrency=1",
        `${TIMING_FLAGS[0]}=${TIMING_PATH_RELATIVE}`,
        TIMING_FLAGS[1],
        ...WALL_CLOCK_BUDGET_SUITES,
      ]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);

  test("(b3) a real-spawn explicit isolated target exits 0 and actually runs the selected isolated suite", () => {
    const isolated = "tests/checks/namespace-gate-binding.test.ts";
    expect([...PARALLEL_ISOLATED_SUITES]).toContain(isolated);
    const fixtureTest =
      'import { test, expect } from "bun:test";\ntest("fixture", () => { expect(1).toBe(1); });\n';
    const fixtureSuites = [isolated, ...WALL_CLOCK_BUDGET_SUITES];
    const fixtureFiles: Record<string, string> = { [DATA_FILE_RELATIVE]: DECLARED_MAP };
    for (const suite of fixtureSuites) fixtureFiles[suite] = fixtureTest;
    const repo = createReleaseRepo({
      committed: fixtureFiles,
      branchChanges: {
        ".changeset/gh-639-b3-minor.md": '---\n"@delivery-os/core": minor\n---\n',
      },
      remoteBase: true,
    });
    try {
      const timingAbsolute = resolve(repo.root, TIMING_PATH_RELATIVE);
      const result = spawnSync(
        process.execPath,
        [join(ROOT, "scripts/gate/battery-durations.ts"), "run", isolated],
        { cwd: repo.root, encoding: "utf8", env: process.env, timeout: 120_000 },
      );
      const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
      expect(result.error, output).toBeUndefined();
      expect(output).not.toContain("filters did not match any test files");
      expect(result.status, output).toBe(0);
      expect(existsSync(timingAbsolute)).toBe(true);
      const timing = JSON.parse(readFileSync(timingAbsolute, "utf8")) as {
        files?: Record<string, unknown>;
      };
      const files = Object.keys(timing.files ?? {});
      expect(files).toContain(isolated);
      for (const suite of WALL_CLOCK_BUDGET_SUITES) expect(files).toContain(suite);
      for (const suite of PARALLEL_ISOLATED_SUITES) {
        if (suite !== isolated) expect(files).not.toContain(suite);
      }
    } finally {
      repo.cleanup();
    }
  }, 120_000);

  test("(c) no forwarded positionals still runs every declared isolated suite in the serial child", async () => {
    const root = scratchRoot();
    try {
      const calls: string[][] = [];
      const existsCalls: string[] = [];
      const outcome = await runBattery({
        root,
        pathExists: (suite) => {
          existsCalls.push(suite);
          return true;
        },
        childRunner: recording(calls, () => ({ code: 0 })),
        loadMap: loadMapOf(DECLARED_MAP),
        write: () => undefined,
        writeDiagnostic: () => undefined,
      });
      expect(outcome.exitCode).toBe(0);
      expect(calls.length).toBe(3);
      expect(calls[1]).toEqual([
        "test",
        "--max-concurrency=1",
        `${TIMING_FLAGS[0]}=${TIMING_PATH_RELATIVE}`,
        TIMING_FLAGS[1],
        ...PARALLEL_ISOLATED_SUITES,
      ]);
      expect(existsCalls).toEqual([...PARALLEL_ISOLATED_SUITES, ...WALL_CLOCK_BUDGET_SUITES]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);
});

const GH_661_EVIDENCE_PATH =
  "doc/changes/2026-12/2026-12-23--GH-661--required-ci-wall-clock-budgets/wall-clock-ci-evidence.md";
const GH_661_TRANSFERRED_LATENCY_SUITES = [
  "tests/behaviour/daemon-foreground-stop-latency.test.ts",
  "tests/behaviour/projects-performance.test.ts",
] as const;
const GH_661_DISPATCH_PARITY_SUITE = "tests/conformance/dispatch/dispatch-parity-battery.test.ts";
const GH_661_WATCHDOG_SUITE = "tests/behaviour/watchdog-checks-not-runner.test.ts";
const GH_661_DAEMON_SEMANTICS_SUITE = "tests/behaviour/daemon-foreground-stop-semantics.test.ts";

describe("GH-661 local wall-clock list and dedicated-CI-only exclusion match the evidence branch", () => {
  test("TC-06 branch (a) transfer excludes the two latency suites from every local child and spawns only dispatch parity locally, keeping the local guards local", async () => {
    const evidence = fixtureText(GH_661_EVIDENCE_PATH);
    const decisionMatch = /branch decision:\s*\(([ab])\)/i.exec(evidence);
    const decision = decisionMatch?.[1]?.toLowerCase();
    expect(decision).toBeDefined();
    if (decision === "b") {
      expect([...WALL_CLOCK_BUDGET_SUITES]).toEqual([
        ...GH_661_TRANSFERRED_LATENCY_SUITES,
        GH_661_DISPATCH_PARITY_SUITE,
      ]);
      expect([...DEDICATED_CI_ONLY_SUITES]).toEqual([]);
      expect(evidence).toMatch(/gap\s+and reason/i);
      return;
    }
    expect(decision).toBe("a");
    expect(evidence).toContain("d035771a2dbe29f811ed8f66d171766fe6225833");
    expect(evidence).toContain("51460143007");
    expect(evidence).toContain("51463026710");
    expect(evidence).toContain("51465548763");
    expect([...WALL_CLOCK_BUDGET_SUITES]).toEqual([GH_661_DISPATCH_PARITY_SUITE]);
    expect([...DEDICATED_CI_ONLY_SUITES]).toEqual([...GH_661_TRANSFERRED_LATENCY_SUITES]);
    expect([...wallClockIgnorePatterns()]).toEqual([
      ...BUNFIG_IGNORE_PATTERNS,
      ...WALL_CLOCK_BUDGET_SUITES,
      ...DEDICATED_CI_ONLY_SUITES,
    ]);
    expect([...batteryIgnorePatterns()]).toEqual([
      ...BUNFIG_IGNORE_PATTERNS,
      ...WALL_CLOCK_BUDGET_SUITES,
      ...DEDICATED_CI_ONLY_SUITES,
      ...PARALLEL_ISOLATED_SUITES,
    ]);
    const ignoreArguments = batteryIgnorePatterns().map(
      (pattern) => `${PATH_IGNORE_PATTERNS_FLAG}=${pattern}`,
    );
    for (const suite of GH_661_TRANSFERRED_LATENCY_SUITES) {
      expect(ignoreArguments).toContain(`${PATH_IGNORE_PATTERNS_FLAG}=${suite}`);
    }

    const root = scratchRoot();
    try {
      const calls: string[][] = [];
      const outcome = await runBattery({
        root,
        pathExists: () => true,
        childRunner: recording(calls, () => ({ code: 0 })),
        loadMap: loadMapOf(DECLARED_MAP),
        write: () => undefined,
        writeDiagnostic: () => undefined,
      });
      expect(outcome.exitCode).toBe(0);
      expect(calls.length).toBe(3);
      expect(calls[0]).toEqual([
        "test",
        `--parallel=${DEFAULT_TEST_PARALLEL_WORKERS}`,
        `${TIMING_FLAGS[0]}=${TIMING_PATH_RELATIVE}`,
        TIMING_FLAGS[1],
        ...ignoreArguments,
      ]);
      for (const suite of GH_661_TRANSFERRED_LATENCY_SUITES) {
        expect(calls[0]).toContain(`${PATH_IGNORE_PATTERNS_FLAG}=${suite}`);
        expect(calls[1]).not.toContain(suite);
        expect(calls[2]).not.toContain(suite);
      }
      expect(calls[1]).not.toContain("--parallel");
      expect(calls[2]).toEqual([
        "test",
        "--max-concurrency=1",
        `${TIMING_FLAGS[0]}=${TIMING_PATH_RELATIVE}`,
        TIMING_FLAGS[1],
        ...WALL_CLOCK_BUDGET_SUITES,
      ]);
      expect(calls[2]).not.toContain("--parallel");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }

    const affectedRoot = scratchRoot();
    try {
      const calls: string[][] = [];
      const outcome = await runAffected({
        base: "refs/heads/example-base",
        root: affectedRoot,
        git: (arguments_) => ({
          status: 0,
          stdout: arguments_[2]?.endsWith("...HEAD")
            ? `${GH_661_TRANSFERRED_LATENCY_SUITES.join("\n")}\n`
            : "",
        }),
        loadMap: loadMapOf(DECLARED_MAP),
        pathExists: () => true,
        childRunner: (input) => {
          calls.push([...input.arguments]);
          if (calls.length === 1) {
            writeFileSync(
              resolve(input.root, input.timingPath),
              JSON.stringify({
                version: 1,
                files: {
                  "tests/behaviour/daemon-foreground-stop-latency.test.ts": 1000,
                  "tests/behaviour/projects-performance.test.ts": 2000,
                },
              }),
              "utf8",
            );
          }
          return { code: 0 };
        },
        write: () => undefined,
        writeDiagnostic: () => undefined,
      });
      expect(outcome.exitCode).toBe(0);
      expect(outcome.executed).toEqual([]);
      expect([...outcome.remainder].sort()).toEqual([...GH_661_TRANSFERRED_LATENCY_SUITES].sort());
      expect(calls.length).toBe(1);
      for (const suite of GH_661_TRANSFERRED_LATENCY_SUITES) {
        expect(calls[0]).toContain(`${PATH_IGNORE_PATTERNS_FLAG}=${suite}`);
        for (const call of calls) {
          expect(call).not.toContain(suite);
        }
      }
    } finally {
      rmSync(affectedRoot, { recursive: true, force: true });
    }

    expect([...WALL_CLOCK_BUDGET_SUITES]).toContain(GH_661_DISPATCH_PARITY_SUITE);
    for (const kept of [GH_661_WATCHDOG_SUITE, GH_661_DAEMON_SEMANTICS_SUITE]) {
      expect([...WALL_CLOCK_BUDGET_SUITES]).not.toContain(kept);
      expect([...DEDICATED_CI_ONLY_SUITES]).not.toContain(kept);
      expect([...batteryIgnorePatterns()]).not.toContain(kept);
    }
  }, 30_000);
});

describe("TC-16 characterization baseline: resources unset leaves the battery runner inert", () => {
  test("green battery output and exit stay byte-identical and create no resource file", async () => {
    const root = scratchRoot();
    try {
      const runOnce = async (): Promise<{ readonly exitCode: number; readonly table: string }> => {
        const lines: string[] = [];
        const outcome = await runBattery({
          root,
          pathExists: () => true,
          childRunner: (input) => {
            writeFileSync(resolve(input.root, input.timingPath), fixtureText(THREE), "utf8");
            return { code: 0 };
          },
          loadMap: loadMapOf(DECLARED_MAP),
          write: (line) => lines.push(line),
          writeDiagnostic: () => undefined,
        });
        return { exitCode: outcome.exitCode, table: lines.join("\n") };
      };
      const first = await runOnce();
      const second = await runOnce();
      expect(first.exitCode).toBe(0);
      expect(second).toEqual(first);
      expect(first.table).not.toContain("resource-accounting");
      expect(listFiles(root).some((path) => path.includes("resource-accounting"))).toBe(false);
      expect(existsSync(join(root, "resource-accounting"))).toBe(false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);
});

describe("GH-593 TC-05 battery entries record bounded gate and step spans", () => {
  const HEAD_SHA = "b".repeat(40);
  const FORBIDDEN_KEY =
    /^(?:pid|argv|args|command|env|environment|prompt|transcript|diff|credential|credentials)$/u;
  type CollectedSpan = {
    readonly schemaVersion: string;
    readonly spanId?: string;
    readonly kind?: string;
    readonly changeRef?: string;
    readonly gateId?: string;
    readonly headSha?: string;
    readonly tier?: string;
    readonly parentSpanId?: string;
    readonly stepId?: string;
    readonly startedAtMs?: number;
    readonly endedAtMs?: number;
    readonly status?: string;
  };

  const batteryRun = async (options: {
    readonly enabled: boolean;
    readonly failingSeams?: boolean;
    readonly preCheckRefusal?: boolean;
    readonly clockFailure?: boolean;
  }) => {
    const root = scratchRoot();
    const spans: CollectedSpan[] = [];
    const sampler = { begin: 0, end: 0 };
    const lines: string[] = [];
    let tick = 5000;
    try {
      const outcome = await runBattery({
        root,
        pathExists: () => true,
        childRunner: (input) => {
          writeFileSync(resolve(input.root, input.timingPath), fixtureText(THREE), "utf8");
          return { code: 0 };
        },
        loadMap: loadMapOf(DECLARED_MAP),
        write: (line) => lines.push(line),
        writeDiagnostic: () => undefined,
        resources: { resources: { enabled: options.enabled } },
        clock: () => {
          if (options.clockFailure) throw new Error("clock failed");
          tick += 25;
          return tick;
        },
        sink: (record) => {
          if (options.failingSeams) throw new Error("sink append failed");
          if (record.schemaVersion === "delivery.resource.span.v1") {
            spans.push(record as CollectedSpan);
          }
        },
        sampler: {
          beginSpan: () => {
            if (options.failingSeams) throw new Error("sampler begin failed");
            sampler.begin += 1;
          },
          endSpan: () => {
            if (options.failingSeams) throw new Error("sampler end failed");
            sampler.end += 1;
          },
        },
        changeRef: "GH-593",
        headSha: HEAD_SHA,
        tier: "fast",
        ...(options.preCheckRefusal
          ? {
              preCheck: () => ({
                verdict: "missing-changeset" as const,
                exitCode: 1 as const,
                message: "missing changeset",
              }),
            }
          : {}),
      });
      return { outcome, spans, sampler, lines };
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  };

  test("active runBattery records one gate span plus main, isolated and final children with no raw argv", async () => {
    const active = await batteryRun({ enabled: true });
    expect(active.outcome.exitCode).toBe(0);
    const gate = active.spans.find((span) => span.kind === "gate");
    expect(gate).toMatchObject({
      schemaVersion: "delivery.resource.span.v1",
      kind: "gate",
      gateId: "battery",
      changeRef: "GH-593",
      headSha: HEAD_SHA,
      tier: "fast",
      status: "closed",
    });
    expect(gate?.spanId).toBeDefined();
    expect(Number.isFinite(gate?.startedAtMs)).toBe(true);
    expect(gate?.endedAtMs).toBeGreaterThanOrEqual(gate?.startedAtMs ?? 0);
    const children = active.spans.filter((span) => span.kind === "gate-step");
    expect(children.map((child) => child.stepId)).toEqual(["main", "isolated", "final"]);
    for (const child of children) {
      expect(child).toMatchObject({
        kind: "gate-step",
        gateId: "battery",
        changeRef: "GH-593",
        headSha: HEAD_SHA,
        tier: "fast",
        parentSpanId: gate?.spanId,
        status: "closed",
      });
      expect(Number.isFinite(child.startedAtMs)).toBe(true);
      expect(child.endedAtMs).toBeGreaterThanOrEqual(child.startedAtMs ?? 0);
      expect(Object.keys(child).some((key) => FORBIDDEN_KEY.test(key))).toBe(false);
    }
    expect(active.spans).toHaveLength(4);
    expect(active.sampler).toEqual({ begin: 4, end: 4 });
    const serialized = JSON.stringify(active.spans);
    expect(serialized).not.toContain('"argv"');
    expect(serialized).not.toContain('"pid"');
    expect(serialized).not.toContain("--max-concurrency=1");
    expect(serialized).not.toContain("tests/behaviour");
  }, 30_000);

  test("off config and seam failure keep output/exit unchanged; no active span starts no sampler", async () => {
    const off = await batteryRun({ enabled: false });
    expect(off.outcome.exitCode).toBe(0);
    expect(off.spans).toEqual([]);
    expect(off.sampler).toEqual({ begin: 0, end: 0 });

    const active = await batteryRun({ enabled: true });
    expect(active.lines).toEqual(off.lines);
    expect(active.outcome.exitCode).toBe(off.outcome.exitCode);

    const failedSeams = await batteryRun({ enabled: true, failingSeams: true });
    expect(failedSeams.outcome.exitCode).toBe(0);
    expect(failedSeams.lines).toEqual(off.lines);

    const refused = await batteryRun({ enabled: true, preCheckRefusal: true });
    expect(refused.outcome.exitCode).toBe(1);
    expect(refused.spans).toEqual([]);
    expect(refused.sampler).toEqual({ begin: 0, end: 0 });

    const failedClock = await batteryRun({ enabled: true, clockFailure: true });
    expect(failedClock.outcome.exitCode).toBe(0);
    expect(failedClock.spans).toEqual([]);
    expect(failedClock.sampler).toEqual({ begin: 0, end: 0 });
  }, 30_000);

  test("active runAffected records a gate span and its declared changed child without raw argv", async () => {
    const root = scratchRoot();
    const spans: CollectedSpan[] = [];
    const sampler = { begin: 0, end: 0 };
    let tick = 9000;
    try {
      const outcome = await runAffected({
        base: "refs/heads/example-base",
        root,
        git: (arguments_) => ({
          status: 0,
          stdout: arguments_[2]?.endsWith("...HEAD") ? "" : "",
        }),
        loadMap: loadMapOf(DECLARED_MAP),
        pathExists: () => true,
        childRunner: (input) => {
          writeFileSync(resolve(input.root, input.timingPath), EMPTY_TIMING_DOCUMENT, "utf8");
          return { code: 0 };
        },
        write: () => undefined,
        writeDiagnostic: () => undefined,
        resources: { resources: { enabled: true } },
        clock: () => {
          tick += 10;
          return tick;
        },
        sink: (record) => {
          if (record.schemaVersion === "delivery.resource.span.v1") {
            spans.push(record as CollectedSpan);
          }
        },
        sampler: {
          beginSpan: () => {
            sampler.begin += 1;
          },
          endSpan: () => {
            sampler.end += 1;
          },
        },
        changeRef: "GH-593",
        headSha: HEAD_SHA,
      });
      expect(outcome.exitCode).toBe(0);
      const gate = spans.find((span) => span.kind === "gate");
      expect(gate).toMatchObject({
        kind: "gate",
        gateId: "battery",
        changeRef: "GH-593",
        headSha: HEAD_SHA,
        status: "closed",
      });
      const children = spans.filter((span) => span.kind === "gate-step");
      expect(children.map((child) => child.stepId)).toEqual(["changed"]);
      expect(children[0]?.parentSpanId).toBe(gate?.spanId);
      expect(sampler).toEqual({ begin: spans.length, end: spans.length });
      const serialized = JSON.stringify(spans);
      expect(serialized).not.toContain('"argv"');
      expect(serialized).not.toContain("--changed=refs/heads/example-base");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);
});

describe("GH-593 TC-05 nested gate and step resource attribution", () => {
  test("battery gate and step spans aggregate without double counting and non-ancestor overlaps are shared", () => {
    const gate = buildResourceSpanRecord({
      spanId: "gate",
      kind: "gate",
      changeRef: "GH-593",
      gateId: "battery",
      startedAtMs: 0,
      endedAtMs: 4000,
    });
    const first = buildResourceSpanRecord({
      spanId: "main",
      kind: "gate-step",
      changeRef: "GH-593",
      gateId: "battery",
      stepId: "main",
      parentSpanId: "gate",
      startedAtMs: 0,
      endedAtMs: 2000,
    });
    const second = buildResourceSpanRecord({
      spanId: "final",
      kind: "gate-step",
      changeRef: "GH-593",
      gateId: "battery",
      stepId: "final",
      parentSpanId: "gate",
      startedAtMs: 2000,
      endedAtMs: 3000,
    });
    const samples = [
      buildResourceSampleRecord({
        intervalStartMs: 0,
        intervalEndMs: 2000,
        cpuTimeDeltaMs: 10,
        memoryUsedBytes: 100,
      }),
      buildResourceSampleRecord({
        intervalStartMs: 2000,
        intervalEndMs: 3000,
        cpuTimeDeltaMs: 5,
        memoryUsedBytes: 50,
      }),
      buildResourceSampleRecord({
        intervalStartMs: 3000,
        intervalEndMs: 4000,
        cpuTimeDeltaMs: 1,
        memoryUsedBytes: 10,
      }),
    ];
    const joined = joinResourceSamples([gate, first, second], samples);
    expect(joined.find((entry) => entry.span.spanId === "gate")).toMatchObject({
      coverage: "complete",
      status: "measured",
      facts: { cpuTimeDeltaMs: 16, memoryUsedBytes: 160 },
    });
    expect(joined.find((entry) => entry.span.spanId === "main")).toMatchObject({
      coverage: "complete",
      status: "measured",
      facts: { cpuTimeDeltaMs: 10, memoryUsedBytes: 100 },
    });
    expect(joined.find((entry) => entry.span.spanId === "final")).toMatchObject({
      coverage: "complete",
      status: "measured",
      facts: { cpuTimeDeltaMs: 5, memoryUsedBytes: 50 },
    });
    const twoGates = [
      buildResourceSpanRecord({
        spanId: "battery-a",
        kind: "gate",
        changeRef: "GH-593",
        gateId: "battery",
        startedAtMs: 0,
        endedAtMs: 2000,
      }),
      buildResourceSpanRecord({
        spanId: "battery-b",
        kind: "gate",
        changeRef: "GH-593",
        gateId: "battery",
        startedAtMs: 1000,
        endedAtMs: 3000,
      }),
    ];
    for (const entry of joinResourceSamples(twoGates, [
      buildResourceSampleRecord({
        intervalStartMs: 1200,
        intervalEndMs: 1800,
        cpuTimeDeltaMs: 4,
        memoryUsedBytes: 40,
      }),
    ])) {
      expect(entry.coverage).toBe("shared");
      expect(entry.status).toBe("shared");
      expect(entry.facts).toBeUndefined();
    }
  }, 30_000);
});

describe("GH-593 TC-05 production battery entry records real spans with epoch instants", () => {
  test("enabled production battery run persists real spans and samples; disabled creates nothing", async () => {
    if (process.env.GH467_MUTATION_BATTERY === "1") return;
    const root = scratchRoot();
    const stateHostRoot = mkdtempSync(join(ROOT, "tmp/tmpdir/gh593-battery-prod-state-"));
    try {
      mkdirSync(join(root, ".jaiship"), { recursive: true });
      writeFileSync(
        join(root, ".jaiship", "config.yaml"),
        "resources:\n  enabled: true\n  sampleIntervalMs: 10\n",
        "utf8",
      );
      const brand = resolveBrandIdentity({ workingName: "jaiship" });
      if (!brand.ok) throw new Error("the repository identity did not resolve");
      const stateKey = `${brand.value.environmentPrefix}STATE_DIR`;
      const previous = process.env[stateKey];
      process.env[stateKey] = stateHostRoot;
      try {
        const resolvedStateRoot = resolveProductionStateRoot(root);
        expect(resolvedStateRoot).toBeDefined();
        if (resolvedStateRoot === undefined) return;
        const outcome = await runBattery({
          root,
          pathExists: () => true,
          childRunner: async (input) => {
            await new Promise((resolve) => setTimeout(resolve, 30));
            writeFileSync(resolve(input.root, input.timingPath), fixtureText(THREE), "utf8");
            return { code: 0 };
          },
          loadMap: loadMapOf(DECLARED_MAP),
          write: () => undefined,
          writeDiagnostic: () => undefined,
          changeRef: "GH-593",
          headSha: "b".repeat(40),
          tier: "fast",
        });
        expect(outcome.exitCode).toBe(0);
        const sink = resourceAccountingFilePath(resolvedStateRoot, "GH-593");
        const lines = readFileSync(sink, "utf8")
          .trim()
          .split("\n")
          .map((line) => JSON.parse(line) as Record<string, unknown>);
        const spans = lines.filter(
          (line) => line.schemaVersion === RESOURCE_SPAN_SCHEMA_ID,
        ) as unknown as ResourceSpanRecord[];
        const samples = lines.filter((line) => line.schemaVersion === RESOURCE_SAMPLE_SCHEMA_ID);
        expect(spans).toHaveLength(4);
        const gate = spans.find((span) => span.kind === "gate");
        expect(gate).toMatchObject({
          gateId: "battery",
          changeRef: "GH-593",
          headSha: "b".repeat(40),
          tier: "fast",
          status: "closed",
        });
        expect(gate?.startedAtMs ?? 0).toBeGreaterThan(1_000_000_000_000);
        expect(gate?.endedAtMs ?? 0).toBeGreaterThan(gate?.startedAtMs ?? 0);
        expect(
          spans.filter((span) => span.kind === "gate-step").map((span) => span.stepId),
        ).toEqual(["main", "isolated", "final"]);
        expect(samples.length).toBeGreaterThan(0);
        for (const sample of samples) {
          expect(sample.intervalStartMs as number).toBeGreaterThan(1_000_000_000_000);
          expect(sample.intervalEndMs as number).toBeGreaterThan(sample.intervalStartMs as number);
        }
        const offRoot = scratchRoot();
        const offStateRoot = mkdtempSync(join(ROOT, "tmp/tmpdir/gh593-battery-prod-off-"));
        const priorState = process.env[stateKey];
        process.env[stateKey] = offStateRoot;
        try {
          mkdirSync(join(offRoot, ".jaiship"), { recursive: true });
          writeFileSync(
            join(offRoot, ".jaiship", "config.yaml"),
            "resources:\n  enabled: false\n",
            "utf8",
          );
          const off = await runBattery({
            root: offRoot,
            pathExists: () => true,
            childRunner: (input) => {
              writeFileSync(resolve(input.root, input.timingPath), fixtureText(THREE), "utf8");
              return { code: 0 };
            },
            loadMap: loadMapOf(DECLARED_MAP),
            write: () => undefined,
            writeDiagnostic: () => undefined,
            changeRef: "GH-593",
            tier: "fast",
          });
          expect(off.exitCode).toBe(0);
          const files = readdirSync(offStateRoot, { recursive: true, withFileTypes: true }).filter(
            (entry) => entry.name.includes("resource-accounting"),
          );
          expect(files).toEqual([]);
        } finally {
          process.env[stateKey] = priorState ?? stateHostRoot;
          rmSync(offStateRoot, { recursive: true, force: true });
          rmSync(offRoot, { recursive: true, force: true });
        }
      } finally {
        if (previous === undefined) delete process.env[stateKey];
        else process.env[stateKey] = previous;
      }
    } finally {
      rmSync(stateHostRoot, { recursive: true, force: true });
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);
});

const GH664_BUILD_ONCE = join(ROOT, "scripts/gate/build-once.ts");

type Gh664FixturePackage = {
  readonly dir: string;
  readonly label: string;
  readonly name: string;
  readonly dependencyNames: readonly string[];
};

type Gh664Fixture = {
  readonly root: string;
  readonly scratchBase: string;
  readonly packages: Readonly<Record<string, Gh664FixturePackage>>;
  readonly packageDir: (label: string) => string;
  readonly cleanup: () => void;
};

const gh664ProcStartMs = (pid: number): number | undefined => {
  try {
    const text = readFileSync(`/proc/${pid}/stat`, "utf8");
    const closing = text.lastIndexOf(")");
    const fields = text
      .slice(closing + 2)
      .trim()
      .split(/\s+/u);
    const ticks = Number(fields[19]);
    const bootLine = readFileSync("/proc/stat", "utf8")
      .split("\n")
      .find((line) => line.startsWith("btime "));
    const bootSeconds = Number(bootLine?.slice("btime ".length));
    if (!Number.isFinite(ticks) || !Number.isFinite(bootSeconds)) return undefined;
    return Math.trunc(bootSeconds * 1000 + ticks * 10);
  } catch {
    return undefined;
  }
};

const gh664BuildScript = (label: string): string =>
  [
    'import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";',
    'import { join } from "node:path";',
    "const dir = import.meta.dir;",
    "const label = " + JSON.stringify(label) + ";",
    'const countsDir = process.env.GH664_COUNTS_DIR ?? join(dir, "../../tmp/counts");',
    "mkdirSync(countsDir, { recursive: true });",
    'appendFileSync(join(countsDir, `${label}.txt`), "1\\n");',
    'if (existsSync(join(dir, "../../tmp/fail-" + label))) process.exit(1);',
    'const source = readFileSync(join(dir, "src/index.ts"), "utf8");',
    'const match = /export const value = "([^"]*)";/.exec(source);',
    'const value = match?.[1] ?? "missing";',
    'const dist = join(dir, "dist");',
    "mkdirSync(dist, { recursive: true });",
    'writeFileSync(join(dist, "index.js"), `export const value = ${JSON.stringify(value)};\\n`);',
    'writeFileSync(join(dist, "index.d.ts"), "export declare const value: string;\\n");',
    "",
  ].join("\n");

const createGh664Fixture = (label: string): Gh664Fixture => {
  const root = mkdtempSync(join(ROOT, `tmp/tmpdir/gh664-${label}-`));
  mkdirSync(join(root, "packages"), { recursive: true });
  mkdirSync(join(root, "scripts/checks"), { recursive: true });
  writeFileSync(join(root, ".gitignore"), "tmp/\n", "utf8");
  writeFileSync(join(root, "pnpm-workspace.yaml"), 'packages:\n  - "packages/*"\n', "utf8");
  writeFileSync(join(root, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n", "utf8");
  writeFileSync(join(root, "tsconfig.json"), '{"compilerOptions":{}}\n', "utf8");
  writeFileSync(join(root, "scripts/checks/exports-parity.ts"), "export {};\n", "utf8");
  writeFileSync(join(root, "scripts/checks/changeset-precheck.ts"), "process.exit(0);\n", "utf8");
  writeFileSync(join(root, "noop.ts"), "process.exit(0);\n", "utf8");
  const helper = GH664_BUILD_ONCE;
  writeFileSync(
    join(root, "package.json"),
    `${JSON.stringify(
      {
        name: "gh664-fixture-root",
        version: "0.0.0",
        private: true,
        scripts: {
          build: "pnpm -r build",
          check: "bun run scripts/checks/changeset-precheck.ts && pnpm -r build && pnpm -r build",
          postcheck: `bun run ${helper} close`,
          pretypecheck: "pnpm build",
          typecheck: "bun run noop.ts",
          pretest: "pnpm build",
          test: "bun run noop.ts",
          "pretest:affected:run": "pnpm build",
          "test:affected:run": "bun run noop.ts",
        },
      },
      null,
      2,
    )}\n`,
    "utf8",
  );
  const definitions: readonly {
    readonly label: string;
    readonly name: string;
    readonly dependencyNames: readonly string[];
  }[] = [
    { label: "core", name: "@delivery-os/core", dependencyNames: [] },
    { label: "cli", name: "@delivery-os/cli", dependencyNames: ["@delivery-os/core"] },
  ];
  const packages: Record<string, Gh664FixturePackage> = {};
  for (const definition of definitions) {
    const dir = join(root, "packages", definition.label);
    mkdirSync(join(dir, "src"), { recursive: true });
    writeFileSync(
      join(dir, "package.json"),
      `${JSON.stringify(
        {
          name: definition.name,
          version: "0.0.0",
          private: true,
          ...(definition.dependencyNames.length === 0
            ? {}
            : {
                dependencies: Object.fromEntries(
                  definition.dependencyNames.map((dependency) => [dependency, "workspace:*"]),
                ),
              }),
          scripts: {
            build: `bun run ${helper} run --package . -- bun run build.ts`,
          },
        },
        null,
        2,
      )}\n`,
      "utf8",
    );
    writeFileSync(join(dir, "build.ts"), gh664BuildScript(definition.label), "utf8");
    writeFileSync(join(dir, "src/index.ts"), 'export const value = "v1";\n', "utf8");
    writeFileSync(join(dir, "tsconfig.json"), '{"extends":"../../tsconfig.json"}\n', "utf8");
    packages[definition.label] = { dir, ...definition };
  }
  return {
    root,
    scratchBase: join(root, "tmp/tmpdir/build-once-invocations"),
    packages,
    packageDir: (packageLabel) => join(root, "packages", packageLabel),
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
};

const gh664RunHook = (
  fixture: Gh664Fixture,
  packageLabel: string,
  extraEnv?: Readonly<Record<string, string>>,
) => {
  const environment: NodeJS.ProcessEnv = { ...process.env };
  delete environment.JAISHIP_BUILD_INVOCATION_TOKEN;
  for (const [key, value] of Object.entries(extraEnv ?? {})) environment[key] = value;
  return spawnSync(
    "bun",
    [GH664_BUILD_ONCE, "run", "--package", ".", "--", "bun", "run", "build.ts"],
    { cwd: fixture.packageDir(packageLabel), encoding: "utf8", env: environment },
  );
};

const gh664WriteMarker = (
  fixture: Gh664Fixture,
  input: {
    readonly pid: number;
    readonly startedMs: number;
    readonly token?: string;
    readonly kind?: "root" | "recorder";
  },
): string => {
  const token = input.token ?? "gh664-valid-token";
  const kind = input.kind ?? "root";
  const directory = join(
    fixture.scratchBase,
    "invocations",
    `${input.pid}-${Math.trunc(input.startedMs)}`,
  );
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  writeFileSync(
    join(directory, "marker.json"),
    `${JSON.stringify({
      version: 1,
      token,
      ownerPid: input.pid,
      ownerStartedMs: Math.trunc(input.startedMs),
      kind,
    })}\n`,
    { mode: 0o600 },
  );
  return directory;
};

const gh664ValidMarker = (fixture: Gh664Fixture, token?: string): void => {
  const startedMs = gh664ProcStartMs(process.pid);
  if (startedMs === undefined) throw new Error("the test process stat is unavailable");
  gh664WriteMarker(fixture, {
    pid: process.pid,
    startedMs,
    ...(token === undefined ? {} : { token }),
  });
};

const gh664Counts = (fixture: Gh664Fixture, packageLabel: string): number => {
  const path = join(fixture.root, "tmp/counts", `${packageLabel}.txt`);
  if (!existsSync(path)) return 0;
  return readFileSync(path, "utf8")
    .split("\n")
    .filter((line) => line.length > 0).length;
};

const gh664CountsForCheckout = (checkout: string, packageLabel: string): number => {
  const path = join(checkout, "tmp/counts", `${packageLabel}.txt`);
  if (!existsSync(path)) return 0;
  return readFileSync(path, "utf8")
    .split("\n")
    .filter((line) => line.length > 0).length;
};

const gh664ResetCounts = (fixture: Gh664Fixture): void => {
  rmSync(join(fixture.root, "tmp/counts"), { recursive: true, force: true });
};

const gh664DistFiles = (packageDir: string): Record<string, string> => {
  const dist = join(packageDir, "dist");
  const files: Record<string, string> = {};
  for (const name of readdirSync(dist).sort()) {
    files[name] = readFileSync(join(dist, name), "utf8");
  }
  return files;
};

const gh664LogLines = (text: string): string[] =>
  text.split("\n").filter((line) => line.startsWith("build-once:"));

if (GH664_OUTCOME === "keep")
  describe("GH-664 invocation-scoped validated build helper", () => {
    test("TC-02 an unchanged second hook in one validated invocation reuses each package once and logs bounded relative lines", () => {
      const fixture = createGh664Fixture("reuse");
      try {
        gh664ValidMarker(fixture);
        const first = gh664RunHook(fixture, "core");
        expect(first.status, first.stderr).toBe(0);
        expect(gh664Counts(fixture, "core")).toBe(1);
        expect(gh664Counts(fixture, "cli")).toBe(0);
        const second = gh664RunHook(fixture, "core");
        expect(second.status, second.stderr).toBe(0);
        expect(gh664Counts(fixture, "core")).toBe(1);
        const lines = gh664LogLines(`${first.stdout}${second.stdout}`);
        expect(lines.some((line) => line.includes("reuse packages/core"))).toBe(true);
        for (const line of lines) {
          expect(line.length).toBeLessThanOrEqual(240);
          expect(line).not.toContain(ROOT);
          expect(line.startsWith("/")).toBe(false);
        }
        const cliFirst = gh664RunHook(fixture, "cli");
        expect(cliFirst.status, cliFirst.stderr).toBe(0);
        expect(gh664Counts(fixture, "cli")).toBe(1);
        const cliSecond = gh664RunHook(fixture, "cli");
        expect(cliSecond.status, cliSecond.stderr).toBe(0);
        expect(gh664Counts(fixture, "cli")).toBe(1);
      } finally {
        fixture.cleanup();
      }
    }, 60_000);

    test("TC-02 source, lockfile, manifest, tsconfig, generated-input and dependency-output changes invalidate reuse before consumption", () => {
      const fixture = createGh664Fixture("invalidate");
      try {
        gh664ValidMarker(fixture);
        expect(gh664RunHook(fixture, "core").status).toBe(0);
        expect(gh664Counts(fixture, "core")).toBe(1);
        const mutate = (name: string, action: () => void): void => {
          action();
          const before = gh664Counts(fixture, "core");
          const rebuilt = gh664RunHook(fixture, "core");
          expect(rebuilt.status, `${name}: ${rebuilt.stderr}`).toBe(0);
          expect(rebuilt.stdout, name).toContain("rebuild packages/core");
          expect(gh664Counts(fixture, "core"), name).toBe(before + 1);
          const reused = gh664RunHook(fixture, "core");
          expect(reused.status, name).toBe(0);
          expect(reused.stdout, name).toContain("reuse packages/core");
          expect(gh664Counts(fixture, "core"), name).toBe(before + 1);
        };
        mutate("source", () => {
          writeFileSync(
            join(fixture.packageDir("core"), "src/index.ts"),
            'export const value = "v2";\n',
            "utf8",
          );
        });
        expect(readFileSync(join(fixture.packageDir("core"), "dist/index.js"), "utf8")).toContain(
          "v2",
        );
        mutate("lockfile", () => {
          writeFileSync(
            join(fixture.root, "pnpm-lock.yaml"),
            "lockfileVersion: '9.0'\n# changed\n",
            "utf8",
          );
        });
        mutate("manifest", () => {
          const manifestPath = join(fixture.packageDir("core"), "package.json");
          const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as Record<
            string,
            unknown
          >;
          manifest.description = "mutated manifest";
          writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
        });
        mutate("tsconfig", () => {
          writeFileSync(
            join(fixture.root, "tsconfig.json"),
            '{"compilerOptions":{"strict":true}}\n',
            "utf8",
          );
        });
        mutate("generated-input", () => {
          writeFileSync(
            join(fixture.root, "scripts/checks/exports-parity.ts"),
            "export {};\n// changed\n",
            "utf8",
          );
        });
        expect(gh664RunHook(fixture, "cli").status).toBe(0);
        expect(gh664Counts(fixture, "cli")).toBe(1);
        expect(gh664RunHook(fixture, "cli").status).toBe(0);
        expect(gh664Counts(fixture, "cli")).toBe(1);
        writeFileSync(
          join(fixture.packageDir("core"), "src/index.ts"),
          'export const value = "v3";\n',
          "utf8",
        );
        expect(gh664RunHook(fixture, "core").status).toBe(0);
        const cliAfterCoreChange = gh664RunHook(fixture, "cli");
        expect(cliAfterCoreChange.status, cliAfterCoreChange.stderr).toBe(0);
        expect(cliAfterCoreChange.stdout).toContain("rebuild packages/cli");
        expect(gh664Counts(fixture, "cli")).toBe(2);
      } finally {
        fixture.cleanup();
      }
    }, 60_000);

    test("TC-02 missing or corrupt dist output rebuilds and rebuilt bytes and declarations equal a from-scratch reference", () => {
      const fixture = createGh664Fixture("parity");
      try {
        gh664ValidMarker(fixture);
        expect(gh664RunHook(fixture, "core").status).toBe(0);
        expect(gh664Counts(fixture, "core")).toBe(1);
        const referenceDir = join(fixture.root, "tmp/ref-core");
        mkdirSync(join(referenceDir, "src"), { recursive: true });
        writeFileSync(
          join(referenceDir, "src/index.ts"),
          readFileSync(join(fixture.packageDir("core"), "src/index.ts"), "utf8"),
          "utf8",
        );
        writeFileSync(
          join(referenceDir, "build.ts"),
          readFileSync(join(fixture.packageDir("core"), "build.ts"), "utf8"),
          "utf8",
        );
        const referenceEnv: NodeJS.ProcessEnv = { ...process.env };
        delete referenceEnv.JAISHIP_BUILD_INVOCATION_TOKEN;
        referenceEnv.GH664_COUNTS_DIR = join(fixture.root, "tmp/ref-counts");
        const reference = spawnSync("bun", ["run", "build.ts"], {
          cwd: referenceDir,
          encoding: "utf8",
          env: referenceEnv,
        });
        expect(reference.status, reference.stderr).toBe(0);
        const referenceFiles = gh664DistFiles(referenceDir);
        expect(referenceFiles["index.d.ts"]).toContain("declare const value");
        expect(gh664DistFiles(fixture.packageDir("core"))).toEqual(referenceFiles);

        rmSync(join(fixture.packageDir("core"), "dist/index.js"), { force: true });
        const missing = gh664RunHook(fixture, "core");
        expect(missing.status, missing.stderr).toBe(0);
        expect(missing.stdout).toContain("rebuild packages/core");
        expect(gh664Counts(fixture, "core")).toBe(2);
        expect(gh664DistFiles(fixture.packageDir("core"))).toEqual(referenceFiles);

        writeFileSync(join(fixture.packageDir("core"), "dist/index.d.ts"), "corrupt\n", "utf8");
        const corrupt = gh664RunHook(fixture, "core");
        expect(corrupt.status, corrupt.stderr).toBe(0);
        expect(corrupt.stdout).toContain("rebuild packages/core");
        expect(gh664Counts(fixture, "core")).toBe(3);
        expect(gh664DistFiles(fixture.packageDir("core"))).toEqual(referenceFiles);
      } finally {
        fixture.cleanup();
      }
    }, 60_000);

    test("TC-03 standalone build, typecheck, test and affected-test without a parent token always build required packages", () => {
      const fixture = createGh664Fixture("standalone");
      try {
        for (const script of ["build", "typecheck", "test", "test:affected:run"]) {
          gh664ResetCounts(fixture);
          const env: NodeJS.ProcessEnv = { ...process.env };
          delete env.JAISHIP_BUILD_INVOCATION_TOKEN;
          const result = spawnSync("pnpm", [script], {
            cwd: fixture.root,
            encoding: "utf8",
            env,
          });
          expect(result.status, `${script}: ${result.stderr}`).toBe(0);
          expect(gh664Counts(fixture, "core"), script).toBe(1);
          expect(gh664Counts(fixture, "cli"), script).toBe(1);
          expect(existsSync(join(fixture.scratchBase, "invocations"))).toBe(false);
        }
      } finally {
        fixture.cleanup();
      }
    }, 90_000);

    test("TC-03 a fresh checkout builds and foreign, stale or mismatched marker/token never authorizes reuse", () => {
      const fixture = createGh664Fixture("isolation");
      try {
        const fresh = gh664RunHook(fixture, "core");
        expect(fresh.status, fresh.stderr).toBe(0);
        expect(gh664Counts(fixture, "core")).toBe(1);
        expect(existsSync(join(fixture.packageDir("core"), "dist/index.js"))).toBe(true);

        gh664WriteMarker(fixture, { pid: 999_999, startedMs: 1 });
        const stale = gh664RunHook(fixture, "core");
        expect(stale.status, stale.stderr).toBe(0);
        expect(stale.stdout).toContain("build packages/core");
        expect(gh664Counts(fixture, "core")).toBe(2);

        const decoy = spawn("sleep", ["30"], { stdio: "ignore" });
        try {
          const decoyPid = decoy.pid;
          if (decoyPid === undefined) throw new Error("the decoy process has no pid");
          const foreignStarted = gh664ProcStartMs(decoyPid);
          if (foreignStarted === undefined)
            throw new Error("the decoy process stat is unavailable");
          gh664WriteMarker(fixture, { pid: decoyPid, startedMs: foreignStarted });
          const foreign = gh664RunHook(fixture, "core");
          expect(foreign.status, foreign.stderr).toBe(0);
          expect(foreign.stdout).toContain("build packages/core");
          expect(gh664Counts(fixture, "core")).toBe(3);
        } finally {
          decoy.kill("SIGKILL");
        }

        gh664ValidMarker(fixture, "gh664-valid-token");
        const wrongToken = gh664RunHook(fixture, "core", {
          JAISHIP_BUILD_INVOCATION_TOKEN: "gh664-wrong-token",
        });
        expect(wrongToken.status, wrongToken.stderr).toBe(0);
        expect(wrongToken.stdout).toContain("build packages/core");
        expect(gh664Counts(fixture, "core")).toBe(4);

        const matchingToken = gh664RunHook(fixture, "core", {
          JAISHIP_BUILD_INVOCATION_TOKEN: "gh664-valid-token",
        });
        expect(matchingToken.status, matchingToken.stderr).toBe(0);
        expect(matchingToken.stdout).toContain("build packages/core");
        expect(gh664Counts(fixture, "core")).toBe(5);
        const matchingReuse = gh664RunHook(fixture, "core", {
          JAISHIP_BUILD_INVOCATION_TOKEN: "gh664-valid-token",
        });
        expect(matchingReuse.status, matchingReuse.stderr).toBe(0);
        expect(matchingReuse.stdout).toContain("reuse packages/core");
        expect(gh664Counts(fixture, "core")).toBe(5);

        const startedMs = gh664ProcStartMs(process.pid);
        if (startedMs === undefined) throw new Error("the test process stat is unavailable");
        const markerDir = join(fixture.scratchBase, "invocations", `${process.pid}-${startedMs}`);
        writeFileSync(join(markerDir, "marker.json"), "{ malformed\n", "utf8");
        const malformed = gh664RunHook(fixture, "core");
        expect(malformed.status, malformed.stderr).toBe(0);
        expect(malformed.stdout).toContain("build packages/core");
        expect(gh664Counts(fixture, "core")).toBe(6);
      } finally {
        fixture.cleanup();
      }
    }, 60_000);

    test("TC-03 a failed build records no reusable state so the next run rebuilds", () => {
      const fixture = createGh664Fixture("fail");
      try {
        gh664ValidMarker(fixture);
        const first = gh664RunHook(fixture, "core");
        expect(first.status, first.stderr).toBe(0);
        expect(gh664Counts(fixture, "core")).toBe(1);
        mkdirSync(join(fixture.root, "tmp"), { recursive: true });
        writeFileSync(join(fixture.root, "tmp/fail-core"), "1\n", "utf8");
        writeFileSync(
          join(fixture.packageDir("core"), "src/index.ts"),
          'export const value = "v-failing";\n',
          "utf8",
        );
        const failed = gh664RunHook(fixture, "core");
        expect(failed.status).not.toBe(0);
        expect(gh664Counts(fixture, "core")).toBe(2);
        rmSync(join(fixture.root, "tmp/fail-core"), { force: true });
        const retried = gh664RunHook(fixture, "core");
        expect(retried.status, retried.stderr).toBe(0);
        expect(retried.stdout).toContain("rebuild packages/core");
        expect(retried.stdout).not.toContain("reuse packages/core");
        expect(gh664Counts(fixture, "core")).toBe(3);
        const reused = gh664RunHook(fixture, "core");
        expect(reused.status, reused.stderr).toBe(0);
        expect(reused.stdout).toContain("reuse packages/core");
        expect(gh664Counts(fixture, "core")).toBe(3);
      } finally {
        fixture.cleanup();
      }
    }, 60_000);

    test("TC-03 unrelated concurrent invocations in one workspace stay isolated and release their own markers", async () => {
      const fixture = createGh664Fixture("concurrent");
      const runCheck = (): Promise<number> => {
        const env: NodeJS.ProcessEnv = { ...process.env };
        delete env.JAISHIP_BUILD_INVOCATION_TOKEN;
        return new Promise((resolvePromise) => {
          const child = spawn("pnpm", ["check"], { cwd: fixture.root, env });
          child.on("close", (code) => resolvePromise(code ?? 1));
          child.on("error", () => resolvePromise(1));
        });
      };
      try {
        const statuses = await Promise.all([runCheck(), runCheck()]);
        expect(statuses).toEqual([0, 0]);
        expect(gh664Counts(fixture, "core")).toBe(2);
        expect(gh664Counts(fixture, "cli")).toBe(2);
        const invocations = join(fixture.scratchBase, "invocations");
        const leftovers = existsSync(invocations) ? readdirSync(invocations) : [];
        expect(leftovers).toEqual([]);
      } finally {
        fixture.cleanup();
      }
    }, 120_000);

    test("TC-02 run without the -- separator refuses the no-separator form with a usage line and exit 2", () => {
      const fixture = createGh664Fixture("no-separator");
      try {
        for (const args of [
          ["run", "--package", ".", "bun", "run", "build.ts"],
          ["run", "--package=.", "bun", "run", "build.ts"],
        ]) {
          const result = spawnSync("bun", [GH664_BUILD_ONCE, ...args], {
            cwd: fixture.packageDir("core"),
            encoding: "utf8",
          });
          expect(result.status, result.stderr).toBe(2);
          expect(result.stderr).toContain(
            "usage: build-once run --package <dir> -- <build command...>",
          );
        }
        expect(gh664Counts(fixture, "core")).toBe(0);
        expect(existsSync(join(fixture.packageDir("core"), "dist"))).toBe(false);
      } finally {
        fixture.cleanup();
      }
    }, 60_000);

    test("TC-03 a standalone build with no validated invocation computes no input or output digests", () => {
      const fixture = createGh664Fixture("nodigest");
      try {
        const unreadableSource = join(fixture.packageDir("core"), "src/unreadable.ts");
        const unreadableOutput = join(fixture.packageDir("core"), "dist/unreadable.js");
        mkdirSync(join(fixture.packageDir("core"), "dist"), { recursive: true });
        writeFileSync(unreadableSource, "export const unreadable = 1;\n", "utf8");
        writeFileSync(unreadableOutput, "export const unreadable = 1;\n", "utf8");
        chmodSync(unreadableSource, 0o000);
        chmodSync(unreadableOutput, 0o000);
        const result = gh664RunHook(fixture, "core");
        expect(result.status, result.stderr).toBe(0);
        expect(result.stdout).toContain("build packages/core (no validated invocation)");
        expect(gh664Counts(fixture, "core")).toBe(1);
        expect(existsSync(join(fixture.scratchBase, "invocations"))).toBe(false);
      } finally {
        fixture.cleanup();
      }
    }, 60_000);

    test("TC-03 a missing proc root logs one bounded line stating marker discovery is unavailable and builds directly", () => {
      const fixture = createGh664Fixture("noproc");
      const emptyProcRoot = join(fixture.root, "empty-proc");
      const emptyPath = join(fixture.root, "empty-path");
      try {
        mkdirSync(emptyProcRoot);
        mkdirSync(emptyPath);
        const env: NodeJS.ProcessEnv = { ...process.env };
        delete env.JAISHIP_BUILD_INVOCATION_TOKEN;
        delete env.GH664_COUNTS_DIR;
        env.JAISHIP_BUILD_ONCE_PROC_ROOT = emptyProcRoot;
        env.PATH = emptyPath;
        const result = spawnSync(
          process.execPath,
          [
            GH664_BUILD_ONCE,
            "run",
            "--package",
            ".",
            "--",
            process.execPath,
            "run",
            "build.ts",
          ],
          {
            cwd: fixture.packageDir("core"),
            encoding: "utf8",
            env,
            timeout: 60_000,
          },
        );
        expect(result.status, `${result.stderr}\n${result.stdout}`).toBe(0);
        expect(readdirSync(emptyProcRoot)).toEqual([]);
        expect(existsSync(join(fixture.packageDir("core"), "dist/index.js"))).toBe(true);
        expect(gh664Counts(fixture, "core")).toBe(1);
        const fallbackLines = gh664LogLines(result.stdout).filter((line) =>
          line.includes("marker discovery unavailable (/proc); building directly"),
        );
        expect(fallbackLines.length).toBe(1);
        expect(fallbackLines[0]?.length ?? 241).toBeLessThanOrEqual(240);
        expect(fallbackLines[0]).not.toContain(ROOT);
        expect(fallbackLines[0]).not.toContain(emptyProcRoot);
        expect(fallbackLines[0]?.startsWith("/")).toBe(false);
        expect(result.stdout).toContain("build packages/core (no validated invocation)");
        expect(existsSync(join(fixture.scratchBase, "invocations"))).toBe(false);
      } finally {
        fixture.cleanup();
      }
    }, 60_000);
  });

const gh664QualityConfigYaml = (): string =>
  [
    "verify:",
    "  suite-map:",
    "    schemaVersion: delivery.verify.suite-map.v1",
    "    jobs:",
    "      - job: local",
    "        suites:",
    "          - tests",
    "          - lint",
    "    local:",
    "      - tests",
    "      - lint",
    "",
  ].join("\n");

const gh664AggregateCounts = "2 pass\n0 fail\n\nRan 2 tests across 1 file.\n";

const gh664SeedRecorderCheckout = (checkout: string): void => {
  writeFileSync(join(checkout, ".gitignore"), "tmp/\n", "utf8");
  writeFileSync(join(checkout, "pnpm-workspace.yaml"), 'packages:\n  - "packages/*"\n', "utf8");
  for (const definition of [
    { label: "core", name: "@delivery-os/core", deps: [] as string[] },
    { label: "cli", name: "@delivery-os/cli", deps: ["@delivery-os/core"] },
  ]) {
    const dir = join(checkout, "packages", definition.label);
    mkdirSync(join(dir, "src"), { recursive: true });
    writeFileSync(
      join(dir, "package.json"),
      `${JSON.stringify(
        {
          name: definition.name,
          version: "0.0.0",
          private: true,
          ...(definition.deps.length === 0
            ? {}
            : {
                dependencies: Object.fromEntries(
                  definition.deps.map((dep) => [dep, "workspace:*"]),
                ),
              }),
          scripts: {
            build: `bun run ${GH664_BUILD_ONCE} run --package . -- bun run build.ts`,
          },
        },
        null,
        2,
      )}\n`,
      "utf8",
    );
    writeFileSync(join(dir, "build.ts"), gh664BuildScript(definition.label), "utf8");
    writeFileSync(join(dir, "src/index.ts"), 'export const value = "v1";\n', "utf8");
  }
};

const gh664RecorderMarkerDirs = (checkout: string): string[] => {
  const base = join(checkout, "tmp/tmpdir/build-once-invocations/invocations");
  if (!existsSync(base)) return [];
  return readdirSync(base).sort();
};

const gh664MarkerOf = (checkout: string): Record<string, unknown> | undefined => {
  const dirs = gh664RecorderMarkerDirs(checkout);
  if (dirs.length !== 1) return undefined;
  const markerPath = join(
    checkout,
    "tmp/tmpdir/build-once-invocations/invocations",
    dirs[0] ?? "",
    "marker.json",
  );
  if (!existsSync(markerPath)) return undefined;
  return JSON.parse(readFileSync(markerPath, "utf8")) as Record<string, unknown>;
};

if (GH664_OUTCOME === "keep")
  describe("GH-664 TC-07 production recorder split-step marker and token", () => {
    test("one recorder run passes the same token to pnpm typecheck and pnpm test in order, reuses validated packages on the second step and releases the marker", async () => {
      const calls: {
        readonly file: string;
        readonly args: readonly string[];
        readonly cwd: string;
        readonly stepCredential: string | undefined;
        readonly markerDuringCall: Record<string, unknown> | undefined;
        readonly buildStatuses: readonly number[];
      }[] = [];
      const harnessRef: { current?: ReturnType<typeof createVerifyGatesProductionHarness> } = {};
      const spawnRunner: HarnessSpawnRunner = async (file, args, options) => {
        const current = harnessRef.current;
        if (current === undefined) throw new Error("harness is not ready");
        const markerDuringCall = gh664MarkerOf(current.checkout);
        const env: NodeJS.ProcessEnv = { ...process.env, ...options.env };
        env.PATH = process.env.PATH ?? "/usr/bin:/bin";
        const buildStatuses: number[] = [];
        for (const label of ["core", "cli"]) {
          const built = spawnSync(
            "bun",
            [GH664_BUILD_ONCE, "run", "--package", ".", "--", "bun", "run", "build.ts"],
            { cwd: join(current.checkout, "packages", label), encoding: "utf8", env },
          );
          buildStatuses.push(built.status ?? 1);
        }
        calls.push({
          file,
          args: [...args],
          cwd: options.cwd,
          stepCredential: options.env.JAISHIP_BUILD_INVOCATION_TOKEN,
          markerDuringCall,
          buildStatuses,
        });
        return { stdout: gh664AggregateCounts, stderr: "", status: 0, timedOut: false };
      };
      const harness = createVerifyGatesProductionHarness({
        label: "gh664-recorder-split",
        packageJson: {
          scripts: {
            check: "pnpm typecheck && pnpm test",
            pretypecheck: "pnpm build",
            pretest: "pnpm build",
            build: "pnpm -r build",
            typecheck: "tsc --noEmit",
            test: "bun test",
          },
        },
        configYaml: gh664QualityConfigYaml(),
        spawnRunner,
        clockMs: () => Date.now(),
      });
      harnessRef.current = harness;
      try {
        gh664SeedRecorderCheckout(harness.checkout);
        const built = await harness.run([
          "--json",
          "verify",
          "gates",
          VG_PROD_REF,
          "--quality-gates",
        ]);
        expect(built.exitCode, `${built.stdout}\n${built.stderr}`).toBe(0);
        expect(calls.map((call) => [call.file, ...call.args])).toEqual([
          ["pnpm", "typecheck"],
          ["pnpm", "test"],
        ]);
        expect(calls.every((call) => call.cwd === harness.checkout)).toBe(true);
        const token = calls[0]?.stepCredential;
        expect(typeof token).toBe("string");
        expect(token?.length ?? 0).toBeGreaterThan(0);
        expect(calls[1]?.stepCredential).toBe(token);
        for (const call of calls) {
          expect(call.buildStatuses).toEqual([0, 0]);
          expect(call.markerDuringCall).toMatchObject({
            version: 1,
            token,
            ownerPid: process.pid,
            kind: "recorder",
          });
        }
        const ownerStartedMs = calls[0]?.markerDuringCall?.ownerStartedMs;
        expect(typeof ownerStartedMs).toBe("number");
        expect(calls[1]?.markerDuringCall?.ownerStartedMs).toBe(ownerStartedMs);
        expect(gh664CountsForCheckout(harness.checkout, "core")).toBe(1);
        expect(gh664CountsForCheckout(harness.checkout, "cli")).toBe(1);
        expect(gh664RecorderMarkerDirs(harness.checkout)).toEqual([]);
      } finally {
        harness.dispose();
      }
    }, 120_000);

    test("a failing recorder step stops further steps preserving status and releases the marker", async () => {
      const calls: string[] = [];
      let markerSeen = false;
      const harnessRef: { current?: ReturnType<typeof createVerifyGatesProductionHarness> } = {};
      const spawnRunner: HarnessSpawnRunner = async (file, args) => {
        calls.push(`${file} ${args.join(" ")}`);
        const current = harnessRef.current;
        if (current !== undefined && gh664MarkerOf(current.checkout) !== undefined)
          markerSeen = true;
        return { stdout: "", stderr: "failed", status: 3, timedOut: false };
      };
      const harness = createVerifyGatesProductionHarness({
        label: "gh664-recorder-fail",
        packageJson: { scripts: { check: "pnpm typecheck && pnpm test" } },
        configYaml: gh664QualityConfigYaml(),
        spawnRunner,
        clockMs: () => Date.now(),
      });
      harnessRef.current = harness;
      try {
        writeFileSync(join(harness.checkout, ".gitignore"), "tmp/\n", "utf8");
        writeFileSync(
          join(harness.checkout, "pnpm-workspace.yaml"),
          'packages:\n  - "packages/*"\n',
          "utf8",
        );
        const failed = await harness.run([
          "--json",
          "verify",
          "gates",
          VG_PROD_REF,
          "--quality-gates",
        ]);
        expect(failed.exitCode).toBe(1);
        expect(calls).toEqual(["pnpm typecheck"]);
        expect(markerSeen).toBe(true);
        expect(gh664RecorderMarkerDirs(harness.checkout)).toEqual([]);
      } finally {
        harness.dispose();
      }
    }, 60_000);

    test("a timed-out recorder step stops further steps and releases the marker", async () => {
      const calls: string[] = [];
      let markerSeen = false;
      const harnessRef: { current?: ReturnType<typeof createVerifyGatesProductionHarness> } = {};
      const spawnRunner: HarnessSpawnRunner = async (file, args) => {
        calls.push(`${file} ${args.join(" ")}`);
        const current = harnessRef.current;
        if (current !== undefined && gh664MarkerOf(current.checkout) !== undefined)
          markerSeen = true;
        return { stdout: "", stderr: "timed out", status: 143, timedOut: true };
      };
      const harness = createVerifyGatesProductionHarness({
        label: "gh664-recorder-timeout",
        packageJson: { scripts: { check: "pnpm typecheck && pnpm test" } },
        configYaml: gh664QualityConfigYaml(),
        spawnRunner,
        clockMs: () => Date.now(),
      });
      harnessRef.current = harness;
      try {
        writeFileSync(join(harness.checkout, ".gitignore"), "tmp/\n", "utf8");
        writeFileSync(
          join(harness.checkout, "pnpm-workspace.yaml"),
          'packages:\n  - "packages/*"\n',
          "utf8",
        );
        const timedOut = await harness.run([
          "--json",
          "verify",
          "gates",
          VG_PROD_REF,
          "--quality-gates",
        ]);
        expect(timedOut.exitCode).toBe(1);
        expect(calls).toEqual(["pnpm typecheck"]);
        expect(markerSeen).toBe(true);
        expect(gh664RecorderMarkerDirs(harness.checkout)).toEqual([]);
      } finally {
        harness.dispose();
      }
    }, 60_000);

    test("the single-spawn path keeps base environment and creates no recorder marker", async () => {
      const calls: {
        readonly file: string;
        readonly args: readonly string[];
        readonly stepCredential: string | undefined;
      }[] = [];
      const spawnRunner: HarnessSpawnRunner = async (file, args, options) => {
        calls.push({
          file,
          args: [...args],
          stepCredential: options.env.JAISHIP_BUILD_INVOCATION_TOKEN,
        });
        return { stdout: gh664AggregateCounts, stderr: "", status: 0, timedOut: false };
      };
      const harness = createVerifyGatesProductionHarness({
        label: "gh664-recorder-single",
        packageJson: { scripts: { check: "pnpm build" } },
        configYaml: gh664QualityConfigYaml(),
        spawnRunner,
        clockMs: () => Date.now(),
      });
      try {
        writeFileSync(join(harness.checkout, ".gitignore"), "tmp/\n", "utf8");
        writeFileSync(
          join(harness.checkout, "pnpm-workspace.yaml"),
          'packages:\n  - "packages/*"\n',
          "utf8",
        );
        const single = await harness.run([
          "--json",
          "verify",
          "gates",
          VG_PROD_REF,
          "--quality-gates",
        ]);
        expect(single.exitCode, `${single.stdout}\n${single.stderr}`).toBe(0);
        expect(calls).toEqual([{ file: "bun", args: ["run", "check"], stepCredential: undefined }]);
        expect(gh664RecorderMarkerDirs(harness.checkout)).toEqual([]);
      } finally {
        harness.dispose();
      }
    }, 60_000);
  });

type Gh664HookRecord = {
  readonly perPackageBuilds: Readonly<Record<string, number>>;
  readonly wallMs: number;
};

type Gh664CandidateRecord = {
  readonly cold: Gh664HookRecord;
  readonly warm: Gh664HookRecord;
  readonly endToEndWallMs: number;
  readonly validationCostMs: number;
};

type Gh664EntryRecord = {
  readonly id: string;
  readonly label: string;
  readonly keep: Gh664CandidateRecord;
  readonly direct: Gh664CandidateRecord;
};

type Gh664MeasurementDriver = {
  readonly description: string;
  readonly rootEntry: string;
  readonly recorderEntry: string;
};

type Gh664MeasurementRecord = {
  readonly schema: string;
  readonly candidateHead: string;
  readonly directCandidate: { readonly pin: string; readonly description: string };
  readonly driver: Gh664MeasurementDriver;
  readonly packages: readonly string[];
  readonly entryPoints: readonly Gh664EntryRecord[];
  readonly outcome: "keep" | "revert";
};

const GH664_ENTRY_IDS = ["pnpm-check-pre-hooks", "recorder-split-steps"] as const;

const gh664IsRecordValue = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const gh664FiniteNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

const gh664ValidateCounts = (
  packages: readonly string[],
  label: string,
  counts: unknown,
  failures: string[],
  checkAtMostOne: boolean,
): Record<string, number> => {
  const normalized: Record<string, number> = {};
  if (!gh664IsRecordValue(counts)) {
    failures.push(`${label}: per-package build counts missing`);
    return normalized;
  }
  for (const packageName of packages) {
    const value = counts[packageName];
    if (!gh664FiniteNumber(value) || value < 0 || !Number.isInteger(value)) {
      failures.push(`${label}: build count missing or invalid for ${packageName}`);
      continue;
    }
    normalized[packageName] = value;
    if (checkAtMostOne && value > 1) {
      failures.push(`${label}: warm build count for ${packageName} exceeds one (${value})`);
    }
  }
  for (const key of Object.keys(counts)) {
    if (!packages.includes(key)) failures.push(`${label}: unknown package ${key}`);
  }
  return normalized;
};

const gh664EntryNetSavingMs = (entry: Gh664EntryRecord): number =>
  entry.direct.warm.wallMs - entry.keep.warm.wallMs;

const gh664EntryColdRegressed = (entry: Gh664EntryRecord): boolean =>
  entry.keep.endToEndWallMs > entry.direct.endToEndWallMs;

const gh664ValidateMeasurementRecord = (record: unknown): string[] => {
  const failures: string[] = [];
  if (!gh664IsRecordValue(record)) return ["measurement record is not an object"];
  if (record.schema !== "gh-664-measurement.v1") failures.push("measurement schema is invalid");
  if (typeof record.candidateHead !== "string" || record.candidateHead.length < 7) {
    failures.push("candidate head is missing");
  }
  const direct = record.directCandidate;
  if (
    !gh664IsRecordValue(direct) ||
    typeof direct.pin !== "string" ||
    direct.pin.length === 0 ||
    typeof direct.description !== "string" ||
    direct.description.length === 0
  ) {
    failures.push("direct-build candidate reference is missing");
  }
  const driver = record.driver;
  if (
    !gh664IsRecordValue(driver) ||
    typeof driver.description !== "string" ||
    driver.description.trim().length === 0
  ) {
    failures.push("measurement driver disclosure is missing");
  } else {
    if (
      typeof driver.rootEntry !== "string" ||
      !/non-stubbed/iu.test(driver.rootEntry) ||
      !/pnpm check/iu.test(driver.rootEntry) ||
      !/(21-step|twenty-one-step|twenty-one step)/iu.test(driver.rootEntry)
    ) {
      failures.push(
        "measurement driver root entry must disclose the real non-stubbed 21-step pnpm check",
      );
    }
    if (
      typeof driver.recorderEntry !== "string" ||
      !/production/iu.test(driver.recorderEntry) ||
      !/runAggregate/u.test(driver.recorderEntry)
    ) {
      failures.push(
        "measurement driver recorder entry must disclose the production runAggregate split-step composition",
      );
    }
  }
  const packagesRaw = record.packages;
  const packages =
    Array.isArray(packagesRaw) && packagesRaw.every((entry) => typeof entry === "string")
      ? (packagesRaw as readonly string[])
      : [];
  if (packages.length === 0) failures.push("package list is missing");
  const entriesRaw = record.entryPoints;
  if (!Array.isArray(entriesRaw)) {
    failures.push("entry point rows are missing");
    return failures;
  }
  const entries = entriesRaw.filter(gh664IsRecordValue) as unknown as readonly Gh664EntryRecord[];
  if (entries.length !== entriesRaw.length) failures.push("an entry point row is not an object");
  for (const id of GH664_ENTRY_IDS) {
    const entry = entries.find((candidate) => candidate.id === id);
    if (entry === undefined) {
      failures.push(`entry point row missing for ${id}`);
      continue;
    }
    const label = typeof entry.label === "string" ? entry.label : "";
    if (id === "pnpm-check-pre-hooks") {
      if (!/non-stubbed/iu.test(label) || !/21-step/iu.test(label) || !/pnpm check/iu.test(label)) {
        failures.push(
          "entry point pnpm-check-pre-hooks label must name the real non-stubbed 21-step pnpm check",
        );
      }
    } else if (!/production/iu.test(label) || !/runAggregate/u.test(label)) {
      failures.push(
        "entry point recorder-split-steps label must name the production runAggregate split-step composition",
      );
    }
  }
  let shouldKeep = entries.length > 0;
  const savingFailures: string[] = [];
  const coldFailures: string[] = [];
  for (const entry of entries) {
    const label = `${String(entry.id)}`;
    for (const side of ["keep", "direct"] as const) {
      const candidate = entry[side];
      if (!gh664IsRecordValue(candidate)) {
        failures.push(`${label} ${side}: candidate record missing`);
        shouldKeep = false;
        continue;
      }
      const coldCounts = gh664ValidateCounts(
        packages,
        `${label} ${side} cold`,
        gh664IsRecordValue(candidate.cold) ? candidate.cold.perPackageBuilds : undefined,
        failures,
        false,
      );
      const warmCounts = gh664ValidateCounts(
        packages,
        `${label} ${side} warm`,
        gh664IsRecordValue(candidate.warm) ? candidate.warm.perPackageBuilds : undefined,
        failures,
        side === "keep",
      );
      for (const packageName of packages) {
        const coldValue = gh664IsRecordValue(candidate.cold)
          ? (candidate.cold.perPackageBuilds as Record<string, unknown> | undefined)?.[packageName]
          : undefined;
        if (!gh664FiniteNumber(coldValue) || coldValue < 1) {
          failures.push(
            `${label} ${side} cold: per-package build count for ${packageName} must be at least one`,
          );
        }
        if (
          side === "keep" &&
          warmCounts[packageName] !== undefined &&
          coldCounts[packageName] !== undefined
        ) {
          if (coldCounts[packageName] + warmCounts[packageName] > 1) {
            failures.push(
              `${label} keep: total invocation build count for ${packageName} exceeds one`,
            );
          }
        }
      }
      if (
        !gh664IsRecordValue(candidate.cold) ||
        !gh664FiniteNumber(candidate.cold.wallMs) ||
        candidate.cold.wallMs <= 0
      ) {
        failures.push(`${label} ${side}: cold wall time missing`);
      }
      if (
        !gh664IsRecordValue(candidate.warm) ||
        !gh664FiniteNumber(candidate.warm.wallMs) ||
        candidate.warm.wallMs <= 0
      ) {
        failures.push(`${label} ${side}: warm wall time missing`);
      }
      if (!gh664FiniteNumber(candidate.endToEndWallMs) || candidate.endToEndWallMs <= 0) {
        failures.push(`${label} ${side}: end-to-end wall time missing`);
      }
      if (!gh664FiniteNumber(candidate.validationCostMs) || candidate.validationCostMs < 0) {
        failures.push(`${label} ${side}: validation cost missing`);
      }
    }
  }
  for (const entry of entries) {
    const label = `${String(entry.id)}`;
    if (!gh664IsRecordValue(entry.keep) || !gh664IsRecordValue(entry.direct)) continue;
    const netSaving = gh664EntryNetSavingMs(entry);
    if (!(netSaving > 0)) {
      savingFailures.push(
        `${label}: net saving after validation cost is not positive (${netSaving} ms)`,
      );
    }
    if (gh664EntryColdRegressed(entry)) {
      coldFailures.push(
        `${label}: cold-run wall time regressed against the direct-build candidate`,
      );
    }
  }
  shouldKeep = shouldKeep && savingFailures.length === 0 && coldFailures.length === 0;
  const outcome = record.outcome;
  if (outcome !== "keep" && outcome !== "revert") {
    failures.push("outcome must be keep or revert");
  } else if (outcome === "keep" && !shouldKeep) {
    failures.push(...savingFailures, ...coldFailures);
    failures.push(
      "outcome keep is not supported by positive after-cost saving on both entry points",
    );
  } else if (outcome === "revert" && shouldKeep) {
    failures.push("outcome revert mismatches the recorded net-benefit arithmetic");
  }
  return failures;
};

const gh664Packages = ["adapters", "cli", "core", "mcp", "opencode", "testkit"] as const;

const gh664CountsAll = (value: number): Record<string, number> =>
  Object.fromEntries(gh664Packages.map((name) => [name, value]));

const gh664FixtureEntry = (input: {
  readonly id: string;
  readonly keepColdWallMs?: number;
  readonly keepWarmWallMs: number;
  readonly keepValidationCostMs?: number;
  readonly directColdWallMs?: number;
  readonly directWarmWallMs: number;
  readonly keepWarmCounts?: Record<string, number>;
}): Gh664EntryRecord => ({
  id: input.id,
  label:
    input.id === "pnpm-check-pre-hooks"
      ? "real committed non-stubbed 21-step pnpm check"
      : "production runAggregate recorder split-step entry point",
  keep: {
    cold: {
      perPackageBuilds: gh664CountsAll(1),
      wallMs: input.keepColdWallMs ?? 5_000,
    },
    warm: {
      perPackageBuilds: input.keepWarmCounts ?? gh664CountsAll(0),
      wallMs: input.keepWarmWallMs,
    },
    endToEndWallMs: (input.keepColdWallMs ?? 5_000) + input.keepWarmWallMs + 20_000,
    validationCostMs: input.keepValidationCostMs ?? 300,
  },
  direct: {
    cold: { perPackageBuilds: gh664CountsAll(1), wallMs: input.directColdWallMs ?? 5_000 },
    warm: { perPackageBuilds: gh664CountsAll(1), wallMs: input.directWarmWallMs },
    endToEndWallMs: (input.directColdWallMs ?? 5_000) + input.directWarmWallMs + 20_000,
    validationCostMs: 0,
  },
});

const gh664FixtureRecord = (
  overrides: Partial<Gh664MeasurementRecord> = {},
  entries: readonly Gh664EntryRecord[] = [
    gh664FixtureEntry({
      id: "pnpm-check-pre-hooks",
      keepWarmWallMs: 400,
      directWarmWallMs: 8_000,
    }),
    gh664FixtureEntry({
      id: "recorder-split-steps",
      keepWarmWallMs: 450,
      directWarmWallMs: 8_200,
    }),
  ],
): Gh664MeasurementRecord => ({
  schema: "gh-664-measurement.v1",
  candidateHead: "1234567890abcdef1234567890abcdef12345678",
  directCandidate: {
    pin: "direct-build-candidate-diff",
    description: "direct root pre-hooks and package build scripts",
  },
  driver: {
    description: "literal fixture driver disclosure",
    rootEntry:
      "real committed non-stubbed 21-step pnpm check with lazy root open and postcheck close",
    recorderEntry: "production runAggregate split-step composition with production-minted markers",
  },
  packages: [...gh664Packages],
  entryPoints: [...entries],
  outcome: "keep",
  ...overrides,
});

describe("GH-664 TC-01 measurement fixture arithmetic and outcome decision", () => {
  test("positive after-cost saving on both entry points selects keep and warm keep builds stay at most one per package", () => {
    const record = gh664FixtureRecord();
    expect(gh664ValidateMeasurementRecord(record)).toEqual([]);
    for (const entry of record.entryPoints) {
      expect(gh664EntryNetSavingMs(entry)).toBeGreaterThan(0);
      expect(gh664EntryColdRegressed(entry)).toBe(false);
      for (const packageName of record.packages) {
        expect(entry.keep.cold.perPackageBuilds[packageName]).toBe(1);
        expect(entry.keep.warm.perPackageBuilds[packageName]).toBe(0);
        expect(entry.direct.warm.perPackageBuilds[packageName]).toBe(1);
      }
    }
  }, 30_000);

  test("net loss, inconclusive equal timings or cold regression selects revert and rejects a keep claim", () => {
    const netLoss = gh664FixtureRecord({ outcome: "revert" }, [
      gh664FixtureEntry({
        id: "pnpm-check-pre-hooks",
        keepWarmWallMs: 8_500,
        directWarmWallMs: 8_000,
      }),
      gh664FixtureEntry({
        id: "recorder-split-steps",
        keepWarmWallMs: 8_600,
        directWarmWallMs: 8_200,
      }),
    ]);
    expect(gh664ValidateMeasurementRecord(netLoss)).toEqual([]);
    expect(gh664ValidateMeasurementRecord({ ...netLoss, outcome: "keep" }).join("\n")).toContain(
      "outcome keep is not supported",
    );

    const inconclusive = gh664FixtureRecord({ outcome: "revert" }, [
      gh664FixtureEntry({
        id: "pnpm-check-pre-hooks",
        keepWarmWallMs: 8_000,
        directWarmWallMs: 8_000,
      }),
      gh664FixtureEntry({
        id: "recorder-split-steps",
        keepWarmWallMs: 8_200,
        directWarmWallMs: 8_200,
      }),
    ]);
    expect(gh664ValidateMeasurementRecord(inconclusive)).toEqual([]);
    expect(
      gh664ValidateMeasurementRecord({ ...inconclusive, outcome: "keep" }).join("\n"),
    ).toContain("not positive");

    const regressedEntry = gh664FixtureEntry({
      id: "pnpm-check-pre-hooks",
      keepColdWallMs: 6_000,
      directColdWallMs: 5_000,
      keepWarmWallMs: 400,
      directWarmWallMs: 8_000,
    });
    const coldRegression = gh664FixtureRecord({ outcome: "revert" }, [
      {
        ...regressedEntry,
        keep: {
          ...regressedEntry.keep,
          endToEndWallMs: regressedEntry.direct.endToEndWallMs + 1_000,
        },
      },
      gh664FixtureEntry({
        id: "recorder-split-steps",
        keepWarmWallMs: 450,
        directWarmWallMs: 8_200,
      }),
    ]);
    expect(gh664ValidateMeasurementRecord(coldRegression)).toEqual([]);
    expect(
      gh664ValidateMeasurementRecord({ ...coldRegression, outcome: "keep" }).join("\n"),
    ).toContain("cold-run wall time regressed");

    const repeatedKeep = gh664FixtureRecord({}, [
      gh664FixtureEntry({
        id: "pnpm-check-pre-hooks",
        keepWarmWallMs: 400,
        directWarmWallMs: 8_000,
        keepWarmCounts: gh664CountsAll(1),
      }),
      gh664FixtureEntry({
        id: "recorder-split-steps",
        keepWarmWallMs: 450,
        directWarmWallMs: 8_200,
      }),
    ]);
    expect(gh664ValidateMeasurementRecord(repeatedKeep).join("\n")).toContain(
      "total invocation build count for adapters exceeds one",
    );
    expect(
      gh664ValidateMeasurementRecord({ ...repeatedKeep, outcome: "revert" }).join("\n"),
    ).toContain("outcome revert mismatches");
  }, 30_000);
});

const GH664_MEASUREMENT_BLOCK_PATTERN = /```gh-664-measurement\s*\n([\s\S]*?)\n```/u;

const gh664ParseMeasurementMarkdown = (
  markdown: string,
): { readonly record?: unknown; readonly failures: readonly string[] } => {
  const match = GH664_MEASUREMENT_BLOCK_PATTERN.exec(markdown);
  if (match?.[1] === undefined) {
    return { failures: ["measurement.md: gh-664-measurement structured block is missing"] };
  }
  try {
    return { record: JSON.parse(match[1]) as unknown, failures: [] };
  } catch {
    return { failures: ["measurement.md: gh-664-measurement structured block is not valid JSON"] };
  }
};

const gh664ValidateMeasurementMarkdown = (markdown: string): string[] => {
  const parsed = gh664ParseMeasurementMarkdown(markdown);
  if (parsed.failures.length > 0) return [...parsed.failures];
  return gh664ValidateMeasurementRecord(parsed.record);
};

const gh664MeasurementMarkdownOf = (record: unknown): string =>
  [
    "# GH-664 measurement",
    "",
    "```gh-664-measurement",
    JSON.stringify(record, null, 2),
    "```",
    "",
  ].join("\n");

describe("GH-664 TC-11 frozen measurement evidence validator", () => {
  test("frozen outcome constant and literal fixtures record both real entry points, disclosed driver, cold/warm counts, wall times, validation cost, direct candidate and matching outcome", () => {
    expect(GH664_OUTCOME === "keep" || GH664_OUTCOME === "revert").toBe(true);
    const base = gh664FixtureRecord();
    expect(gh664ValidateMeasurementRecord(base)).toEqual([]);
    expect(base.driver.rootEntry).toContain("non-stubbed");
    expect(base.driver.rootEntry).toContain("21-step");
    expect(base.driver.recorderEntry).toContain("runAggregate");
    expect(base.entryPoints.map((entry) => entry.id)).toEqual([...GH664_ENTRY_IDS]);
    const markdown = gh664MeasurementMarkdownOf(base);
    expect(gh664ValidateMeasurementMarkdown(markdown)).toEqual([]);
    expect(markdown).not.toContain(ROOT);
  }, 30_000);

  test("planted missing entry, missing count, missing direct candidate, missing driver or mismatched outcome controls fail", () => {
    const base = gh664FixtureRecord();
    expect(gh664ValidateMeasurementMarkdown(gh664MeasurementMarkdownOf(base))).toEqual([]);

    const missingEntry = {
      ...base,
      entryPoints: base.entryPoints.filter((entry) => entry.id !== "recorder-split-steps"),
    };
    expect(
      gh664ValidateMeasurementMarkdown(gh664MeasurementMarkdownOf(missingEntry)).join("\n"),
    ).toContain("entry point row missing for recorder-split-steps");

    const missingCount = JSON.parse(JSON.stringify(base)) as {
      entryPoints: { keep: { cold: { perPackageBuilds: Record<string, number> } } }[];
    };
    const firstEntry = missingCount.entryPoints[0];
    if (firstEntry === undefined) throw new Error("fixture entry missing");
    delete firstEntry.keep.cold.perPackageBuilds.adapters;
    expect(
      gh664ValidateMeasurementMarkdown(gh664MeasurementMarkdownOf(missingCount)).join("\n"),
    ).toContain("build count missing or invalid for adapters");

    const missingDirect = { ...base, directCandidate: undefined };
    expect(
      gh664ValidateMeasurementMarkdown(gh664MeasurementMarkdownOf(missingDirect)).join("\n"),
    ).toContain("direct-build candidate reference is missing");

    const missingSchema = { ...base, schema: "other" };
    expect(
      gh664ValidateMeasurementMarkdown(gh664MeasurementMarkdownOf(missingSchema)).join("\n"),
    ).toContain("measurement schema is invalid");

    const missingDriver = { ...base, driver: undefined };
    expect(
      gh664ValidateMeasurementMarkdown(gh664MeasurementMarkdownOf(missingDriver)).join("\n"),
    ).toContain("measurement driver disclosure is missing");

    const undisclosedRoot = {
      ...base,
      driver: { ...base.driver, rootEntry: "stubbed check script" },
    };
    expect(
      gh664ValidateMeasurementMarkdown(gh664MeasurementMarkdownOf(undisclosedRoot)).join("\n"),
    ).toContain(
      "measurement driver root entry must disclose the real non-stubbed 21-step pnpm check",
    );

    const undisclosedRecorder = {
      ...base,
      driver: { ...base.driver, recorderEntry: "driver-minted marker" },
    };
    expect(
      gh664ValidateMeasurementMarkdown(gh664MeasurementMarkdownOf(undisclosedRecorder)).join("\n"),
    ).toContain(
      "measurement driver recorder entry must disclose the production runAggregate split-step composition",
    );

    const lossKeep = gh664FixtureRecord({ outcome: "keep" }, [
      gh664FixtureEntry({
        id: "pnpm-check-pre-hooks",
        keepWarmWallMs: 8_500,
        directWarmWallMs: 8_000,
      }),
      gh664FixtureEntry({
        id: "recorder-split-steps",
        keepWarmWallMs: 8_600,
        directWarmWallMs: 8_200,
      }),
    ]);
    expect(
      gh664ValidateMeasurementMarkdown(gh664MeasurementMarkdownOf(lossKeep)).join("\n"),
    ).toContain("outcome keep is not supported");

    expect(gh664ValidateMeasurementMarkdown("# no block\n")).toContain(
      "measurement.md: gh-664-measurement structured block is missing",
    );
  }, 30_000);
});

const GH664_DIRECT_PACKAGE_BUILDS: Readonly<Record<string, string>> = {
  core: "tsc -p tsconfig.json && bun run ../../scripts/checks/exports-parity.ts --generate-config-artifacts",
  cli: "tsc -p tsconfig.json",
  adapters: "tsc -p tsconfig.json",
  mcp: "tsc -p tsconfig.json",
  opencode: "tsc -p tsconfig.json",
  testkit: "tsc -p tsconfig.json",
};

const gh664CreateDirectFixture = (label: string): Gh664Fixture => {
  const fixture = createGh664Fixture(label);
  writeFileSync(
    join(fixture.root, "package.json"),
    `${JSON.stringify(
      {
        name: "gh664-direct-fixture",
        version: "0.0.0",
        private: true,
        scripts: {
          build: "pnpm -r build",
          pretypecheck: "pnpm build",
          pretest: "pnpm build",
          typecheck: "bun run noop.ts",
          test: "bun run noop.ts",
          "pretest:affected:run": "pnpm build",
          "test:affected:run": "bun run noop.ts",
        },
      },
      null,
      2,
    )}\n`,
    "utf8",
  );
  for (const packageLabel of ["core", "cli"]) {
    const manifestPath = join(fixture.packageDir(packageLabel), "package.json");
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as {
      scripts: Record<string, string>;
    };
    manifest.scripts.build = "bun run build.ts";
    writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  }
  return fixture;
};

const gh664ReferenceDist = (
  fixture: Gh664Fixture,
  packageLabel: string,
): Record<string, string> => {
  const referenceDir = join(fixture.root, `tmp/ref-direct-${packageLabel}`);
  mkdirSync(join(referenceDir, "src"), { recursive: true });
  writeFileSync(
    join(referenceDir, "src/index.ts"),
    readFileSync(join(fixture.packageDir(packageLabel), "src/index.ts"), "utf8"),
    "utf8",
  );
  writeFileSync(
    join(referenceDir, "build.ts"),
    readFileSync(join(fixture.packageDir(packageLabel), "build.ts"), "utf8"),
    "utf8",
  );
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    GH664_COUNTS_DIR: join(fixture.root, "tmp/ref-counts"),
  };
  delete env.JAISHIP_BUILD_INVOCATION_TOKEN;
  const built = spawnSync("bun", ["run", "build.ts"], { cwd: referenceDir, encoding: "utf8", env });
  expect(built.status, built.stderr).toBe(0);
  return gh664DistFiles(referenceDir);
};

if (GH664_OUTCOME === "revert") {
  describe("GH-664 revert outcome direct package builds with no helper or marker", () => {
    test("TC-02 the helper is absent, root and package scripts are direct, and a direct fixture build matches a from-scratch reference with no marker or token read", () => {
      expect(existsSync(join(ROOT, "scripts/gate/build-once.ts"))).toBe(false);
      const rootScripts =
        (
          JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as {
            scripts?: Record<string, string>;
          }
        ).scripts ?? {};
      expect(rootScripts.precheck).toBeUndefined();
      expect(rootScripts.postcheck).toBeUndefined();
      expect(rootScripts.build).toBe("pnpm -r build");
      expect(rootScripts.pretypecheck).toBe("pnpm build");
      expect(rootScripts.pretest).toBe("pnpm build");
      for (const [packageName, expected] of Object.entries(GH664_DIRECT_PACKAGE_BUILDS)) {
        const scripts =
          (
            JSON.parse(
              readFileSync(join(ROOT, "packages", packageName, "package.json"), "utf8"),
            ) as {
              scripts?: Record<string, string>;
            }
          ).scripts ?? {};
        expect(scripts.build, packageName).toBe(expected);
      }
      const fixture = gh664CreateDirectFixture("direct-parity");
      try {
        const refCore = gh664ReferenceDist(fixture, "core");
        const refCli = gh664ReferenceDist(fixture, "cli");
        const env: NodeJS.ProcessEnv = {
          ...process.env,
          JAISHIP_BUILD_INVOCATION_TOKEN: "unvalidated-parent-token",
        };
        const built = spawnSync("pnpm", ["build"], {
          cwd: fixture.root,
          encoding: "utf8",
          env,
        });
        expect(built.status, built.stderr).toBe(0);
        expect(gh664Counts(fixture, "core")).toBe(1);
        expect(gh664Counts(fixture, "cli")).toBe(1);
        expect(gh664DistFiles(fixture.packageDir("core"))).toEqual(refCore);
        expect(gh664DistFiles(fixture.packageDir("cli"))).toEqual(refCli);
        expect(existsSync(join(fixture.scratchBase, "invocations"))).toBe(false);
      } finally {
        fixture.cleanup();
      }
    }, 60_000);

    test("TC-03 standalone direct build, typecheck, test and affected-test build required packages with no marker or token directory", () => {
      expect(existsSync(join(ROOT, "scripts/gate/build-once.ts"))).toBe(false);
      const fixture = gh664CreateDirectFixture("direct-standalone");
      try {
        for (const script of ["build", "typecheck", "test", "test:affected:run"]) {
          gh664ResetCounts(fixture);
          const env: NodeJS.ProcessEnv = { ...process.env };
          delete env.JAISHIP_BUILD_INVOCATION_TOKEN;
          const result = spawnSync("pnpm", [script], {
            cwd: fixture.root,
            encoding: "utf8",
            env,
          });
          expect(result.status, `${script}: ${result.stderr}`).toBe(0);
          expect(gh664Counts(fixture, "core"), script).toBe(1);
          expect(gh664Counts(fixture, "cli"), script).toBe(1);
          expect(existsSync(join(fixture.scratchBase, "invocations"))).toBe(false);
        }
      } finally {
        fixture.cleanup();
      }
    }, 90_000);

    test("TC-07 production.ts has no marker or token composition while recorder split steps keep order, first-failure, timeout and single-spawn behaviour without marker files", async () => {
      const source = readFileSync(join(ROOT, "packages/cli/src/production.ts"), "utf8");
      expect(source).not.toContain("JAISHIP_BUILD_INVOCATION_TOKEN");
      expect(source).not.toContain("createRecorderBuildInvocation");
      expect(source).not.toContain("releaseRecorderBuildInvocation");
      expect(source).not.toContain('kind: "recorder"');
      const calls: {
        readonly file: string;
        readonly args: readonly string[];
        readonly stepCredential: string | undefined;
      }[] = [];
      let mode: "success" | "fail" | "timeout" = "success";
      const markerPresent = (checkout: string): boolean => {
        for (const candidateBase of [
          join(checkout, "tmp/tmpdir/build-once-invocations/invocations"),
          join(checkout, ".git/jaiship-build-once-invocations/invocations"),
        ]) {
          if (existsSync(candidateBase) && readdirSync(candidateBase).length > 0) return true;
        }
        return false;
      };
      const spawnRunner: HarnessSpawnRunner = async (file, args, options) => {
        calls.push({
          file,
          args: [...args],
          stepCredential: options.env.JAISHIP_BUILD_INVOCATION_TOKEN,
        });
        if (mode === "fail") return { stdout: "", stderr: "failed", status: 4, timedOut: false };
        if (mode === "timeout")
          return { stdout: "", stderr: "timeout", status: 143, timedOut: true };
        return { stdout: gh664AggregateCounts, stderr: "", status: 0, timedOut: false };
      };
      const harness = createVerifyGatesProductionHarness({
        label: "gh664-revert-recorder",
        packageJson: { scripts: { check: "pnpm typecheck && pnpm test" } },
        configYaml: gh664QualityConfigYaml(),
        spawnRunner,
        clockMs: () => Date.now(),
      });
      try {
        const success = await harness.run([
          "--json",
          "verify",
          "gates",
          VG_PROD_REF,
          "--quality-gates",
        ]);
        expect(success.exitCode, `${success.stdout}\n${success.stderr}`).toBe(0);
        expect(calls.map((call) => [call.file, ...call.args])).toEqual([
          ["pnpm", "typecheck"],
          ["pnpm", "test"],
        ]);
        expect(calls.every((call) => call.stepCredential === undefined)).toBe(true);
        expect(markerPresent(harness.checkout)).toBe(false);
        calls.length = 0;
        mode = "fail";
        const failed = await harness.run([
          "--json",
          "verify",
          "gates",
          VG_PROD_REF,
          "--quality-gates",
        ]);
        expect(failed.exitCode).toBe(1);
        expect(calls.map((call) => [call.file, ...call.args])).toEqual([["pnpm", "typecheck"]]);
        expect(markerPresent(harness.checkout)).toBe(false);
        calls.length = 0;
        mode = "timeout";
        const timedOut = await harness.run([
          "--json",
          "verify",
          "gates",
          VG_PROD_REF,
          "--quality-gates",
        ]);
        expect(timedOut.exitCode).toBe(1);
        expect(calls.map((call) => [call.file, ...call.args])).toEqual([["pnpm", "typecheck"]]);
        expect(markerPresent(harness.checkout)).toBe(false);
      } finally {
        harness.dispose();
      }
      calls.length = 0;
      const single = createVerifyGatesProductionHarness({
        label: "gh664-revert-single",
        packageJson: { scripts: { check: "pnpm build" } },
        configYaml: gh664QualityConfigYaml(),
        spawnRunner,
        clockMs: () => Date.now(),
      });
      try {
        mode = "success";
        const result = await single.run([
          "--json",
          "verify",
          "gates",
          VG_PROD_REF,
          "--quality-gates",
        ]);
        expect(result.exitCode, `${result.stdout}\n${result.stderr}`).toBe(0);
        expect(calls.map((call) => [call.file, ...call.args])).toEqual([["bun", "run", "check"]]);
        expect(calls[0]?.stepCredential).toBeUndefined();
        expect(markerPresent(single.checkout)).toBe(false);
      } finally {
        single.dispose();
      }
    }, 120_000);
  });
}
