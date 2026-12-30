/**
 * The pure lane-view and operator-fold arithmetic (GH-354 F-1, F-3; DM-1, DM-5,
 * DM-6; DEC-2, DEC-5).
 *
 * Two normative rules live here and nowhere else:
 *   1. the repository filter is applied to the lane records BEFORE the
 *      newest-per-ref fold, because `dispatch.lanes:<ref>` carries no
 *      repository component (API-6);
 *   2. `marker` mirrors the durable lane state and `delivering`/`stale` are
 *      derived from the tri-state advisory probe, where `unknown` never asserts
 *      staleness (DEC-2).
 */
import {
  DISPATCH_MAX_DELIVERING_REFS,
  type DispatchTranscriptRun,
  type DispatchDeliveringData,
  type DispatchLaneRecord,
  type DispatchLaneSeats,
  type DispatchMarkerState,
  type DispatchOperatorLaneFacts,
  type DispatchOperatorMarker,
  type DispatchOperatorProbe,
  type DispatchOperatorRefsTruncation,
  type DispatchProbeVerdict,
  type DispatchSeatSwitch,
  type DispatchSeatVerification,
  type DispatchSessionActivity,
  type DispatchStatusData,
  type DispatchStatusGateStopFact,
  type DispatchStatusLanePushFact,
  type DispatchStatusParkFact,
  type DispatchSwitchedFact,
  type DispatchSwitchedSeat,
  type SeatBindingEntry,
} from "#contracts";
import { isRunInFlight, laterThan } from "./dispatch-resume-observation.js";

/** The marker name derived from a lane state; absent when no record exists. */
export const operatorMarkerOf = (state: DispatchMarkerState): DispatchOperatorMarker =>
  state === "active" || state === "terminal" ? state : "absent";

/** One derived lane verdict: the fold's whole decision for one ref. */
export type OperatorLaneVerdict = {
  readonly delivering: boolean;
  readonly stale: boolean;
  readonly marker: DispatchOperatorMarker;
  readonly probe: DispatchOperatorProbe;
};

/**
 * Derive the delivering/stale/marker/probe quadruple.
 *
 * A terminal record is never stale, whatever the probe says; an absent ref
 * reports `not-applicable`; `unknown` keeps the durable active state standing.
 */
export const operatorLaneVerdictOf = (
  state: DispatchMarkerState,
  probe: DispatchProbeVerdict | undefined,
): OperatorLaneVerdict => {
  if (state !== "active" && state !== "terminal") {
    return { delivering: false, stale: false, marker: "absent", probe: "not-applicable" };
  }
  const observed: DispatchOperatorProbe = probe ?? "unknown";
  if (state === "terminal") {
    return { delivering: false, stale: false, marker: "terminal", probe: observed };
  }
  const stale = observed === "dead";
  return { delivering: !stale, stale, marker: "active", probe: observed };
};

/** Project one lane record to the answer's lane facts (no new field). */
export const operatorLaneFactsOf = (record: DispatchLaneRecord): DispatchOperatorLaneFacts => ({
  attemptId: record.attemptId,
  harness: record.harnessKind,
  iterationOrdinal: record.iterationOrdinal,
  restartsConsumed: record.restartsConsumed,
  ownerStartedAt: record.owner.startedAt,
  ...(record.lastToken === undefined ? {} : { lastToken: record.lastToken }),
  ...(record.lastOutcome === undefined ? {} : { lastOutcome: record.lastOutcome }),
  recordedAt: record.recordedAt,
});

/**
 * Filter the lane records to one repository, then fold to the newest record per
 * ref. Append order is the ledger's order, so the last matching record wins.
 */
export const operatorLanesInRepository = (
  records: readonly DispatchLaneRecord[],
  repository: string,
): readonly DispatchLaneRecord[] => {
  const byRef = new Map<string, DispatchLaneRecord>();
  for (const record of records) {
    if (record.repository !== repository) continue;
    byRef.set(record.ref, record);
  }
  return [...byRef.values()].sort((left, right) => left.ref.localeCompare(right.ref, "en"));
};

/** The newest record for one `(repository, ref)`, after the same filter. */
export const operatorLaneFor = (
  records: readonly DispatchLaneRecord[],
  repository: string,
  ref: string,
): DispatchLaneRecord | undefined => {
  for (let index = records.length - 1; index >= 0; index -= 1) {
    const record = records[index];
    if (record !== undefined && record.repository === repository && record.ref === ref) {
      return record;
    }
  }
  return undefined;
};

/** The declared 20-ref bound and its single truncation fact. */
export const boundDeliveringRefs = (
  refs: readonly string[],
): { readonly refs: readonly string[]; readonly truncation?: DispatchOperatorRefsTruncation } => {
  if (refs.length <= DISPATCH_MAX_DELIVERING_REFS) return { refs: [...refs] };
  return {
    refs: refs.slice(0, DISPATCH_MAX_DELIVERING_REFS),
    truncation: {
      bound: DISPATCH_MAX_DELIVERING_REFS,
      omitted: refs.length - DISPATCH_MAX_DELIVERING_REFS,
    },
  };
};

/**
 * Derive the additive `sessionActivity` fact from the recorded session row's
 * run-lifecycle facts (GH-426 DM-2, DEC-6).
 *
 * `working` iff a run is in flight (a start is published, the end absent or
 * older than it); `idle` iff the row is readable with no run in flight (an end
 * at or after the start, or the run already settled); `unknown` iff the source
 * could not answer, the row carries no run-lifecycle columns, or no session
 * identity stands. `lastActivityAt` is the in-flight start when `working`, the
 * published end when `idle`, and `null` when `unknown` or when no run has
 * started. The instant is echoed verbatim, never re-derived from the record or
 * a clock. The boundary is exact: an end equal to a start is `idle`.
 */
export const sessionActivityOf = (input: {
  readonly sessionId: string | null;
  readonly readable: boolean;
  readonly run: DispatchTranscriptRun | null;
  /** GH-426 F-4/DM-2 (review F-6): the row has the columns and no start. */
  readonly neverStarted?: boolean;
}): DispatchSessionActivity => {
  if (input.sessionId === null || input.sessionId.length === 0) {
    return { state: "unknown", lastActivityAt: null };
  }
  if (input.readable && input.run === null && input.neverStarted === true) {
    // A readable row with no run in flight because no run has started: `idle`
    // with a null instant, exactly as F-4/DM-2 state.
    return { state: "idle", lastActivityAt: null };
  }
  if (!input.readable || input.run === null) {
    return { state: "unknown", lastActivityAt: null };
  }
  if (isRunInFlight(input.run)) {
    return { state: "working", lastActivityAt: input.run.startedAt };
  }
  if (input.run.endedAt === null || input.run.outcome === null) {
    // A published start with no published end is in flight by definition, so
    // this branch is unreachable; it is written closed rather than assumed.
    return { state: "unknown", lastActivityAt: null };
  }
  return { state: "idle", lastActivityAt: input.run.endedAt };
};

/**
 * The truth of `dispatch last-message`'s `final` (GH-426 DEC-11, NG-4).
 *
 * `final` is true iff the newest lane record is terminal AND the stored
 * message's own recorded instant is strictly later than the acquisition instant
 * of that terminal record's attempt, so a text-less run never presents the
 * previous run's message as final. A terminal record whose attempt carries no
 * acquisition instant (a pre-change or seeded record) keeps the delivered
 * lane-derived rule. Absent message instants keep the delivered answer.
 */
export const messageIsFinal = (input: {
  readonly laneTerminal: boolean;
  readonly messageRecordedAt: string | null;
  readonly acquisitionRecordedAt: string | null;
}): boolean => {
  if (!input.laneTerminal) return false;
  if (input.acquisitionRecordedAt === null) return true;
  if (input.messageRecordedAt === null) return false;
  return laterThan(input.messageRecordedAt, input.acquisitionRecordedAt);
};

/**
 * Derive the additive switched fact from a lane record's open seat switches
 * (GH-421 AC-08): one effective seat per open switch entry, the latest open
 * entry per seat winning, with the bound model falling back to the lane's own
 * binding set when the switch entry omits it. Returns undefined when no switch
 * is open so pre-change lanes and lanes without switches render identically.
 */
export const switchedFactOf = (input: {
  readonly seatSwitches?: readonly DispatchSeatSwitch[];
  readonly seats?: DispatchLaneSeats;
}): DispatchSwitchedFact | undefined => {
  const openBySeat = new Map<string, DispatchSeatSwitch>();
  for (const entry of input.seatSwitches ?? []) {
    if (entry.endedAt === undefined) openBySeat.set(entry.seat, entry);
  }
  if (openBySeat.size === 0) return undefined;
  const bindingBySeat = new Map<string, SeatBindingEntry>();
  for (const entry of input.seats?.entries ?? []) {
    if (entry.seat !== null) bindingBySeat.set(entry.seat, entry);
  }
  const seats: DispatchSwitchedSeat[] = [...openBySeat.values()].map((entry) => {
    const binding = bindingBySeat.get(entry.seat);
    const boundModel = entry.fromModel ?? binding?.model ?? undefined;
    return {
      seat: entry.seat,
      provider: entry.toProvider,
      model: entry.toModel,
      profile: entry.toProfile,
      substituted: true,
      boundProvider: entry.fromProvider,
      ...(boundModel === undefined ? {} : { boundModel }),
    };
  });
  return { switched: true, seats };
};

/** Build one `status` payload from an already-read lane record and its probe. */
export const buildStatusData = (input: {
  readonly ref: string;
  readonly repository: string;
  readonly record: DispatchLaneRecord | undefined;
  readonly probe: DispatchProbeVerdict | undefined;
  readonly park?: DispatchStatusParkFact;
  readonly lanePush?: DispatchStatusLanePushFact;
  /** GH-412 DM-7: present exactly when the behind comparison is computable. */
  readonly behind?: boolean;
  /** GH-422 DM-8: the seats the lane is read against, when it carries any. */
  readonly seats?: DispatchLaneSeats;
  /** GH-422 DM-8: the live comparison, when a set could be compared. */
  readonly seatVerification?: DispatchSeatVerification;
  /** GH-426 DM-2: the session activity, when a gated read produced it. */
  readonly sessionActivity?: DispatchSessionActivity;
}): DispatchStatusData => {
  const record = input.record;
  const verdict = operatorLaneVerdictOf(record?.state, input.probe);
  // GH-596 (API-03): the additive gate-stop fact comes from the newest lane
  // record's typed stop cause/reason; a pre-change record carries none.
  const gateStop: DispatchStatusGateStopFact | undefined =
    record !== undefined && record.stopCause !== undefined && record.parkReason !== undefined
      ? {
          cause: record.stopCause,
          parkReason: record.parkReason,
          ...(record.eligibleAt === undefined ? {} : { eligibleAt: record.eligibleAt }),
          readmissionCount: record.readmissionCount ?? 0,
        }
      : undefined;
  // GH-421 AC-08: the additive switched fact from the lane's open seat
  // switches; absent when no switch is open, so pre-change lanes render
  // byte-identically.
  const switched =
    record === undefined
      ? undefined
      : switchedFactOf({
          ...(record.seatSwitches === undefined ? {} : { seatSwitches: record.seatSwitches }),
          ...(record.seats === undefined ? {} : { seats: record.seats }),
        });
  return {
    query: "status",
    ref: input.ref,
    repository: input.repository,
    delivering: verdict.delivering,
    stale: verdict.stale,
    marker: verdict.marker,
    probe: verdict.probe,
    pid: record === undefined ? null : record.owner.processId,
    sessionId: record === undefined ? null : record.sessionId,
    lane: record === undefined ? null : operatorLaneFactsOf(record),
    // The lane's worktree path (GH-404 F-7, DM-1): carried additively from
    // the record's own field; absent on a context-less record (DEC-8), which
    // renders exactly as today.
    ...(record === undefined || record.worktreePath === undefined
      ? {}
      : { worktreePath: record.worktreePath }),
    // GH-420 API-09: the nominated profile and any recorded observation summary
    // ride additively from the newest lane record; pre-change records omit both
    // and render byte-identically.
    ...(record === undefined || record.providerProfile === undefined
      ? {}
      : { providerProfile: record.providerProfile }),
    ...(record === undefined || record.providerObservation === undefined
      ? {}
      : { providerObservation: record.providerObservation }),
    ...(input.park === undefined ? {} : { park: input.park }),
    ...(gateStop === undefined ? {} : { gateStop }),
    // The lane's own push fact (GH-416 DM-3): carried verbatim from the newest
    // matching lane-push record; absent renders exactly as today.
    ...(input.lanePush === undefined ? {} : { lanePush: input.lanePush }),
    ...(input.behind === undefined ? {} : { behind: input.behind }),
    // GH-422 DM-8: the seat list and the live verification, each additive and
    // each absent when the lane carries no set — never an empty list and never
    // a zero-count "all matched".
    ...(input.seats === undefined ? {} : { seats: input.seats }),
    ...(input.seatVerification === undefined ? {} : { seatVerification: input.seatVerification }),
    // GH-426 DM-2: the additive session-activity fact; absent renders exactly
    // as today, and `unknown` is a PRESENT fact that only adds its two lines.
    ...(input.sessionActivity === undefined ? {} : { sessionActivity: input.sessionActivity }),
    // GH-480: the effective window and origin, carried from the lane record
    // when it holds them; absent renders exactly as today.
    ...(record === undefined || record.versionWindow === undefined
      ? {}
      : { versionWindow: record.versionWindow }),
    ...(record === undefined || record.versionWindowOrigin === undefined
      ? {}
      : { versionWindowOrigin: record.versionWindowOrigin }),
    ...(switched === undefined ? {} : { switched }),
  };
};

/** Build the per-ref `is-delivering` payload; no `refs` list on this form. */
export const buildRefDeliveringData = (input: {
  readonly ref: string;
  readonly repository: string;
  readonly record: DispatchLaneRecord | undefined;
  readonly probe: DispatchProbeVerdict | undefined;
}): DispatchDeliveringData => ({
  query: "is-delivering",
  delivering: operatorLaneVerdictOf(input.record?.state, input.probe).delivering,
  repository: input.repository,
  ref: input.ref,
});

/** Build the repository-wide `is-delivering` payload with its bounded ref list. */
export const buildRepositoryDeliveringData = (input: {
  readonly repository: string;
  readonly refs: readonly string[];
}): DispatchDeliveringData => {
  const bounded = boundDeliveringRefs(input.refs);
  return {
    query: "is-delivering",
    delivering: bounded.refs.length > 0,
    repository: input.repository,
    ref: null,
    refs: bounded.refs,
    ...(bounded.truncation === undefined ? {} : { truncation: bounded.truncation }),
  };
};
