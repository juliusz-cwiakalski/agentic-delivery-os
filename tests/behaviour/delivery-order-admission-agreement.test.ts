/**
 * GH-497 AC-05 (PROOF-05, TC-05) — the planning read and the delivered lane
 * admission agree: a pair the overlap engine calls parallel admits both claims,
 * and a pair it serializes refuses the second with queue.lease-conflict naming
 * the shared paths.
 *
 * Both sides read the same declared scope and compare with the same pairwise
 * engine, so this suite drives the real `claimQueueLease` with the same scopes
 * `computeDeliveryOrder` read.
 */
import { describe, expect, test } from "bun:test";
import { claimQueueLease, declareQueueEntry } from "../../packages/core/src/app/index";
import type { PlanScope } from "../../packages/core/src/contracts";
import { computeDeliveryOrder } from "../../packages/core/src/domain/plan-overlap";
import { makeAuditStore, removeRoot } from "../fixtures/state/harness";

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

const claim = (
  store: Store,
  ref: string,
  live: { readonly ref: string; readonly scope: PlanScope } | undefined,
  requested: PlanScope,
) =>
  claimQueueLease(store, {
    ref,
    holder: "dispatch",
    runner: "dispatch",
    weightClass: "standard",
    nowIso: NOW_ISO,
    nowMs: NOW_MS,
    fenceToken: `claim-${ref}`,
    noRenewal: true,
    lane: { maxConcurrentLanes: 4, minPaidBalancePerLane: 0 },
    declaredScope: {
      requestedScope: requested,
      live: live === undefined ? [] : [{ ref: live.ref, status: "resolved", scope: live.scope }],
    },
  } as Parameters<typeof claimQueueLease>[1]);

const withStore = (label: string, body: (store: Store) => void): void => {
  const store = makeAuditStore(label);
  try {
    body(store.store);
  } finally {
    removeRoot(store.root);
  }
};

const A: PlanScope = { files: ["packages/core/src/a.ts"] };
const SHARED: PlanScope = { files: ["packages/core/src/a.ts", "packages/core/src/z.ts"] };
const DISJOINT: PlanScope = { files: ["packages/cli/src/commands/queue.ts"] };

const verdict = (left: PlanScope, right: PlanScope): string => {
  const data = computeDeliveryOrder({
    entries: [
      { ref: "GH-501", declaration: "declared", scope: left },
      { ref: "GH-502", declaration: "declared", scope: right },
    ],
    laneCap: 4,
  });
  const row = data.matrix[0];
  if (row === undefined) throw new Error("no matrix row");
  return row.verdict;
};

describe("AC-05 the order and the delivered admission agree", () => {
  test("a parallel pair admits both claims", () => {
    expect(verdict(A, DISJOINT)).toBe("parallel");
    withStore("gh497-agree-parallel", (store) => {
      seed(store, "GH-501");
      seed(store, "GH-502");
      expect(claim(store, "GH-501", undefined, A).ok).toBe(true);
      const second = claim(store, "GH-502", { ref: "GH-501", scope: A }, DISJOINT);
      expect(second.ok).toBe(true);
    });
  });

  test("a run-in-sequence pair refuses the second claim naming the shared paths", () => {
    expect(verdict(A, SHARED)).toBe("run-in-sequence");
    withStore("gh497-agree-sequence", (store) => {
      seed(store, "GH-501");
      seed(store, "GH-502");
      expect(claim(store, "GH-501", undefined, A).ok).toBe(true);
      const second = claim(store, "GH-502", { ref: "GH-501", scope: A }, SHARED);
      expect(second.ok).toBe(false);
      if (second.ok) return;
      expect(second.code).toBe("queue.lease-conflict");
      expect(String(second.detail)).toContain("shared:packages/core/src/a.ts");
    });
  });
});
