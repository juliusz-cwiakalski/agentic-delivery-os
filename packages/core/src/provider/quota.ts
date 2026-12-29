/**
 * Quota snapshot normalization and legacy-parity evaluation (GH-182 F-4, DM-9).
 *
 * Pure: the transport envelope is untrusted text; only a normalized snapshot
 * (limits, integer percentages, optional reset epochs) survives. Every
 * indeterminate class fails loud with a classified identity and announcement
 * code; no raw body is retained or returned.
 */
import type {
  AnnouncementCode,
  CredentialPort,
  CredentialReference,
  EffectivePeakPolicy,
  ProviderAnnouncementRecord,
  ProviderClock,
  ProviderConditionKind,
  ProviderConfiguration,
  ProviderErrorCode,
  ProviderObservationCondition,
  ProviderObservationRecord,
  ProviderParkEvidence,
  ProviderParkRecord,
  ProviderProfileConfiguration,
  ProviderProfilePeakRules,
  ProviderWatchConditionView,
  ProviderWatchMappingPort,
  ProviderWatchNormalization,
  ProviderWatchTarget,
  ProviderZoneFacts,
  QuotaEvaluation,
  QuotaLimit,
  QuotaSnapshot,
  QuotaTransport,
  QuotaTransportResult,
  StateResult,
  StateStorePort,
} from "#contracts";
import { PROVIDER_QUOTA_DEFAULTS } from "#contracts";
import { createParkAnnouncement } from "./announcements.js";
import {
  createParkRecord,
  createProviderObservationRecord,
  foldParks,
  formatUtcIso,
  persistProviderObservation,
  persistProviderResolution,
  providerObservationRecordKey,
  providerParkName,
  providerProjectionSamplesFromHistory,
  readProviderLedger,
  readProviderObservation,
  readProviderObservationHistory,
} from "./parks.js";
import { effectiveProjectionRulesOf, integrateProjectionMultiplierSeconds } from "./peak-rules.js";

export type QuotaNormalizationFailure = {
  readonly errorCode: ProviderErrorCode;
  readonly announcementCode: AnnouncementCode;
  readonly failureClass: string;
  readonly httpStatus: number;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const failed = (
  errorCode: ProviderErrorCode,
  announcementCode: AnnouncementCode,
  failureClass: string,
  httpStatus: number,
): QuotaNormalizationFailure => ({ errorCode, announcementCode, failureClass, httpStatus });

/** Classify transport/HTTP failures before parsing (Appendix C). */
export const classifyQuotaTransport = (
  result: QuotaTransportResult,
): QuotaNormalizationFailure | undefined => {
  if (result.status === 401 || result.status === 403) {
    return failed(
      "provider.auth.rejected",
      "provider.quota.auth_rejected",
      `http_${result.status}`,
      result.status,
    );
  }
  if (result.status < 200 || result.status >= 300) {
    return failed(
      "provider.outage",
      "provider.quota.http_error",
      `http_${result.status}`,
      result.status,
    );
  }
  return undefined;
};

/** Normalize a sanitized envelope body into a secret-free snapshot (DM-9). */
export const normalizeQuotaEnvelopeResult = (
  result: QuotaTransportResult,
): QuotaSnapshot | QuotaNormalizationFailure => {
  const transport = classifyQuotaTransport(result);
  if (transport !== undefined) return transport;
  let parsed: unknown;
  try {
    parsed = JSON.parse(result.bodyText);
  } catch {
    return failed("provider.outage", "provider.quota.malformed", "malformed_json", result.status);
  }
  if (!isRecord(parsed)) {
    return failed("provider.outage", "provider.quota.malformed", "invalid_envelope", result.status);
  }
  if (parsed.code !== 200 || parsed.success !== true) {
    return failed("provider.outage", "provider.quota.malformed", "invalid_envelope", result.status);
  }
  const data = parsed.data;
  if (!isRecord(data) || !Array.isArray(data.limits)) {
    return failed("provider.outage", "provider.quota.malformed", "limits_absent", result.status);
  }
  const limits: QuotaLimit[] = [];
  for (const entry of data.limits) {
    if (!isRecord(entry)) {
      return failed(
        "provider.outage",
        "provider.quota.malformed",
        "limits_nonarray",
        result.status,
      );
    }
    const type = entry.type;
    const percentage = entry.percentage;
    if (typeof type !== "string") {
      return failed(
        "provider.outage",
        "provider.quota.malformed",
        "limits_nonarray",
        result.status,
      );
    }
    if (typeof percentage !== "number" || !Number.isInteger(percentage) || percentage < 0) {
      return failed(
        "provider.outage",
        "provider.quota.malformed",
        "pct_non_numeric",
        result.status,
      );
    }
    const reset = entry.nextResetTime;
    if (reset !== undefined && reset !== null) {
      if (typeof reset !== "number" || !Number.isFinite(reset)) {
        return failed(
          "provider.outage",
          "provider.quota.malformed",
          "reset_malformed",
          result.status,
        );
      }
    }
    const resetEpochMs = typeof reset === "number" && Number.isFinite(reset) ? reset : undefined;
    limits.push({
      type,
      percentage,
      ...(resetEpochMs === undefined ? {} : { resetEpochMs }),
    });
  }
  return { limits };
};

/** The declared watch policy defaults (GH-420, DEC-01): applied policy-side. */
export const PROVIDER_WATCH_DEFAULT_HEADROOM_PERCENT = 80 as const;
export const PROVIDER_WATCH_DEFAULT_EXPIRE_PERCENT = 50 as const;
export const PROVIDER_WATCH_DEFAULT_BURN_WINDOW_SECONDS = 3600 as const;

/** One historical observation sample for burn-rate computation (GH-420). */
export type QuotaProjectionSample = {
  readonly observedAtMs: number;
  readonly limits: readonly QuotaLimit[];
};

export type QuotaProjectionVerdict = "will-exhaust" | "will-expire" | "clear";

/** One token limit's projection to its reset (GH-420, API-03). */
export type QuotaLimitProjection = {
  readonly type: string;
  readonly percentage: number;
  readonly resetEpochMs?: number;
  readonly retainedSampleCount: number;
  readonly burnRate: number;
  readonly projectedAtReset: number;
  readonly verdict: QuotaProjectionVerdict;
  readonly reason: string;
};

/** Input to the pure per-limit projection (GH-420, API-03). */
export type QuotaProjectionInput = {
  readonly observation: QuotaSnapshot;
  readonly samples?: readonly QuotaProjectionSample[];
  readonly nowMs: number;
  readonly headroomPercent?: number;
  readonly expirePercent?: number;
  readonly burnWindowSeconds?: number;
  readonly projectionRules?: ProviderProfilePeakRules;
  readonly projectionPolicy?: EffectivePeakPolicy;
  readonly zoneFacts?: (zone: string) => ProviderZoneFacts | undefined;
};

/** Optional headroom/projection policy applied during snapshot evaluation (GH-420). */
export type QuotaHeadroomPolicy = {
  readonly headroomPercent?: number;
  readonly expirePercent?: number;
  readonly burnWindowSeconds?: number;
  readonly samples?: readonly QuotaProjectionSample[];
  readonly projectionRules?: ProviderProfilePeakRules;
  readonly projectionPolicy?: EffectivePeakPolicy;
  readonly zoneFacts?: (zone: string) => ProviderZoneFacts | undefined;
};

const projectionPercentText = (value: number): string => String(Math.round(value * 100) / 100);

const retainedSamplesForLimit = (
  limit: QuotaLimit,
  samples: readonly QuotaProjectionSample[],
  nowMs: number,
  burnWindowSeconds: number,
): readonly { readonly observedAtMs: number; readonly percentage: number }[] => {
  const all: { readonly observedAtMs: number; readonly percentage: number }[] = [];
  const windowStartMs = nowMs - burnWindowSeconds * 1_000;
  for (const sample of samples) {
    if (sample.observedAtMs < windowStartMs || sample.observedAtMs >= nowMs) continue;
    for (const sampleLimit of sample.limits) {
      if (sampleLimit.type !== limit.type) continue;
      if (sampleLimit.resetEpochMs !== limit.resetEpochMs) continue;
      all.push({ observedAtMs: sample.observedAtMs, percentage: sampleLimit.percentage });
    }
  }
  all.push({ observedAtMs: nowMs, percentage: limit.percentage });
  return all.sort((left, right) => left.observedAtMs - right.observedAtMs);
};

const burnRateOfSamples = (
  samples: readonly { readonly observedAtMs: number; readonly percentage: number }[],
): number => {
  const oldest = samples[0];
  const newest = samples[samples.length - 1];
  if (samples.length < 2 || oldest === undefined || newest === undefined) return 0;
  const elapsedSeconds = (newest.observedAtMs - oldest.observedAtMs) / 1_000;
  const delta = newest.percentage - oldest.percentage;
  if (!(elapsedSeconds > 0) || !(delta > 0)) return 0;
  return delta / elapsedSeconds;
};

/**
 * Pure per-TOKENS_LIMIT projection to each limit's reset (GH-420, DEC-03):
 * burn rate over samples within burnWindowSeconds sharing the latest reset,
 * projected = used + burnRate x integral of the projection multiplier schedule.
 */
export const projectQuotaLimits = (
  input: QuotaProjectionInput,
): readonly QuotaLimitProjection[] => {
  const headroomPercent = input.headroomPercent ?? PROVIDER_WATCH_DEFAULT_HEADROOM_PERCENT;
  const expirePercent = input.expirePercent ?? PROVIDER_WATCH_DEFAULT_EXPIRE_PERCENT;
  const burnWindowSeconds = input.burnWindowSeconds ?? PROVIDER_WATCH_DEFAULT_BURN_WINDOW_SECONDS;
  const rules = input.projectionRules ?? effectiveProjectionRulesOf(input.projectionPolicy);
  const samples = input.samples ?? [];
  const projections: QuotaLimitProjection[] = [];
  for (const limit of input.observation.limits) {
    if (limit.type !== "TOKENS_LIMIT") continue;
    const retained = retainedSamplesForLimit(limit, samples, input.nowMs, burnWindowSeconds);
    const burnRate = burnRateOfSamples(retained);
    const reset = limit.resetEpochMs;
    const finiteReset = reset !== undefined && Number.isFinite(reset);
    const futureReset = finiteReset && reset !== undefined && reset > input.nowMs;
    const integralSeconds =
      futureReset && reset !== undefined
        ? integrateProjectionMultiplierSeconds({
            fromMs: input.nowMs,
            toMs: reset,
            ...(rules === undefined ? {} : { rules }),
            ...(input.zoneFacts === undefined ? {} : { zoneFacts: input.zoneFacts }),
          })
        : 0;
    const projectedAtReset = limit.percentage + burnRate * integralSeconds;
    const verdict: QuotaProjectionVerdict =
      projectedAtReset >= headroomPercent
        ? "will-exhaust"
        : projectedAtReset < expirePercent
          ? "will-expire"
          : "clear";
    const projectedText = projectionPercentText(projectedAtReset);
    const reason =
      verdict === "will-exhaust"
        ? `projected ${projectedText}% at reset reaches headroomPercent ${headroomPercent}%`
        : verdict === "will-expire"
          ? `projected ${projectedText}% at reset is below expirePercent ${expirePercent}%; headroom relaxed to exhaustion threshold 100% until reset`
          : `projected ${projectedText}% at reset is between expirePercent ${expirePercent}% and headroomPercent ${headroomPercent}%`;
    projections.push({
      type: limit.type,
      percentage: limit.percentage,
      ...(finiteReset && reset !== undefined ? { resetEpochMs: reset } : {}),
      retainedSampleCount: retained.length,
      burnRate,
      projectedAtReset,
      verdict,
      reason,
    });
  }
  return projections;
};

const resetMissingFailure = (
  limitType: string | undefined,
  limitPercentage: number | undefined,
): QuotaEvaluation => ({
  status: "failed",
  errorCode: "provider.quota.exceeded",
  announcementCode: "provider.quota.reset_missing",
  failureClass: "reset_missing",
  httpStatus: 200,
  evidence: {
    conditionKinds: ["quota-headroom"],
    ...(limitType === undefined ? {} : { limitType }),
    ...(limitPercentage === undefined ? {} : { limitPercentage }),
  },
});

/** Evaluate a normalized snapshot against the configured threshold (DM-9; GH-420 adds headroom). */
export const evaluateQuotaSnapshot = (
  snapshot: QuotaSnapshot,
  thresholdPercent: number,
  nowMs: number,
  policy?: QuotaHeadroomPolicy,
): QuotaEvaluation => {
  const tokens = snapshot.limits.filter((limit) => limit.type === "TOKENS_LIMIT");
  const exhausted = tokens.filter((limit) => limit.percentage >= thresholdPercent);
  if (exhausted.length > 0) {
    const futureResets = exhausted
      .map((limit) => limit.resetEpochMs)
      .filter(
        (reset): reset is number => reset !== undefined && Number.isFinite(reset) && reset > nowMs,
      );
    if (futureResets.length > 0) {
      const reset = Math.min(...futureResets);
      const waitSeconds = Math.ceil((reset - nowMs) / 1_000);
      const evidence: ProviderParkEvidence = {
        conditionKinds: ["quota-exhausted"],
        waitSeconds,
        resetEpochMs: reset,
      };
      return {
        status: "parked",
        waitSeconds,
        expiresAtMs: reset,
        snapshot,
        evidence,
      };
    }
    // A past reset clamps to zero only when the exhausted limits' only reset
    // evidence is past and no exhausted limit lacks a valid reset (DM-9). A
    // mixed past/absent case is indeterminate: never treat it as clear.
    const everyLimitHasReset = exhausted.every((limit) => {
      const reset = limit.resetEpochMs;
      return reset !== undefined && Number.isFinite(reset);
    });
    if (!everyLimitHasReset) {
      return {
        status: "failed",
        errorCode: "provider.quota.exceeded",
        announcementCode: "provider.quota.reset_missing",
        failureClass: "reset_missing",
        httpStatus: 200,
      };
    }
  }
  if (policy === undefined) return { status: "clear", snapshot };
  const headroomPercent = policy.headroomPercent ?? PROVIDER_WATCH_DEFAULT_HEADROOM_PERCENT;
  const expirePercent = policy.expirePercent ?? PROVIDER_WATCH_DEFAULT_EXPIRE_PERCENT;
  const burnWindowSeconds = policy.burnWindowSeconds ?? PROVIDER_WATCH_DEFAULT_BURN_WINDOW_SECONDS;
  const projections = projectQuotaLimits({
    observation: snapshot,
    nowMs,
    headroomPercent,
    expirePercent,
    burnWindowSeconds,
    ...(policy.samples === undefined ? {} : { samples: policy.samples }),
    ...(policy.projectionRules === undefined ? {} : { projectionRules: policy.projectionRules }),
    ...(policy.projectionPolicy === undefined ? {} : { projectionPolicy: policy.projectionPolicy }),
    ...(policy.zoneFacts === undefined ? {} : { zoneFacts: policy.zoneFacts }),
  });
  let latestReset: number | undefined;
  let governing: QuotaLimit | undefined;
  for (let index = 0; index < tokens.length; index += 1) {
    const limit = tokens[index];
    const projection = projections[index];
    if (limit === undefined || projection === undefined) continue;
    if (limit.percentage >= thresholdPercent) continue;
    if (projection.verdict === "will-expire") continue;
    const crossed = limit.percentage >= headroomPercent || projection.verdict === "will-exhaust";
    if (!crossed) continue;
    const reset = limit.resetEpochMs;
    if (reset === undefined || !Number.isFinite(reset) || reset <= nowMs) {
      return resetMissingFailure(limit.type, limit.percentage);
    }
    if (latestReset === undefined || reset > latestReset) {
      latestReset = reset;
      governing = limit;
    }
  }
  if (latestReset === undefined) return { status: "clear", snapshot };
  const waitSeconds = Math.ceil((latestReset - nowMs) / 1_000);
  const evidence: ProviderParkEvidence = {
    conditionKinds: ["quota-headroom"],
    waitSeconds,
    resetEpochMs: latestReset,
    ...(governing === undefined
      ? {}
      : { limitType: governing.type, limitPercentage: governing.percentage }),
  };
  return {
    status: "parked",
    waitSeconds,
    expiresAtMs: latestReset,
    snapshot,
    evidence,
  };
};

/** Normalize and evaluate one sanitized transport envelope. */
export const evaluateQuotaResponse = (
  result: QuotaTransportResult,
  thresholdPercent: number,
  nowMs: number,
  policy?: QuotaHeadroomPolicy,
): QuotaEvaluation => {
  const normalized = normalizeQuotaEnvelopeResult(result);
  if ("limits" in normalized) {
    return policy === undefined
      ? evaluateQuotaSnapshot(normalized, thresholdPercent, nowMs)
      : evaluateQuotaSnapshot(normalized, thresholdPercent, nowMs, policy);
  }
  return {
    status: "failed",
    errorCode: normalized.errorCode,
    announcementCode: normalized.announcementCode,
    failureClass: normalized.failureClass,
    httpStatus: normalized.httpStatus,
  };
};

/* ------------------------------------------------------------------------- *
 * GH-234 — read-only watch condition view (F-5, DM-9, AC-F9-7).
 *
 * Authorization resolves only through the credential port; the material is
 * handed once to the transport and never cached or returned. The read path
 * performs zero state writes: no store is accepted.
 * ------------------------------------------------------------------------- */

export type ProviderWatchStatusRuntime = {
  readonly clock: ProviderClock;
  readonly credentialPort: CredentialPort;
  readonly transport: QuotaTransport;
  readonly mappings: ProviderWatchMappingPort;
};

export type ProviderWatchStatusInput = {
  readonly targets: Readonly<Record<string, ProviderWatchTarget>>;
  readonly credentials: ProviderConfiguration["credentials"];
  readonly providerName?: string;
  /**
   * The observation instant the readings stand for (GH-350 F-7). Absent means
   * the read instant, which is what the live composition supplies.
   */
  readonly observedAtMs?: number;
};

export type ProviderWatchStatusResult =
  | { readonly ok: true; readonly providers: readonly ProviderWatchConditionView[] }
  | { readonly ok: false; readonly code: string; readonly summary: string };

export type ProviderWatchStatusReader = {
  readonly status: (input: ProviderWatchStatusInput) => Promise<ProviderWatchStatusResult>;
};

/** The declared default observation bound, applied policy-side (GH-350 F-7). */
export const PROVIDER_WATCH_DEFAULT_MAX_AGE_SECONDS = 900 as const;

/**
 * The one freshness predicate's age input (GH-350 F-7, DM-8): whole seconds
 * between the injected clock and the supplied observation instant, floored and
 * clamped at zero so an observation from the future is fresh rather than
 * negative.
 */
export const watchObservationAgeSeconds = (input: {
  readonly nowMs: number;
  readonly observedAtMs: number;
}): number => Math.max(0, Math.floor((input.nowMs - input.observedAtMs) / 1_000));

/** Stale exactly at the bound: the first stale value is `maxAgeSeconds`. */
export const isWatchObservationStale = (input: {
  readonly ageSeconds: number;
  readonly maxAgeSeconds: number;
}): boolean => input.ageSeconds >= input.maxAgeSeconds;

/**
 * Validity-aware reuse predicate for a persisted provider observation (GH-420
 * API-04, DEC-05): a record is reusable only while ageSeconds < maxAgeSeconds
 * AND its condition is still valid — clear/floor failures reuse to maxAge,
 * provider-outage reuses to the 300s park TTL, credential failures to the 900s
 * park TTL, and a parked quota token-limit only before its governing reset
 * (reset_missing is never reusable).
 */
export const isProviderObservationReusable = (input: {
  readonly record: ProviderObservationRecord;
  readonly nowMs: number;
  readonly maxAgeSeconds?: number;
  readonly headroomPercent?: number;
  readonly thresholdPercent?: number;
}): boolean => {
  const maxAgeSeconds = input.maxAgeSeconds ?? PROVIDER_WATCH_DEFAULT_MAX_AGE_SECONDS;
  const ageSeconds = watchObservationAgeSeconds({
    nowMs: input.nowMs,
    observedAtMs: input.record.observedAtMs,
  });
  if (isWatchObservationStale({ ageSeconds, maxAgeSeconds })) return false;
  const record = input.record;
  if (record.condition === "clear") return true;
  const failureClass = record.failureClass ?? "";
  const floorFailure =
    failureClass.startsWith("below-floor") ||
    failureClass.startsWith("account-unavailable") ||
    (record.condition === "quota-exhausted" &&
      record.balance !== undefined &&
      record.floor !== undefined);
  if (floorFailure) return true;
  if (record.condition === "provider-outage") {
    return ageSeconds < PROVIDER_QUOTA_DEFAULTS.outageParkTtlSeconds;
  }
  if (record.condition === "credential-missing" || record.condition === "credential-rejected") {
    return ageSeconds < PROVIDER_QUOTA_DEFAULTS.credentialParkTtlSeconds;
  }
  if (record.condition === "quota-headroom" || record.condition === "quota-exhausted") {
    if (record.failureClass === "reset_missing") return false;
    const tokenLimits = record.limits.filter((limit) => limit.type === "TOKENS_LIMIT");
    if (tokenLimits.length === 0) return false;
    const headroomPercent = input.headroomPercent ?? PROVIDER_WATCH_DEFAULT_HEADROOM_PERCENT;
    const thresholdPercent = input.thresholdPercent ?? PROVIDER_QUOTA_DEFAULTS.thresholdPercent;
    const crossed =
      record.condition === "quota-headroom"
        ? tokenLimits.filter((limit) => limit.percentage >= headroomPercent)
        : tokenLimits.filter((limit) => limit.percentage >= thresholdPercent);
    const pool = crossed.length > 0 ? crossed : tokenLimits;
    const resets = pool
      .map((limit) => limit.resetEpochMs)
      .filter((reset): reset is number => reset !== undefined && Number.isFinite(reset));
    if (resets.length === 0) return false;
    return record.condition === "quota-headroom"
      ? Math.max(...resets) > input.nowMs
      : Math.min(...resets) > input.nowMs;
  }
  return false;
};

/**
 * The evidence-bounded park rule (GH-350 F-7, AC-F7-3): a park derived from an
 * observation expires no later than `observedAt + maxAgeSeconds * 1000`, and
 * when that instant is not strictly in the future no park is created at all.
 *
 * This rule has no production consumer today, and that is deliberate: the
 * watch reader is read-only (`provider watch status` writes nothing), so no
 * surface currently derives a park from a watch observation. It is retained as
 * the declared rule a future watch-park path must satisfy — the freshness
 * predicate (`isWatchObservationStale`) is the gate that makes the bound
 * meaningful, and the phase-7 suite exercises the clamp directly — rather than
 * deleting the only statement of the property.
 */
export const clampWatchParkExpiry = (input: {
  readonly naturalExpiryMs: number;
  readonly observedAtMs: number;
  readonly maxAgeSeconds: number;
  readonly nowMs: number;
}): number | undefined => {
  const bound = input.observedAtMs + input.maxAgeSeconds * 1_000;
  const expiresAtMs = Math.min(input.naturalExpiryMs, bound);
  return expiresAtMs > input.nowMs ? expiresAtMs : undefined;
};

const watchStaleSource = (observedAt: string, maxAgeSeconds: number): string =>
  `observed at ${observedAt}; max age ${maxAgeSeconds}s`;

const conditionForFailure = (normalization: ProviderWatchNormalization): string => {
  if (normalization.status === "parked") return normalization.condition;
  if (normalization.status === "clear") return "clear";
  switch (normalization.errorCode) {
    case "provider.auth.rejected":
      return "credential-rejected";
    case "provider.quota.exceeded":
      return "quota-exhausted";
    case "provider.outage":
      return "provider-outage";
    default:
      return "provider-outage";
  }
};

const summaryForFailure = (normalization: ProviderWatchNormalization): string => {
  if (normalization.status === "failed") {
    if (normalization.announcementCode === "provider.quota.malformed") {
      return `malformed: ${normalization.failureClass}`;
    }
    return normalization.sourceSummary ?? normalization.failureClass;
  }
  if (normalization.status === "parked") return normalization.snapshot.sourceSummary;
  return normalization.snapshot.sourceSummary;
};

const credentialReference = (
  credentials: ProviderConfiguration["credentials"],
  credentialRef: string,
): CredentialReference | undefined => {
  const declared = credentials[credentialRef];
  if (declared === undefined) return undefined;
  return { referenceName: credentialRef, sourceKey: declared.sourceKey };
};

/**
 * Build the read-only watch status reader over injected seams. The provider set
 * comes from the declared watch targets; no state is read or written.
 */
export const createProviderWatchStatus = (
  runtime: ProviderWatchStatusRuntime,
): ProviderWatchStatusReader => ({
  status: async (input: ProviderWatchStatusInput): Promise<ProviderWatchStatusResult> => {
    const names = Object.keys(input.targets).sort();
    if (input.providerName !== undefined) {
      if (input.targets[input.providerName] === undefined) {
        return {
          ok: false,
          code: "input.value.rejected",
          summary: `provider ${input.providerName} has no declared watch target`,
        };
      }
      names.length = 0;
      names.push(input.providerName);
    }
    for (const name of names) {
      const declared = input.targets[name]?.maxAgeSeconds;
      if (declared !== undefined && (!Number.isInteger(declared) || declared <= 0)) {
        return {
          ok: false,
          code: "config.value.invalid",
          summary: `provider.profiles.watch.${name}.maxAgeSeconds must be a positive integer`,
        };
      }
    }
    const nowMs = runtime.clock.nowMs();
    const checkedAt = formatUtcIso(nowMs);
    const observedAtMs = input.observedAtMs ?? nowMs;
    const observedAt = formatUtcIso(observedAtMs);
    const ageSeconds = watchObservationAgeSeconds({ nowMs, observedAtMs });
    const providers: ProviderWatchConditionView[] = [];
    for (const name of names) {
      const target = input.targets[name];
      if (target === undefined) continue;
      const maxAgeSeconds = target.maxAgeSeconds ?? PROVIDER_WATCH_DEFAULT_MAX_AGE_SECONDS;
      const observation = { observedAt, ageSeconds, maxAgeSeconds };
      if (isWatchObservationStale({ ageSeconds, maxAgeSeconds })) {
        // A stale reading has evidence; it is never probed, never coerced to
        // clear, and never reported as an outage.
        providers.push({
          name,
          condition: "watch-stale",
          source: watchStaleSource(observedAt, maxAgeSeconds),
          checkedAt,
          ...observation,
        });
        continue;
      }
      const reference = credentialReference(input.credentials, target.credentialRef);
      if (reference === undefined) {
        providers.push({
          name,
          condition: "credential-missing",
          source: `credential ${target.credentialRef} is not declared`,
          checkedAt,
          ...observation,
        });
        continue;
      }
      const resolved = runtime.credentialPort.resolve(reference);
      if (!resolved.ok) {
        providers.push({
          name,
          condition: "credential-missing",
          source: `credential ${target.credentialRef} did not resolve`,
          checkedAt,
          ...observation,
        });
        continue;
      }
      let result: QuotaTransportResult;
      try {
        result = await runtime.transport.send({
          endpoint: target.endpoint,
          method: "GET",
          timeoutMs: 15000,
          credential: resolved.material,
        });
      } catch {
        providers.push({
          name,
          condition: "provider-outage",
          source: "transport failure",
          checkedAt,
          ...observation,
        });
        continue;
      }
      const normalization = runtime.mappings.normalize({
        mapping: target.mapping,
        bodyText: result.bodyText,
        status: result.status,
        nowMs,
        ...(target.floor === undefined ? {} : { floor: target.floor }),
        ...(target.thresholdPercent === undefined
          ? {}
          : { thresholdPercent: target.thresholdPercent }),
        ...(target.currency === undefined ? {} : { currency: target.currency }),
      });
      providers.push({
        name,
        condition: conditionForFailure(normalization) as ProviderWatchConditionView["condition"],
        source: summaryForFailure(normalization),
        checkedAt,
        ...observation,
        // The additive evidence: limits for a clear or parked snapshot (absent
        // for a failed result, which carries none), and the met documented paths
        // when the failure carries them.
        ...(normalization.status === "failed" ? {} : { limits: normalization.snapshot.limits }),
        ...(normalization.status === "failed" && normalization.observedFields !== undefined
          ? { observedFields: normalization.observedFields }
          : {}),
      });
    }
    return { ok: true, providers };
  },
});

/* ------------------------------------------------------------------------- *
 * GH-420 — shared async observation refresh seam over preference-chain
 * providers. It reads the persisted observation ledger, reuses a fresh record
 * with zero transport fetch and zero write, fetches exactly once when absent
 * or stale through the injected seams, and persists the observation before
 * returning (TDR-0102 sync-committed-before-ack).
 * ------------------------------------------------------------------------- */

export type ProviderObservationRefreshRuntime = {
  readonly clock: ProviderClock;
  readonly credentialPort: CredentialPort;
  readonly transport: QuotaTransport;
  readonly mappings: ProviderWatchMappingPort;
  readonly stateStore: StateStorePort;
  readonly newFenceToken?: () => string;
  readonly timeoutMs?: number;
};

export type ProviderObservationRefreshInput = {
  readonly profiles: ProviderProfileConfiguration;
  readonly credentials: ProviderConfiguration["credentials"];
  readonly zoneFacts?: (zone: string) => ProviderZoneFacts | undefined;
};

export type ProviderObservationRefreshEntry = {
  readonly providerName: string;
  readonly observation: ProviderObservationRecord;
  readonly observationRecordKey: string;
  readonly fetched: boolean;
  readonly skippedFresh: boolean;
};

export type ProviderObservationRefreshOutcome = {
  readonly entries: readonly ProviderObservationRefreshEntry[];
  readonly parks: readonly ProviderParkRecord[];
  readonly announcements: readonly ProviderAnnouncementRecord[];
};

export type ProviderObservationRefresher = {
  readonly refresh: (
    input: ProviderObservationRefreshInput,
  ) => Promise<StateResult<ProviderObservationRefreshOutcome>>;
};

/** The unique providers of profiles on preferenceChain.order, in chain order. */
const chainProviderNames = (profiles: ProviderProfileConfiguration): readonly string[] => {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const profileName of profiles.preferenceChain?.order ?? []) {
    const profile = profiles.profiles[profileName];
    if (profile === undefined) continue;
    for (const providerName of profile.providers) {
      if (seen.has(providerName)) continue;
      seen.add(providerName);
      names.push(providerName);
    }
  }
  return names;
};

const profileForChainProvider = (
  profiles: ProviderProfileConfiguration,
  providerName: string,
): ProviderProfileConfiguration["profiles"][string] | undefined => {
  for (const profileName of profiles.preferenceChain?.order ?? []) {
    const profile = profiles.profiles[profileName];
    if (profile?.providers.includes(providerName) === true) return profile;
  }
  return Object.values(profiles.profiles).find((profile) =>
    profile.providers.includes(providerName),
  );
};

const failureParkForObservation = (
  providerName: string,
  condition: ProviderConditionKind,
  nowMs: number,
  failureClass: string,
  httpStatus?: number,
): ProviderParkRecord => {
  const waitSeconds =
    condition === "provider-outage"
      ? PROVIDER_QUOTA_DEFAULTS.outageParkTtlSeconds
      : PROVIDER_QUOTA_DEFAULTS.credentialParkTtlSeconds;
  return createParkRecord({
    subjectKind: "provider",
    subjectName: providerName,
    cause: condition,
    conditions: [condition],
    createdAtMs: nowMs,
    expiresAtMs: nowMs + waitSeconds * 1_000,
    evidence: {
      conditionKinds: [condition],
      waitSeconds,
      failureClass,
      ...(httpStatus === undefined ? {} : { httpStatus }),
    },
  });
};

const observationBalanceEvidence = (balance: {
  readonly balance?: number;
  readonly basis?: string;
  readonly floor?: number;
}): {
  readonly balance?: number;
  readonly basis?: string;
  readonly floor?: number;
} => ({
  ...(balance.balance === undefined ? {} : { balance: balance.balance }),
  ...(balance.basis === undefined ? {} : { basis: balance.basis }),
  ...(balance.floor === undefined ? {} : { floor: balance.floor }),
});

/**
 * Refresh the observations of every provider reached by the preference chain's
 * profiles. Fresh records are reused with zero fetch and zero write; absent or
 * stale records fetch once, normalize/evaluate headroom, projection and floor,
 * persist the observation and any quota park/announcement, and fail closed on
 * outage, auth, malformed or credential responses.
 */
export const refreshProviderObservations = async (
  runtime: ProviderObservationRefreshRuntime,
  input: ProviderObservationRefreshInput,
): Promise<StateResult<ProviderObservationRefreshOutcome>> => {
  const nowMs = runtime.clock.nowMs();
  const entries: ProviderObservationRefreshEntry[] = [];
  const parks: ProviderParkRecord[] = [];
  const announcements: ProviderAnnouncementRecord[] = [];
  const historyRead = readProviderObservationHistory(runtime.stateStore);
  if (!historyRead.ok) return historyRead;
  const history = historyRead.value;
  let fenceCounter = 0;
  const nextFenceToken = (): string => {
    if (runtime.newFenceToken !== undefined) return runtime.newFenceToken();
    fenceCounter += 1;
    return `provider-observation-${nowMs}-${String(fenceCounter)}`;
  };

  for (const providerName of chainProviderNames(input.profiles)) {
    const target = input.profiles.watch?.[providerName];
    if (target === undefined) continue;
    const maxAgeSeconds = target.maxAgeSeconds ?? PROVIDER_WATCH_DEFAULT_MAX_AGE_SECONDS;
    const latest = readProviderObservation(runtime.stateStore, providerName);
    if (!latest.ok) return latest;
    if (latest.value !== undefined) {
      const reusable = isProviderObservationReusable({
        record: latest.value,
        nowMs,
        maxAgeSeconds,
        headroomPercent: target.headroomPercent ?? PROVIDER_WATCH_DEFAULT_HEADROOM_PERCENT,
        thresholdPercent: target.thresholdPercent ?? PROVIDER_QUOTA_DEFAULTS.thresholdPercent,
      });
      if (reusable) {
        entries.push({
          providerName,
          observation: latest.value,
          observationRecordKey: providerObservationRecordKey(providerName),
          fetched: false,
          skippedFresh: true,
        });
        continue;
      }
    }

    let observation: ProviderObservationRecord;
    let park: ProviderParkRecord | undefined;
    let announcement: ProviderAnnouncementRecord | undefined;

    const reference = credentialReference(input.credentials, target.credentialRef);
    if (reference === undefined) {
      observation = createProviderObservationRecord({
        providerName,
        observedAtMs: nowMs,
        source: `credential ${target.credentialRef} is not declared`,
        condition: "credential-missing",
        limits: [],
        failureClass: "config.credential.missing",
      });
      park = failureParkForObservation(
        providerName,
        "credential-missing",
        nowMs,
        "config.credential.missing",
      );
      announcement = createParkAnnouncement(park, nowMs);
    } else {
      const resolved = runtime.credentialPort.resolve(reference);
      if (!resolved.ok) {
        observation = createProviderObservationRecord({
          providerName,
          observedAtMs: nowMs,
          source: `credential ${target.credentialRef} did not resolve`,
          condition: "credential-missing",
          limits: [],
          failureClass: "config.credential.missing",
        });
        park = failureParkForObservation(
          providerName,
          "credential-missing",
          nowMs,
          "config.credential.missing",
        );
        announcement = createParkAnnouncement(park, nowMs);
      } else {
        let result: QuotaTransportResult | undefined;
        let transportFailure = false;
        try {
          result = await runtime.transport.send({
            endpoint: target.endpoint,
            method: "GET",
            timeoutMs: runtime.timeoutMs ?? PROVIDER_QUOTA_DEFAULTS.timeoutMs,
            credential: resolved.material,
          });
        } catch {
          transportFailure = true;
        }
        if (transportFailure || result === undefined) {
          observation = createProviderObservationRecord({
            providerName,
            observedAtMs: nowMs,
            source: "transport failure",
            condition: "provider-outage",
            limits: [],
            failureClass: "transport",
          });
          park = failureParkForObservation(providerName, "provider-outage", nowMs, "transport");
          announcement = createParkAnnouncement(park, nowMs);
        } else {
          const normalization = runtime.mappings.normalize({
            mapping: target.mapping,
            bodyText: result.bodyText,
            status: result.status,
            nowMs,
            ...(target.floor === undefined ? {} : { floor: target.floor }),
            ...(target.thresholdPercent === undefined
              ? {}
              : { thresholdPercent: target.thresholdPercent }),
            ...(target.currency === undefined ? {} : { currency: target.currency }),
          });
          if (normalization.status === "failed") {
            const condition = conditionForFailure(normalization) as ProviderObservationCondition;
            observation = createProviderObservationRecord({
              providerName,
              observedAtMs: nowMs,
              source: normalization.sourceSummary ?? summaryForFailure(normalization),
              condition,
              limits: [],
              ...observationBalanceEvidence(normalization),
              failureClass: normalization.failureClass,
              ...(normalization.observedFields === undefined
                ? {}
                : { observedFields: normalization.observedFields }),
            });
            if (
              condition === "provider-outage" ||
              condition === "credential-missing" ||
              condition === "credential-rejected"
            ) {
              park = failureParkForObservation(
                providerName,
                condition,
                nowMs,
                normalization.failureClass,
                normalization.httpStatus,
              );
              announcement = createParkAnnouncement(park, nowMs);
            }
          } else {
            const snapshot = normalization.snapshot;
            const burnWindowSeconds =
              target.burnWindowSeconds ?? PROVIDER_WATCH_DEFAULT_BURN_WINDOW_SECONDS;
            const profile = profileForChainProvider(input.profiles, providerName);
            const projectionRules =
              profile === undefined
                ? undefined
                : profile.effectivePeakPolicy !== undefined
                  ? effectiveProjectionRulesOf(profile.effectivePeakPolicy)
                  : profile.peakWindows;
            const samples = providerProjectionSamplesFromHistory({
              history,
              providerName,
              nowMs,
              burnWindowSeconds,
            });
            const evaluation = evaluateQuotaSnapshot(
              snapshot,
              target.thresholdPercent ?? PROVIDER_QUOTA_DEFAULTS.thresholdPercent,
              nowMs,
              {
                headroomPercent: target.headroomPercent ?? PROVIDER_WATCH_DEFAULT_HEADROOM_PERCENT,
                expirePercent: target.expirePercent ?? PROVIDER_WATCH_DEFAULT_EXPIRE_PERCENT,
                burnWindowSeconds,
                samples,
                ...(projectionRules === undefined ? {} : { projectionRules }),
                ...(input.zoneFacts === undefined ? {} : { zoneFacts: input.zoneFacts }),
              },
            );
            if (evaluation.status === "clear") {
              observation = createProviderObservationRecord({
                providerName,
                observedAtMs: nowMs,
                source: snapshot.sourceSummary,
                condition: "clear",
                limits: snapshot.limits,
                ...observationBalanceEvidence(snapshot),
              });
            } else if (evaluation.status === "parked") {
              const parkedCondition: ProviderConditionKind =
                evaluation.evidence.conditionKinds?.includes("quota-headroom")
                  ? "quota-headroom"
                  : "quota-exhausted";
              observation = createProviderObservationRecord({
                providerName,
                observedAtMs: nowMs,
                source: snapshot.sourceSummary,
                condition: parkedCondition,
                limits: snapshot.limits,
                ...observationBalanceEvidence(snapshot),
              });
              park = createParkRecord({
                subjectKind: "provider",
                subjectName: providerName,
                cause: parkedCondition,
                conditions: [parkedCondition],
                createdAtMs: nowMs,
                expiresAtMs: evaluation.expiresAtMs,
                evidence: evaluation.evidence,
              });
              announcement = createParkAnnouncement(park, nowMs);
            } else {
              const failedCondition: ProviderConditionKind =
                evaluation.evidence?.conditionKinds?.includes("quota-headroom")
                  ? "quota-headroom"
                  : "quota-exhausted";
              observation = createProviderObservationRecord({
                providerName,
                observedAtMs: nowMs,
                source: snapshot.sourceSummary,
                condition: failedCondition,
                limits: snapshot.limits,
                ...observationBalanceEvidence(snapshot),
                failureClass: evaluation.failureClass,
              });
            }
          }
        }
      }
    }

    const persisted = persistProviderObservation({
      store: runtime.stateStore,
      fenceToken: nextFenceToken(),
      record: observation,
    });
    if (!persisted.ok) return persisted;

    const shouldResolveParks = park !== undefined || observation.condition === "clear";
    if (shouldResolveParks) {
      const ledger = readProviderLedger(runtime.stateStore);
      if (!ledger.ok) return ledger;
      const ownParkName = providerParkName(providerName);
      const otherActiveParks = foldParks(ledger.value.parks).filter(
        (candidate) => candidate.state === "active" && candidate.name !== ownParkName,
      );
      const nextParks =
        park === undefined
          ? otherActiveParks
          : otherActiveParks.some((candidate) => candidate.name === park.name)
            ? otherActiveParks.map((candidate) => (candidate.name === park.name ? park : candidate))
            : [...otherActiveParks, park];
      const persistedParks = persistProviderResolution({
        store: runtime.stateStore,
        fenceToken: nextFenceToken(),
        nowMs,
        parks: nextParks,
        announcements: announcement === undefined ? [] : [announcement],
      });
      if (!persistedParks.ok) return persistedParks;
      const newParkIdentities = new Set(persistedParks.value.newParks.map((entry) => entry.name));
      for (const entry of persistedParks.value.newParks) parks.push(entry);
      if (park !== undefined && !newParkIdentities.has(park.name)) parks.push(park);
      const newAnnouncementIdentities = new Set(
        persistedParks.value.newAnnouncements.map((entry) => entry.identity),
      );
      for (const entry of persistedParks.value.newAnnouncements) announcements.push(entry);
      if (announcement !== undefined && !newAnnouncementIdentities.has(announcement.identity)) {
        announcements.push(announcement);
      }
    }

    entries.push({
      providerName,
      observation,
      observationRecordKey: providerObservationRecordKey(providerName),
      fetched: true,
      skippedFresh: false,
    });
  }

  return { ok: true, value: { entries, parks, announcements } };
};

/** Build the shared async observation refresher over injected seams. */
export const createProviderObservationRefresher = (
  runtime: ProviderObservationRefreshRuntime,
): ProviderObservationRefresher => ({
  refresh: (input) => refreshProviderObservations(runtime, input),
});
