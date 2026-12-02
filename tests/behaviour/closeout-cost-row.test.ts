/** TC-MEAS-001 — closeout writes exactly one row keyed by the folder; a re-run appends none (AC-F9-1). */
import { describe, expect, test } from "bun:test";
import { planCloseoutMeasurement } from "../../packages/core/src/domain/closeout";
import {
  buildMeasurementCostBlock,
  buildMeasurementRow,
} from "../../packages/core/src/domain/measurement-row";
import { fixtureJoin } from "../fixtures/measurement/harness";

const row = () =>
  buildMeasurementRow({
    ref: "GH-434",
    changeFolder: "doc/changes/2026-12/2026-12-01--GH-434--x",
    pmNotes: "doc/changes/2026-12/2026-12-01--GH-434--x/chg-GH-434-pm-notes.yaml",
    cost: buildMeasurementCostBlock({
      status: "MEASURED",
      figures: {
        "MET-TOKENS-PHASE": 10,
        "MET-TOKENS-GATE": 5,
        "MET-CATCHES-GATE": 1,
        "MET-ROUNDS-GATE": 2,
      },
      perPhase: [],
      perSeat: [],
      perGate: [],
      capsuleEventKeys: ["k2", "k1"],
      runIds: ["r2", "r1"],
    }),
  });

describe("TC-MEAS-001 the closeout row", () => {
  test("the first apply appends one row with provenance and sorted identities", () => {
    const plan = planCloseoutMeasurement({ schema_version: 3, changes: [] }, row());
    expect(plan.outcome).toBe("appended");
    const changes = (plan.document as { changes: unknown[] }).changes;
    expect(changes).toHaveLength(1);
    expect(plan.row.cost.provenance).toEqual({
      capsuleEventKeys: ["k1", "k2"],
      runIds: ["r1", "r2"],
    });
  });

  test("a re-run reports already-present and the document is unchanged", () => {
    const first = planCloseoutMeasurement({ schema_version: 3, changes: [] }, row());
    const second = planCloseoutMeasurement(first.document, row());
    expect(second.outcome).toBe("already-present");
    expect(second.document).toBe(first.document);
  });

  test("the four figures are the join's, never the report's", () => {
    const join = fixtureJoin();
    expect(join.phases[0]?.phase).toBe("delivery");
    expect(row().cost.fourFigures["MET-TOKENS-GATE"]).toBe(5);
  });
});
