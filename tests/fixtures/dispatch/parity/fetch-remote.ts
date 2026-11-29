/**
 * The GH-412 fetch landscape (TC-FETCH-001, TC-SYNCTAIL-009): a base
 * repository, a local bare repository as the ONLY remote (a filesystem path,
 * never a URL), and a clone whose branch is behind the base. No network is
 * reachable: every remote is a path on this fixture's own root.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isolateGitConfiguration } from "./temp-repo";

const FIXTURE_DATE = "2026-11-27T00:00:00.000Z";

export type FetchLandscape = {
  readonly root: string;
  readonly baseRepository: string;
  readonly bareRemote: string;
  readonly clone: string;
  readonly branch: string;
  readonly baseRef: string;
  /** The base tip the clone has not yet fetched. */
  readonly baseHead: () => string;
  /** The clone's lane head. */
  readonly cloneHead: () => string;
  readonly runIn: (directory: string, args: readonly string[]) => string;
  readonly dispose: () => void;
};

const environment = (): NodeJS.ProcessEnv => ({
  ...process.env,
  GIT_AUTHOR_DATE: FIXTURE_DATE,
  GIT_COMMITTER_DATE: FIXTURE_DATE,
  GIT_AUTHOR_NAME: "Fixture",
  GIT_AUTHOR_EMAIL: "fixture@example.invalid",
  GIT_COMMITTER_NAME: "Fixture",
  GIT_COMMITTER_EMAIL: "fixture@example.invalid",
  GIT_TERMINAL_PROMPT: "0",
});

/**
 * Build the landscape: `base` is a normal repository holding the base branch;
 * `remote.git` is a bare clone of it and is the only declared remote; `clone`
 * is a clone of the base whose change branch is one commit behind a newer base
 * tip. `cwd` for the fetch seam is the clone.
 */
export const createFetchLandscape = (input: {
  readonly label: string;
  readonly branch?: string;
  readonly baseRef?: string;
}): FetchLandscape => {
  // The seam's `git merge` inherits the process environment; the isolated
  // period supplies the deterministic identity a headless CI host lacks.
  const isolation = isolateGitConfiguration();
  const root = mkdtempSync(join(tmpdir(), `gh412-fetch-${input.label}-`));
  const runIn = (directory: string, args: readonly string[]): string =>
    execFileSync("git", [...args], {
      cwd: directory,
      encoding: "utf8",
      env: environment(),
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  const baseRef = input.baseRef ?? "main-tools";
  const branch = input.branch ?? "feat/GH-412/parallel-lanes-lease-cap-sync";
  const baseRepository = join(root, "base");
  const bareRemote = join(root, "remote.git");
  const clone = join(root, "clone");

  runIn(root, ["init", "--quiet", "--initial-branch", baseRef, "base"]);
  writeFileSync(join(baseRepository, "base.txt"), "base\n");
  runIn(baseRepository, ["add", "base.txt"]);
  runIn(baseRepository, ["commit", "--quiet", "-m", "base"]);
  runIn(root, ["clone", "--quiet", "--bare", baseRepository, "remote.git"]);
  runIn(root, ["clone", "--quiet", bareRemote, "clone"]);
  // The lane branch starts at the current base tip.
  runIn(clone, ["checkout", "--quiet", "-b", branch]);
  writeFileSync(join(clone, "lane.txt"), "lane\n");
  runIn(clone, ["add", "lane.txt"]);
  runIn(clone, ["commit", "--quiet", "-m", "lane work"]);
  // The base moves ahead after the lane branched: a fresh commit on the bare
  // remote's base branch, which the clone has not fetched.
  const publisher = join(root, "publisher");
  runIn(root, ["clone", "--quiet", bareRemote, "publisher"]);
  writeFileSync(join(publisher, "ahead.txt"), "ahead\n");
  runIn(publisher, ["add", "ahead.txt"]);
  runIn(publisher, ["commit", "--quiet", "-m", "ahead"]);
  runIn(publisher, ["push", "--quiet", "origin", baseRef]);
  runIn(clone, ["remote", "set-url", "origin", bareRemote]);

  return {
    root,
    baseRepository,
    bareRemote,
    clone,
    branch,
    baseRef,
    baseHead: () => runIn(bareRemote, ["rev-parse", `refs/heads/${baseRef}`]),
    cloneHead: () => runIn(clone, ["rev-parse", "HEAD"]),
    runIn,
    dispose: () => {
      rmSync(root, { recursive: true, force: true });
      isolation.restore();
    },
  };
};
