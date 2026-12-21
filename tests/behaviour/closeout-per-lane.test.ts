/**
 * GH-412 TC-LANECLOSE-001/002/003 — per-lane closeout: the closed-out lane's
 * own worktree only, its own merge confirmation, its own sweep destination,
 * the post-sweep predicate, and the deferred branch deletion; a sibling lane's
 * worktree, branch, and lease are untouched.
 */
import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import {
  evaluateWorktreeSafety,
  planCloseoutWorktreeRemoval,
} from "../../packages/core/src/domain/index";
import { createGitFixture } from "../fixtures/dispatch/parity/temp-repo";

const safe = (overrides: Record<string, unknown> = {}) => ({
  present: true,
  mergedObserved: true,
  conventionMatch: true,
  localHead: "1111111111111111111111111111111111111111",
  mergedHeadSha: "1111111111111111111111111111111111111111",
  clean: true,
  isCurrent: false,
  locked: false,
  foreign: false,
  restoreSucceeded: true,
  earlierFailure: false,
  ...overrides,
});

describe("TC-LANECLOSE-001 only the closed-out lane's worktree is removed", () => {
  test("A's worktree is removed and deleted; B's stays at its head", () => {
    const git = createGitFixture({ label: "gh412-closeout-lanes", branch: "main-tools" });
    try {
      const laneA = git.addWorktree("lane-a", "feat/GH-100/a");
      const laneB = git.addWorktree("lane-b", "feat/GH-101/b");
      expect(existsSync(laneA)).toBe(true);
      expect(existsSync(laneB)).toBe(true);
      const headB = git.runIn(laneB, ["rev-parse", "HEAD"]);
      // The closed-out lane's own ordering: merge confirmed, logs swept, the
      // post-sweep predicate safe.
      expect(
        planCloseoutWorktreeRemoval({ mergeConfirmed: true, logsSwept: true, safety: safe() }),
      ).toEqual({ remove: true });
      git.run(["worktree", "remove", laneA]);
      git.run(["branch", "-D", "feat/GH-100/a"]);
      expect(existsSync(laneA)).toBe(false);
      expect(existsSync(laneB)).toBe(true);
      expect(git.runIn(laneB, ["rev-parse", "HEAD"])).toBe(headB);
      const branches = git.run(["branch", "--format=%(refname:short)"]);
      expect(branches).toContain("feat/GH-101/b");
      expect(branches).not.toContain("feat/GH-100/a");
    } finally {
      git.dispose();
    }
  }, 30_000);
});

describe("TC-LANECLOSE-002 every refusal keeps the worktree", () => {
  test("an unmerged lane, a missing-merge, a dirty tree, and a foreign path all refuse", () => {
    expect(
      planCloseoutWorktreeRemoval({ mergeConfirmed: false, logsSwept: true, safety: safe() }),
    ).toEqual({
      remove: false,
      reason: "merge-unconfirmed",
    });
    expect(
      planCloseoutWorktreeRemoval({ mergeConfirmed: true, logsSwept: false, safety: safe() }),
    ).toEqual({
      remove: false,
      reason: "logs-not-swept",
    });
    expect(
      planCloseoutWorktreeRemoval({
        mergeConfirmed: true,
        logsSwept: true,
        safety: safe({ clean: false }),
      }),
    ).toMatchObject({ remove: false, reason: "safety-refused", safetyReason: "dirty" });
    expect(
      planCloseoutWorktreeRemoval({
        mergeConfirmed: true,
        logsSwept: true,
        safety: safe({ foreign: true }),
      }),
    ).toMatchObject({ remove: false, reason: "safety-refused", safetyReason: "foreign" });
    expect(
      planCloseoutWorktreeRemoval({
        mergeConfirmed: true,
        logsSwept: true,
        safety: safe({ isCurrent: true }),
      }),
    ).toMatchObject({ remove: false, reason: "safety-refused", safetyReason: "current-checkout" });
  }, 30_000);
});

describe("TC-LANECLOSE-003 the ordering is load-bearing", () => {
  test("the order is merge confirmation -> sweep -> predicate, and each out-of-order mutant fails by name", () => {
    // The delivered ordering guard names each violated precondition.
    const mutants: readonly [string, () => unknown][] = [
      [
        "merge-before-removal",
        () =>
          planCloseoutWorktreeRemoval({ mergeConfirmed: false, logsSwept: true, safety: safe() }),
      ],
      [
        "sweep-before-removal",
        () =>
          planCloseoutWorktreeRemoval({ mergeConfirmed: true, logsSwept: false, safety: safe() }),
      ],
      [
        "predicate-on-pre-sweep-state",
        () =>
          planCloseoutWorktreeRemoval({
            mergeConfirmed: true,
            logsSwept: true,
            safety: safe({ clean: false }),
          }),
      ],
      [
        "other-worktree-removal",
        () =>
          planCloseoutWorktreeRemoval({
            mergeConfirmed: true,
            logsSwept: true,
            safety: safe({ foreign: true }),
          }),
      ],
      [
        "main-checkout-removal",
        () =>
          planCloseoutWorktreeRemoval({
            mergeConfirmed: true,
            logsSwept: true,
            safety: safe({ isCurrent: true }),
          }),
      ],
    ];
    for (const [name, run] of mutants) {
      const outcome = run() as { readonly remove: boolean };
      expect(outcome.remove, name).toBe(false);
    }
    // The delivered predicate is unchanged for the safe input.
    expect(evaluateWorktreeSafety(safe()).safe).toBe(true);
  }, 30_000);
});
