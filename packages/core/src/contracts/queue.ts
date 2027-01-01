/**
 * The scheduling-engine vocabulary (GH-237 F-1..F-12, DM-1..DM-14, EVT-1..EVT-6,
 * Appendix C/D/E/F).
 *
 * Runtime-neutral by construction: types and `as const` data only. The closed
 * lease, weight, rank, park, incident, lane, and precedence vocabularies are
 * declared once here together with the additive record kinds, one derived
 * document, the `queue` error identities, and the envelope data shapes.
 * The delivered `delivery.queue-ready.v1` condition ids, tri-state, and reason
 * vocabulary are imported from `./queue-ready.js` rather than redefined.
 *
 * No clock, randomness, environment, filesystem, network, or call expression
 * exists in this module.
 */

import type {
  ContractConflictClass,
  ContractConflictLockClass,
  ContractConflictReason,
  ContractConflictVerdict,
} from "./contract-conflicts.js";
import type { CapsuleDisclosure } from "./capsule.js";
import type { CredentialFailureReason } from "./credentials.js";
import type { EffectEvidence } from "./effects.js";
import type {
  DispatchLaneSeats,
  DispatchSeatBindingCounts,
  DispatchSeatBindingEntry,
  DispatchSeatBindingSessionCap,
  DispatchSeatBindingTruncation,
  DispatchSeatBindingWalkTruncation,
  DispatchSwitchedFact,
} from "./dispatch.js";
import type { CiFailureClass } from "./merge.js";
import type { OwnerHoldSource } from "./owner-hold.js";
import type { DeliveryStateAlias } from "./ports.js";
import type { CallerPrincipal } from "./principal.js";
import type { QueueReadyCondition, QueueReadyConditionId } from "./queue-ready.js";
import type { StateJsonValue } from "./state.js";

/* ------------------------------- leases ---------------------------------- */

/** The closed lease-scope set: both values are implemented as of GH-412. */
export const QUEUE_LEASE_SCOPES = ["repo-exclusive", "worktree"] as const;
export type QueueLeaseScope = (typeof QUEUE_LEASE_SCOPES)[number];

/**
 * The implemented scopes (GH-412 DEC-1, DM-1): the dispatch family's lane
 * claim acquires `worktree` under a per-lane key, while the operator
 * `queue claim` and the daemon keep `repo-exclusive` and their delivered
 * one-lane-per-repository behaviour.
 */
export const QUEUE_IMPLEMENTED_LEASE_SCOPES = ["repo-exclusive", "worktree"] as const;
export type QueueImplementedLeaseScope = (typeof QUEUE_IMPLEMENTED_LEASE_SCOPES)[number];

/** The closed lease lifecycle operations (EVT-3). */
export const QUEUE_LEASE_OPERATIONS = ["acquired", "renewed", "released", "taken-over"] as const;
export type QueueLeaseOperation = (typeof QUEUE_LEASE_OPERATIONS)[number];

/**
 * The closed lease-capacity basis set (GH-417 DEC-06): a process lease is
 * released only by confirmed finish, kernel-checked identity absence or service
 * manager report; an external-operation lease only by the effect owner's
 * terminal provider evidence. Absence on older records means "process".
 */
const LEASE_CAPACITY_BASIS_VALUES = ["process", "external-operation"] as const;
export type QueueLeaseCapacityBasis = (typeof LEASE_CAPACITY_BASIS_VALUES)[number];

/** The closed release-evidence kind set (GH-417 DEC-06). */
const LEASE_RELEASE_EVIDENCE_KIND_VALUES = [
  "confirmed-finish",
  "kernel-identity-absent",
  "service-manager-report",
  "provider-evidence",
] as const;
export type QueueLeaseReleaseEvidenceKind = (typeof LEASE_RELEASE_EVIDENCE_KIND_VALUES)[number];

/** One bounded release-evidence record attached to a released lease. */
export type QueueLeaseReleaseEvidence = {
  readonly kind: QueueLeaseReleaseEvidenceKind;
  readonly recordedAt: string;
  readonly detail?: string;
  readonly effectId?: string;
  readonly evidence?: readonly EffectEvidence[];
};

/** The shipped lease TTL: heartbeat age at or beyond it quarantines capacity (Appendix E). */
export const QUEUE_DEFAULT_LEASE_TTL_MS = 90_000 as const;

/** Minimum derived renewal cadence (one third of the TTL, at least one second). */
export const QUEUE_MIN_RENEWAL_MS = 1_000 as const;

/** The one declarative lease record shape (payload `delivery.queue.lease.v1`). */
export type QueueLeaseRecord = {
  readonly schema: typeof QUEUE_LEASE_SCHEMA;
  readonly leaseId: string;
  readonly scope: QueueLeaseScope;
  readonly repository: string;
  readonly holder: string;
  readonly ref: string;
  readonly runner: string;
  readonly weightClass: QueueWeightClass;
  readonly operation: QueueLeaseOperation;
  readonly acquiredAt: string;
  readonly heartbeatAt: string;
  readonly ttlMs: number;
  readonly recordedAt: string;
  readonly takeover?: QueueTakeoverEvidence;
  /** GH-417 additive capacity basis; absent means "process". */
  readonly capacityBasis?: QueueLeaseCapacityBasis;
  /** GH-417 additive linkage to the external effect that owns this capacity. */
  readonly effectId?: string;
  /** GH-417 additive bounded release evidence recorded on the released record. */
  readonly releaseEvidence?: readonly QueueLeaseReleaseEvidence[];
};

/** The always-recorded takeover evidence (NFR-4). */
export type QueueTakeoverEvidence = {
  readonly previousHolder: string;
  readonly leaseId: string;
  readonly heartbeatAgeMs: number;
  readonly lastHeartbeatAt: string;
  readonly takenOverAt: string;
};

/** The derived active-lease view consumed by readiness and the lane fold. */
export type QueueActiveLease = {
  readonly leaseId: string;
  readonly repository: string;
  readonly holder: string;
  readonly ref: string;
  readonly runner: string;
  readonly weightClass: QueueWeightClass;
  readonly scope: QueueLeaseScope;
  readonly acquiredAt: string;
  readonly heartbeatAt: string;
  readonly ttlMs: number;
  readonly heartbeatAgeMs: number;
  readonly takeover?: QueueTakeoverEvidence;
  /** GH-417 additive capacity basis carried from the active lease record. */
  readonly capacityBasis?: QueueLeaseCapacityBasis;
  /** GH-417 additive effect linkage carried from the active lease record. */
  readonly effectId?: string;
};

/* -------------------------------- weight --------------------------------- */

/** The closed weight-class set (DM-7, DEC-10). */
export const QUEUE_WEIGHT_CLASSES = ["standard", "heavy"] as const;
export type QueueWeightClass = (typeof QUEUE_WEIGHT_CLASSES)[number];

/** The closed weight-class provenance set (DM-7, C-5). */
export const QUEUE_WEIGHT_CLASS_SOURCES = [
  "declared",
  "absent",
  "plan-unreadable",
  "plan-absent",
] as const;
export type QueueWeightClassSource = (typeof QUEUE_WEIGHT_CLASS_SOURCES)[number];

/* --------------------------------- rank ---------------------------------- */

/** The closed rank-class order; index 0 ranks first (DM-8). */
export const QUEUE_RANK_CLASSES = [
  "merge-ready",
  "in-review",
  "resume-parked",
  "new-start",
] as const;
export type QueueRankClass = (typeof QUEUE_RANK_CLASSES)[number];

/* --------------------------------- parks --------------------------------- */

/** The closed condition-type set a pass re-evaluates (DM-5). */
export const QUEUE_PARK_CONDITION_TYPES = [
  "provider-window",
  "provider-quota",
  "preemption",
] as const;
export type QueueParkConditionType = (typeof QUEUE_PARK_CONDITION_TYPES)[number];

/**
 * The closed cause set explaining why a lease was released (DM-5).
 *
 * GH-295 appends exactly one supervised-stall cause in sixth position; the
 * delivered five keep their position and spelling unchanged (DM-2, RSK-6).
 * GH-421 appends the two no-eligible-profile watch causes in seventh and
 * eighth position: `quota-exhausted` (until the limit reset) and
 * `balance-below-floor` (no expiry, no automatic resume). GH-557 appends the
 * operator maintenance cause in ninth position: `maintenance` (until the
 * operator-declared end, written by `dispatch stop` only).
 */
export const QUEUE_PARK_CAUSES = [
  "provider-window",
  "provider-quota",
  "preempted-for-close-item",
  "peak-window",
  "owner-hold",
  "liveness-stall",
  "quota-exhausted",
  "balance-below-floor",
  "maintenance",
] as const;
export type QueueParkCause = (typeof QUEUE_PARK_CAUSES)[number];

/**
 * The causes only the supervision battery may write (GH-295 DEC-9(a)).
 *
 * `liveness-stall` is battery-written only: its mapped condition type carries
 * an absolute re-entry instant the operator grammar cannot derive from a stall
 * observation, so the operator path refuses the cause by name instead of
 * appending a record its own validator rejects. Every cause–writer pair either
 * round-trips a park its own guard accepts or is refused by name.
 */
export const QUEUE_BATTERY_ONLY_PARK_CAUSES = ["liveness-stall"] as const;
export type QueueBatteryOnlyParkCause = (typeof QUEUE_BATTERY_ONLY_PARK_CAUSES)[number];

/**
 * The declared cause -> condition-type mapping (DM-5; GH-294 DEC-2; GH-295
 * DM-2) — many-to-one by design: `peak-window` rides the existing
 * `provider-window` condition type (no duplicate cause, no silent rename),
 * `owner-hold` joins beside the delivered causes on the read-time `preemption`
 * condition type (a gate with no expiry, never an expiry-carrying window), and
 * the supervised-stall cause rides the same expiry-carrying `provider-window`
 * type so its non-null re-entry instant has a declared home. GH-421 appends
 * `quota-exhausted` on the expiry-carrying `provider-window` type (until the
 * limit reset) and `balance-below-floor` on the no-expiry `provider-quota`
 * type (until absent, no automatic resume). GH-557 appends `maintenance` on
 * the expiry-carrying `provider-window` type with `until` at the
 * operator-declared end.
 */
export const QUEUE_PARK_CAUSE_CONDITION_PAIRS = [
  { cause: "provider-window", conditionType: "provider-window" },
  { cause: "provider-quota", conditionType: "provider-quota" },
  { cause: "preempted-for-close-item", conditionType: "preemption" },
  { cause: "peak-window", conditionType: "provider-window" },
  { cause: "owner-hold", conditionType: "preemption" },
  { cause: "liveness-stall", conditionType: "provider-window" },
  { cause: "quota-exhausted", conditionType: "provider-window" },
  { cause: "balance-below-floor", conditionType: "provider-quota" },
  { cause: "maintenance", conditionType: "provider-window" },
] as const satisfies readonly {
  readonly cause: QueueParkCause;
  readonly conditionType: QueueParkConditionType;
}[];

/**
 * The closed recovery-state set (DM-5, C-3).
 *
 * `released` is the withdrawn-park marker: the release+park path appends the
 * park first and, if the lease-release append fails, appends a `released`
 * record for the same park so the fold observes no active park while the lease
 * remains held. It is never a fabricated terminal state.
 */
export const QUEUE_PARK_RECOVERY_STATES = [
  "parked",
  "clear-observed",
  "recovered",
  "released",
] as const;
export type QueueParkRecoveryState = (typeof QUEUE_PARK_RECOVERY_STATES)[number];

/** The default per-condition-type recheck intervals (Appendix E). */
export const QUEUE_PARK_RECHECK_DEFAULTS = {
  "provider-window": 60_000,
  "provider-quota": 300_000,
  preemption: 60_000,
} as const satisfies Readonly<Record<QueueParkConditionType, number>>;

/** The typed evaluable condition; only the window supplies an absolute expiry. */
export type QueueParkCondition =
  | { readonly type: "provider-window"; readonly expiresAt: string }
  | { readonly type: "provider-quota" }
  | { readonly type: "preemption" };

/** The declarative park record shape (payload `delivery.queue.park.v1`). */
export type QueueParkRecord = {
  readonly schema: typeof QUEUE_PARK_SCHEMA;
  readonly ref: string;
  readonly repository?: string;
  readonly cause: QueueParkCause;
  readonly conditionType: QueueParkConditionType;
  readonly condition: QueueParkCondition;
  readonly recheckMs: number;
  readonly evaluatedAt: string;
  readonly clearObservedAt?: string;
  readonly clearedAt?: string;
  readonly recoveredAt?: string;
  readonly observationGapMs?: number;
  readonly recoveryState: QueueParkRecoveryState;
  readonly recordedAt: string;
  /** The nominated profile the peak-window episode parked (GH-294 DM-4). */
  readonly providerProfile?: string;
  /** The window end the episode resumes at; classified absence on an owner-hold park (GH-294 DM-4, DEC-12). */
  readonly until?: string;
  /** The bounded-grace deadline the stop recorded (GH-294 NFR-1). */
  readonly graceDeadline?: string;
  /** The effective window end the watch observed (GH-294 DM-4). */
  readonly windowEnd?: string;
  /** The recorded stop instant (GH-294 DM-4). */
  readonly stoppedAt?: string;
  /** The closed-value preservation classification (GH-294 DM-4, TDR-0030 D2). */
  readonly preservation?: QueueParkPreservation;
  /** The episode identity joining the park record, its events, and the resume (GH-294 DM-4). */
  readonly episodeId?: string;
  /** The preserved session-state reference, recorded at recovery (GH-294 DM-4). */
  readonly sessionRef?: string;
  /** The lane's branch, recorded at recovery; unchanged by the episode (GH-294 DM-4). */
  readonly branch?: string;
};

/** The closed preservation classification set (GH-294 DM-4, TDR-0030; LIT-P1). */
export const QUEUE_PARK_PRESERVATIONS = ["preserved", "session-state-not-preserved"] as const;
export type QueueParkPreservation = (typeof QUEUE_PARK_PRESERVATIONS)[number];

/* ------------------------------- incidents ------------------------------- */

/** The closed incident-type set (DM-6, EVT-5). */
export const QUEUE_INCIDENT_TYPES = ["park-auto-recovery", "lease-stale-takeover"] as const;
export type QueueIncidentType = (typeof QUEUE_INCIDENT_TYPES)[number];

/** One bounded typed evidence field; never free-form prose (NFR-12). */
export type QueueIncidentEvidence = {
  readonly key: string;
  readonly value: string;
};

/** The declarative incident record shape (payload `delivery.queue.incident.v1`). */
export type QueueIncidentRecord = {
  readonly schema: typeof QUEUE_INCIDENT_SCHEMA;
  readonly type: QueueIncidentType;
  readonly ref?: string;
  readonly repository?: string;
  readonly evidence: readonly QueueIncidentEvidence[];
  readonly recordedAt: string;
};

/* --------------------------------- lanes --------------------------------- */

/** The closed six-value lane-state set (F-11, DM-11). */
export const QUEUE_LANE_STATES = [
  "delivering",
  "idle-with-reason",
  "parked",
  "merge-ready",
  "in-review",
  "failed",
  "held",
] as const;
export type QueueLaneState = (typeof QUEUE_LANE_STATES)[number];

/**
 * The closed idle/hold reason set (OQ-T8 delivery pin). A parked lane carries
 * `parked:<cause>`; the template is handled by the resolver, not stored here.
 */
export const QUEUE_LANE_IDLE_REASONS = [
  "lease-held",
  "repo-claimed-in-pass",
  "weight-class",
  "close-first",
  "producer-first",
  "new-start",
  "resume-parked",
  "outranked",
  "no-eligible-action",
  "park-condition-stuck",
  "restart-budget-exhausted",
  "not-ready",
  "dependency-open",
  "dependency-unobserved",
  "producer-not-landed",
  "deploy-unverified",
  "owner-gate",
  "tier-unknown",
  "ci-failed",
  "ci-pending",
  "ci-canceled",
  "ci-none",
  "ci-unknown",
  "provider-chain-parked",
  "provider-no-enabled-entry",
  "provider-all-entries-parked",
  "provider-unknown",
  "owner-hold",
] as const;
export type QueueLaneIdleReason = (typeof QUEUE_LANE_IDLE_REASONS)[number];

/** A parked reason is the template over the closed cause set. */
export type QueueParkedReason = `parked:${QueueParkCause}`;

/**
 * The lane's open pause (GH-557 AC-08): the active park's cause and start with
 * the declared end where the park carries one. Projected from the same
 * schedule parks the delivered fold reads; absent renders byte-identically.
 */
export type QueueLaneOpenPause = {
  readonly cause: QueueParkCause;
  readonly startedAt: string;
  readonly until?: string;
};

/** A blocking reason names a scheduler hold, a gate reason, or a condition id. */
export const QUEUE_BLOCKING_REASONS = [
  ...QUEUE_LANE_IDLE_REASONS,
  "deps-satisfied",
  "repo-free",
  "tier-known",
  "no-owner-gate",
  "ci-healthy",
  "provider-available",
] as const;
export type QueueBlockingReason = (typeof QUEUE_BLOCKING_REASONS)[number];

/* ------------------------------ precedence ------------------------------- */

/** The declared Appendix B precedence step ids. */
export const QUEUE_PRECEDENCE_STEP_IDS = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14,
] as const;

/* ------------------------------ vocabulary ------------------------------- */

/** The declared default priority for an undeclared entry priority. */
export const QUEUE_DEFAULT_PRIORITY = 100 as const;

/** The canonical work-item-ref grammar (reused from the delivered contract). */
export { QUEUE_READY_WORK_ITEM_REF_PATTERN as QUEUE_REF_PATTERN } from "./queue-ready.js";

/** The reuse marker: the six condition ids and their order come from ready. */
export type QueueCondition = QueueReadyCondition;
export type QueueConditionId = QueueReadyConditionId;

/* -------------------------------- records -------------------------------- */

/** The additive record kinds (Appendix D, DM-5, EVT-1..EVT-5; GH-292 DM-1). */
export const QUEUE_ENTRY_RECORD_KIND = "queue.entry" as const;
export const QUEUE_DEPENDENCY_RECORD_KIND = "queue.dependency" as const;
export const QUEUE_LEASE_RECORD_KIND = "queue.lease" as const;
export const QUEUE_PARK_RECORD_KIND = "queue.park" as const;
export const QUEUE_INCIDENT_RECORD_KIND = "queue.incident" as const;
/** The sixth additive record kind: the reason-bearing removal tombstone (DM-1). */
export const QUEUE_REMOVAL_RECORD_KIND = "queue.removal" as const;

/** The payload schema identifiers, verbatim from Appendix D (and GH-292 DM-1). */
export const QUEUE_ENTRY_SCHEMA = "delivery.queue.entry.v1" as const;
export const QUEUE_DEPENDENCY_SCHEMA = "delivery.queue.dependency.v1" as const;
export const QUEUE_LEASE_SCHEMA = "delivery.queue.lease.v1" as const;
export const QUEUE_PARK_SCHEMA = "delivery.queue.park.v1" as const;
export const QUEUE_INCIDENT_SCHEMA = "delivery.queue.incident.v1" as const;
export const QUEUE_REMOVAL_SCHEMA = "delivery.queue.removal.v1" as const;

/** The store-scoped key prefixes, verbatim from Appendix D (and GH-292 DM-1). */
export const QUEUE_ENTRY_KEY_PREFIX = "queue.entries:" as const;
export const QUEUE_DEPENDENCY_KEY_PREFIX = "queue.deps:" as const;
export const QUEUE_LEASE_KEY_PREFIX = "queue.leases:" as const;
export const QUEUE_PARK_KEY_PREFIX = "queue.parks:" as const;
export const QUEUE_INCIDENT_KEY_PREFIX = "queue.incidents:" as const;
export const QUEUE_REMOVAL_KEY_PREFIX = "queue.removals:" as const;

/** The rebuildable derived graph document (DM-13, Appendix D). */
export const QUEUE_GRAPH_SCHEMA = "delivery.queue.graph.v1" as const;
export const QUEUE_GRAPH_DOCUMENT_NAME = "queue-graph.json" as const;

/** The entry record shape (payload `delivery.queue.entry.v1`). */
export type QueueEntryRecord = {
  readonly schema: typeof QUEUE_ENTRY_SCHEMA;
  readonly ref: string;
  readonly repository?: string;
  /**
   * The declaring checkout's absolute repository root. Internal only: it exists
   * solely for producer deploy-expectation discovery (DM-1, DM-12) and is never
   * serialized into an envelope, finding, incident, golden, log, or telemetry.
   */
  readonly repositoryRoot?: string;
  readonly priority: number;
  readonly recordedAt: string;
  /** Additive optional caller principal (C-2); historical records omit it. */
  readonly callerPrincipal?: CallerPrincipal;
};

/** The dependency record shape carrying the folded edges originating at ref. */
export type QueueDependencyRecord = {
  readonly schema: typeof QUEUE_DEPENDENCY_SCHEMA;
  readonly ref: string;
  readonly edges: readonly string[];
  readonly recordedAt: string;
  /** Additive optional caller principal (C-2); historical records omit it. */
  readonly callerPrincipal?: CallerPrincipal;
};

/** The closed removal-reason vocabulary (GH-292 DM-1, TDR-0026 C-3). */
export const QUEUE_REMOVAL_REASONS = ["landed", "abandoned", "superseded", "reconciled"] as const;
export type QueueRemovalReason = (typeof QUEUE_REMOVAL_REASONS)[number];

/** The removal record shape (payload `delivery.queue.removal.v1`, GH-292 DM-1). */
export type QueueRemovalRecord = {
  readonly schema: typeof QUEUE_REMOVAL_SCHEMA;
  readonly ref: string;
  readonly reason: QueueRemovalReason;
  readonly recordedAt: string;
  /** Additive optional caller principal (C-2); historical records omit it. */
  readonly callerPrincipal?: CallerPrincipal;
};

/** The rebuilt graph entry projection (the derived document folds no root). */
export type QueueGraphEntry = {
  readonly ref: string;
  readonly repository?: string;
  readonly priority: number;
  readonly edges: readonly string[];
  readonly weightClass: QueueWeightClass;
  readonly rankClass: QueueRankClass;
  readonly recordedAt: string;
};

/** The derived graph document (payload `delivery.queue.graph.v1`). */
export type QueueGraphDocument = {
  readonly schema: typeof QUEUE_GRAPH_SCHEMA;
  readonly entries: readonly QueueGraphEntry[];
};

/** One declaration the state ledgers consume at their validated boundary. */
export type QueueRecordDeclaration = {
  readonly kind: string;
  readonly payloadSchema: string;
  readonly keyPrefix: string;
  readonly identityField: string;
  readonly fields: readonly string[];
  readonly vocabularies?: Readonly<Record<string, readonly string[]>>;
};

/** The declared kinds plus their identity fields and closed vocabularies. */
export const QUEUE_RECORD_DECLARATIONS = [
  {
    kind: QUEUE_ENTRY_RECORD_KIND,
    payloadSchema: QUEUE_ENTRY_SCHEMA,
    keyPrefix: QUEUE_ENTRY_KEY_PREFIX,
    identityField: "ref",
    fields: [
      "schema",
      "ref",
      "repository",
      "repositoryRoot",
      "priority",
      "recordedAt",
      "callerPrincipal",
    ],
  },
  {
    kind: QUEUE_DEPENDENCY_RECORD_KIND,
    payloadSchema: QUEUE_DEPENDENCY_SCHEMA,
    keyPrefix: QUEUE_DEPENDENCY_KEY_PREFIX,
    identityField: "ref",
    fields: ["schema", "ref", "edges", "recordedAt", "callerPrincipal"],
  },
  {
    kind: QUEUE_LEASE_RECORD_KIND,
    payloadSchema: QUEUE_LEASE_SCHEMA,
    keyPrefix: QUEUE_LEASE_KEY_PREFIX,
    identityField: "repository",
    fields: [
      "schema",
      "leaseId",
      "scope",
      "repository",
      "holder",
      "ref",
      "runner",
      "weightClass",
      "operation",
      "acquiredAt",
      "heartbeatAt",
      "ttlMs",
      "recordedAt",
      "takeover",
      "capacityBasis",
      "effectId",
      "releaseEvidence",
    ],
    vocabularies: {
      scope: QUEUE_LEASE_SCOPES,
      operation: QUEUE_LEASE_OPERATIONS,
      weightClass: QUEUE_WEIGHT_CLASSES,
      capacityBasis: LEASE_CAPACITY_BASIS_VALUES,
    },
  },
  {
    kind: QUEUE_PARK_RECORD_KIND,
    payloadSchema: QUEUE_PARK_SCHEMA,
    keyPrefix: QUEUE_PARK_KEY_PREFIX,
    identityField: "ref",
    fields: [
      "schema",
      "ref",
      "repository",
      "cause",
      "conditionType",
      "condition",
      "recheckMs",
      "evaluatedAt",
      "clearObservedAt",
      "clearedAt",
      "recoveredAt",
      "observationGapMs",
      "recoveryState",
      "recordedAt",
    ],
    vocabularies: {
      cause: QUEUE_PARK_CAUSES,
      conditionType: QUEUE_PARK_CONDITION_TYPES,
      recoveryState: QUEUE_PARK_RECOVERY_STATES,
    },
  },
  {
    kind: QUEUE_INCIDENT_RECORD_KIND,
    payloadSchema: QUEUE_INCIDENT_SCHEMA,
    keyPrefix: QUEUE_INCIDENT_KEY_PREFIX,
    identityField: "type",
    fields: ["schema", "type", "ref", "repository", "evidence", "recordedAt"],
    vocabularies: { type: QUEUE_INCIDENT_TYPES },
  },
  {
    kind: QUEUE_REMOVAL_RECORD_KIND,
    payloadSchema: QUEUE_REMOVAL_SCHEMA,
    keyPrefix: QUEUE_REMOVAL_KEY_PREFIX,
    identityField: "ref",
    fields: ["schema", "ref", "reason", "recordedAt", "callerPrincipal"],
    vocabularies: { reason: QUEUE_REMOVAL_REASONS },
  },
] as const satisfies readonly QueueRecordDeclaration[];

/* -------------------------------- errors --------------------------------- */

/** The declared `queue` error identities (Appendix F, NFR-11; GH-292 adds two). */
export const QUEUE_ERROR_CODES = [
  "queue.dependency-cycle",
  "queue.lease-conflict",
  "queue.park-condition-stuck",
  "queue.entry.unobserved",
  "queue.precondition.unmet",
  "queue.reason-missing",
  "queue.single-flight",
  // GH-412 DM-11: the two admission refusals the declared budget and the
  // lane-sync iteration add, each a closed row of its own.
  "queue.budget-unmet",
  "queue.sync-budget-exhausted",
] as const;
export type QueueErrorCode = (typeof QUEUE_ERROR_CODES)[number];

/** The report-only stuck-park finding code (DM-14). */
export const QUEUE_STUCK_PARK_FINDING_CODE = "queue.park-condition-stuck" as const;

/* ------------------------------ configuration ---------------------------- */

/** The typed `queue` configuration keys (Appendix E). */
export const QUEUE_CONFIG_KEY_LEASE_TTL = "queue.lease-ttl" as const;
export const QUEUE_CONFIG_KEY_PARK_RECHECK = "queue.park-recheck" as const;
export const QUEUE_CONFIG_BRANCH = "queue" as const;

/* --------------------------------- bounds -------------------------------- */

/** Entries per folded read (NFR-9). */
export const QUEUE_MAX_ENTRIES = 500 as const;
/** Edges per entry (NFR-9). */
export const QUEUE_MAX_EDGES_PER_ENTRY = 32 as const;
/** Next-action cap (NFR-9). */
export const QUEUE_MAX_NEXT_ACTIONS = 20 as const;
/** Default `--next` (NFR-9). */
export const QUEUE_DEFAULT_NEXT_ACTIONS = 3 as const;
/** Lane cap (NFR-9). */
export const QUEUE_MAX_LANES = 200 as const;
/** Findings cap (NFR-9). */
export const QUEUE_MAX_FINDINGS = 20 as const;
/** Top-level reasons cap (NFR-9). */
export const QUEUE_MAX_REASONS = 8 as const;
/** Serialized `data` UTF-8 byte cap (NFR-9). */
export const QUEUE_MAX_MACHINE_BYTES = 65_536 as const;
/** Human line cap (NFR-9). */
export const QUEUE_MAX_HUMAN_LINES = 40 as const;
/** Human byte cap (NFR-9). */
export const QUEUE_MAX_HUMAN_BYTES = 8_192 as const;
/** Expensive readiness reads per pass (NFR-6). */
export const QUEUE_MAX_EVALUATED_CANDIDATES = 32 as const;
/** Deploy verdict reads per pass (NFR-6). */
export const QUEUE_MAX_DEPLOY_READS = 3 as const;
/** Maximum canonical ref characters (reused bound). */
export const QUEUE_MAX_REF_CHARS = 64 as const;
/** Safe evidence detail character cap. */
export const QUEUE_MAX_DETAIL_CHARS = 160 as const;
/** The single member-ref separator literal (GH-310 DEC-2, DM-6). */
export const QUEUE_MEMBER_REF_SEPARATOR = "@" as const;

/* ------------------------------- envelopes ------------------------------- */

/** The queue machine payload schema version. */
export const QUEUE_SCHEMA_VERSION = "delivery.queue.v1" as const;
/** The lanes machine payload schema version. */
export const QUEUE_LANES_SCHEMA_VERSION = "delivery.lanes.v1" as const;

/** The closed degradation reasons; a daemon-down one-shot is still truthful. */
export const QUEUE_DEGRADATION_REASONS = ["daemon-unreachable"] as const;
export type QueueDegradationReason = (typeof QUEUE_DEGRADATION_REASONS)[number];

/** The entry state projection on the read surfaces. */
export const QUEUE_ENTRY_STATES = ["ready", "held", "parked", "stuck", "not-ready"] as const;
export type QueueEntryState = (typeof QUEUE_ENTRY_STATES)[number];

/** One bounded blocking reason plus optional safe detail. */
export type QueueBlocking = {
  readonly reason: QueueBlockingReason | QueueParkedReason;
  readonly detail?: string;
};

/** The lease status projected on an action or entry. */
export type QueueLeaseStatus =
  | { readonly state: "free" }
  | {
      readonly state: "held";
      readonly holder: string;
      readonly leaseId: string;
      readonly heartbeatAgeMs: number;
    };

/** Bounded deploy evidence carried by a dependent action. */
export type QueueDeployEvidence = {
  readonly verdict: "verified" | "unknown" | "failed" | "not-declared";
  readonly reason?: string;
  readonly code?: string;
};

/** The preemption block on a computed action (DM-10). */
export type QueuePreemptionBlock = {
  readonly targetRef: string;
  readonly repository: string;
  readonly holder: string;
  readonly parkCause: "preempted-for-close-item";
  readonly conditionType: "preemption";
  readonly closeRef: string;
};

/** One entry projection on `queue list` / `queue plan`. */
export type QueueEntryProjection = {
  readonly ref: string;
  readonly repository?: string;
  readonly state: QueueEntryState;
  readonly rankClass: QueueRankClass;
  readonly priority: number;
  readonly weightClass: QueueWeightClass;
  readonly weightClassSource: QueueWeightClassSource;
  readonly deps: readonly string[];
  readonly blocking: readonly QueueBlocking[];
};

/** One active lease projection. */
export type QueueLeaseProjection = {
  readonly repository: string;
  readonly holder: string;
  readonly leaseId: string;
  readonly scope: QueueLeaseScope;
  readonly ref: string;
  readonly runner: string;
  readonly weightClass: QueueWeightClass;
  readonly heartbeatAgeMs: number;
  readonly takeover?: QueueTakeoverEvidence;
};

/** One runner weight-load projection. */
export type QueueWeightProjection = {
  readonly runner: string;
  readonly class: QueueWeightClass;
  readonly active: number;
  readonly refs: readonly string[];
};

/** One park projection. */
export type QueueParkProjection = {
  readonly ref: string;
  readonly cause: QueueParkCause;
  readonly conditionType: QueueParkConditionType;
  readonly recheckMs: number;
  readonly expiresAt?: string;
  readonly lastEvaluatedAt: string;
  readonly clearObservedAt?: string;
  readonly recoveryState: QueueParkRecoveryState;
  readonly clearedAt?: string;
  /** The park's stop instant (GH-557): the open-pause fact's start field. */
  readonly stoppedAt?: string;
};

/** One bounded finding (report-only on reads). */
export type QueueFinding = {
  readonly code: typeof QUEUE_STUCK_PARK_FINDING_CODE;
  readonly severity: "warning" | "error";
  readonly ref?: string;
  readonly repository?: string;
  readonly detail?: string;
};

/** One computed next action (DM-9). */
export type QueueNextAction = {
  readonly ref: string;
  readonly repository?: string;
  readonly rankClass: QueueRankClass;
  readonly reason: QueueBlockingReason | QueueParkedReason;
  readonly priority: number;
  readonly weightClass: QueueWeightClass;
  readonly weightClassSource: QueueWeightClassSource;
  readonly lease: QueueLeaseStatus;
  readonly blocking: readonly QueueBlocking[];
  readonly deploy?: QueueDeployEvidence;
  readonly preemption?: QueuePreemptionBlock;
};

/** The shared read collections on list and plan. */
export type QueueReadData = {
  readonly schemaVersion: typeof QUEUE_SCHEMA_VERSION;
  readonly entries: readonly QueueEntryProjection[];
  readonly leases: readonly QueueLeaseProjection[];
  readonly weights: readonly QueueWeightProjection[];
  readonly parks: readonly QueueParkProjection[];
  readonly findings: readonly QueueFinding[];
  readonly degraded: readonly QueueDegradationReason[];
  readonly truncated: boolean;
  /** The named reason when `truncated` is set by a bound other than a cap. */
  readonly truncationReason?: string;
  /** The active owner hold, projected only when active (D17: no member when inactive). */
  readonly ownerHold?: {
    readonly source: OwnerHoldSource;
    readonly reason?: string;
  };
  readonly counts: {
    readonly entries: number;
    readonly ready: number;
    readonly held: number;
    readonly parked: number;
    readonly leases: number;
    readonly parks: number;
  };
};

/** The `queue list` payload (Appendix C). */
export type QueueListData = QueueReadData;

/** The `queue plan` payload adds the ordered actions (Appendix C). */
export type QueuePlanData = QueueReadData & {
  readonly nextActions: readonly QueueNextAction[];
};

/** The mutation result vocabulary (Appendix C). */
export const QUEUE_MUTATION_RESULTS = ["added", "updated", "noop"] as const;
export type QueueMutationResult = (typeof QUEUE_MUTATION_RESULTS)[number];

/** The removal result vocabulary (GH-292 Appendix C: an accepted removal). */
export const QUEUE_REMOVAL_RESULTS = ["removed"] as const;
export type QueueRemovalResult = (typeof QUEUE_REMOVAL_RESULTS)[number];

/** The dependency-mutation result extension (GH-292: `dep remove` adds `removed`). */
export const QUEUE_DEPENDENCY_MUTATION_RESULTS = ["added", "updated", "removed", "noop"] as const;
export type QueueDependencyMutationResult = (typeof QUEUE_DEPENDENCY_MUTATION_RESULTS)[number];

/** The reconcile result vocabulary (GH-292 F-5). */
export const QUEUE_RECONCILE_RESULTS = ["removed", "noop"] as const;
export type QueueReconcileResult = (typeof QUEUE_RECONCILE_RESULTS)[number];

/** The hard sweep cap (GH-292 F-5, NFR-4): at most 100 examined entries. */
export const QUEUE_RECONCILE_MAX_ENTRIES = 100 as const;

/** The closed stale-state set: the only delivery states a reconcile removes. */
export const QUEUE_RECONCILE_STALE_STATES = ["done", "canceled"] as const;

/** One tracker delivery-state read observation for reconcile (GH-292 F-5). */
export type QueueTrackerRead =
  | { readonly ok: true; readonly kind: "state"; readonly deliveryState: DeliveryStateAlias }
  | { readonly ok: true; readonly kind: "not-found" }
  | {
      readonly ok: false;
      readonly failureCode: string;
      /**
       * The identifier-only credential projection a credential failure carries
       * (GH-410): source, reason and the fixed remedy, never the material. The
       * queue edge resolves the failure code's declared domain kind and renders
       * a bounded, source-named summary from these fields.
       */
      readonly source?: string;
      readonly reason?: CredentialFailureReason;
      readonly remedy?: string;
      /** A bounded identifier-only summary the read already rendered. */
      readonly summary?: string;
    };

/** One removed entry in the reconcile payload (exactly `ref` and `reason`). */
export type QueueReconcileRemoved = {
  readonly ref: string;
  readonly reason: QueueRemovalReason;
};

/** One retained entry in the reconcile payload (exactly `ref` and `deliveryState`). */
export type QueueReconcileRetained = {
  readonly ref: string;
  readonly deliveryState: DeliveryStateAlias;
};

/** The `queue reconcile` payload (GH-292 Appendix C). */
export type QueueReconcileData = {
  readonly result: QueueReconcileResult;
  readonly checked: number;
  readonly removed: readonly QueueReconcileRemoved[];
  readonly retained: readonly QueueReconcileRetained[];
  readonly unobserved: readonly string[];
  readonly readySet: readonly string[];
  readonly truncated: boolean;
  readonly remainder: number;
  readonly degraded: readonly QueueDegradationReason[];
};

/**
 * The event disclosure on a mutation payload: topic and kind, never a sequence.
 * The kind is the declared taxonomy identity named as a type; the runtime kind
 * set stays owned by the taxonomy declaration (single source, TC-EVT-006).
 */
export type QueueMutationEventKind = "remove" | "dependency-edge";

/** The event disclosure on a mutation payload: topic and kind, never a sequence. */
export type QueueMutationEvent = {
  readonly topic: "queue.graph";
  readonly kind: QueueMutationEventKind;
};

/** The `queue remove` payload (GH-292 Appendix C). */
export type QueueRemoveData = {
  readonly ref: string;
  readonly result: QueueRemovalResult;
  readonly reason: QueueRemovalReason;
  readonly readySet: readonly string[];
  readonly event: QueueMutationEvent;
  readonly degraded: readonly QueueDegradationReason[];
};

/** The `queue dep remove` payload (GH-292 Appendix C: mutation keys plus two). */
export type QueueDependencyRemovalData = {
  readonly ref: string;
  readonly entry: QueueEntryProjection;
  readonly edges: readonly string[];
  readonly result: QueueDependencyMutationResult;
  readonly readySet: readonly string[];
  readonly event: QueueMutationEvent;
  readonly degraded: readonly QueueDegradationReason[];
};

/**
 * One declared member entry on a `queue add` payload (GH-310 DEC-21, DM-6):
 * the member ref, the member repository key, and the member's own lane id.
 */
export type QueueMemberEntry = {
  readonly ref: string;
  readonly cloneKey: string;
  readonly lane: string;
};

/** The `queue add | prioritize | dep` payload (Appendix C). */
export type QueueMutationData = {
  readonly ref: string;
  readonly entry: QueueEntryProjection;
  readonly edges: readonly string[];
  readonly result: QueueMutationResult;
  readonly degraded: readonly QueueDegradationReason[];
  /** Additive ordered member entries; present only on a member-declaring plan. */
  readonly members?: readonly QueueMemberEntry[];
};

/** The claim result vocabulary (Appendix C). */
export const QUEUE_CLAIM_RESULTS = ["claimed", "renewed", "taken-over"] as const;
export type QueueClaimResult = (typeof QUEUE_CLAIM_RESULTS)[number];

/** One bounded lease projection on claim. */
export type QueueClaimLease = {
  readonly leaseId: string;
  readonly scope: QueueLeaseScope;
  readonly repository: string;
  readonly holder: string;
  readonly ref: string;
  readonly runner: string;
  readonly weightClass: QueueWeightClass;
  readonly acquiredAt: string;
  readonly heartbeatAt: string;
  readonly ttlMs: number;
  readonly takeoverOf?: string;
};

/** The `queue claim` payload (Appendix C). */
export type QueueClaimData = {
  readonly result: QueueClaimResult;
  readonly selectedRef: string;
  readonly lease: QueueClaimLease;
  readonly action: QueueNextAction;
  readonly degraded: readonly QueueDegradationReason[];
};

/** The release result vocabulary (Appendix C). */
export const QUEUE_RELEASE_RESULTS = ["released", "parked", "noop"] as const;
export type QueueReleaseResult = (typeof QUEUE_RELEASE_RESULTS)[number];

/** The `queue release` payload (Appendix C). */
export type QueueReleaseData = {
  readonly result: QueueReleaseResult;
  readonly lease?: QueueClaimLease;
  readonly park?: QueueParkProjection;
  /** The pause-close frame disclosure (GH-557 AC-06), when a producer closed one. */
  readonly capsule?: CapsuleDisclosure;
  readonly degraded: readonly QueueDegradationReason[];
};

/** The bounded held-landing detail carried by a held lane (GH-568 API-05). */
export type QueueLaneHeld = {
  readonly headSha: string;
  readonly heldSince: string;
  readonly ageMs: number;
  readonly budgetSeconds: number;
  readonly failingChecks: readonly string[];
  readonly failureClass: CiFailureClass;
  readonly wakeQuestionId?: string;
};

/** One lane projection (DM-11, Appendix C). */
export type QueueLane = {
  readonly id: string;
  readonly ref: string;
  readonly state: QueueLaneState;
  readonly reason?: QueueLaneIdleReason | QueueParkedReason;
  readonly held?: QueueLaneHeld;
  readonly lease?: string;
  readonly leaseScope?: QueueLeaseScope;
  /**
   * The recorded live-lease holder (DM-9, DEC-7): present exactly when a live
   * lease exists and equal to the lease's recorded holder. Never inferred.
   */
  readonly leaseHolder?: string;
  /**
   * The active park's re-entry instant (GH-295 DM-3, DEC-2): present exactly
   * when an active expiry-carrying park exists for the lane, equal to the park
   * record's `until`; absent otherwise, never inferred and never defaulted.
   */
  readonly until?: string;
  /**
   * The open pause (GH-557 AC-08): the active park's cause and start with the
   * declared end where one stands, for every cause. Absent without an active
   * park — never inferred, never defaulted.
   */
  readonly openPause?: QueueLaneOpenPause;
  /**
   * Parked time (GH-557 AC-08): whole milliseconds from the open pause's start
   * to the fold's clock, for every cause including `parked:maintenance`.
   * Absent without an open pause or a supplied clock.
   */
  readonly parkedMs?: number;
  readonly restarts: number | null;
  readonly amplification: number | null;
  readonly amplificationWarning?: string;
  /**
   * The lane's worktree path (GH-404 F-7, DM-1), contributed by the ref-keyed
   * join over the newest dispatch.lane record. Absent renders exactly as
   * today — the classified absence for context-less lanes (DEC-8); the join
   * contributes to existing rows only and never mints one.
   */
  readonly worktreePath?: string;
  /**
   * The lane's branch is behind its comparison base (GH-412 DM-7): an additive
   * optional boolean present exactly when the fact is computable from the
   * lane's recorded worktree and a recorded base. Absent renders exactly as
   * today.
   */
  readonly behind?: boolean;
  /**
   * The lane's verification summary (GH-422 DM-9): two integers — `bound`, the
   * seats the lane binds, and `diverged`, the lane's DIFFERING identities in
   * the stored fold (`diverged` plus `unbound`), counted over the record's
   * KEPT entries — plus the verification's instant when one exists, and the
   * entry cut when the record's entry bound removed entries, so `diverged` is
   * never read as the whole pass beside `counts` (review F-7). No array member.
   * Absent on a lane that carries neither a recorded set nor a verification,
   * which renders exactly as today.
   */
  readonly seatBounds?: QueueLaneSeatBounds;
  /**
   * The lane's bounded seat list (GH-422 DM-9), carried on `lanes show <ref>`
   * only: the record's own `seats` block, never re-truncated or renumbered.
   */
  readonly seats?: DispatchLaneSeats;
  /** The stored verification's entries (GH-422 DM-9), on `lanes show` only. */
  readonly seatVerification?: QueueLaneSeatVerification;
  /**
   * The additive switched fact (GH-421 AC-08): derived from the open
   * seat-switch entries of the newest dispatch.lane or daemon.lane record and
   * the lane binding set. Absent when no switch is open, so pre-change lanes
   * render byte-identically.
   */
  readonly switched?: DispatchSwitchedFact;
  readonly weightClass: QueueWeightClass;
};

/**
 * The lane's verification summary (GH-422 DM-9): two integers, one optional
 * instant and the entry cut. It is bounded by construction, so it carries no
 * array member; `entriesOmitted` is the record's own counted entry-bound cut,
 * which is why `diverged` (the kept entries' fold) can be smaller than the
 * per-verdict counts (the whole pass).
 */
export type QueueLaneSeatBounds = {
  readonly bound: number;
  readonly diverged: number;
  readonly verifiedAt?: string;
  readonly entriesOmitted?: number;
};

/**
 * The stored verification a lane answers (GH-422 DM-9): the newest
 * `dispatch.seat-binding` record's per-verdict counts, its bounded entries, its
 * counted truncation and its walk-bound disclosure, carried verbatim. It is a
 * recorded snapshot, so its basis is always `recorded`.
 */
export type QueueLaneSeatVerification = {
  readonly verifiedAt: string;
  readonly counts: DispatchSeatBindingCounts;
  readonly entries: readonly DispatchSeatBindingEntry[];
  readonly truncation?: DispatchSeatBindingTruncation;
  readonly sessionCap?: DispatchSeatBindingSessionCap;
  readonly walkTruncation?: DispatchSeatBindingWalkTruncation;
};

/**
 * One lane's seat facts the listing joins (GH-422 DM-9): the bounded summary,
 * the record's own bounded seat list, and the newest stored verification. The
 * list and the entries are carried on the single-lane form only.
 */
export type QueueLaneSeatFacts = {
  readonly seatBounds: QueueLaneSeatBounds;
  readonly seats?: DispatchLaneSeats;
  readonly seatVerification?: QueueLaneSeatVerification;
};

/** The closed peak-enforcement mode set (GH-294 F-8, DEC-7; OQ-TP-6). */
export const QUEUE_PEAK_ENFORCEMENT_MODES = ["window-watch", "iteration-start-gating"] as const;
export type QueuePeakEnforcementMode = (typeof QUEUE_PEAK_ENFORCEMENT_MODES)[number];

/**
 * The declared peak-enforcement state in the machine read (GH-294 F-8, DEC-7;
 * NFR-7): which enforcement is active and whether any park was claimed. With
 * no resident daemon there is no window watcher and no mid-flight park — the
 * mode is `iteration-start-gating` and `parkClaimed` is false; no surface may
 * claim a park that did not happen.
 */
export type QueuePeakEnforcement = {
  readonly mode: QueuePeakEnforcementMode;
  readonly parkClaimed: boolean;
};

/** The `lanes list | show <ref>` payload (Appendix C). */
export type QueueLanesData = {
  readonly schemaVersion: typeof QUEUE_LANES_SCHEMA_VERSION;
  readonly lanes: readonly QueueLane[];
  readonly findings: readonly QueueFinding[];
  readonly degraded: readonly QueueDegradationReason[];
  readonly truncated: boolean;
  /** The named reason when `truncated` is set by a bound other than a cap. */
  readonly truncationReason?: string;
  readonly counts: {
    readonly lanes: number;
    readonly delivering: number;
    readonly idle: number;
    readonly parked: number;
    readonly failed: number;
    readonly held: number;
  };
  /** The declared peak-enforcement state (GH-294 F-8, OQ-TP-6). */
  readonly peakEnforcement: QueuePeakEnforcement;
};

/** The record payload type union (one JSON value per declared kind). */
export type QueueRecordPayload =
  | QueueEntryRecord
  | QueueDependencyRecord
  | QueueLeaseRecord
  | QueueParkRecord
  | QueueIncidentRecord
  | QueueRemovalRecord;

/** A JSON-safe projection used when an append payload is built. */
export type QueueJsonPayload = StateJsonValue;

/* ---------------------- the declared-path overlap read ---------------------- */

/** The `queue plan --overlap` payload identity (GH-497). */
export const QUEUE_OVERLAP_SCHEMA_VERSION = "delivery.queue-overlap.v1" as const;

/** The reference bound of one overlap read: the queue family's positional bound. */
export const QUEUE_OVERLAP_MAX_REFS = 16 as const;

/** The shared-file bound on one overlap read. */
export const QUEUE_OVERLAP_MAX_SHARED_FILES = 64 as const;

/** The pairwise matrix bound on one overlap read. */
export const QUEUE_OVERLAP_MAX_MATRIX_ROWS = 128 as const;

/** How a ref's declared paths were observed (GH-497 AC-03). */
export const DELIVERY_DECLARATION_STATES = ["declared", "missing", "unreadable"] as const;

/** One declaration observation. */
export type DeliveryDeclarationState = (typeof DELIVERY_DECLARATION_STATES)[number];

/** The conflict-prone classes a declared path or contract flag raises (GH-497 AC-01). */
export const DELIVERY_CONFLICT_FLAGS = ["protected-path", "config", "shared-contract"] as const;

/** One conflict-prone class. */
export type DeliveryConflictFlag = (typeof DELIVERY_CONFLICT_FLAGS)[number];

/** Why an order step sits where it does (GH-497 AC-02, AC-03). */
export const DELIVERY_ORDER_REASONS = [
  "independent",
  "serialized-after",
  "undeclared",
  "unreadable",
] as const;

/** One order reason. */
export type DeliveryOrderReason = (typeof DELIVERY_ORDER_REASONS)[number];

/** The bounded finding codes an overlap read reports. */
export const DELIVERY_ORDER_FINDING_CODES = [
  "delivery.order.declaration-missing",
  "delivery.order.declaration-unreadable",
] as const;

/** One overlap finding code. */
export type DeliveryOrderFindingCode = (typeof DELIVERY_ORDER_FINDING_CODES)[number];

/** One ref the read covers: its declaration state, declared paths and flags. */
export type DeliveryOrderEntry = {
  readonly ref: string;
  readonly declaration: DeliveryDeclarationState;
  readonly declaredPaths: readonly string[];
  readonly flags: readonly DeliveryConflictFlag[];
};

/** One unordered pair's verdict; `unknown` is an undecidable pair, never parallel. */
export type DeliveryMatrixRow = {
  readonly a: string;
  readonly b: string;
  readonly verdict: "parallel" | "run-in-sequence" | "unknown";
  readonly sharedPaths: readonly string[];
  readonly ordering?: string;
  readonly reason?: string;
  /**
   * The additive same-repository conflict verdict (GH-439 PH-02; AC-05): the
   * closed `parallel|serialize|order` verdict, its conflict class, lock class
   * and deterministic order consistent with `contract conflicts`.
   */
  readonly conflictVerdict?: ContractConflictVerdict;
  readonly conflictClass?: ContractConflictClass;
  readonly lockClass?: ContractConflictLockClass;
  readonly conflictReason?: ContractConflictReason;
  readonly order?: readonly string[];
};

/** One shared declared path with the refs that declare it. */
export type DeliverySharedFile = {
  readonly path: string;
  readonly refs: readonly string[];
};

/** One conflict-prone flag with the refs that carry it and the paths that raised it. */
export type DeliveryConflictFlagRow = {
  readonly flag: DeliveryConflictFlag;
  readonly refs: readonly string[];
  readonly paths: readonly string[];
};

/** One ordered ref with its wave and reason. */
export type DeliveryOrderStep = {
  readonly ref: string;
  readonly wave: number;
  readonly reason: DeliveryOrderReason;
  readonly after: readonly string[];
  /** The additive same-repository conflict summary for this order entry (GH-439 PH-02). */
  readonly conflictVerdict?: ContractConflictVerdict;
  readonly conflictClass?: ContractConflictClass;
  readonly lockClass?: ContractConflictLockClass;
  readonly order?: readonly string[];
};

/**
 * One suggested concurrency wave, bounded by the lane cap. Its reason is the
 * strongest reason among its members: a wave holding a ref serialized after an
 * earlier one is not reported as independent (GH-497 RFIND-01).
 */
export type DeliveryOrderWave = {
  readonly index: number;
  readonly refs: readonly string[];
  readonly reason: DeliveryOrderReason;
};

/** One bounded finding on the read. */
export type DeliveryOrderFinding = {
  readonly code: DeliveryOrderFindingCode;
  readonly ref: string;
  readonly detail: string;
};

/** The `queue plan --overlap` payload (GH-497 Appendix: one read, one order). */
export type QueueOverlapData = {
  readonly schemaVersion: typeof QUEUE_OVERLAP_SCHEMA_VERSION;
  /** The configured `lane.max-concurrent-lanes` the waves respected. */
  readonly laneCap: number;
  readonly entries: readonly DeliveryOrderEntry[];
  readonly matrix: readonly DeliveryMatrixRow[];
  readonly sharedFiles: readonly DeliverySharedFile[];
  readonly conflictFlags: readonly DeliveryConflictFlagRow[];
  readonly order: readonly DeliveryOrderStep[];
  readonly waves: readonly DeliveryOrderWave[];
  readonly findings: readonly DeliveryOrderFinding[];
  /**
   * The first declared wave, never larger than the cap; empty when none is
   * declared.
   */
  readonly nextWave: readonly string[];
  /**
   * The surface-map read the conflict-prone flags came from: `unreadable` is
   * disclosed rather than answered as "no protected or contract paths"
   * (GH-497 RFIND-05).
   */
  readonly surfaceMap: "read" | "unreadable";
  readonly truncated: boolean;
};
