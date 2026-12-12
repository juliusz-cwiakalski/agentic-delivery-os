/**
 * GH-487 TC-14 (AC-12, AC-14): the delivered service guarantees hold per shard.
 * Two change shards are served beside the group store; each keeps its own
 * sequence and ledger; a shard is loaded on first touch only; the acknowledgement
 * names its shard key; and no flush carries another shard's records.
 */
import { describe, expect, test } from "bun:test";
import {
  STATE_SCHEMA_VERSION,
  type StateStoreIdentity,
} from "../../packages/core/src/contracts/index";
import { createStateServiceClient } from "../../packages/core/src/state/service/index";
import {
  buildServiceBackend,
  createMemoryEdge,
  createSyncClientTransport,
  openServiceClient,
  TEST_CLIENT_IDENTITY,
} from "../fixtures/state/service-harness";

const ROOT = "/virtual/gh487/shard-guarantees";
const A = "GH-487";
const B = "GH-999";

const IDENTITY: StateStoreIdentity = {
  level: "local",
  workspaceId: "default",
  fenceNamespace: "cli",
  schemaVersion: STATE_SCHEMA_VERSION,
  stateDirectory: ROOT,
};

describe("AC-14 service guarantees per shard", () => {
  test("two shards keep independent sequences, ack their key and load lazily", () => {
    const backend = buildServiceBackend({
      edge: createMemoryEdge(),
      root: ROOT,
      shardRecords: { [A]: [], [B]: [] },
    });
    const session = openServiceClient(backend.server);
    session.hello(1);
    const hello = session.reply(1);
    expect(hello?.frame).toBe("hello-reply");
    if (hello?.frame !== "hello-reply") return;
    expect(hello.reply.shards.map((descriptor) => descriptor.shard).sort()).toEqual(
      [A, B, "group"].sort(),
    );
    expect(backend.shardLoads).toEqual([]);

    for (const [ref, token] of [
      [A, "writer-a"],
      [B, "writer-b"],
    ] as const) {
      const client = createStateServiceClient({
        identity: IDENTITY,
        transport: createSyncClientTransport(backend.server),
        client: { ...TEST_CLIENT_IDENTITY, changeRef: ref },
      });
      const acquired = client.acquireFence(token);
      expect(acquired.ok).toBe(true);
      if (!acquired.ok) return;
      for (let index = 0; index < 2; index += 1) {
        const appended = client.append(acquired.value.handle, {
          kind: "commit.telemetry",
          recordKey: `commit.telemetry:${ref}`,
          payload: { changeRef: ref, runId: `${ref}-${index}` },
          workItemRef: ref,
        });
        expect(appended.ok).toBe(true);
        if (appended.ok) expect(appended.value.sequence).toBe(index + 1);
      }
      client.releaseFence(acquired.value.handle);
    }

    expect(backend.shardLoads).toEqual([A, B]);
    expect(backend.shardEngines.get(A)?.currentSeq()).toBe(2);
    expect(backend.shardEngines.get(B)?.currentSeq()).toBe(2);
    expect(backend.engine.recordCount()).toBe(0);
    expect(backend.edge.byteSize(backend.shardLedgerPath(A))).toBeGreaterThan(0);
    expect(backend.edge.byteSize(backend.shardLedgerPath(B))).toBeGreaterThan(0);

    // A raw acknowledgement names the shard the record landed in.
    session.request(2, {
      operation: "append",
      append: {
        kind: "commit.telemetry",
        recordKey: `commit.telemetry:${A}`,
        payload: { changeRef: A, runId: "raw" },
        workItemRef: A,
      },
      shard: { root: ROOT, shard: A },
    } as never);
    const raw = session.reply(2);
    expect(raw?.frame).toBe("response");
    if (raw?.frame === "response" && raw.operation === "append") {
      expect((raw.body as { readonly shard?: string }).shard).toBe(A);
      expect((raw.body as { readonly sequence?: number }).sequence).toBe(3);
    }
    expect(backend.shardEngines.get(A)?.currentSeq()).toBe(3);

    // The group store still owns only its own records.
    const group = createStateServiceClient({
      identity: IDENTITY,
      transport: createSyncClientTransport(backend.server),
      client: TEST_CLIENT_IDENTITY,
    });
    const groupFence = group.acquireFence("group-writer");
    if (groupFence.ok) {
      const parked = group.append(groupFence.value.handle, {
        kind: "queue.park",
        recordKey: "queue.park:1",
        payload: { reason: "quota" },
      });
      expect(parked.ok).toBe(true);
      if (parked.ok) expect(parked.value.sequence).toBe(1);
      group.releaseFence(groupFence.value.handle);
    }
    expect(backend.engine.recordCount()).toBe(1);
    expect(backend.shardEngines.get(A)?.currentSeq()).toBe(3);
  });
});
