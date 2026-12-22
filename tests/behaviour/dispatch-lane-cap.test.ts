/**
 * GH-412 TC-LANECAP-002/004/006 — the per-repository cap at the claim seam:
 * two lanes admitted at cap 2, a live `repo-exclusive` lease fills every slot,
 * the capacity text appears only above cap 1, and every refusal is pre-session.
 * The composed two-worktree arms are phase 3's.
 */
import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { appendDispatchLaneSync } from "../../packages/core/src/app/dispatch-ledger";
import {
  claimDispatchLease,
  claimQueueLease,
  declareQueueEntry,
  readActiveLeases,
  releaseQueueLease,
} from "../../packages/core/src/app/index";
import { resolveLaneSettings } from "../../packages/core/src/index";
import { makeAuditStore } from "../fixtures/state/harness";

const NOW_ISO = "2026-11-28T10:00:00Z";
const NOW_MS = Date.parse(NOW_ISO);
const REPO = "github.com/acme/widgets";

const seed = (
  store: Parameters<typeof declareQueueEntry>[0],
  ref: string,
  repositoryRoot = "/work/widgets",
): void => {
  const seeded = declareQueueEntry(store, {
    ref,
    repository: REPO,
    repositoryRoot,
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
  }, 30_000);

  test("cap 3 with two live lanes admits", () => {
    const fixture = makeAuditStore("gh412-cap-three");
    seed(fixture.store, "GH-100");
    seed(fixture.store, "GH-101");
    seed(fixture.store, "GH-102");
    expect(claim(fixture.store, "GH-100", 3).ok).toBe(true);
    expect(claim(fixture.store, "GH-101", 3, 1_000).ok).toBe(true);
    const admitted = claim(fixture.store, "GH-102", 3, 2_000);
    expect(admitted.ok).toBe(true);
  }, 30_000);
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
  }, 30_000);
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
  }, 30_000);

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
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* GH-412 TC-LANECAP-002/003 — the real two-worktree arms (TP-R5).            */
/* A temporary real clone with two linked worktrees, two lane claims, and the */
/* cross-worktree single-flight refusal over the shared state root.           */
/* ------------------------------------------------------------------------- */

describe("TC-LANECAP-002 two lanes run in two real worktrees", () => {
  test("cap 2 claims two worktree leases, two worktrees exist, main stays on base", async () => {
    const { createGitFixture } = await import("../fixtures/dispatch/parity/temp-repo");
    const git = createGitFixture({ label: "gh412-two-lanes", branch: "main-tools" });
    const { makeIdentity, openStore } = await import("../fixtures/state/harness");
    const identity = makeIdentity(git.root);
    const { store, edge } = openStore(identity);
    try {
      const laneA = git.addWorktree("lane-a", "feat/GH-100/a");
      const laneB = git.addWorktree("lane-b", "feat/GH-101/b");
      expect(laneA).not.toBe(laneB);
      expect(existsSync(laneA)).toBe(true);
      expect(existsSync(laneB)).toBe(true);
      for (const ref of ["GH-100", "GH-101"]) seed(store, ref, git.checkout);
      expect(claim(store, "GH-100", 2).ok).toBe(true);
      expect(claim(store, "GH-101", 2, 1_000).ok).toBe(true);
      const active = readActiveLeases(store, NOW_MS + 1_000);
      expect(active.ok).toBe(true);
      if (active.ok) {
        expect(active.active).toHaveLength(2);
        expect(active.active.every((lease) => lease.scope === "worktree")).toBe(true);
      }
      // The main checkout is untouched on the base branch and clean.
      expect(git.run(["rev-parse", "--abbrev-ref", "HEAD"])).toBe("main-tools");
      expect(git.run(["status", "--porcelain"])).toBe("");
      expect(edge).toBeDefined();
    } finally {
      git.dispose();
    }
  }, 30_000);
});

describe("TC-LANECAP-003 cross-worktree single flight over the shared state root", () => {
  test("a second dispatch of a live work item from the sibling worktree refuses", async () => {
    const { createGitFixture } = await import("../fixtures/dispatch/parity/temp-repo");
    const git = createGitFixture({ label: "gh412-cross-worktree", branch: "main-tools" });
    const { makeIdentity, openStore } = await import("../fixtures/state/harness");
    // Two stores over the clone's common state root: what two linked worktrees share.
    const identity = makeIdentity(git.root);
    const first = openStore(identity);
    const second = openStore(identity);
    try {
      const laneA = git.addWorktree("lane-a", "feat/GH-100/a");
      expect(existsSync(laneA)).toBe(true);
      seed(first.store, "GH-100", git.checkout);
      expect(claim(first.store, "GH-100", 2).ok).toBe(true);
      // The sibling store sees the same lease: one shared state root.
      const seen = readActiveLeases(second.store, NOW_MS);
      expect(seen.ok).toBe(true);
      if (seen.ok) expect(seen.active).toHaveLength(1);
      const refused = claim(second.store, "GH-100", 2, 1_000);
      expect(refused.ok).toBe(false);
      if (!refused.ok && refused.code === "queue.single-flight") {
        expect(refused.holder).toBe("dispatch");
      } else {
        throw new Error("expected queue.single-flight");
      }
    } finally {
      git.dispose();
    }
  }, 30_000);
});

/* GH-412 R49 — composed admission arms. */
const COMPOSED_REPO = "github.com/acme/widgets";
const NOW = Date.parse("2026-11-28T10:00:00Z");

const laneValues = (overrides: Record<string, unknown> = {}) => {
  const resolved = resolveLaneSettings({
    lane: { "liveness-interval": 30000, "restart-budget": 3, ...overrides },
  } as never);
  if (!resolved.ok) throw new Error(JSON.stringify(resolved.error));
  return resolved.value;
};

const seedComposed = (store: Parameters<typeof declareQueueEntry>[0], ref: string): void => {
  const declared = declareQueueEntry(store, {
    ref,
    repository: COMPOSED_REPO,
    repositoryRoot: "/work/widgets",
    priority: 1,
    recordedAt: "2026-11-28T10:00:00.000Z",
    fenceToken: `seed-${ref}`,
  });
  if (!declared.ok) throw new Error(JSON.stringify(declared));
};

const claimComposed = (
  store: Parameters<typeof claimDispatchLease>[0],
  ref: string,
  lane: ReturnType<typeof laneValues>,
  offset = 0,
) =>
  claimDispatchLease(store, {
    ref,
    nowIso: () => new Date(NOW + offset).toISOString(),
    nowMs: () => NOW + offset,
    fenceToken: `claim-${ref}`,
    lane: {
      maxConcurrentLanes: lane.maxConcurrentLanes,
      minPaidBalancePerLane: lane.minPaidBalancePerLane,
      ...(lane.paidBalance === undefined ? {} : { paidBalance: lane.paidBalance }),
    },
  });

describe("R49 composed cap, budget, sync, and guard", () => {
  test("cap 2 admits two lanes and the third is refused", async () => {
    const fixture = makeAuditStore("r49-cap");
    for (const ref of ["GH-100", "GH-101", "GH-102"]) seedComposed(fixture.store, ref);
    const lane = laneValues({ "max-concurrent-lanes": 2 });
    expect((await claimComposed(fixture.store, "GH-100", lane)).ok).toBe(true);
    expect((await claimComposed(fixture.store, "GH-101", lane, 1)).ok).toBe(true);
    const third = await claimComposed(fixture.store, "GH-102", lane, 2);
    expect(third.ok).toBe(false);
    if (!third.ok) expect(third.code).toBe("queue.lease-conflict");
  }, 30_000);

  test("the configured budget refuses at the composed claim", async () => {
    const fixture = makeAuditStore("r49-budget");
    seedComposed(fixture.store, "GH-100");
    const lane = laneValues({ "min-paid-balance-per-lane": 5 });
    const refused = await claimComposed(fixture.store, "GH-100", lane);
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.code).toBe("queue.budget-unmet");
  }, 30_000);

  test("the declared budget admits at the configured total", async () => {
    const fixture = makeAuditStore("r49-budget-ok");
    seedComposed(fixture.store, "GH-100");
    const lane = laneValues({
      "min-paid-balance-per-lane": 5,
      "paid-balance": 5,
    });
    expect((await claimComposed(fixture.store, "GH-100", lane)).ok).toBe(true);
  }, 30_000);

  test("a consumed sync iteration refuses the next claim of the ref that consumed it", async () => {
    const fixture = makeAuditStore("r49-sync");
    seedComposed(fixture.store, "GH-100");
    seedComposed(fixture.store, "GH-101");
    const lane = laneValues({ "max-concurrent-lanes": 2 });
    expect((await claimComposed(fixture.store, "GH-100", lane)).ok).toBe(true);
    const appended = appendDispatchLaneSync(fixture.store, "r49-sync", {
      schema: "delivery.dispatch.lane-sync.v1",
      ref: "GH-100",
      repository: COMPOSED_REPO,
      branch: "feat/GH-100/x",
      baseRef: "main-tools",
      baseHead: "1111111111111111111111111111111111111111",
      headBefore: "2222222222222222222222222222222222222222",
      outcome: "synced",
      headAfter: "3333333333333333333333333333333333333333",
      iteration: 1,
      recordedAt: "2026-11-28T10:00:00.000Z",
    });
    expect(appended.ok).toBe(true);
    // GH-472 AC-04: another ref is not charged GH-100's consumed iteration.
    expect((await claimComposed(fixture.store, "GH-101", lane, 1)).ok).toBe(true);
    const released = releaseQueueLease(fixture.store, {
      ref: "GH-100",
      nowIso: new Date(NOW + 2).toISOString(),
      nowMs: NOW + 2,
      fenceToken: "release-GH-100",
    });
    expect(released.ok).toBe(true);
    const refused = await claimComposed(fixture.store, "GH-100", lane, 3);
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.code).toBe("queue.sync-budget-exhausted");
  }, 30_000);

  test("the worktree guard refuses cap 2 with worktrees disabled", () => {
    const resolved = resolveLaneSettings({
      lane: {
        "liveness-interval": 30000,
        "restart-budget": 3,
        "max-concurrent-lanes": 2,
        "disable-worktrees": true,
      },
    } as never);
    expect(resolved.ok).toBe(false);
    if (!resolved.ok) {
      expect(resolved.error.code).toBe("config.value.invalid");
      expect(resolved.error.key).toBe("lane.max-concurrent-lanes");
    }
  }, 30_000);
});
