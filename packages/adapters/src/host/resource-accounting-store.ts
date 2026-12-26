/**
 * The host-local resource accounting sink (GH-593 API-04, DEC-02, DEC-06).
 *
 * One bounded JSONL file under the project state root, outside the state
 * ledger and the change capsule:
 * `<projectStateRoot>/resource-accounting/<changeRef>/resource-accounting.jsonl`.
 * The directory is 0700 and the file 0600; every record is capped at
 * `RESOURCE_RECORD_MAX_BYTES` (4096), retention removes records older than
 * `retentionDays`, `maxBytes` retires the oldest records with a counted
 * truncation, malformed lines are skipped on read, and a missing or wholly
 * damaged sink is classified as absence rather than zero.
 */
import {
  appendFileSync,
  chmodSync,
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  renameSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import {
  RESOURCE_DEFAULTS,
  RESOURCE_DIRECTORY_NAME,
  RESOURCE_FILE_NAME,
  RESOURCE_RECORD_MAX_BYTES,
  RESOURCE_SAMPLE_SCHEMA_ID,
  RESOURCE_SPAN_KINDS,
  RESOURCE_SPAN_SCHEMA_ID,
  RESOURCE_SPAN_STATUSES,
  type ResourceAbsenceReason,
  type ResourceSampleRecord,
  type ResourceSinkAccounting,
  type ResourceSpanKind,
  type ResourceSpanRecord,
  type ResourceSpanStatus,
} from "@delivery-os/core/contracts";

/** The shipped store bounds (DEC-01): retention in days and the sink byte cap. */
export const RESOURCE_STORE_DEFAULTS = {
  retentionDays: RESOURCE_DEFAULTS.retentionDays,
  maxBytes: RESOURCE_DEFAULTS.maxBytes,
} as const;

/** One persisted resource record: a bounded span or a bounded host sample. */
export type ResourceAccountingRecord = ResourceSpanRecord | ResourceSampleRecord;

/** The non-gating append refusal classes. */
export type ResourceAccountingStoreFailureCode =
  | "state.root.missing"
  | "state.write.failed"
  | "resource.record.invalid";

/** One append outcome: written and counted, or a non-gating refusal. */
export type ResourceAccountingStoreAppend =
  | {
      readonly ok: true;
      readonly path: string;
      readonly record: ResourceAccountingRecord;
      /** The count of old records retired by retention or the byte budget. */
      readonly retired: number;
      readonly truncated: boolean;
    }
  | {
      readonly ok: false;
      readonly code: ResourceAccountingStoreFailureCode;
      readonly path: string;
      readonly detail: string;
    };

/** One read outcome: present with counted damaged lines, or classified absence. */
export type ResourceAccountingStoreRead =
  | {
      readonly ok: true;
      readonly path: string;
      readonly records: readonly ResourceAccountingRecord[];
      /** Counted malformed lines skipped beside valid records. */
      readonly damagedLines: number;
      /** Sink-persisted refusal, loss and retirement counters. */
      readonly accounting: ResourceSinkAccounting;
    }
  | {
      readonly ok: false;
      readonly path: string;
      readonly reason: ResourceAbsenceReason;
      readonly damagedLines: number;
      readonly detail: string;
      /** Sink-persisted refusal, loss and retirement counters. */
      readonly accounting: ResourceSinkAccounting;
    };

/** The host-local resource sink seam. */
export type ResourceAccountingStoreStats = ResourceSinkAccounting;

export type ResourceAccountingStore = {
  readonly path: string;
  readonly append: (record: unknown) => ResourceAccountingStoreAppend;
  readonly read: () => ResourceAccountingStoreRead;
  readonly stats: () => ResourceAccountingStoreStats;
};

/** The optional store wiring: injected clock and configured bounds. */
export type NodeResourceAccountingStoreOptions = {
  readonly retentionDays?: number;
  readonly maxBytes?: number;
  readonly nowMs?: () => number;
};

const trimTrailingSeparators = (path: string): string => path.replace(/[\\/]+$/u, "");

const CHANGE_REF_SEGMENT = /^[A-Z][A-Z0-9]*-[0-9]+$/u;

const scopeSegment = (changeRef: string | undefined): string | undefined =>
  changeRef !== undefined && CHANGE_REF_SEGMENT.test(changeRef) ? changeRef : undefined;

/** The sink directory under one project state root, scoped to one change. */
export const resourceAccountingDirectory = (stateRoot: string, changeRef?: string): string => {
  const base = join(trimTrailingSeparators(stateRoot), RESOURCE_DIRECTORY_NAME);
  const scope = scopeSegment(changeRef);
  return scope === undefined ? base : join(base, scope);
};

/** The one JSONL file the sink owns under one project state root. */
export const resourceAccountingFilePath = (stateRoot: string, changeRef?: string): string =>
  join(resourceAccountingDirectory(stateRoot, changeRef), RESOURCE_FILE_NAME);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isBoundedString = (value: unknown, maxLength = 256): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= maxLength;

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

const SPAN_OPTIONAL_STRING_KEYS = [
  "attemptId",
  "runId",
  "sessionId",
  "role",
  "seat",
  "harnessKind",
  "gateId",
  "headSha",
  "tier",
  "parentSpanId",
  "stepId",
] as const;

const SPAN_ALLOWED_KEYS = new Set([
  "schemaVersion",
  "spanId",
  "kind",
  "changeRef",
  ...SPAN_OPTIONAL_STRING_KEYS,
  "startedAtMs",
  "endedAtMs",
  "status",
]);

const SAMPLE_ALLOWED_KEYS = new Set([
  "schemaVersion",
  "intervalStartMs",
  "intervalEndMs",
  "cpuTimeDeltaMs",
  "memoryUsedBytes",
]);

const isSpanKind = (value: unknown): value is ResourceSpanKind =>
  RESOURCE_SPAN_KINDS.some((kind) => kind === value);

const isSpanStatus = (value: unknown): value is ResourceSpanStatus =>
  RESOURCE_SPAN_STATUSES.some((status) => status === value);

const readBoundedString = (
  record: Readonly<Record<string, unknown>>,
  key: string,
  maxLength = 256,
): string | undefined => {
  const value = record[key];
  return isBoundedString(value, maxLength) ? value : undefined;
};

const optionalBoundedStrings = (
  record: Readonly<Record<string, unknown>>,
): Readonly<Record<string, string>> | undefined => {
  const present: Record<string, string> = {};
  for (const key of SPAN_OPTIONAL_STRING_KEYS) {
    const value = record[key];
    if (value === undefined) continue;
    if (!isBoundedString(value)) return undefined;
    present[key] = value;
  }
  return present;
};

const parseSpanRecord = (
  value: Readonly<Record<string, unknown>>,
): ResourceSpanRecord | undefined => {
  for (const key of Object.keys(value)) {
    if (!SPAN_ALLOWED_KEYS.has(key)) return undefined;
  }
  if (value.schemaVersion !== RESOURCE_SPAN_SCHEMA_ID) return undefined;
  const spanId = readBoundedString(value, "spanId");
  if (spanId === undefined) return undefined;
  const kind = isSpanKind(value.kind) ? value.kind : undefined;
  if (kind === undefined) return undefined;
  const changeRef = readBoundedString(value, "changeRef", 128);
  if (changeRef === undefined) return undefined;
  const optional = optionalBoundedStrings(value);
  if (optional === undefined) return undefined;
  const startedAtMs = isFiniteNumber(value.startedAtMs) ? value.startedAtMs : undefined;
  if (startedAtMs === undefined) return undefined;
  const rawEndedAtMs = value.endedAtMs;
  const endedAtMs =
    rawEndedAtMs === undefined
      ? undefined
      : isFiniteNumber(rawEndedAtMs)
        ? rawEndedAtMs
        : undefined;
  if (rawEndedAtMs !== undefined && endedAtMs === undefined) return undefined;
  const status = isSpanStatus(value.status) ? value.status : undefined;
  if (status === undefined) return undefined;
  if (status === "closed" && endedAtMs === undefined) return undefined;
  if (status === "unclosed" && endedAtMs !== undefined) return undefined;
  const attemptId = optional.attemptId;
  const runId = optional.runId;
  const sessionId = optional.sessionId;
  const role = optional.role;
  const seat = optional.seat;
  const harnessKind = optional.harnessKind;
  const gateId = optional.gateId;
  const headSha = optional.headSha;
  const tier = optional.tier;
  const parentSpanId = optional.parentSpanId;
  const stepId = optional.stepId;
  return {
    schemaVersion: RESOURCE_SPAN_SCHEMA_ID,
    spanId,
    kind,
    changeRef,
    ...(attemptId === undefined ? {} : { attemptId }),
    ...(runId === undefined ? {} : { runId }),
    ...(sessionId === undefined ? {} : { sessionId }),
    ...(role === undefined ? {} : { role }),
    ...(seat === undefined ? {} : { seat }),
    ...(harnessKind === undefined ? {} : { harnessKind }),
    ...(gateId === undefined ? {} : { gateId }),
    ...(headSha === undefined ? {} : { headSha }),
    ...(tier === undefined ? {} : { tier }),
    ...(parentSpanId === undefined ? {} : { parentSpanId }),
    ...(stepId === undefined ? {} : { stepId }),
    startedAtMs,
    ...(endedAtMs === undefined ? {} : { endedAtMs }),
    status,
  };
};

const parseSampleRecord = (
  value: Readonly<Record<string, unknown>>,
): ResourceSampleRecord | undefined => {
  for (const key of Object.keys(value)) {
    if (!SAMPLE_ALLOWED_KEYS.has(key)) return undefined;
  }
  if (value.schemaVersion !== RESOURCE_SAMPLE_SCHEMA_ID) return undefined;
  if (!isFiniteNumber(value.intervalStartMs)) return undefined;
  if (!isFiniteNumber(value.intervalEndMs)) return undefined;
  if (value.intervalEndMs < value.intervalStartMs) return undefined;
  if (!isFiniteNumber(value.cpuTimeDeltaMs) || value.cpuTimeDeltaMs < 0) return undefined;
  if (!isFiniteNumber(value.memoryUsedBytes) || value.memoryUsedBytes < 0) return undefined;
  return {
    schemaVersion: RESOURCE_SAMPLE_SCHEMA_ID,
    intervalStartMs: value.intervalStartMs,
    intervalEndMs: value.intervalEndMs,
    cpuTimeDeltaMs: value.cpuTimeDeltaMs,
    memoryUsedBytes: value.memoryUsedBytes,
  };
};

/** Parse one persisted JSON value into a canonical bounded resource record. */
export const parseResourceAccountingRecord = (
  value: unknown,
): ResourceAccountingRecord | undefined => {
  if (!isRecord(value)) return undefined;
  return value.schemaVersion === RESOURCE_SPAN_SCHEMA_ID
    ? parseSpanRecord(value)
    : value.schemaVersion === RESOURCE_SAMPLE_SCHEMA_ID
      ? parseSampleRecord(value)
      : undefined;
};

const recordTimestampMs = (record: ResourceAccountingRecord): number =>
  record.schemaVersion === RESOURCE_SPAN_SCHEMA_ID
    ? (record.endedAtMs ?? record.startedAtMs)
    : record.intervalEndMs;

const rootIsDirectory = (stateRoot: string): boolean => {
  try {
    return existsSync(stateRoot) && statSync(stateRoot).isDirectory();
  } catch {
    return false;
  }
};

type LoadedLine = {
  readonly record: ResourceAccountingRecord;
  readonly serialized: string;
  readonly timestamp: number;
  readonly ordinal: number;
  readonly bytes: number;
};

const loadFileLines = (
  path: string,
):
  | { readonly ok: true; readonly entries: readonly LoadedLine[]; readonly damagedLines: number }
  | { readonly ok: false; readonly detail: string } => {
  if (!existsSync(path)) return { ok: true, entries: [], damagedLines: 0 };
  try {
    const text = readFileSync(path, "utf8");
    const entries: LoadedLine[] = [];
    let damagedLines = 0;
    for (const line of text.split("\n")) {
      if (line.trim().length === 0) continue;
      let parsedValue: unknown;
      try {
        parsedValue = JSON.parse(line);
      } catch {
        damagedLines += 1;
        continue;
      }
      const parsed = parseResourceAccountingRecord(parsedValue);
      if (parsed === undefined) {
        damagedLines += 1;
        continue;
      }
      const serialized = JSON.stringify(parsed);
      entries.push({
        record: parsed,
        serialized,
        timestamp: recordTimestampMs(parsed),
        ordinal: entries.length,
        bytes: Buffer.byteLength(serialized, "utf8") + 1,
      });
    }
    return { ok: true, entries, damagedLines };
  } catch (error) {
    return {
      ok: false,
      detail: error instanceof Error ? error.message : String(error),
    };
  }
};

const writeBoundedFile = (
  directory: string,
  path: string,
  entries: readonly LoadedLine[],
): void => {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  try {
    chmodSync(directory, 0o700);
  } catch {
    // A platform that cannot set the directory mode keeps the created mode.
  }
  const content =
    entries.length === 0 ? "" : `${entries.map((entry) => entry.serialized).join("\n")}\n`;
  const temporary = `${path}.${process.pid.toString(36)}.tmp`;
  try {
    rmSync(temporary, { force: true });
    writeFileSync(temporary, content, { encoding: "utf8", mode: 0o600 });
    try {
      chmodSync(temporary, 0o600);
    } catch {
      // A platform that cannot set the file mode keeps the created mode.
    }
    renameSync(temporary, path);
  } catch (error) {
    try {
      rmSync(temporary, { force: true });
    } catch {
      // Nothing to clean up.
    }
    throw error;
  }
};

// Bounded short wait: a fresh foreign lock refuses early after 100 ms instead
// of stalling a lane event loop for 10 s, and a lock older than 1 s is stale.
const LOCK_TIMEOUT_MS = 100;
const LOCK_RETRY_MS = 2;
const STALE_LOCK_MS = 1_000;
const ACCOUNTING_FILE_SUFFIX = ".accounting.json";

const sleepMilliseconds = (milliseconds: number): void => {
  const signal = new Int32Array(new SharedArrayBuffer(4));
  Atomics.wait(signal, 0, 0, milliseconds);
};

const acquireLock = (lockPath: string): (() => void) | undefined => {
  const deadline = Date.now() + LOCK_TIMEOUT_MS;
  for (;;) {
    try {
      const descriptor = openSync(lockPath, "wx", 0o600);
      try {
        writeFileSync(descriptor, `${String(process.pid)}\n`, "utf8");
      } finally {
        closeSync(descriptor);
      }
      return () => {
        try {
          unlinkSync(lockPath);
        } catch {
          // A lock already removed by a stale cleanup stays released.
        }
      };
    } catch (error) {
      const code = isRecord(error) ? error.code : undefined;
      if (code !== "EEXIST") return undefined;
      try {
        const lockStat = statSync(lockPath);
        if (Date.now() - lockStat.mtimeMs > STALE_LOCK_MS) {
          unlinkSync(lockPath);
          continue;
        }
      } catch {
        // The lock vanished between the refusal and the stale check; retry.
        continue;
      }
      if (Date.now() >= deadline) return undefined;
      sleepMilliseconds(LOCK_RETRY_MS);
    }
  }
};

const readFirstLine = (
  path: string,
):
  | { readonly kind: "empty" }
  | { readonly kind: "line"; readonly line: string }
  | { readonly kind: "unreadable" } => {
  let descriptor: number | undefined;
  try {
    descriptor = openSync(path, "r");
    const buffer = Buffer.alloc(8192);
    const bytesRead = readSync(descriptor, buffer, 0, buffer.length, 0);
    if (bytesRead <= 0) return { kind: "empty" };
    const text = buffer.subarray(0, bytesRead).toString("utf8");
    for (const line of text.split("\n")) {
      if (line.trim().length === 0) continue;
      return { kind: "line", line };
    }
    return { kind: "empty" };
  } catch {
    return { kind: "unreadable" };
  } finally {
    if (descriptor !== undefined) {
      try {
        closeSync(descriptor);
      } catch {
        // The descriptor is already gone.
      }
    }
  }
};

const fileEndsWithNewline = (path: string, size: number): boolean => {
  if (size <= 0) return false;
  let descriptor: number | undefined;
  try {
    descriptor = openSync(path, "r");
    const buffer = Buffer.alloc(1);
    const bytesRead = readSync(descriptor, buffer, 0, 1, size - 1);
    return bytesRead === 1 && buffer[0] === 0x0a;
  } catch {
    return false;
  } finally {
    if (descriptor !== undefined) {
      try {
        closeSync(descriptor);
      } catch {
        // The descriptor is already gone.
      }
    }
  }
};

const firstTimestampOf = (line: string): number | undefined => {
  try {
    const parsed = parseResourceAccountingRecord(JSON.parse(line));
    return parsed === undefined ? undefined : recordTimestampMs(parsed);
  } catch {
    return undefined;
  }
};

const EMPTY_ACCOUNTING = (): ResourceSinkAccounting => ({
  rejectedWrites: 0,
  lostWrites: 0,
  retired: 0,
  truncatedWrites: 0,
});

const isCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

const readAccountingFile = (accountingPath: string): ResourceSinkAccounting => {
  try {
    const parsed: unknown = JSON.parse(readFileSync(accountingPath, "utf8"));
    if (!isRecord(parsed)) return EMPTY_ACCOUNTING();
    const rejectedWrites = isCount(parsed.rejectedWrites) ? parsed.rejectedWrites : 0;
    const lostWrites = isCount(parsed.lostWrites) ? parsed.lostWrites : 0;
    const retired = isCount(parsed.retired) ? parsed.retired : 0;
    const truncatedWrites = isCount(parsed.truncatedWrites) ? parsed.truncatedWrites : 0;
    return { rejectedWrites, lostWrites, retired, truncatedWrites };
  } catch {
    return EMPTY_ACCOUNTING();
  }
};

const writeAccountingFile = (
  directory: string,
  accountingPath: string,
  value: ResourceSinkAccounting,
): void => {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  try {
    chmodSync(directory, 0o700);
  } catch {
    // A platform that cannot set the directory mode keeps the created mode.
  }
  const temporary = `${accountingPath}.${process.pid.toString(36)}.tmp`;
  try {
    rmSync(temporary, { force: true });
    writeFileSync(temporary, `${JSON.stringify(value)}\n`, {
      encoding: "utf8",
      mode: 0o600,
    });
    try {
      chmodSync(temporary, 0o600);
    } catch {
      // A platform that cannot set the file mode keeps the created mode.
    }
    renameSync(temporary, accountingPath);
  } catch (error) {
    try {
      rmSync(temporary, { force: true });
    } catch {
      // Nothing to clean up.
    }
    throw error;
  }
};

/** Open the host-local resource accounting sink over one project state root. */
export const createNodeResourceAccountingStore = (
  stateRoot: string,
  changeRef: string,
  options: NodeResourceAccountingStoreOptions = {},
): ResourceAccountingStore => {
  const path = resourceAccountingFilePath(stateRoot, changeRef);
  const directory = resourceAccountingDirectory(stateRoot, changeRef);
  const lockPath = `${path}.lock`;
  const retentionDays = options.retentionDays ?? RESOURCE_STORE_DEFAULTS.retentionDays;
  const maxBytes = options.maxBytes ?? RESOURCE_STORE_DEFAULTS.maxBytes;
  const nowMs = options.nowMs ?? (() => Date.now());
  const accountingPath = `${path}${ACCOUNTING_FILE_SUFFIX}`;
  const accountingLockPath = `${accountingPath}.lock`;
  const localAccounting: {
    rejectedWrites: number;
    lostWrites: number;
    retired: number;
    truncatedWrites: number;
  } = { ...EMPTY_ACCOUNTING() };
  const currentAccounting = (): ResourceSinkAccounting => {
    const persisted = readAccountingFile(accountingPath);
    return {
      rejectedWrites: Math.max(localAccounting.rejectedWrites, persisted.rejectedWrites),
      lostWrites: Math.max(localAccounting.lostWrites, persisted.lostWrites),
      retired: Math.max(localAccounting.retired, persisted.retired),
      truncatedWrites: Math.max(localAccounting.truncatedWrites, persisted.truncatedWrites),
    };
  };
  const persistAccounting = (delta: Partial<ResourceSinkAccounting>): void => {
    const rejectedDelta = delta.rejectedWrites ?? 0;
    const lostDelta = delta.lostWrites ?? 0;
    const retiredDelta = delta.retired ?? 0;
    const truncatedDelta = delta.truncatedWrites ?? 0;
    if (rejectedDelta === 0 && lostDelta === 0 && retiredDelta === 0 && truncatedDelta === 0) {
      return;
    }
    localAccounting.rejectedWrites += rejectedDelta;
    localAccounting.lostWrites += lostDelta;
    localAccounting.retired += retiredDelta;
    localAccounting.truncatedWrites += truncatedDelta;
    if (!rootIsDirectory(stateRoot)) return;
    try {
      mkdirSync(directory, { recursive: true, mode: 0o700 });
      try {
        chmodSync(directory, 0o700);
      } catch {
        // A platform that cannot set the directory mode keeps the created mode.
      }
      const release = acquireLock(accountingLockPath);
      if (release === undefined) return;
      try {
        const existing = readAccountingFile(accountingPath);
        writeAccountingFile(directory, accountingPath, {
          rejectedWrites: existing.rejectedWrites + rejectedDelta,
          lostWrites: existing.lostWrites + lostDelta,
          retired: existing.retired + retiredDelta,
          truncatedWrites: existing.truncatedWrites + truncatedDelta,
        });
      } finally {
        release();
      }
    } catch {
      // Persistence is best-effort and never changes an append outcome.
    }
  };
  const refused = (
    code: ResourceAccountingStoreFailureCode,
    detail: string,
  ): ResourceAccountingStoreAppend => {
    persistAccounting({ rejectedWrites: 1 });
    return { ok: false, code, path, detail };
  };
  return {
    path,
    append: (record) => {
      if (!rootIsDirectory(stateRoot)) {
        return refused("state.root.missing", `the project state root ${stateRoot} is missing`);
      }
      const parsed = parseResourceAccountingRecord(record);
      if (parsed === undefined) {
        return refused(
          "resource.record.invalid",
          "the resource record is malformed or carries an undeclared field",
        );
      }
      const serialized = JSON.stringify(parsed);
      const recordBytes = Buffer.byteLength(serialized, "utf8");
      if (recordBytes > RESOURCE_RECORD_MAX_BYTES) {
        return refused(
          "resource.record.invalid",
          `the resource record exceeds ${RESOURCE_RECORD_MAX_BYTES} bytes`,
        );
      }
      if (recordBytes + 1 > maxBytes) {
        return refused(
          "resource.record.invalid",
          `the resource record exceeds the configured maxBytes bound of ${maxBytes}`,
        );
      }
      let now: number;
      try {
        now = nowMs();
      } catch (error) {
        return refused(
          "state.write.failed",
          error instanceof Error ? error.message : String(error),
        );
      }
      if (!isFiniteNumber(now)) {
        return refused("state.write.failed", "the store clock returned no finite instant");
      }
      try {
        mkdirSync(directory, { recursive: true, mode: 0o700 });
        try {
          chmodSync(directory, 0o700);
        } catch {
          // A platform that cannot set the directory mode keeps the created mode.
        }
      } catch (error) {
        return refused(
          "state.write.failed",
          error instanceof Error ? error.message : String(error),
        );
      }
      const release = acquireLock(lockPath);
      if (release === undefined) {
        return refused(
          "state.write.failed",
          "the resource accounting sink lock could not be acquired",
        );
      }
      try {
        const cutoff = now - retentionDays * 86_400_000;
        const newEntry: LoadedLine = {
          record: parsed,
          serialized,
          timestamp: recordTimestampMs(parsed),
          ordinal: 0,
          bytes: recordBytes + 1,
        };
        let existingSize = 0;
        let fileExists = false;
        try {
          const fileStat = statSync(path);
          fileExists = fileStat.isFile();
          existingSize = fileStat.size;
        } catch {
          fileExists = false;
        }
        if (!fileExists) {
          try {
            writeFileSync(path, `${serialized}\n`, { encoding: "utf8", mode: 0o600 });
            try {
              chmodSync(path, 0o600);
            } catch {
              // A platform that cannot set the file mode keeps the created mode.
            }
          } catch (error) {
            return refused(
              "state.write.failed",
              error instanceof Error ? error.message : String(error),
            );
          }
          return { ok: true, path, record: parsed, retired: 0, truncated: false };
        }
        const first = readFirstLine(path);
        const firstTimestamp = first.kind === "line" ? firstTimestampOf(first.line) : undefined;
        const canAppendOnly =
          first.kind === "line" &&
          firstTimestamp !== undefined &&
          firstTimestamp >= cutoff &&
          existingSize + recordBytes + 1 <= maxBytes &&
          fileEndsWithNewline(path, existingSize);
        if (canAppendOnly) {
          try {
            appendFileSync(path, `${serialized}\n`, { encoding: "utf8", mode: 0o600 });
            try {
              chmodSync(path, 0o600);
            } catch {
              // A platform that cannot set the file mode keeps the created mode.
            }
          } catch (error) {
            return refused(
              "state.write.failed",
              error instanceof Error ? error.message : String(error),
            );
          }
          return { ok: true, path, record: parsed, retired: 0, truncated: false };
        }
        const loaded = loadFileLines(path);
        if (!loaded.ok) {
          return refused("state.write.failed", loaded.detail);
        }
        const nextEntry: LoadedLine = {
          ...newEntry,
          ordinal: loaded.entries.length,
        };
        const keptAfterAge = [...loaded.entries, nextEntry].filter(
          (entry) => entry.timestamp >= cutoff,
        );
        const retiredByAge = loaded.entries.length + 1 - keptAfterAge.length;
        // Amortized batched retirement: on a full real sink retire a batch of
        // oldest records so following appends use the append-only path until
        // the headroom is spent, keeping per-append cost amortized/O(1).
        const batchHeadroom =
          maxBytes >= 65_536 ? Math.min(Math.floor(maxBytes / 16), 1_048_576) : 0;
        const targetBytes =
          batchHeadroom > 0 ? Math.max(recordBytes + 1, maxBytes - batchHeadroom) : maxBytes;
        const kept = [...keptAfterAge];
        let totalBytes = kept.reduce((total, entry) => total + entry.bytes, 0);
        let retiredByBytes = 0;
        if (totalBytes > targetBytes && kept.length > 1) {
          // Order the removal candidates once (oldest timestamp, then ordinal)
          // instead of rescanning and splicing the whole array per record, so
          // batched compaction stays O(n log n) once per batch, not per append.
          const order = kept.map((_, index) => index);
          order.sort((left, right) => {
            const leftEntry = kept[left];
            const rightEntry = kept[right];
            if (leftEntry === undefined || rightEntry === undefined) return 0;
            if (leftEntry.timestamp !== rightEntry.timestamp) {
              return leftEntry.timestamp - rightEntry.timestamp;
            }
            return leftEntry.ordinal - rightEntry.ordinal;
          });
          const removed = new Uint8Array(kept.length);
          for (const index of order) {
            if (totalBytes <= targetBytes || kept.length - retiredByBytes <= 1) break;
            const entry = kept[index];
            if (entry === undefined) continue;
            removed[index] = 1;
            totalBytes -= entry.bytes;
            retiredByBytes += 1;
          }
          const retained: LoadedLine[] = [];
          for (let index = 0; index < kept.length; index += 1) {
            const entry = kept[index];
            if (entry !== undefined && removed[index] !== 1) retained.push(entry);
          }
          kept.length = 0;
          kept.push(...retained);
        }
        try {
          writeBoundedFile(directory, path, kept);
        } catch (error) {
          return refused(
            "state.write.failed",
            error instanceof Error ? error.message : String(error),
          );
        }
        const retired = retiredByAge + retiredByBytes;
        if (retired > 0) {
          persistAccounting({ retired, truncatedWrites: 1 });
        }
        return { ok: true, path, record: parsed, retired, truncated: retired > 0 };
      } finally {
        release();
      }
    },
    read: () => {
      if (!rootIsDirectory(stateRoot) || !existsSync(directory) || !existsSync(path)) {
        return {
          ok: false,
          path,
          reason: "resource.sink-missing",
          damagedLines: 0,
          detail: `the resource accounting sink ${path} is missing`,
          accounting: currentAccounting(),
        };
      }
      const loaded = loadFileLines(path);
      if (!loaded.ok) {
        return {
          ok: false,
          path,
          reason: "resource.sink-damaged",
          damagedLines: 0,
          detail: loaded.detail,
          accounting: currentAccounting(),
        };
      }
      if (loaded.entries.length === 0 && loaded.damagedLines > 0) {
        return {
          ok: false,
          path,
          reason: "resource.sink-damaged",
          damagedLines: loaded.damagedLines,
          detail: "every resource accounting line is malformed or undecodable",
          accounting: currentAccounting(),
        };
      }
      return {
        ok: true,
        path,
        records: loaded.entries.map((entry) => entry.record),
        damagedLines: loaded.damagedLines,
        accounting: currentAccounting(),
      };
    },
    stats: () => currentAccounting(),
  };
};
