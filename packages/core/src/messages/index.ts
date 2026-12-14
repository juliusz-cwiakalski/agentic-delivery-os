/**
 * The message service's pure surface (GH-521).
 *
 * The area map, the reference trailer vocabulary, the tracker grammar, the
 * runtime context path catalog and the operation-kind data. Everything here is
 * pure: no clock, filesystem, locale, environment or model read.
 */
import type { MessageOperationKind } from "#contracts";

/** The operation kinds, one per producer boundary (data mirror of the type). */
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
  "decision.recorded",
];

export {
  DEFAULT_MESSAGE_AREA_MAP,
  deriveMessageAreas,
  isMessageScope,
  type MessageAreaDerivation,
  type MessageAreaInput,
  type MessageAreaRule,
  matchesMessageAreaPattern,
  messageAreaForPath,
} from "./areas.js";
export {
  createMessageContext,
  messagePathCatalog,
  messagePathExists,
} from "./context.js";
export {
  foreignTrackerReferences,
  MESSAGE_TRAILER_SOURCES,
  renderMessageTrailerLines,
  resolveMessagePath,
  trackerReferencePattern,
  trackerReferencesIn,
  type MessageTrailerSource,
} from "./references.js";
