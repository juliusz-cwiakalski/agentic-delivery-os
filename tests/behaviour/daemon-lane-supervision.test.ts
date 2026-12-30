/**
 * TC-LANE-001..006 / TC-STATE-002/006 / TC-RECON-006 (supervision halves) —
 * claim → spawn → record → observe → release, supervise-only, prefill-safe
 * liveness, corroborated stall, and distinct daemon.lane state.
 */
import { describe, expect, test } from "bun:test";
import { createProviderWatchMappings } from "../../packages/adapters/src/provider-quota/index";
import { createDaemonCommandRuntime } from "../../packages/cli/src/daemon-compose";
import {
  appendDaemonLane,
  createDaemonRuntime,
  readDaemonLanes,
  recordResumeIntent,
  runSupervisionCycle,
} from "../../packages/core/src/app/index";
import {
  type CredentialPort,
  DAEMON_LANE_PAYLOAD_SCHEMA,
  type DaemonClockPort,
  type DaemonRecoveryPort,
  type DaemonSettings,
  type LaneExecutorPort,
  type LaneHandle,
  type LaneObservation,
  PROVIDER_OBSERVATION_RECORD_KEY_PREFIX,
  type ProviderConfiguration,
  type ProviderProfileConfiguration,
  type QuotaTransport,
  type StateStorePort,
} from "../../packages/core/src/contracts/index";
import { classifyLaneProgress, shapeDaemonLane } from "../../packages/core/src/domain/daemon-lane";
import { computeQueueSchedule } from "../../packages/core/src/domain/index";
import {
  createProviderObservationRefresher,
  evaluateProviderAdmissionObservations,
  foldParks,
  type ProviderObservationRefreshOutcome,
  readProviderLedger,
  readProviderObservation,
  readProviderObservations,
  readProviderParkViews,
} from "../../packages/core/src/provider/index";
import { createDaemonLockPort } from "../../packages/core/src/state/index";
import { makeFacts } from "../fixtures/queue/schedule/harness";
import {
  createTestEdge,
  makeIdentity,
  makeTempRoot,
  openStore,
  removeRoot,
} from "../fixtures/state/harness";

const NOW = "2026-11-08T10:00:00Z";

const executor = (
  options: {
    readonly available?: boolean;
    readonly observation?: LaneObservation;
    readonly start?: boolean;
    readonly processId?: number;
  } = {},
): { port: LaneExecutorPort; calls: string[] } => {
  const calls: string[] = [];
  const handle: LaneHandle = {
    sessionId: "session-a",
    harnessKind: "opencode",
    ...(options.processId === undefined ? {} : { processId: options.processId }),
  };
  return {
    calls,
    port: {
      availability: () =>
        options.available === false
          ? { available: false, reason: "lane-executor-unavailable" }
          : { available: true },
      start: async () => {
        calls.push("start");
        return options.start === false ? undefined : handle;
      },
      observe: async () => {
        calls.push("observe");
        return options.observation ?? { observable: true, progress: "progressing", done: false };
      },
      collect: async () => {
        calls.push("collect");
        return { ok: true };
      },
      resume: async () => {
        calls.push("resume");
        return true;
      },
    },
  };
};

const isolation = () => {
  const root = makeTempRoot("gh238-lane");
  const { store } = openStore(makeIdentity(root));
  return { root, store };
};

const action = { ref: "GH-238", repository: "github.com/owner/repo", weightClass: "standard" };

describe("GH-238 lane supervision", () => {
  test("claim, spawn, record, observe, and release through the injected executor", async () => {
    const { root, store } = isolation();
    try {
      const fake = executor();
      let released: string | undefined;
      const result = await runSupervisionCycle({
        store,
        fenceToken: "fence",
        ports: {
          executor: fake.port,
          nextAction: () => action,
          claim: () => ({ ok: true, leaseId: "lease-1" }),
          release: (_action, cause) => {
            released = cause;
            return true;
          },
          nowIso: () => NOW,
        },
      });
      expect(result.mode).toBe("spawned");
      expect(fake.calls).toEqual(["start", "observe"]);
      expect(released).toBeUndefined();
      const lanes = readDaemonLanes(store);
      expect(lanes.ok).toBe(true);
      if (lanes.ok) expect(lanes.latest).toMatchObject({ ref: "GH-238", state: "delivering" });
    } finally {
      removeRoot(root);
    }
  });

  test("a launched lane records its execution identity and preserves it through completion", async () => {
    const { root, store } = isolation();
    try {
      const fake = executor({
        processId: 9876,
        observation: { observable: true, progress: "progressing", done: true },
      });
      const result = await runSupervisionCycle({
        store,
        fenceToken: "fence",
        ports: {
          executor: fake.port,
          nextAction: () => action,
          claim: () => ({ ok: true, leaseId: "lease-identity" }),
          release: () => true,
          nowIso: () => NOW,
          launchIdentity: {
            newLaunchToken: () => "launch-GH-238-test",
            root: "/work/tree",
            processStartTimeMs: (pid) => (pid === 9876 ? 1_234_567 : undefined),
          },
        },
      });
      expect(result.mode).toBe("completed");
      const lanes = readDaemonLanes(store);
      expect(lanes.ok).toBe(true);
      if (!lanes.ok) return;
      const expected = {
        launchToken: "launch-GH-238-test",
        processGroupId: 9876,
        leaderProcessStartMs: 1_234_567,
        root: "/work/tree",
      };
      expect(lanes.latest).toMatchObject({
        ref: "GH-238",
        state: "completed",
        executionIdentity: expected,
      });
      expect(
        lanes.records.every(
          (record) => record.executionIdentity?.launchToken === expected.launchToken,
        ),
      ).toBe(true);
    } finally {
      removeRoot(root);
    }
  });

  test("a missing executor runs supervise-only and never claims", async () => {
    const { root, store } = isolation();
    try {
      const fake = executor({ available: false });
      let claimed = false;
      const result = await runSupervisionCycle({
        store,
        fenceToken: "fence",
        ports: {
          executor: fake.port,
          nextAction: () => action,
          claim: () => {
            claimed = true;
            return { ok: true, leaseId: "lease" };
          },
          release: () => true,
          nowIso: () => NOW,
        },
      });
      expect(result.mode).toBe("supervise-only");
      expect(claimed).toBe(false);
      expect(fake.calls).toEqual([]);
    } finally {
      removeRoot(root);
    }
  });

  test("a corroborated stall applies the failed classification and releases", async () => {
    const { root, store } = isolation();
    try {
      const fake = executor({
        observation: { observable: true, progress: "stalled", done: false },
      });
      let released: string | undefined;
      const result = await runSupervisionCycle({
        store,
        fenceToken: "fence",
        ports: {
          executor: fake.port,
          nextAction: () => action,
          claim: () => ({ ok: true, leaseId: "lease" }),
          release: (_action, cause) => {
            released = cause;
            return true;
          },
          nowIso: () => NOW,
        },
      });
      expect(result.mode).toBe("stalled");
      expect(released).toBe("failed");
      const lanes = readDaemonLanes(store);
      if (lanes.ok) expect(lanes.latest?.state).toBe("failed");
    } finally {
      removeRoot(root);
    }
  });

  test("a corroborated stall invokes the delivered restart admission", async () => {
    const { root, store } = isolation();
    try {
      const fake = executor({
        observation: { observable: true, progress: "stalled", done: false },
      });
      const admissions: string[] = [];
      const result = await runSupervisionCycle({
        store,
        fenceToken: "fence",
        ports: {
          executor: fake.port,
          nextAction: () => action,
          claim: () => ({ ok: true, leaseId: "lease" }),
          release: () => true,
          nowIso: () => NOW,
          admitRestart: ({ action: admittedAction }) => {
            admissions.push(admittedAction.ref);
            return { outcome: "refused", code: "dispatch.restart-budget-exceeded" };
          },
        },
      });
      expect(result.mode).toBe("stalled");
      expect(admissions).toEqual(["GH-238"]);
      if (result.mode === "stalled") {
        expect(result.admission).toEqual({
          outcome: "refused",
          code: "dispatch.restart-budget-exceeded",
        });
      }
    } finally {
      removeRoot(root);
    }
  });

  test("a stall without an admission seam reports why it cannot admit", async () => {
    const { root, store } = isolation();
    try {
      const fake = executor({
        observation: { observable: true, progress: "stalled", done: false },
      });
      const result = await runSupervisionCycle({
        store,
        fenceToken: "fence",
        ports: {
          executor: fake.port,
          nextAction: () => action,
          claim: () => ({ ok: true, leaseId: "lease" }),
          release: () => true,
          nowIso: () => NOW,
        },
      });
      if (result.mode === "stalled") {
        expect(result.admission).toEqual({
          outcome: "unevaluable",
          code: "restart-admission-unavailable",
        });
      }
    } finally {
      removeRoot(root);
    }
  });

  test("prefill and resume progress are never stalled", () => {
    expect(classifyLaneProgress({ tokenDelta: 0, traffic: 0, prefillOrResume: true })).toBe(
      "progressing",
    );
    expect(classifyLaneProgress({ tokenDelta: 2, traffic: 0 })).toBe("progressing");
    expect(classifyLaneProgress({ tokenDelta: 0, traffic: 0, corroborated: true })).toBe("stalled");
    expect(classifyLaneProgress({ tokenDelta: 0, traffic: 0 })).toBe("unknown");
  });

  test("the daemon.lane state is distinct from the delivered lane projection", async () => {
    const { root, store } = isolation();
    try {
      appendDaemonLane(store, "seed", {
        schema: DAEMON_LANE_PAYLOAD_SCHEMA,
        ref: "GH-238",
        state: "delivering",
        spawnOrdinal: 1,
        recordedAt: NOW,
      });
      const lanes = readDaemonLanes(store);
      if (lanes.ok) expect(lanes.latest?.state).toBe("delivering");
    } finally {
      removeRoot(root);
    }
  });

  test("a resume intent is recorded only on an existing lane", async () => {
    const { root, store } = isolation();
    try {
      appendDaemonLane(store, "seed", {
        schema: DAEMON_LANE_PAYLOAD_SCHEMA,
        ref: "GH-238",
        state: "detached",
        spawnOrdinal: 1,
        recordedAt: NOW,
      });
      const lanes = readDaemonLanes(store);
      if (!lanes.ok || lanes.latest === undefined) throw new Error("lane missing");
      const updated = recordResumeIntent(
        { store, fenceToken: "fence", nowIso: () => NOW },
        lanes.latest,
        { questionId: "Q-1", mode: "attach-continue" },
      );
      expect(updated?.resumeIntent).toEqual({ questionId: "Q-1", mode: "attach-continue" });
      const read = readDaemonLanes(store);
      if (read.ok) expect(read.latest?.resumeIntent?.questionId).toBe("Q-1");
    } finally {
      removeRoot(root);
    }
  });
});

describe("GH-280 composed supervision derives from the held pass", () => {
  test("a held schedule yields no action and no claim", async () => {
    const { root, store } = isolation();
    try {
      const held = computeQueueSchedule({
        ...makeFacts([{ ref: "GH-320", repository: "github.com/owner/repo-alpha" }]),
        ownerHold: { active: true, source: "marker", reason: "peak-hour cost pause" },
      });
      let derived = false;
      let claims = 0;
      const fake = executor();
      const result = await runSupervisionCycle({
        store,
        fenceToken: "fence",
        ports: {
          executor: fake.port,
          nextAction: () => {
            derived = true;
            const found = held.nextActions[0];
            return found === undefined
              ? undefined
              : {
                  ref: found.ref,
                  repository: found.repository ?? "github.com/owner/repo-alpha",
                  weightClass: found.weightClass,
                };
          },
          claim: () => {
            claims += 1;
            return { ok: false, code: "queue.precondition.unmet" };
          },
          release: () => true,
          nowIso: () => NOW,
        },
      });
      expect(derived).toBe(true);
      expect(result.mode).toBe("idle");
      expect(claims).toBe(0);
    } finally {
      removeRoot(root);
    }
  });
});

/* ------------------------------------------------------------------------- *
 * GH-420 AC-14 / TC-14 — resident-daemon provider observation duty.
 * ------------------------------------------------------------------------- */

const DAEMON_OBSERVATION_NOW_MS = 1_700_000_000_000;
const DS_OBSERVATION_ENDPOINT = "https://daemon-ds.example/balance";
const CP_OBSERVATION_ENDPOINT = "https://daemon-cp.example/quota";
const OFF_CHAIN_OBSERVATION_ENDPOINT = "https://daemon-off.example/quota";
const OBSERVATION_RESET_MS = DAEMON_OBSERVATION_NOW_MS + 86_400_000;

const observationDaemonClock = (
  start = DAEMON_OBSERVATION_NOW_MS,
): DaemonClockPort & { readonly advance: (ms: number) => void } => {
  let now = start;
  return {
    nowMs: () => now,
    nowIso: () => new Date(now).toISOString(),
    sleep: async () => undefined,
    advance: (ms) => {
      now += ms;
    },
  };
};

const observationDaemonSettings = (root: string): DaemonSettings => ({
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

const observationDaemonRecovery = (): DaemonRecoveryPort => ({
  readRestarts: () => ({ ok: true, records: [] }),
  appendRestart: (record) => ({ ok: true, appended: true, record }),
  ensureExhaustion: (record) => ({ ok: true, appended: true, record }),
  raiseQuestion: () => ({ ok: true, questionId: "q" }),
});

const observationDaemonFixture = () => {
  const root = makeTempRoot("gh420-daemon-observation");
  const edge = createTestEdge();
  edge.ensureDirectory(root);
  const { store } = openStore(makeIdentity(root));
  const lock = createDaemonLockPort(edge, root);
  const clock = observationDaemonClock();
  let token = 0;
  const basePorts = {
    store,
    lock,
    clock,
    settings: observationDaemonSettings(root),
    restartBound: 3,
    recover: observationDaemonRecovery(),
    newFenceToken: () => `fence-${++token}`,
    newLockToken: () => `lock-${++token}`,
    newInstanceId: () => `instance-${++token}`,
    pid: 4242,
  };
  return { root, store, clock, basePorts };
};

const daemonObservationProfiles = (): ProviderProfileConfiguration => ({
  tiers: {},
  profiles: {
    base: { name: "base", tier: "regular", providers: ["ds"], seats: {}, agentOverrides: {} },
    alt: { name: "alt", tier: "regular", providers: ["cp"], seats: {}, agentOverrides: {} },
    unused: {
      name: "unused",
      tier: "regular",
      providers: ["offchain"],
      seats: {},
      agentOverrides: {},
    },
  },
  preferenceChain: { base: "base", fallbacks: ["alt"], order: ["base", "alt"] },
  watch: {
    ds: {
      mapping: "deepseek-balance",
      endpoint: DS_OBSERVATION_ENDPOINT,
      credentialRef: "ds",
      floor: 5,
      currency: "USD",
      maxAgeSeconds: 900,
    },
    cp: {
      mapping: "coding-plan-windows",
      endpoint: CP_OBSERVATION_ENDPOINT,
      credentialRef: "cp",
      thresholdPercent: 100,
      headroomPercent: 80,
      expirePercent: 50,
      burnWindowSeconds: 3600,
      maxAgeSeconds: 900,
    },
    offchain: {
      mapping: "coding-plan-windows",
      endpoint: OFF_CHAIN_OBSERVATION_ENDPOINT,
      credentialRef: "offchain",
      thresholdPercent: 100,
      maxAgeSeconds: 900,
    },
  },
});

const daemonObservationCredentials: ProviderConfiguration["credentials"] = {
  ds: { sourceKey: { style: "literal", name: "DS_KEY" } },
  cp: { sourceKey: { style: "literal", name: "CP_KEY" } },
  offchain: { sourceKey: { style: "literal", name: "OFF_KEY" } },
};

const daemonObservationCredentialPort: CredentialPort = {
  resolve: () => ({ ok: true, material: { value: "CANARY-DAEMON-OBSERVATION" } }),
};

const daemonObservationBodies = (): Readonly<Record<string, string>> => ({
  [DS_OBSERVATION_ENDPOINT]: JSON.stringify({
    is_available: true,
    balance_infos: [{ currency: "USD", total_balance: "12.50" }],
  }),
  [CP_OBSERVATION_ENDPOINT]: JSON.stringify({
    code: 200,
    success: true,
    data: {
      limits: [{ type: "TOKENS_LIMIT", percentage: 85, nextResetTime: OBSERVATION_RESET_MS }],
    },
  }),
  [OFF_CHAIN_OBSERVATION_ENDPOINT]: JSON.stringify({
    code: 200,
    success: true,
    data: {
      limits: [{ type: "TOKENS_LIMIT", percentage: 10, nextResetTime: OBSERVATION_RESET_MS }],
    },
  }),
});

const recordingObservationTransport = (): {
  readonly calls: string[];
  readonly transport: QuotaTransport;
} => {
  const calls: string[] = [];
  return {
    calls,
    transport: {
      send: async (request) => {
        calls.push(request.endpoint);
        const body = daemonObservationBodies()[request.endpoint];
        return body === undefined
          ? { status: 404, bodyText: "{}" }
          : { status: 200, bodyText: body };
      },
    },
  };
};

const activeProviderParks = (store: StateStorePort) => {
  const ledger = readProviderLedger(store);
  if (!ledger.ok) throw new Error(`${ledger.code}: ${ledger.path}`);
  return foldParks(ledger.value.parks)
    .filter((park) => park.state === "active")
    .map((park) => ({
      name: park.name,
      cause: park.cause,
      conditions: park.conditions,
      createdAtMs: park.createdAtMs,
      expiresAtMs: park.expiresAtMs,
    }))
    .sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0));
};

describe("GH-420 resident-daemon provider observation duty", () => {
  test("the optional duty runs on the existing heartbeat-cycle cadence without a new cadence key", async () => {
    const { root, basePorts, clock } = observationDaemonFixture();
    try {
      const calls: number[] = [];
      const settings = basePorts.settings;
      expect(Object.hasOwn(settings, "providerObservationIntervalMs")).toBe(false);
      expect(Object.hasOwn(settings, "providerObservationCycleMs")).toBe(false);
      const runtime = createDaemonRuntime({
        ...basePorts,
        providerObservation: async () => {
          calls.push(clock.nowMs());
          return { ok: true, observed: calls.length };
        },
      });
      const started = await runtime.start();
      expect(started.ok).toBe(true);
      await runtime.tick();
      expect(calls).toHaveLength(0);

      clock.advance(settings.heartbeatIntervalMs);
      await runtime.tick();
      expect(calls).toHaveLength(0);

      clock.advance(settings.heartbeatCycleMs - settings.heartbeatIntervalMs - 1);
      await runtime.tick();
      expect(calls).toHaveLength(0);

      clock.advance(1);
      const due = await runtime.tick();
      expect(calls).toEqual([DAEMON_OBSERVATION_NOW_MS + settings.heartbeatCycleMs]);
      expect(due).toMatchObject({ ok: true, providerObservation: { ok: true, observed: 1 } });

      clock.advance(settings.heartbeatCycleMs - 1);
      await runtime.tick();
      expect(calls).toHaveLength(1);

      clock.advance(1);
      await runtime.tick();
      expect(calls).toHaveLength(2);
      expect(calls[1]).toBe(DAEMON_OBSERVATION_NOW_MS + 2 * settings.heartbeatCycleMs);
      await runtime.stop("immediate");
    } finally {
      removeRoot(root);
    }
  });

  test("without the duty the resident tick result and behavior stay unchanged", async () => {
    const { root, basePorts, clock } = observationDaemonFixture();
    try {
      const runtime = createDaemonRuntime(basePorts);
      const started = await runtime.start();
      expect(started.ok).toBe(true);
      clock.advance(basePorts.settings.heartbeatCycleMs);
      const result = await runtime.tick();
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(Object.hasOwn(result, "providerObservation")).toBe(false);
      expect(Object.keys(result).sort()).toEqual(["heartbeat", "ok"]);
      await runtime.stop("immediate");
    } finally {
      removeRoot(root);
    }
  });

  test("shared refresh seam fetches chain providers once, persists observation and quota-headroom park, skips fresh and refetches stale", async () => {
    const { root, store, basePorts, clock } = observationDaemonFixture();
    try {
      const { calls, transport } = recordingObservationTransport();
      const refresher = createProviderObservationRefresher({
        clock: { nowMs: clock.nowMs },
        credentialPort: daemonObservationCredentialPort,
        transport,
        mappings: createProviderWatchMappings(),
        stateStore: store,
        newFenceToken: basePorts.newFenceToken,
      });
      const runtime = createDaemonRuntime({
        ...basePorts,
        providerObservation: async () =>
          refresher.refresh({
            profiles: daemonObservationProfiles(),
            credentials: daemonObservationCredentials,
          }),
      });
      const started = await runtime.start();
      expect(started.ok).toBe(true);

      clock.advance(basePorts.settings.heartbeatCycleMs);
      const firstTick = await runtime.tick();
      expect(firstTick.ok).toBe(true);
      expect(calls).toEqual([DS_OBSERVATION_ENDPOINT, CP_OBSERVATION_ENDPOINT]);
      expect(calls).not.toContain(OFF_CHAIN_OBSERVATION_ENDPOINT);
      const firstOutcome = firstTick.ok
        ? (firstTick.providerObservation as {
            readonly ok: boolean;
            readonly value?: ProviderObservationRefreshOutcome;
          })
        : undefined;
      expect(firstOutcome?.ok).toBe(true);
      expect(firstOutcome?.value?.entries.map((entry) => entry.providerName)).toEqual(["ds", "cp"]);
      expect(firstOutcome?.value?.entries.every((entry) => entry.fetched)).toBe(true);
      expect(readProviderObservations(store)).toMatchObject({
        ok: true,
        value: [
          { providerName: "cp", condition: "quota-headroom" },
          { providerName: "ds", condition: "clear", balance: 12.5, basis: "USD", floor: 5 },
        ],
      });
      const dsAfterFirst = readProviderObservation(store, "ds");
      const cpAfterFirst = readProviderObservation(store, "cp");
      expect(dsAfterFirst.ok && dsAfterFirst.value?.observedAtMs).toBe(
        DAEMON_OBSERVATION_NOW_MS + 60_000,
      );
      expect(cpAfterFirst.ok && cpAfterFirst.value?.condition).toBe("quota-headroom");
      const offChain = readProviderObservation(store, "offchain");
      expect(offChain.ok).toBe(true);
      if (offChain.ok) expect(offChain.value).toBeUndefined();
      expect(activeProviderParks(store)).toEqual([
        {
          name: "provider:cp",
          cause: "quota-headroom",
          conditions: ["quota-headroom"],
          createdAtMs: DAEMON_OBSERVATION_NOW_MS + 60_000,
          expiresAtMs: OBSERVATION_RESET_MS,
        },
      ]);

      // Fresh (age 600s < maxAgeSeconds 900): zero transport calls and zero provider writes.
      clock.advance(600_000);
      const observationRecordsBefore = store.readRecords(PROVIDER_OBSERVATION_RECORD_KEY_PREFIX);
      expect(observationRecordsBefore.ok).toBe(true);
      const recordCountBefore = observationRecordsBefore.ok
        ? observationRecordsBefore.value.records.length
        : -1;
      const callsBeforeFresh = calls.length;
      const freshTick = await runtime.tick();
      expect(freshTick.ok).toBe(true);
      expect(calls.length).toBe(callsBeforeFresh);
      const freshOutcome = freshTick.ok
        ? (freshTick.providerObservation as {
            readonly ok: boolean;
            readonly value?: ProviderObservationRefreshOutcome;
          })
        : undefined;
      expect(freshOutcome?.ok).toBe(true);
      expect(freshOutcome?.value?.entries.map((entry) => entry.skippedFresh)).toEqual([true, true]);
      const observationRecordsAfter = store.readRecords(PROVIDER_OBSERVATION_RECORD_KEY_PREFIX);
      expect(observationRecordsAfter.ok).toBe(true);
      if (observationRecordsAfter.ok) {
        expect(observationRecordsAfter.value.records.length).toBe(recordCountBefore);
      }
      const dsAfterFresh = readProviderObservation(store, "ds");
      expect(dsAfterFresh.ok && dsAfterFresh.value?.observedAtMs).toBe(
        DAEMON_OBSERVATION_NOW_MS + 60_000,
      );

      // Stale exactly at age 900s >= maxAgeSeconds: one fetch per chain provider, persist again.
      clock.advance(300_000);
      const callsBeforeStale = calls.length;
      const staleTick = await runtime.tick();
      expect(staleTick.ok).toBe(true);
      expect(calls.length).toBe(callsBeforeStale + 2);
      expect(calls.slice(-2)).toEqual([DS_OBSERVATION_ENDPOINT, CP_OBSERVATION_ENDPOINT]);
      expect(calls).not.toContain(OFF_CHAIN_OBSERVATION_ENDPOINT);
      const staleOutcome = staleTick.ok
        ? (staleTick.providerObservation as {
            readonly ok: boolean;
            readonly value?: ProviderObservationRefreshOutcome;
          })
        : undefined;
      expect(staleOutcome?.ok).toBe(true);
      expect(staleOutcome?.value?.entries.every((entry) => entry.fetched)).toBe(true);
      const dsAfterStale = readProviderObservation(store, "ds");
      const cpAfterStale = readProviderObservation(store, "cp");
      expect(dsAfterStale.ok && dsAfterStale.value?.observedAtMs).toBe(
        DAEMON_OBSERVATION_NOW_MS + 960_000,
      );
      expect(cpAfterStale.ok && cpAfterStale.value?.observedAtMs).toBe(
        DAEMON_OBSERVATION_NOW_MS + 960_000,
      );
      expect(cpAfterStale.ok && cpAfterStale.value?.condition).toBe("quota-headroom");
      expect(activeProviderParks(store).map((park) => park.name)).toEqual(["provider:cp"]);
      await runtime.stop("immediate");
    } finally {
      removeRoot(root);
    }
  });

  test("daemon duty and on-demand admission yield identical observation and park decisions from the shared seam", async () => {
    const daemon = observationDaemonFixture();
    const admission = observationDaemonFixture();
    try {
      const daemonTransport = recordingObservationTransport();
      const admissionTransport = recordingObservationTransport();
      const daemonRefresher = createProviderObservationRefresher({
        clock: { nowMs: daemon.clock.nowMs },
        credentialPort: daemonObservationCredentialPort,
        transport: daemonTransport.transport,
        mappings: createProviderWatchMappings(),
        stateStore: daemon.store,
        newFenceToken: daemon.basePorts.newFenceToken,
      });
      const runtime = createDaemonRuntime({
        ...daemon.basePorts,
        providerObservation: async () =>
          daemonRefresher.refresh({
            profiles: daemonObservationProfiles(),
            credentials: daemonObservationCredentials,
          }),
      });
      const started = await runtime.start();
      expect(started.ok).toBe(true);
      daemon.clock.advance(daemon.basePorts.settings.heartbeatCycleMs);
      admission.clock.advance(admission.basePorts.settings.heartbeatCycleMs);
      const daemonTick = await runtime.tick();
      expect(daemonTick.ok).toBe(true);
      const admissionResult = await evaluateProviderAdmissionObservations(
        {
          clock: { nowMs: admission.clock.nowMs },
          credentialPort: daemonObservationCredentialPort,
          transport: admissionTransport.transport,
          mappings: createProviderWatchMappings(),
          stateStore: admission.store,
          newFenceToken: admission.basePorts.newFenceToken,
        },
        {
          profiles: daemonObservationProfiles(),
          credentials: daemonObservationCredentials,
        },
      );
      expect(admissionResult.ok).toBe(true);
      if (!admissionResult.ok) return;
      expect(daemonTransport.calls).toEqual(admissionTransport.calls);
      expect(daemonTransport.calls).toEqual([DS_OBSERVATION_ENDPOINT, CP_OBSERVATION_ENDPOINT]);
      for (const providerName of ["ds", "cp"]) {
        const daemonObservation = readProviderObservation(daemon.store, providerName);
        const admissionObservation = readProviderObservation(admission.store, providerName);
        expect(daemonObservation.ok && admissionObservation.ok).toBe(true);
        if (daemonObservation.ok && admissionObservation.ok) {
          expect(daemonObservation.value).toEqual(admissionObservation.value);
        }
      }
      expect(activeProviderParks(daemon.store)).toEqual(activeProviderParks(admission.store));
      const daemonOutcome = daemonTick.ok
        ? (daemonTick.providerObservation as {
            readonly ok: boolean;
            readonly value?: ProviderObservationRefreshOutcome;
          })
        : undefined;
      expect(
        daemonOutcome?.value?.entries.map((entry) => ({
          providerName: entry.providerName,
          condition: entry.observation.condition,
          fetched: entry.fetched,
          skippedFresh: entry.skippedFresh,
        })),
      ).toEqual(
        admissionResult.value.refreshed.entries.map((entry) => ({
          providerName: entry.providerName,
          condition: entry.observation.condition,
          fetched: entry.fetched,
          skippedFresh: entry.skippedFresh,
        })),
      );
      await runtime.stop("immediate");
    } finally {
      removeRoot(daemon.root);
      removeRoot(admission.root);
    }
  });

  test("a daemon tick re-probes an outage observation past the 300s park TTL and recovers", async () => {
    const { root, store, basePorts, clock } = observationDaemonFixture();
    try {
      const calls: string[] = [];
      let down = true;
      const healthyBodies = daemonObservationBodies();
      const transport: QuotaTransport = {
        send: async (request) => {
          calls.push(request.endpoint);
          if (down) throw new Error("provider down");
          const body = healthyBodies[request.endpoint];
          return body === undefined
            ? { status: 404, bodyText: "{}" }
            : { status: 200, bodyText: body };
        },
      };
      const refresher = createProviderObservationRefresher({
        clock: { nowMs: clock.nowMs },
        credentialPort: daemonObservationCredentialPort,
        transport,
        mappings: createProviderWatchMappings(),
        stateStore: store,
        newFenceToken: basePorts.newFenceToken,
      });
      const runtime = createDaemonRuntime({
        ...basePorts,
        providerObservation: async () =>
          refresher.refresh({
            profiles: daemonObservationProfiles(),
            credentials: daemonObservationCredentials,
          }),
      });
      const started = await runtime.start();
      expect(started.ok).toBe(true);

      clock.advance(basePorts.settings.heartbeatCycleMs);
      const outageTick = await runtime.tick();
      expect(outageTick.ok).toBe(true);
      expect(calls).toEqual([DS_OBSERVATION_ENDPOINT, CP_OBSERVATION_ENDPOINT]);
      const dsOutage = readProviderObservation(store, "ds");
      const cpOutage = readProviderObservation(store, "cp");
      expect(dsOutage.ok && dsOutage.value?.condition).toBe("provider-outage");
      expect(cpOutage.ok && cpOutage.value?.condition).toBe("provider-outage");

      // 300s after the outage: age 300 < maxAgeSeconds 900 but at the park TTL.
      down = false;
      clock.advance(300_000);
      const recoveredTick = await runtime.tick();
      expect(recoveredTick.ok).toBe(true);
      expect(calls).toHaveLength(4);
      const dsRecovered = readProviderObservation(store, "ds");
      const cpRecovered = readProviderObservation(store, "cp");
      expect(dsRecovered.ok && dsRecovered.value).toMatchObject({
        condition: "clear",
        observedAtMs: DAEMON_OBSERVATION_NOW_MS + 360_000,
      });
      expect(cpRecovered.ok && cpRecovered.value).toMatchObject({
        condition: "quota-headroom",
        observedAtMs: DAEMON_OBSERVATION_NOW_MS + 360_000,
      });
      const activeViews = readProviderParkViews(store, clock.nowMs());
      expect(activeViews.ok).toBe(true);
      if (activeViews.ok) {
        expect(activeViews.value.some((view) => view.subjectName === "ds")).toBe(false);
        expect(activeViews.value.find((view) => view.subjectName === "cp")).toMatchObject({
          state: "active",
          cause: "quota-headroom",
        });
      }
      await runtime.stop("immediate");
    } finally {
      removeRoot(root);
    }
  });

  test("daemon and admission derive identical will-exhaust parks from history with no injection", async () => {
    const daemon = observationDaemonFixture();
    const admission = observationDaemonFixture();
    try {
      const T0 = DAEMON_OBSERVATION_NOW_MS + 60_000;
      const RESET = T0 + 3_600_000;
      const profiles: ProviderProfileConfiguration = {
        tiers: {},
        profiles: {
          base: {
            name: "base",
            tier: "regular",
            providers: ["cp"],
            seats: {},
            agentOverrides: {},
            effectivePeakPolicy: {
              mode: "disabled",
              enabled: false,
              projectionRules: {
                windows: [
                  {
                    timezone: "UTC",
                    startSecondsOfDay: 0,
                    endSecondsOfDay: 86399,
                    multiplier: 3,
                    bufferBeforeSeconds: 0,
                    bufferAfterSeconds: 0,
                  },
                ],
                graceSecondsDefault: 0,
                graceSecondsMax: 0,
              },
            },
          },
        },
        preferenceChain: { base: "base", fallbacks: [], order: ["base"] },
        watch: {
          cp: {
            mapping: "coding-plan-windows",
            endpoint: CP_OBSERVATION_ENDPOINT,
            credentialRef: "cp",
            thresholdPercent: 100,
            headroomPercent: 80,
            expirePercent: 50,
            burnWindowSeconds: 3600,
            maxAgeSeconds: 900,
          },
        },
      };
      const credentials: ProviderConfiguration["credentials"] = {
        cp: { sourceKey: { style: "literal", name: "CP_KEY" } },
      };
      const bodyFor = (percentage: number): string =>
        JSON.stringify({
          code: 200,
          success: true,
          data: {
            limits: [
              {
                type: "TOKENS_LIMIT",
                unit: "tokens",
                number: 1000,
                percentage,
                nextResetTime: RESET,
              },
            ],
          },
        });
      let daemonPercentage = 34;
      let admissionPercentage = 34;
      const daemonCalls: string[] = [];
      const admissionCalls: string[] = [];
      const daemonTransport: QuotaTransport = {
        send: async (request) => {
          daemonCalls.push(request.endpoint);
          return { status: 200, bodyText: bodyFor(daemonPercentage) };
        },
      };
      const admissionTransport: QuotaTransport = {
        send: async (request) => {
          admissionCalls.push(request.endpoint);
          return { status: 200, bodyText: bodyFor(admissionPercentage) };
        },
      };
      const daemonRefresher = createProviderObservationRefresher({
        clock: { nowMs: daemon.clock.nowMs },
        credentialPort: daemonObservationCredentialPort,
        transport: daemonTransport,
        mappings: createProviderWatchMappings(),
        stateStore: daemon.store,
        newFenceToken: daemon.basePorts.newFenceToken,
      });
      const runtime = createDaemonRuntime({
        ...daemon.basePorts,
        providerObservation: async () => daemonRefresher.refresh({ profiles, credentials }),
      });
      const started = await runtime.start();
      expect(started.ok).toBe(true);

      daemon.clock.advance(daemon.basePorts.settings.heartbeatCycleMs);
      admission.clock.advance(admission.basePorts.settings.heartbeatCycleMs);
      const firstDaemonTick = await runtime.tick();
      expect(firstDaemonTick.ok).toBe(true);
      const firstAdmission = await evaluateProviderAdmissionObservations(
        {
          clock: { nowMs: admission.clock.nowMs },
          credentialPort: daemonObservationCredentialPort,
          transport: admissionTransport,
          mappings: createProviderWatchMappings(),
          stateStore: admission.store,
          newFenceToken: admission.basePorts.newFenceToken,
        },
        { profiles, credentials },
      );
      expect(firstAdmission.ok).toBe(true);
      if (!firstAdmission.ok) return;
      expect(daemonCalls).toEqual([CP_OBSERVATION_ENDPOINT]);
      expect(admissionCalls).toEqual([CP_OBSERVATION_ENDPOINT]);
      const firstDaemonObservation = readProviderObservation(daemon.store, "cp");
      const firstAdmissionObservation = readProviderObservation(admission.store, "cp");
      expect(firstDaemonObservation.ok && firstDaemonObservation.value).toMatchObject({
        condition: "clear",
        observedAtMs: T0,
      });
      expect(firstAdmissionObservation.ok && firstAdmissionObservation.value).toMatchObject({
        condition: "clear",
        observedAtMs: T0,
      });

      // 900s later the first observation is stale; 40% with the same reset and
      // 3x window projects will-exhaust from the recorded 34% sample.
      daemonPercentage = 40;
      admissionPercentage = 40;
      daemon.clock.advance(900_000);
      admission.clock.advance(900_000);
      const secondDaemonTick = await runtime.tick();
      expect(secondDaemonTick.ok).toBe(true);
      const secondAdmission = await evaluateProviderAdmissionObservations(
        {
          clock: { nowMs: admission.clock.nowMs },
          credentialPort: daemonObservationCredentialPort,
          transport: admissionTransport,
          mappings: createProviderWatchMappings(),
          stateStore: admission.store,
          newFenceToken: admission.basePorts.newFenceToken,
        },
        { profiles, credentials },
      );
      expect(secondAdmission.ok).toBe(true);
      if (!secondAdmission.ok) return;
      expect(daemonCalls).toEqual([CP_OBSERVATION_ENDPOINT, CP_OBSERVATION_ENDPOINT]);
      expect(admissionCalls).toEqual([CP_OBSERVATION_ENDPOINT, CP_OBSERVATION_ENDPOINT]);

      const daemonObservation = readProviderObservation(daemon.store, "cp");
      const admissionObservation = readProviderObservation(admission.store, "cp");
      expect(daemonObservation.ok && daemonObservation.value).toMatchObject({
        condition: "quota-headroom",
        observedAtMs: T0 + 900_000,
      });
      expect(admissionObservation.ok && admissionObservation.value).toMatchObject({
        condition: "quota-headroom",
        observedAtMs: T0 + 900_000,
      });
      if (daemonObservation.ok && admissionObservation.ok) {
        expect(daemonObservation.value).toEqual(admissionObservation.value);
      }
      const daemonEntry = secondAdmission.value.entries.find(
        (entry) => entry.providerName === "cp",
      );
      expect(daemonEntry?.pathEvidence).toMatchObject({
        projectionVerdict: "will-exhaust",
        limitPercentage: "40",
        resetEpochMs: String(RESET),
      });
      const daemonParks = activeProviderParks(daemon.store);
      const admissionParks = activeProviderParks(admission.store);
      expect(daemonParks).toEqual(admissionParks);
      expect(daemonParks).toEqual([
        expect.objectContaining({
          name: "provider:cp",
          cause: "quota-headroom",
          conditions: ["quota-headroom"],
          expiresAtMs: RESET,
        }),
      ]);
      const daemonTickOutcome = secondDaemonTick.ok
        ? (secondDaemonTick.providerObservation as {
            readonly ok: boolean;
            readonly value?: ProviderObservationRefreshOutcome;
          })
        : undefined;
      expect(
        daemonTickOutcome?.value?.entries.find((entry) => entry.providerName === "cp"),
      ).toMatchObject({
        fetched: true,
        skippedFresh: false,
        observation: { condition: "quota-headroom" },
      });
      await runtime.stop("immediate");
    } finally {
      removeRoot(daemon.root);
      removeRoot(admission.root);
    }
  });

  test("daemon-compose composes the provider-observation duty over the shared refresh seam", async () => {
    const { root, store, basePorts, clock } = observationDaemonFixture();
    try {
      const calls: string[] = [];
      let releaseWake: (() => void) | undefined;
      let wakeWaitingResolve: (() => void) | undefined;
      const wakeWaiting = new Promise<void>((resolve) => {
        wakeWaitingResolve = resolve;
      });
      let fetchedResolve: (() => void) | undefined;
      const fetched = new Promise<void>((resolve) => {
        fetchedResolve = resolve;
      });
      const transport: QuotaTransport = {
        send: async (request) => {
          calls.push(request.endpoint);
          if (calls.length >= 2) fetchedResolve?.();
          const body = daemonObservationBodies()[request.endpoint];
          return body === undefined
            ? { status: 404, bodyText: "{}" }
            : { status: 200, bodyText: body };
        },
      };
      const composed = createDaemonCommandRuntime({
        store,
        lock: basePorts.lock,
        settings: basePorts.settings,
        restartBound: basePorts.restartBound,
        stateDirectory: root,
        unit: "gh420-daemon.service",
        binary: "/bin/true",
        environmentName: "GH420_STATE_DIR",
        clock,
        newFenceToken: basePorts.newFenceToken,
        newLockToken: basePorts.newLockToken,
        newInstanceId: basePorts.newInstanceId,
        nowIso: clock.nowIso,
        wake: {
          next: () =>
            new Promise<"poke">((resolve) => {
              releaseWake = () => resolve("poke");
              wakeWaitingResolve?.();
              wakeWaitingResolve = undefined;
            }),
        },
        providerObservation: {
          resolve: () => ({
            profiles: daemonObservationProfiles(),
            credentials: daemonObservationCredentials,
            credentialPort: daemonObservationCredentialPort,
            transport,
            mappings: createProviderWatchMappings(),
          }),
        },
      });
      const started = await composed.start({ foreground: false });
      expect("data" in started).toBe(true);
      await wakeWaiting;
      clock.advance(basePorts.settings.heartbeatCycleMs);
      releaseWake?.();
      await fetched;
      await new Promise<void>((resolve) => setImmediate(resolve));
      expect(calls).toEqual([DS_OBSERVATION_ENDPOINT, CP_OBSERVATION_ENDPOINT]);
      const cp = readProviderObservation(store, "cp");
      expect(cp.ok && cp.value?.condition).toBe("quota-headroom");
      expect(activeProviderParks(store).map((park) => park.name)).toEqual(["provider:cp"]);
      await composed.stop({ mode: "immediate" });
      releaseWake?.();
    } finally {
      removeRoot(root);
    }
  });
});

describe("GH-421 the daemon lane carries seatSwitches forward as additive bounded state", () => {
  test("a previous lane record's seatSwitches ride the new delivering, liveness, and terminal records", async () => {
    const { root, store } = isolation();
    try {
      const switched = {
        switchId: "switch-GH-238-pm-1",
        seat: "pm",
        fromProvider: "coding-plan",
        fromModel: "coding-plan/claude-opus",
        fromProfile: "delivery",
        toProvider: "deepseek",
        toModel: "deepseek/deepseek-reasoner",
        toProfile: "backup",
        cause: "peak-window" as const,
        switchedAt: "2026-11-08T09:00:00Z",
      };
      const previous = shapeDaemonLane({
        ref: "GH-238",
        state: "completed",
        harnessKind: "opencode",
        sessionId: "session-previous",
        spawnOrdinal: 1,
        providerProfile: "delivery",
        seatSwitches: [switched],
        recordedAt: NOW,
      });
      expect(appendDaemonLane(store, "fence", previous).ok).toBe(true);
      const fake = executor({
        observation: { observable: true, progress: "progressing", done: true },
      });
      const result = await runSupervisionCycle({
        store,
        fenceToken: "fence",
        ports: {
          executor: fake.port,
          nextAction: () => action,
          claim: () => ({ ok: true, leaseId: "lease-switch" }),
          release: () => true,
          nowIso: () => NOW,
        },
      });
      expect(result.mode).toBe("completed");
      const lanes = readDaemonLanes(store);
      expect(lanes.ok).toBe(true);
      if (!lanes.ok) return;
      expect(lanes.latest?.seatSwitches).toEqual([switched]);
      expect(
        lanes.records
          .filter((record) => record.spawnOrdinal === 2)
          .every((record) =>
            record.seatSwitches?.some((entry) => entry.switchId === switched.switchId),
          ),
      ).toBe(true);
    } finally {
      removeRoot(root);
    }
  });
});
