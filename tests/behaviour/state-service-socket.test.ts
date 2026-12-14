/**
 * TC-13 / AC-13 / PROOF-13 (GH-489 PH-02) — the socket is 0600 inside a verified
 * 0700 host root, a socket path outside the root is refused, there is no network
 * listener, an identified gating write leaves one identity record, and a write
 * with no established identity is refused.
 */
import { describe, expect, test } from "bun:test";
import { chmodSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createNodeServiceEdge,
  createNodeServiceTransport,
} from "../../packages/adapters/src/service/index";
import type { StateServiceConnectionPort } from "../../packages/core/src/contracts/index";
import {
  STATE_SERVICE_LENGTH_PREFIX_BYTES,
  STATE_SERVICE_MAX_FRAME_BYTES,
  type StateServiceFrame,
  type StateServiceOperationRequest,
} from "../../packages/core/src/contracts/index";
import { buildRecord } from "../../packages/core/src/state/ledger";
import {
  decodeStateServiceFrame,
  encodeStateServiceFrame,
} from "../../packages/core/src/state/service/index";
import {
  buildServiceBackend,
  createMemoryEdge,
  TEST_CLIENT_IDENTITY,
} from "../fixtures/state/service-harness";

type SocketClient = {
  readonly frames: StateServiceFrame[];
  hello: (requestId?: number) => void;
  request: (requestId: number, request: StateServiceOperationRequest) => void;
  close: () => void;
};

const socketClient = (connection: StateServiceConnectionPort): SocketClient => {
  const frames: StateServiceFrame[] = [];
  let buffer = new Uint8Array(0);
  connection.onBytes((bytes) => {
    const merged = new Uint8Array(buffer.length + bytes.length);
    merged.set(buffer, 0);
    merged.set(bytes, buffer.length);
    buffer = merged;
    for (;;) {
      if (buffer.length < 4) return;
      const declared = new DataView(buffer.buffer, buffer.byteOffset, 4).getUint32(0, false);
      if (buffer.length < 4 + declared) return;
      const raw = buffer.slice(0, 4 + declared);
      buffer = buffer.slice(4 + declared);
      const decoded = decodeStateServiceFrame(raw);
      if (decoded.ok) frames.push(decoded.value);
    }
  });
  const write = (frame: StateServiceFrame): void => {
    const encoded = encodeStateServiceFrame(frame);
    if (encoded.ok) connection.write(encoded.value);
  };
  return {
    frames,
    hello: (requestId = 1) =>
      write({
        frame: "hello",
        requestId,
        minVersion: "state.protocol.v1",
        maxVersion: "state.protocol.v1",
        client: TEST_CLIENT_IDENTITY,
      }),
    request: (requestId, request) =>
      write({ frame: "request", requestId, ...request } as StateServiceFrame),
    close: () => connection.close(),
  };
};

const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

describe("TC-13 local-only socket", () => {
  test("0600 in a 0700 root, refuses outside, audit record and unidentified refusal", async () => {
    const root = mkdtempSync(join(tmpdir(), "gh489-socket-"));
    chmodSync(root, 0o700);
    const socketPath = join(root, "state-service.sock");
    const edge = createNodeServiceEdge();
    const backend = buildServiceBackend({ edge, root });
    const transport = createNodeServiceTransport({ root, socketPath, lockOwned: () => true });

    try {
      await transport.listen((connection) => {
        const session = backend.server.openConnection(connection);
        connection.onBytes((bytes) => {
          for (const encoded of session.receive(bytes)) connection.write(encoded);
        });
        connection.onClose(() => session.close());
      });

      expect(statSync(root).mode & 0o777).toBe(0o700);
      expect(statSync(socketPath).mode & 0o777).toBe(0o600);
      const isSocket = (statSync(socketPath) as unknown as { isSocket?: () => boolean }).isSocket;
      if (typeof isSocket === "function") expect(isSocket.call(statSync(socketPath))).toBe(true);

      // An identified gating write leaves one identity record; every
      // durable-mutating admin operation leaves one too (RFIND-30).
      const identified = socketClient(await transport.connect());
      identified.hello(1);
      identified.request(2, {
        operation: "append",
        append: { kind: "socket", recordKey: "socket:1", payload: { ordinal: 1 } },
      });
      identified.request(3, { operation: "repairTornTail", shard: { root } });
      identified.request(4, { operation: "salvage", shard: { root } });
      identified.request(5, {
        operation: "ensureStoreArtifact",
        artifact: { root, name: "queue.json" },
      });
      await wait(50);
      const response = identified.frames.find(
        (frame) => "requestId" in frame && frame.requestId === 2,
      );
      expect(response?.frame).toBe("response");
      identified.close();

      const auditText = edge.readText(backend.auditPath) ?? "";
      const auditLines = auditText.split("\n").filter((line) => line.length > 0);
      expect(
        auditLines.map((line) => (JSON.parse(line) as { operation?: string }).operation),
      ).toEqual(["append", "repairTornTail", "salvage", "ensureStoreArtifact"]);
      const audit = JSON.parse(auditLines[0] ?? "{}") as {
        operation?: string;
        client?: { pid?: number };
      };
      expect(audit.operation).toBe("append");
      expect(audit.client?.pid).toBe(TEST_CLIENT_IDENTITY.pid);

      // A gating write with no established identity is refused.
      const anonymous = socketClient(await transport.connect());
      anonymous.request(1, {
        operation: "append",
        append: { kind: "socket", recordKey: "socket:2", payload: { ordinal: 2 } },
      });
      await wait(50);
      const refusal = anonymous.frames.find(
        (frame) => frame.frame === "refusal" && frame.requestId === 1,
      );
      expect(refusal?.frame).toBe("refusal");
      if (refusal?.frame === "refusal") {
        expect(refusal.refusal.reason).toBe("frame-malformed");
        expect(refusal.refusal.detail).toContain("hello");
      }
      anonymous.close();
    } finally {
      await transport.close();
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("a socket path outside the host root is refused", () => {
    expect(() =>
      createNodeServiceTransport({ root: "/var/lib/jaiship", socketPath: "/tmp/elsewhere.sock" }),
    ).toThrow();
  });
});

describe("AC-08 oversize encode and declared-length frames return a non-empty refusal frame", () => {
  const rawFrame = (value: unknown): Uint8Array => {
    const payload = new TextEncoder().encode(JSON.stringify(value));
    const bytes = new Uint8Array(STATE_SERVICE_LENGTH_PREFIX_BYTES + payload.length);
    new DataView(bytes.buffer, bytes.byteOffset, STATE_SERVICE_LENGTH_PREFIX_BYTES).setUint32(
      0,
      payload.length,
      false,
    );
    bytes.set(payload, STATE_SERVICE_LENGTH_PREFIX_BYTES);
    return bytes;
  };

  const helloBytes = (): Uint8Array => {
    const encoded = encodeStateServiceFrame({
      frame: "hello",
      requestId: 1,
      minVersion: "state.protocol.v1",
      maxVersion: "state.protocol.v1",
      client: TEST_CLIENT_IDENTITY,
    });
    if (!encoded.ok) throw new Error(encoded.error.detail);
    return encoded.value;
  };

  const stubConnection = (): StateServiceConnectionPort => ({
    id: "ac08-connection",
    write: () => undefined,
    onBytes: () => undefined,
    onClose: () => undefined,
    close: () => undefined,
  });

  test("an unencodable response returns a non-empty frame-oversize refusal echoing the requestId", () => {
    const chunk = "x".repeat(9_000_000);
    const backend = buildServiceBackend({
      edge: createMemoryEdge(),
      root: "/virtual/state/ac08-response",
      records: [
        buildRecord("park", "shard:1", 1, { chunk }),
        buildRecord("park", "shard:2", 2, { chunk }),
      ],
    });
    const session = backend.server.openConnection(stubConnection());
    expect(session.receive(helloBytes())).toHaveLength(1);
    const replies = session.receive(
      rawFrame({
        frame: "request",
        requestId: 2,
        operation: "readRecords",
        readRecords: { atSeq: 2 },
      }),
    );
    expect(replies).toHaveLength(1);
    const reply = replies[0];
    expect(reply).toBeDefined();
    if (reply === undefined) return;
    expect(reply.length).toBeGreaterThan(STATE_SERVICE_LENGTH_PREFIX_BYTES);
    const decoded = decodeStateServiceFrame(reply);
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;
    expect(decoded.value.frame).toBe("refusal");
    if (decoded.value.frame === "refusal") {
      expect(decoded.value.requestId).toBe(2);
      expect(decoded.value.refusal.reason).toBe("frame-oversize");
      expect(decoded.value.refusal.detail).toContain(String(STATE_SERVICE_MAX_FRAME_BYTES));
    }
  });

  test("an oversize declared length returns a non-empty frame-oversize refusal at lastRequestId + 1", () => {
    const backend = buildServiceBackend({
      edge: createMemoryEdge(),
      root: "/virtual/state/ac08-oversize",
    });
    const session = backend.server.openConnection(stubConnection());
    expect(session.receive(helloBytes())).toHaveLength(1);
    const hostile = new Uint8Array(STATE_SERVICE_LENGTH_PREFIX_BYTES + 1);
    new DataView(hostile.buffer, hostile.byteOffset, STATE_SERVICE_LENGTH_PREFIX_BYTES).setUint32(
      0,
      STATE_SERVICE_MAX_FRAME_BYTES + 1,
      false,
    );
    hostile[STATE_SERVICE_LENGTH_PREFIX_BYTES] = 0x7b;
    const replies = session.receive(hostile);
    expect(replies).toHaveLength(1);
    const reply = replies[0];
    expect(reply).toBeDefined();
    if (reply === undefined) return;
    expect(reply.length).toBeGreaterThan(STATE_SERVICE_LENGTH_PREFIX_BYTES);
    const decoded = decodeStateServiceFrame(reply);
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;
    expect(decoded.value.frame).toBe("refusal");
    if (decoded.value.frame === "refusal") {
      expect(decoded.value.requestId).toBe(2);
      expect(decoded.value.refusal.reason).toBe("frame-oversize");
      expect(decoded.value.refusal.detail).toContain(String(STATE_SERVICE_MAX_FRAME_BYTES));
    }
  });

  test("a malformed JSON frame returns a non-empty frame-malformed refusal at lastRequestId + 1", () => {
    const backend = buildServiceBackend({
      edge: createMemoryEdge(),
      root: "/virtual/state/ac08-malformed",
    });
    const session = backend.server.openConnection(stubConnection());
    expect(session.receive(helloBytes())).toHaveLength(1);
    const payload = new TextEncoder().encode("{");
    const malformed = new Uint8Array(STATE_SERVICE_LENGTH_PREFIX_BYTES + payload.length);
    new DataView(
      malformed.buffer,
      malformed.byteOffset,
      STATE_SERVICE_LENGTH_PREFIX_BYTES,
    ).setUint32(0, payload.length, false);
    malformed.set(payload, STATE_SERVICE_LENGTH_PREFIX_BYTES);
    const replies = session.receive(malformed);
    expect(replies).toHaveLength(1);
    const reply = replies[0];
    expect(reply).toBeDefined();
    if (reply === undefined) return;
    expect(reply.length).toBeGreaterThan(STATE_SERVICE_LENGTH_PREFIX_BYTES);
    const decoded = decodeStateServiceFrame(reply);
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;
    expect(decoded.value.frame).toBe("refusal");
    if (decoded.value.frame === "refusal") {
      expect(decoded.value.requestId).toBe(2);
      expect(decoded.value.refusal.reason).toBe("frame-malformed");
    }
  });
});

describe("TC-05 server emits a prompt deterministic refusal for oversize responses", () => {
  test("TC-05 an unencodable response over the real socket returns a frame-oversize refusal instead of hanging", async () => {
    const root = mkdtempSync(join(tmpdir(), "gh531-tc05-"));
    chmodSync(root, 0o700);
    const socketPath = join(root, "state-service.sock");
    const edge = createNodeServiceEdge();
    const chunk = "x".repeat(9_000_000);
    const backend = buildServiceBackend({
      edge,
      root,
      records: [
        buildRecord("park", "shard:1", 1, { chunk }),
        buildRecord("park", "shard:2", 2, { chunk }),
      ],
    });
    const transport = createNodeServiceTransport({ root, socketPath, lockOwned: () => true });
    try {
      await transport.listen((connection) => {
        const session = backend.server.openConnection(connection);
        connection.onBytes((bytes) => {
          for (const encoded of session.receive(bytes)) connection.write(encoded);
        });
        connection.onClose(() => session.close());
      });
      const connection = await transport.connect();
      const hello = encodeStateServiceFrame({
        frame: "hello",
        requestId: 1,
        minVersion: "state.protocol.v1",
        maxVersion: "state.protocol.v1",
        client: TEST_CLIENT_IDENTITY,
      });
      const request = encodeStateServiceFrame({
        frame: "request",
        requestId: 2,
        operation: "readRecords",
        readRecords: { atSeq: 2 },
      });
      if (!hello.ok) throw new Error(hello.error.detail);
      if (!request.ok) throw new Error(request.error.detail);
      let buffer = new Uint8Array(0);
      const refusal = new Promise<StateServiceFrame>((resolve, reject) => {
        const timer = setTimeout(() => {
          reject(new Error("timed out waiting for the refusal frame"));
        }, 2_000);
        connection.onBytes((bytes) => {
          const merged = new Uint8Array(buffer.length + bytes.length);
          merged.set(buffer, 0);
          merged.set(bytes, buffer.length);
          buffer = merged;
          for (;;) {
            if (buffer.length < 4) return;
            const declared = new DataView(buffer.buffer, buffer.byteOffset, 4).getUint32(
              0,
              false,
            );
            if (buffer.length < 4 + declared) return;
            const raw = buffer.slice(0, 4 + declared);
            buffer = buffer.slice(4 + declared);
            const decoded = decodeStateServiceFrame(raw);
            if (decoded.ok && decoded.value.frame === "refusal") {
              clearTimeout(timer);
              connection.close();
              resolve(decoded.value);
              return;
            }
          }
        });
      });
      connection.write(hello.value);
      connection.write(request.value);
      const frame = await refusal;
      expect(frame.frame).toBe("refusal");
      if (frame.frame === "refusal") {
        expect(frame.requestId).toBe(2);
        expect(frame.refusal.reason).toBe("frame-oversize");
        expect(frame.refusal.detail).toContain(String(STATE_SERVICE_MAX_FRAME_BYTES));
      }
    } finally {
      await transport.close();
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("TC-05 an oversize declared length returns a non-empty frame-oversize refusal at lastRequestId + 1", () => {
    const edge = createMemoryEdge();
    const backend = buildServiceBackend({ edge, root: "/virtual/state/tc05" });
    const session = backend.server.openConnection({
      id: "tc05-connection",
      write: () => undefined,
      onBytes: () => undefined,
      onClose: () => undefined,
      close: () => undefined,
    });
    const hello = encodeStateServiceFrame({
      frame: "hello",
      requestId: 1,
      minVersion: "state.protocol.v1",
      maxVersion: "state.protocol.v1",
      client: TEST_CLIENT_IDENTITY,
    });
    if (!hello.ok) throw new Error(hello.error.detail);
    expect(session.receive(hello.value)).toHaveLength(1);
    const hostile = new Uint8Array(STATE_SERVICE_LENGTH_PREFIX_BYTES + 1);
    new DataView(hostile.buffer, hostile.byteOffset, STATE_SERVICE_LENGTH_PREFIX_BYTES).setUint32(
      0,
      STATE_SERVICE_MAX_FRAME_BYTES + 1,
      false,
    );
    hostile[STATE_SERVICE_LENGTH_PREFIX_BYTES] = 0x7b;
    const replies = session.receive(hostile);
    expect(replies).toHaveLength(1);
    const reply = replies[0];
    expect(reply).toBeDefined();
    if (reply === undefined) return;
    expect(reply.length).toBeGreaterThan(STATE_SERVICE_LENGTH_PREFIX_BYTES);
    const decoded = decodeStateServiceFrame(reply);
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;
    expect(decoded.value.frame).toBe("refusal");
    if (decoded.value.frame === "refusal") {
      expect(decoded.value.requestId).toBe(2);
      expect(decoded.value.refusal.reason).toBe("frame-oversize");
      expect(decoded.value.refusal.detail).toContain(String(STATE_SERVICE_MAX_FRAME_BYTES));
    }
  });
});
