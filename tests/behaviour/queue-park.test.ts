/**
 * TC-PARK-001..008 (GH-237) — parks with per-type recheck, the durable
 * clear-observed marker, exact recovery incidents, the stuck class, and the
 * report-only finding that never becomes a next action.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  declareQueueEntry,
  queueParkRecordKey,
  readQueueIncidents,
  readQueueParkPass,
  readQueueParks,
  recoverQueueParks,
} from "../../packages/core/src/app/index";
import { resolveQueueSettings } from "../../packages/core/src/config/index";
import {
  QUEUE_PARK_RECORD_KIND,
  QUEUE_PARK_SCHEMA,
  type QueueParkRecord,
} from "../../packages/core/src/contracts/index";
import {
  computeQueueSchedule,
  conditionTypeForCause,
  createParkRecord,
  evaluateClaimPreconditions,
  evaluateParkPass,
  evaluateParkRecord,
  recoveredRecord,
} from "../../packages/core/src/domain/index";
import { createNodeStateEdge, createStateStore } from "../../packages/core/src/state/index";
import { makeFacts, REPO_A } from "../fixtures/queue/schedule/harness";
import {
  armAppendFailure,
  makeAuditStore,
  makeIdentity,
  makeTempRoot,
  removeRoot,
} from "../fixtures/state/harness";

const NOW_ISO = "2026-11-07T10:00:00Z";
const NOW_MS = Date.parse(NOW_ISO);
const REPO = REPO_A;
const REF = "GH-320";

const seedEntry = (store: Parameters<typeof declareQueueEntry>[0]) => {
  const declared = declareQueueEntry(store, {
    ref: REF,
    repository: REPO,
    repositoryRoot: "/work/repo-alpha",
    priority: 1,
    recordedAt: NOW_ISO,
    fenceToken: "seed-entry",
  });
  expect(declared.ok).toBe(true);
};

const seedPark = (
  store: Parameters<typeof recoverQueueParks>[0],
  record: QueueParkRecord,
): void => {
  const acquired = store.acquireFence(`seed-park-${record.ref}`);
  expect(acquired.ok).toBe(true);
  if (!acquired.ok) return;
  try {
    const appended = store.append(acquired.value.handle, {
      kind: QUEUE_PARK_RECORD_KIND,
      recordKey: queueParkRecordKey(record.ref),
      payload: record as never,
    });
    expect(appended.ok).toBe(true);
  } finally {
    store.releaseFence(acquired.value.handle);
  }
};

const windowPark = (
  overrides: Partial<QueueParkRecord> & { readonly expiresAt: string },
): QueueParkRecord => {
  const { expiresAt, ...rest } = overrides;
  return {
    ...createParkRecord({
      ref: REF,
      repository: REPO,
      cause: "provider-window",
      condition: { type: "provider-window", expiresAt },
      recheckMs: 60_000,
      evaluatedAt: NOW_ISO,
      recordedAt: NOW_ISO,
    }),
    ...rest,
  };
};

const context = { providerAvailable: true, leaseHeldRepositories: [] as string[] };

describe("TC-PARK-001 park resumes exactly when its condition clears", () => {
  test("a window ending at T resumes on the first due mutating pass after T with an incident", () => {
    const fixture = makeAuditStore("queue-park-resume");
    seedEntry(fixture.store);
    const expiresAt = "2026-11-07T10:00:05Z";
    seedPark(
      fixture.store,
      windowPark({ expiresAt, evaluatedAt: "2026-11-07T09:58:00Z", recheckMs: 60_000 }),
    );
    const result = recoverQueueParks(fixture.store, {
      nowIso: "2026-11-07T10:00:06Z",
      nowMs: Date.parse("2026-11-07T10:00:06Z"),
      context,
      fenceToken: "recover-1",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.recovered).toEqual([REF]);
      expect(result.value.stuck).toEqual([]);
    }
    const parks = readQueueParks(fixture.store);
    expect(parks.ok).toBe(true);
    if (parks.ok) {
      const states = parks.records.map((record) => record.recoveryState);
      expect(states).toContain("clear-observed");
      expect(states[states.length - 1]).toBe("recovered");
    }
    const incidents = readQueueIncidents(fixture.store);
    if (incidents.ok) {
      expect(incidents.records[0]?.type).toBe("park-auto-recovery");
      const evidence = new Map(
        (incidents.records[0]?.evidence ?? []).map((entry) => [entry.key, entry.value]),
      );
      expect(evidence.get("condition")).toBe("provider-window");
      expect(evidence.get("clearObservedAt")).toBeDefined();
      expect(evidence.get("evaluatedAt")).toBeDefined();
      expect(evidence.get("observationGapMs")).toBeDefined();
    }
  }, 30_000);

  test("the marker precedes recovery and the recovered record supersedes it", () => {
    const fixture = makeAuditStore("queue-park-marker");
    seedEntry(fixture.store);
    seedPark(
      fixture.store,
      windowPark({ expiresAt: "2026-11-07T09:59:00Z", evaluatedAt: "2026-11-07T09:58:00Z" }),
    );
    recoverQueueParks(fixture.store, {
      nowIso: "2026-11-07T10:00:01Z",
      nowMs: Date.parse("2026-11-07T10:00:01Z"),
      context,
      fenceToken: "recover-marker",
    });
    const parks = readQueueParks(fixture.store);
    if (parks.ok) {
      const ordered = parks.records.map((record) => record.recoveryState);
      expect(ordered.indexOf("clear-observed")).toBeGreaterThan(-1);
      expect(ordered.indexOf("clear-observed")).toBeLessThan(ordered.indexOf("recovered"));
    }
  }, 30_000);
});

describe("TC-PARK-002 a not-clear clear-observed marker without recovery is stuck", () => {
  test("reads report the report-only finding and never recover", () => {
    const fixture = makeAuditStore("queue-park-stuck");
    seedEntry(fixture.store);
    const marker = {
      ...windowPark({ expiresAt: "2026-11-07T11:00:00Z" }),
      recoveryState: "clear-observed" as const,
      clearObservedAt: "2026-11-07T09:30:00Z",
    };
    seedPark(fixture.store, marker);
    const before = readQueueParks(fixture.store);
    const beforeCount = before.ok ? before.records.length : 0;
    const pass = readQueueParkPass(fixture.store, NOW_MS, context);
    expect(pass.ok).toBe(true);
    if (pass.ok) {
      expect(pass.pass.evaluations[REF]?.state).toBe("stuck");
      expect(pass.pass.findings[0]?.code).toBe("queue.park-condition-stuck");
    }
    const after = readQueueParks(fixture.store);
    expect(after.ok ? after.records.length : -1).toBe(beforeCount);
  }, 30_000);

  test("a mutating pass reports stuck and a claim refuses with the same identity", () => {
    const fixture = makeAuditStore("queue-park-stuck-claim");
    seedEntry(fixture.store);
    seedPark(fixture.store, {
      ...windowPark({ expiresAt: "2026-11-07T11:00:00Z" }),
      recoveryState: "clear-observed",
      clearObservedAt: "2026-11-07T09:30:00Z",
    });
    const recovered = recoverQueueParks(fixture.store, {
      nowIso: NOW_ISO,
      nowMs: NOW_MS,
      context,
      fenceToken: "recover-stuck",
    });
    expect(recovered.ok).toBe(true);
    if (recovered.ok) {
      expect(recovered.value.stuck).toEqual([REF]);
      expect(recovered.value.recovered).toEqual([]);
    }
    const facts = makeFacts([
      { ref: REF, repository: REPO, park: { state: "stuck", cause: "provider-window" } },
    ]);
    expect(evaluateClaimPreconditions(facts, REF)).toMatchObject({
      ok: false,
      code: "queue.park-condition-stuck",
    });
  }, 30_000);
});

describe("TC-PARK-003 an observation gap is a gap, never stuck", () => {
  test("a long gap recovers with a gap-naming incident", () => {
    const fixture = makeAuditStore("queue-park-gap");
    seedEntry(fixture.store);
    seedPark(
      fixture.store,
      windowPark({ expiresAt: "2026-11-07T08:00:00Z", evaluatedAt: "2026-11-07T08:00:00Z" }),
    );
    const nowIso = "2026-11-07T12:00:00Z";
    const result = recoverQueueParks(fixture.store, {
      nowIso,
      nowMs: Date.parse(nowIso),
      context,
      fenceToken: "recover-gap",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.stuck).toEqual([]);
      expect(result.value.recovered).toEqual([REF]);
    }
    const incidents = readQueueIncidents(fixture.store);
    if (incidents.ok) {
      const evidence = new Map(
        (incidents.records[0]?.evidence ?? []).map((entry) => [entry.key, entry.value]),
      );
      expect(evidence.get("observationGapMs")).toBe(
        String(Date.parse(nowIso) - Date.parse("2026-11-07T08:00:00Z")),
      );
    }
  }, 30_000);
});

describe("TC-PARK-004 closed condition types and one active park", () => {
  test("the cause and condition-type sets pair one-to-one and never interchange", () => {
    expect(conditionTypeForCause("provider-window")).toBe("provider-window");
    expect(conditionTypeForCause("provider-quota")).toBe("provider-quota");
    expect(conditionTypeForCause("preempted-for-close-item")).toBe("preemption");
    for (const cause of [
      "provider-window",
      "provider-quota",
      "preempted-for-close-item",
    ] as const) {
      const record = createParkRecord({
        ref: REF,
        cause,
        condition:
          cause === "provider-window"
            ? { type: "provider-window", expiresAt: "2026-11-07T11:00:00Z" }
            : cause === "provider-quota"
              ? { type: "provider-quota" }
              : { type: "preemption" },
        recheckMs: 60000,
        evaluatedAt: NOW_ISO,
        recordedAt: NOW_ISO,
      });
      expect(record.conditionType).toBe(conditionTypeForCause(cause));
    }
  }, 30_000);

  test("quota-exhausted carries the reset expiry and balance-below-floor has no expiry (GH-421)", () => {
    const RESET = "2026-11-07T12:00:00Z";
    expect(conditionTypeForCause("quota-exhausted")).toBe("provider-window");
    expect(conditionTypeForCause("balance-below-floor")).toBe("provider-quota");

    const quota = createParkRecord({
      ref: REF,
      cause: "quota-exhausted",
      condition: { type: "provider-window", expiresAt: RESET },
      recheckMs: 60_000,
      evaluatedAt: NOW_ISO,
      recordedAt: NOW_ISO,
    });
    expect(quota.conditionType).toBe("provider-window");
    expect(quota.condition).toEqual({ type: "provider-window", expiresAt: RESET });
    // The limit reset is the record's until (GH-421 DEC-03).
    expect(quota.until).toBe(RESET);

    const below = createParkRecord({
      ref: REF,
      cause: "balance-below-floor",
      condition: { type: "provider-quota" },
      recheckMs: 300_000,
      evaluatedAt: NOW_ISO,
      recordedAt: NOW_ISO,
    });
    expect(below.conditionType).toBe("provider-quota");
    expect(below.condition).toEqual({ type: "provider-quota" });
    expect(below.until).toBeUndefined();
    expect("until" in below).toBe(false);
  }, 30_000);

  test("one active park is normal and a second active park fails closed", () => {
    const control = makeAuditStore("queue-park-one-active");
    seedEntry(control.store);
    seedPark(control.store, windowPark({ expiresAt: "2026-11-07T11:00:00Z" }));
    const single = readQueueParks(control.store);
    expect(single.ok).toBe(true);
    if (single.ok) {
      expect(single.records.filter((record) => record.recoveryState === "parked")).toHaveLength(1);
    }

    const fixture = makeAuditStore("queue-park-second");
    seedEntry(fixture.store);
    seedPark(fixture.store, windowPark({ expiresAt: "2026-11-07T11:00:00Z" }));
    seedPark(fixture.store, windowPark({ expiresAt: "2026-11-07T12:00:00Z" }));
    const refused = readQueueParks(fixture.store);
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.code).toBe("state.store.torn");
      expect(refused.reason).toBe("torn");
    }
    const pass = readQueueParkPass(fixture.store, NOW_MS, context);
    expect(pass.ok).toBe(false);
    if (!pass.ok) expect(pass.code).toBe("state.store.torn");
  }, 30_000);
});

describe("TC-PARK-005 resume boundary and no active-without-recovery", () => {
  test("T-1 is active, T and T+1 are resumable once the interval has elapsed", () => {
    const expiry = "2026-11-07T10:00:00Z";
    const record = windowPark({ expiresAt: expiry, evaluatedAt: "2026-11-07T09:58:00Z" });
    expect(evaluateParkRecord(record, Date.parse(expiry) - 1, context).state).toBe("active");
    expect(evaluateParkRecord(record, Date.parse(expiry), context).state).toBe("resumable");
    expect(evaluateParkRecord(record, Date.parse(expiry) + 1, context).state).toBe("resumable");
  }, 30_000);

  test("a recovered record evaluates to none and leaves no active park", () => {
    const record = windowPark({ expiresAt: "2026-11-07T09:00:00Z" });
    const recovered = recoveredRecord(record, { nowIso: NOW_ISO, nowMs: NOW_MS });
    expect(evaluateParkRecord(recovered, NOW_MS, context).state).toBe("none");
    const pass = evaluateParkPass([recovered], NOW_MS, context);
    expect(pass.findings).toEqual([]);
  }, 30_000);
});

describe("TC-PARK-006 recheck interval is configuration-only", () => {
  const cases = JSON.parse(
    readFileSync(
      join(process.cwd(), "tests/fixtures/queue/config/park-recheck/paired.json"),
      "utf8",
    ),
  ) as {
    readonly types: readonly ("provider-window" | "provider-quota" | "preemption")[];
    readonly defaults: Readonly<Record<string, number>>;
    readonly slowMs: number;
    readonly fastMs: number;
    readonly earlyPassOffsetMs: number;
    readonly latePassOffsetMs: number;
  };

  const recordFor = (
    type: "provider-window" | "provider-quota" | "preemption",
    recheckMs: number,
  ): QueueParkRecord =>
    createParkRecord({
      ref: REF,
      repository: REPO,
      cause:
        type === "preemption"
          ? "preempted-for-close-item"
          : (type as "provider-window" | "provider-quota"),
      condition:
        type === "provider-window"
          ? { type: "provider-window", expiresAt: NOW_ISO }
          : type === "provider-quota"
            ? { type: "provider-quota" }
            : { type: "preemption" },
      recheckMs,
      evaluatedAt: NOW_ISO,
      recordedAt: NOW_ISO,
    });

  const contextFor = (type: "provider-window" | "provider-quota" | "preemption") => ({
    providerAvailable: type !== "preemption",
    leaseHeldRepositories: [] as string[],
  });

  for (const type of cases.types) {
    test(`${type}: a 60000 ms interval does not resume at T+5001 but does at T+60001`, () => {
      const resolved = resolveQueueSettings({
        queue: { "lease-ttl": 90_000, "park-recheck": { [type]: cases.slowMs } },
      });
      expect(resolved.ok).toBe(true);
      if (!resolved.ok) return;
      expect(resolved.value.parkRecheckMs[type]).toBe(cases.slowMs);
      const fixture = makeAuditStore(`queue-park-recheck-default-${type}`);
      seedEntry(fixture.store);
      seedPark(fixture.store, recordFor(type, resolved.value.parkRecheckMs[type]));

      const early = recoverQueueParks(fixture.store, {
        nowIso: new Date(NOW_MS + cases.earlyPassOffsetMs).toISOString(),
        nowMs: NOW_MS + cases.earlyPassOffsetMs,
        context: contextFor(type),
        fenceToken: `recheck-early-default-${type}`,
      });
      expect(early.ok).toBe(true);
      if (early.ok) expect(early.value.recovered).toEqual([]);
      const pass = readQueueParkPass(
        fixture.store,
        NOW_MS + cases.earlyPassOffsetMs,
        contextFor(type),
      );
      expect(pass.ok).toBe(true);
      if (pass.ok) {
        expect(pass.pass.evaluations[REF]?.state).toBe("active");
        expect(pass.pass.evaluations[REF]?.recheckMs).toBe(cases.slowMs);
        expect(pass.pass.evaluations[REF]?.lastEvaluatedAt).toBe(NOW_ISO);
      }

      const late = recoverQueueParks(fixture.store, {
        nowIso: new Date(NOW_MS + cases.latePassOffsetMs).toISOString(),
        nowMs: NOW_MS + cases.latePassOffsetMs,
        context: contextFor(type),
        fenceToken: `recheck-late-default-${type}`,
      });
      expect(late.ok).toBe(true);
      if (late.ok) expect(late.value.recovered).toEqual([REF]);
    }, 30_000);

    test(`${type}: a 5000 ms interval resumes at the earlier pass with the changed value in evidence`, () => {
      const resolved = resolveQueueSettings({
        queue: { "lease-ttl": 90_000, "park-recheck": { [type]: cases.fastMs } },
      });
      expect(resolved.ok).toBe(true);
      if (!resolved.ok) return;
      expect(resolved.value.parkRecheckMs[type]).toBe(cases.fastMs);
      const fixture = makeAuditStore(`queue-park-recheck-fast-${type}`);
      seedEntry(fixture.store);
      seedPark(fixture.store, recordFor(type, resolved.value.parkRecheckMs[type]));

      const early = recoverQueueParks(fixture.store, {
        nowIso: new Date(NOW_MS + cases.earlyPassOffsetMs).toISOString(),
        nowMs: NOW_MS + cases.earlyPassOffsetMs,
        context: contextFor(type),
        fenceToken: `recheck-early-fast-${type}`,
      });
      expect(early.ok).toBe(true);
      if (early.ok) expect(early.value.recovered).toEqual([REF]);
      const parks = readQueueParks(fixture.store);
      if (parks.ok) {
        const latest = parks.records[parks.records.length - 1];
        expect(latest?.recheckMs).toBe(cases.fastMs);
        expect(latest?.recoveryState).toBe("recovered");
      }
    }, 30_000);
  }

  test("an unknown type and an invalid interval are refused naming the key", () => {
    const unknown = resolveQueueSettings({
      queue: { "lease-ttl": 90_000, "park-recheck": { suspended: 5000 } },
    });
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) {
      expect(unknown.error.code).toBe("config.key.unknown");
      expect(unknown.error.key).toBe(`queue.park-recheck.suspended`);
    }
    for (const value of [0, -1, 1.5]) {
      const invalid = resolveQueueSettings({
        queue: { "lease-ttl": 90_000, "park-recheck": { preemption: value } },
      });
      expect(invalid.ok).toBe(false);
      if (!invalid.ok) {
        expect(invalid.error.code).toBe("config.value.invalid");
        expect(invalid.error.key).toBe(`queue.park-recheck.preemption`);
      }
    }
  }, 30_000);
});

describe("TC-PARK-007 unreadable park history is never not-parked", () => {
  test("a wrong kind under a park key fails the read closed with no writes", () => {
    const fixture = makeAuditStore("queue-park-torn");
    seedEntry(fixture.store);
    const acquired = fixture.store.acquireFence("park-torn-1");
    expect(acquired.ok).toBe(true);
    if (!acquired.ok) return;
    try {
      fixture.store.append(acquired.value.handle, {
        kind: "queue.parkx",
        recordKey: queueParkRecordKey(REF),
        payload: { schema: QUEUE_PARK_SCHEMA },
      });
    } finally {
      fixture.store.releaseFence(acquired.value.handle);
    }
    const pass = readQueueParkPass(fixture.store, NOW_MS, context);
    expect(pass.ok).toBe(false);
    if (!pass.ok) expect(pass.code).toBe("state.store.torn");
    const before = readQueueParks(fixture.store);
    expect(before.ok).toBe(false);
  }, 30_000);
});

describe("TC-PARK-008 a stuck park is never a next action", () => {
  test("the entry is never resume-parked, never in nextActions, and never selected", () => {
    const facts = makeFacts([
      {
        ref: REF,
        repository: REPO,
        park: { state: "stuck", cause: "provider-window", recheckMs: 60000 },
      },
      { ref: "GH-321", repository: "github.com/owner/repo-beta" },
    ]);
    const schedule = computeQueueSchedule(facts, { next: 20 });
    const stuck = schedule.entries.find((entry) => entry.ref === REF);
    expect(stuck?.state).toBe("stuck");
    expect(schedule.findings.some((finding) => finding.ref === REF)).toBe(true);
    expect(schedule.nextActions.some((action) => action.ref === REF)).toBe(false);
    expect(evaluateClaimPreconditions(facts, REF)).toMatchObject({
      ok: false,
      code: "queue.park-condition-stuck",
    });
  }, 30_000);
});

describe("GH-280 owner hold skips the mutating park pass", () => {
  test("a held pass appends nothing and the removal recovers through the delivered pass", () => {
    const fixture = makeAuditStore("queue-park-owner-hold");
    seedEntry(fixture.store);
    seedPark(
      fixture.store,
      windowPark({ expiresAt: "2026-11-07T09:00:00Z", evaluatedAt: "2026-11-07T08:58:00Z" }),
    );
    const before = readQueueParks(fixture.store);
    const beforeBytes = before.ok ? JSON.stringify(before.records) : "";
    const held = recoverQueueParks(fixture.store, {
      nowIso: NOW_ISO,
      nowMs: NOW_MS,
      context,
      fenceToken: "held",
      ownerHold: { active: true, source: "marker", reason: "peak-hour cost pause" },
    });
    expect(held.ok && held.value.recovered).toEqual([]);
    const afterHold = readQueueParks(fixture.store);
    expect(afterHold.ok ? JSON.stringify(afterHold.records) : "").toBe(beforeBytes);
    const removed = recoverQueueParks(fixture.store, {
      nowIso: NOW_ISO,
      nowMs: NOW_MS,
      context,
      fenceToken: "removed",
    });
    expect(removed.ok && removed.value.recovered).toEqual([REF]);
  }, 30_000);
});

const CLEAR_OBSERVED_AT = "2026-11-07T09:30:00Z";

type ParkVectorType = "provider-window" | "provider-quota" | "preemption";

const clearObservedPark = (
  type: ParkVectorType,
  options: { readonly expiresAt?: string } = {},
): QueueParkRecord => {
  const cause =
    type === "provider-window"
      ? "provider-window"
      : type === "provider-quota"
        ? "provider-quota"
        : "preempted-for-close-item";
  const condition =
    type === "provider-window"
      ? ({
          type: "provider-window",
          expiresAt: options.expiresAt ?? "2026-11-07T09:00:00Z",
        } as const)
      : type === "provider-quota"
        ? ({ type: "provider-quota" } as const)
        : ({ type: "preemption" } as const);
  const record = createParkRecord({
    ref: REF,
    repository: REPO,
    cause,
    condition,
    recheckMs: 60_000,
    evaluatedAt: CLEAR_OBSERVED_AT,
    recordedAt: CLEAR_OBSERVED_AT,
  });
  return {
    ...record,
    recoveryState: "clear-observed",
    clearObservedAt: CLEAR_OBSERVED_AT,
    evaluatedAt: CLEAR_OBSERVED_AT,
    recordedAt: CLEAR_OBSERVED_AT,
  };
};

type ParkRecoverOutcome = {
  readonly ok?: boolean;
  readonly recovered?: readonly string[];
  readonly stuck?: readonly string[];
  readonly code?: string;
};

const parseWorkerOutcome = (
  exitCode: number,
  stdout: string,
  stderr: string,
): ParkRecoverOutcome => {
  if (exitCode !== 0) throw new Error(`recovery worker exited ${exitCode}: ${stderr}`);
  const lines = stdout
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
  const last = lines[lines.length - 1];
  if (last === undefined) throw new Error(`recovery worker printed nothing: ${stderr}`);
  try {
    return JSON.parse(last) as ParkRecoverOutcome;
  } catch {
    throw new Error(`recovery worker printed no JSON outcome: ${stdout}`);
  }
};

describe("GH-545 TC-02 two concurrent recoverQueueParks passes on a sharded store recover once", () => {
  test("two spawned Bun processes yield one recovered record, one marker and one incident with a noop follow-up pass", async () => {
    const root = makeTempRoot("gh545-park-concurrent");
    try {
      const identity = makeIdentity(root, { workspaceId: "default", fenceNamespace: "cli" });
      const store = createStateStore(identity, {
        driver: "jsonl",
        edge: createNodeStateEdge(),
      });
      const declared = declareQueueEntry(store, {
        ref: REF,
        repository: REPO,
        repositoryRoot: "/work/repo-alpha",
        priority: 1,
        recordedAt: NOW_ISO,
        fenceToken: "seed-entry",
      });
      expect(declared.ok).toBe(true);
      seedPark(
        store,
        windowPark({
          expiresAt: "2026-11-07T09:00:00Z",
          evaluatedAt: "2026-11-07T09:00:00Z",
        }),
      );
      // Create one canonical change shard so the root is truly sharded.
      const shardFence = store.acquireFence("seed-shard", REF);
      expect(shardFence.ok).toBe(true);
      if (!shardFence.ok) return;
      const shardAppend = store.append(shardFence.value.handle, {
        kind: "phase.transition",
        recordKey: `phase.transitions:${REF}`,
        payload: { changeRef: REF },
        workItemRef: REF,
      });
      expect(shardAppend.ok).toBe(true);
      store.releaseFence(shardFence.value.handle);

      const stateModulePath = join(process.cwd(), "packages/core/src/state/index.ts");
      const appModulePath = join(process.cwd(), "packages/core/src/app/index.ts");
      const contractsModulePath = join(process.cwd(), "packages/core/src/contracts/index.ts");
      const workerSource = [
        `import { createStateStore, createNodeStateEdge } from ${JSON.stringify(stateModulePath)};`,
        `import { recoverQueueParks } from ${JSON.stringify(appModulePath)};`,
        `import { STATE_SCHEMA_VERSION } from ${JSON.stringify(contractsModulePath)};`,
        "const [directory, startAt, token, workspaceId, fenceNamespace, nowIso, nowMs] = process.argv.slice(2);",
        "const delay = Number(startAt) - Date.now();",
        "if (delay > 0) Bun.sleepSync(delay);",
        "const store = createStateStore(",
        "  {",
        '    level: "local",',
        "    workspaceId,",
        "    fenceNamespace,",
        "    schemaVersion: STATE_SCHEMA_VERSION,",
        "    stateDirectory: directory,",
        "  },",
        '  { driver: "jsonl", edge: createNodeStateEdge() },',
        ");",
        "const result = recoverQueueParks(store, {",
        "  nowIso,",
        "  nowMs: Number(nowMs),",
        "  context: { providerAvailable: true, leaseHeldRepositories: [] },",
        "  fenceToken: token,",
        "});",
        "console.log(JSON.stringify(result.ok",
        "  ? { ok: true, recovered: result.value.recovered, stuck: result.value.stuck }",
        "  : { ok: false, code: result.code }));",
      ].join("\n");
      const workerPath = join(root, "recover-worker.ts");
      writeFileSync(workerPath, workerSource);

      const parallelStart = Date.now() + 1500;
      const spawnWorker = (token: string) =>
        Bun.spawn(
          [
            process.execPath,
            workerPath,
            root,
            String(parallelStart),
            token,
            "default",
            "cli",
            NOW_ISO,
            String(NOW_MS),
          ],
          { cwd: root, stdout: "pipe", stderr: "pipe" },
        );
      const children = [spawnWorker("recover-child-a"), spawnWorker("recover-child-b")];
      const outcomes = await Promise.all(
        children.map(async (child) => {
          const exitCode = await child.exited;
          const stdout = await new Response(child.stdout).text();
          const stderr = await new Response(child.stderr).text();
          return parseWorkerOutcome(exitCode, stdout, stderr);
        }),
      );
      for (const outcome of outcomes) {
        expect(outcome.ok).toBe(true);
        expect(outcome.stuck).toEqual([]);
      }
      expect(outcomes.flatMap((outcome) => outcome.recovered ?? [])).toEqual([REF]);

      const reopened = createStateStore(identity, {
        driver: "jsonl",
        edge: createNodeStateEdge(),
      });
      const parks = readQueueParks(reopened);
      expect(parks.ok).toBe(true);
      if (parks.ok) {
        const states = parks.records.map((record) => record.recoveryState);
        expect(states.filter((state) => state === "clear-observed")).toHaveLength(1);
        expect(states.filter((state) => state === "recovered")).toHaveLength(1);
        expect(parks.records[parks.records.length - 1]?.recoveryState).toBe("recovered");
      }
      const incidents = readQueueIncidents(reopened);
      expect(incidents.ok).toBe(true);
      if (incidents.ok) {
        expect(
          incidents.records.filter((incident) => incident.type === "park-auto-recovery"),
        ).toHaveLength(1);
      }
      const followUp = recoverQueueParks(reopened, {
        nowIso: NOW_ISO,
        nowMs: NOW_MS,
        context,
        fenceToken: "recover-follow-up",
      });
      expect(followUp.ok).toBe(true);
      if (followUp.ok) {
        expect(followUp.value.recovered).toEqual([]);
        expect(followUp.value.stuck).toEqual([]);
      }
    } finally {
      removeRoot(root);
    }
  }, 30_000);
});

describe("GH-545 TC-03 a clear-observed park whose condition is clear completes on the next pass", () => {
  const vectors = [
    {
      name: "provider-window",
      seeded: () => clearObservedPark("provider-window", { expiresAt: "2026-11-07T09:00:00Z" }),
      context: { providerAvailable: true, leaseHeldRepositories: [] as string[] },
    },
    {
      name: "provider-quota",
      seeded: () => clearObservedPark("provider-quota"),
      context: { providerAvailable: true, leaseHeldRepositories: [] as string[] },
    },
    {
      name: "preemption",
      seeded: () => clearObservedPark("preemption"),
      context: { providerAvailable: true, leaseHeldRepositories: [] as string[] },
    },
  ] as const;

  for (const vector of vectors) {
    test(`${vector.name}: recovers without a second marker and preserves clearObservedAt with incident evidence`, () => {
      const fixture = makeAuditStore(`gh545-clear-${vector.name}`);
      try {
        seedEntry(fixture.store);
        const seeded = vector.seeded();
        seedPark(fixture.store, seeded);
        const result = recoverQueueParks(fixture.store, {
          nowIso: NOW_ISO,
          nowMs: NOW_MS,
          context: vector.context,
          fenceToken: `recover-clear-observed-${vector.name}`,
        });
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(result.value.recovered).toEqual([REF]);
        expect(result.value.stuck).toEqual([]);
        const parks = readQueueParks(fixture.store);
        expect(parks.ok).toBe(true);
        if (parks.ok) {
          const states = parks.records.map((record) => record.recoveryState);
          expect(states.filter((state) => state === "clear-observed")).toHaveLength(1);
          expect(states).toEqual(["clear-observed", "recovered"]);
          const marker = parks.records[0];
          expect(marker?.clearObservedAt).toBe(CLEAR_OBSERVED_AT);
          const latest = parks.records[parks.records.length - 1];
          expect(latest?.recoveryState).toBe("recovered");
          expect(latest?.clearObservedAt).toBe(CLEAR_OBSERVED_AT);
          expect(latest?.clearedAt).toBe(CLEAR_OBSERVED_AT);
          expect(latest?.recoveredAt).toBe(NOW_ISO);
        }
        const incidents = readQueueIncidents(fixture.store);
        expect(incidents.ok).toBe(true);
        if (incidents.ok) {
          const recoveries = incidents.records.filter(
            (incident) => incident.type === "park-auto-recovery",
          );
          expect(recoveries).toHaveLength(1);
          const evidence = new Map(
            (recoveries[0]?.evidence ?? []).map((entry) => [entry.key, entry.value]),
          );
          expect(evidence.get("condition")).toBe(seeded.conditionType);
          expect(evidence.get("clearObservedAt")).toBe(CLEAR_OBSERVED_AT);
          expect(evidence.get("evaluatedAt")).toBe(NOW_ISO);
          expect(evidence.get("observationGapMs")).toMatch(/^\d+$/u);
          expect(evidence.get("observationGapMs")).toBe(
            String(NOW_MS - Date.parse(CLEAR_OBSERVED_AT)),
          );
        }
      } finally {
        removeRoot(fixture.root);
      }
    }, 30_000);
  }

  test("a failed recovery append reports the ref stuck and leaves the seeded clear-observed marker latest", () => {
    const fixture = makeAuditStore("gh545-clear-recovery-append-failed");
    try {
      seedEntry(fixture.store);
      const seeded = clearObservedPark("provider-window", {
        expiresAt: "2026-11-07T09:00:00Z",
      });
      seedPark(fixture.store, seeded);
      const armed = armAppendFailure(fixture.edge, 1);
      try {
        const result = recoverQueueParks(fixture.store, {
          nowIso: NOW_ISO,
          nowMs: NOW_MS,
          context,
          fenceToken: "recover-clear-observed-append-failed",
        });
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(result.value.recovered).toEqual([]);
        expect(result.value.stuck).toEqual([REF]);
      } finally {
        armed.restore();
      }
      const parks = readQueueParks(fixture.store);
      expect(parks.ok).toBe(true);
      if (parks.ok) {
        expect(parks.records.map((record) => record.recoveryState)).toEqual(["clear-observed"]);
        const latest = parks.records[parks.records.length - 1];
        expect(latest?.recoveryState).toBe("clear-observed");
        expect(latest?.clearObservedAt).toBe(CLEAR_OBSERVED_AT);
        expect(latest?.evaluatedAt).toBe(CLEAR_OBSERVED_AT);
      }
      const incidents = readQueueIncidents(fixture.store);
      expect(incidents.ok).toBe(true);
      if (incidents.ok) {
        expect(
          incidents.records.filter((incident) => incident.type === "park-auto-recovery"),
        ).toHaveLength(0);
      }
    } finally {
      removeRoot(fixture.root);
    }
  }, 30_000);
});

describe("GH-545 TC-04 a clear-observed park whose condition is not clear stays stuck", () => {
  const vectors = [
    {
      name: "provider-window",
      seeded: () => clearObservedPark("provider-window", { expiresAt: "2026-11-07T11:00:00Z" }),
      context: { providerAvailable: true, leaseHeldRepositories: [] as string[] },
    },
    {
      name: "provider-quota",
      seeded: () => clearObservedPark("provider-quota"),
      context: { providerAvailable: false, leaseHeldRepositories: [] as string[] },
    },
    {
      name: "preemption",
      seeded: () => clearObservedPark("preemption"),
      context: { providerAvailable: true, leaseHeldRepositories: [REPO] },
    },
  ] as const;

  for (const vector of vectors) {
    test(`${vector.name}: read evaluation is stuck with the finding, the pass appends nothing, and the claim is refused`, () => {
      const fixture = makeAuditStore(`gh545-stuck-${vector.name}`);
      try {
        seedEntry(fixture.store);
        const seeded = vector.seeded();
        seedPark(fixture.store, seeded);
        const pass = readQueueParkPass(fixture.store, NOW_MS, vector.context);
        expect(pass.ok).toBe(true);
        if (pass.ok) {
          expect(pass.pass.evaluations[REF]?.state).toBe("stuck");
          expect(
            pass.pass.findings.some(
              (finding) => finding.code === "queue.park-condition-stuck" && finding.ref === REF,
            ),
          ).toBe(true);
        }
        const before = readQueueParks(fixture.store);
        expect(before.ok).toBe(true);
        const beforeCount = before.ok ? before.records.length : -1;
        const result = recoverQueueParks(fixture.store, {
          nowIso: NOW_ISO,
          nowMs: NOW_MS,
          context: vector.context,
          fenceToken: `recover-stuck-observed-${vector.name}`,
        });
        expect(result.ok).toBe(true);
        if (result.ok) {
          expect(result.value.stuck).toEqual([REF]);
          expect(result.value.recovered).toEqual([]);
        }
        const after = readQueueParks(fixture.store);
        expect(after.ok ? after.records.length : -1).toBe(beforeCount);
        const facts = makeFacts([
          {
            ref: REF,
            repository: REPO,
            park: { state: "stuck", cause: seeded.cause },
          },
        ]);
        expect(evaluateClaimPreconditions(facts, REF)).toMatchObject({
          ok: false,
          code: "queue.park-condition-stuck",
        });
      } finally {
        removeRoot(fixture.root);
      }
    }, 30_000);
  }
});
