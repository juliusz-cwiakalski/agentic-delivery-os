/** TC-MEAS-002 — the spine is one row per change folder and pm_notes is retained (AC-F9-2). */
import { describe, expect, test } from "bun:test";
import { parse } from "yaml";
import { readFileSync } from "node:fs";
const doc = parse(readFileSync("doc/planning/oss-tooling/measurement-baseline.yaml", "utf8")) as {
  schema_version: number;
  changes: {
    ref: string;
    change_folder: string | null;
    pm_notes?: string;
    cost: { status: string };
  }[];
  metrics: { id: string; instrumentation_slices?: string[] }[];
};

describe("TC-MEAS-002 the spine", () => {
  test("schema_version is 3 and every row is keyed by its folder", () => {
    expect(doc.schema_version).toBe(3);
    expect(doc.changes.length).toBeGreaterThan(0);
    const folders = doc.changes.map((row) => row.change_folder);
    expect(folders.every((folder) => folder === null || folder.startsWith("doc/changes/"))).toBe(
      true,
    );
    expect(new Set(folders.filter((folder) => folder !== null)).size).toBe(
      folders.filter((folder) => folder !== null).length,
    );
  });

  test("pm_notes is retained and the four MET rows carry their INS- slices", () => {
    expect(doc.changes.some((row) => row.pm_notes !== undefined)).toBe(true);
    const cost = doc.metrics.filter(
      (metric) =>
        metric.id.startsWith("MET-TOKENS-") ||
        metric.id.startsWith("MET-CATCHES-GATE") ||
        metric.id.startsWith("MET-ROUNDS-GATE"),
    );
    expect(cost).toHaveLength(4);
    for (const metric of cost) {
      expect(metric.instrumentation_slices?.length ?? 0).toBeGreaterThan(0);
      for (const slice of metric.instrumentation_slices ?? [])
        expect(slice.startsWith("INS-")).toBe(true);
    }
  });
});
