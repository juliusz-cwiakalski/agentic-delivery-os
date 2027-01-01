/**
 * TC-PEAK-016 / TC-PEAK-018 — `dispatch stop --cause peak-window --until`
 * equals a window-open stop payload for payload and is identical with automatic
 * pausing disabled (GH-413 F-9, F-10, AC-F8-2, AC-F9-1, DM-1, DM-2, DM-8).
 */
import { describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { observeDispatchPeak } from "../../packages/core/src/app/dispatch-peak-pause";
import { executeDispatchStop } from "../../packages/core/src/app/dispatch-stop";
import { appendDispatchLane, readDispatchLanes } from "../../packages/core/src/app/dispatch-ledger";
import { readQueueParks } from "../../packages/core/src/app/queue";
import { resolveBrandIdentity } from "../../packages/core/src/branding/index";
import {
  createNodeStateEdge,
  createSingleStateStore,
  STATE_SCHEMA_VERSION,
} from "../../packages/core/src/state/index";
import type {
  CapsuleProducerRequest,
  CredentialPort,
  DispatchLaneRecord,
  HarnessSessionHandle,
  QueueParkRecord,
} from "../../packages/core/src/contracts/index";
import { changeLockFilePath } from "../../packages/adapters/src/file/change-open-items";
import { runCli, type CliStreams } from "../../packages/cli/src/index";
import { createProductionComposer } from "../../packages/cli/src/production";
import { createCommandScenario, readsFrom } from "../fixtures/dispatch/golden/harness";
import { COMPLETED_EVIDENCE } from "../fixtures/dispatch/harness";
import { cloneScopeFor } from "../fixtures/projects/state-scope";
import {
  DEFAULT_MODE_PROVIDER_PROFILES_CONFIG,
  PROVIDER_PROFILES_CONFIG_FILE,
} from "../fixtures/queue/production/harness";
import { streamStarterFromRunner } from "../fixtures/harness/stream";
import { atUtcHour, RULES_BY_PROFILE } from "../fixtures/provider/profile/gh413-rules";

const NOW = atUtcHour(6, 30);
const UNTIL = atUtcHour(10);
const REPOSITORY = "github.com/owner/repo";

const lane = (): DispatchLaneRecord => ({
  schema: "delivery.dispatch.lane.v1",
  ref: "GH-413",
  repository: REPOSITORY,
  attemptId: "attempt-1",
  sessionId: "ses-1",
  harnessKind: "opencode",
  owner: { processId: 4242, startedAt: new Date(NOW).toISOString() },
  iterationOrdinal: 1,
  restartsConsumed: 0,
  state: "active",
  providerProfile: "delivery",
  recordedAt: new Date(NOW).toISOString(),
});

const stopWith = async () => {
  const appended: QueueParkRecord[] = [];
  const calls: { readonly handle: HarnessSessionHandle; readonly graceMs: number }[] = [];
  const outcome = await executeDispatchStop(
    {
      resolveRepository: () => REPOSITORY,
      lanes: () => [lane()],
      parks: () => [],
      terminate: async (input) => {
        calls.push(input);
        return { ok: true, terminated: true };
      },
      appendPark: (record) => {
        appended.push(record);
        return true;
      },
      newEpisodeId: () => "episode-1",
      profileGraceMsFor: () => 20_000,
      killGraceMs: 20_000,
      mainCheckout: "/work/repo",
    },
    {
      ref: "GH-413",
      cause: "peak-window",
      until: new Date(UNTIL).toISOString(),
      nowIso: new Date(NOW).toISOString(),
      nowMs: NOW,
    },
  );
  return { outcome, appended, calls };
};

describe("TC-PEAK-018 the operator stop equals a window-open stop payload", () => {
  test("cause, profile, until, grace deadline, window end, stop instant, and preservation agree", async () => {
    const { outcome, appended, calls } = await stopWith();
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    // GH-475 TC-02: the composed terminate seam is called exactly once with the
    // lane's exact session handle and the composed grace, and the one park
    // carries the episode facts the answer reports.
    expect(calls).toEqual([
      {
        handle: {
          harnessKind: "opencode",
          sessionId: "ses-1",
          treeRoot: "/work/repo",
          workItemRef: "GH-413",
        },
        graceMs: 20_000,
      },
    ]);
    expect(appended).toHaveLength(1);
    expect(appended[0]?.episodeId).toBe("episode-1");
    expect(appended[0]?.preservation).toBe("preserved");
    expect(outcome.data).toEqual({
      query: "stop",
      ref: "GH-413",
      cause: "peak-window",
      until: new Date(UNTIL).toISOString(),
      episodeId: "episode-1",
      preservation: "preserved",
    });
    const operatorPark = appended[0];
    const watchParks: QueueParkRecord[] = [];
    await observeDispatchPeak({
      ref: "GH-413",
      handle: {
        harnessKind: "opencode",
        sessionId: "ses-1",
        treeRoot: "/work/repo",
        workItemRef: "GH-413",
      } as HarnessSessionHandle,
      sessionId: "ses-1",
      providerProfile: "delivery",
      rulesFor: () => RULES_BY_PROFILE.delivery,
      nowMs: NOW,
      nowIso: () => new Date(NOW).toISOString(),
      killGraceMs: 20_000,
      parks: () => watchParks,
      newEpisodeId: () => "episode-1",
      stop: async () => "preserved",
      appendPark: (record) => {
        watchParks.push(record);
        return true;
      },
    });
    const watchPark = watchParks[0];
    for (const key of [
      "cause",
      "conditionType",
      "condition",
      "providerProfile",
      "until",
      "graceDeadline",
      "windowEnd",
      "stoppedAt",
      "preservation",
      "episodeId",
    ] as const) {
      expect(operatorPark?.[key], key).toEqual(watchPark?.[key]);
    }
  }, 30_000);
});

describe("TC-PEAK-016 the stop is identical when automatic pausing is disabled", () => {
  test("the command definition invokes the stop runtime with no composed watch", async () => {
    const calls: string[] = [];
    const scenario = createCommandScenario({
      label: "gh413-stop-disabled",
      evidence: COMPLETED_EVIDENCE,
      reads: readsFrom(),
      nowIso: () => new Date(NOW).toISOString(),
      stop: {
        stop: async ({ ref, cause, until }) => {
          calls.push(`${ref}:${cause}:${until}`);
          return {
            ok: true,
            data: {
              query: "stop",
              ref,
              cause,
              until,
              episodeId: "episode-1",
              preservation: "preserved",
            },
          };
        },
      },
    });
    try {
      const run = await scenario.invoke([
        "dispatch",
        "stop",
        "GH-413",
        "--cause",
        "peak-window",
        "--until",
        new Date(UNTIL).toISOString(),
        "--json",
      ]);
      expect(run.exit).toBe(0);
      expect(calls).toEqual([`GH-413:peak-window:${new Date(UNTIL).toISOString()}`]);
    } finally {
      scenario.dispose();
    }
  }, 30_000);
});

/**
 * GH-557 TC-02 — the widened operator stop: the owner-hold park rides the
 * delivered no-expiry preemption condition, the maintenance park carries the
 * declared end, and each confirmed park of a lane-episode cause appends exactly
 * one `delivery.paused` frame to the parked ref's own capsule through the
 * producer port, disclosed non-gating beside the unchanged stop outcome.
 */

const stopWithCause = async (input: {
  readonly cause: "peak-window" | "owner-hold" | "maintenance";
  readonly until?: string;
  readonly appendFails?: boolean;
}) => {
  const appended: QueueParkRecord[] = [];
  const capsuleAppends: CapsuleProducerRequest[] = [];
  const outcome = await executeDispatchStop(
    {
      resolveRepository: () => REPOSITORY,
      lanes: () => [lane()],
      parks: () => [],
      terminate: async () => ({ ok: true, terminated: true }),
      appendPark: (record) => {
        appended.push(record);
        return true;
      },
      newEpisodeId: (_ref, stopCause) => `episode-${stopCause}`,
      profileGraceMsFor: () => 20_000,
      killGraceMs: 20_000,
      mainCheckout: "/work/repo",
      capsule: {
        append: (request) => {
          capsuleAppends.push(request);
          return input.appendFails === true
            ? {
                ok: false,
                code: "capsule.folder-absent",
                detail: "the change folder does not exist",
              }
            : { ok: true, appended: true, sequence: 2, eventKey: request.eventKey };
        },
      },
    },
    {
      ref: "GH-413",
      cause: input.cause,
      ...(input.until === undefined ? {} : { until: input.until }),
      nowIso: new Date(NOW).toISOString(),
      nowMs: NOW,
    },
  );
  return { outcome, appended, capsuleAppends };
};

describe("GH-557 the operator stop parks by cause and frames the pause episode", () => {
  test("an owner-hold stop parks on the no-expiry preemption condition and appends one pause frame without an end", async () => {
    const { outcome, appended, capsuleAppends } = await stopWithCause({ cause: "owner-hold" });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(appended).toHaveLength(1);
    const park = appended[0] as QueueParkRecord;
    expect(park.cause).toBe("owner-hold");
    expect(park.conditionType).toBe("preemption");
    expect(park.condition).toEqual({ type: "preemption" });
    expect(park.until).toBeUndefined();
    expect(park.windowEnd).toBeUndefined();
    expect(park.preservation).toBe("preserved");
    expect(park.episodeId).toBe("episode-owner-hold");

    expect(capsuleAppends).toHaveLength(1);
    const frame = capsuleAppends[0] as CapsuleProducerRequest;
    expect(frame.writer).toBe("dispatch");
    expect(frame.kind).toBe("delivery.paused");
    expect(frame.schemaId).toBe("delivery.capsule.event.v6");
    expect(frame.payload.cause).toBe("owner-hold");
    expect(frame.payload.episodeId).toBe("episode-owner-hold");
    expect(frame.payload.startedAt).toBe(new Date(NOW).toISOString());
    expect(Object.hasOwn(frame.payload, "until")).toBe(false);
    expect(outcome.data.capsule?.appended).toBe(true);
    expect(outcome.data.until).toBeUndefined();
  }, 30_000);

  test("a maintenance stop parks at the declared end and the frame carries it", async () => {
    const until = new Date(UNTIL).toISOString();
    const { outcome, appended, capsuleAppends } = await stopWithCause({
      cause: "maintenance",
      until,
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(appended).toHaveLength(1);
    const park = appended[0] as QueueParkRecord;
    expect(park.cause).toBe("maintenance");
    expect(park.conditionType).toBe("provider-window");
    expect(park.until).toBe(until);
    expect(park.windowEnd).toBe(until);
    expect((park.condition as { readonly expiresAt?: string }).expiresAt).toBe(until);

    const frame = capsuleAppends[0] as CapsuleProducerRequest;
    expect(frame.kind).toBe("delivery.paused");
    expect(frame.payload.until).toBe(until);
    expect(outcome.data.until).toBe(until);
  }, 30_000);

  test("a failed pause append discloses non-gating and the stop outcome is unchanged", async () => {
    const { outcome, appended, capsuleAppends } = await stopWithCause({
      cause: "owner-hold",
      appendFails: true,
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(appended).toHaveLength(1);
    expect(capsuleAppends).toHaveLength(1);
    expect(outcome.data.capsule?.appended).toBe(false);
    expect(outcome.data.capsule?.code).toBe("capsule.folder-absent");
  }, 30_000);
});

/**
 * GH-557 TC-03 — the `--all` report truthfulness over the production
 * composition (one composed program over a temporary repository, the
 * GH-475 stop-world shape): every live lane is decided before any signal,
 * the parkable lane parks through the engine, a lane with a live change lock
 * answers `commit-in-flight` and a lane on a harness that declares no
 * terminate answers `harness-cannot-preserve`, both untouched, and the report
 * prints exactly one line per live lane so nothing is signalled that the
 * report says running.
 */

const ALL_STOP_CLOCK = "2027-01-05T03:00:00.000Z";
const ALL_STOP_UNTIL = "2027-01-05T04:00:00Z";
const ALL_STOP_UNTIL_CANONICAL = "2027-01-05T04:00:00.000Z";
const ALL_STOP_REPOSITORY = "github.com/owner/repo";
const ALL_WORKING_NAME = "delivery-os";

const ALL_BRAND = (() => {
  const resolved = resolveBrandIdentity({ workingName: ALL_WORKING_NAME });
  if (!resolved.ok) throw new Error("brand resolution failed");
  return resolved.value;
})();

type AllStopWorld = {
  readonly refs: readonly string[];
  readonly sessions: Readonly<Record<string, string>>;
  readonly signals: { readonly pid: number; readonly signal: "SIGTERM" | "SIGKILL" }[];
  readonly run: (
    argv: readonly string[],
  ) => Promise<{ readonly exit: number; readonly stdout: string }>;
  readonly parks: () => readonly QueueParkRecord[];
  readonly newestLaneJson: (ref: string) => string;
  readonly laneBytesBefore: (ref: string) => string;
  readonly dispose: () => void;
};

const makeAllStopWorld = (
  label: string,
  options: { readonly advanceClock?: boolean; readonly skipCommitLock?: boolean } = {},
): AllStopWorld => {
  const root = mkdtempSync(join(tmpdir(), `gh557-stop-all-${label}-`));
  const repo = join(root, "repo");
  mkdirSync(repo, { recursive: true });
  const git = (args: readonly string[]): string =>
    execFileSync("git", [...args], { cwd: repo, encoding: "utf8" }).trim();
  git(["init", "-q", "-b", "main-tools"]);
  git(["config", "user.email", "gh557@example.invalid"]);
  git(["config", "user.name", "GH-557 Production Fixture"]);
  git(["config", "commit.gpgsign", "false"]);
  writeFileSync(join(repo, "README.md"), "fixture\n");
  git(["add", "README.md"]);
  git(["commit", "-q", "-m", "base"]);
  git(["remote", "add", "origin", "https://github.com/owner/repo.git"]);
  mkdirSync(join(repo, ALL_BRAND.configDirectoryName), { recursive: true });
  writeFileSync(
    join(repo, ALL_BRAND.configDirectoryName, PROVIDER_PROFILES_CONFIG_FILE),
    DEFAULT_MODE_PROVIDER_PROFILES_CONFIG,
  );

  const home = mkdtempSync(join(tmpdir(), `gh557-stop-all-home-${label}-`));
  const hostRoot = join(home, ALL_BRAND.stateDirectoryName);
  const stateDirectory = cloneScopeFor({
    cwd: repo,
    hostRoot,
    home,
    brand: ALL_BRAND,
  }).scope.stateLocation;
  const store = createSingleStateStore(
    {
      level: "local",
      workspaceId: "default",
      fenceNamespace: "cli",
      schemaVersion: STATE_SCHEMA_VERSION,
      stateDirectory,
    },
    { driver: "jsonl", edge: createNodeStateEdge() },
  );

  const refs = ["GH-5571", "GH-5572", "GH-5573"];
  const sessions: Readonly<Record<string, string>> = {
    "GH-5571": "ses-all-park",
    "GH-5572": "ses-all-commit",
    "GH-5573": "ses-all-terminal",
  };
  const pidBySession: Readonly<Record<string, number>> = {
    "ses-all-park": 4701,
    "ses-all-commit": 4702,
    "ses-all-terminal": 4703,
  };
  const livePids = new Map<number, string>(
    Object.entries(pidBySession).map(([session, pid]) => [pid as number, session]),
  );
  const signals: { readonly pid: number; readonly signal: "SIGTERM" | "SIGKILL" }[] = [];
  const signalRecord = (pid: number, signal: "SIGTERM" | "SIGKILL"): boolean => {
    signals.push({ pid, signal });
    livePids.delete(pid);
    return true;
  };
  const terminateTree = {
    list: () =>
      [...livePids.entries()].map(([pid, session]) => ({
        pid,
        argv: ["opencode", "run", "--session", session],
      })),
    signalTree: signalRecord,
    signalPid: signalRecord,
    signalGroup: signalRecord,
  };
  const spawnRunner = (() => {
    let call = 0;
    return async () => {
      call += 1;
      return {
        stdout: JSON.stringify({
          session: { id: `ses-probe-${call}` },
          result: { completion: "complete" },
        }),
        stderr: "",
        status: 0,
        timedOut: false,
      };
    };
  })();
  const credentials: CredentialPort = {
    resolve: () => ({ ok: true, material: { value: "synthetic-credential" } }),
  };
  let nowMs = Date.parse(ALL_STOP_CLOCK);
  const nowIso = (): string => new Date(nowMs).toISOString();
  const program = createProductionComposer({
    clock: { nowMs: () => nowMs, nowIso },
    harnessVersionProbe: async () => ({ status: "answered" as const, stdout: "opencode v2.3.2" }),
    harnessSpawnRunner: spawnRunner,
    harnessSpawnStarter: streamStarterFromRunner(spawnRunner),
    harnessTerminateTree: terminateTree,
    dispatchDelay: async (ms: number) => {
      if (options.advanceClock === true) nowMs += ms;
    },
    environment: {
      HOME: home,
      PATH: "/usr/bin",
      HARNESS_MODEL: "synthetic/model-large",
      HARNESS_SMALL_MODEL: "synthetic/model-small",
    },
    cwd: repo,
    homeDirectory: home,
    workingName: ALL_WORKING_NAME,
    processId: process.pid,
    repositoryFacts: { originUrl: "https://github.com/owner/repo.git" },
    credentials,
    githubTransport: {
      send: async () => ({ status: 200, body: {} }),
    },
  })(ALL_BRAND);
  for (const ref of refs) {
    const appended = appendDispatchLane(store, `seed-lane-${ref}`, {
      schema: "delivery.dispatch.lane.v1",
      ref,
      repository: ALL_STOP_REPOSITORY,
      attemptId: `attempt-${ref}-1`,
      sessionId: sessions[ref] ?? "",
      harnessKind: ref === "GH-5573" ? "claude-code" : "opencode",
      owner: { processId: process.pid, startedAt: ALL_STOP_CLOCK },
      iterationOrdinal: 1,
      restartsConsumed: 0,
      state: "active",
      providerProfile: "delivery",
      recordedAt: ALL_STOP_CLOCK,
    });
    if (!appended.ok) throw new Error(`lane seed failed for ${ref}: ${JSON.stringify(appended)}`);
  }
  // The live change lock for the second ref: the commit primitive's own
  // host-local lock path, non-stale against the declared staleness bound.
  if (options.skipCommitLock !== true) {
    mkdirSync(join(hostRoot, "state", "change-locks"), { recursive: true });
    const commitLock = changeLockFilePath(hostRoot, "GH-5572");
    writeFileSync(commitLock, "");
    // The lock's mtime must read fresh against the composition's pinned clock,
    // not the wall clock the fixture wrote it with.
    utimesSync(
      commitLock,
      new Date(Date.parse(ALL_STOP_CLOCK)),
      new Date(Date.parse(ALL_STOP_CLOCK)),
    );
  }

  const newestLaneJson = (ref: string): string => {
    const read = readDispatchLanes(store);
    if (!read.ok) throw new Error("lane read failed");
    const record = read.records.filter((entry) => entry.ref === ref).at(-1);
    return JSON.stringify(record ?? null);
  };
  const bytesBefore = new Map(refs.map((ref) => [ref, newestLaneJson(ref)]));

  let ordinal = 0;
  const run = async (argv: readonly string[]) => {
    const out: string[] = [];
    const streams: CliStreams = {
      stdout: { write: (chunk: string) => out.push(chunk) },
      stderr: { write: () => undefined },
    };
    ordinal += 1;
    const exit = await runCli(argv, streams, {
      brand: ALL_BRAND,
      clock: { now: () => nowMs },
      newRunId: () => `run-gh557-all-${String(ordinal)}`,
      secrets: [],
      program,
    });
    return { exit, stdout: out.join("") };
  };
  const parks = (): readonly QueueParkRecord[] => {
    const read = readQueueParks(store);
    if (!read.ok) throw new Error(`park read failed: ${read.code}`);
    return read.records;
  };
  return {
    refs,
    sessions,
    signals,
    run,
    parks,
    newestLaneJson,
    laneBytesBefore: (ref) => bytesBefore.get(ref) ?? "",
    dispose: () => {
      rmSync(root, { recursive: true, force: true });
      rmSync(home, { recursive: true, force: true });
    },
  };
};

describe("GH-557 dispatch stop --all decides every lane before any signal", () => {
  test("parkable lanes park; commit-in-flight and terminate-less lanes are left running and untouched", async () => {
    const world = makeAllStopWorld("truthful");
    try {
      const stop = await world.run([
        "dispatch",
        "stop",
        "--all",
        "--cause",
        "maintenance",
        "--until",
        ALL_STOP_UNTIL,
      ]);
      expect(stop.exit).toBe(0);

      const lines = stop.stdout.split("\n").filter((line) => line.length > 0);
      expect(lines).toHaveLength(3);
      const lineFor = (ref: string): string => {
        const matched = lines.filter((line) => line.includes(ref));
        expect(matched).toHaveLength(1);
        return matched[0] ?? "";
      };

      // The parkable lane: parked through the engine with the declared end.
      const parkedLine = lineFor("GH-5571");
      expect(parkedLine).toContain("parked");
      expect(parkedLine).toContain(`until=${ALL_STOP_UNTIL}`);
      const park = world
        .parks()
        .filter((record) => record.ref === "GH-5571")
        .at(-1);
      expect(park?.cause).toBe("maintenance");
      expect(park?.until).toBe(ALL_STOP_UNTIL_CANONICAL);

      // The commit-in-flight lane: left running, never signalled, untouched.
      expect(lineFor("GH-5572")).toContain("commit-in-flight");
      expect(world.parks().filter((record) => record.ref === "GH-5572")).toHaveLength(0);
      expect(world.newestLaneJson("GH-5572")).toBe(world.laneBytesBefore("GH-5572"));

      // The terminate-less harness lane: left running, never signalled.
      expect(lineFor("GH-5573")).toContain("harness-cannot-preserve");
      expect(world.parks().filter((record) => record.ref === "GH-5573")).toHaveLength(0);
      expect(world.newestLaneJson("GH-5573")).toBe(world.laneBytesBefore("GH-5573"));

      // Decision-before-signal: exactly the parkable lane's session pid was
      // signalled, once, without escalation.
      expect(world.signals).toHaveLength(1);
      expect(world.signals[0]?.pid).toBe(4701);
      expect(world.signals[0]?.signal).toBe("SIGTERM");
    } finally {
      world.dispose();
    }
  }, 60_000);
});

describe("GH-557 RFIND-18 / RFIND-23 the --all report stamps each lane and discloses its capsule append", () => {
  test("RFIND-18: every lane's park is stamped from its own stop instant, not the decision instant", async () => {
    const world = makeAllStopWorld("per-lane-stamps", {
      advanceClock: true,
      skipCommitLock: true,
    });
    try {
      const stop = await world.run([
        "dispatch",
        "stop",
        "--all",
        "--cause",
        "maintenance",
        "--until",
        ALL_STOP_UNTIL,
      ]);
      expect(stop.exit).toBe(0);
      const parks = world.parks().filter((record) => record.cause === "maintenance");
      const first = parks.find((record) => record.ref === "GH-5571");
      const second = parks.find((record) => record.ref === "GH-5572");
      expect(first?.recoveryState).toBe("parked");
      expect(second?.recoveryState).toBe("parked");
      expect(Date.parse(second?.stoppedAt ?? "")).toBeGreaterThan(
        Date.parse(first?.stoppedAt ?? ""),
      );
    } finally {
      world.dispose();
    }
  }, 60_000);

  test("RFIND-23: the --all JSON report carries each lane's capsule disclosure", async () => {
    const world = makeAllStopWorld("capsule-all-json", { skipCommitLock: true });
    try {
      const stop = await world.run([
        "--json",
        "dispatch",
        "stop",
        "--all",
        "--cause",
        "owner-hold",
      ]);
      expect(stop.exit).toBe(0);
      const envelope = JSON.parse(stop.stdout) as {
        readonly data?: { readonly lanes?: readonly Record<string, unknown>[] };
      };
      const lane = envelope.data?.lanes?.find((entry) => entry.ref === "GH-5571");
      const capsule = lane?.capsule as { readonly appended?: boolean; readonly code?: string } | undefined;
      expect(capsule?.appended).toBe(false);
      expect(capsule?.code).toBe("capsule.folder-absent");
    } finally {
      world.dispose();
    }
  }, 60_000);

  test("RFIND-23: the human stop lines render the failed capsule append beside the unchanged parked answer", async () => {
    const world = makeAllStopWorld("capsule-all-human", { skipCommitLock: true });
    try {
      const all = await world.run([
        "dispatch",
        "stop",
        "--all",
        "--cause",
        "owner-hold",
      ]);
      expect(all.exit).toBe(0);
      const line = all.stdout
        .split("\n")
        .find((candidate) => candidate.includes("ref=GH-5571")) ?? "";
      expect(line).toContain("parked cause=owner-hold");
      expect(line).toContain("capsuleAppend=failed code=capsule.folder-absent");
    } finally {
      world.dispose();
    }

    const singleWorld = makeAllStopWorld("capsule-single-human");
    try {
      const single = await singleWorld.run([
        "dispatch",
        "stop",
        "GH-5571",
        "--cause",
        "owner-hold",
      ]);
      expect(single.exit).toBe(0);
      expect(single.stdout).toContain("stopped GH-5571 cause=owner-hold");
      expect(single.stdout).toContain("capsuleAppend=failed code=capsule.folder-absent");
    } finally {
      singleWorld.dispose();
    }
  }, 60_000);
});
