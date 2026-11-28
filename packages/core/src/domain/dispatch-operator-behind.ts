/**
 * The per-lane `behind` comparison rule (GH-412 F-6, DM-7, DEC-6, NFR-6).
 *
 * One bounded `dispatch.lane-sync` family read per answer, taken ONLY when at
 * least one listed lane has a worktree path; per lane, at most two bounded
 * read-only local git invocations (the ancestry read, plus the base-ref head
 * resolution only when no sync record stands). The comparison base is the base
 * head the lane's newest sync record fetched; when none stands, the local head
 * of the lane record's `baseRef`. Never a guess: with no record and no
 * `baseRef` the fact is not computable.
 */
import {
  DISPATCH_LANE_MERGE_FAILED,
  type DispatchLaneRecord,
  type DispatchLaneSyncRecord,
} from "#contracts";

const MERGE_FAILED = DISPATCH_LANE_MERGE_FAILED;

/** One lane's join key: `repository|ref`, the delivered worktree-path shape. */
export const behindLaneKey = (repository: string, ref: string): string => `${repository}|${ref}`;

export type BehindReadPorts = {
  /** The newest sync record per ref, from the one bounded family read. */
  readonly readNewestSync: () => Readonly<Record<string, DispatchLaneSyncRecord>>;
  /** The local head of a recorded base branch, in the lane's worktree. */
  readonly readBaseHead: (input: {
    readonly worktreePath: string;
    readonly baseRef: string;
  }) => Promise<string | undefined>;
  /** One local ancestry read: is the comparison base contained in the lane head? */
  readonly isContained: (input: {
    readonly worktreePath: string;
    readonly sha: string;
  }) => Promise<boolean | typeof DISPATCH_LANE_MERGE_FAILED>;
};

/**
 * Compute `behind` for the lanes that have a worktree path. Returns an empty
 * record — the fact absent on every row — when no listed lane has a worktree
 * path, in which case the family read is not taken at all (R29).
 */
export const computeBehindByLane = async (
  records: readonly DispatchLaneRecord[],
  ports: BehindReadPorts,
): Promise<Readonly<Record<string, boolean>>> => {
  if (!records.some((record) => record.worktreePath !== undefined)) return {};
  // Dedupe to the newest record per (repository, ref) before reading any path
  // (R54): a lane's older record never drives the comparison.
  const newestByLane = new Map<string, DispatchLaneRecord>();
  for (const record of records) newestByLane.set(`${record.repository}\u0000${record.ref}`, record);
  const newestSync = ports.readNewestSync();
  const behind: Record<string, boolean> = {};
  for (const record of newestByLane.values()) {
    const worktreePath = record.worktreePath;
    if (worktreePath === undefined) continue;
    const sync = newestSync[record.ref];
    const baseRef = sync?.baseRef ?? record.baseRef;
    const comparison =
      sync?.baseHead ??
      (baseRef === undefined
        ? undefined
        : await ports.readBaseHead({ worktreePath, baseRef }));
    if (comparison === undefined) continue;
    const contained = await ports.isContained({ worktreePath, sha: comparison });
    if (contained === MERGE_FAILED) continue;
    behind[behindLaneKey(record.repository, record.ref)] = !contained;
  }
  return behind;
};

/** Index the family's newest record per ref (latest append wins). */
export const newestSyncByRef = (
  records: readonly DispatchLaneSyncRecord[],
): Readonly<Record<string, DispatchLaneSyncRecord>> => {
  const newest: Record<string, DispatchLaneSyncRecord> = {};
  for (const record of records) newest[record.ref] = record;
  return newest;
};
