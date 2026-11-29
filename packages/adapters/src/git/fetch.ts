/**
 * `@delivery-os/adapters/git` fetch seam (GH-412 F-5, DEC-12, NFR-4, NFR-10).
 *
 * The typed stack's first remote-read act, in the push seam's house style: one
 * bounded fetch of the base branch, a literal non-shell child, one attempt, a
 * 60 000 ms injectable bound, a closed refusal set, and no credential read. The
 * fixed argv is `fetch --no-tags --refmap= <remote> <base>`: the empty
 * `--refmap=` keeps git from opportunistically updating the shared
 * `refs/remotes/<remote>/<base>` in the clone's common directory, so the act
 * writes only `FETCH_HEAD` and two parallel lanes never contend on one ref lock.
 * The remote is a NAME resolved by one bounded local configuration read
 * (`branch.<branch>.remote`, then `origin`), never a URL and never an
 * interpolated ref.
 */
import { spawn } from "node:child_process";
import { closeSync, openSync, readSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import type { DispatchLaneFetchActOutcome } from "@delivery-os/core/contracts";
import { isSafeRef } from "@delivery-os/core/contracts";

/** One child-runner result; a non-zero exit is data, not a throw. */
export type GitFetchRunnerResult = {
  readonly stdout: string;
  readonly stderr: string;
  readonly status: number;
  readonly timedOut: boolean;
  readonly spawnFailed?: boolean;
};

/** The injectable child-process seam (production default: the local runner). */
export type GitFetchChildRunner = (
  file: string,
  args: readonly string[],
  options: {
    readonly timeout: number;
    readonly killSignal: "SIGKILL";
    readonly cwd?: string;
  },
) => Promise<GitFetchRunnerResult>;

/** Construction input for the fetch seam. */
export type GitFetchSeamOptions = {
  readonly timeoutMs?: number;
  readonly cwd?: string;
  readonly childRunner?: GitFetchChildRunner;
};

/** The bounded git fetch seam: one base fetch, and nothing else. */
export type GitFetchSeam = {
  readonly fetchBase: (input: {
    readonly branch: string;
    readonly baseRef: string;
  }) => Promise<DispatchLaneFetchActOutcome>;
};

/** The declared default act budget (NFR-4); injectable through the seam options. */
export const FETCH_DEFAULT_TIMEOUT_MS = 60_000;

const MAX_OUTPUT_BYTES = 8 * 1024 * 1024;
const MAX_CONFIG_BYTES = 64 * 1024;
const MAX_POINTER_BYTES = 4 * 1024;
const MAX_SEARCH_DEPTH = 64;
const REMOTE_NAME_PATTERN = /^[A-Za-z0-9._/-]+$/u;
const FETCH_HEAD_PATTERN = /^([0-9a-f]{40,64})\b/u;

type GitConfigEntry = {
  readonly section: string;
  readonly subsection: string | undefined;
  readonly key: string;
  readonly value: string;
};

const SECTION_HEADER = /^\[\s*([A-Za-z0-9.-]+)\s*(?:"((?:[^"\\]|\\.)*)")?\s*\].*$/u;

const unquoted = (value: string): string => {
  if (value.startsWith('"')) {
    const end = value.lastIndexOf('"');
    if (end > 0) return value.slice(1, end).replace(/\\(.)/gu, "$1");
  }
  const comment = value.search(/[#;]/u);
  return (comment < 0 ? value : value.slice(0, comment)).trim();
};

const parseGitConfig = (text: string): readonly GitConfigEntry[] | undefined => {
  const entries: GitConfigEntry[] = [];
  let section = "";
  let subsection: string | undefined;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (line.length === 0 || line.startsWith("#") || line.startsWith(";")) continue;
    if (line.startsWith("[")) {
      const header = SECTION_HEADER.exec(line);
      if (header === null) return undefined;
      section = (header[1] ?? "").toLowerCase();
      const name = header[2];
      subsection = name === undefined ? undefined : name.replace(/\\(.)/gu, "$1");
      continue;
    }
    const separator = line.indexOf("=");
    if (separator <= 0) continue;
    const key = line.slice(0, separator).trim().toLowerCase();
    if (key.length === 0) continue;
    entries.push({ section, subsection, key, value: unquoted(line.slice(separator + 1).trim()) });
  }
  return entries;
};

const valuesOf = (
  entries: readonly GitConfigEntry[],
  matches: (entry: GitConfigEntry) => boolean,
): readonly string[] => [
  ...new Set(
    entries
      .filter(matches)
      .map((entry) => entry.value)
      .filter((value) => value.length > 0),
  ),
];

const isRemoteName = (value: string): boolean =>
  REMOTE_NAME_PATTERN.test(value) && !value.startsWith("-");

/**
 * Resolve the fetch remote in the declared order: `branch.<branch>.remote`,
 * then `origin` when declared. More than one distinct value at a stage, or no
 * value anywhere, is the typed `remote-unavailable` refusal.
 */
const resolveFetchRemote = (
  entries: readonly GitConfigEntry[],
  branch: string,
): string | undefined => {
  const branchValues = valuesOf(
    entries,
    (entry) => entry.section === "branch" && entry.subsection === branch && entry.key === "remote",
  );
  if (branchValues.length > 1) return undefined;
  const declared = branchValues[0];
  if (declared !== undefined) return isRemoteName(declared) ? declared : undefined;
  const originDeclared = entries.some(
    (entry) => entry.section === "remote" && entry.subsection === "origin",
  );
  return originDeclared ? "origin" : undefined;
};

const readBoundedText = (path: string, cap: number): string | undefined => {
  let descriptor: number | undefined;
  try {
    descriptor = openSync(path, "r");
    const buffer = new Uint8Array(cap + 1);
    let total = 0;
    while (total < cap + 1) {
      const bytes = readSync(descriptor, buffer, total, cap + 1 - total, total);
      if (bytes <= 0) break;
      total += bytes;
    }
    if (total > cap) return undefined;
    return new TextDecoder().decode(buffer.subarray(0, total));
  } catch {
    return undefined;
  } finally {
    if (descriptor !== undefined) {
      try {
        closeSync(descriptor);
      } catch {
        // Absence of a read is the answer.
      }
    }
  }
};

const kindOf = (path: string): "file" | "directory" | undefined => {
  try {
    const stats = statSync(path, { throwIfNoEntry: false });
    if (stats === undefined) return undefined;
    if (stats.isDirectory()) return "directory";
    if (stats.isFile()) return "file";
    return undefined;
  } catch {
    return undefined;
  }
};

/**
 * The linked worktree's OWN git directory: the `.git` pointer's target, not the
 * clone's common directory. `FETCH_HEAD` lives here (a fetch run inside a
 * linked worktree writes `<gitdir>/FETCH_HEAD`), while the shared configuration
 * lives in the common directory.
 */
const linkedWorktreeGitDirectory = (pointerFile: string, base: string): string | undefined => {
  const text = readBoundedText(pointerFile, MAX_POINTER_BYTES);
  if (text === undefined) return undefined;
  const match = /^\s*gitdir:\s*(.+?)\s*$/mu.exec(text);
  const target = match?.[1];
  if (target === undefined || target.length === 0) return undefined;
  return isAbsolute(target) ? target : resolve(base, target);
};

/** The worktree git directory, found without following `commondir`. */
const worktreeGitDirectoryOf = (start: string): string | undefined => {
  let current = resolve(start);
  for (let depth = 0; depth < MAX_SEARCH_DEPTH; depth += 1) {
    const entry = join(current, ".git");
    const kind = kindOf(entry);
    if (kind === "directory") return entry;
    if (kind === "file") return linkedWorktreeGitDirectory(entry, current);
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return kindOf(join(start, "objects")) === "directory" && kindOf(join(start, "HEAD")) === "file"
    ? resolve(start)
    : undefined;
};

/** The clone's common git directory, following a linked worktree's `commondir`. */
const commonGitDirectoryOf = (start: string): string | undefined => {
  const worktree = worktreeGitDirectoryOf(start);
  if (worktree === undefined) return undefined;
  const common = readBoundedText(join(worktree, "commondir"), MAX_POINTER_BYTES);
  if (common === undefined) return worktree;
  const trimmed = common.trim();
  return trimmed.length === 0 ? worktree : resolve(worktree, trimmed);
};

const resolveFetchRemoteFor = (branch: string, cwd: string | undefined): string | undefined => {
  const gitDirectory = commonGitDirectoryOf(cwd ?? process.cwd());
  if (gitDirectory === undefined) return undefined;
  const text = readBoundedText(join(gitDirectory, "config"), MAX_CONFIG_BYTES);
  if (text === undefined) return undefined;
  const entries = parseGitConfig(text);
  if (entries === undefined) return undefined;
  return resolveFetchRemote(entries, branch);
};

/** The first full-hex SHA in `FETCH_HEAD`, read locally; no second child. */
const fetchedHeadOf = (cwd: string | undefined): string | undefined => {
  const gitDirectory = worktreeGitDirectoryOf(cwd ?? process.cwd());
  if (gitDirectory === undefined) return undefined;
  const text = readBoundedText(join(gitDirectory, "FETCH_HEAD"), MAX_CONFIG_BYTES);
  if (text === undefined) return undefined;
  const match = FETCH_HEAD_PATTERN.exec(text);
  return match?.[1];
};

const localRunner: GitFetchChildRunner = (file, args, options) =>
  new Promise((resolvePromise) => {
    const child = spawn(file, [...args], {
      ...(options.cwd === undefined ? {} : { cwd: options.cwd }),
      timeout: options.timeout,
      killSignal: options.killSignal,
      shell: false,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    const collect =
      (target: "stdout" | "stderr") =>
      (chunk: Buffer | string): void => {
        const text = typeof chunk === "string" ? chunk : chunk.toString("utf8");
        const current = target === "stdout" ? stdout : stderr;
        if (current.length + text.length > MAX_OUTPUT_BYTES) return;
        if (target === "stdout") stdout += text;
        else stderr += text;
      };
    child.stdout?.setEncoding("utf8");
    child.stderr?.setEncoding("utf8");
    child.stdout?.on("data", collect("stdout"));
    child.stderr?.on("data", collect("stderr"));
    child.on("error", () => {
      if (!child.killed) child.kill();
      resolvePromise({ stdout, stderr, status: 1, timedOut: false, spawnFailed: true });
    });
    child.on("close", (code, signal) => {
      resolvePromise({
        stdout,
        stderr,
        status: code ?? (signal === undefined ? 0 : 1),
        timedOut: signal === options.killSignal,
        spawnFailed: false,
      });
    });
  });

const AUTH_REJECTED =
  /authentication failed|permission denied|could not read (username|password)|permission to .* denied|access denied|403 forbidden|invalid username or password/i;
const REMOTE_UNAVAILABLE =
  /could not resolve host|unable to access|does not appear to be a git repository|connection (refused|timed out|reset)|network is unreachable|could not read from remote repository|repository not found|host key verification failed|no such remote/i;

const classifyFailure = (result: GitFetchRunnerResult): DispatchLaneFetchActOutcome => {
  const text = `${result.stdout}\n${result.stderr}`;
  if (AUTH_REJECTED.test(text)) return { outcome: "refused", cause: "auth-rejected" };
  if (REMOTE_UNAVAILABLE.test(text)) return { outcome: "refused", cause: "remote-unavailable" };
  return { outcome: "refused", cause: "unclassified" };
};

/** Build the fetch seam over an injected (or production) child runner. */
export const createGitFetchSeam = (options: GitFetchSeamOptions = {}): GitFetchSeam => {
  const timeoutMs = options.timeoutMs ?? FETCH_DEFAULT_TIMEOUT_MS;
  const runner = options.childRunner ?? localRunner;

  return {
    fetchBase: async (input) => {
      if (!isSafeRef(input.branch) || !isSafeRef(input.baseRef)) {
        return { outcome: "refused", cause: "unclassified" };
      }
      const remote = resolveFetchRemoteFor(input.branch, options.cwd);
      // A missing or ambiguous remote is a named refusal that starts no child.
      if (remote === undefined) return { outcome: "refused", cause: "remote-unavailable" };
      const result = await runner(
        "git",
        ["fetch", "--no-tags", "--refmap=", remote, input.baseRef],
        {
          timeout: timeoutMs,
          killSignal: "SIGKILL",
          ...(options.cwd === undefined ? {} : { cwd: options.cwd }),
        },
      );
      if (result.timedOut) return { outcome: "refused", cause: "timed-out" };
      if (result.spawnFailed === true) return { outcome: "refused", cause: "spawn-failed" };
      if (result.status !== 0) return classifyFailure(result);
      const head = fetchedHeadOf(options.cwd);
      return head === undefined
        ? { outcome: "refused", cause: "unclassified" }
        : { outcome: "fetched", head };
    },
  };
};
