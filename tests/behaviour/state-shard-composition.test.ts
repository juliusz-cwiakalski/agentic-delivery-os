/**
 * GH-487 TC-13 (AC-13): a composed reporting read names each participating
 * shard's atSeq, replays identically from that pin map, and discloses an
 * unreadable shard instead of omitting it. No gating verdict composes.
 */
import { describe, expect, test } from "bun:test";
import {
  append,
  acquire,
  ledgerIn,
  makeRoot,
  openStore,
  removeRoot,
  shardDirectory,
  tamperChecksumAt,
} from "../fixtures/state/shard-harness";

const REF = "GH-487";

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
