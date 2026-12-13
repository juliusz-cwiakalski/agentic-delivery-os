/**
 * The `spend change` projection (GH-434 F-8; DM-7; AC-F8-1, AC-F8-2).
 *
 * A projection over the delivered `delivery.spend.v1` report and the one
 * `runId` join: the embedded report stays byte-identical and is not
 * authoritative for the phase cost, the gate cost or the four figures; the
 * join's own totals are. A disagreement is disclosed, never resolved.
 */
import {
  type AsyncEffectIntent,
  SPEND_CHANGE_BREAKDOWNS,
  SPEND_CHANGE_FIGURES,
  SPEND_CHANGE_SCHEMA_ID,
  type SpendChangeBreakdown,
  type SpendChangeFigures,
  type SpendChangeGateCost,
  type SpendChangeOutboxGap,
  type SpendChangePhaseCost,
  type SpendChangeReport,
  type SpendJoinResult,
  type SpendReport,
} from "#contracts";
import { joinFigures } from "./spend-join.js";

/** The projection input: the delivered report, the join and the declared flags. */
export type SpendChangeInput = {
  readonly ref: string;
  readonly report: SpendReport;
  readonly join: SpendJoinResult;
  readonly phase?: string;
  readonly breakdown?: SpendChangeBreakdown;
  /** The additive async-outbox gap, when the change carries one (GH-490). */
  readonly outbox?: SpendChangeOutboxGap;
};

/**
 * The latest transition per effect id, partitioned into the three not-yet-seen
 * classes (GH-490 DEC-07): a pending (`queued` or `in-flight`) effect, a
 * dead-lettered one and a dropped one each keep their identity, so the cost
 * row can name them instead of rendering a zero.
 */
export const spendChangeOutboxGap = (
  intents: readonly AsyncEffectIntent[],
): SpendChangeOutboxGap => {
  const latest = new Map<string, AsyncEffectIntent>();
  for (const intent of intents) latest.set(intent.effectId, intent);
  const pending: string[] = [];
  const deadLettered: string[] = [];
  const dropped: string[] = [];
  for (const intent of latest.values()) {
    if (intent.state === "queued" || intent.state === "in-flight") pending.push(intent.effectId);
    else if (intent.state === "dead-lettered") deadLettered.push(intent.effectId);
    else if (intent.state === "dropped") dropped.push(intent.effectId);
  }
  return { pending, deadLettered, dropped };
};

/** True when the gap names at least one identity. */
export const spendChangeOutboxGapIsEmpty = (gap: SpendChangeOutboxGap): boolean =>
  gap.pending.length === 0 && gap.deadLettered.length === 0 && gap.dropped.length === 0;

/**
 * The named missing-source reason one closeout cost row carries for an outbox
 * gap: every identity is spelled, and an empty class is omitted rather than
 * rendered as a zero.
 */
export const spendChangeOutboxMissingSource = (gap: SpendChangeOutboxGap): string | undefined => {
  const parts: string[] = [];
  if (gap.pending.length > 0) parts.push(`pending ${gap.pending.join(", ")}`);
  if (gap.deadLettered.length > 0) parts.push(`dead-lettered ${gap.deadLettered.join(", ")}`);
  if (gap.dropped.length > 0) parts.push(`dropped ${gap.dropped.join(", ")}`);
  return parts.length === 0 ? undefined : `async outbox gap: ${parts.join("; ")}`;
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
    ...(input.outbox === undefined ? {} : { outbox: input.outbox }),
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
