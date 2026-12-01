/**
 * The `spend change` projection (GH-434 F-8; DM-7; AC-F8-1, AC-F8-2).
 *
 * A projection over the delivered `delivery.spend.v1` report and the one
 * `runId` join: the embedded report stays byte-identical and is not
 * authoritative for the phase cost, the gate cost or the four figures; the
 * join's own totals are. A disagreement is disclosed, never resolved.
 */
import {
  type SpendChangeBreakdown,
  type SpendChangeFigures,
  type SpendChangeGateCost,
  type SpendChangePhaseCost,
  type SpendChangeReport,
  type SpendJoinResult,
  type SpendReport,
  SPEND_CHANGE_BREAKDOWNS,
  SPEND_CHANGE_SCHEMA_ID,
  SPEND_CHANGE_FIGURES,
} from "#contracts";
import { joinFigures } from "./spend-join.js";

/** The projection input: the delivered report, the join and the declared flags. */
export type SpendChangeInput = {
  readonly ref: string;
  readonly report: SpendReport;
  readonly join: SpendJoinResult;
  readonly phase?: string;
  readonly breakdown?: SpendChangeBreakdown;
};

/** Whether a value is a declared `--by` breakdown. */
export const isSpendChangeBreakdown = (value: string): value is SpendChangeBreakdown =>
  (SPEND_CHANGE_BREAKDOWNS as readonly string[]).includes(value);

const totalOf = (totals: Readonly<Record<string, number>>): number =>
  Object.values(totals).reduce((sum, value) => sum + value, 0);

/** Build the `delivery.spend.change.v1` projection. */
export const buildSpendChangeReport = (input: SpendChangeInput): SpendChangeReport => {
  const figures = joinFigures(input.join);
  const fourFigures: SpendChangeFigures = {
    "MET-TOKENS-PHASE": figures.tokensPhase,
    "MET-TOKENS-GATE": figures.tokensGate,
    "MET-CATCHES-GATE": figures.catchesGate,
    "MET-ROUNDS-GATE": figures.roundsGate,
  };
  const phases: SpendChangePhaseCost[] = input.join.phases
    .filter((entry) => input.phase === undefined || entry.phase === input.phase)
    .map((entry) => ({
      phase: entry.phase,
      tokensByClass: entry.tokensByClass,
      absentClasses: entry.absentClasses,
      sessions: entry.sessions,
      minutes: entry.minutes,
    }));
  const gates: SpendChangeGateCost[] = input.join.gates
    .filter((entry) => input.phase === undefined || entry.phase === input.phase)
    .map((entry) => ({
      gateSet: entry.gateSet,
      ...(entry.phase === undefined ? {} : { phase: entry.phase }),
      rounds: entry.rounds,
      findings: Object.values(entry.findingsByCategory).reduce((sum, value) => sum + value, 0),
      tokensByClass: entry.tokensByClass,
    }));
  return {
    schemaId: SPEND_CHANGE_SCHEMA_ID,
    ref: input.ref,
    report: input.report,
    phases,
    gates,
    figures: fourFigures,
    join: input.join,
    attributionDivergence: input.join.attributionDivergence,
  };
};

/** The four figure ids in their declared order (read by the report and tests). */
export const spendChangeFigureIds = (): readonly (typeof SPEND_CHANGE_FIGURES)[number][] => [
  ...SPEND_CHANGE_FIGURES,
];

/** The machine payload's total token figure (a convenience over the four). */
export const spendChangeTokens = (report: SpendChangeReport): number =>
  totalOf(
    report.join.phases.reduce<Record<string, number>>((sum, entry) => {
      for (const [key, value] of Object.entries(entry.tokensByClass)) {
        sum[key] = (sum[key] ?? 0) + value;
      }
      return sum;
    }, {}),
  );
