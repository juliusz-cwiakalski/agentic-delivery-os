/**
 * The GitLab CLI transport: one `ProviderTransport` over `glab api` (GH-337
 * F-2, DM-2, DM-3; TDR-0085).
 *
 * The vendor CLI is used strictly as an authenticated API caller: an
 * already-shaped `ProviderRequest` is mapped onto one fixed argv array, the
 * child environment is constructed entirely from injected data, and the FIRST
 * `-i` status block is authoritative. There is no shell, no pagination, no
 * output transform, no retry, and no per-request failover.
 *
 * The CLI host is a declared identity, never a request-URL derivation: `glab
 * api --hostname` takes the host identity, so the mapped value is REQUIRED
 * construction data. `GITLAB_HOST` carries the same value, because the pinned
 * binary sends `GITLAB_TOKEN` to its default host unless told otherwise.
 *
 * Runtime APIs (a bounded fixed-argv `glab` invocation) are admitted for this
 * file by the exact `^packages/adapters/src/gitlab/` runtime-API confinement
 * entry (ADR-0005 C-2), whose comment names this one bounded, no-shell child
 * invocation. No ambient environment is read.
 */
import { execFile } from "node:child_process";
import { tmpdir } from "node:os";
import { isAbsolute } from "node:path";
import { type AdapterOperation, CLOSEOUT_OPERATION_TIMEOUT_MS } from "@delivery-os/core/contracts";
import type {
  ProviderRequest,
  ProviderResponse,
  ProviderTransport,
} from "../io/provider-transport.js";

/** The closed set of probe refusal codes (DM-3); adapter-local, never error-table rows. */
export const GITLAB_CLI_REFUSAL_CODES = [
  "provider.cli.unavailable",
  "provider.cli.version-unsupported",
  "provider.cli.capability-unsupported",
] as const;

/** One probe refusal code. */
export type GitlabCliRefusalCode = (typeof GITLAB_CLI_REFUSAL_CODES)[number];

/** The bounded probe result: success with a version, or one closed code. */
export type GitlabCliProbeResult =
  | { readonly ok: true; readonly version: string }
  | { readonly ok: false; readonly code: GitlabCliRefusalCode };

/** One child-runner result; a non-zero exit is data, not a throw. */
export type GitlabChildRunnerResult = {
  readonly stdout: string;
  readonly stderr: string;
  readonly status: number;
  readonly timedOut: boolean;
};

/**
 * The injectable fixed-argv child seam. Production defaults to `execFile`;
 * every test injects a recording runner so the mock tier spawns nothing.
 */
export type GitlabChildRunner = (
  file: string,
  args: readonly string[],
  options: {
    readonly timeout: number;
    readonly killSignal: "SIGKILL";
    readonly env: Readonly<Record<string, string>>;
    readonly maxBuffer: number;
    readonly input?: string;
  },
) => Promise<GitlabChildRunnerResult>;

/** One per-operation transport declaration (DM-2). */
export type GitlabTransportPreference = {
  readonly preferred: "glab";
  readonly fallback: "api";
};

/**
 * The declared transport matrix (DM-2, AC-F2-1).
 *
 * Uniform by design: `glab api` is transport-level, so every closed operation
 * declares the same preferred/fallback pair. Five rows describe declared gaps,
 * so this is a transport declaration and never a capability claim.
 */
export const GITLAB_TRANSPORT_MATRIX: Readonly<
  Record<AdapterOperation, GitlabTransportPreference>
> = {
  "read-work-item": { preferred: "glab", fallback: "api" },
  "write-work-item": { preferred: "glab", fallback: "api" },
  "transition-work-item": { preferred: "glab", fallback: "api" },
  "read-delivery-request": { preferred: "glab", fallback: "api" },
  "write-delivery-request": { preferred: "glab", fallback: "api" },
  "read-pipeline-run": { preferred: "glab", fallback: "api" },
  "write-comment": { preferred: "glab", fallback: "api" },
  "resolve-delivery-thread": { preferred: "glab", fallback: "api" },
  "merge-delivery-request": { preferred: "glab", fallback: "api" },
  "close-milestone": { preferred: "glab", fallback: "api" },
};

/** The closed composition policy set (DM-3). */
export const GITLAB_TRANSPORT_POLICIES = ["prefer-cli", "api-only"] as const;

/** The closed composition policy (DM-3). */
export type GitlabTransportPolicy = (typeof GITLAB_TRANSPORT_POLICIES)[number];

/**
 * The composition-edge transport selection (DM-3).
 *
 * `degradation` is present exactly when the policy is `prefer-cli` and the CLI
 * was not selected; its `code` is the probe refusal code.
 */
export type GitlabTransportSelection = {
  readonly policy: GitlabTransportPolicy;
  readonly selected: "glab" | "api";
  readonly degradation?: { readonly code: GitlabCliRefusalCode };
};

/** Construction input for the CLI transport. */
export type GitlabCliTransportOptions = {
  /** The injected child runner; production defaults to a bounded `execFile`. */
  readonly runner?: GitlabChildRunner;
  /** The composition's injected environment; it supplies `PATH`, nothing else ambient. */
  readonly environment: Readonly<Record<string, string | undefined>>;
  /**
   * The declared `glab api --hostname` identity. Required: the transport can
   * never re-derive a host from a request URL.
   */
  readonly hostname: string;
  readonly timeoutMs?: number;
  readonly maxResponseBytes?: number;
};

/** The declared CLI version window; a version outside it is refused at the probe. */
export const GITLAB_CLI_VERSION_WINDOW = { minimum: "1.30.0", maximum: "1.99.99" } as const;

/** The declared bounded output buffer for one CLI invocation. */
export const GITLAB_CLI_MAX_OUTPUT_BYTES = 1024 * 1024;

/** The API root `glab api` already addresses; a shaped path is served relative to it. */
const API_ROOT = "api/v4";

/** The probe's declared argv: one bounded version invocation. */
const PROBE_ARGV = ["--version"] as const;

/** The bounded `execFile` production default; a non-zero exit is data, not a throw. */
const execFileRunner: GitlabChildRunner = (file, args, options) =>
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
        const status =
          error === null
            ? 0
            : typeof (error as { readonly code?: unknown }).code === "number"
              ? (error as { readonly code: number }).code
              : 1;
        resolve({
          stdout,
          stderr,
          status,
          timedOut: error !== null && (error as { readonly killed?: boolean }).killed === true,
        });
      },
    );
    if (options.input !== undefined) child.stdin?.end(options.input);
  });

const VERSION_PATTERN = /\bglab version (\d+)\.(\d+)\.(\d+)/u;

const parseVersion = (text: string): readonly [number, number, number] | undefined => {
  const match = VERSION_PATTERN.exec(text);
  if (match === null) return undefined;
  const [, major, minor, patch] = match;
  if (major === undefined || minor === undefined || patch === undefined) return undefined;
  return [Number(major), Number(minor), Number(patch)];
};

const compareVersions = (
  left: readonly [number, number, number],
  right: readonly [number, number, number],
): number => {
  for (const index of [0, 1, 2] as const) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
};

const DECLARED_MINIMUM = parseVersion(`glab version ${GITLAB_CLI_VERSION_WINDOW.minimum}`) ?? [
  1, 30, 0,
];
const DECLARED_MAXIMUM = parseVersion(`glab version ${GITLAB_CLI_VERSION_WINDOW.maximum}`) ?? [
  1, 99, 99,
];

/** The three isolated directories the child environment points at (C-3). */
const ISOLATED_CONFIG_NAME = "jaiship-glab-config";
const ISOLATED_STATE_NAME = "jaiship-glab-state";
const ISOLATED_CACHE_NAME = "jaiship-glab-cache";

/**
 * The isolated base directory: absolute in every case.
 *
 * The injected `TMPDIR` is used when it is absolute; otherwise the operating
 * system temporary directory answers. A relative value is never constructed, so
 * no child path is ever derived from the caller's working directory.
 */
const isolatedBase = (environment: Readonly<Record<string, string | undefined>>): string => {
  const temporary = environment.TMPDIR;
  if (temporary !== undefined && temporary.length > 0 && isAbsolute(temporary)) {
    return temporary.replace(/\/+$/u, "");
  }
  return tmpdir().replace(/\/+$/u, "");
};

/**
 * The isolated CLI configuration directory, derived from injected data only.
 *
 * `glab` reads its own host configuration and stored login unless redirected, so
 * an isolated directory keeps a declared credential from silently acting as an
 * operator's stored account. The value is always absolute and never the
 * operator's home configuration.
 */
export const resolveGitlabCliConfigDirectory = (
  environment: Readonly<Record<string, string | undefined>>,
): string => `${isolatedBase(environment)}/${ISOLATED_CONFIG_NAME}`;

/** Extract the credential material the client already placed on the request. */
const credentialOf = (headers: Readonly<Record<string, string>>): string | undefined => {
  for (const [name, value] of Object.entries(headers)) {
    if (name.toLowerCase() !== "authorization") continue;
    const match = /^Bearer\s+(\S+)$/u.exec(value.trim());
    if (match?.[1] !== undefined) return match[1];
  }
  return undefined;
};

/**
 * Build the child environment from injected data only (NFR-3, C-3).
 *
 * Every path-valued variable is absolute and isolated under the injected base:
 * `GLAB_CONFIG_DIR` and the XDG roots share that base, so `glab` cannot fall
 * back to an operator's stored login. `HOME` is not forwarded. `GITLAB_HOST`
 * carries the declared host identity so `GITLAB_TOKEN` is sent to it rather than
 * to the binary's default host.
 */
const environmentFor = (input: {
  readonly environment: Readonly<Record<string, string | undefined>>;
  readonly hostname: string;
  readonly token?: string;
}): Readonly<Record<string, string>> => {
  const base = isolatedBase(input.environment);
  return {
    PATH: input.environment.PATH ?? input.environment.Path ?? "",
    GITLAB_HOST: input.hostname,
    GLAB_CONFIG_DIR: `${base}/${ISOLATED_CONFIG_NAME}`,
    XDG_CONFIG_HOME: `${base}/${ISOLATED_CONFIG_NAME}`,
    XDG_STATE_HOME: `${base}/${ISOLATED_STATE_NAME}`,
    XDG_CACHE_HOME: `${base}/${ISOLATED_CACHE_NAME}`,
    GLAB_NO_PROMPT: "1",
    NO_COLOR: "1",
    ...(input.token === undefined ? {} : { GITLAB_TOKEN: input.token }),
  };
};

/**
 * The API-root-relative endpoint `glab api` addresses.
 *
 * The `/api/v4` prefix is removed EXACTLY ONCE from the shaped path and the
 * leading slash is dropped: the argument is never a `:`-placeholder form and a
 * doubled prefix is never silently corrected into a different resource.
 */
const endpointFor = (requestUrl: URL): string => {
  const shaped = `${requestUrl.pathname}${requestUrl.search}`.replace(/^\/+/u, "");
  const prefix = `${API_ROOT}/`;
  return shaped.startsWith(prefix) ? shaped.slice(prefix.length) : shaped;
};

/** Build the one fixed argv array for a request; no shell, no pagination. */
const argvFor = (request: ProviderRequest, hostname: string): readonly string[] => {
  const endpoint = endpointFor(new URL(request.url));
  const headers = Object.entries(request.headers)
    .filter(([name]) => name.toLowerCase() !== "authorization")
    .sort(([left], [right]) => left.localeCompare(right, "en"));
  const argv = ["api", endpoint, "--method", request.method, "--hostname", hostname, "-i"];
  for (const [name, value] of headers) argv.push("--header", `${name}: ${value}`);
  if (request.body !== undefined) argv.push("--input", "-");
  return argv;
};

const STATUS_LINE = /^HTTP\/[\d.]+\s+(\d{3})(?:\s|$)/u;

/**
 * Reconstruct `{ status, body }` from `-i` output.
 *
 * The FIRST status block is authoritative when it parses: the scan for a status
 * line stops at that block's pre-body region, so a body line shaped like
 * `HTTP/<ver> <code>` can never override the real status. A status block whose
 * body region begins with another status line is an intermediate response (a
 * proxy preamble or a redirect hop with no body) and the scan continues. The
 * body is JSON when it parses and otherwise the exact text it was, because the
 * job-trace surface yields text. An absent or unparsable status block is refused
 * rather than assumed to be 200 (RSK-2, C-6).
 */
const parseIncludedResponse = (stdout: string, boundBytes: number): ProviderResponse => {
  if (Buffer.byteLength(stdout, "utf8") > boundBytes) {
    throw new Error("GitLab CLI response exceeded the declared output bound");
  }
  const lines = stdout.split(/\r?\n/u);
  let status: number | undefined;
  let bodyStart = -1;
  let index = 0;
  while (index < lines.length) {
    const match = STATUS_LINE.exec(lines[index] ?? "");
    if (match?.[1] === undefined) {
      index += 1;
      continue;
    }
    // The header region ends at the first empty line after the status line.
    let terminator = index + 1;
    while (terminator < lines.length && (lines[terminator] ?? "").length > 0) terminator += 1;
    const afterTerminator = terminator + 1;
    const nextLine = afterTerminator < lines.length ? (lines[afterTerminator] ?? "") : undefined;
    if (nextLine !== undefined && STATUS_LINE.test(nextLine)) {
      index = afterTerminator;
      continue;
    }
    status = Number(match[1]);
    bodyStart = afterTerminator;
    break;
  }
  if (status === undefined) {
    throw new Error("GitLab CLI output has no parsable status block");
  }
  const bodyText = lines.slice(bodyStart).join("\n").trim();
  if (bodyText.length === 0) return { status, body: undefined };
  try {
    const body: unknown = JSON.parse(bodyText);
    return { status, body };
  } catch {
    return { status, body: bodyText };
  }
};

/** Build the CLI transport over an injected child runner. */
export const createGitlabCliTransport = (options: GitlabCliTransportOptions): ProviderTransport => {
  const runner = options.runner ?? execFileRunner;
  const timeoutMs = options.timeoutMs ?? CLOSEOUT_OPERATION_TIMEOUT_MS;
  const maxResponseBytes = options.maxResponseBytes ?? GITLAB_CLI_MAX_OUTPUT_BYTES;
  return {
    send: async (request: ProviderRequest): Promise<ProviderResponse> => {
      const token = credentialOf(request.headers);
      const argv = argvFor(request, options.hostname);
      let result: GitlabChildRunnerResult;
      try {
        result = await runner("glab", argv, {
          timeout: timeoutMs,
          killSignal: "SIGKILL",
          env: environmentFor({
            environment: options.environment,
            hostname: options.hostname,
            ...(token === undefined ? {} : { token }),
          }),
          maxBuffer: maxResponseBytes,
          ...(request.body === undefined ? {} : { input: request.body }),
        });
      } catch {
        // A rejected spawn is a classified transport failure with no status.
        throw new Error("GitLab CLI invocation failed");
      }
      if (result.timedOut) throw new Error("GitLab CLI invocation timed out");
      // The status block is authoritative whenever it parses, regardless of the
      // child's exit code; only a non-zero exit with no parsable block is a
      // status-less transport failure.
      return parseIncludedResponse(result.stdout, maxResponseBytes);
    },
  };
};

/** Run one bounded probe; the caller decides the policy and fallback. */
export const probeGitlabCli = async (input: {
  readonly runner?: GitlabChildRunner;
  readonly environment: Readonly<Record<string, string | undefined>>;
  readonly hostname: string;
  readonly timeoutMs?: number;
}): Promise<GitlabCliProbeResult> => {
  const runner = input.runner ?? execFileRunner;
  let result: GitlabChildRunnerResult;
  try {
    result = await runner("glab", [...PROBE_ARGV], {
      timeout: input.timeoutMs ?? CLOSEOUT_OPERATION_TIMEOUT_MS,
      killSignal: "SIGKILL",
      env: environmentFor({ environment: input.environment, hostname: input.hostname }),
      maxBuffer: GITLAB_CLI_MAX_OUTPUT_BYTES,
    });
  } catch {
    return { ok: false, code: "provider.cli.unavailable" };
  }
  if (result.timedOut || result.status !== 0) {
    return { ok: false, code: "provider.cli.unavailable" };
  }
  const version = parseVersion(result.stdout);
  if (version === undefined) {
    // The binary answered, but not with a version this transport can use: the
    // required capability cannot be established.
    return { ok: false, code: "provider.cli.capability-unsupported" };
  }
  if (
    compareVersions(version, DECLARED_MINIMUM) < 0 ||
    compareVersions(version, DECLARED_MAXIMUM) > 0
  ) {
    return { ok: false, code: "provider.cli.version-unsupported" };
  }
  return { ok: true, version: version.join(".") };
};

/**
 * The PURE, synchronous adapter selection resolver (DM-3).
 *
 * The composition edge calls the async resolver in `packages/cli`; this
 * function takes the probe result as data so it stays synchronous.
 */
export const resolveGitlabTransportSelection = (input: {
  readonly policy: GitlabTransportPolicy;
  readonly probe?: GitlabCliProbeResult;
}): GitlabTransportSelection => {
  if (!GITLAB_TRANSPORT_POLICIES.includes(input.policy)) {
    // The type is closed; a value outside it is a programming error, refused by
    // name rather than silently mapped onto a policy the caller did not choose.
    throw new TypeError(
      `GitLab transport policy ${JSON.stringify(String(input.policy))} is not declared`,
    );
  }
  if (input.policy === "api-only") return { policy: "api-only", selected: "api" };
  const probe = input.probe;
  if (probe !== undefined && probe.ok) return { policy: "prefer-cli", selected: "glab" };
  const code: GitlabCliRefusalCode =
    probe !== undefined && !probe.ok ? probe.code : "provider.cli.unavailable";
  return { policy: "prefer-cli", selected: "api", degradation: { code } };
};
