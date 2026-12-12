/**
 * GH-487 TC-03/TC-34 (AC-03, AC-21): a terminal closeout seals the change shard,
 * deletes its disposable index and reports it closed; a later record opens a new
 * active segment at the derived base without touching the sealed one.
 */
import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { sealByCloseout } from "../fixtures/state/split-harness";
import {
  acquire,
  append,
  archiveManifest,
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
import { join } from "node:path";

const REF = "GH-487";

describe("AC-21 a terminal closeout seals and marks closed", () => {
  test("closeout seals once, deletes the index and a later record opens a new segment", async () => {
    const root = makeRoot("closeout-seal");
    try {
      const store = openStore(root);
      const handle = acquire(store, "writer");
      sealByCloseout(store, handle, REF);
      const shard = shardDirectory(root, REF);
      expect(archiveSegments(shard)).toHaveLength(1);
      expect(archiveManifest(shard)).toBeDefined();
      expect(existsSync(join(shard, "index.default.sqlite"))).toBe(false);
      store.releaseFence(handle);

      const closed = await runState(["--shard", REF], store);
      expect(closed.exitCode).toBe(0);
      expect(closureVerdict(closed.envelope?.data)).toBe(true);

      const later = acquire(store, "late-writer");
      expect(
        append(store, later, {
          kind: "commit.telemetry",
          recordKey: `commit.telemetry:${REF}`,
          payload: { changeRef: REF, runId: "late" },
          workItemRef: REF,
        }).ok,
      ).toBe(true);
      store.releaseFence(later);
      const active = ledgerIn(shard);
      expect(active).toBeDefined();
      if (active === undefined) return;
      expect(sequencesOf(active)).toEqual([8]);
      expect(archiveSegments(shard)).toHaveLength(1);
    } finally {
      removeRoot(root);
    }
  });
});
