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
  STATE_SCHEMA_VERSION,
  type StateAppendRequest,
  type StateJsonValue,
  type StateRecord,
  type StateServiceAppendOutcome,
  type StateServiceReadOutcome,
  type StateServiceRecordsOutcome,
  type StateServiceRefusal,
  type StateServiceResult,
  type StateServiceSnapshot,
} from "#contracts";
import { buildRecord, checksumOfPayload, serializeRecord } from "../ledger.js";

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
  readRecordsAt(atSeq: number, keyPrefix?: string): StateServiceResult<StateServiceRecordsOutcome>;
  applyAppend(request: StateAppendRequest): StateServiceAppendOutcome;
  applyBatch(requests: readonly StateAppendRequest[]): readonly StateServiceAppendOutcome[];
  foldValues(): Readonly<Record<string, StateJsonValue>>;
  indexByPrefix(prefix: string): readonly string[];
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
  ): StateServiceResult<StateServiceRecordsOutcome> => {
    const denied = checkPinnedSeq(atSeq);
    if (denied !== undefined) return { ok: false, error: denied };
    const matched: StateRecord[] = [];
    for (const record of records) {
      if (record.sequence > atSeq) break;
      if (keyPrefix !== undefined && !record.key.startsWith(keyPrefix)) continue;
      matched.push(record);
    }
    return { ok: true, value: { seq: atSeq, records: matched } };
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
      byteOffset,
      lastChecksum,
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
    snapshot,
  };
};
