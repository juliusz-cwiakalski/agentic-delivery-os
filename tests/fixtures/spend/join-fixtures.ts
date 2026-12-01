/**
 * The spend-join fixtures (GH-434 phase 5): one five-class token total, one
 * record, one phase event, one gate event and a minimal delivered report.
 */
import type {
  HarnessTokenClass,
  SpendTokenTotals,
} from "../../../packages/core/src/contracts/index";
import type { SpendReport } from "../../../packages/core/src/contracts/index";

/** The delivered spend harness surface every suite imports (unchanged). */
export * from "./harness.js";

/** The five classes in their declared order. */
export const TOKEN_CLASSES: readonly HarnessTokenClass[] = [
  "input",
  "output",
  "reasoning",
  "cacheRead",
  "cacheWrite",
];

/** One five-class total with deterministic defaults. */
export const joinTokens = (
  values: Partial<Record<HarnessTokenClass, number>> = {},
): SpendTokenTotals => ({
  input: values.input ?? 0,
  output: values.output ?? 100,
  reasoning: values.reasoning ?? 0,
  cacheRead: values.cacheRead ?? 0,
  cacheWrite: values.cacheWrite ?? 0,
});

/** One captured telemetry record. */
export const record = (
  runId: string,
  values: Partial<Record<HarnessTokenClass, number>> = {},
  sessions = 1,
  minutes = 2,
) => ({ runId, tokensByClass: joinTokens(values), sessions, minutes });

/** One phase event. */
export const phaseEvent = (runId: string, phase: string) => ({
  kind: "phase.transition" as const,
  runId,
  phase,
});

/** One gate event. */
export const gateEvent = (
  runId: string,
  gateSet: string,
  rounds = 1,
  findings: Record<string, number> = {},
  phase = "verify",
) => ({
  kind: "gate.outcome" as const,
  runId,
  gateSet,
  rounds,
  findingsByCategory: findings,
  materiality: { major: Object.values(findings).reduce((sum, n) => sum + n, 0) },
  phase,
});

/** The delivered `delivery.spend.v1` shape with empty collections. */
export const emptySpendReport = (): SpendReport => ({
  tokensByClass: joinTokens(),
  perPhase: [],
  perAgent: [],
  restarts: 0,
  amplification: {
    ratio: null,
    progressRun: "paid = 0",
    events: [],
  } as never,
  degradation: [] as never,
  costTotals: { total: 0, byModel: [] } as never,
  breakdowns: {} as never,
  phaseTiming: [],
  telemetryState: "present" as never,
  reconciliation: { captured: 0, reconciled: 0 } as never,
});
