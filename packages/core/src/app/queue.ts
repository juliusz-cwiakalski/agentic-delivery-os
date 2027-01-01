/**
 * The queue intent ledgers over the injected state port (GH-237 F-1, F-12;
 * EVT-1, EVT-2; DM-1, DM-2, DM-13).
 *
 * Additive inside `delivery.state.v1`: fenced appends, verified post-append
 * reads, an identical replay appends nothing, and the derived graph document is
 * replaced atomically only when intent truth changes. Reads never write and the
 * derived document is never served as truth. A wrong kind, malformed payload,
 * or torn/unreadable key set is a classified `state.*` failure and never a
 * fabricated entry.
 */

import {
  CAPSULE_PAUSE_EPISODE_CAUSES,
  type CloseoutQueueRemovalData,
  type CompiledContractScope,
  type ContractConflictPayload,
  type CredentialFailureReason,
  DISPATCH_LANE_KEY_PREFIX,
  DISPATCH_LANE_SYNC_KEY_PREFIX,
  type DispatchDelay,
  type DispatchTranscriptRead,
  type HarnessKind,
  LOCAL_CALLER_PRINCIPAL,
  type OwnerHoldFact,
  PLAN_SCHEMA_VERSION,
  type PlanDocument,
  type PlanScope,
  QUEUE_DEFAULT_LEASE_TTL_MS,
  QUEUE_DEFAULT_PRIORITY,
  QUEUE_DEPENDENCY_KEY_PREFIX,
  QUEUE_DEPENDENCY_RECORD_KIND,
  QUEUE_DEPENDENCY_SCHEMA,
  QUEUE_ENTRY_KEY_PREFIX,
  QUEUE_ENTRY_RECORD_KIND,
  QUEUE_ENTRY_SCHEMA,
  QUEUE_GRAPH_DOCUMENT_NAME,
  QUEUE_INCIDENT_KEY_PREFIX,
  QUEUE_INCIDENT_RECORD_KIND,
  QUEUE_INCIDENT_SCHEMA,
  QUEUE_INCIDENT_TYPES,
  QUEUE_LEASE_KEY_PREFIX,
  QUEUE_LEASE_OPERATIONS,
  QUEUE_LEASE_RECORD_KIND,
  QUEUE_LEASE_SCHEMA,
  QUEUE_LEASE_SCOPES,
  QUEUE_MAX_DETAIL_CHARS,
  QUEUE_MAX_EDGES_PER_ENTRY,
  QUEUE_PARK_CAUSES,
  QUEUE_PARK_CONDITION_TYPES,
  QUEUE_PARK_KEY_PREFIX,
  QUEUE_PARK_PRESERVATIONS,
  QUEUE_PARK_RECORD_KIND,
  QUEUE_PARK_RECOVERY_STATES,
  QUEUE_PARK_SCHEMA,
  QUEUE_RECONCILE_MAX_ENTRIES,
  QUEUE_RECONCILE_STALE_STATES,
  QUEUE_REMOVAL_KEY_PREFIX,
  QUEUE_REMOVAL_REASONS,
  QUEUE_REMOVAL_RECORD_KIND,
  QUEUE_REMOVAL_SCHEMA,
  QUEUE_WEIGHT_CLASSES,
  type CapsuleDisclosure,
  type QueueActiveLease,
  type QueueDependencyRecord,
  type QueueEntryRecord,
  type QueueGraphDocument,
  type QueueIncidentRecord,
  type QueueLeaseRecord,
  type QueueLeaseScope,
  type QueueParkCause,
  type QueueParkCondition,
  type QueueParkRecord,
  type QueueReconcileRemoved,
  type QueueReconcileResult,
  type QueueReconcileRetained,
  type QueueRemovalReason,
  type QueueRemovalRecord,
  type QueueRemovalResult,
  type QueueTrackerRead,
  type QueueWeightClass,
  type StateAppendOutcome,
  type StateAppendRequest,
  type StateFailure,
  type StateFailureCode,
  type StateFenceHandle,
  type StateJsonValue,
  type StateReadEvidence,
  type StateRecord,
  type StateSafeLocation,
  type StateStoreIdentity,
  type StateStorePort,
} from "#contracts";
import {
  canonicalQueueRef,
  compareText,
  detectCycleForEdge,
  foldLatestDependencyRecords,
  foldLatestEntries,
  foldQueueGraph,
  mergeEdges,
  normalizeEdges,
  type QueueGraphFold,
  type QueuePresenceFacts,
  queueGraphDocument,
  queuePresenceFacts,
  queueRefPresent,
} from "../domain/queue-graph.js";

/** The bounded detail naming the source and optional reason, separate from the token. */
const ownerHoldDetail = (hold: Extract<OwnerHoldFact, { readonly active: true }>): string =>
  hold.reason === undefined
    ? `owner hold active (${hold.source})`
    : `owner hold active (${hold.source}): ${hold.reason}`;

import { evaluateContractConflict } from "../domain/contract-conflicts.js";
import { sessionActivityOf } from "../domain/dispatch-operator-view.js";
import { runObservationOf } from "../domain/dispatch-resume-observation.js";
import { isMemberRef, parseMemberRef } from "../domain/plan-members.js";
import { computePlanOverlap } from "../domain/plan-overlap.js";
import {
  budgetAdmits,
  budgetRequiredTotal,
  claimScope,
  earliestTakeoverAtIso,
  foldActiveLeases,
  isLeaseStale,
  leaseConflict,
  leaseHeartbeatAgeMs,
  makeLeaseId,
  newestOtherRefLease,
  type QueueClaimPrecondition,
  type QueueLeaseConflict,
} from "../domain/queue-lease.js";
import {
  activeParkRecords,
  clearObservedRecord,
  conditionTypeForCause,
  createParkRecord,
  defaultParkRecheckMs,
  evaluateParkPass,
  hasDuplicateActiveParks,
  latestParkRecords,
  observationGapMs,
  parkConditionExpiryMissing,
  type QueueParkContext,
  type QueueParkPass,
  recoveredRecord,
  releasedParkRecord,
} from "../domain/queue-park.js";
import type { QueueParkEvaluation } from "../domain/queue-readiness.js";
import { readDispatchLaneSyncs, readDispatchLanes } from "./dispatch-ledger.js";

export type {
  QueueGraphEdge,
  QueueGraphFold,
} from "../domain/queue-graph.js";

/** The classified read failure reasons shared with the merge ledgers. */
export type QueueReadReason = "torn" | "incompatible" | "unreadable";

/** One verified queue ledger read, or its classified failure. */
export type QueueLedgerRead<T> =
  | {
      readonly ok: true;
      readonly records: readonly T[];
      /** The store `sequence` of each record, parallel to `records` (DM-2). */
      readonly sequences: readonly number[];
      readonly latest: readonly T[];
      readonly verifiedEmpty: boolean;
      readonly evidence: StateReadEvidence;
    }
  | {
      readonly ok: false;
      readonly reason: QueueReadReason;
      readonly code: StateFailureCode;
    };

/** One queue intent refusal: storage, cycle, unobserved entry, or bad input. */
export type QueueIntentFailure =
  | {
      readonly ok: false;
      readonly kind: "state";
      readonly code: StateFailureCode;
      readonly location: StateSafeLocation;
      readonly reason: QueueReadReason;
      /** Additive on the bridge-exhausted busy failure (GH-630 AC-07). */
      readonly consequence?: "not_landed";
    }
  | {
      readonly ok: false;
      readonly kind: "queue";
      readonly code: "queue.dependency-cycle";
      readonly path: readonly string[];
    }
  | {
      readonly ok: false;
      readonly kind: "queue";
      readonly code: "queue.entry.unobserved";
      readonly ref: string;
    }
  | {
      readonly ok: false;
      readonly kind: "queue";
      readonly code: "queue.reason-missing";
      readonly ref: string;
    }
  | {
      readonly ok: false;
      readonly kind: "input";
      readonly code: "input.value.rejected";
      readonly detail: string;
    };

/** The landed intent outcome. */
export type QueueIntentOutcome = {
  readonly result: "added" | "updated" | "noop";
  readonly entry: QueueEntryRecord;
  readonly edges: readonly string[];
  readonly fold: QueueGraphFold;
  readonly graph: QueueGraphDocument;
};

export type QueueIntentResult =
  | { readonly ok: true; readonly value: QueueIntentOutcome }
  | QueueIntentFailure;

const ok = <T>(value: T): { readonly ok: true; readonly value: T } => ({ ok: true, value });

const isPlainRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0;

const hasOnlyKeys = (
  value: Readonly<Record<string, unknown>>,
  allowed: readonly string[],
): boolean => Object.keys(value).every((key) => allowed.includes(key));

const stringList = (value: unknown): value is readonly string[] =>
  Array.isArray(value) && value.every((entry) => typeof entry === "string");

const isInteger = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value);

const ENTRY_KEYS = [
  "schema",
  "ref",
  "repository",
  "repositoryRoot",
  "priority",
  "recordedAt",
  "callerPrincipal",
] as const;
const DEPENDENCY_KEYS = ["schema", "ref", "edges", "recordedAt", "callerPrincipal"] as const;
const LEASE_KEYS = [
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
] as const;
const LEASE_CAPACITY_BASIS_VALUES = ["process", "external-operation"] as const;
const LEASE_RELEASE_EVIDENCE_KINDS = [
  "confirmed-finish",
  "kernel-identity-absent",
  "service-manager-report",
  "provider-evidence",
] as const;
const LEASE_RELEASE_EVIDENCE_KEYS = [
  "kind",
  "recordedAt",
  "detail",
  "effectId",
  "evidence",
] as const;
const EFFECT_EVIDENCE_KEYS = ["key", "value"] as const;
const TAKEOVER_KEYS = [
  "previousHolder",
  "leaseId",
  "heartbeatAgeMs",
  "lastHeartbeatAt",
  "takenOverAt",
] as const;
const PARK_KEYS = [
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
  // The DM-4 peak-window episode fields (GH-294, additive): the watcher- and
  // operator-written park records carry them, so the delivered reader must
  // verify and admit them — a record without them stays valid (pre-change).
  "providerProfile",
  "until",
  "graceDeadline",
  "windowEnd",
  "stoppedAt",
  "preservation",
  "episodeId",
  "sessionRef",
  "branch",
] as const;
const INCIDENT_KEYS = ["schema", "type", "ref", "repository", "evidence", "recordedAt"] as const;
const REMOVAL_KEYS = ["schema", "ref", "reason", "recordedAt", "callerPrincipal"] as const;

const isEntryRecord = (value: unknown): value is QueueEntryRecord => {
  if (!isPlainRecord(value) || !hasOnlyKeys(value, ENTRY_KEYS)) return false;
  if (value.schema !== QUEUE_ENTRY_SCHEMA) return false;
  if (typeof value.ref !== "string" || canonicalQueueRef(value.ref) !== value.ref) return false;
  if (value.repository !== undefined && !isNonEmptyString(value.repository)) return false;
  if (value.repositoryRoot !== undefined && !isNonEmptyString(value.repositoryRoot)) return false;
  // The key and the recorded root travel together: both present or both absent.
  // A declared member entry binds the plan's member repository key only
  // (GH-310 DEC-2, DM-6); the pair-or-absent rule is unchanged for every
  // delivered ref.
  if (
    !isMemberRef(value.ref) &&
    (value.repository === undefined) !== (value.repositoryRoot === undefined)
  ) {
    return false;
  }
  if (!isInteger(value.priority) || value.priority < 0) return false;
  return isNonEmptyString(value.recordedAt);
};

const isDependencyRecord = (value: unknown): value is QueueDependencyRecord => {
  if (!isPlainRecord(value) || !hasOnlyKeys(value, DEPENDENCY_KEYS)) return false;
  if (value.schema !== QUEUE_DEPENDENCY_SCHEMA) return false;
  if (typeof value.ref !== "string" || canonicalQueueRef(value.ref) !== value.ref) return false;
  if (!stringList(value.edges) || value.edges.length > QUEUE_MAX_EDGES_PER_ENTRY) return false;
  if (new Set(value.edges).size !== value.edges.length) return false;
  if (!value.edges.every((edge) => canonicalQueueRef(edge) === edge)) return false;
  return isNonEmptyString(value.recordedAt);
};

const isTakeoverEvidence = (value: unknown): boolean =>
  isPlainRecord(value) &&
  hasOnlyKeys(value, TAKEOVER_KEYS) &&
  isNonEmptyString(value.previousHolder) &&
  isNonEmptyString(value.leaseId) &&
  isInteger(value.heartbeatAgeMs) &&
  value.heartbeatAgeMs >= 0 &&
  isNonEmptyString(value.lastHeartbeatAt) &&
  isNonEmptyString(value.takenOverAt);

const isEffectEvidence = (value: unknown): boolean =>
  isPlainRecord(value) &&
  hasOnlyKeys(value, EFFECT_EVIDENCE_KEYS) &&
  isNonEmptyString(value.key) &&
  typeof value.value === "string";

const isLeaseReleaseEvidence = (value: unknown): boolean => {
  if (!isPlainRecord(value) || !hasOnlyKeys(value, LEASE_RELEASE_EVIDENCE_KEYS)) return false;
  if (
    typeof value.kind !== "string" ||
    !(LEASE_RELEASE_EVIDENCE_KINDS as readonly string[]).includes(value.kind)
  ) {
    return false;
  }
  if (!isNonEmptyString(value.recordedAt)) return false;
  if (value.detail !== undefined && !isNonEmptyString(value.detail)) return false;
  if (value.effectId !== undefined && !isNonEmptyString(value.effectId)) return false;
  if (
    value.evidence !== undefined &&
    (!Array.isArray(value.evidence) || !value.evidence.every((entry) => isEffectEvidence(entry)))
  ) {
    return false;
  }
  return true;
};

const isLeaseRecord = (value: unknown): value is QueueLeaseRecord => {
  if (!isPlainRecord(value) || !hasOnlyKeys(value, LEASE_KEYS)) return false;
  if (value.schema !== QUEUE_LEASE_SCHEMA) return false;
  if (!isNonEmptyString(value.leaseId)) return false;
  if (
    typeof value.scope !== "string" ||
    !(QUEUE_LEASE_SCOPES as readonly string[]).includes(value.scope)
  ) {
    return false;
  }
  if (!isNonEmptyString(value.repository)) return false;
  if (!isNonEmptyString(value.holder)) return false;
  if (typeof value.ref !== "string" || canonicalQueueRef(value.ref) !== value.ref) return false;
  if (!isNonEmptyString(value.runner)) return false;
  if (
    typeof value.weightClass !== "string" ||
    !(QUEUE_WEIGHT_CLASSES as readonly string[]).includes(value.weightClass)
  ) {
    return false;
  }
  if (
    typeof value.operation !== "string" ||
    !(QUEUE_LEASE_OPERATIONS as readonly string[]).includes(value.operation)
  ) {
    return false;
  }
  if (!isNonEmptyString(value.acquiredAt) || !isNonEmptyString(value.heartbeatAt)) return false;
  if (!isInteger(value.ttlMs) || value.ttlMs <= 0) return false;
  if (!isNonEmptyString(value.recordedAt)) return false;
  if (
    value.capacityBasis !== undefined &&
    (typeof value.capacityBasis !== "string" ||
      !(LEASE_CAPACITY_BASIS_VALUES as readonly string[]).includes(value.capacityBasis))
  ) {
    return false;
  }
  if (value.effectId !== undefined && !isNonEmptyString(value.effectId)) return false;
  if (
    value.releaseEvidence !== undefined &&
    (!Array.isArray(value.releaseEvidence) ||
      !value.releaseEvidence.every((entry) => isLeaseReleaseEvidence(entry)))
  ) {
    return false;
  }
  return value.takeover === undefined || isTakeoverEvidence(value.takeover);
};

const isParkRecord = (value: unknown): value is QueueParkRecord => {
  if (!isPlainRecord(value) || !hasOnlyKeys(value, PARK_KEYS)) return false;
  if (value.schema !== QUEUE_PARK_SCHEMA) return false;
  if (typeof value.ref !== "string" || canonicalQueueRef(value.ref) !== value.ref) return false;
  if (value.repository !== undefined && !isNonEmptyString(value.repository)) return false;
  if (
    typeof value.cause !== "string" ||
    !(QUEUE_PARK_CAUSES as readonly string[]).includes(value.cause)
  ) {
    return false;
  }
  if (
    typeof value.conditionType !== "string" ||
    !(QUEUE_PARK_CONDITION_TYPES as readonly string[]).includes(value.conditionType)
  ) {
    return false;
  }
  if (!isPlainRecord(value.condition)) return false;
  if (value.condition.type !== value.conditionType) return false;
  if (value.conditionType === "provider-window" && !isNonEmptyString(value.condition.expiresAt)) {
    return false;
  }
  if (!isInteger(value.recheckMs) || value.recheckMs <= 0) return false;
  if (!isNonEmptyString(value.evaluatedAt)) return false;
  for (const key of ["clearObservedAt", "clearedAt", "recoveredAt"] as const) {
    if (value[key] !== undefined && !isNonEmptyString(value[key])) return false;
  }
  if (
    value.observationGapMs !== undefined &&
    (!isInteger(value.observationGapMs) || value.observationGapMs < 0)
  ) {
    return false;
  }
  if (
    typeof value.recoveryState !== "string" ||
    !(QUEUE_PARK_RECOVERY_STATES as readonly string[]).includes(value.recoveryState)
  ) {
    return false;
  }
  // The DM-4 episode fields: non-empty strings when present, and
  // `preservation` only ever from the closed two-member set (GH-294 DM-4,
  // LIT-P1) — a record outside it fails closed at the reader, never folds.
  for (const key of [
    "providerProfile",
    "until",
    "graceDeadline",
    "windowEnd",
    "stoppedAt",
    "episodeId",
    "sessionRef",
    "branch",
  ] as const) {
    if (value[key] !== undefined && !isNonEmptyString(value[key])) return false;
  }
  if (
    value.preservation !== undefined &&
    !(QUEUE_PARK_PRESERVATIONS as readonly string[]).includes(value.preservation as string)
  ) {
    return false;
  }
  return isNonEmptyString(value.recordedAt);
};

const isIncidentEvidence = (value: unknown): boolean =>
  isPlainRecord(value) && isNonEmptyString(value.key) && isNonEmptyString(value.value);

const isIncidentRecord = (value: unknown): value is QueueIncidentRecord => {
  if (!isPlainRecord(value) || !hasOnlyKeys(value, INCIDENT_KEYS)) return false;
  if (value.schema !== QUEUE_INCIDENT_SCHEMA) return false;
  if (
    typeof value.type !== "string" ||
    !(QUEUE_INCIDENT_TYPES as readonly string[]).includes(value.type)
  ) {
    return false;
  }
  if (value.ref !== undefined && !isNonEmptyString(value.ref)) return false;
  if (value.repository !== undefined && !isNonEmptyString(value.repository)) return false;
  if (!Array.isArray(value.evidence) || value.evidence.length === 0) return false;
  if (!value.evidence.every(isIncidentEvidence)) return false;
  return isNonEmptyString(value.recordedAt);
};

const isRemovalRecord = (value: unknown): value is QueueRemovalRecord => {
  if (!isPlainRecord(value) || !hasOnlyKeys(value, REMOVAL_KEYS)) return false;
  if (value.schema !== QUEUE_REMOVAL_SCHEMA) return false;
  if (typeof value.ref !== "string" || canonicalQueueRef(value.ref) !== value.ref) return false;
  if (
    typeof value.reason !== "string" ||
    !(QUEUE_REMOVAL_REASONS as readonly string[]).includes(value.reason)
  ) {
    return false;
  }
  return isNonEmptyString(value.recordedAt);
};

/** The declared store-scoped key for one entry history. */
export const queueEntryRecordKey = (ref: string): string =>
  `${QUEUE_ENTRY_KEY_PREFIX}${canonicalQueueRef(ref) ?? ref}`;

/** The declared store-scoped key for one dependency history. */
export const queueDependencyRecordKey = (ref: string): string =>
  `${QUEUE_DEPENDENCY_KEY_PREFIX}${canonicalQueueRef(ref) ?? ref}`;

/** The declared store-scoped key for one repository lease history. */
export const queueLeaseRecordKey = (repository: string): string =>
  `${QUEUE_LEASE_KEY_PREFIX}${repository}`;

/**
 * The declared store-scoped key for one lane lease history (GH-412 DM-1): the
 * delivered `queue.leases:` prefix joined to the repository and the work item
 * with `#`, so the claim's prefix classification never changes and two lanes of
 * one repository never share an append target. `queueLeaseRecordKey` stays the
 * `repo-exclusive` key the operator `queue claim` and the daemon keep using.
 */
export const queueLaneLeaseRecordKey = (repository: string, ref: string): string =>
  `${QUEUE_LEASE_KEY_PREFIX}${repository}#${ref}`;

/** The declared store-scoped key for one entry park history. */
export const queueParkRecordKey = (ref: string): string =>
  `${QUEUE_PARK_KEY_PREFIX}${canonicalQueueRef(ref) ?? ref}`;

/** The declared store-scoped key for one incident history. */
export const queueIncidentRecordKey = (identity: string): string =>
  `${QUEUE_INCIDENT_KEY_PREFIX}${identity}`;

/** The declared store-scoped key for one ref's removal history (GH-292 DM-1). */
export const queueRemovalRecordKey = (ref: string): string =>
  `${QUEUE_REMOVAL_KEY_PREFIX}${canonicalQueueRef(ref) ?? ref}`;

/** The removal-ledger record spec shared by the read seams. */
const REMOVAL_SPEC = {
  prefix: QUEUE_REMOVAL_KEY_PREFIX,
  kind: QUEUE_REMOVAL_RECORD_KIND,
  schema: QUEUE_REMOVAL_SCHEMA,
  isRecord: isRemovalRecord,
} as const;

/** The entry-ledger record spec shared by the read seams. */
const ENTRY_SPEC = {
  prefix: QUEUE_ENTRY_KEY_PREFIX,
  kind: QUEUE_ENTRY_RECORD_KIND,
  schema: QUEUE_ENTRY_SCHEMA,
  isRecord: isEntryRecord,
} as const;

/** The dependency-ledger record spec shared by the read seams. */
const DEPENDENCY_SPEC = {
  prefix: QUEUE_DEPENDENCY_KEY_PREFIX,
  kind: QUEUE_DEPENDENCY_RECORD_KIND,
  schema: QUEUE_DEPENDENCY_SCHEMA,
  isRecord: isDependencyRecord,
} as const;

/** The lease-ledger record spec shared by the read seams. */
const LEASE_SPEC = {
  prefix: QUEUE_LEASE_KEY_PREFIX,
  kind: QUEUE_LEASE_RECORD_KIND,
  schema: QUEUE_LEASE_SCHEMA,
  isRecord: isLeaseRecord,
} as const;

/** The park-ledger record spec shared by the read seams. */
const PARK_SPEC = {
  prefix: QUEUE_PARK_KEY_PREFIX,
  kind: QUEUE_PARK_RECORD_KIND,
  schema: QUEUE_PARK_SCHEMA,
  isRecord: isParkRecord,
} as const;

/** The success variant of a verified ledger read (records plus sequences). */
type VerifiedLedgerRead<T> = Extract<QueueLedgerRead<T>, { readonly ok: true }>;

/**
 * The presence facts over the two presence-bearing ledgers (DM-2): latest entry
 * append and latest removal append per canonical ref, from one shared snapshot
 * when a view is supplied or from two verified reads otherwise.
 */
const presenceFacts = (
  entries: VerifiedLedgerRead<QueueEntryRecord>,
  removals: VerifiedLedgerRead<QueueRemovalRecord>,
): QueuePresenceFacts =>
  queuePresenceFacts(
    entries.records.map((record, index) => ({
      ref: record.ref,
      sequence: entries.sequences[index] ?? 0,
    })),
    removals.records.map((record, index) => ({
      ref: record.ref,
      sequence: removals.sequences[index] ?? 0,
    })),
  );

/**
 * The one snapshot read shared by the entry read and the fold (NFR-3,
 * review-iter-1 F-2): the entry and removal ledgers are classified from the
 * same verified snapshot, so the fold reuses the removals it already
 * classified instead of scanning the ledger a second time.
 */
type QueueEntriesAndRemovals =
  | {
      readonly ok: true;
      readonly entries: VerifiedLedgerRead<QueueEntryRecord>;
      readonly removals: VerifiedLedgerRead<QueueRemovalRecord>;
    }
  | {
      readonly ok: false;
      readonly reason: QueueReadReason;
      readonly code: StateFailureCode;
    };

const entriesAndRemovalsFromSnapshot = (snapshot: VerifiedSnapshot): QueueEntriesAndRemovals => {
  const read = classifyRecords(snapshot, ENTRY_SPEC);
  if (!read.ok) return read;
  const removals = classifyRecords(snapshot, REMOVAL_SPEC);
  if (!removals.ok) return removals;
  if (removals.records.length === 0) {
    return { ok: true, entries: { ...read, latest: foldLatestEntries(read.records) }, removals };
  }
  const facts = presenceFacts(read, removals);
  const present = read.records.filter((record) => {
    const ref = canonicalQueueRef(record.ref);
    return ref !== undefined && queueRefPresent(facts, ref);
  });
  return {
    ok: true,
    entries: { ...read, records: present, latest: foldLatestEntries(present) },
    removals,
  };
};

const readQueueEntriesAndRemovals = (
  store: StateStorePort,
  view?: readonly StateRecord[],
): QueueEntriesAndRemovals => entriesAndRemovalsFromSnapshot(verifiedSnapshot(store, view));

/**
 * Read every verified queue entry record, oldest first, with the presence rule
 * applied (GH-292 DM-2): a ref whose latest removal append is later than its
 * latest entry append contributes no record and no latest projection, so every
 * consumer of this read — the lane fold, the snapshot topic, the scheduler key
 * resolution — observes the entry as absent. A store with no removal records
 * reads exactly as before, in exactly one whole-store read: both ledgers are
 * classified from the same verified snapshot, and a supplied ledger view is
 * shared the same way.
 */
export const readQueueEntries = (
  store: StateStorePort,
  view?: readonly StateRecord[],
): QueueLedgerRead<QueueEntryRecord> => {
  const read = readQueueEntriesAndRemovals(store, view);
  return read.ok ? read.entries : read;
};

/** Read every verified queue removal record, oldest first (GH-292 DM-1). */
export const readQueueRemovals = (store: StateStorePort): QueueLedgerRead<QueueRemovalRecord> =>
  readRecords(store, REMOVAL_SPEC);

/** The derived graph document's path in the store layout (tests and diagnostics). */
export const queueGraphDocumentPath = (identity: StateStoreIdentity): string =>
  `${identity.stateDirectory}/documents.${encodeURIComponent(identity.workspaceId)}/${QUEUE_GRAPH_DOCUMENT_NAME}`;

const reasonFor = (code: StateFailureCode): QueueReadReason => {
  if (code === "state.schema.mismatch") return "incompatible";
  if (code === "state.store.torn" || code === "state.keys.missing") return "torn";
  return "unreadable";
};

const stateFailureOf = (error: StateFailure): QueueIntentFailure => ({
  ok: false,
  kind: "state",
  code: error.code,
  location: error.location,
  reason: reasonFor(error.code),
});

type RecordSpec<T> = {
  readonly prefix: string;
  readonly kind: string;
  readonly schema: string;
  readonly isRecord: (value: unknown) => value is T;
};

type VerifiedSnapshot =
  | {
      readonly ok: true;
      readonly value: {
        readonly records: readonly StateRecord[];
        readonly evidence: StateReadEvidence;
      };
    }
  | {
      readonly ok: false;
      readonly error: StateFailure;
    };

/** One whole-store read (or a supplied view) every ledger classification shares. */
const verifiedSnapshot = (
  store: StateStorePort,
  view?: readonly StateRecord[],
): VerifiedSnapshot =>
  view === undefined
    ? store.readRecords("queue.")
    : {
        ok: true,
        value: {
          records: view,
          evidence: {
            storePath: store.identity.stateDirectory,
            verification: [],
            verifiedEmpty: view.length === 0,
            recordCount: view.length,
          },
        },
      };

const classifyRecords = <T>(
  snapshot: VerifiedSnapshot,
  spec: RecordSpec<T>,
): QueueLedgerRead<T> => {
  if (!snapshot.ok) {
    return {
      ok: false,
      reason: reasonFor(snapshot.error.code),
      code: snapshot.error.code,
    };
  }
  const records: T[] = [];
  const sequences: number[] = [];
  for (const ledgerRecord of snapshot.value.records) {
    if (!ledgerRecord.key.startsWith(spec.prefix)) continue;
    if (ledgerRecord.kind !== spec.kind) {
      return { ok: false, reason: "torn", code: "state.store.torn" };
    }
    const payload = ledgerRecord.payload;
    if (!isPlainRecord(payload)) {
      return { ok: false, reason: "torn", code: "state.store.torn" };
    }
    if (payload.schema !== spec.schema) {
      return { ok: false, reason: "incompatible", code: "state.schema.mismatch" };
    }
    if (!spec.isRecord(payload)) {
      return { ok: false, reason: "torn", code: "state.store.torn" };
    }
    records.push(payload);
    sequences.push(ledgerRecord.sequence);
  }
  return {
    ok: true,
    records,
    sequences,
    latest: records,
    verifiedEmpty: records.length === 0,
    evidence: snapshot.value.evidence,
  };
};

const readRecords = <T>(
  store: StateStorePort,
  spec: RecordSpec<T>,
  view?: readonly StateRecord[],
): QueueLedgerRead<T> => classifyRecords(verifiedSnapshot(store, view), spec);

/** The declared bridge fence-acquisition bound (GH-630 AC-07, internal). */
const QUEUE_TAIL_BRIDGE_MAX_ATTEMPTS = 3;

/** Wrap managed raw records as the shared verified-snapshot shape. */
const snapshotOfRaw = (
  raw: readonly StateRecord[],
  evidence: StateReadEvidence,
): VerifiedSnapshot => ({ ok: true, value: { records: raw, evidence } });

/** Build the queue graph fold from one already-verified raw snapshot. */
const foldFromVerifiedSnapshot = (
  snapshot: VerifiedSnapshot,
  locationPath: string,
): { readonly ok: true; readonly value: QueueGraphFold } | QueueIntentFailure => {
  if (!snapshot.ok) {
    return {
      ok: false,
      kind: "state",
      code: snapshot.error.code,
      location: snapshot.error.location,
      reason: reasonFor(snapshot.error.code),
    };
  }
  const entriesRead = entriesAndRemovalsFromSnapshot(snapshot);
  if (!entriesRead.ok) {
    return {
      ok: false,
      kind: "state",
      code: entriesRead.code,
      location: { path: locationPath },
      reason: entriesRead.reason,
    };
  }
  const dependencies = classifyRecords(snapshot, DEPENDENCY_SPEC);
  if (!dependencies.ok) {
    return {
      ok: false,
      kind: "state",
      code: dependencies.code,
      location: { path: locationPath },
      reason: dependencies.reason,
    };
  }
  return ok(
    foldQueueGraph(
      entriesRead.entries.records,
      dependencies.records,
      presenceFacts(entriesRead.entries, entriesRead.removals),
    ),
  );
};

/** Tolerant active-lease read over one already-verified raw snapshot. */
const activeLeasesTolerantFromSnapshot = (
  snapshot: VerifiedSnapshot,
  nowMs: number,
  repository: string,
  ref: string,
  refuseOwnMalformed: boolean,
): QueueActiveLeaseRead | { readonly ok: false; readonly ownRecord: string } => {
  if (!snapshot.ok) {
    return {
      ok: false,
      reason: reasonFor(snapshot.error.code),
      code: snapshot.error.code,
    };
  }
  const records: QueueLeaseRecord[] = [];
  const ownKey = queueLaneLeaseRecordKey(repository, ref);
  for (const ledgerRecord of snapshot.value.records) {
    if (!ledgerRecord.key.startsWith(QUEUE_LEASE_KEY_PREFIX)) continue;
    const payload = ledgerRecord.payload;
    if (
      ledgerRecord.kind === QUEUE_LEASE_RECORD_KIND &&
      isPlainRecord(payload) &&
      payload.schema === QUEUE_LEASE_SCHEMA &&
      isLeaseRecord(payload)
    ) {
      records.push(payload);
      continue;
    }
    if (refuseOwnMalformed && ledgerRecord.key === ownKey) {
      return { ok: false, ownRecord: ownKey };
    }
  }
  const active = foldActiveLeases(records, nowMs);
  if (active === undefined) {
    return { ok: false, reason: "torn", code: "state.store.torn" };
  }
  return { ok: true, records, active, evidence: snapshot.value.evidence };
};

/** Active-lease read over one already-verified raw snapshot. */
const activeLeasesFromVerifiedSnapshot = (
  snapshot: VerifiedSnapshot,
  nowMs: number,
  resuming?: { readonly repository: string; readonly ref: string },
): QueueActiveLeaseRead => {
  if (resuming !== undefined) {
    const tolerant = activeLeasesTolerantFromSnapshot(
      snapshot,
      nowMs,
      resuming.repository,
      resuming.ref,
      false,
    );
    if (tolerant.ok) return tolerant;
    if ("ownRecord" in tolerant) {
      return { ok: false, reason: "torn", code: "state.store.torn" };
    }
    return tolerant;
  }
  const read = classifyRecords(snapshot, LEASE_SPEC);
  if (!read.ok) return { ok: false, reason: read.reason, code: read.code };
  const active = foldActiveLeases(read.records, nowMs);
  if (active === undefined) {
    return { ok: false, reason: "torn", code: "state.store.torn" };
  }
  return { ok: true, records: read.records, active, evidence: read.evidence };
};

/* --------------------- bounded fenced read bridge (GH-630) ----------------- */

type QueueFenceSnapshot = {
  readonly raw: readonly StateRecord[];
  readonly lastSequence: number;
  readonly evidence: StateReadEvidence;
};

type QueueFenceSnapshotRead =
  | { readonly ok: true; readonly value: QueueFenceSnapshot }
  | { readonly ok: false; readonly error: StateFailure };

/** Whole-ledger pre-fence queue snapshot; `recordCount` is the ledger last sequence G. */
const readQueueFenceSnapshot = (store: StateStorePort): QueueFenceSnapshotRead => {
  const read = store.readRecords("queue.");
  if (!read.ok) return { ok: false, error: read.error };
  return {
    ok: true,
    value: {
      raw: read.value.records,
      lastSequence: read.value.evidence.recordCount,
      evidence: read.value.evidence,
    },
  };
};

const readPrefixSnapshot = (
  store: StateStorePort,
  prefix: string,
):
  | { readonly ok: true; readonly records: readonly StateRecord[] }
  | { readonly ok: false; readonly error: StateFailure } => {
  const read = store.readRecords(prefix);
  if (!read.ok) return { ok: false, error: read.error };
  return { ok: true, records: read.value.records };
};

type TailTracker = {
  aligned: boolean;
  anyTailRecords: boolean;
  tailReads: number;
  allEmptyVerified: boolean;
  failed: boolean;
};

type QueueReconciliation =
  | {
      readonly ok: true;
      readonly raw: readonly StateRecord[];
      readonly evidence: StateReadEvidence;
    }
  | { readonly ok: false; readonly error: StateFailure };

type QueueFenceScope = {
  readonly store: StateStorePort;
  readonly lastSequence: number;
  readonly snapshotRaw: readonly StateRecord[];
  readonly tracker: TailTracker;
  queue: QueueReconciliation | undefined;
  currentRaw: readonly StateRecord[] | undefined;
  currentEvidence: StateReadEvidence | undefined;
};

const createFenceScope = (
  store: StateStorePort,
  snapshot: QueueFenceSnapshot,
): QueueFenceScope => ({
  store,
  lastSequence: snapshot.lastSequence,
  snapshotRaw: snapshot.raw,
  tracker: {
    aligned: false,
    anyTailRecords: false,
    tailReads: 0,
    allEmptyVerified: true,
    failed: false,
  },
  queue: undefined,
  currentRaw: undefined,
  currentEvidence: undefined,
});

const observeTail = (
  tracker: TailTracker,
  records: readonly StateRecord[],
  lastSequence: number,
  evidence?: StateReadEvidence,
): void => {
  tracker.tailReads += 1;
  if (records.length === 0) {
    // An empty tail bridges (branch b) only when the reader verified the
    // empty window: the dispatch-family observer does not receive evidence,
    // and its successful reader already carries the verified-empty contract.
    if (evidence !== undefined && (!evidence.verifiedEmpty || evidence.recordCount !== 0)) {
      tracker.allEmptyVerified = false;
    }
    return;
  }
  tracker.anyTailRecords = true;
  let minimum = Number.POSITIVE_INFINITY;
  for (const record of records) {
    if (record.sequence < minimum) minimum = record.sequence;
  }
  if (minimum <= lastSequence + 1) tracker.aligned = true;
};

const mergeSnapshotAndTail = (
  snapshot: readonly StateRecord[],
  tail: readonly StateRecord[],
  lastSequence: number,
): readonly StateRecord[] => {
  const seen = new Set<number>();
  const merged: StateRecord[] = [];
  for (const record of snapshot) {
    if (seen.has(record.sequence)) continue;
    seen.add(record.sequence);
    merged.push(record);
  }
  for (const record of tail) {
    if (record.sequence <= lastSequence || seen.has(record.sequence)) continue;
    seen.add(record.sequence);
    merged.push(record);
  }
  merged.sort((left, right) => left.sequence - right.sequence);
  return merged;
};

const scopeEnsureQueue = (scope: QueueFenceScope): QueueReconciliation => {
  if (scope.queue !== undefined) return scope.queue;
  const reader = scope.store.readRecentRecords;
  if (reader === undefined) {
    const error: StateFailure = {
      kind: "state",
      code: "state.store.unknown",
      consequence: "not_landed",
      location: { path: scope.store.identity.stateDirectory },
    };
    scope.queue = { ok: false, error };
    return scope.queue;
  }
  const read = reader.call(scope.store, "queue.");
  if (!read.ok) {
    scope.tracker.failed = true;
    scope.queue = { ok: false, error: read.error };
    return scope.queue;
  }
  observeTail(scope.tracker, read.value.records, scope.lastSequence, read.value.evidence);
  const raw = mergeSnapshotAndTail(scope.snapshotRaw, read.value.records, scope.lastSequence);
  scope.currentRaw = raw;
  scope.currentEvidence = read.value.evidence;
  scope.queue = { ok: true, raw, evidence: read.value.evidence };
  return scope.queue;
};

const tailBridged = (scope: QueueFenceScope): boolean =>
  !scope.tracker.failed &&
  (scope.tracker.aligned ||
    (scope.tracker.tailReads > 0 &&
      !scope.tracker.anyTailRecords &&
      scope.tracker.allEmptyVerified));

const scopeSnapshotView = (
  scope: QueueFenceScope,
  queue: QueueReconciliation,
): VerifiedSnapshot => {
  if (!queue.ok) return { ok: false, error: queue.error };
  return snapshotOfRaw(scope.currentRaw ?? queue.raw, scope.currentEvidence ?? queue.evidence);
};

const currentScopeRaw = (
  scope: QueueFenceScope,
  queue: QueueReconciliation,
):
  | { readonly ok: true; readonly records: readonly StateRecord[] }
  | { readonly ok: false; readonly error: StateFailure } => {
  if (!queue.ok) return { ok: false, error: queue.error };
  return { ok: true, records: scope.currentRaw ?? queue.raw };
};

const makeRecentLedgerOption = (scope: QueueFenceScope, snapshot: readonly StateRecord[]) => ({
  snapshot,
  lastSequence: scope.lastSequence,
  observeTail: (records: readonly StateRecord[]) =>
    observeTail(scope.tracker, records, scope.lastSequence),
  observeFailure: () => {
    scope.tracker.failed = true;
  },
});

type BridgeAttempt<T> =
  | { readonly kind: "retry-bridge" }
  | { readonly kind: "result"; readonly value: T };

const retryBridge = <T>(): BridgeAttempt<T> => ({ kind: "retry-bridge" });
const bridgeResult = <T>(value: T): BridgeAttempt<T> => ({ kind: "result", value });

/**
 * Run one operation that owns its root fence: each attempt refreshes the
 * pre-fence snapshot, reconciles live queue state from the bounded recent tail
 * under the fence, and retries only on an unbridged tail up to the declared
 * bridge bound. Caller-held seams never enter this loop.
 */
const runBoundedQueueFence = <T, P = undefined>(input: {
  readonly store: StateStorePort;
  readonly fenceToken: string;
  readonly prepare: () =>
    | { readonly ok: true; readonly snapshot: QueueFenceSnapshot; readonly extra: P }
    | { readonly ok: false; readonly outcome: T };
  readonly onAcquireFailure: (error: StateFailure) => T;
  readonly body: (
    handle: StateFenceHandle,
    scope: QueueFenceScope,
    snapshot: QueueFenceSnapshot,
    extra: P,
  ) => BridgeAttempt<T>;
}): { readonly exhausted: true } | { readonly exhausted: false; readonly outcome: T } => {
  for (let attempt = 1; attempt <= QUEUE_TAIL_BRIDGE_MAX_ATTEMPTS; attempt += 1) {
    const prepared = input.prepare();
    if (!prepared.ok) return { exhausted: false, outcome: prepared.outcome };
    const scope = createFenceScope(input.store, prepared.snapshot);
    const acquired = input.store.acquireFence(input.fenceToken);
    if (!acquired.ok) {
      return { exhausted: false, outcome: input.onAcquireFailure(acquired.error) };
    }
    let attemptOutcome: BridgeAttempt<T>;
    try {
      attemptOutcome = input.body(acquired.value.handle, scope, prepared.snapshot, prepared.extra);
    } finally {
      input.store.releaseFence(acquired.value.handle);
    }
    if (attemptOutcome.kind === "retry-bridge") continue;
    return { exhausted: false, outcome: attemptOutcome.value };
  }
  return { exhausted: true };
};

type QueueStateIntentFailure = Extract<QueueIntentFailure, { readonly kind: "state" }>;

const bridgeExhaustedFailure = (
  store: StateStorePort,
): QueueStateIntentFailure & { readonly consequence: "not_landed" } => ({
  ok: false,
  kind: "state",
  code: "state.lock.busy",
  consequence: "not_landed",
  location: {
    path: store.identity.stateDirectory,
    attempts: QUEUE_TAIL_BRIDGE_MAX_ATTEMPTS,
    bound: QUEUE_TAIL_BRIDGE_MAX_ATTEMPTS,
  },
  reason: "unreadable",
});

const intentReadFailure = (store: StateStorePort, error: StateFailure): QueueIntentFailure => ({
  ok: false,
  kind: "state",
  code: error.code,
  location: { path: store.identity.stateDirectory },
  reason: reasonFor(error.code),
});

const queueReadFailure = (
  store: StateStorePort,
  read: { readonly code: StateFailureCode },
): QueueIntentFailure => ({
  ok: false,
  kind: "state",
  code: read.code,
  location: { path: store.identity.stateDirectory },
  reason: reasonFor(read.code),
});

const maxQueueSequence = (records: readonly StateRecord[]): number => {
  let max = 0;
  for (const record of records) {
    if (record.sequence > max) max = record.sequence;
  }
  return max;
};

const tornAppendFailure = (
  store: StateStorePort,
  record: number,
  evidencePath?: string,
): QueueIntentFailure => ({
  ok: false,
  kind: "state",
  code: "state.store.torn",
  location: {
    path: evidencePath ?? store.identity.stateDirectory,
    record,
  },
  reason: "torn",
});

const checkAppendedRecords = (
  store: StateStorePort,
  records: readonly StateRecord[],
  beforeMax: number,
  appended: readonly StateAppendOutcome[],
  expected: readonly { readonly kind: string; readonly recordKey: string }[],
  evidencePath?: string,
): QueueIntentFailure | undefined => {
  const appendedSequences = new Set(appended.map((outcome) => outcome.sequence));
  for (const [index, outcome] of appended.entries()) {
    const spec = expected[index];
    if (spec === undefined) continue;
    const landed = records.some(
      (record) =>
        record.sequence === outcome.sequence &&
        record.kind === spec.kind &&
        record.key === spec.recordKey,
    );
    if (!landed) return tornAppendFailure(store, outcome.sequence, evidencePath);
  }
  for (const record of records) {
    if (record.sequence > beforeMax && !appendedSequences.has(record.sequence)) {
      return tornAppendFailure(store, record.sequence, evidencePath);
    }
  }
  return undefined;
};

const applySyntheticAppends = (
  scope: QueueFenceScope,
  before: readonly StateRecord[],
  appended: readonly StateAppendOutcome[],
  appends: readonly StateAppendRequest[],
): void => {
  const extra: StateRecord[] = [];
  for (const [index, outcome] of appended.entries()) {
    const request = appends[index];
    if (request === undefined) continue;
    extra.push({
      schemaVersion: scope.store.identity.schemaVersion,
      kind: request.kind,
      key: request.recordKey,
      sequence: outcome.sequence,
      checksum: outcome.checksum,
      payload: request.payload,
    });
  }
  scope.currentRaw = [...before, ...extra].sort((left, right) => left.sequence - right.sequence);
};

const verifyQueueAppendsBounded = (
  store: StateStorePort,
  scope: QueueFenceScope,
  before: readonly StateRecord[],
  appended: readonly StateAppendOutcome[],
  expected: readonly { readonly kind: string; readonly recordKey: string }[],
  appends: readonly StateAppendRequest[],
): QueueIntentFailure | undefined => {
  const reader = store.readRecentRecords;
  if (reader === undefined) {
    const after = store.readRecords("queue.");
    if (!after.ok) return stateFailureOf(after.error);
    return checkAppendedRecords(
      store,
      after.value.records,
      maxQueueSequence(before),
      appended,
      expected,
      after.value.evidence.storePath,
    );
  }
  const after = reader.call(store, "queue.");
  if (!after.ok) return stateFailureOf(after.error);
  const failure = checkAppendedRecords(
    store,
    after.value.records,
    maxQueueSequence(before),
    appended,
    expected,
    after.value.evidence.storePath,
  );
  if (failure !== undefined) return failure;
  applySyntheticAppends(scope, before, appended, appends);
  scope.currentEvidence = after.value.evidence;
  return undefined;
};

/** Read every verified queue dependency record, oldest first (latest folded). */
export const readQueueDependencies = (
  store: StateStorePort,
): QueueLedgerRead<QueueDependencyRecord> => {
  const read = readRecords(store, DEPENDENCY_SPEC);
  if (!read.ok) return read;
  const latest = [...foldLatestDependencyRecords(read.records).values()].sort((left, right) =>
    left.ref < right.ref ? -1 : left.ref > right.ref ? 1 : 0,
  );
  return { ...read, latest };
};

/**
 * Classify the lease ledger while tolerating a malformed per-lane record
 * (`queue.leases:<repository>#<ref>`): GH-585 attributes an unreadable
 * per-lane lease record to its lane instead of tearing the whole public
 * history read, so a resuming sibling's verified lease remains observable.
 * Malformed records outside the per-lane key shape keep the strict fail-closed
 * classification.
 */
const readQueueLeasesTolerantOfLaneRecords = (
  store: StateStorePort,
): QueueLedgerRead<QueueLeaseRecord> => {
  const snapshot = verifiedSnapshot(store);
  if (!snapshot.ok) {
    return {
      ok: false,
      reason: reasonFor(snapshot.error.code),
      code: snapshot.error.code,
    };
  }
  const records: QueueLeaseRecord[] = [];
  const sequences: number[] = [];
  for (const ledgerRecord of snapshot.value.records) {
    if (!ledgerRecord.key.startsWith(LEASE_SPEC.prefix)) continue;
    const payload = ledgerRecord.payload;
    if (
      ledgerRecord.kind === LEASE_SPEC.kind &&
      isPlainRecord(payload) &&
      payload.schema === LEASE_SPEC.schema &&
      LEASE_SPEC.isRecord(payload)
    ) {
      records.push(payload);
      sequences.push(ledgerRecord.sequence);
      continue;
    }
    const suffix = ledgerRecord.key.slice(LEASE_SPEC.prefix.length);
    const separator = suffix.lastIndexOf("#");
    const laneRef = separator >= 0 ? suffix.slice(separator + 1) : undefined;
    if (laneRef !== undefined && canonicalQueueRef(laneRef) === laneRef) continue;
    if (ledgerRecord.kind !== LEASE_SPEC.kind) {
      return { ok: false, reason: "torn", code: "state.store.torn" };
    }
    if (!isPlainRecord(payload)) {
      return { ok: false, reason: "torn", code: "state.store.torn" };
    }
    if (payload.schema !== LEASE_SPEC.schema) {
      return { ok: false, reason: "incompatible", code: "state.schema.mismatch" };
    }
    return { ok: false, reason: "torn", code: "state.store.torn" };
  }
  return {
    ok: true,
    records,
    sequences,
    latest: records,
    verifiedEmpty: records.length === 0,
    evidence: snapshot.value.evidence,
  };
};

/** Read every verified queue lease operation record, oldest first. */
export const readQueueLeases = (store: StateStorePort): QueueLedgerRead<QueueLeaseRecord> =>
  readQueueLeasesTolerantOfLaneRecords(store);

/** Read every verified queue park record, oldest first. */
const parksFromVerifiedSnapshot = (
  snapshot: VerifiedSnapshot,
): QueueLedgerRead<QueueParkRecord> => {
  const read = classifyRecords(snapshot, PARK_SPEC);
  if (!read.ok) return read;
  // At most one active park exists per entry. Two concurrently active `parked`
  // records are an Appendix D invariant violation and fail closed rather than
  // letting latest-record-wins fabricate a single park.
  if (hasDuplicateActiveParks(read.records)) {
    return { ok: false, reason: "torn", code: "state.store.torn" };
  }
  return read;
};

export const readQueueParks = (store: StateStorePort): QueueLedgerRead<QueueParkRecord> =>
  parksFromVerifiedSnapshot(verifiedSnapshot(store));

/** Read every verified queue incident record, oldest first. */
export const readQueueIncidents = (store: StateStorePort): QueueLedgerRead<QueueIncidentRecord> =>
  readRecords(store, {
    prefix: QUEUE_INCIDENT_KEY_PREFIX,
    kind: QUEUE_INCIDENT_RECORD_KIND,
    schema: QUEUE_INCIDENT_SCHEMA,
    isRecord: isIncidentRecord,
  });

/** The verified intent fold consumed by intent mutations and later phases. */
export const readQueueFold = (
  store: StateStorePort,
): { readonly ok: true; readonly value: QueueGraphFold } | QueueIntentFailure => {
  const entriesRead = readQueueEntriesAndRemovals(store);
  if (!entriesRead.ok) {
    return {
      ok: false,
      kind: "state",
      code: entriesRead.code,
      location: { path: store.identity.stateDirectory },
      reason: entriesRead.reason,
    };
  }
  const entries = entriesRead.entries;
  const dependencies = readQueueDependencies(store);
  if (!dependencies.ok) {
    return {
      ok: false,
      kind: "state",
      code: dependencies.code,
      location: { path: store.identity.stateDirectory },
      reason: dependencies.reason,
    };
  }
  return ok(
    foldQueueGraph(
      entries.records,
      dependencies.records,
      presenceFacts(entries, entriesRead.removals),
    ),
  );
};

const entryOf = (fold: QueueGraphFold, ref: string): QueueEntryRecord | undefined =>
  fold.entryRecords.find((entry) => entry.ref === ref);

const edgesOf = (fold: QueueGraphFold, ref: string): readonly string[] =>
  fold.entries.find((entry) => entry.ref === ref)?.edges ?? [];

const cycleFailure = (path: readonly string[]): QueueIntentFailure => ({
  ok: false,
  kind: "queue",
  code: "queue.dependency-cycle",
  path,
});

const cycleFor = (
  fold: QueueGraphFold,
  consumer: string,
  producers: readonly string[],
): readonly string[] | undefined => {
  for (const producer of producers) {
    const path = detectCycleForEdge(fold.edges, consumer, producer);
    if (path !== undefined) return path;
  }
  return undefined;
};

const intentOutcome = (
  result: "added" | "updated" | "noop",
  record: QueueEntryRecord,
  edges: readonly string[],
  fold: QueueGraphFold,
): QueueIntentResult =>
  ok({
    result,
    entry: record,
    edges,
    fold,
    graph: queueGraphDocument(fold),
  });

type DesiredEntry = {
  readonly record: QueueEntryRecord;
  readonly edges: readonly string[];
  readonly existed: boolean;
  readonly entryChanged: boolean;
  readonly edgesChanged: boolean;
};

type DesiredEntryResult = { readonly ok: true; readonly value: DesiredEntry } | QueueIntentFailure;

const desiredEntry = (
  fold: QueueGraphFold,
  request: {
    readonly ref: string;
    readonly repository?: string;
    readonly repositoryRoot?: string;
    readonly priority?: number;
    readonly addEdges?: readonly string[];
    readonly recordedAt: string;
  },
): DesiredEntryResult => {
  const ref = canonicalQueueRef(request.ref);
  if (ref === undefined) {
    return {
      ok: false,
      kind: "input",
      code: "input.value.rejected",
      detail: `ref ${request.ref} is not a canonical work-item ref`,
    };
  }
  const current = entryOf(fold, ref);
  const repository = request.repository ?? current?.repository;
  const repositoryRoot = request.repositoryRoot ?? current?.repositoryRoot;
  // A declared member entry binds the member repository key only (GH-310
  // DEC-2, DM-6): the plan carries the member `cloneKey`, never that member's
  // checkout root, and the delivered root is the declaring checkout's own. The
  // pair-or-absent rule is unchanged for every delivered ref.
  if (!isMemberRef(ref) && (repository === undefined) !== (repositoryRoot === undefined)) {
    return {
      ok: false,
      kind: "input",
      code: "input.value.rejected",
      detail: "repository key and recorded root must be present together",
    };
  }
  const priority = request.priority ?? current?.priority ?? QUEUE_DEFAULT_PRIORITY;
  if (!Number.isInteger(priority) || priority < 0) {
    return {
      ok: false,
      kind: "input",
      code: "input.value.rejected",
      detail: "priority must be a non-negative integer",
    };
  }
  const added = (request.addEdges ?? []).map((edge) => {
    const canonical = canonicalQueueRef(edge);
    return canonical ?? edge;
  });
  const mergedRaw = new Set([...edgesOf(fold, ref), ...added]);
  if (mergedRaw.size > QUEUE_MAX_EDGES_PER_ENTRY) {
    return {
      ok: false,
      kind: "input",
      code: "input.value.rejected",
      detail: `an entry may declare at most ${QUEUE_MAX_EDGES_PER_ENTRY} edges`,
    };
  }
  const edges = mergeEdges([...mergedRaw], []);
  const record: QueueEntryRecord = {
    schema: QUEUE_ENTRY_SCHEMA,
    ref,
    ...(repository === undefined ? {} : { repository }),
    ...(repositoryRoot === undefined ? {} : { repositoryRoot }),
    priority,
    recordedAt: request.recordedAt,
    callerPrincipal: LOCAL_CALLER_PRINCIPAL,
  };
  const entryChanged =
    current === undefined ||
    current.repository !== record.repository ||
    current.repositoryRoot !== record.repositoryRoot ||
    current.priority !== record.priority;
  const currentEdges = edgesOf(fold, ref);
  const edgesChanged =
    edges.length !== currentEdges.length || edges.some((edge) => !currentEdges.includes(edge));
  return {
    ok: true,
    value: { record, edges, existed: current !== undefined, entryChanged, edgesChanged },
  };
};

const verifyAppends = (
  store: StateStorePort,
  before: readonly { readonly sequence: number }[],
  appended: readonly StateAppendOutcome[],
  expected: readonly { readonly kind: string; readonly recordKey: string }[],
): QueueIntentFailure | undefined => {
  const after = store.readRecords("queue.");
  if (!after.ok) return stateFailureOf(after.error);
  let beforeMax = 0;
  for (const record of before) {
    if (record.sequence > beforeMax) beforeMax = record.sequence;
  }
  return checkAppendedRecords(
    store,
    after.value.records,
    beforeMax,
    appended,
    expected,
    after.value.evidence.storePath,
  );
};

const withIntentFence = <T>(
  store: StateStorePort,
  fenceToken: string,
  body: (handle: StateFenceHandle) => { readonly ok: true; readonly value: T } | QueueIntentFailure,
): { readonly ok: true; readonly value: T } | QueueIntentFailure => {
  const acquired = store.acquireFence(fenceToken);
  if (!acquired.ok) return stateFailureOf(acquired.error);
  try {
    return body(acquired.value.handle);
  } finally {
    store.releaseFence(acquired.value.handle);
  }
};

/**
 * Build one intent's effect requests (GH-486 AC-05). It is called before the
 * fence is acquired so every payload is assembled ahead of the one batch
 * write; the same builder runs again only when a concurrent writer changed the
 * fold between the pre-read and the acquisition.
 */
const intentAppends = (
  desired: DesiredEntry,
  request: {
    readonly recordedAt: string;
  },
): StateAppendRequest[] => {
  const ref = desired.record.ref;
  const appends: StateAppendRequest[] = [];
  if (desired.entryChanged) {
    appends.push({
      kind: QUEUE_ENTRY_RECORD_KIND,
      recordKey: queueEntryRecordKey(ref),
      payload: desired.record as unknown as StateJsonValue,
    });
  }
  if (desired.edgesChanged) {
    appends.push({
      kind: QUEUE_DEPENDENCY_RECORD_KIND,
      recordKey: queueDependencyRecordKey(ref),
      payload: {
        schema: QUEUE_DEPENDENCY_SCHEMA,
        ref,
        edges: desired.edges,
        recordedAt: request.recordedAt,
        callerPrincipal: LOCAL_CALLER_PRINCIPAL,
      } satisfies QueueDependencyRecord as unknown as StateJsonValue,
    });
  }
  return appends;
};

/**
 * Whether the fold seen before the fence and the fold re-read inside it yield
 * the same effect, so the pre-built requests are still the ones to append.
 */
const sameDesired = (before: DesiredEntry, inside: DesiredEntry): boolean =>
  before.entryChanged === inside.entryChanged &&
  before.edgesChanged === inside.edgesChanged &&
  before.existed === inside.existed &&
  JSON.stringify(before.record) === JSON.stringify(inside.record) &&
  JSON.stringify(before.edges) === JSON.stringify(inside.edges);

/** An order-stable signature of every fold projection a document or outcome uses. */
const foldSignature = (fold: QueueGraphFold): string =>
  JSON.stringify([fold.entries, fold.edges, fold.entryRecords, fold.dependencyRecords]);

/**
 * Predict the post-append fold from a fold and the intent's effect (GH-486
 * AC-05): this is how the derived queue-graph document is assembled before the
 * fence is acquired, instead of re-reading the fold after the append.
 */
const predictedQueueFold = (fold: QueueGraphFold, desired: DesiredEntry): QueueGraphFold => {
  const ref = desired.record.ref;
  const entryRecords = desired.entryChanged
    ? [...fold.entryRecords.filter((entry) => entry.ref !== ref), desired.record]
    : fold.entryRecords;
  const dependencyRecords = desired.edgesChanged
    ? [
        ...fold.dependencyRecords.filter((dependency) => dependency.ref !== ref),
        {
          schema: QUEUE_DEPENDENCY_SCHEMA,
          ref,
          edges: desired.edges,
          recordedAt: desired.record.recordedAt,
          callerPrincipal: LOCAL_CALLER_PRINCIPAL,
        } satisfies QueueDependencyRecord,
      ]
    : fold.dependencyRecords;
  return foldQueueGraph(entryRecords, dependencyRecords);
};

const mutateIntent = (
  store: StateStorePort,
  request: {
    readonly fenceToken: string;
    readonly ref: string;
    readonly repository?: string;
    readonly repositoryRoot?: string;
    readonly priority?: number;
    readonly addEdges?: readonly string[];
    readonly recordedAt: string;
  },
): QueueIntentResult => {
  const recent = store.readRecentRecords !== undefined;
  let preFold: QueueGraphFold;
  if (recent) {
    const snapshot = readQueueFenceSnapshot(store);
    if (!snapshot.ok) return intentReadFailure(store, snapshot.error);
    const folded = foldFromVerifiedSnapshot(
      snapshotOfRaw(snapshot.value.raw, snapshot.value.evidence),
      store.identity.stateDirectory,
    );
    if (!folded.ok) return folded;
    preFold = folded.value;
  } else {
    const pre = readQueueFold(store);
    if (!pre.ok) return pre;
    preFold = pre.value;
  }
  const desiredPre = desiredEntry(preFold, request);
  if (!desiredPre.ok) return desiredPre;
  const desired = desiredPre.value;
  const ref = desired.record.ref;
  if (desired.edgesChanged) {
    const cycle = cycleFor(preFold, ref, desired.edges);
    if (cycle !== undefined) return cycleFailure(cycle);
  }
  if (!desired.entryChanged && !desired.edgesChanged) {
    return intentOutcome("noop", desired.record, desired.edges, preFold);
  }
  // Assemble every payload before the fence is acquired (GH-486 AC-05): the two
  // intent records and the derived queue-graph document are all built from the
  // pre-fence fold plus the prepared appends. The document is reused inside the
  // fence while the fold is unchanged and only recomputed when a concurrent
  // writer changed it.
  const preparedAppends = intentAppends(desired, request);
  const preparedFold = predictedQueueFold(preFold, desired);
  const preparedDocument = queueGraphDocument(preparedFold) as unknown as StateJsonValue;

  const runBody = (
    handle: StateFenceHandle,
    scope: QueueFenceScope | undefined,
  ): BridgeAttempt<QueueIntentResult> => {
    let insideFold: QueueGraphFold;
    let queueRead: QueueReconciliation | undefined;
    if (scope !== undefined) {
      const q = scopeEnsureQueue(scope);
      if (!q.ok) return retryBridge();
      if (!tailBridged(scope)) return retryBridge();
      queueRead = q;
      const inside = foldFromVerifiedSnapshot(
        scopeSnapshotView(scope, q),
        store.identity.stateDirectory,
      );
      if (!inside.ok) return bridgeResult(inside);
      insideFold = inside.value;
    } else {
      const inside = readQueueFold(store);
      if (!inside.ok) return bridgeResult(inside);
      insideFold = inside.value;
    }
    const desiredInsidePre = desiredEntry(insideFold, request);
    if (!desiredInsidePre.ok) return bridgeResult(desiredInsidePre);
    const desiredInside = desiredInsidePre.value;
    if (desiredInside.edgesChanged) {
      const cycle = cycleFor(insideFold, ref, desiredInside.edges);
      if (cycle !== undefined) return bridgeResult(cycleFailure(cycle));
    }
    if (!desiredInside.entryChanged && !desiredInside.edgesChanged) {
      return bridgeResult(
        intentOutcome("noop", desiredInside.record, desiredInside.edges, insideFold),
      );
    }
    let beforeRecords: readonly StateRecord[];
    if (scope !== undefined && queueRead !== undefined) {
      const current = currentScopeRaw(scope, queueRead);
      if (!current.ok) return bridgeResult(stateFailureOf(current.error));
      beforeRecords = current.records;
    } else {
      const before = store.readRecords("queue.");
      if (!before.ok) return bridgeResult(stateFailureOf(before.error));
      beforeRecords = before.value.records;
    }
    const effectSame = sameDesired(desired, desiredInside);
    const appends = effectSame ? preparedAppends : intentAppends(desiredInside, request);
    // Reuse the pre-fence document only when the fold is byte-for-byte
    // unchanged; otherwise a concurrent writer changed a ref the document
    // projects, so recompute from the in-fence fold plus this intent's effect.
    const reuse = effectSame && foldSignature(preFold) === foldSignature(insideFold);
    const appendedFold = reuse ? preparedFold : predictedQueueFold(insideFold, desiredInside);
    const document = reuse
      ? preparedDocument
      : (queueGraphDocument(appendedFold) as unknown as StateJsonValue);
    // One already-held fence covers the whole batch (GH-486 AC-05, DEC-05).
    const appended: StateAppendOutcome[] = [];
    if (store.appendBatch !== undefined) {
      const outcome = store.appendBatch(handle, appends);
      if (!outcome.ok) return bridgeResult(stateFailureOf(outcome.error));
      appended.push(...outcome.value);
    } else {
      for (const append of appends) {
        const outcome = store.append(handle, append);
        if (!outcome.ok) return bridgeResult(stateFailureOf(outcome.error));
        appended.push(outcome.value);
      }
    }
    const expected = appends.map((append) => ({
      kind: append.kind,
      recordKey: append.recordKey,
    }));
    const verification =
      scope === undefined
        ? verifyAppends(store, beforeRecords, appended, expected)
        : verifyQueueAppendsBounded(store, scope, beforeRecords, appended, expected, appends);
    if (verification !== undefined) return bridgeResult(verification);
    // The predicted fold already reflects the verified appends, so the document
    // content is identical to what a post-append fold would yield without
    // paying that whole read inside the fence.
    const replaced = store.replaceDocument(handle, {
      name: QUEUE_GRAPH_DOCUMENT_NAME,
      content: document,
    });
    if (!replaced.ok) return bridgeResult(stateFailureOf(replaced.error));
    return bridgeResult(
      intentOutcome(
        desiredInside.existed ? "updated" : "added",
        desiredInside.record,
        desiredInside.edges,
        appendedFold,
      ),
    );
  };

  if (recent) {
    const run = runBoundedQueueFence<QueueIntentResult, undefined>({
      store,
      fenceToken: request.fenceToken,
      prepare: () => {
        const snapshot = readQueueFenceSnapshot(store);
        if (!snapshot.ok) {
          return { ok: false, outcome: intentReadFailure(store, snapshot.error) };
        }
        return { ok: true, snapshot: snapshot.value, extra: undefined };
      },
      onAcquireFailure: (error) => stateFailureOf(error),
      body: (handle, scope) => runBody(handle, scope),
    });
    if (run.exhausted) return bridgeExhaustedFailure(store);
    return run.outcome;
  }
  return withIntentFence(store, request.fenceToken, (handle) => {
    const outcome = runBody(handle, undefined);
    if (outcome.kind === "retry-bridge") return bridgeExhaustedFailure(store);
    return outcome.value;
  });
};

/** Declare or supersede one queue entry, merging any supplied edges. */
export const declareQueueEntry = (
  store: StateStorePort,
  request: {
    readonly ref: string;
    readonly repository?: string;
    readonly repositoryRoot?: string;
    readonly priority?: number;
    readonly edges?: readonly string[];
    readonly recordedAt: string;
    readonly fenceToken: string;
  },
): QueueIntentResult =>
  mutateIntent(store, {
    fenceToken: request.fenceToken,
    ref: request.ref,
    ...(request.repository === undefined ? {} : { repository: request.repository }),
    ...(request.repositoryRoot === undefined ? {} : { repositoryRoot: request.repositoryRoot }),
    ...(request.priority === undefined ? {} : { priority: request.priority }),
    ...(request.edges === undefined ? {} : { addEdges: request.edges }),
    recordedAt: request.recordedAt,
  });

/** Set one entry's priority, latest-wins, with no schema bump. */
export const prioritizeQueueEntry = (
  store: StateStorePort,
  request: {
    readonly ref: string;
    readonly priority: number;
    readonly recordedAt: string;
    readonly fenceToken: string;
  },
): QueueIntentResult => {
  const fold = readQueueFold(store);
  if (!fold.ok) return fold;
  const ref = canonicalQueueRef(request.ref);
  if (ref === undefined || entryOf(fold.value, ref) === undefined) {
    return {
      ok: false,
      kind: "queue",
      code: "queue.entry.unobserved",
      ref: request.ref,
    };
  }
  return mutateIntent(store, {
    fenceToken: request.fenceToken,
    ref,
    priority: request.priority,
    recordedAt: request.recordedAt,
  });
};

/** Add one consumer-to-producer edge, refusing a cycle before any append. */
export const addQueueDependency = (
  store: StateStorePort,
  request: {
    readonly ref: string;
    readonly onRef: string;
    readonly recordedAt: string;
    readonly fenceToken: string;
  },
): QueueIntentResult => {
  const fold = readQueueFold(store);
  if (!fold.ok) return fold;
  const ref = canonicalQueueRef(request.ref);
  const onRef = canonicalQueueRef(request.onRef);
  if (ref === undefined || onRef === undefined) {
    return {
      ok: false,
      kind: "input",
      code: "input.value.rejected",
      detail: "both the consumer and producer must be canonical work-item refs",
    };
  }
  if (entryOf(fold.value, ref) === undefined) {
    return { ok: false, kind: "queue", code: "queue.entry.unobserved", ref };
  }
  return mutateIntent(store, {
    fenceToken: request.fenceToken,
    ref,
    addEdges: [onRef],
    recordedAt: request.recordedAt,
  });
};

/** The normalized edge set used when a record is serialized (exported for tests). */
export const normalizedQueueEdges = normalizeEdges;

/* ------------------ dispatch-family admission (GH-292 F-4) ----------------- */

/** One per-ref admission refusal naming the live lease (TDR-0026 DC-2). */
export type DispatchAdmissionRefusal = {
  readonly code: "queue.single-flight" | "queue.lease-conflict";
  readonly holder?: string;
  readonly summary?: string;
};

/**
 * The dispatch family's ONE admission predicate over live per-ref lease truth
 * (GH-292 F-4, TDR-0026 DC-2; AC-F4-1/AC-F4-5). The dispatch path claims with
 * the fixed holder `dispatch` and never renews mid-flight, so a live lease
 * whose recorded ref equals the requested ref — same or different holder — is
 * a dispatch already running, and the second dispatch is by definition a
 * duplicate: it refuses `queue.single-flight` naming the live holder before
 * any claim, spawn, resume, attempt, or record. A live lease on any other ref
 * refuses the delivered `queue.lease-conflict` (repository exclusivity stated
 * as a refusal). A lease at or over its TTL is not active, and no live lease
 * proceeds: both keep the delivered takeover/claim behaviour.
 *
 * One whole-store read: the entry and lease ledgers are classified from the
 * same verified snapshot. An unreadable or torn ledger is NOT a queue refusal —
 * the predicate abstains and the claim path classifies the state failure with
 * the delivered `state.*` identity.
 */
export const dispatchAdmissionRefusal = (
  store: StateStorePort,
  input: { readonly ref: string; readonly nowMs: number },
): DispatchAdmissionRefusal | undefined => {
  const snapshot = verifiedSnapshot(store);
  const entries = classifyRecords(snapshot, ENTRY_SPEC);
  if (!entries.ok) return undefined;
  const leases = classifyRecords(snapshot, LEASE_SPEC);
  if (!leases.ok) return undefined;
  const ref = canonicalQueueRef(input.ref);
  if (ref === undefined) return undefined;
  const active = foldActiveLeases(leases.records, input.nowMs);
  if (active === undefined) return undefined;
  const latestEntry = [...entries.records]
    .reverse()
    .find((record) => canonicalQueueRef(record.ref) === ref);
  const repository = latestEntry?.repository;
  if (repository === undefined) return undefined;
  const held = active.find((lease) => lease.repository === repository);
  if (held === undefined) return undefined;
  // A lease at or over its TTL is not active on any path: the delivered
  // stale-takeover applies, so the guard abstains.
  if (isLeaseStale(held.heartbeatAgeMs, held.ttlMs)) return undefined;
  if (held.ref === ref) {
    return {
      code: "queue.single-flight",
      holder: held.holder,
      summary: `holder:${held.holder}; ref:${held.ref}`,
    };
  }
  return {
    code: "queue.lease-conflict",
    summary: conflictDetail(held),
  };
};

/**
 * The claim path's holder-aware admission (GH-292 F-4, TDR-0026 DC-2/DC-3;
 * AC-F4-2). Refuses ONLY another holder's live lease on the requested ref with
 * `queue.single-flight` naming the live holder. The caller's own holder's
 * same-ref lease falls through to the delivered renewal, any other-ref live
 * lease falls through to the delivered `queue.lease-conflict`, and a lease at
 * or over its TTL is not active, so the delivered stale takeover stands. One
 * whole-store read; an unreadable or torn ledger abstains and the claim path
 * classifies the state failure with the delivered `state.*` identity.
 */
/** One active lease fact the pure single-flight predicate consumes. */
export type SingleFlightLeaseFact = {
  readonly repository?: string;
  readonly ref: string;
  readonly holder: string;
  readonly heartbeatAgeMs: number;
  readonly ttlMs: number;
};

/**
 * The delivered per-ref single-flight predicate over an already-folded lease
 * set (GH-295 DEC-9(d)): the battery's action path consumes the one per-run
 * snapshot instead of re-reading the whole store per lane. A stale lease takes
 * over as delivered; the holder is named exactly as recorded.
 */
export const singleFlightRefusalFromLeases = (
  leases: readonly SingleFlightLeaseFact[],
  input: { readonly ref: string; readonly holder: string; readonly repository?: string },
): DispatchAdmissionRefusal | undefined => {
  const held = leases.find(
    (lease) =>
      lease.ref === input.ref &&
      (input.repository === undefined || lease.repository === input.repository) &&
      lease.holder !== input.holder &&
      !isLeaseStale(lease.heartbeatAgeMs, lease.ttlMs),
  );
  if (held === undefined) return undefined;
  return {
    code: "queue.single-flight",
    holder: held.holder,
    summary: `holder:${held.holder}; ref:${held.ref}`,
  };
};

export const claimSingleFlightRefusal = (
  store: StateStorePort,
  input: { readonly ref: string; readonly holder: string; readonly nowMs: number },
): DispatchAdmissionRefusal | undefined => {
  const snapshot = verifiedSnapshot(store);
  const entries = classifyRecords(snapshot, ENTRY_SPEC);
  if (!entries.ok) return undefined;
  const leases = classifyRecords(snapshot, LEASE_SPEC);
  if (!leases.ok) return undefined;
  const ref = canonicalQueueRef(input.ref);
  if (ref === undefined) return undefined;
  const active = foldActiveLeases(leases.records, input.nowMs);
  if (active === undefined) return undefined;
  const latestEntry = [...entries.records]
    .reverse()
    .find((record) => canonicalQueueRef(record.ref) === ref);
  const repository = latestEntry?.repository;
  if (repository === undefined) return undefined;
  // The liveness predicate is shared with the battery's snapshot path: both
  // resolve through the one delivered helper.
  return singleFlightRefusalFromLeases(active, {
    ref,
    holder: input.holder,
    repository,
  });
};

/* --------------------------- removal (GH-292 F-1) ------------------------- */

/** One landed removal: the durable record, the withdrawn park when one existed. */
export type QueueRemovalOutcome = {
  readonly result: QueueRemovalResult;
  readonly ref: string;
  readonly reason: QueueRemovalReason;
  readonly removal: QueueRemovalRecord;
  readonly parkWithdrawn?: QueueParkRecord;
  readonly fold: QueueGraphFold;
  readonly graph: QueueGraphDocument;
};

export type QueueRemovalMutationResult =
  | { readonly ok: true; readonly value: QueueRemovalOutcome }
  | QueueLeaseFailure;

const removalPayload = (record: QueueRemovalRecord): StateJsonValue =>
  record as unknown as StateJsonValue;

const sameDocument = (left: QueueGraphDocument, right: QueueGraphDocument): boolean =>
  JSON.stringify(left) === JSON.stringify(right);

/**
 * Remove one queue entry with a recorded reason (GH-292 F-1, DM-1..DM-4).
 *
 * The refusal set is exact and pre-append: a missing reason is
 * `queue.reason-missing`, a reason outside the closed vocabulary or a
 * non-canonical ref is `input.value.rejected`, an unobserved (or already
 * removed) ref is `queue.entry.unobserved`, and a live lease on the entry's
 * repository is the delivered `queue.precondition.unmet` with blocking reason
 * `lease-held` naming the holder — nothing is appended and no lease is
 * released. A lease at or over its TTL is not live (the delivered TTL
 * predicate, spec §5.1 F-1) and does not refuse. An accepted removal appends
 * the delivered park-withdrawal record
 * (`recoveryState: "released"`) first when an active park exists, then the
 * removal record, both inside one fenced transaction and verified
 * post-append; the derived document is replaced only when the folded intent
 * truth changed. Presence follows append position (DM-2), so re-declaring the
 * ref later restores the entry with no record deleted, rewritten, or re-keyed.
 */
type QueuePreFenceSnapshot =
  | {
      readonly ok: true;
      readonly value: {
        readonly records: readonly StateRecord[];
        readonly evidence: StateReadEvidence;
      };
    }
  | { readonly ok: false; readonly error: StateFailure }
  | {
      readonly records: readonly StateRecord[];
      readonly evidence: StateReadEvidence;
    };

const normalizePreFenceSnapshot = (
  snapshot: QueuePreFenceSnapshot | undefined,
): QueueFenceSnapshot | undefined => {
  if (snapshot === undefined) return undefined;
  if ("ok" in snapshot) {
    if (!snapshot.ok) return undefined;
    return {
      raw: snapshot.value.records,
      lastSequence: snapshot.value.evidence.recordCount,
      evidence: snapshot.value.evidence,
    };
  }
  return {
    raw: snapshot.records,
    lastSequence: snapshot.evidence.recordCount,
    evidence: snapshot.evidence,
  };
};

const removeQueueEntryInScope = (
  store: StateStorePort,
  handle: StateFenceHandle,
  scope: QueueFenceScope,
  input: {
    readonly ref: string;
    readonly reason: QueueRemovalReason;
    readonly recordedAt: string;
    readonly nowMs: number;
  },
): QueueRemovalMutationResult => {
  const q = scopeEnsureQueue(scope);
  if (!q.ok) return bridgeExhaustedFailure(store);
  if (!tailBridged(scope)) return bridgeExhaustedFailure(store);
  const view = scopeSnapshotView(scope, q);
  const inside = foldFromVerifiedSnapshot(view, store.identity.stateDirectory);
  if (!inside.ok) return inside;
  const entry = entryOf(inside.value, input.ref);
  if (entry === undefined) {
    return { ok: false, kind: "queue", code: "queue.entry.unobserved", ref: input.ref };
  }
  const repository = entry.repository;
  if (repository !== undefined) {
    const activeRead = activeLeasesFromVerifiedSnapshot(view, input.nowMs);
    if (!activeRead.ok) {
      return stateFailureOf({
        ...activeRead,
        kind: "state",
        consequence: "not_landed",
        location: { path: store.identity.stateDirectory },
      });
    }
    const held = activeRead.active.find(
      (lease) => lease.repository === repository && lease.ref === input.ref,
    );
    if (held !== undefined && !isLeaseStale(held.heartbeatAgeMs, held.ttlMs)) {
      return {
        ok: false,
        kind: "queue",
        code: "queue.precondition.unmet",
        reason: "lease-held",
        detail: `holder:${held.holder}; lease:${held.leaseId}`,
      };
    }
  }
  const parkRead = parksFromVerifiedSnapshot(view);
  if (!parkRead.ok) {
    return stateFailureOf({
      ...parkRead,
      kind: "state",
      consequence: "not_landed",
      location: { path: store.identity.stateDirectory },
    });
  }
  const activePark = latestParkRecords(parkRead.records).find(
    (park) => park.ref === input.ref && park.recoveryState === "parked",
  );
  const removal: QueueRemovalRecord = {
    schema: QUEUE_REMOVAL_SCHEMA,
    ref: input.ref,
    reason: input.reason,
    recordedAt: input.recordedAt,
    callerPrincipal: LOCAL_CALLER_PRINCIPAL,
  };
  const appends: StateAppendRequest[] = [];
  let parkWithdrawn: QueueParkRecord | undefined;
  if (activePark !== undefined) {
    parkWithdrawn = releasedParkRecord(activePark, { nowIso: input.recordedAt });
    appends.push({
      kind: QUEUE_PARK_RECORD_KIND,
      recordKey: queueParkRecordKey(input.ref),
      payload: parkWithdrawn as unknown as StateJsonValue,
    });
  }
  appends.push({
    kind: QUEUE_REMOVAL_RECORD_KIND,
    recordKey: queueRemovalRecordKey(input.ref),
    payload: removalPayload(removal),
  });
  const before = currentScopeRaw(scope, q);
  if (!before.ok) return stateFailureOf(before.error);
  const appended: StateAppendOutcome[] = [];
  for (const append of appends) {
    const outcome = store.append(handle, append);
    if (!outcome.ok) return stateFailureOf(outcome.error);
    appended.push(outcome.value);
  }
  const expected = appends.map((append) => ({
    kind: append.kind,
    recordKey: append.recordKey,
  }));
  const verification = verifyQueueAppendsBounded(
    store,
    scope,
    before.records,
    appended,
    expected,
    appends,
  );
  if (verification !== undefined) return verification;
  const finalView = scopeSnapshotView(scope, q);
  const final = foldFromVerifiedSnapshot(finalView, store.identity.stateDirectory);
  if (!final.ok) return final;
  const document = queueGraphDocument(final.value);
  if (!sameDocument(queueGraphDocument(inside.value), document)) {
    const replaced = store.replaceDocument(handle, {
      name: QUEUE_GRAPH_DOCUMENT_NAME,
      content: document as unknown as StateJsonValue,
    });
    if (!replaced.ok) return stateFailureOf(replaced.error);
  }
  return ok({
    result: "removed",
    ref: input.ref,
    reason: input.reason,
    removal,
    ...(parkWithdrawn === undefined ? {} : { parkWithdrawn }),
    fold: final.value,
    graph: document,
  });
};

export const removeQueueEntry = (
  store: StateStorePort,
  request: {
    readonly ref: string;
    readonly reason?: QueueRemovalReason;
    readonly recordedAt: string;
    readonly nowMs: number;
    readonly fenceToken: string;
  },
): QueueRemovalMutationResult => {
  if (request.reason === undefined) {
    return { ok: false, kind: "queue", code: "queue.reason-missing", ref: request.ref };
  }
  if (!(QUEUE_REMOVAL_REASONS as readonly string[]).includes(request.reason)) {
    return {
      ok: false,
      kind: "input",
      code: "input.value.rejected",
      detail: `reason ${request.reason} is outside the declared removal vocabulary`,
    };
  }
  const ref = canonicalQueueRef(request.ref);
  if (ref === undefined) {
    return {
      ok: false,
      kind: "input",
      code: "input.value.rejected",
      detail: `ref ${request.ref} is not a canonical work-item ref`,
    };
  }
  const reason = request.reason;
  if (store.readRecentRecords !== undefined) {
    const run = runBoundedQueueFence<QueueRemovalMutationResult, undefined>({
      store,
      fenceToken: request.fenceToken,
      prepare: () => {
        const snapshot = readQueueFenceSnapshot(store);
        if (!snapshot.ok) {
          return { ok: false, outcome: intentReadFailure(store, snapshot.error) };
        }
        return { ok: true, snapshot: snapshot.value, extra: undefined };
      },
      onAcquireFailure: (error) => stateFailureOf(error),
      body: (handle, scope) => {
        const q = scopeEnsureQueue(scope);
        if (!q.ok) return retryBridge();
        if (!tailBridged(scope)) return retryBridge();
        return bridgeResult(
          removeQueueEntryInScope(store, handle, scope, {
            ref,
            reason,
            recordedAt: request.recordedAt,
            nowMs: request.nowMs,
          }),
        );
      },
    });
    if (run.exhausted) return bridgeExhaustedFailure(store);
    return run.outcome;
  }
  return withRemovalFence(store, request.fenceToken, (handle) =>
    removeQueueEntryWithinFence(store, {
      ref,
      reason,
      recordedAt: request.recordedAt,
      nowMs: request.nowMs,
      handle,
    }),
  );
};

/**
 * The removal body executed inside a caller-held fence handle: the closeout
 * hook shares the closeout transaction's fence through this seam (GH-292 F-2,
 * NFR-3), so no second acquisition exists. The refusal set and the append
 * order are exactly `removeQueueEntry`'s.
 */
export const removeQueueEntryWithinFence = (
  store: StateStorePort,
  request: {
    readonly ref: string;
    readonly reason?: QueueRemovalReason;
    readonly recordedAt: string;
    readonly nowMs: number;
    readonly handle: StateFenceHandle;
    /** Additive pre-fence queue snapshot (GH-630); omitted keeps the whole-read fallback. */
    readonly snapshot?: QueuePreFenceSnapshot;
  },
): QueueRemovalMutationResult => {
  const reason = request.reason;
  if (reason === undefined) {
    return { ok: false, kind: "queue", code: "queue.reason-missing", ref: request.ref };
  }
  if (!(QUEUE_REMOVAL_REASONS as readonly string[]).includes(reason)) {
    return {
      ok: false,
      kind: "input",
      code: "input.value.rejected",
      detail: `reason ${reason} is outside the declared removal vocabulary`,
    };
  }
  const ref = canonicalQueueRef(request.ref);
  if (ref === undefined) {
    return {
      ok: false,
      kind: "input",
      code: "input.value.rejected",
      detail: `ref ${request.ref} is not a canonical work-item ref`,
    };
  }
  const suppliedSnapshot = normalizePreFenceSnapshot(request.snapshot);
  if (suppliedSnapshot !== undefined && store.readRecentRecords !== undefined) {
    const scope = createFenceScope(store, suppliedSnapshot);
    const q = scopeEnsureQueue(scope);
    if (!q.ok) return bridgeExhaustedFailure(store);
    if (!tailBridged(scope)) return bridgeExhaustedFailure(store);
    return removeQueueEntryInScope(store, request.handle, scope, {
      ref,
      reason,
      recordedAt: request.recordedAt,
      nowMs: request.nowMs,
    });
  }
  const pre = readQueueFold(store);
  if (!pre.ok) return pre;
  const entry = entryOf(pre.value, ref);
  if (entry === undefined) {
    return { ok: false, kind: "queue", code: "queue.entry.unobserved", ref };
  }
  const repository = entry.repository;
  return (() => {
    const handle = request.handle;
    const inside = readQueueFold(store);
    if (!inside.ok) return inside;
    if (entryOf(inside.value, ref) === undefined) {
      return { ok: false, kind: "queue", code: "queue.entry.unobserved", ref };
    }
    if (repository !== undefined) {
      const activeRead = readActiveLeases(store, request.nowMs);
      if (!activeRead.ok) {
        return stateFailureOf({
          ...activeRead,
          kind: "state",
          consequence: "not_landed",
          location: { path: store.identity.stateDirectory },
        });
      }
      const held = activeRead.active.find(
        (lease) => lease.repository === repository && lease.ref === ref,
      );
      if (held !== undefined && !isLeaseStale(held.heartbeatAgeMs, held.ttlMs)) {
        return {
          ok: false,
          kind: "queue",
          code: "queue.precondition.unmet",
          reason: "lease-held",
          detail: `holder:${held.holder}; lease:${held.leaseId}`,
        };
      }
    }
    const parkRead = readQueueParks(store);
    if (!parkRead.ok) {
      return stateFailureOf({
        ...parkRead,
        kind: "state",
        consequence: "not_landed",
        location: { path: store.identity.stateDirectory },
      });
    }
    const activePark = latestParkRecords(parkRead.records).find(
      (park) => park.ref === ref && park.recoveryState === "parked",
    );
    const removal: QueueRemovalRecord = {
      schema: QUEUE_REMOVAL_SCHEMA,
      ref,
      reason,
      recordedAt: request.recordedAt,
      callerPrincipal: LOCAL_CALLER_PRINCIPAL,
    };
    const appends: StateAppendRequest[] = [];
    let parkWithdrawn: QueueParkRecord | undefined;
    if (activePark !== undefined) {
      parkWithdrawn = releasedParkRecord(activePark, { nowIso: request.recordedAt });
      appends.push({
        kind: QUEUE_PARK_RECORD_KIND,
        recordKey: queueParkRecordKey(ref),
        payload: parkWithdrawn as unknown as StateJsonValue,
      });
    }
    appends.push({
      kind: QUEUE_REMOVAL_RECORD_KIND,
      recordKey: queueRemovalRecordKey(ref),
      payload: removalPayload(removal),
    });
    const before = store.readRecords("queue.");
    if (!before.ok) return stateFailureOf(before.error);
    const appended: StateAppendOutcome[] = [];
    for (const append of appends) {
      const outcome = store.append(handle, append);
      if (!outcome.ok) return stateFailureOf(outcome.error);
      appended.push(outcome.value);
    }
    const verification = verifyAppends(
      store,
      before.value.records,
      appended,
      appends.map((append) => ({ kind: append.kind, recordKey: append.recordKey })),
    );
    if (verification !== undefined) return verification;
    const final = readQueueFold(store);
    if (!final.ok) return final;
    const document = queueGraphDocument(final.value);
    if (!sameDocument(queueGraphDocument(inside.value), document)) {
      const replaced = store.replaceDocument(handle, {
        name: QUEUE_GRAPH_DOCUMENT_NAME,
        content: document as unknown as StateJsonValue,
      });
      if (!replaced.ok) return stateFailureOf(replaced.error);
    }
    return ok({
      result: "removed",
      ref,
      reason,
      removal,
      ...(parkWithdrawn === undefined ? {} : { parkWithdrawn }),
      fold: final.value,
      graph: document,
    });
  })();
};

/* ------------------- closeout landed removal (GH-292 F-2, DM-6) ------------ */

/**
 * The closeout queue-removal hook (F-2, DM-6): one total function over the
 * merge truth and the queue ledgers that never throws and never changes a step
 * outcome. Plan mode reads and reports `would-remove`; apply mode runs the
 * removal inside the caller's fence handle (the closeout transaction's own
 * fence — no second acquisition). `satisfied` covers a re-run over an
 * already-removed ref and a ref that never entered; `skipped` carries the
 * closed reason and appends nothing. Cost: at most one fold, at most two
 * appends, and at most one lease read (NFR-3).
 */
export const queueRemovalForCloseout = (
  store: StateStorePort,
  input: {
    readonly mode: "plan" | "apply";
    readonly workItemRef: string;
    readonly mergedObserved: boolean;
    readonly recordedAt: string;
    readonly nowMs: number;
    readonly handle?: StateFenceHandle;
    /** Additive pre-fence queue snapshot (GH-630); omitted keeps the whole-read fallback. */
    readonly snapshot?: QueuePreFenceSnapshot;
  },
): CloseoutQueueRemovalData => {
  const ref = canonicalQueueRef(input.workItemRef);
  if (ref === undefined) return { outcome: "skipped", skipReason: "ref-not-canonical" };
  if (!input.mergedObserved) {
    return { outcome: "skipped", skipReason: "no-merge-truth", ref };
  }
  const suppliedSnapshot = normalizePreFenceSnapshot(input.snapshot);
  if (
    input.mode === "apply" &&
    input.handle !== undefined &&
    suppliedSnapshot !== undefined &&
    store.readRecentRecords !== undefined
  ) {
    const scope = createFenceScope(store, suppliedSnapshot);
    const q = scopeEnsureQueue(scope);
    if (!q.ok) return { outcome: "skipped", skipReason: "state-unavailable", ref };
    if (!tailBridged(scope)) return { outcome: "skipped", skipReason: "state-unavailable", ref };
    const view = scopeSnapshotView(scope, q);
    const inside = foldFromVerifiedSnapshot(view, store.identity.stateDirectory);
    if (!inside.ok) return { outcome: "skipped", skipReason: "state-unavailable", ref };
    const entry = entryOf(inside.value, ref);
    if (entry === undefined) return { outcome: "satisfied", ref };
    if (entry.repository !== undefined) {
      const leases = activeLeasesFromVerifiedSnapshot(view, input.nowMs);
      if (!leases.ok) return { outcome: "skipped", skipReason: "state-unavailable", ref };
      const held = leases.active.find(
        (lease) => lease.repository === entry.repository && lease.ref === ref,
      );
      if (held !== undefined && !isLeaseStale(held.heartbeatAgeMs, held.ttlMs)) {
        return { outcome: "skipped", skipReason: "lease-held", ref };
      }
    }
    const removal = removeQueueEntryInScope(store, input.handle, scope, {
      ref,
      reason: "landed",
      recordedAt: input.recordedAt,
      nowMs: input.nowMs,
    });
    if (!removal.ok) {
      if (removal.kind === "queue" && removal.code === "queue.precondition.unmet") {
        return { outcome: "skipped", skipReason: "lease-held", ref };
      }
      return { outcome: "skipped", skipReason: "state-unavailable", ref };
    }
    return { outcome: "removed", ref, reason: "landed" };
  }
  const fold = readQueueFold(store);
  if (!fold.ok) return { outcome: "skipped", skipReason: "state-unavailable", ref };
  const entry = entryOf(fold.value, ref);
  if (entry === undefined) return { outcome: "satisfied", ref };
  if (entry.repository !== undefined) {
    const leases = readActiveLeases(store, input.nowMs);
    if (!leases.ok) return { outcome: "skipped", skipReason: "state-unavailable", ref };
    const held = leases.active.find(
      (lease) => lease.repository === entry.repository && lease.ref === ref,
    );
    // A lease at or over its TTL is not live: the closeout removal proceeds
    // instead of reporting `lease-held` (spec §5.1 F-1, RSK-2).
    if (held !== undefined && !isLeaseStale(held.heartbeatAgeMs, held.ttlMs)) {
      return { outcome: "skipped", skipReason: "lease-held", ref };
    }
  }
  if (input.mode === "plan") return { outcome: "would-remove", ref, reason: "landed" };
  if (input.handle === undefined) {
    return { outcome: "skipped", skipReason: "state-unavailable", ref };
  }
  const removal = removeQueueEntryWithinFence(store, {
    ref,
    reason: "landed",
    recordedAt: input.recordedAt,
    nowMs: input.nowMs,
    handle: input.handle,
  });
  if (!removal.ok) {
    if (removal.kind === "queue" && removal.code === "queue.precondition.unmet") {
      return { outcome: "skipped", skipReason: "lease-held", ref };
    }
    return { outcome: "skipped", skipReason: "state-unavailable", ref };
  }
  return { outcome: "removed", ref, reason: "landed" };
};

/* ------------------- dependency-edge removal (GH-292 F-3) ------------------ */

/** One dependency-edge edit outcome: the removed (or absent) edge. */
export type QueueDependencyRemovalOutcome = {
  readonly result: "removed" | "noop";
  readonly ref: string;
  readonly entry: QueueEntryRecord;
  readonly edges: readonly string[];
  readonly removedEdge?: string;
  readonly fold: QueueGraphFold;
  readonly graph: QueueGraphDocument;
};

export type QueueDependencyRemovalResult =
  | { readonly ok: true; readonly value: QueueDependencyRemovalOutcome }
  | QueueIntentFailure;

/**
 * Remove exactly one consumer-to-producer edge (GH-292 F-3). Removing an edge
 * that is not declared is a `noop` with zero appends and zero events; removing
 * a declared edge appends one dependency record carrying the resulting folded
 * edge set, runs no cycle check (removal cannot close a cycle), and replaces
 * the derived document when the folded truth changed. The producer may be
 * unobserved; a consumer with no entry is `queue.entry.unobserved`.
 */
export const removeQueueDependency = (
  store: StateStorePort,
  request: {
    readonly ref: string;
    readonly onRef: string;
    readonly recordedAt: string;
    readonly fenceToken: string;
  },
): QueueDependencyRemovalResult => {
  const ref = canonicalQueueRef(request.ref);
  const onRef = canonicalQueueRef(request.onRef);
  if (ref === undefined || onRef === undefined) {
    return {
      ok: false,
      kind: "input",
      code: "input.value.rejected",
      detail: "both the consumer and producer must be canonical work-item refs",
    };
  }
  const noopOutcome = (fold: QueueGraphFold): QueueDependencyRemovalResult => {
    const entry = entryOf(fold, ref);
    if (entry === undefined) {
      return { ok: false, kind: "queue", code: "queue.entry.unobserved", ref };
    }
    return ok({
      result: "noop",
      ref,
      entry,
      edges: edgesOf(fold, ref),
      fold,
      graph: queueGraphDocument(fold),
    });
  };
  const recent = store.readRecentRecords !== undefined;
  let preFoldValue: QueueGraphFold;
  if (recent) {
    const snapshot = readQueueFenceSnapshot(store);
    if (!snapshot.ok) return stateFailureOf(snapshot.error);
    const folded = foldFromVerifiedSnapshot(
      snapshotOfRaw(snapshot.value.raw, snapshot.value.evidence),
      store.identity.stateDirectory,
    );
    if (!folded.ok) return folded;
    preFoldValue = folded.value;
  } else {
    const pre = readQueueFold(store);
    if (!pre.ok) return pre;
    preFoldValue = pre.value;
  }
  if (entryOf(preFoldValue, ref) === undefined) {
    return { ok: false, kind: "queue", code: "queue.entry.unobserved", ref };
  }
  if (!edgesOf(preFoldValue, ref).includes(onRef)) return noopOutcome(preFoldValue);

  const runBody = (
    handle: StateFenceHandle,
    scope: QueueFenceScope | undefined,
  ): BridgeAttempt<QueueDependencyRemovalResult> => {
    let insideFold: QueueGraphFold;
    let queueRead: QueueReconciliation | undefined;
    if (scope !== undefined) {
      const q = scopeEnsureQueue(scope);
      if (!q.ok) return retryBridge();
      if (!tailBridged(scope)) return retryBridge();
      queueRead = q;
      const inside = foldFromVerifiedSnapshot(
        scopeSnapshotView(scope, q),
        store.identity.stateDirectory,
      );
      if (!inside.ok) return bridgeResult(inside);
      insideFold = inside.value;
    } else {
      const inside = readQueueFold(store);
      if (!inside.ok) return bridgeResult(inside);
      insideFold = inside.value;
    }
    const entry = entryOf(insideFold, ref);
    if (entry === undefined) {
      return bridgeResult({ ok: false, kind: "queue", code: "queue.entry.unobserved", ref });
    }
    const current = edgesOf(insideFold, ref);
    if (!current.includes(onRef)) return bridgeResult(noopOutcome(insideFold));
    const edges = current.filter((edge) => edge !== onRef);
    const record: QueueDependencyRecord = {
      schema: QUEUE_DEPENDENCY_SCHEMA,
      ref,
      edges,
      recordedAt: request.recordedAt,
      callerPrincipal: LOCAL_CALLER_PRINCIPAL,
    };
    let beforeRecords: readonly StateRecord[];
    if (scope !== undefined && queueRead !== undefined) {
      const currentRaw = currentScopeRaw(scope, queueRead);
      if (!currentRaw.ok) return bridgeResult(stateFailureOf(currentRaw.error));
      beforeRecords = currentRaw.records;
    } else {
      const before = store.readRecords("queue.");
      if (!before.ok) return bridgeResult(stateFailureOf(before.error));
      beforeRecords = before.value.records;
    }
    const append: StateAppendRequest = {
      kind: QUEUE_DEPENDENCY_RECORD_KIND,
      recordKey: queueDependencyRecordKey(ref),
      payload: record as unknown as StateJsonValue,
    };
    const outcome = store.append(handle, append);
    if (!outcome.ok) return bridgeResult(stateFailureOf(outcome.error));
    const expected = [{ kind: append.kind, recordKey: append.recordKey }];
    const verification =
      scope === undefined
        ? verifyAppends(store, beforeRecords, [outcome.value], expected)
        : verifyQueueAppendsBounded(store, scope, beforeRecords, [outcome.value], expected, [
            append,
          ]);
    if (verification !== undefined) return bridgeResult(verification);
    let finalFold: QueueGraphFold;
    if (scope === undefined) {
      const finalRead = readQueueFold(store);
      if (!finalRead.ok) return bridgeResult(finalRead);
      finalFold = finalRead.value;
    } else {
      if (queueRead === undefined) {
        return bridgeResult(bridgeExhaustedFailure(store));
      }
      const finalRead = foldFromVerifiedSnapshot(
        scopeSnapshotView(scope, queueRead),
        store.identity.stateDirectory,
      );
      if (!finalRead.ok) return bridgeResult(finalRead);
      finalFold = finalRead.value;
    }
    const document = queueGraphDocument(finalFold);
    if (!sameDocument(queueGraphDocument(insideFold), document)) {
      const replaced = store.replaceDocument(handle, {
        name: QUEUE_GRAPH_DOCUMENT_NAME,
        content: document as unknown as StateJsonValue,
      });
      if (!replaced.ok) return bridgeResult(stateFailureOf(replaced.error));
    }
    return bridgeResult(
      ok({
        result: "removed",
        ref,
        entry,
        edges,
        removedEdge: onRef,
        fold: finalFold,
        graph: document,
      }),
    );
  };

  if (recent) {
    const run = runBoundedQueueFence<QueueDependencyRemovalResult, undefined>({
      store,
      fenceToken: request.fenceToken,
      prepare: () => {
        const snapshot = readQueueFenceSnapshot(store);
        if (!snapshot.ok) {
          return { ok: false, outcome: stateFailureOf(snapshot.error) };
        }
        return { ok: true, snapshot: snapshot.value, extra: undefined };
      },
      onAcquireFailure: (error) => stateFailureOf(error),
      body: (handle, scope) => runBody(handle, scope),
    });
    if (run.exhausted) return bridgeExhaustedFailure(store);
    return run.outcome;
  }
  return withIntentFence(store, request.fenceToken, (handle) => {
    const outcome = runBody(handle, undefined);
    if (outcome.kind === "retry-bridge") return bridgeExhaustedFailure(store);
    return outcome.value;
  });
};

/* ----------------------- reconcile (GH-292 F-5, DM-5) --------------------- */

/** One reconcile sweep outcome: the bounded lists and the removal truth. */
export type QueueReconcileOutcome = {
  readonly result: QueueReconcileResult;
  readonly checked: number;
  readonly removed: readonly QueueReconcileRemoved[];
  readonly retained: readonly QueueReconcileRetained[];
  readonly unobserved: readonly string[];
  readonly removedRefs: readonly string[];
  readonly truncated: boolean;
  readonly remainder: number;
};

export type QueueReconcileMutationResult =
  | { readonly ok: true; readonly value: QueueReconcileOutcome }
  | {
      readonly ok: false;
      readonly kind: "provider";
      readonly code: string;
      /** The identifier-only credential projection carried beside the code (GH-410). */
      readonly source?: string;
      readonly reason?: CredentialFailureReason;
      readonly remedy?: string;
      readonly summary?: string;
    }
  | QueueLeaseFailure;

/**
 * Sweep the invoking checkout's queue against tracker delivery state
 * (GH-292 F-5, DM-1, DM-5). Exactly one bounded tracker read happens per
 * examined entry — no retry, no pagination, no concurrency — and the sweep
 * stops at the first unreadable read: nothing is appended on that path and the
 * failure surfaces the provider's own identity (never a `queue.*` code). A
 * `done` or `canceled` observation removes the entry through the F-1 removal
 * seam with reason `reconciled` (one append, one event, park withdrawal, no
 * cascade); every other observed state is retained and reported with its
 * observed state; a not-found item is retained and reported `unobserved` —
 * absence is not evidence that work landed (DEC-11). At most 100 entries are
 * examined (`truncated` plus an exact `remainder` beyond the cap), and no
 * entry beyond the cap is read. Every examined entry is read before the first
 * removal, so an unreadable read always leaves a ledger with zero appended
 * records and zero removals — there is no partial-success path (AC-F5-4). A
 * repeat run converges truthfully: `checked` counts only entries that still
 * exist, so an already-removed ref appears in no list (AC-F5-9).
 */
export const reconcileQueueEntries = async (
  store: StateStorePort,
  input: {
    readonly ref?: string;
    readonly readTracker: (ref: string) => Promise<QueueTrackerRead>;
    readonly recordedAt: string;
    readonly nowMs: number;
    readonly fenceToken: () => string;
  },
): Promise<QueueReconcileMutationResult> => {
  const fold = readQueueFold(store);
  if (!fold.ok) return fold;
  const existing = [...fold.value.entries]
    .map((entry) => entry.ref)
    .sort((left, right) => compareText(left, right));
  if (input.ref !== undefined) {
    const ref = canonicalQueueRef(input.ref);
    if (ref === undefined) {
      return {
        ok: false,
        kind: "input",
        code: "input.value.rejected",
        detail: `ref ${input.ref} is not a canonical work-item ref`,
      };
    }
    // A `--ref` naming a ref with no entry examines nothing and reports the
    // truthful noop (AC-F5-9's narrow-scope form).
    if (!existing.includes(ref)) {
      return ok({
        result: "noop",
        checked: 0,
        removed: [],
        retained: [],
        unobserved: [],
        removedRefs: [],
        truncated: false,
        remainder: 0,
      });
    }
    return reconcileSweep(store, {
      refs: [ref],
      total: 1,
      readTracker: input.readTracker,
      recordedAt: input.recordedAt,
      nowMs: input.nowMs,
      fenceToken: input.fenceToken,
    });
  }
  const examined = existing.slice(0, QUEUE_RECONCILE_MAX_ENTRIES);
  const remainder = existing.length - examined.length;
  return reconcileSweep(store, {
    refs: examined,
    total: existing.length,
    readTracker: input.readTracker,
    recordedAt: input.recordedAt,
    nowMs: input.nowMs,
    fenceToken: input.fenceToken,
    remainder,
  });
};

/**
 * The bounded sweep body: one read per examined entry, sequential, fail-closed.
 * The read pass completes for every examined entry before the first removal, so
 * an unreadable read always finds a ledger with zero appended records (F-5:
 * readable truth for every examined entry, or the run changes nothing).
 */
const reconcileSweep = async (
  store: StateStorePort,
  input: {
    readonly refs: readonly string[];
    readonly total: number;
    readonly readTracker: (ref: string) => Promise<QueueTrackerRead>;
    readonly recordedAt: string;
    readonly nowMs: number;
    readonly fenceToken: () => string;
    readonly remainder?: number;
  },
): Promise<QueueReconcileMutationResult> => {
  // Read pass: exactly one bounded read per examined entry, in canonical order,
  // no retry and no read past the failure. The provider identity surfaces
  // as-is with nothing appended (AC-F5-4, NFR-4).
  const observed = new Map<string, Extract<QueueTrackerRead, { ok: true }>>();
  for (const ref of input.refs) {
    // A member entry reconciles against its change ref (GH-310 DEC-2): the
    // tracker identity is the change, never the member repository suffix.
    const trackerRef = parseMemberRef(ref)?.changeRef ?? ref;
    const read = await input.readTracker(trackerRef);
    if (!read.ok) {
      return {
        ok: false,
        kind: "provider",
        code: read.failureCode,
        ...(read.source === undefined ? {} : { source: read.source }),
        ...(read.reason === undefined ? {} : { reason: read.reason }),
        ...(read.remedy === undefined ? {} : { remedy: read.remedy }),
        ...(read.summary === undefined ? {} : { summary: read.summary }),
      };
    }
    observed.set(ref, read);
  }
  // Removal pass: every stale observation goes through the ordinary F-1
  // removal seam, so the delivered refusal set applies as-is.
  const removed: QueueReconcileRemoved[] = [];
  const removedRefs: string[] = [];
  const retained: QueueReconcileRetained[] = [];
  const unobserved: string[] = [];
  for (const ref of input.refs) {
    const read = observed.get(ref);
    if (read === undefined) continue;
    if (read.kind === "not-found") {
      unobserved.push(ref);
      continue;
    }
    if (!(QUEUE_RECONCILE_STALE_STATES as readonly string[]).includes(read.deliveryState)) {
      retained.push({ ref, deliveryState: read.deliveryState });
      continue;
    }
    const removal = removeQueueEntry(store, {
      ref,
      reason: "reconciled",
      recordedAt: input.recordedAt,
      nowMs: input.nowMs,
      fenceToken: input.fenceToken(),
    });
    if (!removal.ok) return removal;
    removed.push({ ref, reason: "reconciled" });
    removedRefs.push(ref);
  }
  return ok({
    result: removed.length > 0 ? "removed" : "noop",
    checked: input.refs.length,
    removed,
    retained,
    unobserved,
    removedRefs,
    truncated: (input.remainder ?? 0) > 0,
    remainder: input.remainder ?? 0,
  });
};

/* ------------------------------ lease ledger ------------------------------ */

/** One verified active-lease read: the folded live holders plus the raw history. */
export type QueueActiveLeaseRead =
  | {
      readonly ok: true;
      readonly records: readonly QueueLeaseRecord[];
      readonly active: readonly QueueActiveLease[];
      readonly evidence: StateReadEvidence;
    }
  | {
      readonly ok: false;
      readonly reason: QueueReadReason;
      readonly code: StateFailureCode;
    };

type TolerantActiveLeaseRead =
  | QueueActiveLeaseRead
  | { readonly ok: false; readonly ownRecord: string };

/**
 * GH-585 record-level tolerance for the resuming path: a malformed lease
 * record under another lane's key contributes no lease instead of tearing the
 * whole read. When `refuseOwnMalformed` is true, the requesting lane's own
 * malformed key is returned so the claim can refuse naming the lane and
 * bounded record key.
 */
const readActiveLeasesTolerant = (
  store: StateStorePort,
  nowMs: number,
  repository: string,
  ref: string,
  refuseOwnMalformed: boolean,
): TolerantActiveLeaseRead => {
  const snapshot = verifiedSnapshot(store);
  if (!snapshot.ok) {
    return {
      ok: false,
      reason: reasonFor(snapshot.error.code),
      code: snapshot.error.code,
    };
  }
  const records: QueueLeaseRecord[] = [];
  const ownKey = queueLaneLeaseRecordKey(repository, ref);
  for (const ledgerRecord of snapshot.value.records) {
    if (!ledgerRecord.key.startsWith(QUEUE_LEASE_KEY_PREFIX)) continue;
    const payload = ledgerRecord.payload;
    if (
      ledgerRecord.kind === QUEUE_LEASE_RECORD_KIND &&
      isPlainRecord(payload) &&
      payload.schema === QUEUE_LEASE_SCHEMA &&
      isLeaseRecord(payload)
    ) {
      records.push(payload);
      continue;
    }
    if (refuseOwnMalformed && ledgerRecord.key === ownKey) {
      return { ok: false, ownRecord: ownKey };
    }
  }
  const active = foldActiveLeases(records, nowMs);
  if (active === undefined) {
    return { ok: false, reason: "torn", code: "state.store.torn" };
  }
  return { ok: true, records, active, evidence: snapshot.value.evidence };
};

/** Read the verified lease history and fold it to at most one holder per repo. */
export const readActiveLeases = (
  store: StateStorePort,
  nowMs: number,
  options?: {
    readonly resuming?: { readonly repository: string; readonly ref: string };
  },
): QueueActiveLeaseRead => {
  if (options?.resuming !== undefined) {
    const tolerant = readActiveLeasesTolerant(
      store,
      nowMs,
      options.resuming.repository,
      options.resuming.ref,
      false,
    );
    if (tolerant.ok) return tolerant;
    if ("ownRecord" in tolerant) {
      return { ok: false, reason: "torn", code: "state.store.torn" };
    }
    return tolerant;
  }
  const read = readRecords(store, LEASE_SPEC);
  if (!read.ok) return read;
  const active = foldActiveLeases(read.records, nowMs);
  if (active === undefined) {
    return { ok: false, reason: "torn", code: "state.store.torn" };
  }
  return { ok: true, records: read.records, active, evidence: read.evidence };
};

/** One lease outcome: the landed record plus an optional takeover incident. */
export type QueueClaimOutcome = {
  readonly result: "claimed" | "renewed" | "taken-over";
  readonly lease: QueueLeaseRecord;
  readonly incident?: QueueIncidentRecord;
  /** Soft same-repository overlaps admitted and reported (GH-439 PH-02). */
  readonly softOverlaps?: readonly {
    readonly ref: string;
    readonly paths: readonly string[];
    readonly conflict: ContractConflictPayload;
  }[];
};

/** One release outcome: the landed record, or noop with no lease held. */
export type QueueReleaseOutcome = {
  readonly result: "released" | "parked" | "noop";
  readonly lease?: QueueLeaseRecord;
  readonly park?: QueueParkRecord;
  /** The operator pause-close frame disclosure (GH-557 AC-06), when a producer closed one. */
  readonly capsule?: CapsuleDisclosure;
};

/** A lease refusal cannot be a dependency cycle; it reuses the intent refusals. */
export type QueueLeaseFailure =
  | QueueIntentFailure
  | {
      /**
       * GH-585 internal retryable signal: a resuming claim observed a live
       * lease with no pre-fence declared-scope entry. The composition
       * re-resolves live scopes outside the fence and claims again; this is
       * never a user-facing refusal.
       */
      readonly ok: false;
      readonly kind: "internal";
      readonly code: "resume.scope-refresh";
      readonly detail: string;
      readonly liveRef: string;
    }
  | {
      readonly ok: false;
      readonly kind: "queue";
      readonly code: "queue.lease-conflict";
      readonly conflict: QueueLeaseConflict;
      readonly detail: string;
    }
  | {
      /** The dispatch caller's same-ref refusal: a live lease under ANY holder. */
      readonly ok: false;
      readonly kind: "queue";
      readonly code: "queue.single-flight";
      readonly holder: string;
      readonly detail: string;
    }
  | {
      readonly ok: false;
      readonly kind: "queue";
      readonly code: "queue.precondition.unmet";
      readonly reason: string;
      readonly detail?: string;
    }
  | {
      readonly ok: false;
      readonly kind: "queue";
      readonly code: "queue.park-condition-stuck";
      readonly detail?: string;
    }
  | {
      readonly ok: false;
      readonly kind: "queue";
      readonly code: "queue.budget-unmet";
      readonly detail: string;
    }
  | {
      readonly ok: false;
      readonly kind: "queue";
      readonly code: "queue.sync-budget-exhausted";
      readonly detail: string;
    };

export type QueueClaimResult =
  | { readonly ok: true; readonly value: QueueClaimOutcome }
  | QueueLeaseFailure;

export type QueueReleaseResult =
  | { readonly ok: true; readonly value: QueueReleaseOutcome }
  | QueueLeaseFailure;

/**
 * One live lane's declared scope as the composition resolved it BEFORE the
 * fence (GH-472 AC-03, DEC-05): `unreadable` marks a live lane whose contract or
 * plan exists but could not be read or did not validate; `provisioning` marks a
 * freshly claimed live lane whose durable lane fact is not yet readable (GH-686),
 * retried pending rather than refused immediately.
 */
export type QueueLiveDeclaredScope =
  | {
      readonly ref: string;
      readonly status: "resolved";
      readonly scope: PlanScope;
      /** The compiled scope with effective lock classes and repository identity. */
      readonly compiled?: CompiledContractScope;
      /** The recorded queue lane/lease repository identity; absent compares conservative. */
      readonly repository?: string;
    }
  | { readonly ref: string; readonly status: "provisioning" }
  | { readonly ref: string; readonly status: "unreadable" };

/**
 * The optional admission-by-declared-paths input (GH-472 AC-03, DEC-04).
 *
 * The composition reads every live lane's scope and the requesting ref's own
 * scope before the fence, then hands the resolved facts to the claim; only this
 * pure comparison runs inside it. Absent keeps the delivered numeric-cap
 * admission byte-for-byte. `PlanScope` keeps the typed `files`/`packages`/
 * `folders` buckets so a declared folder or glob still covers a file inside it
 * (RFIND-20).
 */
export type QueueDeclaredScope = {
  readonly requestedScope: PlanScope;
  readonly live: readonly QueueLiveDeclaredScope[];
  /** The requesting ref's compiled scope with effective lock classes. */
  readonly requestedCompiled?: CompiledContractScope;
  /** The requesting repository identity; absent compares conservatively as same. */
  readonly requestedRepository?: string;
};

type StaleSessionState = "working" | "idle" | "unknown";

type StaleSessionConfirmation = {
  readonly state: StaleSessionState;
  readonly sessionId?: string;
};

type InternalClaimOptions = {
  readonly requestingScopeUnreadable?: boolean;
  readonly deferStaleConfirmation?: boolean;
  readonly staleConfirmation?: StaleSessionConfirmation;
  /**
   * GH-686: the claim's retry budget is spent and this attempt re-decided from
   * the observed live leases; a still-pending declared-scope mismatch refuses
   * with the pinned unresolved detail instead of requesting another round.
   */
  readonly scopeRetryExhausted?: "snapshot-fixed" | "retry-exhausted";
};

type ClaimPending =
  | {
      readonly kind: "scope-mismatch";
      readonly missingRefs: readonly string[];
      readonly lease: QueueActiveLease;
    }
  | { readonly kind: "stale-confirmation-needed"; readonly lease: QueueActiveLease };

type QueueClaimAttempt =
  | { readonly kind: "decision"; readonly result: QueueClaimResult }
  | { readonly kind: "bridge-exhausted"; readonly result: QueueLeaseFailure }
  | ClaimPending;

const attemptDecision = (result: QueueClaimResult): QueueClaimAttempt => ({
  kind: "decision",
  result,
});

const claimAttemptOf = (outcome: QueueClaimResult | ClaimPending): QueueClaimAttempt => {
  if (
    "kind" in outcome &&
    (outcome.kind === "scope-mismatch" || outcome.kind === "stale-confirmation-needed")
  ) {
    return outcome;
  }
  return attemptDecision(outcome as QueueClaimResult);
};

const scopeUnresolvedFailure = (
  lease: QueueActiveLease,
  cause: "snapshot-fixed" | "retry-exhausted",
): QueueLeaseFailure => ({
  ok: false,
  kind: "queue",
  code: "queue.lease-conflict",
  conflict: leaseConflict(lease),
  detail: conflictDetail(lease, { suffix: `; scope:unresolved; ref:${lease.ref}; cause:${cause}` }),
});

/** True when a declared scope names no path in any bucket. */
const scopeIsEmpty = (scope: PlanScope): boolean =>
  (scope.files ?? []).length === 0 &&
  (scope.packages ?? []).length === 0 &&
  (scope.folders ?? []).length === 0;

/** The typed declared scope as the pure overlap engine's one-phase document. */
const scopePlanOf = (ref: string, scope: PlanScope): PlanDocument => ({
  schemaVersion: PLAN_SCHEMA_VERSION,
  workItemRef: ref,
  tier: { name: "lite" },
  phases: [{ id: 1, title: ref, kind: "delivery", scope }],
});

type ConflictDetailPrefix = {
  readonly holder: string;
  readonly leaseId?: string;
  readonly heartbeatAgeMs?: number;
  readonly earliestTakeoverAt?: string;
};

type ConflictDetailOptions = {
  readonly suffix?: string;
  readonly overlap?: {
    readonly refs: readonly string[];
    readonly shared: readonly string[];
  };
};

const CONFLICT_TRUNCATION_MARKER = "..." as const;

const shortenConflictFieldValue = (value: string, maxLength: number): string => {
  if (maxLength >= value.length) return value;
  if (maxLength <= 0) return "";
  if (maxLength < 3) return value.slice(0, maxLength);
  return `${value.slice(0, maxLength - 3)}${CONFLICT_TRUNCATION_MARKER}`;
};

const renderConflictPrefix = (
  holder: string,
  lease: string | undefined,
  age: string | undefined,
  earliest: string | undefined,
): string => {
  const parts = [`holder:${holder}`];
  if (lease !== undefined) parts.push(`lease:${lease}`);
  if (age !== undefined) parts.push(`heartbeatAgeMs:${age}`);
  if (earliest !== undefined) parts.push(`earliestTakeoverAt:${earliest}`);
  return parts.join("; ");
};

const renderOptionalConflictList = (items: readonly string[], keep: number): string => {
  if (keep >= items.length) return items.join(",");
  if (keep === 0) return CONFLICT_TRUNCATION_MARKER;
  return `${items.slice(0, keep).join(",")},${CONFLICT_TRUNCATION_MARKER}`;
};

const overlapConflictSuffix = (
  prefixLength: number,
  refs: readonly string[],
  shared: readonly string[],
): string | undefined => {
  const full = `; overlap:${refs.join(",")}; shared:${shared.join(",")}`;
  if (prefixLength + full.length <= QUEUE_MAX_DETAIL_CHARS) return full;
  let best:
    | { readonly text: string; readonly total: number; readonly refsKept: number }
    | undefined;
  for (let refsKept = refs.length; refsKept >= 0; refsKept -= 1) {
    const refsText = renderOptionalConflictList(refs, refsKept);
    const fixed = `; overlap:${refsText}; shared:`;
    for (let sharedKept = shared.length; sharedKept >= 0; sharedKept -= 1) {
      const text = `${fixed}${renderOptionalConflictList(shared, sharedKept)}`;
      if (prefixLength + text.length > QUEUE_MAX_DETAIL_CHARS) continue;
      const total = refsKept + sharedKept;
      if (
        best === undefined ||
        total > best.total ||
        (total === best.total && refsKept > best.refsKept)
      ) {
        best = { text, total, refsKept };
      }
      break;
    }
  }
  return best?.text;
};

/**
 * The one bounded `queue.lease-conflict` detail builder (GH-611 API-1, DEC-09).
 *
 * A detail that already fits within `QUEUE_MAX_DETAIL_CHARS` is byte-identical.
 * Otherwise the stable prefix field values are shortened in place from
 * `earliestTakeoverAt`, then `heartbeatAgeMs`, then `lease`, preserving
 * `holder`, each field key and the required condition, ref and cause tokens.
 * When an overlap arm's sorted refs and shared paths still do not fit, both
 * comma lists are cut to the largest fitting whole-item prefix with a
 * deterministic marker, preserving both `overlap:` and `shared:` tokens.
 */
const boundedConflictDetail = (
  prefix: ConflictDetailPrefix,
  options: ConflictDetailOptions = {},
): string => {
  let lease = prefix.leaseId;
  let age = prefix.heartbeatAgeMs === undefined ? undefined : String(prefix.heartbeatAgeMs);
  let earliest = prefix.earliestTakeoverAt;
  const rendered = (): string => renderConflictPrefix(prefix.holder, lease, age, earliest);
  if (options.overlap !== undefined) {
    const refs = [...new Set(options.overlap.refs)].sort(compareText);
    const shared = [...new Set(options.overlap.shared)].sort(compareText);
    const fullSuffix = `; overlap:${refs.join(",")}; shared:${shared.join(",")}`;
    const fitsOrTruncates = (): string | undefined => {
      const value = rendered();
      if (value.length + fullSuffix.length <= QUEUE_MAX_DETAIL_CHARS) {
        return `${value}${fullSuffix}`;
      }
      return undefined;
    };
    const initial = fitsOrTruncates();
    if (initial !== undefined) return initial;
    const shorten = (value: string | undefined, set: (next: string) => void): void => {
      if (value === undefined) return;
      const excess = rendered().length + fullSuffix.length - QUEUE_MAX_DETAIL_CHARS;
      if (excess <= 0) return;
      set(shortenConflictFieldValue(value, Math.max(0, value.length - excess)));
    };
    shorten(earliest, (next) => {
      earliest = next;
    });
    const afterEarliest = fitsOrTruncates();
    if (afterEarliest !== undefined) return afterEarliest;
    shorten(age, (next) => {
      age = next;
    });
    const afterAge = fitsOrTruncates();
    if (afterAge !== undefined) return afterAge;
    shorten(lease, (next) => {
      lease = next;
    });
    const afterLease = fitsOrTruncates();
    if (afterLease !== undefined) return afterLease;
    const value = rendered();
    const suffix = overlapConflictSuffix(value.length, refs, shared);
    if (suffix !== undefined) return `${value}${suffix}`;
    return `${value}; overlap:${CONFLICT_TRUNCATION_MARKER}; shared:${CONFLICT_TRUNCATION_MARKER}`.slice(
      0,
      QUEUE_MAX_DETAIL_CHARS,
    );
  }
  const suffix = options.suffix ?? "";
  const full = `${rendered()}${suffix}`;
  if (full.length <= QUEUE_MAX_DETAIL_CHARS) return full;
  for (const field of ["earliest", "age", "lease"] as const) {
    const excess = rendered().length + suffix.length - QUEUE_MAX_DETAIL_CHARS;
    if (excess <= 0) break;
    if (field === "earliest" && earliest !== undefined) {
      earliest = shortenConflictFieldValue(earliest, Math.max(0, earliest.length - excess));
    } else if (field === "age" && age !== undefined) {
      age = shortenConflictFieldValue(age, Math.max(0, age.length - excess));
    } else if (field === "lease" && lease !== undefined) {
      lease = shortenConflictFieldValue(lease, Math.max(0, lease.length - excess));
    }
  }
  const detail = `${rendered()}${suffix}`;
  return detail.length <= QUEUE_MAX_DETAIL_CHARS ? detail : detail.slice(0, QUEUE_MAX_DETAIL_CHARS);
};

/** The bounded conflict envelope for one live lease (the stable fields). */
const conflictDetail = (lease: QueueActiveLease, options: ConflictDetailOptions = {}): string => {
  const conflict = leaseConflict(lease);
  return boundedConflictDetail(
    {
      holder: conflict.holder,
      leaseId: conflict.leaseId,
      heartbeatAgeMs: conflict.heartbeatAgeMs,
      earliestTakeoverAt: conflict.earliestTakeoverAt,
    },
    options,
  );
};

/**
 * The declared-scope admission verdict (GH-472 AC-03, PROOF-03; GH-611 A-1).
 *
 * A live `repo-exclusive` lease fills every slot. A live lane whose scope entry
 * is absent, or a fresh claim's `provisioning` entry, is a `mismatch` resolved
 * outside the fence by the claim invocation; one whose entry is `unreadable`
 * fails CLOSED. A live lane whose declared paths
 * share a path with the request refuses `queue.lease-conflict` naming every
 * overlapping ref and shared path; an empty scope on either side contributes
 * nothing. The numeric cap is never consulted here: disjoint lanes are admitted
 * whatever the cap.
 */
type QueueSoftOverlapEntry = {
  readonly ref: string;
  readonly paths: readonly string[];
  readonly conflict: ContractConflictPayload;
};

type DeclaredScopeVerdict =
  | { readonly kind: "ok"; readonly softOverlaps?: readonly QueueSoftOverlapEntry[] }
  | { readonly kind: "refusal"; readonly failure: QueueLeaseFailure }
  | {
      readonly kind: "mismatch";
      readonly missingRefs: readonly string[];
      readonly lease: QueueActiveLease;
    };

const sameRepositoryIdentity = (left: string | undefined, right: string | undefined): boolean =>
  left === undefined || right === undefined || left === right;

const declaredLiveRepository = (
  live: readonly QueueLiveDeclaredScope[],
  ref: string,
): string | undefined => {
  const entry = live.find((candidate) => candidate.ref === ref);
  return entry !== undefined && entry.status === "resolved" ? entry.repository : undefined;
};

/** Compile a legacy PlanScope into a hard-locked scope when no compiled scope was supplied. */
const compiledScopeOfPlanScope = (
  ref: string,
  scope: PlanScope,
  repository: string | undefined,
): CompiledContractScope => {
  const seen = new Set<string>();
  const paths: { path: string; access: "write"; edit: "modify"; lockClass: "hard" }[] = [];
  for (const descriptor of [
    ...(scope.files ?? []),
    ...(scope.folders ?? []),
    ...(scope.packages ?? []),
  ]) {
    const path = descriptor.trim().replaceAll("\\", "/");
    if (path.length === 0 || seen.has(path)) continue;
    seen.add(path);
    paths.push({ path, access: "write", edit: "modify", lockClass: "hard" });
  }
  return {
    ref,
    ...(repository === undefined ? {} : { repository }),
    paths,
  };
};

const declaredScopeVerdict = (
  allLive: readonly QueueActiveLease[],
  scope: QueueDeclaredScope,
  ref: string,
  resuming: boolean,
): DeclaredScopeVerdict => {
  // Same-repository filtering: a live lane in another recorded repository
  // contributes no lock, while an absent identity compares conservatively same.
  const live = allLive.filter(
    (lease) =>
      sameRepositoryIdentity(scope.requestedRepository, lease.repository) &&
      sameRepositoryIdentity(
        scope.requestedRepository,
        declaredLiveRepository(scope.live, lease.ref) ?? lease.repository,
      ),
  );
  for (const lease of live) {
    if (lease.scope !== "repo-exclusive") continue;
    return {
      kind: "refusal",
      failure: {
        ok: false,
        kind: "queue",
        code: "queue.lease-conflict",
        conflict: leaseConflict(lease),
        detail: conflictDetail(lease, { suffix: `; scope:repo-exclusive; ref:${lease.ref}` }),
      },
    };
  }
  const missing = live.filter(
    (lease) => !scope.live.some((candidate) => candidate.ref === lease.ref),
  );
  if (missing.length > 0) {
    const first = missing[0] as QueueActiveLease;
    return {
      kind: "mismatch",
      missingRefs: [...new Set(missing.map((lease) => lease.ref))].sort(compareText),
      lease: first,
    };
  }
  const requested = scope.requestedScope;
  const requestedCompiled =
    scope.requestedCompiled ?? compiledScopeOfPlanScope(ref, requested, scope.requestedRepository);
  const requestedEmpty = scopeIsEmpty(requested) && requestedCompiled.paths.length === 0;
  const overlapping: { readonly lease: QueueActiveLease; readonly paths: readonly string[] }[] = [];
  const softOverlaps: QueueSoftOverlapEntry[] = [];
  const provisioning: QueueActiveLease[] = [];
  for (const lease of live) {
    const entry = scope.live.find((candidate) => candidate.ref === lease.ref);
    if (entry === undefined) {
      // Defensive: the missing-entry scan above handles every absent entry.
      if (resuming) {
        return {
          kind: "mismatch",
          missingRefs: [lease.ref],
          lease,
        };
      }
      return {
        kind: "refusal",
        failure: {
          ok: false,
          kind: "queue",
          code: "queue.lease-conflict",
          conflict: leaseConflict(lease),
          detail: conflictDetail(lease, {
            suffix: `; scope:unresolved; ref:${lease.ref}`,
          }),
        },
      };
    }
    if (entry.status === "unreadable") {
      // GH-585 DEC-03: another live lane's unreadable declared-scope entry
      // contributes no scope to a resuming lane instead of refusing it.
      if (resuming) continue;
      return {
        kind: "refusal",
        failure: {
          ok: false,
          kind: "queue",
          code: "queue.lease-conflict",
          conflict: leaseConflict(lease),
          detail: conflictDetail(lease, {
            suffix: `; scope:unreadable; ref:${lease.ref}`,
          }),
        },
      };
    }
    if (entry.status === "provisioning") {
      // GH-686: a freshly claimed live lane whose durable scope fact is not yet
      // readable is retryable pending — re-resolved outside the fence each
      // claim-fence round — never an immediate fail-closed refusal. A resuming
      // lane keeps its GH-585 tolerance and contributes no scope.
      if (resuming) continue;
      provisioning.push(lease);
      continue;
    }
    const entryCompiled =
      entry.compiled ??
      compiledScopeOfPlanScope(
        lease.ref,
        entry.scope,
        entry.repository ?? lease.repository ?? scope.requestedRepository,
      );
    if (requestedEmpty || (scopeIsEmpty(entry.scope) && entryCompiled.paths.length === 0)) continue;
    const overlap = computePlanOverlap({
      refA: ref,
      planA: scopePlanOf(ref, requested),
      refB: lease.ref,
      planB: scopePlanOf(lease.ref, entry.scope),
    });
    const conflict = evaluateContractConflict(requestedCompiled, entryCompiled);
    if (conflict.reason === "different-repository") continue;
    const hard =
      conflict.verdict === "serialize" ||
      (conflict.reason === "no-overlap" && overlap.verdict === "run-in-sequence");
    if (!hard) {
      if (
        conflict.overlappingPaths.length > 0 &&
        (conflict.reason === "soft-overlap" || conflict.reason === "read-only-overlap")
      ) {
        softOverlaps.push({
          ref: lease.ref,
          paths: conflict.overlappingPaths,
          conflict,
        });
      }
      continue;
    }
    const paths = [...new Set([...conflict.overlappingPaths, ...overlap.overlappingPaths])].sort(
      compareText,
    );
    overlapping.push({ lease, paths });
  }
  if (provisioning.length > 0) {
    const first = provisioning[0] as QueueActiveLease;
    return {
      kind: "mismatch",
      missingRefs: [...new Set(provisioning.map((lease) => lease.ref))].sort(compareText),
      lease: first,
    };
  }
  if (overlapping.length === 0) {
    return softOverlaps.length === 0
      ? { kind: "ok" }
      : { kind: "ok", softOverlaps: [...softOverlaps].sort((a, b) => compareText(a.ref, b.ref)) };
  }
  const first = overlapping[0] as (typeof overlapping)[number];
  const refs = [...new Set(overlapping.map((entry) => entry.lease.ref))].sort(compareText);
  const shared = [...new Set(overlapping.flatMap((entry) => entry.paths))].sort(compareText);
  return {
    kind: "refusal",
    failure: {
      ok: false,
      kind: "queue",
      code: "queue.lease-conflict",
      conflict: leaseConflict(first.lease),
      detail: conflictDetail(first.lease, { overlap: { refs, shared } }),
    },
  };
};

const entryRepository = (
  fold: QueueGraphFold,
  ref: string,
):
  | { readonly ok: true; readonly repository: string; readonly record: QueueEntryRecord }
  | QueueLeaseFailure => {
  const entry = entryOf(fold, ref);
  if (entry === undefined) {
    return { ok: false, kind: "queue", code: "queue.entry.unobserved", ref };
  }
  if (entry.repository === undefined) {
    return {
      ok: false,
      kind: "queue",
      code: "queue.precondition.unmet",
      reason: "not-ready",
      detail: "repository-binding-unresolved",
    };
  }
  return { ok: true, repository: entry.repository, record: entry };
};

const leasePayload = (record: QueueLeaseRecord): StateJsonValue =>
  record as unknown as StateJsonValue;

const incidentPayload = (record: QueueIncidentRecord): StateJsonValue =>
  record as unknown as StateJsonValue;

const runClaimFence = (
  store: StateStorePort,
  fenceToken: string,
  body: (handle: StateFenceHandle) => QueueClaimResult | ClaimPending,
): QueueClaimAttempt => {
  const acquired = store.acquireFence(fenceToken);
  if (!acquired.ok) return attemptDecision(stateFailureOf(acquired.error));
  try {
    const outcome = body(acquired.value.handle);
    return claimAttemptOf(outcome);
  } finally {
    store.releaseFence(acquired.value.handle);
  }
};

/** The generic fenced body for the removal-family results (GH-292). */
const withRemovalFence = <T>(
  store: StateStorePort,
  fenceToken: string,
  body: (handle: StateFenceHandle) => { readonly ok: true; readonly value: T } | QueueLeaseFailure,
): { readonly ok: true; readonly value: T } | QueueLeaseFailure => {
  const acquired = store.acquireFence(fenceToken);
  if (!acquired.ok) return stateFailureOf(acquired.error);
  try {
    return body(acquired.value.handle);
  } finally {
    store.releaseFence(acquired.value.handle);
  }
};

const runReleaseFence = (
  store: StateStorePort,
  fenceToken: string,
  body: (handle: StateFenceHandle) => QueueReleaseResult,
): QueueReleaseResult => {
  const acquired = store.acquireFence(fenceToken);
  if (!acquired.ok) return stateFailureOf(acquired.error);
  try {
    return body(acquired.value.handle);
  } finally {
    store.releaseFence(acquired.value.handle);
  }
};

const appendLeaseRecords = (
  store: StateStorePort,
  handle: StateFenceHandle,
  appends: readonly StateAppendRequest[],
  scope?: QueueFenceScope,
): { readonly ok: true; readonly sequences: readonly number[] } | QueueLeaseFailure => {
  let beforeRecords: readonly StateRecord[];
  if (scope !== undefined) {
    const q = scopeEnsureQueue(scope);
    if (!q.ok) return stateFailureOf(q.error);
    const current = currentScopeRaw(scope, q);
    if (!current.ok) return stateFailureOf(current.error);
    beforeRecords = current.records;
  } else {
    const before = store.readRecords("queue.");
    if (!before.ok) return stateFailureOf(before.error);
    beforeRecords = before.value.records;
  }
  const appended: StateAppendOutcome[] = [];
  for (const append of appends) {
    const outcome = store.append(handle, append);
    if (!outcome.ok) return stateFailureOf(outcome.error);
    appended.push(outcome.value);
  }
  const expected = appends.map((append) => ({
    kind: append.kind,
    recordKey: append.recordKey,
  }));
  const verification =
    scope === undefined
      ? verifyAppends(store, beforeRecords, appended, expected)
      : verifyQueueAppendsBounded(store, scope, beforeRecords, appended, expected, appends);
  if (verification !== undefined) return verification;
  return { ok: true, sequences: appended.map((outcome) => outcome.sequence) };
};

const newLeaseRecord = (input: {
  readonly operation: QueueLeaseRecord["operation"];
  readonly repository: string;
  readonly holder: string;
  readonly ref: string;
  readonly runner: string;
  readonly weightClass: QueueWeightClass;
  readonly ttlMs: number;
  readonly nowIso: string;
  readonly acquiredAt?: string;
  readonly leaseId?: string;
  readonly takeover?: QueueLeaseRecord["takeover"];
  readonly scope?: QueueLeaseScope;
  readonly capacityBasis?: QueueLeaseRecord["capacityBasis"];
  readonly effectId?: QueueLeaseRecord["effectId"];
  readonly releaseEvidence?: QueueLeaseRecord["releaseEvidence"];
}): QueueLeaseRecord => ({
  schema: QUEUE_LEASE_SCHEMA,
  leaseId: input.leaseId ?? makeLeaseId(input.repository, input.holder, input.nowIso),
  scope: input.scope ?? claimScope(),
  repository: input.repository,
  holder: input.holder,
  ref: input.ref,
  runner: input.runner,
  weightClass: input.weightClass,
  operation: input.operation,
  acquiredAt: input.acquiredAt ?? input.nowIso,
  heartbeatAt: input.nowIso,
  ttlMs: input.ttlMs,
  recordedAt: input.nowIso,
  ...(input.takeover === undefined ? {} : { takeover: input.takeover }),
  ...(input.capacityBasis === undefined ? {} : { capacityBasis: input.capacityBasis }),
  ...(input.effectId === undefined ? {} : { effectId: input.effectId }),
  ...(input.releaseEvidence === undefined ? {} : { releaseEvidence: input.releaseEvidence }),
});

/**
 * Claim one repository for one holder with the two-stage contract.
 *
 * The caller supplies the pre-fence precondition (parks and the five
 * non-exclusivity readiness conditions); `repo-free` is never part of it. Inside
 * the fence the verified lease history is re-read: a live lease held by another
 * holder refuses `queue.lease-conflict`, a stale lease is taken over with full
 * evidence plus a `lease-stale-takeover` incident, and the caller's own lease
 * is renewed when it already records the requested ref (GH-292 renewal
 * narrowing: one `(repository, ref, holder)` — the recorded ref is never
 * rewritten, so an own-holder claim for a different ref refuses
 * `queue.lease-conflict` like any other holder's). Every append is verified
 * post-append.
 */
type ClaimQueueLeaseRequest = {
  readonly ref: string;
  readonly holder: string;
  readonly runner: string;
  readonly weightClass: QueueWeightClass;
  readonly ttlMs?: number;
  readonly nowIso: string;
  readonly nowMs: number;
  readonly fenceToken: string;
  /** The injected owner hold; active refuses before the fence is acquired. */
  readonly ownerHold?: OwnerHoldFact;
  readonly precheck?: () => QueueClaimPrecondition;
  /**
   * The dispatch caller's no-renewal flag (GH-347 TDR-0050): a live same-ref
   * lease under ANY holder — including this caller's own holder — refuses
   * `queue.single-flight` inside the fence. The sibling `queue claim` omits
   * it and keeps its delivered own-holder renewal.
   */
  readonly noRenewal?: boolean;
  /**
   * The dispatch family's lane mode (GH-412 F-1, F-2, F-3, F-4, DEC-1): the
   * claim acquires the `worktree` scope under the per-lane key and decides
   * the cap, the declared budget, and the sync-iteration verdict inside the
   * fence. Absent keeps today's `repo-exclusive` repository-key claim, which
   * the operator `queue claim` and the daemon use; the production dispatch
   * binding always supplies the mode.
   */
  readonly lane?: {
    readonly maxConcurrentLanes: number;
    readonly minPaidBalancePerLane: number;
    readonly paidBalance?: number;
    /**
     * GH-549: the dispatch resume fact. True only when the CLI resolved a
     * recorded lane carrying a session identity for `--resume-prompt`; step 4
     * then skips only the consumed-iteration refusal. Default false keeps
     * the fresh-dispatch refusal unchanged.
     */
    readonly resume?: boolean;
  };
  /**
   * The admission-by-declared-paths input (GH-472 AC-03). Supplied only by a
   * lane composition that resolved every live lane's scope before the fence;
   * absent keeps the delivered numeric-cap admission unchanged.
   */
  readonly declaredScope?: QueueDeclaredScope;
  /**
   * GH-611 API-1: the requesting ref's own declared scope could not be read;
   * the delivered numeric-cap admission stands and names the condition.
   */
  readonly requestingScopeUnreadable?: boolean;
};

const claimQueueLeaseAttempt = (
  store: StateStorePort,
  request: ClaimQueueLeaseRequest & InternalClaimOptions,
): QueueClaimAttempt => {
  if (request.holder.length === 0) {
    return attemptDecision({
      ok: false,
      kind: "input",
      code: "input.value.rejected",
      detail: "holder is empty",
    });
  }
  if (request.ownerHold?.active === true) {
    return attemptDecision({
      ok: false,
      kind: "queue",
      code: "queue.precondition.unmet",
      reason: "owner-hold",
      detail: ownerHoldDetail(request.ownerHold),
    });
  }
  if (request.precheck !== undefined) {
    const pre = request.precheck();
    if (!pre.ok) {
      if (pre.code === "queue.park-condition-stuck") {
        return attemptDecision({
          ok: false,
          kind: "queue",
          code: pre.code,
          ...(pre.detail === undefined ? {} : { detail: pre.detail }),
        });
      }
      return attemptDecision({
        ok: false,
        kind: "queue",
        code: pre.code,
        reason: pre.reason,
        ...(pre.detail === undefined ? {} : { detail: pre.detail }),
      });
    }
  }
  const recent = store.readRecentRecords !== undefined;
  let preFoldValue: QueueGraphFold;
  if (recent) {
    const snapshot = readQueueFenceSnapshot(store);
    if (!snapshot.ok) return attemptDecision(intentReadFailure(store, snapshot.error));
    const folded = foldFromVerifiedSnapshot(
      snapshotOfRaw(snapshot.value.raw, snapshot.value.evidence),
      store.identity.stateDirectory,
    );
    if (!folded.ok) return attemptDecision(folded);
    preFoldValue = folded.value;
  } else {
    const fold = readQueueFold(store);
    if (!fold.ok) return attemptDecision(fold);
    preFoldValue = fold.value;
  }
  const ref = canonicalQueueRef(request.ref);
  if (ref === undefined) {
    return attemptDecision({
      ok: false,
      kind: "input",
      code: "input.value.rejected",
      detail: `ref ${request.ref} is not canonical`,
    });
  }
  const resolved = entryRepository(preFoldValue, ref);
  if (!resolved.ok) return attemptDecision(resolved);
  const repository = resolved.repository;
  const ttlMs = request.ttlMs ?? QUEUE_DEFAULT_LEASE_TTL_MS;
  if (!Number.isInteger(ttlMs) || ttlMs <= 0) {
    return attemptDecision({
      ok: false,
      kind: "input",
      code: "input.value.rejected",
      detail: "ttlMs must be positive",
    });
  }

  const evaluateClaim = (
    handle: StateFenceHandle,
    scope: QueueFenceScope | undefined,
    activeRead: TolerantActiveLeaseRead,
    syncReadFor: (() => ReturnType<typeof readDispatchLaneSyncs>) | undefined,
  ): QueueClaimResult | ClaimPending => {
    const append = (appends: readonly StateAppendRequest[]) =>
      appendLeaseRecords(store, handle, appends, scope);
    const resuming = request.lane?.resume === true;
    if (!activeRead.ok) {
      if ("ownRecord" in activeRead) {
        return {
          ok: false,
          kind: "queue",
          code: "queue.lease-conflict",
          conflict: {
            holder: "unreadable",
            leaseId: activeRead.ownRecord,
            acquiredAt: "",
            heartbeatAgeMs: 0,
            earliestTakeoverAt: "",
          },
          detail: `ref:${ref}; record:${activeRead.ownRecord}`,
        };
      }
      return stateFailureOf({
        ...activeRead,
        kind: "state",
        consequence: "not_landed",
        location: { path: store.identity.stateDirectory },
      });
    }
    const repositoryLeases = activeRead.active.filter((lease) => lease.repository === repository);
    const live = repositoryLeases.filter(
      (lease) => !isLeaseStale(lease.heartbeatAgeMs, lease.ttlMs),
    );
    // GH-412 F-2 step 1, and the delivered dispatch refusal: a live same-ref
    // lease under ANY holder refuses `queue.single-flight` inside the fence.
    const sameRefLive = live.find((lease) => lease.ref === ref);
    if (sameRefLive !== undefined && (request.noRenewal === true || request.lane !== undefined)) {
      return {
        ok: false,
        kind: "queue",
        code: "queue.single-flight",
        holder: sameRefLive.holder,
        detail: `holder:${sameRefLive.holder}; ref:${sameRefLive.ref}`,
      };
    }
    const lane = request.lane;
    if (lane !== undefined) {
      // Step 2: the per-repository cap. GH-417: stale leases stay counted as
      // quarantined capacity until evidence releases them; only the requesting
      // ref's own stale lease is excluded because its own renewal reuses that
      // slot. A (live or quarantined) `repo-exclusive` lease fills every slot;
      // the capacity text appears only above cap 1.
      const cap = lane.maxConcurrentLanes;
      const capacityLeases = repositoryLeases.filter((lease) => lease.ref !== ref);
      const liveCount = capacityLeases.some((lease) => lease.scope === "repo-exclusive")
        ? cap
        : capacityLeases.length;
      const declaredScope = request.declaredScope;
      const requestingScopeUnreadable = request.requestingScopeUnreadable === true;
      let admittedSoftOverlaps: readonly QueueSoftOverlapEntry[] | undefined;
      if (declaredScope !== undefined && !requestingScopeUnreadable) {
        // GH-472 AC-03: declared-path overlap decides, independent of the cap.
        // GH-611 A-1: a missing live-lease entry is a mismatch resolved
        // outside the fence inside this claim invocation, not a verdict; a
        // resuming claim composes the same mismatch (GH-585).
        const verdict = declaredScopeVerdict(live, declaredScope, ref, resuming);
        if (verdict.kind === "mismatch") {
          if (request.scopeRetryExhausted !== undefined) {
            return scopeUnresolvedFailure(verdict.lease, request.scopeRetryExhausted);
          }
          return {
            kind: "scope-mismatch",
            missingRefs: verdict.missingRefs,
            lease: verdict.lease,
          };
        }
        if (verdict.kind === "refusal") return verdict.failure;
        if (verdict.softOverlaps !== undefined) admittedSoftOverlaps = verdict.softOverlaps;
      } else if (liveCount >= cap) {
        const named = newestOtherRefLease(capacityLeases, ref) ?? capacityLeases[0];
        if (named !== undefined) {
          const conflict = leaseConflict(named);
          const capacity = cap > 1 ? `; cap:${String(cap)}; live:${String(liveCount)}` : "";
          const requesting = requestingScopeUnreadable ? "; requesting-scope:unreadable" : "";
          return {
            ok: false,
            kind: "queue",
            code: "queue.lease-conflict",
            conflict,
            detail: conflictDetail(named, { suffix: `; lane-cap${capacity}${requesting}` }),
          };
        }
      }
      // Step 3: the declared budget. Floor 0 always funds; a positive floor
      // with an absent or insufficient balance fails closed.
      const floor = lane.minPaidBalancePerLane;
      if (!budgetAdmits(floor, lane.paidBalance, liveCount)) {
        const balanceText = lane.paidBalance === undefined ? "absent" : String(lane.paidBalance);
        return {
          ok: false,
          kind: "queue",
          code: "queue.budget-unmet",
          detail: `floor:${String(floor)}; required:${String(budgetRequiredTotal(floor, liveCount))}; balance:${balanceText}`,
        };
      }
      // Step 4: the requesting ref's OWN lane-sync family, through ONE bounded
      // family read (GH-472 AC-04, PROOF-04): a consumed iteration blocks only
      // the ref that consumed it, never a different ref's claim. An unreadable
      // family fails admission closed with the delivered `state.*` identity.
      const syncRead = syncReadFor === undefined ? readDispatchLaneSyncs(store) : syncReadFor();
      if (!syncRead.ok)
        return stateFailureOf({
          ...syncRead,
          kind: "state",
          consequence: "not_landed",
          location: { path: store.identity.stateDirectory },
        });
      const consumed = syncRead.records.find(
        (record) => record.ref === ref && record.iteration !== undefined,
      );
      if (consumed !== undefined && lane.resume !== true) {
        return {
          ok: false,
          kind: "queue",
          code: "queue.sync-budget-exhausted",
          detail: `lane:${consumed.ref}; iteration:${String(consumed.iteration ?? 1)}`,
        };
      }
      // Step 5: acquire, or take over a stale same-lane lease with its
      // incident evidence. A live same-ref lease never reaches here.
      const staleSameLane = repositoryLeases.find((lease) => lease.ref === ref);
      if (staleSameLane !== undefined) {
        if (request.staleConfirmation === undefined) {
          if (request.deferStaleConfirmation === true) {
            // GH-611 A-3: release the fence and read the recorded session's run
            // state outside it, bound to the entry that follows.
            return { kind: "stale-confirmation-needed", lease: staleSameLane };
          }
        } else if (
          request.staleConfirmation.state === "working" &&
          staleSameLane.heartbeatAgeMs < 2 * staleSameLane.ttlMs
        ) {
          return {
            ok: false,
            kind: "queue",
            code: "queue.single-flight",
            holder: staleSameLane.holder,
            detail: `holder:${staleSameLane.holder}; ref:${staleSameLane.ref}; stale-lease; in-flight-session`,
          };
        }
      }
      // GH-417 DEC-06: a stale same-lane lease held by another holder is
      // quarantined capacity, never a timeout-only takeover. It is released
      // only through an evidence path, so admission refuses naming the holder.
      if (staleSameLane !== undefined && staleSameLane.holder !== request.holder) {
        const conflict = leaseConflict(staleSameLane);
        return {
          ok: false,
          kind: "queue",
          code: "queue.lease-conflict",
          conflict,
          detail: conflictDetail(staleSameLane, {
            suffix: "; stale-lease; capacity-quarantined",
          }),
        };
      }
      // NFR-1 cap-1 fidelity: the delivered claim RENEWS an own-holder lease for
      // the same ref (stale or not); the lane mode keeps that outcome instead of
      // turning a re-dispatch into a takeover.
      if (staleSameLane !== undefined && staleSameLane.holder === request.holder) {
        const renewed = newLeaseRecord({
          operation: "renewed",
          repository,
          holder: request.holder,
          ref,
          runner: request.runner,
          weightClass: request.weightClass,
          ttlMs,
          nowIso: request.nowIso,
          acquiredAt: staleSameLane.acquiredAt,
          leaseId: staleSameLane.leaseId,
          scope: "worktree",
          ...(staleSameLane.capacityBasis === undefined
            ? {}
            : { capacityBasis: staleSameLane.capacityBasis }),
          ...(staleSameLane.effectId === undefined ? {} : { effectId: staleSameLane.effectId }),
        });
        const appended = append([
          {
            kind: QUEUE_LEASE_RECORD_KIND,
            recordKey: queueLaneLeaseRecordKey(repository, ref),
            payload: leasePayload(renewed),
          },
        ]);
        if (!appended.ok) return appended;
        return {
          ok: true,
          value: {
            result: "renewed",
            lease: renewed,
            ...(admittedSoftOverlaps === undefined ? {} : { softOverlaps: admittedSoftOverlaps }),
          },
        };
      }
      const record = newLeaseRecord({
        operation: staleSameLane === undefined ? "acquired" : "taken-over",
        repository,
        holder: request.holder,
        ref,
        runner: request.runner,
        weightClass: request.weightClass,
        ttlMs,
        nowIso: request.nowIso,
        scope: "worktree",
        ...(staleSameLane === undefined
          ? {}
          : {
              takeover: {
                previousHolder: staleSameLane.holder,
                leaseId: staleSameLane.leaseId,
                heartbeatAgeMs: staleSameLane.heartbeatAgeMs,
                lastHeartbeatAt: staleSameLane.heartbeatAt,
                takenOverAt: request.nowIso,
              },
            }),
      });
      const recordKey = queueLaneLeaseRecordKey(repository, ref);
      if (staleSameLane === undefined) {
        const appended = append([
          {
            kind: QUEUE_LEASE_RECORD_KIND,
            recordKey,
            payload: leasePayload(record),
          },
        ]);
        if (!appended.ok) return appended;
        return {
          ok: true,
          value: {
            result: "claimed",
            lease: record,
            ...(admittedSoftOverlaps === undefined ? {} : { softOverlaps: admittedSoftOverlaps }),
          },
        };
      }
      const incident: QueueIncidentRecord = {
        schema: QUEUE_INCIDENT_SCHEMA,
        type: "lease-stale-takeover",
        repository,
        evidence: [
          { key: "previousHolder", value: staleSameLane.holder },
          { key: "leaseId", value: staleSameLane.leaseId },
          { key: "heartbeatAgeMs", value: String(staleSameLane.heartbeatAgeMs) },
          { key: "lastHeartbeatAt", value: staleSameLane.heartbeatAt },
          { key: "earliestTakeoverAt", value: earliestTakeoverAtIso(staleSameLane) },
        ],
        recordedAt: request.nowIso,
      };
      const appended = append([
        { kind: QUEUE_LEASE_RECORD_KIND, recordKey, payload: leasePayload(record) },
        {
          kind: QUEUE_INCIDENT_RECORD_KIND,
          recordKey: queueIncidentRecordKey(repository),
          payload: incidentPayload(incident),
        },
      ]);
      if (!appended.ok) return appended;
      return {
        ok: true,
        value: {
          result: "taken-over",
          lease: record,
          incident,
          ...(admittedSoftOverlaps === undefined ? {} : { softOverlaps: admittedSoftOverlaps }),
        },
      };
    }
    // The delivered `repo-exclusive` repository-key claim (operator `queue
    // claim`, the daemon, and the production dispatch binding until it supplies
    // the lane mode): byte-for-byte today's path. Any live lease in the
    // repository — lane or `repo-exclusive` — is its conflict.
    // R46: any LIVE lease of the repository is this claim's conflict; only a
    // repository with no live lease may take over a stale one.
    const existing = live[0] ?? repositoryLeases[0];
    if (existing === undefined) {
      const record = newLeaseRecord({
        operation: "acquired",
        repository,
        holder: request.holder,
        ref,
        runner: request.runner,
        weightClass: request.weightClass,
        ttlMs,
        nowIso: request.nowIso,
      });
      const appended = append([
        {
          kind: QUEUE_LEASE_RECORD_KIND,
          recordKey: queueLeaseRecordKey(repository),
          payload: leasePayload(record),
        },
      ]);
      if (!appended.ok) return appended;
      return { ok: true, value: { result: "claimed", lease: record } };
    }
    // GH-347 TDR-0050 DC-2/DC-3: the dispatch caller refuses a live same-ref
    // lease under ANY holder inside the fence, so the verdict is decided from
    // the live lease atomically with the claim. No renewal, no takeover.
    if (
      request.noRenewal === true &&
      existing.ref === ref &&
      !isLeaseStale(existing.heartbeatAgeMs, existing.ttlMs)
    ) {
      return {
        ok: false,
        kind: "queue",
        code: "queue.single-flight",
        holder: existing.holder,
        detail: `holder:${existing.holder}; ref:${existing.ref}`,
      };
    }
    if (existing.holder === request.holder && existing.ref === ref) {
      const record = newLeaseRecord({
        operation: "renewed",
        repository,
        holder: request.holder,
        ref,
        runner: request.runner,
        weightClass: request.weightClass,
        ttlMs,
        nowIso: request.nowIso,
        acquiredAt: existing.acquiredAt,
        leaseId: existing.leaseId,
        ...(existing.capacityBasis === undefined ? {} : { capacityBasis: existing.capacityBasis }),
        ...(existing.effectId === undefined ? {} : { effectId: existing.effectId }),
      });
      const appended = append([
        {
          kind: QUEUE_LEASE_RECORD_KIND,
          recordKey: queueLeaseRecordKey(repository),
          payload: leasePayload(record),
        },
      ]);
      if (!appended.ok) return appended;
      return { ok: true, value: { result: "renewed", lease: record } };
    }
    // GH-292 renewal narrowing (DEC-13, TDR-0026 DC-3): renewal is one
    // (repository, ref, holder). The delivered renewal rewrote the lease's
    // recorded ref to the requested one, which let a second ref slip past
    // repository exclusivity; the recorded ref is never rewritten. The own
    // holder's other-ref claim refuses exactly like any other holder's.
    if (!isLeaseStale(existing.heartbeatAgeMs, existing.ttlMs)) {
      const conflict = leaseConflict(existing);
      const repoExclusiveOtherRef =
        existing.ref !== ref ? `; scope:repo-exclusive; ref:${existing.ref}` : "";
      return {
        ok: false,
        kind: "queue",
        code: "queue.lease-conflict",
        conflict,
        detail: conflictDetail(existing, { suffix: repoExclusiveOtherRef }),
      };
    }
    const record = newLeaseRecord({
      operation: "taken-over",
      repository,
      holder: request.holder,
      ref,
      runner: request.runner,
      weightClass: request.weightClass,
      ttlMs,
      nowIso: request.nowIso,
      takeover: {
        previousHolder: existing.holder,
        leaseId: existing.leaseId,
        heartbeatAgeMs: existing.heartbeatAgeMs,
        lastHeartbeatAt: existing.heartbeatAt,
        takenOverAt: request.nowIso,
      },
      ...(existing.capacityBasis === undefined ? {} : { capacityBasis: existing.capacityBasis }),
      ...(existing.effectId === undefined ? {} : { effectId: existing.effectId }),
    });
    const incident: QueueIncidentRecord = {
      schema: QUEUE_INCIDENT_SCHEMA,
      type: "lease-stale-takeover",
      repository,
      evidence: [
        { key: "previousHolder", value: existing.holder },
        { key: "leaseId", value: existing.leaseId },
        { key: "heartbeatAgeMs", value: String(existing.heartbeatAgeMs) },
        { key: "lastHeartbeatAt", value: existing.heartbeatAt },
        { key: "earliestTakeoverAt", value: earliestTakeoverAtIso(existing) },
      ],
      recordedAt: request.nowIso,
    };
    const appended = append([
      {
        kind: QUEUE_LEASE_RECORD_KIND,
        recordKey: queueLeaseRecordKey(repository),
        payload: leasePayload(record),
      },
      {
        kind: QUEUE_INCIDENT_RECORD_KIND,
        recordKey: queueIncidentRecordKey(repository),
        payload: incidentPayload(incident),
      },
    ]);
    if (!appended.ok) return appended;
    return { ok: true, value: { result: "taken-over", lease: record, incident } };
  };

  const runClaimBody = (
    handle: StateFenceHandle,
    scope: QueueFenceScope | undefined,
    dispatchSnapshot: readonly StateRecord[] | undefined,
    dispatchSnapshotError: StateFailure | undefined,
  ): BridgeAttempt<QueueClaimResult | ClaimPending> => {
    const resuming = request.lane?.resume === true;
    let queueRead: QueueReconciliation | undefined;
    if (scope !== undefined) {
      const q = scopeEnsureQueue(scope);
      if (!q.ok) return retryBridge();
      queueRead = q;
    }
    let earlySyncRead: ReturnType<typeof readDispatchLaneSyncs> | undefined;
    if (scope !== undefined && request.lane !== undefined) {
      if (dispatchSnapshotError !== undefined) {
        scope.tracker.failed = true;
        earlySyncRead = {
          ok: false,
          code: dispatchSnapshotError.code,
          path: dispatchSnapshotError.location.path,
        };
      } else {
        earlySyncRead = readDispatchLaneSyncs(store, {
          recent: makeRecentLedgerOption(scope, dispatchSnapshot ?? []),
        });
      }
    }
    if (scope !== undefined && !tailBridged(scope)) return retryBridge();
    let activeRead: TolerantActiveLeaseRead;
    if (scope === undefined) {
      activeRead = resuming
        ? readActiveLeasesTolerant(store, request.nowMs, repository, ref, true)
        : readActiveLeases(store, request.nowMs);
    } else {
      if (queueRead === undefined || !queueRead.ok) {
        return bridgeResult(bridgeExhaustedFailure(store));
      }
      const view = scopeSnapshotView(scope, queueRead);
      activeRead = resuming
        ? activeLeasesTolerantFromSnapshot(view, request.nowMs, repository, ref, true)
        : activeLeasesFromVerifiedSnapshot(view, request.nowMs);
    }
    const early = earlySyncRead;
    const syncReadFor = early === undefined ? undefined : () => early;
    return bridgeResult(evaluateClaim(handle, scope, activeRead, syncReadFor));
  };

  if (recent) {
    const run = runBoundedQueueFence<
      QueueClaimResult | ClaimPending,
      {
        readonly dispatchSnapshot: readonly StateRecord[] | undefined;
        readonly dispatchSnapshotError: StateFailure | undefined;
      }
    >({
      store,
      fenceToken: request.fenceToken,
      prepare: () => {
        const snapshot = readQueueFenceSnapshot(store);
        if (!snapshot.ok) {
          return { ok: false, outcome: stateFailureOf(snapshot.error) };
        }
        if (request.lane === undefined) {
          return {
            ok: true,
            snapshot: snapshot.value,
            extra: { dispatchSnapshot: undefined, dispatchSnapshotError: undefined },
          };
        }
        const dispatch = readPrefixSnapshot(store, DISPATCH_LANE_SYNC_KEY_PREFIX);
        if (!dispatch.ok) {
          return {
            ok: true,
            snapshot: snapshot.value,
            extra: { dispatchSnapshot: undefined, dispatchSnapshotError: dispatch.error },
          };
        }
        return {
          ok: true,
          snapshot: snapshot.value,
          extra: { dispatchSnapshot: dispatch.records, dispatchSnapshotError: undefined },
        };
      },
      onAcquireFailure: (error) => stateFailureOf(error),
      body: (handle, scope, _snapshot, extra) =>
        runClaimBody(handle, scope, extra.dispatchSnapshot, extra.dispatchSnapshotError),
    });
    if (run.exhausted) return { kind: "bridge-exhausted", result: bridgeExhaustedFailure(store) };
    return claimAttemptOf(run.outcome);
  }
  return runClaimFence(store, request.fenceToken, (handle) => {
    const outcome = runClaimBody(handle, undefined, undefined, undefined);
    if (outcome.kind === "retry-bridge") {
      return bridgeExhaustedFailure(store);
    }
    return outcome.value;
  });
};

/** The synchronous fixed-snapshot claim (residual unresolved carries cause:snapshot-fixed). */
export const claimQueueLease = (
  store: StateStorePort,
  request: ClaimQueueLeaseRequest,
): QueueClaimResult => {
  const attempt = claimQueueLeaseAttempt(store, request);
  if (attempt.kind === "decision" || attempt.kind === "bridge-exhausted") return attempt.result;
  if (attempt.kind === "scope-mismatch") {
    if (request.lane?.resume === true) {
      return {
        ok: false,
        kind: "internal",
        code: "resume.scope-refresh",
        detail: `live:${attempt.lease.ref}`,
        liveRef: attempt.lease.ref,
      };
    }
    return scopeUnresolvedFailure(attempt.lease, "snapshot-fixed");
  }
  // The synchronous claim never defers the stale-arm confirmation.
  return {
    ok: false,
    kind: "queue",
    code: "queue.precondition.unmet",
    reason: "not-ready",
    detail: "stale-confirmation-unavailable",
  };
};

/** The dispatch caller's bounded fence-wait step (GH-347 AC-F2-3, TDR-0050). */
const DISPATCH_FENCE_WAIT_STEP_MS = 1_000;

/**
 * One dispatch run-path lease renewal outcome (GH-413 DM-9, DEC-13, NFR-10).
 *
 * `renewed` carries the landed lease whose heartbeat the invocation may now
 * remember. `not-owned` is the delivered no-op: the live lease's latest
 * heartbeat is not this invocation's own last write, so nothing was appended
 * and nothing was extended. A state failure is surfaced as bounded lease
 * evidence and retried at the next cadence.
 */
export type DispatchLeaseRenewalOutcome =
  | {
      readonly ok: true;
      readonly result: "renewed";
      readonly heartbeatAt: string;
      readonly leaseId: string;
    }
  | { readonly ok: false; readonly result: "not-owned" }
  | { readonly ok: false; readonly kind: "state"; readonly code: string };

/**
 * Renew one held repository lease on the dispatch run path (GH-413 DEC-13,
 * TDR-0078): the delivered same-holder `renewed` operation over the existing
 * lease record, preserving the lease identity and acquisition instant.
 *
 * The ownership check and the append are one fenced step: inside the fence the
 * live lease is re-read and its latest heartbeat compared with the heartbeat
 * this invocation last wrote. A mismatch means a later writer owns the lease,
 * so the outcome is `not-owned` and nothing is appended. The renewal never
 * acquires, takes over, or displaces a lease, and it deliberately does not pass
 * the owner-hold gate, so a parked lane under an active hold keeps renewing.
 */
export const renewDispatchLease = (
  store: StateStorePort,
  request: {
    readonly repository: string;
    readonly ref: string;
    readonly holder: string;
    readonly expectedHeartbeatAt: string;
    readonly ttlMs?: number;
    readonly nowIso: string;
    readonly nowMs: number;
    readonly fenceToken: string;
  },
): DispatchLeaseRenewalOutcome => {
  const recent = store.readRecentRecords !== undefined;
  const runBody = (
    handle: StateFenceHandle,
    scope: QueueFenceScope | undefined,
  ): BridgeAttempt<DispatchLeaseRenewalOutcome> => {
    let activeRead: QueueActiveLeaseRead;
    if (scope !== undefined) {
      const q = scopeEnsureQueue(scope);
      if (!q.ok) return retryBridge();
      if (!tailBridged(scope)) return retryBridge();
      activeRead = activeLeasesFromVerifiedSnapshot(scopeSnapshotView(scope, q), request.nowMs);
    } else {
      activeRead = readActiveLeases(store, request.nowMs);
    }
    if (!activeRead.ok) {
      return bridgeResult({ ok: false, kind: "state", code: activeRead.code });
    }
    const existing = activeRead.active.find(
      (lease) => lease.repository === request.repository && lease.ref === request.ref,
    );
    if (existing === undefined) return bridgeResult({ ok: false, result: "not-owned" });
    if (existing.holder !== request.holder || existing.ref !== request.ref) {
      return bridgeResult({ ok: false, result: "not-owned" });
    }
    if (existing.heartbeatAt !== request.expectedHeartbeatAt) {
      return bridgeResult({ ok: false, result: "not-owned" });
    }
    const record = newLeaseRecord({
      operation: "renewed",
      repository: request.repository,
      holder: existing.holder,
      ref: existing.ref,
      runner: existing.runner,
      weightClass: existing.weightClass,
      ttlMs: request.ttlMs ?? existing.ttlMs,
      nowIso: request.nowIso,
      acquiredAt: existing.acquiredAt,
      leaseId: existing.leaseId,
      scope: existing.scope,
      ...(existing.capacityBasis === undefined ? {} : { capacityBasis: existing.capacityBasis }),
      ...(existing.effectId === undefined ? {} : { effectId: existing.effectId }),
    });
    const appended = appendLeaseRecords(
      store,
      handle,
      [
        {
          kind: QUEUE_LEASE_RECORD_KIND,
          recordKey:
            existing.scope === "worktree"
              ? queueLaneLeaseRecordKey(request.repository, request.ref)
              : queueLeaseRecordKey(request.repository),
          payload: leasePayload(record),
        },
      ],
      scope,
    );
    if (!appended.ok) {
      return bridgeResult(
        appended.kind === "state"
          ? { ok: false, kind: "state", code: appended.code }
          : { ok: false, result: "not-owned" },
      );
    }
    return bridgeResult({
      ok: true,
      result: "renewed",
      heartbeatAt: record.heartbeatAt,
      leaseId: record.leaseId,
    });
  };
  if (recent) {
    const run = runBoundedQueueFence<DispatchLeaseRenewalOutcome, undefined>({
      store,
      fenceToken: request.fenceToken,
      prepare: () => {
        const snapshot = readQueueFenceSnapshot(store);
        if (!snapshot.ok) {
          return {
            ok: false,
            outcome: { ok: false, kind: "state", code: snapshot.error.code },
          };
        }
        return { ok: true, snapshot: snapshot.value, extra: undefined };
      },
      onAcquireFailure: (error) => ({ ok: false, kind: "state", code: error.code }),
      body: (handle, scope) => runBody(handle, scope),
    });
    if (run.exhausted) return { ok: false, kind: "state", code: "state.lock.busy" };
    return run.outcome;
  }
  const acquired = store.acquireFence(request.fenceToken);
  if (!acquired.ok) {
    return { ok: false, kind: "state", code: acquired.error.code };
  }
  try {
    const outcome = runBody(acquired.value.handle, undefined);
    if (outcome.kind === "retry-bridge") {
      return { ok: false, kind: "state", code: "state.lock.busy" };
    }
    return outcome.value;
  } finally {
    store.releaseFence(acquired.value.handle);
  }
};

/**
 * One dispatch admission outcome (GH-347 API-2, DM-7).
 *
 * The failure always carries its declared error-table kind, so the dispatch
 * wrapper can preserve `state.*` as `state` and the queue identities as
 * `queue`. `holder` is present on `queue.single-flight`.
 */
export type DispatchLeaseClaimOutcome =
  | {
      readonly ok: true;
      readonly leaseId: string;
      readonly heartbeatAt: string;
      /** Soft same-repository overlaps admitted and reported (GH-439 PH-02). */
      readonly softOverlaps?: readonly {
        readonly ref: string;
        readonly paths: readonly string[];
        readonly conflict: ContractConflictPayload;
      }[];
    }
  | {
      readonly ok: false;
      readonly kind: "queue" | "state" | "input" | "internal";
      readonly code: string;
      readonly summary?: string;
      readonly holder?: string;
      /** GH-585 internal retryable live-scope miss: the live lane that lacked a scope. */
      readonly liveRef?: string;
    };

const claimRefusalOf = (failure: QueueLeaseFailure): DispatchLeaseClaimOutcome => {
  if (failure.kind === "internal") {
    return {
      ok: false,
      kind: "internal",
      code: failure.code,
      summary: failure.detail,
      liveRef: failure.liveRef,
    };
  }
  if (failure.kind === "state") {
    return {
      ok: false,
      kind: "state",
      code: failure.code,
      summary: `state failure (${failure.code})`,
    };
  }
  if (failure.code === "queue.single-flight") {
    return {
      ok: false,
      kind: "queue",
      code: failure.code,
      holder: failure.holder,
      summary: failure.detail,
    };
  }
  if (failure.code === "queue.lease-conflict") {
    return { ok: false, kind: "queue", code: failure.code, summary: failure.detail };
  }
  if (failure.code === "queue.precondition.unmet") {
    return {
      ok: false,
      kind: "queue",
      code: failure.code,
      summary: `reason=${failure.reason}${failure.detail === undefined ? "" : `; ${failure.detail}`}`,
    };
  }
  return {
    ok: false,
    kind: failure.kind,
    code: failure.code,
    summary: "detail" in failure ? failure.detail : failure.code,
  };
};

/**
 * The dispatch caller's atomic claim (GH-347 API-2, DM-7; TDR-0050 DC-1..DC-5).
 *
 * The verdict is decided INSIDE the claim from the live lease: a live same-ref
 * lease under any holder refuses `queue.single-flight` naming the holder, a
 * live other-ref lease refuses `queue.lease-conflict`, and the caller never
 * renews. Store-fence contention is a transient signal: the claim waits through
 * the injected delay with reason `claim-fence`, for a cumulative period no
 * greater than the queue lease TTL, and re-decides from the observed lease. A
 * fence that never frees returns the typed `state.*` row, never a queue
 * relabelling. No admission outcome is an internal containment identity.
 */
const readStaleSessionConfirmation = async (
  store: StateStorePort,
  request: {
    readonly ref: string;
    readonly repository?: string;
    readonly sessionActivityRead?: DispatchTranscriptRead;
    readonly supportsSessionIntrospection?: (kind: HarnessKind) => boolean;
  },
): Promise<StaleSessionConfirmation> => {
  const read = request.sessionActivityRead;
  if (read === undefined) return { state: "unknown" };
  const lanes = readDispatchLanes(store);
  if (!lanes.ok) return { state: "unknown" };
  const ref = canonicalQueueRef(request.ref) ?? request.ref;
  let record: (typeof lanes.records)[number] | undefined;
  for (let index = lanes.records.length - 1; index >= 0; index -= 1) {
    const candidate = lanes.records[index];
    if (candidate === undefined || candidate.ref !== ref || candidate.sessionId.length === 0) {
      continue;
    }
    if (request.repository !== undefined && candidate.repository !== request.repository) {
      continue;
    }
    record = candidate;
    break;
  }
  if (record === undefined) return { state: "unknown" };
  const capability = request.supportsSessionIntrospection?.(record.harnessKind) ?? true;
  if (!capability) return { state: "unknown" };
  try {
    const result = await read({
      harnessKind: record.harnessKind,
      sessionId: record.sessionId,
      ref,
    });
    const observation = runObservationOf(result);
    const activity = sessionActivityOf({
      sessionId: record.sessionId,
      readable: observation.readable,
      run: observation.readable ? observation.run : null,
      ...(observation.readable && observation.neverStarted === true ? { neverStarted: true } : {}),
    });
    return { state: activity.state, sessionId: record.sessionId };
  } catch {
    return { state: "unknown" };
  }
};

export const claimDispatchLease = async (
  store: StateStorePort,
  request: {
    readonly ref: string;
    readonly nowIso: () => string;
    readonly nowMs: () => number;
    readonly fenceToken: string;
    readonly ttlMs?: number;
    /**
     * GH-585: the remaining retry budget when a composition shares one queue
     * lease TTL across pre-fence scope resolution and the claim. Absent uses
     * `ttlMs`; the lease record always keeps the declared TTL.
     */
    readonly retryBudgetMs?: number;
    readonly ownerHold?: OwnerHoldFact;
    readonly delay?: DispatchDelay;
    readonly lane?: {
      readonly maxConcurrentLanes: number;
      readonly minPaidBalancePerLane: number;
      readonly paidBalance?: number;
      /** GH-549: recorded-lane resume fact, forwarded to `claimQueueLease`. */
      readonly resume?: boolean;
    };
    /** GH-472 AC-03: the resolved live scopes, forwarded to the claim. */
    readonly declaredScope?: QueueDeclaredScope;
    /** GH-611 API-1: the requesting ref's own declared scope was unreadable. */
    readonly requestingScopeUnreadable?: boolean;
    /**
     * GH-611 A-1: resolve only the live leases the fenced read found and the
     * snapshot lacks. Called outside the fence after a claim-fence wait step.
     */
    readonly resolveDeclaredScopes?: (
      refs: readonly string[],
    ) => readonly QueueLiveDeclaredScope[] | Promise<readonly QueueLiveDeclaredScope[]>;
    /** GH-611 A-3: the delivered session run-lifecycle read. */
    readonly sessionActivityRead?: DispatchTranscriptRead;
    /** GH-611 A-3: the adapter's declared `session-introspection` support. */
    readonly supportsSessionIntrospection?: (kind: HarnessKind) => boolean;
  },
): Promise<DispatchLeaseClaimOutcome> => {
  const ttlMs = request.ttlMs ?? QUEUE_DEFAULT_LEASE_TTL_MS;
  const budgetMs = request.retryBudgetMs ?? ttlMs;
  const resuming = request.lane?.resume === true;
  let waitedMs = 0;
  let declaredScope = request.declaredScope;
  let staleArmActive = false;
  let staleRepository: string | undefined;
  let staleConfirmation: StaleSessionConfirmation | undefined;
  let scopeRetryExhausted: "snapshot-fixed" | "retry-exhausted" | undefined;
  const deferStaleConfirmation =
    request.lane !== undefined && request.sessionActivityRead !== undefined;
  for (;;) {
    if (staleArmActive && staleConfirmation === undefined) {
      staleConfirmation = await readStaleSessionConfirmation(store, {
        ...request,
        ...(staleRepository === undefined ? {} : { repository: staleRepository }),
      });
    }
    const attempt = claimQueueLeaseAttempt(store, {
      ref: request.ref,
      holder: "dispatch",
      runner: "dispatch",
      weightClass: "standard",
      ttlMs,
      nowIso: request.nowIso(),
      nowMs: request.nowMs(),
      fenceToken: request.fenceToken,
      ...(request.ownerHold === undefined ? {} : { ownerHold: request.ownerHold }),
      ...(request.lane === undefined ? {} : { lane: request.lane }),
      ...(declaredScope === undefined ? {} : { declaredScope }),
      ...(request.requestingScopeUnreadable === true ? { requestingScopeUnreadable: true } : {}),
      noRenewal: true,
      deferStaleConfirmation,
      ...(staleConfirmation === undefined ? {} : { staleConfirmation }),
      ...(scopeRetryExhausted === undefined ? {} : { scopeRetryExhausted }),
    });
    if (attempt.kind === "stale-confirmation-needed") {
      staleArmActive = true;
      staleRepository = attempt.lease.repository;
      staleConfirmation = await readStaleSessionConfirmation(store, {
        ...request,
        repository: staleRepository,
      });
      continue;
    }
    if (attempt.kind === "bridge-exhausted") return claimRefusalOf(attempt.result);
    if (attempt.kind === "scope-mismatch") {
      staleConfirmation = undefined;
      if (resuming && request.resolveDeclaredScopes === undefined) {
        // GH-585: a resuming claim with a fixed stale snapshot returns the
        // internal retryable non-refusal signal for its composition to
        // re-resolve live scopes outside the fence and claim again.
        return claimRefusalOf({
          ok: false,
          kind: "internal",
          code: "resume.scope-refresh",
          detail: `live:${attempt.lease.ref}`,
          liveRef: attempt.lease.ref,
        });
      }
      const remaining = budgetMs - waitedMs;
      if (remaining <= 0) {
        if (scopeRetryExhausted === undefined) {
          // GH-686: the wait bound is spent. Re-read the observed live leases
          // once more — a pending lease that went stale no longer blocks — and
          // refuse only a still-live still-pending lane with the pinned detail.
          scopeRetryExhausted =
            request.resolveDeclaredScopes === undefined ? "snapshot-fixed" : "retry-exhausted";
          continue;
        }
        return claimRefusalOf(scopeUnresolvedFailure(attempt.lease, scopeRetryExhausted));
      }
      const step = Math.min(DISPATCH_FENCE_WAIT_STEP_MS, remaining);
      await (request.delay === undefined ? Promise.resolve() : request.delay(step, "claim-fence"));
      waitedMs += step;
      if (request.resolveDeclaredScopes !== undefined && declaredScope !== undefined) {
        const pending = attempt.missingRefs;
        if (pending.length > 0) {
          const pendingSet = new Set(pending);
          let resolved: readonly QueueLiveDeclaredScope[];
          try {
            resolved = await request.resolveDeclaredScopes(pending);
          } catch {
            resolved = pending.map((ref) => ({ ref, status: "unreadable" as const }));
          }
          const resolvedByRef = new Map<string, QueueLiveDeclaredScope>();
          for (const entry of resolved) {
            if (!pendingSet.has(entry.ref)) continue;
            if (!resolvedByRef.has(entry.ref)) resolvedByRef.set(entry.ref, entry);
          }
          const merged: QueueLiveDeclaredScope[] = [];
          const seen = new Set<string>();
          for (const existing of declaredScope.live) {
            seen.add(existing.ref);
            // GH-686: a provisioning (or missing) entry is replaced once the
            // re-resolution answers for it; earlier resolved entries stand.
            const replacement = resolvedByRef.get(existing.ref);
            merged.push(replacement ?? existing);
          }
          for (const entry of resolved) {
            if (!pendingSet.has(entry.ref) || seen.has(entry.ref)) continue;
            seen.add(entry.ref);
            merged.push(entry);
          }
          declaredScope = { ...declaredScope, live: merged };
        }
      }
      continue;
    }
    const result = attempt.result;
    if (result.ok)
      return {
        ok: true,
        leaseId: result.value.lease.leaseId,
        heartbeatAt: result.value.lease.heartbeatAt,
        ...(result.value.softOverlaps === undefined
          ? {}
          : { softOverlaps: result.value.softOverlaps }),
      };
    const contention =
      result.kind === "state" &&
      (result.code === "state.lock.busy" || (resuming && result.code === "state.store.torn"));
    if (!contention) return claimRefusalOf(result);
    staleConfirmation = undefined;
    const remaining = budgetMs - waitedMs;
    if (remaining <= 0) return claimRefusalOf(result);
    const step = Math.min(DISPATCH_FENCE_WAIT_STEP_MS, remaining);
    // The injected delay is the only time source; absent a composed fact the
    // wait is a deterministic tick that still consumes the declared budget.
    await (request.delay === undefined ? Promise.resolve() : request.delay(step, "claim-fence"));
    waitedMs += step;
  }
};

/**
 * Release one held lease. Releasing when no lease exists is an explicit noop;
 * releasing another holder's live lease refuses; the release record is verified
 * post-append.
 */
export const releaseQueueLease = (
  store: StateStorePort,
  request: {
    readonly ref: string;
    readonly holder?: string;
    /** F-3: release only when the live lease's latest heartbeat is this write. */
    readonly expectedHeartbeatAt?: string;
    readonly park?: {
      readonly cause: QueueParkCause;
      readonly condition: QueueParkCondition;
      readonly recheckMs?: number;
    };
    /**
     * GH-417 DEC-06: process capacity releases only on an allowed evidence
     * kind. Absent is the operator's explicit release as `confirmed-finish`.
     */
    readonly releaseEvidence?: {
      readonly kind: "confirmed-finish" | "kernel-identity-absent" | "service-manager-report";
      readonly detail?: string;
    };
    /**
     * GH-557 AC-05: the composition's pause-close producer. When the operator
     * release recovers a standing lane-episode park in the same fenced write,
     * the producer appends the one `delivery.resumed` frame
     * (`resumedBy: operator`) beside it. Absent keeps the delivered release
     * append; a failed frame append is non-gating.
     */
    readonly closePause?: (input: {
      readonly record: QueueParkRecord;
      readonly resumedBy: "operator";
    }) => CapsuleDisclosure | undefined | void;
    readonly nowIso: string;
    readonly nowMs: number;
    readonly fenceToken: string;
  },
): QueueReleaseResult => {
  const fold = readQueueFold(store);
  if (!fold.ok) return fold;
  const ref = canonicalQueueRef(request.ref);
  if (ref === undefined) {
    return {
      ok: false,
      kind: "input",
      code: "input.value.rejected",
      detail: `ref ${request.ref} is not canonical`,
    };
  }
  const resolved = entryRepository(fold.value, ref);
  if (!resolved.ok) return resolved;
  const repository = resolved.repository;
  const recent = store.readRecentRecords !== undefined;
  const runBody = (
    handle: StateFenceHandle,
    scope: QueueFenceScope | undefined,
  ): BridgeAttempt<QueueReleaseResult> => {
    const append = (appends: readonly StateAppendRequest[]) =>
      appendLeaseRecords(store, handle, appends, scope);
    // GH-557 AC-05: the operator release closes a standing lane-episode pause
    // in the same fenced write — the recovered record and the composition's
    // close producer (`resumedBy: operator`). The close rides the
    // operator-command composition only: a release without the pause-close
    // producer (the run path's own lease release) never closes a pause, and
    // the close never depends on a live lease remaining.
    const closeStandingPause = ():
      | { readonly ok: true; readonly capsule?: CapsuleDisclosure }
      | ReturnType<typeof append> => {
      if (request.closePause === undefined) return { ok: true };
      const parksForRelease = (): readonly QueueParkRecord[] => {
        if (scope !== undefined) {
          const q = scopeEnsureQueue(scope);
          if (!q.ok) return [];
          if (!tailBridged(scope)) return [];
          const read = parksFromVerifiedSnapshot(scopeSnapshotView(scope, q));
          return read.ok ? read.records : [];
        }
        const read = readQueueParks(store);
        return read.ok ? read.records : [];
      };
      const standingPause = latestParkRecords(parksForRelease()).find(
        (park) =>
          park.ref === ref &&
          park.recoveryState === "parked" &&
          (CAPSULE_PAUSE_EPISODE_CAUSES as readonly string[]).includes(park.cause),
      );
      if (standingPause === undefined) return { ok: true };
      const closedRecord = recoveredRecord(standingPause, {
        nowIso: request.nowIso,
        nowMs: request.nowMs,
      });
      const pauseAppended = append([
        {
          kind: QUEUE_PARK_RECORD_KIND,
          recordKey: queueParkRecordKey(ref),
          payload: closedRecord as unknown as StateJsonValue,
        },
      ]);
      if (!pauseAppended.ok) return pauseAppended;
      const returned = request.closePause({ record: closedRecord, resumedBy: "operator" });
      const capsule =
        typeof returned === "object" && returned !== null ? returned : undefined;
      return { ok: true, ...(capsule === undefined ? {} : { capsule }) };
    };
    let activeRead: QueueActiveLeaseRead;
    if (scope !== undefined) {
      const q = scopeEnsureQueue(scope);
      if (!q.ok) return retryBridge();
      if (!tailBridged(scope)) return retryBridge();
      activeRead = activeLeasesFromVerifiedSnapshot(scopeSnapshotView(scope, q), request.nowMs);
    } else {
      activeRead = readActiveLeases(store, request.nowMs);
    }
    if (!activeRead.ok) {
      return bridgeResult(
        stateFailureOf({
          ...activeRead,
          kind: "state",
          consequence: "not_landed",
          location: { path: store.identity.stateDirectory },
        }),
      );
    }
    const evaluate = (): QueueReleaseResult => {
      const existing = activeRead.active.find(
        (lease) => lease.repository === repository && lease.ref === ref,
      );
      if (existing === undefined) {
        // GH-557 AC-05: the operator release closes a standing pause even
        // when no live lease remains (a stopped lane holds none) — the same
        // fenced pause close, the same `delivery.resumed` frame, and the
        // delivered `noop` lease answer.
        const closed = closeStandingPause();
        if (!closed.ok) return closed;
        const closedCapsule = (closed as { readonly capsule?: CapsuleDisclosure }).capsule;
        return {
          ok: true,
          value: {
            result: "noop",
            ...(closedCapsule === undefined ? {} : { capsule: closedCapsule }),
          },
        };
      }
      if (
        request.expectedHeartbeatAt !== undefined &&
        existing.heartbeatAt !== request.expectedHeartbeatAt
      ) {
        // The live lease is not this invocation's own last write: it belongs to
        // a successor, so the release is a no-op, never a deletion.
        return { ok: true, value: { result: "noop" } };
      }
      if (request.holder !== undefined && existing.holder !== request.holder) {
        // GH-557 AC-05 / RFIND-16: the operator's explicit resume closes the
        // standing pause even when a live successor lease stands, and the
        // delivered `queue.lease-conflict` refusal still answers the mismatch —
        // the pause close never turns the lease refusal into a noop.
        if (request.closePause !== undefined) {
          const closed = closeStandingPause();
          if (!closed.ok) return closed;
        }
        const conflict = leaseConflict(existing);
        return {
          ok: false,
          kind: "queue",
          code: "queue.lease-conflict",
          conflict,
          detail: boundedConflictDetail({ holder: conflict.holder, leaseId: conflict.leaseId }),
        };
      }
      if (existing.capacityBasis === "external-operation") {
        // GH-417 DEC-06: external-operation capacity is owned by the effect
        // owner and releases only through terminal provider evidence on the
        // linked CommandReceiptRecord, never by an operator release.
        const conflict = leaseConflict(existing);
        return {
          ok: false,
          kind: "queue",
          code: "queue.lease-conflict",
          conflict,
          detail: conflictDetail(existing, {
            suffix: "; capacity-basis:external-operation; provider-evidence-required",
          }),
        };
      }
      const releaseKind = request.releaseEvidence?.kind ?? "confirmed-finish";
      if (
        releaseKind !== "confirmed-finish" &&
        releaseKind !== "kernel-identity-absent" &&
        releaseKind !== "service-manager-report"
      ) {
        return {
          ok: false,
          kind: "input",
          code: "input.value.rejected",
          detail: `release evidence kind ${String(releaseKind)} cannot release process capacity`,
        };
      }
      const record = newLeaseRecord({
        operation: "released",
        repository,
        holder: existing.holder,
        ref: existing.ref,
        runner: existing.runner,
        weightClass: existing.weightClass,
        ttlMs: existing.ttlMs,
        nowIso: request.nowIso,
        acquiredAt: existing.acquiredAt,
        leaseId: existing.leaseId,
        ...(existing.capacityBasis === undefined ? {} : { capacityBasis: existing.capacityBasis }),
        ...(existing.effectId === undefined ? {} : { effectId: existing.effectId }),
        releaseEvidence: [
          {
            kind: releaseKind,
            recordedAt: request.nowIso,
            ...(request.releaseEvidence?.detail === undefined
              ? {}
              : { detail: request.releaseEvidence.detail }),
          },
        ],
      });
      if (request.park === undefined) {
        // GH-557 AC-05: the operator release closes a standing pause beside
        // the delivered released-lease append; the pause record is the gate
        // and a refused close refuses the release.
        const closed = closeStandingPause();
        if (!closed.ok) return closed;
        const appended = append([
          {
            kind: QUEUE_LEASE_RECORD_KIND,
            recordKey: queueLeaseRecordKey(repository),
            payload: leasePayload(record),
          },
        ]);
        if (!appended.ok) return appended;
        const releasedCapsule = (closed as { readonly capsule?: CapsuleDisclosure }).capsule;
        return {
          ok: true,
          value: {
            result: "released",
            lease: record,
            ...(releasedCapsule === undefined ? {} : { capsule: releasedCapsule }),
          },
        };
      }
      const expectedConditionType = conditionTypeForCause(request.park.cause);
      if (request.park.condition.type !== expectedConditionType) {
        return {
          ok: false,
          kind: "input",
          code: "input.value.rejected",
          detail: `cause ${request.park.cause} pairs with condition type ${expectedConditionType}`,
        };
      }
      // GH-295 DEC-9(a): the append-only ledger never receives a park record its
      // own read validator rejects. The guard runs before the fenced write, so
      // the store stays readable and every later park read stays healthy.
      if (parkConditionExpiryMissing(request.park.cause, request.park.condition)) {
        return {
          ok: false,
          kind: "input",
          code: "input.value.rejected",
          detail: `cause ${request.park.cause} requires a non-empty condition.expiresAt`,
        };
      }
      const parkRecord = createParkRecord({
        ref,
        ...(resolved.record.repository === undefined
          ? {}
          : { repository: resolved.record.repository }),
        cause: request.park.cause,
        condition: request.park.condition,
        recheckMs: request.park.recheckMs ?? defaultParkRecheckMs(expectedConditionType),
        evaluatedAt: request.nowIso,
        recordedAt: request.nowIso,
        // GH-294 F-4: an operator `peak-window` park carries a minimal episode
        // identity derived from the ref and the recorded instant, and the
        // declared window end as `until` (DM-4's peak-window record shape; the
        // value is the operator's own --until, carried verbatim). The DM-4
        // episode facts the watcher writes (grace deadline, stoppedAt,
        // preservation, profile) stay watcher-written — nothing is fabricated
        // here, and the projection emits the episode frames only over records
        // that carry them.
        ...(request.park.cause === "peak-window"
          ? {
              episodeId: `peak-${ref}-${request.nowIso}`,
              ...(request.park.condition.type === "provider-window"
                ? { until: request.park.condition.expiresAt }
                : {}),
            }
          : {}),
      });
      // Park first, then release. Both land or neither outcome lands: if the
      // lease-release append fails after the park landed, append a compensating
      // `released` park record so the fold observes no active park while the
      // lease remains held, then return the classified state failure.
      const parkWrite = append([
        {
          kind: QUEUE_PARK_RECORD_KIND,
          recordKey: queueParkRecordKey(ref),
          payload: parkRecord as unknown as StateJsonValue,
        },
      ]);
      if (!parkWrite.ok) return parkWrite;
      const releaseWrite = append([
        {
          kind: QUEUE_LEASE_RECORD_KIND,
          recordKey: queueLeaseRecordKey(repository),
          payload: leasePayload(record),
        },
      ]);
      if (!releaseWrite.ok) {
        const withdrawn = releasedParkRecord(parkRecord, { nowIso: request.nowIso });
        append([
          {
            kind: QUEUE_PARK_RECORD_KIND,
            recordKey: queueParkRecordKey(ref),
            payload: withdrawn as unknown as StateJsonValue,
          },
        ]);
        return releaseWrite;
      }
      return { ok: true, value: { result: "parked", lease: record, park: parkRecord } };
    };
    return bridgeResult(evaluate());
  };
  if (recent) {
    const run = runBoundedQueueFence<QueueReleaseResult, undefined>({
      store,
      fenceToken: request.fenceToken,
      prepare: () => {
        const snapshot = readQueueFenceSnapshot(store);
        if (!snapshot.ok) {
          return { ok: false, outcome: intentReadFailure(store, snapshot.error) };
        }
        return { ok: true, snapshot: snapshot.value, extra: undefined };
      },
      onAcquireFailure: (error) => stateFailureOf(error),
      body: (handle, scope) => runBody(handle, scope),
    });
    if (run.exhausted) return bridgeExhaustedFailure(store);
    return run.outcome;
  }
  return runReleaseFence(store, request.fenceToken, (handle) => {
    const outcome = runBody(handle, undefined);
    if (outcome.kind === "retry-bridge") return bridgeExhaustedFailure(store);
    return outcome.value;
  });
};

/** One orphan-lease sweep outcome (GH-472 AC-06, PROOF-06). */
export type QueueLeaseReconcileOutcome = {
  readonly result: "released" | "noop";
  readonly checked: number;
  readonly released: readonly string[];
  readonly retained: readonly string[];
};

export type QueueLeaseReconcileResult =
  | { readonly ok: true; readonly value: QueueLeaseReconcileOutcome }
  | QueueLeaseFailure;

/** The lane states that mean the lane still runs (its lease must be retained). */
const LIVE_LANE_STATES = new Set(["active", "paused"]);

/**
 * The bounded orphan-lease reconcile (GH-472 AC-06, PROOF-06).
 *
 * One fence over the lease ledger: a lease is released only when its ref has NO
 * queue entry AND either its heartbeat is at or beyond its own TTL or no live
 * `dispatch.lane` record names the ref. A lease whose ref still has an entry is
 * retained, and so is a fresh lease whose lane is live — a removed entry on a
 * running lane is never an orphan. Each release appends the delivered `released`
 * record; a second run finds no candidate and appends nothing. No tracker, plan
 * or configuration read happens here.
 */
export const reconcileQueueLeases = (
  store: StateStorePort,
  request: {
    readonly nowMs: number;
    readonly nowIso: string;
    readonly fenceToken: string;
  },
): QueueLeaseReconcileResult => {
  const recent = store.readRecentRecords !== undefined;
  if (recent) {
    const run = runBoundedQueueFence<
      QueueLeaseReconcileResult,
      { readonly lanesSnapshot: readonly StateRecord[] }
    >({
      store,
      fenceToken: request.fenceToken,
      prepare: () => {
        const snapshot = readQueueFenceSnapshot(store);
        if (!snapshot.ok) {
          return { ok: false, outcome: intentReadFailure(store, snapshot.error) };
        }
        const lanes = readPrefixSnapshot(store, DISPATCH_LANE_KEY_PREFIX);
        if (!lanes.ok) {
          return { ok: false, outcome: intentReadFailure(store, lanes.error) };
        }
        return {
          ok: true,
          snapshot: snapshot.value,
          extra: { lanesSnapshot: lanes.records },
        };
      },
      onAcquireFailure: (error) => stateFailureOf(error),
      body: (_handle, scope, _snapshot, extra) => {
        const q = scopeEnsureQueue(scope);
        if (!q.ok) return retryBridge();
        const lanesRead = readDispatchLanes(store, {
          recent: makeRecentLedgerOption(scope, extra.lanesSnapshot),
        });
        if (!tailBridged(scope)) return retryBridge();
        if (!lanesRead.ok) return bridgeResult(queueReadFailure(store, lanesRead));
        const view = scopeSnapshotView(scope, q);
        const fold = foldFromVerifiedSnapshot(view, store.identity.stateDirectory);
        if (!fold.ok) return bridgeResult(fold);
        const activeRead = activeLeasesFromVerifiedSnapshot(view, request.nowMs);
        if (!activeRead.ok) {
          return bridgeResult(
            stateFailureOf({
              ...activeRead,
              kind: "state",
              consequence: "not_landed",
              location: { path: store.identity.stateDirectory },
            }),
          );
        }
        const liveLaneRefs = new Set(
          lanesRead.records
            .filter((record) => LIVE_LANE_STATES.has(record.state))
            .map((record) => record.ref),
        );
        const released: string[] = [];
        const retained: string[] = [];
        const appends: StateAppendRequest[] = [];
        for (const lease of [...activeRead.active].sort((left, right) =>
          compareText(left.ref, right.ref),
        )) {
          const hasEntry = entryOf(fold.value, lease.ref) !== undefined;
          const laneLive = liveLaneRefs.has(lease.ref);
          // GH-417 DEC-06: an active lane keeps its slot even past TTL, and
          // external-operation capacity stays quarantined for the effect owner.
          if (hasEntry || laneLive || lease.capacityBasis === "external-operation") {
            retained.push(lease.ref);
            continue;
          }
          const record = newLeaseRecord({
            operation: "released",
            repository: lease.repository,
            holder: lease.holder,
            ref: lease.ref,
            runner: lease.runner,
            weightClass: lease.weightClass,
            ttlMs: lease.ttlMs,
            nowIso: request.nowIso,
            acquiredAt: lease.acquiredAt,
            leaseId: lease.leaseId,
            scope: lease.scope,
            ...(lease.capacityBasis === undefined ? {} : { capacityBasis: lease.capacityBasis }),
            ...(lease.effectId === undefined ? {} : { effectId: lease.effectId }),
            releaseEvidence: [
              {
                kind: "confirmed-finish",
                recordedAt: request.nowIso,
                detail: "orphan-lease-reconcile: no queue entry and no live lane",
              },
            ],
          });
          appends.push({
            kind: QUEUE_LEASE_RECORD_KIND,
            recordKey: queueLeaseRecordKey(lease.repository),
            payload: leasePayload(record),
          });
          released.push(lease.ref);
        }
        if (appends.length > 0) {
          const appended = appendLeaseRecords(store, _handle, appends, scope);
          if (!appended.ok) return bridgeResult(appended);
        }
        return bridgeResult({
          ok: true,
          value: {
            result: released.length === 0 ? "noop" : "released",
            checked: activeRead.active.length,
            released,
            retained,
          },
        });
      },
    });
    if (run.exhausted) return bridgeExhaustedFailure(store);
    return run.outcome;
  }
  const fold = readQueueFold(store);
  if (!fold.ok) return fold;
  return withRemovalFence(store, request.fenceToken, (handle) => {
    const activeRead = readActiveLeases(store, request.nowMs);
    if (!activeRead.ok) {
      return stateFailureOf({
        ...activeRead,
        kind: "state",
        consequence: "not_landed",
        location: { path: store.identity.stateDirectory },
      });
    }
    const lanesRead = readDispatchLanes(store);
    if (!lanesRead.ok) {
      return stateFailureOf({
        ...lanesRead,
        kind: "state",
        consequence: "not_landed",
        location: { path: store.identity.stateDirectory },
      });
    }
    const liveLaneRefs = new Set(
      lanesRead.records
        .filter((record) => LIVE_LANE_STATES.has(record.state))
        .map((record) => record.ref),
    );
    const released: string[] = [];
    const retained: string[] = [];
    const appends: StateAppendRequest[] = [];
    for (const lease of [...activeRead.active].sort((left, right) =>
      compareText(left.ref, right.ref),
    )) {
      const hasEntry = entryOf(fold.value, lease.ref) !== undefined;
      const laneLive = liveLaneRefs.has(lease.ref);
      // GH-417 DEC-06: an active lane keeps its slot even past TTL, and
      // external-operation capacity stays quarantined for the effect owner.
      if (hasEntry || laneLive || lease.capacityBasis === "external-operation") {
        retained.push(lease.ref);
        continue;
      }
      const record = newLeaseRecord({
        operation: "released",
        repository: lease.repository,
        holder: lease.holder,
        ref: lease.ref,
        runner: lease.runner,
        weightClass: lease.weightClass,
        ttlMs: lease.ttlMs,
        nowIso: request.nowIso,
        acquiredAt: lease.acquiredAt,
        leaseId: lease.leaseId,
        scope: lease.scope,
        ...(lease.capacityBasis === undefined ? {} : { capacityBasis: lease.capacityBasis }),
        ...(lease.effectId === undefined ? {} : { effectId: lease.effectId }),
        releaseEvidence: [
          {
            kind: "confirmed-finish",
            recordedAt: request.nowIso,
            detail: "orphan-lease-reconcile: no queue entry and no live lane",
          },
        ],
      });
      appends.push({
        kind: QUEUE_LEASE_RECORD_KIND,
        recordKey: queueLeaseRecordKey(lease.repository),
        payload: leasePayload(record),
      });
      released.push(lease.ref);
    }
    if (appends.length > 0) {
      const appended = appendLeaseRecords(store, handle, appends);
      if (!appended.ok) return appended;
    }
    return {
      ok: true,
      value: {
        result: released.length === 0 ? "noop" : "released",
        checked: activeRead.active.length,
        released,
        retained,
      },
    };
  });
};

/** One pass of park re-evaluation: recover cleared parks, report stuck ones. */
export type QueueParkRecoveryOutcome = {
  readonly recovered: readonly string[];
  readonly stuck: readonly string[];
  readonly evaluations: Readonly<Record<string, QueueParkEvaluation>>;
  readonly records: readonly QueueParkRecord[];
};

export type QueueParkRecoveryResult =
  | { readonly ok: true; readonly value: QueueParkRecoveryOutcome }
  | QueueLeaseFailure;

/**
 * Mutating park pass: a clear-condition parked record appends the durable
 * clear-observed marker, then the recovered record with a `park-auto-recovery`
 * incident; a clear-observed record whose condition is clear appends the
 * recovered record and incident directly without a second marker, preserving
 * `clearObservedAt`. A not-clear marker stays stuck, and a refused recovery
 * append reports the ref stuck while the prior marker remains latest. Reads
 * never call this; a park seen only by a read is reported, never recovered.
 */
export const recoverQueueParks = (
  store: StateStorePort,
  request: {
    readonly nowIso: string;
    readonly nowMs: number;
    readonly context: QueueParkContext;
    readonly fenceToken: string;
    /** An active hold skips the mutating pass: no marker, recovery, or incident. */
    readonly ownerHold?: OwnerHoldFact;
    /**
     * GH-557 AC-06: the close-frame producer for an automatically recovered
     * lane-episode park (read-time expiry / clear recovery). Called once per
     * recovered record after the recovery append; non-gating.
     */
    readonly closePause?: (input: {
      readonly record: QueueParkRecord;
      readonly resumedBy: "window-end";
    }) => CapsuleDisclosure | undefined | void;
  },
): QueueParkRecoveryResult => {
  if (request.ownerHold?.active === true) {
    const read = readQueueParks(store);
    if (!read.ok) {
      return stateFailureOf({
        ...read,
        kind: "state",
        consequence: "not_landed",
        location: { path: store.identity.stateDirectory },
      });
    }
    const pass = evaluateParkPass(read.records, request.nowMs, request.context);
    const stuck: string[] = [];
    for (const record of pass.records) {
      if (pass.evaluations[record.ref]?.state === "stuck") stuck.push(record.ref);
    }
    return {
      ok: true,
      value: { recovered: [], stuck, evaluations: pass.evaluations, records: pass.records },
    };
  }
  const recent = store.readRecentRecords !== undefined;
  const runBody = (
    handle: StateFenceHandle,
    scope: QueueFenceScope | undefined,
  ): BridgeAttempt<QueueParkRecoveryResult> => {
    const append = (appends: readonly StateAppendRequest[]) =>
      appendLeaseRecords(store, handle, appends, scope);
    let parkRecords: readonly QueueParkRecord[];
    if (scope !== undefined) {
      const q = scopeEnsureQueue(scope);
      if (!q.ok) return retryBridge();
      if (!tailBridged(scope)) return retryBridge();
      const read = parksFromVerifiedSnapshot(scopeSnapshotView(scope, q));
      if (!read.ok) {
        return bridgeResult(
          stateFailureOf({
            ...read,
            kind: "state",
            consequence: "not_landed",
            location: { path: store.identity.stateDirectory },
          }),
        );
      }
      parkRecords = read.records;
    } else {
      const read = readQueueParks(store);
      if (!read.ok) {
        return bridgeResult(
          stateFailureOf({
            ...read,
            kind: "state",
            consequence: "not_landed",
            location: { path: store.identity.stateDirectory },
          }),
        );
      }
      parkRecords = read.records;
    }
    const evaluate = (): QueueParkRecoveryResult => {
      const pass = evaluateParkPass(parkRecords, request.nowMs, request.context);
      const recovered: string[] = [];
      const stuck: string[] = [];
      for (const record of pass.records) {
        const evaluation = pass.evaluations[record.ref];
        if (evaluation?.state === "stuck") {
          stuck.push(record.ref);
          continue;
        }
        if (evaluation?.state !== "resumable") continue;
        // A record already in clear-observed skips a second marker and completes
        // directly; a parked record records the marker first (GH-545 AC-03).
        let recoveryBase = record;
        let clearObservedAt = record.clearObservedAt ?? request.nowIso;
        if (record.recoveryState !== "clear-observed") {
          const marker = clearObservedRecord(record, {
            nowIso: request.nowIso,
            nowMs: request.nowMs,
          });
          const markerWrite = append([
            {
              kind: QUEUE_PARK_RECORD_KIND,
              recordKey: queueParkRecordKey(record.ref),
              payload: marker as unknown as StateJsonValue,
            },
          ]);
          if (!markerWrite.ok) return markerWrite;
          recoveryBase = marker;
          clearObservedAt = marker.clearObservedAt ?? request.nowIso;
        }
        const recovery = recoveredRecord(recoveryBase, {
          nowIso: request.nowIso,
          nowMs: request.nowMs,
        });
        const incident: QueueIncidentRecord = {
          schema: QUEUE_INCIDENT_SCHEMA,
          type: "park-auto-recovery",
          ref: record.ref,
          ...(record.repository === undefined ? {} : { repository: record.repository }),
          evidence: [
            { key: "condition", value: record.conditionType },
            { key: "clearObservedAt", value: clearObservedAt },
            { key: "evaluatedAt", value: request.nowIso },
            {
              key: "observationGapMs",
              value: String(observationGapMs(record.evaluatedAt, request.nowMs)),
            },
          ],
          recordedAt: request.nowIso,
        };
        const recoveredWrite = append([
          {
            kind: QUEUE_PARK_RECORD_KIND,
            recordKey: queueParkRecordKey(record.ref),
            payload: recovery as unknown as StateJsonValue,
          },
          {
            kind: QUEUE_INCIDENT_RECORD_KIND,
            recordKey: queueIncidentRecordKey(record.ref),
            payload: incidentPayload(incident),
          },
        ]);
        if (!recoveredWrite.ok) {
          // The durable marker persists; the pass reports the stuck class.
          stuck.push(record.ref);
          continue;
        }
        request.closePause?.({ record: recovery, resumedBy: "window-end" });
        recovered.push(record.ref);
      }
      return {
        ok: true,
        value: { recovered, stuck, evaluations: pass.evaluations, records: pass.records },
      };
    };
    return bridgeResult(evaluate());
  };
  if (recent) {
    const run = runBoundedQueueFence<QueueParkRecoveryResult, undefined>({
      store,
      fenceToken: request.fenceToken,
      prepare: () => {
        const snapshot = readQueueFenceSnapshot(store);
        if (!snapshot.ok) {
          return { ok: false, outcome: intentReadFailure(store, snapshot.error) };
        }
        // Restore the delivered pre-fence fold classification on the bounded
        // path: malformed queue.entry and queue.dependency payloads fail closed
        // exactly as readQueueFold does (GH-630 AC-08).
        const fold = foldFromVerifiedSnapshot(
          snapshotOfRaw(snapshot.value.raw, snapshot.value.evidence),
          store.identity.stateDirectory,
        );
        if (!fold.ok) {
          return { ok: false, outcome: fold };
        }
        return { ok: true, snapshot: snapshot.value, extra: undefined };
      },
      onAcquireFailure: (error) => stateFailureOf(error),
      body: (handle, scope) => runBody(handle, scope),
    });
    if (run.exhausted) return bridgeExhaustedFailure(store);
    return run.outcome;
  }
  const fold = readQueueFold(store);
  if (!fold.ok) return fold;
  const acquired = store.acquireFence(request.fenceToken);
  if (!acquired.ok) return stateFailureOf(acquired.error);
  try {
    const outcome = runBody(acquired.value.handle, undefined);
    if (outcome.kind === "retry-bridge") return bridgeExhaustedFailure(store);
    return outcome.value;
  } finally {
    store.releaseFence(acquired.value.handle);
  }
};

/** The outcome of the landed-ref park release (GH-495 DEC-06). */
export type QueueLandedParkRelease =
  | { readonly ok: true; readonly released: number }
  | QueueIntentFailure;

/**
 * Release a landed ref's standing `peak-window` parks (GH-495 DEC-06).
 *
 * One typed recorded act at the merge command edge: read the ref's occupying
 * parks, keep only the `peak-window` cause, and append the operator release
 * transition for each under one fence, returning how many it released. The
 * occupancy fold is the delivered one (`activeParkRecords`), so a
 * `clear-observed` marker still stands and is released with its episode fields
 * intact. An `owner-hold` or `liveness-stall` park is never released here, a
 * ref with no standing `peak-window` park appends nothing, and a second call
 * finds no occupancy and is a no-op. A released record evaluates as no park, so
 * the delivered dispatch admission no longer refuses `dispatch.resume-parked`.
 */
export const releaseLandedPeakParks = (
  store: StateStorePort,
  request: { readonly ref: string; readonly nowIso: string; readonly fenceToken: string },
): QueueLandedParkRelease => {
  const read = readQueueParks(store);
  if (!read.ok) {
    return stateFailureOf({
      ...read,
      kind: "state",
      consequence: "not_landed",
      location: { path: store.identity.stateDirectory },
    });
  }
  const standing = activeParkRecords(read.records).filter(
    (park) => park.ref === request.ref && park.cause === "peak-window",
  );
  if (standing.length === 0) return { ok: true, released: 0 };
  const recent = store.readRecentRecords !== undefined;
  const runBody = (
    handle: StateFenceHandle,
    scope: QueueFenceScope | undefined,
  ): BridgeAttempt<QueueLandedParkRelease> => {
    let reread: readonly QueueParkRecord[];
    if (scope !== undefined) {
      const q = scopeEnsureQueue(scope);
      if (!q.ok) return retryBridge();
      if (!tailBridged(scope)) return retryBridge();
      const read = parksFromVerifiedSnapshot(scopeSnapshotView(scope, q));
      if (!read.ok) {
        return bridgeResult(
          stateFailureOf({
            ...read,
            kind: "state",
            consequence: "not_landed",
            location: { path: store.identity.stateDirectory },
          }),
        );
      }
      reread = read.records;
    } else {
      const read = readQueueParks(store);
      if (!read.ok) {
        return bridgeResult(
          stateFailureOf({
            ...read,
            kind: "state",
            consequence: "not_landed",
            location: { path: store.identity.stateDirectory },
          }),
        );
      }
      reread = read.records;
    }
    const occupied = activeParkRecords(reread).filter(
      (park) => park.ref === request.ref && park.cause === "peak-window",
    );
    if (occupied.length === 0) return bridgeResult({ ok: true, released: 0 });
    const appended = appendLeaseRecords(
      store,
      handle,
      occupied.map((park) => ({
        kind: QUEUE_PARK_RECORD_KIND,
        recordKey: queueParkRecordKey(park.ref),
        payload: releasedParkRecord(park, { nowIso: request.nowIso }) as unknown as StateJsonValue,
      })),
      scope,
    );
    if (!appended.ok) {
      if (appended.kind === "state") return bridgeResult(appended);
      return bridgeResult({
        ok: false,
        kind: "state",
        code: "state.write.failed",
        location: { path: store.identity.stateDirectory },
        reason: "unreadable",
      });
    }
    return bridgeResult({ ok: true, released: occupied.length });
  };
  if (recent) {
    const run = runBoundedQueueFence<QueueLandedParkRelease, undefined>({
      store,
      fenceToken: request.fenceToken,
      prepare: () => {
        const snapshot = readQueueFenceSnapshot(store);
        if (!snapshot.ok) {
          return { ok: false, outcome: intentReadFailure(store, snapshot.error) };
        }
        return { ok: true, snapshot: snapshot.value, extra: undefined };
      },
      onAcquireFailure: (error) => stateFailureOf(error),
      body: (handle, scope) => runBody(handle, scope),
    });
    if (run.exhausted) return bridgeExhaustedFailure(store);
    return run.outcome;
  }
  const acquired = store.acquireFence(request.fenceToken);
  if (!acquired.ok) return stateFailureOf(acquired.error);
  try {
    const outcome = runBody(acquired.value.handle, undefined);
    if (outcome.kind === "retry-bridge") return bridgeExhaustedFailure(store);
    return outcome.value;
  } finally {
    store.releaseFence(acquired.value.handle);
  }
};

/** Read-only park pass for the read surfaces and the lane fold. */
export type QueueParkRead =
  | {
      readonly ok: true;
      readonly pass: QueueParkPass;
      readonly evidence: StateReadEvidence;
    }
  | { readonly ok: false; readonly reason: QueueReadReason; readonly code: StateFailureCode };

export const readQueueParkPass = (
  store: StateStorePort,
  nowMs: number,
  context: QueueParkContext,
): QueueParkRead => {
  const read = readQueueParks(store);
  if (!read.ok) return read;
  return {
    ok: true,
    pass: evaluateParkPass(read.records, nowMs, context),
    evidence: read.evidence,
  };
};

/** The derived heartbeat age for one raw lease record. */
export const leaseRecordHeartbeatAgeMs = leaseHeartbeatAgeMs;
