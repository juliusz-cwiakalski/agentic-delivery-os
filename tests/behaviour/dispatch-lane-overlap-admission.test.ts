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
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { nodePmNotesFileSystemFacts } from "../../packages/adapters/src/file/index";
import { readLiveDeclaredScope } from "../../packages/cli/src/edge";
import type { PlanDocument, PlanScope } from "../../packages/core/src/contracts";
import {
  claimDispatchLease,
  claimQueueLease,
  declareQueueEntry,
  readActiveLeases,
  readQueueLeases,
} from "../../packages/core/src/app/index";
import { computePlanOverlap } from "../../packages/core/src/domain/plan-overlap";
import {
  CHANGE_REF,
  CONTRACT_V1,
  createHarness as createWriteHarness,
  invoke as invokeWrite,
} from "../fixtures/contract/write/harness";
import { makeAuditStore, makeTempRoot, removeRoot } from "../fixtures/state/harness";

const NOW_ISO = "2026-11-28T10:00:00Z";
const NOW_MS = Date.parse(NOW_ISO);
const REPO = "github.com/acme/widgets";

/** One live lane's declared scope as the composition resolved it before the fence. */
type LiveDeclaredScope =
  | { readonly ref: string; readonly status: "resolved"; readonly scope: PlanScope }
  | { readonly ref: string; readonly status: "unreadable" };

/** The additive declared-scope input the lane claim accepts. */
type DeclaredScopeInput = {
  readonly requestedScope: PlanScope;
  readonly live: readonly LiveDeclaredScope[];
};

/** A one-phase plan document carrying one typed scope. */
const scopeDocument = (ref: string, scope: PlanScope): PlanDocument => ({
  schemaVersion: "delivery.plan.v1",
  workItemRef: ref,
  tier: { name: "lite" },
  phases: [{ id: 1, title: ref, kind: "delivery", scope }],
});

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
        requestedScope: { files: ["src/b.ts"] },
        live: [{ ref: "GH-100", status: "resolved", scope: { files: ["src/a.ts"] } }],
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
          requestedScope: {},
          live: [{ ref: "GH-110", status: "resolved", scope: { files: ["src/a.ts"] } }],
        },
      }).ok,
    ).toBe(true);
    expect(
      claim(fixture.store, "GH-112", {
        cap: 1,
        offsetMs: 2_000,
        declaredScope: {
          requestedScope: {},
          live: [
            { ref: "GH-110", status: "resolved", scope: { files: ["src/a.ts"] } },
            { ref: "GH-111", status: "resolved", scope: {} },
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
        requestedScope: { files: ["src/shared.ts", "src/b.ts"] },
        live: [{ ref: "GH-120", status: "resolved", scope: { files: ["src/shared.ts"] } }],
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
        requestedScope: { files: ["src/b.ts"] },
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
      declaredScope: { requestedScope: { files: ["src/b.ts"] }, live: [] },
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
        requestedScope: { files: ["src/b.ts"] },
        live: [{ ref: "GH-134", status: "resolved", scope: {} }],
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
        requestedScope: { files: ["src/b.ts"] },
        live: [{ ref: "GH-140", status: "resolved", scope: { files: ["src/a.ts"] } }],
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
        requestedScope: { files: ["src/b.ts"] },
        live: [{ ref: "GH-160", status: "resolved", scope: { files: ["src/a.ts"] } }],
      } satisfies DeclaredScopeInput,
    };
    const admitted = await claimDispatchLease(
      fixture.store,
      request as Parameters<typeof claimDispatchLease>[1],
    );
    expect(admitted.ok).toBe(true);
  });
});

describe("AC-03 the typed scope keeps folder and glob coverage (RFIND-20)", () => {
  test("a live folder scope refuses a requested file inside it, naming the shared file", () => {
    const fixture = makeAuditStore("gh472-overlap-folder-file");
    seed(fixture.store, "GH-200");
    seed(fixture.store, "GH-201");
    expect(claim(fixture.store, "GH-200", { cap: 2 }).ok).toBe(true);

    const refused = claim(fixture.store, "GH-201", {
      cap: 2,
      offsetMs: 1_000,
      declaredScope: {
        requestedScope: { files: ["packages/core/src/index.ts"] },
        live: [{ ref: "GH-200", status: "resolved", scope: { folders: ["packages/core"] } }],
      },
    });
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.code).toBe("queue.lease-conflict");
      expect(refused.detail).toContain("GH-200");
      expect(refused.detail).toContain("packages/core/src/index.ts");
    }
  });

  test("a requested folder scope refuses a live file inside it (symmetric)", () => {
    const fixture = makeAuditStore("gh472-overlap-file-folder");
    seed(fixture.store, "GH-202");
    seed(fixture.store, "GH-203");
    expect(claim(fixture.store, "GH-202", { cap: 2 }).ok).toBe(true);

    const refused = claim(fixture.store, "GH-203", {
      cap: 2,
      offsetMs: 1_000,
      declaredScope: {
        requestedScope: { folders: ["packages/core"] },
        live: [{ ref: "GH-202", status: "resolved", scope: { files: ["packages/core/src/x.ts"] } }],
      },
    });
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.code).toBe("queue.lease-conflict");
      expect(refused.detail).toContain("packages/core/src/x.ts");
    }
  });

  test("a live package glob refuses a requested file it matches", () => {
    const fixture = makeAuditStore("gh472-overlap-glob-file");
    seed(fixture.store, "GH-204");
    seed(fixture.store, "GH-205");
    expect(claim(fixture.store, "GH-204", { cap: 2 }).ok).toBe(true);

    const refused = claim(fixture.store, "GH-205", {
      cap: 2,
      offsetMs: 1_000,
      declaredScope: {
        requestedScope: { files: ["packages/core/src/index.ts"] },
        live: [{ ref: "GH-204", status: "resolved", scope: { packages: ["packages/core/**"] } }],
      },
    });
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.code).toBe("queue.lease-conflict");
      expect(refused.detail).toContain("packages/core/src/index.ts");
    }
  });

  test("the typed pair reproduces run-in-sequence through the pure engine", () => {
    const folderVsFile = computePlanOverlap({
      refA: "GH-206",
      planA: scopeDocument("GH-206", { folders: ["packages/core"] }),
      refB: "GH-207",
      planB: scopeDocument("GH-207", { files: ["packages/core/src/index.ts"] }),
    });
    expect(folderVsFile.verdict).toBe("run-in-sequence");
    expect(folderVsFile.overlappingPaths).toContain("packages/core/src/index.ts");

    const globVsFile = computePlanOverlap({
      refA: "GH-208",
      planA: scopeDocument("GH-208", { packages: ["packages/core/**"] }),
      refB: "GH-209",
      planB: scopeDocument("GH-209", { files: ["packages/core/src/index.ts"] }),
    });
    expect(globVsFile.verdict).toBe("run-in-sequence");
    expect(globVsFile.overlappingPaths).toContain("packages/core/src/index.ts");
  });
});

describe("TC-07 a path added through path-sync participates in dispatch lane admission", () => {
  test("a live lane whose contract received a path-sync addition conflicts on the added path", async () => {
    const SOLO = "packages/core/src/solo.ts";
    const SHARED = "packages/core/src/shared.ts";
    const target = createWriteHarness({
      contract: CONTRACT_V1.replace(
        'paths: ["packages/core/src/index.ts"]',
        `paths: [${JSON.stringify(SOLO)}]`,
      ),
    });
    const fixture = makeAuditStore("gh526-path-sync-admission");
    try {
      const formPath = join(target.root, "path-sync-admission.yaml");
      writeFileSync(formPath, `phase: "PH-01"\nadd:\n  - ${SHARED}\n`, "utf8");
      const synced = await invokeWrite(
        target,
        ["path-sync", CHANGE_REF, "--from-file", formPath],
        { "--from-file": formPath, "--role": "coder" },
      );
      expect(synced.arm).toBe("contract");

      const liveScope = readLiveDeclaredScope({
        ref: CHANGE_REF,
        lane: { worktreePath: target.root },
        checkoutRoot: target.root,
        fs: nodePmNotesFileSystemFacts(),
      });
      expect(liveScope.status).toBe("resolved");
      if (liveScope.status === "resolved") {
        expect(liveScope.scope.files).toContain(SHARED);
      }

      seed(fixture.store, CHANGE_REF);
      seed(fixture.store, "GH-902");
      seed(fixture.store, "GH-903");
      expect(claim(fixture.store, CHANGE_REF, { cap: 2 }).ok).toBe(true);

      const refused = claim(fixture.store, "GH-902", {
        cap: 2,
        offsetMs: 1_000,
        declaredScope: {
          requestedScope: { files: [SHARED] },
          live: [liveScope],
        },
      });
      expect(refused.ok).toBe(false);
      if (!refused.ok) {
        expect(refused.code).toBe("queue.lease-conflict");
        expect(refused.detail).toContain(CHANGE_REF);
        expect(refused.detail).toContain(SHARED);
      }

      const admitted = claim(fixture.store, "GH-903", {
        cap: 2,
        offsetMs: 2_000,
        declaredScope: {
          requestedScope: { files: ["packages/core/src/disjoint.ts"] },
          live: [liveScope],
        },
      });
      expect(admitted.ok).toBe(true);
    } finally {
      target.dispose();
      removeRoot(fixture.root);
    }
  });
});

describe("AC-03 the pre-fence live-scope reader fails closed on an absent source (RFIND-22)", () => {
  test("a recorded worktree that is absent on disk is unreadable and refuses the claim", () => {
    const root = makeTempRoot("gh472-overlap-absent-worktree");
    try {
      const fixture = makeAuditStore("gh472-overlap-absent-worktree");
      seed(fixture.store, "GH-210");
      seed(fixture.store, "GH-211");
      expect(claim(fixture.store, "GH-210", { cap: 2 }).ok).toBe(true);

      const liveScope = readLiveDeclaredScope({
        ref: "GH-210",
        lane: { worktreePath: join(root, "gone-worktree") },
        checkoutRoot: root,
        fs: nodePmNotesFileSystemFacts(),
      });
      expect(liveScope.status).toBe("unreadable");

      const refused = claim(fixture.store, "GH-211", {
        cap: 2,
        offsetMs: 1_000,
        declaredScope: {
          requestedScope: { files: ["src/b.ts"] },
          live: [liveScope],
        },
      });
      expect(refused.ok).toBe(false);
      if (!refused.ok) {
        expect(refused.code).toBe("queue.lease-conflict");
        expect(refused.detail).toContain("GH-210");
      }
    } finally {
      removeRoot(root);
    }
  });

  test("a live lane with no lane record yet is unreadable and refuses the claim", () => {
    const fixture = makeAuditStore("gh472-overlap-no-worktree");
    seed(fixture.store, "GH-212");
    seed(fixture.store, "GH-213");
    expect(claim(fixture.store, "GH-212", { cap: 2 }).ok).toBe(true);

    const liveScope = readLiveDeclaredScope({
      ref: "GH-212",
      lane: undefined,
      checkoutRoot: process.cwd(),
      fs: nodePmNotesFileSystemFacts(),
    });
    expect(liveScope.status).toBe("unreadable");

    const refused = claim(fixture.store, "GH-213", {
      cap: 2,
      offsetMs: 1_000,
      declaredScope: {
        requestedScope: { files: ["src/b.ts"] },
        live: [liveScope],
      },
    });
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.code).toBe("queue.lease-conflict");
  });

  test("a readable worktree with no contract or plan is prep-empty and does not block", () => {
    const root = makeTempRoot("gh472-overlap-prep-worktree");
    try {
      const worktree = join(root, "worktree");
      mkdirSync(join(worktree, "doc", "changes"), { recursive: true });
      const liveScope = readLiveDeclaredScope({
        ref: "GH-214",
        lane: { worktreePath: worktree },
        checkoutRoot: root,
        fs: nodePmNotesFileSystemFacts(),
      });
      expect(liveScope.status).toBe("resolved");
      if (liveScope.status === "resolved") expect(liveScope.scope).toEqual({});

      const fixture = makeAuditStore("gh472-overlap-prep-worktree");
      seed(fixture.store, "GH-214");
      seed(fixture.store, "GH-215");
      expect(claim(fixture.store, "GH-214", { cap: 2 }).ok).toBe(true);

      const admitted = claim(fixture.store, "GH-215", {
        cap: 2,
        offsetMs: 1_000,
        declaredScope: {
          requestedScope: { files: ["src/b.ts"] },
          live: [liveScope],
        },
      });
      expect(admitted.ok).toBe(true);
    } finally {
      removeRoot(root);
    }
  });

  test("an in-checkout lane with no contract or plan reads the checkout and is prep-empty", () => {
    const root = makeTempRoot("gh472-overlap-in-checkout");
    try {
      mkdirSync(join(root, "doc", "changes"), { recursive: true });
      const liveScope = readLiveDeclaredScope({
        ref: "GH-216",
        lane: {},
        checkoutRoot: root,
        fs: nodePmNotesFileSystemFacts(),
      });
      expect(liveScope.status).toBe("resolved");
      if (liveScope.status === "resolved") expect(liveScope.scope).toEqual({});
    } finally {
      removeRoot(root);
    }
  });
});
