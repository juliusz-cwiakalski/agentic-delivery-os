/**
 * TC-LIFE-001/002/006/007/008 — resident/foreground start at readiness, drain
 * and immediate stop without lane signals, and the state-first stop matrix.
 */
import { describe, expect, test } from "bun:test";
import { spawn } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { createNodeProcessPort } from "../../packages/adapters/src/daemon/index";
import { createNodeServiceEdge } from "../../packages/adapters/src/service/index";
import { buildTokenOf, injectedBuildIdentity } from "../../packages/cli/src/build-identity";
import type { StateServiceCommandRuntime } from "../../packages/cli/src/commands/state-service";
import {
  createDaemonCommandRuntime,
  type DaemonComposition,
} from "../../packages/cli/src/daemon-compose";
import {
  createProductionComposer,
  enumerateDaemonLandingPass,
} from "../../packages/cli/src/production";
import {
  createStateServiceRuntime,
  type StateServiceComposition,
} from "../../packages/cli/src/service-main";
import {
  appendDaemonHeartbeat,
  appendDaemonInstance,
  appendDaemonLane,
  createDaemonRuntime,
  readDaemonHeartbeat,
  readDaemonInstance,
  readDaemonLanes,
} from "../../packages/core/src/app/index";
import {
  renderStateServiceUnit,
  stateServiceUnitName,
} from "../../packages/core/src/app/state-service-supervisor";
import { resolveBrandIdentity } from "../../packages/core/src/branding";
import {
  DAEMON_HEARTBEAT_PAYLOAD_SCHEMA,
  DAEMON_INSTANCE_PAYLOAD_SCHEMA,
  DAEMON_LANE_PAYLOAD_SCHEMA,
  type DaemonClockPort,
  type DaemonProcessPort,
  type DaemonRecoveryPort,
  type DaemonSettings,
  type LaneExecutorPort,
  STATE_SCHEMA_VERSION,
  STATE_SERVICE_LOCK_NAME,
  type StateStoreIdentity,
  type StateStorePort,
} from "../../packages/core/src/contracts/index";
import { daemonScopeDigest } from "../../packages/core/src/domain/daemon-lock";
import { createDaemonLockPort } from "../../packages/core/src/state/index";
import { buildRecord } from "../../packages/core/src/state/ledger";
import {
  acquireStateServiceLock,
  createStateServiceEngine,
  createStateServiceGroupCommitWriter,
  readStateServiceLock,
  releaseStateServiceLock,
} from "../../packages/core/src/state/service/index";
import { productionStateRoot } from "../fixtures/daemon/mount-harness";
import { createMemoryTransportPair } from "../fixtures/daemon/transport/pair";
import { createRepository } from "../fixtures/projects/temp-repos";
import {
  createTestEdge,
  makeIdentity,
  makeTempRoot,
  openStore,
  removeRoot,
} from "../fixtures/state/harness";

const NOW = "2026-11-08T10:00:00Z";

const clock = (): DaemonClockPort & { advance: (ms: number) => void } => {
  let now = Date.parse(NOW);
  return {
    nowMs: () => now,
    nowIso: () => new Date(now).toISOString(),
    sleep: async () => undefined,
    advance: (ms) => {
      now += ms;
    },
  };
};

const settings = (root: string): DaemonSettings => ({
  heartbeatIntervalMs: 5_000,
  heartbeatCycleMs: 60_000,
  lockStalenessMs: 30_000,
  pollIntervalMs: 60_000,
  watchPollIntervalMs: 5_000,
  responseTimeoutMs: 2_000,
  subscriptionBuffer: 256,
  frameMaxBytes: 65_536,
  reconcileMaxLanes: 200,
  transport: "unix",
  socketPath: `${root}/daemon.sock`,
});

const recovery = (): DaemonRecoveryPort => ({
  readRestarts: () => ({ ok: true, records: [] }),
  appendRestart: (record) => ({ ok: true, appended: true, record }),
  ensureExhaustion: (record) => ({ ok: true, appended: true, record }),
  raiseQuestion: () => ({ ok: true, questionId: "q" }),
});

const executor = (): LaneExecutorPort => ({
  availability: () => ({ available: true }),
  start: async () => ({ sessionId: "session-1", harnessKind: "opencode" }),
  observe: async () => ({ observable: true, progress: "progressing", done: false }),
  collect: async () => ({ ok: true }),
  resume: async () => true,
});

const fixture = () => {
  const root = makeTempRoot("gh238-lifecycle");
  const edge = createTestEdge();
  edge.ensureDirectory(root);
  const { store } = openStore(makeIdentity(root));
  const lock = createDaemonLockPort(edge, root);
  const timer = clock();
  let token = 0;
  const runtime = createDaemonRuntime({
    store,
    lock,
    clock: timer,
    settings: settings(root),
    restartBound: 3,
    recover: recovery(),
    newFenceToken: () => {
      token += 1;
      return `fence-${token}`;
    },
    newLockToken: () => `lock-${token}`,
    newInstanceId: () => `instance-${token}`,
    pid: 4242,
    openServer: async () => ({
      start: async () => ({ close: () => undefined }),
      expire: () => undefined,
      publishState: () => undefined,
      connections: () => 1,
      stop: () => undefined,
    }),
  });
  return { root, store, lock, timer, runtime };
};

describe("GH-238 daemon lifecycle", () => {
  test("start acquires, reconciles, opens, and returns ready with a heartbeat", async () => {
    const { root, store, runtime } = fixture();
    try {
      const started = await runtime.start();
      expect(started.ok).toBe(true);
      if (!started.ok) return;
      expect(started.state.instance.operation).toBe("acquired");
      expect(started.state.reconciliation.instanceId).toBe(started.state.instance.instanceId);
      expect(started.state.heartbeat.ordinal).toBe(1);
      expect(started.state.socketReachable).toBe(true);
      const instance = readDaemonInstance(store);
      expect(instance.ok).toBe(true);
      if (instance.ok) expect(instance.latest?.operation).toBe("acquired");
      const heartbeat = readDaemonHeartbeat(store);
      expect(heartbeat.ok).toBe(true);
      if (heartbeat.ok) expect(heartbeat.latest?.ordinal).toBe(1);
    } finally {
      removeRoot(root);
    }
  }, 30_000);

  test("a second live start refuses daemon.already-running and appends nothing", async () => {
    const { root, store, lock, timer, runtime } = fixture();
    try {
      expect((await runtime.start()).ok).toBe(true);
      const secondRuntime = createDaemonRuntime({
        store,
        lock,
        clock: timer,
        settings: settings(root),
        restartBound: 3,
        recover: recovery(),
        newFenceToken: () => "fence-second",
        newLockToken: () => "lock-second",
        newInstanceId: () => "instance-second",
        pid: 4343,
      });
      const second = await secondRuntime.start();
      expect(second).toMatchObject({ ok: false, code: "daemon.already-running" });
      if (!second.ok) {
        expect(second.detail).toContain("acquired_at=");
        expect(second.detail).toContain("heartbeat_at=");
        expect(second.detail).toContain("heartbeat_age_ms=");
        expect(second.detail).toContain("takeover_at=");
      }
      const instance = readDaemonInstance(store);
      if (instance.ok) expect(instance.records).toHaveLength(1);
    } finally {
      removeRoot(root);
    }
  }, 30_000);

  test("drain records live lanes detached and releases the lock", async () => {
    const { root, store, runtime } = fixture();
    try {
      expect((await runtime.start()).ok).toBe(true);
      const lane = {
        schema: DAEMON_LANE_PAYLOAD_SCHEMA,
        ref: "GH-238",
        state: "delivering" as const,
        spawnOrdinal: 1,
        recordedAt: NOW,
      };
      expect(appendDaemonLane(store, "seed", lane).ok).toBe(true);
      const stopped = await runtime.stop("drain");
      expect(stopped).toMatchObject({ ok: true, result: "draining" });
      if (stopped.ok) expect(stopped.detachedLanes).toEqual(["GH-238"]);
      const lanes = readDaemonLanes(store);
      expect(lanes.ok).toBe(true);
      if (lanes.ok) expect(lanes.latest?.state).toBe("detached");
      const instance = readDaemonInstance(store);
      if (instance.ok) expect(instance.latest?.operation).toBe("released");
      expect(runtime.state()).toBeUndefined();
    } finally {
      removeRoot(root);
    }
  }, 30_000);

  test("immediate stop records immediate-stop and signals no lane", async () => {
    const { root, store, runtime } = fixture();
    try {
      expect((await runtime.start()).ok).toBe(true);
      const stopped = await runtime.stop("immediate");
      expect(stopped).toMatchObject({ ok: true, result: "stopped" });
      const instance = readDaemonInstance(store);
      if (instance.ok) expect(instance.latest?.operation).toBe("immediate-stop");
      const lanes = readDaemonLanes(store);
      if (lanes.ok) expect(lanes.records).toHaveLength(0);
    } finally {
      removeRoot(root);
    }
  }, 30_000);

  test("foreground and in-process resident starts both return at readiness", async () => {
    const { root, store, lock, timer } = fixture();
    try {
      const composition: DaemonComposition = {
        store,
        lock,
        settings: settings(root),
        restartBound: 3,
        stateDirectory: root,
        unit: "ados.service",
        binary: "ados",
        environmentName: "ADOS_STATE_DIR",
        clock: timer,
        executor: executor(),
        transport: {
          listen: async () => ({ close: () => undefined }),
          connect: async () => {
            throw new Error("client connect is not used");
          },
        },
        newFenceToken: (() => {
          let n = 0;
          return () => {
            n += 1;
            return `fence-${n}`;
          };
        })(),
        newLockToken: (() => {
          let n = 0;
          return () => {
            n += 1;
            return `lock-${n}`;
          };
        })(),
        newInstanceId: (() => {
          let n = 0;
          return () => {
            n += 1;
            return `instance-${n}`;
          };
        })(),
      };
      const foreground = createDaemonCommandRuntime(composition);
      const started = await foreground.start({ foreground: true });
      expect("data" in started).toBe(true);
      if ("data" in started) {
        expect(started.data.instance.mode).toBe("foreground");
        expect(started.data.socket.path).toBe(`${root}/daemon.sock`);
      }
      await foreground.stop({ mode: "immediate" });
    } finally {
      removeRoot(root);
    }
  }, 30_000);

  test("a failed first heartbeat releases the lock and appends a terminal instance record", async () => {
    const { root, store, lock, timer } = fixture();
    try {
      let failHeartbeats = true;
      const failingStore = {
        ...store,
        append: (
          handle: Parameters<typeof store.append>[0],
          request: Parameters<typeof store.append>[1],
        ) =>
          request.kind === "daemon.heartbeat" && failHeartbeats
            ? {
                ok: false as const,
                error: {
                  kind: "state" as const,
                  code: "state.write.failed" as const,
                  consequence: "not_landed" as const,
                  location: { path: "/broken-heartbeat" },
                },
              }
            : store.append(handle, request),
      };
      const runtime = createDaemonRuntime({
        store: failingStore,
        lock,
        clock: timer,
        settings: settings(root),
        restartBound: 3,
        recover: recovery(),
        newFenceToken: () => "fence-failed",
        newLockToken: () => "lock-failed",
        newInstanceId: () => "instance-failed",
        pid: 4242,
      });
      const failed = await runtime.start();
      expect(failed).toMatchObject({ ok: false, code: "daemon.state-recovery-failed" });
      const instance = readDaemonInstance(store);
      expect(instance.ok).toBe(true);
      if (instance.ok) expect(instance.latest?.operation).toBe("released");
      failHeartbeats = false;
      const restarted = await runtime.start();
      expect(restarted.ok).toBe(true);
      await runtime.stop("immediate");
    } finally {
      removeRoot(root);
    }
  }, 30_000);

  test("stop with no daemon is an idempotent noop", async () => {
    const { root, store, lock, timer } = fixture();
    try {
      const composition: DaemonComposition = {
        store,
        lock,
        settings: settings(root),
        restartBound: 3,
        stateDirectory: root,
        unit: "ados.service",
        binary: "ados",
        environmentName: "ADOS_STATE_DIR",
        clock: timer,
        newFenceToken: () => "f",
        newLockToken: () => "l",
        newInstanceId: () => "i",
      };
      const runtime = createDaemonCommandRuntime(composition);
      const stopped = await runtime.stop({ mode: "drain" });
      expect("data" in stopped && stopped.data.result).toBe("noop");
    } finally {
      removeRoot(root);
    }
  }, 30_000);

  test("no executor composes supervise-only with its declared marker", async () => {
    const { root, runtime } = fixture();
    try {
      const started = await runtime.start();
      expect(started.ok).toBe(true);
      if (started.ok) {
        expect(started.state.mode).toBe("supervise-only");
        expect(started.state.degraded).toContain("lane-executor-unavailable");
      }
      await runtime.stop("immediate");
    } finally {
      removeRoot(root);
    }
  }, 30_000);

  test("subsequent heartbeats are scheduled by the injected cadence", async () => {
    const { root, runtime, timer } = fixture();
    try {
      expect((await runtime.start()).ok).toBe(true);
      timer.advance(5_000);
      const ticked = await runtime.tick();
      expect(ticked.ok).toBe(true);
      if (ticked.ok) expect(ticked.heartbeat?.ordinal).toBe(2);
      await runtime.stop("immediate");
    } finally {
      removeRoot(root);
    }
  }, 30_000);

  test("the cadence runs supervision, effect detection, and blocker answers", async () => {
    const { root, store, lock, timer } = fixture();
    try {
      const calls = { supervision: 0, effects: 0, blockers: 0 };
      const runtime = createDaemonRuntime({
        store,
        lock,
        clock: timer,
        settings: settings(root),
        restartBound: 3,
        recover: recovery(),
        newFenceToken: () => "fence-cadence",
        newLockToken: () => "lock-cadence",
        newInstanceId: () => "instance-cadence",
        pid: 4242,
        supervision: async () => {
          calls.supervision += 1;
        },
        detectEffects: async () => {
          calls.effects += 1;
        },
        processBlockerAnswers: () => {
          calls.blockers += 1;
          return { ok: true, recorded: 0 };
        },
      });
      expect((await runtime.start()).ok).toBe(true);
      calls.supervision = 0;
      calls.effects = 0;
      calls.blockers = 0;
      timer.advance(60_000);
      const ticked = await runtime.tick();
      expect(ticked.ok).toBe(true);
      expect(calls).toEqual({ supervision: 1, effects: 1, blockers: 1 });
      await runtime.stop("immediate");
    } finally {
      removeRoot(root);
    }
  }, 30_000);

  test("status --live probes the transport instead of the local server handle", async () => {
    const { root, store, lock, timer } = fixture();
    const pair = createMemoryTransportPair();
    const transport = {
      listen: (onConnection: Parameters<typeof pair.server.listen>[0]) =>
        pair.server.listen(onConnection),
      connect: () => pair.client.connect(),
    };
    try {
      const composition: DaemonComposition = {
        store,
        lock,
        settings: settings(root),
        restartBound: 3,
        stateDirectory: root,
        unit: "ados.service",
        binary: "ados",
        environmentName: "ADOS_STATE_DIR",
        clock: timer,
        executor: executor(),
        transport,
        newFenceToken: (() => {
          let n = 0;
          return () => {
            n += 1;
            return `fence-${n}`;
          };
        })(),
        newLockToken: (() => {
          let n = 0;
          return () => {
            n += 1;
            return `lock-${n}`;
          };
        })(),
        newInstanceId: (() => {
          let n = 0;
          return () => {
            n += 1;
            return `instance-${n}`;
          };
        })(),
      };
      const runtime = createDaemonCommandRuntime(composition);
      expect("data" in (await runtime.start({ foreground: true }))).toBe(true);
      const live = await runtime.status({ live: true });
      expect("data" in live).toBe(true);
      if ("data" in live) {
        expect(live.data.socket.reachable).toBe(true);
        expect(live.data.heartbeat.state).toBe("running");
      }
      await runtime.stop({ mode: "immediate" });
    } finally {
      removeRoot(root);
    }
  }, 30_000);
});

/* ------------------- GH-542 daemon-owned state-service lifecycle ------------- */

const LIFECYCLE_BUILD = "gh542-daemon-build";

const newLifecycleBase = (label: string) => {
  const root = makeTempRoot(label);
  const hostRoot = join(root, "host");
  const stateRoot = join(root, "state");
  const serviceRoot = join(root, "service-state");
  const repoDir = join(root, "repo");
  for (const directory of [hostRoot, stateRoot, serviceRoot]) {
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    chmodSync(directory, 0o700);
  }
  mkdirSync(repoDir, { recursive: true });
  return { root, hostRoot, stateRoot, serviceRoot, repoDir };
};

const steppingClock = (): DaemonClockPort & {
  readonly setOnSleep: (handler: ((ms: number) => void | Promise<void>) | undefined) => void;
  readonly elapsedSince: (startMs: number) => number;
} => {
  let now = Date.parse(NOW);
  let onSleep: ((ms: number) => void | Promise<void>) | undefined;
  return {
    nowMs: () => now,
    nowIso: () => new Date(now).toISOString(),
    sleep: async (ms: number) => {
      now += ms;
      if (onSleep !== undefined) await onSleep(ms);
    },
    setOnSleep: (handler) => {
      onSleep = handler;
    },
    elapsedSince: (startMs) => now - startMs,
  };
};

const serviceStubStore = (identity: StateStoreIdentity): StateStorePort => {
  const refuse = () => ({
    ok: false as const,
    error: {
      kind: "state" as const,
      code: "state.store.unknown" as const,
      consequence: "not_landed" as const,
      location: { path: identity.stateDirectory },
    },
  });
  return {
    identity,
    read: refuse,
    readRecords: refuse,
    append: refuse,
    appendBatch: refuse,
    replaceDocument: refuse,
    acquireFence: refuse,
    releaseFence: refuse,
    fenceStatus: () => ({ held: false, stale: false }),
    recoverFence: refuse,
    checkIntegrity: refuse,
    repairTornTail: refuse,
    salvage: refuse,
    readStoreArtifact: refuse,
    ensureStoreArtifact: refuse,
  };
};

const buildServiceComposition = (
  hostRoot: string,
  stateRoot: string,
  buildId = LIFECYCLE_BUILD,
): StateServiceComposition => {
  const edge = createNodeServiceEdge();
  edge.ensurePrivateDirectory(hostRoot);
  edge.ensurePrivateDirectory(stateRoot);
  const identity = makeIdentity(stateRoot, { workspaceId: "default", fenceNamespace: "cli" });
  return {
    buildId,
    primaryRoot: stateRoot,
    workspaceId: "default",
    hostRoot,
    socketPath: join(hostRoot, "state-service.sock"),
    lockPath: join(hostRoot, STATE_SERVICE_LOCK_NAME),
    snapshotPath: join(stateRoot, "snapshot.default.json"),
    ledgerPath: join(stateRoot, "ledger.default.jsonl"),
    migrationPath: join(stateRoot, "migration.default.json"),
    telemetryPath: join(stateRoot, "service-telemetry.default.jsonl"),
    auditPath: join(stateRoot, "service-audit.default.jsonl"),
    edge,
    transport: {
      listen: async () => undefined,
      connect: async () => {
        throw new Error("no transport in lifecycle test");
      },
      close: async () => undefined,
    },
    store: serviceStubStore(identity),
    unit: "jaiship-state.service",
    newToken: () => "service-token",
  };
};

const seedServiceLedger = (composition: StateServiceComposition, count = 2): void => {
  const writer = createStateServiceGroupCommitWriter(
    createNodeServiceEdge(),
    createStateServiceEngine(),
  );
  const committed = writer.appendBatch(
    { path: composition.ledgerPath },
    Array.from({ length: count }, (_, index) => ({
      kind: "migration",
      recordKey: `migration:${index + 1}`,
      payload: { ordinal: index + 1 },
    })),
  );
  if (!committed.ok) throw new Error(`fixture ledger append failed: ${committed.detail}`);
};

const writeServiceLock = (
  composition: StateServiceComposition,
  record: {
    readonly token: string;
    readonly pid: number;
    readonly processStartMs: number;
    readonly buildId: string;
    readonly acquiredAtMs: number;
    /** A string is the explicit scope; null omits the member; absent is own scope. */
    readonly scope?: string | null;
  },
): void => {
  rmSync(composition.lockPath, { force: true });
  const scope =
    record.scope === null
      ? undefined
      : (record.scope ?? daemonScopeDigest(composition.primaryRoot));
  const acquired = acquireStateServiceLock(createNodeServiceEdge(), composition.lockPath, {
    token: record.token,
    pid: record.pid,
    processStartMs: record.processStartMs,
    buildId: record.buildId,
    acquiredAtMs: record.acquiredAtMs,
    ...(scope === undefined ? {} : { scope }),
  });
  if (acquired.state !== "acquired") throw new Error("fixture state-service lock not acquired");
};

const serviceLockOf = (composition: StateServiceComposition) =>
  readStateServiceLock(createNodeServiceEdge(), composition.lockPath);

const serviceRuntimeWithCounters = (runtime: StateServiceCommandRuntime) => {
  let statusCalls = 0;
  let migrateCalls = 0;
  return {
    runtime: {
      status: async () => {
        statusCalls += 1;
        return runtime.status();
      },
      migrate: async (input: { readonly dryRun: boolean }) => {
        migrateCalls += 1;
        return runtime.migrate(input);
      },
    },
    statusCalls: () => statusCalls,
    migrateCalls: () => migrateCalls,
  };
};

const recordingProcess = (handlers: {
  readonly spawn: (request: {
    readonly entry: string;
    readonly args: readonly string[];
    readonly environment: Readonly<Record<string, string>>;
    readonly cwd?: string;
  }) => { readonly pid: number } | { readonly pid?: undefined; readonly code: string };
  readonly signal?: (
    pid: number,
    signal: "SIGTERM" | "SIGINT" | "SIGKILL",
  ) => { readonly ok: boolean; readonly detail?: string };
  readonly isAlive?: (pid: number) => boolean;
  readonly startTimeMs?: (pid: number) => number | undefined;
}) => {
  const spawnRequests: Array<Parameters<DaemonProcessPort["spawnDetached"]>[0]> = [];
  const signals: Array<{
    readonly pid: number;
    readonly signal: "SIGTERM" | "SIGINT" | "SIGKILL";
  }> = [];
  const port: DaemonProcessPort = {
    spawnDetached: (request) => {
      spawnRequests.push(request);
      return handlers.spawn(request);
    },
    signal: (pid, signal) => {
      signals.push({ pid, signal });
      return handlers.signal?.(pid, signal) ?? { ok: true };
    },
    isAlive: (pid) => handlers.isAlive?.(pid) ?? true,
    startTimeMs:
      handlers.startTimeMs === undefined ? () => 1 : (pid) => handlers.startTimeMs?.(pid),
  };
  return { port, spawnRequests, signals };
};

const lifecycleComposition = (input: {
  readonly stateRoot: string;
  readonly serviceRoot: string;
  readonly hostRoot: string;
  readonly repoDir: string;
  readonly buildId: string;
  readonly serviceRuntime: Pick<StateServiceCommandRuntime, "status" | "migrate">;
  readonly socketProbe: () => Promise<
    { readonly ok: true; readonly root: string } | { readonly ok: false; readonly root?: string }
  >;
  readonly clock: DaemonClockPort;
  readonly processPort: DaemonProcessPort;
  readonly storeWrap?: (store: StateStorePort) => StateStorePort;
  readonly transportClose?: () => void;
}) => {
  const edge = createTestEdge();
  const { store: baseStore } = openStore(makeIdentity(input.stateRoot), { edge });
  const store = input.storeWrap?.(baseStore) ?? baseStore;
  const lock = createDaemonLockPort(edge, input.stateRoot);
  const composition: DaemonComposition = {
    store,
    lock,
    settings: settings(input.stateRoot),
    restartBound: 3,
    stateDirectory: input.serviceRoot,
    stateDirectoryEnvironmentValue: input.hostRoot,
    workingDirectory: input.repoDir,
    unit: "ados.service",
    binary: "/usr/local/bin/jaiship",
    environmentName: "JAISHIP_STATE_DIR",
    clock: input.clock,
    processPort: input.processPort,
    buildId: input.buildId,
    stateServiceRuntime: input.serviceRuntime,
    stateServiceSocketProbe: input.socketProbe,
    transport: {
      listen: async () => ({ close: () => input.transportClose?.() }),
      connect: async () => {
        throw new Error("no daemon client transport in lifecycle test");
      },
    },
    newFenceToken: (() => {
      let n = 0;
      return () => {
        n += 1;
        return `fence-${n}`;
      };
    })(),
    newLockToken: (() => {
      let n = 0;
      return () => {
        n += 1;
        return `lock-${n}`;
      };
    })(),
    newInstanceId: (() => {
      let n = 0;
      return () => {
        n += 1;
        return `instance-${n}`;
      };
    })(),
  };
  return { composition, store: baseStore, lock, runtime: createDaemonCommandRuntime(composition) };
};

describe("GH-542 daemon-owned state-service lifecycle", () => {
  test("an absent service starts with the same binding and workdir, and readiness requires only the own-root lock record and socket probe", async () => {
    const base = newLifecycleBase("gh542-absent");
    try {
      const serviceComposition = buildServiceComposition(base.hostRoot, base.serviceRoot);
      seedServiceLedger(serviceComposition, 2);
      const real = createStateServiceRuntime(serviceComposition);
      const counted = serviceRuntimeWithCounters(real);
      const alive = new Set<number>();
      const spawnedPid = 5_001;
      let socketReady = false;
      const processPort = recordingProcess({
        spawn: () => {
          alive.add(spawnedPid);
          writeServiceLock(serviceComposition, {
            token: "svc-token",
            pid: spawnedPid,
            processStartMs: 1,
            buildId: LIFECYCLE_BUILD,
            acquiredAtMs: 1,
          });
          socketReady = true;
          return { pid: spawnedPid };
        },
        isAlive: (pid) => alive.has(pid),
        signal: (pid) => {
          if (pid === spawnedPid) {
            alive.delete(pid);
            releaseStateServiceLock(
              createNodeServiceEdge(),
              serviceComposition.lockPath,
              "svc-token",
            );
          }
          return { ok: true };
        },
      });
      const { runtime } = lifecycleComposition({
        ...base,
        buildId: LIFECYCLE_BUILD,
        serviceRuntime: counted.runtime,
        socketProbe: async () =>
          socketReady ? { ok: true, root: base.serviceRoot } : { ok: false },
        clock: steppingClock(),
        processPort: processPort.port,
      });
      const started = await runtime.start({ foreground: false });
      expect("data" in started).toBe(true);
      expect(processPort.spawnRequests).toHaveLength(1);
      const request = processPort.spawnRequests[0];
      expect(request?.entry).toBe("/usr/local/bin/jaiship");
      expect([...(request?.args ?? [])]).toEqual(["state", "service", "start", "--foreground"]);
      expect(request?.environment).toEqual({ JAISHIP_STATE_DIR: base.hostRoot });
      expect(request?.cwd).toBe(base.repoDir);
      // Readiness polls only the lock record and the socket probe; there is no
      // pre-spawn or post-listen status verdict read.
      expect(counted.statusCalls()).toBe(0);
      expect(serviceLockOf(serviceComposition)?.buildId).toBe(LIFECYCLE_BUILD);
      expect(serviceLockOf(serviceComposition)?.token).toBe("svc-token");
      const stopped = await runtime.stop({ mode: "immediate" });
      expect("data" in stopped).toBe(true);
      expect(serviceLockOf(serviceComposition)).toBeUndefined();
      expect(processPort.signals).toEqual([{ pid: spawnedPid, signal: "SIGTERM" }]);
    } finally {
      removeRoot(base.root);
    }
  }, 30_000);

  test("a same-build ready live lock is left alone with no spawn, no signal and no status read", async () => {
    const base = newLifecycleBase("gh542-same-ready");
    try {
      const serviceComposition = buildServiceComposition(base.hostRoot, base.serviceRoot);
      seedServiceLedger(serviceComposition, 1);
      const real = createStateServiceRuntime(serviceComposition);
      const migrated = await real.migrate({ dryRun: false });
      expect("data" in migrated).toBe(true);
      const counted = serviceRuntimeWithCounters(real);
      writeServiceLock(serviceComposition, {
        token: "same-token",
        pid: 5_002,
        processStartMs: 1,
        buildId: LIFECYCLE_BUILD,
        acquiredAtMs: 1,
      });
      const alive = new Set<number>([5_002]);
      const processPort = recordingProcess({
        spawn: () => ({ code: "daemon.state-recovery-failed" }),
        isAlive: (pid) => alive.has(pid),
        signal: (pid) => {
          if (pid === 5_002) {
            alive.delete(pid);
            releaseStateServiceLock(
              createNodeServiceEdge(),
              serviceComposition.lockPath,
              "same-token",
            );
          }
          return { ok: true };
        },
      });
      const { runtime } = lifecycleComposition({
        ...base,
        buildId: LIFECYCLE_BUILD,
        serviceRuntime: counted.runtime,
        socketProbe: async () => ({ ok: true, root: base.serviceRoot }),
        clock: steppingClock(),
        processPort: processPort.port,
      });
      const started = await runtime.start({ foreground: false });
      expect("data" in started).toBe(true);
      expect(processPort.spawnRequests).toHaveLength(0);
      expect(processPort.signals).toHaveLength(0);
      expect(counted.statusCalls()).toBe(0);
      expect(counted.migrateCalls()).toBe(0);
      expect(serviceLockOf(serviceComposition)?.token).toBe("same-token");
      expect(serviceLockOf(serviceComposition)?.scope).toBe(daemonScopeDigest(base.serviceRoot));
      const stopped = await runtime.stop({ mode: "immediate" });
      expect("data" in stopped).toBe(true);
      expect(processPort.signals).toEqual([{ pid: 5_002, signal: "SIGTERM" }]);
    } finally {
      removeRoot(base.root);
    }
  }, 30_000);

  test("an empty or migrated store readiness poll reads only the lock and the socket probe", async () => {
    const base = newLifecycleBase("gh542-poll-only");
    try {
      const serviceComposition = buildServiceComposition(base.hostRoot, base.serviceRoot);
      seedServiceLedger(serviceComposition, 1);
      const real = createStateServiceRuntime(serviceComposition);
      const migrated = await real.migrate({ dryRun: false });
      expect("data" in migrated).toBe(true);
      const counted = serviceRuntimeWithCounters(real);
      const spawnedPid = 5_003;
      let probeCalls = 0;
      const alive = new Set<number>();
      const processPort = recordingProcess({
        spawn: () => {
          alive.add(spawnedPid);
          writeServiceLock(serviceComposition, {
            token: "poll-token",
            pid: spawnedPid,
            processStartMs: 1,
            buildId: LIFECYCLE_BUILD,
            acquiredAtMs: 1,
          });
          return { pid: spawnedPid };
        },
        isAlive: (pid) => alive.has(pid),
        signal: (pid) => {
          if (pid === spawnedPid) {
            alive.delete(pid);
            releaseStateServiceLock(
              createNodeServiceEdge(),
              serviceComposition.lockPath,
              "poll-token",
            );
          }
          return { ok: true };
        },
      });
      const { runtime } = lifecycleComposition({
        ...base,
        buildId: LIFECYCLE_BUILD,
        serviceRuntime: counted.runtime,
        socketProbe: async () => {
          probeCalls += 1;
          return probeCalls >= 3 ? { ok: true, root: base.serviceRoot } : { ok: false };
        },
        clock: steppingClock(),
        processPort: processPort.port,
      });
      const started = await runtime.start({ foreground: false });
      expect("data" in started).toBe(true);
      expect(processPort.spawnRequests).toHaveLength(1);
      expect(probeCalls).toBe(3);
      expect(counted.statusCalls()).toBe(0);
      const stopped = await runtime.stop({ mode: "immediate" });
      expect("data" in stopped).toBe(true);
    } finally {
      removeRoot(base.root);
    }
  }, 30_000);

  test("a same-build live lock that never answers times out naming state service stop then retry without signalling or replacing it", async () => {
    const base = newLifecycleBase("gh542-silent");
    try {
      const serviceComposition = buildServiceComposition(base.hostRoot, base.serviceRoot);
      const clock = steppingClock();
      const startedAt = clock.nowMs();
      writeServiceLock(serviceComposition, {
        token: "silent-token",
        pid: 5_004,
        processStartMs: 1,
        buildId: LIFECYCLE_BUILD,
        acquiredAtMs: 1,
      });
      const real = createStateServiceRuntime(serviceComposition);
      const counted = serviceRuntimeWithCounters(real);
      const processPort = recordingProcess({
        spawn: () => ({ code: "daemon.state-recovery-failed" }),
        isAlive: () => true,
        signal: () => ({ ok: true }),
      });
      const { runtime, store } = lifecycleComposition({
        ...base,
        buildId: LIFECYCLE_BUILD,
        serviceRuntime: counted.runtime,
        socketProbe: async () => ({ ok: false }),
        clock,
        processPort: processPort.port,
      });
      const started = await runtime.start({ foreground: false });
      expect("error" in started).toBe(true);
      if ("error" in started) {
        expect(started.error.code).toBe("state.service.unavailable");
        const summary = (started.error.summary ?? "").toLowerCase();
        expect(summary).toContain("state service stop");
        expect(summary).toContain("retry");
      }
      expect(clock.elapsedSince(startedAt)).toBeGreaterThanOrEqual(5_000);
      expect(processPort.spawnRequests).toHaveLength(0);
      expect(processPort.signals).toHaveLength(0);
      expect(serviceLockOf(serviceComposition)?.token).toBe("silent-token");
      expect(existsSync(join(base.stateRoot, "daemon.lock"))).toBe(false);
      const instance = readDaemonInstance(store);
      expect(instance.ok && instance.latest?.operation).toBeUndefined();
    } finally {
      removeRoot(base.root);
    }
  }, 30_000);

  test("a live different-build service receives one SIGTERM and is replaced by the daemon build", async () => {
    const base = newLifecycleBase("gh542-different");
    try {
      const serviceComposition = buildServiceComposition(base.hostRoot, base.serviceRoot);
      seedServiceLedger(serviceComposition, 1);
      const real = createStateServiceRuntime(serviceComposition);
      const migrated = await real.migrate({ dryRun: false });
      expect("data" in migrated).toBe(true);
      const counted = serviceRuntimeWithCounters(real);
      const oldPid = 6_001;
      const newPid = 6_002;
      const tokens = new Map<number, string>([
        [oldPid, "old-token"],
        [newPid, "new-token"],
      ]);
      const alive = new Set<number>([oldPid]);
      let socketReady = false;
      writeServiceLock(serviceComposition, {
        token: "old-token",
        pid: oldPid,
        processStartMs: 1,
        buildId: "old-build",
        acquiredAtMs: 1,
      });
      const processPort = recordingProcess({
        spawn: () => {
          alive.add(newPid);
          writeServiceLock(serviceComposition, {
            token: "new-token",
            pid: newPid,
            processStartMs: 1,
            buildId: LIFECYCLE_BUILD,
            acquiredAtMs: 1,
          });
          socketReady = true;
          return { pid: newPid };
        },
        isAlive: (pid) => alive.has(pid),
        signal: (pid) => {
          if (alive.has(pid)) {
            alive.delete(pid);
            const token = tokens.get(pid);
            if (token !== undefined) {
              releaseStateServiceLock(createNodeServiceEdge(), serviceComposition.lockPath, token);
            }
          }
          return { ok: true };
        },
      });
      const { runtime } = lifecycleComposition({
        ...base,
        buildId: LIFECYCLE_BUILD,
        serviceRuntime: counted.runtime,
        socketProbe: async () =>
          socketReady ? { ok: true, root: base.serviceRoot } : { ok: false },
        clock: steppingClock(),
        processPort: processPort.port,
      });
      const started = await runtime.start({ foreground: false });
      expect("data" in started).toBe(true);
      expect(processPort.signals).toEqual([{ pid: oldPid, signal: "SIGTERM" }]);
      expect(processPort.signals.some((entry) => entry.signal === "SIGKILL")).toBe(false);
      expect(processPort.spawnRequests).toHaveLength(1);
      expect(serviceLockOf(serviceComposition)?.buildId).toBe(LIFECYCLE_BUILD);
      expect(serviceLockOf(serviceComposition)?.pid).toBe(newPid);
      expect(serviceLockOf(serviceComposition)?.token).toBe("new-token");
      const stopped = await runtime.stop({ mode: "immediate" });
      expect("data" in stopped).toBe(true);
      expect(processPort.signals.some((entry) => entry.signal === "SIGKILL")).toBe(false);
      expect(processPort.signals[1]).toEqual({ pid: newPid, signal: "SIGTERM" });
    } finally {
      removeRoot(base.root);
    }
  }, 30_000);

  test("an old-build lock not released within the stop bound fails without escalation or a second service beside it", async () => {
    const base = newLifecycleBase("gh542-unreleased");
    try {
      const serviceComposition = buildServiceComposition(base.hostRoot, base.serviceRoot);
      seedServiceLedger(serviceComposition, 1);
      const real = createStateServiceRuntime(serviceComposition);
      const migrated = await real.migrate({ dryRun: false });
      expect("data" in migrated).toBe(true);
      const counted = serviceRuntimeWithCounters(real);
      const clock = steppingClock();
      const startedAt = clock.nowMs();
      const oldPid = 6_003;
      writeServiceLock(serviceComposition, {
        token: "stuck-token",
        pid: oldPid,
        processStartMs: 1,
        buildId: "old-build",
        acquiredAtMs: 1,
      });
      const processPort = recordingProcess({
        spawn: () => ({ code: "daemon.state-recovery-failed" }),
        isAlive: () => true,
        signal: () => ({ ok: true }),
      });
      const { runtime, store } = lifecycleComposition({
        ...base,
        buildId: LIFECYCLE_BUILD,
        serviceRuntime: counted.runtime,
        socketProbe: async () => ({ ok: false }),
        clock,
        processPort: processPort.port,
      });
      const started = await runtime.start({ foreground: false });
      expect("error" in started).toBe(true);
      if ("error" in started) {
        expect(started.error.code).toBe("state.lock.busy");
        const summary = (started.error.summary ?? "").toLowerCase();
        expect(summary).toContain("state service stop");
        expect(summary).toContain("retry");
      }
      expect(clock.elapsedSince(startedAt)).toBeGreaterThanOrEqual(5_000);
      expect(processPort.signals).toEqual([{ pid: oldPid, signal: "SIGTERM" }]);
      expect(processPort.spawnRequests).toHaveLength(0);
      expect(serviceLockOf(serviceComposition)?.token).toBe("stuck-token");
      expect(existsSync(join(base.stateRoot, "daemon.lock"))).toBe(false);
      const instance = readDaemonInstance(store);
      expect(instance.ok && instance.latest?.operation).toBeUndefined();
    } finally {
      removeRoot(base.root);
    }
  }, 30_000);

  test("a spawned service that exits before ready fails ensure, releases the daemon lock and names the remedy", async () => {
    const base = newLifecycleBase("gh542-readiness-timeout");
    try {
      const serviceComposition = buildServiceComposition(base.hostRoot, base.serviceRoot);
      seedServiceLedger(serviceComposition, 1);
      const real = createStateServiceRuntime(serviceComposition);
      const migrated = await real.migrate({ dryRun: false });
      expect("data" in migrated).toBe(true);
      const counted = serviceRuntimeWithCounters(real);
      const spawnedPid = 7_001;
      const processPort = recordingProcess({
        spawn: () => ({ pid: spawnedPid }),
        isAlive: () => false,
      });
      const { runtime, store } = lifecycleComposition({
        ...base,
        buildId: LIFECYCLE_BUILD,
        serviceRuntime: counted.runtime,
        socketProbe: async () => ({ ok: false }),
        clock: steppingClock(),
        processPort: processPort.port,
      });
      const started = await runtime.start({ foreground: false });
      expect("error" in started).toBe(true);
      if ("error" in started) {
        expect(started.error.code).toBe("state.service.unavailable");
        const summary = (started.error.summary ?? "").toLowerCase();
        expect(summary).toContain("state service migrate");
        expect(summary).toContain("state verify and state salvage");
      }
      expect(processPort.spawnRequests).toHaveLength(1);
      expect(processPort.signals).toHaveLength(0);
      expect(counted.statusCalls()).toBe(0);
      expect(existsSync(join(base.stateRoot, "daemon.lock"))).toBe(false);
      const instance = readDaemonInstance(store);
      expect(instance.ok && instance.latest?.operation).toBeUndefined();
    } finally {
      removeRoot(base.root);
    }
  }, 30_000);

  test("a spawned service that releases its lock before ready fails ensure with the named remedy", async () => {
    const base = newLifecycleBase("gh542-lock-release");
    try {
      const serviceComposition = buildServiceComposition(base.hostRoot, base.serviceRoot);
      const clock = steppingClock();
      const spawnedPid = 7_101;
      const alive = new Set<number>();
      let lockWritten = false;
      clock.setOnSleep(() => {
        if (lockWritten) {
          releaseStateServiceLock(
            createNodeServiceEdge(),
            serviceComposition.lockPath,
            "released-token",
          );
        }
      });
      const processPort = recordingProcess({
        spawn: () => {
          alive.add(spawnedPid);
          writeServiceLock(serviceComposition, {
            token: "released-token",
            pid: spawnedPid,
            processStartMs: 1,
            buildId: LIFECYCLE_BUILD,
            acquiredAtMs: 1,
          });
          lockWritten = true;
          return { pid: spawnedPid };
        },
        isAlive: (pid) => alive.has(pid),
      });
      const real = createStateServiceRuntime(serviceComposition);
      const counted = serviceRuntimeWithCounters(real);
      const { runtime, store } = lifecycleComposition({
        ...base,
        buildId: LIFECYCLE_BUILD,
        serviceRuntime: counted.runtime,
        socketProbe: async () => ({ ok: false }),
        clock,
        processPort: processPort.port,
      });
      const started = await runtime.start({ foreground: false });
      expect("error" in started).toBe(true);
      if ("error" in started) {
        expect(started.error.code).toBe("state.service.unavailable");
        const summary = (started.error.summary ?? "").toLowerCase();
        expect(summary).toContain("state service migrate");
      }
      expect(counted.statusCalls()).toBe(0);
      expect(existsSync(join(base.stateRoot, "daemon.lock"))).toBe(false);
      const instance = readDaemonInstance(store);
      expect(instance.ok && instance.latest?.operation).toBeUndefined();
    } finally {
      removeRoot(base.root);
    }
  }, 30_000);

  test("readiness rejects a socket status answer whose root is not the daemon project root", async () => {
    const base = newLifecycleBase("gh542-root-mismatch");
    try {
      const serviceComposition = buildServiceComposition(base.hostRoot, base.serviceRoot);
      writeServiceLock(serviceComposition, {
        token: "same-token",
        pid: 7_201,
        processStartMs: 1,
        buildId: LIFECYCLE_BUILD,
        acquiredAtMs: 1,
      });
      const clock = steppingClock();
      const processPort = recordingProcess({
        spawn: () => ({ code: "daemon.state-recovery-failed" }),
        isAlive: () => true,
        signal: () => ({ ok: true }),
      });
      const real = createStateServiceRuntime(serviceComposition);
      const counted = serviceRuntimeWithCounters(real);
      const { runtime } = lifecycleComposition({
        ...base,
        buildId: LIFECYCLE_BUILD,
        serviceRuntime: counted.runtime,
        socketProbe: async () => ({ ok: true, root: join(base.root, "other-project-root") }),
        clock,
        processPort: processPort.port,
      });
      const startMs = clock.nowMs();
      const started = await runtime.start({ foreground: false });
      expect("error" in started).toBe(true);
      if ("error" in started) {
        expect(started.error.code).toBe("state.service.unavailable");
        expect((started.error.summary ?? "").toLowerCase()).toContain("state service stop");
      }
      expect(clock.elapsedSince(startMs)).toBeGreaterThanOrEqual(5_000);
      expect(processPort.signals).toHaveLength(0);
    } finally {
      removeRoot(base.root);
    }
  }, 30_000);

  test("a slow not-migrated first migration waits unbounded beyond the 5,000 ms bound until ready", async () => {
    const base = newLifecycleBase("gh542-slow-migration");
    try {
      const serviceComposition = buildServiceComposition(base.hostRoot, base.serviceRoot);
      seedServiceLedger(serviceComposition, 2);
      const real = createStateServiceRuntime(serviceComposition);
      const counted = serviceRuntimeWithCounters(real);
      const clock = steppingClock();
      const startedAt = clock.nowMs();
      const spawnedPid = 8_001;
      let sleeps = 0;
      const alive = new Set<number>();
      clock.setOnSleep(async () => {
        sleeps += 1;
        if (sleeps === 110) await real.migrate({ dryRun: false });
      });
      const processPort = recordingProcess({
        spawn: () => {
          alive.add(spawnedPid);
          writeServiceLock(serviceComposition, {
            token: "slow-token",
            pid: spawnedPid,
            processStartMs: 1,
            buildId: LIFECYCLE_BUILD,
            acquiredAtMs: 1,
          });
          return { pid: spawnedPid };
        },
        isAlive: (pid) => alive.has(pid),
        signal: (pid) => {
          if (pid === spawnedPid) {
            alive.delete(pid);
            releaseStateServiceLock(
              createNodeServiceEdge(),
              serviceComposition.lockPath,
              "slow-token",
            );
          }
          return { ok: true };
        },
      });
      const { runtime } = lifecycleComposition({
        ...base,
        buildId: LIFECYCLE_BUILD,
        serviceRuntime: counted.runtime,
        socketProbe: async () =>
          existsSync(serviceComposition.migrationPath)
            ? { ok: true, root: base.serviceRoot }
            : { ok: false },
        clock,
        processPort: processPort.port,
      });
      const started = await runtime.start({ foreground: false });
      expect("data" in started).toBe(true);
      expect(clock.elapsedSince(startedAt)).toBeGreaterThanOrEqual(5_500);
      expect(sleeps).toBeGreaterThanOrEqual(110);
      expect(counted.statusCalls()).toBe(0);
      expect(existsSync(serviceComposition.migrationPath)).toBe(true);
      expect(serviceLockOf(serviceComposition)?.buildId).toBe(LIFECYCLE_BUILD);
      const stopped = await runtime.stop({ mode: "immediate" });
      expect("data" in stopped).toBe(true);
    } finally {
      removeRoot(base.root);
    }
  }, 30_000);

  test("a real torn store first migration fails start closed, releases the daemon lock and names state verify and state salvage", async () => {
    const base = newLifecycleBase("gh542-torn");
    try {
      const serviceComposition = buildServiceComposition(base.hostRoot, base.serviceRoot);
      seedServiceLedger(serviceComposition, 2);
      writeFileSync(
        serviceComposition.ledgerPath,
        `${readFileSync(serviceComposition.ledgerPath, "utf8")}{"schemaVersion":`,
      );
      const real = createStateServiceRuntime(serviceComposition);
      const counted = serviceRuntimeWithCounters(real);
      const processPort = recordingProcess({
        spawn: () => {
          void real.migrate({ dryRun: false });
          return { pid: 9_001 };
        },
        isAlive: () => false,
      });
      const { runtime, store } = lifecycleComposition({
        ...base,
        buildId: LIFECYCLE_BUILD,
        serviceRuntime: counted.runtime,
        socketProbe: async () => ({ ok: false }),
        clock: steppingClock(),
        processPort: processPort.port,
      });
      const started = await runtime.start({ foreground: false });
      expect("error" in started).toBe(true);
      if ("error" in started) {
        expect(started.error.code).toBe("state.store.torn");
        const summary = (started.error.summary ?? "").toLowerCase();
        expect(summary).toContain("state verify");
        expect(summary).toContain("state salvage");
        expect(summary).toContain("state service migrate");
      }
      expect(existsSync(serviceComposition.migrationPath)).toBe(false);
      expect(existsSync(serviceComposition.snapshotPath)).toBe(false);
      expect(existsSync(join(base.stateRoot, "daemon.lock"))).toBe(false);
      const instance = readDaemonInstance(store);
      expect(instance.ok && instance.latest?.operation).toBeUndefined();
    } finally {
      removeRoot(base.root);
    }
  }, 30_000);

  test("backup refusal, corrupt or foreign file and verify failures fail start naming the refusal and remedy", async () => {
    const cases = [
      {
        label: "backup-write-refusal",
        code: "state.write.failed",
        summary:
          "backup write for migration-backup.default.deadbeef.jsonl failed; run state service migrate once the cause is removed",
        expected: ["state service migrate"],
      },
      {
        label: "corrupt-foreign",
        code: "state.schema.mismatch",
        summary:
          "the backup migration-backup.default.deadbeef.jsonl (expected 128 bytes, digest deadbeef) differs; move it aside, then run state service migrate",
        expected: ["move it aside", "state service migrate", "128 bytes", "deadbeef"],
      },
      {
        label: "verify-failure",
        code: "state.store.torn",
        summary: "verification failed at record 2",
        expected: ["state service migrate", "state verify", "state salvage"],
      },
    ] as const;
    for (const failureCase of cases) {
      const base = newLifecycleBase(`gh542-migration-${failureCase.label}`);
      try {
        const serviceRuntime = {
          status: async () => ({
            data: {
              running: false,
              root: base.serviceRoot,
              socket: join(base.hostRoot, "state-service.sock"),
              shards: [],
              service: { state: "not-running" as const, next: "state service start" },
              shard: { state: "not-migrated" as const, next: "state service migrate" },
            },
          }),
          migrate: async () => ({
            error: {
              kind: "state",
              code: failureCase.code,
              summary: failureCase.summary,
            },
          }),
        };
        const processPort = recordingProcess({
          spawn: () => ({ pid: 9_002 }),
          isAlive: () => false,
        });
        const { runtime, store } = lifecycleComposition({
          ...base,
          buildId: LIFECYCLE_BUILD,
          serviceRuntime,
          socketProbe: async () => ({ ok: false }),
          clock: steppingClock(),
          processPort: processPort.port,
        });
        const started = await runtime.start({ foreground: false });
        expect("error" in started).toBe(true);
        if ("error" in started) {
          expect(started.error.code).toBe(failureCase.code);
          const summary = (started.error.summary ?? "").toLowerCase();
          for (const needle of failureCase.expected) {
            expect(summary).toContain(needle.toLowerCase());
          }
        }
        expect(existsSync(join(base.stateRoot, "daemon.lock"))).toBe(false);
        const instance = readDaemonInstance(store);
        expect(instance.ok && instance.latest?.operation).toBeUndefined();
      } finally {
        removeRoot(base.root);
      }
    }
  }, 30_000);

  for (const mode of ["drain", "immediate"] as const) {
    test(`${mode} stop stops the service after the daemon's terminal work without signalling any lane`, async () => {
      const base = newLifecycleBase(`gh542-stop-${mode}`);
      try {
        const serviceComposition = buildServiceComposition(base.hostRoot, base.serviceRoot);
        const real = createStateServiceRuntime(serviceComposition);
        const servicePid = 10_001;
        const lanePid = 20_001;
        writeServiceLock(serviceComposition, {
          token: "stop-token",
          pid: servicePid,
          processStartMs: 1,
          buildId: LIFECYCLE_BUILD,
          acquiredAtMs: 1,
        });
        const events: string[] = [];
        const alive = new Set<number>([servicePid, lanePid]);
        const processPort = recordingProcess({
          spawn: () => ({ code: "daemon.state-recovery-failed" }),
          isAlive: (pid) => alive.has(pid),
          signal: (pid, signal) => {
            events.push(`signal:${pid}:${signal}`);
            if (pid === servicePid) {
              alive.delete(pid);
              releaseStateServiceLock(
                createNodeServiceEdge(),
                serviceComposition.lockPath,
                "stop-token",
              );
            }
            return { ok: true };
          },
        });
        const { runtime, store } = lifecycleComposition({
          ...base,
          buildId: LIFECYCLE_BUILD,
          serviceRuntime: real,
          socketProbe: async () => ({ ok: true, root: base.serviceRoot }),
          clock: steppingClock(),
          processPort: processPort.port,
          transportClose: () => {
            events.push("server-stop");
          },
          storeWrap: (inner) => ({
            ...inner,
            append: (handle, request) => {
              if (request.kind === "daemon.instance") {
                const payload = request.payload as { readonly operation?: string };
                events.push(`instance:${payload.operation ?? "unknown"}`);
              }
              if (request.kind === "daemon.lane") {
                const payload = request.payload as { readonly state?: string };
                events.push(`lane:${payload.state ?? "unknown"}`);
              }
              return inner.append(handle, request);
            },
          }),
        });
        const started = await runtime.start({ foreground: false });
        expect("data" in started).toBe(true);
        expect(
          appendDaemonLane(store, "seed", {
            schema: DAEMON_LANE_PAYLOAD_SCHEMA,
            ref: "GH-542",
            state: "delivering",
            spawnOrdinal: 1,
            sessionId: "session-gh542",
            harnessKind: "opencode",
            recordedAt: NOW,
          }).ok,
        ).toBe(true);
        events.length = 0;
        const stopped = await runtime.stop({ mode });
        expect("data" in stopped).toBe(true);
        const instanceIndex = events.findIndex((entry) => entry.startsWith("instance:"));
        const serverIndex = events.indexOf("server-stop");
        const signalIndex = events.indexOf(`signal:${servicePid}:SIGTERM`);
        expect(instanceIndex).toBeGreaterThanOrEqual(0);
        expect(serverIndex).toBeGreaterThan(instanceIndex);
        expect(signalIndex).toBeGreaterThan(serverIndex);
        if (mode === "drain") {
          const detachedIndex = events.indexOf("lane:detached");
          expect(detachedIndex).toBeGreaterThanOrEqual(0);
          expect(detachedIndex).toBeLessThan(instanceIndex);
        } else {
          expect(events.includes("lane:detached")).toBe(false);
        }
        expect(processPort.signals).toEqual([{ pid: servicePid, signal: "SIGTERM" }]);
        expect(processPort.signals.some((entry) => entry.pid === lanePid)).toBe(false);
        expect(serviceLockOf(serviceComposition)).toBeUndefined();
        const lanes = readDaemonLanes(store);
        expect(lanes.ok && lanes.latest?.state).toBe(mode === "drain" ? "detached" : "delivering");
      } finally {
        removeRoot(base.root);
      }
    }, 30_000);
  }

  test("foreign, scope-less and process-identity-unknown live holders are refused state.lock.busy with no signal, no spawn and the daemon lock released", async () => {
    const cases = [
      {
        label: "foreign",
        buildId: LIFECYCLE_BUILD,
        scope: "foreign" as const,
        unobservable: false,
      },
      {
        label: "foreign-build",
        buildId: "other-build",
        scope: "foreign" as const,
        unobservable: false,
      },
      { label: "no-scope", buildId: LIFECYCLE_BUILD, scope: null, unobservable: false },
      {
        label: "identity-unobservable",
        buildId: LIFECYCLE_BUILD,
        scope: null,
        unobservable: true,
      },
    ];
    for (const entry of cases) {
      const base = newLifecycleBase(`gh542-refuse-${entry.label}`);
      try {
        const serviceComposition = buildServiceComposition(base.hostRoot, base.serviceRoot);
        writeServiceLock(serviceComposition, {
          token: "holder-token",
          pid: 8_101,
          processStartMs: 1,
          buildId: entry.buildId,
          acquiredAtMs: 1,
          scope:
            entry.scope === "foreign"
              ? "another-project-root-scope"
              : entry.scope === null
                ? null
                : undefined,
        });
        const processPort = recordingProcess({
          spawn: () => ({ code: "daemon.state-recovery-failed" }),
          isAlive: () => true,
          signal: () => ({ ok: true }),
          ...(entry.unobservable ? { startTimeMs: () => undefined } : {}),
        });
        const real = createStateServiceRuntime(serviceComposition);
        const counted = serviceRuntimeWithCounters(real);
        const { runtime, store } = lifecycleComposition({
          ...base,
          buildId: LIFECYCLE_BUILD,
          serviceRuntime: counted.runtime,
          socketProbe: async () => ({ ok: true, root: base.serviceRoot }),
          clock: steppingClock(),
          processPort: processPort.port,
        });
        const started = await runtime.start({ foreground: false });
        expect("error" in started).toBe(true);
        if ("error" in started) {
          expect(started.error.code).toBe("state.lock.busy");
          const summary = started.error.summary ?? "";
          expect(summary).toContain("8101");
          expect(summary).toContain(entry.buildId);
          if (entry.unobservable) {
            expect(summary.toLowerCase()).toContain("identity cannot be established");
            expect(summary.toLowerCase()).toMatch(/confirm|host process tools|stop it by/);
            expect(summary.toLowerCase()).toContain("state-service.lock");
            expect(summary.toLowerCase()).not.toContain("state service stop");
          } else {
            expect(summary.toLowerCase()).toContain("state service stop");
            expect(summary.toLowerCase()).toContain("retry");
          }
          if (entry.scope === "foreign") {
            expect(summary.toLowerCase()).toMatch(/another project|another root/);
          }
        }
        expect(processPort.spawnRequests).toHaveLength(0);
        expect(processPort.signals).toHaveLength(0);
        expect(serviceLockOf(serviceComposition)?.token).toBe("holder-token");
        expect(existsSync(join(base.stateRoot, "daemon.lock"))).toBe(false);
        const instance = readDaemonInstance(store);
        expect(instance.ok && instance.latest?.operation).toBeUndefined();
      } finally {
        removeRoot(base.root);
      }
    }
  }, 30_000);

  test("a reused pid with a different start time is stale: replaced without signalling the old pid", async () => {
    const base = newLifecycleBase("gh542-reused-pid");
    try {
      const serviceComposition = buildServiceComposition(base.hostRoot, base.serviceRoot);
      seedServiceLedger(serviceComposition, 1);
      writeServiceLock(serviceComposition, {
        token: "reused-token",
        pid: 8_202,
        processStartMs: 999,
        buildId: LIFECYCLE_BUILD,
        acquiredAtMs: 1,
      });
      const liveStart = 1_000;
      const freshPid = 8_203;
      const alive = new Set<number>([8_202, freshPid]);
      const processPort = recordingProcess({
        spawn: () => {
          writeServiceLock(serviceComposition, {
            token: "fresh-token",
            pid: freshPid,
            processStartMs: liveStart,
            buildId: LIFECYCLE_BUILD,
            acquiredAtMs: 1,
          });
          return { pid: freshPid };
        },
        isAlive: (pid) => alive.has(pid),
        startTimeMs: () => liveStart,
        signal: (pid) => {
          if (pid === freshPid) {
            alive.delete(freshPid);
            releaseStateServiceLock(
              createNodeServiceEdge(),
              serviceComposition.lockPath,
              "fresh-token",
            );
          }
          return { ok: true };
        },
      });
      const real = createStateServiceRuntime(serviceComposition);
      const counted = serviceRuntimeWithCounters(real);
      const { runtime } = lifecycleComposition({
        ...base,
        buildId: LIFECYCLE_BUILD,
        serviceRuntime: counted.runtime,
        socketProbe: async () => ({ ok: true, root: base.serviceRoot }),
        clock: steppingClock(),
        processPort: processPort.port,
      });
      const started = await runtime.start({ foreground: false });
      expect("data" in started).toBe(true);
      expect(processPort.spawnRequests).toHaveLength(1);
      expect(processPort.signals.some((entry) => entry.pid === 8_202)).toBe(false);
      expect(serviceLockOf(serviceComposition)?.token).toBe("fresh-token");
      const stopped = await runtime.stop({ mode: "immediate" });
      expect("data" in stopped).toBe(true);
      expect(processPort.signals).toEqual([{ pid: freshPid, signal: "SIGTERM" }]);
      expect(existsSync(join(base.stateRoot, "daemon.lock"))).toBe(false);
    } finally {
      removeRoot(base.root);
    }
  }, 30_000);

  test("a stop whose SIGTERM does not release the own-root lock reports a bounded failure without escalation or killing the holder", async () => {
    const base = newLifecycleBase("gh542-stop-unreleased");
    try {
      const serviceComposition = buildServiceComposition(base.hostRoot, base.serviceRoot);
      writeServiceLock(serviceComposition, {
        token: "unrel-lock",
        pid: 8_303,
        processStartMs: 1,
        buildId: LIFECYCLE_BUILD,
        acquiredAtMs: 1,
      });
      const clock = steppingClock();
      const processPort = recordingProcess({
        spawn: () => ({ code: "daemon.state-recovery-failed" }),
        isAlive: () => true,
        startTimeMs: () => 1,
        signal: () => ({ ok: true }),
      });
      const real = createStateServiceRuntime(serviceComposition);
      const counted = serviceRuntimeWithCounters(real);
      const { runtime } = lifecycleComposition({
        ...base,
        buildId: LIFECYCLE_BUILD,
        serviceRuntime: counted.runtime,
        socketProbe: async () => ({ ok: true, root: base.serviceRoot }),
        clock,
        processPort: processPort.port,
      });
      const started = await runtime.start({ foreground: false });
      expect("data" in started).toBe(true);
      const startedAt = clock.nowMs();
      const stopped = await runtime.stop({ mode: "immediate" });
      expect("error" in stopped).toBe(true);
      if ("error" in stopped) {
        expect(stopped.error.code).toBe("state.lock.busy");
        const summary = stopped.error.summary ?? "";
        expect(summary).toContain("8303");
        expect(summary.toLowerCase()).toContain("did not release");
        expect(summary.toLowerCase()).toContain("state service stop");
        expect(summary.toLowerCase()).toContain("retry");
      }
      expect(clock.elapsedSince(startedAt)).toBeGreaterThanOrEqual(5_000);
      expect(processPort.signals).toEqual([{ pid: 8_303, signal: "SIGTERM" }]);
      expect(processPort.signals.some((entry) => entry.signal === "SIGKILL")).toBe(false);
      expect(serviceLockOf(serviceComposition)?.token).toBe("unrel-lock");
      expect(existsSync(join(base.stateRoot, "daemon.lock"))).toBe(false);
    } finally {
      removeRoot(base.root);
    }
  }, 30_000);

  test("a daemon stop leaves a foreign or scope-less holder running and reports it without a signal", async () => {
    for (const scope of ["foreign", null] as const) {
      const base = newLifecycleBase(`gh542-stop-leave-${scope ?? "unknown"}`);
      try {
        const serviceComposition = buildServiceComposition(base.hostRoot, base.serviceRoot);
        seedServiceLedger(serviceComposition, 1);
        const real = createStateServiceRuntime(serviceComposition);
        const migrated = await real.migrate({ dryRun: false });
        expect("data" in migrated).toBe(true);
        const counted = serviceRuntimeWithCounters(real);
        const spawnedPid = 8_401;
        const alive = new Set<number>();
        const processPort = recordingProcess({
          spawn: () => {
            alive.add(spawnedPid);
            writeServiceLock(serviceComposition, {
              token: "own-token",
              pid: spawnedPid,
              processStartMs: 1,
              buildId: LIFECYCLE_BUILD,
              acquiredAtMs: 1,
            });
            return { pid: spawnedPid };
          },
          isAlive: (pid) => alive.has(pid),
          startTimeMs: () => 1,
          signal: () => ({ ok: true }),
        });
        const { runtime } = lifecycleComposition({
          ...base,
          buildId: LIFECYCLE_BUILD,
          serviceRuntime: counted.runtime,
          socketProbe: async () => ({ ok: true, root: base.serviceRoot }),
          clock: steppingClock(),
          processPort: processPort.port,
        });
        const started = await runtime.start({ foreground: false });
        expect("data" in started).toBe(true);
        alive.add(8_404);
        writeServiceLock(serviceComposition, {
          token: "foreign-token",
          pid: 8_404,
          processStartMs: 1,
          buildId: LIFECYCLE_BUILD,
          acquiredAtMs: 1,
          scope: scope === "foreign" ? "another-project-root-scope" : null,
        });
        const stopped = await runtime.stop({ mode: "immediate" });
        expect("error" in stopped).toBe(true);
        if ("error" in stopped) {
          expect(stopped.error.code).toBe("state.lock.busy");
          const summary = (stopped.error.summary ?? "").toLowerCase();
          expect(summary).toContain("8404");
          expect(summary).toContain("left the state service running");
          expect(summary).toContain("state service stop");
          expect(summary).toContain("retry");
        }
        expect(processPort.signals).toHaveLength(0);
        expect(serviceLockOf(serviceComposition)?.token).toBe("foreign-token");
        expect(existsSync(join(base.stateRoot, "daemon.lock"))).toBe(false);
      } finally {
        removeRoot(base.root);
      }
    }
  }, 30_000);

  test("repeated detached daemon starts extend past the legacy 20-poll window while the child is alive", async () => {
    const base = newLifecycleBase("gh542-detached-repeated");
    try {
      const clock = steppingClock();
      let round = 0;
      let sleepCount = 0;
      const spawnedPids = [9_101, 9_102];
      const built = lifecycleComposition({
        ...base,
        buildId: LIFECYCLE_BUILD,
        serviceRuntime: {
          status: async () => ({
            data: {
              running: false,
              root: base.serviceRoot,
              socket: join(base.hostRoot, "state-service.sock"),
              shards: [],
              service: { state: "not-running" as const, next: "state service start" },
              shard: { state: "migrated" as const },
            },
          }),
          migrate: async () => ({
            data: {
              result: "already-current" as const,
              snapshotsWritten: 0,
              alreadyFresh: true,
              shard: { state: "migrated" as const },
            },
          }),
        },
        socketProbe: async () => ({ ok: true, root: base.serviceRoot }),
        clock,
        processPort: recordingProcess({
          spawn: () => ({ pid: spawnedPids[round] ?? 9_103 }),
          isAlive: () => true,
        }).port,
      });
      const {
        stateServiceRuntime: _runtime,
        stateServiceSocketProbe: _probe,
        ...composition
      } = built.composition;
      const runtime = createDaemonCommandRuntime({
        ...composition,
        daemonEntry: "/usr/local/bin/jaiship",
      });
      const instanceOfRound = (): string => `detached-instance-${round + 1}`;
      clock.setOnSleep(async () => {
        sleepCount += 1;
        if (sleepCount === 25) {
          const instanceId = instanceOfRound();
          const acquiredAt = clock.nowIso();
          const appended = appendDaemonInstance(built.store, "fence-detached", {
            schema: DAEMON_INSTANCE_PAYLOAD_SCHEMA,
            instanceId,
            pid: spawnedPids[round] ?? 9_103,
            scope: daemonScopeDigest(base.serviceRoot),
            lockToken: `lock-detached-${round + 1}`,
            operation: "acquired",
            acquiredAt,
            heartbeatAt: acquiredAt,
            recordedAt: acquiredAt,
          });
          expect(appended.ok).toBe(true);
          const beat = appendDaemonHeartbeat(built.store, "fence-detached", {
            schema: DAEMON_HEARTBEAT_PAYLOAD_SCHEMA,
            instanceId,
            ordinal: 1,
            beatAt: acquiredAt,
            uptimeMs: 0,
            queueDepth: 0,
            laneCounts: { delivering: 0, idle: 0, parked: 0, failed: 0 },
            cursor: 0,
            recordedAt: acquiredAt,
          });
          expect(beat.ok).toBe(true);
        }
      });
      const first = await runtime.start({ foreground: false });
      expect("data" in first).toBe(true);
      expect(sleepCount).toBe(25);
      const released = appendDaemonInstance(built.store, "fence-detached", {
        schema: DAEMON_INSTANCE_PAYLOAD_SCHEMA,
        instanceId: instanceOfRound(),
        pid: spawnedPids[0] ?? 9_101,
        scope: daemonScopeDigest(base.serviceRoot),
        lockToken: "lock-detached-1",
        operation: "released",
        releaseReason: "immediate",
        acquiredAt: clock.nowIso(),
        heartbeatAt: clock.nowIso(),
        recordedAt: clock.nowIso(),
      });
      expect(released.ok).toBe(true);
      round = 1;
      sleepCount = 0;
      const second = await runtime.start({ foreground: false });
      expect("data" in second).toBe(true);
      expect(sleepCount).toBe(25);
      const data = second.data as { instance?: { pid?: number } };
      expect(data.instance?.pid).toBe(9_102);
    } finally {
      removeRoot(base.root);
    }
  }, 30_000);

  test("a detached daemon start whose child never acquires wait its lifecycle window, settles the child with one SIGTERM and reports the timeout", async () => {
    const base = newLifecycleBase("gh542-detached-settle");
    try {
      const clock = steppingClock();
      let sleeps = 0;
      clock.setOnSleep(() => {
        sleeps += 1;
      });
      const spawnedPid = 9_201;
      const alive = new Set<number>([spawnedPid]);
      const processPort = recordingProcess({
        spawn: () => ({ pid: spawnedPid }),
        isAlive: (pid) => alive.has(pid),
        signal: (pid, signal) => {
          if (pid === spawnedPid && signal === "SIGTERM") alive.delete(pid);
          return { ok: true };
        },
      });
      const built = lifecycleComposition({
        ...base,
        buildId: LIFECYCLE_BUILD,
        serviceRuntime: {
          status: async () => ({
            data: {
              running: false,
              root: base.serviceRoot,
              socket: join(base.hostRoot, "state-service.sock"),
              shards: [],
              service: { state: "not-running" as const, next: "state service start" },
              shard: { state: "migrated" as const },
            },
          }),
          migrate: async () => ({
            data: {
              result: "already-current" as const,
              snapshotsWritten: 0,
              alreadyFresh: true,
              shard: { state: "migrated" as const },
            },
          }),
        },
        socketProbe: async () => ({ ok: true, root: base.serviceRoot }),
        clock,
        processPort: processPort.port,
      });
      const {
        stateServiceRuntime: _runtime,
        stateServiceSocketProbe: _probe,
        ...composition
      } = built.composition;
      const runtime = createDaemonCommandRuntime({
        ...composition,
        daemonEntry: "/usr/local/bin/jaiship",
      });
      const started = await runtime.start({ foreground: false });
      expect("error" in started).toBe(true);
      if ("error" in started) {
        expect(started.error.code).toBe("daemon.state-recovery-failed");
        expect(started.error.summary).toContain("resident-readiness-timeout");
      }
      expect(sleeps).toBe(600);
      expect(processPort.signals).toEqual([{ pid: spawnedPid, signal: "SIGTERM" }]);
      expect(processPort.signals.some((entry) => entry.signal === "SIGKILL")).toBe(false);
      expect(alive.has(spawnedPid)).toBe(false);
    } finally {
      removeRoot(base.root);
    }
  }, 30_000);

  test("production daemon start probes its own-root lock and socket in process with no bun or node on PATH", async () => {
    const resolved = resolveBrandIdentity({ workingName: "jaiship" });
    if (!resolved.ok) throw new Error("jaiship brand did not resolve");
    const brand = resolved.value;
    const stateDirEnv = `${brand.environmentPrefix.replace(/_+$/u, "").toUpperCase()}_STATE_DIR`;
    const base = mkdtempSync(join(process.cwd(), "tmp/tmpdir/gh542-path-free-"));
    let serverProcess: ReturnType<typeof spawn> | undefined;
    try {
      const repo = createRepository(base, "repo");
      const home = join(base, "home");
      const hostRoot = join(base, "host");
      const emptyBin = join(base, "empty-bin");
      for (const directory of [home, hostRoot, emptyBin]) {
        mkdirSync(directory, { recursive: true, mode: 0o700 });
        chmodSync(directory, 0o700);
      }
      const environment = { HOME: home, PATH: emptyBin, [stateDirEnv]: hostRoot };
      const stateRoot = productionStateRoot({
        environment,
        cwd: repo,
        homeDirectory: home,
        brand,
      });
      mkdirSync(stateRoot, { recursive: true, mode: 0o700 });
      chmodSync(stateRoot, 0o700);
      writeFileSync(
        join(stateRoot, "header.default.json"),
        `${JSON.stringify({ schemaVersion: STATE_SCHEMA_VERSION })}\n`,
        { mode: 0o600 },
      );
      writeFileSync(
        join(stateRoot, "ledger.default.jsonl"),
        `${JSON.stringify(buildRecord("park", "key-1", 1, { sequence: 1 }))}\n`,
        { mode: 0o600 },
      );
      const program = createProductionComposer({
        harnessVersionProbe: async () => ({
          status: "answered" as const,
          stdout: "opencode v2.3.2",
        }),
        environment,
        cwd: repo,
        homeDirectory: home,
        workingName: brand.binaryName,
        processId: process.pid,
        daemonEntry: "/usr/local/bin/jaiship",
        ownsInstallation: true,
      })(brand);
      const definition = program.commands.daemon;
      expect(definition).toBeDefined();
      if (definition === undefined) throw new Error("daemon is not mounted");

      const serviceBuildId = buildTokenOf(injectedBuildIdentity());
      const socketPath = join(hostRoot, "state-service.sock");
      const lockPath = join(hostRoot, STATE_SERVICE_LOCK_NAME);
      // The synchronous client exchange blocks this event loop, so the real
      // state service runs in its own process while the production handler
      // under test composes and probes with no PATH runtime.
      let serverErr = "";
      const startedService = spawn(
        process.execPath,
        [
          join(process.cwd(), "packages", "cli", "bin", "jaiship.ts"),
          "--json",
          "state",
          "service",
          "start",
          "--foreground",
        ],
        {
          cwd: repo,
          env: environment,
          stdio: ["ignore", "ignore", "pipe"],
        },
      );
      serverProcess = startedService;
      startedService.stderr?.on("data", (chunk: Buffer) => {
        serverErr += chunk.toString("utf8");
      });
      const serviceDeadline = Date.now() + 10_000;
      for (;;) {
        const lock = readStateServiceLock(createNodeServiceEdge(), lockPath);
        if (lock?.buildId === serviceBuildId && existsSync(socketPath)) break;
        if (startedService.exitCode !== null) {
          throw new Error(`fixture state service exited early: ${serverErr}`);
        }
        if (Date.now() >= serviceDeadline) {
          throw new Error(`fixture state service did not start: ${serverErr}`);
        }
        await new Promise((resolve) => setTimeout(resolve, 50));
      }

      const outcome = (await definition.handler({
        command: "daemon",
        flags: { "--foreground": true },
        argv: ["daemon", "start", "--foreground"],
        positionals: ["start"],
        brand,
      } as never)) as { readonly data?: Record<string, unknown>; readonly error?: unknown };
      expect(outcome.error, serverErr).toBeUndefined();
      expect(outcome.data).toBeDefined();
      expect(typeof outcome.data?.instance).toBe("object");
    } finally {
      if (serverProcess !== undefined) {
        serverProcess.kill("SIGKILL");
      }
      rmSync(base, { recursive: true, force: true });
    }
  }, 30_000);

  test("the state-service unit keeps its delivered independent shape", () => {
    const unit = renderStateServiceUnit({
      binary: "/usr/local/bin/jaiship",
      stateDirectory: "/state-root",
      environmentName: "JAISHIP_STATE_DIR",
      unit: stateServiceUnitName("jaiship"),
    });
    expect(unit).toContain("Type=simple");
    expect(unit).toContain("ExecStart=/usr/local/bin/jaiship state service start --foreground");
    expect(unit).toContain("Restart=on-failure");
    expect(unit).toContain("KillMode=process");
    expect(unit).not.toContain("PartOf");
    expect(unit).not.toContain("BindsTo");
    expect(unit).not.toContain("Requires=");
  }, 30_000);
});

// ---------------------------------------------------------------------------
// GH-565 AC-13 / TC-13 — resident-daemon landing duty cadence and composed
// mergeCodePath, bounded open-request enumeration, and daemon merge-absence.
// ---------------------------------------------------------------------------

describe("GH-565 resident-daemon landing duty", () => {
  test("the injected landingPass runs only after daemon.heartbeat-cycle and again on the next cycle", async () => {
    const { root, store, lock, timer } = fixture();
    try {
      const calls: number[] = [];
      const runtime = createDaemonRuntime({
        store,
        lock,
        clock: timer,
        settings: { ...settings(root), heartbeatIntervalMs: 5_000, heartbeatCycleMs: 60_000 },
        restartBound: 3,
        recover: recovery(),
        newFenceToken: () => "fence-landing-cadence",
        newLockToken: () => "lock-landing-cadence",
        newInstanceId: () => "instance-landing-cadence",
        pid: 4242,
        landingPass: async () => {
          calls.push(timer.nowMs());
          return { ok: true };
        },
      });
      const started = await runtime.start();
      expect(started.ok).toBe(true);
      await runtime.tick();
      expect(calls).toHaveLength(0);
      timer.advance(30_000);
      await runtime.tick();
      expect(calls).toHaveLength(0);
      timer.advance(30_001);
      const firstCycle = await runtime.tick();
      expect(calls).toHaveLength(1);
      expect(firstCycle.ok && firstCycle.landing).toEqual({ ok: true });
      timer.advance(60_000);
      const secondCycle = await runtime.tick();
      expect(calls).toHaveLength(2);
      expect(secondCycle.ok && secondCycle.landing).toEqual({ ok: true });
      await runtime.stop("immediate");
    } finally {
      removeRoot(root);
    }
  }, 30_000);

  test("the composed daemon runtime reports mergeCodePath present with a landing pass and absent without", async () => {
    const { root, store, lock, timer } = fixture();
    try {
      const compositionFor = (withLanding: boolean): DaemonComposition => ({
        store,
        lock,
        settings: settings(root),
        restartBound: 3,
        stateDirectory: root,
        unit: "ados.service",
        binary: "ados",
        environmentName: "ADOS_STATE_DIR",
        clock: timer,
        newFenceToken: (() => {
          let n = 0;
          return () => {
            n += 1;
            return `fence-${n}`;
          };
        })(),
        newLockToken: (() => {
          let n = 0;
          return () => {
            n += 1;
            return `lock-${n}`;
          };
        })(),
        newInstanceId: (() => {
          let n = 0;
          return () => {
            n += 1;
            return `instance-${n}`;
          };
        })(),
        ...(withLanding ? { landingPass: async () => ({ ok: true }) } : {}),
      });
      const withRuntime = createDaemonCommandRuntime(compositionFor(true));
      const withStatus = await withRuntime.status({ live: false });
      expect(withStatus).toHaveProperty("data");
      expect((withStatus as { data?: { mergeCodePath?: string } }).data?.mergeCodePath).toBe(
        "present",
      );
      const withoutRuntime = createDaemonCommandRuntime(compositionFor(false));
      const withoutStatus = await withoutRuntime.status({ live: false });
      expect(withoutStatus).toHaveProperty("data");
      expect((withoutStatus as { data?: { mergeCodePath?: string } }).data?.mergeCodePath).toBe(
        "absent",
      );
    } finally {
      removeRoot(root);
    }
  }, 30_000);

  test("the bounded open-request enumeration reads at most 100 requests and runs the landing pass per folded pr change at its sourceHeadSha", async () => {
    const validHead = "a".repeat(40);
    const otherHead = "b".repeat(40);
    const lateHead = "c".repeat(40);
    const limits: number[] = [];
    const runs: { readonly ref: string; readonly headSha?: string }[] = [];
    const items = [
      { sourceRef: "feat/GH-565/engine-owned-landing", sourceHeadSha: validHead },
      { sourceRef: "fix/GH-566/other-change", sourceHeadSha: otherHead },
      { sourceRef: "chore/GH-567/not-pr", sourceHeadSha: "d".repeat(40) },
      { sourceRef: "feat/GH-568/bad-head", sourceHeadSha: "not-a-sha" },
      { sourceRef: "not-a-branch", sourceHeadSha: validHead },
      ...Array.from({ length: 110 }, (_, index) => ({
        sourceRef: `feat/GH-${String(700 + index)}/bulk`,
        sourceHeadSha: lateHead,
      })),
    ];
    const outcome = await enumerateDaemonLandingPass({
      listOpenRequests: async (limit) => {
        limits.push(limit);
        return { ok: true as const, value: { items } };
      },
      foldedStateOf: (ref) => (ref === "GH-565" || ref === "GH-566" ? "pr" : "review"),
      runLandingPass: async (ref, options) => {
        runs.push({ ref, ...(options?.headSha === undefined ? {} : { headSha: options.headSha }) });
        return { outcome: "recorded", changeRef: ref };
      },
    });
    expect(limits).toEqual([100]);
    expect(outcome).toMatchObject({ ok: true, evaluated: 2 });
    expect(runs).toEqual([
      { ref: "GH-565", headSha: validHead },
      { ref: "GH-566", headSha: otherHead },
    ]);
  }, 30_000);

  test("the daemon runtime and composition modules add no merge import edge", () => {
    for (const relative of [
      "packages/core/src/app/daemon-runtime.ts",
      "packages/cli/src/daemon-compose.ts",
    ]) {
      const source = readFileSync(join(process.cwd(), relative), "utf8");
      expect(source).not.toMatch(/(?:from\s+|import\()\s*["'][^"']*merge[^"']*["']/u);
    }
  }, 30_000);
});
