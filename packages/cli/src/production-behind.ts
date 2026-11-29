/**
 * The three production `behind` closures (GH-412 F-6, DM-7, NFR-6; R47, R59,
 * R60).
 *
 * `dispatch status`, `lanes`, and `board` all need the same bounded comparison:
 * one `dispatch.lane-sync` family read from the store that owns the lane
 * records, one newest sync per ref, and at most two local read-only git
 * invocations per lane. The closures live here so the counted-store arms run
 * the production body rather than a test-local resolver, and so the board can
 * receive each repository's own store (R59).
 *
 * Every dependency is injected: the store, the family read, and the local git
 * seam. No network, fence, append, or deletion is performed.
 */
import { createGitMergeSeam } from "@delivery-os/adapters/git";
import { computeBehindByLane, newestSyncByRef, readDispatchLaneSyncs } from "@delivery-os/core";
import type {
  DISPATCH_LANE_MERGE_FAILED,
  DispatchLaneRecord,
  StateStorePort,
} from "@delivery-os/core/contracts";

/** The local read-only git seam the comparison runs through. */
export type BehindSeam = {
  readonly readBaseHead: (input: {
    readonly worktreePath: string;
    readonly baseRef: string;
  }) => Promise<string | undefined>;
  readonly isContained: (input: {
    readonly worktreePath: string;
    readonly sha: string;
  }) => Promise<boolean | typeof DISPATCH_LANE_MERGE_FAILED>;
};

/** The three closures the operator surfaces compose. */
export type BehindClosures = {
  /** `dispatch status`: the addressed lane only; `undefined` means no path. */
  readonly dispatchStatus: (input: {
    readonly record: DispatchLaneRecord;
  }) => Promise<boolean | undefined>;
  /** `lanes`: the caller's already-read records, one family read per answer. */
  readonly lanes: (
    records: readonly DispatchLaneRecord[],
  ) => Promise<Readonly<Record<string, boolean>>>;
  /** `board`: the listed project's own records and store. */
  readonly board: (
    records: readonly DispatchLaneRecord[],
    store: StateStorePort,
  ) => Promise<Readonly<Record<string, boolean>>>;
};

export type BehindClosureDeps = {
  /** The invoking store; the board closure takes each project's store instead. */
  readonly store: StateStorePort;
  /** The one bounded family read; the default is the delivered ledger reader. */
  readonly readLaneSyncs?: typeof readDispatchLaneSyncs;
  /** The local git seam factory; the default composes the delivered merge seam. */
  readonly seamFor?: (worktreePath: string) => BehindSeam;
};

const defaultSeamFor = (worktreePath: string): BehindSeam => {
  const seam = createGitMergeSeam({ cwd: worktreePath });
  return {
    readBaseHead: ({ baseRef }) => seam.readBranchHead(baseRef),
    isContained: ({ sha }) => seam.isContained(sha, "HEAD"),
  };
};

export const createBehindClosures = (deps: BehindClosureDeps): BehindClosures => {
  const readLaneSyncs = deps.readLaneSyncs ?? readDispatchLaneSyncs;
  const seamFor = deps.seamFor ?? defaultSeamFor;

  const compute = async (
    records: readonly DispatchLaneRecord[],
    store: StateStorePort,
  ): Promise<Readonly<Record<string, boolean>>> =>
    computeBehindByLane(records, {
      // Called at most once, and only when a listed lane has a worktree path
      // (R29): no path means no family read at all.
      readNewestSync: () => {
        const syncs = readLaneSyncs(store);
        return syncs.ok ? newestSyncByRef(syncs.records) : {};
      },
      readBaseHead: (input) => seamFor(input.worktreePath).readBaseHead(input),
      isContained: (input) => seamFor(input.worktreePath).isContained(input),
    });

  return {
    dispatchStatus: async ({ record }) => {
      // R54: the addressed lane only. This guard is load-bearing: without it an
      // unpathed lane takes the family read before the path check below.
      if (record.worktreePath === undefined) return undefined;
      const syncs = readLaneSyncs(deps.store);
      if (!syncs.ok) return undefined;
      const behind = await computeBehindByLane([record], {
        readNewestSync: () => newestSyncByRef(syncs.records),
        readBaseHead: (input) => seamFor(input.worktreePath).readBaseHead(input),
        isContained: (input) => seamFor(input.worktreePath).isContained(input),
      });
      return behind[`${record.repository}|${record.ref}`];
    },
    lanes: (records) => compute(records, deps.store),
    board: (records, store) => compute(records, store),
  };
};
