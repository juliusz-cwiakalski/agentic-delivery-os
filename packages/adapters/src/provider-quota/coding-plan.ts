/**
 * Coding-plan subscription watch mapping (GH-234 F-5, DM-9; GH-419 F-2, F-3,
 * F-8).
 *
 * Reads the documented live envelope (`code`, `success`, `data.limits[]`) with
 * the same gate, limit normalization, and `TOKENS_LIMIT` exhaustion rule as the
 * delivered `provider quota` path. Every limit is carried as evidence;
 * `TIME_LIMIT` never parks. A crossed token limit parks at the earliest strictly
 * future reset, an all-past crossed set with valid resets clears, and a mixed
 * past/absent crossed set fails `provider.quota.reset_missing`. A present
 * non-null non-numeric reset is malformed regardless of threshold. Pure: no
 * runtime API, no credential value, and no raw body survives.
 */
import type { ProviderWatchNormalization, QuotaLimit } from "@delivery-os/core/contracts";
import { boundObservedFields, CODING_PLAN_DOCUMENTED_FIELDS } from "./evidence.js";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const failed = (
  errorCode: string,
  announcementCode: string,
  failureClass: string,
  httpStatus: number,
  observedFields?: readonly string[],
): ProviderWatchNormalization => ({
  status: "failed",
  errorCode,
  announcementCode,
  failureClass,
  httpStatus,
  ...(observedFields === undefined ? {} : { observedFields }),
});

const httpFailure = (status: number): ProviderWatchNormalization | undefined => {
  if (status === 401 || status === 403) {
    return failed(
      "provider.auth.rejected",
      "provider.quota.auth_rejected",
      `http_${status}`,
      status,
    );
  }
  if (status < 200 || status >= 300) {
    return failed("provider.outage", "provider.quota.http_error", `http_${status}`, status);
  }
  return undefined;
};

export type CodingPlanWatchInput = {
  readonly status: number;
  readonly bodyText: string;
  readonly nowMs: number;
  readonly thresholdPercent?: number;
};

export const normalizeCodingPlanWindows = (
  input: CodingPlanWatchInput,
): ProviderWatchNormalization => {
  const http = httpFailure(input.status);
  if (http !== undefined) return http;
  let parsed: unknown;
  try {
    parsed = JSON.parse(input.bodyText);
  } catch {
    return failed("provider.outage", "provider.quota.malformed", "malformed_json", input.status);
  }
  if (!isRecord(parsed)) {
    return failed("provider.outage", "provider.quota.malformed", "invalid_envelope", input.status);
  }
  const observedFields = boundObservedFields(parsed, CODING_PLAN_DOCUMENTED_FIELDS);
  const malformed = (failureClass: string): ProviderWatchNormalization =>
    failed(
      "provider.outage",
      "provider.quota.malformed",
      failureClass,
      input.status,
      observedFields,
    );
  // A body whose documented paths are all absent is the unknown shape, not an
  // invalid envelope: the operator must see a shape change, not a gate verdict.
  if (observedFields.length === 0) return malformed("unknown_shape");
  if (parsed.code !== 200 || parsed.success !== true) return malformed("invalid_envelope");
  const data = parsed.data;
  // A missing or mistyped `data.limits` is the unknown shape too: the required
  // read field is absent or of the wrong type (a rename lands here).
  if (!isRecord(data) || !Array.isArray(data.limits)) return malformed("unknown_shape");
  const limits: QuotaLimit[] = [];
  for (const entry of data.limits) {
    if (!isRecord(entry)) return malformed("limit_shape_invalid");
    const type = entry.type;
    const percentage = entry.percentage;
    if (typeof type !== "string") return malformed("limit_shape_invalid");
    if (typeof percentage !== "number" || !Number.isInteger(percentage) || percentage < 0) {
      return malformed("limit_shape_invalid");
    }
    const reset = entry.nextResetTime;
    if (reset !== undefined && reset !== null) {
      if (typeof reset !== "number" || !Number.isFinite(reset)) {
        return malformed("reset_shape_invalid");
      }
      limits.push({ type, percentage, resetEpochMs: reset });
      continue;
    }
    limits.push({ type, percentage });
  }
  const tokenLimits = limits.filter((limit) => limit.type === "TOKENS_LIMIT");
  const countLimits = limits.filter((limit) => limit.type === "TIME_LIMIT");
  const snapshot = {
    mapping: "coding-plan-windows" as const,
    limits,
    sourceSummary: `${limits.length} limits: ${tokenLimits.length} token, ${countLimits.length} count`,
  };
  const threshold = input.thresholdPercent ?? 100;
  const crossed = tokenLimits.filter((limit) => limit.percentage >= threshold);
  if (crossed.length === 0) return { status: "clear", snapshot };
  const futureResets = crossed
    .map((limit) => limit.resetEpochMs)
    .filter(
      (reset): reset is number =>
        reset !== undefined && Number.isFinite(reset) && reset > input.nowMs,
    );
  if (futureResets.length > 0) {
    const reset = Math.min(...futureResets);
    return {
      status: "parked",
      snapshot,
      cause: "quota-exhausted",
      condition: "quota-exhausted",
      waitSeconds: Math.ceil((reset - input.nowMs) / 1_000),
      expiresAtMs: reset,
    };
  }
  // No future reset: clear only when every crossed limit carries a valid reset;
  // a mixed past/absent crossed set is indeterminate and never clear.
  const everyCrossedHasReset = crossed.every((limit) => limit.resetEpochMs !== undefined);
  if (everyCrossedHasReset) return { status: "clear", snapshot };
  return failed(
    "provider.quota.exceeded",
    "provider.quota.reset_missing",
    "reset_missing",
    input.status,
  );
};
