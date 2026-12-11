/**
 * TC-13 — the draft-map replay (GH-437 AC-13; PROOF-13, DEC-12).
 *
 * The replay runs the past delivered diffs against the draft map and reports
 * the flagged share with the map version and the corpus. A majority share is
 * reported, never blocked: the replay is evidence the owner reads before the map
 * is frozen.
 */
import { describe, expect, test } from "bun:test";
import type { SurfaceMap } from "../../packages/core/src/contracts/surface-map";
import { replaySurfaceMap } from "../../scripts/checks/surface-map-replay";

const MAP: SurfaceMap = {
  schemaVersion: "delivery.surface-map.v1",
  flags: {
    contract: ["packages/core/src/contracts/**"],
    security: ["packages/core/src/state/**"],
  },
  protected: ["packages/core/src/app/**"],
  thinCoverageBelow: 0.6,
};

const corpus = (): readonly { ref: string; paths: readonly string[] }[] => [
  { ref: "aaa1111", paths: ["packages/core/src/contracts/error-table.ts"] },
  { ref: "bbb2222", paths: ["packages/core/src/state/driver/ledger.ts"] },
  { ref: "ccc3333", paths: ["doc/spec/features/feature-result-contract.md"] },
  { ref: "ddd4444", paths: ["packages/core/src/app/daemon.ts", "scripts/checks/x.ts"] },
];

describe("TC-13 the replay reports the flagged share with the map version and the corpus", () => {
  test("the report carries the map version, the corpus and the flagged share", () => {
    const report = replaySurfaceMap({
      map: MAP,
      corpus: { ref: "origin/main-tools", commits: corpus() },
    });
    expect(report.mapVersion.startsWith("delivery.surface-map.v1#")).toBe(true);
    expect(report.mapSource).toBe("draft");
    expect(report.corpus).toEqual({ ref: "origin/main-tools", size: 4 });
    expect(report.flagged).toBe(3);
    expect(report.flaggedShare).toBeCloseTo(0.75, 5);
    expect(report.majority).toBe(true);
    expect(report.blocked).toBe(false);
  });

  test("the printed lines name the map version, the corpus and the share, and a majority is reported not blocked", () => {
    const report = replaySurfaceMap({
      map: MAP,
      corpus: { ref: "origin/main-tools", commits: corpus() },
    });
    const text = report.lines.join("\n");
    expect(text).toContain(report.mapVersion);
    expect(text).toContain("origin/main-tools");
    expect(text).toContain("4");
    expect(text).toContain("75%");
    expect(text).toContain("contract");
    expect(text).toContain("security");
    expect(text).toContain("protected-path");
    // A majority share is reported, never a refusal.
    expect(text.toLowerCase()).toContain("reported");
    expect(text.toLowerCase()).not.toContain("blocked:");
  });

  test("an empty corpus reports zero without dividing by zero", () => {
    const report = replaySurfaceMap({
      map: MAP,
      corpus: { ref: "origin/main-tools", commits: [] },
    });
    expect(report.flagged).toBe(0);
    expect(report.flaggedShare).toBe(0);
    expect(report.majority).toBe(false);
    expect(report.lines.join("\n")).toContain("0");
  });

  test("a diff with no mapped path is not flagged", () => {
    const report = replaySurfaceMap({
      map: MAP,
      corpus: {
        ref: "origin/main-tools",
        commits: [{ ref: "eee5555", paths: ["doc/guides/change-lifecycle.md"] }],
      },
    });
    expect(report.flagged).toBe(0);
    expect(report.flaggedShare).toBe(0);
  });
});
