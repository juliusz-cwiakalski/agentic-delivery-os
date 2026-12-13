/**
 * TC-STATE-007 — the SQLite index is a disposable projection: divergence is
 * detected, rebuilt from verified ledger truth, reported, or fails exactly
 * `state.write.failed` (AC-F3-1, TDR-0004 §4).
 */

import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { readFileSync, rmSync, statSync, writeFileSync } from "node:fs";

import { classifyDomainKind } from "../../packages/cli/src/classify";
import { STATE_SCHEMA_VERSION } from "../../packages/core/src/contracts/index";
import {
  createNodeStateEdge,
  createSingleStateStore,
  type StateRuntimeEdge,
} from "../../packages/core/src/state/index";
import {
  createTestEdge,
  ledgerPath,
  ledgerText,
  makeIdentity,
  makeTempRoot,
  openStore,
  removeRoot,
  withinFence,
} from "../fixtures/state/harness";

const indexPath = (workspace: string, directory: string): string =>
  `${directory}/index.${encodeURIComponent(workspace)}.sqlite`;

const seed = (directory: string): void => {
  const identity = makeIdentity(directory);
  const { store } = openStore(identity, { driver: "sqlite" });
  withinFence(store, "writer", (handle) => {
    store.append(handle, { kind: "park", recordKey: "k1", payload: { n: 1 } });
  });
};

describe("TC-STATE-007 index divergence and rebuild", () => {
  test("a deleted index is rebuilt from the verified ledger and reported", () => {
    const root = makeTempRoot("index-delete");
    try {
      const identity = makeIdentity(root);
      seed(root);
      const before = ledgerText(identity);
      rmSync(indexPath(identity.workspaceId, root), { force: true });
      const { store } = openStore(identity, { driver: "sqlite" });
      const read = store.read({ requiredKeys: ["k1"] });
      expect(read.ok).toBe(true);
      if (read.ok) {
        expect(read.value.values).toEqual({ k1: { n: 1 } });
        expect(read.value.evidence.rebuild).toMatchObject({ reason: "missing", records: 1 });
      }
      expect(ledgerText(identity)).toBe(before);
    } finally {
      removeRoot(root);
    }
  });

  test("a corrupted index is detected and rebuilt without touching the ledger", () => {
    const root = makeTempRoot("index-corrupt");
    try {
      const identity = makeIdentity(root);
      seed(root);
      const before = ledgerText(identity);
      writeFileSync(indexPath(identity.workspaceId, root), "not-a-database");
      const { store } = openStore(identity, { driver: "sqlite" });
      const read = store.read({ requiredKeys: ["k1"] });
      expect(read.ok).toBe(true);
      if (read.ok) {
        expect(read.value.values).toEqual({ k1: { n: 1 } });
        expect(read.value.evidence.rebuild?.reason).toBe("corrupt");
      }
      expect(ledgerText(identity)).toBe(before);
    } finally {
      removeRoot(root);
    }
  });

  test("a divergent index is detected and rebuilt to ledger truth", () => {
    const root = makeTempRoot("index-divergent");
    try {
      const identity = makeIdentity(root);
      seed(root);
      // Append through the scan driver so the derived index deliberately lags.
      const scan = openStore(identity, { driver: "jsonl" }).store;
      withinFence(scan, "writer-2", (handle) => {
        scan.append(handle, { kind: "park", recordKey: "k2", payload: { n: 2 } });
      });
      const edge = createTestEdge();
      const staleRows = edge.indexRead(indexPath(identity.workspaceId, root)) ?? [];
      expect(staleRows.map((row) => row.key)).toEqual(["k1"]);

      const { store } = openStore(identity, { driver: "sqlite", edge });
      const read = store.read({ requiredKeys: ["k1", "k2"] });
      expect(read.ok).toBe(true);
      if (read.ok) {
        expect(read.value.values).toEqual({ k1: { n: 1 }, k2: { n: 2 } });
        expect(read.value.evidence.rebuild?.reason).toBe("divergent");
      }
    } finally {
      removeRoot(root);
    }
  });

  test("a size-fresh index is trusted on read; a size change rebuilds it to the ledger", () => {
    const root = makeTempRoot("index-payload-divergence");
    try {
      const identity = makeIdentity(root);
      seed(root);
      const before = ledgerText(identity);
      const edge = createTestEdge();
      const path = indexPath(identity.workspaceId, root);
      const metadata = edge.indexMetadataRead(path);
      expect(metadata).toBeDefined();
      const rows = edge.indexRead(path);
      expect(rows).toBeDefined();
      if (rows === undefined || metadata === undefined) return;
      // Forge only the projected payload while keeping the recorded ledger size
      // and schema unchanged: the index is still "fresh" by DEC-03, so a read is
      // served from it without re-deriving the whole ledger (the accepted trust
      // boundary). Only a size-changing rebuild or the explicit verify catches it.
      edge.indexWrite(
        path,
        rows.map((row, index) =>
          index === 0 ? { ...row, payload: JSON.stringify("forged-index-value") } : row,
        ),
        metadata,
      );

      const served = openStore(identity, { driver: "sqlite", edge }).store.read({
        requiredKeys: ["k1"],
      });
      expect(served.ok).toBe(true);
      if (served.ok) {
        expect(served.value.values).toEqual({ k1: "forged-index-value" });
        expect(served.value.evidence.rebuild).toBeUndefined();
      }
      expect(ledgerText(identity)).toBe(before);

      // Any size-changing write (here an append through the scan driver) makes
      // the index stale; the next read rebuilds it once from verified truth.
      const scan = openStore(identity, { driver: "jsonl" }).store;
      withinFence(scan, "writer-2", (handle) => {
        scan.append(handle, { kind: "park", recordKey: "k2", payload: { n: 2 } });
      });
      const rebuilt = openStore(identity, { driver: "sqlite", edge }).store.read({
        requiredKeys: ["k1"],
      });
      expect(rebuilt.ok).toBe(true);
      if (rebuilt.ok) {
        expect(rebuilt.value.values).toEqual({ k1: { n: 1 } });
        expect(rebuilt.value.evidence.rebuild?.reason).toBe("divergent");
      }
    } finally {
      removeRoot(root);
    }
  });

  test("a failed rebuild fails exactly state.write.failed and never serves a stale read", () => {
    const root = makeTempRoot("index-rebuild-fault");
    try {
      const identity = makeIdentity(root);
      seed(root);
      rmSync(indexPath(identity.workspaceId, root), { force: true });
      const before = ledgerText(identity);
      const { store } = openStore(identity, {
        driver: "sqlite",
        edge: createTestEdge({ faults: ["index-rebuild-write"] }),
      });
      const read = store.read({ requiredKeys: ["k1"] });
      expect(read.ok).toBe(false);
      if (!read.ok) {
        expect(read.error.code).toBe("state.write.failed");
        expect(read.error.consequence).toBe("not_landed");
        expect(JSON.stringify(read.error)).not.toContain("planted-payload-");
      }
      expect(classifyDomainKind("state", "state.write.failed")).toMatchObject({
        category: "transient",
        retryable: true,
        consequence: "not_landed",
        projectionClass: "platform-provider",
      });
      expect(ledgerText(identity)).toBe(before);
    } finally {
      removeRoot(root);
    }
  });

  test("the jsonl control returns the same values with no index at all", () => {
    const root = makeTempRoot("index-jsonl-control");
    try {
      const identity = makeIdentity(root);
      seed(root);
      const { store } = openStore(identity, { driver: "jsonl" });
      const read = store.read({ requiredKeys: ["k1"] });
      expect(read.ok).toBe(true);
      if (read.ok) {
        expect(read.value.values).toEqual({ k1: { n: 1 } });
        expect(read.value.evidence.rebuild).toBeUndefined();
        expect(read.value.evidence.verification).not.toContain("index");
      }
    } finally {
      removeRoot(root);
    }
  });

  test("the recorded runtime matrix is asserted, never silently skipped", () => {
    const edge: StateRuntimeEdge = createNodeStateEdge();
    // TDR-0004 matrix: Bun 1.4.4 and Node >= 22.5 provide a built-in binding.
    // An unavailable binding must fail this assertion with the matrix reason,
    // not skip the indexed kind.
    if (!edge.indexAvailable()) {
      throw new Error(
        "sqlite binding unavailable on this runtime; the TDR-0004 matrix must be amended, not skipped",
      );
    }
    const root = makeTempRoot("index-matrix");
    try {
      const identity = createSingleStateStore(
        { ...makeIdentity(root), schemaVersion: STATE_SCHEMA_VERSION },
        { driver: "sqlite", edge },
      );
      expect(identity.read({ requiredKeys: [] }).ok).toBe(true);
    } finally {
      removeRoot(root);
    }
  });

  test("the stale-index control proves a stale value would otherwise be returned", () => {
    const root = makeTempRoot("index-stale-control");
    try {
      const identity = makeIdentity(root);
      seed(root);
      const scan = openStore(identity, { driver: "jsonl" }).store;
      withinFence(scan, "writer-2", (handle) => {
        scan.append(handle, { kind: "park", recordKey: "k2", payload: { n: 2 } });
      });
      const edge = createTestEdge();
      const stale = edge.indexRead(indexPath(identity.workspaceId, root)) ?? [];
      const staleKeys = stale.map((row) => row.key);
      expect(staleKeys).not.toContain("k2");
      expect(ledgerPath(identity).endsWith(".jsonl")).toBe(true);
      expect(readFileSync(ledgerPath(identity), "utf8")).toContain("k2");
    } finally {
      removeRoot(root);
    }
  });
});

/**
 * TC-GH222-012/013 — with only the ledger file, the index rebuilds from verified
 * ledger truth and converges with the `jsonl` verified scan: absent, corrupt, and
 * divergent (altered / deleted / phantom row) fixtures each report the rebuild
 * with the right reason, converge stably, and never mutate the ledger.
 */
describe("TC-GH222-012/013 rebuild from the ledger alone converges with the verified scan", () => {
  const seedIndexed = (
    root: string,
  ): {
    identity: ReturnType<typeof makeIdentity>;
    ledger: string;
    records: readonly { kind: string; key: string; payload: never }[];
  } => {
    const identity = makeIdentity(root);
    const { store } = openStore(identity, { driver: "sqlite" });
    withinFence(store, "w1", (handle) => {
      store.append(handle, { kind: "park", recordKey: "k1", payload: { n: 1 } });
      store.append(handle, { kind: "park", recordKey: "k2", payload: 0 });
    });
    const verified = store.readRecords();
    if (!verified.ok) throw new Error(verified.error.code);
    return {
      identity,
      ledger: readFileSync(ledgerPath(identity), "utf8"),
      records: verified.value.records as readonly {
        kind: string;
        key: string;
        payload: never;
      }[],
    };
  };

  const oracleOf = (
    records: readonly { kind: string; key: string; payload: never }[],
    sourceLedger: string,
  ): { values: Readonly<Record<string, unknown>>; count: number } => {
    const oracleRoot = makeTempRoot("gh222-index-oracle");
    try {
      const identity = makeIdentity(oracleRoot);
      const oracleStore = openStore(identity, { driver: "jsonl" }).store;
      withinFence(oracleStore, "oracle-writer", (handle) => {
        for (const record of records) {
          const appended = oracleStore.append(handle, {
            kind: record.kind,
            recordKey: record.key,
            payload: record.payload,
          });
          expect(appended.ok).toBe(true);
        }
      });
      // The oracle consumes a byte-identical ledger fixture.
      expect(readFileSync(ledgerPath(identity), "utf8")).toBe(sourceLedger);
      const oracle = oracleStore.readRecords();
      if (!oracle.ok) throw new Error(oracle.error.code);
      return {
        values: Object.fromEntries(oracle.value.records.map((row) => [row.key, row.payload])),
        count: oracle.value.records.length,
      };
    } finally {
      removeRoot(oracleRoot);
    }
  };

  const expectConverged = (
    identity: ReturnType<typeof makeIdentity>,
    oracle: { values: Readonly<Record<string, unknown>>; count: number },
    reason: "missing" | "corrupt" | "divergent",
  ): void => {
    const { store } = openStore(identity, { driver: "sqlite" });
    const read = store.read({ requiredKeys: ["k1", "k2"] });
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.value.values).toEqual(oracle.values);
    expect(read.value.evidence.recordCount).toBe(oracle.count);
    expect(read.value.evidence.rebuild?.reason).toBe(reason);

    const again = openStore(identity, { driver: "sqlite" }).store.read({
      requiredKeys: ["k1", "k2"],
    });
    expect(again.ok).toBe(true);
    if (again.ok) {
      expect(again.value.values).toEqual(oracle.values);
      expect(again.value.evidence.rebuild).toBeUndefined();
    }
  };

  test("absent and corrupt indexes rebuild and converge with the verified scan", () => {
    const root = makeTempRoot("gh222-index-alone");
    try {
      const { identity, ledger, records } = seedIndexed(root);
      const oracle = oracleOf(records, ledger);
      expect(oracle.count).toBe(2);

      rmSync(indexPath(identity.workspaceId, root), { force: true });
      expectConverged(identity, oracle, "missing");
      expect(readFileSync(ledgerPath(identity), "utf8")).toBe(ledger);

      writeFileSync(indexPath(identity.workspaceId, root), "not-a-database");
      expectConverged(identity, oracle, "corrupt");
      expect(readFileSync(ledgerPath(identity), "utf8")).toBe(ledger);
    } finally {
      removeRoot(root);
    }
  });

  test("a stale index rebuilds to ledger truth regardless of its rows", () => {
    const root = makeTempRoot("gh222-index-divergent");
    try {
      const { identity, ledger, records } = seedIndexed(root);
      const oracle = oracleOf(records, ledger);
      const path = indexPath(identity.workspaceId, root);
      const edge = createTestEdge();
      const rows = edge.indexRead(path);
      const metadata = edge.indexMetadataRead(path);
      expect(rows).toBeDefined();
      expect(metadata).toBeDefined();
      if (rows === undefined || metadata === undefined) return;

      const fixtures: Array<[string, typeof rows]> = [
        ["altered", rows.map((row, index) => (index === 1 ? { ...row, key: "k-altered" } : row))],
        ["deleted", rows.slice(1)],
        [
          "phantom",
          [
            ...rows,
            {
              sequence: 99,
              key: "k-phantom",
              kind: "park",
              checksum: rows[0]?.checksum ?? "",
              payload: JSON.stringify("phantom"),
            },
          ],
        ],
      ];
      // A recorded ledger size that no longer matches the ledger makes the index
      // stale; the rebuild ignores its rows and derives truth from the ledger.
      const staleMetadata = { ...metadata, ledgerBytes: metadata.ledgerBytes + 1 };
      for (const [label, mutated] of fixtures) {
        edge.indexWrite(path, mutated, staleMetadata);
        const read = openStore(identity, { driver: "sqlite", edge }).store.read({
          requiredKeys: ["k1", "k2"],
        });
        expect(read.ok, label).toBe(true);
        if (!read.ok) continue;
        expect(read.value.values, label).toEqual(oracle.values);
        expect(read.value.evidence.rebuild?.reason, label).toBe("divergent");
        expect(read.value.values.k2, label).toBe(0);
      }
      expect(readFileSync(ledgerPath(identity), "utf8")).toBe(ledger);
    } finally {
      removeRoot(root);
    }
  });
});

/**
 * GH-486 PH-02 — the index is size-fresh: it records the ledger byte size and
 * header schema it was built from, serves key and key-prefix reads without a
 * whole-ledger read, and is maintained incrementally after a landed append.
 */
describe("GH-486 PH-02 size-fresh index", () => {
  test("the index records the ledger byte size, schema and record count it was built from", () => {
    const root = makeTempRoot("index-metadata");
    try {
      const identity = makeIdentity(root);
      const { store, edge } = openStore(identity, { driver: "sqlite" });
      withinFence(store, "w", (handle) => {
        store.append(handle, { kind: "park", recordKey: "a", payload: 1 });
        store.append(handle, { kind: "park", recordKey: "b", payload: 2 });
      });
      const path = indexPath(identity.workspaceId, root);
      const metadata = edge.indexMetadataRead(path);
      expect(metadata).toBeDefined();
      if (metadata === undefined) return;
      expect(metadata.ledgerBytes).toBe(statSync(ledgerPath(identity)).size);
      expect(metadata.schemaVersion).toBe(identity.schemaVersion);
      expect(metadata.recordCount).toBe(2);
      // Incremental maintenance keeps every landed row, not just the last.
      expect(edge.indexRead(path)?.map((row) => row.key)).toEqual(["a", "b"]);
      const read = store.read({ requiredKeys: ["a", "b"] });
      expect(read.ok).toBe(true);
      if (read.ok) expect(read.value.evidence.rebuild).toBeUndefined();
    } finally {
      removeRoot(root);
    }
  });

  test("a size-fresh read serves values without reading the whole ledger", () => {
    const root = makeTempRoot("index-fresh-noledger");
    try {
      const identity = makeIdentity(root);
      seed(root);
      const base = createTestEdge();
      const ledger = ledgerPath(identity);
      let ledgerReads = 0;
      const counting: typeof base = {
        ...base,
        readText: (path) => {
          if (path === ledger) ledgerReads += 1;
          return base.readText(path);
        },
      };
      const { store } = openStore(identity, { driver: "sqlite", edge: counting });
      const read = store.read({ requiredKeys: ["k1"] });
      expect(read.ok).toBe(true);
      if (read.ok) {
        expect(read.value.values).toEqual({ k1: { n: 1 } });
        expect(read.value.evidence.rebuild).toBeUndefined();
      }
      // The bounded tail probe reads through readTail, never readText of the
      // whole ledger: a size-fresh indexed read never swallows the body.
      expect(ledgerReads).toBe(0);
    } finally {
      removeRoot(root);
    }
  });

  test("key and key-prefix reads cost O(result) from the key index, not the history", () => {
    const SELECT = "SELECT sequence, key, kind, checksum, payload FROM records";
    const buildRows = (count: number) => {
      const rows = [];
      for (let sequence = 1; sequence <= count; sequence += 1) {
        const payload = JSON.stringify({ n: sequence });
        rows.push({
          sequence,
          key: sequence === 1 ? "phase.transitions:GH-486" : `park.key-${sequence}`,
          kind: "park",
          checksum: "0000000000000000",
          payload,
        });
      }
      return rows;
    };
    /** Minimum milliseconds over repeated warm prefix reads. */
    const minPrefixMs = (edge: ReturnType<typeof createTestEdge>, path: string): number => {
      edge.indexReadPrefix(path, "phase.transitions:");
      let best = Number.POSITIVE_INFINITY;
      for (let round = 0; round < 50; round += 1) {
        const started = performance.now();
        edge.indexReadPrefix(path, "phase.transitions:");
        best = Math.min(best, performance.now() - started);
      }
      return best;
    };
    const measurements: { readonly count: number; readonly best: number }[] = [];
    for (const count of [10_000, 50_000, 200_000]) {
      const root = makeTempRoot(`index-prefix-cost-${count}`);
      try {
        const edge = createTestEdge();
        const path = `${root}/index.cost.sqlite`;
        edge.indexWrite(path, buildRows(count), {
          ledgerBytes: count * 100,
          schemaVersion: STATE_SCHEMA_VERSION,
          recordCount: count,
        });
        // The prefix read returns only its own family.
        expect(edge.indexReadPrefix(path, "phase.transitions:")?.map((row) => row.key)).toEqual([
          "phase.transitions:GH-486",
        ]);
        // The disposable records table carries a key index and the range query
        // uses it (SEARCH ... USING INDEX), never a full scan.
        const database = new Database(path);
        try {
          const plan = database
            .prepare(`EXPLAIN QUERY PLAN ${SELECT} WHERE key >= ? AND key < ? ORDER BY sequence`)
            .all("phase.transitions:", "phase.transitiont") as readonly {
            readonly detail?: string;
          }[];
          const text = plan.map((row) => row.detail ?? "").join("\n");
          expect(text).toContain("USING INDEX records_key");
          expect(text).not.toContain("SCAN records");
        } finally {
          database.close();
        }
        measurements.push({ count, best: minPrefixMs(edge, path) });
      } finally {
        removeRoot(root);
      }
    }
    const at10k = measurements[0]?.best ?? 0;
    const at50k = measurements[1]?.best ?? Number.POSITIVE_INFINITY;
    const at200k = measurements[2]?.best ?? Number.POSITIVE_INFINITY;
    // A scan would grow ~20x from 10k to 200k; the indexed read stays flat at
    // every size within a loose absolute-plus-relative bound.
    expect(at50k).toBeLessThan(at10k * 3 + 2);
    expect(at200k).toBeLessThan(at10k * 3 + 2);
  });

  test("a key-prefix readRecords serves only its own key family", () => {
    const root = makeTempRoot("index-prefix");
    try {
      const identity = makeIdentity(root);
      const { store, edge } = openStore(identity, { driver: "sqlite" });
      withinFence(store, "w", (handle) => {
        store.append(handle, {
          kind: "phase",
          recordKey: "phase.transitions:GH-1",
          payload: { n: 1 },
        });
        store.append(handle, { kind: "park", recordKey: "park.a", payload: 1 });
        store.append(handle, {
          kind: "phase",
          recordKey: "phase.transitions:GH-2",
          payload: { n: 2 },
        });
      });
      // Reopen so the served read is a size-fresh index read.
      const reopened = openStore(identity, { driver: "sqlite" }).store;
      const read = reopened.readRecords("phase.transitions:");
      expect(read.ok).toBe(true);
      if (read.ok) {
        expect(read.value.records.map((record) => record.key)).toEqual([
          "phase.transitions:GH-1",
          "phase.transitions:GH-2",
        ]);
        expect(read.value.evidence.rebuild).toBeUndefined();
      }
      // The index itself still holds every record; the prefix read is a projection.
      expect(edge.indexRead(indexPath(identity.workspaceId, root))).toHaveLength(3);
    } finally {
      removeRoot(root);
    }
  });
});
