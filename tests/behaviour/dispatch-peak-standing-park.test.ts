/**
 * TC-PEAK-038 — a standing peak-window park is recovered or refused before a
 * new episode; occupancy prevents a double park (GH-413 F-3, F-5, AC-F3-4,
 * NFR-2, DM-1, RSK-14, DEC-22, DEC-23).
 */
import { describe, expect, test } from "bun:test";
import { observeDispatchPeak } from "../../packages/core/src/app/dispatch-peak-pause";
import {
  declareQueueEntry,
  queueParkRecordKey,
  recoverQueueParks,
} from "../../packages/core/src/app/index";
import type { QueueParkRecord, StateRecord } from "../../packages/core/src/contracts/index";
import {
  decidePeakWatch,
  type PeakConditionLookup,
  runPeakWatch,
} from "../../packages/core/src/domain/daemon-peak-pause";
import { createEventProjector } from "../../packages/core/src/domain/event-projection";
import { createPeakScenario } from "../fixtures/dispatch/golden/harness";
import {
  atUtcHour,
  RULES_BY_PROFILE,
  SINGLE_WINDOW_RULES,
} from "../fixtures/provider/profile/gh413-rules";
import { makeAuditStore, removeRoot } from "../fixtures/state/harness";
import {
  createProductionQueueHarness,
  makeCheckout,
  makeHarnessHome,
  PROVIDER_PROFILES_CONFIG_FILE,
  removeHome,
} from "../fixtures/queue/production/harness";

const projectParks = (parks: readonly QueueParkRecord[]) => {
  const projector = createEventProjector();
  projector.project([]);
  return projector.project(
    parks.map((park, index) => ({
      schemaVersion: "delivery.state.record.v1",
      kind: "queue.park",
      key: `queue.parks:${park.ref}:${String(index)}`,
      sequence: index + 1,
      checksum: "",
      payload: park as never,
    })) as readonly StateRecord[],
  );
};

const standingPark = (until: string): QueueParkRecord => ({
  schema: "delivery.queue.park.v1",
  ref: "GH-413",
  cause: "peak-window",
  conditionType: "provider-window",
  condition: { type: "provider-window", expiresAt: until },
  recheckMs: 60_000,
  evaluatedAt: "2026-11-12T05:00:00.000Z",
  recoveryState: "parked",
  providerProfile: "delivery",
  until,
  graceDeadline: "2026-11-12T05:00:20.000Z",
  windowEnd: until,
  stoppedAt: "2026-11-12T05:00:20.000Z",
  preservation: "preserved",
  episodeId: "episode-old",
  recordedAt: "2026-11-12T05:00:20.000Z",
});

describe("GH-421 TC-06 no eligible profile parks with the condition-specific cause; an eligible supplier switches", () => {
  const seats = [
    {
      seat: "pm",
      provider: "coding-plan",
      model: "coding-plan/claude-opus",
      profile: "delivery",
    },
  ];
  const lane = {
    ref: "GH-413",
    sessionId: "session-1",
    providerProfile: "delivery",
    seats,
  };
  const closedRules = () => SINGLE_WINDOW_RULES;
  const openRules = () => SINGLE_WINDOW_RULES;

  test("quota exhaustion, balance below floor, and open peak window park with their own cause and mapping", () => {
    const RESET = "2026-11-12T13:00:00.000Z";
    const quota: PeakConditionLookup = ({ profile }) =>
      profile === "delivery" ? { kind: "quota-exhausted", resetAt: RESET } : undefined;
    const balance: PeakConditionLookup = ({ profile }) =>
      profile === "delivery" ? { kind: "balance-below-floor" } : undefined;
    const quotaPark = decidePeakWatch({
      lanes: [lane],
      rulesFor: closedRules,
      nowMs: atUtcHour(11, 30),
      parkedRefs: [],
      newEpisodeId: () => "episode-quota",
      conditionsFor: quota,
      seatSubstitute: () => undefined,
    });
    expect(quotaPark.switches).toEqual([]);
    expect(quotaPark.stops).toHaveLength(1);
    expect(quotaPark.stops[0]).toMatchObject({
      cause: "quota-exhausted",
      conditionType: "provider-window",
      until: RESET,
      windowEnd: RESET,
    });

    const balancePark = decidePeakWatch({
      lanes: [lane],
      rulesFor: closedRules,
      nowMs: atUtcHour(11, 30),
      parkedRefs: [],
      newEpisodeId: () => "episode-balance",
      conditionsFor: balance,
      seatSubstitute: () => undefined,
    });
    expect(balancePark.switches).toEqual([]);
    expect(balancePark.stops).toHaveLength(1);
    expect(balancePark.stops[0]).toMatchObject({
      cause: "balance-below-floor",
      conditionType: "provider-quota",
      windowEnd: "",
      topUp: "below-floor:top-up",
    });
    expect(balancePark.stops[0]?.until).toBeUndefined();

    const peakPark = decidePeakWatch({
      lanes: [lane],
      rulesFor: openRules,
      nowMs: atUtcHour(6, 30),
      parkedRefs: [],
      newEpisodeId: () => "episode-peak",
      seatSubstitute: () => undefined,
    });
    expect(peakPark.switches).toEqual([]);
    expect(peakPark.stops).toHaveLength(1);
    expect(peakPark.stops[0]).toMatchObject({
      cause: "peak-window",
      conditionType: "provider-window",
      until: "2026-11-12T10:00:00.000Z",
      windowEnd: "2026-11-12T10:00:00.000Z",
    });
  }, 30_000);

  test("a later eligible supplier switches the affected seat with no park for every condition", () => {
    const RESET = "2026-11-12T13:00:00.000Z";
    const quota: PeakConditionLookup = ({ profile }) =>
      profile === "delivery" ? { kind: "quota-exhausted", resetAt: RESET } : undefined;
    const substituteFor =
      (cause: "peak-window" | "quota-exhausted" | "balance-below-floor") => () => ({
        seat: "pm",
        toProvider: "deepseek",
        toModel: "deepseek/deepseek-reasoner",
        toProfile: "backup",
        cause,
      });
    const quotaSwitch = decidePeakWatch({
      lanes: [lane],
      rulesFor: closedRules,
      nowMs: atUtcHour(11, 30),
      parkedRefs: [],
      newEpisodeId: () => "episode-quota-switch",
      conditionsFor: quota,
      seatSubstitute: substituteFor("quota-exhausted"),
      newSwitchId: ({ ref, seat }) => `switch-${ref}-${seat}`,
    });
    expect(quotaSwitch.stops).toEqual([]);
    expect(quotaSwitch.switches).toHaveLength(1);
    expect(quotaSwitch.switches[0]).toMatchObject({
      seat: "pm",
      toProvider: "deepseek",
      toProfile: "backup",
      cause: "quota-exhausted",
    });

    const peakSwitch = decidePeakWatch({
      lanes: [lane],
      rulesFor: openRules,
      nowMs: atUtcHour(6, 30),
      parkedRefs: [],
      newEpisodeId: () => "episode-peak-switch",
      seatSubstitute: substituteFor("peak-window"),
    });
    expect(peakSwitch.stops).toEqual([]);
    expect(peakSwitch.switches).toHaveLength(1);
    expect(peakSwitch.switches[0]).toMatchObject({ cause: "peak-window" });
  }, 30_000);

  test("runPeakWatch appends the condition-specific park and projection frames; standing occupancy suppresses a duplicate", async () => {
    const RESET = "2026-11-12T13:00:00.000Z";
    const quota: PeakConditionLookup = ({ profile }) =>
      profile === "delivery" ? { kind: "quota-exhausted", resetAt: RESET } : undefined;
    const stops: string[] = [];
    const quotaParks: QueueParkRecord[] = [];
    await runPeakWatch({
      lanes: [lane],
      rulesFor: closedRules,
      nowMs: atUtcHour(11, 30),
      parkedRefs: [],
      newEpisodeId: () => "episode-quota-run",
      conditionsFor: quota,
      stop: async ({ ref }) => {
        stops.push(ref);
        return "preserved";
      },
      appendPark: (record) => {
        quotaParks.push(record);
        return true;
      },
      nowIso: () => "2026-11-12T11:30:20.000Z",
    });
    expect(stops).toEqual(["GH-413"]);
    expect(quotaParks).toHaveLength(1);
    expect(quotaParks[0]?.cause).toBe("quota-exhausted");
    expect(quotaParks[0]?.until).toBe(RESET);
    expect(projectParks(quotaParks).map((frame) => `${frame.topic}/${frame.kind}`)).toEqual([
      "dispatch.attempt/stop",
      "dispatch.attempt/parked",
      "queue.graph/park-edge",
    ]);

    const balance: PeakConditionLookup = ({ profile }) =>
      profile === "delivery" ? { kind: "balance-below-floor" } : undefined;
    const balanceParks: QueueParkRecord[] = [];
    await runPeakWatch({
      lanes: [lane],
      rulesFor: closedRules,
      nowMs: atUtcHour(11, 30),
      parkedRefs: [],
      newEpisodeId: () => "episode-balance-run",
      conditionsFor: balance,
      stop: async () => "preserved",
      appendPark: (record) => {
        balanceParks.push(record);
        return true;
      },
      nowIso: () => "2026-11-12T11:30:20.000Z",
    });
    expect(balanceParks).toHaveLength(1);
    expect(balanceParks[0]?.conditionType).toBe("provider-quota");
    expect(projectParks(balanceParks).map((frame) => `${frame.topic}/${frame.kind}`)).toEqual([
      "queue.graph/park-edge",
    ]);

    // Occupancy: an active park of any of the three causes suppresses a
    // duplicate stop and appends nothing.
    for (const park of [quotaParks[0], balanceParks[0]]) {
      if (park === undefined) continue;
      let stopCount = 0;
      const observed = await observeDispatchPeak({
        ref: "GH-413",
        sessionId: "session-1",
        providerProfile: "delivery",
        rulesFor: closedRules,
        conditionsFor: park.cause === "quota-exhausted" ? quota : balance,
        nowMs: atUtcHour(11, 40),
        nowIso: () => "2026-11-12T11:40:00.000Z",
        killGraceMs: 20_000,
        parks: () => [park],
        newEpisodeId: () => "episode-duplicate",
        stop: async () => {
          stopCount += 1;
          return "preserved";
        },
        appendPark: () => true,
      });
      expect(observed.outcome).toBe("already-parked");
      expect(stopCount).toBe(0);
    }
  }, 30_000);
});

describe("TC-PEAK-038 an un-expired standing park refuses the resume before any session", () => {
  test("the run is refused dispatch.resume-parked at exit 2 and writes nothing", async () => {
    const { peak, scenario } = createPeakScenario({
      label: "gh413-standing-unexpired",
      startMs: atUtcHour(6, 30),
      rules: { ...RULES_BY_PROFILE },
      nomination: "delivery",
    });
    peak.parks.push(standingPark("2026-11-12T10:00:00.000Z"));
    try {
      const run = await scenario.invoke(["dispatch", "GH-413", "--json"]);
      expect(run.exit).toBe(2);
      expect(run.envelope?.error?.code ?? run.envelope?.data?.error?.code).toBe(
        "dispatch.resume-parked",
      );
      expect(scenario.calls.claims).toHaveLength(0);
      expect(scenario.scripted.calls.filter((call) => call === "spawn")).toHaveLength(0);
      expect(peak.stopCalls).toHaveLength(0);
    } finally {
      scenario.dispose();
    }
  }, 30_000);
});

describe("TC-PEAK-038 occupancy suppresses a second stop", () => {
  test("an expired standing park kept by the pass suppresses the new stop and appends nothing", async () => {
    const { peak, scenario } = createPeakScenario({
      label: "gh413-standing-occupancy",
      startMs: atUtcHour(6, 30),
      rules: { ...RULES_BY_PROFILE },
      nomination: "delivery",
    });
    peak.parks.push(standingPark("2026-11-12T05:30:00.000Z"));
    try {
      const run = await scenario.invoke(["dispatch", "GH-413", "--json"]);
      expect(run.exit).toBe(0);
      expect(peak.stopCalls).toHaveLength(0);
      expect(peak.parks).toHaveLength(1);
      expect(peak.recoveryCalls()).toBeGreaterThanOrEqual(1);
    } finally {
      scenario.dispose();
    }
  }, 30_000);
});

describe("TC-PEAK-038 an expired standing park is recovered before the next episode", () => {
  test("the pass runs first and the open window then parks exactly once", async () => {
    let fixture: { readonly parks: QueueParkRecord[] } | undefined;
    const { peak, scenario } = createPeakScenario({
      label: "gh413-standing-recovered",
      startMs: atUtcHour(6, 30),
      rules: { ...RULES_BY_PROFILE },
      nomination: "delivery",
      recoverParks: () => {
        if (fixture !== undefined) fixture.parks.length = 0;
        return { ok: true };
      },
    });
    fixture = peak;
    peak.parks.push(standingPark("2026-11-12T05:30:00.000Z"));
    try {
      const run = await scenario.invoke(["dispatch", "GH-413", "--json"]);
      expect(run.exit).toBe(0);
      expect(peak.recoveryCalls()).toBe(1);
      expect(peak.stopCalls).toHaveLength(1);
      const parked = peak.parks.filter((park) => park.recoveryState === "parked");
      expect(parked).toHaveLength(1);
      expect(parked[0]?.episodeId).not.toBe("episode-old");
    } finally {
      scenario.dispose();
    }
  }, 30_000);
});

describe("TC-PEAK-038 an unrecoverable standing park refuses the run", () => {
  test("the classified refusal starts no episode and writes no park", async () => {
    const { peak, scenario } = createPeakScenario({
      label: "gh413-standing-unrecoverable",
      startMs: atUtcHour(6, 30),
      rules: { ...RULES_BY_PROFILE },
      nomination: "delivery",
      recoverParks: () => ({
        ok: false,
        kind: "queue",
        code: "queue.park-condition-stuck",
        stuck: ["GH-413", "GH-999"],
      }),
    });
    peak.parks.push(standingPark("2026-11-12T05:30:00.000Z"));
    try {
      const run = await scenario.invoke(["dispatch", "GH-413", "--json"]);
      expect(run.exit).toBe(2);
      expect(run.envelope?.error?.code ?? run.envelope?.data?.error?.code).toBe(
        "queue.park-condition-stuck",
      );
      expect(peak.stopCalls).toHaveLength(0);
      expect(peak.parks).toHaveLength(1);
    } finally {
      scenario.dispose();
    }
  }, 30_000);
});

describe("TC-PEAK-038 the real mutating pass reports a stuck marker", () => {
  test("a clear-observed marker is surfaceable as queue.park-condition-stuck", () => {
    const fixture = makeAuditStore("gh413-stuck-marker");
    try {
      const declared = declareQueueEntry(fixture.store, {
        ref: "GH-413",
        repository: "github.com/owner/repo",
        repositoryRoot: "/work/repo",
        priority: 1,
        recordedAt: "2026-11-12T06:00:00.000Z",
        fenceToken: "gh413-stuck-seed",
      });
      expect(declared.ok).toBe(true);
      const acquired = fixture.store.acquireFence("gh413-stuck-park");
      if (!acquired.ok) throw new Error("fence refused");
      const appended = fixture.store.append(acquired.value.handle, {
        kind: "queue.park",
        recordKey: queueParkRecordKey("GH-413"),
        payload: {
          schema: "delivery.queue.park.v1",
          ref: "GH-413",
          repository: "github.com/owner/repo",
          cause: "peak-window",
          conditionType: "provider-window",
          condition: { type: "provider-window", expiresAt: "2026-11-12T07:00:00.000Z" },
          recheckMs: 60_000,
          evaluatedAt: "2026-11-12T06:00:00.000Z",
          recoveryState: "clear-observed",
          clearObservedAt: "2026-11-12T06:00:00.000Z",
          recordedAt: "2026-11-12T06:00:00.000Z",
        } as never,
      });
      fixture.store.releaseFence(acquired.value.handle);
      expect(appended.ok).toBe(true);
      const pass = recoverQueueParks(fixture.store, {
        nowIso: "2026-11-12T06:31:00.000Z",
        nowMs: Date.parse("2026-11-12T06:31:00.000Z"),
        context: { providerAvailable: true, leaseHeldRepositories: ["github.com/owner/repo"] },
        fenceToken: "gh413-stuck-pass",
      });
      expect(pass.ok).toBe(true);
      if (!pass.ok) return;
      expect(pass.value.stuck).toContain("GH-413");
    } finally {
      removeRoot(fixture.root);
    }
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* GH-421 TC-46 — production standing quota park refuses dispatch admission    */
/* ------------------------------------------------------------------------- */

describe("GH-421 TC-46 production unexpiredStandingPark covers every cause at dispatch admission", () => {
  test("an unexpired standing quota-exhausted park refuses dispatch.resume-parked before any session", async () => {
    const root = makeHarnessHome("gh421-tc46-production-standing");
    const checkout = makeCheckout(root, "checkout", "https://github.com/owner/repo.git");
    const nowMs = Date.parse("2026-11-12T06:00:00.000Z");
    const until = new Date(nowMs + 3_600_000).toISOString();
    let cadenceWaits = 0;
    const harness = createProductionQueueHarness({
      label: "gh421-tc46-production-standing",
      workingDirectory: checkout.directory,
      originUrl: "https://github.com/owner/repo.git",
      clock: { nowMs: () => nowMs, nowIso: () => new Date(nowMs).toISOString() },
      runCadenceWait: () => {
        cadenceWaits += 1;
        if (cadenceWaits > 50) {
          throw new Error("GH-421 bounded cadence wait exceeded: the parked dispatch was admitted");
        }
        return { promise: Promise.resolve(), cancel: () => {} };
      },
    });
    try {
      expect((await harness.run(["queue", "add", "GH-831", "--json"])).exitCode).toBe(0);
      const acquired = harness.store.acquireFence("seed-tc46-quota-park");
      expect(acquired.ok).toBe(true);
      if (!acquired.ok) return;
      const appended = harness.store.append(acquired.value.handle, {
        kind: "queue.park",
        recordKey: queueParkRecordKey("GH-831"),
        payload: {
          schema: "delivery.queue.park.v1",
          ref: "GH-831",
          cause: "quota-exhausted",
          conditionType: "provider-window",
          condition: { type: "provider-window", expiresAt: until },
          recheckMs: 60_000,
          evaluatedAt: new Date(nowMs).toISOString(),
          recoveryState: "parked",
          until,
          windowEnd: until,
          recordedAt: new Date(nowMs).toISOString(),
        } as never,
      });
      harness.store.releaseFence(acquired.value.handle);
      expect(appended.ok).toBe(true);
      const run = await harness.run(["dispatch", "GH-831", "--json"]);
      expect(run.exitCode).toBe(2);
      const error = (run.envelope?.error ??
        (run.envelope?.data as { error?: unknown } | undefined)?.error) as
        | { code?: string }
        | undefined;
      expect(error?.code).toBe("dispatch.resume-parked");
      expect(harness.spawns).toHaveLength(0);
    } finally {
      harness.dispose();
      removeHome(root);
    }
  }, 60_000);
});
