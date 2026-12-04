/**
 * `@delivery-os/adapters/gitlab` bounded failure-log excerpt (GH-337 F-6).
 *
 * One bounded, adapter-local read outside the closed operation set: a faithful
 * byte prefix of the provider's job trace, an explicit truncation flag as the
 * sole truncation authority, and the returned byte length. The cap is one fixed
 * constant with no caller-tunable override, the read performs one request with
 * no pagination and no retry, and nothing is persisted, rendered, or captured in
 * the conformance artifact by the adapter.
 */
import {
  CLOSEOUT_OPERATION_TIMEOUT_MS,
  type CredentialPort,
  type ExternalSystemInstance,
} from "@delivery-os/core/contracts";
import type {
  ProviderReadResult,
  ProviderRequest,
  ProviderTransport,
} from "../io/provider-transport.js";
import { providerNotFoundFailure, providerPayloadFailure } from "../io/provider-transport.js";

/** The single fixed excerpt cap, in UTF-8 bytes; never caller-tunable. */
export const GITLAB_LOG_EXCERPT_MAX_BYTES = 8192;

/** Construction input for the excerpt reader; there is no per-read cap option. */
export type GitLabLogExcerptOptions = {
  readonly instance: ExternalSystemInstance;
  readonly credentials: CredentialPort;
  /** The declared repository path this instance addresses (the GitLab project path). */
  readonly repositoryPath: string;
  readonly transport: ProviderTransport;
  readonly timeoutMs?: number;
};

/** The closed excerpt shape; the reference's shape, not a second one. */
export type GitLabLogExcerpt = {
  readonly jobId: string;
  /** A faithful byte prefix; never re-encoded, trimmed, or re-ordered. */
  readonly excerpt: string;
  /** The sole truncation authority. */
  readonly truncated: boolean;
  /** The returned bytes (always equal to `Buffer.byteLength(excerpt)`). */
  readonly byteLength: number;
};

/** The one declared read; no archive, pagination, tail, or retry surface exists. */
export type GitLabLogExcerptReader = {
  readonly readLogExcerpt: (jobId: string) => Promise<ProviderReadResult<GitLabLogExcerpt>>;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * The 2xx body as log text. Both production transports hand a `text/plain`
 * request its body as the RAW TEXT STRING — never JSON-parsed — so a trace whose
 * whole text is one JSON value is still the trace's exact bytes and a successful
 * text response is never a payload failure. The JSON envelope (`{ "text":
 * string }`) is still accepted, but only an INJECTED transport can deliver it
 * now: no production GitLab transport parses a text-declared body. An ABSENT
 * body — the value both production transports produce for an empty response — is
 * the observed empty trace, never a malformation.
 */
const logTextOf = (body: unknown): string | undefined => {
  if (body === undefined) return "";
  if (typeof body === "string") return body;
  if (isRecord(body) && typeof body.text === "string") return body.text;
  return undefined;
};

/** Bound one text value into the closed excerpt shape without splitting a character. */
export const boundGitLabLogExcerpt = (jobId: string, text: string): GitLabLogExcerpt => {
  const bytes = Buffer.from(text, "utf8");
  if (bytes.byteLength <= GITLAB_LOG_EXCERPT_MAX_BYTES) {
    return { jobId, excerpt: text, truncated: false, byteLength: bytes.byteLength };
  }
  let end = GITLAB_LOG_EXCERPT_MAX_BYTES;
  // 0b10xxxxxx is a UTF-8 continuation byte: a sequence started before the cap.
  while (end > 0) {
    const byte = bytes.at(end);
    if (byte === undefined || (byte & 0xc0) !== 0x80) break;
    end -= 1;
  }
  const slice = bytes.subarray(0, end);
  return {
    jobId,
    excerpt: slice.toString("utf8"),
    truncated: true,
    byteLength: slice.byteLength,
  };
};

/** Build the one-read, fixed-cap excerpt reader. */
export const createGitLabLogExcerptReader = (
  options: GitLabLogExcerptOptions,
): GitLabLogExcerptReader => {
  const baseUrl = options.instance.baseUrl.replace(/\/+$/, "");
  const repository = encodeURIComponent(options.repositoryPath);
  const timeoutMs = options.timeoutMs ?? CLOSEOUT_OPERATION_TIMEOUT_MS;

  const authorizedHeaders = (): ProviderReadResult<Readonly<Record<string, string>>> => {
    const auth = options.instance.authMethod;
    if (auth.mechanism === "anonymous") {
      return { ok: true, value: { Accept: "text/plain" } };
    }
    const resolution = options.credentials.resolve(auth.reference);
    if (!resolution.ok) return resolution;
    return {
      ok: true,
      value: { Accept: "text/plain", Authorization: `Bearer ${resolution.material.value}` },
    };
  };

  return {
    readLogExcerpt: async (jobId) => {
      const headers = authorizedHeaders();
      if (!headers.ok) return headers;
      const request: ProviderRequest = {
        url: `${baseUrl}/api/v4/projects/${repository}/jobs/${encodeURIComponent(jobId)}/trace`,
        method: "GET",
        headers: headers.value,
        timeoutMs,
      };
      try {
        const response = await options.transport.send(request);
        if (response.status === 404) {
          return providerNotFoundFailure("GitLab job trace was not found", 404);
        }
        if (response.status < 200 || response.status >= 300) {
          return providerPayloadFailure(`GitLab returned HTTP ${response.status}`, response.status);
        }
        const text = logTextOf(response.body);
        if (text === undefined) {
          return providerPayloadFailure("GitLab job trace has no text", response.status);
        }
        return { ok: true, value: boundGitLabLogExcerpt(jobId, text) };
      } catch (error: unknown) {
        const name = error instanceof Error ? error.name : "unknown error";
        return providerPayloadFailure(`GitLab request failed (${name})`);
      }
    },
  };
};
