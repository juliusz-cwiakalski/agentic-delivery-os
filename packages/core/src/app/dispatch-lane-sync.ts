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
  DISPATCH_LANE_SYNC_OPEN_SYNC_TRIGGER,
  DISPATCH_LANE_SYNC_PAYLOAD_SCHEMA,
  DISPATCH_PUSH_VERDICTS,
  type DispatchLaneFetchActOutcome,
  type DispatchLaneMergeOutcome,
  type DispatchLaneSyncAnswerOutcome,
  type DispatchLaneSyncCause,
  type DispatchLaneSyncRecord,
  type DispatchPushCause,
  type DispatchPushVerdict,
  MERGE_MAX_CONFLICT_PATHS,
  STATUS_SOURCE_ITEM_LIMIT,
  type SyncCommandData,
  type SyncLaneSyncFact,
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
  input: {
    readonly ref: string;
    readonly check: boolean;
    /** `engine-resync` bypasses the lane-owned budget for `sync --open`. */
    readonly mode?: "lane" | "engine-resync";
  },
): Promise<LaneSyncResult> => {
  const engineMode = input.mode === "engine-resync";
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
    ...(engineMode ? { trigger: DISPATCH_LANE_SYNC_OPEN_SYNC_TRIGGER } : {}),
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

  if (consumed && !engineMode) {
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
    ...(engineMode ? {} : { iteration: 1 }),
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
        ...(engineMode ? {} : { iteration: 1 }),
        consumed: engineMode ? consumed : true,
        recorded: appended.recorded,
        ...(resolution === undefined
          ? {}
          : { resolved: resolution.resolved, resolvedTotal: resolution.total }),
        ...(appended.recordedAt === undefined ? {} : { recordedAt: appended.recordedAt }),
      }),
    },
  };
};

/* ------------------------------------------------------------------------- */
/* GH-541 — engine open-lane sync after a landing.                           */
/* ------------------------------------------------------------------------- */

/** The delivered open-sync candidate bound (API-02): 100 items. */
export const OPEN_SYNC_MAX_CANDIDATES = STATUS_SOURCE_ITEM_LIMIT;

/** One selected open candidate before the deterministic sort and cap. */
export type OpenSyncCandidate = {
  readonly ref: string;
  readonly laneWorktreePath?: string;
};

/** The injected candidate listing; saturation comes from the provider page. */
export type OpenSyncCandidateList =
  | {
      readonly ok: true;
      readonly candidates: readonly OpenSyncCandidate[];
      readonly saturated: boolean;
    }
  | { readonly ok: false; readonly code: string; readonly summary: string };

/** One entry's sync fact: a skipped candidate or the bounded sync answer. */
export type OpenSyncEntrySync =
  | { readonly outcome: "skipped"; readonly reason: "no-lane-worktree" }
  | (SyncLaneSyncFact & {
      readonly code?: string;
      readonly summary?: string;
    });

/** One entry's full-tier verification fact. */
export type OpenSyncVerificationFact = {
  readonly mode: "reuse" | "run" | "none";
  readonly passed: boolean;
  readonly cause?: string;
};

/** The publication refusal outcome, derived from the shared push-verdict home. */
type OpenSyncPublicationFailed = Exclude<DispatchPushVerdict, "clean" | "pushed">;

const OPEN_SYNC_PUBLICATION_FAILED = DISPATCH_PUSH_VERDICTS[2] as OpenSyncPublicationFailed;

/** One entry's verified-head publication fact. */
export type OpenSyncPublicationFact = {
  readonly outcome: "pushed" | OpenSyncPublicationFailed | "none";
  readonly cause?: DispatchPushCause;
  readonly reason?: string;
  readonly head?: string;
};

/** One per-ref open-sync answer entry. */
export type OpenSyncEntry = {
  readonly ref: string;
  readonly laneWorktreePath?: string;
  readonly sync: OpenSyncEntrySync;
  readonly verification: OpenSyncVerificationFact;
  readonly publication: OpenSyncPublicationFact;
};

/** The bounded counts over the processed entries. */
export type OpenSyncSummary = {
  readonly total: number;
  readonly synced: number;
  readonly upToDate: number;
  readonly skipped: number;
  readonly conflicted: number;
  readonly failed: number;
  readonly budgetExhausted: number;
  readonly verified: number;
  readonly published: number;
  readonly publicationFailed: number;
};

/** The `sync --open` answer data. */
export type OpenSyncCommandData = {
  readonly entries: readonly OpenSyncEntry[];
  readonly summary: OpenSyncSummary;
  readonly saturated: boolean;
  readonly truncated: boolean;
};

/** The open-sync use case result. */
export type OpenSyncResult =
  | { readonly ok: true; readonly data: OpenSyncCommandData }
  | {
      readonly ok: false;
      readonly kind: "state" | "merge" | "config";
      readonly code: string;
      readonly summary: string;
    };

/** One verification port outcome; only a passed verification publishes. */
export type OpenSyncVerifyResult =
  | { readonly ok: true; readonly mode: "reuse" | "run"; readonly passed: boolean }
  | { readonly ok: false; readonly code?: string; readonly summary?: string };

/** One publication port outcome; a refusal carries the delivered cause. */
export type OpenSyncPublishResult =
  | { readonly ok: true; readonly head?: string }
  | {
      readonly ok: false;
      readonly cause?: DispatchPushCause;
      readonly reason?: string;
      readonly summary?: string;
    };

/** Everything `runOpenSync` consumes; every I/O edge is a port. */
export type OpenSyncPorts = {
  readonly listCandidates: () => Promise<OpenSyncCandidateList> | OpenSyncCandidateList;
  /** Run the delivered bounded sync in engine re-sync mode in the lane worktree. */
  readonly sync: (input: {
    readonly ref: string;
    readonly worktreePath: string;
    readonly mode: "engine-resync";
  }) => Promise<LaneSyncResult> | LaneSyncResult;
  /** Verify one synced head at the full tier in the lane worktree. */
  readonly verify: (input: {
    readonly ref: string;
    readonly worktreePath: string;
    readonly head: string;
    readonly tier: "full";
  }) => Promise<OpenSyncVerifyResult> | OpenSyncVerifyResult;
  /** Publish the verified synced head through the delivered lane push use case. */
  readonly publish: (input: {
    readonly ref: string;
    readonly worktreePath: string;
    readonly head: string;
  }) => Promise<OpenSyncPublishResult> | OpenSyncPublishResult;
};

const failedSyncFact = (
  code: string,
  summary: string,
): SyncLaneSyncFact & { readonly code: string; readonly summary: string } => ({
  outcome: SYNC_FAILED,
  branch: "",
  cause: FAILED_CAUSE,
  consumed: false,
  recorded: false,
  code,
  summary,
});

const emptySummary = (): {
  total: number;
  synced: number;
  upToDate: number;
  skipped: number;
  conflicted: number;
  failed: number;
  budgetExhausted: number;
  verified: number;
  published: number;
  publicationFailed: number;
} => ({
  total: 0,
  synced: 0,
  upToDate: 0,
  skipped: 0,
  conflicted: 0,
  failed: 0,
  budgetExhausted: 0,
  verified: 0,
  published: 0,
  publicationFailed: 0,
});

/**
 * Run one `sync --open` invocation: select open candidates, dedupe/sort/cap,
 * sync each lane worktree in engine re-sync mode, verify only synced heads at
 * the full tier, publish only verified synced heads, and isolate per-ref
 * failures. A skip for a candidate with no recorded lane worktree performs no
 * sync, verify or publish call.
 */
export const runOpenSync = async (ports: OpenSyncPorts): Promise<OpenSyncResult> => {
  const listing = await ports.listCandidates();
  if (!listing.ok) {
    return { ok: false, kind: "state", code: listing.code, summary: listing.summary };
  }
  const byRef = new Map<string, OpenSyncCandidate>();
  for (const candidate of listing.candidates) {
    const existing = byRef.get(candidate.ref);
    if (existing === undefined) {
      byRef.set(candidate.ref, candidate);
      continue;
    }
    if (existing.laneWorktreePath === undefined && candidate.laneWorktreePath !== undefined) {
      byRef.set(candidate.ref, candidate);
    }
  }
  const unique = [...byRef.values()].sort((left, right) =>
    left.ref < right.ref ? -1 : left.ref > right.ref ? 1 : 0,
  );
  const truncated = unique.length > OPEN_SYNC_MAX_CANDIDATES;
  const selected = unique.slice(0, OPEN_SYNC_MAX_CANDIDATES);
  const entries: OpenSyncEntry[] = [];
  const summary = emptySummary();

  for (const candidate of selected) {
    summary.total += 1;
    const worktreePath = candidate.laneWorktreePath;
    if (worktreePath === undefined || worktreePath.length === 0) {
      summary.skipped += 1;
      entries.push({
        ref: candidate.ref,
        sync: { outcome: "skipped", reason: "no-lane-worktree" },
        verification: { mode: "none", passed: true },
        publication: { outcome: "none" },
      });
      continue;
    }

    let syncFact: OpenSyncEntrySync;
    try {
      const synced = await ports.sync({
        ref: candidate.ref,
        worktreePath,
        mode: "engine-resync",
      });
      if (synced.ok) {
        syncFact = synced.data.laneSync;
      } else {
        syncFact = failedSyncFact(synced.code, synced.summary);
      }
    } catch {
      syncFact = failedSyncFact("sync.failed", `the sync port failed for ${candidate.ref}`);
    }
    if (syncFact.outcome === SYNC_SYNCED) summary.synced += 1;
    else if (syncFact.outcome === SYNC_UP_TO_DATE) summary.upToDate += 1;
    else if (syncFact.outcome === SYNC_CONFLICTED) summary.conflicted += 1;
    else if (syncFact.outcome === SYNC_BUDGET_EXHAUSTED) summary.budgetExhausted += 1;
    else summary.failed += 1;

    if (syncFact.outcome !== SYNC_SYNCED) {
      entries.push({
        ref: candidate.ref,
        laneWorktreePath: worktreePath,
        sync: syncFact,
        verification: { mode: "none", passed: true },
        publication: { outcome: "none" },
      });
      continue;
    }

    const head = syncFact.headAfter;
    if (head === undefined) {
      const verification: OpenSyncVerificationFact = {
        mode: "none",
        passed: false,
        cause: "missing-synced-head",
      };
      entries.push({
        ref: candidate.ref,
        laneWorktreePath: worktreePath,
        sync: syncFact,
        verification,
        publication: { outcome: "none" },
      });
      continue;
    }

    let verification: OpenSyncVerificationFact;
    const verifiedHead = head;
    try {
      const verified = await ports.verify({
        ref: candidate.ref,
        worktreePath,
        head,
        tier: "full",
      });
      if (verified.ok) {
        verification = {
          mode: verified.mode,
          passed: verified.passed,
          ...(verified.passed ? {} : { cause: "gate-failed" }),
        };
        if (verified.passed) summary.verified += 1;
      } else {
        verification = {
          mode: "none",
          passed: false,
          ...(verified.code === undefined ? {} : { cause: verified.code }),
        };
      }
    } catch {
      verification = { mode: "none", passed: false, cause: "verify-failed" };
    }

    if (!verification.passed) {
      entries.push({
        ref: candidate.ref,
        laneWorktreePath: worktreePath,
        sync: syncFact,
        verification,
        publication: { outcome: "none" },
      });
      continue;
    }

    let publication: OpenSyncPublicationFact;
    try {
      const published = await ports.publish({
        ref: candidate.ref,
        worktreePath,
        head: verifiedHead,
      });
      if (published.ok) {
        publication = {
          outcome: "pushed",
          head: published.head ?? verifiedHead,
        };
        summary.published += 1;
      } else {
        publication = {
          outcome: OPEN_SYNC_PUBLICATION_FAILED,
          ...(published.cause === undefined ? {} : { cause: published.cause }),
          ...(published.reason === undefined ? {} : { reason: published.reason }),
          head: verifiedHead,
        };
        summary.publicationFailed += 1;
      }
    } catch {
      publication = {
        outcome: OPEN_SYNC_PUBLICATION_FAILED,
        cause: FAILED_CAUSE, // unclassified
        head: verifiedHead,
      };
      summary.publicationFailed += 1;
    }

    entries.push({
      ref: candidate.ref,
      laneWorktreePath: worktreePath,
      sync: syncFact,
      verification,
      publication,
    });
  }

  return {
    ok: true,
    data: {
      entries,
      summary,
      saturated: listing.saturated,
      truncated,
    },
  };
};
