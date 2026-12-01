/**
 * TC-SPEND-003 — a phase or gate event with no telemetry record is `missing`
 * with its dimension, runId and reason, never zero and never omitted (AC-F7-3).
 */
import { describe, expect, test } from "bun:test";
import { joinSpendByRunId } from "../../packages/core/src/domain/spend-join";
import { gateEvent, phaseEvent, record } from "../fixtures/spend/join-fixtures";

describe("TC-SPEND-003 missing evidence", () => {
  test("an event with no record is listed, never rendered as zero", () => {
    const join = joinSpendByRunId({
      ref: "GH-434",
      records: [record("r1")],
      events: [phaseEvent("r1", "delivery"), phaseEvent("gone", "closeout")],
    });
    expect(join.missing).toEqual([
      {
        dimension: "phase",
        key: "closeout",
        runId: "gone",
        reason: "no telemetry record carries this runId",
      },
    ]);
    expect(join.phases.map((entry) => entry.phase)).toEqual(["delivery"]);
  });

  test("the paired present control keeps the same event out of missing", () => {
    const join = joinSpendByRunId({
      ref: "GH-434",
      records: [record("r1")],
      events: [phaseEvent("r1", "delivery"), gateEvent("r1", "ts")],
    });
    expect(join.missing).toEqual([]);
    expect(join.basis.missing).toBe(0);
  });
});
