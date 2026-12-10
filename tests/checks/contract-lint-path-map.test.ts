/**
 * TC-LINT-007 — the path step reports out-of-scope and unmodified against the
 * declared paths and a diff fixture while the map read reports itself unreadable
 * when the runtime supplies none, and no surface map is created (AC-F4-1,
 * AC-G1-14, DEC-19, Appendix C; GH-437 AC-04, AC-05).
 */
import { describe, expect, test } from "bun:test";
import type { LintChangeOutcome } from "@delivery-os/core";
import { globToRegExp, lintChange } from "@delivery-os/core";
import { ERROR_TABLE } from "../../packages/core/src/contracts/index";
import {
  baseValue,
  CHANGE_REF,
  canonical,
  createHarness,
  type LintHarness,
} from "../fixtures/contract/lint/harness";

const UNCHANGED = "tests/fixtures/contract/lint/unchanged.txt";
const FOLDER = "tests/fixtures/contract/lint/";
const INSIDE = "tests/fixtures/contract/lint/inside.txt";
const OUTSIDE = "src/rogue.ts";

/** The base contract declaring one unchanged write path and one folder. */
const withPaths = (): string => {
  const value = baseValue();
  const work = value.work as { phases: Record<string, unknown>[] };
  const phase = work.phases[0];
  if (phase === undefined) throw new Error("the fixture declares no phase");
  phase.paths = [UNCHANGED, FOLDER];
  return canonical(value);
};

const reportOf = (outcome: LintChangeOutcome) => {
  if (outcome.ok) throw new Error("the lint passed where an out-of-scope path was expected");
  if (outcome.report === undefined) throw new Error("the refusal carries no report");
  return outcome.report;
};

describe("TC-LINT-007 the path step reports out-of-scope and unmodified while the map read reports unreadable", () => {
  test("the path step reports out-of-scope and unmodified while the map read reports unreadable", () => {
    const harness: LintHarness = createHarness({
      contract: withPaths(),
      diff: [INSIDE, OUTSIDE],
    });

    // 1. The outside path is out of scope; the unchanged declared write path is
    //    unmodified.
    const report = reportOf(lintChange(harness.runtime, CHANGE_REF));
    expect(
      report.findings.some(
        (finding) => finding.code === "change.paths.out-of-scope" && finding.field === OUTSIDE,
      ),
    ).toBe(true);
    expect(
      report.findings.some(
        (finding) =>
          finding.code === "change.paths.unmodified" &&
          finding.field === "work.phases[0].paths[0]" &&
          finding.identifier === "PH-01",
      ),
    ).toBe(true);

    // 2. The undeclared diff path inside the declared folder is a warning only.
    expect(
      report.warnings.some(
        (warning) => warning.kind === "change.paths.undeclared" && warning.field === INSIDE,
      ),
    ).toBe(true);

    // 3. A lint with no map read reports it unreadable and yields neither map code.
    expect(
      report.findings.some(
        (finding) =>
          finding.code === "change.map.protected" || finding.code === "change.map.narrowed",
      ),
    ).toBe(false);
    expect(report.map).toMatchObject({
      status: "unreadable",
      codes: ["change.map.protected", "change.map.narrowed"],
    });
    expect(String(report.map.detail)).toContain("not empty");

    // 4. The code table declares both map rows landed.
    const rows = ERROR_TABLE.filter(
      (entry) => entry.code === "change.map.protected" || entry.code === "change.map.narrowed",
    );
    expect(rows.map((row) => row.code)).toEqual(["change.map.protected", "change.map.narrowed"]);
    for (const row of rows) {
      expect(String(row.summary)).not.toContain("T4");
      expect(String(row.remediationHint)).not.toContain("verified-empty");
      expect(row.consequence).toBe("landed");
    }

    // 5. No surface map is created: the change folder keeps only its contract.
    expect(harness.folderFiles()).toEqual([`chg-${CHANGE_REF}-contract.yaml`]);
    harness.dispose();
  });
});

describe("TC-LINT-007 a `?` glob is exactly one character and a `?` glob matching nothing is refused (R-5)", () => {
  test("the glob is one character and the path step refuses an unmatched declared glob", () => {
    // `?` is exactly one character inside a segment; never a run and never zero.
    expect(globToRegExp("pr?be.ts").test("pr1be.ts")).toBe(true);
    expect(globToRegExp("pr?be.ts").test("prbe.ts")).toBe(false);
    expect(globToRegExp("pr?be.ts").test("pr-anything-be.ts")).toBe(false);

    // A declared `?` glob that matches nothing fails the path step.
    const value = baseValue();
    const phase = (value.work as { phases: Record<string, unknown>[] }).phases[0];
    if (phase === undefined) throw new Error("the fixture declares no phase");
    phase.paths = ["packages/core/src/pr?be.ts"];
    const harness = createHarness({
      contract: canonical(value),
      diff: [],
      pathExists: () => false,
    });
    try {
      const outcome = lintChange(harness.runtime, CHANGE_REF);
      expect(outcome.ok).toBe(false);
      if (outcome.ok) return;
      expect(outcome.code).toBe("change.ref.unresolved");
      expect(outcome.field).toContain("paths[0].path");
    } finally {
      harness.dispose();
    }
  });
});
