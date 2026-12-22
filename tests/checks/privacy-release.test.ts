/**
 * TC-RELEASE-001/002 — exactly one new five-package minor changeset, every
 * pre-existing changeset untouched, no version hand-edit, unchanged lockfile,
 * no new dependency, and green release gates.
 */
import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { BASE_ANCHOR } from "../../scripts/checks/changeset/classification";
import {
  currentChangesetFilesOf,
  gitAt,
  liveReleaseVerdict,
  parseChangeset,
  preExistingContentsOf,
  preExistingViolations,
  shapeArmOutcome,
  validateChangeset,
} from "./privacy-release-support";
import { ROOT } from "./privacy-support";

const BASE = BASE_ANCHOR;
/**
 * The branch under review must add exactly one changeset; its name is the
 * delivery's own choice, so it is derived from the diff against the base
 * branch instead of pinned here. A test that pinned this delivery's file
 * name would fail every later delivery that lands its own changeset.
 */
const addedChangesetPathsIn = (root: string, base: string): string[] => {
  const nameStatus = gitAt(root, ["diff", "--name-status", `${base}...HEAD`, "--", ".changeset/"])
    .split("\n")
    .filter((line) => line.length > 0);
  const untracked = gitAt(root, ["ls-files", "--others", "--exclude-standard", "--", ".changeset/"])
    .split("\n")
    .filter((line) => line.length > 0);
  const added = [
    ...nameStatus.filter((line) => line.startsWith("A\t")).map((line) => line.slice(2)),
    ...untracked,
  ];
  return [...new Set(added)];
};

const addedChangesetPaths = (): string[] => addedChangesetPathsIn(ROOT, BASE);

const singleAddedChangeset = (): string => {
  const added = addedChangesetPaths();
  if (added.length !== 1) {
    throw new Error(`expected exactly one added changeset, found: ${added.join(", ") || "none"}`);
  }
  return added[0] as string;
};

const changesetPath = (): string => singleAddedChangeset();
const PACKAGE_DIRS = ["core", "adapters", "cli", "mcp", "opencode", "testkit"] as const;

const git = (args: string[]): string => gitAt(ROOT, args);

/**
 * The branch's true base. `origin/main-tools` can advance after the branch was
 * cut; changesets added to the base after that point are not this change's
 * responsibility, so pre-existing comparisons anchor on the merge base.
 */
const mergeBaseOf = (root: string, base: string): string =>
  gitAt(root, ["merge-base", base, "HEAD"]).trim();

const mergeBase = (): string => mergeBaseOf(ROOT, BASE);

const currentChangesetFiles = (): string[] => currentChangesetFilesOf(ROOT);

const baseContents = (): Record<string, string> =>
  preExistingContentsOf(ROOT, mergeBase(), addedChangesetPaths());

describe("TC-RELEASE-001 exactly one new five-package minor changeset", () => {
  test("exactly one changeset is added by this change and pre-existing ones are byte-identical", () => {
    const added = addedChangesetPaths();
    if (added.length === 0) {
      // Documentation-only deliveries change no release-affecting surface and
      // legitimately ship no changeset. The shared classification decides which
      // deliveries those are, so a release-affecting delivery without its
      // changeset fails by name instead of by a raw path list (F-5, A-8). The
      // live adapter supplies the pre-existing byte-identity rule too, so a
      // delivery that only edits or deletes a pre-existing changeset fails here
      // (TDR-0083 DC-6, TC-CHGSET-045).
      const verdict = liveReleaseVerdict(ROOT, BASE_ANCHOR);
      if (verdict.kind === "failure") throw new Error(verdict.message);
      return;
    }
    expect(added).toHaveLength(1);
    const nameStatus = git(["diff", "--name-status", `${BASE}...HEAD`, "--", ".changeset/"])
      .split("\n")
      .filter((line) => line.length > 0);
    expect(nameStatus.filter((line) => /^[MD]\t/.test(line))).toEqual([]);
    expect(existsSync(join(ROOT, changesetPath()))).toBe(true);

    const base = baseContents();
    const current: Record<string, string> = {};
    const addedPath = changesetPath();
    for (const path of currentChangesetFiles()) {
      if (path !== addedPath) current[path] = readFileSync(join(ROOT, path), "utf8");
    }
    expect(preExistingViolations(base, current)).toEqual([]);
    // The pre-existing changeset count grows with every delivery that lands on
    // the base branch, so only non-vacuity is asserted here; byte-identity above
    // and exactly-one-added prove the change's own release metadata.
    expect(Object.keys(base).length).toBeGreaterThan(0);
  }, 30_000);

  test("the added changeset declares exactly five minor packages and a body", () => {
    if (shapeArmOutcome(addedChangesetPaths()).kind === "skipped") return; // docs-only delivery
    const text = readFileSync(join(ROOT, changesetPath()), "utf8");
    expect(validateChangeset(text)).toEqual([]);
    const { body } = parseChangeset(text);
    expect(body.length).toBeGreaterThan(0);
  }, 30_000);

  test("changeset mutations are caught", () => {
    const addedPath = addedChangesetPaths()[0];
    if (addedPath === undefined) {
      // Docs-only delivery: only the pre-existing mutation probes apply.
      const baseOnly = baseContents();
      const modifiedOnly = { ...baseOnly };
      const firstOnly = Object.keys(modifiedOnly)[0] as string;
      modifiedOnly[firstOnly] = `${baseOnly[firstOnly] as string}\nmodified\n`;
      expect(
        preExistingViolations(baseOnly, modifiedOnly).some((failure) =>
          failure.includes("modified"),
        ),
      ).toBe(true);
      return;
    }
    const valid = readFileSync(join(ROOT, addedPath), "utf8");
    const withTestkit = valid.replace(
      '"@delivery-os/opencode": minor',
      '"@delivery-os/opencode": minor\n"@delivery-os/testkit": minor',
    );
    expect(validateChangeset(withTestkit).some((failure) => failure.includes("testkit"))).toBe(
      true,
    );

    const missing = valid.replace('"@delivery-os/mcp": minor\n', "");
    expect(validateChangeset(missing).some((failure) => failure.includes("five"))).toBe(true);

    const patch = valid.replace('"@delivery-os/core": minor', '"@delivery-os/core": patch');
    expect(validateChangeset(patch).some((failure) => failure.includes("core"))).toBe(true);

    const base = baseContents();
    const modified = { ...base };
    const first = Object.keys(modified)[0] as string;
    modified[first] = `${base[first] as string}\nmodified\n`;
    expect(
      preExistingViolations(base, modified).some((failure) => failure.includes("modified")),
    ).toBe(true);
    const deleted = { ...base };
    delete deleted[Object.keys(deleted)[0] as string];
    expect(
      preExistingViolations(base, deleted).some((failure) => failure.includes("deleted")),
    ).toBe(true);
  }, 30_000);

  test("changesets-group is green", () => {
    const result = spawnSync("bun", ["run", "scripts/checks/changesets-group.ts"], {
      cwd: ROOT,
      encoding: "utf8",
    });
    expect(result.status).toBe(0);
  }, 30_000);
});

describe("TC-RELEASE-002 no version hand-edits, unchanged lockfile, no new dependency", () => {
  test("manifests stay at the private pre-release version", () => {
    // Tree invariant: changesets own versioning; manifests stay 0.0.0 until
    // the release cut. Deliberately not a base-diff assertion: a diff against
    // a moving base branch is only meaningful at the PR that introduced it.
    for (const dir of PACKAGE_DIRS) {
      const manifest = JSON.parse(
        readFileSync(join(ROOT, "packages", dir, "package.json"), "utf8"),
      ) as {
        version: string;
      };
      expect(manifest.version, dir).toBe("0.0.0");
    }
  }, 30_000);

  test("the frozen install succeeds against the committed lockfile", () => {
    const result = spawnSync("pnpm", ["install", "--frozen-lockfile"], {
      cwd: ROOT,
      encoding: "utf8",
    });
    expect(result.status).toBe(0);
  }, 120_000);

  test("license audit and exports parity stay green", () => {
    for (const script of ["scripts/checks/license-audit.ts", "scripts/checks/exports-parity.ts"]) {
      const result = spawnSync("bun", ["run", script], { cwd: ROOT, encoding: "utf8" });
      expect(result.status, script).toBe(0);
    }
    const subpaths = spawnSync("bun", ["test", "tests/structure/subpaths.test.ts"], {
      cwd: ROOT,
      encoding: "utf8",
    });
    expect(subpaths.status).toBe(0);
  }, 120_000);
});
