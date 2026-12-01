/**
 * The measurement cost row (GH-434 F-9; DM-8, appendix D; AC-F9-1, AC-F9-4).
 *
 * One `changes[]` row per change folder: the retained `pm_notes`, the cost block
 * (the four figures, the aggregates and the join manifest provenance) and the
 * closed status with its missing-source reason. Aggregates and provenance only:
 * never a per-session figure and never an absolute host path.
 */
import {
  COST_METRIC_IDS,
  type MeasurementChangeRow,
  type MeasurementCostBlock,
  type MeasurementCostPerGate,
  type MeasurementCostPerPhase,
  type MeasurementCostPerSeat,
  type MetricStatus,
} from "#contracts";

/** The cost facts the row builder consumes; every value is already computed. */
export type MeasurementCostFacts = {
  readonly status: MetricStatus;
  readonly figures: Readonly<Record<string, number>>;
  readonly perPhase: readonly MeasurementCostPerPhase[];
  readonly perSeat: readonly MeasurementCostPerSeat[];
  readonly perGate: readonly MeasurementCostPerGate[];
  readonly capsuleEventKeys: readonly string[];
  readonly runIds: readonly string[];
  readonly missingSource?: string;
};

/** Build the additive cost block. */
export const buildMeasurementCostBlock = (facts: MeasurementCostFacts): MeasurementCostBlock => ({
  status: facts.status,
  fourFigures: {
    "MET-TOKENS-PHASE": facts.figures["MET-TOKENS-PHASE"] ?? 0,
    "MET-TOKENS-GATE": facts.figures["MET-TOKENS-GATE"] ?? 0,
    "MET-CATCHES-GATE": facts.figures["MET-CATCHES-GATE"] ?? 0,
    "MET-ROUNDS-GATE": facts.figures["MET-ROUNDS-GATE"] ?? 0,
  },
  perPhase: facts.perPhase,
  perSeat: facts.perSeat,
  perGate: facts.perGate,
  provenance: {
    capsuleEventKeys: [...facts.capsuleEventKeys].sort(),
    runIds: [...facts.runIds].sort(),
  },
  ...(facts.missingSource === undefined ? {} : { missingSource: facts.missingSource }),
});

/** Build one `changes[]` row keyed by its folder. */
export const buildMeasurementRow = (input: {
  readonly ref: string;
  readonly changeFolder: string | null;
  readonly pmNotes?: string;
  readonly cost: MeasurementCostBlock;
}): MeasurementChangeRow => ({
  ref: input.ref,
  change_folder: input.changeFolder,
  ...(input.pmNotes === undefined ? {} : { pm_notes: input.pmNotes }),
  cost: input.cost,
});

/** Derive the change folder from a retained pm-notes path (its parent). */
export const deriveChangeFolder = (pmNotes: string | undefined): string | null => {
  if (pmNotes === undefined) return null;
  const index = pmNotes.lastIndexOf("/");
  return index <= 0 ? null : pmNotes.slice(0, index);
};

/** The identity a row is keyed by. */
export const measurementRowKey = (row: MeasurementChangeRow): string | null => row.change_folder;

/**
 * Append one row idempotently: an existing row with the same folder is
 * `already-present` and the document is returned byte-identically.
 */
export type MeasurementAppendResult = {
  readonly outcome: "appended" | "already-present";
  readonly document: unknown;
};

/** The minimal document shape the append reads (everything else is preserved). */
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const appendMeasurementRow = (
  document: unknown,
  row: MeasurementChangeRow,
): MeasurementAppendResult => {
  if (!isRecord(document)) return { outcome: "appended", document };
  const changes = Array.isArray(document.changes) ? (document.changes as unknown[]) : [];
  const folder = measurementRowKey(row);
  const present =
    folder !== null && changes.some((entry) => isRecord(entry) && entry.change_folder === folder);
  if (present) return { outcome: "already-present", document };
  return { outcome: "appended", document: { ...document, changes: [...changes, row] } };
};

/** The four figure ids in their declared order (read by the row and tests). */
export const measurementFigureIds = (): readonly (typeof COST_METRIC_IDS)[number][] => [
  ...COST_METRIC_IDS,
];

/**
 * Derive the DM-8 aggregates from the join (GH-434 F-9; AC-F9-1).
 *
 * Per-phase sessions/tokens/minutes and per-gate rounds/findings/materiality come
 * from the authoritative `runId` attribution; nothing is invented for a phase or
 * gate the join did not observe.
 */
export const measurementAggregates = (join: {
  readonly phases: readonly {
    readonly phase: string;
    readonly tokensByClass: Readonly<Record<string, number>>;
    readonly sessions: number;
    readonly minutes: number | null;
  }[];
  readonly gates: readonly {
    readonly gateSet: string;
    readonly rounds: number;
    readonly findingsByCategory: Readonly<Record<string, number>>;
    readonly materiality: Readonly<Record<string, number>>;
  }[];
}): {
  readonly perPhase: readonly MeasurementCostPerPhase[];
  readonly perGate: readonly MeasurementCostPerGate[];
} => ({
  perPhase: join.phases.map((entry) => ({
    phase: entry.phase,
    sessions: entry.sessions,
    inputTokens: entry.tokensByClass.input ?? null,
    outputTokens: entry.tokensByClass.output ?? null,
    cacheTokens:
      entry.tokensByClass.cacheRead === undefined && entry.tokensByClass.cacheWrite === undefined
        ? null
        : (entry.tokensByClass.cacheRead ?? 0) + (entry.tokensByClass.cacheWrite ?? 0),
    minutes: entry.minutes,
  })),
  perGate: join.gates.map((entry) => ({
    gateSet: entry.gateSet,
    rounds: entry.rounds,
    findingsByCategory: entry.findingsByCategory,
    materiality: entry.materiality,
  })),
});

/** The distinct per-seat harness/model identities the captured records name. */
export const measurementSeats = (
  records: readonly { readonly harnessKind: string; readonly model: string }[],
): readonly MeasurementCostPerSeat[] => {
  const seen = new Set<string>();
  const seats: MeasurementCostPerSeat[] = [];
  for (const record of records) {
    const key = `${record.harnessKind}\u0000${record.model}`;
    if (seen.has(key)) continue;
    seen.add(key);
    seats.push({ harness: record.harnessKind, model: record.model });
  }
  return seats.sort((left, right) =>
    `${left.harness}/${left.model}`.localeCompare(`${right.harness}/${right.model}`, "en"),
  );
};

/** The status the join's own facts support (AC-F9-4, DEC-14). */
export const measurementStatus = (join: {
  readonly basis: {
    readonly telemetryRecords: number;
    readonly capsuleEvents: number;
    readonly unattributed: number;
    readonly missing: number;
    readonly ambiguous: number;
  };
}): MetricStatus => {
  if (join.basis.telemetryRecords === 0 && join.basis.capsuleEvents === 0) return "UNAVAILABLE";
  const incomplete = join.basis.unattributed + join.basis.missing + join.basis.ambiguous;
  return incomplete > 0 ? "PARTIAL" : "MEASURED";
};

/** The named missing-source reason a non-measured row carries. */
export const measurementMissingSource = (
  join: {
    readonly basis: {
      readonly telemetryRecords: number;
      readonly capsuleEvents: number;
      readonly unattributed: number;
      readonly missing: number;
      readonly ambiguous: number;
    };
  },
  status: MetricStatus,
): string | undefined => {
  if (status === "MEASURED") return undefined;
  if (status === "UNAVAILABLE") return "no captured telemetry and no capsule event for this change";
  return `incomplete attribution: unattributed=${String(join.basis.unattributed)} missing=${String(join.basis.missing)} ambiguous=${String(join.basis.ambiguous)}`;
};
