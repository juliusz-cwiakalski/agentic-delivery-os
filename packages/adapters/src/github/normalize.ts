/**
 * GitHub normalization: PR → `DeliveryRequest`, check runs per SHA →
 * `PipelineRun` set, issue → `WorkItem`.
 *
 * Provider-native types never leave this module. Check runs are never collapsed
 * into a roll-up: every run is a job, so a failed run cannot hide behind a green
 * suite. Issues expose `updatedAt` verbatim and leave `comments` absent (this
 * slice does not fetch the comment set).
 */
import type {
  CloseoutObservedSignals,
  CloseoutReadObservation,
  CloseoutReverseDependentObservation,
  DeliveryRequest,
  DeliveryRequestMergeableState,
  DeliveryThread,
  LandedRequest,
  PipelineJobState,
  PipelineRun,
  WorkflowMap,
  WorkItem,
  WorkItemRelation,
} from "@delivery-os/core/contracts";
import type { ProviderReadResult } from "../io/provider-transport.js";
import { providerPayloadFailure } from "../io/provider-transport.js";
import { resolveGithubReviewState } from "./review-state.js";
import { GITHUB_WORKFLOW_MAP_SEED, resolveGithubReadStatus } from "./workflow-map.js";

/** The declared data a GitHub normalization run consumes. */
export type GithubNormalizationContext = {
  readonly systemName: string;
  /** The resolved transition map; absent means the declared seed. */
  readonly workflowMap?: WorkflowMap;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const stringField = (
  record: Readonly<Record<string, unknown>>,
  key: string,
): string | undefined => {
  const value = record[key];
  return typeof value === "string" ? value : undefined;
};

const identityField = (
  record: Readonly<Record<string, unknown>>,
  key: string,
): string | undefined => {
  const value = record[key];
  if (typeof value === "string") return value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return undefined;
};

const recordField = (
  record: Readonly<Record<string, unknown>>,
  key: string,
): Record<string, unknown> | undefined => {
  const value = record[key];
  return isRecord(value) ? value : undefined;
};

const authorKindFrom = (
  author: Readonly<Record<string, unknown>> | undefined,
): DeliveryThread["authorKind"] => {
  if (author === undefined) return undefined;
  const type = author.__typename;
  if (type === "Bot" || type === "App") return "non-human";
  if (type === "User") return "human";
  // Mannequin is a deleted/unavailable human placeholder; fail closed to unknown.
  return "unknown";
};

const rootAuthorFrom = (
  comments: Readonly<Record<string, unknown>> | undefined,
): Pick<DeliveryThread, "authorLogin" | "authorKind" | "authorAssociation"> => {
  const nodes = comments?.nodes;
  if (!Array.isArray(nodes) || nodes.length === 0) return {};
  const first = nodes[0];
  if (!isRecord(first)) return {};
  const author = isRecord(first.author) ? first.author : undefined;
  const login =
    typeof author?.login === "string" && author.login.length > 0 ? author.login : undefined;
  const association =
    typeof first.authorAssociation === "string" && first.authorAssociation.length > 0
      ? first.authorAssociation
      : undefined;
  const kind = authorKindFrom(author);
  return {
    ...(login === undefined ? {} : { authorLogin: login }),
    ...(kind === undefined ? {} : { authorKind: kind }),
    ...(association === undefined ? {} : { authorAssociation: association }),
  };
};

const threadFrom = (value: unknown): DeliveryThread | undefined => {
  if (!isRecord(value)) return undefined;
  const threadId = identityField(value, "id");
  if (threadId === undefined) return undefined;
  const notes = value.notes;
  const commentCount = Array.isArray(notes) ? notes.length : identityField(value, "comment_count");
  if (commentCount === undefined) return undefined;
  return { threadId, resolved: value.resolved === true, commentCount: Number(commentCount) };
};

const jobStateFor = (
  status: string,
  conclusion: string | undefined,
): PipelineJobState | undefined => {
  if (status === "queued" || status === "requested" || status === "waiting") return "queued";
  if (status === "in_progress") return "running";
  if (status !== "completed") return undefined;
  switch (conclusion) {
    case "success":
      return "succeeded";
    case "failure":
    case "timed_out":
    case "action_required":
      return "failed";
    case "cancelled":
      return "canceled";
    case "skipped":
    case "neutral":
    case "stale":
      return "skipped";
    default:
      return undefined;
  }
};

const countField = (record: Readonly<Record<string, unknown>>, key: string): number | undefined => {
  const value = record[key];
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined;
};

/**
 * The fixed mergeability precedence (GH-178 F-12): never defaults to mergeable.
 */
const mergeableStateOf = (
  record: Readonly<Record<string, unknown>>,
): DeliveryRequestMergeableState => {
  const mergeable = record.mergeable;
  const state = stringField(record, "mergeable_state");
  if (mergeable === false && (state === "clean" || state === "dirty")) return "conflicting";
  if (state === "dirty") return "conflicting";
  if (state === "blocked" || state === "behind" || state === "unstable" || state === "draft") {
    return "not-mergeable";
  }
  if (mergeable === true && (state === undefined || state === "clean")) return "mergeable";
  if (mergeable !== true) return "unknown";
  return "unknown";
};

/** Normalize one GitHub pull request. */
export const normalizePullRequest = (
  payload: unknown,
  context: GithubNormalizationContext,
  options: {
    readonly includeGateFacts?: boolean;
    readonly includeTitle?: boolean;
  } = {},
): ProviderReadResult<DeliveryRequest> => {
  if (!isRecord(payload)) return providerPayloadFailure("GitHub PR payload is not an object");
  const entityId = identityField(payload, "number");
  if (entityId === undefined) return providerPayloadFailure("GitHub PR has no number");
  const head = recordField(payload, "head");
  const base = recordField(payload, "base");
  const sourceRef = head !== undefined ? stringField(head, "ref") : undefined;
  const targetRef = base !== undefined ? stringField(base, "ref") : undefined;
  if (sourceRef === undefined || targetRef === undefined) {
    return providerPayloadFailure(`GitHub PR ${entityId} has no head/base ref`);
  }
  const headSha = head !== undefined ? stringField(head, "sha") : undefined;
  const state = stringField(payload, "state");
  if (state === undefined) return providerPayloadFailure(`GitHub PR ${entityId} has no state`);

  const reviewDecision = stringField(payload, "reviewDecision");
  const reviewState = resolveGithubReviewState({
    state,
    // The REST pull-request list exposes merge truth as the `merged_at`
    // timestamp, while a single-PR read also carries `merged`. A non-null
    // timestamp is merge truth on both shapes.
    merged: payload.merged === true || stringField(payload, "merged_at") !== undefined,
    draft: payload.draft === true,
    ...(reviewDecision !== undefined ? { reviewDecision } : {}),
  });

  const rawThreads = payload.review_threads;
  const threads = Array.isArray(rawThreads)
    ? rawThreads.flatMap((value) => {
        const thread = threadFrom(value);
        return thread === undefined ? [] : [thread];
      })
    : [];

  const sourceHeadSha = head === undefined ? undefined : stringField(head, "sha");
  // The provider-asserted title, copied verbatim and never derived (DM-1). The
  // bounded request-detail read the merge taxonomy consumes is the list read, so
  // that read surfaces the signal; absence stays absent and is never an empty
  // string substitute.
  const title = options.includeTitle === true ? stringField(payload, "title") : undefined;
  const baseSha = base === undefined ? undefined : stringField(base, "sha");
  const requestUrl = stringField(payload, "html_url");
  const mergedAt = stringField(payload, "merged_at");
  const mergeCommitSha = stringField(payload, "merge_commit_sha");
  const gateFacts =
    options.includeGateFacts === false
      ? {}
      : {
          ...(countField(payload, "commits") === undefined
            ? {}
            : { commitCount: countField(payload, "commits") as number }),
          ...(countField(payload, "changed_files") === undefined
            ? {}
            : { changedFileCount: countField(payload, "changed_files") as number }),
          mergeableState: mergeableStateOf(payload),
        };

  return {
    ok: true,
    value: {
      identity: { systemName: context.systemName, entityId },
      sourceRef,
      targetRef,
      reviewState,
      threads,
      ...(headSha === undefined ? {} : { headSha }),
      ...(sourceHeadSha === undefined ? {} : { sourceHeadSha }),
      ...(title === undefined ? {} : { title }),
      ...(requestUrl === undefined ? {} : { requestUrl }),
      ...(mergedAt === undefined ? {} : { mergedAt }),
      ...(baseSha === undefined ? {} : { baseSha }),
      ...(mergeCommitSha === undefined ? {} : { mergeCommitSha }),
      ...gateFacts,
    },
  };
};

/** Normalize the check runs for one commit SHA, reporting the raw page size. */
export const normalizeCheckRuns = (
  payload: unknown,
  context: GithubNormalizationContext,
  commitSha: string,
): ProviderReadResult<{
  readonly items: readonly PipelineRun[];
  readonly pageItemCount: number;
}> => {
  if (!isRecord(payload) || !Array.isArray(payload.check_runs)) {
    return providerPayloadFailure("GitHub check-runs payload has no check_runs array");
  }
  const pageItemCount = payload.check_runs.length;
  const runs: PipelineRun[] = [];
  for (const checkRun of payload.check_runs) {
    if (!isRecord(checkRun)) return providerPayloadFailure("GitHub check run is not an object");
    const runId = identityField(checkRun, "id");
    const name = stringField(checkRun, "name");
    const status = stringField(checkRun, "status");
    if (runId === undefined || name === undefined || status === undefined) {
      return providerPayloadFailure("GitHub check run is missing id/name/status");
    }
    const conclusion = stringField(checkRun, "conclusion");
    const jobState = jobStateFor(status, conclusion);
    if (jobState === undefined) {
      return providerPayloadFailure(`GitHub check run ${runId} has an unknown status pair`);
    }
    const detailsUrl = stringField(checkRun, "details_url");
    // Provider-native timestamps are copied verbatim; absent stays absent and
    // no duration is ever derived (DM-2).
    const startedAt = stringField(checkRun, "started_at");
    const completedAt = stringField(checkRun, "completed_at");
    runs.push({
      identity: { systemName: context.systemName, entityId: `${commitSha}:${runId}` },
      pipelineName: name,
      jobs: [
        {
          jobName: name,
          jobState,
          ...(startedAt === undefined ? {} : { startedAt }),
          ...(completedAt === undefined ? {} : { completedAt }),
        },
      ],
      traceEvidence:
        detailsUrl === undefined ? [] : [{ evidenceName: "check-run", location: detailsUrl }],
    });
  }
  return { ok: true, value: { items: runs, pageItemCount } };
};

/** One normalized workflow run from the GitHub actions runs surface. */
export type NormalizedWorkflowRun = {
  readonly id: string;
  readonly name: string;
  readonly runAttempt: number;
  readonly status: string;
  readonly conclusion?: string;
  readonly headSha?: string;
  readonly createdAt?: string;
  readonly updatedAt?: string;
};

/** One normalized job/check from an attempt jobs page. */
export type NormalizedWorkflowJob = {
  readonly name: string;
  readonly status: string;
  readonly conclusion?: string;
};

export const normalizeWorkflowRunPage = (
  payload: unknown,
): ProviderReadResult<{
  readonly items: readonly NormalizedWorkflowRun[];
  readonly totalCount: number;
}> => {
  if (!isRecord(payload) || !Array.isArray(payload.workflow_runs)) {
    return providerPayloadFailure("GitHub workflow-runs payload has no workflow_runs array");
  }
  const items: NormalizedWorkflowRun[] = [];
  for (const entry of payload.workflow_runs) {
    if (!isRecord(entry)) return providerPayloadFailure("GitHub workflow run is not an object");
    const id = identityField(entry, "id");
    const name = stringField(entry, "name");
    const status = stringField(entry, "status");
    if (id === undefined || name === undefined || status === undefined) {
      return providerPayloadFailure("GitHub workflow run is missing id/name/status");
    }
    const attemptNumber =
      typeof entry.run_attempt === "number" && Number.isFinite(entry.run_attempt)
        ? Math.max(1, Math.trunc(entry.run_attempt))
        : 1;
    const conclusion = stringField(entry, "conclusion");
    const headSha = stringField(entry, "head_sha");
    const createdAt = stringField(entry, "created_at");
    const updatedAt = stringField(entry, "updated_at");
    items.push({
      id,
      name,
      runAttempt: attemptNumber,
      status,
      ...(conclusion === undefined ? {} : { conclusion }),
      ...(headSha === undefined ? {} : { headSha }),
      ...(createdAt === undefined ? {} : { createdAt }),
      ...(updatedAt === undefined ? {} : { updatedAt }),
    });
  }
  const totalCount =
    typeof payload.total_count === "number" && Number.isFinite(payload.total_count)
      ? Math.max(0, Math.trunc(payload.total_count))
      : items.length;
  return { ok: true, value: { items, totalCount } };
};

export const normalizeWorkflowJobPage = (
  payload: unknown,
): ProviderReadResult<{
  readonly items: readonly NormalizedWorkflowJob[];
  readonly totalCount: number;
}> => {
  if (!isRecord(payload) || !Array.isArray(payload.jobs)) {
    return providerPayloadFailure("GitHub workflow jobs payload has no jobs array");
  }
  const items: NormalizedWorkflowJob[] = [];
  for (const entry of payload.jobs) {
    if (!isRecord(entry)) return providerPayloadFailure("GitHub workflow job is not an object");
    const name = stringField(entry, "name");
    const status = stringField(entry, "status");
    if (name === undefined || status === undefined) {
      return providerPayloadFailure("GitHub workflow job is missing name/status");
    }
    const conclusion = stringField(entry, "conclusion");
    items.push({ name, status, ...(conclusion === undefined ? {} : { conclusion }) });
  }
  const totalCount =
    typeof payload.total_count === "number" && Number.isFinite(payload.total_count)
      ? Math.max(0, Math.trunc(payload.total_count))
      : items.length;
  return { ok: true, value: { items, totalCount } };
};

const relationKindFor = (nativeType: string): WorkItemRelation["relationKind"] | undefined => {
  switch (nativeType) {
    case "blocks":
      return "blocks";
    case "blocked-by":
      return "blocked-by";
    case "relates-to":
      return "relates-to";
    default:
      return undefined;
  }
};

const relationsFrom = (
  payload: Readonly<Record<string, unknown>>,
  systemName: string,
): WorkItemRelation[] => {
  const rawLinks = payload.issue_links;
  if (!Array.isArray(rawLinks)) return [];
  const relations: WorkItemRelation[] = [];
  for (const link of rawLinks) {
    if (!isRecord(link)) continue;
    const nativeType = stringField(link, "type");
    const target = identityField(link, "number");
    if (nativeType === undefined || target === undefined) continue;
    const relationKind = relationKindFor(nativeType);
    if (relationKind === undefined) continue;
    relations.push({ relationKind, target: { systemName, entityId: target } });
  }
  return relations;
};

/**
 * Normalize one GitHub issue.
 *
 * `httpStatus` is the status the bounded read received; passing it stamps a
 * decode failure so a malformed 2xx payload stays distinguishable from a
 * status-absent transport throw (TDR-0019 decision point 4).
 */
export const normalizeGithubIssue = (
  payload: unknown,
  context: GithubNormalizationContext,
  httpStatus?: number,
): ProviderReadResult<WorkItem> => {
  if (!isRecord(payload)) {
    return providerPayloadFailure("GitHub issue payload is not an object", httpStatus);
  }
  const entityId = identityField(payload, "number");
  if (entityId === undefined) {
    return providerPayloadFailure("GitHub issue has no number", httpStatus);
  }
  const title = stringField(payload, "title");
  if (title === undefined) {
    return providerPayloadFailure(`GitHub issue ${entityId} has no title`, httpStatus);
  }
  const nativeStatus = stringField(payload, "state");
  if (nativeStatus === undefined) {
    return providerPayloadFailure(`GitHub issue ${entityId} has no state`, httpStatus);
  }

  const rawLabels = payload.labels;
  const labelsAvailable = Array.isArray(rawLabels);
  const labels = labelsAvailable
    ? rawLabels.flatMap((label) => {
        if (!isRecord(label)) return [];
        const name = stringField(label, "name");
        return name === undefined ? [] : [name];
      })
    : [];

  // One map drives the read: terminal state first, exact-case label precedence,
  // one case-collision refusal, then the native-state row. An unavailable label
  // signal is never a read refusal.
  const statusResolution = resolveGithubReadStatus({
    map: context.workflowMap ?? GITHUB_WORKFLOW_MAP_SEED,
    nativeStatus,
    ...(labelsAvailable ? { labels } : {}),
  });
  if (!statusResolution.ok) {
    return providerPayloadFailure(
      `GitHub issue ${entityId}: ${statusResolution.detail}`,
      httpStatus,
    );
  }
  const deliveryState = statusResolution.row.deliveryState;

  const assigneeContainer = payload.assignee;
  const assignee =
    isRecord(assigneeContainer) && stringField(assigneeContainer, "login") !== undefined
      ? stringField(assigneeContainer, "login")
      : undefined;

  const updatedAt = stringField(payload, "updated_at");
  const milestoneContainer = payload.milestone;
  const milestone =
    isRecord(milestoneContainer) && stringField(milestoneContainer, "title") !== undefined
      ? stringField(milestoneContainer, "title")
      : undefined;

  // F-22: a comment set the provider supplied is carried with its bodies. A
  // number (the REST issue's comment count) is not a comment set: absent stays
  // absent, so an unknown set is never treated as empty.
  const rawComments = payload.comments;
  const comments = Array.isArray(rawComments)
    ? rawComments.flatMap((entry) => {
        if (!isRecord(entry)) return [];
        const commentId = identityField(entry, "id") ?? identityField(entry, "commentId");
        const body = stringField(entry, "body");
        if (commentId === undefined || body === undefined) return [];
        const author = isRecord(entry.user)
          ? entry.user
          : isRecord(entry.author)
            ? entry.author
            : undefined;
        const authorAccount = author === undefined ? "" : (stringField(author, "login") ?? "");
        return [{ commentId, authorAccount, body }];
      })
    : undefined;

  return {
    ok: true,
    value: {
      identity: { systemName: context.systemName, entityId },
      title,
      status: { nativeStatus, deliveryState },
      labels,
      ...(assignee !== undefined ? { assignee } : {}),
      ...(milestone !== undefined ? { milestone } : {}),
      relations: relationsFrom(payload, context.systemName),
      ...(comments === undefined ? {} : { comments }),
      ...(updatedAt !== undefined ? { updatedAt } : {}),
    },
  };
};

/**
 * Normalize one bounded GitHub issue-list page.
 *
 * Pull-request objects are filtered before normalization, while the raw page
 * size is preserved so the caller can derive the source-at-limit signal even
 * when filtering reduces the normalized count.
 */
export const normalizeGithubIssueList = (
  payload: unknown,
  context: GithubNormalizationContext,
): ProviderReadResult<{ readonly items: readonly WorkItem[]; readonly pageItemCount: number }> => {
  if (!Array.isArray(payload)) {
    return providerPayloadFailure("GitHub issue list payload is not an array");
  }
  const items: WorkItem[] = [];
  for (const entry of payload) {
    if (isRecord(entry) && Object.hasOwn(entry, "pull_request")) continue;
    const normalized = normalizeGithubIssue(entry, context);
    if (!normalized.ok) return normalized;
    items.push(normalized.value);
  }
  return { ok: true, value: { items, pageItemCount: payload.length } };
};

/** Normalize one bounded GitHub pull-request-list page; any bad entry fails the read. */
export const normalizeGithubPullList = (
  payload: unknown,
  context: GithubNormalizationContext,
  options: { readonly includeGateFacts?: boolean; readonly includeTitle?: boolean } = {},
): ProviderReadResult<{
  readonly items: readonly DeliveryRequest[];
  readonly pageItemCount: number;
}> => {
  if (!Array.isArray(payload)) {
    return providerPayloadFailure("GitHub pull-request list payload is not an array");
  }
  const items: DeliveryRequest[] = [];
  for (const entry of payload) {
    const normalized = normalizePullRequest(entry, context, {
      includeGateFacts: options.includeGateFacts ?? false,
      includeTitle: true,
    });
    if (!normalized.ok) return normalized;
    items.push(normalized.value);
  }
  return { ok: true, value: { items, pageItemCount: payload.length } };
};

/** Normalize a bounded merged-PR page, keeping only merged requests (F-12). */
export const normalizeMergedDeliveryRequestList = (
  payload: unknown,
  context: GithubNormalizationContext,
): ProviderReadResult<readonly DeliveryRequest[]> => {
  const list = normalizeGithubPullList(payload, context);
  if (!list.ok) return list;
  return {
    ok: true,
    value: list.value.items.filter((request) => request.reviewState === "merged"),
  };
};

/** Normalize the bounded reverse-dependent issue page (F-7). */
export const normalizeIssueDependencies = (
  payload: unknown,
  context: GithubNormalizationContext,
): CloseoutReverseDependentObservation<readonly WorkItem[]> => {
  if (!Array.isArray(payload)) {
    return { observation: "invalid", detail: "GitHub issue-dependencies payload is not an array" };
  }
  const items: WorkItem[] = [];
  for (const entry of payload) {
    if (isRecord(entry) && Object.hasOwn(entry, "pull_request")) continue;
    const normalized = normalizeGithubIssue(entry, context);
    if (!normalized.ok) {
      return {
        observation: "invalid",
        detail: "detail" in normalized ? normalized.detail : normalized.code,
      };
    }
    items.push(normalized.value);
  }
  return { observation: "observed", value: items };
};

/** Normalize a GraphQL `resolveReviewThread` payload (F-8). */
export const normalizeThreadResolution = (
  payload: unknown,
): ProviderReadResult<{ readonly resolved: true }> => {
  if (!isRecord(payload)) {
    return providerPayloadFailure("GitHub GraphQL payload is not an object");
  }
  const data = recordField(payload, "data");
  const mutation = data === undefined ? undefined : recordField(data, "resolveReviewThread");
  if (mutation === undefined) {
    return providerPayloadFailure("GitHub GraphQL payload has no resolveReviewThread");
  }
  const thread = recordField(mutation, "thread");
  if (thread === undefined || typeof thread.isResolved !== "boolean") {
    return providerPayloadFailure("GitHub GraphQL resolveReviewThread has no thread state");
  }
  if (thread.isResolved !== true) {
    // A successful mutation that leaves the thread unresolved is a failed
    // write. Returning ok would persist `applied` and skip the thread forever.
    return providerPayloadFailure("GitHub review thread remained unresolved");
  }
  return { ok: true, value: { resolved: true } };
};

/**
 * Normalize a GraphQL `reviewThreads` read for one pull request.
 *
 * The payload shape mirrors `repository.pullRequest.reviewThreads.nodes`; each
 * node carries the thread id, resolution flag, and a comment total. A missing
 * container is a malformed read, never an observed empty set.
 */
export const normalizeReviewThreads = (
  payload: unknown,
): ProviderReadResult<readonly DeliveryThread[]> => {
  if (!isRecord(payload)) {
    return providerPayloadFailure("GitHub review-threads payload is not an object");
  }
  const data = recordField(payload, "data");
  const repository = data === undefined ? undefined : recordField(data, "repository");
  const pullRequest = repository === undefined ? undefined : recordField(repository, "pullRequest");
  const reviewThreads =
    pullRequest === undefined ? undefined : recordField(pullRequest, "reviewThreads");
  const nodes = reviewThreads === undefined ? undefined : reviewThreads.nodes;
  if (!Array.isArray(nodes)) {
    return providerPayloadFailure("GitHub review-threads payload has no nodes array");
  }
  const threads: DeliveryThread[] = [];
  for (const node of nodes) {
    if (!isRecord(node)) return providerPayloadFailure("GitHub review thread is not an object");
    const threadId = identityField(node, "id");
    if (threadId === undefined) return providerPayloadFailure("GitHub review thread has no id");
    if (typeof node.isResolved !== "boolean") {
      return providerPayloadFailure(`GitHub review thread ${threadId} has no resolution flag`);
    }
    const comments = recordField(node, "comments");
    const commentCount = comments === undefined ? undefined : identityField(comments, "totalCount");
    if (commentCount === undefined) {
      return providerPayloadFailure(`GitHub review thread ${threadId} has no comment count`);
    }
    threads.push({
      threadId,
      resolved: node.isResolved,
      commentCount: Number(commentCount),
      ...rootAuthorFrom(comments),
    });
  }
  return { ok: true, value: threads };
};

/**
 * The provider-asserted label/relation availability signals.
 *
 * A present label container (including an explicitly empty array) is
 * `observed`; an omitted container is `unavailable`. The REST issue payload
 * has no dependency container, so relation availability is always decided by
 * the dependency read in the client, never by an invented `issue_links` field.
 */
const observationSignals = (
  payload: Readonly<Record<string, unknown>>,
): CloseoutObservedSignals => ({
  labels: Array.isArray(payload.labels) ? "observed" : "unavailable",
  relations: "unavailable",
});

/**
 * Normalize one work-item read into the discriminated observation (DM-11).
 *
 * An explicit HTTP 404 is `not-found`; an authentication, transport, or server
 * failure and a malformed 2xx payload are `invalid` (the adapter-local
 * `provider.payload.invalid` identity); only a genuinely absent surface is
 * `unavailable`. None is collapsed into another.
 */
export const normalizeWorkItemObservation = (
  payload: unknown,
  context: GithubNormalizationContext,
  status: number,
): CloseoutReadObservation<WorkItem> => {
  if (status === 404) return { observation: "not-found" };
  // GH-410: a rejected credential is a classified identity at the acting-command
  // edge, never the adapter-local payload identity. A malformed authenticated
  // 2xx below keeps no credential code, so it stays provider.payload.invalid.
  if (status === 401 || status === 403) {
    return {
      observation: "invalid",
      detail: `GitHub returned HTTP ${status}`,
      code: "provider.auth.rejected",
    };
  }
  if (status < 200 || status >= 300) {
    return { observation: "invalid", detail: `GitHub returned HTTP ${status}` };
  }
  const normalized = normalizeGithubIssue(payload, context, status);
  if (!normalized.ok) {
    return {
      observation: "invalid",
      detail: "detail" in normalized ? normalized.detail : normalized.code,
    };
  }
  return isRecord(payload)
    ? {
        observation: "observed",
        value: normalized.value,
        signals: observationSignals(payload),
      }
    : { observation: "observed", value: normalized.value };
};

const TRACKER_REF = /^[A-Z][A-Z0-9]*-\d+$/u;

const changeRefFromLanded = (
  sourceBranch: string | undefined,
  title: string | undefined,
): string | undefined => {
  if (sourceBranch !== undefined) {
    const segments = sourceBranch.split("/");
    if (segments.length >= 3) {
      const candidate = segments[1];
      if (candidate !== undefined && TRACKER_REF.test(candidate)) return candidate;
    }
  }
  if (title !== undefined) {
    const match = /\b([A-Z][A-Z0-9]*-\d+)\b/u.exec(title);
    if (match?.[1] !== undefined) return match[1];
  }
  return undefined;
};

/** Normalize one closed GitHub pull-list page into landed requests (GH-546). */
export const normalizeGithubLandedRequests = (
  payload: unknown,
  _context: GithubNormalizationContext,
): ProviderReadResult<readonly LandedRequest[]> => {
  if (!Array.isArray(payload)) {
    return providerPayloadFailure("GitHub closed pull list payload is not an array");
  }
  const items: LandedRequest[] = [];
  for (const entry of payload) {
    if (!isRecord(entry)) {
      return providerPayloadFailure("GitHub closed pull entry is not an object");
    }
    const mergedAt = stringField(entry, "merged_at");
    if (mergedAt === undefined) continue;
    const number = identityField(entry, "number");
    const head = recordField(entry, "head");
    const base = recordField(entry, "base");
    const sourceBranch = head === undefined ? undefined : stringField(head, "ref");
    const mergedHeadSha = head === undefined ? undefined : stringField(head, "sha");
    const baseRef = base === undefined ? undefined : stringField(base, "ref");
    const requestUrl = stringField(entry, "html_url");
    const title = stringField(entry, "title");
    const baseSha = base === undefined ? undefined : stringField(base, "sha");
    const mergeCommitSha = stringField(entry, "merge_commit_sha");
    const commitCount = countField(entry, "commits");
    const changeRef = changeRefFromLanded(sourceBranch, title);
    items.push({
      ...(changeRef === undefined ? {} : { changeRef }),
      ...(number === undefined ? {} : { requestId: number }),
      ...(requestUrl === undefined ? {} : { requestUrl }),
      ...(mergedHeadSha === undefined ? {} : { mergedHeadSha }),
      mergedAt,
      ...(baseRef === undefined ? {} : { baseRef }),
      ...(baseSha === undefined ? {} : { baseSha }),
      ...(sourceBranch === undefined ? {} : { sourceBranch }),
      ...(title === undefined ? {} : { title }),
      ...(mergeCommitSha === undefined ? {} : { mergeCommitSha }),
      ...(commitCount === undefined ? {} : { commitCount }),
    });
  }
  return { ok: true, value: items };
};
