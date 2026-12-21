/**
 * The GitLab code-host client (GH-337 F-3, F-7, F-8).
 *
 * Direct REST via an injected transport; production composition supplies the
 * native-`fetch` transport or the CLI-first `glab` transport. Credentials
 * resolve exclusively through the injected `CredentialPort` on every request.
 *
 * The write family (content write, squash landing, discussion resolution) is
 * shaped here, once: every write classifies any non-2xx — 404 included — as the
 * payload failure carrying the structured status, and a transport failure as
 * the same identity without a status. A write never promotes 404 to the
 * not-found read result, so a deleted delivery request or discussion is never
 * mistaken for a definitive absence by a write.
 */
import {
  ARCHIVE_BACKFILL_MAX_PAGES,
  ARCHIVE_BACKFILL_PAGE_SIZE,
  CLOSEOUT_OPERATION_TIMEOUT_MS,
  type ArchiveTagInput,
  type ArchiveTagResult,
  type CredentialPort,
  type DeliveryRequest,
  type DeliveryThread,
  type ExternalSystemInstance,
  type LandedRequestDiscoveryQuery,
  type LandedRequestPage,
  type MergeDeliveryRequestInput,
  type MergeDeliveryRequestOutcome,
  type PipelineRun,
  type ProviderQualifiedIdentity,
} from "@delivery-os/core/contracts";
import type {
  ProviderReadResult,
  ProviderRequest,
  ProviderTransport,
  ProviderWriteResult,
} from "../io/provider-transport.js";
import { providerNotFoundFailure, providerPayloadFailure } from "../io/provider-transport.js";
import {
  GITLAB_DRAFT_TITLE_PREFIX,
  type GitLabNormalizationOptions,
  normalizeDiscussionThread,
  normalizeDiscussions,
  normalizeGitLabLandedRequests,
  normalizeMergeRequest,
  normalizePipelines,
} from "./normalize.js";

/** Construction input for the GitLab client. */
export type GitLabClientOptions = {
  readonly instance: ExternalSystemInstance;
  readonly credentials: CredentialPort;
  /** The project path the client addresses (declared configuration data). */
  readonly projectPath: string;
  /** The injected provider transport; defaults to native `fetch`. */
  readonly transport?: ProviderTransport;
  /** A short test override for the per-operation timeout; production omits it. */
  readonly timeoutMs?: number;
};

/**
 * The adapter-local two-variant delivery-request content write (DM-4).
 *
 * A create never lands and never sets merge state; an update never creates.
 * A missing required input is a named typed refusal with zero provider
 * requests.
 */
export type GitLabDeliveryRequestWriteInput =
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

/** One discussion resolution request (API-8). */
export type GitLabResolveThreadInput = {
  readonly deliveryRequest: ProviderQualifiedIdentity;
  readonly threadId: string;
};

/** The operations the GitLab client implements. */
export type GitLabClient = {
  readonly readDeliveryRequest: (
    mergeRequestIid: number,
  ) => Promise<ProviderReadResult<DeliveryRequest>>;
  readonly readPipelineRun: (
    commitSha: string,
  ) => Promise<ProviderReadResult<readonly PipelineRun[]>>;
  /** The delivery-request content write (DM-4): create or update, never a landing. */
  readonly writeDeliveryRequest: (
    input: GitLabDeliveryRequestWriteInput,
  ) => Promise<ProviderReadResult<DeliveryRequest>>;
  /**
   * The provider-side squash landing (API-9). One request, never retried, no
   * representable force/bypass/auto-merge/queue/rebase/merge-commit strategy.
   */
  readonly mergeDeliveryRequest: (
    input: MergeDeliveryRequestInput,
  ) => Promise<ProviderWriteResult<MergeDeliveryRequestOutcome>>;
  /**
   * Resolve one discussion by its provider identity; success only when the
   * returned thread is observed resolved.
   */
  readonly resolveDeliveryThread: (
    input: GitLabResolveThreadInput,
  ) => Promise<ProviderWriteResult<DeliveryThread>>;
  /** Create and read back one annotated archive tag (GH-546 DEC-04). */
  readonly archiveTag: (input: ArchiveTagInput) => Promise<ProviderWriteResult<ArchiveTagResult>>;
  /** Bounded provider discovery of landed merge requests for archive backfill (GH-546). */
  readonly listLandedRequestsSince: (
    query: LandedRequestDiscoveryQuery,
  ) => Promise<ProviderReadResult<LandedRequestPage>>;
};

/** The one request header value that means "this read's body is trace text". */
const TEXT_PLAIN_ACCEPT = "text/plain";

/**
 * True when a request declares exactly `text/plain` as its `Accept`. Header name
 * and value are compared case-insensitively and the value is trimmed; only the
 * bounded excerpt reader sends this value.
 */
const declaresTextPlain = (headers: Readonly<Record<string, string>>): boolean => {
  for (const [name, value] of Object.entries(headers)) {
    if (name.toLowerCase() !== "accept") continue;
    if (value.trim().toLowerCase() === TEXT_PLAIN_ACCEPT) return true;
  }
  return false;
};

/**
 * The delivered native-`fetch` transport, exported additively (TDR-0085) so
 * composition can choose it explicitly when the CLI transport is not selected,
 * and so an embedder can construct it without ambient state. A request that
 * declares `text/plain` gets the body as the RAW TEXT STRING and it is never
 * JSON-parsed: a trace whose whole text parses as one JSON value is still that
 * text. Every other request is JSON when it parses and otherwise the exact text
 * it was.
 */
export const createGitLabNativeTransport = (): ProviderTransport => ({
  send: async (request) => {
    const response = await fetch(request.url, {
      method: request.method,
      headers: request.headers,
      ...(request.body === undefined ? {} : { body: request.body }),
      signal: AbortSignal.timeout(request.timeoutMs ?? CLOSEOUT_OPERATION_TIMEOUT_MS),
    });
    const text = await response.text();
    // Only a ZERO-LENGTH body is "absent": a whitespace-only body is returned as
    // its exact bytes, so the native path and the CLI path agree on what an
    // empty response means and on what a text body is.
    if (text.length === 0) return { status: response.status, body: undefined };
    if (declaresTextPlain(request.headers)) return { status: response.status, body: text };
    try {
      const body: unknown = JSON.parse(text);
      return { status: response.status, body };
    } catch {
      return { status: response.status, body: text };
    }
  },
});

const trimBaseUrl = (baseUrl: string): string => baseUrl.replace(/\/+$/, "");

/**
 * The ONE declared discussion page bound (DM-6). It is adapter data, never a
 * provider fact, and it is not exported: the request on the wire is the pin.
 * A bounded page whose returned length reaches this size is treated as possibly
 * truncated and fails the read, because no provider-asserted total can reach
 * this adapter (the seam is exactly `{ status, body }`).
 */
const DISCUSSION_PAGE_SIZE = 100;

/**
 * The ONE declared pipeline-listing page bound (AC-F5-1, DEC-6). A listing page
 * whose returned length reaches this size is a classified read failure, never a
 * possibly partial pipeline set; a shorter page is complete.
 */
const PIPELINES_PAGE_SIZE = 20;

/**
 * The ONE declared job-listing page bound (AC-F5-1, AC-F5-3). GitLab's jobs
 * endpoint returns 20 results at a time by default (Jobs API, "List all jobs by
 * pipeline"), so the size is sent on the wire as `per_page` and a page whose
 * returned length reaches it fails the read: a hidden failed job must never be
 * read as a green check.
 */
export const GITLAB_JOB_PAGE_SIZE = 20 as const;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isSuccess = (status: number): boolean => status >= 200 && status < 300;

const commitIdentityOf = (body: unknown): string | undefined => {
  if (!isRecord(body)) return undefined;
  for (const key of ["squash_commit_sha", "merge_commit_sha"]) {
    const value = body[key];
    if (typeof value === "string" && value.length > 0) return value;
  }
  return undefined;
};

/** Build the GitLab code-host client. */
export const createGitLabClient = (options: GitLabClientOptions): GitLabClient => {
  const baseUrl = trimBaseUrl(options.instance.baseUrl);
  const project = encodeURIComponent(options.projectPath);
  const transport = options.transport ?? createGitLabNativeTransport();
  const timeoutMs = options.timeoutMs ?? CLOSEOUT_OPERATION_TIMEOUT_MS;
  const context = { systemName: options.instance.instanceName };
  /** The declared project's API root: the base every per-job trace address uses. */
  const projectApiRoot = `${baseUrl}/api/v4/projects/${project}`;

  const authorizedHeaders = (): ProviderReadResult<Readonly<Record<string, string>>> => {
    const auth = options.instance.authMethod;
    if (auth.mechanism === "anonymous") {
      return { ok: true, value: { Accept: "application/json" } };
    }
    const resolution = options.credentials.resolve(auth.reference);
    if (!resolution.ok) return resolution;
    return {
      ok: true,
      value: { Accept: "application/json", Authorization: `Bearer ${resolution.material.value}` },
    };
  };

  /**
   * One classified read. An explicit 404 is the definitive not-found result;
   * any other non-2xx is a payload failure carrying the structured status; a
   * transport failure is a payload failure without a status.
   */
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
        return providerNotFoundFailure("GitLab returned HTTP 404", response.status);
      }
      if (response.status < 200 || response.status >= 300) {
        return providerPayloadFailure(`GitLab returned HTTP ${response.status}`, response.status);
      }
      return { ok: true, value: { status: response.status, body: response.body } };
    } catch (error: unknown) {
      const name = error instanceof Error ? error.name : "unknown error";
      return providerPayloadFailure(`GitLab request failed (${name})`);
    }
  };

  /** Re-attach the response status to a normalization failure. */
  const withStatus = <T>(result: ProviderReadResult<T>, status: number): ProviderReadResult<T> => {
    if (result.ok) return result;
    if (result.code === "provider.payload.invalid") {
      return result.httpStatus === undefined
        ? providerPayloadFailure(result.detail, status)
        : result;
    }
    return result;
  };

  /**
   * Shape one write request. Every non-2xx is a payload failure carrying the
   * structured status; a transport failure is the same identity without one.
   */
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
      if (!isSuccess(response.status)) {
        return providerPayloadFailure(`GitLab returned HTTP ${response.status}`, response.status);
      }
      return { ok: true, value: response.body };
    } catch (error: unknown) {
      const name = error instanceof Error ? error.name : "unknown error";
      return providerPayloadFailure(`GitLab request failed (${name})`);
    }
  };

  const numericEntity = (entityId: string): number | undefined => {
    if (!/^\d+$/u.test(entityId)) return undefined;
    const value = Number(entityId);
    return Number.isSafeInteger(value) ? value : undefined;
  };

  const writeViewOptions: GitLabNormalizationOptions = { includeTitle: true };

  const verifyExistingGitLabTag = async (
    input: ArchiveTagInput,
    payload: unknown,
  ): Promise<ProviderWriteResult<ArchiveTagResult>> => {
    if (!isRecord(payload)) {
      return providerPayloadFailure("GitLab repository tag payload is not an object");
    }
    const commit = isRecord(payload.commit) ? payload.commit : undefined;
    const targetSha =
      typeof payload.target === "string"
        ? payload.target
        : commit !== undefined && typeof commit.id === "string"
          ? commit.id
          : undefined;
    if (targetSha === undefined) {
      return providerPayloadFailure("GitLab repository tag carries no target sha");
    }
    const message = typeof payload.message === "string" ? payload.message : undefined;
    const tagName = typeof payload.name === "string" ? payload.name : input.tagName;
    if (targetSha !== input.targetSha) {
      return {
        ok: true,
        value: {
          outcome: "conflict",
          tagName,
          targetSha,
          ...(message === undefined ? {} : { message }),
        },
      };
    }
    return {
      ok: true,
      value: {
        outcome: "already-present",
        tagName,
        targetSha,
        ...(message === undefined ? {} : { message }),
      },
    };
  };

  const archiveTag = async (
    input: ArchiveTagInput,
  ): Promise<ProviderWriteResult<ArchiveTagResult>> => {
    const tagPath = `/api/v4/projects/${project}/repository/tags/${encodeURIComponent(input.tagName)}`;
    const existing = await get(tagPath);
    if (existing.ok) return verifyExistingGitLabTag(input, existing.value.body);
    if (existing.code !== "provider.not-found") return existing;
    const created = await send("POST", `/api/v4/projects/${project}/repository/tags`, {
      tag_name: input.tagName,
      ref: input.targetSha,
      message: input.message,
    });
    if (!created.ok) {
      const raced = await get(tagPath);
      if (raced.ok) return verifyExistingGitLabTag(input, raced.value.body);
      return created;
    }
    const readBack = await get(tagPath);
    if (!readBack.ok) return readBack;
    const verified = await verifyExistingGitLabTag(input, readBack.value.body);
    if (!verified.ok) return verified;
    if (verified.value.outcome !== "already-present") return verified;
    return {
      ok: true,
      value: {
        ...verified.value,
        outcome: "created",
        message: input.message,
      },
    };
  };

  const listLandedRequestsSince = async (
    query: LandedRequestDiscoveryQuery,
  ): Promise<ProviderReadResult<LandedRequestPage>> => {
    const sinceMs = Date.parse(query.since);
    if (Number.isNaN(sinceMs)) {
      return providerPayloadFailure(`GitLab discovery since is not a valid timestamp: ${query.since}`);
    }
    const perPage = Math.min(
      Math.max(1, Math.trunc(query.perPage)),
      ARCHIVE_BACKFILL_PAGE_SIZE,
    );
    const page = Math.max(1, Math.trunc(query.page));
    const response = await get(
      `/api/v4/projects/${project}/merge_requests?state=merged&order_by=updated_at&sort=desc&per_page=${encodeURIComponent(String(perPage))}&page=${encodeURIComponent(String(page))}&updated_after=${encodeURIComponent(query.since)}`,
    );
    if (!response.ok) return response;
    const normalized = normalizeGitLabLandedRequests(response.value.body, context);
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
    readDeliveryRequest: async (mergeRequestIid) => {
      const requestPath = `/api/v4/projects/${project}/merge_requests/${encodeURIComponent(String(mergeRequestIid))}`;
      const response = await get(requestPath);
      if (!response.ok) return response;
      // The merge request itself is validated before the second request: a
      // malformed success is a payload failure carrying its status, and it
      // costs no discussion request.
      const header = normalizeMergeRequest(response.value.body, context, { includeTitle: true });
      if (!header.ok) return withStatus(header, response.value.status);
      // One bounded discussion page: the review threads' only source.
      const discussions = await get(
        `${requestPath}/discussions?per_page=${encodeURIComponent(String(DISCUSSION_PAGE_SIZE))}`,
      );
      if (!discussions.ok) return discussions;
      const page = discussions.value.body;
      if (!Array.isArray(page)) {
        return providerPayloadFailure(
          "GitLab discussions payload is not an array",
          discussions.value.status,
        );
      }
      if (page.length >= DISCUSSION_PAGE_SIZE) {
        return providerPayloadFailure(
          `GitLab discussion page fullness reached the declared page size ${DISCUSSION_PAGE_SIZE} (returned ${page.length}); the thread set may be truncated`,
          discussions.value.status,
        );
      }
      // No per-client memory of what a read learned: the member stays a pure
      // function of its inputs (NFR-7, AC-F8-3).
      const threads = normalizeDiscussions(page);
      if (!threads.ok) return withStatus(threads, discussions.value.status);
      return withStatus(
        normalizeMergeRequest(response.value.body, context, {
          includeTitle: true,
          threads: threads.value,
        }),
        response.value.status,
      );
    },
    readPipelineRun: async (commitSha) => {
      const listing = await get(
        `/api/v4/projects/${project}/pipelines?sha=${encodeURIComponent(commitSha)}&per_page=${encodeURIComponent(String(PIPELINES_PAGE_SIZE))}`,
      );
      if (!listing.ok) return listing;
      // The provider's listing is a BARE ARRAY; `[]` is the observed empty set
      // and any other body — the invented `{ pipelines: [...] }` wrapper
      // included — is a payload failure carrying its status.
      const entries = listing.value.body;
      if (!Array.isArray(entries)) {
        return providerPayloadFailure(
          "GitLab pipeline listing is not an array",
          listing.value.status,
        );
      }
      if (entries.length >= PIPELINES_PAGE_SIZE) {
        return providerPayloadFailure(
          `GitLab pipeline listing page fullness reached the declared page size ${PIPELINES_PAGE_SIZE} (returned ${entries.length}); the pipeline set may be truncated`,
          listing.value.status,
        );
      }
      // At most ONE job-listing request per pipeline returned: never a per-job
      // request, a follow-up page, or a retry.
      const jobsByPipeline = new Map<string, unknown>();
      for (const entry of entries) {
        if (!isRecord(entry)) {
          return providerPayloadFailure(
            "GitLab pipeline entry is not an object",
            listing.value.status,
          );
        }
        const id = entry.id;
        if (typeof id !== "string" && typeof id !== "number") {
          return providerPayloadFailure("GitLab pipeline has no id", listing.value.status);
        }
        const pipelineSha = entry.sha;
        if (typeof pipelineSha === "string" && pipelineSha !== commitSha) continue;
        const jobs = await get(
          `/api/v4/projects/${project}/pipelines/${encodeURIComponent(String(id))}/jobs?per_page=${encodeURIComponent(String(GITLAB_JOB_PAGE_SIZE))}`,
        );
        if (!jobs.ok) return jobs;
        const jobPage = jobs.value.body;
        if (!Array.isArray(jobPage)) {
          return providerPayloadFailure(
            `GitLab pipeline ${String(id)} job listing is not an array`,
            jobs.value.status,
          );
        }
        if (jobPage.length >= GITLAB_JOB_PAGE_SIZE) {
          return providerPayloadFailure(
            `GitLab pipeline ${String(id)} job page fullness reached the declared page size ${GITLAB_JOB_PAGE_SIZE} (returned ${jobPage.length}); the job set may be truncated`,
            jobs.value.status,
          );
        }
        jobsByPipeline.set(String(id), jobPage);
      }
      return withStatus(
        normalizePipelines(entries, context, commitSha, {
          jobsByPipeline,
          traceBaseUrl: projectApiRoot,
        }),
        listing.value.status,
      );
    },
    writeDeliveryRequest: async (input) => {
      const kind: string = input.kind;
      if (kind !== "create" && kind !== "update") {
        return providerPayloadFailure(
          `GitLab delivery-request write has an unknown kind ${JSON.stringify(kind)}`,
        );
      }
      if (input.kind === "create") {
        if (input.sourceRef.length === 0) {
          return providerPayloadFailure(
            "GitLab delivery-request create is missing the required sourceRef",
          );
        }
        if (input.targetRef.length === 0) {
          return providerPayloadFailure(
            "GitLab delivery-request create is missing the required targetRef",
          );
        }
        if (input.title.trim().length === 0) {
          return providerPayloadFailure(
            "GitLab delivery-request create is missing a non-empty title",
          );
        }
        // The declared draft convention: a marker in the transmitted title. The
        // fact is read back from `reviewState` and the marker never reaches the
        // normalized provider-asserted title (DEC-4).
        const title =
          input.draft === true ? `${GITLAB_DRAFT_TITLE_PREFIX}${input.title}` : input.title;
        const created = await send("POST", `/api/v4/projects/${project}/merge_requests`, {
          source_branch: input.sourceRef,
          target_branch: input.targetRef,
          title,
          description: input.body,
        });
        if (!created.ok) return created;
        return normalizeMergeRequest(created.value, context, writeViewOptions);
      }
      const iid = numericEntity(input.deliveryRequest.entityId);
      if (iid === undefined) {
        return providerPayloadFailure("GitLab delivery-request update identity is not numeric");
      }
      if (input.title === undefined && input.body === undefined) {
        return providerPayloadFailure("GitLab delivery-request update is missing title or body");
      }
      const updated = await send(
        "PUT",
        `/api/v4/projects/${project}/merge_requests/${encodeURIComponent(String(iid))}`,
        {
          ...(input.title === undefined ? {} : { title: input.title }),
          ...(input.body === undefined ? {} : { description: input.body }),
        },
      );
      if (!updated.ok) return updated;
      return normalizeMergeRequest(updated.value, context, writeViewOptions);
    },
    mergeDeliveryRequest: async (input) => {
      const allowedKeys = new Set([
        "deliveryRequest",
        "strategy",
        "commitTitle",
        "commitMessage",
        "expectedHeadSha",
      ]);
      for (const key of Object.keys(input)) {
        if (!allowedKeys.has(key)) {
          return providerPayloadFailure(`GitLab landing input carries the unsupported key ${key}`);
        }
      }
      if (input.strategy !== "squash") {
        return providerPayloadFailure(
          `GitLab landing strategy ${JSON.stringify(String(input.strategy))} is not representable`,
        );
      }
      const iid = numericEntity(input.deliveryRequest.entityId);
      if (iid === undefined) {
        return providerPayloadFailure("GitLab landing identity is not numeric");
      }
      // The provider carries ONE squash commit message field, so the declared
      // composition rule is adapter behaviour: crafted title = subject line,
      // crafted message = body, joined in that order, each unmodified (RSK-3).
      const components = [input.commitTitle, input.commitMessage].filter(
        (value): value is string => value !== undefined,
      );
      const landingBody: Record<string, unknown> = { squash: true };
      if (components.length > 0) landingBody.squash_commit_message = components.join("\n\n");
      if (input.expectedHeadSha !== undefined) landingBody.sha = input.expectedHeadSha;
      const mergePath = `/api/v4/projects/${project}/merge_requests/${encodeURIComponent(String(iid))}/merge`;
      const serialized = JSON.stringify(landingBody);
      const headers = authorizedHeaders();
      if (!headers.ok) return headers;
      const attempt = async (): Promise<
        Awaited<ReturnType<ProviderTransport["send"]>> | undefined
      > => {
        try {
          return await transport.send({
            url: `${baseUrl}${mergePath}`,
            method: "PUT",
            headers: { ...headers.value, "Content-Type": "application/json" },
            body: serialized,
            timeoutMs,
          });
        } catch {
          // A transport failure is classified with no status, and nothing is
          // re-issued on any other path: a landing is at most once.
          return undefined;
        }
      };
      // A read-back is the only way an already-merged refusal becomes success:
      // the provider must assert merged truth (NFR-11).
      const landedFromReadBack = async (): Promise<
        ProviderWriteResult<MergeDeliveryRequestOutcome>
      > => {
        const readBack = await get(
          `/api/v4/projects/${project}/merge_requests/${encodeURIComponent(String(iid))}`,
        );
        if (
          !readBack.ok ||
          !isRecord(readBack.value.body) ||
          readBack.value.body.state !== "merged"
        ) {
          return providerPayloadFailure("GitLab landing read-back did not observe merged truth");
        }
        const sha = commitIdentityOf(readBack.value.body);
        return {
          ok: true,
          value: sha === undefined ? { merged: true } : { merged: true, mergeCommitSha: sha },
        };
      };
      const response = await attempt();
      if (response === undefined) {
        return providerPayloadFailure("GitLab landing request failed");
      }
      if (isSuccess(response.status)) {
        if (!isRecord(response.body) || response.body.state !== "merged") {
          return providerPayloadFailure(
            "GitLab landing response did not observe merged truth",
            response.status,
          );
        }
        const sha = commitIdentityOf(response.body);
        return {
          ok: true,
          value: sha === undefined ? { merged: true } : { merged: true, mergeCommitSha: sha },
        };
      }
      // The confirmation is the read-back, and it triggers on the STRUCTURED
      // refusal status — the documented 405 and the 409 the delivered arm names
      // — never on provider prose (spec section 10). The read-back alone
      // decides: merged truth observed is success, anything else leaves the
      // classified failure standing with its status.
      if (response.status === 405 || response.status === 409) {
        const observed = await landedFromReadBack();
        if (observed.ok) return observed;
      }
      return providerPayloadFailure(
        input.expectedHeadSha === undefined
          ? `GitLab landing returned HTTP ${response.status}`
          : `GitLab landing returned HTTP ${response.status} for expected head ${input.expectedHeadSha}${
              isRecord(response.body) && typeof response.body.sha === "string"
                ? `; the provider reports the head ${response.body.sha}`
                : ""
            }`,
        response.status,
      );
    },
    resolveDeliveryThread: async (input) => {
      const iid = numericEntity(input.deliveryRequest.entityId);
      if (iid === undefined) {
        return providerPayloadFailure("GitLab delivery-request identity is not numeric");
      }
      if (input.threadId.length === 0) {
        return providerPayloadFailure("GitLab discussion identity is empty");
      }
      // No per-client memory: every resolution attempt costs exactly one
      // provider request (NFR-7) and the WRITE'S OWN ANSWER decides. A
      // discussion the provider does not mark resolvable therefore comes back
      // without a resolvable note and is refused, whatever preceded it.
      const resolved = await send(
        "PUT",
        `/api/v4/projects/${project}/merge_requests/${encodeURIComponent(String(iid))}/discussions/${encodeURIComponent(input.threadId)}?resolved=true`,
      );
      if (!resolved.ok) return resolved;
      const thread = normalizeDiscussionThread(resolved.value);
      if (thread === undefined) {
        return providerPayloadFailure(
          `GitLab discussion ${input.threadId} is not a resolvable review thread: the provider answered without a resolvable note, so nothing was written as resolved`,
        );
      }
      if (thread.threadId !== input.threadId) {
        return providerPayloadFailure(
          `GitLab answered discussion ${thread.threadId} for the requested discussion ${input.threadId}`,
        );
      }
      if (!thread.resolved) {
        return providerPayloadFailure(
          `GitLab discussion ${thread.threadId} was not observed resolved`,
        );
      }
      return { ok: true, value: thread };
    },
    archiveTag,
    listLandedRequestsSince,
  };
};
