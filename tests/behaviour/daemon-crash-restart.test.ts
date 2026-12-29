/**
 * The post-crash restart family (the post-crash takeover cell of the extended
 * TC-DAEMON-030; GH-286 NF-1 contract conformance).
 *
 * A killed daemon leaves `daemon.lock` and its acquisition record behind. The
 * staleness evaluation stays the only liveness decision; once it classifies the
 * leftover lock as stale, the next start removes exactly the record it observed
 * (a compare-and-delete keyed on `lockToken`) and appends a `taken-over`
 * instance naming the dead holder. The hermetic cases reproduce the durable
 * residue of a crash over the composed command runtime with the recording
 * process port and the injected clock; the last case performs the actual
 * SIGKILL of a real `#!/usr/bin/env bun` child, is bounded, and reaps every
 * root in `finally`. No case invokes `runEntrypoint` (the selection surface is
 * TC-DAEMON-015's) and no case writes outside its temp root.
 */
import { describe, expect, test } from "bun:test";
import { chmodSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { connect } from "node:net";
import { dirname, join } from "node:path";
import {
  createNodeProcessPort,
  createUnixTransport,
} from "../../packages/adapters/src/daemon/index";
import { createDaemonCommandDefinition } from "../../packages/cli/src/commands/daemon";
import { createDaemonCommandRuntime } from "../../packages/cli/src/daemon-compose";
import {
  appendDaemonLane,
  claimQueueLease,
  declareQueueEntry,
  readDaemonHeartbeat,
  readDaemonInstance,
  readDaemonLanes,
  readQueueLeases,
} from "../../packages/core/src/app/index";
import type {
  ControlConnection,
  ControlFrame,
  ControlTransport,
  DaemonClockPort,
  DaemonInstanceRecord,
  DaemonLockPort,
} from "../../packages/core/src/contracts/index";
import {
  CONTROL_PROTOCOL_CURRENT,
  DAEMON_LANE_PAYLOAD_SCHEMA,
  LOCAL_CALLER_PRINCIPAL,
  STATE_SCHEMA_VERSION,
} from "../../packages/core/src/contracts/index";
import { createNodeStateEdge, createSingleStateStore } from "../../packages/core/src/state/index";
import {
  createMountHarness,
  createRecordingSupervisor,
  mountComposition,
  reentryEnvironmentFrom,
  stateDirectoryName,
} from "../fixtures/daemon/mount-harness";
import { acquireRealChildGate } from "../fixtures/daemon/real-child-gate";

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

const isFailure = (value: unknown): value is { error: { code: string; summary?: string } } =>
  typeof value === "object" && value !== null && "error" in value;

const isSuccess = (value: unknown): value is { data: Record<string, unknown> } =>
  typeof value === "object" && value !== null && "data" in value;

type Harness = ReturnType<typeof createMountHarness>;

/**
 * Production mints a fresh token per use (a UUID). The fixture's default keeps
 * one counter per composition, so a second composition would replay the same
 * `instance-*`/`lock-*` names; this counter is shared across compositions so a
 * restarted process never reuses the crash victim's identity.
 */
let tokenOrdinal = 0;
const freshTokens = (): Record<string, () => string> => {
  const next = (prefix: string) => () => {
    tokenOrdinal += 1;
    return `${prefix}-${tokenOrdinal}`;
  };
  return {
    newFenceToken: next("fence"),
    newLockToken: next("lock"),
    newInstanceId: next("instance"),
  };
};

/** One in-process start over the harness seams, with the composing pid injected. */
const startInProcess = async (harness: Harness, pid: number) =>
  invoke(createDaemonCommandRuntime(mountComposition(harness, { pid, ...freshTokens() })), [
    "start",
  ]);

/**
 * A racing lock port: the first `read` returns the record the caller observed
 * BEFORE the race, so both contenders classify the same proved-dead lock and
 * then meet at the real exclusive create. Every removal outcome is recorded, so
 * the case can show that a refused compare-and-delete never deleted the fresh
 * winner's lock.
 */
const createRacingLockPort = (
  inner: DaemonLockPort,
): {
  readonly port: DaemonLockPort;
  readonly removals: readonly { readonly ok: boolean; readonly code?: string }[];
} => {
  const observed = inner.read();
  const removals: { readonly ok: boolean; readonly code?: string }[] = [];
  let first = true;
  return {
    port: {
      read: () => {
        if (first) {
          first = false;
          return observed;
        }
        return inner.read();
      },
      acquire: inner.acquire,
      heartbeat: inner.heartbeat,
      remove: (lockToken) => {
        const outcome = inner.remove(lockToken);
        removals.push(outcome.ok ? { ok: true } : { ok: false, code: outcome.code });
        return outcome;
      },
    },
    removals,
  };
};

const lockFiles = (directory: string): readonly string[] =>
  readdirSync(directory).filter((name) => name === "daemon.lock");

describe("TC-DAEMON-030 a crashed daemon is restartable once the lock is proved dead", () => {
  test("after the staleness bound the next start acquires taken-over and names the dead holder", async () => {
    const harness = createMountHarness({ label: "crash-030" });
    try {
      const victim = await startInProcess(harness, 111);
      expect(isSuccess(victim)).toBe(true);
      const dead = readDaemonInstance(harness.store);
      expect(dead.ok).toBe(true);
      if (!dead.ok || dead.latest === undefined) return;
      expect(dead.latest.operation).toBe("acquired");
      const deadLock = harness.lock.read();
      expect(deadLock.state).toBe("held");
      if (deadLock.state !== "held") return;

      // The crash: nothing releases and nothing appends a terminal record — the
      // SIGKILL residue is exactly the lock plus the `acquired` instance. Only
      // elapsed time changes, and it crosses the bound.
      harness.clock.advance(harness.settings.lockStalenessMs + 1);

      const restarted = await startInProcess(harness, 222);
      expect(isFailure(restarted)).toBe(false);
      if (!isSuccess(restarted)) return;

      const reaped = readDaemonInstance(harness.store);
      expect(reaped.ok).toBe(true);
      if (!reaped.ok || reaped.latest === undefined) return;
      const latest = reaped.latest;
      expect(latest.operation).toBe("taken-over");
      expect(latest.instanceId).not.toBe(dead.latest.instanceId);
      expect(latest.pid).toBe(222);
      // The evidence names the instance and the token the evaluation proved dead.
      expect(latest.takeover?.previousInstanceId).toBe(dead.latest.instanceId);
      expect(latest.takeover?.previousLockToken).toBe(deadLock.record.lockToken);
      expect(latest.takeover?.lastHeartbeatAt).toBe(deadLock.record.heartbeatAt);
      expect(latest.takeover?.heartbeatAgeMs).toBe(harness.settings.lockStalenessMs + 1);
      expect(latest.takeover?.takenOverAt).toBe(harness.clock.nowIso());

      // Exactly one lock record, owned by the new holder.
      const held = harness.lock.read();
      expect(held.state).toBe("held");
      if (held.state === "held") expect(held.record.lockToken).toBe(latest.lockToken);
      expect(lockFiles(harness.stateDirectory)).toEqual(["daemon.lock"]);
      // Two instance records: the crash victim and the one takeover.
      expect(reaped.records.map((record) => record.operation)).toEqual(["acquired", "taken-over"]);

      // The receipt names the new holder, never the crash victim.
      const receipt = restarted.data as { instance: { instanceId: string; pid: number } };
      expect(receipt.instance.pid).toBe(222);
      expect(receipt.instance.instanceId).toBe(latest.instanceId);
      expect(JSON.stringify(receipt)).not.toContain(`"pid":111`);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("a restart parks an identified lane it cannot census or vouch for and preserves its execution identity", async () => {
    const harness = createMountHarness({ label: "gh417-park-restart" });
    try {
      const seeded = appendDaemonLane(harness.store, "seed-gh417-lane", {
        schema: DAEMON_LANE_PAYLOAD_SCHEMA,
        ref: "GH-417",
        state: "delivering",
        sessionId: "session-gh417",
        processId: process.pid,
        spawnOrdinal: 1,
        recordedAt: harness.clock.nowIso(),
        executionIdentity: {
          launchToken: "launch-GH-417",
          processGroupId: process.pid,
          leaderProcessStartMs: 1,
          root: harness.stateDirectory,
        },
      });
      expect(seeded.ok).toBe(true);
      const started = await startInProcess(harness, 333);
      expect(isSuccess(started)).toBe(true);
      const lanes = readDaemonLanes(harness.store);
      expect(lanes.ok).toBe(true);
      if (!lanes.ok) return;
      expect(lanes.latest).toMatchObject({
        ref: "GH-417",
        state: "parked",
        executionIdentity: {
          launchToken: "launch-GH-417",
          processGroupId: process.pid,
          leaderProcessStartMs: 1,
          root: harness.stateDirectory,
        },
      });
      expect(JSON.stringify(lanes.latest)).not.toContain('"state":"failed"');
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("the composed daemon reconciles a parked lane with the installed service manager's report that the unit process is gone and releases capacity with service-manager-report evidence", async () => {
    const harness = createMountHarness({ label: "gh417-service-manager-report" });
    try {
      const repo = "github.com/acme/service-manager";
      const nowMs = harness.clock.nowMs();
      for (const ref of ["GH-417", "GH-418"]) {
        expect(
          declareQueueEntry(harness.store, {
            ref,
            repository: repo,
            repositoryRoot: "/work/widgets",
            priority: 1,
            recordedAt: harness.clock.nowIso(),
            fenceToken: `seed-entry-${ref}`,
          }).ok,
        ).toBe(true);
      }
      expect(
        appendDaemonLane(harness.store, "seed-gh417-sm", {
          schema: DAEMON_LANE_PAYLOAD_SCHEMA,
          ref: "GH-417",
          state: "parked",
          processId: 4400,
          spawnOrdinal: 1,
          recordedAt: harness.clock.nowIso(),
          executionIdentity: {
            launchToken: "launch-GH-417-sm",
            processGroupId: 7200,
            leaderProcessStartMs: 8_000,
            root: harness.stateDirectory,
          },
        }).ok,
      ).toBe(true);
      expect(
        claimQueueLease(harness.store, {
          ref: "GH-417",
          holder: "dispatch",
          runner: "dispatch",
          weightClass: "standard",
          nowIso: harness.clock.nowIso(),
          nowMs,
          fenceToken: "claim-gh417-sm",
          noRenewal: true,
          lane: { maxConcurrentLanes: 1, minPaidBalancePerLane: 0 },
        }).ok,
      ).toBe(true);
      const supervisor = createRecordingSupervisor({ installed: true });
      const port = {
        ...supervisor.port,
        reportProcessGone: () => ({
          ok: true as const,
          gone: true,
          detail: "unit-inactive:main-pid-0",
        }),
      };
      const started = await invoke(
        createDaemonCommandRuntime(
          mountComposition(harness, {
            pid: 333,
            supervisor: port,
            ...freshTokens(),
          }),
        ),
        ["start"],
      );
      expect(isSuccess(started)).toBe(true);
      const lanes = readDaemonLanes(harness.store);
      expect(lanes.ok).toBe(true);
      if (lanes.ok) {
        const latest = lanes.records.filter((lane) => lane.ref === "GH-417").at(-1);
        expect(latest?.state).toBe("failed");
        expect(latest?.executionIdentity?.launchToken).toBe("launch-GH-417-sm");
      }
      const leases = readQueueLeases(harness.store);
      expect(leases.ok).toBe(true);
      if (leases.ok) {
        const latest = leases.records.filter((record) => record.ref === "GH-417").at(-1);
        expect(latest?.operation).toBe("released");
        expect(latest?.releaseEvidence?.[0]?.kind).toBe("service-manager-report");
      }
      const admitted = claimQueueLease(harness.store, {
        ref: "GH-418",
        holder: "dispatch",
        runner: "dispatch",
        weightClass: "standard",
        nowIso: harness.clock.nowIso(),
        nowMs,
        fenceToken: "claim-gh418-after-sm",
        noRenewal: true,
        lane: { maxConcurrentLanes: 1, minPaidBalancePerLane: 0 },
      });
      expect(admitted.ok).toBe(true);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("inside the bound the same sequence still refuses daemon.already-running and appends nothing", async () => {
    const harness = createMountHarness({ label: "crash-030-bound" });
    try {
      const victim = await startInProcess(harness, 111);
      expect(isSuccess(victim)).toBe(true);
      const dead = readDaemonInstance(harness.store);
      expect(dead.ok).toBe(true);
      if (!dead.ok || dead.latest === undefined) return;
      const deadLock = harness.lock.read();
      expect(deadLock.state).toBe("held");
      if (deadLock.state !== "held") return;

      harness.clock.advance(harness.settings.lockStalenessMs - 1);

      const refused = await startInProcess(harness, 222);
      expect(isFailure(refused)).toBe(true);
      if (!isFailure(refused)) return;
      expect(refused.error.code).toBe("daemon.already-running");
      // The delivered refusal names the holder, its process, and the heartbeat age.
      expect(refused.error.summary ?? "").toContain(`instance=${dead.latest.instanceId}`);
      expect(refused.error.summary ?? "").toContain("pid=111");
      expect(refused.error.summary ?? "").toContain(
        `heartbeat_age_ms=${harness.settings.lockStalenessMs - 1}`,
      );

      // Zero appends and the dead lock left in place: the refusal deleted nothing.
      const after = readDaemonInstance(harness.store);
      expect(after.ok).toBe(true);
      if (after.ok) {
        expect(after.records).toHaveLength(dead.records.length);
        expect(after.latest?.instanceId).toBe(dead.latest.instanceId);
      }
      const stillHeld = harness.lock.read();
      expect(stillHeld.state).toBe("held");
      if (stillHeld.state === "held") {
        expect(stillHeld.record.lockToken).toBe(deadLock.record.lockToken);
      }
      expect(lockFiles(harness.stateDirectory)).toEqual(["daemon.lock"]);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("two concurrent starters against one proved-dead lock admit exactly one winner", async () => {
    const harness = createMountHarness({ label: "crash-030-race" });
    try {
      const victim = await startInProcess(harness, 111);
      expect(isSuccess(victim)).toBe(true);
      const dead = readDaemonInstance(harness.store);
      expect(dead.ok).toBe(true);
      if (!dead.ok || dead.latest === undefined) return;
      const deadLock = harness.lock.read();
      expect(deadLock.state).toBe("held");
      if (deadLock.state !== "held") return;
      harness.clock.advance(harness.settings.lockStalenessMs + 1);

      // Both contenders observe the same proved-dead record, then race the one
      // real exclusive create.
      const left = createRacingLockPort(harness.lock);
      const right = createRacingLockPort(harness.lock);
      const leftRuntime = createDaemonCommandRuntime(
        mountComposition(harness, { lock: left.port, pid: 222, ...freshTokens() }),
      );
      const rightRuntime = createDaemonCommandRuntime(
        mountComposition(harness, { lock: right.port, pid: 333, ...freshTokens() }),
      );
      const outcomes = await Promise.all([
        invoke(leftRuntime, ["start"]),
        invoke(rightRuntime, ["start"]),
      ]);

      const winners = outcomes.filter((outcome) => isSuccess(outcome));
      const losers = outcomes.filter((outcome) => isFailure(outcome));
      expect(winners).toHaveLength(1);
      expect(losers).toHaveLength(1);
      const loser = losers[0];
      if (loser !== undefined && isFailure(loser)) {
        expect(loser.error.code).toBe("daemon.already-running");
        // The loser's removal was refused (the winner's token differs) and its
        // exclusive create answered the delivered busy mapping: the summary is
        // the lock path, never a fabricated refusal.
        expect(loser.error.summary ?? "").toContain("daemon.lock");
      }

      // Exactly one new acquisition beside the victim, and the winner's lock intact.
      const after = readDaemonInstance(harness.store);
      expect(after.ok).toBe(true);
      if (!after.ok || after.latest === undefined) return;
      expect(after.records).toHaveLength(2);
      expect(after.latest.operation).toBe("taken-over");
      expect([222, 333]).toContain(after.latest.pid);
      const held = harness.lock.read();
      expect(held.state).toBe("held");
      if (held.state === "held") expect(held.record.lockToken).toBe(after.latest.lockToken);

      // One compare-and-delete succeeded; the other was refused with the
      // delivered busy identity, so a fresh lock was never removed.
      const removals = [...left.removals, ...right.removals];
      expect(removals.filter((removal) => removal.ok)).toHaveLength(1);
      expect(
        removals.filter((removal) => !removal.ok && removal.code === "state.lock.busy"),
      ).toHaveLength(1);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("a compare-and-delete that cannot write surfaces its own identity, not a bare busy", async () => {
    const harness = createMountHarness({ label: "crash-030-remove" });
    try {
      const victim = await startInProcess(harness, 111);
      expect(isSuccess(victim)).toBe(true);
      const before = readDaemonInstance(harness.store);
      expect(before.ok).toBe(true);
      if (!before.ok || before.latest === undefined) return;
      const deadLock = harness.lock.read();
      expect(deadLock.state).toBe("held");
      if (deadLock.state !== "held") return;
      harness.clock.advance(harness.settings.lockStalenessMs + 1);

      // The proved-dead record is observed, but the removal cannot be written.
      // The failure must keep its own identity: mapping it to
      // `daemon.already-running` would report a live holder that does not exist.
      const unwritable: DaemonLockPort = {
        read: harness.lock.read,
        acquire: harness.lock.acquire,
        heartbeat: harness.lock.heartbeat,
        remove: () => ({
          ok: false as const,
          code: "state.write.failed",
          path: `${harness.stateDirectory}/daemon.lock`,
        }),
      };
      const restarted = await invoke(
        createDaemonCommandRuntime(
          mountComposition(harness, { lock: unwritable, pid: 222, ...freshTokens() }),
        ),
        ["start"],
      );
      expect(isFailure(restarted)).toBe(true);
      if (!isFailure(restarted)) return;
      expect(restarted.error.code).toBe("state.write.failed");
      expect(restarted.error.summary ?? "").toContain("daemon.lock");
      expect(restarted.error.code).not.toBe("daemon.already-running");

      // Nothing was acquired: one record, the victim's lock in place.
      const after = readDaemonInstance(harness.store);
      if (after.ok) expect(after.records).toHaveLength(before.records.length);
      const stillHeld = harness.lock.read();
      expect(stillHeld.state).toBe("held");
      if (stillHeld.state === "held") {
        expect(stillHeld.record.lockToken).toBe(deadLock.record.lockToken);
      }
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

/**
 * The real child: the composed runtime over the real process port, the real
 * clock, and the real state directory the spawn environment binds. It starts,
 * runs the resident loop, and releases only on a delivered signal — the crash
 * case kills it before any of that.
 */
const childScript = (repoRoot: string, bindingName: string): string => `#!/usr/bin/env bun
import { createDaemonCommandRuntime } from ${JSON.stringify(`${repoRoot}/packages/cli/src/daemon-compose.ts`)};
import {
  createDaemonLockPort,
  createNodeStateEdge,
  createSingleStateStore,
} from ${JSON.stringify(`${repoRoot}/packages/core/src/state/index.ts`)};
import { resolveDaemonSettings } from ${JSON.stringify(`${repoRoot}/packages/core/src/config/index.ts`)};
import { STATE_SCHEMA_VERSION } from ${JSON.stringify(`${repoRoot}/packages/core/src/contracts/index.ts`)};

const binding = ${JSON.stringify(bindingName)};
const stateDirectory = process.env[binding] ?? "";
const settings = resolveDaemonSettings(
  { daemon: { "lock-staleness": 1500 } },
  {},
  { stateDirectory },
);
if (!settings.ok) process.exit(3);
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
const runtime = createDaemonCommandRuntime({
  store,
  lock: createDaemonLockPort(createNodeStateEdge(), stateDirectory),
  settings: settings.value,
  restartBound: 3,
  stateDirectory,
  unit: "example-product-daemon.service",
  binary: process.argv[1] ?? "",
  environmentName: binding,
  pid: process.pid,
  newFenceToken: () => crypto.randomUUID(),
  newLockToken: () => crypto.randomUUID(),
  newInstanceId: () => crypto.randomUUID(),
});
const started = await runtime.start({ foreground: true });
if ("error" in started) process.exit(2);
const running = runtime.loop?.() ?? Promise.resolve();
const mode = await new Promise((resolve) => {
  process.once("SIGTERM", () => resolve("drain"));
  process.once("SIGINT", () => resolve("immediate"));
});
await runtime.stop({ mode });
await running;
process.exit(0);
`;

describe("TC-DAEMON-030 post-crash takeover with one real killed child", () => {
  test("a SIGKILLed foreground daemon is restarted by the next real child as taken-over", async () => {
    const repoRoot = process.cwd();
    // Serialize the real-child work across files: the sibling re-entry suite
    // spawns its own real child, and the two must not compete for the short
    // configured bound (NF3-4). The product readiness window is never widened.
    const gate = await acquireRealChildGate("daemon-crash-restart");
    const harness = createMountHarness({
      label: "crash-real",
      // The short configured bound keeps the real wait at 1.5 s, not 30 s.
      values: { daemon: { "lock-staleness": 1500 } },
    });
    const processPort = createNodeProcessPort();
    const live: number[] = [];
    try {
      expect(harness.settings.lockStalenessMs).toBe(1500);
      const bunDirectory = dirname(process.execPath);
      const entry = join(harness.stateDirectory, "entry.ts");
      mkdirSync(harness.stateDirectory, { recursive: true, mode: 0o700 });
      writeFileSync(entry, childScript(repoRoot, stateDirectoryName(harness.brand)));
      chmodSync(entry, 0o755);
      const environment = {
        ...harness.environment,
        PATH: `${bunDirectory}:/usr/bin:/bin`,
        HOME: harness.home,
      };

      // The real child is spawned through the real process port over the
      // declared re-entry environment, and every wait below is bounded on the
      // child's OWN durable record — never on the delivered detached readiness
      // window, so a loaded machine cannot turn this into a flake.
      const spawnChild = (): number => {
        const spawned = processPort.spawnDetached({
          entry,
          args: ["daemon", "start", "--foreground"],
          environment: {
            ...reentryEnvironmentFrom(environment),
            [stateDirectoryName(harness.brand)]: harness.stateDirectory,
          },
        });
        if (spawned.pid === undefined) throw new Error("the fixture child did not spawn");
        live.push(spawned.pid);
        return spawned.pid;
      };
      const awaitInstance = async (
        predicate: (latest: DaemonInstanceRecord) => boolean,
      ): Promise<DaemonInstanceRecord> => {
        // A bounded durable poll of the child's OWN record (15 s at 50 ms), not
        // the delivered detached readiness window: a machine under load may take
        // longer than 1 s to boot a bun child, and the assertion is about the
        // record the child eventually writes, not about product latency.
        for (let attempt = 0; attempt < 300; attempt += 1) {
          const read = readDaemonInstance(harness.store);
          if (read.ok && read.latest !== undefined && predicate(read.latest)) return read.latest;
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
        throw new Error("the fixture child never recorded the expected instance");
      };

      const victimPid = spawnChild();
      expect(Number.isInteger(victimPid) && victimPid > 0).toBe(true);
      const victim = await awaitInstance(
        (latest) => latest.pid === victimPid && latest.operation === "acquired",
      );
      // The acquisition record is appended before the start's initial heartbeat,
      // so observing it does not yet mean the store is quiet. Wait for that
      // heartbeat to land and for the store's write fence to be released: a
      // SIGKILL in the middle of that append leaves a held fence or an
      // unhardened ledger — delivered store artifacts outside this change (NG-1)
      // — and the next child then fails for a reason AC-F2-11 does not claim.
      for (let attempt = 0; attempt < 200; attempt += 1) {
        const beat = readDaemonHeartbeat(harness.store);
        if (beat.ok && beat.latest !== undefined) break;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      for (let attempt = 0; attempt < 200 && harness.store.fenceStatus().held; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      expect(harness.store.fenceStatus().held).toBe(false);
      const victimLock = harness.lock.read();
      expect(victimLock.state).toBe("held");
      if (victimLock.state !== "held") return;
      expect(victimLock.record.instanceId).toBe(victim.instanceId);

      // The real crash: SIGKILL leaves the lock and the acquisition in place.
      expect(processPort.signal(victimPid, "SIGKILL").ok).toBe(true);
      for (let attempt = 0; attempt < 100 && processPort.isAlive(victimPid); attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      expect(processPort.isAlive(victimPid)).toBe(false);
      // Bounded wait past the configured bound, so the leftover lock is stale.
      await new Promise((resolve) => setTimeout(resolve, 1700));

      // A SIGKILL can still land while a writer holds the store's write fence
      // (`fence.default.lock`). That is a delivered state-store artifact whose
      // semantics are out of scope here (NG-1); its stale bound is 30 s, so a
      // fence left mid-append would fail the next child's instance append for up
      // to that bound. The wait above for the start's initial heartbeat and its
      // fence release makes the kill quiescent; this recovery is the belt to
      // that brace and goes through the delivered `recoverFence` path — the same
      // one the coordinator uses — with the store's staleness bound shortened for
      // the fixture, so the takeover under test stays the daemon lock's
      // (AC-F2-11).
      const fenceStore = createSingleStateStore(
        {
          level: "local",
          workspaceId: "default",
          fenceNamespace: "cli",
          schemaVersion: STATE_SCHEMA_VERSION,
          stateDirectory: harness.stateDirectory,
        },
        { driver: "jsonl", edge: createNodeStateEdge(), staleFenceMs: 1000 },
      );
      if (fenceStore.fenceStatus().held) {
        const recovered = fenceStore.recoverFence("fixture-crash-recovery");
        expect(recovered.ok).toBe(true);
      }

      const successorPid = spawnChild();
      expect(successorPid).not.toBe(victimPid);
      const successor = await awaitInstance(
        (latest) => latest.pid === successorPid && latest.operation === "taken-over",
      );
      expect(successor.instanceId).not.toBe(victim.instanceId);
      expect(successor.takeover?.previousInstanceId).toBe(victim.instanceId);
      expect(successor.takeover?.previousLockToken).toBe(victimLock.record.lockToken);
      expect(successor.takeover?.lastHeartbeatAt).toBe(victimLock.record.heartbeatAt);
      expect(successor.takeover?.heartbeatAgeMs).toBeGreaterThanOrEqual(1500);
      expect(lockFiles(harness.stateDirectory)).toEqual(["daemon.lock"]);
      const held = harness.lock.read();
      expect(held.state).toBe("held");
      if (held.state === "held") expect(held.record.lockToken).toBe(successor.lockToken);
    } finally {
      // Only a positive pid is ever signalled; every root is reaped.
      for (const pid of live) {
        if (Number.isInteger(pid) && pid > 0 && processPort.isAlive(pid)) {
          processPort.signal(pid, "SIGKILL");
        }
      }
      harness.dispose();
      gate.release();
    }
  }, 60_000);
});

const waitUntil = async (predicate: () => boolean, label: string): Promise<void> => {
  for (let attempt = 0; attempt < 400; attempt += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error(`timed out waiting for ${label}`);
};

const statusRequestLine = (id: string): string =>
  `${JSON.stringify({
    v: CONTROL_PROTOCOL_CURRENT,
    kind: "request",
    type: "status",
    id,
    payload: {},
    callerPrincipal: LOCAL_CALLER_PRINCIPAL,
  })}\n`;

const rawClient = async (socketPath: string) => {
  const socket = connect(socketPath);
  await new Promise<void>((resolve, reject) => {
    socket.once("connect", () => resolve());
    socket.once("error", reject);
  });
  const frames: ControlFrame[] = [];
  let buffer = "";
  socket.on("data", (chunk) => {
    buffer += chunk.toString();
    for (;;) {
      const newline = buffer.indexOf("\n");
      if (newline < 0) break;
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (line.length > 0) frames.push(JSON.parse(line) as ControlFrame);
    }
  });
  socket.on("error", () => undefined);
  return { socket, frames };
};

describe("GH-579 a control client disconnect never ends the composed daemon", () => {
  test("a destroyed client and failed server write leave the daemon serving and log one bounded line", async () => {
    const harness = createMountHarness({ label: "gh579-disconnect" });
    const sockets: ReturnType<typeof connect>[] = [];
    let runtime: ReturnType<typeof createDaemonCommandRuntime> | undefined;
    try {
      mkdirSync(harness.stateDirectory, { recursive: true, mode: 0o700 });
      chmodSync(harness.stateDirectory, 0o700);
      const socketPath = harness.settings.socketPath;
      const realTransport = createUnixTransport({
        stateDirectory: harness.stateDirectory,
        socketPath,
        lockOwned: () => harness.lock.read().state === "held",
      });
      let accepted: ControlConnection | undefined;
      const transport: ControlTransport = {
        connect: realTransport.connect,
        listen: (onConnection) =>
          realTransport.listen((connection) => {
            accepted = connection;
            onConnection(connection);
          }),
      };
      const clock: DaemonClockPort = {
        nowMs: () => harness.clock.nowMs(),
        nowIso: () => harness.clock.nowIso(),
        sleep: (ms) =>
          new Promise<void>((resolve) => {
            const timer = setTimeout(resolve, ms);
            const unref = (timer as { readonly unref?: () => void }).unref;
            if (typeof unref === "function") unref.call(timer);
          }),
      };
      const logLines: string[] = [];
      runtime = createDaemonCommandRuntime(
        mountComposition(harness, {
          pid: 555,
          clock,
          transport,
          socketPath,
          logLine: (line: string) => logLines.push(line),
          ...freshTokens(),
        }),
      );
      const started = await invoke(runtime, ["start", "--foreground"]);
      expect(isSuccess(started)).toBe(true);
      if (!isSuccess(started)) return;
      const instance = readDaemonInstance(harness.store);
      expect(instance.ok).toBe(true);
      if (!instance.ok || instance.latest === undefined) return;
      const expectedInstanceId = instance.latest.instanceId;

      const first = await rawClient(socketPath);
      sockets.push(first.socket);
      await waitUntil(() => accepted !== undefined, "the accepted control connection");
      const firstConnection = accepted;
      if (firstConnection === undefined) return;
      const closedId = firstConnection.id;

      first.socket.destroy();
      firstConnection.write(statusRequestLine("stale"));
      await waitUntil(
        () => logLines.some((line) => line.includes("control connection closed")),
        "the closed-connection log line",
      );
      expect(logLines).toHaveLength(1);
      const line = logLines[0] ?? "";
      expect(line).toBe(`daemon: control connection closed id=${closedId}`);
      expect(line).not.toContain("EPIPE");
      expect(line.toLowerCase()).not.toContain("error");
      expect(line).not.toContain(harness.stateDirectory);
      expect(line).not.toContain(harness.root);

      const second = await rawClient(socketPath);
      sockets.push(second.socket);
      second.socket.write(statusRequestLine("next"));
      await waitUntil(() => second.frames.length > 0, "the next connection response");
      expect(second.frames[0]).toMatchObject({ kind: "response", id: "next" });

      const status = await invoke(runtime, ["status"]);
      expect(isFailure(status)).toBe(false);
      if (isFailure(status) || !isSuccess(status)) return;
      const data = status.data as {
        readonly instance: { readonly instanceId: string } | null;
        readonly socket: { readonly reachable: boolean };
      };
      expect(data.instance).not.toBeNull();
      expect(data.instance?.instanceId).toBe(expectedInstanceId);
      expect(data.socket.reachable).toBe(true);
      expect(logLines).toHaveLength(1);
    } finally {
      for (const socket of sockets) socket.destroy();
      if (runtime !== undefined) {
        await invoke(runtime, ["stop", "--mode", "immediate"]);
      }
      harness.dispose();
    }
  }, 30_000);
});
