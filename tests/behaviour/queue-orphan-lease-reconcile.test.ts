/**
 * GH-472 AC-06 (PROOF-06, TC-06) — `jaiship queue reconcile --leases` sweeps
 * orphan leases under one bounded fence: it releases a lease whose ref has no
 * queue entry AND is stale at or beyond its TTL (or has no live lane record),
 * retains a lease whose ref still has an entry, retains a fresh live lease whose
 * entry was removed while its lane record is live, reports the released refs,
 * converges to a no-op on a second run, and refuses the combined
 * `--ref <ref> --leases` form with `input.value.rejected`.
 *
 * Authored RED before the coder: the queue grammar has no `--leases` arm and
 * reconcile never touches leases.
 */
import { describe, expect, test } from "bun:test";
import { appendDispatchLane } from "../../packages/core/src/app/dispatch-ledger";
import {
  queueRemovalRecordKey,
  readActiveLeases,
  readQueueLeases,
} from "../../packages/core/src/app/index";
import {
  DISPATCH_LANE_PAYLOAD_SCHEMA,
  type DispatchLaneRecord,
} from "../../packages/core/src/contracts/dispatch";
import {
  LOCAL_CALLER_PRINCIPAL,
  QUEUE_REMOVAL_RECORD_KIND,
  QUEUE_REMOVAL_SCHEMA,
} from "../../packages/core/src/contracts/index";
import {
  createReconcileHarness,
  REPO_A,
  type ReconcileHarness,
} from "../fixtures/queue/reconcile/harness";

const TTL = 90_000;

/** Remove one queue entry by appending its removal record (fixture construction). */
const removeEntry = (harness: ReconcileHarness, ref: string): void => {
  const store = harness.composition.store;
  const acquired = store.acquireFence(`fixture-removal-${ref}`);
  expect(acquired.ok).toBe(true);
  if (!acquired.ok) return;
  const appended = store.append(acquired.value.handle, {
    kind: QUEUE_REMOVAL_RECORD_KIND,
    recordKey: queueRemovalRecordKey(ref),
    payload: {
      schema: QUEUE_REMOVAL_SCHEMA,
      ref,
      reason: "abandoned",
      recordedAt: harness.nowIso(),
      callerPrincipal: LOCAL_CALLER_PRINCIPAL,
    } as never,
  });
  expect(appended.ok).toBe(true);
  store.releaseFence(acquired.value.handle);
};

/** Append one live (active) dispatch lane record for a ref. */
const seedLiveLane = (harness: ReconcileHarness, ref: string): void => {
  const record: DispatchLaneRecord = {
    schema: DISPATCH_LANE_PAYLOAD_SCHEMA,
    ref,
    repository: REPO_A,
    attemptId: `attempt-${ref}`,
    sessionId: `session-${ref}`,
    harnessKind: "opencode",
    owner: { processId: 1, startedAt: harness.nowIso() },
    iterationOrdinal: 1,
    restartsConsumed: 0,
    state: "active",
    recordedAt: harness.nowIso(),
  };
  const appended = appendDispatchLane(harness.composition.store, `seed-lane-${ref}`, record);
  expect(appended.ok).toBe(true);
};

const releasedRefs = (harness: ReconcileHarness): readonly string[] => {
  const leases = readQueueLeases(harness.composition.store);
  if (!leases.ok) throw new Error("lease read failed");
  return leases.records
    .filter((record) => record.operation === "released")
    .map((record) => record.ref);
};

const activeRefs = (harness: ReconcileHarness): readonly string[] => {
  const active = readActiveLeases(harness.composition.store, harness.nowMs());
  if (!active.ok) throw new Error("active lease read failed");
  return active.active.map((lease) => lease.ref);
};

const sweep = async (harness: ReconcileHarness) => {
  const run = await harness.run(["queue", "reconcile", "--leases", "--json"]);
  return run;
};

const errorCodeOf = (stdout: string): unknown => {
  try {
    return (JSON.parse(stdout) as { readonly error?: { readonly code?: unknown } }).error?.code;
  } catch {
    return undefined;
  }
};

describe("AC-06 a stale no-entry lease is released and reported", () => {
  test("one sweep releases the orphan, reports it, and a second run appends nothing", async () => {
    const harness = createReconcileHarness("gh472-orphan-stale");
    try {
      harness.seedEntry({ ref: "GH-700", priority: 1 });
      harness.seedLease({ ref: "GH-700", holder: "dispatch" });
      harness.advance(TTL + 1_000);
      removeEntry(harness, "GH-700");

      const first = await sweep(harness);
      expect(first.exitCode).toBe(0);
      expect(first.stdout).toContain("GH-700");
      expect(activeRefs(harness)).not.toContain("GH-700");
      expect(releasedRefs(harness)).toContain("GH-700");
      // The sweep performs no tracker read: it is a lease-ledger operation.
      expect(harness.calls()).toHaveLength(0);

      const leasesAfterFirst = readQueueLeases(harness.composition.store);
      if (leasesAfterFirst.ok) {
        const before = leasesAfterFirst.records.length;
        const second = await sweep(harness);
        expect(second.exitCode).toBe(0);
        const leasesAfterSecond = readQueueLeases(harness.composition.store);
        if (!leasesAfterSecond.ok) throw new Error("lease read failed");
        expect(leasesAfterSecond.records.length).toBe(before);
        expect(releasedRefs(harness).filter((ref) => ref === "GH-700")).toHaveLength(1);
      }
    } finally {
      harness.dispose();
    }
  });
});

describe("AC-06 the sweep retains a lease whose ref still has an entry", () => {
  test("a stale lease with a live entry is not released", async () => {
    const harness = createReconcileHarness("gh472-orphan-entry");
    try {
      harness.seedEntry({ ref: "GH-710", priority: 1 });
      harness.seedLease({ ref: "GH-710", holder: "dispatch" });
      harness.advance(TTL + 1_000);

      const run = await sweep(harness);
      expect(run.exitCode).toBe(0);
      expect(releasedRefs(harness)).not.toContain("GH-710");
      expect(activeRefs(harness)).toContain("GH-710");
    } finally {
      harness.dispose();
    }
  });
});

describe("AC-06 a fresh live lease whose entry was removed while its lane runs is retained", () => {
  test("a fresh no-entry lease with an active lane record is never released", async () => {
    const harness = createReconcileHarness("gh472-orphan-live");
    try {
      harness.seedEntry({ ref: "GH-720", priority: 1 });
      harness.seedLease({ ref: "GH-720", holder: "dispatch" });
      removeEntry(harness, "GH-720");
      seedLiveLane(harness, "GH-720");

      const run = await sweep(harness);
      expect(run.exitCode).toBe(0);
      expect(releasedRefs(harness)).not.toContain("GH-720");
      expect(activeRefs(harness)).toContain("GH-720");
    } finally {
      harness.dispose();
    }
  });
});

describe("AC-06 a no-entry lease with no live lane record is released", () => {
  test("a fresh no-entry lease whose lane record is absent is safe to release", async () => {
    const harness = createReconcileHarness("gh472-orphan-no-lane");
    try {
      harness.seedEntry({ ref: "GH-730", priority: 1 });
      harness.seedLease({ ref: "GH-730", holder: "dispatch" });
      removeEntry(harness, "GH-730");

      const run = await sweep(harness);
      expect(run.exitCode).toBe(0);
      expect(releasedRefs(harness)).toContain("GH-730");
      expect(activeRefs(harness)).not.toContain("GH-730");
    } finally {
      harness.dispose();
    }
  });
});

describe("AC-06 the combined --ref with --leases form is refused", () => {
  test("the two arms together are input.value.rejected", async () => {
    const harness = createReconcileHarness("gh472-orphan-combined");
    try {
      const run = await harness.run([
        "queue",
        "reconcile",
        "--ref",
        "GH-740",
        "--leases",
        "--json",
      ]);
      expect(run.exitCode).not.toBe(0);
      expect(errorCodeOf(run.stdout)).toBe("input.value.rejected");
    } finally {
      harness.dispose();
    }
  });
});
