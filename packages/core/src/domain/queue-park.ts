/**
 * Park evaluation policy (GH-237 F-8, DM-5, DM-6, DM-14, C-3, C-7,
 * AC-F8-1, AC-F8-2, NFR-5).
 *
 * Two distinct closed sets are never conflated: the condition-type set a pass
 * re-evaluates (`provider-window`, `provider-quota`, `preemption`) and the cause
 * set explaining why the lease was released (`provider-window`,
 * `provider-quota`, `preempted-for-close-item`), with the declared one-to-one
 * pairing. A window clears at its absolute expiry; quota clears when the
 * provider is observed available; preemption clears when the preempting lease is
 * released and the entry is ready again. A durable `clear-observed` marker is
 * re-evaluated immediately: a clear condition is resumable on the next mutating
 * pass, while a not-clear condition is the stuck class; reads never append.
 */

import {
  QUEUE_PARK_CAUSE_CONDITION_PAIRS,
  QUEUE_PARK_RECHECK_DEFAULTS,
  QUEUE_STUCK_PARK_FINDING_CODE,
  type QueueFinding,
  type QueueParkCause,
  type QueueParkCondition,
  type QueueParkConditionType,
  type QueueParkPreservation,
  type QueueParkRecord,
  type QueueParkRecoveryState,
} from "#contracts";
import type { QueueParkEvaluation } from "./queue-readiness.js";

/** Resolve the paired condition type for one cause (never interchangeable). */
export const conditionTypeForCause = (cause: QueueParkCause): QueueParkConditionType => {
  const pair = QUEUE_PARK_CAUSE_CONDITION_PAIRS.find((candidate) => candidate.cause === cause);
  return pair?.conditionType ?? "provider-window";
};

/** Build the typed evaluable condition for one cause. */
export const parkConditionForCause = (
  cause: QueueParkCause,
  input: { readonly expiresAt?: string } = {},
): QueueParkCondition => {
  const conditionType = conditionTypeForCause(cause);
  if (conditionType === "provider-window") {
    return { type: "provider-window", expiresAt: input.expiresAt ?? "" };
  }
  return { type: conditionType };
};

/** The default recheck interval for one condition type. */
export const defaultParkRecheckMs = (conditionType: QueueParkConditionType): number =>
  QUEUE_PARK_RECHECK_DEFAULTS[conditionType];

/**
 * The park-expiry invariant (GH-295 DEC-9(a)): an expiry-carrying condition
 * type always carries a non-empty absolute expiry. Every writer consults this
 * before its fenced append, so a record its own read validator rejects can
 * never reach the append-only ledger.
 */
export const parkConditionExpiryMissing = (
  cause: QueueParkCause,
  condition: QueueParkCondition,
): boolean =>
  conditionTypeForCause(cause) === "provider-window" &&
  (condition.type !== "provider-window" ||
    typeof condition.expiresAt !== "string" ||
    condition.expiresAt.trim().length === 0);

/** Observation gap in integer milliseconds, never negative. */
export const observationGapMs = (previousEvaluatedAt: string, nowMs: number): number => {
  const parsed = Date.parse(previousEvaluatedAt);
  if (!Number.isFinite(parsed)) return 0;
  return Math.max(0, Math.trunc(nowMs - parsed));
};

/** The latest park record per canonical ref, sorted by ref. */
export const latestParkRecords = (
  records: readonly QueueParkRecord[],
): readonly QueueParkRecord[] => {
  const latest = new Map<string, QueueParkRecord>();
  for (const record of records) latest.set(record.ref, record);
  return [...latest.values()].sort((left, right) =>
    left.ref < right.ref ? -1 : left.ref > right.ref ? 1 : 0,
  );
};

/**
 * Whether the ledger contains two concurrently active `parked` records for one
 * ref — the Appendix D invariant violation. A `recovered` or `released` record
 * closes the active park, so a later legitimate re-park is allowed.
 */
export const hasDuplicateActiveParks = (records: readonly QueueParkRecord[]): boolean => {
  const active = new Set<string>();
  for (const record of records) {
    if (record.recoveryState === "parked") {
      if (active.has(record.ref)) return true;
      active.add(record.ref);
      continue;
    }
    if (record.recoveryState === "recovered" || record.recoveryState === "released") {
      active.delete(record.ref);
    }
  }
  return false;
};

/**
 * The active park per ref under the delivered duplicate-active-park semantics
 * (DEC-9(e)): a `parked` record occupies the ref until a `recovered` or
 * `released` record clears it; a `clear-observed` marker keeps the standing
 * occupancy until recovery lands, whether its condition is clear or not, so
 * the fold's notion of "occupied" agrees with the validator that runs on every
 * read.
 *
 * This is the ONE occupancy home; the supervision fold and any future writer
 * gate consult it instead of re-deriving a latest-record-wins answer.
 */
export const activeParkRecords = <
  T extends { readonly ref: string; readonly recoveryState: QueueParkRecoveryState },
>(
  records: readonly T[],
): readonly T[] => {
  const active = new Map<string, T>();
  for (const record of records) {
    if (record.recoveryState === "parked") {
      active.set(record.ref, record);
      continue;
    }
    if (record.recoveryState === "recovered" || record.recoveryState === "released") {
      active.delete(record.ref);
    }
    // `clear-observed` keeps the standing occupancy until recovery or release
    // lands; a not-clear marker is the stuck class.
  }
  return [...active.values()].sort((left, right) =>
    left.ref < right.ref ? -1 : left.ref > right.ref ? 1 : 0,
  );
};

/** Context a pass injects while re-evaluating parks. */
export type QueueParkContext = {
  readonly providerAvailable: boolean;
  readonly leaseHeldRepositories: readonly string[];
};

const assertNever = (value: never): never => {
  throw new Error(`unreachable park condition type: ${String(value)}`);
};

/** Whether one park record's recorded condition is clear at the pass instant. */
const parkConditionCleared = (
  record: QueueParkRecord,
  nowMs: number,
  context: QueueParkContext,
): boolean => {
  switch (record.conditionType) {
    case "provider-window": {
      const expiry = Date.parse(
        record.condition.type === "provider-window" ? record.condition.expiresAt : "",
      );
      return Number.isFinite(expiry) && nowMs >= expiry;
    }
    case "provider-quota":
      return context.providerAvailable;
    case "preemption":
      return !context.leaseHeldRepositories.includes(record.repository ?? "");
    default:
      return assertNever(record.conditionType);
  }
};

/** Evaluate one latest park record; reads never append. */
export const evaluateParkRecord = (
  record: QueueParkRecord,
  nowMs: number,
  context: QueueParkContext,
): QueueParkEvaluation => {
  if (record.recoveryState === "released" || record.recoveryState === "recovered") {
    return { state: "none" };
  }
  // GH-557 AC-05: an `owner-hold` park is closed by the operator's explicit
  // resume only — the mutating pass skips it in every state and appends
  // nothing, so the record stays byte-unchanged until that resume.
  if (record.cause === "owner-hold") {
    return {
      state: "active",
      cause: record.cause,
      recheckMs: record.recheckMs,
      lastEvaluatedAt: record.evaluatedAt,
    };
  }
  if (record.recoveryState === "clear-observed") {
    // A durable clear-observed marker is re-evaluated immediately without the
    // recheck delay: a cleared condition is resumable, a not-clear one stays
    // the stuck class (GH-545 AC-03, AC-04).
    const cleared = parkConditionCleared(record, nowMs, context);
    return {
      state: cleared ? "resumable" : "stuck",
      cause: record.cause,
      recheckMs: record.recheckMs,
      lastEvaluatedAt: record.evaluatedAt,
      ...(record.condition.type === "provider-window"
        ? { expiresAt: record.condition.expiresAt }
        : {}),
      ...(record.clearObservedAt === undefined ? {} : { clearObservedAt: record.clearObservedAt }),
    };
  }
  const base = {
    cause: record.cause,
    recheckMs: record.recheckMs,
    lastEvaluatedAt: record.evaluatedAt,
    ...(record.condition.type === "provider-window"
      ? { expiresAt: record.condition.expiresAt }
      : {}),
    ...(record.clearObservedAt === undefined ? {} : { clearObservedAt: record.clearObservedAt }),
  };
  // A park is re-evaluated only once its configured interval has elapsed since
  // the last evaluation. A not-yet-due park stays active with its interval and
  // last evaluation, so configuration alone changes resume timing (AC-F8-2).
  const evaluatedAtMs = Date.parse(record.evaluatedAt);
  const elapsedMs = Number.isFinite(evaluatedAtMs) ? Math.max(0, nowMs - evaluatedAtMs) : Infinity;
  if (elapsedMs < record.recheckMs) {
    return { state: "active", ...base };
  }
  const cleared = parkConditionCleared(record, nowMs, context);
  return cleared ? { state: "resumable", ...base } : { state: "active", ...base };
};

/** The per-pass park evaluation map plus the report-only stuck findings. */
export type QueueParkPass = {
  readonly evaluations: Readonly<Record<string, QueueParkEvaluation>>;
  readonly records: readonly QueueParkRecord[];
  readonly findings: readonly QueueFinding[];
};

/** Evaluate every latest park record in one deterministic pass. */
export const evaluateParkPass = (
  records: readonly QueueParkRecord[],
  nowMs: number,
  context: QueueParkContext,
): QueueParkPass => {
  const latest = latestParkRecords(records);
  const evaluations: Record<string, QueueParkEvaluation> = {};
  const findings: QueueFinding[] = [];
  for (const record of latest) {
    const evaluation = evaluateParkRecord(record, nowMs, context);
    evaluations[record.ref] = evaluation;
    if (evaluation.state === "stuck") {
      findings.push({
        code: QUEUE_STUCK_PARK_FINDING_CODE,
        severity: "warning",
        ref: record.ref,
        ...(record.repository === undefined ? {} : { repository: record.repository }),
        detail: `park:${record.cause}; clearObservedAt:${record.clearObservedAt ?? "none"}`,
      });
    }
  }
  return { evaluations, records: latest, findings };
};

/** Build a new active park record. */
export const createParkRecord = (input: {
  readonly ref: string;
  readonly repository?: string;
  readonly cause: QueueParkCause;
  readonly condition: QueueParkCondition;
  readonly recheckMs: number;
  readonly evaluatedAt: string;
  readonly recordedAt: string;
  /** GH-294 DM-4: the peak-window episode fields, additive on the delivered family. */
  readonly providerProfile?: string;
  readonly until?: string;
  readonly graceDeadline?: string;
  readonly windowEnd?: string;
  readonly stoppedAt?: string;
  readonly preservation?: QueueParkPreservation;
  readonly episodeId?: string;
}): QueueParkRecord => {
  // GH-421: a `quota-exhausted` park's `until` is the limit reset carried by
  // its expiry-carrying provider-window condition; an explicit until wins.
  const until =
    input.until ??
    (input.cause === "quota-exhausted" && input.condition.type === "provider-window"
      ? input.condition.expiresAt
      : undefined);
  return {
    schema: "delivery.queue.park.v1",
    ref: input.ref,
    ...(input.repository === undefined ? {} : { repository: input.repository }),
    cause: input.cause,
    conditionType: conditionTypeForCause(input.cause),
    condition: input.condition,
    recheckMs: input.recheckMs,
    evaluatedAt: input.evaluatedAt,
    recoveryState: "parked",
    recordedAt: input.recordedAt,
    ...(input.providerProfile === undefined ? {} : { providerProfile: input.providerProfile }),
    ...(until === undefined ? {} : { until }),
    ...(input.graceDeadline === undefined ? {} : { graceDeadline: input.graceDeadline }),
    ...(input.windowEnd === undefined ? {} : { windowEnd: input.windowEnd }),
    ...(input.stoppedAt === undefined ? {} : { stoppedAt: input.stoppedAt }),
    ...(input.preservation === undefined ? {} : { preservation: input.preservation }),
    ...(input.episodeId === undefined ? {} : { episodeId: input.episodeId }),
  };
};

const transition = (
  record: QueueParkRecord,
  input: {
    readonly recoveryState: QueueParkRecoveryState;
    readonly nowIso: string;
    readonly evaluatedAt: string;
    readonly clearObservedAt?: string;
    readonly clearedAt?: string;
    readonly recoveredAt?: string;
    readonly gapMs?: number;
  },
): QueueParkRecord => ({
  ...record,
  recoveryState: input.recoveryState,
  evaluatedAt: input.evaluatedAt,
  recordedAt: input.nowIso,
  ...(input.clearObservedAt === undefined ? {} : { clearObservedAt: input.clearObservedAt }),
  ...(input.clearedAt === undefined ? {} : { clearedAt: input.clearedAt }),
  ...(input.recoveredAt === undefined ? {} : { recoveredAt: input.recoveredAt }),
  ...(input.gapMs === undefined ? {} : { observationGapMs: input.gapMs }),
});

/** The durable prior-pass clear observation, appended before recovery. */
export const clearObservedRecord = (
  record: QueueParkRecord,
  input: { readonly nowIso: string; readonly nowMs: number },
): QueueParkRecord =>
  transition(record, {
    recoveryState: "clear-observed",
    nowIso: input.nowIso,
    evaluatedAt: input.nowIso,
    clearObservedAt: input.nowIso,
    gapMs: observationGapMs(record.evaluatedAt, input.nowMs),
  });

/** The recovered record that supersedes the clear-observed marker. */
export const recoveredRecord = (
  record: QueueParkRecord,
  input: { readonly nowIso: string; readonly nowMs: number },
): QueueParkRecord =>
  transition(record, {
    recoveryState: "recovered",
    nowIso: input.nowIso,
    evaluatedAt: input.nowIso,
    ...(record.clearObservedAt === undefined ? {} : { clearObservedAt: record.clearObservedAt }),
    clearedAt: record.clearObservedAt ?? input.nowIso,
    recoveredAt: input.nowIso,
    gapMs: observationGapMs(record.evaluatedAt, input.nowMs),
  });

/** The released record a `queue release --park` append lands. */
export const releasedParkRecord = (
  record: QueueParkRecord,
  input: { readonly nowIso: string },
): QueueParkRecord =>
  transition(record, {
    recoveryState: "released",
    nowIso: input.nowIso,
    evaluatedAt: input.nowIso,
  });
