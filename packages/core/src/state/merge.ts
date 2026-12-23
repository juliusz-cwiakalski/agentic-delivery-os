/**
 * The three additive merge-domain ledgers over the injected state port
 * (GH-225 EVT-1..3, DM-1..3, NFR-7).
 *
 * Additive inside `delivery.state.v1`: one append per verification, waiver, or
 * transaction outcome; presence-tolerant verified reads; fenced appends verified
 * post-append. A wrong kind under a merge prefix, a malformed payload, or a
 * schema-incompatible record is classified and never served as truth. No
 * existing record kind, read, or schema version is touched.
 */
import {
  ARCHIVE_OUTCOME_KINDS,
  CI_FAILURE_CLASSES,
  CI_FAILURE_CLASSIFIER_BASES,
  LANDING_ACTIONS,
  LANDING_CLASSES,
  LANDING_REASONS,
  LANDING_WAKE_BRIEF_MAX_CHARS,
  LANDING_WAKE_VERIFICATION_MAX_CHARS,
  MERGE_GATE_VERIFICATION_RECORD_KIND,
  MERGE_GATE_VERIFICATION_SCHEMA,
  MERGE_HELD_LANDING_RECORD_KIND,
  MERGE_HELD_LANDING_SCHEMA,
  MERGE_HELD_LANDING_STATUSES,
  MERGE_LANDING_DECISION_RECORD_KIND,
  MERGE_LANDING_DECISION_SCHEMA,
  MERGE_POST_LANDING_STATUSES,
  MERGE_POST_LANDING_STEP_IDS,
  MERGE_TRANSACTION_RECORD_KIND,
  MERGE_TRANSACTION_RESULTS,
  MERGE_TRANSACTION_SCHEMA,
  MERGE_WAIVER_RECORD_KIND,
  MERGE_WAIVER_SCHEMA,
  type MergeGateVerdictRecord,
  type MergeGateVerificationRecord,
  type MergeHeldLandingRecord,
  type MergeLandingDecisionRecord,
  type MergeLandingEvidence,
  type MergePostLandingStatus,
  type MergeRefreshEvidence,
  type MergeStateRead,
  type MergeStateReadReason,
  type MergeTrackerPosture,
  type MergeTransactionRecord,
  type MergeWaiverRecord,
  type StateJsonValue,
  type StateResult,
  type StateStorePort,
} from "#contracts";

export type { MergeStateRead, MergeStateReadReason } from "#contracts";

/** The verification ledger's declared record-key prefix (per change ref). */
export const MERGE_GATE_VERIFICATION_RECORD_KEY_PREFIX = "merge.gate-verification:" as const;
/** The waiver ledger's declared record-key prefix (per change ref). */
export const MERGE_WAIVER_RECORD_KEY_PREFIX = "merge.waiver:" as const;
/** The transaction ledger's declared record-key prefix (per change ref). */
export const MERGE_TRANSACTION_RECORD_KEY_PREFIX = "merge.transaction:" as const;
/** The held-landing ledger's declared record-key prefix (per change ref). */
export const MERGE_HELD_LANDING_RECORD_KEY_PREFIX = "merge.held-landing:" as const;
/** The landing-decision ledger's declared record-key prefix (per change ref). */
export const MERGE_LANDING_DECISION_RECORD_KEY_PREFIX = "merge.landing-decision:" as const;

/** One idempotent append outcome: the landed record plus release evidence. */
export type MergeStateAppend = {
  readonly appended: true;
  readonly sequence: number;
  readonly fenceReleased: boolean;
};

const ok = <T>(value: T): StateResult<T> => ({ ok: true, value });

const torn = (): MergeStateRead<never> => ({
  ok: false,
  reason: "torn",
  code: "state.store.torn",
});

const incompatible = (): MergeStateRead<never> => ({
  ok: false,
  reason: "incompatible",
  code: "state.schema.mismatch",
});

const stateFailureReason = (code: string): MergeStateReadReason => {
  if (code === "state.schema.mismatch") return "incompatible";
  if (code === "state.store.torn" || code === "state.keys.missing") return "torn";
  return "unreadable";
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0;

const hasOnlyKeys = (value: Readonly<Record<string, unknown>>, allowed: readonly string[]) =>
  Object.keys(value).every((key) => allowed.includes(key));

const hasEveryKey = (value: Readonly<Record<string, unknown>>, required: readonly string[]) =>
  required.every((key) => Object.hasOwn(value, key));

const stringList = (value: unknown): value is readonly string[] =>
  Array.isArray(value) && value.every((entry) => typeof entry === "string");

const VERIFICATION_KEYS = [
  "schema",
  "changeRef",
  "headSha",
  "verifiedAt",
  "gateSet",
  "gates",
  "trackerPosture",
] as const;
const GATE_SET_KEYS = ["schemaVersion", "ids"] as const;
const POSTURE_KEYS = ["labels", "ownerLabels"] as const;
const GATE_VERDICT_KEYS = ["id", "verdict", "reason", "citation"] as const;
const WAIVER_KEYS = [
  "schema",
  "changeRef",
  "gateId",
  "gateClass",
  "authorizer",
  "authorizedAt",
  "reason",
  "checks",
  "failureClass",
  "fixTicket",
] as const;
const HELD_LANDING_KEYS = [
  "schema",
  "changeRef",
  "headSha",
  "heldSince",
  "observedAt",
  "ageMs",
  "budgetSeconds",
  "failingChecks",
  "failureClass",
  "classificationBasis",
  "status",
  "recordedAt",
  "wakeQuestionId",
  "wake",
  "wokenAt",
] as const;
const HELD_LANDING_REQUIRED_KEYS = [
  "schema",
  "changeRef",
  "headSha",
  "heldSince",
  "observedAt",
  "ageMs",
  "budgetSeconds",
  "failingChecks",
  "failureClass",
  "classificationBasis",
  "status",
  "recordedAt",
] as const;
const HELD_WAKE_KEYS = ["questionId", "wokenAt"] as const;
const LANDING_DECISION_KEYS = [
  "schema",
  "changeRef",
  "headSha",
  "class",
  "reason",
  "action",
  "applied",
  "engineOwned",
  "verdict",
  "wake",
  "landing",
  "failure",
  "recordedAt",
] as const;
const LANDING_DECISION_REQUIRED_KEYS = [
  "schema",
  "changeRef",
  "headSha",
  "class",
  "action",
  "applied",
  "engineOwned",
  "verdict",
  "recordedAt",
] as const;
const LANDING_VERDICT_KEYS = ["gateSet", "verifiedAt", "headSha", "result"] as const;
const LANDING_WAKE_KEYS = ["questionId", "wokenAt", "brief", "verification"] as const;
const LANDING_REFERENCE_KEYS = ["transactionKey", "squashSha"] as const;
const LANDING_FAILURE_KEYS = ["code", "outcome"] as const;
const TRANSACTION_KEYS = [
  "schema",
  "changeRef",
  "result",
  "squashSha",
  "deliveryRequest",
  "replayed",
  "landing",
  "refresh",
  "waiverRefs",
  "postLanding",
  "archive",
  "recordedAt",
] as const;
const ARCHIVE_OUTCOME_KEYS = [
  "outcome",
  "tagName",
  "targetSha",
  "layer",
  "findingClass",
  "path",
  "reason",
  "commitCount",
] as const;
const LANDING_KEYS = ["shaOnBase", "requestState"] as const;
const REFRESH_KEYS = ["attempts", "outcome"] as const;
const POST_LANDING_KEYS = ["id", "status"] as const;

const isCitation = (value: unknown): boolean => {
  if (!isRecord(value)) return false;
  return (
    isRecord(value.identity) &&
    Array.isArray(value.sources) &&
    Array.isArray(value.counts) &&
    Array.isArray(value.names) &&
    stringList(value.reasons)
  );
};

const isGateVerdict = (value: unknown): value is MergeGateVerdictRecord => {
  if (!isRecord(value) || !hasOnlyKeys(value, GATE_VERDICT_KEYS)) return false;
  return (
    isNonEmptyString(value.id) &&
    (value.verdict === "pass" || value.verdict === "fail" || value.verdict === "unknown") &&
    isNonEmptyString(value.reason) &&
    isCitation(value.citation)
  );
};

const isPosture = (value: unknown): value is MergeTrackerPosture =>
  isRecord(value) &&
  hasOnlyKeys(value, POSTURE_KEYS) &&
  stringList(value.labels) &&
  stringList(value.ownerLabels);

const isVerification = (value: unknown): value is MergeGateVerificationRecord => {
  if (!isRecord(value) || !hasOnlyKeys(value, VERIFICATION_KEYS)) return false;
  if (!hasEveryKey(value, ["schema", "changeRef", "headSha", "verifiedAt", "gateSet", "gates"]))
    return false;
  if (value.schema !== MERGE_GATE_VERIFICATION_SCHEMA) return false;
  if (!isNonEmptyString(value.changeRef)) return false;
  if (typeof value.headSha !== "string") return false;
  if (!isNonEmptyString(value.verifiedAt)) return false;
  if (!isRecord(value.gateSet) || !hasOnlyKeys(value.gateSet, GATE_SET_KEYS)) return false;
  if (!isNonEmptyString(value.gateSet.schemaVersion)) return false;
  if (!stringList(value.gateSet.ids)) return false;
  if (!Array.isArray(value.gates) || !value.gates.every(isGateVerdict)) return false;
  return value.trackerPosture === undefined || isPosture(value.trackerPosture);
};

const isWaiver = (value: unknown): value is MergeWaiverRecord => {
  if (!isRecord(value) || !hasOnlyKeys(value, WAIVER_KEYS)) return false;
  if (
    !hasEveryKey(value, [
      "schema",
      "changeRef",
      "gateId",
      "gateClass",
      "authorizer",
      "authorizedAt",
    ])
  )
    return false;
  if (value.schema !== MERGE_WAIVER_SCHEMA) return false;
  if (!isNonEmptyString(value.changeRef)) return false;
  if (!isNonEmptyString(value.gateId)) return false;
  if (!isNonEmptyString(value.gateClass)) return false;
  if (!isNonEmptyString(value.authorizer)) return false;
  if (!isNonEmptyString(value.authorizedAt)) return false;
  if (value.reason !== undefined && typeof value.reason !== "string") return false;
  if (value.checks !== undefined && !stringList(value.checks)) return false;
  if (
    value.failureClass !== undefined &&
    (typeof value.failureClass !== "string" ||
      !(CI_FAILURE_CLASSES as readonly string[]).includes(value.failureClass))
  )
    return false;
  return value.fixTicket === undefined || isNonEmptyString(value.fixTicket);
};

const isHeldWake = (value: unknown): boolean =>
  isRecord(value) &&
  hasOnlyKeys(value, HELD_WAKE_KEYS) &&
  isNonEmptyString(value.questionId) &&
  isNonEmptyString(value.wokenAt);

const isHeldLanding = (value: unknown): value is MergeHeldLandingRecord => {
  if (!isRecord(value) || !hasOnlyKeys(value, HELD_LANDING_KEYS)) return false;
  if (!hasEveryKey(value, HELD_LANDING_REQUIRED_KEYS)) return false;
  if (value.schema !== MERGE_HELD_LANDING_SCHEMA) return false;
  if (!isNonEmptyString(value.changeRef)) return false;
  if (!isNonEmptyString(value.headSha)) return false;
  if (!isNonEmptyString(value.heldSince)) return false;
  if (!isNonEmptyString(value.observedAt)) return false;
  if (typeof value.ageMs !== "number" || !Number.isFinite(value.ageMs) || value.ageMs < 0)
    return false;
  if (
    typeof value.budgetSeconds !== "number" ||
    !Number.isFinite(value.budgetSeconds) ||
    value.budgetSeconds < 0
  )
    return false;
  if (!stringList(value.failingChecks)) return false;
  if (
    typeof value.failureClass !== "string" ||
    !(CI_FAILURE_CLASSES as readonly string[]).includes(value.failureClass)
  )
    return false;
  if (
    typeof value.classificationBasis !== "string" ||
    !(CI_FAILURE_CLASSIFIER_BASES as readonly string[]).includes(value.classificationBasis)
  )
    return false;
  if (
    typeof value.status !== "string" ||
    !(MERGE_HELD_LANDING_STATUSES as readonly string[]).includes(value.status)
  )
    return false;
  if (!isNonEmptyString(value.recordedAt)) return false;
  if (value.wakeQuestionId !== undefined && !isNonEmptyString(value.wakeQuestionId)) return false;
  if (value.wake !== undefined && !isHeldWake(value.wake)) return false;
  return value.wokenAt === undefined || isNonEmptyString(value.wokenAt);
};

/**
 * The landing-evidence validator (DM-3).
 *
 * The value domain is exactly `boolean | "unknown"`: a legacy boolean record
 * written before the widening stays valid and reads as before, while the
 * third state a provider landing produces is accepted instead of being
 * classified as torn state on every later read.
 */
const isLanding = (value: unknown): value is MergeLandingEvidence =>
  isRecord(value) &&
  hasOnlyKeys(value, LANDING_KEYS) &&
  (typeof value.shaOnBase === "boolean" || value.shaOnBase === "unknown") &&
  isNonEmptyString(value.requestState);

const isRefresh = (value: unknown): value is MergeRefreshEvidence =>
  isRecord(value) &&
  hasOnlyKeys(value, REFRESH_KEYS) &&
  typeof value.attempts === "number" &&
  Number.isInteger(value.attempts) &&
  value.attempts >= 0 &&
  typeof value.outcome === "string" &&
  (["not-attempted", "succeeded", "conflicted"] as readonly string[]).includes(value.outcome);

const isPostLandingStatus = (value: unknown): value is MergePostLandingStatus =>
  typeof value === "string" && (MERGE_POST_LANDING_STATUSES as readonly string[]).includes(value);

const isPostLanding = (value: unknown): boolean =>
  isRecord(value) &&
  hasOnlyKeys(value, POST_LANDING_KEYS) &&
  typeof value.id === "string" &&
  (MERGE_POST_LANDING_STEP_IDS as readonly string[]).includes(value.id) &&
  isPostLandingStatus(value.status);

const isArchiveOutcome = (value: unknown): boolean => {
  if (!isRecord(value) || !hasOnlyKeys(value, ARCHIVE_OUTCOME_KEYS)) return false;
  if (typeof value.outcome !== "string") return false;
  if (!(ARCHIVE_OUTCOME_KINDS as readonly string[]).includes(value.outcome)) return false;
  if (value.tagName !== undefined && typeof value.tagName !== "string") return false;
  if (value.targetSha !== undefined && typeof value.targetSha !== "string") return false;
  if (value.layer !== undefined && typeof value.layer !== "string") return false;
  if (value.findingClass !== undefined && typeof value.findingClass !== "string") return false;
  if (value.path !== undefined && typeof value.path !== "string") return false;
  if (value.reason !== undefined && typeof value.reason !== "string") return false;
  if (
    value.commitCount !== undefined &&
    (typeof value.commitCount !== "number" ||
      !Number.isInteger(value.commitCount) ||
      value.commitCount < 0)
  )
    return false;
  return true;
};
const isLandingDecisionVerdict = (value: unknown): boolean => {
  if (!isRecord(value) || !hasOnlyKeys(value, LANDING_VERDICT_KEYS)) return false;
  if (!hasEveryKey(value, LANDING_VERDICT_KEYS)) return false;
  if (!isRecord(value.gateSet) || !hasOnlyKeys(value.gateSet, GATE_SET_KEYS)) return false;
  if (!hasEveryKey(value.gateSet, GATE_SET_KEYS)) return false;
  return (
    isNonEmptyString(value.gateSet.schemaVersion) &&
    stringList(value.gateSet.ids) &&
    isNonEmptyString(value.verifiedAt) &&
    typeof value.headSha === "string" &&
    isNonEmptyString(value.result)
  );
};

const isLandingDecisionWake = (value: unknown): boolean => {
  if (!isRecord(value) || !hasOnlyKeys(value, LANDING_WAKE_KEYS)) return false;
  if (!hasEveryKey(value, LANDING_WAKE_KEYS)) return false;
  return (
    isNonEmptyString(value.questionId) &&
    isNonEmptyString(value.wokenAt) &&
    isNonEmptyString(value.brief) &&
    value.brief.length <= LANDING_WAKE_BRIEF_MAX_CHARS &&
    isNonEmptyString(value.verification) &&
    value.verification.length <= LANDING_WAKE_VERIFICATION_MAX_CHARS
  );
};

const isLandingDecisionReference = (value: unknown): boolean => {
  if (!isRecord(value) || !hasOnlyKeys(value, LANDING_REFERENCE_KEYS)) return false;
  if (!isNonEmptyString(value.transactionKey)) return false;
  return value.squashSha === undefined || isNonEmptyString(value.squashSha);
};

const isLandingDecisionFailure = (value: unknown): boolean => {
  if (!isRecord(value) || !hasOnlyKeys(value, LANDING_FAILURE_KEYS)) return false;
  if (!hasEveryKey(value, LANDING_FAILURE_KEYS)) return false;
  return isNonEmptyString(value.code) && isNonEmptyString(value.outcome);
};

const isLandingDecision = (value: unknown): value is MergeLandingDecisionRecord => {
  if (!isRecord(value) || !hasOnlyKeys(value, LANDING_DECISION_KEYS)) return false;
  if (!hasEveryKey(value, LANDING_DECISION_REQUIRED_KEYS)) return false;
  if (value.schema !== MERGE_LANDING_DECISION_SCHEMA) return false;
  if (!isNonEmptyString(value.changeRef)) return false;
  if (!isNonEmptyString(value.headSha)) return false;
  if (
    typeof value.class !== "string" ||
    !(LANDING_CLASSES as readonly string[]).includes(value.class)
  )
    return false;
  if (
    value.reason !== undefined &&
    (typeof value.reason !== "string" ||
      !(LANDING_REASONS as readonly string[]).includes(value.reason))
  )
    return false;
  if (
    typeof value.action !== "string" ||
    !(LANDING_ACTIONS as readonly string[]).includes(value.action)
  )
    return false;
  if (typeof value.applied !== "boolean") return false;
  if (typeof value.engineOwned !== "boolean") return false;
  if (!isLandingDecisionVerdict(value.verdict)) return false;
  if (value.wake !== undefined && !isLandingDecisionWake(value.wake)) return false;
  if (value.landing !== undefined && !isLandingDecisionReference(value.landing)) return false;
  if (value.failure !== undefined && !isLandingDecisionFailure(value.failure)) return false;
  return isNonEmptyString(value.recordedAt);
};

const isTransaction = (value: unknown): value is MergeTransactionRecord => {
  if (!isRecord(value) || !hasOnlyKeys(value, TRANSACTION_KEYS)) return false;
  if (
    !hasEveryKey(value, [
      "schema",
      "changeRef",
      "result",
      "replayed",
      "landing",
      "refresh",
      "waiverRefs",
      "postLanding",
      "recordedAt",
    ])
  )
    return false;
  if (value.schema !== MERGE_TRANSACTION_SCHEMA) return false;
  if (!isNonEmptyString(value.changeRef)) return false;
  if (typeof value.result !== "string") return false;
  if (!(MERGE_TRANSACTION_RESULTS as readonly string[]).includes(value.result)) return false;
  if (value.squashSha !== undefined && typeof value.squashSha !== "string") return false;
  if (value.deliveryRequest !== undefined && !isNonEmptyString(value.deliveryRequest)) return false;
  if (typeof value.replayed !== "boolean") return false;
  if (!isLanding(value.landing)) return false;
  if (!isRefresh(value.refresh)) return false;
  if (!stringList(value.waiverRefs)) return false;
  if (!Array.isArray(value.postLanding) || !value.postLanding.every(isPostLanding)) return false;
  if (value.archive !== undefined && !isArchiveOutcome(value.archive)) return false;
  return isNonEmptyString(value.recordedAt);
};

const verificationPayload = (record: MergeGateVerificationRecord): StateJsonValue =>
  record as unknown as StateJsonValue;

const waiverPayload = (record: MergeWaiverRecord): StateJsonValue =>
  record as unknown as StateJsonValue;

const transactionPayload = (record: MergeTransactionRecord): StateJsonValue =>
  record as unknown as StateJsonValue;

const heldLandingPayload = (record: MergeHeldLandingRecord): StateJsonValue =>
  record as unknown as StateJsonValue;

const landingDecisionPayload = (record: MergeLandingDecisionRecord): StateJsonValue =>
  record as unknown as StateJsonValue;

type ReadSpec<T> = {
  readonly prefix: string;
  readonly kind: string;
  readonly schema: string;
  readonly isRecord: (value: unknown) => value is T;
};

const readMergeRecords = <T>(
  store: StateStorePort,
  changeRef: string,
  spec: ReadSpec<T>,
): MergeStateRead<T> => {
  const verified = store.readRecords(`${spec.prefix}${changeRef}`);
  if (!verified.ok) {
    return {
      ok: false,
      reason: stateFailureReason(verified.error.code),
      code: verified.error.code,
    };
  }
  const records: T[] = [];
  for (const ledgerRecord of verified.value.records) {
    if (!ledgerRecord.key.startsWith(spec.prefix)) continue;
    if (ledgerRecord.kind !== spec.kind) return torn();
    const payload = ledgerRecord.payload;
    if (!isRecord(payload)) return torn();
    if (payload.schema !== spec.schema) return incompatible();
    if (!spec.isRecord(payload)) return torn();
    if (payload.changeRef !== changeRef) continue;
    records.push(payload);
  }
  return {
    ok: true,
    verifiedEmpty: records.length === 0,
    records,
    evidence: verified.value.evidence,
  };
};

const appendMergeRecord = <T extends { readonly changeRef: string }>(
  store: StateStorePort,
  request: {
    readonly kind: string;
    readonly recordKey: string;
    readonly record: T;
    readonly payload: StateJsonValue;
    readonly fenceToken: string;
    readonly equals: (value: unknown, expected: T) => value is T;
  },
): StateResult<MergeStateAppend> => {
  const before = store.readRecords(request.recordKey);
  if (!before.ok) return before;
  const acquired = store.acquireFence(request.fenceToken, request.record.changeRef);
  if (!acquired.ok) return acquired;
  const handle = acquired.value.handle;
  const appended = store.append(handle, {
    kind: request.kind,
    recordKey: request.recordKey,
    payload: request.payload,
    workItemRef: request.record.changeRef,
  });
  if (!appended.ok) {
    store.releaseFence(handle);
    return appended;
  }
  const after = store.readRecords(request.recordKey);
  const released = store.releaseFence(handle);
  if (!after.ok) return after;
  // GH-493 AC-09: verify the append by its OWN landed record — the appended
  // sequence plus payload identity — never by a global record count. A foreign
  // lane's append between the pre-read and the fence advances the count but
  // cannot make this correct own append report `state.store.torn`; a genuinely
  // absent own record still refuses.
  const landed = after.value.records.some(
    (record) =>
      record.sequence === appended.value.sequence && request.equals(record.payload, request.record),
  );
  if (!landed) {
    return {
      ok: false,
      error: {
        kind: "state",
        code: "state.store.torn",
        consequence: "not_landed",
        location: { path: after.value.evidence.storePath, record: appended.value.sequence },
      },
    };
  }
  return ok({
    appended: true,
    sequence: appended.value.sequence,
    fenceReleased: released.ok && released.value.released,
  });
};

/** The store-scoped verification key (one append-only history per change ref). */
export const mergeGateVerificationRecordKey = (changeRef: string): string =>
  `${MERGE_GATE_VERIFICATION_RECORD_KEY_PREFIX}${changeRef}`;

/** The store-scoped waiver key (one append-only history per change ref). */
export const mergeWaiverRecordKey = (changeRef: string): string =>
  `${MERGE_WAIVER_RECORD_KEY_PREFIX}${changeRef}`;

/** The store-scoped transaction key (one append-only history per change ref). */
export const mergeTransactionRecordKey = (changeRef: string): string =>
  `${MERGE_TRANSACTION_RECORD_KEY_PREFIX}${changeRef}`;

/** The store-scoped held-landing key (one append-only history per change ref). */
export const mergeHeldLandingRecordKey = (changeRef: string): string =>
  `${MERGE_HELD_LANDING_RECORD_KEY_PREFIX}${changeRef}`;

/** The store-scoped landing-decision key (one append-only history per change ref). */
export const mergeLandingDecisionRecordKey = (changeRef: string): string =>
  `${MERGE_LANDING_DECISION_RECORD_KEY_PREFIX}${changeRef}`;

/** Read every verified gate-verification record for one change ref, oldest first. */
export const readMergeGateVerifications = (
  store: StateStorePort,
  changeRef: string,
): MergeStateRead<MergeGateVerificationRecord> =>
  readMergeRecords(store, changeRef, {
    prefix: MERGE_GATE_VERIFICATION_RECORD_KEY_PREFIX,
    kind: MERGE_GATE_VERIFICATION_RECORD_KIND,
    schema: MERGE_GATE_VERIFICATION_SCHEMA,
    isRecord: isVerification,
  });

/** Read every verified waiver record for one change ref, oldest first. */
export const readMergeWaivers = (
  store: StateStorePort,
  changeRef: string,
): MergeStateRead<MergeWaiverRecord> =>
  readMergeRecords(store, changeRef, {
    prefix: MERGE_WAIVER_RECORD_KEY_PREFIX,
    kind: MERGE_WAIVER_RECORD_KIND,
    schema: MERGE_WAIVER_SCHEMA,
    isRecord: isWaiver,
  });

/** Read every verified waiver record across all change refs (board consumer). */
export const readAllMergeWaivers = (store: StateStorePort): MergeStateRead<MergeWaiverRecord> => {
  const verified = store.readRecords();
  if (!verified.ok) {
    return {
      ok: false,
      reason: stateFailureReason(verified.error.code),
      code: verified.error.code,
    };
  }
  const records: MergeWaiverRecord[] = [];
  for (const ledgerRecord of verified.value.records) {
    if (!ledgerRecord.key.startsWith(MERGE_WAIVER_RECORD_KEY_PREFIX)) continue;
    if (ledgerRecord.kind !== MERGE_WAIVER_RECORD_KIND) return torn();
    const payload = ledgerRecord.payload;
    if (!isRecord(payload)) return torn();
    if (payload.schema !== MERGE_WAIVER_SCHEMA) return incompatible();
    if (!isWaiver(payload)) return torn();
    records.push(payload);
  }
  return {
    ok: true,
    verifiedEmpty: records.length === 0,
    records,
    evidence: verified.value.evidence,
  };
};

/** Read every verified transaction record for one change ref, oldest first. */
export const readMergeTransactions = (
  store: StateStorePort,
  changeRef: string,
): MergeStateRead<MergeTransactionRecord> =>
  readMergeRecords(store, changeRef, {
    prefix: MERGE_TRANSACTION_RECORD_KEY_PREFIX,
    kind: MERGE_TRANSACTION_RECORD_KIND,
    schema: MERGE_TRANSACTION_SCHEMA,
    isRecord: isTransaction,
  });

/** Read every verified held-landing record for one change ref, oldest first. */
export const readMergeHeldLandings = (
  store: StateStorePort,
  changeRef: string,
): MergeStateRead<MergeHeldLandingRecord> =>
  readMergeRecords(store, changeRef, {
    prefix: MERGE_HELD_LANDING_RECORD_KEY_PREFIX,
    kind: MERGE_HELD_LANDING_RECORD_KIND,
    schema: MERGE_HELD_LANDING_SCHEMA,
    isRecord: isHeldLanding,
  });

/** Read every verified landing-decision record for one change ref, oldest first. */
export const readMergeLandingDecisions = (
  store: StateStorePort,
  changeRef: string,
): MergeStateRead<MergeLandingDecisionRecord> =>
  readMergeRecords(store, changeRef, {
    prefix: MERGE_LANDING_DECISION_RECORD_KEY_PREFIX,
    kind: MERGE_LANDING_DECISION_RECORD_KIND,
    schema: MERGE_LANDING_DECISION_SCHEMA,
    isRecord: isLandingDecision,
  });

/** Read every verified landing-decision record across all change refs. */
export const readAllMergeLandingDecisions = (
  store: StateStorePort,
): MergeStateRead<MergeLandingDecisionRecord> => {
  const verified = store.readRecords(MERGE_LANDING_DECISION_RECORD_KEY_PREFIX);
  if (!verified.ok) {
    return {
      ok: false,
      reason: stateFailureReason(verified.error.code),
      code: verified.error.code,
    };
  }
  const records: MergeLandingDecisionRecord[] = [];
  for (const ledgerRecord of verified.value.records) {
    if (!ledgerRecord.key.startsWith(MERGE_LANDING_DECISION_RECORD_KEY_PREFIX)) continue;
    if (ledgerRecord.kind !== MERGE_LANDING_DECISION_RECORD_KIND) return torn();
    const payload = ledgerRecord.payload;
    if (!isRecord(payload)) return torn();
    if (payload.schema !== MERGE_LANDING_DECISION_SCHEMA) return incompatible();
    if (!isLandingDecision(payload)) return torn();
    records.push(payload);
  }
  return {
    ok: true,
    verifiedEmpty: records.length === 0,
    records,
    evidence: verified.value.evidence,
  };
};

/** Read every verified held-landing record across all change refs. */
export const readAllMergeHeldLandings = (
  store: StateStorePort,
): MergeStateRead<MergeHeldLandingRecord> => {
  const verified = store.readRecords(MERGE_HELD_LANDING_RECORD_KEY_PREFIX);
  if (!verified.ok) {
    return {
      ok: false,
      reason: stateFailureReason(verified.error.code),
      code: verified.error.code,
    };
  }
  const records: MergeHeldLandingRecord[] = [];
  for (const ledgerRecord of verified.value.records) {
    if (!ledgerRecord.key.startsWith(MERGE_HELD_LANDING_RECORD_KEY_PREFIX)) continue;
    if (ledgerRecord.kind !== MERGE_HELD_LANDING_RECORD_KIND) return torn();
    const payload = ledgerRecord.payload;
    if (!isRecord(payload)) return torn();
    if (payload.schema !== MERGE_HELD_LANDING_SCHEMA) return incompatible();
    if (!isHeldLanding(payload)) return torn();
    records.push(payload);
  }
  return {
    ok: true,
    verifiedEmpty: records.length === 0,
    records,
    evidence: verified.value.evidence,
  };
};

/** Append one fenced, post-append-verified gate-verification record. */
export const appendMergeGateVerification = (
  store: StateStorePort,
  request: { readonly record: MergeGateVerificationRecord; readonly fenceToken: string },
): StateResult<MergeStateAppend> =>
  appendMergeRecord(store, {
    kind: MERGE_GATE_VERIFICATION_RECORD_KIND,
    recordKey: mergeGateVerificationRecordKey(request.record.changeRef),
    record: request.record,
    payload: verificationPayload(request.record),
    fenceToken: request.fenceToken,
    equals: isVerification,
  });

/** Append one fenced, post-append-verified waiver record. */
export const appendMergeWaiver = (
  store: StateStorePort,
  request: { readonly record: MergeWaiverRecord; readonly fenceToken: string },
): StateResult<MergeStateAppend> =>
  appendMergeRecord(store, {
    kind: MERGE_WAIVER_RECORD_KIND,
    recordKey: mergeWaiverRecordKey(request.record.changeRef),
    record: request.record,
    payload: waiverPayload(request.record),
    fenceToken: request.fenceToken,
    equals: isWaiver,
  });

/** Append one fenced, post-append-verified held-landing record. */
export const appendMergeHeldLanding = (
  store: StateStorePort,
  request: { readonly record: MergeHeldLandingRecord; readonly fenceToken: string },
): StateResult<MergeStateAppend> =>
  appendMergeRecord(store, {
    kind: MERGE_HELD_LANDING_RECORD_KIND,
    recordKey: mergeHeldLandingRecordKey(request.record.changeRef),
    record: request.record,
    payload: heldLandingPayload(request.record),
    fenceToken: request.fenceToken,
    equals: isHeldLanding,
  });

/** Append one fenced, post-append-verified transaction record. */
export const appendMergeTransaction = (
  store: StateStorePort,
  request: { readonly record: MergeTransactionRecord; readonly fenceToken: string },
): StateResult<MergeStateAppend> =>
  appendMergeRecord(store, {
    kind: MERGE_TRANSACTION_RECORD_KIND,
    recordKey: mergeTransactionRecordKey(request.record.changeRef),
    record: request.record,
    payload: transactionPayload(request.record),
    fenceToken: request.fenceToken,
    equals: isTransaction,
  });

/** Append one fenced, post-append-verified landing-decision record. */
export const appendMergeLandingDecision = (
  store: StateStorePort,
  request: { readonly record: MergeLandingDecisionRecord; readonly fenceToken: string },
): StateResult<MergeStateAppend> =>
  appendMergeRecord(store, {
    kind: MERGE_LANDING_DECISION_RECORD_KIND,
    recordKey: mergeLandingDecisionRecordKey(request.record.changeRef),
    record: request.record,
    payload: landingDecisionPayload(request.record),
    fenceToken: request.fenceToken,
    equals: isLandingDecision,
  });
