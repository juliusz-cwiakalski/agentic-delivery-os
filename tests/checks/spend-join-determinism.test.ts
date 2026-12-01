/** TC-SPEND-010 — twenty identical join runs differ in no byte (NFR-6). */
import { describe, expect, test } from "bun:test";
import { joinSpendByRunId } from "../../packages/core/src/domain/spend-join";
import { gateEvent, phaseEvent, record } from "../fixtures/spend/join-fixtures";

describe("TC-SPEND-010 determinism", () => {
  test("twenty runs serialise identically", () => {
    const runs = new Set<string>();
    for (let index = 0; index < 20; index += 1) {
      runs.add(
        JSON.stringify(
          joinSpendByRunId({
            ref: "GH-434",
            records: [record("p1"), record("g1")],
            events: [phaseEvent("p1", "delivery"), gateEvent("g1", "ts")],
          }),
        ),
      );
    }
    expect(runs.size).toBe(1);
  });
});
