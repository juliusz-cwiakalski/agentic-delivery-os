/**
 * The pure resume and dispatch-admission policy (GH-239 F-3; AC-F3-1..AC-F3-4).
 *
 * Resume-mode selection, phase-ledger continuity, restart admission (delegated
 * to the delivered restart-budget gate with the bound supplied as data), and
 * resume economics are pure functions. They never spawn, never append, and
 * never choose an exit literal.
 */
import {
  type CapsuleEvent,
  DELIVERY_RESULT_TOKENS,
  type DispatchEligibleAt,
  type DispatchResumeMode,
  type DispatchStopCause,
  ECONOMICS_RESTART_SCHEMA_ID,
  type EconomicsRestartRecord,
  HARNESS_OUTCOMES,
  QUALITY_GATES_GATE_SET,
} from "#contracts";
import { evaluateRestartBudget } from "./economics-budget.js";
import {
  isGreenGateOutcome,
  type RecordedGateOutcome,
  recordedGateOutcomeOf,
} from "./gate-reuse.js";

/** `f` failed, `mr` max-restarts, `su` state-unverified. */
const [, , , , f, , mr, su] = DELIVERY_RESULT_TOKENS;
const O_FAILED = HARNESS_OUTCOMES[2];

/** The selected resume mode and its recorded cost facts. */
export type DispatchResumePlan = {
  readonly mode: DispatchResumeMode;
  readonly prefillCostAcknowledged: boolean;
  /** The completed phases that must not be re-executed. */
  readonly skipCompletedPhases: readonly string[];
  /** Attach-and-continue consumes no restart ordinal. */
  readonly consumesRestartOrdinal: boolean;
};

/**
 * Plan the resume: an adapter with resume injection attaches and continues;
 * otherwise the lane is re-entered with a prompt and the prefill re-pay is
 * acknowledged in the record and output.
 */
export const planDispatchResume = (input: {
  readonly adapterSupportsResumeInjection: boolean;
  readonly completedPhases: readonly string[];
}): DispatchResumePlan => {
  const mode: DispatchResumeMode = input.adapterSupportsResumeInjection
    ? "attach-continue"
    : "resume-prompt-reentry";
  return {
    mode,
    prefillCostAcknowledged: mode === "resume-prompt-reentry",
    skipCompletedPhases: [...input.completedPhases],
    consumesRestartOrdinal: mode === "resume-prompt-reentry",
  };
};

/**
 * The caller scope of a restart admission (GH-347 AC-F3-2, AC-F6-6, DEC-5).
 *
 * `budget-consulting` (the DEFAULT) consults the persisted bound and refuses at
 * or above it; `operator-resume` admits regardless of the bound because an
 * operator resume is guidance, not an automatic restart. The default keeps
 * today's refusing behaviour, so no caller can silently begin admitting.
 */
export const DISPATCH_RESTART_SCOPES = ["budget-consulting", "operator-resume"] as const;

export type DispatchRestartScope = (typeof DISPATCH_RESTART_SCOPES)[number];

/** The restart-admission decision (the delivered gate with a data bound). */
export type DispatchRestartDecision =
  | {
      readonly admitted: true;
      readonly count: number;
      readonly bound: number;
      readonly nextOrdinal: number;
    }
  | {
      readonly admitted: false;
      readonly reason: "dispatch.restart-budget-exceeded";
      readonly count: number;
      readonly bound: number;
      readonly terminal: true;
      readonly escalation: "restart-budget-exhausted";
    };

/**
 * Admit or refuse one restart. A zero/absent bound means the lane policy is not
 * composed and admission is unbounded; at or above a positive bound the attempt
 * is refused with the terminal marker and no requeue.
 */
export const admitDispatchRestart = (input: {
  readonly count: number;
  readonly bound: number;
  /** Absent keeps the budget-consulting scope (today's refusing behaviour). */
  readonly scope?: DispatchRestartScope;
}): DispatchRestartDecision => {
  // The operator resume is guidance, never an automatic restart: it never
  // consults the persisted budget and charges no ordinal.
  if (input.scope === "operator-resume") {
    return { admitted: true, count: input.count, bound: input.bound, nextOrdinal: input.count };
  }
  // A zero/absent bound means the lane policy is not composed: admission is
  // unbounded and the delivered gate is not consulted.
  if (input.bound <= 0) {
    return { admitted: true, count: input.count, bound: input.bound, nextOrdinal: input.count + 1 };
  }
  // Delegate to the one delivered restart-budget gate; the count is supplied as
  // the ordinal-bearing record history, so no second predicate exists here.
  const records: readonly EconomicsRestartRecord[] = Array.from(
    { length: input.count },
    (_, index) =>
      ({
        schemaId: ECONOMICS_RESTART_SCHEMA_ID,
        workItemRef: "dispatch",
        runId: "dispatch",
        sessionId: "dispatch",
        ordinal: index + 1,
        reason: "session-interrupted",
        recordedAt: "1970-01-01T00:00:00.000Z",
      }) satisfies EconomicsRestartRecord,
  );
  const verdict = evaluateRestartBudget({
    workItemRef: "dispatch",
    bound: input.bound,
    records,
  });
  if (verdict.outcome === "admit") {
    return {
      admitted: true,
      count: verdict.count,
      bound: input.bound,
      nextOrdinal: verdict.nextOrdinal,
    };
  }
  return {
    admitted: false,
    reason: "dispatch.restart-budget-exceeded",
    count: input.count,
    bound: input.bound,
    terminal: true,
    escalation: "restart-budget-exhausted",
  };
};

/** The resume-economics verdict. */
export type DispatchResumeEconomics =
  | {
      readonly admitted: true;
      readonly mode: DispatchResumeMode;
      readonly consumesRestartOrdinal: boolean;
    }
  | {
      readonly admitted: false;
      readonly code: "dispatch.resume-uneconomical" | "dispatch.state-unverified";
      readonly mode: DispatchResumeMode;
    };

/**
 * Evaluate resume economics. Attach-and-continue always admits and consumes no
 * ordinal; an uneconomical re-entry is refused; unreadable cost facts are
 * refused as unevaluable rather than admitted.
 */
export const evaluateDispatchResumeEconomics = (input: {
  readonly mode: DispatchResumeMode;
  readonly prefillCost?: number | null;
  readonly uniqueProgress?: number | null;
}): DispatchResumeEconomics => {
  if (input.mode === "attach-continue") {
    return { admitted: true, mode: input.mode, consumesRestartOrdinal: false };
  }
  if (
    input.prefillCost === undefined ||
    input.prefillCost === null ||
    input.uniqueProgress === undefined ||
    input.uniqueProgress === null
  ) {
    return { admitted: false, code: "dispatch.state-unverified", mode: input.mode };
  }
  if (input.prefillCost > input.uniqueProgress) {
    return { admitted: false, code: "dispatch.resume-uneconomical", mode: input.mode };
  }
  return { admitted: true, mode: input.mode, consumesRestartOrdinal: true };
};

/** The token/outcome pair each admission refusal records (Appendix G). */
export const admissionRefusalPair = (
  code:
    | "dispatch.restart-budget-exceeded"
    | "dispatch.resume-uneconomical"
    | "dispatch.state-unverified",
): {
  readonly token: (typeof DELIVERY_RESULT_TOKENS)[number];
  readonly outcome: typeof O_FAILED;
  readonly comparisonReason: "dispatch-session-family" | "comparison-source-unavailable";
} => {
  if (code === "dispatch.restart-budget-exceeded") {
    return { token: mr, outcome: O_FAILED, comparisonReason: "dispatch-session-family" };
  }
  return {
    token: code === "dispatch.state-unverified" ? su : f,
    outcome: O_FAILED,
    comparisonReason: "comparison-source-unavailable",
  };
};

/* ------------------------------------------------------------------------- */
/* GH-596 — environmental gate-stop classification, selection and            */
/* eligibility helpers (TDR-0097; DEC-02/DEC-04). Pure data and functions.    */
/* ------------------------------------------------------------------------- */

/** One selected failed quality-gates outcome at the gates workflow state. */
export type GateStopFact = {
  readonly outcome: RecordedGateOutcome;
  readonly recordedAt: string;
  readonly workflowState: "gates";
};

/**
 * Classify one recorded quality-gates outcome (GH-596 DEC-02).
 *
 * A passing or absent outcome yields no gateStop. A failed outcome is
 * environmental when any non-passing gate carries the `aggregate-check-timed-out`
 * prefix or a case-insensitive word-bounded `timeout`, `timed-out` or `load`
 * token; everything else (including `aggregate-check-failed` and `payload` /
 * `download` / `upload` / `overload` substrings) is non-environmental.
 */
export const classifyGateStopOutcome = (
  outcome: RecordedGateOutcome | undefined,
): DispatchStopCause | undefined => {
  if (outcome === undefined) return undefined;
  if (isGreenGateOutcome(outcome)) return undefined;
  const failed = outcome.gates.filter(
    (gate) =>
      gate.verdict !== "pass" && gate.verdict !== "green" && gate.verdict !== "skipped",
  );
  if (failed.length === 0) return undefined;
  const timedOutPrefix = "aggregate-check-timed-out";
  const tokenPattern = /\b(?:timeout|timed-out|load)\b/iu;
  const environmental = failed.some((gate) => {
    const reason = gate.reason;
    if (typeof reason !== "string") return false;
    return reason.startsWith(timedOutPrefix) || tokenPattern.test(reason);
  });
  return environmental ? "environmental" : "non-environmental";
};

/**
 * Select the latest recorded quality-gates `gate.outcome` at the lane head
 * recorded strictly after the gate-stop reference instant (GH-596 DEC-02).
 * Interleaved lint/preflight/merge gate sets, wrong-head outcomes and outcomes
 * at or before the instant are ignored; no reference instant selects nothing.
 * A passing or unclassifiable selected outcome yields none.
 */
export const selectGateStop = (input: {
  readonly events: readonly CapsuleEvent[];
  readonly headSha: string;
  readonly referenceInstant?: string;
}): GateStopFact | undefined => {
  if (input.referenceInstant === undefined) return undefined;
  const referenceMs = Date.parse(input.referenceInstant);
  if (!Number.isFinite(referenceMs)) return undefined;
  let selected:
    | {
        readonly outcome: RecordedGateOutcome;
        readonly occurredAt: string;
        readonly atMs: number;
      }
    | undefined;
  for (const event of input.events) {
    if (event.kind !== "gate.outcome") continue;
    const outcome = recordedGateOutcomeOf(event.payload);
    if (outcome === undefined) continue;
    const qualityGateSet =
      outcome.gateSet === QUALITY_GATES_GATE_SET ||
      outcome.gateSet.startsWith(`${QUALITY_GATES_GATE_SET}:`);
    if (!qualityGateSet) continue;
    if (outcome.headSha !== input.headSha) continue;
    const atMs = Date.parse(event.occurredAt);
    if (!Number.isFinite(atMs) || atMs <= referenceMs) continue;
    if (selected === undefined || atMs >= selected.atMs) {
      selected = { outcome, occurredAt: event.occurredAt, atMs };
    }
  }
  if (selected === undefined) return undefined;
  if (classifyGateStopOutcome(selected.outcome) === undefined) return undefined;
  return {
    outcome: selected.outcome,
    recordedAt: selected.occurredAt,
    workflowState: "gates",
  };
};

/**
 * The eligible-at condition (GH-596 DEC-03/DEC-04): host load strictly below
 * `hostLoadBelow` OR the clock at or after `coolDownUntil`.
 */
export const isGateStopEligible = (
  eligibleAt: DispatchEligibleAt,
  input: { readonly hostLoad?: number; readonly nowMs: number },
): boolean => {
  const loadBelow =
    input.hostLoad !== undefined &&
    Number.isFinite(input.hostLoad) &&
    input.hostLoad < eligibleAt.hostLoadBelow;
  const coolDownMs = Date.parse(eligibleAt.coolDownUntil);
  const coolDownElapsed =
    Number.isFinite(coolDownMs) &&
    Number.isFinite(input.nowMs) &&
    input.nowMs >= coolDownMs;
  return loadBelow || coolDownElapsed;
};

/** A truth-read gateStop fact as the runtime validates it (GH-596 API-04). */
export type GateStopTruthFact = {
  readonly outcome: RecordedGateOutcome;
  readonly recordedAt: string;
  readonly workflowState: string;
};

/**
 * Evaluate one iteration's gateStop fact against its captured reference
 * instant (GH-596 DEC-02/DEC-03): a gates-state failed outcome recorded
 * strictly after the instant yields its cause; anything else yields none.
 */
export const evaluateGateStop = (input: {
  readonly gateStop?: GateStopTruthFact;
  readonly referenceInstant?: string;
}): { readonly cause: DispatchStopCause; readonly recordedAt: string } | undefined => {
  const fact = input.gateStop;
  if (fact === undefined || input.referenceInstant === undefined) return undefined;
  if (fact.workflowState !== "gates") return undefined;
  const recordedMs = Date.parse(fact.recordedAt);
  const referenceMs = Date.parse(input.referenceInstant);
  if (!Number.isFinite(recordedMs) || !Number.isFinite(referenceMs)) return undefined;
  if (recordedMs <= referenceMs) return undefined;
  const cause = classifyGateStopOutcome(fact.outcome);
  if (cause === undefined) return undefined;
  return { cause, recordedAt: fact.recordedAt };
};

/* ------------------------------------------------------------------------- */
/* GH-404 F-4 — the worktree resume rules live on the production path:      */
/* tests/behaviour/dispatch-production-worktree.test.ts drives the composed */
/* reuse arm. One worktree per work item; the context-less lane resumes      */
/* exactly as today (DEC-8).                                                 */
/* ------------------------------------------------------------------------- */
