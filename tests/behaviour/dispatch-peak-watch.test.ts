/**
 * TC-PEAK-002 / TC-PEAK-004 / TC-PEAK-005 — the dispatch-owned watch parks a
 * mid-iteration window, does not exempt a chain-first-no-window nomination, and
 * never stops a lane whose nominated profile declares no window (GH-413 F-1,
 * F-2, AC-F1-2, AC-F2-1, AC-F2-2); and AC-05 — a session already gone when its
 * window opens parks instead of failing, while an accepted-by-none stop keeps
 * the delivered refusal and appends nothing (GH-495 DEC-05).
 */
import { describe, expect, test } from "bun:test";
import { type DispatchPorts, runDispatch } from "../../packages/core/src/app/dispatch";
import {
  appendDispatchLane,
  readDispatchAttempts,
  readDispatchLanes,
} from "../../packages/core/src/app/dispatch-ledger";
import type {
  HarnessEvidence,
  HarnessResult,
  HarnessSessionHandle,
  HarnessSessionPort,
  ProviderProfilePeakRules,
  QueueParkRecord,
  StateRecord,
} from "../../packages/core/src/contracts/index";
import { createEventProjector } from "../../packages/core/src/domain/event-projection";
import { classifyHarnessEvidence } from "../../packages/core/src/domain/harness-classify";
import {
  createCommandScenario,
  createPeakFixture,
  createPeakScenario,
  readsFrom,
} from "../fixtures/dispatch/golden/harness";
import { COMPLETED_EVIDENCE, createDispatchState } from "../fixtures/dispatch/harness";
import {
  atUtcHour,
  RULES_BY_PROFILE,
  SINGLE_WINDOW_RULES,
} from "../fixtures/provider/profile/gh413-rules";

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

/* ------------------------------------------------------------------------- */
/* GH-421 TC-01 — a peak-window seat switch at the next spawn                 */
/* ------------------------------------------------------------------------- */

/**
 * A direct `runDispatch` fixture over a recording harness port and an injected
 * clock: the real engine, the real watch decision, and a deterministic seat
 * substitution seam. Every spawn and resume call records its binding and the
 * instant it happened, so the test can prove no call inside the window lands
 * on the open-window provider.
 */
const createSeatSwitchFixture = (options: {
  readonly label: string;
  readonly startMs: number;
  readonly rules: Readonly<Record<string, ProviderProfilePeakRules>>;
  readonly nomination: string;
  readonly seats?: readonly {
    readonly seat: string;
    readonly provider: string;
    readonly model: string;
  }[];
  readonly conditionsFor?: NonNullable<DispatchPorts["peak"]>["conditionsFor"];
  readonly availabilityFor?: (profile: string | undefined, provider: string) => boolean | undefined;
  readonly seatSubstitute?: NonNullable<DispatchPorts["peak"]>["seatSubstitute"];
  readonly completeOnSeatSwitch?: boolean;
}) => {
  const state = createDispatchState(`gh421-${options.label}`);
  let nowMs = options.startMs;
  let resolveCollect: (() => void) | undefined;
  let collectAutoResolves = false;
  const calls: string[] = [];
  const spawns: Array<{
    readonly at: string;
    readonly binding: string | undefined;
  }> = [];
  const resumes: Array<{
    readonly at: string;
    readonly binding: string | undefined;
    readonly sessionId: string;
    readonly workDirectory: string;
  }> = [];
  const stopCalls: { readonly graceMs: number }[] = [];
  const substituteRequests: Array<{
    readonly seat: string;
    readonly provider: string;
    readonly profile?: string;
    readonly cause: string;
  }> = [];
  const parks: QueueParkRecord[] = [];
  const switchesSeen: string[] = [];
  const decisionsSeen: Array<{ readonly seat: string; readonly toModel: string }> = [];
  const returnsSeen: string[] = [];
  const handle: HarnessSessionHandle = {
    harnessKind: "opencode",
    sessionId: "session-switch-1",
    treeRoot: "/tmp/session-switch-1",
    workItemRef: "GH-413",
  };
  const evidence: HarnessEvidence = COMPLETED_EVIDENCE;
  const harness: HarnessSessionPort = {
    spawn: async (input) => {
      calls.push("spawn");
      spawns.push({
        at: new Date(nowMs).toISOString(),
        binding: input.binding?.resolvedModel,
      });
      return { ok: true, value: handle };
    },
    deliver: async () => ({ ok: true, value: handle }),
    resume: async (input) => {
      calls.push("resume");
      resumes.push({
        at: new Date(nowMs).toISOString(),
        binding: input.binding?.resolvedModel,
        sessionId: input.handle.sessionId,
        workDirectory: input.descriptor?.workDirectory ?? "",
      });
      return { ok: true, value: input.handle };
    },
    collect: async (): Promise<HarnessResult<HarnessEvidence>> => {
      calls.push("collect");
      if (collectAutoResolves) return { ok: true, value: evidence };
      return new Promise((resolve) => {
        resolveCollect = () => resolve({ ok: true, value: evidence });
      });
    },
    classify: (input) => classifyHarnessEvidence(input),
    liveness: async () => {
      calls.push("liveness");
      return {
        ok: true,
        value: {
          readings: [
            {
              kind: "session-traffic",
              status: "sourced",
              value: calls.length,
              observedAt: new Date(nowMs).toISOString(),
            },
            {
              kind: "process",
              status: "sourced",
              value: 1,
              observedAt: new Date(nowMs).toISOString(),
            },
          ],
        },
      };
    },
    listSessions: async () => ({ ok: true, value: { handles: [handle] } }),
  };
  const finishCollect = (): void => {
    collectAutoResolves = true;
    const resolve = resolveCollect;
    resolveCollect = undefined;
    resolve?.();
  };
  const ports: DispatchPorts = {
    store: state.store,
    fenceToken: state.fenceToken,
    harness,
    harnessKind: "opencode",
    descriptor: { kind: "host", workDirectory: state.root, environment: [] },
    prompt: "deliver GH-413",
    ref: "GH-413",
    evidenceClass: "pilot",
    repository: "github.com/owner/repo",
    handoverState: "dual-run",
    nowIso: () => new Date(nowMs).toISOString(),
    newAttemptId: () => "attempt-gh421-switch",
    newDivergenceId: () => "DIV-gh421-switch",
    readTruth: async () => readsFrom(),
    claimLease: () => ({ ok: true, leaseId: "lease-gh421" }),
    releaseLease: () => true,
    phaseLedger: { completed: 3, total: 9, variant: "full" },
    laneOwner: { processId: 4242, startedAt: new Date(options.startMs).toISOString() },
    harnessBinding: {
      agent: "pm",
      seat: "pm",
      resolvedModel: "coding-plan/claude-opus",
    },
    nominate: () => ({ ok: true, profile: options.nomination }),
    livenessIntervalMs: 30_000,
    leaseTtlMs: 90_000,
    killGraceMs: 20_000,
    waitForCadence: (cadenceMs) => {
      let cancelled = false;
      const promise = Promise.resolve().then(() => {
        if (!cancelled) nowMs += cadenceMs;
      });
      return {
        promise,
        cancel: () => {
          cancelled = true;
        },
      };
    },
    peak: {
      watchEnabled: true,
      rulesFor: (profile) => options.rules[profile],
      parks: () => parks,
      recoverParks: () => ({ ok: true }),
      unexpiredStandingPark: () => undefined,
      stop: async ({ graceMs }) => {
        stopCalls.push({ graceMs });
        finishCollect();
        return "preserved";
      },
      appendPark: (record) => {
        parks.push(record);
        return true;
      },
      appendRecovery: (record) => {
        parks.push(record);
        return true;
      },
      holdActive: () => false,
      newEpisodeId: (ref) => `episode-${ref}-1`,
      branch: () => "feat/GH-421/lane-survives-provider-exhaustion",
      resumeSession: async () => true,
      reenter: async () => true,
      restartCount: () => 0,
      restartBound: () => 3,
      economics: () => ({ prefillCost: null, uniqueProgress: null }),
      recoveryAdmission: "budget-only",
      escalate: () => {},
      seatsForLane: ({ profile }) =>
        (
          options.seats ?? [
            {
              seat: "pm",
              provider: "coding-plan",
              model: "coding-plan/claude-opus",
            },
          ]
        ).map((seat) => ({
          ...seat,
          ...(profile === undefined ? {} : { profile }),
        })),
      ...(options.conditionsFor === undefined ? {} : { conditionsFor: options.conditionsFor }),
      ...(options.availabilityFor === undefined
        ? {}
        : { availabilityFor: options.availabilityFor }),
      seatSubstitute: (request) => {
        substituteRequests.push({
          seat: request.seat,
          provider: request.provider,
          ...(request.profile === undefined ? {} : { profile: request.profile }),
          cause: request.cause,
        });
        if (options.seatSubstitute !== undefined) return options.seatSubstitute(request);
        if (request.seat !== "pm" || request.provider !== "coding-plan") return undefined;
        return {
          seat: "pm",
          toProvider: "deepseek",
          toModel: "deepseek/deepseek-reasoner",
          toProfile: "backup",
          cause: request.cause,
        };
      },
      newSwitchId: ({ ref, seat }) => `switch-${ref}-${seat}-1`,
      onSeatSwitch: ({ decision }) => {
        switchesSeen.push(decision.switchId);
        decisionsSeen.push({ seat: decision.seat, toModel: decision.toModel });
        if (options.completeOnSeatSwitch === true) finishCollect();
      },
      onSeatReturn: ({ ref }) => {
        returnsSeen.push(ref);
      },
    },
  };
  return {
    state,
    ports,
    spawns,
    resumes,
    stopCalls,
    substituteRequests,
    parks,
    switchesSeen,
    decisionsSeen,
    returnsSeen,
    calls,
    dispose: () => state.dispose(),
  };
};

const laneFrames = (
  records: readonly {
    readonly state: "active" | "terminal";
    readonly seatSwitches?: readonly unknown[];
  }[],
) => {
  const projector = createEventProjector();
  projector.project([]);
  return projector.project(
    records.map((record, index) => ({
      schemaVersion: "delivery.state.record.v1",
      kind: "dispatch.lane",
      key: "dispatch.lanes:GH-413",
      sequence: index + 1,
      checksum: "",
      payload: record as never,
    })) as readonly StateRecord[],
  );
};

describe("GH-421 TC-01 a peak-window seat switch at the next spawn", () => {
  test("the affected seat switches before the next call, emits one switched frame, and never calls the open-window provider inside the window", async () => {
    const fixture = createSeatSwitchFixture({
      label: "tc01-switch",
      startMs: Date.parse("2026-11-12T05:59:30.000Z"),
      rules: { delivery: SINGLE_WINDOW_RULES },
      nomination: "delivery",
    });
    try {
      const result = await runDispatch(fixture.ports);
      expect(result.ok).toBe(true);
      // One bounded-grace stop on the running session and no park record.
      expect(fixture.stopCalls).toHaveLength(1);
      expect(fixture.stopCalls[0]?.graceMs).toBe(20_000);
      expect(fixture.parks).toHaveLength(0);
      expect(fixture.substituteRequests).toEqual([
        { seat: "pm", provider: "coding-plan", profile: "delivery", cause: "peak-window" },
      ]);
      // One spawn before the window; the restart resumes the same session with
      // the substituted binding, never spawning a second session.
      expect(fixture.spawns).toHaveLength(1);
      expect(fixture.spawns[0]?.at).toBe("2026-11-12T05:59:30.000Z");
      expect(fixture.spawns[0]?.binding).toBe("coding-plan/claude-opus");
      expect(fixture.resumes.length).toBeGreaterThanOrEqual(1);
      for (const call of fixture.resumes) {
        expect(Date.parse(call.at)).toBeGreaterThanOrEqual(atUtcHour(6));
        expect(call.binding).toBe("deepseek/deepseek-reasoner");
        expect(call.sessionId).toBe("session-switch-1");
      }
      // The lane record carries the bounded switch and the active/terminal
      // record, and the projection emits exactly one v3 switched frame.
      const lanes = readDispatchLanes(fixture.state.store);
      expect(lanes.ok).toBe(true);
      if (!lanes.ok) return;
      const latest = lanes.records.at(-1);
      expect(latest?.seatSwitches).toHaveLength(1);
      expect(latest?.seatSwitches?.[0]).toMatchObject({
        switchId: "switch-GH-413-pm-1",
        seat: "pm",
        fromProvider: "coding-plan",
        fromModel: "coding-plan/claude-opus",
        fromProfile: "delivery",
        toProvider: "deepseek",
        toModel: "deepseek/deepseek-reasoner",
        toProfile: "backup",
        cause: "peak-window",
        switchedAt: "2026-11-12T06:00:00.000Z",
      });
      expect(fixture.switchesSeen).toEqual(["switch-GH-413-pm-1"]);
      const switched = laneFrames(lanes.records).filter(
        (frame) => frame.topic === "dispatch.attempt" && frame.kind === "switched",
      );
      expect(switched).toHaveLength(1);
      expect(switched[0]?.taxonomyVersion).toBe("v3");
      expect(switched[0]?.payload).toMatchObject({
        ref: "GH-413",
        seat: "pm",
        fromProvider: "coding-plan",
        fromModel: "coding-plan/claude-opus",
        toProvider: "deepseek",
        toModel: "deepseek/deepseek-reasoner",
        toProfile: "backup",
        cause: "peak-window",
      });
    } finally {
      fixture.dispose();
    }
  }, 30_000);

  test("no-window control: a profile with no window stops, switches, and emits nothing", async () => {
    const fixture = createSeatSwitchFixture({
      label: "tc01-no-window",
      startMs: atUtcHour(6, 30),
      rules: {},
      nomination: "delivery",
    });
    try {
      // Resolve the collection on the first liveness poll so the watch makes
      // at least one observation and the lane still ends cleanly.
      let finishControl: (() => void) | undefined;
      const harness = fixture.ports.harness;
      const resolvedPorts: DispatchPorts = {
        ...fixture.ports,
        harness: {
          ...harness,
          collect: () =>
            new Promise((resolve) => {
              finishControl = () => resolve({ ok: true, value: COMPLETED_EVIDENCE });
            }),
          liveness: async (input) => {
            const report = await harness.liveness(input);
            finishControl?.();
            return report;
          },
        },
      };
      const result = await runDispatch(resolvedPorts);
      expect(result.ok).toBe(true);
      expect(fixture.stopCalls).toEqual([]);
      expect(fixture.substituteRequests).toEqual([]);
      expect(fixture.parks).toEqual([]);
      expect(fixture.spawns).toHaveLength(1);
      expect(fixture.spawns[0]?.binding).toBe("coding-plan/claude-opus");
      expect(fixture.resumes).toEqual([]);
      expect(fixture.switchesSeen).toEqual([]);
      const lanes = readDispatchLanes(fixture.state.store);
      expect(lanes.ok).toBe(true);
      if (!lanes.ok) return;
      expect(
        laneFrames(lanes.records).filter(
          (frame) => frame.topic === "dispatch.attempt" && frame.kind === "switched",
        ),
      ).toEqual([]);
    } finally {
      fixture.dispose();
    }
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* GH-421 TC-42 — multi-seat watch binds affected and unaffected seats (RFIND-33) */
/* ------------------------------------------------------------------------- */

describe("GH-421 TC-42 multi-seat watch binds each seat independently", () => {
  test("a profile-level window binds both seats to their own substitute models", async () => {
    const fixture = createSeatSwitchFixture({
      label: "tc42-both",
      startMs: Date.parse("2026-11-12T05:59:30.000Z"),
      rules: { delivery: SINGLE_WINDOW_RULES },
      nomination: "delivery",
      seats: [
        { seat: "pm", provider: "coding-plan", model: "coding-plan/claude-opus" },
        { seat: "coder", provider: "coding-plan", model: "coding-plan/claude-sonnet" },
      ],
      seatSubstitute: (request) =>
        request.provider === "coding-plan"
          ? {
              seat: request.seat,
              toProvider: "deepseek",
              toModel:
                request.seat === "pm" ? "deepseek/deepseek-reasoner" : "deepseek/deepseek-coder",
              toProfile: "backup",
              cause: request.cause,
            }
          : undefined,
    });
    try {
      const result = await runDispatch(fixture.ports);
      expect(result.ok).toBe(true);
      expect(fixture.stopCalls).toHaveLength(1);
      expect(fixture.spawns).toHaveLength(1);
      expect(fixture.spawns[0]?.binding).toBe("coding-plan/claude-opus");
      expect(fixture.resumes.length).toBeGreaterThanOrEqual(1);
      expect(fixture.resumes.every((call) => call.binding === "deepseek/deepseek-reasoner")).toBe(
        true,
      );
      expect(fixture.decisionsSeen).toEqual([
        { seat: "pm", toModel: "deepseek/deepseek-reasoner" },
        { seat: "coder", toModel: "deepseek/deepseek-coder" },
      ]);
      const lanes = readDispatchLanes(fixture.state.store);
      expect(lanes.ok).toBe(true);
      if (!lanes.ok) return;
      const latest = lanes.records.at(-1);
      expect(latest?.seatSwitches?.map((entry) => `${entry.seat}:${entry.toModel}`)).toEqual([
        "pm:deepseek/deepseek-reasoner",
        "coder:deepseek/deepseek-coder",
      ]);
    } finally {
      fixture.dispose();
    }
  }, 30_000);

  test("an unaffected running seat stays bound while a later spawn sees the affected seat substitute", async () => {
    const resetAt = "2026-11-12T06:59:30.000Z";
    const fixture = createSeatSwitchFixture({
      label: "tc42-unaffected",
      startMs: Date.parse("2026-11-12T05:59:30.000Z"),
      rules: {},
      nomination: "delivery",
      seats: [
        { seat: "pm", provider: "coding-plan", model: "coding-plan/claude-opus" },
        { seat: "coder", provider: "other", model: "other/other-model" },
      ],
      conditionsFor: (input) =>
        input.provider === "other" && input.nowMs < Date.parse(resetAt)
          ? { kind: "quota-exhausted", resetAt }
          : undefined,
      seatSubstitute: (request) =>
        request.provider === "other"
          ? {
              seat: request.seat,
              toProvider: "deepseek",
              toModel: "deepseek/deepseek-coder",
              toProfile: "backup",
              cause: request.cause,
            }
          : undefined,
      completeOnSeatSwitch: true,
    });
    try {
      const result = await runDispatch(fixture.ports);
      expect(result.ok).toBe(true);
      expect(fixture.stopCalls).toEqual([]);
      expect(fixture.resumes).toEqual([]);
      expect(fixture.spawns).toHaveLength(1);
      expect(fixture.spawns[0]?.binding).toBe("coding-plan/claude-opus");
      expect(fixture.decisionsSeen).toEqual([
        { seat: "coder", toModel: "deepseek/deepseek-coder" },
      ]);
      const lanes = readDispatchLanes(fixture.state.store);
      expect(lanes.ok).toBe(true);
      if (!lanes.ok) return;
      expect(lanes.records.at(-1)?.seatSwitches).toHaveLength(1);
      expect(lanes.records.at(-1)?.seatSwitches?.[0]).toMatchObject({
        seat: "coder",
        fromProvider: "other",
        toProvider: "deepseek",
        toModel: "deepseek/deepseek-coder",
      });
    } finally {
      fixture.dispose();
    }
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* GH-421 TC-49 — carried open switch binds invocation start (RFIND-37)      */
/* ------------------------------------------------------------------------- */

describe("GH-421 TC-49 carried open seatSwitches seed the invocation-start binding", () => {
  test("a seeded open pm switch binds the first spawn to the substitute and never calls the exhausted bound provider", async () => {
    const startMs = Date.parse("2026-11-12T05:59:30.000Z");
    const resetAt = "2026-11-12T06:59:30.000Z";
    const fixture = createSeatSwitchFixture({
      label: "tc49-carried-open",
      startMs,
      rules: {},
      nomination: "delivery",
      conditionsFor: (input) =>
        input.provider === "coding-plan" && input.nowMs < Date.parse(resetAt)
          ? { kind: "quota-exhausted", resetAt }
          : undefined,
      availabilityFor: (_profile, provider) => (provider === "coding-plan" ? false : undefined),
    });
    try {
      const seeded = appendDispatchLane(fixture.state.store, fixture.state.fenceToken, {
        schema: "delivery.dispatch.lane.v1",
        ref: "GH-413",
        repository: "github.com/owner/repo",
        attemptId: "attempt-seed-gh-413",
        sessionId: "session-seed-gh-413",
        harnessKind: "opencode",
        owner: { processId: 4242, startedAt: new Date(startMs).toISOString() },
        iterationOrdinal: 1,
        restartsConsumed: 0,
        state: "active",
        providerProfile: "delivery",
        seatSwitches: [
          {
            switchId: "switch-seed-gh-413-pm",
            seat: "pm",
            fromProvider: "coding-plan",
            fromModel: "coding-plan/claude-opus",
            fromProfile: "delivery",
            toProvider: "deepseek",
            toModel: "deepseek/deepseek-reasoner",
            toProfile: "backup",
            cause: "quota-exhausted",
            switchedAt: new Date(startMs - 60_000).toISOString(),
          },
        ],
        recordedAt: new Date(startMs - 60_000).toISOString(),
      });
      expect(seeded.ok).toBe(true);
      // Resolve the collection on the first liveness poll so the watch makes
      // at least one observation (the carried switch leaves nothing to switch
      // or park) and the lane ends cleanly.
      let finishControl: (() => void) | undefined;
      const harness = fixture.ports.harness;
      const resolvedPorts: DispatchPorts = {
        ...fixture.ports,
        harness: {
          ...harness,
          collect: () =>
            new Promise((resolve) => {
              finishControl = () => resolve({ ok: true, value: COMPLETED_EVIDENCE });
            }),
          liveness: async (input) => {
            const report = await harness.liveness(input);
            finishControl?.();
            return report;
          },
        },
      };
      const result = await runDispatch(resolvedPorts);
      expect(result.ok).toBe(true);
      expect(fixture.spawns).toHaveLength(1);
      expect(fixture.spawns[0]?.binding).toBe("deepseek/deepseek-reasoner");
      expect(
        fixture.spawns.filter((spawn) => spawn.binding?.startsWith("coding-plan/") === true),
      ).toEqual([]);
      expect(
        fixture.resumes.filter((resume) => resume.binding?.startsWith("coding-plan/") === true),
      ).toEqual([]);
      for (const resume of fixture.resumes) {
        expect(resume.binding).toBe("deepseek/deepseek-reasoner");
      }
      // The watch leaves the carried open entry un-rewitched: no duplicate
      // switch decision, no substitute request, and no stop.
      expect(fixture.substituteRequests).toEqual([]);
      expect(fixture.switchesSeen).toEqual([]);
      expect(fixture.stopCalls).toEqual([]);
      const lanes = readDispatchLanes(fixture.state.store);
      expect(lanes.ok).toBe(true);
      if (!lanes.ok) return;
      const latest = lanes.records.at(-1);
      expect(latest?.seatSwitches).toHaveLength(1);
      expect(latest?.seatSwitches?.[0]?.switchId).toBe("switch-seed-gh-413-pm");
      expect(latest?.seatSwitches?.[0]?.endedAt).toBeUndefined();
      // RFIND-42: pin the effective attempt binding where it differs from the
      // composition's frozen harness binding, so freezing attempt.binding to
      // ports.harnessBinding fails this test.
      expect(fixture.ports.harnessBinding?.resolvedModel).toBe("coding-plan/claude-opus");
      const attempts = readDispatchAttempts(fixture.state.store);
      expect(attempts.ok).toBe(true);
      if (!attempts.ok) return;
      expect(attempts.records.at(-1)?.binding?.resolvedModel).toBe("deepseek/deepseek-reasoner");
    } finally {
      fixture.dispose();
    }
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* GH-421 TC-50 — a clear carried switch returns to the bound binding        */
/* ------------------------------------------------------------------------- */

describe("GH-421 TC-50 a clear carried open switch returns to the bound binding", () => {
  const seedOpenSwitch = (
    fixture: ReturnType<typeof createSeatSwitchFixture>,
    startMs: number,
    includeFromModel: boolean,
  ): void => {
    const seeded = appendDispatchLane(fixture.state.store, fixture.state.fenceToken, {
      schema: "delivery.dispatch.lane.v1",
      ref: "GH-413",
      repository: "github.com/owner/repo",
      attemptId: "attempt-seed-gh-413",
      sessionId: "session-seed-gh-413",
      harnessKind: "opencode",
      owner: { processId: 4242, startedAt: new Date(startMs).toISOString() },
      iterationOrdinal: 1,
      restartsConsumed: 0,
      state: "active",
      providerProfile: "delivery",
      seatSwitches: [
        {
          switchId: "switch-seed-gh-413-pm",
          seat: "pm",
          fromProvider: "coding-plan",
          ...(includeFromModel ? { fromModel: "coding-plan/claude-opus" } : {}),
          fromProfile: "delivery",
          toProvider: "deepseek",
          toModel: "deepseek/deepseek-reasoner",
          toProfile: "backup",
          cause: "quota-exhausted",
          switchedAt: new Date(startMs - 60_000).toISOString(),
        },
      ],
      recordedAt: new Date(startMs - 60_000).toISOString(),
    });
    expect(seeded.ok).toBe(true);
  };
  const resolveAfterFirstLiveness = (
    fixture: ReturnType<typeof createSeatSwitchFixture>,
  ): DispatchPorts => {
    let finishControl: (() => void) | undefined;
    const harness = fixture.ports.harness;
    return {
      ...fixture.ports,
      harness: {
        ...harness,
        collect: () =>
          new Promise((resolve) => {
            finishControl = () => resolve({ ok: true, value: COMPLETED_EVIDENCE });
          }),
        liveness: async (input) => {
          const report = await harness.liveness(input);
          finishControl?.();
          return report;
        },
      },
    };
  };

  test("a seeded open pm switch with a clear bound provider resets the spawn, attempt and closed entry to the bound binding", async () => {
    const startMs = Date.parse("2026-11-12T05:59:30.000Z");
    const fixture = createSeatSwitchFixture({
      label: "tc50-clear-return",
      startMs,
      rules: {},
      nomination: "delivery",
      availabilityFor: (_profile, provider) => (provider === "coding-plan" ? true : undefined),
    });
    try {
      seedOpenSwitch(fixture, startMs, true);
      const result = await runDispatch(resolveAfterFirstLiveness(fixture));
      expect(result.ok).toBe(true);
      expect(fixture.spawns).toHaveLength(1);
      expect(fixture.spawns[0]?.binding).toBe("coding-plan/claude-opus");
      expect(
        fixture.resumes.filter((resume) => resume.binding !== "coding-plan/claude-opus"),
      ).toEqual([]);
      // The carried entry closes at the boundary with no new switch decision or
      // substitute request.
      expect(fixture.returnsSeen).toContain("GH-413");
      expect(fixture.switchesSeen).toEqual([]);
      expect(fixture.substituteRequests).toEqual([]);
      expect(fixture.stopCalls).toEqual([]);
      const lanes = readDispatchLanes(fixture.state.store);
      expect(lanes.ok).toBe(true);
      if (!lanes.ok) return;
      const latest = lanes.records.at(-1);
      expect(latest?.seatSwitches).toHaveLength(1);
      expect(latest?.seatSwitches?.[0]?.switchId).toBe("switch-seed-gh-413-pm");
      expect(latest?.seatSwitches?.[0]?.endedAt).toBeDefined();
      expect(latest?.seatSwitches?.[0]?.endedAt).toBe(new Date(startMs).toISOString());
      const attempts = readDispatchAttempts(fixture.state.store);
      expect(attempts.ok).toBe(true);
      if (!attempts.ok) return;
      expect(attempts.records.at(-1)?.binding?.resolvedModel).toBe("coding-plan/claude-opus");
    } finally {
      fixture.dispose();
    }
  }, 30_000);

  test("a fromModel-absent carried switch closes to the true bound binding", async () => {
    const startMs = Date.parse("2026-11-12T05:59:30.000Z");
    const fixture = createSeatSwitchFixture({
      label: "tc50-absent-from-model",
      startMs,
      rules: {},
      nomination: "delivery",
      availabilityFor: (_profile, provider) => (provider === "coding-plan" ? true : undefined),
    });
    try {
      seedOpenSwitch(fixture, startMs, false);
      const result = await runDispatch(resolveAfterFirstLiveness(fixture));
      expect(result.ok).toBe(true);
      expect(fixture.spawns).toHaveLength(1);
      expect(fixture.spawns[0]?.binding).toBe("coding-plan/claude-opus");
      const lanes = readDispatchLanes(fixture.state.store);
      expect(lanes.ok).toBe(true);
      if (!lanes.ok) return;
      expect(lanes.records.at(-1)?.seatSwitches?.[0]?.endedAt).toBeDefined();
      const attempts = readDispatchAttempts(fixture.state.store);
      expect(attempts.ok).toBe(true);
      if (!attempts.ok) return;
      expect(attempts.records.at(-1)?.binding?.resolvedModel).toBe("coding-plan/claude-opus");
    } finally {
      fixture.dispose();
    }
  }, 30_000);
});
