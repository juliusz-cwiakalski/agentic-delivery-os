/**
 * GH-487 proof support: one terminal closeout outcome per operation name, built
 * from the delivered `CloseoutOperationRecord` so the fold sees the real shape.
 */
import type {
  CloseoutOperationRecord,
  StateFenceHandle,
  StateStorePort,
} from "../../../packages/core/src/contracts/index";
import { appendCloseoutOutcome } from "../../../packages/core/src/state/index";

export const CLOSEOUT_NAMES = [
  "transition-work-item",
  "write-work-item",
  "resolve-delivery-thread",
  "restore-checkout",
  "delete-branch",
  "remove-worktree",
  "close-milestone",
] as const;

const ARGUMENTS: Record<(typeof CLOSEOUT_NAMES)[number], Record<string, unknown>> = {
  "transition-work-item": { deliveryState: "done" },
  "write-work-item": { add: ["delivered"] },
  "resolve-delivery-thread": {
    deliveryRequest: { systemName: "github", entityId: "1" },
    threadId: "thread-1",
  },
  "restore-checkout": { baseRef: "main-tools" },
  "delete-branch": { branch: "feat/GH-487/shard" },
  "remove-worktree": { worktreePath: "/virtual/worktree" },
  "close-milestone": { milestone: "M6" },
};

export const closeoutOutcome = (
  workItemRef: string,
  operation: (typeof CLOSEOUT_NAMES)[number],
  ordinal: number,
): CloseoutOperationRecord => ({
  schemaId: "delivery.closeout.operation.v1",
  operationId: ordinal.toString(16).padStart(64, "0"),
  workItemRef,
  engine: "git",
  capabilityContext: "supported",
  operation,
  arguments: ARGUMENTS[operation] as never,
  target: { systemName: "git", entityId: `target-${operation}` },
  outcome: "applied",
  evidence: [{ name: "operation", value: operation }],
  timestamp: "2026-12-12T00:00:00Z",
});

export const sealByCloseout = (
  store: StateStorePort,
  handle: StateFenceHandle,
  workItemRef: string,
  startOrdinal = 1,
): void => {
  for (const [index, operation] of CLOSEOUT_NAMES.entries()) {
    const appended = appendCloseoutOutcome(
      store,
      handle,
      closeoutOutcome(workItemRef, operation, startOrdinal + index),
    );
    if (!appended.ok) throw new Error(`closeout ${operation} refused: ${appended.error.code}`);
  }
};
