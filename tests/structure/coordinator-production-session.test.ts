/**
 * TC-COORD-003/AC-F2-2/AC-F2-3 (production half) — the shipped coordinator
 * composes the delivered harness session port and actually runs the spawn and
 * resume effects. No capability-gap is returned for a delivered capability.
 */
import { describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  CLAUDE_CAPABILITIES,
  createClaudeSession,
} from "../../packages/adapters/src/harness/index";
import type { CoordinatorSessionFacts } from "../../packages/cli/src/commands/coordinator-loop";
import { runEntrypoint } from "../../packages/cli/src/entrypoint";
import { createProductionComposer } from "../../packages/cli/src/production";
import { readQueueParks } from "../../packages/core/src/app/index";
import { resolveBrandIdentity } from "../../packages/core/src/branding/index";
import type {
  HarnessSpawnRunnerResult,
  HarnessSpawnStarter,
  HarnessSpawnStream,
  StateStorePort,
} from "../../packages/core/src/contracts/index";
import { assembleHarnessLiveness, classifyHarnessEvidence } from "../../packages/core/src/index";
import { makeTempRoot, removeRoot } from "../fixtures/state/harness";
import { bufferSink } from "../golden/helpers";

const streamFor = (sessionId: string): HarnessSpawnStream => {
  const lines = [
    JSON.stringify({ session: { id: sessionId }, result: { completion: "complete" } }),
  ];
  return {
    lines: (async function* () {
      for (const line of lines) yield line;
    })(),
    completion: Promise.resolve({
      stdout: lines.join("\n"),
      stderr: "",
      status: 0,
      timedOut: false,
    }),
    acquired: () => undefined,
    kill: () => undefined,
  };
};

const runner = (): Promise<HarnessSpawnRunnerResult> =>
  Promise.resolve({ stdout: "[]", stderr: "", status: 0, timedOut: false });

const weekdayPeakConfig = `provider:
  defaultChain: default
  credentials:
    provider-a:
      sourceKey:
        style: literal
        name: PROVIDER_A_KEY
  entries:
    provider-a:
      class: subscription
  chains:
    default:
      entries:
        - provider-a
      allowPaidFallback: false
  profiles:
    tiers:
      build: {}
    profiles:
      base:
        tier: build
        providers:
          - provider-a
        seats:
          pm:
            model: provider-a/model-large
            pacingClass: judgment
            capability: text-only
        peakWindows:
          graceSeconds: 20
          windows:
            - { timezone: UTC, startSecondsOfDay: 3600, endSecondsOfDay: 3660, multiplier: 2, bufferBeforeSeconds: 60, bufferAfterSeconds: 300, days: [mon, tue, wed, thu, fri] }
    preferenceChain:
      base: base
      fallbacks: []
`;

const movingClock = (startIso: string) => {
  let nowMs = Date.parse(startIso);
  const waits: number[] = [];
  const clock = { nowMs: () => nowMs, nowIso: () => new Date(nowMs).toISOString() };
  return {
    clock,
    waits,
    sessionPeakDelay: async (ms: number) => {
      waits.push(ms);
      nowMs += ms;
    },
  };
};

const queueParksOf = (store: StateStorePort | undefined) => {
  if (store === undefined) throw new Error("the composed store was not observed");
  const read = readQueueParks(store);
  if (!read.ok) throw new Error(read.code);
  return read.records;
};

const invokeCoordinator = async (input: {
  readonly root: string;
  readonly argv?: readonly string[];
  readonly starter: HarnessSpawnStarter;
  readonly sessionFacts?: () => CoordinatorSessionFacts;
  readonly signalHost?: {
    readonly once: (event: "SIGINT" | "SIGTERM", listener: () => void) => void;
    readonly removeListener: (event: "SIGINT" | "SIGTERM", listener: () => void) => void;
  };
  readonly collectionIntervalMs?: number;
  readonly config?: string;
  readonly clock?: { readonly nowMs: () => number; readonly nowIso: () => string };
  readonly sessionPeakDelay?: (ms: number) => Promise<void>;
}): Promise<{
  readonly code: number;
  readonly data: Record<string, unknown> | undefined;
  readonly error: Record<string, unknown> | undefined;
  readonly stderr: string;
  readonly store: StateStorePort | undefined;
}> => {
  const stdout = bufferSink();
  const stderr = bufferSink();
  // A temporary checkout with its own `.git` (never this repository) and a home
  // that is a distinct directory, so the identity marker and the project root
  // stay inside the fixture.
  const home = join(input.root, "home");
  const checkout = join(input.root, "checkout");
  mkdirSync(join(checkout, ".git"), { recursive: true });
  mkdirSync(home, { recursive: true });
  if (input.config !== undefined) {
    const brand = resolveBrandIdentity({ workingName: "delivery-os" });
    if (!brand.ok) throw new Error("brand resolution failed");
    const configDirectory = join(checkout, brand.value.configDirectoryName);
    mkdirSync(configDirectory, { recursive: true });
    writeFileSync(join(configDirectory, "config.yaml"), input.config);
  }
  const environment = {
    HOME: home,
    PATH: process.env.PATH ?? "/usr/bin:/bin",
    HARNESS_MODEL: "synthetic/model-large",
    HARNESS_SMALL_MODEL: "synthetic/model-small",
    DELIVERY_WORK_PATH: input.root,
    GITHUB_TOKEN: "synthetic-gh541-github-token",
  };
  let capturedStore: StateStorePort | undefined;
  const facts = {
    environment,
    cwd: checkout,
    homeDirectory: home,
    workingName: "delivery-os",
    processId: process.pid,
    harnessSpawnRunner: runner,
    harnessSpawnStarter: input.starter,
    ...(input.sessionFacts === undefined ? {} : { coordinatorSessionFacts: input.sessionFacts }),
    ...(input.signalHost === undefined ? {} : { signalHost: input.signalHost }),
    ...(input.collectionIntervalMs === undefined
      ? {}
      : { coordinatorCollectionIntervalMs: input.collectionIntervalMs }),
    ...(input.clock === undefined ? {} : { clock: input.clock }),
    ...(input.sessionPeakDelay === undefined ? {} : { sessionPeakDelay: input.sessionPeakDelay }),
    stateStoreWrap: (store: StateStorePort): StateStorePort => {
      capturedStore = store;
      return store;
    },
  };
  const code = await runEntrypoint([...(input.argv ?? ["coordinator", "tick", "--json"])], {
    streams: { stdout, stderr },
    environment,
    configuredWorkingName: "delivery-os",
    composeProgram: createProductionComposer(facts),
    clock: { now: () => input.clock?.nowMs() ?? 1_000_000 },
    newRunId: () => "run-coordinator-production",
  });
  let data: Record<string, unknown> | undefined;
  let error: Record<string, unknown> | undefined;
  try {
    const parsed = JSON.parse(stdout.value) as {
      data?: Record<string, unknown>;
      error?: Record<string, unknown>;
    };
    data = parsed.data;
    error = parsed.error;
  } catch {
    data = undefined;
    error = undefined;
  }
  return { code, data, error, stderr: stderr.value, store: capturedStore };
};

describe("coordinator production session effects", () => {
  test("an absent session spawns through the delivered harness port", async () => {
    const root = makeTempRoot("gh241-coordinator-spawn");
    try {
      const invocations: Array<{ readonly file: string; readonly args: readonly string[] }> = [];
      const starter: HarnessSpawnStarter = (file, args) => {
        invocations.push({ file, args });
        return streamFor("ses-production-spawn");
      };
      const { code, data, stderr } = await invokeCoordinator({ root, starter });
      expect(code, stderr).toBe(0);
      expect((data?.decision as { kind?: string } | undefined)?.kind).toBe("spawn-fresh");
      expect((data?.decision as { reason?: string } | undefined)?.reason).toBe("initial-start");
      expect((data?.session as { sessionId?: string } | undefined)?.sessionId).toBe(
        "ses-production-spawn",
      );
      expect((data?.restarts as { count?: number } | undefined)?.count).toBe(0);
      expect(invocations).toHaveLength(1);
      expect(invocations[0]?.args).toEqual(["run", "--format", "json"]);
    } finally {
      removeRoot(root);
    }
  });

  test("an explicit per-invocation-private-server configuration spawns with one --standalone", async () => {
    const root = makeTempRoot("gh555-coordinator-per-invocation");
    try {
      const invocations: Array<{ readonly file: string; readonly args: readonly string[] }> = [];
      const starter: HarnessSpawnStarter = (file, args) => {
        invocations.push({ file, args });
        return streamFor("ses-production-per-invocation");
      };
      const { code, stderr } = await invokeCoordinator({
        root,
        starter,
        config: "harness:\n  mode: per-invocation-private-server\n",
      });
      expect(code, stderr).toBe(0);
      expect(invocations).toHaveLength(1);
      expect(invocations[0]?.args).toEqual([
        "--standalone",
        "run",
        "--format",
        "json",
      ]);
    } finally {
      removeRoot(root);
    }
  });

  test("a configured running-server-client coordinator tick refuses harness.mode.unavailable with zero starter invocations", async () => {
    const root = makeTempRoot("gh555-coordinator-running-client");
    try {
      const invocations: Array<{ readonly file: string; readonly args: readonly string[] }> = [];
      const starter: HarnessSpawnStarter = (file, args) => {
        invocations.push({ file, args });
        return streamFor("ses-production-running-client");
      };
      const { code, error, stderr } = await invokeCoordinator({
        root,
        starter,
        config: "harness:\n  mode: running-server-client\n",
      });
      expect(code, stderr).not.toBe(0);
      expect(error?.code).toBe("harness.mode.unavailable");
      expect(invocations).toHaveLength(0);
    } finally {
      removeRoot(root);
    }
  });

  test("a resumable recorded session resumes through the delivered harness port", async () => {
    const root = makeTempRoot("gh241-coordinator-resume");
    try {
      const invocations: Array<{ readonly file: string; readonly args: readonly string[] }> = [];
      const starter: HarnessSpawnStarter = (file, args) => {
        invocations.push({ file, args });
        return streamFor("ses-production-resume");
      };
      const sessionFacts = () => ({
        sessionId: "ses-production-resume",
        liveness: "absent" as const,
        contextTokens: 1_000,
        harnessKind: "opencode",
        completedCleanly: false,
        resumable: true,
        resumeDeclared: true,
        pid: 4242,
        processStartTimeMs: 2_000,
      });
      const { code, data, stderr } = await invokeCoordinator({ root, starter, sessionFacts });
      expect(code, stderr).toBe(0);
      expect((data?.decision as { kind?: string } | undefined)?.kind).toBe("resume-context");
      expect((data?.restarts as { count?: number } | undefined)?.count).toBe(1);
      expect((data?.session as { sessionId?: string } | undefined)?.sessionId).toBe(
        "ses-production-resume",
      );
      expect(invocations).toHaveLength(1);
      expect(invocations[0]?.args).toEqual([
        "run",
        "--format",
        "json",
        "--session",
        "ses-production-resume",
      ]);
    } finally {
      removeRoot(root);
    }
  });

  test("an absent context count spawns fresh rather than fabricating a resume", async () => {
    const root = makeTempRoot("gh241-coordinator-context-unknown");
    try {
      const invocations: Array<{ readonly file: string; readonly args: readonly string[] }> = [];
      const starter: HarnessSpawnStarter = (file, args) => {
        invocations.push({ file, args });
        return streamFor("ses-production-unknown-context");
      };
      const sessionFacts = () => ({
        sessionId: "ses-recorded-unknown-context",
        liveness: "absent" as const,
        contextTokens: null,
        harnessKind: "opencode",
        completedCleanly: false,
        resumable: true,
        resumeDeclared: true,
        pid: 4242,
        processStartTimeMs: 2_000,
      });
      const { code, data, stderr } = await invokeCoordinator({ root, starter, sessionFacts });
      expect(code, stderr).toBe(0);
      expect((data?.decision as { kind?: string } | undefined)?.kind).toBe("spawn-fresh");
      expect((data?.decision as { reason?: string } | undefined)?.reason).toBe("context-unknown");
      expect((data?.restarts as { count?: number } | undefined)?.count).toBe(1);
      expect(invocations).toHaveLength(1);
    } finally {
      removeRoot(root);
    }
  });

  test("start --foreground runs the composed spawn effect and releases the lease", async () => {
    const root = makeTempRoot("gh241-coordinator-start");
    try {
      const invocations: Array<{ readonly file: string; readonly args: readonly string[] }> = [];
      const starter: HarnessSpawnStarter = (file, args) => {
        invocations.push({ file, args });
        return streamFor("ses-production-start");
      };
      const signalHost = {
        once: (_event: "SIGINT" | "SIGTERM", listener: () => void) => {
          queueMicrotask(listener);
        },
        removeListener: () => undefined,
      };
      const { code, data, stderr } = await invokeCoordinator({
        root,
        argv: ["coordinator", "start", "--foreground", "--json"],
        starter,
        signalHost,
        collectionIntervalMs: 1,
      });
      expect(code, stderr).toBe(0);
      // The start decision creates the session; the first loop cycle then
      // records a join-live decision, which is the last recorded decision.
      expect((data?.decision as { kind?: string } | undefined)?.kind).toBe("join-live");
      expect((data?.session as { sessionId?: string } | undefined)?.sessionId).toBe(
        "ses-production-start",
      );
      expect((data?.instance as { instanceId?: string } | null | undefined)?.instanceId).toMatch(
        /^instance-/,
      );
      expect((data?.fence as { action?: string } | undefined)?.action).toBe("released");
      expect(invocations).toHaveLength(1);
    } finally {
      removeRoot(root);
    }
  });

  test("TC-09 coordinator spawn waits 360000 ms at Monday 01:00Z and starts only at 01:06Z", async () => {
    const root = makeTempRoot("gh541-coordinator-peak-spawn");
    try {
      const moving = movingClock("2026-12-14T01:00:00.000Z");
      const starterTimes: number[] = [];
      const starter: HarnessSpawnStarter = () => {
        starterTimes.push(moving.clock.nowMs());
        return streamFor("ses-peak-spawn");
      };
      const { code, data, stderr, store } = await invokeCoordinator({
        root,
        starter,
        config: weekdayPeakConfig,
        clock: moving.clock,
        sessionPeakDelay: moving.sessionPeakDelay,
      });
      expect(code, stderr).toBe(0);
      expect(moving.waits).toEqual([360000]);
      expect(starterTimes).toEqual([Date.parse("2026-12-14T01:06:00.000Z")]);
      expect((data?.decision as { kind?: string } | undefined)?.kind).toBe("spawn-fresh");
      expect((data?.session as { sessionId?: string } | undefined)?.sessionId).toBe(
        "ses-peak-spawn",
      );
      expect(queueParksOf(store)).toEqual([]);
    } finally {
      removeRoot(root);
    }
  });

  test("TC-09 coordinator resume waits 360000 ms at Monday 01:00Z and starts only at 01:06Z", async () => {
    const root = makeTempRoot("gh541-coordinator-peak-resume");
    try {
      const moving = movingClock("2026-12-14T01:00:00.000Z");
      const starterTimes: number[] = [];
      const starter: HarnessSpawnStarter = () => {
        starterTimes.push(moving.clock.nowMs());
        return streamFor("ses-peak-resume");
      };
      const sessionFacts = () => ({
        sessionId: "ses-peak-resume",
        liveness: "absent" as const,
        contextTokens: 1_000,
        harnessKind: "opencode",
        completedCleanly: false,
        resumable: true,
        resumeDeclared: true,
        pid: 4242,
        processStartTimeMs: 2_000,
      });
      const { code, data, stderr, store } = await invokeCoordinator({
        root,
        starter,
        sessionFacts,
        config: weekdayPeakConfig,
        clock: moving.clock,
        sessionPeakDelay: moving.sessionPeakDelay,
      });
      expect(code, stderr).toBe(0);
      expect(moving.waits).toEqual([360000]);
      expect(starterTimes).toEqual([Date.parse("2026-12-14T01:06:00.000Z")]);
      expect((data?.decision as { kind?: string } | undefined)?.kind).toBe("resume-context");
      expect((data?.session as { sessionId?: string } | undefined)?.sessionId).toBe(
        "ses-peak-resume",
      );
      expect(queueParksOf(store)).toEqual([]);
    } finally {
      removeRoot(root);
    }
  });

  test("TC-09 coordinator starts immediately with zero waits outside the window or with no rules", async () => {
    const cases = [
      {
        label: "gh541-coordinator-peak-saturday",
        start: "2026-12-19T01:00:00.000Z",
        config: weekdayPeakConfig,
      },
      {
        label: "gh541-coordinator-peak-monday-end",
        start: "2026-12-14T01:06:00.000Z",
        config: weekdayPeakConfig,
      },
      {
        label: "gh541-coordinator-peak-no-rules",
        start: "2026-12-14T01:00:00.000Z",
        config: undefined,
      },
    ] as const;
    for (const entry of cases) {
      const root = makeTempRoot(entry.label);
      try {
        const moving = movingClock(entry.start);
        const starterTimes: number[] = [];
        const starter: HarnessSpawnStarter = () => {
          starterTimes.push(moving.clock.nowMs());
          return streamFor("ses-peak-control");
        };
        const { code, stderr, store } = await invokeCoordinator({
          root,
          starter,
          ...(entry.config === undefined ? {} : { config: entry.config }),
          clock: moving.clock,
          sessionPeakDelay: moving.sessionPeakDelay,
        });
        expect(code, stderr).toBe(0);
        expect(moving.waits).toEqual([]);
        expect(starterTimes).toEqual([Date.parse(entry.start)]);
        expect(queueParksOf(store)).toEqual([]);
      } finally {
        removeRoot(root);
      }
    }
  });

  test("TC-09 coordinator attach and liveness stay un-gated while the window is open", async () => {
    const root = makeTempRoot("gh541-coordinator-peak-attach");
    try {
      const moving = movingClock("2026-12-14T01:00:00.000Z");
      const invocations: unknown[] = [];
      const starter: HarnessSpawnStarter = (file, args) => {
        invocations.push({ file, args });
        return streamFor("ses-peak-attach");
      };
      const sessionFacts = () => ({
        sessionId: "ses-peak-live",
        liveness: "alive" as const,
        contextTokens: 1_000,
        harnessKind: "opencode",
        completedCleanly: false,
        resumable: true,
        resumeDeclared: true,
        pid: 4242,
        processStartTimeMs: 2_000,
      });
      const { code, data, stderr, store } = await invokeCoordinator({
        root,
        starter,
        sessionFacts,
        config: weekdayPeakConfig,
        clock: moving.clock,
        sessionPeakDelay: moving.sessionPeakDelay,
      });
      expect(code, stderr).toBe(0);
      expect(moving.waits).toEqual([]);
      expect(invocations).toHaveLength(0);
      expect((data?.decision as { kind?: string } | undefined)?.kind).toBe("join-live");
      expect(queueParksOf(store)).toEqual([]);
    } finally {
      removeRoot(root);
    }
  });

  test("the delivered claude-code resume is a declared capability gap, not a coordinator fake", async () => {
    expect(CLAUDE_CAPABILITIES.supportedOperations).not.toContain("resume");
    const port = createClaudeSession({
      command: "claude",
      runner,
      buildEnvironment: () => ({ ok: true, value: {} }),
      classify: classifyHarnessEvidence,
      assembleLiveness: assembleHarnessLiveness,
      now: () => "1970-01-01T00:00:00.000Z",
    });
    const resumed = await port.resume({
      handle: {
        harnessKind: "claude-code",
        sessionId: "ses-claude-1",
        treeRoot: "GH-1",
        workItemRef: "GH-1",
      },
      prompt: "continue",
    });
    expect(resumed.ok).toBe(false);
    if (!resumed.ok) {
      expect(resumed.error.code).toBe("harness.capability.gap");
      expect(resumed.error.summary).toContain("resume");
    }
  });
});
