/**
 * The command policy's pure decision (GH-435 F-6; AC-F4-3, AC-F5-3, AC-F6-1,
 * AC-F6-2, AC-F6-3, NFR-10).
 *
 * The policy is decided here and executed elsewhere: `lint change` step 5, the
 * preflight, and the contract write's whole-file validation call
 * `decideCommandPolicy`; the confined runner in `@delivery-os/adapters/host`
 * consumes the same decision through its injected port. A refusal names
 * `change.command.not-allowed` and runs nothing.
 *
 * The allowlist, the worktree root and the command's declared facts arrive as
 * injected values; this module reads no configuration, no merge base, no
 * filesystem, no environment and no process. The eight declared policy facts are
 * each enforced here and named by their own reason: no shell, a confined `cwd`,
 * a credential-free environment, egress denied by default, no raw-API
 * subcommand, the payload cap, the tracker hint and the origin. The ninth fact,
 * the allowlist, is the declared prefix match, and the tenth, the reviewer, is
 * the bundle this module assembles from what ran.
 *
 * A refusal is recorded, never thrown: `denialRecordOf` returns the typed denial
 * carrying the deterministic policy decision id the envelope and the reviewer
 * bundle disclose. The capsule adds no kind here — the denial is the command
 * envelope's record, and the preflight's non-gating `gate.outcome` is the
 * delivered event the run writes.
 */
import type { ContractCommandOrigin, ContractCommandSlot, ContractDocument } from "#contracts";
import { deriveCapsuleEventKey } from "./capsule.js";

/** The one declared refusal code (Appendix C step 5, Appendix F). */
export const COMMAND_POLICY_DENIAL_CODE = "change.command.not-allowed" as const;

/** What a command may send and what the runner captures from it (F-6 fact 7). */
export const COMMAND_POLICY_PAYLOAD_CAP_BYTES = 1_048_576 as const;

/**
 * The programs whose invocation is egress (F-6 fact 5).
 *
 * Egress is denied by default: a vector whose program appears here runs only
 * when the contract declares that exact vector on its own egress allowlist.
 */
export const COMMAND_POLICY_EGRESS_PROGRAMS = [
  "curl",
  "wget",
  "nc",
  "ncat",
  "netcat",
  "telnet",
  "ssh",
  "scp",
  "sftp",
  "rsync",
  "ftp",
  "http",
  "https",
  "aria2c",
] as const;

/** The shells whose command-string flag carries an arbitrary command (fact 2). */
export const COMMAND_POLICY_SHELL_PROGRAMS = [
  "sh",
  "bash",
  "dash",
  "zsh",
  "ksh",
  "fish",
  "csh",
  "tcsh",
  "cmd",
  "cmd.exe",
  "powershell",
  "powershell.exe",
  "pwsh",
] as const;

/** The flag spellings that hand a shell an arbitrary command string. */
export const COMMAND_POLICY_SHELL_COMMAND_FLAGS = [
  "-c",
  "-lc",
  "-ec",
  "-ic",
  "-xc",
  "-command",
  "/c",
  "/k",
] as const;

/**
 * The raw-API subcommands (F-6 fact 6): a named CLI plus its `api` verb, and a
 * bare URL argument, each of which takes an arbitrary endpoint and method.
 */
export const COMMAND_POLICY_RAW_API_PROGRAMS = ["gh", "glab", "hub", "tea"] as const;
export const COMMAND_POLICY_RAW_API_SUBCOMMAND = "api" as const;

/**
 * Environment names a credential-free command environment never carries (fact 3).
 *
 * A tracker token, a git credential and a host secret all arrive under one of
 * these names or suffixes, so the check is closed over the naming families the
 * tool can see rather than over a list of known values.
 */
export const COMMAND_POLICY_FORBIDDEN_ENVIRONMENT_NAMES = [
  "GIT_ASKPASS",
  "GIT_CONFIG_PARAMETERS",
  "GIT_CREDENTIAL_HELPER",
  "SSH_AUTH_SOCK",
  "SSH_AGENT_PID",
  "GOOGLE_APPLICATION_CREDENTIALS",
  "AWS_SHARED_CREDENTIALS_FILE",
  "AWS_CONFIG_FILE",
  "NETRC",
] as const;

/** The name suffixes that mark a credential-bearing variable. */
export const COMMAND_POLICY_FORBIDDEN_ENVIRONMENT_SUFFIXES = [
  "_TOKEN",
  "_SECRET",
  "_PASSWORD",
  "_PASSWD",
  "_CREDENTIAL",
  "_CREDENTIALS",
  "_API_KEY",
  "_APIKEY",
  "_PRIVATE_KEY",
] as const;

/** The name prefixes that mark a credential-bearing variable family. */
export const COMMAND_POLICY_FORBIDDEN_ENVIRONMENT_PREFIXES = ["AWS_", "GITHUB_", "GH_"] as const;

/** The names a tracker token arrives under, whatever the provider (fact 3). */
export const COMMAND_POLICY_TRACKER_ENVIRONMENT_NAMES = [
  "GITHUB_TOKEN",
  "GH_TOKEN",
  "GITLAB_TOKEN",
  "GL_TOKEN",
  "JIRA_TOKEN",
  "JIRA_API_TOKEN",
  "ATLASSIAN_TOKEN",
] as const;

/** The names the environment a command runs in may carry, in a fixed order. */
export const COMMAND_POLICY_ENVIRONMENT_NAMES = [
  "PATH",
  "HOME",
  "TMPDIR",
  "TZ",
  "LC_ALL",
  "LANG",
  "GIT_CONFIG_GLOBAL",
  "GIT_CONFIG_SYSTEM",
  "GIT_TERMINAL_PROMPT",
] as const;

/** One command the policy decides over: a cited vector, its cwd and its origin. */
export type CommandPolicyRequest = {
  readonly argv: readonly string[];
  /** The declared working directory, relative to the worktree; `.` is the root. */
  readonly cwd: string;
  readonly origin: ContractCommandOrigin | undefined;
  /** Argument-vector prefixes the repository declares; a change never widens it. */
  readonly allowlist: readonly (readonly string[])[];
  readonly worktreeRoot: string;
  /** The declared environment, when a caller hands one in: refused if it is credential-bearing. */
  readonly environment?: Readonly<Record<string, string | undefined>>;
  /** The declared send size, when known: over the cap is a refusal, never a truncation. */
  readonly payloadBytes?: number;
  /** The declared cap; absent reads `COMMAND_POLICY_PAYLOAD_CAP_BYTES`. */
  readonly payloadCapBytes?: number;
  /** The per-contract egress allowlist; absent means egress is denied by default. */
  readonly egressAllowlist?: readonly (readonly string[])[];
  /**
   * The tracker hint facts (fact 8): the gate names and the path-existence read a
   * `tracker`-origin command is checked against. Absent applies no hint rule,
   * because the caller that has no tracker facts is not the one that runs it.
   */
  readonly trackerHint?: {
    readonly gateNames: readonly string[];
    readonly existingPath: (path: string) => boolean;
  };
};

/** Why a vector was refused; every reason names the same declared code. */
export type CommandPolicyRefusalReason =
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

/** The decision: the vector may run, or the one code with its named reason. */
export type CommandPolicyDecision =
  | {
      readonly allowed: true;
      readonly argv: readonly string[];
      readonly cwd: string;
      readonly origin: ContractCommandOrigin;
      readonly decisionId: string;
    }
  | {
      readonly allowed: false;
      readonly code: typeof COMMAND_POLICY_DENIAL_CODE;
      readonly reason: CommandPolicyRefusalReason;
      readonly detail: string;
      readonly decisionId: string;
      /** The refused vector, echoed so the denial record names what it refused. */
      readonly argv: readonly string[];
      /** The origin the refused command declared; absent when it declared none. */
      readonly origin?: ContractCommandOrigin;
    };

/**
 * The denial record (AC-F6-2): the one code, its named reason, the deterministic
 * policy decision id and the command's declared identity. The capsule adds no
 * kind for it; the command envelope and the preflight's reviewer bundle carry it.
 */
export type CommandPolicyDenial = {
  readonly code: typeof COMMAND_POLICY_DENIAL_CODE;
  readonly reason: CommandPolicyRefusalReason;
  readonly detail: string;
  readonly decisionId: string;
  readonly origin?: ContractCommandOrigin;
  readonly argv: readonly string[];
};

/** One command's outcome as the reviewer sees it (AC-F6-3). */
export const COMMAND_RUN_OUTCOMES = ["ran", "failed", "refused"] as const;

/** One command outcome. */
export type CommandRunOutcome = (typeof COMMAND_RUN_OUTCOMES)[number];

/** One reviewer-facing record: the origin, the vector, the outcome and one line. */
export type CommandReviewerRecord = {
  readonly argv: readonly string[];
  readonly cwd: string;
  readonly origin: ContractCommandOrigin;
  readonly outcome: CommandRunOutcome;
  readonly exitCode?: number;
  readonly result: string;
  readonly decisionId: string;
  /** The measured run duration in milliseconds; absent on a caller-supplied record. */
  readonly durationMs?: number;
};

/** The reviewer's bundle: every command the tool ran, with its origin and result. */
export type CommandReviewerBundle = {
  readonly commands: readonly CommandReviewerRecord[];
  readonly ran: number;
  readonly failed: number;
  readonly refused: number;
};

/** The bounded number of characters one record's result occupies. */
export const COMMAND_REVIEWER_RESULT_MAX_CHARS = 200 as const;

/**
 * The deterministic policy decision id (DM-4's derivation, reused).
 *
 * The id is derived from the decision's identity — the reason (or the allow
 * verdict), the vector and the origin — so the same request yields the same id
 * across runs and two distinct decisions never collide in one envelope.
 */
export const commandPolicyDecisionId = (input: {
  readonly argv: readonly string[];
  readonly origin: ContractCommandOrigin | undefined;
  readonly verdict: "allowed" | CommandPolicyRefusalReason;
}): string =>
  `cpol-${deriveCapsuleEventKey([input.verdict, input.origin ?? "absent", ...input.argv]).slice(0, 12)}`;

const refusal = (
  request: CommandPolicyRequest,
  reason: CommandPolicyRefusalReason,
  detail: string,
): CommandPolicyDecision => ({
  allowed: false,
  code: COMMAND_POLICY_DENIAL_CODE,
  reason,
  detail,
  decisionId: commandPolicyDecisionId({
    argv: request.argv,
    origin: request.origin,
    verdict: reason,
  }),
  argv: request.argv,
  ...(request.origin === undefined ? {} : { origin: request.origin }),
});

/**
 * Normalise the declared cwd into the worktree, or refuse it.
 *
 * A command's cwd is a relative path with `.` as the root. An absolute path, a
 * Windows-shaped drive path, a backslash segment or a `..` that would leave the
 * worktree is outside; `.` and inner `..` segments normalise in place.
 */
const normalizeCwd = (
  cwd: string,
):
  | { readonly ok: true; readonly value: string }
  | { readonly ok: false; readonly reason: "cwd-absolute" | "cwd-outside-worktree" } => {
  if (cwd.length === 0) return { ok: false, reason: "cwd-outside-worktree" };
  if (cwd.startsWith("/") || cwd.startsWith("\\") || /^[A-Za-z]:[\\/]/u.test(cwd)) {
    return { ok: false, reason: "cwd-absolute" };
  }
  if (cwd.includes("\\")) return { ok: false, reason: "cwd-outside-worktree" };
  const segments: string[] = [];
  for (const segment of cwd.split("/")) {
    if (segment.length === 0 || segment === ".") continue;
    if (segment === "..") {
      if (segments.length === 0) return { ok: false, reason: "cwd-outside-worktree" };
      segments.pop();
      continue;
    }
    segments.push(segment);
  }
  return { ok: true, value: segments.length === 0 ? "." : segments.join("/") };
};

/** Whether one declared prefix is an exact token prefix of the vector. */
const matchesPrefix = (entry: readonly string[], argv: readonly string[]): boolean =>
  entry.length > 0 &&
  entry.length <= argv.length &&
  entry.every((token, index) => token === argv[index]);

/** Whether any declared egress entry names this exact vector. */
const egressAllowed = (request: CommandPolicyRequest): boolean =>
  (request.egressAllowlist ?? []).some((entry) => matchesPrefix(entry, request.argv));

/** Whether the program is a shell handed a command string (fact 2). */
const shellVector = (argv: readonly string[]): boolean => {
  const program = (argv[0] ?? "").toLowerCase();
  const shell = (COMMAND_POLICY_SHELL_PROGRAMS as readonly string[]).some(
    (name) => name === program,
  );
  if (!shell) return false;
  return argv.slice(1).some((token) => {
    const flag = token.split("=")[0]?.toLowerCase() ?? "";
    return (COMMAND_POLICY_SHELL_COMMAND_FLAGS as readonly string[]).includes(flag);
  });
};

/** Whether the vector takes an arbitrary endpoint and verb (fact 6). */
const rawApiVector = (argv: readonly string[]): boolean => {
  const program = (argv[0] ?? "").toLowerCase();
  const isApiCli = (COMMAND_POLICY_RAW_API_PROGRAMS as readonly string[]).includes(program);
  if (isApiCli && (argv[1] ?? "").toLowerCase() === COMMAND_POLICY_RAW_API_SUBCOMMAND) return true;
  return argv.some((token) => /^https?:\/\//iu.test(token));
};

/** The first credential-bearing environment name, or `undefined` (fact 3). */
export const commandPolicyEnvironmentViolation = (
  environment: Readonly<Record<string, string | undefined>>,
): string | undefined => {
  const names = Object.keys(environment).filter((name) => environment[name] !== undefined);
  const named = (name: string): boolean =>
    (COMMAND_POLICY_FORBIDDEN_ENVIRONMENT_NAMES as readonly string[]).includes(name) ||
    (COMMAND_POLICY_TRACKER_ENVIRONMENT_NAMES as readonly string[]).includes(name);
  const family = (name: string): boolean =>
    (COMMAND_POLICY_FORBIDDEN_ENVIRONMENT_SUFFIXES as readonly string[]).some((suffix) =>
      name.toUpperCase().endsWith(suffix),
    ) ||
    (COMMAND_POLICY_FORBIDDEN_ENVIRONMENT_PREFIXES as readonly string[]).some((prefix) =>
      name.toUpperCase().startsWith(prefix),
    );
  return names.find((name) => named(name) || family(name));
};

/**
 * Decide one command against the declared policy.
 *
 * Total and pure: every branch returns a decision. The checks run in the
 * declared order — origin, the argument vector, the shell form, the cwd, the
 * environment, the payload cap, egress, the raw API, the tracker hint and last
 * the allowlist — so a hostile vector a change tried to allowlist for itself is
 * still refused by its own reason, and the allowlist decides only what nothing
 * else refuses. The vector is never executed here and no shell is ever named.
 */
export const decideCommandPolicy = (request: CommandPolicyRequest): CommandPolicyDecision => {
  if (request.origin === undefined) {
    return refusal(request, "origin-absent", "the command declares no origin");
  }
  if (request.argv.length === 0 || request.argv.some((token) => token.length === 0)) {
    return refusal(request, "argv-empty", "a command with no argument vector cannot run");
  }
  if (shellVector(request.argv)) {
    return refusal(
      request,
      "shell-vector",
      "a shell handed a command string is a vector, not an argument vector; the tool hands no command to a shell",
    );
  }
  if (request.worktreeRoot.trim().length === 0) {
    return refusal(
      request,
      "cwd-outside-worktree",
      "the worktree root is not declared, so no cwd is inside it",
    );
  }
  const normalized = normalizeCwd(request.cwd);
  if (!normalized.ok) {
    return normalized.reason === "cwd-absolute"
      ? refusal(request, "cwd-absolute", `the declared cwd ${request.cwd} is an absolute path`)
      : refusal(
          request,
          "cwd-outside-worktree",
          `the declared cwd ${request.cwd} resolves outside the worktree`,
        );
  }
  if (request.environment !== undefined) {
    const violating = commandPolicyEnvironmentViolation(request.environment);
    if (violating !== undefined) {
      return refusal(
        request,
        "environment-credential",
        `the environment carries ${violating}, which a confined command never receives`,
      );
    }
  }
  const cap = request.payloadCapBytes ?? COMMAND_POLICY_PAYLOAD_CAP_BYTES;
  if (request.payloadBytes !== undefined && request.payloadBytes > cap) {
    return refusal(
      request,
      "payload-over-cap",
      `the payload is ${String(request.payloadBytes)} bytes; the cap is ${String(cap)}`,
    );
  }
  const program = (request.argv[0] ?? "").toLowerCase();
  if (
    (COMMAND_POLICY_EGRESS_PROGRAMS as readonly string[]).includes(program) &&
    !egressAllowed(request)
  ) {
    return refusal(
      request,
      "egress-denied",
      `the program ${program} leaves the process; egress is denied unless the contract allows this vector`,
    );
  }
  if (rawApiVector(request.argv)) {
    return refusal(
      request,
      "raw-api",
      "a subcommand that takes an arbitrary endpoint and verb is blocked",
    );
  }
  if (request.origin === "tracker" && request.trackerHint !== undefined) {
    const joined = request.argv.join(" ");
    const knownGate = request.trackerHint.gateNames.includes(joined);
    const existingTest = request.argv.some((token) => request.trackerHint?.existingPath(token));
    if (!knownGate && !existingTest) {
      return refusal(
        request,
        "tracker-hint",
        "a tracker-origin command names no known gate and no existing test path",
      );
    }
  }
  if (!request.allowlist.some((entry) => matchesPrefix(entry, request.argv))) {
    return refusal(
      request,
      "not-on-allowlist",
      `the vector ${request.argv.join(" ")} matches no declared allowlist prefix`,
    );
  }
  return {
    allowed: true,
    argv: request.argv,
    cwd: normalized.value,
    origin: request.origin,
    decisionId: commandPolicyDecisionId({
      argv: request.argv,
      origin: request.origin,
      verdict: "allowed",
    }),
  };
};

/** The denial record of a refused decision; `undefined` when the vector may run. */
export const denialRecordOf = (decision: CommandPolicyDecision): CommandPolicyDenial | undefined =>
  decision.allowed
    ? undefined
    : {
        code: decision.code,
        reason: decision.reason,
        detail: decision.detail,
        decisionId: decision.decisionId,
        argv: decision.argv,
        ...(decision.origin === undefined ? {} : { origin: decision.origin }),
      };

/** One line, at most `COMMAND_REVIEWER_RESULT_MAX_CHARS`, never a transcript. */
export const boundCommandResult = (text: string): string => {
  const single = text.replace(/\s+/gu, " ").trim();
  return single.length <= COMMAND_REVIEWER_RESULT_MAX_CHARS
    ? single
    : `${single.slice(0, COMMAND_REVIEWER_RESULT_MAX_CHARS - 1)}…`;
};

/** The reviewer bundle a reader consumes: every command, its origin and its result. */
export const commandReviewerBundle = (
  commands: readonly CommandReviewerRecord[],
): CommandReviewerBundle => ({
  commands: [...commands],
  ran: commands.filter((record) => record.outcome === "ran").length,
  failed: commands.filter((record) => record.outcome === "failed").length,
  refused: commands.filter((record) => record.outcome === "refused").length,
});

/** One command a stored contract cites, with the field and identifier naming it. */
export type CitedCommand = {
  readonly argv: readonly string[];
  readonly cwd: string;
  readonly origin: ContractCommandOrigin;
  /** The citation's optional declared command bound in milliseconds (GH-669). */
  readonly timeoutMs?: number;
  readonly field: string;
  readonly identifier: string;
};

/**
 * Every command a stored contract cites, in document order: the definitions, the
 * phase and step verify slots and the proof obligations' commands. A slot that
 * cites a contract definition resolves to that definition; a repository gate is
 * read by its owner and is not a policy vector.
 */
export const citedCommands = (document: ContractDocument): readonly CitedCommand[] => {
  const definitions = new Map(
    (document.work.commands ?? []).map((definition) => [definition.name, definition.spec]),
  );
  const resolve = (
    slot: ContractCommandSlot,
  ):
    | {
        readonly argv: readonly string[];
        readonly cwd: string;
        readonly origin: ContractCommandOrigin;
        readonly timeoutMs?: number;
      }
    | undefined => {
    if (slot.kind === "spec") return slot.spec;
    if (slot.kind === "cite") return definitions.get(slot.name);
    return undefined;
  };
  const cited: CitedCommand[] = [];
  for (const definition of document.work.commands ?? []) {
    cited.push({
      argv: definition.spec.argv,
      cwd: definition.spec.cwd,
      origin: definition.spec.origin,
      ...(definition.spec.timeoutMs === undefined
        ? {}
        : { timeoutMs: definition.spec.timeoutMs }),
      field: `work.commands.${definition.name}`,
      identifier: definition.name,
    });
  }
  for (const [phaseIndex, phase] of document.work.phases.entries()) {
    for (const [index, slot] of phase.verify.entries()) {
      const spec = resolve(slot);
      if (spec === undefined) continue;
      cited.push({
        ...spec,
        field: `work.phases[${String(phaseIndex)}].verify[${String(index)}]`,
        identifier: phase.id,
      });
    }
    for (const [stepIndex, step] of phase.steps.entries()) {
      for (const [index, slot] of step.verify.entries()) {
        const spec = resolve(slot);
        if (spec === undefined) continue;
        cited.push({
          ...spec,
          field: `work.phases[${String(phaseIndex)}].steps[${String(stepIndex)}].verify[${String(index)}]`,
          identifier: step.id,
        });
      }
    }
  }
  for (const [index, obligation] of document.proofs.obligations.entries()) {
    if (obligation.command === undefined) continue;
    const spec = resolve(obligation.command);
    if (spec === undefined) continue;
    cited.push({
      ...spec,
      field: `proofs.obligations[${String(index)}].command`,
      identifier: obligation.id,
    });
  }
  return cited;
};

/** The facts a whole-file write validation supplies to the command-policy hook. */
export type ContractCommandPolicyFacts = {
  readonly allowlist: readonly (readonly string[])[];
  readonly worktreeRoot: string;
  readonly gateNames?: readonly string[];
  readonly existingPath: (path: string) => boolean;
};

/** The first cited command the policy refuses, with the field and identifier that cite it. */
export const refusedCitedCommand = (
  document: ContractDocument,
  facts: ContractCommandPolicyFacts,
): (CitedCommand & { readonly detail: string }) | undefined => {
  for (const cited of citedCommands(document)) {
    const decision = decideCommandPolicy({
      argv: cited.argv,
      cwd: cited.cwd,
      origin: cited.origin,
      allowlist: facts.allowlist,
      worktreeRoot: facts.worktreeRoot,
      ...(facts.gateNames === undefined
        ? {}
        : {
            trackerHint: { gateNames: facts.gateNames, existingPath: facts.existingPath },
          }),
    });
    if (!decision.allowed) return { ...cited, detail: decision.detail };
  }
  return undefined;
};
