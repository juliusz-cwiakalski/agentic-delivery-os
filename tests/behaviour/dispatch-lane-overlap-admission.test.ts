/**
 * GH-472 AC-03 (PROOF-03, TC-03) — lane admission by declared-path overlap: a
 * disjoint live lane admits independent of the numeric cap, an overlapping live
 * lane refuses `queue.lease-conflict` naming the shared paths and appends no
 * lease, a live lane whose contract or plan is unreadable (or unresolved) fails
 * closed, a prep lane with no declared paths never blocks on disjointness, a
 * live repo-exclusive lease still refuses every lane, and a claim with no
 * declared-scope input keeps the delivered numeric-cap behavior.
 *
 * The injected `declaredScope` input is the seam the coder adds to
 * `claimQueueLease` (and passes through `claimDispatchLease`): each live lane's
 * resolved scope is read before the fence, so only the resolved paths cross it.
 *
 * Authored RED before the coder: the base lane claim reads no declared scope and
 * refuses every second lane at the numeric cap.
 */
import { describe, expect, test } from "bun:test";
import {
  claimDispatchLease,
  claimQueueLease,
  declareQueueEntry,
  readActiveLeases,
  readQueueLeases,
} from "../../packages/core/src/app/index";
import { makeAuditStore } from "../fixtures/state/harness";

const NOW_ISO = "2026-11-28T10:00:00Z";
const NOW_MS = Date.parse(NOW_ISO);
const REPO = "github.com/acme/widgets";

/** One live lane's declared scope as the composition resolved it before the fence. */
type LiveDeclaredScope =
  | { readonly ref: string; readonly status: "resolved"; readonly paths: readonly string[] }
  | { readonly ref: string; readonly status: "unreadable" };

/** The additive declared-scope input the lane claim accepts. */
type DeclaredScopeInput = {
  readonly requestedPaths: readonly string[];
  readonly live: readonly LiveDeclaredScope[];
};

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
  options: {
    readonly cap?: number;
    readonly offsetMs?: number;
    readonly declaredScope?: DeclaredScopeInput;
    readonly holder?: string;
    readonly lane?: boolean;
  } = {},
) => {
  const offsetMs = options.offsetMs ?? 0;
  const lane =
    options.lane === false
      ? {}
      : {
          lane: { maxConcurrentLanes: options.cap ?? 2, minPaidBalancePerLane: 0 },
        };
  const request = {
    ref,
    holder: options.holder ?? "dispatch",
    runner: options.holder ?? "dispatch",
    weightClass: "standard" as const,
    nowIso: new Date(NOW_MS + offsetMs).toISOString(),
    nowMs: NOW_MS + offsetMs,
    fenceToken: `claim-${ref}-${options.holder ?? "dispatch"}`,
    noRenewal: true,
    ...lane,
    ...(options.declaredScope === undefined ? {} : { declaredScope: options.declaredScope }),
  };
  return claimQueueLease(store, request as Parameters<typeof claimQueueLease>[1]);
};

const leaseCount = (store: Store): number => {
  const leases = readQueueLeases(store);
  if (!leases.ok) throw new Error("lease read failed");
  return leases.records.length;
};

describe("AC-03 disjoint live scopes admit independent of the numeric cap", () => {
  test("a disjoint lane is admitted at cap 1 while the other lane stays live", () => {
    const fixture = makeAuditStore("gh472-overlap-disjoint");
    seed(fixture.store, "GH-100");
    seed(fixture.store, "GH-101");
    expect(claim(fixture.store, "GH-100", { cap: 1 }).ok).toBe(true);

    const admitted = claim(fixture.store, "GH-101", {
      cap: 1,
      offsetMs: 1_000,
      declaredScope: {
        requestedPaths: ["src/b.ts"],
        live: [{ ref: "GH-100", status: "resolved", paths: ["src/a.ts"] }],
      },
    });
    expect(admitted.ok).toBe(true);
    const active = readActiveLeases(fixture.store, NOW_MS + 1_000);
    if (!active.ok) throw new Error("active read failed");
    expect(active.active.map((lease) => lease.ref).sort()).toEqual(["GH-100", "GH-101"]);
  });

  test("two disjoint prep lanes are both admitted at cap 1", () => {
    const fixture = makeAuditStore("gh472-overlap-prep");
    seed(fixture.store, "GH-110");
    seed(fixture.store, "GH-111");
    seed(fixture.store, "GH-112");
    expect(claim(fixture.store, "GH-110", { cap: 1 }).ok).toBe(true);
    expect(
      claim(fixture.store, "GH-111", {
        cap: 1,
        offsetMs: 1_000,
        declaredScope: {
          requestedPaths: [],
          live: [{ ref: "GH-110", status: "resolved", paths: ["src/a.ts"] }],
        },
      }).ok,
    ).toBe(true);
    expect(
      claim(fixture.store, "GH-112", {
        cap: 1,
        offsetMs: 2_000,
        declaredScope: {
          requestedPaths: [],
          live: [
            { ref: "GH-110", status: "resolved", paths: ["src/a.ts"] },
            { ref: "GH-111", status: "resolved", paths: [] },
          ],
        },
      }).ok,
    ).toBe(true);
    const active = readActiveLeases(fixture.store, NOW_MS + 2_000);
    if (!active.ok) throw new Error("active read failed");
    expect(active.active).toHaveLength(3);
  });
});

describe("AC-03 an overlapping live scope refuses queue.lease-conflict with the shared paths", () => {
  test("the refusal names the overlapping ref and the shared paths and appends no lease", () => {
    const fixture = makeAuditStore("gh472-overlap-shared");
    seed(fixture.store, "GH-120");
    seed(fixture.store, "GH-121");
    expect(claim(fixture.store, "GH-120", { cap: 2 }).ok).toBe(true);
    const leasesBefore = leaseCount(fixture.store);

    const refused = claim(fixture.store, "GH-121", {
      cap: 2,
      offsetMs: 1_000,
      declaredScope: {
        requestedPaths: ["src/shared.ts", "src/b.ts"],
        live: [{ ref: "GH-120", status: "resolved", paths: ["src/shared.ts"] }],
      },
    });
    expect(refused.ok).toBe(false);
    if (refused.ok) return;
    expect(refused.code).toBe("queue.lease-conflict");
    expect(refused.detail).toContain("GH-120");
    expect(refused.detail).toContain("src/shared.ts");
    if ("conflict" in refused) expect(refused.conflict).toBeDefined();
    // No lease is appended for the refused claimant.
    expect(leaseCount(fixture.store)).toBe(leasesBefore);
  });
});

describe("AC-03 a live lane with an unreadable or unresolved scope fails admission closed", () => {
  test("an unreadable live scope refuses a disjoint delivery claimant", () => {
    const fixture = makeAuditStore("gh472-overlap-unreadable");
    seed(fixture.store, "GH-130");
    seed(fixture.store, "GH-131");
    expect(claim(fixture.store, "GH-130", { cap: 2 }).ok).toBe(true);

    const refused = claim(fixture.store, "GH-131", {
      cap: 2,
      offsetMs: 1_000,
      declaredScope: {
        requestedPaths: ["src/b.ts"],
        live: [{ ref: "GH-130", status: "unreadable" }],
      },
    });
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.code).toBe("queue.lease-conflict");
      expect(refused.detail).toContain("GH-130");
    }
  });

  test("a live lane with no resolved scope entry refuses rather than admitting", () => {
    const fixture = makeAuditStore("gh472-overlap-missing");
    seed(fixture.store, "GH-132");
    seed(fixture.store, "GH-133");
    expect(claim(fixture.store, "GH-132", { cap: 2 }).ok).toBe(true);

    const refused = claim(fixture.store, "GH-133", {
      cap: 2,
      offsetMs: 1_000,
      declaredScope: { requestedPaths: ["src/b.ts"], live: [] },
    });
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.code).toBe("queue.lease-conflict");
  });

  test("a live lane that reads as empty (a prep lane) does not block a disjoint claimant", () => {
    const fixture = makeAuditStore("gh472-overlap-empty");
    seed(fixture.store, "GH-134");
    seed(fixture.store, "GH-135");
    expect(claim(fixture.store, "GH-134", { cap: 2 }).ok).toBe(true);

    const admitted = claim(fixture.store, "GH-135", {
      cap: 2,
      offsetMs: 1_000,
      declaredScope: {
        requestedPaths: ["src/b.ts"],
        live: [{ ref: "GH-134", status: "resolved", paths: [] }],
      },
    });
    expect(admitted.ok).toBe(true);
  });
});

describe("AC-03 the delivered modes are preserved", () => {
  test("a live repo-exclusive lease refuses every lane", () => {
    const fixture = makeAuditStore("gh472-overlap-exclusive");
    seed(fixture.store, "GH-140");
    seed(fixture.store, "GH-141");
    // The operator claim takes the repo-exclusive lease under the repository key.
    const operator = claim(fixture.store, "GH-140", {
      cap: 2,
      holder: "operator",
      lane: false,
    });
    expect(operator.ok).toBe(true);
    if (operator.ok) expect(operator.value.lease.scope).toBe("repo-exclusive");

    const refused = claim(fixture.store, "GH-141", {
      cap: 2,
      offsetMs: 1_000,
      declaredScope: {
        requestedPaths: ["src/b.ts"],
        live: [{ ref: "GH-140", status: "resolved", paths: ["src/a.ts"] }],
      },
    });
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.code).toBe("queue.lease-conflict");
      expect(refused.detail).toContain("operator");
    }
  });

  test("a claim with no declared-scope input keeps the numeric-cap refusal", () => {
    const fixture = makeAuditStore("gh472-overlap-no-scope");
    seed(fixture.store, "GH-150");
    seed(fixture.store, "GH-151");
    expect(claim(fixture.store, "GH-150", { cap: 1 }).ok).toBe(true);
    const refused = claim(fixture.store, "GH-151", { cap: 1, offsetMs: 1_000 });
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.code).toBe("queue.lease-conflict");
      // The delivered cap refusal detail is unchanged (no overlap facts).
      expect(refused.detail).not.toContain("overlap");
    }
  });
});

describe("AC-03 the dispatch claim passes the declared scope through", () => {
  test("claimDispatchLease admits a disjoint lane at cap 1", async () => {
    const fixture = makeAuditStore("gh472-overlap-dispatch");
    seed(fixture.store, "GH-160");
    seed(fixture.store, "GH-161");
    expect(claim(fixture.store, "GH-160", { cap: 1 }).ok).toBe(true);

    const request = {
      ref: "GH-161",
      nowIso: () => new Date(NOW_MS + 1_000).toISOString(),
      nowMs: () => NOW_MS + 1_000,
      fenceToken: "claim-dispatch-GH-161",
      lane: { maxConcurrentLanes: 1, minPaidBalancePerLane: 0 },
      declaredScope: {
        requestedPaths: ["src/b.ts"],
        live: [{ ref: "GH-160", status: "resolved", paths: ["src/a.ts"] }],
      } satisfies DeclaredScopeInput,
    };
    const admitted = await claimDispatchLease(
      fixture.store,
      request as Parameters<typeof claimDispatchLease>[1],
    );
    expect(admitted.ok).toBe(true);
  });
});
