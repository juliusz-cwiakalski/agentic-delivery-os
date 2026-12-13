/**
 * Shared harness for the GH-489 state-service suites.
 *
 * Builds the synthetic record lists the in-memory shard indexes, entirely in
 * memory: no suite here writes a ledger file, opens a socket, or reads the
 * real user state directory.
 */
import type {
  StateJsonValue,
  StateRecord,
  StateServiceClientIdentity,
  StateServiceClientTransportPort,
  StateServiceConnectionPort,
  StateServiceEdgePort,
  StateServiceFrame,
  StateServiceOperationRequest,
  StateServiceServer,
} from "../../../packages/core/src/contracts/index";
import { foldOutboxLag } from "../../../packages/core/src/domain/outbox-async";
import { buildRecord } from "../../../packages/core/src/state/ledger";
import {
  createStateServiceEngine,
  createStateServiceGroupCommitWriter,
  createStateServiceServer,
  decodeStateServiceFrame,
  encodeStateServiceFrame,
  encodeStateServiceSnapshot,
  type StateServiceEngine,
  type StateServiceEngineOptions,
} from "../../../packages/core/src/state/service/index";

/** The key prefix every synthetic shard record carries. */
export const SHARD_KEY_PREFIX = "shard:";

/** One synthetic shard key for a 1-based ordinal. */
export const shardKey = (ordinal: number): string => `${SHARD_KEY_PREFIX}${ordinal}`;

/** The payload a synthetic shard record carries. */
export const shardPayload = (
  ordinal: number,
): { readonly ordinal: number; readonly bucket: number } => ({
  ordinal,
  bucket: ordinal % 10,
});

/**
 * Build a synthetic ledger of `count` `park` records, one distinct key and one
 * payload per ascending sequence. The list is the in-memory equivalent of a
 * verified ledger load and touches no disk.
 */
export const buildShardRecords = (count: number): readonly StateRecord[] => {
  const records: StateRecord[] = [];
  for (let ordinal = 1; ordinal <= count; ordinal += 1) {
    records.push(buildRecord("park", shardKey(ordinal), ordinal, shardPayload(ordinal)));
  }
  return records;
};

/**
 * Build a synthetic ledger where each record updates one of `keyCount` keys,
 * so a pinned read can be proven older than the latest value.
 */
export const buildUpdatingRecords = (count: number, keyCount = 4): readonly StateRecord[] => {
  const records: StateRecord[] = [];
  for (let ordinal = 1; ordinal <= count; ordinal += 1) {
    const key = `item:${ordinal % keyCount}`;
    records.push(buildRecord("park", key, ordinal, { ordinal }));
  }
  return records;
};

/** Build an engine over a record list, with the optional retention floor. */
export const createShardEngine = (
  records: readonly StateRecord[],
  options: Omit<StateServiceEngineOptions, "records"> = {},
): StateServiceEngine => createStateServiceEngine({ records, ...options });

/* -------------------------- in-process service edge ----------------------- */

type MemoryFile = { bytes: Uint8Array; length: number };

export type MemoryServiceEdge = StateServiceEdgePort & {
  readonly files: Map<string, MemoryFile>;
  readonly syncCount: () => number;
  readonly text: (path: string) => string | undefined;
};

const fileOf = (files: Map<string, MemoryFile>, path: string): MemoryFile => {
  const existing = files.get(path);
  if (existing !== undefined) return existing;
  const created: MemoryFile = { bytes: new Uint8Array(64), length: 0 };
  files.set(path, created);
  return created;
};

const grow = (file: MemoryFile, needed: number): void => {
  if (file.bytes.length >= needed) return;
  let capacity = file.bytes.length === 0 ? 64 : file.bytes.length;
  while (capacity < needed) capacity *= 2;
  const next = new Uint8Array(capacity);
  next.set(file.bytes.subarray(0, file.length), 0);
  file.bytes = next;
};

const decoder = new TextDecoder();
const encoder = new TextEncoder();

/**
 * An in-memory `StateServiceEdgePort` for the suites that do not need a real
 * socket or disk. `writeAt` is a positioned write into a growable buffer, `sync`
 * only counts, and the clock is a monotone counter.
 */
export const createMemoryEdge = (
  options: { readonly alive?: (pid: number) => boolean } = {},
): MemoryServiceEdge => {
  const files = new Map<string, MemoryFile>();
  const clock = { value: 0 };
  let syncs = 0;
  const read = (path: string): string | undefined => {
    const file = files.get(path);
    return file === undefined ? undefined : decoder.decode(file.bytes.subarray(0, file.length));
  };
  return {
    files,
    syncCount: () => syncs,
    text: read,
    exists: (path) => files.has(path),
    readText: read,
    byteSize: (path) => files.get(path)?.length ?? 0,
    readFrom: (path, offset) => {
      const file = files.get(path);
      if (file === undefined || offset >= file.length) return new Uint8Array(0);
      return file.bytes.slice(offset, file.length);
    },
    writeAt: (path, offset, bytes) => {
      const file = fileOf(files, path);
      grow(file, offset + bytes.length);
      file.bytes.set(bytes, offset);
      file.length = Math.max(file.length, offset + bytes.length);
    },
    sync: () => {
      syncs += 1;
    },
    truncateTo: (path, length) => {
      const file = fileOf(files, path);
      file.length = Math.min(file.length, length);
    },
    tryCreate: (path, text) => {
      if (files.has(path)) return false;
      const bytes = encoder.encode(text);
      files.set(path, { bytes, length: bytes.length });
      return true;
    },
    remove: (path) => {
      files.delete(path);
    },
    writeSnapshotAtomically: (path, text) => {
      const bytes = encoder.encode(text);
      files.set(path, { bytes, length: bytes.length });
    },
    appendLine: (path, line) => {
      const file = fileOf(files, path);
      const bytes = encoder.encode(line.endsWith("\n") ? line : `${line}\n`);
      grow(file, file.length + bytes.length);
      file.bytes.set(bytes, file.length);
      file.length += bytes.length;
    },
    directoryMode: () => 0o700,
    ensurePrivateDirectory: () => undefined,
    isProcessAlive: (pid) => (options.alive === undefined ? pid > 0 : options.alive(pid)),
    processId: () => 4_000,
    processStartMs: () => 1,
    signalProcess: () => true,
    waitForStopSignal: () => Promise.resolve(),
    now: () => {
      clock.value += 1;
      return clock.value;
    },
  };
};

/* --------------------------- in-process backend --------------------------- */

export type ServiceBackend = {
  readonly edge: StateServiceEdgePort;
  readonly engine: StateServiceEngine;
  readonly server: StateServiceServer;
  readonly root: string;
  readonly ledgerPath: string;
  readonly snapshotPath: string;
  readonly telemetryPath: string;
  readonly auditPath: string;
  /** The lazily created change-shard engines, keyed by shard key (GH-487). */
  readonly shardEngines: ReadonlyMap<string, StateServiceEngine>;
  /** Every change shard loaded on first touch, in load order. */
  readonly shardLoads: readonly string[];
  readonly shardLedgerPath: (shard: string) => string;
};

const artifactBase = (_root: string, workspaceId: string): string =>
  encodeURIComponent(workspaceId);
const ledgerPathFor = (root: string, workspaceId: string): string =>
  `${root}/ledger.${artifactBase(root, workspaceId)}.jsonl`;
const snapshotPathFor = (root: string, workspaceId: string): string =>
  `${root}/snapshot.${artifactBase(root, workspaceId)}.json`;
const telemetryPathFor = (root: string, workspaceId: string): string =>
  `${root}/service-telemetry.${artifactBase(root, workspaceId)}.jsonl`;
const auditPathFor = (root: string, workspaceId: string): string =>
  `${root}/service-audit.${artifactBase(root, workspaceId)}.jsonl`;

/**
 * Build a full in-process service over an injected edge: the engine, the
 * group-commit writer, the router and the artifact writers. The transport is
 * absent; a suite drives `server.openConnection` directly.
 */
export const buildServiceBackend = (input: {
  readonly edge: StateServiceEdgePort;
  readonly root: string;
  readonly workspaceId?: string;
  readonly engine?: StateServiceEngine;
  readonly records?: readonly StateRecord[];
  readonly buildId?: string;
  /** Change shards to serve, keyed by canonical ref; loaded on first touch. */
  readonly shardRecords?: Readonly<Record<string, readonly StateRecord[]>>;
  readonly onShardLoad?: (shard: string) => void;
}): ServiceBackend => {
  const workspaceId = input.workspaceId ?? "default";
  const ledgerPath = ledgerPathFor(input.root, workspaceId);
  const snapshotPath = snapshotPathFor(input.root, workspaceId);
  const telemetryPath = telemetryPathFor(input.root, workspaceId);
  const auditPath = auditPathFor(input.root, workspaceId);
  const engine =
    input.engine ??
    createStateServiceEngine(input.records === undefined ? {} : { records: input.records });
  const writer = createStateServiceGroupCommitWriter(input.edge, engine);
  const shardEngines = new Map<string, StateServiceEngine>();
  const shardLoads: string[] = [];
  const shardLedgerPath = (shard: string): string =>
    ledgerPathFor(`${input.root}/changes/${shard}`, workspaceId);
  const shardSnapshotPath = (shard: string): string =>
    snapshotPathFor(`${input.root}/changes/${shard}`, workspaceId);
  const server = createStateServiceServer({
    buildId: input.buildId ?? "test-build",
    primaryRoot: input.root,
    servedRoots: [input.root],
    servedShards: (root) =>
      root === input.root ? ["group", ...Object.keys(input.shardRecords ?? {}).sort()] : ["group"],
    now: input.edge.now,
    foldOutboxLag,
    load: () => ({ ok: true, value: engine }),
    loadShard: (_root, shard) => {
      shardLoads.push(shard);
      input.onShardLoad?.(shard);
      const records = input.shardRecords?.[shard] ?? [];
      // The synthetic prior records live in the engine only: the shard's ledger
      // starts empty, so the first served append is that shard's first file
      // line while its sequence continues from the in-memory history.
      const shardEngine = createStateServiceEngine({ records, byteOffset: 0 });
      shardEngines.set(shard, shardEngine);
      return { ok: true, value: shardEngine };
    },
    commitShard: (_root, shard, shardEngine, requests) => {
      const shardWriter = createStateServiceGroupCommitWriter(input.edge, shardEngine);
      const committed = shardWriter.appendBatch({ path: shardLedgerPath(shard) }, requests);
      return committed.ok
        ? {
            ok: true,
            value: {
              outcomes: committed.value.outcomes,
              records: committed.value.records.length,
              fsyncLatencyMs: committed.value.fsyncLatencyMs,
            },
          }
        : { ok: false, error: { reason: "service-unavailable", detail: committed.detail } };
    },
    commit: (_root, _engine, requests) => {
      const committed = writer.appendBatch({ path: ledgerPath }, requests);
      return committed.ok
        ? {
            ok: true,
            value: {
              outcomes: committed.value.outcomes,
              records: committed.value.records.length,
              fsyncLatencyMs: committed.value.fsyncLatencyMs,
            },
          }
        : { ok: false, error: { reason: "service-unavailable", detail: committed.detail } };
    },
    admin: (_root, request) => {
      if (request.operation === "fence") {
        return { ok: true, value: { held: false, stale: false } };
      }
      return {
        ok: false,
        error: { reason: "service-unavailable", detail: "admin not composed by the harness" },
      };
    },
    adminShard: (_root, shard, request) => {
      if (request.operation !== "verify" && request.operation !== "checkIntegrity") {
        return {
          ok: false,
          error: { reason: "service-unavailable", detail: "admin not composed by the harness" },
        };
      }
      const names =
        shard === "all" ? ["group", ...Object.keys(input.shardRecords ?? {}).sort()] : [shard];
      const entries = names.map((name) => {
        const shardEngine =
          name === "group"
            ? engine
            : (shardEngines.get(name) ??
              createStateServiceEngine({ records: input.shardRecords?.[name] ?? [] }));
        return {
          shard: name,
          base: 1,
          records: shardEngine.recordCount(),
          segments: 0,
        };
      });
      const records = entries.reduce((total, entry) => total + entry.records, 0);
      return {
        ok: true,
        value: {
          status: "verified",
          store: input.root,
          records,
          verifiedEmpty: records === 0,
          entries,
        },
      };
    },
    status: (root, shardEngine) => ({
      root,
      seq: shardEngine.currentSeq(),
      byteOffset: shardEngine.currentByteOffset(),
      lastChecksum: shardEngine.currentChecksum(),
      records: shardEngine.recordCount(),
    }),
    snapshot: () =>
      input.edge.writeSnapshotAtomically(
        snapshotPath,
        encodeStateServiceSnapshot(engine.snapshot()),
      ),
    snapshotShard: (_root, shard, shardEngine) =>
      input.edge.writeSnapshotAtomically(
        shardSnapshotPath(shard),
        encodeStateServiceSnapshot(shardEngine.snapshot()),
      ),
    statusShard: (root, _shard, shardEngine) => ({
      root,
      seq: shardEngine.currentSeq(),
      byteOffset: shardEngine.currentByteOffset(),
      lastChecksum: shardEngine.currentChecksum(),
      records: shardEngine.recordCount(),
    }),
    recordTelemetry: (snapshot) => input.edge.appendLine(telemetryPath, JSON.stringify(snapshot)),
    audit: (entry) => input.edge.appendLine(auditPath, JSON.stringify(entry)),
  });
  return {
    edge: input.edge,
    engine,
    server,
    root: input.root,
    ledgerPath,
    snapshotPath,
    telemetryPath,
    auditPath,
    shardEngines,
    shardLoads,
    shardLedgerPath,
  };
};

const stubConnection = (id: string): StateServiceConnectionPort => ({
  id,
  write: () => undefined,
  onBytes: () => undefined,
  onClose: () => undefined,
  close: () => undefined,
});

export const TEST_CLIENT_IDENTITY: StateServiceClientIdentity = {
  pid: 4_000,
  processStartMs: 1,
  buildId: "test-client",
};

export type ServiceTestClient = {
  readonly identity: StateServiceClientIdentity;
  hello: (requestId?: number) => void;
  request: (requestId: number, request: StateServiceOperationRequest) => void;
  raw: (bytes: Uint8Array) => void;
  frames: () => readonly StateServiceFrame[];
  reply: (requestId: number) => StateServiceFrame | undefined;
  last: () => StateServiceFrame | undefined;
  close: () => void;
};

/** Open one in-process client session over the backend's router. */
export const openServiceClient = (
  server: StateServiceServer,
  identity: StateServiceClientIdentity = TEST_CLIENT_IDENTITY,
): ServiceTestClient => {
  const session = server.openConnection(stubConnection(`client-${identity.pid}`));
  const decoded: StateServiceFrame[] = [];
  const push = (bytes: Uint8Array): void => {
    const frame = decodeStateServiceFrame(bytes);
    if (frame.ok) decoded.push(frame.value);
  };
  const send = (frame: StateServiceFrame): void => {
    const encoded = encodeStateServiceFrame(frame);
    if (encoded.ok) for (const out of session.receive(encoded.value)) push(out);
  };
  return {
    identity,
    hello: (requestId = 1) =>
      send({
        frame: "hello",
        requestId,
        minVersion: "state.protocol.v1",
        maxVersion: "state.protocol.v1",
        client: identity,
      }),
    request: (requestId, request) =>
      send({ frame: "request", requestId, ...request } as StateServiceFrame),
    raw: (bytes) => {
      for (const out of session.receive(bytes)) push(out);
    },
    frames: () => decoded,
    reply: (requestId) =>
      decoded.find((frame) => "requestId" in frame && frame.requestId === requestId),
    last: () => decoded[decoded.length - 1],
    close: () => session.close(),
  };
};

/** A response body narrowed to a plain JSON object. */
export const responseBody = (
  frame: StateServiceFrame | undefined,
): Readonly<Record<string, StateJsonValue>> | undefined =>
  frame !== undefined && frame.frame === "response"
    ? (frame.body as Readonly<Record<string, StateJsonValue>>)
    : undefined;

/** Concatenate two byte buffers. */
const mergeBytes = (left: Uint8Array, right: Uint8Array): Uint8Array => {
  const merged = new Uint8Array(left.length + right.length);
  merged.set(left, 0);
  merged.set(right, left.length);
  return merged;
};

/**
 * The synchronous client transport over the in-process service. One exchange
 * feeds the encoded `hello` and `request` frames to a fresh session and returns
 * the two encoded reply frames, exactly as the adapter bridge would over a real
 * socket.
 */
export const createSyncClientTransport = (
  server: StateServiceServer,
  options: {
    readonly onExchange?: (bytes: Uint8Array) => void;
    readonly loseAck?: (operation: string | undefined) => boolean;
  } = {},
): StateServiceClientTransportPort & { readonly exchanges: number } => {
  const session = server.openConnection(stubConnection("sync-client"));
  let exchanges = 0;
  return {
    get exchanges() {
      return exchanges;
    },
    exchange: ({ hello, request }) => {
      exchanges += 1;
      const input = mergeBytes(hello, request);
      options.onExchange?.(input);
      const decoded = decodeStateServiceFrame(request);
      const operation =
        decoded.ok && decoded.value.frame === "request" ? decoded.value.operation : undefined;
      const replies = session.receive(input);
      // A lost acknowledgement lands the write but returns only the hello
      // reply; the client retries with the same ids.
      if (options.loseAck?.(operation) === true) return replies.slice(0, 1);
      return replies;
    },
  };
};
