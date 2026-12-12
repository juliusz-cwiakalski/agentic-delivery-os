/**
 * The governing worktree-lane lifecycle fixture (GH-404 F-2, F-3, F-8;
 * TC-WT-003/004/005, TC-ENV-001/002, TC-REG-002; AC-F2-1, AC-F3-1, AC-F8-1;
 * NFR-2, NFR-7). Hermetic end to end: temporary git repositories, temporary
 * state stores, scripted harnesses, and install/build STUBS (RSK-T5) — no
 * network, no credentials, zero timing assertions (TC-ENV-004 is delivery
 * evidence in the change pm-notes, never a suite assertion).
 */
import { describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createGitBranchSeam } from "@delivery-os/adapters/git";
import type { DispatchWorktreeProvisioning } from "../../packages/core/src/app/dispatch";
import { runDispatch } from "../../packages/core/src/app/dispatch";
import { newestDispatchLaneWorktreePaths } from "../../packages/core/src/app/dispatch-lane-view";
import {
  isDispatchLaneRecord,
  latestDispatchLaneFor,
  latestDispatchLaneWorktreeFor,
  readDispatchAttempts,
  readDispatchLanes,
  readDispatchLaneWorktrees,
} from "../../packages/core/src/app/dispatch-ledger";
import { resolveLaneWorktreePlacement } from "../../packages/core/src/app/state-scope";
import {
  DISPATCH_LANE_PAYLOAD_SCHEMA,
  DISPATCH_LANE_WORKTREE_RECORD_KIND,
} from "../../packages/core/src/contracts/dispatch";
import { deriveLaneWorktreeEnvironment } from "../../packages/core/src/domain/lane-worktree-plan";
import {
  COMPLETED_EVIDENCE,
  createDispatchState,
  createScriptedHarness,
} from "../fixtures/dispatch/harness";
import { failLaneAppends } from "../fixtures/dispatch/parity/lane";
import type { StateStorePort } from "../../packages/core/src/contracts/index";

/** A temporary git repository parked on its base branch, clean. */
const makeBaseRepo = (): {
  readonly directory: string;
  readonly baseRef: string;
  readonly run: (args: readonly string[]) => string;
  readonly remove: () => void;
} => {
  const directory = mkdtempSync(join(tmpdir(), "gh404-lane-repo-"));
  const run = (args: readonly string[]): string =>
    execFileSync("git", [...args], { cwd: directory, encoding: "utf8" }).trim();
  run(["init", "-q", "-b", "main-tools"]);
  run(["config", "user.email", "gh404@example.invalid"]);
  run(["config", "user.name", "GH-404 Fixture"]);
  run(["commit", "-q", "--allow-empty", "-m", "base"]);
  return {
    directory,
    baseRef: "main-tools",
    run,
    remove: () => rmSync(directory, { recursive: true, force: true }),
  };
};

const isClean = (repoDirectory: string): boolean =>
  execFileSync("git", ["status", "--porcelain"], {
    cwd: repoDirectory,
    encoding: "utf8",
  }).trim().length === 0;

const branchOf = (repoDirectory: string): string =>
  execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], {
    cwd: repoDirectory,
    encoding: "utf8",
  }).trim();

/** The real provisioning stub: creation + gate temp dir, install/build stubbed. */
const makeProvisioner = (input: {
  readonly repo: ReturnType<typeof makeBaseRepo>;
  readonly configuredRoot?: string;
  readonly placementRoot?: string;
  readonly steps: string[];
  readonly mode: "worktree" | "in-checkout";
}) => {
  const environment = {
    current: undefined as ReturnType<typeof deriveLaneWorktreeEnvironment> | undefined,
  };
  return async (ref: string): Promise<DispatchWorktreeProvisioning> => {
    if (input.mode === "in-checkout") return { ok: true, mode: "in-checkout" };
    const placement = resolveLaneWorktreePlacement({
      physicalCheckoutRoot: input.placementRoot ?? input.repo.directory,
      ...(input.configuredRoot === undefined ? {} : { configuredRoot: input.configuredRoot }),
      ref,
    });
    const derived = deriveLaneWorktreeEnvironment({ worktreePath: placement.worktreePath });
    environment.current = derived;
    // JUSTIFIED (review F-6 re-work): this suite is the ENGINE-seam fixture —
    // it drives runDispatch directly with a stub provisioning port to pin the
    // engine's own sequence (lease-first, descriptor workDirectory, DM-1).
    // The production-path composition is proven by
    // tests/behaviour/dispatch-production-worktree.test.ts. The stub provisions
    // via the delivered seam, DETACHED at the base tip (Decision 1 — no lane
    // branch).
    const created = await createGitBranchSeam({
      cwd: input.repo.directory,
      timeoutMs: 10_000,
    }).addWorktree({
      path: placement.worktreePath,
      baseRef: input.repo.baseRef,
    });
    if (!created.ok) {
      return { ok: false, code: created.code, detail: created.detail };
    }
    // The ordered provisioning steps (install, gate build) — STUBBED (RSK-T5):
    // recorded, never executed, never timed. The gate temporary directory is
    // created inside the worktree for real (DEC-6).
    input.steps.push("install-dependencies");
    input.steps.push("build-gate-prerequisites");
    input.steps.push("create-gate-temporary-directory");
    mkdirSync(derived.gateTemporaryDirectory, { recursive: true });
    return {
      ok: true,
      mode: "worktree",
      worktreePath: placement.worktreePath,
    };
  };
};

/** A completed truth read: the delivered all-arms-satisfied fixture. */
const completedTruth = () => ({
  artifacts: {
    ok: true as const,
    value: {
      branchCommits: 1,
      pr: { state: "open", url: "https://x/pr", checks: { verdict: "success" } },
      pmNotes: { complete: true, phases: 11 },
    },
  },
  ledger: {
    ok: true as const,
    value: { completed: 10, total: 11, progressed: true, workRemaining: true },
  },
  tracker: { ok: true as const, value: { state: "in-progress", blocking: false } },
  ci: { ok: true as const, value: { verdict: "success" } },
  verifyOutcome: null,
  trackerToken: null,
  phasesComplete: false,
});

/**
 * GH-495 TC-01/TC-07: a provisioning stub that REUSES the newest durable
 * lane-worktree record when its path exists, and otherwise creates a detached
 * worktree through the delivered seam. It faithfully mirrors the production
 * read side, so the case proves the engine's durable write enables reuse.
 */
const makeWorktreeRecordReuser = (input: {
  readonly repo: ReturnType<typeof makeBaseRepo>;
  readonly state: ReturnType<typeof createDispatchState>;
}) => {
  return async (ref: string): Promise<DispatchWorktreeProvisioning> => {
    const read = readDispatchLaneWorktrees(input.state.store);
    const newest = read.ok ? latestDispatchLaneWorktreeFor(read.records, ref) : undefined;
    if (newest !== undefined && existsSync(newest.worktreePath)) {
      return { ok: true, mode: "worktree", worktreePath: newest.worktreePath };
    }
    const placement = resolveLaneWorktreePlacement({
      physicalCheckoutRoot: input.repo.directory,
      ref,
    });
    const created = await createGitBranchSeam({
      cwd: input.repo.directory,
      timeoutMs: 10_000,
    }).addWorktree({ path: placement.worktreePath, baseRef: input.repo.baseRef });
    if (!created.ok) {
      return { ok: false, code: created.code, detail: created.detail };
    }
    const derived = deriveLaneWorktreeEnvironment({ worktreePath: placement.worktreePath });
    mkdirSync(derived.gateTemporaryDirectory, { recursive: true });
    return { ok: true, mode: "worktree", worktreePath: placement.worktreePath };
  };
};

describe("TC-WT-003 dispatch creates the worktree before the first phase, lease-first", () => {
  test("the lease is claimed, the worktree is provisioned, then the lane spawns in it", async () => {
    const repo = makeBaseRepo();
    const state = createDispatchState("wt-lease-first");
    const order: string[] = [];
    const steps: string[] = [];
    const provision = makeProvisioner({ repo, steps, mode: "worktree" });
    const scripted = createScriptedHarness({ evidence: COMPLETED_EVIDENCE });
    const spawnInputs = scripted.spawnInputs;
    // GH-495 TC-07: observe the durable record set AT SPAWN TIME, proving the
    // worktree record was appended after provisioning and before the spawn.
    let worktreeRecordsAtSpawn = -1;
    const harnessPort = {
      ...scripted.port,
      spawn: async (input: Parameters<typeof scripted.port.spawn>[0]) => {
        const read = readDispatchLaneWorktrees(state.store);
        worktreeRecordsAtSpawn = read.ok
          ? read.records.filter((record) => record.ref === "GH-401").length
          : -1;
        return scripted.port.spawn(input);
      },
    };
    try {
      const result = await runDispatch({
        store: state.store,
        fenceToken: state.fenceToken,
        harness: harnessPort,
        harnessKind: "opencode",
        descriptor: { kind: "headless", workDirectory: repo.directory, environment: [] },
        prompt: "deliver",
        ref: "GH-401",
        evidenceClass: "pilot",
        repository: "github.com/owner/repo",
        handoverState: "dual-run",
        baseRef: "main-tools",
        nowIso: () => "2026-11-25T12:00:00.000Z",
        newAttemptId: () => "attempt-wt",
        newDivergenceId: () => "DIV-WT",
        readTruth: async () => completedTruth(),
        claimLease: () => {
          order.push("lease");
          return { ok: true as const, leaseId: "lease-wt" };
        },
        releaseLease: () => true,
        phaseLedger: { completed: 0, total: 11, variant: "full" },
        laneOwner: { processId: 1, startedAt: "2026-11-25T12:00:00.000Z" },
        provisionWorktree: () => {
          order.push("provision");
          return provision("GH-401");
        },
      });
      expect(result.ok).toBe(true);
      // The lease-first order is the engine's own sequence (NG-2), and the
      // provisioning steps all ran before the lane's first phase.
      expect(order).toEqual(["lease", "provision"]);
      // GH-495 TC-07: the worktree record is appended after provisioning and
      // before the first spawn.
      expect(worktreeRecordsAtSpawn).toBe(1);
      const worktreeRecords = readDispatchLaneWorktrees(state.store);
      const durable = worktreeRecords.ok
        ? latestDispatchLaneWorktreeFor(worktreeRecords.records, "GH-401")
        : undefined;
      expect(durable?.attemptId).toBe("attempt-wt");
      expect(durable?.harnessKind).toBe("opencode");
      expect(durable?.baseRef).toBe("main-tools");
      expect(durable?.owner).toEqual({
        processId: 1,
        startedAt: "2026-11-25T12:00:00.000Z",
      });
      expect(steps).toEqual([
        "install-dependencies",
        "build-gate-prerequisites",
        "create-gate-temporary-directory",
      ]);
      // The lane spawns INSIDE the worktree (F-3).
      const worktreePath = spawnInputs[0]?.descriptor.workDirectory ?? "";
      expect(worktreePath).toContain("GH-401");
      expect(existsSync(worktreePath)).toBe(true);
      // Decision 1: DETACHED at the base tip — no lane branch exists.
      expect(branchOf(worktreePath)).toBe("HEAD");
      // The worktree is a sibling of the main checkout at the base tip.
      expect(worktreePath.startsWith(`${repo.directory}-`)).toBe(true);
      expect(repo.run(["-C", worktreePath, "rev-parse", "HEAD"])).toBe(
        repo.run(["rev-parse", repo.baseRef]),
      );
      // The main checkout stays on the base branch and clean (NFR-2).
      expect(branchOf(repo.directory)).toBe(repo.baseRef);
      expect(isClean(repo.directory)).toBe(true);
      // The lane record carries the worktree context (DM-1).
      const lanes = readDispatchLanes(state.store);
      const latest = lanes.ok ? latestDispatchLaneFor(lanes.records, "GH-401") : undefined;
      expect(latest?.worktreePath).toBe(worktreePath);
      // GH-495 TC-07: the durable worktree record names the same path.
      expect(durable?.worktreePath).toBe(worktreePath);
      // The join source maps it (the (repository, ref)-keyed join; review F-7).
      expect(
        newestDispatchLaneWorktreePaths(lanes.ok ? lanes.records : [])[
          `github.com/owner/repo|GH-401`
        ],
      ).toBe(worktreePath);
    } finally {
      const worktreePath = spawnInputs[0]?.descriptor.workDirectory;
      if (worktreePath !== undefined && existsSync(worktreePath)) {
        repo.run(["worktree", "remove", "--force", worktreePath]);
      }
      repo.remove();
      state.dispose();
    }
  });

  test("a provisioning refusal releases the lease and surfaces without retry", async () => {
    const state = createDispatchState("wt-refusal");
    const scripted = createScriptedHarness({ evidence: COMPLETED_EVIDENCE });
    let provisions = 0;
    try {
      const result = await runDispatch({
        store: state.store,
        fenceToken: state.fenceToken,
        harness: scripted.port,
        harnessKind: "opencode",
        descriptor: { kind: "headless", workDirectory: "/nowhere", environment: [] },
        prompt: "deliver",
        ref: "GH-402",
        evidenceClass: "pilot",
        repository: "github.com/owner/repo",
        handoverState: "dual-run",
        nowIso: () => "2026-11-25T12:00:00.000Z",
        newAttemptId: () => "attempt-wt2",
        newDivergenceId: () => "DIV-WT2",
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
        claimLease: () => ({ ok: true as const, leaseId: "lease-wt2" }),
        releaseLease: () => true,
        phaseLedger: { completed: 0, total: 11, variant: "full" },
        provisionWorktree: () => {
          provisions += 1;
          return {
            ok: false,
            code: "worktree-add-refused",
            detail: "git refused the worktree creation (128)",
          };
        },
      });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe("dispatch.session.spawn-failed");
        expect(result.error.summary).toContain("the lane worktree could not be provisioned");
      }
      // Zero retries: exactly one provisioning attempt, zero spawns.
      expect(provisions).toBe(1);
      expect(scripted.calls.filter((call) => call === "spawn")).toHaveLength(0);
    } finally {
      state.dispose();
    }
  });
});

/**
 * GH-495 TC-01 (AC-01) — a worktree provisioned by a dispatch that then hit a
 * refused state write is reused by the next dispatch: the durable record the
 * engine appended before the first spawn lets the retry resolve the recorded
 * path, create no second worktree, and report no `worktree-add-refused`.
 */
describe("TC-01 a refused state write after provisioning leaves a reusable worktree record", () => {
  test("the next dispatch spawns in the recorded path with one worktree and no worktree-add-refused", async () => {
    const repo = makeBaseRepo();
    const state = createDispatchState("wt-record-reuse");
    const reuse = makeWorktreeRecordReuser({ repo, state });
    const scripted = createScriptedHarness({ evidence: COMPLETED_EVIDENCE });
    const spawnInputs = scripted.spawnInputs;
    const dispatchPorts = (store: typeof state.store, attemptId: string) => ({
      store,
      fenceToken: state.fenceToken,
      harness: scripted.port,
      harnessKind: "opencode" as const,
      descriptor: { kind: "headless" as const, workDirectory: repo.directory, environment: [] },
      prompt: "deliver",
      ref: "GH-491",
      evidenceClass: "pilot" as const,
      repository: "github.com/owner/repo",
      handoverState: "dual-run" as const,
      baseRef: "main-tools",
      nowIso: () => "2026-11-25T12:00:00.000Z",
      newAttemptId: () => attemptId,
      newDivergenceId: () => `DIV-${attemptId}`,
      readTruth: async () => completedTruth(),
      claimLease: () => ({ ok: true as const, leaseId: `lease-${attemptId}` }),
      releaseLease: () => true,
      phaseLedger: { completed: 0, total: 11, variant: "full" as const },
      laneOwner: { processId: 1, startedAt: "2026-11-25T12:00:00.000Z" },
      provisionWorktree: () => reuse("GH-491"),
    });
    try {
      // First dispatch: provisioning succeeds and the engine appends the
      // worktree record; then a state write is refused (the dispatch.lane
      // append), which leaves the durable worktree record in place.
      const first = await runDispatch(
        dispatchPorts(failLaneAppends(state.store), "attempt-gh491-1"),
      );
      expect(first.ok).toBe(true);
      const recorded = readDispatchLaneWorktrees(state.store);
      const durable = recorded.ok
        ? latestDispatchLaneWorktreeFor(recorded.records, "GH-491")
        : undefined;
      expect(durable).toBeDefined();
      const recordedPath = durable?.worktreePath ?? "";
      expect(existsSync(recordedPath)).toBe(true);
      // The refused write left NO dispatch.lane record for the ref.
      const lanes = readDispatchLanes(state.store);
      expect(lanes.ok ? lanes.records.filter((record) => record.ref === "GH-491").length : -1).toBe(
        0,
      );
      // Second dispatch: reuses the recorded path, creates no second worktree.
      const second = await runDispatch(dispatchPorts(state.store, "attempt-gh491-2"));
      expect(second.ok).toBe(true);
      expect(spawnInputs[spawnInputs.length - 1]?.descriptor.workDirectory).toBe(recordedPath);
      // One linked worktree at the recorded path — never a second.
      const listed = repo.run(["worktree", "list", "--porcelain"]);
      const atPath = listed
        .split("\n\n")
        .filter((block) => block.includes(`worktree ${recordedPath}`));
      expect(atPath).toHaveLength(1);
      // Append-only: the second provisioning appended a second record and never
      // returned state.write.failed.
      const after = readDispatchLaneWorktrees(state.store);
      expect(after.ok ? after.records.filter((record) => record.ref === "GH-491").length : -1).toBe(
        2,
      );
    } finally {
      for (const spawn of spawnInputs) {
        const path = spawn.descriptor.workDirectory;
        if (existsSync(path)) repo.run(["worktree", "remove", "--force", path]);
      }
      repo.remove();
      state.dispose();
    }
  });
});

describe("TC-WT-004 the sibling default and the explicit worktree-root setting", () => {
  test("unset worktree-root places the worktree as a sibling of the main checkout", () => {
    const repo = makeBaseRepo();
    try {
      const basename = repo.directory.slice(repo.directory.lastIndexOf("/") + 1);
      const placement = resolveLaneWorktreePlacement({
        physicalCheckoutRoot: repo.directory,
        ref: "GH-404",
      });
      expect(placement.worktreeRoot).toBe(repo.directory.slice(0, repo.directory.lastIndexOf("/")));
      expect(placement.worktreePath).toBe(`${placement.worktreeRoot}/${basename}-GH-404`);
      // Decision 1: detached — the placement declares no lane branch.
    } finally {
      repo.remove();
    }
  });

  test("an explicit worktree-root wins over the sibling default", () => {
    const repo = makeBaseRepo();
    const explicitRoot = mkdtempSync(join(tmpdir(), "gh404-explicit-root-"));
    try {
      const basename = repo.directory.slice(repo.directory.lastIndexOf("/") + 1);
      const placement = resolveLaneWorktreePlacement({
        physicalCheckoutRoot: repo.directory,
        configuredWorktreeRoot: explicitRoot,
        ref: "GH-404",
      });
      expect(placement.worktreeRoot).toBe(explicitRoot);
      expect(placement.worktreePath).toBe(join(explicitRoot, `${basename}-GH-404`));
    } finally {
      rmSync(explicitRoot, { recursive: true, force: true });
      repo.remove();
    }
  });
});

describe("TC-WT-005 paths resolve from the clone's physical location", () => {
  test("a symlinked alias never participates in the placement", () => {
    const repo = makeBaseRepo();
    const parent = mkdtempSync(join(tmpdir(), "gh404-physical-"));
    try {
      // Move the clone to a physical location and reach it through an alias.
      const physical = join(parent, "physical-repo");
      renameSync(repo.directory, physical);
      const alias = join(parent, "alias-repo");
      symlinkSync(physical, alias);
      expect(realpathSync(alias)).toBe(physical);
      // The composition resolves the PHYSICAL location once (realpathSync) and
      // the placement derives from it — the sibling lands beside the physical
      // clone, never beside the alias.
      const placement = resolveLaneWorktreePlacement({
        physicalCheckoutRoot: realpathSync(alias),
        ref: "GH-405",
      });
      expect(placement.worktreePath).toBe(join(parent, "physical-repo-GH-405"));
      expect(placement.worktreePath.startsWith(alias)).toBe(false);
    } finally {
      rmSync(parent, { recursive: true, force: true });
    }
  });
});

describe("TC-ENV-002 the derived lane environment", () => {
  test("the worktree bin leads PATH, the gate temp dir lives inside the worktree", () => {
    const derived = deriveLaneWorktreeEnvironment({
      worktreePath: "/repos/checkout-GH-404",
    });
    expect(derived.workingDirectory).toBe("/repos/checkout-GH-404");
    expect(derived.pathLeadingBin).toBe("/repos/checkout-GH-404/node_modules/.bin");
    expect(derived.gateTemporaryDirectory).toBe("/repos/checkout-GH-404/tmp/tmpdir");
    expect(derived.gateTemporaryDirectoryEvidenceLiteral).toBe("$PWD/tmp/tmpdir");
    // The gate temporary directory is created inside the worktree by the
    // provisioning (asserted on the real fixture above: TC-WT-003's steps).
  });
});

describe("TC-REG-002 the disable-worktrees exception at the same seam", () => {
  test("an in-checkout provisioning creates nothing and the lane runs in the main checkout", async () => {
    const repo = makeBaseRepo();
    const state = createDispatchState("wt-exception");
    const scripted = createScriptedHarness({ evidence: COMPLETED_EVIDENCE });
    const spawnInputs = scripted.spawnInputs;
    try {
      const result = await runDispatch({
        store: state.store,
        fenceToken: state.fenceToken,
        harness: scripted.port,
        harnessKind: "opencode",
        descriptor: { kind: "headless", workDirectory: repo.directory, environment: [] },
        prompt: "deliver",
        ref: "GH-403",
        evidenceClass: "pilot",
        repository: "github.com/owner/repo",
        handoverState: "dual-run",
        nowIso: () => "2026-11-25T12:00:00.000Z",
        newAttemptId: () => "attempt-wt3",
        newDivergenceId: () => "DIV-WT3",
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
        claimLease: () => ({ ok: true as const, leaseId: "lease-wt3" }),
        releaseLease: () => true,
        phaseLedger: { completed: 0, total: 11, variant: "full" },
        laneOwner: { processId: 1, startedAt: "2026-11-25T12:00:00.000Z" },
        provisionWorktree: () => ({ ok: true, mode: "in-checkout" }),
      });
      expect(result.ok).toBe(true);
      // The lane runs in the main checkout exactly as today.
      expect(spawnInputs[0]?.descriptor.workDirectory).toBe(repo.directory);
      // No worktree is created or referenced anywhere.
      const lanes = readDispatchLanes(state.store);
      const latest = lanes.ok ? latestDispatchLaneFor(lanes.records, "GH-403") : undefined;
      expect(latest?.worktreePath).toBeUndefined();
      expect(
        newestDispatchLaneWorktreePaths(lanes.ok ? lanes.records : [])[
          `github.com/owner/repo|GH-403`
        ],
      ).toBeUndefined();
      expect(branchOf(repo.directory)).toBe(repo.baseRef);
      expect(isClean(repo.directory)).toBe(true);
    } finally {
      repo.remove();
      state.dispose();
    }
  });
});

/**
 * TC-WT-006 (review F-10) — the lane-record guard type-validates the additive
 * worktree context: a non-string or empty value refuses the record instead of
 * flowing into path checks and surfaces.
 */
describe("TC-WT-006 the lane-record guard validates the worktree context", () => {
  const activeRecord = {
    schema: DISPATCH_LANE_PAYLOAD_SCHEMA,
    ref: "GH-404",
    repository: "github.com/owner/repo",
    attemptId: "attempt-1",
    sessionId: "session-1",
    harnessKind: "opencode",
    owner: { processId: 1, startedAt: "2026-11-25T12:00:00.000Z" },
    iterationOrdinal: 1,
    restartsConsumed: 0,
    state: "active",
    recordedAt: "2026-11-25T12:00:00.000Z",
  };

  test("a present worktreePath must be a non-empty string", () => {
    expect(isDispatchLaneRecord({ ...activeRecord, worktreePath: "/repos/checkout-GH-404" })).toBe(
      true,
    );
    expect(isDispatchLaneRecord(activeRecord)).toBe(true);
    expect(isDispatchLaneRecord({ ...activeRecord, worktreePath: 42 })).toBe(false);
    expect(isDispatchLaneRecord({ ...activeRecord, worktreePath: "" })).toBe(false);
  });
});

/* ------------------------------------------------------------------------- */
/* GH-495 RFIND-15 — a refused worktree-record append is disclosed, not fatal  */
/* ------------------------------------------------------------------------- */

/** The store wrapper that refuses only the `dispatch.lane-worktree` append. */
const failLaneWorktreeAppends = (store: StateStorePort): StateStorePort =>
  ({
    ...store,
    append: (handle, request) => {
      if (request.kind === DISPATCH_LANE_WORKTREE_RECORD_KIND) {
        return {
          ok: false as const,
          error: { code: "state.write.failed", location: { path: "state/ledger.log" } },
        };
      }
      return store.append(handle, request);
    },
  }) as StateStorePort;

describe("GH-495 RFIND-15 a refused worktree-record append is disclosed on the attempt", () => {
  test("the dispatch still spawns in the provisioned worktree and the attempt carries the ref", async () => {
    const repo = makeBaseRepo();
    const state = createDispatchState("wt-record-append-refused");
    const reuse = makeWorktreeRecordReuser({ repo, state });
    const scripted = createScriptedHarness({ evidence: COMPLETED_EVIDENCE });
    const spawnInputs = scripted.spawnInputs;
    try {
      const result = await runDispatch({
        store: failLaneWorktreeAppends(state.store),
        fenceToken: state.fenceToken,
        harness: scripted.port,
        harnessKind: "opencode",
        descriptor: { kind: "headless", workDirectory: repo.directory, environment: [] },
        prompt: "deliver",
        ref: "GH-491",
        evidenceClass: "pilot",
        repository: "github.com/owner/repo",
        handoverState: "dual-run",
        baseRef: "main-tools",
        nowIso: () => "2026-11-25T12:00:00.000Z",
        newAttemptId: () => "attempt-gh491-refused",
        newDivergenceId: () => "DIV-attempt-gh491-refused",
        readTruth: async () => completedTruth(),
        claimLease: () => ({ ok: true, leaseId: "lease-gh491-refused" }),
        releaseLease: () => true,
        phaseLedger: { completed: 0, total: 11, variant: "full" },
        laneOwner: { processId: 1, startedAt: "2026-11-25T12:00:00.000Z" },
        provisionWorktree: () => reuse("GH-491"),
      });
      // The refused record append never aborts a valid dispatch: the run
      // completes and the session spawns in the provisioned worktree.
      expect(result.ok).toBe(true);
      const worktreePath = spawnInputs[spawnInputs.length - 1]?.descriptor.workDirectory;
      expect(worktreePath).toBeDefined();
      expect(
        readDispatchLaneWorktrees(state.store).ok
          ? readDispatchLaneWorktrees(state.store).records.length
          : -1,
      ).toBe(0);
      // The failure is disclosed as bounded attempt evidence.
      const attempts = readDispatchAttempts(state.store);
      expect(attempts.ok).toBe(true);
      if (!attempts.ok) return;
      const attempt = attempts.records.at(-1);
      expect(attempt?.evidenceRefs).toContain("lane-worktree:append-failed");
    } finally {
      state.dispose();
      rmSync(repo.directory, { recursive: true, force: true });
    }
  });
});
