/**
 * The message service's pure surface (GH-521).
 *
 * The area map, the reference trailer vocabulary, the tracker grammar, the
 * runtime context path catalog and the operation-kind data. Everything here is
 * pure: no clock, filesystem, locale, environment or model read.
 */
export { MESSAGE_OPERATION_KINDS } from "./operation-kinds.js";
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
  blockersAnsweredPayload,
  blockersPublishedPayload,
  buildMessageContext,
  commitPhasePayload,
  commitStandalonePayload,
  contractClassifiedPayload,
  contractWrittenPayload,
  decisionRecordedPayload,
  messageMetaOf,
  reviewFindingsRaisedPayload,
  reviewFindingsTransitionedPayload,
  reviewRoundAllowedPayload,
  reviewVerdictPayload,
  stateRepairPayload,
  stepDonePayload,
  type MessageContextInput,
  workflowTransitionPayload,
} from "./builders.js";
export {
  foreignTrackerReferences,
  MESSAGE_TRAILER_SOURCES,
  renderMessageTrailerLines,
  resolveMessagePath,
  trackerReferencePattern,
  trackerReferencesIn,
  type MessageTrailerSource,
} from "./references.js";
export {
  buildLandingText,
  buildPullRequestText,
  type MessageDeliveryTextFacts,
  type MessageLandingText,
  type MessagePrText,
  type MessageRiskPair,
} from "./delivery-text.js";
export {
  declaringLayersOf,
  effectiveTemplate,
  layerContribution,
  resolveMessageTemplates,
  type MessageResolution,
  type ResolvedMessageTemplate,
} from "./layers.js";
export {
  COMPOSE_DEFAULT_TRACKER_PREFIXES,
  composeMessage,
  messageContextHash,
  renderedCommitBody,
  type ComposeMessageFailure,
  type ComposeMessageInput,
  type ComposeMessageOutcome,
  type ComposeMessageSuccess,
  type ComposeTransform,
} from "./render.js";
export {
  MESSAGE_OPERATION_CHANNELS,
  MESSAGE_TEMPLATES,
  shippedTemplate,
} from "./registry.js";
export {
  applyMessageTransforms,
  lowerFirst,
  oneLine,
  stripArticles,
  trimColonTail,
  truncateAtWord,
  wrapMessageText,
} from "./transforms.js";
export {
  lintMessageTemplates,
  validateRenderedMessage,
  type MessageValidationFailure,
  type MessageValidationInput,
} from "./validate.js";
export {
  messageLayerSources,
  parseMessageTemplateDocument,
} from "./config.js";
