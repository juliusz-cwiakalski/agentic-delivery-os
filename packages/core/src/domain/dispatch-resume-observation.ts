/**
 * The resume observation's pure rules (GH-426 F-1, F-2, F-5; DM-1, DM-3;
 * Appendix B the one ordered decision table).
 *
 * Runtime-neutral by construction: types and pure functions over injected
 * observations only. No clock, no store, no process, no delay and no promise is
 * read here — every instant and every read result arrives as data, and the
 * caller owns the waiting. The module imports contracts only (ADR-0003 DEC-2).
 *
 * The rule decides, and only decides: whether a resumed iteration's run has
 * started (Appendix B A), whether that run has ended (B), and — on a stalled
 * iteration — which arm the gate reaches (C0' to C0g, C1 to C3). It is not the
 * delivered two-observation no-advance rule: that rule is a stall input and a
 * declared non-signal for a resumed run's end (DEC-8, NG-9), and this module
 * never consults it.
 */

import type {
  DispatchTranscriptResult,
  DispatchTranscriptRun,
  HarnessRunOutcome,
} from "#contracts";

/** One bounded run-column read, reduced to the two facts the rule needs. */
export type RunObservationRead =
  | {
      /** The recorded session row was read (the `ok` and `no-message` arms). */
      readonly readable: true;
      /**
       * The row's run-lifecycle facts; `null` when the row carries none.
       */
      readonly run: DispatchTranscriptRun | null;
      /**
       * GH-426 F-4/DM-2 (review F-6): the row HAS the run-lifecycle columns but
       * has never started a run, so `run` is `null` for a different reason than
       * the column-less row: the status predicate reads `idle` with a null
       * instant, and the start step treats it as "no start yet" rather than an
       * unobservable source.
       */
      readonly neverStarted?: boolean;
    }
  | {
      /**
       * The source could not answer: no declared capability, no session
       * identity, an `unreadable` read, or an `session-unknown` read. Decided
       * with zero reads and zero waits at the gate (A1).
       */
      readonly readable: false;
    };

/** The reason a resumed iteration's start could not be observed (A1). */
export const RESUME_UNOBSERVABLE_READ = "activity-unobservable" as const;

/**
 * Reduce one delivered introspection read to the rule's input.
 *
 * The `ok` arm and the `no-message` arm both read the session row, so the run
 * facts ride them; `no-message` never suppresses them (DM-6). `session-unknown`
 * and `unreadable` read no row and are the unobservable source.
 */
export const runObservationOf = (result: DispatchTranscriptResult): RunObservationRead => {
  // The declared optional's absence means "the row has the columns and no run
  // has started"; an explicit `null` (or no member on a contract-typed read that
  // cannot express absence) means "the row carries no run-lifecycle columns".
  const neverStarted = result.run === undefined;
  if (result.ok) {
    return { readable: true, run: result.run ?? null, ...(neverStarted ? { neverStarted } : {}) };
  }
  if (result.reason === "no-message") {
    return { readable: true, run: result.run ?? null, ...(neverStarted ? { neverStarted } : {}) };
  }
  return { readable: false };
};

/** Compare two persisted instants; `null` when either is not an instant. */
export const instantOf = (value: string | null | undefined): number | null => {
  if (typeof value !== "string" || value.length === 0) return null;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : parsed;
};

/** `a` is strictly later than `b`, both read as persisted instants. */
export const laterThan = (a: string | null | undefined, b: string | null | undefined): boolean => {
  const left = instantOf(a);
  const right = instantOf(b);
  if (left === null || right === null) return false;
  return left > right;
};

/** `a` is at or after `b`, both read as persisted instants. */
export const atOrAfter = (a: string | null | undefined, b: string | null | undefined): boolean => {
  const left = instantOf(a);
  const right = instantOf(b);
  if (left === null || right === null) return false;
  return left >= right;
};

/**
 * A run is in flight exactly while a start is published and the stored end is
 * absent or older than it (glossary "Run in flight"; F-4's `working`). The
 * previous run's end is never cleared at the next start, so an in-flight run
 * reads as `endedAt` older than `startedAt`.
 */
export const isRunInFlight = (run: DispatchTranscriptRun | null): boolean => {
  if (run === null) return false;
  if (run.endedAt === null) return true;
  return laterThan(run.startedAt, run.endedAt);
};

/** One run-lifecycle observation from the rule's point of view. */
export type ObservedRunFacts = {
  readonly sessionId: string;
  readonly startedAt: string;
  readonly endedAt: string;
  readonly outcome: HarnessRunOutcome;
};

/** The start step's decision (Appendix B A1 to A3). */
export type RunStartDecision =
  /** A1: the source cannot answer; the not-observed answer ends the iteration. */
  | { readonly decision: "unobservable" }
  /** A2: the bound expired with no run start later than the reference instant. */
  | { readonly decision: "not-started" }
  /** A3: this iteration's run started. */
  | { readonly decision: "started"; readonly startedAt: string }
  /** No start yet and the bound has not expired: observe again at the cadence. */
  | { readonly decision: "observing" };

/** The start step's inputs: injected data only. */
export type RunStartInput = {
  /** The reference instant `T0`, captured before the resume call. */
  readonly referenceInstant: string;
  /** The injected clock's reading for this observation. */
  readonly now: string;
  /** `lane.resume-start-bound`, bounded by the caller. */
  readonly boundMs: number;
  /** The injected introspection capability and the recorded session identity. */
  readonly declaredCapability: boolean;
  readonly sessionId: string | null;
  /** One bounded read result. */
  readonly read: RunObservationRead;
};

/**
 * Decide the start step (Appendix B A). An unobservable source is decided with
 * zero reads; a read that answered a closed absence is decided on that read; a
 * bound that expires with no start later than `T0` answers `not-started`. A run
 * start exactly at `T0` is not this iteration's run: the comparison is strict.
 */
export const decideRunStart = (input: RunStartInput): RunStartDecision => {
  if (!input.declaredCapability || input.sessionId === null || input.sessionId.length === 0) {
    return { decision: "unobservable" };
  }
  if (!input.read.readable) return { decision: "unobservable" };
  const run = input.read.run;
  // A row without run-lifecycle columns carries no fact to attribute: the
  // source cannot answer (DM-6's null, the older generation). A row that HAS
  // them but has never started a run is not unobservable — it simply has no
  // start later than the reference instant yet (review F-6).
  if (run === null) {
    if (input.read.neverStarted === true) {
      const reference = instantOf(input.referenceInstant);
      const now = instantOf(input.now);
      const expired =
        reference !== null && now !== null && now - reference >= Math.max(0, input.boundMs);
      return expired ? { decision: "not-started" } : { decision: "observing" };
    }
    return { decision: "unobservable" };
  }
  if (laterThan(run.startedAt, input.referenceInstant)) {
    return { decision: "started", startedAt: run.startedAt };
  }
  const reference = instantOf(input.referenceInstant);
  const now = instantOf(input.now);
  const expired =
    reference !== null && now !== null && now - reference >= Math.max(0, input.boundMs);
  return expired ? { decision: "not-started" } : { decision: "observing" };
};

/** The end step's decision (Appendix B B1 to B3). */
export type RunEndDecision =
  /** B1: the run's published end, at or after its start, with its outcome. */
  | { readonly decision: "ended"; readonly run: ObservedRunFacts }
  /** B2/B3: no end for this run yet (an older end is ignored); observe again. */
  | { readonly decision: "in-flight" }
  /** The source could not answer. */
  | { readonly decision: "unobservable" };

/**
 * Decide the end step (Appendix B B) once a start is observed. The previous
 * run's end is older than the new start and is never this run's end; only an
 * end at or after the observed start, carrying a closed outcome, is observed.
 */
export const decideRunEnd = (input: {
  readonly sessionId: string;
  readonly startedAt: string;
  readonly read: RunObservationRead;
}): RunEndDecision => {
  if (!input.read.readable) return { decision: "unobservable" };
  const run = input.read.run;
  if (run === null) return { decision: "unobservable" };
  if (run.endedAt === null || run.outcome === null) return { decision: "in-flight" };
  if (!atOrAfter(run.endedAt, input.startedAt)) return { decision: "in-flight" };
  return {
    decision: "ended",
    run: {
      sessionId: input.sessionId,
      startedAt: input.startedAt,
      endedAt: run.endedAt,
      outcome: run.outcome,
    },
  };
};

/** The read and wait budget for the start wait (F-2, NFR-2). */
export type ResumeStartBudget = {
  /** `ceil(bound / cadence)` waits: four at the defaults. */
  readonly waits: number;
  /** `ceil(bound / cadence) + 1` reads: five at the defaults. */
  readonly reads: number;
};

export const resumeStartBudget = (input: {
  readonly boundMs: number;
  readonly cadenceMs: number;
}): ResumeStartBudget => {
  const cadence = input.cadenceMs > 0 ? input.cadenceMs : 1;
  const waits = Math.max(1, Math.ceil(Math.max(0, input.boundMs) / cadence));
  return { waits, reads: waits + 1 };
};

/** The ladder's entry decision (Appendix B C0' to C0g). */
export type LadderDecision =
  /** C0'/C0a/C0e: the run's own end settles the iteration; the derivation runs. */
  | {
      readonly decision: "completed-session";
      readonly endedAt: string;
      readonly outcome: HarnessRunOutcome;
    }
  /** C0b: the lease is not this invocation's; the delivered lost-lease answer. */
  | { readonly decision: "lose-lease" }
  /** C0: a stall is current and no end is observed; observe for one cadence. */
  | { readonly decision: "hold" }
  /** C0c: the hold is spent and no end is observed; the act is available. */
  | { readonly decision: "act" }
  /** C1/C2/C3: an `interrupted` end the act caused; the ladder evaluates there. */
  | { readonly decision: "ladder"; readonly endedAt: string; readonly outcome: "interrupted" }
  /** C0f: the act returned and its one re-read published no end (confirmed). */
  | { readonly decision: "act-confirmed-no-end" }
  /** C0f: the act returned unconfirmed and its one re-read published no end. */
  | { readonly decision: "act-unconfirmed-no-end" }
  /** C0g: no act is available, so no re-read is owed. */
  | { readonly decision: "no-act" };

/** The ladder's inputs; every one is an injected fact. */
export type LadderInput = {
  /** A stall verdict is current at the gate (the delivered stall input). */
  readonly stallCurrent: boolean;
  /** The run's end is already observed at the ladder's entry (C0'). */
  readonly endObserved: ObservedRunFacts | null;
  /** The lease is still this invocation's at the evaluation instant (C0b). */
  readonly leaseOwned: boolean;
  /** The hold's one cadence has not yet been spent. */
  readonly holdPending: boolean;
  /** The composition declares the terminate capability AND composes the act. */
  readonly actAvailable: boolean;
  /** The act has run; its one re-read result, when it did. */
  readonly afterAct?: {
    /** The act's own report; it never decides the arm (DEC-16). */
    readonly confirmed: boolean;
    /** The single re-read's observed end, when one was published. */
    readonly end: ObservedRunFacts | null;
  };
  /** The start outcome: an unobserved start never enters the ladder at all. */
  readonly startObserved: boolean;
};

/**
 * Decide the ladder's arm on a resumed iteration (Appendix B C).
 *
 * The order is the delivered one, amended only where DEC-9, DEC-16, DEC-17 and
 * DEC-18 say: a run already ended at the entry (or whose end the act's single
 * re-read publishes with `succeeded` or `failed`) takes the completed-session
 * path and no ladder verdict; the hold answers nothing; the lease is checked
 * immediately before any act; and after ANY act one re-read routes the arm by
 * the end's own outcome, never by what the act reported.
 */
export const decideLadder = (input: LadderInput): LadderDecision => {
  // A not-observed start never enters the ladder (A1/A2, DEC-15).
  if (!input.startObserved) return { decision: "no-act" };
  // C0': a run already ended at the entry.
  if (input.endObserved !== null) {
    return {
      decision: "completed-session",
      endedAt: input.endObserved.endedAt,
      outcome: input.endObserved.outcome,
    };
  }
  // C0: a stall is current and no end is observed — hold for one cadence.
  if (input.stallCurrent && input.holdPending) return { decision: "hold" };
  // C0f: the act already ran; route on its re-read's end.
  if (input.afterAct !== undefined) {
    const end = input.afterAct.end;
    if (end === null) {
      return input.afterAct.confirmed
        ? { decision: "act-confirmed-no-end" }
        : { decision: "act-unconfirmed-no-end" };
    }
    if (end.outcome === "interrupted") {
      return { decision: "ladder", endedAt: end.endedAt, outcome: end.outcome };
    }
    // C0e: a run that finished on its own inside the act's window.
    return { decision: "completed-session", endedAt: end.endedAt, outcome: end.outcome };
  }
  // C0b BEFORE C0g (review F-5, DEC-18): a lease lost by the evaluation instant
  // takes the delivered `lease:not-owned` answer with no act — that answer wins
  // even on a composition that composes no act, because the invocation may not
  // act at all on a lease it no longer holds.
  if (!input.leaseOwned) return { decision: "lose-lease" };
  // C0g: no act available, so no re-read is owed and nothing restarts.
  if (!input.actAvailable) return { decision: "no-act" };
  // C0c: the hold is spent and the act is available.
  return { decision: "act" };
};

/** The one expiry decision a resumed iteration may take (NFR-1). */
export type RunStartOutcome =
  | { readonly decision: "started"; readonly startedAt: string }
  | { readonly decision: "not-started" }
  | { readonly decision: "activity-unobservable" };

/**
 * Drive the start step over a scripted observation sequence with the caller's
 * clock readings. Pure: identical inputs yield identical outcomes, the bound is
 * never exceeded, and exactly one terminal decision is taken. The app's loop
 * performs exactly these steps, one injected wait per `observing` answer.
 */
export const observeRunStart = (input: {
  readonly referenceInstant: string;
  readonly boundMs: number;
  readonly declaredCapability: boolean;
  readonly sessionId: string | null;
  readonly observations: readonly { readonly now: string; readonly read: RunObservationRead }[];
}): RunStartOutcome => {
  let decision: RunStartDecision = { decision: "observing" };
  for (const observation of input.observations) {
    decision = decideRunStart({
      referenceInstant: input.referenceInstant,
      now: observation.now,
      boundMs: input.boundMs,
      declaredCapability: input.declaredCapability,
      sessionId: input.sessionId,
      read: observation.read,
    });
    if (decision.decision === "started") {
      return { decision: "started", startedAt: decision.startedAt };
    }
    if (decision.decision === "not-started") return { decision: "not-started" };
    if (decision.decision === "unobservable") return { decision: "activity-unobservable" };
  }
  // The caller supplied no terminal observation; the bound's expiry is the
  // only honest answer left, and it is the caller's to script.
  return { decision: "not-started" };
};
