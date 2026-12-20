/**
 * The co-built enqueue seam (GH-490 API-3, DEC-01, DEC-04, DEC-05).
 *
 * One sync state record and the async intents it produces are built before the
 * append and handed to one batch. With a live service the batch is one
 * positioned write and one fsync with the sync record first, so both land or
 * neither does; with no live service the intents are appended first and the
 * sync record after — TDR-0090 D6's offline outbox — so a crash before the
 * intent leaves no durable command and a crash after it leaves the intent to
 * replay. At the pending bound one terminal dropped record per omitted effect
 * takes the intent's position, and the sync record is never refused, delayed or
 * dropped.
 */
import {
  type AsyncEffectIntent,
  type HarnessCaptureOutcomeRecord,
  type HarnessTelemetryRecord,
  OUTBOX_ASYNC_PAYLOAD_SCHEMA,
  OUTBOX_EFFECT_RECORD_KIND,
  type OutboxAsyncClass,
  outboxAsyncIdempotencyKey,
  outboxAsyncRecordKey,
  type ReadTelemetryRecord,
  SPEND_CHANGE_SCHEMA_ID,
  type StateAppendRequest,
  type StateFenceHandle,
  type StateJsonValue,
  type StateStorePort,
} from "#contracts";
import {
  decideOutboxEnqueue,
  droppedAsyncIntent,
  foldOutboxLag,
  isAsyncEffectIntent,
} from "../domain/outbox-async.js";

/** The additive result member: what committed and what queued or dropped. */
export type OutboxSeamResult =
  | {
      readonly ok: true;
      readonly committed: readonly string[];
      readonly queued: readonly string[];
      readonly dropped: readonly string[];
    }
  | { readonly ok: false; readonly code: string; readonly path: string };

export type AppendWithEffectsInput = {
  readonly store: StateStorePort;
  readonly fenceToken: string;
  /** The canonical change ref whose shard fence the batch takes. */
  readonly workItemRef: string;
  /** The one sync record the command owes; it is never dropped. */
  readonly sync: StateAppendRequest;
  /** The async intents, in their declared positions. */
  readonly intents: readonly AsyncEffectIntent[];
  /**
   * True when the store is a live resident service (one batch, the sync record
   * first). False is the offline file path (the intent first, the sync record
   * after). Injected by the composition, never sniffed by the seam.
   */
  readonly liveService: boolean;
  /**
   * The fence the caller already holds. The closeout producer acquires its
   * fence for the whole apply transaction and appends under it, so the seam
   * joins that transaction instead of taking a second fence (GH-490 PH-05).
   */
  readonly handle?: StateFenceHandle;
};

const appendRequests = (
  store: StateStorePort,
  handle: Parameters<StateStorePort["append"]>[0],
  requests: readonly StateAppendRequest[],
): { readonly ok: true } | { readonly ok: false; readonly code: string; readonly path: string } => {
  const batch = store.appendBatch;
  if (batch !== undefined) {
    const appended = batch.call(store, handle, requests);
    return appended.ok
      ? { ok: true }
      : { ok: false, code: appended.error.code, path: appended.error.location.path };
  }
  for (const request of requests) {
    const appended = store.append(handle, request);
    if (!appended.ok) {
      return { ok: false, code: appended.error.code, path: appended.error.location.path };
    }
  }
  return { ok: true };
};

/**
 * The intents already durable in the shard the fence names, folded. With
 * `recentOnly` the read is the bounded ledger tail (GH-543 RFIND-17); a store
 * without the additive recent reader falls back to the prefix read.
 */
export const readShardIntents = (
  store: StateStorePort,
  options?: { readonly recentOnly?: boolean; readonly prefix?: string },
): readonly AsyncEffectIntent[] => {
  const prefix = options?.prefix ?? "outbox.async:";
  const recent = store.readRecentRecords;
  const read =
    options?.recentOnly === true && recent !== undefined
      ? recent.call(store, prefix)
      : store.readRecords(prefix);
  if (!read.ok) return [];
  const intents: AsyncEffectIntent[] = [];
  for (const record of read.value.records) {
    if (record.kind !== OUTBOX_EFFECT_RECORD_KIND) continue;
    if (!isAsyncEffectIntent(record.payload)) continue;
    intents.push(record.payload);
  }
  return intents;
};

/**
 * The offline outbox append (TDR-0090 D6): the intents are written first, under
 * their own fence, before the sync record. A crash after this append leaves the
 * intent durable and the sync record absent, which the next service drains and
 * the retried command re-lands.
 */
export const appendEffectsOnly = (input: {
  readonly store: StateStorePort;
  readonly fenceToken: string;
  readonly workItemRef: string;
  readonly intents: readonly AsyncEffectIntent[];
}): OutboxSeamResult => {
  const acquired = input.store.acquireFence(input.fenceToken, input.workItemRef);
  if (!acquired.ok) {
    return { ok: false, code: acquired.error.code, path: acquired.error.location.path };
  }
  const handle = acquired.value.handle;
  const intentRef = input.intents[0]?.ref ?? input.workItemRef;
  const pending = foldOutboxLag(
    readShardIntents(input.store, { recentOnly: true, prefix: `outbox.async:${intentRef}:` }),
  ).pending;
  const decision = decideOutboxEnqueue({ pending, intents: input.intents });
  const accepted = new Set(decision.accepted.map((intent) => intent.effectId));
  const requests: StateAppendRequest[] = input.intents.map((intent) => {
    const record = accepted.has(intent.effectId) ? intent : droppedAsyncIntent(intent);
    return {
      kind: OUTBOX_EFFECT_RECORD_KIND,
      recordKey: outboxAsyncRecordKey(record.ref, record.effectId),
      payload: record as unknown as StateAppendRequest["payload"],
      workItemRef: record.ref,
    };
  });
  const appended = appendRequests(input.store, handle, requests);
  input.store.releaseFence(handle);
  if (!appended.ok) return appended;
  return {
    ok: true,
    committed: [],
    queued: decision.accepted.map((intent) => intent.effectId),
    dropped: decision.dropped.map((intent) => intent.effectId),
  };
};

/**
 * Append one sync record and its async intents under one fence. The seam never
 * refuses the sync record: a full outbox replaces each omitted intent with one
 * terminal dropped record and the sync record still lands.
 */
export const appendWithEffects = (input: AppendWithEffectsInput): OutboxSeamResult => {
  let handle: StateFenceHandle;
  if (input.handle === undefined) {
    const acquired = input.store.acquireFence(input.fenceToken, input.workItemRef);
    if (!acquired.ok) {
      return {
        ok: false,
        code: acquired.error.code,
        path: acquired.error.location.path,
      };
    }
    handle = acquired.value.handle;
  } else {
    handle = input.handle;
  }
  const release = (): void => {
    if (input.handle === undefined) input.store.releaseFence(handle);
  };
  const existing = readShardIntents(input.store);
  const pending = foldOutboxLag(existing).pending;
  const decision = decideOutboxEnqueue({ pending, intents: input.intents });
  const accepted = new Set(decision.accepted.map((intent) => intent.effectId));
  const effectRequests: StateAppendRequest[] = [];
  // One record per effect in its own position: an accepted intent keeps its
  // state, an omitted effect is one terminal dropped record at that position.
  for (const intent of input.intents) {
    const record = accepted.has(intent.effectId) ? intent : droppedAsyncIntent(intent);
    effectRequests.push({
      kind: OUTBOX_EFFECT_RECORD_KIND,
      recordKey: outboxAsyncRecordKey(record.ref, record.effectId),
      payload: record as unknown as StateAppendRequest["payload"],
      workItemRef: record.ref,
    });
  }
  const requests = input.liveService
    ? [input.sync, ...effectRequests]
    : [...effectRequests, input.sync];
  const appended = appendRequests(input.store, handle, requests);
  release();
  if (!appended.ok) return appended;
  return {
    ok: true,
    committed: [input.sync.recordKey],
    queued: decision.accepted.map((intent) => intent.effectId),
    dropped: decision.dropped.map((intent) => intent.effectId),
  };
};

/**
 * The closeout composition's co-built append (GH-490 API-3): the closeout
 * record is the sync member and its spend-row evidence is the async intent.
 * Same ordering and same bound as the phase completion.
 */
export const appendCloseoutWithEffects = (input: AppendWithEffectsInput): OutboxSeamResult =>
  appendWithEffects(input);

/** The declared shape of one async intent built from its class and identity. */
export type AsyncIntentShape = {
  readonly effectClass: OutboxAsyncClass;
  readonly effectId: string;
  readonly ref: string;
  readonly target: string;
  readonly identity: string;
  readonly recordedAt: string;
  /** The class's own bounded content; never a transcript, body or bytes. */
  readonly content?: Readonly<Record<string, unknown>>;
};

/**
 * The one builder every async producer uses (GH-490 DEC-08): the schema, the
 * closed class and the class-derived idempotency key are derived here, so no
 * producer can write a key that a re-drive collides with or a schema older
 * binaries cannot dispatch.
 */
export const asyncIntentOf = (input: AsyncIntentShape): AsyncEffectIntent => ({
  schema: OUTBOX_ASYNC_PAYLOAD_SCHEMA,
  effectId: input.effectId,
  class: input.effectClass,
  ref: input.ref,
  target: input.target,
  state: "queued",
  attempts: 0,
  idempotencyKey: outboxAsyncIdempotencyKey({
    effectClass: input.effectClass,
    identity: input.identity,
  }),
  ...(input.content === undefined
    ? {}
    : { content: input.content as Readonly<Record<string, StateJsonValue>> }),
  recordedAt: input.recordedAt,
});

/** One harness `session` family intent; the bounded per-session row only. */
export const harnessTelemetryAsyncIntent = (record: HarnessTelemetryRecord): AsyncEffectIntent =>
  asyncIntentOf({
    effectClass: "telemetry",
    effectId: `harness.telemetry:${record.runId}:${record.sessionId}`,
    ref: record.workItemRef,
    target: `harness.telemetry:${record.workItemRef}`,
    identity: `harness.telemetry:${record.workItemRef}:${record.runId}:${record.sessionId}`,
    recordedAt: record.capturedAt,
    // The delivered session row is the class's own bounded content, so the
    // drainer's consumer writes exactly the row the delivered capture wrote.
    content: record as unknown as Record<string, unknown>,
  });

/** One harness `capture` family intent; the capture outcome row only. */
export const harnessCaptureOutcomeAsyncIntent = (
  record: HarnessCaptureOutcomeRecord,
): AsyncEffectIntent =>
  asyncIntentOf({
    effectClass: "telemetry",
    effectId: `harness.capture:${record.runId}`,
    ref: record.workItemRef,
    target: `harness.telemetry.capture:${record.workItemRef}`,
    identity: `harness.capture:${record.workItemRef}:${record.runId}`,
    recordedAt: record.capturedAt,
    content: record as unknown as Record<string, unknown>,
  });

/** One read-telemetry intent (a context bundle or a section fetch). */
export const readTelemetryAsyncIntent = (
  record: ReadTelemetryRecord,
  ref: string,
): AsyncEffectIntent =>
  asyncIntentOf({
    effectClass: "read-telemetry",
    effectId: `read.telemetry:${record.kind}:${record.occurredAt}`,
    ref,
    target: `read.telemetry:${ref}`,
    identity: `read.telemetry:${ref}:${record.kind}:${record.role}:${record.occurredAt}`,
    recordedAt: record.occurredAt,
    content: {
      schemaVersion: record.schemaVersion,
      kind: record.kind,
      role: record.role,
      occurredAt: record.occurredAt,
      ...(record.phase === undefined ? {} : { phase: record.phase }),
      ...(record.section === undefined ? {} : { section: record.section }),
    },
  });

/**
 * The closeout cost-row intent (GH-490 DEC-07): one `spend-row` effect per
 * change, named by its ref, whose bounded content is the projection identity
 * and never a cost figure the join has not produced yet.
 */
export const closeoutSpendRowAsyncIntent = (input: {
  readonly ref: string;
  readonly recordedAt: string;
}): AsyncEffectIntent =>
  asyncIntentOf({
    effectClass: "spend-row",
    effectId: `closeout.spend:${input.ref}`,
    ref: input.ref,
    target: `closeout.spend:${input.ref}`,
    identity: `closeout.spend:${input.ref}`,
    recordedAt: input.recordedAt,
    content: { schemaId: SPEND_CHANGE_SCHEMA_ID, ref: input.ref },
  });
