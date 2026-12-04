/**
 * The command policy's pure decision (GH-435 F-6; AC-F4-3, AC-F5-3, AC-F6-2).
 *
 * The policy is decided here and executed elsewhere: `lint change` step 5 and
 * the contract write's whole-file validation call `decideCommandPolicy`, and a
 * refusal names `change.command.not-allowed` without running anything. The
 * allowlist, the worktree root and the command's declared fields arrive as
 * injected values; this module reads no configuration, no merge base, no
 * filesystem and no process.
 *
 * The repository declaration, the merge-base read, the confined runner, the
 * denial record and the reviewer bundle consume this one decision; no surface
 * carries a second policy of its own.
 */
import type { ContractCommandOrigin } from "#contracts";

/** The one declared refusal code (Appendix C step 5, Appendix F). */
export const COMMAND_POLICY_DENIAL_CODE = "change.command.not-allowed" as const;

/** One command the policy decides over: a cited vector, its cwd and its origin. */
export type CommandPolicyRequest = {
  readonly argv: readonly string[];
  /** The declared working directory, relative to the worktree; `.` is the root. */
  readonly cwd: string;
  readonly origin: ContractCommandOrigin | undefined;
  /** Argument-vector prefixes the repository declares; a change never widens it. */
  readonly allowlist: readonly (readonly string[])[];
  readonly worktreeRoot: string;
};

/** Why a vector was refused; every reason names the same declared code. */
export type CommandPolicyRefusalReason =
  | "origin-absent"
  | "argv-empty"
  | "cwd-absolute"
  | "cwd-outside-worktree"
  | "not-on-allowlist";

/** The decision: the vector may run, or the one code with its named reason. */
export type CommandPolicyDecision =
  | {
      readonly allowed: true;
      readonly argv: readonly string[];
      readonly cwd: string;
      readonly origin: ContractCommandOrigin;
    }
  | {
      readonly allowed: false;
      readonly code: typeof COMMAND_POLICY_DENIAL_CODE;
      readonly reason: CommandPolicyRefusalReason;
      readonly detail: string;
    };

const refusal = (
  reason: CommandPolicyRefusalReason,
  detail: string,
): CommandPolicyDecision => ({
  allowed: false,
  code: COMMAND_POLICY_DENIAL_CODE,
  reason,
  detail,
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
): { readonly ok: true; readonly value: string } | { readonly ok: false; readonly reason: "cwd-absolute" | "cwd-outside-worktree" } => {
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

/**
 * Decide one command against the declared policy.
 *
 * Total and pure: every branch returns a decision, and an absent origin, an
 * empty vector, a cwd outside the worktree and a vector off the allowlist are
 * the four declared reasons. The vector is never executed here and no shell is
 * ever named.
 */
export const decideCommandPolicy = (request: CommandPolicyRequest): CommandPolicyDecision => {
  if (request.origin === undefined) {
    return refusal("origin-absent", "the command declares no origin");
  }
  if (request.argv.length === 0 || request.argv.some((token) => token.length === 0)) {
    return refusal("argv-empty", "a command with no argument vector cannot run");
  }
  if (request.worktreeRoot.trim().length === 0) {
    return refusal(
      "cwd-outside-worktree",
      "the worktree root is not declared, so no cwd is inside it",
    );
  }
  const normalized = normalizeCwd(request.cwd);
  if (!normalized.ok) {
    return normalized.reason === "cwd-absolute"
      ? refusal("cwd-absolute", `the declared cwd ${request.cwd} is an absolute path`)
      : refusal(
          "cwd-outside-worktree",
          `the declared cwd ${request.cwd} resolves outside the worktree`,
        );
  }
  if (!request.allowlist.some((entry) => matchesPrefix(entry, request.argv))) {
    return refusal(
      "not-on-allowlist",
      `the vector ${request.argv.join(" ")} matches no declared allowlist prefix`,
    );
  }
  return {
    allowed: true,
    argv: request.argv,
    cwd: normalized.value,
    origin: request.origin,
  };
};
