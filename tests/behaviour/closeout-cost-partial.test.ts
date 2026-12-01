/** TC-MEAS-004 — an incomplete source writes PARTIAL/UNAVAILABLE with its reason, blocks nothing and fabricates nothing (AC-F9-4). */
import { describe, expect, test } from "bun:test";
import { buildMeasurementCostBlock } from "../../packages/core/src/domain/measurement-row";

describe("TC-MEAS-004 partial evidence", () => {
  test("a missing source is recorded with its reason and no figure", () => {
    const block = buildMeasurementCostBlock({
      status: "UNAVAILABLE",
      figures: {},
      perPhase: [],
      perSeat: [],
      perGate: [],
      capsuleEventKeys: [],
      runIds: [],
      missingSource: "no captured telemetry for the selected change",
    });
    expect(block.status).toBe("UNAVAILABLE");
    expect(block.missingSource).toContain("no captured telemetry");
    expect(block.perPhase).toEqual([]);
  });

  test("a partial row keeps the figures it could compute and names the gap", () => {
    const block = buildMeasurementCostBlock({
      status: "PARTIAL",
      figures: { "MET-TOKENS-PHASE": 4 },
      perPhase: [],
      perSeat: [],
      perGate: [],
      capsuleEventKeys: ["k"],
      runIds: ["r"],
      missingSource: "gate telemetry absent",
    });
    expect(block.status).toBe("PARTIAL");
    expect(block.fourFigures["MET-TOKENS-PHASE"]).toBe(4);
    expect(block.fourFigures["MET-TOKENS-GATE"]).toBe(0);
    expect(block.missingSource).toBe("gate telemetry absent");
  });
});
