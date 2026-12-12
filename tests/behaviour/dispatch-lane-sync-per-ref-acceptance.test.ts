/**
 * GH-472 AC-04 (PROOF-04, TC-04) — the lane-sync budget is scoped to the
 * requesting ref: a consumed iteration recorded for live ref A never blocks ref
 * B, while A's own reachable re-claim is refused `queue.sync-budget-exhausted`
 * naming A, and an unreadable lane-sync family still fails admission closed with
 * its `state.*` identity.
 *
 * The delivered `dispatch-lane-sync-admission.test.ts` stays untouched; this
 * suite pins the narrowed, per-ref expectation.
 *
 * Authored RED before the coder: the base claim refuses B for A's consumed
 * iteration and admits A's own re-claim once A is no longer live.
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

type Store = Parameters<typeof declareQueueEntry>[0];

const seed = (store: Store, ref: string): void => {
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

const claim = (store: Store, ref: string, offsetMs = 0) =>
  claimQueueLease(store, {
    ref,
    holder: "dispatch",
    runner: "dispatch",
    weightClass: "standard",
    nowIso: new Date(NOW_MS + offsetMs).toISOString(),
    nowMs: NOW_MS + offsetMs,
    fenceToken: `claim-${ref}-${offsetMs}`,
    noRenewal: true,
    lane: { maxConcurrentLanes: 2, minPaidBalancePerLane: 0 },
  });

const syncRecord = (
  store: Store,
  ref: string,
  outcome: "up-to-date" | "synced" | "conflicted",
): void => {
  const record = {
    schema: "delivery.dispatch.lane-sync.v1" as const,
    ref,
    repository: REPO,
    branch: `feat/${ref}/x`,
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
  const appended = appendDispatchLaneSync(store, `seed-sync-${ref}-${outcome}`, record);
  expect(appended.ok).toBe(true);
};

describe("AC-04 a consumed iteration on ref A does not block ref B", () => {
  test("B is admitted while A stays live with its consumed iteration", () => {
    const fixture = makeAuditStore("gh472-sync-per-ref");
    seed(fixture.store, "GH-100");
    seed(fixture.store, "GH-101");
    expect(claim(fixture.store, "GH-100").ok).toBe(true);
    syncRecord(fixture.store, "GH-100", "synced");

    const admitted = claim(fixture.store, "GH-101", 1_000);
    expect(admitted.ok).toBe(true);
  });
});

describe("AC-04 the owning ref's reachable re-claim is refused naming it", () => {
  test("after A's lease is released, A's own consumed family refuses A", () => {
    const fixture = makeAuditStore("gh472-sync-own-ref");
    seed(fixture.store, "GH-100");
    expect(claim(fixture.store, "GH-100").ok).toBe(true);
    syncRecord(fixture.store, "GH-100", "synced");

    const released = releaseQueueLease(fixture.store, {
      ref: "GH-100",
      holder: "dispatch",
      nowIso: new Date(NOW_MS + 2_000).toISOString(),
      nowMs: NOW_MS + 2_000,
      fenceToken: "release-gh-100",
    });
    expect(released.ok).toBe(true);

    const refused = claim(fixture.store, "GH-100", 3_000);
    expect(refused.ok).toBe(false);
    if (!refused.ok && refused.code === "queue.sync-budget-exhausted") {
      expect(refused.detail).toContain("lane:GH-100");
    } else {
      throw new Error(
        `expected queue.sync-budget-exhausted, got ${refused.ok ? "admitted" : refused.code}`,
      );
    }
  });
});

describe("AC-04 an unreadable lane-sync family still fails admission closed", () => {
  test("a torn family refuses with a state identity and admits nothing", () => {
    const fixture = makeAuditStore("gh472-sync-torn-per-ref");
    seed(fixture.store, "GH-100");
    seed(fixture.store, "GH-101");
    expect(claim(fixture.store, "GH-100").ok).toBe(true);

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
