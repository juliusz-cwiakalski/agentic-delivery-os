/**
 * TC-PEAK-005 / TC-PEAK-019 — production-composition arms for the watch
 * precondition (a harness without terminate composes no watch) and the
 * absent-session park (a session already gone parks with
 * `session-state-not-preserved` and is never a failed attempt) through the real
 * `createProductionComposer` (GH-413 F-6, AC-F2-2, AC-F6-4, AC-F9-2; GH-495
 * AC-05, DEC-05).
 */
import { describe, expect, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  queueParkRecordKey,
  readQueueIncidents,
  readQueueParks,
} from "../../packages/core/src/app/index";
import { resolveBrandIdentity } from "../../packages/core/src/branding/index";
import { STATE_SCHEMA_VERSION } from "../../packages/core/src/contracts/index";
import { createNodeStateEdge, createStateStore } from "../../packages/core/src/state/index";
import {
  createProductionQueueHarness,
  DEFAULT_MODE_PROVIDER_PROFILES_CONFIG,
  makeCheckout,
  makeHarnessHome,
  PROVIDER_PROFILES_CONFIG,
  PROVIDER_PROFILES_CONFIG_FILE,
  removeHome,
} from "../fixtures/queue/production/harness";

const ORIGIN = "https://github.com/owner/repo.git";

const brand = (() => {
  const resolved = resolveBrandIdentity({ workingName: "delivery-os" });
  if (!resolved.ok) throw new Error("brand resolution failed");
  return resolved.value;
})();

const peakWindowConfig = (extra: string): string =>
  `${DEFAULT_MODE_PROVIDER_PROFILES_CONFIG}`
    .replace(
      `      base:
        tier: build`,
      `      base:
        tier: build
        peakWindows:
          graceSeconds: 20
          windows:
            - { timezone: UTC, startSecondsOfDay: 21600, endSecondsOfDay: 36000, multiplier: 2, bufferBeforeSeconds: 60, bufferAfterSeconds: 60 }`,
    )
    .concat(
      `lane:\n  liveness-interval: 100\n  restart-budget: 3\n  disable-worktrees: true\n${extra}`,
    );

/**
 * GH-495 AC-05: the absent-session window ends one second after the fixture's
 * fixed instant with a five-second post-window buffer, so the park's resume
 * needs a handful of cadence waits (the virtual clock steps past the effective
 * end) instead of the delivered 60 s buffer's many waits. The window is open at
 * the observation instant, and the grace fits the derived maximum.
 */
const absentSessionConfig = (): string =>
  `${DEFAULT_MODE_PROVIDER_PROFILES_CONFIG}`
    .replace(
      `      base:
        tier: build`,
      `      base:
        tier: build
        peakWindows:
          graceSeconds: 5
          windows:
            - { timezone: UTC, startSecondsOfDay: 21600, endSecondsOfDay: 36001, multiplier: 2, bufferBeforeSeconds: 5, bufferAfterSeconds: 5 }`,
    )
    .concat("lane:\n  liveness-interval: 1000\n  restart-budget: 3\n  disable-worktrees: true\n");

/**
 * GH-527 AC-05 / TC-07: the production provider-profile config path declares
 * a weekday window mon..fri 01:00-01:01Z with bufferBefore 60s and bufferAfter
 * 300s, so the buffer-inclusive open is 00:59:00Z and the effective end is
 * 01:06:00Z.
 */
const weekdayPeakConfig = (): string =>
  `${DEFAULT_MODE_PROVIDER_PROFILES_CONFIG}`
    .replace(
      `      base:
        tier: build`,
      `      base:
        tier: build
        peakWindows:
          graceSeconds: 20
          windows:
            - { timezone: UTC, startSecondsOfDay: 3600, endSecondsOfDay: 3660, multiplier: 2, bufferBeforeSeconds: 60, bufferAfterSeconds: 300, days: [mon, tue, wed, thu, fri] }`,
    )
    .concat("lane:\n  liveness-interval: 30000\n  restart-budget: 3\n  disable-worktrees: true\n");

const movingClock = (startIso: string) => {
  let nowMs = Date.parse(startIso);
  return {
    clock: { nowMs: () => nowMs, nowIso: () => new Date(nowMs).toISOString() },
    runCadenceWait: (cadenceMs: number) => {
      nowMs += cadenceMs;
      return { promise: Promise.resolve(), cancel: () => {} };
    },
  };
};

/**
 * GH-529: admission evaluates the effective profile policy, so a production
 * run that must observe an in-flight window starts admission just before the
 * buffer-inclusive open (admitted) while the watch observations read the open
 * instant. The watch half keeps the GH-495 moving clock.
 */
const admissionBeforeWindowClock = (admissionIso: string, watchStartIso: string) => {
  const admissionMs = Date.parse(admissionIso);
  let watchMs = Date.parse(watchStartIso);
  return {
    clock: { nowMs: () => admissionMs, nowIso: () => new Date(watchMs).toISOString() },
    runCadenceWait: (cadenceMs: number) => {
      watchMs += cadenceMs;
      return { promise: Promise.resolve(), cancel: () => {} };
    },
  };
};

const withComposition = async (
  label: string,
  config: string,
  body: (harness: ReturnType<typeof createProductionQueueHarness>) => Promise<void>,
  seams?: {
    readonly clock?: { readonly nowMs: () => number; readonly nowIso: () => string };
    readonly runCadenceWait?: (cadenceMs: number) => {
      readonly promise: Promise<void>;
      readonly cancel: () => void;
    };
  },
) => {
  const root = makeHarnessHome(label);
  const checkout = makeCheckout(root, "checkout", ORIGIN);
  writeFileSync(
    join(checkout.directory, brand.configDirectoryName, PROVIDER_PROFILES_CONFIG_FILE),
    config,
  );
  const harness = createProductionQueueHarness({
    label,
    workingDirectory: checkout.directory,
    originUrl: ORIGIN,
    ...(seams === undefined ? {} : seams),
  });
  try {
    await body(harness);
  } finally {
    harness.dispose();
    removeHome(root);
  }
};

const peakEnforcementOf = (
  run: Awaited<ReturnType<ReturnType<typeof createProductionQueueHarness>["run"]>>,
) => {
  const data = (run.envelope as { readonly data?: Record<string, unknown> } | undefined)?.data;
  return data?.peakEnforcement as { readonly mode?: string } | undefined;
};

describe("TC-PEAK-005 a terminate-less harness composes no watch and reads iteration-start-gating", () => {
  test("claude-code inside an open window writes no park and the mode is iteration-start-gating", async () => {
    await withComposition(
      "gh413-prod-no-terminate",
      peakWindowConfig("harness:\n  kind: claude-code\n"),
      async (harness) => {
        expect((await harness.run(["queue", "add", "GH-413", "--json"])).exitCode).toBe(0);
        await harness.run(["dispatch", "GH-413", "--json"]);
        const parks = readQueueParks(harness.store);
        expect(parks.ok).toBe(true);
        if (!parks.ok) return;
        expect(parks.records).toHaveLength(0);
        const lanes = await harness.run(["lanes", "list", "--json"]);
        expect(peakEnforcementOf(lanes)?.mode).toBe("iteration-start-gating");
      },
    );
  });
});

describe("TC-PEAK-019 an absent session parks in production and is not a failed attempt", () => {
  test("an opencode session with no matching live identity appends one not-preserved park", async () => {
    // GH-495 AC-05: the fixture's run and the composition read one moving watch
    // clock, and the cadence wait advances it, so the park's resume reaches the
    // window end deterministically instead of holding the real timer. GH-529:
    // admission evaluates the effective policy just before the window opens.
    const seams = admissionBeforeWindowClock(
      "2026-11-08T05:59:50.000Z",
      "2026-11-08T10:00:00.000Z",
    );
    await withComposition(
      "gh413-prod-absent",
      absentSessionConfig(),
      async (harness) => {
        // The window is open (its end is one second past the fixture instant)
        // and the harness claims opencode, but the terminate seam has no live
        // exact identity for the scripted session: the session is already
        // gone, so the window's park is the lane's truth and the collection
        // failure is not the run's classification.
        expect((await harness.run(["queue", "add", "GH-413", "--json"])).exitCode).toBe(0);
        const run = await harness.run(["dispatch", "GH-413", "--json"]);
        const parks = readQueueParks(harness.store);
        expect(parks.ok).toBe(true);
        if (!parks.ok) return;
        const peakParks = parks.records.filter((park) => park.cause === "peak-window");
        const parked = peakParks.filter((park) => park.recoveryState === "parked");
        expect(parked).toHaveLength(1);
        expect(parked[0]?.preservation).toBe("session-state-not-preserved");
        expect(parked[0]?.episodeId ?? "").not.toBe("");
        // No failed attempt names the stop: the refusal arm is the
        // accepted-by-none shape, which the golden-harness seam covers.
        const data = run.envelope?.data as
          | {
              readonly result?: string;
              readonly error?: { readonly code?: string };
              readonly lastMessage?: string;
              readonly episode?: { readonly preservation?: string };
            }
          | undefined;
        // The delivered episode carries the absent-session classification and
        // the run is not a failed attempt and names no refused stop.
        expect(data?.episode?.preservation).toBe("session-state-not-preserved");
        expect(data?.error?.code ?? "").not.toBe("dispatch.state-unverified");
        expect(data?.result ?? "").not.toBe("state-unverified");
        expect(data?.result ?? "").not.toBe("failed");
        expect(data?.lastMessage ?? "").not.toContain("could not be issued");
        expect(run.exitCode).not.toBe(2);
      },
      seams,
    );
  }, 30_000);
});

describe("GH-527 AC-05 production composition parses the weekday window and honors the day set", () => {
  test("Monday 2026-12-14 parks once from 00:59:00Z with until 01:06:00Z", async () => {
    const seams = admissionBeforeWindowClock(
      "2026-12-14T00:58:00.000Z",
      "2026-12-14T00:59:00.000Z",
    );
    await withComposition(
      "gh527-prod-weekday",
      weekdayPeakConfig(),
      async (harness) => {
        expect((await harness.run(["queue", "add", "GH-413", "--json"])).exitCode).toBe(0);
        await harness.run(["dispatch", "GH-413", "--json"]);
        const parks = readQueueParks(harness.store);
        expect(parks.ok).toBe(true);
        if (!parks.ok) return;
        const peakParks = parks.records.filter((park) => park.cause === "peak-window");
        const parked = peakParks.filter((park) => park.recoveryState === "parked");
        expect(parked).toHaveLength(1);
        expect(Date.parse(parked[0]?.stoppedAt ?? "")).toBeGreaterThanOrEqual(
          Date.parse("2026-12-14T00:59:00.000Z"),
        );
        expect(parked[0]?.until).toBe("2026-12-14T01:06:00.000Z");
      },
      seams,
    );
  }, 30_000);

  test("Saturday 2026-12-19 appends zero peak-window parks under the same config", async () => {
    const seams = movingClock("2026-12-19T01:00:00.000Z");
    await withComposition(
      "gh527-prod-saturday",
      weekdayPeakConfig(),
      async (harness) => {
        expect((await harness.run(["queue", "add", "GH-413", "--json"])).exitCode).toBe(0);
        await harness.run(["dispatch", "GH-413", "--json"]);
        const parks = readQueueParks(harness.store);
        expect(parks.ok).toBe(true);
        if (!parks.ok) return;
        expect(parks.records.filter((park) => park.cause === "peak-window")).toHaveLength(0);
      },
      seams,
    );
  }, 30_000);
});

describe("GH-545 TC-05 production dispatch recovers an expired clear-observed peak-window park", () => {
  test("the first dispatch recovers before any session and neither of two dispatches reports queue.park-condition-stuck", async () => {
    await withComposition(
      "gh545-prod-clear-observed",
      PROVIDER_PROFILES_CONFIG,
      async (harness) => {
        expect((await harness.run(["queue", "add", "GH-413", "--json"])).exitCode).toBe(0);
        const entry = harness.ledgerEntries().find((candidate) => candidate.ref === "GH-413");
        const repository = entry?.repository ?? "github.com/owner/repo";
        const identity = {
          level: "local" as const,
          workspaceId: "default",
          fenceNamespace: "cli",
          schemaVersion: STATE_SCHEMA_VERSION,
          stateDirectory: harness.stateDirectory,
        };
        const seedStore = createStateStore(identity, {
          driver: "jsonl",
          edge: createNodeStateEdge(),
        });
        const park = {
          schema: "delivery.queue.park.v1",
          ref: "GH-413",
          repository,
          cause: "peak-window",
          conditionType: "provider-window",
          condition: { type: "provider-window", expiresAt: "2026-11-07T09:00:00.000Z" },
          recheckMs: 60_000,
          evaluatedAt: "2026-11-07T09:00:00.000Z",
          recoveryState: "clear-observed",
          clearObservedAt: "2026-11-07T09:00:00.000Z",
          providerProfile: "delivery",
          until: "2026-11-07T09:00:00.000Z",
          graceDeadline: "2026-11-07T08:00:20.000Z",
          windowEnd: "2026-11-07T09:00:00.000Z",
          stoppedAt: "2026-11-07T08:00:20.000Z",
          preservation: "preserved",
          episodeId: "episode-old",
          recordedAt: "2026-11-07T09:00:00.000Z",
        };
        const parkFence = seedStore.acquireFence("seed-park");
        expect(parkFence.ok).toBe(true);
        if (!parkFence.ok) return;
        const parkAppend = seedStore.append(parkFence.value.handle, {
          kind: "queue.park",
          recordKey: queueParkRecordKey("GH-413"),
          payload: park as never,
        });
        expect(parkAppend.ok).toBe(true);
        seedStore.releaseFence(parkFence.value.handle);
        // Create one canonical change shard so the state root is sharded.
        const shardFence = seedStore.acquireFence("seed-shard", "GH-413");
        expect(shardFence.ok).toBe(true);
        if (!shardFence.ok) return;
        const shardAppend = seedStore.append(shardFence.value.handle, {
          kind: "phase.transition",
          recordKey: "phase.transitions:GH-413",
          payload: { changeRef: "GH-413" },
          workItemRef: "GH-413",
        });
        expect(shardAppend.ok).toBe(true);
        seedStore.releaseFence(shardFence.value.handle);

        const spawnObservations: {
          readonly latestState: string | undefined;
          readonly recoveryIncidents: number;
        }[] = [];
        Object.defineProperty(harness.spawns, "push", {
          configurable: true,
          value: (...items: unknown[]) => {
            const observer = createStateStore(identity, {
              driver: "jsonl",
              edge: createNodeStateEdge(),
            });
            const parksAtSpawn = readQueueParks(observer);
            const incidentsAtSpawn = readQueueIncidents(observer);
            spawnObservations.push({
              latestState: parksAtSpawn.ok
                ? parksAtSpawn.records[parksAtSpawn.records.length - 1]?.recoveryState
                : undefined,
              recoveryIncidents: incidentsAtSpawn.ok
                ? incidentsAtSpawn.records.filter(
                    (incident) => incident.type === "park-auto-recovery",
                  ).length
                : -1,
            });
            return Reflect.apply(Array.prototype.push, harness.spawns, items);
          },
        });

        const first = await harness.run(["dispatch", "GH-413", "--json"]);
        const firstEnvelope = first.envelope as
          | {
              readonly error?: { readonly code?: string };
              readonly data?: { readonly error?: { readonly code?: string } };
            }
          | undefined;
        expect(firstEnvelope?.error?.code).not.toBe("queue.park-condition-stuck");
        expect(firstEnvelope?.data?.error?.code).not.toBe("queue.park-condition-stuck");
        expect(harness.spawns.length).toBeGreaterThan(0);
        expect(spawnObservations[0]?.latestState).toBe("recovered");
        expect(spawnObservations[0]?.recoveryIncidents).toBe(1);

        const reopened = createStateStore(identity, {
          driver: "jsonl",
          edge: createNodeStateEdge(),
        });
        const parks = readQueueParks(reopened);
        expect(parks.ok).toBe(true);
        if (parks.ok) {
          const latest = parks.records[parks.records.length - 1];
          expect(latest?.recoveryState).toBe("recovered");
          expect(latest?.clearObservedAt).toBe("2026-11-07T09:00:00.000Z");
          expect(
            parks.records.filter((record) => record.recoveryState === "recovered"),
          ).toHaveLength(1);
        }
        const incidents = readQueueIncidents(reopened);
        expect(incidents.ok).toBe(true);
        if (incidents.ok) {
          expect(
            incidents.records.filter((incident) => incident.type === "park-auto-recovery"),
          ).toHaveLength(1);
        }

        const second = await harness.run(["dispatch", "GH-413", "--json"]);
        const secondEnvelope = second.envelope as
          | {
              readonly error?: { readonly code?: string };
              readonly data?: { readonly error?: { readonly code?: string } };
            }
          | undefined;
        expect(secondEnvelope?.error?.code).not.toBe("queue.park-condition-stuck");
        expect(secondEnvelope?.data?.error?.code).not.toBe("queue.park-condition-stuck");
      },
    );
  }, 30_000);
});
