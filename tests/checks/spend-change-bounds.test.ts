/** TC-SPEND-012 — the machine payload and the human digest respect both bounds (NFR-9). */
import { describe, expect, test } from "bun:test";
import { joinSpendByRunId } from "../../packages/core/src/domain/spend-join";
import { buildSpendChangeReport } from "../../packages/core/src/domain/spend-change";
import { renderSpendChangeHuman } from "../../packages/core/src/domain/spend-change-text";
import {
  SPEND_MAX_HUMAN_BYTES,
  SPEND_MAX_HUMAN_LINES,
  SPEND_MAX_MACHINE_BYTES,
} from "../../packages/core/src/contracts/index";
import { emptySpendReport, phaseEvent, record } from "../fixtures/spend/join-fixtures";

describe("TC-SPEND-012 bounds", () => {
  test("a large payload stays inside the machine and human bounds", () => {
    const records = Array.from({ length: 500 }, (_, index) => record(`r${index}`));
    const events = records.map((entry) => phaseEvent(entry.runId, "delivery"));
    const projection = buildSpendChangeReport({
      ref: "GH-434",
      report: emptySpendReport(),
      join: joinSpendByRunId({ ref: "GH-434", records, events }),
    });
    expect(new TextEncoder().encode(JSON.stringify(projection)).length).toBeLessThanOrEqual(
      SPEND_MAX_MACHINE_BYTES,
    );
    const human = renderSpendChangeHuman(projection);
    expect(new TextEncoder().encode(human).length).toBeLessThanOrEqual(SPEND_MAX_HUMAN_BYTES);
    expect(human.split("\n").length).toBeLessThanOrEqual(SPEND_MAX_HUMAN_LINES);
  });
});
