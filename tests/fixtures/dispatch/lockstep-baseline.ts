/**
 * The GH-412 lockstep verdict-tuple baseline (AC-F9-1, NFR-1, TC-LOCKSTEP-001
 * step 7), captured at the branch point from the delivered error table's
 * projection classes before any cap work landed. Each delivered lease,
 * takeover, release, park, renewal, and `leaseHolder` outcome keeps this
 * (identity, exit, projection) tuple at cap 1.
 *
 * The one declared delta the change permits is the lane lease's `leaseScope`
 * value (`worktree`); it is not part of these tuples.
 */
export type LockstepTuple = {
  /** The delivered cell name. */
  readonly cell: string;
  /** The refusal identity, or the success identity for a non-refusal cell. */
  readonly identity: string;
  /** The projected exit. */
  readonly exit: number;
  /** The projected class. */
  readonly projectionClass: string;
};

export const LOCKSTEP_BASELINE: readonly LockstepTuple[] = [
  {
    cell: "lease-conflict",
    identity: "queue.lease-conflict",
    exit: 1,
    projectionClass: "user-validation",
  },
  {
    cell: "single-flight",
    identity: "queue.single-flight",
    exit: 1,
    projectionClass: "user-validation",
  },
  {
    cell: "precondition-unmet",
    identity: "queue.precondition.unmet",
    exit: 1,
    projectionClass: "user-validation",
  },
  {
    cell: "park-condition-stuck",
    identity: "queue.park-condition-stuck",
    exit: 1,
    projectionClass: "user-validation",
  },
  {
    cell: "entry-unobserved",
    identity: "queue.entry.unobserved",
    exit: 1,
    projectionClass: "user-validation",
  },
  {
    cell: "reason-missing",
    identity: "queue.reason-missing",
    exit: 1,
    projectionClass: "user-validation",
  },
  { cell: "claimed", identity: "claimed", exit: 0, projectionClass: "success" },
  { cell: "renewed", identity: "renewed", exit: 0, projectionClass: "success" },
  { cell: "taken-over", identity: "taken-over", exit: 0, projectionClass: "success" },
  { cell: "released", identity: "released", exit: 0, projectionClass: "success" },
  { cell: "parked", identity: "parked", exit: 0, projectionClass: "success" },
  { cell: "release-noop", identity: "noop", exit: 0, projectionClass: "success" },
  { cell: "renewal-not-owned", identity: "not-owned", exit: 0, projectionClass: "success" },
] as const;

export const lockstepTupleFor = (cell: string): LockstepTuple | undefined =>
  LOCKSTEP_BASELINE.find((row) => row.cell === cell);
