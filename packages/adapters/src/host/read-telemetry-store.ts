/**
 * The host-local read-telemetry store (GH-436 F-8; DEC-08, DEC-17; AC-05,
 * AC-06, AC-32).
 *
 * One JSONL file under the project state root, beside the harness telemetry
 * and never inside the committed change folder. A bundle or a fetch appends one
 * record; nothing here writes a capsule event, a commit or an artifact byte, so
 * a read never dirties the worktree (AC-06).
 *
 * A missing state root refuses the append and the refusal is returned to the
 * caller, which discloses it as a warning; the served read still answers and no
 * read ever gates (DEC-08, OQ-02). A malformed line is skipped on read, so one
 * damaged record never hides the rest.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  READ_TELEMETRY_FILE,
  READ_TELEMETRY_KINDS,
  READ_TELEMETRY_SCHEMA_ID,
  type ReadTelemetryRecord,
} from "@delivery-os/core/contracts";

/** The directory the store owns under the configured project state root. */
export const READ_TELEMETRY_DIRECTORY = "read-telemetry" as const;

/** The one path segment a change ref may add; never a caller-supplied path. */
const CHANGE_REF_SEGMENT = /^[A-Z][A-Z0-9]*-[0-9]+$/u;

/** The failure identities the store classifies; either one never gates a read. */
export type ReadTelemetryStoreFailureCode = "state.root.missing" | "state.write.failed";

/** One append outcome: the path written, or the disclosed refusal. */
export type ReadTelemetryAppend =
  | { readonly ok: true; readonly path: string }
  | {
      readonly ok: false;
      readonly code: ReadTelemetryStoreFailureCode;
      readonly path: string;
      readonly detail: string;
    };

/** One read outcome: the verified records, or the disclosed refusal. */
export type ReadTelemetryRead =
  | { readonly ok: true; readonly path: string; readonly records: readonly ReadTelemetryRecord[] }
  | {
      readonly ok: false;
      readonly code: ReadTelemetryStoreFailureCode;
      readonly path: string;
      readonly detail: string;
    };

/** The store seam the composition holds; the clock arrives with each record. */
export type ReadTelemetryStore = {
  /** The fixed JSONL path this store owns. */
  readonly path: string;
  /** Append one record, or refuse with a disclosed identity. */
  readonly append: (record: ReadTelemetryRecord) => ReadTelemetryAppend;
  /** Read every well-formed record; a missing file is a verified-empty store. */
  readonly read: () => ReadTelemetryRead;
};

const trimTrailingSeparators = (path: string): string => path.replace(/[\\/]+$/u, "");

const scopeSegment = (changeRef: string | undefined): string | undefined =>
  changeRef !== undefined && CHANGE_REF_SEGMENT.test(changeRef) ? changeRef : undefined;

/** The store directory under one project state root, scoped to one change. */
export const readTelemetryDirectory = (stateRoot: string, changeRef?: string): string => {
  const base = join(trimTrailingSeparators(stateRoot), READ_TELEMETRY_DIRECTORY);
  const scope = scopeSegment(changeRef);
  return scope === undefined ? base : join(base, scope);
};

/** The one JSONL file the store owns under one project state root. */
export const readTelemetryFilePath = (stateRoot: string, changeRef?: string): string =>
  join(readTelemetryDirectory(stateRoot, changeRef), READ_TELEMETRY_FILE);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0;

/** Parse one line into a read record, or `undefined` when the line is damaged. */
const parseRecord = (line: string): ReadTelemetryRecord | undefined => {
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch {
    return undefined;
  }
  if (!isRecord(value)) return undefined;
  if (value.schemaVersion !== READ_TELEMETRY_SCHEMA_ID) return undefined;
  if (
    typeof value.kind !== "string" ||
    !(READ_TELEMETRY_KINDS as readonly string[]).includes(value.kind)
  ) {
    return undefined;
  }
  if (!isNonEmptyString(value.role) || !isNonEmptyString(value.occurredAt)) return undefined;
  if (value.bytes !== undefined && (typeof value.bytes !== "number" || value.bytes < 0)) {
    return undefined;
  }
  return value as unknown as ReadTelemetryRecord;
};

/** The refusal a missing state root answers with, never a silently dropped read. */
const rootMissing = (stateRoot: string, path: string): ReadTelemetryAppend => ({
  ok: false,
  code: "state.root.missing",
  path,
  detail: `the project state root ${stateRoot} is missing`,
});

/** Whether the state root is a readable directory; a stat failure is a refusal. */
const rootIsDirectory = (stateRoot: string): boolean => {
  try {
    return existsSync(stateRoot) && statSync(stateRoot).isDirectory();
  } catch {
    return false;
  }
};

/** Open the host-local store over one project state root (never the host root). */
export const createNodeReadTelemetryStore = (
  stateRoot: string,
  changeRef?: string,
): ReadTelemetryStore => {
  const path = readTelemetryFilePath(stateRoot, changeRef);
  const directory = readTelemetryDirectory(stateRoot, changeRef);
  return {
    path,
    append: (record) => {
      if (!rootIsDirectory(stateRoot)) {
        return rootMissing(stateRoot, path);
      }
      try {
        mkdirSync(directory, { recursive: true, mode: 0o700 });
        appendFileSync(path, `${JSON.stringify(record)}\n`, { encoding: "utf8", mode: 0o600 });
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
            const record = parseRecord(line);
            return record === undefined ? [] : [record];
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
