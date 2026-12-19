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
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { declareQueueEntry, readQueueFold } from "../../packages/core/src/app/index";
import {
  LOCAL_CALLER_PRINCIPAL,
  QUEUE_DEPENDENCY_RECORD_KIND,
  QUEUE_DEPENDENCY_SCHEMA,
  QUEUE_ENTRY_RECORD_KIND,
  QUEUE_ENTRY_SCHEMA,
  type QueueDependencyRecord,
  type QueueEntryRecord,
  STATE_SCHEMA_VERSION,
  type StateAppendRequest,
} from "../../packages/core/src/contracts/index";
import { foldQueueGraph, queueGraphDocument } from "../../packages/core/src/domain/queue-graph";
import {
  createNodeStateEdge,
  createSingleStateStore,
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
  /** The landed record kinds, in append order. */
  landedKinds: string[];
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
      if (path.includes("/ledger.") && path.endsWith(".jsonl")) {
        counter.ledgerAppends += 1;
        for (const line of text.split("\n").filter((entry) => entry.trim() !== "")) {
          try {
            const parsed = JSON.parse(line.trim()) as { readonly kind?: unknown };
            counter.landedKinds.push(typeof parsed.kind === "string" ? parsed.kind : "unknown");
          } catch {
            counter.landedKinds.push("unparseable");
          }
        }
      }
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
      const counter: Counter = { fenceAcquisitions: 0, ledgerAppends: 0, landedKinds: [] };
      const store = createSingleStateStore(identity, {
        driver: "jsonl",
        edge: countingEdge(counter),
      });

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
      expect(counter.ledgerAppends).toBe(1);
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
      const counter: Counter = { fenceAcquisitions: 0, ledgerAppends: 0, landedKinds: [] };
      const store = createSingleStateStore(identity, {
        driver: "jsonl",
        edge: countingEdge(counter),
      });

      // The pre-command fold is the input the command builds every payload
      // from; reading it here (before the command) makes the expectation a
      // pre-acquisition prediction rather than a post-append reconstruction.
      const beforeFold = readQueueFold(store);
      expect(beforeFold.ok).toBe(true);
      if (!beforeFold.ok) return;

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
      // document, all built before the acquisition and landed under one handle.
      expect(counter.fenceAcquisitions).toBe(1);
      expect(counter.ledgerAppends).toBe(2);
      expect(counter.landedKinds).toEqual([
        QUEUE_ENTRY_RECORD_KIND,
        QUEUE_DEPENDENCY_RECORD_KIND,
        "document",
      ]);

      const records = ledgerRecords(identity);
      const entry = records.find((record) => record.kind === QUEUE_ENTRY_RECORD_KIND);
      const dependency = records.find((record) => record.kind === QUEUE_DEPENDENCY_RECORD_KIND);
      const document = records.find((record) => record.kind === "document");
      expect(entry).toBeDefined();
      expect(dependency).toBeDefined();
      expect(document).toBeDefined();
      if (entry === undefined || dependency === undefined || document === undefined) return;

      // The landed checksums are the checksums of the payloads the caller
      // assembled before the acquisition; the ledger never re-reads a payload
      // to derive them.
      expect(entry.checksum).toBe(independentChecksum(entry.payload));
      expect(dependency.checksum).toBe(independentChecksum(dependency.payload));
      expect(document.checksum).toBe(independentChecksum(document.payload));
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

      // The third record is the derived queue-graph document, built from the
      // pre-fence fold plus the two prepared appends. Its payload must equal
      // what that predicted post-append fold yields.
      const predictedDocument = queueGraphDocument(
        foldQueueGraph(
          [...beforeFold.value.entryRecords, entry.payload as unknown as QueueEntryRecord],
          [
            ...beforeFold.value.dependencyRecords,
            dependency.payload as unknown as QueueDependencyRecord,
          ],
        ),
      );
      expect(document.payload).toEqual(predictedDocument);
    } finally {
      removeRoot(root);
    }
  });

  test("a concurrent writer between the pre-read and the acquisition is projected, under one acquisition", () => {
    const root = makeTempRoot("batch-fence-queue-concurrent");
    try {
      const identity = makeIdentity(root, {
        workspaceId: "batch-queue-concurrent",
        fenceNamespace: "fence-batch-queue-concurrent",
      });
      const counter: Counter = { fenceAcquisitions: 0, ledgerAppends: 0, landedKinds: [] };
      const store = createSingleStateStore(identity, {
        driver: "jsonl",
        edge: countingEdge(counter),
      });

      // Between the intent's pre-read and its acquisition, a different ref is
      // declared. The derived document must include it, so the document is
      // recomputed from the in-fence fold rather than reused stale.
      let injected = false;
      let acquisitionsBeforeOuter = 0;
      const concurrent = new Proxy(store, {
        get(target, property, receiver) {
          if (property === "acquireFence") {
            return (token: string) => {
              if (!injected) {
                injected = true;
                declareQueueEntry(target, {
                  ref: "GH-200",
                  repository: REPO,
                  repositoryRoot: ROOT_PATH,
                  priority: 1,
                  recordedAt: NOW,
                  fenceToken: "concurrent-writer",
                });
                acquisitionsBeforeOuter = counter.fenceAcquisitions;
              }
              return target.acquireFence(token);
            };
          }
          return Reflect.get(target, property, receiver);
        },
      });

      const declared = declareQueueEntry(concurrent, {
        ref: "GH-486",
        repository: REPO,
        repositoryRoot: ROOT_PATH,
        priority: 5,
        edges: ["GH-100"],
        recordedAt: NOW,
        fenceToken: "batch-queue-writer",
      });
      expect(declared.ok).toBe(true);
      // The outer intent acquired the fence exactly once for its whole batch.
      expect(counter.fenceAcquisitions).toBe(acquisitionsBeforeOuter + 1);

      const records = ledgerRecords(identity);
      const documents = records.filter((record) => record.kind === "document");
      const finalDocument = documents[documents.length - 1] as LandedRecord | undefined;
      expect(finalDocument).toBeDefined();
      if (finalDocument === undefined) return;
      const entries = (finalDocument.payload as { readonly entries?: readonly { ref: string }[] })
        .entries;
      expect(entries?.map((entry) => entry.ref).sort()).toEqual(["GH-200", "GH-486"]);
    } finally {
      removeRoot(root);
    }
  });
});

describe("GH-543 RFIND-28 legacy-root change-scoped fence", () => {
  test("a change-scoped fence on a never-split legacy root takes the root fence and creates no shard", () => {
    const root = makeTempRoot("batch-fence-legacy-root");
    try {
      const identity = makeIdentity(root, {
        workspaceId: "default",
        fenceNamespace: "cli",
      });
      const payload = { schema: "delivery.commit.telemetry.v1", probe: "legacy-root" };
      const checksum = independentChecksum(payload);
      writeFileSync(
        join(root, "ledger.default.jsonl"),
        `${JSON.stringify({
          schemaVersion: STATE_SCHEMA_VERSION,
          kind: "commit.telemetry",
          key: "commit.telemetry:GH-123",
          sequence: 1,
          checksum,
          payload,
        })}\n`,
        { mode: 0o600 },
      );
      const store = createStateStore(identity, {
        driver: "jsonl",
        edge: createNodeStateEdge(),
      });
      const before = store.readRecords("commit.telemetry:GH-123");
      expect(before.ok).toBe(true);
      if (before.ok) expect(before.value.records).toHaveLength(1);

      const acquired = store.acquireFence("legacy-commit", "GH-123");
      expect(acquired.ok).toBe(true);
      if (!acquired.ok) return;
      // The legacy root keeps single-ledger placement: no change shard is
      // created as a fence side effect.
      expect(existsSync(join(root, "changes", "GH-123"))).toBe(false);
      const appended = store.append(acquired.value.handle, {
        kind: "outbox.effect",
        recordKey: "outbox.effects:legacy:1",
        payload: { probe: "legacy" },
        workItemRef: "GH-123",
      });
      expect(appended.ok).toBe(true);
      store.releaseFence(acquired.value.handle);
      expect(existsSync(join(root, "changes", "GH-123"))).toBe(false);

      const after = store.readRecords("commit.telemetry:GH-123");
      expect(after.ok).toBe(true);
      if (after.ok) expect(after.value.records).toHaveLength(1);
    } finally {
      removeRoot(root);
    }
  });
});

describe("GH-543 RFIND-17 bounded recent-record read", () => {
  test("readRecentRecords reads only a constant tail window and returns the matching recent records", () => {
    const root = makeTempRoot("batch-fence-recent");
    try {
      const identity = makeIdentity(root, {
        workspaceId: "recent",
        fenceNamespace: "fence-recent",
      });
      const payload = { probe: true };
      const checksum = independentChecksum(payload);
      const total = 20_000;
      const lines: string[] = [];
      for (let sequence = 1; sequence <= total; sequence += 1) {
        const recent = sequence > total - 3;
        lines.push(
          JSON.stringify({
            schemaVersion: STATE_SCHEMA_VERSION,
            kind: recent ? "outbox.effect" : "park",
            key: recent ? "outbox.effects:effect-recent" : `park:${String(sequence)}`,
            sequence,
            checksum,
            payload,
          }),
        );
      }
      writeFileSync(ledgerPath(identity), `${lines.join("\n")}\n`, { mode: 0o600 });

      let readBytes = 0;
      const base = createNodeStateEdge();
      const edge: StateRuntimeEdge = {
        ...base,
        readTail: (path, maxBytes) => {
          const text = base.readTail(path, maxBytes);
          readBytes += Buffer.byteLength(text, "utf8");
          return text;
        },
        readText: (path) => {
          const text = base.readText(path);
          readBytes += Buffer.byteLength(text, "utf8");
          return text;
        },
      };
      const store = createSingleStateStore(identity, { driver: "jsonl", edge });
      const windowBytes = 2 * 1024;
      const read = store.readRecentRecords?.("outbox.effects:", windowBytes);
      expect(read?.ok).toBe(true);
      if (read?.ok !== true) return;
      expect(read.value.records.map((record) => record.key)).toEqual([
        "outbox.effects:effect-recent",
        "outbox.effects:effect-recent",
        "outbox.effects:effect-recent",
      ]);
      expect(readBytes).toBeGreaterThan(0);
      expect(readBytes).toBeLessThanOrEqual(windowBytes + 1024);
      // The whole-ledger surface remains available and distinct.
      const full = store.readRecords("outbox.effects:");
      expect(full.ok).toBe(true);
      if (full.ok) expect(full.value.records).toHaveLength(3);
    } finally {
      removeRoot(root);
    }
  });
});

describe("GH-543 RFIND-37 fence handoff wait seam", () => {
  const fencePathOf = (identity: ReturnType<typeof makeIdentity>): string =>
    `${identity.stateDirectory}/fence.${encodeURIComponent(identity.workspaceId)}.lock`;

  test("acquireFence waits through waitForFenceRelease and hands off when the fence releases", () => {
    const root = makeTempRoot("batch-fence-handoff");
    try {
      const identity = makeIdentity(root, {
        workspaceId: "handoff",
        fenceNamespace: "fence-handoff",
      });
      const holder = createSingleStateStore(identity, {
        driver: "jsonl",
        edge: createNodeStateEdge(),
      });
      const held = holder.acquireFence("holder");
      expect(held.ok).toBe(true);
      if (!held.ok) return;

      const waits: { readonly path: string; readonly milliseconds: number }[] = [];
      const base = createNodeStateEdge();
      const edge: StateRuntimeEdge = {
        ...base,
        waitForFenceRelease: (path, milliseconds) => {
          waits.push({ path, milliseconds });
          holder.releaseFence(held.value.handle);
          // The release is observable immediately; the seam returns early.
          base.waitForFenceRelease?.(path, milliseconds);
        },
      };
      const waiter = createSingleStateStore(identity, { driver: "jsonl", edge });
      const acquired = waiter.acquireFence("waiter");
      expect(acquired.ok).toBe(true);
      if (acquired.ok) waiter.releaseFence(acquired.value.handle);

      expect(waits).toHaveLength(1);
      expect(waits[0]?.path).toBe(fencePathOf(identity));
      // The first backoff is 25 ms plus the deterministic 0-10 ms jitter.
      expect(waits[0]?.milliseconds).toBeGreaterThanOrEqual(25);
      expect(waits[0]?.milliseconds).toBeLessThanOrEqual(25 + 10);
    } finally {
      removeRoot(root);
    }
  });

  test("an edge that overrides sleep receives one pacing sleep instead of slice polling", () => {
    const root = makeTempRoot("batch-fence-handoff-sleep");
    try {
      const identity = makeIdentity(root, {
        workspaceId: "handoff-sleep",
        fenceNamespace: "fence-handoff-sleep",
      });
      const holder = createSingleStateStore(identity, {
        driver: "jsonl",
        edge: createNodeStateEdge(),
      });
      const held = holder.acquireFence("holder");
      expect(held.ok).toBe(true);
      if (!held.ok) return;

      const sleeps: number[] = [];
      const base = createNodeStateEdge();
      const edge: StateRuntimeEdge = {
        ...base,
        sleep: (milliseconds) => {
          sleeps.push(milliseconds);
          holder.releaseFence(held.value.handle);
        },
      };
      const waiter = createSingleStateStore(identity, { driver: "jsonl", edge });
      const acquired = waiter.acquireFence("waiter");
      expect(acquired.ok).toBe(true);
      if (acquired.ok) waiter.releaseFence(acquired.value.handle);

      expect(sleeps).toHaveLength(1);
      expect(sleeps[0]).toBeGreaterThanOrEqual(25);
      expect(sleeps[0]).toBeLessThanOrEqual(25 + 10);
    } finally {
      removeRoot(root);
    }
  });
});
