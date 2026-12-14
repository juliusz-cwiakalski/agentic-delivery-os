/**
 * GH-487 TC-18 (AC-18): state verify selects every shard, the group store, or
 * one canonical change ref (including a closed one), and refuses a path, glob,
 * lowercase or leading-zero ref before any shard is read.
 */
import { describe, expect, test } from "bun:test";
import { sealByCloseout } from "../fixtures/state/split-harness";
import {
  acquire,
  makeRoot,
  openStore,
  removeRoot,
  runState,
} from "../fixtures/state/shard-harness";

const REF = "GH-487";

describe("AC-18 the verify selector", () => {
  test("all, group and one closed ref verify; an invalid selector refuses", async () => {
    const root = makeRoot("verify-selector-proof");
    try {
      const store = openStore(root);
      const handle = acquire(store, "writer");
      sealByCloseout(store, handle, REF);
      store.releaseFence(handle);

      expect((await runState(["--shard", "group"], store)).exitCode).toBe(0);
      expect((await runState(["--shard", REF], store)).exitCode).toBe(0);
      expect((await runState(["--shard", "all"], store)).exitCode).toBe(0);
      expect((await runState([], store)).exitCode).toBe(0);
      for (const invalid of ["gh-487", "GH-0487", "../GH-487", "changes/*"]) {
        const refused = await runState(["--shard", invalid], store);
        expect({ invalid, exitCode: refused.exitCode }).toEqual({ invalid, exitCode: 1 });
      }
    } finally {
      removeRoot(root);
    }
  });
});
