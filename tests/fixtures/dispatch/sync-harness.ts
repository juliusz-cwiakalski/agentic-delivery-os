/**
 * GH-412 — the shared injected ports for the `sync` use-case suites.
 *
 * One deterministic landscape: the base head, the lane head, the recorded
 * family, and the fetch/merge outcomes are all injected. No test in this family
 * starts a child process; the real-git arms live in the seam suites.
 */
import type {
  LaneSyncMergeOutcome,
  LaneSyncPorts,
} from "../../../packages/core/src/app/dispatch-lane-sync";
import type {
  DispatchLaneFetchActOutcome,
  DispatchLaneSyncRecord,
} from "../../../packages/core/src/contracts/index";

export const SYNC_REF = "GH-412";
export const SYNC_REPO = "github.com/acme/widgets";
export const SYNC_BASE = "main-tools";
export const SYNC_BASE_HEAD = "1111111111111111111111111111111111111111";
export const SYNC_HEAD_BEFORE = "2222222222222222222222222222222222222222";
export const SYNC_HEAD_AFTER = "3333333333333333333333333333333333333333";
export const SYNC_NOW = "2026-11-28T10:00:00.000Z";

export const syncFamilyRecord = (
  outcome: "up-to-date" | "synced" | "conflicted" | "failed",
  extra: Partial<DispatchLaneSyncRecord> = {},
): DispatchLaneSyncRecord => ({
  schema: "delivery.dispatch.lane-sync.v1",
  ref: SYNC_REF,
  repository: SYNC_REPO,
  branch: "feat/GH-412/x",
  baseRef: SYNC_BASE,
  baseHead: SYNC_BASE_HEAD,
  headBefore: SYNC_HEAD_BEFORE,
  outcome,
  recordedAt: SYNC_NOW,
  ...extra,
});

export type SyncCalls = {
  fetch: number;
  merge: number;
  records: DispatchLaneSyncRecord[];
};

export const makeSyncPorts = (options: {
  readonly family?: readonly DispatchLaneSyncRecord[];
  readonly compositionBaseRef?: string | undefined;
  readonly laneBaseRef?: string | undefined;
  readonly contained?: boolean;
  readonly containedResult?: boolean | "failed";
  readonly fetch?: "fetched" | "refused";
  readonly fetchCause?: DispatchLaneFetchActOutcome extends { outcome: "refused"; cause: infer C }
    ? C
    : never;
  readonly merge?: "merged" | "up-to-date" | "conflicted" | "precondition" | "failed";
  /** The conflicted paths the merge port reports (R65/R66 arms). */
  readonly conflictPaths?: readonly string[];
  /** The resolved front-matter entries the merged arm reports. */
  readonly resolved?: readonly {
    readonly path: string;
    readonly lines: readonly ("last_updated" | "related_changes")[];
  }[];
  readonly unreadableFamily?: boolean;
}): { ports: LaneSyncPorts; calls: SyncCalls } => {
  const calls: SyncCalls = { fetch: 0, merge: 0, records: [] };
  return {
    calls,
    ports: {
      repository: SYNC_REPO,
      nowIso: () => SYNC_NOW,
      compositionBaseRef:
        options.compositionBaseRef === undefined ? SYNC_BASE : options.compositionBaseRef,
      readLane: () => ({
        ...(options.laneBaseRef === undefined ? {} : { baseRef: options.laneBaseRef }),
        branch: "feat/GH-412/x",
        attemptId: "attempt-1",
        sessionId: "ses-1",
      }),
      readFamily: () =>
        options.unreadableFamily === true
          ? { ok: false, code: "state.store.torn" }
          : { ok: true, records: options.family ?? [] },
      fetchBase: async () => {
        calls.fetch += 1;
        return options.fetch === "refused"
          ? { outcome: "refused", cause: options.fetchCause ?? "remote-unavailable" }
          : { outcome: "fetched", head: SYNC_BASE_HEAD };
      },
      mergeBase: async (): Promise<LaneSyncMergeOutcome> => {
        calls.merge += 1;
        switch (options.merge) {
          case "conflicted":
            return {
              outcome: "conflicted",
              paths: options.conflictPaths ?? ["src/b.ts", "src/a.ts"],
            };
          case "precondition":
            return { outcome: "precondition-unmet", precondition: "dirty-tree" };
          case "failed":
            return { outcome: "failed", code: "merge-failed" };
          case "up-to-date":
            return { outcome: "up-to-date", headBefore: SYNC_HEAD_BEFORE };
          default:
            return {
              outcome: "merged",
              headBefore: SYNC_HEAD_BEFORE,
              headAfter: SYNC_HEAD_AFTER,
              ...(options.resolved === undefined ? {} : { resolved: options.resolved }),
            };
        }
      },
      isContained: async () => options.containedResult ?? options.contained ?? false,
      readHead: async () => SYNC_HEAD_BEFORE,
      appendRecord: (record) => {
        calls.records.push(record);
        return { recorded: true, recordedAt: record.recordedAt };
      },
    },
  };
};
