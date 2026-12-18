/**
 * The host-local command telemetry store (GH-543 API-2; AC-03, AC-04).
 *
 * One JSONL file under the project state root, scoped to one change ref:
 * `<projectStateRoot>/command-telemetry/<changeRef>/command-telemetry.jsonl`.
 * A record is a `delivery.command.telemetry.v1` duration split with its eight
 * parts, bounds and breaches. Append validates the record; read verifies each
 * line and skips a malformed one. A missing state root or a failed write is a
 * disclosed non-gating refusal, never an exception.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  COMMAND_TELEMETRY_PARTS,
  COMMAND_TELEMETRY_SCHEMA_ID,
  type CommandTelemetryParts,
  type CommandTelemetryRecord,
  STEP_DONE_PART_BOUNDS_MS,
  STEP_DONE_TOTAL_BOUND_MS,
} from "@delivery-os/core/contracts";

/** The directory the store owns under the configured project state root. */
export const COMMAND_TELEMETRY_DIRECTORY = "command-telemetry" as const;

const COMMAND_TELEMETRY_FILE = "command-telemetry.jsonl" as const;
const DIRECTORY_MODE = 0o700;
const FILE_MODE = 0o600;
const CHANGE_REF_SEGMENT = /^[A-Z][A-Z0-9]*-[0-9]+$/u;

/** The failure identities the store classifies; either one never gates a step. */
export type CommandTelemetryStoreFailureCode =
  | "state.root.missing"
  | "state.write.failed"
  | "command.telemetry.invalid";

/** One append outcome: the path written, or the disclosed refusal. */
export type CommandTelemetryStoreAppend =
  | { readonly ok: true; readonly path: string }
  | {
      readonly ok: false;
      readonly code: CommandTelemetryStoreFailureCode;
      readonly path: string;
      readonly detail: string;
    };

/** One read outcome: the verified records, or the disclosed refusal. */
export type CommandTelemetryStoreRead =
  | {
      readonly ok: true;
      readonly path: string;
      readonly records: readonly CommandTelemetryRecord[];
    }
  | {
      readonly ok: false;
      readonly code: CommandTelemetryStoreFailureCode;
      readonly path: string;
      readonly detail: string;
    };

/** The store seam the composition holds. */
export type CommandTelemetryStore = {
  /** The fixed JSONL path this store owns. */
  readonly path: string;
  /** Append one validated record, or refuse with a disclosed identity. */
  readonly append: (record: unknown) => CommandTelemetryStoreAppend;
  /** Read every verified record; a missing file is a verified-empty store. */
  readonly read: () => CommandTelemetryStoreRead;
};

const trimTrailingSeparators = (path: string): string => path.replace(/[\\/]+$/u, "");

const scopeSegment = (changeRef: string | undefined): string | undefined =>
  changeRef !== undefined && CHANGE_REF_SEGMENT.test(changeRef) ? changeRef : undefined;

/** The store directory under one project state root, scoped to one change. */
export const commandTelemetryDirectory = (stateRoot: string, changeRef?: string): string => {
  const base = join(trimTrailingSeparators(stateRoot), COMMAND_TELEMETRY_DIRECTORY);
  const scope = scopeSegment(changeRef);
  return scope === undefined ? base : join(base, scope);
};

/** The one JSONL file the store owns under one project state root. */
export const commandTelemetryFilePath = (stateRoot: string, changeRef?: string): string =>
  join(commandTelemetryDirectory(stateRoot, changeRef), COMMAND_TELEMETRY_FILE);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0;

const isDuration = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && Number.isInteger(value) && value >= 0;

const parseParts = (value: unknown): CommandTelemetryParts | undefined => {
  if (!isRecord(value)) return undefined;
  const keys = Object.keys(value);
  if (keys.length !== COMMAND_TELEMETRY_PARTS.length) return undefined;
  for (const key of keys) {
    if (!(COMMAND_TELEMETRY_PARTS as readonly string[]).includes(key)) return undefined;
  }
  const admissionMs = value.admissionMs;
  const stepRecordMs = value.stepRecordMs;
  const stateWriteMs = value.stateWriteMs;
  const commitHooksMs = value.commitHooksMs;
  const commitLintMs = value.commitLintMs;
  const signingMs = value.signingMs;
  const remainderMs = value.remainderMs;
  const telemetryRecordMs = value.telemetryRecordMs;
  if (
    !isDuration(admissionMs) ||
    !isDuration(stepRecordMs) ||
    !isDuration(stateWriteMs) ||
    !isDuration(commitHooksMs) ||
    !isDuration(commitLintMs) ||
    !isDuration(signingMs) ||
    !isDuration(remainderMs) ||
    !isDuration(telemetryRecordMs)
  ) {
    return undefined;
  }
  return {
    admissionMs,
    stepRecordMs,
    stateWriteMs,
    commitHooksMs,
    commitLintMs,
    signingMs,
    remainderMs,
    telemetryRecordMs,
  };
};

const boundsMatchDeclared = (value: unknown): boolean => {
  if (!isRecord(value)) return false;
  return (
    value.admissionMs === STEP_DONE_PART_BOUNDS_MS.admissionMs &&
    value.stepRecordMs === STEP_DONE_PART_BOUNDS_MS.stepRecordMs &&
    value.stateWriteMs === STEP_DONE_PART_BOUNDS_MS.stateWriteMs &&
    value.commitHooksMs === STEP_DONE_PART_BOUNDS_MS.commitHooksMs &&
    value.commitLintMs === STEP_DONE_PART_BOUNDS_MS.commitLintMs &&
    value.signingMs === STEP_DONE_PART_BOUNDS_MS.signingMs &&
    value.remainderMs === STEP_DONE_PART_BOUNDS_MS.remainderMs &&
    value.telemetryRecordMs === STEP_DONE_PART_BOUNDS_MS.telemetryRecordMs &&
    value.totalMs === STEP_DONE_TOTAL_BOUND_MS
  );
};

const expectedBreaches = (parts: CommandTelemetryParts, totalMs: number): readonly string[] => {
  const breaches: string[] = [];
  for (const part of COMMAND_TELEMETRY_PARTS) {
    if (parts[part] > STEP_DONE_PART_BOUNDS_MS[part]) breaches.push(part);
  }
  if (totalMs > STEP_DONE_TOTAL_BOUND_MS) breaches.push("totalMs");
  return breaches;
};

/** Parse one value into a verified record, or `undefined` when malformed. */
const parseRecord = (value: unknown): CommandTelemetryRecord | undefined => {
  if (!isRecord(value)) return undefined;
  if (value.schemaId !== COMMAND_TELEMETRY_SCHEMA_ID) return undefined;
  if (
    !isNonEmptyString(value.command) ||
    !isNonEmptyString(value.changeRef) ||
    !isNonEmptyString(value.step) ||
    !isNonEmptyString(value.phase) ||
    !isNonEmptyString(value.recordedAt)
  ) {
    return undefined;
  }
  if (!isDuration(value.totalMs)) return undefined;
  const parts = parseParts(value.parts);
  if (parts === undefined) return undefined;
  const totalMs = value.totalMs;
  const sum = COMMAND_TELEMETRY_PARTS.reduce((acc, part) => acc + parts[part], 0);
  if (totalMs !== sum) return undefined;
  if (!boundsMatchDeclared(value.bounds)) return undefined;
  if (!Array.isArray(value.breaches)) return undefined;
  if (!value.breaches.every((entry): entry is string => typeof entry === "string")) {
    return undefined;
  }
  const breaches = expectedBreaches(parts, totalMs);
  if (
    value.breaches.length !== breaches.length ||
    value.breaches.some((entry, index) => entry !== breaches[index])
  ) {
    return undefined;
  }
  return {
    schemaId: COMMAND_TELEMETRY_SCHEMA_ID,
    command: value.command,
    changeRef: value.changeRef,
    step: value.step,
    phase: value.phase,
    recordedAt: value.recordedAt,
    totalMs,
    parts,
    bounds: { ...STEP_DONE_PART_BOUNDS_MS, totalMs: STEP_DONE_TOTAL_BOUND_MS },
    breaches: [...breaches],
  };
};

const rootIsDirectory = (stateRoot: string): boolean => {
  try {
    return existsSync(stateRoot) && statSync(stateRoot).isDirectory();
  } catch {
    return false;
  }
};

/** Open the host-local command telemetry store over one project state root. */
export const createNodeCommandTelemetryStore = (
  stateRoot: string,
  changeRef?: string,
): CommandTelemetryStore => {
  const path = commandTelemetryFilePath(stateRoot, changeRef);
  const directory = commandTelemetryDirectory(stateRoot, changeRef);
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
          code: "command.telemetry.invalid",
          path,
          detail: "the command telemetry record is malformed or inconsistent",
        };
      }
      try {
        mkdirSync(directory, { recursive: true, mode: DIRECTORY_MODE });
        appendFileSync(path, `${JSON.stringify(parsed)}\n`, {
          encoding: "utf8",
          mode: FILE_MODE,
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
            const record = parseRecord(value);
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
