/**
 * The `runId` telemetry join (GH-434 F-7; DM-6, appendix C; AC-F7-1..AC-F7-4).
 *
 * A pure fold beside the delivered spend fold: each telemetry record is
 * attributed by its `runId` to exactly one phase or gate event, or listed as
 * `unattributed`/`ambiguous`; a phase or gate event with no record is `missing`.
 * No value is guessed, zero-filled, split or silently dropped.
 */
import type {
  SpendAttributionDivergence,
  SpendJoinAmbiguous,
  SpendJoinBasis,
  SpendJoinGate,
  SpendJoinMissing,
  SpendJoinPhase,
  SpendJoinResult,
  SpendJoinUnattributed,
  SpendTokenTotals,
} from "#contracts";
import { SPEND_JOIN_SCHEMA_ID } from "#contracts";

/**
 * One captured telemetry record, already reduced to its class totals.
 *
 * A class the record does not carry is absent from the map; the join reports it
 * as an absent class rather than folding a zero into the sum, and `minutes` is
 * present only when the record carried a sourced duration (NFR-7).
 */
export type SpendJoinRecord = {
  readonly runId: string;
  readonly tokensByClass: Readonly<Partial<SpendTokenTotals>>;
  readonly sessions: number;
  readonly minutes?: number;
};

/** One capsule event the join attributes against. */
export type SpendJoinPhaseEvent = {
  readonly kind: "phase.transition";
  readonly runId: string;
  readonly phase: string;
};

/** One gate event the join attributes against. */
export type SpendJoinGateEvent = {
  readonly kind: "gate.outcome";
  readonly runId: string;
  readonly gateSet: string;
  readonly phase?: string;
  readonly rounds: number;
  readonly findingsByCategory?: Readonly<Record<string, number>>;
  readonly materiality?: Readonly<Record<string, number>>;
};

/** One join event. */
export type SpendJoinEvent = SpendJoinPhaseEvent | SpendJoinGateEvent;

/** The one declared report-total a divergence compares against. */
export type SpendJoinReportPhase = {
  readonly phase: string;
  readonly tokens: number;
};

/** The join input; every fact is injected. */
export type SpendJoinInput = {
  readonly ref: string;
  readonly records: readonly SpendJoinRecord[];
  readonly events: readonly SpendJoinEvent[];
  /** The embedded report's capture-time per-phase totals (not authoritative). */
  readonly reportPhases?: readonly SpendJoinReportPhase[];
};

const TOKEN_CLASSES = ["input", "output", "cacheRead", "cacheWrite", "reasoning"] as const;

/** The aggregation accumulator: a class that no record carries stays absent. */
const emptyTotals = (): Record<string, number> => ({});

const addTotals = (
  left: Readonly<Record<string, number>>,
  right: Readonly<Partial<SpendTokenTotals>>,
): Record<string, number> => {
  const sum = { ...left };
  for (const [key, value] of Object.entries(right)) {
    sum[key] = (sum[key] ?? 0) + value;
  }
  return sum;
};

const totalOf = (totals: Readonly<Record<string, number>>): number =>
  Object.values(totals).reduce((sum, value) => sum + value, 0);

const totalsOf = (record: Record<string, number>): SpendTokenTotals => ({
  input: record.input ?? 0,
  output: record.output ?? 0,
  reasoning: record.reasoning ?? 0,
  cacheRead: record.cacheRead ?? 0,
  cacheWrite: record.cacheWrite ?? 0,
});

const emptyBasis = (): SpendJoinBasis => ({
  telemetryRecords: 0,
  capsuleEvents: 0,
  attributed: 0,
  unattributed: 0,
  missing: 0,
  ambiguous: 0,
});

/**
 * Run the join.
 *
 * Candidates are computed per record by exact `runId`; a record with exactly one
 * candidate is attributed, and the same event seen twice by one record is one
 * candidate, never an ambiguity.
 */
export const joinSpendByRunId = (input: SpendJoinInput): SpendJoinResult => {
  const basis = {
    ...emptyBasis(),
    telemetryRecords: input.records.length,
    capsuleEvents: input.events.length,
  };
  const phases = new Map<
    string,
    {
      totals: Record<string, number>;
      presentClasses: Set<string>;
      sessions: number;
      minutes: number | null;
      runIds: string[];
    }
  >();
  const gates = new Map<
    string,
    {
      totals: Record<string, number>;
      rounds: number;
      findings: Record<string, number>;
      materiality: Record<string, number>;
      phase?: string;
      runIds: string[];
    }
  >();
  const unattributed: SpendJoinUnattributed[] = [];
  const ambiguous: SpendJoinAmbiguous[] = [];
  const recordingRunIds = new Set(input.records.map((record) => record.runId));
  const eventsByRunId = new Map<string, SpendJoinEvent[]>();
  for (const event of input.events) {
    const bucket = eventsByRunId.get(event.runId);
    if (bucket === undefined) {
      eventsByRunId.set(event.runId, [event]);
    } else {
      bucket.push(event);
    }
  }

  for (const record of input.records) {
    const seenCandidates = new Set<string>();
    const candidates = (eventsByRunId.get(record.runId) ?? []).filter((event) => {
      if (event.runId !== record.runId) return false;
      const identity =
        event.kind === "phase.transition"
          ? `phase:${event.phase}:${event.runId}`
          : `gate:${event.gateSet}:${event.runId}`;
      if (seenCandidates.has(identity)) return false;
      seenCandidates.add(identity);
      return true;
    });
    if (candidates.length === 0) {
      unattributed.push({
        runId: record.runId,
        tokensByClass: record.tokensByClass,
        reason: "no phase or gate event carries this runId",
      });
      continue;
    }
    if (candidates.length > 1) {
      ambiguous.push({
        runId: record.runId,
        candidates: candidates.map((event) =>
          event.kind === "phase.transition" ? `phase:${event.phase}` : `gate:${event.gateSet}`,
        ),
      });
      continue;
    }
    const event = candidates[0] as SpendJoinEvent;
    basis.attributed = basis.attributed + 1;
    if (event.kind === "phase.transition") {
      const entry = phases.get(event.phase) ?? {
        totals: emptyTotals(),
        presentClasses: new Set<string>(),
        sessions: 0,
        minutes: null,
        runIds: [],
      };
      entry.totals = addTotals(entry.totals, record.tokensByClass);
      for (const tokenClass of Object.keys(record.tokensByClass)) {
        entry.presentClasses.add(tokenClass);
      }
      entry.sessions += record.sessions;
      if (record.minutes !== undefined) entry.minutes = (entry.minutes ?? 0) + record.minutes;
      entry.runIds.push(record.runId);
      phases.set(event.phase, entry);
      continue;
    }
    const key = `${event.gateSet}`;
    const entry = gates.get(key) ?? {
      totals: emptyTotals(),
      rounds: 0,
      findings: {},
      materiality: {},
      ...(event.phase === undefined ? {} : { phase: event.phase }),
      runIds: [],
    };
    entry.totals = addTotals(entry.totals, record.tokensByClass);
    entry.rounds += event.rounds;
    for (const [category, count] of Object.entries(event.findingsByCategory ?? {})) {
      entry.findings[category] = (entry.findings[category] ?? 0) + count;
    }
    for (const [level, count] of Object.entries(event.materiality ?? {})) {
      entry.materiality[level] = (entry.materiality[level] ?? 0) + count;
    }
    entry.runIds.push(record.runId);
    gates.set(key, entry);
  }

  basis.unattributed = unattributed.length;
  basis.ambiguous = ambiguous.length;

  const missing: SpendJoinMissing[] = [];
  for (const event of input.events) {
    if (recordingRunIds.has(event.runId)) continue;
    if (event.kind === "phase.transition") {
      missing.push({
        dimension: "phase",
        key: event.phase,
        runId: event.runId,
        reason: "no telemetry record carries this runId",
      });
    } else {
      missing.push({
        dimension: "gate",
        key: event.gateSet,
        runId: event.runId,
        reason: "no telemetry record carries this runId",
      });
    }
  }
  basis.missing = missing.length;

  const phaseEntries: SpendJoinPhase[] = [...phases.entries()]
    .sort(([left], [right]) => left.localeCompare(right, "en"))
    .map(([phase, entry]) => ({
      phase,
      tokensByClass: totalsOf(entry.totals),
      absentClasses: TOKEN_CLASSES.filter((tokenClass) => !entry.presentClasses.has(tokenClass)),
      sessions: entry.sessions,
      minutes: entry.minutes,
      runIds: entry.runIds,
    }));
  const gateEntries: SpendJoinGate[] = [...gates.entries()]
    .sort(([left], [right]) => left.localeCompare(right, "en"))
    .map(([gateSet, entry]) => ({
      gateSet,
      ...(entry.phase === undefined ? {} : { phase: entry.phase }),
      tokensByClass: totalsOf(entry.totals),
      rounds: entry.rounds,
      findingsByCategory: entry.findings,
      materiality: entry.materiality,
      runIds: entry.runIds,
    }));

  // The disclosure: where the authoritative runId per-phase total disagrees with
  // the embedded report's capture-time total, the delta is reported, never
  // resolved. A phase absent on one side counts the other side's whole total.
  const divergence: SpendAttributionDivergence[] = [];
  if (input.reportPhases !== undefined) {
    const runIdTotals = new Map<string, number>(
      phaseEntries.map((entry) => [entry.phase, totalOf(entry.tokensByClass)]),
    );
    const reportTotals = new Map(input.reportPhases.map((entry) => [entry.phase, entry.tokens]));
    const allPhases = new Set([...runIdTotals.keys(), ...reportTotals.keys()]);
    for (const phase of [...allPhases].sort((left, right) => left.localeCompare(right, "en"))) {
      const runIdTokens = runIdTotals.get(phase) ?? 0;
      const reportTokens = reportTotals.get(phase) ?? 0;
      if (runIdTokens === reportTokens) continue;
      divergence.push({
        phase,
        runIdTokens,
        reportTokens,
        delta: runIdTokens - reportTokens,
        counts: {
          runIdRecords: phases.get(phase)?.runIds.length ?? 0,
          reportRecords: input.reportPhases.filter((entry) => entry.phase === phase).length,
        },
      });
    }
  }

  return {
    schemaId: SPEND_JOIN_SCHEMA_ID,
    ref: input.ref,
    basis,
    phases: phaseEntries,
    gates: gateEntries,
    unattributed,
    missing,
    ambiguous,
    attributionDivergence: divergence,
  };
};

/** The four figures from a join: phase tokens, gate tokens, findings, rounds. */
export const joinFigures = (
  join: SpendJoinResult,
): {
  readonly tokensPhase: number;
  readonly tokensGate: number;
  readonly catchesGate: number;
  readonly roundsGate: number;
} => ({
  tokensPhase: join.phases.reduce((sum, entry) => sum + totalOf(entry.tokensByClass), 0),
  tokensGate: join.gates.reduce((sum, entry) => sum + totalOf(entry.tokensByClass), 0),
  catchesGate: join.gates.reduce(
    (sum, entry) =>
      sum + Object.values(entry.findingsByCategory).reduce((total, value) => total + value, 0),
    0,
  ),
  roundsGate: join.gates.reduce((sum, entry) => sum + entry.rounds, 0),
});
