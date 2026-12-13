/**
 * The resident service's outbox drainer (GH-490 API-4, DEC-03).
 *
 * One drain over one loaded shard: read the shard's async intents, fold the
 * latest transition per effect, pick the non-terminal ones that are due, and
 * apply at most four in flight through the injected idempotent consumer port.
 * Each attempt is durable before it runs — the claim is an `in-flight`
 * transition carrying the incremented attempt count — so a restart resumes the
 * epoch, and the attempt that reaches the declared bound appends one terminal
 * `dead-lettered` transition no later drain retries.
 *
 * No I/O, clock or sleep is read here: the store, the consumer, the clock, the
 * fence token and the wait are injected.
 */
import {
  OUTBOX_ASYNC_MAX_ATTEMPTS,
  OUTBOX_ASYNC_MAX_IN_FLIGHT,
  OUTBOX_EFFECT_RECORD_KIND,
  type AsyncEffectIntent,
  type StateStorePort,
  outboxAsyncRecordKey,
} from "#contracts";
import { afterAsyncApply, claimAsyncEffect, foldOutboxLag } from "../domain/outbox-async.js";

/** The idempotent consumer's bounded answer for one effect. */
export type OutboxConsumerOutcome =
  | { readonly status: "applied" | "already-applied" }
  | { readonly status: "failed"; readonly failure: string };

/** The injected consumer port: one apply per effect, idempotent by key. */
export type OutboxConsumerPort = {
  readonly apply: (intent: AsyncEffectIntent) => Promise<OutboxConsumerOutcome>;
};

/** The bounded shard surface the drainer reads and appends through. */
export type OutboxShardPort = {
  readonly records: () => readonly { readonly kind: string; readonly payload: unknown }[];
  readonly append: (intent: AsyncEffectIntent) => boolean;
};

export type OutboxDrainInput = {
  readonly shard: OutboxShardPort;
  /** The shard the drain serves: `group` or a canonical change ref. */
  readonly shardKey: string;
  readonly consumer: OutboxConsumerPort;
  readonly nowMs: () => number;
  readonly newFenceToken: () => string;
  readonly wait?: (milliseconds: number) => Promise<void>;
  /** At most this many effects are claimed in one drain. */
  readonly maxInFlight?: number;
};

export type OutboxDrainResult = {
  readonly shard: string;
  readonly applied: number;
  readonly failed: number;
  readonly deadLettered: number;
  readonly skipped: number;
};

/** The durable intents the shard currently holds, one per effect id. */
export const intentsOfShard = (
  shard: OutboxShardPort,
): readonly AsyncEffectIntent[] => {
  const latest = new Map<string, AsyncEffectIntent>();
  for (const record of shard.records()) {
    if (record.kind !== OUTBOX_EFFECT_RECORD_KIND) continue;
    const payload = record.payload as Partial<AsyncEffectIntent>;
    if (typeof payload.effectId !== "string" || typeof payload.state !== "string") continue;
    latest.set(payload.effectId, payload as AsyncEffectIntent);
  }
  return [...latest.values()];
};

/**
 * One bounded drain over one shard. Returns what it applied, failed,
 * dead-lettered and skipped (not due or already terminal).
 */
export const drainOutboxOnce = async (input: OutboxDrainInput): Promise<OutboxDrainResult> => {
  const now = input.nowMs();
  const all = intentsOfShard(input.shard);
  const due = all.filter(
    (intent) =>
      (intent.state === "queued" || intent.state === "in-flight") &&
      (intent.nextAttemptAtMs === undefined || intent.nextAttemptAtMs <= now),
  );
  const claimedIntents = due.slice(0, input.maxInFlight ?? OUTBOX_ASYNC_MAX_IN_FLIGHT);
  let applied = 0;
  let failed = 0;
  let deadLettered = 0;
  for (const queued of claimedIntents) {
    const claimed = claimAsyncEffect(queued);
    if (!input.shard.append(claimed)) {
      failed += 1;
      continue;
    }
    let outcome: OutboxConsumerOutcome;
    try {
      outcome = await input.consumer.apply(claimed);
    } catch (thrown) {
      outcome = {
        status: "failed",
        failure: thrown instanceof Error ? thrown.message : String(thrown),
      };
    }
    const transitioned =
      outcome.status === "failed"
        ? afterAsyncApply(claimed, { status: "failed", failure: outcome.failure }, input.nowMs())
        : afterAsyncApply(claimed, { status: "applied" }, input.nowMs());
    if (!input.shard.append(transitioned)) {
      failed += 1;
      continue;
    }
    if (transitioned.state === "applied") applied += 1;
    else if (transitioned.state === "dead-lettered") deadLettered += 1;
    else failed += 1;
    if (
      transitioned.state === "queued" &&
      transitioned.nextAttemptAtMs !== undefined &&
      input.wait !== undefined
    ) {
      await input.wait(Math.max(0, transitioned.nextAttemptAtMs - input.nowMs()));
    }
  }
  return {
    shard: input.shardKey,
    applied,
    failed,
    deadLettered,
    skipped: all.length - claimedIntents.length,
  };
};

/** The drainer over one offline store shard, under the store's own fence. */
export const storeShardPort = (
  store: StateStorePort,
  shardKey: string,
  newFenceToken: () => string,
): OutboxShardPort => ({
  records: () => {
    const read = store.readRecords(shardKey === "group" ? "outbox." : `outbox.async:${shardKey}:`);
    if (!read.ok) return [];
    return read.value.records
      .filter((record) => {
        const payload = record.payload as Partial<AsyncEffectIntent>;
        return shardKey === "group" ? payload.ref === "" : payload.ref === shardKey;
      })
      .map((record) => ({ kind: record.kind, payload: record.payload }));
  },
  append: (intent) => {
    const acquired = store.acquireFence(
      newFenceToken(),
      shardKey === "group" ? undefined : shardKey,
    );
    if (!acquired.ok) return false;
    const handle = acquired.value.handle;
    const appended = store.append(handle, {
      kind: OUTBOX_EFFECT_RECORD_KIND,
      recordKey: outboxAsyncRecordKey(intent.ref, intent.effectId),
      payload: intent as never,
      ...(shardKey === "group" ? {} : { workItemRef: shardKey }),
    });
    store.releaseFence(handle);
    return appended.ok;
  },
});

/** The lag one shard reports, folded from its durable intents. */
export const outboxLagOfShard = (shard: OutboxShardPort, nowMs?: number) =>
  foldOutboxLag(intentsOfShard(shard), nowMs);

/** The declared attempt bound, re-exported for the composition and the tests. */
export const OUTBOX_DECLARED_ATTEMPT_BOUND = OUTBOX_ASYNC_MAX_ATTEMPTS;

/** One shard's running drain: stop it and wait for the pass in flight. */
export type OutboxDrainLoop = {
  readonly stop: () => void;
  readonly whenIdle: () => Promise<void>;
};

/**
 * The long-lived drain of one loaded shard (GH-490 API-4, DEC-03): passes
 * spaced by `idleMs`, each pass bounded to four in flight, with the durable
 * backoff and dead-letter the pure table declares. An intent enqueued later
 * drains on the next pass; `stop` ends the loop and the service waits for the
 * pass in flight before it exits.
 */
export const startOutboxDrain = (
  input: OutboxDrainInput & { readonly idleMs?: number },
): OutboxDrainLoop => {
  const idle = input.idleMs ?? 250;
  let running = true;
  let inFlight: Promise<unknown> = Promise.resolve();
  const pass = async (): Promise<void> => {
    while (running) {
      try {
        await drainOutboxOnce(input);
      } catch {
        // A failed pass is retried on the next idle tick; nothing is lost.
      }
      if (!running) return;
      if (input.wait !== undefined) await input.wait(idle);
      else await new Promise<void>((resolve) => setTimeout(resolve, idle));
    }
  };
  inFlight = pass();
  return {
    stop: () => {
      running = false;
    },
    whenIdle: async () => {
      await inFlight.catch(() => undefined);
    },
  };
};
