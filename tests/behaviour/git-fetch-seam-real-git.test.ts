/**
 * GH-412 TC-FETCH-001 (real-git arm) — real git accepts the fetch argv and the
 * fetch is a read act: the fetched head is readable in the clone, and no
 * `refs/remotes/**` ref moves (only FETCH_HEAD is written).
 */
import { describe, expect, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { createGitFetchSeam } from "../../packages/adapters/src/git/fetch";
import { createFetchLandscape } from "../fixtures/dispatch/parity/fetch-remote";

describe("TC-FETCH-001 the fetch argv against a local bare repository", () => {
  test("the fetched base head is readable and no remote-tracking ref moves", async () => {
    const landscape = createFetchLandscape({ label: "real-git" });
    try {
      const before = landscape.runIn(landscape.clone, [
        "for-each-ref",
        "--format=%(refname) %(objectname)",
        "refs/remotes",
      ]);
      const seam = createGitFetchSeam({ cwd: landscape.clone });
      const outcome = await seam.fetchBase({
        branch: landscape.branch,
        baseRef: landscape.baseRef,
      });
      expect(outcome.outcome).toBe("fetched");
      if (outcome.outcome !== "fetched") return;
      expect(outcome.head).toBe(landscape.baseHead());
      const after = landscape.runIn(landscape.clone, [
        "for-each-ref",
        "--format=%(refname) %(objectname)",
        "refs/remotes",
      ]);
      expect(after).toBe(before);
      const fetchHead = landscape.runIn(landscape.clone, ["rev-parse", "FETCH_HEAD"]);
      expect(fetchHead).toBe(landscape.baseHead());
    } finally {
      landscape.dispose();
    }
  }, 30_000);

  test("a linked worktree reads its own FETCH_HEAD, independently per worktree", async () => {
    const landscape = createFetchLandscape({ label: "real-git-worktrees" });
    try {
      const laneA = join(landscape.root, "lane-a");
      const laneB = join(landscape.root, "lane-b");
      landscape.runIn(landscape.clone, ["worktree", "add", "--quiet", "-b", "feat/a", laneA]);
      landscape.runIn(landscape.clone, ["worktree", "add", "--quiet", "-b", "feat/b", laneB]);
      const first = await createGitFetchSeam({ cwd: laneA }).fetchBase({
        branch: landscape.branch,
        baseRef: landscape.baseRef,
      });
      expect(first.outcome).toBe("fetched");
      if (first.outcome !== "fetched") return;
      expect(first.head).toBe(landscape.baseHead());
      // Advance the remote base; the second worktree sees the new head while
      // the first worktree's own FETCH_HEAD is untouched.
      const publisher = join(landscape.root, "worktree-publisher");
      landscape.runIn(landscape.root, [
        "clone",
        "--quiet",
        landscape.bareRemote,
        "worktree-publisher",
      ]);
      writeFileSync(join(publisher, "second.txt"), "second\n");
      landscape.runIn(publisher, ["add", "second.txt"]);
      landscape.runIn(publisher, ["commit", "--quiet", "-m", "second"]);
      landscape.runIn(publisher, ["push", "--quiet", "origin", landscape.baseRef]);
      const second = await createGitFetchSeam({ cwd: laneB }).fetchBase({
        branch: landscape.branch,
        baseRef: landscape.baseRef,
      });
      expect(second.outcome).toBe("fetched");
      if (second.outcome !== "fetched") return;
      expect(second.head).toBe(landscape.baseHead());
      expect(second.head).not.toBe(first.head);
      expect(landscape.runIn(laneA, ["rev-parse", "FETCH_HEAD"])).toBe(first.head);
      expect(landscape.runIn(laneB, ["rev-parse", "FETCH_HEAD"])).toBe(second.head);
    } finally {
      landscape.dispose();
    }
  }, 30_000);

  test("a local path remote never touches the network", () => {
    const landscape = createFetchLandscape({ label: "local-only" });
    try {
      const urls = landscape
        .runIn(landscape.clone, ["remote", "-v"])
        .split("\n")
        .map((line) => line.split(/\s+/u)[1] ?? "");
      expect(urls.every((url) => url.startsWith("/"))).toBe(true);
    } finally {
      landscape.dispose();
    }
  }, 30_000);
});
