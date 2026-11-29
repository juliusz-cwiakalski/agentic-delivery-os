/**
 * GH-412 TC-LANECAP-005 — atomic admission: the verdict is decided inside the
 * claim fence, so a claim that meets the fence held re-decides afterwards and
 * the cap is never exceeded by two sequential invocations.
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
  fenceToken: string,
  offsetMs = 0,
) =>
  claimQueueLease(store, {
    ref,
    holder: "dispatch",
    runner: "dispatch",
    weightClass: "standard",
    nowIso: new Date(NOW_MS + offsetMs).toISOString(),
    nowMs: NOW_MS + offsetMs,
    fenceToken,
    noRenewal: true,
    lane: { maxConcurrentLanes: cap, minPaidBalancePerLane: 0 },
  });

describe("TC-LANECAP-005 the cap is decided inside the fence", () => {
  test("a claim that meets the fence held re-decides and admits exactly once", () => {
    const fixture = makeAuditStore("gh412-cap-atomic");
    seed(fixture.store, "GH-100");
    seed(fixture.store, "GH-101");
    const held = fixture.store.acquireFence("external-invocation");
    expect(held.ok).toBe(true);
    if (!held.ok) return;
    const contended = claim(fixture.store, "GH-100", 2, "claim-contended");
    expect(contended.ok).toBe(false);
    if (!contended.ok) expect(contended.code).toBe("state.lock.busy");
    fixture.store.releaseFence(held.value.handle);
    const admitted = claim(fixture.store, "GH-100", 2, "claim-retry");
    expect(admitted.ok).toBe(true);
    const second = claim(fixture.store, "GH-101", 1, "claim-second");
    expect(second.ok).toBe(false);
    const active = readActiveLeases(fixture.store, NOW_MS);
    if (active.ok) expect(active.active).toHaveLength(1);
  });

  test("two sequential invocations never admit past cap 1 or cap 2", () => {
    for (const cap of [1, 2] as const) {
      const fixture = makeAuditStore(`gh412-cap-seq-${String(cap)}`);
      const refs = ["GH-100", "GH-101", "GH-102"];
      for (const ref of refs) seed(fixture.store, ref);
      const outcomes = refs.map((ref, index) =>
        claim(fixture.store, ref, cap, `claim-${ref}`, index * 1_000),
      );
      expect(outcomes.filter((outcome) => outcome.ok)).toHaveLength(cap);
      const active = readActiveLeases(fixture.store, NOW_MS);
      if (active.ok) expect(active.active.length).toBeLessThanOrEqual(cap);
    }
  });
});
