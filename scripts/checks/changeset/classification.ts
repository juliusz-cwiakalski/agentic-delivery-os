/**
 * The shared release-boundary classification core.
 *
 * One exhaustive allowlist states what a documentation-only delivery is; every
 * other path requires a changeset, so an unknown path can never be silently
 * exempted. The pre-check entry and the release suite both consume this module,
 * so the two surfaces cannot disagree about the boundary or the base anchor.
 *
 * `classifyChangedPaths` is pure. Only `readChangedPaths` performs the bounded
 * local git reads that produce the changed-path set, and it reads no network,
 * writes no file, and spawns no build or test runner.
 *
 * This module lives in a subdirectory on purpose: `scripts/checks/ci-topology.ts`
 * scans only the top-level `scripts/checks/*.ts` entries, and a library the
 * aggregate never invokes must not appear there (`scripts/checks/id-prefix/`
 * sets the precedent). The aggregate-invoked entry is
 * `scripts/checks/changeset-precheck.ts`.
 */
import { Buffer } from "node:buffer";
import { spawnSync } from "node:child_process";

/** The configured base branch in the form CI and lanes resolve it. */
export const BASE_ANCHOR = "origin/main-tools";

/** The classification outcome for one delivery (`DM-2`). */
export type Classification = "documentation-only" | "release-affecting";

/** The five declared documentation-only classes (`DM-1`). */
export type DocClass = "DOC-1" | "DOC-2" | "DOC-3" | "DOC-4" | "DOC-5";

/** One documentation-only class: prefix-matched, or an exact file set. */
export type DocumentationClass =
  | { readonly id: DocClass; readonly kind: "prefix"; readonly base: string }
  | { readonly id: DocClass; readonly kind: "exact"; readonly paths: readonly string[] };

/**
 * The enumerable boundary (`DEC-1`, `DM-1`). A path is documentation-only only
 * when it matches one of these classes; everything else requires a changeset.
 */
export const DOCUMENTATION_CLASSES: readonly DocumentationClass[] = [
  { id: "DOC-1", kind: "prefix", base: "doc" },
  { id: "DOC-2", kind: "exact", paths: ["README.md", "AGENTS.md", "CLAUDE.md"] },
  { id: "DOC-3", kind: "prefix", base: ".ai/memory" },
  { id: "DOC-4", kind: "prefix", base: ".changeset" },
  { id: "DOC-5", kind: "prefix", base: "packages/testkit" },
];

const RELEASE_AFFECTING: Classification = "release-affecting";
const DOCUMENTATION_ONLY: Classification = "documentation-only";

/** Segment-exact prefix match: `docx/` and `doc-other` never match `doc`. */
const isWithin = (base: string, path: string): boolean =>
  path === base || path.startsWith(`${base}/`);

/** The declared documentation-only class for a path, or `null` when none matches. */
export const docClassOf = (path: string): DocClass | null => {
  for (const entry of DOCUMENTATION_CLASSES) {
    const matches =
      entry.kind === "exact" ? entry.paths.includes(path) : isWithin(entry.base, path);
    if (matches) return entry.id;
  }
  return null;
};

/** Classify one path; an unmatched path is release-affecting (the safe default). */
export const classifyPath = (path: string): Classification =>
  docClassOf(path) === null ? RELEASE_AFFECTING : DOCUMENTATION_ONLY;

const sortUnique = (values: readonly string[]): string[] =>
  [...new Set(values)].sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));

/** The pure classification result (`DM-2`). */
export type ClassificationResult = {
  readonly classification: Classification;
  readonly releaseAffecting: readonly string[];
  readonly changesetsAdded: number;
};

/**
 * Classify a delivery from its explicit changed-path and added-changeset sets.
 *
 * Pure: no git read, no spawn, no write. The release-affecting subset is sorted
 * and deduplicated, so the result is independent of input order and of
 * duplicate paths.
 */
export const classifyChangedPaths = (
  changedPaths: readonly string[],
  addedChangesets: readonly string[],
): ClassificationResult => {
  const releaseAffecting = sortUnique(
    changedPaths.filter((path) => classifyPath(path) === RELEASE_AFFECTING),
  );
  return {
    classification: releaseAffecting.length === 0 ? DOCUMENTATION_ONLY : RELEASE_AFFECTING,
    releaseAffecting,
    changesetsAdded: sortUnique(addedChangesets).length,
  };
};

/** One row of the exported boundary table (`TR-4`). */
export type BoundaryCase = {
  readonly path: string;
  readonly expected: Classification;
  readonly docClass: DocClass | null;
};

const docOnly = (path: string, docClass: DocClass): BoundaryCase => ({
  path,
  expected: DOCUMENTATION_ONLY,
  docClass,
});
const requiresChangeset = (path: string): BoundaryCase => ({
  path,
  expected: RELEASE_AFFECTING,
  docClass: null,
});

/**
 * The boundary table as data (`TR-4`): every declared class, every named
 * release-affecting area, and the unknown-path probes, so a mutation probe can
 * evaluate the same table against a mutant module copy.
 */
export const BOUNDARY_CASES: readonly BoundaryCase[] = [
  // DOC-1
  docOnly("doc/spec/features/x.md", "DOC-1"),
  docOnly("doc/changes/2026-12/f/chg-x-spec.md", "DOC-1"),
  docOnly("doc/decisions/x.md", "DOC-1"),
  docOnly("doc/guides/x.md", "DOC-1"),
  docOnly("doc/templates/x.md", "DOC-1"),
  docOnly("doc/overview/x.md", "DOC-1"),
  docOnly("doc/planning/x.md", "DOC-1"),
  docOnly("doc/00-index.md", "DOC-1"),
  // DOC-2
  docOnly("README.md", "DOC-2"),
  docOnly("AGENTS.md", "DOC-2"),
  docOnly("CLAUDE.md", "DOC-2"),
  // DOC-3
  docOnly(".ai/memory/agents/spec-writer/README.md", "DOC-3"),
  docOnly(".ai/memory/lessons/x.md", "DOC-3"),
  docOnly(".ai/memory/README.md", "DOC-3"),
  // DOC-4
  docOnly(".changeset/x-minor.md", "DOC-4"),
  docOnly(".changeset/config.json", "DOC-4"),
  // DOC-5
  docOnly("packages/testkit/src/index.ts", "DOC-5"),
  docOnly("packages/testkit/package.json", "DOC-5"),
  docOnly("packages/testkit/src/conformance/x.ts", "DOC-5"),
  // Named release-affecting areas
  requiresChangeset("packages/core/src/branding/index.ts"),
  requiresChangeset("packages/adapters/src/io/x.ts"),
  requiresChangeset("packages/cli/src/index.ts"),
  requiresChangeset("packages/mcp/src/x.ts"),
  requiresChangeset("packages/opencode/src/x.ts"),
  requiresChangeset("scripts/gate/battery-durations.ts"),
  requiresChangeset("scripts/checks/changesets-group.ts"),
  requiresChangeset("tools/text-to-image"),
  requiresChangeset("tests/checks/privacy-release.test.ts"),
  requiresChangeset(".opencode/agents/coder.md"),
  requiresChangeset(".opencode/commands/check.md"),
  requiresChangeset(".ados-claude/agents/coder.md"),
  requiresChangeset(".ados-claude/skills/check/SKILL.md"),
  requiresChangeset(".ai/agent/pm-instructions.md"),
  requiresChangeset(".ai/rules/testing-strategy.md"),
  requiresChangeset(".github/workflows/ci.yml"),
  requiresChangeset(".github/workflows/release.yml"),
  requiresChangeset("package.json"),
  requiresChangeset("pnpm-lock.yaml"),
  requiresChangeset("tsconfig.json"),
  requiresChangeset("tsconfig.base.json"),
  requiresChangeset("biome.json"),
  requiresChangeset("bunfig.toml"),
  requiresChangeset(".dependency-cruiser.cjs"),
  // Unknown paths and prefix lookalikes
  requiresChangeset("newarea/thing.txt"),
  requiresChangeset("newarea/doc.txt"),
  requiresChangeset("LICENSE"),
  requiresChangeset("SECURITY.md"),
  requiresChangeset("CONTRIBUTING.md"),
  requiresChangeset("packages/testkit-notes.md"),
  requiresChangeset("docx/a.md"),
  requiresChangeset(".ai/memoryx/a.md"),
  requiresChangeset(".changesetx/a.md"),
  requiresChangeset("toolsx"),
];

/** At most this many offending paths are listed (`NFR-3`). */
export const MAX_LISTED_PATHS = 10;
/** The message never exceeds this many bytes (`NFR-3`). */
export const MAX_MESSAGE_BYTES = 2048;
/** One listed path is truncated to this many characters, keeping the bound. */
export const MAX_PATH_CHARS = 120;

const truncatePath = (path: string): string =>
  path.length <= MAX_PATH_CHARS ? path : `${path.slice(0, MAX_PATH_CHARS - 1)}…`;

const fitToByteBudget = (lines: readonly string[]): string => {
  const full = lines.join("\n");
  if (Buffer.byteLength(full, "utf8") <= MAX_MESSAGE_BYTES) return full;
  // Keep the cause and the remedy, drop listed paths from the end until it fits.
  const head = lines.slice(0, 2);
  const tail = lines.slice(-1);
  const middle = lines.slice(2, -1);
  while (
    middle.length > 0 &&
    Buffer.byteLength([...head, ...middle, ...tail].join("\n"), "utf8") > MAX_MESSAGE_BYTES
  ) {
    middle.pop();
  }
  return [...head, ...middle, ...tail].join("\n");
};

/**
 * Bound one already-composed one-line message to the declared byte budget
 * (`NFR-3`): the pre-check refuses with a message that never exceeds it,
 * whatever precondition it names.
 */
export const boundMessage = (message: string): string => {
  if (Buffer.byteLength(message, "utf8") <= MAX_MESSAGE_BYTES) return message;
  let end = message.length;
  while (end > 0 && Buffer.byteLength(`${message.slice(0, end)}…`, "utf8") > MAX_MESSAGE_BYTES) {
    end -= 1;
  }
  return `${message.slice(0, end)}…`;
};

/**
 * Render the bounded missing-changeset message (`F-2`, `NFR-3`): the cause, the
 * count, at most ten paths then a `+N more` tail, and the remedy. It prints no
 * absolute path, no clock, and no environment value.
 */
export const renderMissingChangesetMessage = (releaseAffecting: readonly string[]): string => {
  const listed = releaseAffecting.slice(0, MAX_LISTED_PATHS);
  const remaining = releaseAffecting.length - listed.length;
  const lines: string[] = [
    `missing changeset: ${String(releaseAffecting.length)} release-affecting path(s) changed and no changeset was added.`,
    "release-affecting paths:",
  ];
  for (const path of listed) lines.push(`  ${truncatePath(path)}`);
  if (remaining > 0) lines.push(`  +${String(remaining)} more`);
  lines.push(
    "Add one changeset file under .changeset/ listing the five fixed-group packages at minor; documentation-only deliveries need none.",
  );
  return fitToByteBudget(lines);
};

const isChangesetMarkdown = (path: string): boolean =>
  path.startsWith(".changeset/") && path.endsWith(".md");

const splitLines = (text: string): string[] =>
  text
    .split("\n")
    .map((line) => line.trimEnd())
    .filter((line) => line.length > 0);

type GitRead = { readonly status: number; readonly stdout: string };

const runGit = (root: string, args: readonly string[]): GitRead => {
  const result = spawnSync("git", [...args], {
    cwd: root,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });
  if (result.error !== undefined) return { status: -1, stdout: "" };
  return { status: result.status ?? -1, stdout: result.stdout ?? "" };
};

/** The changed-path read's result (`DM-4`). */
export type ChangedPathRead =
  | {
      readonly kind: "read";
      readonly mergeBase: string;
      readonly changedPaths: readonly string[];
      readonly addedChangesets: readonly string[];
    }
  | { readonly kind: "unresolvable-base"; readonly base: string; readonly detail: string }
  | { readonly kind: "not-a-repository"; readonly detail: string };

/**
 * Read the delivery's changed-path set: the union of the committed diff against
 * the merge base and untracked-but-not-ignored files. Rename detection is
 * disabled, so a rename contributes both endpoints as a deletion plus an
 * addition; a deletion contributes one path. Both endpoints of every change are
 * therefore classified (`F-1`, `DM-4`). `core.quotePath` is disabled on both
 * reads, so a non-ASCII path arrives unquoted and classifies by its class.
 */
export const readChangedPaths = (
  root: string = process.cwd(),
  base: string = BASE_ANCHOR,
): ChangedPathRead => {
  const inside = runGit(root, ["rev-parse", "--is-inside-work-tree"]);
  if (inside.status !== 0 || inside.stdout.trim() !== "true") {
    return { kind: "not-a-repository", detail: "the current directory is not a repository" };
  }
  const mergeBaseResult = runGit(root, ["merge-base", base, "HEAD"]);
  if (mergeBaseResult.status !== 0) {
    return {
      kind: "unresolvable-base",
      base,
      detail: `the base "${base}" could not be resolved`,
    };
  }
  const mergeBase = mergeBaseResult.stdout.trim();
  // `-c core.quotePath=false` keeps a non-ASCII path in its real bytes; the
  // default C-quotes it (`".changeset/caf\303\251-minor.md"`), which matches no
  // class and would answer `missing-changeset` for a documentation-only path.
  const statusResult = runGit(root, [
    "-c",
    "core.quotePath=false",
    "diff",
    "--name-status",
    "--no-renames",
    mergeBase,
  ]);
  if (statusResult.status !== 0) {
    return {
      kind: "unresolvable-base",
      base,
      detail: `the diff against "${base}" could not be read`,
    };
  }
  const untrackedResult = runGit(root, [
    "-c",
    "core.quotePath=false",
    "ls-files",
    "--others",
    "--exclude-standard",
  ]);
  if (untrackedResult.status !== 0) {
    return {
      kind: "unresolvable-base",
      base,
      detail: `the untracked file list could not be read`,
    };
  }
  const changed = new Set<string>();
  const addedChangesets = new Set<string>();
  for (const line of splitLines(statusResult.stdout)) {
    const [status, ...paths] = line.split("\t");
    if (status === undefined || status.length === 0) continue;
    for (const path of paths) {
      if (path.length === 0) continue;
      changed.add(path);
      if (status.startsWith("A") && isChangesetMarkdown(path)) addedChangesets.add(path);
    }
  }
  for (const path of splitLines(untrackedResult.stdout)) {
    changed.add(path);
    if (isChangesetMarkdown(path)) addedChangesets.add(path);
  }
  return {
    kind: "read",
    mergeBase,
    changedPaths: sortUnique([...changed]),
    addedChangesets: sortUnique([...addedChangesets]),
  };
};
