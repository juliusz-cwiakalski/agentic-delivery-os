/**
 * GH-412 TC-LANECAP-002/004/006 — the per-repository cap at the claim seam:
 * two lanes admitted at cap 2, a live `repo-exclusive` lease fills every slot,
 * the capacity text appears only above cap 1, and every refusal is pre-session.
 * The composed two-worktree arms are phase 3's.
 */
import { describe, expect, test } from "bun:test";
import {
  claimQueueLease,
  declareQueueEntry,
  readActiveLeases,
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

const claim = (
  store: Parameters<typeof claimQueueLease>[0],
  ref: string,
  cap: number,
  offsetMs = 0,
) =>
  claimQueueLease(store, {
    ref,
    holder: "dispatch",
    runner: "dispatch",
    weightClass: "standard",
    nowIso: new Date(NOW_MS + offsetMs).toISOString(),
    nowMs: NOW_MS + offsetMs,
    fenceToken: `claim-${ref}`,
    noRenewal: true,
    lane: { maxConcurrentLanes: cap, minPaidBalancePerLane: 0 },
  });

describe("TC-LANECAP-002 the cap admits two lanes and refuses the third", () => {
  test("cap 2 admits two work items and a third reads cap:2; live:2", () => {
    const fixture = makeAuditStore("gh412-cap-two");
    seed(fixture.store, "GH-100");
    seed(fixture.store, "GH-101");
    seed(fixture.store, "GH-102");
    expect(claim(fixture.store, "GH-100", 2).ok).toBe(true);
    expect(claim(fixture.store, "GH-101", 2, 1_000).ok).toBe(true);
    const refused = claim(fixture.store, "GH-102", 2, 2_000);
    expect(refused.ok).toBe(false);
    if (refused.ok || refused.code !== "queue.lease-conflict") {
      throw new Error("expected queue.lease-conflict");
    }
    expect(refused.detail).toContain("; cap:2; live:2");
    // The delivered fields precede the capacity text, in their order.
    expect(refused.detail.indexOf("earliestTakeoverAt:")).toBeLessThan(
      refused.detail.indexOf("; cap:2; live:2"),
    );
    const active = readActiveLeases(fixture.store, NOW_MS + 2_000);
    if (active.ok) expect(active.active).toHaveLength(2);
  });

  test("cap 3 with two live lanes admits", () => {
    const fixture = makeAuditStore("gh412-cap-three");
    seed(fixture.store, "GH-100");
    seed(fixture.store, "GH-101");
    seed(fixture.store, "GH-102");
    expect(claim(fixture.store, "GH-100", 3).ok).toBe(true);
    expect(claim(fixture.store, "GH-101", 3, 1_000).ok).toBe(true);
    const admitted = claim(fixture.store, "GH-102", 3, 2_000);
    expect(admitted.ok).toBe(true);
  });
});

describe("TC-LANECAP-004 a live repo-exclusive lease fills every slot", () => {
  test("under a repo-exclusive lease live reads the full cap at cap 2", () => {
    const fixture = makeAuditStore("gh412-cap-exclusive");
    seed(fixture.store, "GH-100");
    seed(fixture.store, "GH-101");
    const exclusive = claimQueueLease(fixture.store, {
      ref: "GH-100",
      holder: "operator",
      runner: "operator",
      weightClass: "standard",
      nowIso: NOW_ISO,
      nowMs: NOW_MS,
      fenceToken: "operator-claim",
    });
    expect(exclusive.ok).toBe(true);
    const refused = claim(fixture.store, "GH-101", 2, 1_000);
    expect(refused.ok).toBe(false);
    if (refused.ok || refused.code !== "queue.lease-conflict") {
      throw new Error("expected queue.lease-conflict");
    }
    expect(refused.detail).toContain("cap:2; live:2");
    expect(refused.conflict.holder).toBe("operator");
  });
});

describe("TC-LANECAP-006 every admission refusal is pre-session", () => {
  test("a cap refusal appends no lease, lane, attempt, or sync record", () => {
    const fixture = makeAuditStore("gh412-cap-refusal-postsessions");
    seed(fixture.store, "GH-100");
    seed(fixture.store, "GH-101");
    expect(claim(fixture.store, "GH-100", 1).ok).toBe(true);
    const before = fixture.store.readRecords();
    expect(before.ok).toBe(true);
    const refused = claim(fixture.store, "GH-101", 1, 1_000);
    expect(refused.ok).toBe(false);
    const after = fixture.store.readRecords();
    expect(after.ok).toBe(true);
    if (!before.ok || !after.ok) return;
    expect(after.value.records.length).toBe(before.value.records.length);
  });

  test("cap 1 carries no capacity text", () => {
    const fixture = makeAuditStore("gh412-cap-no-text");
    seed(fixture.store, "GH-100");
    seed(fixture.store, "GH-101");
    expect(claim(fixture.store, "GH-100", 1).ok).toBe(true);
    const refused = claim(fixture.store, "GH-101", 1, 1_000);
    expect(refused.ok).toBe(false);
    if (refused.ok || refused.code !== "queue.lease-conflict") {
      throw new Error("expected queue.lease-conflict");
    }
    expect(refused.detail).not.toContain("cap:");
    expect(refused.detail).not.toContain("live:");
  });
});
