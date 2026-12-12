/**
 * The runtime-neutral StateServiceServer request router (GH-489 API-3, DEC-02,
 * DEC-05; AC-01, AC-03, AC-08, AC-09, AC-11, AC-13, AC-16).
 *
 * One service serves one host root but may index several project shards; it
 * holds a `root -> engine` map and never composes a cross-root write (a write
 * targets exactly one shard root). Every connection negotiates `state.protocol.v1`
 * through the PH-01 codec before any request, carries a per-connection monotone
 * request id, and every gating write leaves one identity audit record.
 *
 * Runtime-neutral: no file, socket, clock or process call. The transport, the
 * write path and the admin operations arrive as injected handlers; the framing
 * and codec stay in the PH-01 protocol module.
 */
import {
  STATE_PROTOCOL_VERSION,
  STATE_SERVICE_MAX_FRAME_BYTES,
  STATE_SERVICE_SNAPSHOT_CADENCE_FRAMES,
  STATE_SERVICE_SNAPSHOT_CADENCE_MS,
  type StateAppendRequest,
  type StateJsonValue,
  type StateServiceAppendOutcome,
  type StateServiceAuditEntry,
  type StateServiceClientIdentity,
  type StateServiceConnectionPort,
  type StateServiceFrame,
  type StateServiceHelloReplyFrame,
  type StateServiceOperationRequest,
  type StateServiceRefusal,
  type StateServiceRequestFrame,
  type StateServiceResult,
  type StateServiceStatusSnapshot,
  type StateServiceTelemetrySnapshot,
} from "#contracts";
import { routeRecord } from "../shard/routing.js";
import type { StateServiceEngine } from "./engine.js";
import {
  completeStateServiceHello,
  decodeStateServiceFrame,
  encodeStateServiceFrame,
} from "./protocol.js";

/** One committed batch's observable facts the server folds into telemetry. */
export type StateServiceCommitOutcome = {
  readonly outcomes: readonly StateServiceAppendOutcome[];
  readonly records: number;
  readonly fsyncLatencyMs: number;
};

/** The injected handlers the server routes to. */
export type StateServiceServerHandlers = {
  readonly buildId: string;
  /** The shard reads and writes target; the map still holds every served root. */
  readonly primaryRoot: string;
  /** Every served shard root; the hello reply advertises them. */
  readonly servedRoots: readonly string[];
  readonly now: () => number;
  /** Load (once) a shard engine; a torn ledger refuses `state.store.torn`. */
  readonly load: (root: string) => StateServiceResult<StateServiceEngine>;
  /** Group-commit one batch against an engine and the durable ledger. */
  readonly commit: (
    root: string,
    engine: StateServiceEngine,
    requests: readonly StateAppendRequest[],
  ) => StateServiceResult<StateServiceCommitOutcome>;
  /** One service-owned admin operation against a shard's file store. */
  readonly admin: (
    root: string,
    request: StateServiceOperationRequest,
  ) => StateServiceResult<StateJsonValue>;
  readonly status: (root: string, engine: StateServiceEngine) => StateServiceStatusSnapshot;
  /** Persist a rebuildable snapshot; the composition owns the atomic write. */
  readonly snapshot?: (root: string, engine: StateServiceEngine) => void;
  /** Append one telemetry line to the host-local artifact. */
  readonly recordTelemetry?: (snapshot: StateServiceTelemetrySnapshot) => void;
  /** Append one gating-write identity record to the host-local audit artifact. */
  readonly audit?: (entry: StateServiceAuditEntry) => void;
};

/** One connection's buffered frame processor. */
export type StateServiceSession = {
  receive: (bytes: Uint8Array) => readonly Uint8Array[];
  close: () => void;
};

/** The service the transport drives: one shared shard map, many connections. */
export type StateServiceServer = {
  openConnection: (connection: StateServiceConnectionPort) => StateServiceSession;
  shards: () => readonly {
    readonly root: string;
    readonly seq: number;
    readonly shard?: string;
  }[];
  engineFor: (root: string) => StateServiceEngine | undefined;
};

const refusalFrame = (requestId: number, refusal: StateServiceRefusal): StateServiceFrame => ({
  frame: "refusal",
  requestId,
  refusal,
});

const refusalReason = (
  reason: StateServiceRefusal["reason"],
  detail: string,
): StateServiceRefusal => ({
  reason,
  detail,
});

const asBody = (value: unknown): StateJsonValue => value as StateJsonValue;

/**
 * Every admin operation that can mutate durable state (or get-or-create it)
 * leaves one identity audit record (AC-13, RFIND-30). The read-only admin
 * operations (`fence`, `recoverFence`, `readStoreArtifact`, `checkIntegrity`,
 * `verify`) do not.
 */
const auditedAdminOperation = (operation: StateServiceOperationRequest["operation"]): boolean =>
  operation === "replaceDocument" ||
  operation === "repairTornTail" ||
  operation === "salvage" ||
  operation === "ensureStoreArtifact";

const encodeOrEmpty = (frame: StateServiceFrame): Uint8Array => {
  const encoded = encodeStateServiceFrame(frame);
  return encoded.ok ? encoded.value : new Uint8Array(0);
};

const concat = (left: Uint8Array, right: Uint8Array): Uint8Array => {
  const merged = new Uint8Array(left.length + right.length);
  merged.set(left, 0);
  merged.set(right, left.length);
  return merged;
};

/** The big-endian declared frame length; undefined until 4 bytes exist. */
const declaredLength = (bytes: Uint8Array): number | undefined => {
  if (bytes.length < 4) return undefined;
  return new DataView(bytes.buffer, bytes.byteOffset, 4).getUint32(0, false);
};

/**
 * Create one service over the injected handlers. The shard engines are loaded
 * lazily on first use; the server holds the one map and never writes across it.
 */
export const createStateServiceServer = (
  handlers: StateServiceServerHandlers,
): StateServiceServer => {
  const engines = new Map<string, StateServiceEngine>();
  const loaded = new Set<string>();
  const ensureEngine = (root: string): StateServiceEngine | undefined => {
    const existing = engines.get(root);
    if (existing !== undefined) return existing;
    if (loaded.has(root)) return undefined;
    loaded.add(root);
    const loadedEngine = handlers.load(root);
    if (!loadedEngine.ok) return undefined;
    engines.set(root, loadedEngine.value);
    return loadedEngine.value;
  };

  for (const root of handlers.servedRoots) ensureEngine(root);

  const shards = (): readonly {
    readonly root: string;
    readonly seq: number;
    readonly shard?: string;
  }[] =>
    handlers.servedRoots.map((root) => ({
      root,
      seq: engines.get(root)?.currentSeq() ?? 0,
      shard: "group",
    }));

  const selectorOf = (frame: StateServiceRequestFrame): { readonly shard?: string } | undefined =>
    (frame as unknown as { readonly shard?: { readonly shard?: string } }).shard;

  /** Refuse a change-scoped request that names no shard (GH-487 AC-23). */
  const routeGuard = (
    requestId: number,
    requests: readonly StateAppendRequest[],
    selector: { readonly shard?: string } | undefined,
  ): StateServiceFrame | undefined => {
    for (const request of requests) {
      const routed = routeRecord({
        kind: request.kind,
        recordKey: request.recordKey,
        ...(request.workItemRef === undefined ? {} : { workItemRef: request.workItemRef }),
      });
      if (!routed.ok) {
        return refusalFrame(requestId, refusalReason("service-unavailable", routed.refusal.detail));
      }
      if (routed.target.class === "change") {
        return refusalFrame(
          requestId,
          refusalReason(
            "service-unavailable",
            selector?.shard === undefined
              ? `a change-scoped ${request.kind} names no canonical shard`
              : `the shard ${selector.shard} is not served by this composition`,
          ),
        );
      }
    }
    return undefined;
  };

  const helloReply = (requestId: number): StateServiceHelloReplyFrame => ({
    frame: "hello-reply",
    requestId,
    reply: {
      version: STATE_PROTOCOL_VERSION,
      buildId: handlers.buildId,
      shards: shards(),
    },
  });

  // Telemetry is service-global: `stats` on any connection reports the one
  // running service (AC-11), never a per-connection counter.
  let telemetry: StateServiceTelemetrySnapshot = {
    queueDepth: 0,
    fsyncLatencyMs: 0,
    appendRatePerSec: 0,
    clientWaitMs: 0,
    snapshotCadenceFrames: STATE_SERVICE_SNAPSHOT_CADENCE_FRAMES,
  };
  let windowStarted = handlers.now();
  let windowRecords = 0;
  let landedSinceSnapshot = 0;
  let lastSnapshotMs = handlers.now();

  const refreshTelemetry = (): void => {
    const elapsedMs = Math.max(1, handlers.now() - windowStarted);
    if (elapsedMs >= 1_000) {
      telemetry = {
        ...telemetry,
        appendRatePerSec: Math.round((windowRecords / elapsedMs) * 1000),
      };
      windowRecords = 0;
      windowStarted = handlers.now();
    }
    handlers.recordTelemetry?.(telemetry);
  };

  const session = (): StateServiceSession => {
    let buffer: Uint8Array = new Uint8Array(0);
    let helloDone = false;
    let lastRequestId = 0;
    let client: StateServiceClientIdentity | undefined;
    let closed = false;

    const auditWrite = (
      operation: StateServiceOperationRequest["operation"],
      root: string,
      requestId: number,
    ): void => {
      if (handlers.audit === undefined || client === undefined) return;
      handlers.audit({ atMs: handlers.now(), operation, root, requestId, client });
    };

    const requireIdentity = (requestId: number): StateServiceFrame | undefined => {
      if (client !== undefined && helloDone) return undefined;
      return refusalFrame(
        requestId,
        refusalReason("frame-malformed", "a gating write requires an established client identity"),
      );
    };

    const commitRequests = (
      requestId: number,
      operation: "append" | "appendBatch",
      requests: readonly StateAppendRequest[],
      audit = true,
    ): StateServiceFrame => {
      const guard = requireIdentity(requestId);
      if (guard !== undefined) return guard;
      const engine = ensureEngine(handlers.primaryRoot);
      if (engine === undefined) {
        return refusalFrame(
          requestId,
          refusalReason("service-unavailable", "the shard is unavailable"),
        );
      }
      const started = handlers.now();
      const committed = handlers.commit(handlers.primaryRoot, engine, requests);
      if (!committed.ok) {
        return refusalFrame(requestId, committed.error);
      }
      if (audit) auditWrite(operation, handlers.primaryRoot, requestId);
      const waited = Math.max(0, handlers.now() - started);
      windowRecords += committed.value.records;
      telemetry = {
        ...telemetry,
        queueDepth: 0,
        fsyncLatencyMs: committed.value.fsyncLatencyMs,
        clientWaitMs: waited,
      };
      refreshTelemetry();
      landedSinceSnapshot += committed.value.records;
      const nowMs = handlers.now();
      if (
        handlers.snapshot !== undefined &&
        (landedSinceSnapshot >= STATE_SERVICE_SNAPSHOT_CADENCE_FRAMES ||
          nowMs - lastSnapshotMs >= STATE_SERVICE_SNAPSHOT_CADENCE_MS)
      ) {
        handlers.snapshot(handlers.primaryRoot, engine);
        landedSinceSnapshot = 0;
        lastSnapshotMs = nowMs;
      }
      const body =
        operation === "append"
          ? asBody(committed.value.outcomes[0])
          : asBody({ outcomes: committed.value.outcomes });
      return { frame: "response", requestId, operation, body };
    };

    const route = (frame: StateServiceRequestFrame): StateServiceFrame => {
      const requestId = frame.requestId;
      switch (frame.operation) {
        case "read": {
          const engine = ensureEngine(handlers.primaryRoot);
          if (engine === undefined) {
            return refusalFrame(
              requestId,
              refusalReason("service-unavailable", "the shard is unavailable"),
            );
          }
          const keys =
            frame.read.keys ??
            (frame.read.keyPrefix === undefined ? [] : engine.indexByPrefix(frame.read.keyPrefix));
          const read = engine.readAt(frame.read.atSeq, keys);
          return read.ok
            ? { frame: "response", requestId, operation: "read", body: asBody(read.value) }
            : refusalFrame(requestId, read.error);
        }
        case "readRecords": {
          const engine = ensureEngine(handlers.primaryRoot);
          if (engine === undefined) {
            return refusalFrame(
              requestId,
              refusalReason("service-unavailable", "the shard is unavailable"),
            );
          }
          const read = engine.readRecordsAt(frame.readRecords.atSeq, frame.readRecords.keyPrefix);
          return read.ok
            ? { frame: "response", requestId, operation: "readRecords", body: asBody(read.value) }
            : refusalFrame(requestId, read.error);
        }
        case "fold": {
          const engine = ensureEngine(handlers.primaryRoot);
          if (engine === undefined) {
            return refusalFrame(
              requestId,
              refusalReason("service-unavailable", "the shard is unavailable"),
            );
          }
          const folded = engine.foldAt(frame.fold.atSeq, frame.fold.fold);
          return folded.ok
            ? { frame: "response", requestId, operation: "fold", body: asBody(folded.value) }
            : refusalFrame(requestId, folded.error);
        }
        case "append": {
          const guarded = routeGuard(requestId, [frame.append], selectorOf(frame));
          return guarded ?? commitRequests(requestId, "append", [frame.append]);
        }
        case "appendBatch": {
          const guarded = routeGuard(requestId, frame.appendBatch.requests, selectorOf(frame));
          return guarded ?? commitRequests(requestId, "appendBatch", frame.appendBatch.requests);
        }
        case "status": {
          const engine = ensureEngine(handlers.primaryRoot);
          if (engine === undefined) {
            return refusalFrame(
              requestId,
              refusalReason("service-unavailable", "the shard is unavailable"),
            );
          }
          const status = handlers.status(handlers.primaryRoot, engine);
          return { frame: "response", requestId, operation: "status", body: asBody(status) };
        }
        case "stats":
          return { frame: "response", requestId, operation: "stats", body: asBody(telemetry) };
        case "fence":
        case "recoverFence":
        case "readStoreArtifact":
        case "ensureStoreArtifact":
        case "replaceDocument":
        case "checkIntegrity":
        case "repairTornTail":
        case "salvage":
        case "verify": {
          const root =
            frame.operation === "fence" || frame.operation === "recoverFence"
              ? frame.fence.root
              : frame.operation === "readStoreArtifact" || frame.operation === "ensureStoreArtifact"
                ? frame.artifact.root
                : frame.operation === "replaceDocument"
                  ? frame.document.root
                  : frame.shard.root;
          if (auditedAdminOperation(frame.operation)) {
            auditWrite(frame.operation, root, requestId);
          }
          const result = handlers.admin(root, frame);
          return result.ok
            ? { frame: "response", requestId, operation: frame.operation, body: result.value }
            : refusalFrame(requestId, result.error);
        }
        default:
          return refusalFrame(requestId, refusalReason("frame-malformed", "unknown operation"));
      }
    };

    const handleFrame = (frame: StateServiceFrame): StateServiceFrame => {
      if (frame.frame === "hello") {
        const completed = completeStateServiceHello(frame, {
          buildId: handlers.buildId,
          shards: shards(),
        });
        if (!completed.ok) return refusalFrame(frame.requestId, completed.error);
        helloDone = true;
        client = frame.client;
        lastRequestId = frame.requestId;
        return helloReply(frame.requestId);
      }
      if (frame.frame !== "request") {
        return refusalFrame(
          lastRequestId + 1,
          refusalReason("frame-malformed", "only requests are accepted"),
        );
      }
      if (!helloDone || client === undefined) {
        return refusalFrame(
          frame.requestId,
          refusalReason("frame-malformed", "hello is required before any request"),
        );
      }
      if (frame.requestId !== lastRequestId + 1) {
        return refusalFrame(
          frame.requestId,
          refusalReason("frame-malformed", "the request id is not the next per-connection id"),
        );
      }
      lastRequestId = frame.requestId;
      return route(frame);
    };

    const processOne = (frameBytes: Uint8Array): Uint8Array => {
      const decoded = decodeStateServiceFrame(frameBytes);
      if (!decoded.ok) {
        return encodeOrEmpty(refusalFrame(lastRequestId + 1, decoded.error));
      }
      return encodeOrEmpty(handleFrame(decoded.value));
    };

    const receive = (bytes: Uint8Array): readonly Uint8Array[] => {
      if (closed) return [];
      buffer = concat(buffer, bytes);
      const output: Uint8Array[] = [];
      for (;;) {
        const declared = declaredLength(buffer);
        if (declared === undefined) break;
        if (declared > STATE_SERVICE_MAX_FRAME_BYTES) {
          output.push(
            encodeOrEmpty(
              refusalFrame(
                lastRequestId + 1,
                refusalReason(
                  "frame-oversize",
                  `the declared frame length ${declared} is above the bound`,
                ),
              ),
            ),
          );
          buffer = new Uint8Array(0);
          break;
        }
        const frameLength = 4 + declared;
        if (buffer.length < frameLength) break;
        const frameBytes = buffer.slice(0, frameLength);
        buffer = buffer.slice(frameLength);
        output.push(processOne(frameBytes));
      }
      return output;
    };

    return {
      receive,
      close: () => {
        closed = true;
        buffer = new Uint8Array(0);
      },
    };
  };

  return {
    openConnection: (_connection) => session(),
    shards,
    engineFor: (root) => engines.get(root),
  };
};
