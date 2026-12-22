/**
 * The Jira MCP transport: one `ProviderTransport` over a fixed-argv, no-shell
 * MCP stdio JSON-RPC child invocation (GH-336 DEC-02).
 *
 * The external `uvx mcp-atlassian` child is used strictly as an MCP server:
 * one shaped `ProviderRequest` is mapped onto one declared `tools/call`, the
 * child environment is built only from injected data plus CredentialPort
 * material, and a tool error, JSON-RPC error, child failure or malformed result
 * throws so the client returns a status-less `provider.payload.invalid`. There
 * is no shell, no ambient environment, no retry, and no per-request failover.
 *
 * Runtime APIs (the one bounded fixed-argv MCP child invocation) are admitted
 * for this file by the exact `^packages/adapters/src/jira/` runtime-API
 * confinement entry (ADR-0005 C-2).
 */
import { execFile } from "node:child_process";
import { tmpdir } from "node:os";
import { isAbsolute } from "node:path";
import {
  CLOSEOUT_OPERATION_TIMEOUT_MS,
  type CredentialPort,
  type ExternalSystemInstance,
} from "@delivery-os/core/contracts";
import type {
  ProviderRequest,
  ProviderResponse,
  ProviderTransport,
} from "../io/provider-transport.js";

/** The closed set of probe refusal codes (DEC-02); adapter-local, never error-table rows. */
export const JIRA_MCP_REFUSAL_CODES = [
  "provider.mcp.unavailable",
  "provider.mcp.version-unsupported",
  "provider.mcp.capability-unsupported",
] as const;

/** One MCP probe refusal code. */
export type JiraMcpRefusalCode = (typeof JIRA_MCP_REFUSAL_CODES)[number];

/** The bounded probe result: success with a version, or one closed code. */
export type JiraMcpProbeResult =
  | { readonly ok: true; readonly version: string }
  | { readonly ok: false; readonly code: JiraMcpRefusalCode };

/** One child-runner result; a non-zero exit is data, not a throw. */
export type JiraChildRunnerResult = {
  readonly stdout: string;
  readonly stderr: string;
  readonly status: number;
  readonly timedOut: boolean;
  /**
   * Set when the runtime stopped the child because its output exceeded the
   * declared buffer. The runtime reports a string `code`, no `killed` flag and
   * a truncated stdout, so this fact can never be inferred from the bytes.
   */
  readonly outputExceeded?: boolean;
};

/**
 * The injectable fixed-argv child seam. Production defaults to `execFile`;
 * every test injects a recording runner so the mock tier spawns nothing.
 */
export type JiraChildRunner = (
  file: string,
  args: readonly string[],
  options: {
    readonly timeout: number;
    readonly killSignal: "SIGKILL";
    readonly env: Readonly<Record<string, string>>;
    readonly maxBuffer: number;
    readonly input?: string;
  },
) => Promise<JiraChildRunnerResult>;

/** The ONE declared MCP protocol version passed in `initialize`. */
export const JIRA_MCP_PROTOCOL_VERSION = "2024-11-05" as const;

/** The default external MCP server command and fixed argv (`uvx mcp-atlassian`). */
export const JIRA_MCP_SERVER_COMMAND = "uvx" as const;
export const JIRA_MCP_SERVER_ARGS = ["mcp-atlassian"] as const;

/**
 * The declared six-operation tool map: the client's Jira REST requests mapped
 * onto external MCP tool names (issue read, search, issue update, transitions
 * read, transition apply, add comment).
 */
export const JIRA_MCP_TOOL_MAP = {
  readIssue: "jira_get_issue",
  searchIssues: "jira_search",
  updateIssue: "jira_update_issue",
  readTransitions: "jira_get_transitions",
  applyTransition: "jira_transition_issue",
  addComment: "jira_add_comment",
} as const;

/** The closed composition policy set (DEC-02). */
export const JIRA_TRANSPORT_POLICIES = ["prefer-mcp", "api-only"] as const;

/** The closed composition policy (DEC-02). */
export type JiraTransportPolicy = (typeof JIRA_TRANSPORT_POLICIES)[number];

/**
 * The composition-edge transport selection (DEC-02).
 *
 * `degradation` is present exactly when the policy is `prefer-mcp` and the MCP
 * server was not selected; its `code` is the probe refusal code.
 */
export type JiraTransportSelection = {
  readonly policy: JiraTransportPolicy;
  readonly selected: "mcp" | "api";
  readonly degradation?: { readonly code: JiraMcpRefusalCode };
};

/** Construction input for the MCP transport (and the bounded probe). */
export type JiraMcpTransportOptions = {
  /** The injected child runner; production defaults to a bounded `execFile`. */
  readonly runner?: JiraChildRunner;
  /** The composition's injected environment; it supplies `PATH` and `JIRA_USER`. */
  readonly environment: Readonly<Record<string, string | undefined>>;
  /** The declared instance: `baseUrl` becomes `JIRA_URL`. */
  readonly instance: ExternalSystemInstance;
  /** The credential port whose resolved material becomes `JIRA_API_TOKEN`. */
  readonly credentials: CredentialPort;
  readonly timeoutMs?: number;
  readonly maxResponseBytes?: number;
};

const JIRA_MCP_MAX_OUTPUT_BYTES = 1024 * 1024;
const JIRA_MCP_OUTPUT_BOUND_ERROR_CODE = "ERR_CHILD_PROCESS_STDIO_MAXBUFFER" as const;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isOutputBoundExceeded = (error: unknown): boolean =>
  typeof error === "object" &&
  error !== null &&
  (error as { readonly code?: unknown }).code === JIRA_MCP_OUTPUT_BOUND_ERROR_CODE;

/** The ONE mapping from a settled child process to a runner result. */
const classifyChildOutcome = (input: {
  readonly error: unknown;
  readonly stdout: string;
  readonly stderr: string;
}): JiraChildRunnerResult => {
  const error = input.error;
  const numericCode =
    typeof (error as { readonly code?: unknown } | null)?.code === "number"
      ? (error as { readonly code: number }).code
      : undefined;
  return {
    stdout: input.stdout,
    stderr: input.stderr,
    status: error === null || error === undefined ? 0 : (numericCode ?? 1),
    timedOut: error !== null && (error as { readonly killed?: boolean } | null)?.killed === true,
    ...(isOutputBoundExceeded(error) ? { outputExceeded: true } : {}),
  };
};

/** The bounded `execFile` production default; a non-zero exit is data, not a throw. */
const execFileRunner: JiraChildRunner = (file, args, options) =>
  new Promise((resolve) => {
    const child = execFile(
      file,
      [...args],
      {
        timeout: options.timeout,
        killSignal: options.killSignal,
        env: { ...options.env },
        maxBuffer: options.maxBuffer,
        encoding: "utf8",
      },
      (error, stdout, stderr) => {
        resolve(classifyChildOutcome({ error, stdout, stderr }));
      },
    );
    if (options.input !== undefined) child.stdin?.end(options.input);
  });

/** The isolated base directory: absolute in every case. */
const absoluteTempDirectory = (
  environment: Readonly<Record<string, string | undefined>>,
): string => {
  const temporary = environment.TMPDIR;
  if (temporary !== undefined && temporary.length > 0 && isAbsolute(temporary)) {
    return temporary.replace(/\/+$/u, "");
  }
  return tmpdir().replace(/\/+$/u, "");
};

/**
 * Build the child environment from injected data only (DEC-02).
 *
 * Only the declared variables are emitted: `PATH` and the absolute `TMPDIR`
 * from the injected environment, `JIRA_URL` from the declared instance
 * `baseUrl`, `JIRA_USERNAME` from injected `JIRA_USER`, and `JIRA_API_TOKEN`
 * from the CredentialPort material. The ambient environment is never read.
 */
const environmentFor = (input: {
  readonly environment: Readonly<Record<string, string | undefined>>;
  readonly instance: ExternalSystemInstance;
  readonly credential?: string;
}): Readonly<Record<string, string>> => {
  const environment: Record<string, string> = {
    PATH: input.environment.PATH ?? "",
    TMPDIR: absoluteTempDirectory(input.environment),
    JIRA_URL: input.instance.baseUrl.replace(/\/+$/u, ""),
  };
  const username = input.environment.JIRA_USER;
  if (username !== undefined && username.length > 0) environment.JIRA_USERNAME = username;
  if (input.credential !== undefined) environment["JIRA_API_TOKEN"] = input.credential;
  return environment;
};

/** Resolve credential material through the injected CredentialPort. */
const resolvedCredential = (
  instance: ExternalSystemInstance,
  credentials: CredentialPort,
): { readonly ok: true; readonly credential?: string } | { readonly ok: false } => {
  const auth = instance.authMethod;
  if (auth.mechanism === "anonymous") return { ok: true };
  const resolution = credentials.resolve(auth.reference);
  if (!resolution.ok) return { ok: false };
  return { ok: true, credential: resolution.material.value };
};

/** Extract credential material the client already placed on the request. */
const credentialOfRequest = (headers: Readonly<Record<string, string>>): string | undefined => {
  for (const [name, value] of Object.entries(headers)) {
    if (name.toLowerCase() !== "authorization") continue;
    const match = /^Bearer\s+(\S+)$/u.exec(value.trim());
    if (match?.[1] !== undefined) return match[1];
  }
  return undefined;
};

/** The token for one request: the client's resolved material, else the port. */
const tokenForRequest = (
  request: ProviderRequest,
  options: JiraMcpTransportOptions,
): string | undefined => {
  const fromHeader = credentialOfRequest(request.headers);
  if (fromHeader !== undefined) return fromHeader;
  const resolved = resolvedCredential(options.instance, options.credentials);
  if (!resolved.ok) throw new Error("Jira MCP credential unavailable");
  return resolved.credential;
};

type JsonRpcFrame = Record<string, unknown>;

const initializeFrame = (id: number): JsonRpcFrame => ({
  jsonrpc: "2.0",
  id,
  method: "initialize",
  params: {
    protocolVersion: JIRA_MCP_PROTOCOL_VERSION,
    capabilities: {},
    clientInfo: { name: "jaiship-jira-mcp", version: "0.0.0" },
  },
});

const initializedNotification = (): JsonRpcFrame => ({
  jsonrpc: "2.0",
  method: "notifications/initialized",
});

/** Parse newline-delimited JSON-RPC stdout frames by id; malformed output throws. */
const parseFrames = (stdout: string): Map<string, JsonRpcFrame> => {
  const frames = new Map<string, JsonRpcFrame>();
  for (const raw of stdout.split(/\r?\n/u)) {
    const line = raw.trim();
    if (line.length === 0) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(line) as unknown;
    } catch {
      throw new Error("Jira MCP output is not JSON-RPC");
    }
    if (!isRecord(parsed)) throw new Error("Jira MCP frame is not an object");
    const id = parsed.id;
    if (typeof id === "number" || typeof id === "string") frames.set(String(id), parsed);
  }
  return frames;
};

/** Run one bounded child invocation over the given frames. */
const runFrames = async (
  runner: JiraChildRunner,
  options: {
    readonly timeout: number;
    readonly env: Readonly<Record<string, string>>;
    readonly maxBuffer: number;
  },
  frames: readonly JsonRpcFrame[],
): Promise<Map<string, JsonRpcFrame>> => {
  let result: JiraChildRunnerResult;
  try {
    result = await runner(JIRA_MCP_SERVER_COMMAND, [...JIRA_MCP_SERVER_ARGS], {
      timeout: options.timeout,
      killSignal: "SIGKILL",
      env: options.env,
      maxBuffer: options.maxBuffer,
      input: `${frames.map((frame) => JSON.stringify(frame)).join("\n")}\n`,
    });
  } catch {
    throw new Error("Jira MCP invocation failed");
  }
  if (result.timedOut) throw new Error("Jira MCP invocation timed out");
  if (result.outputExceeded === true) {
    throw new Error("Jira MCP response exceeded the declared output bound");
  }
  if (result.status !== 0) throw new Error("Jira MCP invocation exited non-zero");
  return parseFrames(result.stdout);
};

/** A response frame's result record, or undefined for a JSON-RPC error/absence. */
const responseResult = (frame: JsonRpcFrame | undefined): Record<string, unknown> | undefined => {
  if (frame === undefined) return undefined;
  if (frame.error !== undefined && frame.error !== null) return undefined;
  return isRecord(frame.result) ? frame.result : undefined;
};

type JiraToolCall = { readonly name: string; readonly arguments: Record<string, unknown> };

const parsedBody = (body: string | undefined): unknown => {
  if (body === undefined) return undefined;
  try {
    return JSON.parse(body) as unknown;
  } catch {
    throw new Error("Jira MCP request body is not JSON");
  }
};

/** Map one shaped Jira REST request onto the declared MCP tool call. */
const toolCallFor = (request: ProviderRequest): JiraToolCall => {
  let url: URL;
  try {
    url = new URL(request.url);
  } catch {
    throw new Error("Jira MCP request URL is malformed");
  }
  const path = url.pathname.replace(/\/+$/u, "");
  if (/\/rest\/api\/[23]\/search$/u.test(path)) {
    if (request.method !== "GET") throw new Error("Jira MCP transport does not map request");
    const jql = url.searchParams.get("jql") ?? "";
    const rawLimit = url.searchParams.get("maxResults");
    const limit = rawLimit === null || rawLimit.length === 0 ? undefined : Number(rawLimit);
    return {
      name: JIRA_MCP_TOOL_MAP.searchIssues,
      arguments: {
        jql,
        ...(limit !== undefined && Number.isFinite(limit) ? { limit } : {}),
      },
    };
  }
  const issueMatch = /\/rest\/api\/[23]\/issue\/([^/]+)(?:\/(transitions|comment))?$/u.exec(path);
  if (issueMatch?.[1] === undefined) throw new Error("Jira MCP transport does not map request");
  const issueKey = decodeURIComponent(issueMatch[1]);
  const resource = issueMatch[2];
  if (resource === "transitions") {
    if (request.method === "GET") {
      return {
        name: JIRA_MCP_TOOL_MAP.readTransitions,
        arguments: { issue_key: issueKey },
      };
    }
    if (request.method === "POST") {
      const body = parsedBody(request.body);
      const transition = isRecord(body) && isRecord(body.transition) ? body.transition : undefined;
      const id =
        transition !== undefined && typeof transition.id === "string" ? transition.id : undefined;
      if (id === undefined) throw new Error("Jira MCP transition request has no transition id");
      return {
        name: JIRA_MCP_TOOL_MAP.applyTransition,
        arguments: { issue_key: issueKey, transition_id: id },
      };
    }
    throw new Error("Jira MCP transport does not map request");
  }
  if (resource === "comment") {
    if (request.method !== "POST") throw new Error("Jira MCP transport does not map request");
    const body = parsedBody(request.body);
    const commentBody = isRecord(body) && typeof body.body === "string" ? body.body : undefined;
    if (commentBody === undefined) throw new Error("Jira MCP comment request has no body");
    return {
      name: JIRA_MCP_TOOL_MAP.addComment,
      arguments: { issue_key: issueKey, body: commentBody },
    };
  }
  if (request.method === "GET") {
    return { name: JIRA_MCP_TOOL_MAP.readIssue, arguments: { issue_key: issueKey } };
  }
  if (request.method === "PUT") {
    const body = parsedBody(request.body);
    const fields = isRecord(body) && isRecord(body.fields) ? body.fields : {};
    return {
      name: JIRA_MCP_TOOL_MAP.updateIssue,
      arguments: { issue_key: issueKey, fields },
    };
  }
  throw new Error("Jira MCP transport does not map request");
};

/** Extract the JSON tool payload from an MCP result; malformed results throw. */
const extractResultBody = (result: Record<string, unknown>): unknown => {
  if (result.structuredContent !== undefined && result.structuredContent !== null) {
    return result.structuredContent;
  }
  const content = result.content;
  if (!Array.isArray(content) || content.length === 0) return undefined;
  const firstText = content.find(
    (entry): entry is { readonly text: string } =>
      isRecord(entry) && typeof entry.text === "string",
  );
  if (firstText === undefined) throw new Error("Jira MCP tool result has no text content");
  if (firstText.text.trim().length === 0) return undefined;
  try {
    return JSON.parse(firstText.text) as unknown;
  } catch {
    throw new Error("Jira MCP tool result is not JSON");
  }
};

/** Build the MCP transport over an injected child runner. */
export const createJiraMcpTransport = (options: JiraMcpTransportOptions): ProviderTransport => {
  const runner = options.runner ?? execFileRunner;
  const maxBuffer = options.maxResponseBytes ?? JIRA_MCP_MAX_OUTPUT_BYTES;
  return {
    send: async (request: ProviderRequest): Promise<ProviderResponse> => {
      const toolCall = toolCallFor(request);
      const credential = tokenForRequest(request, options);
      const responses = await runFrames(
        runner,
        {
          timeout: options.timeoutMs ?? request.timeoutMs ?? CLOSEOUT_OPERATION_TIMEOUT_MS,
          env: environmentFor({
            environment: options.environment,
            instance: options.instance,
            ...(credential === undefined ? {} : { credential }),
          }),
          maxBuffer,
        },
        [
          initializeFrame(1),
          initializedNotification(),
          {
            jsonrpc: "2.0",
            id: 2,
            method: "tools/call",
            params: { name: toolCall.name, arguments: toolCall.arguments },
          },
        ],
      );
      const initResult = responseResult(responses.get("1"));
      if (initResult === undefined || initResult.protocolVersion !== JIRA_MCP_PROTOCOL_VERSION) {
        throw new Error("Jira MCP initialize failed");
      }
      const callFrame = responses.get("2");
      if (
        callFrame === undefined ||
        (callFrame.error !== undefined && callFrame.error !== null) ||
        !isRecord(callFrame.result)
      ) {
        throw new Error("Jira MCP tool call failed");
      }
      if (callFrame.result.isError === true) {
        throw new Error("Jira MCP tool returned an error");
      }
      return { status: 200, body: extractResultBody(callFrame.result) };
    },
  };
};

/**
 * Run one bounded probe child invocation: `initialize`, the initialized
 * notification, then `tools/list`. Every refusal maps onto one closed code.
 */
export const probeJiraMcp = async (input: JiraMcpTransportOptions): Promise<JiraMcpProbeResult> => {
  const resolved = resolvedCredential(input.instance, input.credentials);
  if (!resolved.ok) return { ok: false, code: "provider.mcp.unavailable" };
  const runner = input.runner ?? execFileRunner;
  let responses: Map<string, JsonRpcFrame>;
  try {
    responses = await runFrames(
      runner,
      {
        timeout: input.timeoutMs ?? CLOSEOUT_OPERATION_TIMEOUT_MS,
        env: environmentFor({
          environment: input.environment,
          instance: input.instance,
          ...(resolved.credential === undefined ? {} : { credential: resolved.credential }),
        }),
        maxBuffer: input.maxResponseBytes ?? JIRA_MCP_MAX_OUTPUT_BYTES,
      },
      [
        initializeFrame(1),
        initializedNotification(),
        { jsonrpc: "2.0", id: 2, method: "tools/list" },
      ],
    );
  } catch {
    return { ok: false, code: "provider.mcp.unavailable" };
  }
  const initResult = responseResult(responses.get("1"));
  if (initResult === undefined) return { ok: false, code: "provider.mcp.unavailable" };
  if (initResult.protocolVersion !== JIRA_MCP_PROTOCOL_VERSION) {
    return { ok: false, code: "provider.mcp.version-unsupported" };
  }
  const serverInfo = initResult.serverInfo;
  if (
    !isRecord(serverInfo) ||
    typeof serverInfo.version !== "string" ||
    serverInfo.version.length === 0
  ) {
    return { ok: false, code: "provider.mcp.unavailable" };
  }
  const listResult = responseResult(responses.get("2"));
  if (listResult === undefined || !Array.isArray(listResult.tools)) {
    return { ok: false, code: "provider.mcp.unavailable" };
  }
  const available = new Set<string>();
  for (const tool of listResult.tools) {
    if (isRecord(tool) && typeof tool.name === "string") available.add(tool.name);
  }
  for (const toolName of Object.values(JIRA_MCP_TOOL_MAP)) {
    if (!available.has(toolName)) {
      return { ok: false, code: "provider.mcp.capability-unsupported" };
    }
  }
  return { ok: true, version: serverInfo.version };
};

/**
 * The PURE, synchronous adapter selection resolver (DEC-02).
 *
 * The composition edge calls the async resolver in `packages/cli`; this
 * function takes the probe result as data so it stays synchronous.
 */
export const resolveJiraTransportSelection = (input: {
  readonly policy?: JiraTransportPolicy;
  readonly probe?: JiraMcpProbeResult;
}): JiraTransportSelection => {
  const policy = input.policy ?? "prefer-mcp";
  if (!JIRA_TRANSPORT_POLICIES.includes(policy)) {
    throw new TypeError(`Jira transport policy ${JSON.stringify(String(policy))} is not declared`);
  }
  if (policy === "api-only") return { policy: "api-only", selected: "api" };
  const probe = input.probe;
  if (probe !== undefined && probe.ok) return { policy: "prefer-mcp", selected: "mcp" };
  const code: JiraMcpRefusalCode =
    probe !== undefined && !probe.ok ? probe.code : "provider.mcp.unavailable";
  return { policy: "prefer-mcp", selected: "api", degradation: { code } };
};
