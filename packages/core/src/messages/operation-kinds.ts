/** The runtime mirror of the declared operation kinds (GH-521 PH-02). */
import type { MessageOperationKind } from "#contracts";

/** The operation kinds, one per producer boundary. */
export const MESSAGE_OPERATION_KINDS: readonly MessageOperationKind[] = [
  "change.intake",
  "contract.written",
  "contract.classified",
  "preflight.run",
  "review.findings.raised",
  "review.findings.transitioned",
  "review.verdict",
  "review.round.allowed",
  "step.done",
  "workflow.transition",
  "commit.standalone",
  "commit.phase",
  "landing.squash",
  "pr.create",
  "blockers.published",
  "blockers.answered",
  "state.repair",
  "decision.recorded",
  "archive.tag",
];
