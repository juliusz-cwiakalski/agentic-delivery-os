/**
 * TC-SPEND-005 — the runId join is authoritative, the embedded report's
 * capture-time phase dimension is not, and a disagreement is disclosed as
 * `attributionDivergence` (AC-F8-1's note).
 */
import { describe, expect, test } from "bun:test";
import { joinSpendByRunId } from "../../packages/core/src/domain/spend-join";
import { phaseEvent, record } from "../fixtures/spend/join-fixtures";

describe("TC-SPEND-005 the runId basis", () => {
  test("a disagreeing report phase yields the declared divergence, never a silent preference", () => {
    const join = joinSpendByRunId({
      ref: "GH-434",
      records: [record("r1", { output: 300 })],
      events: [phaseEvent("r1", "delivery"), phaseEvent("r2", "closeout")],
      reportPhases: [
        { phase: "delivery", tokens: 100 },
        { phase: "closeout", tokens: 0 },
      ],
    });
    const divergence = join.attributionDivergence.find((entry) => entry.phase === "delivery");
    expect(divergence).toBeDefined();
    expect(divergence?.runIdTokens).toBe(300);
    expect(divergence?.reportTokens).toBe(100);
    expect(divergence?.delta).toBe(200);
    expect(divergence?.counts.runIdRecords).toBe(1);
  });

  test("agreeing phases and absent report phases disclose nothing", () => {
    const join = joinSpendByRunId({
      ref: "GH-434",
      records: [record("r1", { output: 100 })],
      events: [phaseEvent("r1", "delivery")],
      reportPhases: [{ phase: "delivery", tokens: 100 }],
    });
    expect(join.attributionDivergence).toEqual([]);
    const noReport = joinSpendByRunId({
      ref: "GH-434",
      records: [record("r1")],
      events: [phaseEvent("r1", "delivery")],
    });
    expect(noReport.attributionDivergence).toEqual([]);
  });
});
