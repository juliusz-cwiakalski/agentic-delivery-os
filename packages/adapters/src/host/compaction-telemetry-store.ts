/**
 * The host-local compaction telemetry store (GH-532 API-5; AC-04).
 *
 * One append-only JSONL file under the state root, outside the state store and
 * the change capsule: `<state root>/compaction-telemetry/<REF>/compaction-telemetry.jsonl`.
 * Records are aggregate-only and bounded; a missing root or a failed append is
 * a non-gating refusal, and a malformed line is skipped on read.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  COMPACTION_BOUNDARY_REASONS,
  COMPACTION_SCOPE_FIELD_MAX_CHARS,
  COMPACTION_TELEMETRY_DIRECTORY,
  COMPACTION_TELEMETRY_FILE,
  COMPACTION_TELEMETRY_FILE_MODE,
  COMPACTION_TELEMETRY_MAX_BYTES,
  COMPACTION_TELEMETRY_OUTCOMES,
  COMPACTION_TELEMETRY_SCHEMA_ID,
  type CompactionBoundaryReason,
  type CompactionTelemetryOutcome,
  type CompactionTelemetryRecord,
} from "@delivery-os/core/contracts";

/** The failure identities the store classifies; either one never gates a command. */
export type CompactionTelemetryStoreFailureCode =
  | "state.root.missing"
  | "state.write.failed"
  | "compaction.telemetry.invalid";

/** One append outcome: the path written, or a non-gating refusal. */
export type CompactionTelemetryStoreAppend =
  | { readonly ok: true; readonly path: string }
  | {
      readonly ok: false;
      readonly code: CompactionTelemetryStoreFailureCode;
      readonly path: string;
      readonly detail: string;
    };

/** One read outcome: verified records, or a disclosed refusal. */
export type CompactionTelemetryStoreRead =
  | {
      readonly ok: true;
      readonly path: string;
      readonly records: readonly CompactionTelemetryRecord[];
    }
  | {
      readonly ok: false;
      readonly code: CompactionTelemetryStoreFailureCode;
      readonly path: string;
      readonly detail: string;
    };

/** The store seam the composition supplies as the compaction telemetry sink. */
export type CompactionTelemetryStore = {
  readonly path: string;
  readonly append: (record: unknown) => CompactionTelemetryStoreAppend;
  readonly read: () => CompactionTelemetryStoreRead;
};

const trimTrailingSeparators = (path: string): string => path.replace(/[\\/]+$/u, "");

const CHANGE_REF_SEGMENT = /^[A-Z][A-Z0-9]*-[0-9]+$/u;

const scopeSegment = (changeRef: string | undefined): string | undefined =>
  changeRef !== undefined && CHANGE_REF_SEGMENT.test(changeRef) ? changeRef : undefined;

/** The store directory under one project state root, scoped to one change. */
export const compactionTelemetryDirectory = (stateRoot: string, changeRef?: string): string => {
  const base = join(trimTrailingSeparators(stateRoot), COMPACTION_TELEMETRY_DIRECTORY);
  const scope = scopeSegment(changeRef);
  return scope === undefined ? base : join(base, scope);
};

/** The one JSONL file the store owns under one project state root. */
export const compactionTelemetryFilePath = (stateRoot: string, changeRef?: string): string =>
  join(compactionTelemetryDirectory(stateRoot, changeRef), COMPACTION_TELEMETRY_FILE);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0;

const ALLOWED_KEYS = new Set([
  "schemaVersion",
  "changeRef",
  "reason",
  "outcome",
  "currentTokens",
  "softLimit",
  "role",
  "profile",
  "model",
  "occurredAt",
]);

const validScopeField = (value: unknown): value is string | undefined =>
  value === undefined ||
  (typeof value === "string" &&
    value.length > 0 &&
    value.length <= COMPACTION_SCOPE_FIELD_MAX_CHARS);

const parseRecord = (value: unknown): CompactionTelemetryRecord | undefined => {
  if (!isRecord(value)) return undefined;
  for (const key of Object.keys(value)) {
    if (!ALLOWED_KEYS.has(key)) return undefined;
  }
  if (value.schemaVersion !== COMPACTION_TELEMETRY_SCHEMA_ID) return undefined;
  if (!isNonEmptyString(value.changeRef)) return undefined;
  if (
    typeof value.reason !== "string" ||
    !(COMPACTION_BOUNDARY_REASONS as readonly string[]).includes(value.reason)
  ) {
    return undefined;
  }
  if (
    typeof value.outcome !== "string" ||
    !(COMPACTION_TELEMETRY_OUTCOMES as readonly string[]).includes(value.outcome)
  ) {
    return undefined;
  }
  if (
    typeof value.currentTokens !== "number" ||
    !Number.isFinite(value.currentTokens) ||
    !Number.isInteger(value.currentTokens) ||
    value.currentTokens < 0
  ) {
    return undefined;
  }
  if (
    typeof value.softLimit !== "number" ||
    !Number.isFinite(value.softLimit) ||
    !Number.isInteger(value.softLimit) ||
    value.softLimit < 0
  ) {
    return undefined;
  }
  if (!isNonEmptyString(value.occurredAt)) return undefined;
  if (
    !validScopeField(value.role) ||
    !validScopeField(value.profile) ||
    !validScopeField(value.model)
  ) {
    return undefined;
  }
  return {
    schemaVersion: COMPACTION_TELEMETRY_SCHEMA_ID,
    changeRef: value.changeRef,
    reason: value.reason as CompactionBoundaryReason,
    outcome: value.outcome as CompactionTelemetryOutcome,
    currentTokens: value.currentTokens,
    softLimit: value.softLimit,
    ...(value.role === undefined ? {} : { role: value.role }),
    ...(value.profile === undefined ? {} : { profile: value.profile }),
    ...(value.model === undefined ? {} : { model: value.model }),
    occurredAt: value.occurredAt,
  };
};

const rootIsDirectory = (stateRoot: string): boolean => {
  try {
    return existsSync(stateRoot) && statSync(stateRoot).isDirectory();
  } catch {
    return false;
  }
};

/** Open the host-local compaction telemetry store over one project state root. */
export const createNodeCompactionTelemetryStore = (
  stateRoot: string,
  changeRef?: string,
): CompactionTelemetryStore => {
  const path = compactionTelemetryFilePath(stateRoot, changeRef);
  const directory = compactionTelemetryDirectory(stateRoot, changeRef);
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
      const parsed = parseRecord(record);
      if (parsed === undefined) {
        return {
          ok: false,
          code: "compaction.telemetry.invalid",
          path,
          detail: "the compaction telemetry record is malformed or exceeds a bounded field",
        };
      }
      const serialized = JSON.stringify(parsed);
      if (Buffer.byteLength(serialized, "utf8") > COMPACTION_TELEMETRY_MAX_BYTES) {
        return {
          ok: false,
          code: "compaction.telemetry.invalid",
          path,
          detail: `the compaction telemetry record exceeds ${COMPACTION_TELEMETRY_MAX_BYTES} bytes`,
        };
      }
      try {
        mkdirSync(directory, { recursive: true, mode: 0o700 });
        appendFileSync(path, `${serialized}\n`, {
          encoding: "utf8",
          mode: COMPACTION_TELEMETRY_FILE_MODE,
        });
        return { ok: true, path };
      } catch (error) {
        return {
          ok: false,
          code: "state.write.failed",
          path,
          detail: error instanceof Error ? error.message : String(error),
        };
      }
    },
    read: () => {
      if (!rootIsDirectory(stateRoot)) {
        return {
          ok: false,
          code: "state.root.missing",
          path,
          detail: `the project state root ${stateRoot} is missing`,
        };
      }
      if (!existsSync(path)) return { ok: true, path, records: [] };
      try {
        const records = readFileSync(path, "utf8")
          .split("\n")
          .filter((line) => line.trim().length > 0)
          .flatMap((line) => {
            let value: unknown;
            try {
              value = JSON.parse(line);
            } catch {
              return [];
            }
            const parsed = parseRecord(value);
            return parsed === undefined ? [] : [parsed];
          });
        return { ok: true, path, records };
      } catch (error) {
        return {
          ok: false,
          code: "state.write.failed",
          path,
          detail: error instanceof Error ? error.message : String(error),
        };
      }
    },
  };
};
