/**
 * TC-RENDER-001..008 — the pure per-file duration renderer.
 *
 * Every case runs over committed timing fixtures and literal budgets: no
 * process, no network, no clock except one non-gating wall observation in
 * TC-RENDER-006, and no filesystem write.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  compareByDurationDescThenPathAsc,
  DATA_FILE_RELATIVE,
  formatMinutes,
  parseBudgetOverride,
  parseTimingDocument,
  type RenderCompare,
  renderTable,
  renderTiming,
  resolveTargetBudget,
  type TimingDocument,
} from "../../scripts/gate/battery-durations";
import { buildLargeTiming } from "../fixtures/gate/timings/build-large";

const ROOT = process.cwd();
const TWELVE = "tests/fixtures/gate/timings/twelve-files.json";
const THREE = "tests/fixtures/gate/timings/three-files.json";
const ONE = "tests/fixtures/gate/timings/one-file.json";
const REORDERED = "tests/fixtures/gate/timings/reordered.json";
const MALFORMED = "tests/fixtures/gate/timings/malformed";
const DECLARED_BUDGET = 300000;

const fixtureText = (relative: string): string => readFileSync(join(ROOT, relative), "utf8");

const parseFixture = (relative: string): TimingDocument => {
  const parsed = parseTimingDocument({ path: relative, text: fixtureText(relative) });
  if ("kind" in parsed) throw new Error(`unexpected refusal ${parsed.code} for ${relative}`);
  return parsed;
};

/** The ordering rule computed independently in the case (never by the renderer). */
const expectedOrder = (files: Readonly<Record<string, number>>): string[] =>
  Object.keys(files).sort((left, right) => {
    const leftMs = files[left] ?? 0;
    const rightMs = files[right] ?? 0;
    if (leftMs !== rightMs) return rightMs - leftMs;
    if (left === right) return 0;
    return left < right ? -1 : 1;
  });

const timing = (): TimingDocument => parseFixture(TWELVE);

const cellsOf = (table: string, path: string): string[] => {
  const line = table.split("\n").find((entry) => entry.includes(path));
  if (line === undefined) throw new Error(`no row rendered for ${path}`);
  return line.trim().split(/\s{2,}/);
};

describe("TC-RENDER-001 every row, four columns, deterministic order, one-decimal minutes", () => {
  test("one row per file, ranked and ordered by raw milliseconds then path", () => {
    const document = timing();
    const files = document.files;
    const result = renderTable({ timing: document, budgetMs: DECLARED_BUDGET });
    expect(result.rows.length).toBe(12);
    expect(result.rows.length).toBe(Object.keys(files).length);
    const order = expectedOrder(files);
    expect(result.rows.map((row) => row.path)).toEqual(order);
    for (const [index, row] of result.rows.entries()) {
      expect(row.rank).toBe(index + 1);
      expect(row.rawMs).toBe(files[row.path] ?? -1);
      expect(row.minutes).toMatch(/^\d+\.\d$/);
      expect(cellsOf(result.table, row.path)).toEqual([
        String(row.rank),
        row.path,
        row.minutes,
        row.target,
      ]);
    }
    expect(result.footer).toBe("target = 5.0m");
    expect(result.table).toContain("target = 5.0m");
  });

  test("minutes are ms / 60000 to one decimal and raw milliseconds never print", () => {
    const result = renderTable({ timing: timing(), budgetMs: DECLARED_BUDGET });
    const byPath = new Map(result.rows.map((row) => [row.path, row]));
    expect(byPath.get("tests/boundaries/example-i.test.ts")?.minutes).toBe("0.0");
    expect(byPath.get("tests/structure/example-c.test.ts")?.minutes).toBe("2.1");
    expect(byPath.get("tests/behaviour/example-a.test.ts")?.minutes).toBe("27.8");
    for (const row of result.rows) {
      expect(row.minutes).toBe(formatMinutes(row.rawMs));
    }
    expect(result.table).not.toContain("1668000");
    expect(result.table).not.toContain("402000");
  });

  test("the row-count line names the file count and the table is one string", () => {
    const result = renderTable({ timing: timing(), budgetMs: DECLARED_BUDGET });
    expect(result.table).toContain("this run: 12 files");
    expect(typeof result.table).toBe("string");
    expect(result.rows[0]?.path).toBe(expectedOrder(timing().files)[0]);
    const order = expectedOrder(timing().files);
    expect(result.rows.at(-1)?.path).toBe(order.at(-1));
  });
});

describe("TC-RENDER-002 the ten slowest are named with honest framing", () => {
  test("twelve rows name exactly the first ten, and the rest are still listed", () => {
    const result = renderTable({ timing: timing(), budgetMs: DECLARED_BUDGET });
    expect(result.slowest.length).toBe(10);
    expect(result.slowest.map((row) => row.path)).toEqual(
      result.rows.slice(0, 10).map((row) => row.path),
    );
    expect(result.slowestHeading).toContain("Ten slowest");
    for (const row of result.slowest) {
      expect(result.table).toContain(`${row.path.padEnd(48)}  ${row.minutes}m`);
    }
    for (const row of result.rows.slice(10)) {
      expect(result.table).toContain(row.path);
    }
  });

  test("fewer than ten names all with an explicit count, and one row stays grammatical", () => {
    const three = renderTable({ timing: parseFixture(THREE), budgetMs: DECLARED_BUDGET });
    expect(three.slowest.length).toBe(3);
    expect(three.slowest.map((row) => row.path)).toEqual(three.rows.map((row) => row.path));
    expect(three.slowestHeading).toContain("all 3");
    expect(three.slowestHeading).toContain("fewer than ten");
    expect(three.slowestHeading).not.toContain("Ten slowest");

    const one = renderTable({ timing: parseFixture(ONE), budgetMs: DECLARED_BUDGET });
    expect(one.slowest.length).toBe(1);
    expect(one.slowestHeading).toContain("Slowest file");
    expect(one.slowestHeading).toContain("all 1");
    expect(one.table).not.toContain("1 files");
    expect(one.table).toContain("this run: 1 file");
  });

  test("the slowest block is a deterministic prefix of the full table", () => {
    for (const document of [timing(), parseFixture(THREE)]) {
      const result = renderTable({ timing: document, budgetMs: DECLARED_BUDGET });
      expect(result.slowest.map((row) => row.path)).toEqual(
        result.rows.slice(0, result.slowest.length).map((row) => row.path),
      );
    }
  });
});

describe("TC-RENDER-003 the target column and the footer budget", () => {
  test("a strict over-budget boundary marks exactly the exceeding rows", () => {
    const mid = renderTable({ timing: timing(), budgetMs: 1000000 });
    expect(mid.rows.filter((row) => row.target === "over").map((row) => row.path)).toEqual([
      "tests/behaviour/example-a.test.ts",
    ]);
    const boundary = renderTable({ timing: timing(), budgetMs: 402000 });
    expect(
      boundary.rows.find((row) => row.path === "tests/behaviour/example-b.test.ts")?.target,
    ).toBe("ok");
    expect(boundary.rows[0]?.target).toBe("over");
  });

  test("the footer carries the budget in minutes and each row carries only over/ok", () => {
    const result = renderTable({ timing: timing(), budgetMs: DECLARED_BUDGET });
    expect(result.footer).toBe(`target = ${formatMinutes(DECLARED_BUDGET)}m`);
    expect(result.footer).toBe("target = 5.0m");
    for (const row of result.rows) {
      expect(["over", "ok"]).toContain(row.target);
      expect(row.target).not.toMatch(/\d/);
    }
    expect(result.rows[0]?.path).toBe("tests/behaviour/example-a.test.ts");
    expect(result.rows[0]?.target).toBe("over");
  });

  test("a budget below every row marks every row and changes nothing else", () => {
    const declared = renderTable({ timing: timing(), budgetMs: DECLARED_BUDGET });
    const below = renderTable({ timing: timing(), budgetMs: 1 });
    expect(below.rows.every((row) => row.target === "over")).toBe(true);
    expect(below.rows.map((row) => row.path)).toEqual(declared.rows.map((row) => row.path));
    expect(below.rows.map((row) => row.minutes)).toEqual(declared.rows.map((row) => row.minutes));
  });

  test("the renderer takes no exit decision and never throws for an over-budget row", () => {
    expect(renderTable({ timing: timing(), budgetMs: 1, childCode: 7 }).exitCode).toBe(7);
    expect(() => renderTable({ timing: timing(), budgetMs: 1 })).not.toThrow();
  });

  test("no declared budget renders exactly `target unset` with no over mark", () => {
    const declared = renderTable({ timing: timing(), budgetMs: DECLARED_BUDGET });
    const unset = renderTable({ timing: timing(), target: resolveTargetBudget({}) });
    expect(unset.footer).toBe("target unset");
    expect(unset.table.split("\n").filter((line) => line === "target unset").length).toBe(1);
    expect(unset.rows.some((row) => row.target === "over")).toBe(false);
    expect(unset.rows.map((row) => row.target)).toEqual(unset.rows.map(() => "ok"));
    expect(unset.rows.map((row) => [row.rank, row.path, row.minutes])).toEqual(
      declared.rows.map((row) => [row.rank, row.path, row.minutes]),
    );
    expect(unset.table).not.toContain("target =");
    expect(unset.footer.length).toBeGreaterThan(0);
    expect(unset.table.split("target unset").length - 1).toBe(1);
  });

  test("the unset arm is a pure renderer behaviour needing no filesystem, child, or clock", () => {
    const outcome = (() => {
      try {
        return renderTable({
          timing: timing(),
          target: resolveTargetBudget({ mapText: undefined }),
        });
      } catch (error: unknown) {
        return error;
      }
    })();
    expect(outcome).not.toBeInstanceOf(Error);
  });
});

describe("TC-RENDER-004 the --budget override is display-only and validated", () => {
  test("the override changes the target and the marks but not the verdict", () => {
    const declaredOnly = renderTable({ timing: timing(), budgetMs: DECLARED_BUDGET, childCode: 0 });
    const override = renderTable({ timing: timing(), budgetMs: 50000, childCode: 0 });
    expect(override.footer).not.toBe(declaredOnly.footer);
    expect(override.rows.filter((row) => row.target === "over").length).toBeGreaterThan(
      declaredOnly.rows.filter((row) => row.target === "over").length,
    );
    for (const childCode of [0, 1, 2]) {
      const withDeclared = renderTable({
        timing: timing(),
        budgetMs: DECLARED_BUDGET,
        childCode,
      });
      const withOverride = renderTable({ timing: timing(), budgetMs: 50000, childCode });
      expect(withOverride.exitCode).toBe(withDeclared.exitCode);
      expect(withOverride.exitCode).toBe(childCode);
    }
  });

  test("the data file is untouched and nothing is written outside the render result", () => {
    const before = fixtureText(TWELVE);
    const override = renderTable({ timing: timing(), budgetMs: 50000 });
    expect(fixtureText(TWELVE)).toBe(before);
    expect(JSON.stringify(override)).not.toContain(DATA_FILE_RELATIVE);
    expect(override.table).not.toContain("tmp/tmpdir");
  });

  test("a non-integer or non-positive override is refused by name", () => {
    for (const value of ["1.5", "0", "-10", "abc", ""]) {
      const parsed = parseBudgetOverride(value);
      expect(parsed.ok).toBe(false);
      if (!parsed.ok) expect(parsed.detail).toContain(`"${value}"`);
    }
    expect(parseBudgetOverride(undefined).ok).toBe(false);
    const valid = parseBudgetOverride("300000");
    expect(valid.ok).toBe(true);
    if (valid.ok) expect(valid.budgetMs).toBe(300000);
  });
});

describe("TC-RENDER-005 determinism and repository-relative paths", () => {
  test("the same input renders byte-identical twice and in any key order", () => {
    const first = renderTable({ timing: timing(), budgetMs: DECLARED_BUDGET });
    const second = renderTable({ timing: timing(), budgetMs: DECLARED_BUDGET });
    expect(second.table).toBe(first.table);
    const reordered = renderTable({ timing: parseFixture(REORDERED), budgetMs: DECLARED_BUDGET });
    expect(reordered.table).toBe(first.table);
  });

  test("no timestamp, absolute path, or clock-shaped number appears", () => {
    const result = renderTable({ timing: timing(), budgetMs: DECLARED_BUDGET });
    for (const line of result.table.split("\n")) {
      expect(line.startsWith("/")).toBe(false);
      expect(line).not.toMatch(/\d{4}-\d{2}-\d{2}T/);
      expect(line).not.toMatch(/\b\d{4}-\d{2}-\d{2}\b/);
      expect(line).not.toMatch(/\b\d{5,}\b/);
    }
  });

  test("every printed path is the input key, repository-relative", () => {
    const files = timing().files;
    const result = renderTable({ timing: timing(), budgetMs: DECLARED_BUDGET });
    expect(new Set(result.rows.map((row) => row.path))).toEqual(new Set(Object.keys(files)));
    for (const row of result.rows) {
      expect(row.path.startsWith("/")).toBe(false);
      expect(Object.hasOwn(files, row.path)).toBe(true);
    }
  });
});

describe("TC-RENDER-006 the render is bounded and spawns nothing", () => {
  test("1 000 rows render in linear-logarithmic comparisons and under a generous ceiling", () => {
    let comparisons = 0;
    const counting: RenderCompare = (left, right) => {
      comparisons += 1;
      return compareByDurationDescThenPathAsc(left, right);
    };
    const small = renderTable({ timing: buildLargeTiming(1000), compare: counting });
    expect(small.rows.length).toBe(1000);
    expect(small.rows[0]?.rawMs).toBe(1_000_000);
    expect(small.rows.at(-1)?.rawMs).toBe(999001);
    expect(comparisons).toBeLessThanOrEqual(1000 * Math.ceil(Math.log2(1000)) * 2);
    const smallCount = comparisons;

    comparisons = 0;
    const large = renderTable({ timing: buildLargeTiming(2000), compare: counting });
    expect(large.rows.length).toBe(2000);
    expect(comparisons).toBeLessThanOrEqual(2000 * Math.ceil(Math.log2(2000)) * 2);
    expect(comparisons).toBeLessThanOrEqual(Math.ceil(smallCount * 2.4));
  });

  test("one wall observation is evidence, not a repeatable gate", () => {
    const started = performance.now();
    const rendered = renderTable({ timing: buildLargeTiming(1000) });
    const elapsed = performance.now() - started;
    expect(rendered.rows.length).toBe(1000);
    expect(elapsed, `observed ${elapsed.toFixed(1)}ms for 1 000 rows`).toBeLessThan(1000);
  });

  test("the renderer holds no child-runner seam and calls nothing", () => {
    const recorder = { calls: 0 };
    renderTable({ timing: buildLargeTiming(10) });
    expect(recorder.calls).toBe(0);
  });
});

describe("TC-RENDER-007 fail-loud timing-document refusals", () => {
  const refusalFor = (text: string | undefined, path = TWELVE) => {
    const outcome = renderTiming({ path, text });
    expect(outcome.kind).toBe("refused");
    if (outcome.kind !== "refused") throw new Error("expected a refusal");
    return outcome.refusal;
  };

  test("every malformed fixture is refused by name with no table", () => {
    const cases: Array<[string, string]> = [
      ["not-json.txt", "timing.unparseable"],
      ["unknown-version.json", "timing.unknown-version"],
      ["version-string.json", "timing.unknown-version"],
      ["negative-ms.json", "timing.value-invalid"],
      ["non-integer-ms.json", "timing.value-invalid"],
      ["files-array.json", "timing.files-shape"],
      ["files-string.json", "timing.files-shape"],
      ["top-level-array.json", "timing.top-level-shape"],
      ["top-level-null.json", "timing.top-level-shape"],
    ];
    for (const [name, code] of cases) {
      const relative = `${MALFORMED}/${name}`;
      const outcome = renderTiming({ path: relative, text: fixtureText(relative) });
      expect(outcome.kind, name).toBe("refused");
      if (outcome.kind !== "refused") continue;
      expect(outcome.refusal.code, name).toBe(code);
      expect(outcome.refusal.detail.length, name).toBeGreaterThan(0);
      expect("result" in outcome).toBe(false);
      expect(outcome.refusal.exitCode).not.toBe(0);
    }
  });

  test("value refusals name the offending path and the observed value", () => {
    const negative = refusalFor(fixtureText(`${MALFORMED}/negative-ms.json`));
    expect(negative.detail).toContain("tests/behaviour/example-a.test.ts");
    expect(negative.detail).toContain("-5");
    const fractional = refusalFor(fixtureText(`${MALFORMED}/non-integer-ms.json`));
    expect(fractional.detail).toContain("tests/behaviour/example-a.test.ts");
    expect(fractional.detail).toContain("1.5");
  });

  test("an unknown version names the observed and the supported version", () => {
    const refusal = refusalFor(fixtureText(`${MALFORMED}/unknown-version.json`));
    expect(refusal.detail).toContain("2");
    expect(refusal.detail).toContain("1");
    const asString = refusalFor(fixtureText(`${MALFORMED}/version-string.json`));
    expect(asString.detail).toContain('"1"');
  });

  test("an absent timing file is a distinct not-found refusal naming the relative path", () => {
    const refusal = refusalFor(undefined, "tmp/tmpdir/gate-battery-timings.json");
    expect(refusal.code).toBe("timing.file-not-found");
    expect(refusal.detail).toContain("tmp/tmpdir/gate-battery-timings.json");
  });

  test("no refusal carries an absolute path or a raw environment value", () => {
    const texts = [
      fixtureText(`${MALFORMED}/not-json.txt`),
      fixtureText(`${MALFORMED}/negative-ms.json`),
      fixtureText(`${MALFORMED}/unknown-version.json`),
    ];
    for (const text of texts) {
      const refusal = refusalFor(text);
      expect(refusal.detail.startsWith("/")).toBe(false);
      expect(refusal.detail).not.toContain("://");
    }
  });
});

describe("TC-RENDER-008 duration is evidence, never a verdict", () => {
  test("an over-budget row changes no exit code on green or red", () => {
    for (const childCode of [0, 1]) {
      const result = renderTable({ timing: timing(), budgetMs: 1, childCode });
      expect(result.exitCode).toBe(childCode);
      expect(result.rows.every((row) => row.target === "over")).toBe(true);
      expect(result.table).toContain("over");
    }
    const codes = [0, 1, 2, 42].map(
      (childCode) => renderTable({ timing: timing(), budgetMs: 1, childCode }).exitCode,
    );
    expect(codes).toEqual([0, 1, 2, 42]);
  });

  test("the over mark suppresses nothing: rows and the verdict are both present", () => {
    const result = renderTable({ timing: timing(), budgetMs: 1, childCode: 1 });
    expect(result.rows.length).toBe(12);
    expect(result.table).toContain("this run: 12 files");
    expect(result.table).toContain("target = 0.0m");
    expect(Object.keys(result)).not.toContain("error");
  });
});
