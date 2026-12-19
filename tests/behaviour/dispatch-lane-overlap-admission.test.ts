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
import {
  claimDispatchLease,
  claimQueueLease,
  declareQueueEntry,
  readActiveLeases,
  readQueueIncidents,
  readQueueLeases,
  renewDispatchLease,
} from "../../packages/core/src/app/index";
import {
  type DispatchTranscriptRead,
  type DispatchTranscriptResult,
  type PlanDocument,
  type PlanScope,
  QUEUE_MAX_DETAIL_CHARS,
} from "../../packages/core/src/contracts";
import { computePlanOverlap } from "../../packages/core/src/domain/plan-overlap";
import {
  CHANGE_REF,
  CONTRACT_V1,
  createHarness as createWriteHarness,
  invoke as invokeWrite,
} from "../fixtures/contract/write/harness";
import { createParityHarness } from "../fixtures/dispatch/parity/harness";
import { createFenceLatch } from "../fixtures/dispatch/parity/interleave";
import { seedDispatchLane } from "../fixtures/dispatch/parity/lane";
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

  test("a live lane with no resolved scope entry refuses with cause:snapshot-fixed on a fixed snapshot", () => {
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
    if (!refused.ok) {
      expect(refused.code).toBe("queue.lease-conflict");
      if (refused.code === "queue.lease-conflict") {
        expect(refused.detail).toContain("scope:unresolved; ref:GH-132; cause:snapshot-fixed");
      }
    }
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
      const synced = await invokeWrite(target, ["path-sync", CHANGE_REF, "--from-file", formPath], {
        "--from-file": formPath,
        "--role": "coder",
      });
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

/* ------------------------------------------------------------------------- */
/* GH-611 — lazy stale-snapshot resolution, stale same-ref session refusal,   */
/* refusal-detail deltas and the delivered stale arm under no run in flight.  */
/* ------------------------------------------------------------------------- */

type LivenessClock = {
  readonly nowMs: () => number;
  readonly nowIso: () => string;
  readonly advance: (ms: number) => void;
};

const makeClock = (startMs: number): LivenessClock => {
  let value = startMs;
  return {
    nowMs: () => value,
    nowIso: () => new Date(value).toISOString(),
    advance: (ms: number) => {
      value += ms;
    },
  };
};

const wrapStore = (base: Store, options: { readonly failOnAttempts?: readonly number[] } = {}) => {
  const failOn = new Set(options.failOnAttempts ?? []);
  let fenceDepth = 0;
  let attempts = 0;
  const store: Store = {
    ...base,
    acquireFence: (token) => {
      attempts += 1;
      if (failOn.has(attempts)) {
        return {
          ok: false,
          error: {
            code: "state.lock.busy",
            location: { path: "state/ledger.lock" },
          },
        } as ReturnType<Store["acquireFence"]>;
      }
      const outcome = base.acquireFence(token);
      if (outcome.ok) fenceDepth += 1;
      return outcome;
    },
    releaseFence: (handle) => {
      const outcome = base.releaseFence(handle);
      if (outcome.ok) fenceDepth -= 1;
      return outcome;
    },
  };
  return { store, depth: () => fenceDepth, attempts: () => attempts };
};

const leaseRecordCount = (store: Store): number => {
  const read = readQueueLeases(store);
  if (!read.ok) throw new Error("lease read failed");
  return read.records.length;
};

const recordCount = (store: Store): number => {
  const read = store.readRecords();
  if (!read.ok) throw new Error("record read failed");
  return read.value.records.length;
};

const seedLaneLease = (
  store: Store,
  ref: string,
  options: {
    readonly holder?: string;
    readonly offsetMs?: number;
    readonly cap?: number;
  } = {},
) => {
  const offsetMs = options.offsetMs ?? 0;
  return claimQueueLease(store, {
    ref,
    holder: options.holder ?? "dispatch",
    runner: options.holder ?? "dispatch",
    weightClass: "standard",
    nowIso: new Date(NOW_MS + offsetMs).toISOString(),
    nowMs: NOW_MS + offsetMs,
    fenceToken: `seed-lane-${ref}-${options.holder ?? "dispatch"}`,
    noRenewal: true,
    lane: { maxConcurrentLanes: options.cap ?? 2, minPaidBalancePerLane: 0 },
  });
};

const workingTranscriptRead =
  (
    calls?: { readonly input: unknown; readonly depth?: number }[],
    fenceDepth?: () => number,
  ): DispatchTranscriptRead =>
  async (input) => {
    calls?.push({
      input,
      ...(fenceDepth === undefined ? {} : { depth: fenceDepth() }),
    });
    return {
      ok: true,
      message: "",
      recordedAt: null,
      run: {
        startedAt: new Date(NOW_MS).toISOString(),
        endedAt: null,
        outcome: null,
      },
    };
  };

const idleTranscriptRead = async (): Promise<DispatchTranscriptResult> => ({
  ok: true,
  message: "",
  recordedAt: null,
  run: {
    startedAt: new Date(NOW_MS - 1_000).toISOString(),
    endedAt: new Date(NOW_MS).toISOString(),
    outcome: "succeeded",
  },
});

describe("GH-611 TC-01 resumed lane admission under contention and six disjoint live lanes", () => {
  test("GH-611 resumed lane admitted on first attempt with disjoint live lanes, state.lock.busy renewal contention and an in-fence live lease absent from the pre-fence snapshot", async () => {
    const fixture = makeAuditStore("gh611-tc01-resumed-lane");
    try {
      const target = "GH-400";
      const laneRefs = ["GH-401", "GH-402", "GH-403", "GH-404", "GH-405", "GH-406"];
      seed(fixture.store, target);
      seedDispatchLane(fixture.store, {
        ref: target,
        repository: REPO,
        sessionId: "ses-resumed",
        state: "active",
      });
      for (const [index, ref] of laneRefs.entries()) {
        seed(fixture.store, ref);
        const claimed = seedLaneLease(fixture.store, ref, {
          offsetMs: index * 100,
          cap: 6,
        });
        expect(claimed.ok).toBe(true);
      }
      const resolvedScopes = laneRefs.map((ref, index) => ({
        ref,
        status: "resolved" as const,
        scope: { files: [`src/lane-${index}.ts`] },
      }));
      const clock = makeClock(NOW_MS + 10_000);
      const waits: { readonly reason: string; readonly ms: number }[] = [];
      const resolverCalls: (readonly string[])[] = [];
      const wrapped = wrapStore(fixture.store, { failOnAttempts: [1] });
      const outcome = await claimDispatchLease(wrapped.store, {
        ref: target,
        nowIso: clock.nowIso,
        nowMs: clock.nowMs,
        fenceToken: "gh611-tc01-claim",
        lane: { maxConcurrentLanes: 6, minPaidBalancePerLane: 0, resume: true },
        declaredScope: {
          requestedScope: { files: ["src/target.ts"] },
          live: resolvedScopes.slice(0, 5),
        },
        resolveDeclaredScopes: (refs) => {
          resolverCalls.push([...refs]);
          return resolvedScopes.filter((entry) => refs.includes(entry.ref));
        },
        delay: async (ms, reason) => {
          waits.push({ reason, ms });
          clock.advance(ms);
        },
      } as Parameters<typeof claimDispatchLease>[1]);
      expect(outcome.ok).toBe(true);
      expect(waits).toEqual([
        { reason: "claim-fence", ms: 1_000 },
        { reason: "claim-fence", ms: 1_000 },
      ]);
      expect(resolverCalls).toEqual([["GH-406"]]);
      const active = readActiveLeases(fixture.store, clock.nowMs());
      expect(active.ok).toBe(true);
      if (active.ok) {
        expect(active.active.map((lease) => lease.ref).sort()).toEqual(
          [target, ...laneRefs].sort(),
        );
      }
    } finally {
      removeRoot(fixture.root);
    }
  });
});

describe("GH-611 TC-02 stale-snapshot lazy re-resolution", () => {
  test("a lease stale at the snapshot and renewed before the fenced read resolves outside the fence and admits", async () => {
    const fixture = makeAuditStore("gh611-tc02-renewed");
    try {
      seed(fixture.store, "GH-310");
      seed(fixture.store, "GH-311");
      const staleAt = NOW_MS - 100_000;
      const seeded = claimQueueLease(fixture.store, {
        ref: "GH-311",
        holder: "dispatch",
        runner: "dispatch",
        weightClass: "standard",
        nowIso: new Date(staleAt).toISOString(),
        nowMs: staleAt,
        fenceToken: "seed-gh311",
        noRenewal: true,
        lane: { maxConcurrentLanes: 2, minPaidBalancePerLane: 0 },
      });
      expect(seeded.ok).toBe(true);
      if (!seeded.ok) return;
      const renewed = renewDispatchLease(fixture.store, {
        repository: REPO,
        ref: "GH-311",
        holder: "dispatch",
        expectedHeartbeatAt: seeded.value.lease.heartbeatAt,
        nowIso: NOW_ISO,
        nowMs: NOW_MS,
        fenceToken: "renew-gh311",
      });
      expect(renewed.ok).toBe(true);

      const clock = makeClock(NOW_MS + 1_000);
      const waits: { readonly reason: string; readonly ms: number }[] = [];
      const resolverCalls: { readonly refs: readonly string[]; readonly depth: number }[] = [];
      const wrapped = wrapStore(fixture.store);
      const outcome = await claimDispatchLease(wrapped.store, {
        ref: "GH-310",
        nowIso: clock.nowIso,
        nowMs: clock.nowMs,
        fenceToken: "gh611-tc02-renewed-claim",
        lane: { maxConcurrentLanes: 2, minPaidBalancePerLane: 0 },
        declaredScope: {
          requestedScope: { files: ["src/b.ts"] },
          live: [],
        },
        resolveDeclaredScopes: (refs) => {
          resolverCalls.push({ refs: [...refs], depth: wrapped.depth() });
          return [{ ref: "GH-311", status: "resolved", scope: { files: ["src/a.ts"] } }];
        },
        delay: async (ms, reason) => {
          waits.push({ reason, ms });
          clock.advance(ms);
        },
      } as Parameters<typeof claimDispatchLease>[1]);
      expect(outcome.ok).toBe(true);
      expect(waits).toEqual([{ reason: "claim-fence", ms: 1_000 }]);
      expect(resolverCalls).toEqual([{ refs: ["GH-311"], depth: 0 }]);
    } finally {
      removeRoot(fixture.root);
    }
  });

  test("a claim with no snapshot mismatch makes no resolver call and no wait", async () => {
    const fixture = makeAuditStore("gh611-tc02-no-mismatch");
    try {
      seed(fixture.store, "GH-312");
      seed(fixture.store, "GH-313");
      expect(seedLaneLease(fixture.store, "GH-313").ok).toBe(true);
      const clock = makeClock(NOW_MS + 1_000);
      const resolverCalls: (readonly string[])[] = [];
      const waits: { readonly reason: string; readonly ms: number }[] = [];
      const outcome = await claimDispatchLease(fixture.store, {
        ref: "GH-312",
        nowIso: clock.nowIso,
        nowMs: clock.nowMs,
        fenceToken: "gh611-tc02-no-mismatch-claim",
        lane: { maxConcurrentLanes: 2, minPaidBalancePerLane: 0 },
        declaredScope: {
          requestedScope: { files: ["src/b.ts"] },
          live: [{ ref: "GH-313", status: "resolved", scope: { files: ["src/a.ts"] } }],
        },
        resolveDeclaredScopes: (refs) => {
          resolverCalls.push([...refs]);
          return [];
        },
        delay: async (ms, reason) => {
          waits.push({ reason, ms });
        },
      } as Parameters<typeof claimDispatchLease>[1]);
      expect(outcome.ok).toBe(true);
      expect(resolverCalls).toEqual([]);
      expect(waits).toEqual([]);
    } finally {
      removeRoot(fixture.root);
    }
  });

  test("a fixed snapshot with no resolver refuses cause:snapshot-fixed after the budget and appends nothing", async () => {
    const fixture = makeAuditStore("gh611-tc02-fixed");
    try {
      seed(fixture.store, "GH-316");
      seed(fixture.store, "GH-317");
      expect(seedLaneLease(fixture.store, "GH-317").ok).toBe(true);
      const before = leaseRecordCount(fixture.store);
      const clock = makeClock(NOW_MS + 1_000);
      const waits: { readonly reason: string; readonly ms: number }[] = [];
      const outcome = await claimDispatchLease(fixture.store, {
        ref: "GH-316",
        ttlMs: 2_000,
        nowIso: clock.nowIso,
        nowMs: clock.nowMs,
        fenceToken: "gh611-tc02-fixed-claim",
        lane: { maxConcurrentLanes: 2, minPaidBalancePerLane: 0 },
        declaredScope: { requestedScope: { files: ["src/b.ts"] }, live: [] },
        delay: async (ms, reason) => {
          waits.push({ reason, ms });
          clock.advance(ms);
        },
      } as Parameters<typeof claimDispatchLease>[1]);
      expect(outcome.ok).toBe(false);
      if (!outcome.ok) {
        expect(outcome.code).toBe("queue.lease-conflict");
        expect(outcome.summary).toContain("scope:unresolved; ref:GH-317; cause:snapshot-fixed");
        expect((outcome.summary ?? "").length).toBeLessThanOrEqual(QUEUE_MAX_DETAIL_CHARS);
      }
      expect(waits).toEqual([
        { reason: "claim-fence", ms: 1_000 },
        { reason: "claim-fence", ms: 1_000 },
      ]);
      expect(leaseRecordCount(fixture.store)).toBe(before);
    } finally {
      removeRoot(fixture.root);
    }
  });

  test("a mismatch that outlives the budget refuses cause:retry-exhausted, keeps earlier entries and appends nothing", async () => {
    const fixture = makeAuditStore("gh611-tc02-budget");
    try {
      seed(fixture.store, "GH-318");
      seed(fixture.store, "GH-314");
      seed(fixture.store, "GH-315");
      expect(seedLaneLease(fixture.store, "GH-314", { offsetMs: 0, cap: 3 }).ok).toBe(true);
      expect(seedLaneLease(fixture.store, "GH-315", { offsetMs: 1_000, cap: 3 }).ok).toBe(true);
      const before = leaseRecordCount(fixture.store);
      const clock = makeClock(NOW_MS + 2_000);
      const waits: { readonly reason: string; readonly ms: number }[] = [];
      const resolverCalls: { readonly refs: readonly string[]; readonly depth: number }[] = [];
      const wrapped = wrapStore(fixture.store);
      const outcome = await claimDispatchLease(wrapped.store, {
        ref: "GH-318",
        ttlMs: 2_000,
        nowIso: clock.nowIso,
        nowMs: clock.nowMs,
        fenceToken: "gh611-tc02-budget-claim",
        lane: { maxConcurrentLanes: 3, minPaidBalancePerLane: 0 },
        declaredScope: { requestedScope: { files: ["src/b.ts"] }, live: [] },
        resolveDeclaredScopes: (refs) => {
          resolverCalls.push({ refs: [...refs], depth: wrapped.depth() });
          return refs.includes("GH-314")
            ? [{ ref: "GH-314", status: "resolved", scope: { files: ["src/a.ts"] } }]
            : [];
        },
        delay: async (ms, reason) => {
          waits.push({ reason, ms });
          clock.advance(ms);
        },
      } as Parameters<typeof claimDispatchLease>[1]);
      expect(outcome.ok).toBe(false);
      if (!outcome.ok) {
        expect(outcome.code).toBe("queue.lease-conflict");
        expect(outcome.summary).toContain("scope:unresolved; ref:GH-315; cause:retry-exhausted");
        expect((outcome.summary ?? "").length).toBeLessThanOrEqual(QUEUE_MAX_DETAIL_CHARS);
      }
      expect(waits).toEqual([
        { reason: "claim-fence", ms: 1_000 },
        { reason: "claim-fence", ms: 1_000 },
      ]);
      expect(resolverCalls).toEqual([
        { refs: ["GH-314", "GH-315"], depth: 0 },
        { refs: ["GH-315"], depth: 0 },
      ]);
      expect(leaseRecordCount(fixture.store)).toBe(before);
    } finally {
      removeRoot(fixture.root);
    }
  });

  test("the production composition supplies the resolver and admits a disjoint lane acquired during the fence wait", async () => {
    const latch = createFenceLatch();
    const otherRef = "GH-400";
    const h = createParityHarness({
      label: "gh611-tc02-parity",
      extraRefs: [otherRef],
      delay: latch.delay,
      fenceWaitMs: 250,
    });
    try {
      seedDispatchLane(h.store, {
        ref: otherRef,
        sessionId: "ses-other",
        harnessKind: "opencode",
        state: "active",
      });
      const held = h.holdFence();
      const parkedRun = h.run(["dispatch", "GH-347", "--json"]);
      await latch.parked();
      h.releaseFence(held);
      const otherClaim = claimQueueLease(h.store, {
        ref: otherRef,
        holder: "dispatch",
        runner: "dispatch",
        weightClass: "standard",
        nowIso: h.clock.nowIso(),
        nowMs: h.clock.nowMs(),
        fenceToken: "gh611-tc02-other-claim",
        noRenewal: true,
        lane: { maxConcurrentLanes: 2, minPaidBalancePerLane: 0 },
      });
      expect(otherClaim.ok).toBe(true);
      latch.release();
      const result = await parkedRun;
      const observation = h.observe();
      expect(result.envelope?.error?.code).toBeUndefined();
      expect(JSON.stringify(result.envelope ?? {})).not.toContain("queue.lease-conflict");
      expect(JSON.stringify(result.envelope ?? {})).not.toContain("queue.single-flight");
      expect(observation.attempts).toHaveLength(1);
      const claimWaits = observation.waits.filter((wait) => wait.reason === "claim-fence");
      expect(claimWaits.length).toBeGreaterThanOrEqual(2);
    } finally {
      latch.release();
      h.dispose();
    }
  });
});

describe("GH-611 TC-04 stale same-ref working session refusal", () => {
  const seedStaleRef = (
    fixture: ReturnType<typeof makeAuditStore>,
    ref: string,
    holder: string,
    laneState: "active" | "terminal" = "active",
  ): number => {
    seed(fixture.store, ref);
    const claimed = seedLaneLease(fixture.store, ref, { holder, offsetMs: 0, cap: 2 });
    expect(claimed.ok).toBe(true);
    seedDispatchLane(fixture.store, {
      ref,
      repository: REPO,
      sessionId: "ses-working",
      harnessKind: "opencode",
      state: laneState,
    });
    return NOW_MS + 100_000;
  };

  for (const holder of ["dispatch", "lane-other"] as const) {
    test(`a working session refuses queue.single-flight under ${holder} and appends nothing`, async () => {
      const fixture = makeAuditStore(`gh611-tc04-${holder}`);
      try {
        const ref = holder === "dispatch" ? "GH-320" : "GH-321";
        const claimAt = seedStaleRef(fixture, ref, holder);
        const reads: { readonly input: unknown; readonly depth?: number }[] = [];
        const wrapped = wrapStore(fixture.store);
        const beforeRecords = recordCount(fixture.store);
        const beforeLeases = leaseRecordCount(fixture.store);
        const outcome = await claimDispatchLease(wrapped.store, {
          ref,
          nowIso: () => new Date(claimAt).toISOString(),
          nowMs: () => claimAt,
          fenceToken: `gh611-tc04-claim-${holder}`,
          lane: { maxConcurrentLanes: 2, minPaidBalancePerLane: 0 },
          sessionActivityRead: workingTranscriptRead(reads, wrapped.depth),
          supportsSessionIntrospection: () => true,
        } as Parameters<typeof claimDispatchLease>[1]);
        expect(outcome.ok).toBe(false);
        if (!outcome.ok) {
          expect(outcome.code).toBe("queue.single-flight");
          expect(outcome.holder).toBe(holder);
          expect(outcome.summary).toContain(`holder:${holder}`);
          expect(outcome.summary).toContain("stale-lease");
          expect(outcome.summary).toContain("in-flight-session");
        }
        expect(reads).toHaveLength(1);
        expect(reads[0]?.depth).toBe(0);
        expect(reads[0]?.input).toMatchObject({
          harnessKind: "opencode",
          sessionId: "ses-working",
          ref,
        });
        expect(recordCount(fixture.store)).toBe(beforeRecords);
        expect(leaseRecordCount(fixture.store)).toBe(beforeLeases);
      } finally {
        removeRoot(fixture.root);
      }
    });
  }

  test("a wait after the read voids the confirmation and re-reads before the next fence entry", async () => {
    const fixture = makeAuditStore("gh611-tc04-reread");
    try {
      const ref = "GH-322";
      const claimAt = seedStaleRef(fixture, ref, "dispatch");
      const wrapped = wrapStore(fixture.store, { failOnAttempts: [2] });
      const waits: { readonly reason: string; readonly ms: number }[] = [];
      let clockMs = claimAt;
      let reads = 0;
      const outcome = await claimDispatchLease(wrapped.store, {
        ref,
        ttlMs: 90_000,
        nowIso: () => new Date(clockMs).toISOString(),
        nowMs: () => clockMs,
        fenceToken: "gh611-tc04-reread-claim",
        lane: { maxConcurrentLanes: 2, minPaidBalancePerLane: 0 },
        sessionActivityRead: async (): Promise<DispatchTranscriptResult> => {
          reads += 1;
          if (reads === 1) return idleTranscriptRead();
          return {
            ok: true,
            message: "",
            recordedAt: null,
            run: {
              startedAt: new Date(NOW_MS).toISOString(),
              endedAt: null,
              outcome: null,
            },
          };
        },
        supportsSessionIntrospection: () => true,
        delay: async (ms, reason) => {
          waits.push({ reason, ms });
          clockMs += ms;
        },
      } as Parameters<typeof claimDispatchLease>[1]);
      expect(waits).toEqual([{ reason: "claim-fence", ms: 1_000 }]);
      expect(reads).toBe(2);
      expect(outcome.ok).toBe(false);
      if (!outcome.ok) {
        expect(outcome.code).toBe("queue.single-flight");
        expect(outcome.summary).toContain("stale-lease");
        expect(outcome.summary).toContain("in-flight-session");
      }
    } finally {
      removeRoot(fixture.root);
    }
  });

  test("a terminal lane record does not decide; a working session still refuses", async () => {
    const fixture = makeAuditStore("gh611-tc04-terminal-record");
    try {
      const ref = "GH-323";
      const claimAt = seedStaleRef(fixture, ref, "dispatch", "terminal");
      const reads: { readonly input: unknown; readonly depth?: number }[] = [];
      const outcome = await claimDispatchLease(fixture.store, {
        ref,
        nowIso: () => new Date(claimAt).toISOString(),
        nowMs: () => claimAt,
        fenceToken: "gh611-tc04-terminal-claim",
        lane: { maxConcurrentLanes: 2, minPaidBalancePerLane: 0 },
        sessionActivityRead: workingTranscriptRead(reads),
        supportsSessionIntrospection: () => true,
      } as Parameters<typeof claimDispatchLease>[1]);
      expect(reads).toHaveLength(1);
      expect(outcome.ok).toBe(false);
      if (!outcome.ok) expect(outcome.code).toBe("queue.single-flight");
    } finally {
      removeRoot(fixture.root);
    }
  });

  test("the production composition supplies the session read and refuses under either holder", async () => {
    for (const holder of ["dispatch", "lane-other"] as const) {
      const reads: { readonly sessionId?: string }[] = [];
      const h = createParityHarness({
        label: `gh611-tc04-parity-${holder}`,
        runObservationRead: async (input) => {
          reads.push(input);
          return {
            ok: true as const,
            message: "",
            recordedAt: null,
            run: {
              startedAt: new Date(NOW_MS).toISOString(),
              endedAt: null,
              outcome: null,
            },
          };
        },
      });
      try {
        seedDispatchLane(h.store, {
          ref: "GH-347",
          sessionId: "ses-working",
          harnessKind: "opencode",
          state: "active",
        });
        h.seedLease({ ref: "GH-347", holder, ageMs: 100_000 });
        const result = await h.run(["dispatch", "GH-347", "--json"]);
        const observation = h.observe();
        expect(result.exit).toBe(1);
        expect(result.envelope?.error?.code).toBe("queue.single-flight");
        const envelopeText = JSON.stringify(result.envelope ?? {});
        expect(envelopeText).toContain(holder);
        expect(envelopeText).toContain("stale-lease");
        expect(envelopeText).toContain("in-flight-session");
        expect(observation.attempts).toHaveLength(0);
        expect(observation.spawns).toBe(0);
        expect(observation.leaseRecords).toBe(1);
        expect(reads).toHaveLength(1);
        expect(reads[0]?.sessionId).toBe("ses-working");
      } finally {
        h.dispose();
      }
    }
  });
});

describe("GH-611 TC-06 queue.lease-conflict refusal detail deltas", () => {
  const expectConflictFields = (refused: ReturnType<typeof claim>) => {
    expect(refused.ok).toBe(false);
    if (refused.ok) return;
    expect(refused.kind).toBe("queue");
    expect(refused.code).toBe("queue.lease-conflict");
    if (refused.code !== "queue.lease-conflict") return;
    expect(refused.conflict.holder.length).toBeGreaterThan(0);
    expect(refused.conflict.leaseId.length).toBeGreaterThan(0);
    expect(refused.conflict.heartbeatAgeMs).toBeGreaterThanOrEqual(0);
    expect(refused.conflict.earliestTakeoverAt.length).toBeGreaterThan(0);
  };

  const expectBoundedConflict = (refused: ReturnType<typeof claim>) => {
    expectConflictFields(refused);
    if (refused.ok || refused.code !== "queue.lease-conflict") return;
    expect(refused.detail.length).toBeLessThanOrEqual(QUEUE_MAX_DETAIL_CHARS);
    expect(refused.detail).toContain(`holder:${refused.conflict.holder}`);
  };

  test("declared-path overlap keeps overlap and shared", () => {
    const fixture = makeAuditStore("gh611-tc06-overlap");
    try {
      seed(fixture.store, "GH-330");
      seed(fixture.store, "GH-331");
      expect(claim(fixture.store, "GH-330", { cap: 2 }).ok).toBe(true);
      const refused = claim(fixture.store, "GH-331", {
        cap: 2,
        offsetMs: 1_000,
        declaredScope: {
          requestedScope: { files: ["src/shared.ts", "src/b.ts"] },
          live: [{ ref: "GH-330", status: "resolved", scope: { files: ["src/shared.ts"] } }],
        },
      });
      expectBoundedConflict(refused);
      if (!refused.ok && refused.code === "queue.lease-conflict") {
        expect(refused.detail).toContain("; overlap:GH-330; shared:src/shared.ts");
      }
    } finally {
      removeRoot(fixture.root);
    }
  });

  test("an unreadable live scope keeps scope:unreadable and ref", () => {
    const fixture = makeAuditStore("gh611-tc06-unreadable");
    try {
      seed(fixture.store, "GH-332");
      seed(fixture.store, "GH-333");
      expect(claim(fixture.store, "GH-332", { cap: 2 }).ok).toBe(true);
      const refused = claim(fixture.store, "GH-333", {
        cap: 2,
        offsetMs: 1_000,
        declaredScope: {
          requestedScope: { files: ["src/b.ts"] },
          live: [{ ref: "GH-332", status: "unreadable" }],
        },
      });
      expectBoundedConflict(refused);
      if (!refused.ok && refused.code === "queue.lease-conflict") {
        expect(refused.detail).toContain("; scope:unreadable; ref:GH-332");
      }
    } finally {
      removeRoot(fixture.root);
    }
  });

  test("a live repo-exclusive lease in declared-path admission names scope:repo-exclusive and ref", () => {
    const fixture = makeAuditStore("gh611-tc06-exclusive");
    try {
      seed(fixture.store, "GH-334");
      seed(fixture.store, "GH-335");
      expect(claim(fixture.store, "GH-334", { holder: "operator", lane: false }).ok).toBe(true);
      const refused = claim(fixture.store, "GH-335", {
        cap: 2,
        offsetMs: 1_000,
        declaredScope: {
          requestedScope: { files: ["src/b.ts"] },
          live: [{ ref: "GH-334", status: "resolved", scope: { files: ["src/a.ts"] } }],
        },
      });
      expectBoundedConflict(refused);
      if (!refused.ok && refused.code === "queue.lease-conflict") {
        expect(refused.detail).toContain("; scope:repo-exclusive; ref:GH-334");
      }
    } finally {
      removeRoot(fixture.root);
    }
  });

  test("the lane cap at cap 1 appends lane-cap with no cap or live counts", () => {
    const fixture = makeAuditStore("gh611-tc06-cap1");
    try {
      seed(fixture.store, "GH-336");
      seed(fixture.store, "GH-337");
      expect(claim(fixture.store, "GH-336", { cap: 1 }).ok).toBe(true);
      const refused = claim(fixture.store, "GH-337", { cap: 1, offsetMs: 1_000 });
      expectBoundedConflict(refused);
      if (!refused.ok && refused.code === "queue.lease-conflict") {
        expect(refused.detail).toContain("; lane-cap");
        expect(refused.detail).not.toContain("cap:");
        expect(refused.detail).not.toContain("live:");
        // A detail that fits within the bound stays byte-identical.
        expect(refused.detail).toBe(
          `holder:${refused.conflict.holder}; lease:${refused.conflict.leaseId}; heartbeatAgeMs:${String(refused.conflict.heartbeatAgeMs)}; earliestTakeoverAt:${refused.conflict.earliestTakeoverAt}; lane-cap`,
        );
      }
    } finally {
      removeRoot(fixture.root);
    }
  });

  test("the lane cap above cap 2 appends lane-cap beside cap and live counts", () => {
    const fixture = makeAuditStore("gh611-tc06-cap2");
    try {
      seed(fixture.store, "GH-338");
      seed(fixture.store, "GH-339");
      seed(fixture.store, "GH-340");
      expect(claim(fixture.store, "GH-338", { cap: 2 }).ok).toBe(true);
      expect(claim(fixture.store, "GH-339", { cap: 2, offsetMs: 1_000 }).ok).toBe(true);
      const refused = claim(fixture.store, "GH-340", { cap: 2, offsetMs: 2_000 });
      expectBoundedConflict(refused);
      if (!refused.ok && refused.code === "queue.lease-conflict") {
        expect(refused.detail).toContain("; lane-cap; cap:2; live:2");
      }
    } finally {
      removeRoot(fixture.root);
    }
  });

  test("a requesting ref whose own declared scope is unreadable appends requesting-scope:unreadable", () => {
    const fixture = makeAuditStore("gh611-tc06-requesting");
    try {
      seed(fixture.store, "GH-341");
      seed(fixture.store, "GH-342");
      expect(claim(fixture.store, "GH-341", { cap: 1 }).ok).toBe(true);
      const refused = claimQueueLease(fixture.store, {
        ref: "GH-342",
        holder: "dispatch",
        runner: "dispatch",
        weightClass: "standard",
        nowIso: new Date(NOW_MS + 1_000).toISOString(),
        nowMs: NOW_MS + 1_000,
        fenceToken: "gh611-tc06-requesting-claim",
        noRenewal: true,
        lane: { maxConcurrentLanes: 1, minPaidBalancePerLane: 0 },
        requestingScopeUnreadable: true,
      });
      expectBoundedConflict(refused);
      if (!refused.ok && refused.code === "queue.lease-conflict") {
        expect(refused.detail).toContain("; lane-cap; requesting-scope:unreadable");
        expect(refused.detail).not.toContain("cap:");
        expect(refused.detail).not.toContain("live:");
      }
    } finally {
      removeRoot(fixture.root);
    }
  });

  test("the repo-exclusive claim path's other-ref live lease refusal appends scope:repo-exclusive and ref", () => {
    const fixture = makeAuditStore("gh611-tc06-other-ref");
    try {
      seed(fixture.store, "GH-343");
      seed(fixture.store, "GH-344");
      expect(claim(fixture.store, "GH-343", { holder: "operator", lane: false }).ok).toBe(true);
      const refused = claimQueueLease(fixture.store, {
        ref: "GH-344",
        holder: "dispatch",
        runner: "dispatch",
        weightClass: "standard",
        nowIso: new Date(NOW_MS + 1_000).toISOString(),
        nowMs: NOW_MS + 1_000,
        fenceToken: "gh611-tc06-other-ref-claim",
      });
      expectBoundedConflict(refused);
      if (!refused.ok && refused.code === "queue.lease-conflict") {
        expect(refused.detail).toContain("; scope:repo-exclusive; ref:GH-343");
        expect(refused.detail).toContain("holder:operator");
      }
    } finally {
      removeRoot(fixture.root);
    }
  });

  test("a long overlap and shared list is sorted and deterministically truncated inside the bound", () => {
    const fixture = makeAuditStore("gh611-tc06-long-lists");
    try {
      const refs = Array.from({ length: 12 }, (_, index) => `GH-${String(700 + index)}`);
      for (const ref of refs) seed(fixture.store, ref);
      seed(fixture.store, "GH-699");
      for (const [index, ref] of refs.entries()) {
        expect(claim(fixture.store, ref, { cap: refs.length + 1, offsetMs: index * 10 }).ok).toBe(
          true,
        );
      }
      const sharedPaths = Array.from(
        { length: 12 },
        (_, index) =>
          `packages/core/src/shared/very-long-overlap-path-${String(index).padStart(2, "0")}.ts`,
      );
      const liveScopes = refs.map((ref) => ({
        ref,
        status: "resolved" as const,
        scope: { files: sharedPaths },
      }));
      const first = claim(fixture.store, "GH-699", {
        cap: refs.length + 1,
        offsetMs: 1_000,
        declaredScope: {
          requestedScope: { files: sharedPaths },
          live: liveScopes,
        },
      });
      expectBoundedConflict(first);
      if (!first.ok && first.code === "queue.lease-conflict") {
        expect(first.detail).toContain("; overlap:");
        expect(first.detail).toContain("; shared:");
        expect(first.detail).toContain("...");
        const reversed = claim(fixture.store, "GH-699", {
          cap: refs.length + 1,
          offsetMs: 1_000,
          declaredScope: {
            requestedScope: { files: [...sharedPaths].reverse() },
            live: [...liveScopes].reverse(),
          },
        });
        expect(reversed.ok).toBe(false);
        if (!reversed.ok && reversed.code === "queue.lease-conflict") {
          expect(reversed.detail).toBe(first.detail);
        }
        const refsPart = first.detail.split("; overlap:")[1]?.split("; shared:")[0] ?? "";
        const keptRefs = refsPart
          .replace(/\.\.\.$/, "")
          .replace(/,$/, "")
          .split(",")
          .filter((item) => item.length > 0);
        expect(keptRefs.length).toBeGreaterThan(0);
        expect(keptRefs).toEqual([...refs].sort().slice(0, keptRefs.length));
        const sharedPart = first.detail.split("; shared:")[1] ?? "";
        const keptShared = sharedPart
          .replace(/\.\.\.$/, "")
          .replace(/,$/, "")
          .split(",")
          .filter((item) => item.length > 0);
        expect(keptShared).toEqual([...sharedPaths].sort().slice(0, keptShared.length));
      }
    } finally {
      removeRoot(fixture.root);
    }
  });
});

describe("GH-611 TC-07 dead-session, unknown, no-capability and two-TTL stale leases take the delivered arm", () => {
  const seedStaleLane = (
    fixture: ReturnType<typeof makeAuditStore>,
    ref: string,
    holder: string,
  ): { readonly claimAt: number; readonly leaseId: string } => {
    seed(fixture.store, ref);
    const claimed = seedLaneLease(fixture.store, ref, { holder, offsetMs: 0, cap: 2 });
    if (!claimed.ok) throw new Error("stale lease seed failed");
    seedDispatchLane(fixture.store, {
      ref,
      repository: REPO,
      sessionId: "ses-stale",
      harnessKind: "opencode",
      state: "active",
    });
    return { claimAt: NOW_MS, leaseId: claimed.value.lease.leaseId };
  };

  const lastLease = (store: Store) => {
    const read = readQueueLeases(store);
    if (!read.ok) throw new Error("lease read failed");
    return read.records[read.records.length - 1];
  };

  test("an idle session takes the own-holder renewed arm", async () => {
    const fixture = makeAuditStore("gh611-tc07-idle-own");
    try {
      const ref = "GH-350";
      const seeded = seedStaleLane(fixture, ref, "dispatch");
      const claimAt = seeded.claimAt + 100_000;
      const outcome = await claimDispatchLease(fixture.store, {
        ref,
        nowIso: () => new Date(claimAt).toISOString(),
        nowMs: () => claimAt,
        fenceToken: "gh611-tc07-idle-own-claim",
        lane: { maxConcurrentLanes: 2, minPaidBalancePerLane: 0 },
        sessionActivityRead: idleTranscriptRead,
        supportsSessionIntrospection: () => true,
      } as Parameters<typeof claimDispatchLease>[1]);
      expect(outcome.ok).toBe(true);
      const lease = lastLease(fixture.store);
      expect(lease?.operation).toBe("renewed");
      expect(lease?.leaseId).toBe(seeded.leaseId);
      expect(lease?.holder).toBe("dispatch");
    } finally {
      removeRoot(fixture.root);
    }
  });

  test("an idle session under another holder takes the taken-over arm with incident evidence", async () => {
    const fixture = makeAuditStore("gh611-tc07-idle-other");
    try {
      const ref = "GH-351";
      const seeded = seedStaleLane(fixture, ref, "lane-other");
      const claimAt = seeded.claimAt + 100_000;
      const outcome = await claimDispatchLease(fixture.store, {
        ref,
        nowIso: () => new Date(claimAt).toISOString(),
        nowMs: () => claimAt,
        fenceToken: "gh611-tc07-idle-other-claim",
        lane: { maxConcurrentLanes: 2, minPaidBalancePerLane: 0 },
        sessionActivityRead: idleTranscriptRead,
        supportsSessionIntrospection: () => true,
      } as Parameters<typeof claimDispatchLease>[1]);
      expect(outcome.ok).toBe(true);
      const lease = lastLease(fixture.store);
      expect(lease?.operation).toBe("taken-over");
      expect(lease?.holder).toBe("dispatch");
      const incidents = readQueueIncidents(fixture.store);
      expect(incidents.ok).toBe(true);
      if (incidents.ok) {
        expect(incidents.records.some((incident) => incident.type === "lease-stale-takeover")).toBe(
          true,
        );
      }
    } finally {
      removeRoot(fixture.root);
    }
  });

  test("an unknown session fact keeps the delivered renewed arm", async () => {
    const fixture = makeAuditStore("gh611-tc07-unknown");
    try {
      const ref = "GH-352";
      const seeded = seedStaleLane(fixture, ref, "dispatch");
      const claimAt = seeded.claimAt + 100_000;
      const outcome = await claimDispatchLease(fixture.store, {
        ref,
        nowIso: () => new Date(claimAt).toISOString(),
        nowMs: () => claimAt,
        fenceToken: "gh611-tc07-unknown-claim",
        lane: { maxConcurrentLanes: 2, minPaidBalancePerLane: 0 },
        sessionActivityRead: async (): Promise<DispatchTranscriptResult> => ({
          ok: false,
          reason: "session-unknown",
        }),
        supportsSessionIntrospection: () => true,
      } as Parameters<typeof claimDispatchLease>[1]);
      expect(outcome.ok).toBe(true);
      expect(lastLease(fixture.store)?.operation).toBe("renewed");
    } finally {
      removeRoot(fixture.root);
    }
  });

  test("a harness that declares no session-introspection makes no read and takes the delivered arm", async () => {
    const fixture = makeAuditStore("gh611-tc07-no-capability");
    try {
      const ref = "GH-353";
      const seeded = seedStaleLane(fixture, ref, "lane-other");
      const claimAt = seeded.claimAt + 100_000;
      let reads = 0;
      const outcome = await claimDispatchLease(fixture.store, {
        ref,
        nowIso: () => new Date(claimAt).toISOString(),
        nowMs: () => claimAt,
        fenceToken: "gh611-tc07-no-capability-claim",
        lane: { maxConcurrentLanes: 2, minPaidBalancePerLane: 0 },
        sessionActivityRead: async (): Promise<DispatchTranscriptResult> => {
          reads += 1;
          return {
            ok: true,
            message: "",
            recordedAt: null,
            run: {
              startedAt: new Date(NOW_MS).toISOString(),
              endedAt: null,
              outcome: null,
            },
          };
        },
        supportsSessionIntrospection: () => false,
      } as Parameters<typeof claimDispatchLease>[1]);
      expect(outcome.ok).toBe(true);
      expect(reads).toBe(0);
      expect(lastLease(fixture.store)?.operation).toBe("taken-over");
    } finally {
      removeRoot(fixture.root);
    }
  });

  test("a working session whose lease is two TTLs old takes the delivered renewed or taken-over arm", async () => {
    for (const holder of ["dispatch", "lane-other"] as const) {
      const fixture = makeAuditStore(`gh611-tc07-two-ttl-${holder}`);
      try {
        const ref = holder === "dispatch" ? "GH-354" : "GH-355";
        const seeded = seedStaleLane(fixture, ref, holder);
        const claimAt = seeded.claimAt + 180_000;
        const reads: { readonly input: unknown }[] = [];
        const outcome = await claimDispatchLease(fixture.store, {
          ref,
          nowIso: () => new Date(claimAt).toISOString(),
          nowMs: () => claimAt,
          fenceToken: `gh611-tc07-two-ttl-${holder}`,
          lane: { maxConcurrentLanes: 2, minPaidBalancePerLane: 0 },
          sessionActivityRead: workingTranscriptRead(reads),
          supportsSessionIntrospection: () => true,
        } as Parameters<typeof claimDispatchLease>[1]);
        expect(outcome.ok).toBe(true);
        expect(reads).toHaveLength(1);
        expect(lastLease(fixture.store)?.operation).toBe(
          holder === "dispatch" ? "renewed" : "taken-over",
        );
      } finally {
        removeRoot(fixture.root);
      }
    }
  });
});
