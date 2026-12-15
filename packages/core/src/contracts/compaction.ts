/**
 * The lifecycle-aware soft context-compaction seam (GH-532; AC-01..AC-04).
 *
 * Runtime-neutral by construction: types plus `as const` data only. Usage
 * observation and compaction invocation are two separate injected seams: an
 * observation-only `CompactionUsageObserver` and an invocation-only
 * `CompactionPort`. No harness operation, lifecycle capability, gap reason or
 * session member is added here.
 */
import type { ConfigFailure } from "./config.js";
import type { Result } from "./index.js";

/** The closed lifecycle boundaries a compaction policy may evaluate. */
export const COMPACTION_BOUNDARY_REASONS = [
  "phase-boundary",
  "workflow-boundary",
  "review-boundary",
] as const;

/** One qualifying boundary reason. */
export type CompactionBoundaryReason = (typeof COMPACTION_BOUNDARY_REASONS)[number];

/** The closed telemetry outcomes of a triggered boundary. */
export const COMPACTION_TELEMETRY_OUTCOMES = ["directive", "port-invoked"] as const;

/** One telemetry outcome. */
export type CompactionTelemetryOutcome = (typeof COMPACTION_TELEMETRY_OUTCOMES)[number];

/** The host-local compaction telemetry schema identifier. */
export const COMPACTION_TELEMETRY_SCHEMA_ID = "delivery.compaction.telemetry.v1" as const;

/** The host-local telemetry directory name under the state root. */
export const COMPACTION_TELEMETRY_DIRECTORY = "compaction-telemetry" as const;

/** The host-local telemetry JSONL file name. */
export const COMPACTION_TELEMETRY_FILE = "compaction-telemetry.jsonl" as const;

/** The bounded aggregate record byte cap. */
export const COMPACTION_TELEMETRY_MAX_BYTES = 4096 as const;

/** The mode of the host-local telemetry directory. */
export const COMPACTION_TELEMETRY_DIRECTORY_MODE = 0o700 as const;

/** The mode of the host-local telemetry file. */
export const COMPACTION_TELEMETRY_FILE_MODE = 0o600 as const;

/** The maximum length of one telemetry scope string. */
export const COMPACTION_SCOPE_FIELD_MAX_CHARS = 128 as const;

/** The closed reasons an observation may be absent. */
export const COMPACTION_USAGE_ABSENCE_REASONS = [
  "observer-absent",
  "unsupported",
  "unavailable",
  "failed",
] as const;

/** One absence reason. */
export type CompactionUsageAbsenceReason = (typeof COMPACTION_USAGE_ABSENCE_REASONS)[number];

/** The scope a policy resolves for one boundary. */
export type CompactionScope = {
  readonly role?: string;
  readonly profile?: string;
  readonly model?: string;
};

/** The optional profile/model seam scope a boundary supplies. */
export type CompactionSeamScope = {
  readonly profile?: string;
  readonly model?: string;
};

/** The resolved policy fields the pure policy evaluator reads. */
export type CompactionBoundarySettings = {
  readonly phase: boolean;
  readonly workflow: boolean;
  readonly review: boolean;
};

/** The minimal resolved policy shape a boundary seam resolves. */
export type CompactionPolicySettings = {
  readonly enabled: boolean;
  readonly softLimitTokens: number;
  readonly boundaries: CompactionBoundarySettings;
};

/** The typed policy read a seam's resolver returns. */
export type CompactionPolicyRead = Result<CompactionPolicySettings, ConfigFailure>;

/** The input one usage observation receives. */
export type CompactionUsageInput = {
  readonly changeRef: string;
  readonly boundary: CompactionBoundaryReason;
  readonly scope: CompactionScope;
  readonly softLimitTokens: number;
};

/** One usage observation: either a finite non-negative integer count or absent. */
export type CompactionUsageObservation =
  | { readonly observed: true; readonly currentTokens: number }
  | { readonly observed: false; readonly reason?: CompactionUsageAbsenceReason };

/** The observation-only usage observer. */
export type CompactionUsageObserver =
  | ((
      input: CompactionUsageInput,
    ) => CompactionUsageObservation | Promise<CompactionUsageObservation>)
  | {
      readonly observe: (
        input: CompactionUsageInput,
      ) => CompactionUsageObservation | Promise<CompactionUsageObservation>;
    };

/** The invocation input one attached compaction port receives. */
export type CompactionPortInvocation = {
  readonly changeRef: string;
  readonly boundary: CompactionBoundaryReason;
  readonly currentTokens: number;
  readonly softLimit: number;
  readonly scope: CompactionScope;
};

/** The invocation-only compaction port. */
export type CompactionPort =
  | ((input: CompactionPortInvocation) => unknown)
  | {
      readonly invoke: (input: CompactionPortInvocation) => unknown;
    };

/** The structured directive a triggered boundary returns when no port is attached. */
export type CompactionDirective = {
  readonly recommended: true;
  readonly reason: CompactionBoundaryReason;
  readonly currentTokens: number;
  readonly softLimit: number;
};

/** One aggregate-only trigger telemetry record. */
export type CompactionTelemetryRecord = {
  readonly schemaVersion: typeof COMPACTION_TELEMETRY_SCHEMA_ID;
  readonly changeRef: string;
  readonly reason: CompactionBoundaryReason;
  readonly outcome: CompactionTelemetryOutcome;
  readonly currentTokens: number;
  readonly softLimit: number;
  readonly role?: string;
  readonly profile?: string;
  readonly model?: string;
  readonly occurredAt: string;
};

/** One telemetry append outcome; a refusal never gates the command. */
export type CompactionTelemetryAppend =
  | { readonly ok: true; readonly path?: string }
  | {
      readonly ok: false;
      readonly code: string;
      readonly path?: string;
      readonly detail: string;
    };

/** The trigger-only host-local telemetry sink. */
export type CompactionTelemetrySink =
  | ((record: CompactionTelemetryRecord) => CompactionTelemetryAppend | void | Promise<unknown>)
  | {
      readonly append: (
        record: CompactionTelemetryRecord,
      ) => CompactionTelemetryAppend | void | Promise<unknown>;
    };

/** The optional boundary seam each command runtime accepts; absence preserves base behavior. */
export type CompactionBoundarySeam = {
  readonly resolvePolicy: (scope: CompactionScope) => CompactionPolicyRead;
  readonly scope?: CompactionSeamScope;
  readonly observeUsage?: CompactionUsageObserver;
  readonly port?: CompactionPort;
  readonly telemetry?: CompactionTelemetrySink;
};
