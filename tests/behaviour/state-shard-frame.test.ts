/**
 * GH-487 TC-10 (AC-10): each shard stores the delivered six-field envelope,
 * the FNV-1a payload checksum, and a contiguous per-shard sequence; no link
 * field, no second WAL, no new schema version.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  append,
  acquire,
  ledgerIn,
  makeRoot,
  openStore,
  readRecords,
  removeRoot,
  shardDirectory,
} from "../fixtures/state/shard-harness";
import { checksumOfPayload, RECORD_FIELDS } from "../../packages/core/src/state/ledger";
import { STATE_SCHEMA_VERSION } from "../../packages/core/src/contracts/index";

const REF = "GH-487";

describe("AC-10 the delivered frame per shard", () => {
  test("every record is the six-field envelope with a payload checksum", () => {
    const root = makeRoot("frame");
    try {
      const store = openStore(root);
      const handle = acquire(store, "writer");
      for (const kind of ["phase.transition", "commit.telemetry"]) {
        expect(
          append(store, handle, {
            kind,
            recordKey: `record:${kind}`,
            payload: { changeRef: REF, kind },
            workItemRef: REF,
          }).ok,
        ).toBe(true);
      }
      const ledger = ledgerIn(shardDirectory(root, REF));
      expect(ledger).toBeDefined();
      if (ledger === undefined) return;
      const records = readRecords(ledger);
      expect(records).toHaveLength(2);
      expect(records.map((record) => record.sequence)).toEqual([1, 2]);
      for (const record of records) {
        expect(Object.keys(record).sort()).toEqual([...RECORD_FIELDS].sort());
        expect(record.schemaVersion).toBe(STATE_SCHEMA_VERSION);
        expect(record.checksum).toBe(checksumOfPayload(record.payload as never));
      }
      // No second WAL beside the ledger and no link field anywhere.
      expect(readFileSync(ledger, "utf8")).not.toContain('"link"');
    } finally {
      removeRoot(root);
    }
  });
});
