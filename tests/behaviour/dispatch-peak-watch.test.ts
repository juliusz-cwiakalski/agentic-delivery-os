/**
 * TC-PEAK-002 / TC-PEAK-004 / TC-PEAK-005 — the dispatch-owned watch parks a
 * mid-iteration window, does not exempt a chain-first-no-window nomination, and
 * never stops a lane whose nominated profile declares no window (GH-413 F-1,
 * F-2, AC-F1-2, AC-F2-1, AC-F2-2); and AC-05 — a session already gone when its
 * window opens parks instead of failing, while an accepted-by-none stop keeps
 * the delivered refusal and appends nothing (GH-495 DEC-05).
 */
import { describe, expect, test } from "bun:test";
import type {
  ProviderProfilePeakRules,
  QueueParkRecord,
  StateRecord,
} from "../../packages/core/src/contracts/index";
import { createEventProjector } from "../../packages/core/src/domain/event-projection";
import {
  createCommandScenario,
  createPeakFixture,
  createPeakScenario,
  readsFrom,
} from "../fixtures/dispatch/golden/harness";
import { COMPLETED_EVIDENCE } from "../fixtures/dispatch/harness";
import { atUtcHour, RULES_BY_PROFILE } from "../fixtures/provider/profile/gh413-rules";

const scenarioWithPeak = (
  label: string,
  startMs: number,
  rules: Readonly<Record<string, unknown>>,
  nomination: string,
  collectAfterPolls = 2,
) => {
  const peak = createPeakFixture({
    startMs,
    rules: rules as never,
  });
  const scenario = createCommandScenario({
    label,
    evidence: COMPLETED_EVIDENCE,
    reads: readsFrom(),
    nowIso: peak.clock.iso,
    livenessIntervalMs: 30_000,
    leaseTtlMs: 90_000,
    collectAfterPolls,
    livenessOf: (poll) => ({
      readings: [
        { kind: "session-traffic", status: "sourced", value: poll, observedAt: peak.clock.iso() },
        { kind: "process", status: "sourced", value: poll, observedAt: peak.clock.iso() },
      ],
    }),
    nominate: () => ({ ok: true, profile: nomination }),
    peak: peak.peak,
    waitForCadence: peak.waitForCadence,
  });
  peak.setOnStop(() => scenario.scripted.finishCollect());
  return { peak, scenario };
};

describe("TC-PEAK-002 a window that opens while the lane runs parks and resumes", () => {
  test("the first observation inside the window parks exactly once and the lane resumes", async () => {
    const { peak, scenario } = scenarioWithPeak(
      "gh413-watch-mid",
      atUtcHour(6, 30),
      RULES_BY_PROFILE,
      "delivery",
    );
    try {
      const run = await scenario.invoke(["dispatch", "GH-413", "--json"]);
      expect(run.exit).toBe(0);
      expect(peak.stopCalls).toHaveLength(1);
      const parked = peak.parks.filter((park) => park.recoveryState === "parked");
      expect(parked).toHaveLength(1);
      expect(parked[0]?.cause).toBe("peak-window");
      expect(parked[0]?.until).toBe("2026-11-12T10:00:00.000Z");
      expect(peak.parks.filter((park) => park.recoveryState === "recovered")).toHaveLength(1);
      expect(peak.resumed()).toBe(1);
      expect(peak.reentered()).toHaveLength(0);
    } finally {
      scenario.dispose();
    }
  }, 30_000);
});

describe("TC-PEAK-002 a window that opens mid-iteration parks at its start", () => {
  test("a lane started before the window parks at 06:00 and resumes at the effective end", async () => {
    const { peak, scenario } = scenarioWithPeak(
      "gh413-watch-mid-opening",
      atUtcHour(5, 50),
      RULES_BY_PROFILE,
      "delivery",
      25,
    );
    try {
      const run = await scenario.invoke(["dispatch", "GH-413", "--json"]);
      expect(run.exit).toBe(0);
      expect(peak.stopCalls).toHaveLength(1);
      const parked = peak.parks.filter((park) => park.recoveryState === "parked");
      expect(parked).toHaveLength(1);
      expect(parked[0]?.until).toBe("2026-11-12T10:00:00.000Z");
      expect(peak.resumed()).toBe(1);
    } finally {
      scenario.dispose();
    }
  }, 30_000);
});

describe("TC-PEAK-004 the chain's first entry does not exempt a later nominated profile", () => {
  test("a base profile with no windows still parks the lane nominated to delivery", async () => {
    const { peak, scenario } = scenarioWithPeak(
      "gh413-watch-chain",
      atUtcHour(7),
      { ...RULES_BY_PROFILE, "chain-base": undefined },
      "delivery",
    );
    try {
      const run = await scenario.invoke(["dispatch", "GH-413", "--json"]);
      expect(run.exit).toBe(0);
      const parked = peak.parks.filter((park) => park.recoveryState === "parked");
      expect(parked).toHaveLength(1);
      expect(parked[0]?.providerProfile).toBe("delivery");
      const firstLane = scenario.state.store.readRecords();
      expect(firstLane.ok).toBe(true);
    } finally {
      scenario.dispose();
    }
  }, 30_000);
});

describe("TC-PEAK-005 a profile with no peakWindows is never stopped", () => {
  test("the lane runs through other profiles' open windows with no stop or park", async () => {
    const { peak, scenario } = scenarioWithPeak(
      "gh413-watch-no-window",
      atUtcHour(7),
      RULES_BY_PROFILE,
      "no-window-profile",
    );
    try {
      const run = await scenario.invoke(["dispatch", "GH-413", "--json"]);
      expect(run.exit).toBe(0);
      expect(peak.stopCalls).toHaveLength(0);
      expect(peak.parks.filter((park) => park.cause === "peak-window")).toHaveLength(0);
      expect(peak.resumed()).toBe(0);
    } finally {
      scenario.dispose();
    }
  }, 30_000);
});

describe("TC-PEAK-001 an unconfirmed stop never writes a park", () => {
  test("the watcher keeps observing and no park is appended", async () => {
    const { peak, scenario } = createPeakScenario({
      label: "gh413-watch-unconfirmed-stop",
      startMs: atUtcHour(6, 30),
      rules: { ...RULES_BY_PROFILE },
      nomination: "delivery",
      stopUnconfirmed: true,
      collectAfterPolls: 3,
    });
    try {
      const run = await scenario.invoke(["dispatch", "GH-413", "--json"]);
      expect(run.exit).toBe(0);
      expect(peak.stopCalls.length).toBeGreaterThanOrEqual(1);
      expect(peak.parks.filter((park) => park.cause === "peak-window")).toHaveLength(0);
    } finally {
      scenario.dispose();
    }
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* GH-495 AC-05 — a session already gone when its window opens parks cleanly  */
/* ------------------------------------------------------------------------- */

/**
 * The delivered projection over the park records the watch wrote: exactly the
 * frames one episode emits, without a second write or a fabricated instant.
 */
const parkFrames = (parks: readonly QueueParkRecord[]) => {
  const projector = createEventProjector();
  // The first observation baselines; the records are then a delta.
  projector.project([]);
  const records: readonly StateRecord[] = parks.map((park, index) => ({
    schemaVersion: "delivery.state.record.v1",
    kind: "queue.park",
    key: `queue.parks:${String(park.ref)}:peak-${index + 1}`,
    sequence: index + 1,
    checksum: "",
    payload: park as unknown as StateRecord["payload"],
  }));
  return projector.project(records);
};

describe("AC-05 an absent session is the park the window caused, not a failed attempt", () => {
  test("one not-preserved episode lands with no failed attempt", async () => {
    const { peak, scenario } = createPeakScenario({
      label: "gh495-absent-session",
      startMs: atUtcHour(6, 30),
      rules: { ...RULES_BY_PROFILE },
      nomination: "delivery",
      // Nothing matched and nothing was reaped, and the collection failed.
      stopAbsent: true,
      collectFailsOnce: true,
      // The interrupted-lane recovery the not-preserved episode routes to is
      // admitted under the delivered restart budget.
      restartBudget: 3,
    });
    try {
      const run = await scenario.invoke(["dispatch", "GH-413", "--json"]);
      expect(run.exit).toBe(0);
      // The collection failure is not the run's classification.
      expect(run.envelope?.data?.result).not.toBe("failed");
      expect(run.envelope?.data?.result).not.toBe("state-unverified");
      expect(run.envelope?.data?.error).toBeUndefined();
      expect(peak.stopCalls).toHaveLength(1);
      const parked = peak.parks.filter((park) => park.recoveryState === "parked");
      expect(parked).toHaveLength(1);
      expect(parked[0]?.cause).toBe("peak-window");
      expect(parked[0]?.preservation).toBe("session-state-not-preserved");
      expect(parked[0]?.episodeId ?? "").not.toBe("");
      expect(run.envelope?.data?.episode?.preservation).toBe("session-state-not-preserved");
      // Exactly one episode: its stop, parked and park-edge frames, no resume.
      const kinds = parkFrames(peak.parks).map((frame) => `${frame.topic}/${frame.kind}`);
      expect(kinds.filter((kind) => kind === "dispatch.attempt/stop")).toHaveLength(1);
      expect(kinds.filter((kind) => kind === "dispatch.attempt/parked")).toHaveLength(1);
      expect(kinds.filter((kind) => kind === "queue.graph/park-edge")).toHaveLength(1);
      // A not-preserved episode routes to the interrupted-lane recovery and
      // never fabricates a resume.
      expect(kinds.filter((kind) => kind === "dispatch.attempt/resumed")).toHaveLength(0);
    } finally {
      scenario.dispose();
    }
  }, 30_000);
});

describe("AC-05 a confirmed stop still parks with preserved and keeps the delivered result", () => {
  test("the park carries preserved and the run classifies like the no-watch control", async () => {
    const { peak, scenario } = createPeakScenario({
      label: "gh495-confirmed-stop",
      startMs: atUtcHour(6, 30),
      rules: { ...RULES_BY_PROFILE },
      nomination: "delivery",
    });
    const control = createCommandScenario({
      label: "gh495-confirmed-stop-control",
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
      const parked = peak.parks.filter((park) => park.recoveryState === "parked");
      expect(parked).toHaveLength(1);
      expect(parked[0]?.preservation).toBe("preserved");
      expect(peak.parks.filter((park) => park.recoveryState === "recovered")).toHaveLength(1);
      expect(peak.resumed()).toBe(1);
    } finally {
      scenario.dispose();
      control.dispose();
    }
  }, 30_000);
});

describe("AC-05 an accepted-by-none stop appends no park and keeps its refusal", () => {
  test("targets reaped but no signal accepted stays the delivered failure", async () => {
    const { peak, scenario } = createPeakScenario({
      label: "gh495-accepted-by-none",
      startMs: atUtcHour(6, 30),
      rules: { ...RULES_BY_PROFILE },
      nomination: "delivery",
      // The stop found its targets and they accepted no signal: not absent.
      stopUnconfirmed: true,
      collectFailsOnce: true,
    });
    try {
      const run = await scenario.invoke(["dispatch", "GH-413", "--json"]);
      expect(run.exit).toBe(2);
      expect(run.envelope?.data?.result).toBe("state-unverified");
      expect(run.envelope?.data?.error?.code).toBe("dispatch.state-unverified");
      expect(peak.stopCalls.length).toBeGreaterThanOrEqual(1);
      expect(peak.parks.filter((park) => park.cause === "peak-window")).toHaveLength(0);
    } finally {
      scenario.dispose();
    }
  }, 30_000);
});

/**
 * GH-527 AC-05 / TC-06 — the dispatch-owned watch weekday guard.
 *
 * Monday-Friday 01:00-04:00Z with 300s buffers: effective open 00:55:00Z and
 * effective end 04:05:00Z. Starting at 00:54:00Z the watch stops the lane at
 * its first observation at or after entry, parks it until the effective end,
 * and resumes it only at or after that end; the Saturday control over the same
 * weekday rules yields no stop, park or resume.
 */
const WEEKDAY_WATCH_RULES: Readonly<Record<string, ProviderProfilePeakRules>> = {
  weekday: {
    windows: [
      {
        timezone: "UTC",
        startSecondsOfDay: 3_600,
        endSecondsOfDay: 14_400,
        multiplier: 2,
        bufferBeforeSeconds: 300,
        bufferAfterSeconds: 300,
        days: ["mon", "tue", "wed", "thu", "fri"],
      },
    ],
    graceSecondsDefault: 20,
    graceSecondsMax: 300,
  },
};
const WEEKDAY_EFFECTIVE_OPEN = Date.parse("2026-12-14T00:55:00.000Z");
const WEEKDAY_EFFECTIVE_END = "2026-12-14T04:05:00.000Z";

describe("GH-527 AC-05 the dispatch watch honors the weekday window and its Saturday control", () => {
  test("starting 00:54:00Z on Monday the lane stops once, parks until 04:05:00Z, and resumes at or after it", async () => {
    const { peak, scenario } = scenarioWithPeak(
      "gh527-watch-weekday",
      Date.parse("2026-12-14T00:54:00.000Z"),
      WEEKDAY_WATCH_RULES,
      "weekday",
      5,
    );
    try {
      const run = await scenario.invoke(["dispatch", "GH-413", "--json"]);
      expect(run.exit).toBe(0);
      expect(peak.stopCalls).toHaveLength(1);
      const parked = peak.parks.filter((park) => park.recoveryState === "parked");
      expect(parked).toHaveLength(1);
      expect(parked[0]?.cause).toBe("peak-window");
      expect(parked[0]?.until).toBe(WEEKDAY_EFFECTIVE_END);
      expect(Date.parse(parked[0]?.stoppedAt ?? "")).toBeGreaterThanOrEqual(WEEKDAY_EFFECTIVE_OPEN);
      const recovered = peak.parks.filter((park) => park.recoveryState === "recovered");
      expect(recovered).toHaveLength(1);
      expect(recovered[0]?.cause).toBe("peak-window");
      expect(Date.parse(recovered[0]?.recordedAt ?? "")).toBeGreaterThanOrEqual(
        Date.parse(WEEKDAY_EFFECTIVE_END),
      );
      expect(Date.parse(recovered[0]?.recoveredAt ?? "")).toBeGreaterThanOrEqual(
        Date.parse(WEEKDAY_EFFECTIVE_END),
      );
      expect(peak.resumed()).toBe(1);
    } finally {
      scenario.dispose();
    }
  }, 30_000);

  test("starting Saturday 2026-12-19T01:00:00Z under the same weekday rules stops, parks and resumes nothing", async () => {
    const { peak, scenario } = scenarioWithPeak(
      "gh527-watch-saturday",
      Date.parse("2026-12-19T01:00:00.000Z"),
      WEEKDAY_WATCH_RULES,
      "weekday",
    );
    try {
      const run = await scenario.invoke(["dispatch", "GH-413", "--json"]);
      expect(run.exit).toBe(0);
      expect(peak.stopCalls).toHaveLength(0);
      expect(peak.parks.filter((park) => park.cause === "peak-window")).toHaveLength(0);
      expect(peak.resumed()).toBe(0);
    } finally {
      scenario.dispose();
    }
  }, 30_000);
});
