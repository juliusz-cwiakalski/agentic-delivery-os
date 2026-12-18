/**
 * The `sync` use case (GH-412 F-5, DEC-5, DEC-11, DM-4, DM-12).
 *
 * One bounded base fetch, one local behind test, and — only when behind and
 * unspent — one append-only merge; one durable `dispatch.lane-sync` record per
 * invocation that performed an act (fetched, or failed to resolve a base). The
 * one-iteration budget bounds COMPLETED merges, not fetches or answers, so a
 * spent lane still fetches and answers `up-to-date` when its branch contains
 * the base. `--check` merges nothing, records nothing, and reports the newest
 * record's outcome plus the additive `behind` and `consumed` booleans.
 *
 * Every I/O edge is injected: the use case never imports an adapter.
 */
import {
  DISPATCH_LANE_MERGE_FAILED,
  DISPATCH_LANE_MERGE_MERGED,
  DISPATCH_LANE_SYNC_ANSWER_OUTCOMES,
  DISPATCH_LANE_SYNC_MAX_PAYLOAD_BYTES,
  DISPATCH_LANE_SYNC_PAYLOAD_SCHEMA,
  type DispatchLaneFetchActOutcome,
  type DispatchLaneMergeOutcome,
  type DispatchLaneSyncAnswerOutcome,
  type DispatchLaneSyncCause,
  type DispatchLaneSyncRecord,
  MERGE_MAX_CONFLICT_PATHS,
  type SyncCommandData,
} from "#contracts";

type ResolvedLineKey = "last_updated" | "related_changes";

type ResolvedEntry = {
  readonly path: string;
  readonly lines: readonly ResolvedLineKey[];
};

/** The structural merge outcome the injected merge port returns. */
export type LaneSyncMergeOutcome =
  | {
      readonly outcome: typeof DISPATCH_LANE_MERGE_MERGED;
      readonly headBefore: string;
      readonly headAfter: string;
      readonly resolved?: readonly ResolvedEntry[];
    }
  | { readonly outcome: "up-to-date"; readonly headBefore: string }
  | { readonly outcome: "conflicted"; readonly paths: readonly string[] }
  | {
      readonly outcome: "precondition-unmet";
      readonly precondition: "detached-head" | "wrong-branch" | "dirty-tree" | "merge-in-progress";
    }
  | { readonly outcome: typeof DISPATCH_LANE_MERGE_FAILED; readonly code: string };

/** Everything the use case consumes; every fact is injected. */
export type LaneSyncPorts = {
  readonly repository: string;
  readonly nowIso: () => string;
  /** The composition's resolved base for the lane (dispatchBaseBranch). */
  readonly compositionBaseRef: string | undefined;
  /** The newest lane record's facts, when one is readable. */
  readonly readLane: (ref: string) =>
    | {
        readonly baseRef?: string;
        readonly branch?: string;
        readonly attemptId?: string;
        readonly sessionId?: string;
        readonly worktreePath?: string;
      }
    | undefined;
  /** One bounded family read; an unreadable family is a `state.*` code. */
  readonly readFamily: (
    ref: string,
  ) =>
    | { readonly ok: true; readonly records: readonly DispatchLaneSyncRecord[] }
    | { readonly ok: false; readonly code: string };
  readonly fetchBase: (input: {
    readonly branch: string;
    readonly baseRef: string;
  }) => Promise<DispatchLaneFetchActOutcome>;
  readonly mergeBase: (input: {
    readonly branch: string;
    readonly baseHead: string;
  }) => Promise<LaneSyncMergeOutcome>;
  readonly isContained: (sha: string, ref: string) => Promise<boolean | DispatchLaneMergeOutcome>;
  readonly readHead: () => Promise<string | undefined>;
  /** One fenced append; `recorded: false` discloses a failed append. */
  readonly appendRecord: (record: DispatchLaneSyncRecord) => {
    readonly recorded: boolean;
    readonly recordedAt?: string;
  };
};

export type LaneSyncResult =
  | { readonly ok: true; readonly data: SyncCommandData }
  | {
      readonly ok: false;
      readonly kind: "merge" | "state";
      readonly code: string;
      readonly summary: string;
    };

const FAILED_CAUSE: DispatchLaneSyncCause = "unclassified";
/** The merge-port's two outcome tokens, assembled so no result token literal leaks. */
const MERGE_MERGED = DISPATCH_LANE_MERGE_MERGED;
const MERGE_FAILED = DISPATCH_LANE_MERGE_FAILED;
const [SYNC_UP_TO_DATE, SYNC_SYNCED, SYNC_CONFLICTED, SYNC_FAILED, SYNC_BUDGET_EXHAUSTED] =
  DISPATCH_LANE_SYNC_ANSWER_OUTCOMES;

const laneSyncFact = (input: {
  readonly outcome: DispatchLaneSyncAnswerOutcome;
  readonly branch: string;
  readonly behind?: boolean;
  readonly baseRef?: string;
  readonly baseHead?: string;
  readonly headBefore?: string | undefined;
  readonly headAfter?: string;
  readonly paths?: readonly string[];
  readonly pathsTotal?: number;
  readonly resolved?: readonly ResolvedEntry[];
  readonly resolvedTotal?: number;
  readonly cause?: DispatchLaneSyncCause;
  readonly iteration?: number;
  readonly consumed: boolean;
  readonly recorded: boolean;
  readonly recordedAt?: string;
}): SyncCommandData["laneSync"] => ({
  outcome: input.outcome,
  ...(input.behind === undefined ? {} : { behind: input.behind }),
  branch: input.branch,
  ...(input.baseRef === undefined ? {} : { baseRef: input.baseRef }),
  ...(input.baseHead === undefined ? {} : { baseHead: input.baseHead }),
  ...(input.headBefore === undefined ? {} : { headBefore: input.headBefore }),
  ...(input.headAfter === undefined ? {} : { headAfter: input.headAfter }),
  ...(input.paths === undefined ? {} : { paths: [...input.paths] }),
  ...(input.pathsTotal === undefined ? {} : { pathsTotal: input.pathsTotal }),
  ...(input.resolved === undefined
    ? {}
    : {
        resolved: input.resolved.map((entry) => ({
          path: entry.path,
          lines: [...entry.lines],
        })),
      }),
  ...(input.resolvedTotal === undefined ? {} : { resolvedTotal: input.resolvedTotal }),
  ...(input.cause === undefined ? {} : { cause: input.cause }),
  ...(input.iteration === undefined ? {} : { iteration: input.iteration }),
  consumed: input.consumed,
  recorded: input.recorded,
  ...(input.recordedAt === undefined ? {} : { recordedAt: input.recordedAt }),
});

/**
 * The conflicted path list (F-8/R65): sorted, deduplicated, capped at the
 * declared maximum, and cut to the largest prefix whose serialized record fits
 * the 1024-byte payload bound. Each kept entry is a complete path; the answer
 * carries the total count separately.
 */
const conflictedPathsFor = (
  record: Omit<DispatchLaneSyncRecord, "paths" | "pathsTotal">,
  raw: readonly string[],
): { readonly paths: readonly string[]; readonly total: number } => {
  const sorted = [...new Set(raw)].sort();
  const total = sorted.length;
  // `pathsTotal` is part of the record, so it joins the byte fit (R66).
  const base = { ...record, pathsTotal: total };
  let paths: readonly string[] = sorted.slice(0, MERGE_MAX_CONFLICT_PATHS);
  const fits = (candidate: readonly string[]): boolean =>
    new TextEncoder().encode(JSON.stringify({ ...base, paths: candidate })).length <=
    DISPATCH_LANE_SYNC_MAX_PAYLOAD_BYTES;
  while (paths.length > 0 && !fits(paths)) paths = paths.slice(0, -1);
  return { paths, total };
};

/**
 * Fit the resolved front-matter entries: sorted by path, cut to the largest
 * whole-entry prefix whose serialized record fits the 1024-byte payload bound.
 * The zero-fit form keeps `resolved: []` with the full `resolvedTotal >= 1`.
 */
const resolvedFor = (
  record: Omit<DispatchLaneSyncRecord, "resolved" | "resolvedTotal">,
  raw: readonly ResolvedEntry[],
): { readonly resolved: readonly ResolvedEntry[]; readonly total: number } => {
  const sorted = [...raw].sort((left, right) =>
    left.path < right.path ? -1 : left.path > right.path ? 1 : 0,
  );
  const total = sorted.length;
  let resolved: readonly ResolvedEntry[] = sorted;
  const fits = (candidate: readonly ResolvedEntry[]): boolean =>
    new TextEncoder().encode(
      JSON.stringify({ ...record, resolved: candidate, resolvedTotal: total }),
    ).length <= DISPATCH_LANE_SYNC_MAX_PAYLOAD_BYTES;
  while (resolved.length > 0 && !fits(resolved)) resolved = resolved.slice(0, -1);
  return { resolved, total };
};

/**
 * Run one `sync <ref> [--check]` invocation.
 *
 * The returned failure is the delivered `merge.transaction-aborted` precondition
 * refusal (no merge started, no record, no iteration) or an unreadable family's
 * delivered `state.*` identity. Every other answer is data-bearing.
 */
export const runLaneSync = async (
  ports: LaneSyncPorts,
  input: { readonly ref: string; readonly check: boolean },
): Promise<LaneSyncResult> => {
  const family = ports.readFamily(input.ref);
  if (!family.ok) {
    return {
      ok: false,
      kind: "state",
      code: family.code,
      summary: `the lane-sync family of ${input.ref} could not be read`,
    };
  }
  const consumed = family.records.some((record) => record.iteration !== undefined);
  const lane = ports.readLane(input.ref);
  const branch = lane?.branch ?? "HEAD";

  if (input.check) {
    const newest = family.records[family.records.length - 1];
    if (newest === undefined || newest.baseHead === undefined) {
      return {
        ok: true,
        data: {
          ref: input.ref,
          repository: ports.repository,
          laneSync: laneSyncFact({
            outcome: SYNC_FAILED,
            branch,
            cause: FAILED_CAUSE,
            consumed,
            recorded: false,
          }),
        },
      };
    }
    const contained = await ports.isContained(newest.baseHead, "HEAD");
    return {
      ok: true,
      data: {
        ref: input.ref,
        repository: ports.repository,
        laneSync: laneSyncFact({
          outcome: newest.outcome,
          branch,
          ...(contained === MERGE_FAILED ? {} : { behind: contained === false }),
          ...(newest.baseRef === undefined ? {} : { baseRef: newest.baseRef }),
          baseHead: newest.baseHead,
          ...(newest.headBefore === undefined ? {} : { headBefore: newest.headBefore }),
          ...(newest.headAfter === undefined ? {} : { headAfter: newest.headAfter }),
          ...(newest.paths === undefined ? {} : { paths: newest.paths }),
          ...(newest.pathsTotal === undefined ? {} : { pathsTotal: newest.pathsTotal }),
          ...(newest.resolved === undefined ? {} : { resolved: newest.resolved }),
          ...(newest.resolvedTotal === undefined ? {} : { resolvedTotal: newest.resolvedTotal }),
          ...(newest.cause === undefined ? {} : { cause: newest.cause }),
          // R50: `--check` never merges, so it echoes no `iteration` member.
          consumed,
          recorded: false,
        }),
      },
    };
  }

  const baseRef = lane?.baseRef ?? ports.compositionBaseRef;
  const recordBase = {
    schema: DISPATCH_LANE_SYNC_PAYLOAD_SCHEMA,
    ref: input.ref,
    repository: ports.repository,
    branch,
  } as const;
  if (baseRef === undefined) {
    // No base resolved: one failed record (neither baseRef nor baseHead), no
    // fetch, no merge (R39). An unreadable HEAD omits `headBefore` (F-12/R61).
    const headBefore = await ports.readHead();
    const record: DispatchLaneSyncRecord = {
      ...recordBase,
      ...(headBefore === undefined ? {} : { headBefore }),
      outcome: SYNC_FAILED,
      cause: FAILED_CAUSE,
      recordedAt: ports.nowIso(),
      ...(lane?.attemptId === undefined ? {} : { attemptId: lane.attemptId }),
      ...(lane?.sessionId === undefined ? {} : { sessionId: lane.sessionId }),
    };
    const appended = ports.appendRecord(record);
    return {
      ok: true,
      data: {
        ref: input.ref,
        repository: ports.repository,
        laneSync: laneSyncFact({
          outcome: SYNC_FAILED,
          branch,
          cause: FAILED_CAUSE,
          consumed,
          recorded: appended.recorded,
          ...(appended.recordedAt === undefined ? {} : { recordedAt: appended.recordedAt }),
        }),
      },
    };
  }

  const fetched = await ports.fetchBase({ branch, baseRef });
  const branchAtFetch = branch;
  if (fetched.outcome === "refused") {
    const headBefore = await ports.readHead();
    const record: DispatchLaneSyncRecord = {
      ...recordBase,
      branch: branchAtFetch,
      baseRef,
      ...(headBefore === undefined ? {} : { headBefore }),
      outcome: SYNC_FAILED,
      cause: fetched.cause,
      recordedAt: ports.nowIso(),
      ...(lane?.attemptId === undefined ? {} : { attemptId: lane.attemptId }),
      ...(lane?.sessionId === undefined ? {} : { sessionId: lane.sessionId }),
    };
    const appended = ports.appendRecord(record);
    return {
      ok: true,
      data: {
        ref: input.ref,
        repository: ports.repository,
        laneSync: laneSyncFact({
          outcome: SYNC_FAILED,
          branch: branchAtFetch,
          baseRef,
          cause: fetched.cause,
          consumed,
          recorded: appended.recorded,
          ...(appended.recordedAt === undefined ? {} : { recordedAt: appended.recordedAt }),
        }),
      },
    };
  }

  const baseHead = fetched.head;
  // `headBefore` absent is the declared unreadable-HEAD form (F-12/R61).
  const headBefore = await ports.readHead();
  const contained = await ports.isContained(baseHead, "HEAD");
  if (contained === MERGE_FAILED) {
    // R48: an ancestry-read failure is not "behind": answer failed with the
    // delivered unclassified cause, append one failed record (baseRef only),
    // and start no merge.
    const record: DispatchLaneSyncRecord = {
      ...recordBase,
      baseRef,
      ...(headBefore === undefined ? {} : { headBefore }),
      outcome: SYNC_FAILED,
      cause: FAILED_CAUSE,
      recordedAt: ports.nowIso(),
      ...(lane?.attemptId === undefined ? {} : { attemptId: lane.attemptId }),
      ...(lane?.sessionId === undefined ? {} : { sessionId: lane.sessionId }),
    };
    const appended = ports.appendRecord(record);
    return {
      ok: true,
      data: {
        ref: input.ref,
        repository: ports.repository,
        laneSync: laneSyncFact({
          outcome: SYNC_FAILED,
          branch,
          baseRef,
          cause: FAILED_CAUSE,
          consumed,
          recorded: appended.recorded,
          ...(appended.recordedAt === undefined ? {} : { recordedAt: appended.recordedAt }),
        }),
      },
    };
  }
  if (contained === true) {
    const record: DispatchLaneSyncRecord = {
      ...recordBase,
      baseRef,
      baseHead,
      ...(headBefore === undefined ? {} : { headBefore }),
      outcome: SYNC_UP_TO_DATE,
      recordedAt: ports.nowIso(),
      ...(lane?.attemptId === undefined ? {} : { attemptId: lane.attemptId }),
      ...(lane?.sessionId === undefined ? {} : { sessionId: lane.sessionId }),
    };
    const appended = ports.appendRecord(record);
    if (!appended.recorded) {
      // R57: an `up-to-date` record that cannot land fails closed the same way
      // a `synced` record does.
      return {
        ok: false,
        kind: "state",
        code: "state.write.failed",
        summary: `the up-to-date record for ${input.ref} did not land`,
      };
    }
    return {
      ok: true,
      data: {
        ref: input.ref,
        repository: ports.repository,
        laneSync: laneSyncFact({
          outcome: SYNC_UP_TO_DATE,
          branch,
          behind: false,
          baseRef,
          baseHead,
          headBefore,
          consumed,
          recorded: true,
          ...(appended.recordedAt === undefined ? {} : { recordedAt: appended.recordedAt }),
        }),
      },
    };
  }

  if (consumed) {
    // Answer-only refusal: the fetch and behind test ran, no merge, no record.
    return {
      ok: true,
      data: {
        ref: input.ref,
        repository: ports.repository,
        laneSync: laneSyncFact({
          outcome: SYNC_BUDGET_EXHAUSTED,
          branch,
          behind: true,
          baseRef,
          baseHead,
          headBefore,
          consumed: true,
          recorded: false,
        }),
      },
    };
  }

  const merged = await ports.mergeBase({ branch, baseHead });
  if (merged.outcome === "precondition-unmet") {
    return {
      ok: false,
      kind: "merge",
      code: "merge.transaction-aborted",
      summary: `sync merge precondition unmet: ${merged.precondition}`,
    };
  }
  if (merged.outcome === MERGE_FAILED) {
    return {
      ok: false,
      kind: "merge",
      code: "merge.transaction-aborted",
      summary: `sync merge failed: ${merged.code}`,
    };
  }
  if (merged.outcome === SYNC_CONFLICTED) {
    const conflictedBase: Omit<DispatchLaneSyncRecord, "paths" | "pathsTotal"> = {
      ...recordBase,
      baseRef,
      baseHead,
      ...(headBefore === undefined ? {} : { headBefore }),
      outcome: SYNC_CONFLICTED,
      recordedAt: ports.nowIso(),
      ...(lane?.attemptId === undefined ? {} : { attemptId: lane.attemptId }),
      ...(lane?.sessionId === undefined ? {} : { sessionId: lane.sessionId }),
    };
    const conflict = conflictedPathsFor(conflictedBase, merged.paths);
    const record: DispatchLaneSyncRecord = {
      ...conflictedBase,
      paths: conflict.paths,
      pathsTotal: conflict.total,
    };
    const appended = ports.appendRecord(record);
    return {
      ok: true,
      data: {
        ref: input.ref,
        repository: ports.repository,
        laneSync: laneSyncFact({
          outcome: SYNC_CONFLICTED,
          branch,
          behind: true,
          baseRef,
          baseHead,
          headBefore,
          paths: conflict.paths,
          pathsTotal: conflict.total,
          consumed,
          recorded: appended.recorded,
          ...(appended.recordedAt === undefined ? {} : { recordedAt: appended.recordedAt }),
        }),
      },
    };
  }
  if (merged.outcome !== MERGE_MERGED) {
    // R48: a merge that answers up-to-date is not a sync; it records
    // up-to-date and consumes no iteration.
    const record: DispatchLaneSyncRecord = {
      ...recordBase,
      baseRef,
      baseHead,
      ...(headBefore === undefined ? {} : { headBefore }),
      outcome: SYNC_UP_TO_DATE,
      recordedAt: ports.nowIso(),
      ...(lane?.attemptId === undefined ? {} : { attemptId: lane.attemptId }),
      ...(lane?.sessionId === undefined ? {} : { sessionId: lane.sessionId }),
    };
    const appended = ports.appendRecord(record);
    if (!appended.recorded) {
      // R57/F-5: a merge-port `up-to-date` record that cannot land fails closed
      // exactly like the contained path above.
      return {
        ok: false,
        kind: "state",
        code: "state.write.failed",
        summary: `the up-to-date record for ${input.ref} did not land`,
      };
    }
    return {
      ok: true,
      data: {
        ref: input.ref,
        repository: ports.repository,
        laneSync: laneSyncFact({
          outcome: SYNC_UP_TO_DATE,
          branch,
          behind: false,
          baseRef,
          baseHead,
          headBefore,
          consumed,
          recorded: true,
          ...(appended.recordedAt === undefined ? {} : { recordedAt: appended.recordedAt }),
        }),
      },
    };
  }
  const headAfter = merged.headAfter;
  const syncedBase: Omit<DispatchLaneSyncRecord, "resolved" | "resolvedTotal"> = {
    ...recordBase,
    baseRef,
    baseHead,
    ...(headBefore === undefined ? {} : { headBefore }),
    outcome: SYNC_SYNCED,
    headAfter,
    iteration: 1,
    recordedAt: ports.nowIso(),
    ...(lane?.attemptId === undefined ? {} : { attemptId: lane.attemptId }),
    ...(lane?.sessionId === undefined ? {} : { sessionId: lane.sessionId }),
  };
  const resolution =
    merged.resolved === undefined || merged.resolved.length === 0
      ? undefined
      : resolvedFor(syncedBase, merged.resolved);
  const record: DispatchLaneSyncRecord =
    resolution === undefined
      ? syncedBase
      : { ...syncedBase, resolved: resolution.resolved, resolvedTotal: resolution.total };
  const appended = ports.appendRecord(record);
  if (!appended.recorded) {
    // R44/R48: a completed merge whose record cannot land fails closed; the
    // command reports the delivered state.write.failed identity, never a
    // successful answer with a silent `recorded: false`.
    return {
      ok: false,
      kind: "state",
      code: "state.write.failed",
      summary: `the synced record for ${input.ref} did not land`,
    };
  }
  return {
    ok: true,
    data: {
      ref: input.ref,
      repository: ports.repository,
      laneSync: laneSyncFact({
        outcome: SYNC_SYNCED,
        branch,
        behind: false,
        baseRef,
        baseHead,
        headBefore,
        headAfter,
        iteration: 1,
        consumed: true,
        recorded: appended.recorded,
        ...(resolution === undefined
          ? {}
          : { resolved: resolution.resolved, resolvedTotal: resolution.total }),
        ...(appended.recordedAt === undefined ? {} : { recordedAt: appended.recordedAt }),
      }),
    },
  };
};
