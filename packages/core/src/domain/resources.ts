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
  RESOURCE_REPORT_MAX_SPANS,
  RESOURCE_REPORT_OMISSION_REASONS,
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
  type ResourceSinkAccounting,
  type ResourceSpanFacts,
  type ResourceSpanKind,
  type ResourceSpanRecord,
  type ResourceSpanStatus,
} from "#contracts";

export {
  RESOURCE_DEFAULTS,
  type ResourcesSettings,
  resolveResourcesSettings,
} from "#contracts";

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

const intervalsOverlap = (
  spanStartMs: number,
  spanEndMs: number,
  sample: ResourceSampleRecord,
): boolean => {
  if (sample.intervalEndMs <= sample.intervalStartMs) return false;
  if (sample.intervalEndMs <= spanStartMs) return false;
  if (sample.intervalStartMs >= spanEndMs) return false;
  return true;
};

const coversSpan = (
  span: ResourceSpanRecord,
  samples: readonly ResourceSampleRecord[],
): boolean => {
  if (span.endedAtMs === undefined) return false;
  const spanEnd = Math.max(span.startedAtMs, span.endedAtMs);
  const sorted = [...samples].sort((left, right) => left.intervalStartMs - right.intervalStartMs);
  let coveredUntil = span.startedAtMs;
  for (const sample of sorted) {
    if (sample.intervalStartMs > coveredUntil) return false;
    if (sample.intervalEndMs > coveredUntil) coveredUntil = sample.intervalEndMs;
    if (coveredUntil >= spanEnd) return true;
  }
  return coveredUntil >= spanEnd;
};

const sumFacts = (samples: readonly ResourceSampleRecord[]): ResourceSpanFacts => ({
  cpuTimeDeltaMs: samples.reduce((total, sample) => total + sample.cpuTimeDeltaMs, 0),
  memoryUsedBytes: samples.reduce((total, sample) => total + sample.memoryUsedBytes, 0),
});

type JoinNode = {
  readonly index: number;
  readonly span: ResourceSpanRecord;
  parent: number | undefined;
  readonly children: number[];
  effectiveEndMs: number;
};

const resolveJoinTree = (
  spans: readonly ResourceSpanRecord[],
  samples: readonly ResourceSampleRecord[],
): readonly JoinNode[] => {
  const idToIndex = new Map<string, number>();
  for (let index = 0; index < spans.length; index += 1) {
    const span = spans[index];
    if (span !== undefined && !idToIndex.has(span.spanId)) idToIndex.set(span.spanId, index);
  }
  const nodes: JoinNode[] = spans.map((span, index) => ({
    index,
    span,
    parent: undefined,
    children: [],
    effectiveEndMs:
      span.endedAtMs === undefined ? span.startedAtMs : Math.max(span.startedAtMs, span.endedAtMs),
  }));
  for (const node of nodes) {
    const parentId = node.span.parentSpanId;
    if (parentId === undefined) continue;
    const parentIndex = idToIndex.get(parentId);
    if (parentIndex === undefined || parentIndex === node.index) continue;
    const parentNode = nodes[parentIndex];
    if (parentNode === undefined) continue;
    // Refuse a cycle rather than inventing a hierarchy that does not terminate.
    let cursor: number | undefined = parentIndex;
    let cyclic = false;
    while (cursor !== undefined) {
      if (cursor === node.index) {
        cyclic = true;
        break;
      }
      cursor = nodes[cursor]?.parent;
    }
    if (cyclic) continue;
    node.parent = parentIndex;
    parentNode.children.push(node.index);
  }
  const isAncestor = (ancestorIndex: number, descendantIndex: number): boolean => {
    let cursor = nodes[descendantIndex]?.parent;
    while (cursor !== undefined) {
      if (cursor === ancestorIndex) return true;
      cursor = nodes[cursor]?.parent;
    }
    return false;
  };
  const related = (left: number, right: number): boolean =>
    left === right || isAncestor(left, right) || isAncestor(right, left);
  let horizonMs = 0;
  for (const node of nodes) {
    horizonMs = Math.max(horizonMs, node.span.startedAtMs);
    if (node.span.endedAtMs !== undefined) {
      horizonMs = Math.max(horizonMs, node.span.endedAtMs);
    }
  }
  // The observed horizon includes every sample end so an unclosed span is
  // bounded to what was actually observed, never to an invented end.
  for (const sample of samples) {
    if (Number.isFinite(sample.intervalEndMs)) {
      horizonMs = Math.max(horizonMs, sample.intervalEndMs);
    }
  }
  for (const node of nodes) {
    if (node.span.endedAtMs !== undefined) continue;
    let boundary = horizonMs;
    for (const other of nodes) {
      if (other.index === node.index || related(node.index, other.index)) continue;
      if (other.span.startedAtMs > node.span.startedAtMs) {
        boundary = Math.min(boundary, other.span.startedAtMs);
      }
    }
    node.effectiveEndMs = Math.max(node.span.startedAtMs, boundary);
  }
  return nodes;
};

/**
 * Join host sample intervals to spans (GH-593 DEC-04, DEC-11).
 *
 * Nested parent/child spans are a hierarchy, not contention: an interval
 * covering a span and its own descendant attributes to the deepest active
 * descendant, and a parent's facts aggregate its descendant and self intervals
 * with no double counting. Only intervals covering spans outside an
 * ancestor-descendant relation (siblings, two gate runs, worker plus gate) mark
 * every affected spanning span `shared` with no per-span value. An unclosed span
 * is bounded to its observed boundary (never the observation horizon beyond the
 * next unrelated span) so it never poisons later spans and keeps its
 * partial/unclosed coverage. A span with no covering interval is `none`/`unknown`
 * with absent facts; a closed uniquely covered span is `complete`/`zero` when
 * both sums are zero and `complete`/`measured` otherwise; a gap or an unclosed
 * boundary is `partial`/`partial`. Values are never guessed or split.
 */
export const joinResourceSamples = (
  spans: readonly ResourceSpanRecord[],
  samples: readonly ResourceSampleRecord[],
): readonly ResourceJoinedSpan[] => {
  const nodes = resolveJoinTree(spans, samples);
  const isAncestor = (ancestorIndex: number, descendantIndex: number): boolean => {
    let cursor = nodes[descendantIndex]?.parent;
    while (cursor !== undefined) {
      if (cursor === ancestorIndex) return true;
      cursor = nodes[cursor]?.parent;
    }
    return false;
  };
  const subtreeSamples = nodes.map((): ResourceSampleRecord[] => []);
  const shared = nodes.map(() => false);
  for (const sample of samples) {
    const overlapping: number[] = [];
    for (const node of nodes) {
      if (intervalsOverlap(node.span.startedAtMs, node.effectiveEndMs, sample)) {
        overlapping.push(node.index);
      }
    }
    if (overlapping.length === 0) continue;
    const leaves = overlapping.filter(
      (candidate) =>
        !overlapping.some((other) => other !== candidate && isAncestor(candidate, other)),
    );
    if (leaves.length === 1) {
      const leaf = leaves[0];
      if (leaf === undefined) continue;
      let cursor: number | undefined = leaf;
      const seen = new Set<number>();
      while (cursor !== undefined && !seen.has(cursor)) {
        seen.add(cursor);
        subtreeSamples[cursor]?.push(sample);
        cursor = nodes[cursor]?.parent;
      }
    } else {
      for (const index of overlapping) shared[index] = true;
    }
  }
  return nodes.map((node, index) => {
    const span = node.span;
    if (shared[index] === true) {
      return { span, coverage: "shared", status: "shared" };
    }
    const covering = subtreeSamples[index] ?? [];
    if (covering.length === 0) {
      return { span, coverage: "none", status: "unknown" };
    }
    const facts = sumFacts(covering);
    if (span.endedAtMs === undefined || !coversSpan(span, covering)) {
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
  readonly accounting?: ResourceSinkAccounting;
  readonly windowStartMs?: number;
  readonly windowEndMs?: number;
  readonly maxSpans?: number;
};

const OMISSION_ORDER: readonly ResourceReportOmissionReason[] = RESOURCE_REPORT_OMISSION_REASONS;

const emptyOmissionCounts = (): Record<ResourceReportOmissionReason, number> => ({
  "ref-mismatch": 0,
  "outside-window": 0,
  "span-cap": 0,
  "malformed-line": 0,
  "rejected-write": 0,
  "lost-write": 0,
  retired: 0,
  "truncated-write": 0,
});

const accountingCounts = (
  accounting: ResourceSinkAccounting | undefined,
): Readonly<Record<ResourceReportOmissionReason, number>> => ({
  ...emptyOmissionCounts(),
  "rejected-write": accounting?.rejectedWrites ?? 0,
  "lost-write": accounting?.lostWrites ?? 0,
  retired: accounting?.retired ?? 0,
  "truncated-write": accounting?.truncatedWrites ?? 0,
});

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
      ...accountingCounts(input.accounting),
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
  const spanCap = ordered.length - cap;
  // Join over every matched span BEFORE the bounded row cap so a span hidden
  // below the cap still marks a reported span shared (DEC-11).
  const joined = joinResourceSamples(ordered, input.samples);
  const rows = joined.slice(0, cap).map(toReportRow);
  const omissions = buildOmissions({
    ...accountingCounts(input.accounting),
    "ref-mismatch": refMismatch,
    "outside-window": outsideWindow,
    "span-cap": spanCap,
    "malformed-line": damagedLines,
  });
  const accountingOmitted =
    (input.accounting?.rejectedWrites ?? 0) +
    (input.accounting?.lostWrites ?? 0) +
    (input.accounting?.retired ?? 0) +
    (input.accounting?.truncatedWrites ?? 0);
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
    truncated: spanCap > 0 || accountingOmitted > 0,
    omissions,
  };
  return present;
};
