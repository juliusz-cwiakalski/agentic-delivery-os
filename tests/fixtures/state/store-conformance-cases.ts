/**
 * GH-604 named store conformance cases (DEC-02, DEC-03, AC-03..AC-06).
 *
 * Every case seeds and faults only through the store port and runtime edge,
 * returns path-free `StoreObservable`s, and asserts its named semantics. The
 * suite runs each case once per `STORE_IMPLEMENTATIONS` entry under a failure
 * label naming both implementation and case; no raw fs write exists here.
 */
import { expect } from "bun:test";
import type { StateJsonValue } from "@delivery-os/core/contracts";
import { createNodeStateEdge, type StateRuntimeEdge } from "@delivery-os/core/state";
import {
  appendBatchUnderFreshFence,
  appendUnderFreshFence,
  type ConformanceRoot,
  observableAppendResult,
  observableReadResult,
  observableRecordsResult,
  type SeedAppend,
  type StoreConformanceCase,
  type StoreConformanceContext,
  seedThroughPort,
} from "./store-conformance-harness";

const SHARED_KEY = "blockers.questions:SHARED";
const GROUP_KEY = "blockers.questions:GROUP";

const blockerQuestion = (
  recordKey: string,
  payload: StateJsonValue,
  workItemRef?: string,
): SeedAppend => ({
  kind: "blocker.question",
  recordKey,
  payload,
  ...(workItemRef === undefined ? {} : { workItemRef }),
});

const openRoot = (context: StoreConformanceContext, label: string): ConformanceRoot =>
  context.openRoot(label);

const GH_20_HEADER_SEGMENT = "changes/GH-20/header.";

/** Fault only the GH-20 header read through the runtime edge; writes no byte. */
const malformedGh20HeaderEdge = (
  context: StoreConformanceContext,
  root: string,
): StateRuntimeEdge => {
  const base = createNodeStateEdge();
  const target = `${root}/${GH_20_HEADER_SEGMENT}${encodeURIComponent(context.workspaceId)}.json`;
  return {
    ...base,
    readText: (path) => (path === target ? "{not-a-header" : base.readText(path)),
  };
};

const seedShardedGroupRecord = (
  store: ReturnType<ConformanceRoot["open"]>,
  writes: readonly SeedAppend[],
): void => {
  seedThroughPort(store, writes);
};

export const STORE_CONFORMANCE_CASES: readonly StoreConformanceCase[] = [
  {
    name: "port append, keyed read and prefix read",
    run: (context) => {
      const store = openRoot(context, "port").open();
      seedThroughPort(store, [
        { kind: "queue.park", recordKey: "queue.park:1", payload: { reason: "quota" } },
      ]);
      const keyed = observableReadResult(store.read({ requiredKeys: ["queue.park:1"] }));
      const records = observableRecordsResult(store.readRecords("queue.park:"));
      expect(keyed.status).toBe("ok");
      expect(keyed.values).toEqual({ "queue.park:1": { reason: "quota" } });
      expect(records.status).toBe("ok");
      expect(records.records?.map((record) => [record.key, record.sequence])).toEqual([
        ["queue.park:1", 1],
      ]);
      expect(records.evidence).toMatchObject({ verifiedEmpty: false, recordCount: 1 });
      return [keyed, records];
    },
  },
  {
    name: "port appendBatch seeds several records under one fence",
    run: (context) => {
      const store = openRoot(context, "port-batch").open();
      const batch = appendBatchUnderFreshFence(store, "conformance-batch", [
        { kind: "queue.park", recordKey: "queue.park:a", payload: "one" },
        { kind: "queue.park", recordKey: "queue.park:b", payload: "two" },
      ]);
      const appendObservable = observableAppendResult(batch);
      const records = observableRecordsResult(store.readRecords("queue.park:"));
      expect(appendObservable.status).toBe("ok");
      expect(records.status).toBe("ok");
      expect(records.records?.map((record) => [record.key, record.sequence])).toEqual([
        ["queue.park:a", 1],
        ["queue.park:b", 2],
      ]);
      return [appendObservable, records];
    },
  },
  {
    name: "composed prefix order",
    run: (context) => {
      const store = openRoot(context, "prefix-order").open();
      // GH-20 is opened first, then GH-10: canonical ref order must still win.
      seedShardedGroupRecord(store, [
        blockerQuestion("blockers.questions:GH-20", { marker: "GH-20" }, "GH-20"),
        blockerQuestion("blockers.questions:GH-10:a", { marker: "GH-10-1" }, "GH-10"),
        blockerQuestion("blockers.questions:GH-10:b", { marker: "GH-10-2" }, "GH-10"),
        blockerQuestion(GROUP_KEY, { marker: "group" }),
      ]);
      const observable = observableRecordsResult(store.readRecords("blockers."));
      expect(observable.status).toBe("ok");
      expect(observable.records?.map((record) => [record.key, record.sequence])).toEqual([
        [GROUP_KEY, 1],
        ["blockers.questions:GH-10:a", 1],
        ["blockers.questions:GH-10:b", 2],
        ["blockers.questions:GH-20", 1],
      ]);
      expect(observable.evidence).toMatchObject({
        verifiedEmpty: false,
        recordCount: 4,
        atSeq: { group: 1, "GH-10": 2, "GH-20": 1 },
      });
      return [observable];
    },
  },
  {
    name: "composed keyed last-store-wins",
    run: (context) => {
      const store = openRoot(context, "keyed-last-wins").open();
      seedShardedGroupRecord(store, [
        blockerQuestion(SHARED_KEY, "source GH-10", "GH-10"),
        blockerQuestion(SHARED_KEY, "source GH-20", "GH-20"),
        blockerQuestion(SHARED_KEY, "source group"),
      ]);
      const observable = observableReadResult(store.read({ requiredKeys: [SHARED_KEY] }));
      expect(observable.status).toBe("ok");
      expect(observable.values).toEqual({ [SHARED_KEY]: "source GH-20" });
      expect(observable.evidence).toMatchObject({
        verifiedEmpty: false,
        recordCount: 3,
        atSeq: { group: 1, "GH-10": 1, "GH-20": 1 },
      });
      return [observable];
    },
  },
  {
    name: "composed empty-store probe",
    run: (context) => {
      const store = openRoot(context, "empty-probe").open();
      const observable = observableReadResult(store.read({ requiredKeys: [] }));
      expect(observable.status).toBe("ok");
      expect(observable.values).toEqual({});
      expect(observable.evidence).toMatchObject({ verifiedEmpty: true, recordCount: 0 });
      expect(Object.hasOwn(observable.evidence ?? {}, "atSeq")).toBe(false);
      return [observable];
    },
  },
  {
    name: "composed populated shard probe",
    run: (context) => {
      const store = openRoot(context, "populated-probe").open();
      seedShardedGroupRecord(store, [
        blockerQuestion("blockers.questions:GH-10:a", { marker: "GH-10-1" }, "GH-10"),
        blockerQuestion("blockers.questions:GH-10:b", { marker: "GH-10-2" }, "GH-10"),
        blockerQuestion("blockers.questions:GH-20", { marker: "GH-20" }, "GH-20"),
        blockerQuestion(GROUP_KEY, { marker: "group" }),
      ]);
      const observable = observableReadResult(store.read({ requiredKeys: [] }));
      expect(observable.status).toBe("ok");
      expect(observable.values).toEqual({});
      expect(observable.evidence).toEqual({
        verifiedEmpty: false,
        recordCount: 3,
        atSeq: { group: 1, "GH-10": 1, "GH-20": 1 },
        verification: [],
      });
      return [observable];
    },
  },
  {
    name: "composed malformed GH-20 header tolerant read",
    run: (context) => {
      const root = openRoot(context, "malformed-gh20-header");
      seedShardedGroupRecord(root.open(), [
        blockerQuestion("blockers.questions:GH-10", { marker: "GH-10" }, "GH-10"),
        blockerQuestion("blockers.questions:GH-20", { marker: "GH-20" }, "GH-20"),
        blockerQuestion(GROUP_KEY, { marker: "group" }),
      ]);
      const faultedStore = root.open(malformedGh20HeaderEdge(context, root.root));
      const observable = observableRecordsResult(faultedStore.readRecords("blockers."));
      expect(observable.status).toBe("ok");
      expect(observable.records?.map((record) => record.key)).toEqual([
        GROUP_KEY,
        "blockers.questions:GH-10",
      ]);
      const unreadable = observable.evidence?.unreadable ?? [];
      expect(unreadable).toHaveLength(1);
      expect(unreadable[0]?.shard).toBe("GH-20");
      expect(unreadable[0]?.code).toMatch(/^state\.[a-z]+(\.[a-z]+)*$/u);
      expect(unreadable[0]?.code).toBe("state.store.torn");
      expect(observable.evidence).toMatchObject({
        verifiedEmpty: false,
        recordCount: 2,
        atSeq: { group: 1, "GH-10": 1 },
      });
      return [observable];
    },
  },
  {
    name: "composed evidence atSeq single versus composed",
    run: (context) => {
      const singleRoot = openRoot(context, "single-evidence");
      const singleStore = singleRoot.open();
      seedShardedGroupRecord(singleStore, [blockerQuestion(GROUP_KEY, { marker: "group" })]);
      const single = observableRecordsResult(singleStore.readRecords("blockers."));
      expect(single.status).toBe("ok");
      expect(single.evidence).toMatchObject({ verifiedEmpty: false, recordCount: 1 });
      expect(Object.hasOwn(single.evidence ?? {}, "atSeq")).toBe(false);

      const composedRoot = openRoot(context, "composed-evidence");
      const composedStore = composedRoot.open();
      seedShardedGroupRecord(composedStore, [
        blockerQuestion("blockers.questions:GH-10", { marker: "GH-10" }, "GH-10"),
        blockerQuestion(GROUP_KEY, { marker: "group" }),
      ]);
      const composed = observableRecordsResult(composedStore.readRecords("blockers."));
      expect(composed.status).toBe("ok");
      expect(composed.evidence).toMatchObject({
        verifiedEmpty: false,
        recordCount: 2,
        atSeq: { group: 1, "GH-10": 1 },
      });
      return [single, composed];
    },
  },
  {
    name: "composed unknown-kind group placement",
    run: (context) => {
      const store = openRoot(context, "unknown-group").open();
      seedShardedGroupRecord(store, [
        blockerQuestion("blockers.questions:GH-10", { marker: "GH-10" }, "GH-10"),
        blockerQuestion("blockers.questions:GH-20", { marker: "GH-20" }, "GH-20"),
      ]);
      const before = observableReadResult(store.read({ requiredKeys: [] }));
      expect(before.evidence).toMatchObject({
        recordCount: 2,
        atSeq: { group: 0, "GH-10": 1, "GH-20": 1 },
      });
      const appended = observableAppendResult(
        appendUnderFreshFence(store, "unknown-group-writer", {
          kind: "unknown.contract.kind",
          recordKey: "unknown.key",
          payload: { marker: "group-placement" },
        }),
      );
      expect(appended.status).toBe("ok");
      const after = observableReadResult(store.read({ requiredKeys: [] }));
      expect(after.evidence).toMatchObject({
        recordCount: 3,
        atSeq: { group: 1, "GH-10": 1, "GH-20": 1 },
      });
      const keyed = observableReadResult(store.read({ requiredKeys: ["unknown.key"] }));
      expect(keyed.status).toBe("ok");
      expect(keyed.values).toEqual({ "unknown.key": { marker: "group-placement" } });
      return [before, appended, after, keyed];
    },
  },
  {
    name: "composed unknown-kind change-ref refusal",
    run: (context) => {
      const store = openRoot(context, "unknown-refusal").open();
      seedShardedGroupRecord(store, [
        blockerQuestion("blockers.questions:GH-10", { marker: "GH-10" }, "GH-10"),
        blockerQuestion("blockers.questions:GH-20", { marker: "GH-20" }, "GH-20"),
      ]);
      const before = observableReadResult(store.read({ requiredKeys: [] }));
      expect(before.evidence).toMatchObject({
        recordCount: 2,
        atSeq: { group: 0, "GH-10": 1, "GH-20": 1 },
      });
      const refused = observableAppendResult(
        appendUnderFreshFence(store, "unknown-refusal-writer", {
          kind: "unknown.contract.kind",
          recordKey: "unknown.key",
          payload: { marker: "refused" },
          workItemRef: "GH-10",
        }),
      );
      expect(refused).toEqual({ status: "error", error: { code: "state.store.unknown" } });
      const after = observableReadResult(store.read({ requiredKeys: [] }));
      expect(after.evidence).toMatchObject({
        recordCount: 2,
        atSeq: { group: 0, "GH-10": 1, "GH-20": 1 },
      });
      return [before, refused, after];
    },
  },
];
