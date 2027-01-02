/**
 * TC-PAUSE-072 — the park-cause vocabulary under S17 (GH-294 DEC-2, DEC-12,
 * DM-4; F-7): the lanes `parked:<cause>` projection gains `peak-window` and
 * `owner-hold` with the delivered three unchanged (closed-set equality both
 * directions); `queue release --park peak-window` requires the delivered
 * explicit `--until <iso>`; `--park owner-hold` is the one writer of an
 * owner-hold park record and its `until` is the declared classified absence —
 * a combined `--until` invocation is refused, never synthesized.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  claimQueueLease,
  declareQueueEntry,
  readQueueParks,
  releaseQueueLease,
} from "../../packages/core/src/app/index";
import {
  BOARD_BALANCE_BELOW_FLOOR_NO_RESUME,
  BOARD_PARKED_REASONS,
  QUEUE_PARK_CAUSE_CONDITION_PAIRS,
  QUEUE_PARK_CAUSES,
  QUEUE_PARK_CONDITION_TYPES,
  QUEUE_PARK_RECORD_KIND,
  STATUS_LANE_PARK_REASONS,
  type QueueParkRecord,
} from "../../packages/core/src/contracts/index";
import {
  conditionTypeForCause,
  createParkRecord,
  releasedParkRecord,
  resolveOwnerHoldFact,
} from "../../packages/core/src/domain/index";
import { createQueueEdgeHarness } from "../fixtures/queue/cli/harness";
import {
  brokenParkWriterDouble,
  type ParkIntegrityObservation,
  parkIntegrityDivergence,
} from "../fixtures/queue/integrity-breaches";
import { makeIdentity, makeTempRoot, openStore, removeRoot } from "../fixtures/state/harness";

const NOW = "2026-11-13T10:00:00.000Z";
const UNTIL = "2026-11-13T18:05:00.000Z";

describe("TC-PAUSE-072 the closed park-cause vocabulary", () => {
  test("the set gains peak-window and owner-hold; the delivered three keep their positions", () => {
    // Closed-set equality, both directions: the delivered members are all
    // present, unchanged, and the additions join beside them. GH-557 brings
    // the `maintenance` stop cause in beside the delivered members.
    expect([...QUEUE_PARK_CAUSES]).toEqual([
      "provider-window",
      "provider-quota",
      "preempted-for-close-item",
      "peak-window",
      "owner-hold",
      "liveness-stall",
      "quota-exhausted",
      "balance-below-floor",
      "maintenance",
    ]);
    expect(QUEUE_PARK_CAUSES).toHaveLength(9);
    // No fourth vocabulary appeared beside the delivered sets plus the two
    // additions (DEC-2, G-9): the condition-type set is unchanged.
    expect([...QUEUE_PARK_CONDITION_TYPES]).toEqual([
      "provider-window",
      "provider-quota",
      "preemption",
    ]);
    // The committed mapping: peak-window rides the provider-window condition
    // type; owner-hold joins on the read-time preemption type.
    expect([...QUEUE_PARK_CAUSE_CONDITION_PAIRS]).toEqual([
      { cause: "provider-window", conditionType: "provider-window" },
      { cause: "provider-quota", conditionType: "provider-quota" },
      { cause: "preempted-for-close-item", conditionType: "preemption" },
      { cause: "peak-window", conditionType: "provider-window" },
      { cause: "owner-hold", conditionType: "preemption" },
      { cause: "liveness-stall", conditionType: "provider-window" },
      { cause: "quota-exhausted", conditionType: "provider-window" },
      { cause: "balance-below-floor", conditionType: "provider-quota" },
      { cause: "maintenance", conditionType: "provider-window" },
    ]);
    expect(conditionTypeForCause("liveness-stall")).toBe("provider-window");
    expect(conditionTypeForCause("peak-window")).toBe("provider-window");
    expect(conditionTypeForCause("owner-hold")).toBe("preemption");
    // GH-421: quota-exhausted rides the expiry-carrying window type;
    // balance-below-floor rides the no-expiry quota type.
    expect(conditionTypeForCause("quota-exhausted")).toBe("provider-window");
    expect(conditionTypeForCause("balance-below-floor")).toBe("provider-quota");
    // The delivered mappings are untouched.
    expect(conditionTypeForCause("provider-window")).toBe("provider-window");
    expect(conditionTypeForCause("provider-quota")).toBe("provider-quota");
    expect(conditionTypeForCause("preempted-for-close-item")).toBe("preemption");
  });

  test("the lanes parked:<cause> projection gains both and keeps printing the delivered three", () => {
    // The projection is the `parked:${QueueParkCause}` template: the new
    // causes are representable, the delivered renders unchanged.
    const rendered = QUEUE_PARK_CAUSES.map((cause) => `parked:${cause}`);
    expect(rendered).toContain("parked:provider-window");
    expect(rendered).toContain("parked:provider-quota");
    expect(rendered).toContain("parked:preempted-for-close-item");
    expect(rendered).toContain("parked:peak-window");
    expect(rendered).toContain("parked:owner-hold");
    expect(rendered).toContain("parked:quota-exhausted");
    expect(rendered).toContain("parked:balance-below-floor");
  });

  test("quota-exhausted requires --until (the reset) and balance-below-floor refuses it", async () => {
    const harness = createQueueEdgeHarness("s17-gh421-grammar");
    const store = harness.composition.store;
    const seedClaimable = (ref: string, holder: string): void => {
      const declared = declareQueueEntry(store, {
        ref,
        repository: "github.com/example/repo-alpha",
        repositoryRoot: "/work/repo-alpha",
        priority: 1,
        recordedAt: NOW,
        fenceToken: `seed-entry-${ref}`,
      });
      expect(declared.ok).toBe(true);
      const claimed = claimQueueLease(store, {
        ref,
        holder,
        runner: "runner-a",
        weightClass: "standard",
        nowIso: NOW,
        nowMs: Date.parse(NOW),
        fenceToken: `seed-claim-${ref}`,
      });
      expect(claimed.ok).toBe(true);
    };
    seedClaimable("GH-420", "holder-a");

    const quotaNoUntil = await harness.run([
      "queue",
      "release",
      "GH-420",
      "--holder",
      "holder-a",
      "--park",
      "quota-exhausted",
      "--json",
    ]);
    expect(quotaNoUntil.exitCode).toBe(1);
    expect(quotaNoUntil.stdout).toContain("reason=until-required");

    const belowWithUntil = await harness.run([
      "queue",
      "release",
      "GH-420",
      "--holder",
      "holder-a",
      "--park",
      "balance-below-floor",
      "--until",
      UNTIL,
      "--json",
    ]);
    expect(belowWithUntil.exitCode).toBe(1);
    expect(belowWithUntil.stdout).toContain("reason=until-unsupported");

    const quotaParked = await harness.run([
      "queue",
      "release",
      "GH-420",
      "--holder",
      "holder-a",
      "--park",
      "quota-exhausted",
      "--until",
      UNTIL,
      "--json",
    ]);
    expect(quotaParked.exitCode).toBe(0);
    const quotaPark = JSON.parse(quotaParked.stdout).data.park as Record<string, unknown>;
    expect(quotaPark.cause).toBe("quota-exhausted");
    expect(quotaPark.conditionType).toBe("provider-window");
    expect(quotaPark.expiresAt).toBe(UNTIL);

    // A second release on the now-parked ref is refused before any park; use
    // a second claimable ref for the no-expiry cause.
    seedClaimable("GH-421", "holder-b");
    const belowParked = await harness.run([
      "queue",
      "release",
      "GH-421",
      "--holder",
      "holder-b",
      "--park",
      "balance-below-floor",
      "--json",
    ]);
    expect(belowParked.exitCode).toBe(0);
    const belowPark = JSON.parse(belowParked.stdout).data.park as Record<string, unknown>;
    expect(belowPark.cause).toBe("balance-below-floor");
    expect(belowPark.conditionType).toBe("provider-quota");
    expect(belowPark.expiresAt).toBeUndefined();
  });
});

describe("GH-421 TC-30 surface park vocabularies include quota-exhausted and balance-below-floor", () => {
  test("status and board parked reason sets extend and the board carries the no-resume token", () => {
    expect([...STATUS_LANE_PARK_REASONS]).toEqual([
      "peak-window",
      "owner-hold",
      "quota-exhausted",
      "balance-below-floor",
      "maintenance",
    ]);
    expect([...BOARD_PARKED_REASONS]).toEqual([
      "peak-window",
      "owner-hold",
      "quota-exhausted",
      "balance-below-floor",
      "maintenance",
    ]);
    expect(BOARD_BALANCE_BELOW_FLOOR_NO_RESUME).toBe("balance-below-floor-no-resume");
  });
});

describe("TC-PAUSE-072 the queue release park grammar and writers", () => {
  test("peak-window parks require the explicit --until; owner-hold refuses it", async () => {
    const harness = createQueueEdgeHarness("s17-grammar");
    // peak-window without --until is refused at the delivered refusal shape.
    const noUntil = await harness.run([
      "queue",
      "release",
      "GH-176",
      "--holder",
      "holder-a",
      "--park",
      "peak-window",
      "--json",
    ]);
    expect(noUntil.exitCode).toBe(1);
    expect(noUntil.stdout).toContain("reason=until-required");
    // owner-hold with --until is refused: the classified absence is never
    // synthesized (DEC-12).
    const holdUntil = await harness.run([
      "queue",
      "release",
      "GH-176",
      "--holder",
      "holder-a",
      "--park",
      "owner-hold",
      "--until",
      UNTIL,
      "--json",
    ]);
    expect(holdUntil.exitCode).toBe(1);
    expect(holdUntil.stdout).toContain("reason=until-unsupported");
    // The delivered causes keep their rules: provider-window still requires
    // --until, provider-quota still refuses it.
    const windowNoUntil = await harness.run([
      "queue",
      "release",
      "GH-176",
      "--holder",
      "holder-a",
      "--park",
      "provider-window",
      "--json",
    ]);
    expect(windowNoUntil.exitCode).toBe(1);
    expect(windowNoUntil.stdout).toContain("reason=until-required");
    const quotaWithUntil = await harness.run([
      "queue",
      "release",
      "GH-176",
      "--holder",
      "holder-a",
      "--park",
      "provider-quota",
      "--until",
      UNTIL,
      "--json",
    ]);
    expect(quotaWithUntil.exitCode).toBe(1);
    expect(quotaWithUntil.stdout).toContain("reason=until-unsupported");
  });

  test("the operator path refuses the battery-only liveness-stall cause by name", async () => {
    const harness = createQueueEdgeHarness("s17-battery-only");
    const store = harness.composition.store;
    const declared = declareQueueEntry(store, {
      ref: "GH-320",
      repository: "github.com/example/repo-alpha",
      repositoryRoot: "/work/repo-alpha",
      priority: 1,
      recordedAt: NOW,
      fenceToken: "seed-battery-only-entry",
    });
    expect(declared.ok).toBe(true);
    const claimed = claimQueueLease(store, {
      ref: "GH-320",
      holder: "holder-a",
      runner: "runner-a",
      weightClass: "standard",
      nowIso: NOW,
      nowMs: Date.parse(NOW),
      fenceToken: "seed-battery-only-claim",
    });
    expect(claimed.ok).toBe(true);
    const parksBefore = readQueueParks(store);
    if (!parksBefore.ok) throw new Error("park read failed");
    for (const argv of [
      ["queue", "release", "GH-320", "--holder", "holder-a", "--park", "liveness-stall", "--json"],
      [
        "queue",
        "release",
        "GH-320",
        "--holder",
        "holder-a",
        "--park",
        "liveness-stall",
        "--until",
        UNTIL,
        "--json",
      ],
    ]) {
      const run = await harness.run(argv);
      expect(run.exitCode).toBe(1);
      expect(run.stdout).toContain("fallback.invocation");
      expect(run.stdout).toContain("liveness-stall");
      expect(run.stdout).not.toContain('"data"');
    }
    const parksAfter = readQueueParks(store);
    if (!parksAfter.ok) throw new Error("park read failed after refusal");
    expect(parksAfter.records).toHaveLength(parksBefore.records.length);
    // Later reads stay healthy.
    const queueRead = await harness.run(["queue", "list", "--json"]);
    const lanesRead = await harness.run(["lanes", "list", "--json"]);
    expect(queueRead.exitCode).toBe(0);
    expect(lanesRead.exitCode).toBe(0);
  });

  test("the invoked release command writes the owner-hold park record with no until", () => {
    const root = makeTempRoot("gh294-owner-hold-writer");
    const { store } = openStore(makeIdentity(root));
    try {
      const declared = declareQueueEntry(store, {
        ref: "GH-900",
        repository: "github.com/example/repo",
        repositoryRoot: "/work/repo",
        priority: 1,
        recordedAt: NOW,
        fenceToken: "seed-entry",
      });
      expect(declared.ok).toBe(true);
      const claimed = claimQueueLease(store, {
        ref: "GH-900",
        holder: "holder-1",
        runner: "runner-a",
        weightClass: "standard",
        nowIso: NOW,
        nowMs: Date.parse(NOW),
        fenceToken: "claim-holder-1",
      });
      expect(claimed.ok).toBe(true);
      const released = releaseQueueLease(store, {
        ref: "GH-900",
        holder: "holder-1",
        park: {
          cause: "owner-hold",
          condition: { type: "preemption" },
          recheckMs: 60_000,
        },
        nowIso: NOW,
        nowMs: Date.parse(NOW),
        fenceToken: "release-1",
      });
      expect(released.ok).toBe(true);
      const read = readQueueParks(store);
      expect(read.ok).toBe(true);
      if (!read.ok) return;
      const record = read.records.at(-1);
      expect(record?.cause).toBe("owner-hold");
      // The classified absence: no until on the record — never a synthesized
      // or borrowed timestamp, never a zero instant.
      expect(record?.until).toBeUndefined();
      expect("until" in (record ?? {})).toBe(false);
      expect(record?.conditionType).toBe("preemption");
    } finally {
      removeRoot(root);
    }
  });

  test("the park writers are exactly the named ones (TC-PAUSE-094 step 3's per-path enumeration)", () => {
    // The hold itself never writes a park record: the owner-hold fact is a
    // pure read (resolveOwnerHoldFact appends nothing — it is a resolver).
    const fact = resolveOwnerHoldFact({
      environmentPrefix: "TEST_",
      environment: {},
    });
    expect(fact.active).toBe(false);
    // The window-end resume path creates no synthetic owner-hold park: the
    // resume modules append only recovered peak-window records (asserted by
    // the resume suite; here the module surface is scanned for the writer).
    const resume = readFileSync(
      join(process.cwd(), "packages/core/src/domain/daemon-peak-pause.ts"),
      "utf8",
    );
    expect(resume.includes('cause: "owner-hold"')).toBe(false);
    // The operator-invoked release command is the ONE writer: the release
    // path builds the park from the declared cause (createParkRecord with
    // cause owner-hold), which the previous assertion exercised end to end.
    const record: QueueParkRecord = createParkRecord({
      ref: "GH-900",
      cause: "owner-hold",
      condition: { type: "preemption" },
      recheckMs: 60_000,
      evaluatedAt: NOW,
      recordedAt: NOW,
    });
    expect(record.cause).toBe("owner-hold");
    expect(record.until).toBeUndefined();
    expect(QUEUE_PARK_RECORD_KIND).toBe("queue.park");
  });
});

describe("TC-F6-001 the operator park ledger never carries a battery-only cause", () => {
  test("a park-writer double that accepts liveness-stall fails naming the cause", () => {
    const ownerHold = createParkRecord({
      ref: "GH-901",
      cause: "owner-hold",
      condition: { type: "preemption" },
      recheckMs: 60_000,
      evaluatedAt: NOW,
      recordedAt: NOW,
    });
    const observation: ParkIntegrityObservation = {
      ref: "GH-901",
      operatorRefusals: [
        { label: "out-of-vocabulary", code: "input.value.rejected", summary: "reason=park-cause" },
        {
          label: "battery-only",
          code: "fallback.invocation",
          summary: "reason=park-liveness-stall-battery-only",
        },
        { label: "missing-expiry", code: "fallback.invocation", summary: "reason=until-required" },
        {
          label: "forbidden-expiry",
          code: "fallback.invocation",
          summary: "reason=until-unsupported",
        },
      ],
      operatorLedger: [ownerHold],
      parksAfterRemoval: [releasedParkRecord(ownerHold, { nowIso: NOW })],
    };
    expect(parkIntegrityDivergence(observation)).toBeUndefined();
    expect(() => {
      const divergence = parkIntegrityDivergence(brokenParkWriterDouble(observation));
      if (divergence !== undefined) throw new Error(divergence);
    }).toThrow("battery-only cause liveness-stall");
  });
});
