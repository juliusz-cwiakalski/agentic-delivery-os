/** TC-CLOSE-045..052 and TC-CLOSE-066 — squash-safe branch cleanup matrix. */
import { afterEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createGitBranchSeam } from "../../packages/adapters/src/git/index";
import { createCloseoutCommandDefinition } from "../../packages/cli/src/commands/closeout";
import {
  createCloseoutCommandRuntime,
  createCloseoutComposition,
} from "../../packages/cli/src/edge";
import { type CliDependencies, runCli } from "../../packages/cli/src/index";
import { capsuleDigest, parseCapsuleEvents } from "../../packages/core/src/domain/capsule";
import { evaluateBranchSafety, renderCloseoutHuman } from "../../packages/core/src/domain/closeout";
import { eventsText, makeChangeTree, makeEvent } from "../fixtures/capsule/harness";
import { makeCapsuleRuntime } from "../fixtures/capsule/producer";
import { closeoutData, errorOf } from "../fixtures/closeout/cli";
import { BRANCH_CASES } from "../fixtures/closeout/branch";
import {
  makeMergedRequest,
  makeProvider,
  makeWorkItem,
  observed,
  WORK_ITEM_REF,
} from "../fixtures/closeout/harness";
import { createTempRepo, type TempRepo } from "../fixtures/closeout/temp-git";
import { makeIdentity, openStore, removeRoot } from "../fixtures/state/harness";
import { bufferSink, SYNTHETIC_BRAND } from "../golden/helpers";

let repo: TempRepo | undefined;

afterEach(() => {
  repo?.remove();
  repo = undefined;
});

describe("TC-CLOSE-045/046/048/049 local branch operations", () => {
  test("a matching merged head deletes exactly one local branch", async () => {
    repo = createTempRepo();
    const seam = createGitBranchSeam({ cwd: repo.directory, timeoutMs: 5_000 });
    await seam.restoreCheckout({ baseRef: repo.baseRef });
    const branches = await seam.listBranches({ workItemRef: "GH-183" });
    expect(branches.map((branch) => branch.name)).toEqual([repo.deliveryBranch]);
    const result = await seam.deleteBranch({ branch: repo.deliveryBranch });
    expect(result).toEqual({ ok: true });
    expect(await seam.readBranch({ branch: repo.deliveryBranch })).toBeUndefined();
  }, 30_000);

  test("an already-absent branch reads undefined", async () => {
    repo = createTempRepo();
    const seam = createGitBranchSeam({ cwd: repo.directory, timeoutMs: 5_000 });
    expect(await seam.readBranch({ branch: "feat/GH-183/missing" })).toBeUndefined();
  }, 30_000);

  test("a foreign worktree is detected", async () => {
    repo = createTempRepo();
    const seam = createGitBranchSeam({ cwd: repo.directory, timeoutMs: 5_000 });
    await seam.restoreCheckout({ baseRef: repo.baseRef });
    repo.run(["worktree", "add", `${repo.directory}-wt`, repo.deliveryBranch]);
    try {
      expect(await seam.isCheckedOutElsewhere({ branch: repo.deliveryBranch })).toBe(true);
    } finally {
      repo.run(["worktree", "remove", `${repo.directory}-wt`]);
    }
  }, 30_000);

  test("a head that moves after planning is refused at delete time", async () => {
    repo = createTempRepo();
    const seam = createGitBranchSeam({ cwd: repo.directory, timeoutMs: 5_000 });
    const plannedHead = repo.deliveryHead;
    repo.run(["commit", "--allow-empty", "-m", "moved after plan"]);
    const movedHead = repo.run(["rev-parse", "HEAD"]);
    expect(movedHead).not.toBe(plannedHead);
    const result = await seam.deleteBranch({
      branch: repo.deliveryBranch,
      expectedHead: plannedHead,
    });
    expect(result.ok).toBe(false);
    expect(await seam.readBranch({ branch: repo.deliveryBranch })).toBeDefined();
  }, 30_000);

  test("protected refs are rejected by the seam as defense in depth", async () => {
    repo = createTempRepo();
    const seam = createGitBranchSeam({ cwd: repo.directory, timeoutMs: 5_000 });
    const result = await seam.deleteBranch({ branch: repo.baseRef });
    expect(result.ok).toBe(false);
    expect(await seam.readBranch({ branch: repo.baseRef })).toBeDefined();
  }, 30_000);
});

describe("TC-CLOSE-047 protected refs and the safety matrix", () => {
  test("the BR matrix verdicts match the declared outcomes", () => {
    for (const testCase of BRANCH_CASES) {
      const verdict = evaluateBranchSafety({
        mergedObserved: testCase.mergedObserved,
        ...(testCase.sourceRef === undefined ? {} : { sourceRef: testCase.sourceRef }),
        branchName: testCase.branchName,
        localHead: testCase.localHead,
        ...(testCase.mergedHeadSha === undefined ? {} : { mergedHeadSha: testCase.mergedHeadSha }),
        protectedRefs: ["main-tools"],
        checkedOutElsewhere: testCase.checkedOutElsewhere,
        currentCheckout: "base",
        restoreRequired: testCase.restoreRequired ?? false,
        restoreSucceeded: testCase.restoreSucceeded ?? true,
        earlierFailure: false,
      });
      if (testCase.expected === "eligible") expect(verdict.safe, testCase.id).toBe(true);
      else expect(verdict.safe, testCase.id).toBe(false);
      if (testCase.reason !== undefined) expect(verdict.reason, testCase.id).toBe(testCase.reason);
    }
  }, 30_000);

  test("protected names are never attempted by the seam planner", () => {
    for (const name of ["main", "main-tools", "HEAD"]) {
      const verdict = evaluateBranchSafety({
        mergedObserved: true,
        sourceRef: name,
        branchName: name,
        localHead: "a".repeat(40),
        mergedHeadSha: "a".repeat(40),
        protectedRefs: ["main-tools"],
        checkedOutElsewhere: false,
        currentCheckout: "base",
        restoreRequired: false,
        restoreSucceeded: true,
        earlierFailure: false,
      });
      expect(verdict.safe, name).toBe(false);
    }
  }, 30_000);
});

describe("TC-CLOSE-052 provider failure retains the branch", () => {
  test("deletion is guarded by an earlier non-gap failure", () => {
    const verdict = evaluateBranchSafety({
      mergedObserved: true,
      sourceRef: "feat/GH-183/x",
      branchName: "feat/GH-183/x",
      localHead: "b".repeat(40),
      mergedHeadSha: "b".repeat(40),
      protectedRefs: ["main-tools"],
      checkedOutElsewhere: false,
      currentCheckout: "base",
      restoreRequired: false,
      restoreSucceeded: true,
      earlierFailure: true,
    });
    expect(verdict.safe).toBe(false);
    expect(verdict.reason).toBe("earlier-failure");
  }, 30_000);
});

type BranchCloseoutFixture = {
  readonly repo: TempRepo;
  readonly stateRoot: string;
  readonly worktreePath: string;
  readonly tree: ReturnType<typeof makeChangeTree>;
  readonly destination: string;
  readonly run: (apply: boolean) => Promise<{
    readonly exitCode: number;
    readonly envelope: Record<string, unknown>;
    readonly stderr: string;
  }>;
  readonly cleanup: () => void;
};

type PreservationPort = (input: {
  readonly workItemRef: string;
  readonly worktreePath: string;
}) => Promise<
  | {
      readonly ok: true;
      readonly keptFiles: readonly string[];
      readonly destination?: string;
      readonly postPreservationClean?: boolean;
    }
  | { readonly ok: false; readonly code: string; readonly detail: string }
>;

const loadPreservationFactory = async (): Promise<
  (deps: Record<string, unknown>) => PreservationPort
> => {
  const mod = (await import("../../packages/cli/src/production")) as Record<string, unknown>;
  const factory = mod.createLaneFilePreservation;
  if (typeof factory !== "function") {
    throw new Error("createLaneFilePreservation is not exported");
  }
  return factory as (deps: Record<string, unknown>) => PreservationPort;
};

const stepOf = (data: ReturnType<typeof closeoutData>, stepId: string) =>
  data.steps.find((step) => step.stepId === stepId);

const makeBranchFixture = async (options: {
  readonly open: boolean;
  readonly dirty: boolean;
  readonly mutate?: (repo: TempRepo, worktreePath: string) => void;
  readonly failUncommittedListing?: string;
}): Promise<BranchCloseoutFixture> => {
  const repo = createTempRepo();
  const stateRoot = mkdtempSync(join(tmpdir(), "gh586-branch-"));
  const worktreePath = join(stateRoot, "delivery-worktree");
  const tree = makeChangeTree({
    ref: WORK_ITEM_REF,
    month: "2026-12",
    name: `2026-12-22--${WORK_ITEM_REF}--closeout-dirty-worktree`,
    files: {
      "events.jsonl": eventsText([
        makeEvent(
          1,
          "capsule.opened",
          "closeout",
          { contractVersion: "delivery.capsule.v1", workItemRef: WORK_ITEM_REF },
          { workItemRef: WORK_ITEM_REF },
        ),
        makeEvent(
          2,
          "phase.transition",
          "phase",
          { phaseId: "dod", operation: "complete", outcome: "landed" },
          { workItemRef: WORK_ITEM_REF },
        ),
      ]),
    },
  });
  try {
    repo.run(["checkout", repo.baseRef]);
    repo.run(["worktree", "add", worktreePath, repo.deliveryBranch]);
    if (options.dirty) {
      writeFileSync(join(worktreePath, "feature.txt"), "modified delivery\n");
      repo.run(["-C", worktreePath, "add", "feature.txt"]);
      mkdirSync(join(worktreePath, "notes"), { recursive: true });
      writeFileSync(join(worktreePath, "notes", "wip.txt"), "untracked notes\n");
    }
    options.mutate?.(repo, worktreePath);
    const identity = makeIdentity(stateRoot);
    const { store } = openStore(identity);
    const provider = makeProvider({
      workItem: observed(makeWorkItem()),
      merged: observed(
        makeMergedRequest({
          sourceRef: repo.deliveryBranch,
          targetRef: repo.baseRef,
          headSha: repo.deliveryHead,
          ...(options.open ? { reviewState: "open" as const } : {}),
        }),
      ),
    });
    const seam = createGitBranchSeam({ cwd: repo.directory, timeoutMs: 30_000 });
    const listedSeam =
      options.failUncommittedListing === undefined
        ? seam
        : {
            ...seam,
            readUncommittedWorktreeEntries: async () => ({
              ok: false as const,
              code: "closeout.branch.unsafe",
              detail: options.failUncommittedListing as string,
            }),
          };
    const createLaneFilePreservation = await loadPreservationFactory();
    const preserveLaneFiles = createLaneFilePreservation({
      stateDirectory: stateRoot,
      git: listedSeam,
    });
    const composition = createCloseoutComposition({
      workspaceId: "workspace-a",
      providerRuntime: provider.runtime,
      git: listedSeam,
      store,
      nowIso: () => "2026-12-22T00:00:00Z",
      newFenceToken: (() => {
        let counter = 0;
        return () => {
          counter += 1;
          return `fence-gh586-${counter}`;
        };
      })(),
      capsule: makeCapsuleRuntime(tree.changes),
      preserveLaneFiles,
    } as unknown as Parameters<typeof createCloseoutComposition>[0]);
    const runtime = createCloseoutCommandRuntime(composition);
    const deps: CliDependencies = {
      brand: SYNTHETIC_BRAND,
      clock: { now: () => 1_000 },
      newRunId: () => "run-gh586-branch",
      secrets: [],
      program: { commands: { closeout: createCloseoutCommandDefinition(runtime) } },
    };
    const destination = join(stateRoot, "closeout-lane-files", WORK_ITEM_REF);
    const cleanup = () => {
      repo.remove();
      tree.cleanup();
      removeRoot(stateRoot);
    };
    return {
      repo,
      stateRoot,
      worktreePath,
      tree,
      destination,
      cleanup,
      run: async (apply: boolean) => {
        const stdout = bufferSink();
        const stderr = bufferSink();
        const exitCode = await runCli(
          ["--json", "closeout", WORK_ITEM_REF, ...(apply ? ["--apply"] : [])],
          { stdout, stderr },
          deps,
        );
        const text = stdout.value.trim();
        return {
          exitCode,
          envelope: text.length === 0 ? {} : (JSON.parse(text) as Record<string, unknown>),
          stderr: stderr.value,
        };
      },
    };
  } catch (error) {
    repo.remove();
    tree.cleanup();
    removeRoot(stateRoot);
    throw error;
  }
};

describe("GH-586 closeout dirty worktree and pr completion backfill", () => {
  test("TC-01 merged lane worktree keeps tracked-modified and untracked files byte-identically and is removed", async () => {
    const fixture = await makeBranchFixture({ open: false, dirty: true });
    try {
      const plan = await fixture.run(false);
      expect(plan.exitCode).toBe(0);
      expect(stepOf(closeoutData(plan.envelope), "worktree-cleanup")?.outcome).toBe("would-apply");

      const applied = await fixture.run(true);
      expect(applied.exitCode).toBe(0);
      const data = closeoutData(applied.envelope);
      const step = stepOf(data, "worktree-cleanup");
      expect(step?.outcome).toBe("applied");
      const detail = (step?.detail ?? {}) as Record<string, unknown>;
      expect(detail.keptFiles).toEqual(["feature.txt", "notes/wip.txt"]);
      expect(JSON.stringify(step?.detail)).toContain("feature.txt");
      expect(JSON.stringify(step?.detail)).toContain("notes/wip.txt");
      expect(fixture.repo.run(["worktree", "list", "--porcelain"])).not.toContain(
        fixture.worktreePath,
      );

      expect(readFileSync(join(fixture.destination, "feature.txt"), "utf8")).toBe(
        "modified delivery\n",
      );
      expect(readFileSync(join(fixture.destination, "notes", "wip.txt"), "utf8")).toBe(
        "untracked notes\n",
      );
      const human = renderCloseoutHuman(data);
      expect(human).toContain("feature.txt");
      expect(human).toContain("notes/wip.txt");

      const parsed = parseCapsuleEvents(
        readFileSync(join(fixture.tree.folder, "events.jsonl"), "utf8"),
      );
      expect(parsed.ok).toBe(true);
      if (parsed.ok) {
        expect(parsed.events.some((event) => event.kind === "capsule.closed")).toBe(true);
      }
      // Kept files survive the capsule close byte-identically.
      expect(readFileSync(join(fixture.destination, "feature.txt"), "utf8")).toBe(
        "modified delivery\n",
      );
      expect(readFileSync(join(fixture.destination, "notes", "wip.txt"), "utf8")).toBe(
        "untracked notes\n",
      );
    } finally {
      fixture.cleanup();
    }
  }, 120_000);

  test("TC-02 open change refuses closeout.branch.unsafe naming both uncommitted paths and copies nothing", async () => {
    const fixture = await makeBranchFixture({ open: true, dirty: true });
    try {
      const plan = await fixture.run(false);
      expect(plan.exitCode).toBe(0);
      const planStep = stepOf(closeoutData(plan.envelope), "worktree-cleanup");
      expect(planStep?.outcome).toBe("would-refuse");
      expect(planStep?.reason).toBe("closeout.branch.unsafe");
      expect(JSON.stringify(planStep?.evidence)).toContain("feature.txt");
      expect(JSON.stringify(planStep?.evidence)).toContain("notes/wip.txt");
      expect(JSON.stringify(planStep?.detail)).toContain("feature.txt");
      expect(JSON.stringify(planStep?.detail)).toContain("notes/wip.txt");
      const planHuman = renderCloseoutHuman(closeoutData(plan.envelope));
      expect(planHuman).toContain("feature.txt");
      expect(planHuman).toContain("notes/wip.txt");
      expect(existsSync(fixture.destination)).toBe(false);

      const applied = await fixture.run(true);
      expect(applied.exitCode).toBe(1);
      const error = errorOf(applied.envelope);
      expect(error.code).toBe("closeout.branch.unsafe");
      expect(String(error.summary)).toContain("feature.txt");
      expect(String(error.summary)).toContain("notes/wip.txt");
      expect(applied.stderr).toContain("feature.txt");
      expect(applied.stderr).toContain("notes/wip.txt");
      expect(fixture.repo.run(["worktree", "list", "--porcelain"])).toContain(fixture.worktreePath);
      expect(readFileSync(join(fixture.worktreePath, "feature.txt"), "utf8")).toBe(
        "modified delivery\n",
      );
      expect(readFileSync(join(fixture.worktreePath, "notes", "wip.txt"), "utf8")).toBe(
        "untracked notes\n",
      );
      expect(existsSync(fixture.destination)).toBe(false);
    } finally {
      fixture.cleanup();
    }
  }, 120_000);

  test("TC-03 capsule ending at dod complete gets one idempotent pr completion before capsule.closed", async () => {
    const fixture = await makeBranchFixture({ open: false, dirty: false });
    try {
      const first = await fixture.run(true);
      expect(first.exitCode).toBe(0);
      const file = join(fixture.tree.folder, "events.jsonl");
      const parsed = parseCapsuleEvents(readFileSync(file, "utf8"));
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) return;
      const prEvents = parsed.events.filter(
        (event) =>
          event.kind === "phase.transition" &&
          event.payload.phaseId === "pr" &&
          event.payload.operation === "complete",
      );
      expect(prEvents).toHaveLength(1);
      expect(prEvents[0]?.writer).toBe("phase");
      expect(prEvents[0]?.payload).toMatchObject({
        phaseId: "pr",
        operation: "complete",
        outcome: "landed",
      });
      const closedIndex = parsed.events.findIndex((event) => event.kind === "capsule.closed");
      const prIndex = parsed.events.findIndex(
        (event) => event.kind === "phase.transition" && event.payload.phaseId === "pr",
      );
      const dodIndex = parsed.events.findIndex(
        (event) => event.kind === "phase.transition" && event.payload.phaseId === "dod",
      );
      expect(dodIndex).toBeGreaterThanOrEqual(0);
      expect(prIndex).toBeGreaterThan(dodIndex);
      expect(closedIndex).toBeGreaterThan(prIndex);
      const preClose = parsed.events.slice(0, closedIndex);
      const closed = parsed.events[closedIndex];
      expect(closed?.payload.eventCount).toBe(preClose.length);
      expect(closed?.payload.digest).toBe(capsuleDigest(preClose));

      const second = await fixture.run(true);
      expect(second.exitCode).toBe(0);
      const parsedAgain = parseCapsuleEvents(readFileSync(file, "utf8"));
      expect(parsedAgain.ok).toBe(true);
      if (!parsedAgain.ok) return;
      expect(
        parsedAgain.events.filter(
          (event) =>
            event.kind === "phase.transition" &&
            event.payload.phaseId === "pr" &&
            event.payload.operation === "complete",
        ),
      ).toHaveLength(1);
    } finally {
      fixture.cleanup();
    }
  }, 120_000);

  test("TC-01b merged lane preserves quoted, non-ASCII and rename entries and removes the worktree", async () => {
    const fixture = await makeBranchFixture({
      open: false,
      dirty: false,
      mutate: (repo, worktreePath) => {
        writeFileSync(join(worktreePath, "my notes.txt"), "my notes content\n");
        writeFileSync(join(worktreePath, "naïve.txt"), "non ascii content\n");
        repo.run(["-C", worktreePath, "mv", "feature.txt", "renamed file.txt"]);
        writeFileSync(join(worktreePath, "renamed file.txt"), "renamed modified\n");
      },
    });
    try {
      const plan = await fixture.run(false);
      expect(plan.exitCode).toBe(0);
      const planStep = stepOf(closeoutData(plan.envelope), "worktree-cleanup");
      expect(planStep?.outcome).toBe("would-apply");
      expect(JSON.stringify(planStep?.evidence)).toContain("my notes.txt");
      expect(JSON.stringify(planStep?.evidence)).toContain("naïve.txt");
      expect(JSON.stringify(planStep?.evidence)).toContain("renamed file.txt");

      const applied = await fixture.run(true);
      expect(applied.exitCode).toBe(0);
      const data = closeoutData(applied.envelope);
      const step = stepOf(data, "worktree-cleanup");
      expect(step?.outcome).toBe("applied");
      const detail = (step?.detail ?? {}) as Record<string, unknown>;
      expect(detail.keptFiles).toEqual(["my notes.txt", "naïve.txt", "renamed file.txt"]);
      expect(fixture.repo.run(["worktree", "list", "--porcelain"])).not.toContain(
        fixture.worktreePath,
      );
      expect(readFileSync(join(fixture.destination, "my notes.txt"), "utf8")).toBe(
        "my notes content\n",
      );
      expect(readFileSync(join(fixture.destination, "naïve.txt"), "utf8")).toBe(
        "non ascii content\n",
      );
      expect(readFileSync(join(fixture.destination, "renamed file.txt"), "utf8")).toBe(
        "renamed modified\n",
      );
      const human = renderCloseoutHuman(data);
      expect(human).toContain("my notes.txt");
      expect(human).toContain("naïve.txt");
      expect(human).toContain("renamed file.txt");
    } finally {
      fixture.cleanup();
    }
  }, 120_000);

  test("TC-02b open change refusal names quoted, non-ASCII and rename paths", async () => {
    const fixture = await makeBranchFixture({
      open: true,
      dirty: false,
      mutate: (repo, worktreePath) => {
        writeFileSync(join(worktreePath, "my notes.txt"), "my notes content\n");
        writeFileSync(join(worktreePath, "naïve.txt"), "non ascii content\n");
        repo.run(["-C", worktreePath, "mv", "feature.txt", "renamed file.txt"]);
      },
    });
    try {
      const plan = await fixture.run(false);
      expect(plan.exitCode).toBe(0);
      const planStep = stepOf(closeoutData(plan.envelope), "worktree-cleanup");
      expect(planStep?.outcome).toBe("would-refuse");
      expect(planStep?.reason).toBe("closeout.branch.unsafe");
      const evidence = JSON.stringify(planStep?.evidence);
      expect(evidence).toContain("my notes.txt");
      expect(evidence).toContain("naïve.txt");
      expect(evidence).toContain("renamed file.txt");
      expect(evidence).toContain("feature.txt");
      const human = renderCloseoutHuman(closeoutData(plan.envelope));
      expect(human).toContain("my notes.txt");
      expect(human).toContain("naïve.txt");
      expect(human).toContain("renamed file.txt");

      const applied = await fixture.run(true);
      expect(applied.exitCode).toBe(1);
      const error = errorOf(applied.envelope);
      expect(error.code).toBe("closeout.branch.unsafe");
      expect(String(error.summary)).toContain("my notes.txt");
      expect(String(error.summary)).toContain("naïve.txt");
      expect(String(error.summary)).toContain("renamed file.txt");
      expect(fixture.repo.run(["worktree", "list", "--porcelain"])).toContain(fixture.worktreePath);
      expect(existsSync(fixture.destination)).toBe(false);
    } finally {
      fixture.cleanup();
    }
  }, 120_000);

  test("TC-04 failed uncommitted listing fails closed naming the listing error", async () => {
    const fixture = await makeBranchFixture({
      open: false,
      dirty: true,
      failUncommittedListing: "simulated uncommitted listing failure",
    });
    try {
      const plan = await fixture.run(false);
      expect(plan.exitCode).toBe(0);
      const planStep = stepOf(closeoutData(plan.envelope), "worktree-cleanup");
      expect(planStep?.outcome).toBe("would-refuse");
      expect(planStep?.reason).toBe("closeout.branch.unsafe");
      expect(JSON.stringify(planStep?.evidence)).toContain("simulated uncommitted listing failure");
      expect(JSON.stringify(planStep?.detail)).toContain("simulated uncommitted listing failure");
      const human = renderCloseoutHuman(closeoutData(plan.envelope));
      expect(human).toContain("simulated uncommitted listing failure");

      const applied = await fixture.run(true);
      expect(applied.exitCode).toBe(1);
      const error = errorOf(applied.envelope);
      expect(error.code).toBe("closeout.branch.unsafe");
      expect(String(error.summary)).toContain("simulated uncommitted listing failure");
      expect(applied.stderr).toContain("simulated uncommitted listing failure");
      expect(fixture.repo.run(["worktree", "list", "--porcelain"])).toContain(fixture.worktreePath);
      expect(readFileSync(join(fixture.worktreePath, "feature.txt"), "utf8")).toBe(
        "modified delivery\n",
      );
      expect(existsSync(fixture.destination)).toBe(false);
    } finally {
      fixture.cleanup();
    }
  }, 120_000);

  test("TC-05 porcelain parser handles NUL copy entries and legacy quoted non-ASCII rename lines", async () => {
    repo = createTempRepo();
    let stdout = "";
    const seam = createGitBranchSeam({
      cwd: repo.directory,
      timeoutMs: 5_000,
      childRunner: async () => ({ stdout, stderr: "", status: 0, timedOut: false }),
    });
    stdout = "C  new copy.txt\0old copy.txt\0";
    const copyListing = await seam.readUncommittedWorktreeEntries({ path: "/fake/worktree" });
    expect(copyListing).toEqual({
      ok: true,
      entries: [
        {
          path: "new copy.txt",
          sourcePath: "old copy.txt",
          status: "C ",
          untracked: false,
          deleted: false,
        },
      ],
    });
    stdout = '?? "my notes.txt"\n?? "na\\303\\257ve.txt"\nR  old name.txt -> "new name.txt"\n';
    const legacyListing = await seam.readUncommittedWorktreeEntries({ path: "/fake/worktree" });
    expect(legacyListing.ok).toBe(true);
    if (!legacyListing.ok) return;
    expect(legacyListing.entries.map((entry) => entry.path).sort()).toEqual([
      "my notes.txt",
      "naïve.txt",
      "new name.txt",
    ]);
    expect(legacyListing.entries.find((entry) => entry.path === "new name.txt")?.sourcePath).toBe(
      "old name.txt",
    );
  }, 120_000);
});
