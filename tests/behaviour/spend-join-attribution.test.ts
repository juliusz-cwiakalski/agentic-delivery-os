/**
 * TC-SPEND-001 — each telemetry record is attributed by runId to exactly one
 * phase or gate event, and the basis reconciles (AC-F7-1).
 */
import { describe, expect, test } from "bun:test";
import { joinSpendByRunId } from "../../packages/core/src/domain/spend-join";
import { gateEvent, phaseEvent, record } from "../fixtures/spend/join-fixtures";

describe("TC-SPEND-001 the runId attribution", () => {
  test("a record with one phase candidate is attributed to that phase", () => {
    const join = joinSpendByRunId({
      ref: "GH-434",
      records: [record("run-1")],
      events: [phaseEvent("run-1", "delivery")],
    });
    expect(join.phases.map((entry) => entry.phase)).toEqual(["delivery"]);
    expect(join.basis).toMatchObject({ telemetryRecords: 1, attributed: 1, missing: 0 });
    expect(join.basis.attributed + join.basis.unattributed + join.basis.ambiguous).toBe(
      join.basis.telemetryRecords,
    );
  });

  test("a record with one gate candidate is attributed to that gate", () => {
    const join = joinSpendByRunId({
      ref: "GH-434",
      records: [record("run-2")],
      events: [gateEvent("run-2", "ts-aggregate")],
    });
    expect(join.gates.map((entry) => entry.gateSet)).toEqual(["ts-aggregate"]);
    expect(join.basis.attributed).toBe(1);
  });

  test("the source counts reconcile across every outcome", () => {
    const join = joinSpendByRunId({
      ref: "GH-434",
      records: [record("run-a"), record("run-x"), record("run-dup")],
      events: [
        phaseEvent("run-a", "delivery"),
        phaseEvent("run-dup", "delivery"),
        gateEvent("run-dup", "ts"),
      ],
    });
    expect(join.basis.unattributed).toBe(1);
    expect(join.basis.ambiguous).toBe(1);
    expect(join.unattributed[0]?.runId).toBe("run-x");
    expect(join.ambiguous[0]?.candidates).toHaveLength(2);
  });
});
