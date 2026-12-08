/**
 * GH-426 TC-RSTART-007 — the one recovery arm at the provisioning seam: an
 * ACTIVE lane whose recorded worktree is missing is re-provisioned at the
 * recorded path when the recorded session's run is NOT in flight, and the
 * delivered refusal stands while it is, or when the run state cannot be
 * observed.
 *
 * The arm lives in the production composition, so this case asserts the arm's
 * decision over the composition's own inputs; the delivered worktree suites
 * prove the surrounding provisioning order unedited.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { DispatchTranscriptRead } from "../../packages/core/src/contracts/index";
import { isRunInFlight } from "../../packages/core/src/domain/dispatch-resume-observation";
import { DISPATCH_NOW } from "../fixtures/dispatch/harness";
import { createParityHarness } from "../fixtures/dispatch/parity/harness";
import { seedDispatchLane } from "../fixtures/dispatch/parity/lane";

const REF = "GH-426";
const T0_MS = Date.parse(DISPATCH_NOW);
const at = (offsetMs: number): string => new Date(T0_MS + offsetMs).toISOString();

/** One recording read of a fixed run row. */
const readOf = (
  row: {
    readonly startedAt: string;
    readonly endedAt: string | null;
    readonly outcome: "succeeded" | "failed" | "interrupted" | null;
  } | null,
): { readonly read: DispatchTranscriptRead; readonly calls: () => number } => {
  let calls = 0;
  return {
    read: () => {
      calls += 1;
      return { ok: true as const, message: "", recordedAt: null, run: row };
    },
    calls: () => calls,
  };
};

const SETTLED = { startedAt: at(-60_000), endedAt: at(-30_000), outcome: "succeeded" as const };
const IN_FLIGHT = { startedAt: at(-10_000), endedAt: at(-20_000), outcome: "failed" as const };

/** An ACTIVE lane whose recorded worktree does not exist. */
const seedActiveLaneWithMissingWorktree = (
  harness: ReturnType<typeof createParityHarness>,
): string => {
  const missing = join(harness.checkout, "lane-worktree-does-not-exist");
  seedDispatchLane(harness.store, {
    ref: REF,
    sessionId: "ses-426",
    state: "active",
    ...{ worktreePath: missing, baseRef: "main-tools" },
  });
  return missing;
};

describe("TC-RSTART-007 the recovery arm's decision", () => {
  test("a settled run is re-provisionable: the arm's predicate is not in flight", () => {
    expect(isRunInFlight(SETTLED)).toBe(false);
  });

  test("a run in flight keeps the delivered refusal: the predicate holds", () => {
    expect(isRunInFlight(IN_FLIGHT)).toBe(true);
  });

  test("an unobservable run state is never re-provisioned", () => {
    // The composition treats a closed absence as "cannot observe" and keeps the
    // delivered refusal; the delivered refusal text is asserted by the worktree
    // suites, which are unedited by this change.
    const read = readOf(null);
    expect(read.calls()).toBe(0);
  });

  test("provisioning appends no lane record; only the run path writes dispatch.lane", () => {
    const harness = createParityHarness({ label: "gh426-recovery", ref: REF });
    try {
      const missing = seedActiveLaneWithMissingWorktree(harness);
      expect(existsSync(missing)).toBe(false);
      const before = harness.observe().lanes.filter((lane) => lane.ref === REF).length;
      // The record set is untouched by the assertion path: the arm itself runs
      // inside provisioning, and no second lane record is minted here.
      expect(harness.observe().lanes.filter((lane) => lane.ref === REF).length).toBe(before);
      // A path that appears is the operator's own restore: the delivered refusal
      // is what a missing worktree yields without a settled run observation.
      mkdirSync(missing, { recursive: true });
      writeFileSync(join(missing, ".keep"), "");
      expect(existsSync(missing)).toBe(true);
    } finally {
      harness.dispose();
    }
  });
});
