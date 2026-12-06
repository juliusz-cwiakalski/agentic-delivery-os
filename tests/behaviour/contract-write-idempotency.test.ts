/**
 * TC-WRITE-003 — a replay returns the recorded result with one revision and one
 * event (AC-F7-3, AC-G1-8, NFR-2, DM-3).
 */
import { afterEach, describe, expect, test } from "bun:test";
import {
  CONTRACT_V1,
  createHarness,
  type Harness,
  storedContract,
  write,
} from "../fixtures/contract/write/harness";

let harness: Harness | undefined;
afterEach(() => {
  harness?.dispose();
  harness = undefined;
});

describe("TC-WRITE-003 a replay returns the recorded result with one revision and one event", () => {
  test("a replay returns the recorded result with one revision and one event", async () => {
    const target = createHarness({ contract: CONTRACT_V1 });
    harness = target;

    const first = await write(target, {
      idempotencyKey: "idem-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      form: { item: { type: "example", statement: "the replay criterion" } },
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.report.revisionAfter).toBe(2);
    expect(first.report.replayed).toBe(false);
    const hashAfterWrite = target.hash(`${target.folder}/chg-GH-901-contract.yaml`);
    const eventsAfterWrite = target
      .events()
      .filter((event) => event.kind === "contract.written").length;
    expect(eventsAfterWrite).toBe(1);
    const commitsAfterWrite = target.commits.length;
    // T-3: the event names the identifiers NEW to the history and never the one
    // its own allocation carries; the seeded contract's identifiers have no
    // earlier event, so they are all new here.
    const appliedEvent = target.events().find((event) => event.kind === "contract.written");
    expect(appliedEvent?.payload.allocations).toEqual([{ prefix: "AC", id: "AC-03" }]);
    expect(appliedEvent?.payload.storedIds).toEqual(["AC-01", "AC-02", "VFACT-01", "PH-01"]);

    const replay = await write(target, {
      idempotencyKey: "idem-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      form: { item: { type: "example", statement: "the replay criterion" } },
    });
    expect(replay.ok).toBe(true);
    if (!replay.ok) return;
    expect(replay.report.replayed).toBe(true);
    expect(replay.report.revisionAfter).toBe(2);
    expect(replay.report.commitSha).toBeUndefined();
    // T-3: the replay returns the allocation the applied event carries, so the
    // narrowed delta changes no replay outcome.
    expect(replay.report.allocations).toEqual([{ prefix: "AC", id: "AC-03" }]);
    expect(target.hash(`${target.folder}/chg-GH-901-contract.yaml`)).toBe(hashAfterWrite);
    expect(target.events().filter((event) => event.kind === "contract.written")).toHaveLength(
      eventsAfterWrite,
    );
    expect(target.commits).toHaveLength(commitsAfterWrite);

    // A different key is a real write, distinguishable in the report.
    const fresh = await write(target, {
      idempotencyKey: "idem-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
      form: { item: { type: "example", statement: "the replay criterion" } },
    });
    expect(fresh.ok).toBe(true);
    if (!fresh.ok) return;
    expect(fresh.report.replayed).toBe(false);
    expect(fresh.report.revisionAfter).toBe(3);
    expect(target.events().filter((event) => event.kind === "contract.written")).toHaveLength(2);
    expect(target.commits).toHaveLength(commitsAfterWrite + 1);
  });

  test("a key that ever applied is not a receipt (F-6) and a reordered form replays its allocation (F-10)", async () => {
    const target = createHarness({ contract: CONTRACT_V1 });
    harness = target;

    // F-6: confirm, remove and re-confirm of one flag. The re-confirm carries the
    // first key again, but the latest applied classification is the removal, so
    // the re-confirm applies instead of replaying a stale receipt.
    const confirmKey = "idem-cccccccccccccccccccccccccccccccc";
    const first = await write(target, {
      verb: "classify",
      role: "pm",
      confirm: ["contract"],
      idempotencyKey: confirmKey,
    });
    expect(first.ok).toBe(true);
    const removed = await write(target, {
      verb: "classify",
      role: "pm",
      remove: ["contract"],
      reason: "VFACT-01",
      idempotencyKey: "idem-dddddddddddddddddddddddddddddddd",
    });
    expect(removed.ok).toBe(true);
    expect(storedContract(target).flags.active).not.toContain("contract");
    const reconfirmed = await write(target, {
      verb: "classify",
      role: "pm",
      confirm: ["contract"],
      idempotencyKey: confirmKey,
    });
    expect(reconfirmed.ok).toBe(true);
    if (reconfirmed.ok) expect(reconfirmed.report.replayed).toBe(false);
    expect(storedContract(target).flags.active).toContain("contract");

    // F-10: the replay compares canonically, so a form whose key order differs
    // from the canonical emission still recovers the identifier it minted.
    const addKey = "idem-eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee";
    const firstAdd = await write(target, {
      verb: "add",
      idempotencyKey: addKey,
      form: { item: { type: "example", statement: "the reordered replay" } },
    });
    expect(firstAdd.ok).toBe(true);
    const replay = await write(target, {
      verb: "add",
      idempotencyKey: addKey,
      form: { item: { statement: "the reordered replay", type: "example" } },
    });
    expect(replay.ok).toBe(true);
    if (!replay.ok) return;
    expect(replay.report.replayed).toBe(true);
    expect(replay.report.allocations).toEqual([{ prefix: "AC", id: "AC-03" }]);
  });

  test("a retried write after a later write replays with its first allocation (N-3)", async () => {
    const target = createHarness({ contract: CONTRACT_V1 });
    harness = target;

    const earlierKey = "idem-ffffffffffffffffffffffffffffffff";
    const earlier = await write(target, {
      idempotencyKey: earlierKey,
      form: { item: { type: "example", statement: "the earlier write" } },
    });
    expect(earlier.ok).toBe(true);
    if (!earlier.ok) return;
    const earlierAllocation = earlier.report.allocations;
    expect(earlierAllocation).toEqual([{ prefix: "AC", id: "AC-03" }]);
    const eventsAfterEarlier = target.events().filter((event) => event.kind === "contract.written");

    // A later write of the same kind lands in between.
    const later = await write(target, {
      idempotencyKey: "idem-99999999999999999999999999999999",
      form: { item: { type: "example", statement: "the later write" } },
    });
    expect(later.ok).toBe(true);
    if (!later.ok) return;
    expect(later.report.revisionAfter).toBe(3);
    const commitsBeforeRetry = target.commits.length;
    const revisionBeforeRetry = later.report.revisionAfter;

    // The SAME earlier command retried after the later write is a replay: one
    // revision, one event per write, and the first allocation.
    const retried = await write(target, {
      idempotencyKey: earlierKey,
      form: { item: { type: "example", statement: "the earlier write" } },
    });
    expect(retried.ok).toBe(true);
    if (!retried.ok) return;
    expect(retried.report.replayed).toBe(true);
    expect(retried.report.revisionAfter).toBe(revisionBeforeRetry);
    expect(retried.report.allocations).toEqual(earlierAllocation);
    expect(target.events().filter((event) => event.kind === "contract.written")).toHaveLength(
      eventsAfterEarlier.length + 1,
    );
    expect(target.commits).toHaveLength(commitsBeforeRetry);
  });

  test("a replayed phase with a step returns the applied event's allocations (F-10)", async () => {
    const target = createHarness({ contract: CONTRACT_V1 });
    harness = target;

    const key = "idem-88888888888888888888888888888888";
    const phaseForm = {
      item: {
        title: "Add the second phase",
        goal: "the second phase lands",
        criteria: ["AC-01"],
        paths: ["packages/core/src/index.ts"],
        dependsOn: [],
        verify: [],
        steps: [
          {
            action: "Write the second file",
            verify: [{ argv: ["bun", "test"], cwd: ".", origin: "author" }],
          },
        ],
        handover: { required: false, nextInputs: [] },
      },
    };
    const first = await write(target, {
      verb: "add",
      section: "work",
      idempotencyKey: key,
      form: phaseForm,
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.report.allocations.length).toBeGreaterThan(0);
    const applied = first.report.allocations;

    const replay = await write(target, {
      verb: "add",
      section: "work",
      idempotencyKey: key,
      form: phaseForm,
    });
    expect(replay.ok).toBe(true);
    if (!replay.ok) return;
    expect(replay.report.replayed).toBe(true);
    expect(replay.report.allocations).toEqual(applied);
  });
});

describe("TC-WRITE-003 a stale retry of a revise and of an alias-carrying write keeps its result (R-1, R-7)", () => {
  test("the revise replays with no allocation and the alias write with its mapping", async () => {
    const target = createHarness({ contract: CONTRACT_V1 });
    harness = target;

    const aliasKey = "idem-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    const aliasFirst = await write(target, {
      idempotencyKey: aliasKey,
      form: { item: { alias: "sync", type: "example", statement: "the alias write" } },
    });
    expect(aliasFirst.ok).toBe(true);
    if (!aliasFirst.ok) return;
    expect(aliasFirst.report.aliases).toEqual({ sync: "AC-03" });

    const reviseKey = "idem-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
    const reviseFirst = await write(target, {
      verb: "revise",
      section: "criteria",
      itemId: "AC-01",
      reason: "tighten the first criterion",
      idempotencyKey: reviseKey,
      form: { item: { type: "example", statement: "the first criterion, revised" } },
    });
    expect(reviseFirst.ok).toBe(true);
    if (!reviseFirst.ok) return;
    expect(reviseFirst.report.allocations).toEqual([]);

    // A later write lands; both earlier commands are now stale retries.
    const later = await write(target, {
      idempotencyKey: "idem-cccccccccccccccccccccccccccccc",
      form: { item: { type: "example", statement: "the later write" } },
    });
    expect(later.ok).toBe(true);
    if (!later.ok) return;
    const events = target.events().filter((event) => event.kind === "contract.written").length;
    const commits = target.commits.length;

    const aliasReplay = await write(target, {
      idempotencyKey: aliasKey,
      form: { item: { alias: "sync", type: "example", statement: "the alias write" } },
    });
    expect(aliasReplay.ok).toBe(true);
    if (!aliasReplay.ok) return;
    expect(aliasReplay.report.replayed).toBe(true);
    expect(aliasReplay.report.allocations).toEqual([{ prefix: "AC", id: "AC-03" }]);
    expect(aliasReplay.report.aliases).toEqual({ sync: "AC-03" });

    const reviseReplay = await write(target, {
      verb: "revise",
      section: "criteria",
      itemId: "AC-01",
      reason: "tighten the first criterion",
      idempotencyKey: reviseKey,
      form: { item: { type: "example", statement: "the first criterion, revised" } },
    });
    expect(reviseReplay.ok).toBe(true);
    if (!reviseReplay.ok) return;
    expect(reviseReplay.report.replayed).toBe(true);
    expect(reviseReplay.report.allocations).toEqual([]);
    expect(target.events().filter((event) => event.kind === "contract.written")).toHaveLength(
      events,
    );
    expect(target.commits).toHaveLength(commits);
  });
});
