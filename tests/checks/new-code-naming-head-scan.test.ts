/**
 * GH-408 TC-NAMEFENCE-001 / TC-NAMEFENCE-004 / TC-NAMEFENCE-005 — the
 * whole-tree head proof.
 *
 * The fence's ordinary scan is file-existence-at-the-pinned-base: pre-base
 * files are exempt. This permanent invariant proves the stronger current-tree
 * claim instead: over exactly the fence's `.ts`/`.tsx` file set under
 * `packages/`, `tests/` and `scripts/checks/`, every occurrence of
 * `projectKey`, `repoKey` or `groupKey` is on the exact allow-list — the check
 * module, the baseline JSON (never scanned itself), and the baseline
 * `entries[]` paths. No glob is used.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  BASELINE_PATH,
  CATEGORIES,
  CHECK_MODULE_PATH,
  findBareTokenLines,
  isGovernedPath,
  listGovernedFiles,
  type NamingBaseline,
  TOKENS,
} from "../../scripts/checks/new-code-naming";

const ROOT = process.cwd();

const loadBaseline = (): NamingBaseline =>
  JSON.parse(readFileSync(join(ROOT, BASELINE_PATH), "utf8")) as NamingBaseline;

const allowList = (baseline: NamingBaseline): Set<string> =>
  new Set([CHECK_MODULE_PATH, BASELINE_PATH, ...baseline.entries.map((entry) => entry.path)]);

const scanForUnlisted = (): string[] => {
  const baseline = loadBaseline();
  const allowed = allowList(baseline);
  const failures: string[] = [];
  for (const path of listGovernedFiles(ROOT)) {
    if (!isGovernedPath(path)) continue;
    if (allowed.has(path)) continue;
    const text = readFileSync(join(ROOT, path), "utf8");
    for (const violation of findBareTokenLines(text)) {
      failures.push(`${path}:${violation.line}: unlisted bare token ${violation.token}`);
    }
  }
  return failures;
};

describe("TC-NAMEFENCE-001 the whole-tree head scan reports zero unlisted tokens", () => {
  test("no governed file outside the exact allow-list carries a bare token", () => {
    expect(scanForUnlisted()).toEqual([]);
  });

  test("the allow-list is exact: no entry uses a glob and every entry is on the surface", () => {
    const baseline = loadBaseline();
    for (const entry of baseline.entries) {
      expect(entry.path).not.toContain("*");
      expect(isGovernedPath(entry.path)).toBe(true);
    }
    expect(baseline.entries.some((entry) => entry.path === CHECK_MODULE_PATH)).toBe(true);
  });

  test("the scan covers the fence's file set", () => {
    const files = listGovernedFiles(ROOT).filter(isGovernedPath);
    expect(files.length).toBeGreaterThan(1000);
    expect(files).toContain(CHECK_MODULE_PATH);
  });
});

describe("TC-NAMEFENCE-005 every allow-list entry is classified and counted", () => {
  test("every entry carries exactly one of the four categories", () => {
    const baseline = loadBaseline();
    for (const entry of baseline.entries) {
      expect(CATEGORIES).toContain(entry.category);
    }
  });

  test("the categories partition the entries (four non-zero counts summing to the total)", () => {
    const baseline = loadBaseline();
    const counts = new Map<string, number>();
    for (const entry of baseline.entries) {
      counts.set(entry.category, (counts.get(entry.category) ?? 0) + 1);
    }
    const total = [...counts.values()].reduce((sum, count) => sum + count, 0);
    expect(total).toBe(baseline.entries.length);
    for (const category of CATEGORIES) {
      expect(counts.get(category) ?? 0).toBeGreaterThan(0);
    }
    // The fence-self class is the check module and the scanner-mechanism tests;
    // the exact count is the measured number, never a target.
    expect(counts.get("fence-self") ?? 0).toBeGreaterThanOrEqual(2);
    expect(baseline.entries.some((entry) => entry.path === CHECK_MODULE_PATH)).toBe(true);
  });

  test("the three tokens remain the governed set", () => {
    expect([...TOKENS]).toEqual(["projectKey", "repoKey", "groupKey"]);
  });
});

describe("TC-SCANPERF-001 / TC-DETERMINISM-001 the head scan is fast and deterministic", () => {
  test("the head scan repeats identically", () => {
    expect(scanForUnlisted()).toEqual(scanForUnlisted());
  });

  test("the head scan completes under 30 seconds", () => {
    const started = performance.now();
    scanForUnlisted();
    expect(performance.now() - started).toBeLessThan(30_000);
  });
});
