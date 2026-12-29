/**
 * The service-backed `StateStorePort` (GH-489 API-4; AC-06, AC-12, AC-14).
 *
 * Runtime-neutral: the caller injects the synchronous local transport, the store
 * identity and the client instance identity. The client owns the codec, the
 * hello negotiation and the per-connection monotone request ids; the adapter
 * owns the socket. Every declared port method routes to a service action, a
 * service-owned admin operation, or a declared refusal — it never writes the
 * ledger or takes the file fence itself. `acquireFence`/`releaseFence` are
 * serialised by the service, so the client returns a handle and takes no file
 * fence.
 *
 * A lost acknowledgement is retried with the SAME (client instance, request id):
 * the engine returns the prior sequence and checksum and lands nothing.
 */
import {
  isCanonicalChangeRef,
  STATE_PROTOCOL_VERSION,
  STATE_SERVICE_READ_RECORDS_PAGE_MAX_RECORDS,
  type StateAppendOutcome,
  type StateAppendRequest,
  type StateDocumentReplaceRequest,
  type StateDocumentReport,
  type StateFailure,
  type StateFailureCode,
  type StateFenceAcquisition,
  type StateFenceHandle,
  type StateFenceRecoveryReport,
  type StateFenceReleaseReport,
  type StateFenceStatus,
  type StateIntegrityOutcome,
  type StateJsonValue,
  type StateReadEvidence,
  type StateReadOutcome,
  type StateReadRequest,
  type StateRecord,
  type StateRepairOutcome,
  type StateResult,
  type StateSalvageOutcome,
  type StateSalvagePlan,
  type StateServiceAppendOutcome,
  type StateServiceClientIdentity,
  type StateServiceClientTransportPort,
  type StateServiceFoldKind,
  type StateServiceFoldOutcome,
  type StateServiceFrame,
  type StateServiceHelloFrame,
  type StateServiceOperationRequest,
  type StateServiceReadOutcome,
  type StateServiceRecordsOutcome,
  type StateServiceRefusal,
  type StateServiceRefusalFrame,
  type StateServiceRequestFrame,
  type StateServiceResponseFrame,
  type StateServiceShardTarget,
  type StateServiceStatusSnapshot,
  type StateShardVerifyEntry,
  type StateShardVerifyOutcome,
  type StateStoreArtifact,
  type StateStoreArtifactReadRequest,
  type StateStoreArtifactRequest,
  type StateStoreIdentity,
  type StateStorePort,
} from "#contracts";
import { routeReadKey, routeReadPrefix, routeRecord } from "../shard/routing.js";
import { decodeStateServiceFrame, encodeStateServiceFrame } from "./protocol.js";

/** The classified refusal a live-but-unreachable service returns. */
export const STATE_SERVICE_UNAVAILABLE_CODE = "state.service.unavailable" as const;

/** The classified refusal a read pinned below the retained base returns. */
export const STATE_SERVICE_AT_SEQ_CODE = "state.service.at-seq" as const;

const STATE_FAILURE_CODES: ReadonlySet<string> = new Set<StateFailureCode>([
  "state.store.torn",
  "state.schema.mismatch",
  "state.keys.missing",
  "state.lock.busy",
  "state.permission.denied",
  "state.write.failed",
  "state.level.unsupported",
  "state.storage.exhausted",
  "state.store.unknown",
  STATE_SERVICE_UNAVAILABLE_CODE,
  STATE_SERVICE_AT_SEQ_CODE,
]);

const isStateFailureCode = (value: string): value is StateFailureCode =>
  STATE_FAILURE_CODES.has(value);

const failure = (
  identity: StateStoreIdentity,
  code: StateFailureCode,
  location: {
    readonly record?: number;
    readonly missingKeys?: readonly string[];
    readonly path?: string;
  } = {},
): StateFailure => ({
  kind: "state",
  code,
  consequence: "not_landed",
  location: {
    path: location.path ?? identity.stateDirectory,
    ...(location.record === undefined ? {} : { record: location.record }),
    ...(location.missingKeys === undefined ? {} : { missingKeys: location.missingKeys }),
  },
});

const codeOfRefusal = (refusal: StateServiceRefusal): StateFailureCode => {
  // The service's admin path carries the underlying classified code in the safe
  // one-line detail; when it is a declared state identity, keep it verbatim.
  if (isStateFailureCode(refusal.detail)) return refusal.detail;
  if (refusal.reason === "service-unavailable") return STATE_SERVICE_UNAVAILABLE_CODE;
  if (refusal.reason === "at-seq-too-old" || refusal.reason === "at-seq-too-new") {
    return STATE_SERVICE_AT_SEQ_CODE;
  }
  if (refusal.reason === "version-unknown") return "state.schema.mismatch";
  return "state.store.unknown";
};

const asFailure = (identity: StateStoreIdentity, refusal: StateServiceRefusal): StateFailure =>
  failure(identity, codeOfRefusal(refusal));

const evidenceFor = (identity: StateStoreIdentity, recordCount: number): StateReadEvidence => ({
  storePath: identity.stateDirectory,
  verification: ["framing", "sequence", "checksum"],
  verifiedEmpty: recordCount === 0,
  recordCount,
});

/** The client surface: the port plus the liveness/status probe and the folds. */
export type StateServiceClient = StateStorePort & {
  /** One status read; undefined when the service is unreachable. */
  readonly probe: () => StateServiceStatusSnapshot | undefined;
  /**
   * Ask the service for one named fold at a pinned sequence (API-7, AC-15). The
   * client performs no fold itself: the service computes it and this forwards
   * the result. `atSeq` defaults to the pinned read sequence.
   */
  readonly foldAt: (
    fold: StateServiceFoldKind,
    atSeq?: number,
  ) => StateResult<StateServiceFoldOutcome>;
};

/** The injected facts the client composes from. */
export type StateServiceClientOptions = {
  readonly identity: StateStoreIdentity;
  readonly transport: StateServiceClientTransportPort;
  readonly client: StateServiceClientIdentity;
  /** The status probe timeout is the transport's own; no clock is read here. */
};

type RequestIds = { readonly helloId: number; readonly requestId: number };

type Reply = StateServiceResponseFrame | StateServiceRefusalFrame;

const encode = (frame: StateServiceFrame): Uint8Array => {
  const encoded = encodeStateServiceFrame(frame);
  if (!encoded.ok) throw { code: "state.store.unknown", detail: encoded.error.detail };
  return encoded.value;
};

const decode = (bytes: Uint8Array): StateServiceFrame => {
  const decoded = decodeStateServiceFrame(bytes);
  if (!decoded.ok) throw { code: "state.store.unknown", detail: decoded.error.detail };
  return decoded.value;
};

/**
 * Build the service-backed port. The exchange is synchronous: one fresh local
 * connection carries hello plus one request. The ids are monotone per exchange
 * (hello `n`, request `n + 1`) and the client instance identity is stable, so a
 * replay of the same append lands nothing.
 */
export const createStateServiceClient = (
  options: StateServiceClientOptions,
): StateServiceClient => {
  const { identity, transport, client } = options;
  // Every request names the invoking root explicitly (GH-417 AC-08/AC-19);
  // the host service serves every canonical root under the host root.
  const rootSelector = (shard?: string): StateServiceShardTarget => ({
    root: identity.stateDirectory,
    ...(shard === undefined ? {} : { shard }),
  });
  let nextId = 1;
  let pinnedSeq: number | undefined;
  let recordCount: number | undefined;
  // The hello's shard descriptor guard (GH-487 AC-28): a shard-aware client
  // sends a change-scoped selector only after the service advertised shards.
  let shardAware: boolean | undefined;
  // The served shard keys the hello advertised (GH-487 RFIND-12): a reporting
  // read composes these at per-shard pinned sequences; a bound client never
  // reads a shard other than its own.
  const servedShardNames = new Set<string>();

  const allocate = (): RequestIds => {
    const helloId = nextId;
    const requestId = nextId + 1;
    nextId += 2;
    return { helloId, requestId };
  };

  type QueryRequest = StateServiceOperationRequest & {
    readonly shard?: StateServiceShardTarget;
  };

  const exchangeOnce = (request: QueryRequest, ids: RequestIds): Reply => {
    const hello: StateServiceHelloFrame = {
      frame: "hello",
      requestId: ids.helloId,
      minVersion: STATE_PROTOCOL_VERSION,
      maxVersion: STATE_PROTOCOL_VERSION,
      client,
    };
    const requestFrame = {
      frame: "request",
      requestId: ids.requestId,
      ...request,
    } as StateServiceRequestFrame;
    const replies = transport.exchange({
      hello: encode(hello),
      request: encode(requestFrame),
    });
    if (replies.length < 2) throw { code: STATE_SERVICE_UNAVAILABLE_CODE, detail: "no-reply" };
    const helloReply = decode(replies[0] as Uint8Array);
    if (helloReply.frame !== "hello-reply" || helloReply.requestId !== ids.helloId) {
      throw { code: "state.store.unknown", detail: "hello-reply-mismatch" };
    }
    if (helloReply.reply.version !== STATE_PROTOCOL_VERSION) {
      throw { code: "state.schema.mismatch", detail: "version-mismatch" };
    }
    for (const descriptor of helloReply.reply.shards) {
      if (descriptor.root !== identity.stateDirectory) continue;
      if (typeof descriptor.shard === "string" && descriptor.shard.length > 0) {
        servedShardNames.add(descriptor.shard);
      }
    }
    shardAware = servedShardNames.size > 0;
    const reply = decode(replies[1] as Uint8Array);
    if (reply.frame !== "response" && reply.frame !== "refusal") {
      throw { code: "state.store.unknown", detail: "reply-mismatch" };
    }
    if (reply.requestId !== ids.requestId) {
      throw { code: "state.store.unknown", detail: "request-id-mismatch" };
    }
    return reply;
  };

  const call = (request: QueryRequest, options: { readonly retry?: boolean } = {}): Reply => {
    const ids = allocate();
    try {
      return exchangeOnce(request, ids);
    } catch (error) {
      // A lost acknowledgement is retried with the SAME ids; the engine's
      // digest index returns the prior outcome and lands nothing.
      if (options.retry === true) return exchangeOnce(request, ids);
      throw error;
    }
  };

  const thrown = (error: unknown): StateFailure => {
    const code =
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      typeof (error as { readonly code?: unknown }).code === "string" &&
      isStateFailureCode((error as { readonly code: string }).code)
        ? ((error as { readonly code: StateFailureCode }).code as StateFailureCode)
        : STATE_SERVICE_UNAVAILABLE_CODE;
    return failure(identity, code);
  };

  const query = (
    request: QueryRequest,
    options: { readonly retry?: boolean } = {},
  ): StateResult<StateJsonValue> => {
    try {
      const reply = call(request, options);
      if (reply.frame === "refusal")
        return { ok: false, error: asFailure(identity, reply.refusal) };
      return { ok: true, value: reply.body };
    } catch (error) {
      return { ok: false, error: thrown(error) };
    }
  };

  const status = (shard?: string): StateServiceStatusSnapshot | undefined => {
    const result = query({
      operation: "status",
      shard: rootSelector(shard),
    });
    if (!result.ok) return undefined;
    const body = result.value as Partial<StateServiceStatusSnapshot>;
    return {
      root: String(body.root ?? identity.stateDirectory),
      seq: Number(body.seq ?? 0),
      byteOffset: Number(body.byteOffset ?? 0),
      lastChecksum: String(body.lastChecksum ?? ""),
      records: Number(body.records ?? 0),
    };
  };

  const evidence = (seq: number): StateReadEvidence => evidenceFor(identity, recordCount ?? seq);

  const changeRefForKeys = (keys: readonly string[]): string | undefined => {
    const refs = new Set(
      keys
        .map((key) => routeReadKey(key))
        .filter((target): target is { kind: "change"; ref: string } => target.kind === "change")
        .map((target) => target.ref),
    );
    return refs.size === 1 ? ([...refs][0] as string) : undefined;
  };

  const foldAt = (
    fold: StateServiceFoldKind,
    atSeq?: number,
  ): StateResult<StateServiceFoldOutcome> => {
    const shard = client.changeRef;
    const pinned =
      atSeq ?? (shard === undefined ? (status()?.seq ?? 0) : (status(shard)?.seq ?? 0));
    const result = query({
      operation: "fold",
      fold: { atSeq: pinned, fold },
      shard: rootSelector(shard),
    });
    if (!result.ok) return result;
    return { ok: true, value: result.value as unknown as StateServiceFoldOutcome };
  };

  const boundRef = isCanonicalChangeRef(client.changeRef ?? "") ? client.changeRef : undefined;

  const changeShardsServed = (): readonly string[] =>
    [...servedShardNames].filter((shard) => shard !== "group").sort();

  const composedEvidence = (
    recordCount: number,
    atSeq: Readonly<Record<string, number>>,
    unreadable: readonly { readonly shard: string; readonly code: string }[],
  ): StateReadEvidence => ({
    ...evidenceFor(identity, recordCount),
    atSeq,
    ...(unreadable.length === 0 ? {} : { unreadable }),
  });

  const readRecordsPages = (
    atSeq: number,
    prefix: string | undefined,
    shard: string | undefined,
  ): StateResult<readonly StateRecord[]> => {
    const records: StateRecord[] = [];
    let cursor: string | undefined;
    for (;;) {
      const result = query({
        operation: "readRecords",
        readRecords: {
          atSeq,
          ...(prefix === undefined ? {} : { keyPrefix: prefix }),
          limit: STATE_SERVICE_READ_RECORDS_PAGE_MAX_RECORDS,
          ...(cursor === undefined ? {} : { cursor }),
        },
        shard: rootSelector(shard),
      });
      if (!result.ok) return result;
      const body = result.value as unknown as StateServiceRecordsOutcome;
      records.push(...body.records);
      const next = body.nextCursor;
      if (typeof next !== "string" || next.length === 0) {
        return { ok: true, value: records };
      }
      if (next === cursor) {
        return { ok: false, error: failure(identity, "state.store.unknown") };
      }
      cursor = next;
    }
  };

  const composeReadRecords = (
    prefix: string | undefined,
  ): StateResult<{
    readonly records: readonly StateRecord[];
    readonly evidence: StateReadEvidence;
  }> => {
    // The hello is the shard advertisement; one group status performs it before
    // the first composition so no served change shard is silently omitted.
    if (servedShardNames.size === 0) status();
    const records: StateRecord[] = [];
    const atSeq: Record<string, number> = {};
    const unreadable: { readonly shard: string; readonly code: string }[] = [];
    for (const shard of ["group", ...changeShardsServed()]) {
      const snapshot = status(shard);
      if (snapshot === undefined) {
        unreadable.push({ shard, code: STATE_SERVICE_AT_SEQ_CODE });
        continue;
      }
      const result = readRecordsPages(snapshot.seq, prefix, shard);
      if (!result.ok) return result;
      atSeq[shard] = snapshot.seq;
      records.push(...result.value);
    }
    const evidence = composedEvidence(records.length, atSeq, unreadable);
    pinnedSeq = Math.max(0, ...Object.values(atSeq));
    recordCount = records.length;
    return { ok: true, value: { records, evidence } };
  };

  const composeRead = (request: StateReadRequest): StateResult<StateReadOutcome> => {
    if (servedShardNames.size === 0) status();
    const values: Record<string, StateJsonValue> = {};
    const atSeq: Record<string, number> = {};
    const unreadable: { readonly shard: string; readonly code: string }[] = [];
    let recordCount = 0;
    for (const shard of ["group", ...changeShardsServed()]) {
      const snapshot = status(shard);
      if (snapshot === undefined) {
        unreadable.push({ shard, code: STATE_SERVICE_AT_SEQ_CODE });
        continue;
      }
      recordCount += snapshot.records;
      const result = query({
        operation: "read",
        read: { atSeq: snapshot.seq, keys: request.requiredKeys },
        shard: rootSelector(shard),
      });
      if (!result.ok) {
        if (result.error.code !== "state.keys.missing") {
          unreadable.push({ shard, code: result.error.code });
        }
        continue;
      }
      const body = result.value as unknown as StateServiceReadOutcome;
      atSeq[shard] = snapshot.seq;
      Object.assign(values, body.values);
    }
    const missing = request.requiredKeys.filter((key) => !Object.hasOwn(values, key));
    if (missing.length > 0) {
      return {
        ok: false,
        error: failure(identity, "state.keys.missing", { missingKeys: missing }),
      };
    }
    const picked: Record<string, StateJsonValue> = {};
    for (const key of request.requiredKeys) picked[key] = values[key] as StateJsonValue;
    return {
      ok: true,
      value: {
        values: picked,
        evidence: composedEvidence(recordCount, atSeq, unreadable),
      },
    };
  };

  const read = (request: StateReadRequest): StateResult<StateReadOutcome> => {
    const routed = request.requiredKeys.map((key) => routeReadKey(key));
    const allGroup = routed.length > 0 && routed.every((target) => target.kind === "group");
    const shard = allGroup ? undefined : (changeRefForKeys(request.requiredKeys) ?? boundRef);
    if (shard === undefined && !allGroup) return composeRead(request);
    if (shard !== undefined && shardAware === false) return unshardedRefusal();
    if (shard !== undefined && boundRef !== undefined && shard !== boundRef) {
      return unshardedRefusal();
    }
    const snapshot = shard === undefined ? status() : status(shard);
    const atSeq = snapshot?.seq ?? 0;
    const result = query({
      operation: "read",
      read: { atSeq, keys: request.requiredKeys },
      shard: rootSelector(shard),
    });
    if (!result.ok) return result;
    const body = result.value as unknown as StateServiceReadOutcome;
    pinnedSeq = body.seq;
    if (body.missing.length > 0) {
      return {
        ok: false,
        error: failure(identity, "state.keys.missing", { missingKeys: body.missing }),
      };
    }
    return {
      ok: true,
      value: {
        values: body.values,
        evidence: evidenceFor(identity, snapshot?.records ?? 0),
      },
    };
  };

  const readRecords = (
    prefix?: string,
  ): StateResult<{
    readonly records: readonly StateRecord[];
    readonly evidence: StateReadEvidence;
  }> => {
    const routed = prefix === undefined ? undefined : routeReadPrefix(prefix);
    let shard = routed?.kind === "change" ? routed.ref : undefined;
    const reporting = routed === undefined || routed.kind === "all";
    if (shard === undefined && reporting && boundRef !== undefined) shard = boundRef;
    if (shard === undefined && reporting) return composeReadRecords(prefix);
    if (shard !== undefined && shardAware === false) return unshardedRefusal();
    if (shard !== undefined && boundRef !== undefined && shard !== boundRef) {
      return unshardedRefusal();
    }
    const snapshot = shard === undefined ? status() : status(shard);
    const atSeq = snapshot?.seq ?? 0;
    const pages = readRecordsPages(atSeq, prefix, shard);
    if (!pages.ok) return pages;
    pinnedSeq = atSeq;
    recordCount = pages.value.length;
    return {
      ok: true,
      value: {
        records: pages.value,
        evidence: evidenceFor(identity, snapshot?.records ?? 0),
      },
    };
  };

  const changeShardOf = (request: StateAppendRequest): string | undefined => {
    const routed = routeRecord({
      kind: request.kind,
      recordKey: request.recordKey,
      ...(request.workItemRef === undefined ? {} : { workItemRef: request.workItemRef }),
    });
    return routed.ok && routed.target.class === "change" ? routed.target.key : undefined;
  };

  const unshardedRefusal = (): StateResult<never> => ({
    ok: false,
    error: {
      kind: "state",
      code: "state.service.unavailable",
      consequence: "not_landed",
      location: { path: identity.stateDirectory },
    },
  });

  const applyOne = (request: StateAppendRequest): StateResult<StateAppendOutcome> => {
    const shard = changeShardOf(request);
    if (shard !== undefined && shardAware !== true) return unshardedRefusal();
    const result = query(
      {
        operation: "append",
        append: request,
        shard: rootSelector(shard),
      } as never,
      { retry: true },
    );
    if (!result.ok) return result;
    const body = result.value as unknown as StateServiceAppendOutcome;
    pinnedSeq = Math.max(pinnedSeq ?? 0, body.sequence);
    recordCount = (recordCount ?? 0) + (body.replayed ? 0 : 1);
    return {
      ok: true,
      value: { sequence: body.sequence, checksum: body.checksum, path: identity.stateDirectory },
    };
  };

  const append = (
    _handle: StateFenceHandle,
    request: StateAppendRequest,
  ): StateResult<StateAppendOutcome> => applyOne(request);

  const appendBatch = (
    _handle: StateFenceHandle,
    requests: readonly StateAppendRequest[],
  ): StateResult<readonly StateAppendOutcome[]> => {
    const shards = requests.map(changeShardOf);
    if (shards.some((shard) => shard !== undefined) && shardAware !== true) {
      return unshardedRefusal();
    }
    const selected = new Set(shards.filter((shard): shard is string => shard !== undefined));
    const selector = {
      shard: rootSelector(selected.size === 1 ? ([...selected][0] as string) : undefined),
    };
    const result = query(
      { operation: "appendBatch", appendBatch: { requests }, ...selector } as never,
      { retry: true },
    );
    if (!result.ok) return result;
    const body = result.value as unknown as {
      readonly outcomes: readonly StateServiceAppendOutcome[];
    };
    const outcomes = body.outcomes ?? [];
    const landed: StateAppendOutcome[] = [];
    for (const outcome of outcomes) {
      pinnedSeq = Math.max(pinnedSeq ?? 0, outcome.sequence);
      recordCount = (recordCount ?? 0) + (outcome.replayed ? 0 : 1);
      landed.push({
        sequence: outcome.sequence,
        checksum: outcome.checksum,
        path: identity.stateDirectory,
      });
    }
    return { ok: true, value: landed };
  };

  const replaceDocument = (
    _handle: StateFenceHandle,
    request: StateDocumentReplaceRequest,
  ): StateResult<StateDocumentReport> => {
    const result = query({
      operation: "replaceDocument",
      document: { root: identity.stateDirectory, name: request.name, content: request.content },
      shard: rootSelector(),
    });
    if (!result.ok) return result;
    return { ok: true, value: result.value as unknown as StateDocumentReport };
  };

  const acquireFence = (token: string): StateResult<StateFenceAcquisition> => {
    // The service serialises writes; the client takes no file fence. One fence
    // status read proves the service is still reachable before a gating write.
    try {
      const reply = call({
        operation: "fence",
        fence: { root: identity.stateDirectory },
        shard: rootSelector(),
      });
      if (reply.frame === "refusal") {
        return { ok: false, error: asFailure(identity, reply.refusal) };
      }
    } catch (error) {
      return { ok: false, error: thrown(error) };
    }
    const handle = {
      token,
      workspaceId: identity.workspaceId,
      fenceNamespace: identity.fenceNamespace,
    } as StateFenceHandle;
    return { ok: true, value: { handle, token } };
  };

  const releaseFence = (handle: StateFenceHandle): StateResult<StateFenceReleaseReport> => ({
    ok: true,
    value: { token: handle.token, released: true },
  });

  const fenceStatus = (): StateFenceStatus => {
    const result = query({
      operation: "fence",
      fence: { root: identity.stateDirectory },
      shard: rootSelector(),
    });
    if (!result.ok) return { held: true, stale: false };
    const body = result.value as Partial<StateFenceStatus>;
    return {
      held: body.held === true,
      stale: body.stale === true,
      ...(body.token === undefined ? {} : { token: body.token }),
    };
  };

  const recoverFence = (token: string): StateResult<StateFenceRecoveryReport> => {
    const result = query({
      operation: "recoverFence",
      fence: { root: identity.stateDirectory, token },
      shard: rootSelector(),
    });
    if (!result.ok) return result;
    return { ok: true, value: result.value as unknown as StateFenceRecoveryReport };
  };

  const checkIntegrity = (): StateResult<StateIntegrityOutcome> => {
    const result = query({ operation: "checkIntegrity", shard: { root: identity.stateDirectory } });
    if (!result.ok) return result;
    const body = result.value as unknown as {
      readonly status?: string;
      readonly store?: string;
      readonly records?: number;
      readonly verifiedEmpty?: boolean;
      readonly verification?: StateReadEvidence["verification"];
      readonly code?: string;
      readonly position?: number | null;
      readonly path?: string;
    };
    if (body.status === "torn") {
      const code =
        body.code !== undefined && isStateFailureCode(body.code) ? body.code : "state.store.torn";
      return {
        ok: false,
        error: failure(identity, code, {
          ...(typeof body.position === "number" ? { record: body.position } : {}),
        }),
      };
    }
    const count = Number(body.records ?? 0);
    recordCount = count;
    return {
      ok: true,
      value: {
        evidence: {
          storePath: body.store ?? identity.stateDirectory,
          verification: body.verification ?? ["framing", "sequence", "checksum"],
          verifiedEmpty: body.verifiedEmpty === true,
          recordCount: count,
        },
      },
    };
  };

  const repairTornTail = (): StateResult<StateRepairOutcome> => {
    const result = query({ operation: "repairTornTail", shard: { root: identity.stateDirectory } });
    if (!result.ok) return result;
    const body = result.value as unknown as {
      readonly status?: string;
      readonly removedBytes?: number;
      readonly removedRecords?: number;
      readonly path?: string;
    };
    return {
      ok: true,
      value: {
        repaired: body.status === "repaired",
        report: {
          removedBytes: Number(body.removedBytes ?? 0),
          removedRecords: Number(body.removedRecords ?? 0),
          path: body.path ?? identity.stateDirectory,
        },
        evidence: evidence(pinnedSeq ?? 0),
      },
    };
  };

  const salvage = (_handle: StateFenceHandle): StateResult<StateSalvageOutcome> => {
    const result = query({ operation: "salvage", shard: { root: identity.stateDirectory } });
    if (!result.ok) return result;
    return { ok: true, value: result.value as unknown as StateSalvageOutcome };
  };

  /**
   * The read-only composed classification served by the live service (GH-518
   * API-1, DEC-02): the service runs the same base-aware verdict its apply
   * reads, so a dry run answers without a fence and writes no byte.
   */
  const salvagePreview = (): StateResult<StateSalvagePlan> => {
    const result = query({
      operation: "salvagePreview",
      shard: { root: identity.stateDirectory },
    });
    if (!result.ok) return result;
    const body = result.value as unknown as {
      readonly status?: string;
      readonly code?: string;
      readonly position?: number | null;
      readonly records?: number;
      readonly keptRecords?: number;
      readonly truncationOffset?: number;
      readonly removedBytes?: number;
      readonly removedRecords?: number;
      readonly quarantinedBytes?: number;
    };
    if (body.status === "torn") {
      const code =
        body.code !== undefined && isStateFailureCode(body.code) ? body.code : "state.store.torn";
      return {
        ok: false,
        error: failure(identity, code, {
          ...(typeof body.position === "number" ? { record: body.position } : {}),
        }),
      };
    }
    if (body.status === "no-op") {
      const records = Number(body.records ?? 0);
      recordCount = records;
      return { ok: true, value: { status: "no-op", records, evidence: evidence(records) } };
    }
    const removedBytes = Number(body.removedBytes ?? 0);
    return {
      ok: true,
      value: {
        status: "salvageable",
        position: Number(body.position ?? 0),
        keptRecords: Number(body.keptRecords ?? 0),
        truncationOffset: Number(body.truncationOffset ?? 0),
        removedBytes,
        removedRecords: Number(body.removedRecords ?? 0),
        quarantinedBytes: Number(body.quarantinedBytes ?? removedBytes),
      },
    };
  };

  /**
   * Verify the selected shards through the service (GH-487 RFIND-22): the
   * service's admin `verify` composes the group store's audit chain and the
   * change shards exactly as the offline selector does.
   */
  const verifyShards = (selector?: string): StateResult<StateShardVerifyOutcome> => {
    const chosen = selector === undefined || selector === "" ? "all" : selector;
    if (chosen !== "all" && chosen !== "group" && !isCanonicalChangeRef(chosen)) {
      return {
        ok: false,
        error: {
          kind: "state",
          code: "state.store.unknown",
          consequence: "not_landed",
          location: { path: identity.stateDirectory },
        },
      };
    }
    const result = query({
      operation: "verify",
      shard: { root: identity.stateDirectory, shard: chosen },
    });
    if (!result.ok) return result;
    const body = result.value as unknown as {
      readonly status?: string;
      readonly code?: string;
      readonly position?: number | null;
      readonly path?: string;
      readonly entries?: readonly StateShardVerifyEntry[];
      readonly records?: number;
      readonly store?: string;
      readonly closed?: boolean;
    };
    if (body.status === "torn") {
      const code =
        body.code !== undefined && isStateFailureCode(body.code) ? body.code : "state.store.torn";
      return {
        ok: false,
        error: failure(identity, code, {
          ...(typeof body.position === "number" ? { record: body.position } : {}),
        }),
      };
    }
    return {
      ok: true,
      value: {
        selector: chosen,
        entries: body.entries ?? [],
        records: Number(body.records ?? 0),
        storePath: body.store ?? identity.stateDirectory,
        ...(body.closed === undefined ? {} : { closed: body.closed }),
      },
    };
  };

  const readStoreArtifact = (
    request: StateStoreArtifactReadRequest,
  ): StateResult<StateStoreArtifact> => {
    const result = query({
      operation: "readStoreArtifact",
      artifact: { root: identity.stateDirectory, name: request.name },
      shard: rootSelector(),
    });
    if (!result.ok) return result;
    return { ok: true, value: result.value as unknown as StateStoreArtifact };
  };

  const ensureStoreArtifact = (
    request: StateStoreArtifactRequest,
  ): StateResult<StateStoreArtifact> => {
    // The service serves the read form; a first-open create is refused rather
    // than silently written by the client.
    const result = query({
      operation: "ensureStoreArtifact",
      artifact: { root: identity.stateDirectory, name: request.name },
      shard: rootSelector(),
    });
    if (!result.ok) return result;
    return { ok: true, value: result.value as unknown as StateStoreArtifact };
  };

  const port: StateServiceClient = {
    identity,
    read,
    readRecords,
    append,
    appendBatch,
    replaceDocument,
    acquireFence,
    releaseFence,
    fenceStatus,
    recoverFence,
    checkIntegrity,
    repairTornTail,
    salvage,
    salvagePreview,
    readStoreArtifact,
    ensureStoreArtifact,
    probe: status,
    foldAt,
  };
  Object.defineProperty(port, "verifyShards", {
    value: verifyShards,
    enumerable: false,
    writable: true,
    configurable: true,
  });
  return port;
};

const unavailableStore = (identity: StateStoreIdentity, detail?: string): StateStorePort => {
  const refuse = (): StateResult<never> => ({
    ok: false,
    error: failure(
      identity,
      STATE_SERVICE_UNAVAILABLE_CODE,
      detail === undefined ? {} : { path: detail },
    ),
  });
  return {
    identity,
    read: refuse,
    readRecords: refuse,
    append: refuse,
    appendBatch: refuse,
    replaceDocument: refuse,
    acquireFence: refuse,
    releaseFence: refuse,
    fenceStatus: () => ({ held: true, stale: false }),
    recoverFence: refuse,
    checkIntegrity: refuse,
    repairTornTail: refuse,
    salvage: refuse,
    salvagePreview: refuse,
    readStoreArtifact: refuse,
    ensureStoreArtifact: refuse,
  };
};

/**
 * The live-but-unreachable store: every gating write and every read is a
 * declared `state.service.unavailable` refusal. It takes no file fence and
 * writes nothing, so a live lock is never served by a second writer.
 */
export const createUnavailableStateStore = (
  identity: StateStoreIdentity,
  detail?: string,
): StateStorePort => unavailableStore(identity, detail);

/** The offline-fallback warning line, emitted once per invocation. */
const STATE_SERVICE_DISABLED_WARNING =
  "state service disabled (--no-service): using the offline file path";
const STATE_SERVICE_ABSENT_WARNING =
  "no resident state service is live: using the offline O(1) file path";

/** The composition's service/fallback decision (API-6, DEC-04). */
export type StateServiceStoreDecision =
  | { readonly kind: "service" }
  | { readonly kind: "file"; readonly warning: string }
  | { readonly kind: "unavailable"; readonly code: typeof STATE_SERVICE_UNAVAILABLE_CODE };

/**
 * Decide which store the invoking composition uses (GH-417 AC-08).
 *
 * - `--no-service` forces the file path with one warning.
 * - No live lock uses the file path with one warning.
 * - A live host service that answers for the invoking root uses the service,
 *   regardless of which canonical root started it.
 * - A live lock whose socket is unreachable (or whose holder cannot be
 *   identified) is a declared refusal; it never falls back to the file path,
 *   because no root may be served by two writers while the host service is live.
 */
export const decideStateServiceComposition = (input: {
  readonly noService: boolean;
  readonly lockLive: boolean;
  readonly reachable: boolean;
  /** The live holder's served root relative to the invoking project root. */
  readonly servedRoot?: "own" | "foreign" | "unknown";
}): StateServiceStoreDecision => {
  if (input.noService) return { kind: "file", warning: STATE_SERVICE_DISABLED_WARNING };
  if (!input.lockLive) return { kind: "file", warning: STATE_SERVICE_ABSENT_WARNING };
  if (input.servedRoot === "unknown") {
    return { kind: "unavailable", code: STATE_SERVICE_UNAVAILABLE_CODE };
  }
  if (input.reachable) return { kind: "service" };
  return { kind: "unavailable", code: STATE_SERVICE_UNAVAILABLE_CODE };
};
