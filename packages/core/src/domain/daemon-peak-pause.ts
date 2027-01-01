/**
 * The daemon's profile-window watch and in-flight lane parking (GH-294 F-3,
 * DM-3, DM-4; TDR-0030 D1/D5; DEC-6, DEC-11; NFR-1, NFR-2).
 *
 * Pure decision + one orchestrated append path: when a profile's window is
 * open (buffer included) at the injected clock's UTC second-of-day, every
 * in-flight lane whose recorded nomination names that profile receives a
 * bounded-grace stop whose deadline is recorded, and lands parked exactly once
 * per episode — reason `peak-window`, the profile named, `until` at the
 * effective window end, and the closed-value preservation classification —
 * under one fence, with read-time expiry and no in-place record mutation.
 *
 * The applied grace is the profile's declared default, bounded by the derived
 * window buffer at configuration time (DEC-6): it is never clamped here and
 * never extended by a preservation failure (TDR-0030 D5) — a preservation
 * failure classifies the episode `session-state-not-preserved` and parks it
 * like any other. No window declared means no enforcement and the delivered
 * behavior. The stop composes with the delivered lane supervision contracts
 * through the injected stop seam and adds no signal, kill, or termination
 * path (NG-6).
 */

import {
  DISPATCH_MAX_SEAT_SWITCHES,
  type DispatchSeatSwitch,
  type DispatchSeatSwitchCause,
  type ProviderProfilePeakRules,
  type ProviderZoneFacts,
  QUEUE_PARK_RECHECK_DEFAULTS,
  type QueueParkPreservation,
  type QueueParkRecord,
} from "#contracts";
// The one declared domain->provider edge (GH-294 F-6): the shared UTC
// peak-window boundary helpers, enforced by name in the dependency matrix
// (`tier-domain-not-provider`'s pathNot exception) with a firing negative
// fixture (tests/boundaries).
import {
  localSecondsOfDay,
  peakDayGoverns,
  peakWindowEndInstantMs,
  peakWindowEndSeconds,
  peakWindowOpenSeconds,
  UTC_ZONE_FACTS,
} from "../provider/peak.js";
import {
  admitDispatchRestart,
  evaluateDispatchResumeEconomics,
  planDispatchResume,
} from "./dispatch-resume.js";

/** One effective seat binding the watch evaluates (GH-421 DEC-01). */
export type PeakWatchSeatBinding = {
  readonly seat: string;
  readonly provider: string;
  readonly model: string;
  readonly profile?: string;
};

/** One in-flight lane the watch evaluates (its recorded nomination is the only join key). */
export type PeakWatchLane = {
  readonly ref: string;
  readonly providerProfile?: string;
  readonly sessionId?: string;
  /**
   * The seat the lane's running session is bound to (when known); a switch or
   * park decision for another seat leaves this healthy session untouched.
   */
  readonly sessionSeat?: string;
  /** The lane's base (bound) seat bindings; absent keeps the delivered nomination-only watch. */
  readonly seats?: readonly PeakWatchSeatBinding[];
  /** The declared providers the bound profile covers (optional disambiguation). */
  readonly providers?: readonly string[];
  /** The lane's additive bounded seat-switch history, open and closed. */
  readonly seatSwitches?: readonly DispatchSeatSwitch[];
};

/** One effective seat binding derived from the bound seats and open switches. */
export type EffectivePeakSeat = {
  readonly seat: string;
  readonly provider: string;
  readonly model: string;
  readonly profile?: string;
  readonly substituted: boolean;
  readonly boundProvider?: string;
  readonly boundModel?: string;
  readonly boundProfile?: string;
  readonly switchId?: string;
};

/**
 * The effective seat view derived from a lane's base bindings and its open
 * (endedAt-absent) switch entries: an open switch substitutes its seat; every
 * other seat stays on its bound provider. Pure and total (GH-421 AC-07).
 */
export const effectivePeakSeats = (lane: PeakWatchLane): readonly EffectivePeakSeat[] => {
  const openBySeat = new Map<string, DispatchSeatSwitch>();
  for (const entry of lane.seatSwitches ?? []) {
    if (entry.endedAt === undefined) openBySeat.set(entry.seat, entry);
  }
  const seats = lane.seats ?? [];
  const seen = new Set<string>();
  const result: EffectivePeakSeat[] = [];
  for (const seat of seats) {
    seen.add(seat.seat);
    const open = openBySeat.get(seat.seat);
    if (open !== undefined) {
      result.push({
        seat: seat.seat,
        provider: open.toProvider,
        model: open.toModel,
        profile: open.toProfile,
        substituted: true,
        boundProvider: open.fromProvider,
        ...(open.fromModel === undefined && seat.model === undefined
          ? {}
          : { boundModel: open.fromModel ?? seat.model }),
        ...(open.fromProfile === undefined && seat.profile === undefined
          ? {}
          : { boundProfile: open.fromProfile ?? seat.profile }),
        switchId: open.switchId,
      });
    } else {
      result.push({
        seat: seat.seat,
        provider: seat.provider,
        model: seat.model,
        ...(seat.profile === undefined ? {} : { profile: seat.profile }),
        substituted: false,
      });
    }
  }
  for (const open of openBySeat.values()) {
    if (seen.has(open.seat)) continue;
    result.push({
      seat: open.seat,
      provider: open.toProvider,
      model: open.toModel,
      profile: open.toProfile,
      substituted: true,
      boundProvider: open.fromProvider,
      ...(open.fromModel === undefined ? {} : { boundModel: open.fromModel }),
      ...(open.fromProfile === undefined ? {} : { boundProfile: open.fromProfile }),
      switchId: open.switchId,
    });
  }
  return result;
};

/** One seat-substitution request the domain injects toward the app seam (GH-421 DEC-06). */
export type PeakSeatSubstitutionRequest = {
  readonly ref: string;
  readonly seat: string;
  readonly provider: string;
  readonly model: string;
  readonly profile?: string;
  readonly cause: DispatchSeatSwitchCause;
  readonly nowMs: number;
};

/** The substitute a later eligible profile supplies for one seat. */
export type PeakSeatSubstitutionResult = {
  readonly seat: string;
  readonly toProvider: string;
  readonly toModel: string;
  readonly toProfile: string;
  readonly cause?: DispatchSeatSwitchCause;
};

/** The injected pure seat-substitution seam (app layer binds the profile engine). */
export type PeakSeatSubstituteSeam = (
  request: PeakSeatSubstitutionRequest,
) => PeakSeatSubstitutionResult | undefined;

/**
 * The non-window provider condition the shared watch observes (GH-421): quota
 * exhaustion carries the limit reset, below-floor balance carries the top-up
 * class and no expiry. Injected as data through the pure observation seam —
 * never a live quota or transport call.
 */
export type PeakProviderCondition =
  | { readonly kind: "quota-exhausted"; readonly resetAt: string }
  | { readonly kind: "balance-below-floor"; readonly topUp?: string };

/** The injected pure condition-observation seam (app/edge callers bind the observation). */
export type PeakConditionLookup = (input: {
  readonly profile?: string;
  readonly provider?: string;
  readonly nowMs: number;
}) => PeakProviderCondition | undefined;

const DEFAULT_WATCH_GRACE_SECONDS = 120;
const DEFAULT_BALANCE_TOP_UP = "below-floor:top-up";

/** One decided seat switch for a running lane. */
export type PeakSeatSwitchDecision = {
  readonly ref: string;
  readonly sessionId?: string;
  readonly providerProfile: string;
  readonly switchId: string;
  readonly seat: string;
  readonly fromProvider: string;
  readonly fromModel?: string;
  readonly fromProfile?: string;
  readonly toProvider: string;
  readonly toModel: string;
  readonly toProfile: string;
  readonly cause: DispatchSeatSwitchCause;
  readonly switchedAt: string;
  readonly graceDeadline: string;
  readonly graceSeconds: number;
  readonly windowEnd: string;
  readonly episodeId: string;
};

/** The bounded seat-switch list append: newest events kept, cap 8 (GH-421 DEC-02). */
export const appendBoundedSeatSwitch = (
  switches: readonly DispatchSeatSwitch[],
  entry: DispatchSeatSwitch,
): readonly DispatchSeatSwitch[] => {
  if (switches.some((existing) => existing.switchId === entry.switchId)) return switches;
  return [...switches, entry].slice(-DISPATCH_MAX_SEAT_SWITCHES);
};

/**
 * Close open switches whose bound provider is available again at a session
 * boundary (GH-421 AC-07): closing sets endedAt and emits no switch event.
 * Callers invoke this only between sessions, never mid-session.
 */
export const reconcileSeatSwitches = (input: {
  readonly lane: Pick<PeakWatchLane, "ref" | "providerProfile" | "seatSwitches">;
  readonly rulesFor: PeakRulesLookup;
  readonly zoneFactsFor?: PeakZoneFactsFor;
  readonly nowMs: number;
  readonly nowIso: () => string;
  readonly availabilityFor?: (profile: string | undefined, provider: string) => boolean | undefined;
}): readonly DispatchSeatSwitch[] => {
  const switches = input.lane.seatSwitches ?? [];
  let changed = false;
  const next = switches.map((entry) => {
    if (entry.endedAt !== undefined) return entry;
    const profile = entry.fromProfile ?? input.lane.providerProfile;
    const rules = profile === undefined ? undefined : input.rulesFor(profile);
    const window =
      rules === undefined
        ? undefined
        : peakWindowOpenAt(rules, input.nowMs, input.zoneFactsFor ?? defaultZoneFactsFor);
    const declaredAvailable = input.availabilityFor?.(profile, entry.fromProvider);
    if (window?.open === true || declaredAvailable === false) return entry;
    changed = true;
    return { ...entry, endedAt: input.nowIso() };
  });
  return changed ? next : switches;
};

/** One shared watch decision pass: the switches and the stops for its lanes. */
export type PeakWatchDecision = {
  readonly switches: readonly PeakSeatSwitchDecision[];
  readonly stops: readonly PeakStopDecision[];
};

/** One stop decision: the lane, its condition-specific park facts, and the recorded grace deadline. */
export type PeakStopDecision = {
  readonly ref: string;
  readonly sessionId?: string;
  readonly providerProfile: string;
  /** The affected seat whose condition decided this stop (absent on a lane-level condition). */
  readonly seat?: string;
  /** The condition-specific park cause: peak-window, quota-exhausted or balance-below-floor. */
  readonly cause: DispatchSeatSwitchCause;
  /** The mapped condition type: provider-window (expiry-carrying) or provider-quota (no expiry). */
  readonly conditionType: "provider-window" | "provider-quota";
  /** Absolute UTC instant the applied grace ends. */
  readonly graceDeadline: string;
  /** The applied grace in seconds: the profile's declared default, never clamped here. */
  readonly graceSeconds: number;
  /** Absolute UTC instant the lane resumes at (the effective window end / limit reset); absent for balance-below-floor. */
  readonly until?: string;
  /** Absolute UTC instant the lane resumes at; the empty string classifies a no-expiry balance-below-floor park. */
  readonly windowEnd: string;
  /** The classified top-up waited for on a balance-below-floor park. */
  readonly topUp?: string;
  /** The episode identity joining the stop, the park record, and its events. */
  readonly episodeId: string;
};

/** The rule lookup the watch reads: one parsed rule set per declared profile. */
export type PeakRulesLookup = (profile: string) => ProviderProfilePeakRules | undefined;

/** Bind the injected zone port to one declared zone (GH-350); UTC needs no port. */
export type PeakZoneFactsFor = (zone: string) => ProviderZoneFacts | undefined;

/**
 * The safe default for a caller that supplies no seam: UTC resolves to the
 * definitional facts and a non-UTC window is not evaluated (never coerced to
 * UTC). Production compositions inject the real binder.
 */
const defaultZoneFactsFor: PeakZoneFactsFor = (zone) => {
  const declared = zone === undefined || zone === "" ? "UTC" : zone;
  return declared === "UTC" || declared === "Etc/UTC" ? UTC_ZONE_FACTS : undefined;
};

/** The episode-id factory (injected; deterministic in tests). */
export type PeakEpisodeIdFactory = () => string;

const isoOf = (nowMs: number, secondsLater: number): string =>
  new Date(nowMs + secondsLater * 1_000).toISOString();

/**
 * The buffer-inclusive window decision for one profile at `nowMs` (F-3): the
 * window is open at or after `start - bufferBefore` and before the effective
 * end (`end + bufferAfter`), evaluated on the declared zone's clock through the
 * injected facts (GH-350, DEC-1, NFR-3).
 *
 * A composition that cannot resolve a declared zone must not evaluate it as
 * UTC. Such a window is not evaluated; the result carries the first
 * unresolvable `unknownZone` so the caller can see the declaration was not
 * honored rather than reading a silently closed window.
 */
export const peakWindowOpenAt = (
  rules: ProviderProfilePeakRules,
  nowMs: number,
  zoneFactsFor: PeakZoneFactsFor = defaultZoneFactsFor,
): { readonly open: boolean; readonly windowEnd: string; readonly unknownZone?: string } => {
  let unknownZone: string | undefined;
  for (const window of rules.windows) {
    const facts = zoneFactsFor(window.timezone);
    if (facts === undefined) {
      // Never interpret as UTC and never report the window as merely closed.
      unknownZone ??= window.timezone;
      continue;
    }
    // The day gate precedes the open test (GH-382, F-2, RR1-02): a window whose
    // governing day set excludes this instant's civil weekday is SKIPPED and
    // the scan continues, never returned as an early `open: false`.
    if (!peakDayGoverns(window, nowMs, facts)) continue;
    const second = localSecondsOfDay(
      nowMs,
      facts.offsetSecondsAt(Math.floor(nowMs / 1_000) * 1_000),
    );
    const open = peakWindowOpenSeconds({
      startSecondsOfDay: window.startSecondsOfDay,
      bufferBeforeSeconds: window.bufferBeforeSeconds,
    });
    const end = peakWindowEndSeconds({
      endSecondsOfDay: window.endSecondsOfDay,
      bufferAfterSeconds: window.bufferAfterSeconds,
    });
    if (second >= open && second < end) {
      // The window end in absolute time: the one named derivation, on the
      // declared zone's clock.
      const windowEndMs = peakWindowEndInstantMs(nowMs, facts, {
        endSecondsOfDay: window.endSecondsOfDay,
        bufferAfterSeconds: window.bufferAfterSeconds,
      });
      return { open: true, windowEnd: new Date(windowEndMs).toISOString() };
    }
  }
  return unknownZone === undefined
    ? { open: false, windowEnd: "" }
    : { open: false, windowEnd: "", unknownZone };
};

/**
 * One shared switch-or-park watch decision pass (GH-421 DEC-01, DEC-06): the
 * dispatch-owned watch and the resident daemon watch call this one pure layer.
 *
 * When the injected seat-substitution seam supplies a later eligible profile
 * for every affected effective seat, the lane switches and no stop/park is
 * decided; when no substitute exists (or no seam was injected), the delivered
 * peak-window stop decision is returned for the park path.
 */
export const decidePeakWatch = (input: {
  readonly lanes: readonly PeakWatchLane[];
  readonly rulesFor: PeakRulesLookup;
  readonly zoneFactsFor?: PeakZoneFactsFor;
  readonly nowMs: number;
  readonly parkedRefs: readonly string[];
  readonly newEpisodeId: PeakEpisodeIdFactory;
  readonly seatSubstitute?: PeakSeatSubstituteSeam;
  readonly conditionsFor?: PeakConditionLookup;
  readonly nowIso?: () => string;
  readonly newSwitchId?: (input: { readonly ref: string; readonly seat: string }) => string;
}): PeakWatchDecision => {
  const parked = new Set(input.parkedRefs);
  const switches: PeakSeatSwitchDecision[] = [];
  const stops: PeakStopDecision[] = [];
  const seen = new Map<
    string,
    {
      readonly rules: ProviderProfilePeakRules | undefined;
      readonly open: boolean;
      readonly windowEnd: string;
      readonly unknownZone?: string;
    }
  >();
  const stateFor = (profile: string) => {
    let state = seen.get(profile);
    if (state === undefined) {
      const rules = input.rulesFor(profile);
      const window =
        rules === undefined
          ? undefined
          : peakWindowOpenAt(rules, input.nowMs, input.zoneFactsFor ?? defaultZoneFactsFor);
      state = {
        rules,
        open: window?.open ?? false,
        windowEnd: window?.windowEnd ?? "",
        ...(window?.unknownZone === undefined ? {} : { unknownZone: window.unknownZone }),
      };
      seen.set(profile, state);
    }
    return state;
  };
  const switchedAt = (): string =>
    input.nowIso === undefined ? new Date(input.nowMs).toISOString() : input.nowIso();
  type SeatCondition = {
    readonly cause: DispatchSeatSwitchCause;
    readonly conditionType: "provider-window" | "provider-quota";
    readonly until?: string;
    readonly windowEnd: string;
    readonly graceSeconds: number;
    readonly topUp?: string;
  };
  /** The effective condition for one seat: its profile's open window or an observed provider condition (GH-421). */
  const conditionForSeat = (
    seat: Pick<EffectivePeakSeat, "provider">,
    profile: string,
  ): SeatCondition | undefined => {
    const state = stateFor(profile);
    if (state.rules !== undefined && state.open) {
      return {
        cause: "peak-window",
        conditionType: "provider-window",
        until: state.windowEnd,
        windowEnd: state.windowEnd,
        graceSeconds: state.rules.graceSecondsDefault,
      };
    }
    const observed = input.conditionsFor?.({
      profile,
      provider: seat.provider,
      nowMs: input.nowMs,
    });
    if (observed === undefined) return undefined;
    const graceSeconds = state.rules?.graceSecondsDefault ?? DEFAULT_WATCH_GRACE_SECONDS;
    if (observed.kind === "quota-exhausted") {
      return {
        cause: "quota-exhausted",
        conditionType: "provider-window",
        until: observed.resetAt,
        windowEnd: observed.resetAt,
        graceSeconds,
      };
    }
    return {
      cause: "balance-below-floor",
      conditionType: "provider-quota",
      ...(observed.topUp === undefined ? {} : { topUp: observed.topUp }),
      windowEnd: "",
      graceSeconds,
    };
  };
  let switchOrdinal = 0;
  for (const lane of input.lanes) {
    if (parked.has(lane.ref)) continue;
    const baseProfile = lane.providerProfile;
    if (baseProfile === undefined || baseProfile.length === 0) continue;
    const openSwitches = (lane.seatSwitches ?? []).filter((entry) => entry.endedAt === undefined);
    // Determine the profile whose open window drives this lane: the nominated
    // profile, or (when the lane has already moved off it) an open switch's
    // substituted profile whose own window is open.
    const stateForLane = () => {
      const base = stateFor(baseProfile);
      if (base.rules !== undefined && base.open) return base;
      for (const entry of openSwitches) {
        const candidate = stateFor(entry.toProfile);
        if (candidate.rules !== undefined && candidate.open) return candidate;
      }
      return base;
    };
    const stopFor = (
      condition: SeatCondition,
      profile: string,
      seat?: string,
    ): PeakStopDecision => ({
      ref: lane.ref,
      ...(lane.sessionId === undefined ? {} : { sessionId: lane.sessionId }),
      providerProfile: profile,
      ...(seat === undefined ? {} : { seat }),
      cause: condition.cause,
      conditionType: condition.conditionType,
      graceDeadline: isoOf(input.nowMs, condition.graceSeconds),
      graceSeconds: condition.graceSeconds,
      ...(condition.until === undefined ? {} : { until: condition.until }),
      windowEnd: condition.windowEnd,
      ...(condition.cause === "balance-below-floor"
        ? { topUp: condition.topUp ?? DEFAULT_BALANCE_TOP_UP }
        : {}),
      episodeId: input.newEpisodeId(),
    });
    const pushStop = (condition: SeatCondition, profile: string, seat?: string): void => {
      // A healthy running session is never stopped or parked for another
      // seat's condition; when no running seat is known the lane-level
      // behaviour is unchanged.
      if (seat !== undefined && lane.sessionSeat !== undefined && seat !== lane.sessionSeat) return;
      stops.push(stopFor(condition, profile, seat));
    };
    const effective = effectivePeakSeats(lane);
    if (effective.length === 0) {
      // A lane with no resolved seat bindings cannot substitute; route the
      // base-profile open window or observed provider condition to the
      // delivered park path.
      const openState = stateForLane();
      if (openState.rules !== undefined && openState.open) {
        pushStop(
          {
            cause: "peak-window",
            conditionType: "provider-window",
            until: openState.windowEnd,
            windowEnd: openState.windowEnd,
            graceSeconds: openState.rules.graceSecondsDefault,
          },
          baseProfile,
        );
        continue;
      }
      const observed = input.conditionsFor?.({
        profile: baseProfile,
        ...(lane.providers?.[0] === undefined ? {} : { provider: lane.providers[0] }),
        nowMs: input.nowMs,
      });
      if (observed === undefined) continue;
      const graceSeconds = openState.rules?.graceSecondsDefault ?? DEFAULT_WATCH_GRACE_SECONDS;
      if (observed.kind === "quota-exhausted") {
        pushStop(
          {
            cause: "quota-exhausted",
            conditionType: "provider-window",
            until: observed.resetAt,
            windowEnd: observed.resetAt,
            graceSeconds,
          },
          baseProfile,
        );
      } else {
        pushStop(
          {
            cause: "balance-below-floor",
            conditionType: "provider-quota",
            ...(observed.topUp === undefined ? {} : { topUp: observed.topUp }),
            windowEnd: "",
            graceSeconds,
          },
          baseProfile,
        );
      }
      continue;
    }
    const affected: { readonly seat: EffectivePeakSeat; readonly condition: SeatCondition }[] = [];
    for (const seat of effective) {
      const currentProfile = seat.profile ?? baseProfile;
      const condition = conditionForSeat(seat, currentProfile);
      if (condition !== undefined) affected.push({ seat, condition });
    }
    if (affected.length === 0) continue;
    if (input.seatSubstitute === undefined) {
      const first = affected[0];
      if (first !== undefined) {
        pushStop(first.condition, first.seat.profile ?? baseProfile, first.seat.seat);
      }
      continue;
    }
    const pendingSwitches: PeakSeatSwitchDecision[] = [];
    let failedCondition:
      | { readonly condition: SeatCondition; readonly profile: string; readonly seat: string }
      | undefined;
    for (const { seat, condition } of affected) {
      const currentProfile = seat.profile ?? baseProfile;
      const substitute = input.seatSubstitute({
        ref: lane.ref,
        seat: seat.seat,
        provider: seat.provider,
        model: seat.model,
        profile: currentProfile,
        cause: condition.cause,
        nowMs: input.nowMs,
      });
      if (substitute === undefined) {
        failedCondition = { condition, profile: currentProfile, seat: seat.seat };
        break;
      }
      const already = openSwitches.find(
        (entry) =>
          entry.seat === seat.seat &&
          entry.toProvider === substitute.toProvider &&
          entry.toModel === substitute.toModel &&
          entry.toProfile === substitute.toProfile,
      );
      if (already !== undefined) continue;
      switchOrdinal += 1;
      const sessionSuffix = lane.sessionId === undefined ? "" : `-${lane.sessionId}`;
      const switchId =
        input.newSwitchId?.({ ref: lane.ref, seat: seat.seat }) ??
        `switch-${lane.ref}-${seat.seat}${sessionSuffix}-${String(switchOrdinal)}`;
      pendingSwitches.push({
        ref: lane.ref,
        ...(lane.sessionId === undefined ? {} : { sessionId: lane.sessionId }),
        providerProfile: currentProfile,
        switchId,
        seat: seat.seat,
        fromProvider: seat.provider,
        fromModel: seat.model,
        fromProfile: currentProfile,
        toProvider: substitute.toProvider,
        toModel: substitute.toModel,
        toProfile: substitute.toProfile,
        cause: substitute.cause ?? condition.cause,
        switchedAt: switchedAt(),
        graceDeadline: isoOf(input.nowMs, condition.graceSeconds),
        graceSeconds: condition.graceSeconds,
        windowEnd: condition.windowEnd,
        episodeId: input.newEpisodeId(),
      });
    }
    if (failedCondition !== undefined) {
      pushStop(failedCondition.condition, failedCondition.profile, failedCondition.seat);
      continue;
    }
    if (pendingSwitches.length > 0) {
      switches.push(...pendingSwitches);
    }
  }
  return { switches, stops };
};

/**
 * The stop decisions for one watch pass (F-3, F-4): exactly the in-flight
 * lanes whose recorded nomination names a profile whose window is open and
 * that has no active `peak-window` park yet. The park decision reads the
 * recorded nomination and that profile's window state only (F-4, RSK-3) — no
 * model-string, harness-kind, or config-proximity inference ever parks a lane,
 * and lanes on other providers are untouched. Zero rules declared means zero
 * decisions.
 */
export const decidePeakStops = (input: {
  readonly lanes: readonly PeakWatchLane[];
  readonly rulesFor: PeakRulesLookup;
  readonly zoneFactsFor?: PeakZoneFactsFor;
  readonly nowMs: number;
  /** Refs holding an active `peak-window` park; already parked lanes are skipped (exactly once per episode). */
  readonly parkedRefs: readonly string[];
  readonly newEpisodeId: PeakEpisodeIdFactory;
  readonly conditionsFor?: PeakConditionLookup;
}): readonly PeakStopDecision[] => decidePeakWatch(input).stops;

/** The injected stop seam: requests the lane's bounded-grace stop and resolves with the preservation outcome. */
export type PeakStopPort = (input: {
  readonly ref: string;
  readonly sessionId?: string;
  readonly graceDeadline: string;
}) => Promise<QueueParkPreservation>;

/** The append path: the watch appends the park record through this port only. */
export type PeakParkAppendPort = (record: QueueParkRecord) => boolean;

/**
 * Run one watch pass (F-3): decide the stops, request each lane's bounded-
 * grace stop through the injected seam, and append exactly one park record
 * per episode under one fence. A preservation failure never refuses the park
 * and never extends the grace (TDR-0030 D1/D5): the episode lands parked with
 * the `session-state-not-preserved` classification and the same `until` and
 * grace deadline its success twin would carry.
 */
export const runPeakWatch = async (input: {
  readonly lanes: readonly PeakWatchLane[];
  readonly rulesFor: PeakRulesLookup;
  readonly zoneFactsFor?: PeakZoneFactsFor;
  readonly nowMs: number;
  readonly parkedRefs: readonly string[];
  readonly newEpisodeId: PeakEpisodeIdFactory;
  readonly stop: PeakStopPort;
  readonly appendPark: PeakParkAppendPort;
  readonly nowIso: () => string;
  readonly repository?: string;
  readonly seatSubstitute?: PeakSeatSubstituteSeam;
  readonly conditionsFor?: PeakConditionLookup;
  readonly newSwitchId?: (input: { readonly ref: string; readonly seat: string }) => string;
  readonly applySwitch?: (input: {
    readonly decision: PeakSeatSwitchDecision;
    readonly lane: PeakWatchLane;
  }) => boolean | Promise<boolean>;
}): Promise<readonly QueueParkRecord[]> => {
  const actions = decidePeakWatch({
    lanes: input.lanes,
    rulesFor: input.rulesFor,
    zoneFactsFor: input.zoneFactsFor ?? defaultZoneFactsFor,
    nowMs: input.nowMs,
    parkedRefs: input.parkedRefs,
    newEpisodeId: input.newEpisodeId,
    ...(input.seatSubstitute === undefined ? {} : { seatSubstitute: input.seatSubstitute }),
    ...(input.conditionsFor === undefined ? {} : { conditionsFor: input.conditionsFor }),
    ...(input.newSwitchId === undefined ? {} : { newSwitchId: input.newSwitchId }),
    nowIso: input.nowIso,
  });
  const appended: QueueParkRecord[] = [];
  const laneByRef = new Map(input.lanes.map((lane) => [lane.ref, lane]));
  const stoppedSwitchRefs = new Set<string>();
  for (const decision of actions.switches) {
    const lane = laneByRef.get(decision.ref);
    const sessionSeat = lane?.sessionSeat;
    if (
      !stoppedSwitchRefs.has(decision.ref) &&
      (sessionSeat === undefined || sessionSeat === decision.seat)
    ) {
      stoppedSwitchRefs.add(decision.ref);
      await input.stop({
        ref: decision.ref,
        ...(decision.sessionId === undefined ? {} : { sessionId: decision.sessionId }),
        graceDeadline: decision.graceDeadline,
      });
    }
    if (input.applySwitch !== undefined && lane !== undefined) {
      await input.applySwitch({ decision, lane });
    }
  }
  for (const decision of actions.stops) {
    const lane = laneByRef.get(decision.ref);
    if (
      decision.seat !== undefined &&
      lane?.sessionSeat !== undefined &&
      decision.seat !== lane.sessionSeat
    ) {
      continue;
    }
    const preservation = await input.stop({
      ref: decision.ref,
      ...(decision.sessionId === undefined ? {} : { sessionId: decision.sessionId }),
      graceDeadline: decision.graceDeadline,
    });
    const balanceBelowFloor = decision.cause === "balance-below-floor";
    const condition: QueueParkRecord["condition"] =
      decision.conditionType === "provider-window"
        ? { type: "provider-window", expiresAt: decision.windowEnd }
        : { type: "provider-quota" };
    const record: QueueParkRecord = {
      schema: "delivery.queue.park.v1",
      ref: decision.ref,
      ...(input.repository === undefined ? {} : { repository: input.repository }),
      cause: decision.cause,
      conditionType: decision.conditionType,
      condition,
      recheckMs: QUEUE_PARK_RECHECK_DEFAULTS[decision.conditionType],
      evaluatedAt: input.nowIso(),
      recoveryState: "parked",
      recordedAt: input.nowIso(),
      providerProfile: decision.providerProfile,
      ...(balanceBelowFloor ? {} : { until: decision.until ?? decision.windowEnd }),
      graceDeadline: decision.graceDeadline,
      ...(balanceBelowFloor ? {} : { windowEnd: decision.windowEnd }),
      stoppedAt: input.nowIso(),
      preservation,
      episodeId: decision.episodeId,
    };
    if (input.appendPark(record)) appended.push(record);
  }
  return appended;
};

/** The two delivered resume routes a parked lane can take at window end (TDR-0030 D3). */
export type PeakResumeRoute = "session-resume" | "interrupted-recovery";

/** One window-end resume decision: the expired episode and its delivered route. */
export type PeakResumeDecision = {
  readonly ref: string;
  readonly route: PeakResumeRoute;
  readonly episodeId?: string;
  /** The preserved session identity, carried for the session-resume route. */
  readonly sessionRef?: string;
  readonly preservation?: QueueParkPreservation;
};

/**
 * The owner-hold refusal while the hold is active (GH-294 DEC-8, DEC-12): the
 * window-end resume admission refuses with the delivered
 * `queue.precondition.unmet` classification, reason `owner-hold`, appending
 * nothing — the existing park record stays byte-unchanged and the lane stays
 * parked under it.
 */
export type PeakResumeRefusal = {
  readonly ref: string;
  readonly code: "queue.precondition.unmet";
  readonly reason: "owner-hold";
  readonly episodeId?: string;
};

/**
 * The window-end resume decisions for one watch pass (F-5): every active
 * `peak-window` park whose `until` the read-time observation has passed
 * resumes — automatically, with the decision derived solely from the
 * window-end observation (AMB-P2). A lane classified `preserved` resumes
 * through the session resume path; a lane classified
 * `session-state-not-preserved` routes to the delivered interrupted-lane
 * recovery. An active owner hold outranks the window: every decision becomes
 * a refusal for this pass, appending nothing.
 */
export const decidePeakResumes = (input: {
  readonly parks: readonly QueueParkRecord[];
  readonly nowMs: number;
  readonly holdActive: boolean;
  readonly conditionsFor?: PeakConditionLookup;
}): {
  readonly resumes: readonly PeakResumeDecision[];
  readonly refusals: readonly PeakResumeRefusal[];
} => {
  const latest = new Map<string, QueueParkRecord>();
  for (const record of input.parks) {
    // GH-421: peak-window and quota-exhausted episodes resume at their until;
    // balance-below-floor has no expiry and never resumes automatically.
    // GH-557 AC-04/AC-06: a `maintenance` park resumes at its declared end
    // through the same routing; an `owner-hold` park stays outside — no
    // automatic pass closes one.
    if (
      record.cause === "peak-window" ||
      record.cause === "quota-exhausted" ||
      record.cause === "maintenance"
    ) {
      latest.set(record.ref, record);
    }
  }
  const resumes: PeakResumeDecision[] = [];
  const refusals: PeakResumeRefusal[] = [];
  for (const record of latest.values()) {
    if (record.recoveryState !== "parked") continue;
    const until = record.until === undefined ? undefined : Date.parse(record.until);
    if (until === undefined || !Number.isFinite(until) || input.nowMs < until) continue;
    // Safety outranks punctuality (GH-421): a quota-exhausted park never
    // resumes while the exhaustion condition remains observed.
    if (record.cause === "quota-exhausted" && input.conditionsFor !== undefined) {
      const observed = input.conditionsFor({
        ...(record.providerProfile === undefined ? {} : { profile: record.providerProfile }),
        nowMs: input.nowMs,
      });
      if (observed !== undefined && observed.kind === "quota-exhausted") continue;
    }
    if (input.holdActive) {
      refusals.push({
        ref: record.ref,
        code: "queue.precondition.unmet",
        reason: "owner-hold",
        ...(record.episodeId === undefined ? {} : { episodeId: record.episodeId }),
      });
      continue;
    }
    resumes.push({
      ref: record.ref,
      route: record.preservation === "preserved" ? "session-resume" : "interrupted-recovery",
      ...(record.episodeId === undefined ? {} : { episodeId: record.episodeId }),
      ...(record.sessionRef === undefined ? {} : { sessionRef: record.sessionRef }),
      ...(record.preservation === undefined ? {} : { preservation: record.preservation }),
    });
  }
  return { resumes, refusals };
};

/** The delivered interrupted-lane recovery admission (TDR-0030 D3/D4): ledger-position resume on the same branch, one restart ordinal, budget- and economics-governed. */
export type InterruptedRecoveryAdmission =
  | { readonly admitted: true; readonly ordinal: number }
  | {
      readonly admitted: false;
      readonly code:
        | "dispatch.restart-budget-exceeded"
        | "dispatch.resume-uneconomical"
        | "dispatch.state-unverified";
      readonly terminal: boolean;
    };

/**
 * Admit one interrupted-lane recovery through the delivered gates (DEC-11):
 * the ledger-position re-entry consumes exactly one restart ordinal under the
 * restart budget, and resume economics govern as delivered. Budget
 * exhaustion escalates verbatim — the terminal marker and the typed question
 * ride the refusal, never a silent requeue, never a fresh re-dispatch.
 */
export const recoverInterruptedLane = (input: {
  readonly restartCount: number;
  readonly restartBound: number;
  readonly economics: {
    readonly prefillCost: number | null;
    readonly uniqueProgress: number | null;
  };
}): InterruptedRecoveryAdmission => {
  // Ledger-position re-entry: the recovery consumes one ordinal, so the
  // delivered plan is the re-entry mode with its skip list honored.
  const plan = planDispatchResume({
    adapterSupportsResumeInjection: false,
    completedPhases: [],
  });
  // GH-347 DEC-5: peak-pause recovery is a coordinator-family re-entry that
  // consumes an ordinal, not an operator resume, so it KEEPS the
  // budget-consulting scope and today's refusal at the bound (stated here
  // explicitly rather than inherited from the default).
  const restart = admitDispatchRestart({
    count: input.restartCount,
    bound: input.restartBound,
    scope: "budget-consulting",
  });
  if (!restart.admitted) {
    return {
      admitted: false,
      code: restart.reason,
      terminal: restart.terminal,
    };
  }
  const economics = evaluateDispatchResumeEconomics({
    mode: plan.mode,
    prefillCost: input.economics.prefillCost,
    uniqueProgress: input.economics.uniqueProgress,
  });
  if (!economics.admitted) {
    return { admitted: false, code: economics.code, terminal: false };
  }
  return { admitted: true, ordinal: restart.nextOrdinal };
};

/** The append path for a recovered park record (the episode's resume marker). */
export type PeakRecoveryAppendPort = (record: QueueParkRecord) => boolean;

/** The delivered session resume path: attach-and-continue on the preserved session, same branch, no fresh spawn. */
export type PeakSessionResumePort = (input: {
  readonly ref: string;
  readonly sessionRef: string;
  readonly branch: string;
}) => Promise<boolean>;

/** The delivered interrupted-lane re-entry: resume from the ledger position at the admitted ordinal. */
export type PeakReentryPort = (input: {
  readonly ref: string;
  readonly ordinal: number;
}) => Promise<boolean>;

/** The delivered exhaustion escalation: the terminal record and the typed question (TDR-0030 D4). */
export type PeakExhaustionPort = (input: { readonly ref: string; readonly code: string }) => void;

/**
 * Run one window-end resume pass (F-5): decide the expired episodes, refuse
 * while an owner hold is active (appending nothing), resume `preserved` lanes
 * through the session resume path on the same branch (no restart ordinal,
 * no fresh spawn), and route `session-state-not-preserved` lanes through the
 * delivered interrupted-lane recovery — one restart ordinal, budget- and
 * economics-governed, exhaustion escalating verbatim. Each recovered episode
 * appends exactly one recovered park record; the park family is never mutated
 * in place.
 */
export const runPeakResume = async (input: {
  readonly parks: readonly QueueParkRecord[];
  readonly nowMs: number;
  readonly nowIso: () => string;
  readonly holdActive: boolean;
  readonly conditionsFor?: PeakConditionLookup;
  readonly sessionRefOf: (ref: string) => string | undefined;
  readonly branchOf: () => string;
  readonly restartCountOf: (ref: string) => number;
  readonly restartBound: () => number;
  readonly economicsOf: (ref: string) => {
    readonly prefillCost: number | null;
    readonly uniqueProgress: number | null;
  };
  /**
   * The admission the not-preserved recovery uses. Default
   * `budget-and-economics` keeps the delivered recovery admission; production
   * run-path compositions pass `budget-only`, matching the in-run
   * `evaluateDispatchPeakResume` routing.
   */
  readonly recoveryAdmission?: "budget-only" | "budget-and-economics";
  readonly appendRecovery: PeakRecoveryAppendPort;
  readonly resumeSession: PeakSessionResumePort;
  readonly reenterLane: PeakReentryPort;
  readonly escalateExhaustion: PeakExhaustionPort;
}): Promise<{
  readonly resumed: readonly string[];
  readonly recovered: readonly string[];
  /** GH-557 AC-04: the recovered episode records, for the close-frame producers. */
  readonly recoveredRecords: readonly QueueParkRecord[];
  readonly refusals: readonly PeakResumeRefusal[];
  readonly exhausted: readonly string[];
}> => {
  const { resumes, refusals } = decidePeakResumes({
    parks: input.parks,
    nowMs: input.nowMs,
    holdActive: input.holdActive,
    ...(input.conditionsFor === undefined ? {} : { conditionsFor: input.conditionsFor }),
  });
  const resumed: string[] = [];
  const recovered: string[] = [];
  const recoveredRecords: QueueParkRecord[] = [];
  const exhausted: string[] = [];
  for (const decision of resumes) {
    const latest = input.parks
      .filter(
        (record) =>
          record.ref === decision.ref &&
          (record.cause === "peak-window" ||
            record.cause === "quota-exhausted" ||
            record.cause === "maintenance"),
      )
      .at(-1);
    if (latest === undefined) continue;
    if (decision.route === "session-resume") {
      // GH-294 F-7: when no session reference resolves — neither the record's
      // nor the injected lookup's — the episode skips this pass: it stays
      // parked and is re-observed next cycle. A fabricated empty-string
      // identity is never resumed and never recorded.
      const sessionRef = decision.sessionRef ?? input.sessionRefOf(decision.ref);
      if (sessionRef === undefined || sessionRef.length === 0) continue;
      const branch = input.branchOf();
      const resumedOk = await input.resumeSession({
        ref: decision.ref,
        sessionRef,
        branch,
      });
      if (!resumedOk) continue;
      const recoveredRecord: QueueParkRecord = {
        ...latest,
        recoveryState: "recovered",
        evaluatedAt: input.nowIso(),
        recordedAt: input.nowIso(),
        clearedAt: input.nowIso(),
        recoveredAt: input.nowIso(),
        sessionRef,
        branch,
      };
      input.appendRecovery(recoveredRecord);
      recoveredRecords.push(recoveredRecord);
      resumed.push(decision.ref);
      recovered.push(decision.ref);
      continue;
    }
    const admission = (() => {
      if (input.recoveryAdmission === "budget-only") {
        const bound = input.restartBound();
        const count = input.restartCountOf(decision.ref);
        if (bound <= 0) {
          return {
            admitted: false as const,
            code: "dispatch.restart-budget-exceeded" as const,
            terminal: true,
          };
        }
        const restart = admitDispatchRestart({
          count,
          bound,
          scope: "budget-consulting",
        });
        return restart.admitted
          ? { admitted: true as const, ordinal: restart.nextOrdinal }
          : {
              admitted: false as const,
              code: restart.reason,
              terminal: restart.terminal,
            };
      }
      return recoverInterruptedLane({
        restartCount: input.restartCountOf(decision.ref),
        restartBound: input.restartBound(),
        economics: input.economicsOf(decision.ref),
      });
    })();
    if (!admission.admitted) {
      if (admission.terminal) {
        input.escalateExhaustion({ ref: decision.ref, code: admission.code });
        exhausted.push(decision.ref);
      }
      // A non-terminal refusal (uneconomical, unevaluable) leaves the lane
      // parked; the next window-end observation re-evaluates.
      continue;
    }
    const reentered = await input.reenterLane({
      ref: decision.ref,
      ordinal: admission.ordinal,
    });
    if (!reentered) continue;
    const reenteredRecord: QueueParkRecord = {
      ...latest,
      recoveryState: "recovered",
      evaluatedAt: input.nowIso(),
      recordedAt: input.nowIso(),
      clearedAt: input.nowIso(),
      recoveredAt: input.nowIso(),
    };
    input.appendRecovery(reenteredRecord);
    recoveredRecords.push(reenteredRecord);
    recovered.push(decision.ref);
  }
  return { resumed, recovered, recoveredRecords, refusals, exhausted };
};
