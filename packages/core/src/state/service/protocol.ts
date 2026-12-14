/**
 * The `state.protocol.v1` length-prefixed JSON codec (GH-489 F-1, API-2).
 *
 * Pure: one 4-byte big-endian length prefix plus one UTF-8 JSON frame. The
 * bound is refused before any parse, so an oversize frame is never decoded.
 * The hello handshake negotiates the highest offered version inside the
 * client's offered range and refuses an unknown or disjoint range with a
 * declared identity. No I/O, no clock, no randomness.
 */
import {
  STATE_PROTOCOL_OFFERED_VERSIONS,
  STATE_PROTOCOL_VERSION_RANKS,
  STATE_SERVICE_FOLD_KINDS,
  STATE_SERVICE_LENGTH_PREFIX_BYTES,
  STATE_SERVICE_MAX_FRAME_BYTES,
  STATE_SERVICE_OPERATIONS,
  STATE_SERVICE_REFUSAL_REASONS,
  type StateAppendRequest,
  type StateJsonValue,
  type StateProtocolVersion,
  type StateServiceAppendBatch,
  type StateServiceArtifactRequest,
  type StateServiceClientIdentity,
  type StateServiceDocumentRequest,
  type StateServiceFenceRequest,
  type StateServiceFoldKind,
  type StateServiceFoldRequest,
  type StateServiceFrame,
  type StateServiceHelloFrame,
  type StateServiceHelloNegotiation,
  type StateServiceHelloReply,
  type StateServiceHelloReplyFrame,
  type StateServiceHelloRequest,
  type StateServiceOperation,
  type StateServicePinnedRead,
  type StateServicePinnedRecordsRead,
  type StateServiceRefusal,
  type StateServiceRefusalFrame,
  type StateServiceRefusalReason,
  type StateServiceRequestFrame,
  type StateServiceResponseFrame,
  type StateServiceResult,
  type StateServiceShardDescriptor,
  type StateServiceShardTarget,
} from "#contracts";

/** The `state.protocol.v<N>` version grammar the negotiation understands. */
const PROTOCOL_VERSION_PATTERN = /^state\.protocol\.v(\d+)$/u;

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

const refusal = (reason: StateServiceRefusalReason, detail: string): StateServiceRefusal => ({
  reason,
  detail,
});

const malformed = (detail: string): StateServiceResult<never> => ({
  ok: false,
  error: refusal("frame-malformed", detail),
});

/* ------------------------------ negotiation ------------------------------ */

const protocolOrdinalOf = (version: string): number | undefined => {
  const match = PROTOCOL_VERSION_PATTERN.exec(version);
  if (match === null) return undefined;
  const digits = match[1];
  if (digits === undefined) return undefined;
  const ordinal = Number.parseInt(digits, 10);
  return Number.isInteger(ordinal) ? ordinal : undefined;
};

const offeredOrdinalOf = (version: StateProtocolVersion): number => {
  const ordinal = protocolOrdinalOf(version);
  return ordinal === undefined ? STATE_PROTOCOL_VERSION_RANKS[version] : ordinal;
};

/**
 * Choose the highest offered version inside the client's `[min, max]` range.
 * An unparseable endpoint or a disjoint range is `version-unknown`;
 * the service never silently downgrades to a version the client did not offer.
 */
export const negotiateStateServiceVersion = (offer: {
  readonly minVersion: string;
  readonly maxVersion: string;
}): StateServiceHelloNegotiation => {
  const floor = protocolOrdinalOf(offer.minVersion);
  const ceiling = protocolOrdinalOf(offer.maxVersion);
  if (floor === undefined || ceiling === undefined || floor > ceiling) {
    return {
      ok: false,
      error: refusal(
        "version-unknown",
        `the offered range ${offer.minVersion}..${offer.maxVersion} is not a state.protocol.v<N> range`,
      ),
    };
  }
  let chosen: StateProtocolVersion | undefined;
  let chosenOrdinal = -1;
  for (const version of STATE_PROTOCOL_OFFERED_VERSIONS) {
    const ordinal = offeredOrdinalOf(version);
    if (ordinal < floor || ordinal > ceiling) continue;
    if (ordinal > chosenOrdinal) {
      chosen = version;
      chosenOrdinal = ordinal;
    }
  }
  if (chosen === undefined) {
    return {
      ok: false,
      error: refusal(
        "version-unknown",
        `no offered state.protocol version lies inside ${offer.minVersion}..${offer.maxVersion}`,
      ),
    };
  }
  return { ok: true, version: chosen };
};

/** Complete a hello request: the chosen version, the service build and shards. */
export const completeStateServiceHello = (
  hello: StateServiceHelloRequest,
  context: { readonly buildId: string; readonly shards: readonly StateServiceShardDescriptor[] },
): StateServiceResult<StateServiceHelloReply> => {
  const negotiation = negotiateStateServiceVersion(hello);
  if (!negotiation.ok) return negotiation;
  return {
    ok: true,
    value: { version: negotiation.version, buildId: context.buildId, shards: context.shards },
  };
};

/**
 * The next id of a per-connection monotone sequence: the first request is 1,
 * every later request adds one, and the service echoes the id verbatim.
 */
export const nextStateServiceRequestId = (previous: number): number => previous + 1;

/** Whether `next` is exactly the successor of `previous` (monotone, no skip). */
export const isMonotoneStateServiceRequestId = (previous: number, next: number): boolean =>
  Number.isInteger(next) && next === previous + 1;

/* -------------------------------- encoding ------------------------------- */

/**
 * Encode one frame as `4-byte big-endian length + UTF-8 JSON`. A frame whose
 * payload exceeds the bound is refused, and a frame that JSON cannot carry is
 * malformed; an oversize payload is never emitted.
 */
export const encodeStateServiceFrame = (
  frame: StateServiceFrame,
  options: { readonly maxFrameBytes?: number } = {},
): StateServiceResult<Uint8Array> => {
  const maxFrameBytes = options.maxFrameBytes ?? STATE_SERVICE_MAX_FRAME_BYTES;
  let json: string;
  try {
    json = JSON.stringify(frame);
  } catch {
    return malformed("the frame is not JSON-serializable");
  }
  const payload = textEncoder.encode(json);
  if (payload.length > maxFrameBytes) {
    return {
      ok: false,
      error: refusal(
        "frame-oversize",
        `the frame payload is ${payload.length} bytes, above the ${maxFrameBytes}-byte bound`,
      ),
    };
  }
  const bytes = new Uint8Array(STATE_SERVICE_LENGTH_PREFIX_BYTES + payload.length);
  const header = new DataView(bytes.buffer, bytes.byteOffset, STATE_SERVICE_LENGTH_PREFIX_BYTES);
  header.setUint32(0, payload.length, false);
  bytes.set(payload, STATE_SERVICE_LENGTH_PREFIX_BYTES);
  return { ok: true, value: bytes };
};

/**
 * Decode one framed payload. The declared length is checked against the bound
 * before the payload is parsed, and the byte length must match it exactly; an
 * oversize or malformed frame is refused with a declared identity.
 */
export const decodeStateServiceFrame = (
  bytes: Uint8Array,
  options: { readonly maxFrameBytes?: number } = {},
): StateServiceResult<StateServiceFrame> => {
  const maxFrameBytes = options.maxFrameBytes ?? STATE_SERVICE_MAX_FRAME_BYTES;
  if (bytes.length < STATE_SERVICE_LENGTH_PREFIX_BYTES) {
    return malformed("the frame carries no complete length prefix");
  }
  const header = new DataView(bytes.buffer, bytes.byteOffset, STATE_SERVICE_LENGTH_PREFIX_BYTES);
  const declared = header.getUint32(0, false);
  if (declared > maxFrameBytes) {
    return {
      ok: false,
      error: refusal(
        "frame-oversize",
        `the declared frame length ${declared} is above the ${maxFrameBytes}-byte bound`,
      ),
    };
  }
  const payload = bytes.subarray(STATE_SERVICE_LENGTH_PREFIX_BYTES);
  if (payload.length !== declared) {
    return malformed(
      `the declared frame length ${declared} does not match the ${payload.length} payload bytes`,
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(textDecoder.decode(payload));
  } catch {
    return malformed("the frame payload is not JSON");
  }
  const paginationDetail = malformedReadRecordsPaginationDetail(parsed);
  if (paginationDetail !== undefined) {
    return malformed(paginationDetail);
  }
  const frame = parseStateServiceFrame(parsed);
  if (frame === undefined) {
    return malformed("the frame does not match a declared state.protocol.v1 shape");
  }
  return { ok: true, value: frame };
};

/* -------------------------------- parsing -------------------------------- */

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isJsonValue = (value: unknown): value is StateJsonValue => {
  if (value === null) return true;
  const type = typeof value;
  if (type === "string" || type === "boolean") return true;
  if (type === "number") return Number.isFinite(value);
  if (Array.isArray(value)) return value.every(isJsonValue);
  if (type === "object") {
    return Object.values(value as Record<string, unknown>).every(isJsonValue);
  }
  return false;
};

const isString = (value: unknown): value is string => typeof value === "string";

const isNonNegativeInteger = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0;

const isRequestId = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 1;

const isOperation = (value: unknown): value is StateServiceOperation =>
  STATE_SERVICE_OPERATIONS.some((operation) => operation === value);

const isFoldKind = (value: unknown): value is StateServiceFoldKind =>
  STATE_SERVICE_FOLD_KINDS.some((fold) => fold === value);

const isRefusalReason = (value: unknown): value is StateServiceRefusalReason =>
  STATE_SERVICE_REFUSAL_REASONS.some((reason) => reason === value);

const isOfferedVersion = (value: unknown): value is StateProtocolVersion =>
  STATE_PROTOCOL_OFFERED_VERSIONS.some((version) => version === value);

const parseStringArray = (value: unknown): readonly string[] | undefined => {
  if (!Array.isArray(value)) return undefined;
  const strings: string[] = [];
  for (const item of value) {
    if (!isString(item)) return undefined;
    strings.push(item);
  }
  return strings;
};

const parseClientIdentity = (value: unknown): StateServiceClientIdentity | undefined => {
  if (!isRecord(value)) return undefined;
  const { pid, processStartMs, buildId, changeRef, laneId } = value;
  if (!isNonNegativeInteger(pid)) return undefined;
  if (!isNonNegativeInteger(processStartMs)) return undefined;
  if (!isString(buildId) || buildId.length === 0) return undefined;
  if (changeRef !== undefined && !isString(changeRef)) return undefined;
  if (laneId !== undefined && !isString(laneId)) return undefined;
  return {
    pid,
    processStartMs,
    buildId,
    ...(changeRef !== undefined ? { changeRef } : {}),
    ...(laneId !== undefined ? { laneId } : {}),
  };
};

const parseShardDescriptor = (value: unknown): StateServiceShardDescriptor | undefined => {
  if (!isRecord(value)) return undefined;
  const { root, seq, shard } = value;
  if (!isString(root) || root.length === 0) return undefined;
  if (!isNonNegativeInteger(seq)) return undefined;
  if (shard !== undefined && (!isString(shard) || shard.length === 0)) return undefined;
  return { root, seq, ...(shard === undefined ? {} : { shard }) };
};

const parseShardDescriptors = (
  value: unknown,
): readonly StateServiceShardDescriptor[] | undefined => {
  if (!Array.isArray(value)) return undefined;
  const shards: StateServiceShardDescriptor[] = [];
  for (const item of value) {
    const shard = parseShardDescriptor(item);
    if (shard === undefined) return undefined;
    shards.push(shard);
  }
  return shards;
};

const parsePinnedRead = (value: unknown): StateServicePinnedRead | undefined => {
  if (!isRecord(value)) return undefined;
  const { atSeq, keys, keyPrefix } = value;
  if (!isNonNegativeInteger(atSeq)) return undefined;
  const parsedKeys = keys === undefined ? undefined : parseStringArray(keys);
  if (keys !== undefined && parsedKeys === undefined) return undefined;
  if (keyPrefix !== undefined && !isString(keyPrefix)) return undefined;
  return {
    atSeq,
    ...(parsedKeys !== undefined ? { keys: parsedKeys } : {}),
    ...(keyPrefix !== undefined ? { keyPrefix } : {}),
  };
};

const CANONICAL_CURSOR_PATTERN = /^[1-9][0-9]*$/u;

const isCanonicalReadCursor = (value: unknown): value is string =>
  isString(value) &&
  CANONICAL_CURSOR_PATTERN.test(value) &&
  Number.isSafeInteger(Number(value));

const isPositiveReadLimit = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0;

const readRecordsPaginationDetail = (value: unknown): string | undefined => {
  if (!isRecord(value)) return undefined;
  const { cursor, limit } = value;
  if (cursor !== undefined && !isCanonicalReadCursor(cursor)) {
    return "the readRecords cursor is not a canonical positive decimal integer string";
  }
  if (limit !== undefined && !isPositiveReadLimit(limit)) {
    return "the readRecords limit is not a positive integer";
  }
  return undefined;
};

const malformedReadRecordsPaginationDetail = (parsed: unknown): string | undefined => {
  if (!isRecord(parsed)) return undefined;
  if (parsed.frame !== "request" || parsed.operation !== "readRecords") return undefined;
  return readRecordsPaginationDetail(parsed.readRecords);
};

const parsePinnedRecordsRead = (value: unknown): StateServicePinnedRecordsRead | undefined => {
  if (!isRecord(value)) return undefined;
  const { atSeq, keyPrefix, cursor, limit } = value;
  if (!isNonNegativeInteger(atSeq)) return undefined;
  if (keyPrefix !== undefined && !isString(keyPrefix)) return undefined;
  if (cursor !== undefined && !isCanonicalReadCursor(cursor)) return undefined;
  if (limit !== undefined && !isPositiveReadLimit(limit)) return undefined;
  return {
    atSeq,
    ...(keyPrefix !== undefined ? { keyPrefix } : {}),
    ...(cursor !== undefined ? { cursor } : {}),
    ...(limit !== undefined ? { limit } : {}),
  };
};

const parseAppendRequest = (value: unknown): StateAppendRequest | undefined => {
  if (!isRecord(value)) return undefined;
  const { kind, recordKey, payload, workItemRef } = value;
  if (!isString(kind) || kind.length === 0) return undefined;
  if (!isString(recordKey) || recordKey.length === 0) return undefined;
  if (!isJsonValue(payload)) return undefined;
  return {
    kind,
    recordKey,
    payload,
    ...(isString(workItemRef) && workItemRef.length > 0 ? { workItemRef } : {}),
  };
};

const parseAppendBatch = (value: unknown): StateServiceAppendBatch | undefined => {
  if (!isRecord(value) || !Array.isArray(value.requests)) return undefined;
  const requests: StateAppendRequest[] = [];
  for (const item of value.requests) {
    const request = parseAppendRequest(item);
    if (request === undefined) return undefined;
    requests.push(request);
  }
  return { requests };
};

const parseShardTarget = (value: unknown): StateServiceShardTarget | undefined => {
  if (!isRecord(value)) return undefined;
  const { root, shard } = value;
  if (!isString(root) || root.length === 0) return undefined;
  if (shard !== undefined && (!isString(shard) || shard.length === 0)) return undefined;
  return { root, ...(shard === undefined ? {} : { shard }) };
};

const parseFenceRequest = (value: unknown): StateServiceFenceRequest | undefined => {
  if (!isRecord(value)) return undefined;
  const { root, token, handle } = value;
  if (!isString(root) || root.length === 0) return undefined;
  if (token !== undefined && !isString(token)) return undefined;
  if (handle !== undefined && !isString(handle)) return undefined;
  return {
    root,
    ...(token !== undefined ? { token } : {}),
    ...(handle !== undefined ? { handle } : {}),
  };
};

const parseArtifactRequest = (value: unknown): StateServiceArtifactRequest | undefined => {
  if (!isRecord(value)) return undefined;
  const { root, name } = value;
  if (!isString(root) || root.length === 0) return undefined;
  if (!isString(name) || name.length === 0) return undefined;
  return { root, name };
};

const parseDocumentRequest = (value: unknown): StateServiceDocumentRequest | undefined => {
  if (!isRecord(value)) return undefined;
  const { root, name, content } = value;
  if (!isString(root) || root.length === 0) return undefined;
  if (!isString(name) || name.length === 0) return undefined;
  if (!isJsonValue(content)) return undefined;
  return { root, name, content };
};

const parseFoldRequest = (value: unknown): StateServiceFoldRequest | undefined => {
  if (!isRecord(value)) return undefined;
  const { atSeq, fold } = value;
  if (!isNonNegativeInteger(atSeq)) return undefined;
  if (!isFoldKind(fold)) return undefined;
  return { atSeq, fold };
};

const parseHelloFrame = (value: Record<string, unknown>): StateServiceHelloFrame | undefined => {
  const { requestId, minVersion, maxVersion, client } = value;
  if (!isRequestId(requestId)) return undefined;
  if (!isString(minVersion) || minVersion.length === 0) return undefined;
  if (!isString(maxVersion) || maxVersion.length === 0) return undefined;
  const identity = parseClientIdentity(client);
  if (identity === undefined) return undefined;
  return { frame: "hello", requestId, minVersion, maxVersion, client: identity };
};

const parseHelloReplyFrame = (
  value: Record<string, unknown>,
): StateServiceHelloReplyFrame | undefined => {
  const { requestId, reply } = value;
  if (!isRequestId(requestId)) return undefined;
  if (!isRecord(reply)) return undefined;
  const { version, buildId, shards } = reply;
  if (!isOfferedVersion(version) || !isString(buildId) || buildId.length === 0) return undefined;
  const parsedShards = parseShardDescriptors(shards);
  if (parsedShards === undefined) return undefined;
  return {
    frame: "hello-reply",
    requestId,
    reply: { version, buildId, shards: parsedShards },
  };
};

const parseRequestFrame = (
  value: Record<string, unknown>,
): StateServiceRequestFrame | undefined => {
  const { requestId, operation } = value;
  if (!isRequestId(requestId) || !isOperation(operation)) return undefined;
  if (operation === "hello") return undefined;
  const shard = value.shard === undefined ? undefined : parseShardTarget(value.shard);
  if (value.shard !== undefined && shard === undefined) return undefined;
  const attach = (frame: StateServiceRequestFrame): StateServiceRequestFrame =>
    shard === undefined ? frame : { ...frame, shard };
  switch (operation) {
    case "read": {
      const read = parsePinnedRead(value.read);
      return read === undefined
        ? undefined
        : attach({ frame: "request", requestId, operation, read });
    }
    case "readRecords": {
      const readRecords = parsePinnedRecordsRead(value.readRecords);
      return readRecords === undefined
        ? undefined
        : attach({ frame: "request", requestId, operation, readRecords });
    }
    case "append": {
      const append = parseAppendRequest(value.append);
      return append === undefined
        ? undefined
        : attach({ frame: "request", requestId, operation, append });
    }
    case "appendBatch": {
      const appendBatch = parseAppendBatch(value.appendBatch);
      return appendBatch === undefined
        ? undefined
        : attach({ frame: "request", requestId, operation, appendBatch });
    }
    case "fence":
    case "recoverFence": {
      const fence = parseFenceRequest(value.fence);
      return fence === undefined
        ? undefined
        : attach({ frame: "request", requestId, operation, fence });
    }
    case "readStoreArtifact":
    case "ensureStoreArtifact": {
      const artifact = parseArtifactRequest(value.artifact);
      return artifact === undefined
        ? undefined
        : attach({ frame: "request", requestId, operation, artifact });
    }
    case "replaceDocument": {
      const document = parseDocumentRequest(value.document);
      return document === undefined
        ? undefined
        : attach({ frame: "request", requestId, operation, document });
    }
    case "checkIntegrity":
    case "repairTornTail":
    case "salvage":
    case "salvagePreview":
    case "verify": {
      if (shard === undefined) return undefined;
      return { frame: "request", requestId, operation, shard };
    }
    case "status":
    case "stats":
      return attach({ frame: "request", requestId, operation });
    case "fold": {
      const fold = parseFoldRequest(value.fold);
      return fold === undefined
        ? undefined
        : attach({ frame: "request", requestId, operation, fold });
    }
    default:
      return undefined;
  }
};

const parseResponseFrame = (
  value: Record<string, unknown>,
): StateServiceResponseFrame | undefined => {
  const { requestId, operation, body } = value;
  if (!isRequestId(requestId) || !isOperation(operation) || operation === "hello") return undefined;
  if (!isJsonValue(body)) return undefined;
  return { frame: "response", requestId, operation, body };
};

const parseRefusalFrame = (
  value: Record<string, unknown>,
): StateServiceRefusalFrame | undefined => {
  const { requestId, refusal: refusalValue } = value;
  if (!isRequestId(requestId) || !isRecord(refusalValue)) return undefined;
  const { reason, detail } = refusalValue;
  if (!isRefusalReason(reason) || !isString(detail)) return undefined;
  return { frame: "refusal", requestId, refusal: { reason, detail } };
};

/**
 * Validate one decoded JSON value as a declared frame. Returns undefined for a
 * value that does not match any frame shape; never throws.
 */
export const parseStateServiceFrame = (value: unknown): StateServiceFrame | undefined => {
  if (!isRecord(value)) return undefined;
  const { frame } = value;
  if (!isString(frame)) return undefined;
  switch (frame) {
    case "hello":
      return parseHelloFrame(value);
    case "hello-reply":
      return parseHelloReplyFrame(value);
    case "request":
      return parseRequestFrame(value);
    case "response":
      return parseResponseFrame(value);
    case "refusal":
      return parseRefusalFrame(value);
    default:
      return undefined;
  }
};
