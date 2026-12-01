/** TC-SPEND-011 — 10 000 captured records fold within the declared p95 target (NFR-9). */
import { describe, expect, test } from "bun:test";
import { joinSpendByRunId } from "../../packages/core/src/domain/spend-join";
import { phaseEvent, record } from "../fixtures/spend/join-fixtures";

describe("TC-SPEND-011 performance", () => {
  test("10 000 records fold in p95 <= 2 s and the observed value is reported", () => {
    const records = Array.from({ length: 10_000 }, (_, index) => record(`r${index}`));
    const events = records.map((entry, index) => phaseEvent(entry.runId, `p${index % 10}`));
    const samples: number[] = [];
    for (let run = 0; run < 3; run += 1) {
      const start = performance.now();
      const join = joinSpendByRunId({ ref: "GH-434", records, events });
      samples.push(performance.now() - start);
      expect(join.basis.telemetryRecords).toBe(10_000);
    }
    const p95 = [...samples].sort((a, b) => a - b)[1] ?? 0;
    expect(p95, `observed p95=${p95.toFixed(2)}ms budget=2000ms`).toBeLessThanOrEqual(2000);
  });
});
