/**
 * GH-412 TC-SYNCFACT-002/003, narrowed by GH-472 AC-04 — the sync-iteration
 * admission verdict: a consumed iteration in the REQUESTING ref's own
 * `dispatch.lane-sync` family refuses that ref's next reachable claim; another
 * ref is admitted while that family is spent; a family with no consumed
 * iteration admits; and an unreadable family fails admission closed with the
 * delivered `state.*` identity, admitting nothing.
 */
import { describe, expect, test } from "bun:test";
import {
  appendDispatchLaneSync,
  claimQueueLease,
  declareQueueEntry,
  releaseQueueLease,
} from "../../packages/core/src/app/index";
import { makeAuditStore } from "../fixtures/state/harness";

const NOW_ISO = "2026-11-28T10:00:00Z";
const NOW_MS = Date.parse(NOW_ISO);
const REPO = "github.com/acme/widgets";

const seed = (store: Parameters<typeof declareQueueEntry>[0], ref: string): void => {
  const seeded = declareQueueEntry(store, {
    ref,
    repository: REPO,
    repositoryRoot: "/work/widgets",
    priority: 1,
    recordedAt: NOW_ISO,
    fenceToken: `seed-${ref}`,
  });
  expect(seeded.ok).toBe(true);
};

const claim = (store: Parameters<typeof claimQueueLease>[0], ref: string, offsetMs = 0) =>
  claimQueueLease(store, {
    ref,
    holder: "dispatch",
    runner: "dispatch",
    weightClass: "standard",
    nowIso: new Date(NOW_MS + offsetMs).toISOString(),
    nowMs: NOW_MS + offsetMs,
    fenceToken: `claim-${ref}`,
    noRenewal: true,
    lane: { maxConcurrentLanes: 2, minPaidBalancePerLane: 0 },
  });

const release = (
  store: Parameters<typeof claimQueueLease>[0],
  ref: string,
  offsetMs = 0,
): void => {
  const released = releaseQueueLease(store, {
    ref,
    nowIso: new Date(NOW_MS + offsetMs).toISOString(),
    nowMs: NOW_MS + offsetMs,
    fenceToken: `release-${ref}`,
  });
  expect(released.ok).toBe(true);
};

const seedLaneA = (store: Parameters<typeof claimQueueLease>[0]): void => {
  seed(store, "GH-100");
  seed(store, "GH-101");
  expect(claim(store, "GH-100").ok).toBe(true);
};

const syncRecord = (
  store: Parameters<typeof claimQueueLease>[0],
  outcome: "up-to-date" | "synced" | "conflicted",
) => {
  const record = {
    schema: "delivery.dispatch.lane-sync.v1" as const,
    ref: "GH-100",
    repository: REPO,
    branch: "feat/GH-100/x",
    baseRef: "main-tools",
    baseHead: "1111111111111111111111111111111111111111",
    headBefore: "2222222222222222222222222222222222222222",
    outcome,
    recordedAt: NOW_ISO,
    ...(outcome === "synced"
      ? { headAfter: "3333333333333333333333333333333333333333", iteration: 1 }
      : {}),
    ...(outcome === "conflicted" ? { paths: ["src/a.ts"], pathsTotal: 1 } : {}),
  };
  const appended = appendDispatchLaneSync(store, `seed-sync-${outcome}`, record);
  expect(appended.ok).toBe(true);
};

describe("TC-SYNCFACT-002 a consumed iteration refuses only the ref that consumed it", () => {
  test("another ref is admitted while the requesting ref is refused on its next claim", () => {
    const fixture = makeAuditStore("gh412-sync-consumed");
    seedLaneA(fixture.store);
    syncRecord(fixture.store, "synced");
    // GH-472 AC-04: GH-100's spent iteration is not GH-101's budget.
    expect(claim(fixture.store, "GH-101", 1_000).ok).toBe(true);
    release(fixture.store, "GH-100", 2_000);
    const refused = claim(fixture.store, "GH-100", 3_000);
    expect(refused.ok).toBe(false);
    if (refused.ok || refused.code !== "queue.sync-budget-exhausted") {
      throw new Error("expected queue.sync-budget-exhausted");
    }
    expect(refused.detail).toContain("lane:GH-100");
  });

  test("a later up-to-date record does not hide the earlier consumed iteration", () => {
    const fixture = makeAuditStore("gh412-sync-mixed");
    seedLaneA(fixture.store);
    syncRecord(fixture.store, "synced");
    syncRecord(fixture.store, "up-to-date");
    release(fixture.store, "GH-100", 1_000);
    const refused = claim(fixture.store, "GH-100", 2_000);
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.code).toBe("queue.sync-budget-exhausted");
  });
});

describe("TC-SYNCFACT-003 the no-consumption arms admit, the unreadable arm fails closed", () => {
  test("no record admits", () => {
    const fixture = makeAuditStore("gh412-sync-none");
    seedLaneA(fixture.store);
    expect(claim(fixture.store, "GH-101", 1_000).ok).toBe(true);
  });

  test("an up-to-date-only family admits", () => {
    const fixture = makeAuditStore("gh412-sync-uptodate");
    seedLaneA(fixture.store);
    syncRecord(fixture.store, "up-to-date");
    expect(claim(fixture.store, "GH-101", 1_000).ok).toBe(true);
  });

  test("a conflicted-only family admits", () => {
    const fixture = makeAuditStore("gh412-sync-conflicted");
    seedLaneA(fixture.store);
    syncRecord(fixture.store, "conflicted");
    expect(claim(fixture.store, "GH-101", 1_000).ok).toBe(true);
  });

  test("an unreadable family fails closed with a state identity and admits nothing", () => {
    const fixture = makeAuditStore("gh412-sync-torn");
    seedLaneA(fixture.store);
    const handle = fixture.store.acquireFence("seed-torn-sync");
    expect(handle.ok).toBe(true);
    if (!handle.ok) return;
    const appended = fixture.store.append(handle.value.handle, {
      kind: "dispatch.lane-sync",
      recordKey: "dispatch.lane-syncs:GH-100",
      payload: { schema: "delivery.dispatch.lane-sync.v1" } as never,
    });
    expect(appended.ok).toBe(true);
    fixture.store.releaseFence(handle.value.handle);
    const refused = claim(fixture.store, "GH-101", 1_000);
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.kind).toBe("state");
      expect(refused.code.startsWith("state.")).toBe(true);
    }
  });
});
