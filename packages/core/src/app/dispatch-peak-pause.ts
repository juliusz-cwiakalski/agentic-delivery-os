/**
 * The dispatch-owned profile-window watch (GH-413 F-1..F-4, F-11; DEC-3,
 * DEC-5, DEC-11, DEC-13, DEC-20; TDR-0077).
 *
 * One-shot, per-observation orchestration over the delivered decision layer:
 * `decidePeakStops` decides whether the nominated profile's first open window
 * starts an episode, `runPeakWatch` writes the complete watcher-shaped park
 * frame, and the resume half re-uses the delivered preservation routing. This
 * module derives no window rule of its own: the rules, the zone facts, and the
 * clock are injected, so the dispatch watch and the daemon watch take the same
 * decision for the same profile and instant.
 */
import type {
  DispatchSeatSwitch,
  HarnessSessionHandle,
  ProviderProfilePeakRules,
  QueueParkPreservation,
  QueueParkRecord,
} from "#contracts";
import {
  decidePeakStops,
  decidePeakWatch,
  type PeakConditionLookup,
  type PeakRulesLookup,
  type PeakSeatSubstituteSeam,
  type PeakSeatSwitchDecision,
  type PeakWatchSeatBinding,
  type PeakZoneFactsFor,
  peakWindowOpenAt,
  recoverInterruptedLane,
  runPeakWatch,
} from "../domain/daemon-peak-pause.js";
import { admitDispatchRestart } from "../domain/dispatch-resume.js";

/** The latest standing peak-window park for a reference, whatever its cause state. */
export const standingPeakPark = (
  parks: readonly QueueParkRecord[],
  ref: string,
): QueueParkRecord | undefined => {
  for (let index = parks.length - 1; index >= 0; index -= 1) {
    const park = parks[index];
    if (
      park === undefined ||
      park.ref !== ref ||
      (park.cause !== "peak-window" &&
        park.cause !== "quota-exhausted" &&
        park.cause !== "balance-below-floor" &&
        // GH-557 AC-04: a `maintenance` park rides the delivered window-end
        // resume routing at its declared end, so it occupies the reference the
        // same way a peak park does. An `owner-hold` park stays outside: only
        // the operator's explicit resume closes one.
        park.cause !== "maintenance")
    ) {
      continue;
    }
    // Occupancy (DEC-23): a `parked` or `clear-observed` record still occupies
    // the reference; only a recovered or released record clears it.
    if (park.recoveryState === "parked" || park.recoveryState === "clear-observed") return park;
    return undefined;
  }
  return undefined;
};

/** One observation's outcome for the dispatch-owned watch. */
export type DispatchPeakObservation =
  | { readonly outcome: "none" }
  | { readonly outcome: "already-parked" }
  /**
   * A stop that did not happen — an accepted-by-none stop, a failed signal, or
   * an absent terminate capability. It is not an episode, so it parks nothing.
   */
  | { readonly outcome: "unconfirmed" }
  | { readonly outcome: "parked"; readonly park: QueueParkRecord }
  | {
      readonly outcome: "switched";
      readonly switches: readonly PeakSeatSwitchDecision[];
      /** Present only when the affected running seat's session was stopped. */
      readonly preservation?: QueueParkPreservation;
    }
  | { readonly outcome: "refused"; readonly code: string };

/**
 * The closed stop answer the park seam consumes (GH-495 DEC-05).
 *
 * It separates a session that was already gone from a stop that did not
 * happen: `session-state-not-preserved` and `preserved` are stops that ran, an
 * absent session is nothing to signal (the session already ended, and its
 * collection already failed), and `confirmed: false` is a stop that was not
 * issued — a target set that existed but accepted no signal, a failed
 * collection of the targets, or a harness without the capability. An absent
 * session is never collapsed into `confirmed: false`: it parks the lane, while
 * an unconfirmed stop parks nothing.
 */
export type DispatchPeakStopAnswer =
  | QueueParkPreservation
  | { readonly confirmed: false }
  | { readonly absent: true };

/**
 * Observe one lane at one instant (F-1, F-3, AC-F1-1, AC-F3-1, AC-F3-3):
 *
 * - a standing peak-window park is occupancy, so no second stop is decided;
 * - otherwise the delivered `decidePeakStops` decides on the single lane;
 * - a stop carries the composed grace (the smallest of the remaining profile
 *   grace, the delivered kill grace, and the time to the effective window end)
 *   to the one delivered terminate seam;
 * - a stop answer that reports an absent session is the window's park — the
 *   session was already gone, so the episode is recorded with
 *   `session-state-not-preserved` and no failed attempt — while an unconfirmed
 *   stop parks nothing and keeps observing;
 * - `runPeakWatch` appends the complete watcher-shaped park frame so the
 *   delivered projection emits exactly one `stop`, one `parked`, and one
 *   `park-edge`.
 */
export const observeDispatchPeak = async (input: {
  readonly ref: string;
  readonly handle?: HarnessSessionHandle;
  readonly sessionId?: string;
  readonly providerProfile?: string;
  readonly repository?: string;
  readonly seats?: readonly PeakWatchSeatBinding[];
  /** The seat the running session is bound to; absent keeps the single-seat behaviour. */
  readonly runningSeat?: string;
  readonly providers?: readonly string[];
  readonly seatSwitches?: readonly DispatchSeatSwitch[];
  readonly seatSubstitute?: PeakSeatSubstituteSeam;
  readonly conditionsFor?: PeakConditionLookup;
  readonly newSwitchId?: (input: { readonly ref: string; readonly seat: string }) => string;
  readonly rulesFor: PeakRulesLookup;
  readonly zoneFactsFor?: PeakZoneFactsFor;
  readonly nowMs: number;
  readonly nowIso: () => string;
  readonly killGraceMs: number;
  readonly parks: () => readonly QueueParkRecord[];
  readonly newEpisodeId: () => string;
  readonly stop: (input: {
    readonly handle?: HarnessSessionHandle;
    readonly sessionId?: string;
    readonly graceMs: number;
  }) => Promise<DispatchPeakStopAnswer>;
  readonly appendPark: (record: QueueParkRecord) => boolean;
}): Promise<DispatchPeakObservation> => {
  if (standingPeakPark(input.parks(), input.ref) !== undefined) {
    return { outcome: "already-parked" };
  }
  const lane = {
    ref: input.ref,
    ...(input.sessionId === undefined ? {} : { sessionId: input.sessionId }),
    ...(input.providerProfile === undefined ? {} : { providerProfile: input.providerProfile }),
    ...(input.seats === undefined ? {} : { seats: input.seats }),
    ...(input.runningSeat === undefined ? {} : { sessionSeat: input.runningSeat }),
    ...(input.providers === undefined ? {} : { providers: input.providers }),
    ...(input.seatSwitches === undefined ? {} : { seatSwitches: input.seatSwitches }),
  };
  const watchActions =
    input.seatSubstitute === undefined && input.conditionsFor === undefined
      ? undefined
      : decidePeakWatch({
          lanes: [lane],
          rulesFor: input.rulesFor,
          ...(input.zoneFactsFor === undefined ? {} : { zoneFactsFor: input.zoneFactsFor }),
          nowMs: input.nowMs,
          parkedRefs: [],
          newEpisodeId: input.newEpisodeId,
          ...(input.seatSubstitute === undefined ? {} : { seatSubstitute: input.seatSubstitute }),
          ...(input.conditionsFor === undefined ? {} : { conditionsFor: input.conditionsFor }),
          nowIso: input.nowIso,
          ...(input.newSwitchId === undefined ? {} : { newSwitchId: input.newSwitchId }),
        });
  const graceFor = (graceDeadline: string, windowEnd: string): number => {
    const remainingProfileGraceMs = Date.parse(graceDeadline) - input.nowMs;
    const timeToWindowEndMs =
      windowEnd.length === 0 ? Number.POSITIVE_INFINITY : Date.parse(windowEnd) - input.nowMs;
    return Math.max(0, Math.min(remainingProfileGraceMs, input.killGraceMs, timeToWindowEndMs));
  };
  const switches = watchActions?.switches ?? [];
  if (switches.length > 0) {
    const runningSwitch =
      input.runningSeat === undefined
        ? switches[0]
        : switches.find((decision) => decision.seat === input.runningSeat);
    if (runningSwitch === undefined) {
      // The affected seats are not the running session's seat: bind them for
      // later spawns and leave the healthy session running.
      return { outcome: "switched", switches };
    }
    const graceMs = graceFor(runningSwitch.graceDeadline, runningSwitch.windowEnd);
    let answer: DispatchPeakStopAnswer;
    try {
      answer = await input.stop({
        ...(input.handle === undefined ? {} : { handle: input.handle }),
        ...(runningSwitch.sessionId === undefined ? {} : { sessionId: runningSwitch.sessionId }),
        graceMs,
      });
    } catch {
      return { outcome: "refused", code: "dispatch.state-unverified" };
    }
    const preservation: QueueParkPreservation | undefined =
      typeof answer === "string"
        ? answer
        : "absent" in answer && answer.absent === true
          ? "session-state-not-preserved"
          : undefined;
    if (preservation === undefined) return { outcome: "unconfirmed" };
    return { outcome: "switched", switches, preservation };
  }
  const rawDecision =
    watchActions === undefined
      ? decidePeakStops({
          lanes: [lane],
          rulesFor: input.rulesFor,
          ...(input.zoneFactsFor === undefined ? {} : { zoneFactsFor: input.zoneFactsFor }),
          nowMs: input.nowMs,
          parkedRefs: [],
          newEpisodeId: input.newEpisodeId,
        })[0]
      : watchActions.stops.find(
          (candidate) =>
            input.runningSeat === undefined ||
            candidate.seat === undefined ||
            candidate.seat === input.runningSeat,
        );
  const decision = rawDecision;
  if (decision === undefined) return { outcome: "none" };
  const graceMs = graceFor(decision.graceDeadline, decision.windowEnd);
  let answer: DispatchPeakStopAnswer;
  try {
    answer = await input.stop({
      ...(input.handle === undefined ? {} : { handle: input.handle }),
      ...(decision.sessionId === undefined ? {} : { sessionId: decision.sessionId }),
      graceMs,
    });
  } catch {
    return { outcome: "refused", code: "dispatch.state-unverified" };
  }
  // DEC-05: an absent session is the window's own park. The session was already
  // gone when its window opened, so nothing was signalled and its collection
  // failure is never the run's classification; the closed preservation value is
  // `session-state-not-preserved`, which the delivered resume routing sends to
  // the interrupted-lane recovery.
  const preservation: QueueParkPreservation | undefined =
    typeof answer === "string"
      ? answer
      : "absent" in answer && answer.absent === true
        ? "session-state-not-preserved"
        : undefined;
  if (preservation === undefined) {
    // No confirmed terminate: never append a park for a stop that did not
    // happen. The watcher keeps observing and renewing so the next
    // observation retries under the occupancy rule.
    return { outcome: "unconfirmed" };
  }
  const appended = await runPeakWatch({
    lanes: [lane],
    rulesFor: input.rulesFor,
    ...(input.zoneFactsFor === undefined ? {} : { zoneFactsFor: input.zoneFactsFor }),
    nowMs: input.nowMs,
    parkedRefs: [],
    newEpisodeId: input.newEpisodeId,
    // The stop already ran with the composed grace; re-use its classification.
    stop: async () => preservation,
    appendPark: input.appendPark,
    nowIso: input.nowIso,
    ...(input.repository === undefined ? {} : { repository: input.repository }),
    ...(input.seatSubstitute === undefined ? {} : { seatSubstitute: input.seatSubstitute }),
    ...(input.conditionsFor === undefined ? {} : { conditionsFor: input.conditionsFor }),
  });
  const park = appended[0];
  return park === undefined ? { outcome: "none" } : { outcome: "parked", park };
};

/** One window-end observation's outcome. */
export type DispatchPeakResume =
  | { readonly outcome: "none" }
  | { readonly outcome: "waiting" }
  | {
      readonly outcome: "resumed";
      readonly resumedAt: string;
      readonly episodeId?: string;
      readonly parkEnd: string;
      /** The recovery record to append only after the real session resume succeeds. */
      readonly recoveryRecord: QueueParkRecord;
    }
  | {
      readonly outcome: "recovered";
      readonly ordinal: number;
      readonly episodeId?: string;
      readonly parkEnd: string;
      readonly recoveryRecord: QueueParkRecord;
    }
  | {
      readonly outcome: "refused";
      readonly code: string;
      readonly terminal: boolean;
      readonly parkEnd: string;
      readonly episodeId?: string;
    };

/**
 * Observe one parked lane at one instant (F-4, F-11; DEC-11, DEC-18, DEC-20,
 * DEC-23):
 *
 * - a recorded end in the future is a wait;
 * - resume admission re-evaluates the nominated profile's window rules and
 *   never resumes into an observed open window (RSK-6);
 * - an active owner hold refuses the window-end resume and appends nothing;
 * - a `preserved` episode resumes the preserved session on the same branch and
 *   records the delivered recovery record (one `resumed` projection);
 * - a `session-state-not-preserved` episode routes to the delivered
 *   interrupted-lane recovery, consuming one restart ordinal under the
 *   delivered budget/economics, and emits no `resumed`;
 * - a non-terminal refusal returns one classified refusal outcome; a terminal
 *   one escalates the delivered exhaustion.
 */
export const evaluateDispatchPeakResume = async (input: {
  readonly ref: string;
  readonly parks: () => readonly QueueParkRecord[];
  readonly rulesFor: PeakRulesLookup;
  readonly zoneFactsFor?: PeakZoneFactsFor;
  readonly conditionsFor?: PeakConditionLookup;
  readonly nowMs: number;
  readonly nowIso: () => string;
  readonly holdActive: () => boolean;
  readonly sessionRef?: string;
  readonly branch: string;
  readonly restartCount: number;
  readonly restartBound: number;
  /** F-5a: production admits the automatic recovery by the restart budget only. */
  readonly admission?: "budget-only" | "budget-and-economics";
  readonly economics: {
    readonly prefillCost: number | null;
    readonly uniqueProgress: number | null;
  };
  readonly resumeSession: (input: {
    readonly sessionRef: string;
    readonly branch: string;
  }) => Promise<boolean>;
  readonly reenter: (input: { readonly ordinal: number }) => Promise<boolean>;
  readonly escalate: (input: {
    readonly code: string;
    readonly ref: string;
    readonly restarts: number;
  }) => void;
}): Promise<DispatchPeakResume> => {
  const park = standingPeakPark(input.parks(), input.ref);
  if (park === undefined) return { outcome: "none" };
  // GH-421 DEC-03: a balance-below-floor park has no expiry and never resumes
  // automatically; the operator clears it after the top-up.
  if (park.cause === "balance-below-floor") return { outcome: "none" };
  const parkEnd = park.until ?? "";
  const untilMs = Date.parse(parkEnd);
  if (!Number.isFinite(untilMs) || input.nowMs < untilMs) return { outcome: "waiting" };
  // Resume admission re-checks the observed condition; safety outranks
  // punctuality: a lane never resumes while the condition remains observed.
  const profile = park.providerProfile;
  if (profile !== undefined) {
    if (park.cause === "quota-exhausted" && input.conditionsFor !== undefined) {
      const observed = input.conditionsFor({ profile, nowMs: input.nowMs });
      if (observed !== undefined && observed.kind === "quota-exhausted") {
        return { outcome: "waiting" };
      }
    }
    const rules: ProviderProfilePeakRules | undefined = input.rulesFor(profile);
    if (rules !== undefined) {
      const zoneFactsFor: PeakZoneFactsFor | undefined = input.zoneFactsFor;
      const window =
        zoneFactsFor === undefined
          ? peakWindowOpenAt(rules, input.nowMs)
          : peakWindowOpenAt(rules, input.nowMs, zoneFactsFor);
      if (window.open) return { outcome: "waiting" };
    }
  }
  if (input.holdActive()) return { outcome: "waiting" };
  const nowIso = input.nowIso();
  const recovery = (): QueueParkRecord => ({
    ...park,
    recoveryState: "recovered",
    evaluatedAt: nowIso,
    recordedAt: nowIso,
    clearedAt: nowIso,
    recoveredAt: nowIso,
  });
  if (park.preservation === "preserved") {
    const sessionRef = park.sessionRef ?? input.sessionRef;
    if (sessionRef === undefined || sessionRef.length === 0) return { outcome: "waiting" };
    const resumed = await input.resumeSession({ sessionRef, branch: input.branch });
    if (!resumed) return { outcome: "waiting" };
    return {
      outcome: "resumed",
      resumedAt: nowIso,
      parkEnd,
      recoveryRecord: { ...recovery(), sessionRef, branch: input.branch },
      ...(park.episodeId === undefined ? {} : { episodeId: park.episodeId }),
    };
  }
  const budgetOnly = input.admission === undefined || input.admission === "budget-only";
  let ordinal: number;
  if (budgetOnly) {
    // R2: `lane.restart-budget` 0 or absent is the documented admit-no-restarts
    // policy; the stall restart refuses, so the recovery refuses the same way.
    if (input.restartBound <= 0) {
      input.escalate({
        code: "dispatch.restart-budget-exceeded",
        ref: input.ref,
        restarts: input.restartCount,
      });
      return {
        outcome: "refused",
        code: "dispatch.restart-budget-exceeded",
        terminal: true,
        parkEnd,
        ...(park.episodeId === undefined ? {} : { episodeId: park.episodeId }),
      };
    }
    const restart = admitDispatchRestart({
      count: input.restartCount,
      bound: input.restartBound,
      scope: "budget-consulting",
    });
    if (!restart.admitted) {
      if (restart.terminal) {
        input.escalate({
          code: restart.reason,
          ref: input.ref,
          restarts: input.restartCount,
        });
      }
      return {
        outcome: "refused",
        code: restart.reason,
        terminal: restart.terminal,
        parkEnd,
        ...(park.episodeId === undefined ? {} : { episodeId: park.episodeId }),
      };
    }
    ordinal = restart.nextOrdinal;
  } else {
    const recovery = recoverInterruptedLane({
      restartCount: input.restartCount,
      restartBound: input.restartBound,
      economics: input.economics,
    });
    if (!recovery.admitted) {
      if (recovery.terminal) {
        input.escalate({
          code: recovery.code,
          ref: input.ref,
          restarts: input.restartCount,
        });
      }
      return {
        outcome: "refused",
        code: recovery.code,
        terminal: recovery.terminal,
        parkEnd,
        ...(park.episodeId === undefined ? {} : { episodeId: park.episodeId }),
      };
    }
    ordinal = recovery.ordinal;
  }
  const reentered = await input.reenter({ ordinal });
  if (!reentered) return { outcome: "waiting" };
  return {
    outcome: "recovered",
    ordinal,
    parkEnd,
    recoveryRecord: recovery(),
    ...(park.episodeId === undefined ? {} : { episodeId: park.episodeId }),
  };
};

/** The nominated profile's rules lookup the composition binds. */
export type DispatchPeakRulesLookup = PeakRulesLookup;
/** The zone facts binder the composition binds. */
export type DispatchPeakZoneFactsFor = PeakZoneFactsFor;
