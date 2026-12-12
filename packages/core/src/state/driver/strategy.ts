/**
 * Driver read strategies (GH-174 F-3, TDR-0004 §2/§4; GH-486 PH-02).
 *
 * Both strategies consume the same verified ledger records. The `scan` kind
 * derives values directly from the ledger; the `indexed` kind maintains a
 * disposable, size-fresh SQLite index whose records are never truth. The indexed
 * kind serves key and key-prefix reads from the index and rebuilds it only when
 * it is absent or stale (GH-486 DEC-03), and maintains it incrementally after a
 * landed append.
 */
import type { StateRecord, StateVerificationClass } from "#contracts";
import type { StateIndexMetadata, StateIndexRow, StateRuntimeEdge } from "../edge.js";

/** One incremental index maintenance request after a landed append. */
export type StateIndexAppendInput = {
  readonly indexPath: string;
  readonly schemaVersion: string;
  /** The landed record's sequence (equal to the new record count). */
  readonly sequence: number;
  /** The ledger byte size observed immediately before this append landed. */
  readonly preAppendBytes: number;
  /** The ledger byte size observed immediately after this append landed. */
  readonly postAppendBytes: number;
  readonly row: StateIndexRow;
};

/** The scan kind: the ledger is the only read path (correctness baseline). */
export type StateScanStrategy = {
  readonly kind: "scan";
  readonly verification: readonly StateVerificationClass[];
  /** The scan kind keeps no derived projection. */
  afterAppend(): void;
};

/** The indexed kind: derived, disposable, freshness-gated, rebuilt from truth. */
export type StateIndexStrategy = {
  readonly kind: "indexed";
  readonly verification: readonly StateVerificationClass[];
  /** Rows for the given keys (latest-per-key is the caller's fold). */
  readKeys(
    indexPath: string,
    keys: readonly string[],
    edge: StateRuntimeEdge,
  ): readonly StateIndexRow[] | undefined;
  /** All rows, or the rows whose key carries `prefix`. */
  readRows(
    indexPath: string,
    prefix: string | undefined,
    edge: StateRuntimeEdge,
  ): readonly StateIndexRow[] | undefined;
  /** Replace the whole index from verified ledger records; throws on failure. */
  rebuild(
    indexPath: string,
    records: readonly StateRecord[],
    metadata: StateIndexMetadata,
    edge: StateRuntimeEdge,
  ): void;
  /** Best-effort incremental maintenance after a landed append (never fails a write). */
  afterAppend(input: StateIndexAppendInput, edge: StateRuntimeEdge): void;
};

export type StateReadStrategy = StateScanStrategy | StateIndexStrategy;

const asRows = (records: readonly StateRecord[]): readonly StateIndexRow[] =>
  records.map((record) => ({
    sequence: record.sequence,
    key: record.key,
    kind: record.kind,
    checksum: record.checksum,
    payload: JSON.stringify(record.payload),
  }));

/** The scan kind: the ledger is the only read path (correctness baseline). */
export const createJsonlStrategy = (): StateScanStrategy => ({
  kind: "scan",
  verification: ["framing", "terminal", "sequence", "checksum"],
  afterAppend: () => {
    // The scan kind needs no derived projection.
  },
});

/** The indexed kind: derived, disposable, rebuilt from verified ledger truth. */
export const createSqliteStrategy = (): StateIndexStrategy => ({
  kind: "indexed",
  verification: ["framing", "terminal", "sequence", "checksum", "index"],
  readKeys: (indexPath, keys, edge) => edge.indexReadKeys(indexPath, keys),
  readRows: (indexPath, prefix, edge) =>
    prefix === undefined ? edge.indexRead(indexPath) : edge.indexReadPrefix(indexPath, prefix),
  rebuild: (indexPath, records, metadata, edge) => {
    edge.raiseFault("index-rebuild-write");
    edge.indexWrite(indexPath, asRows(records), metadata);
  },
  afterAppend: (input, edge) => {
    if (!edge.indexAvailable()) return;
    const metadata: StateIndexMetadata = {
      ledgerBytes: input.postAppendBytes,
      schemaVersion: input.schemaVersion,
      recordCount: input.sequence,
    };
    try {
      const existing = edge.indexMetadataRead(input.indexPath);
      // An incremental append is valid only when the index already describes
      // exactly the ledger bytes that preceded this append and holds every
      // earlier record; otherwise the index is left stale for the next read.
      if (
        existing !== undefined &&
        existing.ledgerBytes === input.preAppendBytes &&
        existing.schemaVersion === input.schemaVersion &&
        existing.recordCount === input.sequence - 1
      ) {
        edge.indexAppend(input.indexPath, input.row, metadata);
        return;
      }
      // The first append over an empty ledger seeds a fresh one-row index, so a
      // freshly written store carries an index without ever reading it whole.
      if (input.preAppendBytes === 0 && input.sequence === 1) {
        edge.indexWrite(input.indexPath, [input.row], metadata);
      }
    } catch {
      // The index is disposable: the ledger landed, the next read rebuilds.
    }
  },
});
