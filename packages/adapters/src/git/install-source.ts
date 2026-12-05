/**
 * `@delivery-os/adapters/git` — the install definitions source reads (GH-415
 * DM-7, TDR-0084 C-1/DEC-6).
 *
 * Two local-only reads: the checkout's current commit and a path-scoped status
 * over the two definitions source directories, ignored files included. The child
 * runner arrives by injection from the composition root, so this module's own
 * text carries no process-spawn token and the install surface's
 * composition-absence guard can cover it. No remote, no network, no shell.
 */
import type { InstallGitCommitRead, InstallGitStatusRead } from "@delivery-os/core/contracts";

/** One synchronous child-runner result; a non-zero exit is data, not a throw. */
export type InstallSourceRunnerResult = {
  readonly stdout: string;
  readonly status: number;
};

/** The synchronous child-runner seam the composition root supplies. */
export type InstallSourceRunner = (
  file: string,
  args: readonly string[],
  options: { readonly cwd: string },
) => InstallSourceRunnerResult;

/** The two declared reads the install git port consumes. */
export type InstallSourceRead = {
  readonly readCommit: (directory: string) => InstallGitCommitRead;
  readonly readStatus: (directory: string, paths: readonly string[]) => InstallGitStatusRead;
};

/** One porcelain line's reported path (`XY path`, or `XY old -> new`). */
const porcelainPathOf = (line: string): string | undefined => {
  if (line.length < 4) return undefined;
  const payload = line.slice(3);
  const renamed = payload.split(" -> ");
  const path = renamed[renamed.length - 1] ?? "";
  const trimmed = path.replace(/^"|"$/gu, "").trim();
  return trimmed.length === 0 ? undefined : trimmed;
};

/**
 * Compose the two reads over the injected runner.
 *
 * A runner that cannot be invoked at all (no `git` on the path) and a command
 * that exits non-zero are both `unreadable`: the read mechanism is absent, which
 * is a declared outcome, never a new error identity.
 */
export const createInstallSourceRead = (input: {
  readonly runner: InstallSourceRunner;
}): InstallSourceRead => {
  const run = (
    directory: string,
    args: readonly string[],
  ): InstallSourceRunnerResult | undefined => {
    try {
      return input.runner("git", args, { cwd: directory });
    } catch {
      return undefined;
    }
  };
  return {
    readCommit: (directory) => {
      const result = run(directory, ["rev-parse", "HEAD"]);
      if (result === undefined || result.status !== 0) {
        return { kind: "unreadable", reason: "the checkout's current commit cannot be read" };
      }
      const commit = result.stdout.trim();
      return commit.length === 0
        ? { kind: "unreadable", reason: "the checkout reports no current commit" }
        : { kind: "read", commit };
    },
    readStatus: (directory, paths) => {
      const result = run(directory, ["status", "--porcelain", "--ignored", "--", ...paths]);
      if (result === undefined || result.status !== 0) {
        return { kind: "unreadable", reason: "the source's path-scoped status cannot be read" };
      }
      const lines = result.stdout
        .split("\n")
        .map((line) => line.replace(/\r$/u, ""))
        .filter((line) => line.trim().length > 0);
      const changed = lines
        .map(porcelainPathOf)
        .filter((path): path is string => path !== undefined)
        .sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));
      return { kind: "read", clean: lines.length === 0, paths: changed };
    },
  };
};
