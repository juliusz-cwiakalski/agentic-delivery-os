/** TC-SPEND-006 — `spend change` embeds the delivered report and adds the four figures (AC-F8-1). */
import { describe, expect, test } from "bun:test";
import { joinSpendByRunId } from "../../packages/core/src/domain/spend-join";
import { buildSpendChangeReport } from "../../packages/core/src/domain/spend-change";
import { emptySpendReport, gateEvent, phaseEvent, record } from "../fixtures/spend/join-fixtures";

describe("TC-SPEND-006 the live projection", () => {
  test("the report member is the delivered report and the figures are the join totals", () => {
    const report = emptySpendReport();
    const join = joinSpendByRunId({
      ref: "GH-434",
      records: [record("p1", { output: 50 }), record("g1", { output: 5 })],
      events: [phaseEvent("p1", "delivery"), gateEvent("g1", "ts", 2, { correctness: 1 })],
    });
    const projection = buildSpendChangeReport({ ref: "GH-434", report, join });
    expect(projection.schemaId).toBe("delivery.spend.change.v1");
    expect(projection.report).toBe(report);
    expect(projection.figures).toEqual({
      "MET-TOKENS-PHASE": 50,
      "MET-TOKENS-GATE": 5,
      "MET-CATCHES-GATE": 1,
      "MET-ROUNDS-GATE": 2,
    });
    expect(projection.phases[0]?.phase).toBe("delivery");
    expect(projection.gates[0]?.gateSet).toBe("ts");
  });
});
