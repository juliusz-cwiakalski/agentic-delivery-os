/**
 * The async outbox vocabulary (GH-490 API-1, DEC-02, DEC-09).
 *
 * One async intent is a data-only payload under the delivered `outbox.effect`
 * record kind and the `outbox.async:<REF>:<effectId>` key. The payload declares
 * its own closed state set — `queued`, `in-flight`, `applied`, `dead-lettered`
 * and `dropped` — because the delivered external-effect states answer a
 * check-before-reapply question the async consumer's idempotency key makes
 * unnecessary. A `dropped` record is the one terminal state with no effect
 * content: it carries `reason` and is not replayable.
 *
 * Runtime-neutral: constants and pure key derivations only.
 */

/** The async intent payload schema; dispatched by schema under one kind. */
export const OUTBOX_ASYNC_PAYLOAD_SCHEMA = "delivery.outbox.effect.async.v1" as const;

/** The async intent key prefix; a distinct prefix is skipped by an older binary. */
export const OUTBOX_ASYNC_KEY_PREFIX = "outbox.async:" as const;

/** The five async effect classes (DEC-08). */
export const OUTBOX_ASYNC_CLASSES = [
  "telemetry",
  "spend-row",
  "read-telemetry",
  "doc-evidence",
  "notification",
] as const;

/** The closed async state set (DEC-09). */
export const OUTBOX_ASYNC_STATES = [
  "queued",
  "in-flight",
  "applied",
  "dead-lettered",
  "dropped",
] as const;

/** The terminal states no drain retries. */
export const OUTBOX_ASYNC_TERMINAL_STATES = ["applied", "dead-lettered", "dropped"] as const;

/** The pending-intent bound per shard (DEC-05). */
export const OUTBOX_ASYNC_PENDING_BOUND = 10_000 as const;

/** At most four effects are in flight per shard (API-4). */
export const OUTBOX_ASYNC_MAX_IN_FLIGHT = 4 as const;

/** The durable attempt bound; the fifth failed attempt dead-letters (DEC-03). */
export const OUTBOX_ASYNC_MAX_ATTEMPTS = 5 as const;

/** The first retry delay; each further attempt doubles (DEC-03). */
export const OUTBOX_ASYNC_BACKOFF_START_MS = 1_000 as const;

/** The backoff cap (DEC-03). */
export const OUTBOX_ASYNC_BACKOFF_CAP_MS = 30_000 as const;

/** The terminal dropped record's declared reason (DEC-05). */
export const OUTBOX_ASYNC_DROP_REASON = "outbox-full" as const;

export type OutboxAsyncClass = (typeof OUTBOX_ASYNC_CLASSES)[number];
export type OutboxAsyncState = (typeof OUTBOX_ASYNC_STATES)[number];
export type OutboxAsyncTerminalState = (typeof OUTBOX_ASYNC_TERMINAL_STATES)[number];

/** One async intent's durable key: the ref and the effect identity. */
export const outboxAsyncRecordKey = (ref: string, effectId: string): string =>
  `${OUTBOX_ASYNC_KEY_PREFIX}${ref}:${effectId}`;

/** The canonical change ref an `outbox.async:<REF>:<effectId>` key names. */
export const asyncOutboxRefOfKey = (key: string): string | undefined => {
  if (!key.startsWith(OUTBOX_ASYNC_KEY_PREFIX)) return undefined;
  const rest = key.slice(OUTBOX_ASYNC_KEY_PREFIX.length);
  const separator = rest.indexOf(":");
  const ref = separator === -1 ? rest : rest.slice(0, separator);
  return ref.length === 0 ? undefined : ref;
};

/**
 * The class-specific idempotency key: derived exactly from the class and the
 * effect's identity, so a re-drive of one effect is one key and two effects of
 * one class never collide. Identity is the class's own content identity (the
 * target and the class identity), never a random or ambient value (API-1).
 */
export const outboxAsyncIdempotencyKey = (input: {
  readonly effectClass: OutboxAsyncClass;
  readonly identity: string;
}): string => `outbox-async:${input.effectClass}:${input.identity}`;
