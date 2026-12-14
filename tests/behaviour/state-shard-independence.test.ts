/**
 * GH-487 TC-01 (AC-01): two change shards never share a fence, a write or a
 * flush. A writer holds one shard's fence past a zero wait while another writer
 * appends to a second shard; interleaved appends keep each shard's sequence
 * contiguous with no `state.lock.busy`.
 */
import { describe, expect, test } from "bun:test";
import {
  append,
  identityFor,
  makeRoot,
  removeRoot,
  sequencesOf,
  ledgerIn,
  shardDirectory,
  archiveSegments,
} from "../fixtures/state/shard-harness";
import { createNodeStateEdge, createStateStore } from "../../packages/core/src/state/index";

const REF = "GH-487";
const OTHER = "GH-999";

describe("AC-01 two shards are independent", () => {
  test("a held shard fence does not block another shard", () => {
    const root = makeRoot("independence-fence");
    try {
      const first = createStateStore(identityFor(root), {
        driver: "jsonl",
        edge: createNodeStateEdge(),
        fenceWaitMs: 0,
      });
      const second = createStateStore(identityFor(root), {
        driver: "jsonl",
        edge: createNodeStateEdge(),
        fenceWaitMs: 0,
      });
      const held = first.acquireFence("writer-a", REF);
      expect(held.ok).toBe(true);
      if (!held.ok) return;
      const other = second.acquireFence("writer-b", OTHER);
      expect(other.ok).toBe(true);
      if (!other.ok) return;
      expect(
        append(second, other.value.handle, {
          kind: "phase.transition",
          recordKey: `phase.transitions:${OTHER}`,
          payload: { changeRef: OTHER },
          workItemRef: OTHER,
        }).ok,
      ).toBe(true);
      expect(
        append(first, held.value.handle, {
          kind: "phase.transition",
          recordKey: `phase.transitions:${REF}`,
          payload: { changeRef: REF },
          workItemRef: REF,
        }).ok,
      ).toBe(true);
      // A contended acquisition on the held shard refuses rather than hangs.
      const contended = second.acquireFence("writer-c", REF);
      expect(contended.ok).toBe(false);
      first.releaseFence(held.value.handle);
      second.releaseFence(other.value.handle);
      const refLedger = ledgerIn(shardDirectory(root, REF));
      const otherLedger = ledgerIn(shardDirectory(root, OTHER));
      expect(refLedger).toBeDefined();
      expect(otherLedger).toBeDefined();
      if (refLedger !== undefined) expect(sequencesOf(refLedger)).toEqual([1]);
      if (otherLedger !== undefined) expect(sequencesOf(otherLedger)).toEqual([1]);
      expect(archiveSegments(shardDirectory(root, REF))).toEqual([]);
    } finally {
      removeRoot(root);
    }
  });

  test("1,000 interleaved appends keep each shard contiguous with no busy", () => {
    const root = makeRoot("independence-load");
    try {
      const store = createStateStore(identityFor(root), {
        driver: "jsonl",
        edge: createNodeStateEdge(),
      });
      const a = store.acquireFence("writer-a", REF);
      const b = store.acquireFence("writer-b", OTHER);
      expect(a.ok && b.ok).toBe(true);
      if (!a.ok || !b.ok) return;
      for (let index = 0; index < 500; index += 1) {
        expect(
          append(store, a.value.handle, {
            kind: "commit.telemetry",
            recordKey: `commit.telemetry:${REF}`,
            payload: { changeRef: REF, runId: `a-${index}` },
            workItemRef: REF,
          }).ok,
        ).toBe(true);
        expect(
          append(store, b.value.handle, {
            kind: "commit.telemetry",
            recordKey: `commit.telemetry:${OTHER}`,
            payload: { changeRef: OTHER, runId: `b-${index}` },
            workItemRef: OTHER,
          }).ok,
        ).toBe(true);
      }
      store.releaseFence(a.value.handle);
      store.releaseFence(b.value.handle);
      const refLedger = ledgerIn(shardDirectory(root, REF));
      const otherLedger = ledgerIn(shardDirectory(root, OTHER));
      if (refLedger === undefined || otherLedger === undefined) throw new Error("missing shard");
      expect(sequencesOf(refLedger)).toEqual(Array.from({ length: 500 }, (_, i) => i + 1));
      expect(sequencesOf(otherLedger)).toEqual(Array.from({ length: 500 }, (_, i) => i + 1));
    } finally {
      removeRoot(root);
    }
  });
});
