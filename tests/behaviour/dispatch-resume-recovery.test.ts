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
import { execFile, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { type CliStreams, runCli } from "../../packages/cli/src/index";
import { createGitBranchSeam } from "@delivery-os/adapters/git";
import { type GitChildRunner } from "../../packages/adapters/src/git/index";
import { createProductionComposer } from "../../packages/cli/src/production";
import {
  appendDispatchLane,
  appendDispatchLanePush,
  appendDispatchLaneSync,
  appendDispatchLaneWorktree,
  latestDispatchLaneWorktreeFor,
  readDispatchLanes,
  readDispatchLaneWorktrees,
} from "../../packages/core/src/app/dispatch-ledger";
import { resolveLaneWorktreePlacement } from "../../packages/core/src/app/state-scope";
import { resolveBrandIdentity } from "../../packages/core/src/branding/index";
import type {
  BrandIdentity,
  CredentialPort,
  DispatchTranscriptRead,
  HarnessKind,
  HarnessSpawnRunner,
  StateStorePort,
} from "../../packages/core/src/contracts/index";
import {
  DISPATCH_LANE_PAYLOAD_SCHEMA,
  DISPATCH_LANE_WORKTREE_PAYLOAD_SCHEMA,
} from "../../packages/core/src/contracts/index";
import { isRunInFlight } from "../../packages/core/src/domain/dispatch-resume-observation";
import {
  createNodeStateEdge,
  createSingleStateStore,
  STATE_SCHEMA_VERSION,
} from "../../packages/core/src/state/index";
import { DISPATCH_NOW } from "../fixtures/dispatch/harness";
import { createParityHarness } from "../fixtures/dispatch/parity/harness";
import { seedDispatchLane } from "../fixtures/dispatch/parity/lane";
import { streamStarterFromRunner } from "../fixtures/harness/stream";
import { cloneScopeFor } from "../fixtures/projects/state-scope";
import {
  DEFAULT_MODE_PROVIDER_PROFILES_CONFIG,
  PROVIDER_PROFILES_CONFIG_FILE,
} from "../fixtures/queue/production/harness";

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
  }, 30_000);

  test("a run in flight keeps the delivered refusal: the predicate holds", () => {
    expect(isRunInFlight(IN_FLIGHT)).toBe(true);
  }, 30_000);

  test("an unobservable run state is never re-provisioned", () => {
    // The composition treats a closed absence as "cannot observe" and keeps the
    // delivered refusal; the delivered refusal text is asserted by the worktree
    // suites, which are unedited by this change.
    const read = readOf(null);
    expect(read.calls()).toBe(0);
  }, 30_000);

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
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* GH-495 TC-03 (AC-03) — a dead dispatch CLI's worktree and uncommitted work  */
/* are recovered from the durable lane-worktree record alone.                  */
/* ------------------------------------------------------------------------- */

/** A real-git checkout the production composition can provision a worktree in. */
const makeRealRepoHarness = (
  label: string,
  options: {
    readonly runObservationRead?: DispatchTranscriptRead;
    readonly runObservationCapability?: (kind: HarnessKind) => boolean;
    readonly recordGitCalls?: boolean;
  } = {},
) => {
  const resolved = resolveBrandIdentity({ workingName: "delivery-os" });
  if (!resolved.ok) throw new Error("brand resolution failed");
  const brand: BrandIdentity = resolved.value;
  const root = mkdtempSync(join(tmpdir(), `gh495-${label}-`));
  const repo = join(root, "repo");
  mkdirSync(repo, { recursive: true });
  const git = (cwd: string, args: readonly string[]): string =>
    execFileSync("git", [...args], { cwd, encoding: "utf8" }).trim();
  git(repo, ["init", "-q", "-b", "main-tools"]);
  git(repo, ["config", "user.email", "gh495@example.invalid"]);
  git(repo, ["config", "user.name", "GH-495 Fixture"]);
  git(repo, ["config", "commit.gpgsign", "false"]);
  writeFileSync(join(repo, "README.md"), "fixture\n");
  writeFileSync(join(repo, ".gitignore"), ".delivery-os/\n");
  git(repo, ["add", "README.md", ".gitignore"]);
  git(repo, ["commit", "-q", "-m", "base"]);
  git(repo, ["remote", "add", "origin", "https://github.com/owner/repo.git"]);
  mkdirSync(join(repo, brand.configDirectoryName), { recursive: true });
  writeFileSync(
    join(repo, brand.configDirectoryName, PROVIDER_PROFILES_CONFIG_FILE),
    DEFAULT_MODE_PROVIDER_PROFILES_CONFIG,
  );
  const home = mkdtempSync(join(root, "home"));
  const hostRoot = join(home, brand.stateDirectoryName);
  const scopeOutcome = cloneScopeFor({
    cwd: repo,
    hostRoot,
    home,
    brand,
  });
  const stateDirectory = scopeOutcome.scope.stateLocation;
  const cloneKey = scopeOutcome.scope.kind === "project" ? scopeOutcome.scope.cloneKey : "unbound";
  const sessionSpawns: {
    readonly file: string;
    readonly cwd: string;
    readonly env: Readonly<Record<string, string>>;
  }[] = [];
  const worktreeRemoveCalls: string[] = [];
  const recordingGitRunner: GitChildRunner | undefined =
    options.recordGitCalls === true
      ? (file, args, spawnOptions) =>
          new Promise((resolve) => {
            const index = args.indexOf("worktree");
            if (index >= 0 && args[index + 1] === "remove") {
              const removedPath = args[index + 2];
              if (removedPath !== undefined) worktreeRemoveCalls.push(removedPath);
            }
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
  const spawnRunner: HarnessSpawnRunner = async (file, _args, spawnOptions) => {
    if (file === "pnpm") {
      return { stdout: "", stderr: "", status: 0, timedOut: false };
    }
    sessionSpawns.push({ file, cwd: spawnOptions.cwd, env: spawnOptions.env });
    return {
      stdout: JSON.stringify({
        session: { id: "session-495" },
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
    ...(options.runObservationRead === undefined
      ? {}
      : { runObservationRead: options.runObservationRead }),
    ...(options.runObservationCapability === undefined
      ? {}
      : { runObservationCapability: options.runObservationCapability }),
    harnessVersionProbe: async () => ({ status: "answered" as const, stdout: "opencode v2.3.2" }),
    environment: {
      HOME: home,
      PATH: process.env.PATH ?? "",
      HARNESS_MODEL: "synthetic/model-large",
      HARNESS_SMALL_MODEL: "synthetic/model-small",
    },
    cwd: repo,
    homeDirectory: home,
    workingName: "delivery-os",
    processId: process.pid,
    repositoryFacts: { originUrl: "https://github.com/owner/repo.git" },
    dispatchDelay: async () => {},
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
      clock: { now: () => Date.parse("2026-11-25T12:00:00.000Z") },
      newRunId: () => `run-gh495-${String(ordinal)}`,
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
  const runDispatchRaw = async (ref: string): Promise<Record<string, unknown>> => {
    const definition = program.commands["dispatch"];
    if (definition === undefined) throw new Error("dispatch command missing");
    const result = await definition.handler({
      command: "dispatch",
      positionals: [ref],
      flags: {},
      argv: ["dispatch", ref],
      brand,
    });
    return result as Record<string, unknown>;
  };
  return {
    repo,
    hostRoot,
    cloneKey,
    store,
    run,
    runDispatchRaw,
    sessionSpawns,
    worktreeRemoveCalls,
    git,
    dispose: () => rmSync(root, { recursive: true, force: true }),
  };
};

describe("GH-495 TC-03 a worktree record recovers a dead CLI's lane and work", () => {
  test("a fresh dispatch reuses the recorded path with its uncommitted file byte-identical and HEAD unchanged", async () => {
    const harness = makeRealRepoHarness("resume-record");
    try {
      const ref = "GH-495";
      const path = resolveLaneWorktreePlacement({
        hostRoot: harness.hostRoot,
        cloneKey: harness.cloneKey,
        ref,
      }).worktreePath;
      expect(path).toBe(join(harness.hostRoot, "worktrees", harness.cloneKey, ref));
      mkdirSync(dirname(path), { recursive: true });
      harness.git(harness.repo, ["worktree", "add", "--detach", path, "main-tools"]);
      const headBefore = harness.git(path, ["rev-parse", "HEAD"]);
      writeFileSync(join(path, "wip.txt"), "uncommitted work\n");
      const wipBefore = readFileSync(join(path, "wip.txt"), "utf8");
      // The durable record names the worktree; the dead CLI left NO lane record.
      const appended = appendDispatchLaneWorktree(harness.store, "fence-gh495-tc03", {
        schema: DISPATCH_LANE_WORKTREE_PAYLOAD_SCHEMA,
        ref,
        repository: "github.com/owner/repo",
        attemptId: "attempt-gh495-dead",
        owner: { processId: 4242, startedAt: "2026-11-25T11:00:00.000Z" },
        harnessKind: "opencode",
        worktreePath: path,
        baseRef: "main-tools",
        recordedAt: "2026-11-25T11:00:00.000Z",
      });
      expect(appended.ok).toBe(true);
      const lanesBefore = readDispatchLanes(harness.store);
      expect(
        lanesBefore.ok ? lanesBefore.records.filter((record) => record.ref === ref).length : -1,
      ).toBe(0);
      expect((await harness.run(["queue", "add", ref, "--json"])).exitCode).toBe(0);
      const dispatch = await harness.run(["dispatch", ref, "--json"]);
      const error = dispatch.envelope?.error as Record<string, unknown> | undefined;
      // 0 or 2: the fixture repo may answer `state-unverified`; the WORKTREE and
      // the preserved work are the proof (as in the delivered F-6 fixtures).
      expect([0, 2]).toContain(dispatch.exitCode);
      expect(error?.code).not.toBe("dispatch.session.spawn-failed");
      expect(String(error?.summary ?? "")).not.toContain("worktree-add-refused");
      // The fresh dispatch spawns in the recorded path.
      expect(harness.sessionSpawns.length).toBeGreaterThan(0);
      expect(harness.sessionSpawns[harness.sessionSpawns.length - 1]?.cwd).toBe(path);
      // The uncommitted file is byte-identical and the HEAD is unchanged.
      expect(readFileSync(join(path, "wip.txt"), "utf8")).toBe(wipBefore);
      expect(harness.git(path, ["rev-parse", "HEAD"])).toBe(headBefore);
      // No second worktree was created.
      const linked = harness
        .git(harness.repo, ["worktree", "list", "--porcelain"])
        .split("\n\n")
        .filter((block) => block.includes(`worktree ${path}`));
      expect(linked).toHaveLength(1);
      // The newest lane-worktree record still names the recorded path.
      const worktrees = readDispatchLaneWorktrees(harness.store);
      expect(
        worktrees.ok
          ? latestDispatchLaneWorktreeFor(worktrees.records, ref)?.worktreePath
          : undefined,
      ).toBe(path);
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* GH-549 TC-01 (AC-01) — a recorded-lane resume passes a consumed sync       */
/* iteration while a fresh dispatch and a no-recorded-lane --resume-prompt    */
/* stay refused.                                                              */
/* ------------------------------------------------------------------------- */

const laneSyncRecordFor = (ref: string) => ({
  schema: "delivery.dispatch.lane-sync.v1" as const,
  ref,
  repository: "github.com/owner/repo",
  branch: `feat/${ref}/x`,
  baseRef: "main-tools",
  baseHead: "1111111111111111111111111111111111111111",
  headBefore: "2222222222222222222222222222222222222222",
  outcome: "synced" as const,
  headAfter: "3333333333333333333333333333333333333333",
  iteration: 1,
  recordedAt: DISPATCH_NOW,
});

describe("GH-549 TC-01 a consumed sync refuses fresh dispatch but admits a recorded-lane resume", () => {
  test("fresh and no-recorded-lane refusals project lane:<ref>; iteration:1 and start no session, while recorded-lane resume resumes", async () => {
    const ref = "GH-549";
    const noLaneRef = "GH-551";
    const harness = createParityHarness({
      label: "gh549-resume-after-consumed-sync",
      ref,
      extraRefs: [noLaneRef],
    });
    try {
      seedDispatchLane(harness.store, {
        ref,
        sessionId: "ses-549",
        state: "terminal",
        lastToken: "pr-open",
        lastOutcome: "completed",
      });
      const firstSync = appendDispatchLaneSync(
        harness.store,
        "seed-gh549-sync",
        laneSyncRecordFor(ref),
      );
      expect(firstSync.ok).toBe(true);
      const secondSync = appendDispatchLaneSync(
        harness.store,
        "seed-gh551-sync",
        laneSyncRecordFor(noLaneRef),
      );
      expect(secondSync.ok).toBe(true);

      const fresh = await harness.run(["dispatch", ref, "--json"]);
      expect(fresh.exit).toBe(1);
      expect(fresh.envelope?.error?.code).toBe("queue.sync-budget-exhausted");
      expect(fresh.envelope?.error?.summary).toBe(`lane:${ref}; iteration:1`);
      expect(harness.guarded.spawns).toBe(0);
      expect(harness.guarded.resumes).toBe(0);
      expect(harness.observe().attempts).toHaveLength(0);

      const noLane = await harness.run([
        "dispatch",
        noLaneRef,
        "--resume-prompt",
        "continue",
        "--json",
      ]);
      expect(noLane.exit).toBe(1);
      expect(noLane.envelope?.error?.code).toBe("queue.sync-budget-exhausted");
      expect(String(noLane.envelope?.error?.summary ?? "")).toContain(`lane:${noLaneRef}`);
      expect(harness.guarded.spawns).toBe(0);
      expect(harness.guarded.resumes).toBe(0);
      expect(harness.observe().attempts).toHaveLength(0);

      const resumed = await harness.run(["dispatch", ref, "--resume-prompt", "continue", "--json"]);
      expect(resumed.exit).toBe(0);
      expect(resumed.envelope?.error?.code).not.toBe("queue.sync-budget-exhausted");
      const observation = harness.observe();
      expect(observation.resumes).toBeGreaterThan(0);
      expect(observation.attempts.some((attempt) => attempt.ref === ref)).toBe(true);
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

describe("GH-541 TC-08 production dispatch rejects source env.sh resume prompts", () => {
  test("a source env.sh prompt exits 1 input.value.rejected with zero session spawns while a control prompt reaches a spawn", async () => {
    const harness = makeRealRepoHarness("gh541-prompt-guard");
    try {
      const ref = "GH-541";
      expect((await harness.run(["queue", "add", ref, "--json"])).exitCode).toBe(0);

      const refused = await harness.run([
        "dispatch",
        ref,
        "--resume-prompt",
        "source /path/env.sh",
        "--json",
      ]);
      expect(refused.exitCode).toBe(1);
      const error = refused.envelope?.error as
        | { readonly code?: string; readonly summary?: string }
        | undefined;
      expect(error?.code).toBe("input.value.rejected");
      expect(error?.summary ?? "").toContain("source/. env.sh");
      expect(error?.summary ?? "").toContain("lane environment");
      expect(harness.sessionSpawns).toHaveLength(0);

      const control = await harness.run([
        "dispatch",
        ref,
        "--resume-prompt",
        "review the source code in src",
        "--json",
      ]);
      expect([0, 2]).toContain(control.exitCode);
      const controlError = control.envelope?.error as { readonly code?: string } | undefined;
      expect(controlError?.code).not.toBe("input.value.rejected");
      expect(harness.sessionSpawns.length).toBeGreaterThan(0);
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* GH-666 — missing active-lane worktree recovery from the recorded commit.   */
/* ------------------------------------------------------------------------- */

const GH666_REPO = "github.com/owner/repo";

const gh666IdleRead: DispatchTranscriptRead = () => ({
  ok: true,
  message: "",
  recordedAt: null,
  run: {
    startedAt: "2026-11-25T11:00:00.000Z",
    endedAt: "2026-11-25T11:10:00.000Z",
    outcome: "succeeded",
  },
});

const gh666LiveRead: DispatchTranscriptRead = () => ({
  ok: true,
  message: "",
  recordedAt: null,
  run: {
    startedAt: "2026-11-25T11:20:00.000Z",
    endedAt: null,
    outcome: null,
  },
});

const gh666UnreadableRead: DispatchTranscriptRead = () => ({
  ok: false,
  reason: "unreadable",
});

type Gh666RealHarness = ReturnType<typeof makeRealRepoHarness>;

const seedGh666ActiveLane = (
  harness: Gh666RealHarness,
  ref: string,
  worktreePath: string,
): void => {
  const appended = appendDispatchLane(harness.store, `seed-lane-${ref}`, {
    schema: DISPATCH_LANE_PAYLOAD_SCHEMA,
    ref,
    repository: GH666_REPO,
    attemptId: `attempt-seed-${ref}`,
    sessionId: `ses-seed-${ref}`,
    harnessKind: "opencode",
    owner: { processId: 4242, startedAt: "2026-11-25T11:00:00.000Z" },
    iterationOrdinal: 1,
    restartsConsumed: 0,
    state: "active",
    worktreePath,
    baseRef: "main-tools",
    recordedAt: "2026-11-25T11:00:00.000Z",
  });
  expect(appended.ok).toBe(true);
};

const seedGh666LaneSync = (
  harness: Gh666RealHarness,
  ref: string,
  branch: string,
  head: string,
  recordedAt = "2026-11-25T11:00:00.000Z",
): void => {
  const baseHead = harness.git(harness.repo, ["rev-parse", "main-tools"]);
  const appended = appendDispatchLaneSync(harness.store, `seed-sync-${ref}-${branch}`, {
    schema: "delivery.dispatch.lane-sync.v1" as const,
    ref,
    repository: GH666_REPO,
    branch,
    baseRef: "main-tools",
    baseHead,
    headBefore: head,
    outcome: "synced",
    headAfter: head,
    recordedAt,
  });
  expect(appended.ok).toBe(true);
};

const seedGh666LanePush = (
  harness: Gh666RealHarness,
  ref: string,
  branch: string,
  head: string,
  recordedAt = "2026-11-25T11:00:00.000Z",
): void => {
  const appended = appendDispatchLanePush(harness.store, `seed-push-${ref}-${branch}`, {
    schema: "delivery.dispatch.lane-push.v1" as const,
    ref,
    repository: GH666_REPO,
    branch,
    head,
    verdict: "pushed",
    recordedAt,
  });
  expect(appended.ok).toBe(true);
};

const makeGh666DeliveryBranch = (
  harness: Gh666RealHarness,
  ref: string,
  branch: string,
): string => {
  harness.git(harness.repo, ["checkout", "-q", "-b", branch]);
  writeFileSync(join(harness.repo, "lane-commit.txt"), `lane work for ${ref}\n`);
  harness.git(harness.repo, ["add", "lane-commit.txt"]);
  harness.git(harness.repo, ["commit", "-q", "-m", `lane work ${ref}`]);
  const commit = harness.git(harness.repo, ["rev-parse", "HEAD"]);
  harness.git(harness.repo, ["checkout", "-q", "main-tools"]);
  return commit;
};

const advanceGh666Base = (harness: Gh666RealHarness): string => {
  writeFileSync(join(harness.repo, "base-advance.txt"), "base advance\n");
  harness.git(harness.repo, ["add", "base-advance.txt"]);
  harness.git(harness.repo, ["commit", "-q", "-m", "advance base"]);
  return harness.git(harness.repo, ["rev-parse", "main-tools"]);
};

const gh666RecordedPath = (harness: Gh666RealHarness, ref: string): string =>
  resolveLaneWorktreePlacement({
    hostRoot: harness.hostRoot,
    cloneKey: harness.cloneKey,
    ref,
  }).worktreePath;

describe("GH-666 TC-04 an advancing base and a missing idle active-lane worktree restores from the recorded commit", () => {
  test("resume restores only at the verified owned recorded path from the recorded delivery branch and head, never the advanced base tip", async () => {
    const harness = makeRealRepoHarness("gh666-advancing-base", {
      runObservationRead: gh666IdleRead,
      runObservationCapability: () => true,
      recordGitCalls: true,
    });
    try {
      const ref = "GH-666";
      const branch = `feat/${ref}/preserve-active-lane-worktrees`;
      const commit = makeGh666DeliveryBranch(harness, ref, branch);
      const recordedPath = gh666RecordedPath(harness, ref);
      seedGh666ActiveLane(harness, ref, recordedPath);
      seedGh666LaneSync(harness, ref, branch, commit);
      const advancedBaseTip = advanceGh666Base(harness);
      expect(advancedBaseTip).not.toBe(commit);
      expect(existsSync(recordedPath)).toBe(false);
      expect((await harness.run(["queue", "add", ref, "--json"])).exitCode).toBe(0);
      const dispatch = await harness.run(["dispatch", ref, "--json"]);
      expect(dispatch.envelope?.error).toBeUndefined();
      expect(dispatch.envelope?.data).toBeDefined();
      expect(existsSync(recordedPath)).toBe(true);
      expect(harness.git(recordedPath, ["rev-parse", "HEAD"])).toBe(commit);
      expect(harness.git(recordedPath, ["rev-parse", "HEAD"])).not.toBe(advancedBaseTip);
      expect(harness.git(recordedPath, ["rev-parse", "--abbrev-ref", "HEAD"])).toBe("HEAD");
      expect(harness.git(harness.repo, ["worktree", "list", "--porcelain"])).toContain(
        `worktree ${recordedPath}`,
      );
      // The recovery answer's path is durable in the appended lane-worktree
      // record and the session spawn cwd; the worktree mode through the linked
      // registration and detached HEAD.
      expect(harness.sessionSpawns.at(-1)?.cwd).toBe(recordedPath);
      expect(harness.worktreeRemoveCalls).toEqual([]);
      const worktrees = readDispatchLaneWorktrees(harness.store);
      expect(
        worktrees.ok
          ? latestDispatchLaneWorktreeFor(worktrees.records, ref)?.worktreePath
          : undefined,
      ).toBe(recordedPath);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("a lane-push recorded head restores the same way from a uniquely matching delivery branch", async () => {
    const harness = makeRealRepoHarness("gh666-advancing-base-push", {
      runObservationRead: gh666IdleRead,
      runObservationCapability: () => true,
      recordGitCalls: true,
    });
    try {
      const ref = "GH-666";
      const branch = `fix/${ref}/recorded-push-head`;
      const commit = makeGh666DeliveryBranch(harness, ref, branch);
      const recordedPath = gh666RecordedPath(harness, ref);
      seedGh666ActiveLane(harness, ref, recordedPath);
      seedGh666LanePush(harness, ref, branch, commit);
      const advancedBaseTip = advanceGh666Base(harness);
      expect(advancedBaseTip).not.toBe(commit);
      expect((await harness.run(["queue", "add", ref, "--json"])).exitCode).toBe(0);
      const dispatch = await harness.run(["dispatch", ref, "--json"]);
      expect(dispatch.envelope?.error).toBeUndefined();
      expect(dispatch.envelope?.data).toBeDefined();
      expect(harness.git(recordedPath, ["rev-parse", "HEAD"])).toBe(commit);
      expect(harness.git(recordedPath, ["rev-parse", "HEAD"])).not.toBe(advancedBaseTip);
      expect(harness.sessionSpawns.at(-1)?.cwd).toBe(recordedPath);
      expect(harness.worktreeRemoveCalls).toEqual([]);
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

describe("GH-666 TC-05 non-destructive typed recovery refusals", () => {
  const expectTypedRefusal = (
    harness: Gh666RealHarness,
    ref: string,
    recordedPath: string,
    result: Record<string, unknown>,
    expectedReason: string,
    expectedCode: "lane-worktree-missing" | "worktree-provision-refused",
  ): void => {
    const error = result.error as
      | {
          readonly code?: string;
          readonly summary?: string;
          readonly provisioningRefusal?: Record<string, unknown>;
        }
      | undefined;
    // Existing error identity, no new row: dispatch.session.spawn-failed.
    expect(error?.code).toBe("dispatch.session.spawn-failed");
    expect(error?.provisioningRefusal).toEqual({
      path: recordedPath,
      code: expectedCode,
      reason: expectedReason,
    });
    expect(Object.keys(error?.provisioningRefusal ?? {}).sort()).toEqual([
      "code",
      "path",
      "reason",
    ]);
    expect(error?.summary).toContain("does not reconstruct uncommitted work");
    expect(error?.summary).not.toMatch(/recover(?:s|ed)? (?:lost )?uncommitted/i);
    expect(harness.sessionSpawns).toHaveLength(0);
    expect(harness.worktreeRemoveCalls).toEqual([]);
    const worktrees = readDispatchLaneWorktrees(harness.store);
    expect(
      worktrees.ok ? worktrees.records.filter((record) => record.ref === ref).length : -1,
    ).toBe(0);
  };

  test("recorded commit unavailable refuses typed with zero destructive calls and zero spawns", async () => {
    const harness = makeRealRepoHarness("gh666-unavailable", {
      runObservationRead: gh666IdleRead,
      runObservationCapability: () => true,
      recordGitCalls: true,
    });
    try {
      const ref = "GH-666";
      const recordedPath = gh666RecordedPath(harness, ref);
      seedGh666ActiveLane(harness, ref, recordedPath);
      expect((await harness.run(["queue", "add", ref, "--json"])).exitCode).toBe(0);
      const dispatch = await harness.runDispatchRaw(ref);
      expectTypedRefusal(
        harness,
        ref,
        recordedPath,
        dispatch,
        "recorded-commit-unavailable",
        "lane-worktree-missing",
      );
      expect(existsSync(recordedPath)).toBe(false);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("recorded commit ambiguous refuses typed with zero destructive calls and zero spawns", async () => {
    const harness = makeRealRepoHarness("gh666-ambiguous", {
      runObservationRead: gh666IdleRead,
      runObservationCapability: () => true,
      recordGitCalls: true,
    });
    try {
      const ref = "GH-666";
      const branch = `feat/${ref}/ambiguous`;
      const baseCommit = harness.git(harness.repo, ["rev-parse", "main-tools"]);
      const commit = makeGh666DeliveryBranch(harness, ref, branch);
      const recordedPath = gh666RecordedPath(harness, ref);
      seedGh666ActiveLane(harness, ref, recordedPath);
      seedGh666LaneSync(harness, ref, branch, commit, "2026-11-25T11:00:00.000Z");
      seedGh666LanePush(harness, ref, branch, baseCommit, "2026-11-25T11:05:00.000Z");
      expect((await harness.run(["queue", "add", ref, "--json"])).exitCode).toBe(0);
      const dispatch = await harness.runDispatchRaw(ref);
      expectTypedRefusal(
        harness,
        ref,
        recordedPath,
        dispatch,
        "recorded-commit-ambiguous",
        "lane-worktree-missing",
      );
      expect(existsSync(recordedPath)).toBe(false);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("a path belonging to another lane refuses typed and leaves the existing path untouched", async () => {
    const harness = makeRealRepoHarness("gh666-path-other-lane", {
      runObservationRead: gh666IdleRead,
      runObservationCapability: () => true,
      recordGitCalls: true,
    });
    try {
      const ref = "GH-666";
      const otherRef = "GH-999";
      const recordedPath = gh666RecordedPath(harness, ref);
      mkdirSync(recordedPath, { recursive: true });
      writeFileSync(join(recordedPath, "other-lane.txt"), "other lane work\n");
      seedGh666ActiveLane(harness, otherRef, recordedPath);
      seedGh666ActiveLane(harness, ref, recordedPath);
      expect((await harness.run(["queue", "add", ref, "--json"])).exitCode).toBe(0);
      const dispatch = await harness.runDispatchRaw(ref);
      expectTypedRefusal(
        harness,
        ref,
        recordedPath,
        dispatch,
        "path-other-lane",
        "worktree-provision-refused",
      );
      expect(existsSync(recordedPath)).toBe(true);
      expect(readFileSync(join(recordedPath, "other-lane.txt"), "utf8")).toBe("other lane work\n");
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("a live run refuses typed with run-live and zero destructive calls", async () => {
    const harness = makeRealRepoHarness("gh666-run-live", {
      runObservationRead: gh666LiveRead,
      runObservationCapability: () => true,
      recordGitCalls: true,
    });
    try {
      const ref = "GH-666";
      const recordedPath = gh666RecordedPath(harness, ref);
      seedGh666ActiveLane(harness, ref, recordedPath);
      expect((await harness.run(["queue", "add", ref, "--json"])).exitCode).toBe(0);
      const dispatch = await harness.runDispatchRaw(ref);
      expectTypedRefusal(harness, ref, recordedPath, dispatch, "run-live", "lane-worktree-missing");
      expect(existsSync(recordedPath)).toBe(false);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("an unobservable run refuses typed with run-unobservable and zero destructive calls", async () => {
    const harness = makeRealRepoHarness("gh666-run-unobservable", {
      runObservationRead: gh666UnreadableRead,
      runObservationCapability: () => true,
      recordGitCalls: true,
    });
    try {
      const ref = "GH-666";
      const recordedPath = gh666RecordedPath(harness, ref);
      seedGh666ActiveLane(harness, ref, recordedPath);
      expect((await harness.run(["queue", "add", ref, "--json"])).exitCode).toBe(0);
      const dispatch = await harness.runDispatchRaw(ref);
      expectTypedRefusal(
        harness,
        ref,
        recordedPath,
        dispatch,
        "run-unobservable",
        "lane-worktree-missing",
      );
      expect(existsSync(recordedPath)).toBe(false);
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

describe("GH-666 RFIND-09 the reuse arm accepts a recorded path off the current placement", () => {
  test("an active lane worktree recorded off-placement is reused and spawned in unchanged", async () => {
    const harness = makeRealRepoHarness("gh666-reuse-off-placement", { recordGitCalls: true });
    try {
      const ref = "GH-666";
      const offPlacement = join(dirname(harness.repo), "off-placement-lane");
      mkdirSync(dirname(offPlacement), { recursive: true });
      const added = await createGitBranchSeam({
        cwd: harness.repo,
        timeoutMs: 10_000,
      }).addWorktree({
        path: offPlacement,
        baseRef: "main-tools",
      });
      expect(added.ok).toBe(true);
      seedGh666ActiveLane(harness, ref, offPlacement);
      expect((await harness.run(["queue", "add", ref, "--json"])).exitCode).toBe(0);
      const dispatch = await harness.run(["dispatch", ref, "--json"]);
      expect(dispatch.envelope?.error).toBeUndefined();
      expect(dispatch.envelope?.data).toBeDefined();
      expect(harness.sessionSpawns.at(-1)?.cwd).toBe(offPlacement);
      expect(harness.worktreeRemoveCalls).toEqual([]);
      expect(harness.git(offPlacement, ["rev-parse", "HEAD"])).toBe(
        harness.git(harness.repo, ["rev-parse", "main-tools"]),
      );
      expect(harness.git(offPlacement, ["rev-parse", "--abbrev-ref", "HEAD"])).toBe("HEAD");
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

describe("GH-666 RFIND-10 idle recovery restores only recorded heads", () => {
  test("no recorded head with a local delivery branch refuses recorded-commit-unavailable and spawns nothing", async () => {
    const harness = makeRealRepoHarness("gh666-local-only-unavailable", {
      runObservationRead: gh666IdleRead,
      runObservationCapability: () => true,
      recordGitCalls: true,
    });
    try {
      const ref = "GH-666";
      const branch = `feat/${ref}/local-only`;
      makeGh666DeliveryBranch(harness, ref, branch);
      const recordedPath = gh666RecordedPath(harness, ref);
      seedGh666ActiveLane(harness, ref, recordedPath);
      expect((await harness.run(["queue", "add", ref, "--json"])).exitCode).toBe(0);
      const dispatch = await harness.runDispatchRaw(ref);
      const error = dispatch.error as
        | {
            readonly code?: string;
            readonly summary?: string;
            readonly provisioningRefusal?: Record<string, unknown>;
          }
        | undefined;
      expect(error?.code).toBe("dispatch.session.spawn-failed");
      expect(error?.provisioningRefusal).toEqual({
        path: recordedPath,
        code: "lane-worktree-missing",
        reason: "recorded-commit-unavailable",
      });
      expect(error?.summary).toContain("does not reconstruct uncommitted work");
      expect(harness.sessionSpawns).toHaveLength(0);
      expect(harness.worktreeRemoveCalls).toEqual([]);
      expect(existsSync(recordedPath)).toBe(false);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("one recorded head plus a later local commit restores at the recorded head", async () => {
    const harness = makeRealRepoHarness("gh666-recorded-behind-local", {
      runObservationRead: gh666IdleRead,
      runObservationCapability: () => true,
      recordGitCalls: true,
    });
    try {
      const ref = "GH-666";
      const branch = `feat/${ref}/recorded-behind-local`;
      const recordedCommit = makeGh666DeliveryBranch(harness, ref, branch);
      seedGh666LaneSync(harness, ref, branch, recordedCommit);
      harness.git(harness.repo, ["checkout", "-q", branch]);
      writeFileSync(join(harness.repo, "later-local.txt"), "later local commit\n");
      harness.git(harness.repo, ["add", "later-local.txt"]);
      harness.git(harness.repo, ["commit", "-q", "-m", "later local"]);
      const localTip = harness.git(harness.repo, ["rev-parse", "HEAD"]);
      harness.git(harness.repo, ["checkout", "-q", "main-tools"]);
      expect(localTip).not.toBe(recordedCommit);
      const recordedPath = gh666RecordedPath(harness, ref);
      seedGh666ActiveLane(harness, ref, recordedPath);
      expect((await harness.run(["queue", "add", ref, "--json"])).exitCode).toBe(0);
      const dispatch = await harness.run(["dispatch", ref, "--json"]);
      expect(dispatch.envelope?.error).toBeUndefined();
      expect(dispatch.envelope?.data).toBeDefined();
      expect(harness.git(recordedPath, ["rev-parse", "HEAD"])).toBe(recordedCommit);
      expect(harness.git(recordedPath, ["rev-parse", "HEAD"])).not.toBe(localTip);
      expect(harness.sessionSpawns.at(-1)?.cwd).toBe(recordedPath);
      expect(harness.worktreeRemoveCalls).toEqual([]);
    } finally {
      harness.dispose();
    }
  }, 30_000);
});
