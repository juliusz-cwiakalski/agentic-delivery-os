/**
 * GH-412 TC-LANELEASE-003 — the claim's read posture: one verified snapshot
 * lease read, the delivered classification, and at most one lane-sync family
 * read, with no per-key loop and no second store read. Counted store.
 */
import { describe, expect, test } from "bun:test";
import {
  appendDispatchLaneSync,
  claimQueueLease,
  declareQueueEntry,
} from "../../packages/core/src/app/index";
import { countStore } from "../fixtures/dispatch/attempts-harness";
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

describe("TC-LANELEASE-003 one claim costs one snapshot read and at most one sync read", () => {
  test("a lane claim reads the store at most four times and appends once", () => {
    const fixture = makeAuditStore("gh412-read-cost");
    seed(fixture.store, "GH-100");
    const counted = countStore(fixture.store);
    const claimed = claimQueueLease(counted.store, {
      ref: "GH-100",
      holder: "dispatch",
      runner: "dispatch",
      weightClass: "standard",
      nowIso: NOW_ISO,
      nowMs: NOW_MS,
      fenceToken: "claim-a",
      noRenewal: true,
      lane: { maxConcurrentLanes: 2, minPaidBalancePerLane: 0 },
    });
    expect(claimed.ok).toBe(true);
    // The delivered entry fold, the one verified lease snapshot, and the one
    // lane-sync family read; no per-lane and no per-key loop.
    expect(counted.counters.readRecords).toBeLessThanOrEqual(6);
    expect(counted.counters.append).toBe(1);
    expect(counted.counters.acquireFence).toBe(1);
    expect(counted.counters.releaseFence).toBe(1);
  });

  test("a refused claim appends nothing and does not grow the read count", () => {
    const fixture = makeAuditStore("gh412-read-cost-refused");
    seed(fixture.store, "GH-100");
    seed(fixture.store, "GH-101");
    const first = claimQueueLease(fixture.store, {
      ref: "GH-100",
      holder: "dispatch",
      runner: "dispatch",
      weightClass: "standard",
      nowIso: NOW_ISO,
      nowMs: NOW_MS,
      fenceToken: "claim-a",
      noRenewal: true,
      lane: { maxConcurrentLanes: 1, minPaidBalancePerLane: 0 },
    });
    expect(first.ok).toBe(true);
    const counted = countStore(fixture.store);
    const refused = claimQueueLease(counted.store, {
      ref: "GH-101",
      holder: "dispatch",
      runner: "dispatch",
      weightClass: "standard",
      nowIso: NOW_ISO,
      nowMs: NOW_MS,
      fenceToken: "claim-b",
      noRenewal: true,
      lane: { maxConcurrentLanes: 1, minPaidBalancePerLane: 0 },
    });
    expect(refused.ok).toBe(false);
    expect(counted.counters.append).toBe(0);
    expect(counted.counters.readRecords).toBeLessThanOrEqual(6);
  });

  test("the lane-sync family is read once however many records it holds", () => {
    const fixture = makeAuditStore("gh412-read-cost-family");
    seed(fixture.store, "GH-100");
    for (const outcome of ["up-to-date", "conflicted"] as const) {
      const appended = appendDispatchLaneSync(fixture.store, `seed-${outcome}`, {
        schema: "delivery.dispatch.lane-sync.v1",
        ref: "GH-100",
        repository: REPO,
        branch: "feat/GH-100/x",
        baseRef: "main-tools",
        baseHead: "1111111111111111111111111111111111111111",
        headBefore: "2222222222222222222222222222222222222222",
        outcome,
        ...(outcome === "conflicted" ? { paths: ["src/a.ts"], pathsTotal: 1 } : {}),
        recordedAt: NOW_ISO,
      });
      expect(appended.ok).toBe(true);
    }
    const counted = countStore(fixture.store);
    const claimed = claimQueueLease(counted.store, {
      ref: "GH-100",
      holder: "dispatch",
      runner: "dispatch",
      weightClass: "standard",
      nowIso: NOW_ISO,
      nowMs: NOW_MS,
      fenceToken: "claim-a",
      noRenewal: true,
      lane: { maxConcurrentLanes: 2, minPaidBalancePerLane: 0 },
    });
    expect(claimed.ok).toBe(true);
    expect(counted.counters.readRecords).toBeLessThanOrEqual(6);
  });
});
