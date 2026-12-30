/**
 * Test support for the changeset release-boundary suites: hermetic fixture
 * repositories, the pre-check process runner, and classification-module mutant
 * copies. No live repository file is ever written; every fixture root lives
 * under the git-ignored `tmp/tmpdir/` and is removed in teardown.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

export const ROOT = process.cwd();
export const SCRATCH_ROOT = join(ROOT, "tmp", "tmpdir");
export const CLASSIFICATION_MODULE = "../../scripts/checks/changeset/classification";
export const CLASSIFICATION_MODULE_PATH = "scripts/checks/changeset/classification.ts";
export const PRECHECK_PATH = "scripts/checks/changeset-precheck.ts";

const ensureScratchRoot = (): void => {
  mkdirSync(SCRATCH_ROOT, { recursive: true });
};

const writeInto = (root: string, relative: string, content: string): void => {
  const target = join(root, relative);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, content);
};

/** The option set a fixture repository is built from. */
export type ReleaseRepoOptions = {
  /** Files written and committed on the baseline `main` commit. */
  readonly committed?: Readonly<Record<string, string>>;
  /** Files written and committed on the `feature` branch after the cut. */
  readonly branchChanges?: Readonly<Record<string, string>>;
  /** Paths deleted on the `feature` branch. */
  readonly deleted?: readonly string[];
  /** Renames applied on the `feature` branch with `git mv`. */
  readonly renames?: readonly { readonly from: string; readonly to: string }[];
  /** One commit per element, applied to `main` after the branch was cut. */
  readonly advanceBase?: readonly Readonly<Record<string, string>>[];
  /** Uncommitted working-tree modifications. */
  readonly working?: Readonly<Record<string, string>>;
  /** Untracked-but-not-ignored files. */
  readonly untracked?: Readonly<Record<string, string>>;
  /** Point `refs/remotes/origin/main-tools` at the baseline commit. */
  readonly remoteBase?: boolean;
};

/** A hermetic fixture repository. */
export type ReleaseRepo = {
  readonly root: string;
  readonly baseline: string;
  readonly write: (relative: string, content: string) => void;
  readonly git: (args: readonly string[]) => string;
  readonly cleanup: () => void;
};

const DEFAULT_GITIGNORE = "tmp/\nnode_modules/\n.ai/local/\n";

/**
 * Create a hermetic fixture repository with a committed baseline on `main` and
 * a `feature` branch. It never copies this repository's `.git` and never reads
 * this repository's branch state.
 */
export const createReleaseRepo = (options: ReleaseRepoOptions = {}): ReleaseRepo => {
  ensureScratchRoot();
  const root = mkdtempSync(join(SCRATCH_ROOT, "gate-423-"));
  const git = (args: readonly string[]): string => {
    const result = spawnSync("git", [...args], { cwd: root, encoding: "utf8" });
    if (result.status !== 0) {
      throw new Error(`git ${args.join(" ")} failed: ${result.stderr ?? ""}`);
    }
    return (result.stdout ?? "").trim();
  };
  writeInto(root, ".gitignore", DEFAULT_GITIGNORE);
  for (const [relative, content] of Object.entries(options.committed ?? {})) {
    writeInto(root, relative, content);
  }
  git(["init", "-q"]);
  git(["symbolic-ref", "HEAD", "refs/heads/main"]);
  git(["config", "user.email", "fixture@example.invalid"]);
  git(["config", "user.name", "Release Fixture"]);
  git(["config", "commit.gpgsign", "false"]);
  git(["add", "-A"]);
  git(["commit", "-qm", "baseline"]);
  const baseline = git(["rev-parse", "HEAD"]);
  git(["checkout", "-q", "-b", "feature"]);

  for (const [relative, content] of Object.entries(options.branchChanges ?? {})) {
    writeInto(root, relative, content);
  }
  for (const path of options.deleted ?? []) git(["rm", "-q", path]);
  for (const rename of options.renames ?? []) {
    mkdirSync(dirname(join(root, rename.to)), { recursive: true });
    git(["mv", rename.from, rename.to]);
  }
  const branchTouched =
    Object.keys(options.branchChanges ?? {}).length > 0 ||
    (options.deleted?.length ?? 0) > 0 ||
    (options.renames?.length ?? 0) > 0;
  if (branchTouched) {
    git(["add", "-A"]);
    git(["commit", "-qm", "feature change"]);
  }

  for (const commit of options.advanceBase ?? []) {
    git(["checkout", "-q", "main"]);
    for (const [relative, content] of Object.entries(commit)) writeInto(root, relative, content);
    git(["add", "-A"]);
    git(["commit", "-qm", `base advance ${git(["rev-parse", "--short", "HEAD"])}`]);
    git(["checkout", "-q", "feature"]);
  }

  if (options.remoteBase === true) {
    git(["update-ref", "refs/remotes/origin/main-tools", baseline]);
  }
  for (const [relative, content] of Object.entries(options.working ?? {})) {
    writeInto(root, relative, content);
  }
  for (const [relative, content] of Object.entries(options.untracked ?? {})) {
    writeInto(root, relative, content);
  }

  return {
    root,
    baseline,
    write: (relative, content) => writeInto(root, relative, content),
    git,
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
};

/** One spawned pre-check result. */
export type PrecheckResult = {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
};

/** Spawn the real pre-check entry as a child process from the fixture root. */
export const runPrecheck = (
  root: string,
  args: readonly string[] = [],
  env: NodeJS.ProcessEnv = process.env,
): PrecheckResult => {
  const result = spawnSync(process.execPath, [join(ROOT, PRECHECK_PATH), ...args], {
    cwd: root,
    encoding: "utf8",
    env,
  });
  return { status: result.status, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
};

/** The combined stdout and stderr of a pre-check run. */
export const combinedOutput = (result: PrecheckResult): string =>
  `${result.stdout}${result.stderr}`;

export type ClassificationModule = typeof import("../../scripts/checks/changeset/classification");

/** A mutant classification module copy imported through a file URL. */
export type ClassificationMutant = {
  readonly root: string;
  readonly importModule: () => Promise<ClassificationModule>;
  readonly cleanup: () => void;
};

let mutantCounter = 0;

/**
 * Build a temp copy of the classification module with the supplied literal
 * replacements applied. The copy is imported through a `file://` URL so a
 * mutation probe never edits the delivered file.
 */
export const makeClassificationMutant = (
  replacements: readonly { readonly search: string; readonly replacement: string }[],
): ClassificationMutant => {
  ensureScratchRoot();
  const root = mkdtempSync(join(SCRATCH_ROOT, "gate-423-mutant-"));
  let source = readFileSync(join(ROOT, CLASSIFICATION_MODULE_PATH), "utf8");
  for (const replacement of replacements) {
    if (!source.includes(replacement.search)) {
      throw new Error(`mutant replacement not found: ${replacement.search}`);
    }
    source = source.replace(replacement.search, replacement.replacement);
  }
  const path = join(root, "classification-mutant.ts");
  writeFileSync(path, source);
  const version = mutantCounter;
  mutantCounter += 1;
  return {
    root,
    importModule: () =>
      import(`${pathToFileURL(path).href}?v=${version}`) as Promise<ClassificationModule>,
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
};

/** Count the boundary-table rows a module's `classifyPath` disagrees with. */
export const tableMismatches = (
  module: ClassificationModule,
  table: readonly { readonly path: string; readonly expected: string }[],
): string[] =>
  table.filter((row) => module.classifyPath(row.path) !== row.expected).map((row) => row.path);
