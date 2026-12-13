/**
 * GH-487 TC-32 (AC-17, AC-32): every document record is attributed by its
 * family during the split — phase-state.<REF> to that change's shard, the three
 * derived documents to the group store — and an unknown name refuses the split
 * with no mutation.
 */
import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { createNodeStateEdge, splitStateRoot } from "../../packages/core/src/state/index";
import {
  documentsIn,
  ensureHeader,
  groupLedgerPath,
  ledgerIn,
  makeRoot,
  readRecords,
  removeRoot,
  renumber,
  shardDirectory,
  writeLedger,
} from "../fixtures/state/shard-harness";

const REF = "GH-487";

const seed = (root: string, documents: readonly string[]): void => {
  ensureHeader(root);
  writeLedger(
    groupLedgerPath(root),
    renumber([
      { kind: "phase.transition", key: `phase.transitions:${REF}`, payload: { changeRef: REF } },
      ...documents.map((name) => ({
        kind: "document" as const,
        key: `document:${name}`,
        payload: { document: name } as never,
      })),
    ]),
  );
};

describe("AC-17 split document attribution", () => {
  test("each document family lands in its shard and its file is written", () => {
    const root = makeRoot("split-documents");
    try {
      seed(root, [
        `phase-state.${REF}.json`,
        "queue-graph.json",
        "provider-parks.json",
        "dispatch-authority.json",
      ]);
      const outcome = splitStateRoot({
        edge: createNodeStateEdge(),
        root,
        workspaceId: "default",
        nowIso: "2026-12-12T00:00:00Z",
      });
      expect(outcome.status).toBe("split");
      const shard = shardDirectory(root, REF);
      const shardLedger = ledgerIn(shard);
      if (shardLedger === undefined) throw new Error("no shard ledger");
      expect(readRecords(shardLedger).map((record) => record.key)).toContain(
        `document:phase-state.${REF}.json`,
      );
      const shardDocuments = documentsIn(shard);
      if (shardDocuments === undefined) throw new Error("no shard documents");
      expect(existsSync(join(shardDocuments, `phase-state.${REF}.json`))).toBe(true);
      for (const name of ["queue-graph.json", "provider-parks.json", "dispatch-authority.json"]) {
        expect(readRecords(groupLedgerPath(root)).map((record) => record.key)).toContain(
          `document:${name}`,
        );
        expect(existsSync(join(root, "documents.default", name))).toBe(true);
      }
    } finally {
      removeRoot(root);
    }
  });

  test("an unknown document family refuses the split with no mutation", () => {
    const root = makeRoot("split-documents-unknown");
    try {
      seed(root, ["other.json"]);
      const outcome = splitStateRoot({
        edge: createNodeStateEdge(),
        root,
        workspaceId: "default",
        nowIso: "2026-12-12T00:00:00Z",
      });
      expect(outcome.status).toBe("refused");
      expect(existsSync(join(root, "changes"))).toBe(false);
      expect(existsSync(join(root, "split.default.json"))).toBe(false);
    } finally {
      removeRoot(root);
    }
  });
});
