/**
 * The pure lifecycle-aware soft context-compaction policy (GH-532; API-3,
 * AC-01..AC-04).
 *
 * Pure by construction: resolved policy in, boundary scope and usage
 * observation in, decision and bounded aggregate telemetry record out. No I/O,
 * clock, environment, randomness or ambient state lives here.
 */
import {
  COMPACTION_SCOPE_FIELD_MAX_CHARS,
  COMPACTION_TELEMETRY_SCHEMA_ID,
  type CompactionBoundaryReason,
  type CompactionDirective,
  type CompactionPolicySettings,
  type CompactionPortInvocation,
  type CompactionScope,
  type CompactionTelemetryOutcome,
  type CompactionTelemetryRecord,
  type CompactionUsageObservation,
} from "#contracts";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const boundaryEnabled = (
  policy: CompactionPolicySettings,
  boundary: CompactionBoundaryReason,
): boolean => {
  switch (boundary) {
    case "phase-boundary":
      return policy.boundaries.phase;
    case "workflow-boundary":
      return policy.boundaries.workflow;
    case "review-boundary":
      return policy.boundaries.review;
  }
};

/** Whether a resolved policy is enabled and active for one boundary. */
export const isCompactionPolicyActive = (
  policy: CompactionPolicySettings,
  boundary: CompactionBoundaryReason,
): boolean => {
  if (!policy.enabled) return false;
  if (
    typeof policy.softLimitTokens !== "number" ||
    !Number.isFinite(policy.softLimitTokens) ||
    !Number.isInteger(policy.softLimitTokens) ||
    policy.softLimitTokens <= 0
  ) {
    return false;
  }
  return boundaryEnabled(policy, boundary);
};

/**
 * Normalize one observation from the injected observer: only a finite
 * non-negative integer count is observed; anything else fabricates no count.
 */
export const normalizeCompactionUsageObservation = (
  value: unknown,
): CompactionUsageObservation => {
  if (!isRecord(value) || value.observed !== true) return { observed: false };
  const tokens = value.currentTokens;
  if (
    typeof tokens !== "number" ||
    !Number.isFinite(tokens) ||
    !Number.isInteger(tokens) ||
    tokens < 0
  ) {
    return { observed: false };
  }
  return { observed: true, currentTokens: tokens };
};

/** One pure policy evaluation input. */
export type CompactionEvaluationInput = {
  readonly changeRef: string;
  readonly policy: CompactionPolicySettings;
  readonly boundary: CompactionBoundaryReason;
  readonly scope: CompactionScope;
  readonly observation?: CompactionUsageObservation;
  readonly portAttached: boolean;
};

/** One pure policy evaluation decision. */
export type CompactionEvaluation =
  | { readonly triggered: false }
  | {
      readonly triggered: true;
      readonly outcome: "directive";
      readonly directive: CompactionDirective;
      readonly currentTokens: number;
      readonly softLimit: number;
    }
  | {
      readonly triggered: true;
      readonly outcome: "port-invoked";
      readonly invocation: CompactionPortInvocation;
      readonly currentTokens: number;
      readonly softLimit: number;
    };

/**
 * Evaluate a resolved policy against one boundary, its scope and an optional
 * observation. Below threshold, disabled, opted-out, unobserved or invalid
 * observations trigger nothing; only a trigger produces a directive or port
 * invocation.
 */
export const evaluateCompactionPolicy = (
  input: CompactionEvaluationInput,
): CompactionEvaluation => {
  const { changeRef, policy, boundary, scope, observation, portAttached } = input;
  if (!isCompactionPolicyActive(policy, boundary)) return { triggered: false };
  if (observation === undefined || !observation.observed) return { triggered: false };
  const currentTokens = observation.currentTokens;
  if (
    typeof currentTokens !== "number" ||
    !Number.isFinite(currentTokens) ||
    !Number.isInteger(currentTokens) ||
    currentTokens < 0 ||
    currentTokens < policy.softLimitTokens
  ) {
    return { triggered: false };
  }
  const softLimit = policy.softLimitTokens;
  if (portAttached) {
    return {
      triggered: true,
      outcome: "port-invoked",
      currentTokens,
      softLimit,
      invocation: {
        changeRef,
        boundary,
        currentTokens,
        softLimit,
        scope,
      },
    };
  }
  return {
    triggered: true,
    outcome: "directive",
    currentTokens,
    softLimit,
    directive: {
      recommended: true,
      reason: boundary,
      currentTokens,
      softLimit,
    },
  };
};

const boundScopeField = (value: unknown): string | undefined =>
  typeof value === "string" && value.length > 0
    ? value.slice(0, COMPACTION_SCOPE_FIELD_MAX_CHARS)
    : undefined;

/** The input one trigger-only telemetry record is built from. */
export type CompactionTelemetryRecordInput = {
  readonly changeRef: string;
  readonly reason: CompactionBoundaryReason;
  readonly outcome: CompactionTelemetryOutcome;
  readonly currentTokens: number;
  readonly softLimit: number;
  readonly scope?: CompactionScope;
  readonly occurredAt: string;
};

/**
 * Build one bounded aggregate-only telemetry record from trigger facts. The
 * caller invokes it only on a triggered boundary; no prompt, transcript, diff,
 * tool output or credential can enter the record.
 */
export const buildCompactionTelemetryRecord = (
  input: CompactionTelemetryRecordInput,
): CompactionTelemetryRecord => {
  const role = boundScopeField(input.scope?.role);
  const profile = boundScopeField(input.scope?.profile);
  const model = boundScopeField(input.scope?.model);
  return {
    schemaVersion: COMPACTION_TELEMETRY_SCHEMA_ID,
    changeRef: input.changeRef,
    reason: input.reason,
    outcome: input.outcome,
    currentTokens: input.currentTokens,
    softLimit: input.softLimit,
    ...(role === undefined ? {} : { role }),
    ...(profile === undefined ? {} : { profile }),
    ...(model === undefined ? {} : { model }),
    occurredAt: input.occurredAt,
  };
};
