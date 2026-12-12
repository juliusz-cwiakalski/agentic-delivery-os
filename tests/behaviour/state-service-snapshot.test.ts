/**
 * TC-10 / AC-10 / PROOF-10 (GH-489 PH-01) — a read pinned to one sequence
 * answers at that sequence even while the shard advances, and a read pinned
 * below the retained snapshot base is refused with a classified identity
 * rather than answered from a newer snapshot. The shard also assigns the next
 * sequence and the delivered FNV-1a checksum, and projects a rebuildable
 * snapshot.
 */
import { describe, expect, test } from "bun:test";
import { checksumOfPayload } from "../../packages/core/src/state/ledger";
import {
  buildShardRecords,
  buildUpdatingRecords,
  createShardEngine,
  shardPayload,
} from "../fixtures/state/service-harness";

const KEYS = ["item:0", "item:1", "item:2", "item:3"] as const;

describe("TC-10 pinned reads", () => {
  test("every call pinned to one sequence answers at that sequence", () => {
    const engine = createShardEngine(buildUpdatingRecords(60, KEYS.length));
    const pinned = engine.currentSeq();
    expect(pinned).toBe(60);

    const before = engine.readAt(pinned, KEYS);
    const recordsBefore = engine.readRecordsAt(pinned);
    expect(before.ok).toBe(true);
    expect(recordsBefore.ok).toBe(true);

    for (let ordinal = 0; ordinal < 5; ordinal += 1) {
      engine.applyAppend({
        kind: "park",
        recordKey: "item:0",
        payload: { ordinal: 1000 + ordinal },
      });
    }
    expect(engine.currentSeq()).toBe(65);

    const after = engine.readAt(pinned, KEYS);
    const recordsAfter = engine.readRecordsAt(pinned);
    expect(after).toEqual(before);
    expect(recordsAfter).toEqual(recordsBefore);
    if (after.ok) {
      expect(after.value.seq).toBe(pinned);
      expect(after.value.values["item:0"]).toEqual({ ordinal: 60 });
    }

    const newest = engine.readAt(engine.currentSeq(), ["item:0"]);
    expect(newest.ok).toBe(true);
    if (newest.ok) expect(newest.value.values["item:0"]).toEqual({ ordinal: 1004 });
  });

  test("a pinned read below the retained base is refused, never answered newer", () => {
    const engine = createShardEngine(buildShardRecords(50), { retainedFromSeq: 40 });
    expect(engine.retainedFromSeq()).toBe(40);

    const tooOld = engine.readAt(39, ["shard:39"]);
    expect(tooOld.ok).toBe(false);
    if (!tooOld.ok) {
      expect(tooOld.error.reason).toBe("at-seq-too-old");
      expect(tooOld.error.detail).toContain("39");
      expect(tooOld.error.detail).toContain("40");
    }

    const recordsTooOld = engine.readRecordsAt(39);
    expect(recordsTooOld.ok).toBe(false);
    if (!recordsTooOld.ok) expect(recordsTooOld.error.reason).toBe("at-seq-too-old");

    const tooNew = engine.readAt(51, ["shard:1"]);
    expect(tooNew.ok).toBe(false);
    if (!tooNew.ok) expect(tooNew.error.reason).toBe("at-seq-too-new");

    const atBase = engine.readAt(40, ["shard:40"]);
    expect(atBase.ok).toBe(true);
    if (atBase.ok) {
      expect(atBase.value.seq).toBe(40);
      expect(atBase.value.values["shard:40"]).toEqual(shardPayload(40));
    }

    const current = engine.readAt(50, ["shard:50"]);
    expect(current.ok).toBe(true);
    if (current.ok) expect(current.value.values["shard:50"]).toEqual(shardPayload(50));
  });

  test("the snapshot projects the applied position, checksum, values and key-family index", () => {
    const records = buildShardRecords(12);
    const engine = createShardEngine(records);
    const snapshot = engine.snapshot();

    expect(snapshot.seq).toBe(12);
    expect(snapshot.lastChecksum).toBe(checksumOfPayload(shardPayload(12)));
    expect(snapshot.lastChecksum).toBe(engine.currentChecksum());
    expect(snapshot.byteLength).toBeGreaterThan(0);
    expect(snapshot.byteLength).toBe(engine.currentByteOffset());
    expect(snapshot.records).toEqual(records);
    expect(snapshot.values).toEqual(engine.foldValues());
    expect(snapshot.values["shard:12"]).toEqual(shardPayload(12));
    expect(snapshot.indexByPrefix["shard:"]).toEqual(records.map((record) => record.key).sort());

    // The snapshot's folded values equal a pinned read at its own sequence.
    const pinned = engine.readAt(
      snapshot.seq,
      records.map((record) => record.key),
    );
    expect(pinned.ok).toBe(true);
    if (pinned.ok) {
      expect(pinned.value.values).toEqual(snapshot.values);
      expect(pinned.value.missing).toEqual([]);
    }
  });

  test("an append assigns the next sequence and the delivered FNV-1a checksum", () => {
    const engine = createShardEngine(buildShardRecords(3));

    const appended = engine.applyAppend({
      kind: "park",
      recordKey: "shard:4",
      payload: shardPayload(4),
    });
    expect(appended).toEqual({
      sequence: 4,
      checksum: checksumOfPayload(shardPayload(4)),
      replayed: false,
    });
    expect(engine.currentSeq()).toBe(4);
    expect(engine.currentChecksum()).toBe(appended.checksum);

    const batch = engine.applyBatch([
      { kind: "park", recordKey: "shard:5", payload: shardPayload(5) },
      { kind: "park", recordKey: "shard:6", payload: shardPayload(6) },
    ]);
    expect(batch.map((outcome) => outcome.sequence)).toEqual([5, 6]);
    expect(batch.map((outcome) => outcome.replayed)).toEqual([false, false]);
    expect(engine.currentSeq()).toBe(6);

    const pinned = engine.readAt(4, ["shard:4", "shard:5"]);
    expect(pinned.ok).toBe(true);
    if (pinned.ok) {
      expect(pinned.value.values["shard:4"]).toEqual(shardPayload(4));
      expect(pinned.value.missing).toEqual(["shard:5"]);
    }
  });

  test("a replayed append returns the prior outcome and lands nothing, also after a reload", () => {
    const request = { kind: "park", recordKey: "replay:key", payload: { n: 1 } };
    const engine = createShardEngine(buildShardRecords(3));
    const first = engine.applyAppend(request);
    expect(first.replayed).toBe(false);
    expect(engine.currentSeq()).toBe(4);

    const replay = engine.applyAppend(request);
    expect(replay).toEqual({ sequence: first.sequence, checksum: first.checksum, replayed: true });
    expect(engine.currentSeq()).toBe(4);

    // A restart rebuilds the digest index from the load: the same append lands nothing.
    const loaded = engine.readRecordsAt(engine.currentSeq());
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    const reloaded = createShardEngine(loaded.value.records);
    expect(reloaded.currentSeq()).toBe(4);
    const afterRestart = reloaded.applyAppend(request);
    expect(afterRestart).toEqual({
      sequence: first.sequence,
      checksum: first.checksum,
      replayed: true,
    });
    expect(reloaded.currentSeq()).toBe(4);
  });

  test("the prefix index and the fold answer from the in-memory key set", () => {
    const engine = createShardEngine(buildShardRecords(5));
    expect(engine.indexByPrefix("shard:3")).toEqual(["shard:3"]);
    expect(engine.indexByPrefix("shard:")).toEqual([
      "shard:1",
      "shard:2",
      "shard:3",
      "shard:4",
      "shard:5",
    ]);
    expect(engine.indexByPrefix("absent:")).toEqual([]);
    expect(engine.foldValues()["shard:5"]).toEqual(shardPayload(5));
  });
});
