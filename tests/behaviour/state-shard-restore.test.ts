/**
 * GH-487 TC-05 (AC-05): a closed shard reads without a restore; a restore
 * builds a temporary, verified shard from the sealed segments and never
 * rewrites the live shard or renumbers a record.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { sealByCloseout } from "../fixtures/state/split-harness";
import {
  acquire,
  archiveSegments,
  ledgerIn,
  makeRoot,
  openStore,
  removeRoot,
  shardDirectory,
  shardExists,
} from "../fixtures/state/shard-harness";
import {
  createNodeStateEdge,
  restoreShard,
  verifyStoreDirectory,
} from "../../packages/core/src/state/index";

const REF = "GH-487";

describe("AC-05 restore builds a verified temporary shard", () => {
  test("the sealed shard is preserved and the restore verifies", () => {
    const root = makeRoot("restore");
    try {
      const store = openStore(root);
      const handle = acquire(store, "writer");
      sealByCloseout(store, handle, REF);
      store.releaseFence(handle);
      const source = shardDirectory(root, REF);
      expect(shardExists(root, REF)).toBe(true);
      const segments = archiveSegments(source);
      expect(segments).toHaveLength(1);
      const before = segments[0] === undefined ? undefined : readFileSync(segments[0]);

      const target = join(root, "restored");
      const edge = createNodeStateEdge();
      const restored = restoreShard({
        edge,
        sourceDirectory: source,
        targetDirectory: target,
        workspaceId: "default",
        digest: (text) => edge.digestSha256?.(text) ?? String(text.length),
      });
      expect(restored.status).toBe("restored");
      if (restored.status !== "restored") return;
      expect(restored.records).toBe(7);
      expect(existsSync(ledgerIn(target) ?? "")).toBe(true);
      const verified = verifyStoreDirectory({
        edge,
        storeDirectory: target,
        workspaceId: "default",
        shard: "restored",
      });
      expect(verified.ok).toBe(true);
      // The live shard is byte-unchanged.
      if (segments[0] !== undefined && before !== undefined) {
        expect(readFileSync(segments[0])).toEqual(before);
      }
    } finally {
      removeRoot(root);
    }
  });
});
