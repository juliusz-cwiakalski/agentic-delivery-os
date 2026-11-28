/** GH-412 TC-BEHIND-001/004 — the `behind` fact and its comparison base. */
import { describe, expect, test } from "bun:test";
import {
  computeBehindByLane,
  newestSyncByRef,
} from "../../packages/core/src/domain/dispatch-operator-behind";
import { buildStatusData } from "../../packages/core/src/domain/dispatch-operator-view";
import type {
  DispatchLaneRecord,
  DispatchLaneSyncRecord,
} from "../../packages/core/src/contracts/index";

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
const sync = (overrides: Partial<DispatchLaneSyncRecord> = {}): DispatchLaneSyncRecord => ({
  schema: "delivery.dispatch.lane-sync.v1",
  ref: "GH-412",
  repository: REPO,
  branch: "feat/GH-412/x",
  baseRef: "main-tools",
  baseHead: "1111111111111111111111111111111111111111",
  headBefore: "2222222222222222222222222222222222222222",
  outcome: "synced",
  iteration: 1,
  recordedAt: "2026-11-28T10:00:00.000Z",
  ...overrides,
});

describe("TC-BEHIND-001 the fact is present when computable", () => {
  test("the status payload carries behind when supplied and omits it otherwise", () => {
    const record = lane();
    const present = buildStatusData({
      ref: "GH-412",
      repository: REPO,
      record,
      probe: undefined,
      behind: true,
    });
    expect(present.behind).toBe(true);
    const absent = buildStatusData({ ref: "GH-412", repository: REPO, record, probe: undefined });
    expect(Object.hasOwn(absent, "behind")).toBe(false);
  });
});

describe("TC-BEHIND-004 the comparison-base preference", () => {
  test("the recorded fetched head is preferred, one local read", async () => {
    let baseHeadReads = 0;
    let ancestryReads = 0;
    const behind = await computeBehindByLane([lane()], {
      readNewestSync: () => newestSyncByRef([sync({ baseHead: "aaaa" })]),
      readBaseHead: async () => {
        baseHeadReads += 1;
        return undefined;
      },
      isContained: async ({ sha }) => {
        ancestryReads += 1;
        return sha === "aaaa" ? false : true;
      },
    });
    expect(behind).toEqual({ [`${REPO}|GH-412`]: true });
    expect(baseHeadReads).toBe(0);
    expect(ancestryReads).toBe(1);
  });

  test("without a sync record the recorded baseRef head is the fallback, two reads", async () => {
    let baseHeadReads = 0;
    let ancestryReads = 0;
    const behind = await computeBehindByLane([lane()], {
      readNewestSync: () => ({}),
      readBaseHead: async ({ baseRef }) => {
        baseHeadReads += 1;
        return baseRef === "main-tools" ? "bbbb" : undefined;
      },
      isContained: async () => {
        ancestryReads += 1;
        return true;
      },
    });
    expect(behind).toEqual({ [`${REPO}|GH-412`]: false });
    expect(baseHeadReads).toBe(1);
    expect(ancestryReads).toBe(1);
  });

  test("a pre-change lane record with neither base answers absence", async () => {
    let readNewestSync = 0;
    const behind = await computeBehindByLane([lane({ baseRef: undefined })], {
      readNewestSync: () => {
        readNewestSync += 1;
        return {};
      },
      readBaseHead: async () => "cccc",
      isContained: async () => true,
    });
    expect(behind).toEqual({});
    expect(readNewestSync).toBe(1);
  });
});

/* GH-412 TC-BEHIND-002/004 — the captured pre-change lane record. */
import {
  BRANCH_POINT_LANE_RECORD,
  BRANCH_POINT_LANE_KEYS,
} from "../fixtures/dispatch/lane-record-branch-point";
import { isDispatchLaneRecord } from "../../packages/core/src/app/dispatch-ledger";

describe("GH-412 the pre-change lane record answers absence", () => {
  test("the captured record is valid, carries no baseRef, and computes no behind", async () => {
    expect(isDispatchLaneRecord(BRANCH_POINT_LANE_RECORD)).toBe(true);
    expect(Object.hasOwn(BRANCH_POINT_LANE_RECORD, "baseRef")).toBe(false);
    expect(Object.keys(BRANCH_POINT_LANE_RECORD).sort()).toEqual(
      [...BRANCH_POINT_LANE_KEYS].sort(),
    );
    let familyReads = 0;
    const behind = await computeBehindByLane([BRANCH_POINT_LANE_RECORD], {
      readNewestSync: () => {
        familyReads += 1;
        return {};
      },
      readBaseHead: async () => "aaaa",
      isContained: async () => true,
    });
    expect(behind).toEqual({});
    expect(familyReads).toBe(1);
  });
});
