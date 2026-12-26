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
  SYSTEMIC_BASE_FAILURE_EVIDENCE_TTL_MS,
  SYSTEMIC_BASE_FAILURE_FIELD_MAX_CHARS,
  SYSTEMIC_BASE_FAILURE_MAX_CHECKS,
  SYSTEMIC_BASE_FAILURE_RETENTION_LIMIT,
  SYSTEMIC_BASE_FAILURE_SCHEMA_ID,
  type CiFailureClass,
  type CiFailureClassifierBasis,
  type SystemicBaseFailureDecision,
  type SystemicBaseFailureEntry,
  type SystemicBaseFailureEvidenceObservation,
  type SystemicBaseFailureLookup,
  type SystemicCandidateConfirmation,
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

/* ------------------------------------------------------------------------- */
/* GH-667 — pure systemic base-failure classification model.                 */
/* Keyed on repository identity, exact full integration SHA and sorted unique */
/* check names; additive and independent of classifyCiFailure.                */
/* ------------------------------------------------------------------------- */

const systemCharCount = (value: string): number => [...value].length;

const isBoundedField = (value: string): boolean =>
  value.length > 0 && systemCharCount(value) <= SYSTEMIC_BASE_FAILURE_FIELD_MAX_CHARS;

const SYSTEMIC_FULL_HEX_SHA = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/u;
const SYSTEMIC_FIX_REF = /^[A-Z][A-Z0-9]*-[0-9]+$/u;

const isSystemicFullSha = (value: string): boolean => SYSTEMIC_FULL_HEX_SHA.test(value);

const parseSystemicTime = (value: string): number | undefined => {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : undefined;
};

const sameChecks = (left: readonly string[], right: readonly string[]): boolean =>
  left.length === right.length && left.every((entry, index) => entry === right[index]);

/**
 * Normalize bounded check names: trim each, drop empties, deduplicate and sort
 * ascending. Quote, backslash and control characters are preserved inside the
 * 120-character cap; only empty, oversized or over-cap lists are rejected.
 */
export const normalizeSystemicFailureChecks = (checks: readonly string[]): string[] | undefined => {
  if (!Array.isArray(checks)) return undefined;
  const unique = new Set<string>();
  for (const raw of checks) {
    if (typeof raw !== "string") return undefined;
    const trimmed = raw.trim();
    if (trimmed.length === 0) continue;
    if (systemCharCount(trimmed) > SYSTEMIC_BASE_FAILURE_FIELD_MAX_CHARS) return undefined;
    unique.add(trimmed);
  }
  const normalized = [...unique].sort();
  if (normalized.length === 0 || normalized.length > SYSTEMIC_BASE_FAILURE_MAX_CHECKS) {
    return undefined;
  }
  return normalized;
};

export type SystemicBaseFailureKeyInput = {
  readonly repository: string;
  readonly integrationSha: string;
  readonly checks: readonly string[];
};

/**
 * The stable identity key over repository identity, exact full lowercase
 * integration SHA and normalized sorted check names.
 */
export const systemicBaseFailureKey = (input: SystemicBaseFailureKeyInput): string | undefined => {
  if (!isBoundedField(input.repository)) return undefined;
  if (!isSystemicFullSha(input.integrationSha)) return undefined;
  const checks = normalizeSystemicFailureChecks(input.checks);
  if (checks === undefined) return undefined;
  return JSON.stringify([input.repository, input.integrationSha, checks]);
};

/**
 * Derive one bounded classification entry from positive base evidence. Only an
 * integration-base-observation at the exact full integration SHA with matching
 * normalized observed checks and a complete, available, untimed-out,
 * untruncated, within-budget observation is accepted; anything else returns
 * undefined.
 */
export const deriveSystemicBaseFailureEntry = (
  input: SystemicBaseFailureEvidenceObservation & { readonly classifiedAt: string },
): SystemicBaseFailureEntry | undefined => {
  if (!isBoundedField(input.repository)) return undefined;
  if (!isSystemicFullSha(input.integrationSha)) return undefined;
  const checks = normalizeSystemicFailureChecks(input.checks);
  if (checks === undefined) return undefined;
  const evidence = input.evidence;
  if (evidence === undefined || evidence === null) return undefined;
  if (evidence.kind !== "integration-base-observation") return undefined;
  if (evidence.baseSha !== input.integrationSha) return undefined;
  if (
    typeof evidence.observedAt !== "string" ||
    parseSystemicTime(evidence.observedAt) === undefined
  ) {
    return undefined;
  }
  if (evidence.repository !== undefined && evidence.repository !== input.repository) {
    return undefined;
  }
  if (!Array.isArray(evidence.checks)) return undefined;
  const observedChecks = normalizeSystemicFailureChecks(evidence.checks);
  if (observedChecks === undefined || !sameChecks(observedChecks, checks)) return undefined;
  if (evidence.complete === false) return undefined;
  if (evidence.available === false) return undefined;
  if (evidence.timedOut === true || evidence.truncated === true || evidence.overBudget === true) {
    return undefined;
  }
  if (evidence.evidenceStatus !== undefined && evidence.evidenceStatus !== "observed") {
    return undefined;
  }
  if (typeof input.classifiedAt !== "string") return undefined;
  const classifiedMs = parseSystemicTime(input.classifiedAt);
  if (classifiedMs === undefined) return undefined;
  const rawFixRef = input.fixRef ?? evidence.fixRef;
  let fixRef: string | undefined;
  if (rawFixRef !== undefined) {
    if (typeof rawFixRef !== "string") return undefined;
    const trimmed = rawFixRef.trim();
    if (!isBoundedField(trimmed) || !SYSTEMIC_FIX_REF.test(trimmed)) {
      return undefined;
    }
    fixRef = trimmed;
  }
  return {
    repository: input.repository,
    integrationSha: input.integrationSha,
    checks,
    evidence: {
      kind: "integration-base-observation",
      baseSha: evidence.baseSha,
      observedAt: evidence.observedAt,
    },
    ...(fixRef === undefined ? {} : { fixRef }),
    classifiedAt: new Date(classifiedMs).toISOString(),
    expiresAt: new Date(classifiedMs + SYSTEMIC_BASE_FAILURE_EVIDENCE_TTL_MS).toISOString(),
  };
};

/**
 * Merge entries keeping one newest entry per key (insertion order breaks
 * ties), sorted newest first and capped at the newest-100 retention ceiling.
 */
export const mergeSystemicBaseFailureEntries = (
  existing: readonly SystemicBaseFailureEntry[],
  incoming: readonly SystemicBaseFailureEntry[] | SystemicBaseFailureEntry,
  limit: number = SYSTEMIC_BASE_FAILURE_RETENTION_LIMIT,
): SystemicBaseFailureEntry[] => {
  const incomingList = Array.isArray(incoming) ? incoming : [incoming];
  const candidates = [...existing, ...incomingList];
  const winners = new Map<
    string,
    {
      readonly entry: SystemicBaseFailureEntry;
      readonly classifiedMs: number;
      readonly order: number;
    }
  >();
  candidates.forEach((entry, order) => {
    const key = systemicBaseFailureKey(entry);
    if (key === undefined) return;
    const normalizedChecks = normalizeSystemicFailureChecks(entry.checks);
    if (normalizedChecks === undefined) return;
    const classifiedMs = parseSystemicTime(entry.classifiedAt);
    if (classifiedMs === undefined) return;
    const canonical: SystemicBaseFailureEntry = { ...entry, checks: normalizedChecks };
    const current = winners.get(key);
    if (current === undefined || classifiedMs >= current.classifiedMs) {
      winners.set(key, { entry: canonical, classifiedMs, order });
    }
  });
  const sorted = [...winners.values()].sort(
    (left, right) => right.classifiedMs - left.classifiedMs || right.order - left.order,
  );
  const boundedLimit =
    Number.isFinite(limit) && limit >= 0
      ? Math.trunc(limit)
      : SYSTEMIC_BASE_FAILURE_RETENTION_LIMIT;
  return sorted.slice(0, boundedLimit).map((winner) => winner.entry);
};

/**
 * Filter entries to the exact repository + exact full integration SHA +
 * normalized check identity whose evidence is still fresh (`expiresAt > nowMs`),
 * newest first.
 */
export const matchingSystemicBaseFailures = (input: {
  readonly entries: readonly SystemicBaseFailureEntry[];
  readonly repository: string;
  readonly integrationSha: string;
  readonly checks: readonly string[];
  readonly nowMs: number;
}): SystemicBaseFailureEntry[] => {
  if (!Number.isFinite(input.nowMs)) return [];
  const queryKey = systemicBaseFailureKey({
    repository: input.repository,
    integrationSha: input.integrationSha,
    checks: input.checks,
  });
  if (queryKey === undefined) return [];
  const matched: {
    readonly entry: SystemicBaseFailureEntry;
    readonly classifiedMs: number;
    readonly order: number;
  }[] = [];
  input.entries.forEach((entry, order) => {
    if (systemicBaseFailureKey(entry) !== queryKey) return;
    if (
      entry.evidence.kind !== "integration-base-observation" ||
      entry.evidence.baseSha !== entry.integrationSha
    ) {
      return;
    }
    const expiresMs = parseSystemicTime(entry.expiresAt);
    if (expiresMs === undefined || input.nowMs >= expiresMs) return;
    const classifiedMs = parseSystemicTime(entry.classifiedAt) ?? Number.NEGATIVE_INFINITY;
    matched.push({ entry, classifiedMs, order });
  });
  matched.sort((left, right) => right.classifiedMs - left.classifiedMs || left.order - right.order);
  return matched.map((item) => item.entry);
};

const proceedDecision = (reason: string): SystemicBaseFailureDecision => ({
  verdict: "proceed",
  reason,
});

export type SystemicBaseFailureAdmissionInput = {
  readonly repository: string;
  readonly integrationSha: string;
  readonly checks: readonly string[];
  readonly nowMs: number;
  readonly lookup: SystemicBaseFailureLookup;
  readonly confirmation?: SystemicCandidateConfirmation;
};

/**
 * Evaluate the pure pre-slot systemic admission decision. It refuses only a
 * confirmed fresh exact match and proceeds with a recorded reason for every
 * non-match, changed base, expired entry, new cause, cleared, ambiguous,
 * unavailable or malformed-storage case; it never emits a pass.
 */
export const evaluateSystemicBaseFailureAdmission = (
  input: SystemicBaseFailureAdmissionInput,
): SystemicBaseFailureDecision => {
  const checks = normalizeSystemicFailureChecks(input.checks);
  const identityKey =
    checks === undefined
      ? undefined
      : systemicBaseFailureKey({
          repository: input.repository,
          integrationSha: input.integrationSha,
          checks,
        });
  if (checks === undefined || identityKey === undefined) return proceedDecision("invalid-identity");
  if (input.lookup.status === "absent") return proceedDecision("storage-absent");
  if (input.lookup.status === "unavailable") return proceedDecision("storage-unavailable");
  const lookup = input.lookup;
  if (lookup.repository !== input.repository || lookup.integrationSha !== input.integrationSha) {
    return proceedDecision("lookup-mismatch");
  }
  if (
    lookup.record === undefined ||
    lookup.record === null ||
    lookup.record.schemaId !== SYSTEMIC_BASE_FAILURE_SCHEMA_ID ||
    !Array.isArray(lookup.record.entries)
  ) {
    return proceedDecision("record-schema-mismatch");
  }
  const matches = matchingSystemicBaseFailures({
    entries: lookup.record.entries,
    repository: input.repository,
    integrationSha: input.integrationSha,
    checks,
    nowMs: input.nowMs,
  });
  if (matches.length === 0) {
    const sameIdentity = lookup.record.entries.filter(
      (entry) => systemicBaseFailureKey(entry) === identityKey,
    );
    if (sameIdentity.length > 0) return proceedDecision("expired");
    const sameBase = lookup.record.entries.some(
      (entry) =>
        entry.repository === input.repository && entry.integrationSha === input.integrationSha,
    );
    if (sameBase) return proceedDecision("new-cause");
    const otherRepository = lookup.record.entries.some(
      (entry) => entry.repository !== input.repository,
    );
    return proceedDecision(otherRepository ? "other-repository" : "no-match");
  }
  const match = matches[0];
  if (match === undefined) return proceedDecision("no-match");
  if (
    match.evidence.kind !== "integration-base-observation" ||
    match.evidence.baseSha !== match.integrationSha
  ) {
    return proceedDecision("invalid-evidence");
  }
  const confirmation = input.confirmation;
  if (confirmation === undefined) return proceedDecision("confirmation-unavailable");
  if (confirmation.status !== "confirmed") {
    return proceedDecision(`confirmation-${confirmation.status}`);
  }
  if (
    confirmation.source !== "same-candidate-evidence" &&
    confirmation.source !== "candidate-check"
  ) {
    return proceedDecision("confirmation-mismatch");
  }
  const confirmedChecks = normalizeSystemicFailureChecks(confirmation.checks);
  if (confirmedChecks === undefined || !sameChecks(confirmedChecks, checks)) {
    return proceedDecision("confirmation-mismatch");
  }
  const observedMs = parseSystemicTime(confirmation.observedAt);
  if (observedMs === undefined) return proceedDecision("confirmation-invalid");
  if (!Number.isFinite(input.nowMs) || observedMs > input.nowMs) {
    return proceedDecision("confirmation-invalid");
  }
  if (input.nowMs - observedMs > SYSTEMIC_BASE_FAILURE_EVIDENCE_TTL_MS) {
    return proceedDecision("confirmation-stale");
  }
  return {
    verdict: "refuse",
    integrationSha: match.integrationSha,
    checks: match.checks,
    evidence: match.evidence,
    ...(match.fixRef === undefined ? {} : { fixRef: match.fixRef }),
    confirmationSource: confirmation.source,
    reason: `confirmed systemic base failure at ${match.integrationSha}`,
  };
};
