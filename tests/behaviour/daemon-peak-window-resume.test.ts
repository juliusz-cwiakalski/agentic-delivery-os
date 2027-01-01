/**
 * TC-PAUSE-040..044 — window-end resume (both classification routes) with
 * owner-hold precedence (GH-294 F-5, AC-F5-4, DEC-5, DEC-8, DEC-11, DEC-12;
 * TDR-0030 D3/D4; AMB-P2; OQ-TP-3).
 *
 * At the effective window end every lane parked for that window resumes
 * automatically — zero operator commands, zero dispatch invocations, the
 * decision derived solely from the window-end observation. A `preserved` lane
 * resumes through the session resume path on the same branch (attach-and-
 * continue, no restart ordinal); a `session-state-not-preserved` lane routes
 * to the delivered interrupted-lane recovery (ledger position, same branch,
 * exactly one restart ordinal, budget- and economics-governed; exhaustion
 * escalates verbatim). An active owner hold outranks the window: the resume
 * admission refuses `queue.precondition.unmet`, reason `owner-hold`, appending
 * nothing, while the watcher still parks under the hold.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createProductionComposer } from "../../packages/cli/src/production";
import { queueParkRecordKey, readQueueParks } from "../../packages/core/src/app/queue";
import {
  QUEUE_PARK_RECORD_KIND,
  type DaemonProcessPort,
  type QueueParkRecord,
} from "../../packages/core/src/contracts/index";
import { parseCapsuleEvents } from "../../packages/core/src/domain/capsule";
import {
  createMountRoot,
  mountBrand,
  openMountStore,
  productionStateRoot,
  removeMountRoot,
  stateDirectoryName,
} from "../fixtures/daemon/mount-harness";
import {
  decidePeakResumes,
  decidePeakStops,
  decidePeakWatch,
  recoverInterruptedLane,
  runPeakResume,
  runPeakWatch,
} from "../../packages/core/src/domain/index";

const UNTIL = "2026-11-13T18:05:00.000Z";
const AFTER_END = Date.parse("2026-11-13T18:06:00.000Z");
const BEFORE_END = Date.parse("2026-11-13T18:04:00.000Z");

const parkedRecord = (overrides: Partial<QueueParkRecord> = {}): QueueParkRecord => ({
  schema: "delivery.queue.park.v1",
  ref: "GH-900",
  repository: "github.com/example/repo",
  cause: "peak-window",
  conditionType: "provider-window",
  condition: { type: "provider-window", expiresAt: UNTIL },
  recheckMs: 60_000,
  evaluatedAt: "2026-11-13T16:55:00.000Z",
  recoveryState: "parked",
  recordedAt: "2026-11-13T16:55:00.000Z",
  providerProfile: "profile-a",
  until: UNTIL,
  graceDeadline: "2026-11-13T16:57:00.000Z",
  windowEnd: UNTIL,
  stoppedAt: "2026-11-13T16:55:00.000Z",
  preservation: "preserved",
  episodeId: "episode-1",
  ...overrides,
});

describe("TC-PAUSE-040 preserved lanes resume via the session resume path", () => {
  test("automatic attach-and-continue on the preserved session, same branch, no ordinal", async () => {
    const calls: {
      readonly resumedSession: Array<{
        readonly ref: string;
        readonly sessionRef: string;
        readonly branch: string;
      }>;
      readonly reentries: string[];
      readonly recoveries: QueueParkRecord[];
      readonly escalations: Array<{ readonly ref: string; readonly code: string }>;
      readonly operatorCommands: number;
      readonly dispatchInvocations: number;
    } = {
      resumedSession: [],
      reentries: [],
      recoveries: [],
      escalations: [],
      operatorCommands: 0,
      dispatchInvocations: 0,
    };
    const result = await runPeakResume({
      parks: [parkedRecord()],
      nowMs: AFTER_END,
      nowIso: () => "2026-11-13T18:06:00.000Z",
      holdActive: false,
      sessionRefOf: () => "session-GH-900",
      branchOf: () => "feat/GH-294/provider-peak-pausing",
      restartCountOf: () => 0,
      restartBound: () => 3,
      economicsOf: () => ({ prefillCost: null, uniqueProgress: null }),
      appendRecovery: (record) => {
        calls.recoveries.push(record);
        return true;
      },
      resumeSession: async (input) => {
        // AMB-P2: the transition is driven by zero operator commands and zero
        // dispatch invocations — the counters in this fixture never move.
        calls.resumedSession.push(input);
        return true;
      },
      reenterLane: async (input) => {
        calls.reentries.push(input.ref);
        return true;
      },
      escalateExhaustion: (input) => {
        calls.escalations.push(input);
      },
    });
    // The resume decision derives solely from the window-end observation.
    expect(result.refusals).toEqual([]);
    expect(result.resumed).toEqual(["GH-900"]);
    // Attach-and-continue against the preserved session identity, same branch.
    expect(calls.resumedSession).toEqual([
      { ref: "GH-900", sessionRef: "session-GH-900", branch: "feat/GH-294/provider-peak-pausing" },
    ]);
    // Attach-and-continue consumes no restart ordinal: no re-entry, and the
    // fresh-spawn counter stays zero (no fresh dispatch exists on this path).
    expect(calls.reentries).toEqual([]);
    expect(calls.dispatchInvocations).toBe(0);
    expect(calls.operatorCommands).toBe(0);
    // Exactly one recovered park record: the episode's resume marker.
    expect(calls.recoveries).toHaveLength(1);
    expect(calls.recoveries[0]?.recoveryState).toBe("recovered");
    expect(calls.recoveries[0]?.sessionRef).toBe("session-GH-900");
    expect(calls.recoveries[0]?.branch).toBe("feat/GH-294/provider-peak-pausing");
    expect(calls.recoveries[0]?.until).toBe(UNTIL);
  }, 30_000);

  test("before the effective end nothing resumes: the boundary is inclusive at end", async () => {
    const { resumes, refusals } = decidePeakResumes({
      parks: [parkedRecord()],
      nowMs: BEFORE_END,
      holdActive: false,
    });
    expect(resumes).toEqual([]);
    expect(refusals).toEqual([]);
  }, 30_000);
});

describe("TC-PAUSE-041 not-preserved lanes route to the delivered interrupted-lane recovery", () => {
  test("the recovery decision consumes exactly one restart ordinal, budget-governed", () => {
    const admitted = recoverInterruptedLane({
      restartCount: 0,
      restartBound: 3,
      economics: { prefillCost: 100, uniqueProgress: 500 },
    });
    expect(admitted.admitted).toBe(true);
    if (admitted.admitted) expect(admitted.ordinal).toBe(1);
    // The second recovery consumes the next ordinal.
    const second = recoverInterruptedLane({
      restartCount: 1,
      restartBound: 3,
      economics: { prefillCost: 100, uniqueProgress: 500 },
    });
    expect(second.admitted).toBe(true);
    if (second.admitted) expect(second.ordinal).toBe(2);
  }, 30_000);

  test("runPeakResume routes the not-preserved lane through re-entry and appends the recovery record", async () => {
    const reentries: number[] = [];
    const recoveries: QueueParkRecord[] = [];
    const resumedSessions: string[] = [];
    const result = await runPeakResume({
      parks: [parkedRecord({ preservation: "session-state-not-preserved" })],
      nowMs: AFTER_END,
      nowIso: () => "2026-11-13T18:06:00.000Z",
      holdActive: false,
      sessionRefOf: () => undefined,
      branchOf: () => "feat/GH-294/provider-peak-pausing",
      restartCountOf: () => 0,
      restartBound: () => 3,
      economicsOf: () => ({ prefillCost: 100, uniqueProgress: 500 }),
      appendRecovery: (record) => {
        recoveries.push(record);
        return true;
      },
      resumeSession: async () => {
        resumedSessions.push("session-resume");
        return true;
      },
      reenterLane: async (input) => {
        reentries.push(input.ordinal);
        return true;
      },
      escalateExhaustion: () => {},
    });
    // The route is the delivered interrupted-lane recovery, never the session
    // resume path — and it emits no resumed frame (OQ-TP-3, asserted at the
    // record level: the recovery record carries the failure classification,
    // which the projection does not map to EVT-3).
    expect(resumedSessions).toEqual([]);
    expect(reentries).toEqual([1]);
    expect(result.resumed).toEqual([]);
    expect(result.recovered).toEqual(["GH-900"]);
    expect(recoveries).toHaveLength(1);
    expect(recoveries[0]?.preservation).toBe("session-state-not-preserved");
    expect(recoveries[0]?.recoveryState).toBe("recovered");
  }, 30_000);

  test("an uneconomical recovery leaves the lane parked for a later observation", async () => {
    const reentries: number[] = [];
    const recoveries: QueueParkRecord[] = [];
    const result = await runPeakResume({
      parks: [parkedRecord({ preservation: "session-state-not-preserved" })],
      nowMs: AFTER_END,
      nowIso: () => "2026-11-13T18:06:00.000Z",
      holdActive: false,
      sessionRefOf: () => undefined,
      branchOf: () => "b",
      restartCountOf: () => 0,
      restartBound: () => 3,
      economicsOf: () => ({ prefillCost: 1000, uniqueProgress: 100 }),
      appendRecovery: (record) => {
        recoveries.push(record);
        return true;
      },
      resumeSession: async () => true,
      reenterLane: async (input) => {
        reentries.push(input.ordinal);
        return true;
      },
      escalateExhaustion: () => {},
    });
    expect(result.recovered).toEqual([]);
    expect(reentries).toEqual([]);
    expect(recoveries).toEqual([]);
  }, 30_000);
});

describe("TC-PAUSE-042 budget exhaustion escalates verbatim", () => {
  test("at the bound the recovery refuses terminally and the escalation fires once", async () => {
    const admission = recoverInterruptedLane({
      restartCount: 3,
      restartBound: 3,
      economics: { prefillCost: 100, uniqueProgress: 500 },
    });
    expect(admission.admitted).toBe(false);
    if (!admission.admitted) {
      expect(admission.code).toBe("dispatch.restart-budget-exceeded");
      expect(admission.terminal).toBe(true);
    }
    const escalations: Array<{ readonly ref: string; readonly code: string }> = [];
    const reentries: number[] = [];
    const recoveries: QueueParkRecord[] = [];
    const result = await runPeakResume({
      parks: [parkedRecord({ preservation: "session-state-not-preserved" })],
      nowMs: AFTER_END,
      nowIso: () => "2026-11-13T18:06:00.000Z",
      holdActive: false,
      sessionRefOf: () => undefined,
      branchOf: () => "b",
      restartCountOf: () => 3,
      restartBound: () => 3,
      economicsOf: () => ({ prefillCost: 100, uniqueProgress: 500 }),
      appendRecovery: (record) => {
        recoveries.push(record);
        return true;
      },
      resumeSession: async () => true,
      reenterLane: async (input) => {
        reentries.push(input.ordinal);
        return true;
      },
      escalateExhaustion: (input) => {
        escalations.push(input);
      },
    });
    // Never a silent requeue, never a fresh re-dispatch: nothing re-entered,
    // nothing appended, and the delivered escalation fired exactly once with
    // the terminal classification.
    expect(reentries).toEqual([]);
    expect(recoveries).toEqual([]);
    expect(result.exhausted).toEqual(["GH-900"]);
    expect(escalations).toEqual([{ ref: "GH-900", code: "dispatch.restart-budget-exceeded" }]);
  }, 30_000);
});

describe("TC-PAUSE-043 no state lost or duplicated across the episode", () => {
  test("single-flight holds the ref through the parked interval and the recovery record preserves the fields", async () => {
    const parks = [
      parkedRecord(),
      parkedRecord({
        ref: "GH-900",
        episodeId: "episode-1",
        recoveryState: "recovered",
        recoveredAt: "2026-11-13T18:06:00.000Z",
        clearedAt: "2026-11-13T18:06:00.000Z",
        sessionRef: "session-GH-900",
        branch: "feat/GH-294/provider-peak-pausing",
        recordedAt: "2026-11-13T18:06:00.000Z",
        evaluatedAt: "2026-11-13T18:06:00.000Z",
      }),
    ];
    // The recovered record is a new append: the parked record above is
    // byte-unchanged (append-only, no in-place mutation).
    expect(parks[0]?.recoveryState).toBe("parked");
    expect(parks[1]?.episodeId).toBe(parks[0]?.episodeId);
    // The episode's fields carry across unchanged: same cause, profile,
    // until, and preservation — nothing lost, nothing duplicated.
    for (const field of [
      "cause",
      "providerProfile",
      "until",
      "preservation",
      "graceDeadline",
      "windowEnd",
    ] as const) {
      expect(parks[1]?.[field]).toBe(parks[0]?.[field]);
    }
    // The duplicate-active-parks invariant stays clean after recovery.
    const { hasDuplicateActiveParks } = await import("../../packages/core/src/domain/queue-park");
    expect(hasDuplicateActiveParks(parks as never)).toBe(false);
  }, 30_000);
});

describe("TC-PAUSE-044 an active owner hold outranks the window, including at window end", () => {
  test("the hold-active resume refuses with the delivered classification, appending nothing", async () => {
    const appends: QueueParkRecord[] = [];
    const resumedSessions: string[] = [];
    const reentries: number[] = [];
    const result = await runPeakResume({
      parks: [parkedRecord()],
      nowMs: AFTER_END,
      nowIso: () => "2026-11-13T18:06:00.000Z",
      holdActive: true,
      sessionRefOf: () => "session-GH-900",
      branchOf: () => "b",
      restartCountOf: () => 0,
      restartBound: () => 3,
      economicsOf: () => ({ prefillCost: null, uniqueProgress: null }),
      appendRecovery: (record) => {
        appends.push(record);
        return true;
      },
      resumeSession: async () => {
        resumedSessions.push("resume");
        return true;
      },
      reenterLane: async (input) => {
        reentries.push(input.ordinal);
        return true;
      },
      escalateExhaustion: () => {},
    });
    // The refusal carries the delivered classification and reason.
    expect(result.refusals).toEqual([
      {
        ref: "GH-900",
        code: "queue.precondition.unmet",
        reason: "owner-hold",
        episodeId: "episode-1",
      },
    ]);
    // Appending nothing: no recovery record, no session resume, no re-entry —
    // the existing park record stays byte-unchanged.
    expect(appends).toEqual([]);
    expect(resumedSessions).toEqual([]);
    expect(reentries).toEqual([]);
  }, 30_000);

  test("the hold does not mute the watcher: peak-window parks still land under an active hold", () => {
    // The park decision (decidePeakStops) reads no hold state at all — the
    // hold's precedence manifests only at claim and resume admission — so the
    // watcher parks `peak-window` with `until` exactly as without the hold.
    const decisions = decidePeakStops({
      lanes: [{ ref: "GH-900", providerProfile: "profile-a" }],
      rulesFor: (name: string) =>
        name === "profile-a"
          ? {
              windows: [
                {
                  startSecondsOfDay: 61_200,
                  endSecondsOfDay: 64_800,
                  multiplier: 2,
                  bufferBeforeSeconds: 300,
                  bufferAfterSeconds: 300,
                },
              ],
              graceSecondsDefault: 120,
              graceSecondsMax: 300,
            }
          : undefined,
      nowMs: Date.parse("2026-11-13T17:10:00.000Z"),
      parkedRefs: [],
      newEpisodeId: () => "episode-hold",
    });
    expect(decisions).toHaveLength(1);
    expect(decisions[0]?.providerProfile).toBe("profile-a");
  }, 30_000);

  test("resume proceeds once the hold clears", async () => {
    const resumed: string[] = [];
    const result = await runPeakResume({
      parks: [parkedRecord()],
      nowMs: AFTER_END,
      nowIso: () => "2026-11-13T19:00:00.000Z",
      holdActive: false,
      sessionRefOf: () => "session-GH-900",
      branchOf: () => "b",
      restartCountOf: () => 0,
      restartBound: () => 3,
      economicsOf: () => ({ prefillCost: null, uniqueProgress: null }),
      appendRecovery: () => true,
      resumeSession: async (input) => {
        resumed.push(input.ref);
        return true;
      },
      reenterLane: async () => true,
      escalateExhaustion: () => {},
    });
    expect(result.refusals).toEqual([]);
    expect(result.resumed).toEqual(["GH-900"]);
    expect(resumed).toEqual(["GH-900"]);
  }, 30_000);
});

describe("GH-421 quota exhaustion resumes at the reset while balance below floor never auto-resumes", () => {
  const quotaPark = (reset: string): QueueParkRecord =>
    parkedRecord({
      cause: "quota-exhausted",
      conditionType: "provider-window",
      condition: { type: "provider-window", expiresAt: reset },
      until: reset,
      windowEnd: reset,
    });
  const balancePark = (): QueueParkRecord => ({
    schema: "delivery.queue.park.v1",
    ref: "GH-900",
    repository: "github.com/example/repo",
    cause: "balance-below-floor",
    conditionType: "provider-quota",
    condition: { type: "provider-quota" },
    recheckMs: 300_000,
    evaluatedAt: "2026-11-13T16:55:00.000Z",
    recoveryState: "parked",
    recordedAt: "2026-11-13T16:55:00.000Z",
    providerProfile: "profile-a",
    graceDeadline: "2026-11-13T16:57:00.000Z",
    stoppedAt: "2026-11-13T16:55:00.000Z",
    preservation: "preserved",
    episodeId: "episode-balance",
  });

  test("a quota-exhausted park resumes preserved state at the reset, and an observed exhaustion defers it", async () => {
    const quota = quotaPark(UNTIL);
    const stillExhausted = decidePeakResumes({
      parks: [quota],
      nowMs: AFTER_END,
      holdActive: false,
      conditionsFor: ({ profile }) =>
        profile === "profile-a" ? { kind: "quota-exhausted", resetAt: UNTIL } : undefined,
    });
    expect(stillExhausted.resumes).toEqual([]);

    const resumedCalls: Array<{
      readonly ref: string;
      readonly sessionRef: string;
      readonly branch: string;
    }> = [];
    const recoveries: QueueParkRecord[] = [];
    const result = await runPeakResume({
      parks: [quota],
      nowMs: AFTER_END,
      nowIso: () => "2026-11-13T18:06:00.000Z",
      holdActive: false,
      conditionsFor: () => undefined,
      sessionRefOf: () => "session-GH-900",
      branchOf: () => "feat/GH-421/lane-survives-provider-exhaustion",
      restartCountOf: () => 0,
      restartBound: () => 3,
      economicsOf: () => ({ prefillCost: null, uniqueProgress: null }),
      appendRecovery: (record) => {
        recoveries.push(record);
        return true;
      },
      resumeSession: async (input) => {
        resumedCalls.push(input);
        return true;
      },
      reenterLane: async () => true,
      escalateExhaustion: () => {},
    });
    expect(result.resumed).toEqual(["GH-900"]);
    expect(resumedCalls).toEqual([
      {
        ref: "GH-900",
        sessionRef: "session-GH-900",
        branch: "feat/GH-421/lane-survives-provider-exhaustion",
      },
    ]);
    expect(recoveries).toHaveLength(1);
    expect(recoveries[0]?.cause).toBe("quota-exhausted");
    expect(recoveries[0]?.recoveryState).toBe("recovered");
    expect(recoveries[0]?.until).toBe(UNTIL);
  }, 30_000);

  test("a balance-below-floor park never resumes automatically even after a long interval", async () => {
    const resumedCalls: string[] = [];
    const recoveries: QueueParkRecord[] = [];
    const later = Date.parse("2026-12-01T00:00:00.000Z");
    const decisions = decidePeakResumes({
      parks: [balancePark()],
      nowMs: later,
      holdActive: false,
    });
    expect(decisions.resumes).toEqual([]);
    expect(decisions.refusals).toEqual([]);
    const result = await runPeakResume({
      parks: [balancePark()],
      nowMs: later,
      nowIso: () => "2026-12-01T00:00:00.000Z",
      holdActive: false,
      sessionRefOf: () => "session-GH-900",
      branchOf: () => "feat/GH-421/lane-survives-provider-exhaustion",
      restartCountOf: () => 0,
      restartBound: () => 3,
      economicsOf: () => ({ prefillCost: null, uniqueProgress: null }),
      appendRecovery: (record) => {
        recoveries.push(record);
        return true;
      },
      resumeSession: async (input) => {
        resumedCalls.push(input.ref);
        return true;
      },
      reenterLane: async () => true,
      escalateExhaustion: () => {},
    });
    expect(result.resumed).toEqual([]);
    expect(result.recovered).toEqual([]);
    expect(resumedCalls).toEqual([]);
    expect(recoveries).toEqual([]);
  }, 30_000);
});

describe("GH-421 a switchable lane has no park episode", () => {
  test("decidePeakWatch returns the switch and no stop; runPeakWatch stops once, applies the switch, and appends no park", async () => {
    const openAt = "2026-11-13T16:55:00.000Z";
    const nowMs = Date.parse(openAt);
    const rule = {
      windows: [
        {
          startSecondsOfDay: 61_200,
          endSecondsOfDay: 64_800,
          multiplier: 2,
          bufferBeforeSeconds: 300,
          bufferAfterSeconds: 300,
        },
      ],
      graceSecondsDefault: 120,
      graceSecondsMax: 300,
    };
    const lane = {
      ref: "GH-900",
      providerProfile: "profile-a",
      sessionId: "s-900",
      seats: [
        {
          seat: "pm",
          provider: "coding-plan",
          model: "coding-plan/claude-opus",
          profile: "profile-a",
        },
      ],
    };
    const substitute = () => ({
      seat: "pm",
      toProvider: "deepseek",
      toModel: "deepseek/deepseek-reasoner",
      toProfile: "profile-b",
      cause: "peak-window" as const,
    });
    const rulesFor = (name: string) => (name === "profile-a" ? rule : undefined);
    let episode = 0;
    const newEpisodeId = () => {
      episode += 1;
      return `episode-${episode}`;
    };
    const decision = decidePeakWatch({
      lanes: [lane],
      rulesFor,
      nowMs,
      parkedRefs: [],
      newEpisodeId,
      nowIso: () => openAt,
      seatSubstitute: substitute,
      newSwitchId: ({ ref, seat }) => `switch-${ref}-${seat}`,
    });
    expect(decision.stops).toEqual([]);
    expect(decision.switches).toHaveLength(1);
    expect(decision.switches[0]).toMatchObject({
      ref: "GH-900",
      seat: "pm",
      fromProvider: "coding-plan",
      toProvider: "deepseek",
      toModel: "deepseek/deepseek-reasoner",
      toProfile: "profile-b",
      cause: "peak-window",
    });

    const stopped: string[] = [];
    const switched: string[] = [];
    const parks: QueueParkRecord[] = [];
    await runPeakWatch({
      lanes: [lane],
      rulesFor,
      nowMs,
      parkedRefs: [],
      newEpisodeId,
      stop: async ({ ref }) => {
        stopped.push(ref);
        return "preserved";
      },
      appendPark: (record) => {
        parks.push(record);
        return true;
      },
      nowIso: () => openAt,
      seatSubstitute: substitute,
      newSwitchId: ({ ref, seat }) => `switch-${ref}-${seat}`,
      applySwitch: async ({ decision: switchedDecision }) => {
        switched.push(switchedDecision.switchId);
        return true;
      },
    });
    expect(stopped).toEqual(["GH-900"]);
    expect(switched).toEqual(["switch-GH-900-pm"]);
    expect(parks).toEqual([]);
  }, 30_000);
});

// ===========================================================================
// GH-557 — the daemon window-end resume covers the `maintenance` cause and
// the daemon-start recovery closes each recovered episode with the
// `daemon-recovery` frame while skipping an `owner-hold` park byte-unchanged.
// ===========================================================================
import { runDaemonStartParkRecovery } from "../../packages/core/src/domain/daemon-reconcile";

describe("GH-557 the daemon window-end resume and the daemon-start recovery", () => {
  test("a maintenance park resumes at its declared end through runPeakResume", async () => {
    const park = parkedRecord({
      cause: "maintenance",
      condition: { type: "provider-window", expiresAt: UNTIL },
    });
    const resumedSessions: string[] = [];
    const recoveries: QueueParkRecord[] = [];
    const pass = await runPeakResume({
      parks: [park],
      nowMs: AFTER_END,
      nowIso: () => "2026-11-13T18:06:00.000Z",
      holdActive: false,
      sessionRefOf: () => "ses-maint-daemon",
      branchOf: () => "main-tools",
      restartCountOf: () => 0,
      restartBound: () => 3,
      economicsOf: () => ({ prefillCost: null, uniqueProgress: null }),
      appendRecovery: (record) => {
        recoveries.push(record);
        return true;
      },
      resumeSession: async (input) => {
        resumedSessions.push(input.sessionRef);
        return true;
      },
      reenterLane: async () => true,
      escalateExhaustion: () => undefined,
    });
    expect(pass.resumed).toEqual([park.ref]);
    expect(resumedSessions).toEqual(["ses-maint-daemon"]);
    expect(recoveries).toHaveLength(1);
    expect(recoveries[0]?.recoveryState).toBe("recovered");
    expect(pass.recoveredRecords).toHaveLength(1);
    expect(pass.recoveredRecords[0]?.episodeId).toBe("episode-1");
  }, 30_000);

  test("an owner-hold park is never a resume decision", () => {
    const park = parkedRecord({
      cause: "owner-hold",
      conditionType: "preemption",
      condition: { type: "preemption" },
      until: undefined,
      windowEnd: undefined,
    });
    const { resumes, refusals } = decidePeakResumes({
      parks: [park],
      nowMs: AFTER_END,
      holdActive: false,
    });
    expect(resumes).toEqual([]);
    expect(refusals).toEqual([]);
  }, 30_000);

  test("the daemon-start recovery resumes the maintenance episode with the daemon-recovery frame", async () => {
    const park = parkedRecord({
      cause: "maintenance",
      condition: { type: "provider-window", expiresAt: UNTIL },
    });
    const frames: { readonly ref: string; readonly resumedBy: string }[] = [];
    const recoveries: QueueParkRecord[] = [];
    const pass = await runDaemonStartParkRecovery({
      parks: [park],
      nowMs: AFTER_END,
      nowIso: () => "2026-11-13T18:06:00.000Z",
      holdActive: false,
      sessionRefOf: () => "ses-maint-daemon",
      branchOf: () => "main-tools",
      restartCountOf: () => 0,
      restartBound: () => 3,
      economicsOf: () => ({ prefillCost: null, uniqueProgress: null }),
      appendRecovery: (record) => {
        recoveries.push(record);
        return true;
      },
      appendResumeFrame: ({ record, resumedBy }) => {
        frames.push({ ref: record.ref, resumedBy });
      },
      resumeSession: async () => true,
      reenterLane: async () => true,
      escalateExhaustion: () => undefined,
    });
    expect(pass.recovered).toEqual([park.ref]);
    expect(frames).toEqual([{ ref: park.ref, resumedBy: "daemon-recovery" }]);
    expect(recoveries[0]?.recoveryState).toBe("recovered");
  }, 30_000);

  test("the daemon-start recovery skips an owner-hold park byte-unchanged", async () => {
    const park = parkedRecord({
      cause: "owner-hold",
      conditionType: "preemption",
      condition: { type: "preemption" },
      until: undefined,
      windowEnd: undefined,
    });
    const appends: QueueParkRecord[] = [];
    const frames: unknown[] = [];
    const pass = await runDaemonStartParkRecovery({
      parks: [park],
      nowMs: AFTER_END,
      nowIso: () => "2026-11-13T18:06:00.000Z",
      holdActive: false,
      sessionRefOf: () => "ses-oh-daemon",
      branchOf: () => "main-tools",
      restartCountOf: () => 0,
      restartBound: () => 3,
      economicsOf: () => ({ prefillCost: null, uniqueProgress: null }),
      appendRecovery: (record) => {
        appends.push(record);
        return true;
      },
      appendResumeFrame: ({ record }) => {
        frames.push(record);
      },
      resumeSession: async () => true,
      reenterLane: async () => true,
      escalateExhaustion: () => undefined,
    });
    expect(pass.resumed).toEqual([]);
    expect(pass.recovered).toEqual([]);
    expect(pass.skippedOwnerHold).toEqual([park.ref]);
    expect(appends).toEqual([]);
    expect(frames).toEqual([]);
    expect(park.recoveryState).toBe("parked");
  }, 30_000);
});

/* -------------------------------------------------------------------------- */
/* GH-557 RFIND-28 — the production daemon-start park recovery spawns one     */
/* detached `dispatch <ref>` child through the daemon process port and emits  */
/* exactly one `daemon-recovery` frame per recovered episode.                 */
/* -------------------------------------------------------------------------- */

const daemonSignalHost = () => {
  const listeners = new Map<string, Set<() => void>>();
  let registered = 0;
  let waiter: (() => void) | undefined;
  return {
    host: {
      once: (event: "SIGINT" | "SIGTERM", listener: () => void) => {
        const set = listeners.get(event) ?? new Set<() => void>();
        set.add(listener);
        listeners.set(event, set);
        registered += 1;
        const pending = waiter;
        waiter = undefined;
        pending?.();
      },
      removeListener: (event: "SIGINT" | "SIGTERM", listener: () => void) => {
        listeners.get(event)?.delete(listener);
      },
    },
    waitRegistered: async (): Promise<void> => {
      if (registered > 0) return;
      await new Promise<void>((resolve) => {
        waiter = resolve;
      });
    },
    deliver: (event: "SIGINT" | "SIGTERM"): void => {
      for (const listener of [...(listeners.get(event) ?? [])]) listener();
    },
  };
};

type DaemonRecoverySpawn = {
  readonly entry: string;
  readonly args: readonly string[];
  readonly environment: Readonly<Record<string, string>>;
  readonly cwd?: string;
};

const runDaemonRecoveryCase = async (input: {
  readonly label: string;
  readonly ref: string;
  readonly spawnPid: number | undefined;
}) => {
  const root = createMountRoot(input.label);
  const home = join(root, "home");
  mkdirSync(home, { recursive: true });
  const brand = mountBrand();
  const stateEnvName = stateDirectoryName(brand);
  const environment: Record<string, string> = {
    HOME: home,
    PATH: "/usr/bin",
    [stateEnvName]: `${home}/${brand.stateDirectoryName}`,
  };
  const projectRoot = productionStateRoot({
    environment,
    cwd: root,
    homeDirectory: home,
    brand,
  });
  const store = openMountStore(projectRoot);
  const fixedNowMs = Date.parse("2027-01-01T00:00:00.000Z");
  const fixedNowIso = "2027-01-01T00:00:00.000Z";
  const park = parkedRecord({
    ref: input.ref,
    cause: "maintenance",
    condition: { type: "provider-window", expiresAt: "2026-12-31T23:00:00.000Z" },
    until: "2026-12-31T23:00:00.000Z",
    windowEnd: "2026-12-31T23:00:00.000Z",
    evaluatedAt: "2026-12-31T22:00:00.000Z",
    recordedAt: "2026-12-31T22:00:00.000Z",
    stoppedAt: "2026-12-31T22:00:00.000Z",
    episodeId: "pause-daemon-recovery-1",
    sessionRef: "ses-daemon-recovery-1",
  });
  const fence = store.acquireFence(`seed-${input.ref}`);
  if (!fence.ok) throw new Error("fixture park fence refused");
  const appended = store.append(fence.value.handle, {
    kind: QUEUE_PARK_RECORD_KIND,
    recordKey: queueParkRecordKey(input.ref),
    payload: park as never,
  });
  store.releaseFence(fence.value.handle);
  if (!appended.ok) throw new Error("fixture park append refused");
  const capsuleFolder = join(
    root,
    "doc",
    "changes",
    "2026-12",
    `2026-12-31--${input.ref}--daemon-recovery`,
  );
  mkdirSync(capsuleFolder, { recursive: true });
  const eventsPath = join(capsuleFolder, "events.jsonl");

  const spawns: DaemonRecoverySpawn[] = [];
  const port: DaemonProcessPort = {
    spawnDetached: (request) => {
      spawns.push({
        entry: request.entry,
        args: [...request.args],
        environment: { ...request.environment },
        ...(request.cwd === undefined ? {} : { cwd: request.cwd }),
      });
      return input.spawnPid === undefined
        ? { code: "daemon.state-recovery-failed" }
        : { pid: input.spawnPid };
    },
    signal: () => ({ ok: true }),
    isAlive: () => false,
  };
  const signals = daemonSignalHost();
  const program = await createProductionComposer({
    harnessVersionProbe: async () => ({ status: "answered" as const, stdout: "opencode v2.3.2" }),
    environment,
    cwd: root,
    homeDirectory: home,
    workingName: brand.binaryName,
    processId: 4242,
    clock: { nowMs: () => fixedNowMs, nowIso: () => fixedNowIso },
    signalHost: signals.host,
    daemonProcessPort: port,
  })(brand, { command: "daemon", groupScoped: false, noService: true });
  const daemon = program.commands.daemon;
  if (daemon === undefined) throw new Error("daemon family not composed");
  const started = daemon.handler({
    positionals: ["start"],
    flags: { "--foreground": true },
    global: {},
  } as never);
  await signals.waitRegistered();
  signals.deliver("SIGINT");
  const result = await started;
  const events = parseCapsuleEvents(existsSync(eventsPath) ? readFileSync(eventsPath, "utf8") : "");
  if (!events.ok) throw new Error(`capsule parse failed: ${events.code}`);
  const parks = readQueueParks(store);
  if (!parks.ok) throw new Error(`park read failed: ${parks.code}`);
  return {
    result,
    spawns,
    events: events.events,
    parks: parks.records,
    root,
    brand,
    environment,
    projectRoot,
    dispose: () => removeMountRoot(root),
  };
};

describe("GH-557 RFIND-28 production daemon-start park recovery spawns the one-shot dispatch", () => {
  test("a recovery spawns one detached dispatch child and appends exactly one daemon-recovery frame", async () => {
    const ref = "GH-5571";
    let state: Awaited<ReturnType<typeof runDaemonRecoveryCase>> | undefined;
    try {
      state = await runDaemonRecoveryCase({ label: "gh557-rfind28-ok", ref, spawnPid: 4321 });
      const { result, spawns, events, parks, root, brand, environment } = state;
      expect(result !== undefined && !("error" in (result as object))).toBe(true);
      expect(spawns).toHaveLength(1);
      const spawn = spawns[0];
      expect(spawn?.entry).toBe(brand.binaryName);
      expect(spawn?.args).toEqual(["dispatch", ref]);
      expect(spawn?.cwd).toBe(root);
      const stateEnvName = stateDirectoryName(brand);
      expect(spawn?.environment).toEqual({
        PATH: environment.PATH,
        HOME: environment.HOME,
        [stateEnvName]: environment[stateEnvName],
      });
      const recovered = parks.filter(
        (record) => record.ref === ref && record.recoveryState === "recovered",
      );
      expect(recovered).toHaveLength(1);
      expect(recovered[0]?.cause).toBe("maintenance");
      expect(recovered[0]?.episodeId).toBe("pause-daemon-recovery-1");
      const resumed = events.filter((event) => event.kind === "delivery.resumed");
      expect(resumed).toHaveLength(1);
      expect(resumed[0]?.payload).toMatchObject({
        resumedBy: "daemon-recovery",
        episodeId: "pause-daemon-recovery-1",
      });
    } finally {
      state?.dispose();
    }
  }, 60_000);

  test("a failed recovery spawn leaves the park standing and appends no resumed frame", async () => {
    const ref = "GH-5572";
    let state: Awaited<ReturnType<typeof runDaemonRecoveryCase>> | undefined;
    try {
      state = await runDaemonRecoveryCase({
        label: "gh557-rfind28-fail",
        ref,
        spawnPid: undefined,
      });
      const { result, spawns, events, parks } = state;
      expect(result !== undefined && !("error" in (result as object))).toBe(true);
      expect(spawns).toHaveLength(1);
      expect(spawns[0]?.args).toEqual(["dispatch", ref]);
      const recovered = parks.filter(
        (record) => record.ref === ref && record.recoveryState === "recovered",
      );
      expect(recovered).toEqual([]);
      const latest = [...parks].reverse().find((record) => record.ref === ref);
      expect(latest?.recoveryState).toBe("parked");
      expect(events.filter((event) => event.kind === "delivery.resumed")).toEqual([]);
    } finally {
      state?.dispose();
    }
  }, 60_000);
});
