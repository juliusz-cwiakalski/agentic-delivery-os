/**
 * GH-487 TC-13 (AC-13): a composed reporting read names each participating
 * shard's atSeq, replays identically from that pin map, and discloses an
 * unreadable shard instead of omitting it. No gating verdict composes.
 */
import { describe, expect, test } from "bun:test";
import {
  append,
  acquire,
  identityFor,
  ledgerIn,
  makeRoot,
  openStore,
  removeRoot,
  shardDirectory,
  tamperChecksumAt,
} from "../fixtures/state/shard-harness";
import {
  createNodeStateEdge,
  createSingleStateStore,
  createStateStore,
  type StateReadTelemetryEntry,
  type StateRuntimeEdge,
} from "../../packages/core/src/state/index";

const REF = "GH-487";
const OTHER = "GH-999";

describe("AC-13 composed reporting reads", () => {
  test("the pin map names every shard and a torn shard is disclosed", () => {
    const root = makeRoot("composition");
    try {
      const store = openStore(root);
      const handle = acquire(store, "writer");
      expect(
        append(store, handle, {
          kind: "blocker.question",
          recordKey: "blockers.questions:Q1",
          payload: { ref: REF, id: "Q1" },
          workItemRef: REF,
        }).ok,
      ).toBe(true);
      expect(
        append(store, handle, {
          kind: "queue.park",
          recordKey: "queue.park:1",
          payload: { reason: "quota" },
        }).ok,
      ).toBe(true);

      const first = store.readRecords("blockers.");
      expect(first.ok).toBe(true);
      if (!first.ok) return;
      expect(first.value.records).toHaveLength(1);
      expect(first.value.evidence.atSeq?.[REF]).toBe(1);
      expect(first.value.evidence.atSeq?.group).toBe(1);

      const replay = store.readRecords("blockers.");
      expect(replay.ok).toBe(true);
      if (!replay.ok) return;
      expect(replay.value.records).toEqual(first.value.records);
      expect(replay.value.evidence.atSeq).toEqual(first.value.evidence.atSeq);

      const shardLedger = ledgerIn(shardDirectory(root, REF));
      expect(shardLedger).toBeDefined();
      if (shardLedger === undefined) return;
      tamperChecksumAt(shardLedger, 1);
      const partial = store.readRecords("all");
      expect(partial.ok).toBe(true);
      if (!partial.ok) return;
      const partialView = partial.value.evidence as {
        readonly unreadable?: readonly { readonly shard: string; readonly code: string }[];
      };
      expect(partialView.unreadable?.map((entry) => entry.shard)).toContain(REF);
      // The readable group shard is still present, never silently dropped.
      expect(partial.value.evidence.atSeq?.group).toBe(1);
    } finally {
      removeRoot(root);
    }
  });
});

describe("GH-594 TC-02 sharded keyed parity, probe evidence and the stat-revalidated shard memo", () => {
  test("keyed and prefix reads match the verified scan; the probe reports metadata evidence and memo revalidates and drops on own append", () => {
    const root = makeRoot("gh594-composition");
    try {
      const baseEdge = createNodeStateEdge();
      const reads: string[] = [];
      const edge: StateRuntimeEdge = {
        ...baseEdge,
        readText: (path) => {
          reads.push(path);
          return baseEdge.readText(path);
        },
        readTail: (path, maxBytes) => {
          reads.push(path);
          return baseEdge.readTail(path, maxBytes);
        },
      };
      const entries: StateReadTelemetryEntry[] = [];
      const store = createStateStore(identityFor(root), {
        driver: "jsonl",
        edge,
        readTelemetry: (entry) => entries.push(entry),
      });
      const handle = acquire(store, "writer");
      expect(
        append(store, handle, {
          kind: "phase.transition",
          recordKey: `phase.transitions:${REF}`,
          payload: { changeRef: REF, marker: "first" },
          workItemRef: REF,
        }).ok,
      ).toBe(true);
      expect(
        append(store, handle, {
          kind: "phase.transition",
          recordKey: `phase.transitions:${OTHER}`,
          payload: { changeRef: OTHER, marker: "other" },
          workItemRef: OTHER,
        }).ok,
      ).toBe(true);
      expect(
        append(store, handle, {
          kind: "queue.park",
          recordKey: "queue.park:1",
          payload: { reason: "quota" },
        }).ok,
      ).toBe(true);
      store.releaseFence(handle);

      reads.length = 0;
      const probe = store.read({ requiredKeys: [] });
      expect(probe.ok).toBe(true);
      if (!probe.ok) return;
      expect(probe.value.evidence.verifiedEmpty).toBe(false);
      expect(probe.value.evidence.recordCount).toBeGreaterThan(0);
      expect(probe.value.evidence.atSeq?.[REF]).toBeGreaterThan(0);
      expect(probe.value.evidence.atSeq?.[OTHER]).toBeGreaterThan(0);
      expect(
        probe.value.evidence.verification.every((verification) => verification === "index"),
      ).toBe(true);
      expect(probe.value.evidence.rebuild).toBeUndefined();
      expect(probe.value.evidence.repair).toBeUndefined();
      expect(probe.value.evidence.recovery).toBeUndefined();
      expect(
        reads.filter((path) => path.includes("/archive/") || path.includes("/ledger.")),
      ).toEqual([]);
      expect(entries.at(-1)).toEqual({ materialisationCount: 0, shards: [] });

      const prefix = `phase.transitions:${REF}`;
      const first = store.readRecords(prefix);
      expect(first.ok).toBe(true);
      if (!first.ok) return;
      const scan = createSingleStateStore(
        { ...identityFor(root), stateDirectory: shardDirectory(root, REF) },
        { driver: "jsonl", edge: createNodeStateEdge() },
      );
      const expected = scan.readRecords(prefix);
      expect(expected.ok).toBe(true);
      if (!expected.ok) return;
      expect(first.value.records).toEqual(expected.value.records);
      expect(entries.at(-1)?.materialisationCount).toBe(1);
      expect(entries.at(-1)?.shards).toEqual([{ shard: REF, source: "read" }]);

      reads.length = 0;
      const second = store.readRecords(prefix);
      expect(second.ok).toBe(true);
      if (!second.ok) return;
      expect(second.value.records).toEqual(first.value.records);
      expect(reads).toEqual([]);
      expect(entries.at(-1)).toEqual({
        materialisationCount: 0,
        shards: [{ shard: REF, source: "memo" }],
      });

      const prefixAll = store.readRecords("phase.transitions:");
      expect(prefixAll.ok).toBe(true);
      if (prefixAll.ok) {
        const byShard = [REF, OTHER].flatMap((ref) => {
          const scanned = createSingleStateStore(
            { ...identityFor(root), stateDirectory: shardDirectory(root, ref) },
            { driver: "jsonl", edge: createNodeStateEdge() },
          ).readRecords("phase.transitions:");
          return scanned.ok ? scanned.value.records : [];
        });
        expect(prefixAll.value.records).toEqual(byShard);
      }

      const own = store.acquireFence("own-writer", REF);
      expect(own.ok).toBe(true);
      if (!own.ok) return;
      expect(
        store.append(own.value.handle, {
          kind: "phase.transition",
          recordKey: prefix,
          payload: { changeRef: REF, marker: "own" },
          workItemRef: REF,
        }).ok,
      ).toBe(true);
      store.releaseFence(own.value.handle);
      const afterOwn = store.readRecords(prefix);
      expect(afterOwn.ok).toBe(true);
      if (!afterOwn.ok) return;
      expect(afterOwn.value.records).toHaveLength(2);
      expect(entries.at(-1)?.materialisationCount).toBe(1);
      expect(entries.at(-1)?.shards).toEqual([{ shard: REF, source: "read" }]);

      const otherHandle = createStateStore(identityFor(root), {
        driver: "jsonl",
        edge: createNodeStateEdge(),
      });
      const cross = otherHandle.acquireFence("cross-handle", REF);
      if (cross.ok) {
        otherHandle.append(cross.value.handle, {
          kind: "phase.transition",
          recordKey: prefix,
          payload: { changeRef: REF, marker: "cross-handle" },
          workItemRef: REF,
        });
        otherHandle.releaseFence(cross.value.handle);
      }
      const afterCross = store.readRecords(prefix);
      expect(afterCross.ok).toBe(true);
      if (afterCross.ok) {
        expect(afterCross.value.records).toHaveLength(3);
        expect(JSON.stringify(afterCross.value.records.at(-1)?.payload)).toContain("cross-handle");
      }
      expect(entries.at(-1)?.materialisationCount).toBe(1);

      const linked = createStateStore(identityFor(root, "default", "worktree"), {
        driver: "jsonl",
        edge: createNodeStateEdge(),
      });
      const linkedFence = linked.acquireFence("linked-worktree", REF);
      if (linkedFence.ok) {
        linked.append(linkedFence.value.handle, {
          kind: "phase.transition",
          recordKey: prefix,
          payload: { changeRef: REF, marker: "linked-worktree" },
          workItemRef: REF,
        });
        linked.releaseFence(linkedFence.value.handle);
      }
      const afterLinked = store.readRecords(prefix);
      expect(afterLinked.ok).toBe(true);
      if (afterLinked.ok) {
        expect(afterLinked.value.records).toHaveLength(4);
        expect(JSON.stringify(afterLinked.value.records.at(-1)?.payload)).toContain(
          "linked-worktree",
        );
      }

      const secondary = createStateStore(identityFor(root, "secondary"), {
        driver: "jsonl",
        edge: createNodeStateEdge(),
      });
      const secondaryFence = secondary.acquireFence("secondary", REF);
      if (secondaryFence.ok) {
        secondary.append(secondaryFence.value.handle, {
          kind: "phase.transition",
          recordKey: prefix,
          payload: { changeRef: REF, marker: "secondary" },
          workItemRef: REF,
        });
        secondary.releaseFence(secondaryFence.value.handle);
      }
      const secondaryEntries: StateReadTelemetryEntry[] = [];
      const secondaryReader = createStateStore(identityFor(root, "secondary"), {
        driver: "jsonl",
        edge: createNodeStateEdge(),
        readTelemetry: (entry) => secondaryEntries.push(entry),
      });
      const workspaceRead = secondaryReader.readRecords(prefix);
      expect(workspaceRead.ok).toBe(true);
      if (workspaceRead.ok) {
        expect(workspaceRead.value.records).toHaveLength(1);
        expect(JSON.stringify(workspaceRead.value.records.at(-1)?.payload)).toContain("secondary");
      }
      expect(secondaryEntries.at(-1)).toEqual({
        materialisationCount: 1,
        shards: [{ shard: REF, source: "read" }],
      });
    } finally {
      removeRoot(root);
    }
  });
});
