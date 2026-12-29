/**
 * GH-412 TC-LANELEASE-001/002 — the lane lease: the `worktree` scope under a
 * per-lane key, the per-(repository, work-item) fold, the duplicate-acquisition
 * failure, and per-lane terminal isolation. TC-LANECAP-001's cap-1 detail
 * keeps the committed branch-point conflict fields and appends GH-611's
 * `; lane-cap` condition token.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  claimQueueLease,
  declareQueueEntry,
  queueLaneLeaseRecordKey,
  queueLeaseRecordKey,
  readActiveLeases,
  readQueueLeases,
  releaseQueueLease,
} from "../../packages/core/src/app/index";
import {
  QUEUE_LEASE_RECORD_KIND,
  QUEUE_LEASE_SCHEMA,
  type QueueLeaseRecord,
} from "../../packages/core/src/contracts/index";
import { makeAuditStore } from "../fixtures/state/harness";

const ROOT = process.cwd();
const NOW_ISO = "2026-11-28T10:00:00Z";
const NOW_MS = Date.parse(NOW_ISO);
const REPO = "github.com/acme/widgets";
const TTL = 90_000;

const fixtureJson = JSON.parse(
  readFileSync(join(ROOT, "tests/fixtures/dispatch/lease-conflict-cap-1.json"), "utf8"),
) as {
  readonly detail: string;
  readonly conflict: Record<string, unknown>;
};

const seedEntry = (store: Parameters<typeof declareQueueEntry>[0], ref: string): void => {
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

const claimLane = (
  store: Parameters<typeof claimQueueLease>[0],
  ref: string,
  options: {
    readonly cap?: number;
    readonly floor?: number;
    readonly balance?: number;
    readonly nowIso?: string;
    readonly nowMs?: number;
  } = {},
) =>
  claimQueueLease(store, {
    ref,
    holder: "dispatch",
    runner: "dispatch",
    weightClass: "standard",
    nowIso: options.nowIso ?? NOW_ISO,
    nowMs: options.nowMs ?? NOW_MS,
    fenceToken: `claim-${ref}`,
    noRenewal: true,
    lane: {
      maxConcurrentLanes: options.cap ?? 2,
      minPaidBalancePerLane: options.floor ?? 0,
      ...(options.balance === undefined ? {} : { paidBalance: options.balance }),
    },
  });

describe("TC-LANELEASE-001 the lane lease is a worktree-scope lease under a per-lane key", () => {
  test("a cap-2 claim acquires worktree scope under queue.leases:<repo>#<ref>", () => {
    const fixture = makeAuditStore("gh412-lane-lease");
    seedEntry(fixture.store, "GH-100");
    const claimed = claimLane(fixture.store, "GH-100");
    expect(claimed.ok).toBe(true);
    if (!claimed.ok) return;
    expect(claimed.value.result).toBe("claimed");
    expect(claimed.value.lease.scope).toBe("worktree");
    expect(claimed.value.lease.repository).toBe(REPO);
    expect(claimed.value.lease.ref).toBe("GH-100");

    const leases = readQueueLeases(fixture.store);
    expect(leases.ok).toBe(true);
    if (!leases.ok) return;
    expect(leases.records).toHaveLength(1);
    const keys = fixture.store.readRecords();
    expect(keys.ok).toBe(true);
    if (!keys.ok) return;
    const leaseKeys = keys.value.records
      .filter((record) => record.kind === QUEUE_LEASE_RECORD_KIND)
      .map((record) => record.key);
    expect(leaseKeys).toEqual([queueLaneLeaseRecordKey(REPO, "GH-100")]);
  });

  test("cap 1 refuses a second work item with lane-cap appended to the committed conflict detail", () => {
    const fixture = makeAuditStore("gh412-lane-cap1");
    seedEntry(fixture.store, "GH-100");
    seedEntry(fixture.store, "GH-101");
    expect(claimLane(fixture.store, "GH-100", { cap: 1 }).ok).toBe(true);
    const refused = claimLane(fixture.store, "GH-101", { cap: 1 });
    expect(refused.ok).toBe(false);
    if (refused.ok || refused.code !== "queue.lease-conflict") {
      throw new Error("expected queue.lease-conflict");
    }
    expect(refused.detail).toBe(`${fixtureJson.detail}; lane-cap`);
    expect(refused.conflict).toEqual(fixtureJson.conflict);
    expect(refused.detail).not.toContain("cap:");
    expect(refused.detail).not.toContain("live:");

    const active = readActiveLeases(fixture.store, NOW_MS);
    expect(active.ok).toBe(true);
    if (active.ok) expect(active.active).toHaveLength(1);
  });
});

describe("TC-LANELEASE-002 the per-lane fold", () => {
  test("two lanes of one repository coexist under two keys with distinct ids", () => {
    const fixture = makeAuditStore("gh412-lane-two");
    seedEntry(fixture.store, "GH-100");
    seedEntry(fixture.store, "GH-101");
    const a = claimLane(fixture.store, "GH-100");
    const b = claimLane(fixture.store, "GH-101", {
      nowIso: new Date(NOW_MS + 1_000).toISOString(),
      nowMs: NOW_MS + 1_000,
    });
    expect(a.ok && b.ok).toBe(true);
    const active = readActiveLeases(fixture.store, NOW_MS);
    expect(active.ok).toBe(true);
    if (!active.ok) return;
    expect(active.active).toHaveLength(2);
    expect(new Set(active.active.map((lease) => lease.leaseId)).size).toBe(2);
    expect(active.active.every((lease) => lease.scope === "worktree")).toBe(true);
    expect(active.active.map((lease) => lease.ref).sort()).toEqual(["GH-100", "GH-101"]);
  });

  test("a duplicate acquisition for one lane fails closed", () => {
    const fixture = makeAuditStore("gh412-lane-duplicate");
    seedEntry(fixture.store, "GH-100");
    const handle = fixture.store.acquireFence("dup-seed");
    expect(handle.ok).toBe(true);
    if (!handle.ok) return;
    const record: QueueLeaseRecord = {
      schema: QUEUE_LEASE_SCHEMA,
      leaseId: `${REPO}#dispatch@${NOW_ISO}`,
      scope: "worktree",
      repository: REPO,
      holder: "dispatch",
      ref: "GH-100",
      runner: "dispatch",
      weightClass: "standard",
      operation: "acquired",
      acquiredAt: NOW_ISO,
      heartbeatAt: NOW_ISO,
      ttlMs: TTL,
      recordedAt: NOW_ISO,
    };
    for (const key of [
      queueLaneLeaseRecordKey(REPO, "GH-100"),
      queueLaneLeaseRecordKey(REPO, "GH-100"),
    ]) {
      const appended = fixture.store.append(handle.value.handle, {
        kind: QUEUE_LEASE_RECORD_KIND,
        recordKey: key,
        payload: record as never,
      });
      expect(appended.ok).toBe(true);
    }
    fixture.store.releaseFence(handle.value.handle);
    const active = readActiveLeases(fixture.store, NOW_MS);
    expect(active.ok).toBe(false);
    if (!active.ok) expect(active.reason).toBe("torn");
  });

  test("a release touches one lane only", () => {
    const fixture = makeAuditStore("gh412-lane-release");
    seedEntry(fixture.store, "GH-100");
    seedEntry(fixture.store, "GH-101");
    claimLane(fixture.store, "GH-100");
    claimLane(fixture.store, "GH-101", {
      nowIso: new Date(NOW_MS + 1_000).toISOString(),
      nowMs: NOW_MS + 1_000,
    });
    const released = releaseQueueLease(fixture.store, {
      ref: "GH-100",
      holder: "dispatch",
      nowIso: new Date(NOW_MS + 2_000).toISOString(),
      nowMs: NOW_MS + 2_000,
      fenceToken: "release-a",
    });
    expect(released.ok).toBe(true);
    if (released.ok) expect(released.value.result).toBe("released");
    const active = readActiveLeases(fixture.store, NOW_MS);
    expect(active.ok).toBe(true);
    if (!active.ok) return;
    expect(active.active).toHaveLength(1);
    expect(active.active[0]?.ref).toBe("GH-101");
    // The delivered repository-key builder is unchanged and still classifies.
    expect(queueLeaseRecordKey(REPO)).toBe(`queue.leases:${REPO}`);
  });
});

describe("GH-412 NFR-1 the lane claim keeps the delivered own-holder outcome", () => {
  test("a stale same-lane re-dispatch renews instead of taking over", () => {
    const fixture = makeAuditStore("gh412-lane-stale-renew");
    seedEntry(fixture.store, "GH-100");
    expect(claimLane(fixture.store, "GH-100").ok).toBe(true);
    const later = NOW_MS + TTL + 1_000;
    const again = claimLane(fixture.store, "GH-100", {
      nowIso: new Date(later).toISOString(),
      nowMs: later,
    });
    expect(again.ok).toBe(true);
    if (again.ok) {
      expect(again.value.result).toBe("renewed");
      expect(again.value.lease.leaseId).toContain("dispatch@");
      expect(again.value.lease.scope).toBe("worktree");
    }
  });
});

describe("GH-412 the duplicate-acquisition detector is per lane", () => {
  test("two valid lanes acquired at one instant fold to two active leases", () => {
    const fixture = makeAuditStore("gh412-lane-same-instant");
    seedEntry(fixture.store, "GH-100");
    seedEntry(fixture.store, "GH-101");
    const a = claimLane(fixture.store, "GH-100");
    const b = claimLane(fixture.store, "GH-101");
    expect(a.ok && b.ok).toBe(true);
    const active = readActiveLeases(fixture.store, NOW_MS);
    expect(active.ok).toBe(true);
    if (active.ok) expect(active.active).toHaveLength(2);
  });
});

describe("GH-417 TC-10 process capacity releases only on allowed evidence", () => {
  const staleMs = NOW_MS + TTL + 1_000;
  const staleIso = new Date(staleMs).toISOString();

  test("a lease past TTL stays counted as quarantined capacity and blocks lane-cap until released", () => {
    const fixture = makeAuditStore("gh417-tc10-quarantine");
    seedEntry(fixture.store, "GH-100");
    seedEntry(fixture.store, "GH-101");
    expect(claimLane(fixture.store, "GH-100", { cap: 1 }).ok).toBe(true);
    const blocked = claimLane(fixture.store, "GH-101", {
      cap: 1,
      nowIso: staleIso,
      nowMs: staleMs,
    });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.code).toBe("queue.lease-conflict");
      expect(blocked.detail).toContain("; lane-cap");
    }
    const released = releaseQueueLease(fixture.store, {
      ref: "GH-100",
      nowIso: staleIso,
      nowMs: staleMs,
      fenceToken: "release-gh417-quarantine",
    });
    expect(released.ok).toBe(true);
    const leases = readQueueLeases(fixture.store);
    expect(leases.ok).toBe(true);
    if (leases.ok) {
      const release = leases.records.filter((record) => record.ref === "GH-100").at(-1);
      expect(release?.operation).toBe("released");
      expect(release?.releaseEvidence?.[0]?.kind).toBe("confirmed-finish");
    }
    const admitted = claimLane(fixture.store, "GH-101", {
      cap: 1,
      nowIso: staleIso,
      nowMs: staleMs,
    });
    expect(admitted.ok).toBe(true);
  });

  test("each allowed process release evidence kind releases the slot and records its evidence", () => {
    for (const kind of [
      "confirmed-finish",
      "kernel-identity-absent",
      "service-manager-report",
    ] as const) {
      const fixture = makeAuditStore(`gh417-tc10-${kind}`);
      seedEntry(fixture.store, "GH-100");
      seedEntry(fixture.store, "GH-101");
      expect(claimLane(fixture.store, "GH-100", { cap: 1 }).ok).toBe(true);
      const released = releaseQueueLease(fixture.store, {
        ref: "GH-100",
        nowIso: staleIso,
        nowMs: staleMs,
        fenceToken: `release-gh417-${kind}`,
        releaseEvidence: { kind, detail: `evidence-${kind}` },
      });
      expect(released.ok).toBe(true);
      if (released.ok) expect(released.value.result).toBe("released");
      const leases = readQueueLeases(fixture.store);
      expect(leases.ok).toBe(true);
      if (leases.ok) {
        const release = leases.records.filter((record) => record.ref === "GH-100").at(-1);
        expect(release?.releaseEvidence).toEqual([
          { kind, recordedAt: staleIso, detail: `evidence-${kind}` },
        ]);
      }
      const admitted = claimLane(fixture.store, "GH-101", {
        cap: 1,
        nowIso: staleIso,
        nowMs: staleMs,
      });
      expect(admitted.ok).toBe(true);
    }
  });

  test("a stale same-ref lease under another holder refuses the stale-timeout takeover", () => {
    const fixture = makeAuditStore("gh417-tc10-stale-other-holder");
    seedEntry(fixture.store, "GH-100");
    expect(claimLane(fixture.store, "GH-100", { cap: 2 }).ok).toBe(true);
    const refused = claimQueueLease(fixture.store, {
      ref: "GH-100",
      holder: "lane-other",
      runner: "dispatch",
      weightClass: "standard",
      nowIso: staleIso,
      nowMs: staleMs,
      fenceToken: "claim-gh417-stale-other",
      noRenewal: true,
      lane: { maxConcurrentLanes: 2, minPaidBalancePerLane: 0 },
    });
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.code).toBe("queue.lease-conflict");
      expect(refused.detail).toContain("stale-lease");
      expect(refused.detail).toContain("capacity-quarantined");
    }
    const leases = readQueueLeases(fixture.store);
    expect(leases.ok).toBe(true);
    if (leases.ok) {
      const latest = leases.records.filter((record) => record.ref === "GH-100").at(-1);
      expect(latest?.operation).toBe("acquired");
      expect(latest?.holder).toBe("dispatch");
      expect(leases.records.some((record) => record.operation === "taken-over")).toBe(false);
    }
  });
});
