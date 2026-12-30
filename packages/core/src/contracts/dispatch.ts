/**
 * The dispatch command-family language (GH-239 F-1..F-12, DM-1..DM-8).
 *
 * Runtime-neutral by construction: types and `as const` data only. The three
 * additive record kinds, their payload schemas and key prefixes, the derived
 * authority view, the declared comparison record, the closed evidence-class
 * union, the handover gate vocabulary, the corroboration sufficiency map, and
 * the bounded constants live here as the single typed home. The eleven result
 * tokens are imported from the delivered taxonomy; this module declares no
 * second token list.
 */

import type {
  ContractConflictClass,
  ContractConflictLockClass,
  ContractConflictReason,
  ContractConflictVerdict,
} from "./contract-conflicts.js";
import type { DeliveryResultToken } from "./delivery-result.js";
import type { ProviderObservationSummary } from "./provider.js";
import type {
  HarnessKind,
  HarnessMode,
  HarnessModeOrigin,
  HarnessOutcome,
  HarnessRunOutcome,
  HarnessSeatBinding,
  HarnessSessionHandle,
  HarnessVersionVerdict,
  HarnessVersionWindowOrigin,
} from "./harness.js";
import type { CommandResultError } from "./result.js";

/** The result-token alias; keeps the payload field types readable and bounded. */
export type DispatchToken = DeliveryResultToken;

/** The attempt record kind and its self-describing payload schema (EVT-1). */
export const DISPATCH_ATTEMPT_RECORD_KIND = "dispatch.attempt" as const;
export const DISPATCH_ATTEMPT_PAYLOAD_SCHEMA = "delivery.dispatch.attempt.v1" as const;
export const DISPATCH_ATTEMPT_KEY_PREFIX = "dispatch.attempt." as const;

/** The divergence record kind and its payload schema (EVT-2). */
export const DISPATCH_DIVERGENCE_RECORD_KIND = "dispatch.divergence" as const;
export const DISPATCH_DIVERGENCE_PAYLOAD_SCHEMA = "delivery.dispatch.divergence.v1" as const;
export const DISPATCH_DIVERGENCE_KEY_PREFIX = "dispatch.divergence." as const;

/** The handover record kind and its payload schema (EVT-3). */
export const DISPATCH_HANDOVER_RECORD_KIND = "dispatch.handover" as const;
export const DISPATCH_HANDOVER_PAYLOAD_SCHEMA = "delivery.dispatch.handover.v1" as const;
export const DISPATCH_HANDOVER_KEY_PREFIX = "dispatch.handover." as const;

/** The derived per-repository authority view (DM-4); rebuildable, not an event. */
export const DISPATCH_AUTHORITY_SCHEMA = "delivery.dispatch.authority.v1" as const;
export const DISPATCH_AUTHORITY_DOCUMENT_NAME = "dispatch-authority.json" as const;

/**
 * The checkout-scoped first-use identity marker file name (DEC-13, TDR-0015
 * §6): created once inside the checkout's `<git-common-dir>`.
 */
export const DISPATCH_IDENTITY_MARKER_NAME = "dispatch-identity.json" as const;

/** The declared record-key builders: one store-scoped key per record. */
export const dispatchAttemptRecordKey = (attemptId: string): string =>
  `${DISPATCH_ATTEMPT_KEY_PREFIX}${attemptId}`;

export const dispatchDivergenceRecordKey = (divergenceId: string): string =>
  `${DISPATCH_DIVERGENCE_KEY_PREFIX}${divergenceId}`;

export const dispatchHandoverRecordKey = (repository: string): string =>
  `${DISPATCH_HANDOVER_KEY_PREFIX}${repository}`;

/** The closed evidence-class union (TDR-0015 §2). */
export const DISPATCH_EVIDENCE_CLASSES = ["pilot", "controlled-proof", "smoke", "fixture"] as const;

export type DispatchEvidenceClass = (typeof DISPATCH_EVIDENCE_CLASSES)[number];

/** The documented configuration default for a production dispatch composition. */
export const DISPATCH_DEFAULT_EVIDENCE_CLASS: DispatchEvidenceClass = "pilot" as const;

/** The closed comparison classes (TDR-0015 §5). */
export const DISPATCH_COMPARISON_CLASSES = [
  "verify-change",
  "tracker-truth",
  "not-applicable",
] as const;

export type DispatchComparisonClass = (typeof DISPATCH_COMPARISON_CLASSES)[number];

/** The closed comparison outcomes; `not-applicable` iff the class is. */
export const DISPATCH_COMPARISON_OUTCOMES = ["match", "mismatch", "not-applicable"] as const;

export type DispatchComparisonOutcome = (typeof DISPATCH_COMPARISON_OUTCOMES)[number];

/**
 * The closed push-verdict union (GH-386 DM-1): the one value the `push:<verdict>`
 * evidence-reference family and the machine-envelope push block may carry.
 */
export const DISPATCH_PUSH_VERDICTS = ["clean", "pushed", "failed"] as const;

export type DispatchPushVerdict = (typeof DISPATCH_PUSH_VERDICTS)[number];

/**
 * The `push:<verdict>` evidence-reference family (GH-386 DM-1): identifiers
 * only, reserved ahead of the evidence slice, within the 16-reference budget.
 */
export const dispatchPushEvidenceRef = (verdict: DispatchPushVerdict): string => `push:${verdict}`;

/**
 * The injected terminal parity fact (GH-386 DM-1): the local branch head and
 * the pull request's head, compared for equality — the verify-gates
 * `push-parity` definition consumed at dispatch classification. Both heads are
 * the full-hex reads the fact sources returned; no payload travels with them.
 */
export type DispatchPushParityFacts = {
  readonly localHead: string;
  readonly remoteHead: string;
  readonly verdict: DispatchPushVerdict;
  readonly parity: boolean;
};

/**
 * The parity precondition's read (GH-386 F-1): the terminal facts, or the
 * classified unreadable direction. An unreadable read is the delivered
 * undecidable-truth semantics (`state-unverified` at exit 2), never the typed
 * push failure.
 */
export type DispatchPushParityReading =
  | { readonly ok: true; readonly facts: DispatchPushParityFacts }
  | { readonly ok: false; readonly reason: "unreadable"; readonly identity?: string };

/**
 * The one injected ensure-push capability (GH-386 F-1, DEC-1): post-session and
 * pre-classification, it reads the parity facts, pushes fast-forward exactly
 * once when the heads are unequal, re-reads parity once, and answers the
 * terminal facts. Production composes it over the adapters push seam; a
 * composition that omits it declares no act and keeps the delivered
 * classification.
 */
export type DispatchPushParityPort = (input: {
  readonly ref: string;
}) => Promise<DispatchPushParityReading>;

/**
 * The additive optional machine-envelope `push` block (GH-386 DM-2): present
 * together-or-absent-together exactly when the parity precondition evaluated
 * (the `pr-open` success and the typed push failure), bounded single-line
 * members, the whole block within the delivered 256-character dispatch bound.
 */
export type DispatchEnvelopePushBlock = {
  readonly verdict: DispatchPushVerdict;
  readonly localHead: string;
  readonly remoteHead: string;
  readonly parity: boolean;
};

/** The two declared comparison reasons. */
export const DISPATCH_COMPARISON_REASONS = [
  "dispatch-session-family",
  "comparison-source-unavailable",
  "push-parity-unmet",
] as const;

export type DispatchComparisonReason = (typeof DISPATCH_COMPARISON_REASONS)[number];

/**
 * The one declared per-attempt comparison record (DM-1, AC-F4-6).
 *
 * `token` is null iff the class is `not-applicable`, and the outcome is
 * `not-applicable` iff the class is. `urlResolved` is present for tracker
 * facts; URL resolution is an attribute, never part of the comparison.
 */
export type DispatchComparisonRecord = {
  readonly class: DispatchComparisonClass;
  readonly token: DispatchToken | null;
  readonly outcome: DispatchComparisonOutcome;
  readonly reason?: DispatchComparisonReason;
  readonly urlResolved?: boolean;
};

/** The closed handover authority values (DM-4). */
export const DISPATCH_HANDOVER_STATES = ["dual-run", "authoritative"] as const;

export type DispatchHandoverState = (typeof DISPATCH_HANDOVER_STATES)[number];

/** The closed handover record operations (EVT-3). */
export const DISPATCH_HANDOVER_OPERATIONS = ["authoritative", "dual-run"] as const;

export type DispatchHandoverOperation = (typeof DISPATCH_HANDOVER_OPERATIONS)[number];

/** The tri-state corroboration vocabulary (DM-8, NFR-10). */
export const DISPATCH_CORROBORATION_STATES = [
  "satisfied",
  "unsatisfied",
  "not-applicable",
] as const;

export type DispatchCorroborationState = (typeof DISPATCH_CORROBORATION_STATES)[number];

/** The three independent corroboration sources. */
export const DISPATCH_CORROBORATION_SOURCES = ["pm-notes", "tracker", "ci"] as const;

export type DispatchCorroborationSource = (typeof DISPATCH_CORROBORATION_SOURCES)[number];

/** One attempt's corroboration record: a state per declared source, always present. */
export type DispatchCorroborationRecord = {
  readonly pmNotes: DispatchCorroborationState;
  readonly tracker: DispatchCorroborationState;
  readonly ci: DispatchCorroborationState;
};

/**
 * The declared corroboration sufficiency map (DM-8, Appendix B.4).
 *
 * A success-claimed token requires the listed sources; a non-success token
 * requires none and satisfies corroboration vacuously. `pm-notes` covers the
 * completed-phase ledger, including the ledger/queue fact that no work remains.
 */
export const DISPATCH_CORROBORATION_SUFFICIENCY = {
  merged: ["pm-notes", "tracker", "ci"],
  "pr-open": ["tracker"],
  "pr-open-unverified": ["tracker"],
  blocked: ["tracker"],
  finished: ["pm-notes"],
  "noop-lane-nothing-to-do": ["pm-notes"],
  failed: [],
  partial: [],
  "max-restarts": [],
  "state-unverified": [],
  "noop-lane-permission": [],
} as const satisfies Readonly<Record<DeliveryResultToken, readonly DispatchCorroborationSource[]>>;

/**
 * The closed corroboration-arm vocabulary (GH-347 DM-4, TDR-0053; AC-F8-1,
 * AC-F8-4). Exactly the two arms whose required evidence source changed: a
 * tracker-done `merged` and a nothing-to-do result are corroborated by the
 * tracker fact alone. Every other token keeps its token-keyed requirement.
 */
export const DISPATCH_CORROBORATION_ARMS = ["tracker-done-merged", "nothing-to-do"] as const;

export type DispatchCorroborationArm = (typeof DISPATCH_CORROBORATION_ARMS)[number];

/** The arm-keyed sufficiency entries; the only additions to the token map. */
export const DISPATCH_CORROBORATION_ARM_SUFFICIENCY = {
  "tracker-done-merged": ["tracker"],
  "nothing-to-do": ["tracker"],
} as const satisfies Readonly<
  Record<DispatchCorroborationArm, readonly DispatchCorroborationSource[]>
>;

/** The four handover conditions, in evaluation order (DM-7). */
export const DISPATCH_HANDOVER_CONDITIONS = [
  "truth",
  "coverage",
  "floor",
  "corroboration",
] as const;

export type DispatchHandoverCondition = (typeof DISPATCH_HANDOVER_CONDITIONS)[number];

/**
 * The closed condition-status pair (TDR-0031 D2, DM-3).
 *
 * `unverifiable` is a window-level verdict, never a condition status: a
 * truncated read reports `verdict: "unverifiable"` plus `truncation`, and the
 * statuses stay explicitly "over the visible window".
 */
export const DISPATCH_CONDITION_STATES = ["met", "open"] as const;

export type DispatchConditionState = (typeof DISPATCH_CONDITION_STATES)[number];

/**
 * One condition's status in the declared order (TDR-0031 D2, DM-3).
 *
 * Exactly `{condition, status}` — no `detail`. The detail text stays where it
 * already lives (`unmetConditions` on the handover surface, the typed summary
 * fields), so the shared shape carries no second detail vocabulary.
 */
export type DispatchConditionStatus = {
  readonly condition: DispatchHandoverCondition;
  readonly status: DispatchConditionState;
};

/** The closed window-start reasons (DM-6, DEC-10). */
export const DISPATCH_WINDOW_START_REASONS = [
  "first-counted-dispatch",
  "false-success-incident-reset",
  "no-counted-dispatch",
] as const;

export type DispatchWindowStartReason = (typeof DISPATCH_WINDOW_START_REASONS)[number];

/** The closed gate verdicts (DM-6, DM-7). */
export const DISPATCH_GATE_VERDICTS = ["eligible", "ineligible", "unverifiable"] as const;

export type DispatchGateVerdict = (typeof DISPATCH_GATE_VERDICTS)[number];

/** The closed resume modes (F-3). */
export const DISPATCH_RESUME_MODES = ["attach-continue", "resume-prompt-reentry"] as const;

export type DispatchResumeMode = (typeof DISPATCH_RESUME_MODES)[number];

/**
 * The closed reasons a resume's not-observed outcome carries (GH-426 DM-3,
 * DM-7, DEC-13): `not-started` when the bound expired with no run start later
 * than the reference instant, `activity-unobservable` when the run source
 * cannot answer at all. One vocabulary serves the one error identity; it is
 * never a second identity and never a comparison reason.
 */
export const DISPATCH_RESUME_NOT_STARTED_REASONS = [
  "not-started",
  "activity-unobservable",
] as const;

export type DispatchResumeNotStartedReason = (typeof DISPATCH_RESUME_NOT_STARTED_REASONS)[number];

/**
 * The run one resumed iteration observed from start to end (GH-426 DM-1,
 * DEC-5, DEC-12): the recorded session identity, the persisted run start
 * instant (later than the iteration's reference instant), the persisted run end
 * instant (at or after that start), and the run's closed outcome.
 */
export type DispatchObservedRun = {
  readonly sessionId: string;
  readonly startedAt: string;
  readonly endedAt: string;
  readonly outcome: HarnessRunOutcome;
};

/** The closed increment variants carried on the phase ledger (the plan variants). */
export const DISPATCH_LEDGER_VARIANTS = ["full", "lite", "unknown"] as const;

export type DispatchLedgerVariant = (typeof DISPATCH_LEDGER_VARIANTS)[number];

/** One bounded evidence reference; identifiers only, never content. */
export type DispatchEvidenceReference = string;

/** The durable per-dispatch attempt record payload (EVT-1, DM-1). */
export type DispatchAttemptRecord = {
  readonly schema: typeof DISPATCH_ATTEMPT_PAYLOAD_SCHEMA;
  readonly attemptId: string;
  /** Normalized `host/owner/name` identity; never a checkout-path digest. */
  readonly repository: string;
  readonly ref: string;
  readonly harness: HarnessKind;
  readonly evidenceClass: DispatchEvidenceClass;
  readonly startedAt: string;
  readonly finishedAt: string;
  readonly handoverState: DispatchHandoverState;
  readonly outcome: HarnessOutcome;
  readonly token: DispatchToken;
  readonly comparison: DispatchComparisonRecord;
  readonly divergenceRef?: string;
  readonly falseSuccess: boolean;
  readonly corroboration: DispatchCorroborationRecord;
  readonly resumeMode?: DispatchResumeMode;
  readonly prefillCostAcknowledged?: boolean;
  /** The nominated provider profile recorded at admission (GH-294 DM-1); classified absence on pre-change records. */
  readonly providerProfile?: string;
  /** The additive bounded provider observation summary recorded at admission (GH-420 API-09). */
  readonly providerObservation?: ProviderObservationSummary;
  /**
   * The session identities this attempt held — one per spawn/resume (GH-335
   * DM-8). Absent on a pre-change record and on an attempt that held none; an
   * attempt with no identity is disclosed as a counted unattributed attempt by
   * the capture, never inferred.
   */
  readonly sessionIds?: readonly string[];
  /**
   * The single-seat binding the composition resolved for this attempt's spawn
   * (GH-335 DM-4, TDR-0040 decision 4). Absent on a pre-change record and on a
   * role-less run; capture cites it rather than re-deriving a seat from the
   * current profile.
   */
  readonly binding?: HarnessSeatBinding;
  /**
   * The normalized observed harness version this attempt ran on (GH-335 F-1;
   * TDR-0041 decision 4). Absent on a pre-change record; never fabricated.
   */
  readonly harnessVersion?: string | null;
  /** The window verdict the attempt ran under. */
  readonly versionVerdict?: HarnessVersionVerdict;
  /** The selected integration mode, and its origin (DEC-2, TDR-0042). */
  readonly mode?: HarnessMode;
  readonly modeOrigin?: HarnessModeOrigin;
  /**
   * The effective version window this attempt ran under and its origin
   * (GH-480; TDR-0091). Additive and optional: absent on a pre-change record,
   * validated when present, and never a failure-envelope member.
   */
  readonly versionWindow?: readonly string[];
  readonly versionWindowOrigin?: HarnessVersionWindowOrigin;
  /**
   * The run this attempt's terminal iteration observed from its start to its
   * end (GH-426 DM-1, DEC-5, DEC-12). Present exactly when the terminal
   * evidence came from a resumed run whose start and end were both observed;
   * absent on the not-observed arms, on a fresh-spawn terminal iteration, and
   * on every pre-change record, never null and never an empty object. A reader
   * never infers it from the previous lane record. Identifiers, instants, and
   * one closed token only, single line.
   */
  readonly observedRun?: DispatchObservedRun;
  readonly evidenceRefs: readonly DispatchEvidenceReference[];
  readonly recordedAt: string;
};

/** The durable divergence record payload (EVT-2, DM-2). */
export type DispatchDivergenceRecord = {
  readonly schema: typeof DISPATCH_DIVERGENCE_PAYLOAD_SCHEMA;
  readonly divergenceId: string;
  readonly repository: string;
  readonly ref: string;
  readonly attemptId: string;
  readonly state: "open" | "resolved";
  readonly comparisonClass: DispatchComparisonClass;
  readonly engineToken: DeliveryResultToken;
  readonly comparisonToken: DeliveryResultToken | null;
  readonly note?: string;
  readonly principal?: string;
  readonly resolvedAt?: string;
  readonly evidenceRefs: readonly DispatchEvidenceReference[];
  readonly recordedAt: string;
};

/** The conditions snapshot carried on the handover record (EVT-3, DM-3). */
export type DispatchHandoverConditionsSnapshot = {
  readonly verdict: DispatchGateVerdict;
  readonly windowStart: string;
  readonly windowStartReason: DispatchWindowStartReason;
  readonly countedDeliveries: number;
  readonly coveragePresent: readonly DeliveryResultToken[];
  readonly coverageMissing: readonly DeliveryResultToken[];
  readonly incidents: number;
  readonly unresolvedDivergences: number;
  readonly floorMet: boolean;
  readonly corroborationSatisfied: number;
};

/** The durable handover/reversal record payload (EVT-3, DM-3). */
export type DispatchHandoverRecord = {
  readonly schema: typeof DISPATCH_HANDOVER_PAYLOAD_SCHEMA;
  readonly repository: string;
  readonly operation: DispatchHandoverOperation;
  readonly conditions: DispatchHandoverConditionsSnapshot;
  readonly evidenceRefs: readonly DispatchEvidenceReference[];
  readonly principal: string;
  readonly recordedAt: string;
};

/** The derived per-repository authority view (DM-4). */
export type DispatchAuthorityView = {
  readonly schema: typeof DISPATCH_AUTHORITY_SCHEMA;
  readonly repository: string;
  readonly authority: DispatchHandoverState;
  readonly handoverRef?: string;
  readonly recordedAt: string;
  readonly reversalAvailable: boolean;
};

/** The injected authority-read port: absent, unreadable, or malformed is dual-run. */
export type DispatchAuthorityReadPort = (input: {
  readonly repository: string;
}) => DispatchAuthorityView;

/** The phase-ledger projection carried on an envelope (DM-5). */
export type DispatchPhaseLedger = {
  readonly completed: number;
  readonly total: number;
  readonly variant: DispatchLedgerVariant;
};

/**
 * The dispatch envelope error (DM-3, DEC-4): the delivered `CommandResultError`
 * plus an additive bounded detail carrying the underlying harness failure
 * identity. The detail is optional because non-spawn dispatch error rows do not
 * carry one; on the pre-session spawn path it is always present.
 *
 * GH-426 DM-7 widens `kind` to admit `"dispatch"` and adds the additive-optional
 * `reason`, present exactly on `dispatch.resume-not-started` with one member of
 * `DISPATCH_RESUME_NOT_STARTED_REASONS`. It is absent on every other row, so
 * every delivered detail rendering is byte-identical.
 */
export type DispatchEnvelopeError = CommandResultError & {
  readonly detail?: {
    readonly kind: "harness" | "config" | "dispatch";
    readonly code: string;
    readonly field?: string;
    readonly reason?: DispatchResumeNotStartedReason;
  };
};

/**
 * One additive bounded episode fact on a dispatch result (GH-413 DM-4). */
export type DispatchEpisodeFact = {
  readonly episodeId: string;
  readonly cause: "peak-window";
  readonly until: string;
  readonly resumedAt?: string;
  readonly preservation?: "preserved" | "session-state-not-preserved";
  readonly refusal?: string;
};

/** The declared dispatch envelope `data` (DM-5). */
export type DispatchEnvelopeData = {
  readonly result: DeliveryResultToken;
  readonly prUrl: string;
  readonly phaseLedger: DispatchPhaseLedger;
  readonly restarts: number;
  readonly resumeAmplification: string;
  readonly harness: HarnessKind;
  readonly handoverState: DispatchHandoverState;
  readonly outcome: HarnessOutcome;
  /** Present only for an attempt-stage classified failure, never for success. */
  readonly error?: DispatchEnvelopeError;
  /** Bounded, single-line, redacted summary; also feeds text `last_message=`. */
  readonly lastMessage: string;
  /**
   * Present exactly when the parity precondition evaluated (GH-386 DM-2): the
   * `pr-open` success and the typed push failure. Additive optional — absent on
   * every outcome where the precondition did not evaluate; text mode never
   * carries it.
   */
  readonly push?: DispatchEnvelopePushBlock;
  /** The additive bounded peak-window episode fact (GH-413 DM-4); absent otherwise. */
  readonly episode?: DispatchEpisodeFact;
  /** Present only when a bounded field was truncated. */
  readonly truncation?: {
    readonly field: string;
    readonly omittedChars: number;
  };
};

/**
 * The one shared repository-scoped divergence block (GH-289 F-5, F-7; DEC-15).
 *
 * `unresolved` is the exact folded open count for the reported repository,
 * `unresolvedIds` is its declared at-most-20 list, and `idsTruncated` is true
 * exactly when identifiers were omitted. No surface derives the count from the
 * list's length.
 */
export type DispatchDivergenceBlock = {
  readonly reported: number;
  readonly resolved: number;
  readonly unresolved: number;
  readonly unresolvedIds: readonly string[];
  readonly idsTruncated: boolean;
};

/**
 * The dual-run resolve success data (GH-289 F-5, DM-3): the five delivered keys
 * keep their names and order, followed by the additive mode, subject repository
 * and the shared divergence block.
 */
export type DispatchResolveData = {
  readonly divergenceId: string;
  readonly state: "open" | "resolved";
  readonly resolved: boolean;
  readonly note?: string;
  readonly principal?: string;
  readonly mode: "local-evidence";
  readonly repository: string;
  readonly divergences: DispatchDivergenceBlock;
};

/** One unmet gate condition with its declared detail. */
export type DispatchUnmetCondition = {
  readonly condition: DispatchHandoverCondition;
  readonly detail: string;
};

/** One reported excluded evidence class with its count (DM-6). */
export type DispatchExcludedEvidenceClass = {
  readonly evidenceClass: DispatchEvidenceClass;
  readonly count: number;
};

/** The dual-run summary `data` (DM-6). */
export type DispatchSummaryData = {
  readonly repository: string;
  readonly windowStart: string;
  readonly windowStartReason: DispatchWindowStartReason;
  readonly windowEnd: string;
  readonly dayCount: number;
  readonly countedDeliveries: number;
  readonly countedEvidenceClass: DispatchEvidenceClass;
  readonly excludedEvidenceClasses: readonly DispatchExcludedEvidenceClass[];
  readonly incidents: number;
  readonly divergences: DispatchDivergenceBlock;
  readonly coverage: {
    readonly present: readonly DeliveryResultToken[];
    readonly missing: readonly DeliveryResultToken[];
  };
  readonly corroboration: {
    readonly satisfied: number;
    readonly unsatisfied: number;
    readonly unsatisfiedRefs: readonly string[];
  };
  readonly eligibility: boolean;
  readonly verdict: DispatchGateVerdict;
  readonly unmetConditions: readonly DispatchUnmetCondition[];
  /** The corroborated counted attempts; declared identical to `corroboration.satisfied`. */
  readonly cleanDispatches: number;
  /** The trailing run of clean counted attempts ending at the window's last one. */
  readonly consecutiveCleanDispatches: number;
  /** The four ordered condition statuses (TDR-0031 D2); `open` equals `unmetConditions`. */
  readonly conditions: readonly DispatchConditionStatus[];
  readonly floor: {
    readonly met: boolean;
    readonly countedDeliveries: number;
    readonly consecutiveDates: number;
    readonly onlyFloor: true;
  };
  readonly truncation?: {
    readonly bound: number;
    readonly omittedRecords: number;
  };
};

/**
 * The attempts read-side reference source (GH-289 F-2): `flag` when the caller
 * supplied `--ref`, `active-change` when it resolved from the local context.
 */
export type AttemptsRefSource = "flag" | "active-change";

/**
 * One projected attempt (GH-289 F-2, DM-2, Appendix D).
 *
 * Exactly sixteen consumer fields: the attempt's identity, its result, its
 * comparison, its corroboration triple, its single divergence reference, its
 * timing, and its bounded citations. `endedAt` is the consumer name for the
 * record's finish timestamp; `divergenceRef` is singular or explicit `null`.
 */
export type DispatchAttemptView = {
  readonly attemptId: string;
  readonly repository: string;
  readonly ref: string;
  readonly harness: HarnessKind;
  readonly evidenceClass: DispatchEvidenceClass;
  readonly outcome: HarnessOutcome;
  readonly token: DispatchToken;
  readonly startedAt: string;
  readonly endedAt: string;
  readonly divergenceRef: string | null;
  readonly corroboration: DispatchCorroborationRecord;
  readonly falseSuccess: boolean;
  readonly comparison: {
    readonly class: DispatchComparisonClass;
    readonly token: DispatchToken | null;
    readonly outcome: DispatchComparisonOutcome;
  };
  readonly resumeMode: DispatchResumeMode | null;
  /** The nominated provider profile, or null classified absence for pre-change records (GH-294 DM-1). */
  readonly providerProfile: string | null;
  readonly evidenceRefs: readonly DispatchEvidenceReference[];
  readonly recordedAt: string;
};

/** The single declared truncation object (GH-289 DM-5); ledger scope wins. */
export type DispatchAttemptsTruncation = {
  readonly scope: "ledger" | "page";
  readonly bound: number;
  readonly omittedRecords: number;
};

/**
 * The `attempts.v1` read-side data (GH-289 F-2, DM-1, Appendix D).
 *
 * Eight always-present keys plus `truncation` only when a bound binds and one
 * declared `excluded.foreignRepository` count over the retained ledger window.
 */
export type DispatchAttemptsData = {
  readonly repository: string;
  readonly ref: string;
  readonly refSource: AttemptsRefSource;
  readonly limit: number;
  readonly matched: number;
  readonly hasMore: boolean;
  readonly attempts: readonly DispatchAttemptView[];
  readonly excluded: { readonly foreignRepository: number };
  readonly truncation?: DispatchAttemptsTruncation;
};

/** The attempts-only page bounds (GH-289 DM-4); the byte/line budgets are shared. */
export const ATTEMPTS_DEFAULT_LIMIT = 20 as const;
export const ATTEMPTS_MIN_LIMIT = 1 as const;
export const ATTEMPTS_MAX_LIMIT = 100 as const;
export const ATTEMPTS_HUMAN_ROW_BUDGET = 37 as const;
/** The canonical decimal limit form: no sign, no whitespace, no leading zero. */
export const ATTEMPTS_LIMIT_PATTERN = "[1-9][0-9]*" as const;

/** Bounded read and output constants (NFR-4). */
export const DISPATCH_MAX_ATTEMPT_RECORDS = 5000 as const;
export const DISPATCH_MAX_MACHINE_BYTES = 65536 as const;
export const DISPATCH_MAX_HUMAN_LINES = 40 as const;
export const DISPATCH_MAX_HUMAN_BYTES = 8192 as const;
export const DISPATCH_MAX_LAST_MESSAGE_CHARS = 512 as const;
/** The additive error-detail bound (NFR-6): single-line identifiers only. */
export const DISPATCH_MAX_ERROR_DETAIL_CHARS = 256 as const;
export const DISPATCH_MAX_EVIDENCE_REFS = 16 as const;
export const DISPATCH_MAX_NOTE_CHARS = 240 as const;
export const DISPATCH_MAX_DIVERGENCE_IDS = 20 as const;

/** The exposure floor constants (DM-7, DEC-12). */
export const DISPATCH_FLOOR_DISPATCHES = 20 as const;
export const DISPATCH_FLOOR_CONSECUTIVE_DATES = 7 as const;

/** The default liveness cadence name; the value comes from configuration. */
export const DISPATCH_LIVENESS_INTERVAL_KEY = "lane.liveness-interval" as const;
export const DISPATCH_RESTART_BUDGET_KEY = "lane.restart-budget" as const;

/**
 * The resume-start bound name (GH-426 DM-4), co-located with the delivered
 * `lane.*` keys and read once at composition: how long a resumed iteration
 * awaits the resumed run's start, in integer milliseconds greater than zero.
 * The shipped default lives in the config catalog's `LANE_DEFAULTS`; the
 * observation path never looks the key up per read.
 */
export const DISPATCH_RESUME_START_BOUND_KEY = "lane.resume-start-bound" as const;

/**
 * The worker settings keys for worktree lanes (GH-404 DM-3, DM-4); additive,
 * co-located with the delivered `lane.*` keys. `lane.worktree-root` declares
 * the root under which lane worktrees are created (unset means the
 * sibling-of-main-checkout default, derived from the clone's physical
 * location); `lane.disable-worktrees` is the opt-in exception (unset or false
 * keeps worktree lanes on; true is byte-for-byte today's behaviour).
 */
export const DISPATCH_WORKTREE_ROOT_KEY = "lane.worktree-root" as const;
export const DISPATCH_DISABLE_WORKTREES_KEY = "lane.disable-worktrees" as const;

/**
 * The automatic peak-pausing exception key (GH-413 DM-6, DEC-2), additive and
 * co-located with the delivered `lane.*` keys: unset or false keeps automatic
 * pausing on, true supplies no in-flight window watch.
 */
export const DISPATCH_DISABLE_PEAK_PAUSING_KEY = "lane.disable-peak-pausing" as const;

/* ------------------------------------------------------------------------- */
/* GH-347 — the dispatch-owned durable lane record, the fresh-spawn title     */
/* fact, and the injected delay vocabulary. Data and types only.              */
/* ------------------------------------------------------------------------- */

/** The bounded seat-switch entry cap on a dispatch or daemon lane record (GH-421 DEC-02). */
export const DISPATCH_MAX_SEAT_SWITCHES = 8 as const;

/** The closed causes a running lane's seat switch may carry (GH-421 DEC-02). */
export const DISPATCH_SEAT_SWITCH_CAUSES = [
  "peak-window",
  "quota-exhausted",
  "balance-below-floor",
] as const;
export type DispatchSeatSwitchCause = (typeof DISPATCH_SEAT_SWITCH_CAUSES)[number];

/**
 * One additive bounded seat-switch entry (GH-421 DEC-02): recorded on every
 * active DispatchLaneRecord this invocation appends and on the terminal record,
 * absent on pre-change records. An open switch has no endedAt; a return to the
 * bound provider at a session boundary closes endedAt without a switched event.
 */
export type DispatchSeatSwitch = {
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
  readonly endedAt?: string;
};

/**
 * One current effective seat of a switched lane (GH-421 AC-08): the seat, the
 * substituted provider/model/profile it runs on now, whether it is substituted,
 * and the bound provider (and bound model when recorded) it was switched from.
 */
export type DispatchSwitchedSeat = {
  readonly seat: string;
  readonly provider: string;
  readonly model: string;
  readonly profile: string;
  readonly substituted: boolean;
  readonly boundProvider: string;
  readonly boundModel?: string;
};

/**
 * The additive optional switched fact on the status, lanes and board surfaces
 * (GH-421 AC-08), derived from the open seat-switch entries of the newest
 * dispatch.lane or daemon.lane record and its lane binding set. Absent when no
 * switch is open, so pre-change lanes and lanes without switches render
 * byte-identically.
 */
export type DispatchSwitchedFact = {
  readonly switched: true;
  readonly seats: readonly DispatchSwitchedSeat[];
};

/** The dispatch-owned durable lane record kind and its payload schema (DM-1). */
export const DISPATCH_LANE_RECORD_KIND = "dispatch.lane" as const;
export const DISPATCH_LANE_PAYLOAD_SCHEMA = "delivery.dispatch.lane.v1" as const;
export const DISPATCH_LANE_KEY_PREFIX = "dispatch.lanes:" as const;

/** The closed lane states: one active record per acquisition, one further active stop record when a lane stops at gates and continues, and one terminal per final classification (GH-596, TDR-0097). */
export const DISPATCH_LANE_STATES = ["active", "terminal"] as const;

export type DispatchLaneState = (typeof DISPATCH_LANE_STATES)[number];

/**
 * The closed dispatch gate-stop cause and stop-reason vocabularies (GH-596
 * DEC-01, TDR-0097). Separate from the queue park causes and the `parked:`
 * queue projection grammar: these values are never queue parked reasons.
 */
export const DISPATCH_STOP_CAUSES = ["environmental", "non-environmental"] as const;

export type DispatchStopCause = (typeof DISPATCH_STOP_CAUSES)[number];

export const DISPATCH_STOP_PARK_REASONS = ["environmental", "non-environmental"] as const;

export type DispatchStopParkReason = (typeof DISPATCH_STOP_PARK_REASONS)[number];

/** The environmental stop's eligible-at condition (GH-596 DEC-02/DEC-04). */
export type DispatchEligibleAt = {
  readonly hostLoadBelow: number;
  readonly coolDownUntil: string;
};

/** The fixed bound on environmental gate-stop re-admissions (GH-596 DEC-03). */
export const DISPATCH_MAX_ENVIRONMENTAL_READMISSIONS = 2 as const;

/** The advisory owner facts carried on a lane record; never an exclusion mechanism. */
export type DispatchLaneOwner = {
  readonly processId: number;
  readonly startedAt: string;
};

/**
 * One durable dispatch lane record (DM-1, TDR-0049).
 *
 * Append-only; the latest record for a ref is the lane. `lastToken` and
 * `lastOutcome` are present only on a terminal record. No prompt, transcript,
 * diff, credential, or provider payload is carried.
 */
export type DispatchLaneRecord = {
  readonly schema: typeof DISPATCH_LANE_PAYLOAD_SCHEMA;
  readonly ref: string;
  readonly repository: string;
  readonly attemptId: string;
  readonly sessionId: string;
  readonly harnessKind: HarnessKind;
  readonly owner: DispatchLaneOwner;
  readonly iterationOrdinal: number;
  readonly restartsConsumed: number;
  readonly state: DispatchLaneState;
  readonly lastToken?: DispatchToken;
  readonly lastOutcome?: HarnessOutcome;
  /**
   * The lane's worktree path (GH-404 DM-1): present exactly when the lane runs
   * in its provisioned worktree. Absent on pre-change records and on
   * disable-worktrees lanes — absence is the detectable context-less shape
   * (DEC-8); nothing migrates (spec §19).
   */
  readonly worktreePath?: string;
  /**
   * The nominated profile recorded at admission (GH-413 DM-2, DEC-16), written
   * on every `active` record this invocation appends. Absent on pre-change
   * records and never fabricated or inferred; a pre-change record is not
   * window-pausable.
   */
  readonly providerProfile?: string;
  /**
   * The additive bounded provider observation summary recorded at admission
   * (GH-420 API-09). Absent on pre-change records and never inferred.
   */
  readonly providerObservation?: ProviderObservationSummary;
  /**
   * The base branch the lane was provisioned against (GH-412 DM-6), written on
   * every `active` record this invocation appends. Absent on pre-change
   * records and never inferred.
   */
  readonly baseRef?: string;
  /**
   * The binding set the lane resolved at admission (GH-422 DM-4, F-1): the DM-3
   * entries in roster order, bounded at `SEATS_MAX_ENTRIES` with a counted
   * truncation, written on every `active` record and on the terminal record.
   * Additive and optional: absent on a pre-change record, which reads normally
   * and whose surfaces answer the `resolved-at-read` basis instead.
   */
  readonly seats?: DispatchLaneSeats;
  /**
   * The additive bounded seat switches for this lane (GH-421 DEC-02), written
   * on every active record this invocation appends and on the terminal record.
   * Absent on pre-change records and never inferred.
   */
  readonly seatSwitches?: readonly DispatchSeatSwitch[];
  /**
   * The effective version window the lane was admitted under and its origin
   * (GH-480; TDR-0091). Additive and optional: absent on a pre-change record
   * and on a lane whose facts were not resolved; validated when present.
   */
  readonly versionWindow?: readonly string[];
  readonly versionWindowOrigin?: HarnessVersionWindowOrigin;
  /**
   * GH-596 (TDR-0097): the additive typed gate-stop fields. A continuing
   * environmental stop below the bound appends one state active stop record
   * carrying the environmental cause, reason, eligible-at condition and
   * readmissionCount; a terminal record carries the stop fields at final
   * classification and readmissionCount on every later record. A pre-change
   * record omits them and reads as unknown/non-environmental with zero
   * readmissions and no migration.
   */
  readonly stopCause?: DispatchStopCause;
  readonly parkReason?: DispatchStopParkReason;
  readonly eligibleAt?: DispatchEligibleAt;
  readonly readmissionCount?: number;
  readonly recordedAt: string;
};

/** The per-ref lane record key; one key per ref, appended per state change. */
export const dispatchLaneRecordKey = (ref: string): string => `${DISPATCH_LANE_KEY_PREFIX}${ref}`;

/** The fresh-spawn title fact (DM-6, TDR-0054): `ticket-<REF>`, one short token. */
export const DISPATCH_SPAWN_TITLE_PREFIX = "ticket-" as const;
export const DISPATCH_MAX_SPAWN_TITLE_CHARS = 64 as const;
/** Anchored grammar: the prefix plus the work-item reference grammar. */
export const DISPATCH_SPAWN_TITLE_PATTERN = "^ticket-[A-Z][A-Z0-9]*-[0-9]+$" as const;

/**
 * The one injected delay fact (AC-F9-2, NFR-11).
 *
 * Production binds a real timer; the offline battery injects a recorder that
 * advances a virtual clock. The closed reasons are the only call sites: the
 * admission fence wait, the tracker retry ladder, and the terminate grace.
 */
export const DISPATCH_DELAY_REASONS = ["claim-fence", "tracker-ladder", "terminate-grace"] as const;

export type DispatchDelayReason = (typeof DISPATCH_DELAY_REASONS)[number];

export type DispatchDelay = (ms: number, reason: DispatchDelayReason) => Promise<void>;

/**
 * The delivered lane facts a resume admits against (GH-347 API-3, DM-1).
 *
 * Relocated here from the CLI edge because the resolver lives in core and core
 * cannot import CLI; the CLI re-exports this one definition (no second shape).
 * `restartCount` is the persisted restart total, never a charge.
 */
export type DispatchLaneFacts = {
  readonly handle: HarnessSessionHandle;
  readonly completedPhases: readonly string[];
  readonly adapterSupportsResumeInjection: boolean;
  readonly restartCount: number;
  readonly prefillCost?: number | null;
  readonly uniqueProgress?: number | null;
};

/* ------------------------------------------------------------------------- */
/* GH-416 — the lane-push record kind, its closed verdict/cause vocabulary,  */
/* the evidence builders, the lane's push answer, and the shared safe-ref    */
/* predicate. Data, types, and pure predicates only.                         */
/* ------------------------------------------------------------------------- */

/** The lane-push record kind and its self-describing payload schema (DM-1). */
export const DISPATCH_LANE_PUSH_RECORD_KIND = "dispatch.lane-push" as const;
export const DISPATCH_LANE_PUSH_PAYLOAD_SCHEMA = "delivery.dispatch.lane-push.v1" as const;
export const DISPATCH_LANE_PUSH_KEY_PREFIX = "dispatch.lane-pushes:" as const;

/** The closed lane-push verdicts (DM-1): the lane's own act's outcome. */
export const DISPATCH_LANE_PUSH_VERDICTS = ["pushed", "failed"] as const;

export type DispatchLanePushVerdict = (typeof DISPATCH_LANE_PUSH_VERDICTS)[number];

/**
 * The closed refusal-cause vocabulary (DM-4): eight tokens split by source.
 *
 * `unsafe-branch` is the one guard-only token: the safe-ref predicate rejects
 * such a name before any child, so it is always the command's pre-act refusal
 * and no lane-push record can carry it. The other seven are recordable
 * child-act causes; `protected-ref` is the one token with two sources, of
 * which only a protection or hook decline git reports is recorded.
 */
export const DISPATCH_PUSH_CAUSES = [
  "protected-ref",
  "non-fast-forward",
  "auth-rejected",
  "remote-unavailable",
  "spawn-failed",
  "timed-out",
  "unsafe-branch",
  "unclassified",
] as const;

export type DispatchPushCause = (typeof DISPATCH_PUSH_CAUSES)[number];

/** The one guard-only cause (DM-4): refused pre-act, never on a record. */
export const DISPATCH_PUSH_GUARD_ONLY_CAUSES = ["unsafe-branch"] as const;

export type DispatchPushGuardOnlyCause = (typeof DISPATCH_PUSH_GUARD_ONLY_CAUSES)[number];

/** The seven recordable child-act causes a lane-push record can carry (DM-4). */
export const DISPATCH_PUSH_RECORDABLE_CAUSES = [
  "non-fast-forward",
  "auth-rejected",
  "remote-unavailable",
  "spawn-failed",
  "timed-out",
  "protected-ref",
  "unclassified",
] as const;

export type DispatchPushRecordableCause = (typeof DISPATCH_PUSH_RECORDABLE_CAUSES)[number];

/** The whole lane-push payload bound (DM-1, NFR-5): 512 UTF-8 bytes. */
export const DISPATCH_LANE_PUSH_MAX_PAYLOAD_BYTES = 512 as const;

/**
 * The `lane-push:<verdict>` evidence-reference family (DM-2): identifiers only,
 * reserved ahead of the evidence slice, distinct from `push:<verdict>`.
 */
export const dispatchLanePushEvidenceRef = (verdict: DispatchLanePushVerdict): string =>
  `lane-push:${verdict}`;

/** The `lane-push-cause:<cause>` evidence reference (DM-2): identifiers only. */
export const dispatchLanePushCauseEvidenceRef = (cause: DispatchPushRecordableCause): string =>
  `lane-push-cause:${cause}`;

/** The per-ref lane-push record key: one key per work-item reference (DM-1). */
export const dispatchLanePushRecordKey = (ref: string): string =>
  `${DISPATCH_LANE_PUSH_KEY_PREFIX}${ref}`;

/**
 * The durable lane-push record payload (DM-1, Appendix B), in declaration order.
 *
 * Identifiers and full-hex SHAs only. `head` is the invocation checkout's
 * `HEAD` read at act time, never a transport-reported value. `cause` is present
 * exactly when the verdict is `failed`; `attemptId`/`sessionId` are present
 * exactly when a lane record was readable at push time.
 */
export type DispatchLanePushRecord = {
  readonly schema: typeof DISPATCH_LANE_PUSH_PAYLOAD_SCHEMA;
  readonly ref: string;
  readonly repository: string;
  readonly branch: string;
  readonly head: string;
  readonly verdict: DispatchLanePushVerdict;
  readonly cause?: DispatchPushRecordableCause;
  readonly attemptId?: string;
  readonly sessionId?: string;
  readonly recordedAt: string;
};

/**
 * The bounded push-seam outcome the lane-push command consumes (DM-5). The
 * shape is the delivered seam's outcome union; the owned command maps it to the
 * lane-push verdict and one closed cause.
 */
export type DispatchLanePushActOutcome =
  | { readonly outcome: "accepted" }
  | { readonly outcome: "rejected"; readonly detail: string }
  | { readonly outcome: "failed"; readonly detail: string }
  | { readonly outcome: "timed-out" };

/** The lane's own push fact on the `push` answer (DM-5, §8.1). */
export type PushLanePushFact = {
  readonly verdict: DispatchLanePushVerdict;
  readonly branch: string;
  readonly head: string;
  readonly cause?: DispatchPushRecordableCause;
  readonly recorded: boolean;
  readonly recordedAt?: string;
};

/* ------------------------------------------------------------------------- */
/* GH-659 — the additive push PR-outcome and recorded-timestamp timing       */
/* contracts. Data, types and one pure projection only; existing fields and  */
/* record schemas stay unchanged.                                            */
/* ------------------------------------------------------------------------- */

/** The confirmed-absence create-or-link action a push returns (GH-659 DEC-01). */
export type PushPrCreateOrLinkAction = {
  readonly kind: "create-or-link";
  readonly repository: string;
  readonly target: string;
  readonly deliveryBranch: string;
  readonly head: string;
};

/** The bounded identity of one existing delivery request (GH-659 DEC-01). */
export type PushPrRequestIdentity = {
  readonly entityId: string;
  readonly sourceRef: string;
  readonly targetRef: string;
  readonly sourceHeadSha?: string;
};

/** The single bounded observation status for a matching head (GH-659 DEC-01). */
export type PushPrObservationStatus = "pending" | "red" | "green" | "unknown";

/** The closed unknown-listing reasons (GH-659 DEC-01). */
export type PushPrUnknownReason = "read-failed" | "partial" | "ambiguous" | "unresolved-context";

/**
 * The closed typed push PR outcome (GH-659 DEC-01, DEC-02): confirmed absence
 * carries the create-or-link action, a branch-matching stale head carries its
 * identity and stale status, a failed/partial/ambiguous/unresolved listing
 * carries an unknown reason (never a create action), and a matching head
 * carries one bounded pending/red/green/unknown observation.
 */
export type PushPrOutcome =
  | PushPrCreateOrLinkAction
  | {
      readonly kind: "stale";
      readonly request: PushPrRequestIdentity;
      readonly head: string;
      readonly status: "stale";
    }
  | {
      readonly kind: "unknown";
      readonly reason: PushPrUnknownReason;
      readonly request?: PushPrRequestIdentity;
    }
  | {
      readonly kind: "observed";
      readonly request: PushPrRequestIdentity;
      readonly head: string;
      readonly status: PushPrObservationStatus;
      readonly failingCheckNames?: readonly string[];
    };

/**
 * The four recorded timestamps timing is derived from (GH-659 DEC-04). An
 * absent key is a missing event; a present key whose value is null/undefined
 * is a missing timestamp.
 */
export type PushTimingRecordedEvents = {
  readonly publicationRecordedAt?: string | null | undefined;
  readonly prCreationRecordedAt?: string | null | undefined;
  readonly ciTerminalRecordedAt?: string | null | undefined;
  readonly mergeRecordedAt?: string | null | undefined;
};

/**
 * One separately measured timing duration or an absent reason (GH-659 DEC-04).
 * An absent arm carries no `durationMs` and never turns into zero.
 */
export type PushTimingDuration =
  | {
      readonly status: "measured";
      readonly fromRecordedAt: string;
      readonly toRecordedAt: string;
      readonly durationMs: number;
    }
  | {
      readonly status: "absent";
      readonly reason: "missing-event" | "missing-timestamp" | "invalid-timestamp" | "out-of-order";
    };

/** The separate recorded-timestamp timing projection carried by push and merge (DEC-04). */
export type PushTiming = {
  readonly recorded: PushTimingRecordedEvents;
  readonly publicationToPrCreation: PushTimingDuration;
  readonly ciExecution: PushTimingDuration;
  readonly terminalCiToMerge: PushTimingDuration;
};

type PushTimingEndpoint =
  | { readonly ok: true; readonly recordedAt: string; readonly instantMs: number }
  | {
      readonly ok: false;
      readonly reason: "missing-event" | "missing-timestamp" | "invalid-timestamp";
    };

const pushTimingEndpoint = (
  events: PushTimingRecordedEvents,
  key: keyof PushTimingRecordedEvents,
): PushTimingEndpoint => {
  if (!(key in events)) return { ok: false, reason: "missing-event" };
  const raw = events[key];
  if (raw === null || raw === undefined) return { ok: false, reason: "missing-timestamp" };
  if (typeof raw !== "string" || raw.trim().length === 0) {
    return { ok: false, reason: "invalid-timestamp" };
  }
  const instantMs = Date.parse(raw);
  if (!Number.isFinite(instantMs)) return { ok: false, reason: "invalid-timestamp" };
  return { ok: true, recordedAt: raw, instantMs };
};

const pushTimingDuration = (
  events: PushTimingRecordedEvents,
  fromKey: keyof PushTimingRecordedEvents,
  toKey: keyof PushTimingRecordedEvents,
): PushTimingDuration => {
  const from = pushTimingEndpoint(events, fromKey);
  if (!from.ok) return { status: "absent", reason: from.reason };
  const to = pushTimingEndpoint(events, toKey);
  if (!to.ok) return { status: "absent", reason: to.reason };
  if (to.instantMs < from.instantMs) return { status: "absent", reason: "out-of-order" };
  return {
    status: "measured",
    fromRecordedAt: from.recordedAt,
    toRecordedAt: to.recordedAt,
    durationMs: to.instantMs - from.instantMs,
  };
};

/**
 * Derive the three separate recorded-timestamp durations (GH-659 DEC-04):
 * publication-to-PR-creation, CI-execution and terminal-CI-to-merge. Each arm
 * is measured or absent independently; an absent endpoint yields an absent
 * reason with no `durationMs` and never zero.
 */
export const derivePushTiming = (events: PushTimingRecordedEvents): PushTiming => ({
  recorded: events,
  publicationToPrCreation: pushTimingDuration(
    events,
    "publicationRecordedAt",
    "prCreationRecordedAt",
  ),
  ciExecution: pushTimingDuration(events, "prCreationRecordedAt", "ciTerminalRecordedAt"),
  terminalCiToMerge: pushTimingDuration(events, "ciTerminalRecordedAt", "mergeRecordedAt"),
});

/** One additive same-repository conflict verdict on the push answer (GH-439 AC-07). */
export type PushConflictEntry = {
  readonly ref: string;
  readonly refs: readonly string[];
  readonly verdict: ContractConflictVerdict;
  readonly conflictClass: ContractConflictClass;
  readonly lockClass: ContractConflictLockClass;
  readonly overlappingPaths: readonly string[];
  readonly reason: ContractConflictReason;
  readonly order: readonly string[];
};

/** The `push <ref>` command's success data (DM-5, §8.1): declared keys plus additive GH-659 and GH-439 fields. */
export type PushCommandData = {
  readonly ref: string;
  readonly repository: string;
  readonly lanePush: PushLanePushFact;
  readonly prOutcome?: PushPrOutcome;
  readonly timing?: PushTiming;
  /** Additive same-repository conflict verdicts recomputed before PR (GH-439); absent adds nothing. */
  readonly conflicts?: readonly PushConflictEntry[];
};

/* ------------------------------------------------------------------------- */
/* GH-412 — the lane-sync record kind, its two vocabularies, the `sync`       */
/* answer contract, and the fetch act's outcome contract. Data and pure       */
/* predicates only.                                                          */
/* ------------------------------------------------------------------------- */

/**
 * The four `lane.*` keys this change declares (GH-412 DM-2, DM-3, DM-10),
 * co-located with the delivered five. Each is read once at composition, like
 * the delivered `lane.*` keys.
 */
export const DISPATCH_LANE_MAX_CONCURRENT_KEY = "lane.max-concurrent-lanes" as const;
export const DISPATCH_LANE_MIN_PAID_BALANCE_KEY = "lane.min-paid-balance-per-lane" as const;
export const DISPATCH_LANE_PAID_BALANCE_KEY = "lane.paid-balance" as const;
export const DISPATCH_LANE_CI_WAIT_KEY = "lane.ci-wait" as const;

/** The lane-sync record kind and its self-describing payload schema (DM-4). */
export const DISPATCH_LANE_SYNC_RECORD_KIND = "dispatch.lane-sync" as const;
export const DISPATCH_LANE_SYNC_PAYLOAD_SCHEMA = "delivery.dispatch.lane-sync.v1" as const;
export const DISPATCH_LANE_SYNC_KEY_PREFIX = "dispatch.lane-syncs:" as const;

/**
 * The closed RECORD outcome set (DM-4): the values a `dispatch.lane-sync`
 * record may carry. `sync-budget-exhausted` is answer-only and never recorded.
 */
export const DISPATCH_LANE_SYNC_RECORD_OUTCOMES = [
  "up-to-date",
  "synced",
  "conflicted",
  "failed",
] as const;

export type DispatchLaneSyncRecordOutcome = (typeof DISPATCH_LANE_SYNC_RECORD_OUTCOMES)[number];

/**
 * The closed ANSWER outcome set (DM-5): the four record outcomes plus the
 * answer-only spent-lane refusal, which merges nothing and appends no record.
 */
export const DISPATCH_LANE_SYNC_ANSWER_OUTCOMES = [
  "up-to-date",
  "synced",
  "conflicted",
  "failed",
  "sync-budget-exhausted",
] as const;

export type DispatchLaneSyncAnswerOutcome = (typeof DISPATCH_LANE_SYNC_ANSWER_OUTCOMES)[number];

/**
 * The closed sync cause set (DM-4): the five causes a `failed` record or
 * answer carries, taken from the delivered push vocabulary and never extended.
 */
export const DISPATCH_LANE_SYNC_CAUSES = [
  "remote-unavailable",
  "auth-rejected",
  "spawn-failed",
  "timed-out",
  "unclassified",
] as const;

export type DispatchLaneSyncCause = (typeof DISPATCH_LANE_SYNC_CAUSES)[number];

/** The whole lane-sync payload bound (DM-4, NFR-8): 1024 UTF-8 bytes. */
export const DISPATCH_LANE_SYNC_MAX_PAYLOAD_BYTES = 1024 as const;

/**
 * The additive optional open-sync trigger (GH-541 DEC-07): an engine re-sync
 * record carries this member and omits `iteration`, so lane-owned consumption
 * reads only records carrying `iteration`.
 */
export const DISPATCH_LANE_SYNC_OPEN_SYNC_TRIGGER = "open-sync" as const;
export type DispatchLaneSyncTrigger = typeof DISPATCH_LANE_SYNC_OPEN_SYNC_TRIGGER;

/** The `sync:<outcome>` evidence reference (DM-5): record outcomes only. */
export const dispatchLaneSyncEvidenceRef = (outcome: DispatchLaneSyncRecordOutcome): string =>
  `sync:${outcome}`;

/** The `sync-cause:<cause>` evidence reference (DM-5): a closed cause only. */
export const dispatchLaneSyncCauseEvidenceRef = (cause: DispatchLaneSyncCause): string =>
  `sync-cause:${cause}`;

/** The per-ref lane-sync record key: one key per work item (DM-4). */
export const dispatchLaneSyncRecordKey = (ref: string): string =>
  `${DISPATCH_LANE_SYNC_KEY_PREFIX}${ref}`;

/**
 * The durable lane-sync record payload (DM-4, Appendix D), in declaration
 * order. Identifiers, refs, and full-hex SHAs only; no stderr, remote URL,
 * diff, prompt, or credential can pass the validator.
 *
 * Presence rules: `baseRef` exactly when a base branch resolved; `baseHead`
 * exactly when a base head was fetched, so never on a `failed` record;
 * `headBefore` exactly when the lane HEAD could be read before the act (absent
 * is a valid record form, never an empty string or a fabricated SHA);
 * `headAfter` exactly when `synced`; `paths` and `pathsTotal` exactly when
 * `conflicted`; `resolved` and `resolvedTotal` exactly when `synced` and a
 * conflict was resolved by rule — `lines` ordered `last_updated` then
 * `related_changes`, paths sorted and unique, `resolvedTotal` the full count
 * before fit truncation, and the zero-fit form `resolved: []` with
 * `resolvedTotal >= 1`; `cause` exactly when `failed`; `iteration` exactly when the invocation that
 * wrote the record completed a merge; `attemptId`/`sessionId` exactly when a
 * lane record was readable.
 */
export type DispatchLaneSyncRecord = {
  readonly schema: typeof DISPATCH_LANE_SYNC_PAYLOAD_SCHEMA;
  readonly ref: string;
  readonly repository: string;
  readonly branch: string;
  readonly baseRef?: string;
  readonly baseHead?: string;
  readonly headBefore?: string;
  readonly outcome: DispatchLaneSyncRecordOutcome;
  readonly recordedAt: string;
  readonly headAfter?: string;
  readonly paths?: readonly string[];
  /** The total conflicted path count, present exactly when `conflicted` (R66). */
  readonly pathsTotal?: number;
  readonly resolved?: readonly {
    readonly path: string;
    readonly lines: readonly ("last_updated" | "related_changes")[];
  }[];
  readonly resolvedTotal?: number;
  readonly cause?: DispatchLaneSyncCause;
  readonly iteration?: number;
  /** Present on an engine open-sync act; never together with `iteration`. */
  readonly trigger?: DispatchLaneSyncTrigger;
  readonly attemptId?: string;
  readonly sessionId?: string;
};

/**
 * The bounded fetch-act outcome the `sync` use case consumes through its
 * injected fetch port (finding I-21), in the pattern of
 * `DispatchLanePushActOutcome`. The adapter seam satisfies this shape; the
 * five causes are the record/answer cause set declared once above.
 */
export type DispatchLaneFetchActOutcome =
  | { readonly outcome: "fetched"; readonly head: string }
  | { readonly outcome: "refused"; readonly cause: DispatchLaneSyncCause };

/**
 * The `sync` answer's bounded `laneSync` object (spec §8.1, DM-12).
 *
 * `behind` is present exactly when computable for every form; `consumed` is
 * present on every form and true exactly when any record in the lane's
 * `dispatch.lane-sync` family carries `iteration`. `iteration` is present
 * exactly when THIS invocation completed a merge.
 */
export type SyncLaneSyncFact = {
  readonly outcome: DispatchLaneSyncAnswerOutcome;
  readonly behind?: boolean;
  readonly branch: string;
  readonly baseRef?: string;
  readonly baseHead?: string;
  readonly headBefore?: string;
  readonly headAfter?: string;
  readonly paths?: readonly string[];
  /** The total conflicted path count, when the record carries a fitted prefix. */
  readonly pathsTotal?: number;
  /** Present exactly when `synced` and a conflict was resolved by rule. */
  readonly resolved?: readonly {
    readonly path: string;
    readonly lines: readonly ("last_updated" | "related_changes")[];
  }[];
  /** The full resolved-document count before fit truncation, with `resolved`. */
  readonly resolvedTotal?: number;
  readonly cause?: DispatchLaneSyncCause;
  readonly iteration?: number;
  readonly consumed: boolean;
  readonly recorded: boolean;
  readonly recordedAt?: string;
};

/** The `sync <ref> [--check]` command's answer data (spec §8.1). */
export type SyncCommandData = {
  readonly ref: string;
  readonly repository: string;

  readonly laneSync: SyncLaneSyncFact;
};

/* ------------------------------------------------------------------------- */
/* GH-495 — the append-only lane-worktree record: the durable pre-session    */
/* provisioning fact. Data, types, and pure key builders only.                */
/* ------------------------------------------------------------------------- */

/**
 * The lane-worktree record kind and its self-describing payload schema (API-01).
 * Append-only (`immutable: false`, one record per successful `mode: "worktree"`
 * provisioning), newest read per ref, so a second provisioning append can never
 * hit `state.write.failed`. The family never replaces `dispatch.lane`.
 */
export const DISPATCH_LANE_WORKTREE_RECORD_KIND = "dispatch.lane-worktree" as const;
export const DISPATCH_LANE_WORKTREE_PAYLOAD_SCHEMA = "delivery.dispatch.lane-worktree.v1" as const;
export const DISPATCH_LANE_WORKTREE_KEY_PREFIX = "dispatch.lane-worktrees:" as const;

/**
 * The per-ref lane-worktree record key: one key per work-item reference, so the
 * append-only family folds to the newest record for that ref.
 */
export const dispatchLaneWorktreeRecordKey = (ref: string): string =>
  `${DISPATCH_LANE_WORKTREE_KEY_PREFIX}${ref}`;

/**
 * The durable lane-worktree payload (API-01): the ref, repository, the attempt
 * the engine minted before provisioning, the advisory owner facts, the harness
 * kind, the worktree path, the base ref (when resolved), the optional nominated
 * provider profile, and the recorded instant. Identifiers and absolute paths
 * only; no prompt, transcript, diff, credential, or provider payload can pass
 * the guard.
 */
export type DispatchLaneWorktreeRecord = {
  readonly schema: typeof DISPATCH_LANE_WORKTREE_PAYLOAD_SCHEMA;
  readonly ref: string;
  readonly repository: string;
  readonly attemptId: string;
  readonly owner: DispatchLaneOwner;
  readonly harnessKind: HarnessKind;
  readonly worktreePath: string;
  readonly baseRef?: string;
  readonly providerProfile?: string;
  readonly recordedAt: string;
};

/* ------------------------------------------------------------------------- */
/* GH-666 — ownership-guarded cleanup and recorded-head recovery result       */
/* types. Additive only: no record kind, error identity or migration.         */
/* ------------------------------------------------------------------------- */

/** The two cleanup outcomes: remove only a fresh unowned pre-session tree, else retain. */
export const DISPATCH_CLEANUP_DECISION_OUTCOMES = ["remove", "retain"] as const;

export type DispatchCleanupDecisionOutcome = (typeof DISPATCH_CLEANUP_DECISION_OUTCOMES)[number];

/** The closed cleanup decision reasons (removal and retention). */
export const DISPATCH_CLEANUP_DECISION_REASONS = [
  "fresh-unowned-pre-session",
  "acquired",
  "active-record",
  "active-record-failed",
  "other-lane-record",
  "other-attempt-record",
  "uncertain",
  "reused",
  "dirty-refused",
  "removal-refused",
] as const;

export type DispatchCleanupDecisionReason = (typeof DISPATCH_CLEANUP_DECISION_REASONS)[number];

/** One failed-dispatch cleanup decision: path, outcome and closed reason only. */
export type DispatchCleanupDecision = {
  readonly outcome: DispatchCleanupDecisionOutcome;
  readonly path: string;
  readonly reason: DispatchCleanupDecisionReason;
};

/** The closed non-destructive recovery refusal reasons. */
export const DISPATCH_WORKTREE_RECOVERY_REFUSAL_REASONS = [
  "run-live",
  "run-unobservable",
  "recorded-commit-unavailable",
  "recorded-commit-ambiguous",
  "path-other-lane",
] as const;

export type DispatchWorktreeRecoveryRefusalReason =
  (typeof DISPATCH_WORKTREE_RECOVERY_REFUSAL_REASONS)[number];

/** One worktree recovery outcome: restored path and mode, or typed refusal. */
export type DispatchWorktreeRecoveryOutcome =
  | { readonly ok: true; readonly mode: "worktree"; readonly path: string }
  | {
      readonly ok: false;
      readonly path: string;
      readonly code: string;
      readonly reason: DispatchWorktreeRecoveryRefusalReason;
    };

/** The closed active-lane-record persistence outcomes on a failed run. */
export const DISPATCH_FAILURE_ACTIVE_RECORD_STATES = [
  "persisted",
  "failed",
  "not-attempted",
] as const;

export type DispatchFailureActiveRecordState =
  (typeof DISPATCH_FAILURE_ACTIVE_RECORD_STATES)[number];

/** The additive failure ownership facts carried beside path and created. */
export type DispatchFailureOwnershipFact = {
  readonly acquired: boolean;
  readonly activeRecord: DispatchFailureActiveRecordState;
  readonly attemptId: string;
};

/** The failed run's provisioning fact: path and created plus ownership facts. */
export type DispatchFailureProvisioningFact = {
  readonly path: string;
  readonly created: boolean;
} & DispatchFailureOwnershipFact;

/** The typed provisioning refusal carried on the failure error. */
export type DispatchProvisioningRefusal = {
  readonly path: string;
  readonly code: string;
  readonly reason: DispatchWorktreeRecoveryRefusalReason;
};

const SAFE_REF_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._/-]*$/;
const SAFE_REF_FORBIDDEN = /(\.\.|~|\^|:|\?|\*|\[|\\|\s)/;

/**
 * The one safe-ref predicate (DM-4, F-1): the alphabet plus the
 * forbidden-character rule. It lives here, in the contracts module that
 * already carries functions, and is imported by the push seam and the `push`
 * command through the `@delivery-os/core/contracts` barrel. It accepts a
 * protected name (`main`, `main-tools`, `HEAD`) — those are alphabet-legal —
 * which is why the protected-name membership check is a separate second guard.
 */
export const isSafeRef = (value: string): boolean =>
  SAFE_REF_PATTERN.test(value) && !SAFE_REF_FORBIDDEN.test(value) && !value.startsWith("-");

/* ------------------------------------------------------------------------- */
/* GH-422 — the seat binding set (F-1, DM-2, DM-3, DM-10; DEC-1, DEC-14).    */
/* ------------------------------------------------------------------------- */

/**
 * The binding string bound (EVT-1, DM-7): 200 bytes per agent, seat, model and
 * variable string. One declared bound serves the binding set, its consumers and
 * the record's per-group entries, so no site transcribes a number of its own.
 */
export const SEAT_BINDING_STRING_MAX_BYTES = 200;

/**
 * The binding set's entry bound (EVT-1's record bound, DM-7): at most 64
 * entries, with a counted truncation where a consumer must bound them.
 */
export const SEAT_BINDING_MAX_ENTRIES = 64;

/**
 * One roster agent's binding (DM-3): the agent identity, the seat the binding
 * seat resolution named (or `null` when the agent is unbound), that seat's
 * resolved model (or `null`), and the agent-keyed variable name (DM-2).
 */
export type SeatBindingEntry = {
  readonly agent: string;
  readonly seat: string | null;
  readonly model: string | null;
  readonly variable: string;
};

/**
 * The binding set (F-1): one pure resolution over the nominated profile and the
 * three-source roster, ordered by the ascending byte order of the agent
 * identity (DM-10), and the single input of the lane record, the environment
 * record, the declared entries and the verification.
 */
export type SeatBindingSet = {
  readonly profile: string;
  readonly entries: readonly SeatBindingEntry[];
};

/**
 * The bound on one seat list a read surface or the lane record carries (GH-422
 * F-6, DM-4, DM-8, DM-9): the roster's 25 plus headroom for the seat additions
 * the follow-on changes make, with a counted truncation beyond it.
 */
export const SEATS_MAX_ENTRIES = 32 as const;

/** The counted seat-list truncation: the entries kept and the seats omitted. */
export type DispatchSeatsTruncation = {
  readonly kept: number;
  readonly omitted: number;
};

/**
 * One bounded seat list (GH-422 DM-4, DM-8, DM-9): the DM-3 entries in roster
 * order plus, only past the bound, the counted truncation. The lane record
 * carries it as its one additive `seats` member and the read surfaces project
 * the same shape, so no site invents a second list.
 */
export type DispatchLaneSeats = {
  readonly entries: readonly SeatBindingEntry[];
  readonly truncation?: DispatchSeatsTruncation;
};

/**
 * Which source a read surface's verification compared against (GH-422 DM-8,
 * DEC-8): the lane record's own binding set, or the set resolved from the
 * current configuration at read time for a pre-change lane. The basis is
 * disclosed because the two are not equally authoritative; a resolved-at-read
 * set is never written back and never presented as the lane's record.
 */
export const SEAT_BINDING_BASES = ["recorded", "resolved-at-read"] as const;
export type SeatBindingBasis = (typeof SEAT_BINDING_BASES)[number];

/**
 * The one bounded seat list for a binding set (GH-422 DM-4, DM-8): the DM-3
 * entries in roster order, bounded at `SEATS_MAX_ENTRIES`, with the counted
 * truncation past the bound. Pure and total.
 */
export const boundedLaneSeats = (entries: readonly SeatBindingEntry[]): DispatchLaneSeats => {
  const kept = entries.slice(0, SEATS_MAX_ENTRIES);
  return {
    entries: kept,
    ...(entries.length > SEATS_MAX_ENTRIES
      ? { truncation: { kept: SEATS_MAX_ENTRIES, omitted: entries.length - SEATS_MAX_ENTRIES } }
      : {}),
  };
};

/* GH-422 F-5, EVT-1, DM-7 — the `dispatch.seat-binding` record kind. */

/** The state-layer record kind (EVT-1; not an event-taxonomy topic or kind). */
export const DISPATCH_SEAT_BINDING_RECORD_KIND = "dispatch.seat-binding" as const;
/** The record's payload schema (EVT-1). */
export const DISPATCH_SEAT_BINDING_PAYLOAD_SCHEMA = "delivery.dispatch.seat-binding.v1" as const;
/** The record's store-scoped key prefix (EVT-1). */
export const DISPATCH_SEAT_BINDING_KEY_PREFIX = "dispatch.seat-binding:" as const;

/** The four closed verdicts (DM-7). */
export const SEAT_BINDING_VERDICTS = ["matched", "diverged", "unobserved", "unbound"] as const;
export type SeatBindingVerdict = (typeof SEAT_BINDING_VERDICTS)[number];

/** The closed `unobserved` reason (DM-7). */
export const SEAT_BINDING_UNOBSERVED_REASON = "no-model-identity" as const;

/** The record's entry bound (EVT-1): 64 entries with a counted truncation. */
export const SEAT_BINDING_MAX_RECORD_ENTRIES = 64;
/** The record's payload byte bound (EVT-1): 16 KiB. */
export const SEAT_BINDING_MAX_PAYLOAD_BYTES = 16 * 1024;
/** The per-session group cap the projection mirrors (EVT-1, DM-7). */
export const SEAT_BINDING_SESSION_GROUP_CAP = 16;
/**
 * The identity-only walk's own session bound (DEC-16's fourth boundary). It is
 * deliberately larger than the delivered capture's spend-read cap
 * (`HARNESS_MAX_SESSIONS`, 64): the pivot classifies a lane's whole session
 * tree, not one spend window, so the capture's motivation does not apply. A
 * walk that reaches the bound stops and discloses the counted cut; the
 * delivered capture's own bound is untouched.
 */
export const SEAT_BINDING_WALK_SESSION_BOUND = 1024;

/** One recorded group as an entry (the group grain). */
export type DispatchSeatBindingEntry = {
  readonly sessionId: string;
  readonly agent: string;
  readonly seat: string | null;
  readonly bindingModel: string | null;
  readonly recordedModel: string | null;
  readonly verdict: SeatBindingVerdict;
  readonly reason?: typeof SEAT_BINDING_UNOBSERVED_REASON;
};

/** The record's closed per-verdict counts. */
export type DispatchSeatBindingCounts = Readonly<Record<SeatBindingVerdict, number>>;

/** The counted entry-bound truncation. */
export type DispatchSeatBindingTruncation = {
  readonly omitted: number;
  readonly cap: number;
};

/** The additive per-session cap disclosure (three integers, no array member). */
export type DispatchSeatBindingSessionCap = {
  readonly cap: number;
  readonly kept: number;
  readonly omitted: number;
};

/**
 * The additive walk-bound disclosure (DEC-16's fourth boundary): the bound the
 * identity-only walk stopped at, the sessions it classified, and the sessions
 * it left unclassified. Three integers and no array member, so the payload
 * cannot grow with the lane's tree; absent when the walk reached every node.
 */
export type DispatchSeatBindingWalkTruncation = {
  readonly bound: number;
  readonly read: number;
  readonly omitted: number;
};

/** The closed EVT-1 payload. */
export type DispatchSeatBindingPayload = {
  readonly ref: string;
  readonly repository: string;
  readonly attemptId: string;
  readonly providerProfile: string;
  readonly verifiedAt: string;
  readonly basis: "recorded";
  readonly entryCount: number;
  readonly entries: readonly DispatchSeatBindingEntry[];
  readonly counts: DispatchSeatBindingCounts;
  readonly truncation?: DispatchSeatBindingTruncation;
  readonly sessionCap?: DispatchSeatBindingSessionCap;
  readonly walkTruncation?: DispatchSeatBindingWalkTruncation;
};

/** One observed group the identity-only projection yields. */
export type SeatBindingProjectionGroup = {
  readonly sessionId: string;
  readonly agent: string | null;
  readonly model: string | null;
};

/** One session's projected groups and its per-session cap disclosure, if capped. */
export type SeatBindingProjectionSession = {
  readonly sessionId: string;
  readonly groups: readonly SeatBindingProjectionGroup[];
  readonly sessionCap?: DispatchSeatBindingSessionCap;
};

/**
 * One identity-only read's result (DEC-16): the sessions the walk classified,
 * and — only when the walk reached its declared bound with nodes unread — the
 * counted cut. The cut is a fact of the READ, never of a session, so it lives
 * beside the list rather than inside an entry.
 */
export type SeatBindingProjectionRead = {
  readonly sessions: readonly SeatBindingProjectionSession[];
  readonly walkTruncation?: DispatchSeatBindingWalkTruncation;
};

/**
 * The identity-only projection's read port (DEC-16, A-7): one bounded
 * read-only read per pass over the lane's sessions, returning the delivered
 * transformation's groups and nothing else. The adapter implements it; the
 * engine consumes only this type.
 */
export type SeatBindingProjectionReadPort = (input: {
  readonly sessionIds: readonly string[];
}) => SeatBindingProjectionRead;

/* --------------------------- the prep wave (GH-497) --------------------------- */

/** The `dispatch wave` payload identity: one bounded contract-only prep wave. */
export const DISPATCH_WAVE_SCHEMA_VERSION = "delivery.dispatch-wave.v1" as const;

/** The reference bound of one prep wave: the queue family's positional bound. */
export const DISPATCH_WAVE_MAX_REFS = 16 as const;

/** Why a requested ref did not start in this invocation. */
export const DISPATCH_WAVE_HOLD_REASONS = ["lane-cap"] as const;

/** One prep-wave hold reason. */
export type DispatchWaveHoldReason = (typeof DISPATCH_WAVE_HOLD_REASONS)[number];

/** The two started-lane outcomes, named so no dispatch module re-declares a token literal. */
export const DISPATCH_WAVE_OUTCOME_COMPLETED = "completed" as const;
export const DISPATCH_WAVE_OUTCOME_FAILED = "failed" as const;

/** One started prep lane's outcome; `completed` is the run's own success. */
export type DispatchWaveLaneOutcome =
  | typeof DISPATCH_WAVE_OUTCOME_COMPLETED
  | typeof DISPATCH_WAVE_OUTCOME_FAILED;

/** One started prep lane's outcome. */
export type DispatchWaveLane = {
  readonly ref: string;
  readonly outcome: DispatchWaveLaneOutcome;
  readonly kind?: string;
  readonly code?: string;
};

/** The `dispatch wave <ref...>` payload: what started and what is held, under the cap. */
export type DispatchWaveData = {
  readonly schemaVersion: typeof DISPATCH_WAVE_SCHEMA_VERSION;
  readonly result: "wave";
  readonly mode: "prep";
  /** The configured `lane.max-concurrent-lanes` this invocation respected. */
  readonly cap: number;
  readonly requested: number;
  readonly started: readonly DispatchWaveLane[];
  readonly held: readonly string[];
  readonly holdReason?: DispatchWaveHoldReason;
};
