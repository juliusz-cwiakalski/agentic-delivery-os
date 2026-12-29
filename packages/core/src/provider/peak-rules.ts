/**
 * Per-profile peak-window rule parsing and validation (GH-294 F-2, DM-3).
 *
 * Pure: consumes already-resolved configuration values and returns typed rule
 * data or a classified failure naming the offending field. No clock read, no
 * environment read, no I/O occurs here (TC-PAUSE-010 step 5) — window
 * evaluation against the injected clock lives in `./peak.ts`, which owns the
 * buffer-inclusive boundary helpers this schema feeds (one boundary truth, two
 * consumers: the profile-level F-6 gate and the lane-level watcher).
 *
 * Fail-closed and classified, matching the provider-profiles validation
 * discipline (GH-294 OQ-TP-1/OQ-TP-2 pins):
 *   - the designation must match the declared zone grammar or be `UTC`; a
 *     syntactically invalid literal is a refusal naming the field, while a
 *     grammar-valid but runtime-unknown zone is refused later by the
 *     composition (`provider.peak.zone-unknown`) — never evaluated as UTC
 *     (GH-350, DEC-1);
 *   - an exact-duplicate window (same start AND end) on one profile refuses
 *     as ambiguous; distinct overlapping windows validate without
 *     arbitration — enforcement unions the intervals and multipliers are
 *     declared rule data never reconciled here (spec §7.3 stays deferred);
 *   - a `graceSeconds` default above the derived maximum is a validation
 *     error, never silently clamped (NFR-1, DEC-6).
 */
import {
  PROVIDER_DEFAULT_ZONE,
  PROVIDER_PEAK_DAYS,
  type EffectivePeakPolicy,
  type ProfilePeakPolicy,
  type ProfilePeakPolicyOverride,
  type ProviderConfiguration,
  type ProviderProfilePeakRules,
  type ProviderProfilePeakWindow,
  type ProviderZoneFacts,
} from "#contracts";
import {
  isZoneNameGrammar,
  localSecondsOfDay,
  normaliseZoneName,
  parsePeakDays,
  peakDayGoverns,
  peakWindowEndInstantMs,
  peakWindowEndSeconds,
  peakWindowOpenSeconds,
  UTC_ZONE_FACTS,
} from "./peak.js";

/** The classified configuration identity the rule validation reuses. */
export const PEAK_RULES_ERROR_CODE = "provider.profile.invalid" as const;

/** The classified failure a malformed rule declaration produces. */
export type PeakRulesFailure = {
  readonly code: typeof PEAK_RULES_ERROR_CODE;
  readonly detail: string;
  readonly field: string;
};

/** The parse outcome for one profile's declared `peakWindows` branch. */
export type PeakRulesResult =
  | { readonly ok: true; readonly rules: ProviderProfilePeakRules }
  | { readonly ok: false; readonly failure: PeakRulesFailure };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const failure = (field: string, detail: string): PeakRulesResult => ({
  ok: false,
  failure: { code: PEAK_RULES_ERROR_CODE, detail, field },
});

const integer = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isInteger(value) ? value : undefined;

const nonNegativeInteger = (value: unknown): number | undefined => {
  const parsed = integer(value);
  return parsed !== undefined && parsed >= 0 ? parsed : undefined;
};

const positiveInteger = (value: unknown): number | undefined => {
  const parsed = integer(value);
  return parsed !== undefined && parsed > 0 ? parsed : undefined;
};

/**
 * Derive the profile's grace maximum from its declared buffers (DEC-6): the
 * smallest buffer across every declared window edge, so the applied grace is
 * bounded by each window's protection. The caller validates against it; no
 * runtime clamp exists.
 */
export const deriveGraceSecondsMax = (windows: readonly ProviderProfilePeakWindow[]): number => {
  let smallest = Number.POSITIVE_INFINITY;
  for (const window of windows) {
    if (window.bufferBeforeSeconds < smallest) smallest = window.bufferBeforeSeconds;
    if (window.bufferAfterSeconds < smallest) smallest = window.bufferAfterSeconds;
  }
  return Number.isFinite(smallest) ? smallest : 0;
};

/** Parse one declared rule window; the failure names the offending field. */
export const parseProfilePeakWindow = (
  value: unknown,
  field: string,
): PeakRulesResult | { readonly ok: true; readonly window: ProviderProfilePeakWindow } => {
  if (!isRecord(value)) return failure(field, `${field} must be an object`);
  const rawTimezone = value.timezone === undefined ? PROVIDER_DEFAULT_ZONE : value.timezone;
  if (!isZoneNameGrammar(rawTimezone)) {
    return failure(
      `${field}.timezone`,
      `${field}.timezone must be UTC or an IANA zone name matching the declared grammar (GH-350, DM-1)`,
    );
  }
  const timezone = normaliseZoneName(rawTimezone);
  const startSecondsOfDay = integer(value.startSecondsOfDay);
  const endSecondsOfDay = integer(value.endSecondsOfDay);
  if (startSecondsOfDay === undefined || startSecondsOfDay < 0 || startSecondsOfDay > 86399) {
    return failure(`${field}.startSecondsOfDay`, `${field}.startSecondsOfDay must be 0..86399`);
  }
  if (endSecondsOfDay === undefined || endSecondsOfDay < 1 || endSecondsOfDay > 86399) {
    return failure(`${field}.endSecondsOfDay`, `${field}.endSecondsOfDay must be 1..86399`);
  }
  if (endSecondsOfDay <= startSecondsOfDay) {
    return failure(`${field}.endSecondsOfDay`, `${field}.endSecondsOfDay must be after start`);
  }
  const multiplier = value.multiplier;
  if (typeof multiplier !== "number" || !Number.isFinite(multiplier) || multiplier < 1) {
    return failure(`${field}.multiplier`, `${field}.multiplier must be a finite number >= 1`);
  }
  const bufferBeforeSeconds = nonNegativeInteger(value.bufferBeforeSeconds);
  if (bufferBeforeSeconds === undefined) {
    return failure(
      `${field}.bufferBeforeSeconds`,
      `${field}.bufferBeforeSeconds is required and must be a non-negative integer (the buffers bound the grace)`,
    );
  }
  const bufferAfterSeconds = nonNegativeInteger(value.bufferAfterSeconds);
  if (bufferAfterSeconds === undefined) {
    return failure(
      `${field}.bufferAfterSeconds`,
      `${field}.bufferAfterSeconds is required and must be a non-negative integer (the buffers bound the grace)`,
    );
  }
  const days = value.days === undefined ? undefined : parsePeakDays(value.days);
  if (value.days !== undefined && days === undefined) {
    return failure(
      `${field}.days`,
      `${field}.days must be a non-empty list of closed ${PROVIDER_PEAK_DAYS.join("|")} tokens without repetition (GH-382)`,
    );
  }
  return {
    ok: true,
    window: {
      timezone,
      startSecondsOfDay,
      endSecondsOfDay,
      multiplier,
      bufferBeforeSeconds,
      bufferAfterSeconds,
      ...(days === undefined ? {} : { days }),
    },
  };
};

/**
 * Parse one profile's declared `peakWindows` branch (GH-294 DM-3): a window
 * list with per-window multipliers and buffers, and a required
 * `graceSeconds` default bounded by the derived maximum. Absent at the
 * profile means no peak enforcement and delivered behavior; present-but-
 * malformed refuses the whole configuration branch fail-closed.
 */
export const parseProfilePeakWindows = (value: unknown, field = "peakWindows"): PeakRulesResult => {
  if (!isRecord(value)) return failure(field, `${field} must be an object`);
  const graceSecondsDefault = positiveInteger(value.graceSeconds);
  if (graceSecondsDefault === undefined) {
    return failure(
      `${field}.graceSeconds`,
      `${field}.graceSeconds is required and must be a positive integer (the declared profile grace default)`,
    );
  }
  if (!Array.isArray(value.windows)) {
    return failure(`${field}.windows`, `${field}.windows must be a list`);
  }
  if (value.windows.length === 0) {
    return failure(`${field}.windows`, `${field}.windows must not be empty`);
  }
  const windows: ProviderProfilePeakWindow[] = [];
  const seenRules = new Set<string>();
  for (const [index, raw] of value.windows.entries()) {
    const windowField = `${field}.windows[${index}]`;
    const parsed = parseProfilePeakWindow(raw, windowField);
    if (!parsed.ok) return parsed;
    if (!("window" in parsed)) return parsed;
    const window = parsed.window;
    const span = `${window.startSecondsOfDay}:${window.endSecondsOfDay}`;
    const normalisedDays = (window.days ?? PROVIDER_PEAK_DAYS).join(",");
    const identity = `${span}|${normalisedDays}`;
    if (seenRules.has(identity)) {
      return failure(
        `${windowField}`,
        `${windowField} duplicates an already-declared window span (${span}); exact-duplicate windows are ambiguous (GH-294 OQ-TP-2)`,
      );
    }
    seenRules.add(identity);
    windows.push(window);
  }
  const graceSecondsMax = deriveGraceSecondsMax(windows);
  if (graceSecondsDefault > graceSecondsMax) {
    return failure(
      `${field}.graceSeconds`,
      `${field}.graceSeconds ${graceSecondsDefault} exceeds the derived maximum ${graceSecondsMax} (the smallest declared window buffer); requesting a grace above the profile maximum is a validation error, never a clamp (GH-294 NFR-1, DEC-6)`,
    );
  }
  return { ok: true, rules: { windows, graceSecondsDefault, graceSecondsMax } };
};

/** The parse outcome for one profile's declared `peakPolicy` branch (GH-529). */
export type ProfilePeakPolicyParseResult =
  | { readonly ok: true; readonly policy: ProfilePeakPolicy }
  | { readonly ok: false; readonly failure: PeakRulesFailure };

const policyFailure = (field: string, detail: string): ProfilePeakPolicyParseResult => ({
  ok: false,
  failure: { code: PEAK_RULES_ERROR_CODE, detail, field },
});

/**
 * Parse one profile's declared `peakPolicy` branch (GH-529, DEC-02): exact keys
 * `enabled` (boolean) and `override` (same shape and validation as legacy
 * `peakWindows`). `override` replaces inherited defaults fail-closed; dual
 * override with legacy `peakWindows` is refused by the profile parser.
 */
export const parseProfilePeakPolicy = (
  value: unknown,
  field: string,
): ProfilePeakPolicyParseResult => {
  if (!isRecord(value)) return policyFailure(field, `${field} must be an object`);
  for (const key of Object.keys(value)) {
    if (key !== "enabled" && key !== "override") {
      return policyFailure(`${field}.${key}`, `${field}.${key} is not declared`);
    }
  }
  let enabled: boolean | undefined;
  if (value.enabled !== undefined) {
    if (typeof value.enabled !== "boolean") {
      return policyFailure(`${field}.enabled`, `${field}.enabled must be a boolean`);
    }
    enabled = value.enabled;
  }
  let override: ProfilePeakPolicyOverride | undefined;
  if (value.override !== undefined) {
    const parsed = parseProfilePeakWindows(value.override, `${field}.override`);
    if (!parsed.ok) return { ok: false, failure: parsed.failure };
    override = { graceSeconds: parsed.rules.graceSecondsDefault, windows: parsed.rules.windows };
  }
  return {
    ok: true,
    policy: {
      ...(enabled === undefined ? {} : { enabled }),
      ...(override === undefined ? {} : { override }),
    },
  };
};

/** The input shape effective policy resolution needs from one profile. */
export type EffectivePeakPolicyInput = {
  readonly name: string;
  readonly providers: readonly string[];
  readonly peakWindows?: ProviderProfilePeakRules;
  readonly peakPolicy?: ProfilePeakPolicy;
};

/** The effective policy resolution outcome (GH-529). */
export type EffectivePeakPolicyResult =
  | { readonly ok: true; readonly policy: EffectivePeakPolicy }
  | { readonly ok: false; readonly failure: PeakRulesFailure };

const effectiveFailure = (field: string, detail: string): EffectivePeakPolicyResult => ({
  ok: false,
  failure: { code: PEAK_RULES_ERROR_CODE, detail, field },
});

/** Convert one legacy provider entry peak into the profile window grammar. */
const convertLegacyEntryPeak = (peak: {
  readonly timezone: string;
  readonly startSecondsOfDay: number;
  readonly endSecondsOfDay: number;
  readonly bufferSeconds: number;
  readonly days?: readonly (typeof PROVIDER_PEAK_DAYS)[number][];
}): ProviderProfilePeakWindow => ({
  timezone: peak.timezone,
  startSecondsOfDay: peak.startSecondsOfDay,
  endSecondsOfDay: peak.endSecondsOfDay,
  multiplier: 1,
  bufferBeforeSeconds: peak.bufferSeconds,
  bufferAfterSeconds: 0,
  ...(peak.days === undefined ? {} : { days: [...peak.days] }),
});

/**
 * Resolve one profile's effective peak policy (GH-529, DEC-03, DEC-04).
 *
 * Precedence: disabled (`peakPolicy.enabled === false`) is highest; then an
 * explicit override (legacy `peakWindows` or `peakPolicy.override`) replaces
 * inherited defaults completely; else inherited unions the nominated
 * providers' central `peakDefaults` entries in profile order, converting a
 * legacy entry peak when no central entry exists. Duplicate span+days across
 * contributing providers and a grace above the derived maximum refuse
 * fail-closed. Conversion only contributes windows and never lowers the
 * central-derived grace bound.
 */
export const resolveEffectivePeakPolicy = (
  input: EffectivePeakPolicyInput,
  providers: Pick<ProviderConfiguration, "entries" | "peakDefaults">,
): EffectivePeakPolicyResult => {
  const prefix = `profiles.${input.name}`;
  if (input.peakPolicy?.enabled === false) {
    // GH-420 DEC-03: a disabled policy keeps gating off (`rules` stays absent)
    // while a declared override or legacy `peakWindows` schedule is retained as
    // projection-only rules; the declared schedule still validates fail-closed.
    let projectionRules: ProviderProfilePeakRules | undefined;
    if (input.peakPolicy.override !== undefined) {
      if (input.peakWindows !== undefined) {
        return effectiveFailure(
          `${prefix}.peakPolicy`,
          `${prefix}.peakPolicy cannot declare both override and peakWindows`,
        );
      }
      const parsed = parseProfilePeakWindows(
        input.peakPolicy.override,
        `${prefix}.peakPolicy.override`,
      );
      if (!parsed.ok) return { ok: false, failure: parsed.failure };
      projectionRules = parsed.rules;
    } else if (input.peakWindows !== undefined) {
      projectionRules = input.peakWindows;
    }
    return {
      ok: true,
      policy: {
        mode: "disabled",
        enabled: false,
        ...(projectionRules === undefined ? {} : { projectionRules }),
      },
    };
  }
  if (input.peakPolicy?.override !== undefined) {
    const parsed = parseProfilePeakWindows(
      input.peakPolicy.override,
      `${prefix}.peakPolicy.override`,
    );
    if (!parsed.ok) return { ok: false, failure: parsed.failure };
    return {
      ok: true,
      policy: { mode: "overridden", enabled: true, rules: parsed.rules },
    };
  }
  if (input.peakWindows !== undefined) {
    return {
      ok: true,
      policy: { mode: "overridden", enabled: true, rules: input.peakWindows },
    };
  }
  const windows: ProviderProfilePeakWindow[] = [];
  const centralWindows: ProviderProfilePeakWindow[] = [];
  const centralGrace: number[] = [];
  const seen = new Set<string>();
  for (const providerName of input.providers) {
    const defaults = providers.peakDefaults?.[providerName];
    const entry = providers.entries[providerName];
    const contributed: ProviderProfilePeakWindow[] =
      defaults !== undefined
        ? [...defaults.windows]
        : entry?.peak === undefined
          ? []
          : [convertLegacyEntryPeak(entry.peak)];
    if (defaults !== undefined) centralGrace.push(defaults.graceSeconds);
    for (const window of contributed) {
      const span = `${window.startSecondsOfDay}:${window.endSecondsOfDay}`;
      const normalisedDays = (window.days ?? PROVIDER_PEAK_DAYS).join(",");
      const identity = `${span}|${normalisedDays}`;
      if (seen.has(identity)) {
        return effectiveFailure(
          `${prefix}.providers`,
          `${prefix}.providers inherits duplicate peak window span (${span}) from multiple providers`,
        );
      }
      seen.add(identity);
      windows.push(window);
      if (defaults !== undefined) centralWindows.push(window);
    }
  }
  const hasCentral = centralGrace.length > 0;
  const graceSecondsDefault = hasCentral ? Math.min(...centralGrace) : 0;
  const graceSecondsMax = hasCentral ? deriveGraceSecondsMax(centralWindows) : 0;
  if (graceSecondsDefault > graceSecondsMax) {
    return effectiveFailure(
      `${prefix}.providers`,
      `${prefix} inherited graceSeconds ${graceSecondsDefault} exceeds the derived maximum ${graceSecondsMax}`,
    );
  }
  return {
    ok: true,
    policy: {
      mode: "inherited",
      enabled: true,
      rules: { windows, graceSecondsDefault, graceSecondsMax },
    },
  };
};

/** The rules an effective policy contributes, or undefined when disabled/absent. */
export const effectivePeakRulesOf = (
  policy: EffectivePeakPolicy | undefined,
): ProviderProfilePeakRules | undefined =>
  policy === undefined || !policy.enabled ? undefined : policy.rules;

/**
 * The projection multiplier schedule an effective policy contributes (GH-420,
 * DEC-03): the enabled policy's effective rules, or a disabled policy's retained
 * declared override/legacy schedule. Never enables admission gating.
 */
export const effectiveProjectionRulesOf = (
  policy: EffectivePeakPolicy | undefined,
): ProviderProfilePeakRules | undefined => {
  if (policy === undefined) return undefined;
  return policy.enabled ? policy.rules : policy.projectionRules;
};

/** Distinct declared zone names across an effective policy's enabled windows. */
export const effectivePeakPolicyZoneNames = (
  policy: EffectivePeakPolicy | undefined,
): readonly string[] => {
  const rules = effectivePeakRulesOf(policy);
  if (rules === undefined) return [];
  const zones: string[] = [];
  for (const window of rules.windows) {
    if (!zones.includes(window.timezone)) zones.push(window.timezone);
  }
  return zones;
};

/** The buffer-inclusive open state and end instant of one effective window. */
export type EffectivePeakWindowDecision = {
  readonly open: boolean;
  readonly windowEndMs: number;
};

/**
 * Evaluate one profile-grammar window at an instant through bound zone facts
 * (GH-529): the same buffer-inclusive open/end arithmetic as the in-flight
 * watch, shared by selection admission and edge zone preflight consumers.
 */
export const evaluateEffectivePeakWindow = (
  window: ProviderProfilePeakWindow,
  nowMs: number,
  zoneFacts: ProviderZoneFacts,
): EffectivePeakWindowDecision => {
  const windowEndMs = peakWindowEndInstantMs(nowMs, zoneFacts, {
    endSecondsOfDay: window.endSecondsOfDay,
    bufferAfterSeconds: window.bufferAfterSeconds,
  });
  if (!peakDayGoverns(window, nowMs, zoneFacts)) return { open: false, windowEndMs };
  const second = localSecondsOfDay(
    nowMs,
    zoneFacts.offsetSecondsAt(Math.floor(nowMs / 1_000) * 1_000),
  );
  const open = peakWindowOpenSeconds({
    startSecondsOfDay: window.startSecondsOfDay,
    bufferBeforeSeconds: window.bufferBeforeSeconds,
  });
  const end = peakWindowEndSeconds({
    endSecondsOfDay: window.endSecondsOfDay,
    bufferAfterSeconds: window.bufferAfterSeconds,
  });
  return { open: second >= open && second < end, windowEndMs };
};


/* ------------------------------------------------------------------------- *
 * GH-420 — projection multiplier integral (DEC-03, API-03).
 *
 * Pure whole-second integral of the declared multiplier schedule over a
 * half-open interval [fromMs, toMs): multiplier is 1 outside every declared
 * effective window and the maximum declared multiplier when windows overlap.
 * Effective window bounds are buffer-inclusive like `evaluateEffectivePeakWindow`.
 * ------------------------------------------------------------------------- */

const PROJECTION_SECONDS_PER_DAY = 86_400;
const UTC_ONLY_PROJECTION_FACTS = (zone: string): ProviderZoneFacts | undefined =>
  normaliseZoneName(zone) === "UTC" ? UTC_ZONE_FACTS : undefined;

type ProjectionMultiplierInterval = {
  readonly startMs: number;
  readonly endMs: number;
  readonly multiplier: number;
};

const projectionIntervalsForWindow = (
  window: ProviderProfilePeakWindow,
  facts: ProviderZoneFacts,
  fromMs: number,
  toMs: number,
): ProjectionMultiplierInterval[] => {
  const openSeconds = peakWindowOpenSeconds({
    startSecondsOfDay: window.startSecondsOfDay,
    bufferBeforeSeconds: window.bufferBeforeSeconds,
  });
  const endSeconds = peakWindowEndSeconds({
    endSecondsOfDay: window.endSecondsOfDay,
    bufferAfterSeconds: window.bufferAfterSeconds,
  });
  if (endSeconds <= openSeconds) return [];
  const intervals: ProjectionMultiplierInterval[] = [];
  let cursor = fromMs;
  let offsetSeconds = facts.offsetSecondsAt(cursor);
  for (let segment = 0; segment < 512 && cursor < toMs; segment += 1) {
    const transition = facts.nextTransitionAtOrAfter(cursor + 1);
    const segmentEnd =
      transition !== undefined && transition > cursor && transition < toMs ? transition : toMs;
    const localStartSeconds = Math.floor(cursor / 1_000) + offsetSeconds;
    const localEndSeconds = Math.floor((segmentEnd - 1) / 1_000) + offsetSeconds;
    const firstDay = Math.floor(localStartSeconds / PROJECTION_SECONDS_PER_DAY);
    const lastDay = Math.floor(localEndSeconds / PROJECTION_SECONDS_PER_DAY);
    for (let day = firstDay; day <= lastDay; day += 1) {
      const weekdayIndex = (((day + 3) % 7) + 7) % 7;
      const weekday = PROVIDER_PEAK_DAYS[weekdayIndex];
      if (
        window.days !== undefined &&
        (weekday === undefined || !window.days.includes(weekday))
      ) {
        continue;
      }
      const dayBaseSeconds = day * PROJECTION_SECONDS_PER_DAY;
      const windowStartMs = (dayBaseSeconds + openSeconds - offsetSeconds) * 1_000;
      const windowEndMs = (dayBaseSeconds + endSeconds - offsetSeconds) * 1_000;
      const clippedStart = Math.max(windowStartMs, fromMs, cursor);
      const clippedEnd = Math.min(windowEndMs, toMs, segmentEnd);
      if (clippedEnd > clippedStart) {
        intervals.push({
          startMs: clippedStart,
          endMs: clippedEnd,
          multiplier: window.multiplier,
        });
      }
    }
    if (segmentEnd >= toMs) break;
    cursor = segmentEnd;
    offsetSeconds = facts.offsetSecondsAt(cursor);
  }
  return intervals;
};

/** Input to the pure projection multiplier integral (GH-420). */
export type ProjectionMultiplierIntegralInput = {
  readonly fromMs: number;
  readonly toMs: number;
  readonly rules?: ProviderProfilePeakRules;
  readonly zoneFacts?: (zone: string) => ProviderZoneFacts | undefined;
};

/**
 * Integrate the effective projection multiplier schedule over `[fromMs, toMs)`
 * in seconds. Returns 0 for a non-positive interval, and the plain elapsed
 * seconds (multiplier 1) when no schedule or no window applies.
 */
export const integrateProjectionMultiplierSeconds = (
  input: ProjectionMultiplierIntegralInput,
): number => {
  const { fromMs, toMs } = input;
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs) || toMs <= fromMs) return 0;
  const plainSeconds = (toMs - fromMs) / 1_000;
  const windows = input.rules?.windows;
  if (windows === undefined || windows.length === 0) return plainSeconds;
  const resolveZoneFacts = input.zoneFacts ?? UTC_ONLY_PROJECTION_FACTS;
  const intervals: ProjectionMultiplierInterval[] = [];
  for (const window of windows) {
    const facts = resolveZoneFacts(normaliseZoneName(window.timezone));
    if (facts === undefined) continue;
    intervals.push(...projectionIntervalsForWindow(window, facts, fromMs, toMs));
  }
  if (intervals.length === 0) return plainSeconds;
  const points = new Set<number>([fromMs, toMs]);
  for (const interval of intervals) {
    if (interval.startMs > fromMs && interval.startMs < toMs) points.add(interval.startMs);
    if (interval.endMs > fromMs && interval.endMs < toMs) points.add(interval.endMs);
  }
  const ordered = [...points].sort((left, right) => left - right);
  let total = 0;
  for (let index = 0; index < ordered.length - 1; index += 1) {
    const start = ordered[index];
    const end = ordered[index + 1];
    if (start === undefined || end === undefined || end <= start) continue;
    let multiplier = 1;
    for (const interval of intervals) {
      if (interval.startMs <= start && start < interval.endMs) {
        if (interval.multiplier > multiplier) multiplier = interval.multiplier;
      }
    }
    total += ((end - start) / 1_000) * multiplier;
  }
  return total;
};
