/**
 * TC-PREFLIGHT-008 — admission re-runs the same checks on the current base: a
 * base that moved a cited path or version is re-checked, never assumed
 * (GH-435 F-5, AC-F5-8, AC-G1-7, DEC-9).
 */
import { describe, expect, test } from "bun:test";
import { runPreflight } from "@delivery-os/core";
import {
  CHANGE_REF,
  createPreflightHarness,
  type HarnessOptions,
} from "../fixtures/contract/preflight/harness";

describe("TC-PREFLIGHT-008 admission re-runs the same checks on the current base", () => {
  test("admission re-runs the same checks on the current base", async () => {
    // One tree over a mutable set of base facts: the admission run reads the
    // facts of the base it is given, not the ones an earlier run saw.
    const moved = { path: true, version: true, head: "base-a" };
    // The runtime reads the mutable facts, so a moved base is a fresh read.
    const options: HarnessOptions = {
      headSha: () => moved.head,
      pathExists: () => moved.path,
      versionResolves: () => moved.version,
    };
    const harness = createPreflightHarness(options);
    const live = harness.runtime;
    try {
      // 1. The base-A run passes.
      const first = await runPreflight(live, CHANGE_REF);
      expect(first.ok).toBe(true);
      expect(first.report.tree.headSha).toBe("base-a");
      expect(first.report.tree.worktree.length).toBeGreaterThan(0);
      const commandsA = harness.runs.length;

      // 2. The base moves a cited path and changes a cited version.
      moved.path = false;
      moved.version = false;
      moved.head = "base-b";

      // 3. The admission run re-checks both and now misses.
      const second = await runPreflight(live, CHANGE_REF);
      expect(second.ok).toBe(false);
      if (second.ok) throw new Error("the moved base passed");
      const categories = second.report.misses.map((miss) => miss.category);
      expect(categories).toContain("fact");
      expect(categories).toContain("version");
      expect(second.report.tree.headSha).toBe("base-b");

      // 4. The base-A result is never reused: the commands ran again.
      expect(harness.runs.length).toBeGreaterThan(commandsA);

      // 5. The admission run reports the tree it read.
      expect(second.report.tree).toEqual({
        headSha: "base-b",
        worktree: harness.runtime.worktreeRoot,
      });
      const viaCommand = await harness.run([CHANGE_REF]);
      expect(viaCommand.exitCode).toBe(1);
      const error = viaCommand.envelope?.error as Record<string, unknown>;
      // The delivered error object carries the code and the summary; the field
      // the miss names rides the summary, as the lint's own refusal does.
      expect(error.code).toBe("change.ref.unresolved");
      expect(String(error.summary)).toContain("facts[0].check.target");
    } finally {
      harness.dispose();
    }
  });
});
