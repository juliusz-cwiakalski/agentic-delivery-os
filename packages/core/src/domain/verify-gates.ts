/**
 * Pure five-gate evaluator, shared open-PR resolution, and deterministic
 * renderers (GH-178 F-1..F-10, DM-2..DM-13).
 *
 * No I/O, clock, randomness, or ambient environment: every fact arrives through
 * `VerifyGatesFacts`. Ordering comes from contract arrays. The lifecycle gate
 * consumes `VerifyLedgerEvaluation`; it never parses a summary and never calls
 * the `classifyVerifyChange` wrapper.
 */
import {
  type BrandIdentity,
  type CredentialFailureProjection,
  type DeliveryRequest,
  ERROR_TABLE,
  type ErrorTableEntry,
  type MergeGateEntry,
  type ObligationCounts,
  type OpenPrResolution,
  type PipelineRun,
  QUALITY_GATES_BOUND_CONFIG_KEY,
  QUALITY_GATES_BOUND_MULTIPLIER,
  QUALITY_GATES_BOUND_SAMPLE_SIZE,
  QUALITY_GATES_DIAGNOSTIC_ENTRY_LIMIT,
  QUALITY_GATES_DIAGNOSTIC_FIELD_MAX_CHARS,
  QUALITY_GATES_DIAGNOSTIC_TAIL_MAX_BYTES,
  QUALITY_GATES_DIAGNOSTICS_SCHEMA_ID,
  QUALITY_GATES_RUNS_SCHEMA_ID,
  QUALITY_GATES_TIMEOUT_MS,
  type QualityGatesDiagnostics,
  type QualityGatesDiagnosticsParsing,
  type QualityGatesDiagnosticsState,
  type QualityGatesEvidenceStatus,
  type QualityGatesFailingCase,
  type QualityGatesStepDiagnostic,
  STATUS_OWNER_ATTENTION_LABELS,
  SYSTEMIC_BASE_FAILURE_EVIDENCE_TTL_MS,
  SYSTEMIC_BASE_FAILURE_FIELD_MAX_CHARS,
  SYSTEMIC_BASE_FAILURE_FILE_MAX_BYTES,
  SYSTEMIC_BASE_FAILURE_MAX_CHECKS,
  SYSTEMIC_BASE_FAILURE_RETENTION_LIMIT,
  SYSTEMIC_BASE_FAILURE_SCHEMA_ID,
  type SystemicBaseFailureDecision,
  type SystemicBaseFailureEntry,
  type SystemicBaseFailureEvidence,
  type SystemicBaseFailureRead,
  type SystemicBaseFailureRecord,
  type SystemicBaseFailureRefusalDetail,
  VERIFY_GATES_CI_RUN_LIMIT,
  VERIFY_GATES_GATE_ORDER,
  VERIFY_GATES_INTEGRATION_BASE,
  VERIFY_GATES_MAX_CITATION_NAMES,
  VERIFY_GATES_MAX_EXPECTED_JOB_NAME_CHARS,
  VERIFY_GATES_MAX_EXPECTED_JOBS,
  VERIFY_GATES_MAX_NAME_CHARS,
  VERIFY_GATES_MAX_REF_CHARS,
  VERIFY_GATES_MAX_SUMMARY_BYTES,
  VERIFY_GATES_OPEN_PR_LIMIT,
  type VerifyGateCitation,
  type VerifyGateCount,
  type VerifyGateCountName,
  type VerifyGateId,
  type VerifyGateIdentity,
  type VerifyGateNameKind,
  type VerifyGateNameList,
  type VerifyGateReason,
  type VerifyGateRecord,
  type VerifyGateSource,
  type VerifyGateSourceName,
  type VerifyGatesAdmissionEvaluation,
  type VerifyGatesAdmissionFacts,
  type VerifyGatesAdmissionFinding,
  type VerifyGatesQualityEvidenceEvaluation,
  type VerifyGatesQualityObligationEvidence,
  type VerifyGatesQualityObligationOutcome,
  type VerifyGatesReport,
  type VerifyGatesSummary,
  type VerifyGateVerdict,
  type DispatchSeatSwitchCause,
  type WorkItem,
} from "#contracts";
import { normalizeSystemicFailureChecks } from "./merge-held-landing.js";
import { evaluateRequiredJobGate, ownerAttentionLabels } from "./merge-probe.js";
import type { VerifyLedgerEvaluation } from "./verify-change.js";

/** One substituted-seat report entry (GH-421 AC-11), structural over the message fact. */
export type VerifyGatesSubstitutedSeat = {
  readonly seat: string;
  readonly fromProvider: string;
  readonly fromModel?: string;
  readonly toProvider: string;
  readonly toModel: string;
  readonly toProfile: string;
  readonly cause: DispatchSeatSwitchCause;
  readonly durationSeconds: number;
};

const EMPTY_IDENTITY = (changeRef: string): VerifyGateIdentity => ({ changeRef });

const clamp = (value: string, maximum: number): string =>
  value.length > maximum ? value.slice(0, maximum) : value;

const compareText = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0;

const uniqueOrdered = (values: readonly string[]): string[] => {
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const value of values) {
    if (seen.has(value)) continue;
    seen.add(value);
    ordered.push(value);
  }
  return ordered;
};

/** One bounded name list; ordering is supplied by the caller. */
const nameList = (
  kind: VerifyGateNameKind,
  values: readonly string[],
  order: "given" | "lexicographic" = "given",
): VerifyGateNameList => {
  const unique = uniqueOrdered(values);
  const ordered = order === "lexicographic" ? [...unique].sort(compareText) : unique;
  const clamped = ordered
    .slice(0, VERIFY_GATES_MAX_CITATION_NAMES)
    .map((value) => clamp(value, VERIFY_GATES_MAX_NAME_CHARS));
  return { kind, values: clamped, omitted: Math.max(0, ordered.length - clamped.length) };
};

/**
 * Normalize one bounded count. Only a finite, non-negative number may serialize
 * as a count (N-7); anything else collapses to zero instead of leaking `NaN` or
 * an unbounded `Infinity` into a citation.
 */
const boundedCount = (value: number): number =>
  Number.isFinite(value) && value > 0 ? Math.trunc(value) : 0;

const count = (name: VerifyGateCountName, value: number): VerifyGateCount => ({
  name,
  value: boundedCount(value),
});

/**
 * Normalize a page-size denominator. A non-finite value can never be compared
 * safely, so it is treated as the at-limit page (unknown, never a vacuous pass).
 */
const boundedPageCount = (value: number, limit: number): number =>
  Number.isFinite(value) && value >= 0 ? Math.trunc(value) : limit;

/** A read result fact shared by the provider-backed gates. */
export type VerifyGatesReadFailureReason =
  | "read-failed"
  | "credential-unavailable"
  | "address-unresolved";

export type VerifyGatesReadFailure = {
  readonly ok: false;
  readonly reason: VerifyGatesReadFailureReason;
  readonly failureCode?: string;
  readonly failureClass?: "provider.payload.invalid";
  /** The credential failure projection rides credential refusals only (DEC-14). */
  readonly credential?: CredentialFailureProjection;
};

export type VerifyGatesAbsence = {
  readonly ok: false;
  readonly reason: "not-found";
  readonly failureClass?: "provider.not-found";
};

export type VerifyGatesNotAttempted = {
  readonly ok: false;
  readonly reason: "not-attempted" | "unresolved";
};

export type VerifyGatesReadResult<T> =
  | { readonly ok: true; readonly value: T }
  | VerifyGatesReadFailure
  | VerifyGatesAbsence
  | VerifyGatesNotAttempted;

export type VerifyGatesOpenPrPage = {
  readonly items: readonly DeliveryRequest[];
  readonly pageItemCount: number;
};

export type VerifyGatesDetail = {
  readonly request: DeliveryRequest;
};

export type VerifyGatesCheckRunPage = {
  readonly items: readonly PipelineRun[];
  readonly pageItemCount: number;
};

export type VerifyGatesWorkItem = { readonly item: WorkItem };

export type VerifyGatesRepositoryFacts = {
  readonly binding: "resolved" | "address-unresolved" | "remote-unsupported";
  readonly head: {
    readonly branch?: string;
    readonly sha?: string;
    readonly detached: boolean;
  };
};

export type VerifyGatesWorkflowFacts = {
  readonly outcome: "read" | "failed" | "absent";
  readonly names: readonly string[];
};

/** Everything the pure evaluator consumes (one frozen fact bundle). */
export type VerifyGatesFacts = {
  readonly changeRef: string;
  readonly lifecycle: { readonly evaluation: VerifyLedgerEvaluation };
  readonly repository: VerifyGatesRepositoryFacts;
  readonly workflow: VerifyGatesWorkflowFacts;
  readonly openPullRequests: VerifyGatesReadResult<VerifyGatesOpenPrPage>;
  readonly deliveryRequestDetail: VerifyGatesReadResult<VerifyGatesDetail>;
  readonly checkRuns: VerifyGatesReadResult<VerifyGatesCheckRunPage>;
  readonly workItem: VerifyGatesReadResult<VerifyGatesWorkItem>;
  /** The bounded substituted-seat report entries the squash gate cites (GH-421). */
  readonly substitutedSeats?: readonly VerifyGatesSubstitutedSeat[];
};

export type VerifyGatesEvaluation = {
  readonly overall: VerifyGateVerdict;
  readonly summary: VerifyGatesSummary;
  readonly gates: readonly VerifyGateRecord[];
};

/** A full 40- or 64-hex SHA (case-insensitive). */
export const isFullHexSha = (value: string | undefined): value is string =>
  value !== undefined && /^[0-9a-fA-F]{40}(?:[0-9a-fA-F]{24})?$/.test(value);

const sameSha = (left: string, right: string): boolean =>
  left.toLowerCase() === right.toLowerCase();

/** The one deterministic open-PR resolution rule (DM-13). */
export const resolveOpenPr = (input: {
  readonly branch?: string;
  readonly detached: boolean;
  readonly pageItemCount: number;
  readonly items: readonly DeliveryRequest[];
}): OpenPrResolution => {
  const branch = input.branch;
  if (input.detached || branch === undefined || branch.length === 0) {
    return { outcome: "branch-unresolved", openCount: 0, matchCount: 0 };
  }
  const matches = input.items.filter((item) => item.sourceRef === branch);
  const matchCount = matches.length;
  const pageItemCount = boundedPageCount(input.pageItemCount, VERIFY_GATES_OPEN_PR_LIMIT);
  if (pageItemCount >= VERIFY_GATES_OPEN_PR_LIMIT) {
    return {
      outcome: "ambiguous-open-pr",
      branch,
      openCount: pageItemCount,
      matchCount,
    };
  }
  if (matchCount === 1) {
    const request = matches[0];
    return {
      outcome: "resolved",
      branch,
      openCount: input.items.length,
      matchCount,
      ...(request === undefined ? {} : { deliveryRequest: request }),
    };
  }
  if (matchCount > 1) {
    return {
      outcome: "ambiguous-open-pr",
      branch,
      openCount: input.items.length,
      matchCount,
    };
  }
  return input.items.length === 0
    ? { outcome: "no-open-pr", branch, openCount: 0, matchCount: 0 }
    : { outcome: "branch-mismatch", branch, openCount: input.items.length, matchCount: 0 };
};

/**
 * The declared expected-set validity rule (TDR-0072 DR-1): exported UNCHANGED
 * so the merge path reuses the battery's rule — the body is not edited, the
 * single battery call site is kept, and no second validity predicate exists.
 */
export const expectedSetValid = (facts: VerifyGatesWorkflowFacts): boolean => {
  if (facts.outcome !== "read") return false;
  if (facts.names.length === 0 || facts.names.length > VERIFY_GATES_MAX_EXPECTED_JOBS) return false;
  const seen = new Set<string>();
  for (const name of facts.names) {
    if (name.length === 0 || name.length > VERIFY_GATES_MAX_EXPECTED_JOB_NAME_CHARS) return false;
    if (seen.has(name)) return false;
    seen.add(name);
  }
  return true;
};

const sourceOf = <T>(
  name: VerifyGateSourceName,
  read: VerifyGatesReadResult<T>,
  empty = false,
): VerifyGateSource => {
  if (read.ok) return { name, outcome: empty ? "observed-empty" : "read" };
  if (read.reason === "not-found") {
    return {
      name,
      outcome: "absent",
      failureClass: read.failureClass ?? "provider.not-found",
    };
  }
  if (read.reason === "not-attempted" || read.reason === "unresolved") {
    return { name, outcome: read.reason };
  }
  return {
    name,
    outcome: "failed",
    ...("failureCode" in read && read.failureCode !== undefined
      ? { failureCode: read.failureCode }
      : {}),
    ...("failureClass" in read && read.failureClass !== undefined
      ? { failureClass: read.failureClass }
      : {}),
  };
};

const notAttempted = (name: VerifyGateSourceName): VerifyGateSource => ({
  name,
  outcome: "not-attempted",
});

const readSource = (name: VerifyGateSourceName, empty = false): VerifyGateSource => ({
  name,
  outcome: empty ? "observed-empty" : "read",
});

const failureReason = (
  read: VerifyGatesReadFailure | VerifyGatesNotAttempted,
): VerifyGateReason => {
  if (read.reason === "credential-unavailable") return "credential-unavailable";
  if (read.reason === "address-unresolved") return "address-unresolved";
  return "read-failed";
};

const citation = (
  sources: readonly VerifyGateSource[],
  identity: VerifyGateIdentity,
  counts: readonly VerifyGateCount[],
  names: readonly VerifyGateNameList[],
  reasons: readonly VerifyGateReason[],
): VerifyGateCitation => ({
  sources,
  identity,
  counts,
  names,
  reasons: reasons.length === 0 ? ["read-failed"] : reasons,
});

const gate = (
  id: string,
  verdict: VerifyGateVerdict,
  reason: VerifyGateReason,
  citationValue: VerifyGateCitation,
): VerifyGateRecord => ({ id, verdict, reason, citation: citationValue });

const lifecycleGate = (facts: VerifyGatesFacts): VerifyGateRecord => {
  const evaluation = facts.lifecycle.evaluation;
  const identity = EMPTY_IDENTITY(facts.changeRef);
  const counts: VerifyGateCount[] = [
    count("required", evaluation.declaration.requiredCount),
    count("completed", evaluation.declaration.completedCount),
    count("missing", evaluation.missingPhases.length),
    count("registryRecords", evaluation.registry.recordCount),
    count("registryTransitions", evaluation.registry.transitionCount),
    count("overlaid", evaluation.registry.overlaidPhases.length),
  ];
  const names = [nameList("missing-phases", evaluation.missingPhases)];
  const missingSource = (): VerifyGateSource => ({
    name: "pm-notes",
    outcome: evaluation.code === "lint.target.missing" ? "absent" : "failed",
    ...(evaluation.code === undefined ? {} : { failureCode: evaluation.code }),
  });

  if (evaluation.outcome === "failed") {
    return gate(
      "lifecycle-finalization",
      "fail",
      "lifecycle-incomplete",
      citation([missingSource(), notAttempted("delivery-registry")], identity, counts, names, [
        "lifecycle-incomplete",
      ]),
    );
  }
  if (evaluation.outcome === "state-unverified") {
    return gate(
      "lifecycle-finalization",
      "unknown",
      "lifecycle-unverifiable",
      citation(
        [
          readSource("pm-notes"),
          {
            name: "delivery-registry",
            outcome: "failed",
            ...(evaluation.code === undefined ? {} : { failureCode: evaluation.code }),
          },
        ],
        identity,
        counts,
        names,
        ["lifecycle-unverifiable"],
      ),
    );
  }
  const pass = evaluation.outcome === "finished";
  return gate(
    "lifecycle-finalization",
    pass ? "pass" : "fail",
    pass ? "lifecycle-complete" : "lifecycle-incomplete",
    citation(
      [
        {
          name: "pm-notes",
          outcome: "read",
          ...(pass || evaluation.code === undefined ? {} : { failureCode: evaluation.code }),
        },
        readSource("delivery-registry"),
      ],
      identity,
      counts,
      names,
      [pass ? "lifecycle-complete" : "lifecycle-incomplete"],
    ),
  );
};

const jobStates = new Map<string, number>([
  ["failed", 0],
  ["canceled", 1],
  ["pending", 2],
  ["skipped", 3],
  ["succeeded", 4],
]);

const normalizedJobState = (run: PipelineRun): string | undefined => run.jobs[0]?.jobState;

const worstState = (current: string | undefined, next: string): string => {
  if (current === undefined) return next;
  const currentRank = jobStates.get(current) ?? 0;
  const nextRank = jobStates.get(next) ?? 0;
  return nextRank < currentRank ? next : current;
};

const ciGate = (facts: VerifyGatesFacts): VerifyGateRecord => {
  const identity = EMPTY_IDENTITY(facts.changeRef);
  const list = facts.openPullRequests;
  const detail = facts.deliveryRequestDetail;
  const checkRuns = facts.checkRuns;
  const bindingResolved = facts.repository.binding === "resolved";
  const workflowSource: VerifyGateSource =
    facts.workflow.outcome === "read"
      ? readSource("repository-ci-workflow")
      : {
          name: "repository-ci-workflow",
          outcome: facts.workflow.outcome,
        };

  if (!expectedSetValid(facts.workflow)) {
    return gate(
      "ci-green",
      "fail",
      "ci-expected-jobs-invalid",
      citation(
        [
          workflowSource,
          notAttempted("github-delivery-request-detail"),
          notAttempted("github-check-runs"),
        ],
        identity,
        [],
        [],
        ["ci-expected-jobs-invalid"],
      ),
    );
  }
  const expected = facts.workflow.names;

  if (!bindingResolved) {
    return gate(
      "ci-green",
      "unknown",
      "address-unresolved",
      citation(
        [
          workflowSource,
          notAttempted("github-delivery-request-detail"),
          notAttempted("github-check-runs"),
        ],
        identity,
        [count("expected", expected.length)],
        [],
        ["address-unresolved"],
      ),
    );
  }

  if (!list.ok) {
    if (list.reason === "not-found") {
      return gate(
        "ci-green",
        "fail",
        "head-unresolved",
        citation(
          [
            workflowSource,
            notAttempted("github-delivery-request-detail"),
            notAttempted("github-check-runs"),
          ],
          identity,
          [count("expected", expected.length)],
          [],
          ["head-unresolved"],
        ),
      );
    }
    if (list.reason === "not-attempted" || list.reason === "unresolved") {
      return gate(
        "ci-green",
        "fail",
        "head-unresolved",
        citation(
          [
            workflowSource,
            notAttempted("github-delivery-request-detail"),
            notAttempted("github-check-runs"),
          ],
          identity,
          [count("expected", expected.length)],
          [],
          ["head-unresolved"],
        ),
      );
    }
    return gate(
      "ci-green",
      "unknown",
      failureReason(list),
      citation(
        [
          workflowSource,
          notAttempted("github-delivery-request-detail"),
          notAttempted("github-check-runs"),
        ],
        identity,
        [],
        [],
        [failureReason(list)],
      ),
    );
  }

  const resolution = resolveOpenPr({
    detached: facts.repository.head.detached,
    ...(facts.repository.head.branch === undefined ? {} : { branch: facts.repository.head.branch }),
    pageItemCount: list.value.pageItemCount,
    items: list.value.items,
  });
  if (resolution.outcome !== "resolved") {
    return gate(
      "ci-green",
      "fail",
      "head-unresolved",
      citation(
        [
          workflowSource,
          notAttempted("github-delivery-request-detail"),
          notAttempted("github-check-runs"),
        ],
        identity,
        [count("expected", expected.length)],
        [],
        ["head-unresolved"],
      ),
    );
  }

  if (!detail.ok) {
    if (detail.reason === "not-found") {
      return gate(
        "ci-green",
        "fail",
        "head-unresolved",
        citation(
          [
            workflowSource,
            sourceOf("github-delivery-request-detail", detail),
            notAttempted("github-check-runs"),
          ],
          {
            ...identity,
            ...(resolution.deliveryRequest === undefined
              ? {}
              : { deliveryRequest: resolution.deliveryRequest.identity.entityId }),
          },
          [count("expected", expected.length)],
          [],
          ["head-unresolved"],
        ),
      );
    }
    return gate(
      "ci-green",
      "unknown",
      failureReason(detail),
      citation(
        [
          workflowSource,
          sourceOf("github-delivery-request-detail", detail),
          notAttempted("github-check-runs"),
        ],
        identity,
        [],
        [],
        [failureReason(detail)],
      ),
    );
  }

  const request = detail.value.request;
  const detailIdentity: VerifyGateIdentity = {
    ...identity,
    deliveryRequest: request.identity.entityId,
    ...(request.sourceHeadSha === undefined ? {} : { headSha: request.sourceHeadSha }),
  };
  if (!isFullHexSha(request.sourceHeadSha)) {
    return gate(
      "ci-green",
      "fail",
      "head-unresolved",
      citation(
        [
          workflowSource,
          readSource("github-delivery-request-detail"),
          notAttempted("github-check-runs"),
        ],
        detailIdentity,
        [count("expected", expected.length)],
        [],
        ["head-unresolved"],
      ),
    );
  }

  if (!checkRuns.ok) {
    if (checkRuns.reason === "not-found") {
      return gate(
        "ci-green",
        "unknown",
        "read-failed",
        citation(
          [
            workflowSource,
            readSource("github-delivery-request-detail"),
            {
              name: "github-check-runs",
              outcome: "absent",
              failureClass: checkRuns.failureClass ?? "provider.not-found",
            },
          ],
          detailIdentity,
          [],
          [],
          ["read-failed"],
        ),
      );
    }
    return gate(
      "ci-green",
      "unknown",
      failureReason(checkRuns),
      citation(
        [
          workflowSource,
          readSource("github-delivery-request-detail"),
          sourceOf("github-check-runs", checkRuns),
        ],
        detailIdentity,
        [],
        [],
        [failureReason(checkRuns)],
      ),
    );
  }

  const runs = checkRuns.value.items;
  const runsCount = boundedPageCount(checkRuns.value.pageItemCount, VERIFY_GATES_CI_RUN_LIMIT);
  const counts = new Map<string, number>([
    ["failed", 0],
    ["canceled", 0],
    ["pending", 0],
    ["skipped", 0],
    ["succeeded", 0],
  ]);
  const effective = new Map<string, string>();
  let unrecognized = false;
  for (const run of runs) {
    const state = normalizedJobState(run);
    if (state === undefined) {
      unrecognized = true;
      continue;
    }
    const bucket = state === "running" || state === "queued" ? "pending" : state;
    if (counts.has(bucket)) {
      counts.set(bucket, (counts.get(bucket) ?? 0) + 1);
    } else {
      unrecognized = true;
    }
    effective.set(run.pipelineName, worstState(effective.get(run.pipelineName), bucket));
  }
  const succeeded = counts.get("succeeded") ?? 0;
  const failed = counts.get("failed") ?? 0;
  const pending = counts.get("pending") ?? 0;
  const skipped = counts.get("skipped") ?? 0;
  const canceled = counts.get("canceled") ?? 0;
  const missingNames = expected.filter((name) => !effective.has(name));
  const failedNames = [...effective.entries()]
    .filter(([, state]) => state === "failed")
    .map(([name]) => name);
  const pendingNames = [...effective.entries()]
    .filter(([, state]) => state === "pending" || state === "canceled")
    .map(([name]) => name);
  const skippedExpected = expected.filter((name) => effective.get(name) === "skipped");
  const succeededExpected = expected.filter((name) => effective.get(name) === "succeeded");
  const ciCounts: VerifyGateCount[] = [
    count("expected", expected.length),
    count("runs", runsCount),
    count("succeeded", succeeded),
    count("failed", failed),
    count("pending", pending),
    count("skipped", skipped),
    count("canceled", canceled),
    count("missing", missingNames.length),
  ];
  const ciNames: VerifyGateNameList[] = [
    nameList("missing-jobs", missingNames),
    nameList("failed-jobs", failedNames, "lexicographic"),
    nameList("pending-jobs", pendingNames, "lexicographic"),
  ];
  const sources: VerifyGateSource[] = [
    workflowSource,
    readSource("github-delivery-request-detail"),
    readSource("github-check-runs"),
  ];

  if (runsCount >= VERIFY_GATES_CI_RUN_LIMIT) {
    return gate(
      "ci-green",
      "unknown",
      "ci-truncated",
      citation(sources, detailIdentity, ciCounts, ciNames, ["ci-truncated"]),
    );
  }
  if (runsCount === 0) {
    return gate(
      "ci-green",
      "fail",
      "ci-no-runs",
      citation(sources, detailIdentity, ciCounts, ciNames, ["ci-no-runs"]),
    );
  }
  if (failed > 0 || unrecognized) {
    return gate(
      "ci-green",
      "fail",
      "ci-failed",
      citation(sources, detailIdentity, ciCounts, ciNames, ["ci-failed"]),
    );
  }
  if (canceled > 0) {
    return gate(
      "ci-green",
      "fail",
      "ci-canceled",
      citation(sources, detailIdentity, ciCounts, ciNames, ["ci-canceled"]),
    );
  }
  if (pending > 0) {
    return gate(
      "ci-green",
      "fail",
      "ci-pending",
      citation(sources, detailIdentity, ciCounts, ciNames, ["ci-pending"]),
    );
  }
  if (
    missingNames.length === 0 &&
    succeededExpected.length === 0 &&
    skippedExpected.length === expected.length
  ) {
    return gate(
      "ci-green",
      "fail",
      "ci-all-skipped",
      citation(sources, detailIdentity, ciCounts, ciNames, ["ci-all-skipped"]),
    );
  }
  if (missingNames.length > 0) {
    return gate(
      "ci-green",
      "fail",
      "ci-missing-jobs",
      citation(sources, detailIdentity, ciCounts, ciNames, ["ci-missing-jobs"]),
    );
  }
  if (succeededExpected.length === 0) {
    return gate(
      "ci-green",
      "fail",
      "ci-all-skipped",
      citation(sources, detailIdentity, ciCounts, ciNames, ["ci-all-skipped"]),
    );
  }
  return gate(
    "ci-green",
    "pass",
    "ci-green",
    citation(sources, detailIdentity, ciCounts, ciNames, ["ci-green"]),
  );
};

const repositoryHeadSource = (facts: VerifyGatesFacts): VerifyGateSource => {
  if (facts.repository.head.detached) return { name: "repository-head", outcome: "unresolved" };
  if (isFullHexSha(facts.repository.head.sha)) return readSource("repository-head");
  return { name: "repository-head", outcome: "unresolved" };
};

const parityGate = (facts: VerifyGatesFacts): VerifyGateRecord => {
  const identity: VerifyGateIdentity = {
    ...EMPTY_IDENTITY(facts.changeRef),
    ...(facts.repository.head.branch === undefined ? {} : { branch: facts.repository.head.branch }),
    ...(facts.repository.head.sha === undefined ? {} : { localSha: facts.repository.head.sha }),
  };
  const list = facts.openPullRequests;
  const detail = facts.deliveryRequestDetail;
  const headSource = repositoryHeadSource(facts);
  const bindingResolved = facts.repository.binding === "resolved";

  if (!bindingResolved) {
    return gate(
      "push-parity",
      "unknown",
      "address-unresolved",
      citation(
        [
          headSource,
          notAttempted("github-delivery-request-list"),
          notAttempted("github-delivery-request-detail"),
        ],
        identity,
        [count("compared", 0), count("matched", 0)],
        [],
        ["address-unresolved"],
      ),
    );
  }
  if (facts.repository.head.detached) {
    return gate(
      "push-parity",
      "fail",
      "branch-unresolved",
      citation(
        [
          headSource,
          notAttempted("github-delivery-request-list"),
          notAttempted("github-delivery-request-detail"),
        ],
        identity,
        [count("compared", 0), count("matched", 0)],
        [],
        ["branch-unresolved"],
      ),
    );
  }
  if (!list.ok) {
    if (list.reason === "not-found") {
      return gate(
        "push-parity",
        "fail",
        "no-open-pr",
        citation(
          [
            headSource,
            sourceOf("github-delivery-request-list", list),
            notAttempted("github-delivery-request-detail"),
          ],
          identity,
          [count("compared", 0), count("matched", 0)],
          [],
          ["no-open-pr"],
        ),
      );
    }
    const reason = failureReason(list);
    return gate(
      "push-parity",
      "unknown",
      reason,
      citation(
        [
          headSource,
          sourceOf("github-delivery-request-list", list),
          notAttempted("github-delivery-request-detail"),
        ],
        identity,
        [],
        [],
        [reason],
      ),
    );
  }
  const resolution = resolveOpenPr({
    detached: facts.repository.head.detached,
    ...(facts.repository.head.branch === undefined ? {} : { branch: facts.repository.head.branch }),
    pageItemCount: list.value.pageItemCount,
    items: list.value.items,
  });
  if (resolution.outcome !== "resolved") {
    return gate(
      "push-parity",
      "fail",
      resolution.outcome,
      citation(
        [
          headSource,
          sourceOf("github-delivery-request-list", list, list.value.items.length === 0),
          notAttempted("github-delivery-request-detail"),
        ],
        identity,
        [count("compared", 0), count("matched", 0)],
        [],
        [resolution.outcome],
      ),
    );
  }
  if (!detail.ok) {
    if (detail.reason === "not-found") {
      return gate(
        "push-parity",
        "fail",
        "head-unresolved",
        citation(
          [
            headSource,
            readSource("github-delivery-request-list"),
            sourceOf("github-delivery-request-detail", detail),
          ],
          {
            ...identity,
            ...(resolution.deliveryRequest === undefined
              ? {}
              : {
                  deliveryRequest: resolution.deliveryRequest.identity.entityId,
                  baseRef: resolution.deliveryRequest.targetRef,
                }),
          },
          [count("compared", 0), count("matched", 0)],
          [],
          ["head-unresolved"],
        ),
      );
    }
    const reason = failureReason(detail);
    return gate(
      "push-parity",
      "unknown",
      reason,
      citation(
        [
          headSource,
          readSource("github-delivery-request-list"),
          sourceOf("github-delivery-request-detail", detail),
        ],
        identity,
        [],
        [],
        [reason],
      ),
    );
  }
  const request = detail.value.request;
  const remote = request.sourceHeadSha;
  const detailIdentity: VerifyGateIdentity = {
    ...identity,
    deliveryRequest: request.identity.entityId,
    baseRef: request.targetRef,
    ...(remote === undefined ? {} : { headSha: remote }),
  };
  if (!isFullHexSha(facts.repository.head.sha) || !isFullHexSha(remote)) {
    return gate(
      "push-parity",
      "fail",
      "head-unresolved",
      citation(
        [
          headSource,
          readSource("github-delivery-request-list"),
          readSource("github-delivery-request-detail"),
        ],
        detailIdentity,
        [count("compared", 0), count("matched", 0)],
        [],
        ["head-unresolved"],
      ),
    );
  }
  const matched = sameSha(facts.repository.head.sha, remote);
  return gate(
    "push-parity",
    matched ? "pass" : "fail",
    matched ? "parity-matched" : "parity-mismatched",
    citation(
      [
        headSource,
        readSource("github-delivery-request-list"),
        readSource("github-delivery-request-detail"),
      ],
      detailIdentity,
      [count("compared", 1), count("matched", matched ? 1 : 0)],
      [],
      [matched ? "parity-matched" : "parity-mismatched"],
    ),
  );
};

const squashSignals = (request: DeliveryRequest): VerifyGateNameList =>
  nameList("squash-signals", [
    `draft=${request.reviewState === "draft" ? "true" : "false"}`,
    `mergeable=${request.mergeableState ?? "unknown"}`,
  ]);

const substitutedSeatSignals = (
  seats: readonly VerifyGatesSubstitutedSeat[] | undefined,
): VerifyGateNameList | undefined => {
  const entries = seats ?? [];
  if (entries.length === 0) return undefined;
  return nameList(
    "substituted-seats",
    entries.map((entry) => {
      const from =
        entry.fromModel === undefined
          ? entry.fromProvider
          : entry.fromModel.startsWith(`${entry.fromProvider}/`)
            ? entry.fromModel
            : `${entry.fromProvider}/${entry.fromModel}`;
      const to = entry.toModel.startsWith(`${entry.toProvider}/`)
        ? entry.toModel
        : `${entry.toProvider}/${entry.toModel}`;
      const seconds = Number.isFinite(entry.durationSeconds)
        ? Math.max(0, Math.trunc(entry.durationSeconds))
        : 0;
      return `${entry.seat}:${from}->${to} cause=${entry.cause} ${String(seconds)}s`;
    }),
  );
};

const surfaceCount = (
  name: VerifyGateCountName,
  value: number | undefined,
): VerifyGateCount | undefined =>
  value !== undefined && Number.isFinite(value) && value >= 0 ? count(name, value) : undefined;

const squashGate = (facts: VerifyGatesFacts): VerifyGateRecord => {
  const identity: VerifyGateIdentity = {
    ...EMPTY_IDENTITY(facts.changeRef),
    ...(facts.repository.head.branch === undefined ? {} : { branch: facts.repository.head.branch }),
  };
  const list = facts.openPullRequests;
  const detail = facts.deliveryRequestDetail;
  const bindingResolved = facts.repository.binding === "resolved";
  const emptyNoDetail = (
    verdict: VerifyGateVerdict,
    reason: VerifyGateReason,
    sources: readonly VerifyGateSource[],
  ): VerifyGateRecord =>
    gate("squash-preflight", verdict, reason, citation(sources, identity, [], [], [reason]));

  if (!bindingResolved) {
    return emptyNoDetail("unknown", "address-unresolved", [
      notAttempted("github-delivery-request-list"),
      notAttempted("github-delivery-request-detail"),
    ]);
  }
  if (facts.repository.head.detached) {
    return emptyNoDetail("fail", "branch-unresolved", [
      notAttempted("github-delivery-request-list"),
      notAttempted("github-delivery-request-detail"),
    ]);
  }
  if (!list.ok) {
    if (list.reason === "not-found") {
      return emptyNoDetail("fail", "no-open-pr", [
        sourceOf("github-delivery-request-list", list),
        notAttempted("github-delivery-request-detail"),
      ]);
    }
    const reason = failureReason(list);
    return emptyNoDetail("unknown", reason, [
      sourceOf("github-delivery-request-list", list),
      notAttempted("github-delivery-request-detail"),
    ]);
  }
  const resolution = resolveOpenPr({
    detached: facts.repository.head.detached,
    ...(facts.repository.head.branch === undefined ? {} : { branch: facts.repository.head.branch }),
    pageItemCount: list.value.pageItemCount,
    items: list.value.items,
  });
  if (resolution.outcome !== "resolved") {
    return emptyNoDetail("fail", resolution.outcome, [
      sourceOf("github-delivery-request-list", list, list.value.items.length === 0),
      notAttempted("github-delivery-request-detail"),
    ]);
  }
  const listIdentity: VerifyGateIdentity = {
    ...identity,
    ...(resolution.deliveryRequest === undefined
      ? {}
      : { deliveryRequest: resolution.deliveryRequest.identity.entityId }),
  };
  if (!detail.ok) {
    if (detail.reason === "not-found") {
      return gate(
        "squash-preflight",
        "fail",
        "head-unresolved",
        citation(
          [
            readSource("github-delivery-request-list"),
            sourceOf("github-delivery-request-detail", detail),
          ],
          listIdentity,
          [],
          [],
          ["head-unresolved"],
        ),
      );
    }
    const reason = failureReason(detail);
    return gate(
      "squash-preflight",
      "unknown",
      reason,
      citation(
        [
          readSource("github-delivery-request-list"),
          sourceOf("github-delivery-request-detail", detail),
        ],
        listIdentity,
        [],
        [],
        [reason],
      ),
    );
  }
  const request = detail.value.request;
  const fullIdentity: VerifyGateIdentity = {
    ...listIdentity,
    deliveryRequest: request.identity.entityId,
    baseRef: request.targetRef,
    ...(request.sourceHeadSha === undefined ? {} : { headSha: request.sourceHeadSha }),
  };
  const commits = surfaceCount("commits", request.commitCount);
  const changedFiles = surfaceCount("changedFiles", request.changedFileCount);
  const counts = [commits, changedFiles].filter(
    (entry): entry is VerifyGateCount => entry !== undefined,
  );
  const substitutedNames = substitutedSeatSignals(facts.substitutedSeats);
  const names = [
    squashSignals(request),
    ...(substitutedNames === undefined ? [] : [substitutedNames]),
  ];
  const sources = [
    readSource("github-delivery-request-list"),
    readSource("github-delivery-request-detail"),
  ];
  const verdictFor = (reason: VerifyGateReason): VerifyGateRecord =>
    gate(
      "squash-preflight",
      reason === "squash-ready" ? "pass" : "fail",
      reason,
      citation(sources, fullIdentity, counts, names, [reason]),
    );

  if (request.reviewState === "merged" || request.reviewState === "closed") {
    return verdictFor("squash-not-open");
  }
  if (request.reviewState === "draft") return verdictFor("squash-draft");
  if (request.targetRef !== VERIFY_GATES_INTEGRATION_BASE) {
    return verdictFor("squash-target-mismatch");
  }
  if (request.mergeableState === "conflicting") return verdictFor("squash-conflicting");
  if (request.mergeableState === "not-mergeable") return verdictFor("squash-not-mergeable");
  if (request.mergeableState !== "mergeable") return verdictFor("squash-mergeability-unknown");
  if (commits === undefined || changedFiles === undefined) {
    return verdictFor("squash-surface-unknown");
  }
  if (commits.value <= 0) return verdictFor("squash-no-commits");
  if (changedFiles.value <= 0) return verdictFor("squash-no-changes");
  return verdictFor("squash-ready");
};

const ownerGate = (facts: VerifyGatesFacts): VerifyGateRecord => {
  const workItem = facts.workItem;
  const identity: VerifyGateIdentity = {
    changeRef: facts.changeRef,
    workItem: facts.changeRef,
  };
  if (facts.repository.binding !== "resolved") {
    return gate(
      "owner-gate",
      "unknown",
      "address-unresolved",
      citation([notAttempted("github-work-item")], identity, [], [], ["address-unresolved"]),
    );
  }
  if (!workItem.ok) {
    if (workItem.reason === "not-found") {
      return gate(
        "owner-gate",
        "fail",
        "ticket-unresolved",
        citation([sourceOf("github-work-item", workItem)], identity, [], [], ["ticket-unresolved"]),
      );
    }
    if (workItem.reason === "unresolved") {
      return gate(
        "owner-gate",
        "fail",
        "ticket-unresolved",
        citation(
          [{ name: "github-work-item", outcome: "unresolved" }],
          identity,
          [],
          [],
          ["ticket-unresolved"],
        ),
      );
    }
    const reason = failureReason(workItem);
    return gate(
      "owner-gate",
      "unknown",
      reason,
      citation([sourceOf("github-work-item", workItem)], identity, [], [], [reason]),
    );
  }
  const labels = workItem.value.item.labels;
  const ownerLabels = STATUS_OWNER_ATTENTION_LABELS.filter((owner) =>
    labels.some((label) => label.toLowerCase() === owner.toLowerCase()),
  );
  const counts = [count("labels", labels.length), count("ownerLabels", ownerLabels.length)];
  const names = [nameList("owner-labels", ownerLabels)];
  const present = ownerLabels.length > 0;
  return gate(
    "owner-gate",
    present ? "fail" : "pass",
    present ? "owner-gate-present" : "owner-gate-absent",
    citation([readSource("github-work-item")], identity, counts, names, [
      present ? "owner-gate-present" : "owner-gate-absent",
    ]),
  );
};

const summarize = (gates: readonly VerifyGateRecord[]): VerifyGatesSummary => ({
  gates: gates.length,
  passed: gates.filter((entry) => entry.verdict === "pass").length,
  failed: gates.filter((entry) => entry.verdict === "fail").length,
  unknown: gates.filter((entry) => entry.verdict === "unknown").length,
});

const overallOf = (gates: readonly VerifyGateRecord[]): VerifyGateVerdict => {
  if (gates.every((entry) => entry.verdict === "pass")) return "pass";
  if (gates.some((entry) => entry.verdict === "fail")) return "fail";
  return "unknown";
};

/** Evaluate exactly five gates in the fixed contract order, with no short-circuit. */
export const evaluateVerifyGates = (facts: VerifyGatesFacts): VerifyGatesEvaluation => {
  const records: Record<VerifyGateId, VerifyGateRecord> = {
    "lifecycle-finalization": lifecycleGate(facts),
    "ci-green": ciGate(facts),
    "push-parity": parityGate(facts),
    "owner-gate": ownerGate(facts),
    "squash-preflight": squashGate(facts),
  };
  const gates = VERIFY_GATES_GATE_ORDER.map((id) => records[id]);
  return { overall: overallOf(gates), summary: summarize(gates), gates };
};

const referenceFor = (gateId: string, citationValue: VerifyGateCitation): string => {
  const identity = citationValue.identity;
  const raw =
    gateId === "lifecycle-finalization" || gateId === "owner-gate"
      ? identity.changeRef
      : gateId === "ci-green"
        ? (identity.headSha ?? identity.changeRef)
        : gateId === "push-parity"
          ? (identity.deliveryRequest ?? identity.branch ?? identity.localSha ?? identity.changeRef)
          : (identity.deliveryRequest ?? identity.branch ?? identity.changeRef);
  return clamp(raw.length === 0 ? "-" : raw, VERIFY_GATES_MAX_REF_CHARS);
};

const countsSegment = (citationValue: VerifyGateCitation): string => {
  if (citationValue.counts.length === 0) return "-";
  return citationValue.counts.map((entry) => `${entry.name}=${entry.value}`).join(",");
};

const namesSegment = (citationValue: VerifyGateCitation, valueBudget?: number): string => {
  const rendered = citationValue.names
    .filter((entry) => entry.values.length > 0)
    .map((entry) => {
      const values = valueBudget === undefined ? entry.values : entry.values.slice(0, valueBudget);
      const omitted = entry.omitted + (entry.values.length - values.length);
      return `${entry.kind}=${JSON.stringify(values)}${omitted > 0 ? `+${omitted}` : ""}`;
    });
  return rendered.length === 0 ? "-" : rendered.join(" ");
};

/** One gate's bounded summary line (internal, shared with the narrowed renderer). */
export const verifyGateSummaryLine = (entry: VerifyGateRecord, valueBudget?: number): string => {
  const sources = entry.citation.sources
    .map((source) => `${source.name}:${source.outcome}`)
    .join("+");
  return `${entry.id} ${entry.verdict} reason=${entry.reason} source=${sources} ref=${referenceFor(entry.id, entry.citation)} counts=${countsSegment(entry.citation)} names=${namesSegment(entry.citation, valueBudget)}`;
};

/**
 * The one delivered failure-summary header formula (DEC-15): the delivered
 * tokens, with the pinned narrowed segment appended when one is supplied.
 */
export const verifyGatesSummaryHeader = (
  evaluation: Pick<VerifyGatesEvaluation, "overall" | "summary">,
  narrowed?: { readonly mirrorsJob: string; readonly mirrorBreadth: readonly string[] },
): string => {
  const result = evaluation.overall === "fail" ? "fail" : "unknown";
  const header = `result=${result}; gates=${evaluation.summary.passed}/${evaluation.summary.gates} passed, ${evaluation.summary.failed} failed, ${evaluation.summary.unknown} unknown`;
  if (narrowed === undefined) return header;
  const identifiers =
    narrowed.mirrorBreadth.length <= VERIFY_GATES_MAX_CITATION_NAMES
      ? narrowed.mirrorBreadth.join(",")
      : `${narrowed.mirrorBreadth.slice(0, VERIFY_GATES_MAX_CITATION_NAMES).join(",")} omitted=${narrowed.mirrorBreadth.length - VERIFY_GATES_MAX_CITATION_NAMES}`;
  return `${header}; scope=narrowed mirror=${narrowed.mirrorsJob} breadth=${identifiers}`;
};

/** Render the bounded deterministic failure summary (Appendix D). */
export const renderVerifyGatesFailureSummary = (evaluation: VerifyGatesEvaluation): string => {
  const header = verifyGatesSummaryHeader(evaluation);
  const render = (valueBudget?: number): string =>
    [header, ...evaluation.gates.map((entry) => verifyGateSummaryLine(entry, valueBudget))].join(
      "\n",
    );
  const full = render();
  if (full.length <= VERIFY_GATES_MAX_SUMMARY_BYTES) return full;
  // The full block exceeds the byte bound. Shrink the name lists (never drop a
  // gate line or a `counts=`/`names=` segment) until the six lines fit (N-5).
  for (let budget = VERIFY_GATES_MAX_CITATION_NAMES - 1; budget >= 0; budget -= 1) {
    const candidate = render(budget);
    if (candidate.length <= VERIFY_GATES_MAX_SUMMARY_BYTES) return candidate;
    if (budget === 0) return candidate;
  }
  return full;
};

const shortSha = (value: string | undefined): string =>
  value === undefined ? "-" : value.slice(0, 7);

const humanLineFor = (entry: VerifyGateRecord): string => {
  const citationValue = entry.citation;
  const names = (kind: VerifyGateNameKind): string => {
    const list = citationValue.names.find((candidate) => candidate.kind === kind);
    return list === undefined || list.values.length === 0 ? "-" : list.values.join(",");
  };
  const countValue = (name: VerifyGateCountName): number | undefined =>
    citationValue.counts.find((candidate) => candidate.name === name)?.value;
  switch (entry.id) {
    case "lifecycle-finalization":
      return `${entry.id}  ${entry.verdict}  [pm-notes+delivery-registry]  variant=${citationValue.identity.changeRef === "" ? "unknown" : citationValue.counts.find((candidate) => candidate.name === "required")?.value === 6 ? "lite" : "full"} required=${countValue("required") ?? 0} completed=${countValue("completed") ?? 0} missing=${names("missing-phases")}`;
    case "ci-green":
      return `${entry.id}  ${entry.verdict}  [repository-ci-workflow+github-delivery-request-detail+github-check-runs]  sha=${shortSha(citationValue.identity.headSha)} expected=${countValue("expected") ?? 0} runs=${countValue("runs") ?? 0} failed=${countValue("failed") ?? 0} missing=${names("missing-jobs")}`;
    case "push-parity":
      return `${entry.id}  ${entry.verdict}  [repository-head+github-delivery-request-list+github-delivery-request-detail]  branch=${citationValue.identity.branch ?? "-"} local=${shortSha(citationValue.identity.localSha)} remote=${shortSha(citationValue.identity.headSha)}`;
    case "owner-gate":
      return `${entry.id}  ${entry.verdict}  [github-work-item]  work-item=${citationValue.identity.workItem ?? citationValue.identity.changeRef} owner-labels=${names("owner-labels")}`;
    case "squash-preflight": {
      const signals = citationValue.names.find((candidate) => candidate.kind === "squash-signals");
      const draft = signals?.values.some((value) => value === "draft=true") === true;
      const mergeable =
        signals?.values
          .find((value) => value.startsWith("mergeable="))
          ?.slice("mergeable=".length) ?? "unknown";
      return `${entry.id}  ${entry.verdict}  [github-delivery-request-list+github-delivery-request-detail]  pr=${citationValue.identity.deliveryRequest ?? "-"} base=${citationValue.identity.baseRef ?? "-"} draft=${draft ? "yes" : "no"} mergeable=${mergeable} commits=${countValue("commits") ?? "-"} files=${countValue("changedFiles") ?? "-"}`;
    }
    default:
      return `${entry.id}  ${entry.verdict}  [${citationValue.sources.map((source) => source.name).join("+")}]  ref=${referenceFor(entry.id, citationValue)} counts=${countsSegment(citationValue)} names=${namesSegment(citationValue)}`;
  }
};

/** Render exactly six deterministic human success lines (Appendix E). */
export const renderVerifyGatesHuman = (report: VerifyGatesReport, brand: BrandIdentity): string => {
  const header = `${brand.binaryName} verify gates ${report.changeRef}  pass  ${report.summary.passed}/${report.summary.gates}`;
  return `${[header, ...report.gates.map((entry) => humanLineFor(entry))].join("\n")}\n`;
};

/** Find the first unknown gate's error-table identity, if any. */
export const verifyGatesUnknownIdentity = (
  evaluation: VerifyGatesEvaluation,
): ErrorTableEntry | undefined => {
  for (const entry of evaluation.gates) {
    if (entry.verdict !== "unknown") continue;
    for (const source of entry.citation.sources) {
      if (source.failureCode === undefined) continue;
      const row = (ERROR_TABLE as readonly ErrorTableEntry[]).find(
        (candidate) => candidate.code === source.failureCode,
      );
      if (row !== undefined) return row;
    }
  }
  return undefined;
};

/**
 * Evaluate the battery projection of a declared gate set (GH-225 F-1).
 *
 * The five built-in entries reuse the shipped evaluator; a repo-declared
 * `required-ci-job` or `tracker-freshness` entry is evaluated from the same
 * facts and cited in the same shape. Declared order is the report order, so the
 * default set reproduces the shipped five-gate bytes exactly.
 */
export const evaluateDeclaredBattery = (
  facts: VerifyGatesFacts,
  entries: readonly MergeGateEntry[],
): VerifyGatesEvaluation => {
  const builtIn = evaluateVerifyGates(facts);
  const builtInById = new Map(builtIn.gates.map((entry) => [entry.id, entry]));
  const records: VerifyGateRecord[] = entries.map((entry) => {
    const existing = builtInById.get(entry.id);
    if (existing !== undefined) return existing;
    return evaluateDeclaredEntry(facts, entry);
  });
  return { overall: overallOf(records), summary: summarize(records), gates: records };
};

const declaredFailureReason = (
  read: VerifyGatesReadFailure | VerifyGatesAbsence | VerifyGatesNotAttempted,
): VerifyGateReason => (read.reason === "not-found" ? "read-failed" : failureReason(read));

const declaredIdentity = (facts: VerifyGatesFacts): VerifyGateIdentity => {
  const detail = facts.deliveryRequestDetail;
  const headSha = detail.ok ? detail.value.request.sourceHeadSha : undefined;
  return {
    changeRef: facts.changeRef,
    ...(headSha === undefined ? {} : { headSha }),
  };
};

const evaluateDeclaredEntry = (
  facts: VerifyGatesFacts,
  entry: MergeGateEntry,
): VerifyGateRecord => {
  const identity = declaredIdentity(facts);
  const checkRuns = facts.checkRuns;
  if (entry.recipe === "required-ci-job") {
    const jobName = entry.job ?? entry.id;
    if (!checkRuns.ok) {
      const reason = declaredFailureReason(checkRuns);
      return gate(
        entry.id,
        "unknown",
        reason,
        citation([sourceOf("github-check-runs", checkRuns)], identity, [], [], [reason]),
      );
    }
    const evaluationValue = evaluateRequiredJobGate({
      jobName,
      runs: checkRuns.value.items,
      pageSha: identity.headSha,
      headSha: identity.headSha ?? "",
    });
    return gate(
      entry.id,
      evaluationValue.verdict,
      evaluationValue.reason,
      citation(
        [readSource("github-check-runs", checkRuns.value.items.length === 0)],
        identity,
        evaluationValue.counts,
        evaluationValue.names,
        [evaluationValue.reason],
      ),
    );
  }
  if (entry.recipe === "tracker-freshness") {
    const workItem = facts.workItem;
    if (!workItem.ok) {
      const reason = declaredFailureReason(workItem);
      return gate(
        entry.id,
        "unknown",
        reason,
        citation([sourceOf("github-work-item", workItem)], identity, [], [], [reason]),
      );
    }
    const labels = workItem.value.item.labels;
    const ownerLabels = ownerAttentionLabels(labels);
    const present = ownerLabels.length > 0;
    return gate(
      entry.id,
      present ? "fail" : "pass",
      present ? "owner-gate-present" : "owner-gate-absent",
      citation(
        [readSource("github-work-item")],
        { ...identity, workItem: facts.changeRef },
        [count("labels", labels.length), count("ownerLabels", ownerLabels.length)],
        [nameList("owner-labels", ownerLabels)],
        [present ? "owner-gate-present" : "owner-gate-absent"],
      ),
    );
  }
  return gate(entry.id, "unknown", "read-failed", citation([], identity, [], [], ["read-failed"]));
};

/**
 * Evaluate the CI-only head mode's one bounded check-run page (GH-412 F-5,
 * AC-F5-5, R12/R25). It returns the delivered verdict together with the
 * delivered `ci-*` reason; `green`, `red`, `pending`, and `unknown` remain the
 * tail's derived labels, never contract tokens.
 */
export const evaluateHeadCi = (
  page: VerifyGatesCheckRunPage,
  options: { readonly expectedJobs?: readonly string[]; readonly truncated?: boolean } = {},
): {
  readonly verdict: VerifyGateVerdict;
  readonly reason: VerifyGateReason;
  readonly total: number;
} => {
  const total = page.items.length;
  if (options.truncated === true) return { verdict: "unknown", reason: "ci-truncated", total };
  if (total === 0) return { verdict: "unknown", reason: "ci-no-runs", total };
  const jobs = page.items.flatMap((run) => run.jobs);
  if (jobs.some((job) => job.jobState === "failed")) {
    return { verdict: "fail", reason: "ci-failed", total };
  }
  if (jobs.some((job) => job.jobState === "running" || job.jobState === "queued")) {
    return { verdict: "unknown", reason: "ci-pending", total };
  }
  if (jobs.some((job) => job.jobState === "canceled")) {
    return { verdict: "unknown", reason: "ci-canceled", total };
  }
  if (jobs.length === 0) return { verdict: "unknown", reason: "ci-missing-jobs", total };
  const succeeded = jobs.filter((job) => job.jobState === "succeeded").length;
  if (succeeded === 0) return { verdict: "unknown", reason: "ci-all-skipped", total };
  if (options.expectedJobs !== undefined && options.expectedJobs.length > 0) {
    const present = new Set(jobs.map((job) => job.jobName));
    if (options.expectedJobs.some((name) => !present.has(name))) {
      return { verdict: "unknown", reason: "ci-missing-jobs", total };
    }
  }
  return { verdict: "pass", reason: "ci-green", total };
};
/**
 * Evaluate the lifecycle quality-gates execution evidence (GH-438 PH-06, #93).
 *
 * Green requires the aggregate command to exit zero without timing out, the
 * parsed test-execution counts to show at least one executed test and no
 * selected-but-unexecuted remainder (or failure), and every required proof
 * obligation to be a fresh PASS on the current merge candidate with an
 * available vault evidence body. Every failure names the obligation id and
 * cites the evidence reference so the outcome never hides a missing or stale
 * body behind a green aggregate exit.
 */
export const evaluateQualityGateEvidence = (input: {
  readonly status: number;
  readonly timedOut: boolean;
  readonly counts?: ObligationCounts;
  readonly obligations: readonly VerifyGatesQualityObligationEvidence[];
}): VerifyGatesQualityEvidenceEvaluation => {
  const references: string[] = [];
  const reasons: string[] = [];
  if (input.timedOut) {
    reasons.push(
      "aggregate-check-timed-out: the test-execution evidence is incomplete because the aggregate run timed out",
    );
  } else if (input.status !== 0) {
    reasons.push(
      `aggregate-check-failed: the aggregate run exited ${String(input.status)}, so the test-execution evidence is red`,
    );
  }
  const counts = input.counts;
  if (counts === undefined) {
    reasons.push(
      "zero executed test-execution evidence: the aggregate output carried no parsable counts (selected 0, executed 0)",
    );
  } else {
    if (counts.executed <= 0) {
      reasons.push(
        `zero executed test-execution evidence: selected ${String(counts.selected)}, executed ${String(counts.executed)}, passed ${String(counts.passed)}, failed ${String(counts.failed)}, skipped ${String(counts.skipped)}`,
      );
    }
    if (counts.selected > counts.executed) {
      reasons.push(
        `partial test-execution evidence: selected ${String(counts.selected)} > executed ${String(counts.executed)} (skipped ${String(counts.skipped)}), so not every selected test ran`,
      );
    }
    if (counts.failed > 0) {
      reasons.push(
        `red test-execution evidence: failed ${String(counts.failed)} of ${String(counts.executed)} executed tests`,
      );
    }
  }
  const outcomes: VerifyGatesQualityObligationOutcome[] = [];
  for (const obligation of input.obligations) {
    if (!obligation.requiredForMerge) continue;
    if (obligation.evidence !== undefined) {
      references.push(`${obligation.proofId}=${obligation.evidence}`);
    }
    const base = {
      proofId: obligation.proofId,
      status: obligation.status,
      ...(obligation.evidence === undefined ? {} : { evidence: obligation.evidence }),
    };
    if (obligation.status !== "PASS") {
      const reason = `required obligation ${obligation.proofId} evidence status is ${obligation.status} (evidence ${obligation.evidence ?? "unrecorded"})`;
      reasons.push(reason);
      outcomes.push({ ...base, ok: false, reason });
      continue;
    }
    if (!obligation.fresh || (obligation.staleReasons?.length ?? 0) > 0) {
      const detail = (obligation.staleReasons ?? []).join("; ");
      const reason = `required obligation ${obligation.proofId} evidence is stale${detail.length === 0 ? "" : `: ${detail}`} (evidence ${obligation.evidence ?? "unrecorded"})`;
      reasons.push(reason);
      outcomes.push({ ...base, ok: false, reason });
      continue;
    }
    if (obligation.evidenceAvailable !== true) {
      const detail = obligation.evidenceReason?.trim();
      const reason = `required obligation ${obligation.proofId} evidence body is missing or absent${detail === undefined || detail.length === 0 ? "" : `: ${detail}`} (evidence ${obligation.evidence ?? "unrecorded"})`;
      reasons.push(reason);
      outcomes.push({ ...base, ok: false, reason });
      continue;
    }
    outcomes.push({
      ...base,
      ok: true,
      reason: `required obligation ${obligation.proofId} carries fresh PASS execution evidence ${obligation.evidence ?? "(unrecorded)"}`,
    });
  }
  if (reasons.length === 0) {
    const countText =
      counts === undefined
        ? ""
        : ` (selected ${String(counts.selected)}, executed ${String(counts.executed)}, passed ${String(counts.passed)}, skipped ${String(counts.skipped)})`;
    const refText = references.length === 0 ? "" : `; evidence ${references.join(", ")}`;
    return {
      verdict: "pass",
      reason: `aggregate-check-passed with execution evidence${countText}${refText}`,
      references,
      obligations: outcomes,
    };
  }
  const refText = references.length === 0 ? "" : `; evidence references ${references.join(", ")}`;
  return {
    verdict: "fail",
    reason: `${reasons.join("; ")}${refText}`,
    references,
    obligations: outcomes,
  };
};

const ADMISSION_FIELD_MAX = QUALITY_GATES_DIAGNOSTIC_FIELD_MAX_CHARS;
const ADMISSION_FINDING_LIMIT = QUALITY_GATES_DIAGNOSTIC_ENTRY_LIMIT;

const admissionClamp = (value: string): string => clamp(value, ADMISSION_FIELD_MAX);

const admissionUnavailableText = (value: string): string =>
  value.replace(/\bmissing\b/giu, "unavailable");

const admissionRefOf = (changeRef: string | undefined): string => {
  const trimmed = changeRef?.trim();
  return trimmed === undefined || trimmed.length === 0 ? "<ref>" : trimmed;
};

const admissionProofRemediation = (ref: string, proofId: string): string =>
  `jaiship obligation run ${ref} --leg candidate --id ${proofId}`;

const admissionVerifyRemediation = (ref: string, action: string): string =>
  `${action} then re-run jaiship verify gates ${ref} --quality-gates`;

const admissionPathRemediation = (code: string, ref: string): string => {
  if (code === "change.paths.out-of-scope") {
    return admissionVerifyRemediation(ref, "declare or revert the path");
  }
  if (code === "change.map.protected") {
    return admissionVerifyRemediation(ref, "record owner sign-off");
  }
  return admissionVerifyRemediation(ref, "resolve the blocking path finding");
};

const admissionDriftRemediation = (ref: string): string =>
  admissionVerifyRemediation(ref, "stabilize the checkout at one head with fresh proof evidence");

const admissionFindingOf = (finding: VerifyGatesAdmissionFinding): VerifyGatesAdmissionFinding => ({
  kind: finding.kind,
  code: admissionClamp(finding.code),
  ...(finding.identifier === undefined ? {} : { identifier: admissionClamp(finding.identifier) }),
  ...(finding.status === undefined ? {} : { status: admissionClamp(finding.status) }),
  detail: admissionClamp(finding.detail),
  remediation: admissionClamp(finding.remediation),
});

const admissionProofIssue = (
  obligation: VerifyGatesQualityObligationEvidence,
): string | undefined => {
  if (obligation.status !== "PASS") {
    return `required proof ${obligation.proofId} status is ${obligation.status}`;
  }
  if (!obligation.fresh || (obligation.staleReasons?.length ?? 0) > 0) {
    const reasons = (obligation.staleReasons ?? []).join("; ");
    return `required proof ${obligation.proofId} is stale${reasons.length === 0 ? "" : `: ${reasons}`}`;
  }
  if (obligation.evidenceAvailable !== true) {
    const reason = obligation.evidenceReason?.trim() ?? "";
    return `required proof ${obligation.proofId} evidence body is missing or unavailable${reason.length === 0 ? "" : `: ${reason}`}`;
  }
  return undefined;
};

const admissionProofIsFreshPass = (obligation: VerifyGatesQualityObligationEvidence): boolean =>
  obligation.status === "PASS" &&
  obligation.fresh &&
  (obligation.staleReasons?.length ?? 0) === 0 &&
  obligation.evidenceAvailable === true;

const admissionDriftFindings = (
  facts: VerifyGatesAdmissionFacts,
  previous: VerifyGatesAdmissionFacts,
  ref: string,
): VerifyGatesAdmissionFinding[] => {
  const drift: VerifyGatesAdmissionFinding[] = [];
  const driftRemediation = admissionDriftRemediation(ref);
  if (previous.head.status === "resolved" && facts.head.status === "resolved") {
    if (previous.head.headSha !== facts.head.headSha) {
      drift.push(
        admissionFindingOf({
          kind: "drift",
          code: "verify.gates.failed",
          identifier: "head",
          status: "changed",
          detail: `head changed from ${previous.head.headSha} to ${facts.head.headSha}`,
          remediation: driftRemediation,
        }),
      );
    }
    if (previous.head.treeDigest !== facts.head.treeDigest) {
      drift.push(
        admissionFindingOf({
          kind: "drift",
          code: "verify.gates.failed",
          identifier: "tree",
          status: "changed",
          detail: `tree digest changed from ${previous.head.treeDigest} to ${facts.head.treeDigest}`,
          remediation: driftRemediation,
        }),
      );
    }
  }
  if (previous.evidence.status === "read" && facts.evidence.status === "read") {
    const currentByProof = new Map<string, VerifyGatesQualityObligationEvidence>();
    for (const obligation of facts.evidence.obligations) {
      if (!currentByProof.has(obligation.proofId)) {
        currentByProof.set(obligation.proofId, obligation);
      }
    }
    for (const prior of previous.evidence.obligations) {
      if (!prior.requiredForMerge || !admissionProofIsFreshPass(prior)) continue;
      const current = currentByProof.get(prior.proofId);
      if (current !== undefined && admissionProofIsFreshPass(current)) continue;
      const newState =
        current === undefined
          ? "no current obligation fact"
          : `status ${current.status}, ${current.fresh ? "fresh" : "stale"}${(current.staleReasons?.length ?? 0) > 0 ? " with stale reasons" : ""}, evidence ${current.evidenceAvailable === true ? "available" : "unavailable"}`;
      drift.push(
        admissionFindingOf({
          kind: "drift",
          code: "verify.gates.failed",
          identifier: prior.proofId,
          status: current?.status ?? "absent",
          detail: `required proof ${prior.proofId} changed from PASS fresh with available evidence to ${newState}`,
          remediation: admissionProofRemediation(ref, prior.proofId),
        }),
      );
    }
  }
  return drift;
};

/**
 * Evaluate quality-gates admission preconditions from pure prerequisite facts
 * (GH-657 DEC-01).
 *
 * Refuses failed or unresolvable required reads as verify.gates.unavailable
 * (never reporting them missing), refuses known blocking path findings and
 * required proofs that are not fresh PASS with available evidence as
 * verify.gates.failed, ignores non-blocking warnings, and compares an optional
 * previous baseline to refuse on head, tree or proof-freshness drift. It never
 * reads aggregate counts, exit status, output or any result the invocation
 * itself produces. Findings are capped at the existing diagnostic entry/field
 * bounds with omissions disclosed.
 */
export const evaluateQualityGatesAdmission = (input: {
  readonly facts: VerifyGatesAdmissionFacts;
  readonly previous?: VerifyGatesAdmissionFacts;
  readonly changeRef?: string;
}): VerifyGatesAdmissionEvaluation => {
  const facts = input.facts;
  const ref = admissionRefOf(input.changeRef);
  const findings: VerifyGatesAdmissionFinding[] = [];
  let unavailable = false;
  const verifyRemediation = (action: string): string => admissionVerifyRemediation(ref, action);

  if (facts.head.status !== "resolved") {
    unavailable = true;
    const rawDetail =
      facts.head.status === "unresolved"
        ? "head is unresolved; the head fact is unavailable"
        : `head fact is unavailable${facts.head.detail === undefined ? "" : `: ${facts.head.detail}`}`;
    findings.push(
      admissionFindingOf({
        kind: "head",
        code: "verify.gates.unavailable",
        status: "unavailable",
        detail: admissionUnavailableText(rawDetail),
        remediation: verifyRemediation("resolve HEAD"),
      }),
    );
  }

  if (facts.paths.status === "unavailable") {
    unavailable = true;
    const rawDetail = `paths fact is unavailable${facts.paths.detail === undefined ? "" : `: ${facts.paths.detail}`}`;
    findings.push(
      admissionFindingOf({
        kind: "paths",
        code: "verify.gates.unavailable",
        status: "unavailable",
        detail: admissionUnavailableText(rawDetail),
        remediation: verifyRemediation("make the contract, diff and surface map readable"),
      }),
    );
  } else {
    for (const entry of facts.paths.blocking) {
      findings.push(
        admissionFindingOf({
          kind: "paths",
          code: entry.code,
          identifier: entry.path,
          status: "blocking",
          detail:
            entry.detail === undefined
              ? `blocking path finding ${entry.code} at ${entry.path}`
              : entry.detail,
          remediation: admissionPathRemediation(entry.code, ref),
        }),
      );
    }
  }

  if (facts.evidence.status === "unavailable") {
    unavailable = true;
    const rawDetail = `evidence fact is unavailable${facts.evidence.detail === undefined ? "" : `: ${facts.evidence.detail}`}`;
    findings.push(
      admissionFindingOf({
        kind: "evidence",
        code: "verify.gates.unavailable",
        status: "unavailable",
        detail: admissionUnavailableText(rawDetail),
        remediation: verifyRemediation("restore the prerequisite evidence read"),
      }),
    );
  } else {
    for (const obligation of facts.evidence.obligations) {
      if (!obligation.requiredForMerge) continue;
      const issue = admissionProofIssue(obligation);
      if (issue === undefined) continue;
      findings.push(
        admissionFindingOf({
          kind: "evidence",
          code: "verify.gates.failed",
          identifier: obligation.proofId,
          status: obligation.status,
          detail: issue,
          remediation: admissionProofRemediation(ref, obligation.proofId),
        }),
      );
    }
  }

  const drift =
    input.previous === undefined ? [] : admissionDriftFindings(facts, input.previous, ref);
  const all = [...findings, ...drift];
  const kept = all.slice(0, ADMISSION_FINDING_LIMIT);
  const omittedFindings = Math.max(0, all.length - kept.length);

  if (all.length === 0) {
    if (facts.head.status !== "resolved") {
      return {
        verdict: "refuse",
        code: "verify.gates.unavailable",
        reason: "admission refused: head is unavailable",
        findings: [],
        omittedFindings: 0,
      };
    }
    return {
      verdict: "admit",
      headSha: admissionClamp(facts.head.headSha),
      treeDigest: admissionClamp(facts.head.treeDigest),
    };
  }

  const code: "verify.gates.failed" | "verify.gates.unavailable" =
    unavailable || kept.some((finding) => finding.code === "verify.gates.unavailable")
      ? "verify.gates.unavailable"
      : "verify.gates.failed";
  const basis =
    code === "verify.gates.unavailable"
      ? kept.filter((finding) => finding.code === "verify.gates.unavailable")
      : kept.filter((finding) => finding.code !== "verify.gates.unavailable");
  const reasonBasis = basis.length === 0 ? kept : basis;
  const reason = admissionClamp(
    `admission refused: ${reasonBasis.map((finding) => finding.detail).join("; ")}`,
  );
  return {
    verdict: "refuse",
    code,
    reason,
    findings: kept,
    omittedFindings,
  };
};

/** Where the resolved quality-gates bound came from. */
export type QualityGatesBoundOrigin = "configured" | "adaptive" | "default";

/** The largest timeout a runtime timer can represent without overflowing (2^31 - 1). */
const QUALITY_GATES_MAX_TIMER_MS = 2_147_483_647;

/** The pure quality-gates bound resolution result. */
export type QualityGatesBoundResolution =
  | {
      readonly ok: true;
      readonly boundMs: number;
      readonly origin: QualityGatesBoundOrigin;
    }
  | { readonly ok: false; readonly code: "config.value.invalid"; readonly detail: string };

/**
 * Resolve the quality-gates aggregate bound from a configured value or the
 * host's recorded completed durations (GH-614 AC-01).
 *
 * A configured positive integer wins as-is up to the timer ceiling. Otherwise
 * the bound is `max(3_600_000, ceil(2.5 * median(last five valid positive
 * durations)))` clamped to the timer ceiling when any recorded duration exists,
 * else the 3_600_000 ms floor. Any other configured value is refused
 * `config.value.invalid` naming the key.
 */
export const resolveQualityGatesBoundMs = (input: {
  readonly configured?: unknown;
  readonly recordedDurationsMs?: readonly number[];
}): QualityGatesBoundResolution => {
  if (input.configured !== undefined) {
    const configured = input.configured;
    if (
      typeof configured !== "number" ||
      !Number.isFinite(configured) ||
      !Number.isInteger(configured) ||
      configured <= 0 ||
      configured > QUALITY_GATES_MAX_TIMER_MS
    ) {
      return {
        ok: false,
        code: "config.value.invalid",
        detail: `${QUALITY_GATES_BOUND_CONFIG_KEY} must be a positive integer number of milliseconds no greater than ${String(QUALITY_GATES_MAX_TIMER_MS)}`,
      };
    }
    return { ok: true, boundMs: configured, origin: "configured" };
  }
  const durations = (input.recordedDurationsMs ?? []).filter(
    (value) => typeof value === "number" && Number.isFinite(value) && value > 0,
  );
  if (durations.length === 0) {
    return { ok: true, boundMs: QUALITY_GATES_TIMEOUT_MS, origin: "default" };
  }
  const sample = durations.slice(-QUALITY_GATES_BOUND_SAMPLE_SIZE);
  const sorted = [...sample].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  const median =
    sorted.length % 2 === 1
      ? (sorted[middle] ?? 0)
      : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
  const boundMs = Math.min(
    QUALITY_GATES_MAX_TIMER_MS,
    Math.max(QUALITY_GATES_TIMEOUT_MS, Math.ceil(QUALITY_GATES_BOUND_MULTIPLIER * median)),
  );
  return { ok: true, boundMs, origin: "adaptive" };
};

/**
 * Parse a host-local `quality-gates-runs.jsonl` document and return the
 * elapsed milliseconds of the last five green recorded runs in file order
 * (GH-614 AC-01). A green run carries verdict pass, timedOut false and a
 * positive finite elapsedMs; malformed, torn, non-matching, failed, timed-out
 * and legacy verdict-less lines are skipped.
 */
export const parseQualityGatesRunDurations = (text: string): number[] => {
  const durations: number[] = [];
  for (const rawLine of text.split("\n")) {
    const line = rawLine.trim();
    if (line.length === 0) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      continue;
    }
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) continue;
    const record = parsed as Record<string, unknown>;
    if (record.schemaId !== QUALITY_GATES_RUNS_SCHEMA_ID) continue;
    if (typeof record.changeRef !== "string") continue;
    if (record.verdict !== "pass") continue;
    if (record.timedOut !== false) continue;
    const elapsedMs = record.elapsedMs;
    if (typeof elapsedMs !== "number" || !Number.isFinite(elapsedMs) || elapsedMs <= 0) continue;
    durations.push(elapsedMs);
  }
  return durations.slice(-QUALITY_GATES_BOUND_SAMPLE_SIZE);
};

/**
 * Serialize one compact single-line `delivery.quality-gates.run.v1` JSONL
 * record with a trailing newline (GH-614 AC-01). JSON escaping keeps the
 * line free of embedded newlines; `verdict` is the additive computed gate
 * verdict (`pass` or `fail`).
 */
export const serializeQualityGatesRunRecord = (record: {
  readonly changeRef: string;
  readonly elapsedMs: number;
  readonly timedOut: boolean;
  readonly verdict: "pass" | "fail";
}): string =>
  `${JSON.stringify({
    schemaId: QUALITY_GATES_RUNS_SCHEMA_ID,
    changeRef: record.changeRef,
    elapsedMs: record.elapsedMs,
    timedOut: record.timedOut,
    verdict: record.verdict,
  })}\n`;

/* ------------------------------------------------------------------------- */
/* GH-656 — bounded quality-gates failure diagnostics helpers.                */
/* Pure: redaction arrives as a callback, every list/field/tail is bounded,   */
/* unsafe paths are omitted and malformed output never throws.                */
/* ------------------------------------------------------------------------- */

const DIAGNOSTIC_ANSI_ESCAPE = new RegExp(`${String.fromCharCode(0x1b)}\\[[0-9;]*m`, "gu");
const DIAGNOSTIC_FILE_EXTENSION = /\.[A-Za-z0-9]+$/u;
const DIAGNOSTIC_SAFE_PATH = /^[A-Za-z0-9._@+-]+(?:\/[A-Za-z0-9._@+-]+)*$/u;
const DIAGNOSTIC_HEADER = /^(\S+):$/u;
const DIAGNOSTIC_FAIL_LINE = /^\(fail\)\s+(.+)$/u;
const DIAGNOSTIC_FAIL_DURATION = /\s+\[\d+(?:\.\d+)?m?s\]$/u;

const UNPARSEABLE_DIAGNOSTIC_LIMITATION =
  "the runner output carried no recognizable failing-case line, so failing cases were not parsed";
const RECOGNIZABLE_RUNNER_SUMMARY =
  /(?:\bRan\s+\d+\s+tests?\b|(?:^|\s)\d+\s+(?:pass|fail|skip(?:ped)?|todo)\b)/imu;

const stripDiagnosticAnsi = (text: string): string => text.replace(DIAGNOSTIC_ANSI_ESCAPE, "");

const hasRecognizableRunnerSummary = (stdout: string, stderr: string): boolean =>
  RECOGNIZABLE_RUNNER_SUMMARY.test(stripDiagnosticAnsi(`${stdout}\n${stderr}`));

/**
 * Whether a path token is a safe repository-relative diagnostics file path.
 * Absolute, home (~), drive-letter, URL, parent or dot segment, redacted
 * marker and extension-less paths are unsafe.
 */
export const isSafeQualityGatesDiagnosticPath = (value: string): boolean => {
  const trimmed = value.trim();
  if (trimmed.length === 0) return false;
  if (
    trimmed.includes("://") ||
    trimmed.includes("<") ||
    trimmed.includes(">") ||
    trimmed.includes("[") ||
    trimmed.includes("]") ||
    trimmed.includes("\\")
  ) {
    return false;
  }
  if (trimmed.startsWith("/") || trimmed.startsWith("~") || trimmed.startsWith("-")) return false;
  if (/^[A-Za-z]:[\\/]/u.test(trimmed)) return false;
  if (!DIAGNOSTIC_FILE_EXTENSION.test(trimmed)) return false;
  if (!DIAGNOSTIC_SAFE_PATH.test(trimmed)) return false;
  if (trimmed.split("/").some((segment) => segment === "." || segment === "..")) return false;
  return true;
};

const looksLikeDiagnosticPathHeader = (value: string): boolean =>
  value.includes("/") ||
  value.includes("\\") ||
  value.includes("://") ||
  value.includes("..") ||
  value.includes("<") ||
  value.includes(">") ||
  value.includes("[") ||
  value.includes("]") ||
  value.startsWith("~") ||
  DIAGNOSTIC_FILE_EXTENSION.test(value);

const safeDiagnosticRedact = (text: string, redact?: (text: string) => string): string => {
  if (redact === undefined) return text;
  try {
    const redacted = redact(text);
    return typeof redacted === "string" ? redacted : "[redacted]";
  } catch {
    return "[redacted]";
  }
};

const utf8ByteLength = (text: string): number => new TextEncoder().encode(text).length;

/**
 * Compute the last at most `maxBytes` UTF-8 bytes of a string, redacted first
 * through the injected callback and never splitting a multi-byte character.
 */
export const qualityGatesDiagnosticTail = (
  text: string,
  redact?: (text: string) => string,
  maxBytes: number = QUALITY_GATES_DIAGNOSTIC_TAIL_MAX_BYTES,
): string => {
  const redacted = safeDiagnosticRedact(text, redact);
  const limit =
    Number.isFinite(maxBytes) && maxBytes > 0
      ? Math.trunc(maxBytes)
      : QUALITY_GATES_DIAGNOSTIC_TAIL_MAX_BYTES;
  if (utf8ByteLength(redacted) <= limit) return redacted;
  const characters = [...redacted];
  const kept: string[] = [];
  let bytes = 0;
  for (let index = characters.length - 1; index >= 0; index -= 1) {
    const character = characters[index] ?? "";
    const size = utf8ByteLength(character);
    if (bytes + size > limit) break;
    bytes += size;
    kept.push(character);
  }
  kept.reverse();
  return kept.join("");
};

const clampDiagnosticField = (redacted: string, counter: { value: number }): string => {
  const characters = [...redacted];
  if (characters.length <= QUALITY_GATES_DIAGNOSTIC_FIELD_MAX_CHARS) return redacted;
  counter.value += 1;
  return characters.slice(0, QUALITY_GATES_DIAGNOSTIC_FIELD_MAX_CHARS).join("");
};

const redactedDiagnosticField = (
  raw: string,
  redact: ((text: string) => string) | undefined,
  counter: { value: number },
): string =>
  clampDiagnosticField(safeDiagnosticRedact(raw, redact).replace(/\s+/gu, " ").trim(), counter);

const parseObservedFailingCases = (
  text: string,
): { readonly test: string; readonly file?: string }[] => {
  const cases: { readonly test: string; readonly file?: string }[] = [];
  let currentFile: string | undefined;
  for (const rawLine of stripDiagnosticAnsi(text).split(/\r?\n/u)) {
    const line = rawLine.trim();
    if (line.length === 0) continue;
    const header = DIAGNOSTIC_HEADER.exec(line);
    if (header?.[1] !== undefined) {
      const candidate = header[1];
      if (looksLikeDiagnosticPathHeader(candidate)) {
        currentFile = isSafeQualityGatesDiagnosticPath(candidate) ? candidate : undefined;
      }
      continue;
    }
    const fail = DIAGNOSTIC_FAIL_LINE.exec(line);
    if (fail?.[1] !== undefined) {
      const label = fail[1].replace(DIAGNOSTIC_FAIL_DURATION, "").trim();
      if (label.length === 0) continue;
      cases.push({
        test: label,
        ...(currentFile === undefined ? {} : { file: currentFile }),
      });
    }
  }
  return cases;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isDiagnosticsState = (value: unknown): value is QualityGatesDiagnosticsState =>
  value === "incomplete" ||
  value === "passed" ||
  value === "failed" ||
  value === "timed-out" ||
  value === "interrupted";

const isDiagnosticsParsing = (value: unknown): value is QualityGatesDiagnosticsParsing =>
  value === "parsed" || value === "unparseable" || value === "evidence-only" || value === "none";

const isStepVerdict = (value: unknown): value is QualityGatesStepDiagnostic["verdict"] =>
  value === "pass" || value === "fail" || value === "timed-out" || value === "incomplete";

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

/**
 * Build one bounded `delivery.quality-gates.diagnostics.v1` document.
 *
 * The complete stdout and stderr are scanned before tailing so an early
 * `(fail) ... > ...` line in a long stream is found; each failing case pairs
 * with the nearest preceding safe repository-relative `<path>:` header. The
 * injected redactor runs before every field truncation and byte tail. Unparseable
 * and evidence-only failures never invent a failing case or file.
 */
export const buildQualityGatesDiagnostics = (input: {
  readonly changeRef: string;
  readonly runId?: string;
  readonly state: QualityGatesDiagnosticsState;
  readonly steps?: readonly {
    readonly step: string;
    readonly verdict: QualityGatesStepDiagnostic["verdict"];
  }[];
  readonly failingStep?: string;
  readonly stdout?: string;
  readonly stderr?: string;
  readonly evidence?: readonly QualityGatesEvidenceStatus[];
  readonly parsing?: QualityGatesDiagnosticsParsing;
  readonly limitation?: string;
  readonly redact?: (text: string) => string;
}): QualityGatesDiagnostics => {
  const redact = input.redact;
  const counter = { value: 0 };
  const stdout = input.stdout ?? "";
  const stderr = input.stderr ?? "";
  const rawSteps = input.steps ?? [];
  const rawEvidence = input.evidence ?? [];
  const declaredFailure = [...rawSteps]
    .reverse()
    .find((entry) => entry.verdict === "fail" || entry.verdict === "timed-out");
  const lastStep = rawSteps.length > 0 ? rawSteps[rawSteps.length - 1] : undefined;
  const observedCases = [
    ...parseObservedFailingCases(stdout),
    ...parseObservedFailingCases(stderr),
  ];
  const outputPresent = stdout.trim().length > 0 || stderr.trim().length > 0;
  let parsing: QualityGatesDiagnosticsParsing;
  if (input.parsing !== undefined) {
    parsing =
      observedCases.length > 0 &&
      (input.parsing === "evidence-only" || input.parsing === "unparseable")
        ? "parsed"
        : input.parsing;
  } else if (observedCases.length > 0) {
    parsing = "parsed";
  } else if (outputPresent) {
    parsing =
      rawEvidence.length > 0 && hasRecognizableRunnerSummary(stdout, stderr)
        ? "evidence-only"
        : "unparseable";
  } else if (rawEvidence.length > 0) {
    parsing = "evidence-only";
  } else {
    parsing = "none";
  }
  const parsedCases = parsing === "parsed" ? observedCases : [];
  const rawFailingStep =
    input.failingStep !== undefined
      ? input.failingStep
      : parsing === "evidence-only" || parsing === "none"
        ? undefined
        : (declaredFailure?.step ?? lastStep?.step);
  const caseStepRaw = rawFailingStep ?? lastStep?.step ?? "";

  const keptSteps = rawSteps.slice(0, QUALITY_GATES_DIAGNOSTIC_ENTRY_LIMIT);
  const steps: QualityGatesStepDiagnostic[] = keptSteps.map((entry) => {
    const step = redactedDiagnosticField(entry.step, redact, counter);
    let stepParsing: QualityGatesDiagnosticsParsing = "none";
    if (
      parsing === "parsed" &&
      parsedCases.length > 0 &&
      (rawFailingStep !== undefined ? entry.step === rawFailingStep : entry === lastStep)
    ) {
      stepParsing = "parsed";
    } else if (
      parsing !== "parsed" &&
      parsing !== "none" &&
      rawFailingStep !== undefined &&
      entry.step === rawFailingStep
    ) {
      stepParsing = parsing;
    }
    return { step, verdict: entry.verdict, parsing: stepParsing };
  });

  const keptCases = parsedCases.slice(0, QUALITY_GATES_DIAGNOSTIC_ENTRY_LIMIT);
  const stepField = redactedDiagnosticField(caseStepRaw, redact, counter);
  const failingCases: QualityGatesFailingCase[] = keptCases.map((observed) => {
    const test = redactedDiagnosticField(observed.test, redact, counter);
    let file: string | undefined;
    if (observed.file !== undefined) {
      const redactedFile = safeDiagnosticRedact(observed.file, redact).trim();
      if (isSafeQualityGatesDiagnosticPath(redactedFile)) {
        file = clampDiagnosticField(redactedFile, counter);
      }
    }
    return {
      step: stepField,
      test,
      ...(file === undefined ? {} : { file }),
    };
  });

  const keptEvidence = rawEvidence.slice(0, QUALITY_GATES_DIAGNOSTIC_ENTRY_LIMIT);
  const evidence: QualityGatesEvidenceStatus[] = keptEvidence.map((entry) => ({
    proofId: redactedDiagnosticField(entry.proofId, redact, counter),
    status: redactedDiagnosticField(entry.status, redact, counter),
  }));

  const rawLimitation =
    input.limitation ?? (parsing === "unparseable" ? UNPARSEABLE_DIAGNOSTIC_LIMITATION : undefined);
  const limitation =
    rawLimitation === undefined
      ? undefined
      : redactedDiagnosticField(rawLimitation, redact, counter);
  const failingStep =
    rawFailingStep === undefined
      ? undefined
      : redactedDiagnosticField(rawFailingStep, redact, counter);
  const stdoutTail = stdout.length === 0 ? undefined : qualityGatesDiagnosticTail(stdout, redact);
  const stderrTail = stderr.length === 0 ? undefined : qualityGatesDiagnosticTail(stderr, redact);
  const runId =
    input.runId === undefined ? undefined : redactedDiagnosticField(input.runId, redact, counter);

  return {
    schemaId: QUALITY_GATES_DIAGNOSTICS_SCHEMA_ID,
    changeRef: redactedDiagnosticField(input.changeRef, redact, counter),
    ...(runId === undefined || runId.length === 0 ? {} : { runId }),
    state: input.state,
    steps,
    omittedSteps: Math.max(0, rawSteps.length - keptSteps.length),
    ...(failingStep === undefined || failingStep.length === 0 ? {} : { failingStep }),
    failingCases,
    omittedCases: Math.max(0, parsedCases.length - failingCases.length),
    evidence,
    omittedEvidence: Math.max(0, rawEvidence.length - evidence.length),
    parsing,
    ...(limitation === undefined || limitation.length === 0 ? {} : { limitation }),
    truncatedFields: counter.value,
    ...(stdoutTail === undefined ? {} : { stdoutTail }),
    ...(stderrTail === undefined ? {} : { stderrTail }),
  };
};

/** Serialize one diagnostics checkpoint document as complete JSON text. */
export const serializeQualityGatesDiagnostics = (diagnostics: QualityGatesDiagnostics): string =>
  `${JSON.stringify(diagnostics)}\n`;

/**
 * Parse one diagnostics checkpoint JSON document. Malformed text or a missing
 * or mismatched schema returns undefined and never throws.
 */
export const parseQualityGatesDiagnostics = (text: string): QualityGatesDiagnostics | undefined => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (!isRecord(parsed)) return undefined;
  if (parsed.schemaId !== QUALITY_GATES_DIAGNOSTICS_SCHEMA_ID) return undefined;
  if (typeof parsed.changeRef !== "string") return undefined;
  if (!isDiagnosticsState(parsed.state)) return undefined;
  if (!isDiagnosticsParsing(parsed.parsing)) return undefined;
  if (
    !isFiniteNumber(parsed.omittedSteps) ||
    !isFiniteNumber(parsed.omittedCases) ||
    !isFiniteNumber(parsed.omittedEvidence) ||
    !isFiniteNumber(parsed.truncatedFields)
  ) {
    return undefined;
  }
  if (!Array.isArray(parsed.steps)) return undefined;
  const steps: QualityGatesStepDiagnostic[] = [];
  for (const entry of parsed.steps) {
    if (
      !isRecord(entry) ||
      typeof entry.step !== "string" ||
      !isStepVerdict(entry.verdict) ||
      !isDiagnosticsParsing(entry.parsing)
    ) {
      return undefined;
    }
    steps.push({ step: entry.step, verdict: entry.verdict, parsing: entry.parsing });
  }
  if (!Array.isArray(parsed.failingCases)) return undefined;
  const failingCases: QualityGatesFailingCase[] = [];
  for (const entry of parsed.failingCases) {
    if (!isRecord(entry) || typeof entry.step !== "string" || typeof entry.test !== "string") {
      return undefined;
    }
    if (entry.file !== undefined && typeof entry.file !== "string") return undefined;
    failingCases.push({
      step: entry.step,
      test: entry.test,
      ...(typeof entry.file === "string" ? { file: entry.file } : {}),
    });
  }
  if (!Array.isArray(parsed.evidence)) return undefined;
  const evidence: QualityGatesEvidenceStatus[] = [];
  for (const entry of parsed.evidence) {
    if (!isRecord(entry) || typeof entry.proofId !== "string" || typeof entry.status !== "string") {
      return undefined;
    }
    evidence.push({ proofId: entry.proofId, status: entry.status });
  }
  if (parsed.failingStep !== undefined && typeof parsed.failingStep !== "string") return undefined;
  if (parsed.limitation !== undefined && typeof parsed.limitation !== "string") return undefined;
  if (parsed.stdoutTail !== undefined && typeof parsed.stdoutTail !== "string") return undefined;
  if (parsed.stderrTail !== undefined && typeof parsed.stderrTail !== "string") return undefined;
  if (parsed.runId !== undefined && typeof parsed.runId !== "string") return undefined;
  return {
    schemaId: QUALITY_GATES_DIAGNOSTICS_SCHEMA_ID,
    changeRef: parsed.changeRef,
    ...(typeof parsed.runId === "string" ? { runId: parsed.runId } : {}),
    state: parsed.state,
    steps,
    omittedSteps: Math.trunc(parsed.omittedSteps),
    ...(typeof parsed.failingStep === "string" ? { failingStep: parsed.failingStep } : {}),
    failingCases,
    omittedCases: Math.trunc(parsed.omittedCases),
    evidence,
    omittedEvidence: Math.trunc(parsed.omittedEvidence),
    parsing: parsed.parsing,
    ...(typeof parsed.limitation === "string" ? { limitation: parsed.limitation } : {}),
    truncatedFields: Math.trunc(parsed.truncatedFields),
    ...(typeof parsed.stdoutTail === "string" ? { stdoutTail: parsed.stdoutTail } : {}),
    ...(typeof parsed.stderrTail === "string" ? { stderrTail: parsed.stderrTail } : {}),
  };
};

/* ------------------------------------------------------------------------- */
/* GH-667 — systemic base-failure record and refusal detail helpers.          */
/* Pure: validate the bounded record within the 524_288-byte read cap, emit  */
/* compact JSON and cap/redact refusal fields. Never throws.                  */
/* ------------------------------------------------------------------------- */

const SYSTEMIC_CHAR_COUNT = (value: string): number => [...value].length;

const SYSTEMIC_ENTRY_KEYS = new Set([
  "repository",
  "integrationSha",
  "checks",
  "evidence",
  "fixRef",
  "classifiedAt",
  "expiresAt",
]);
const SYSTEMIC_EVIDENCE_KEYS = new Set(["kind", "baseSha", "observedAt"]);
const SYSTEMIC_FULL_SHA = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/u;
const SYSTEMIC_FIX_REF = /^[A-Z][A-Z0-9]*-[0-9]+$/u;

const systemicFieldOk = (value: string): boolean =>
  value.length > 0 && SYSTEMIC_CHAR_COUNT(value) <= SYSTEMIC_BASE_FAILURE_FIELD_MAX_CHARS;

const systemicTimeMs = (value: string): number | undefined => {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : undefined;
};

const unavailableRecord = (detail: string): SystemicBaseFailureRead => ({
  status: "unavailable",
  detail,
});

const parseSystemicEntry = (value: unknown): SystemicBaseFailureEntry | undefined => {
  if (!isRecord(value)) return undefined;
  for (const key of Object.keys(value)) {
    if (!SYSTEMIC_ENTRY_KEYS.has(key)) return undefined;
  }
  const repository = value.repository;
  const integrationSha = value.integrationSha;
  if (typeof repository !== "string" || !systemicFieldOk(repository)) return undefined;
  if (typeof integrationSha !== "string" || !SYSTEMIC_FULL_SHA.test(integrationSha)) {
    return undefined;
  }
  if (!Array.isArray(value.checks)) return undefined;
  const rawChecks: string[] = [];
  for (const check of value.checks) {
    if (typeof check !== "string") return undefined;
    rawChecks.push(check);
  }
  const checks = normalizeSystemicFailureChecks(rawChecks);
  if (
    checks === undefined ||
    checks.length !== rawChecks.length ||
    !checks.every((check, index) => check === rawChecks[index])
  ) {
    return undefined;
  }
  if (!isRecord(value.evidence)) return undefined;
  for (const key of Object.keys(value.evidence)) {
    if (!SYSTEMIC_EVIDENCE_KEYS.has(key)) return undefined;
  }
  const evidence = value.evidence;
  if (evidence.kind !== "integration-base-observation") return undefined;
  if (typeof evidence.baseSha !== "string" || !SYSTEMIC_FULL_SHA.test(evidence.baseSha)) {
    return undefined;
  }
  if (evidence.baseSha !== integrationSha) return undefined;
  if (
    typeof evidence.observedAt !== "string" ||
    systemicTimeMs(evidence.observedAt) === undefined
  ) {
    return undefined;
  }
  let fixRef: string | undefined;
  if (value.fixRef !== undefined) {
    if (typeof value.fixRef !== "string") return undefined;
    const trimmed = value.fixRef.trim();
    if (!systemicFieldOk(trimmed) || !SYSTEMIC_FIX_REF.test(trimmed)) return undefined;
    fixRef = trimmed;
  }
  if (typeof value.classifiedAt !== "string" || typeof value.expiresAt !== "string") {
    return undefined;
  }
  const classifiedMs = systemicTimeMs(value.classifiedAt);
  const expiresMs = systemicTimeMs(value.expiresAt);
  if (
    classifiedMs === undefined ||
    expiresMs === undefined ||
    expiresMs !== classifiedMs + SYSTEMIC_BASE_FAILURE_EVIDENCE_TTL_MS
  ) {
    return undefined;
  }
  return {
    repository,
    integrationSha,
    checks,
    evidence: {
      kind: "integration-base-observation",
      baseSha: evidence.baseSha,
      observedAt: evidence.observedAt,
    },
    ...(fixRef === undefined ? {} : { fixRef }),
    classifiedAt: value.classifiedAt,
    expiresAt: value.expiresAt,
  };
};

/**
 * Parse one host-local systemic base-failure record document. Malformed text,
 * a wrong schema, over-cap content or any invalid/over-cap entry returns
 * unavailable and never throws.
 */
export const parseSystemicBaseFailureRecord = (text: string): SystemicBaseFailureRead => {
  if (typeof text !== "string") return unavailableRecord("record content is not text");
  const byteLength = new TextEncoder().encode(text).length;
  if (byteLength > SYSTEMIC_BASE_FAILURE_FILE_MAX_BYTES) {
    return unavailableRecord(
      `record content exceeds ${String(SYSTEMIC_BASE_FAILURE_FILE_MAX_BYTES)} bytes`,
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return unavailableRecord("record content is malformed JSON");
  }
  if (!isRecord(parsed)) return unavailableRecord("record content is not an object");
  if (parsed.schemaId !== SYSTEMIC_BASE_FAILURE_SCHEMA_ID) {
    return unavailableRecord("record schema is not delivery.systemic-base-failure.v1");
  }
  if (!Array.isArray(parsed.entries)) {
    return unavailableRecord("record entries are not an array");
  }
  if (parsed.entries.length > SYSTEMIC_BASE_FAILURE_RETENTION_LIMIT) {
    return unavailableRecord("record exceeds the retention limit");
  }
  const entries: SystemicBaseFailureEntry[] = [];
  for (const rawEntry of parsed.entries) {
    const entry = parseSystemicEntry(rawEntry);
    if (entry === undefined) return unavailableRecord("record entry is invalid");
    entries.push(entry);
  }
  return {
    status: "read",
    record: { schemaId: SYSTEMIC_BASE_FAILURE_SCHEMA_ID, entries },
  };
};

/** Serialize one systemic base-failure record as compact JSON text. */
export const serializeSystemicBaseFailureRecord = (record: SystemicBaseFailureRecord): string =>
  JSON.stringify({
    schemaId: record.schemaId,
    entries: record.entries.map((entry) => ({
      repository: entry.repository,
      integrationSha: entry.integrationSha,
      checks: [...entry.checks],
      evidence: {
        kind: entry.evidence.kind,
        baseSha: entry.evidence.baseSha,
        observedAt: entry.evidence.observedAt,
      },
      ...(entry.fixRef === undefined ? {} : { fixRef: entry.fixRef }),
      classifiedAt: entry.classifiedAt,
      expiresAt: entry.expiresAt,
    })),
  });

const clampSystemicChars = (value: string, max: number): string => {
  const chars = [...value];
  return chars.length <= max ? value : chars.slice(0, max).join("");
};

const systemicRefusalText = (value: string, redact?: (text: string) => string): string =>
  clampSystemicChars(
    redact === undefined ? value : redact(value),
    SYSTEMIC_BASE_FAILURE_FIELD_MAX_CHARS,
  );

/**
 * Build the bounded refusal detail from a refuse decision: at most 20 check
 * names and every string capped at 120 characters, with the caller's redactor
 * applied before bounding.
 */
export const systemicBaseFailureRefusalDetail = (
  decision: Extract<SystemicBaseFailureDecision, { readonly verdict: "refuse" }>,
  redact?: (text: string) => string,
): SystemicBaseFailureRefusalDetail => {
  const checks = decision.checks
    .slice(0, SYSTEMIC_BASE_FAILURE_MAX_CHECKS)
    .map((check) => systemicRefusalText(check, redact));
  const evidence: SystemicBaseFailureEvidence = {
    kind: "integration-base-observation",
    baseSha: systemicRefusalText(decision.evidence.baseSha, redact),
    observedAt: systemicRefusalText(decision.evidence.observedAt, redact),
  };
  return {
    integrationSha: systemicRefusalText(decision.integrationSha, redact),
    checks,
    evidence,
    ...(decision.fixRef === undefined
      ? {}
      : { fixRef: systemicRefusalText(decision.fixRef, redact) }),
    confirmationSource: decision.confirmationSource,
    reason: systemicRefusalText(decision.reason, redact),
  };
};
