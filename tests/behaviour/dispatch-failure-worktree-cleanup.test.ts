/**
 * GH-472 AC-05 (PROOF-05, TC-05) — a dispatch that provisioned a fresh worktree
 * and then failed: the failure result carries the additive provisioning fact
 * (path and created), the CLI composition removes the worktree this attempt
 * created best-effort through the injected dirty-refusing remove seam and
 * discloses the removal or its refusal in the error summary, a retry provisions
 * and runs, a reused worktree is never removed, and a fresh worktree holding
 * local changes is retained with the refusal disclosed.
 *
 * The seams pinned for the coder:
 * - `DispatchWorktreeProvisioning` success arm gains `created: boolean`
 *   (absent reads as not created).
 * - `DispatchRunResult` failure arm gains `provisioning?: { path, created }`.
 * - `DispatchComposition` gains the injected `removeWorktree` seam (the git
 *   adapter's dirty-refusing shape), and the composed run applies it after a
 *   failure whose provisioning fact is `created: true`.
 *
 * Authored RED before the coder: the provisioning result carries no `created`
 * fact, the failure result carries no `provisioning` fact, and no cleanup calls
 * the remove seam.
 */
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { DispatchComposition } from "../../packages/cli/src/edge";
import { createDispatchCommandRuntime } from "../../packages/cli/src/edge";
import {
  type DispatchWorktreeProvisioning,
  runDispatch,
} from "../../packages/core/src/app/dispatch";
import type { HarnessSessionPort } from "../../packages/core/src/contracts/index";
import {
  COMPLETED_EVIDENCE,
  createDispatchState,
  createScriptedHarness,
  DISPATCH_NOW,
} from "../fixtures/dispatch/harness";

setDefaultTimeout(240_000);

// ---------------------------------------------------------------------------
// The engine seam: runDispatch carries the provisioning fact on a failure.
// ---------------------------------------------------------------------------

const runFailingDispatch = async (input: {
  readonly created: boolean;
  readonly worktreePath: string;
}) => {
  const state = createDispatchState("gh472-cleanup-fact");
  const scripted = createScriptedHarness({
    spawnFailure: {
      kind: "harness",
      code: "harness.version.unsupported",
      summary: "the harness version is outside the supported window",
    },
  });
  try {
    return await runDispatch({
      store: state.store,
      fenceToken: state.fenceToken,
      harness: scripted.port,
      harnessKind: "opencode",
      descriptor: { kind: "headless", workDirectory: "/nowhere", environment: [] },
      prompt: "deliver",
      ref: "GH-472",
      evidenceClass: "pilot",
      repository: "github.com/owner/repo",
      handoverState: "dual-run",
      nowIso: () => DISPATCH_NOW,
      newAttemptId: () => "attempt-gh472-cleanup",
      newDivergenceId: () => "DIV-GH472-CLEANUP",
      readTruth: async () => ({
        artifacts: {
          ok: true,
          value: {
            branchCommits: 1,
            pr: { state: "open", url: "https://x/pr", checks: { verdict: "success" } },
            pmNotes: { complete: true, phases: 11 },
          },
        },
        ledger: {
          ok: true,
          value: { completed: 10, total: 11, progressed: true, workRemaining: true },
        },
        tracker: { ok: true, value: { state: "in-progress", blocking: false } },
        ci: { ok: true, value: { verdict: "success" } },
        verifyOutcome: null,
        trackerToken: null,
        phasesComplete: false,
      }),
      claimLease: () => ({ ok: true as const, leaseId: "lease-gh472-cleanup" }),
      releaseLease: () => true,
      phaseLedger: { completed: 0, total: 11, variant: "full" },
      provisionWorktree: () =>
        ({
          ok: true,
          mode: "worktree",
          worktreePath: input.worktreePath,
          created: input.created,
        }) as unknown as DispatchWorktreeProvisioning,
    });
  } finally {
    state.dispose();
  }
};

describe("AC-05 the failure result carries the provisioning path and created fact", () => {
  test("a fresh worktree failure reports path and created: true", async () => {
    const result = await runFailingDispatch({ created: true, worktreePath: "/tmp/gh472-fresh" });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    const provisioning = (result.error as unknown as Record<string, unknown>)["provisioning"];
    expect(provisioning).toEqual({
      path: "/tmp/gh472-fresh",
      created: true,
      acquired: false,
      activeRecord: "not-attempted",
      attemptId: "attempt-gh472-cleanup",
    });
  }, 30_000);

  test("a reused worktree failure reports created: false", async () => {
    const result = await runFailingDispatch({ created: false, worktreePath: "/tmp/gh472-reused" });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    const provisioning = (result.error as unknown as Record<string, unknown>)["provisioning"];
    expect(provisioning).toEqual({
      path: "/tmp/gh472-reused",
      created: false,
      acquired: false,
      activeRecord: "not-attempted",
      attemptId: "attempt-gh472-cleanup",
    });
  }, 30_000);
});

// ---------------------------------------------------------------------------
// The CLI composition seam: the failed run's fresh worktree is cleaned up.
// ---------------------------------------------------------------------------

type RemoveOutcome =
  | { readonly ok: true }
  | { readonly ok: false; readonly code: string; readonly detail: string };

type CompositionFixture = {
  readonly runtime: ReturnType<typeof createDispatchCommandRuntime>;
  readonly worktreePath: string;
  readonly removeCalls: readonly string[];
  readonly sessionSpawns: () => number;
  readonly setRefuse: (value: boolean) => void;
  readonly dispose: () => void;
};

const makeComposition = (
  label: string,
  options: {
    readonly created: boolean;
    readonly dirty: boolean;
    readonly refuse: boolean;
  },
): CompositionFixture => {
  const state = createDispatchState(`gh472-${label}`);
  const worktreePath = join(state.root, "lane");
  const removeCalls: string[] = [];
  let spawns = 0;
  const refusingPort = createScriptedHarness({
    spawnFailure: {
      kind: "harness",
      code: "harness.version.unsupported",
      summary: "the harness version is outside the supported window",
    },
  }).port;
  const successPort = createScriptedHarness({ evidence: COMPLETED_EVIDENCE }).port;
  const counting = (port: HarnessSessionPort): HarnessSessionPort => ({
    ...port,
    spawn: async (input) => {
      spawns += 1;
      return port.spawn(input);
    },
  });
  const harnesses: Partial<Record<"opencode", HarnessSessionPort>> = {
    opencode: counting(options.refuse ? refusingPort : successPort),
  };

  const composition: DispatchComposition = {
    store: state.store,
    stateRoot: state.root,
    fenceToken: state.fenceToken,
    nowIso: () => DISPATCH_NOW,
    newAttemptId: (ref) => `attempt-${ref}`,
    newDivergenceId: () => `DIV-${label}`,
    harnesses,
    defaultHarness: "opencode",
    descriptor: { kind: "headless", workDirectory: "/nowhere", environment: [] },
    prompt: () => "deliver",
    repository: () => "github.com/owner/repo",
    readTruth: async () => ({
      artifacts: {
        ok: true,
        value: {
          branchCommits: 1,
          pr: { state: "open", url: "https://x/pr", checks: { verdict: "success" } },
          pmNotes: { complete: true, phases: 11 },
        },
      },
      ledger: {
        ok: true,
        value: { completed: 10, total: 11, progressed: true, workRemaining: true },
      },
      tracker: { ok: true, value: { state: "in-progress", blocking: false } },
      ci: { ok: true, value: { verdict: "success" } },
      verifyOutcome: null,
      trackerToken: null,
      phasesComplete: false,
    }),
    claimLease: () => ({ ok: true, leaseId: "lease-gh472-composition" }),
    releaseLease: () => true,
    provisionWorktree: () => {
      mkdirSync(worktreePath, { recursive: true });
      if (options.dirty) writeFileSync(join(worktreePath, "dirty-local.txt"), "local work\n");
      return {
        ok: true,
        mode: "worktree",
        worktreePath,
        created: options.created,
      } as unknown as DispatchWorktreeProvisioning;
    },
    phaseLedger: () => ({ completed: 0, total: 11, variant: "full" }),
    // The injected dirty-refusing remove seam, shaped like the git adapter.
    removeWorktree: async (input: { readonly path: string }): Promise<RemoveOutcome> => {
      removeCalls.push(input.path);
      if (existsSync(join(input.path, "dirty-local.txt"))) {
        return {
          ok: false,
          code: "closeout.branch.unsafe",
          detail: `the worktree at ${input.path} is dirty; clean it or remove the named path`,
        };
      }
      return { ok: true };
    },
  } as DispatchComposition;

  return {
    runtime: createDispatchCommandRuntime(composition),
    worktreePath,
    removeCalls,
    sessionSpawns: () => spawns,
    setRefuse: (value) => {
      harnesses.opencode = counting(value ? refusingPort : successPort);
    },
    dispose: () => {
      state.dispose();
    },
  };
};

const summaryOf = (
  result: Awaited<ReturnType<CompositionFixture["runtime"]["run"]["run"]>>,
): string => {
  if (result.ok) return "";
  return String((result.error as { readonly summary?: unknown }).summary ?? "");
};

describe("AC-05 the composition removes a failed dispatch's fresh worktree and a retry proceeds", () => {
  test("the fresh worktree is gone, the removal is disclosed, and the retry provisions and runs", async () => {
    const fixture = makeComposition("fresh", { created: true, dirty: false, refuse: true });
    try {
      const failed = await fixture.runtime.run.run({ ref: "GH-4721" });
      expect(failed.ok).toBe(false);
      if (failed.ok) return;
      const provisioning = (failed.error as unknown as Record<string, unknown>)["provisioning"];
      expect(provisioning).toEqual({
        path: fixture.worktreePath,
        created: true,
        acquired: false,
        activeRecord: "not-attempted",
        attemptId: "attempt-GH-4721",
      });
      // The fresh worktree this attempt created is removed through the seam.
      expect(fixture.removeCalls).toEqual([fixture.worktreePath]);
      expect(existsSync(fixture.worktreePath)).toBe(false);
      // The error summary discloses the worktree removal.
      const summary = summaryOf(failed);
      expect(summary.toLowerCase()).toContain("worktree");
      expect(summary).toContain(fixture.worktreePath);
      expect(summary).toMatch(/remov|delet|reclaim/u);

      // A retry of the same ref provisions and runs.
      fixture.setRefuse(false);
      const spawnedBefore = fixture.sessionSpawns();
      const retried = await fixture.runtime.run.run({ ref: "GH-4721" });
      expect(retried.ok).toBe(true);
      expect(existsSync(fixture.worktreePath)).toBe(true);
      expect(fixture.sessionSpawns()).toBeGreaterThan(spawnedBefore);
    } finally {
      fixture.dispose();
    }
  }, 30_000);
});

describe("AC-05 a reused worktree is never removed by the cleanup", () => {
  test("a failing run over a reused worktree leaves it in place and calls no removal", async () => {
    const fixture = makeComposition("reused", { created: false, dirty: false, refuse: true });
    try {
      const failed = await fixture.runtime.run.run({ ref: "GH-4722" });
      expect(failed.ok).toBe(false);
      if (failed.ok) return;
      const provisioning = (failed.error as unknown as Record<string, unknown>)["provisioning"];
      expect(provisioning).toEqual({
        path: fixture.worktreePath,
        created: false,
        acquired: false,
        activeRecord: "not-attempted",
        attemptId: "attempt-GH-4722",
      });
      // A reused worktree may carry a resumable lane: never removed.
      expect(fixture.removeCalls).toEqual([]);
      expect(existsSync(fixture.worktreePath)).toBe(true);
    } finally {
      fixture.dispose();
    }
  }, 30_000);
});

describe("AC-05 a fresh worktree holding local changes is retained and disclosed", () => {
  test("the dirty worktree is not deleted and the refusal is disclosed", async () => {
    const fixture = makeComposition("dirty", { created: true, dirty: true, refuse: true });
    try {
      const failed = await fixture.runtime.run.run({ ref: "GH-4723" });
      expect(failed.ok).toBe(false);
      if (failed.ok) return;
      // The seam was asked to remove it, refused, and nothing was deleted.
      expect(fixture.removeCalls).toEqual([fixture.worktreePath]);
      expect(existsSync(join(fixture.worktreePath, "dirty-local.txt"))).toBe(true);
      const summary = summaryOf(failed);
      expect(summary.toLowerCase()).toContain("worktree");
      expect(summary).toContain(fixture.worktreePath);
      expect(summary).toMatch(/retain|kept|refus|dirty|not removed|could not remove/u);
    } finally {
      fixture.dispose();
    }
  }, 30_000);
});
