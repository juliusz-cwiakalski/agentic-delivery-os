/**
 * The lane supervision cycle (GH-238 F-9; DEC-1, DEC-13, DEC-16; C-1; DM-3,
 * DM-16).
 *
 * Compute the next action through an injected scheduling seam, claim the lease
 * through the delivered fenced claim port, ask the injected executor to start,
 * record one `daemon.lane` delivering record, observe, and release or park. The
 * daemon performs no delivery work in-process: no phase run, no commit, no gate.
 * A missing executor is the declared `supervise-only` mode.
 */
import type {
  DaemonLaneRecord,
  DaemonResumeIntent,
  DispatchSeatSwitch,
  LaneCollectOutcome,
  LaneExecutorPort,
  LaneHandle,
  LaneObservation,
  ProviderZoneFacts,
  QueueParkRecord,
  StateStorePort,
} from "#contracts";
import { classifyLaneProgress, nextSpawnOrdinal, shapeDaemonLane } from "../domain/daemon-lane.js";
import {
  appendBoundedSeatSwitch,
  type PeakConditionLookup,
  type PeakRulesLookup,
  type PeakSeatSubstituteSeam,
  type PeakSeatSwitchDecision,
  type PeakWatchLane,
  type PeakWatchSeatBinding,
  reconcileSeatSwitches,
  runPeakResume,
  runPeakWatch,
} from "../domain/daemon-peak-pause.js";
import { appendDaemonLane, readDaemonLanes } from "./daemon.js";
import type { DispatchNomination, DispatchNominationRefusal } from "./dispatch.js";

export type SupervisionAction = {
  readonly ref: string;
  readonly repository: string;
  readonly weightClass: string;
  readonly phaseId?: string;
};

export type SupervisionPorts = {
  readonly executor: LaneExecutorPort;
  readonly nextAction: () => SupervisionAction | undefined;
  /**
   * The nomination gate (GH-294 F-1, TDR-0028 D3): the claim path's first
   * admission predicate, running before the lease claim and identical to the
   * one-shot path's refusal identities. Absent keeps the delivered behavior.
   */
  readonly nominate?: (
    action: SupervisionAction,
  ) => DispatchNomination | Promise<DispatchNomination>;
  /**
   * The profile-window watch ports (GH-294 F-3): the parked-peak read, the
   * parsed rule lookup, the cooperative stop seam, and the park append. The
   * watch runs once per supervision cycle over every in-flight lane, before
   * the action handling. Absent keeps the delivered behavior (no watch).
   */
  readonly peakPause?: {
    /** Refs holding an active `peak-window` park (read-time expiry already applied by the caller). */
    readonly parkedRefs: () => readonly string[];
    readonly rulesFor: PeakRulesLookup;
    /** Bind the zone port to one declared zone (GH-350); UTC needs no port. */
    readonly zoneFactsFor: (zone: string) => ProviderZoneFacts | undefined;
    readonly nowMs: () => number;
    readonly nowIso: () => string;
    readonly stop: (input: {
      readonly ref: string;
      readonly sessionId?: string;
      readonly graceDeadline: string;
    }) => Promise<"preserved" | "session-state-not-preserved">;
    readonly appendPark: (record: QueueParkRecord) => boolean;
    readonly newEpisodeId: () => string;
    readonly repository?: string;
    /** GH-421: the lane's seat bindings for the shared switch-or-park decision layer. */
    readonly seatsForProfile?: (profile: string | undefined) => readonly PeakWatchSeatBinding[];
    readonly providersForProfile?: (profile: string | undefined) => readonly string[] | undefined;
    /** GH-421: the pure seat-substitution seam injected from the app layer. */
    readonly seatSubstitute?: PeakSeatSubstituteSeam;
    /** GH-421: the pure condition-observation seam (quota-exhausted / balance-below-floor). */
    readonly conditionsFor?: PeakConditionLookup;
    readonly newSwitchId?: (input: { readonly ref: string; readonly seat: string }) => string;
    readonly availabilityFor?: (
      profile: string | undefined,
      provider: string,
    ) => boolean | undefined;
    /** GH-421: optional restart callback after a confirmed switch; the lane record always records it. */
    readonly applySeatSwitch?: (input: {
      readonly decision: PeakSeatSwitchDecision;
      readonly lane: PeakWatchLane;
    }) => boolean | Promise<boolean>;
    /**
     * The window-end resume half (GH-294 F-5): the latest peak-window park
     * records (read-time expiry already applied by the caller), the owner-hold
     * gate, and the delivered resume seams. Absent keeps the park-only watch.
     */
    readonly expiredPeakParks?: () => readonly QueueParkRecord[];
    readonly holdActive?: () => boolean;
    readonly sessionRefOf?: (ref: string) => string | undefined;
    readonly branchOf?: () => string;
    readonly restartCountOf?: (ref: string) => number;
    readonly restartBound?: () => number;
    readonly economicsOf?: (ref: string) => {
      readonly prefillCost: number | null;
      readonly uniqueProgress: number | null;
    };
    readonly appendRecovery?: (record: QueueParkRecord) => boolean;
    /**
     * GH-557 AC-04/AC-06: the pause-episode close-frame producer. Each episode
     * the window-end resume recovers closes with exactly one `delivery.resumed`
     * frame (`resumedBy: window-end`); absent keeps the recovery append only.
     */
    readonly appendResumeFrame?: (input: {
      readonly record: QueueParkRecord;
      readonly resumedBy: "window-end";
    }) => void;
    readonly resumeSession?: (input: {
      readonly ref: string;
      readonly sessionRef: string;
      readonly branch: string;
    }) => Promise<boolean>;
    readonly reenterLane?: (input: {
      readonly ref: string;
      readonly ordinal: number;
    }) => Promise<boolean>;
    readonly escalateExhaustion?: (input: { readonly ref: string; readonly code: string }) => void;
  };
  readonly claim: (
    action: SupervisionAction,
  ) =>
    | { readonly ok: true; readonly leaseId: string }
    | { readonly ok: false; readonly code: string; readonly holder?: string };
  readonly release: (
    action: SupervisionAction,
    cause: "completed" | "failed" | "preempted",
  ) => boolean;
  readonly nowIso: () => string;
  /**
   * GH-417 AC-09: the launcher identity source recorded on each launched lane.
   * Absent keeps pre-change lane records without an execution identity.
   */
  readonly launchIdentity?: {
    readonly newLaunchToken?: () => string;
    readonly root?: string;
    readonly processStartTimeMs?: (pid: number) => number | undefined;
  };
  /**
   * The delivered restart-admission/economics seam for a corroborated stall.
   * Absent means the cycle reports `restart-admission-unavailable` instead of
   * silently marking the lane failed.
   */
  readonly admitRestart?: (input: {
    readonly action: SupervisionAction;
    readonly lane: DaemonLaneRecord;
  }) => StallRestartAdmission | Promise<StallRestartAdmission>;
  /**
   * The delivery-verdict collection seam (GH-239 F-10): the cycle hands the
   * collected evidence to the owner's producer after `collect`, before the
   * terminal lane record. Absent means no owner verdict is produced.
   */
  readonly onCollected?: (input: {
    readonly action: SupervisionAction;
    readonly lane: DaemonLaneRecord;
    readonly handle: LaneHandle;
    readonly observation: LaneObservation;
    readonly collected: LaneCollectOutcome;
  }) => void | Promise<void>;
};

export type StallRestartAdmission =
  | { readonly outcome: "admitted"; readonly ordinal: number }
  | { readonly outcome: "refused"; readonly code: string }
  | { readonly outcome: "unevaluable"; readonly code: string };

export type SupervisionResult =
  | { readonly mode: "supervise-only"; readonly action?: SupervisionAction }
  | { readonly mode: "idle" }
  | {
      readonly mode: "spawned";
      readonly action: SupervisionAction;
      readonly lane: DaemonLaneRecord;
      readonly observation: LaneObservation;
    }
  | {
      readonly mode: "completed" | "stalled";
      readonly action: SupervisionAction;
      readonly lane: DaemonLaneRecord;
      readonly admission?: StallRestartAdmission;
    }
  | {
      readonly mode: "claim-refused";
      readonly code: string;
      /** The live lease's holder on a `queue.single-flight` refusal (TDR-0027). */
      readonly holder?: string;
    }
  | { readonly mode: "executor-refused"; readonly action: SupervisionAction }
  | {
      readonly mode: "nomination-refused";
      /** The resolve identity carried for the no-nomination shape (TDR-0028 D2). */
      readonly code: DispatchNominationRefusal["code"];
      readonly summary?: string;
    };

export type SupervisionInput = {
  readonly store: StateStorePort;
  readonly fenceToken: string;
  readonly ports: SupervisionPorts;
};

const latestLaneFor = (store: StateStorePort, ref: string): DaemonLaneRecord | undefined => {
  const read = readDaemonLanes(store);
  if (!read.ok) return undefined;
  return [...read.records].reverse().find((lane) => lane.ref === ref);
};

export const runSupervisionCycle = async (input: SupervisionInput): Promise<SupervisionResult> => {
  // Profile-window watch (GH-294 F-3): every cycle observes the declared
  // windows over the in-flight lanes' recorded nominations, before the action
  // handling, so a lane is stopped and parked within the observation cycle
  // (NFR-2). Absent ports keep the delivered behavior.
  if (input.ports.peakPause !== undefined) {
    const lanes = readDaemonLanes(input.store);
    if (lanes.ok) {
      const latest = new Map<string, DaemonLaneRecord>();
      for (const record of lanes.records) latest.set(record.ref, record);
      const peak = input.ports.peakPause;
      const inFlight = [...latest.values()]
        .filter((record) => record.state === "delivering")
        .map((record): PeakWatchLane => {
          const seats = peak.seatsForProfile?.(record.providerProfile);
          const providers = peak.providersForProfile?.(record.providerProfile);
          return {
            ref: record.ref,
            ...(record.providerProfile === undefined
              ? {}
              : { providerProfile: record.providerProfile }),
            ...(record.sessionId === undefined ? {} : { sessionId: record.sessionId }),
            ...(seats === undefined ? {} : { seats }),
            ...(providers === undefined ? {} : { providers }),
            ...(record.seatSwitches === undefined ? {} : { seatSwitches: record.seatSwitches }),
          };
        });
      await runPeakWatch({
        lanes: inFlight,
        rulesFor: peak.rulesFor,
        zoneFactsFor: peak.zoneFactsFor,
        nowMs: peak.nowMs(),
        parkedRefs: peak.parkedRefs(),
        newEpisodeId: peak.newEpisodeId,
        stop: peak.stop,
        appendPark: peak.appendPark,
        nowIso: peak.nowIso,
        ...(peak.repository === undefined ? {} : { repository: peak.repository }),
        ...(peak.seatSubstitute === undefined ? {} : { seatSubstitute: peak.seatSubstitute }),
        ...(peak.conditionsFor === undefined ? {} : { conditionsFor: peak.conditionsFor }),
        ...(peak.newSwitchId === undefined ? {} : { newSwitchId: peak.newSwitchId }),
        applySwitch: async ({ decision, lane }) => {
          const previous = latestLaneFor(input.store, decision.ref);
          if (previous === undefined) return false;
          const entry: DispatchSeatSwitch = {
            switchId: decision.switchId,
            seat: decision.seat,
            fromProvider: decision.fromProvider,
            ...(decision.fromModel === undefined ? {} : { fromModel: decision.fromModel }),
            ...(decision.fromProfile === undefined ? {} : { fromProfile: decision.fromProfile }),
            toProvider: decision.toProvider,
            toModel: decision.toModel,
            toProfile: decision.toProfile,
            cause: decision.cause,
            switchedAt: decision.switchedAt,
          };
          const seatSwitches = appendBoundedSeatSwitch(previous.seatSwitches ?? [], entry);
          const updated = shapeDaemonLane({
            ...previous,
            state: "delivering",
            seatSwitches,
            recordedAt: peak.nowIso(),
          });
          appendDaemonLane(input.store, input.fenceToken, updated);
          if (peak.applySeatSwitch !== undefined) {
            await peak.applySeatSwitch({ decision, lane });
          }
          return true;
        },
      });
      // Window-end resume (GH-294 F-5): every expired peak-window episode
      // resumes through its delivered route in the same observation, guarded
      // by the owner-hold gate (DEC-8/DEC-12). Absent half-ports keep the
      // park-only watch.
      if (
        peak.expiredPeakParks !== undefined &&
        peak.holdActive !== undefined &&
        peak.appendRecovery !== undefined &&
        peak.resumeSession !== undefined &&
        peak.reenterLane !== undefined &&
        peak.escalateExhaustion !== undefined &&
        peak.sessionRefOf !== undefined &&
        peak.branchOf !== undefined &&
        peak.restartCountOf !== undefined &&
        peak.restartBound !== undefined &&
        peak.economicsOf !== undefined
      ) {
        const resumePass = await runPeakResume({
          parks: peak.expiredPeakParks(),
          nowMs: peak.nowMs(),
          nowIso: peak.nowIso,
          holdActive: peak.holdActive(),
          ...(peak.conditionsFor === undefined ? {} : { conditionsFor: peak.conditionsFor }),
          sessionRefOf: peak.sessionRefOf,
          branchOf: peak.branchOf,
          restartCountOf: peak.restartCountOf,
          restartBound: peak.restartBound,
          economicsOf: peak.economicsOf,
          appendRecovery: peak.appendRecovery,
          resumeSession: peak.resumeSession,
          reenterLane: peak.reenterLane,
          escalateExhaustion: peak.escalateExhaustion,
        });
        for (const record of resumePass.recoveredRecords) {
          peak.appendResumeFrame?.({ record, resumedBy: "window-end" });
        }
      }
    }
  }
  const availability = input.ports.executor.availability();
  if (!availability.available) {
    const pending = input.ports.nextAction();
    return pending === undefined
      ? { mode: "supervise-only" }
      : { mode: "supervise-only", action: pending };
  }
  const action = input.ports.nextAction();
  if (action === undefined) return { mode: "idle" };
  // Nomination gate (GH-294, TDR-0028 D3): before the lease claim, with the
  // same resolve identities and recordless discipline as the one-shot path —
  // no lease, lane, or attempt record, no event, no executor start.
  let nominatedProfile: string | undefined;
  if (input.ports.nominate !== undefined) {
    const nominated = await input.ports.nominate(action);
    if (!nominated.ok) {
      return {
        mode: "nomination-refused",
        code: nominated.refusal.code,
        ...(nominated.refusal.summary === undefined ? {} : { summary: nominated.refusal.summary }),
      };
    }
    nominatedProfile = nominated.profile;
  }
  const claimed = input.ports.claim(action);
  if (!claimed.ok) {
    return {
      mode: "claim-refused",
      code: claimed.code,
      ...(claimed.holder === undefined ? {} : { holder: claimed.holder }),
    };
  }
  const started = await input.ports.executor.start({
    ref: action.ref,
    repository: action.repository,
    ...(action.phaseId === undefined ? {} : { phaseId: action.phaseId }),
    weightClass: action.weightClass,
  });
  if (started === undefined) {
    input.ports.release(action, "failed");
    return { mode: "executor-refused", action };
  }
  const previous = latestLaneFor(input.store, action.ref);
  const nowIso = input.ports.nowIso();
  const spawnOrdinal = nextSpawnOrdinal(previous);
  const launchIdentityPort = input.ports.launchIdentity;
  const startMs =
    started.processId === undefined
      ? undefined
      : launchIdentityPort?.processStartTimeMs?.(started.processId);
  const executionIdentity: DaemonLaneRecord["executionIdentity"] =
    launchIdentityPort === undefined
      ? undefined
      : {
          launchToken:
            launchIdentityPort.newLaunchToken?.() ??
            `launch-${action.ref}-${String(spawnOrdinal)}-${nowIso}`,
          ...(started.processId === undefined ? {} : { processGroupId: started.processId }),
          ...(startMs === undefined ? {} : { leaderProcessStartMs: startMs }),
          ...(launchIdentityPort.root === undefined ? {} : { root: launchIdentityPort.root }),
        };
  let carriedSeatSwitches: readonly DispatchSeatSwitch[] | undefined = previous?.seatSwitches;
  const peakPorts = input.ports.peakPause;
  if (peakPorts !== undefined && carriedSeatSwitches !== undefined) {
    const reconciled = reconcileSeatSwitches({
      lane: {
        ref: previous?.ref ?? action.ref,
        ...(previous?.providerProfile === undefined
          ? {}
          : { providerProfile: previous.providerProfile }),
        seatSwitches: carriedSeatSwitches,
      },
      rulesFor: peakPorts.rulesFor,
      ...(peakPorts.zoneFactsFor === undefined ? {} : { zoneFactsFor: peakPorts.zoneFactsFor }),
      nowMs: peakPorts.nowMs(),
      nowIso: peakPorts.nowIso,
      ...(peakPorts.availabilityFor === undefined
        ? {}
        : { availabilityFor: peakPorts.availabilityFor }),
    });
    if (reconciled !== carriedSeatSwitches) carriedSeatSwitches = reconciled;
  }
  const delivering = shapeDaemonLane({
    ref: action.ref,
    state: "delivering",
    harnessKind: started.harnessKind,
    sessionId: started.sessionId,
    ...(started.processId === undefined ? {} : { processId: started.processId }),
    ...(previous?.ledgerPosition === undefined ? {} : { ledgerPosition: previous.ledgerPosition }),
    spawnOrdinal,
    ...(previous?.resumeIntent === undefined ? {} : { resumeIntent: previous.resumeIntent }),
    ...(previous?.providerProfile !== undefined
      ? { providerProfile: previous.providerProfile }
      : nominatedProfile === undefined
        ? {}
        : { providerProfile: nominatedProfile }),
    ...(executionIdentity === undefined ? {} : { executionIdentity }),
    seatSwitches: carriedSeatSwitches ?? [],
    recordedAt: nowIso,
  });
  const recorded = appendDaemonLane(input.store, input.fenceToken, delivering);
  if (!recorded.ok) return { mode: "executor-refused", action };

  const observation = await input.ports.executor.observe(started);
  const progress = classifyLaneProgress({
    tokenDelta: observation.progress === "progressing" ? 1 : 0,
    traffic: observation.progress === "progressing" ? 1 : 0,
    corroborated: observation.progress === "stalled",
  });
  const livenessLane = shapeDaemonLane({
    ...delivering,
    liveness: progress,
    observedAt: nowIso,
    recordedAt: nowIso,
  });
  appendDaemonLane(input.store, input.fenceToken, livenessLane);

  if (progress === "stalled") {
    const admission =
      input.ports.admitRestart === undefined
        ? { outcome: "unevaluable" as const, code: "restart-admission-unavailable" }
        : await input.ports.admitRestart({ action, lane: livenessLane });
    input.ports.release(action, "failed");
    const failed = shapeDaemonLane({
      ...livenessLane,
      state: "failed",
      liveness: "stalled",
      recordedAt: nowIso,
    });
    appendDaemonLane(input.store, input.fenceToken, failed);
    return { mode: "stalled", action, lane: failed, admission };
  }
  if (observation.done) {
    const collected = await input.ports.executor.collect(started);
    if (input.ports.onCollected !== undefined) {
      await input.ports.onCollected({
        action,
        lane: livenessLane,
        handle: started,
        observation,
        collected,
      });
    }
    if (delivering.resumeIntent !== undefined) {
      await input.ports.executor.resume({
        handle: started,
        mode: delivering.resumeIntent.mode,
        questionId: delivering.resumeIntent.questionId,
      });
    }
    const completed = shapeDaemonLane({
      ...livenessLane,
      state: collected.ok ? "completed" : "failed",
      recordedAt: nowIso,
    });
    appendDaemonLane(input.store, input.fenceToken, completed);
    input.ports.release(action, collected.ok ? "completed" : "failed");
    return { mode: "completed", action, lane: completed };
  }
  return { mode: "spawned", action, lane: livenessLane, observation };
};

/** Attach a pending blocker-answer resume intent to an existing lane record. */
export const recordResumeIntent = (
  input: {
    readonly store: StateStorePort;
    readonly fenceToken: string;
    readonly nowIso: () => string;
  },
  lane: DaemonLaneRecord,
  resumeIntent: DaemonResumeIntent,
): DaemonLaneRecord | undefined => {
  const record = shapeDaemonLane({
    ...lane,
    resumeIntent,
    recordedAt: input.nowIso(),
  });
  const appended = appendDaemonLane(input.store, input.fenceToken, record);
  return appended.ok ? record : undefined;
};

/** The supervise-only degradation marker, exported for composition. */
export const SUPERVISE_ONLY_DEGRADATION = "lane-executor-unavailable" as const;

/** A helper the composition uses to derive the injected handle type. */
export type SupervisionHandle = LaneHandle;
