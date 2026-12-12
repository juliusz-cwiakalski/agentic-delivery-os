/**
 * The group-committed write-ahead ledger over the delivered six-field frame
 * (GH-489 API-1, API-3; DEC-01, DEC-03, DEC-05; AC-01, AC-03, AC-04, AC-05).
 *
 * Runtime-neutral: the injected `StateServiceEdgePort` performs the one
 * positioned write of the whole batch, the one flush, the tail read, the
 * truncate and the atomic snapshot temp+rename. The engine assigns the sequence
 * and the delivered FNV-1a checksum in memory; this module serializes the
 * assigned records into one write so a batch acknowledges after one flush.
 *
 * The ledger is the WAL (DEC-01): the same bytes the offline path reads. A
 * mid-record tear found in the tail is refused `state.store.torn`; a terminal
 * partial frame (a crash before the flush) is truncated to the last applied
 * byte offset before the batch is written.
 */
import {
  STATE_SCHEMA_VERSION,
  type StateAppendRequest,
  type StateJsonValue,
  type StateRecord,
  type StateServiceAppendOutcome,
  type StateServiceEdgePort,
  type StateServiceSnapshot,
} from "#contracts";
import {
  buildRecord,
  checksumOfPayload,
  parseRecordLine,
  serializeRecord,
} from "../ledger.js";
import type { StateServiceEngine } from "./engine.js";

const textDecoder = new TextDecoder();
const textEncoder = new TextEncoder();

const utf8Length = (text: string): number => textEncoder.encode(text).length;

/** One append target: the ledger path and its declared schema version. */
export type StateServiceWriteTarget = {
  readonly path: string;
  readonly schemaVersion?: string;
};

/** The internal write-path failure class (never a wire refusal reason). */
export type StateServiceWriteFailureCode =
  | "state.store.torn"
  | "state.write.failed"
  | "state.permission.denied";

/** The write path's result envelope over the existing state failure classes. */
export type StateServiceWriteResult<T> =
  | { readonly ok: true; readonly value: T }
  | {
      readonly ok: false;
      readonly code: StateServiceWriteFailureCode;
      readonly detail: string;
      readonly position?: number;
    };

/** One committed batch: the per-record outcomes and the advanced position. */
export type StateServiceGroupCommit = {
  readonly outcomes: readonly StateServiceAppendOutcome[];
  readonly records: readonly StateRecord[];
  readonly byteOffset: number;
  readonly fsyncLatencyMs: number;
};

/** The group-commit writer surface the server drives. */
export type StateServiceGroupCommitWriter = {
  appendBatch: (
    target: StateServiceWriteTarget,
    requests: readonly StateAppendRequest[],
  ) => StateServiceWriteResult<StateServiceGroupCommit>;
};

const failure = (
  code: StateServiceWriteFailureCode,
  detail: string,
  position?: number,
): StateServiceWriteResult<never> => ({
  ok: false,
  code,
  detail,
  ...(position === undefined ? {} : { position }),
});

/**
 * Check the durable tail from the engine's last applied byte offset. Empty is
 * clean; a terminal partial frame is truncated away (it was never acknowledged);
 * a mid-record tear or a tail that runs ahead of the in-memory offset is
 * refused `state.store.torn` with the 1-based tear position.
 */
const settleTail = (
  port: StateServiceEdgePort,
  path: string,
  offset: number,
  expectedSequence: number,
): StateServiceWriteResult<void> => {
  const tailBytes = port.readFrom(path, offset);
  if (tailBytes.length === 0) return { ok: true, value: undefined };
  const tailText = textDecoder.decode(tailBytes);

  if (!tailText.endsWith("\n")) {
    const cut = tailText.lastIndexOf("\n") + 1;
    if (cut > 0) {
      // Complete frames followed by a partial one: the tail is genuinely torn.
      return failure(
        "state.store.torn",
        "a mid-record tear was found in the ledger tail",
        expectedSequence,
      );
    }
    // The only tail is one partial frame written by a crash before the flush; it
    // was never acknowledged, so it is discarded before the batch lands.
    port.truncateTo(path, offset);
    return { ok: true, value: undefined };
  }

  // Complete frames after the in-memory offset: verify the chain. A break is a
  // mid-record tear at its position; a clean chain means this shard is behind its
  // durable ledger, which a second writer must not have produced.
  const lines = tailText.slice(0, -1).split("\n");
  for (const [index, line] of lines.entries()) {
    const position = expectedSequence + index;
    const record = parseRecordLine(line);
    if (record === undefined) {
      return failure("state.store.torn", "the ledger tail does not frame", position);
    }
    if (record.sequence !== position) {
      return failure("state.store.torn", "the ledger tail sequence is not contiguous", position);
    }
    if (record.checksum !== checksumOfPayload(record.payload)) {
      return failure("state.store.torn", "the ledger tail checksum mismatches", position);
    }
  }
  return failure("state.store.torn", "the ledger tail runs ahead of the in-memory applied offset");
};

/**
 * Build the group-commit writer over one engine and the injected edge. The
 * writer owns no state: the engine is the single in-memory source and the
 * ledger is the single durable source.
 */
export const createStateServiceGroupCommitWriter = (
  port: StateServiceEdgePort,
  engine: StateServiceEngine,
): StateServiceGroupCommitWriter => ({
  appendBatch: (target, requests) => {
    const startOffset = engine.currentByteOffset();
    const settled = settleTail(port, target.path, startOffset, engine.currentSeq() + 1);
    if (!settled.ok) return settled;
    if (requests.length === 0) {
      return {
        ok: true,
        value: { outcomes: [], records: [], byteOffset: startOffset, fsyncLatencyMs: 0 },
      };
    }

    const outcomes = engine.applyBatch(requests);
    const schemaVersion = target.schemaVersion ?? engine.schemaVersion;
    const records: StateRecord[] = [];
    for (const [index, request] of requests.entries()) {
      const outcome = outcomes[index];
      if (outcome === undefined || outcome.replayed) continue;
      records.push(
        buildRecord(request.kind, request.recordKey, outcome.sequence, request.payload, schemaVersion),
      );
    }

    let fsyncLatencyMs = 0;
    if (records.length > 0) {
      const bytes = textEncoder.encode(records.map(serializeRecord).join(""));
      const flushStarted = port.now();
      try {
        port.writeAt(target.path, startOffset, bytes);
        port.sync(target.path);
        fsyncLatencyMs = Math.max(0, port.now() - flushStarted);
      } catch (error) {
        return failure(
          "state.write.failed",
          error instanceof Error ? error.message : "the positioned write or flush failed",
        );
      }
    }

    return {
      ok: true,
      value: {
        outcomes,
        records,
        byteOffset: engine.currentByteOffset(),
        fsyncLatencyMs,
      },
    };
  },
});

/* ------------------------------- snapshots ------------------------------- */

/** Encode one rebuildable snapshot as one LF-terminated JSON document. */
export const encodeStateServiceSnapshot = (snapshot: StateServiceSnapshot): string =>
  `${JSON.stringify(snapshot)}\n`;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isJsonValue = (value: unknown): value is StateJsonValue => {
  if (value === null) return true;
  const type = typeof value;
  if (type === "string" || type === "boolean") return true;
  if (type === "number") return Number.isFinite(value);
  if (Array.isArray(value)) return value.every(isJsonValue);
  if (type === "object") return Object.values(value as Record<string, unknown>).every(isJsonValue);
  return false;
};

const parseIndexByPrefix = (value: unknown): Record<string, string[]> | undefined => {
  if (!isRecord(value)) return undefined;
  const parsed: Record<string, string[]> = {};
  for (const [key, bucket] of Object.entries(value)) {
    if (!Array.isArray(bucket) || !bucket.every((entry) => typeof entry === "string")) {
      return undefined;
    }
    parsed[key] = [...bucket];
  }
  return parsed;
};

/**
 * Parse and validate one snapshot document. An unparseable or malformed
 * snapshot returns `undefined`, so the loader rebuilds from the whole ledger
 * (DEC-03: the snapshot is never a second truth).
 */
export const parseStateServiceSnapshot = (text: string): StateServiceSnapshot | undefined => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (!isRecord(parsed)) return undefined;
  const { schemaVersion, seq, byteOffset, lastChecksum, values, indexByPrefix } = parsed;
  if (
    typeof schemaVersion !== "string" ||
    typeof seq !== "number" ||
    !Number.isInteger(seq) ||
    seq < 0 ||
    typeof byteOffset !== "number" ||
    !Number.isInteger(byteOffset) ||
    byteOffset < 0 ||
    typeof lastChecksum !== "string"
  ) {
    return undefined;
  }
  if (!isRecord(values) || !Object.values(values).every(isJsonValue)) return undefined;
  const index = parseIndexByPrefix(indexByPrefix);
  if (index === undefined) return undefined;
  return {
    schemaVersion,
    seq,
    byteOffset,
    lastChecksum,
    values: values as Record<string, StateJsonValue>,
    indexByPrefix: index,
  };
};

/** The synthetic kind the snapshot seed records carry; it never lands. */
const SNAPSHOT_SEED_KIND = "__snapshot";

/** The result of a bounded restart load (AC-04). */
export type StateServiceLoadOutcome = {
  readonly engine: StateServiceEngine;
  /** Records applied from the ledger suffix after the snapshot. */
  readonly replayedRecords: number;
  /** Whether a valid snapshot bounded the load. */
  readonly usedSnapshot: boolean;
  /** The wall-clock replay duration in milliseconds. */
  readonly replayMs: number;
};

/** The inputs a restart load reads through the injected edge. */
export type StateServiceLoadInput = {
  readonly port: StateServiceEdgePort;
  readonly snapshotPath: string;
  readonly ledgerPath: string;
  readonly schemaVersion?: string;
  /** The engine factory, injected so the loader stays free of a hidden import. */
  readonly createEngine: (options: {
    readonly records: readonly StateRecord[];
    readonly byteOffset: number;
    readonly lastChecksum: string;
    readonly retainedFromSeq: number;
    readonly schemaVersion?: string;
  }) => StateServiceEngine;
};

/**
 * Load a shard from its snapshot then only the ledger suffix after the recorded
 * byte offset (DEC-03). A malformed snapshot rebuilds from the whole ledger; a
 * mid-record tear in the suffix refuses `state.store.torn`, while a terminal
 * partial frame beyond the last complete record is ignored (it was never acked).
 */
export const loadStateServiceShard = (
  input: StateServiceLoadInput,
): StateServiceWriteResult<StateServiceLoadOutcome> => {
  const started = input.port.now();
  let baseSeq = 0;
  let baseOffset = 0;
  let baseChecksum = "";
  let seedRecords: StateRecord[] = [];
  let usedSnapshot = false;

  const snapshotText = input.port.exists(input.snapshotPath)
    ? input.port.readText(input.snapshotPath)
    : undefined;
  if (snapshotText !== undefined) {
    const snapshot = parseStateServiceSnapshot(snapshotText);
    if (snapshot !== undefined) {
      usedSnapshot = true;
      baseSeq = snapshot.seq;
      baseOffset = snapshot.byteOffset;
      baseChecksum = snapshot.lastChecksum;
      const schemaVersion = input.schemaVersion ?? STATE_SCHEMA_VERSION;
      seedRecords = Object.entries(snapshot.values).map(([key, payload]) =>
        buildRecord(SNAPSHOT_SEED_KIND, key, snapshot.seq, payload, schemaVersion),
      );
    }
  }

  const size = input.port.byteSize(input.ledgerPath);
  const from = Math.min(baseOffset, size);
  const suffixBytes = input.port.readFrom(input.ledgerPath, from);
  let validSuffixText = textDecoder.decode(suffixBytes);
  // The sequence is absolute per store, so the suffix is verified against the
  // snapshot base rather than `verifyLedger`'s from-one continuity rule. A
  // terminal partial frame (a crash before the flush) is cut; any other break is
  // a mid-record tear and refuses `state.store.torn`.
  if (validSuffixText.length > 0 && !validSuffixText.endsWith("\n")) {
    const cut = validSuffixText.lastIndexOf("\n") + 1;
    const afterLastNewline = validSuffixText.slice(cut);
    if (cut > 0 && parseRecordLine(afterLastNewline) !== undefined) {
      return failure(
        "state.store.torn",
        "a complete frame follows the torn suffix without a terminal newline",
        baseSeq + 1,
      );
    }
    validSuffixText = validSuffixText.slice(0, cut);
  }
  const schemaVersion = input.schemaVersion ?? STATE_SCHEMA_VERSION;
  const suffixLines =
    validSuffixText.length === 0 ? [] : validSuffixText.slice(0, -1).split("\n");
  const suffixRecords: StateRecord[] = [];
  for (const [index, line] of suffixLines.entries()) {
    const position = baseSeq + index + 1;
    const record = parseRecordLine(line);
    if (record === undefined) {
      return failure("state.store.torn", "the ledger suffix does not frame", position);
    }
    if (record.schemaVersion !== schemaVersion) {
      return failure("state.store.torn", "the ledger suffix schema mismatches", position);
    }
    if (record.sequence !== position) {
      return failure("state.store.torn", "the ledger suffix sequence is not contiguous", position);
    }
    if (record.checksum !== checksumOfPayload(record.payload)) {
      return failure("state.store.torn", "the ledger suffix checksum mismatches", position);
    }
    suffixRecords.push(record);
  }
  const lastSuffix = suffixRecords[suffixRecords.length - 1];
  const lastChecksum = lastSuffix?.checksum ?? baseChecksum;
  const retainedFromSeq = baseSeq >= 1 ? baseSeq : 1;
  const engine = input.createEngine({
    records: [...seedRecords, ...suffixRecords],
    byteOffset: from + utf8Length(validSuffixText),
    lastChecksum,
    retainedFromSeq,
    ...(input.schemaVersion === undefined ? {} : { schemaVersion: input.schemaVersion }),
  });
  const replayMs = Math.max(0, input.port.now() - started);
  return {
    ok: true,
    value: { engine, replayedRecords: suffixRecords.length, usedSnapshot, replayMs },
  };
};
