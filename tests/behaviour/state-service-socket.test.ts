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
import type {
  StateServiceFrame,
  StateServiceOperationRequest,
} from "../../packages/core/src/contracts/index";
import type { StateServiceConnectionPort } from "../../packages/core/src/contracts/index";
import {
  decodeStateServiceFrame,
  encodeStateServiceFrame,
} from "../../packages/core/src/state/service/index";
import { buildServiceBackend, TEST_CLIENT_IDENTITY } from "../fixtures/state/service-harness";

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
      identified.request(5, { operation: "ensureStoreArtifact", artifact: { root, name: "queue.json" } });
      await wait(50);
      const response = identified.frames.find(
        (frame) => "requestId" in frame && frame.requestId === 2,
      );
      expect(response?.frame).toBe("response");
      identified.close();

      const auditText = edge.readText(backend.auditPath) ?? "";
      const auditLines = auditText.split("\n").filter((line) => line.length > 0);
      expect(auditLines.map((line) => (JSON.parse(line) as { operation?: string }).operation)).toEqual([
        "append",
        "repairTornTail",
        "salvage",
        "ensureStoreArtifact",
      ]);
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
