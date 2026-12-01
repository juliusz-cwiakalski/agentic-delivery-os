/**
 * TC-SPEND-002 — a phase carries the five token classes, sessions and minutes;
 * a gate carries rounds and findings by category and materiality (AC-F7-2).
 */
import { describe, expect, test } from "bun:test";
import { joinSpendByRunId } from "../../packages/core/src/domain/spend-join";
import { gateEvent, phaseEvent, record } from "../fixtures/spend/join-fixtures";

describe("TC-SPEND-002 the dimensions", () => {
  test("a phase sums the five classes, sessions and minutes", () => {
    const join = joinSpendByRunId({
      ref: "GH-434",
      records: [record("r1", { input: 10, output: 20 }, 2, 5), record("r2", { input: 1 })],
      events: [phaseEvent("r1", "delivery"), phaseEvent("r2", "delivery")],
    });
    const phase = join.phases[0];
    expect(phase?.tokensByClass.input).toBe(11);
    expect(phase?.tokensByClass.output).toBe(120);
    expect(phase?.tokensByClass.reasoning).toBe(0);
    expect(phase?.sessions).toBe(3);
    expect(phase?.minutes).toBe(7);
    expect(Object.keys(phase?.tokensByClass ?? {}).sort()).toEqual([
      "cacheRead",
      "cacheWrite",
      "input",
      "output",
      "reasoning",
    ]);
  });

  test("a gate carries rounds, findings by category and materiality", () => {
    const join = joinSpendByRunId({
      ref: "GH-434",
      records: [record("g1"), record("g2")],
      events: [
        gateEvent("g1", "ts", 2, { correctness: 1 }),
        gateEvent("g2", "ts", 3, { correctness: 2, style: 1 }),
      ],
    });
    const gate = join.gates[0];
    expect(gate?.rounds).toBe(5);
    expect(gate?.findingsByCategory).toEqual({ correctness: 3, style: 1 });
    expect(gate?.materiality).toEqual({ major: 4 });
  });
});
