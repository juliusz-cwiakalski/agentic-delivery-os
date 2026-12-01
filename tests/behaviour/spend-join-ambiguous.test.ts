/**
 * TC-SPEND-004 — a record matching more than one candidate is `ambiguous` with
 * its candidates and is never split or assigned (AC-F7-4).
 */
import { describe, expect, test } from "bun:test";
import { joinSpendByRunId } from "../../packages/core/src/domain/spend-join";
import { gateEvent, phaseEvent, record } from "../fixtures/spend/join-fixtures";

describe("TC-SPEND-004 ambiguity", () => {
  test("two candidates list both and attribute nothing", () => {
    const join = joinSpendByRunId({
      ref: "GH-434",
      records: [record("r1")],
      events: [phaseEvent("r1", "delivery"), gateEvent("r1", "ts")],
    });
    expect(join.ambiguous).toEqual([{ runId: "r1", candidates: ["phase:delivery", "gate:ts"] }]);
    expect(join.phases).toEqual([]);
    expect(join.gates).toEqual([]);
    expect(join.basis.attributed).toBe(0);
  });

  test("the single-candidate control is attributed, not ambiguous", () => {
    const join = joinSpendByRunId({
      ref: "GH-434",
      records: [record("r1")],
      events: [phaseEvent("r1", "delivery")],
    });
    expect(join.ambiguous).toEqual([]);
    expect(join.basis.attributed).toBe(1);
  });
});
