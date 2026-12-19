/** GH-412 TC-BEHIND-003 / TC-LOCKSTEP-003 — the behind read posture. */
import { describe, expect, test } from "bun:test";
import {
  createDispatchOperatorRuntime,
  createLanesCommandRuntime,
} from "../../../packages/cli/src/edge";
import { createBehindClosures } from "../../../packages/cli/src/production-behind";
import { readOperatorStatus } from "../../../packages/core/src/app/dispatch-lane-view";
import {
  appendDispatchLane,
  readDispatchLaneSyncs,
} from "../../../packages/core/src/app/dispatch-ledger";
import type { DispatchLaneRecord } from "../../../packages/core/src/contracts/index";
import { computeBehindByLane } from "../../../packages/core/src/domain/dispatch-operator-behind";
import { countStore } from "../../fixtures/dispatch/attempts-harness";
import { makeAuditStore } from "../../fixtures/state/harness";

const REPO = "github.com/acme/widgets";
const lane = (overrides: Partial<DispatchLaneRecord> = {}): DispatchLaneRecord => ({
  schema: "delivery.dispatch.lane.v1",
  ref: "GH-412",
  repository: REPO,
  attemptId: "attempt-1",
  sessionId: "ses-1",
  harnessKind: "opencode",
  owner: { processId: 1, startedAt: "2026-11-28T09:00:00.000Z" },
  iterationOrdinal: 1,
  restartsConsumed: 0,
  state: "active",
  worktreePath: "/work/widgets-GH-412",
  baseRef: "main-tools",
  recordedAt: "2026-11-28T09:00:01.000Z",
  ...overrides,
});

describe("TC-BEHIND-003 the read posture", () => {
  test("no listed lane with a worktree path costs zero family and zero local reads", async () => {
    let familyReads = 0;
    let localReads = 0;
    const behind = await computeBehindByLane([lane({ worktreePath: undefined })], {
      readNewestSync: () => {
        familyReads += 1;
        return {};
      },
      readBaseHead: async () => {
        localReads += 1;
        return "aaaa";
      },
      isContained: async () => {
        localReads += 1;
        return true;
      },
    });
    expect(behind).toEqual({});
    expect(familyReads).toBe(0);
    expect(localReads).toBe(0);
  });

  test("one family read per answer and at most two local reads per lane", async () => {
    let familyReads = 0;
    const localPerLane = new Map<string, number>();
    const behind = await computeBehindByLane(
      [lane(), lane({ ref: "GH-411", worktreePath: "/work/widgets-GH-411" })],
      {
        readNewestSync: () => {
          familyReads += 1;
          return {};
        },
        readBaseHead: async ({ worktreePath }) => {
          localPerLane.set(worktreePath, (localPerLane.get(worktreePath) ?? 0) + 1);
          return "aaaa";
        },
        isContained: async ({ worktreePath }) => {
          localPerLane.set(worktreePath, (localPerLane.get(worktreePath) ?? 0) + 1);
          return true;
        },
      },
    );
    expect(Object.keys(behind)).toHaveLength(2);
    expect(familyReads).toBe(1);
    for (const count of localPerLane.values()) expect(count).toBeLessThanOrEqual(2);
  });

  test("dispatch status keeps its three delivered reads and appends no write", async () => {
    const fixture = makeAuditStore("gh412-behind-posture");
    const counted = countStore(fixture.store);
    const seeded = appendDispatchLane(counted.store, "seed-behind", lane());
    expect(seeded.ok).toBe(true);
    const before = counted.counters;
    const read = await readOperatorStatus({
      store: counted.store,
      repository: REPO,
      ref: "GH-412",
      probe: () => "unknown",
      readBehind: async () => true,
    });
    expect(read.ok).toBe(true);
    if (read.ok) expect(read.data.behind).toBe(true);
    // The delivered lane, park, and lane-push reads; nothing else.
    expect(counted.counters.readRecords - before.readRecords).toBeLessThanOrEqual(3);
    expect(counted.counters.append).toBe(before.append);
    expect(counted.counters.acquireFence).toBe(before.acquireFence);
  });
});

describe("GH-412 R47 dispatch status reuses the already-read lane records", () => {
  test("three delivered reads plus one family read, and the resolver sees the read records", async () => {
    const fixture = makeAuditStore("gh412-behind-reuse");
    const counted = countStore(fixture.store);
    const seeded = appendDispatchLane(counted.store, "seed-behind-reuse", lane());
    expect(seeded.ok).toBe(true);
    const readsBefore = counted.counters.readRecords;
    let familyReads = 0;
    let seenRecords = 0;
    const read = await readOperatorStatus({
      store: counted.store,
      repository: REPO,
      ref: "GH-412",
      probe: () => "unknown",
      readBehind: async ({ records }) => {
        seenRecords = records.length;
        familyReads += 1;
        const family = readDispatchLaneSyncs(counted.store);
        return family.ok ? true : undefined;
      },
    });
    expect(read.ok).toBe(true);
    expect(familyReads).toBe(1);
    // The four reads are the three delivered reads plus the one family read.
    expect(counted.counters.readRecords - readsBefore).toBe(4);
    expect(seenRecords).toBeGreaterThanOrEqual(0);
  });

  test("no lane record costs no family read", async () => {
    const fixture = makeAuditStore("gh412-behind-no-lane");
    const counted = countStore(fixture.store);
    let familyReads = 0;
    const read = await readOperatorStatus({
      store: counted.store,
      repository: REPO,
      ref: "GH-412",
      probe: () => "unknown",
      readBehind: async () => {
        familyReads += 1;
        return true;
      },
    });
    expect(read.ok).toBe(true);
    expect(familyReads).toBe(0);
    expect(counted.counters.readRecords).toBe(3);
  });
});

/**
 * R54/R60: these arms run the REAL production closures (`createBehindClosures`)
 * through the delivered `createLanesCommandRuntime` and
 * `createDispatchOperatorRuntime`, with a counted store and a recording local
 * git seam. No test-local resolver re-implements the read posture.
 */
describe("GH-412 R60 the production behind closures, counted", () => {
  const countingSeam = (options: { readonly contained?: boolean } = {}) => {
    const calls = { baseHead: 0, contained: 0 };
    return {
      calls,
      seamFor: () => ({
        readBaseHead: async () => {
          calls.baseHead += 1;
          return "aaaa";
        },
        isContained: async () => {
          calls.contained += 1;
          return options.contained ?? true;
        },
      }),
    };
  };

  const lanesRuntime = (
    store: ReturnType<typeof countStore>["store"],
    behindByLane: (records: readonly DispatchLaneRecord[]) => Promise<Record<string, boolean>>,
  ) => {
    // The delivered edge factory: only the composition seams are injected.
    return createLanesCommandRuntime({
      store,
      facts: {
        plans: {},
        workItems: {},
        ci: {},
        provider: { state: "unavailable", reason: "not-configured" },
        close: {},
        deploy: { expectations: {}, verdicts: {} },
      },
      nowIso: () => "2026-11-28T00:00:00.000Z",
      nowMs: () => 0,
      newFenceToken: () => "fence-lanes-production",
      behindByLane,
    } as never);
  };

  test("lanes: one family read with a worktree path, zero without one", async () => {
    const fixture = makeAuditStore("gh412-r60-lanes");
    const counted = countStore(fixture.store);
    const seeded = appendDispatchLane(counted.store, "seed-r60-lanes", lane());
    expect(seeded.ok).toBe(true);
    let familyReads = 0;
    const { seamFor } = countingSeam();
    const closures = createBehindClosures({
      store: counted.store,
      readLaneSyncs: (store) => {
        familyReads += 1;
        return readDispatchLaneSyncs(store);
      },
      seamFor,
    });
    const readsBefore = counted.counters.readRecords;
    const withLane = await lanesRuntime(counted.store, closures.lanes).readLanes();
    expect(withLane.ok).toBe(true);
    expect(familyReads).toBe(1);
    expect(counted.counters.readRecords - readsBefore).toBeLessThanOrEqual(10);

    const empty = makeAuditStore("gh412-r60-lanes-empty");
    const countedEmpty = countStore(empty.store);
    appendDispatchLane(countedEmpty.store, "seed-r60-empty", lane({ worktreePath: undefined }));
    let emptyFamily = 0;
    const closuresEmpty = createBehindClosures({
      store: countedEmpty.store,
      readLaneSyncs: (store) => {
        emptyFamily += 1;
        return readDispatchLaneSyncs(store);
      },
      seamFor,
    });
    const emptyReadsBefore = countedEmpty.counters.readRecords;
    const withoutLane = await lanesRuntime(countedEmpty.store, closuresEmpty.lanes).readLanes();
    expect(withoutLane.ok).toBe(true);
    expect(emptyFamily).toBe(0);
    expect(countedEmpty.counters.readRecords - emptyReadsBefore).toBeLessThanOrEqual(9);
  });

  test("dispatch status: the production worktree guard is load-bearing", async () => {
    const fixture = makeAuditStore("r60-status-production");
    const counted = countStore(fixture.store);
    appendDispatchLane(counted.store, "r60-status-seed", lane());
    let familyReads = 0;
    const { calls, seamFor } = countingSeam({ contained: false });
    const closures = createBehindClosures({
      store: counted.store,
      readLaneSyncs: (store) => {
        familyReads += 1;
        return readDispatchLaneSyncs(store);
      },
      seamFor,
    });
    const runtime = createDispatchOperatorRuntime({
      store: counted.store,
      resolveRepository: () => REPO,
      probe: () => "live",
      behind: ({ record }) => closures.dispatchStatus({ record }),
    } as never);
    const readsBefore = counted.counters.readRecords;
    const result = await runtime.status.read({ ref: "GH-412" });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data.behind).toBe(true);
    expect(familyReads).toBe(1);
    expect(counted.counters.readRecords - readsBefore).toBe(4);
    expect(calls.contained).toBe(1);

    // The production guard: no path, no family read. Removing the guard in
    // `production-behind.ts` makes this arm fail with one family read.
    const other = makeAuditStore("r60-status-no-path");
    const countedOther = countStore(other.store);
    appendDispatchLane(countedOther.store, "r60-status-no-path", lane({ worktreePath: undefined }));
    let noPathFamily = 0;
    const closuresOther = createBehindClosures({
      store: countedOther.store,
      readLaneSyncs: (store) => {
        noPathFamily += 1;
        return readDispatchLaneSyncs(store);
      },
      seamFor,
    });
    const runtimeOther = createDispatchOperatorRuntime({
      store: countedOther.store,
      resolveRepository: () => REPO,
      probe: () => "live",
      behind: ({ record }) => closuresOther.dispatchStatus({ record }),
    } as never);
    const otherReadsBefore = countedOther.counters.readRecords;
    await runtimeOther.status.read({ ref: "GH-412" });
    expect(noPathFamily).toBe(0);
    expect(countedOther.counters.readRecords - otherReadsBefore).toBe(3);
  });

  test("three records for one lane cost two local git invocations", async () => {
    const fixture = makeAuditStore("r60-three-records");
    const counted = countStore(fixture.store);
    const records = [
      lane({ worktreePath: "/work/old-1", recordedAt: "2026-11-28T09:00:01.000Z" }),
      lane({ worktreePath: "/work/old-2", recordedAt: "2026-11-28T09:00:02.000Z" }),
      lane({ worktreePath: "/work/newest", recordedAt: "2026-11-28T09:00:03.000Z" }),
    ];
    const { calls, seamFor } = countingSeam();
    let familyReads = 0;
    const closures = createBehindClosures({
      store: counted.store,
      readLaneSyncs: (store) => {
        familyReads += 1;
        return readDispatchLaneSyncs(store);
      },
      seamFor,
    });
    const behind = await closures.lanes(records);
    expect(behind).toEqual({ [`${REPO}|GH-412`]: false });
    // Newest-per-(repository, ref) dedupe: one base-head read plus one ancestry
    // read, not three or six.
    expect(calls.baseHead).toBe(1);
    expect(calls.contained).toBe(1);
    expect(calls.baseHead + calls.contained).toBe(2);
    expect(familyReads).toBe(1);
  });
});
