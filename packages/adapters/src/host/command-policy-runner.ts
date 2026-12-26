/**
 * The confined command runner and the merge-base declaration read (GH-435 F-6;
 * AC-F6-1, AC-F6-2, AC-F6-3, NFR-10, DM-6).
 *
 * This module executes an allowed argument vector exactly once. It resolves the
 * cwd inside the worktree, builds a minimal environment carrying no tracker
 * token, git credential or host secret, caps what it sends and what it captures,
 * and reads no ambient environment itself: the host facts and the delivered
 * spawn seam arrive as injected values.
 *
 * It decides nothing. The pure policy decision is the injected port, so this
 * adapter imports no core module other than the contracts subpath and the policy
 * has one home. It spawns only through the delivered spawn seam and appears on
 * no no-shell surface: `node:child_process` is never imported here.
 *
 * The repository's allowlist is a merge-base fact. `readCommandPolicyDeclaration`
 * reads the committed declaration at the ref the caller resolved — never from the
 * working tree — so a change cannot widen its own allowlist, and a document that
 * declares an egress allowlist is refused rather than honoured, because this
 * change declares egress denied by default.
 */
import type { ContractCommandOrigin, HarnessSpawnRunner } from "@delivery-os/core/contracts";

/** The repository declaration the policy reads (DM-6). */
export const COMMAND_POLICY_DECLARATION_PATH = ".jaiship/config.yaml" as const;

/** The declaration key the allowlist lives under. */
export const COMMAND_POLICY_DECLARATION_KEY = "commandPolicy" as const;

/** The one child command's default bound. */
export const COMMAND_POLICY_RUN_TIMEOUT_MS = 120_000 as const;

/** The declared payload cap a run applies when its caller names none. */
export const COMMAND_POLICY_DEFAULT_PAYLOAD_CAP_BYTES = 1_048_576 as const;

/** The refusal reason one decision carries; mirrored structurally, never imported. */
export type CommandPolicyRunRefusalReason =
  | "origin-absent"
  | "argv-empty"
  | "shell-vector"
  | "cwd-absolute"
  | "cwd-outside-worktree"
  | "environment-credential"
  | "payload-over-cap"
  | "egress-denied"
  | "raw-api"
  | "tracker-hint"
  | "not-on-allowlist";

/** The decision this runner consumes, structurally the domain's own union. */
export type CommandPolicyRunDecision =
  | {
      readonly allowed: true;
      readonly argv: readonly string[];
      readonly cwd: string;
      readonly origin: ContractCommandOrigin;
      readonly decisionId: string;
    }
  | {
      readonly allowed: false;
      readonly code: string;
      readonly reason: CommandPolicyRunRefusalReason;
      readonly detail: string;
      readonly decisionId: string;
      readonly argv: readonly string[];
      readonly origin?: ContractCommandOrigin;
    };

/** The request this runner hands the injected decision, structurally the domain's. */
export type CommandPolicyRunRequest = {
  readonly argv: readonly string[];
  readonly cwd: string;
  readonly origin: ContractCommandOrigin | undefined;
  readonly allowlist: readonly (readonly string[])[];
  readonly worktreeRoot: string;
  readonly environment?: Readonly<Record<string, string | undefined>>;
  readonly payloadBytes?: number;
  readonly payloadCapBytes?: number;
  readonly egressAllowlist?: readonly (readonly string[])[];
  readonly trackerHint?: {
    readonly gateNames: readonly string[];
    readonly existingPath: (path: string) => boolean;
  };
};

/** One run the caller asks for: the cited vector plus its declared facts. */
export type CommandPolicyInvocation = {
  readonly argv: readonly string[];
  readonly cwd: string;
  readonly origin: ContractCommandOrigin | undefined;
  readonly allowlist: readonly (readonly string[])[];
  readonly worktreeRoot: string;
  readonly stdin?: string;
  readonly egressAllowlist?: readonly (readonly string[])[];
  readonly trackerHint?: {
    readonly gateNames: readonly string[];
    readonly existingPath: (path: string) => boolean;
  };
  readonly timeoutMs?: number;
};

/** One command's result as the reviewer sees it. */
export type CommandPolicyRunRecord = {
  readonly argv: readonly string[];
  readonly cwd: string;
  readonly origin?: ContractCommandOrigin;
  readonly outcome: "ran" | "failed" | "refused";
  readonly exitCode?: number;
  readonly result: string;
  readonly decisionId: string;
};

/** The denial record a refusal carries: the code, the reason and the decision id. */
export type CommandPolicyRunDenial = {
  readonly code: string;
  readonly reason: CommandPolicyRunRefusalReason;
  readonly detail: string;
  readonly decisionId: string;
  readonly argv: readonly string[];
  readonly origin?: ContractCommandOrigin;
};

/** What one invocation produced: the record, the denial and the captured output. */
export type CommandPolicyRunResult = {
  readonly record: CommandPolicyRunRecord;
  readonly denial?: CommandPolicyRunDenial;
  readonly stdout?: string;
  readonly stderr?: string;
  readonly truncated?: boolean;
  readonly timedOut?: boolean;
};

/** The confined runner's port. */
export type CommandPolicyRunner = {
  readonly run: (invocation: CommandPolicyInvocation) => Promise<CommandPolicyRunResult>;
};

/** Construction input: the decision, the spawn seam and the host facts. */
export type CommandPolicyRunnerOptions = {
  /** The pure policy decision (the domain's `decideCommandPolicy`, injected). */
  readonly decide: (request: CommandPolicyRunRequest) => CommandPolicyRunDecision;
  /** The delivered spawn seam; this module never imports one. */
  readonly spawn: HarnessSpawnRunner;
  /** The host environment facts the minimal environment is derived from. */
  readonly environment: Readonly<Record<string, string | undefined>>;
  readonly timeoutMs?: number;
  readonly payloadCapBytes?: number;
};

const MAX_RESULT_CHARS = 200;

const ANSI_ESCAPE = String.fromCharCode(27);
const ANSI_SGR = new RegExp(`${ANSI_ESCAPE}\\[[0-9;]*[A-Za-z]`, "gu");

const FAILURE_LINE = /(?:^|\s)(?:\(fail\)|✗|×|✖|FAIL\b)/u;

/** One line, bounded, keeping the failing line and the tail (GH-593 DEC-13). */
const boundResult = (label: string, body: string): string => {
  const cleanBody = body.replace(ANSI_SGR, "");
  const single = cleanBody.replace(/\s+/gu, " ").trim();
  const full = `${label}${single}`;
  if (full.length <= MAX_RESULT_CHARS) return full;
  const failingLine = cleanBody
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .find((line) => FAILURE_LINE.test(line));
  if (failingLine !== undefined) {
    const prefix = `${label}${failingLine} … `;
    const tailRoom = Math.max(0, MAX_RESULT_CHARS - prefix.length);
    return `${prefix}${single.slice(Math.max(0, single.length - tailRoom))}`.slice(
      0,
      MAX_RESULT_CHARS,
    );
  }
  const room = Math.max(0, MAX_RESULT_CHARS - label.length - 1);
  return `${label}…${single.slice(Math.max(0, single.length - room))}`;
};

/** The fixed part of the minimal environment: deterministic and credential-free. */
const FIXED_ENVIRONMENT: Readonly<Record<string, string>> = {
  TZ: "UTC",
  LC_ALL: "C",
  LANG: "C",
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_SYSTEM: "/dev/null",
  GIT_TERMINAL_PROMPT: "0",
};

/** The names the derived environment may inherit; nothing else crosses the seam. */
const INHERITED_ENVIRONMENT_NAMES = ["PATH", "HOME", "TMPDIR"] as const;

/**
 * Build the minimal environment one command runs in (F-6 fact 3).
 *
 * Only three host names are inherited and every one of them is a location, never
 * a value: `PATH`, `HOME` and `TMPDIR`. The rest of the environment is the fixed
 * deterministic set, including the git settings that would otherwise read a
 * credential from a host file. No tracker token, git credential or host secret
 * crosses this seam, whatever the host carries.
 */
export const commandPolicyEnvironment = (
  host: Readonly<Record<string, string | undefined>>,
): Readonly<Record<string, string>> => {
  const environment: Record<string, string> = {};
  for (const name of INHERITED_ENVIRONMENT_NAMES) {
    const value = host[name];
    if (value !== undefined && value.length > 0) environment[name] = value;
  }
  return { ...environment, ...FIXED_ENVIRONMENT };
};

/** Truncate a captured stream to the cap, keeping a failing line and the tail. */
const cap = (
  text: string,
  capBytes: number,
): { readonly text: string; readonly truncated: boolean } => {
  const encoder = new TextEncoder();
  const bytes = encoder.encode(text);
  if (bytes.length <= capBytes) return { text, truncated: false };
  if (capBytes <= 0) return { text: "", truncated: true };
  const decoder = new TextDecoder();
  const tail = decoder.decode(bytes.slice(bytes.length - capBytes));
  const failingLine = text
    .replace(ANSI_SGR, "")
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .find((line) => FAILURE_LINE.test(line));
  if (failingLine === undefined || tail.includes(failingLine)) {
    return { text: tail, truncated: true };
  }
  const prefix = `${failingLine}\n`;
  const prefixBytes = encoder.encode(prefix).length;
  if (prefixBytes >= capBytes) return { text: tail, truncated: true };
  const tailBytes = bytes.slice(bytes.length - (capBytes - prefixBytes));
  return { text: `${prefix}${decoder.decode(tailBytes)}`, truncated: true };
};

/** Build the confined runner over the injected decision and spawn seam. */
export const createCommandPolicyRunner = (
  options: CommandPolicyRunnerOptions,
): CommandPolicyRunner => {
  const timeoutMs = options.timeoutMs ?? COMMAND_POLICY_RUN_TIMEOUT_MS;
  const capBytes = options.payloadCapBytes ?? COMMAND_POLICY_DEFAULT_PAYLOAD_CAP_BYTES;
  const environment = commandPolicyEnvironment(options.environment);

  return {
    run: async (invocation) => {
      const payloadBytes =
        invocation.stdin === undefined
          ? undefined
          : new TextEncoder().encode(invocation.stdin).length;
      const decision = options.decide({
        argv: invocation.argv,
        cwd: invocation.cwd,
        origin: invocation.origin,
        allowlist: invocation.allowlist,
        worktreeRoot: invocation.worktreeRoot,
        environment,
        payloadCapBytes: capBytes,
        ...(payloadBytes === undefined ? {} : { payloadBytes }),
        ...(invocation.egressAllowlist === undefined
          ? {}
          : { egressAllowlist: invocation.egressAllowlist }),
        ...(invocation.trackerHint === undefined ? {} : { trackerHint: invocation.trackerHint }),
      });
      if (!decision.allowed) {
        // Zero spawns: the refusal precedes execution.
        const denial: CommandPolicyRunDenial = {
          code: decision.code,
          reason: decision.reason,
          detail: decision.detail,
          decisionId: decision.decisionId,
          argv: invocation.argv,
          ...(decision.origin === undefined ? {} : { origin: decision.origin }),
        };
        return {
          denial,
          record: {
            argv: invocation.argv,
            cwd: invocation.cwd,
            ...(decision.origin === undefined ? {} : { origin: decision.origin }),
            outcome: "refused",
            result: `refused: ${decision.detail}`,
            decisionId: decision.decisionId,
          },
        };
      }
      const spawned = await options.spawn(decision.argv[0] as string, decision.argv.slice(1), {
        cwd: decision.cwd,
        env: environment,
        timeout: invocation.timeoutMs ?? timeoutMs,
        ...(invocation.stdin === undefined ? {} : { stdin: invocation.stdin }),
      });
      const stdout = cap(spawned.stdout, capBytes);
      const stderr = cap(spawned.stderr, capBytes);
      const failed = spawned.status !== 0 || spawned.timedOut;
      const result = boundResult(
        failed
          ? `exit ${String(spawned.status)}${spawned.timedOut ? " (timed out)" : ""}: `
          : "exit 0: ",
        failed ? (stderr.text.length > 0 ? stderr.text : stdout.text) : stdout.text,
      );
      return {
        record: {
          argv: decision.argv,
          cwd: decision.cwd,
          origin: decision.origin,
          outcome: failed ? "failed" : "ran",
          exitCode: spawned.status,
          result,
          decisionId: decision.decisionId,
        },
        stdout: stdout.text,
        stderr: stderr.text,
        truncated: stdout.truncated || stderr.truncated,
        timedOut: spawned.timedOut,
      };
    },
  };
};

/** The declaration read's outcome. */
export type CommandPolicyDeclarationRead =
  | {
      readonly ok: true;
      readonly state: "declared" | "absent";
      readonly allowlist: readonly (readonly string[])[];
      readonly ref: string;
      readonly path: string;
    }
  | {
      readonly ok: false;
      readonly state: "unreadable" | "invalid";
      readonly detail: string;
      readonly ref: string;
      readonly path: string;
    };

/** The injected facts the declaration read consumes: one blob at one ref. */
export type CommandPolicyDeclarationInput = {
  /** The merge base the caller resolved; the declaration is read at this ref. */
  readonly ref: string;
  readonly readBlob: (ref: string, path: string) => string | undefined;
  readonly parse: (text: string) => unknown;
  readonly path?: string;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The allowlist one declaration value holds, or the reason it does not. */
const allowlistOf = (
  value: unknown,
):
  | { readonly ok: true; readonly allowlist: readonly (readonly string[])[] }
  | { readonly ok: false; readonly detail: string } => {
  if (!isRecord(value)) return { ok: false, detail: "the declaration is not a mapping" };
  const policy = value[COMMAND_POLICY_DECLARATION_KEY];
  if (policy === undefined) return { ok: true, allowlist: [] };
  if (!isRecord(policy)) {
    return { ok: false, detail: `${COMMAND_POLICY_DECLARATION_KEY} is not a mapping` };
  }
  // Egress is denied by default in this change: a declaration that grants it is
  // refused rather than silently honoured.
  if (policy.egress !== undefined) {
    return {
      ok: false,
      detail: `${COMMAND_POLICY_DECLARATION_KEY}.egress is not a declared key; egress is denied by default`,
    };
  }
  const undeclared = Object.keys(policy).filter((key) => key !== "allow");
  if (undeclared.length > 0) {
    return {
      ok: false,
      detail: `${COMMAND_POLICY_DECLARATION_KEY}.${undeclared[0] ?? ""} is not a declared key`,
    };
  }
  const allow = policy.allow;
  if (allow === undefined) return { ok: true, allowlist: [] };
  if (!Array.isArray(allow)) {
    return { ok: false, detail: `${COMMAND_POLICY_DECLARATION_KEY}.allow is not a list` };
  }
  const allowlist: (readonly string[])[] = [];
  for (const [index, entry] of allow.entries()) {
    if (!Array.isArray(entry) || entry.length === 0) {
      return {
        ok: false,
        detail: `${COMMAND_POLICY_DECLARATION_KEY}.allow[${String(index)}] is not a non-empty argument vector`,
      };
    }
    if (entry.some((token) => typeof token !== "string" || token.length === 0)) {
      return {
        ok: false,
        detail: `${COMMAND_POLICY_DECLARATION_KEY}.allow[${String(index)}] holds a token that is not a non-empty string`,
      };
    }
    allowlist.push([...(entry as readonly string[])]);
  }
  return { ok: true, allowlist };
};

/**
 * Read the repository's command policy declaration at one ref (DM-6, AC-F6-1).
 *
 * The caller resolves the merge base and passes it; this read never opens the
 * working tree, so a change's own edit of its allowlist is invisible to it. An
 * absent file or an absent key is the ordinary empty allowlist — nothing is
 * permitted — while an unparseable document, an undeclared key and an egress
 * grant are refusals that name the field.
 */
export const readCommandPolicyDeclaration = (
  input: CommandPolicyDeclarationInput,
): CommandPolicyDeclarationRead => {
  const path = input.path ?? COMMAND_POLICY_DECLARATION_PATH;
  const text = input.readBlob(input.ref, path);
  if (text === undefined) {
    return { ok: true, state: "absent", allowlist: [], ref: input.ref, path };
  }
  let value: unknown;
  try {
    value = input.parse(text);
  } catch (error) {
    return {
      ok: false,
      state: "invalid",
      detail: `${path} does not parse (${error instanceof Error ? error.message : "unknown error"})`,
      ref: input.ref,
      path,
    };
  }
  const parsed = allowlistOf(value);
  if (!parsed.ok) {
    return { ok: false, state: "invalid", detail: parsed.detail, ref: input.ref, path };
  }
  return {
    ok: true,
    state: parsed.allowlist.length === 0 ? "absent" : "declared",
    allowlist: parsed.allowlist,
    ref: input.ref,
    path,
  };
};
