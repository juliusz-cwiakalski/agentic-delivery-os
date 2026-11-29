/** TC-CAP-058 — the closeout half of the guard registry is present. */
import { describe, expect, test } from "bun:test";
import { CAPSULE_MUTANT_GUARDS } from "../fixtures/capsule/mutants";

describe("TC-CAP-058 closeout mutants", () => {
  test("every guard names the test suite that must fail", () => {
    expect(CAPSULE_MUTANT_GUARDS.every((guard) => guard.suite.endsWith(".test.ts"))).toBe(true);
  });
});

/* GH-412 TC-LANECLOSE-003 — the five per-lane ordering mutants fail by name. */
import { planCloseoutWorktreeRemoval } from "../../packages/core/src/domain/closeout-worktree";

const safeWorktree = {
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
};

describe("GH-412 the five per-lane closeout mutants", () => {
  test("each mutant is refused by its own named guard", () => {
    const mutants = {
      "removal-before-merge-confirmation": planCloseoutWorktreeRemoval({
        mergeConfirmed: false,
        logsSwept: true,
        safety: safeWorktree,
      }),
      "removal-before-sweep": planCloseoutWorktreeRemoval({
        mergeConfirmed: true,
        logsSwept: false,
        safety: safeWorktree,
      }),
      "predicate-on-pre-sweep-state": planCloseoutWorktreeRemoval({
        mergeConfirmed: true,
        logsSwept: true,
        safety: { ...safeWorktree, clean: false },
      }),
      "removal-of-the-other-worktree": planCloseoutWorktreeRemoval({
        mergeConfirmed: true,
        logsSwept: true,
        safety: { ...safeWorktree, foreign: true },
      }),
      "removal-of-the-main-checkout": planCloseoutWorktreeRemoval({
        mergeConfirmed: true,
        logsSwept: true,
        safety: { ...safeWorktree, isCurrent: true },
      }),
    } as const;
    for (const [name, outcome] of Object.entries(mutants)) {
      expect(outcome.remove, name).toBe(false);
    }
    expect(
      planCloseoutWorktreeRemoval({
        mergeConfirmed: true,
        logsSwept: true,
        safety: safeWorktree,
      }),
    ).toEqual({ remove: true });
  });
});
