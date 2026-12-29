/**
 * The governing worktree-lane lifecycle fixture (GH-404 F-2, F-3, F-8;
 * TC-WT-003/004/005, TC-ENV-001/002, TC-REG-002; AC-F2-1, AC-F3-1, AC-F8-1;
 * NFR-2, NFR-7). Hermetic end to end: temporary git repositories, temporary
 * state stores, scripted harnesses, and install/build STUBS (RSK-T5) — no
 * network, no credentials, zero timing assertions (TC-ENV-004 is delivery
 * evidence in the change pm-notes, never a suite assertion).
 */
import { describe, expect, test } from "bun:test";
import { execFile, execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createGitBranchSeam, type GitChildRunner } from "@delivery-os/adapters/git";
import {
  createDispatchCommandRuntime,
  type DispatchComposition,
} from "../../packages/cli/src/edge";
import { type CliStreams, runCli } from "../../packages/cli/src/index";
import { createProductionComposer } from "../../packages/cli/src/production";
import type {
  DispatchRunResult,
  DispatchWorktreeProvisioning,
} from "../../packages/core/src/app/dispatch";
import { runDispatch } from "../../packages/core/src/app/dispatch";
import { newestDispatchLaneWorktreePaths } from "../../packages/core/src/app/dispatch-lane-view";
import {
  appendDispatchLane,
  appendDispatchLaneSync,
  isDispatchLaneRecord,
  isDispatchLaneWorktreeRecord,
  latestDispatchLaneFor,
  latestDispatchLaneWorktreeFor,
  readDispatchAttempts,
  readDispatchLanes,
  readDispatchLaneWorktrees,
} from "../../packages/core/src/app/dispatch-ledger";
import { readQueueLeases } from "../../packages/core/src/app/queue";
import {
  resolveLaneWorktreePlacement,
  scopeProjectKey,
} from "../../packages/core/src/app/state-scope";
import { resolveBrandIdentity } from "../../packages/core/src/branding/index";
import {
  DISPATCH_LANE_PAYLOAD_SCHEMA,
  DISPATCH_LANE_WORKTREE_PAYLOAD_SCHEMA,
  DISPATCH_LANE_WORKTREE_RECORD_KIND,
} from "../../packages/core/src/contracts/dispatch";
import {
  DISPATCH_CLEANUP_DECISION_OUTCOMES,
  DISPATCH_CLEANUP_DECISION_REASONS,
  DISPATCH_FAILURE_ACTIVE_RECORD_STATES,
  DISPATCH_WORKTREE_RECOVERY_REFUSAL_REASONS,
  type CredentialPort,
  type DispatchCleanupDecision,
  type DispatchFailureOwnershipFact,
  type DispatchFailureProvisioningFact,
  type DispatchProvisioningRefusal,
  type DispatchTranscriptRead,
  type DispatchWorktreeRecoveryOutcome,
  type HarnessKind,
  type HarnessSpawnRunner,
  type StateStorePort,
} from "../../packages/core/src/contracts/index";
import { deriveLaneWorktreeEnvironment } from "../../packages/core/src/domain/lane-worktree-plan";
import {
  createNodeStateEdge,
  createSingleStateStore,
  STATE_SCHEMA_VERSION,
} from "../../packages/core/src/state/index";
import {
  COMPLETED_EVIDENCE,
  createDispatchState,
  createScriptedHarness,
  DISPATCH_NOW,
} from "../fixtures/dispatch/harness";
import { failLaneAppends } from "../fixtures/dispatch/parity/lane";
import { streamStarterFromRunner } from "../fixtures/harness/stream";
import { cloneScopeFor } from "../fixtures/projects/state-scope";
import {
  DEFAULT_MODE_PROVIDER_PROFILES_CONFIG,
  PROVIDER_PROFILES_CONFIG_FILE,
} from "../fixtures/queue/production/harness";

/** A temporary git repository parked on its base branch, clean. */
const makeBaseRepo = (): {
  readonly directory: string;
  readonly baseRef: string;
  readonly hostRoot: string;
  readonly cloneKey: string;
  readonly run: (args: readonly string[]) => string;
  readonly remove: () => void;
} => {
  const parent = mkdtempSync(join(tmpdir(), "gh404-lane-repo-"));
  // GH-528 DEC-01: the host state root lives outside the checkout parent, as
  // the production default does; the managed worktree is therefore not under
  // the checkout parent directory.
  const hostParent = mkdtempSync(join(tmpdir(), "gh404-lane-host-"));
  const directory = join(parent, "repo");
  mkdirSync(directory, { recursive: true });
  const run = (args: readonly string[]): string =>
    execFileSync("git", [...args], { cwd: directory, encoding: "utf8" }).trim();
  run(["init", "-q", "-b", "main-tools"]);
  run(["config", "user.email", "gh404@example.invalid"]);
  run(["config", "user.name", "GH-404 Fixture"]);
  run(["commit", "-q", "--allow-empty", "-m", "base"]);
  return {
    directory,
    baseRef: "main-tools",
    hostRoot: join(hostParent, "host-state"),
    cloneKey: "clone-key-gh404",
    run,
    remove: () => {
      rmSync(parent, { recursive: true, force: true });
      rmSync(hostParent, { recursive: true, force: true });
    },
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
  readonly steps: string[];
  readonly mode: "worktree" | "in-checkout";
}) => {
  const environment = {
    current: undefined as ReturnType<typeof deriveLaneWorktreeEnvironment> | undefined,
  };
  return async (ref: string): Promise<DispatchWorktreeProvisioning> => {
    if (input.mode === "in-checkout") return { ok: true, mode: "in-checkout" };
    const placement = resolveLaneWorktreePlacement({
      hostRoot: input.repo.hostRoot,
      cloneKey: input.repo.cloneKey,
      ...(input.configuredRoot === undefined
        ? {}
        : { configuredWorktreeRoot: input.configuredRoot }),
      ref,
    });
    mkdirSync(dirname(placement.worktreePath), { recursive: true });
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
      hostRoot: input.repo.hostRoot,
      cloneKey: input.repo.cloneKey,
      ref,
    });
    mkdirSync(dirname(placement.worktreePath), { recursive: true });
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
      // The worktree sits under the managed hierarchy at the base tip.
      expect(worktreePath).toBe(join(repo.hostRoot, "worktrees", repo.cloneKey, "GH-401"));
      expect(worktreePath.startsWith(`${dirname(repo.directory)}/`)).toBe(false);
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
  }, 30_000);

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
  }, 30_000);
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
  }, 30_000);
});

describe("TC-WT-004 the managed default and the explicit worktree-root setting", () => {
  test("unset worktree-root places the worktree under <hostRoot>/worktrees/<cloneKey>/<ref>", () => {
    const repo = makeBaseRepo();
    try {
      const placement = resolveLaneWorktreePlacement({
        hostRoot: repo.hostRoot,
        cloneKey: repo.cloneKey,
        ref: "GH-404",
      });
      expect(placement.worktreeRoot).toBe(join(repo.hostRoot, "worktrees"));
      expect(placement.worktreePath).toBe(
        join(repo.hostRoot, "worktrees", repo.cloneKey, "GH-404"),
      );
      // Decision 1: detached — the placement declares no lane branch.
    } finally {
      repo.remove();
    }
  }, 30_000);

  test("an explicit worktree-root wins over the managed default and nests the clone key", () => {
    const repo = makeBaseRepo();
    const explicitRoot = mkdtempSync(join(tmpdir(), "gh404-explicit-root-"));
    try {
      const placement = resolveLaneWorktreePlacement({
        hostRoot: repo.hostRoot,
        cloneKey: repo.cloneKey,
        configuredWorktreeRoot: explicitRoot,
        ref: "GH-404",
      });
      expect(placement.worktreeRoot).toBe(explicitRoot);
      expect(placement.worktreePath).toBe(join(explicitRoot, repo.cloneKey, "GH-404"));
    } finally {
      rmSync(explicitRoot, { recursive: true, force: true });
      repo.remove();
    }
  }, 30_000);
});

describe("TC-WT-005 placement resolves from the host root and clone key", () => {
  test("a symlinked alias of the checkout never participates in the placement", () => {
    const repo = makeBaseRepo();
    const alias = `${repo.directory}-alias`;
    try {
      symlinkSync(repo.directory, alias);
      expect(realpathSync(alias)).toBe(realpathSync(repo.directory));
      const placement = resolveLaneWorktreePlacement({
        hostRoot: repo.hostRoot,
        cloneKey: repo.cloneKey,
        ref: "GH-405",
      });
      expect(placement.worktreePath).toBe(
        join(repo.hostRoot, "worktrees", repo.cloneKey, "GH-405"),
      );
      expect(placement.worktreePath.startsWith(alias)).toBe(false);
      expect(placement.worktreePath.startsWith(repo.directory)).toBe(false);
    } finally {
      rmSync(alias, { force: true });
      repo.remove();
    }
  }, 30_000);

  test("GH-528 AC-02 the managed worktree is isolated from an outer workspace AGENTS.md", () => {
    const workspace = mkdtempSync(join(tmpdir(), "gh528-outer-workspace-"));
    const home = mkdtempSync(join(tmpdir(), "gh528-outer-home-"));
    try {
      writeFileSync(join(workspace, "AGENTS.md"), "outer workspace instructions\n");
      const repo = join(workspace, "repo");
      mkdirSync(repo, { recursive: true });
      const git = (args: readonly string[]): string =>
        execFileSync("git", [...args], { cwd: repo, encoding: "utf8" }).trim();
      git(["init", "-q", "-b", "main-tools"]);
      git(["config", "user.email", "gh528@example.invalid"]);
      git(["config", "user.name", "GH-528 Fixture"]);
      git(["config", "commit.gpgsign", "false"]);
      writeFileSync(join(repo, "AGENTS.md"), "repository instructions\n");
      git(["add", "AGENTS.md"]);
      git(["commit", "-q", "-m", "base"]);

      const hostRoot = join(home, ".jaiship-state");
      const placement = resolveLaneWorktreePlacement({
        hostRoot,
        cloneKey: "repo-key",
        ref: "GH-528",
      });
      expect(placement.worktreeRoot).toBe(join(hostRoot, "worktrees"));
      expect(placement.worktreePath.startsWith(`${workspace}/`)).toBe(false);
      mkdirSync(dirname(placement.worktreePath), { recursive: true });
      git(["worktree", "add", "--detach", placement.worktreePath, "main-tools"]);

      // No ancestor between the worktree and the host state root carries the
      // outer workspace AGENTS.md copied in.
      let current = placement.worktreePath;
      while (current !== hostRoot) {
        expect(existsSync(join(current, "AGENTS.md")) && current !== placement.worktreePath).toBe(
          false,
        );
        const parent = dirname(current);
        if (parent === current) break;
        current = parent;
      }
      // The worktree carries only the repository's own AGENTS.md, unchanged.
      expect(readFileSync(join(placement.worktreePath, "AGENTS.md"), "utf8")).toBe(
        "repository instructions\n",
      );
      expect(readFileSync(join(placement.worktreePath, "AGENTS.md"), "utf8")).not.toContain(
        "outer workspace instructions",
      );
    } finally {
      rmSync(workspace, { recursive: true, force: true });
      rmSync(home, { recursive: true, force: true });
    }
  }, 30_000);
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
  }, 30_000);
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
  }, 30_000);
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
  }, 30_000);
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
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* GH-571 characterization baseline of production provisioning refusal        */
/* ------------------------------------------------------------------------- */

describe("GH-571 characterization baseline of the production provisioning refusal", () => {
  test("a quick non-zero install failure refuses worktree-provision-refused, releases the lease record and rolls back the worktree", async () => {
    const repo = makeBaseRepo();
    const home = mkdtempSync(join(tmpdir(), "gh571-prod-home-"));
    const brandResult = resolveBrandIdentity({ workingName: "delivery-os" });
    if (!brandResult.ok) throw new Error("brand resolution failed");
    const brand = brandResult.value;
    repo.run(["remote", "add", "origin", "https://github.com/owner/repo.git"]);
    mkdirSync(join(repo.directory, brand.configDirectoryName), { recursive: true });
    writeFileSync(
      join(repo.directory, brand.configDirectoryName, PROVIDER_PROFILES_CONFIG_FILE),
      `${DEFAULT_MODE_PROVIDER_PROFILES_CONFIG}queue:\n  lease-ttl: 600000\n`,
    );
    const hostRoot = join(home, brand.stateDirectoryName);
    const scopeOutcome = cloneScopeFor({
      cwd: repo.directory,
      hostRoot,
      home,
      brand,
    });
    const stateDirectory = scopeOutcome.scope.stateLocation;
    const cloneKey = scopeProjectKey(scopeOutcome);
    const store: StateStorePort = createSingleStateStore(
      {
        level: "local",
        workspaceId: "default",
        fenceNamespace: "cli",
        schemaVersion: STATE_SCHEMA_VERSION,
        stateDirectory,
      },
      { driver: "jsonl", edge: createNodeStateEdge() },
    );
    const baseNowMs = Date.parse("2026-12-16T10:00:00.000Z");
    const clock = {
      nowMs: () => baseNowMs,
      nowIso: () => new Date(baseNowMs).toISOString(),
    };
    const provisioningSpawns: {
      readonly args: readonly string[];
      readonly timeout: number | undefined;
    }[] = [];
    const sessionSpawns: { readonly file: string; readonly cwd: string | undefined }[] = [];
    const spawnRunner: HarnessSpawnRunner = async (file, args, spawnOptions) => {
      if (file === "pnpm") {
        provisioningSpawns.push({ args, timeout: spawnOptions.timeout });
        return {
          stdout: "",
          stderr: "synthetic install failure\n",
          status: 1,
          timedOut: false,
        };
      }
      sessionSpawns.push({ file, cwd: spawnOptions.cwd });
      return {
        stdout: JSON.stringify({
          session: { id: "session-gh571" },
          result: { completion: "complete" },
        }),
        stderr: "",
        status: 0,
        timedOut: false,
      };
    };
    const credentials: CredentialPort = {
      resolve: () => ({ ok: true, material: { value: "synthetic-credential" } }),
    };
    const program = createProductionComposer({
      harnessVersionProbe: async () => ({ status: "answered" as const, stdout: "opencode v2.3.2" }),
      environment: {
        HOME: home,
        PATH: process.env.PATH ?? "",
        HARNESS_MODEL: "synthetic/model-large",
        HARNESS_SMALL_MODEL: "synthetic/model-small",
      },
      cwd: repo.directory,
      homeDirectory: home,
      workingName: "delivery-os",
      processId: process.pid,
      repositoryFacts: { originUrl: "https://github.com/owner/repo.git" },
      dispatchDelay: async () => {},
      clock,
      harnessSpawnRunner: spawnRunner,
      harnessSpawnStarter: streamStarterFromRunner(spawnRunner),
      credentials,
      githubTransport: {
        send: async (request: { readonly url: string }) => {
          if (request.url.includes("/issues?")) return { status: 200, body: [] };
          if (request.url.includes("/issues/")) {
            const number = Number(request.url.match(/issues\/(\d+)/u)?.[1] ?? 0);
            return {
              status: 200,
              body: { number, title: "fixture", state: "open", labels: [] },
            };
          }
          if (request.url.includes("/pulls?")) return { status: 200, body: [] };
          return { status: 200, body: {} };
        },
      },
    })(brand);
    let ordinal = 0;
    const run = async (argv: readonly string[]) => {
      const out: string[] = [];
      const streams: CliStreams = {
        stdout: { write: (chunk: string) => out.push(chunk) },
        stderr: { write: () => undefined },
      };
      ordinal += 1;
      const exitCode = await runCli(argv, streams, {
        brand,
        clock: { now: () => clock.nowMs() },
        newRunId: () => `run-gh571-${String(ordinal)}`,
        secrets: [],
        program,
      });
      const stdout = out.join("").trim();
      const envelope =
        stdout.startsWith("{") && stdout.endsWith("}")
          ? (JSON.parse(stdout) as Record<string, unknown>)
          : undefined;
      return { exitCode, envelope };
    };
    try {
      const added = await run(["queue", "add", "GH-571", "--json"]);
      expect(added.exitCode).toBe(0);
      const dispatched = await run(["dispatch", "GH-571", "--json"]);
      expect(dispatched.exitCode).toBe(1);
      const error = dispatched.envelope?.error as Record<string, unknown> | undefined;
      expect(error?.code).toBe("dispatch.session.spawn-failed");
      const summary = String(error?.summary ?? "");
      expect(summary).toContain("worktree-provision-refused");
      expect(summary).toContain("dependency install (install-dependencies)");
      expect(summary).toContain("exit 1");
      expect(summary).toContain("stderr: synthetic install failure");
      expect(provisioningSpawns).toHaveLength(1);
      const observedBound = provisioningSpawns[0]?.timeout;
      expect(observedBound).toBeDefined();
      expect(summary).toContain(`${String(observedBound)} ms bound`);
      expect(sessionSpawns).toHaveLength(0);
      const leases = readQueueLeases(store);
      expect(leases.ok).toBe(true);
      if (leases.ok) {
        const forRef = leases.records.filter((record) => record.ref === "GH-571");
        expect(forRef.some((record) => record.operation === "acquired")).toBe(true);
        expect(forRef.at(-1)?.operation).toBe("released");
      }
      const placement = resolveLaneWorktreePlacement({
        hostRoot,
        cloneKey,
        ref: "GH-571",
      });
      expect(existsSync(placement.worktreePath)).toBe(false);
    } finally {
      repo.remove();
      rmSync(home, { recursive: true, force: true });
    }
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* GH-571 provisioning bound regression cases through production composition  */
/* ------------------------------------------------------------------------- */

type Gh571ProvisioningSpawn = {
  readonly args: readonly string[];
  readonly cwd: string | undefined;
  readonly timeout: number | undefined;
};

type Gh571ProvisioningOutcome = {
  readonly status: number;
  readonly timedOut: boolean;
  readonly stderr?: string;
};

const makeGh571ProductionHarness = (input: {
  readonly label: string;
  readonly provisioningBound?: number;
  readonly recordGitCalls?: boolean;
  readonly runObservationRead?: DispatchTranscriptRead;
  readonly runObservationCapability?: (kind: HarnessKind) => boolean;
  readonly onProvisioningChild: (context: {
    readonly args: readonly string[];
    readonly timeout: number | undefined;
    readonly clock: {
      readonly nowMs: () => number;
      readonly advance: (ms: number) => void;
    };
  }) => Gh571ProvisioningOutcome;
}) => {
  const repo = makeBaseRepo();
  const home = mkdtempSync(join(tmpdir(), `gh571-prod-home-${input.label}-`));
  const brandResult = resolveBrandIdentity({ workingName: "delivery-os" });
  if (!brandResult.ok) throw new Error("brand resolution failed");
  const brand = brandResult.value;
  repo.run(["remote", "add", "origin", "https://github.com/owner/repo.git"]);
  mkdirSync(join(repo.directory, brand.configDirectoryName), { recursive: true });
  const laneConfig =
    input.provisioningBound === undefined
      ? ""
      : `lane:\n  provisioning-bound: ${String(input.provisioningBound)}\n`;
  writeFileSync(
    join(repo.directory, brand.configDirectoryName, PROVIDER_PROFILES_CONFIG_FILE),
    `${DEFAULT_MODE_PROVIDER_PROFILES_CONFIG}queue:\n  lease-ttl: 600000\n${laneConfig}`,
  );
  const hostRoot = join(home, brand.stateDirectoryName);
  const scopeOutcome = cloneScopeFor({
    cwd: repo.directory,
    hostRoot,
    home,
    brand,
  });
  const stateDirectory = scopeOutcome.scope.stateLocation;
  const cloneKey = scopeProjectKey(scopeOutcome);
  const store: StateStorePort = createSingleStateStore(
    {
      level: "local",
      workspaceId: "default",
      fenceNamespace: "cli",
      schemaVersion: STATE_SCHEMA_VERSION,
      stateDirectory,
    },
    { driver: "jsonl", edge: createNodeStateEdge() },
  );
  const baseNowMs = Date.parse("2026-12-16T10:00:00.000Z");
  let currentNowMs = baseNowMs;
  const clock = {
    nowMs: () => currentNowMs,
    nowIso: () => new Date(currentNowMs).toISOString(),
    advance: (ms: number) => {
      currentNowMs += ms;
    },
  };
  const provisioningSpawns: Gh571ProvisioningSpawn[] = [];
  const sessionSpawns: { readonly file: string; readonly cwd: string | undefined }[] = [];
  const gitInvocations: { readonly file: string; readonly args: readonly string[] }[] = [];
  const recordingGitRunner: GitChildRunner | undefined =
    input.recordGitCalls === true
      ? (file, args, spawnOptions) =>
          new Promise((resolve) => {
            gitInvocations.push({ file, args: [...args] });
            execFile(
              file,
              [...args],
              {
                timeout: spawnOptions.timeout,
                cwd: spawnOptions.cwd,
                maxBuffer: spawnOptions.maxBuffer,
                killSignal: spawnOptions.killSignal,
              },
              (error, stdout, stderr) => {
                const status =
                  error === null
                    ? 0
                    : typeof (error as { code?: unknown }).code === "number"
                      ? (error as { code: number }).code
                      : 1;
                resolve({
                  stdout: String(stdout ?? ""),
                  stderr: String(stderr ?? ""),
                  status,
                  timedOut: error !== null && (error as { killed?: boolean }).killed === true,
                });
              },
            );
          })
      : undefined;
  const spawnRunner: HarnessSpawnRunner = async (file, args, spawnOptions) => {
    if (file === "pnpm") {
      provisioningSpawns.push({
        args: [...args],
        cwd: spawnOptions.cwd,
        timeout: spawnOptions.timeout,
      });
      const outcome = input.onProvisioningChild({
        args: [...args],
        timeout: spawnOptions.timeout,
        clock,
      });
      return {
        stdout: "",
        stderr: outcome.stderr ?? "",
        status: outcome.status,
        timedOut: outcome.timedOut,
      };
    }
    sessionSpawns.push({ file, cwd: spawnOptions.cwd });
    return {
      stdout: JSON.stringify({
        session: { id: `session-gh571-${input.label}` },
        result: { completion: "complete" },
      }),
      stderr: "",
      status: 0,
      timedOut: false,
    };
  };
  const credentials: CredentialPort = {
    resolve: () => ({ ok: true, material: { value: "synthetic-credential" } }),
  };
  const program = createProductionComposer({
    ...(recordingGitRunner === undefined ? {} : { gitChildRunner: recordingGitRunner }),
    ...(input.runObservationRead === undefined
      ? {}
      : { runObservationRead: input.runObservationRead }),
    ...(input.runObservationCapability === undefined
      ? {}
      : { runObservationCapability: input.runObservationCapability }),
    harnessVersionProbe: async () => ({ status: "answered" as const, stdout: "opencode v2.3.2" }),
    environment: {
      HOME: home,
      PATH: process.env.PATH ?? "",
      HARNESS_MODEL: "synthetic/model-large",
      HARNESS_SMALL_MODEL: "synthetic/model-small",
    },
    cwd: repo.directory,
    homeDirectory: home,
    workingName: "delivery-os",
    processId: process.pid,
    repositoryFacts: { originUrl: "https://github.com/owner/repo.git" },
    dispatchDelay: async () => {},
    clock,
    harnessSpawnRunner: spawnRunner,
    harnessSpawnStarter: streamStarterFromRunner(spawnRunner),
    credentials,
    githubTransport: {
      send: async (request: { readonly url: string }) => {
        if (request.url.includes("/issues?")) return { status: 200, body: [] };
        if (request.url.includes("/issues/")) {
          const number = Number(request.url.match(/issues\/(\d+)/u)?.[1] ?? 0);
          return {
            status: 200,
            body: { number, title: "fixture", state: "open", labels: [] },
          };
        }
        if (request.url.includes("/pulls?")) return { status: 200, body: [] };
        return { status: 200, body: {} };
      },
    },
  })(brand);
  let ordinal = 0;
  const run = async (argv: readonly string[]) => {
    const out: string[] = [];
    const streams: CliStreams = {
      stdout: { write: (chunk: string) => out.push(chunk) },
      stderr: { write: () => undefined },
    };
    ordinal += 1;
    const exitCode = await runCli(argv, streams, {
      brand,
      clock: { now: () => clock.nowMs() },
      newRunId: () => `run-gh571-${input.label}-${String(ordinal)}`,
      secrets: [],
      program,
    });
    const stdout = out.join("").trim();
    const envelope =
      stdout.startsWith("{") && stdout.endsWith("}")
        ? (JSON.parse(stdout) as Record<string, unknown>)
        : undefined;
    return { exitCode, envelope };
  };
  return {
    repo,
    home,
    store,
    hostRoot,
    cloneKey,
    clock,
    baseNowMs,
    provisioningSpawns,
    sessionSpawns,
    gitInvocations,
    run,
    placement: (ref: string) =>
      resolveLaneWorktreePlacement({
        hostRoot,
        cloneKey,
        ref,
      }),
    dispose: () => {
      repo.remove();
      rmSync(home, { recursive: true, force: true });
    },
  };
};

describe("GH-571 production provisioning bound regression", () => {
  const slowBuildSuccess = ({
    args,
    timeout,
    clock,
  }: {
    readonly args: readonly string[];
    readonly timeout: number | undefined;
    readonly clock: {
      readonly nowMs: () => number;
      readonly advance: (ms: number) => void;
    };
  }): Gh571ProvisioningOutcome => {
    const durationMs = args.includes("install") ? 5000 : 35000;
    const timedOut = timeout === undefined || timeout <= durationMs;
    clock.advance(durationMs);
    return {
      status: timedOut ? 1 : 0,
      timedOut,
      ...(timedOut ? { stderr: "synthetic provisioning timeout\n" } : {}),
    };
  };

  test("TC-01 a 35000 ms build succeeds under the default 120000 ms bound and the lane session spawns", async () => {
    const harness = makeGh571ProductionHarness({
      label: "default-bound",
      onProvisioningChild: slowBuildSuccess,
    });
    try {
      const added = await harness.run(["queue", "add", "GH-571", "--json"]);
      expect(added.exitCode).toBe(0);
      const dispatched = await harness.run(["dispatch", "GH-571", "--json"]);
      const error = dispatched.envelope?.error as Record<string, unknown> | undefined;
      expect(error?.code).not.toBe("dispatch.session.spawn-failed");
      expect(String(error?.summary ?? "")).not.toContain("worktree-provision-refused");
      expect(harness.provisioningSpawns.map((child) => child.args)).toEqual([
        ["install", "--frozen-lockfile"],
        ["run", "build"],
      ]);
      expect(harness.provisioningSpawns.map((child) => child.timeout)).toEqual([120000, 120000]);
      expect(harness.clock.nowMs() - harness.baseNowMs).toBe(40000);
      expect(harness.sessionSpawns.length).toBeGreaterThan(0);
      const placement = harness.placement("GH-571");
      expect(existsSync(placement.worktreePath)).toBe(true);
      for (const spawn of harness.sessionSpawns) {
        expect(spawn.cwd).toBe(placement.worktreePath);
      }
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("TC-03 both provisioning children receive the same resolved 90000 ms override", async () => {
    const harness = makeGh571ProductionHarness({
      label: "override-bound",
      provisioningBound: 90000,
      onProvisioningChild: slowBuildSuccess,
    });
    try {
      const added = await harness.run(["queue", "add", "GH-571", "--json"]);
      expect(added.exitCode).toBe(0);
      const dispatched = await harness.run(["dispatch", "GH-571", "--json"]);
      const error = dispatched.envelope?.error as Record<string, unknown> | undefined;
      expect(error?.code).not.toBe("dispatch.session.spawn-failed");
      expect(harness.provisioningSpawns.map((child) => child.args)).toEqual([
        ["install", "--frozen-lockfile"],
        ["run", "build"],
      ]);
      expect(harness.provisioningSpawns.map((child) => child.timeout)).toEqual([90000, 90000]);
      expect(harness.clock.nowMs() - harness.baseNowMs).toBe(40000);
      expect(harness.sessionSpawns.length).toBeGreaterThan(0);
      expect(existsSync(harness.placement("GH-571").worktreePath)).toBe(true);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("TC-04 a timed-out build refuses worktree-provision-refused, rolls back and releases the lease", async () => {
    const harness = makeGh571ProductionHarness({
      label: "timeout",
      provisioningBound: 90000,
      onProvisioningChild: ({ args, clock }) => {
        if (!args.includes("build")) return { status: 0, timedOut: false };
        clock.advance(90000);
        return { status: 1, timedOut: true, stderr: "synthetic build timeout\n" };
      },
    });
    try {
      const added = await harness.run(["queue", "add", "GH-571", "--json"]);
      expect(added.exitCode).toBe(0);
      const dispatched = await harness.run(["dispatch", "GH-571", "--json"]);
      expect(dispatched.exitCode).toBe(1);
      const error = dispatched.envelope?.error as Record<string, unknown> | undefined;
      expect(error?.code).toBe("dispatch.session.spawn-failed");
      const summary = String(error?.summary ?? "");
      expect(summary).toContain("worktree-provision-refused");
      expect(summary).toContain("90000 ms bound");
      expect(summary).toContain("elapsed 90000 ms");
      expect(summary).toContain("jaiship dispatch GH-571");
      expect(summary).toContain("raise lane.provisioning-bound");
      expect(harness.provisioningSpawns.map((child) => child.timeout)).toEqual([90000, 90000]);
      expect(harness.sessionSpawns).toHaveLength(0);
      const leases = readQueueLeases(harness.store);
      expect(leases.ok).toBe(true);
      if (leases.ok) {
        const forRef = leases.records.filter((record) => record.ref === "GH-571");
        expect(forRef.some((record) => record.operation === "acquired")).toBe(true);
        expect(forRef.at(-1)?.operation).toBe("released");
      }
      expect(existsSync(harness.placement("GH-571").worktreePath)).toBe(false);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("TC-05 a non-timeout exit failure reports elapsed and retry without the raise-bound advice", async () => {
    const harness = makeGh571ProductionHarness({
      label: "exit-failure",
      provisioningBound: 90000,
      onProvisioningChild: ({ args, clock }) => {
        if (!args.includes("build")) return { status: 0, timedOut: false };
        clock.advance(250);
        return { status: 2, timedOut: false, stderr: "synthetic build failure\n" };
      },
    });
    try {
      const added = await harness.run(["queue", "add", "GH-571", "--json"]);
      expect(added.exitCode).toBe(0);
      const dispatched = await harness.run(["dispatch", "GH-571", "--json"]);
      expect(dispatched.exitCode).toBe(1);
      const error = dispatched.envelope?.error as Record<string, unknown> | undefined;
      expect(error?.code).toBe("dispatch.session.spawn-failed");
      const summary = String(error?.summary ?? "");
      expect(summary).toContain("worktree-provision-refused");
      expect(summary).toContain("exit 2");
      expect(summary).toContain("90000 ms bound");
      expect(summary).toContain("elapsed 250 ms");
      expect(summary).toContain("jaiship dispatch GH-571");
      expect(summary).not.toContain("lane.provisioning-bound");
      expect(harness.provisioningSpawns.map((child) => child.timeout)).toEqual([90000, 90000]);
      expect(harness.sessionSpawns).toHaveLength(0);
      expect(existsSync(harness.placement("GH-571").worktreePath)).toBe(false);
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* GH-666 — compatibility/NFR posture and spec reconciliation                 */
/* ------------------------------------------------------------------------- */

const GH666_REPO_ROOT = join(import.meta.dir, "..", "..");

const makeGh666DisclosureFixture = (label: string) => {
  const state = createDispatchState(`gh666-disclosure-${label}`);
  const worktreePath = join(state.root, "lane");
  const removeCalls: string[] = [];
  const harness = createScriptedHarness({
    spawnFailure: {
      kind: "harness",
      code: "harness.version.unsupported",
      summary: "the harness version is outside the supported window",
    },
  });
  const composition: DispatchComposition = {
    store: state.store,
    stateRoot: state.root,
    fenceToken: state.fenceToken,
    nowIso: () => DISPATCH_NOW,
    newAttemptId: (ref) => `attempt-${ref}`,
    newDivergenceId: () => `DIV-${label}`,
    harnesses: { opencode: harness.port },
    defaultHarness: "opencode",
    descriptor: { kind: "headless", workDirectory: "/nowhere", environment: [] },
    prompt: () => "GH666-PROMPT-SECRET",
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
    claimLease: () => ({ ok: true, leaseId: "lease-gh666-disclosure" }),
    releaseLease: () => true,
    provisionWorktree: () => {
      mkdirSync(worktreePath, { recursive: true });
      writeFileSync(join(worktreePath, "dirty-local.txt"), "local work\n");
      return {
        ok: true,
        mode: "worktree",
        worktreePath,
        created: true,
      } as DispatchWorktreeProvisioning;
    },
    phaseLedger: () => ({ completed: 0, total: 11, variant: "full" }),
    removeWorktree: async (input: { readonly path: string }) => {
      removeCalls.push(input.path);
      return { ok: false as const, code: "closeout.branch.unsafe", detail: "dirty worktree" };
    },
  } as DispatchComposition;
  return {
    runtime: createDispatchCommandRuntime(composition),
    worktreePath,
    removeCalls,
    dispose: () => state.dispose(),
  };
};

describe("GH-666 TC-06 compatibility and NFR posture", () => {
  test("pre-change records parse, placement/re-entry/dirty-refusal are unchanged, additive types exist and disclosure is bounded", async () => {
    // Closed additive vocabularies and result types exist on the exported surface.
    expect(DISPATCH_CLEANUP_DECISION_OUTCOMES).toEqual(["remove", "retain"]);
    expect(DISPATCH_CLEANUP_DECISION_REASONS).toEqual([
      "fresh-unowned-pre-session",
      "acquired",
      "active-record",
      "active-record-failed",
      "other-lane-record",
      "other-attempt-record",
      "uncertain",
      "reused",
      "dirty-refused",
      "removal-refused",
    ]);
    expect(DISPATCH_WORKTREE_RECOVERY_REFUSAL_REASONS).toEqual([
      "run-live",
      "run-unobservable",
      "recorded-commit-unavailable",
      "recorded-commit-ambiguous",
      "path-other-lane",
    ]);
    expect(DISPATCH_FAILURE_ACTIVE_RECORD_STATES).toEqual(["persisted", "failed", "not-attempted"]);

    const cleanupDecisions: readonly DispatchCleanupDecision[] = [
      { outcome: "remove", path: "/tmp/gh666/worktree", reason: "fresh-unowned-pre-session" },
      { outcome: "retain", path: "/tmp/gh666/worktree", reason: "active-record" },
    ];
    expect(cleanupDecisions.map((decision) => decision.outcome)).toEqual(["remove", "retain"]);
    const ownership: DispatchFailureOwnershipFact = {
      acquired: true,
      activeRecord: "persisted",
      attemptId: "attempt-1",
    };
    const provisioningFact: DispatchFailureProvisioningFact = {
      path: "/tmp/gh666/worktree",
      created: true,
      ...ownership,
    };
    expect(provisioningFact).toEqual({
      path: "/tmp/gh666/worktree",
      created: true,
      acquired: true,
      activeRecord: "persisted",
      attemptId: "attempt-1",
    });
    const recoveryOutcomes: readonly DispatchWorktreeRecoveryOutcome[] = [
      { ok: true, mode: "worktree", path: "/tmp/gh666/worktree" },
      {
        ok: false,
        path: "/tmp/gh666/worktree",
        code: "lane-worktree-missing",
        reason: "recorded-commit-unavailable",
      },
    ];
    expect(recoveryOutcomes).toHaveLength(2);
    const refusal: DispatchProvisioningRefusal = {
      path: "/tmp/gh666/worktree",
      code: "worktree-provision-refused",
      reason: "path-other-lane",
    };
    const failure: Extract<DispatchRunResult, { ok: false }> = {
      ok: false,
      error: {
        kind: "dispatch",
        code: "dispatch.session.spawn-failed",
        provisioningRefusal: refusal,
      },
    };
    expect(failure.error.provisioningRefusal).toEqual(refusal);
    const portRefusal: DispatchWorktreeProvisioning = {
      ok: false,
      code: "lane-worktree-missing",
      detail: "missing",
      path: "/tmp/gh666/worktree",
      reason: "run-live",
    };
    expect(portRefusal.ok).toBe(false);
    if (portRefusal.ok) return;
    expect(portRefusal.path).toBe("/tmp/gh666/worktree");
    expect(portRefusal.reason).toBe("run-live");

    // Pre-change lane and lane-worktree records without additive fields parse.
    const legacyLane = {
      schema: DISPATCH_LANE_PAYLOAD_SCHEMA,
      ref: "GH-404",
      repository: "github.com/owner/repo",
      attemptId: "attempt-legacy",
      sessionId: "session-legacy",
      harnessKind: "opencode",
      owner: { processId: 1, startedAt: "2026-11-25T12:00:00.000Z" },
      iterationOrdinal: 1,
      restartsConsumed: 0,
      state: "active",
      recordedAt: "2026-11-25T12:00:00.000Z",
    };
    expect(isDispatchLaneRecord(legacyLane)).toBe(true);
    expect("worktreePath" in legacyLane).toBe(false);
    expect("baseRef" in legacyLane).toBe(false);
    const legacyWorktree = {
      schema: DISPATCH_LANE_WORKTREE_PAYLOAD_SCHEMA,
      ref: "GH-404",
      repository: "github.com/owner/repo",
      attemptId: "attempt-legacy",
      owner: { processId: 1, startedAt: "2026-11-25T12:00:00.000Z" },
      harnessKind: "opencode",
      worktreePath: "/repos/checkout-GH-404",
      recordedAt: "2026-11-25T12:00:00.000Z",
    };
    expect(isDispatchLaneWorktreeRecord(legacyWorktree)).toBe(true);
    expect("baseRef" in legacyWorktree).toBe(false);
    expect("providerProfile" in legacyWorktree).toBe(false);

    // Placement, re-entry environment derivation and dirty-refusal are unchanged.
    const repo = makeBaseRepo();
    try {
      const placement = resolveLaneWorktreePlacement({
        hostRoot: repo.hostRoot,
        cloneKey: repo.cloneKey,
        ref: "GH-404",
      });
      expect(placement.worktreePath).toBe(
        join(repo.hostRoot, "worktrees", repo.cloneKey, "GH-404"),
      );
      const derived = deriveLaneWorktreeEnvironment({ worktreePath: placement.worktreePath });
      expect(derived.workingDirectory).toBe(placement.worktreePath);
      expect(derived.pathLeadingBin).toBe(join(placement.worktreePath, "node_modules", ".bin"));
      expect(derived.gateTemporaryDirectory).toBe(join(placement.worktreePath, "tmp", "tmpdir"));
      mkdirSync(dirname(placement.worktreePath), { recursive: true });
      const seam = createGitBranchSeam({ cwd: repo.directory, timeoutMs: 10_000 });
      const added = await seam.addWorktree({
        path: placement.worktreePath,
        baseRef: repo.baseRef,
      });
      expect(added.ok).toBe(true);
      writeFileSync(join(placement.worktreePath, "dirty-local.txt"), "local work\n");
      const refused = await seam.removeWorktree({ path: placement.worktreePath });
      expect(refused.ok).toBe(false);
      if (!refused.ok) expect(refused.code).toBe("closeout.branch.unsafe");
      expect(existsSync(join(placement.worktreePath, "dirty-local.txt"))).toBe(true);
    } finally {
      repo.remove();
    }

    // Disclosure carries only the path and a closed reason/code, no session content.
    const fixture = makeGh666DisclosureFixture("dirty");
    try {
      const result = await fixture.runtime.run.run({ ref: "GH-666" });
      expect(result.ok).toBe(false);
      if (result.ok) return;
      const provisioning = result.error.provisioning;
      expect(provisioning).toEqual({
        path: fixture.worktreePath,
        created: true,
        acquired: false,
        activeRecord: "not-attempted",
        attemptId: "attempt-GH-666",
      });
      expect(fixture.removeCalls).toEqual([fixture.worktreePath]);
      const summary = String(result.error.summary ?? "");
      const disclosure = `the lane worktree ${fixture.worktreePath} this attempt created was retained after the failure (reason: dirty-refused; code: closeout.branch.unsafe)`;
      expect(summary.endsWith(disclosure)).toBe(true);
      expect(summary).not.toContain("GH666-PROMPT-SECRET");
      expect(summary.toLowerCase()).not.toContain("transcript");
      expect(summary.toLowerCase()).not.toContain("credential");
    } finally {
      fixture.dispose();
    }

    // Cleanup issued only its dirty-refusing removeWorktree seam invocation.
    expect(fixture.removeCalls).toHaveLength(1);

    // RFIND-20 / TC-06: count git invocations through the injected git child
    // runner instead of a source-text regex. With W the worktrees registered in
    // the clone and b = 1 when a reuse resume is on a delivery branch (else 0),
    // an existing-worktree reuse resume issues at most 6 + W + b + 2 (GH-439
    // reads the merge-base lock-class table with one `merge-base` and one
    // `show`) and a missing-worktree recovery resume at most 7 + W + 2, with no
    // other spawned process outside the injected git seam.
    const registeredWorktreeCount = (repoDirectory: string): number =>
      execFileSync("git", ["-C", repoDirectory, "worktree", "list", "--porcelain"], {
        encoding: "utf8",
      })
        .split("\n")
        .filter((line) => line.startsWith("worktree ")).length;
    const idleRead: DispatchTranscriptRead = () => ({
      ok: true,
      message: "",
      recordedAt: null,
      run: {
        startedAt: "2026-11-25T11:00:00.000Z",
        endedAt: "2026-11-25T11:10:00.000Z",
        outcome: "succeeded",
      },
    });
    const addExtraWorktrees = async (
      repoDirectory: string,
      count: number,
      label: string,
    ): Promise<void> => {
      for (let index = 0; index < count; index += 1) {
        const extraPath = join(dirname(repoDirectory), `extra-worktree-${label}-${String(index)}`);
        mkdirSync(dirname(extraPath), { recursive: true });
        const addedExtra = await createGitBranchSeam({
          cwd: repoDirectory,
          timeoutMs: 10_000,
        }).addWorktree({
          path: extraPath,
          baseRef: "main-tools",
        });
        expect(addedExtra.ok).toBe(true);
      }
    };
    const reuseCases = [
      { label: "detached-sole", onBranch: false, extraWorktrees: 0 },
      { label: "detached-extra", onBranch: false, extraWorktrees: 1 },
      { label: "on-branch", onBranch: true, extraWorktrees: 0 },
    ] as const;
    for (const reuseCase of reuseCases) {
      const reuse = makeGh571ProductionHarness({
        label: `gh666-count-reuse-${reuseCase.label}`,
        recordGitCalls: true,
        onProvisioningChild: () => ({ status: 0, timedOut: false }),
      });
      try {
        const ref = "GH-666";
        const placement = reuse.placement(ref);
        await addExtraWorktrees(
          reuse.repo.directory,
          reuseCase.extraWorktrees,
          `reuse-${reuseCase.label}`,
        );
        mkdirSync(dirname(placement.worktreePath), { recursive: true });
        if (reuseCase.onBranch) {
          const branch = `feat/${ref}/on-branch`;
          reuse.repo.run(["branch", branch, "main-tools"]);
          execFileSync(
            "git",
            ["-C", reuse.repo.directory, "worktree", "add", "-q", placement.worktreePath, branch],
            { encoding: "utf8" },
          );
        } else {
          const added = await createGitBranchSeam({
            cwd: reuse.repo.directory,
            timeoutMs: 10_000,
          }).addWorktree({
            path: placement.worktreePath,
            baseRef: "main-tools",
          });
          expect(added.ok).toBe(true);
        }
        const appended = appendDispatchLane(reuse.store, `seed-reuse-${reuseCase.label}-${ref}`, {
          schema: DISPATCH_LANE_PAYLOAD_SCHEMA,
          ref,
          repository: "github.com/owner/repo",
          attemptId: `attempt-seed-${ref}`,
          sessionId: `ses-seed-${ref}`,
          harnessKind: "opencode",
          owner: { processId: 4242, startedAt: "2026-11-25T11:00:00.000Z" },
          iterationOrdinal: 1,
          restartsConsumed: 0,
          state: "active",
          worktreePath: placement.worktreePath,
          baseRef: "main-tools",
          recordedAt: "2026-11-25T11:00:00.000Z",
        });
        expect(appended.ok).toBe(true);
        const registered = registeredWorktreeCount(reuse.repo.directory);
        expect(registered).toBe(2 + reuseCase.extraWorktrees);
        const expectedBranch = reuseCase.onBranch ? `feat/${ref}/on-branch` : "HEAD";
        expect(branchOf(placement.worktreePath)).toBe(expectedBranch);
        const onBranch = reuseCase.onBranch ? 1 : 0;
        expect((await reuse.run(["queue", "add", ref, "--json"])).exitCode).toBe(0);
        reuse.gitInvocations.length = 0;
        const dispatched = await reuse.run(["dispatch", ref, "--json"]);
        expect(dispatched.envelope?.error).toBeUndefined();
        expect(dispatched.envelope?.data).toBeDefined();
        expect(reuse.sessionSpawns.at(-1)?.cwd).toBe(placement.worktreePath);
        expect(reuse.provisioningSpawns).toHaveLength(0);
        expect(reuse.gitInvocations.length).toBeGreaterThan(0);
        expect(reuse.gitInvocations.length).toBeLessThanOrEqual(6 + registered + onBranch + 2);
        expect(reuse.gitInvocations.every((call) => call.file === "git")).toBe(true);
        expect(existsSync(join(placement.worktreePath, ".git"))).toBe(true);
      } finally {
        reuse.dispose();
      }
    }

    const recoveryCases = [
      { label: "sole", extraWorktrees: 0 },
      { label: "extra", extraWorktrees: 1 },
    ] as const;
    for (const recoveryCase of recoveryCases) {
      const recovery = makeGh571ProductionHarness({
        label: `gh666-count-recovery-${recoveryCase.label}`,
        recordGitCalls: true,
        runObservationRead: idleRead,
        runObservationCapability: () => true,
        onProvisioningChild: () => ({ status: 0, timedOut: false }),
      });
      try {
        const ref = "GH-666";
        const branch = `feat/${ref}/counted-${recoveryCase.label}`;
        const baseRef = "main-tools";
        await addExtraWorktrees(
          recovery.repo.directory,
          recoveryCase.extraWorktrees,
          `recovery-${recoveryCase.label}`,
        );
        recovery.repo.run(["checkout", "-q", "-b", branch]);
        writeFileSync(join(recovery.repo.directory, "lane-commit.txt"), "lane work\n");
        recovery.repo.run(["add", "lane-commit.txt"]);
        recovery.repo.run(["commit", "-q", "-m", "lane work"]);
        const recordedCommit = recovery.repo.run(["rev-parse", "HEAD"]);
        recovery.repo.run(["checkout", "-q", baseRef]);
        const recordedPath = recovery.placement(ref).worktreePath;
        const appendedLane = appendDispatchLane(recovery.store, `seed-lane-${ref}`, {
          schema: DISPATCH_LANE_PAYLOAD_SCHEMA,
          ref,
          repository: "github.com/owner/repo",
          attemptId: `attempt-seed-${ref}`,
          sessionId: `ses-seed-${ref}`,
          harnessKind: "opencode",
          owner: { processId: 4242, startedAt: "2026-11-25T11:00:00.000Z" },
          iterationOrdinal: 1,
          restartsConsumed: 0,
          state: "active",
          worktreePath: recordedPath,
          baseRef,
          recordedAt: "2026-11-25T11:00:00.000Z",
        });
        expect(appendedLane.ok).toBe(true);
        const baseHead = recovery.repo.run(["rev-parse", baseRef]);
        const appendedSync = appendDispatchLaneSync(recovery.store, `seed-sync-${ref}-${branch}`, {
          schema: "delivery.dispatch.lane-sync.v1",
          ref,
          repository: "github.com/owner/repo",
          branch,
          baseRef,
          baseHead,
          headBefore: recordedCommit,
          outcome: "synced",
          headAfter: recordedCommit,
          recordedAt: "2026-11-25T11:00:00.000Z",
        });
        expect(appendedSync.ok).toBe(true);
        expect(existsSync(recordedPath)).toBe(false);
        const registered = registeredWorktreeCount(recovery.repo.directory);
        expect(registered).toBe(1 + recoveryCase.extraWorktrees);
        expect((await recovery.run(["queue", "add", ref, "--json"])).exitCode).toBe(0);
        recovery.gitInvocations.length = 0;
        const dispatched = await recovery.run(["dispatch", ref, "--json"]);
        expect(dispatched.envelope?.error).toBeUndefined();
        expect(dispatched.envelope?.data).toBeDefined();
        expect(existsSync(recordedPath)).toBe(true);
        expect(
          execFileSync("git", ["-C", recordedPath, "rev-parse", "HEAD"], {
            encoding: "utf8",
          }).trim(),
        ).toBe(recordedCommit);
        expect(recovery.sessionSpawns.at(-1)?.cwd).toBe(recordedPath);
        expect(recovery.provisioningSpawns).toHaveLength(0);
        expect(recovery.gitInvocations.length).toBeGreaterThan(0);
        expect(recovery.gitInvocations.length).toBeLessThanOrEqual(7 + registered + 2);
        expect(recovery.gitInvocations.every((call) => call.file === "git")).toBe(true);
        expect(
          recovery.gitInvocations.some(
            (call) => call.args.includes("worktree") && call.args.includes("remove"),
          ),
        ).toBe(false);
      } finally {
        recovery.dispose();
      }
    }
  }, 120_000);
});

describe("GH-666 spec reconciliation", () => {
  const docs = [
    "doc/spec/features/feature-dispatch-engine.md",
    "doc/guides/engine-first-operations.md",
    "doc/quality/test-specs/test-spec-dispatch-engine.md",
    "doc/spec/nonfunctional.md",
  ] as const;

  test("each doc states ownership-guarded cleanup and recorded-delivery-branch/recorded-commit HEAD-verified recovery with typed refusals and no stale recorded-base claim", () => {
    for (const doc of docs) {
      const text = readFileSync(join(GH666_REPO_ROOT, doc), "utf8");
      expect(text).toContain("ados_distribution:");
      expect(text).toContain("GH-666");
      expect(text).toContain("ownership-guarded");
      expect(text).toContain("fresh unowned pre-session");
      expect(text).toContain("dirty-refusing");
      expect(text).toContain("identified delivery branch");
      expect(text).toContain("recorded commit");
      expect(text).toContain("HEAD verified");
      expect(text).toContain("provisioningRefusal");
      expect(text).toMatch(/typed\s+non-destructive\s+refusal/iu);
      expect(text).toContain("current or advanced base tip");
      expect(text).not.toContain("recorded base");
      expect(text).not.toContain("recorded-base");
      expect(text).not.toContain("re-created at the recorded path from the lane");
    }
  }, 30_000);
});
