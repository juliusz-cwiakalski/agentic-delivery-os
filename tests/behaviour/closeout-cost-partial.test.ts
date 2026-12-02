/** TC-MEAS-004 — an incomplete source writes PARTIAL/UNAVAILABLE with its reason, blocks nothing and fabricates nothing (AC-F9-4). */
import { describe, expect, test } from "bun:test";
import { buildMeasurementCostBlock } from "../../packages/core/src/domain/measurement-row";

describe("TC-MEAS-004 partial evidence", () => {
  test("a missing source is recorded with its reason and no figure", () => {
    const block = buildMeasurementCostBlock({
      status: "UNAVAILABLE",
      figures: {},
      perPhase: [],
      perSeat: [],
      perGate: [],
      capsuleEventKeys: [],
      runIds: [],
      missingSource: "no captured telemetry for the selected change",
    });
    expect(block.status).toBe("UNAVAILABLE");
    expect(block.missingSource).toContain("no captured telemetry");
    expect(block.perPhase).toEqual([]);
  });

  test("a partial row keeps the figures it could compute and names the gap", () => {
    const block = buildMeasurementCostBlock({
      status: "PARTIAL",
      figures: { "MET-TOKENS-PHASE": 4 },
      perPhase: [],
      perSeat: [],
      perGate: [],
      capsuleEventKeys: ["k"],
      runIds: ["r"],
      missingSource: "gate telemetry absent",
    });
    expect(block.status).toBe("PARTIAL");
    expect(block.fourFigures["MET-TOKENS-PHASE"]).toBe(4);
    expect(block.fourFigures["MET-TOKENS-GATE"]).toBe(0);
    expect(block.missingSource).toBe("gate telemetry absent");
  });
});

describe("GH-434 F-4 status and aggregates derive from the join", () => {
  test("a fully-unattributed change is PARTIAL, never MEASURED with four zeros", async () => {
    const { joinSpendByRunId } = await import("../../packages/core/src/domain/spend-join");
    const { measurementAggregates, measurementMissingSource, measurementSeats, measurementStatus } =
      await import("../../packages/core/src/domain/measurement-row");
    const join = joinSpendByRunId({
      ref: "GH-434",
      records: [
        {
          runId: "stray",
          tokensByClass: { input: 1, output: 2, reasoning: 0, cacheRead: 0, cacheWrite: 0 },
          sessions: 1,
          minutes: 1,
        },
      ],
      events: [],
    });
    const status = measurementStatus(join);
    expect(status).toBe("PARTIAL");
    expect(measurementMissingSource(join, status)).toContain("unattributed=1");
    const aggregates = measurementAggregates(join);
    expect(aggregates.perPhase).toEqual([]);
    expect(measurementSeats([{ harnessKind: "opencode", model: "deepseek" }])).toEqual([
      { harness: "opencode", model: "deepseek" },
    ]);
  });

  test("a fully attributed join is MEASURED and carries the aggregates", async () => {
    const { joinSpendByRunId } = await import("../../packages/core/src/domain/spend-join");
    const { measurementAggregates, measurementStatus } = await import(
      "../../packages/core/src/domain/measurement-row"
    );
    const join = joinSpendByRunId({
      ref: "GH-434",
      records: [
        {
          runId: "p1",
          tokensByClass: { input: 1, output: 2, reasoning: 0, cacheRead: 0, cacheWrite: 0 },
          sessions: 2,
          minutes: 3,
        },
        {
          runId: "g1",
          tokensByClass: { input: 0, output: 1, reasoning: 0, cacheRead: 0, cacheWrite: 0 },
          sessions: 0,
          minutes: 1,
        },
      ],
      events: [
        { kind: "phase.transition", runId: "p1", phase: "delivery" },
        {
          kind: "gate.outcome",
          runId: "g1",
          gateSet: "ts",
          rounds: 2,
          findingsByCategory: { correctness: 1 },
          materiality: { major: 1 },
        },
      ],
    });
    expect(measurementStatus(join)).toBe("MEASURED");
    const aggregates = measurementAggregates(join);
    expect(aggregates.perPhase[0]).toMatchObject({
      phase: "delivery",
      sessions: 2,
      inputTokens: 1,
      outputTokens: 2,
      minutes: 3,
    });
    expect(aggregates.perGate[0]).toMatchObject({ gateSet: "ts", rounds: 2 });
  });

  test("a change with no source at all is UNAVAILABLE", async () => {
    const { joinSpendByRunId } = await import("../../packages/core/src/domain/spend-join");
    const { measurementStatus } = await import("../../packages/core/src/domain/measurement-row");
    expect(measurementStatus(joinSpendByRunId({ ref: "GH-434", records: [], events: [] }))).toBe(
      "UNAVAILABLE",
    );
  });
});
