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
  CLOSEOUT_OPERATION_TIMEOUT_MS,
  type CredentialPort,
  type DeliveryRequest,
  type DeliveryThread,
  type ExternalSystemInstance,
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
import { providerPayloadFailure } from "../io/provider-transport.js";
import {
  GITLAB_DRAFT_TITLE_PREFIX,
  type GitLabNormalizationOptions,
  normalizeDiscussionThread,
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
};

/**
 * The delivered native-`fetch` transport, exported additively (TDR-0085) so
 * composition can choose it explicitly when the CLI transport is not selected,
 * and so an embedder can construct it without ambient state. A body is JSON
 * when it parses and otherwise the exact text it was, because the job-trace
 * surface yields text.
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
    if (text.trim().length === 0) return { status: response.status, body: undefined };
    try {
      const body: unknown = JSON.parse(text);
      return { status: response.status, body };
    } catch {
      return { status: response.status, body: text };
    }
  },
});

const trimBaseUrl = (baseUrl: string): string => baseUrl.replace(/\/+$/, "");

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isSuccess = (status: number): boolean => status >= 200 && status < 300;

/** The documented "already merged" refusal prose; never a success signal itself. */
const ALREADY_MERGED = /already\s+merged/iu;

const firstMessage = (body: unknown): string | undefined => {
  if (typeof body === "string") return body;
  if (!isRecord(body)) return undefined;
  const message = body.message;
  if (typeof message === "string") return message;
  if (Array.isArray(message)) {
    const joined = message.filter((entry): entry is string => typeof entry === "string").join(" ");
    return joined.length === 0 ? undefined : joined;
  }
  return undefined;
};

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

  const get = async (path: string): Promise<ProviderReadResult<unknown>> => {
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
      if (response.status < 200 || response.status >= 300) {
        return providerPayloadFailure(`GitLab returned HTTP ${response.status}`);
      }
      return { ok: true, value: response.body };
    } catch (error: unknown) {
      const name = error instanceof Error ? error.name : "unknown error";
      return providerPayloadFailure(`GitLab request failed (${name})`);
    }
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

  return {
    readDeliveryRequest: async (mergeRequestIid) => {
      const response = await get(
        `/api/v4/projects/${project}/merge_requests/${encodeURIComponent(String(mergeRequestIid))}`,
      );
      if (!response.ok) return response;
      return normalizeMergeRequest(response.value, context);
    },
    readPipelineRun: async (commitSha) => {
      const response = await get(
        `/api/v4/projects/${project}/pipelines?sha=${encodeURIComponent(commitSha)}`,
      );
      if (!response.ok) return response;
      return normalizePipelines(response.value, context, commitSha);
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
        if (!readBack.ok || !isRecord(readBack.value) || readBack.value.state !== "merged") {
          return providerPayloadFailure("GitLab landing read-back did not observe merged truth");
        }
        const sha = commitIdentityOf(readBack.value);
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
      if (
        (response.status === 405 || response.status === 406 || response.status === 409) &&
        ALREADY_MERGED.test(firstMessage(response.body) ?? "")
      ) {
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
      const resolved = await send(
        "PUT",
        `/api/v4/projects/${project}/merge_requests/${encodeURIComponent(String(iid))}/discussions/${encodeURIComponent(input.threadId)}?resolved=true`,
      );
      if (!resolved.ok) return resolved;
      const thread = normalizeDiscussionThread(resolved.value);
      if (thread === undefined) {
        return providerPayloadFailure(
          `GitLab discussion ${input.threadId} answered without a resolvable thread`,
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
  };
};
