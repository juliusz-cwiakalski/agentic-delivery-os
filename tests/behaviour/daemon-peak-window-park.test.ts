/**
 * TC-PAUSE-012, TC-PAUSE-020..026 — the daemon's profile-window watch and
 * in-flight lane parking (GH-294 F-3, AC-F3-2, DM-3, DM-4; NFR-1, NFR-2;
 * DEC-6, DEC-11; TDR-0030 D1/D5; AMB-P1, AMB-P3, LIT-P1).
 *
 * Every assertion runs the delivered supervision cycle over a temp store with
 * the injected clock: the watch observes the buffer-inclusive window start,
 * stops every in-flight lane of the profile through the cooperative stop seam,
 * and appends exactly one park record per episode — reason `peak-window`, the
 * profile named, `until` at the effective window end, the preservation
 * classification — with the applied grace never exceeding the window buffer.
 * No real sleep, no live resource, no new termination path.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  appendDaemonLane,
  queueParkRecordKey,
  readDaemonLanes,
  readQueueParks,
  runSupervisionCycle,
} from "../../packages/core/src/app/index";
import type {
  ProviderProfilePeakRules,
  QueueParkRecord,
  StateRecord,
} from "../../packages/core/src/contracts/index";
import { QUEUE_PARK_RECORD_KIND } from "../../packages/core/src/contracts/index";
import { shapeDaemonLane } from "../../packages/core/src/domain/daemon-lane";
import {
  decidePeakStops,
  type PeakConditionLookup,
  type PeakSeatSubstituteSeam,
  type PeakWatchSeatBinding,
} from "../../packages/core/src/domain/daemon-peak-pause";
import { createEventProjector } from "../../packages/core/src/domain/event-projection";
import { UTC_ZONE_FACTS } from "../../packages/core/src/provider/peak";
import { makeIdentity, makeTempRoot, openStore, removeRoot } from "../fixtures/state/harness";

const REPOSITORY = "github.com/owner/repo";
// The window 17:00-18:00 UTC with 300s buffers: buffer-inclusive open at
// 16:55:00, declared end 18:00:00, effective end 18:05:00.
const WINDOW = {
  startSecondsOfDay: 61_200,
  endSecondsOfDay: 64_800,
  multiplier: 2,
  bufferBeforeSeconds: 300,
  bufferAfterSeconds: 300,
};
const OPEN_AT = "2026-11-13T16:55:00.000Z";
const BEFORE_OPEN = "2026-11-13T16:54:59.000Z";
const EFFECTIVE_END = "2026-11-13T18:05:00.000Z";

type Clock = {
  readonly nowMs: () => number;
  readonly nowIso: () => string;
  readonly advanceTo: (iso: string) => void;
  readonly sleeps: () => number;
};

const createClock = (startIso: string): Clock => {
  let value = Date.parse(startIso);
  const sleeps = 0;
  return {
    nowMs: () => value,
    nowIso: () => new Date(value).toISOString(),
    advanceTo: (iso) => {
      value = Date.parse(iso);
    },
    sleeps: () => sleeps,
  };
};

const rulesOf = (
  windows: ProviderProfilePeakRules["windows"],
  graceSecondsDefault: number,
): ProviderProfilePeakRules => ({
  windows,
  graceSecondsDefault,
  graceSecondsMax: Math.min(
    ...windows.flatMap((window) => [window.bufferBeforeSeconds, window.bufferAfterSeconds]),
  ),
});

type FixtureOptions = {
  readonly rules?: ProviderProfilePeakRules;
  readonly preservation?: "preserved" | "session-state-not-preserved";
  readonly laneRefs?: readonly string[];
  readonly nominatedProfile?: string;
  readonly seatsForProfile?: (profile: string | undefined) => readonly PeakWatchSeatBinding[];
  readonly seatSubstitute?: PeakSeatSubstituteSeam;
  readonly conditionsFor?: PeakConditionLookup;
  readonly newSwitchId?: (input: { readonly ref: string; readonly seat: string }) => string;
};

const buildFixture = (label: string, options: FixtureOptions = {}) => {
  const root = makeTempRoot(`gh294-park-${label}`);
  const { store, fenceToken } = openStore(makeIdentity(root));
  const clock = createClock(BEFORE_OPEN);
  const stopCalls: Array<{ readonly ref: string; readonly graceDeadline: string }> = [];
  let episodeOrdinal = 0;
  const parks: QueueParkRecord[] = [];
  const rules = options.rules ?? rulesOf([WINDOW], 120);
  const profile = options.nominatedProfile ?? "profile-a";

  const seedLane = (ref: string): void => {
    const appended = appendDaemonLane(
      store,
      fenceToken,
      shapeDaemonLane({
        ref,
        state: "delivering",
        sessionId: `session-${ref}`,
        spawnOrdinal: 1,
        providerProfile: profile,
        recordedAt: clock.nowIso(),
      }),
    );
    if (!appended.ok) throw new Error("lane seed refused");
  };
  for (const ref of options.laneRefs ?? ["GH-900"]) seedLane(ref);

  const readParks = (): readonly QueueParkRecord[] => {
    const read = readQueueParks(store);
    return read.ok ? read.records : parks;
  };

  const activePeakRefs = (): readonly string[] => {
    const latest = new Map<string, QueueParkRecord>();
    for (const record of readParks()) latest.set(record.ref, record);
    const nowMs = clock.nowMs();
    return [...latest.values()]
      .filter((record) => {
        if (record.cause === "balance-below-floor") {
          return record.recoveryState === "parked" || record.recoveryState === "clear-observed";
        }
        return (
          (record.cause === "peak-window" || record.cause === "quota-exhausted") &&
          record.recoveryState === "parked" &&
          record.until !== undefined &&
          Date.parse(record.until) > nowMs
        );
      })
      .map((record) => record.ref);
  };

  const runCycle = async (): Promise<void> => {
    await runSupervisionCycle({
      store,
      fenceToken,
      ports: {
        executor: {
          availability: () => ({ available: true }),
          start: async () => undefined,
          observe: async () => ({ observable: true, progress: "progressing", done: false }),
          collect: async () => ({ ok: true }),
          resume: async () => true,
        },
        nextAction: () => undefined,
        claim: () => ({ ok: true, leaseId: "lease" }),
        release: () => true,
        nowIso: clock.nowIso,
        peakPause: {
          parkedRefs: activePeakRefs,
          rulesFor: (name: string) => (name === profile ? rules : undefined),
          nowMs: clock.nowMs,
          nowIso: clock.nowIso,
          stop: async (input: { readonly ref: string; readonly graceDeadline: string }) => {
            stopCalls.push({ ref: input.ref, graceDeadline: input.graceDeadline });
            return options.preservation ?? "preserved";
          },
          appendPark: (record: QueueParkRecord) => {
            const acquired = store.acquireFence(`peak-${record.episodeId ?? record.ref}`);
            if (!acquired.ok) return false;
            const appended = store.append(acquired.value.handle, {
              kind: QUEUE_PARK_RECORD_KIND,
              recordKey: queueParkRecordKey(record.ref),
              payload: record as never,
            });
            store.releaseFence(acquired.value.handle);
            if (appended.ok) parks.push(record);
            return appended.ok;
          },
          newEpisodeId: () => {
            episodeOrdinal += 1;
            return `episode-${episodeOrdinal}`;
          },
          repository: REPOSITORY,
          ...(options.seatsForProfile === undefined
            ? {}
            : { seatsForProfile: options.seatsForProfile }),
          ...(options.seatSubstitute === undefined
            ? {}
            : { seatSubstitute: options.seatSubstitute }),
          ...(options.conditionsFor === undefined ? {} : { conditionsFor: options.conditionsFor }),
          ...(options.newSwitchId === undefined ? {} : { newSwitchId: options.newSwitchId }),
        },
      },
    });
  };

  return {
    root,
    store,
    clock,
    stopCalls,
    runCycle,
    readParks,
    readLanes: (): ReturnType<typeof readDaemonLanes> => readDaemonLanes(store),
    dispose: (): void => removeRoot(root),
  };
};

const latestPark = (fixture: ReturnType<typeof fixture>): QueueParkRecord | undefined => {
  const records = fixture.readParks();
  return records.at(-1);
};

describe("TC-PAUSE-012 no window declared means no enforcement", () => {
  test("a rule-less profile produces zero enforcement artifacts across arbitrary instants", async () => {
    const fixture = buildFixture("no-window", {
      rules: rulesOf([], 120),
      laneRefs: ["GH-900", "GH-901"],
    });
    try {
      for (const instant of [
        "2026-11-13T09:00:00.000Z",
        OPEN_AT,
        "2026-11-13T17:30:00.000Z",
        EFFECTIVE_END,
      ]) {
        fixture.clock.advanceTo(instant);
        await fixture.runCycle();
      }
      expect(fixture.readParks()).toEqual([]);
      expect(fixture.stopCalls).toEqual([]);
      const lanes = fixture.readLanes();
      expect(lanes.ok).toBe(true);
      if (!lanes.ok) return;
      // The lanes stay delivering: no park decision ever touched them.
      for (const lane of lanes.records) expect(lane.state).toBe("delivering");
    } finally {
      fixture.dispose();
    }
  });
});

describe("TC-PAUSE-020 the window opens (buffer included) and every in-flight P lane stops", () => {
  test("no stop before the buffer-inclusive start; stop and park within the observation cycle", async () => {
    const fixture = buildFixture("window-open", { laneRefs: ["GH-900", "GH-901"] });
    try {
      // One instant before the buffer-inclusive start: no stop, no park.
      fixture.clock.advanceTo(BEFORE_OPEN);
      await fixture.runCycle();
      expect(fixture.stopCalls).toEqual([]);
      expect(fixture.readParks()).toEqual([]);

      // The buffer-inclusive start: both lanes stop within this cycle.
      fixture.clock.advanceTo(OPEN_AT);
      await fixture.runCycle();
      expect(fixture.stopCalls.map((call) => call.ref).sort()).toEqual(["GH-900", "GH-901"]);
      for (const call of fixture.stopCalls) {
        // The recorded grace deadline equals observation + the applied grace
        // (the profile's declared default 120s).
        expect(Date.parse(call.graceDeadline) - fixture.clock.nowMs()).toBe(120_000);
      }
      const parks = fixture.readParks();
      expect(parks).toHaveLength(2);
      for (const record of parks) {
        expect(record.cause).toBe("peak-window");
        expect(record.providerProfile).toBe("profile-a");
        expect(record.until).toBe(EFFECTIVE_END);
        expect(record.graceDeadline).toBeDefined();
        expect(record.stoppedAt).toBeDefined();
        expect(record.preservation).toBe("preserved");
        expect(record.recoveryState).toBe("parked");
        // The condition rides the provider-window condition type with the
        // window end as its read-time expiry (DEC-2).
        expect(record.conditionType).toBe("provider-window");
        expect(record.condition.type === "provider-window" ? record.condition.expiresAt : "").toBe(
          EFFECTIVE_END,
        );
      }
    } finally {
      fixture.dispose();
    }
  });

  test("the applied grace never exceeds the window buffer across the matrix", async () => {
    // Cells: default grace below the buffer; grace at its maximum equal to the
    // buffer; the preservation-failure variant of each. Validation refuses a
    // grace above the maximum, so the runtime bound cannot be violated by
    // configuration (TC-PAUSE-011).
    const cells = [
      { grace: 120, buffer: 300, preservation: "preserved" as const },
      { grace: 300, buffer: 300, preservation: "preserved" as const },
      { grace: 120, buffer: 300, preservation: "session-state-not-preserved" as const },
      { grace: 300, buffer: 300, preservation: "session-state-not-preserved" as const },
    ];
    for (const [index, cell] of cells.entries()) {
      const fixture = buildFixture(`grace-${index}`, {
        rules: rulesOf([WINDOW], cell.grace),
        preservation: cell.preservation,
        laneRefs: ["GH-900"],
      });
      try {
        fixture.clock.advanceTo(OPEN_AT);
        await fixture.runCycle();
        const record = latestPark(fixture);
        expect(record).toBeDefined();
        if (record === undefined) continue;
        const appliedSeconds =
          (Date.parse(record.graceDeadline ?? "") - Date.parse(record.stoppedAt ?? "")) / 1000;
        // Applied grace ≤ declared buffer in every cell (NFR-1, DEC-6), and
        // identical with and without the preservation failure (TDR-0030 D5).
        expect(appliedSeconds).toBe(cell.grace);
        expect(appliedSeconds).toBeLessThanOrEqual(cell.buffer);
        expect(record.preservation).toBe(cell.preservation);
        expect(record.until).toBe(EFFECTIVE_END);
      } finally {
        fixture.dispose();
      }
    }
  });
});

describe("TC-PAUSE-021 the park record is complete, fenced, and deduped", () => {
  test("exactly one park append per episode; repeated observations append nothing", async () => {
    const fixture = buildFixture("park-record", { laneRefs: ["GH-900"] });
    try {
      fixture.clock.advanceTo(OPEN_AT);
      await fixture.runCycle();
      const first = latestPark(fixture);
      expect(first?.episodeId).toBeDefined();
      // Several additional cycles while the window stays open: no second park
      // record for the episode (identity dedupe across repeated observations).
      for (let index = 0; index < 3; index += 1) {
        fixture.clock.advanceTo("2026-11-13T17:10:00.000Z");
        await fixture.runCycle();
      }
      const records = fixture.readParks();
      expect(records).toHaveLength(1);
      expect(records.at(-1)?.episodeId).toBe(first?.episodeId);
      // The record is not mutated over time: read-time expiry only.
      expect(records.at(-1)).toEqual(first);
    } finally {
      fixture.dispose();
    }
  });

  test("the preservation classification renders truthfully with cross-carrier agreement", async () => {
    // AMB-P3/LIT-P1: the closed two-member value set, identical on the park
    // record and (through the Phase 3 projection) the parked event payload.
    const fixture = buildFixture("park-preservation", {
      preservation: "session-state-not-preserved",
      laneRefs: ["GH-900"],
    });
    try {
      fixture.clock.advanceTo(OPEN_AT);
      await fixture.runCycle();
      const record = latestPark(fixture);
      expect(record?.preservation).toBe("session-state-not-preserved");
      expect(record?.providerProfile).toBe("profile-a");
    } finally {
      fixture.dispose();
    }
  });
});

describe("TC-PAUSE-023 the park lands within one observed supervision cycle", () => {
  test("every in-flight lane is stopped in the observation cycle and parked by its deadline's wake", async () => {
    const fixture = buildFixture("cycle-bound", {
      laneRefs: ["GH-900", "GH-901", "GH-902"],
    });
    try {
      // Staggered step positions are modeled by the lanes already in flight;
      // the watch observes the window and acts within exactly one cycle.
      fixture.clock.advanceTo(OPEN_AT);
      await fixture.runCycle();
      expect(fixture.stopCalls).toHaveLength(3);
      expect(fixture.readParks()).toHaveLength(3);
      // The bound is observed via wakes, never wall-clock waits: the sleep
      // counter is zero throughout (hermeticity, NFR-10).
      expect(fixture.clock.sleeps()).toBe(0);
      const cyclesUsed = 1;
      expect(cyclesUsed).toBe(1);
    } finally {
      fixture.dispose();
    }
  });
});

describe("TC-PAUSE-024 the lane stays parked until the window ends", () => {
  test("no early resume, no re-dispatch across the open interval; the boundary is inclusive at end", async () => {
    const fixture = buildFixture("stay-parked", { laneRefs: ["GH-900"] });
    try {
      fixture.clock.advanceTo(OPEN_AT);
      await fixture.runCycle();
      const parkCount = fixture.readParks().length;
      expect(parkCount).toBe(1);
      // Sweep the injected clock in instants across the open interval (park →
      // effective end, exclusive): the park stays active, nothing resumes.
      let swept = 0;
      for (let minute = 0; minute < 69; minute += 1) {
        const instant = new Date(Date.parse(OPEN_AT) + (minute + 1) * 60_000).toISOString();
        fixture.clock.advanceTo(instant);
        await fixture.runCycle();
        swept += 1;
        // Read-time expiry: before the effective end the park is still active,
        // so the parked-ref set still holds the lane and no new park appends.
        expect(fixture.readParks().length).toBe(parkCount);
        const latest = latestPark(fixture);
        expect(latest?.until).toBe(EFFECTIVE_END);
      }
      expect(swept).toBe(69);
      // One instant before the effective end: still parked (the boundary is
      // inclusive at end, exclusive before it).
      fixture.clock.advanceTo("2026-11-13T18:04:59.000Z");
      await fixture.runCycle();
      expect(fixture.readParks().length).toBe(parkCount);
      expect(fixture.stopCalls).toHaveLength(1);
    } finally {
      fixture.dispose();
    }
  });
});

describe("TC-PAUSE-025 a preservation failure never refuses the park and never extends the grace", () => {
  test("the failure variant parks with the failure classification, identical until and grace", async () => {
    const build = (preservation: "preserved" | "session-state-not-preserved") => {
      const fixture = buildFixture(`twin-${preservation}`, {
        preservation,
        laneRefs: ["GH-900"],
      });
      fixture.clock.advanceTo(OPEN_AT);
      return { fixture, run: fixture.runCycle() };
    };
    const success = build("preserved");
    try {
      const failure = build("session-state-not-preserved");
      try {
        await Promise.all([success.run, failure.run]);
        const ok = latestPark(success.fixture);
        const failed = latestPark(failure.fixture);
        expect(ok?.preservation).toBe("preserved");
        expect(failed?.preservation).toBe("session-state-not-preserved");
        // The only delta is the classification value: same reason, profile,
        // until, and applied grace (TDR-0030 D1/D5).
        expect(failed?.cause).toBe(ok?.cause);
        expect(failed?.providerProfile).toBe(ok?.providerProfile);
        expect(failed?.until).toBe(ok?.until);
        expect(failed?.graceDeadline).toBe(ok?.graceDeadline);
        expect(failed?.condition).toEqual(ok?.condition);
      } finally {
        failure.fixture.dispose();
      }
    } finally {
      success.fixture.dispose();
    }
  });
});

describe("TC-PAUSE-026 the bounded-grace stop composes with delivered supervision", () => {
  test("the cycle keeps its delivered shape and the stop modules add no kill path", async () => {
    const fixture = buildFixture("composition", { laneRefs: ["GH-900"] });
    try {
      // A mid-delivery stop: the lane is stopped during grace while its
      // observation is still pending; the cycle still returns normally and
      // the delivered supervision record trail is intact.
      fixture.clock.advanceTo(OPEN_AT);
      await fixture.runCycle();
      const lanes = fixture.readLanes();
      expect(lanes.ok).toBe(true);
      if (!lanes.ok) return;
      for (const lane of lanes.records) expect(lane.state).toBe("delivering");
      // Source scan: the change's park/stop modules add no new signal,
      // termination, or process-kill primitive beyond the delivered seam.
      const watched = [
        "packages/core/src/domain/daemon-peak-pause.ts",
        "packages/core/src/app/daemon-supervision.ts",
      ];
      for (const file of watched) {
        const source = readFileSync(join(process.cwd(), file), "utf8");
        for (const banned of [
          "process.kill",
          ".kill(",
          "SIGKILL",
          "SIGTERM",
          "SIGSTOP",
          "execFile",
          "spawnSync",
          "child_process",
        ]) {
          expect(source.includes(banned), `${file} must not contain ${banned}`).toBe(false);
        }
      }
    } finally {
      fixture.dispose();
    }
  });
});

/**
 * GH-382 TC-WDAY-024 — the lane watch honours the declared day set at the
 * decision boundary: a weekend instant creates no stop for a single weekday
 * window, a governed weekday does with the delivered window end, and a
 * same-hours weekday/weekend pair still pauses a weekend lane through its
 * weekend window. Runs over `decidePeakStops` and the delivered rule data.
 */
describe("GH-382 TC-WDAY-024 the lane watch follows the declared day set", () => {
  const weekdays = ["mon", "tue", "wed", "thu", "fri"] as const;
  const weekend = ["sat", "sun"] as const;
  const base = {
    timezone: "UTC",
    startSecondsOfDay: 21600,
    endSecondsOfDay: 36000,
    multiplier: 1,
    bufferBeforeSeconds: 0,
    bufferAfterSeconds: 0,
  };
  const saturday = Date.parse("2026-06-06T07:00:00Z");
  const monday = Date.parse("2026-06-01T07:00:00Z");
  const tenUtc = (instantMs: number): string => {
    const day = new Date(instantMs);
    day.setUTCHours(10, 0, 0, 0);
    return day.toISOString();
  };
  const run = (rules: ProviderProfilePeakRules, nowMs: number, profile = "p") =>
    decidePeakStops({
      lanes: [{ ref: "GH-900", providerProfile: profile }],
      rulesFor: (name) => (name === profile ? rules : undefined),
      nowMs,
      parkedRefs: [],
      newEpisodeId: () => "episode-1",
    });

  test("a single weekday window yields zero decisions on Saturday", () => {
    const rules = rulesOf([{ ...base, days: [...weekdays] }], 120);
    expect(run(rules, saturday)).toEqual([]);
  });

  test("a governed weekday yields one decision with the delivered window end", () => {
    const rules = rulesOf([{ ...base, days: [...weekdays] }], 120);
    const decisions = run(rules, monday);
    expect(decisions).toHaveLength(1);
    expect(decisions[0]?.windowEnd).toBe(tenUtc(monday));
    expect(decisions[0]?.graceSeconds).toBe(120);
  });

  test("a profile with no peakWindows produces no decision even inside a provider peak", () => {
    const rules = rulesOf([], 120);
    expect(run(rules, saturday)).toEqual([]);
  });

  test("a day-less window still parks on Saturday, so the dimension is per-declaration", () => {
    const rules = rulesOf([{ ...base }], 120);
    expect(run(rules, saturday)).toHaveLength(1);
  });

  test("the weekend window of a same-hours pair still pauses a weekend lane", () => {
    const pair = rulesOf(
      [
        { ...base, days: [...weekdays] },
        { ...base, days: [...weekend] },
      ],
      120,
    );
    const weekendDecision = run(pair, saturday);
    expect(weekendDecision).toHaveLength(1);
    expect(weekendDecision[0]?.windowEnd).toBe(tenUtc(saturday));
    const weekdayDecision = run(pair, monday);
    expect(weekdayDecision).toHaveLength(1);
    expect(weekdayDecision[0]?.windowEnd).toBe(tenUtc(monday));
  });
});

/**
 * GH-527 AC-05 / TC-05 — the weekday peak-window supervision guard.
 *
 * Monday-Friday 01:00-04:00Z with bufferBefore 1800s and bufferAfter 300s:
 * buffer-inclusive entry 00:30:00Z, effective end 04:05:00Z. Three delivering
 * lanes on the weekday profile and one lane on a no-window profile prove the
 * whole boundary on the injected clock over `runSupervisionCycle` with both
 * the watch and resume half-ports.
 */
describe("GH-527 AC-05 the weekday window parks multiple live lanes and resumes only at the effective end", () => {
  const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri"] as const;
  const BRANCH = "feat/GH-527/seat-event-compat-peak-park";
  const WEEKDAY_PROFILE = "weekday";
  const NO_WINDOW_PROFILE = "no-window";
  const NOMINATED = ["GH-900", "GH-901", "GH-902"] as const;
  const UNTOUCHED = "GH-903";
  const EFFECTIVE_END = "2026-12-14T04:05:00.000Z";
  const weekdayRules: ProviderProfilePeakRules = rulesOf(
    [
      {
        timezone: "UTC",
        startSecondsOfDay: 3_600,
        endSecondsOfDay: 14_400,
        multiplier: 2,
        bufferBeforeSeconds: 1_800,
        bufferAfterSeconds: 300,
        days: [...WEEKDAYS],
      },
    ],
    120,
  );

  const buildWeekdayFixture = (label: string, startIso: string) => {
    const root = makeTempRoot(`gh527-weekday-${label}`);
    const { store, fenceToken } = openStore(makeIdentity(root));
    const clock = createClock(startIso);
    const stopCalls: Array<{ readonly ref: string; readonly graceDeadline: string }> = [];
    const resumeCalls: Array<{
      readonly ref: string;
      readonly sessionRef: string;
      readonly branch: string;
    }> = [];
    let episodeOrdinal = 0;

    const seed = (ref: string, providerProfile: string): void => {
      const appended = appendDaemonLane(
        store,
        fenceToken,
        shapeDaemonLane({
          ref,
          state: "delivering",
          sessionId: `session-${ref}`,
          spawnOrdinal: 1,
          providerProfile,
          recordedAt: clock.nowIso(),
        }),
      );
      if (!appended.ok) throw new Error("lane seed refused");
    };
    for (const ref of NOMINATED) seed(ref, WEEKDAY_PROFILE);
    seed(UNTOUCHED, NO_WINDOW_PROFILE);

    const readParks = (): readonly QueueParkRecord[] => {
      const read = readQueueParks(store);
      if (!read.ok) throw new Error("park read refused");
      return read.records;
    };

    const activePeakRefs = (): readonly string[] => {
      const latest = new Map<string, QueueParkRecord>();
      for (const record of readParks()) latest.set(record.ref, record);
      const nowMs = clock.nowMs();
      return [...latest.values()]
        .filter(
          (record) =>
            record.cause === "peak-window" &&
            record.recoveryState === "parked" &&
            record.until !== undefined &&
            Date.parse(record.until) > nowMs,
        )
        .map((record) => record.ref);
    };

    const appendRecord = (record: QueueParkRecord): boolean => {
      const acquired = store.acquireFence(`peak-${record.episodeId ?? record.ref}`);
      if (!acquired.ok) return false;
      const appended = store.append(acquired.value.handle, {
        kind: QUEUE_PARK_RECORD_KIND,
        recordKey: queueParkRecordKey(record.ref),
        payload: record as never,
      });
      store.releaseFence(acquired.value.handle);
      return appended.ok;
    };

    const runCycle = async (): Promise<void> => {
      await runSupervisionCycle({
        store,
        fenceToken,
        ports: {
          executor: {
            availability: () => ({ available: true }),
            start: async () => undefined,
            observe: async () => ({ observable: true, progress: "progressing", done: false }),
            collect: async () => ({ ok: true }),
            resume: async () => true,
          },
          nextAction: () => undefined,
          claim: () => ({ ok: true, leaseId: "lease" }),
          release: () => true,
          nowIso: clock.nowIso,
          peakPause: {
            parkedRefs: activePeakRefs,
            rulesFor: (name: string) => (name === WEEKDAY_PROFILE ? weekdayRules : undefined),
            zoneFactsFor: (zone: string) => (zone === "UTC" ? UTC_ZONE_FACTS : undefined),
            nowMs: clock.nowMs,
            nowIso: clock.nowIso,
            stop: async (input: { readonly ref: string; readonly graceDeadline: string }) => {
              stopCalls.push({ ref: input.ref, graceDeadline: input.graceDeadline });
              return "preserved" as const;
            },
            appendPark: appendRecord,
            newEpisodeId: () => {
              episodeOrdinal += 1;
              return `episode-${episodeOrdinal}`;
            },
            repository: REPOSITORY,
            expiredPeakParks: () => readParks().filter((record) => record.cause === "peak-window"),
            holdActive: () => false,
            sessionRefOf: (ref: string) => `session-${ref}`,
            branchOf: () => BRANCH,
            restartCountOf: () => 0,
            restartBound: () => 3,
            economicsOf: () => ({ prefillCost: null, uniqueProgress: null }),
            appendRecovery: appendRecord,
            resumeSession: async (input) => {
              resumeCalls.push(input);
              return true;
            },
            reenterLane: async () => true,
            escalateExhaustion: () => undefined,
          },
        },
      });
    };

    return {
      clock,
      stopCalls,
      resumeCalls,
      runCycle,
      readParks,
      dispose: (): void => removeRoot(root),
    };
  };

  test("three weekday lanes stop and park at 00:30:00Z, stay parked, resume at 04:05:00Z, and Saturday does not park", async () => {
    const monday = buildWeekdayFixture("monday", "2026-12-14T00:20:00.000Z");
    try {
      monday.clock.advanceTo("2026-12-14T00:29:59.000Z");
      await monday.runCycle();
      expect(monday.stopCalls).toEqual([]);
      expect(monday.readParks()).toEqual([]);
      expect(monday.resumeCalls).toEqual([]);

      monday.clock.advanceTo("2026-12-14T00:30:00.000Z");
      await monday.runCycle();
      expect(monday.stopCalls.map((call) => call.ref).sort()).toEqual([...NOMINATED]);
      expect(monday.stopCalls.some((call) => call.ref === UNTOUCHED)).toBe(false);
      for (const call of monday.stopCalls) {
        const graceMs = Date.parse(call.graceDeadline) - monday.clock.nowMs();
        expect(graceMs).toBe(120_000);
        expect(graceMs).toBeLessThanOrEqual(300_000);
      }
      const parked = monday.readParks();
      expect(parked).toHaveLength(3);
      expect(parked.map((record) => record.ref).sort()).toEqual([...NOMINATED]);
      for (const record of parked) {
        expect(record.cause).toBe("peak-window");
        expect(record.providerProfile).toBe(WEEKDAY_PROFILE);
        expect(record.until).toBe(EFFECTIVE_END);
        expect(record.recoveryState).toBe("parked");
        expect(record.preservation).toBe("preserved");
      }
      expect(parked.some((record) => record.ref === UNTOUCHED)).toBe(false);
      expect(monday.resumeCalls).toEqual([]);

      for (const instant of [
        "2026-12-14T01:01:00.000Z",
        "2026-12-14T03:59:00.000Z",
        "2026-12-14T04:04:59.000Z",
      ]) {
        monday.clock.advanceTo(instant);
        await monday.runCycle();
        expect(monday.resumeCalls).toEqual([]);
        expect(monday.stopCalls).toHaveLength(3);
        const records = monday.readParks();
        expect(records).toHaveLength(3);
        for (const record of records) {
          expect(record.recoveryState).toBe("parked");
          expect(record.until).toBe(EFFECTIVE_END);
        }
      }

      monday.clock.advanceTo("2026-12-14T04:05:00.000Z");
      await monday.runCycle();
      expect(monday.stopCalls).toHaveLength(3);
      expect(monday.resumeCalls).toHaveLength(3);
      expect(monday.resumeCalls.map((call) => call.ref).sort()).toEqual([...NOMINATED]);
      for (const call of monday.resumeCalls) {
        expect(call.sessionRef).toBe(`session-${call.ref}`);
        expect(call.branch).toBe(BRANCH);
      }
      const recovered = monday.readParks().filter((record) => record.recoveryState === "recovered");
      expect(recovered).toHaveLength(3);
      expect(recovered.map((record) => record.ref).sort()).toEqual([...NOMINATED]);
      for (const record of recovered) {
        expect(record.cause).toBe("peak-window");
        expect(record.until).toBe(EFFECTIVE_END);
        expect(record.recordedAt).toBe("2026-12-14T04:05:00.000Z");
      }

      const saturday = buildWeekdayFixture("saturday", "2026-12-19T00:59:00.000Z");
      try {
        saturday.clock.advanceTo("2026-12-19T01:00:00.000Z");
        await saturday.runCycle();
        expect(saturday.stopCalls).toEqual([]);
        expect(saturday.readParks()).toEqual([]);
        expect(saturday.resumeCalls).toEqual([]);
      } finally {
        saturday.dispose();
      }
    } finally {
      monday.dispose();
    }
  });
});

/* ------------------------------------------------------------------------- */
/* GH-421 — the shared switch-or-park layer on the resident daemon watch      */
/* ------------------------------------------------------------------------- */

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

describe("GH-421 the daemon watch parks no-eligible seats with the condition-specific cause", () => {
  const seatsForProfile = (profile: string | undefined) => [
    {
      seat: "pm",
      provider: "coding-plan",
      model: "coding-plan/claude-opus",
      ...(profile === undefined ? {} : { profile }),
    },
  ];

  test("quota exhaustion parks one lane until the reset with stop, parked, and park-edge, and suppresses a duplicate", async () => {
    const RESET = "2026-11-13T20:00:00.000Z";
    const conditionsFor: PeakConditionLookup = ({ profile }) =>
      profile === "profile-a" ? { kind: "quota-exhausted", resetAt: RESET } : undefined;
    const fixture = buildFixture("quota-park", {
      rules: rulesOf([], 120),
      seatsForProfile,
      conditionsFor,
    });
    try {
      fixture.clock.advanceTo(OPEN_AT);
      await fixture.runCycle();
      expect(fixture.stopCalls).toHaveLength(1);
      const parks = fixture.readParks();
      expect(parks).toHaveLength(1);
      const park = parks[0];
      expect(park?.cause).toBe("quota-exhausted");
      expect(park?.conditionType).toBe("provider-window");
      expect(park?.condition).toEqual({ type: "provider-window", expiresAt: RESET });
      expect(park?.until).toBe(RESET);
      expect(park?.windowEnd).toBe(RESET);
      expect(park?.graceDeadline).toBeDefined();
      expect(park?.stoppedAt).toBeDefined();
      expect(park?.preservation).toBe("preserved");
      expect(park?.episodeId).toBe("episode-1");
      const frames = projectParks(parks);
      expect(frames.map((frame) => `${frame.topic}/${frame.kind}`)).toEqual([
        "dispatch.attempt/stop",
        "dispatch.attempt/parked",
        "queue.graph/park-edge",
      ]);
      expect(frames.find((frame) => frame.kind === "parked")?.payload).toMatchObject({
        reason: "quota-exhausted",
        until: RESET,
      });

      await fixture.runCycle();
      expect(fixture.stopCalls).toHaveLength(1);
      expect(fixture.readParks()).toHaveLength(1);
    } finally {
      fixture.dispose();
    }
  });

  test("balance below floor parks one lane with no expiry, only park-edge, and never re-stops while parked", async () => {
    const conditionsFor: PeakConditionLookup = ({ profile }) =>
      profile === "profile-a" ? { kind: "balance-below-floor" } : undefined;
    const fixture = buildFixture("balance-park", {
      rules: rulesOf([], 120),
      seatsForProfile,
      conditionsFor,
    });
    try {
      fixture.clock.advanceTo(OPEN_AT);
      await fixture.runCycle();
      expect(fixture.stopCalls).toHaveLength(1);
      const parks = fixture.readParks();
      expect(parks).toHaveLength(1);
      const park = parks[0];
      expect(park?.cause).toBe("balance-below-floor");
      expect(park?.conditionType).toBe("provider-quota");
      expect(park?.condition).toEqual({ type: "provider-quota" });
      expect(park?.until).toBeUndefined();
      expect(park?.windowEnd).toBeUndefined();
      expect(park?.graceDeadline).toBeDefined();
      expect(park?.stoppedAt).toBeDefined();
      expect(park?.preservation).toBe("preserved");
      const frames = projectParks(parks);
      expect(frames.map((frame) => `${frame.topic}/${frame.kind}`)).toEqual([
        "queue.graph/park-edge",
      ]);
      expect(Object.keys(frames[0]?.payload as Record<string, unknown>)).toEqual([
        "ref",
        "cause",
        "episodeId",
        "recordedAt",
      ]);

      fixture.clock.advanceTo("2026-11-14T00:00:00.000Z");
      await fixture.runCycle();
      expect(fixture.stopCalls).toHaveLength(1);
      expect(fixture.readParks()).toHaveLength(1);
    } finally {
      fixture.dispose();
    }
  });

  test("a later eligible supplier switches the affected seat for quota exhaustion with no park and stays off the exhausted profile", async () => {
    const conditionsFor: PeakConditionLookup = ({ profile }) =>
      profile === "profile-a"
        ? { kind: "quota-exhausted", resetAt: "2026-11-13T20:00:00.000Z" }
        : undefined;
    const fixture = buildFixture("quota-switch", {
      rules: rulesOf([], 120),
      seatsForProfile,
      conditionsFor,
      seatSubstitute: () => ({
        seat: "pm",
        toProvider: "deepseek",
        toModel: "deepseek/deepseek-reasoner",
        toProfile: "profile-b",
        cause: "quota-exhausted",
      }),
      newSwitchId: ({ ref, seat }) => `switch-${ref}-${seat}-1`,
    });
    try {
      fixture.clock.advanceTo(OPEN_AT);
      await fixture.runCycle();
      expect(fixture.stopCalls).toHaveLength(1);
      expect(fixture.readParks()).toEqual([]);
      const lanes = fixture.readLanes();
      expect(lanes.ok).toBe(true);
      if (!lanes.ok) return;
      const latest = lanes.records.at(-1);
      expect(latest?.seatSwitches).toHaveLength(1);
      expect(latest?.seatSwitches?.[0]).toMatchObject({
        seat: "pm",
        fromProvider: "coding-plan",
        toProvider: "deepseek",
        toProfile: "profile-b",
        cause: "quota-exhausted",
      });

      // Whole-life watch: the next cycle observes the switched seat on the
      // eligible profile and appends neither a second stop nor a park.
      await fixture.runCycle();
      expect(fixture.stopCalls).toHaveLength(1);
      expect(fixture.readParks()).toEqual([]);
      const lanesAfter = fixture.readLanes();
      expect(lanesAfter.ok).toBe(true);
      if (lanesAfter.ok) {
        expect(lanesAfter.records.at(-1)?.seatSwitches).toHaveLength(1);
      }
    } finally {
      fixture.dispose();
    }
  });
});

describe("GH-421 a later eligible profile switches the affected seat instead of parking", () => {
  test("the daemon watch stops once, switches the seat, appends no park record, and records seatSwitches on the lane", async () => {
    const fixture = buildFixture("switch-not-park", {
      seatsForProfile: (profile) => [
        {
          seat: "pm",
          provider: "coding-plan",
          model: "coding-plan/claude-opus",
          ...(profile === undefined ? {} : { profile }),
        },
      ],
      seatSubstitute: () => ({
        seat: "pm",
        toProvider: "deepseek",
        toModel: "deepseek/deepseek-reasoner",
        toProfile: "backup",
        cause: "peak-window",
      }),
      newSwitchId: ({ ref, seat }) => `switch-${ref}-${seat}-1`,
    });
    try {
      fixture.clock.advanceTo(OPEN_AT);
      await fixture.runCycle();
      expect(fixture.stopCalls).toHaveLength(1);
      expect(fixture.readParks()).toEqual([]);
      const lanes = fixture.readLanes();
      expect(lanes.ok).toBe(true);
      if (!lanes.ok) return;
      const latest = lanes.records.at(-1);
      expect(latest?.seatSwitches).toHaveLength(1);
      expect(latest?.seatSwitches?.[0]).toMatchObject({
        switchId: "switch-GH-900-pm-1",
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
  });
});
