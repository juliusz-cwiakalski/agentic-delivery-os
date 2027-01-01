/**
 * TC-PEAK-008 / TC-PEAK-025 — a preserved episode resumes the same session on
 * the same branch with no ordinal, and resume admission re-checks the window
 * and never resumes into an open window (GH-413 F-4, AC-F4-1, NFR-4, RSK-6).
 */
import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  evaluateDispatchPeakResume,
  standingPeakPark,
} from "../../packages/core/src/app/dispatch-peak-pause";
import { readQueueParks } from "../../packages/core/src/app/queue";
import type { QueueParkRecord } from "../../packages/core/src/contracts/index";
import { parseCapsuleEvents } from "../../packages/core/src/domain/capsule";
import type { PeakConditionLookup } from "../../packages/core/src/domain/daemon-peak-pause";
import { createPeakScenario } from "../fixtures/dispatch/golden/harness";
import { createOperatorHarness } from "../fixtures/dispatch/operator/harness";
import {
  atUtcHour,
  RULES_BY_PROFILE,
  SINGLE_WINDOW_RULES,
} from "../fixtures/provider/profile/gh413-rules";

const parkAt = (until: string): QueueParkRecord => ({
  schema: "delivery.queue.park.v1",
  ref: "GH-413",
  cause: "peak-window",
  conditionType: "provider-window",
  condition: { type: "provider-window", expiresAt: until },
  recheckMs: 60_000,
  evaluatedAt: "2026-11-12T06:30:00.000Z",
  recoveryState: "parked",
  providerProfile: "delivery",
  until,
  graceDeadline: "2026-11-12T06:30:20.000Z",
  windowEnd: until,
  stoppedAt: "2026-11-12T06:30:20.000Z",
  preservation: "preserved",
  episodeId: "episode-1",
  recordedAt: "2026-11-12T06:30:20.000Z",
});

const quotaParkAt = (reset: string): QueueParkRecord => ({
  schema: "delivery.queue.park.v1",
  ref: "GH-413",
  cause: "quota-exhausted",
  conditionType: "provider-window",
  condition: { type: "provider-window", expiresAt: reset },
  recheckMs: 60_000,
  evaluatedAt: "2026-11-12T11:29:30.000Z",
  recoveryState: "parked",
  providerProfile: "delivery",
  until: reset,
  graceDeadline: "2026-11-12T11:29:50.000Z",
  windowEnd: reset,
  stoppedAt: "2026-11-12T11:29:50.000Z",
  preservation: "preserved",
  episodeId: "episode-quota-1",
  recordedAt: "2026-11-12T11:29:50.000Z",
});

const balanceParkRecord = (): QueueParkRecord => ({
  schema: "delivery.queue.park.v1",
  ref: "GH-413",
  cause: "balance-below-floor",
  conditionType: "provider-quota",
  condition: { type: "provider-quota" },
  recheckMs: 300_000,
  evaluatedAt: "2026-11-12T11:29:30.000Z",
  recoveryState: "parked",
  providerProfile: "delivery",
  graceDeadline: "2026-11-12T11:29:50.000Z",
  stoppedAt: "2026-11-12T11:29:50.000Z",
  preservation: "preserved",
  episodeId: "episode-balance-1",
  recordedAt: "2026-11-12T11:29:50.000Z",
});

describe("GH-421 TC-04 quota exhaustion resumes at the reset, balance-below-floor never resumes", () => {
  test("before the reset nothing resumes, and an observed exhaustion still defers the resume", async () => {
    const RESET = "2026-11-12T11:31:00.000Z";
    const park = quotaParkAt(RESET);
    const resumed: Array<{ readonly sessionRef: string; readonly branch: string }> = [];
    const recoveries: QueueParkRecord[] = [];
    const base = {
      ref: "GH-413",
      parks: () => [park],
      rulesFor: () => SINGLE_WINDOW_RULES,
      nowIso: () => "2026-11-12T11:31:00.000Z",
      holdActive: () => false,
      sessionRef: "session-parked",
      branch: "feat/GH-421/lane-survives-provider-exhaustion",
      restartCount: 0,
      restartBound: 3,
      economics: { prefillCost: null, uniqueProgress: null },
      appendRecovery: (record: QueueParkRecord) => {
        recoveries.push(record);
        return true;
      },
      resumeSession: async (input: { readonly sessionRef: string; readonly branch: string }) => {
        resumed.push(input);
        return true;
      },
      reenter: async () => true,
      escalate: () => {},
    };
    const before = await evaluateDispatchPeakResume({ ...base, nowMs: Date.parse(RESET) - 60_000 });
    expect(before.outcome).toBe("waiting");
    expect(resumed).toEqual([]);
    expect(recoveries).toEqual([]);

    const stillExhausted: PeakConditionLookup = ({ profile }) =>
      profile === "delivery" ? { kind: "quota-exhausted", resetAt: RESET } : undefined;
    const deferred = await evaluateDispatchPeakResume({
      ...base,
      conditionsFor: stillExhausted,
      nowMs: Date.parse(RESET),
    });
    expect(deferred.outcome).toBe("waiting");
    expect(resumed).toEqual([]);

    const cleared = await evaluateDispatchPeakResume({
      ...base,
      conditionsFor: () => undefined,
      nowMs: Date.parse(RESET),
    });
    expect(cleared.outcome).toBe("resumed");
    expect(resumed).toEqual([
      {
        sessionRef: "session-parked",
        branch: "feat/GH-421/lane-survives-provider-exhaustion",
      },
    ]);
    expect(recoveries).toEqual([]);
    expect(cleared.outcome).toBe("resumed");
    if (cleared.outcome === "resumed") {
      expect(cleared.recoveryRecord.recoveryState).toBe("recovered");
      expect(cleared.recoveryRecord.cause).toBe("quota-exhausted");
      expect(cleared.recoveryRecord.until).toBe(RESET);
    }
  }, 30_000);

  test("a balance-below-floor park has no expiry and never resumes automatically", async () => {
    let resumes = 0;
    let reentries = 0;
    let recoveries = 0;
    const result = await evaluateDispatchPeakResume({
      ref: "GH-413",
      parks: () => [balanceParkRecord()],
      rulesFor: () => SINGLE_WINDOW_RULES,
      nowMs: Date.parse("2026-12-01T00:00:00.000Z"),
      nowIso: () => "2026-12-01T00:00:00.000Z",
      holdActive: () => false,
      branch: "feat/GH-421/lane-survives-provider-exhaustion",
      restartCount: 0,
      restartBound: 3,
      economics: { prefillCost: null, uniqueProgress: null },
      appendRecovery: () => {
        recoveries += 1;
        return true;
      },
      resumeSession: async () => {
        resumes += 1;
        return true;
      },
      reenter: async () => {
        reentries += 1;
        return true;
      },
      escalate: () => {},
    });
    expect(result.outcome).toBe("none");
    expect(resumes).toBe(0);
    expect(reentries).toBe(0);
    expect(recoveries).toBe(0);
  }, 30_000);

  test("dispatch-owned watch: quota park resumes preserved state at the reset on the same session and branch with no second spawn", async () => {
    const RESET = "2026-11-12T11:31:00.000Z";
    const { peak, scenario } = createPeakScenario({
      label: "gh421-resume-quota",
      startMs: Date.parse("2026-11-12T11:29:30.000Z"),
      rules: { delivery: SINGLE_WINDOW_RULES },
      nomination: "delivery",
    });
    Object.assign(peak.peak, {
      conditionsFor: ({ profile, nowMs }: { profile?: string; nowMs: number }) =>
        profile === "delivery" && nowMs < Date.parse(RESET)
          ? ({ kind: "quota-exhausted", resetAt: RESET } as const)
          : undefined,
    });
    try {
      const run = await scenario.invoke(["dispatch", "GH-413", "--json"]);
      expect(run.exit).toBe(0);
      expect(scenario.scripted.calls.filter((call) => call === "spawn")).toHaveLength(1);
      expect(scenario.scripted.calls.filter((call) => call === "resume")).toHaveLength(1);
      expect(scenario.calls.restarts).toHaveLength(0);
      expect(peak.resumed()).toBe(1);
      expect(peak.stopCalls).toHaveLength(1);
      const parked = peak.parks.find((park) => park.recoveryState === "parked");
      expect(parked?.cause).toBe("quota-exhausted");
      expect(parked?.until).toBe(RESET);
      expect(parked?.conditionType).toBe("provider-window");
      const recovered = peak.parks.find((park) => park.recoveryState === "recovered");
      expect(recovered?.cause).toBe("quota-exhausted");
      expect(recovered?.preservation).toBe("preserved");
      expect(recovered?.until).toBe(RESET);
      expect(Date.parse(recovered?.recoveredAt ?? "")).toBeGreaterThanOrEqual(Date.parse(RESET));
      expect(run.envelope?.data?.lastMessage).toContain("quota-exhausted: paused until");
      expect(run.envelope?.data?.lastMessage).toContain("resumed at");
    } finally {
      scenario.dispose();
    }
  }, 30_000);
});

describe("TC-PEAK-008 a preserved episode resumes the same session with no ordinal", () => {
  test("the engine resumes once, spawns once, and consumes no restart ordinal", async () => {
    const { peak, scenario } = createPeakScenario({
      label: "gh413-resume-preserved",
      startMs: atUtcHour(6, 30),
      rules: { ...RULES_BY_PROFILE },
      nomination: "delivery",
    });
    try {
      const run = await scenario.invoke(["dispatch", "GH-413", "--json"]);
      expect(run.exit).toBe(0);
      expect(scenario.scripted.calls.filter((call) => call === "spawn")).toHaveLength(1);
      expect(scenario.scripted.calls.filter((call) => call === "resume")).toHaveLength(1);
      expect(scenario.calls.restarts).toHaveLength(0);
      expect(peak.resumed()).toBe(1);
      const recovered = peak.parks.find((park) => park.recoveryState === "recovered");
      expect(recovered?.preservation).toBe("preserved");
      const until = Date.parse(recovered?.until ?? "");
      const resumedAt = Date.parse(recovered?.recoveredAt ?? "");
      expect(resumedAt - until).toBeLessThanOrEqual(30_000);
    } finally {
      scenario.dispose();
    }
  }, 30_000);
});

describe("TC-PEAK-025 resume admission re-checks the window", () => {
  test("an observed open window defers the resume and the lane stays parked", async () => {
    const park = parkAt("2026-11-12T10:00:00.000Z");
    const waiting = await evaluateDispatchPeakResume({
      ref: "GH-413",
      parks: () => [park],
      // A widened rule keeps the profile's window open at the recorded end.
      rulesFor: () => ({
        windows: [
          {
            timezone: "UTC",
            startSecondsOfDay: 6 * 3_600,
            endSecondsOfDay: 12 * 3_600,
            multiplier: 2,
            bufferBeforeSeconds: 0,
            bufferAfterSeconds: 0,
          },
        ],
        graceSecondsDefault: 20,
        graceSecondsMax: 60,
      }),
      nowMs: atUtcHour(10),
      nowIso: () => "2026-11-12T10:00:00.000Z",
      holdActive: () => false,
      sessionRef: "session-1",
      branch: "feat/GH-413/test",
      restartCount: 0,
      restartBound: 3,
      economics: { prefillCost: null, uniqueProgress: null },
      appendRecovery: () => true,
      resumeSession: async () => true,
      reenter: async () => true,
      escalate: () => {},
    });
    expect(waiting.outcome).toBe("waiting");
    // Once the window is observed closed the preserved lane resumes.
    const resumed = await evaluateDispatchPeakResume({
      ref: "GH-413",
      parks: () => [park],
      rulesFor: () => SINGLE_WINDOW_RULES,
      nowMs: atUtcHour(10) + 60_000,
      nowIso: () => "2026-11-12T10:01:00.000Z",
      holdActive: () => false,
      sessionRef: "session-1",
      branch: "feat/GH-413/test",
      restartCount: 0,
      restartBound: 3,
      economics: { prefillCost: null, uniqueProgress: null },
      appendRecovery: () => true,
      resumeSession: async () => true,
      reenter: async () => true,
      escalate: () => {},
    });
    expect(resumed.outcome).toBe("resumed");
  }, 30_000);
});

describe("TC-PEAK-008 a failed resume reports the pause and the failure, never resumed at", () => {
  test("the episode fact omits resumedAt when the post-park resume cannot acquire a session", async () => {
    const { scenario } = createPeakScenario({
      label: "gh413-resume-failed",
      startMs: atUtcHour(6, 30),
      rules: { ...RULES_BY_PROFILE },
      nomination: "delivery",
    });
    try {
      scenario.scripted.port.resume = async () => ({
        ok: false,
        error: { kind: "harness", code: "harness.session.unknown" },
      });
      const run = await scenario.invoke(["dispatch", "GH-413", "--json"]);
      expect(run.exit).toBe(1);
      expect(run.envelope?.data?.episode?.resumedAt).toBeUndefined();
      expect(run.envelope?.data?.lastMessage).not.toContain("resumed at");
      expect(run.envelope?.data?.lastMessage).toContain("paused until");
    } finally {
      scenario.dispose();
    }
  }, 30_000);
});

// ===========================================================================
// GH-557 — a `maintenance` park rides the delivered window-end resume: the
// declared end is the resume boundary, the delivered admissions (owner hold,
// observed conditions, open windows) apply unchanged, and the preserved route
// resumes the park's own session with the recovery record carrying the
// episode close.
// ===========================================================================
const MAINT_UNTIL = "2027-01-05T04:00:00.000Z";
const MAINT_AFTER = Date.parse("2027-01-05T04:00:05.000Z");
const MAINT_BEFORE = Date.parse("2027-01-05T03:59:55.000Z");

const maintenancePark = (overrides: Partial<QueueParkRecord> = {}): QueueParkRecord => ({
  schema: "delivery.queue.park.v1",
  ref: "GH-5591",
  repository: "github.com/example/repo",
  cause: "maintenance",
  conditionType: "provider-window",
  condition: { type: "provider-window", expiresAt: MAINT_UNTIL },
  recheckMs: 60_000,
  evaluatedAt: "2027-01-05T03:00:00.000Z",
  recoveryState: "parked",
  recordedAt: "2027-01-05T03:00:00.000Z",
  providerProfile: "delivery",
  until: MAINT_UNTIL,
  windowEnd: MAINT_UNTIL,
  stoppedAt: "2027-01-05T03:00:00.000Z",
  preservation: "preserved",
  episodeId: "pause-maintenance-GH-5591-e1",
  ...overrides,
});

const baseResumeInput = (
  park: QueueParkRecord,
  overrides: Partial<Parameters<typeof evaluateDispatchPeakResume>[0]> = {},
) => ({
  ref: park.ref,
  parks: () => [park],
  rulesFor: () => undefined,
  nowMs: MAINT_AFTER,
  nowIso: () => "2027-01-05T04:00:05.000Z",
  holdActive: () => false,
  sessionRef: "ses-maint-1",
  branch: "main-tools",
  restartCount: 0,
  restartBound: 3,
  economics: { prefillCost: null, uniqueProgress: null },
  resumeSession: async () => true,
  reenter: async () => true,
  escalate: () => undefined,
  ...overrides,
});

describe("GH-557 a maintenance park resumes at its declared end through the delivered routing", () => {
  test("a preserved maintenance episode resumes the park's own session at the declared end", async () => {
    const park = maintenancePark();
    const resumedSessions: string[] = [];
    const outcome = await evaluateDispatchPeakResume(
      baseResumeInput(park, {
        resumeSession: async (input) => {
          resumedSessions.push(input.sessionRef);
          return true;
        },
      }),
    );
    expect(outcome.outcome).toBe("resumed");
    if (outcome.outcome !== "resumed") return;
    expect(resumedSessions).toEqual(["ses-maint-1"]);
    expect(outcome.recoveryRecord.recoveryState).toBe("recovered");
    expect(outcome.recoveryRecord.recoveredAt).toBe("2027-01-05T04:00:05.000Z");
    expect(outcome.recoveryRecord.episodeId).toBe("pause-maintenance-GH-5591-e1");
    expect(outcome.parkEnd).toBe(MAINT_UNTIL);
  }, 30_000);

  test("before the declared end the maintenance park waits", async () => {
    const outcome = await evaluateDispatchPeakResume(
      baseResumeInput(maintenancePark(), { nowMs: MAINT_BEFORE }),
    );
    expect(outcome.outcome).toBe("waiting");
  }, 30_000);

  test("an active owner hold outranks the maintenance end and appends nothing", async () => {
    const outcome = await evaluateDispatchPeakResume(
      baseResumeInput(maintenancePark(), { holdActive: () => true }),
    );
    expect(outcome.outcome).toBe("waiting");
  }, 30_000);

  test("a not-preserved maintenance episode routes to the interrupted-lane recovery", async () => {
    const park = maintenancePark({ preservation: "session-state-not-preserved" });
    const reenters: number[] = [];
    const outcome = await evaluateDispatchPeakResume(
      baseResumeInput(park, {
        reenter: async ({ ordinal }) => {
          reenters.push(ordinal);
          return true;
        },
      }),
    );
    expect(outcome.outcome).toBe("recovered");
    if (outcome.outcome !== "recovered") return;
    expect(reenters).toEqual([1]);
    expect(outcome.recoveryRecord.recoveryState).toBe("recovered");
  }, 30_000);

  test("the maintenance park occupies the reference the way a peak park does", () => {
    // Occupancy is standingPeakPark's answer; a standing maintenance park is
    // the resume subject and the watch's already-parked answer at once.
    const park = maintenancePark();
    expect(standingPeakPark([park], park.ref)).toBeDefined();
    expect(standingPeakPark([park], "GH-other")).toBeUndefined();
  }, 30_000);
});

// ===========================================================================
// GH-557 PROOF-04 / RFIND-15 / RFIND-20 — the production run-path maintenance
// resume: stamps and frames from the real production composition.
// ===========================================================================
const capsuleFramesOf = (checkout: string, ref: string, atIso: string) => {
  const folder = join(
    checkout,
    "doc",
    "changes",
    atIso.slice(0, 7),
    `${atIso.slice(0, 10)}--${ref}--pause-proof`,
  );
  mkdirSync(folder, { recursive: true });
  const eventsPath = join(folder, "events.jsonl");
  return {
    eventsPath,
    read: () => {
      const parsed = parseCapsuleEvents(
        existsSync(eventsPath) ? readFileSync(eventsPath, "utf8") : "",
      );
      expect(parsed.ok).toBe(true);
      return parsed.ok ? parsed.events : [];
    },
  };
};

describe("GH-557 the production run-path maintenance wait resumes at the declared end", () => {
  test("PROOF-04: a maintenance park resumes at its end and the capsule gains one window-end resumed frame", async () => {
    const ref = "GH-5591";
    const harness = createOperatorHarness({ label: "gh557-proof04-maint", ref });
    try {
      harness.seedLane({ ref, sessionId: "ses-maint-1" });
      const capsule = capsuleFramesOf(harness.checkout, ref, harness.clock.nowIso());
      const until = new Date(Date.parse(harness.clock.nowIso()) + 2_000).toISOString();

      const stop = await harness.run([
        "--json",
        "dispatch",
        "stop",
        ref,
        "--cause",
        "maintenance",
        "--until",
        until,
      ]);
      expect(stop.exit).toBe(0);

      const run = await harness.run(["--json", "dispatch", ref]);
      expect(run.exit).toBe(0);

      const read = readQueueParks(harness.store);
      expect(read.ok).toBe(true);
      if (!read.ok) return;
      const park = [...read.records].reverse().find((record) => record.ref === ref);
      expect(park?.recoveryState).toBe("recovered");
      expect(park?.cause).toBe("maintenance");

      const frames = capsule.read();
      const paused = frames.filter((event) => event.kind === "delivery.paused");
      const resumed = frames.filter((event) => event.kind === "delivery.resumed");
      expect(paused).toHaveLength(1);
      expect(resumed).toHaveLength(1);
      const pausedPayload = paused[0]?.payload as Record<string, unknown> | undefined;
      const resumedPayload = resumed[0]?.payload as Record<string, unknown> | undefined;
      expect(resumedPayload?.resumedBy).toBe("window-end");
      expect(resumedPayload?.episodeId).toBe(pausedPayload?.episodeId);
    } finally {
      harness.dispose();
    }
  }, 60_000);

  test("RFIND-26: a maintenance park with a future end waits through its live lease and spawns/resumes only at the declared end", async () => {
    const startMs = Date.parse("2027-01-05T03:00:00.000Z");
    const until = "2027-01-05T03:05:00.000Z";
    const untilMs = Date.parse(until);
    const startIso = new Date(startMs).toISOString();
    const renewals: string[] = [];
    const { peak, scenario } = createPeakScenario({
      label: "gh557-rfind26-maint-future-end",
      startMs,
      rules: {},
      nomination: "delivery",
      claim: { ok: true, leaseId: "lease-1", heartbeatAt: startIso },
      renewLease: (input) => {
        renewals.push(input.expectedHeartbeatAt);
        return {
          ok: true,
          result: "renewed",
          leaseId: "lease-1",
          heartbeatAt: new Date(Date.parse(input.expectedHeartbeatAt) + 30_000).toISOString(),
        };
      },
    });
    try {
      const spawnTimes: number[] = [];
      const resumeTimes: number[] = [];
      const sessionResumeTimes: number[] = [];
      const recoveryTimes: number[] = [];
      const frameTimes: number[] = [];
      const frames: Array<{ readonly resumedBy: string; readonly episodeId?: string }> = [];
      const originalSpawn = scenario.scripted.port.spawn;
      const originalSessionResume = scenario.scripted.port.resume;
      Object.assign(scenario.scripted.port, {
        spawn: async (input: Parameters<typeof originalSpawn>[0]) => {
          spawnTimes.push(peak.clock.nowMs());
          return originalSpawn(input);
        },
        resume: async (input: Parameters<typeof originalSessionResume>[0]) => {
          sessionResumeTimes.push(peak.clock.nowMs());
          return originalSessionResume(input);
        },
      });
      const originalPeakResume = peak.peak.resumeSession;
      const originalAppendRecovery = peak.peak.appendRecovery;
      Object.assign(peak.peak, {
        resumeSession: async (input: Parameters<typeof originalPeakResume>[0]) => {
          resumeTimes.push(peak.clock.nowMs());
          return originalPeakResume(input);
        },
        appendRecovery: (record: QueueParkRecord) => {
          recoveryTimes.push(peak.clock.nowMs());
          return originalAppendRecovery(record);
        },
        appendResumeFrame: (input: {
          readonly record: QueueParkRecord;
          readonly resumedBy: "window-end" | "daemon-recovery" | "operator";
          readonly runId: string;
        }) => {
          frameTimes.push(peak.clock.nowMs());
          frames.push({
            resumedBy: input.resumedBy,
            ...(input.record.episodeId === undefined ? {} : { episodeId: input.record.episodeId }),
          });
        },
      });
      peak.parks.push(
        maintenancePark({
          ref: "GH-413",
          sessionRef: "ses-maint-future",
          until,
          condition: { type: "provider-window", expiresAt: until },
          windowEnd: until,
          evaluatedAt: "2027-01-05T02:59:00.000Z",
          recordedAt: "2027-01-05T02:59:00.000Z",
          stoppedAt: "2027-01-05T02:59:00.000Z",
          episodeId: "pause-maint-future-end",
        }),
      );

      const run = await scenario.invoke(["dispatch", "GH-413", "--json"]);
      expect(run.exit).toBe(0);

      // Zero spawn, zero resume, and zero resumed frame before the declared end.
      expect(spawnTimes.length).toBeGreaterThanOrEqual(1);
      expect(spawnTimes.every((at) => at >= untilMs)).toBe(true);
      expect(sessionResumeTimes.every((at) => at >= untilMs)).toBe(true);
      expect(resumeTimes).toHaveLength(1);
      expect(resumeTimes[0] !== undefined && resumeTimes[0] >= untilMs).toBe(true);
      expect(frameTimes).toHaveLength(1);
      expect(frameTimes[0] !== undefined && frameTimes[0] >= untilMs).toBe(true);
      expect(recoveryTimes).toHaveLength(1);
      expect(recoveryTimes[0] !== undefined && recoveryTimes[0] >= untilMs).toBe(true);
      expect(frames).toEqual([{ resumedBy: "window-end", episodeId: "pause-maint-future-end" }]);
      expect(peak.resumed()).toBe(1);
      const recovered = peak.parks.find(
        (record) => record.ref === "GH-413" && record.recoveryState === "recovered",
      );
      expect(recovered?.cause).toBe("maintenance");
      expect(Date.parse(recovered?.recoveredAt ?? "")).toBeGreaterThanOrEqual(untilMs);
      // The live lease renewed across the wait.
      expect(renewals.length).toBeGreaterThanOrEqual(1);
    } finally {
      scenario.dispose();
    }
  }, 60_000);

  test("RFIND-20: a declared end that lands inside an open window waits on the cadence until the window closes", async () => {
    const startMs = Date.parse("2026-11-12T09:00:05.000Z");
    const { peak, scenario } = createPeakScenario({
      label: "gh557-rfind20-maint-wait",
      startMs,
      rules: {
        delivery: {
          windows: [
            {
              timezone: "UTC",
              startSecondsOfDay: 6 * 3_600,
              endSecondsOfDay: 11 * 3_600,
              multiplier: 2,
              bufferBeforeSeconds: 0,
              bufferAfterSeconds: 0,
            },
          ],
          graceSecondsDefault: 20,
          graceSecondsMax: 60,
        },
      },
      nomination: "delivery",
    });
    try {
      const park = maintenancePark({
        ref: "GH-413",
        sessionRef: "ses-maint-wait",
        until: "2026-11-12T09:00:00.000Z",
        condition: { type: "provider-window", expiresAt: "2026-11-12T09:00:00.000Z" },
        windowEnd: "2026-11-12T09:00:00.000Z",
        evaluatedAt: "2026-11-12T08:50:00.000Z",
        recordedAt: "2026-11-12T08:50:00.000Z",
        stoppedAt: "2026-11-12T08:50:00.000Z",
        episodeId: "pause-maint-wait",
      });
      peak.parks.push(park);

      const run = await scenario.invoke(["dispatch", "GH-413", "--json"]);
      expect(run.exit).toBe(0);
      const recovered = peak.parks.find(
        (record) => record.ref === "GH-413" && record.recoveryState === "recovered",
      );
      expect(recovered?.cause).toBe("maintenance");
      expect(Date.parse(recovered?.recoveredAt ?? "")).toBeGreaterThanOrEqual(
        Date.parse("2026-11-12T11:00:00.000Z"),
      );
      expect(peak.resumed()).toBe(1);
    } finally {
      scenario.dispose();
    }
  }, 60_000);
});
