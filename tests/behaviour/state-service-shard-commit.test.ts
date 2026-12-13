/**
 * GH-487 TC-12 (AC-12): the service serves a change shard end to end. The hello
 * advertises `{root, shard, seq}` per served shard; a change shard is loaded on
 * first touch; a change-scoped append lands in that shard's own ledger with its
 * own sequence; a read at the pinned shard sequence returns it; the group store
 * is untouched by the change append (one write and one fsync per shard).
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
import { runState } from "../fixtures/state/shard-harness";
import { buildRecord } from "../../packages/core/src/state/ledger";

const ROOT = "/virtual/gh487/shard-service";
const REF = "GH-487";

const IDENTITY: StateStoreIdentity = {
  level: "local",
  workspaceId: "default",
  fenceNamespace: "cli",
  schemaVersion: STATE_SCHEMA_VERSION,
  stateDirectory: ROOT,
};

describe("AC-12 the service serves a change shard", () => {
  test("lazy load, change append, pinned shard read, independent group store", () => {
    const backend = buildServiceBackend({
      edge: createMemoryEdge(),
      root: ROOT,
      shardRecords: { [REF]: [] },
    });
    const client = createStateServiceClient({
      identity: IDENTITY,
      transport: createSyncClientTransport(backend.server),
      client: { ...TEST_CLIENT_IDENTITY, changeRef: REF },
    });

    // The hello advertises the group store and the change shard.
    const session = openServiceClient(backend.server);
    session.hello(1);
    const hello = session.reply(1);
    expect(hello?.frame).toBe("hello-reply");
    if (hello?.frame !== "hello-reply") return;
    const descriptors = hello.reply.shards.map((descriptor) => ({
      shard: descriptor.shard,
      seq: descriptor.seq,
    }));
    expect(descriptors).toContainEqual({ shard: "group", seq: 0 });
    expect(descriptors).toContainEqual({ shard: REF, seq: 0 });
    expect(backend.shardLoads).toEqual([]);

    const acquired = client.acquireFence("writer");
    expect(acquired.ok).toBe(true);
    if (!acquired.ok) return;
    const appended = client.append(acquired.value.handle, {
      kind: "phase.transition",
      recordKey: `phase.transitions:${REF}`,
      payload: { changeRef: REF, phaseId: "PH-01" },
      workItemRef: REF,
    });
    expect(appended.ok).toBe(true);
    if (appended.ok) expect(appended.value.sequence).toBe(1);

    // Loaded lazily once, and only the change shard's ledger grew.
    expect(backend.shardLoads).toEqual([REF]);
    expect(backend.engine.recordCount()).toBe(0);
    const shardEngine = backend.shardEngines.get(REF);
    expect(shardEngine?.currentSeq()).toBe(1);
    expect(backend.edge.byteSize(backend.shardLedgerPath(REF))).toBeGreaterThan(0);
    expect(backend.edge.byteSize(backend.ledgerPath)).toBe(0);

    // A read pinned at the shard's sequence returns the landed record.
    const read = client.readRecords(`phase.transitions:${REF}`);
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.value.records).toHaveLength(1);
    expect(read.value.records[0]?.sequence).toBe(1);

    // The group store has its own sequence, independent of the shard.
    const group = client.append(acquired.value.handle, {
      kind: "queue.park",
      recordKey: "queue.park:1",
      payload: { reason: "quota" },
    });
    expect(group.ok).toBe(true);
    if (group.ok) expect(group.value.sequence).toBe(1);
    expect(backend.engine.recordCount()).toBe(1);
    expect(shardEngine?.currentSeq()).toBe(1);

    // The loaded shard now advertises its sequence in a fresh hello.
    session.hello(3);
    const after = session.reply(3);
    if (after?.frame === "hello-reply") {
      expect(after.reply.shards.find((descriptor) => descriptor.shard === REF)?.seq).toBe(1);
    }
    client.releaseFence(acquired.value.handle);
  });

  test("a seeded shard reads at its pinned sequence without a group read", () => {
    const seeded = [
      buildRecord("phase.transition", `phase.transitions:${REF}`, 1, { changeRef: REF }),
    ];
    const backend = buildServiceBackend({
      edge: createMemoryEdge(),
      root: ROOT,
      shardRecords: { [REF]: seeded },
    });
    const client = createStateServiceClient({
      identity: IDENTITY,
      transport: createSyncClientTransport(backend.server),
      client: { ...TEST_CLIENT_IDENTITY, changeRef: REF },
    });
    const read = client.readRecords(`phase.transitions:${REF}`);
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.value.records.map((record) => record.sequence)).toEqual([1]);
    expect(backend.shardLoads).toEqual([REF]);
  });
});

describe("RFIND-22 state verify selectors work through the live service", () => {
  test("group, a canonical ref and all verify through the service admin", async () => {
    const seeded = [
      buildRecord("phase.transition", `phase.transitions:${REF}`, 1, { changeRef: REF }),
    ];
    const backend = buildServiceBackend({
      edge: createMemoryEdge(),
      root: ROOT,
      shardRecords: { [REF]: seeded },
    });
    const client = createStateServiceClient({
      identity: IDENTITY,
      transport: createSyncClientTransport(backend.server),
      client: TEST_CLIENT_IDENTITY,
    });
    for (const selector of [REF, "group", "all"]) {
      const run = await runState(["--shard", selector], client);
      expect({ selector, exit: run.exitCode }).toEqual({ selector, exit: 0 });
      if (selector === REF) {
        const data = run.envelope?.data as
          | { readonly entries?: readonly { readonly shard: string; readonly records: number }[] }
          | undefined;
        expect(data?.entries?.find((entry) => entry.shard === REF)?.records).toBe(1);
      }
    }
    const all = await runState([], client);
    expect(all.exitCode).toBe(0);
  });
});
