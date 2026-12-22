/**
 * Shared release-suite helpers for `changeset-release-verdict.test.ts` and
 * `privacy-release.test.ts`. Kept out of the `*.test` module so importing the
 * helpers does not register the release suite's tests in another worker.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  classifyChangedPaths,
  readChangedPaths,
  renderMissingChangesetMessage,
} from "../../scripts/checks/changeset/classification";

export const gitAt = (root: string, args: string[]): string =>
  execFileSync("git", args, { cwd: root, encoding: "utf8" });

const FIXED_PACKAGES = [
  "@delivery-os/core",
  "@delivery-os/adapters",
  "@delivery-os/cli",
  "@delivery-os/mcp",
  "@delivery-os/opencode",
] as const;

export const parseChangeset = (
  text: string,
): { failure: string | null; packages: Record<string, string>; body: string } => {
  const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text);
  if (match === null)
    return { failure: "changeset frontmatter is malformed", packages: {}, body: "" };
  const packages: Record<string, string> = {};
  for (const line of (match[1] ?? "").split("\n")) {
    if (line.trim().length === 0) continue;
    const entry = /^"([^"]+)":\s*(minor|patch|major)\s*$/.exec(line);
    if (entry === null)
      return { failure: `malformed changeset line: ${line}`, packages: {}, body: "" };
    packages[entry[1] as string] = entry[2] as string;
  }
  return { failure: null, packages, body: (match[2] ?? "").trim() };
};

export const validateChangeset = (text: string): string[] => {
  const failures: string[] = [];
  const parsed = parseChangeset(text);
  if (parsed.failure !== null) return [parsed.failure];
  const names = Object.keys(parsed.packages).sort();
  if (JSON.stringify(names) !== JSON.stringify([...FIXED_PACKAGES].sort())) {
    failures.push("changeset must list exactly the five fixed-group packages");
  }
  for (const pkg of FIXED_PACKAGES) {
    if (parsed.packages[pkg] !== "minor") failures.push(`${pkg} must be minor`);
  }
  if (Object.hasOwn(parsed.packages, "@delivery-os/testkit")) {
    failures.push("testkit must not be in the fixed-group changeset");
  }
  if (parsed.body.length === 0) failures.push("changeset body must be non-empty");
  return failures;
};

export const preExistingViolations = (
  baseContents: Record<string, string>,
  currentContents: Record<string, string>,
): string[] => {
  const failures: string[] = [];
  for (const [path, base] of Object.entries(baseContents)) {
    const current = currentContents[path];
    if (current === undefined) {
      failures.push(`pre-existing changeset deleted: ${path}`);
    } else if (current !== base) {
      failures.push(`pre-existing changeset modified: ${path}`);
    }
  }
  return failures;
};

export const baseChangesetFilesOf = (root: string, baseCommit: string): string[] =>
  gitAt(root, ["ls-tree", "-r", "--name-only", baseCommit, "--", ".changeset/"])
    .split("\n")
    .filter((path) => path.endsWith(".md"));

export const currentChangesetFilesOf = (root: string): string[] => {
  const directory = join(root, ".changeset");
  if (!existsSync(directory)) return [];
  return readdirSync(directory)
    .filter((name) => name.endsWith(".md"))
    .map((name) => `.changeset/${name}`)
    .sort();
};

/** The pre-existing changesets as the merge base records them. */
export const preExistingContentsOf = (
  root: string,
  baseCommit: string,
  added: readonly string[],
): Record<string, string> => {
  const contents: Record<string, string> = {};
  const addedSet = new Set(added);
  for (const path of baseChangesetFilesOf(root, baseCommit)) {
    if (addedSet.has(path)) continue;
    contents[path] = gitAt(root, ["show", `${baseCommit}:${path}`]);
  }
  return contents;
};

/** The working tree's pre-existing changesets, excluding this delivery's own. */
export const currentContentsOf = (
  root: string,
  added: readonly string[],
): Record<string, string> => {
  const addedSet = new Set(added);
  const contents: Record<string, string> = {};
  for (const path of currentChangesetFilesOf(root)) {
    if (addedSet.has(path)) continue;
    contents[path] = readFileSync(join(root, path), "utf8");
  }
  return contents;
};

/**
 * The pure release verdict (`TR-2`, `F-5`): the same two inputs as the shared
 * classification core, satisfied or a failure whose message is the shared
 * missing-changeset verdict. It reads no git itself; the live suite adapts its
 * reads into it.
 */
export type ReleaseVerdict =
  | { readonly kind: "satisfied" }
  | { readonly kind: "failure"; readonly message: string };

export type ReleaseVerdictInput = {
  readonly changedPaths: readonly string[];
  readonly addedChangesets: readonly string[];
  readonly preExistingViolations?: readonly string[];
};

export const releaseVerdict = (input: ReleaseVerdictInput): ReleaseVerdict => {
  if (input.addedChangesets.length > 1) {
    return {
      kind: "failure",
      message: `release suite: expected exactly one added changeset, found: ${input.addedChangesets.join(", ")}`,
    };
  }
  if ((input.preExistingViolations?.length ?? 0) > 0) {
    return {
      kind: "failure",
      message: `release suite: ${(input.preExistingViolations ?? []).join("; ")}`,
    };
  }
  if (input.addedChangesets.length === 1) return { kind: "satisfied" };
  const classification = classifyChangedPaths(input.changedPaths, []);
  if (classification.classification === "documentation-only") return { kind: "satisfied" };
  return {
    kind: "failure",
    message: renderMissingChangesetMessage(classification.releaseAffecting),
  };
};

/**
 * The live adapter: the suite's own git reads over one repository and base,
 * adapted into the pure verdict. Byte-identity of every pre-existing changeset
 * is supplied here, so a delivery that only modifies or deletes one fails
 * whatever else it changed (`TDR-0083` DC-6, `TC-CHGSET-045`). A read that
 * cannot classify throws rather than answering satisfied.
 */
export const liveReleaseVerdict = (root: string, base: string): ReleaseVerdict => {
  const read = readChangedPaths(root, base);
  if (read.kind !== "read") {
    throw new Error(`release classification could not read the changed paths against ${base}`);
  }
  return releaseVerdict({
    changedPaths: read.changedPaths,
    addedChangesets: read.addedChangesets,
    preExistingViolations: preExistingViolations(
      preExistingContentsOf(root, read.mergeBase, read.addedChangesets),
      currentContentsOf(root, read.addedChangesets),
    ),
  });
};

/**
 * The shape arm's outcome: it validates only when this delivery added a
 * changeset, because the five shape guarantees describe the delivery's own
 * changeset. Zero added changesets means the shape arm has nothing to validate
 * and reports that; it performs no classification, so the release-metadata arm
 * that decides a documentation-only delivery runs independently.
 */
export type ShapeArmOutcome =
  | { readonly kind: "skipped"; readonly message: string }
  | { readonly kind: "validate" };

export const shapeArmOutcome = (addedChangesets: readonly string[]): ShapeArmOutcome =>
  addedChangesets.length === 0
    ? { kind: "skipped", message: "no changeset required for this delivery's shape arm" }
    : { kind: "validate" };
