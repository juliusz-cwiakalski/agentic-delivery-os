/** TC-SPEND-009 — an unresolvable selection refuses before any read and the absent-change runtime refuses by name (AC-F8-2). */
import { describe, expect, test } from "bun:test";
import { createSpendCommandDefinition } from "../../packages/cli/src/commands/spend";
import type { SpendCommandRuntime } from "../../packages/core/src/contracts/index";

const run = async (runtime: SpendCommandRuntime, argv: readonly string[]) =>
  (await createSpendCommandDefinition(runtime).handler?.({ argv } as never)) as {
    error?: { code?: string };
  };

describe("TC-SPEND-009 refusals", () => {
  test("no ref and no active context refuses input.value.rejected", async () => {
    const runtime: SpendCommandRuntime = {
      resolveActiveRef: () => ({ ref: null }),
      report: () => ({ ok: false, error: { kind: "spend", code: "spend.telemetry-absent" } }),
    };
    expect((await run(runtime, ["spend", "change"])).error?.code).toBe("input.value.rejected");
  });

  test("an uncomposed change read refuses before any ledger read", async () => {
    let read = false;
    const runtime: SpendCommandRuntime = {
      resolveActiveRef: () => ({ ref: "GH-434" }),
      report: () => {
        read = true;
        return { ok: false, error: { kind: "spend", code: "spend.telemetry-absent" } };
      },
    };
    expect((await run(runtime, ["spend", "change"])).error?.code).toBe("input.value.rejected");
    expect(read).toBe(false);
  });

  test("a malformed ref refuses by value before the read", async () => {
    let calls = 0;
    const runtime: SpendCommandRuntime = {
      resolveActiveRef: () => ({ ref: null }),
      report: () => ({ ok: false, error: { kind: "spend", code: "spend.telemetry-absent" } }),
      change: () => {
        calls += 1;
        return { ok: false, error: { kind: "spend", code: "spend.telemetry-absent" } };
      },
    };
    expect((await run(runtime, ["spend", "change", "--ref", "bad"])).error?.code).toBe(
      "input.value.rejected",
    );
    expect(calls).toBe(0);
  });
});
