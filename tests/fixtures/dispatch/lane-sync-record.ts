/**
 * The `dispatch.lane-sync` record builder the GH-412 suites seed with (DM-4).
 *
 * One helper per record outcome, so a test names the fact it needs and the
 * record shape stays in one place. Identifiers and full-hex SHAs only; the
 * builder never invents a git text, a remote, or a credential.
 */
import {
  DISPATCH_LANE_SYNC_PAYLOAD_SCHEMA,
  type DispatchLaneSyncCause,
  type DispatchLaneSyncRecord,
} from "../../../packages/core/src/contracts/index";

export const SYNC_REF = "GH-412";
export const SYNC_REPOSITORY = "github.com/acme/widgets";
export const SYNC_BRANCH = "feat/GH-412/parallel-lanes-lease-cap-sync";
export const SYNC_BASE_REF = "main-tools";
export const SYNC_BASE_HEAD = "1111111111111111111111111111111111111111";
export const SYNC_HEAD_BEFORE = "2222222222222222222222222222222222222222";
export const SYNC_HEAD_AFTER = "3333333333333333333333333333333333333333";
export const SYNC_RECORDED_AT = "2026-11-28T10:00:00.000Z";

export type LaneSyncRecordOverrides = Partial<Omit<DispatchLaneSyncRecord, "schema">>;

const base = (
  outcome: DispatchLaneSyncRecord["outcome"],
  overrides: LaneSyncRecordOverrides,
): DispatchLaneSyncRecord => ({
  schema: DISPATCH_LANE_SYNC_PAYLOAD_SCHEMA,
  ref: SYNC_REF,
  repository: SYNC_REPOSITORY,
  branch: SYNC_BRANCH,
  baseRef: SYNC_BASE_REF,
  baseHead: SYNC_BASE_HEAD,
  headBefore: SYNC_HEAD_BEFORE,
  outcome,
  recordedAt: SYNC_RECORDED_AT,
  ...overrides,
});

/** `up-to-date`: fetched, contained, no merge, no iteration. */
export const upToDateRecord = (overrides: LaneSyncRecordOverrides = {}): DispatchLaneSyncRecord =>
  base("up-to-date", overrides);

/** `synced`: one completed merge, iteration present. */
export const syncedRecord = (overrides: LaneSyncRecordOverrides = {}): DispatchLaneSyncRecord =>
  base("synced", { headAfter: SYNC_HEAD_AFTER, iteration: 1, ...overrides });

/** `conflicted`: the bounded sorted paths, no head after, no iteration. */
export const conflictedRecord = (overrides: LaneSyncRecordOverrides = {}): DispatchLaneSyncRecord =>
  base("conflicted", {
    paths: ["src/b.ts", "src/c.ts"],
    // R66: the record carries the total count beside the cut prefix.
    pathsTotal: overrides.paths?.length ?? 2,
    ...overrides,
  });

/** `failed` after a refused fetch: `baseRef` present, `baseHead` absent. */
export const refusedFetchRecord = (
  cause: DispatchLaneSyncCause = "remote-unavailable",
  overrides: LaneSyncRecordOverrides = {},
): DispatchLaneSyncRecord => {
  const { baseHead: _dropped, ...rest } = base("failed", { cause, ...overrides });
  return rest;
};

/** `failed` when no base resolved: neither `baseRef` nor `baseHead`. */
export const unresolvedBaseRecord = (
  overrides: LaneSyncRecordOverrides = {},
): DispatchLaneSyncRecord => {
  const {
    baseHead: _head,
    baseRef: _ref,
    ...rest
  } = base("failed", {
    cause: "unclassified",
    ...overrides,
  });
  return rest;
};
