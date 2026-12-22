/**
 * The pure opt-in resource accounting rules (GH-593 API-01, API-03; DEC-01,
 * DEC-04, DEC-05).
 *
 * Pure by construction: resolved configuration values and bounded span/sample
 * records arrive as arguments; validated settings, record builders, the unique
 * overlap join, explicit coverage and the bounded report section come out. No
 * I/O, clock, environment, randomness or ambient state lives here.
 */
import {
  type ConfigFailure,
  type ConfigNodeOrigins,
  RESOURCE_REPORT_MAX_SPANS,
  RESOURCE_SAMPLE_SCHEMA_ID,
  RESOURCE_SPAN_SCHEMA_ID,
  type ResourceAbsenceReason,
  type ResourceCoverage,
  type ResourceCoverageStatus,
  type ResourceJoinedSpan,
  type ResourceReportAbsent,
  type ResourceReportOmission,
  type ResourceReportOmissionReason,
  type ResourceReportPresent,
  type ResourceReportRow,
  type ResourceReportSection,
  type ResourceSampleRecord,
  type ResourceSpanFacts,
  type ResourceSpanKind,
  type ResourceSpanRecord,
  type ResourceSpanStatus,
  type Result,
} from "#contracts";

/** The shipped `resources` defaults (DEC-01, OQ-01). */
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
 * shipped defaults.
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
    if (!(RESOURCE_BRANCH_KEYS as readonly string[]).includes(key)) {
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

/** The input of one bounded span record builder. */
export type ResourceSpanInput = {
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
  readonly status?: ResourceSpanStatus;
};

/**
 * Build one bounded span record. An observed end resolves `closed`; an absent
 * end resolves `unclosed` and never fabricates an `endedAtMs` value.
 */
export const buildResourceSpanRecord = (input: ResourceSpanInput): ResourceSpanRecord => ({
  schemaVersion: RESOURCE_SPAN_SCHEMA_ID,
  spanId: input.spanId,
  kind: input.kind,
  changeRef: input.changeRef,
  ...(input.attemptId === undefined ? {} : { attemptId: input.attemptId }),
  ...(input.runId === undefined ? {} : { runId: input.runId }),
  ...(input.sessionId === undefined ? {} : { sessionId: input.sessionId }),
  ...(input.role === undefined ? {} : { role: input.role }),
  ...(input.seat === undefined ? {} : { seat: input.seat }),
  ...(input.harnessKind === undefined ? {} : { harnessKind: input.harnessKind }),
  ...(input.gateId === undefined ? {} : { gateId: input.gateId }),
  ...(input.headSha === undefined ? {} : { headSha: input.headSha }),
  ...(input.tier === undefined ? {} : { tier: input.tier }),
  ...(input.parentSpanId === undefined ? {} : { parentSpanId: input.parentSpanId }),
  ...(input.stepId === undefined ? {} : { stepId: input.stepId }),
  startedAtMs: input.startedAtMs,
  ...(input.endedAtMs === undefined ? {} : { endedAtMs: input.endedAtMs }),
  status: input.status ?? (input.endedAtMs === undefined ? "unclosed" : "closed"),
});

/** The input of one bounded host sample record builder. */
export type ResourceSampleInput = {
  readonly intervalStartMs: number;
  readonly intervalEndMs: number;
  readonly cpuTimeDeltaMs: number;
  readonly memoryUsedBytes: number;
};

/** Build one bounded host sample interval record. */
export const buildResourceSampleRecord = (input: ResourceSampleInput): ResourceSampleRecord => ({
  schemaVersion: RESOURCE_SAMPLE_SCHEMA_ID,
  intervalStartMs: input.intervalStartMs,
  intervalEndMs: input.intervalEndMs,
  cpuTimeDeltaMs: input.cpuTimeDeltaMs,
  memoryUsedBytes: input.memoryUsedBytes,
});

const intervalsOverlap = (span: ResourceSpanRecord, sample: ResourceSampleRecord): boolean => {
  if (sample.intervalEndMs <= sample.intervalStartMs) return false;
  if (sample.intervalEndMs <= span.startedAtMs) return false;
  if (span.endedAtMs !== undefined && sample.intervalStartMs >= span.endedAtMs) return false;
  return true;
};

const coversSpan = (
  span: ResourceSpanRecord,
  samples: readonly ResourceSampleRecord[],
): boolean => {
  if (span.endedAtMs === undefined) return false;
  const sorted = [...samples].sort((left, right) => left.intervalStartMs - right.intervalStartMs);
  let coveredUntil = span.startedAtMs;
  for (const sample of sorted) {
    if (sample.intervalStartMs > coveredUntil) return false;
    if (sample.intervalEndMs > coveredUntil) coveredUntil = sample.intervalEndMs;
    if (coveredUntil >= span.endedAtMs) return true;
  }
  return coveredUntil >= span.endedAtMs;
};

const sumFacts = (samples: readonly ResourceSampleRecord[]): ResourceSpanFacts => ({
  cpuTimeDeltaMs: samples.reduce((total, sample) => total + sample.cpuTimeDeltaMs, 0),
  memoryUsedBytes: samples.reduce((total, sample) => total + sample.memoryUsedBytes, 0),
});

/**
 * Join host sample intervals to spans (DEC-04).
 *
 * A sample overlapping exactly one span contributes its CPU-time delta and
 * memory-used bytes to that span. A sample overlapping two or more spans marks
 * every affected span `shared` and contributes no per-span value. A span with
 * no covering sample is `none`/`unknown` with absent facts; a closed span whose
 * unique samples contiguous-cover it is `complete`/`zero` when both sums are
 * zero and `complete`/`measured` otherwise; a gap or an unclosed boundary is
 * `partial`/`partial`. Values are never guessed or split.
 */
export const joinResourceSamples = (
  spans: readonly ResourceSpanRecord[],
  samples: readonly ResourceSampleRecord[],
): readonly ResourceJoinedSpan[] => {
  const unique = spans.map((): ResourceSampleRecord[] => []);
  const shared = spans.map(() => false);
  for (const sample of samples) {
    const overlapping: number[] = [];
    for (let index = 0; index < spans.length; index += 1) {
      const span = spans[index];
      if (span !== undefined && intervalsOverlap(span, sample)) overlapping.push(index);
    }
    if (overlapping.length === 1) {
      const index = overlapping[0];
      if (index !== undefined) unique[index]?.push(sample);
    } else if (overlapping.length > 1) {
      for (const index of overlapping) shared[index] = true;
    }
  }
  return spans.map((span, index) => {
    if (shared[index] === true) {
      return { span, coverage: "shared", status: "shared" };
    }
    const covering = unique[index] ?? [];
    if (covering.length === 0) {
      return { span, coverage: "none", status: "unknown" };
    }
    const facts = sumFacts(covering);
    if (!coversSpan(span, covering)) {
      return { span, facts, coverage: "partial", status: "partial" };
    }
    const zero = facts.cpuTimeDeltaMs === 0 && facts.memoryUsedBytes === 0;
    return {
      span,
      facts,
      coverage: "complete",
      status: zero ? "zero" : "measured",
    };
  });
};

/** The input of the bounded metrics `resources` section builder. */
export type ResourceReportInput = {
  readonly ref: string;
  readonly spans: readonly ResourceSpanRecord[];
  readonly samples: readonly ResourceSampleRecord[];
  readonly absence?: ResourceAbsenceReason;
  readonly damagedLines?: number;
  readonly windowStartMs?: number;
  readonly windowEndMs?: number;
  readonly maxSpans?: number;
};

const OMISSION_ORDER: readonly ResourceReportOmissionReason[] = [
  "ref-mismatch",
  "outside-window",
  "span-cap",
  "malformed-line",
];

const buildOmissions = (
  counts: Readonly<Record<ResourceReportOmissionReason, number>>,
): readonly ResourceReportOmission[] =>
  OMISSION_ORDER.flatMap((reason) => {
    const count = counts[reason];
    return count > 0 ? [{ reason, count }] : [];
  });

const totalOmitted = (omissions: readonly ResourceReportOmission[]): number =>
  omissions.reduce((total, omission) => total + omission.count, 0);

const spanOverlapsWindow = (
  span: ResourceSpanRecord,
  startMs: number | undefined,
  endMs: number | undefined,
): boolean => {
  if (startMs !== undefined && span.endedAtMs !== undefined && span.endedAtMs < startMs) {
    return false;
  }
  if (endMs !== undefined && span.startedAtMs > endMs) return false;
  return true;
};

const toReportRow = (joined: ResourceJoinedSpan): ResourceReportRow => {
  const span = joined.span;
  return {
    spanId: span.spanId,
    kind: span.kind,
    changeRef: span.changeRef,
    ...(span.attemptId === undefined ? {} : { attemptId: span.attemptId }),
    ...(span.runId === undefined ? {} : { runId: span.runId }),
    ...(span.sessionId === undefined ? {} : { sessionId: span.sessionId }),
    ...(span.role === undefined ? {} : { role: span.role }),
    ...(span.seat === undefined ? {} : { seat: span.seat }),
    ...(span.harnessKind === undefined ? {} : { harnessKind: span.harnessKind }),
    ...(span.gateId === undefined ? {} : { gateId: span.gateId }),
    ...(span.headSha === undefined ? {} : { headSha: span.headSha }),
    ...(span.tier === undefined ? {} : { tier: span.tier }),
    ...(span.parentSpanId === undefined ? {} : { parentSpanId: span.parentSpanId }),
    ...(span.stepId === undefined ? {} : { stepId: span.stepId }),
    startedAtMs: span.startedAtMs,
    ...(span.endedAtMs === undefined ? {} : { endedAtMs: span.endedAtMs }),
    spanStatus: span.status,
    coverage: joined.coverage,
    status: joined.status,
    ...(joined.facts === undefined ? {} : { facts: joined.facts }),
  };
};

const aggregateCoverage = (
  rows: readonly ResourceReportRow[],
): { readonly coverage: ResourceCoverage; readonly status: ResourceCoverageStatus } => {
  if (rows.length === 0) return { coverage: "none", status: "unknown" };
  if (rows.some((row) => row.coverage === "shared")) {
    return { coverage: "shared", status: "shared" };
  }
  if (rows.some((row) => row.coverage === "partial")) {
    return { coverage: "partial", status: "partial" };
  }
  if (rows.some((row) => row.coverage === "none")) {
    return rows.every((row) => row.coverage === "none")
      ? { coverage: "none", status: "unknown" }
      : { coverage: "partial", status: "partial" };
  }
  const zero = rows.every((row) => row.status === "zero");
  return { coverage: "complete", status: zero ? "zero" : "measured" };
};

/**
 * Build the additive bounded tenth metrics `resources` section (DEC-05).
 *
 * An absent sink carries its classified absence reason and is never zero. A
 * present section filters spans to the requested ref and optional numeric
 * window, joins them uniquely to the samples, bounds the rows to
 * `RESOURCE_REPORT_MAX_SPANS`, and counts every omission (ref mismatch,
 * outside window, span cap and damaged lines).
 */
export const buildResourceReport = (input: ResourceReportInput): ResourceReportSection => {
  const damagedLines = input.damagedLines ?? 0;
  if (input.absence !== undefined) {
    const omissions = buildOmissions({
      "ref-mismatch": 0,
      "outside-window": 0,
      "span-cap": 0,
      "malformed-line": damagedLines,
    });
    const absent: ResourceReportAbsent = {
      state: "absent",
      ref: input.ref,
      reason: input.absence,
      omitted: totalOmitted(omissions),
      omissions,
    };
    return absent;
  }
  let refMismatch = 0;
  let outsideWindow = 0;
  const matched: ResourceSpanRecord[] = [];
  for (const span of input.spans) {
    if (span.changeRef !== input.ref) {
      refMismatch += 1;
      continue;
    }
    if (!spanOverlapsWindow(span, input.windowStartMs, input.windowEndMs)) {
      outsideWindow += 1;
      continue;
    }
    matched.push(span);
  }
  const maxSpans = Math.max(1, input.maxSpans ?? RESOURCE_REPORT_MAX_SPANS);
  const ordered = [...matched].sort(
    (left, right) =>
      left.startedAtMs - right.startedAtMs || left.spanId.localeCompare(right.spanId),
  );
  const cap = Math.min(maxSpans, RESOURCE_REPORT_MAX_SPANS);
  const kept = ordered.slice(0, cap);
  const spanCap = ordered.length - kept.length;
  const joined = joinResourceSamples(kept, input.samples);
  const rows = joined.map(toReportRow);
  const omissions = buildOmissions({
    "ref-mismatch": refMismatch,
    "outside-window": outsideWindow,
    "span-cap": spanCap,
    "malformed-line": damagedLines,
  });
  const aggregate = aggregateCoverage(rows);
  const present: ResourceReportPresent = {
    state: "present",
    ref: input.ref,
    rows,
    coverage: aggregate.coverage,
    status: aggregate.status,
    spanCount: matched.length,
    sampleCount: input.samples.length,
    omitted: totalOmitted(omissions),
    truncated: spanCap > 0,
    omissions,
  };
  return present;
};
