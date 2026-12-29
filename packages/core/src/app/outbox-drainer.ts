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
  type AsyncEffectIntent,
  COMMAND_RECEIPT_PAYLOAD_SCHEMA,
  type CommandReceiptRecord,
  COMMIT_TELEMETRY_RECORD_KEY_PREFIX,
  COMMIT_TELEMETRY_RECORD_KIND,
  COMMIT_TELEMETRY_SCHEMA_ID,
  HARNESS_TELEMETRY_CAPTURE_KEY_PREFIX,
  HARNESS_TELEMETRY_CAPTURE_SCHEMA_ID,
  HARNESS_TELEMETRY_RECORD_KEY_PREFIX,
  HARNESS_TELEMETRY_RECORD_KIND,
  HARNESS_TELEMETRY_SCHEMA_ID,
  OUTBOX_ASYNC_MAX_ATTEMPTS,
  OUTBOX_ASYNC_MAX_IN_FLIGHT,
  OUTBOX_EFFECT_RECORD_KIND,
  type EffectEvidence,
  outboxAsyncRecordKey,
  READ_TELEMETRY_SCHEMA_ID,
  type ReadTelemetryRecord,
  type StateJsonValue,
  type StateStorePort,
} from "#contracts";
import { afterAsyncApply, claimAsyncEffect, foldOutboxLag } from "../domain/outbox-async.js";
import { appendCommandReceipt } from "./effects.js";

/** The idempotent consumer's bounded answer for one effect. */
export type OutboxConsumerOutcome =
  | {
      readonly status: "applied" | "already-applied";
      /** GH-417: bounded provider evidence for the terminal receipt. */
      readonly evidence?: readonly EffectEvidence[];
    }
  | {
      readonly status: "failed";
      readonly failure: string;
      /** GH-417: bounded provider evidence for the terminal receipt. */
      readonly evidence?: readonly EffectEvidence[];
    };

/** The injected consumer port: one apply per effect, idempotent by key. */
export type OutboxConsumerPort = {
  readonly apply: (intent: AsyncEffectIntent) => Promise<OutboxConsumerOutcome>;
};

/** The bounded shard surface the drainer reads and appends through. */
export type OutboxShardPort = {
  readonly records: () => readonly { readonly kind: string; readonly payload: unknown }[];
  readonly append: (intent: AsyncEffectIntent) => boolean;
  /**
   * GH-417: append one terminal applied/failed CommandReceiptRecord carrying
   * provider evidence, releasing any linked external-operation lease capacity.
   */
  readonly recordReceipt?: (receipt: CommandReceiptRecord) => boolean;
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
export const intentsOfShard = (shard: OutboxShardPort): readonly AsyncEffectIntent[] => {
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
    // GH-417 DEC-06: a terminal applied/failed consumer outcome carrying
    // non-empty provider evidence records a CommandReceiptRecord so the effect
    // owner releases any external-operation lease linked by effectId.
    const providerEvidence = outcome.evidence ?? [];
    if (
      (outcome.status === "applied" || outcome.status === "failed") &&
      providerEvidence.length > 0 &&
      input.shard.recordReceipt !== undefined
    ) {
      input.shard.recordReceipt({
        schema: COMMAND_RECEIPT_PAYLOAD_SCHEMA,
        effectId: claimed.effectId,
        attempt: claimed.attempts,
        queryVerdict: "found",
        status: outcome.status,
        evidence: providerEvidence,
        recordedAt: new Date(now).toISOString(),
      });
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
  recordReceipt: (receipt) =>
    appendCommandReceipt(store, newFenceToken(), receipt).ok,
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
  input: OutboxDrainInput & {
    readonly idleMs?: number;
    /** The wait between passes, injected by the service edge (no ambient timer). */
    readonly wait: (milliseconds: number) => Promise<void>;
  },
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
      await input.wait(idle);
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

/* ------------------- the concrete idempotent consumer --------------------- */

/** One delivered row an applied effect writes to the served shard. */
export type OutboxApplyRequest = {
  readonly kind: string;
  readonly recordKey: string;
  readonly payload: unknown;
  readonly workItemRef?: string;
};

/** The loaded shard surface the consumer reads and writes through. */
export type OutboxApplyPorts = {
  readonly append: (request: OutboxApplyRequest) => boolean;
  readonly records: (
    keyPrefix: string,
  ) => readonly { readonly key: string; readonly kind: string; readonly payload: unknown }[];
  /**
   * The host-local read-telemetry append. Absent composes the declared no-op:
   * the read record stays the command's own host-local write.
   */
  readonly readTelemetry?: (record: ReadTelemetryRecord, ref: string) => boolean;
};

const contentOf = (intent: AsyncEffectIntent): Readonly<Record<string, StateJsonValue>> =>
  intent.content ?? {};

const stringField = (
  content: Readonly<Record<string, StateJsonValue>>,
  name: string,
): string | undefined => {
  const value = content[name];
  return typeof value === "string" && value.length > 0 ? value : undefined;
};

const payloadField = (payload: unknown, name: string): unknown =>
  typeof payload === "object" && payload !== null && !Array.isArray(payload)
    ? (payload as Record<string, unknown>)[name]
    : undefined;

/**
 * The concrete, idempotent apply of the async classes (GH-490 API-4, DEC-08):
 *
 * - `telemetry` writes the delivered `commit.telemetry` row from its intent
 *   content, the `harness.telemetry` session row or the capture-outcome row;
 * - `read-telemetry` appends the host-local read record;
 * - `spend-row` is applied as the attribution evidence the closeout
 *   measurement writes (the closeout command owns the cost-row log);
 * - `doc-evidence` and `notification` declare no producer in this change and
 *   are applied as the declared no-ops the apply port exercises.
 *
 * Every apply is keyed by the effect's own delivered identity: a row already
 * durable at the effect's key (or the same transition/session/run) is
 * `already-applied`, so a re-drive after a crash appends nothing twice.
 */
export const createOutboxConsumer = (ports: OutboxApplyPorts): OutboxConsumerPort => ({
  apply: async (intent) => {
    const classOf = intent.class;
    if (classOf === "doc-evidence" || classOf === "notification") {
      // Declared no-producer classes: no delivered row exists in this change.
      return { status: "applied" };
    }
    if (classOf === "spend-row") {
      // The closeout measurement log owns the delivered cost row; the intent
      // is the attribution evidence the join reads and never a second row.
      return { status: "applied" };
    }
    if (classOf === "read-telemetry") {
      const read = ports.readTelemetry;
      if (read === undefined) return { status: "applied" };
      const content = contentOf(intent);
      const occurredAt = stringField(content, "occurredAt") ?? intent.recordedAt;
      const kind = stringField(content, "kind");
      const role = stringField(content, "role");
      if (occurredAt === undefined || kind === undefined || role === undefined) {
        return { status: "failed", failure: "read-telemetry intent lacks its identity" };
      }
      const record = {
        schemaVersion: READ_TELEMETRY_SCHEMA_ID,
        kind,
        role,
        occurredAt,
        ...(stringField(content, "phase") === undefined
          ? {}
          : { phase: stringField(content, "phase") }),
        ...(stringField(content, "section") === undefined
          ? {}
          : { section: stringField(content, "section") }),
      } as ReadTelemetryRecord;
      return read(record, intent.ref) ? { status: "applied" } : { status: "already-applied" };
    }
    const content = contentOf(intent);
    const schema = stringField(content, "schemaId");
    if (schema === COMMIT_TELEMETRY_SCHEMA_ID) {
      const key = `${COMMIT_TELEMETRY_RECORD_KEY_PREFIX}${intent.ref}`;
      const transitionId = stringField(content, "transitionId");
      const commitSha = stringField(content, "commitSha");
      const exists = ports
        .records(COMMIT_TELEMETRY_RECORD_KEY_PREFIX)
        .some(
          (row) =>
            row.key === key &&
            row.kind === COMMIT_TELEMETRY_RECORD_KIND &&
            (transitionId !== undefined
              ? payloadField(row.payload, "transitionId") === transitionId
              : payloadField(row.payload, "commitSha") === commitSha),
        );
      if (exists) return { status: "already-applied" };
      const appended = ports.append({
        kind: COMMIT_TELEMETRY_RECORD_KIND,
        recordKey: key,
        payload: content,
        workItemRef: intent.ref,
      });
      return appended
        ? { status: "applied" }
        : { status: "failed", failure: "commit.telemetry append refused" };
    }
    if (schema === HARNESS_TELEMETRY_SCHEMA_ID) {
      const key = `${HARNESS_TELEMETRY_RECORD_KEY_PREFIX}${intent.ref}`;
      const runId = stringField(content, "runId");
      const sessionId = stringField(content, "sessionId");
      const exists = ports
        .records(HARNESS_TELEMETRY_RECORD_KEY_PREFIX)
        .some(
          (row) =>
            row.key === key &&
            row.kind === HARNESS_TELEMETRY_RECORD_KIND &&
            payloadField(row.payload, "runId") === runId &&
            payloadField(row.payload, "sessionId") === sessionId,
        );
      if (exists) return { status: "already-applied" };
      const appended = ports.append({
        kind: HARNESS_TELEMETRY_RECORD_KIND,
        recordKey: key,
        payload: content,
        workItemRef: intent.ref,
      });
      return appended
        ? { status: "applied" }
        : { status: "failed", failure: "harness.telemetry append refused" };
    }
    if (schema === HARNESS_TELEMETRY_CAPTURE_SCHEMA_ID) {
      const runId = stringField(content, "runId") ?? "";
      const key = `${HARNESS_TELEMETRY_CAPTURE_KEY_PREFIX}${intent.ref}:${runId}`;
      const exists = ports
        .records(HARNESS_TELEMETRY_CAPTURE_KEY_PREFIX)
        .some((row) => row.key === key && row.kind === HARNESS_TELEMETRY_RECORD_KIND);
      if (exists) return { status: "already-applied" };
      const appended = ports.append({
        kind: HARNESS_TELEMETRY_RECORD_KIND,
        recordKey: key,
        payload: content,
        workItemRef: intent.ref,
      });
      return appended
        ? { status: "applied" }
        : { status: "failed", failure: "harness capture outcome append refused" };
    }
    return { status: "failed", failure: "telemetry intent carries no delivered schema" };
  },
});
