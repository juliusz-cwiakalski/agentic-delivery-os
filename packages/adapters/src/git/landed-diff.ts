/**
 * `@delivery-os/adapters/git` landed-diff read seam (GH-442 DEC-03).
 *
 * One name-status changed-path read per landed range: fixed argv, no shell, no
 * network, local only, and a non-zero exit is data, not a throw. The read
 * passes `--no-renames` (so a rename's source and target paths both parse as
 * changed paths instead of collapsing into the target) and
 * `-c core.quotePath=false` (so non-ASCII paths arrive raw instead of
 * C-quoted). At most `RETRO_CONFLICT_AUDIT_MAX_DIFF_PATHS` paths are listed
 * with the remainder counted in `diffPathsOmitted`; an unresolvable range or
 * an unsafe ref is the classified `diff-unavailable` refusal, never a
 * fabricated empty set.
 */
import { execFile } from "node:child_process";
import {
  RETRO_CONFLICT_AUDIT_MAX_DIFF_PATHS,
  type LandedDiffQuery,
  type LandedDiffRead,
  type LandedDiffReadPort,
} from "@delivery-os/core/contracts";

/** One child-runner result; a non-zero exit is data, not a throw. */
export type LandedDiffChildRunnerResult = {
  readonly stdout: string;
  readonly stderr: string;
  readonly status: number;
  readonly timedOut: boolean;
};

/** The injectable child-process seam (production default: `execFile`). */
export type LandedDiffChildRunner = (
  file: string,
  args: readonly string[],
  options: {
    readonly timeout: number;
    readonly killSignal: "SIGKILL";
    readonly cwd?: string;
    readonly maxBuffer?: number;
  },
) => Promise<LandedDiffChildRunnerResult>;

/** Construction input for the landed-diff read port. */
export type GitLandedDiffPortOptions = {
  /** Production default is one bounded minute per read. */
  readonly timeoutMs?: number;
  /** The repository working directory; production omits it (process cwd). */
  readonly cwd?: string;
  /** Test-only child-process injection; never changes the fixed argv. */
  readonly childRunner?: LandedDiffChildRunner;
  /** The listed-path cap; the delivered default is the declared 500. */
  readonly maxPaths?: number;
};

const REF_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._/-]*$/;
const FORBIDDEN_REF = /(\.\.|~|\^|:|\?|\*|\[|\\|\s)/;
const isSafeRef = (value: string): boolean =>
  REF_PATTERN.test(value) && !FORBIDDEN_REF.test(value) && !value.startsWith("-");

const DEFAULT_TIMEOUT_MS = 60_000;
const DIFF_MAX_BUFFER_BYTES = 16 * 1024 * 1024;

const execFileRunner: LandedDiffChildRunner = (file, args, options) =>
  new Promise((resolve) => {
    execFile(
      file,
      [...args],
      {
        timeout: options.timeout,
        killSignal: options.killSignal,
        encoding: "utf8",
        maxBuffer: options.maxBuffer ?? DIFF_MAX_BUFFER_BYTES,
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

/**
 * One name-status line's changed path: the status is dropped and the last
 * field is the path the diff modifies — the new path of a rename, the sole
 * path of an add, copy, modify or delete.
 */
const changedPathOf = (line: string): string | undefined => {
  const fields = line.split("\t");
  const path = fields.at(-1);
  return path === undefined || path.length === 0 ? undefined : path;
};

/** Build the bounded landed-diff read port over an injected (or production) child runner. */
export const createGitLandedDiffReadPort = (
  options: GitLandedDiffPortOptions = {},
): LandedDiffReadPort => {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxPaths = options.maxPaths ?? RETRO_CONFLICT_AUDIT_MAX_DIFF_PATHS;
  const runner = options.childRunner ?? execFileRunner;

  const readLandedDiff = async (query: LandedDiffQuery): Promise<LandedDiffRead> => {
    if (!isSafeRef(query.base) || !isSafeRef(query.head)) {
      return {
        ok: false,
        code: "diff-unavailable",
        detail: "unsafe base or head ref",
      };
    }
    const result = await runner(
      "git",
      [
        "-c",
        "core.quotePath=false",
        "diff",
        "--name-status",
        "--no-renames",
        "--no-color",
        query.base,
        query.head,
      ],
      {
        timeout: timeoutMs,
        killSignal: "SIGKILL",
        ...(options.cwd === undefined ? {} : { cwd: options.cwd }),
      },
    );
    if (result.status !== 0) {
      return {
        ok: false,
        code: "diff-unavailable",
        detail: `git diff exited ${String(result.status)}${result.timedOut ? " (timeout)" : ""}`,
      };
    }
    const paths: string[] = [];
    for (const line of result.stdout.split("\n")) {
      const trimmed = line.trim();
      if (trimmed.length === 0) continue;
      const path = changedPathOf(trimmed);
      if (path !== undefined) paths.push(path);
    }
    const listed = paths.slice(0, maxPaths);
    const diffPathsOmitted = Math.max(0, paths.length - maxPaths);
    return { ok: true, paths: listed, diffPathsOmitted };
  };

  return { readLandedDiff };
};
