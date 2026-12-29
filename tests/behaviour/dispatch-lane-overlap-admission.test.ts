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
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { nodePmNotesFileSystemFacts } from "../../packages/adapters/src/file/index";
import { readLiveDeclaredScope } from "../../packages/cli/src/edge";
import { type CliStreams, runCli } from "../../packages/cli/src/index";
import {
  createProductionComposer,
  type ProductionCompositionFacts,
} from "../../packages/cli/src/production";
import {
  appendDispatchLane,
  appendDispatchLaneWorktree,
} from "../../packages/core/src/app/dispatch-ledger";
import {
  claimDispatchLease,
  claimQueueLease,
  declareQueueEntry,
  queueLaneLeaseRecordKey,
  readActiveLeases,
  readQueueIncidents,
  readQueueLeases,
  renewDispatchLease,
  resolveDispatchLane,
} from "../../packages/core/src/app/index";
import { resolveBrandIdentity } from "../../packages/core/src/branding/index";
import {
  type BrandIdentity,
  type CompiledContractScope,
  DISPATCH_LANE_PAYLOAD_SCHEMA,
  DISPATCH_LANE_WORKTREE_KEY_PREFIX,
  DISPATCH_LANE_WORKTREE_PAYLOAD_SCHEMA,
  type DispatchLaneRecord,
  type DispatchTranscriptRead,
  type DispatchTranscriptResult,
  type PlanDocument,
  type PlanScope,
  QUEUE_MAX_DETAIL_CHARS,
  type StateStorePort,
} from "../../packages/core/src/contracts";
import { computePlanOverlap } from "../../packages/core/src/domain/plan-overlap";
import {
  createNodeStateEdge,
  createSingleStateStore,
  STATE_SCHEMA_VERSION,
} from "../../packages/core/src/state/index";
import {
  CHANGE_REF,
  CONTRACT_V1,
  createHarness as createWriteHarness,
  invoke as invokeWrite,
} from "../fixtures/contract/write/harness";
import { createParityHarness, readableParityTransport } from "../fixtures/dispatch/parity/harness";
import { createFenceLatch } from "../fixtures/dispatch/parity/interleave";
import { seedDispatchLane } from "../fixtures/dispatch/parity/lane";
import { createGuardedRunner } from "../fixtures/dispatch/parity/process-runner";
import { cloneScopeFor } from "../fixtures/projects/state-scope";
import { writeProviderProfilesConfig } from "../fixtures/queue/production/harness";
import { makeAuditStore, makeTempRoot, removeRoot } from "../fixtures/state/harness";

const NOW_ISO = "2026-11-28T10:00:00Z";
const NOW_MS = Date.parse(NOW_ISO);
const REPO = "github.com/acme/widgets";

/** One live lane's declared scope as the composition resolved it before the fence. */
type LiveDeclaredScope =
  | {
      readonly ref: string;
      readonly status: "resolved";
      readonly scope: PlanScope;
      readonly compiled?: CompiledContractScope;
      readonly repository?: string;
    }
  | { readonly ref: string; readonly status: "provisioning" }
  | { readonly ref: string; readonly status: "unreadable" };

/** The additive declared-scope input the lane claim accepts. */
type DeclaredScopeInput = {
  readonly requestedScope: PlanScope;
  readonly live: readonly LiveDeclaredScope[];
  readonly requestedCompiled?: CompiledContractScope;
  readonly requestedRepository?: string;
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
  }, 30_000);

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
  }, 30_000);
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
  }, 30_000);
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
  }, 30_000);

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
  }, 30_000);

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
  }, 30_000);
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
  }, 30_000);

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
  }, 30_000);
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
  }, 30_000);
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
  }, 30_000);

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
  }, 30_000);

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
  }, 30_000);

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
  }, 30_000);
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
  }, 30_000);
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
  }, 30_000);

  test("a live lane with no lane record yet resolves provisioning and a fixed snapshot refuses unresolved", () => {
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
    expect(liveScope.status).toBe("provisioning");

    const refused = claim(fixture.store, "GH-213", {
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
      expect(refused.detail).toContain("scope:unresolved; ref:GH-212; cause:snapshot-fixed");
    }
  }, 30_000);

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
  }, 30_000);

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
  }, 30_000);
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
  }, 30_000);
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
  }, 30_000);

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
  }, 30_000);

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
  }, 30_000);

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
  }, 30_000);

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
  }, 30_000);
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
    }, 30_000);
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
  }, 30_000);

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
  }, 30_000);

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
  }, 30_000);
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
  }, 30_000);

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
  }, 30_000);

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
  }, 30_000);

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
  }, 30_000);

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
  }, 30_000);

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
  }, 30_000);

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
  }, 30_000);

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
  }, 30_000);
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
  }, 30_000);

  test("an idle session under another holder refuses the quarantined stale lease without takeover", async () => {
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
      expect(outcome.ok).toBe(false);
      if (!outcome.ok) {
        expect(outcome.code).toBe("queue.lease-conflict");
        expect(outcome.summary).toContain("stale-lease");
        expect(outcome.summary).toContain("capacity-quarantined");
      }
      const lease = lastLease(fixture.store);
      expect(lease?.operation).toBe("acquired");
      expect(lease?.holder).toBe("lane-other");
      const incidents = readQueueIncidents(fixture.store);
      expect(incidents.ok).toBe(true);
      if (incidents.ok) {
        expect(incidents.records.some((incident) => incident.type === "lease-stale-takeover")).toBe(
          false,
        );
      }
    } finally {
      removeRoot(fixture.root);
    }
  }, 30_000);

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
  }, 30_000);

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
      expect(outcome.ok).toBe(false);
      if (!outcome.ok) {
        expect(outcome.code).toBe("queue.lease-conflict");
        expect(outcome.summary).toContain("capacity-quarantined");
      }
      expect(reads).toBe(0);
      expect(lastLease(fixture.store)?.operation).toBe("acquired");
      expect(lastLease(fixture.store)?.holder).toBe("lane-other");
    } finally {
      removeRoot(fixture.root);
    }
  }, 30_000);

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
        expect(outcome.ok).toBe(holder === "dispatch");
        if (!outcome.ok && holder !== "dispatch") {
          expect(outcome.code).toBe("queue.lease-conflict");
          expect(outcome.summary).toContain("capacity-quarantined");
        }
        expect(reads).toHaveLength(1);
        expect(lastLease(fixture.store)?.operation).toBe(
          holder === "dispatch" ? "renewed" : "acquired",
        );
      } finally {
        removeRoot(fixture.root);
      }
    }
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* GH-585 — resuming parked lanes on the offline state path.                 */
/* ------------------------------------------------------------------------- */

const GH585_TTL_MS = 90_000;

type Gh585DelayCall = { readonly ms: number; readonly reason: string };

const gh585RecordOf = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

const gh585StateFailureRead = (code: "state.store.torn" | "state.lock.busy") => ({
  ok: false as const,
  error: {
    kind: "state" as const,
    code,
    consequence: "not_landed" as const,
    location: { path: "ledger.jsonl" },
  },
});

const gh585WrapReadRecords = (
  base: StateStorePort,
  failFor: (
    callIndex: number,
    prefix: string | undefined,
  ) => "state.store.torn" | "state.lock.busy" | undefined,
): { readonly store: StateStorePort; readonly calls: () => number } => {
  let calls = 0;
  const store = {
    ...base,
    readRecords: (prefix?: string) => {
      calls += 1;
      const code = failFor(calls, prefix);
      if (code !== undefined) return gh585StateFailureRead(code);
      return base.readRecords(prefix);
    },
  } as StateStorePort;
  return { store, calls: () => calls };
};

const gh585RawRecordCount = (store: StateStorePort): number => {
  const read = store.readRecords();
  if (!read.ok) throw new Error(`raw record read failed: ${read.error.code}`);
  return read.value.records.length;
};

const gh585LeasesFor = (store: StateStorePort, ref?: string) => {
  const read = readQueueLeases(store);
  if (!read.ok) throw new Error(`lease read failed: ${read.code}`);
  return ref === undefined ? read.records : read.records.filter((lease) => lease.ref === ref);
};

const gh585AppendRaw = (
  store: StateStorePort,
  fenceToken: string,
  kind: string,
  recordKey: string,
  payload: unknown,
): void => {
  const acquired = store.acquireFence(fenceToken);
  expect(acquired.ok).toBe(true);
  if (!acquired.ok) return;
  try {
    const appended = store.append(acquired.value.handle, {
      kind,
      recordKey,
      payload: payload as never,
    });
    expect(appended.ok).toBe(true);
  } finally {
    store.releaseFence(acquired.value.handle);
  }
};

const gh585SeedMalformedLease = (
  store: StateStorePort,
  ref: string,
  variant: "invalid-payload" | "wrong-kind",
): void => {
  const key = queueLaneLeaseRecordKey(REPO, ref);
  if (variant === "invalid-payload") {
    gh585AppendRaw(store, `seed-bad-lease-${ref}`, "queue.lease", key, {
      schema: "delivery.queue.lease.v1",
    });
    return;
  }
  gh585AppendRaw(store, `seed-wrong-kind-lease-${ref}`, "queue.entry", key, {
    schema: "delivery.queue.entry.v1",
    ref,
  });
};

const gh585Claim = (
  store: Store,
  ref: string,
  options: {
    readonly cap?: number;
    readonly offsetMs?: number;
    readonly resume?: boolean;
    readonly declaredScope?: DeclaredScopeInput;
    readonly holder?: string;
    readonly noRenewal?: boolean;
  } = {},
) => {
  const offsetMs = options.offsetMs ?? 0;
  const lane = {
    maxConcurrentLanes: options.cap ?? 2,
    minPaidBalancePerLane: 0,
    ...(options.resume === undefined ? {} : { resume: options.resume }),
  };
  return claimQueueLease(store, {
    ref,
    holder: options.holder ?? "dispatch",
    runner: options.holder ?? "dispatch",
    weightClass: "standard",
    nowIso: new Date(NOW_MS + offsetMs).toISOString(),
    nowMs: NOW_MS + offsetMs,
    fenceToken: `gh585-claim-${ref}-${String(offsetMs)}-${options.holder ?? "dispatch"}`,
    ...(options.noRenewal === undefined ? {} : { noRenewal: options.noRenewal }),
    lane,
    ...(options.declaredScope === undefined ? {} : { declaredScope: options.declaredScope }),
  });
};

const gh585DispatchClaim = async (
  store: StateStorePort,
  ref: string,
  options: {
    readonly cap?: number;
    readonly offsetMs?: number;
    readonly resume?: boolean;
    readonly declaredScope?: DeclaredScopeInput;
    readonly delay?: (ms: number, reason: string) => Promise<void>;
    readonly ttlMs?: number;
    readonly fenceToken?: string;
  } = {},
) => {
  const offsetMs = options.offsetMs ?? 0;
  return claimDispatchLease(store, {
    ref,
    nowIso: () => new Date(NOW_MS + offsetMs).toISOString(),
    nowMs: () => NOW_MS + offsetMs,
    fenceToken: options.fenceToken ?? `gh585-dispatch-${ref}-${String(offsetMs)}`,
    ...(options.ttlMs === undefined ? {} : { ttlMs: options.ttlMs }),
    ...(options.delay === undefined ? {} : { delay: options.delay as never }),
    lane: {
      maxConcurrentLanes: options.cap ?? 2,
      minPaidBalancePerLane: 0,
      ...(options.resume === undefined ? {} : { resume: options.resume }),
    },
    ...(options.declaredScope === undefined ? {} : { declaredScope: options.declaredScope }),
  });
};

const gh585InternalRetryableSignal = (outcome: unknown): boolean => {
  const record = gh585RecordOf(outcome);
  const serialized = JSON.stringify(outcome ?? {});
  if (record.ok !== false) return false;
  const kind = String(record.kind ?? "");
  const code = String(record.code ?? "");
  if (kind === "queue" && code.startsWith("queue.")) return false;
  if (code === "fallback.internal" || code === "state.store.torn") return false;
  if (serialized.includes("fallback.internal")) return false;
  if (serialized.includes("scope:unresolved")) return false;
  return true;
};

const gh585CompletePmNotes = (ref: string): string =>
  [
    `change_id: ${ref}`,
    'title: "GH-585 fixture document"',
    "delivery_mode: autonomous",
    "phases:",
    '  clarify_scope: { started: null, completed: "2026-11-19T00:00:00.000Z" }',
    '  specification: { started: null, completed: "2026-11-19T00:00:00.000Z" }',
    '  test_planning: { started: null, completed: "2026-11-19T00:00:00.000Z" }',
    '  delivery_planning: { started: null, completed: "2026-11-19T00:00:00.000Z" }',
    '  dor_check: { started: null, completed: "2026-11-19T00:00:00.000Z" }',
    '  delivery: { started: null, completed: "2026-11-19T12:00:00.000Z" }',
    "open_questions: []",
    "blockers: []",
    "notes: []",
    "",
  ].join("\n");

const gh585WriteLaneArtifacts = (root: string, ref: string, files: readonly string[]): void => {
  const folder = join(root, "doc", "changes", "2026-12", `2026-12-19--${ref}--fixture`);
  mkdirSync(folder, { recursive: true });
  const contract = CONTRACT_V1.replaceAll("GH-901", ref).replace(
    'paths: ["packages/core/src/index.ts"]',
    `paths: [${files.map((file) => JSON.stringify(file)).join(", ")}]`,
  );
  writeFileSync(join(folder, `chg-${ref}-contract.yaml`), contract, "utf8");
  writeFileSync(join(folder, `chg-${ref}-pm-notes.yaml`), gh585CompletePmNotes(ref), "utf8");
};

const gh585SeedRecordedLane = (
  store: StateStorePort,
  input: {
    readonly ref: string;
    readonly sessionId: string;
    readonly state?: "active" | "terminal";
    readonly worktreePath?: string;
  },
): void => {
  const state = input.state ?? "terminal";
  const record: DispatchLaneRecord = {
    schema: DISPATCH_LANE_PAYLOAD_SCHEMA,
    ref: input.ref,
    repository: "github.com/owner/repo",
    attemptId: `attempt-seed-${input.ref}`,
    sessionId: input.sessionId,
    harnessKind: "opencode",
    owner: { processId: 4242, startedAt: NOW_ISO },
    iterationOrdinal: 1,
    restartsConsumed: 0,
    state,
    ...(state === "terminal" ? { lastToken: "pr-open", lastOutcome: "completed" } : {}),
    ...(input.worktreePath === undefined ? {} : { worktreePath: input.worktreePath }),
    recordedAt: NOW_ISO,
  };
  const appended = appendDispatchLane(store, `seed-lane-${input.ref}`, record);
  expect(appended.ok).toBe(true);
};

const gh585OutputTextOf = (run: {
  readonly stdout: string;
  readonly stderr: string;
  readonly envelope?: unknown;
}): string => `${run.stdout}\n${run.stderr}\n${JSON.stringify(run.envelope ?? {})}`;

/* ------------------------------------------------------------------------- */
/* GH-585 TC-01 — two-arm offline resume admission.                          */
/* ------------------------------------------------------------------------- */

describe("GH-585 TC-01 offline resume admission re-resolves a stale scope snapshot", () => {
  test("deterministic core-seam interleaving: resume returns a retryable non-refusal signal and admits on the refreshed snapshot", async () => {
    const fixture = makeAuditStore("gh585-tc01-core");
    try {
      seed(fixture.store, "GH-542");
      seed(fixture.store, "GH-543");
      const staleAt = NOW_MS - 600_000;
      const stale542 = claimQueueLease(fixture.store, {
        ref: "GH-542",
        holder: "dispatch",
        runner: "dispatch",
        weightClass: "standard",
        nowIso: new Date(staleAt).toISOString(),
        nowMs: staleAt,
        fenceToken: "seed-stale-GH-542",
        noRenewal: true,
        lane: { maxConcurrentLanes: 2, minPaidBalancePerLane: 0 },
      });
      expect(stale542.ok).toBe(true);
      const stale543 = claimQueueLease(fixture.store, {
        ref: "GH-543",
        holder: "dispatch",
        runner: "dispatch",
        weightClass: "standard",
        nowIso: new Date(staleAt).toISOString(),
        nowMs: staleAt,
        fenceToken: "seed-stale-GH-543",
        noRenewal: true,
        lane: { maxConcurrentLanes: 2, minPaidBalancePerLane: 0 },
      });
      expect(stale543.ok).toBe(true);

      const delays: Gh585DelayCall[] = [];
      const recordDelay = async (ms: number, reason: string): Promise<void> => {
        delays.push({ ms, reason });
      };

      const resumed542 = await gh585DispatchClaim(fixture.store, "GH-542", {
        resume: true,
        declaredScope: { requestedScope: { files: ["src/a.ts"] }, live: [] },
        delay: recordDelay,
        fenceToken: "gh585-tc01-resume-542",
      });
      expect(resumed542.ok).toBe(true);

      const leases543Before = gh585LeasesFor(fixture.store, "GH-543").length;
      const fresh543 = await gh585DispatchClaim(fixture.store, "GH-543", {
        resume: false,
        declaredScope: { requestedScope: { files: ["src/b.ts"] }, live: [] },
        fenceToken: "gh585-tc01-fresh-543",
      });
      expect(fresh543.ok).toBe(false);
      if (!fresh543.ok) {
        expect(fresh543.kind).toBe("queue");
        expect(fresh543.code).toBe("queue.lease-conflict");
        expect(String(fresh543.summary ?? "")).toContain("scope:unresolved");
        expect(String(fresh543.summary ?? "")).toContain("GH-542");
      }
      expect(gh585LeasesFor(fixture.store, "GH-543").length).toBe(leases543Before);

      const retrySignal = await gh585DispatchClaim(fixture.store, "GH-543", {
        resume: true,
        declaredScope: { requestedScope: { files: ["src/b.ts"] }, live: [] },
        delay: recordDelay,
        fenceToken: "gh585-tc01-resume-543-stale-snapshot",
      });
      expect(retrySignal.ok).toBe(false);
      expect(gh585InternalRetryableSignal(retrySignal)).toBe(true);
      expect(gh585LeasesFor(fixture.store, "GH-543").length).toBe(leases543Before);

      const admitted543 = await gh585DispatchClaim(fixture.store, "GH-543", {
        resume: true,
        declaredScope: {
          requestedScope: { files: ["src/b.ts"] },
          live: [{ ref: "GH-542", status: "resolved", scope: { files: ["src/a.ts"] } }],
        },
        delay: recordDelay,
        fenceToken: "gh585-tc01-resume-543-refreshed",
      });
      expect(admitted543.ok).toBe(true);
      expect(gh585LeasesFor(fixture.store, "GH-543").length).toBe(leases543Before + 1);
    } finally {
      removeRoot(fixture.root);
    }
  }, 30_000);

  test("concurrent production claimLease resumes over one real offline state root both claim their disjoint worktree leases", async () => {
    const fixture = gh585ConcurrentResumeFixture("tc01-concurrent");
    try {
      const completed = await fixture.start();
      const leases = gh585LeasesFor(fixture.store);
      for (const ref of ["GH-542", "GH-543"]) {
        const claimed = leases.find(
          (lease) =>
            lease.ref === ref &&
            lease.scope === "worktree" &&
            (lease.operation === "acquired" || lease.operation === "taken-over"),
        );
        expect(claimed).toBeDefined();
      }
      for (const output of [completed.left, completed.right]) {
        const text = gh585OutputTextOf(output);
        expect(text).not.toContain("queue.lease-conflict");
        expect(text).not.toContain("scope:unresolved");
        expect(text).not.toContain("state.store.torn");
        expect(text).not.toContain("fallback.internal");
      }
      expect(completed.left.exit).toBe(0);
      expect(completed.right.exit).toBe(0);
    } finally {
      fixture.dispose();
    }
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* GH-585 TC-02 — resumed overlap refusal.                                   */
/* ------------------------------------------------------------------------- */

describe("GH-585 TC-02 a resuming lane whose declared scope overlaps a live lane refuses naming the overlap", () => {
  test("the resuming lane is refused queue.lease-conflict naming the live ref and shared path and appends no lease", () => {
    const fixture = makeAuditStore("gh585-tc02-overlap-resume");
    try {
      seed(fixture.store, "GH-542");
      seed(fixture.store, "GH-543");
      expect(gh585Claim(fixture.store, "GH-542", { cap: 2, offsetMs: 0 }).ok).toBe(true);
      const leases543Before = gh585LeasesFor(fixture.store, "GH-543").length;

      const refused = gh585Claim(fixture.store, "GH-543", {
        cap: 2,
        offsetMs: 1_000,
        resume: true,
        declaredScope: {
          requestedScope: { files: ["packages/shared.ts", "src/b.ts"] },
          live: [{ ref: "GH-542", status: "resolved", scope: { files: ["packages/shared.ts"] } }],
        },
      });
      expect(refused.ok).toBe(false);
      if (!refused.ok) {
        expect(refused.kind).toBe("queue");
        expect(refused.code).toBe("queue.lease-conflict");
        expect(refused.detail).toContain("GH-542");
        expect(refused.detail).toContain("packages/shared.ts");
      }
      if (!refused.ok && refused.code === "queue.lease-conflict") {
        expect(refused.conflict).toBeDefined();
      }
      expect(gh585LeasesFor(fixture.store, "GH-543").length).toBe(leases543Before);
      const active = readActiveLeases(fixture.store, NOW_MS + 1_000);
      if (active.ok) {
        expect(active.active.some((lease) => lease.ref === "GH-543")).toBe(false);
        expect(active.active.some((lease) => lease.ref === "GH-542")).toBe(true);
      }
    } finally {
      removeRoot(fixture.root);
    }
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* GH-585 TC-03 — unreadable record arms.                                    */
/* ------------------------------------------------------------------------- */

describe("GH-585 TC-03 unreadable lease and declared-scope records are attributed", () => {
  test("another lane's unreadable declared-scope entry does not refuse a readable disjoint resuming lane", () => {
    const fixture = makeAuditStore("gh585-tc03-unreadable-scope");
    try {
      seed(fixture.store, "GH-542");
      seed(fixture.store, "GH-543");
      expect(gh585Claim(fixture.store, "GH-542", { cap: 2, offsetMs: 0 }).ok).toBe(true);
      const admitted = gh585Claim(fixture.store, "GH-543", {
        cap: 2,
        offsetMs: 1_000,
        resume: true,
        declaredScope: {
          requestedScope: { files: ["packages/core/src/b.ts"] },
          live: [{ ref: "GH-542", status: "unreadable" }],
        },
      });
      expect(admitted.ok).toBe(true);
      if (admitted.ok) {
        expect(admitted.value.lease.ref).toBe("GH-543");
        expect(gh585LeasesFor(fixture.store, "GH-543")).toHaveLength(1);
      }
    } finally {
      removeRoot(fixture.root);
    }
  }, 30_000);

  for (const variant of ["invalid-payload", "wrong-kind"] as const) {
    test(`another lane's malformed lease record (${variant}) does not refuse a readable disjoint resuming lane`, () => {
      const fixture = makeAuditStore(`gh585-tc03-lease-${variant}`);
      try {
        seed(fixture.store, "GH-542");
        seed(fixture.store, "GH-543");
        gh585SeedMalformedLease(fixture.store, "GH-542", variant);

        const admitted = gh585Claim(fixture.store, "GH-543", {
          cap: 2,
          offsetMs: 0,
          resume: true,
          declaredScope: {
            requestedScope: { files: ["packages/core/src/b.ts"] },
            live: [],
          },
        });
        expect(admitted.ok).toBe(true);
        if (admitted.ok) {
          expect(admitted.value.lease.ref).toBe("GH-543");
        }
        expect(gh585LeasesFor(fixture.store, "GH-543")).toHaveLength(1);
      } finally {
        removeRoot(fixture.root);
      }
    }, 30_000);
  }

  test("the requesting lane's own unreadable lease record refuses naming the lane and bounded record key", () => {
    const fixture = makeAuditStore("gh585-tc03-own-lease");
    try {
      seed(fixture.store, "GH-542");
      seed(fixture.store, "GH-543");
      gh585SeedMalformedLease(fixture.store, "GH-542", "invalid-payload");
      const recordsBefore = gh585RawRecordCount(fixture.store);

      const refused = gh585Claim(fixture.store, "GH-542", {
        cap: 2,
        offsetMs: 0,
        resume: true,
        declaredScope: { requestedScope: {}, live: [] },
      });
      expect(refused.ok).toBe(false);
      if (!refused.ok) {
        expect(refused.kind).toBe("queue");
        expect(refused.code).toBe("queue.lease-conflict");
        expect(refused.detail).toContain("GH-542");
        expect(refused.detail).toContain("ref:GH-542");
        expect(refused.detail).toContain("record:");
        expect(refused.detail).toContain("queue.leases:");
        expect(refused.detail).not.toContain("GH-543");
        expect(refused.detail).not.toContain(fixture.root);
      }
      expect(gh585RawRecordCount(fixture.store)).toBe(recordsBefore);
    } finally {
      removeRoot(fixture.root);
    }
  }, 30_000);

  test("the requesting lane's own unreadable declared-scope record refuses naming the lane and bounded source with no lease appended", async () => {
    const harness = createParityHarness({ label: "gh585-tc03-own-scope", ref: "GH-542" });
    try {
      gh585SeedRecordedLane(harness.store, {
        ref: "GH-542",
        sessionId: "ses-542",
        state: "terminal",
      });
      const folder = join(
        harness.checkout,
        "doc",
        "changes",
        "2026-12",
        "2026-12-19--GH-542--fixture",
      );
      mkdirSync(folder, { recursive: true });
      writeFileSync(join(folder, "chg-GH-542-contract.yaml"), "schemaVersion: [unterminated\n");

      const run = await harness.run([
        "dispatch",
        "GH-542",
        "--resume-prompt",
        "continue",
        "--json",
      ]);
      const error = run.envelope?.error as
        | { readonly code?: string; readonly summary?: string; readonly detail?: unknown }
        | undefined;
      expect(error?.code).toBe("queue.lease-conflict");
      const text = `${String(error?.summary ?? "")} ${JSON.stringify(error ?? {})}`;
      expect(text).toContain("ref:GH-542");
      expect(text).toContain("record:");
      expect(text).not.toContain(harness.home);
      expect(text).not.toContain(harness.checkout);
      expect(gh585LeasesFor(harness.store, "GH-542")).toHaveLength(0);
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* GH-585 TC-04 — fresh dispatch unreadable-lease classification unchanged.  */
/* ------------------------------------------------------------------------- */

describe("GH-585 TC-04 fresh dispatch keeps state.store.torn for an unreadable lease record", () => {
  test("a fresh claim with a malformed lease record still refuses kind state code state.store.torn", () => {
    const fixture = makeAuditStore("gh585-tc04-fresh-torn");
    try {
      seed(fixture.store, "GH-542");
      seed(fixture.store, "GH-543");
      gh585SeedMalformedLease(fixture.store, "GH-542", "invalid-payload");
      const recordsBefore = gh585RawRecordCount(fixture.store);

      const refused = gh585Claim(fixture.store, "GH-543", { cap: 2, offsetMs: 0 });
      expect(refused.ok).toBe(false);
      if (!refused.ok) {
        expect(refused.kind).toBe("state");
        expect(refused.code).toBe("state.store.torn");
      }
      expect(gh585RawRecordCount(fixture.store)).toBe(recordsBefore);
    } finally {
      removeRoot(fixture.root);
    }
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* GH-585 TC-08 — resuming claim transient and persistent state tears.       */
/* ------------------------------------------------------------------------- */

describe("GH-585 TC-08 a resuming claim retries state.store.torn and state.lock.busy through the claim-fence budget", () => {
  test("a transient state.store.torn is retried with reason claim-fence and the lease is claimed", async () => {
    const fixture = makeAuditStore("gh585-tc08-transient-torn");
    try {
      seed(fixture.store, "GH-543");
      const wrapper = gh585WrapReadRecords(fixture.store, (call) =>
        call === 1 ? "state.store.torn" : undefined,
      );
      const delays: Gh585DelayCall[] = [];
      const result = await gh585DispatchClaim(wrapper.store, "GH-543", {
        resume: true,
        delay: async (ms, reason) => {
          delays.push({ ms, reason });
        },
        fenceToken: "gh585-tc08-transient",
      });
      expect(result.ok).toBe(true);
      expect(delays.length).toBeGreaterThan(0);
      expect(delays.every((call) => call.reason === "claim-fence")).toBe(true);
      expect(delays.every((call) => call.ms > 0)).toBe(true);
      expect(gh585LeasesFor(fixture.store, "GH-543")).toHaveLength(1);
    } finally {
      removeRoot(fixture.root);
    }
  }, 30_000);

  test("a persistent state.store.torn spends the 90 000 ms queue lease TTL and returns typed state.store.torn with no lease appended", async () => {
    const fixture = makeAuditStore("gh585-tc08-persistent-torn");
    try {
      seed(fixture.store, "GH-543");
      const wrapper = gh585WrapReadRecords(fixture.store, () => "state.store.torn");
      const delays: Gh585DelayCall[] = [];
      let running = 0;
      const result = await gh585DispatchClaim(wrapper.store, "GH-543", {
        resume: true,
        delay: async (ms, reason) => {
          delays.push({ ms, reason });
          running += ms;
          expect(running).toBeLessThanOrEqual(GH585_TTL_MS);
        },
        fenceToken: "gh585-tc08-persistent",
      });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.kind).toBe("state");
        expect(result.code).toBe("state.store.torn");
      }
      expect(delays.length).toBeGreaterThan(0);
      expect(delays.every((call) => call.reason === "claim-fence")).toBe(true);
      expect(delays.every((call) => call.ms > 0)).toBe(true);
      expect(delays.reduce((sum, call) => sum + call.ms, 0)).toBe(GH585_TTL_MS);
      expect(gh585LeasesFor(fixture.store, "GH-543")).toHaveLength(0);
    } finally {
      removeRoot(fixture.root);
    }
  }, 30_000);

  test("a transient state.lock.busy retry is retained", async () => {
    const fixture = makeAuditStore("gh585-tc08-lock-busy");
    try {
      seed(fixture.store, "GH-543");
      const wrapper = gh585WrapReadRecords(fixture.store, (call) =>
        call === 1 ? "state.lock.busy" : undefined,
      );
      const delays: Gh585DelayCall[] = [];
      const result = await gh585DispatchClaim(wrapper.store, "GH-543", {
        resume: true,
        delay: async (ms, reason) => {
          delays.push({ ms, reason });
        },
        fenceToken: "gh585-tc08-lock-busy",
      });
      expect(result.ok).toBe(true);
      expect(delays.length).toBeGreaterThan(0);
      expect(delays.every((call) => call.reason === "claim-fence")).toBe(true);
      expect(gh585LeasesFor(fixture.store, "GH-543")).toHaveLength(1);
    } finally {
      removeRoot(fixture.root);
    }
  }, 30_000);

  test("a fresh claim with a torn read returns state.store.torn without retry or lease", async () => {
    const fixture = makeAuditStore("gh585-tc08-fresh-torn");
    try {
      seed(fixture.store, "GH-543");
      const wrapper = gh585WrapReadRecords(fixture.store, (call) =>
        call === 1 ? "state.store.torn" : undefined,
      );
      const delays: Gh585DelayCall[] = [];
      const result = await gh585DispatchClaim(wrapper.store, "GH-543", {
        delay: async (ms, reason) => {
          delays.push({ ms, reason });
        },
        fenceToken: "gh585-tc08-fresh",
      });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.kind).toBe("state");
        expect(result.code).toBe("state.store.torn");
      }
      expect(delays).toHaveLength(0);
      expect(gh585LeasesFor(fixture.store, "GH-543")).toHaveLength(0);
    } finally {
      removeRoot(fixture.root);
    }
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* GH-585 TC-09 — lane-resolution retry at production existingLane.          */
/* ------------------------------------------------------------------------- */

describe("GH-585 TC-09 production lane resolution retries a transient ledger tear before answering no lane", () => {
  test("a transient state.store.torn on the lane ledger retries with claim-fence delay and resolves the recorded lane as resuming", async () => {
    let failed = false;
    const harness = createParityHarness({
      label: "gh585-tc09-transient",
      ref: "GH-543",
      storeWrap: (opened: StateStorePort): StateStorePort =>
        ({
          ...opened,
          readRecords: (prefix?: string) => {
            if (prefix?.startsWith("dispatch.lanes:") && !failed) {
              failed = true;
              return gh585StateFailureRead("state.store.torn");
            }
            return opened.readRecords(prefix);
          },
        }) as StateStorePort,
    });
    try {
      gh585SeedRecordedLane(harness.store, {
        ref: "GH-543",
        sessionId: "ses-543",
        state: "terminal",
      });
      const run = await harness.run([
        "dispatch",
        "GH-543",
        "--resume-prompt",
        "continue",
        "--json",
      ]);
      const claimFenceWaits = harness.waits.filter((wait) => wait.reason === "claim-fence");
      expect(claimFenceWaits.length).toBeGreaterThan(0);
      expect(claimFenceWaits.every((wait) => wait.ms > 0)).toBe(true);
      expect(harness.guarded.resumes).toBeGreaterThan(0);
      expect(harness.guarded.spawns).toBe(0);
      expect(run.exit).toBe(0);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("a persistent state.store.torn spends the 90 000 ms budget returning typed state.store.torn and never a fresh dispatch", async () => {
    const harness = createParityHarness({
      label: "gh585-tc09-persistent",
      ref: "GH-543",
      storeWrap: (opened: StateStorePort): StateStorePort =>
        ({
          ...opened,
          readRecords: (prefix?: string) => {
            if (prefix?.startsWith("dispatch.lanes:")) {
              return gh585StateFailureRead("state.store.torn");
            }
            return opened.readRecords(prefix);
          },
        }) as StateStorePort,
    });
    try {
      gh585SeedRecordedLane(harness.store, {
        ref: "GH-543",
        sessionId: "ses-543",
        state: "terminal",
      });
      const run = await harness.run([
        "dispatch",
        "GH-543",
        "--resume-prompt",
        "continue",
        "--json",
      ]);
      const error = run.envelope?.error as { readonly code?: string } | undefined;
      expect(error?.code).toBe("state.store.torn");
      expect(run.exit).toBe(2);
      expect(harness.guarded.spawns).toBe(0);
      expect(harness.guarded.resumes).toBe(0);
      const waits = harness.waits.filter((wait) => wait.reason === "claim-fence");
      expect(waits.length).toBeGreaterThan(0);
      expect(harness.waits.every((wait) => wait.reason === "claim-fence")).toBe(true);
      expect(waits.reduce((sum, wait) => sum + wait.ms, 0)).toBe(GH585_TTL_MS);
      expect(gh585LeasesFor(harness.store, "GH-543")).toHaveLength(0);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("a readable no-lane ledger still resolves undefined with no delay and fresh dispatch stays a spawn", async () => {
    const harness = createParityHarness({ label: "gh585-tc09-no-lane", ref: "GH-543" });
    try {
      const delays: Gh585DelayCall[] = [];
      const input = {
        ref: "GH-543",
        defaultHarnessKind: "opencode",
        treeRoot: harness.checkout,
        completedPhases: () => [],
        restartCount: () => 0,
        supportsResumeInjection: () => true,
        delay: async (ms: number, reason: string) => {
          delays.push({ ms, reason });
        },
        ttlMs: GH585_TTL_MS,
      };
      const resolver = resolveDispatchLane as unknown as (
        store: StateStorePort,
        resolutionInput: unknown,
      ) => unknown;
      const resolved = await Promise.resolve(resolver(harness.store, input));
      expect(resolved).toBeUndefined();
      expect(delays).toHaveLength(0);

      const noLaneResume = await harness.run([
        "dispatch",
        "GH-543",
        "--resume-prompt",
        "continue",
        "--json",
      ]);
      expect(noLaneResume.exit).toBe(0);
      expect(harness.guarded.spawns).toBe(1);
      expect(harness.guarded.resumes).toBe(0);
      expect(harness.waits.filter((wait) => wait.reason === "claim-fence")).toHaveLength(0);

      const fresh = await harness.run(["dispatch", "GH-543", "--json"]);
      expect(fresh.exit).toBe(0);
      expect(harness.guarded.spawns).toBe(2);
      expect(harness.guarded.resumes).toBe(0);
      expect(harness.waits.filter((wait) => wait.reason === "claim-fence")).toHaveLength(0);
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* GH-585 TC-10 — production pre-fence scope-resolution retry.               */
/* ------------------------------------------------------------------------- */

const gh585PrepareTc10State = async (
  harness: ReturnType<typeof createParityHarness>,
): Promise<{ readonly worktree542: string }> => {
  const worktree542 = join(harness.home, "worktrees", "GH-542");
  gh585WriteLaneArtifacts(harness.checkout, "GH-543", ["packages/core/src/b.ts"]);
  gh585WriteLaneArtifacts(worktree542, "GH-542", ["packages/core/src/a.ts"]);
  gh585SeedRecordedLane(harness.store, {
    ref: "GH-543",
    sessionId: "ses-543",
    state: "terminal",
  });
  gh585SeedRecordedLane(harness.store, {
    ref: "GH-542",
    sessionId: "ses-542",
    state: "active",
    worktreePath: worktree542,
  });
  const sibling = await claimDispatchLease(harness.store, {
    ref: "GH-542",
    nowIso: () => harness.clock.nowIso(),
    nowMs: () => harness.clock.nowMs(),
    fenceToken: "seed-live-GH-542",
    delay: async () => {},
    lane: { maxConcurrentLanes: 1, minPaidBalancePerLane: 0, resume: false },
  });
  expect(sibling.ok).toBe(true);
  return { worktree542 };
};

const gh585Tc10Harness = async (
  label: string,
  mode: "transient" | "persistent",
): Promise<ReturnType<typeof createParityHarness>> => {
  let dispatchLaneReads = 0;
  let failed = false;
  const harness = createParityHarness({
    label,
    ref: "GH-543",
    extraRefs: ["GH-542"],
    storeWrap: (opened: StateStorePort): StateStorePort =>
      ({
        ...opened,
        readRecords: (prefix?: string) => {
          if (prefix?.startsWith("dispatch.lanes:")) {
            dispatchLaneReads += 1;
            if (dispatchLaneReads >= 2) {
              if (mode === "persistent" || !failed) {
                failed = true;
                return gh585StateFailureRead("state.store.torn");
              }
            }
          }
          return opened.readRecords(prefix);
        },
      }) as StateStorePort,
  });
  await gh585PrepareTc10State(harness);
  return harness;
};

describe("GH-585 TC-10 production pre-fence scope resolution retries a transient tear and admits the resuming lease", () => {
  test("a transient state.store.torn during laneDeclaredScope retries with claim-fence delay, re-resolves the scope and admits the resuming lease at cap 1", async () => {
    const harness = await gh585Tc10Harness("gh585-tc10-transient", "transient");
    try {
      const run = await harness.run([
        "dispatch",
        "GH-543",
        "--resume-prompt",
        "continue",
        "--json",
      ]);
      const waits = harness.waits.filter((wait) => wait.reason === "claim-fence");
      expect(waits.length).toBeGreaterThan(0);
      expect(waits.every((wait) => wait.ms > 0)).toBe(true);
      expect(run.exit).toBe(0);
      expect(harness.guarded.resumes).toBeGreaterThan(0);
      const text = gh585OutputTextOf({
        stdout: run.stdout,
        stderr: run.stderr,
        envelope: run.envelope,
      });
      expect(text).not.toContain("scope:unresolved");
      expect(text).not.toContain("scope:unreadable");
      expect(text).not.toContain("state.store.torn");
      expect(text).not.toContain("fallback.internal");
      const lease543 = gh585LeasesFor(harness.store, "GH-543").find(
        (lease) =>
          lease.scope === "worktree" &&
          (lease.operation === "acquired" ||
            lease.operation === "taken-over" ||
            lease.operation === "renewed"),
      );
      expect(lease543).toBeDefined();
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("a persistent state.store.torn spends the 90 000 ms budget returning typed state.store.torn with no lease appended", async () => {
    const harness = await gh585Tc10Harness("gh585-tc10-persistent", "persistent");
    try {
      const run = await harness.run([
        "dispatch",
        "GH-543",
        "--resume-prompt",
        "continue",
        "--json",
      ]);
      const error = run.envelope?.error as { readonly code?: string } | undefined;
      expect(error?.code).toBe("state.store.torn");
      expect(run.exit).toBe(2);
      expect(harness.guarded.spawns).toBe(0);
      expect(harness.guarded.resumes).toBe(0);
      const waits = harness.waits.filter((wait) => wait.reason === "claim-fence");
      expect(waits.length).toBeGreaterThan(0);
      expect(harness.waits.every((wait) => wait.reason === "claim-fence")).toBe(true);
      expect(waits.reduce((sum, wait) => sum + wait.ms, 0)).toBe(GH585_TTL_MS);
      expect(gh585LeasesFor(harness.store, "GH-543")).toHaveLength(0);
      const text = gh585OutputTextOf({
        stdout: run.stdout,
        stderr: run.stderr,
        envelope: run.envelope,
      });
      expect(text).not.toContain("queue.lease-conflict");
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("fresh dispatch admission beside a disjoint live lane is unchanged", async () => {
    const harness = createParityHarness({
      label: "gh585-tc10-fresh",
      ref: "GH-543",
      extraRefs: ["GH-542"],
    });
    try {
      await gh585PrepareTc10State(harness);
      const run = await harness.run(["dispatch", "GH-543", "--json"]);
      expect(run.exit).toBe(0);
      expect(harness.guarded.spawns).toBeGreaterThan(0);
      expect(harness.guarded.resumes).toBe(0);
      const lease543 = gh585LeasesFor(harness.store, "GH-543").find(
        (lease) =>
          lease.scope === "worktree" &&
          (lease.operation === "acquired" ||
            lease.operation === "taken-over" ||
            lease.operation === "renewed"),
      );
      expect(lease543).toBeDefined();
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* GH-585 TC-01 concurrent production composition fixture.                    */
/* ------------------------------------------------------------------------- */

type Gh585ConcurrentRun = {
  readonly exit: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly envelope?: unknown;
};

const gh585ConcurrentResumeFixture = (label: string) => {
  const resolvedBrand = resolveBrandIdentity({ workingName: "delivery-os" });
  if (!resolvedBrand.ok) throw new Error("brand resolution failed");
  const brand: BrandIdentity = resolvedBrand.value;
  const base = join(process.cwd(), "tmp", "tmpdir");
  mkdirSync(base, { recursive: true });
  const home = mkdtempSync(join(base, `gh585-${label}-`));
  const checkout = join(home, "checkout");
  mkdirSync(join(checkout, ".git"), { recursive: true });
  writeFileSync(
    join(checkout, ".git", "config"),
    '[remote "origin"]\n\turl = https://github.com/owner/repo.git\n',
  );
  writeProviderProfilesConfig(checkout);
  const stateDirectory = cloneScopeFor({
    cwd: checkout,
    hostRoot: join(home, brand.stateDirectoryName),
    home,
    brand,
  }).scope.stateLocation;
  const identity = {
    level: "local" as const,
    workspaceId: "default",
    fenceNamespace: "cli",
    schemaVersion: STATE_SCHEMA_VERSION,
    stateDirectory,
  };
  const store = createSingleStateStore(identity, {
    driver: "jsonl",
    edge: createNodeStateEdge(),
  });
  const nowIso = "2026-11-19T00:00:00.000Z";
  const nowMs = Date.parse(nowIso);
  for (const ref of ["GH-542", "GH-543"]) {
    const seeded = declareQueueEntry(store, {
      ref,
      repository: "github.com/owner/repo",
      repositoryRoot: process.cwd(),
      recordedAt: nowIso,
      fenceToken: `seed-${ref}`,
    });
    expect(seeded.ok).toBe(true);
    gh585WriteLaneArtifacts(checkout, ref, [
      ref === "GH-542" ? "packages/core/src/a.ts" : "packages/core/src/b.ts",
    ]);
    gh585SeedRecordedLane(store, {
      ref,
      sessionId: `ses-${ref}`,
      state: "terminal",
    });
  }

  let arrivals = 0;
  let releaseAdmission = (): void => {};
  const admissionBarrier = new Promise<void>((resolve) => {
    releaseAdmission = resolve;
  });

  const compose = () => {
    const guarded = createGuardedRunner({});
    const baseTransport = readableParityTransport();
    let gated = false;
    const transport = {
      send: async (request: { readonly url: string; readonly method: string }) => {
        if (!gated && request.url.includes("/issues/")) {
          gated = true;
          arrivals += 1;
          if (arrivals >= 2) releaseAdmission();
          await admissionBarrier;
        }
        return baseTransport.send(request);
      },
    };
    const facts: ProductionCompositionFacts = {
      harnessVersionProbe: async () => ({ status: "answered" as const, stdout: "opencode v2.3.2" }),
      environment: {
        HOME: home,
        PATH: "/synthetic/bin:/synthetic/usr/bin",
        HARNESS_MODEL: "synthetic/model-large",
        HARNESS_SMALL_MODEL: "synthetic/model-small",
      },
      cwd: checkout,
      homeDirectory: home,
      workingName: "delivery-os",
      repositoryFacts: { originUrl: "https://github.com/owner/repo.git" },
      harnessSpawnRunner: guarded.runner,
      harnessSpawnStarter: guarded.starter,
      credentials: { resolve: () => ({ ok: true, material: { value: "synthetic-credential" } }) },
      githubTransport: transport as never,
      gitChildRunner: guarded.gitRunner,
      gitPushRunner: guarded.pushRunner,
      processId: 4242,
      dispatchDelay: async () => {},
      clock: { nowMs: () => nowMs, nowIso: () => nowIso },
      runCadenceWait: () => ({ promise: Promise.resolve(), cancel: () => {} }),
      runObservationRead: async () => ({
        ok: true as const,
        message: "",
        recordedAt: null,
        run: {
          startedAt: new Date(nowMs + 1_000).toISOString(),
          endedAt: new Date(nowMs + 2_000).toISOString(),
          outcome: "succeeded" as const,
        },
      }),
      runObservationCapability: () => true,
    };
    return createProductionComposer(facts)(brand, {
      command: "dispatch",
      groupScoped: false,
      fenceWaitMs: 30_000,
    });
  };

  const runOne = async (
    program: ReturnType<typeof compose>,
    ref: string,
    runId: string,
  ): Promise<Gh585ConcurrentRun> => {
    const out: string[] = [];
    const err: string[] = [];
    const streams: CliStreams = {
      stdout: { write: (chunk: string) => out.push(chunk) },
      stderr: { write: (chunk: string) => err.push(chunk) },
    };
    const exit = await runCli(["dispatch", ref, "--resume-prompt", "continue", "--json"], streams, {
      brand,
      clock: { now: () => nowMs },
      newRunId: () => runId,
      secrets: [],
      program,
    });
    const stdout = out.join("");
    const stderr = err.join("");
    const envelope = stdout.trim().startsWith("{") ? (JSON.parse(stdout) as unknown) : undefined;
    return { exit, stdout, stderr, ...(envelope === undefined ? {} : { envelope }) };
  };

  return {
    store,
    nowMs,
    start: () => {
      const leftProgram = compose();
      const rightProgram = compose();
      return Promise.all([
        runOne(leftProgram, "GH-542", "run-gh585-542"),
        runOne(rightProgram, "GH-543", "run-gh585-543"),
      ]).then(([left, right]) => ({ left, right }));
    },
    dispose: () => removeRoot(home),
  };
};

/* ------------------------------------------------------------------------- */
/* GH-686 — provisioning-window admission, live-scope precedence and the      */
/* bounded-wait / genuinely-unreadable refusal table.                         */
/* ------------------------------------------------------------------------- */

const GH686_PARITY_REPOSITORY = "github.com/owner/repo";

const gh686SeedRecordedLane = (
  store: StateStorePort,
  input: {
    readonly ref: string;
    readonly sessionId: string;
    readonly state?: "active" | "terminal";
    readonly worktreePath?: string;
    readonly recordedAt: string;
  },
): void => {
  const state = input.state ?? "terminal";
  const record: DispatchLaneRecord = {
    schema: DISPATCH_LANE_PAYLOAD_SCHEMA,
    ref: input.ref,
    repository: GH686_PARITY_REPOSITORY,
    attemptId: `attempt-gh686-${input.ref}`,
    sessionId: input.sessionId,
    harnessKind: "opencode",
    owner: { processId: 4242, startedAt: NOW_ISO },
    iterationOrdinal: 1,
    restartsConsumed: 0,
    state,
    ...(state === "terminal" ? { lastToken: "pr-open", lastOutcome: "completed" } : {}),
    ...(input.worktreePath === undefined ? {} : { worktreePath: input.worktreePath }),
    recordedAt: input.recordedAt,
  };
  const appended = appendDispatchLane(store, `gh686-seed-lane-${input.ref}`, record);
  expect(appended.ok).toBe(true);
};

const gh686SeedLaneWorktree = (
  store: StateStorePort,
  input: { readonly ref: string; readonly worktreePath: string; readonly recordedAt: string },
): void => {
  const appended = appendDispatchLaneWorktree(store, `gh686-seed-worktree-${input.ref}`, {
    schema: DISPATCH_LANE_WORKTREE_PAYLOAD_SCHEMA,
    ref: input.ref,
    repository: GH686_PARITY_REPOSITORY,
    attemptId: `attempt-gh686-${input.ref}`,
    owner: { processId: 4242, startedAt: NOW_ISO },
    harnessKind: "opencode",
    worktreePath: input.worktreePath,
    recordedAt: input.recordedAt,
  });
  expect(appended.ok).toBe(true);
};

const gh686SeedParityLiveLease = (
  harness: ReturnType<typeof createParityHarness>,
  ref: string,
): void => {
  const nowMs = harness.clock.nowMs();
  const claimed = claimQueueLease(harness.store, {
    ref,
    holder: "dispatch",
    runner: "dispatch",
    weightClass: "standard",
    nowIso: new Date(nowMs).toISOString(),
    nowMs,
    fenceToken: `gh686-seed-live-lease-${ref}`,
    noRenewal: true,
    lane: { maxConcurrentLanes: 1, minPaidBalancePerLane: 0 },
  });
  expect(claimed.ok).toBe(true);
};

const gh686ClockAndWaits = (startMs: number) => {
  const clock = makeClock(startMs);
  const waits: { readonly reason: string; readonly ms: number }[] = [];
  return {
    clock,
    waits,
    delay: async (ms: number, reason: string): Promise<void> => {
      waits.push({ reason, ms });
      clock.advance(ms);
    },
  };
};

describe("GH-686 provisioning-window admission and re-provisioning absence (PROOF-01)", () => {
  test("a live lease with no durable lane record yet waits through claim-fence and admits once a readable disjoint scope appears", async () => {
    const fixture = makeAuditStore("gh686-provisioning-wait-admit");
    try {
      seed(fixture.store, "GH-220");
      seed(fixture.store, "GH-221");
      expect(claim(fixture.store, "GH-220", { cap: 1 }).ok).toBe(true);
      const pending = readLiveDeclaredScope({
        ref: "GH-220",
        lane: undefined,
        checkoutRoot: process.cwd(),
        fs: nodePmNotesFileSystemFacts(),
      });
      expect(pending.status).toBe("provisioning");
      const { clock, waits, delay } = gh686ClockAndWaits(NOW_MS + 1_000);
      const resolverCalls: (readonly string[])[] = [];
      let round = 0;
      const outcome = await claimDispatchLease(fixture.store, {
        ref: "GH-221",
        nowIso: clock.nowIso,
        nowMs: clock.nowMs,
        fenceToken: "gh686-wait-no-record",
        lane: { maxConcurrentLanes: 1, minPaidBalancePerLane: 0 },
        declaredScope: { requestedScope: { files: ["src/b.ts"] }, live: [pending] },
        resolveDeclaredScopes: (refs) => {
          resolverCalls.push([...refs]);
          round += 1;
          return round === 1
            ? [{ ref: "GH-220", status: "provisioning" as const }]
            : [{ ref: "GH-220", status: "resolved" as const, scope: { files: ["src/a.ts"] } }];
        },
        delay,
      } as Parameters<typeof claimDispatchLease>[1]);
      expect(outcome.ok).toBe(true);
      expect(waits).toEqual([
        { reason: "claim-fence", ms: 1_000 },
        { reason: "claim-fence", ms: 1_000 },
      ]);
      expect(resolverCalls).toEqual([["GH-220"], ["GH-220"]]);
      expect(gh585LeasesFor(fixture.store, "GH-221")).toHaveLength(1);
    } finally {
      removeRoot(fixture.root);
    }
  }, 30_000);

  test("a live lease with no durable lane record yet whose resolved scope overlaps refuses naming the overlap and shared paths with no lease appended", async () => {
    const fixture = makeAuditStore("gh686-provisioning-overlap");
    try {
      seed(fixture.store, "GH-222");
      seed(fixture.store, "GH-223");
      expect(claim(fixture.store, "GH-222", { cap: 2 }).ok).toBe(true);
      const pending = readLiveDeclaredScope({
        ref: "GH-222",
        lane: undefined,
        checkoutRoot: process.cwd(),
        fs: nodePmNotesFileSystemFacts(),
      });
      expect(pending.status).toBe("provisioning");
      const { clock, waits, delay } = gh686ClockAndWaits(NOW_MS + 1_000);
      const outcome = await claimDispatchLease(fixture.store, {
        ref: "GH-223",
        nowIso: clock.nowIso,
        nowMs: clock.nowMs,
        fenceToken: "gh686-overlap-no-record",
        lane: { maxConcurrentLanes: 2, minPaidBalancePerLane: 0 },
        declaredScope: { requestedScope: { files: ["src/shared.ts"] }, live: [pending] },
        resolveDeclaredScopes: () => [
          { ref: "GH-222", status: "resolved", scope: { files: ["src/shared.ts"] } },
        ],
        delay,
      } as Parameters<typeof claimDispatchLease>[1]);
      expect(outcome.ok).toBe(false);
      if (!outcome.ok) {
        expect(outcome.code).toBe("queue.lease-conflict");
        expect(outcome.summary).toContain("overlap:GH-222");
        expect(outcome.summary).toContain("shared:src/shared.ts");
      }
      expect(waits).toEqual([{ reason: "claim-fence", ms: 1_000 }]);
      expect(gh585LeasesFor(fixture.store, "GH-223")).toHaveLength(0);
    } finally {
      removeRoot(fixture.root);
    }
  }, 30_000);

  test("a newly claimed re-provisioning lease whose recorded worktree is absent resolves provisioning and admits through the wait once the worktree is re-created", async () => {
    const root = makeTempRoot("gh686-reprovisioning-admit");
    const fixture = makeAuditStore("gh686-reprovisioning-admit");
    try {
      const worktree = join(root, "worktrees", "GH-224");
      const fs = nodePmNotesFileSystemFacts();
      const pending = readLiveDeclaredScope({
        ref: "GH-224",
        lane: { worktreePath: worktree },
        checkoutRoot: root,
        fs,
        acquiredAt: "2026-11-28T10:01:00Z",
        recordedAt: "2026-11-28T10:00:00Z",
      });
      expect(pending.status).toBe("provisioning");
      gh585WriteLaneArtifacts(worktree, "GH-224", ["src/a.ts"]);
      const readable = readLiveDeclaredScope({
        ref: "GH-224",
        lane: { worktreePath: worktree },
        checkoutRoot: root,
        fs,
      });
      expect(readable.status).toBe("resolved");
      if (readable.status === "resolved") expect(readable.scope.files).toContain("src/a.ts");

      seed(fixture.store, "GH-224");
      seed(fixture.store, "GH-225");
      expect(claim(fixture.store, "GH-224", { cap: 1 }).ok).toBe(true);
      const { clock, waits, delay } = gh686ClockAndWaits(NOW_MS + 1_000);
      const outcome = await claimDispatchLease(fixture.store, {
        ref: "GH-225",
        nowIso: clock.nowIso,
        nowMs: clock.nowMs,
        fenceToken: "gh686-reprovisioning-admit",
        lane: { maxConcurrentLanes: 1, minPaidBalancePerLane: 0 },
        declaredScope: { requestedScope: { files: ["src/b.ts"] }, live: [pending] },
        resolveDeclaredScopes: () => [readable],
        delay,
      } as Parameters<typeof claimDispatchLease>[1]);
      expect(outcome.ok).toBe(true);
      expect(waits).toEqual([{ reason: "claim-fence", ms: 1_000 }]);
      expect(gh585LeasesFor(fixture.store, "GH-225")).toHaveLength(1);
    } finally {
      removeRoot(root);
      removeRoot(fixture.root);
    }
  }, 30_000);

  test("a newly claimed re-provisioning lease whose re-created worktree overlaps refuses naming the overlapping ref and shared path with no lease appended", async () => {
    const root = makeTempRoot("gh686-reprovisioning-overlap");
    const fixture = makeAuditStore("gh686-reprovisioning-overlap");
    try {
      const worktree = join(root, "worktrees", "GH-226");
      const fs = nodePmNotesFileSystemFacts();
      const pending = readLiveDeclaredScope({
        ref: "GH-226",
        lane: { worktreePath: worktree },
        checkoutRoot: root,
        fs,
        acquiredAt: "2026-11-28T10:01:00Z",
        recordedAt: "2026-11-28T10:00:00Z",
      });
      expect(pending.status).toBe("provisioning");
      gh585WriteLaneArtifacts(worktree, "GH-226", ["src/shared.ts"]);
      const readable = readLiveDeclaredScope({
        ref: "GH-226",
        lane: { worktreePath: worktree },
        checkoutRoot: root,
        fs,
      });
      expect(readable.status).toBe("resolved");

      seed(fixture.store, "GH-226");
      seed(fixture.store, "GH-227");
      expect(claim(fixture.store, "GH-226", { cap: 2 }).ok).toBe(true);
      const { clock, waits, delay } = gh686ClockAndWaits(NOW_MS + 1_000);
      const outcome = await claimDispatchLease(fixture.store, {
        ref: "GH-227",
        nowIso: clock.nowIso,
        nowMs: clock.nowMs,
        fenceToken: "gh686-reprovisioning-overlap",
        lane: { maxConcurrentLanes: 2, minPaidBalancePerLane: 0 },
        declaredScope: { requestedScope: { files: ["src/shared.ts"] }, live: [pending] },
        resolveDeclaredScopes: () => [readable],
        delay,
      } as Parameters<typeof claimDispatchLease>[1]);
      expect(outcome.ok).toBe(false);
      if (!outcome.ok) {
        expect(outcome.code).toBe("queue.lease-conflict");
        expect(outcome.summary).toContain("overlap:GH-226");
        expect(outcome.summary).toContain("shared:src/shared.ts");
      }
      expect(waits).toEqual([{ reason: "claim-fence", ms: 1_000 }]);
      expect(gh585LeasesFor(fixture.store, "GH-227")).toHaveLength(0);
    } finally {
      removeRoot(root);
      removeRoot(fixture.root);
    }
  }, 30_000);
});

describe("GH-686 stale and genuinely unreadable refusal table (PROOF-04)", () => {
  test("an absent recorded worktree resolves provisioning only when the newly claimed lease postdates the newest durable record", () => {
    const root = makeTempRoot("gh686-live-scope-absence");
    try {
      const gone = join(root, "gone-worktree");
      const fs = nodePmNotesFileSystemFacts();
      expect(
        readLiveDeclaredScope({
          ref: "GH-230",
          lane: { worktreePath: gone },
          checkoutRoot: root,
          fs,
          acquiredAt: "2026-11-28T10:01:00Z",
          recordedAt: "2026-11-28T10:00:00Z",
        }).status,
      ).toBe("provisioning");
      expect(
        readLiveDeclaredScope({
          ref: "GH-230",
          lane: { worktreePath: gone },
          checkoutRoot: root,
          fs,
          acquiredAt: "2026-11-28T10:00:00Z",
          recordedAt: "2026-11-28T10:00:00Z",
        }).status,
      ).toBe("unreadable");
      expect(
        readLiveDeclaredScope({
          ref: "GH-230",
          lane: { worktreePath: gone },
          checkoutRoot: root,
          fs,
          acquiredAt: "2026-11-28T09:59:00Z",
          recordedAt: "2026-11-28T10:00:00Z",
        }).status,
      ).toBe("unreadable");
      expect(
        readLiveDeclaredScope({
          ref: "GH-230",
          lane: { worktreePath: gone },
          checkoutRoot: root,
          fs,
          acquiredAt: "2026-11-28T10:01:00Z",
        }).status,
      ).toBe("unreadable");
    } finally {
      removeRoot(root);
    }
  }, 30_000);

  test("a durable record with an absent worktree whose live lease does not postdate it refuses scope:unreadable with zero lease appended", () => {
    const root = makeTempRoot("gh686-unreadable-absent");
    const fixture = makeAuditStore("gh686-unreadable-absent");
    try {
      const gone = join(root, "gone-worktree");
      const liveScope = readLiveDeclaredScope({
        ref: "GH-232",
        lane: { worktreePath: gone },
        checkoutRoot: root,
        fs: nodePmNotesFileSystemFacts(),
        acquiredAt: NOW_ISO,
        recordedAt: NOW_ISO,
      });
      expect(liveScope.status).toBe("unreadable");

      seed(fixture.store, "GH-232");
      seed(fixture.store, "GH-233");
      expect(claim(fixture.store, "GH-232", { cap: 2 }).ok).toBe(true);
      const leasesBefore = leaseCount(fixture.store);
      const refused = claim(fixture.store, "GH-233", {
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
        expect(refused.detail).toContain("; scope:unreadable; ref:GH-232");
      }
      expect(leaseCount(fixture.store)).toBe(leasesBefore);
    } finally {
      removeRoot(root);
      removeRoot(fixture.root);
    }
  }, 30_000);

  test("a durable record whose contract or plan is unreadable or invalid refuses scope:unreadable with zero lease appended", () => {
    const root = makeTempRoot("gh686-unreadable-artifacts");
    const fixture = makeAuditStore("gh686-unreadable-artifacts");
    try {
      const fs = nodePmNotesFileSystemFacts();
      const contractWorktree = join(root, "contract-worktree");
      const contractFolder = join(
        contractWorktree,
        "doc",
        "changes",
        "2026-12",
        "2026-12-26--GH-234--fixture",
      );
      mkdirSync(contractFolder, { recursive: true });
      writeFileSync(
        join(contractFolder, "chg-GH-234-contract.yaml"),
        "schemaVersion: [unterminated\n",
        "utf8",
      );
      const contractScope = readLiveDeclaredScope({
        ref: "GH-234",
        lane: { worktreePath: contractWorktree },
        checkoutRoot: root,
        fs,
        acquiredAt: "2026-11-28T10:01:00Z",
        recordedAt: "2026-11-28T10:00:00Z",
      });
      expect(contractScope.status).toBe("unreadable");

      const planWorktree = join(root, "plan-worktree");
      const planFolder = join(
        planWorktree,
        "doc",
        "changes",
        "2026-12",
        "2026-12-26--GH-235--fixture",
      );
      mkdirSync(planFolder, { recursive: true });
      writeFileSync(
        join(planFolder, "chg-GH-235-plan.yaml"),
        "schemaVersion: [unterminated\n",
        "utf8",
      );
      const planScope = readLiveDeclaredScope({
        ref: "GH-235",
        lane: { worktreePath: planWorktree },
        checkoutRoot: root,
        fs,
        acquiredAt: "2026-11-28T10:01:00Z",
        recordedAt: "2026-11-28T10:00:00Z",
      });
      expect(planScope.status).toBe("unreadable");

      seed(fixture.store, "GH-234");
      seed(fixture.store, "GH-236");
      expect(claim(fixture.store, "GH-234", { cap: 2 }).ok).toBe(true);
      const leasesBefore = leaseCount(fixture.store);
      const refused = claim(fixture.store, "GH-236", {
        cap: 2,
        offsetMs: 1_000,
        declaredScope: {
          requestedScope: { files: ["src/b.ts"] },
          live: [contractScope],
        },
      });
      expect(refused.ok).toBe(false);
      if (!refused.ok) {
        expect(refused.code).toBe("queue.lease-conflict");
        expect(refused.detail).toContain("; scope:unreadable; ref:GH-234");
      }
      expect(leaseCount(fixture.store)).toBe(leasesBefore);
    } finally {
      removeRoot(root);
      removeRoot(fixture.root);
    }
  }, 30_000);

  test("a still-live provisioning lease past the wait bound refuses scope:unresolved retry-exhausted with zero lease appended", async () => {
    const root = makeTempRoot("gh686-unresolved-bound");
    try {
      for (const arm of ["no-record", "re-provisioning"] as const) {
        const fixture = makeAuditStore(`gh686-unresolved-bound-${arm}`);
        try {
          seed(fixture.store, "GH-240");
          seed(fixture.store, "GH-241");
          expect(claim(fixture.store, "GH-240", { cap: 2 }).ok).toBe(true);
          const pending =
            arm === "no-record"
              ? readLiveDeclaredScope({
                  ref: "GH-240",
                  lane: undefined,
                  checkoutRoot: process.cwd(),
                  fs: nodePmNotesFileSystemFacts(),
                })
              : readLiveDeclaredScope({
                  ref: "GH-240",
                  lane: { worktreePath: join(root, `gone-${arm}`) },
                  checkoutRoot: root,
                  fs: nodePmNotesFileSystemFacts(),
                  acquiredAt: new Date(NOW_MS + 1_000).toISOString(),
                  recordedAt: NOW_ISO,
                });
          expect(pending.status).toBe("provisioning");
          const { clock, waits, delay } = gh686ClockAndWaits(NOW_MS + 1_000);
          let resolverCalls = 0;
          const outcome = await claimDispatchLease(fixture.store, {
            ref: "GH-241",
            ttlMs: 2_000,
            nowIso: clock.nowIso,
            nowMs: clock.nowMs,
            fenceToken: `gh686-unresolved-${arm}`,
            lane: { maxConcurrentLanes: 2, minPaidBalancePerLane: 0 },
            declaredScope: { requestedScope: { files: ["src/b.ts"] }, live: [pending] },
            resolveDeclaredScopes: (refs) => {
              resolverCalls += 1;
              return refs.map((ref) => ({ ref, status: "provisioning" as const }));
            },
            delay,
          } as Parameters<typeof claimDispatchLease>[1]);
          expect(outcome.ok).toBe(false);
          if (!outcome.ok) {
            expect(outcome.code).toBe("queue.lease-conflict");
            expect(outcome.summary).toContain(
              "; scope:unresolved; ref:GH-240; cause:retry-exhausted",
            );
            expect((outcome.summary ?? "").length).toBeLessThanOrEqual(QUEUE_MAX_DETAIL_CHARS);
          }
          expect(waits).toEqual([
            { reason: "claim-fence", ms: 1_000 },
            { reason: "claim-fence", ms: 1_000 },
          ]);
          expect(resolverCalls).toBe(2);
          expect(gh585LeasesFor(fixture.store, "GH-241")).toHaveLength(0);
        } finally {
          removeRoot(fixture.root);
        }
      }
    } finally {
      removeRoot(root);
    }
  }, 30_000);

  test("a provisioning lease that becomes stale at the wait bound no longer blocks and admission re-decides to admit", async () => {
    for (const arm of ["no-record", "re-provisioning"] as const) {
      const root = makeTempRoot(`gh686-stale-${arm}`);
      const fixture = makeAuditStore(`gh686-stale-${arm}`);
      try {
        seed(fixture.store, "GH-242");
        seed(fixture.store, "GH-243");
        const leased = claimQueueLease(fixture.store, {
          ref: "GH-242",
          holder: "dispatch",
          runner: "dispatch",
          weightClass: "standard",
          nowIso: NOW_ISO,
          nowMs: NOW_MS,
          fenceToken: `gh686-stale-lease-${arm}`,
          noRenewal: true,
          ttlMs: 2_000,
          lane: { maxConcurrentLanes: 2, minPaidBalancePerLane: 0 },
        });
        expect(leased.ok).toBe(true);
        const recordedAt = new Date(NOW_MS - 60_000).toISOString();
        if (arm === "re-provisioning") {
          gh686SeedRecordedLane(fixture.store, {
            ref: "GH-242",
            sessionId: "ses-gh242",
            state: "terminal",
            worktreePath: join(root, "gone-gh242"),
            recordedAt,
          });
        }
        const pending =
          arm === "no-record"
            ? readLiveDeclaredScope({
                ref: "GH-242",
                lane: undefined,
                checkoutRoot: process.cwd(),
                fs: nodePmNotesFileSystemFacts(),
              })
            : readLiveDeclaredScope({
                ref: "GH-242",
                lane: { worktreePath: join(root, "gone-gh242") },
                checkoutRoot: root,
                fs: nodePmNotesFileSystemFacts(),
                acquiredAt: NOW_ISO,
                recordedAt,
              });
        expect(pending.status).toBe("provisioning");
        const { clock, waits, delay } = gh686ClockAndWaits(NOW_MS + 1_000);
        const outcome = await claimDispatchLease(fixture.store, {
          ref: "GH-243",
          ttlMs: 2_000,
          nowIso: clock.nowIso,
          nowMs: clock.nowMs,
          fenceToken: `gh686-stale-admit-${arm}`,
          lane: { maxConcurrentLanes: 2, minPaidBalancePerLane: 0 },
          declaredScope: { requestedScope: { files: ["src/b.ts"] }, live: [pending] },
          resolveDeclaredScopes: (refs) =>
            refs.map((ref) => ({ ref, status: "provisioning" as const })),
          delay,
        } as Parameters<typeof claimDispatchLease>[1]);
        expect(outcome.ok).toBe(true);
        expect(waits).toEqual([{ reason: "claim-fence", ms: 1_000 }]);
        expect(gh585LeasesFor(fixture.store, "GH-243")).toHaveLength(1);
      } finally {
        removeRoot(root);
        removeRoot(fixture.root);
      }
    }
  }, 30_000);

  test("a live repo-exclusive lease keeps the scope:repo-exclusive refusal with zero lease appended", () => {
    const fixture = makeAuditStore("gh686-repo-exclusive");
    try {
      seed(fixture.store, "GH-236");
      seed(fixture.store, "GH-237");
      expect(claim(fixture.store, "GH-236", { holder: "operator", lane: false }).ok).toBe(true);
      const leasesBefore = leaseCount(fixture.store);
      const refused = claim(fixture.store, "GH-237", {
        cap: 2,
        offsetMs: 1_000,
        declaredScope: {
          requestedScope: { files: ["src/b.ts"] },
          live: [{ ref: "GH-236", status: "resolved", scope: { files: ["src/a.ts"] } }],
        },
      });
      expect(refused.ok).toBe(false);
      if (!refused.ok) {
        expect(refused.code).toBe("queue.lease-conflict");
        expect(refused.detail).toContain("; scope:repo-exclusive; ref:GH-236");
      }
      expect(leaseCount(fixture.store)).toBe(leasesBefore);
    } finally {
      removeRoot(fixture.root);
    }
  }, 30_000);
});

describe("GH-686 live-scope source, precedence and resuming tolerance (PROOF-05)", () => {
  test("a re-created worktree with doc/changes resolves prep-empty, and a pathless in-checkout lane reads the invoking checkout", () => {
    const root = makeTempRoot("gh686-live-scope-sources");
    try {
      const fs = nodePmNotesFileSystemFacts();
      const worktree = join(root, "re-created-worktree");
      mkdirSync(join(worktree, "doc", "changes"), { recursive: true });
      const prepEmpty = readLiveDeclaredScope({
        ref: "GH-250",
        lane: { worktreePath: worktree },
        checkoutRoot: root,
        fs,
        acquiredAt: "2026-11-28T10:01:00Z",
        recordedAt: "2026-11-28T10:00:00Z",
      });
      expect(prepEmpty.status).toBe("resolved");
      if (prepEmpty.status === "resolved") expect(prepEmpty.scope).toEqual({});

      const checkout = join(root, "checkout");
      mkdirSync(join(checkout, "doc", "changes"), { recursive: true });
      const emptyCheckout = readLiveDeclaredScope({
        ref: "GH-250",
        lane: {},
        checkoutRoot: checkout,
        fs,
      });
      expect(emptyCheckout.status).toBe("resolved");
      if (emptyCheckout.status === "resolved") expect(emptyCheckout.scope).toEqual({});

      gh585WriteLaneArtifacts(checkout, "GH-250", ["src/a.ts"]);
      const inCheckout = readLiveDeclaredScope({
        ref: "GH-250",
        lane: {},
        checkoutRoot: checkout,
        fs,
      });
      expect(inCheckout.status).toBe("resolved");
      if (inCheckout.status === "resolved") expect(inCheckout.scope.files).toContain("src/a.ts");
    } finally {
      removeRoot(root);
    }
  }, 30_000);

  test("a pre-session dispatch.lane-worktree record supplies the live lane scope when no dispatch.lane record exists and an overlapping fresh request refuses naming the ref and shared path", async () => {
    const harness = createParityHarness({
      label: "gh686-lane-worktree-overlap",
      ref: "GH-543",
      extraRefs: ["GH-542"],
    });
    try {
      const worktree = join(harness.home, "worktrees", "GH-542");
      gh585WriteLaneArtifacts(worktree, "GH-542", ["packages/core/src/a.ts"]);
      gh686SeedLaneWorktree(harness.store, {
        ref: "GH-542",
        worktreePath: worktree,
        recordedAt: "2026-11-08T09:00:00.000Z",
      });
      gh686SeedParityLiveLease(harness, "GH-542");
      gh585WriteLaneArtifacts(harness.checkout, "GH-543", ["packages/core/src/a.ts"]);
      const run = await harness.run(["dispatch", "GH-543", "--json"]);
      const error = run.envelope?.error;
      expect(error?.code).toBe("queue.lease-conflict");
      const text = `${String(error?.summary ?? "")} ${JSON.stringify(run.envelope ?? {})}`;
      expect(text).toContain("overlap:GH-542");
      expect(text).toContain("shared:packages/core/src/a.ts");
      expect(gh585LeasesFor(harness.store, "GH-543")).toHaveLength(0);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("a pre-session dispatch.lane-worktree record supplies the live lane scope and a disjoint fresh request is admitted independent of the numeric cap", async () => {
    const harness = createParityHarness({
      label: "gh686-lane-worktree-disjoint",
      ref: "GH-543",
      extraRefs: ["GH-542"],
    });
    try {
      const worktree = join(harness.home, "worktrees", "GH-542");
      gh585WriteLaneArtifacts(worktree, "GH-542", ["packages/core/src/a.ts"]);
      gh686SeedLaneWorktree(harness.store, {
        ref: "GH-542",
        worktreePath: worktree,
        recordedAt: "2026-11-08T09:00:00.000Z",
      });
      gh686SeedParityLiveLease(harness, "GH-542");
      gh585WriteLaneArtifacts(harness.checkout, "GH-543", ["packages/core/src/b.ts"]);
      const run = await harness.run(["dispatch", "GH-543", "--json"]);
      expect(run.exit).toBe(0);
      expect(
        gh585LeasesFor(harness.store, "GH-543").some(
          (lease) => lease.operation === "acquired" || lease.operation === "taken-over",
        ),
      ).toBe(true);
      expect(harness.guarded.spawns).toBeGreaterThan(0);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("the newest dispatch.lane worktreePath wins over older lane records and any dispatch.lane-worktree record", async () => {
    const harness = createParityHarness({
      label: "gh686-lane-precedence",
      ref: "GH-543",
      extraRefs: ["GH-542"],
    });
    try {
      const older = join(harness.home, "worktrees", "GH-542-older");
      gh585WriteLaneArtifacts(older, "GH-542", ["packages/core/src/b.ts"]);
      const winner = join(harness.home, "worktrees", "GH-542-winner");
      gh585WriteLaneArtifacts(winner, "GH-542", ["packages/core/src/a.ts"]);
      const laneWorktree = join(harness.home, "worktrees", "GH-542-worktree-record");
      gh585WriteLaneArtifacts(laneWorktree, "GH-542", ["packages/core/src/b.ts"]);
      gh686SeedRecordedLane(harness.store, {
        ref: "GH-542",
        sessionId: "ses-gh542-older",
        state: "terminal",
        worktreePath: older,
        recordedAt: "2026-11-08T08:00:00.000Z",
      });
      gh686SeedRecordedLane(harness.store, {
        ref: "GH-542",
        sessionId: "ses-gh542-winner",
        state: "terminal",
        worktreePath: winner,
        recordedAt: "2026-11-08T09:00:00.000Z",
      });
      gh686SeedLaneWorktree(harness.store, {
        ref: "GH-542",
        worktreePath: laneWorktree,
        recordedAt: "2026-11-08T09:30:00.000Z",
      });
      gh686SeedParityLiveLease(harness, "GH-542");
      gh585WriteLaneArtifacts(harness.checkout, "GH-543", ["packages/core/src/a.ts"]);
      const run = await harness.run(["dispatch", "GH-543", "--json"]);
      const error = run.envelope?.error;
      expect(error?.code).toBe("queue.lease-conflict");
      const text = `${String(error?.summary ?? "")} ${JSON.stringify(run.envelope ?? {})}`;
      expect(text).toContain("overlap:GH-542");
      expect(text).toContain("shared:packages/core/src/a.ts");
      expect(gh585LeasesFor(harness.store, "GH-543")).toHaveLength(0);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("a newest pathless dispatch.lane record reads the invoking checkout even beside a dispatch.lane-worktree record", async () => {
    const harness = createParityHarness({
      label: "gh686-pathless-precedence",
      ref: "GH-543",
      extraRefs: ["GH-542"],
    });
    try {
      const laneWorktree = join(harness.home, "worktrees", "GH-542-worktree-record");
      gh585WriteLaneArtifacts(laneWorktree, "GH-542", ["packages/core/src/b.ts"]);
      gh686SeedLaneWorktree(harness.store, {
        ref: "GH-542",
        worktreePath: laneWorktree,
        recordedAt: "2026-11-08T09:30:00.000Z",
      });
      gh686SeedRecordedLane(harness.store, {
        ref: "GH-542",
        sessionId: "ses-gh542-pathless",
        state: "terminal",
        recordedAt: "2026-11-08T09:00:00.000Z",
      });
      gh585WriteLaneArtifacts(harness.checkout, "GH-542", ["packages/core/src/a.ts"]);
      gh585WriteLaneArtifacts(harness.checkout, "GH-543", ["packages/core/src/a.ts"]);
      gh686SeedParityLiveLease(harness, "GH-542");
      const run = await harness.run(["dispatch", "GH-543", "--json"]);
      const error = run.envelope?.error;
      expect(error?.code).toBe("queue.lease-conflict");
      const text = `${String(error?.summary ?? "")} ${JSON.stringify(run.envelope ?? {})}`;
      expect(text).toContain("overlap:GH-542");
      expect(text).toContain("shared:packages/core/src/a.ts");
      expect(gh585LeasesFor(harness.store, "GH-543")).toHaveLength(0);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("a recorded absent worktree whose live lease does not postdate the newest durable record fails fresh admission closed with scope:unreadable", async () => {
    const harness = createParityHarness({
      label: "gh686-recorded-absence-unreadable",
      ref: "GH-543",
      extraRefs: ["GH-542"],
    });
    try {
      const gone = join(harness.home, "worktrees", "GH-542-gone");
      gh686SeedRecordedLane(harness.store, {
        ref: "GH-542",
        sessionId: "ses-gh542-gone",
        state: "terminal",
        worktreePath: gone,
        recordedAt: "2026-11-08T10:00:00.000Z",
      });
      gh686SeedParityLiveLease(harness, "GH-542");
      gh585WriteLaneArtifacts(harness.checkout, "GH-543", ["packages/core/src/b.ts"]);
      const run = await harness.run(["dispatch", "GH-543", "--json"]);
      const error = run.envelope?.error;
      expect(error?.code).toBe("queue.lease-conflict");
      const text = `${String(error?.summary ?? "")} ${JSON.stringify(run.envelope ?? {})}`;
      expect(text).toContain("scope:unreadable; ref:GH-542");
      expect(gh585LeasesFor(harness.store, "GH-543")).toHaveLength(0);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("a newly claimed lease postdating the newest durable record re-provisions an absent worktree as provisioning, waits, and admits once the worktree is re-created", async () => {
    let recreated = false;
    let harness: ReturnType<typeof createParityHarness>;
    harness = createParityHarness({
      label: "gh686-reprovisioning-production-admit",
      ref: "GH-543",
      extraRefs: ["GH-542"],
      delay: async () => {
        if (recreated) return;
        recreated = true;
        gh585WriteLaneArtifacts(join(harness.home, "worktrees", "GH-542"), "GH-542", [
          "packages/core/src/a.ts",
        ]);
      },
    });
    try {
      const worktree = join(harness.home, "worktrees", "GH-542");
      gh686SeedRecordedLane(harness.store, {
        ref: "GH-542",
        sessionId: "ses-gh542-reprovision",
        state: "terminal",
        worktreePath: worktree,
        recordedAt: "2026-11-08T09:00:00.000Z",
      });
      gh686SeedParityLiveLease(harness, "GH-542");
      gh585WriteLaneArtifacts(harness.checkout, "GH-543", ["packages/core/src/b.ts"]);
      const run = await harness.run(["dispatch", "GH-543", "--json"]);
      expect(run.exit).toBe(0);
      expect(harness.waits.some((wait) => wait.reason === "claim-fence")).toBe(true);
      expect(
        gh585LeasesFor(harness.store, "GH-543").some(
          (lease) => lease.operation === "acquired" || lease.operation === "taken-over",
        ),
      ).toBe(true);
      expect(harness.guarded.spawns).toBeGreaterThan(0);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("a newly claimed re-provisioning lease whose re-created worktree overlaps refuses naming the overlapping ref and shared path with no lease appended", async () => {
    let recreated = false;
    let harness: ReturnType<typeof createParityHarness>;
    harness = createParityHarness({
      label: "gh686-reprovisioning-production-overlap",
      ref: "GH-543",
      extraRefs: ["GH-542"],
      delay: async () => {
        if (recreated) return;
        recreated = true;
        gh585WriteLaneArtifacts(join(harness.home, "worktrees", "GH-542"), "GH-542", [
          "packages/core/src/b.ts",
        ]);
      },
    });
    try {
      const worktree = join(harness.home, "worktrees", "GH-542");
      gh686SeedRecordedLane(harness.store, {
        ref: "GH-542",
        sessionId: "ses-gh542-reprovision-overlap",
        state: "terminal",
        worktreePath: worktree,
        recordedAt: "2026-11-08T09:00:00.000Z",
      });
      gh686SeedParityLiveLease(harness, "GH-542");
      gh585WriteLaneArtifacts(harness.checkout, "GH-543", ["packages/core/src/b.ts"]);
      const run = await harness.run(["dispatch", "GH-543", "--json"]);
      const error = run.envelope?.error;
      expect(error?.code).toBe("queue.lease-conflict");
      const text = `${String(error?.summary ?? "")} ${JSON.stringify(run.envelope ?? {})}`;
      expect(text).toContain("overlap:GH-542");
      expect(text).toContain("shared:packages/core/src/b.ts");
      expect(harness.waits.some((wait) => wait.reason === "claim-fence")).toBe(true);
      expect(gh585LeasesFor(harness.store, "GH-543")).toHaveLength(0);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("a resuming lane tolerates another live lane provisioning with no durable record", async () => {
    const harness = createParityHarness({
      label: "gh686-resume-provisioning",
      ref: "GH-543",
      extraRefs: ["GH-542"],
    });
    try {
      gh585WriteLaneArtifacts(harness.checkout, "GH-543", ["packages/core/src/b.ts"]);
      gh585SeedRecordedLane(harness.store, {
        ref: "GH-543",
        sessionId: "ses-gh543",
        state: "terminal",
      });
      gh686SeedParityLiveLease(harness, "GH-542");
      const run = await harness.run([
        "dispatch",
        "GH-543",
        "--resume-prompt",
        "continue",
        "--json",
      ]);
      expect(run.exit).toBe(0);
      const text = gh585OutputTextOf(run);
      expect(text).not.toContain("scope:unreadable");
      expect(text).not.toContain("scope:unresolved");
      expect(text).not.toContain("queue.lease-conflict");
      expect(
        gh585LeasesFor(harness.store, "GH-543").some(
          (lease) => lease.operation === "acquired" || lease.operation === "taken-over",
        ),
      ).toBe(true);
      expect(harness.guarded.resumes).toBeGreaterThan(0);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("a resuming lane tolerates another live lane whose durable record is genuinely unreadable", async () => {
    const harness = createParityHarness({
      label: "gh686-resume-unreadable",
      ref: "GH-543",
      extraRefs: ["GH-542"],
    });
    try {
      gh585WriteLaneArtifacts(harness.checkout, "GH-543", ["packages/core/src/b.ts"]);
      gh585SeedRecordedLane(harness.store, {
        ref: "GH-543",
        sessionId: "ses-gh543",
        state: "terminal",
      });
      gh686SeedRecordedLane(harness.store, {
        ref: "GH-542",
        sessionId: "ses-gh542-gone",
        state: "terminal",
        worktreePath: join(harness.home, "worktrees", "GH-542-gone"),
        recordedAt: "2026-11-08T10:00:00.000Z",
      });
      gh686SeedParityLiveLease(harness, "GH-542");
      const run = await harness.run([
        "dispatch",
        "GH-543",
        "--resume-prompt",
        "continue",
        "--json",
      ]);
      expect(run.exit).toBe(0);
      const text = gh585OutputTextOf(run);
      expect(text).not.toContain("scope:unreadable");
      expect(text).not.toContain("scope:unresolved");
      expect(text).not.toContain("queue.lease-conflict");
      expect(
        gh585LeasesFor(harness.store, "GH-543").some(
          (lease) => lease.operation === "acquired" || lease.operation === "taken-over",
        ),
      ).toBe(true);
      expect(harness.guarded.resumes).toBeGreaterThan(0);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("a resuming lane beside a provisioning lane keeps its own requesting-record refusal with no lease appended", async () => {
    const harness = createParityHarness({
      label: "gh686-resume-own-unreadable",
      ref: "GH-543",
      extraRefs: ["GH-542"],
    });
    try {
      gh585SeedRecordedLane(harness.store, {
        ref: "GH-543",
        sessionId: "ses-gh543",
        state: "terminal",
      });
      gh686SeedParityLiveLease(harness, "GH-542");
      const folder = join(
        harness.checkout,
        "doc",
        "changes",
        "2026-12",
        "2026-12-19--GH-543--fixture",
      );
      mkdirSync(folder, { recursive: true });
      writeFileSync(
        join(folder, "chg-GH-543-contract.yaml"),
        "schemaVersion: [unterminated\n",
        "utf8",
      );
      const run = await harness.run([
        "dispatch",
        "GH-543",
        "--resume-prompt",
        "continue",
        "--json",
      ]);
      const error = run.envelope?.error;
      expect(error?.code).toBe("queue.lease-conflict");
      const text = JSON.stringify(run.envelope ?? {});
      expect(text).toContain("ref:GH-543");
      expect(gh585LeasesFor(harness.store, "GH-543")).toHaveLength(0);
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* GH-686 RFIND-09 / RFIND-19 — a failed or torn durable lane-ledger read     */
/* fails a fresh dispatch closed instead of resolving provisioning pending,   */
/* while a decisive dispatch.lane record stays decisive for fresh and resume. */
/* ------------------------------------------------------------------------- */

const gh686SeedMalformedLaneWorktree = (store: StateStorePort, ref: string): void => {
  gh585AppendRaw(
    store,
    `gh686-seed-malformed-worktree-${ref}`,
    "queue.entry",
    `${DISPATCH_LANE_WORKTREE_KEY_PREFIX}${ref}`,
    { schema: "delivery.queue.entry.v1", ref },
  );
};

describe("GH-686 torn durable ledger fresh-dispatch fail-closed (PROOF-01)", () => {
  test("a readable empty durable ledger resolves provisioning pending, waits through claim-fence and admits once the lane worktree record appears", async () => {
    let seeded = false;
    let harness: ReturnType<typeof createParityHarness>;
    harness = createParityHarness({
      label: "gh686-torn-control-provisioning",
      ref: "GH-543",
      extraRefs: ["GH-542"],
      delay: async () => {
        if (seeded) return;
        seeded = true;
        const worktree = join(harness.home, "worktrees", "GH-542");
        gh585WriteLaneArtifacts(worktree, "GH-542", ["packages/core/src/a.ts"]);
        gh686SeedLaneWorktree(harness.store, {
          ref: "GH-542",
          worktreePath: worktree,
          recordedAt: "2026-11-08T09:30:00.000Z",
        });
      },
    });
    try {
      gh686SeedParityLiveLease(harness, "GH-542");
      gh585WriteLaneArtifacts(harness.checkout, "GH-543", ["packages/core/src/b.ts"]);
      const run = await harness.run(["dispatch", "GH-543", "--json"]);
      expect(run.exit).toBe(0);
      const text = gh585OutputTextOf(run);
      expect(text).not.toContain("scope:unreadable");
      expect(text).not.toContain("scope:unresolved");
      expect(harness.waits.filter((wait) => wait.reason === "claim-fence").length).toBeGreaterThan(
        0,
      );
      expect(
        gh585LeasesFor(harness.store, "GH-543").some(
          (lease) => lease.operation === "acquired" || lease.operation === "taken-over",
        ),
      ).toBe(true);
      expect(harness.guarded.spawns).toBeGreaterThan(0);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  const tornCases = [
    { label: "lanes", prefix: "dispatch.lanes:", siblingWorktree: false },
    { label: "lanes-sibling-worktree", prefix: "dispatch.lanes:", siblingWorktree: true },
    { label: "worktrees", prefix: "dispatch.lane-worktrees:", siblingWorktree: false },
  ] as const;

  for (const torn of tornCases) {
    test(`a torn ${torn.label} ledger fails a fresh dispatch closed with scope:unreadable and zero claim-fence waits`, async () => {
      const harness = createParityHarness({
        label: `gh686-torn-${torn.label}`,
        ref: "GH-543",
        extraRefs: ["GH-542"],
        storeWrap: (opened: StateStorePort): StateStorePort =>
          ({
            ...opened,
            readRecords: (prefix?: string) => {
              if (prefix?.startsWith(torn.prefix)) {
                return gh585StateFailureRead("state.store.torn");
              }
              return opened.readRecords(prefix);
            },
          }) as StateStorePort,
      });
      try {
        if (torn.siblingWorktree) {
          const worktree = join(harness.home, "worktrees", "GH-542");
          gh585WriteLaneArtifacts(worktree, "GH-542", ["packages/core/src/a.ts"]);
          gh686SeedLaneWorktree(harness.store, {
            ref: "GH-542",
            worktreePath: worktree,
            recordedAt: "2026-11-08T09:30:00.000Z",
          });
        }
        gh686SeedParityLiveLease(harness, "GH-542");
        gh585WriteLaneArtifacts(harness.checkout, "GH-543", ["packages/core/src/b.ts"]);
        const run = await harness.run(["dispatch", "GH-543", "--json"]);
        const error = run.envelope?.error;
        expect(error?.code).toBe("queue.lease-conflict");
        const text = gh585OutputTextOf(run);
        expect(text).toContain("scope:unreadable; ref:GH-542");
        expect(text).not.toContain("scope:unresolved");
        expect(text).not.toContain("retry-exhausted");
        expect(harness.waits.filter((wait) => wait.reason === "claim-fence")).toHaveLength(0);
        expect(gh585LeasesFor(harness.store, "GH-543")).toHaveLength(0);
      } finally {
        harness.dispose();
      }
    }, 30_000);
  }

  test("a malformed dispatch.lane-worktrees record beside a sibling with no durable record fails a fresh dispatch closed with scope:unreadable and zero claim-fence waits", async () => {
    const harness = createParityHarness({
      label: "gh686-malformed-worktrees-fresh-closed",
      ref: "GH-543",
      extraRefs: ["GH-542"],
    });
    try {
      gh686SeedMalformedLaneWorktree(harness.store, "GH-544");
      gh686SeedParityLiveLease(harness, "GH-542");
      gh585WriteLaneArtifacts(harness.checkout, "GH-543", ["packages/core/src/b.ts"]);
      const run = await harness.run(["dispatch", "GH-543", "--json"]);
      const error = run.envelope?.error;
      expect(error?.code).toBe("queue.lease-conflict");
      const text = gh585OutputTextOf(run);
      expect(text).toContain("scope:unreadable; ref:GH-542");
      expect(text).not.toContain("scope:unresolved");
      expect(text).not.toContain("retry-exhausted");
      expect(harness.waits.filter((wait) => wait.reason === "claim-fence")).toHaveLength(0);
      expect(gh585LeasesFor(harness.store, "GH-543")).toHaveLength(0);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("a malformed dispatch.lane-worktrees record does not override a decisive dispatch.lane record: a fresh disjoint dispatch is admitted", async () => {
    const harness = createParityHarness({
      label: "gh686-malformed-worktrees-fresh-lane-record",
      ref: "GH-543",
      extraRefs: ["GH-542"],
    });
    try {
      const worktree = join(harness.home, "worktrees", "GH-542");
      gh585WriteLaneArtifacts(worktree, "GH-542", ["packages/core/src/a.ts"]);
      gh686SeedRecordedLane(harness.store, {
        ref: "GH-542",
        sessionId: "ses-gh542",
        state: "terminal",
        worktreePath: worktree,
        recordedAt: "2026-11-08T09:00:00.000Z",
      });
      gh686SeedMalformedLaneWorktree(harness.store, "GH-544");
      gh686SeedParityLiveLease(harness, "GH-542");
      gh585WriteLaneArtifacts(harness.checkout, "GH-543", ["packages/core/src/b.ts"]);
      const run = await harness.run(["dispatch", "GH-543", "--json"]);
      expect(run.exit).toBe(0);
      const text = gh585OutputTextOf(run);
      expect(text).not.toContain("scope:unreadable");
      expect(text).not.toContain("queue.lease-conflict");
      expect(
        gh585LeasesFor(harness.store, "GH-543").some(
          (lease) => lease.operation === "acquired" || lease.operation === "taken-over",
        ),
      ).toBe(true);
      expect(harness.guarded.spawns).toBeGreaterThan(0);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("a malformed dispatch.lane-worktrees record does not admit a resuming lane past a live overlapping dispatch.lane-recorded sibling", async () => {
    const harness = createParityHarness({
      label: "gh686-malformed-worktrees-resume-overlap",
      ref: "GH-543",
      extraRefs: ["GH-542"],
    });
    try {
      const worktree = join(harness.home, "worktrees", "GH-542");
      gh585WriteLaneArtifacts(worktree, "GH-542", ["packages/core/src/b.ts"]);
      gh686SeedRecordedLane(harness.store, {
        ref: "GH-542",
        sessionId: "ses-gh542",
        state: "terminal",
        worktreePath: worktree,
        recordedAt: "2026-11-08T09:00:00.000Z",
      });
      gh686SeedMalformedLaneWorktree(harness.store, "GH-544");
      gh686SeedParityLiveLease(harness, "GH-542");
      gh585WriteLaneArtifacts(harness.checkout, "GH-543", ["packages/core/src/b.ts"]);
      gh585SeedRecordedLane(harness.store, {
        ref: "GH-543",
        sessionId: "ses-gh543",
        state: "terminal",
      });
      const run = await harness.run([
        "dispatch",
        "GH-543",
        "--resume-prompt",
        "continue",
        "--json",
      ]);
      expect(run.exit).not.toBe(0);
      const error = run.envelope?.error;
      expect(error?.code).toBe("queue.lease-conflict");
      const text = `${String(error?.summary ?? "")} ${JSON.stringify(run.envelope ?? {})}`;
      expect(text).toContain("overlap:GH-542");
      expect(text).toContain("shared:packages/core/src/b.ts");
      expect(text).not.toContain("scope:unreadable");
      expect(gh585LeasesFor(harness.store, "GH-543")).toHaveLength(0);
      expect(harness.guarded.resumes).toBe(0);
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

describe("GH-439 repository-filtered admission and hard/soft lock classes (AC-04, AC-05)", () => {
  const OTHER_REPO = "github.com/acme/other";
  const compiledScope = (
    ref: string,
    repository: string,
    path: string,
    lockClass: "hard" | "soft",
  ): CompiledContractScope => ({
    ref,
    repository,
    paths: [{ path, access: "write", edit: "modify", lockClass }],
  });

  const seedInRepository = (store: Store, ref: string, repository: string): void => {
    const seeded = declareQueueEntry(store, {
      ref,
      repository,
      repositoryRoot: "/work/other",
      priority: 1,
      recordedAt: NOW_ISO,
      fenceToken: `seed-${ref}`,
    });
    expect(seeded.ok).toBe(true);
  };

  test("a live lane in another repository holding a hard lock on an identical relative path does not refuse the claim", () => {
    const fixture = makeAuditStore("gh439-other-repo-admit");
    const path = "packages/core/src/shared.ts";
    seedInRepository(fixture.store, "GH-500", OTHER_REPO);
    seed(fixture.store, "GH-501");
    expect(claim(fixture.store, "GH-500", { cap: 2 }).ok).toBe(true);
    const leasesBefore = leaseCount(fixture.store);

    const admitted = claim(fixture.store, "GH-501", {
      cap: 1,
      offsetMs: 1_000,
      declaredScope: {
        requestedScope: { files: [path] },
        requestedRepository: REPO,
        requestedCompiled: compiledScope("GH-501", REPO, path, "hard"),
        live: [
          {
            ref: "GH-500",
            status: "resolved",
            scope: { files: [path] },
            repository: OTHER_REPO,
            compiled: compiledScope("GH-500", OTHER_REPO, path, "hard"),
          },
        ],
      },
    });
    expect(admitted.ok).toBe(true);
    expect(leaseCount(fixture.store)).toBe(leasesBefore + 1);
  }, 30_000);

  test("a same-repository live lane holding a hard lock refuses queue.lease-conflict naming refs and shared paths with zero lease appended", () => {
    const fixture = makeAuditStore("gh439-same-repo-hard-refuse");
    const path = "packages/core/src/shared.ts";
    seed(fixture.store, "GH-510");
    seed(fixture.store, "GH-511");
    expect(claim(fixture.store, "GH-510", { cap: 2 }).ok).toBe(true);
    const leasesBefore = leaseCount(fixture.store);

    const refused = claim(fixture.store, "GH-511", {
      cap: 2,
      offsetMs: 1_000,
      declaredScope: {
        requestedScope: { files: [path] },
        requestedRepository: REPO,
        requestedCompiled: compiledScope("GH-511", REPO, path, "hard"),
        live: [
          {
            ref: "GH-510",
            status: "resolved",
            scope: { files: [path] },
            repository: REPO,
            compiled: compiledScope("GH-510", REPO, path, "hard"),
          },
        ],
      },
    });
    expect(refused.ok).toBe(false);
    if (refused.ok) return;
    expect(refused.code).toBe("queue.lease-conflict");
    expect(refused.detail).toContain("GH-510");
    expect(refused.detail).toContain(path);
    expect(leaseCount(fixture.store)).toBe(leasesBefore);
  }, 30_000);

  test("a soft-locked overlap admits the lane and reports the soft overlap", async () => {
    const fixture = makeAuditStore("gh439-soft-admit");
    const path = "packages/cli/src/production.ts";
    seed(fixture.store, "GH-520");
    seed(fixture.store, "GH-521");
    expect(claim(fixture.store, "GH-520", { cap: 2 }).ok).toBe(true);

    const request = {
      ref: "GH-521",
      nowIso: () => new Date(NOW_MS + 1_000).toISOString(),
      nowMs: () => NOW_MS + 1_000,
      fenceToken: "claim-dispatch-GH-521",
      lane: { maxConcurrentLanes: 2, minPaidBalancePerLane: 0 },
      declaredScope: {
        requestedScope: { files: [path] },
        requestedRepository: REPO,
        requestedCompiled: compiledScope("GH-521", REPO, path, "soft"),
        live: [
          {
            ref: "GH-520",
            status: "resolved" as const,
            scope: { files: [path] },
            repository: REPO,
            compiled: compiledScope("GH-520", REPO, path, "soft"),
          },
        ],
      } satisfies DeclaredScopeInput,
    };
    const admitted = await claimDispatchLease(
      fixture.store,
      request as Parameters<typeof claimDispatchLease>[1],
    );
    expect(admitted.ok).toBe(true);
    if (!admitted.ok) return;
    expect(admitted.softOverlaps?.map((entry) => entry.ref)).toEqual(["GH-520"]);
    expect(admitted.softOverlaps?.[0]?.paths).toEqual([path]);
    expect(admitted.softOverlaps?.[0]?.conflict.verdict).toBe("parallel");
    expect(admitted.softOverlaps?.[0]?.conflict.conflictClass).toBe("write-overlap");
    expect(admitted.softOverlaps?.[0]?.conflict.lockClass).toBe("soft");
    expect(admitted.softOverlaps?.[0]?.conflict.reason).toBe("soft-overlap");
    expect(leaseCount(fixture.store)).toBe(2);
  }, 30_000);

  test("a hard lock escalated by the requesting contract refuses even though the table class is soft", () => {
    const fixture = makeAuditStore("gh439-escalation-refuse");
    const path = "packages/cli/src/production.ts";
    seed(fixture.store, "GH-530");
    seed(fixture.store, "GH-531");
    expect(claim(fixture.store, "GH-530", { cap: 2 }).ok).toBe(true);
    const leasesBefore = leaseCount(fixture.store);

    const refused = claim(fixture.store, "GH-531", {
      cap: 2,
      offsetMs: 1_000,
      declaredScope: {
        requestedScope: { files: [path] },
        requestedRepository: REPO,
        requestedCompiled: compiledScope("GH-531", REPO, path, "hard"),
        live: [
          {
            ref: "GH-530",
            status: "resolved",
            scope: { files: [path] },
            repository: REPO,
            compiled: compiledScope("GH-530", REPO, path, "soft"),
          },
        ],
      },
    });
    expect(refused.ok).toBe(false);
    if (refused.ok) return;
    expect(refused.code).toBe("queue.lease-conflict");
    expect(refused.detail).toContain("GH-530");
    expect(refused.detail).toContain(path);
    expect(leaseCount(fixture.store)).toBe(leasesBefore);
  }, 30_000);

  test("a hard glob covering the requester's concrete path refuses even when both share a soft exact path", () => {
    const fixture = makeAuditStore("gh439-mixed-glob-hard-refuse");
    const softPath = "packages/cli/src/production.ts";
    const globPath = "packages/core/src/domain/**";
    const concretePath = "packages/core/src/domain/contract-write.ts";
    seed(fixture.store, "GH-540");
    seed(fixture.store, "GH-541");
    expect(claim(fixture.store, "GH-540", { cap: 2 }).ok).toBe(true);
    const leasesBefore = leaseCount(fixture.store);

    const refused = claim(fixture.store, "GH-541", {
      cap: 2,
      offsetMs: 1_000,
      declaredScope: {
        requestedScope: { files: [softPath, concretePath] },
        requestedRepository: REPO,
        requestedCompiled: {
          ref: "GH-541",
          repository: REPO,
          paths: [
            { path: softPath, access: "write", edit: "modify", lockClass: "soft" },
            { path: concretePath, access: "write", edit: "modify", lockClass: "hard" },
          ],
        },
        live: [
          {
            ref: "GH-540",
            status: "resolved",
            scope: { files: [softPath], packages: [globPath] },
            repository: REPO,
            compiled: {
              ref: "GH-540",
              repository: REPO,
              paths: [
                { path: softPath, access: "write", edit: "modify", lockClass: "soft" },
                { path: globPath, access: "write", edit: "modify", lockClass: "hard" },
              ],
            },
          },
        ],
      },
    });
    expect(refused.ok).toBe(false);
    if (refused.ok) return;
    expect(refused.code).toBe("queue.lease-conflict");
    expect(refused.detail).toContain("GH-540");
    expect(refused.detail).toContain(concretePath);
    expect(leaseCount(fixture.store)).toBe(leasesBefore);
  }, 30_000);

  test("a soft glob overlap admits and reports the covered path", async () => {
    const fixture = makeAuditStore("gh439-soft-glob-admit");
    const softExact = "packages/cli/src/production.ts";
    const softGlob = "shared/**";
    const coveredPath = "shared/notes.md";
    seed(fixture.store, "GH-550");
    seed(fixture.store, "GH-551");
    expect(claim(fixture.store, "GH-550", { cap: 2 }).ok).toBe(true);

    const request = {
      ref: "GH-551",
      nowIso: () => new Date(NOW_MS + 1_000).toISOString(),
      nowMs: () => NOW_MS + 1_000,
      fenceToken: "claim-dispatch-GH-551",
      lane: { maxConcurrentLanes: 2, minPaidBalancePerLane: 0 },
      declaredScope: {
        requestedScope: { files: [softExact, coveredPath] },
        requestedRepository: REPO,
        requestedCompiled: {
          ref: "GH-551",
          repository: REPO,
          paths: [softExact, coveredPath].map((path) => ({
            path,
            access: "write" as const,
            edit: "modify" as const,
            lockClass: "soft" as const,
          })),
        },
        live: [
          {
            ref: "GH-550",
            status: "resolved" as const,
            scope: { files: [softExact], packages: [softGlob] },
            repository: REPO,
            compiled: {
              ref: "GH-550",
              repository: REPO,
              paths: [softExact, softGlob].map((path) => ({
                path,
                access: "write" as const,
                edit: "modify" as const,
                lockClass: "soft" as const,
              })),
            },
          },
        ],
      } satisfies DeclaredScopeInput,
    };
    const admitted = await claimDispatchLease(
      fixture.store,
      request as Parameters<typeof claimDispatchLease>[1],
    );
    expect(admitted.ok).toBe(true);
    if (!admitted.ok) return;
    expect(admitted.softOverlaps?.[0]?.ref).toBe("GH-550");
    expect(admitted.softOverlaps?.[0]?.paths).toEqual([softExact, coveredPath]);
    expect(leaseCount(fixture.store)).toBe(2);
  }, 30_000);

  test("edge live declared-scope read carries compiled effective lock classes and the lane repository", () => {
    const target = createWriteHarness({ contract: CONTRACT_V1 });
    try {
      const liveScope = readLiveDeclaredScope({
        ref: CHANGE_REF,
        lane: { worktreePath: target.root },
        checkoutRoot: target.root,
        fs: nodePmNotesFileSystemFacts(),
        lockClasses: {
          schemaVersion: "delivery.lock-classes.v1",
          hard: [],
          soft: ["packages/core/src/**"],
        },
        repository: REPO,
      });
      expect(liveScope.status).toBe("resolved");
      if (liveScope.status !== "resolved") return;
      expect(liveScope.repository).toBe(REPO);
      expect(liveScope.compiled?.repository).toBe(REPO);
      expect(liveScope.compiled?.paths).toContainEqual({
        path: "packages/core/src/index.ts",
        access: "write",
        edit: "modify",
        lockClass: "soft",
      });
    } finally {
      target.dispose();
    }
  }, 30_000);
});
