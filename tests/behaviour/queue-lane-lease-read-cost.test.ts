/**
 * GH-630 — bounded fenced queue reads. A claim, mutation, lease reconcile and
 * closeout apply removal read live queue state under the root fence from a
 * bounded recent-record tail reconciled against the pre-fence snapshot, verify
 * appends from one bounded post-append tail read, bridge fresh/zero-match
 * families, and fail closed deterministically on an unbridged tail.
 *
 * GH-412 TC-LANELEASE-003 — the claim's read posture: one verified snapshot
 * lease read, the delivered classification, and at most one lane-sync family
 * read, with no per-key loop and no second store read. Counted store.
 */
import { describe, expect, test } from "bun:test";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import {
  addQueueDependency,
  appendDispatchLane,
  appendDispatchLaneSync,
  claimDispatchLease,
  claimQueueLease,
  declareQueueEntry,
  queueEntryRecordKey,
  queueGraphDocumentPath,
  queueLeaseRecordKey,
  queueRemovalForCloseout,
  readActiveLeases,
  readQueueFold,
  readQueueLeases,
  reconcileQueueLeases,
  recoverQueueParks,
  removeQueueEntry,
} from "../../packages/core/src/app/index";
import {
  DISPATCH_LANE_PAYLOAD_SCHEMA,
  type DispatchLaneRecord,
  LOCAL_CALLER_PRINCIPAL,
  QUEUE_ENTRY_RECORD_KIND,
  QUEUE_ENTRY_SCHEMA,
  QUEUE_LEASE_RECORD_KIND,
  QUEUE_LEASE_SCHEMA,
  QUEUE_REMOVAL_RECORD_KIND,
  STATE_SCHEMA_VERSION,
  type StateAppendOutcome,
  type StateAppendRequest,
  type StateFenceHandle,
  type StateStorePort,
} from "../../packages/core/src/contracts/index";
import {
  createSingleStateStore,
  type StateRuntimeEdge,
  sealActiveSegment,
} from "../../packages/core/src/state/index";
import { countStore } from "../fixtures/dispatch/attempts-harness";
import {
  createTestEdge,
  independentChecksum,
  ledgerPath,
  ledgerText,
  makeAuditStore,
  makeIdentity,
  makeTempRoot,
  removeRoot,
  type TestClock,
} from "../fixtures/state/harness";

const NOW_ISO = "2026-11-28T10:00:00Z";
const NOW_MS = Date.parse(NOW_ISO);
const OLD_ISO = "2026-11-01T00:00:00Z";
const OLD_MS = Date.parse(OLD_ISO);
const REPO = "github.com/acme/widgets";
const HISTORY_REPO = "github.com/history/repo";
const HISTORY_COUNT = 10_000;
const CLAIM_BOUND = 5 * 262_144;
const MUTATION_BOUND = 4 * 262_144;
const RECONCILE_BOUND = 4 * 262_144;
const CLOSEOUT_BOUND = 4 * 262_144;
const TTL_MS = 90_000;

let ordinal = 0;
const token = (prefix: string): string => {
  ordinal += 1;
  return `${prefix}-${ordinal}`;
};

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

describe("TC-LANELEASE-003 one claim costs one snapshot read and at most one sync read", () => {
  test("a lane claim reads the store at most four times and appends once", () => {
    const fixture = makeAuditStore("gh412-read-cost");
    seed(fixture.store, "GH-100");
    const counted = countStore(fixture.store);
    const claimed = claimQueueLease(counted.store, {
      ref: "GH-100",
      holder: "dispatch",
      runner: "dispatch",
      weightClass: "standard",
      nowIso: NOW_ISO,
      nowMs: NOW_MS,
      fenceToken: "claim-a",
      noRenewal: true,
      lane: { maxConcurrentLanes: 2, minPaidBalancePerLane: 0 },
    });
    expect(claimed.ok).toBe(true);
    // The delivered entry fold, the one verified lease snapshot, and the one
    // lane-sync family read; no per-lane and no per-key loop.
    expect(counted.counters.readRecords).toBeLessThanOrEqual(6);
    expect(counted.counters.append).toBe(1);
    expect(counted.counters.acquireFence).toBe(1);
    expect(counted.counters.releaseFence).toBe(1);
  });

  test("a refused claim appends nothing and does not grow the read count", () => {
    const fixture = makeAuditStore("gh412-read-cost-refused");
    seed(fixture.store, "GH-100");
    seed(fixture.store, "GH-101");
    const first = claimQueueLease(fixture.store, {
      ref: "GH-100",
      holder: "dispatch",
      runner: "dispatch",
      weightClass: "standard",
      nowIso: NOW_ISO,
      nowMs: NOW_MS,
      fenceToken: "claim-a",
      noRenewal: true,
      lane: { maxConcurrentLanes: 1, minPaidBalancePerLane: 0 },
    });
    expect(first.ok).toBe(true);
    const counted = countStore(fixture.store);
    const refused = claimQueueLease(counted.store, {
      ref: "GH-101",
      holder: "dispatch",
      runner: "dispatch",
      weightClass: "standard",
      nowIso: NOW_ISO,
      nowMs: NOW_MS,
      fenceToken: "claim-b",
      noRenewal: true,
      lane: { maxConcurrentLanes: 1, minPaidBalancePerLane: 0 },
    });
    expect(refused.ok).toBe(false);
    expect(counted.counters.append).toBe(0);
    expect(counted.counters.readRecords).toBeLessThanOrEqual(6);
  });

  test("the lane-sync family is read once however many records it holds", () => {
    const fixture = makeAuditStore("gh412-read-cost-family");
    seed(fixture.store, "GH-100");
    for (const outcome of ["up-to-date", "conflicted"] as const) {
      const appended = appendDispatchLaneSync(fixture.store, `seed-${outcome}`, {
        schema: "delivery.dispatch.lane-sync.v1",
        ref: "GH-100",
        repository: REPO,
        branch: "feat/GH-100/x",
        baseRef: "main-tools",
        baseHead: "1111111111111111111111111111111111111111",
        headBefore: "2222222222222222222222222222222222222222",
        outcome,
        ...(outcome === "conflicted" ? { paths: ["src/a.ts"], pathsTotal: 1 } : {}),
        recordedAt: NOW_ISO,
      });
      expect(appended.ok).toBe(true);
    }
    const counted = countStore(fixture.store);
    const claimed = claimQueueLease(counted.store, {
      ref: "GH-100",
      holder: "dispatch",
      runner: "dispatch",
      weightClass: "standard",
      nowIso: NOW_ISO,
      nowMs: NOW_MS,
      fenceToken: "claim-a",
      noRenewal: true,
      lane: { maxConcurrentLanes: 2, minPaidBalancePerLane: 0 },
    });
    expect(claimed.ok).toBe(true);
    expect(counted.counters.readRecords).toBeLessThanOrEqual(6);
  });
});

/* ------------------------------------------------------------------------- */
/* GH-630 recording fixture and bounded-read cases                            */
/* ------------------------------------------------------------------------- */

type FenceSegment = {
  readRecords: number;
  readRecentRecords: number;
  appendCalls: number;
  appendBatchCalls: number;
  replaceDocument: number;
  readTailBytes: number;
  readTailCalls: number;
  recentPrefixes: string[];
};

type InstrumentState = {
  depth: number;
  segments: FenceSegment[];
  total: {
    readRecords: number;
    readRecentRecords: number;
    append: number;
    appendBatch: number;
    replaceDocument: number;
    acquireFence: number;
    releaseFence: number;
  };
  fenceHoldsMs: number[];
  fenceStartedAt: number;
  events: Array<{ readonly type: string; readonly fenced: boolean; readonly prefix?: string }>;
};

const emptySegment = (): FenceSegment => ({
  readRecords: 0,
  readRecentRecords: 0,
  appendCalls: 0,
  appendBatchCalls: 0,
  replaceDocument: 0,
  readTailBytes: 0,
  readTailCalls: 0,
  recentPrefixes: [],
});

const emptyTotal = (): InstrumentState["total"] => ({
  readRecords: 0,
  readRecentRecords: 0,
  append: 0,
  appendBatch: 0,
  replaceDocument: 0,
  acquireFence: 0,
  releaseFence: 0,
});

type RecordingFixture = {
  readonly root: string;
  readonly identity: ReturnType<typeof makeIdentity>;
  readonly clock: TestClock;
  readonly edge: StateRuntimeEdge;
  readonly store: StateStorePort;
  readonly recordedStore: StateStorePort;
  readonly state: InstrumentState;
  readonly reset: () => void;
  readonly dispose: () => void;
};

const createRecordingFixture = (label: string): RecordingFixture => {
  const root = makeTempRoot(`gh630-${label}`);
  const identity = makeIdentity(root, {
    workspaceId: `gh630-${label}`,
    fenceNamespace: `fence-gh630-${label}`,
  });
  const clock: TestClock = { value: NOW_MS };
  const baseEdge = createTestEdge({ clock });
  const state: InstrumentState = {
    depth: 0,
    segments: [],
    total: emptyTotal(),
    fenceHoldsMs: [],
    fenceStartedAt: 0,
    events: [],
  };
  const currentSegment = (): FenceSegment | undefined =>
    state.depth > 0 ? state.segments[state.segments.length - 1] : undefined;
  const edge: StateRuntimeEdge = new Proxy(baseEdge, {
    get(target, property) {
      if (property === "readTail") {
        return (path: string, maxBytes: number) => {
          const text = target.readTail(path, maxBytes);
          if (state.depth > 0) {
            const bytes = Buffer.byteLength(text, "utf8");
            const segment = currentSegment();
            if (segment !== undefined) {
              segment.readTailBytes += bytes;
              segment.readTailCalls += 1;
            }
          }
          return text;
        };
      }
      const value: unknown = Reflect.get(target, property, target);
      return typeof value === "function"
        ? (value as (...args: readonly unknown[]) => unknown).bind(target)
        : value;
    },
  });
  const baseStore = createSingleStateStore(identity, { driver: "jsonl", edge });
  const recordedStore: StateStorePort = new Proxy(baseStore, {
    get(target, property) {
      if (property === "readRecords") {
        return (...args: Parameters<StateStorePort["readRecords"]>) => {
          state.total.readRecords += 1;
          const segment = currentSegment();
          if (segment !== undefined) segment.readRecords += 1;
          state.events.push({
            type: "readRecords",
            fenced: state.depth > 0,
            ...(args[0] === undefined ? {} : { prefix: args[0] }),
          });
          return target.readRecords(...args);
        };
      }
      if (property === "readRecentRecords") {
        const reader = target.readRecentRecords;
        if (reader === undefined) return undefined;
        return (...args: Parameters<NonNullable<StateStorePort["readRecentRecords"]>>) => {
          state.total.readRecentRecords += 1;
          const segment = currentSegment();
          if (segment !== undefined) {
            segment.readRecentRecords += 1;
            if (args[0] !== undefined) segment.recentPrefixes.push(args[0]);
          }
          state.events.push({
            type: "readRecentRecords",
            fenced: state.depth > 0,
            ...(args[0] === undefined ? {} : { prefix: args[0] }),
          });
          return reader.apply(target, args);
        };
      }
      if (property === "append") {
        return (handle: StateFenceHandle, request: StateAppendRequest) => {
          state.total.append += 1;
          const segment = currentSegment();
          if (segment !== undefined) segment.appendCalls += 1;
          state.events.push({ type: "append", fenced: state.depth > 0 });
          return target.append(handle, request);
        };
      }
      if (property === "appendBatch") {
        const batch = target.appendBatch;
        if (batch === undefined) return undefined;
        return (handle: StateFenceHandle, requests: readonly StateAppendRequest[]) => {
          state.total.appendBatch += 1;
          const segment = currentSegment();
          if (segment !== undefined) segment.appendBatchCalls += 1;
          state.events.push({ type: "append", fenced: state.depth > 0 });
          return batch.call(target, handle, requests);
        };
      }
      if (property === "replaceDocument") {
        return (
          handle: StateFenceHandle,
          request: Parameters<StateStorePort["replaceDocument"]>[1],
        ) => {
          state.total.replaceDocument += 1;
          const segment = currentSegment();
          if (segment !== undefined) segment.replaceDocument += 1;
          state.events.push({ type: "replaceDocument", fenced: state.depth > 0 });
          return target.replaceDocument(handle, request);
        };
      }
      if (property === "acquireFence") {
        return (fenceToken: string, workItemRef?: string) => {
          state.total.acquireFence += 1;
          state.events.push({ type: "acquireFence", fenced: state.depth > 0 });
          const outcome =
            workItemRef === undefined
              ? target.acquireFence(fenceToken)
              : target.acquireFence(fenceToken, workItemRef);
          if (outcome.ok) {
            state.depth += 1;
            state.segments.push(emptySegment());
            if (state.depth === 1) state.fenceStartedAt = performance.now();
          }
          return outcome;
        };
      }
      if (property === "releaseFence") {
        return (handle: StateFenceHandle) => {
          state.total.releaseFence += 1;
          state.events.push({ type: "releaseFence", fenced: state.depth > 0 });
          const outcome = target.releaseFence(handle);
          if (outcome.ok) {
            if (state.depth === 1) {
              state.fenceHoldsMs.push(performance.now() - state.fenceStartedAt);
            }
            if (state.depth > 0) state.depth -= 1;
          }
          return outcome;
        };
      }
      const value: unknown = Reflect.get(target, property, target);
      return typeof value === "function"
        ? (value as (...args: readonly unknown[]) => unknown).bind(target)
        : value;
    },
  });
  const reset = (): void => {
    state.depth = 0;
    state.segments.length = 0;
    state.total = emptyTotal();
    state.fenceHoldsMs.length = 0;
    state.events.length = 0;
  };
  return {
    root,
    identity,
    clock,
    edge,
    store: baseStore,
    recordedStore,
    state,
    reset,
    dispose: () => removeRoot(root),
  };
};

const requireOk = <T extends { readonly ok: boolean }>(
  value: T,
): Extract<T, { readonly ok: true }> => {
  if (!value.ok) throw new Error(`unexpected failure: ${JSON.stringify(value)}`);
  return value as Extract<T, { readonly ok: true }>;
};

const historyLeasePayload = (index: number) => ({
  schema: QUEUE_LEASE_SCHEMA,
  leaseId: `history-lease-${index}`,
  scope: "repo-exclusive" as const,
  repository: HISTORY_REPO,
  holder: "history",
  ref: "GH-100",
  runner: "history",
  weightClass: "standard" as const,
  operation: "released" as const,
  acquiredAt: OLD_ISO,
  heartbeatAt: OLD_ISO,
  ttlMs: TTL_MS,
  recordedAt: OLD_ISO,
});

const seedHistoryLedger = (fixture: RecordingFixture, count: number): void => {
  const entryPayload = {
    schema: QUEUE_ENTRY_SCHEMA,
    ref: "GH-100",
    repository: REPO,
    repositoryRoot: "/work/widgets",
    priority: 1,
    recordedAt: OLD_ISO,
    callerPrincipal: LOCAL_CALLER_PRINCIPAL,
  };
  const lines: string[] = [
    JSON.stringify({
      schemaVersion: STATE_SCHEMA_VERSION,
      kind: QUEUE_ENTRY_RECORD_KIND,
      key: queueEntryRecordKey("GH-100"),
      sequence: 1,
      checksum: independentChecksum(entryPayload),
      payload: entryPayload,
    }),
  ];
  for (let index = 1; index <= count; index += 1) {
    const payload = historyLeasePayload(index);
    lines.push(
      JSON.stringify({
        schemaVersion: STATE_SCHEMA_VERSION,
        kind: QUEUE_LEASE_RECORD_KIND,
        key: queueLeaseRecordKey(HISTORY_REPO),
        sequence: index + 1,
        checksum: independentChecksum(payload),
        payload,
      }),
    );
  }
  writeFileSync(ledgerPath(fixture.identity), `${lines.join("\n")}\n`, { mode: 0o600 });
};

const seedLiveState = (fixture: RecordingFixture, count: number): void => {
  seedHistoryLedger(fixture, count);
  const store = fixture.store;
  const declared200 = declareQueueEntry(store, {
    ref: "GH-200",
    repository: REPO,
    repositoryRoot: "/work/widgets",
    priority: 2,
    recordedAt: NOW_ISO,
    fenceToken: token("seed-entry-200"),
  });
  requireOk(declared200);
  const dependency = addQueueDependency(store, {
    ref: "GH-200",
    onRef: "GH-100",
    recordedAt: NOW_ISO,
    fenceToken: token("seed-dep-200"),
  });
  requireOk(dependency);
  const declared900 = declareQueueEntry(store, {
    ref: "GH-900",
    repository: REPO,
    repositoryRoot: "/work/widgets",
    priority: 3,
    recordedAt: NOW_ISO,
    fenceToken: token("seed-entry-900"),
  });
  requireOk(declared900);
  const removed900 = removeQueueEntry(store, {
    ref: "GH-900",
    reason: "abandoned",
    recordedAt: NOW_ISO,
    nowMs: NOW_MS,
    fenceToken: token("seed-remove-900"),
  });
  requireOk(removed900);
  const declared300 = declareQueueEntry(store, {
    ref: "GH-300",
    repository: REPO,
    repositoryRoot: "/work/widgets",
    priority: 4,
    recordedAt: NOW_ISO,
    fenceToken: token("seed-entry-300"),
  });
  requireOk(declared300);
  const oldLease = claimQueueLease(store, {
    ref: "GH-200",
    holder: "old-holder",
    runner: "old-runner",
    weightClass: "standard",
    ttlMs: TTL_MS,
    nowIso: OLD_ISO,
    nowMs: OLD_MS,
    fenceToken: token("seed-old-lease"),
    lane: { maxConcurrentLanes: 2, minPaidBalancePerLane: 0 },
  });
  requireOk(oldLease);
};

const claimRequest = (fenceToken: string) => ({
  ref: "GH-100",
  holder: "dispatch",
  runner: "dispatch",
  weightClass: "standard" as const,
  nowIso: NOW_ISO,
  nowMs: NOW_MS,
  fenceToken,
  noRenewal: true,
  lane: { maxConcurrentLanes: 2, minPaidBalancePerLane: 0 },
});

const laneClaimsMatch = (fixture: RecordingFixture, control: RecordingFixture): void => {
  const fixtureOutcome = claimQueueLease(fixture.recordedStore, claimRequest(token("claim-cost")));
  expect(fixtureOutcome.ok).toBe(true);
  const fixtureSegment = fixture.state.segments[0];
  expect(fixtureSegment).toBeDefined();
  if (fixtureSegment === undefined) return;
  expect(fixtureSegment.readRecords).toBe(0);
  expect(fixtureSegment.readRecentRecords).toBeLessThanOrEqual(4);
  expect(fixtureSegment.readRecentRecords).toBeGreaterThan(0);
  expect(fixtureSegment.readTailCalls).toBeLessThanOrEqual(5);
  expect(fixtureSegment.readTailBytes).toBeLessThanOrEqual(CLAIM_BOUND);
  expect(fixture.state.fenceHoldsMs[0] ?? Infinity).toBeLessThan(500);

  const controlOutcome = claimQueueLease(control.recordedStore, claimRequest(token("claim-cost")));
  expect(controlOutcome.ok).toBe(true);
  expect(controlOutcome).toEqual(fixtureOutcome);
  const controlSegment = control.state.segments[0];
  expect(controlSegment).toBeDefined();
  if (controlSegment === undefined) return;
  expect(controlSegment.readRecords).toBe(0);
  expect(fixtureSegment.readRecentRecords).toBe(controlSegment.readRecentRecords);
  expect(controlSegment.readTailCalls).toBeLessThanOrEqual(5);
  expect(controlSegment.readTailBytes).toBeLessThanOrEqual(CLAIM_BOUND);
  expect(control.state.fenceHoldsMs[0] ?? Infinity).toBeLessThan(500);
};

const mutationsMatch = (fixture: RecordingFixture, control: RecordingFixture): void => {
  const request = (fenceToken: string) => ({
    ref: "GH-500",
    repository: REPO,
    repositoryRoot: "/work/widgets",
    priority: 5,
    recordedAt: NOW_ISO,
    fenceToken,
  });
  const fixtureOutcome = declareQueueEntry(fixture.recordedStore, request(token("mutate-cost")));
  expect(fixtureOutcome.ok).toBe(true);
  const fixtureSegment = fixture.state.segments[0];
  expect(fixtureSegment).toBeDefined();
  if (fixtureSegment === undefined) return;
  expect(fixtureSegment.readRecords).toBe(0);
  expect(fixtureSegment.readRecentRecords).toBeLessThanOrEqual(2);
  expect(fixtureSegment.readRecentRecords).toBeGreaterThan(0);
  expect(fixtureSegment.readTailCalls).toBeLessThanOrEqual(4);
  expect(fixtureSegment.readTailBytes).toBeLessThanOrEqual(MUTATION_BOUND);
  expect(fixture.state.fenceHoldsMs[0] ?? Infinity).toBeLessThan(500);

  const controlOutcome = declareQueueEntry(control.recordedStore, request(token("mutate-cost")));
  expect(controlOutcome.ok).toBe(true);
  expect(controlOutcome).toEqual(fixtureOutcome);
  const controlSegment = control.state.segments[0];
  expect(controlSegment).toBeDefined();
  if (controlSegment === undefined) return;
  expect(controlSegment.readRecords).toBe(0);
  expect(fixtureSegment.readRecentRecords).toBe(controlSegment.readRecentRecords);
  expect(controlSegment.readTailCalls).toBeLessThanOrEqual(4);
  expect(controlSegment.readTailBytes).toBeLessThanOrEqual(MUTATION_BOUND);
  expect(control.state.fenceHoldsMs[0] ?? Infinity).toBeLessThan(500);
};

const liveStateOf = (store: StateStorePort, historyCount: number) => {
  const fold = requireOk(readQueueFold(store)).value;
  const refs = fold.entries.map((entry) => entry.ref).sort();
  expect(refs).toEqual(expect.arrayContaining(["GH-100", "GH-200", "GH-300"]));
  expect(refs).not.toContain("GH-900");
  expect(fold.entries.find((entry) => entry.ref === "GH-200")?.edges ?? []).toContain("GH-100");
  const removals = requireOk(readQueueFold(store)).value;
  expect(removals.entries.some((entry) => entry.ref === "GH-900")).toBe(false);
  const leases = requireOk(readQueueLeases(store));
  expect(leases.records.length).toBeGreaterThanOrEqual(historyCount);
  const active = requireOk(readActiveLeases(store, NOW_MS));
  const activeKeys = active.active.map((lease) => `${lease.repository}\u0000${lease.ref}`);
  expect(new Set(activeKeys).size).toBe(activeKeys.length);
  expect(active.active.some((lease) => lease.repository === HISTORY_REPO)).toBe(false);
  expect(
    active.active.some((lease) => lease.ref === "GH-200" && lease.holder === "old-holder"),
  ).toBe(true);
  expect(active.active.some((lease) => lease.ref === "GH-100" && lease.holder === "dispatch")).toBe(
    true,
  );
  // Removal presence: the removal record still names GH-900 even though the
  // live fold hides the entry.
  const raw = requireOk(store.readRecords());
  expect(
    raw.value.records.some(
      (record) => record.kind === QUEUE_REMOVAL_RECORD_KIND && record.key.endsWith("GH-900"),
    ),
  ).toBe(true);
};

describe("TC-01 bounded under-fence live read on 10,000 lease history and control", () => {
  test("a lane claim and a mutation make zero whole reads, equal bounded recent reads and constant tail bytes", () => {
    const fixture = createRecordingFixture("tc01-large");
    const control = createRecordingFixture("tc01-control");
    try {
      seedLiveState(fixture, HISTORY_COUNT);
      seedLiveState(control, 0);

      fixture.reset();
      laneClaimsMatch(fixture, control);
      liveStateOf(fixture.store, HISTORY_COUNT + 2);
      fixture.reset();
      control.reset();
      mutationsMatch(fixture, control);
      liveStateOf(fixture.store, HISTORY_COUNT + 2);
    } finally {
      fixture.dispose();
      control.dispose();
    }
  }, 30_000);
});

describe("TC-02 append verification under the held fence", () => {
  test("a mutation verifies from one bounded post-append tail read and catches a dropped append as state.store.torn", () => {
    const fixture = createRecordingFixture("tc02-mutation");
    try {
      seedHistoryLedger(fixture, 0);
      fixture.reset();
      const declared = declareQueueEntry(fixture.recordedStore, {
        ref: "GH-501",
        repository: REPO,
        repositoryRoot: "/work/widgets",
        priority: 1,
        recordedAt: NOW_ISO,
        fenceToken: token("tc02-mutation"),
      });
      expect(declared.ok).toBe(true);
      const segment = fixture.state.segments[0];
      expect(segment).toBeDefined();
      if (segment === undefined) return;
      expect(segment.readRecords).toBe(0);
      expect(segment.readRecentRecords).toBe(2);
      const appendEvent = fixture.state.events.findLastIndex(
        (event) => event.type === "append" && event.fenced,
      );
      const replaceEvent = fixture.state.events.findLastIndex(
        (event) => event.type === "replaceDocument" && event.fenced,
      );
      const recentEvents = fixture.state.events.flatMap((event, index) =>
        event.type === "readRecentRecords" && event.fenced ? [index] : [],
      );
      expect(appendEvent).toBeGreaterThan(0);
      expect(replaceEvent).toBeGreaterThan(appendEvent);
      expect(recentEvents.some((index) => index > appendEvent && index < replaceEvent)).toBe(true);
    } finally {
      fixture.dispose();
    }

    const dropped = createRecordingFixture("tc02-dropped");
    try {
      seed(dropped.store, "GH-502");
      const ledgerBefore = ledgerText(dropped.identity);
      const documentBefore = readFileSync(queueGraphDocumentPath(dropped.identity), "utf8");
      let appendCalls = 0;
      let replaceCalls = 0;
      const dropping = new Proxy(dropped.store, {
        get(target, property) {
          if (property === "append") {
            return (handle: StateFenceHandle, request: StateAppendRequest) => {
              if (request.kind === QUEUE_REMOVAL_RECORD_KIND) {
                appendCalls += 1;
                const value: StateAppendOutcome = {
                  sequence: 99_999,
                  checksum: "dropped",
                  path: "dropped",
                };
                return { ok: true as const, value };
              }
              return target.append(handle, request);
            };
          }
          if (property === "replaceDocument") {
            return (
              handle: StateFenceHandle,
              request: Parameters<StateStorePort["replaceDocument"]>[1],
            ) => {
              replaceCalls += 1;
              return target.replaceDocument(handle, request);
            };
          }
          const value: unknown = Reflect.get(target, property, target);
          return typeof value === "function"
            ? (value as (...args: readonly unknown[]) => unknown).bind(target)
            : value;
        },
      });
      const removed = removeQueueEntry(dropping, {
        ref: "GH-502",
        reason: "abandoned",
        recordedAt: NOW_ISO,
        nowMs: NOW_MS,
        fenceToken: token("tc02-dropped"),
      });
      expect(removed.ok).toBe(false);
      if (removed.ok) return;
      expect(removed.kind).toBe("state");
      expect(removed.code).toBe("state.store.torn");
      expect(removed.location.path.length).toBeGreaterThan(0);
      expect(removed.location.record).toBe(99_999);
      expect(appendCalls).toBe(1);
      expect(replaceCalls).toBe(0);
      expect(ledgerText(dropped.identity)).toBe(ledgerBefore);
      expect(readFileSync(queueGraphDocumentPath(dropped.identity), "utf8")).toBe(documentBefore);
    } finally {
      dropped.dispose();
    }
  });
});

describe("TC-09 malformed queue entry classification on the bounded park recovery path", () => {
  test("a valid-checksum queue.entry with payload schema wrong.schema fails recoverQueueParks closed", () => {
    const fixture = createRecordingFixture("tc09-malformed-entry");
    try {
      const payload = {
        schema: "wrong.schema",
        ref: "GH-100",
        repository: REPO,
        repositoryRoot: "/work/widgets",
        priority: 1,
        recordedAt: OLD_ISO,
        callerPrincipal: LOCAL_CALLER_PRINCIPAL,
      };
      const line = JSON.stringify({
        schemaVersion: STATE_SCHEMA_VERSION,
        kind: QUEUE_ENTRY_RECORD_KIND,
        key: queueEntryRecordKey("GH-100"),
        sequence: 1,
        checksum: independentChecksum(payload),
        payload,
      });
      writeFileSync(ledgerPath(fixture.identity), `${line}\n`, { mode: 0o600 });
      const ledgerBefore = ledgerText(fixture.identity);
      const outcome = recoverQueueParks(fixture.recordedStore, {
        nowIso: NOW_ISO,
        nowMs: NOW_MS,
        context: { providerAvailable: true, leaseHeldRepositories: [] },
        fenceToken: token("tc09-recover"),
      });
      expect(outcome.ok).toBe(false);
      if (outcome.ok) return;
      expect(outcome.kind).toBe("state");
      expect(outcome.code).toBe("state.schema.mismatch");
      expect(fixture.state.total.append).toBe(0);
      expect(fixture.state.total.appendBatch).toBe(0);
      expect(fixture.state.total.replaceDocument).toBe(0);
      expect(ledgerText(fixture.identity)).toBe(ledgerBefore);
    } finally {
      fixture.dispose();
    }
  });
});

describe("TC-04 competing lease appended between the pre-read and claim acquisition", () => {
  test("the fenced reconciliation observes the competing lease and refuses queue.single-flight inside the fence", async () => {
    const fixture = createRecordingFixture("tc04-competing");
    try {
      seed(fixture.store, "GH-100");
      let injected = false;
      let fenceOpen = false;
      const events: string[] = [];
      const competingStore = new Proxy(fixture.store, {
        get(target, property) {
          if (property === "acquireFence") {
            return (fenceToken: string) => {
              events.push("acquire");
              if (!injected) {
                injected = true;
                const competing = claimQueueLease(target, {
                  ref: "GH-100",
                  holder: "competitor",
                  runner: "competitor",
                  weightClass: "standard",
                  ttlMs: TTL_MS,
                  nowIso: NOW_ISO,
                  nowMs: NOW_MS,
                  fenceToken: token("tc04-competitor"),
                });
                expect(competing.ok).toBe(true);
                events.push("injected");
              }
              const outcome = target.acquireFence(fenceToken);
              if (outcome.ok) fenceOpen = true;
              return outcome;
            };
          }
          if (property === "releaseFence") {
            return (handle: StateFenceHandle) => {
              const outcome = target.releaseFence(handle);
              if (outcome.ok) {
                events.push("release");
                fenceOpen = false;
              }
              return outcome;
            };
          }
          if (property === "readRecentRecords") {
            const reader = target.readRecentRecords;
            if (reader === undefined) return undefined;
            return (...args: Parameters<NonNullable<StateStorePort["readRecentRecords"]>>) => {
              events.push(fenceOpen ? "recent-open" : "recent-closed");
              return reader.apply(target, args);
            };
          }
          if (property === "readRecords") {
            return (...args: Parameters<StateStorePort["readRecords"]>) => {
              events.push(fenceOpen ? "whole-open" : "whole-closed");
              return target.readRecords(...args);
            };
          }
          if (property === "append") {
            return (handle: StateFenceHandle, request: StateAppendRequest) => {
              events.push(fenceOpen ? "append-open" : "append-closed");
              return target.append(handle, request);
            };
          }
          if (property === "replaceDocument") {
            return (
              handle: StateFenceHandle,
              request: Parameters<StateStorePort["replaceDocument"]>[1],
            ) => {
              events.push(fenceOpen ? "replace-open" : "replace-closed");
              return target.replaceDocument(handle, request);
            };
          }
          const value: unknown = Reflect.get(target, property, target);
          return typeof value === "function"
            ? (value as (...args: readonly unknown[]) => unknown).bind(target)
            : value;
        },
      });
      const refused = await claimDispatchLease(competingStore, {
        ref: "GH-100",
        nowIso: () => NOW_ISO,
        nowMs: () => NOW_MS,
        fenceToken: token("tc04-outer"),
        lane: { maxConcurrentLanes: 2, minPaidBalancePerLane: 0 },
      });
      expect(refused.ok).toBe(false);
      if (refused.ok) return;
      expect(refused.kind).toBe("queue");
      expect(refused.code).toBe("queue.single-flight");
      expect(refused.holder).toBe("competitor");
      expect(events).not.toContain("append-open");
      expect(events).not.toContain("replace-open");
      expect(events).not.toContain("whole-open");
      const injectedIndex = events.indexOf("injected");
      const recentOpenIndex = events.indexOf("recent-open");
      const releaseIndex = events.indexOf("release");
      expect(injectedIndex).toBeGreaterThan(-1);
      expect(recentOpenIndex).toBeGreaterThan(injectedIndex);
      expect(releaseIndex).toBeGreaterThan(recentOpenIndex);
      // Re-deciding inside the fence used the live competing lease, not the
      // stale pre-read snapshot: zero appends landed for the dispatch claim.
      const leases = requireOk(readActiveLeases(fixture.store, NOW_MS));
      expect(leases.active.filter((lease) => lease.ref === "GH-100")).toHaveLength(1);
      expect(leases.active.find((lease) => lease.ref === "GH-100")?.holder).toBe("competitor");
    } finally {
      fixture.dispose();
    }
  });
});

describe("TC-06 reconcileQueueLeases and closeout apply on 10,000 lease history and control", () => {
  const seedReconcile = (fixture: RecordingFixture, count: number): void => {
    seedHistoryLedger(fixture, count);
    const store = fixture.store;
    requireOk(
      declareQueueEntry(store, {
        ref: "GH-777",
        repository: REPO,
        repositoryRoot: "/work/widgets",
        priority: 1,
        recordedAt: NOW_ISO,
        fenceToken: token("tc06-entry"),
      }),
    );
    requireOk(
      claimQueueLease(store, {
        ref: "GH-777",
        holder: "orphan",
        runner: "orphan-runner",
        weightClass: "standard",
        ttlMs: TTL_MS,
        nowIso: OLD_ISO,
        nowMs: OLD_MS,
        fenceToken: token("tc06-lease"),
      }),
    );
    requireOk(
      removeQueueEntry(store, {
        ref: "GH-777",
        reason: "landed",
        recordedAt: NOW_ISO,
        nowMs: NOW_MS,
        fenceToken: token("tc06-remove"),
      }),
    );
    const lane: DispatchLaneRecord = {
      schema: DISPATCH_LANE_PAYLOAD_SCHEMA,
      ref: "GH-888",
      repository: REPO,
      attemptId: "attempt-tc06",
      sessionId: "session-tc06",
      harnessKind: "opencode",
      owner: { processId: 1, startedAt: OLD_ISO },
      iterationOrdinal: 1,
      restartsConsumed: 0,
      state: "active",
      worktreePath: `/work/${REPO}-GH-888`,
      baseRef: "main-tools",
      recordedAt: OLD_ISO,
    };
    const appended = appendDispatchLane(store, token("tc06-lane"), lane);
    requireOk(appended);
  };

  test("reconcile reads queue and dispatch.lanes bounded and releases the same stale orphan lease", () => {
    const fixture = createRecordingFixture("tc06-reconcile-large");
    const control = createRecordingFixture("tc06-reconcile-control");
    try {
      seedReconcile(fixture, HISTORY_COUNT);
      seedReconcile(control, 0);
      fixture.reset();
      control.reset();
      const fixtureOutcome = reconcileQueueLeases(fixture.recordedStore, {
        nowMs: NOW_MS,
        nowIso: NOW_ISO,
        fenceToken: token("tc06-reconcile"),
      });
      expect(fixtureOutcome.ok).toBe(true);
      if (fixtureOutcome.ok) expect(fixtureOutcome.value.released).toEqual(["GH-777"]);
      const segment = fixture.state.segments[0];
      expect(segment).toBeDefined();
      if (segment === undefined) return;
      expect(segment.readRecords).toBe(0);
      expect(segment.readRecentRecords).toBeLessThanOrEqual(3);
      expect(segment.recentPrefixes).toContain("dispatch.lanes:");
      expect(segment.readTailCalls).toBeLessThanOrEqual(4);
      expect(segment.readTailBytes).toBeLessThanOrEqual(RECONCILE_BOUND);
      expect(fixture.state.fenceHoldsMs[0] ?? Infinity).toBeLessThan(500);

      const controlOutcome = reconcileQueueLeases(control.recordedStore, {
        nowMs: NOW_MS,
        nowIso: NOW_ISO,
        fenceToken: token("tc06-reconcile"),
      });
      expect(controlOutcome.ok).toBe(true);
      expect(controlOutcome).toEqual(fixtureOutcome);
      const controlSegment = control.state.segments[0];
      expect(controlSegment).toBeDefined();
      if (controlSegment === undefined) return;
      expect(controlSegment.readRecords).toBe(0);
      expect(segment.readRecentRecords).toBe(controlSegment.readRecentRecords);
      expect(controlSegment.readRecentRecords).toBeLessThanOrEqual(3);
      expect(controlSegment.readTailCalls).toBeLessThanOrEqual(4);
      expect(controlSegment.readTailBytes).toBeLessThanOrEqual(RECONCILE_BOUND);
      const active = requireOk(readActiveLeases(fixture.store, NOW_MS));
      expect(active.active.some((lease) => lease.ref === "GH-777")).toBe(false);
    } finally {
      fixture.dispose();
      control.dispose();
    }
  }, 30_000);

  test("closeout apply with the pre-fence snapshot reads at most two recent tails and removes the entry", () => {
    const fixture = createRecordingFixture("tc06-closeout-large");
    const control = createRecordingFixture("tc06-closeout-control");
    try {
      seedHistoryLedger(fixture, HISTORY_COUNT);
      seedHistoryLedger(control, 0);
      const snapshot = fixture.store.readRecords("queue.");
      expect(snapshot.ok).toBe(true);
      const controlSnapshot = control.store.readRecords("queue.");
      expect(controlSnapshot.ok).toBe(true);
      fixture.reset();
      control.reset();
      const runApply = (
        target: RecordingFixture,
        snap: typeof snapshot,
      ): ReturnType<typeof queueRemovalForCloseout> => {
        const held = requireOk(target.recordedStore.acquireFence(token("tc06-closeout-fence")));
        try {
          return queueRemovalForCloseout(target.recordedStore, {
            mode: "apply",
            workItemRef: "GH-100",
            mergedObserved: true,
            recordedAt: NOW_ISO,
            nowMs: NOW_MS,
            handle: held.value.handle,
            snapshot: snap,
          });
        } finally {
          target.recordedStore.releaseFence(held.value.handle);
        }
      };
      const fixtureOutcome = runApply(fixture, snapshot);
      expect(fixtureOutcome).toEqual({ outcome: "removed", ref: "GH-100", reason: "landed" });
      const segment = fixture.state.segments[0];
      expect(segment).toBeDefined();
      if (segment === undefined) return;
      expect(segment.readRecords).toBe(0);
      expect(segment.readRecentRecords).toBeLessThanOrEqual(2);
      expect(segment.readRecentRecords).toBe(2);
      expect(segment.readTailCalls).toBeLessThanOrEqual(4);
      expect(segment.readTailBytes).toBeLessThanOrEqual(CLOSEOUT_BOUND);
      expect(fixture.state.fenceHoldsMs[0] ?? Infinity).toBeLessThan(500);

      const controlOutcome = runApply(control, controlSnapshot);
      expect(controlOutcome).toEqual(fixtureOutcome);
      const controlSegment = control.state.segments[0];
      expect(controlSegment).toBeDefined();
      if (controlSegment === undefined) return;
      expect(controlSegment.readRecords).toBe(0);
      expect(controlSegment.readRecentRecords).toBe(segment.readRecentRecords);
      expect(controlSegment.readTailCalls).toBeLessThanOrEqual(4);
      expect(controlSegment.readTailBytes).toBeLessThanOrEqual(CLOSEOUT_BOUND);
      const fold = requireOk(readQueueFold(fixture.store)).value;
      expect(fold.entries.some((entry) => entry.ref === "GH-100")).toBe(false);
    } finally {
      fixture.dispose();
      control.dispose();
    }
  }, 30_000);
});

describe("TC-07 bridge acceptance and fail-closed bound", () => {
  test("a fresh-ledger first mutation bridges with snapshot G = 0 in one fence acquisition", () => {
    const fixture = createRecordingFixture("tc07-fresh");
    try {
      fixture.reset();
      const declared = declareQueueEntry(fixture.recordedStore, {
        ref: "GH-100",
        repository: REPO,
        repositoryRoot: "/work/widgets",
        priority: 1,
        recordedAt: NOW_ISO,
        fenceToken: token("tc07-fresh-mutation"),
      });
      expect(declared.ok).toBe(true);
      expect(fixture.state.segments).toHaveLength(1);
      const segment = fixture.state.segments[0];
      expect(segment).toBeDefined();
      if (segment === undefined) return;
      expect(segment.readRecords).toBe(0);
      expect(segment.readRecentRecords).toBeLessThanOrEqual(2);
      const fold = requireOk(readQueueFold(fixture.store)).value;
      expect(fold.entries.map((entry) => entry.ref)).toContain("GH-100");
    } finally {
      fixture.dispose();
    }
  });

  test("zero-match dispatch families beside an aligned queue tail bridge in one fence acquisition", () => {
    const fixture = createRecordingFixture("tc07-zero-match");
    try {
      seed(fixture.store, "GH-100");
      fixture.reset();
      const claimed = claimQueueLease(fixture.recordedStore, {
        ref: "GH-100",
        holder: "dispatch",
        runner: "dispatch",
        weightClass: "standard",
        nowIso: NOW_ISO,
        nowMs: NOW_MS,
        fenceToken: token("tc07-zero-claim"),
        noRenewal: true,
        lane: { maxConcurrentLanes: 2, minPaidBalancePerLane: 0 },
      });
      expect(claimed.ok).toBe(true);
      expect(fixture.state.segments).toHaveLength(1);
      const claimSegment = fixture.state.segments[0];
      expect(claimSegment).toBeDefined();
      if (claimSegment !== undefined) {
        expect(claimSegment.readRecords).toBe(0);
        expect(claimSegment.readRecentRecords).toBeLessThanOrEqual(4);
        expect(claimSegment.recentPrefixes).toContain("dispatch.lane-syncs:");
      }

      fixture.reset();
      const reconciled = reconcileQueueLeases(fixture.recordedStore, {
        nowMs: NOW_MS,
        nowIso: NOW_ISO,
        fenceToken: token("tc07-zero-reconcile"),
      });
      expect(reconciled.ok).toBe(true);
      expect(fixture.state.segments).toHaveLength(1);
      const reconcileSegment = fixture.state.segments[0];
      expect(reconcileSegment).toBeDefined();
      if (reconcileSegment !== undefined) {
        expect(reconcileSegment.readRecords).toBe(0);
        expect(reconcileSegment.readRecentRecords).toBeLessThanOrEqual(3);
        expect(reconcileSegment.recentPrefixes).toContain("dispatch.lanes:");
      }
    } finally {
      fixture.dispose();
    }
  });

  /**
   * Append more than one 256 KiB window of non-queue records followed by one
   * queue-prefixed record directly to the active ledger, simulating a concurrent
   * writer between the pre-fence snapshot and the fence acquisition. The tail
   * window then returns a non-empty queue family whose minimum sequence is
   * greater than the snapshot last sequence G + 1.
   */
  const appendUnalignedQueueTail = (fixture: RecordingFixture): string => {
    const all = requireOk(fixture.store.readRecords()).value;
    let sequence = all.records.reduce((max, record) => Math.max(max, record.sequence), 0);
    const lines: string[] = [];
    const pad = "x".repeat(1200);
    let index = 0;
    let bytes = 0;
    while (bytes < 300 * 1024) {
      index += 1;
      sequence += 1;
      const payload = { filler: `unaligned-${index}`, pad };
      const line = JSON.stringify({
        schemaVersion: STATE_SCHEMA_VERSION,
        kind: "park",
        key: `park:unaligned-${sequence}`,
        sequence,
        checksum: independentChecksum(payload),
        payload,
      });
      bytes += Buffer.byteLength(line, "utf8") + 1;
      lines.push(line);
    }
    sequence += 1;
    const queuePayload = {
      schema: QUEUE_ENTRY_SCHEMA,
      ref: "GH-999",
      repository: REPO,
      repositoryRoot: "/work/widgets",
      priority: 9,
      recordedAt: NOW_ISO,
      callerPrincipal: LOCAL_CALLER_PRINCIPAL,
    };
    lines.push(
      JSON.stringify({
        schemaVersion: STATE_SCHEMA_VERSION,
        kind: QUEUE_ENTRY_RECORD_KIND,
        key: queueEntryRecordKey("GH-999"),
        sequence,
        checksum: independentChecksum(queuePayload),
        payload: queuePayload,
      }),
    );
    appendFileSync(ledgerPath(fixture.identity), `${lines.join("\n")}\n`);
    return ledgerText(fixture.identity);
  };

  const sealFixture = (fixture: RecordingFixture): void => {
    const sealed = sealActiveSegment({
      edge: fixture.edge,
      storeDirectory: fixture.identity.stateDirectory,
      workspaceId: fixture.identity.workspaceId,
      shard: "group",
      reason: "bound",
    });
    expect(sealed.sealed).toBe(true);
    const held = requireOk(fixture.store.acquireFence(token("tc07-seal-filler")));
    try {
      const payload = { filler: "active" };
      const appended = fixture.store.append(held.value.handle, {
        kind: "park",
        recordKey: "park:filler-active",
        payload,
      });
      expect(appended.ok).toBe(true);
    } finally {
      fixture.store.releaseFence(held.value.handle);
    }
  };

  test("a no-overlap tail fails a mutation and a claim closed within three bridge fence acquisitions", async () => {
    const fixture = createRecordingFixture("tc07-no-overlap");
    try {
      seed(fixture.store, "GH-100");
      const documentBefore = readFileSync(queueGraphDocumentPath(fixture.identity), "utf8");
      let injectedLedger = ledgerText(fixture.identity);
      const injectingStore = new Proxy(fixture.recordedStore, {
        get(target, property) {
          if (property === "acquireFence") {
            return (fenceToken: string, workItemRef?: string) => {
              injectedLedger = appendUnalignedQueueTail(fixture);
              return workItemRef === undefined
                ? target.acquireFence(fenceToken)
                : target.acquireFence(fenceToken, workItemRef);
            };
          }
          const value: unknown = Reflect.get(target, property, target);
          return typeof value === "function"
            ? (value as (...args: readonly unknown[]) => unknown).bind(target)
            : value;
        },
      });

      fixture.reset();
      const mutated = declareQueueEntry(injectingStore, {
        ref: "GH-777",
        repository: REPO,
        repositoryRoot: "/work/widgets",
        priority: 1,
        recordedAt: NOW_ISO,
        fenceToken: token("tc07-no-overlap-mutate"),
      });
      expect(mutated.ok).toBe(false);
      if (!mutated.ok) {
        expect(mutated.kind).toBe("state");
        if (mutated.kind === "state") {
          expect(mutated.code).toBe("state.lock.busy");
          expect(mutated.consequence).toBe("not_landed");
          expect(mutated.location.attempts).toBe(3);
          expect(mutated.location.bound).toBe(3);
        }
      }
      expect(fixture.state.segments).toHaveLength(3);
      for (const segment of fixture.state.segments) {
        expect(segment.readRecords).toBe(0);
        expect(segment.readRecentRecords).toBe(1);
        expect(segment.appendCalls + segment.appendBatchCalls).toBe(0);
        expect(segment.replaceDocument).toBe(0);
      }
      expect(ledgerText(fixture.identity)).toBe(injectedLedger);
      expect(readFileSync(queueGraphDocumentPath(fixture.identity), "utf8")).toBe(documentBefore);

      fixture.reset();
      const delays: Array<{ readonly ms: number; readonly reason: string }> = [];
      const claimed = await claimDispatchLease(injectingStore, {
        ref: "GH-100",
        nowIso: () => NOW_ISO,
        nowMs: () => NOW_MS,
        fenceToken: token("tc07-no-overlap-claim"),
        retryBudgetMs: TTL_MS,
        delay: async (ms, reason) => {
          delays.push({ ms, reason });
        },
      });
      expect(claimed.ok).toBe(false);
      if (!claimed.ok) {
        expect(claimed.kind).toBe("state");
        expect(claimed.code).toBe("state.lock.busy");
      }
      expect(delays).toHaveLength(0);
      expect(fixture.state.segments).toHaveLength(3);
      for (const segment of fixture.state.segments) {
        expect(segment.readRecords).toBe(0);
        expect(segment.readRecentRecords).toBe(1);
        expect(segment.appendCalls + segment.appendBatchCalls).toBe(0);
        expect(segment.replaceDocument).toBe(0);
      }
      expect(ledgerText(fixture.identity)).toBe(injectedLedger);
      expect(readFileSync(queueGraphDocumentPath(fixture.identity), "utf8")).toBe(documentBefore);
    } finally {
      fixture.dispose();
    }
  });

  test("a sealed-queue fixture bridges a mutation and a claim with an empty verified active queue tail", async () => {
    const fixture = createRecordingFixture("tc07-sealed");
    try {
      seed(fixture.store, "GH-100");
      sealFixture(fixture);

      fixture.reset();
      const mutated = declareQueueEntry(fixture.recordedStore, {
        ref: "GH-778",
        repository: REPO,
        repositoryRoot: "/work/widgets",
        priority: 1,
        recordedAt: NOW_ISO,
        fenceToken: token("tc07-sealed-mutate"),
      });
      expect(mutated.ok).toBe(true);
      expect(fixture.state.segments).toHaveLength(1);
      const mutationSegment = fixture.state.segments[0];
      expect(mutationSegment).toBeDefined();
      if (mutationSegment !== undefined) {
        expect(mutationSegment.readRecords).toBe(0);
        expect(mutationSegment.readRecentRecords).toBeGreaterThan(0);
        expect(mutationSegment.readRecentRecords).toBeLessThanOrEqual(2);
      }
      const foldAfterMutation = requireOk(readQueueFold(fixture.store)).value;
      expect(foldAfterMutation.entries.map((entry) => entry.ref).sort()).toEqual([
        "GH-100",
        "GH-778",
      ]);

      fixture.reset();
      const claimed = await claimDispatchLease(fixture.recordedStore, {
        ref: "GH-100",
        nowIso: () => NOW_ISO,
        nowMs: () => NOW_MS,
        fenceToken: token("tc07-sealed-claim"),
        retryBudgetMs: TTL_MS,
        delay: async () => undefined,
      });
      expect(claimed.ok).toBe(true);
      expect(fixture.state.segments).toHaveLength(1);
      const claimSegment = fixture.state.segments[0];
      expect(claimSegment).toBeDefined();
      if (claimSegment !== undefined) {
        expect(claimSegment.readRecords).toBe(0);
        expect(claimSegment.readRecentRecords).toBeGreaterThan(0);
        expect(claimSegment.readRecentRecords).toBeLessThanOrEqual(4);
      }
    } finally {
      fixture.dispose();
    }
  });

  test("fence-acquisition state.lock.busy contention still retries within retryBudgetMs", async () => {
    const fixture = createRecordingFixture("tc07-contention");
    try {
      seed(fixture.store, "GH-100");
      let attempts = 0;
      const contended = new Proxy(fixture.store, {
        get(target, property) {
          if (property === "acquireFence") {
            return (fenceToken: string) => {
              attempts += 1;
              if (attempts === 1) {
                return {
                  ok: false as const,
                  error: {
                    kind: "state" as const,
                    code: "state.lock.busy" as const,
                    consequence: "not_landed" as const,
                    location: { path: target.identity.stateDirectory },
                  },
                };
              }
              return target.acquireFence(fenceToken);
            };
          }
          const value: unknown = Reflect.get(target, property, target);
          return typeof value === "function"
            ? (value as (...args: readonly unknown[]) => unknown).bind(target)
            : value;
        },
      });
      const delays: Array<{ readonly ms: number; readonly reason: string }> = [];
      const claimed = await claimDispatchLease(contended, {
        ref: "GH-100",
        nowIso: () => NOW_ISO,
        nowMs: () => NOW_MS,
        fenceToken: token("tc07-contention"),
        retryBudgetMs: TTL_MS,
        delay: async (ms, reason) => {
          delays.push({ ms, reason });
        },
      });
      expect(claimed.ok).toBe(true);
      expect(attempts).toBe(2);
      expect(delays).toHaveLength(1);
      expect(delays[0]?.reason).toBe("claim-fence");
    } finally {
      fixture.dispose();
    }
  });

  test("a closeout apply call under a pre-held caller fence returns skipped state-unavailable with zero mutation", () => {
    const fixture = createRecordingFixture("tc07-closeout-unbridged");
    try {
      seed(fixture.store, "GH-100");
      const snapshot = fixture.store.readRecords("queue.");
      expect(snapshot.ok).toBe(true);
      appendUnalignedQueueTail(fixture);
      const ledgerBefore = ledgerText(fixture.identity);
      const documentBefore = readFileSync(queueGraphDocumentPath(fixture.identity), "utf8");
      fixture.reset();
      const held = requireOk(fixture.recordedStore.acquireFence(token("tc07-closeout-held")));
      try {
        const data = queueRemovalForCloseout(fixture.recordedStore, {
          mode: "apply",
          workItemRef: "GH-100",
          mergedObserved: true,
          recordedAt: NOW_ISO,
          nowMs: NOW_MS,
          handle: held.value.handle,
          snapshot,
        });
        expect(data).toEqual({
          outcome: "skipped",
          skipReason: "state-unavailable",
          ref: "GH-100",
        });
      } finally {
        fixture.recordedStore.releaseFence(held.value.handle);
      }
      expect(fixture.state.segments).toHaveLength(1);
      const segment = fixture.state.segments[0];
      expect(segment).toBeDefined();
      if (segment !== undefined) {
        expect(segment.readRecords).toBe(0);
        expect(segment.readRecentRecords).toBe(1);
        expect(segment.appendCalls + segment.appendBatchCalls).toBe(0);
        expect(segment.replaceDocument).toBe(0);
      }
      expect(ledgerText(fixture.identity)).toBe(ledgerBefore);
      expect(readFileSync(queueGraphDocumentPath(fixture.identity), "utf8")).toBe(documentBefore);
    } finally {
      fixture.dispose();
    }
  });
});

describe("TC-08 non-queue-before-queue empty-tail bridge acceptance", () => {
  const seedNonQueueLedger = (fixture: RecordingFixture, count: number): void => {
    const lines: string[] = [];
    for (let index = 1; index <= count; index += 1) {
      const payload = { filler: `non-queue-${index}` };
      lines.push(
        JSON.stringify({
          schemaVersion: STATE_SCHEMA_VERSION,
          kind: "park",
          key: `park:non-queue-${index}`,
          sequence: index,
          checksum: independentChecksum(payload),
          payload,
        }),
      );
    }
    writeFileSync(ledgerPath(fixture.identity), `${lines.join("\n")}\n`, { mode: 0o600 });
  };

  test("a non-queue-seeded mutation and claim bridge with snapshot G > 0 and an empty verified queue tail", () => {
    const fixture = createRecordingFixture("tc08-nonqueue");
    const control = createRecordingFixture("tc08-nonqueue-control");
    try {
      seedNonQueueLedger(fixture, 3);
      const snapshot = requireOk(fixture.store.readRecords("queue."));
      expect(snapshot.value.records).toHaveLength(0);
      expect(snapshot.value.evidence.recordCount).toBe(3);
      const reader = fixture.store.readRecentRecords;
      expect(reader).toBeDefined();
      if (reader === undefined) return;
      const recent = requireOk(reader.call(fixture.store, "queue."));
      expect(recent.value.records).toHaveLength(0);
      expect(recent.value.evidence.verifiedEmpty).toBe(true);
      expect(recent.value.evidence.recordCount).toBe(0);

      const mutationRequest = (fenceToken: string) => ({
        ref: "GH-100",
        repository: REPO,
        repositoryRoot: "/work/widgets",
        priority: 1,
        recordedAt: NOW_ISO,
        fenceToken,
      });
      fixture.reset();
      const declared = declareQueueEntry(
        fixture.recordedStore,
        mutationRequest(token("tc08-nonqueue-mutate")),
      );
      expect(declared.ok).toBe(true);
      const controlDeclared = declareQueueEntry(
        control.recordedStore,
        mutationRequest(token("tc08-nonqueue-control-mutate")),
      );
      expect(controlDeclared.ok).toBe(true);
      expect(declared).toEqual(controlDeclared);
      expect(fixture.state.segments).toHaveLength(1);
      const mutationSegment = fixture.state.segments[0];
      expect(mutationSegment).toBeDefined();
      if (mutationSegment !== undefined) {
        expect(mutationSegment.readRecords).toBe(0);
        expect(mutationSegment.readRecentRecords).toBeGreaterThan(0);
        expect(mutationSegment.readRecentRecords).toBeLessThanOrEqual(2);
        expect(mutationSegment.appendCalls + mutationSegment.appendBatchCalls).toBeGreaterThan(0);
      }
      const foldAfterMutation = requireOk(readQueueFold(fixture.store)).value;
      expect(foldAfterMutation.entries.map((entry) => entry.ref)).toEqual(["GH-100"]);

      fixture.reset();
      control.reset();
      const claimed = claimQueueLease(
        fixture.recordedStore,
        claimRequest(token("tc08-nonqueue-claim")),
      );
      const controlClaimed = claimQueueLease(
        control.recordedStore,
        claimRequest(token("tc08-nonqueue-control-claim")),
      );
      expect(claimed.ok).toBe(true);
      expect(claimed).toEqual(controlClaimed);
      expect(fixture.state.segments).toHaveLength(1);
      const claimSegment = fixture.state.segments[0];
      expect(claimSegment).toBeDefined();
      if (claimSegment !== undefined) {
        expect(claimSegment.readRecords).toBe(0);
        expect(claimSegment.readRecentRecords).toBeGreaterThan(0);
        expect(claimSegment.readRecentRecords).toBeLessThanOrEqual(4);
      }
    } finally {
      fixture.dispose();
      control.dispose();
    }
  });

  test("a concurrent queue record appended between the snapshot and the fence is observed as the newest tail record", () => {
    const fixture = createRecordingFixture("tc08-concurrent");
    try {
      seedNonQueueLedger(fixture, 3);
      let injected = false;
      const competing = new Proxy(fixture.recordedStore, {
        get(target, property) {
          if (property === "acquireFence") {
            return (fenceToken: string, workItemRef?: string) => {
              if (!injected) {
                injected = true;
                const concurrent = declareQueueEntry(fixture.store, {
                  ref: "GH-200",
                  repository: REPO,
                  repositoryRoot: "/work/widgets",
                  priority: 2,
                  recordedAt: NOW_ISO,
                  fenceToken: token("tc08-concurrent-inner"),
                });
                expect(concurrent.ok).toBe(true);
              }
              return workItemRef === undefined
                ? target.acquireFence(fenceToken)
                : target.acquireFence(fenceToken, workItemRef);
            };
          }
          const value: unknown = Reflect.get(target, property, target);
          return typeof value === "function"
            ? (value as (...args: readonly unknown[]) => unknown).bind(target)
            : value;
        },
      });
      fixture.reset();
      const declared = declareQueueEntry(competing, {
        ref: "GH-100",
        repository: REPO,
        repositoryRoot: "/work/widgets",
        priority: 1,
        recordedAt: NOW_ISO,
        fenceToken: token("tc08-concurrent-outer"),
      });
      expect(declared.ok).toBe(true);
      expect(injected).toBe(true);
      expect(fixture.state.segments).toHaveLength(1);
      const segment = fixture.state.segments[0];
      expect(segment).toBeDefined();
      if (segment !== undefined) {
        expect(segment.readRecords).toBe(0);
        expect(segment.readRecentRecords).toBeGreaterThan(0);
        expect(segment.readRecentRecords).toBeLessThanOrEqual(2);
      }
      const fold = requireOk(readQueueFold(fixture.store)).value;
      expect(fold.entries.map((entry) => entry.ref).sort()).toEqual(["GH-100", "GH-200"]);
      const raw = requireOk(fixture.store.readRecords()).value;
      const concurrentEntry = raw.records.find(
        (record) => record.key === queueEntryRecordKey("GH-200"),
      );
      expect(concurrentEntry).toBeDefined();
      if (concurrentEntry !== undefined) expect(concurrentEntry.sequence).toBeGreaterThan(3);
    } finally {
      fixture.dispose();
    }
  });
});
