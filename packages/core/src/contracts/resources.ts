type ResourceConfigOrigin =
  | {
      readonly layer:
        | "defaults"
        | "system"
        | "user-global"
        | "repository-committed"
        | "repository-local";
      readonly file: string;
      readonly line: number;
    }
  | { readonly layer: "environment"; readonly env: string }
  | { readonly layer: "cli"; readonly flag: string };

type ConfigNodeOrigins = Readonly<Record<string, ResourceConfigOrigin>>;

type ConfigFailure = {
  readonly kind: "config";
  readonly code: "config.value.invalid" | "config.key.unknown";
  readonly key: string;
  readonly layer?: ResourceConfigOrigin["layer"];
  readonly file?: string;
  readonly line?: number;
};

type Result<T, E> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E };

/**
 * The `delivery.resource.span.v1` / `delivery.resource.sample.v1` vocabulary
 * (GH-593 API-02, DEC-02..DEC-05).
 *
 * Runtime-neutral by construction: types and `as const` data only. Resource
 * accounting is opt-in host-local telemetry: a bounded span record for a
 * worker session, a gate run or a declared gate step, and a bounded host
 * sample interval carrying CPU-time delta and memory-used bytes. Every closed
 * vocabulary, bound, sink name and absence reason lives here so the pure
 * domain, the sink adapter, the gate helpers and the checks read one
 * declaration.
 */

/** The only home of the resource span record schema identifier. */
export const RESOURCE_SPAN_SCHEMA_ID = "delivery.resource.span.v1" as const;

/** The only home of the resource sample record schema identifier. */
export const RESOURCE_SAMPLE_SCHEMA_ID = "delivery.resource.sample.v1" as const;

/** The bounded JSONL record byte cap; an oversize record is refused. */
export const RESOURCE_RECORD_MAX_BYTES = 4096 as const;

/** The bounded metrics report resources section row cap. */
export const RESOURCE_REPORT_MAX_SPANS = 50 as const;

/** The host-local sink directory under the project state root. */
export const RESOURCE_DIRECTORY_NAME = "resource-accounting" as const;

/** The host-local JSONL sink file name under the change directory. */
export const RESOURCE_FILE_NAME = "resource-accounting.jsonl" as const;

/** The closed span-kind vocabulary. */
export const RESOURCE_SPAN_KINDS = ["worker", "gate", "gate-step"] as const;
export type ResourceSpanKind = (typeof RESOURCE_SPAN_KINDS)[number];

/** The closed span-status vocabulary: only an observed end is `closed`. */
export const RESOURCE_SPAN_STATUSES = ["closed", "unclosed"] as const;
export type ResourceSpanStatus = (typeof RESOURCE_SPAN_STATUSES)[number];

/** The closed coverage vocabulary (DEC-04). */
export const RESOURCE_COVERAGES = ["none", "complete", "partial", "shared"] as const;
export type ResourceCoverage = (typeof RESOURCE_COVERAGES)[number];

/** The closed coverage-status vocabulary (DEC-04). */
export const RESOURCE_COVERAGE_STATUSES = [
  "unknown",
  "zero",
  "measured",
  "partial",
  "shared",
] as const;
export type ResourceCoverageStatus = (typeof RESOURCE_COVERAGE_STATUSES)[number];

/** The closed absence-reason vocabulary for a missing or wholly damaged sink. */
export const RESOURCE_ABSENCE_REASONS = ["resource.sink-missing", "resource.sink-damaged"] as const;
export type ResourceAbsenceReason = (typeof RESOURCE_ABSENCE_REASONS)[number];

/** The closed omission reasons a bounded report section counts. */
export const RESOURCE_REPORT_OMISSION_REASONS = [
  "ref-mismatch",
  "outside-window",
  "span-cap",
  "malformed-line",
  "rejected-write",
  "lost-write",
  "retired",
  "truncated-write",
] as const;
export type ResourceReportOmissionReason = (typeof RESOURCE_REPORT_OMISSION_REASONS)[number];

/** One bounded worker, gate or declared-step span record. */
export type ResourceSpanRecord = {
  readonly schemaVersion: typeof RESOURCE_SPAN_SCHEMA_ID;
  readonly spanId: string;
  readonly kind: ResourceSpanKind;
  readonly changeRef: string;
  readonly attemptId?: string;
  readonly runId?: string;
  readonly sessionId?: string;
  readonly role?: string;
  readonly seat?: string;
  readonly harnessKind?: string;
  readonly gateId?: string;
  readonly headSha?: string;
  readonly tier?: string;
  readonly parentSpanId?: string;
  readonly stepId?: string;
  readonly startedAtMs: number;
  readonly endedAtMs?: number;
  readonly status: ResourceSpanStatus;
};

/** One bounded host sample interval record. */
export type ResourceSampleRecord = {
  readonly schemaVersion: typeof RESOURCE_SAMPLE_SCHEMA_ID;
  readonly intervalStartMs: number;
  readonly intervalEndMs: number;
  readonly cpuTimeDeltaMs: number;
  readonly memoryUsedBytes: number;
};

/** The attributable resource facts a unique join produces. */
export type ResourceSpanFacts = {
  readonly cpuTimeDeltaMs: number;
  readonly memoryUsedBytes: number;
};

/** Sink-persisted write and retirement counters surfaced in report omissions. */
export type ResourceSinkAccounting = {
  readonly rejectedWrites: number;
  readonly lostWrites: number;
  readonly retired: number;
  readonly truncatedWrites: number;
};

/** One span joined to its covering sample facts and declared coverage. */
export type ResourceJoinedSpan = {
  readonly span: ResourceSpanRecord;
  readonly facts?: ResourceSpanFacts;
  readonly coverage: ResourceCoverage;
  readonly status: ResourceCoverageStatus;
};

/** One bounded row of the metrics `resources` section. */
export type ResourceReportRow = {
  readonly spanId: string;
  readonly kind: ResourceSpanKind;
  readonly changeRef: string;
  readonly attemptId?: string;
  readonly runId?: string;
  readonly sessionId?: string;
  readonly role?: string;
  readonly seat?: string;
  readonly harnessKind?: string;
  readonly gateId?: string;
  readonly headSha?: string;
  readonly tier?: string;
  readonly parentSpanId?: string;
  readonly stepId?: string;
  readonly startedAtMs: number;
  readonly endedAtMs?: number;
  readonly spanStatus: ResourceSpanStatus;
  readonly coverage: ResourceCoverage;
  readonly status: ResourceCoverageStatus;
  readonly facts?: ResourceSpanFacts;
};

/** One counted omission over the closed report omission vocabulary. */
export type ResourceReportOmission = {
  readonly reason: ResourceReportOmissionReason;
  readonly count: number;
};

/** The classified absent metrics `resources` section. */
export type ResourceReportAbsent = {
  readonly state: "absent";
  readonly ref: string;
  readonly reason: ResourceAbsenceReason;
  readonly omitted: number;
  readonly omissions: readonly ResourceReportOmission[];
};

/** The bounded present metrics `resources` section. */
export type ResourceReportPresent = {
  readonly state: "present";
  readonly ref: string;
  readonly rows: readonly ResourceReportRow[];
  readonly coverage: ResourceCoverage;
  readonly status: ResourceCoverageStatus;
  readonly spanCount: number;
  readonly sampleCount: number;
  readonly omitted: number;
  readonly truncated: boolean;
  readonly omissions: readonly ResourceReportOmission[];
};

/** The additive tenth metrics `resources` section (DEC-05). */
export type ResourceReportSection = ResourceReportAbsent | ResourceReportPresent;

/** The shipped `resources` defaults (GH-593 DEC-01, OQ-01, DEC-14). */
export const RESOURCE_DEFAULTS = {
  enabled: false,
  sampleIntervalMs: 1000,
  retentionDays: 7,
  maxBytes: 16777216,
} as const;

/** The resolved, validated `resources` branch. */
export type ResourcesSettings = {
  readonly enabled: boolean;
  readonly sampleIntervalMs: number;
  readonly retentionDays: number;
  readonly maxBytes: number;
};

const RESOURCE_BRANCH_KEYS = ["enabled", "sampleIntervalMs", "retentionDays", "maxBytes"] as const;

const isPlainRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const resourceFailure = (
  code: ConfigFailure["code"],
  origins: ConfigNodeOrigins,
  key: string,
): Result<never, ConfigFailure> => {
  const origin = origins[key];
  return {
    ok: false,
    error: {
      kind: "config",
      code,
      key,
      ...(origin === undefined
        ? {}
        : origin.layer === "environment" || origin.layer === "cli"
          ? { layer: origin.layer }
          : { layer: origin.layer, file: origin.file, line: origin.line }),
    },
  };
};

const isPositiveSafeInteger = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0;

/**
 * Validate the `resources` branch fail closed and resolve its four settings.
 *
 * The schema resolver owns the type split first; this pure reader also validates
 * the boolean and positive safe integer domains and refuses
 * `config.value.invalid` naming `resources.<field>` (or `config.key.unknown`
 * for an unknown key) before any work begins. An absent branch resolves the
 * shipped defaults. This is the one declaration the domain, adapters and gate
 * helpers compose (DEC-14).
 */
export const resolveResourcesSettings = (
  values: Readonly<Record<string, unknown>>,
  origins: ConfigNodeOrigins = {},
): Result<ResourcesSettings, ConfigFailure> => {
  const branch = values.resources;
  if (branch === undefined) return { ok: true, value: { ...RESOURCE_DEFAULTS } };
  if (!isPlainRecord(branch)) {
    return resourceFailure("config.value.invalid", origins, "resources");
  }
  for (const key of Object.keys(branch)) {
    if (!RESOURCE_BRANCH_KEYS.some((declared) => declared === key)) {
      return resourceFailure("config.key.unknown", origins, `resources.${key}`);
    }
  }
  let enabled: boolean = RESOURCE_DEFAULTS.enabled;
  if (branch.enabled !== undefined) {
    if (typeof branch.enabled !== "boolean") {
      return resourceFailure("config.value.invalid", origins, "resources.enabled");
    }
    enabled = branch.enabled;
  }
  let sampleIntervalMs: number = RESOURCE_DEFAULTS.sampleIntervalMs;
  if (branch.sampleIntervalMs !== undefined) {
    if (!isPositiveSafeInteger(branch.sampleIntervalMs)) {
      return resourceFailure("config.value.invalid", origins, "resources.sampleIntervalMs");
    }
    sampleIntervalMs = branch.sampleIntervalMs;
  }
  let retentionDays: number = RESOURCE_DEFAULTS.retentionDays;
  if (branch.retentionDays !== undefined) {
    if (!isPositiveSafeInteger(branch.retentionDays)) {
      return resourceFailure("config.value.invalid", origins, "resources.retentionDays");
    }
    retentionDays = branch.retentionDays;
  }
  let maxBytes: number = RESOURCE_DEFAULTS.maxBytes;
  if (branch.maxBytes !== undefined) {
    if (!isPositiveSafeInteger(branch.maxBytes)) {
      return resourceFailure("config.value.invalid", origins, "resources.maxBytes");
    }
    maxBytes = branch.maxBytes;
  }
  return { ok: true, value: { enabled, sampleIntervalMs, retentionDays, maxBytes } };
};
