/**
 * GH-604 compile-time probe for StoreObservable (AC-02, PROOF-14, TC-12).
 *
 * Not named `*.test.ts`, so Bun test discovery ignores it; `tests/types/tsconfig.json`
 * compiles it through the root `typecheck` script (cmd-typecheck). A valid
 * allowed-field assignment compiles, disallowed path/storePath/root/digest/
 * checksum fields are rejected by `@ts-expect-error`, and the exact top-level
 * key set is asserted.
 */
import type {
  StoreObservable,
  StoreObservableEvidence,
  StoreObservableRecord,
} from "../fixtures/state/store-conformance-harness";

type Exact<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;

type ObservableKeys = keyof StoreObservable;
type RecordKeys = keyof StoreObservableRecord;
type EvidenceKeys = keyof StoreObservableEvidence;

export type StoreObservableKeySetExact = Exact<
  ObservableKeys,
  "status" | "error" | "records" | "values" | "evidence"
>;
export type StoreObservableRecordKeySetExact = Exact<
  RecordKeys,
  "kind" | "key" | "sequence" | "payload"
>;
export type StoreObservableEvidenceKeySetExact = Exact<
  EvidenceKeys,
  "verifiedEmpty" | "recordCount" | "atSeq" | "unreadable" | "verification" | "closed"
>;

export const observableKeySetExact: StoreObservableKeySetExact = true;
export const recordKeySetExact: StoreObservableRecordKeySetExact = true;
export const evidenceKeySetExact: StoreObservableEvidenceKeySetExact = true;

export const validObservable: StoreObservable = {
  status: "ok",
  records: [
    {
      kind: "blocker.question",
      key: "blockers.questions:1",
      sequence: 1,
      payload: { source: "group" },
    },
  ],
  values: { "blockers.questions:1": { source: "group" } },
  evidence: {
    verifiedEmpty: false,
    recordCount: 1,
    atSeq: { group: 1 },
    unreadable: [{ shard: "GH-20", code: "state.store.torn" }],
    verification: ["framing", "terminal", "sequence", "checksum"],
    closed: false,
  },
};

export const validErrorObservable: StoreObservable = {
  status: "error",
  error: { code: "state.store.unknown" },
};

// @ts-expect-error StoreObservable rejects a path field.
export const withPath: StoreObservable = { status: "ok", path: "/tmp/state" };

// @ts-expect-error StoreObservable rejects a storePath field.
export const withStorePath: StoreObservable = { status: "ok", storePath: "/tmp/state" };

// @ts-expect-error StoreObservable rejects a root field.
export const withRoot: StoreObservable = { status: "ok", root: "/tmp/state" };

// @ts-expect-error StoreObservable rejects a digest field.
export const withDigest: StoreObservable = { status: "ok", digest: "digest-value" };

// @ts-expect-error StoreObservable rejects a checksum field.
export const withChecksum: StoreObservable = { status: "ok", checksum: "checksum-value" };

export const withRecordChecksum: StoreObservable = {
  status: "ok",
  records: [
    {
      kind: "k",
      key: "k",
      sequence: 1,
      payload: null,
      // @ts-expect-error a record never carries a checksum field.
      checksum: "abc",
    },
  ],
};

export const withEvidenceStorePath: StoreObservable = {
  status: "ok",
  evidence: {
    verifiedEmpty: true,
    recordCount: 0,
    // @ts-expect-error evidence never carries a storePath field.
    storePath: "/tmp/state",
  },
};
