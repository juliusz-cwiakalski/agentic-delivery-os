/** TC-SPEND-006 — `spend change` embeds the delivered report and adds the four figures (AC-F8-1). */
import { describe, expect, test } from "bun:test";
import { createSpendCommandDefinition } from "../../packages/cli/src/commands/spend";
import type { SpendCommandRuntime } from "../../packages/core/src/contracts/index";
import {
  buildSpendChangeReport,
  spendChangeOutboxGap,
  spendChangeOutboxMissingSource,
} from "../../packages/core/src/domain/spend-change";
import { joinSpendByRunId } from "../../packages/core/src/domain/spend-join";
import { emptySpendReport, gateEvent, phaseEvent, record } from "../fixtures/spend/join-fixtures";

describe("TC-SPEND-006 the live projection", () => {
  test("the report member is the delivered report and the figures are the join totals", () => {
    const report = emptySpendReport();
    const join = joinSpendByRunId({
      ref: "GH-434",
      records: [record("p1", { output: 50 }), record("g1", { output: 5 })],
      events: [phaseEvent("p1", "delivery"), gateEvent("g1", "ts", 2, { correctness: 1 })],
    });
    const projection = buildSpendChangeReport({ ref: "GH-434", report, join });
    expect(projection.schemaId).toBe("delivery.spend.change.v1");
    expect(projection.report).toBe(report);
    expect(projection.figures).toEqual({
      "MET-TOKENS-PHASE": 50,
      "MET-TOKENS-GATE": 5,
      "MET-CATCHES-GATE": 1,
      "MET-ROUNDS-GATE": 2,
    });
    expect(projection.phases[0]?.phase).toBe("delivery");
    expect(projection.gates[0]?.gateSet).toBe("ts");
  });
});

describe("TC-09 a pending, dead-lettered or dropped effect is a named gap", () => {
  const intent = (effectId: string, state: string) => ({
    schema: "delivery.outbox.effect.async.v1" as const,
    effectId,
    class: "telemetry" as const,
    ref: "GH-490",
    target: "commit.telemetry:GH-490",
    state: state as never,
    attempts: 0,
    idempotencyKey: `outbox-async:telemetry:${effectId}`,
    recordedAt: "2026-12-13T10:00:00.000Z",
  });

  test("the delivered report member is byte-identical and the additive member names each identity", () => {
    const report = emptySpendReport();
    const join = joinSpendByRunId({
      ref: "GH-490",
      records: [record("p1", { output: 50 })],
      events: [phaseEvent("p1", "delivery")],
    });
    const gap = spendChangeOutboxGap([
      intent("pending-1", "queued"),
      intent("in-flight-1", "in-flight"),
      intent("dead-1", "dead-lettered"),
      intent("dropped-1", "dropped"),
      intent("applied-1", "applied"),
    ]);
    const projection = buildSpendChangeReport({
      ref: "GH-490",
      report,
      join,
      outbox: gap,
    });
    // The delivered member is untouched: same reference, same bytes.
    expect(projection.report).toBe(report);
    expect(JSON.stringify(projection.report)).toBe(JSON.stringify(report));
    expect(projection.outbox).toEqual({
      pending: ["pending-1", "in-flight-1"],
      deadLettered: ["dead-1"],
      dropped: ["dropped-1"],
    });
    const missing = spendChangeOutboxMissingSource(gap) ?? "";
    expect(missing).toContain("pending-1");
    expect(missing).toContain("dead-1");
    expect(missing).toContain("dropped-1");
    expect(missing).not.toContain("applied-1");
  });

  test("a change with no gap carries no additive member", () => {
    const report = emptySpendReport();
    const join = joinSpendByRunId({
      ref: "GH-490",
      records: [record("p1", { output: 1 })],
      events: [phaseEvent("p1", "delivery")],
    });
    const projection = buildSpendChangeReport({
      ref: "GH-490",
      report,
      join,
      outbox: spendChangeOutboxGap([intent("applied-1", "applied")]),
    });
    expect(projection.outbox).toEqual({ pending: [], deadLettered: [], dropped: [] });
    expect(spendChangeOutboxMissingSource(spendChangeOutboxGap([]))).toBeUndefined();
  });
});

describe("TC-09 the CLI projection names the gap in both outputs", () => {
  test("the machine payload carries the identities and the human digest states PARTIAL", async () => {
    const report = emptySpendReport();
    const join = joinSpendByRunId({
      ref: "GH-490",
      records: [record("p1", { output: 7 })],
      events: [phaseEvent("p1", "delivery")],
    });
    const gap = {
      pending: ["pending-1"],
      deadLettered: ["dead-1"],
      dropped: ["dropped-1"],
    };
    const runtime: SpendCommandRuntime = {
      resolveActiveRef: () => ({ ref: "GH-490" }),
      report: () => ({ ok: false, error: { kind: "spend", code: "spend.telemetry-absent" } }),
      change: () => ({ ok: true, report, join, outbox: gap }),
    };
    const definition = createSpendCommandDefinition(runtime);
    const result = (await definition.handler?.({
      argv: ["spend", "change", "--ref", "GH-490"],
    } as never)) as { data?: { report: unknown; outbox?: unknown } };
    // The delivered `delivery.spend.v1` member is still the same object.
    expect(result.data?.report).toBe(report);
    expect(result.data?.outbox).toEqual(gap);
    const human = definition.humanText?.(result.data, { binaryName: "jaiship" } as never) ?? "";
    expect(human).toContain("async outbox gap:");
    expect(human).toContain("pending-1");
    expect(human).toContain("dead-1");
    expect(human).toContain("dropped-1");
    expect(human).toContain("cost row: PARTIAL");
    expect(human).toContain("missingSource=async outbox gap:");
  });
});
