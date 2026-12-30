/**
 * TC-PEAK-014 — one result states paused and resumed, or the refusal and the
 * park end, with the additive bounded episode fact (GH-413 F-7, AC-F7-1, DM-4,
 * DM-5; the refusal arm is AC-F4-3).
 */
import { describe, expect, test } from "bun:test";
import type { StateRecord } from "../../packages/core/src/contracts/index";
import { createEventProjector } from "../../packages/core/src/domain/event-projection";
import {
  createCommandScenario,
  createPeakScenario,
  readsFrom,
} from "../fixtures/dispatch/golden/harness";
import { COMPLETED_EVIDENCE } from "../fixtures/dispatch/harness";
import {
  atUtcHour,
  RULES_BY_PROFILE,
  SINGLE_WINDOW_RULES,
} from "../fixtures/provider/profile/gh413-rules";

describe("TC-PEAK-014 a resumed episode returns one result that states the pause and resume", () => {
  test("the token and exit match the no-episode control and the episode fact is bounded", async () => {
    const { scenario } = createPeakScenario({
      label: "gh413-result-resumed",
      startMs: atUtcHour(6, 30),
      rules: { ...RULES_BY_PROFILE },
      nomination: "delivery",
    });
    const control = createCommandScenario({
      label: "gh413-result-control",
      evidence: COMPLETED_EVIDENCE,
      reads: readsFrom(),
      nowIso: () => new Date(atUtcHour(11)).toISOString(),
      livenessIntervalMs: 30_000,
      leaseTtlMs: 90_000,
      collectAfterPolls: 2,
      nominate: () => ({ ok: true, profile: "delivery" }),
    });
    try {
      const run = await scenario.invoke(["dispatch", "GH-413", "--json"]);
      const baseline = await control.invoke(["dispatch", "GH-413", "--json"]);
      expect(run.exit).toBe(baseline.exit);
      expect(run.envelope?.data?.result).toBe(baseline.envelope?.data?.result);
      expect(run.envelope?.data?.episode).toMatchObject({
        cause: "peak-window",
        until: "2026-11-12T10:00:00.000Z",
      });
      expect(run.envelope?.data?.episode?.episodeId).toBeDefined();
      expect(run.envelope?.data?.episode?.resumedAt).toBeDefined();
      expect(run.envelope?.data?.lastMessage).toContain("peak-window: paused until");
      expect(run.envelope?.data?.lastMessage).toContain("resumed at");
      expect(baseline.envelope?.data?.episode).toBeUndefined();
    } finally {
      scenario.dispose();
      control.dispose();
    }
  }, 30_000);
});

describe("GH-421 TC-05 a balance-below-floor park ends as a classified stop naming the top-up", () => {
  test("the run ends failed with provider.quota.exceeded, parks with no expiry, and emits only park-edge", async () => {
    const { peak, scenario } = createPeakScenario({
      label: "gh421-result-balance",
      startMs: Date.parse("2026-11-12T11:29:30.000Z"),
      rules: { delivery: SINGLE_WINDOW_RULES },
      nomination: "delivery",
    });
    Object.assign(peak.peak, {
      conditionsFor: ({ profile }: { profile?: string }) =>
        profile === "delivery" ? ({ kind: "balance-below-floor" } as const) : undefined,
    });
    try {
      const run = await scenario.invoke(["dispatch", "GH-413", "--json"]);
      expect(run.exit).toBe(1);
      expect(run.envelope?.data?.result).toBe("failed");
      expect(run.envelope?.data?.error?.code).toBe("provider.quota.exceeded");
      expect(run.envelope?.data?.lastMessage).toContain("balance-below-floor");
      expect(run.envelope?.data?.lastMessage).toContain("below-floor:top-up");
      expect(peak.stopCalls).toHaveLength(1);
      expect(peak.resumed()).toBe(0);
      expect(scenario.calls.restarts).toHaveLength(0);
      expect(scenario.scripted.calls.filter((call) => call === "spawn")).toHaveLength(1);
      expect(scenario.scripted.calls.filter((call) => call === "resume")).toHaveLength(0);
      const parked = peak.parks.filter((park) => park.recoveryState === "parked");
      expect(parked).toHaveLength(1);
      const park = parked[0];
      expect(park?.cause).toBe("balance-below-floor");
      expect(park?.conditionType).toBe("provider-quota");
      expect(park?.condition).toEqual({ type: "provider-quota" });
      expect(park?.until).toBeUndefined();
      expect("until" in (park ?? {})).toBe(false);
      expect(park?.windowEnd).toBeUndefined();
      expect(peak.parks.some((record) => record.recoveryState === "recovered")).toBe(false);

      const projector = createEventProjector();
      projector.project([]);
      const frames = projector.project([
        {
          schemaVersion: "delivery.state.record.v1",
          kind: "queue.park",
          key: "queue.parks:GH-413",
          sequence: 1,
          checksum: "",
          payload: park as never,
        },
      ] as readonly StateRecord[]);
      expect(frames.map((frame) => `${frame.topic}/${frame.kind}`)).toEqual([
        "queue.graph/park-edge",
      ]);
      expect(Object.keys(frames[0]?.payload as Record<string, unknown>)).toEqual([
        "ref",
        "cause",
        "episodeId",
        "recordedAt",
      ]);
    } finally {
      scenario.dispose();
    }
  }, 30_000);
});

describe("TC-PEAK-014 a refused recovery names the refusal and the park end", () => {
  test("the budget-exhaustion arm returns the terminal result with its record, question, and parked state", async () => {
    const { peak, scenario } = createPeakScenario({
      label: "gh413-result-exhausted",
      startMs: atUtcHour(6, 30),
      rules: { ...RULES_BY_PROFILE },
      nomination: "delivery",
      preservation: "session-state-not-preserved",
      restartCount: 3,
      restartBound: 3,
    });
    try {
      const run = await scenario.invoke(["dispatch", "GH-413", "--json"]);
      expect(run.exit).toBe(1);
      expect(run.envelope?.data?.result).toBe("max-restarts");
      expect(run.envelope?.data?.episode?.refusal).toBe("dispatch.restart-budget-exceeded");
      expect(run.envelope?.data?.lastMessage).toContain("recovery refused");
      expect(run.envelope?.data?.lastMessage).toContain("2026-11-12T10:00:00.000Z");
      expect(scenario.calls.exhaustions).toHaveLength(1);
      expect(peak.escalated()).toContain("dispatch.restart-budget-exceeded");
      const parked = peak.parks.filter((park) => park.recoveryState === "parked");
      expect(parked).toHaveLength(1);
    } finally {
      scenario.dispose();
    }
  }, 30_000);
});
