/**
 * GH-412 TC-LANEBUDGET-001/002/003/005 — the declared budget: a positive floor
 * with an absent or insufficient balance fails closed; the boundary is exactly
 * `floor x (live + 1)`; a zero floor always funds; and nothing reads `spend`.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  claimQueueLease,
  declareQueueEntry,
} from "../../packages/core/src/app/index";
import { makeAuditStore } from "../fixtures/state/harness";

const ROOT = process.cwd();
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
  options: {
    readonly floor: number;
    readonly balance?: number;
    readonly cap?: number;
    readonly offsetMs?: number;
  },
) =>
  claimQueueLease(store, {
    ref,
    holder: "dispatch",
    runner: "dispatch",
    weightClass: "standard",
    nowIso: new Date(NOW_MS + (options.offsetMs ?? 0)).toISOString(),
    nowMs: NOW_MS + (options.offsetMs ?? 0),
    fenceToken: `claim-${ref}`,
    noRenewal: true,
    lane: {
      maxConcurrentLanes: options.cap ?? 2,
      minPaidBalancePerLane: options.floor,
      ...(options.balance === undefined ? {} : { paidBalance: options.balance }),
    },
  });

describe("TC-LANEBUDGET-001 a positive floor with no declared balance fails closed", () => {
  test("the refusal names the floor, the required total, and the absence", () => {
    const fixture = makeAuditStore("gh412-budget-absent");
    seed(fixture.store, "GH-100");
    seed(fixture.store, "GH-101");
    expect(claim(fixture.store, "GH-100", { floor: 5, balance: 100 }).ok).toBe(true);
    const refused = claim(fixture.store, "GH-101", { floor: 5, offsetMs: 1_000 });
    expect(refused.ok).toBe(false);
    if (refused.ok || refused.code !== "queue.budget-unmet") {
      throw new Error("expected queue.budget-unmet");
    }
    expect(refused.detail).toContain("floor:5");
    expect(refused.detail).toContain("required:10");
    expect(refused.detail).toContain("balance:absent");
    expect(refused.detail).not.toContain("balance:0");
    const before = fixture.store.readRecords();
    expect(before.ok).toBe(true);
  });
});

describe("TC-LANEBUDGET-002 the floor arithmetic boundary", () => {
  test("below the total is refused, at the total is admitted", () => {
    const below = makeAuditStore("gh412-budget-below");
    seed(below.store, "GH-100");
    seed(below.store, "GH-101");
    expect(claim(below.store, "GH-100", { floor: 5, balance: 100 }).ok).toBe(true);
    const refused = claim(below.store, "GH-101", {
      floor: 5,
      balance: 9,
      offsetMs: 1_000,
    });
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.code).toBe("queue.budget-unmet");

    const at = makeAuditStore("gh412-budget-at");
    seed(at.store, "GH-100");
    seed(at.store, "GH-101");
    expect(claim(at.store, "GH-100", { floor: 5, balance: 100 }).ok).toBe(true);
    const admitted = claim(at.store, "GH-101", {
      floor: 5,
      balance: 10,
      offsetMs: 1_000,
    });
    expect(admitted.ok).toBe(true);
  });

  test("the rule applies from the first lane of an empty repository", () => {
    const refusedFixture = makeAuditStore("gh412-budget-first-refused");
    seed(refusedFixture.store, "GH-100");
    const refused = claim(refusedFixture.store, "GH-100", { floor: 5, balance: 4 });
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.code).toBe("queue.budget-unmet");
      if (refused.code === "queue.budget-unmet") expect(refused.detail).toContain("required:5");
    }

    const admittedFixture = makeAuditStore("gh412-budget-first-admitted");
    seed(admittedFixture.store, "GH-100");
    const admitted = claim(admittedFixture.store, "GH-100", { floor: 5, balance: 5 });
    expect(admitted.ok).toBe(true);
  });
});

describe("TC-LANEBUDGET-003 a zero floor always funds the lane", () => {
  test("floor 0 admits with no declared balance", () => {
    const fixture = makeAuditStore("gh412-budget-zero");
    seed(fixture.store, "GH-100");
    expect(claim(fixture.store, "GH-100", { floor: 0 }).ok).toBe(true);
  });
});

describe("TC-LANEBUDGET-005 nothing reads spend on the admission path", () => {
  test("the admission modules import no spend read", () => {
    for (const relative of [
      "packages/core/src/app/queue.ts",
      "packages/core/src/domain/queue-lease.ts",
    ]) {
      const source = readFileSync(join(ROOT, relative), "utf8");
      expect(source).not.toContain("readSpend");
      expect(source).not.toContain("spend/");
      expect(source).not.toContain("spend-report");
    }
  });
});
