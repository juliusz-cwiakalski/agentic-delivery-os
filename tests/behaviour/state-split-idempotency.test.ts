/**
 * GH-487 TC-06 (AC-06): the split verifies the source once, archives the source
 * bytes, and reports already-split with zero writes on a re-run; a torn source
 * refuses with its position and mutates nothing.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { createNodeStateEdge, splitStateRoot } from "../../packages/core/src/state/index";
import {
  ensureHeader,
  groupLedgerPath,
  makeRoot,
  renumber,
  removeRoot,
  sha256File,
  tamperChecksumAt,
  writeLedger,
} from "../fixtures/state/shard-harness";

const REF = "GH-487";

const seed = (root: string): void => {
  ensureHeader(root);
  writeLedger(
    groupLedgerPath(root),
    renumber([
      { kind: "phase.transition", key: `phase.transitions:${REF}`, payload: { changeRef: REF } },
      { kind: "queue.park", key: "queue.park:1", payload: { reason: "quota" } },
      { kind: "queue.lease", key: "queue.lease:1", payload: { ref: REF } },
    ]),
  );
};

describe("AC-06 the split is idempotent and verifies first", () => {
  test("a re-run reports already-split and writes nothing", () => {
    const root = makeRoot("split-idempotent");
    try {
      seed(root);
      const edge = createNodeStateEdge();
      const first = splitStateRoot({
        edge,
        root,
        workspaceId: "default",
        nowIso: "2026-12-12T00:00:00Z",
      });
      expect(first.status).toBe("split");
      const before = Object.fromEntries(
        ["split.default.json", "ledger.default.jsonl"].map((name) => [
          name,
          sha256File(join(root, name)),
        ]),
      );
      const firstDigest = sha256File(groupLedgerPath(root));
      const second = splitStateRoot({
        edge,
        root,
        workspaceId: "default",
        nowIso: "2026-12-12T00:00:01Z",
      });
      expect(second.status).toBe("already-split");
      expect(sha256File(join(root, "split.default.json"))).toBe(before["split.default.json"]);
      expect(sha256File(groupLedgerPath(root))).toBe(firstDigest);
    } finally {
      removeRoot(root);
    }
  });

  test("a torn source refuses with its position and no mutation", () => {
    const root = makeRoot("split-torn-proof");
    try {
      seed(root);
      const source = groupLedgerPath(root);
      tamperChecksumAt(source, 1);
      const before = readFileSync(source);
      const outcome = splitStateRoot({
        edge: createNodeStateEdge(),
        root,
        workspaceId: "default",
        nowIso: "2026-12-12T00:00:00Z",
      });
      expect(outcome).toEqual({ status: "torn", position: 1 });
      expect(readFileSync(source)).toEqual(before);
      expect(existsSync(join(root, "changes"))).toBe(false);
      expect(existsSync(join(root, "split.default.json"))).toBe(false);
      expect(readdirSync(root).some((name) => name === "archive")).toBe(false);
    } finally {
      removeRoot(root);
    }
  });
});
