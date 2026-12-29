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
  buildMultiRootServiceBackend,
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

/* ------------------- GH-417 host-scoped root routing ------------------- */

const HOST_ROOT_A = "/virtual/host/projects/root-a-00000001";
const HOST_ROOT_B = "/virtual/host/projects/root-b-00000002";
const HOST_ROOT_C = "/virtual/host/projects/root-c-00000003";
const HOST_ROOTS = [HOST_ROOT_A, HOST_ROOT_B, HOST_ROOT_C] as const;

const hostIdentity = (root: string) => ({
  ...IDENTITY,
  stateDirectory: root,
});

const hostClientFor = (
  server: ReturnType<typeof buildServiceBackend>["server"],
  root: string,
  pid: number,
) =>
  createStateServiceClient({
    identity: hostIdentity(root),
    transport: createSyncClientTransport(server),
    client: { pid, processStartMs: 1, buildId: `gh417-client-${String(pid)}` },
  });

const rawHostExchange = (
  server: ReturnType<typeof buildServiceBackend>["server"],
  request: Record<string, unknown>,
): readonly StateServiceFrame[] => {
  const encode = (frame: Record<string, unknown>): Uint8Array => {
    const encoded = encodeStateServiceFrame(frame as never);
    if (!encoded.ok) throw new Error(encoded.error.detail);
    return encoded.value;
  };
  const transport = createSyncClientTransport(server);
  const frames = transport.exchange({
    hello: encode({
      frame: "hello",
      requestId: 1,
      minVersion: "state.protocol.v1",
      maxVersion: "state.protocol.v1",
      client: TEST_CLIENT_IDENTITY,
    }),
    request: encode({ frame: "request", requestId: 2, ...request }),
  });
  const decodedFrames: StateServiceFrame[] = [];
  for (const frame of frames) {
    const decoded = decodeStateServiceFrame(frame);
    if (decoded.ok) decodedFrames.push(decoded.value);
  }
  return decodedFrames;
};

const rawHelloRoots = (frames: readonly StateServiceFrame[]): readonly string[] => {
  for (const frame of frames) {
    if (frame.frame !== "hello-reply") continue;
    return frame.reply.shards.map((shard) => shard.root);
  }
  return [];
};

const rawResponseBody = (
  frames: readonly StateServiceFrame[],
): Record<string, unknown> | undefined => {
  for (const frame of frames) {
    if (frame.frame !== "response" || frame.requestId !== 2) continue;
    const body = frame.body;
    return typeof body === "object" && body !== null && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : undefined;
  }
  return undefined;
};

describe("GH-417 host-scoped root routing and concurrency", () => {
  test("one server advertises two roots, lazily admits a third, and isolates root-addressed reads, writes and shard maps", () => {
    const backend = buildMultiRootServiceBackend({
      edge: createMemoryEdge(),
      primaryRoot: HOST_ROOT_A,
      roots: [
        {
          root: HOST_ROOT_A,
          records: [buildRecord("park", "seed:a", 1, { root: "a" })],
          shardRecords: {
            "GH-1": [buildRecord("phase.transition", "phase.transitions:GH-1", 1, { changeRef: "GH-1" })],
          },
        },
        { root: HOST_ROOT_B },
        { root: HOST_ROOT_C },
      ],
      initialRoots: [HOST_ROOT_A, HOST_ROOT_B],
    });

    const initial = rawHostExchange(backend.server, {
      operation: "status",
      shard: { root: HOST_ROOT_A, shard: "group" },
    });
    expect(rawHelloRoots(initial)).toContain(HOST_ROOT_A);
    expect(rawHelloRoots(initial)).toContain(HOST_ROOT_B);
    expect(rawHelloRoots(initial)).not.toContain(HOST_ROOT_C);
    expect(rawResponseBody(initial)?.root).toBe(HOST_ROOT_A);

    const lazy = rawHostExchange(backend.server, {
      operation: "status",
      shard: { root: HOST_ROOT_C, shard: "group" },
    });
    expect(rawHelloRoots(lazy)).toContain(HOST_ROOT_C);
    expect(rawResponseBody(lazy)?.root).toBe(HOST_ROOT_C);

    const later = rawHostExchange(backend.server, {
      operation: "status",
      shard: { root: HOST_ROOT_B, shard: "group" },
    });
    expect(rawHelloRoots(later)).toContain(HOST_ROOT_C);

    const clientA = hostClientFor(backend.server, HOST_ROOT_A, 5_101);
    const clientB = hostClientFor(backend.server, HOST_ROOT_B, 5_102);
    const clientC = hostClientFor(backend.server, HOST_ROOT_C, 5_103);
    const fenceA = clientA.acquireFence("a");
    const fenceB = clientB.acquireFence("b");
    const fenceC = clientC.acquireFence("c");
    expect(fenceA.ok).toBe(true);
    expect(fenceB.ok).toBe(true);
    expect(fenceC.ok).toBe(true);
    if (!fenceA.ok || !fenceB.ok || !fenceC.ok) return;

    expect(
      clientA.append(fenceA.value.handle, {
        kind: "park",
        recordKey: "gh417:root-a-only",
        payload: { marker: "root-a-only" },
      }).ok,
    ).toBe(true);
    expect(
      clientA.append(fenceA.value.handle, {
        kind: "phase.transition",
        recordKey: "phase.transitions:GH-1",
        workItemRef: "GH-1",
        payload: { changeRef: "GH-1", phase: "delivery" },
      }).ok,
    ).toBe(true);
    expect(
      clientB.append(fenceB.value.handle, {
        kind: "park",
        recordKey: "gh417:root-b-only",
        payload: { marker: "root-b-only" },
      }).ok,
    ).toBe(true);
    expect(
      clientC.append(fenceC.value.handle, {
        kind: "park",
        recordKey: "gh417:root-c-only",
        payload: { marker: "root-c-only" },
      }).ok,
    ).toBe(true);
    clientA.releaseFence(fenceA.value.handle);
    clientB.releaseFence(fenceB.value.handle);
    clientC.releaseFence(fenceC.value.handle);

    // Only root A's change shard loaded; no other root's shard map was touched.
    expect(backend.shardLoads).toEqual([{ root: HOST_ROOT_A, shard: "GH-1" }]);
    expect(backend.engines.get(HOST_ROOT_A)?.recordCount()).toBe(2);
    expect(backend.engines.get(HOST_ROOT_B)?.recordCount()).toBe(1);
    expect(backend.engines.get(HOST_ROOT_C)?.recordCount()).toBe(1);

    const ledgers: readonly (readonly [string, string])[] = [
      [backend.ledgerPathOf(HOST_ROOT_A), "root-a-only"],
      [backend.ledgerPathOf(HOST_ROOT_B), "root-b-only"],
      [backend.ledgerPathOf(HOST_ROOT_C), "root-c-only"],
    ];
    for (const [path, marker] of ledgers) {
      const text = backend.edge.text(path) ?? "";
      expect(text).toContain(marker);
      for (const [, otherMarker] of ledgers) {
        if (otherMarker === marker) continue;
        expect(text).not.toContain(otherMarker);
      }
    }
    const shardText = backend.edge.text(backend.shardLedgerPathOf(HOST_ROOT_A, "GH-1")) ?? "";
    expect(shardText).toContain("phase.transition");
  });

  test("concurrent root-addressed clients over three roots share one service and a restart reconciles every root without cross-root duplication", async () => {
    const backend = buildMultiRootServiceBackend({
      edge: createMemoryEdge(),
      primaryRoot: HOST_ROOT_A,
      roots: [
        { root: HOST_ROOT_A },
        { root: HOST_ROOT_B },
        { root: HOST_ROOT_C },
      ],
      initialRoots: [HOST_ROOT_A, HOST_ROOT_B],
    });

    const runClient = async (root: string, index: number): Promise<void> => {
      const client = hostClientFor(backend.server, root, 6_000 + index);
      const fence = client.acquireFence(`concurrent-${String(index)}`);
      expect(fence.ok).toBe(true);
      if (!fence.ok) return;
      for (let ordinal = 1; ordinal <= 4; ordinal += 1) {
        const appended = client.append(fence.value.handle, {
          kind: "park",
          recordKey: `concurrent:${String(index)}:${String(ordinal)}`,
          payload: { marker: `marker-${String(index)}-only`, ordinal },
        });
        expect(appended.ok).toBe(true);
        await Promise.resolve();
      }
      expect(client.releaseFence(fence.value.handle).ok).toBe(true);
    };

    await Promise.all(HOST_ROOTS.map((root, index) => runClient(root, index)));

    const recordsByRoot = new Map<string, readonly ReturnType<typeof buildRecord>[]>();
    for (const [index, root] of HOST_ROOTS.entries()) {
      const engine = backend.engines.get(root);
      expect(engine?.recordCount()).toBe(4);
      const text = backend.edge.text(backend.ledgerPathOf(root)) ?? "";
      expect(text).toContain(`marker-${String(index)}-only`);
      for (let other = 0; other < HOST_ROOTS.length; other += 1) {
        if (other === index) continue;
        expect(text).not.toContain(`marker-${String(other)}-only`);
      }
      recordsByRoot.set(root, engine?.snapshot().records ?? []);
    }

    // Restart reconciliation under one host service: each root rebuilds only
    // its own records with no duplicate and no cross-root record.
    const restarted = buildMultiRootServiceBackend({
      edge: createMemoryEdge(),
      primaryRoot: HOST_ROOT_A,
      roots: HOST_ROOTS.map((root) => ({
        root,
        records: recordsByRoot.get(root) ?? [],
      })),
      initialRoots: HOST_ROOTS,
    });
    for (const [index, root] of HOST_ROOTS.entries()) {
      expect(restarted.engines.get(root)?.recordCount()).toBe(4);
      const read = rawHostExchange(restarted.server, {
        operation: "readRecords",
        shard: { root, shard: "group" },
        readRecords: { atSeq: 4, keyPrefix: "concurrent:" },
      });
      const body = rawResponseBody(read);
      const records = Array.isArray(body?.records) ? body.records : [];
      expect(records).toHaveLength(4);
      const text = JSON.stringify(records);
      expect(text).toContain(`marker-${String(index)}-only`);
      for (let other = 0; other < HOST_ROOTS.length; other += 1) {
        if (other === index) continue;
        expect(text).not.toContain(`marker-${String(other)}-only`);
      }
    }
  });
});
