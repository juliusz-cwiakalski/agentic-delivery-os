/**
 * The durable dispatch evidence ledger (GH-239 F-4; EVT-1..EVT-3; DM-1..DM-4).
 *
 * Additive inside `delivery.state.v1`: one fenced append plus a verified
 * post-append read per attempt, divergence, and handover record; latest-per-key
 * and latest-per-identity folds; the derived authority view is replaced
 * atomically from the folded handover ledger. Identical replays append nothing.
 */
import {
  DISPATCH_ATTEMPT_KEY_PREFIX,
  DISPATCH_ATTEMPT_PAYLOAD_SCHEMA,
  DISPATCH_ATTEMPT_RECORD_KIND,
  DISPATCH_AUTHORITY_DOCUMENT_NAME,
  DISPATCH_DIVERGENCE_KEY_PREFIX,
  DISPATCH_DIVERGENCE_PAYLOAD_SCHEMA,
  DISPATCH_DIVERGENCE_RECORD_KIND,
  DISPATCH_EVIDENCE_CLASSES,
  DISPATCH_HANDOVER_KEY_PREFIX,
  DISPATCH_HANDOVER_PAYLOAD_SCHEMA,
  DISPATCH_HANDOVER_RECORD_KIND,
  DISPATCH_LANE_KEY_PREFIX,
  DISPATCH_LANE_PAYLOAD_SCHEMA,
  DISPATCH_LANE_PUSH_KEY_PREFIX,
  DISPATCH_LANE_PUSH_MAX_PAYLOAD_BYTES,
  DISPATCH_LANE_PUSH_PAYLOAD_SCHEMA,
  DISPATCH_LANE_PUSH_RECORD_KIND,
  DISPATCH_LANE_PUSH_VERDICTS,
  DISPATCH_LANE_RECORD_KIND,
  DISPATCH_LANE_SYNC_CAUSES,
  DISPATCH_LANE_SYNC_KEY_PREFIX,
  DISPATCH_LANE_SYNC_MAX_PAYLOAD_BYTES,
  DISPATCH_LANE_SYNC_OPEN_SYNC_TRIGGER,
  DISPATCH_LANE_SYNC_PAYLOAD_SCHEMA,
  DISPATCH_LANE_SYNC_RECORD_KIND,
  DISPATCH_LANE_SYNC_RECORD_OUTCOMES,
  DISPATCH_LANE_WORKTREE_KEY_PREFIX,
  DISPATCH_LANE_WORKTREE_PAYLOAD_SCHEMA,
  DISPATCH_LANE_WORKTREE_RECORD_KIND,
  DISPATCH_MAX_ATTEMPT_RECORDS,
  DISPATCH_MAX_EVIDENCE_REFS,
  DISPATCH_MAX_NOTE_CHARS,
  DISPATCH_PUSH_RECORDABLE_CAUSES,
  DISPATCH_SEAT_BINDING_KEY_PREFIX,
  DISPATCH_STOP_CAUSES,
  DISPATCH_STOP_PARK_REASONS,
  DISPATCH_SEAT_BINDING_PAYLOAD_SCHEMA,
  DISPATCH_SEAT_BINDING_RECORD_KIND,
  type DispatchAttemptRecord,
  type DispatchAuthorityView,
  type DispatchDivergenceRecord,
  type DispatchHandoverRecord,
  type DispatchLanePushRecord,
  type DispatchLaneRecord,
  type DispatchLaneSeats,
  type DispatchLaneSyncRecord,
  type DispatchLaneWorktreeRecord,
  type DispatchObservedRun,
  type DispatchSeatBindingEntry,
  type DispatchSeatBindingPayload,
  type DispatchSeatBindingSessionCap,
  dispatchAttemptRecordKey,
  dispatchDivergenceRecordKey,
  dispatchHandoverRecordKey,
  dispatchLanePushRecordKey,
  dispatchLaneRecordKey,
  dispatchLaneSyncRecordKey,
  dispatchLaneWorktreeRecordKey,
  HARNESS_KINDS,
  HARNESS_RUN_OUTCOMES,
  HARNESS_VERSION_WINDOW_ORIGINS,
  isHarnessVersionWindow,
  SEAT_BINDING_MAX_PAYLOAD_BYTES,
  SEAT_BINDING_MAX_RECORD_ENTRIES,
  SEAT_BINDING_SESSION_GROUP_CAP,
  SEAT_BINDING_STRING_MAX_BYTES,
  SEAT_BINDING_UNOBSERVED_REASON,
  SEAT_BINDING_VERDICTS,
  SEATS_MAX_ENTRIES,
  type StateAppendOutcome,
  type StateFailureCode,
  type StateJsonValue,
  type StateReadEvidence,
  type StateRecord,
  type StateStorePort,
} from "#contracts";

/** One verified ledger read, with any declared truncation. */
export type DispatchLedgerRead<T> =
  | {
      readonly ok: true;
      readonly records: readonly T[];
      readonly verifiedEmpty: boolean;
      readonly truncation?: { readonly bound: number; readonly omittedRecords: number };
      readonly evidence: StateReadEvidence;
    }
  | { readonly ok: false; readonly code: StateFailureCode; readonly path: string };

/** One append outcome: landed, an identical noop, or a classified refusal. */
export type DispatchAppendResult<T> =
  | { readonly ok: true; readonly appended: boolean; readonly record: T }
  | { readonly ok: false; readonly code: string; readonly path: string };

type RecordSpec<T> = {
  readonly kind: string;
  readonly schema: string;
  readonly keyPrefix: string;
  readonly isRecord: (value: unknown) => value is T;
  readonly max: number;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isInstant = (value: unknown): value is string =>
  typeof value === "string" && Number.isFinite(Date.parse(value));

/**
 * GH-426 DM-1, NFR-9: the observed-run fact. Identifiers, two instants and one
 * closed token only, single line and bounded; an end at or after the start. A
 * malformed member is refused so it can never be appended.
 */
const isObservedRun = (value: unknown): value is DispatchObservedRun =>
  isRecord(value) &&
  typeof value.sessionId === "string" &&
  value.sessionId.length > 0 &&
  isInstant(value.startedAt) &&
  isInstant(value.endedAt) &&
  Date.parse(value.endedAt as string) >= Date.parse(value.startedAt as string) &&
  HARNESS_RUN_OUTCOMES.some((outcome) => outcome === value.outcome);

const isBoundedRefs = (value: unknown): value is readonly string[] =>
  Array.isArray(value) &&
  value.length <= DISPATCH_MAX_EVIDENCE_REFS &&
  value.every((entry) => typeof entry === "string");

const isComparison = (value: unknown): boolean => {
  if (!isRecord(value)) return false;
  const cls = value.class;
  const outcome = value.outcome;
  const nullToken = value.token === null;
  if (cls !== "verify-change" && cls !== "tracker-truth" && cls !== "not-applicable") return false;
  if (outcome !== "match" && outcome !== "mismatch" && outcome !== "not-applicable") return false;
  const notApplicableClass = cls === "not-applicable";
  const notApplicableOutcome = outcome === "not-applicable";
  return nullToken === notApplicableClass && notApplicableOutcome === notApplicableClass;
};

const isCorroboration = (value: unknown): boolean => {
  if (!isRecord(value)) return false;
  const state = (entry: unknown): boolean =>
    entry === "satisfied" || entry === "unsatisfied" || entry === "not-applicable";
  return state(value.pmNotes) && state(value.tracker) && state(value.ci);
};

/** The closed evidence-class guard (AC-F4-5). */
export const isEvidenceClass = (value: unknown): boolean =>
  typeof value === "string" && (DISPATCH_EVIDENCE_CLASSES as readonly string[]).includes(value);

/** A held-identity list: bounded, non-empty strings, no duplicates. */
const isSessionIds = (value: unknown): value is readonly string[] =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.every((entry) => typeof entry === "string" && entry.length > 0) &&
  new Set(value).size === value.length;

/**
 * One recorded window origin: the closed `shipped`/`configured` vocabulary.
 * The window's own rule is the contracts-tier predicate, called below, so the
 * record guard and the configuration resolver cannot drift (GH-480; TDR-0091).
 */
const isVersionWindowOrigin = (value: unknown): boolean =>
  (HARNESS_VERSION_WINDOW_ORIGINS as readonly unknown[]).includes(value);

/** One recorded single-seat binding (GH-335 DM-4): three non-empty strings. */
const isRecordedBinding = (value: unknown): value is Record<string, unknown> =>
  isRecord(value) &&
  typeof value.agent === "string" &&
  value.agent.length > 0 &&
  typeof value.seat === "string" &&
  value.seat.length > 0 &&
  typeof value.resolvedModel === "string" &&
  value.resolvedModel.length > 0 &&
  (value.envName === undefined || (typeof value.envName === "string" && value.envName.length > 0));

const isAttemptRecord = (value: unknown): value is DispatchAttemptRecord =>
  isRecord(value) &&
  value.schema === DISPATCH_ATTEMPT_PAYLOAD_SCHEMA &&
  typeof value.attemptId === "string" &&
  typeof value.repository === "string" &&
  typeof value.ref === "string" &&
  typeof value.harness === "string" &&
  isEvidenceClass(value.evidenceClass) &&
  isInstant(value.startedAt) &&
  isInstant(value.finishedAt) &&
  (value.handoverState === "dual-run" || value.handoverState === "authoritative") &&
  typeof value.outcome === "string" &&
  typeof value.token === "string" &&
  isComparison(value.comparison) &&
  typeof value.falseSuccess === "boolean" &&
  isCorroboration(value.corroboration) &&
  isBoundedRefs(value.evidenceRefs) &&
  isInstant(value.recordedAt) &&
  // GH-335 additive facts: both optional, each validated when present so a
  // malformed binding is refused and a role-less record stays valid.
  (value.sessionIds === undefined || isSessionIds(value.sessionIds)) &&
  (value.binding === undefined || isRecordedBinding(value.binding)) &&
  // GH-335 F-1/F-2 recorded-outcome facts: optional, validated when present.
  (value.harnessVersion === undefined ||
    value.harnessVersion === null ||
    (typeof value.harnessVersion === "string" && value.harnessVersion.length > 0)) &&
  (value.versionVerdict === undefined ||
    value.versionVerdict === "inside" ||
    value.versionVerdict === "outside" ||
    value.versionVerdict === "indeterminate") &&
  (value.mode === undefined ||
    value.mode === "per-invocation-private-server" ||
    value.mode === "managed-background-service" ||
    value.mode === "running-server-client") &&
  (value.modeOrigin === undefined ||
    value.modeOrigin === "defaults" ||
    value.modeOrigin === "configured") &&
  // GH-480: the effective window and origin, optional and validated when present.
  (value.versionWindow === undefined || isHarnessVersionWindow(value.versionWindow)) &&
  (value.versionWindowOrigin === undefined || isVersionWindowOrigin(value.versionWindowOrigin)) &&
  // GH-426 DM-1: the observed run, optional and validated when present.
  (value.observedRun === undefined || isObservedRun(value.observedRun));

const isDivergenceRecord = (value: unknown): value is DispatchDivergenceRecord =>
  isRecord(value) &&
  value.schema === DISPATCH_DIVERGENCE_PAYLOAD_SCHEMA &&
  typeof value.divergenceId === "string" &&
  typeof value.repository === "string" &&
  typeof value.ref === "string" &&
  typeof value.attemptId === "string" &&
  (value.state === "open" || value.state === "resolved") &&
  typeof value.engineToken === "string" &&
  isInstant(value.recordedAt) &&
  isBoundedRefs(value.evidenceRefs) &&
  (value.note === undefined ||
    (typeof value.note === "string" && value.note.length <= DISPATCH_MAX_NOTE_CHARS));

const isHandoverRecord = (value: unknown): value is DispatchHandoverRecord =>
  isRecord(value) &&
  value.schema === DISPATCH_HANDOVER_PAYLOAD_SCHEMA &&
  typeof value.repository === "string" &&
  (value.operation === "authoritative" || value.operation === "dual-run") &&
  isRecord(value.conditions) &&
  typeof value.principal === "string" &&
  isInstant(value.recordedAt) &&
  isBoundedRefs(value.evidenceRefs);

const classifyLedger = <T>(
  spec: RecordSpec<T>,
  ledgerRecords: readonly {
    readonly key: string;
    readonly kind: string;
    readonly payload: unknown;
  }[],
  evidence: StateReadEvidence,
): DispatchLedgerRead<T> => {
  const records: T[] = [];
  for (const ledgerRecord of ledgerRecords) {
    if (!ledgerRecord.key.startsWith(spec.keyPrefix)) continue;
    if (ledgerRecord.kind !== spec.kind || !spec.isRecord(ledgerRecord.payload)) {
      return { ok: false, code: "state.store.torn", path: evidence.storePath };
    }
    records.push(ledgerRecord.payload);
  }
  const overflow = Math.max(0, records.length - spec.max);
  const bounded = overflow === 0 ? records : records.slice(records.length - spec.max);
  return {
    ok: true,
    records: bounded,
    verifiedEmpty: bounded.length === 0,
    ...(overflow === 0 ? {} : { truncation: { bound: spec.max, omittedRecords: overflow } }),
    evidence,
  };
};

const readLedger = <T>(store: StateStorePort, spec: RecordSpec<T>): DispatchLedgerRead<T> => {
  const read = store.readRecords(spec.keyPrefix);
  if (!read.ok) return { ok: false, code: read.error.code, path: read.error.location.path };
  return classifyLedger(spec, read.value.records, read.value.evidence);
};

type RecentLedgerRead = {
  readonly snapshot: readonly StateRecord[];
  readonly lastSequence: number;
  readonly observeTail: (records: readonly StateRecord[]) => void;
  readonly observeFailure?: () => void;
};

const mergeRecentLedgerRecords = (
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

/**
 * Read one dispatch family through the bounded recent-record tail when the
 * caller shares a pre-fence snapshot and window-alignment tracker (GH-630);
 * absent the option or a store without the recent reader, the delivered
 * whole-ledger prefix read stays unchanged.
 */
const readLedgerWithRecent = <T>(
  store: StateStorePort,
  spec: RecordSpec<T>,
  recent: RecentLedgerRead | undefined,
): DispatchLedgerRead<T> => {
  if (recent === undefined) return readLedger(store, spec);
  const reader = store.readRecentRecords;
  if (reader === undefined) return readLedger(store, spec);
  const read = reader.call(store, spec.keyPrefix);
  if (!read.ok) {
    recent.observeFailure?.();
    return { ok: false, code: read.error.code, path: read.error.location.path };
  }
  recent.observeTail(read.value.records);
  const merged = mergeRecentLedgerRecords(recent.snapshot, read.value.records, recent.lastSequence);
  return classifyLedger(spec, merged, read.value.evidence);
};

const appendLedger = <T>(
  store: StateStorePort,
  fenceToken: string,
  kind: string,
  keyPrefix: string,
  recordKey: string,
  payload: T,
  immutable: boolean,
): DispatchAppendResult<T> => {
  const before = store.readRecords(keyPrefix);
  if (!before.ok) return { ok: false, code: before.error.code, path: before.error.location.path };
  const previous = [...before.value.records]
    .reverse()
    .find((entry) => entry.key === recordKey && entry.kind === kind);
  if (previous !== undefined) {
    if (JSON.stringify(previous.payload) === JSON.stringify(payload)) {
      return { ok: true, appended: false, record: payload };
    }
    // Immutability: a second different append for one identity is refused and
    // the original record stays byte-identical. Append-only folds (divergence
    // open -> resolved, handover flip -> reversal) pass `immutable: false`.
    if (immutable) return { ok: false, code: "state.write.failed", path: recordKey };
  }
  const acquired = store.acquireFence(fenceToken);
  if (!acquired.ok)
    return { ok: false, code: acquired.error.code, path: acquired.error.location.path };
  let appended: StateAppendOutcome | undefined;
  let appendCode: string | undefined;
  try {
    const result = store.append(acquired.value.handle, {
      kind,
      recordKey,
      payload: payload as StateJsonValue,
    });
    if (result.ok) appended = result.value;
    else appendCode = result.error.code;
  } catch {
    appendCode = "state.write.failed";
  } finally {
    const released = store.releaseFence(acquired.value.handle);
    if (appendCode === undefined && !released.ok) appendCode = released.error.code;
  }
  if (appended === undefined) {
    return { ok: false, code: appendCode ?? "state.write.failed", path: recordKey };
  }
  const after = store.readRecords(keyPrefix);
  if (!after.ok) return { ok: false, code: after.error.code, path: after.error.location.path };
  const found = after.value.records.some(
    (entry) =>
      entry.kind === kind &&
      entry.key === recordKey &&
      JSON.stringify(entry.payload) === JSON.stringify(payload),
  );
  if (!found) return { ok: false, code: "state.write.failed", path: appended.path };
  return { ok: true, appended: true, record: payload };
};

/** Read the attempt evidence, bounded and with declared truncation. */
export const readDispatchAttempts = (
  store: StateStorePort,
  options: { readonly max?: number } = {},
): DispatchLedgerRead<DispatchAttemptRecord> =>
  readLedger(store, {
    kind: DISPATCH_ATTEMPT_RECORD_KIND,
    schema: DISPATCH_ATTEMPT_PAYLOAD_SCHEMA,
    keyPrefix: DISPATCH_ATTEMPT_KEY_PREFIX,
    isRecord: isAttemptRecord,
    max: options.max ?? DISPATCH_MAX_ATTEMPT_RECORDS,
  });

/**
 * The app-local distinguishable not-found sentinel for a resolve target.
 *
 * It is not an error-table identity: the resolve surface maps it to
 * `input.value.rejected`, while a genuine store key-set failure keeps
 * `state.keys.missing`.
 */
export const DISPATCH_DIVERGENCE_NOT_FOUND = "divergence-not-found" as const;

/** Append exactly one attempt record; a differing replay is refused. */
export const appendDispatchAttempt = (
  store: StateStorePort,
  fenceToken: string,
  record: DispatchAttemptRecord,
): DispatchAppendResult<DispatchAttemptRecord> => {
  const recordKey = dispatchAttemptRecordKey(record.attemptId);
  if (!isEvidenceClass(record.evidenceClass) || !isAttemptRecord(record)) {
    return { ok: false, code: "state.write.failed", path: recordKey };
  }
  return appendLedger(
    store,
    fenceToken,
    DISPATCH_ATTEMPT_RECORD_KIND,
    DISPATCH_ATTEMPT_KEY_PREFIX,
    recordKey,
    record,
    true,
  );
};

/** Read every divergence record in append order. */
export const readDispatchDivergences = (
  store: StateStorePort,
): DispatchLedgerRead<DispatchDivergenceRecord> =>
  readLedger(store, {
    kind: DISPATCH_DIVERGENCE_RECORD_KIND,
    schema: DISPATCH_DIVERGENCE_PAYLOAD_SCHEMA,
    keyPrefix: DISPATCH_DIVERGENCE_KEY_PREFIX,
    isRecord: isDivergenceRecord,
    max: DISPATCH_MAX_ATTEMPT_RECORDS,
  });

/** Fold divergences to the latest state per identifier, preserving history. */
export const foldDispatchDivergences = (
  records: readonly DispatchDivergenceRecord[],
): readonly DispatchDivergenceRecord[] => {
  const latest = new Map<string, DispatchDivergenceRecord>();
  for (const record of records) latest.set(record.divergenceId, record);
  return [...latest.values()];
};

/** Append one divergence open record. */
export const appendDispatchDivergence = (
  store: StateStorePort,
  fenceToken: string,
  record: DispatchDivergenceRecord,
): DispatchAppendResult<DispatchDivergenceRecord> => {
  const recordKey = dispatchDivergenceRecordKey(record.divergenceId);
  if (!isDivergenceRecord(record)) {
    return { ok: false, code: "state.write.failed", path: recordKey };
  }
  return appendLedger(
    store,
    fenceToken,
    DISPATCH_DIVERGENCE_RECORD_KIND,
    DISPATCH_DIVERGENCE_KEY_PREFIX,
    recordKey,
    record,
    false,
  );
};

/**
 * Resolve a divergence append-only: the original open record stays byte
 * identical and the resolved record carries the bounded note, principal, and
 * timestamp. An already-resolved or unknown identifier is a noop/refusal.
 */
export const resolveDispatchDivergence = (
  store: StateStorePort,
  fenceToken: string,
  input: {
    readonly divergenceId: string;
    readonly note: string;
    readonly principal: string;
    readonly recordedAt: string;
  },
): DispatchAppendResult<DispatchDivergenceRecord> => {
  const read = readDispatchDivergences(store);
  if (!read.ok) return { ok: false, code: read.code, path: read.path };
  const folded = foldDispatchDivergences(read.records).find(
    (record) => record.divergenceId === input.divergenceId,
  );
  if (folded === undefined) {
    return { ok: false, code: DISPATCH_DIVERGENCE_NOT_FOUND, path: input.divergenceId };
  }
  if (folded.state === "resolved") return { ok: true, appended: false, record: folded };
  const note = input.note.slice(0, DISPATCH_MAX_NOTE_CHARS);
  const resolved: DispatchDivergenceRecord = {
    ...folded,
    state: "resolved",
    note,
    principal: input.principal,
    resolvedAt: input.recordedAt,
    recordedAt: input.recordedAt,
  };
  return appendDispatchDivergence(store, fenceToken, resolved);
};

/** Read every handover record in append order. */
export const readDispatchHandover = (
  store: StateStorePort,
): DispatchLedgerRead<DispatchHandoverRecord> =>
  readLedger(store, {
    kind: DISPATCH_HANDOVER_RECORD_KIND,
    schema: DISPATCH_HANDOVER_PAYLOAD_SCHEMA,
    keyPrefix: DISPATCH_HANDOVER_KEY_PREFIX,
    isRecord: isHandoverRecord,
    max: DISPATCH_MAX_ATTEMPT_RECORDS,
  });

/** Append one handover or reversal record. */
export const appendDispatchHandover = (
  store: StateStorePort,
  fenceToken: string,
  record: DispatchHandoverRecord,
): DispatchAppendResult<DispatchHandoverRecord> => {
  const recordKey = dispatchHandoverRecordKey(record.repository);
  if (!isHandoverRecord(record)) {
    return { ok: false, code: "state.write.failed", path: recordKey };
  }
  // A handover and its reversal are distinct operations and both land; only an
  // identical replay is a noop.
  const read = readDispatchHandover(store);
  if (!read.ok) return { ok: false, code: read.code, path: read.path };
  const identical = read.records.find(
    (existing) =>
      existing.repository === record.repository &&
      existing.operation === record.operation &&
      existing.recordedAt === record.recordedAt,
  );
  if (identical !== undefined) return { ok: true, appended: false, record: identical };
  return appendLedger(
    store,
    fenceToken,
    DISPATCH_HANDOVER_RECORD_KIND,
    DISPATCH_HANDOVER_KEY_PREFIX,
    recordKey,
    record,
    false,
  );
};

/** Replace the derived authority view atomically from the folded truth. */
export const writeDispatchAuthority = (
  store: StateStorePort,
  fenceToken: string,
  view: DispatchAuthorityView,
): { readonly ok: true } | { readonly ok: false; readonly code: string; readonly path: string } => {
  const acquired = store.acquireFence(fenceToken);
  if (!acquired.ok)
    return { ok: false, code: acquired.error.code, path: acquired.error.location.path };
  const replaced = store.replaceDocument(acquired.value.handle, {
    name: DISPATCH_AUTHORITY_DOCUMENT_NAME,
    content: view as unknown as StateJsonValue,
  });
  const released = store.releaseFence(acquired.value.handle);
  if (!replaced.ok)
    return { ok: false, code: replaced.error.code, path: replaced.error.location.path };
  if (!released.ok)
    return { ok: false, code: released.error.code, path: released.error.location.path };
  return { ok: true };
};

/* ------------------------------------------------------------------------- */
/* GH-347 — the dispatch-owned durable lane record (DM-1, TDR-0049).         */
/* ------------------------------------------------------------------------- */

const isLaneOwner = (value: unknown): boolean =>
  isRecord(value) &&
  typeof value.processId === "number" &&
  Number.isInteger(value.processId) &&
  value.processId > 0 &&
  isInstant(value.startedAt);

/**
 * The lane's seat block guard (GH-422 DM-4): the DM-3 entries in roster order,
 * at most `SEATS_MAX_ENTRIES`, and a counted truncation that is exact when the
 * bound was reached and absent otherwise.
 */
const isBindingSetEntry = (value: unknown): boolean => {
  if (!isRecord(value)) return false;
  if (Object.keys(value).sort().join(",") !== "agent,model,seat,variable") return false;
  if (!seatBindingString(value.agent) || !seatBindingString(value.variable)) return false;
  if (value.seat !== null && !seatBindingString(value.seat)) return false;
  if (value.model !== null && !seatBindingString(value.model)) return false;
  return true;
};

const isLaneSeats = (value: unknown): value is DispatchLaneSeats => {
  if (!isRecord(value) || !Array.isArray(value.entries)) return false;
  if (
    Object.keys(value).sort().join(",") !==
    (value.truncation === undefined ? "entries" : "entries,truncation")
  ) {
    return false;
  }
  if (value.entries.length > SEATS_MAX_ENTRIES) return false;
  if (!value.entries.every((entry) => isBindingSetEntry(entry))) return false;
  if (value.truncation === undefined) return true;
  const truncation = value.truncation;
  if (!isRecord(truncation)) return false;
  if (typeof truncation.kept !== "number" || truncation.kept !== SEATS_MAX_ENTRIES) return false;
  return (
    typeof truncation.omitted === "number" &&
    Number.isInteger(truncation.omitted) &&
    truncation.omitted > 0
  );
};

/**
 * The closed lane-record guard (DM-1): the exact field set's values, the
 * `active`/`terminal` state, and the terminal-only token/outcome pair.
 */
export const isDispatchLaneRecord = (value: unknown): value is DispatchLaneRecord => {
  if (!isRecord(value)) return false;
  if (value.schema !== DISPATCH_LANE_PAYLOAD_SCHEMA) return false;
  if (typeof value.ref !== "string" || value.ref.length === 0) return false;
  if (typeof value.repository !== "string" || value.repository.length === 0) return false;
  if (typeof value.attemptId !== "string" || value.attemptId.length === 0) return false;
  if (typeof value.sessionId !== "string" || value.sessionId.length === 0) return false;
  if (!(HARNESS_KINDS as readonly string[]).includes(value.harnessKind as string)) return false;
  if (!isLaneOwner(value.owner)) return false;
  if (
    typeof value.iterationOrdinal !== "number" ||
    !Number.isInteger(value.iterationOrdinal) ||
    value.iterationOrdinal < 1
  ) {
    return false;
  }
  if (
    typeof value.restartsConsumed !== "number" ||
    !Number.isInteger(value.restartsConsumed) ||
    value.restartsConsumed < 0
  ) {
    return false;
  }
  if (!isInstant(value.recordedAt)) return false;
  // The lane's worktree context (GH-404 DM-1; review F-10): when present it
  // is a non-empty machine path — a non-string or empty value refuses the
  // record rather than flowing into path checks and surfaces.
  if (
    value.worktreePath !== undefined &&
    (typeof value.worktreePath !== "string" || value.worktreePath.length === 0)
  ) {
    return false;
  }
  if (
    value.providerProfile !== undefined &&
    (typeof value.providerProfile !== "string" || value.providerProfile.length === 0)
  ) {
    return false;
  }
  // GH-412 DM-6: `baseRef` is the recorded base branch; when present it is a
  // non-empty single-line ref, never an inferred or empty value.
  if (
    value.baseRef !== undefined &&
    (typeof value.baseRef !== "string" ||
      value.baseRef.length === 0 ||
      /[\r\n]/u.test(value.baseRef))
  ) {
    return false;
  }
  // GH-422 DM-4: the lane's `seats` block is bounded at `SEATS_MAX_ENTRIES`
  // with a counted, exact truncation; a malformed block refuses the record
  // rather than reaching a surface.
  if (value.seats !== undefined && !isLaneSeats(value.seats)) return false;
  // GH-480: the effective window and origin, optional and validated when present.
  if (value.versionWindow !== undefined && !isHarnessVersionWindow(value.versionWindow))
    return false;
  if (
    value.versionWindowOrigin !== undefined &&
    !isVersionWindowOrigin(value.versionWindowOrigin)
  ) {
    return false;
  }
  // GH-596: the additive gate-stop fields, validated when present so a
  // malformed stop record is refused and pre-change records stay readable.
  if (
    value.stopCause !== undefined &&
    !(DISPATCH_STOP_CAUSES as readonly string[]).includes(value.stopCause as string)
  ) {
    return false;
  }
  if (
    value.parkReason !== undefined &&
    !(DISPATCH_STOP_PARK_REASONS as readonly string[]).includes(value.parkReason as string)
  ) {
    return false;
  }
  if (value.eligibleAt !== undefined) {
    if (!isRecord(value.eligibleAt)) return false;
    if (Object.keys(value.eligibleAt).sort().join(",") !== "coolDownUntil,hostLoadBelow")
      return false;
    const hostLoadBelow = value.eligibleAt.hostLoadBelow;
    if (typeof hostLoadBelow !== "number" || !Number.isFinite(hostLoadBelow) || hostLoadBelow <= 0)
      return false;
    if (!isInstant(value.eligibleAt.coolDownUntil)) return false;
  }
  if (
    value.readmissionCount !== undefined &&
    (typeof value.readmissionCount !== "number" ||
      !Number.isInteger(value.readmissionCount) ||
      value.readmissionCount < 0)
  ) {
    return false;
  }
  if (value.state === "active")
    return value.lastToken === undefined && value.lastOutcome === undefined;
  if (value.state !== "terminal") return false;
  return typeof value.lastToken === "string" && typeof value.lastOutcome === "string";
};

/** Read every dispatch lane record in append order, bounded and verified. */
export const readDispatchLanes = (
  store: StateStorePort,
  options: {
    readonly max?: number;
    readonly recent?: {
      readonly snapshot: readonly StateRecord[];
      readonly lastSequence: number;
      readonly observeTail: (records: readonly StateRecord[]) => void;
      readonly observeFailure?: () => void;
    };
  } = {},
): DispatchLedgerRead<DispatchLaneRecord> =>
  readLedgerWithRecent(
    store,
    {
      kind: DISPATCH_LANE_RECORD_KIND,
      schema: DISPATCH_LANE_PAYLOAD_SCHEMA,
      keyPrefix: DISPATCH_LANE_KEY_PREFIX,
      isRecord: isDispatchLaneRecord,
      max: options.max ?? DISPATCH_MAX_ATTEMPT_RECORDS,
    },
    options.recent,
  );

/**
 * Append exactly one lane record: append-only, latest-wins per ref. A differing
 * record for the same ref is a new append, never a rewrite; only an identical
 * replay is a noop.
 */
export const appendDispatchLane = (
  store: StateStorePort,
  fenceToken: string,
  record: DispatchLaneRecord,
): DispatchAppendResult<DispatchLaneRecord> => {
  const recordKey = dispatchLaneRecordKey(record.ref);
  if (!isDispatchLaneRecord(record)) {
    return { ok: false, code: "state.write.failed", path: recordKey };
  }
  return appendLedger(
    store,
    fenceToken,
    DISPATCH_LANE_RECORD_KIND,
    DISPATCH_LANE_KEY_PREFIX,
    recordKey,
    record,
    false,
  );
};

/** The lane: the latest record for the ref, or `undefined` when none exists. */
export const latestDispatchLaneFor = (
  records: readonly DispatchLaneRecord[],
  ref: string,
): DispatchLaneRecord | undefined => {
  for (let index = records.length - 1; index >= 0; index -= 1) {
    const record = records[index];
    if (record !== undefined && record.ref === ref) return record;
  }
  return undefined;
};

/* ------------------------------------------------------------------------- */
/* GH-416 — the append-only lane-push record (DM-1, EVT/section 8.2).        */
/* ------------------------------------------------------------------------- */

/** The full-hex head grammar: a 40- or 64-character SHA. */
const LANE_PUSH_HEAD_PATTERN = /^[0-9a-f]{40,64}$/u;

/** The lane-push verdict that requires a cause; read from the closed pair. */
const LANE_PUSH_FAILED_VERDICT = DISPATCH_LANE_PUSH_VERDICTS[1];

const isLanePushVerdict = (value: unknown): value is DispatchLanePushRecord["verdict"] =>
  typeof value === "string" && (DISPATCH_LANE_PUSH_VERDICTS as readonly string[]).includes(value);

/**
 * The closed lane-push record guard (DM-1): the declared member values, the
 * `cause`-iff-`failed` rule, the optional identity pair, and the 512-byte bound.
 * It carries identifiers and full-hex SHAs only; no git text can pass.
 */
const isDispatchLanePushRecord = (value: unknown): value is DispatchLanePushRecord => {
  if (!isRecord(value)) return false;
  if (value.schema !== DISPATCH_LANE_PUSH_PAYLOAD_SCHEMA) return false;
  if (typeof value.ref !== "string" || value.ref.length === 0) return false;
  if (typeof value.repository !== "string" || value.repository.length === 0) return false;
  if (typeof value.branch !== "string" || value.branch.length === 0) return false;
  if (typeof value.head !== "string" || !LANE_PUSH_HEAD_PATTERN.test(value.head)) return false;
  if (!isLanePushVerdict(value.verdict)) return false;
  if (value.verdict === LANE_PUSH_FAILED_VERDICT) {
    if (typeof value.cause !== "string") return false;
    if (!(DISPATCH_PUSH_RECORDABLE_CAUSES as readonly string[]).includes(value.cause)) return false;
  } else if (value.cause !== undefined) {
    return false;
  }
  if (
    value.attemptId !== undefined &&
    (typeof value.attemptId !== "string" || value.attemptId.length === 0)
  ) {
    return false;
  }
  if (
    value.sessionId !== undefined &&
    (typeof value.sessionId !== "string" || value.sessionId.length === 0)
  ) {
    return false;
  }
  if (!isInstant(value.recordedAt)) return false;
  return (
    new TextEncoder().encode(JSON.stringify(value)).length <= DISPATCH_LANE_PUSH_MAX_PAYLOAD_BYTES
  );
};

/** Read every lane-push record in append order, bounded and verified (DM-1). */
export const readDispatchLanePushes = (
  store: StateStorePort,
  options: { readonly max?: number } = {},
): DispatchLedgerRead<DispatchLanePushRecord> =>
  readLedger(store, {
    kind: DISPATCH_LANE_PUSH_RECORD_KIND,
    schema: DISPATCH_LANE_PUSH_PAYLOAD_SCHEMA,
    keyPrefix: DISPATCH_LANE_PUSH_KEY_PREFIX,
    isRecord: isDispatchLanePushRecord,
    max: options.max ?? DISPATCH_MAX_ATTEMPT_RECORDS,
  });

/**
 * Append exactly one lane-push record under the store fence: append-only and
 * latest-wins per reference (a second push appends a new record; nothing is
 * rewritten). A malformed record is refused rather than written.
 */
export const appendDispatchLanePush = (
  store: StateStorePort,
  fenceToken: string,
  record: DispatchLanePushRecord,
): DispatchAppendResult<DispatchLanePushRecord> => {
  const recordKey = dispatchLanePushRecordKey(record.ref);
  if (!isDispatchLanePushRecord(record)) {
    return { ok: false, code: "state.write.failed", path: recordKey };
  }
  return appendLedger(
    store,
    fenceToken,
    DISPATCH_LANE_PUSH_RECORD_KIND,
    DISPATCH_LANE_PUSH_KEY_PREFIX,
    recordKey,
    record,
    false,
  );
};

/* ------------------------------------------------------------------------- */
/* GH-412 — the append-only lane-sync record (DM-4, spec section 8.2).       */
/* ------------------------------------------------------------------------- */

/** The full-hex head grammar shared by the sync record's SHA members. */
const LANE_SYNC_HEAD_PATTERN = /^[0-9a-f]{40,64}$/u;

/**
 * The four record outcomes read from the declared tuple, so this dispatch-named
 * module carries no delivery-result token literal (TC-TOKEN-001).
 */
const [, LANE_SYNC_SYNCED, LANE_SYNC_CONFLICTED, LANE_SYNC_FAILED] =
  DISPATCH_LANE_SYNC_RECORD_OUTCOMES;

const isLaneSyncOutcome = (value: unknown): value is DispatchLaneSyncRecord["outcome"] =>
  typeof value === "string" &&
  (DISPATCH_LANE_SYNC_RECORD_OUTCOMES as readonly string[]).includes(value);

const isLaneSyncCause = (value: unknown): boolean =>
  typeof value === "string" && (DISPATCH_LANE_SYNC_CAUSES as readonly string[]).includes(value);

const isOptionalNonEmptyString = (value: unknown): boolean =>
  value === undefined || (typeof value === "string" && value.length > 0);

const isSortedPathList = (value: unknown): value is readonly string[] => {
  if (!Array.isArray(value) || value.length === 0) return false;
  if (!value.every((entry) => typeof entry === "string" && entry.length > 0)) return false;
  for (let index = 1; index < value.length; index += 1) {
    const previous = value[index - 1] as string;
    const current = value[index] as string;
    if (current < previous) return false;
  }
  return true;
};

type LaneSyncResolvedEntry = {
  readonly path: string;
  readonly lines: readonly ("last_updated" | "related_changes")[];
};

const isLaneSyncResolvedEntry = (value: unknown): value is LaneSyncResolvedEntry => {
  if (!isRecord(value)) return false;
  for (const key of Object.keys(value)) {
    if (key !== "path" && key !== "lines") return false;
  }
  if (typeof value.path !== "string" || value.path.length === 0) return false;
  if (!Array.isArray(value.lines) || value.lines.length === 0) return false;
  let lastLineIndex = -1;
  for (const line of value.lines) {
    const lineIndex = line === "last_updated" ? 0 : line === "related_changes" ? 1 : -1;
    if (lineIndex <= lastLineIndex) return false;
    lastLineIndex = lineIndex;
  }
  return true;
};

const isLaneSyncResolvedEntries = (value: unknown): value is readonly LaneSyncResolvedEntry[] => {
  if (!Array.isArray(value)) return false;
  let previousPath: string | undefined;
  for (const entry of value) {
    if (!isLaneSyncResolvedEntry(entry)) return false;
    if (previousPath !== undefined && entry.path <= previousPath) return false;
    previousPath = entry.path;
  }
  return true;
};

/**
 * The closed lane-sync record guard (DM-4, R39): the declared member values,
 * the presence rules in both directions, identifiers and full-hex SHAs only,
 * and the 1024-byte bound.
 */
export const isDispatchLaneSyncRecord = (value: unknown): value is DispatchLaneSyncRecord => {
  if (!isRecord(value)) return false;
  if (value.schema !== DISPATCH_LANE_SYNC_PAYLOAD_SCHEMA) return false;
  if (typeof value.ref !== "string" || value.ref.length === 0) return false;
  if (typeof value.repository !== "string" || value.repository.length === 0) return false;
  if (typeof value.branch !== "string" || value.branch.length === 0) return false;
  if (!isLaneSyncOutcome(value.outcome)) return false;
  if (!isInstant(value.recordedAt)) return false;
  // R61: `headBefore` is absent exactly when the lane HEAD was unreadable; that
  // is a valid record, never an empty string or a fabricated SHA.
  if (
    value.headBefore !== undefined &&
    (typeof value.headBefore !== "string" || !LANE_SYNC_HEAD_PATTERN.test(value.headBefore))
  ) {
    return false;
  }
  if (!isOptionalNonEmptyString(value.baseRef)) return false;
  if (
    value.baseHead !== undefined &&
    (typeof value.baseHead !== "string" || !LANE_SYNC_HEAD_PATTERN.test(value.baseHead))
  ) {
    return false;
  }
  // R39: baseHead is required of no failed record and must be absent there.
  if (value.outcome === LANE_SYNC_FAILED && value.baseHead !== undefined) return false;
  if (value.outcome !== LANE_SYNC_FAILED && value.baseHead === undefined) return false;
  if (value.outcome === LANE_SYNC_SYNCED) {
    if (typeof value.headAfter !== "string" || !LANE_SYNC_HEAD_PATTERN.test(value.headAfter)) {
      return false;
    }
  } else if (value.headAfter !== undefined) {
    return false;
  }
  if (value.outcome === LANE_SYNC_CONFLICTED) {
    if (!isSortedPathList(value.paths)) return false;
    // R66: the total conflicted count travels with the record, so a `--check`
    // echo can name it without inventing a field.
    if (
      typeof value.pathsTotal !== "number" ||
      !Number.isInteger(value.pathsTotal) ||
      value.pathsTotal < value.paths.length
    ) {
      return false;
    }
  } else if (value.paths !== undefined || value.pathsTotal !== undefined) {
    return false;
  }
  if (value.resolved !== undefined || value.resolvedTotal !== undefined) {
    if (value.outcome !== LANE_SYNC_SYNCED) return false;
    if (value.resolved === undefined || value.resolvedTotal === undefined) return false;
    if (!isLaneSyncResolvedEntries(value.resolved)) return false;
    if (
      typeof value.resolvedTotal !== "number" ||
      !Number.isInteger(value.resolvedTotal) ||
      value.resolvedTotal < value.resolved.length ||
      (value.resolved.length === 0 && value.resolvedTotal < 1)
    ) {
      return false;
    }
  }
  if (value.outcome === LANE_SYNC_FAILED) {
    if (!isLaneSyncCause(value.cause)) return false;
  } else if (value.cause !== undefined) {
    return false;
  }
  if (
    value.iteration !== undefined &&
    (typeof value.iteration !== "number" ||
      !Number.isInteger(value.iteration) ||
      value.iteration < 1)
  ) {
    return false;
  }
  if (value.trigger !== undefined) {
    if (value.trigger !== DISPATCH_LANE_SYNC_OPEN_SYNC_TRIGGER) return false;
    if (value.iteration !== undefined) return false;
  }
  if (!isOptionalNonEmptyString(value.attemptId)) return false;
  if (!isOptionalNonEmptyString(value.sessionId)) return false;
  return (
    new TextEncoder().encode(JSON.stringify(value)).length <= DISPATCH_LANE_SYNC_MAX_PAYLOAD_BYTES
  );
};

/** Read every lane-sync record in append order, bounded and verified (DM-4). */
export const readDispatchLaneSyncs = (
  store: StateStorePort,
  options: {
    readonly max?: number;
    readonly recent?: {
      readonly snapshot: readonly StateRecord[];
      readonly lastSequence: number;
      readonly observeTail: (records: readonly StateRecord[]) => void;
      readonly observeFailure?: () => void;
    };
  } = {},
): DispatchLedgerRead<DispatchLaneSyncRecord> =>
  readLedgerWithRecent(
    store,
    {
      kind: DISPATCH_LANE_SYNC_RECORD_KIND,
      schema: DISPATCH_LANE_SYNC_PAYLOAD_SCHEMA,
      keyPrefix: DISPATCH_LANE_SYNC_KEY_PREFIX,
      isRecord: isDispatchLaneSyncRecord,
      max: options.max ?? DISPATCH_MAX_ATTEMPT_RECORDS,
    },
    options.recent,
  );

/**
 * Append exactly one lane-sync record under the store fence: append-only and
 * latest-wins per reference. A malformed record is refused rather than written.
 */
export const appendDispatchLaneSync = (
  store: StateStorePort,
  fenceToken: string,
  record: DispatchLaneSyncRecord,
): DispatchAppendResult<DispatchLaneSyncRecord> => {
  const recordKey = dispatchLaneSyncRecordKey(record.ref);
  if (!isDispatchLaneSyncRecord(record)) {
    return { ok: false, code: "state.write.failed", path: recordKey };
  }
  return appendLedger(
    store,
    fenceToken,
    DISPATCH_LANE_SYNC_RECORD_KIND,
    DISPATCH_LANE_SYNC_KEY_PREFIX,
    recordKey,
    record,
    false,
  );
};

/* ------------------------------------------------------------------------- */
/* GH-495 — the append-only lane-worktree record (API-01, AC-01..AC-03).      */
/* ------------------------------------------------------------------------- */

/**
 * An absolute machine path with no NUL. The guard refuses a relative path so
 * the durable provisioning fact can never name an ambiguous location.
 */
const isAbsoluteWorktreePath = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.startsWith("/") && !value.includes("\0");

/**
 * The closed lane-worktree record guard (API-01): the declared member values,
 * a non-empty ref/repository/attempt identity, known owner facts, a known
 * harness kind, an absolute worktree path, an optional single-line base ref and
 * provider profile, and the recorded instant. It carries identifiers and a path
 * only; no prompt, transcript, diff, or credential can pass.
 */
export const isDispatchLaneWorktreeRecord = (
  value: unknown,
): value is DispatchLaneWorktreeRecord => {
  if (!isRecord(value)) return false;
  if (value.schema !== DISPATCH_LANE_WORKTREE_PAYLOAD_SCHEMA) return false;
  if (typeof value.ref !== "string" || value.ref.length === 0) return false;
  if (typeof value.repository !== "string" || value.repository.length === 0) return false;
  if (typeof value.attemptId !== "string" || value.attemptId.length === 0) return false;
  if (!isLaneOwner(value.owner)) return false;
  if (!(HARNESS_KINDS as readonly string[]).includes(value.harnessKind as string)) return false;
  if (!isAbsoluteWorktreePath(value.worktreePath)) return false;
  if (
    value.baseRef !== undefined &&
    (typeof value.baseRef !== "string" ||
      value.baseRef.length === 0 ||
      /[\r\n]/u.test(value.baseRef))
  ) {
    return false;
  }
  if (
    value.providerProfile !== undefined &&
    (typeof value.providerProfile !== "string" || value.providerProfile.length === 0)
  ) {
    return false;
  }
  if (!isInstant(value.recordedAt)) return false;
  return true;
};

/** Read every lane-worktree record in append order, bounded and verified. */
export const readDispatchLaneWorktrees = (
  store: StateStorePort,
  options: { readonly max?: number } = {},
): DispatchLedgerRead<DispatchLaneWorktreeRecord> =>
  readLedger(store, {
    kind: DISPATCH_LANE_WORKTREE_RECORD_KIND,
    schema: DISPATCH_LANE_WORKTREE_PAYLOAD_SCHEMA,
    keyPrefix: DISPATCH_LANE_WORKTREE_KEY_PREFIX,
    isRecord: isDispatchLaneWorktreeRecord,
    max: options.max ?? DISPATCH_MAX_ATTEMPT_RECORDS,
  });

/**
 * Append exactly one lane-worktree record under the store fence: append-only
 * and newest-per-ref (one record per successful provisioning; nothing is
 * rewritten). A malformed record is refused rather than written, so a second
 * provisioning append can never hit `state.write.failed`.
 */
export const appendDispatchLaneWorktree = (
  store: StateStorePort,
  fenceToken: string,
  record: DispatchLaneWorktreeRecord,
): DispatchAppendResult<DispatchLaneWorktreeRecord> => {
  const recordKey = dispatchLaneWorktreeRecordKey(record.ref);
  if (!isDispatchLaneWorktreeRecord(record)) {
    return { ok: false, code: "state.write.failed", path: recordKey };
  }
  return appendLedger(
    store,
    fenceToken,
    DISPATCH_LANE_WORKTREE_RECORD_KIND,
    DISPATCH_LANE_WORKTREE_KEY_PREFIX,
    recordKey,
    record,
    false,
  );
};

/** The newest lane-worktree record for the ref, or `undefined` when none exists. */
export const latestDispatchLaneWorktreeFor = (
  records: readonly DispatchLaneWorktreeRecord[],
  ref: string,
): DispatchLaneWorktreeRecord | undefined => {
  for (let index = records.length - 1; index >= 0; index -= 1) {
    const record = records[index];
    if (record !== undefined && record.ref === ref) return record;
  }
  return undefined;
};

/* ------------------------------------------------------------------------- */
/* GH-422 F-5, EVT-1, DM-7 — the `dispatch.seat-binding` record (DEC-6).     */
/* ------------------------------------------------------------------------- */

const seatBindingString = (value: unknown): boolean =>
  typeof value === "string" &&
  value.length > 0 &&
  utf8ByteCount(value) <= SEAT_BINDING_STRING_MAX_BYTES &&
  !/[\r\n]/u.test(value);

/**
 * The closed key set of one stored object: a key outside the
 * declaration is refused, so no `cost`, `tokens_*`, `content` or other payload
 * field can ride a stored record.
 */
const hasExactlyKeys = (
  value: Record<string, unknown>,
  required: readonly string[],
  optional: readonly string[] = [],
): boolean => {
  const allowed = new Set([...required, ...optional]);
  return (
    Object.keys(value).every((key) => allowed.has(key)) && required.every((key) => key in value)
  );
};

const SEAT_BINDING_ENTRY_KEYS = [
  "sessionId",
  "agent",
  "seat",
  "bindingModel",
  "recordedModel",
  "verdict",
] as const;

const isSeatBindingVerdict = (value: unknown): boolean =>
  (SEAT_BINDING_VERDICTS as readonly unknown[]).includes(value);

const isSeatBindingEntry = (value: unknown): value is DispatchSeatBindingEntry => {
  if (!isRecord(value)) return false;
  if (!hasExactlyKeys(value, SEAT_BINDING_ENTRY_KEYS, ["reason"])) return false;
  if (!seatBindingString(value.sessionId) || !seatBindingString(value.agent)) return false;
  if (value.seat !== null && !seatBindingString(value.seat)) return false;
  if (value.bindingModel !== null && !seatBindingString(value.bindingModel)) return false;
  if (value.recordedModel !== null && !seatBindingString(value.recordedModel)) return false;
  if (!isSeatBindingVerdict(value.verdict)) return false;
  if (value.verdict === "unobserved") {
    if (value.reason !== SEAT_BINDING_UNOBSERVED_REASON) return false;
  } else if (value.reason !== undefined) {
    return false;
  }
  return true;
};

const isSessionCap = (value: unknown): value is DispatchSeatBindingSessionCap => {
  if (!isRecord(value)) return false;
  const keys = Object.keys(value).sort();
  if (keys.join(",") !== "cap,kept,omitted") return false;
  return [value.cap, value.kept, value.omitted].every(
    (figure) => typeof figure === "number" && Number.isInteger(figure) && figure >= 0,
  );
};

const isSeatBindingTruncation = (value: unknown): boolean => {
  if (!isRecord(value)) return false;
  if (!hasExactlyKeys(value, ["omitted", "cap"])) return false;
  return (
    value.cap === SEAT_BINDING_MAX_RECORD_ENTRIES &&
    typeof value.omitted === "number" &&
    Number.isInteger(value.omitted) &&
    value.omitted >= 0
  );
};

/** The walk-bound disclosure: three integers, a positive bound and a cut. */
const isIntegerFigure = (figure: unknown): figure is number =>
  typeof figure === "number" && Number.isInteger(figure) && figure >= 0;

const isWalkTruncation = (value: unknown): boolean => {
  if (!isRecord(value)) return false;
  if (!hasExactlyKeys(value, ["bound", "read", "omitted"])) return false;
  const bound = value.bound;
  const read = value.read;
  const omitted = value.omitted;
  if (!isIntegerFigure(bound) || !isIntegerFigure(read) || !isIntegerFigure(omitted)) {
    return false;
  }
  if (bound < 1) return false;
  if (read > bound) return false;
  // A disclosure states a cut; a complete read carries no member at all.
  return omitted >= 1;
};

const SEAT_BINDING_PAYLOAD_KEYS = [
  "ref",
  "repository",
  "attemptId",
  "providerProfile",
  "verifiedAt",
  "basis",
  "entryCount",
  "entries",
  "counts",
] as const;

/** The closed `dispatch.seat-binding` payload guard (EVT-1, DM-7). */
export const isDispatchSeatBindingPayload = (
  value: unknown,
): value is DispatchSeatBindingPayload => {
  if (!isRecord(value)) return false;
  if (
    !hasExactlyKeys(value, SEAT_BINDING_PAYLOAD_KEYS, [
      "truncation",
      "sessionCap",
      "walkTruncation",
    ])
  ) {
    return false;
  }
  if (!seatBindingString(value.ref) || !seatBindingString(value.repository)) return false;
  if (!seatBindingString(value.attemptId) || !seatBindingString(value.providerProfile))
    return false;
  if (!isInstant(value.verifiedAt)) return false;
  if (value.basis !== "recorded") return false;
  if (!Array.isArray(value.entries) || !value.entries.every(isSeatBindingEntry)) return false;
  if (
    typeof value.entryCount !== "number" ||
    !Number.isInteger(value.entryCount) ||
    value.entryCount < value.entries.length
  ) {
    return false;
  }
  if (value.entries.length > SEAT_BINDING_MAX_RECORD_ENTRIES) return false;
  const counts = value.counts;
  if (!isRecord(counts)) return false;
  if (Object.keys(counts).sort().join(",") !== "diverged,matched,unbound,unobserved") return false;
  // The counts describe the WHOLE pass (they sum to `entryCount`), so they are
  // reconciled with the total and bounded below by the kept entries' tally
  // (DM-7; review F-9).
  const tally = { matched: 0, diverged: 0, unobserved: 0, unbound: 0 };
  for (const entry of value.entries) tally[entry.verdict] += 1;
  let counted = 0;
  for (const verdict of SEAT_BINDING_VERDICTS) {
    const figure = counts[verdict];
    if (typeof figure !== "number" || !Number.isInteger(figure) || figure < 0) return false;
    if (figure < tally[verdict]) return false;
    counted += figure;
  }
  if (counted !== value.entryCount) return false;
  if (value.truncation !== undefined) {
    if (!isSeatBindingTruncation(value.truncation)) return false;
  }
  if (value.sessionCap !== undefined) {
    if (!isSessionCap(value.sessionCap)) return false;
    if (value.sessionCap.cap !== SEAT_BINDING_SESSION_GROUP_CAP) return false;
  }
  if (value.walkTruncation !== undefined) {
    if (!isWalkTruncation(value.walkTruncation)) return false;
  }
  const payloadBytes = utf8ByteCount(JSON.stringify(value));
  return payloadBytes <= SEAT_BINDING_MAX_PAYLOAD_BYTES;
};

/** Count UTF-8 bytes without a runtime text-encoding API (the ledger is neutral). */
const utf8ByteCount = (text: string): number => {
  let bytes = 0;
  for (const character of text) {
    const code = character.codePointAt(0) ?? 0;
    bytes += code <= 0x7f ? 1 : code <= 0x7ff ? 2 : code <= 0xffff ? 3 : 4;
  }
  return bytes;
};

/** Read every seat-binding record in append order, bounded and verified. */
export const readDispatchSeatBindings = (
  store: StateStorePort,
  options: { readonly max?: number } = {},
): DispatchLedgerRead<DispatchSeatBindingPayload> =>
  readLedger(store, {
    kind: DISPATCH_SEAT_BINDING_RECORD_KIND,
    schema: DISPATCH_SEAT_BINDING_PAYLOAD_SCHEMA,
    keyPrefix: DISPATCH_SEAT_BINDING_KEY_PREFIX,
    isRecord: isDispatchSeatBindingPayload,
    max: options.max ?? DISPATCH_MAX_ATTEMPT_RECORDS,
  });

/** Append exactly one seat-binding record under the store fence. */
export const appendDispatchSeatBinding = (
  store: StateStorePort,
  fenceToken: string,
  payload: DispatchSeatBindingPayload,
): DispatchAppendResult<DispatchSeatBindingPayload> => {
  const recordKey = `${DISPATCH_SEAT_BINDING_KEY_PREFIX}${payload.ref}`;
  if (!isDispatchSeatBindingPayload(payload)) {
    return { ok: false, code: "state.write.failed", path: recordKey };
  }
  return appendLedger(
    store,
    fenceToken,
    DISPATCH_SEAT_BINDING_RECORD_KIND,
    DISPATCH_SEAT_BINDING_KEY_PREFIX,
    recordKey,
    payload,
    false,
  );
};

/** The newest seat-binding record for the ref, or `undefined` when none exists. */
export const latestDispatchSeatBindingFor = (
  records: readonly DispatchSeatBindingPayload[],
  ref: string,
): DispatchSeatBindingPayload | undefined => {
  for (let index = records.length - 1; index >= 0; index -= 1) {
    const record = records[index];
    if (record !== undefined && record.ref === ref) return record;
  }
  return undefined;
};
