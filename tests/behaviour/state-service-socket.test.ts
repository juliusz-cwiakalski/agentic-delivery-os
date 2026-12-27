/**
 * TC-13 / AC-13 / PROOF-13 (GH-489 PH-02) — the socket is 0600 inside a verified
 * 0700 host root, a socket path outside the root is refused, there is no network
 * listener, an identified gating write leaves one identity record, and a write
 * with no established identity is refused.
 */
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import {
  createNodeServiceClientTransport,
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

const FRAME_WAIT_DEADLINE_MS = 10_000;
const FRAME_WAIT_POLL_MS = 10;
const DELAYED_REPLY_MS = 200;
const CLEANUP_CLOSE_BOUND_MS = 2_000;

const pollDelay = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, FRAME_WAIT_POLL_MS);
  });

const waitForFrame = async (
  client: SocketClient,
  description: string,
  matches: (frame: StateServiceFrame) => boolean,
): Promise<StateServiceFrame> => {
  const deadline = Date.now() + FRAME_WAIT_DEADLINE_MS;
  for (;;) {
    const found = client.frames.find(matches);
    if (found !== undefined) return found;
    if (Date.now() >= deadline) {
      const message = `bounded wait (${FRAME_WAIT_DEADLINE_MS} ms) timed out: missing ${description}`;
      expect(found, message).toBeDefined();
      throw new Error(message);
    }
    await pollDelay();
  }
};

const responseFor = (requestId: number): ((frame: StateServiceFrame) => boolean) => {
  return (frame) =>
    "requestId" in frame && frame.requestId === requestId && frame.frame === "response";
};

const refusalFor = (requestId: number): ((frame: StateServiceFrame) => boolean) => {
  return (frame) => frame.frame === "refusal" && frame.requestId === requestId;
};

const replyFor = (requestId: number): ((frame: StateServiceFrame) => boolean) => {
  return (frame) =>
    "requestId" in frame &&
    frame.requestId === requestId &&
    (frame.frame === "response" || frame.frame === "refusal");
};

describe("TC-13 local-only socket", () => {
  test("0600 in a 0700 root, refuses outside, audit record and unidentified refusal", async () => {
    const root = mkdtempSync(join(tmpdir(), "gh489-socket-"));
    chmodSync(root, 0o700);
    const socketPath = join(root, "state-service.sock");
    const edge = createNodeServiceEdge();
    const backend = buildServiceBackend({ edge, root });
    const transport = createNodeServiceTransport({ root, socketPath, lockOwned: () => true });
    const tracked: SocketClient[] = [];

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
      tracked.push(identified);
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
      const response = await waitForFrame(
        identified,
        "response frame for requestId 2",
        responseFor(2),
      );
      expect(response.frame).toBe("response");
      // The audit assertion below reads the entries for requests 2-5, so wait
      // for every expected reply rather than only requestId 2 (RFIND-02).
      for (const requestId of [3, 4, 5]) {
        await waitForFrame(
          identified,
          `reply frame for requestId ${String(requestId)}`,
          replyFor(requestId),
        );
      }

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
      tracked.push(anonymous);
      anonymous.request(1, {
        operation: "append",
        append: { kind: "socket", recordKey: "socket:2", payload: { ordinal: 2 } },
      });
      const refusal = await waitForFrame(
        anonymous,
        "refusal frame for anonymous requestId 1",
        refusalFor(1),
      );
      expect(refusal.frame).toBe("refusal");
      if (refusal.frame === "refusal") {
        expect(refusal.refusal.reason).toBe("frame-malformed");
        expect(refusal.refusal.detail).toContain("hello");
      }
    } finally {
      for (const client of tracked) client.close();
      await transport.close();
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);

  test("GH-696 delayed-reply guard: 200 ms delayed replies still resolve through the bounded wait", async () => {
    const root = mkdtempSync(join(tmpdir(), "gh696-delayed-"));
    chmodSync(root, 0o700);
    const socketPath = join(root, "state-service.sock");
    const edge = createNodeServiceEdge();
    const backend = buildServiceBackend({ edge, root });
    const transport = createNodeServiceTransport({ root, socketPath, lockOwned: () => true });
    const tracked: SocketClient[] = [];
    const pendingWrites = new Set<ReturnType<typeof setTimeout>>();

    try {
      await transport.listen((connection) => {
        const session = backend.server.openConnection(connection);
        connection.onBytes((bytes) => {
          for (const encoded of session.receive(bytes)) {
            const timer = setTimeout(() => {
              pendingWrites.delete(timer);
              connection.write(encoded);
            }, DELAYED_REPLY_MS);
            pendingWrites.add(timer);
          }
        });
        connection.onClose(() => session.close());
      });

      const identified = socketClient(await transport.connect());
      tracked.push(identified);
      identified.hello(1);
      identified.request(2, {
        operation: "append",
        append: { kind: "socket", recordKey: "socket:delayed", payload: { ordinal: 1 } },
      });
      const startedAt = Date.now();
      const response = await waitForFrame(
        identified,
        "delayed response frame for requestId 2",
        responseFor(2),
      );
      expect(response.frame).toBe("response");
      expect(Date.now() - startedAt).toBeGreaterThan(50);

      const anonymous = socketClient(await transport.connect());
      tracked.push(anonymous);
      anonymous.request(1, {
        operation: "append",
        append: { kind: "socket", recordKey: "socket:delayed-anon", payload: { ordinal: 2 } },
      });
      const refusal = await waitForFrame(
        anonymous,
        "delayed refusal frame for anonymous requestId 1",
        refusalFor(1),
      );
      expect(refusal.frame).toBe("refusal");
      if (refusal.frame === "refusal") {
        expect(refusal.refusal.reason).toBe("frame-malformed");
        expect(refusal.refusal.detail).toContain("hello");
      }
    } finally {
      for (const timer of pendingWrites) clearTimeout(timer);
      for (const client of tracked) client.close();
      await transport.close();
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);

  test("GH-696 cleanup guard: failing assertion with an open client closes tracked clients before transport.close() within 2_000 ms", async () => {
    const root = mkdtempSync(join(tmpdir(), "gh696-cleanup-"));
    chmodSync(root, 0o700);
    const socketPath = join(root, "state-service.sock");
    const edge = createNodeServiceEdge();
    const backend = buildServiceBackend({ edge, root });
    const transport = createNodeServiceTransport({ root, socketPath, lockOwned: () => true });
    const tracked: Array<{ readonly close: () => void; readonly isClosed: () => boolean }> = [];
    let surfacedFailure: unknown;
    let closeElapsedMs = -1;
    let allClosedBeforeClose = false;

    try {
      await transport.listen((connection) => {
        const session = backend.server.openConnection(connection);
        connection.onBytes((bytes) => {
          for (const encoded of session.receive(bytes)) connection.write(encoded);
        });
        connection.onClose(() => session.close());
      });
      try {
        const connection = await transport.connect();
        let closed = false;
        const client = socketClient(connection);
        tracked.push({
          close: () => {
            if (closed) return;
            closed = true;
            client.close();
          },
          isClosed: () => closed,
        });
        client.request(1, {
          operation: "append",
          append: { kind: "socket", recordKey: "socket:cleanup", payload: { ordinal: 1 } },
        });
        // Deliberately failing condition while the client connection is open,
        // reproducing the pre-fix TC-13 assertion-throw cleanup path.
        expect(client.frames.length).toBeGreaterThan(0);
      } finally {
        for (const entry of tracked) entry.close();
        allClosedBeforeClose = tracked.every((entry) => entry.isClosed());
        const startedAt = Date.now();
        await transport.close();
        closeElapsedMs = Date.now() - startedAt;
        rmSync(root, { recursive: true, force: true });
      }
    } catch (error) {
      surfacedFailure = error;
    }

    expect(surfacedFailure).toBeDefined();
    if (surfacedFailure instanceof Error) {
      expect(surfacedFailure.message).not.toContain("timed out");
    }
    expect(allClosedBeforeClose).toBe(true);
    expect(closeElapsedMs).toBeGreaterThanOrEqual(0);
    expect(closeElapsedMs).toBeLessThan(CLEANUP_CLOSE_BOUND_MS);
    expect(existsSync(root)).toBe(false);
  }, 30_000);

  test("a socket path outside the host root is refused", () => {
    expect(() =>
      createNodeServiceTransport({ root: "/var/lib/jaiship", socketPath: "/tmp/elsewhere.sock" }),
    ).toThrow();
  }, 30_000);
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
  }, 30_000);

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
  }, 30_000);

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
  }, 30_000);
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
            const declared = new DataView(buffer.buffer, buffer.byteOffset, 4).getUint32(0, false);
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
  }, 30_000);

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
  }, 30_000);
});

/* -------------------------------------------------------------------------- */
/* GH-540 AC-01/PROOF-01/TC-01 large reply over the real Node client transport */
/* -------------------------------------------------------------------------- */

setDefaultTimeout(60_000);

const isObjectValue = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const fileUrl = (relativePath: string): string =>
  pathToFileURL(join(process.cwd(), relativePath)).href;

const socketChildSource =
  (): string => `const { readFileSync, writeFileSync } = await import("node:fs");
const { join } = await import("node:path");
const config = JSON.parse(readFileSync(process.argv[2], "utf8"));
const { createNodeServiceTransport } = await import(${JSON.stringify(fileUrl("packages/adapters/src/service/index.ts"))});
const { buildServiceBackend, createMemoryEdge } = await import(${JSON.stringify(fileUrl("tests/fixtures/state/service-harness.ts"))});
const { buildRecord } = await import(${JSON.stringify(fileUrl("packages/core/src/state/ledger.ts"))});
const records = Array.from({ length: 90 }, (_value, index) => buildRecord("park", "shard:" + String(index + 1), index + 1, { chunk: "x".repeat(8000) }));
const backend = buildServiceBackend({ edge: createMemoryEdge(), root: config.root, records });
const transport = createNodeServiceTransport({ root: config.root, socketPath: config.socketPath, lockOwned: () => true });
let connectionIndex = 0;
await transport.listen((connection) => {
  connectionIndex += 1;
  const captured = [];
  const wrapped = {
    id: connection.id,
    write: (bytes) => {
      captured.push(Buffer.from(bytes));
      writeFileSync(join(config.captureDir, "connection-" + String(connectionIndex) + ".bin"), Buffer.concat(captured));
      connection.write(bytes);
    },
    onBytes: (handler) => connection.onBytes(handler),
    onClose: (handler) => connection.onClose(handler),
    close: () => connection.close(),
  };
  const session = backend.server.openConnection(wrapped);
  wrapped.onBytes((bytes) => {
    for (const encoded of session.receive(bytes)) wrapped.write(encoded);
  });
  wrapped.onClose(() => session.close());
});
process.stdout.write("READY\\n");
`;

const readReady = async (proc: ReturnType<typeof Bun.spawn>): Promise<void> => {
  const reader = proc.stdout.getReader();
  const decoder = new TextDecoder();
  let text = "";
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) {
      const stderr = await new Response(proc.stderr).text();
      throw new Error(`service child exited before READY: ${stderr}`);
    }
    text += decoder.decode(chunk.value, { stream: true });
    if (text.includes("READY")) {
      reader.releaseLock();
      return;
    }
  }
};

const splitReplyFrames = (bytes: Uint8Array): readonly Uint8Array[] => {
  const frames: Uint8Array[] = [];
  let offset = 0;
  while (offset + 4 <= bytes.length) {
    const declared = new DataView(bytes.buffer, bytes.byteOffset + offset, 4).getUint32(0, false);
    const end = offset + 4 + declared;
    if (end > bytes.length) break;
    frames.push(bytes.slice(offset, end));
    offset = end;
  }
  return frames;
};

const expectFrameBoundary = (frame: Uint8Array): void => {
  expect(frame.length).toBeGreaterThanOrEqual(4);
  if (frame.length < 4) return;
  const declared = new DataView(frame.buffer, frame.byteOffset, 4).getUint32(0, false);
  expect(declared).toBe(frame.length - 4);
};

const encodeOrThrow = (value: StateServiceFrame): Uint8Array => {
  const encoded = encodeStateServiceFrame(value);
  if (!encoded.ok) throw new Error(encoded.error.detail);
  return encoded.value;
};

describe("AC-01 a real Node client transport exchange delivers a reply larger than the pipe buffer", () => {
  test("a real Node client transport exchange over a Unix socket returns an intact two-frame reply larger than 600,000 bytes and preserves a small two-frame exchange", async () => {
    const base = mkdtempSync(join(tmpdir(), "gh540-socket-client-"));
    const root = join(base, "host");
    mkdirSync(root, { recursive: true, mode: 0o700 });
    chmodSync(root, 0o700);
    const captureDir = join(base, "captures");
    mkdirSync(captureDir, { recursive: true });
    const socketPath = join(root, "state-service.sock");
    const scriptPath = join(base, "service-child.ts");
    writeFileSync(scriptPath, socketChildSource());
    const configPath = join(base, "service-child-config.json");
    writeFileSync(configPath, JSON.stringify({ root, socketPath, captureDir }));
    const child = Bun.spawn([process.execPath, scriptPath, configPath], {
      cwd: process.cwd(),
      stdout: "pipe",
      stderr: "pipe",
    });
    try {
      await readReady(child);
      const transport = createNodeServiceClientTransport({
        root,
        socketPath,
        environment: { PATH: process.env.PATH ?? "/usr/bin:/bin" },
        timeoutMs: 10_000,
      });
      const hello = encodeOrThrow({
        frame: "hello",
        requestId: 1,
        minVersion: "state.protocol.v1",
        maxVersion: "state.protocol.v1",
        client: TEST_CLIENT_IDENTITY,
      });
      const largeRequest = encodeOrThrow({
        frame: "request",
        requestId: 2,
        operation: "readRecords",
        readRecords: { atSeq: 90 },
      });

      const frames = transport.exchange({ hello, request: largeRequest });
      expect(frames).toHaveLength(2);
      const helloReply = frames[0];
      const response = frames[1];
      expect(helloReply).toBeDefined();
      expect(response).toBeDefined();
      if (helloReply === undefined || response === undefined) return;

      expect(response.length).toBeGreaterThan(600_000);
      expectFrameBoundary(helloReply);
      expectFrameBoundary(response);

      const captured = splitReplyFrames(
        new Uint8Array(readFileSync(join(captureDir, "connection-1.bin"))),
      );
      expect(captured).toHaveLength(2);
      const capturedHello = captured[0];
      const capturedResponse = captured[1];
      expect(capturedHello).toBeDefined();
      expect(capturedResponse).toBeDefined();
      if (capturedHello === undefined || capturedResponse === undefined) return;
      expect(Buffer.compare(Buffer.from(helloReply), Buffer.from(capturedHello))).toBe(0);
      expect(Buffer.compare(Buffer.from(response), Buffer.from(capturedResponse))).toBe(0);

      const decodedHello = decodeStateServiceFrame(helloReply);
      expect(decodedHello.ok).toBe(true);
      if (decodedHello.ok) expect(decodedHello.value.frame).toBe("hello-reply");

      const decoded = decodeStateServiceFrame(response);
      expect(decoded.ok).toBe(true);
      if (!decoded.ok) return;
      expect(decoded.value.frame).toBe("response");
      if (decoded.value.frame !== "response") return;
      expect(decoded.value.operation).toBe("readRecords");
      const body = decoded.value.body;
      expect(isObjectValue(body)).toBe(true);
      if (!isObjectValue(body)) return;
      const records = body["records"];
      expect(Array.isArray(records)).toBe(true);
      if (!Array.isArray(records)) return;
      expect(records).toHaveLength(90);
      const typedRecords = records.filter(isObjectValue);
      expect(typedRecords).toHaveLength(90);
      expect(typedRecords.map((record) => record["key"])).toEqual(
        Array.from({ length: 90 }, (_value, index) => `shard:${index + 1}`),
      );
      expect(typedRecords.map((record) => record["sequence"])).toEqual(
        Array.from({ length: 90 }, (_value, index) => index + 1),
      );
      for (const record of typedRecords) {
        const payload = record["payload"];
        expect(isObjectValue(payload)).toBe(true);
        if (isObjectValue(payload)) expect(payload["chunk"]).toBe("x".repeat(8000));
      }

      const smallRequest = encodeOrThrow({
        frame: "request",
        requestId: 2,
        operation: "readRecords",
        readRecords: { atSeq: 1 },
      });
      const smallFrames = transport.exchange({ hello, request: smallRequest });
      expect(smallFrames).toHaveLength(2);
      const smallHello = smallFrames[0];
      const smallResponse = smallFrames[1];
      expect(smallHello).toBeDefined();
      expect(smallResponse).toBeDefined();
      if (smallHello === undefined || smallResponse === undefined) return;
      expect(smallResponse.length).toBeGreaterThan(0);
      expectFrameBoundary(smallHello);
      expectFrameBoundary(smallResponse);

      const capturedSmall = splitReplyFrames(
        new Uint8Array(readFileSync(join(captureDir, "connection-2.bin"))),
      );
      expect(capturedSmall).toHaveLength(2);
      const capturedSmallHello = capturedSmall[0];
      const capturedSmallResponse = capturedSmall[1];
      expect(capturedSmallHello).toBeDefined();
      expect(capturedSmallResponse).toBeDefined();
      if (capturedSmallHello === undefined || capturedSmallResponse === undefined) return;
      expect(Buffer.compare(Buffer.from(smallHello), Buffer.from(capturedSmallHello))).toBe(0);
      expect(Buffer.compare(Buffer.from(smallResponse), Buffer.from(capturedSmallResponse))).toBe(
        0,
      );

      const decodedSmall = decodeStateServiceFrame(smallResponse);
      expect(decodedSmall.ok).toBe(true);
      if (!decodedSmall.ok) return;
      expect(decodedSmall.value.frame).toBe("response");
      if (decodedSmall.value.frame !== "response") return;
      const smallBody = decodedSmall.value.body;
      expect(isObjectValue(smallBody)).toBe(true);
      if (!isObjectValue(smallBody)) return;
      const smallRecords = smallBody["records"];
      expect(Array.isArray(smallRecords)).toBe(true);
      if (!Array.isArray(smallRecords)) return;
      expect(smallRecords).toHaveLength(1);
      const onlyRecord = smallRecords[0];
      expect(isObjectValue(onlyRecord)).toBe(true);
      if (isObjectValue(onlyRecord)) {
        expect(onlyRecord["key"]).toBe("shard:1");
        expect(onlyRecord["sequence"]).toBe(1);
      }
    } finally {
      child.kill();
      await child.exited;
      rmSync(base, { recursive: true, force: true });
    }
  }, 30_000);
});
