/**
 * AC-05 (GH-486) — one effect batch acquires the state fence exactly once and
 * every payload is assembled before the acquisition.
 *
 * The counting edge port observes `createExclusiveFile` on the fence path and
 * `appendFile` on the ledger path. The store-level case proves the batch method
 * writes several records under one already-held handle; the queue case proves
 * the rewired intent mutation (entry + dependency + graph document) still
 * acquires the fence once, not once per record.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { declareQueueEntry } from "../../packages/core/src/app/index";
import {
  LOCAL_CALLER_PRINCIPAL,
  QUEUE_DEPENDENCY_RECORD_KIND,
  QUEUE_DEPENDENCY_SCHEMA,
  QUEUE_ENTRY_RECORD_KIND,
  QUEUE_ENTRY_SCHEMA,
  type StateAppendRequest,
} from "../../packages/core/src/contracts/index";
import {
  createNodeStateEdge,
  createStateStore,
  type StateRuntimeEdge,
} from "../../packages/core/src/state/index";
import {
  independentChecksum,
  ledgerPath,
  makeIdentity,
  makeTempRoot,
  removeRoot,
} from "../fixtures/state/harness";

const NOW = "2026-12-11T00:00:00Z";
const REPO = "github.com/owner/repo-batch";
const ROOT_PATH = "/home/user/checkouts/repo-batch";

type Counter = {
  fenceAcquisitions: number;
  ledgerAppends: number;
};

/** Wrap the production edge and count fence acquisitions and ledger appends. */
const countingEdge = (counter: Counter): StateRuntimeEdge => {
  const base = createNodeStateEdge();
  const edge: StateRuntimeEdge = {
    ...base,
    createExclusiveFile: (path, text) => {
      if (path.includes("/fence.") && path.endsWith(".lock")) counter.fenceAcquisitions += 1;
      return base.createExclusiveFile(path, text);
    },
    appendFile: (path, text) => {
      if (path.includes("/ledger.") && path.endsWith(".jsonl")) counter.ledgerAppends += 1;
      base.appendFile(path, text);
    },
  };
  return edge;
};

type LandedRecord = {
  readonly kind: string;
  readonly key: string;
  readonly checksum: string;
  readonly payload: unknown;
};

const ledgerRecords = (identity: ReturnType<typeof makeIdentity>): readonly LandedRecord[] => {
  const text = readFileSync(ledgerPath(identity), "utf8");
  return text
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => JSON.parse(line) as LandedRecord);
};

describe("AC-05 one fence covers a batch and payloads are pre-built", () => {
  test("appendBatch writes every request under one already-held fence", () => {
    const root = makeTempRoot("batch-fence-store");
    try {
      const identity = makeIdentity(root, { workspaceId: "batch", fenceNamespace: "fence-batch" });
      const counter: Counter = { fenceAcquisitions: 0, ledgerAppends: 0 };
      const store = createStateStore(identity, { driver: "jsonl", edge: countingEdge(counter) });

      // The caller assembles the payloads before it touches the fence.
      const requests: readonly StateAppendRequest[] = [
        { kind: "probe", recordKey: "probe:a", payload: { a: 1 } },
        { kind: "probe", recordKey: "probe:b", payload: { b: 2 } },
      ];
      const expectedChecksums = requests.map((request) => independentChecksum(request.payload));

      const acquired = store.acquireFence("batch-writer");
      expect(acquired.ok).toBe(true);
      if (!acquired.ok) return;
      const appended = store.appendBatch?.(acquired.value.handle, requests);
      expect(appended?.ok).toBe(true);
      store.releaseFence(acquired.value.handle);

      if (appended?.ok === true) {
        expect(appended.value.map((outcome) => outcome.sequence)).toEqual([1, 2]);
        expect(appended.value.map((outcome) => outcome.checksum)).toEqual(expectedChecksums);
      }
      // Exactly one acquisition for the whole batch; every record landed.
      expect(counter.fenceAcquisitions).toBe(1);
      expect(counter.ledgerAppends).toBe(2);
    } finally {
      removeRoot(root);
    }
  });

  test("a queue intent batch acquires the fence once and lands every record", () => {
    const root = makeTempRoot("batch-fence-queue");
    try {
      const identity = makeIdentity(root, {
        workspaceId: "batch-queue",
        fenceNamespace: "fence-batch-queue",
      });
      const counter: Counter = { fenceAcquisitions: 0, ledgerAppends: 0 };
      const store = createStateStore(identity, { driver: "jsonl", edge: countingEdge(counter) });

      const declared = declareQueueEntry(store, {
        ref: "GH-486",
        repository: REPO,
        repositoryRoot: ROOT_PATH,
        priority: 5,
        edges: ["GH-100"],
        recordedAt: NOW,
        fenceToken: "batch-queue-writer",
      });
      expect(declared.ok).toBe(true);
      // One acquisition, several records: the intent pair plus the derived graph
      // document, all under the same held handle.
      expect(counter.fenceAcquisitions).toBe(1);
      expect(counter.ledgerAppends).toBeGreaterThanOrEqual(3);

      const records = ledgerRecords(identity);
      const entry = records.find((record) => record.kind === QUEUE_ENTRY_RECORD_KIND);
      const dependency = records.find((record) => record.kind === QUEUE_DEPENDENCY_RECORD_KIND);
      expect(entry).toBeDefined();
      expect(dependency).toBeDefined();
      if (entry === undefined || dependency === undefined) return;

      // The landed checksums are the checksums of the payloads the caller
      // assembled before the acquisition; the ledger never re-reads a payload
      // to derive them.
      expect(entry.checksum).toBe(independentChecksum(entry.payload));
      expect(dependency.checksum).toBe(independentChecksum(dependency.payload));
      expect(entry.payload).toMatchObject({
        schema: QUEUE_ENTRY_SCHEMA,
        ref: "GH-486",
        repository: REPO,
        repositoryRoot: ROOT_PATH,
        priority: 5,
        recordedAt: NOW,
        callerPrincipal: LOCAL_CALLER_PRINCIPAL,
      });
      expect(dependency.payload).toMatchObject({
        schema: QUEUE_DEPENDENCY_SCHEMA,
        ref: "GH-486",
        edges: ["GH-100"],
        recordedAt: NOW,
        callerPrincipal: LOCAL_CALLER_PRINCIPAL,
      });
    } finally {
      removeRoot(root);
    }
  });
});
