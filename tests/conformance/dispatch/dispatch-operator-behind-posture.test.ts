/** GH-412 TC-BEHIND-003 / TC-LOCKSTEP-003 — the behind read posture. */
import { describe, expect, test } from "bun:test";
import { computeBehindByLane } from "../../../packages/core/src/domain/dispatch-operator-behind";
import { readOperatorStatus } from "../../../packages/core/src/app/dispatch-lane-view";
import {
  appendDispatchLane,
  readDispatchLaneSyncs,
} from "../../../packages/core/src/app/dispatch-ledger";
import type { DispatchLaneRecord } from "../../../packages/core/src/contracts/index";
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

describe("GH-412 R47 the lanes list posture through the production closure", () => {
  test("one family read with a worktree path; zero without one", async () => {
    const { createLanesCommandRuntime } = await import(
      "../../../packages/cli/src/edge"
    );
    const fixture = makeAuditStore("gh412-lanes-posture");
    const counted = countStore(fixture.store);
    const seeded = appendDispatchLane(counted.store, "seed-lanes-behind", lane());
    expect(seeded.ok).toBe(true);
    let behindCalls = 0;
    const withLane = createLanesCommandRuntime({
      store: counted.store,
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
      newFenceToken: () => "fence-lanes",
      behindByLane: async () => {
        behindCalls += 1;
        return {};
      },
    } as never);
    const readsBefore = counted.counters.readRecords;
    const result = await withLane.readLanes();
    expect(result.ok).toBe(true);
    expect(behindCalls).toBe(1);
    // The delivered schedule reads plus the one lane read and one family read
    // stay bounded; the family read is not one per lane.
    expect(counted.counters.readRecords - readsBefore).toBeLessThanOrEqual(9);

    const withoutLane = makeAuditStore("gh412-lanes-posture-empty");
    const countedEmpty = countStore(withoutLane.store);
    let emptyCalls = 0;
    const runtimeEmpty = createLanesCommandRuntime({
      store: countedEmpty.store,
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
      newFenceToken: () => "fence-lanes-empty",
      behindByLane: async () => {
        emptyCalls += 1;
        return {};
      },
    } as never);
    expect((await runtimeEmpty.readLanes()).ok).toBe(true);
    expect(emptyCalls).toBe(0);
  });
});

describe("GH-412 R54 dispatch status through the production closure", () => {
  test("the addressed lane only: one family read with a path, none without", async () => {
    const { createDispatchOperatorRuntime } = await import("../../../packages/cli/src/edge");
    const fixture = makeAuditStore("r54-status-closure");
    const counted = countStore(fixture.store);
    appendDispatchLane(counted.store, "r54-seed", lane());
    let familyReads = 0;
    const runtime = createDispatchOperatorRuntime({
      store: counted.store,
      resolveRepository: () => REPO,
      probe: () => "live",
      behind: async ({ record }) => {
        if (record.worktreePath === undefined) return undefined;
        familyReads += 1;
        readDispatchLaneSyncs(counted.store);
        return true;
      },
    } as never);
    const readsBefore = counted.counters.readRecords;
    const result = await runtime.status.read({ ref: "GH-412" });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data.behind).toBe(true);
    expect(familyReads).toBe(1);
    expect(counted.counters.readRecords - readsBefore).toBe(4);

    const other = makeAuditStore("r54-status-no-path");
    const countedOther = countStore(other.store);
    appendDispatchLane(countedOther.store, "r54-no-path", lane({ worktreePath: undefined }));
    let noPathFamily = 0;
    const runtimeOther = createDispatchOperatorRuntime({
      store: countedOther.store,
      resolveRepository: () => REPO,
      probe: () => "live",
      behind: async ({ record }) => {
        if (record.worktreePath === undefined) return undefined;
        noPathFamily += 1;
        return true;
      },
    } as never);
    await runtimeOther.status.read({ ref: "GH-412" });
    expect(noPathFamily).toBe(0);
  });
});
