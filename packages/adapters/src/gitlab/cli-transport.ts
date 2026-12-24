/**
 * The GitLab CLI transport: one `ProviderTransport` over `glab api` (GH-337
 * F-2, DM-2, DM-3; TDR-0085).
 *
 * The vendor CLI is used strictly as an authenticated API caller: an
 * already-shaped `ProviderRequest` is mapped onto one fixed argv array, the
 * child environment is constructed entirely from injected data, and the FIRST
 * `-i` status block is authoritative. There is no shell, no pagination, no
 * output transform, no retry, and no per-request failover. The child
 * environment disables the binary's usage-event hook, so one adapter request is
 * exactly one provider request (see `environmentFor`).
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
  "archive-tag": { preferred: "glab", fallback: "api" },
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
   *
   * Limitation: `glab api --hostname` rejects an IP-literal or a `host:port`
   * identity ("invalid hostname"), and this transport forwards no stderr, so a
   * port-bearing instance address would turn every request into an anonymous
   * status-less failure. Such an instance needs glab's own `api_host`
   * configuration; self-managed onboarding is out of scope here, so nothing is
   * validated and no configuration key exists.
   */
  readonly hostname: string;
  readonly timeoutMs?: number;
  readonly maxResponseBytes?: number;
};

/**
 * The declared CLI version window; a version outside it is refused at the probe.
 *
 * Both bounds are declared adapter data. The FLOOR's provenance is the vendor's
 * tagged source at `v1.30.0` (`commands/api/api.go`, read 2026-12-04): every flag
 * this transport emits — `--hostname`, `--method`, `-H/--header`, `-i/--include`
 * and `--input` — exists at that tag. The CEILING is a coarse sanity bound that
 * refuses a future major release, not a tracker of the vendor's minor cadence: a
 * three-digit minor (`1.135.0`) is inside it, and any bound that excluded the
 * reference host could only ever degrade every request to the declared `api`
 * fallback.
 *
 * ONE version was exercised end to end: `glab 1.135.0 (7806b38)`, the committed
 * captures of the reference host (`glab-version-capture.json`,
 * `glab-loopback-capture.json`). The rest of the window is source-read only
 * across v1.30.0, v1.60.0, v1.63.0, v1.72.0 and v1.135.0; a bound whose
 * provenance could not be established is not left unexplained here.
 */
export const GITLAB_CLI_VERSION_WINDOW = { minimum: "1.30.0", maximum: "1.999.99" } as const;

/** The declared bounded output buffer for one CLI invocation. */
export const GITLAB_CLI_MAX_OUTPUT_BYTES = 1024 * 1024;

/**
 * The runtime error code `execFile` reports when a child exceeds `maxBuffer`:
 * the child is stopped, `killed` is not reported, and stdout is truncated. A
 * truncated body is never a provider answer, so it must never become a
 * status-200 payload.
 */
export const GITLAB_CLI_OUTPUT_BOUND_ERROR_CODE = "ERR_CHILD_PROCESS_STDIO_MAXBUFFER" as const;

/** True when a child-runner error is the runtime's own output-bound stop. */
export const isGitlabOutputBoundExceeded = (error: unknown): boolean =>
  typeof error === "object" &&
  error !== null &&
  (error as { readonly code?: unknown }).code === GITLAB_CLI_OUTPUT_BOUND_ERROR_CODE;

/**
 * The ONE mapping from a settled child process to a runner result.
 *
 * The production `execFile` default uses it, and the bound test drives it with
 * the error shape the runtime itself reports, so the overflow classification is
 * the production mapping and not a transport reaction to an injected flag.
 */
export const classifyGitlabChildOutcome = (input: {
  readonly error: unknown;
  readonly stdout: string;
  readonly stderr: string;
}): GitlabChildRunnerResult => {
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
    ...(isGitlabOutputBoundExceeded(error) ? { outputExceeded: true } : {}),
  };
};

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
        resolve(classifyGitlabChildOutcome({ error, stdout, stderr }));
      },
    );
    if (options.input !== undefined) child.stdin?.end(options.input);
  });

/** One dotted version triple, the single grammar both the output and the window use. */
const VERSION_TRIPLE = String.raw`(\d+)\.(\d+)\.(\d+)`;

/**
 * The version line the pinned binary prints, `glab X.Y.Z (build)`, and the
 * `glab version X.Y.Z` form the binary also tolerates.
 *
 * The triple must END the version token: a hyphen-suffixed pre-release label
 * (`1.136.0-rc.1`, `1.136.0-dev`) is not a release and is never read as its base
 * triple. The probe refuses such a build with the version refusal, not with the
 * capability refusal.
 */
const VERSION_PATTERN = new RegExp(
  String.raw`\bglab(?:\s+version)?\s+${VERSION_TRIPLE}(?![-\w.])`,
  "u",
);

/** The pre-release label a build may carry after its triple; hand-written by nature. */
const PRE_RELEASE_PATTERN = new RegExp(
  String.raw`\bglab(?:\s+version)?\s+${VERSION_TRIPLE}-[0-9A-Za-z]`,
  "u",
);

/** The declared window literal, parsed by the same grammar. */
const WINDOW_PATTERN = new RegExp(`^${VERSION_TRIPLE}$`, "u");

const tripleOf = (match: RegExpExecArray | null): readonly [number, number, number] | undefined => {
  if (match === null) return undefined;
  const [, major, minor, patch] = match;
  if (major === undefined || minor === undefined || patch === undefined) return undefined;
  return [Number(major), Number(minor), Number(patch)];
};

const parseVersion = (text: string): readonly [number, number, number] | undefined =>
  tripleOf(VERSION_PATTERN.exec(text));

/** Parse a declared window bound; a malformed declaration is a programming error. */
const parseDeclaredVersion = (literal: string): readonly [number, number, number] => {
  const parsed = tripleOf(WINDOW_PATTERN.exec(literal));
  if (parsed === undefined) {
    throw new TypeError(`GitLab CLI version window bound ${JSON.stringify(literal)} is malformed`);
  }
  return parsed;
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

const DECLARED_MINIMUM = parseDeclaredVersion(GITLAB_CLI_VERSION_WINDOW.minimum);
const DECLARED_MAXIMUM = parseDeclaredVersion(GITLAB_CLI_VERSION_WINDOW.maximum);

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
 *
 * `GLAB_SEND_TELEMETRY` and `GLAB_CHECK_UPDATE` are disabled as child-environment
 * construction data. The pinned binary enables a usage-event hook by default on
 * every `api` run — the switch is `GLAB_SEND_TELEMETRY`, else the configuration
 * key `telemetry:`, else on, and `api` is not in its skip list — so an unpinned
 * child sent one credential-bearing `POST /api/v4/usage_data/track_event` beside
 * every shaped call. It also runs a post-command update check for every command
 * that `update.ShouldSkipUpdate` does not name, `api` included, and the check
 * waits on an unauthenticated release request; `GLAB_CHECK_UPDATE=false`
 * disables it wherever the in-window releases read that variable, and older ones
 * ignore it harmlessly. The committed reference-host capture
 * (`tests/fixtures/providers/gitlab/glab-loopback-capture.json`) records the
 * usage event on the wire: six adapter requests produced twelve socket requests
 * in the control arm and exactly six in the remediated arm; its provenance names
 * the vendor source read for both (`cmd/glab/telemetry.go` and
 * `cmd/glab/main.go` at v1.135.0, and the five tagged releases read for the
 * window). The values are fixed literals, never read from the ambient
 * environment or from configuration (Appendix B 6, NG-8).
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
    GLAB_SEND_TELEMETRY: "false",
    GLAB_CHECK_UPDATE: "false",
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

/** The one request header value that means "this read's body is trace text". */
const TEXT_PLAIN_ACCEPT = "text/plain";

/**
 * True when a request declares exactly `text/plain` as its `Accept`.
 *
 * Header name and value are matched case-insensitively and the value is
 * trimmed; no parameter form and no list form is composed, because only the
 * bounded excerpt reader sends this value (`log-excerpt.ts`). A body under such
 * a request is the trace's raw text and is never JSON-parsed.
 */
const declaresTextPlain = (headers: Readonly<Record<string, string>>): boolean => {
  for (const [name, value] of Object.entries(headers)) {
    if (name.toLowerCase() !== "accept") continue;
    if (value.trim().toLowerCase() === TEXT_PLAIN_ACCEPT) return true;
  }
  return false;
};

/** One line at a byte offset: its content (CR stripped) and where the next line starts. */
const lineAt = (text: string, offset: number): { readonly text: string; readonly next: number } => {
  const newline = text.indexOf("\n", offset);
  if (newline === -1)
    return { text: text.slice(offset).replace(/\r$/u, ""), next: text.length + 1 };
  return { text: text.slice(offset, newline).replace(/\r$/u, ""), next: newline + 1 };
};

/**
 * The header terminator's end offset, so the body starts at the byte after it.
 *
 * Three terminators are recognised and the EARLIEST match wins: CRLFCRLF (4
 * bytes), LFLF (2), and LFCRLF (3). The last is what the pinned binary prints
 * when a response carries no header lines at all — a status line and its LF, then
 * the bare CRLF of an empty header block (`cmd/glab`'s print of a bare
 * `response.Status`). The committed loopback capture's `no-header-lines` arm is
 * that shape, byte for byte.
 */
const headerTerminatorEnd = (text: string, from: number): number | undefined => {
  let found = -1;
  let width = 0;
  for (const [delimiter, length] of [
    ["\r\n\r\n", 4],
    ["\n\n", 2],
    ["\n\r\n", 3],
  ] as const) {
    const at = text.indexOf(delimiter, from);
    if (at !== -1 && (found === -1 || at < found)) {
      found = at;
      width = length;
    }
  }
  return found === -1 ? undefined : found + width;
};

/**
 * Reconstruct `{ status, body }` from `-i` output.
 *
 * The FIRST status block is authoritative when it parses: the scan for a status
 * line stops at that block's pre-body region, so a body line shaped like
 * `HTTP/<ver> <code>` can never override the real status. A status block whose
 * body region begins with another status line is an intermediate response (a
 * proxy preamble or a redirect hop with no body) and the scan continues.
 *
 * The header terminator is located by byte offset and everything after it is
 * returned UNTOUCHED: no line split, no re-join, no trim, no CRLF rewrite. A
 * request that declares `text/plain` gets the body as the RAW TEXT STRING and it
 * is never JSON-parsed: a trace whose whole text parses as one JSON value is
 * still that text. Every other request is JSON when the exact bytes parse as
 * JSON and otherwise the exact text it was.
 *
 * An absent or unparsable status block — including a status line with no
 * terminator through the end of the output — is refused rather than assumed to
 * be 200 or to carry an empty body (RSK-2, C-4, C-6). A TERMINATED block with a
 * zero-length body stays `{ status, body: undefined }`.
 */
const parseIncludedResponse = (
  stdout: string,
  boundBytes: number,
  textDeclared: boolean,
): ProviderResponse => {
  if (Buffer.byteLength(stdout, "utf8") > boundBytes) {
    throw new Error("GitLab CLI response exceeded the declared output bound");
  }
  let offset = 0;
  while (offset <= stdout.length) {
    const statusLine = lineAt(stdout, offset);
    const match = STATUS_LINE.exec(statusLine.text);
    if (match?.[1] === undefined) {
      offset = statusLine.next;
      continue;
    }
    const afterHeaders = headerTerminatorEnd(stdout, offset + statusLine.text.length);
    if (afterHeaders === undefined) {
      throw new Error("GitLab CLI output has no parsable status block");
    }
    // A body region that begins with another status line is another hop.
    if (STATUS_LINE.test(lineAt(stdout, afterHeaders).text)) {
      offset = afterHeaders;
      continue;
    }
    const status = Number(match[1]);
    const bodyText = stdout.slice(afterHeaders);
    if (bodyText.length === 0) return { status, body: undefined };
    if (textDeclared) return { status, body: bodyText };
    try {
      const body: unknown = JSON.parse(bodyText);
      return { status, body };
    } catch {
      return { status, body: bodyText };
    }
  }
  throw new Error("GitLab CLI output has no parsable status block");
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
      if (result.outputExceeded === true) {
        // The child was stopped at the declared bound and its stdout is a
        // truncated prefix: a status-less transport failure, never a body.
        throw new Error("GitLab CLI response exceeded the declared output bound");
      }
      // The status block is authoritative whenever it parses, regardless of the
      // child's exit code; only a non-zero exit with no parsable block is a
      // status-less transport failure.
      return parseIncludedResponse(
        result.stdout,
        maxResponseBytes,
        declaresTextPlain(request.headers),
      );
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
  if (result.timedOut || result.status !== 0 || result.outputExceeded === true) {
    return { ok: false, code: "provider.cli.unavailable" };
  }
  const version = parseVersion(result.stdout);
  if (version === undefined) {
    // A pre-release build is a version this transport does not accept, not a
    // capability it cannot establish.
    if (PRE_RELEASE_PATTERN.test(result.stdout)) {
      return { ok: false, code: "provider.cli.version-unsupported" };
    }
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
