/** TC-SPEND-013 — no absolute host path and no per-session figure appears in a cost output (NFR-10). */
import { describe, expect, test } from "bun:test";
import { joinSpendByRunId } from "../../packages/core/src/domain/spend-join";
import { buildSpendChangeReport } from "../../packages/core/src/domain/spend-change";
import { renderSpendChangeHuman } from "../../packages/core/src/domain/spend-change-text";
import { emptySpendReport, phaseEvent, record } from "../fixtures/spend/join-fixtures";

describe("TC-SPEND-013 privacy", () => {
  test("the payload and digest carry refs and aggregates only", () => {
    const projection = buildSpendChangeReport({
      ref: "GH-434",
      report: emptySpendReport(),
      join: joinSpendByRunId({
        ref: "GH-434",
        records: [record("r1")],
        events: [phaseEvent("r1", "delivery")],
      }),
    });
    const payload = JSON.stringify(projection);
    expect(payload).not.toMatch(/\/home\/|\/Users\/|[A-Z]:\\/u);
    expect(payload).not.toContain("perSession");
    const human = renderSpendChangeHuman(projection);
    expect(human).not.toMatch(/\/home\/|\/Users\//u);
  });
});
