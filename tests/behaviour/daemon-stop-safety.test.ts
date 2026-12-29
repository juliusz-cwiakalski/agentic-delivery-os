/**
 * The fail-closed cross-process stop (TC-DAEMON-036, 091, 092; GH-417 TC-04).
 *
 * Every case reads the durable record through a second handle and asserts the
 * process-port signal counter, not an exit code alone: the claim is "zero
 * signals for an unaddressable record, exactly one for an addressable one".
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createDaemonCommandDefinition } from "../../packages/cli/src/commands/daemon";
import { createDaemonCommandRuntime } from "../../packages/cli/src/daemon-compose";
import {
  claimQueueLease,
  declareQueueEntry,
  readActiveLeases,
  readDaemonInstance,
  readDaemonLanes,
  readQueueLeases,
} from "../../packages/core/src/app/index";
import {
  createMountHarness,
  type MountHarness,
  mountComposition,
  openMountStore,
} from "../fixtures/daemon/mount-harness";
import { appendInstance, appendLane, MOUNT_NOW, scopeOf } from "../fixtures/daemon/mount-states";

const invoke = async (
  runtime: ReturnType<typeof createDaemonCommandRuntime>,
  argv: readonly string[],
) => {
  const definition = createDaemonCommandDefinition(runtime);
  const [subcommand, ...rest] = argv;
  const flags: Record<string, string | boolean> = {};
  const positionals: string[] = subcommand === undefined ? [] : [subcommand];
  for (let index = 0; index < rest.length; index += 1) {
    const token = rest[index] as string;
    if (token === "--mode") {
      flags["--mode"] = rest[index + 1] as string;
      index += 1;
      continue;
    }
    flags[token] = true;
  }
  return definition.handler({ positionals, flags, global: {} } as never);
};

const humanText = (
  runtime: ReturnType<typeof createDaemonCommandRuntime>,
  data: unknown,
): string => {
  const definition = createDaemonCommandDefinition(runtime);
  return typeof definition.humanText === "function" ? definition.humanText(data) : "";
};

const isFailure = (value: unknown): value is { error: { code: string; summary?: string } } =>
  typeof value === "object" && value !== null && "error" in value;

type StopData = {
  readonly result: string;
  readonly instance: { readonly instanceId: string; readonly pid: number } | null;
  readonly detachedLanes: readonly string[];
};

const stopDataOf = (value: unknown): StopData => (value as { readonly data: StopData }).data;

/** A clock whose first sleep performs the stopped daemon's own durable writes. */
const releasingClock = (harness: MountHarness, release: () => void) => {
  let released = false;
  return {
    ...harness.clock,
    sleep: async (ms: number): Promise<void> => {
      await harness.clock.sleep(ms);
      if (released) return;
      released = true;
      release();
    },
  };
};

const appendDrainRelease = (
  harness: MountHarness,
  options: { readonly laneRef?: string } = {},
): void => {
  appendInstance(harness.store, {
    operation: "released",
    releaseReason: "drain",
    recordedAt: "2026-11-11T10:00:30Z",
    heartbeatAt: "2026-11-11T10:00:30Z",
  });
  if (options.laneRef === undefined) return;
  appendLane(harness.store, {
    ref: options.laneRef,
    state: "detached",
    detachedAt: "2026-11-11T10:00:30Z",
    recordedAt: "2026-11-11T10:00:30Z",
  });
};

describe("TC-DAEMON-036 a second process drains the resident daemon", () => {
  test("waits for the release and detached lane, reports it, renders the refs, then status lists it and a further stop is a noop", async () => {
    const harness = createMountHarness({ label: "stop-036" });
    try {
      appendInstance(harness.store, { pid: 4321, scope: scopeOf(harness.stateDirectory) });
      appendLane(harness.store, { ref: "GH-286", state: "delivering", spawnOrdinal: 1 });

      const fresh = openMountStore(harness.stateDirectory);
      const clock = releasingClock(harness, () =>
        appendDrainRelease(harness, { laneRef: "GH-286" }),
      );
      const runtime = createDaemonCommandRuntime(
        mountComposition(harness, { store: fresh, clock }),
      );
      const result = await invoke(runtime, ["stop", "--mode", "drain"]);
      expect(isFailure(result)).toBe(false);
      if (isFailure(result)) return;
      const data = stopDataOf(result);
      expect(data.result).toBe("draining");
      expect(data.instance?.pid).toBe(4321);
      expect(data.detachedLanes).toEqual(["GH-286"]);
      expect(harness.processPort.signals).toEqual([{ pid: 4321, signal: "SIGTERM" }]);

      const rendered = humanText(runtime, data);
      expect(rendered).toContain("detached_lanes=1");
      expect(rendered).toContain("GH-286");

      const after = (readDaemonInstance(fresh) as { latest?: { operation?: string } }).latest;
      expect(after?.operation).toBe("released");
      const lanes = readDaemonLanes(fresh);
      expect(lanes.ok).toBe(true);
      if (lanes.ok) {
        expect(lanes.records.filter((lane) => lane.state === "detached")).toHaveLength(1);
      }

      const status = await invoke(runtime, ["status"]);
      expect(isFailure(status)).toBe(false);
      if (!isFailure(status)) {
        const renderedStatus = humanText(runtime, (status as { data: unknown }).data);
        expect(renderedStatus).toContain("lane=GH-286:detached");
      }

      // A released instance makes a further stop a noop with zero new signals.
      const signalsBefore = harness.processPort.signals.length;
      const stoppedAgain = await invoke(runtime, ["stop"]);
      expect(isFailure(stoppedAgain)).toBe(false);
      if (!isFailure(stoppedAgain)) {
        expect(stopDataOf(stoppedAgain).result).toBe("noop");
      }
      expect(harness.processPort.signals).toHaveLength(signalsBefore);
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

describe("GH-417 TC-04 cross-process and in-process detached-lane reporting", () => {
  test("an in-process drain stop returns the same detachedLanes shape and status lists the detached lane", async () => {
    const harness = createMountHarness({ label: "stop-417-inprocess" });
    try {
      const runtime = createDaemonCommandRuntime(mountComposition(harness));
      const started = await invoke(runtime, ["start"]);
      expect(isFailure(started)).toBe(false);
      appendLane(harness.store, { ref: "GH-417", state: "delivering", spawnOrdinal: 1 });

      const stopped = await invoke(runtime, ["stop", "--mode", "drain"]);
      expect(isFailure(stopped)).toBe(false);
      if (isFailure(stopped)) return;
      const data = stopDataOf(stopped);
      expect(data.result).toBe("draining");
      expect(data.detachedLanes).toEqual(["GH-417"]);
      const rendered = humanText(runtime, data);
      expect(rendered).toContain("detached_lanes=1");
      expect(rendered).toContain("GH-417");

      const reader = createDaemonCommandRuntime(
        mountComposition(harness, { store: openMountStore(harness.stateDirectory) }),
      );
      const status = await invoke(reader, ["status"]);
      expect(isFailure(status)).toBe(false);
      if (!isFailure(status)) {
        const renderedStatus = humanText(reader, (status as { data: unknown }).data);
        expect(renderedStatus).toContain("lane=GH-417:detached");
      }
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("a timeout fails typed, names the missing release, adds no lane signal and leaves capacity unchanged", async () => {
    const harness = createMountHarness({ label: "stop-417-timeout" });
    try {
      const repository = "github.com/acme/widgets";
      const declared = declareQueueEntry(harness.store, {
        ref: "GH-286",
        repository,
        repositoryRoot: "/work/widgets",
        priority: 1,
        recordedAt: MOUNT_NOW,
        fenceToken: "seed-queue-GH-286",
      });
      expect(declared.ok).toBe(true);
      const claimed = claimQueueLease(harness.store, {
        ref: "GH-286",
        holder: "dispatch",
        runner: "dispatch",
        weightClass: "standard",
        nowIso: MOUNT_NOW,
        nowMs: Date.parse(MOUNT_NOW),
        fenceToken: "claim-GH-286",
        noRenewal: true,
        lane: { maxConcurrentLanes: 1, minPaidBalancePerLane: 0 },
      });
      expect(claimed.ok).toBe(true);
      appendInstance(harness.store, { pid: 4321, scope: scopeOf(harness.stateDirectory) });
      appendLane(harness.store, { ref: "GH-286", state: "delivering", spawnOrdinal: 1 });
      const leaseCountBefore = (() => {
        const read = readQueueLeases(harness.store);
        return read.ok ? read.records.length : -1;
      })();

      const fresh = openMountStore(harness.stateDirectory);
      const runtime = createDaemonCommandRuntime(mountComposition(harness, { store: fresh }));
      const result = await invoke(runtime, ["stop", "--mode", "drain"]);
      expect(isFailure(result)).toBe(true);
      if (isFailure(result)) {
        expect(result.error.code).toBe("daemon.state-recovery-failed");
        expect(result.error.summary ?? "").toContain("missing-release");
      }
      // Exactly the one daemon signal: no lane or extra process was signalled.
      expect(harness.processPort.signals).toEqual([{ pid: 4321, signal: "SIGTERM" }]);
      const lanes = readDaemonLanes(fresh);
      expect(lanes.ok).toBe(true);
      if (lanes.ok) {
        expect(lanes.records.filter((lane) => lane.state === "detached")).toHaveLength(0);
        expect(lanes.latest?.state).toBe("delivering");
      }
      const active = readActiveLeases(fresh, Date.parse(MOUNT_NOW));
      expect(active.ok).toBe(true);
      if (active.ok) expect(active.active).toHaveLength(1);
      const leasesAfter = readQueueLeases(fresh);
      expect(leasesAfter.ok).toBe(true);
      if (leasesAfter.ok) expect(leasesAfter.records).toHaveLength(leaseCountBefore);
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

describe("TC-DAEMON-091 a non-positive recorded pid refuses the stop", () => {
  const invalidPids = [0, -1, -4321, 12.5] as const;

  test("zero signal calls over eight invocations across both modes", async () => {
    const harness = createMountHarness({ label: "stop-091" });
    try {
      for (const pid of invalidPids) {
        appendInstance(harness.store, { pid, scope: scopeOf(harness.stateDirectory) });
      }
      const runtime = createDaemonCommandRuntime(mountComposition(harness));
      let calls = 0;
      for (const pid of invalidPids) {
        // Each fixture is the latest record for its own invocation.
        appendInstance(harness.store, { pid, scope: scopeOf(harness.stateDirectory) });
        for (const mode of ["drain", "immediate"] as const) {
          const result = await invoke(runtime, ["stop", "--mode", mode]);
          calls += 1;
          expect(isFailure(result)).toBe(true);
          if (isFailure(result)) {
            expect(result.error.code).toBe("daemon.state-recovery-failed");
          }
        }
      }
      expect(calls).toBe(8);
      expect(harness.processPort.signals).toHaveLength(0);
      // No liveness probe is used as a substitute for the refusal.
      expect(harness.processPort.aliveChecks).toHaveLength(0);

      // The positive control: an addressable record is signalled exactly once
      // and waits for its own release evidence.
      appendInstance(harness.store, { pid: 4321, scope: scopeOf(harness.stateDirectory) });
      const positiveRuntime = createDaemonCommandRuntime(
        mountComposition(harness, {
          clock: releasingClock(harness, () => appendDrainRelease(harness)),
        }),
      );
      const signalled = await invoke(positiveRuntime, ["stop", "--mode", "drain"]);
      expect(isFailure(signalled)).toBe(false);
      expect(harness.processPort.signals).toEqual([{ pid: 4321, signal: "SIGTERM" }]);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("no name or pattern kill exists on the cross-process path", () => {
    const source = readFileSync(join(process.cwd(), "packages/cli/src/daemon-compose.ts"), "utf8");
    const stopBody = source.slice(source.indexOf("stop: async ({ mode })"));
    expect(stopBody).not.toContain("pkill");
    expect(stopBody).not.toContain("killall");
    expect(stopBody).not.toContain("SIGKILL");
    expect(stopBody).toContain("Number.isInteger");
  }, 30_000);
});

describe("TC-DAEMON-092 a positive pid receives the correct signal", () => {
  test("one signal of the right kind, that pid only, and a failed call is classified", async () => {
    const harness = createMountHarness({ label: "stop-092" });
    try {
      appendInstance(harness.store, { pid: 5150, scope: scopeOf(harness.stateDirectory) });
      const drainRuntime = createDaemonCommandRuntime(
        mountComposition(harness, {
          clock: releasingClock(harness, () => appendDrainRelease(harness)),
        }),
      );
      const drained = await invoke(drainRuntime, ["stop", "--mode", "drain"]);
      expect(isFailure(drained)).toBe(false);
      if (!isFailure(drained)) expect(stopDataOf(drained).detachedLanes).toEqual([]);
      expect(harness.processPort.signals).toEqual([{ pid: 5150, signal: "SIGTERM" }]);

      appendInstance(harness.store, { pid: 5150, scope: scopeOf(harness.stateDirectory) });
      const immediateRuntime = createDaemonCommandRuntime(
        mountComposition(harness, {
          clock: releasingClock(harness, () => {
            appendInstance(harness.store, {
              operation: "immediate-stop",
              releaseReason: "immediate",
              recordedAt: "2026-11-11T10:00:30Z",
              heartbeatAt: "2026-11-11T10:00:30Z",
            });
          }),
        }),
      );
      const immediate = await invoke(immediateRuntime, ["stop", "--mode", "immediate"]);
      expect(isFailure(immediate)).toBe(false);
      expect(harness.processPort.signals).toEqual([
        { pid: 5150, signal: "SIGTERM" },
        { pid: 5150, signal: "SIGINT" },
      ]);
      // Never `0`, never negative, never a negated group pid.
      for (const call of harness.processPort.signals) {
        expect(call.pid).toBeGreaterThan(0);
      }

      // A failed signal call is classified, not swallowed.
      appendInstance(harness.store, { pid: 5150, scope: scopeOf(harness.stateDirectory) });
      harness.processPort.setSignalResult(false, "process-gone");
      const failedRuntime = createDaemonCommandRuntime(mountComposition(harness));
      const failed = await invoke(failedRuntime, ["stop", "--mode", "drain"]);
      expect(isFailure(failed)).toBe(true);
      if (isFailure(failed)) expect(failed.error.code).toBe("daemon.state-recovery-failed");
    } finally {
      harness.dispose();
    }
  }, 30_000);
});
