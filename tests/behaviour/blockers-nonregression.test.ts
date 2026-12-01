/**
 * TC-STATE-022 — the lane `blockers` arm is a byte-unchanged surface: the change
 * arm is never selected for a lane invocation, and the lane record kinds,
 * ranking and audience routing are untouched (AC-F2-2, NFR-14).
 */
import { describe, expect, test } from "bun:test";
import {
  type BlockersCommandRuntime,
  createBlockersCommandDefinition,
} from "../../packages/cli/src/commands/blockers";
import type { ChangeArmRuntime } from "../../packages/cli/src/commands/blockers";

const BRAND = {
  productName: "Jaiship",
  binaryName: "jaiship",
  packageScope: "@delivery-os",
  environmentPrefix: "JAISHIP_",
  configDirectoryName: ".jaiship",
  stateDirectoryName: "state",
  mcpToolPrefix: "jaiship_",
} as never;

const throwingArm = (): { arm: ChangeArmRuntime; calls: string[] } => {
  const calls: string[] = [];
  return {
    calls,
    arm: {
      clockIso: () => {
        calls.push("clock");
        return "";
      },
      read: () => {
        calls.push("read");
        return { ok: false, code: "x", detail: "x" };
      },
      apply: async () => {
        calls.push("apply");
        return { ok: false, code: "x", detail: "x" };
      },
    },
  };
};

const runtime = (arm: ChangeArmRuntime): BlockersCommandRuntime => ({
  brand: BRAND,
  clock: { nowMs: () => 0, nowIso: () => "2026-12-01T10:00:00Z" },
  newFenceToken: () => "fence",
  readBlockers: () => ({
    ok: true,
    value: { questions: [], answers: [], present: false, verifiedEmpty: true, recordCount: 0 },
  }),
  appendQuestion: () => ({ ok: false, error: { kind: "state", code: "state.unavailable" } }),
  appendAnswer: () => ({ ok: false, error: { kind: "state", code: "state.unavailable" } }),
  delegationPolicy: {} as never,
  secrets: [],
  change: arm,
});

describe("TC-STATE-022 the lane arm survives", () => {
  test("every lane invocation leaves the change arm untouched", async () => {
    for (const invocation of [
      { positionals: ["publish", "decision", "what?"], flags: { "--lane": "GH-434" } },
      { positionals: ["answer", "q-1"], flags: { "--lane": "GH-434" } },
      { positionals: ["list"], flags: { "--lane": "GH-434" } },
    ]) {
      const { arm, calls } = throwingArm();
      const definition = createBlockersCommandDefinition(runtime(arm));
      await definition.handler?.(invocation as never);
      expect(calls, JSON.stringify(invocation)).toEqual([]);
    }
  });

  test("a lane publish keeps the delivered validation identities", async () => {
    const { arm } = throwingArm();
    const definition = createBlockersCommandDefinition(runtime(arm));
    const missingLane = (await definition.handler?.({
      positionals: ["publish", "decision", "what?"],
      flags: {},
    } as never)) as { error?: { code?: string } };
    expect(missingLane.error?.code).toBe("fallback.invocation");
    const badType = (await definition.handler?.({
      positionals: ["publish", "nonsense", "what?"],
      flags: { "--lane": "GH-434" },
    } as never)) as { error?: { code?: string } };
    expect(badType.error?.code).toBe("blockers.invalid-type");
  });

  test("an unresolvable change ref falls back to the lane grammar, never the change arm", async () => {
    const { arm, calls } = throwingArm();
    const definition = createBlockersCommandDefinition(runtime(arm));
    const result = (await definition.handler?.({
      positionals: ["add", "not-a-ref", "text"],
      flags: {},
    } as never)) as { error?: { code?: string } };
    expect(result.error?.code).toBe("fallback.invocation");
    expect(calls).toEqual([]);
  });
});
