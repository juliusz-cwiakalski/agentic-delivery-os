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
