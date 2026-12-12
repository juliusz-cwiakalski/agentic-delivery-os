/**
 * TC-04 / AC-04 / PROOF-04 (GH-489 PH-02) — a service killed after a snapshot
 * and restarted over a ledger tail replays to its first served read in under one
 * second, every acknowledged record survives, and none is duplicated.
 */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createNodeServiceEdge } from "../../packages/adapters/src/service/index";
import { verifyLedger } from "../../packages/core/src/state/ledger";
import {
  createStateServiceEngine,
  createStateServiceGroupCommitWriter,
  encodeStateServiceSnapshot,
  loadStateServiceShard,
} from "../../packages/core/src/state/service/index";

const SNAPSHOT_AT = 2_000;
const TAIL_RECORDS = 500;
const REPLAY_BOUND_MS = 1_000;

const payloadOf = (ordinal: number): { readonly ordinal: number } => ({ ordinal });

const appendRange = (
  writer: ReturnType<typeof createStateServiceGroupCommitWriter>,
  ledgerPath: string,
  from: number,
  to: number,
): void => {
  for (let start = from; start <= to; start += 100) {
    const end = Math.min(start + 99, to);
    const requests = [];
    for (let ordinal = start; ordinal <= end; ordinal += 1) {
      requests.push({
        kind: "restart",
        recordKey: `restart:${ordinal}`,
        payload: payloadOf(ordinal),
      });
    }
    const committed = writer.appendBatch({ path: ledgerPath }, requests);
    if (!committed.ok) throw new Error(`append failed: ${committed.detail}`);
  }
};

describe("TC-04 snapshot-bounded restart", () => {
  test("replay from the snapshot is under one second and loses nothing acked", () => {
    const root = mkdtempSync(join(tmpdir(), "gh489-restart-"));
    try {
      const edge = createNodeServiceEdge();
      edge.ensurePrivateDirectory(root);
      const ledgerPath = join(root, "ledger.default.jsonl");
      const snapshotPath = join(root, "snapshot.default.json");

      const engine = createStateServiceEngine();
      const writer = createStateServiceGroupCommitWriter(edge, engine);
      appendRange(writer, ledgerPath, 1, SNAPSHOT_AT);
      expect(engine.currentSeq()).toBe(SNAPSHOT_AT);

      edge.writeSnapshotAtomically(snapshotPath, encodeStateServiceSnapshot(engine.snapshot()));
      appendRange(writer, ledgerPath, SNAPSHOT_AT + 1, SNAPSHOT_AT + TAIL_RECORDS);
      expect(engine.currentSeq()).toBe(SNAPSHOT_AT + TAIL_RECORDS);

      // "Kill" the process: a fresh edge and a fresh load over the same bytes.
      const restartedEdge = createNodeServiceEdge();
      const started = performance.now();
      const loaded = loadStateServiceShard({
        port: restartedEdge,
        snapshotPath,
        ledgerPath,
        createEngine: (options) => createStateServiceEngine(options),
      });
      const replayMs = performance.now() - started;

      expect(loaded.ok).toBe(true);
      if (!loaded.ok) return;
      expect(loaded.value.usedSnapshot).toBe(true);
      expect(loaded.value.replayedRecords).toBe(TAIL_RECORDS);
      expect(loaded.value.engine.currentSeq()).toBe(SNAPSHOT_AT + TAIL_RECORDS);
      console.log(
        `TC-04 restart: snapshotAt=${SNAPSHOT_AT} tail=${TAIL_RECORDS} ` +
          `replay=${replayMs.toFixed(3)}ms (loaded report=${loaded.value.replayMs}ms)`,
      );
      expect(replayMs).toBeLessThan(REPLAY_BOUND_MS);

      // A read at the first served sequence answers the snapshot's value.
      const seed = loaded.value.engine.readAt(SNAPSHOT_AT, ["restart:1"]);
      expect(seed.ok).toBe(true);
      if (seed.ok) expect(seed.value.values["restart:1"]).toEqual(payloadOf(1));

      // A read of the last tail record answers its payload, and no record is
      // duplicated: the whole ledger still verifies with one contiguous frame per
      // acknowledged write.
      const tail = loaded.value.engine.readAt(SNAPSHOT_AT + TAIL_RECORDS, [
        `restart:${SNAPSHOT_AT + TAIL_RECORDS}`,
      ]);
      expect(tail.ok).toBe(true);
      if (tail.ok) {
        expect(tail.value.values[`restart:${SNAPSHOT_AT + TAIL_RECORDS}`]).toEqual(
          payloadOf(SNAPSHOT_AT + TAIL_RECORDS),
        );
      }
      const verification = verifyLedger(restartedEdge.readText(ledgerPath) ?? "");
      expect(verification.status).toBe("verified");
      if (verification.status === "verified") {
        expect(verification.records).toHaveLength(SNAPSHOT_AT + TAIL_RECORDS);
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
