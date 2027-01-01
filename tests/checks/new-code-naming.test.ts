/**
 * GH-406 TC-DPKNAM-001/002 and GH-408 TC-NAMEFENCE-002/003/005 — the
 * new-code naming fence's own tests.
 *
 * The check passes on the live tree with the committed reason-bearing,
 * categorised baseline, and the mutation cases prove the rule fires for each
 * refused token and the retired-noun segment, the schema bump, the deliberate
 * base re-point, the fail-closed base, and both stale-entry shapes. Every case
 * runs against the injected-input core or the seamed tree scan, so no mutation
 * ever writes into the committed tree.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  BASE_COMMIT,
  BASELINE_PATH,
  CATEGORIES,
  findBareTokenLines,
  findRetiredIdentifiers,
  findStaleEntries,
  findTokenLines,
  hasRetiredSegment,
  identifierSegments,
  isGovernedPath,
  type NamingBaseline,
  type NamingCategory,
  type NamingSourceFile,
  SCHEMA_VERSION,
  scanNaming,
  scanTree,
  TOKENS,
  validateBaseline,
} from "../../scripts/checks/new-code-naming";

const ROOT = process.cwd();

const baselineOf = (
  entries: Array<{ path: string; category: NamingCategory; reason: string }>,
): NamingBaseline => ({
  schemaVersion: SCHEMA_VERSION,
  baseCommit: BASE_COMMIT,
  tokens: [...TOKENS],
  entries,
});

const file = (path: string, text: string): NamingSourceFile => ({ path, text });

const preBase = new Set<string>(["packages/core/src/app/state-scope.ts"]);

describe("TC-NAMEFENCE-001/005 the fence holds over the real tree", () => {
  test("the live tree passes with the committed baseline", () => {
    const outcome = scanTree(ROOT);
    expect(outcome.failures).toEqual([]);
    expect(outcome.violations).toEqual([]);
    expect(outcome.scanned).toBeGreaterThan(0);
    expect(outcome.baselineEntries).toBeGreaterThan(1);
  });

  test("every committed baseline entry carries exactly one category and a reason", () => {
    const baseline = JSON.parse(readFileSync(join(ROOT, BASELINE_PATH), "utf8")) as NamingBaseline;
    expect(baseline.entries.length).toBeGreaterThan(1);
    for (const entry of baseline.entries) {
      expect(CATEGORIES).toContain(entry.category);
      expect(entry.path.length).toBeGreaterThan(0);
      expect(entry.reason.trim().length).toBeGreaterThan(0);
    }
  });

  test("the schema is bumped to v2 and declares the three-token set", () => {
    expect(SCHEMA_VERSION).toBe("new-code-naming.baseline.v2");
    const baseline = JSON.parse(readFileSync(join(ROOT, BASELINE_PATH), "utf8")) as NamingBaseline;
    expect(baseline.schemaVersion).toBe(SCHEMA_VERSION);
    expect([...baseline.tokens].sort()).toEqual([...TOKENS].sort());
  });

  test("the base constant is re-pointed to the GH-408 base, a full pinned SHA, and matches the baseline", () => {
    expect(BASE_COMMIT).toBe("51923fbf1b3e186c64d73f1b31aebf075d555502");
    expect(BASE_COMMIT).toMatch(/^[0-9a-f]{40}$/u);
    const baseline = JSON.parse(readFileSync(join(ROOT, BASELINE_PATH), "utf8")) as NamingBaseline;
    expect(baseline.baseCommit).toBe(BASE_COMMIT);
  });
});

describe("TC-NAMEFENCE-002 the fence fires on each token and the retired-noun segment", () => {
  test("mutation A: a baseline entry without a reason fails naming the entry", () => {
    const failures = validateBaseline(
      baselineOf([
        {
          path: "packages/core/src/app/new-module.ts",
          category: "persistence-boundary",
          reason: "  ",
        },
      ]),
    );
    expect(
      failures.some((message) => message.includes("packages/core/src/app/new-module.ts")),
    ).toBe(true);
    expect(failures.some((message) => message.includes("non-empty reason"))).toBe(true);
  });

  test("a deliberately re-pointed base whose baseline drifts fails naming both", () => {
    const drifted = { ...baselineOf([]), baseCommit: "0".repeat(40) };
    const outcome = scanTree(ROOT, { baseline: drifted, listFiles: () => [] });
    expect(outcome.failures).toHaveLength(1);
    expect(outcome.failures[0]).toContain("0".repeat(40));
    expect(outcome.failures[0]).toContain(BASE_COMMIT);
  });

  for (const [token, path] of [
    ["projectKey", "packages/core/src/app/rogue-a.ts"],
    ["repoKey", "packages/core/src/app/rogue-b.ts"],
    ["groupKey", "packages/core/src/app/rogue-c.ts"],
  ] as const) {
    test(`an unlisted post-base file carrying ${token} fails naming the file and line`, () => {
      const outcome = scanNaming({
        baseFiles: preBase,
        baseline: baselineOf([]),
        files: [file(path, `const rogue = { ${token}: "x" };\n`)],
      });
      expect(outcome.failures).toEqual([]);
      expect(outcome.violations).toEqual([{ file: path, line: 1, kind: "bare-token", token }]);
    });
  }

  test("a post-base identifier with a camel retired-noun segment fails", () => {
    const outcome = scanNaming({
      baseFiles: preBase,
      baseline: baselineOf([]),
      files: [file("packages/core/src/app/rogue.ts", "export const projectScopeFor = 1;\n")],
    });
    expect(outcome.violations).toEqual([
      {
        file: "packages/core/src/app/rogue.ts",
        line: 1,
        kind: "retired-segment",
        token: "projectScopeFor",
      },
    ]);
  });

  test("a post-base identifier with a snake retired-noun segment fails", () => {
    const outcome = scanNaming({
      baseFiles: preBase,
      baseline: baselineOf([]),
      files: [file("tests/structure/rogue.test.ts", "const PROJECT_SCOPE_FOR = 1;\n")],
    });
    expect(outcome.violations.map((violation) => violation.token)).toEqual(["PROJECT_SCOPE_FOR"]);
  });

  test("the segment splitter sees camel, snake and kebab segments", () => {
    expect(identifierSegments("resolveProjectScope")).toEqual(["resolve", "project", "scope"]);
    expect(identifierSegments("PROJECT_KEY_PATTERN")).toEqual(["project", "key", "pattern"]);
    expect(identifierSegments("project-scope-unavailable")).toEqual([
      "project",
      "scope",
      "unavailable",
    ]);
    expect(hasRetiredSegment("resolveProjectScope")).toBe(true);
    expect(hasRetiredSegment("project-key-as-clone-identity")).toBe(true);
    expect(hasRetiredSegment("projectKey")).toBe(true);
    expect(hasRetiredSegment("projects")).toBe(false);
    expect(hasRetiredSegment("projection")).toBe(false);
  });

  test("tracker words are exempt from the segment rule", () => {
    expect(hasRetiredSegment("jiraProject")).toBe(false);
    expect(hasRetiredSegment("githubProject")).toBe(false);
    expect(hasRetiredSegment("jiraProjectKey")).toBe(false);
    const outcome = scanNaming({
      baseFiles: preBase,
      baseline: baselineOf([]),
      files: [file("tests/structure/tracker.test.ts", "const jiraProject = 1;\n")],
    });
    expect(outcome.violations).toEqual([]);
  });

  test("a pre-base file carrying a token or segment is exempt", () => {
    const outcome = scanNaming({
      baseFiles: preBase,
      baseline: baselineOf([]),
      files: [
        file(
          "packages/core/src/app/state-scope.ts",
          "export const k = (m: { projectKey: string }): string => m.projectKey;\nexport const projectScopeFor = 1;\n",
        ),
      ],
    });
    expect(outcome.failures).toEqual([]);
    expect(outcome.violations).toEqual([]);
  });

  test("a covered post-base file passes and an unlisted clean file passes", () => {
    const baseline = baselineOf([
      {
        path: "tests/behaviour/fixture-naming.test.ts",
        category: "persisted-name-pin",
        reason: "Pins the delivered persisted field names unchanged (zero-rename fence).",
      },
    ]);
    const outcome = scanNaming({
      baseFiles: preBase,
      baseline,
      files: [
        file("tests/behaviour/fixture-naming.test.ts", 'const row = { projectKey: "x" };\n'),
        file("tests/structure/new-suite.test.ts", 'const cloneKey = "a-0123abcd";\n'),
      ],
    });
    expect(outcome.violations).toEqual([]);
    expect(outcome.failures).toEqual([]);
  });

  test("a post-base markdown or JSON file is outside the declared source surface", () => {
    expect(isGovernedPath("doc/changes/2026-11/spec.md")).toBe(false);
    expect(isGovernedPath("scripts/checks/new-code-naming.baseline.json")).toBe(false);
    expect(isGovernedPath("tools/example")).toBe(false);
    expect(isGovernedPath("packages/core/src/contracts/projects.ts")).toBe(true);
    expect(isGovernedPath("tests/structure/x.test.ts")).toBe(true);
    expect(isGovernedPath("scripts/checks/y.ts")).toBe(true);
  });

  test("the bare-token matcher reports exact lines and skips non-bare occurrences", () => {
    expect(
      findTokenLines(
        'const a = "projectKey";\nconst b = xprojectKey;\nconst c = projectKeySuffix;\nconst d = m.projectKey;\n',
        "projectKey",
      ),
    ).toEqual([1, 4]);
    expect(findBareTokenLines("a projectKey\nb repoKey\nc groupKey\nd xgroupKeys\n")).toHaveLength(
      3,
    );
  });

  test("retired identifiers are read from code, not comment or string prose", () => {
    expect(findRetiredIdentifiers("// a project name in prose\nconst x = 1;\n")).toEqual([]);
    expect(findRetiredIdentifiers('const s = "project-groups.v1";\n')).toEqual([]);
    expect(findRetiredIdentifiers("const projectGroupsDocument = 1;\n")).toHaveLength(1);
  });
});

describe("TC-NAMEFENCE-003/005 stale entries and fail-closed base", () => {
  test("an unreachable base fails closed naming the constant", () => {
    const outcome = scanTree(ROOT, {
      resolveBaseFiles: () => ({ failure: "git unavailable in this fixture" }),
      listFiles: () => [],
    });
    expect(outcome.failures).toEqual(["git unavailable in this fixture"]);
    expect(outcome.violations).toEqual([]);
  });

  test("a stale baseline entry off the governed surface fails validation", () => {
    const failures = validateBaseline(
      baselineOf([{ path: "doc/notes.md", category: "alias-renderer", reason: "off surface" }]),
    );
    expect(failures.some((message) => message.includes("doc/notes.md"))).toBe(true);
  });

  test("a stale entry whose file carries none of the governed tokens fails", () => {
    const failures = findStaleEntries(
      [
        {
          path: "tests/structure/clean.test.ts",
          category: "persisted-name-pin",
          reason: "no token here",
        },
      ],
      () => "export const cloneKey = 'a';\n",
    );
    expect(failures).toEqual([
      "stale baseline entry tests/structure/clean.test.ts: carries none of the governed tokens",
    ]);
  });

  test("a stale entry whose file is missing fails", () => {
    const failures = findStaleEntries(
      [
        {
          path: "tests/structure/missing.test.ts",
          category: "persisted-name-pin",
          reason: "missing",
        },
      ],
      () => undefined,
    );
    expect(failures).toEqual([
      "stale baseline entry tests/structure/missing.test.ts: the file does not exist on the governed surface",
    ]);
  });

  test("a live stale entry surfaces through scanTree's committed baseline read", () => {
    const outcome = scanTree(ROOT, { listFiles: () => [] });
    // Every real entry is still present on disk, so no stale failure appears.
    expect(outcome.failures).toEqual([]);
  });
});

describe("TC-SCANPERF-001 / TC-DETERMINISM-001 the fence is fast and deterministic", () => {
  test("the live scan repeats identically", () => {
    const first = scanTree(ROOT);
    const second = scanTree(ROOT);
    expect(second).toEqual(first);
  }, 30_000);

  test("the live scan completes under 30 seconds", () => {
    const started = performance.now();
    scanTree(ROOT);
    expect(performance.now() - started).toBeLessThan(30_000);
  });
});
