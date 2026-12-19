/**
 * Pure held-landing budget and CI-failure classification (GH-568 AC-01, AC-02).
 *
 * Runtime-neutral by construction: no I/O, clock, randomness, or environment.
 * The closed classifier consumes a derived evidence bundle and applies the
 * declared precedence infrastructure > systemic > flaky > own; unavailable,
 * timed-out, truncated, or over-budget evidence never upgrades the class and
 * yields own with basis unavailable-own. The budget helpers resolve the
 * declared 1800 second default, evaluate age at the `>=` boundary, and bound
 * the same-head evidence cache window.
 */
import {
  CI_EVIDENCE_BASE_FAILURE_LIMIT,
  CI_EVIDENCE_PEER_PR_LIMIT,
  HELD_EVIDENCE_REFRESH_MS,
  MERGE_EVIDENCE_ATTEMPT_LIMIT,
  MERGE_EVIDENCE_MAX_REQUESTS,
  MERGE_EVIDENCE_WORKFLOW_REQUEST_BUDGET,
  MERGE_EVIDENCE_WORKFLOW_RUN_LIMIT,
  MERGE_HELD_LANDING_BUDGET_DEFAULT_SECONDS,
  type CiFailureClass,
  type CiFailureClassifierBasis,
} from "#contracts";

/** The bounded evidence bundle the classifier consumes (GH-568 AC-02). */
export type CiFailureEvidenceBundle = {
  readonly failingChecks: readonly string[];
  readonly sameFailuresOnIntegrationBranch: readonly string[];
  readonly sameFailuresOnOtherOpenPrs: readonly string[];
  readonly rerunPassedChecks: readonly string[];
  readonly workflowStartFailed: boolean;
  /** Optional incomplete-evidence flags; any one yields unavailable-own. */
  readonly unavailable?: boolean;
  readonly timedOut?: boolean;
  readonly truncated?: boolean;
  readonly overBudget?: boolean;
  readonly evidenceStatus?: "observed" | "unavailable" | "timed-out" | "truncated" | "over-budget";
  readonly requestsUsed?: number;
};

/** One classification verdict: the closed class and its basis. */
export type CiFailureClassification = {
  readonly failureClass: CiFailureClass;
  readonly basis: CiFailureClassifierBasis;
};

const hasAny = (values: readonly string[], wanted: readonly string[]): boolean => {
  if (wanted.length === 0) return false;
  const set = new Set(values);
  return wanted.some((entry) => set.has(entry));
};

/** True when the bundle is incomplete or over the per-pass request budget. */
export const isCiFailureEvidenceIncomplete = (bundle: CiFailureEvidenceBundle): boolean => {
  if (bundle.unavailable === true || bundle.timedOut === true) return true;
  if (bundle.truncated === true || bundle.overBudget === true) return true;
  if (bundle.evidenceStatus !== undefined && bundle.evidenceStatus !== "observed") return true;
  return (
    bundle.requestsUsed !== undefined &&
    (!Number.isFinite(bundle.requestsUsed) || bundle.requestsUsed > MERGE_EVIDENCE_MAX_REQUESTS)
  );
};

/**
 * Classify a CI failure bundle by the closed precedence:
 * infrastructure > systemic > flaky (episode-level) > own.
 *
 * Episode-level flaky means a still-red episode (failingChecks non-empty)
 * whose same-head attempt history contains any failed-then-passing rerun job or
 * check, even when the currently failing names differ.
 */
export const classifyCiFailure = (bundle: CiFailureEvidenceBundle): CiFailureClassification => {
  if (isCiFailureEvidenceIncomplete(bundle)) {
    return { failureClass: "own", basis: "unavailable-own" };
  }
  const workflowStartCheck = bundle.failingChecks.some((check) =>
    check.startsWith("workflow-start:"),
  );
  if (bundle.workflowStartFailed || workflowStartCheck) {
    return { failureClass: "infrastructure", basis: "observed" };
  }
  if (
    hasAny(bundle.failingChecks, bundle.sameFailuresOnIntegrationBranch) ||
    hasAny(bundle.failingChecks, bundle.sameFailuresOnOtherOpenPrs)
  ) {
    return { failureClass: "systemic", basis: "observed" };
  }
  if (bundle.failingChecks.length > 0 && bundle.rerunPassedChecks.length > 0) {
    return { failureClass: "flaky", basis: "observed" };
  }
  return { failureClass: "own", basis: "observed" };
};

/** Resolve a declared held-landing budget: absent is the 1800 second default. */
export const resolveHeldLandingBudgetSeconds = (value: number | undefined): number =>
  value === undefined ? MERGE_HELD_LANDING_BUDGET_DEFAULT_SECONDS : value;

/** Convert a declared budget in seconds to milliseconds. */
export const heldLandingBudgetMs = (budgetSeconds: number): number =>
  Math.max(0, Math.trunc(budgetSeconds)) * 1000;

/** True when the held age is at or beyond the budget (`>=` boundary). */
export const isHeldBudgetDue = (ageMs: number, budgetSeconds: number): boolean =>
  ageMs >= heldLandingBudgetMs(budgetSeconds);

const parseIsoMs = (value: string): number | undefined => {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : undefined;
};

/** Age of a held episode in milliseconds; an unparseable time is undefined. */
export const heldLandingAgeMs = (heldSince: string, nowMs: number): number | undefined => {
  const since = parseIsoMs(heldSince);
  if (since === undefined) return undefined;
  return Math.max(0, nowMs - since);
};

/**
 * True when the last observed evidence at the same head is still inside the
 * cache window; within HELD_EVIDENCE_REFRESH_MS no evidence read is repeated.
 */
export const isHeldEvidenceFresh = (
  observedAt: string,
  nowMs: number,
  refreshMs: number = HELD_EVIDENCE_REFRESH_MS,
): boolean => {
  const observed = parseIsoMs(observedAt);
  if (observed === undefined) return false;
  const age = nowMs - observed;
  return age >= 0 && age < refreshMs;
};

/** The fixed bounded evidence read order (failing checks' run first). */
export const MERGE_EVIDENCE_READ_ORDER = [
  "failing-check-run",
  "integration-branch-check-runs",
  "peer-pr-check-runs",
  "workflow-runs",
  "rerun-attempts",
  "attempt-jobs",
] as const;

/** The declared per-pass request allocation (4 base + 3 peer + 9 workflow). */
export type MergeEvidenceRequestPlan = {
  readonly maxRequests: number;
  readonly base: number;
  readonly peer: number;
  readonly workflow: number;
  readonly workflowRuns: number;
  readonly attempts: number;
  readonly order: readonly string[];
};

/** The fixed request allocation a single evidence pass may spend. */
export const mergeEvidenceRequestPlan = (): MergeEvidenceRequestPlan => ({
  maxRequests: MERGE_EVIDENCE_MAX_REQUESTS,
  base: CI_EVIDENCE_BASE_FAILURE_LIMIT,
  peer: CI_EVIDENCE_PEER_PR_LIMIT,
  workflow: MERGE_EVIDENCE_WORKFLOW_REQUEST_BUDGET,
  workflowRuns: MERGE_EVIDENCE_WORKFLOW_RUN_LIMIT,
  attempts: MERGE_EVIDENCE_ATTEMPT_LIMIT,
  order: MERGE_EVIDENCE_READ_ORDER,
});

/** The deterministic owner-wake question id for a change and head. */
export const heldLandingWakeQuestionId = (changeRef: string, headSha: string): string =>
  `q-held-${changeRef}-${headSha.slice(0, 12)}`;
