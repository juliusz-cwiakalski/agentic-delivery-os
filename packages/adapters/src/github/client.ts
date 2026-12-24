/**
 * The minimal GitHub read slice (GH-188 F-4).
 *
 * Direct REST via an injected, fetch-shaped transport; production composition
 * supplies the native-`fetch` transport. Credentials resolve exclusively through
 * the injected `CredentialPort` on every request.
 */
import {
  ARCHIVE_BACKFILL_MAX_PAGES,
  ARCHIVE_BACKFILL_PAGE_SIZE,
  type ArchiveTagInput,
  type ArchiveTagResult,
  CLOSEOUT_MAX_DEPENDENTS,
  CLOSEOUT_MILESTONE_PAGE_SIZE,
  CLOSEOUT_OPERATION_TIMEOUT_MS,
  type CloseoutReadObservation,
  type CloseoutReverseDependentObservation,
  type CredentialFailureProjection,
  type CredentialPort,
  type DeliveryRequest,
  type DeliveryStateAlias,
  type ExternalSystemInstance,
  type LandedRequestDiscoveryQuery,
  type LandedRequestPage,
  MERGE_EVIDENCE_ATTEMPT_LIMIT,
  MERGE_EVIDENCE_ATTEMPTS_LIST_READS,
  MERGE_EVIDENCE_JOBS_READS,
  MERGE_EVIDENCE_WORKFLOW_REQUEST_BUDGET,
  MERGE_EVIDENCE_WORKFLOW_RUN_LIMIT,
  type MergeDeliveryRequestInput,
  type MergeDeliveryRequestOutcome,
  type MergeWorkflowRunAttempt,
  type MergeWorkflowRunEvidence,
  type MilestoneAttachedItem,
  type MilestoneRecord,
  type MilestoneState,
  type PipelineRun,
  type ProviderQualifiedIdentity,
  STATUS_SOURCE_PIPELINE_LIMIT,
  type WorkflowMap,
  type WorkItem,
  type WorkItemComment,
} from "@delivery-os/core/contracts";
import type {
  ProviderReadResult,
  ProviderRequest,
  ProviderTransport,
  ProviderWriteResult,
} from "../io/provider-transport.js";
import { providerNotFoundFailure, providerPayloadFailure } from "../io/provider-transport.js";
import {
  normalizeCheckRuns,
  normalizeGithubIssue,
  normalizeGithubIssueList,
  normalizeGithubLandedRequests,
  normalizeGithubPullList,
  normalizeIssueDependencies,
  normalizeMergedDeliveryRequestList,
  normalizePullRequest,
  normalizeReviewThreads,
  normalizeThreadResolution,
  normalizeWorkflowJobPage,
  normalizeWorkflowRunPage,
  normalizeWorkItemObservation,
} from "./normalize.js";
import {
  GITHUB_WORKFLOW_MAP_SEED,
  type GithubTransitionCurrentRead,
  planGithubTransition,
  validateGithubWorkflowMap,
} from "./workflow-map.js";

/** The repository the read slice addresses (declared configuration data). */
export type GithubRepositoryRef = {
  readonly owner: string;
  readonly name: string;
};

/** Construction input for the GitHub read slice. */
export type GithubClientOptions = {
  readonly instance: ExternalSystemInstance;
  readonly credentials: CredentialPort;
  readonly repository: GithubRepositoryRef;
  /** The injected provider transport; defaults to native `fetch`. */
  readonly transport?: ProviderTransport;
  /** A short test override for the per-operation timeout; production omits it. */
  readonly timeoutMs?: number;
  /**
   * The injected issues transition map; absent means the declared seed. It is
   * validated exactly once per construction on the resolved map.
   */
  readonly workflowMap?: WorkflowMap;
};

/** One flat closeout work-item write input (DM-5). */
export type GithubWriteWorkItemInput = {
  readonly entityId: string;
  readonly add?: readonly string[];
  readonly remove?: readonly string[];
  readonly assignee?: "none";
};

/** One carrier-free human comment write (API-5); no metadata envelope. */
export type GithubWriteCommentInput = {
  readonly entityId: string;
  readonly body: string;
};

/**
 * The adapter-local two-variant content write (DM-9) for the existing
 * `write-delivery-request` operation. A create never lands and never sets merge
 * state; an update never creates.
 */
export type GithubDeliveryRequestWriteInput =
  | {
      readonly kind: "create";
      readonly sourceRef: string;
      readonly targetRef: string;
      readonly title: string;
      readonly body: string;
      /** Absent means the provider default; never a fabricated `false`. */
      readonly draft?: boolean;
    }
  | {
      readonly kind: "update";
      readonly deliveryRequest: ProviderQualifiedIdentity;
      readonly title?: string;
      readonly body?: string;
    };

/**
 * The widened transition input. The core closeout write port keeps its
 * `done`-only narrowing; this adapter-local widening adds the writable aliases
 * and the current-read precondition a `label-swap` write must be resolved
 * against with ZERO provider requests.
 */
export type GithubTransitionWorkItemInput = {
  readonly entityId: string;
  readonly deliveryState: DeliveryStateAlias;
  readonly current?: GithubTransitionCurrentRead;
};

/** The read and closeout write operations the GitHub client implements. */
export type GithubClient = {
  readonly readWorkItem: (issueNumber: number) => Promise<ProviderReadResult<WorkItem>>;
  readonly readDeliveryRequest: (
    pullNumber: number,
  ) => Promise<ProviderReadResult<DeliveryRequest>>;
  readonly readPipelineRun: (
    commitSha: string,
    limit?: number,
  ) => Promise<
    ProviderReadResult<{ readonly items: readonly PipelineRun[]; readonly pageItemCount: number }>
  >;
  /**
   * The additive bounded workflow-run attempt evidence read (GH-568 API-10):
   * one runs-list request, at most three prioritized-run attempts-list
   * requests and at most five attempt jobs reads inside its nine-request share.
   */
  readonly readWorkflowRunEvidence: (
    commitSha: string,
    limit?: number,
    options?: { readonly failingChecks?: readonly string[] },
  ) => Promise<ProviderReadResult<MergeWorkflowRunEvidence>>;
  readonly listWorkItems: (
    limit: number,
  ) => Promise<
    ProviderReadResult<{ readonly items: readonly WorkItem[]; readonly pageItemCount: number }>
  >;
  readonly listDeliveryRequests: (
    limit: number,
    options?: { readonly includeGateFacts?: boolean },
  ) => Promise<
    ProviderReadResult<{
      readonly items: readonly DeliveryRequest[];
      readonly pageItemCount: number;
    }>
  >;
  readonly readWorkItemObservation: (
    entityId: string,
    options?: { readonly includeComments?: boolean },
  ) => Promise<CloseoutReadObservation<WorkItem>>;
  readonly findMergedDeliveryRequest: (input: {
    readonly workItemRef: string;
    readonly limit: number;
  }) => Promise<CloseoutReadObservation<DeliveryRequest>>;
  readonly listBlockedByDependents: (input: {
    readonly entityId: string;
    readonly limit: number;
  }) => Promise<CloseoutReverseDependentObservation<readonly WorkItem[]>>;
  readonly writeWorkItem: (input: GithubWriteWorkItemInput) => Promise<ProviderWriteResult>;
  readonly transitionWorkItem: (
    input: GithubTransitionWorkItemInput,
  ) => Promise<ProviderWriteResult>;
  /** One carrier-free human comment; returns the provider comment identity. */
  readonly writeComment: (
    input: GithubWriteCommentInput,
  ) => Promise<ProviderWriteResult<{ readonly commentId: string }>>;
  /** The delivery-request content write (DM-9): create or update, never a landing. */
  readonly writeDeliveryRequest: (
    input: GithubDeliveryRequestWriteInput,
  ) => Promise<ProviderReadResult<DeliveryRequest>>;
  /**
   * The provider-side squash landing (DM-1). One request, never retried, no
   * representable force/bypass/auto-merge/queue/rebase/merge-commit strategy.
   */
  readonly mergeDeliveryRequest: (
    input: MergeDeliveryRequestInput,
  ) => Promise<ProviderWriteResult<MergeDeliveryRequestOutcome>>;
  readonly resolveDeliveryThread: (input: {
    readonly deliveryRequest: { readonly systemName: string; readonly entityId: string };
    readonly threadId: string;
  }) => Promise<ProviderWriteResult>;
  /** Create and read back one annotated archive tag (GH-546 DEC-04). */
  readonly archiveTag: (input: ArchiveTagInput) => Promise<ProviderWriteResult<ArchiveTagResult>>;
  /** Bounded provider discovery of landed requests for archive backfill (GH-546). */
  readonly listLandedRequestsSince: (
    query: LandedRequestDiscoveryQuery,
  ) => Promise<ProviderReadResult<LandedRequestPage>>;
  /**
   * The ONE bounded adapter-local milestone read (GH-349 API-4, DM-9).
   *
   * The record is the change's own work item's provider-asserted milestone; the
   * attached set is ONE issues page at the declared page size (default
   * `CLOSEOUT_MILESTONE_PAGE_SIZE`) with no follow-up pagination, no poll, and
   * no retry. The truncation marker is derived from the provider's own attached
   * counts, so a short page never claims completeness.
   */
  readonly readMilestone: (input: {
    readonly entityId: string;
    readonly pageSize?: number;
  }) => Promise<ProviderReadResult<MilestoneRecord>>;
  /**
   * The single milestone close (GH-349 API-3): one write, read-back verified,
   * never retried, `alreadyApplied` when the record already reads closed.
   */
  readonly closeMilestone: (input: {
    readonly milestone: string;
  }) => Promise<ProviderWriteResult<{ readonly closed: true; readonly alreadyApplied?: boolean }>>;
};

const WORK_ITEM_REF_PATTERN = /^[A-Z][A-Z0-9]*-\d+$/;

const matchesWorkItemRef = (sourceRef: string, workItemRef: string): boolean =>
  new RegExp(`^[a-z][a-z0-9-]*/${workItemRef}/.+$`).test(sourceRef) &&
  WORK_ITEM_REF_PATTERN.test(workItemRef);

const numericEntity = (entityId: string): number | undefined => {
  if (!/^\d+$/.test(entityId)) return undefined;
  const value = Number(entityId);
  return Number.isSafeInteger(value) ? value : undefined;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * The identifier-only credential projection a resolution failure carries
 * (GH-410): source, reason and the fixed remedy, never the material. Absent for
 * every non-credential failure, so a payload or HTTP fault gains no projection.
 */
const credentialFailureProjection = (
  failure: ProviderReadResult<unknown>,
): CredentialFailureProjection | undefined => {
  if (failure.ok) return undefined;
  if (failure.code !== "config.credential.missing") return undefined;
  if (
    failure.source === undefined &&
    failure.reason === undefined &&
    failure.remedy === undefined
  ) {
    return undefined;
  }
  return {
    ...(failure.source === undefined ? {} : { source: failure.source }),
    ...(failure.reason === undefined ? {} : { reason: failure.reason }),
    ...(failure.remedy === undefined ? {} : { remedy: failure.remedy }),
  };
};

/** The documented "already merged" refusal prose; never a success signal itself. */
const ALREADY_MERGED = /already\s+merged/i;

const REVIEW_THREADS_QUERY =
  "query ReviewThreads($owner: String!, $name: String!, $number: Int!) { repository(owner: $owner, name: $name) { pullRequest(number: $number) { reviewThreads(first: 100) { nodes { id isResolved comments(first: 1) { totalCount nodes { author { login __typename } authorAssociation } } } } } } }";

const selectMerged = (requests: readonly DeliveryRequest[]): DeliveryRequest | undefined => {
  let selected: DeliveryRequest | undefined;
  for (const request of requests) {
    if (selected === undefined) {
      selected = request;
      continue;
    }
    const left = numericEntity(request.identity.entityId);
    const right = numericEntity(selected.identity.entityId);
    if (left !== undefined && right !== undefined) {
      if (left > right) selected = request;
      continue;
    }
    if (request.identity.entityId > selected.identity.entityId) selected = request;
  }
  return selected;
};

/**
 * The delivered native-`fetch` transport, exported additively (TDR-0032 item 2)
 * so composition can choose it explicitly when the CLI transport is not
 * selected, and so an embedder can construct it without ambient state.
 */
export const createGithubNativeTransport = (): ProviderTransport => ({
  send: async (request) => {
    const response = await fetch(request.url, {
      method: request.method,
      headers: request.headers,
      ...(request.body === undefined ? {} : { body: request.body }),
      signal: AbortSignal.timeout(request.timeoutMs ?? CLOSEOUT_OPERATION_TIMEOUT_MS),
    });
    const body: unknown = await response.json();
    return { status: response.status, body };
  },
});

const trimBaseUrl = (baseUrl: string): string => baseUrl.replace(/\/+$/, "");

/** Build the GitHub read-slice client. */
export const createGitHubClient = (options: GithubClientOptions): GithubClient => {
  const baseUrl = trimBaseUrl(options.instance.baseUrl);
  const repositoryPath = `/repos/${encodeURIComponent(options.repository.owner)}/${encodeURIComponent(options.repository.name)}`;
  const transport = options.transport ?? createGithubNativeTransport();
  const timeoutMs = options.timeoutMs ?? CLOSEOUT_OPERATION_TIMEOUT_MS;
  // The map is validated exactly once, here, on the RESOLVED map (injected or
  // seed) before the first operation. The factory has no failure channel, so a
  // failure is captured: every operation refuses with zero provider requests.
  const workflowMap = options.workflowMap ?? GITHUB_WORKFLOW_MAP_SEED;
  const validation = validateGithubWorkflowMap(workflowMap);
  const mapFailure =
    validation.ok === true
      ? undefined
      : providerPayloadFailure(`GitHub workflow map is invalid: ${validation.detail}`);
  const context = { systemName: options.instance.instanceName, workflowMap };
  const invalidObservation = (): { readonly observation: "invalid"; readonly detail: string } => ({
    observation: "invalid",
    detail: mapFailure?.detail ?? "GitHub workflow map is invalid",
  });

  const authorizedHeaders = (): ProviderReadResult<Readonly<Record<string, string>>> => {
    const auth = options.instance.authMethod;
    if (auth.mechanism === "anonymous") {
      return { ok: true, value: { Accept: "application/vnd.github+json" } };
    }
    const resolution = options.credentials.resolve(auth.reference);
    if (!resolution.ok) return resolution;
    return {
      ok: true,
      value: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${resolution.material.value}`,
      },
    };
  };

  const get = async (
    path: string,
  ): Promise<ProviderReadResult<{ readonly status: number; readonly body: unknown }>> => {
    const headers = authorizedHeaders();
    if (!headers.ok) return headers;
    const request: ProviderRequest = {
      url: `${baseUrl}${path}`,
      method: "GET",
      headers: headers.value,
      timeoutMs,
    };
    try {
      const response = await transport.send(request);
      if (response.status === 404) {
        return providerNotFoundFailure("GitHub returned HTTP 404", response.status);
      }
      if (response.status < 200 || response.status >= 300) {
        return providerPayloadFailure(`GitHub returned HTTP ${response.status}`, response.status);
      }
      return { ok: true, value: { status: response.status, body: response.body } };
    } catch (error: unknown) {
      const name = error instanceof Error ? error.name : "unknown error";
      return providerPayloadFailure(`GitHub request failed (${name})`);
    }
  };

  const send = async (
    method: ProviderRequest["method"],
    path: string,
    body?: unknown,
  ): Promise<ProviderReadResult<unknown>> => {
    const headers = authorizedHeaders();
    if (!headers.ok) return headers;
    const serialized = body === undefined ? undefined : JSON.stringify(body);
    const request: ProviderRequest = {
      url: `${baseUrl}${path}`,
      method,
      headers:
        serialized === undefined
          ? headers.value
          : { ...headers.value, "Content-Type": "application/json" },
      ...(serialized === undefined ? {} : { body: serialized }),
      timeoutMs,
    };
    try {
      const response = await transport.send(request);
      if (response.status < 200 || response.status >= 300) {
        return providerPayloadFailure(`GitHub returned HTTP ${response.status}`, response.status);
      }
      return { ok: true, value: response.body };
    } catch (error: unknown) {
      const name = error instanceof Error ? error.name : "unknown error";
      return providerPayloadFailure(`GitHub request failed (${name})`);
    }
  };

  const withDependencyRelations = async (
    entityId: string,
    normalized: CloseoutReadObservation<WorkItem>,
    headers: Readonly<Record<string, string>>,
  ): Promise<CloseoutReadObservation<WorkItem>> => {
    if (normalized.observation !== "observed") return normalized;
    try {
      const response = await transport.send({
        url: `${baseUrl}${repositoryPath}/issues/${encodeURIComponent(entityId)}/dependencies/blocked_by?per_page=${encodeURIComponent(String(CLOSEOUT_MAX_DEPENDENTS))}`,
        method: "GET",
        headers,
        timeoutMs,
      });
      if (response.status < 200 || response.status >= 300) {
        return {
          ...normalized,
          signals: { ...(normalized.signals ?? {}), relations: "unavailable" },
        };
      }
      const dependencies = normalizeIssueDependencies(response.body, context);
      if (dependencies.observation !== "observed") {
        return {
          ...normalized,
          signals: { ...(normalized.signals ?? {}), relations: "unavailable" },
        };
      }
      // The dependency read is authoritative: each returned issue is a blocker
      // of this issue. The REST issue payload itself never carries links.
      const relations = dependencies.value.map((blocker) => ({
        relationKind: "blocked-by" as const,
        target: blocker.identity,
      }));
      return {
        ...normalized,
        value: { ...normalized.value, relations },
        signals: { ...(normalized.signals ?? {}), relations: "observed" },
      };
    } catch {
      return {
        ...normalized,
        signals: { ...(normalized.signals ?? {}), relations: "unavailable" },
      };
    }
  };

  /**
   * Read one issue's comment bodies (F-22, R-4): every page up to a declared
   * bound, so a block past the first hundred comments is read rather than
   * reported absent. A refusal or a bound reached with a full page leaves the set
   * absent, so a truncated read is never reported as a known-empty one.
   */
  const COMMENT_PAGE_SIZE = 100;
  const COMMENT_MAX_PAGES = 10;
  const readCommentBodies = async (
    entityId: string,
    headers: Readonly<Record<string, string>>,
  ): Promise<readonly WorkItemComment[] | undefined> => {
    const readPage = async (
      page: number,
    ): Promise<{ readonly status: number; readonly body: unknown } | undefined> => {
      try {
        return await transport.send({
          url: `${baseUrl}${repositoryPath}/issues/${encodeURIComponent(entityId)}/comments?per_page=${String(COMMENT_PAGE_SIZE)}&page=${String(page)}`,
          method: "GET",
          headers,
          timeoutMs,
        });
      } catch {
        return undefined;
      }
    };
    const comments: WorkItemComment[] = [];
    for (let page = 1; page <= COMMENT_MAX_PAGES; page += 1) {
      const response = await readPage(page);
      if (response === undefined) return undefined;
      if (response.status < 200 || response.status >= 300) return undefined;
      if (!Array.isArray(response.body)) return undefined;
      for (const entry of response.body) {
        if (typeof entry !== "object" || entry === null || Array.isArray(entry)) continue;
        const record = entry as Record<string, unknown>;
        const id = record.id;
        const body = record.body;
        if ((typeof id !== "string" && typeof id !== "number") || typeof body !== "string") {
          continue;
        }
        const user =
          typeof record.user === "object" && record.user !== null
            ? (record.user as Record<string, unknown>)
            : undefined;
        const login = typeof user?.login === "string" ? user.login : "";
        comments.push({ commentId: String(id), authorAccount: login, body });
      }
      if (response.body.length < COMMENT_PAGE_SIZE) return comments;
    }
    // The declared bound was reached with a full page: there may be more, so the
    // set is unknown, never a known-complete one.
    return undefined;
  };

  const withCommentBodies = async (
    entityId: string,
    observation: CloseoutReadObservation<WorkItem>,
    headers: Readonly<Record<string, string>>,
  ): Promise<CloseoutReadObservation<WorkItem>> => {
    if (observation.observation !== "observed") return observation;
    const comments = await readCommentBodies(entityId, headers);
    return comments === undefined
      ? observation
      : { ...observation, value: { ...observation.value, comments } };
  };

  const readObservation = async (
    entityId: string,
    options?: { readonly includeComments?: boolean },
  ): Promise<CloseoutReadObservation<WorkItem>> => {
    const headers = authorizedHeaders();
    if (!headers.ok) {
      const projection = credentialFailureProjection(headers);
      return {
        observation: "invalid",
        detail: headers.code,
        code: headers.code,
        ...(projection === undefined ? {} : { credential: projection }),
      };
    }
    try {
      const response = await transport.send({
        url: `${baseUrl}${repositoryPath}/issues/${encodeURIComponent(entityId)}`,
        method: "GET",
        headers: headers.value,
        timeoutMs,
      });
      const normalized = normalizeWorkItemObservation(response.body, context, response.status);
      // F-22: comment bodies are fetched only when the caller asks for them, so
      // a milestone or status read keeps its one request.
      const observed =
        options?.includeComments === true
          ? await withCommentBodies(entityId, normalized, headers.value)
          : normalized;
      return observed.observation === "observed"
        ? withDependencyRelations(entityId, observed, headers.value)
        : observed;
    } catch (error: unknown) {
      const name = error instanceof Error ? error.name : "unknown error";
      return { observation: "invalid", detail: `GitHub request failed (${name})` };
    }
  };

  const readWorkflowRunEvidence = async (
    commitSha: string,
    limit: number = MERGE_EVIDENCE_WORKFLOW_RUN_LIMIT,
    options?: { readonly failingChecks?: readonly string[] },
  ): Promise<ProviderReadResult<MergeWorkflowRunEvidence>> => {
    if (mapFailure !== undefined) return mapFailure;
    const runLimit = Math.max(
      1,
      Math.min(
        Number.isFinite(limit) ? Math.trunc(limit) : MERGE_EVIDENCE_WORKFLOW_RUN_LIMIT,
        MERGE_EVIDENCE_WORKFLOW_RUN_LIMIT,
      ),
    );
    let requestsUsed = 0;
    const runsResponse = await get(
      `${repositoryPath}/actions/runs?head_sha=${encodeURIComponent(commitSha)}&per_page=${encodeURIComponent(String(runLimit))}`,
    );
    requestsUsed += 1;
    if (!runsResponse.ok) return runsResponse;
    const runsPage = normalizeWorkflowRunPage(runsResponse.value.body);
    if (!runsPage.ok) return runsPage;
    const evaluatedRuns = runsPage.value.items.filter(
      (run) => run.headSha === undefined || run.headSha === commitSha,
    );
    let truncated =
      runsPage.value.totalCount > evaluatedRuns.length || evaluatedRuns.length > runLimit;
    const boundedRuns = evaluatedRuns.slice(0, runLimit);
    const failingNames = (options?.failingChecks ?? [])
      .map((name) => name.trim())
      .filter((name) => name.length > 0);
    const priorityOf = (run: (typeof boundedRuns)[number]): number =>
      failingNames.some(
        (name) =>
          name === run.name ||
          name.startsWith(`${run.name} /`) ||
          name.startsWith(`${run.name}/`) ||
          name.startsWith(`${run.name} `),
      )
        ? 0
        : 1;
    const prioritized = boundedRuns
      .map((run, index) => ({ run, index }))
      .sort((left, right) => {
        const priority = priorityOf(left.run) - priorityOf(right.run);
        if (priority !== 0) return priority;
        const leftAt = left.run.updatedAt ?? left.run.createdAt ?? "";
        const rightAt = right.run.updatedAt ?? right.run.createdAt ?? "";
        if (leftAt !== rightAt) return leftAt < rightAt ? 1 : -1;
        return left.index - right.index;
      })
      .map((entry) => entry.run);
    const startupNames = new Set<string>();
    for (const run of boundedRuns) {
      if (run.conclusion === "startup_failure") startupNames.add(run.name);
    }
    type AttemptFetch = {
      readonly attempt: number;
      readonly status: string;
      readonly conclusion?: string;
      readonly jobs: readonly {
        readonly name: string;
        readonly status: string;
        readonly conclusion?: string;
      }[];
    };
    const attemptsByRunId = new Map<string, AttemptFetch[]>();
    let attemptsReads = 0;
    let jobsReads = 0;
    let stoppedOnBudget = false;
    for (const run of prioritized) {
      if (
        attemptsReads >= MERGE_EVIDENCE_ATTEMPTS_LIST_READS ||
        requestsUsed >= MERGE_EVIDENCE_WORKFLOW_REQUEST_BUDGET
      ) {
        truncated = true;
        break;
      }
      const attemptsResponse = await get(
        `${repositoryPath}/actions/runs/${encodeURIComponent(run.id)}/attempts?per_page=${encodeURIComponent(String(MERGE_EVIDENCE_ATTEMPT_LIMIT))}`,
      );
      requestsUsed += 1;
      attemptsReads += 1;
      if (!attemptsResponse.ok) return attemptsResponse;
      const attemptsPage = normalizeWorkflowRunPage(attemptsResponse.value.body);
      if (!attemptsPage.ok) return attemptsPage;
      if (attemptsPage.value.totalCount > MERGE_EVIDENCE_ATTEMPT_LIMIT) truncated = true;
      const listedAttempts = attemptsPage.value.items.length > 0 ? attemptsPage.value.items : [run];
      for (const attempt of listedAttempts) {
        if (attempt.conclusion === "startup_failure") startupNames.add(attempt.name);
      }
      const selectedAttempts = [...listedAttempts]
        .sort((left, right) => right.runAttempt - left.runAttempt)
        .slice(0, MERGE_EVIDENCE_ATTEMPT_LIMIT);
      const fetched: AttemptFetch[] = [];
      for (const attempt of selectedAttempts) {
        if (
          jobsReads >= MERGE_EVIDENCE_JOBS_READS ||
          requestsUsed >= MERGE_EVIDENCE_WORKFLOW_REQUEST_BUDGET
        ) {
          truncated = true;
          stoppedOnBudget = true;
          break;
        }
        const jobsResponse = await get(
          `${repositoryPath}/actions/runs/${encodeURIComponent(run.id)}/attempts/${encodeURIComponent(String(attempt.runAttempt))}/jobs?per_page=100`,
        );
        requestsUsed += 1;
        jobsReads += 1;
        if (!jobsResponse.ok) return jobsResponse;
        const jobsPage = normalizeWorkflowJobPage(jobsResponse.value.body);
        if (!jobsPage.ok) return jobsPage;
        if (jobsPage.value.totalCount > jobsPage.value.items.length) truncated = true;
        fetched.push({
          attempt: attempt.runAttempt,
          status: attempt.status,
          ...(attempt.conclusion === undefined ? {} : { conclusion: attempt.conclusion }),
          jobs: jobsPage.value.items,
        });
      }
      attemptsByRunId.set(run.id, fetched);
      if (stoppedOnBudget) break;
    }
    if (prioritized.length > attemptsReads) truncated = true;
    const rerunPassedChecks = new Set<string>();
    for (const fetched of attemptsByRunId.values()) {
      const ordered = [...fetched].sort((left, right) => left.attempt - right.attempt);
      const firstFailure = new Map<string, number>();
      for (const attempt of ordered) {
        for (const job of attempt.jobs) {
          if (
            job.conclusion === "failure" ||
            job.conclusion === "timed_out" ||
            job.conclusion === "action_required"
          ) {
            if (!firstFailure.has(job.name)) firstFailure.set(job.name, attempt.attempt);
          } else if (job.conclusion === "success") {
            const failedAt = firstFailure.get(job.name);
            if (failedAt !== undefined && attempt.attempt > failedAt) {
              rerunPassedChecks.add(job.name);
            }
          }
        }
      }
    }
    const runs: MergeWorkflowRunAttempt[] = prioritized.flatMap((run) => {
      const fetched = attemptsByRunId.get(run.id);
      if (fetched === undefined || fetched.length === 0) {
        return [
          {
            workflowName: run.name,
            runId: run.id,
            runAttempt: run.runAttempt,
            status: run.status,
            ...(run.conclusion === undefined ? {} : { conclusion: run.conclusion }),
            jobs: [],
          },
        ];
      }
      return [...fetched]
        .sort((left, right) => right.attempt - left.attempt)
        .map((attempt) => ({
          workflowName: run.name,
          runId: run.id,
          runAttempt: attempt.attempt,
          status: attempt.status,
          ...(attempt.conclusion === undefined ? {} : { conclusion: attempt.conclusion }),
          jobs: attempt.jobs,
        }));
    });
    return {
      ok: true,
      value: {
        runs,
        workflowStartFailed: startupNames.size > 0,
        startupFailureWorkflows: [...startupNames],
        rerunPassedChecks: [...rerunPassedChecks],
        pageItemCount: runsPage.value.items.length,
        truncated,
        requestsUsed,
      },
    };
  };

  const writer = (result: ProviderReadResult<unknown>): ProviderWriteResult =>
    result.ok ? { ok: true, value: undefined } : result;

  const verifyExistingArchiveTag = async (
    input: ArchiveTagInput,
    refBody: unknown,
  ): Promise<ProviderWriteResult<ArchiveTagResult>> => {
    if (!isRecord(refBody)) {
      return providerPayloadFailure("GitHub tag ref payload is not an object");
    }
    const refObject = refBody.object;
    const tagObjectSha =
      isRecord(refObject) && typeof refObject.sha === "string" ? refObject.sha : undefined;
    if (tagObjectSha === undefined) {
      return providerPayloadFailure("GitHub tag ref carries no tag object sha");
    }
    const tagObject = await get(`${repositoryPath}/git/tags/${encodeURIComponent(tagObjectSha)}`);
    if (!tagObject.ok) return tagObject;
    if (!isRecord(tagObject.value.body)) {
      return providerPayloadFailure("GitHub tag object payload is not an object");
    }
    const targetObject = tagObject.value.body.object;
    const targetSha =
      isRecord(targetObject) && typeof targetObject.sha === "string" ? targetObject.sha : undefined;
    if (targetSha === undefined) {
      return providerPayloadFailure("GitHub tag object carries no target sha");
    }
    const message =
      typeof tagObject.value.body.message === "string" ? tagObject.value.body.message : undefined;
    if (targetSha !== input.targetSha) {
      return {
        ok: true,
        value: {
          outcome: "conflict",
          tagName: input.tagName,
          targetSha,
          tagObjectSha,
          ...(message === undefined ? {} : { message }),
        },
      };
    }
    return {
      ok: true,
      value: {
        outcome: "already-present",
        tagName: input.tagName,
        targetSha,
        tagObjectSha,
        ...(message === undefined ? {} : { message }),
      },
    };
  };

  const archiveTag = async (
    input: ArchiveTagInput,
  ): Promise<ProviderWriteResult<ArchiveTagResult>> => {
    const refPath = `${repositoryPath}/git/ref/tags/${input.tagName}`;
    const existingRef = await get(refPath);
    if (existingRef.ok) return verifyExistingArchiveTag(input, existingRef.value.body);
    if (existingRef.code !== "provider.not-found") return existingRef;
    const createdTag = await send("POST", `${repositoryPath}/git/tags`, {
      tag: input.tagName,
      message: input.message,
      object: input.targetSha,
      type: "commit",
      tagger: {
        name: input.tagger.name,
        email: input.tagger.email,
        ...(input.tagger.date === undefined ? {} : { date: input.tagger.date }),
      },
    });
    if (!createdTag.ok) return createdTag;
    if (!isRecord(createdTag.value) || typeof createdTag.value.sha !== "string") {
      return providerPayloadFailure("GitHub tag object creation returned no sha");
    }
    const tagObjectSha = createdTag.value.sha;
    const createdRef = await send("POST", `${repositoryPath}/git/refs`, {
      ref: `refs/tags/${input.tagName}`,
      sha: tagObjectSha,
    });
    if (!createdRef.ok) {
      const raced = await get(refPath);
      if (raced.ok) return verifyExistingArchiveTag(input, raced.value.body);
      return createdRef;
    }
    const readBack = await get(refPath);
    if (!readBack.ok) return readBack;
    const verified = await verifyExistingArchiveTag(input, readBack.value.body);
    if (!verified.ok) return verified;
    if (verified.value.outcome !== "already-present") return verified;
    if (verified.value.message !== input.message) {
      return providerPayloadFailure("GitHub tag object create read-back message did not match");
    }
    return {
      ok: true,
      value: {
        ...verified.value,
        outcome: "created",
        tagObjectSha,
        message: verified.value.message,
      },
    };
  };

  const listLandedRequestsSince = async (
    query: LandedRequestDiscoveryQuery,
  ): Promise<ProviderReadResult<LandedRequestPage>> => {
    if (mapFailure !== undefined) return mapFailure;
    const sinceMs = Date.parse(query.since);
    if (Number.isNaN(sinceMs)) {
      return providerPayloadFailure(
        `GitHub discovery since is not a valid timestamp: ${query.since}`,
      );
    }
    // Clamp to the bounded discovery page size (25) so each closed-pull page
    // stays below the GitHub CLI transport's 1 MiB response cap (GH-672).
    const perPage = Math.min(Math.max(1, Math.trunc(query.perPage)), ARCHIVE_BACKFILL_PAGE_SIZE);
    const page = Math.max(1, Math.trunc(query.page));
    const response = await get(
      `${repositoryPath}/pulls?state=closed&sort=updated&direction=desc&per_page=${encodeURIComponent(String(perPage))}&page=${encodeURIComponent(String(page))}`,
    );
    if (!response.ok) return response;
    const normalized = normalizeGithubLandedRequests(response.value.body, context);
    if (!normalized.ok) return normalized;
    const items = normalized.value.filter((item) => {
      const mergedMs = Date.parse(item.mergedAt);
      return !Number.isNaN(mergedMs) && mergedMs >= sinceMs;
    });
    const rawLength = Array.isArray(response.value.body) ? response.value.body.length : 0;
    const full = rawLength >= perPage;
    const nextPage = full && page < ARCHIVE_BACKFILL_MAX_PAGES ? page + 1 : undefined;
    const truncated = full && page >= ARCHIVE_BACKFILL_MAX_PAGES;
    return {
      ok: true,
      value: {
        items,
        page,
        ...(nextPage === undefined ? {} : { nextPage }),
        truncated,
      },
    };
  };

  return {
    readWorkItem: async (issueNumber) => {
      if (mapFailure !== undefined) return mapFailure;
      const response = await get(
        `${repositoryPath}/issues/${encodeURIComponent(String(issueNumber))}`,
      );
      if (!response.ok) return response;
      return normalizeGithubIssue(response.value.body, context, response.value.status);
    },
    readDeliveryRequest: async (pullNumber) => {
      if (mapFailure !== undefined) return mapFailure;
      const response = await get(
        `${repositoryPath}/pulls/${encodeURIComponent(String(pullNumber))}`,
      );
      if (!response.ok) return response;
      return normalizePullRequest(response.value.body, context, { includeTitle: true });
    },
    readPipelineRun: async (commitSha, limit = STATUS_SOURCE_PIPELINE_LIMIT) => {
      if (mapFailure !== undefined) return mapFailure;
      const response = await get(
        `${repositoryPath}/commits/${encodeURIComponent(commitSha)}/check-runs?per_page=${encodeURIComponent(String(limit))}`,
      );
      if (!response.ok) return response;
      return normalizeCheckRuns(response.value.body, context, commitSha);
    },
    readWorkflowRunEvidence: (commitSha, limit, options) =>
      readWorkflowRunEvidence(commitSha, limit, options),
    listWorkItems: async (limit) => {
      if (mapFailure !== undefined) return mapFailure;
      const response = await get(
        `${repositoryPath}/issues?state=open&per_page=${encodeURIComponent(String(limit))}&sort=updated&direction=desc`,
      );
      if (!response.ok) return response;
      return normalizeGithubIssueList(response.value.body, context);
    },
    listDeliveryRequests: async (limit, options) => {
      if (mapFailure !== undefined) return mapFailure;
      const response = await get(
        `${repositoryPath}/pulls?state=open&per_page=${encodeURIComponent(String(limit))}&sort=updated&direction=desc`,
      );
      if (!response.ok) return response;
      // The default list read keeps its delivered shape (refs, head, draft,
      // state, and the provider-asserted title); a caller that needs the
      // per-request gate facts opts in, because the merge taxonomy classifies
      // the mergeability state the list read deliberately omits (GH-349 DM-1).
      return normalizeGithubPullList(response.value.body, context, {
        includeGateFacts: options?.includeGateFacts ?? false,
      });
    },
    readWorkItemObservation: (entityId, options) =>
      mapFailure === undefined
        ? readObservation(entityId, options)
        : Promise.resolve(invalidObservation()),
    findMergedDeliveryRequest: async (input) => {
      if (mapFailure !== undefined) return invalidObservation();
      const response = await get(
        `${repositoryPath}/pulls?state=closed&per_page=${encodeURIComponent(String(input.limit))}&sort=updated&direction=desc`,
      );
      if (!response.ok) {
        if (response.code === "config.credential.missing") {
          const projection = credentialFailureProjection(response);
          return {
            observation: "invalid",
            detail: response.code,
            code: response.code,
            ...(projection === undefined ? {} : { credential: projection }),
          };
        }
        if (response.code === "provider.payload.invalid") {
          return {
            observation: "invalid",
            detail: response.detail,
            ...(response.httpStatus === 401 || response.httpStatus === 403
              ? { code: "provider.auth.rejected" }
              : {}),
          };
        }
        return { observation: "unavailable" };
      }
      const normalized = normalizeMergedDeliveryRequestList(response.value.body, context);
      if (!normalized.ok) {
        return {
          observation: "invalid",
          detail: "detail" in normalized ? normalized.detail : normalized.code,
        };
      }
      const matching = normalized.value.filter((request) =>
        matchesWorkItemRef(request.sourceRef, input.workItemRef),
      );
      // GH-366: the ONE additive member — the matched request identities —
      // computed BEFORE the delivered deterministic selection and carried on
      // every match outcome: beside the delivered signals on a match, and on
      // the shared unavailable outcome EMPTY when the closed page was read and
      // matched nothing (ABSENT when the page could not be read). Any count is
      // derived from the identities; no second, competing count field exists,
      // and closeout consumes neither the member nor any count derived from it.
      const matchedIdentities = matching.map((request) => request.identity.entityId);
      const selected = selectMerged(matching);
      if (selected === undefined) return { observation: "unavailable", matchedIdentities };
      // The REST pull-request list has no review threads, so the selected PR is
      // re-read through GraphQL. A failed thread read keeps the request observed
      // but marks the thread signal unavailable, never an observed empty set.
      const pullNumber = numericEntity(selected.identity.entityId);
      if (pullNumber === undefined) {
        return {
          observation: "observed",
          value: { ...selected, threads: [] },
          signals: { threads: "unavailable" },
          matchedIdentities,
        };
      }
      const threadsResponse = await send("POST", "/graphql", {
        query: REVIEW_THREADS_QUERY,
        variables: {
          owner: options.repository.owner,
          name: options.repository.name,
          number: pullNumber,
        },
      });
      if (!threadsResponse.ok) {
        return {
          observation: "observed",
          value: { ...selected, threads: [] },
          signals: { threads: "unavailable" },
          matchedIdentities,
        };
      }
      const threads = normalizeReviewThreads(threadsResponse.value);
      return threads.ok
        ? {
            observation: "observed",
            value: { ...selected, threads: threads.value },
            signals: { threads: "observed" },
            matchedIdentities,
          }
        : {
            observation: "observed",
            value: { ...selected, threads: [] },
            signals: { threads: "unavailable" },
            matchedIdentities,
          };
    },
    listBlockedByDependents: async (input) => {
      if (mapFailure !== undefined) return invalidObservation();
      const headers = authorizedHeaders();
      if (!headers.ok) {
        const projection = credentialFailureProjection(headers);
        return {
          observation: "invalid",
          detail: headers.code,
          code: headers.code,
          ...(projection === undefined ? {} : { credential: projection }),
        };
      }
      try {
        const response = await transport.send({
          url: `${baseUrl}${repositoryPath}/issues/${encodeURIComponent(input.entityId)}/dependencies/blocking?per_page=${encodeURIComponent(String(input.limit ?? CLOSEOUT_MAX_DEPENDENTS))}`,
          method: "GET",
          headers: headers.value,
          timeoutMs,
        });
        // A missing endpoint means the provider has no bounded reverse-read
        // surface: that is a provider-level gap, never an empty observed set.
        if (response.status === 404 || response.status === 410) {
          return { observation: "no-surface" };
        }
        // GH-410: a rejected credential is its own classified identity at the
        // read edge, carried so the caller never folds it into a payload fault.
        if (response.status === 401 || response.status === 403) {
          return {
            observation: "invalid",
            detail: `GitHub returned HTTP ${response.status}`,
            code: "provider.auth.rejected",
          };
        }
        // An existing surface whose current read is unavailable (auth outage,
        // server failure, transport error) is a signal-level skip.
        if (response.status < 200 || response.status >= 300) {
          return { observation: "unavailable" };
        }
        return normalizeIssueDependencies(response.body, context);
      } catch {
        return { observation: "unavailable" };
      }
    },
    readMilestone: async (input) => {
      if (mapFailure !== undefined) return mapFailure;
      const headers = authorizedHeaders();
      if (!headers.ok) return headers;
      // Request 1 of 2: the change's own work item carries the
      // provider-asserted milestone (identity, title, state, attached counts).
      let issuePayload: unknown;
      try {
        const response = await transport.send({
          url: `${baseUrl}${repositoryPath}/issues/${encodeURIComponent(input.entityId)}`,
          method: "GET",
          headers: headers.value,
          timeoutMs,
        });
        if (response.status === 404) {
          return providerNotFoundFailure("GitHub returned HTTP 404", response.status);
        }
        if (response.status < 200 || response.status >= 300) {
          return providerPayloadFailure(`GitHub returned HTTP ${response.status}`, response.status);
        }
        issuePayload = response.body;
      } catch (error: unknown) {
        const name = error instanceof Error ? error.name : "unknown error";
        return providerPayloadFailure(`GitHub milestone read failed (${name})`);
      }
      if (!isRecord(issuePayload)) {
        return providerPayloadFailure("GitHub issue payload is not an object");
      }
      const container = issuePayload.milestone;
      if (!isRecord(container)) {
        return providerPayloadFailure("the work item carries no provider-asserted milestone");
      }
      const number = container.number;
      if (typeof number !== "number" || !Number.isSafeInteger(number) || number < 1) {
        return providerPayloadFailure("GitHub milestone has no numeric identity");
      }
      const rawState = container.state;
      const state: MilestoneState =
        rawState === "open" ? "open" : rawState === "closed" ? "closed" : "unknown";
      const title = typeof container.title === "string" ? container.title : undefined;
      const openCount = container.open_issues;
      const closedCount = container.closed_issues;
      const attachedTotal =
        typeof openCount === "number" &&
        Number.isSafeInteger(openCount) &&
        openCount >= 0 &&
        typeof closedCount === "number" &&
        Number.isSafeInteger(closedCount) &&
        closedCount >= 0
          ? openCount + closedCount
          : undefined;
      const pageSize = input.pageSize ?? CLOSEOUT_MILESTONE_PAGE_SIZE;
      // Request 2 of 2: ONE issues page at the declared page size. No cursor, no
      // second page, no retry.
      const response = await get(
        `${repositoryPath}/issues?milestone=${encodeURIComponent(String(number))}&state=all&per_page=${encodeURIComponent(String(pageSize))}`,
      );
      if (!response.ok) return response;
      const normalized = normalizeGithubIssueList(response.value.body, context);
      if (!normalized.ok) return normalized;
      const attachedItems: MilestoneAttachedItem[] = normalized.value.items.map((item) => ({
        identity: item.identity,
        deliveryState: item.status.deliveryState,
      }));
      const truncated =
        attachedTotal === undefined
          ? attachedItems.length >= pageSize
          : attachedTotal > attachedItems.length;
      const omitted =
        attachedTotal === undefined ? 0 : Math.max(0, attachedTotal - attachedItems.length);
      return {
        ok: true,
        value: {
          identity: { systemName: context.systemName, entityId: String(number) },
          ...(title === undefined ? {} : { title }),
          state,
          attachedItems,
          ...(truncated ? { truncation: { truncated: true, omitted, cap: pageSize } } : {}),
        },
      };
    },
    closeMilestone: async (input) => {
      if (mapFailure !== undefined) return mapFailure;
      if (!/^\d+$/.test(input.milestone)) {
        return providerPayloadFailure("GitHub milestone identity is not numeric");
      }
      const path = `${repositoryPath}/milestones/${encodeURIComponent(input.milestone)}`;
      const written = await send("PATCH", path, { state: "closed" });
      if (!written.ok) return written;
      // Read-back verified: the provider must assert the closed state.
      const readBack = await get(path);
      if (!readBack.ok) {
        return providerPayloadFailure("GitHub milestone close read-back did not answer");
      }
      const readState = isRecord(readBack.value.body) ? readBack.value.body.state : undefined;
      if (readState !== "closed") {
        return providerPayloadFailure("GitHub milestone close read-back did not observe closed");
      }
      return { ok: true, value: { closed: true } };
    },
    writeWorkItem: async (input) => {
      if (mapFailure !== undefined) return mapFailure;
      let labels: readonly string[] | undefined;
      if (input.add !== undefined || input.remove !== undefined) {
        const current = await readObservation(input.entityId);
        if (current.observation !== "observed") {
          return providerPayloadFailure("GitHub work-item labels are unavailable");
        }
        if (current.signals?.labels === "unavailable") {
          // Never synthesize a replacement from a collapsed empty set.
          return providerPayloadFailure("GitHub label signal is unavailable");
        }
        const remove = new Set(input.remove ?? []);
        const add = input.add ?? [];
        labels = [
          ...current.value.labels.filter((label) => !remove.has(label)),
          ...add.filter((label) => !current.value.labels.includes(label)),
        ];
      }
      const body: Record<string, unknown> = {};
      if (labels !== undefined) body.labels = labels;
      if (input.assignee === "none") body.assignee = null;
      return writer(
        await send("PATCH", `${repositoryPath}/issues/${encodeURIComponent(input.entityId)}`, body),
      );
    },
    transitionWorkItem: async (input) => {
      if (mapFailure !== undefined) return mapFailure;
      // The plan performs no I/O: every refusal costs zero provider requests,
      // and a `field-update` `done` write stays one state-only PATCH.
      const plan = planGithubTransition({
        map: workflowMap,
        deliveryState: input.deliveryState,
        ...(input.current === undefined ? {} : { current: input.current }),
      });
      if (!plan.ok) return providerPayloadFailure(plan.detail);
      const path = `${repositoryPath}/issues/${encodeURIComponent(input.entityId)}`;
      return writer(
        plan.write.kind === "field-update"
          ? await send("PATCH", path, { state: plan.write.nativeStatus })
          : await send("PATCH", path, { labels: plan.write.labels }),
      );
    },
    writeComment: async (input) => {
      if (mapFailure !== undefined) return mapFailure;
      const response = await send(
        "POST",
        `${repositoryPath}/issues/${encodeURIComponent(input.entityId)}/comments`,
        { body: input.body },
      );
      if (!response.ok) return response;
      const raw = isRecord(response.value) ? response.value.id : undefined;
      const commentId =
        typeof raw === "string" && raw.length > 0
          ? raw
          : typeof raw === "number" && Number.isFinite(raw)
            ? String(raw)
            : undefined;
      if (commentId === undefined) {
        return providerPayloadFailure("GitHub comment response has no identity");
      }
      return { ok: true, value: { commentId } };
    },
    writeDeliveryRequest: async (input) => {
      if (mapFailure !== undefined) return mapFailure;
      if (input.kind === "create") {
        if (input.sourceRef.length === 0) {
          return providerPayloadFailure(
            "GitHub delivery-request create is missing the required sourceRef",
          );
        }
        if (input.targetRef.length === 0) {
          return providerPayloadFailure(
            "GitHub delivery-request create is missing the required targetRef",
          );
        }
        if (input.title.trim().length === 0) {
          return providerPayloadFailure(
            "GitHub delivery-request create is missing a non-empty title",
          );
        }
        const created = await send("POST", `${repositoryPath}/pulls`, {
          head: input.sourceRef,
          base: input.targetRef,
          title: input.title,
          body: input.body,
          ...(input.draft === undefined ? {} : { draft: input.draft }),
        });
        if (!created.ok) return created;
        return normalizePullRequest(created.value, context);
      }
      if (!/^\d+$/.test(input.deliveryRequest.entityId)) {
        return providerPayloadFailure("GitHub delivery-request update identity is not numeric");
      }
      if (input.title === undefined && input.body === undefined) {
        return providerPayloadFailure("GitHub delivery-request update is missing title or body");
      }
      const updated = await send(
        "PATCH",
        `${repositoryPath}/pulls/${encodeURIComponent(input.deliveryRequest.entityId)}`,
        {
          ...(input.title === undefined ? {} : { title: input.title }),
          ...(input.body === undefined ? {} : { body: input.body }),
        },
      );
      if (!updated.ok) return updated;
      return normalizePullRequest(updated.value, context);
    },
    mergeDeliveryRequest: async (input) => {
      if (mapFailure !== undefined) return mapFailure;
      const headers = authorizedHeaders();
      if (!headers.ok) return headers;
      const pullPath = `${repositoryPath}/pulls/${encodeURIComponent(input.deliveryRequest.entityId)}`;
      const landingBody: Record<string, unknown> = { merge_method: input.strategy };
      if (input.commitTitle !== undefined) landingBody.commit_title = input.commitTitle;
      if (input.commitMessage !== undefined) landingBody.commit_message = input.commitMessage;
      if (input.expectedHeadSha !== undefined) landingBody.sha = input.expectedHeadSha;
      const serialized = JSON.stringify(landingBody);
      const landed = async (): Promise<ProviderWriteResult<MergeDeliveryRequestOutcome>> => {
        // A read-back is the only way an "already merged" refusal becomes
        // success: the provider must assert merged truth (NFR-5).
        const readBack = await get(pullPath);
        if (!readBack.ok || !isRecord(readBack.value.body)) {
          return providerPayloadFailure("GitHub landing read-back did not observe merged truth");
        }
        const body = readBack.value.body;
        if (body.merged !== true) {
          return providerPayloadFailure("GitHub landing read-back did not observe merged truth");
        }
        const sha = body.merge_commit_sha;
        return {
          ok: true,
          value:
            typeof sha === "string" && sha.length > 0
              ? { merged: true, mergeCommitSha: sha }
              : { merged: true },
        };
      };
      let response: Awaited<ReturnType<ProviderTransport["send"]>>;
      try {
        response = await transport.send({
          url: `${baseUrl}${pullPath}/merge`,
          method: "PUT",
          headers: { ...headers.value, "Content-Type": "application/json" },
          body: serialized,
          timeoutMs,
        });
      } catch (error: unknown) {
        const name = error instanceof Error ? error.name : "unknown error";
        // A transport failure is classified with no status, and nothing is
        // re-issued on any other path: a landing is at most once.
        return providerPayloadFailure(`GitHub landing request failed (${name})`);
      }
      if (response.status >= 200 && response.status < 300) {
        if (isRecord(response.body) && response.body.merged === false) {
          return providerPayloadFailure("GitHub landing response is not merged", response.status);
        }
        const sha = isRecord(response.body) ? response.body.sha : undefined;
        return {
          ok: true,
          value:
            typeof sha === "string" && sha.length > 0
              ? { merged: true, mergeCommitSha: sha }
              : { merged: true },
        };
      }
      const message = isRecord(response.body) ? response.body.message : undefined;
      if (
        (response.status === 405 || response.status === 409) &&
        typeof message === "string" &&
        ALREADY_MERGED.test(message)
      ) {
        const observed = await landed();
        if (observed.ok) return observed;
        // The provider says the request is already merged, but the read-back did
        // not observe merged truth. That is an indeterminate landing (the write
        // may have fired), never a definite refusal: return no status so the
        // composition classifies it as unknown rather than a 4xx.
        return providerPayloadFailure("GitHub landing read-back did not observe merged truth");
      }
      return providerPayloadFailure(
        `GitHub landing returned HTTP ${response.status}`,
        response.status,
      );
    },
    resolveDeliveryThread: async (input) => {
      if (mapFailure !== undefined) return mapFailure;
      const response = await send("POST", "/graphql", {
        query:
          "mutation ResolveReviewThread($threadId: ID!) { resolveReviewThread(input: {threadId: $threadId}) { thread { isResolved } } }",
        variables: { threadId: input.threadId },
      });
      if (!response.ok) return response;
      const normalized = normalizeThreadResolution(response.value);
      return normalized.ok ? { ok: true, value: undefined } : normalized;
    },
    archiveTag,
    listLandedRequestsSince,
  };
};
