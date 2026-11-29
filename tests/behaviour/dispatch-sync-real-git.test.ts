/**
 * GH-412 TC-SYNCTAIL-009 — the append-only sync merge against real git: a
 * two-parent merge with the lane's previous head first, never a rebase; the
 * conflict arm aborts and restores the head; the dirty-tree and detached-HEAD
 * preconditions refuse before any merge starts; and the merged range's subject
 * is one the delivered commit-range gate ignores.
 */
import { describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createGitMergeSeam } from "../../packages/adapters/src/git/merge";
import { MERGE_GIT_OPERATIONS } from "../../packages/core/src/contracts/merge";
import { createFetchLandscape } from "../fixtures/dispatch/parity/fetch-remote";
import { createCommitlintRepo } from "../fixtures/lint/commitlint-repo";

describe("TC-SYNCTAIL-009 the append-only sync merge", () => {
  test("the merge is a two-parent commit with the lane head first", async () => {
    const landscape = createFetchLandscape({ label: "merge-clean" });
    try {
      const baseHead = fetchBase(landscape);
      const laneHead = landscape.cloneHead();
      const seam = createGitMergeSeam({ cwd: landscape.clone });
      const outcome = await seam.syncMerge({ branch: landscape.branch, baseHead });
      expect(outcome.outcome).toBe("merged");
      if (outcome.outcome !== "merged") return;
      expect(outcome.headBefore).toBe(laneHead);
      expect(outcome.headAfter).not.toBe(laneHead);
      const parents = landscape
        .runIn(landscape.clone, ["rev-list", "--parents", "-n", "1", "HEAD"])
        .split(" ");
      expect(parents).toHaveLength(3);
      expect(parents[1]).toBe(laneHead);
      expect(parents[2]).toBe(baseHead);
      // The sync merge is not a rebase: the lane head is still an ancestor.
      expect(
        landscape.runIn(landscape.clone, ["merge-base", "--is-ancestor", laneHead, "HEAD"]),
      ).toBe("");
    } finally {
      landscape.dispose();
    }
  });

  test("a conflict names the paths, aborts, and leaves the head unchanged", async () => {
    const landscape = createFetchLandscape({ label: "merge-conflict" });
    try {
      const baseHead = fetchBase(landscape);
      const laneHead = landscape.cloneHead();
      // The same file changes on both sides: a real conflict at the merge.
      writeFileSync(join(landscape.clone, "shared.txt"), "lane side\n");
      landscape.runIn(landscape.clone, ["add", "shared.txt"]);
      landscape.runIn(landscape.clone, ["commit", "--quiet", "-m", "lane shared"]);
      const laneTip = landscape.cloneHead();
      // Publish a conflicting base commit and fetch it.
      const publisher = join(landscape.root, "conflict-publisher");
      landscape.runIn(landscape.root, [
        "clone",
        "--quiet",
        landscape.bareRemote,
        "conflict-publisher",
      ]);
      writeFileSync(join(publisher, "shared.txt"), "base side\n");
      landscape.runIn(publisher, ["add", "shared.txt"]);
      landscape.runIn(publisher, ["commit", "--quiet", "-m", "base shared"]);
      landscape.runIn(publisher, ["push", "--quiet", "origin", landscape.baseRef]);
      const conflictingBase = fetchBase(landscape);
      expect(conflictingBase).not.toBe(baseHead);
      const seam = createGitMergeSeam({ cwd: landscape.clone });
      const outcome = await seam.syncMerge({
        branch: landscape.branch,
        baseHead: conflictingBase,
      });
      expect(outcome.outcome).toBe("conflicted");
      if (outcome.outcome === "conflicted") expect(outcome.paths).toContain("shared.txt");
      expect(landscape.cloneHead()).toBe(laneTip);
      expect(landscape.runIn(landscape.clone, ["status", "--porcelain"])).toBe("");
      expect(laneHead).toBeDefined();
    } finally {
      landscape.dispose();
    }
  });

  test("a dirty tracked tree and a detached HEAD refuse before any merge", async () => {
    const landscape = createFetchLandscape({ label: "merge-preconditions" });
    try {
      const baseHead = fetchBase(landscape);
      const seam = createGitMergeSeam({ cwd: landscape.clone });
      writeFileSync(join(landscape.clone, "base.txt"), "modified\n");
      const dirty = await seam.syncMerge({ branch: landscape.branch, baseHead });
      expect(dirty).toEqual({ outcome: "precondition-unmet", precondition: "dirty-tree" });
      landscape.runIn(landscape.clone, ["checkout", "--quiet", "--", "base.txt"]);
      landscape.runIn(landscape.clone, ["checkout", "--quiet", "--detach"]);
      const detached = await seam.syncMerge({ branch: landscape.branch, baseHead });
      expect(detached).toEqual({ outcome: "precondition-unmet", precondition: "detached-head" });
    } finally {
      landscape.dispose();
    }
  });

  test("the delivered gate reads PASS over the seeded fixture (TP-R17)", () => {
    const fixture = createCommitlintRepo({ label: "sync-gate-pass" });
    try {
      const output = execFileSync(
        "bash",
        [join(process.cwd(), "scripts/lint-commit-range.sh"), "--base", fixture.base],
        {
          cwd: fixture.root,
          encoding: "utf8",
          env: { ...process.env, TMPDIR: join(process.cwd(), "tmp/tmpdir") },
          stdio: ["ignore", "pipe", "pipe"],
        },
      );
      expect(output).toContain("VERDICT: PASS");
      expect(output).not.toContain("VERDICT: SKIP");
    } finally {
      fixture.dispose();
    }
  });

  test("the operation union declares the append-only merge and no force", () => {
    expect(MERGE_GIT_OPERATIONS).toContain("append-only-merge");
    for (const operation of MERGE_GIT_OPERATIONS) {
      expect(operation).not.toMatch(/force|push|reset|hard|delete-remote/u);
    }
  });
});

/** Fetch the base tip and return it, exercising the sibling seam. */
const fetchBase = (landscape: ReturnType<typeof createFetchLandscape>): string => {
  landscape.runIn(landscape.clone, ["fetch", "--quiet", "origin", landscape.baseRef]);
  return landscape.runIn(landscape.clone, ["rev-parse", "FETCH_HEAD"]);
};

describe("GH-412 R34 an in-progress rebase is an unmet sync precondition", () => {
  test("a rebase state directory refuses with merge-in-progress before any merge", async () => {
    const landscape = createFetchLandscape({ label: "merge-rebase-precondition" });
    try {
      const baseHead = fetchBase(landscape);
      const gitDirectory = landscape.runIn(landscape.clone, ["rev-parse", "--absolute-git-dir"]);
      mkdirSync(join(gitDirectory, "rebase-merge"), { recursive: true });
      const seam = createGitMergeSeam({ cwd: landscape.clone });
      const outcome = await seam.syncMerge({ branch: landscape.branch, baseHead });
      expect(outcome).toEqual({ outcome: "precondition-unmet", precondition: "merge-in-progress" });
      rmSync(join(gitDirectory, "rebase-merge"), { recursive: true, force: true });
      expect((await seam.syncMerge({ branch: landscape.branch, baseHead })).outcome).toBe("merged");
    } finally {
      landscape.dispose();
    }
  });
});
