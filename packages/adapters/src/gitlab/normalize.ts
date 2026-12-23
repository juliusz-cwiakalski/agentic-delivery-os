/**
 * GitLab normalization: merge request → `DeliveryRequest`, pipelines per commit
 * → a truthful `PipelineRun` set.
 *
 * Provider-native types never leave this module. Pipeline multiplicity is
 * preserved: every pipeline the provider reports for the commit is returned;
 * nothing is collapsed to the newest entry. Job states and trace evidence are
 * normalized, never reduced to a bare status colour.
 */
import type {
  DeliveryRequest,
  DeliveryThread,
  LandedRequest,
  PipelineJob,
  PipelineJobState,
  PipelineRun,
  TraceEvidenceRef,
} from "@delivery-os/core/contracts";
import type { ProviderReadResult } from "../io/provider-transport.js";
import { providerPayloadFailure } from "../io/provider-transport.js";
import { type GitLabMergeStatusInput, resolveGitLabReviewState } from "./merge-status.js";

/** The declared data a GitLab normalization run consumes. */
export type GitLabNormalizationContext = {
  readonly systemName: string;
};

/** Per-call normalization switches; the shape of the view never changes. */
export type GitLabNormalizationOptions = {
  /**
   * Include the optional provider-asserted title. The content write's returned
   * view carries it from the write that produced it; the delivery-request read
   * carries it with its discussion threads.
   */
  readonly includeTitle?: boolean;
  /**
   * The already-normalized review threads. Absent means this view carries no
   * discussion read: a write answer asserts no thread set, and the read passes
   * the one bounded discussion page it fetched.
   */
  readonly threads?: readonly DeliveryThread[];
};

/**
 * The declared draft convention, as data: a create marks a draft by prefixing
 * the transmitted provider title, and the provider asserts the fact on the read
 * as `draft`. The marker is adapter data and is stripped from the normalized
 * title so it never looks like a crafted-title divergence (spec DEC-4).
 */
export const GITLAB_DRAFT_TITLE_PREFIX = "Draft: " as const;

/**
 * The provider's documented draft markers, exactly three ("Draft merge
 * requests"): a title is a draft marker only when it BEGINS with one of these
 * spellings, compared IGNORING CASE, because the provider's own rule is
 * case-insensitive (`MergeRequest::DRAFT_REGEX` carries the `/i` flag over
 * `[draft]`, `(draft)` and `draft:`). The marker is only stripped when the
 * provider asserts `draft`. The `wip` spelling and the `draft-`/`wip-` separator
 * form are not provider markers and are copied verbatim.
 */
export const GITLAB_DRAFT_MARKERS = ["Draft:", "(Draft)", "[Draft]"] as const;

/**
 * Remove every declared draft marker from a provider-asserted title.
 *
 * Only the marker and at most the one separator space belong to it: the
 * caller's crafted title is preserved exactly, including its own leading and
 * trailing whitespace. Every capitalisation the provider accepts is matched and
 * sliced by the declared marker's length.
 */
export const stripDraftMarker = (title: string): string => {
  let current = title;
  for (;;) {
    const marker = GITLAB_DRAFT_MARKERS.find((candidate) =>
      current.toLowerCase().startsWith(candidate.toLowerCase()),
    );
    if (marker === undefined) return current;
    const rest = current.slice(marker.length);
    current = rest.startsWith(" ") ? rest.slice(1) : rest;
  }
};

const authorKindOf = (value: unknown): "human" | "non-human" | "unknown" | undefined => {
  if (!isRecord(value)) return undefined;
  if (value.bot === true) return "non-human";
  if (value.bot === false) return "human";
  return undefined;
};

const authorLoginOf = (value: unknown): string | undefined => {
  if (!isRecord(value)) return undefined;
  return stringField(value, "username") ?? stringField(value, "login");
};

/**
 * Normalize one provider discussion into a review thread.
 *
 * Only a discussion the provider marks resolvable is a review thread: a
 * discussion with no resolvable note is `undefined`. `resolved` is the
 * provider's verbatim fact, `commentCount` is the provider's note count, the
 * root author's login and kind are populated when asserted, and the author
 * association stays absent because the provider asserts none.
 */
export const normalizeDiscussionThread = (value: unknown): DeliveryThread | undefined => {
  if (!isRecord(value)) return undefined;
  const threadId = identityField(value, "id");
  if (threadId === undefined) return undefined;
  const notes = Array.isArray(value.notes) ? value.notes : undefined;
  if (notes === undefined) return undefined;
  const resolvable = notes.filter((note) => isRecord(note) && note.resolvable === true);
  if (resolvable.length === 0) return undefined;
  const resolved =
    typeof value.resolved === "boolean"
      ? value.resolved
      : resolvable.every((note) => isRecord(note) && note.resolved === true);
  const providerCount = numberField(value, "notes_count");
  const root = notes[0];
  const authorLogin = authorLoginOf(isRecord(root) ? root.author : undefined);
  const authorKind = authorKindOf(isRecord(root) ? root.author : undefined);
  return {
    threadId,
    resolved,
    commentCount: providerCount ?? notes.length,
    ...(authorLogin === undefined ? {} : { authorLogin }),
    ...(authorKind === undefined ? {} : { authorKind }),
  };
};

/**
 * Normalize one provider discussion page into review threads.
 *
 * Only discussions the provider marks resolvable become threads; the order is
 * the provider's; a malformed entry fails visibly rather than disappearing.
 */
export const normalizeDiscussions = (
  payload: unknown,
): ProviderReadResult<readonly DeliveryThread[]> => {
  if (!Array.isArray(payload)) {
    return providerPayloadFailure("GitLab discussions payload is not an array");
  }
  const threads: DeliveryThread[] = [];
  for (const entry of payload) {
    if (!isRecord(entry) || identityField(entry, "id") === undefined) {
      return providerPayloadFailure("GitLab discussion entry has no identity");
    }
    if (!Array.isArray(entry.notes)) {
      return providerPayloadFailure(
        `GitLab discussion ${String(identityField(entry, "id"))} has no notes list`,
      );
    }
    const thread = normalizeDiscussionThread(entry);
    if (thread === undefined) continue;
    threads.push(thread);
  }
  return { ok: true, value: threads };
};

/**
 * The provider's documented job `status` vocabulary, mapped onto the closed
 * `PipelineJobState` set (Jobs API, "List all jobs by pipeline", captured
 * 2026-12-04): exactly thirteen native values.
 *
 * The undocumented native `queued` has no row: a value the provider does not
 * document fails visibly like any other unknown value.
 */
export const GITLAB_JOB_STATES: Readonly<Record<string, PipelineJobState>> = {
  created: "queued",
  pending: "queued",
  preparing: "queued",
  scheduled: "queued",
  waiting_for_resource: "queued",
  waiting_for_callback: "queued",
  manual: "queued",
  running: "running",
  success: "succeeded",
  failed: "failed",
  canceled: "canceled",
  canceling: "canceled",
  skipped: "skipped",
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

const numberField = (
  record: Readonly<Record<string, unknown>>,
  key: string,
): number | undefined => {
  const value = record[key];
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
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

type NormalizedJob =
  | { readonly job: PipelineJob; readonly jobId: string }
  | { readonly failure: string };

const normalizeJob = (value: unknown): NormalizedJob => {
  if (!isRecord(value)) return { failure: "an entry is not an object" };
  const jobName = stringField(value, "name");
  const nativeStatus = stringField(value, "status");
  if (jobName === undefined || nativeStatus === undefined) {
    return { failure: "an entry has no name or native status" };
  }
  const jobState = GITLAB_JOB_STATES[nativeStatus];
  if (jobState === undefined) {
    return { failure: `job ${jobName} has an unknown job state ${nativeStatus}` };
  }
  // The provider's own job id is the ONE address source: the job listing carries
  // no trace object, and `PipelineJob` gains no identity field (Appendix B 4).
  const jobId = identityField(value, "id");
  if (jobId === undefined) {
    return { failure: `job ${jobName} has no provider id, so its trace address is unreachable` };
  }
  const startedAt = stringField(value, "started_at");
  const completedAt = stringField(value, "finished_at");
  return {
    jobId,
    job: {
      jobName,
      jobState,
      ...(startedAt === undefined ? {} : { startedAt }),
      ...(completedAt === undefined ? {} : { completedAt }),
    },
  };
};

/** The declared job source for one listing entry: the fetched page of jobs. */
export type GitLabPipelineJobs = ReadonlyMap<string, unknown>;

/** Options for the pipeline normalization; the listing is already bounded. */
export type GitLabPipelineOptions = {
  readonly jobsByPipeline?: GitLabPipelineJobs;
  /**
   * The declared project's API root on the instance, with no trailing slash:
   * `<baseUrl>/api/v4/projects/<encoded project path>`. The trace address is
   * built from it and is the address the bounded excerpt read requests.
   */
  readonly traceBaseUrl: string;
};

/** The provider's per-job trace address, built from the provider's own job id. */
export const gitlabJobTraceAddress = (traceBaseUrl: string, jobId: string): string =>
  `${traceBaseUrl}/jobs/${encodeURIComponent(jobId)}/trace`;

/** Normalize one GitLab merge request. */
export const normalizeMergeRequest = (
  payload: unknown,
  context: GitLabNormalizationContext,
  options: GitLabNormalizationOptions = {},
): ProviderReadResult<DeliveryRequest> => {
  if (!isRecord(payload)) return providerPayloadFailure("GitLab MR payload is not an object");
  const entityId = identityField(payload, "iid") ?? identityField(payload, "id");
  if (entityId === undefined) return providerPayloadFailure("GitLab MR has no iid or id");
  const sourceRef = stringField(payload, "source_branch");
  const targetRef = stringField(payload, "target_branch");
  if (sourceRef === undefined || targetRef === undefined) {
    return providerPayloadFailure(`GitLab MR ${entityId} has no source/target branch`);
  }
  const mrState = stringField(payload, "state");
  if (mrState === undefined) {
    return providerPayloadFailure(`GitLab MR ${entityId} has no state`);
  }

  const mergeStatus = stringField(payload, "merge_status");
  const detailedMergeStatus = stringField(payload, "detailed_merge_status");
  const input: GitLabMergeStatusInput = {
    mrState,
    draft: payload.draft === true,
    approvals: numberField(payload, "approvals") ?? 0,
    ...(mergeStatus !== undefined ? { mergeStatus } : {}),
    ...(detailedMergeStatus !== undefined ? { detailedMergeStatus } : {}),
  };
  const resolution = resolveGitLabReviewState(input);
  if (!resolution.ok) {
    return providerPayloadFailure(`GitLab MR ${entityId}: ${resolution.detail}`);
  }

  const headSha = stringField(payload, "sha");
  const requestUrl = stringField(payload, "web_url");
  const mergedAt = stringField(payload, "merged_at");
  const mergeCommitSha =
    stringField(payload, "merge_commit_sha") ?? stringField(payload, "squash_commit_sha");
  const rawDiffRefs = payload.diff_refs;
  const diffRefs = isRecord(rawDiffRefs) ? rawDiffRefs : undefined;
  const baseSha = diffRefs === undefined ? undefined : stringField(diffRefs, "base_sha");
  const threads = options.threads ?? [];
  const rawTitle = stringField(payload, "title");
  // The STATE decides, not the text: a marker is stripped only when the
  // provider asserts `draft`; otherwise the provider-asserted title is copied
  // verbatim, even if it merely begins with a marker spelling.
  const title =
    options.includeTitle === true && rawTitle !== undefined
      ? payload.draft === true
        ? stripDraftMarker(rawTitle)
        : rawTitle
      : undefined;

  return {
    ok: true,
    value: {
      identity: { systemName: context.systemName, entityId },
      sourceRef,
      targetRef,
      reviewState: resolution.reviewState,
      threads,
      ...(title === undefined ? {} : { title }),
      ...(headSha === undefined ? {} : { headSha }),
      ...(requestUrl === undefined ? {} : { requestUrl }),
      ...(mergedAt === undefined ? {} : { mergedAt }),
      ...(baseSha === undefined ? {} : { baseSha }),
      ...(mergeCommitSha === undefined ? {} : { mergeCommitSha }),
    },
  };
};

/**
 * Normalize the pipelines the provider reports for one commit.
 *
 * The payload is the provider's BARE ARRAY of pipeline objects (`GET
 * /projects/:id/pipelines`); `[]` is the observed empty set and any other body
 * is a payload failure. Every pipeline whose `sha` matches is returned; a
 * pipeline without a provider-asserted job page fails visibly. Each job's trace
 * address derives from that job's own provider `id`, one per job, in the
 * provider's order.
 */
export const normalizePipelines = (
  payload: unknown,
  context: GitLabNormalizationContext,
  commitSha: string,
  options: GitLabPipelineOptions,
): ProviderReadResult<readonly PipelineRun[]> => {
  if (!Array.isArray(payload)) {
    return providerPayloadFailure("GitLab pipeline listing is not an array");
  }
  const runs: PipelineRun[] = [];
  for (const pipeline of payload) {
    if (!isRecord(pipeline))
      return providerPayloadFailure("GitLab pipeline entry is not an object");
    const pipelineSha = stringField(pipeline, "sha");
    if (pipelineSha !== undefined && pipelineSha !== commitSha) continue;
    const entityId = identityField(pipeline, "id");
    if (entityId === undefined) {
      return providerPayloadFailure("GitLab pipeline has no id");
    }
    const fetchedJobs = options.jobsByPipeline?.get(entityId);
    if (!Array.isArray(fetchedJobs)) {
      return providerPayloadFailure(`GitLab pipeline ${entityId} has no jobs list`);
    }
    const jobs: PipelineJob[] = [];
    const traces: TraceEvidenceRef[] = [];
    for (const rawJob of fetchedJobs) {
      const normalized = normalizeJob(rawJob);
      if ("failure" in normalized) {
        return providerPayloadFailure(`GitLab pipeline ${entityId} ${normalized.failure}`);
      }
      jobs.push(normalized.job);
      traces.push({
        evidenceName: "job-log",
        location: gitlabJobTraceAddress(options.traceBaseUrl, normalized.jobId),
      });
    }
    runs.push({
      identity: { systemName: context.systemName, entityId },
      pipelineName: `pipeline-${entityId}`,
      jobs,
      traceEvidence: traces,
    });
  }
  return { ok: true, value: runs };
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

/** Normalize one merged GitLab MR list page into landed requests (GH-546). */
export const normalizeGitLabLandedRequests = (
  payload: unknown,
  _context: GitLabNormalizationContext,
): ProviderReadResult<readonly LandedRequest[]> => {
  if (!Array.isArray(payload)) {
    return providerPayloadFailure("GitLab merged MR list payload is not an array");
  }
  const items: LandedRequest[] = [];
  for (const entry of payload) {
    if (!isRecord(entry)) {
      return providerPayloadFailure("GitLab merged MR entry is not an object");
    }
    const mergedAt = stringField(entry, "merged_at");
    if (mergedAt === undefined) continue;
    const requestId = identityField(entry, "iid") ?? identityField(entry, "id");
    const requestUrl = stringField(entry, "web_url");
    const mergedHeadSha = stringField(entry, "sha");
    const sourceBranch = stringField(entry, "source_branch");
    const baseRef = stringField(entry, "target_branch");
    const title = stringField(entry, "title");
    const mergeCommitSha =
      stringField(entry, "merge_commit_sha") ?? stringField(entry, "squash_commit_sha");
    const commitCount = numberField(entry, "commits_count");
    const changeRef = changeRefFromLanded(sourceBranch, title);
    items.push({
      ...(changeRef === undefined ? {} : { changeRef }),
      ...(requestId === undefined ? {} : { requestId }),
      ...(requestUrl === undefined ? {} : { requestUrl }),
      ...(mergedHeadSha === undefined ? {} : { mergedHeadSha }),
      mergedAt,
      ...(baseRef === undefined ? {} : { baseRef }),
      ...(sourceBranch === undefined ? {} : { sourceBranch }),
      ...(title === undefined ? {} : { title }),
      ...(mergeCommitSha === undefined ? {} : { mergeCommitSha }),
      ...(commitCount === undefined ? {} : { commitCount }),
    });
  }
  return { ok: true, value: items };
};
