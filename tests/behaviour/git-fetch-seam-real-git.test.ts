/**
 * GH-412 TC-FETCH-001 (real-git arm) — real git accepts the fetch argv and the
 * fetch is a read act: the fetched head is readable in the clone, and no
 * `refs/remotes/**` ref moves (only FETCH_HEAD is written).
 */
import { describe, expect, test } from "bun:test";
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
  });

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
  });
});
