/**
 * GH-412 TC-SYNCFACT-002/003, narrowed by GH-472 AC-04 — the sync-iteration
 * admission verdict: a consumed iteration in the REQUESTING ref's own
 * `dispatch.lane-sync` family refuses that ref's next reachable claim; another
 * ref is admitted while that family is spent; a family with no consumed
 * iteration admits; and an unreadable family fails admission closed with the
 * delivered `state.*` identity, admitting nothing.
 *
 * GH-549 AC-02/AC-03 — the recorded-lane resume fact: a claim with lane
 * `resume` true skips only the consumed-iteration refusal; single flight,
 * declared-path overlap or cap, declared budget and the fail-closed unreadable
 * family keep their declared order, and a refusal appends nothing.
 */
import { describe, expect, test } from "bun:test";
import {
  appendDispatchLaneSync,
  claimDispatchLease,
  claimQueueLease,
  declareQueueEntry,
  type QueueDeclaredScope,
  readActiveLeases,
  readQueueLeases,
  releaseQueueLease,
} from "../../packages/core/src/app/index";
import { makeAuditStore } from "../fixtures/state/harness";

const NOW_ISO = "2026-11-28T10:00:00Z";
const NOW_MS = Date.parse(NOW_ISO);
const REPO = "github.com/acme/widgets";

type Store = Parameters<typeof claimQueueLease>[0];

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

type ClaimOptions = {
  readonly offsetMs?: number;
  readonly resume?: boolean;
  readonly cap?: number;
  readonly floor?: number;
  readonly balance?: number;
  readonly holder?: string;
  readonly declaredScope?: QueueDeclaredScope;
};

const claim = (store: Store, ref: string, options: ClaimOptions = {}) => {
  const offsetMs = options.offsetMs ?? 0;
  return claimQueueLease(store, {
    ref,
    holder: options.holder ?? "dispatch",
    runner: "dispatch",
    weightClass: "standard",
    nowIso: new Date(NOW_MS + offsetMs).toISOString(),
    nowMs: NOW_MS + offsetMs,
    fenceToken: `claim-${ref}-${String(offsetMs)}`,
    noRenewal: true,
    lane: {
      maxConcurrentLanes: options.cap ?? 2,
      minPaidBalancePerLane: options.floor ?? 0,
      ...(options.balance === undefined ? {} : { paidBalance: options.balance }),
      ...(options.resume === undefined ? {} : { resume: options.resume }),
    },
    ...(options.declaredScope === undefined ? {} : { declaredScope: options.declaredScope }),
  });
};

const release = (store: Store, ref: string, offsetMs = 0): void => {
  const released = releaseQueueLease(store, {
    ref,
    nowIso: new Date(NOW_MS + offsetMs).toISOString(),
    nowMs: NOW_MS + offsetMs,
    fenceToken: `release-${ref}`,
  });
  expect(released.ok).toBe(true);
};

const seedLaneA = (store: Store): void => {
  seed(store, "GH-100");
  seed(store, "GH-101");
  expect(claim(store, "GH-100").ok).toBe(true);
};

let syncOrdinal = 0;
const syncRecord = (
  store: Store,
  outcome: "up-to-date" | "synced" | "conflicted",
  ref = "GH-100",
) => {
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
  syncOrdinal += 1;
  const appended = appendDispatchLaneSync(
    store,
    `seed-sync-${ref}-${outcome}-${syncOrdinal}`,
    record,
  );
  expect(appended.ok).toBe(true);
};

const recordCount = (store: Store): number => {
  const records = store.readRecords();
  if (!records.ok) throw new Error("record read failed");
  return records.value.records.length;
};

const leaseCount = (store: Store): number => {
  const leases = readQueueLeases(store);
  if (!leases.ok) throw new Error("lease read failed");
  return leases.records.length;
};

const dispatchClaim = (
  store: Store,
  ref: string,
  offsetMs: number,
  options: { readonly resume?: boolean; readonly cap?: number } = {},
) =>
  claimDispatchLease(store, {
    ref,
    nowIso: () => new Date(NOW_MS + offsetMs).toISOString(),
    nowMs: () => NOW_MS + offsetMs,
    fenceToken: `dispatch-claim-${ref}-${String(offsetMs)}`,
    delay: async () => {},
    lane: {
      maxConcurrentLanes: options.cap ?? 2,
      minPaidBalancePerLane: 0,
      ...(options.resume === undefined ? {} : { resume: options.resume }),
    },
  });

describe("TC-SYNCFACT-002 a consumed iteration refuses only the ref that consumed it", () => {
  test("another ref is admitted while the requesting ref is refused on its next claim", () => {
    const fixture = makeAuditStore("gh412-sync-consumed");
    seedLaneA(fixture.store);
    syncRecord(fixture.store, "synced");
    // GH-472 AC-04: GH-100's spent iteration is not GH-101's budget.
    expect(claim(fixture.store, "GH-101", { offsetMs: 1_000 }).ok).toBe(true);
    release(fixture.store, "GH-100", 2_000);
    const refused = claim(fixture.store, "GH-100", { offsetMs: 3_000 });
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
    const refused = claim(fixture.store, "GH-100", { offsetMs: 2_000 });
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.code).toBe("queue.sync-budget-exhausted");
  });
});

describe("TC-SYNCFACT-003 the no-consumption arms admit, the unreadable arm fails closed", () => {
  test("no record admits", () => {
    const fixture = makeAuditStore("gh412-sync-none");
    seedLaneA(fixture.store);
    expect(claim(fixture.store, "GH-101", { offsetMs: 1_000 }).ok).toBe(true);
  });

  test("an up-to-date-only family admits", () => {
    const fixture = makeAuditStore("gh412-sync-uptodate");
    seedLaneA(fixture.store);
    syncRecord(fixture.store, "up-to-date");
    expect(claim(fixture.store, "GH-101", { offsetMs: 1_000 }).ok).toBe(true);
  });

  test("a conflicted-only family admits", () => {
    const fixture = makeAuditStore("gh412-sync-conflicted");
    seedLaneA(fixture.store);
    syncRecord(fixture.store, "conflicted");
    expect(claim(fixture.store, "GH-101", { offsetMs: 1_000 }).ok).toBe(true);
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
    const refused = claim(fixture.store, "GH-101", { offsetMs: 1_000 });
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.kind).toBe("state");
      expect(refused.code.startsWith("state.")).toBe(true);
    }
  });

  test("an unreadable family still fails closed on a resume claim", () => {
    const fixture = makeAuditStore("gh549-sync-torn-resume");
    seedLaneA(fixture.store);
    syncRecord(fixture.store, "synced");
    release(fixture.store, "GH-100", 1_000);
    const handle = fixture.store.acquireFence("seed-torn-sync-resume");
    expect(handle.ok).toBe(true);
    if (!handle.ok) return;
    const appended = fixture.store.append(handle.value.handle, {
      kind: "dispatch.lane-sync",
      recordKey: "dispatch.lane-syncs:GH-100",
      payload: { schema: "delivery.dispatch.lane-sync.v1" } as never,
    });
    expect(appended.ok).toBe(true);
    fixture.store.releaseFence(handle.value.handle);
    const before = recordCount(fixture.store);
    const refused = claim(fixture.store, "GH-100", { offsetMs: 2_000, resume: true });
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.kind).toBe("state");
      expect(refused.code.startsWith("state.")).toBe(true);
    }
    expect(recordCount(fixture.store)).toBe(before);
  });
});

describe("GH-549 AC-03 the resume predicate matrix", () => {
  test("resume true admits a consumed ref after release while absent and false refuse", () => {
    const fixture = makeAuditStore("gh549-resume-admits");
    seedLaneA(fixture.store);
    syncRecord(fixture.store, "synced");
    release(fixture.store, "GH-100", 1_000);

    const before = recordCount(fixture.store);
    const absent = claim(fixture.store, "GH-100", { offsetMs: 2_000 });
    expect(absent.ok).toBe(false);
    if (!absent.ok) {
      expect(absent.code).toBe("queue.sync-budget-exhausted");
      expect("detail" in absent ? absent.detail : "").toBe("lane:GH-100; iteration:1");
    }
    expect(recordCount(fixture.store)).toBe(before);

    const explicitFalse = claim(fixture.store, "GH-100", { offsetMs: 3_000, resume: false });
    expect(explicitFalse.ok).toBe(false);
    if (!explicitFalse.ok) {
      expect(explicitFalse.code).toBe("queue.sync-budget-exhausted");
      expect("detail" in explicitFalse ? explicitFalse.detail : "").toBe(
        "lane:GH-100; iteration:1",
      );
    }
    expect(recordCount(fixture.store)).toBe(before);

    const leasesBefore = leaseCount(fixture.store);
    const admitted = claim(fixture.store, "GH-100", { offsetMs: 4_000, resume: true });
    expect(admitted.ok).toBe(true);
    expect(leaseCount(fixture.store)).toBe(leasesBefore + 1);
    const active = readActiveLeases(fixture.store, NOW_MS + 4_000);
    expect(active.ok).toBe(true);
    if (active.ok) {
      expect(active.active.filter((lease) => lease.ref === "GH-100")).toHaveLength(1);
    }
  });

  test("resume true admits even after a later up-to-date record", () => {
    const fixture = makeAuditStore("gh549-resume-mixed");
    seedLaneA(fixture.store);
    syncRecord(fixture.store, "synced");
    syncRecord(fixture.store, "up-to-date");
    release(fixture.store, "GH-100", 1_000);
    const refused = claim(fixture.store, "GH-100", { offsetMs: 2_000, resume: false });
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.code).toBe("queue.sync-budget-exhausted");
    const admitted = claim(fixture.store, "GH-100", { offsetMs: 3_000, resume: true });
    expect(admitted.ok).toBe(true);
  });

  test("another ref's consumed iteration never refuses this claim", () => {
    const fixture = makeAuditStore("gh549-resume-other-ref");
    seedLaneA(fixture.store);
    syncRecord(fixture.store, "synced");
    const admitted = claim(fixture.store, "GH-101", { offsetMs: 1_000 });
    expect(admitted.ok).toBe(true);
  });

  test("claimDispatchLease forwards the resume fact and default callers refuse", async () => {
    const fixture = makeAuditStore("gh549-resume-dispatch");
    seedLaneA(fixture.store);
    syncRecord(fixture.store, "synced");
    release(fixture.store, "GH-100", 1_000);

    const refused = await dispatchClaim(fixture.store, "GH-100", 2_000);
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.code).toBe("queue.sync-budget-exhausted");
      expect(refused.summary).toBe("lane:GH-100; iteration:1");
    }

    const admitted = await dispatchClaim(fixture.store, "GH-100", 3_000, { resume: true });
    expect(admitted.ok).toBe(true);
  });
});

describe("GH-549 AC-02 resume preserves the admission order and fail-closed rules", () => {
  test("single flight refuses before the sync step with the holder at the envelope root", () => {
    const fixture = makeAuditStore("gh549-resume-single-flight");
    seedLaneA(fixture.store);
    syncRecord(fixture.store, "synced");
    const before = recordCount(fixture.store);
    const refused = claim(fixture.store, "GH-100", {
      offsetMs: 1_000,
      resume: true,
      cap: 1,
      floor: 5,
    });
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.kind).toBe("queue");
      expect(refused.code).toBe("queue.single-flight");
      if (refused.code === "queue.single-flight") {
        expect(refused.holder).toBe("dispatch");
        expect(refused.detail).toContain("holder:dispatch");
      }
    }
    expect(recordCount(fixture.store)).toBe(before);
    expect(leaseCount(fixture.store)).toBe(1);
  });

  test("declared-path overlap still refuses queue.lease-conflict before budget and sync", () => {
    const fixture = makeAuditStore("gh549-resume-overlap");
    seed(fixture.store, "GH-100");
    seed(fixture.store, "GH-101");
    expect(claim(fixture.store, "GH-100").ok).toBe(true);
    syncRecord(fixture.store, "synced", "GH-101");
    const before = recordCount(fixture.store);
    const refused = claim(fixture.store, "GH-101", {
      offsetMs: 1_000,
      resume: true,
      cap: 2,
      floor: 5,
      declaredScope: {
        requestedScope: { files: ["src/shared.ts", "src/b.ts"] },
        live: [{ ref: "GH-100", status: "resolved", scope: { files: ["src/shared.ts"] } }],
      },
    });
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.kind).toBe("queue");
      expect(refused.code).toBe("queue.lease-conflict");
      expect("detail" in refused ? refused.detail : "").toContain("GH-100");
      expect("detail" in refused ? refused.detail : "").toContain("src/shared.ts");
    }
    expect(recordCount(fixture.store)).toBe(before);
    expect(leaseCount(fixture.store)).toBe(1);
  });

  test("a full lane cap still refuses queue.lease-conflict before budget and sync", () => {
    const capTwo = makeAuditStore("gh549-resume-cap2");
    seed(capTwo.store, "GH-100");
    seed(capTwo.store, "GH-101");
    seed(capTwo.store, "GH-102");
    expect(claim(capTwo.store, "GH-100", { cap: 2 }).ok).toBe(true);
    expect(claim(capTwo.store, "GH-101", { offsetMs: 500, cap: 2 }).ok).toBe(true);
    syncRecord(capTwo.store, "synced", "GH-102");
    const beforeTwo = recordCount(capTwo.store);
    const full = claim(capTwo.store, "GH-102", {
      offsetMs: 1_000,
      resume: true,
      cap: 2,
      floor: 5,
    });
    expect(full.ok).toBe(false);
    if (!full.ok) {
      expect(full.code).toBe("queue.lease-conflict");
      if (full.code === "queue.lease-conflict") {
        expect(full.detail).toContain("holder:");
        expect(full.detail).toContain("lease:");
        expect(full.detail).toContain("heartbeatAgeMs:");
        expect(full.detail).toContain("earliestTakeoverAt:");
        expect(full.detail).toContain("cap:2; live:2");
      }
    }
    expect(recordCount(capTwo.store)).toBe(beforeTwo);
    expect(leaseCount(capTwo.store)).toBe(2);

    const capOne = makeAuditStore("gh549-resume-cap1");
    seed(capOne.store, "GH-100");
    seed(capOne.store, "GH-101");
    expect(claim(capOne.store, "GH-100", { cap: 1 }).ok).toBe(true);
    syncRecord(capOne.store, "synced", "GH-101");
    const refused = claim(capOne.store, "GH-101", {
      offsetMs: 1_000,
      resume: true,
      cap: 1,
      floor: 5,
    });
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.code).toBe("queue.lease-conflict");
      if (refused.code === "queue.lease-conflict") {
        expect(refused.detail).toContain("earliestTakeoverAt:");
        expect(refused.detail).not.toContain("cap:");
        expect(refused.detail).not.toContain("live:");
      }
    }
  });

  test("declared budget still refuses queue.budget-unmet before sync", () => {
    const fixture = makeAuditStore("gh549-resume-budget");
    seed(fixture.store, "GH-100");
    syncRecord(fixture.store, "synced");
    const before = recordCount(fixture.store);
    const refused = claim(fixture.store, "GH-100", {
      offsetMs: 1_000,
      resume: true,
      floor: 5,
      balance: 2,
    });
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.kind).toBe("queue");
      expect(refused.code).toBe("queue.budget-unmet");
    }
    expect(recordCount(fixture.store)).toBe(before);
    expect(leaseCount(fixture.store)).toBe(0);
  });
});
