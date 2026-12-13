/**
 * The pure async-outbox decisions (GH-490 API-1..API-5, DEC-03, DEC-05,
 * DEC-09).
 *
 * One transition table, one idempotency-key derivation, one lag fold and one
 * backpressure decision. No I/O, no clock and no ambient value: every function
 * is a pure function of its arguments.
 */
import {
  OUTBOX_ASYNC_BACKOFF_CAP_MS,
  OUTBOX_ASYNC_BACKOFF_START_MS,
  OUTBOX_ASYNC_CLASSES,
  OUTBOX_ASYNC_DROP_REASON,
  OUTBOX_ASYNC_MAX_ATTEMPTS,
  OUTBOX_ASYNC_PAYLOAD_SCHEMA,
  OUTBOX_ASYNC_PENDING_BOUND,
  OUTBOX_ASYNC_STATES,
  OUTBOX_ASYNC_TERMINAL_STATES,
  type AsyncEffectIntent,
  type OutboxAsyncClass,
  type OutboxAsyncState,
  type StateJsonValue,
  outboxAsyncIdempotencyKey,
} from "#contracts";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** True only for a payload carrying the async schema, class and state. */
export const isAsyncEffectIntent = (value: unknown): value is AsyncEffectIntent =>
  isRecord(value) &&
  value.schema === OUTBOX_ASYNC_PAYLOAD_SCHEMA &&
  typeof value.effectId === "string" &&
  typeof value.ref === "string" &&
  typeof value.target === "string" &&
  typeof value.idempotencyKey === "string" &&
  typeof value.attempts === "number" &&
  (OUTBOX_ASYNC_CLASSES as readonly string[]).includes(String(value.class)) &&
  (OUTBOX_ASYNC_STATES as readonly string[]).includes(String(value.state));

/** The class-specific idempotency key of one effect. */
export const asyncEffectIdempotencyKey = (
  effectClass: OutboxAsyncClass,
  identity: string,
): string => outboxAsyncIdempotencyKey({ effectClass, identity });

/** True when the state is terminal and no drain retries it. */
export const isTerminalAsyncState = (state: OutboxAsyncState): boolean =>
  (OUTBOX_ASYNC_TERMINAL_STATES as readonly string[]).includes(state);

/** The declared retry delay for one failed attempt: 1s doubling to a 30s cap. */
export const asyncAttemptBackoffMs = (attempt: number): number => {
  if (attempt < 1) return 0;
  const doubled = OUTBOX_ASYNC_BACKOFF_START_MS * 2 ** (attempt - 1);
  return Math.min(doubled, OUTBOX_ASYNC_BACKOFF_CAP_MS);
};

/** The drain claim of one queued intent: in-flight with the durable count. */
export const claimAsyncEffect = (intent: AsyncEffectIntent): AsyncEffectIntent => ({
  ...intent,
  state: "in-flight",
  attempts: intent.attempts + 1,
});

export type AsyncApplyOutcome =
  | { readonly status: "applied" }
  | { readonly status: "failed"; readonly failure: string };

/**
 * The pure transition after one apply. Applied is terminal; a failure below the
 * durable bound requeues with the failure and its next attempt time; the
 * attempt that reaches the bound appends one terminal dead-lettered transition
 * and no later drain retries it.
 */
export const afterAsyncApply = (
  intent: AsyncEffectIntent,
  outcome: AsyncApplyOutcome,
  nowMs: number,
): AsyncEffectIntent => {
  if (outcome.status === "applied") return { ...intent, state: "applied" };
  if (intent.attempts >= OUTBOX_ASYNC_MAX_ATTEMPTS) {
    return { ...intent, state: "dead-lettered", lastFailure: outcome.failure };
  }
  return {
    ...intent,
    state: "queued",
    lastFailure: outcome.failure,
    nextAttemptAtMs: nowMs + asyncAttemptBackoffMs(intent.attempts),
  };
};

/** The operator replay of a dead-lettered effect: a fresh attempt epoch. */
export const replayAsyncEffect = (intent: AsyncEffectIntent): AsyncEffectIntent => ({
  ...intent,
  state: "queued",
  attempts: 0,
  replayEpoch: (intent.replayEpoch ?? 0) + 1,
});

export type OutboxLag = {
  readonly pending: number;
  readonly inFlight: number;
  readonly applied: number;
  readonly deadLettered: number;
  readonly dropped: number;
  readonly oldestAgeMs?: number;
};

/**
 * One fold over one shard's intents: the latest transition per effect id wins.
 * Pending counts `queued` and `in-flight`; the oldest pending age is taken from
 * the durable recorded time when it is present.
 */
export const foldOutboxLag = (
  intents: readonly AsyncEffectIntent[],
  nowMs?: number,
): OutboxLag => {
  const latest = new Map<string, AsyncEffectIntent>();
  for (const intent of intents) latest.set(intent.effectId, intent);
  let pending = 0;
  let inFlight = 0;
  let applied = 0;
  let deadLettered = 0;
  let dropped = 0;
  let oldest: number | undefined;
  for (const intent of latest.values()) {
    if (intent.state === "queued") pending += 1;
    else if (intent.state === "in-flight") {
      pending += 1;
      inFlight += 1;
    } else if (intent.state === "applied") applied += 1;
    else if (intent.state === "dead-lettered") deadLettered += 1;
    else if (intent.state === "dropped") dropped += 1;
    const recorded = intent.recordedAt === undefined ? undefined : Date.parse(intent.recordedAt);
    if (
      (intent.state === "queued" || intent.state === "in-flight") &&
      recorded !== undefined &&
      !Number.isNaN(recorded) &&
      (oldest === undefined || recorded < oldest)
    ) {
      oldest = recorded;
    }
  }
  return {
    pending,
    inFlight,
    applied,
    deadLettered,
    dropped,
    ...(oldest === undefined || nowMs === undefined
      ? {}
      : { oldestAgeMs: Math.max(0, nowMs - oldest) }),
  };
};

/** The terminal dropped record for one omitted effect: reason only, no content. */
export const droppedAsyncIntent = (intent: AsyncEffectIntent): AsyncEffectIntent => ({
  effectId: intent.effectId,
  schema: intent.schema,
  class: intent.class,
  ref: intent.ref,
  target: intent.target,
  state: "dropped",
  attempts: 0,
  idempotencyKey: intent.idempotencyKey,
  reason: OUTBOX_ASYNC_DROP_REASON,
});

export type OutboxEnqueueDecision = {
  readonly accepted: readonly AsyncEffectIntent[];
  readonly dropped: readonly AsyncEffectIntent[];
};

/**
 * The backpressure decision at the declared pending bound: the sync record
 * always lands, the intents up to the bound are accepted, and every omitted
 * effect becomes one terminal dropped record in its own position. The decision
 * never waits for capacity (DEC-05).
 */
export const decideOutboxEnqueue = (input: {
  readonly pending: number;
  readonly intents: readonly AsyncEffectIntent[];
}): OutboxEnqueueDecision => {
  const room = Math.max(0, OUTBOX_ASYNC_PENDING_BOUND - input.pending);
  return {
    accepted: input.intents.slice(0, room),
    dropped: input.intents.slice(room).map(droppedAsyncIntent),
  };
};

/** True when an async-only producer must be refused `state.outbox.full`. */
export const isAsyncOutboxFull = (pending: number): boolean =>
  pending >= OUTBOX_ASYNC_PENDING_BOUND;

/**
 * The commit-telemetry async intent of one atomic phase completion (GH-490
 * DEC-08, AC-16): class `telemetry`, the change's own target, and only the
 * bounded telemetry row as content. The effect identity is the phase's
 * transition, so a re-driven completion emits one intent and never a second.
 */
export const telemetryAsyncIntent = (input: {
  readonly ref: string;
  readonly phaseId: string;
  readonly commitSha: string;
  readonly transitionId?: string;
  readonly recordedAt: string;
  readonly content: Readonly<Record<string, unknown>>;
}): AsyncEffectIntent => {
  const identity = `commit.telemetry:${input.ref}:${input.phaseId}:${input.transitionId ?? input.commitSha}`;
  return {
    schema: OUTBOX_ASYNC_PAYLOAD_SCHEMA,
    effectId: `${input.phaseId}:${input.transitionId ?? input.commitSha}`,
    class: "telemetry",
    ref: input.ref,
    target: `commit.telemetry:${input.ref}`,
    state: "queued",
    attempts: 0,
    idempotencyKey: outboxAsyncIdempotencyKey({ effectClass: "telemetry", identity }),
    content: input.content as Readonly<Record<string, StateJsonValue>>,
    recordedAt: input.recordedAt,
  };
};
