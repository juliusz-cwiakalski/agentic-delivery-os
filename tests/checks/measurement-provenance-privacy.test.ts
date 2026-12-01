/** TC-MEAS-008 — the row carries provenance and aggregates only: no per-session figure, no host path (NFR-10). */
import { describe, expect, test } from "bun:test";
import {
  buildMeasurementCostBlock,
  buildMeasurementRow,
} from "../../packages/core/src/domain/measurement-row";

describe("TC-MEAS-008 provenance privacy", () => {
  test("no per-session figure, token body or absolute host path is written", () => {
    const row = buildMeasurementRow({
      ref: "GH-434",
      changeFolder: "doc/changes/2026-12/2026-12-01--GH-434--x",
      cost: buildMeasurementCostBlock({
        status: "MEASURED",
        figures: { "MET-TOKENS-PHASE": 1 },
        perPhase: [],
        perSeat: [{ harness: "opencode", model: "deepseek" }],
        perGate: [],
        capsuleEventKeys: ["k"],
        runIds: ["r"],
      }),
    });
    const text = JSON.stringify(row);
    expect(text).not.toMatch(/\/home\/|\/Users\/|[A-Z]:\\/u);
    expect(text).not.toContain("sessionId");
    expect(text).not.toContain("perSession");
    expect(text).toContain("runIds");
  });
});
