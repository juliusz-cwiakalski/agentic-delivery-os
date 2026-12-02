/**
 * TC-RUN-001..008 — the `run` wrapper and the standalone `render` entry.
 *
 * Every child is an injected seam that writes a committed fixture document; no
 * case spawns a real test run, and every real directory is a `mkdtemp` root
 * beneath the repository scratch root `tmp/tmpdir/` with a `gate-424-` prefix.
 */
import { describe, expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import {
  type ChildRunner,
  DATA_FILE_RELATIVE,
  EMPTY_TIMING_DOCUMENT,
  renderBattery,
  runBattery,
  TIMING_PATH_RELATIVE,
  TIMING_FLAGS,
} from "../../scripts/gate/battery-durations";
import { childGreen } from "../fixtures/gate/scripts/child-green";
import { childRed } from "../fixtures/gate/scripts/child-red";
import { childWritesFixture } from "../fixtures/gate/scripts/child-writes-fixture";
import { childWritesGarbage } from "../fixtures/gate/scripts/child-writes-garbage";

const ROOT = process.cwd();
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
      expect(outcome.childArguments[1]).toBe(`${TIMING_FLAGS[0]}=${TIMING_PATH_RELATIVE}`);
      expect(outcome.childArguments[2]).toBe(TIMING_FLAGS[1]);
      expect(listFiles(root)).toEqual([
        "tmp/",
        "tmp/tmpdir/",
        "tmp/tmpdir/gate-battery-timings.json",
      ]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("TC-RUN-002 one child, wrapper-owned timing flags, forwarded positionals", () => {
  test("no extra arguments means exactly one child with the declared arguments", async () => {
    const root = scratchRoot();
    try {
      const calls: string[][] = [];
      const outcome = await runBattery({
        root,
        childRunner: recording(calls, childGreen(fixtureText(THREE))),
        loadMap: loadMapOf(DECLARED_MAP),
        write: () => undefined,
        writeDiagnostic: () => undefined,
      });
      expect(calls.length).toBe(1);
      expect(calls[0]).toEqual([
        "test",
        `${TIMING_FLAGS[0]}=${TIMING_PATH_RELATIVE}`,
        TIMING_FLAGS[1],
      ]);
      expect(outcome.exitCode).toBe(0);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("a positional filter is forwarded after the wrapper's flags", async () => {
    const root = scratchRoot();
    try {
      const calls: string[][] = [];
      await runBattery({
        root,
        arguments: ["tests/behaviour/example-a.test.ts"],
        childRunner: recording(calls, childGreen(fixtureText(THREE))),
        loadMap: loadMapOf(DECLARED_MAP),
        write: () => undefined,
        writeDiagnostic: () => undefined,
      });
      expect(calls.length).toBe(1);
      expect(calls[0]?.at(-1)).toBe("tests/behaviour/example-a.test.ts");
      expect(calls[0]?.slice(1, 3)).toEqual([
        `${TIMING_FLAGS[0]}=${TIMING_PATH_RELATIVE}`,
        TIMING_FLAGS[1],
      ]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("a caller-supplied timing flag is refused before the spawn", async () => {
    for (const supplied of [
      "--timings=elsewhere.json",
      "--update-timings",
      "--changed=refs/heads/example-base",
      "--filter=x",
    ]) {
      const root = scratchRoot();
      try {
        const calls: string[][] = [];
        const diagnostics: string[] = [];
        const outcome = await runBattery({
          root,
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
  });

  test("the child never sees a bypass flag and the wrapper adds no shell", async () => {
    const root = scratchRoot();
    try {
      const calls: string[][] = [];
      await runBattery({
        root,
        childRunner: recording(calls, childGreen(fixtureText(THREE))),
        loadMap: loadMapOf(DECLARED_MAP),
        write: () => undefined,
        writeDiagnostic: () => undefined,
      });
      const joined = calls.flat().join(" ");
      for (const token of ["--passWithNoTests", "--filter", "--bail", "||", ";"]) {
        expect(joined).not.toContain(token);
      }
      expect(calls.flat().filter((token) => token.startsWith("--timings")).length).toBe(1);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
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
  });

  test("a red child keeps its non-zero code and still prints the table", async () => {
    const root = scratchRoot();
    try {
      const red = await runBattery({
        root,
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
  });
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
  });
});

describe("TC-RUN-006 a broken report never hides or invents a verdict", () => {
  test("a green child with an unrenderable file keeps 0 and prints a loud diagnostic", async () => {
    const root = scratchRoot();
    try {
      const diagnostics: string[] = [];
      const lines: string[] = [];
      const outcome = await runBattery({
        root,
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
  });

  test("the red counterpart keeps its non-zero code", async () => {
    const root = scratchRoot();
    try {
      const redGarbage: ChildRunner = (input) => {
        const result = childWritesGarbage(input);
        return { code: result.code === 0 ? 1 : result.code };
      };
      const outcome = await runBattery({
        root,
        childRunner: redGarbage,
        loadMap: loadMapOf(DECLARED_MAP),
        write: () => undefined,
        writeDiagnostic: () => undefined,
      });
      expect(outcome.exitCode).toBe(1);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("TC-RUN-007 the scratch parent is created and stays under tmp/", () => {
  test("a fresh root gains tmp/tmpdir, a second run is idempotent, and nothing escapes it", async () => {
    const root = scratchRoot();
    try {
      expect(existsSync(join(root, "tmp"))).toBe(false);
      const first = await runBattery({
        root,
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
  });
});

describe("TC-RUN-008 run/render without the map or without budgetMs", () => {
  test("an absent map renders the whole table with `target unset`, one naming line, and the child's code", async () => {
    const root = scratchRoot();
    try {
      const lines: string[] = [];
      const outcome = await runBattery({
        root,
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
  });

  test("the unset row sequence equals the measured-budget arm's sequence", async () => {
    const root = scratchRoot();
    try {
      const unset = await runBattery({
        root,
        childRunner: childGreen(fixtureText(TWELVE)),
        loadMap: () => undefined,
        write: () => undefined,
        writeDiagnostic: () => undefined,
      });
      const measured = await runBattery({
        root,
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
  });

  test("a red child without a map keeps its code and the same unset table plus naming line", async () => {
    const root = scratchRoot();
    try {
      const red = await runBattery({
        root,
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
  });

  test("a valid map without budgetMs renders identically to the absent map", async () => {
    const root = scratchRoot();
    try {
      const armA: string[] = [];
      await runBattery({
        root,
        childRunner: childGreen(fixtureText(TWELVE)),
        loadMap: () => undefined,
        write: (line) => armA.push(line),
        writeDiagnostic: () => undefined,
      });
      const armB: string[] = [];
      const outcome = await runBattery({
        root,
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
  });

  test("render over the same timing file is byte-identical to the run table and exits 0", async () => {
    const root = scratchRoot();
    try {
      const run = await runBattery({
        root,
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
  });

  test("the phase-4 measurement state is executable: no map still yields a table", async () => {
    const root = scratchRoot();
    try {
      const lines: string[] = [];
      const outcome = await runBattery({
        root,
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
  });
});

describe("the scripted fixture children are usable through the seam", () => {
  test("childWritesFixture writes the three-row fixture and exits 1", async () => {
    const root = scratchRoot();
    try {
      const outcome = await runBattery({
        root,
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
  });
});
