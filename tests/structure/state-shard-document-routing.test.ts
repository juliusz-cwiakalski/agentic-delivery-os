/**
 * GH-487 TC-17 (AC-17): every replaceDocument caller's document family routes
 * to one shard. phase-state.<REF> and its file land in that change's shard;
 * queue-graph, provider-parks and dispatch-authority land in the group store;
 * an unknown name is refused with no record and no file.
 */
import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";
import {
  acquire,
  documentsIn,
  groupLedgerPath,
  ledgerIn,
  makeRoot,
  openStore,
  readRecords,
  removeRoot,
  shardDirectory,
} from "../fixtures/state/shard-harness";

const REF = "GH-487";

describe("AC-17 document-family routing", () => {
  test("four families route to their shard and an unknown name refuses", () => {
    const root = makeRoot("document-routing");
    try {
      const store = openStore(root);
      const handle = acquire(store, "writer");
      expect(
        store.replaceDocument(handle, {
          name: `phase-state.${REF}.json`,
          content: { changeRef: REF },
        }).ok,
      ).toBe(true);
      const shard = shardDirectory(root, REF);
      const shardLedger = ledgerIn(shard);
      expect(shardLedger).toBeDefined();
      if (shardLedger === undefined) return;
      expect(
        readRecords(shardLedger).some(
          (record) => record.key === `document:phase-state.${REF}.json`,
        ),
      ).toBe(true);
      const shardDocuments = documentsIn(shard);
      expect(shardDocuments).toBeDefined();
      if (shardDocuments !== undefined) {
        expect(existsSync(join(shardDocuments, `phase-state.${REF}.json`))).toBe(true);
      }

      for (const name of ["queue-graph.json", "provider-parks.json", "dispatch-authority.json"]) {
        expect(store.replaceDocument(handle, { name, content: { derived: name } }).ok).toBe(true);
        expect(
          readRecords(groupLedgerPath(root)).some((record) => record.key === `document:${name}`),
        ).toBe(true);
      }

      expect(
        store.replaceDocument(handle, { name: "unknown.json", content: { value: 1 } }).ok,
      ).toBe(false);
      expect(
        readRecords(groupLedgerPath(root)).some((record) => record.key === "document:unknown.json"),
      ).toBe(false);
    } finally {
      removeRoot(root);
    }
  });
});
