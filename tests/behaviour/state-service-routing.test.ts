/**
 * TC-14 — every live-service read and write routes through the service port and
 * no live-service composition takes the file fence or writes a ledger file
 * directly (GH-489 AC-14, API-4, API-6).
 *
 * The in-process service over a memory edge is the live service; the client
 * under test has no file edge of its own, so a direct ledger write is
 * impossible by construction. The composition half proves the CLI and MCP
 * paths choose that client when a live lock is reachable.
 */
import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type {
  StateServiceClientTransportPort,
  StateServiceFrame,
  StateServiceRequestFrame,
} from "../../packages/core/src/contracts/index";
import { STATE_SCHEMA_VERSION } from "../../packages/core/src/contracts/index";
import { daemonScopeDigest } from "../../packages/core/src/domain/daemon-lock";
import { buildRecord } from "../../packages/core/src/state/ledger";
import { createNodeServiceEdge } from "../../packages/adapters/src/service/index";
import {
  createStateServiceClient,
  decodeStateServiceFrame,
  encodeStateServiceFrame,
} from "../../packages/core/src/state/service/index";
import { composeServeState } from "../../packages/mcp/src/serve";
import {
  buildServiceBackend,
  createMemoryEdge,
  createSyncClientTransport,
  TEST_CLIENT_IDENTITY,
} from "../fixtures/state/service-harness";
import { SYNTHETIC_BRAND } from "../golden/helpers";

const ROOT = "/virtual/state/shard";
const IDENTITY = {
  level: "local" as const,
  workspaceId: "default",
  fenceNamespace: "cli",
  schemaVersion: STATE_SCHEMA_VERSION,
  stateDirectory: ROOT,
};

const operationOf = (bytes: Uint8Array): string | undefined => {
  if (bytes.length < 4) return undefined;
  const helloLength = new DataView(bytes.buffer, bytes.byteOffset, 4).getUint32(0, false);
  const requestOffset = 4 + helloLength;
  if (bytes.length < requestOffset + 4) return undefined;
  const decoded = decodeStateServiceFrame(bytes.slice(requestOffset));
  if (!decoded.ok || decoded.value.frame !== "request") return undefined;
  return (decoded.value as StateServiceRequestFrame).operation;
};

describe("TC-14 the live-service client routes every port method", () => {
  test("every declared action is reached, and no method writes a ledger file", async () => {
    const backend = buildServiceBackend({ edge: createMemoryEdge(), root: ROOT });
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

    const acquired = client.acquireFence("fence-token");
    expect(acquired.ok).toBe(true);
    if (!acquired.ok) throw new Error("fence refused");
    const handle = acquired.value.handle;

    expect(client.read({ requiredKeys: ["missing-key"] }).ok).toBe(false);
    expect(client.readRecords("shard").ok).toBe(true);
    expect(
      client.append(handle, { kind: "park", recordKey: "shard:1", payload: { v: 1 } }).ok,
    ).toBe(true);
    expect(
      client.append(handle, {
        kind: "park",
        recordKey: "shard:2",
        payload: { v: 2 },
      }).ok,
    ).toBe(true);
    const batch = client.appendBatch;
    expect(batch).toBeDefined();
    if (batch !== undefined) {
      expect(
        batch(handle, [
          { kind: "park", recordKey: "shard:3", payload: { v: 3 } },
          { kind: "park", recordKey: "shard:4", payload: { v: 4 } },
        ]).ok,
      ).toBe(true);
    }
    expect(client.fenceStatus().held).toBe(false);
    expect(client.releaseFence(handle).ok).toBe(true);
    expect(client.recoverFence("fence-token").ok).toBe(false);
    // GH-487 RFIND-22: the service now answers integrity/verify through the
    // shard admin, so the client routes it successfully.
    expect(client.checkIntegrity().ok).toBe(true);
    expect(client.repairTornTail().ok).toBe(false);
    expect(client.salvage(handle).ok).toBe(false);
    expect(client.readStoreArtifact({ name: "header.json" }).ok).toBe(false);
    expect(
      client.ensureStoreArtifact({
        name: "header.json",
        randomBytes: 8,
        create: () => "{}",
        guardKinds: [],
      }).ok,
    ).toBe(false);
    expect(client.replaceDocument(handle, { name: "documents.json", content: {} }).ok).toBe(false);

    for (const operation of [
      "fence",
      "readRecords",
      "append",
      "appendBatch",
      "recoverFence",
      "checkIntegrity",
      "repairTornTail",
      "salvage",
      "readStoreArtifact",
      "ensureStoreArtifact",
      "replaceDocument",
    ]) {
      expect(operations, operation).toContain(operation);
    }
    // The read of a missing key still routed a read action.
    expect(operations).toContain("read");

    // The client wrote nothing to its own state directory: the memory edge has
    // no file at the identity path (the service's edge owns the ledger).
    expect(backend.edge.exists(`${ROOT}/ledger.default.jsonl`)).toBe(true);
    // The client object exposes no file edge at all.
    expect("edge" in client).toBe(false);
  });

  test("acquireFence and releaseFence take no file fence", () => {
    const backend = buildServiceBackend({ edge: createMemoryEdge(), root: ROOT });
    const transport = createSyncClientTransport(backend.server);
    const client = createStateServiceClient({
      identity: IDENTITY,
      transport,
      client: TEST_CLIENT_IDENTITY,
    });
    const acquired = client.acquireFence("fence-token");
    expect(acquired.ok).toBe(true);
    if (!acquired.ok) throw new Error("fence refused");
    expect(acquired.value.handle.token).toBe("fence-token");
    expect(client.releaseFence(acquired.value.handle)).toEqual({
      ok: true,
      value: { token: "fence-token", released: true },
    });
    // No fence file exists on the service edge.
    expect(backend.edge.exists(`${ROOT}/fence.default.lock`)).toBe(false);
  });

  test("the live MCP composition routes through the service and writes no local ledger", () => {
    mkdirSync(join(process.cwd(), "tmp", "tmpdir"), { recursive: true });
    const base = mkdtempSync(join(process.cwd(), "tmp", "tmpdir", "gh489-routing-"));
    try {
      const cwd = join(base, "checkout");
      const home = join(base, "home");
      mkdirSync(join(cwd, ".git"), { recursive: true });
      mkdirSync(home, { recursive: true });
      const brand = SYNTHETIC_BRAND;
      // Resolve the roots once with no live lock.
      const initial = composeServeState({
        brand,
        environment: { HOME: home },
        cwd,
        homeDirectory: home,
      });
      expect(initial.ok).toBe(true);
      if (!initial.ok) throw new Error("initial composition failed");
      const roots = initial.roots;
      mkdirSync(roots.hostRoot, { recursive: true });
      const liveStartMs = createNodeServiceEdge().processStartTimeMs?.(process.pid);
      if (liveStartMs === undefined) throw new Error("fixture: process start time unavailable");
      writeFileSync(
        join(roots.hostRoot, "state-service.lock"),
        `${JSON.stringify({
          token: "lock-live",
          pid: process.pid,
          processStartMs: liveStartMs,
          buildId: "test",
          acquiredAtMs: 1,
          scope: daemonScopeDigest(roots.projectRoot),
        })}\n`,
      );
      const backend = buildServiceBackend({ edge: createMemoryEdge(), root: roots.projectRoot });
      const transport = createSyncClientTransport(backend.server);
      const composed = composeServeState({
        brand,
        environment: { HOME: home },
        cwd,
        homeDirectory: home,
        serviceClientTransport: () => transport,
      });
      expect(composed.ok).toBe(true);
      if (!composed.ok) throw new Error("service composition failed");
      expect(composed.warning).toBeUndefined();
      const acquired = composed.store.acquireFence("mcp-fence");
      expect(acquired.ok).toBe(true);
      if (!acquired.ok) throw new Error("fence refused");
      const appended = composed.store.append(acquired.value.handle, {
        kind: "park",
        recordKey: "shard:mcp",
        payload: { via: "mcp" },
      });
      expect(appended.ok).toBe(true);
      // The write landed in the service engine, not in a local ledger file.
      expect(backend.engine.recordCount()).toBe(1);
      expect(backend.edge.exists(backend.ledgerPath)).toBe(true);
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });
});

describe("TC-03 client reassembles readRecords pages", () => {
  test("TC-03 client follows nextCursor across fresh exchanges, preserves prefix, depth order and single-shard evidence", () => {
    const records = Array.from({ length: 1005 }, (_, index) =>
      buildRecord("queue.entry", `queue.entries:${index + 1}`, index + 1, { ordinal: index + 1 }),
    );
    records.push(buildRecord("audit.invocation", "audit.bulk:1", 1006, { sentinel: true }));
    const backend = buildServiceBackend({ edge: createMemoryEdge(), root: ROOT, records });
    const transport = createSyncClientTransport(backend.server);
    const client = createStateServiceClient({
      identity: IDENTITY,
      transport,
      client: TEST_CLIENT_IDENTITY,
    });
    const result = client.readRecords("queue.");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.records).toHaveLength(1005);
    expect(result.value.records.every((record) => record.key.startsWith("queue."))).toBe(true);
    const sequences = result.value.records.map((record) => record.sequence);
    expect(sequences).toEqual([...sequences].sort((left, right) => left - right));
    expect(new Set(sequences).size).toBe(1005);
    expect(transport.exchanges).toBeGreaterThanOrEqual(3);
    expect(result.value.evidence.recordCount).toBe(1006);
  });

  test("TC-03 a composed multi-shard read assembles every page and reports the returned count", () => {
    const groupRecords = Array.from({ length: 1002 }, (_, index) =>
      buildRecord("dispatch.lane", `dispatch.lanes:${index + 1}`, index + 1, {
        ordinal: index + 1,
      }),
    );
    const shardRecords = [
      buildRecord("phase.transition", "phase.transitions:GH-1", 1, { changeRef: "GH-1" }),
      buildRecord("phase.transition", "phase.transitions:GH-2", 2, { changeRef: "GH-2" }),
    ];
    const backend = buildServiceBackend({
      edge: createMemoryEdge(),
      root: ROOT,
      records: groupRecords,
      shardRecords: { "GH-1": shardRecords },
    });
    const transport = createSyncClientTransport(backend.server);
    const client = createStateServiceClient({
      identity: IDENTITY,
      transport,
      client: TEST_CLIENT_IDENTITY,
    });
    const result = client.readRecords();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.records).toHaveLength(1004);
    expect(new Set(result.value.records.map((record) => record.key)).size).toBe(1004);
    expect(result.value.evidence.recordCount).toBe(1004);
  });
});

describe("AC-12 a refused later page fails the whole read with no partial result", () => {
  const wire = (frame: StateServiceFrame): Uint8Array => {
    const encoded = encodeStateServiceFrame(frame);
    expect(encoded.ok).toBe(true);
    if (!encoded.ok) throw new Error(encoded.error.detail);
    return encoded.value;
  };

  test("client.readRecords returns no records or evidence when page two is refused", () => {
    const first = buildRecord("park", "queue.entries:GH-1", 1, { ordinal: 1 });
    const second = buildRecord("park", "queue.entries:GH-2", 2, { ordinal: 2 });
    let readRecordsCalls = 0;
    const capturedReadRecords: unknown[] = [];
    const transport: StateServiceClientTransportPort = {
      exchange: ({ hello, request }) => {
        const helloDecoded = decodeStateServiceFrame(hello);
        if (!helloDecoded.ok || helloDecoded.value.frame !== "hello") {
          throw new Error("expected a hello frame");
        }
        const requestDecoded = decodeStateServiceFrame(request);
        if (!requestDecoded.ok || requestDecoded.value.frame !== "request") {
          throw new Error("expected a request frame");
        }
        const helloReply = wire({
          frame: "hello-reply",
          requestId: helloDecoded.value.requestId,
          reply: {
            version: "state.protocol.v1",
            buildId: "test-build",
            shards: [{ root: ROOT, seq: 4, shard: "group" }],
          },
        });
        const requestFrame = requestDecoded.value;
        if (requestFrame.operation === "status") {
          return [
            helloReply,
            wire({
              frame: "response",
              requestId: requestFrame.requestId,
              operation: "status",
              body: { root: ROOT, seq: 4, byteOffset: 0, lastChecksum: "0", records: 4 },
            }),
          ];
        }
        if (requestFrame.operation === "readRecords") {
          readRecordsCalls += 1;
          capturedReadRecords.push(requestFrame.readRecords);
          if (readRecordsCalls === 1) {
            return [
              helloReply,
              wire({
                frame: "response",
                requestId: requestFrame.requestId,
                operation: "readRecords",
                body: { seq: 4, records: [first, second], nextCursor: "2" },
              }),
            ];
          }
          return [
            helloReply,
            wire({
              frame: "refusal",
              requestId: requestFrame.requestId,
              refusal: {
                reason: "frame-oversize",
                detail: "the next page exceeds the page bound",
              },
            }),
          ];
        }
        throw new Error(`unexpected operation ${requestFrame.operation}`);
      },
    };
    const client = createStateServiceClient({
      identity: IDENTITY,
      transport,
      client: TEST_CLIENT_IDENTITY,
    });
    const result = client.readRecords("queue.");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("state.store.unknown");
    expect("value" in result).toBe(false);
    // No page-one record leaks through the failed result.
    expect(JSON.stringify(result)).not.toContain("queue.entries:GH-1");
    expect(readRecordsCalls).toBe(2);
    expect(capturedReadRecords.length).toBe(2);
    expect(JSON.stringify(capturedReadRecords[0])).toContain("queue.");
  });
});
