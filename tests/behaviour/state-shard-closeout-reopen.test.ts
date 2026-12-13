/**
 * GH-487 TC-21 (AC-21, AC-34): a reopen un-closes the shard and starts a new
 * active segment at the derived base; a second closeout seals a second segment;
 * state verify reports the fold's closure, never the seal count.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { sealByCloseout } from "../fixtures/state/split-harness";
import {
  acquire,
  archiveSegments,
  closureVerdict,
  ledgerIn,
  makeRoot,
  openStore,
  removeRoot,
  runState,
  sequencesOf,
  shardDirectory,
} from "../fixtures/state/shard-harness";
import { appendPhaseTransition } from "../../packages/core/src/state/index";

const REF = "GH-487";

describe("AC-21 reopen un-closes and a second closeout seals again", () => {
  test("the fold decides closure across two seal cycles", async () => {
    const root = makeRoot("closeout-reopen");
    try {
      const store = openStore(root);
      const handle = acquire(store, "writer");
      sealByCloseout(store, handle, REF);
      store.releaseFence(handle);
      const shard = shardDirectory(root, REF);
      const first = archiveSegments(shard)[0];
      if (first === undefined) return;
      const sealedBytes = readFileSync(first);

      const reopened = appendPhaseTransition(store, {
        changeRef: REF,
        phaseId: "PH-01",
        operation: "reopen",
        timestamp: "2026-12-12T00:01:00Z",
        fenceToken: "reopen-writer",
      });
      expect(reopened.ok).toBe(true);
      expect(readFileSync(first)).toEqual(sealedBytes);
      const active = ledgerIn(shard);
      if (active === undefined) return;
      expect(sequencesOf(active)[0]).toBe(8);
      const stillOpen = await runState(["--shard", REF], store);
      expect(stillOpen.exitCode).toBe(0);
      expect(closureVerdict(stillOpen.envelope?.data)).toBe(false);

      const secondHandle = acquire(store, "second-closeout");
      sealByCloseout(store, secondHandle, REF, 8);
      store.releaseFence(secondHandle);
      const segments = archiveSegments(shard);
      expect(segments).toHaveLength(2);
      const second = segments[1];
      if (second === undefined) return;
      expect(sequencesOf(second)[0]).toBe(8);
      const closed = await runState(["--shard", REF], store);
      expect(closed.exitCode).toBe(0);
      expect(closureVerdict(closed.envelope?.data)).toBe(true);
    } finally {
      removeRoot(root);
    }
  });
});
