/**
 * The in-memory state shard over the delivered ledger record body (GH-489
 * F-1, API-1; DEC-01..DEC-06).
 *
 * Pure and I/O-free: the shard is built from an initial record list (a
 * verified load or an empty store), answers every read at a pinned sequence,
 * assigns the next sequence and the delivered FNV-1a checksum in memory, and
 * projects a rebuildable snapshot. The durable write, the fsync and the
 * socket live at the edges; this module never touches them.
 */
import {
  PHASE_TRANSITION_KIND,
  QUEUE_ENTRY_RECORD_KIND,
  QUEUE_LEASE_RECORD_KIND,
  QUEUE_PARK_RECORD_KIND,
  QUEUE_REMOVAL_RECORD_KIND,
  STATE_SCHEMA_VERSION,
  STATE_SERVICE_READ_RECORDS_PAGE_MAX_BYTES,
  STATE_SERVICE_READ_RECORDS_PAGE_MAX_RECORDS,
  type PhaseStateProjection,
  type PhaseTransitionRecord,
  type QueueLeaseRecord,
  type QueueParkRecord,
  type StateAppendRequest,
  type StateJsonValue,
  type StateRecord,
  type StateServiceAppendOutcome,
  type StateServiceFoldKind,
  type StateServiceFoldOutcome,
  type StateServiceLeaseFold,
  type StateServiceParkFold,
  type StateServiceQueueFold,
  type StateServiceReadOutcome,
  type StateServiceRecordsOutcome,
  type StateServiceRefusal,
  type StateServiceResult,
  type StateServiceSnapshot,
  type StateServiceWorkflowFold,
} from "#contracts";
import {
  buildRecord,
  checksumOfPayload,
  serializeRecord,
  verifiedPrefixLength,
  verifyLedger,
} from "../ledger.js";
import { foldPhaseState } from "../registry.js";

/** The separators that end a key family (prefix index granularity). */
const KEY_FAMILY_SEPARATORS = [".", ":"] as const;

/**
 * The key family a key belongs to: everything through the first `.` or `:`
 * separator, or the whole key when it carries neither. The snapshot indexes
 * keys by family; an arbitrary prefix query filters the sorted key set.
 */
export const stateServiceKeyFamily = (key: string): string => {
  let cut = -1;
  for (const separator of KEY_FAMILY_SEPARATORS) {
    const at = key.indexOf(separator);
    if (at >= 0 && (cut < 0 || at < cut)) cut = at;
  }
  return cut < 0 ? key : key.slice(0, cut + 1);
};

const utf8Length = (text: string): number => new TextEncoder().encode(text).length;

const digestKey = (kind: string, key: string, checksum: string): string =>
  `${kind}\u0000${key}\u0000${checksum}`;

/**
 * The one constant-time FNV-1a 64-bit digest over bytes as read (GH-542
 * DEC-06, RFIND-41): the 64-bit state is carried in two 32-bit lanes with
 * `Math.imul`, so it hashes multi-megabyte extents without per-byte BigInt
 * allocation. The result is 16 lowercase hex characters, byte-identical to the
 * BigInt FNV-1a 64-bit value over the same bytes.
 */
export const stateServiceDigest = (bytes: Uint8Array): string => {
  let high = 0xcbf29ce4;
  let low = 0x84222325;
  for (let index = 0; index < bytes.length; index += 1) {
    low = (low ^ (bytes[index] as number)) >>> 0;
    // low * 0x1b3 fits exactly in a double (below 2^41); the carry is the
    // high 32 bits of that 64-bit product, and the high lane multiplies by
    // both prime limbs through Math.imul's int32 wrap.
    const product = low * 435;
    const carry = Math.floor(product / 4294967296);
    const nextHigh = (Math.imul(high, 435) + Math.imul(low, 256) + carry) >>> 0;
    low = product >>> 0;
    high = nextHigh;
  }
  return `${high.toString(16).padStart(8, "0")}${low.toString(16).padStart(8, "0")}`;
};

/** The FNV-1a 64-bit digest of the verified ledger bytes (migration evidence). */
const ledgerTextDigest = (text: string): string =>
  stateServiceDigest(new TextEncoder().encode(text));

/** The verify-once migration load outcome (AC-07, DEC-07). */
export type StateServiceVerifiedLoad =
  | {
      readonly ok: true;
      readonly engine: StateServiceEngine;
      readonly recordCount: number;
      readonly byteCount: number;
      readonly sourceDigest: string;
    }
  | {
      readonly ok: false;
      readonly code: "state.store.torn" | "state.schema.mismatch";
      readonly detail: string;
      readonly position?: number;
    };

/**
 * Verify the whole existing ledger once and build the in-memory shard from it
 * (DEC-07). `byteOffset` is the verified prefix length in bytes and
 * `lastChecksum` is the last verified record's checksum. A torn or
 * schema-mismatched ledger is refused with its position and never truncated or
 * rewritten, so a crash before the snapshot rename leaves the ledger untouched.
 */
export const loadVerifiedStateServiceEngine = (input: {
  readonly text: string;
  readonly schemaVersion?: string;
}): StateServiceVerifiedLoad => {
  const schemaVersion = input.schemaVersion ?? STATE_SCHEMA_VERSION;
  const verification = verifyLedger(input.text, schemaVersion);
  if (verification.status === "torn") {
    return {
      ok: false,
      code: "state.store.torn",
      detail: `the ledger is torn (${verification.variant})`,
      position: verification.position,
    };
  }
  if (verification.status === "schema") {
    return {
      ok: false,
      code: "state.schema.mismatch",
      detail: `the ledger schema ${verification.version} is not ${schemaVersion}`,
      position: verification.position,
    };
  }
  const records = verification.status === "verified" ? verification.records : [];
  const byteCount = utf8Length(input.text.slice(0, verifiedPrefixLength(input.text)));
  const last = records[records.length - 1];
  const engine = createStateServiceEngine({
    records,
    byteOffset: byteCount,
    lastChecksum: last?.checksum ?? "",
    schemaVersion,
  });
  return {
    ok: true,
    engine,
    recordCount: records.length,
    byteCount,
    sourceDigest: ledgerTextDigest(input.text),
  };
};

/**
 * Build the in-memory shard over one composed verification (GH-518 API-4,
 * DEC-05): the sealed archive's verified records plus the active ledger's, with
 * the active ledger's verified byte offset as the engine's byte offset. The
 * caller owns the composition — `verifyStoreDirectory` is its one owner — so
 * migrate, ensure and `state verify` cannot drift on what a verified shard
 * means, and a compacted (archived) ledger is never reported as a gap at
 * record 1.
 */
export const loadComposedStateServiceEngine = (input: {
  readonly records: readonly StateRecord[];
  readonly activeText: string;
  readonly activeOffset: number;
  /** The composed source text the migration digest covers (sealed plus active). */
  readonly sourceText?: string;
  readonly schemaVersion?: string;
}): StateServiceVerifiedLoad => {
  const schemaVersion = input.schemaVersion ?? STATE_SCHEMA_VERSION;
  const last = input.records.at(-1);
  const engine = createStateServiceEngine({
    records: input.records,
    byteOffset: input.activeOffset,
    lastChecksum: last?.checksum ?? "",
    schemaVersion,
  });
  return {
    ok: true,
    engine,
    recordCount: input.records.length,
    byteCount: utf8Length(input.sourceText ?? input.activeText),
    sourceDigest: ledgerTextDigest(input.sourceText ?? input.activeText),
  };
};

type ValueEntry = {
  readonly sequence: number;
  readonly payload: StateJsonValue;
};

type AppliedOutcome = {
  readonly sequence: number;
  readonly checksum: string;
};

/** Build options: a verified record list or an empty shard. */
export type StateServiceEngineOptions = {
  /** The records to index, in ascending sequence order (a verified load). */
  readonly records?: readonly StateRecord[];
  /** The ledger byte offset the load reached; serialized lengths when absent. */
  readonly byteOffset?: number;
  /** The last framed checksum the load reached; the last record's when absent. */
  readonly lastChecksum?: string;
  /**
   * The oldest sequence the shard retains. A read below it is refused
   * `at-seq-too-old` rather than answered from a newer
   * snapshot; retention beyond the snapshot base is a later change.
   */
  readonly retainedFromSeq?: number;
  readonly schemaVersion?: string;
};

/**
 * The in-memory shard surface. Every method is pure over the shard state:
 * identical inputs and an identical call order produce identical bytes.
 */
export type StateServiceEngine = {
  readonly schemaVersion: string;
  currentSeq(): number;
  currentByteOffset(): number;
  currentChecksum(): string;
  /** The number of records indexed (seed records included). */
  recordCount(): number;
  retainedFromSeq(): number;
  readAt(atSeq: number, keys: readonly string[]): StateServiceResult<StateServiceReadOutcome>;
  readRecordsAt(
    atSeq: number,
    keyPrefix?: string,
    options?: { readonly cursor?: string; readonly limit?: number },
  ): StateServiceResult<StateServiceRecordsOutcome>;
  applyAppend(request: StateAppendRequest): StateServiceAppendOutcome;
  applyBatch(requests: readonly StateAppendRequest[]): readonly StateServiceAppendOutcome[];
  foldValues(): Readonly<Record<string, StateJsonValue>>;
  indexByPrefix(prefix: string): readonly string[];
  /** Compute one named fold over the records at or before `atSeq` (API-7). */
  foldAt(atSeq: number, fold: StateServiceFoldKind): StateServiceResult<StateServiceFoldOutcome>;
  snapshot(): StateServiceSnapshot;
};

const refusalAtSeqTooOld = (atSeq: number, retainedFromSeq: number): StateServiceRefusal => ({
  reason: "at-seq-too-old",
  detail: `the pinned sequence ${atSeq} is below the retained base ${retainedFromSeq}`,
});

const refusalAtSeqTooNew = (atSeq: number, currentSeq: number): StateServiceRefusal => ({
  reason: "at-seq-too-new",
  detail: `the pinned sequence ${atSeq} is above the last applied sequence ${currentSeq}`,
});

const CANONICAL_CURSOR_PATTERN = /^[1-9][0-9]*$/u;

const readCursorSequence = (cursor: unknown): number | undefined => {
  if (typeof cursor !== "string" || !CANONICAL_CURSOR_PATTERN.test(cursor)) return undefined;
  const parsed = Number(cursor);
  return Number.isSafeInteger(parsed) ? parsed : undefined;
};

const isPositiveReadLimit = (limit: unknown): limit is number =>
  typeof limit === "number" && Number.isSafeInteger(limit) && limit > 0;

const malformedReadRecords = (detail: string): StateServiceResult<never> => ({
  ok: false,
  error: { reason: "frame-malformed", detail },
});

/** The last entry at or before `atSeq`; entries are ascending by sequence. */
const entryAtOrBefore = (entries: readonly ValueEntry[], atSeq: number): ValueEntry | undefined => {
  let low = 0;
  let high = entries.length - 1;
  let found: ValueEntry | undefined;
  while (low <= high) {
    const middle = (low + high) >>> 1;
    const entry = entries[middle];
    if (entry === undefined) break;
    if (entry.sequence <= atSeq) {
      found = entry;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }
  return found;
};

/** The first index whose key is at or after `prefix`. */
const lowerBound = (keys: readonly string[], prefix: string): number => {
  let low = 0;
  let high = keys.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    const key = keys[middle];
    if (key === undefined || key < prefix) low = middle + 1;
    else high = middle;
  }
  return low;
};

/** The records at or before a pinned sequence (records are ascending). */
const recordsUpTo = (records: readonly StateRecord[], atSeq: number): readonly StateRecord[] => {
  const matched: StateRecord[] = [];
  for (const record of records) {
    if (record.sequence > atSeq) break;
    matched.push(record);
  }
  return matched;
};

const payloadObject = (
  payload: StateJsonValue,
): Readonly<Record<string, StateJsonValue>> | undefined =>
  typeof payload === "object" && payload !== null && !Array.isArray(payload)
    ? (payload as Readonly<Record<string, StateJsonValue>>)
    : undefined;

/** The workflow-state fold: `phase.transition` → per-change phase projection. */
const foldWorkflowRecords = (
  records: readonly StateRecord[],
  atSeq: number,
): StateServiceWorkflowFold => {
  const latest = new Map<string, Readonly<Record<string, StateJsonValue>>>();
  for (const record of recordsUpTo(records, atSeq)) {
    if (record.kind !== PHASE_TRANSITION_KIND) continue;
    const payload = payloadObject(record.payload);
    if (payload === undefined) continue;
    const changeRef = payload.changeRef;
    if (typeof changeRef !== "string") continue;
    latest.set(changeRef, payload);
  }
  const changes: PhaseStateProjection[] = [];
  for (const [changeRef, payload] of latest) {
    const transitions = Array.isArray(payload.transitions)
      ? (payload.transitions as unknown as readonly PhaseTransitionRecord[])
      : [];
    changes.push(foldPhaseState(changeRef, transitions));
  }
  return { changes };
};

/** The queue ready set: entry refs still present after their removals. */
const foldQueueRecords = (
  records: readonly StateRecord[],
  atSeq: number,
): StateServiceQueueFold => {
  const entryAt = new Map<string, number>();
  const removalAt = new Map<string, number>();
  for (const record of recordsUpTo(records, atSeq)) {
    const ref = payloadObject(record.payload)?.ref;
    if (typeof ref !== "string") continue;
    if (record.kind === QUEUE_ENTRY_RECORD_KIND) entryAt.set(ref, record.sequence);
    else if (record.kind === QUEUE_REMOVAL_RECORD_KIND) removalAt.set(ref, record.sequence);
  }
  const refs = [...entryAt.entries()]
    .filter(([ref, sequence]) => (removalAt.get(ref) ?? -1) < sequence)
    .map(([ref]) => ref)
    .sort();
  return { refs };
};

/** The lease fold: the latest non-released `queue.lease` per repository/ref. */
const foldLeaseRecords = (
  records: readonly StateRecord[],
  atSeq: number,
): StateServiceLeaseFold => {
  const latest = new Map<string, QueueLeaseRecord>();
  for (const record of recordsUpTo(records, atSeq)) {
    if (record.kind !== QUEUE_LEASE_RECORD_KIND) continue;
    const lease = record.payload as unknown as QueueLeaseRecord;
    if (typeof lease?.repository !== "string" || typeof lease?.ref !== "string") continue;
    latest.set(`${lease.repository}\u0000${lease.ref}`, lease);
  }
  const leases = [...latest.values()]
    .filter((lease) => lease.operation !== "released")
    .sort((left, right) =>
      left.repository === right.repository
        ? left.ref < right.ref
          ? -1
          : left.ref > right.ref
            ? 1
            : 0
        : left.repository < right.repository
          ? -1
          : 1,
    );
  return { leases };
};

/** The park fold: the latest non-withdrawn `queue.park` per ref. */
const foldParkRecords = (records: readonly StateRecord[], atSeq: number): StateServiceParkFold => {
  const latest = new Map<string, QueueParkRecord>();
  for (const record of recordsUpTo(records, atSeq)) {
    if (record.kind !== QUEUE_PARK_RECORD_KIND) continue;
    const park = record.payload as unknown as QueueParkRecord;
    if (typeof park?.ref !== "string") continue;
    latest.set(park.ref, park);
  }
  const parks = [...latest.values()]
    .filter((park) => park.recoveryState !== "released")
    .sort((left, right) => (left.ref < right.ref ? -1 : left.ref > right.ref ? 1 : 0));
  return { parks };
};

/**
 * Build one in-memory shard. The initial records are indexed in order and feed
 * the replay digest index, so an append repeating an already loaded
 * `(kind, key, payload digest)` returns the prior sequence and lands nothing.
 */
export const createStateServiceEngine = (
  options: StateServiceEngineOptions = {},
): StateServiceEngine => {
  const schemaVersion = options.schemaVersion ?? STATE_SCHEMA_VERSION;
  const records: StateRecord[] = [];
  const history = new Map<string, ValueEntry[]>();
  const latest = new Map<string, StateJsonValue>();
  const applied = new Map<string, AppliedOutcome>();
  let sortedKeyCache: string[] | undefined;
  let sequence = 0;
  let byteOffset = 0;
  let lastChecksum = "";

  const enter = (record: StateRecord): void => {
    const isNewKey = !history.has(record.key);
    records.push(record);
    const entries = history.get(record.key);
    if (entries === undefined) {
      history.set(record.key, [{ sequence: record.sequence, payload: record.payload }]);
    } else {
      entries.push({ sequence: record.sequence, payload: record.payload });
    }
    latest.set(record.key, record.payload);
    applied.set(digestKey(record.kind, record.key, record.checksum), {
      sequence: record.sequence,
      checksum: record.checksum,
    });
    if (isNewKey) sortedKeyCache = undefined;
    if (record.sequence > sequence) sequence = record.sequence;
    lastChecksum = record.checksum;
  };

  for (const record of options.records ?? []) enter(record);

  byteOffset =
    options.byteOffset ??
    records.reduce((total, record) => total + utf8Length(serializeRecord(record)), 0);
  if (options.lastChecksum !== undefined) lastChecksum = options.lastChecksum;
  const retainedFromSeq = Math.min(
    Math.max(options.retainedFromSeq ?? 1, 1),
    Math.max(sequence, 1),
  );

  const sortedKeys = (): readonly string[] => {
    if (sortedKeyCache === undefined) sortedKeyCache = [...history.keys()].sort();
    return sortedKeyCache;
  };

  const checkPinnedSeq = (atSeq: number): StateServiceRefusal | undefined => {
    if (!Number.isInteger(atSeq) || atSeq < 0) {
      return refusalAtSeqTooOld(atSeq, retainedFromSeq);
    }
    // An empty shard is read at sequence 0; a non-empty shard retains from its
    // snapshot base, so a read below it is refused rather than answered newer.
    if (sequence > 0 && atSeq < retainedFromSeq) {
      return refusalAtSeqTooOld(atSeq, retainedFromSeq);
    }
    if (atSeq > sequence) return refusalAtSeqTooNew(atSeq, sequence);
    return undefined;
  };

  const valueAt = (key: string, atSeq: number): StateJsonValue | undefined => {
    if (atSeq === sequence) return latest.get(key);
    const entries = history.get(key);
    if (entries === undefined) return undefined;
    return entryAtOrBefore(entries, atSeq)?.payload;
  };

  const readAt = (
    atSeq: number,
    keys: readonly string[],
  ): StateServiceResult<StateServiceReadOutcome> => {
    const denied = checkPinnedSeq(atSeq);
    if (denied !== undefined) return { ok: false, error: denied };
    const values: Record<string, StateJsonValue> = {};
    const missing: string[] = [];
    for (const key of keys) {
      const payload = valueAt(key, atSeq);
      if (payload === undefined) missing.push(key);
      else values[key] = payload;
    }
    return { ok: true, value: { seq: atSeq, values, missing } };
  };

  const readRecordsAt = (
    atSeq: number,
    keyPrefix?: string,
    options?: { readonly cursor?: string; readonly limit?: number },
  ): StateServiceResult<StateServiceRecordsOutcome> => {
    const denied = checkPinnedSeq(atSeq);
    if (denied !== undefined) return { ok: false, error: denied };
    const paginated =
      options !== undefined && (options.cursor !== undefined || options.limit !== undefined);
    if (!paginated) {
      const matched: StateRecord[] = [];
      for (const record of records) {
        if (record.sequence > atSeq) break;
        if (keyPrefix !== undefined && !record.key.startsWith(keyPrefix)) continue;
        matched.push(record);
      }
      return { ok: true, value: { seq: atSeq, records: matched } };
    }
    let cursorSequence = 0;
    if (options.cursor !== undefined) {
      const parsed = readCursorSequence(options.cursor);
      if (parsed === undefined) {
        return malformedReadRecords(
          "the readRecords cursor is not a canonical positive decimal integer string",
        );
      }
      cursorSequence = parsed;
    }
    let effectiveLimit: number = STATE_SERVICE_READ_RECORDS_PAGE_MAX_RECORDS;
    if (options.limit !== undefined) {
      if (!isPositiveReadLimit(options.limit)) {
        return malformedReadRecords("the readRecords limit is not a positive integer");
      }
      effectiveLimit = Math.min(options.limit, STATE_SERVICE_READ_RECORDS_PAGE_MAX_RECORDS);
    }
    const matched: StateRecord[] = [];
    for (const record of records) {
      if (record.sequence > atSeq) break;
      if (record.sequence <= cursorSequence) continue;
      if (keyPrefix !== undefined && !record.key.startsWith(keyPrefix)) continue;
      matched.push(record);
    }
    if (matched.length === 0) {
      return { ok: true, value: { seq: atSeq, records: [] } };
    }
    const page: StateRecord[] = [];
    let pageBytes = 2;
    for (const record of matched) {
      if (page.length >= effectiveLimit) break;
      const recordBytes = utf8Length(JSON.stringify(record));
      const nextBytes = pageBytes + (page.length === 0 ? 0 : 1) + recordBytes;
      if (nextBytes > STATE_SERVICE_READ_RECORDS_PAGE_MAX_BYTES) {
        if (page.length === 0) {
          return {
            ok: false,
            error: {
              reason: "frame-oversize",
              detail: `the readRecords record payload exceeds the ${STATE_SERVICE_READ_RECORDS_PAGE_MAX_BYTES}-byte page bound`,
            },
          };
        }
        break;
      }
      page.push(record);
      pageBytes = nextBytes;
    }
    const last = page[page.length - 1];
    const more = matched.length > page.length;
    return {
      ok: true,
      value: {
        seq: atSeq,
        records: page,
        ...(more && last !== undefined ? { nextCursor: String(last.sequence) } : {}),
      },
    };
  };

  const applyAppend = (request: StateAppendRequest): StateServiceAppendOutcome => {
    const checksum = checksumOfPayload(request.payload);
    const prior = applied.get(digestKey(request.kind, request.recordKey, checksum));
    if (prior !== undefined) {
      return { sequence: prior.sequence, checksum: prior.checksum, replayed: true };
    }
    const next = sequence + 1;
    const record = buildRecord(
      request.kind,
      request.recordKey,
      next,
      request.payload,
      schemaVersion,
    );
    enter(record);
    byteOffset += utf8Length(serializeRecord(record));
    return { sequence: next, checksum, replayed: false };
  };

  const applyBatch = (
    requests: readonly StateAppendRequest[],
  ): readonly StateServiceAppendOutcome[] => requests.map(applyAppend);

  const foldValues = (): Readonly<Record<string, StateJsonValue>> => {
    const values: Record<string, StateJsonValue> = {};
    for (const key of sortedKeys()) {
      const payload = latest.get(key);
      if (payload !== undefined) values[key] = payload;
    }
    return values;
  };

  const indexByPrefix = (prefix: string): readonly string[] => {
    const keys = sortedKeys();
    if (prefix.length === 0) return [...keys];
    const matched: string[] = [];
    for (let index = lowerBound(keys, prefix); index < keys.length; index += 1) {
      const key = keys[index];
      if (key === undefined || !key.startsWith(prefix)) break;
      matched.push(key);
    }
    return matched;
  };

  const foldAt = (
    atSeq: number,
    fold: StateServiceFoldKind,
  ): StateServiceResult<StateServiceFoldOutcome> => {
    const denied = checkPinnedSeq(atSeq);
    if (denied !== undefined) return { ok: false, error: denied };
    switch (fold) {
      case "workflow":
        return {
          ok: true,
          value: { seq: atSeq, fold, value: foldWorkflowRecords(records, atSeq) },
        };
      case "queue":
        return { ok: true, value: { seq: atSeq, fold, value: foldQueueRecords(records, atSeq) } };
      case "leases":
        return { ok: true, value: { seq: atSeq, fold, value: foldLeaseRecords(records, atSeq) } };
      case "parks":
        return { ok: true, value: { seq: atSeq, fold, value: foldParkRecords(records, atSeq) } };
    }
  };

  const snapshot = (): StateServiceSnapshot => {
    const indexByPrefixProjection: Record<string, string[]> = {};
    for (const key of sortedKeys()) {
      const family = stateServiceKeyFamily(key);
      const bucket = indexByPrefixProjection[family];
      if (bucket === undefined) indexByPrefixProjection[family] = [key];
      else bucket.push(key);
    }
    return {
      schemaVersion,
      seq: sequence,
      byteLength: byteOffset,
      lastChecksum,
      records: [...records],
      values: foldValues(),
      indexByPrefix: indexByPrefixProjection,
    };
  };

  return {
    schemaVersion,
    currentSeq: () => sequence,
    currentByteOffset: () => byteOffset,
    currentChecksum: () => lastChecksum,
    recordCount: () => records.length,
    retainedFromSeq: () => retainedFromSeq,
    readAt,
    readRecordsAt,
    applyAppend,
    applyBatch,
    foldValues,
    indexByPrefix,
    foldAt,
    snapshot,
  };
};
