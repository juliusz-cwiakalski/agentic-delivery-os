/**
 * The pre-change `dispatch.lane` record, captured at the GH-412 branch point
 * before any lane-record change (DM-6): a delivered record carries its worktree
 * context and no `baseRef`. Used by the not-computable arms of TC-BEHIND-002 and
 * arm D of TC-BEHIND-004.
 *
 * Identifiers and instants only; a pre-change record is never rewritten.
 */
import {
  DISPATCH_LANE_PAYLOAD_SCHEMA,
  type DispatchLaneRecord,
} from "../../../packages/core/src/contracts/index";

export const BRANCH_POINT_LANE_RECORD: DispatchLaneRecord = {
  schema: DISPATCH_LANE_PAYLOAD_SCHEMA,
  ref: "GH-900",
  repository: "github.com/acme/widgets",
  attemptId: "attempt-GH-900-1764300000000-11111111-2222-3333-4444-555555555555",
  sessionId: "ses_branchPoint0000000000000000",
  harnessKind: "opencode",
  owner: { processId: 4242, startedAt: "2026-11-27T09:00:00.000Z" },
  iterationOrdinal: 1,
  restartsConsumed: 0,
  state: "active",
  worktreePath: "/work/widgets-GH-900",
  recordedAt: "2026-11-27T09:00:01.000Z",
};

/** The exact member set the branch-point record carries (no `baseRef`). */
export const BRANCH_POINT_LANE_KEYS = [
  "schema",
  "ref",
  "repository",
  "attemptId",
  "sessionId",
  "harnessKind",
  "owner",
  "iterationOrdinal",
  "restartsConsumed",
  "state",
  "worktreePath",
  "recordedAt",
] as const;
