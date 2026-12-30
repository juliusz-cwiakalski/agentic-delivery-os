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
  type AsyncEffectIntent,
  isCanonicalChangeRef,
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
  /** The shard reads and writes target when a frame carries no root selector. */
  readonly primaryRoot: string;
  /** Every initially served root; the hello reply advertises them. */
  readonly servedRoots: readonly string[];
  /**
   * Every canonical root currently under the host root (GH-417 AC-08): hello
   * refreshes the served set from this so a root directory appearing after
   * listen is advertised without a restart.
   */
  readonly listRoots?: () => readonly string[];
  /**
   * Admit one canonical root named by an explicit selector before serving it;
   * true admits the root, false refuses it as unserved.
   */
  readonly admitRoot?: (root: string) => boolean;
  readonly now: () => number;
  /** Load (once) the group store's engine; a torn ledger refuses `state.store.torn`. */
  readonly load: (root: string) => StateServiceResult<StateServiceEngine>;
  /** Load (once) one change shard's engine, lazily on first touch (GH-487). */
  readonly loadShard?: (root: string, shard: string) => StateServiceResult<StateServiceEngine>;
  /**
   * Called once after a shard's engine loads (GH-490 AC-02): the drainer starts
   * when the shard the drain serves first loads. Never called for an unloaded
   * shard, so a startup sweep stays bounded to the loaded set.
   */
  readonly onShardLoaded?: (root: string, shard: string) => void;
  /** Every served shard key of one root; the group store is always `group`. */
  readonly servedShards?: (root: string) => readonly string[];
  /**
   * The pure lag fold the stats snapshot uses (GH-490 API-5): the state tier
   * imports contracts only, so the composition supplies the domain fold.
   */
  readonly foldOutboxLag: (
    intents: readonly AsyncEffectIntent[],
    nowMs?: number,
  ) => {
    readonly pending: number;
    readonly inFlight: number;
    readonly applied: number;
    readonly deadLettered: number;
    readonly dropped: number;
    readonly oldestAgeMs?: number;
  };
  /** Group-commit one batch against an engine and the durable ledger. */
  readonly commit: (
    root: string,
    engine: StateServiceEngine,
    requests: readonly StateAppendRequest[],
  ) => StateServiceResult<StateServiceCommitOutcome>;
  /** Group-commit one batch against one change shard's ledger (GH-487). */
  readonly commitShard?: (
    root: string,
    shard: string,
    engine: StateServiceEngine,
    requests: readonly StateAppendRequest[],
  ) => StateServiceResult<StateServiceCommitOutcome>;
  /** One service-owned admin operation against a shard's file store. */
  readonly admin: (
    root: string,
    request: StateServiceOperationRequest,
  ) => StateServiceResult<StateJsonValue>;
  readonly status: (root: string, engine: StateServiceEngine) => StateServiceStatusSnapshot;
  readonly statusShard?: (
    root: string,
    shard: string,
    engine: StateServiceEngine,
  ) => StateServiceStatusSnapshot;
  /** Persist a rebuildable snapshot; the composition owns the atomic write. */
  readonly snapshot?: (root: string, engine: StateServiceEngine) => void;
  readonly snapshotShard?: (root: string, shard: string, engine: StateServiceEngine) => void;
  /** One service-owned admin operation against a change shard's file store. */
  readonly adminShard?: (
    root: string,
    shard: string,
    request: StateServiceOperationRequest,
  ) => StateServiceResult<StateJsonValue>;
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
  engineFor: (root: string, shard?: string) => StateServiceEngine | undefined;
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

const encodeRefusalFrame = (requestId: number, refusal: StateServiceRefusal): Uint8Array => {
  const encoded = encodeStateServiceFrame(refusalFrame(requestId, refusal));
  if (encoded.ok) return encoded.value;
  const payload = new TextEncoder().encode(
    JSON.stringify({
      frame: "refusal",
      requestId,
      refusal: { reason: "frame-oversize", detail: `${STATE_SERVICE_MAX_FRAME_BYTES}` },
    }),
  );
  const bytes = new Uint8Array(4 + payload.length);
  new DataView(bytes.buffer, bytes.byteOffset, 4).setUint32(0, payload.length, false);
  bytes.set(payload, 4);
  return bytes;
};

const encodeResponseFrame = (frame: StateServiceFrame, requestId: number): Uint8Array => {
  const encoded = encodeStateServiceFrame(frame);
  if (encoded.ok) return encoded.value;
  const reason: StateServiceRefusal["reason"] =
    encoded.error.reason === "frame-malformed" ? "frame-malformed" : "frame-oversize";
  const detail =
    reason === "frame-malformed"
      ? `the response frame is malformed against the ${STATE_SERVICE_MAX_FRAME_BYTES}-byte bound`
      : `the response frame exceeds the ${STATE_SERVICE_MAX_FRAME_BYTES}-byte bound`;
  return encodeRefusalFrame(requestId, refusalReason(reason, detail));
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
  type ShardTarget = { readonly root: string; readonly shard: string };
  const engines = new Map<string, StateServiceEngine>();
  const loaded = new Set<string>();
  // The dynamically served roots (GH-417 AC-08): initial roots plus every root
  // discovered under the host root or lazily admitted from a root selector.
  const served = new Set<string>(handlers.servedRoots);
  const servedRoots = (): readonly string[] => {
    for (const root of handlers.listRoots?.() ?? []) served.add(root);
    return [...served].sort();
  };
  const ensureRoot = (root: string): boolean => {
    if (served.has(root)) return true;
    for (const listed of handlers.listRoots?.() ?? []) served.add(listed);
    if (served.has(root)) return true;
    if (handlers.admitRoot?.(root) === true) {
      served.add(root);
      return true;
    }
    return false;
  };
  const keyOf = (target: ShardTarget): string => `${target.root}\u0000${target.shard}`;

  const ensureEngine = (target: ShardTarget): StateServiceEngine | undefined => {
    const key = keyOf(target);
    const existing = engines.get(key);
    if (existing !== undefined) return existing;
    if (loaded.has(key)) return undefined;
    loaded.add(key);
    const loadedEngine =
      target.shard === "group"
        ? handlers.load(target.root)
        : handlers.loadShard?.(target.root, target.shard);
    if (loadedEngine === undefined || !loadedEngine.ok) return undefined;
    engines.set(key, loadedEngine.value);
    handlers.onShardLoaded?.(target.root, target.shard);
    return loadedEngine.value;
  };

  for (const root of handlers.servedRoots) ensureEngine({ root, shard: "group" });

  const servedShardKeys = (root: string): readonly string[] => [
    "group",
    ...(handlers.servedShards?.(root) ?? []).filter((shard) => shard !== "group"),
  ];

  const shards = (): readonly {
    readonly root: string;
    readonly seq: number;
    readonly shard?: string;
  }[] =>
    servedRoots().flatMap((root) =>
      servedShardKeys(root).map((shard) => ({
        root,
        shard,
        seq: engines.get(keyOf({ root, shard }))?.currentSeq() ?? 0,
      })),
    );

  /** The append requests a frame carries, for a shard derived from the ref. */
  const requestsOf = (frame: StateServiceRequestFrame): readonly StateAppendRequest[] => {
    if (frame.operation === "append") return [frame.append];
    if (frame.operation === "appendBatch") return frame.appendBatch.requests;
    return [];
  };

  /** The root a frame explicitly names, and whether it named one. */
  const explicitRootOf = (
    frame: StateServiceRequestFrame,
  ): { readonly root: string; readonly explicit: boolean } => {
    if (frame.shard !== undefined) return { root: frame.shard.root, explicit: true };
    switch (frame.operation) {
      case "fence":
      case "recoverFence":
        return { root: frame.fence.root, explicit: true };
      case "readStoreArtifact":
      case "ensureStoreArtifact":
        return { root: frame.artifact.root, explicit: true };
      case "replaceDocument":
        return { root: frame.document.root, explicit: true };
      default:
        return { root: handlers.primaryRoot, explicit: false };
    }
  };

  /**
   * The target a frame names: an explicit `{root, shard}` selector wins, an
   * admin payload root targets that root's group store, an append whose requests
   * all name one canonical ref targets that change shard, and everything else
   * targets the primary group store.
   */
  const targetOf = (frame: StateServiceRequestFrame): ShardTarget => {
    if (frame.shard !== undefined) {
      return { root: frame.shard.root, shard: frame.shard.shard ?? "group" };
    }
    const explicit = explicitRootOf(frame);
    if (explicit.explicit) return { root: explicit.root, shard: "group" };
    const refs = new Set(
      requestsOf(frame)
        .map((request) => request.workItemRef)
        .filter((ref): ref is string => ref !== undefined && isCanonicalChangeRef(ref)),
    );
    if (refs.size === 1) {
      return { root: handlers.primaryRoot, shard: [...refs][0] as string };
    }
    return { root: handlers.primaryRoot, shard: "group" };
  };

  /** Refuse a request that does not belong to the target shard (GH-487 AC-23). */
  const routeGuard = (
    requestId: number,
    requests: readonly StateAppendRequest[],
    target: ShardTarget,
  ): StateServiceFrame | undefined => {
    for (const request of requests) {
      const routed = routeRecord({
        kind: request.kind,
        recordKey: request.recordKey,
        ...(request.workItemRef === undefined && target.shard === "group"
          ? {}
          : { workItemRef: request.workItemRef ?? target.shard }),
      });
      if (!routed.ok) {
        return refusalFrame(requestId, refusalReason("service-unavailable", routed.refusal.detail));
      }
      if (routed.target.class === "change" && target.shard === "group") {
        return refusalFrame(
          requestId,
          refusalReason(
            "service-unavailable",
            `a change-scoped ${request.kind} names no canonical shard`,
          ),
        );
      }
      if (routed.target.class !== "change" && target.shard !== "group") {
        return refusalFrame(
          requestId,
          refusalReason(
            "service-unavailable",
            `a group-scoped ${request.kind} cannot land in shard ${target.shard}`,
          ),
        );
      }
      if (
        routed.target.class === "change" &&
        target.shard !== "group" &&
        routed.target.key !== target.shard
      ) {
        return refusalFrame(
          requestId,
          refusalReason(
            "service-unavailable",
            `the request names ${routed.target.key}, not shard ${target.shard}`,
          ),
        );
      }
      if (target.shard !== "group" && handlers.loadShard === undefined) {
        return refusalFrame(
          requestId,
          refusalReason(
            "service-unavailable",
            `the shard ${target.shard} is not served by this composition`,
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

  /**
   * The per-shard outbox lag (GH-490 API-5): one fold over each loaded shard's
   * own intents; a served but unloaded shard is named `unknown`, never zero.
   */
  const outboxFacts = (
    selector?: string,
  ): readonly {
    readonly shard: string;
    readonly state: "known" | "unknown";
    readonly pending?: number;
    readonly inFlight?: number;
    readonly applied?: number;
    readonly deadLettered?: number;
    readonly dropped?: number;
    readonly oldestAgeMs?: number;
  }[] => {
    const wanted = selector ?? "all";
    const roots = servedRoots();
    const facts: {
      shard: string;
      state: "known" | "unknown";
      pending?: number;
      inFlight?: number;
      applied?: number;
      deadLettered?: number;
      dropped?: number;
      oldestAgeMs?: number;
    }[] = [];
    for (const root of roots) {
      for (const shard of servedShardKeys(root)) {
        if (wanted !== "all" && shard !== wanted) continue;
        const shardEngine = engines.get(keyOf({ root, shard }));
        if (shardEngine === undefined) {
          facts.push({ shard, state: "unknown" });
          continue;
        }
        const read = shardEngine.readRecordsAt(
          shardEngine.currentSeq(),
          shard === "group" ? "outbox." : `outbox.async:${shard}:`,
        );
        if (!read.ok) {
          facts.push({ shard, state: "unknown" });
          continue;
        }
        const intents = read.value.records
          .filter((record) => record.kind === "outbox.effect")
          .map((record) => record.payload as never);
        const lag = handlers.foldOutboxLag(intents, handlers.now());
        facts.push({
          shard,
          state: "known",
          pending: lag.pending,
          inFlight: lag.inFlight,
          applied: lag.applied,
          deadLettered: lag.deadLettered,
          dropped: lag.dropped,
          ...(lag.oldestAgeMs === undefined ? {} : { oldestAgeMs: lag.oldestAgeMs }),
        });
      }
    }
    return facts;
  };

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
      target: ShardTarget,
      audit = true,
    ): StateServiceFrame => {
      const guard = requireIdentity(requestId);
      if (guard !== undefined) return guard;
      const engine = ensureEngine(target);
      if (engine === undefined) {
        return refusalFrame(
          requestId,
          refusalReason("service-unavailable", "the shard is unavailable"),
        );
      }
      const started = handlers.now();
      const committed =
        target.shard === "group"
          ? handlers.commit(target.root, engine, requests)
          : (handlers.commitShard?.(target.root, target.shard, engine, requests) ??
            handlers.commit(target.root, engine, requests));
      if (!committed.ok) {
        return refusalFrame(requestId, committed.error);
      }
      if (audit) auditWrite(operation, target.root, requestId);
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
        landedSinceSnapshot >= STATE_SERVICE_SNAPSHOT_CADENCE_FRAMES ||
        nowMs - lastSnapshotMs >= STATE_SERVICE_SNAPSHOT_CADENCE_MS
      ) {
        if (target.shard === "group") {
          handlers.snapshot?.(target.root, engine);
        } else {
          handlers.snapshotShard?.(target.root, target.shard, engine);
        }
        landedSinceSnapshot = 0;
        lastSnapshotMs = nowMs;
      }
      const outcomes = committed.value.outcomes.map((outcome) => ({
        ...outcome,
        shard: target.shard,
      }));
      const body = operation === "append" ? asBody(outcomes[0]) : asBody({ outcomes });
      return { frame: "response", requestId, operation, body };
    };

    const rootRefusal = (requestId: number, root: string): StateServiceFrame | undefined =>
      ensureRoot(root)
        ? undefined
        : refusalFrame(
            requestId,
            refusalReason("service-unavailable", `the root ${root} is not served by this host`),
          );

    const route = (frame: StateServiceRequestFrame): StateServiceFrame => {
      const requestId = frame.requestId;
      switch (frame.operation) {
        case "read": {
          const target = targetOf(frame);
          const refused = rootRefusal(requestId, target.root);
          if (refused !== undefined) return refused;
          const engine = ensureEngine(target);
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
          const target = targetOf(frame);
          const refused = rootRefusal(requestId, target.root);
          if (refused !== undefined) return refused;
          const engine = ensureEngine(target);
          if (engine === undefined) {
            return refusalFrame(
              requestId,
              refusalReason("service-unavailable", "the shard is unavailable"),
            );
          }
          const read = engine.readRecordsAt(frame.readRecords.atSeq, frame.readRecords.keyPrefix, {
            ...(frame.readRecords.cursor === undefined ? {} : { cursor: frame.readRecords.cursor }),
            ...(frame.readRecords.limit === undefined ? {} : { limit: frame.readRecords.limit }),
          });
          return read.ok
            ? { frame: "response", requestId, operation: "readRecords", body: asBody(read.value) }
            : refusalFrame(requestId, read.error);
        }
        case "fold": {
          const target = targetOf(frame);
          const refused = rootRefusal(requestId, target.root);
          if (refused !== undefined) return refused;
          const engine = ensureEngine(target);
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
          const target = targetOf(frame);
          const refused = rootRefusal(requestId, target.root);
          if (refused !== undefined) return refused;
          const guarded = routeGuard(requestId, [frame.append], target);
          return guarded ?? commitRequests(requestId, "append", [frame.append], target);
        }
        case "appendBatch": {
          const target = targetOf(frame);
          const refused = rootRefusal(requestId, target.root);
          if (refused !== undefined) return refused;
          const guarded = routeGuard(requestId, frame.appendBatch.requests, target);
          return (
            guarded ?? commitRequests(requestId, "appendBatch", frame.appendBatch.requests, target)
          );
        }
        case "status": {
          const target = targetOf(frame);
          const refused = rootRefusal(requestId, target.root);
          if (refused !== undefined) return refused;
          const engine = ensureEngine(target);
          if (engine === undefined) {
            return refusalFrame(
              requestId,
              refusalReason("service-unavailable", "the shard is unavailable"),
            );
          }
          const status =
            target.shard === "group"
              ? handlers.status(target.root, engine)
              : (handlers.statusShard?.(target.root, target.shard, engine) ??
                handlers.status(target.root, engine));
          return {
            frame: "response",
            requestId,
            operation: "status",
            body: asBody({ ...status, shard: target.shard }),
          };
        }
        case "stats": {
          // The optional shard member selects one shard's lag; absent is all.
          const snapshot = {
            ...telemetry,
            outbox: outboxFacts(frame.shard?.shard),
          };
          handlers.recordTelemetry?.(snapshot);
          return {
            frame: "response",
            requestId,
            operation: "stats",
            body: asBody(snapshot),
          };
        }
        case "fence":
        case "recoverFence":
        case "readStoreArtifact":
        case "ensureStoreArtifact":
        case "replaceDocument":
        case "checkIntegrity":
        case "repairTornTail":
        case "salvage":
        case "salvagePreview":
        case "verify": {
          const root =
            frame.operation === "fence" || frame.operation === "recoverFence"
              ? frame.fence.root
              : frame.operation === "readStoreArtifact" || frame.operation === "ensureStoreArtifact"
                ? frame.artifact.root
                : frame.operation === "replaceDocument"
                  ? frame.document.root
                  : frame.shard.root;
          const refusedRoot = rootRefusal(requestId, root);
          if (refusedRoot !== undefined) return refusedRoot;
          const target = targetOf(frame);
          if (target.root !== root) {
            return refusalFrame(
              requestId,
              refusalReason(
                "service-unavailable",
                "the root selector does not match the request target root",
              ),
            );
          }
          if (auditedAdminOperation(frame.operation)) {
            auditWrite(frame.operation, root, requestId);
          }
          const shardAdminOperation =
            frame.operation === "verify" || frame.operation === "checkIntegrity";
          if (
            (target.shard !== "group" || shardAdminOperation) &&
            handlers.adminShard !== undefined
          ) {
            const result = handlers.adminShard(root, target.shard, frame);
            return result.ok
              ? { frame: "response", requestId, operation: frame.operation, body: result.value }
              : refusalFrame(requestId, result.error);
          }
          if (target.shard !== "group") {
            return refusalFrame(
              requestId,
              refusalReason(
                "service-unavailable",
                `the shard ${target.shard} serves no admin operation`,
              ),
            );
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
        return encodeRefusalFrame(lastRequestId + 1, decoded.error);
      }
      const reply = handleFrame(decoded.value);
      return encodeResponseFrame(reply, decoded.value.requestId);
    };

    const receive = (bytes: Uint8Array): readonly Uint8Array[] => {
      if (closed) return [];
      buffer = concat(buffer, bytes);
      const output: Uint8Array[] = [];
      const frames: Uint8Array[] = [];
      let oversize: number | undefined;
      for (;;) {
        const declared = declaredLength(buffer);
        if (declared === undefined) break;
        if (declared > STATE_SERVICE_MAX_FRAME_BYTES) {
          oversize = declared;
          buffer = new Uint8Array(0);
          break;
        }
        const frameLength = 4 + declared;
        if (buffer.length < frameLength) break;
        const frameBytes = buffer.slice(0, frameLength);
        buffer = buffer.slice(frameLength);
        frames.push(frameBytes);
      }
      // Admit every canonical root an explicit selector names in this receive
      // batch before a hello reply is built, so a client naming a newly created
      // or not-yet-observed root sees it advertised in the same exchange.
      for (const frameBytes of frames) {
        const decoded = decodeStateServiceFrame(frameBytes);
        if (!decoded.ok || decoded.value.frame !== "request") continue;
        const explicit = explicitRootOf(decoded.value);
        if (explicit.explicit) ensureRoot(explicit.root);
      }
      for (const frameBytes of frames) output.push(processOne(frameBytes));
      if (oversize !== undefined) {
        output.push(
          encodeRefusalFrame(
            lastRequestId + 1,
            refusalReason(
              "frame-oversize",
              `the declared frame length ${oversize} is above the ${STATE_SERVICE_MAX_FRAME_BYTES}-byte bound`,
            ),
          ),
        );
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
    engineFor: (root, shard = "group") => engines.get(keyOf({ root, shard })),
  };
};
