/**
 * State shard vocabulary (GH-487, TDR-0092).
 *
 * Runtime-neutral, I/O-free data and types: the two shard classes, the total
 * kind-to-shard routing table, the one document kind's four declared families,
 * the canonical shard key rule, the archive and split sidecar identities, and
 * the selector grammar `state verify` accepts. No module here reads a path, a
 * clock or an environment.
 *
 * The table is the machine form of TDR-0092 D-1: 16 change-shard kinds by
 * kind, 47 group-store kinds by kind, one shard-local kind (`state.salvage`)
 * and one kind (`document`) placed by its document family, so routing is total
 * over all 65 delivered kinds.
 */

/**
 * The canonical change-ref form, shared with the delivered queue form: trim,
 * uppercase the alphabetic prefix, strip leading zeros from the numeric part,
 * and bound the result. Defined here (contracts) so the domain tier, the edge
 * and the state tier all read one implementation without a cross-tier import.
 */
export const canonicalChangeRefValue = (value: string): string | undefined => {
  const match = /^([A-Za-z][A-Za-z0-9]*)-([0-9]+)$/u.exec(value.trim());
  if (match === null) return undefined;
  const prefix = (match[1] ?? "").toUpperCase();
  const digits = BigInt(match[2] ?? "0").toString();
  const canonical = `${prefix}-${digits}`;
  return canonical.length <= SHARD_REF_MAX_CHARS ? canonical : undefined;
};

/** True when the value is already the canonical form (never canonicalized twice). */
export const isCanonicalChangeRef = (value: string): boolean =>
  canonicalChangeRefValue(value) === value;

/** The reserved group-store shard selector: a work-item ref always carries `-`. */
export const STATE_GROUP_SHARD_KEY = "group" as const;

/** The delivered change-ref length bound, mirrored from the queue vocabulary. */
const SHARD_REF_MAX_CHARS = 64;

/** The reserved selector that names every shard of a root. */
export const STATE_ALL_SHARDS_KEY = "all" as const;

/** The live active-ledger bound, shared with the delivered snapshot cadence. */
export const STATE_SHARD_LIVE_BOUND_BYTES = 16_777_216 as const;

/** The archive manifest schema identity (a sidecar, never a ledger record). */
export const STATE_SHARD_ARCHIVE_FORMAT = "delivery.state.archive.v1" as const;

/** The split migration marker schema identity (a sidecar, never a record). */
export const STATE_SPLIT_MARKER_FORMAT = "delivery.state.split.v1" as const;

/** The pre-split archive directory name beside the group ledger. */
export const STATE_SHARD_ARCHIVE_DIRECTORY = "archive" as const;

/** The split marker file name at the repository root. */
export const STATE_SPLIT_MARKER_FILE = "split.default.json" as const;

/** The sixteen change-shard record kinds (TDR-0092 D-1, GH-568, GH-565). */
export const STATE_CHANGE_SHARD_KINDS = [
  "phase.transition",
  "blocker.question",
  "blocker.answer",
  "merge.gate-verification",
  "merge.waiver",
  "merge.transaction",
  "merge.held-landing",
  "merge.landing-decision",
  "closeout.operation",
  "economics.restart",
  "economics.budget-exhaustion",
  "commit.telemetry",
  "harness.telemetry",
  "harness.telemetry.capture",
  "harness.telemetry.step",
  "harness.telemetry.baseline",
] as const;

/** The forty-seven repository group-store record kinds (TDR-0092 D-1; TDR-0102). */
export const STATE_GROUP_SHARD_KINDS = [
  "queue.entry",
  "queue.dependency",
  "queue.lease",
  "queue.park",
  "queue.incident",
  "queue.removal",
  "dispatch.attempt",
  "dispatch.divergence",
  "dispatch.handover",
  "dispatch.lane",
  "dispatch.lane-push",
  "dispatch.lane-sync",
  "dispatch.lane-worktree",
  "dispatch.seat-binding",
  "owner-gate.decision",
  "audit.reservation",
  "audit.invocation",
  "provider.park",
  "provider.announcement",
  "provider.observation",
  "provider.profile-target",
  "coordinator.iteration",
  "coordinator.restart",
  "coordinator.stuck",
  "coordinator.exhaustion",
  "coordinator.wake",
  "coordinator.fence",
  "daemon.instance",
  "daemon.heartbeat",
  "daemon.lane",
  "daemon.reconciliation",
  "daemon.preemption",
  "loop.session",
  "loop.stop",
  "steering.message",
  "steering.outcome",
  "steering.completion",
  "retro.level",
  "retro.run",
  "retro.trigger",
  "retro.action",
  "retro.action-closure",
  "retro.evidence",
  "ceremony.run",
  "ceremony.step",
  "outbox.effect",
  "command.receipt",
] as const;

/** The one shard-local kind: a salvage lands in the shard it salvaged. */
export const STATE_SHARD_LOCAL_KINDS = ["state.salvage"] as const;

/** The three document names the repository group store owns. */
export const STATE_GROUP_DOCUMENTS = [
  "queue-graph.json",
  "provider-parks.json",
  "dispatch-authority.json",
] as const;

export type StateChangeShardKind = (typeof STATE_CHANGE_SHARD_KINDS)[number];
export type StateGroupShardKind = (typeof STATE_GROUP_SHARD_KINDS)[number];
export type StateGroupDocumentName = (typeof STATE_GROUP_DOCUMENTS)[number];

/** Every delivered record kind the routing table covers (65). */
export const STATE_ROUTED_KINDS = [
  ...STATE_CHANGE_SHARD_KINDS,
  ...STATE_GROUP_SHARD_KINDS,
  ...STATE_SHARD_LOCAL_KINDS,
  "document",
] as const;

/** The total delivered kind count: 16 + 47 + 1 + 1. */
export const STATE_ROUTED_KIND_COUNT = STATE_ROUTED_KINDS.length;

/**
 * One resolved shard target: the group store, a change shard keyed by its
 * canonical ref, or the shard-local salvage target (resolved by the caller to
 * the shard it salvages).
 */
export type StateShardTarget =
  | { readonly class: "group"; readonly key: typeof STATE_GROUP_SHARD_KEY }
  | { readonly class: "change"; readonly key: string }
  | { readonly class: "salvage" };

/** A refusal from the pure routing function, before any byte is written. */
export type StateShardRoutingRefusal = {
  readonly code: "state.keys.missing" | "state.store.unknown" | "state.write.failed";
  readonly detail: string;
};

export type StateShardRoutingResult =
  | { readonly ok: true; readonly target: StateShardTarget }
  | { readonly ok: false; readonly refusal: StateShardRoutingRefusal };

/** One document family and the shard class it names. */
export type StateDocumentFamily =
  | { readonly family: "phase-state"; readonly changeRef: string }
  | { readonly family: "group"; readonly name: StateGroupDocumentName };

/**
 * The archive manifest (`delivery.state.archive.v1`): a verified projection of
 * one sealed segment. The segment bytes are truth; a disagreement is rebuilt.
 */
export type StateShardArchiveManifest = {
  readonly schemaVersion: typeof STATE_SHARD_ARCHIVE_FORMAT;
  readonly shard: string;
  readonly fromSeq: number;
  readonly toSeq: number;
  readonly records: number;
  readonly bytes: number;
  readonly digestSha256: string;
  readonly firstChecksum: string;
  readonly lastChecksum: string;
  readonly sealedAt: string;
  readonly reason: "bound" | "closeout";
};

/** The split migration marker (`delivery.state.split.v1`), written last. */
export type StateShardSplitMarker = {
  readonly schemaVersion: typeof STATE_SPLIT_MARKER_FORMAT;
  readonly workspaceId: string;
  readonly sourceDigestSha256: string;
  readonly sourceBytes: number;
  readonly sourceRecords: number;
  readonly archivePath: string;
  readonly shards: Readonly<Record<string, number>>;
  readonly completedAt: string;
  /** The post-split group-ledger digest; a later write closes the rollback window. */
  readonly groupDigestSha256?: string;
  /** Each split shard's ledger digest; a later shard write closes the window. */
  readonly shardDigests?: Readonly<Record<string, string>>;
};

/** The selector `state verify --shard` accepts after validation. */
export type StateShardVerifySelector =
  | { readonly class: "all" }
  | { readonly class: "group" }
  | { readonly class: "change"; readonly ref: string };

/** One verified shard in a `state verify` reply. */
export type StateShardVerifyEntry = {
  readonly shard: string;
  readonly base: number;
  readonly records: number;
  readonly segments: number;
  readonly closed?: boolean;
};

/** The verified outcome of a shard-selecting `state verify`. */
export type StateShardVerifyOutcome = {
  readonly selector: string;
  readonly entries: readonly StateShardVerifyEntry[];
  readonly records: number;
  readonly storePath: string;
  readonly closed?: boolean;
};

/** One divergence the dual-run gate reports, with shard and record identity. */
export type StateShardDivergence = {
  readonly shard: string;
  readonly kind: string;
  readonly key: string;
  readonly checksum: string;
  readonly reason: "missing" | "extra" | "payload" | "checksum";
};

/** The dual-run gate's verdict: cutover is eligible only on zero divergence. */
export type StateShardDualRunReport = {
  readonly eligible: boolean;
  readonly compared: number;
  readonly divergences: readonly StateShardDivergence[];
};
