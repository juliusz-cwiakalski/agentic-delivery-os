/**
 * TC-PREFLIGHT-004 — the changed-literal set is derived by the tool from the
 * declared paths and the diff, never a contract field, and each literal is
 * searched across the repository, its tests, its CI and its documentation with
 * every occurrence reported by path (GH-435 F-5, AC-F5-4, DEC-9, DM-5).
 */
import { describe, expect, test } from "bun:test";
import { deriveChangedLiterals, parseContractValue, runPreflight } from "@delivery-os/core";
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
      searchLiteral: (literal) => occurrences.filter((entry) => entry.literal === literal),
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
      searchLiteral: (literal) => [{ literal, path: ".github/workflows/ci.yml", surface: "ci" }],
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
      searchLiteral: (literal) => [{ literal, path: "doc/probe.md", surface: "documentation" }],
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
