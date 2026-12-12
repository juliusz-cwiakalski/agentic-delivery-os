/**
 * TC-15 / AC-15 / PROOF-15 (GH-489 PH-04) — the workflow, queue, lease and park
 * folds are computed in the service and served at the pinned sequence, and the
 * client folds none of them.
 *
 * The shard carries workflow transitions, queue entries with a later removal, a
 * lease with a released update, and a park with a withdrawn update. Each fold is
 * asked at the current sequence and again at an earlier pinned sequence, so the
 * answer reflects exactly the records at or before that sequence. The client's
 * `foldAt` issues a `fold` operation over the wire and returns the service's
 * precomputed result; it performs no fold itself.
 */
import { describe, expect, test } from "bun:test";
import {
  QUEUE_ENTRY_SCHEMA,
  QUEUE_LEASE_SCHEMA,
  QUEUE_PARK_SCHEMA,
  QUEUE_REMOVAL_SCHEMA,
  STATE_SCHEMA_VERSION,
  type StateRecord,
  type StateStoreIdentity,
} from "../../packages/core/src/contracts/index";
import { buildRecord } from "../../packages/core/src/state/ledger";
import {
  createStateServiceClient,
  createStateServiceEngine,
  decodeStateServiceFrame,
} from "../../packages/core/src/state/service/index";
import type { StateServiceRequestFrame } from "../../packages/core/src/contracts/index";
import {
  buildServiceBackend,
  createMemoryEdge,
  createSyncClientTransport,
  TEST_CLIENT_IDENTITY,
} from "../fixtures/state/service-harness";

const ROOT = "/virtual/state/folds";
const CHANGE = "GH-1";
const REPO = "github.com/acme/repo";

const record = (
  kind: string,
  key: string,
  sequence: number,
  payload: Record<string, unknown>,
): StateRecord => buildRecord(kind, key, sequence, payload as never, STATE_SCHEMA_VERSION);

const entry = (ref: string, sequence: number): StateRecord =>
  record("queue.entry", `queue.entries:${ref}`, sequence, {
    schema: QUEUE_ENTRY_SCHEMA,
    ref,
    priority: 100,
    recordedAt: "2026-01-01T00:00:00.000Z",
  });

const removal = (ref: string, sequence: number): StateRecord =>
  record("queue.removal", `queue.removals:${ref}`, sequence, {
    schema: QUEUE_REMOVAL_SCHEMA,
    ref,
    reason: "landed",
    recordedAt: "2026-01-01T00:00:01.000Z",
  });

const lease = (ref: string, operation: "acquired" | "released", sequence: number): StateRecord =>
  record("queue.lease", `queue.leases:${REPO}#${ref}`, sequence, {
    schema: QUEUE_LEASE_SCHEMA,
    leaseId: `${REPO}#holder@2026-01-01T00:00:00.000Z`,
    scope: "repo-exclusive",
    repository: REPO,
    holder: "holder",
    ref,
    runner: "lane",
    weightClass: "standard",
    operation,
    acquiredAt: "2026-01-01T00:00:00.000Z",
    heartbeatAt: "2026-01-01T00:00:00.000Z",
    ttlMs: 90_000,
    recordedAt: "2026-01-01T00:00:00.000Z",
  });

const park = (
  ref: string,
  recoveryState: "parked" | "clear-observed" | "released",
  sequence: number,
): StateRecord =>
  record("queue.park", `queue.parks:${ref}`, sequence, {
    schema: QUEUE_PARK_SCHEMA,
    ref,
    repository: REPO,
    cause: "provider-window",
    conditionType: "provider-window",
    condition: { type: "provider-window", expiresAt: "2026-01-01T01:00:00.000Z" },
    recheckMs: 60_000,
    evaluatedAt: "2026-01-01T00:00:00.000Z",
    recoveryState,
    recordedAt: "2026-01-01T00:00:00.000Z",
  });

const transition = (phaseId: string, sequence: number): StateRecord =>
  record("phase.transition", `phase.transitions:${CHANGE}`, sequence, {
    changeRef: CHANGE,
    phaseId,
    operation: "complete",
    timestamp: "2026-01-01T00:00:00.000Z",
    outcome: "landed",
    transitions: [
      {
        changeRef: CHANGE,
        phaseId,
        operation: "complete",
        timestamp: "2026-01-01T00:00:00.000Z",
        outcome: "landed",
      },
    ],
  });

/** The synthetic shard: sequences chosen so a pinned read can precede updates. */
const buildShardRecords = (): readonly StateRecord[] => [
  entry("GH-A", 1),
  entry("GH-B", 2),
  entry("GH-C", 3),
  lease("GH-A", "acquired", 4),
  park("GH-A", "parked", 5),
  transition("PH-01", 6),
  removal("GH-C", 7),
  lease("GH-B", "acquired", 8),
  lease("GH-B", "released", 9),
  park("GH-B", "parked", 10),
  park("GH-B", "released", 11),
  park("GH-A", "clear-observed", 12),
];

const IDENTITY: StateStoreIdentity = {
  level: "local",
  workspaceId: "default",
  fenceNamespace: "cli",
  schemaVersion: STATE_SCHEMA_VERSION,
  stateDirectory: ROOT,
};

const createServiceEngine = () => createStateServiceEngine({ records: buildShardRecords() });

const operationOf = (bytes: Uint8Array): string | undefined => {
  if (bytes.length < 4) return undefined;
  const helloLength = new DataView(bytes.buffer, bytes.byteOffset, 4).getUint32(0, false);
  const requestOffset = 4 + helloLength;
  if (bytes.length < requestOffset + 4) return undefined;
  const decoded = decodeStateServiceFrame(bytes.slice(requestOffset));
  if (!decoded.ok || decoded.value.frame !== "request") return undefined;
  return (decoded.value as StateServiceRequestFrame).operation;
};

describe("TC-15 service folds at the pinned sequence", () => {
  test("workflow, queue, lease and park folds reflect the records at that sequence", () => {
    const engine = createServiceEngine();
    const current = engine.currentSeq();
    expect(current).toBe(12);

    // The full shard: GH-C removed, GH-B lease released, GH-B park withdrawn.
    const queue = engine.foldAt(current, "queue");
    expect(queue.ok).toBe(true);
    if (queue.ok)
      expect(queue.value).toEqual({
        seq: current,
        fold: "queue",
        value: { refs: ["GH-A", "GH-B"] },
      });

    const leases = engine.foldAt(current, "leases");
    expect(leases.ok).toBe(true);
    if (leases.ok && leases.value.fold === "leases") {
      expect(leases.value.value.leases.map((item) => item.ref)).toEqual(["GH-A"]);
      expect(leases.value.value.leases[0]?.operation).toBe("acquired");
    }

    const parks = engine.foldAt(current, "parks");
    expect(parks.ok).toBe(true);
    if (parks.ok && parks.value.fold === "parks") {
      expect(parks.value.value.parks.map((item) => item.ref)).toEqual(["GH-A"]);
      expect(parks.value.value.parks[0]?.recoveryState).toBe("clear-observed");
    }

    const workflow = engine.foldAt(current, "workflow");
    expect(workflow.ok).toBe(true);
    if (workflow.ok && workflow.value.fold === "workflow") {
      const change = workflow.value.value.changes.find((item) => item.changeRef === CHANGE);
      expect(change?.phases["PH-01"]?.completed).toBe("2026-01-01T00:00:00.000Z");
    }

    // The earlier pinned sequence: GH-C present, GH-B has no lease or park yet.
    const pinned = 6;
    const earlyQueue = engine.foldAt(pinned, "queue");
    expect(earlyQueue.ok).toBe(true);
    if (earlyQueue.ok) {
      expect(earlyQueue.value).toEqual({
        seq: pinned,
        fold: "queue",
        value: { refs: ["GH-A", "GH-B", "GH-C"] },
      });
    }
    const earlyLeases = engine.foldAt(pinned, "leases");
    if (earlyLeases.ok && earlyLeases.value.fold === "leases") {
      expect(earlyLeases.value.value.leases.map((item) => item.ref)).toEqual(["GH-A"]);
    }
    const earlyParks = engine.foldAt(pinned, "parks");
    if (earlyParks.ok && earlyParks.value.fold === "parks") {
      expect(earlyParks.value.value.parks.map((item) => item.ref)).toEqual(["GH-A"]);
      expect(earlyParks.value.value.parks[0]?.recoveryState).toBe("parked");
    }
  });

  test("the client asks the service for each fold and folds none itself", () => {
    const backend = buildServiceBackend({
      edge: createMemoryEdge(),
      root: ROOT,
      records: buildShardRecords(),
    });
    const operations: string[] = [];
    const transport = createSyncClientTransport(backend.server, {
      onExchange: (bytes) => {
        const operation = operationOf(bytes);
        if (operation !== undefined) operations.push(operation);
      },
    });
    const client = createStateServiceClient({
      identity: IDENTITY,
      transport,
      client: TEST_CLIENT_IDENTITY,
    });

    const seq = backend.engine.currentSeq();
    for (const fold of ["workflow", "queue", "leases", "parks"] as const) {
      const viaClient = client.foldAt(fold, seq);
      const viaService = backend.engine.foldAt(seq, fold);
      expect(viaClient.ok).toBe(true);
      expect(viaService.ok).toBe(true);
      if (viaClient.ok && viaService.ok) expect(viaClient.value).toEqual(viaService.value);
    }

    // Every fold travelled a `fold` operation to the service; the client holds
    // no local ledger or fold surface of its own.
    expect(operations.filter((operation) => operation === "fold")).toHaveLength(4);
    expect("readRecords" in client).toBe(true);
    // The client is not the engine: there is no foldValues/indexByPrefix surface.
    expect("foldValues" in client).toBe(false);
    expect("indexByPrefix" in client).toBe(false);
  });
});
