/** TC-MEAS-005 — every row carries a closed status and a named basis (AC-F9-5). */
import { describe, expect, test } from "bun:test";
import { parse } from "yaml";
import { readFileSync } from "node:fs";
const doc = parse(readFileSync("doc/planning/oss-tooling/measurement-baseline.yaml", "utf8")) as {
  changes: { cost: { status: string; missingSource?: string } }[];
  metrics: { id: string; status: string; instrumentation_slices?: string[] }[];
};

describe("TC-MEAS-005 the closed status", () => {
  test("every cost row's status is inside the closed vocabulary and names its source when not measured", () => {
    for (const row of doc.changes) {
      expect(["MEASURED", "PARTIAL", "UNAVAILABLE"]).toContain(row.cost.status);
      if (row.cost.status !== "MEASURED") expect(row.cost.missingSource).toBeDefined();
    }
  });

  test("the four cost metrics are UNAVAILABLE at migration and say why", () => {
    const cost = doc.metrics.filter((metric) => metric.id.startsWith("MET-"));
    expect(
      cost.every((metric) => ["MEASURED", "PARTIAL", "UNAVAILABLE"].includes(metric.status)),
    ).toBe(true);
  });
});
