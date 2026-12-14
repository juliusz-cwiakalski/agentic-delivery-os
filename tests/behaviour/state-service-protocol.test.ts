/**
 * TC-08 / AC-08 / PROOF-08 (GH-489 PH-01) — hello negotiates `state.protocol.v1`
 * by length-prefixed JSON with per-connection request ids, an unknown version
 * is refused with a declared identity, the frame bound refuses before any
 * parse, and the hello wire carries the declared client identity only.
 */
import { describe, expect, test } from "bun:test";
import {
  STATE_PROTOCOL_VERSION,
  STATE_SERVICE_LENGTH_PREFIX_BYTES,
  STATE_SERVICE_MAX_FRAME_BYTES,
  STATE_SERVICE_READ_RECORDS_PAGE_MAX_BYTES,
  STATE_SERVICE_READ_RECORDS_PAGE_MAX_RECORDS,
  type StateServiceFrame,
  type StateServiceHelloFrame,
  type StateServiceRefusalFrame,
  type StateServiceRequestFrame,
  type StateServiceResponseFrame,
} from "../../packages/core/src/contracts/index";
import {
  completeStateServiceHello,
  createStateServiceEngine,
  decodeStateServiceFrame,
  encodeStateServiceFrame,
  isMonotoneStateServiceRequestId,
  negotiateStateServiceVersion,
  nextStateServiceRequestId,
} from "../../packages/core/src/state/service/index";
import { buildRecord } from "../../packages/core/src/state/ledger";
import {
  buildServiceBackend,
  buildShardRecords,
  createMemoryEdge,
  openServiceClient,
  responseBody,
  SHARD_KEY_PREFIX,
} from "../fixtures/state/service-harness";

const wire = (frame: StateServiceFrame): Uint8Array => {
  const encoded = encodeStateServiceFrame(frame);
  expect(encoded.ok).toBe(true);
  if (!encoded.ok) throw new Error(encoded.error.detail);
  return encoded.value;
};

const read = (bytes: Uint8Array): StateServiceFrame => {
  const decoded = decodeStateServiceFrame(bytes);
  expect(decoded.ok).toBe(true);
  if (!decoded.ok) throw new Error(decoded.error.detail);
  return decoded.value;
};

const payloadOf = (bytes: Uint8Array): unknown =>
  JSON.parse(new TextDecoder().decode(bytes.subarray(STATE_SERVICE_LENGTH_PREFIX_BYTES)));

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

const pinnedRecordsRequest = (field: "cursor" | "limit", value: unknown): unknown => ({
  frame: "request",
  requestId: 2,
  operation: "readRecords",
  readRecords: {
    atSeq: 2,
    keyPrefix: SHARD_KEY_PREFIX,
    [field]: value,
  },
});

const helloFrame = (): StateServiceHelloFrame => ({
  frame: "hello",
  requestId: 1,
  minVersion: STATE_PROTOCOL_VERSION,
  maxVersion: STATE_PROTOCOL_VERSION,
  client: {
    pid: 4242,
    processStartMs: 1_700_000_000_000,
    buildId: "build-test",
    changeRef: "GH-489",
    laneId: "lane-1",
  },
});

const helloWithRange = (minVersion: string, maxVersion: string): StateServiceHelloFrame => ({
  ...helloFrame(),
  minVersion,
  maxVersion,
});

describe("TC-08 hello negotiation", () => {
  test("hello negotiates state.protocol.v1 and the reply names the build and shards", () => {
    expect(
      negotiateStateServiceVersion({
        minVersion: STATE_PROTOCOL_VERSION,
        maxVersion: STATE_PROTOCOL_VERSION,
      }),
    ).toEqual({ ok: true, version: STATE_PROTOCOL_VERSION });
    // A forward-compatible range still chooses the highest version the service offers.
    expect(
      negotiateStateServiceVersion({
        minVersion: "state.protocol.v1",
        maxVersion: "state.protocol.v2",
      }),
    ).toEqual({ ok: true, version: STATE_PROTOCOL_VERSION });

    const hello = helloFrame();
    expect(read(wire(hello))).toEqual(hello);

    const reply = completeStateServiceHello(hello, {
      buildId: "build-service",
      shards: [{ root: "/state/GH-489", seq: 7 }],
    });
    expect(reply.ok).toBe(true);
    if (reply.ok) {
      expect(reply.value.version).toBe(STATE_PROTOCOL_VERSION);
      expect(reply.value.buildId).toBe("build-service");
      expect(reply.value.shards).toEqual([{ root: "/state/GH-489", seq: 7 }]);
    }
  });

  test("an unknown or disjoint version is refused with a declared identity", () => {
    const disjoint = negotiateStateServiceVersion({
      minVersion: "state.protocol.v0",
      maxVersion: "state.protocol.v0",
    });
    expect(disjoint.ok).toBe(false);
    if (!disjoint.ok) expect(disjoint.error.reason).toBe("version-unknown");

    const malformed = negotiateStateServiceVersion({
      minVersion: "control.v1",
      maxVersion: "control.v1",
    });
    expect(malformed.ok).toBe(false);
    if (!malformed.ok) expect(malformed.error.reason).toBe("version-unknown");

    const completed = completeStateServiceHello(
      helloWithRange("state.protocol.v0", "state.protocol.v0"),
      {
        buildId: "build-service",
        shards: [],
      },
    );
    expect(completed.ok).toBe(false);
    if (!completed.ok) expect(completed.error.reason).toBe("version-unknown");
  });

  test("the frame is a 4-byte big-endian length prefix plus one UTF-8 JSON payload", () => {
    const frame = helloFrame();
    const bytes = wire(frame);
    const header = new DataView(bytes.buffer, bytes.byteOffset, STATE_SERVICE_LENGTH_PREFIX_BYTES);
    const declared = header.getUint32(0, false);
    expect(declared).toBe(bytes.length - STATE_SERVICE_LENGTH_PREFIX_BYTES);
    expect(payloadOf(bytes)).toEqual(frame);
  });

  test("the bound is refused before parse and an oversize encode is refused", () => {
    // The declared length exceeds the bound and the payload is invalid JSON:
    // the oversize verdict wins, proving the bound is checked before parsing.
    const hostile = new Uint8Array(STATE_SERVICE_LENGTH_PREFIX_BYTES + 1);
    new DataView(hostile.buffer, hostile.byteOffset, hostile.byteLength).setUint32(
      0,
      STATE_SERVICE_MAX_FRAME_BYTES + 1,
      false,
    );
    hostile[STATE_SERVICE_LENGTH_PREFIX_BYTES] = 0x7b;
    const refused = decodeStateServiceFrame(hostile);
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.error.reason).toBe("frame-oversize");
      expect(refused.error.detail).toContain(String(STATE_SERVICE_MAX_FRAME_BYTES));
    }

    const oversize = encodeStateServiceFrame(helloFrame(), { maxFrameBytes: 8 });
    expect(oversize.ok).toBe(false);
    if (!oversize.ok) expect(oversize.error.reason).toBe("frame-oversize");

    // A length prefix whose payload bytes are missing is malformed, not oversize.
    const truncated = new Uint8Array(STATE_SERVICE_LENGTH_PREFIX_BYTES);
    new DataView(truncated.buffer, truncated.byteOffset, truncated.byteLength).setUint32(
      0,
      5,
      false,
    );
    const malformed = decodeStateServiceFrame(truncated);
    expect(malformed.ok).toBe(false);
    if (!malformed.ok) expect(malformed.error.reason).toBe("frame-malformed");
  });

  test("request ids are echoed verbatim and advance one at a time", () => {
    const requests: readonly StateServiceRequestFrame[] = [
      { frame: "request", requestId: 1, operation: "read", read: { atSeq: 3, keys: ["shard:1"] } },
      {
        frame: "request",
        requestId: 2,
        operation: "append",
        append: { kind: "park", recordKey: "shard:9", payload: { ordinal: 9 } },
      },
      {
        frame: "request",
        requestId: 3,
        operation: "appendBatch",
        appendBatch: {
          requests: [
            { kind: "park", recordKey: "shard:10", payload: { ordinal: 10 } },
            { kind: "park", recordKey: "shard:11", payload: { ordinal: 11 } },
          ],
        },
      },
    ];
    const decoded = requests.map((frame) => read(wire(frame)));
    expect(decoded).toEqual(requests);
    expect(decoded.map((frame) => frame.requestId)).toEqual([1, 2, 3]);

    expect(nextStateServiceRequestId(0)).toBe(1);
    expect(nextStateServiceRequestId(1)).toBe(2);
    expect(isMonotoneStateServiceRequestId(1, 2)).toBe(true);
    expect(isMonotoneStateServiceRequestId(2, 2)).toBe(false);
    expect(isMonotoneStateServiceRequestId(2, 4)).toBe(false);
    expect(isMonotoneStateServiceRequestId(2, 3.5)).toBe(false);

    const response: StateServiceResponseFrame = {
      frame: "response",
      requestId: 2,
      operation: "append",
      body: { sequence: 4, checksum: "0123456789abcdef", replayed: false },
    };
    expect(read(wire(response))).toEqual(response);

    const refusalFrame: StateServiceRefusalFrame = {
      frame: "refusal",
      requestId: 3,
      refusal: { reason: "at-seq-too-old", detail: "pinned 2 is below the base 10" },
    };
    expect(read(wire(refusalFrame))).toEqual(refusalFrame);
  });

  test("the hello wire carries the declared identity and no other client fields", () => {
    const parsed = payloadOf(wire(helloFrame()));
    expect(parsed).toBeDefined();
    if (typeof parsed !== "object" || parsed === null) throw new Error("expected an object frame");
    const frame = parsed as Record<string, unknown>;
    expect(Object.keys(frame).sort()).toEqual([
      "client",
      "frame",
      "maxVersion",
      "minVersion",
      "requestId",
    ]);
    const client = frame.client;
    if (typeof client !== "object" || client === null)
      throw new Error("expected a client identity");
    expect(Object.keys(client).sort()).toEqual([
      "buildId",
      "changeRef",
      "laneId",
      "pid",
      "processStartMs",
    ]);
    // No credential, token, key or path field can ride the handshake.
    for (const forbidden of ["token", "secret", "credential", "apiKey", "password"]) {
      expect(Object.hasOwn(client, forbidden)).toBe(false);
    }
  });
});

describe("TC-02 paginated readRecords bounds and refusals", () => {
  test("TC-02 pages stay within the byte and record bounds, carry nextCursor until the end, honor defaults and cursor above atSeq", () => {
    const records = buildShardRecords(STATE_SERVICE_READ_RECORDS_PAGE_MAX_RECORDS + 5);
    const engine = createStateServiceEngine({ records });
    const total = records.length;

    const first = engine.readRecordsAt(total, SHARD_KEY_PREFIX, { limit: 5 });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.value.records.map((record) => record.sequence)).toEqual([1, 2, 3, 4, 5]);
    expect(first.value.nextCursor).toBe("5");

    const limitOnly = engine.readRecordsAt(total, SHARD_KEY_PREFIX, { limit: 5 });
    expect(limitOnly.ok).toBe(true);
    const continued = engine.readRecordsAt(total, SHARD_KEY_PREFIX, {
      cursor: "5",
      limit: 5,
    });
    expect(continued.ok).toBe(true);
    if (continued.ok) {
      expect(continued.value.records.map((record) => record.sequence)).toEqual([6, 7, 8, 9, 10]);
      expect(continued.value.nextCursor).toBe("10");
    }

    // Cursor-only uses the default 1,000-record limit.
    const cursorOnly = engine.readRecordsAt(total, SHARD_KEY_PREFIX, { cursor: "2" });
    expect(cursorOnly.ok).toBe(true);
    if (cursorOnly.ok) {
      expect(cursorOnly.value.records.length).toBe(
        STATE_SERVICE_READ_RECORDS_PAGE_MAX_RECORDS,
      );
      expect(cursorOnly.value.nextCursor).toBe(String(2 + STATE_SERVICE_READ_RECORDS_PAGE_MAX_RECORDS));
    }

    // A limit above the declared record bound is capped at 1,000.
    const capped = engine.readRecordsAt(total, SHARD_KEY_PREFIX, { limit: 5_000 });
    expect(capped.ok).toBe(true);
    if (capped.ok) {
      expect(capped.value.records.length).toBe(STATE_SERVICE_READ_RECORDS_PAGE_MAX_RECORDS);
      expect(capped.value.nextCursor).toBe(String(STATE_SERVICE_READ_RECORDS_PAGE_MAX_RECORDS));
    }

    // A cursor above atSeq yields an empty page with no nextCursor.
    const above = engine.readRecordsAt(total, SHARD_KEY_PREFIX, { cursor: String(total + 10) });
    expect(above.ok).toBe(true);
    if (above.ok) {
      expect(above.value.records).toEqual([]);
      expect("nextCursor" in above.value).toBe(false);
    }

    // A pinned atSeq excludes newer records and continuation yields each once.
    const pinned = engine.readRecordsAt(3, SHARD_KEY_PREFIX, { limit: 2 });
    expect(pinned.ok).toBe(true);
    if (pinned.ok) {
      expect(pinned.value.records.map((record) => record.sequence)).toEqual([1, 2]);
      expect(pinned.value.nextCursor).toBe("2");
      const tail = engine.readRecordsAt(3, SHARD_KEY_PREFIX, { cursor: "2", limit: 2 });
      expect(tail.ok).toBe(true);
      if (tail.ok) {
        expect(tail.value.records.map((record) => record.sequence)).toEqual([3]);
        expect("nextCursor" in tail.value).toBe(false);
      }
    }

    // The server route forwards cursor and limit and returns nextCursor.
    const backend = buildServiceBackend({
      edge: createMemoryEdge(),
      root: "/virtual/state/tc02",
      records: buildShardRecords(5),
    });
    const client = openServiceClient(backend.server);
    client.hello(1);
    client.request(2, {
      operation: "readRecords",
      readRecords: { atSeq: 5, keyPrefix: SHARD_KEY_PREFIX, limit: 2 },
    });
    const pageOne = responseBody(client.reply(2));
    expect(pageOne?.records).toHaveLength(2);
    expect(pageOne?.nextCursor).toBe("2");
    client.request(3, {
      operation: "readRecords",
      readRecords: { atSeq: 5, keyPrefix: SHARD_KEY_PREFIX, cursor: "2", limit: 2 },
    });
    const pageTwo = responseBody(client.reply(3));
    expect(pageTwo?.records).toHaveLength(2);
    expect(pageTwo?.nextCursor).toBe("4");
  });

  test("TC-02 the byte bound splits pages, unpaginated keeps the full list, malformed input and a single oversized record are refused", () => {
    const chunk = "x".repeat(1_000_000);
    const list = Array.from({ length: 10 }, (_, index) =>
      buildRecord("park", `bulk:${index + 1}`, index + 1, { chunk }),
    );
    const engine = createStateServiceEngine({ records: list });
    let cursor: string | undefined;
    const seen: number[] = [];
    for (;;) {
      const page = engine.readRecordsAt(10, "bulk:", {
        limit: STATE_SERVICE_READ_RECORDS_PAGE_MAX_RECORDS,
        ...(cursor === undefined ? {} : { cursor }),
      });
      expect(page.ok).toBe(true);
      if (!page.ok) break;
      expect(page.value.records.length).toBeLessThan(list.length);
      const payloadBytes = new TextEncoder().encode(JSON.stringify(page.value.records)).length;
      expect(payloadBytes).toBeLessThanOrEqual(STATE_SERVICE_READ_RECORDS_PAGE_MAX_BYTES);
      seen.push(...page.value.records.map((record) => record.sequence));
      if (page.value.nextCursor === undefined) break;
      cursor = page.value.nextCursor;
    }
    expect(seen).toEqual(list.map((record) => record.sequence));

    const small = createStateServiceEngine({ records: buildShardRecords(3) });
    const unpaginated = small.readRecordsAt(3, SHARD_KEY_PREFIX);
    expect(unpaginated.ok).toBe(true);
    if (unpaginated.ok) {
      expect(unpaginated.value.records).toHaveLength(3);
      expect("nextCursor" in unpaginated.value).toBe(false);
    }

    for (const badCursor of ["", "0", "01", "-1", "1.5", "abc", " 1"]) {
      const refused = small.readRecordsAt(3, SHARD_KEY_PREFIX, { cursor: badCursor });
      expect(refused.ok, badCursor).toBe(false);
      if (!refused.ok) {
        expect(refused.error.reason).toBe("frame-malformed");
        expect(refused.error.detail.toLowerCase()).toContain("cursor");
      }
    }
    for (const badLimit of [0, -1, 1.5]) {
      const refused = small.readRecordsAt(3, SHARD_KEY_PREFIX, { limit: badLimit });
      expect(refused.ok, String(badLimit)).toBe(false);
      if (!refused.ok) {
        expect(refused.error.reason).toBe("frame-malformed");
        expect(refused.error.detail.toLowerCase()).toContain("limit");
      }
    }

    const oversized = createStateServiceEngine({
      records: [buildRecord("park", "big:1", 1, { chunk: "y".repeat(9_000_000) })],
    });
    const refused = oversized.readRecordsAt(1, "big:", {
      limit: STATE_SERVICE_READ_RECORDS_PAGE_MAX_RECORDS,
    });
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.error.reason).toBe("frame-oversize");
      expect(refused.error.detail).toContain(String(STATE_SERVICE_READ_RECORDS_PAGE_MAX_BYTES));
    }
  });
});

describe("AC-09 malformed pagination input is refused frame-malformed without records", () => {
  const MALFORMED_CURSORS: readonly unknown[] = [
    "",
    "0",
    "01",
    "-1",
    "1.5",
    "1e3",
    " 1",
    "abc",
    1,
    null,
  ];
  const MALFORMED_LIMITS: readonly unknown[] = [0, -1, 1.5, "10", null];

  const expectRefused = (field: "cursor" | "limit", value: unknown): void => {
    const frame = rawFrame(pinnedRecordsRequest(field, value));
    const decoded = decodeStateServiceFrame(frame);
    expect(decoded.ok, `${field}=${JSON.stringify(value)} decoded`).toBe(false);
    if (!decoded.ok) {
      expect(decoded.error.reason).toBe("frame-malformed");
      expect(decoded.error.detail.toLowerCase()).toContain(field);
    }

    const backend = buildServiceBackend({
      edge: createMemoryEdge(),
      root: "/virtual/state/ac09",
    });
    const client = openServiceClient(backend.server);
    client.hello(1);
    client.raw(frame);
    const reply = client.reply(2);
    expect(reply?.frame, `${field}=${JSON.stringify(value)} reply`).toBe("refusal");
    if (reply?.frame === "refusal") {
      expect(reply.refusal.reason).toBe("frame-malformed");
      expect(reply.refusal.detail.toLowerCase()).toContain(field);
    }
    // The malformed request never yields a response frame with records.
    expect(client.frames().some((candidate) => candidate.frame === "response")).toBe(false);
  };

  test("non-canonical or non-numeric cursors are refused frame-malformed", () => {
    for (const cursor of MALFORMED_CURSORS) expectRefused("cursor", cursor);
  });

  test("non-positive or non-integer limits are refused frame-malformed", () => {
    for (const limit of MALFORMED_LIMITS) expectRefused("limit", limit);
  });

  test("valid canonical cursor and positive integer limit still decode", () => {
    for (const valid of [{ cursor: "1" }, { limit: 1 }, { cursor: "10", limit: 1000 }]) {
      const decoded = decodeStateServiceFrame(
        rawFrame({
          frame: "request",
          requestId: 2,
          operation: "readRecords",
          readRecords: { atSeq: 2, keyPrefix: SHARD_KEY_PREFIX, ...valid },
        }),
      );
      expect(decoded.ok).toBe(true);
    }
  });
});
