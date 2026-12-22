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
import { chmodSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  RESOURCE_DIRECTORY_NAME,
  RESOURCE_FILE_NAME,
  RESOURCE_RECORD_MAX_BYTES,
  RESOURCE_SAMPLE_SCHEMA_ID,
  RESOURCE_SPAN_KINDS,
  RESOURCE_SPAN_SCHEMA_ID,
  RESOURCE_SPAN_STATUSES,
  type ResourceAbsenceReason,
  type ResourceSampleRecord,
  type ResourceSpanKind,
  type ResourceSpanRecord,
  type ResourceSpanStatus,
} from "@delivery-os/core/contracts";

/** The shipped store bounds (DEC-01): retention in days and the sink byte cap. */
export const RESOURCE_STORE_DEFAULTS = {
  retentionDays: 7,
  maxBytes: 16777216,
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
    }
  | {
      readonly ok: false;
      readonly path: string;
      readonly reason: ResourceAbsenceReason;
      readonly damagedLines: number;
      readonly detail: string;
    };

/** The host-local resource sink seam. */
export type ResourceAccountingStore = {
  readonly path: string;
  readonly append: (record: unknown) => ResourceAccountingStoreAppend;
  readonly read: () => ResourceAccountingStoreRead;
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

const parseSpanRecord = (
  value: Readonly<Record<string, unknown>>,
): ResourceSpanRecord | undefined => {
  for (const key of Object.keys(value)) {
    if (!SPAN_ALLOWED_KEYS.has(key)) return undefined;
  }
  if (value.schemaVersion !== RESOURCE_SPAN_SCHEMA_ID) return undefined;
  if (!isBoundedString(value.spanId)) return undefined;
  if (
    typeof value.kind !== "string" ||
    !(RESOURCE_SPAN_KINDS as readonly string[]).includes(value.kind)
  ) {
    return undefined;
  }
  if (!isBoundedString(value.changeRef, 128)) return undefined;
  for (const key of SPAN_OPTIONAL_STRING_KEYS) {
    if (value[key] !== undefined && !isBoundedString(value[key])) return undefined;
  }
  if (!isFiniteNumber(value.startedAtMs)) return undefined;
  if (value.endedAtMs !== undefined && !isFiniteNumber(value.endedAtMs)) return undefined;
  if (
    typeof value.status !== "string" ||
    !(RESOURCE_SPAN_STATUSES as readonly string[]).includes(value.status)
  ) {
    return undefined;
  }
  const status = value.status as ResourceSpanStatus;
  if (status === "closed" && value.endedAtMs === undefined) return undefined;
  if (status === "unclosed" && value.endedAtMs !== undefined) return undefined;
  const record: ResourceSpanRecord = {
    schemaVersion: RESOURCE_SPAN_SCHEMA_ID,
    spanId: value.spanId,
    kind: value.kind as ResourceSpanKind,
    changeRef: value.changeRef,
    ...(value.attemptId === undefined ? {} : { attemptId: value.attemptId as string }),
    ...(value.runId === undefined ? {} : { runId: value.runId as string }),
    ...(value.sessionId === undefined ? {} : { sessionId: value.sessionId as string }),
    ...(value.role === undefined ? {} : { role: value.role as string }),
    ...(value.seat === undefined ? {} : { seat: value.seat as string }),
    ...(value.harnessKind === undefined ? {} : { harnessKind: value.harnessKind as string }),
    ...(value.gateId === undefined ? {} : { gateId: value.gateId as string }),
    ...(value.headSha === undefined ? {} : { headSha: value.headSha as string }),
    ...(value.tier === undefined ? {} : { tier: value.tier as string }),
    ...(value.parentSpanId === undefined ? {} : { parentSpanId: value.parentSpanId as string }),
    ...(value.stepId === undefined ? {} : { stepId: value.stepId as string }),
    startedAtMs: value.startedAtMs,
    ...(value.endedAtMs === undefined ? {} : { endedAtMs: value.endedAtMs }),
    status,
  };
  return record;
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
  writeFileSync(path, content, { encoding: "utf8", mode: 0o600 });
  try {
    chmodSync(path, 0o600);
  } catch {
    // A platform that cannot set the file mode keeps the created mode.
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
  const retentionDays = options.retentionDays ?? RESOURCE_STORE_DEFAULTS.retentionDays;
  const maxBytes = options.maxBytes ?? RESOURCE_STORE_DEFAULTS.maxBytes;
  const nowMs = options.nowMs ?? (() => Date.now());
  return {
    path,
    append: (record) => {
      if (!rootIsDirectory(stateRoot)) {
        return {
          ok: false,
          code: "state.root.missing",
          path,
          detail: `the project state root ${stateRoot} is missing`,
        };
      }
      const parsed = parseResourceAccountingRecord(record);
      if (parsed === undefined) {
        return {
          ok: false,
          code: "resource.record.invalid",
          path,
          detail: "the resource record is malformed or carries an undeclared field",
        };
      }
      const serialized = JSON.stringify(parsed);
      const recordBytes = Buffer.byteLength(serialized, "utf8");
      if (recordBytes > RESOURCE_RECORD_MAX_BYTES) {
        return {
          ok: false,
          code: "resource.record.invalid",
          path,
          detail: `the resource record exceeds ${RESOURCE_RECORD_MAX_BYTES} bytes`,
        };
      }
      if (recordBytes + 1 > maxBytes) {
        return {
          ok: false,
          code: "resource.record.invalid",
          path,
          detail: `the resource record exceeds the configured maxBytes bound of ${maxBytes}`,
        };
      }
      const loaded = loadFileLines(path);
      if (!loaded.ok) {
        return { ok: false, code: "state.write.failed", path, detail: loaded.detail };
      }
      let now: number;
      try {
        now = nowMs();
      } catch (error) {
        return {
          ok: false,
          code: "state.write.failed",
          path,
          detail: error instanceof Error ? error.message : String(error),
        };
      }
      if (!isFiniteNumber(now)) {
        return {
          ok: false,
          code: "state.write.failed",
          path,
          detail: "the store clock returned no finite instant",
        };
      }
      const newEntry: LoadedLine = {
        record: parsed,
        serialized,
        timestamp: recordTimestampMs(parsed),
        ordinal: loaded.entries.length,
        bytes: recordBytes + 1,
      };
      const cutoff = now - retentionDays * 86_400_000;
      const keptAfterAge = [...loaded.entries, newEntry].filter(
        (entry) => entry.timestamp >= cutoff,
      );
      const retiredByAge = loaded.entries.length + 1 - keptAfterAge.length;
      const entries = [...keptAfterAge];
      let totalBytes = entries.reduce((total, entry) => total + entry.bytes, 0);
      let retiredByBytes = 0;
      while (totalBytes > maxBytes && entries.length > 1) {
        let oldestIndex = 0;
        for (let index = 1; index < entries.length; index += 1) {
          const candidate = entries[index];
          const oldest = entries[oldestIndex];
          if (candidate === undefined || oldest === undefined) continue;
          if (
            candidate.timestamp < oldest.timestamp ||
            (candidate.timestamp === oldest.timestamp && candidate.ordinal < oldest.ordinal)
          ) {
            oldestIndex = index;
          }
        }
        const removed = entries.splice(oldestIndex, 1)[0];
        if (removed === undefined) break;
        totalBytes -= removed.bytes;
        retiredByBytes += 1;
      }
      try {
        writeBoundedFile(directory, path, entries);
      } catch (error) {
        return {
          ok: false,
          code: "state.write.failed",
          path,
          detail: error instanceof Error ? error.message : String(error),
        };
      }
      const retired = retiredByAge + retiredByBytes;
      return { ok: true, path, record: parsed, retired, truncated: retired > 0 };
    },
    read: () => {
      if (!rootIsDirectory(stateRoot) || !existsSync(directory) || !existsSync(path)) {
        return {
          ok: false,
          path,
          reason: "resource.sink-missing",
          damagedLines: 0,
          detail: `the resource accounting sink ${path} is missing`,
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
        };
      }
      if (loaded.entries.length === 0 && loaded.damagedLines > 0) {
        return {
          ok: false,
          path,
          reason: "resource.sink-damaged",
          damagedLines: loaded.damagedLines,
          detail: "every resource accounting line is malformed or undecodable",
        };
      }
      return {
        ok: true,
        path,
        records: loaded.entries.map((entry) => entry.record),
        damagedLines: loaded.damagedLines,
      };
    },
  };
};
