/**
 * `@delivery-os/adapters/git` — the dedicated branch/checkout seam (GH-183 F-9/
 * F-10, PIN-16).
 *
 * The only spawn surface for closeout branch and checkout operations, and (GH-
 * 404 F-1) for worktree creation: `addWorktree` creates a LINKED worktree on a
 * new branch with fixed argv, no shell, no network, local only, and NO force
 * flag — a git refusal is a refusal. Fixed
 * argv, no shell, no network, local-only; every child process is bounded by
 * `CLOSEOUT_OPERATION_TIMEOUT_MS` (or an injected short override) with
 * `SIGKILL`. The read-only `repo` metadata reader is untouched and never gains
 * a spawn surface.
 */
import { execFile, execFileSync } from "node:child_process";
import { rmSync } from "node:fs";
import { resolve, sep } from "node:path";
import {
  CAPSULE_MAX_DIFF_BYTES as CLOSEOUT_DIFF_MAX_BYTES,
  CLOSEOUT_OPERATION_TIMEOUT_MS,
  PROTECTED_REF_NAMES,
} from "@delivery-os/core/contracts";
import type { InstallSourceRunner } from "./install-source.js";

/** One child-runner result; a non-zero exit is data, not a throw. */
export type GitChildRunnerResult = {
  readonly stdout: string;
  readonly stderr: string;
  readonly status: number;
  readonly timedOut: boolean;
};

/** The injectable child-process seam (production default: `execFile`). */
export type GitChildRunner = (
  file: string,
  args: readonly string[],
  options: {
    readonly timeout: number;
    readonly killSignal: "SIGKILL";
    readonly cwd?: string;
    readonly maxBuffer?: number;
  },
) => Promise<GitChildRunnerResult>;

/** The checkout classification (F-9). */
export type GitCheckoutFacts = {
  readonly state:
    | "delivery-branch"
    | "detached-at-delivery-head"
    | "base"
    | "unrelated"
    | "missing";
  readonly branch?: string;
  readonly head?: string;
};

/** One local branch fact. */
export type GitBranchFacts = {
  readonly name: string;
  readonly head: string;
};

/** The safety facts the plan queries. */
export type GitSafetyFacts = {
  readonly clean: boolean;
  readonly baseRefResolves: boolean;
  readonly checkedOutElsewhere: boolean;
};

/** A local mutation outcome (never a throw across the port). */
export type GitMutationResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly code: "plan-restriction" | "closeout.branch.unsafe";
      readonly detail: string;
    };

/**
 * One worktree creation outcome (GH-404 F-1, NFR-1): a typed refusal for every
 * git refusal — zero retries, zero fallbacks, zero overrides, no force path.
 * The created worktree is DETACHED at the base tip (review Decision 1).
 */
export type GitWorktreeAddResult =
  | { readonly ok: true; readonly path: string; readonly base: string }
  | {
      readonly ok: false;
      /** `plan-restriction` is the seam's own input validation; `worktree-add-refused` is a git refusal. */
      readonly code: "plan-restriction" | "worktree-add-refused";
      readonly detail: string;
    };

/** One bounded merged-diff read (GH-240 F-5). */
export type GitMergedDiffRead = {
  readonly text: string;
  readonly files: number;
  readonly truncated: boolean;
};

/** Construction input for the git seam. */
export type GitBranchSeamOptions = {
  /** Production default is the closeout operation timeout; tests may shorten it. */
  readonly timeoutMs?: number;
  /** The repository working directory; production omits it (process cwd). */
  readonly cwd?: string;
  /** Test-only child-process injection; never changes the fixed argv allowlist. */
  readonly childRunner?: GitChildRunner;
};

/** The bounded git branch/checkout seam. */
export type GitWorktreeFact = {
  readonly path: string;
  readonly branch?: string;
  readonly head?: string;
  readonly locked: boolean;
};

/** One uncommitted worktree entry read from `status --porcelain` (GH-586). */
export type GitWorktreeUncommittedEntry = {
  readonly path: string;
  /** The original path of a rename/copy entry; absent for other entries. */
  readonly sourcePath?: string;
  readonly status: string;
  readonly untracked: boolean;
  readonly deleted: boolean;
};

/** The uncommitted-entry listing outcome (GH-586). */
export type GitWorktreeUncommittedListing =
  | { readonly ok: true; readonly entries: readonly GitWorktreeUncommittedEntry[] }
  | { readonly ok: false; readonly code: string; readonly detail: string };

export type GitBranchSeam = {
  readonly readCheckout: (input: {
    readonly deliveryBranch: string;
    readonly baseRef: string;
    readonly deliveryHead?: string;
  }) => Promise<GitCheckoutFacts>;
  readonly listBranches: (input: {
    readonly workItemRef: string;
  }) => Promise<readonly GitBranchFacts[]>;
  readonly readBranch: (input: { readonly branch: string }) => Promise<GitBranchFacts | undefined>;
  /**
   * Count commits reachable from `ref` but not from `since` (fixed argv,
   * read-only `rev-list --count`). Absent when either ref is unsafe or the
   * history read does not resolve.
   */
  readonly countCommits: (input: {
    readonly ref: string;
    readonly since?: string;
  }) => Promise<number | undefined>;
  readonly isCheckedOutElsewhere: (input: { readonly branch: string }) => Promise<boolean>;
  /** List local worktrees from `worktree list --porcelain` (read-only). */
  readonly listWorktrees: () => Promise<readonly GitWorktreeFact[]>;
  /**
   * Create one LINKED worktree DETACHED at the tip of the given base branch
   * (GH-404 F-1, NFR-1; review Decision 1 — NO lane branch is ever created;
   * the lane's own lifecycle creates its delivery branch inside the
   * worktree): fixed argv, no shell, local only, NO force flag. Every git
   * refusal — the path exists, an unsafe parent, anything else — surfaces as
   * a typed refusal: zero retries, zero fallbacks, zero overrides.
   */
  readonly addWorktree: (input: {
    readonly path: string;
    readonly baseRef: string;
  }) => Promise<GitWorktreeAddResult>;
  /** The repository's top-level working directory (local read only). */
  readonly currentWorktreePath: () => Promise<string | undefined>;
  /**
   * Whether one worktree path is clean (read-only, fixed argv). `exclude`
   * names literal/glob pathspecs removed from the observation (GH-404 F-19:
   * the lane's own swept paths must not make its worktree look dirty at plan
   * time); the apply-time pre-removal observation passes no exclusion.
   */
  readonly isWorktreeClean: (input: {
    readonly path: string;
    readonly exclude?: readonly string[];
  }) => Promise<boolean>;
  /**
   * List one worktree's uncommitted entries (GH-586): fixed argv, no shell,
   * `git -C <path> status --porcelain=v1 -z --untracked-files=all`. NUL
   * separation preserves quoted, spaced, non-ASCII and rename/copy paths. An
   * unsafe, absolute, escaping or unreadable listing is a typed refusal.
   */
  readonly readUncommittedWorktreeEntries: (input: {
    readonly path: string;
  }) => Promise<GitWorktreeUncommittedListing>;
  /**
   * Restore tracked and staged index entries to HEAD without a force flag and
   * remove the preserved untracked entries (GH-586): fixed argv, no shell,
   * local only.
   */
  readonly restorePreservedWorktree: (input: {
    readonly path: string;
    readonly trackedPaths: readonly string[];
    readonly untrackedPaths: readonly string[];
  }) => Promise<GitMutationResult>;
  /**
   * One bounded added-line read of a recorded squash landing: fixed argv,
   * no shell, local only. Absent refs are a classified absence, never a throw.
   */
  readonly readMergedDiff: (input: {
    readonly squashSha: string;
    readonly maxBytes?: number;
  }) => Promise<GitMergedDiffRead | undefined>;
  /**
   * Remove one local worktree with a fixed argv array: no shell string, no
   * force flag, and local-only. A git refusal is a refusal.
   */
  readonly removeWorktree: (input: {
    readonly path: string;
    readonly expectedHead?: string;
  }) => Promise<GitMutationResult>;
  readonly isClean: () => Promise<boolean>;
  /**
   * The merge base of `HEAD` and one base ref (GH-435 F-6, DM-6): one bounded
   * fixed-argv `git merge-base` read. An unsafe or unrelated base yields
   * `undefined`, never a guessed commit.
   */
  readonly mergeBase: (input: { readonly baseRef: string }) => Promise<string | undefined>;
  /**
   * One bounded committed-blob read at one ref (GH-435 F-6, DM-6): a fixed-argv
   * `git show <ref>:<path>` with a validated ref and path, so the command policy
   * reads its declaration from the merge base and never from the working tree.
   */
  readonly readCommittedBlobAt: (input: {
    readonly ref: string;
    readonly path: string;
    readonly maxBytes?: number;
  }) => Promise<string | undefined>;
  /**
   * The working tree's changed paths since one ref (GH-435 AC-F5-4): one
   * bounded fixed-argv `git diff --name-only` read, so the preflight's
   * changed-literal set is derived from the change's own diff.
   */
  readonly changedPathsSince: (input: {
    readonly ref: string;
    readonly maxBytes?: number;
  }) => Promise<readonly string[] | undefined>;
  /**
   * The deleted paths since one ref (GH-584): one bounded fixed-argv
   * `git diff --diff-filter=D --name-only` read, so a deleted diff path is
   * stored as `edit: delete` rather than a write path that no longer exists.
   */
  readonly deletedPathsSince: (input: {
    readonly ref: string;
    readonly maxBytes?: number;
  }) => Promise<readonly string[] | undefined>;
  /**
   * The changed lines since one ref (GH-435 F-23): one bounded fixed-argv
   * `git diff --unified=0` read, so the changed-literal set includes literals
   * changed inside a file and not only the changed file names.
   */
  readonly changedDiffSince: (input: {
    readonly ref: string;
    readonly maxBytes?: number;
    /** Restrict the diff to these repository-relative paths (F-23). */
    readonly paths?: readonly string[];
  }) => Promise<readonly string[] | undefined>;
  /**
   * The full message of one commit (GH-435 F-4): one bounded fixed-argv
   * `git log -1 --format=%B` read, so the lint reads the trailer the writing
   * commit carries without a second git path. With a `path`, the read is the
   * last commit that touched that path (GH-435 N-2), still one bounded read.
   */
  readonly readCommitMessage: (input: {
    readonly ref: string;
    readonly path?: string;
    readonly maxBytes?: number;
  }) => Promise<string | undefined>;
  /**
   * The ordered commit messages touching one path, newest-first, bounded to at
   * most 20 commits and a 64 KiB read cap (one fixed-argv `git log` read).
   */
  readonly readPathCommitMessages: (input: {
    readonly ref: string;
    readonly path: string;
    readonly maxCommits?: number;
    readonly maxBytes?: number;
  }) => Promise<readonly string[] | undefined>;
  readonly resolveRef: (input: { readonly ref: string }) => Promise<boolean>;
  readonly restoreCheckout: (input: { readonly baseRef: string }) => Promise<GitMutationResult>;
  readonly deleteBranch: (input: {
    readonly branch: string;
    /** When supplied, the branch head is re-read and must still match. */
    readonly expectedHead?: string;
  }) => Promise<GitMutationResult>;
};

const REF_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._/-]*$/;
const FORBIDDEN_REF = /(\.\.|~|\^|:|\?|\*|\[|\\|\s)/;
/** The bounded git stderr tail a worktree refusal surfaces (GH-404 F-25). */
const GIT_REFUSAL_STDERR_TAIL_CHARS = 400;
const isSafeRef = (value: string): boolean =>
  REF_PATTERN.test(value) && !FORBIDDEN_REF.test(value) && !value.startsWith("-");

const isSafeRelativeWorktreePath = (value: string): boolean =>
  value.length > 0 &&
  !value.startsWith("/") &&
  !value.startsWith("-") &&
  !value.includes("\\") &&
  !value.includes("\0") &&
  !value.split("/").some((segment) => segment.length === 0 || segment === "." || segment === "..");

const resolveWithinWorktree = (worktreePath: string, relativePath: string): string | undefined => {
  if (!isSafeRelativeWorktreePath(relativePath)) return undefined;
  const root = resolve(worktreePath);
  const target = resolve(root, relativePath);
  if (target !== root && !target.startsWith(`${root}${sep}`)) return undefined;
  return target;
};

const unquoteGitPath = (value: string): string | undefined => {
  if (!value.startsWith('"')) return value;
  if (value.length < 2 || !value.endsWith('"')) return undefined;
  const bytes: number[] = [];
  const encoder = new TextEncoder();
  const end = value.length - 1;
  let index = 1;
  while (index < end) {
    const character = value[index];
    if (character === undefined) return undefined;
    if (character !== "\\") {
      const codePoint = value.codePointAt(index);
      if (codePoint === undefined) return undefined;
      const literal = String.fromCodePoint(codePoint);
      for (const byte of encoder.encode(literal)) bytes.push(byte);
      index += literal.length;
      continue;
    }
    index += 1;
    if (index >= end) return undefined;
    const escaped = value[index];
    if (escaped === undefined) return undefined;
    index += 1;
    switch (escaped) {
      case "a":
        bytes.push(0x07);
        break;
      case "b":
        bytes.push(0x08);
        break;
      case "t":
        bytes.push(0x09);
        break;
      case "n":
        bytes.push(0x0a);
        break;
      case "v":
        bytes.push(0x0b);
        break;
      case "f":
        bytes.push(0x0c);
        break;
      case "r":
        bytes.push(0x0d);
        break;
      case '"':
        bytes.push(0x22);
        break;
      case "\\":
        bytes.push(0x5c);
        break;
      default: {
        if (!/^[0-7]$/u.test(escaped)) return undefined;
        let digits = escaped;
        while (digits.length < 3) {
          const next = value[index];
          if (next === undefined || !/^[0-7]$/u.test(next)) break;
          digits += next;
          index += 1;
        }
        bytes.push(Number.parseInt(digits, 8) & 0xff);
      }
    }
  }
  return Buffer.from(bytes).toString("utf8");
};

const legacyRenamePaths = (
  spec: string,
): { readonly path: string; readonly sourcePath: string } | undefined => {
  let inQuotes = false;
  let escaped = false;
  for (let index = 0; index < spec.length; index += 1) {
    const character = spec[index];
    if (character === undefined) continue;
    if (escaped) {
      escaped = false;
      continue;
    }
    if (inQuotes && character === "\\") {
      escaped = true;
      continue;
    }
    if (character === '"') {
      inQuotes = !inQuotes;
      continue;
    }
    if (!inQuotes && spec.startsWith(" -> ", index)) {
      const source = unquoteGitPath(spec.slice(0, index));
      const destination = unquoteGitPath(spec.slice(index + 4));
      return source === undefined || destination === undefined
        ? undefined
        : { path: destination, sourcePath: source };
    }
  }
  return undefined;
};

const uncommittedEntryOf = (
  status: string,
  path: string,
  sourcePath: string | undefined,
): GitWorktreeUncommittedEntry | GitWorktreeUncommittedListing => {
  if (!isSafeRelativeWorktreePath(path)) {
    return {
      ok: false,
      code: "closeout.branch.unsafe",
      detail: `unsafe uncommitted entry path ${path}`,
    };
  }
  if (sourcePath !== undefined && !isSafeRelativeWorktreePath(sourcePath)) {
    return {
      ok: false,
      code: "closeout.branch.unsafe",
      detail: `unsafe uncommitted entry source path ${sourcePath}`,
    };
  }
  return {
    path,
    status,
    untracked: status === "??",
    deleted: status.includes("D"),
    ...(sourcePath === undefined ? {} : { sourcePath }),
  };
};

const parseNullSeparatedUncommittedListing = (stdout: string): GitWorktreeUncommittedListing => {
  const entries: GitWorktreeUncommittedEntry[] = [];
  const records = stdout.split("\0");
  for (let index = 0; index < records.length; index += 1) {
    const raw = records[index];
    if (raw === undefined || raw.length === 0) continue;
    if (raw.length < 4 || raw[2] !== " ") {
      return { ok: false, code: "closeout.branch.unsafe", detail: "malformed worktree status" };
    }
    const status = raw.slice(0, 2);
    const path = raw.slice(3);
    let sourcePath: string | undefined;
    if (status.includes("R") || status.includes("C")) {
      const source = records[index + 1];
      if (source === undefined || source.length === 0) {
        return {
          ok: false,
          code: "closeout.branch.unsafe",
          detail: `malformed worktree status entry ${path}`,
        };
      }
      sourcePath = source;
      index += 1;
    }
    const entry = uncommittedEntryOf(status, path, sourcePath);
    if ("ok" in entry) return entry;
    entries.push(entry);
  }
  return { ok: true, entries: entries.sort((left, right) => left.path.localeCompare(right.path)) };
};

const parseLegacyUncommittedListing = (stdout: string): GitWorktreeUncommittedListing => {
  const entries: GitWorktreeUncommittedEntry[] = [];
  for (const raw of stdout.split(/\r?\n/u)) {
    if (raw.length === 0) continue;
    if (raw.length < 4 || raw[2] !== " ") {
      return { ok: false, code: "closeout.branch.unsafe", detail: "malformed worktree status" };
    }
    const status = raw.slice(0, 2);
    const spec = raw.slice(3);
    let path: string | undefined;
    let sourcePath: string | undefined;
    if (status.includes("R") || status.includes("C")) {
      const rename = legacyRenamePaths(spec);
      if (rename === undefined) {
        return {
          ok: false,
          code: "closeout.branch.unsafe",
          detail: `malformed worktree status entry ${spec}`,
        };
      }
      path = rename.path;
      sourcePath = rename.sourcePath;
    } else {
      path = unquoteGitPath(spec);
    }
    if (path === undefined) {
      return {
        ok: false,
        code: "closeout.branch.unsafe",
        detail: `malformed worktree status entry ${spec}`,
      };
    }
    const entry = uncommittedEntryOf(status, path, sourcePath);
    if ("ok" in entry) return entry;
    entries.push(entry);
  }
  return { ok: true, entries: entries.sort((left, right) => left.path.localeCompare(right.path)) };
};

const parseUncommittedListing = (stdout: string): GitWorktreeUncommittedListing =>
  stdout.includes("\0")
    ? parseNullSeparatedUncommittedListing(stdout)
    : parseLegacyUncommittedListing(stdout);

const execFileRunner: GitChildRunner = (file, args, options) =>
  new Promise((resolve) => {
    execFile(
      file,
      [...args],
      {
        timeout: options.timeout,
        killSignal: options.killSignal,
        encoding: "utf8",
        ...(options.maxBuffer === undefined ? {} : { maxBuffer: options.maxBuffer }),
        ...(options.cwd === undefined ? {} : { cwd: options.cwd }),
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
  });

const timeoutFailure = (): GitChildRunnerResult => ({
  stdout: "",
  stderr: "git operation timed out",
  status: 124,
  timedOut: true,
});

const withTimeout = async (
  runner: GitChildRunner,
  file: string,
  args: readonly string[],
  timeout: number,
  cwd: string | undefined,
  maxBuffer?: number,
): Promise<GitChildRunnerResult> => {
  const operation = runner(file, args, {
    timeout,
    killSignal: "SIGKILL",
    ...(cwd === undefined ? {} : { cwd }),
    ...(maxBuffer === undefined ? {} : { maxBuffer }),
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<GitChildRunnerResult>((resolve) => {
    timer = setTimeout(() => resolve(timeoutFailure()), timeout);
  });
  try {
    return await Promise.race([operation, timeoutPromise]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
};

const branchConvention = (workItemRef: string): RegExp =>
  new RegExp(`^[a-z][a-z0-9-]*/${workItemRef.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/.+$`);

/** One parsed porcelain block's raw fields (GH-404 F-10). */
export type ParsedWorktreeBlock = {
  readonly path: string;
  readonly branch?: string;
  readonly head?: string;
  readonly bare: boolean;
  readonly locked: boolean;
};

/** The linked-only listing: the main checkout excluded structurally, linked worktrees in listing order. */
export type WorktreeListing = {
  /** The main checkout's path, when the listing contains a non-bare main entry. */
  readonly mainCheckoutPath?: string;
  readonly linked: readonly GitWorktreeFact[];
};

const normalizeListingPath = (value: string): string => value.replace(/\/+$/u, "");

const mainGitDirOf = (checkoutPath: string): string => `${normalizeListingPath(checkoutPath)}/.git`;

/**
 * Parse one `worktree list --porcelain` output with the POSITION-INDEPENDENT
 * linked-only reading (GH-404 F-10, DEC-5; review F-12): a porcelain block is
 * the main checkout exactly when ITS OWN git directory equals the
 * repository's common directory. The default resolver encodes the standard
 * layout (`<checkout>/.git`); the seam passes a resolver that RESOLVES each
 * block's real git directory (one bounded `rev-parse --absolute-git-dir` per
 * block) so separate-git-dir and submodule main checkouts classify correctly.
 * The main checkout is excluded from the linked inventory and linked
 * worktrees are included regardless of block order. `commonDir` must be the
 * absolute common directory (the seam reads it with
 * `rev-parse --path-format=absolute --git-common-dir`).
 */
export const parseWorktreeListing = (
  porcelain: string,
  commonDir: string,
  resolveGitDir: (checkoutPath: string) => string = mainGitDirOf,
): WorktreeListing => {
  const commonDirPath = normalizeListingPath(commonDir);
  const linked: GitWorktreeFact[] = [];
  let mainCheckoutPath: string | undefined;
  for (const block of porcelain.split("\n\n")) {
    const lines = block.split("\n");
    const path = lines.find((line) => line.startsWith("worktree "))?.slice("worktree ".length);
    if (path === undefined || path.trim().length === 0) continue;
    const bare = lines.some((line) => line === "bare");
    // A bare repository row is neither the main checkout nor a linked
    // worktree: it is skipped entirely (the delivered positional reading
    // dropped it the same way).
    if (bare) continue;
    if (normalizeListingPath(resolveGitDir(normalizeListingPath(path))) === commonDirPath) {
      mainCheckoutPath = normalizeListingPath(path);
      continue;
    }
    const head = lines.find((line) => line.startsWith("HEAD "))?.slice("HEAD ".length);
    const branch = lines
      .find((line) => line.startsWith("branch refs/heads/"))
      ?.slice("branch refs/heads/".length);
    linked.push({
      path: normalizeListingPath(path),
      ...(branch === undefined ? {} : { branch }),
      ...(head === undefined ? {} : { head }),
      locked: lines.some((line) => line === "locked" || line.startsWith("locked ")),
    });
  }
  return {
    ...(mainCheckoutPath === undefined ? {} : { mainCheckoutPath }),
    linked,
  };
};

/** Build the bounded git seam over an injected (or production) child runner. */
export const createGitBranchSeam = (options: GitBranchSeamOptions = {}): GitBranchSeam => {
  const timeoutMs = options.timeoutMs ?? CLOSEOUT_OPERATION_TIMEOUT_MS;
  const runner = options.childRunner ?? execFileRunner;

  const git = async (args: readonly string[], maxBuffer?: number): Promise<GitChildRunnerResult> =>
    withTimeout(runner, "git", args, timeoutMs, options.cwd, maxBuffer);

  const stdoutOrThrow = async (args: readonly string[], operation: string): Promise<string> => {
    const result = await git(args);
    if (result.status !== 0) {
      throw new Error(`git ${operation} failed (${result.timedOut ? "timeout" : result.status})`);
    }
    return result.stdout;
  };

  // F-12: resolve every porcelain block's OWN git directory (one bounded
  // `rev-parse --absolute-git-dir` per block) so separate-git-dir and
  // submodule main checkouts classify by resolved equality, not layout.
  const resolveBlockGitDirs = async (
    porcelain: string,
  ): Promise<(checkoutPath: string) => string> => {
    const resolved = new Map<string, string>();
    for (const block of porcelain.split("\n\n")) {
      const path = block
        .split("\n")
        .find((line) => line.startsWith("worktree "))
        ?.slice("worktree ".length);
      if (path === undefined || path.trim().length === 0) continue;
      const dir = await git(["-C", path.trim(), "rev-parse", "--absolute-git-dir"]);
      if (dir.status === 0) resolved.set(path.trim(), dir.stdout.trim());
    }
    return (checkoutPath: string) => resolved.get(checkoutPath) ?? mainGitDirOf(checkoutPath);
  };

  const restore = async (value: string): Promise<GitMutationResult> => {
    if (!isSafeRef(value)) {
      return { ok: false, code: "plan-restriction", detail: "unsafe base ref" };
    }
    const result = await git(["checkout", value]);
    if (result.status === 0) return { ok: true };
    return {
      ok: false,
      code: result.timedOut ? "closeout.branch.unsafe" : "plan-restriction",
      detail: result.timedOut ? "checkout timed out" : `checkout failed (${result.status})`,
    };
  };

  const readBranchFact = async (branch: string): Promise<GitBranchFacts | undefined> => {
    if (!isSafeRef(branch)) return undefined;
    const result = await git(["rev-parse", "--verify", `refs/heads/${branch}`]);
    if (result.status !== 0) return undefined;
    return { name: branch, head: result.stdout.trim() };
  };

  const remove = async (branch: string, expectedHead?: string): Promise<GitMutationResult> => {
    if (!isSafeRef(branch)) {
      return { ok: false, code: "plan-restriction", detail: "unsafe branch name" };
    }
    // Defense in depth: the protected set is never deletable even if a caller
    // bypasses the planner's predicate.
    if ((PROTECTED_REF_NAMES as readonly string[]).includes(branch)) {
      return { ok: false, code: "closeout.branch.unsafe", detail: "protected ref" };
    }
    // Re-read the local head immediately before the destructive command. A head
    // that moved after planning must never be force-deleted.
    if (expectedHead !== undefined) {
      const current = await readBranchFact(branch);
      if (current === undefined || current.head !== expectedHead) {
        return {
          ok: false,
          code: "closeout.branch.unsafe",
          detail: "branch head changed before deletion",
        };
      }
    }
    const result = await git(["branch", "-D", branch]);
    if (result.status === 0) return { ok: true };
    return {
      ok: false,
      code: result.timedOut ? "closeout.branch.unsafe" : "plan-restriction",
      detail: result.timedOut
        ? "branch delete timed out"
        : `branch delete failed (${result.status})`,
    };
  };

  return {
    readCheckout: async (input) => {
      try {
        const branch = (
          await stdoutOrThrow(["rev-parse", "--abbrev-ref", "HEAD"], "read-checkout")
        ).trim();
        const head = (await stdoutOrThrow(["rev-parse", "HEAD"], "read-head")).trim();
        if (branch === input.baseRef) return { state: "base", head };
        if (branch === input.deliveryBranch) {
          return { state: "delivery-branch", branch, head };
        }
        if (branch === "HEAD") {
          return input.deliveryHead !== undefined && head === input.deliveryHead
            ? { state: "detached-at-delivery-head", head }
            : { state: "unrelated", head };
        }
        return { state: "unrelated", branch, head };
      } catch {
        return { state: "missing" };
      }
    },
    listBranches: async (input) => {
      const output = await stdoutOrThrow(
        ["for-each-ref", "--format=%(refname:short) %(objectname)", "refs/heads"],
        "list-branches",
      );
      const pattern = branchConvention(input.workItemRef);
      return output
        .split("\n")
        .flatMap((line) => {
          const [name, head] = line.trim().split(" ");
          if (name === undefined || head === undefined || !pattern.test(name)) return [];
          return [{ name, head }];
        })
        .sort((left, right) => left.name.localeCompare(right.name));
    },
    readBranch: (input) => readBranchFact(input.branch),
    countCommits: async (input) => {
      if (!isSafeRef(input.ref)) return undefined;
      if (input.since !== undefined && !isSafeRef(input.since)) return undefined;
      const range = input.since === undefined ? input.ref : `${input.since}..${input.ref}`;
      const result = await git(["rev-list", "--count", range]);
      const value = Number.parseInt(result.stdout.trim(), 10);
      return result.status === 0 && Number.isFinite(value) ? value : undefined;
    },
    isCheckedOutElsewhere: async (input) => {
      if (!isSafeRef(input.branch)) return false;
      const porcelain = await stdoutOrThrow(["worktree", "list", "--porcelain"], "worktrees");
      const listing = parseWorktreeListing(
        porcelain,
        (
          await stdoutOrThrow(
            ["rev-parse", "--path-format=absolute", "--git-common-dir"],
            "common-dir",
          )
        ).trim(),
        await resolveBlockGitDirs(porcelain),
      );
      return listing.linked.some((fact) => fact.branch === input.branch);
    },
    currentWorktreePath: async () => {
      try {
        return (await stdoutOrThrow(["rev-parse", "--show-toplevel"], "top-level")).trim();
      } catch {
        return undefined;
      }
    },
    isWorktreeClean: async (input) => {
      if (!input.path.startsWith("/") || input.path.includes("\0")) return false;
      const excludes = (input.exclude ?? []).map((entry) => `:(exclude)${entry}`);
      const result = await git([
        "-C",
        input.path,
        "status",
        "--porcelain",
        ...(excludes.length === 0 ? [] : ["--", ".", ...excludes]),
      ]);
      return result.status === 0 && result.stdout.trim().length === 0;
    },
    readUncommittedWorktreeEntries: async (input) => {
      if (!input.path.startsWith("/") || input.path.includes("\0")) {
        return { ok: false, code: "closeout.branch.unsafe", detail: "unsafe worktree path" };
      }
      const result = await git([
        "-C",
        input.path,
        "status",
        "--porcelain=v1",
        "-z",
        "--untracked-files=all",
      ]);
      if (result.status !== 0) {
        return {
          ok: false,
          code: "closeout.branch.unsafe",
          detail: `worktree status failed (${result.timedOut ? "timeout" : String(result.status)})`,
        };
      }
      return parseUncommittedListing(result.stdout);
    },
    restorePreservedWorktree: async (input) => {
      if (!input.path.startsWith("/") || input.path.includes("\0")) {
        return { ok: false, code: "closeout.branch.unsafe", detail: "unsafe worktree path" };
      }
      const tracked = [...new Set(input.trackedPaths)];
      const untracked = [...new Set(input.untrackedPaths)];
      for (const entry of [...tracked, ...untracked]) {
        if (resolveWithinWorktree(input.path, entry) === undefined) {
          return {
            ok: false,
            code: "closeout.branch.unsafe",
            detail: `unsafe uncommitted entry path ${entry}`,
          };
        }
      }
      if (tracked.length > 0) {
        const restored = await git([
          "-C",
          input.path,
          "restore",
          "--source=HEAD",
          "--staged",
          "--worktree",
          "--",
          ...tracked,
        ]);
        if (restored.status !== 0) {
          return {
            ok: false,
            code: "closeout.branch.unsafe",
            detail: `the tracked and staged entries could not be restored to HEAD (${restored.timedOut ? "timeout" : String(restored.status)})`,
          };
        }
      }
      for (const entry of untracked) {
        const target = resolveWithinWorktree(input.path, entry);
        if (target === undefined) {
          return { ok: false, code: "closeout.branch.unsafe", detail: `unsafe path ${entry}` };
        }
        try {
          rmSync(target, { force: false, recursive: false });
        } catch (error) {
          return {
            ok: false,
            code: "closeout.branch.unsafe",
            detail: `the preserved untracked entry ${entry} could not be removed (${error instanceof Error ? error.message : String(error)})`,
          };
        }
      }
      return { ok: true };
    },
    readMergedDiff: async (input) => {
      if (!/^[0-9a-f]{40}$/.test(input.squashSha)) return undefined;
      const maxBytes = input.maxBytes ?? CLOSEOUT_DIFF_MAX_BYTES;
      const result = await git(
        ["diff", "--no-color", "--unified=0", `${input.squashSha}^`, input.squashSha],
        maxBytes + 64 * 1024,
      );
      if (result.status !== 0 && result.stdout.length === 0) return undefined;
      const encoded = Buffer.from(result.stdout, "utf8");
      const truncated = encoded.length > maxBytes || result.status !== 0;
      const text = truncated ? encoded.subarray(0, maxBytes).toString("utf8") : result.stdout;
      const files = text.split("\n").filter((line) => line.startsWith("diff --git ")).length;
      return { text, files, truncated };
    },
    listWorktrees: async () => {
      const porcelain = await stdoutOrThrow(["worktree", "list", "--porcelain"], "worktrees");
      const listing = parseWorktreeListing(
        porcelain,
        (
          await stdoutOrThrow(
            ["rev-parse", "--path-format=absolute", "--git-common-dir"],
            "common-dir",
          )
        ).trim(),
        await resolveBlockGitDirs(porcelain),
      );
      return listing.linked;
    },
    addWorktree: async (input) => {
      if (!input.path.startsWith("/") || input.path.includes("\0") || input.path.endsWith("/")) {
        return { ok: false, code: "plan-restriction", detail: "unsafe worktree path" };
      }
      if (!isSafeRef(input.baseRef)) {
        return { ok: false, code: "plan-restriction", detail: "unsafe base ref" };
      }
      const result = await git(["worktree", "add", "--detach", input.path, input.baseRef]);
      if (result.status === 0) {
        return { ok: true, path: input.path, base: input.baseRef };
      }
      // GH-404 F-25: a refusal names the exact worktree path, the bounded git
      // stderr tail and the recovery step — never a bare exit code. A stale
      // registration (the directory removed without `git worktree remove`) is
      // the common cause and is recovered with `git worktree prune`.
      const stderrTail = result.stderr.trim().slice(-GIT_REFUSAL_STDERR_TAIL_CHARS);
      const reason = result.timedOut
        ? `timed out after ${String(timeoutMs)} ms`
        : `exit ${String(result.status)}`;
      return {
        ok: false,
        code: "worktree-add-refused",
        detail:
          `git refused the worktree creation at ${input.path} (${reason})` +
          (stderrTail.length === 0 ? "" : ` stderr: ${stderrTail}`) +
          "; if this path is already registered, run git worktree prune, otherwise remove the named path and retry",
      };
    },
    removeWorktree: async (input) => {
      if (!input.path.startsWith("/") || input.path.includes("\0")) {
        return { ok: false, code: "closeout.branch.unsafe", detail: "unsafe worktree path" };
      }
      // Re-observe head and cleanliness immediately before the destructive argv.
      const worktrees = await git(["worktree", "list", "--porcelain"]);
      if (worktrees.status !== 0) {
        return { ok: false, code: "closeout.branch.unsafe", detail: "worktree list failed" };
      }
      const block = worktrees.stdout
        .split("\n\n")
        .find(
          (entry) =>
            entry.includes(`worktree ${input.path}\n`) || entry.endsWith(`worktree ${input.path}`),
        );
      const head = block
        ?.split("\n")
        .find((line) => line.startsWith("HEAD "))
        ?.slice("HEAD ".length);
      if (input.expectedHead !== undefined && head !== input.expectedHead) {
        return {
          ok: false,
          code: "closeout.branch.unsafe",
          detail: "worktree head changed before removal",
        };
      }
      const clean = await git(["-C", input.path, "status", "--porcelain"]);
      if (clean.status !== 0 || clean.stdout.trim().length > 0) {
        return {
          ok: false,
          code: "closeout.branch.unsafe",
          detail: `the worktree at ${input.path} is dirty or unreadable; clean or remove the named path, or run git worktree prune if it is stale`,
        };
      }
      const result = await git(["worktree", "remove", input.path]);
      return result.status === 0
        ? { ok: true }
        : {
            ok: false,
            code: "closeout.branch.unsafe",
            detail: `git refused the removal of the worktree at ${input.path} (exit ${String(result.status)}); remove the named path or run git worktree prune`,
          };
    },
    isClean: async () => {
      const output = await stdoutOrThrow(["status", "--porcelain"], "status");
      return output.trim().length === 0;
    },
    mergeBase: async (input) => {
      if (!isSafeRef(input.baseRef)) return undefined;
      const result = await git(["merge-base", "HEAD", input.baseRef]);
      if (result.status !== 0) return undefined;
      const sha = result.stdout.trim();
      return /^[0-9a-f]{7,64}$/u.test(sha) ? sha : undefined;
    },
    changedPathsSince: async (input) => {
      if (!isSafeRef(input.ref)) return undefined;
      const result = await git(
        ["diff", "--name-only", "--no-color", `${input.ref}...HEAD`],
        input.maxBytes,
      );
      if (result.status !== 0) return undefined;
      return result.stdout
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line.length > 0);
    },
    deletedPathsSince: async (input) => {
      if (!isSafeRef(input.ref)) return undefined;
      const result = await git(
        ["diff", "--name-only", "--diff-filter=D", "--no-color", `${input.ref}...HEAD`],
        input.maxBytes,
      );
      if (result.status !== 0) return undefined;
      return result.stdout
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line.length > 0);
    },
    readCommitMessage: async (input) => {
      if (!isSafeRef(input.ref)) return undefined;
      const args = ["log", "-1", "--format=%B", input.ref];
      if (input.path !== undefined) {
        const path = input.path;
        if (
          path.length === 0 ||
          path.startsWith("-") ||
          path.includes(":") ||
          path.includes("..") ||
          path.includes("\\")
        ) {
          return undefined;
        }
        args.push("--", path);
      }
      const result = await git(args, input.maxBytes);
      return result.status === 0 ? result.stdout : undefined;
    },
    readPathCommitMessages: async (input) => {
      if (!isSafeRef(input.ref)) return undefined;
      const path = input.path;
      if (
        path.length === 0 ||
        path.startsWith("-") ||
        path.includes(":") ||
        path.includes("..") ||
        path.includes("\\")
      ) {
        return undefined;
      }
      const limit = Math.max(1, Math.min(20, Math.trunc(input.maxCommits ?? 20)));
      const maxBytes = input.maxBytes ?? 64 * 1024;
      const result = await git(
        ["log", "-n", String(limit), "--format=%x1e%B", input.ref, "--", `:(literal)${path}`],
        maxBytes + 64 * 1024,
      );
      if (result.status !== 0) return undefined;
      const encoded = Buffer.from(result.stdout, "utf8");
      const text =
        encoded.length > maxBytes ? encoded.subarray(0, maxBytes).toString("utf8") : result.stdout;
      return text
        .split("\x1e")
        .map((message) => message.replace(/^\n+|\n+$/gu, ""))
        .filter((message) => message.trim().length > 0)
        .slice(0, limit);
    },
    changedDiffSince: async (input) => {
      if (!isSafeRef(input.ref)) return undefined;
      const args = ["diff", "--no-color", "--unified=0", `${input.ref}...HEAD`];
      if (input.paths !== undefined && input.paths.length > 0) {
        const safe = input.paths.filter(
          (path) =>
            path.length > 0 &&
            !path.startsWith("-") &&
            !path.includes("..") &&
            !path.includes(":") &&
            !path.includes("\\"),
        );
        if (safe.length === 0) return undefined;
        args.push("--", ...safe);
      }
      const result = await git(args, input.maxBytes);
      if (result.status !== 0) return undefined;
      return result.stdout
        .split("\n")
        .filter((line) => line.startsWith("+") || line.startsWith("-"))
        .filter((line) => !line.startsWith("+++") && !line.startsWith("---"));
    },
    readCommittedBlobAt: async (input) => {
      if (!isSafeRef(input.ref)) return undefined;
      const path = input.path;
      if (
        path.length === 0 ||
        path.startsWith("-") ||
        path.includes(":") ||
        path.includes("..") ||
        path.includes("\\")
      ) {
        return undefined;
      }
      const result = await git(["show", `${input.ref}:${path}`], input.maxBytes);
      return result.status === 0 ? result.stdout : undefined;
    },
    resolveRef: async (input) => {
      if (!isSafeRef(input.ref)) return false;
      const result = await git(["rev-parse", "--verify", input.ref]);
      return result.status === 0;
    },
    restoreCheckout: (input) => restore(input.baseRef),
    deleteBranch: (input) =>
      remove(input.branch, input.expectedHead === undefined ? undefined : input.expectedHead),
  };
};

export {
  type CommitChildRunner,
  type CommitChildRunnerResult,
  createGitCommitSeam,
  type GitCommitSeamOptions,
  readCommittedFile,
} from "./commit.js";
export {
  createGitLandedDiffReadPort,
  type GitLandedDiffPortOptions,
  type LandedDiffChildRunner,
  type LandedDiffChildRunnerResult,
} from "./landed-diff.js";
export {
  createGitFetchSeam,
  FETCH_DEFAULT_TIMEOUT_MS,
  type GitFetchChildRunner,
  type GitFetchRunnerResult,
  type GitFetchSeam,
  type GitFetchSeamOptions,
} from "./fetch.js";
export {
  createInstallSourceRead,
  type InstallSourceRead,
  type InstallSourceRunner,
  type InstallSourceRunnerResult,
} from "./install-source.js";
export {
  createGitMergeSeam,
  type GitMergeSeam,
  type GitMergeSeamOptions,
  MERGE_SEAM_OPERATIONS,
  type MergeChildRunner,
  type MergeChildRunnerResult,
  type MergeGitLandResult,
  type MergeGitRefreshResult,
  type MergeGitSyncResult,
} from "./merge.js";
export {
  createGitTreeReadPort,
  type GitTreeReadPortOptions,
} from "./product-tree.js";
export {
  createGitPushSeam,
  type GitPushChildRunner,
  type GitPushOutcome,
  type GitPushRunnerResult,
  type GitPushSeam,
  type GitPushSeamOptions,
  PUSH_DEFAULT_TIMEOUT_MS,
} from "./push.js";
export {
  createWatchdogGitSeam,
  parseWatchdogStatus,
  type WatchdogGitSeam,
  type WatchdogGitSeamOptions,
} from "./watchdog.js";

/**
 * The synchronous local runner the install source reads consume (GH-415 DM-7).
 *
 * Fixed argv, no shell, no network, a bounded output buffer, and a non-zero
 * exit reported as data. The install source module takes this by injection, so
 * its own text stays free of a spawn token.
 */
export const processGitRunner: InstallSourceRunner = (file, args, options) => {
  try {
    const stdout = execFileSync(file, [...args], {
      cwd: options.cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 10_000,
      maxBuffer: 4 * 1024 * 1024,
    });
    return { stdout, status: 0 };
  } catch (error) {
    const status =
      typeof (error as { readonly status?: unknown }).status === "number"
        ? (error as { readonly status: number }).status
        : 1;
    return { stdout: "", status };
  }
};
