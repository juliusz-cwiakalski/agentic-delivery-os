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

const DRAFT_MARKER = /^(?:draft|wip)\s*[:-]\s?/iu;
const DRAFT_PAREN_MARKER = /^\(\s*draft\s*\)\s?/iu;

/**
 * Remove every declared draft marker from a provider-asserted title.
 *
 * Only the marker and at most the one separator space belong to it: the
 * caller's crafted title is preserved exactly, including its own leading and
 * trailing whitespace.
 */
export const stripDraftMarker = (title: string): string => {
  let current = title;
  for (;;) {
    if (current.startsWith(GITLAB_DRAFT_TITLE_PREFIX)) {
      current = current.slice(GITLAB_DRAFT_TITLE_PREFIX.length);
      continue;
    }
    const marker = DRAFT_MARKER.exec(current) ?? DRAFT_PAREN_MARKER.exec(current);
    if (marker === null) return current;
    current = current.slice(marker[0].length);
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

const JOB_STATES: Readonly<Record<string, PipelineJobState>> = {
  created: "queued",
  pending: "queued",
  queued: "queued",
  running: "running",
  success: "succeeded",
  failed: "failed",
  canceled: "canceled",
  skipped: "skipped",
  manual: "queued",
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

const jobFrom = (value: unknown): PipelineJob | undefined => {
  if (!isRecord(value)) return undefined;
  const jobName = stringField(value, "name");
  const nativeStatus = stringField(value, "status");
  if (jobName === undefined || nativeStatus === undefined) return undefined;
  const jobState = JOB_STATES[nativeStatus];
  if (jobState === undefined) return undefined;
  const startedAt = stringField(value, "started_at");
  const completedAt = stringField(value, "finished_at");
  return {
    jobName,
    jobState,
    ...(startedAt === undefined ? {} : { startedAt }),
    ...(completedAt === undefined ? {} : { completedAt }),
  };
};

/** The declared job source for one listing entry: the fetched page of jobs. */
export type GitLabPipelineJobs = ReadonlyMap<string, unknown>;

/** Options for the pipeline normalization; the listing is already bounded. */
export type GitLabPipelineOptions = {
  readonly jobsByPipeline?: GitLabPipelineJobs;
};

const traceFrom = (value: unknown): TraceEvidenceRef | undefined => {
  if (!isRecord(value)) return undefined;
  const evidenceName = stringField(value, "evidenceName");
  const location = stringField(value, "location");
  if (evidenceName === undefined || location === undefined) return undefined;
  return { evidenceName, location };
};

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
  const threads = options.threads ?? [];
  const rawTitle = stringField(payload, "title");
  const title =
    options.includeTitle === true && rawTitle !== undefined
      ? stripDraftMarker(rawTitle)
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
    },
  };
};

/**
 * Normalize the pipelines the provider reports for one commit.
 *
 * Every pipeline whose `sha` matches is returned; a provider payload without a
 * jobs list fails visibly rather than inventing jobs.
 */
export const normalizePipelines = (
  payload: unknown,
  context: GitLabNormalizationContext,
  commitSha: string,
  options: GitLabPipelineOptions = {},
): ProviderReadResult<readonly PipelineRun[]> => {
  if (!isRecord(payload) || !Array.isArray(payload.pipelines)) {
    return providerPayloadFailure("GitLab pipeline payload has no pipelines array");
  }
  const runs: PipelineRun[] = [];
  for (const pipeline of payload.pipelines) {
    if (!isRecord(pipeline))
      return providerPayloadFailure("GitLab pipeline entry is not an object");
    const pipelineSha = stringField(pipeline, "sha");
    if (pipelineSha !== undefined && pipelineSha !== commitSha) continue;
    const entityId = identityField(pipeline, "id");
    if (entityId === undefined) {
      return providerPayloadFailure("GitLab pipeline has no id");
    }
    const fetchedJobs = options.jobsByPipeline?.get(entityId);
    const rawJobs = fetchedJobs ?? pipeline.jobs;
    if (!Array.isArray(rawJobs)) {
      return providerPayloadFailure(`GitLab pipeline ${entityId} has no jobs list`);
    }
    const jobs: PipelineJob[] = [];
    const traces: TraceEvidenceRef[] = [];
    const pipelineTrace = traceFrom(pipeline.trace);
    if (pipelineTrace !== undefined) traces.push(pipelineTrace);
    for (const rawJob of rawJobs) {
      const job = jobFrom(rawJob);
      if (job === undefined) {
        return providerPayloadFailure(`GitLab pipeline ${entityId} has an unknown job state`);
      }
      jobs.push(job);
      const jobTrace = traceFrom(isRecord(rawJob) ? rawJob.trace : undefined);
      if (jobTrace !== undefined) traces.push(jobTrace);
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
