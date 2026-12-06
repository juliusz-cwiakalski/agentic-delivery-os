/**
 * TC-PREFLIGHT-004 — the changed-literal set is derived by the tool from the
 * declared paths and the diff, never a contract field, and each literal is
 * searched across the repository, its tests, its CI and its documentation with
 * every occurrence reported by path (GH-435 F-5, AC-F5-4, DEC-9, DM-5).
 */
import { describe, expect, test } from "bun:test";
import {
  deriveChangedLiterals,
  deriveChangedLiteralsReport,
  MAX_CHANGED_LITERALS,
  MAX_PATH_LITERALS,
  MAX_PREFLIGHT_LITERAL_OCCURRENCES,
  parseContractValue,
  runPreflight,
} from "@delivery-os/core";
import {
  baseValue,
  CHANGE_REF,
  CHANGED_LITERALS,
  canonical,
  createPreflightHarness,
} from "../fixtures/contract/preflight/harness";

describe("TC-PREFLIGHT-004 a changed literal is searched across repository, tests, CI and documentation", () => {
  test("a changed literal is searched across repository, tests, CI and documentation", async () => {
    // 1. The set is derived from the declared paths and the diff — no contract field.
    const derived = deriveChangedLiterals({
      declaredPaths: ["packages/core/src/domain/preflightprobe.ts"],
      diff: [
        "tests/behaviour/probeanchor.test.ts",
        "doc/changes/GH-902/contract.yaml",
        "packages/core/src/index.ts",
      ],
    });
    expect(derived).toContain("preflightprobe");
    expect(derived).toContain("probeanchor");
    // A generic segment is never a literal, and an absent value is never invented.
    expect(derived).not.toContain("index");
    expect(derived).not.toContain("contract");
    expect(deriveChangedLiterals({ declaredPaths: [], diff: [] })).toEqual([]);
    // The same input yields the same set, in the same order.
    expect(
      deriveChangedLiterals({
        declaredPaths: ["packages/core/src/domain/preflightprobe.ts"],
        diff: ["tests/behaviour/probeanchor.test.ts"],
      }),
    ).toEqual(
      deriveChangedLiterals({
        declaredPaths: ["packages/core/src/domain/preflightprobe.ts"],
        diff: ["tests/behaviour/probeanchor.test.ts"],
      }),
    );

    // 2. Every occurrence is reported with its path and its surface class.
    const occurrences = [
      { literal: CHANGED_LITERALS[0], path: "packages/core/src/probe.ts", surface: "repository" },
      { literal: CHANGED_LITERALS[0], path: "tests/behaviour/probe.test.ts", surface: "tests" },
      { literal: CHANGED_LITERALS[0], path: ".github/workflows/ci.yml", surface: "ci" },
      {
        literal: CHANGED_LITERALS[0],
        path: "doc/spec/features/probe.md",
        surface: "documentation",
      },
      { literal: CHANGED_LITERALS[1], path: "packages/core/src/only.ts", surface: "repository" },
    ] as const;
    const harness = createPreflightHarness({
      literals: CHANGED_LITERALS,
      searchLiteral: (literal) => ({
        occurrences: occurrences.filter((entry) => entry.literal === literal),
        filesRead: 1,
        truncated: false,
        skippedOversized: 0,
        unreadable: [],
      }),
    });
    try {
      const outcome = await runPreflight(harness.runtime, CHANGE_REF);
      expect(outcome.ok).toBe(true);
      const literals = outcome.report.checks[3];
      expect([literals?.id, literals?.status, literals?.checked]).toEqual(["literals", "pass", 2]);
      expect(outcome.report.literals).toHaveLength(5);
      const surfaces = new Set(outcome.report.literals.map((entry) => entry.surface));
      expect([...surfaces].sort()).toEqual(["ci", "documentation", "repository", "tests"]);
      // 3. The literal found in all four surfaces is reported four times.
      expect(
        outcome.report.literals.filter((entry) => entry.literal === CHANGED_LITERALS[0]),
      ).toHaveLength(4);
    } finally {
      harness.dispose();
    }

    // 4. A literal found in an unexpected surface is reported, never suppressed.
    const unexpected = createPreflightHarness({
      literals: [CHANGED_LITERALS[1]],
      searchLiteral: (literal) => ({
        occurrences: [{ literal, path: ".github/workflows/ci.yml", surface: "ci" }],
        filesRead: 1,
        truncated: false,
        skippedOversized: 0,
        unreadable: [],
      }),
    });
    try {
      const outcome = await runPreflight(unexpected.runtime, CHANGE_REF);
      expect(outcome.ok).toBe(true);
      expect(outcome.report.literals).toEqual([
        { literal: CHANGED_LITERALS[1], path: ".github/workflows/ci.yml", surface: "ci" },
      ]);
    } finally {
      unexpected.dispose();
    }

    // 5. A contract carrying a `changedLiterals` field is refused as an undeclared field.
    const withField = baseValue();
    (withField as Record<string, unknown>).changedLiterals = ["smuggled"];
    const parsed = parseContractValue(withField, { milestone: { required: false } });
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.failures[0]?.code).toBe("change.schema.invalid");
      expect(parsed.failures[0]?.field).toContain("changedLiterals");
    }
    const refused = createPreflightHarness({ contract: canonical(baseValue()) });
    try {
      refused.writeContract(`${canonical(baseValue())}changedLiterals: [smuggled]\n`);
      const outcome = await runPreflight(refused.runtime, CHANGE_REF);
      expect(outcome.ok).toBe(false);
      if (outcome.ok) throw new Error("the smuggled field was accepted");
      expect(outcome.code).toBe("change.schema.invalid");
    } finally {
      refused.dispose();
    }

    // 6. The search reads only the injected surfaces and writes nothing.
    const offline = createPreflightHarness({
      literals: [CHANGED_LITERALS[0]],
      searchLiteral: (literal) => ({
        occurrences: [{ literal, path: "doc/probe.md", surface: "documentation" }],
        filesRead: 1,
        truncated: false,
        skippedOversized: 0,
        unreadable: [],
      }),
    });
    try {
      const before = offline.contractBytes();
      const outcome = await offline.run([CHANGE_REF]);
      expect(outcome.exitCode).toBe(0);
      expect(offline.contractBytes()).toBe(before);
      expect(offline.folderFiles().filter((name) => name.endsWith(".yaml"))).toEqual([
        "chg-GH-902-contract.yaml",
      ]);
    } finally {
      offline.dispose();
    }
  });
});

describe("TC-PREFLIGHT-004 the literal search discloses its caps and reads literals changed inside a file (F-23, F-33)", () => {
  test("the changed lines widen the set and the search caps are disclosed", async () => {
    // F-23: an identifier changed inside a file is a changed literal.
    const derived = deriveChangedLiterals({
      declaredPaths: [],
      diff: ["packages/core/src/domain/probe.ts"],
      changedLines: ["-const oldGuardName = 1;", "+const newGuardName = 2;"],
    });
    expect(derived).toContain("newGuardName");
    expect(derived).toContain("oldGuardName");

    // F-23: documentation and generated file names cannot spend the changed-line
    // cap before the change's own code literals are reached.
    const manyDocPaths = Array.from(
      { length: 80 },
      (_, index) => `doc/spec/features/generated-${String(index)}.md`,
    );
    const withDocs = deriveChangedLiteralsReport({
      declaredPaths: [],
      diff: [...manyDocPaths, "packages/core/src/domain/probe.ts"],
      changedLines: ["+const codeGuardName = 1;"],
    });
    expect(withDocs.literals).toContain("codeGuardName");
    expect(MAX_CHANGED_LITERALS).toBe(40);
    const overflowing = deriveChangedLiteralsReport({
      declaredPaths: [],
      diff: ["packages/core/src/domain/probe.ts"],
      changedLines: Array.from(
        { length: MAX_CHANGED_LITERALS + 5 },
        (_, index) => `+const guardName${String(index)} = 1;`,
      ),
    });
    expect(overflowing.truncated).toBe(true);

    // F-33: the 5,000-file cap, the 256 KiB per-file skip and a read error are
    // reported in the literals section rather than swallowed.
    const harness = createPreflightHarness({
      literals: [CHANGED_LITERALS[0]],
      literalCaps: () => [
        "the changed-line diff is bounded at 8388608 bytes",
        "the 40-literal cap truncated the changed-line set",
      ],
      pathCaps: () => ["a glob walk reads at most 20000 files"],
      searchLiteral: () => ({
        occurrences: [],
        filesRead: 42,
        truncated: true,
        skippedOversized: 2,
        unreadable: ["doc/unreadable.md"],
      }),
    });
    try {
      const outcome = await runPreflight(harness.runtime, CHANGE_REF);
      expect(outcome.ok).toBe(true);
      const literals = outcome.report.checks[3];
      expect(literals?.detail).toContain("42 files read");
      expect(literals?.detail).toContain("5,000-file cap");
      expect(literals?.detail).toContain("2 files skipped over 256 KiB");
      expect(literals?.detail).toContain("1 unreadable files");
      // N-15: the changed-line bound, the literal cap and the glob cap are all
      // disclosed beside the result.
      expect(literals?.detail).toContain("8388608 bytes");
      expect(literals?.detail).toContain("40-literal cap");
      expect(outcome.report.checks[0]?.detail).toContain("20000 files");
    } finally {
      harness.dispose();
    }

    // N-10: the reported occurrence list is bounded and names its truncation.
    const manyOccurrences = createPreflightHarness({
      literals: [CHANGED_LITERALS[0]],
      searchLiteral: (literal) => ({
        occurrences: Array.from({ length: 260 }, (_, index) => ({
          literal,
          path: `packages/core/src/probe-${String(index)}.ts`,
          surface: "repository" as const,
        })),
        filesRead: 260,
        truncated: false,
        skippedOversized: 0,
        unreadable: [],
      }),
    });
    try {
      const outcome = await runPreflight(manyOccurrences.runtime, CHANGE_REF);
      expect(outcome.ok).toBe(true);
      expect(outcome.report.literals).toHaveLength(MAX_PREFLIGHT_LITERAL_OCCURRENCES);
      expect(outcome.report.checks[3]?.detail).toContain("200-occurrence cap omitted 60");
    } finally {
      manyOccurrences.dispose();
    }
  });
});

describe("TC-PREFLIGHT-004 the path-derived literal set is capped and the walk count is pinned (R-3, NFR-7)", () => {
  test("the path-derived cap bounds the set and every literal is one walk", async () => {
    // A change touching more files than the path-derived cap: the set is bounded
    // and the truncation is reported rather than silently spending NFR-7.
    const manyPaths = Array.from(
      { length: MAX_PATH_LITERALS + 40 },
      (_, index) => `packages/core/src/domain/probe-${String(index)}.ts`,
    );
    const derived = deriveChangedLiteralsReport({ declaredPaths: manyPaths, diff: [] });
    expect(MAX_PATH_LITERALS).toBe(40);
    expect(derived.pathTruncated).toBe(true);
    expect(derived.literals).toHaveLength(MAX_PATH_LITERALS);

    // One search per literal is one worktree walk: the count is exact.
    let walks = 0;
    const harness = createPreflightHarness({
      literals: derived.literals,
      searchLiteral: () => {
        walks += 1;
        return {
          occurrences: [],
          filesRead: 1,
          truncated: false,
          skippedOversized: 0,
          unreadable: [],
        };
      },
    });
    try {
      const outcome = await runPreflight(harness.runtime, CHANGE_REF);
      expect(outcome.ok).toBe(true);
      if (!outcome.ok) return;
      expect(walks).toBe(derived.literals.length);
      expect(outcome.report.checks[3]?.checked).toBe(derived.literals.length);
    } finally {
      harness.dispose();
    }
  });
});
