/**
 * GH-487 TC-11 (AC-11): the optional segment base. A call with no base verifies
 * from position 1 exactly as delivered; a sealed/reopened active segment
 * verifies when sequence equals base + position - 1, and a cached base is
 * derived from the segment names, never trusted.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { appendPhaseTransition } from "../../packages/core/src/state/index";
import { sealByCloseout } from "../fixtures/state/split-harness";
import { buildRecord, serializeRecord, verifyLedger } from "../../packages/core/src/state/ledger";
import {
  acquire,
  ledgerIn,
  makeRoot,
  openStore,
  removeRoot,
  runState,
  shardDirectory,
} from "../fixtures/state/shard-harness";

const REF = "GH-487";
describe("AC-11 the derived base", () => {
  test("base 1 keeps the delivered verification; a sealed prefix verifies from its base", async () => {
    const plain = buildRecord("queue.park", "queue.park:1", 1, { reason: "quota" });
    const second = buildRecord("queue.park", "queue.park:2", 2, { reason: "quota" });
    const text = serializeRecord(plain) + serializeRecord(second);
    expect(verifyLedger(text).status).toBe("verified");
    expect(verifyLedger(text, "delivery.state.v1", 5).status).toBe("torn");

    const root = makeRoot("verify-base");
    try {
      const store = openStore(root);
      const handle = acquire(store, "writer");
      sealByCloseout(store, handle, REF);
      store.releaseFence(handle);
      const shard = shardDirectory(root, REF);
      const active = ledgerIn(shard);
      expect(active).toBeUndefined();

      const reopened = appendPhaseTransition(store, {
        changeRef: REF,
        phaseId: "PH-01",
        operation: "reopen",
        timestamp: "2026-12-12T00:01:00Z",
        fenceToken: "reopen",
      });
      expect(reopened.ok).toBe(true);
      const newActive = ledgerIn(shard);
      expect(newActive).toBeDefined();
      if (newActive === undefined) return;
      const bytes = readFileSync(newActive, "utf8");
      expect(verifyLedger(bytes, "delivery.state.v1", 8).status).toBe("verified");
      expect(verifyLedger(bytes, "delivery.state.v1", 1).status).toBe("torn");

      const verified = await runState(["--shard", REF], store);
      expect(verified.exitCode).toBe(0);
    } finally {
      removeRoot(root);
    }
  });
});
