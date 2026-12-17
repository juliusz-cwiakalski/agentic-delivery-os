/**
 * `@delivery-os/adapters/git` merge seam (GH-225 F-7, F-8, GAP-14).
 *
 * The only spawn surface for the merge transaction's git mutations: local
 * bounded reads, exactly one rebase-refresh attempt, one squash landing, and
 * branch deletion. Fixed argv, no shell, no network, no remotes. The operation
 * union is the declared contract set and contains no force-capable variant.
 */
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { open, writeFile } from "node:fs/promises";
import { isAbsolute, resolve } from "node:path";
import {
  MERGE_GIT_OPERATIONS,
  type MergeGitOperation,
  PROTECTED_REF_NAMES,
} from "@delivery-os/core/contracts";

/** One child-runner result; a non-zero exit is data, not a throw. */
export type MergeChildRunnerResult = {
  readonly stdout: string;
  readonly stderr: string;
  readonly status: number;
  readonly timedOut: boolean;
};

/** The injectable child-process seam (production default: `execFile`). */
export type MergeChildRunner = (
  file: string,
  args: readonly string[],
  options: {
    readonly timeout: number;
    readonly killSignal: "SIGKILL";
    readonly cwd?: string;
  },
) => Promise<MergeChildRunnerResult>;

/** Construction input for the merge seam. */
export type GitMergeSeamOptions = {
  readonly timeoutMs?: number;
  readonly cwd?: string;
  readonly childRunner?: MergeChildRunner;
};

/** The single refresh attempt's outcome. */
/** The append-only sync merge's outcome (GH-412 F-5, DEC-5). */
type ResolvedFrontMatterLine = "last_updated" | "related_changes";

type SyncResolvedEntry = {
  readonly path: string;
  readonly lines: readonly ResolvedFrontMatterLine[];
};

export type MergeGitSyncResult =
  | {
      readonly outcome: "merged";
      readonly headBefore: string;
      readonly headAfter: string;
      readonly resolved?: readonly SyncResolvedEntry[];
    }
  | { readonly outcome: "up-to-date"; readonly headBefore: string }
  | { readonly outcome: "conflicted"; readonly paths: readonly string[] }
  | {
      readonly outcome: "precondition-unmet";
      readonly precondition: "detached-head" | "wrong-branch" | "dirty-tree" | "merge-in-progress";
    }
  | { readonly outcome: "failed"; readonly code: string };

export type MergeGitRefreshResult =
  | { readonly outcome: "conflicted"; readonly paths: readonly string[] }
  | { readonly outcome: "succeeded"; readonly oldSha: string; readonly newSha: string }
  | { readonly outcome: "failed"; readonly code: string };

/** The landing mutation's outcome. */
export type MergeGitLandResult =
  | {
      readonly ok: true;
      readonly squashSha: string;
      readonly requestState: string;
      readonly containedOnBase: boolean | "failed";
    }
  | { readonly ok: false; readonly code: string };

/**
 * One bounded local change-record read at a head (F-1 step 4, GH-366): at most
 * two fixed-argv git invocations — a `ls-tree -r --name-only` locate, then one
 * blob read — honouring the record byte cap, with no shell, no retry, no
 * network and no fetch. A head object the checkout does not hold is
 * `record-unreadable`, and no fetch runs on this path (NG-7).
 */
export type MergeGitRecordRead =
  | { readonly ok: true; readonly path: string; readonly text: string }
  | {
      readonly ok: false;
      readonly reason: "record-missing" | "record-unreadable";
      readonly detail?: string;
    };

/**
 * One bounded local change-contract read at a head (GH-496, DEC-04): the same
 * two fixed-argv invocations as the change record, for the
 * `chg-<ref>-contract.yaml` suffix. An absent record is `record-missing`; the
 * byte cap refuses with `over-cap` rather than truncating; a failed read or a
 * head object the checkout does not hold is `read-failed`.
 */
export type MergeGitContractRead =
  | { readonly ok: true; readonly path: string; readonly text: string }
  | {
      readonly ok: false;
      readonly reason: "record-missing" | "read-failed" | "over-cap";
      readonly detail?: string;
    };

/** The bounded git merge seam. */
export type GitMergeSeam = {
  readonly head: () => Promise<string | undefined>;
  readonly resolveRef: (ref: string) => Promise<boolean>;
  readonly readBranchHead: (branch: string) => Promise<string | undefined>;
  readonly isContained: (sha: string, ref: string) => Promise<boolean | "failed">;
  readonly commitCount: (ref: string) => Promise<number | undefined>;
  readonly parentOf: (sha: string) => Promise<string | undefined>;
  readonly treeOf: (sha: string) => Promise<string | undefined>;
  /**
   * The bounded change-record read at a candidate's asserted head (GH-366 F-1
   * step 4): locates the change record under the change-artifact root at that
   * head, then reads one bounded blob. At most two fixed-argv invocations, no
   * shell, no retry and no fetch: a missing record is `record-missing` and a head
   * object the checkout does not hold is `record-unreadable`.
   */
  readonly readChangeRecord: (input: {
    readonly headSha: string;
    readonly workItemRef: string;
    readonly maxBytes: number;
  }) => Promise<MergeGitRecordRead>;
  /**
   * The bounded change-contract read at a head (GH-496, DEC-04): locates the
   * `chg-<ref>-contract.yaml` under the change-artifact root at that head, then
   * reads one bounded blob. At most two fixed-argv invocations, no shell, no
   * retry and no fetch; the byte cap refuses with `over-cap`, never truncates.
   */
  readonly readContractRecord: (input: {
    readonly headSha: string;
    readonly workItemRef: string;
    readonly maxBytes: number;
  }) => Promise<MergeGitContractRead>;
  readonly refresh: (input: {
    readonly branch: string;
    readonly baseRef: string;
  }) => Promise<MergeGitRefreshResult>;
  /**
   * One append-only merge of a fetched base head into the lane's change branch
   * (GH-412 F-5, DEC-5), in the lane's worktree. The three preconditions are
   * checked before any merge starts; on a conflict the paths are read, the
   * merge is aborted, and the head is unchanged.
   */
  readonly syncMerge: (input: {
    readonly branch: string;
    readonly baseHead: string;
  }) => Promise<MergeGitSyncResult>;
  /**
   * Whether the resolved branch is checked out in a LINKED worktree (review
   * F-3, Decision 2): the post-landing deletion defers as satisfied-by-
   * closeout when it is — closeout's delivered order removes the worktree,
   * then deletes the branch. A structural worktree-list read; false when the
   * listing is unavailable.
   */
  readonly isBranchCheckedOutInLinkedWorktree: (input: {
    readonly branch: string;
  }) => Promise<boolean>;
  readonly squashLand: (input: {
    readonly branch: string;
    readonly baseRef: string;
    readonly message: string;
  }) => Promise<MergeGitLandResult>;
  readonly deleteBranch: (input: {
    readonly branch: string;
    readonly expectedHead?: string;
  }) => Promise<"ok" | "failed">;
};

const DEFAULT_TIMEOUT_MS = 60_000;
const MERGE_MAX_DOCUMENT_BYTES = 1_048_576;
const WORK_ITEM_KEY_PATTERN = /^[A-Z][A-Z0-9]*-[0-9]+$/u;
const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/u;
const FRONT_MATTER_LINE_PATTERN = /^([ \t]*)(last_updated|related_changes):[ \t]*(.*?)[ \t]*$/u;
const CONFLICT_MARKER_PATTERN = /^(?:<{7}|={7}|>{7}|\|{7})(?:\s|$)/u;
const START_MARKER_PATTERN = /^<{7}(?:\s|$)/u;
const SEPARATOR_MARKER_PATTERN = /^={7}$/u;
const END_MARKER_PATTERN = /^>{7}(?:\s|$)/u;

type TextLine = { readonly content: string; readonly eol: string };

const splitTextLines = (text: string): TextLine[] => {
  const lines: TextLine[] = [];
  let start = 0;
  for (let index = 0; index < text.length; index += 1) {
    if (text[index] === "\n") {
      const hasCarriageReturn = index > start && text[index - 1] === "\r";
      const contentEnd = hasCarriageReturn ? index - 1 : index;
      lines.push({
        content: text.slice(start, contentEnd),
        eol: hasCarriageReturn ? "\r\n" : "\n",
      });
      start = index + 1;
    }
  }
  if (start < text.length) lines.push({ content: text.slice(start), eol: "" });
  return lines;
};

const isConflictMarkerLine = (content: string): boolean => CONFLICT_MARKER_PATTERN.test(content);

type ParsedFrontMatterLine = {
  readonly indent: string;
  readonly key: ResolvedFrontMatterLine;
  readonly value: string;
};

const parseFrontMatterLine = (content: string): ParsedFrontMatterLine | undefined => {
  const match = FRONT_MATTER_LINE_PATTERN.exec(content);
  if (match === null) return undefined;
  const indent = match[1] ?? "";
  const rawKey = match[2];
  const value = match[3] ?? "";
  if (rawKey !== "last_updated" && rawKey !== "related_changes") return undefined;
  return { indent, key: rawKey, value: value.trim() };
};

const isValidIsoDate = (value: string): boolean => {
  const match = ISO_DATE_PATTERN.exec(value);
  if (match === null) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1) return false;
  const leapYear = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const monthDays = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const maxDay = monthDays[month - 1];
  return maxDay !== undefined && day <= maxDay;
};

const parseWorkItemList = (raw: string): readonly string[] | undefined => {
  const trimmed = raw.trim();
  if (!trimmed.startsWith("[") || !trimmed.endsWith("]")) return undefined;
  const inner = trimmed.slice(1, -1).trim();
  if (inner.length === 0) return [];
  const entries: string[] = [];
  for (const rawToken of inner.split(",")) {
    const token = rawToken.trim();
    let value = token;
    if (value.startsWith('"')) {
      if (!value.endsWith('"') || value.length < 2) return undefined;
      value = value.slice(1, -1);
      if (value.includes('"')) return undefined;
    } else if (value.endsWith('"')) {
      return undefined;
    }
    if (!WORK_ITEM_KEY_PATTERN.test(value)) return undefined;
    entries.push(value);
  }
  return entries;
};

const unionWorkItems = (lane: readonly string[], base: readonly string[]): readonly string[] => {
  const seen = new Set<string>();
  const union: string[] = [];
  for (const entry of [...lane, ...base]) {
    if (seen.has(entry)) continue;
    seen.add(entry);
    union.push(entry);
  }
  return union;
};

const resolveFrontMatterValue = (
  lane: ParsedFrontMatterLine,
  base: ParsedFrontMatterLine,
): string | undefined => {
  if (lane.key === "last_updated") {
    if (!isValidIsoDate(lane.value) || !isValidIsoDate(base.value)) return undefined;
    return lane.value >= base.value ? lane.value : base.value;
  }
  const laneItems = parseWorkItemList(lane.value);
  const baseItems = parseWorkItemList(base.value);
  if (laneItems === undefined || baseItems === undefined) return undefined;
  const union = unionWorkItems(laneItems, baseItems);
  return `[${union.map((item) => `"${item}"`).join(", ")}]`;
};

const resolveConflictDocument = (
  original: string,
): { readonly text: string; readonly lines: readonly ResolvedFrontMatterLine[] } | undefined => {
  const lines = splitTextLines(original);
  const output: string[] = [];
  const resolvedKeys = new Set<ResolvedFrontMatterLine>();
  let hunkCount = 0;
  let index = 0;
  while (index < lines.length) {
    const line = lines[index];
    if (line === undefined) break;
    if (START_MARKER_PATTERN.test(line.content)) {
      let separatorIndex = -1;
      for (let scan = index + 1; scan < lines.length; scan += 1) {
        const candidate = lines[scan];
        if (candidate === undefined) break;
        if (SEPARATOR_MARKER_PATTERN.test(candidate.content)) {
          separatorIndex = scan;
          break;
        }
        if (isConflictMarkerLine(candidate.content)) return undefined;
      }
      if (separatorIndex === -1) return undefined;
      let endIndex = -1;
      for (let scan = separatorIndex + 1; scan < lines.length; scan += 1) {
        const candidate = lines[scan];
        if (candidate === undefined) break;
        if (END_MARKER_PATTERN.test(candidate.content)) {
          endIndex = scan;
          break;
        }
        if (isConflictMarkerLine(candidate.content)) return undefined;
      }
      if (endIndex === -1) return undefined;
      const laneSide = lines.slice(index + 1, separatorIndex);
      const baseSide = lines.slice(separatorIndex + 1, endIndex);
      if (laneSide.length === 0 || laneSide.length !== baseSide.length) return undefined;
      const endLine = lines[endIndex];
      if (endLine === undefined) return undefined;
      for (let sideIndex = 0; sideIndex < laneSide.length; sideIndex += 1) {
        const laneLine = laneSide[sideIndex];
        const baseLine = baseSide[sideIndex];
        if (laneLine === undefined || baseLine === undefined) return undefined;
        const eol = sideIndex === laneSide.length - 1 ? endLine.eol : laneLine.eol;
        const identicalContent = laneLine.content === baseLine.content;
        const identicalEnding = laneLine.eol === baseLine.eol;
        if (identicalContent && identicalEnding) {
          output.push(`${laneLine.content}${eol}`);
          continue;
        }
        if (identicalContent) return undefined;
        const lane = parseFrontMatterLine(laneLine.content);
        const base = parseFrontMatterLine(baseLine.content);
        if (lane === undefined || base === undefined || lane.key !== base.key) return undefined;
        if (resolvedKeys.has(lane.key)) return undefined;
        const resolvedValue = resolveFrontMatterValue(lane, base);
        if (resolvedValue === undefined) return undefined;
        resolvedKeys.add(lane.key);
        output.push(`${lane.indent}${lane.key}: ${resolvedValue}${eol}`);
      }
      hunkCount += 1;
      index = endIndex + 1;
      continue;
    }
    if (isConflictMarkerLine(line.content)) return undefined;
    output.push(`${line.content}${line.eol}`);
    index += 1;
  }
  if (hunkCount === 0 || resolvedKeys.size === 0) return undefined;
  const resolvedLines: ResolvedFrontMatterLine[] = [];
  if (resolvedKeys.has("last_updated")) resolvedLines.push("last_updated");
  if (resolvedKeys.has("related_changes")) resolvedLines.push("related_changes");
  return { text: output.join(""), lines: resolvedLines };
};

const readBoundedDocument = async (
  absolutePath: string,
): Promise<{ readonly ok: true; readonly bytes: Buffer } | { readonly ok: false }> => {
  try {
    const handle = await open(absolutePath, "r");
    try {
      const buffer = Buffer.alloc(MERGE_MAX_DOCUMENT_BYTES + 1);
      let offset = 0;
      while (offset < buffer.length) {
        const { bytesRead } = await handle.read(buffer, offset, buffer.length - offset, null);
        if (bytesRead === 0) break;
        offset += bytesRead;
      }
      if (offset > MERGE_MAX_DOCUMENT_BYTES) return { ok: false };
      return { ok: true, bytes: buffer.subarray(0, offset) };
    } finally {
      await handle.close();
    }
  } catch {
    return { ok: false };
  }
};

const writeResolvedDocument = async (absolutePath: string, text: string): Promise<boolean> => {
  try {
    await writeFile(absolutePath, text, { encoding: "utf8" });
    return true;
  } catch {
    return false;
  }
};

const SAFE_SHA = /^[0-9a-f]{7,64}$/;
const REF_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._/-]*$/;
const FORBIDDEN_REF = /(\.\.|~|\^|:|\?|\*|\[|\\|\s)/;

const isSafeRef = (value: string): boolean =>
  REF_PATTERN.test(value) && !FORBIDDEN_REF.test(value) && !value.startsWith("-");

const isSafeSha = (value: string): boolean => SAFE_SHA.test(value);

const execFileRunner: MergeChildRunner = (file, args, options) =>
  new Promise((resolve) => {
    execFile(
      file,
      [...args],
      {
        timeout: options.timeout,
        killSignal: options.killSignal,
        encoding: "utf8",
        maxBuffer: 8 * 1024 * 1024,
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

const trim = (value: string): string => value.trim();

/** Build the merge seam over an injected (or production) child runner. */
export const createGitMergeSeam = (options: GitMergeSeamOptions = {}): GitMergeSeam => {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const runner = options.childRunner ?? execFileRunner;

  const git = (args: readonly string[]): Promise<MergeChildRunnerResult> =>
    runner("git", args, {
      timeout: timeoutMs,
      killSignal: "SIGKILL",
      ...(options.cwd === undefined ? {} : { cwd: options.cwd }),
    });

  const head = async (): Promise<string | undefined> => {
    const result = await git(["rev-parse", "HEAD"]);
    const sha = trim(result.stdout);
    return result.status === 0 && isSafeSha(sha) ? sha : undefined;
  };

  const readBranchHead = async (branch: string): Promise<string | undefined> => {
    if (!isSafeRef(branch)) return undefined;
    const result = await git(["rev-parse", "--verify", `refs/heads/${branch}`]);
    const sha = trim(result.stdout);
    return result.status === 0 && isSafeSha(sha) ? sha : undefined;
  };

  const isContained = async (sha: string, ref: string): Promise<boolean | "failed"> => {
    if (!isSafeSha(sha) || !isSafeRef(ref)) return "failed";
    const result = await git(["merge-base", "--is-ancestor", sha, ref]);
    if (result.status === 0) return true;
    if (result.status === 1) return false;
    return "failed";
  };

  const refresh: GitMergeSeam["refresh"] = async (input) => {
    if (!isSafeRef(input.branch) || !isSafeRef(input.baseRef)) {
      return { outcome: "failed", code: "plan-restriction" };
    }
    const before = await readBranchHead(input.branch);
    if (before === undefined) return { outcome: "failed", code: "branch-unresolved" };
    const checkout = await git(["checkout", input.branch]);
    if (checkout.status !== 0) return { outcome: "failed", code: "checkout-failed" };
    const rebase = await git(["rebase", input.baseRef]);
    if (rebase.status !== 0) {
      const conflicts = await git(["diff", "--name-only", "--diff-filter=U"]);
      const paths = conflicts.stdout
        .split("\n")
        .map((path) => trim(path))
        .filter((path) => path.length > 0);
      await git(["rebase", "--abort"]);
      return paths.length > 0
        ? { outcome: "conflicted", paths }
        : { outcome: "failed", code: "refresh-failed" };
    }
    const after = await readBranchHead(input.branch);
    return after === undefined
      ? { outcome: "failed", code: "branch-unresolved" }
      : { outcome: "succeeded", oldSha: before, newSha: after };
  };

  const syncMerge: GitMergeSeam["syncMerge"] = async (input) => {
    if (!isSafeRef(input.branch) || !isSafeSha(input.baseHead)) {
      return { outcome: "failed", code: "plan-restriction" };
    }
    const before = await head();
    if (before === undefined) return { outcome: "failed", code: "head-unresolved" };
    const branchNow = await git(["symbolic-ref", "--quiet", "--short", "HEAD"]);
    if (branchNow.status !== 0)
      return { outcome: "precondition-unmet", precondition: "detached-head" };
    if (trim(branchNow.stdout) !== input.branch) {
      return { outcome: "precondition-unmet", precondition: "wrong-branch" };
    }
    // Clean means no tracked or staged modification (untracked files are
    // permitted, R34) and no merge in progress.
    const status = await git(["status", "--porcelain", "--untracked-files=no"]);
    if (status.status !== 0) return { outcome: "failed", code: "status-unreadable" };
    if (trim(status.stdout).length > 0) {
      return { outcome: "precondition-unmet", precondition: "dirty-tree" };
    }
    const merging = await git(["rev-parse", "--quiet", "--verify", "MERGE_HEAD"]);
    if (merging.status === 0) {
      return { outcome: "precondition-unmet", precondition: "merge-in-progress" };
    }
    // R34: an in-progress rebase is its own unmet precondition. Two bounded
    // local path reads; a rebase state directory means a stopped rebase.
    const rebasePath = (value: string): string =>
      isAbsolute(value) ? value : resolve(options.cwd ?? process.cwd(), value);
    for (const state of ["rebase-merge", "rebase-apply"]) {
      const read = await git(["rev-parse", "--git-path", state]);
      const candidate = trim(read.stdout);
      if (read.status === 0 && candidate.length > 0 && existsSync(rebasePath(candidate))) {
        return { outcome: "precondition-unmet", precondition: "merge-in-progress" };
      }
    }
    const merge = await git([
      "-c",
      "rerere.enabled=false",
      "-c",
      "merge.conflictStyle=merge",
      "merge",
      "--no-ff",
      "--no-edit",
      input.baseHead,
    ]);
    if (merge.status === 0) {
      const after = (await head()) ?? before;
      return after === before
        ? { outcome: "up-to-date", headBefore: before }
        : { outcome: "merged", headBefore: before, headAfter: after };
    }
    const conflicts = await git(["diff", "--name-only", "--diff-filter=U"]);
    const paths = conflicts.stdout
      .split("\n")
      .map((path) => trim(path))
      .filter((path) => path.length > 0);
    if (paths.length === 0) {
      await git(["merge", "--abort"]);
      return { outcome: "failed", code: "merge-failed" };
    }
    const pending: {
      readonly path: string;
      readonly text: string;
      readonly lines: readonly ResolvedFrontMatterLine[];
    }[] = [];
    let resolvedByRule = true;
    for (const path of paths) {
      const read = await readBoundedDocument(rebasePath(path));
      if (!read.ok) {
        resolvedByRule = false;
        break;
      }
      const original = read.bytes.toString("utf8");
      if (!Buffer.from(original, "utf8").equals(read.bytes)) {
        resolvedByRule = false;
        break;
      }
      const resolved = resolveConflictDocument(original);
      if (resolved === undefined) {
        resolvedByRule = false;
        break;
      }
      pending.push({ path, text: resolved.text, lines: resolved.lines });
    }
    if (!resolvedByRule) {
      await git(["merge", "--abort"]);
      return { outcome: "conflicted", paths };
    }
    for (const resolution of pending) {
      const written = await writeResolvedDocument(rebasePath(resolution.path), resolution.text);
      if (!written) {
        await git(["merge", "--abort"]);
        return { outcome: "failed", code: "merge-failed" };
      }
    }
    const add = await git(["add", "--", ...paths]);
    if (add.status !== 0) {
      await git(["merge", "--abort"]);
      return { outcome: "failed", code: "merge-failed" };
    }
    const commit = await git(["-c", "commit.cleanup=strip", "commit", "--no-edit"]);
    if (commit.status !== 0) {
      await git(["merge", "--abort"]);
      return { outcome: "failed", code: "merge-failed" };
    }
    const after = await head();
    if (after === undefined) return { outcome: "failed", code: "merge-failed" };
    const resolved = pending
      .map((resolution) => ({ path: resolution.path, lines: resolution.lines }))
      .sort((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0));
    return { outcome: "merged", headBefore: before, headAfter: after, resolved };
  };

  const isBranchCheckedOutInLinkedWorktree: GitMergeSeam["isBranchCheckedOutInLinkedWorktree"] =
    async (input) => {
      const porcelain = await git(["worktree", "list", "--porcelain"]);
      if (porcelain.status !== 0) return false;
      const common = await git(["rev-parse", "--path-format=absolute", "--git-common-dir"]);
      if (common.status !== 0) return false;
      const commonDir = common.stdout.trim().replace(/\/+$/u, "");
      for (const block of porcelain.stdout.split("\n\n")) {
        const path = block
          .split("\n")
          .find((line) => line.startsWith("worktree "))
          ?.slice("worktree ".length);
        if (path === undefined || path.trim().length === 0) continue;
        // GH-404 F-29: a prunable block (its directory is gone) holds no
        // branch — its stale registration must never defer a deletion.
        if (block.split("\n").includes("prunable") || !existsSync(path.trim())) continue;
        // The main checkout is the block whose OWN git directory equals the
        // common directory (review F-3 with F-12's resolved-equality rule);
        // every other block is linked. A resolution failure falls back to the
        // standard `<worktree>/.git` layout.
        const resolved = await git(["-C", path.trim(), "rev-parse", "--absolute-git-dir"]);
        const ownGitDir = (
          resolved.status === 0 ? resolved.stdout.trim() : `${path.replace(/\/+$/u, "")}/.git`
        ).replace(/\/+$/u, "");
        if (ownGitDir === commonDir) continue;
        // GH-404 F-29: the EXACT ref line, never a substring — a parked
        // `feat/GH-1/ab` must not defer the deletion of `feat/GH-1/a`.
        const branchLine = block
          .split("\n")
          .find((line) => line.startsWith("branch "))
          ?.slice("branch ".length);
        if (branchLine === `refs/heads/${input.branch}`) return true;
      }
      return false;
    };

  const squashLand: GitMergeSeam["squashLand"] = async (input) => {
    if (!isSafeRef(input.branch) || !isSafeRef(input.baseRef)) {
      return { ok: false, code: "plan-restriction" };
    }
    const baseBefore = await readBranchHead(input.baseRef);
    if (baseBefore === undefined) return { ok: false, code: "base-unresolved" };
    const checkout = await git(["checkout", input.baseRef]);
    if (checkout.status !== 0) return { ok: false, code: "checkout-failed" };
    const merge = await git(["merge", "--squash", input.branch]);
    if (merge.status !== 0) return { ok: false, code: "squash-failed" };
    const commit = await git([
      "commit",
      "--no-verify",
      "--no-gpg-sign",
      "-m",
      input.message.length === 0 ? "Squash merge" : input.message,
    ]);
    if (commit.status !== 0) return { ok: false, code: "commit-failed" };
    const squashSha = await head();
    if (squashSha === undefined) return { ok: false, code: "landing-unresolved" };
    const contained = await isContained(squashSha, input.baseRef);
    return {
      ok: true,
      squashSha,
      requestState: "merged",
      containedOnBase: contained,
    };
  };

  const deleteBranch: GitMergeSeam["deleteBranch"] = async (input) => {
    if (!isSafeRef(input.branch)) return "failed";
    if ((PROTECTED_REF_NAMES as readonly string[]).includes(input.branch)) return "failed";
    if (input.expectedHead !== undefined) {
      const current = await readBranchHead(input.branch);
      if (current === undefined || current !== input.expectedHead) return "failed";
    }
    const result = await git(["branch", "-D", input.branch]);
    return result.status === 0 ? "ok" : "failed";
  };

  return {
    head,
    isBranchCheckedOutInLinkedWorktree,
    resolveRef: async (ref) => {
      if (!isSafeRef(ref)) return false;
      const result = await git(["rev-parse", "--verify", ref]);
      return result.status === 0;
    },
    readBranchHead,
    isContained,
    commitCount: async (ref) => {
      const result = await git(["rev-list", "--count", ref]);
      const value = Number.parseInt(trim(result.stdout), 10);
      return result.status === 0 && Number.isFinite(value) ? value : undefined;
    },
    parentOf: async (sha) => {
      if (!isSafeSha(sha)) return undefined;
      const result = await git(["rev-parse", `${sha}^`]);
      const parent = trim(result.stdout);
      return result.status === 0 && isSafeSha(parent) ? parent : undefined;
    },
    treeOf: async (sha) => {
      if (!isSafeSha(sha)) return undefined;
      const result = await git(["rev-parse", `${sha}^{tree}`]);
      const tree = trim(result.stdout);
      return result.status === 0 && tree.length > 0 ? tree : undefined;
    },
    readChangeRecord: async (input) => {
      if (!isSafeSha(input.headSha) || !isSafeRef(input.workItemRef)) {
        return { ok: false, reason: "record-unreadable", detail: "unsafe-head-or-ref" };
      }
      // Invocation 1 of 2: locate the change record for the ref at this head.
      // The tree walk is scoped to the change-artifact root and the name filter
      // is the delivered change convention; no shell and no glob expansion.
      const listing = await git(["ls-tree", "-r", "--name-only", input.headSha, "doc/changes"]);
      if (listing.status !== 0) {
        return {
          ok: false,
          reason: "record-unreadable",
          detail: `ls-tree-exit-${String(listing.status)}`,
        };
      }
      const suffix = `chg-${input.workItemRef}-pm-notes.yaml`;
      const path = listing.stdout
        .split("\n")
        .map((entry) => trim(entry))
        .find((entry) => entry.endsWith(suffix) && entry.includes(`--${input.workItemRef}--`));
      if (path === undefined) return { ok: false, reason: "record-missing" };
      // Invocation 2 of 2: one bounded blob read; the byte cap is honoured by
      // refusing the record, never by truncating it.
      const blob = await git(["cat-file", "blob", `${input.headSha}:${path}`]);
      if (blob.status !== 0) {
        return {
          ok: false,
          reason: "record-unreadable",
          detail: `cat-file-exit-${String(blob.status)}`,
        };
      }
      if (blob.stdout.length > input.maxBytes) {
        return {
          ok: false,
          reason: "record-unreadable",
          detail: "record-exceeds-declared-byte-cap",
        };
      }
      return { ok: true, path, text: blob.stdout };
    },
    readContractRecord: async (input) => {
      if (!isSafeSha(input.headSha) || !isSafeRef(input.workItemRef)) {
        return { ok: false, reason: "read-failed", detail: "unsafe-head-or-ref" };
      }
      // Invocation 1 of 2: locate the change contract for the ref at this head.
      const listing = await git(["ls-tree", "-r", "--name-only", input.headSha, "doc/changes"]);
      if (listing.status !== 0) {
        return {
          ok: false,
          reason: "read-failed",
          detail: `ls-tree-exit-${String(listing.status)}`,
        };
      }
      const suffix = `chg-${input.workItemRef}-contract.yaml`;
      const path = listing.stdout
        .split("\n")
        .map((entry) => trim(entry))
        .find((entry) => entry.endsWith(suffix) && entry.includes(`--${input.workItemRef}--`));
      if (path === undefined) return { ok: false, reason: "record-missing" };
      // Invocation 2 of 2: one bounded blob read; the byte cap refuses the
      // record, never truncating it.
      const blob = await git(["cat-file", "blob", `${input.headSha}:${path}`]);
      if (blob.status !== 0) {
        return { ok: false, reason: "read-failed", detail: `cat-file-exit-${String(blob.status)}` };
      }
      if (Buffer.byteLength(blob.stdout, "utf8") > input.maxBytes) {
        return { ok: false, reason: "over-cap", detail: "contract-exceeds-declared-byte-cap" };
      }
      return { ok: true, path, text: blob.stdout };
    },
    refresh,
    syncMerge,
    squashLand,
    deleteBranch,
  };
};

/** The declared operation union (no force variant exists). */
export const MERGE_SEAM_OPERATIONS: readonly MergeGitOperation[] = MERGE_GIT_OPERATIONS;
