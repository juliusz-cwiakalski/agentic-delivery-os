/**
 * TC-04/TC-05 — the map the lint reads is the merge-base read (GH-437 AC-04,
 * AC-05; PROOF-04, PROOF-05).
 *
 * The two map revisions arrive as values, so a working-tree edit to the map
 * declaration changes no verdict, and an unresolvable base reports the map
 * unreadable rather than empty. The signed state is the state `blockers answer
 * <ref> <item-ref> --flag protected-path` produces: an active `protected-path`
 * flag beside the delivered signature (VFACT-23).
 */

import { describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { LintChangeOutcome, LintChangeRuntime } from "@delivery-os/core";
import { lintChange } from "@delivery-os/core";
import type { SurfaceMap } from "../../packages/core/src/contracts/surface-map";
import { surfaceMapVersion } from "../../packages/core/src/domain/surface-map";
import { baseValue, CHANGE_REF, canonical, createHarness } from "../fixtures/contract/lint/harness";

const MAP_PATH = ".jaiship/config.yaml";
const PROTECTED = "packages/core/src/state/driver/runtime-edge.ts";

const map = (patterns: readonly string[], protectedList: readonly string[] = []): SurfaceMap => ({
  schemaVersion: "delivery.surface-map.v1",
  flags: { contract: patterns },
  protected: protectedList,
  thinCoverageBelow: 0.6,
});

const readOf = (base: SurfaceMap | undefined, head: SurfaceMap | undefined) => ({
  status: "read" as const,
  base: { ref: "base-sha", ...(base === undefined ? {} : { map: base }) },
  head: { ref: "head-sha", ...(head === undefined ? {} : { map: head }) },
});

/** The contract declaring the changed paths in scope, with the given active flags. */
const contractWith = (
  activeFlags: readonly string[],
  paths: readonly string[] = [MAP_PATH, PROTECTED],
): string => {
  const value = baseValue();
  const phase = (value.work as { phases: Record<string, unknown>[] }).phases[0];
  if (phase === undefined) throw new Error("the fixture declares no phase");
  phase.paths = [...paths];
  (value.flags as { active: readonly string[] }).active = activeFlags;
  return canonical(value);
};

const reportOf = (outcome: LintChangeOutcome) => {
  if (outcome.report === undefined) throw new Error("the run carries no report");
  return outcome.report;
};

describe("TC-04/TC-05 the merge-base map drives the two codes", () => {
  test("a protected touch without the flag fails step 4 with change.map.protected", () => {
    const harness = createHarness({ contract: contractWith([]), diff: [MAP_PATH, PROTECTED] });
    try {
      const runtime: LintChangeRuntime = {
        ...harness.runtime,
        surfaceMap: readOf(
          map(["packages/core/src/contracts/**"]),
          map(["packages/core/src/contracts/**"]),
        ),
        signedFlags: [],
      };
      const outcome = lintChange(runtime, CHANGE_REF);
      expect(outcome.ok).toBe(false);
      if (outcome.ok) return;
      expect(outcome.code).toBe("change.map.protected");
      const report = reportOf(outcome);
      expect(report.map.status).toBe("read");
      expect(report.findings.map((finding) => finding.code)).toEqual(["change.map.protected"]);
    } finally {
      harness.dispose();
    }
  });

  test("the flag active with the delivered signature clears the protected touch", () => {
    const harness = createHarness({
      contract: contractWith(["protected-path"]),
      diff: [MAP_PATH, PROTECTED],
    });
    try {
      const outcome = lintChange(
        {
          ...harness.runtime,
          surfaceMap: readOf(
            map(["packages/core/src/contracts/**"]),
            map(["packages/core/src/contracts/**"]),
          ),
          signedFlags: ["protected-path"],
        },
        CHANGE_REF,
      );
      expect(outcome.ok).toBe(true);
      expect(reportOf(outcome).map.status).toBe("read");
    } finally {
      harness.dispose();
    }
  });

  test("a removal no remaining pattern covers fails step 4 with change.map.narrowed", () => {
    const harness = createHarness({
      contract: contractWith(["protected-path"], [MAP_PATH]),
      diff: [MAP_PATH],
    });
    try {
      const outcome = lintChange(
        {
          ...harness.runtime,
          surfaceMap: readOf(
            map(["packages/core/src/**"]),
            map(["packages/core/src/contracts/**"]),
          ),
          signedFlags: ["protected-path"],
        },
        CHANGE_REF,
      );
      expect(outcome.ok).toBe(false);
      if (outcome.ok) return;
      expect(outcome.code).toBe("change.map.narrowed");
      expect(reportOf(outcome).findings.map((finding) => finding.code)).toEqual([
        "change.map.narrowed",
      ]);
    } finally {
      harness.dispose();
    }
  });
});

describe("TC-04 the read is the merge-base read, never the working tree", () => {
  test("a working-tree map declaring something else changes no verdict", () => {
    const base = map(["packages/core/src/contracts/**"]);
    const build = (root: string): LintChangeOutcome => {
      const harness = createHarness({ contract: contractWith([]), diff: [MAP_PATH, PROTECTED] });
      try {
        mkdirSync(join(root, ".jaiship"), { recursive: true });
        writeFileSync(
          join(root, ".jaiship/config.yaml"),
          "surfaceMap:\n  flags:\n    contract:\n      - 'src/**'\n  protected:\n    - 'docs/**'\n",
        );
        return lintChange(
          {
            ...harness.runtime,
            worktreeRoot: root,
            surfaceMap: readOf(base, base),
            signedFlags: [],
          },
          CHANGE_REF,
        );
      } finally {
        harness.dispose();
      }
    };
    const harnessRoot = createHarness();
    try {
      const without = build(harnessRoot.root);
      const withDeclaration = build(harnessRoot.root);
      const shapeOfReport = (outcome: LintChangeOutcome) => {
        const report = reportOf(outcome);
        return { map: report.map, findings: report.findings, verdict: report.verdict };
      };
      expect(shapeOfReport(withDeclaration)).toEqual(shapeOfReport(without));
      const first = withDeclaration.ok ? undefined : withDeclaration.code;
      expect(first).toBe("change.map.protected");
      expect(reportOf(withDeclaration).map.version).toBe(surfaceMapVersion(base));
    } finally {
      harnessRoot.dispose();
    }
  });

  test("an unresolvable base reports the map unreadable rather than empty", () => {
    const harness = createHarness({ contract: contractWith([]), diff: [MAP_PATH, PROTECTED] });
    try {
      const outcome = lintChange(
        {
          ...harness.runtime,
          surfaceMap: { status: "unreadable", detail: "the merge base is unresolvable" },
        },
        CHANGE_REF,
      );
      const report = reportOf(outcome);
      expect(report.map.status).toBe("unreadable");
      expect(report.map.detail).toContain("merge base");
      expect(report.findings.some((finding) => finding.code === "change.map.protected")).toBe(
        false,
      );
    } finally {
      harness.dispose();
    }
  });

  test("a lint with no map read reports it unreadable and raises no map code", () => {
    const harness = createHarness({ contract: contractWith([]), diff: [MAP_PATH, PROTECTED] });
    try {
      const report = reportOf(lintChange(harness.runtime, CHANGE_REF));
      expect(report.map.status).toBe("unreadable");
      expect(report.map.detail ?? "").toContain("not empty");
    } finally {
      harness.dispose();
    }
  });
});
