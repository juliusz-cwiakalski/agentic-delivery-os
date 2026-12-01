/** TC-SPEND-007 — `--phase` and `--by` change emphasis only; an out-of-vocabulary value refuses before any read (AC-F8-2). */
import { describe, expect, test } from "bun:test";
import { createSpendCommandDefinition } from "../../packages/cli/src/commands/spend";
import { joinSpendByRunId } from "../../packages/core/src/domain/spend-join";
import type { SpendCommandRuntime } from "../../packages/core/src/contracts/index";
import { emptySpendReport, gateEvent, phaseEvent, record } from "../fixtures/spend/join-fixtures";

const arm = (): { runtime: SpendCommandRuntime; calls: string[] } => {
  const calls: string[] = [];
  const join = joinSpendByRunId({
    ref: "GH-434",
    records: [record("p1"), record("g1")],
    events: [phaseEvent("p1", "delivery"), gateEvent("g1", "ts")],
  });
  return {
    calls,
    runtime: {
      resolveActiveRef: () => ({ ref: "GH-434" }),
      report: () => ({ ok: false, error: { kind: "spend", code: "spend.telemetry-absent" } }),
      change: (selection) => {
        calls.push(`read:${selection.workItemRef}`);
        return { ok: true, report: emptySpendReport(), join };
      },
    },
  };
};

const run = async (runtime: SpendCommandRuntime, argv: readonly string[]) =>
  (await createSpendCommandDefinition(runtime).handler?.({ argv } as never)) as {
    data?: Record<string, unknown>;
    error?: { code?: string };
  };

describe("TC-SPEND-007 selection", () => {
  test("--phase filters the phase and gate entries and keeps the figures complete", async () => {
    const { runtime } = arm();
    const result = await run(runtime, ["spend", "change", "--phase", "delivery"]);
    const data = result.data as { phases: { phase: string }[]; figures: Record<string, number> };
    expect(data.phases.map((entry) => entry.phase)).toEqual(["delivery"]);
    expect(data.figures["MET-TOKENS-GATE"]).toBeGreaterThan(0);
  });

  test("--by is accepted for the subcommand and the delivered grammar is untouched", async () => {
    const { runtime } = arm();
    for (const by of ["role", "phase", "gate"]) {
      expect((await run(runtime, ["spend", "change", "--by", by])).error).toBeUndefined();
    }
  });

  test("an out-of-vocabulary phase or breakdown refuses before any read", async () => {
    const { runtime, calls } = arm();
    expect((await run(runtime, ["spend", "change", "--phase", "nope"])).error?.code).toBe(
      "input.value.rejected",
    );
    expect((await run(runtime, ["spend", "change", "--by", "nope"])).error?.code).toBe(
      "input.value.rejected",
    );
    expect(calls).toEqual([]);
  });

  test("the delivered spend form still refuses an undeclared flag at the shared identity", async () => {
    const { runtime } = arm();
    expect((await run(runtime, ["spend", "--ref", "GH-434", "--bogus"])).error?.code).toBe(
      "fallback.invocation",
    );
  });
});
