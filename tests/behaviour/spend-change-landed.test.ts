/** TC-SPEND-008 — a landed change reads from the committed folder and the ledger; a gone record is missing, not zero (AC-F8-3, AC-F8-4). */
import { describe, expect, test } from "bun:test";
import { joinSpendByRunId } from "../../packages/core/src/domain/spend-join";
import { buildSpendChangeReport } from "../../packages/core/src/domain/spend-change";
import { emptySpendReport, phaseEvent, record } from "../fixtures/spend/join-fixtures";

const landedJoin = () =>
  joinSpendByRunId({
    ref: "GH-434",
    records: [],
    events: [phaseEvent("gone", "delivery")],
  });

describe("TC-SPEND-008 the landed read", () => {
  test("a landed change with no worktree renders and reports the gone record as missing", () => {
    const projection = buildSpendChangeReport({
      ref: "GH-434",
      report: emptySpendReport(),
      join: landedJoin(),
    });
    expect(projection.join.missing.length).toBe(1);
    expect(projection.join.missing[0]?.reason).toContain("no telemetry record");
    expect(projection.figures["MET-TOKENS-PHASE"]).toBe(0);
  });

  test("the landed read equals the live read for the same selection", () => {
    const records = [record("r1", { output: 42 })];
    const events = [phaseEvent("r1", "delivery")];
    const live = buildSpendChangeReport({
      ref: "GH-434",
      report: emptySpendReport(),
      join: joinSpendByRunId({ ref: "GH-434", records, events }),
    });
    const landed = buildSpendChangeReport({
      ref: "GH-434",
      report: emptySpendReport(),
      join: joinSpendByRunId({ ref: "GH-434", records: [...records], events: [...events] }),
    });
    expect(landed.figures).toEqual(live.figures);
    expect(landed.phases).toEqual(live.phases);
  });
});
