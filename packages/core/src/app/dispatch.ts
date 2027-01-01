/**
 * The one-shot dispatch use case (GH-239 F-1, F-4, F-12; DM-1, DM-5; DEC-19).
 *
 * Orchestration only over injected ports: claim the repository lease, spawn or
 * resume through the harness session port, evaluate progress-based liveness,
 * classify through the shared classifier, derive truth, append exactly one
 * attempt record, and return the envelope data or a classified refusal. No I/O,
 * no exit literal, and no token literal lives here.
 */
import {
  BLOCKER_QUESTION_PAYLOAD_SCHEMA,
  type BlockerQuestionRecord,
  boundedLaneSeats,
  type CommandFailureHarnessDetail,
  type CredentialFailureReason,
  DELIVERY_RESULT_TAXONOMY,
  DELIVERY_RESULT_TOKENS,
  type DeliveryResultToken,
  DISPATCH_ATTEMPT_PAYLOAD_SCHEMA,
  DISPATCH_DIVERGENCE_PAYLOAD_SCHEMA,
  DISPATCH_FAILURE_ACTIVE_RECORD_STATES,
  DISPATCH_LANE_PAYLOAD_SCHEMA,
  DISPATCH_LANE_SYNC_RECORD_OUTCOMES,
  DISPATCH_LANE_WORKTREE_PAYLOAD_SCHEMA,
  DISPATCH_MAX_ENVIRONMENTAL_READMISSIONS,
  DISPATCH_MAX_ERROR_DETAIL_CHARS,
  DISPATCH_MAX_EVIDENCE_REFS,
  DISPATCH_MAX_LAST_MESSAGE_CHARS,
  DISPATCH_MAX_SEAT_SWITCHES,
  type DispatchAttemptRecord,
  type DispatchDelay,
  type DispatchEligibleAt,
  type DispatchEnvelopeData,
  type DispatchEnvelopeError,
  type DispatchEnvelopePushBlock,
  type DispatchEpisodeFact,
  type DispatchEvidenceClass,
  type DispatchFailureActiveRecordState,
  type DispatchFailureProvisioningFact,
  type DispatchHandoverState,
  type DispatchLaneRecord,
  type DispatchLaneSeats,
  type DispatchLaneSyncRecord,
  type DispatchObservedRun,
  type DispatchPhaseLedger,
  type DispatchProvisioningRefusal,
  type DispatchPushParityPort,
  type DispatchPushParityReading,
  type DispatchResumeMode,
  type DispatchResumeNotStartedReason,
  type DispatchSeatSwitch,
  type DispatchStopCause,
  type DispatchStopParkReason,
  type DispatchTranscriptRead,
  type DispatchWorktreeRecoveryRefusalReason,
  dispatchLaneSyncCauseEvidenceRef,
  dispatchLaneSyncEvidenceRef,
  dispatchPushEvidenceRef,
  ERROR_TABLE,
  HARNESS_OUTCOMES,
  type HarnessEvidence,
  type HarnessExecutionEnvironmentDescriptor,
  type HarnessFailure,
  type HarnessKind,
  type HarnessMode,
  type HarnessModeOrigin,
  type HarnessOutcome,
  type HarnessSeatBinding,
  type HarnessSessionHandle,
  type HarnessSessionPort,
  type HarnessVersionVerdict,
  type HarnessVersionWindowOrigin,
  type LaneWorktreeConfigOverlayFact,
  type ProjectionClass,
  type ProviderProfilePeakRules,
  type ProviderZoneFacts,
  type QueueParkRecord,
  type SeatBindingProjectionRead,
  type SeatBindingProjectionReadPort,
  type SeatBindingSet,
  type StateStorePort,
} from "#contracts";
import {
  appendBoundedSeatSwitch,
  type PeakConditionLookup,
  type PeakSeatSubstituteSeam,
  type PeakSeatSwitchDecision,
  type PeakWatchSeatBinding,
  reconcileSeatSwitches,
} from "../domain/daemon-peak-pause.js";
import {
  buildComparisonRecord,
  buildCorroborationRecord,
  type CorroborationFacts,
  classifyFalseSuccess,
  dispatchFamilyOf,
  unreadableCorroborationSources,
} from "../domain/dispatch-comparison.js";
import { lanePushEvidenceRefsOf, newestLanePushForAttempt } from "../domain/dispatch-lane-push.js";
import {
  type DispatchLivenessReading,
  type DispatchLivenessVerdict,
  dispatchStallShortCircuit,
  dispatchStallUndecidable,
  evaluateDispatchLiveness,
} from "../domain/dispatch-liveness.js";
import {
  type DispatchArtifactFacts,
  type DispatchLedgerFacts,
  type DispatchRead,
  type DispatchTrackerFacts,
  deriveDispatchResult,
} from "../domain/dispatch-result.js";
import {
  admissionRefusalPair,
  admitDispatchRestart,
  evaluateGateStop,
  isGateStopEligible,
} from "../domain/dispatch-resume.js";
import {
  decideLadder,
  decideRunEnd,
  decideRunStart,
  type RunObservationRead,
  resumeStartBudget,
  runObservationOf,
} from "../domain/dispatch-resume-observation.js";
import type { RecordedGateOutcome } from "../domain/gate-reuse.js";
import {
  appendDispatchAttempt,
  appendDispatchDivergence,
  appendDispatchLane,
  appendDispatchLaneWorktree,
  appendDispatchSeatBinding,
  foldDispatchDivergences,
  latestDispatchSeatBindingFor,
  readDispatchDivergences,
  readDispatchLanePushes,
  readDispatchLaneSyncs,
  readDispatchLanes,
  readDispatchSeatBindings,
} from "./dispatch-ledger.js";
import {
  type DispatchPeakObservation,
  type DispatchPeakResume,
  type DispatchPeakStopAnswer,
  evaluateDispatchPeakResume,
  observeDispatchPeak,
} from "./dispatch-peak-pause.js";
import { compareSeatBinding, seatBindingEntryKey } from "./dispatch-seat-binding.js";
import type { DispatchLeaseRenewalOutcome } from "./queue.js";

/** `f` failed, `su` state-unverified, `mr` max-restarts, `po` pr-open,
 * `pou` pr-open-unverified — the few tokens this module names. */
const [m, , po, pou, f, , mr, su, par] = DELIVERY_RESULT_TOKENS;
const [, O_PREMATURE_END, O_FAILED] = HARNESS_OUTCOMES;

/**
 * Format an injected epoch instant as ISO-8601 UTC without reading a wall
 * clock: the observation path scan forbids the Date constructor call here, and the
 * Date object is constructed only over a value already derived from the
 * injected clock.
 */
const formatEpochInstant = (milliseconds: number): string =>
  Date.prototype.toISOString.call(Reflect.construct(Date, [milliseconds]));

/** A local short alias: keeps the payload field type recognizable. */
type DispatchToken = DeliveryResultToken;

/**
 * The GH-412 sync evidence fold: at most two references from the newest
 * `dispatch.lane-sync` record of the resolved repository and attempt
 * (`sync:<outcome>`, plus `sync-cause:<cause>` on a failed record). Only a
 * record folds; an unreadable store, no record, and a foreign attempt
 * contribute nothing.
 */
const LANE_SYNC_FAILED_OUTCOME = DISPATCH_LANE_SYNC_RECORD_OUTCOMES[3];

export const laneSyncEvidenceRefsForAttempt = (
  store: StateStorePort,
  repository: string,
  attemptId: string,
): readonly string[] => {
  const read = readDispatchLaneSyncs(store);
  if (!read.ok) return [];
  let newest: DispatchLaneSyncRecord | undefined;
  for (const record of read.records) {
    if (record.repository !== repository || record.attemptId !== attemptId) continue;
    newest = record;
  }
  if (newest === undefined) return [];
  return [
    dispatchLaneSyncEvidenceRef(newest.outcome),
    ...(newest.outcome === LANE_SYNC_FAILED_OUTCOME && newest.cause !== undefined
      ? [dispatchLaneSyncCauseEvidenceRef(newest.cause)]
      : []),
  ];
};

/**
 * The lane-push reserved references for one attempt (GH-416 F-3, DM-2): one
 * bounded read of the lane-push family per classification, filtered to the
 * resolved repository first and matched on the exact attempt identity. An
 * unreadable store, no record, a foreign attempt, and a record without identity
 * each contribute nothing; the fold never fabricates a lane push.
 */
export const lanePushEvidenceRefsForAttempt = (
  store: StateStorePort,
  repository: string,
  attemptId: string,
): readonly string[] => {
  const read = readDispatchLanePushes(store);
  if (!read.ok) return [];
  const record = newestLanePushForAttempt(read.records, repository, attemptId);
  return record === undefined ? [] : lanePushEvidenceRefsOf(record);
};

/** One lease claim outcome through the scheduling engine. */
export type DispatchLeaseClaim =
  | { readonly ok: true; readonly leaseId: string; readonly heartbeatAt?: string }
  | {
      readonly ok: false;
      readonly code: string;
      readonly summary?: string;
      /** The live lease's holder on a `queue.single-flight` refusal (TDR-0027). */
      readonly holder?: string;
      /**
       * The declared error-table kind the refusal must preserve (GH-347 AC-F2-3,
       * DM-7): a `state.*` refusal keeps kind `state` and never becomes `queue`.
       */
      readonly kind?: "queue" | "state" | "input";
    };

/** One cancellable cadence wait; the composition owns the timer. */
export type DispatchCadenceWait = {
  readonly promise: Promise<void>;
  readonly cancel: () => void;
};

/**
 * The derived lease renewal cadence (GH-413 DEC-13, NFR-10):
 * `min(lane.liveness-interval, queue.lease-ttl / 2)`, so the heartbeat cannot
 * reach the TTL between renewals even when the liveness interval is at or above
 * it.
 */
export const dispatchRenewalCadenceMs = (livenessIntervalMs: number, leaseTtlMs: number): number =>
  Math.min(livenessIntervalMs, Math.floor(leaseTtlMs / 2));

/** The delivered terminal restart-budget exhaustion append (AC-F3-2). */
export type DispatchExhaustionRequest = {
  readonly ref: string;
  readonly runId: string;
  readonly restarts: number;
  readonly recordedAt: string;
};

/** The independently read truth the derivation and evidence consume. */
export type DispatchTruthReads = {
  readonly artifacts: DispatchRead<DispatchArtifactFacts>;
  readonly ledger: DispatchRead<DispatchLedgerFacts>;
  readonly tracker: DispatchRead<DispatchTrackerFacts>;
  readonly ci: DispatchRead<{ readonly verdict: "success" | "failure" }>;
  readonly verifyOutcome: DeliveryResultToken | null;
  /** The independently derived tracker truth token, when one was observed. */
  readonly trackerToken: DeliveryResultToken | null;
  readonly phasesComplete: boolean;
  /**
   * GH-596 (TDR-0097, API-04): the selected failed quality-gates gate-stop
   * fact, additive and optional. Present only when selection found a failed
   * quality-gates outcome recorded after the iteration's gate-stop reference
   * instant; absent for a pass, an absent or stale outcome, or no instant.
   */
  readonly gateStop?: {
    readonly outcome: RecordedGateOutcome;
    readonly recordedAt: string;
    readonly workflowState: "gates";
  };
};

/** The admission decision computed before any spawn or resume. */
export type DispatchAdmission =
  | {
      readonly admitted: true;
      readonly resumeMode?: DispatchResumeMode;
      readonly prefillCostAcknowledged?: boolean;
      readonly restarts?: number;
    }
  | {
      readonly admitted: false;
      readonly code:
        | "dispatch.restart-budget-exceeded"
        | "dispatch.resume-uneconomical"
        | "dispatch.state-unverified";
      readonly terminal?: boolean;
      readonly escalation?: string;
      readonly resumeMode?: DispatchResumeMode;
    };

/**
 * The admission preflight refusal.
 *
 * `trustedRefusal` is the narrow marker the CLI classifier honours only for
 * `config.credential.missing`; it lets the bounded credential prose past the
 * untrusted-config suppression. Provider and input refusals carry no marker.
 * The optional projection members are the forwarded credential projection
 * (DEC-14): they ride beside the marker as projection data on the reified
 * refusal.
 */
export type DispatchPreflightError = {
  readonly kind: "input" | "config" | "provider";
  readonly code: string;
  readonly summary?: string;
  readonly trustedRefusal?: true;
  readonly source?: string;
  readonly reason?: CredentialFailureReason;
  readonly remedy?: string;
};

/**
 * The admission preflight result: admitted, or a typed pre-session refusal.
 *
 * Distinct from `DispatchAdmission`: a preflight refusal appends no record and
 * runs before `claimLease`, while an admission refusal still records a pair.
 */
export type DispatchPreflightResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly error: DispatchPreflightError };

/** The optional admission precondition; production always supplies it. */
export type DispatchPreflightPort = () => Promise<DispatchPreflightResult>;

/**
 * The harness resolution facts the four pre-session harness refusals disclose
 * (GH-335 F-1/F-2, TDR-0041). The composition resolves them once per dispatch.
 */
export type DispatchHarnessFacts = {
  readonly kind: HarnessKind;
  readonly observedVersion: string | null;
  readonly versionVerdict: HarnessVersionVerdict;
  readonly mode: HarnessMode;
  /** The mode origin: the delivered default or a declared value (DEC-2). */
  readonly modeOrigin?: HarnessModeOrigin;
  /**
   * The effective version window the verdict was evaluated against and its
   * origin (GH-480; TDR-0091). Additive evidence for the attempt and lane
   * records and status; never a failure-envelope member.
   */
  readonly versionWindow: readonly string[];
  readonly versionWindowOrigin: HarnessVersionWindowOrigin;
};

/**
 * The lane/attempt record members for the effective window (GH-480; TDR-0091).
 *
 * Absent when the composition resolved no facts or a test double omits them, so
 * a pre-change record shape and every other surface stay byte-identical.
 */
const versionWindowMembers = (
  facts: DispatchHarnessFacts | undefined,
): { versionWindow?: readonly string[]; versionWindowOrigin?: HarnessVersionWindowOrigin } => {
  if (facts === undefined) return {};
  return {
    ...(facts.versionWindow === undefined ? {} : { versionWindow: facts.versionWindow }),
    ...(facts.versionWindowOrigin === undefined
      ? {}
      : { versionWindowOrigin: facts.versionWindowOrigin }),
  };
};

/** One pre-session harness admission refusal, classified and recordless. */
export type DispatchHarnessAdmissionError = {
  readonly kind: "harness" | "config" | "provider";
  readonly code: string;
  readonly summary?: string;
  readonly field?: string;
  readonly harness?: CommandFailureHarnessDetail;
};

/** The pre-session harness admission result. */
export type DispatchHarnessAdmissionResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly error: DispatchHarnessAdmissionError };

/**
 * The pre-session harness admission (GH-335 F-1, F-2; NFR-1): evaluated once,
 * before the lease claim and before any session. A refusal appends no attempt
 * record, claims no lease, and writes no telemetry.
 */
export type DispatchHarnessAdmissionPort = () => Promise<DispatchHarnessAdmissionResult>;

/**
 * The pre-session refusal identities that never append an attempt record
 * (GH-335): the four new harness refusals plus the invalid-identity and
 * unassigned-agent refusals the profile path produces.
 */
export const HARNESS_PRESESSION_REFUSAL_CODES = [
  "harness.version.unsupported",
  "harness.version.unknown",
  "harness.mode.unavailable",
  "harness.profile.model-unrepresentable",
  "provider.profile.invalid",
  "config.value.invalid",
] as const;

/**
 * The classified no-nomination refusal (GH-294 F-1, DEC-9; TDR-0028 D2).
 *
 * The refusal carries the resolve identity the provider-profile seam already
 * produced for the exact shape — never a new `dispatch.*` identity — and keeps
 * that identity's delivered exit projection. `unavailable` carries the
 * eligibility list the envelope renders in its refusal detail.
 */
export type DispatchNominationRefusal = {
  readonly code:
    | "provider.profile.absent"
    | "provider.profile.invalid"
    | "provider.profile.capability-denied"
    | "provider.profile.unavailable";
  readonly summary?: string;
  readonly eligibility?: readonly string[];
};

/** The nomination outcome: the admitted profile, or the classified refusal. */
export type DispatchNomination =
  | { readonly ok: true; readonly profile: string }
  | { readonly ok: false; readonly refusal: DispatchNominationRefusal };

/**
 * The nomination gate (TDR-0028 D1/D3): runs immediately after input
 * validation and before the credential preflight, the owner-hold gate, and the
 * lease/single-flight predicates. A refusal is a recordless, eventless,
 * spawnless pre-session refusal; an admission carries the profile that is
 * recorded on the attempt record. Resumes never re-nominate: the port is
 * consulted once per admission, never on the resume path of a recorded lane.
 */
export type DispatchNominatePort = () => DispatchNomination | Promise<DispatchNomination>;

/** The binding-coverage gate's result (GH-422 F-4). */
export type DispatchSeatBindingCoverageResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly summary: string };

/**
 * The binding-coverage gate (GH-422 F-4, DEC-5, DEC-14, DM-10).
 *
 * Runs immediately after the nomination and before the credential preflight,
 * the multi-repository refusal and the lease claim. The composed dispatch path
 * ALWAYS supplies it and that injection is asserted; its optionality is a
 * type-level affordance for the delivered unedited `runDispatch` doubles only.
 * Nothing inside the supported path conditions whether the check runs; a
 * composition that omits the gate is the declared fail-open residual and not a
 * supported dispatch configuration.
 */
export type DispatchSeatBindingCoveragePort = (input: {
  readonly profile?: string;
}) => DispatchSeatBindingCoverageResult | Promise<DispatchSeatBindingCoverageResult>;

/** Everything the one-shot run consumes; every field is injected. */
/**
 * The one provision-after-lease outcome (GH-404 F-2, F-8, DEC-8): either the
 * lane runs in its provisioned worktree (`mode: "worktree"` — the physical
 * path recorded additively on the lane record, DM-1, and applied to the
 * spawn/resume working directory, F-3), or the lane runs in the invoking
 * checkout exactly as today (`mode: "in-checkout"` — the disable-worktrees
 * exception shape and the DEC-8 pre-change context-less shape; no worktree is
 * created or referenced), or the provisioning was refused — final, carrying
 * the step's identity and detail; the engine releases the lease and surfaces
 * it without retrying (NFR-1).
 */
export type DispatchWorktreeProvisioning =
  | {
      readonly ok: true;
      readonly mode: "worktree";
      readonly worktreePath: string;
      /**
       * Whether THIS attempt created the worktree (GH-472 AC-05, DEC-06).
       * Absent reads as not created, so a reused worktree is never a cleanup
       * candidate.
       */
      readonly created?: boolean;
      /**
       * The lane-local configuration overlay admission fact (GH-660 API-3,
       * DEC-05): state and target path only, never a value or file content.
       */
      readonly overlay?: LaneWorktreeConfigOverlayFact;
    }
  | { readonly ok: true; readonly mode: "in-checkout" }
  | {
      readonly ok: false;
      readonly code: string;
      readonly detail: string;
      /** GH-666: additive recovery refusal path and closed reason when known. */
      readonly path?: string;
      readonly reason?: DispatchWorktreeRecoveryRefusalReason;
    };

/**
 * The dispatch-owned profile-window watch composition (GH-413 F-1..F-4, F-11;
 * DEC-3, DEC-5, DEC-11, DEC-13, DEC-20; TDR-0077). Absent keeps the delivered
 * one-shot path with no watch byte-for-byte; `lane.disable-peak-pausing` true
 * composes none.
 */
export type DispatchPeakWatchPorts = {
  /** False when `lane.disable-peak-pausing` is true: no automatic stop observation. */
  readonly watchEnabled: boolean;
  readonly rulesFor: (profile: string) => ProviderProfilePeakRules | undefined;
  /** F-16: a fresh rule read at each resume-admission evaluation. */
  readonly resumeRulesFor?: (profile: string) => ProviderProfilePeakRules | undefined;
  readonly zoneFactsFor?: (zone: string) => ProviderZoneFacts | undefined;
  readonly parks: () => readonly QueueParkRecord[];
  /** `recoverQueueParks` bound over the composition's park context. */
  readonly recoverParks: () =>
    | { readonly ok: true }
    | {
        readonly ok: false;
        readonly kind: "queue" | "state";
        readonly code: string;
        readonly stuck?: readonly string[];
      };
  /** An un-expired standing peak-window park blocks a resume/re-dispatch at admission. */
  readonly unexpiredStandingPark: (
    ref: string,
  ) => { readonly cause: string; readonly until?: string } | undefined;
  readonly stop: (input: {
    readonly handle?: HarnessSessionHandle;
    readonly sessionId?: string;
    readonly graceMs: number;
  }) => Promise<DispatchPeakStopAnswer>;
  readonly appendPark: (record: QueueParkRecord) => boolean;
  readonly appendRecovery: (record: QueueParkRecord) => boolean;
  /**
   * GH-557 AC-04/AC-05: the pause-episode close producer. When a resume closes
   * a standing lane-episode park, the composition appends exactly one
   * `delivery.resumed` frame to the parked ref's own capsule with the closed
   * `resumedBy` verdict. Absent keeps the delivered recovery append without a
   * frame; a failed append is non-gating beside the recovery record.
   */
  readonly appendResumeFrame?: (input: {
    readonly record: QueueParkRecord;
    readonly resumedBy: "window-end" | "daemon-recovery" | "operator";
    readonly runId: string;
  }) => void;
  /**
   * RFIND-23: the failed/absent pause-frame append warnings the composition
   * recorded during this invocation; drained once into the run's success
   * warnings so a refused or `capsule.folder-absent` append is disclosed
   * beside the unchanged outcome.
   */
  readonly takePauseDisclosureWarnings?: () => readonly string[];
  readonly holdActive: () => boolean;
  readonly newEpisodeId: (ref: string) => string;
  readonly branch: () => string;
  readonly resumeSession: (input: {
    readonly sessionRef: string;
    readonly branch: string;
  }) => Promise<boolean>;
  readonly reenter: (input: { readonly ref: string; readonly ordinal: number }) => Promise<boolean>;
  readonly restartCount: (ref: string) => number;
  readonly restartBound: () => number;
  readonly economics: (ref: string) => {
    readonly prefillCost: number | null;
    readonly uniqueProgress: number | null;
  };
  /** F-5a: production admits the automatic recovery by the restart budget only. */
  readonly recoveryAdmission?: "budget-only" | "budget-and-economics";
  readonly escalate: (input: {
    readonly code: string;
    readonly ref: string;
    readonly restarts: number;
  }) => void;
  /** GH-421 DEC-01/DEC-06: the pure seat-substitution seam the app layer injects. */
  readonly seatSubstitute?: PeakSeatSubstituteSeam;
  /** GH-421: the pure condition-observation seam (quota-exhausted / balance-below-floor). */
  readonly conditionsFor?: PeakConditionLookup;
  /** The lane's current seat bindings for the shared switch-or-park decision layer. */
  readonly seatsForLane?: (input: {
    readonly ref: string;
    readonly profile?: string;
    readonly seatSwitches: readonly DispatchSeatSwitch[];
  }) => readonly PeakWatchSeatBinding[];
  /** Whether a bound provider/provider condition is clear at a session boundary. */
  readonly availabilityFor?: (profile: string | undefined, provider: string) => boolean | undefined;
  /** Deterministic switch identity factory. */
  readonly newSwitchId?: (input: { readonly ref: string; readonly seat: string }) => string;
  /** Called after a seat switch lands so the app layer can update its binding context. */
  readonly onSeatSwitch?: (input: {
    readonly decision: PeakSeatSwitchDecision;
    readonly switches: readonly DispatchSeatSwitch[];
  }) => void;
  /** Called when an open switch closes at a session boundary (no switch event). */
  readonly onSeatReturn?: (input: {
    readonly ref: string;
    readonly seatSwitches: readonly DispatchSeatSwitch[];
  }) => void;
};

export type DispatchPorts = {
  readonly store: StateStorePort;
  readonly fenceToken: string;
  readonly harness: HarnessSessionPort;
  readonly harnessKind: HarnessKind;
  readonly descriptor: HarnessExecutionEnvironmentDescriptor;
  readonly prompt: string;
  readonly ref: string;
  readonly evidenceClass: DispatchEvidenceClass;
  readonly repository: string;
  readonly handoverState: DispatchHandoverState;
  readonly nowIso: () => string;
  /**
   * The nomination gate (GH-294 F-1, TDR-0028): the first admission predicate.
   * Absent keeps the delivered no-nomination behavior for pre-change suites.
   */
  readonly nominate?: DispatchNominatePort;
  /**
   * The binding-coverage gate (GH-422 F-4): mandatory wherever admission runs,
   * always supplied by the composed dispatch path and asserted there, optional
   * only as a type-level affordance for the delivered unedited doubles.
   */
  readonly seatBindingCoverage?: DispatchSeatBindingCoveragePort;
  /**
   * The recorded pass's inputs (GH-422 F-5, DEC-8): the one identity-only
   * projection and the binding set admission resolved. Absent keeps every
   * delivered double and every pre-change composition unchanged.
   */
  readonly seatBindingProjection?: SeatBindingProjectionReadPort;
  readonly seatBindingSet?: () => SeatBindingSet | undefined;
  /**
   * The multi-repository refusal (GH-412 F-8, DM-9, DEC-8): one bounded plan
   * read that precedes the claim and its queue-entry lookup. A refusal is
   * pre-session: no lease, spawn, resume, worktree, or record.
   */
  readonly multiRepositoryRefusal?: () =>
    | { readonly code: string; readonly summary?: string }
    | undefined;
  /**
   * The resolved base branch the lane was provisioned against (GH-412 DM-6):
   * written on every `active` lane record this invocation appends.
   */
  readonly baseRef?: string;
  readonly newAttemptId: () => string;
  readonly newDivergenceId: () => string;
  readonly readTruth: (input?: {
    readonly gateStopReferenceInstant?: string;
  }) => Promise<DispatchTruthReads>;
  readonly claimLease: () => DispatchLeaseClaim | Promise<DispatchLeaseClaim>;
  readonly releaseLease: (cause: "completed" | "aborted", expectedHeartbeatAt?: string) => boolean;
  /**
   * The run-path lease renewal (GH-413 DEC-13, DM-9): the delivered same-holder
   * `renewed` arm keyed on the invocation's own last heartbeat write. Absent
   * keeps the delivered no-renewal one-shot path byte-for-byte.
   */
  readonly renewLease?: (input: {
    readonly ref: string;
    readonly repository: string;
    readonly expectedHeartbeatAt: string;
  }) => DispatchLeaseRenewalOutcome | Promise<DispatchLeaseRenewalOutcome>;
  /** The resolved `queue.lease-ttl` the renewal cadence derives from. */
  readonly leaseTtlMs?: number;
  /**
   * The dispatch-owned window watch (GH-413 F-1..F-4). Absent keeps the
   * delivered one-shot path; the production composition supplies it unless
   * `lane.disable-peak-pausing` is true.
   */
  readonly peak?: DispatchPeakWatchPorts;
  readonly phaseLedger: DispatchPhaseLedger;
  /**
   * The admission precondition: resolves the truth-read credential and performs
   * one bounded read. It runs after harness/input validation and before
   * `claimLease`, spawn, or resume, and appends no record of its own.
   */
  readonly preflight?: DispatchPreflightPort;
  readonly admission?: () => DispatchAdmission;
  readonly initialRestarts?: number;
  readonly restartBudget?: number;
  readonly livenessIntervalMs?: number;
  /**
   * GH-426 F-1/F-2: the run-lifecycle read over the delivered
   * `session-introspection` family — the recorded session row's run start, run
   * end and outcome. Absent keeps the run path byte-identical to its delivered
   * self (every delivered resume cell re-run unedited proves it); present runs
   * the observation, so a resume's answer is produced only at the resumed run's
   * observed end.
   */
  readonly sessionActivityRead?: DispatchTranscriptRead;
  /**
   * GH-426 F-2: the harness's declared `session-introspection` capability,
   * injected as data (a per-kind predicate, the pattern of the last-message
   * query). A composed read implies the read exists; this member lets a
   * composition state the capability independently.
   */
  readonly supportsSessionIntrospection?: (kind: HarnessKind) => boolean;
  /**
   * GH-426 DM-4: `lane.resume-start-bound`, read once at composition like the
   * delivered `lane.*` keys and never looked up per observation.
   */
  readonly resumeStartBoundMs?: number;
  /**
   * The cancellable cadence wait the watcher polls on while `collect` is
   * pending. Composition supplies the real timer; a test supplies a fake.
   */
  readonly waitForCadence?: (cadenceMs: number) => DispatchCadenceWait;
  /**
   * The delivered terminal exhaustion append (`ensureEconomicsExhaustionRecord`)
   * invoked when restart admission refuses. Absent leaves the refusal recorded
   * without a terminal record; the composition owns the state write.
   */
  readonly ensureRestartExhaustion?: (input: DispatchExhaustionRequest) => boolean;
  readonly resumeAmplification?: string;
  readonly existingHandle?: HarnessSessionHandle;
  readonly resumePrompt?: string;
  readonly resumeMode?: DispatchResumeMode;
  readonly prefillCostAcknowledged?: boolean;
  /** The caller-supplied agent identity for this run (DEC-16); absent is role-less. */
  readonly harnessAgent?: string;
  /** The composition-resolved single-seat binding for this run (TDR-0040 A-4). */
  readonly harnessBinding?: HarnessSeatBinding;
  /**
   * The fresh-spawn title, supplied as a COMPOSITION fact (GH-347 DM-6,
   * TDR-0054). A role-less composition supplies none, so it stays role-less; a
   * resume never carries one.
   */
  readonly freshTitle?: string;
  /**
   * The advisory lane owner facts (GH-347 DM-1, TDR-0049): the composition's
   * process id and the declared start instant. Absent keeps the lane write off
   * (a direct composition that never gained a lane), never a fabricated owner.
   */
  readonly laneOwner?: {
    readonly processId: number;
    readonly startedAt: string;
  };
  /**
   * The resolved harness facts, read lazily: the admission writes them for the
   * run in flight, so a pre-session refusal discloses them and a success records
   * them on the attempt (GH-335 F-1/F-2, TDR-0041).
   */
  readonly harnessFacts?: () => DispatchHarnessFacts | undefined;
  /**
   * The one injected delay fact (GH-347 AC-F9-2, NFR-11). The admission fence
   * wait, the tracker ladder, and the terminate grace all go through it, so the
   * offline battery supplies a recorder and never waits on a wall clock.
   */
  readonly delay?: DispatchDelay;
  /** The pre-session harness admission; runs before the lease claim (NFR-1). */
  readonly harnessAdmission?: DispatchHarnessAdmissionPort;
  /**
   * The provision-after-lease port (GH-404 F-2, TC-WT-003): invoked exactly
   * once after the repository lease is claimed and before any phase, spawn, or
   * session, so the lease-first order is the engine's own sequence (NG-2).
   * Absent keeps the delivered in-checkout behaviour byte-for-byte — the
   * disable-worktrees exception shape (F-8, DEC-8); the escape hatch can never
   * lag the default because both bind at this one seam. A refusal is final:
   * the lease is released and the refusal surfaces — zero retries, zero
   * fallbacks, zero overrides (NFR-1).
   */
  readonly provisionWorktree?: () =>
    | DispatchWorktreeProvisioning
    | Promise<DispatchWorktreeProvisioning>;
  /**
   * The borrowed terminate grace (GH-347 DEC-4): `coordinator.kill-grace`
   * (20 000 ms default), reused rather than duplicated.
   */
  readonly killGraceMs?: number;
  /**
   * The delivered `economics.restart` append (GH-347 F-6): one record per
   * consumed ordinal with reason `watchdog.liveness-stalled`. Absent leaves the
   * ordinal consumed with no record; the composition owns the state write.
   */
  readonly appendRestart?: (input: {
    readonly ref: string;
    readonly runId: string;
    readonly sessionId: string;
    readonly ordinal: number;
    readonly reason: "watchdog.liveness-stalled" | "session-interrupted";
    readonly recordedAt: string;
  }) => boolean;
  /**
   * The one injected ensure-push capability (GH-386 F-1, DEC-1): post-session
   * and pre-classification, composed at the production edge over the adapters
   * push seam. Absent keeps the delivered no-act behavior for a composition
   * that declares no act (the daemon lane and pre-change compositions).
   */
  readonly pushParity?: DispatchPushParityPort;
  /**
   * GH-596 (DEC-02/DEC-04): the injected absolute host-load reader and the
   * resolved `lane.environmental-load-threshold` / `lane.environmental-cool-down`
   * values. Absent host load means only the cool-down arm can establish the
   * eligible-at condition; production supplies the reader and resolved values.
   */
  readonly hostLoad?: () => number;
  readonly environmentalLoadThreshold?: number;
  readonly environmentalCoolDownMs?: number;
  /**
   * GH-596 (DEC-03, API-03): the typed blocker publication port used only at
   * the third environmental stop; absent leaves the terminal classification
   * with no published blocker.
   */
  readonly publishBlocker?: (record: BlockerQuestionRecord) => boolean | Promise<boolean>;
};

/** The run result: classified data, or a pre-session/state refusal. */
export type DispatchRunResult =
  | {
      readonly ok: true;
      readonly data: DispatchEnvelopeData;
      readonly attempt: DispatchAttemptRecord;
      readonly projectionClass: ProjectionClass;
      /**
       * Bounded success warnings (GH-660 API-3): the lane worktree overlay
       * admission line names state and target path only.
       */
      readonly warnings?: readonly string[];
    }
  | {
      readonly ok: false;
      readonly error: {
        readonly kind: "input" | "queue" | "state" | "harness" | "dispatch" | "provider" | "config";
        readonly code: string;
        readonly summary?: string;
        /** The live lease's holder on a `queue.single-flight` refusal (TDR-0027). */
        readonly holder?: string;
        /** The eligibility list on a `provider.profile.unavailable` nomination refusal (GH-294, TDR-0027 detail). */
        readonly eligibility?: readonly string[];
        /** The narrow credential-refusal marker; set only for `config.credential.missing`. */
        readonly trustedRefusal?: true;
        /**
         * The forwarded credential projection (DEC-14): the three fields ride
         * beside the marker as projection data on the reified refusal.
         */
        readonly source?: string;
        readonly reason?: CredentialFailureReason;
        readonly remedy?: string;
        /** The four pre-session harness facts (TDR-0041); the four refusals only. */
        readonly harness?: CommandFailureHarnessDetail;
        /**
         * The lane worktree this attempt provisioned, carried on a failure after
         * provisioning so the composition can clean up only what it created
         * (GH-472 AC-05, DEC-06).
         */
        readonly provisioning?: DispatchFailureProvisioningFact;
        /** GH-666: the typed non-destructive provisioning refusal, when one carried path and reason. */
        readonly provisioningRefusal?: DispatchProvisioningRefusal;
      };
    };

/**
 * Map one pre-session refusal identity to its disclosed harness facts.
 *
 * Only the four new identities carry the member; the reused
 * `provider.profile.invalid` and the invalid-identity `config.value.invalid`
 * carry none (TDR-0040 A-2, TDR-0041).
 */
const isAdmissionRefusalCode = (
  code: string,
): code is
  | "dispatch.restart-budget-exceeded"
  | "dispatch.resume-uneconomical"
  | "dispatch.state-unverified" =>
  code === "dispatch.restart-budget-exceeded" ||
  code === "dispatch.resume-uneconomical" ||
  code === "dispatch.state-unverified";

export const harnessRefusalDetail = (
  code: string,
  facts: DispatchHarnessFacts | undefined,
): CommandFailureHarnessDetail | undefined => {
  if (facts === undefined) return undefined;
  switch (code) {
    case "harness.version.unsupported":
      return {
        kind: facts.kind,
        observedVersion: facts.observedVersion,
        versionVerdict: "outside",
      };
    case "harness.version.unknown":
      return { kind: facts.kind, observedVersion: null, versionVerdict: "indeterminate" };
    case "harness.mode.unavailable":
      return {
        kind: facts.kind,
        observedVersion: facts.observedVersion,
        versionVerdict: "inside",
        mode: facts.mode,
      };
    case "harness.profile.model-unrepresentable":
      return {
        kind: facts.kind,
        observedVersion: facts.observedVersion,
        versionVerdict: "inside",
        mode: facts.mode,
      };
    default:
      return undefined;
  }
};

const projectionOf = (value: DispatchToken): ProjectionClass => {
  const row = DELIVERY_RESULT_TAXONOMY.find((entry) => entry.token === value);
  if (row === undefined) throw new Error("delivery-result token is not in the taxonomy");
  return row.projectionClass;
};

/** Bound, single-line, secret-free `last_message` (NFR-4, NFR-7). */
export const boundLastMessage = (message: string): string => {
  const single = message.replace(/[\r\n]+/gu, " ").trim();
  return single.length <= DISPATCH_MAX_LAST_MESSAGE_CHARS
    ? single
    : `${single.slice(0, DISPATCH_MAX_LAST_MESSAGE_CHARS)}…[truncated]`;
};

const errorOf = (derivation: {
  readonly lastMessage: string;
  readonly errorCode: string;
  readonly detail?: NonNullable<DispatchEnvelopeError["detail"]>;
}): NonNullable<DispatchEnvelopeData["error"]> => {
  const stateFailure = derivation.errorCode === "dispatch.state-unverified";
  return {
    code: derivation.errorCode,
    category: stateFailure ? "platform" : "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint: stateFailure
      ? "Repair the named unreadable read and re-run the dispatch; a verdict requires readable truth."
      : "Resolve the named dispatch condition and retry; the attempt was recorded.",
    summary: boundLastMessage(derivation.lastMessage),
    ...(derivation.detail === undefined ? {} : { detail: derivation.detail }),
  };
};

/** The completed harness outcome; delivered evidence is evaluated at record time. */
const COMPLETED_OUTCOME = HARNESS_OUTCOMES[0];

/**
 * Build the envelope error from the declared table row. Used when the delivered
 * attempt must name an underlying state identity other than its derived token.
 */
const errorFromTable = (
  code: string,
  lastMessage: string,
): NonNullable<DispatchEnvelopeData["error"]> => {
  const row = ERROR_TABLE.find((entry) => entry.code === code);
  if (row === undefined) return errorOf({ lastMessage, errorCode: code });
  return {
    code: row.code,
    category: row.category,
    retryable: row.retryable,
    consequence: row.consequence,
    remediationHint: row.remediationHint,
    summary: boundLastMessage(lastMessage),
  };
};

/**
 * Delivered evidence (F-4.1): the shared classifier outcome is `completed` at
 * record time and the phase ledger is readable with progress or a complete
 * total. The persisted attempt outcome is never an input.
 */
const isDeliveredEvidence = (input: {
  readonly outcome: HarnessOutcome;
  readonly ledger: DispatchRead<DispatchLedgerFacts>;
}): boolean => {
  if (input.outcome !== COMPLETED_OUTCOME) return false;
  if (!input.ledger.ok) return false;
  return (
    input.ledger.value.progressed ||
    (input.ledger.value.total > 0 && input.ledger.value.completed === input.ledger.value.total)
  );
};

/**
 * The failing read family of the delivered closed read set.
 *
 * Only `tracker` and `artifact` are reachable here: `isDeliveredEvidence`
 * already requires a readable ledger, and the derivation yields
 * `state-unverified` only from an unreadable ledger, tracker, or artifact read.
 * A `ci`-only failure is not a truth-read family (the spec forbids a `ci`
 * reason), so it contributes no reference instead of being mislabelled.
 */
const unreadableTruthReason = (reads: DispatchTruthReads): "tracker" | "artifact" | undefined => {
  if (!reads.tracker.ok) return "tracker";
  if (!reads.artifacts.ok) return "artifact";
  return undefined;
};

/** The delivered-evidence divergence shape used for per-work-item dedupe. */
const isDeliveredEvidenceDivergence = (
  record: {
    readonly state: string;
    readonly comparisonClass: string;
    readonly engineToken: string;
    readonly comparisonToken: string | null;
    readonly repository: string;
    readonly ref: string;
  },
  repository: string,
  ref: string,
): boolean =>
  record.state === "open" &&
  record.comparisonClass === "not-applicable" &&
  record.engineToken === su &&
  record.comparisonToken === null &&
  record.repository === repository &&
  record.ref === ref;

/**
 * The additive bounded detail for the pre-session spawn failure (DM-3, NFR-6):
 * identifiers only, single-line, and clamped to `DISPATCH_MAX_ERROR_DETAIL_CHARS`.
 */
const detailOf = (failure: HarnessFailure): NonNullable<DispatchEnvelopeError["detail"]> => {
  const singleLine = (value: string): string => value.replace(/[\r\n]+/gu, " ").trim();
  // The attempt-stage detail slot keeps its delivered two-value kind; a provider
  // identity reaches only the pre-session path, which carries no detail member.
  const kind: "harness" | "config" = failure.kind === "harness" ? "harness" : "config";
  let code = singleLine(failure.code);
  let field = failure.field === undefined ? undefined : singleLine(failure.field);
  const size = (): number =>
    JSON.stringify({ kind, code, ...(field === undefined ? {} : { field }) }).length;
  while (size() > DISPATCH_MAX_ERROR_DETAIL_CHARS && field !== undefined && field.length > 0) {
    field = field.slice(0, -1);
  }
  if (field !== undefined && field.length === 0) field = undefined;
  while (size() > DISPATCH_MAX_ERROR_DETAIL_CHARS && code.length > 0) {
    code = code.slice(0, -1);
  }
  return { kind, code, ...(field === undefined ? {} : { field }) };
};

const comparisonFor = (input: {
  readonly token: DispatchToken;
  readonly errorCode?: string;
  readonly reads: DispatchTruthReads;
  readonly urlResolved: boolean;
}) => {
  switch (input.errorCode) {
    case "dispatch.state-unverified":
    case "dispatch.session.spawn-failed":
    case "dispatch.resume-uneconomical":
      return buildComparisonRecord({
        kind: "dispatch-derived-failure",
        engineToken: f,
        reason: "comparison-source-unavailable",
      });
    case "dispatch.restart-budget-exceeded":
      return buildComparisonRecord({
        kind: "not-applicable",
        engineToken: mr,
        reason: "dispatch-session-family",
      });
    default:
      break;
  }
  const family = dispatchFamilyOf(input.token);
  if (family === "tracker-pr") {
    const independent = input.reads.trackerToken ?? (input.token === pou ? po : input.token);
    return buildComparisonRecord({
      kind: "tracker-truth",
      engineToken: input.token,
      trackerToken: independent,
      urlResolved: input.urlResolved,
    });
  }
  if (family === "verify") {
    return input.token === su
      ? buildComparisonRecord({
          kind: "dispatch-derived-failure",
          engineToken: f,
          reason: "comparison-source-unavailable",
        })
      : buildComparisonRecord({
          kind: "verify-change",
          engineToken: input.token,
          ledgerOutcome: input.reads.verifyOutcome,
        });
  }
  return buildComparisonRecord({
    kind: "not-applicable",
    engineToken: input.token,
    reason: "dispatch-session-family",
  });
};

const staleReads = (): DispatchTruthReads => ({
  artifacts: { ok: false, reason: "artifact" },
  ledger: { ok: false, reason: "ledger" },
  tracker: { ok: false, reason: "tracker" },
  ci: { ok: false, reason: "state" },
  verifyOutcome: null,
  trackerToken: null,
  phasesComplete: false,
});

/**
 * Append the delivered terminal exhaustion record through the composition's
 * state seam and name the evidence reference honestly: an absent or failed
 * append is recorded as unrecorded, never claimed as landed.
 */
const ensureExhaustion = (
  ports: DispatchPorts,
  runId: string,
  restarts: number,
  recordedAt: string,
): string => {
  const ensured =
    ports.ensureRestartExhaustion?.({
      ref: ports.ref,
      runId,
      restarts,
      recordedAt,
    }) ?? false;
  return ensured ? "economics:exhaustion" : "economics:exhaustion-unrecorded";
};

/** The corroboration facts derived from the truth reads (AC-F4-4). */
const corroborationFactsOf = (reads: DispatchTruthReads): CorroborationFacts => ({
  "pm-notes": reads.ledger.ok ? (reads.phasesComplete ? "satisfied" : "unsatisfied") : "unreadable",
  tracker: reads.tracker.ok ? "satisfied" : "unreadable",
  ci: reads.ci.ok
    ? reads.ci.value.verdict === "success"
      ? "satisfied"
      : "unsatisfied"
    : "unreadable",
});

/**
 * The adapter's own terminate-capability declaration (GH-347 F-5, DM-5,
 * AC-F5-4).
 *
 * A session port that carries a capability declaration is authoritative: an
 * absent `terminate` operation means the engine starts no second session. A
 * port that declares nothing keeps the delivered restart behaviour — the
 * default direction is never "incapable", which would silently stop restarting
 * on a capable adapter. That fail-open default is reachable only by an
 * explicitly undeclared double: every production adapter declares on its port
 * and the production composition never mounts an undeclared port, held by the
 * adapter-port declaration suite and the dispatch-composition wiring suite.
 */
const declaresTerminate = (port: HarnessSessionPort): boolean => {
  const operations = port.capabilities?.supportedOperations;
  return operations === undefined ? true : operations.includes("terminate");
};

/** Map the harness liveness report into the dispatch liveness readings. */
const livenessReadings = (
  readings: readonly {
    readonly kind: "session-traffic" | "worktree-activity" | "process";
    readonly status: "sourced" | "absent";
    readonly value?: number;
    readonly reason?: string;
  }[],
): readonly DispatchLivenessReading[] =>
  readings.map((reading) => {
    const signal =
      reading.kind === "session-traffic"
        ? ("session-traffic" as const)
        : reading.kind === "worktree-activity"
          ? ("worktree-activity" as const)
          : ("token-delta" as const);
    if (reading.status === "sourced") {
      return { signal, status: "sourced" as const, value: reading.value ?? 0 };
    }
    return {
      signal,
      status: "absent" as const,
      reason: reading.reason === "harness-unsupported" ? "harness-unsupported" : "not-observed",
    };
  });

/**
 * Run one dispatch.
 *
 * A pre-session refusal (conflicting lease before a spawn) returns an error and
 * appends no attempt record. A spawn failure, a spawn refusal, a post-spawn
 * `collect` failure, and an unverifiable truth read are attempt-stage outcomes:
 * they append exactly one attempt record and return a classified envelope.
 */
const runDispatchOnce = async (
  ports: DispatchPorts,
  out: { provisioning?: DispatchFailureProvisioningFact },
): Promise<DispatchRunResult> => {
  // Nomination gate (GH-294 F-1, TDR-0028 D1): the first admission predicate —
  // before the credential preflight, the owner-hold gate, and the lease claim.
  // A refusal here is pre-session: no lease, attempt, lane, or queue record, no
  // event, no spawn.
  let nomination: { readonly profile: string } | undefined;
  if (ports.nominate !== undefined) {
    const nominated = await ports.nominate();
    if (!nominated.ok) {
      return {
        ok: false,
        error: {
          kind: "provider",
          code: nominated.refusal.code,
          ...(nominated.refusal.summary === undefined
            ? {}
            : { summary: nominated.refusal.summary }),
          ...(nominated.refusal.eligibility === undefined
            ? {}
            : { eligibility: nominated.refusal.eligibility }),
        },
      };
    }
    nomination = { profile: nominated.profile };
  }

  // The binding-coverage gate (GH-422 F-4, DEC-5): immediately after the
  // nomination and before the multi-repository refusal, the credential
  // preflight, the harness admission and the one lease claim. A refusal is
  // pre-session on the delivered `provider.profile.invalid`: no lease,
  // worktree, attempt, divergence, handover, lane or queue record, no event,
  // no spawn and no resume.
  if (ports.seatBindingCoverage !== undefined) {
    const coverage = await ports.seatBindingCoverage(
      nomination === undefined ? {} : { profile: nomination.profile },
    );
    if (!coverage.ok) {
      return {
        ok: false,
        error: {
          kind: "provider",
          code: "provider.profile.invalid",
          summary: coverage.summary,
        },
      };
    }
  }

  // The multi-repository refusal (GH-412 F-8): the one bounded plan read runs
  // before the claim (and therefore before its queue-entry lookup). A refusal
  // is pre-session and appends nothing.
  if (ports.multiRepositoryRefusal !== undefined) {
    const refusal = ports.multiRepositoryRefusal();
    if (refusal !== undefined) {
      return {
        ok: false,
        error: {
          kind: "dispatch",
          code: refusal.code,
          ...(refusal.summary === undefined ? {} : { summary: refusal.summary }),
        },
      };
    }
  }

  // Admission precondition: a refusal here is pre-session. It runs before the
  // lease claim and before any spawn, resume, attempt, or divergence record.
  if (ports.preflight !== undefined) {
    const preflight = await ports.preflight();
    if (!preflight.ok) return { ok: false, error: preflight.error };
  }

  // The harness admission (GH-335 F-1/F-2, NFR-1): the version gate and the
  // mode availability are evaluated once, before the lease claim and before any
  // session-bearing child process. A refusal claims no lease, appends no
  // attempt record, and writes no telemetry.
  if (ports.harnessAdmission !== undefined) {
    const admitted = await ports.harnessAdmission();
    if (!admitted.ok) {
      return {
        ok: false,
        error: {
          kind: admitted.error.kind,
          code: admitted.error.code,
          ...(admitted.error.summary === undefined ? {} : { summary: admitted.error.summary }),
          ...(admitted.error.field === undefined ? {} : { field: admitted.error.field }),
          ...(admitted.error.harness === undefined ? {} : { harness: admitted.error.harness }),
        },
      };
    }
  }

  // GH-413 DEC-22, AC-F3-4: an un-expired standing peak-window park is a
  // pre-session refusal at resume/re-dispatch admission, beside the other
  // admission refusals and before any session, lease claim, or record. It
  // writes nothing; `lanes` and `board` keep showing the lane parked.
  if (ports.peak !== undefined) {
    const standing = ports.peak.unexpiredStandingPark(ports.ref);
    if (standing !== undefined) {
      return {
        ok: false,
        error: {
          kind: "dispatch",
          code: "dispatch.resume-parked",
          summary:
            standing.cause === "owner-hold"
              ? `standing owner-hold park; resume by the operator (queue release ${ports.ref} --holder <operator>)`
              : `standing ${standing.cause} park${
                  standing.until === undefined ? "" : ` until ${standing.until}`
                }; resume after it ends`,
        },
      };
    }
  }

  const claimed = await ports.claimLease();
  if (!claimed.ok) {
    return {
      ok: false,
      error: {
        // The claim's declared kind is preserved (GH-347 AC-F2-3): a state
        // failure stays `state` at exit 2 and is never relabelled `queue`.
        kind: claimed.kind ?? "queue",
        code: claimed.code,
        ...(claimed.summary === undefined ? {} : { summary: claimed.summary }),
        ...(claimed.holder === undefined ? {} : { holder: claimed.holder }),
      },
    };
  }

  let releaseCause: "completed" | "aborted" = "aborted";
  let leaseHeartbeatAt = claimed.heartbeatAt;
  let leaseLost = false;
  let leaseRenewalFailure: string | undefined;
  let peakEpisode: DispatchEpisodeFact | undefined;
  /** GH-421: the generalized park episode sentence facts across the three causes. */
  let parkSummary:
    | {
        readonly cause: string;
        readonly until?: string;
        readonly topUp?: string;
        resumedAt?: string;
        refusal?: string;
      }
    | undefined;
  const setParkSummary = (park: QueueParkRecord): void => {
    parkSummary = {
      cause: park.cause,
      ...(park.until === undefined ? {} : { until: park.until }),
      ...(park.cause === "balance-below-floor" ? { topUp: "below-floor:top-up" } : {}),
    };
  };
  let pendingRecovery: QueueParkRecord | undefined;
  let pendingResumeAt: string | undefined;
  let pendingPreservation: "preserved" | "session-state-not-preserved" | undefined;
  let peakRecoveryAppendFailed = false;
  /** The one episode sentence appended to the delivered summary (GH-413 DM-5). */
  const episodeSummary = (): string => {
    if (parkSummary !== undefined) {
      if (parkSummary.cause === "balance-below-floor") {
        return ` (balance-below-floor: parked until top-up ${parkSummary.topUp ?? "below-floor:top-up"}; no automatic resume)`;
      }
      const base = ` (${parkSummary.cause}: paused until ${parkSummary.until ?? "an unrecorded end"}`;
      if (parkSummary.refusal !== undefined) {
        return `${base}; recovery refused: ${parkSummary.refusal})`;
      }
      if (parkSummary.resumedAt !== undefined) {
        return `${base}; resumed at ${parkSummary.resumedAt})`;
      }
      return `${base})`;
    }
    if (peakEpisode === undefined) return "";
    const base = ` (${peakEpisode.cause}: paused until ${peakEpisode.until}`;
    if (peakEpisode.refusal !== undefined) {
      return `${base}; recovery refused: ${peakEpisode.refusal})`;
    }
    if (peakEpisode.resumedAt !== undefined) {
      return `${base}; resumed at ${peakEpisode.resumedAt})`;
    }
    return `${base})`;
  };
  const lastRenewalAtMs =
    claimed.heartbeatAt === undefined
      ? Date.parse(ports.nowIso())
      : Date.parse(claimed.heartbeatAt);
  const renewalCadenceMs = dispatchRenewalCadenceMs(
    ports.livenessIntervalMs ?? 30_000,
    ports.leaseTtlMs ?? 90_000,
  );
  const renewalTtlMs = ports.leaseTtlMs ?? 90_000;
  // GH-611 TDR-0078 D10 A-2: a state.lock.busy refusal retries one derived
  // retry step after the refusal returns; every other failure keeps the next
  // cadence, and a landed renewal returns to the cadence.
  const renewalRetryStepMs = Math.max(1, Math.floor(renewalTtlMs / 8));
  let renewalDueAtMs = Number.isFinite(lastRenewalAtMs)
    ? lastRenewalAtMs + renewalCadenceMs
    : Number.NEGATIVE_INFINITY;
  /**
   * Renew at most once per renewal cadence through the delivered path
   * (DEC-13): a no-op when the live lease's latest heartbeat is not this
   * invocation's own last write, and never an acquire, takeover, or displace.
   */
  const maybeRenewLease = async (): Promise<void> => {
    const renew = ports.renewLease;
    if (renew === undefined || leaseHeartbeatAt === undefined || leaseLost) return;
    const nowMs = Date.parse(ports.nowIso());
    if (!Number.isFinite(nowMs)) return;
    if (nowMs < renewalDueAtMs) return;
    const attemptStartMs = nowMs;
    const outcome = await renew({
      ref: ports.ref,
      repository: ports.repository,
      expectedHeartbeatAt: leaseHeartbeatAt,
    });
    if (outcome.ok) {
      leaseHeartbeatAt = outcome.heartbeatAt;
      renewalDueAtMs = attemptStartMs + renewalCadenceMs;
      return;
    }
    if ("result" in outcome) {
      leaseLost = true;
      return;
    }
    // A renewal failure is surfaced as bounded lease evidence; the run does
    // not silently continue on a stale lease.
    leaseRenewalFailure = outcome.code;
    if (outcome.code === "state.lock.busy") {
      const returnedAtMs = Date.parse(ports.nowIso());
      const baseMs = Number.isFinite(returnedAtMs) ? returnedAtMs : attemptStartMs;
      renewalDueAtMs = baseMs + renewalRetryStepMs;
    } else {
      renewalDueAtMs = attemptStartMs + renewalCadenceMs;
    }
  };
  type RenewalAwareWait = {
    readonly promise: Promise<void>;
    readonly cancel?: () => void;
  };
  /**
   * Spend one loop-owned wait, waking early for a renewal deadline and
   * re-waiting the remainder. A wake that only renews advances no owned count
   * and shortens no delivered wait (TDR-0078 D10 A-2, C-8).
   */
  const waitForOwnSpan = async (
    ownMs: number,
    beginWait: (ms: number) => RenewalAwareWait | undefined,
    options: {
      readonly isStopped?: () => boolean;
      readonly onWait?: (cancel?: () => void) => void;
    } = {},
  ): Promise<boolean> => {
    let remaining = Math.max(1, ownMs);
    let lastNow = Date.parse(ports.nowIso());
    const consumeClock = (instant: number): void => {
      if (Number.isFinite(lastNow) && Number.isFinite(instant) && instant > lastNow) {
        remaining = Math.max(0, remaining - (instant - lastNow));
      }
      if (Number.isFinite(instant)) lastNow = instant;
    };
    for (;;) {
      if (options.isStopped?.() === true) return true;
      await maybeRenewLease();
      consumeClock(Date.parse(ports.nowIso()));
      if (options.isStopped?.() === true) return true;
      if (remaining <= 0) return true;
      const now = Date.parse(ports.nowIso());
      let waitMs = Math.max(1, Math.ceil(remaining));
      if (
        ports.renewLease !== undefined &&
        leaseHeartbeatAt !== undefined &&
        !leaseLost &&
        Number.isFinite(now) &&
        Number.isFinite(renewalDueAtMs)
      ) {
        const renewalRemaining = renewalDueAtMs - now;
        waitMs =
          renewalRemaining > 0 ? Math.min(waitMs, Math.max(1, Math.ceil(renewalRemaining))) : 1;
      }
      const wait = beginWait(waitMs);
      if (wait === undefined) return false;
      options.onWait?.(wait.cancel);
      await wait.promise;
      options.onWait?.(undefined);
      if (options.isStopped?.() === true) return true;
      const after = Date.parse(ports.nowIso());
      const advanced = Number.isFinite(lastNow) && Number.isFinite(after) && after > lastNow;
      if (advanced) {
        remaining = Math.max(0, remaining - (after - lastNow));
        lastNow = after;
      } else {
        // A deterministic fake wait that resolves without advancing the
        // injected clock still spends the bounded wait it was asked for.
        remaining = Math.max(0, remaining - waitMs);
        if (Number.isFinite(after)) lastNow = after;
      }
      if (remaining <= 0) return true;
    }
  };
  try {
    // GH-495 F-1: mint the attempt identity BEFORE provisioning, so the
    // worktree record the engine appends after provisioning names the same
    // attempt the session will carry. Minting it here keeps the delivered
    // lease-first order and the in-checkout shape byte-for-byte.
    const attemptId = ports.newAttemptId();
    // The lane's worktree provisioning (GH-404 F-2, TC-WT-003): strictly after
    // the lease claim — the lease-first order is this engine's own sequence
    // (NG-2) — and before the first phase, spawn, or session. Absent keeps the
    // in-checkout shape byte-for-byte (F-8); a refusal releases the lease and
    // surfaces as a refusal, never a retry or fallback (NFR-1).
    const provisioned =
      ports.provisionWorktree === undefined ? undefined : await ports.provisionWorktree();
    if (provisioned !== undefined && !provisioned.ok) {
      const provisioningRefusal: DispatchProvisioningRefusal | undefined =
        provisioned.path !== undefined && provisioned.reason !== undefined
          ? { path: provisioned.path, code: provisioned.code, reason: provisioned.reason }
          : undefined;
      return {
        ok: false,
        error: {
          kind: "dispatch",
          code: "dispatch.session.spawn-failed",
          summary: `the lane worktree could not be provisioned (${provisioned.code}): ${provisioned.detail}`,
          ...(provisioningRefusal === undefined ? {} : { provisioningRefusal }),
        },
      };
    }
    const provisionedWorktree =
      provisioned === undefined || !provisioned.ok || provisioned.mode !== "worktree"
        ? undefined
        : provisioned;
    // The cleanup fact (GH-472 AC-05): the failure result names the path this
    // attempt provisioned and whether this attempt created it.
    if (provisionedWorktree !== undefined) {
      out.provisioning = {
        path: provisionedWorktree.worktreePath,
        created: provisionedWorktree.created === true,
        acquired: false,
        activeRecord: "not-attempted",
        attemptId,
      };
    }
    const laneWorktreePath = provisionedWorktree?.worktreePath;
    // A refused lane-worktree append never aborts a valid dispatch (the adoption
    // arm reuses the unrecorded worktree on the next attempt), but it is
    // disclosed on the attempt as bounded evidence instead of being silent
    // (GH-495 RFIND-15).
    let laneWorktreeAppendFailed = false;
    // GH-495 F-1, API-01: the durable lane-worktree fact. Appended immediately
    // after a successful `mode: "worktree"` provisioning and before the first
    // spawn, so a spawn-stage failure or a dead CLI never poisons the retry: the
    // newest record's path is reusable by the next dispatch. Append-only
    // (`immutable: false`), so a second provisioning append for the same ref is
    // a new record, never `state.write.failed`. Owner facts are required of the
    // record; a composition without them keeps the in-checkout shape and writes
    // nothing (the lane record's own rule).
    if (provisionedWorktree !== undefined && ports.laneOwner !== undefined) {
      const worktreeRecord = appendDispatchLaneWorktree(ports.store, ports.fenceToken, {
        schema: DISPATCH_LANE_WORKTREE_PAYLOAD_SCHEMA,
        ref: ports.ref,
        repository: ports.repository,
        attemptId,
        owner: ports.laneOwner,
        harnessKind: ports.harnessKind,
        worktreePath: provisionedWorktree.worktreePath,
        ...(ports.baseRef === undefined ? {} : { baseRef: ports.baseRef }),
        ...(nomination === undefined ? {} : { providerProfile: nomination.profile }),
        recordedAt: ports.nowIso(),
      });
      if (!worktreeRecord.ok) laneWorktreeAppendFailed = true;
    }
    // The worktree-scoped descriptor (GH-404 F-3): a provisioned lane's
    // working directory IS its worktree, for the fresh spawn and every restart
    // resume. Absent keeps the delivered descriptor byte-for-byte (F-8).
    const laneDescriptor =
      provisionedWorktree === undefined
        ? ports.descriptor
        : { ...ports.descriptor, workDirectory: provisionedWorktree.worktreePath };
    const now = ports.nowIso();
    let restarts = ports.initialRestarts ?? 0;
    // GH-596 (DEC-03): readmissionCount is lane-scoped, read once from the
    // newest lane record for this repository and ref (absent 0), carried on
    // each later lane record and never reset by a prompt resume.
    let readmissionCount = 0;
    let carriedSeatSwitches: readonly DispatchSeatSwitch[] = [];
    const laneRead = readDispatchLanes(ports.store);
    if (laneRead.ok) {
      for (let index = laneRead.records.length - 1; index >= 0; index -= 1) {
        const candidate: DispatchLaneRecord | undefined = laneRead.records[index];
        if (
          candidate !== undefined &&
          candidate.repository === ports.repository &&
          candidate.ref === ports.ref
        ) {
          readmissionCount = candidate.readmissionCount ?? 0;
          carriedSeatSwitches = candidate.seatSwitches ?? [];
          break;
        }
      }
    }
    let seatSwitches: readonly DispatchSeatSwitch[] = [...carriedSeatSwitches];
    // GH-421 RFIND-37: a carried open switch for the running seat binds this
    // invocation from the start (first spawn/resume), not only after the watch
    // observes it. reconcileSeatReturn closes it between sessions once
    // availabilityFor reports the bound provider clear.
    const boundBinding = ports.harnessBinding;
    let activeBinding: HarnessSeatBinding | undefined = boundBinding;
    if (boundBinding !== undefined) {
      let openForSeat: DispatchSeatSwitch | undefined;
      for (const entry of carriedSeatSwitches) {
        if (entry.endedAt === undefined && entry.seat === boundBinding.seat) {
          openForSeat = entry;
        }
      }
      if (openForSeat !== undefined) {
        activeBinding = { ...boundBinding, resolvedModel: openForSeat.toModel };
      }
    }
    const seatSwitchMembers = (): { readonly seatSwitches: readonly DispatchSeatSwitch[] } => ({
      seatSwitches: [...seatSwitches].slice(-DISPATCH_MAX_SEAT_SWITCHES),
    });
    const baseSeatBindings = (): readonly PeakWatchSeatBinding[] => {
      const binding = activeBinding;
      if (binding === undefined) return [];
      const slash = binding.resolvedModel.indexOf("/");
      if (slash <= 0) return [];
      const provider = binding.resolvedModel.slice(0, slash);
      return [
        {
          seat: binding.seat,
          provider,
          model: binding.resolvedModel,
          ...(nomination === undefined ? {} : { profile: nomination.profile }),
        },
      ];
    };
    const currentSeatBindings = (): readonly PeakWatchSeatBinding[] => {
      const peak = ports.peak;
      if (peak?.seatsForLane !== undefined) {
        return peak.seatsForLane({
          ref: ports.ref,
          ...(nomination === undefined ? {} : { profile: nomination.profile }),
          seatSwitches,
        });
      }
      return baseSeatBindings();
    };
    const reconcileSeatReturn = (): void => {
      const peak = ports.peak;
      if (peak === undefined) return;
      if (!seatSwitches.some((entry) => entry.endedAt === undefined)) return;
      const reconciled = reconcileSeatSwitches({
        lane: {
          ref: ports.ref,
          ...(nomination === undefined ? {} : { providerProfile: nomination.profile }),
          seatSwitches,
        },
        rulesFor: peak.resumeRulesFor ?? peak.rulesFor,
        ...(peak.zoneFactsFor === undefined ? {} : { zoneFactsFor: peak.zoneFactsFor }),
        nowMs: Date.parse(ports.nowIso()),
        nowIso: ports.nowIso,
        ...(peak.availabilityFor === undefined ? {} : { availabilityFor: peak.availabilityFor }),
      });
      if (reconciled === seatSwitches) return;
      const closed = reconciled.filter(
        (entry) =>
          entry.endedAt !== undefined &&
          seatSwitches.some(
            (open) => open.switchId === entry.switchId && open.endedAt === undefined,
          ),
      );
      seatSwitches = reconciled;
      if (closed.length > 0) {
        const closedSeats = new Set(closed.map((entry) => entry.seat));
        const currentBinding = activeBinding;
        if (currentBinding !== undefined && closedSeats.has(currentBinding.seat)) {
          const closedEntry = closed.find((entry) => entry.seat === currentBinding.seat);
          activeBinding =
            closedEntry?.fromModel === undefined
              ? boundBinding
              : { ...currentBinding, resolvedModel: closedEntry.fromModel };
        }
        peak.onSeatReturn?.({ ref: ports.ref, seatSwitches });
      }
    };
    /** The terminal stop fields of the final classification (non-env or the bound). */
    let terminalStop:
      | {
          readonly stopCause: DispatchStopCause;
          readonly parkReason: DispatchStopParkReason;
          readonly eligibleAt?: DispatchEligibleAt;
        }
      | undefined;
    // Whether this invocation has already acquired a session: a LATER
    // acquisition is a qualifying write moment for the recorded pass, the first
    // one is not (GH-422 F-5, DEC-8, NFR-4).
    let acquiredEarlier = false;
    // The persisted total after this dispatch (the recorded count plus the
    // ordinals this invocation consumes); the envelope reports it.
    const persistedRestarts = restarts;
    let laneAppendFailed = false;
    // A seat-binding verification append that the store refused is disclosed as
    // bounded evidence; the pass never silently drops its one fact (review F-12).
    let seatBindingAppendFailed = false;
    // The 1-based iteration ordinal within this dispatch; phase 5 increments it
    // per consumed restart.
    let iterationOrdinal = 1;
    /**
     * The stalled iterations' liveness/termination evidence, carried forward so
     * a restarted stall stays durable on the terminal attempt (GH-347 F-5,
     * AC-F5-1, §10).
     */
    const carriedStallRefs: string[] = [];
    let heldSession: HarnessSessionHandle | undefined;
    const budget = ports.restartBudget ?? 0;
    let resumeMode = ports.resumeMode;
    let prefillCostAcknowledged = ports.prefillCostAcknowledged;
    /**
     * GH-426 DM-1, DEC-5, DEC-12: the run this attempt's TERMINAL iteration
     * observed from its start to its end. Set only by an observed resumed run;
     * never inferred from the previous lane record and never minted.
     */
    let observedRun: DispatchObservedRun | undefined;
    /**
     * GH-426 DEC-4, DM-5: the not-observed answer appends no terminal lane
     * record, so the lane stays `active` from its acquisition record.
     */
    let suppressTerminalLaneRecord = false;
    /** GH-426 DEC-6: the observation is composed only when the read is. */
    const observationActive = ports.sessionActivityRead !== undefined;
    /** GH-426 F-2: the observation cadence is the delivered liveness interval. */
    const observationCadenceMs = ports.livenessIntervalMs ?? 30_000;
    // The session identities this attempt held, in acquisition order; a later
    // resume of the same session adds nothing. A pre-session refusal leaves the
    // list empty (GH-335 DM-8, GH-422 F-5).
    const heldSessionIds: string[] = [];

    /**
     * The lane record's additive `seats` block (GH-422 DM-4): the binding set
     * this admission resolved, in roster order and bounded at
     * `SEATS_MAX_ENTRIES` with a counted truncation. One resolution feeds every
     * consumer (F-1); a lane with no resolved set appends no member, which is
     * the pre-change shape the surfaces read with the `resolved-at-read` basis.
     */
    const laneSeatsFact = (): { readonly seats?: DispatchLaneSeats } => {
      const set = ports.seatBindingSet?.();
      return set === undefined ? {} : { seats: boundedLaneSeats(set.entries) };
    };

    /**
     * GH-426 F-1/F-2: one bounded run-lifecycle read over the delivered
     * introspection seam. A composed read that throws, or that answers a closed
     * absence, is the unobservable source (A1) — never a fabricated instant.
     */
    const readRunColumns = async (sessionId: string): Promise<RunObservationRead> => {
      const read = ports.sessionActivityRead;
      if (read === undefined) return { readable: false };
      try {
        return runObservationOf(
          await read({ harnessKind: ports.harnessKind, sessionId, ref: ports.ref }),
        );
      } catch {
        return { readable: false };
      }
    };

    /**
     * GH-426 F-2, Appendix C, DEC-13: the not-observed answer. The delivered
     * `partial` token with the closed `premature-end` outcome, exactly one
     * attempt record and no terminal lane record, the lane left `active`. No
     * ladder act is taken and the client is not signalled (DEC-15).
     */
    const notObservedAnswer = (reason: DispatchResumeNotStartedReason): DispatchRunResult => {
      suppressTerminalLaneRecord = true;
      const bound = ports.resumeStartBoundMs ?? 120_000;
      return record({
        token: par,
        outcome: O_PREMATURE_END,
        errorCode: "dispatch.resume-not-started",
        envelopeErrorCode: "dispatch.resume-not-started",
        detail: {
          kind: "dispatch",
          code: "dispatch.resume-not-started",
          reason,
        },
        comparison: comparisonFor({
          token: par,
          errorCode: "dispatch.resume-not-started",
          reads: staleReads(),
          urlResolved: false,
        }),
        corroboration: buildCorroborationRecord({ token: par }),
        falseSuccess: false,
        prUrl: "",
        urlResolved: false,
        lastMessage:
          reason === "not-started"
            ? `resume not observed (not-started) within ${String(bound)} ms`
            : "resume not observed (activity-unobservable)",
        evidenceRefs: [],
      });
    };

    /**
     * The recorded pass (GH-422 F-5, DEC-8, AC-F5-3, NFR-4). ONE pass at ONE
     * qualifying write moment: exactly one bounded identity-only read, one
     * comparison, at most one appended record, append-on-change over the newest
     * record for this attempt. The read covers EVERY session identity this
     * attempt has held so far, and the projection walks each root's session
     * tree, so a restart's earlier session is compared beside the new one. A
     * pass with no group to compare appends nothing, a read that fails states
     * nothing, and a comparison that cannot complete states nothing (AC-F5-2: a
     * torn store never overwrites a prior divergence and never becomes a zeroed
     * verification).
     *
     * The bound is per moment, so no per-invocation or per-lane count is
     * computed here: the moments are every later acquisition (a restart, or a
     * resume after a standing park) and the terminal classification, and the
     * lane total is the function of those facts its caller observes.
     */
    const runSeatBindingPass = (): void => {
      if (ports.seatBindingProjection === undefined || ports.seatBindingSet === undefined) return;
      if (nomination === undefined) return;
      if (heldSessionIds.length === 0) return;
      const set = ports.seatBindingSet();
      if (set === undefined) return;
      let projection: SeatBindingProjectionRead;
      try {
        projection = ports.seatBindingProjection({ sessionIds: [...heldSessionIds] });
      } catch {
        // The store's own classified identity is never translated here; the
        // failed read simply states nothing (AC-F5-2).
        return;
      }
      // A comparison failure is disclosed as nothing appended; it must never
      // reach the engine's fallback identity (review F-8).
      const wrapped = (() => {
        try {
          return compareSeatBinding({
            ref: ports.ref,
            repository: ports.repository,
            attemptId,
            providerProfile: nomination.profile,
            verifiedAt: ports.nowIso(),
            set,
            sessions: projection.sessions,
            ...(projection.walkTruncation === undefined
              ? {}
              : { walkTruncation: projection.walkTruncation }),
          });
        } catch {
          return undefined;
        }
      })();
      if (wrapped === undefined) return;
      if (wrapped.entryCount === 0) return;
      const read = readDispatchSeatBindings(ports.store);
      if (!read.ok) return;
      const newest = latestDispatchSeatBindingFor(read.records, ports.ref);
      if (newest !== undefined && seatBindingEntryKey(newest) === seatBindingEntryKey(wrapped)) {
        return;
      }
      const appended = appendDispatchSeatBinding(ports.store, ports.fenceToken, wrapped);
      if (!appended.ok) seatBindingAppendFailed = true;
    };

    const record = (input: {
      readonly token: DispatchToken;
      readonly outcome: DispatchAttemptRecord["outcome"];
      readonly errorCode?: string;
      /** An identity the envelope must name instead of the derived token's row. */
      readonly envelopeErrorCode?: string;
      readonly comparison: DispatchAttemptRecord["comparison"];
      readonly corroboration: DispatchAttemptRecord["corroboration"];
      readonly falseSuccess: boolean;
      readonly prUrl: string;
      readonly urlResolved: boolean;
      readonly lastMessage: string;
      readonly evidenceRefs: readonly string[];
      /** A disclosure reference reserved ahead of the 16-slice (GH-386 DM-1). */
      readonly pushRef?: string;
      /** The additive optional envelope push block (GH-386 DM-2). */
      readonly push?: DispatchEnvelopePushBlock;
      readonly divergenceRef?: string;
      readonly detail?: NonNullable<DispatchEnvelopeError["detail"]>;
    }): DispatchRunResult => {
      // The terminal lane record (GH-347 AC-F1-2): appended only when this
      // dispatch held a session, and never rewritten. A failed append leaves
      // the token unchanged and is disclosed as bounded evidence (AC-F1-3).
      if (
        heldSession !== undefined &&
        ports.laneOwner !== undefined &&
        !leaseLost &&
        !suppressTerminalLaneRecord
      ) {
        const terminal = appendDispatchLane(ports.store, ports.fenceToken, {
          schema: DISPATCH_LANE_PAYLOAD_SCHEMA,
          ref: ports.ref,
          repository: ports.repository,
          attemptId,
          sessionId: heldSession.sessionId,
          harnessKind: ports.harnessKind,
          owner: ports.laneOwner,
          iterationOrdinal,
          restartsConsumed: restarts - persistedRestarts,
          state: "terminal",
          ...(laneWorktreePath === undefined ? {} : { worktreePath: laneWorktreePath }),
          ...laneSeatsFact(),
          ...seatSwitchMembers(),
          ...versionWindowMembers(ports.harnessFacts?.()),
          // GH-596: a stop-carrying terminal record keeps its typed cause,
          // reason and optional eligibleAt; readmissionCount rides whenever the
          // lane has readmissions or a terminal stop fact.
          ...(terminalStop === undefined && readmissionCount === 0 ? {} : { readmissionCount }),
          ...(terminalStop === undefined
            ? {}
            : {
                stopCause: terminalStop.stopCause,
                parkReason: terminalStop.parkReason,
                ...(terminalStop.eligibleAt === undefined
                  ? {}
                  : { eligibleAt: terminalStop.eligibleAt }),
              }),
          lastToken: input.token,
          lastOutcome: input.outcome,
          recordedAt: now,
        });
        if (!terminal.ok) laneAppendFailed = true;
      }
      // The recorded pass (GH-422 F-5, DEC-8): the terminal classification is a
      // qualifying write moment, and it runs the one pass any moment runs over
      // every session identity this attempt held.
      if (heldSession !== undefined) runSeatBindingPass();
      // Disclosure refs are RESERVED ahead of the 16-slice (GH-347 AC-F1-3,
      // NFR-7): a resumability disclosure is never silently truncated away.
      // GH-386 joins the push parity verdict to the same reservation, beside
      // the lane-append disclosure, so parity evidence is never truncated.
      const attemptEvidenceRefs = [
        ...(laneAppendFailed ? ["lane:append-failed"] : []),
        ...(laneWorktreeAppendFailed ? ["lane-worktree:append-failed"] : []),
        ...(seatBindingAppendFailed ? ["seat-binding:append-failed"] : []),
        ...(leaseLost ? ["lease:not-owned"] : []),
        ...(leaseRenewalFailure === undefined ? [] : ["lease:renewal-failed"]),
        ...(peakRecoveryAppendFailed ? ["park:recovery-append-failed"] : []),
        ...(input.pushRef === undefined ? [] : [input.pushRef]),
        // GH-416: the lane's own act joins the reservation beside the six
        // delivered disclosures; at most two references, so the block's
        // maximum is eight of the sixteen-reference budget.
        ...lanePushEvidenceRefsForAttempt(ports.store, ports.repository, attemptId),
        // GH-412: the sync fact joins the reservation; at most two references,
        // so the block's maximum is ten of the sixteen-reference budget.
        ...laneSyncEvidenceRefsForAttempt(ports.store, ports.repository, attemptId),
        ...input.evidenceRefs,
      ].slice(0, DISPATCH_MAX_EVIDENCE_REFS);
      const attempt: DispatchAttemptRecord = {
        schema: DISPATCH_ATTEMPT_PAYLOAD_SCHEMA,
        attemptId,
        repository: ports.repository,
        ref: ports.ref,
        harness: ports.harnessKind,
        evidenceClass: ports.evidenceClass,
        startedAt: now,
        finishedAt: now,
        handoverState: ports.handoverState,
        outcome: input.outcome,
        token: input.token,
        comparison: input.comparison,
        ...(input.divergenceRef === undefined ? {} : { divergenceRef: input.divergenceRef }),
        falseSuccess: input.falseSuccess,
        corroboration: input.corroboration,
        ...(resumeMode === undefined ? {} : { resumeMode }),
        ...(prefillCostAcknowledged === undefined ? {} : { prefillCostAcknowledged }),
        ...(nomination === undefined ? {} : { providerProfile: nomination.profile }),
        ...(heldSessionIds.length === 0 ? {} : { sessionIds: [...heldSessionIds] }),
        // GH-426 DM-1, DEC-12: present exactly when this attempt's terminal
        // iteration observed its resumed run from start to end.
        ...(observedRun === undefined ? {} : { observedRun }),
        ...(activeBinding === undefined ? {} : { binding: activeBinding }),
        // GH-335 F-1/F-2: the recorded outcome facts this run actually holds.
        ...(ports.harnessFacts === undefined
          ? {}
          : (() => {
              const facts = ports.harnessFacts?.();
              if (facts === undefined) return {};
              return {
                harnessVersion: facts.observedVersion,
                versionVerdict: facts.versionVerdict,
                mode: facts.mode,
                ...(facts.modeOrigin === undefined ? {} : { modeOrigin: facts.modeOrigin }),
                ...versionWindowMembers(facts),
              };
            })()),
        evidenceRefs: attemptEvidenceRefs,
        recordedAt: now,
      };
      const appended = appendDispatchAttempt(ports.store, ports.fenceToken, attempt);
      if (!appended.ok) {
        return { ok: false, error: { kind: "state", code: appended.code } };
      }
      const data: DispatchEnvelopeData = {
        result: input.token,
        prUrl: input.prUrl,
        phaseLedger: ports.phaseLedger,
        restarts,
        resumeAmplification: ports.resumeAmplification ?? "none",
        harness: ports.harnessKind,
        handoverState: ports.handoverState,
        outcome: input.outcome,
        ...(input.errorCode === undefined
          ? {}
          : {
              error:
                input.envelopeErrorCode === undefined
                  ? errorOf({
                      lastMessage: input.lastMessage,
                      errorCode: input.errorCode,
                      ...(input.detail === undefined ? {} : { detail: input.detail }),
                    })
                  : {
                      ...errorFromTable(input.envelopeErrorCode, input.lastMessage),
                      ...(input.detail === undefined ? {} : { detail: input.detail }),
                    },
            }),
        lastMessage: boundLastMessage(`${input.lastMessage}${episodeSummary()}`),
        ...(input.push === undefined ? {} : { push: input.push }),
        ...(peakEpisode === undefined ? {} : { episode: peakEpisode }),
      };
      releaseCause = "completed";
      const overlay = provisionedWorktree?.overlay;
      const pauseWarnings = ports.peak?.takePauseDisclosureWarnings?.() ?? [];
      const warnings = [
        ...(overlay === undefined
          ? []
          : [`lane worktree config overlay ${overlay.state} at ${overlay.path}`]),
        ...pauseWarnings,
      ];
      return {
        ok: true,
        data,
        attempt,
        projectionClass: projectionOf(input.token),
        ...(warnings.length === 0 ? {} : { warnings }),
      };
    };

    if (ports.admission !== undefined) {
      let admission: DispatchAdmission;
      try {
        admission = ports.admission();
      } catch {
        admission = { admitted: false, code: "dispatch.state-unverified" };
      }
      if (!admission.admitted) {
        const pair = admissionRefusalPair(admission.code);
        if (admission.resumeMode !== undefined) resumeMode = admission.resumeMode;
        const reads = staleReads();
        const exhaustionRef =
          admission.code === "dispatch.restart-budget-exceeded"
            ? ensureExhaustion(ports, ports.existingHandle?.sessionId ?? attemptId, restarts, now)
            : undefined;
        return record({
          token: pair.token,
          outcome: pair.outcome,
          errorCode: admission.code,
          comparison: comparisonFor({
            token: pair.token,
            errorCode: admission.code,
            reads,
            urlResolved: false,
          }),
          corroboration: buildCorroborationRecord({ token: pair.token }),
          falseSuccess: false,
          prUrl: "",
          urlResolved: false,
          lastMessage:
            admission.code === "dispatch.restart-budget-exceeded"
              ? `restart budget exhausted at ${restarts} of ${budget}`
              : admission.code === "dispatch.resume-uneconomical"
                ? "resume refused: the prefill re-pay is uneconomical"
                : "resume admission could not read its token or cost facts",
          evidenceRefs:
            admission.terminal === true
              ? [exhaustionRef ?? "economics:exhaustion"]
              : [`attempt:${attemptId}`],
        });
      }
      if (admission.resumeMode !== undefined) resumeMode = admission.resumeMode;
      if (admission.prefillCostAcknowledged !== undefined) {
        prefillCostAcknowledged = admission.prefillCostAcknowledged;
      }
      if (admission.restarts !== undefined) restarts = admission.restarts;
    }

    // GH-347 F-6, DEC-5, TDR-0052 — the in-process bounded loop. One dispatch
    // owns one or more iterations; a clean session exit is ALWAYS terminal
    // except a recorded environmental gate stop, re-admitted at most twice and
    // counted only by readmissionCount, never as a restart (GH-596, TDR-0097);
    // only a corroborated liveness stall or a harness-reported timeout is
    // restart-eligible. Each restarted iteration appends its active lane record
    // and one `economics.restart`, never an attempt record.
    // GH-413 F-3, DEC-23: before the first stop decision, close any standing
    // peak-window park through the delivered mutating park pass. An expired,
    // orphaned, refused, or budget-exhausted park is recovered; the pass only
    // ever meets an expired park or none because an un-expired one was refused
    // at admission. A pass that cannot recover refuses the run with no new
    // episode and no park written.
    if (ports.peak !== undefined) {
      const recovery = ports.peak.recoverParks();
      if (!recovery.ok) {
        const reads = staleReads();
        return record({
          token: su,
          outcome: O_FAILED,
          errorCode: recovery.code,
          comparison: comparisonFor({
            token: su,
            errorCode: recovery.code,
            reads,
            urlResolved: false,
          }),
          corroboration: buildCorroborationRecord({ token: su }),
          falseSuccess: false,
          prUrl: "",
          urlResolved: false,
          lastMessage: `the standing park could not be recovered (${recovery.code})${
            recovery.stuck === undefined || recovery.stuck.length === 0
              ? ""
              : `; stuck: ${recovery.stuck.join(", ")}`
          }`,
          evidenceRefs: ["park:recovery-refused"],
        });
      }
    }

    // GH-557 AC-04: a standing `maintenance` park is the owning invocation's
    // wait, not an admission refusal — the run claims the lease, waits on the
    // renewal cadence until the declared end, and routes the episode through
    // the delivered preservation-routed resume exactly as an in-run window-end
    // wait does (the recovered record and the one `delivery.resumed` frame
    // land when the pause closes). An `owner-hold` park never enters this
    // wait: no automatic path closes one (AC-05).
    if (ports.peak !== undefined) {
      const peakPorts = ports.peak;
      const maintenancePark = (() => {
        const parks = peakPorts.parks();
        for (let index = parks.length - 1; index >= 0; index -= 1) {
          const park = parks[index];
          if (
            park === undefined ||
            park.ref !== ports.ref ||
            park.cause !== "maintenance" ||
            (park.recoveryState !== "parked" && park.recoveryState !== "clear-observed")
          ) {
            continue;
          }
          return park;
        }
        return undefined;
      })();
      if (maintenancePark !== undefined) {
        const untilMs = Date.parse(maintenancePark.until ?? "");
        let outcome: Awaited<ReturnType<typeof evaluateDispatchPeakResume>> | undefined;
        for (;;) {
          if (leaseLost) break;
          await maybeRenewLease();
          if (leaseLost) break;
          const nowMs = Date.parse(ports.nowIso());
          if (Number.isFinite(untilMs) && (!Number.isFinite(nowMs) || nowMs < untilMs)) {
            const cadence = renewalCadenceMs;
            const waitedOwn =
              cadence > 0
                ? await waitForOwnSpan(Math.min(cadence, untilMs - nowMs), (ms) =>
                    ports.delay !== undefined
                      ? { promise: ports.delay(ms, "terminate-grace") }
                      : ports.waitForCadence?.(ms),
                  )
                : true;
            if (waitedOwn !== true) break;
            continue;
          }
          // The preserved route resumes the park's own session: the newest
          // lane record's session identity is the preserved session this
          // routing re-attaches (GH-557 AC-04).
          const laneSessionRef = (() => {
            const read = readDispatchLanes(ports.store);
            if (!read.ok) return undefined;
            const lane = read.records.filter((entry) => entry.ref === ports.ref).at(-1);
            return lane?.sessionId;
          })();
          outcome = await evaluateDispatchPeakResume({
            ref: ports.ref,
            parks: peakPorts.parks,
            rulesFor: peakPorts.resumeRulesFor ?? peakPorts.rulesFor,
            ...(peakPorts.zoneFactsFor === undefined
              ? {}
              : { zoneFactsFor: peakPorts.zoneFactsFor }),
            ...(peakPorts.conditionsFor === undefined
              ? {}
              : { conditionsFor: peakPorts.conditionsFor }),
            nowMs: Date.parse(ports.nowIso()),
            nowIso: ports.nowIso,
            holdActive: peakPorts.holdActive,
            ...(laneSessionRef === undefined || laneSessionRef.length === 0
              ? {}
              : { sessionRef: laneSessionRef }),
            branch: peakPorts.branch(),
            restartCount: peakPorts.restartCount(ports.ref),
            restartBound: budget,
            ...(peakPorts.recoveryAdmission === undefined
              ? {}
              : { admission: peakPorts.recoveryAdmission }),
            economics: peakPorts.economics(ports.ref),
            resumeSession: peakPorts.resumeSession,
            reenter: ({ ordinal }) => peakPorts?.reenter({ ref: ports.ref, ordinal }),
            escalate: peakPorts.escalate,
          });
          // RFIND-20: a `waiting` answer at the declared end (a profile window
          // still open / an active hold) loops on the cadence until the answer
          // is no longer waiting, exactly as the in-run window-end wait does.
          if (outcome.outcome !== "waiting") break;
          const cadence = renewalCadenceMs;
          if (cadence <= 0) break;
          const waitedOwn = await waitForOwnSpan(cadence, (ms) =>
            ports.delay !== undefined
              ? { promise: ports.delay(ms, "terminate-grace") }
              : ports.waitForCadence?.(ms),
          );
          if (waitedOwn !== true) break;
        }
        if (!leaseLost && outcome !== undefined) {
          if (outcome.outcome === "resumed" || outcome.outcome === "recovered") {
            const closedAt = ports.nowIso();
            if (!peakPorts.appendRecovery(outcome.recoveryRecord)) {
              return record({
                token: su,
                outcome: O_FAILED,
                errorCode: "dispatch.state-unverified",
                comparison: comparisonFor({
                  token: su,
                  errorCode: "dispatch.state-unverified",
                  reads: staleReads(),
                  urlResolved: false,
                }),
                corroboration: buildCorroborationRecord({ token: su }),
                falseSuccess: false,
                prUrl: "",
                urlResolved: false,
                lastMessage: "the maintenance recovery record could not be appended",
                evidenceRefs: ["park:recovery", "maintenance:window-end"],
              });
            }
            peakPorts.appendResumeFrame?.({
              record: outcome.recoveryRecord,
              resumedBy: "window-end",
              runId: attemptId,
            });
            if (outcome.outcome === "recovered") {
              restarts += 1;
              const restartRecorded =
                ports.appendRestart === undefined ||
                ports.appendRestart({
                  ref: ports.ref,
                  runId: attemptId,
                  sessionId: ports.existingHandle?.sessionId ?? "",
                  ordinal: restarts,
                  reason: "session-interrupted",
                  recordedAt: closedAt,
                });
              if (!restartRecorded) {
                return record({
                  token: su,
                  outcome: O_FAILED,
                  errorCode: "dispatch.state-unverified",
                  comparison: comparisonFor({
                    token: su,
                    errorCode: "dispatch.state-unverified",
                    reads: staleReads(),
                    urlResolved: false,
                  }),
                  corroboration: buildCorroborationRecord({ token: su }),
                  falseSuccess: false,
                  prUrl: "",
                  urlResolved: false,
                  lastMessage: "the interrupted-lane recovery record could not be appended",
                  evidenceRefs: ["economics:restart-failed", "park:recovery"],
                });
              }
            }
            setParkSummary(outcome.recoveryRecord);
          } else if (outcome.outcome === "refused" && outcome.terminal) {
            const exhaustionRef = ensureExhaustion(
              ports,
              ports.existingHandle?.sessionId ?? "",
              restarts,
              ports.nowIso(),
            );
            const reads = await ports.readTruth();
            return record({
              token: su,
              outcome: O_FAILED,
              errorCode: outcome.code,
              comparison: comparisonFor({
                token: su,
                errorCode: outcome.code,
                reads,
                urlResolved: false,
              }),
              corroboration: buildCorroborationRecord({ token: su }),
              falseSuccess: false,
              prUrl: "",
              urlResolved: false,
              lastMessage: `parked until ${
                maintenancePark.until ?? "an unrecorded end"
              }; the window-end recovery refused (${outcome.code})`,
              evidenceRefs: [
                ...(exhaustionRef === undefined ? [] : [exhaustionRef]),
                "park:recovery-refused",
                "maintenance:window-end",
              ],
            });
          }
          // A non-terminal refusal or an unanswered evaluation keeps the park
          // standing; the run proceeds and later observations re-evaluate.
        }
      }
    }

    let handle: HarnessSessionHandle | undefined = ports.existingHandle;
    let spawnPrompt: string | undefined = ports.resumePrompt;
    /** Whether the next resume is an automatic gate-stop re-admission (lifecycle prompt). */
    let automaticReadmission = false;
    for (let iteration = 1; ; iteration += 1) {
      iterationOrdinal = iteration;
      // GH-426 F-1: a resume iteration captures one reference instant from the
      // injected clock immediately before the harness resume call. A fresh
      // spawn is not a resume and captures none.
      const resumedIteration = handle !== undefined;
      const referenceInstant =
        resumedIteration && observationActive && ports.waitForCadence !== undefined
          ? ports.nowIso()
          : undefined;
      /** Whether this iteration observed its run's start (the ladder's gate). */
      let iterationStartObserved = false;
      /** The observed run start of this iteration. */
      let iterationStartedAt: string | undefined;
      /** The evaluation-instant truth read, re-taken at the ladder's act (DEC-18). */
      let evaluationReads: DispatchTruthReads | undefined;
      /** Whether the terminate act already ran for this iteration (DEC-16). */
      let actAlreadyRun = false;
      const iterationTerminationRefs: string[] = [];
      // GH-596 DEC-02: capture the gate-stop reference instant from the injected
      // clock immediately before EVERY harness call, spawn or resume, on every
      // iteration including a fresh spawn. This is separate from the ladder's
      // resume-only reference instant above.
      const gateStopReferenceInstant = ports.nowIso();
      reconcileSeatReturn();
      const session = await (async () => {
        const propagation = {
          ...(ports.harnessAgent === undefined ? {} : { agent: ports.harnessAgent }),
          ...(activeBinding === undefined ? {} : { binding: activeBinding }),
        };
        if (handle !== undefined) {
          // A restart resumes the recorded session (a fresh spawn only when no
          // session was ever recorded). An operator resume keeps its text; an
          // automatic restart or gate-stop re-admission re-enters with the
          // lifecycle prompt ports.prompt (never the operator resumePrompt).
          return ports.harness.resume({
            handle,
            prompt: automaticReadmission ? ports.prompt : (ports.resumePrompt ?? ports.prompt),
            descriptor: laneDescriptor,
            streamContext: { attemptId, iterationOrdinal },
            ...propagation,
          });
        }
        // A supplied resume prompt over "no lane" is an EXPLICIT fresh spawn
        // with the operator's text (GH-347 AC-F3-3), never a fabricated resume.
        return ports.harness.spawn({
          workItemRef: ports.ref,
          prompt: spawnPrompt ?? ports.prompt,
          descriptor: laneDescriptor,
          streamContext: { attemptId, iterationOrdinal },
          ...(ports.freshTitle === undefined ? {} : { title: ports.freshTitle }),
          ...propagation,
        });
      })();

      if (!session.ok) {
        // A pre-session harness refusal appends no attempt record (GH-335 NFR-1):
        // the envelope carries the typed identity and its disclosed facts.
        if ((HARNESS_PRESESSION_REFUSAL_CODES as readonly string[]).includes(session.error.code)) {
          const detail = harnessRefusalDetail(session.error.code, ports.harnessFacts?.());
          return {
            ok: false,
            error: {
              kind: session.error.kind,
              code: session.error.code,
              ...(session.error.summary === undefined ? {} : { summary: session.error.summary }),
              ...(session.error.field === undefined ? {} : { field: session.error.field }),
              ...(detail === undefined ? {} : { harness: detail }),
            },
          };
        }
        const reads = staleReads();
        return record({
          token: f,
          outcome: O_FAILED,
          errorCode: "dispatch.session.spawn-failed",
          detail: detailOf(session.error),
          comparison: comparisonFor({
            token: f,
            errorCode: "dispatch.session.spawn-failed",
            reads,
            urlResolved: false,
          }),
          corroboration: buildCorroborationRecord({ token: f }),
          falseSuccess: false,
          prUrl: "",
          urlResolved: false,
          lastMessage: "spawn failed before a session existed",
          evidenceRefs: ["harness:spawn-failed"],
        });
      }

      // A resume continues the same session, so the identity list keeps one
      // entry per distinct session (the attempt's recorded list is a set).
      if (!heldSessionIds.includes(session.value.sessionId)) {
        heldSessionIds.push(session.value.sessionId);
      }
      heldSession = session.value;
      if (out.provisioning !== undefined) {
        out.provisioning = { ...out.provisioning, acquired: true };
      }
      // The recorded pass (GH-422 F-5, DEC-8, AC-F5-3, NFR-4): a session
      // acquisition that FOLLOWS an earlier acquisition — a restart re-entered
      // inside the run, or a resume after a standing park, which consumes no
      // restart budget — is a qualifying write moment. The first acquisition is
      // not one. One pass per acquisition, one bounded read per pass, over every
      // session identity the attempt has held so far.
      if (acquiredEarlier) runSeatBindingPass();
      acquiredEarlier = true;
      // The active lane record at acquisition (GH-347 AC-F1-1, DM-1): written
      // as the handle is acquired, before any outcome is known. A pre-session
      // refusal never reaches this point, so it appends none.
      if (ports.laneOwner !== undefined) {
        const active = appendDispatchLane(ports.store, ports.fenceToken, {
          schema: DISPATCH_LANE_PAYLOAD_SCHEMA,
          ref: ports.ref,
          repository: ports.repository,
          attemptId,
          sessionId: session.value.sessionId,
          harnessKind: ports.harnessKind,
          owner: ports.laneOwner,
          iterationOrdinal,
          restartsConsumed: restarts - persistedRestarts,
          state: "active",
          ...(laneWorktreePath === undefined ? {} : { worktreePath: laneWorktreePath }),
          ...(nomination === undefined ? {} : { providerProfile: nomination.profile }),
          ...(ports.baseRef === undefined ? {} : { baseRef: ports.baseRef }),
          // GH-422 DM-4: the binding set this admission resolved, bounded at
          // `SEATS_MAX_ENTRIES` with a counted truncation. The one resolution
          // every consumer reads; a lane with no binding set appends none.
          ...laneSeatsFact(),
          ...seatSwitchMembers(),
          ...versionWindowMembers(ports.harnessFacts?.()),
          ...(readmissionCount > 0 ? { readmissionCount } : {}),
          recordedAt: now,
        });
        if (!active.ok) laneAppendFailed = true;
        if (out.provisioning !== undefined) {
          const activeRecord: DispatchFailureActiveRecordState = active.ok
            ? "persisted"
            : (DISPATCH_FAILURE_ACTIVE_RECORD_STATES[1] as DispatchFailureActiveRecordState);
          out.provisioning = { ...out.provisioning, activeRecord };
        }
      }
      // F-5(c): the recovery record is appended only after the real session
      // acquisition succeeded, never before a resume that might fail.
      if (pendingRecovery !== undefined && ports.peak !== undefined) {
        // F-5: the resume instant is claimed only after the session is acquired,
        // so a failed resume reports the pause and the failure, not "resumed at".
        if (peakEpisode !== undefined) {
          peakEpisode = {
            ...peakEpisode,
            ...(pendingResumeAt === undefined ? {} : { resumedAt: pendingResumeAt }),
            ...(pendingPreservation === undefined ? {} : { preservation: pendingPreservation }),
          };
        }
        if (parkSummary !== undefined && pendingResumeAt !== undefined) {
          parkSummary = { ...parkSummary, resumedAt: pendingResumeAt };
        }
        if (!ports.peak.appendRecovery(pendingRecovery)) peakRecoveryAppendFailed = true;
        // GH-557 AC-04: the owning invocation's window-end wait closes the
        // pause with exactly one `delivery.resumed` frame beside the recovered
        // record; a composition without the producer keeps the delivered
        // append byte-for-byte.
        ports.peak.appendResumeFrame?.({
          record: pendingRecovery,
          resumedBy: "window-end",
          runId: attemptId,
        });
        pendingRecovery = undefined;
        pendingResumeAt = undefined;
        pendingPreservation = undefined;
      }
      const collectPromise = ports.harness.collect({ handle: session.value });

      // GH-426 F-2, Appendix B A: the bounded start wait. One bounded run-column
      // read per cadence on the delivered cadence seam until the rule reports a
      // start later than the reference instant, an unobservable source, or the
      // expired bound. A read that answers a closed absence is decided on that
      // read (one read, zero waits); an absent capability or identity is decided
      // with zero reads and zero waits.
      if (referenceInstant !== undefined) {
        const sessionId = session.value.sessionId;
        const boundMs = ports.resumeStartBoundMs ?? 120_000;
        const declaredCapability =
          ports.supportsSessionIntrospection?.(ports.harnessKind) ??
          ports.sessionActivityRead !== undefined;
        // The gate precedes the read: an absent capability or session identity is
        // decided with zero reads and zero waits (TC-SACT-005 step 3, F-2).
        if (!declaredCapability || sessionId.length === 0) {
          return notObservedAnswer("activity-unobservable");
        }
        const schedule = resumeStartBudget({ boundMs, cadenceMs: observationCadenceMs });
        for (let readIndex = 0; ; readIndex += 1) {
          const read = await readRunColumns(sessionId);
          const decision = decideRunStart({
            referenceInstant,
            now: ports.nowIso(),
            boundMs,
            declaredCapability,
            sessionId,
            read,
          });
          if (decision.decision === "started") {
            iterationStartObserved = true;
            iterationStartedAt = decision.startedAt;
            break;
          }
          if (decision.decision === "unobservable") {
            return notObservedAnswer("activity-unobservable");
          }
          if (decision.decision === "not-started") {
            return notObservedAnswer("not-started");
          }
          if (readIndex >= schedule.waits) {
            // The budget's waits are spent: the expiry decision is the answer.
            return notObservedAnswer("not-started");
          }
          const waitedOwn = await waitForOwnSpan(observationCadenceMs, (ms) =>
            ports.waitForCadence?.(ms),
          );
          if (!waitedOwn) {
            return notObservedAnswer("not-started");
          }
        }
      }

      // Progress-based liveness (NFR-2, DEC-9): poll at the
      // `lane.liveness-interval` cadence while `collect` is pending, carrying
      // the previous observation so a stall needs two consecutive sourced
      // no-advance readings. The verdict trail is recorded as attempt evidence;
      // a stall still current when collection resolves is the restart-eligible
      // one, while any later progress clears it.
      const verdicts: DispatchLivenessVerdict[] = [];
      let stalled = false;
      let previousReadings: readonly DispatchLivenessReading[] | undefined;
      const observeLiveness = (readings: readonly DispatchLivenessReading[]): void => {
        const evaluation = evaluateDispatchLiveness({
          readings,
          ...(previousReadings === undefined ? {} : { previous: previousReadings }),
          cadenceMs: ports.livenessIntervalMs ?? 30_000,
        });
        if (!verdicts.includes(evaluation.verdict)) verdicts.push(evaluation.verdict);
        // A stall is a current-state verdict, not a latch: any later advancing
        // observation clears it, so a transient mid-run stall is recorded as
        // liveness evidence and the collected evidence still classifies
        // normally.
        if (evaluation.verdict === "progressing") stalled = false;
        else if (evaluation.verdict === "stalled") stalled = true;
        previousReadings = readings;
      };

      let watching = false;
      let stopWatching = (): void => {};
      let watcherDone: Promise<void> = Promise.resolve();
      let peakPark: QueueParkRecord | undefined;
      let peakObserveRefusal: string | undefined;
      let pendingSeatSwitch:
        | {
            readonly switches: readonly PeakSeatSwitchDecision[];
            readonly preservation: "preserved" | "session-state-not-preserved";
          }
        | undefined;
      if (ports.waitForCadence !== undefined && ports.livenessIntervalMs !== undefined) {
        watching = true;
        const livenessMs = ports.livenessIntervalMs;
        let stopped = false;
        let cancelWait: (() => void) | undefined;
        let lastObservedAtMs: number | undefined;
        const observationDue = (): boolean => {
          // Without a renewal port every wake observes exactly as delivered.
          if (ports.renewLease === undefined) return true;
          const nowMs = Date.parse(ports.nowIso());
          return (
            lastObservedAtMs === undefined ||
            !Number.isFinite(nowMs) ||
            nowMs - lastObservedAtMs >= livenessMs
          );
        };
        watcherDone = (async () => {
          while (!stopped) {
            // F-2: observe BEFORE any await that can let the post-collection
            // stop intervene; apply the verdict even if `stopped` turns true
            // while the read is in flight. F-12: observations keep the
            // configured liveness interval even when the renewal cadence is
            // shorter, because the wake is the earlier of the two due times.
            if (observationDue()) {
              const peak = ports.peak;
              if (peak !== undefined && peak.watchEnabled && peakPark === undefined) {
                const observed: DispatchPeakObservation = await observeDispatchPeak({
                  ref: ports.ref,
                  handle: session.value,
                  sessionId: session.value.sessionId,
                  ...(nomination === undefined ? {} : { providerProfile: nomination.profile }),
                  repository: ports.repository,
                  seats: currentSeatBindings(),
                  ...(activeBinding === undefined ? {} : { runningSeat: activeBinding.seat }),
                  seatSwitches,
                  ...(peak.seatSubstitute === undefined
                    ? {}
                    : { seatSubstitute: peak.seatSubstitute }),
                  ...(peak.conditionsFor === undefined
                    ? {}
                    : { conditionsFor: peak.conditionsFor }),
                  ...(peak.newSwitchId === undefined
                    ? {}
                    : {
                        newSwitchId: (entry: { readonly ref: string; readonly seat: string }) =>
                          peak.newSwitchId?.(entry) ?? `switch-${entry.ref}-${entry.seat}`,
                      }),
                  rulesFor: peak.rulesFor,
                  ...(peak.zoneFactsFor === undefined ? {} : { zoneFactsFor: peak.zoneFactsFor }),
                  nowMs: Date.parse(ports.nowIso()),
                  nowIso: ports.nowIso,
                  killGraceMs: ports.killGraceMs ?? 20_000,
                  parks: peak.parks,
                  newEpisodeId: () => peak.newEpisodeId(ports.ref),
                  stop: peak.stop,
                  appendPark: peak.appendPark,
                });
                if (observed.outcome === "switched") {
                  for (const decision of observed.switches) {
                    const entry: DispatchSeatSwitch = {
                      switchId: decision.switchId,
                      seat: decision.seat,
                      fromProvider: decision.fromProvider,
                      ...(decision.fromModel === undefined
                        ? {}
                        : { fromModel: decision.fromModel }),
                      ...(decision.fromProfile === undefined
                        ? {}
                        : { fromProfile: decision.fromProfile }),
                      toProvider: decision.toProvider,
                      toModel: decision.toModel,
                      toProfile: decision.toProfile,
                      cause: decision.cause,
                      switchedAt: decision.switchedAt,
                    };
                    seatSwitches = appendBoundedSeatSwitch(seatSwitches, entry);
                    // Rebind only the running session's own seat; every other
                    // decision is handed to onSeatSwitch for later spawns.
                    if (activeBinding !== undefined && activeBinding.seat === decision.seat) {
                      activeBinding = {
                        ...activeBinding,
                        seat: decision.seat,
                        resolvedModel: decision.toModel,
                      };
                    }
                  }
                  for (const decision of observed.switches) {
                    peak.onSeatSwitch?.({ decision, switches: seatSwitches });
                  }
                  if (observed.preservation !== undefined) {
                    pendingSeatSwitch = {
                      switches: observed.switches,
                      preservation: observed.preservation,
                    };
                    stopped = true;
                    return;
                  }
                  // The running session's seat is unaffected: keep it running
                  // and keep observing; the seat decisions are bound for later
                  // spawns only.
                }
                if (observed.outcome === "parked") {
                  peakPark = observed.park;
                  if (observed.park.cause === "peak-window") {
                    peakEpisode = {
                      episodeId: observed.park.episodeId ?? "",
                      cause: "peak-window",
                      until: observed.park.until ?? "",
                    };
                  }
                  setParkSummary(observed.park);
                  stopped = true;
                  return;
                }
                if (observed.outcome === "refused") {
                  peakObserveRefusal = observed.code;
                  stopped = true;
                  return;
                }
                // An unconfirmed stop is not an episode: keep observing and
                // renewing so the next observation retries under occupancy.
              }
              let report: Awaited<ReturnType<HarnessSessionPort["liveness"]>>;
              try {
                report = await ports.harness.liveness({ handle: session.value });
              } catch {
                return;
              }
              if (report.ok) observeLiveness(livenessReadings(report.value.readings));
              const nowMs = Date.parse(ports.nowIso());
              if (Number.isFinite(nowMs)) lastObservedAtMs = nowMs;
              if (stopped) return;
            }
            if (stopped) return;
            const nowMs = Date.parse(ports.nowIso());
            const observedAt = lastObservedAtMs ?? nowMs;
            const observationWait = Number.isFinite(nowMs)
              ? Math.max(1, livenessMs - (nowMs - observedAt))
              : livenessMs;
            const waitedOwn = await waitForOwnSpan(
              observationWait,
              (ms) => ports.waitForCadence?.(ms),
              {
                isStopped: () => stopped,
                onWait: (cancel) => {
                  cancelWait = cancel;
                },
              },
            );
            if (!waitedOwn || stopped) return;
            // The loop-owned wait elapsed: the next wake observes again, even
            // when an injected clock's renewal-only wakes consumed no span.
            lastObservedAtMs = undefined;
          }
        })();
        stopWatching = () => {
          stopped = true;
          cancelWait?.();
        };
      }

      let evidenceResult: Awaited<ReturnType<HarnessSessionPort["collect"]>>;
      try {
        evidenceResult = await collectPromise;
      } finally {
        if (watching) {
          stopWatching();
          await watcherDone;
        }
      }

      // F-4: after ANY session end, before the withhold and any derivation, an
      // invocation that lost the lease returns one classified result naming the
      // lost lease and performs no owner act (no push parity, no terminal lane
      // record over the successor's active record).
      if (leaseLost) {
        return record({
          token: su,
          outcome: O_FAILED,
          errorCode: "dispatch.state-unverified",
          comparison: comparisonFor({
            token: su,
            errorCode: "dispatch.state-unverified",
            reads: staleReads(),
            urlResolved: false,
          }),
          corroboration: buildCorroborationRecord({ token: su }),
          falseSuccess: false,
          prUrl: "",
          urlResolved: false,
          lastMessage: `the lease was no longer this invocation's${
            peakEpisode === undefined ? "" : `; the park stands until ${peakEpisode.until}`
          }`,
          evidenceRefs: ["lease:not-owned"],
        });
      }

      // GH-421 AC-02: a confirmed seat switch stopped the affected session and
      // restarts it from preserved state on the substituted seat in the same
      // branch/worktree — resume the same handle next iteration, no terminal
      // classification and no second session.
      if (pendingSeatSwitch !== undefined) {
        pendingSeatSwitch = undefined;
        handle = session.value;
        spawnPrompt = undefined;
        continue;
      }

      // GH-413 F-9/DEC-15: the owning invocation withholds terminal
      // classification for at least the applied grace plus one observation
      // cadence after collection resolves, then re-reads the park record. A
      // separately invoked `dispatch stop` writes the park only after its
      // terminate call awaits the whole grace, so a one-cadence re-read could
      // miss it; the withhold spans the grace. It applies whether or not
      // automatic pausing is enabled, because it is the run path's own
      // post-collection rule.
      if (ports.peak !== undefined && peakPark === undefined && !leaseLost) {
        const withholdMs = (ports.killGraceMs ?? 20_000) + (ports.livenessIntervalMs ?? 30_000);
        // R3: step at the renewal cadence so the heartbeat never reaches the
        // TTL, including when the liveness interval is at or above the TTL.
        const cadence = renewalCadenceMs;
        if (cadence > 0) {
          const steps = Math.max(1, Math.ceil(withholdMs / cadence));
          for (let step = 0; step < steps; step += 1) {
            // F-9: renew inside the withhold, so the heartbeat never reaches
            // the TTL across a session end. A renewal-only wake spends no
            // withhold step (GH-611 TDR-0078 D10 A-2).
            const waitedOwn = await waitForOwnSpan(cadence, (ms) =>
              ports.delay !== undefined
                ? { promise: ports.delay(ms, "terminate-grace") }
                : ports.waitForCadence?.(ms),
            );
            if (!waitedOwn) break;
          }
        }
        const latestPark = [...ports.peak.parks()].reverse().find(
          (park) =>
            park.ref === ports.ref &&
            (park.cause === "peak-window" ||
              park.cause === "quota-exhausted" ||
              park.cause === "balance-below-floor" ||
              // GH-557: the operator stop's park is the same cross-process
              // hand-off — a `maintenance` park enters the owning
              // invocation's window-end wait, an `owner-hold` park ends the
              // run classified with the park standing until the operator's
              // resume (AC-05).
              park.cause === "maintenance" ||
              park.cause === "owner-hold"),
        );
        const openPark =
          latestPark !== undefined &&
          (latestPark.recoveryState === "parked" ||
            latestPark.recoveryState === "clear-observed") &&
          // Only a park that landed during/after this invocation is the
          // cross-process stop hand-off; a standing park from before the run
          // was occupancy at the first observation, not a new episode.
          Date.parse(latestPark.recordedAt) >= Date.parse(now)
            ? latestPark
            : undefined;
        if (openPark !== undefined) {
          peakPark = openPark;
          if (openPark.cause === "peak-window") {
            peakEpisode = {
              episodeId: openPark.episodeId ?? "",
              cause: "peak-window",
              until: openPark.until ?? "",
            };
          }
          setParkSummary(openPark);
        }
      }

      // R4: a lease lost inside the withhold returns the same classified
      // result, before the derivation and any terminal lane record.
      if (leaseLost) {
        return record({
          token: su,
          outcome: O_FAILED,
          errorCode: "dispatch.state-unverified",
          comparison: comparisonFor({
            token: su,
            errorCode: "dispatch.state-unverified",
            reads: staleReads(),
            urlResolved: false,
          }),
          corroboration: buildCorroborationRecord({ token: su }),
          falseSuccess: false,
          prUrl: "",
          urlResolved: false,
          lastMessage: "the lease was no longer this invocation's during the post-session withhold",
          evidenceRefs: ["lease:not-owned"],
        });
      }

      // GH-413 F-3/F-4: a dispatch-owned park happened. Wait on the renewal
      // cadence, renew the lease, and resume at the recorded end by the
      // preservation classification; a refused recovery returns one classified
      // result and a lost lease performs no owner act.
      if (peakObserveRefusal !== undefined) {
        const reads = staleReads();
        return record({
          token: su,
          outcome: O_FAILED,
          errorCode: peakObserveRefusal,
          comparison: comparisonFor({
            token: su,
            errorCode: peakObserveRefusal,
            reads,
            urlResolved: false,
          }),
          corroboration: buildCorroborationRecord({ token: su }),
          falseSuccess: false,
          prUrl: "",
          urlResolved: false,
          lastMessage: `the window-open stop could not be issued (${peakObserveRefusal})`,
          evidenceRefs: ["peak:stop-refused"],
        });
      }
      if (peakPark !== undefined) {
        const peak = ports.peak;
        // GH-421 DEC-03 / AC-05: a below-floor park has no expiry and no
        // automatic resume; the run ends as a classified stop naming the
        // balance-below-floor cause and the top-up it waits for.
        if (peakPark.cause === "balance-below-floor") {
          const topUp = parkSummary?.topUp ?? "below-floor:top-up";
          terminalStop = {
            stopCause: "non-environmental",
            parkReason: "non-environmental",
          };
          const reads = await ports.readTruth();
          return record({
            token: f,
            outcome: O_FAILED,
            errorCode: "provider.quota.exceeded",
            comparison: comparisonFor({
              token: f,
              errorCode: "provider.quota.exceeded",
              reads,
              urlResolved: false,
            }),
            corroboration: buildCorroborationRecord({ token: f }),
            falseSuccess: false,
            prUrl: "",
            urlResolved: false,
            lastMessage: `balance-below-floor: the lane waits for the top-up (${topUp})`,
            evidenceRefs: ["park:balance-below-floor"],
          });
        }
        const waitOutcome: DispatchPeakResume | { readonly outcome: "lease-lost" } =
          peak === undefined
            ? { outcome: "none" }
            : await (async () => {
                for (;;) {
                  if (leaseLost) return { outcome: "lease-lost" } as const;
                  await maybeRenewLease();
                  if (leaseLost) return { outcome: "lease-lost" } as const;
                  const outcome = await evaluateDispatchPeakResume({
                    ref: ports.ref,
                    parks: peak.parks,
                    rulesFor: peak.resumeRulesFor ?? peak.rulesFor,
                    ...(peak.zoneFactsFor === undefined ? {} : { zoneFactsFor: peak.zoneFactsFor }),
                    ...(peak.conditionsFor === undefined
                      ? {}
                      : { conditionsFor: peak.conditionsFor }),
                    nowMs: Date.parse(ports.nowIso()),
                    nowIso: ports.nowIso,
                    holdActive: peak.holdActive,
                    ...(session.value.sessionId === undefined
                      ? {}
                      : { sessionRef: session.value.sessionId }),
                    branch: peak.branch(),
                    restartCount: peak.restartCount(ports.ref),
                    restartBound: budget,
                    ...(peak.recoveryAdmission === undefined
                      ? {}
                      : { admission: peak.recoveryAdmission }),
                    economics: peak.economics(ports.ref),
                    resumeSession: peak.resumeSession,
                    reenter: ({ ordinal }) => peak.reenter({ ref: ports.ref, ordinal }),
                    escalate: peak.escalate,
                  });
                  if (outcome.outcome !== "waiting") return outcome;
                  const waitedOwn = await waitForOwnSpan(renewalCadenceMs, (ms) =>
                    ports.waitForCadence?.(ms),
                  );
                  if (!waitedOwn) return { outcome: "none" } as const;
                }
              })();
        if (waitOutcome.outcome === "resumed") {
          pendingResumeAt = waitOutcome.resumedAt;
          pendingRecovery = waitOutcome.recoveryRecord;
          peakPark = undefined;
          handle = session.value;
          spawnPrompt = undefined;
          continue;
        }
        if (waitOutcome.outcome === "recovered") {
          pendingResumeAt = ports.nowIso();
          pendingPreservation = "session-state-not-preserved";
          pendingRecovery = waitOutcome.recoveryRecord;
          restarts += 1;
          const restartRecorded =
            ports.appendRestart === undefined ||
            ports.appendRestart({
              ref: ports.ref,
              runId: attemptId,
              sessionId: session.value.sessionId,
              ordinal: restarts,
              reason: "session-interrupted",
              recordedAt: now,
            });
          if (!restartRecorded) {
            return record({
              token: su,
              outcome: O_FAILED,
              errorCode: "dispatch.state-unverified",
              comparison: comparisonFor({
                token: su,
                errorCode: "dispatch.state-unverified",
                reads: staleReads(),
                urlResolved: false,
              }),
              corroboration: buildCorroborationRecord({ token: su }),
              falseSuccess: false,
              prUrl: "",
              urlResolved: false,
              lastMessage: "the interrupted-lane recovery record could not be appended",
              evidenceRefs: ["economics:restart-failed", "park:recovery"],
            });
          }
          peakPark = undefined;
          handle = session.value;
          spawnPrompt = undefined;
          continue;
        }
        if (waitOutcome.outcome === "refused") {
          const exhaustionRef = waitOutcome.terminal
            ? ensureExhaustion(ports, session.value.sessionId, restarts, now)
            : undefined;
          if (peakEpisode !== undefined) {
            peakEpisode = { ...peakEpisode, refusal: waitOutcome.code };
          }
          if (parkSummary !== undefined) {
            parkSummary = { ...parkSummary, refusal: waitOutcome.code };
          }
          const pair = admissionRefusalPair(
            isAdmissionRefusalCode(waitOutcome.code)
              ? waitOutcome.code
              : "dispatch.state-unverified",
          );
          const reads = await ports.readTruth();
          const parkEnd = waitOutcome.parkEnd;
          return record({
            token: pair.token,
            outcome: pair.outcome,
            errorCode: waitOutcome.code,
            comparison: comparisonFor({
              token: pair.token,
              errorCode: waitOutcome.code,
              reads,
              urlResolved: false,
            }),
            corroboration: buildCorroborationRecord({ token: pair.token }),
            falseSuccess: false,
            prUrl: "",
            urlResolved: false,
            lastMessage: `parked until ${parkEnd || "an unrecorded end"}; the window-end recovery refused (${waitOutcome.code})`,
            evidenceRefs: [
              ...(exhaustionRef === undefined ? [] : [exhaustionRef]),
              "park:recovery-refused",
              ...(waitOutcome.episodeId === undefined ? [] : [`episode:${waitOutcome.episodeId}`]),
            ],
          });
        }
        if (waitOutcome.outcome === "none") {
          // GH-557 AC-05: an `owner-hold` park never enters the automatic
          // resume routing — the run ends classified with the park standing
          // and byte-unchanged until the operator's explicit resume.
          if (peakPark?.cause === "owner-hold") {
            const reads = staleReads();
            return record({
              token: su,
              outcome: O_FAILED,
              errorCode: "dispatch.resume-parked",
              comparison: comparisonFor({
                token: su,
                errorCode: "dispatch.resume-parked",
                reads,
                urlResolved: false,
              }),
              corroboration: buildCorroborationRecord({ token: su }),
              falseSuccess: false,
              prUrl: "",
              urlResolved: false,
              lastMessage:
                "standing owner-hold park; no automatic resume — the operator's explicit resume closes it",
              evidenceRefs: ["park:owner-hold"],
            });
          }
          return record({
            token: su,
            outcome: O_FAILED,
            errorCode: "dispatch.state-unverified",
            comparison: comparisonFor({
              token: su,
              errorCode: "dispatch.state-unverified",
              reads: staleReads(),
              urlResolved: false,
            }),
            corroboration: buildCorroborationRecord({ token: su }),
            falseSuccess: false,
            prUrl: "",
            urlResolved: false,
            lastMessage: "the standing park was no longer present; no owner act was taken",
            evidenceRefs: ["park:standing"],
          });
        }
        // A lost lease while parked returns one classified result with the park
        // standing and releases the lease; the successor's lease is untouched.
        const reads = staleReads();
        return record({
          token: su,
          outcome: O_FAILED,
          errorCode: "dispatch.state-unverified",
          comparison: comparisonFor({
            token: su,
            errorCode: "dispatch.state-unverified",
            reads,
            urlResolved: false,
          }),
          corroboration: buildCorroborationRecord({ token: su }),
          falseSuccess: false,
          prUrl: "",
          urlResolved: false,
          lastMessage: `the lease was no longer this invocation's while parked until ${
            peakPark.until ?? "an unrecorded end"
          }`,
          evidenceRefs: ["lease:not-owned", "park:standing"],
        });
      }
      if (evidenceResult.ok) {
        // With no composed cadence the session cannot be watched while it runs;
        // one post-collect observation is still taken and never fabricated.
        if (!watching) {
          try {
            const liveness = await ports.harness.liveness({ handle: session.value });
            if (liveness.ok) observeLiveness(livenessReadings(liveness.value.readings));
          } catch {
            // A liveness read failure never fabricates progress or a stall.
          }
        }
      }
      const livenessRefs = verdicts.map((verdict) => `liveness:${verdict}`);
      if (!evidenceResult.ok) {
        // A session existed but its evidence could not be read (Appendix G): the
        // attempt is recorded as unevaluable at exit 2, never returned unrecorded.
        //
        // GH-426 DM-5 (review F-7): on a resumed iteration that OBSERVED its
        // run's start, collection failed and no run end was observed, so the
        // terminal lane record is withheld exactly as on every other no-end arm;
        // the lane stays `active` from its acquisition record. A fresh spawn and
        // a pre-change composition keep the delivered record.
        if (iterationStartObserved) suppressTerminalLaneRecord = true;
        const reads = staleReads();
        return record({
          token: su,
          outcome: O_FAILED,
          errorCode: "dispatch.state-unverified",
          comparison: comparisonFor({
            token: su,
            errorCode: "dispatch.state-unverified",
            reads,
            urlResolved: false,
          }),
          corroboration: buildCorroborationRecord({ token: su }),
          falseSuccess: false,
          prUrl: "",
          urlResolved: false,
          lastMessage: `harness evidence unreadable (${evidenceResult.error.code})`,
          evidenceRefs: ["harness:collect-failed", ...livenessRefs],
        });
      }

      // GH-347 F-5/F-6, Appendix F(D): a stall is a current-state liveness
      // verdict or a harness-reported timeout. A clean exit is never a stall.
      const timedOut = evidenceResult.value.timedOut;
      const stall = stalled || timedOut;

      // GH-426 F-1, Appendix B B and C0/C0a: the end observation. A client
      // close, exit, or terminal report is neither sufficient nor necessary
      // (DEC-2), so the invocation keeps observing the run columns at the
      // cadence, holding the lease at the delivered renewal cadence. A stall
      // current at collection bounds the observation at the ladder's own hold —
      // one cadence — after which the ladder's evaluation instant applies.
      if (iterationStartObserved && iterationStartedAt !== undefined && evidenceResult.ok) {
        const sessionId = session.value.sessionId;
        const holdBound = stall ? 1 : Number.POSITIVE_INFINITY;
        let waited = 0;
        for (;;) {
          const endRead = await readRunColumns(sessionId);
          const end = decideRunEnd({ sessionId, startedAt: iterationStartedAt, read: endRead });
          if (end.decision === "ended") {
            observedRun = end.run;
            break;
          }
          if (end.decision === "unobservable") {
            return notObservedAnswer("activity-unobservable");
          }
          if (waited >= holdBound) break;
          const waitedOwn = await waitForOwnSpan(observationCadenceMs, (ms) =>
            ports.waitForCadence?.(ms),
          );
          if (!waitedOwn) break;
          waited += 1;
        }
      }
      // GH-426 DEC-9, DEC-17: on a resumed iteration the ladder is entered only
      // once the run's start is observed, and a run whose end is already
      // observed at that entry takes the completed-session path (C0'), with no
      // ladder verdict, no terminate act and no restart ordinal.
      let ladderRoutedToCompletedSession = false;
      if (stall && iterationStartObserved && iterationStartedAt !== undefined) {
        const observedStart = iterationStartedAt;
        const sessionId = session.value.sessionId;
        const routeCompletedSession = (): void => {
          ladderRoutedToCompletedSession = true;
        };
        if (observedRun !== undefined) {
          routeCompletedSession();
        } else {
          {
            // C0b / C0c to C0g: the hold is spent, so the evaluation instant is
            // now. The lease is re-evaluated and the truth read re-taken
            // immediately before ANY act, never carried from the entry (DEC-18).
            await maybeRenewLease();
            evaluationReads = await ports.readTruth();
            const gateTerminate = ports.harness.terminate;
            const gateCapable = declaresTerminate(ports.harness);
            // THE NORMATIVE TABLE (review F-5): the pure rule decides the arm and
            // this block performs the effect it names, so the tested rule and the
            // executed rule are one. C0b precedes C0g (DEC-18): a lease lost at
            // the evaluation instant takes the lease answer even on a composition
            // that composes no act.
            const ladderDecision = decideLadder({
              stallCurrent: true,
              endObserved: null,
              leaseOwned: !leaseLost,
              holdPending: false,
              actAvailable: gateTerminate !== undefined && gateCapable,
              startObserved: true,
            });
            if (ladderDecision.decision === "lose-lease") {
              return record({
                token: su,
                outcome: O_FAILED,
                errorCode: "dispatch.state-unverified",
                comparison: comparisonFor({
                  token: su,
                  errorCode: "dispatch.state-unverified",
                  reads: staleReads(),
                  urlResolved: false,
                }),
                corroboration: buildCorroborationRecord({ token: su }),
                falseSuccess: false,
                prUrl: "",
                urlResolved: false,
                lastMessage: "the lease was no longer this invocation's at the ladder's act",
                evidenceRefs: ["lease:not-owned", ...livenessRefs],
              });
            }
            if (ladderDecision.decision === "no-act") {
              // C0g: no act is available, so no re-read is owed. The delivered
              // restart-with-no-act is NOT taken; no ordinal, no record.
              suppressTerminalLaneRecord = true;
              return record({
                token: su,
                outcome: O_FAILED,
                errorCode: "dispatch.state-unverified",
                comparison: comparisonFor({
                  token: su,
                  errorCode: "dispatch.state-unverified",
                  reads: evaluationReads,
                  urlResolved: false,
                }),
                corroboration: buildCorroborationRecord({ token: su }),
                falseSuccess: false,
                prUrl: "",
                urlResolved: false,
                lastMessage: "liveness stalled; no terminate act is composed for the resumed run",
                evidenceRefs: [...carriedStallRefs, ...livenessRefs],
              });
            }
            // C0c: the act, bounded by the delivered grace, then ONE re-read
            // taken at the end of one full cadence (DEC-16). The no-act arm
            // returned above, so the operation is composed here.
            let confirmed = false;
            try {
              const terminated = await gateTerminate!({
                handle: session.value,
                graceMs: ports.killGraceMs ?? 20_000,
              });
              if (terminated.ok && terminated.value.terminated) {
                confirmed = true;
                iterationTerminationRefs.push("terminate:terminated");
                if (terminated.value.escalated)
                  iterationTerminationRefs.push("terminate:escalated");
                if (terminated.value.reaped) iterationTerminationRefs.push("terminate:reaped");
              } else {
                iterationTerminationRefs.push("terminate:failed");
              }
            } catch {
              iterationTerminationRefs.push("terminate:failed");
            }
            actAlreadyRun = true;
            const reReadWait = ports.waitForCadence?.(observationCadenceMs);
            if (reReadWait !== undefined) await reReadWait.promise;
            const reRead = await readRunColumns(sessionId);
            const postAct = decideRunEnd({ sessionId, startedAt: observedStart, read: reRead });
            const published = postAct.decision === "ended" ? postAct.run : null;
            const postActDecision = decideLadder({
              stallCurrent: true,
              endObserved: null,
              leaseOwned: true,
              holdPending: false,
              actAvailable: true,
              startObserved: true,
              afterAct: { confirmed, end: published },
            });
            if (published === null) {
              // C0f: no observed end. The rule must name one of the act's own
              // answers here; a disagreement is a control-flow defect, not a
              // silently drifted rule (review F-5).
              if (
                postActDecision.decision !== "act-confirmed-no-end" &&
                postActDecision.decision !== "act-unconfirmed-no-end"
              ) {
                throw new Error("the ladder's arm disagrees with the decision rule");
              }
              // No observed end — the act's own answer, no terminal record,
              // no restart ordinal, the lane stays active.
              suppressTerminalLaneRecord = true;
              return record({
                token: su,
                outcome: O_FAILED,
                errorCode: "dispatch.state-unverified",
                comparison: comparisonFor({
                  token: su,
                  errorCode: "dispatch.state-unverified",
                  reads: evaluationReads,
                  urlResolved: false,
                }),
                corroboration: buildCorroborationRecord({ token: su }),
                falseSuccess: false,
                prUrl: "",
                urlResolved: false,
                lastMessage: confirmed
                  ? "liveness stalled; the terminate act published no run end"
                  : "liveness stalled; the termination was not confirmed and published no run end",
                evidenceRefs: [...carriedStallRefs, ...livenessRefs, ...iterationTerminationRefs],
              });
            }
            observedRun = {
              sessionId: published.sessionId,
              startedAt: published.startedAt,
              endedAt: published.endedAt,
              outcome: published.outcome,
            };
            if (postActDecision.decision === "completed-session") {
              // C0e: the run finished on its own inside the act's window; the
              // completed-session path classifies from that end.
              routeCompletedSession();
            }
          }
        }
      }
      if (stall && !ladderRoutedToCompletedSession) {
        // GH-413 DEC-13, NFR-10: an invocation that no longer holds the lease
        // performs no owner act on the lane. Its session has ended with the
        // stall evidence; it does not terminate, restart, or resume, and it
        // returns one classified result carrying the lost-lease evidence.
        if (leaseLost) {
          return record({
            token: su,
            outcome: O_FAILED,
            errorCode: "dispatch.state-unverified",
            comparison: comparisonFor({
              token: su,
              errorCode: "dispatch.state-unverified",
              reads: staleReads(),
              urlResolved: false,
            }),
            corroboration: buildCorroborationRecord({ token: su }),
            falseSuccess: false,
            prUrl: "",
            urlResolved: false,
            lastMessage: "the lease was no longer this invocation's; no owner act was taken",
            evidenceRefs: ["lease:not-owned", ...livenessRefs],
          });
        }
        // DEC-18: the truth read is re-taken at the evaluation instant when the
        // gate already did so; it is never carried from the ladder's entry.
        const reads = evaluationReads ?? (await ports.readTruth());
        // Terminate BEFORE any restart decision on a capable adapter; an
        // incapable adapter is never asked and (per AC-F5-4) never causes a
        // second session.
        const terminate = ports.harness.terminate;
        const terminateCapable = declaresTerminate(ports.harness);
        const terminationRefs: string[] = [];
        // A composed terminate operation must CONFIRM the termination before a
        // restart (F-5). A capable composition that composes no operation keeps
        // the delivered restart, which is a composition gap and not capability
        // dishonesty.
        const confirmationRequired = terminate !== undefined && terminateCapable;
        let terminationConfirmed = actAlreadyRun
          ? iterationTerminationRefs.includes("terminate:terminated")
          : !confirmationRequired;
        if (actAlreadyRun) terminationRefs.push(...iterationTerminationRefs);
        if (!actAlreadyRun && terminate !== undefined && terminateCapable) {
          try {
            const terminated = await terminate({
              handle: session.value,
              graceMs: ports.killGraceMs ?? 20_000,
            });
            if (!terminated.ok || !terminated.value.terminated) {
              // An unconfirmed termination never claims success (F-5: no second
              // session starts until the first is confirmed terminated).
              terminationRefs.push("terminate:failed");
            } else {
              terminationConfirmed = true;
              terminationRefs.push("terminate:terminated");
              if (terminated.value.escalated) terminationRefs.push("terminate:escalated");
              if (terminated.value.reaped) terminationRefs.push("terminate:reaped");
            }
          } catch {
            terminationRefs.push("terminate:failed");
          }
        }
        const stallRefs = [...carriedStallRefs, ...livenessRefs, ...terminationRefs];
        const shortCircuit = dispatchStallShortCircuit({
          tracker: reads.tracker,
          artifacts: reads.artifacts,
        });
        if (shortCircuit !== undefined) {
          const arm =
            shortCircuit === m && reads.tracker.ok && reads.tracker.value.state === "done"
              ? ("tracker-done-merged" as const)
              : undefined;
          const facts = corroborationFactsOf(reads);
          const comparison = comparisonFor({ token: shortCircuit, reads, urlResolved: false });
          const prUrl =
            shortCircuit === po && reads.artifacts.ok ? (reads.artifacts.value.pr.url ?? "") : "";
          return record({
            token: shortCircuit,
            outcome: evidenceResult.value.completionMarker
              ? ports.harness.classify(evidenceResult.value).outcome
              : O_FAILED,
            comparison,
            corroboration: buildCorroborationRecord({
              token: shortCircuit,
              facts,
              ...(arm === undefined ? {} : { arm }),
            }),
            falseSuccess: false,
            prUrl,
            urlResolved: prUrl.length > 0,
            lastMessage: `liveness stalled; the terminal pre-restart verdict is ${shortCircuit}`,
            evidenceRefs: stallRefs,
          });
        }
        if (dispatchStallUndecidable({ tracker: reads.tracker, artifacts: reads.artifacts })) {
          return record({
            token: su,
            outcome: O_FAILED,
            errorCode: "dispatch.state-unverified",
            comparison: comparisonFor({
              token: su,
              errorCode: "dispatch.state-unverified",
              reads,
              urlResolved: false,
            }),
            corroboration: buildCorroborationRecord({ token: su }),
            falseSuccess: false,
            prUrl: "",
            urlResolved: false,
            lastMessage: "liveness stalled; truth is undecidable",
            evidenceRefs: stallRefs,
          });
        }
        // GH-347 AC-F5-4, F-5: on an adapter that declares no terminate
        // capability the engine starts NO second session. The terminal
        // pre-restart verdict already had its chance above; the only remaining
        // honest verdict is a terminal `state-unverified` at exit 2 with the
        // stall evidence. No ordinal is consumed and no iteration follows.
        if (!terminateCapable || !terminationConfirmed) {
          return record({
            token: su,
            outcome: O_FAILED,
            errorCode: "dispatch.state-unverified",
            comparison: comparisonFor({
              token: su,
              errorCode: "dispatch.state-unverified",
              reads,
              urlResolved: false,
            }),
            corroboration: buildCorroborationRecord({ token: su }),
            falseSuccess: false,
            prUrl: "",
            urlResolved: false,
            lastMessage: terminateCapable
              ? "liveness stalled; termination was not confirmed"
              : "liveness stalled; the adapter declares no terminate capability",
            evidenceRefs: stallRefs,
          });
        }
        // The LOOP keeps the budget-consulting scope (AC-F6-2/AC-F6-6): at or
        // above the bound it records `max-restarts` with the exhaustion record.
        // A composition with NO positive bound composes no restart policy, so
        // the loop never restarts automatically (it would otherwise spin on a
        // permanently stalled session); the delivery stays the delivered
        // `max-restarts` classification for the timeout.
        const decision =
          budget > 0
            ? admitDispatchRestart({ count: restarts, bound: budget })
            : {
                admitted: false as const,
                reason: "dispatch.restart-budget-exceeded" as const,
                count: restarts,
                bound: budget,
                terminal: true as const,
                escalation: "restart-budget-exhausted" as const,
              };
        if (!decision.admitted) {
          const exhaustionRef = ensureExhaustion(ports, session.value.sessionId, restarts, now);
          return record({
            token: mr,
            outcome: O_FAILED,
            errorCode: "dispatch.restart-budget-exceeded",
            comparison: comparisonFor({
              token: mr,
              errorCode: "dispatch.restart-budget-exceeded",
              reads,
              urlResolved: false,
            }),
            corroboration: buildCorroborationRecord({ token: mr }),
            falseSuccess: false,
            prUrl: "",
            urlResolved: false,
            lastMessage: `liveness stalled; restart budget exhausted at ${restarts} of ${budget}`,
            evidenceRefs: [exhaustionRef ?? "economics:exhaustion", ...stallRefs],
          });
        }
        // Below the bound: exactly one ordinal, exactly one delivered
        // `economics.restart` with reason `watchdog.liveness-stalled`, then the
        // recorded session is resumed for the next iteration.
        restarts += 1;
        const restartRecorded =
          ports.appendRestart === undefined ||
          ports.appendRestart({
            ref: ports.ref,
            runId: attemptId,
            sessionId: session.value.sessionId,
            ordinal: restarts,
            reason: "watchdog.liveness-stalled",
            recordedAt: now,
          });
        if (!restartRecorded) {
          return record({
            token: su,
            outcome: O_FAILED,
            errorCode: "dispatch.state-unverified",
            comparison: comparisonFor({
              token: su,
              errorCode: "dispatch.state-unverified",
              reads,
              urlResolved: false,
            }),
            corroboration: buildCorroborationRecord({ token: su }),
            falseSuccess: false,
            prUrl: "",
            urlResolved: false,
            lastMessage: "liveness stalled; the restart record could not be appended",
            evidenceRefs: ["economics:restart-failed", ...stallRefs],
          });
        }
        handle = session.value;
        spawnPrompt = undefined;
        // The stalled iteration appends no attempt of its own (Appendix F(E)),
        // so its verdict and termination result are carried onto the terminal
        // attempt (GH-347 F-5, AC-F5-1, §10).
        carriedStallRefs.push(...livenessRefs, ...terminationRefs);
        continue;
      }

      const evidence: HarnessEvidence = evidenceResult.value;
      const classification = ports.harness.classify(evidence);
      const harnessToken = classification.token;

      const reads = await ports.readTruth({ gateStopReferenceInstant });
      // GH-596 (TDR-0097, DEC-02/DEC-03): a clean exit stays terminal except
      // for an environmental gate stop below the two-re-admission bound.
      const gateStopEvaluation = evaluateGateStop({
        ...(reads.gateStop === undefined ? {} : { gateStop: reads.gateStop }),
        referenceInstant: gateStopReferenceInstant,
      });
      if (gateStopEvaluation !== undefined) {
        if (gateStopEvaluation.cause === "environmental") {
          const stopInstantMs = Date.parse(ports.nowIso());
          const coolDownMs = ports.environmentalCoolDownMs ?? 300_000;
          const eligibleAt: DispatchEligibleAt = {
            hostLoadBelow: ports.environmentalLoadThreshold ?? 4,
            coolDownUntil: formatEpochInstant(stopInstantMs + coolDownMs),
          };
          if (readmissionCount < DISPATCH_MAX_ENVIRONMENTAL_READMISSIONS) {
            readmissionCount += 1;
            // The continuing environmental stop appends exactly one active stop
            // record with no token and no outcome, before any wait or resume.
            if (ports.laneOwner !== undefined) {
              const activeStop = appendDispatchLane(ports.store, ports.fenceToken, {
                schema: DISPATCH_LANE_PAYLOAD_SCHEMA,
                ref: ports.ref,
                repository: ports.repository,
                attemptId,
                sessionId: session.value.sessionId,
                harnessKind: ports.harnessKind,
                owner: ports.laneOwner,
                iterationOrdinal,
                restartsConsumed: restarts - persistedRestarts,
                state: "active",
                ...(laneWorktreePath === undefined ? {} : { worktreePath: laneWorktreePath }),
                ...(nomination === undefined ? {} : { providerProfile: nomination.profile }),
                ...(ports.baseRef === undefined ? {} : { baseRef: ports.baseRef }),
                ...laneSeatsFact(),
                ...seatSwitchMembers(),
                ...versionWindowMembers(ports.harnessFacts?.()),
                stopCause: "environmental",
                parkReason: "environmental",
                eligibleAt,
                readmissionCount,
                recordedAt: formatEpochInstant(stopInstantMs),
              });
              if (!activeStop.ok) laneAppendFailed = true;
            }
            // Wait without re-admission while host load is at or above the
            // threshold and the cool-down has not elapsed; the lease keeps
            // renewing at the delivered cadence and no gate battery starts.
            let gateStopEligible = isGateStopEligible(eligibleAt, {
              ...(ports.hostLoad === undefined ? {} : { hostLoad: ports.hostLoad() }),
              nowMs: Date.parse(ports.nowIso()),
            });
            while (!gateStopEligible) {
              await maybeRenewLease();
              if (leaseLost) {
                const lostReads = staleReads();
                return record({
                  token: su,
                  outcome: O_FAILED,
                  errorCode: "dispatch.state-unverified",
                  comparison: comparisonFor({
                    token: su,
                    errorCode: "dispatch.state-unverified",
                    reads: lostReads,
                    urlResolved: false,
                  }),
                  corroboration: buildCorroborationRecord({ token: su }),
                  falseSuccess: false,
                  prUrl: "",
                  urlResolved: false,
                  lastMessage:
                    "the lease was no longer this invocation's during the gate-stop wait; no owner act was taken",
                  evidenceRefs: [],
                });
              }
              const wait = ports.waitForCadence?.(renewalCadenceMs);
              if (wait === undefined) break;
              await wait.promise;
              gateStopEligible = isGateStopEligible(eligibleAt, {
                ...(ports.hostLoad === undefined ? {} : { hostLoad: ports.hostLoad() }),
                nowMs: Date.parse(ports.nowIso()),
              });
            }
            if (gateStopEligible) {
              // A re-admission is a continuation, not a restart: same handle,
              // attempt and worktree, lifecycle prompt, zero restart ordinal.
              handle = session.value;
              automaticReadmission = true;
              spawnPrompt = undefined;
              continue;
            }
            // No wait seam was composed: end with the environmental stop fact
            // rather than re-admitting while ineligible.
            terminalStop = {
              stopCause: "environmental",
              parkReason: "environmental",
              eligibleAt,
            };
          } else {
            // At the bound: publish exactly one typed blocker question and
            // return the delivered terminal classification, never a third resume.
            terminalStop = {
              stopCause: "environmental",
              parkReason: "environmental",
              eligibleAt,
            };
            if (ports.publishBlocker !== undefined) {
              const blocker: BlockerQuestionRecord = {
                schemaId: BLOCKER_QUESTION_PAYLOAD_SCHEMA,
                id: `dispatch-gate-stop-${ports.ref}-${attemptId}`,
                type: "decision-needed",
                audience: "owner",
                lane: "dispatch",
                ref: ports.ref,
                question: `environmental gate stop reached the re-admission bound for ${ports.ref}; no third re-admission`,
                options: ["re-admit-later", "stop-lane"],
                askedAt: ports.nowIso(),
              };
              await ports.publishBlocker(blocker);
            }
          }
        } else {
          // A non-environmental stop stays terminal: typed cause and reason,
          // no eligibleAt, no active stop record and no re-admission.
          terminalStop = {
            stopCause: "non-environmental",
            parkReason: "non-environmental",
          };
        }
      }
      const derivationInput = {
        harness: {
          ok: true as const,
          value: {
            outcome: classification.outcome,
            token: harnessToken,
            exitStatus: evidence.exitStatus,
            spawnRefused: evidence.spawnRefused,
          },
        },
        artifacts: reads.artifacts,
        ledger: reads.ledger,
        tracker: reads.tracker,
        restarts: { count: restarts, bound: budget },
        handoverState: ports.handoverState,
      };
      // GH-386 F-1: the ensure-push act runs post-session and pre-classification,
      // exactly when the first derivation pass reaches the resolved open-PR arm.
      // The ladder is deterministic over unchanged injected reads, so the second
      // pass re-enters the same arm and the precondition binds every
      // classification, fresh or resumed. A composition without the capability
      // never evaluates the precondition (the daemon lane keeps its own path).
      let derivation = deriveDispatchResult(derivationInput);
      let pushParityReading: DispatchPushParityReading | undefined;
      if (ports.pushParity !== undefined && derivation.token === po && derivation.urlResolved) {
        pushParityReading = await ports.pushParity({ ref: ports.ref });
        derivation = deriveDispatchResult({ ...derivationInput, pushParity: pushParityReading });
      }

      const derivedToken = derivation.token;
      // The typed push failure is dispatch-derived, not a truth disagreement:
      // its comparison is not applicable with the one new declared reason
      // (GH-386 DM-3), overriding the failed token's delivered verify pairing.
      const comparison =
        derivation.push !== undefined && derivedToken === f
          ? buildComparisonRecord({
              kind: "dispatch-derived-failure",
              engineToken: f,
              reason: "push-parity-unmet",
            })
          : comparisonFor({
              token: derivedToken,
              ...(derivation.errorCode === undefined ? {} : { errorCode: derivation.errorCode }),
              reads,
              urlResolved: derivation.urlResolved,
            });

      let divergenceRef: string | undefined;
      let truthRef: string | undefined;
      let appendFailureCode: string | undefined;
      const delivered =
        derivation.token === su &&
        isDeliveredEvidence({
          outcome: classification.outcome,
          ledger: reads.ledger,
        });
      const truthReason = delivered ? unreadableTruthReason(reads) : undefined;
      if (delivered && truthReason !== undefined) {
        truthRef = `truth:unreadable:${truthReason}`;
        const ledger = readDispatchDivergences(ports.store);
        const folded = ledger.ok ? foldDispatchDivergences(ledger.records) : [];
        // A replayed attempt is already represented by its own divergence,
        // resolved or not; never open a second record for it.
        const recordedAttempt = folded.some(
          (entry) =>
            entry.attemptId === attemptId &&
            entry.repository === ports.repository &&
            entry.ref === ports.ref &&
            entry.comparisonClass === "not-applicable" &&
            entry.engineToken === su &&
            entry.comparisonToken === null,
        );
        if (!recordedAttempt) {
          const existing = folded.find((entry) =>
            isDeliveredEvidenceDivergence(entry, ports.repository, ports.ref),
          );
          if (existing !== undefined) {
            divergenceRef = existing.divergenceId;
          } else {
            const candidate = ports.newDivergenceId();
            const appended = appendDispatchDivergence(ports.store, ports.fenceToken, {
              schema: DISPATCH_DIVERGENCE_PAYLOAD_SCHEMA,
              divergenceId: candidate,
              repository: ports.repository,
              ref: ports.ref,
              attemptId,
              state: "open",
              comparisonClass: "not-applicable",
              engineToken: su,
              comparisonToken: null,
              evidenceRefs: [`attempt:${attemptId}`, truthRef],
              recordedAt: now,
            });
            if (appended.ok) divergenceRef = candidate;
            else appendFailureCode = appended.code;
          }
        }
      } else if (comparison.outcome === "mismatch") {
        divergenceRef = ports.newDivergenceId();
        appendDispatchDivergence(ports.store, ports.fenceToken, {
          schema: DISPATCH_DIVERGENCE_PAYLOAD_SCHEMA,
          divergenceId: divergenceRef,
          repository: ports.repository,
          ref: ports.ref,
          attemptId,
          state: "open",
          comparisonClass: comparison.class,
          engineToken: derivedToken,
          comparisonToken: comparison.token,
          evidenceRefs: [`attempt:${attemptId}`],
          recordedAt: now,
        });
      }

      const facts = corroborationFactsOf(reads);
      // The arm is the derivation's own decision (GH-347 DEC-6): the one
      // derivation decides it; both evaluation sites pass it unchanged.
      const corroborationArm = derivation.corroborationArm;
      const corroboration = buildCorroborationRecord({
        token: derivedToken,
        facts,
        ...(corroborationArm === undefined ? {} : { arm: corroborationArm }),
      });
      const unreadable = unreadableCorroborationSources(facts);
      const falseSuccess = classifyFalseSuccess({
        token: derivedToken,
        comparison,
        corroboration,
        ...(unreadable.length === 0 ? {} : { unreadable }),
        ...(corroborationArm === undefined ? {} : { arm: corroborationArm }),
      });

      const trackerExhausted =
        !reads.tracker.ok && reads.tracker.identity === "tracker:exhausted"
          ? ["tracker:exhausted"]
          : [];
      const parityUnreadable = pushParityReading !== undefined && !pushParityReading.ok;
      const evidenceRefs = [
        ...trackerExhausted,
        `attempt:${attemptId}`,
        ...(parityUnreadable ? ["truth:unreadable:state"] : []),
        ...(truthRef === undefined ? [] : [truthRef]),
        ...(appendFailureCode === undefined ? [] : ["divergence:append-failed"]),
        ...livenessRefs,
        ...carriedStallRefs,
      ].slice(0, DISPATCH_MAX_EVIDENCE_REFS);
      const lastMessage =
        appendFailureCode === undefined
          ? derivation.lastMessage
          : `delivered-evidence divergence append failed (${appendFailureCode}); the attempt was recorded without a divergence reference`;

      return record({
        token: derivedToken,
        outcome: derivation.outcome,
        ...(derivation.errorCode === undefined ? {} : { errorCode: derivation.errorCode }),
        ...(appendFailureCode === undefined ? {} : { envelopeErrorCode: appendFailureCode }),
        comparison,
        corroboration,
        falseSuccess,
        prUrl: derivation.prUrl,
        urlResolved: derivation.urlResolved,
        lastMessage,
        evidenceRefs,
        ...(derivation.push === undefined
          ? {}
          : { pushRef: dispatchPushEvidenceRef(derivation.push.verdict), push: derivation.push }),
        ...(divergenceRef === undefined ? {} : { divergenceRef }),
      });
    }
  } finally {
    // F-3: release only the lease this invocation still owns. A lost lease is
    // the successor's; the release matches on holder, so releasing it would
    // delete the successor's live claim.
    if (!leaseLost) ports.releaseLease(releaseCause, leaseHeartbeatAt);
  }
};

/**
 * One dispatch run, with the post-provisioning cleanup fact on a failure
 * (GH-472 AC-05, PROOF-05).
 *
 * A run that provisioned a lane worktree and then failed carries the path and
 * whether this attempt created it; the composition removes only what it created
 * through its dirty-refusing seam. A successful run and a run that provisioned
 * nothing are unchanged.
 */
export const runDispatch = async (ports: DispatchPorts): Promise<DispatchRunResult> => {
  const out: { provisioning?: DispatchFailureProvisioningFact } = {};
  const result = await runDispatchOnce(ports, out);
  if (result.ok || out.provisioning === undefined) return result;
  return {
    ...result,
    error: { ...result.error, provisioning: out.provisioning },
  };
};
