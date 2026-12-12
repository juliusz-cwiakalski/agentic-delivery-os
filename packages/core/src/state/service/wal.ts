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
  verifiedPrefixLength,
  verifyLedger,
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
  | "state.schema.mismatch"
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
        buildRecord(
          request.kind,
          request.recordKey,
          outcome.sequence,
          request.payload,
          schemaVersion,
        ),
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

const parseSnapshotRecords = (value: unknown, schemaVersion: string): StateRecord[] | undefined => {
  if (!Array.isArray(value)) return undefined;
  const records: StateRecord[] = [];
  for (const [index, entry] of value.entries()) {
    if (!isRecord(entry)) return undefined;
    const { schemaVersion: entrySchema, kind, key, sequence, checksum, payload } = entry;
    if (
      typeof entrySchema !== "string" ||
      entrySchema !== schemaVersion ||
      typeof kind !== "string" ||
      kind.length === 0 ||
      typeof key !== "string" ||
      typeof sequence !== "number" ||
      !Number.isInteger(sequence) ||
      sequence !== index + 1 ||
      typeof checksum !== "string" ||
      !isJsonValue(payload)
    ) {
      return undefined;
    }
    records.push({ schemaVersion: entrySchema, kind, key, sequence, checksum, payload });
  }
  return records;
};

/**
 * Parse and validate one snapshot document. An unparseable or malformed
 * snapshot returns `undefined`, so the loader rebuilds from the whole ledger
 * (DEC-03: the snapshot is never a second truth). The record projection must be
 * contiguous from sequence one through `seq`, so a partial projection is
 * rejected rather than loaded as a shorter history.
 */
export const parseStateServiceSnapshot = (text: string): StateServiceSnapshot | undefined => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (!isRecord(parsed)) return undefined;
  const { schemaVersion, seq, byteLength, lastChecksum, records, values, indexByPrefix } = parsed;
  if (
    typeof schemaVersion !== "string" ||
    typeof seq !== "number" ||
    !Number.isInteger(seq) ||
    seq < 0 ||
    typeof byteLength !== "number" ||
    !Number.isInteger(byteLength) ||
    byteLength < 0 ||
    typeof lastChecksum !== "string"
  ) {
    return undefined;
  }
  const projected = parseSnapshotRecords(records, schemaVersion);
  if (projected === undefined || projected.length !== seq) return undefined;
  if (!isRecord(values) || !Object.values(values).every(isJsonValue)) return undefined;
  const index = parseIndexByPrefix(indexByPrefix);
  if (index === undefined) return undefined;
  return {
    schemaVersion,
    seq,
    byteLength,
    lastChecksum,
    records: projected,
    values: values as Record<string, StateJsonValue>,
    indexByPrefix: index,
  };
};

/**
 * The bounded tail window the freshness check reads. A frame larger than this
 * window cannot be validated cheaply; the loader then falls back to one full
 * verified load rather than reading the whole ledger optimistically.
 */
const SNAPSHOT_FRESHNESS_WINDOW_BYTES = 64 * 1024;

/**
 * Whether the snapshot's recorded prefix is still the ledger's prefix (DEC-03).
 * Reads the ledger's byte size and a bounded window ending at the snapshot's
 * byte length, then checks the frame that ends there against the recorded
 * sequence and checksum. It never reads or verifies the whole ledger.
 */
const snapshotPrefixIsFresh = (
  port: StateServiceEdgePort,
  ledgerPath: string,
  snapshot: StateServiceSnapshot,
  ledgerSize: number,
): boolean => {
  const boundary = snapshot.byteLength;
  if (boundary > ledgerSize) return false;
  if (boundary === 0) {
    return ledgerSize === 0 && snapshot.seq === 0 && snapshot.lastChecksum === "";
  }
  const from = Math.max(0, boundary - SNAPSHOT_FRESHNESS_WINDOW_BYTES);
  const span = boundary - from;
  const windowBytes = port.readFrom(ledgerPath, from);
  if (windowBytes.length < span) return false;
  const text = textDecoder.decode(windowBytes.subarray(0, span));
  if (!text.endsWith("\n")) return false;
  const previousNewline = text.lastIndexOf("\n", text.length - 2);
  if (previousNewline < 0 && from > 0) return false;
  const frame = parseRecordLine(text.slice(previousNewline + 1, -1));
  if (frame === undefined) return false;
  return (
    frame.schemaVersion === snapshot.schemaVersion &&
    frame.sequence === snapshot.seq &&
    frame.checksum === snapshot.lastChecksum
  );
};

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
 * One full verified load of the ledger, plus the atomic snapshot rewrite that
 * turns it into the next fresh base (DEC-03, DEC-07). Used only when the
 * snapshot is absent, stale or unreadable; it never runs on a fresh start.
 */
const fullVerifiedLoad = (
  input: StateServiceLoadInput,
  schemaVersion: string,
): StateServiceWriteResult<StateServiceEngine> => {
  const text = input.port.readText(input.ledgerPath) ?? "";
  const verification = verifyLedger(text, schemaVersion);
  if (verification.status === "torn") {
    return failure(
      "state.store.torn",
      `the ledger is torn (${verification.variant})`,
      verification.position,
    );
  }
  if (verification.status === "schema") {
    return failure(
      "state.schema.mismatch",
      `the ledger schema ${verification.version} is not ${schemaVersion}`,
      verification.position,
    );
  }
  const records = verification.status === "verified" ? verification.records : [];
  const byteOffset = utf8Length(text.slice(0, verifiedPrefixLength(text)));
  const last = records[records.length - 1];
  const engine = input.createEngine({
    records,
    byteOffset,
    lastChecksum: last?.checksum ?? "",
    retainedFromSeq: 1,
    ...(input.schemaVersion === undefined ? {} : { schemaVersion: input.schemaVersion }),
  });
  input.port.writeSnapshotAtomically(
    input.snapshotPath,
    encodeStateServiceSnapshot(engine.snapshot()),
  );
  return { ok: true, value: engine };
};

/**
 * Load a shard from its snapshot then only the ledger suffix after the recorded
 * byte length (DEC-03). A fresh snapshot (its recorded length and last-frame
 * checksum still anchor the ledger) loads the full record projection and reads
 * only the suffix; an absent, stale or unreadable snapshot does one full
 * verified load and atomically rewrites the snapshot. A mid-record tear in the
 * suffix refuses `state.store.torn`, while a terminal partial frame beyond the
 * last complete record is ignored (it was never acked).
 */
export const loadStateServiceShard = (
  input: StateServiceLoadInput,
): StateServiceWriteResult<StateServiceLoadOutcome> => {
  const started = input.port.now();
  const schemaVersion = input.schemaVersion ?? STATE_SCHEMA_VERSION;
  const size = input.port.byteSize(input.ledgerPath);

  const snapshotText = input.port.exists(input.snapshotPath)
    ? input.port.readText(input.snapshotPath)
    : undefined;
  const snapshot = snapshotText === undefined ? undefined : parseStateServiceSnapshot(snapshotText);
  const fresh =
    snapshot !== undefined &&
    snapshot.schemaVersion === schemaVersion &&
    snapshotPrefixIsFresh(input.port, input.ledgerPath, snapshot, size);

  if (!fresh || snapshot === undefined) {
    const loaded = fullVerifiedLoad(input, schemaVersion);
    if (!loaded.ok) return loaded;
    const replayMs = Math.max(0, input.port.now() - started);
    return {
      ok: true,
      value: {
        engine: loaded.value,
        replayedRecords: loaded.value.recordCount(),
        usedSnapshot: false,
        replayMs,
      },
    };
  }

  const baseSeq = snapshot.seq;
  const baseOffset = snapshot.byteLength;
  const baseChecksum = snapshot.lastChecksum;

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
  const suffixLines = validSuffixText.length === 0 ? [] : validSuffixText.slice(0, -1).split("\n");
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
    records: [...snapshot.records, ...suffixRecords],
    byteOffset: from + utf8Length(validSuffixText),
    lastChecksum,
    retainedFromSeq,
    ...(input.schemaVersion === undefined ? {} : { schemaVersion: input.schemaVersion }),
  });
  const replayMs = Math.max(0, input.port.now() - started);
  return {
    ok: true,
    value: { engine, replayedRecords: suffixRecords.length, usedSnapshot: true, replayMs },
  };
};
