/**
 * `@delivery-os/cli` output tier (`#output/*` alias target).
 * Types only at scaffold.
 */

export { CEREMONY_HUMAN_BOUNDS, renderCeremonyText } from "./ceremony-text.js";
export { renderCommitHuman } from "./commit-text.js";
export {
  CONTRACT_SHOW_MAX_LINES,
  type ContractIdentifierRow,
  contractFormTemplate,
  renderContractFormText,
  renderContractIdsText,
  renderContractShowText,
} from "./contract-text.js";
export {
  renderDispatchAttemptsText,
  renderDispatchHandoverText,
  renderDispatchResolveText,
  renderDispatchSummaryText,
  renderDispatchText,
} from "./dispatch-text.js";

/** Placeholder marker for the CLI output tier. */
export type CliOutputPlaceholder = { readonly __tier: "output" };
export { renderDeployHuman } from "./deploy-text.js";
export { renderEventsDescribeText, renderEventsListText } from "./events-text.js";
export {
  renderInstallFailure,
  renderInstallOutcome,
  renderInstallPlan,
  renderInstallStatus,
} from "./install-text.js";
export { renderLoopStartHuman, renderLoopStatusHuman } from "./loop-text.js";
export { renderDryRunHuman, renderMergeHuman } from "./merge-text.js";
export {
  PREFLIGHT_MAX_HUMAN_BYTES,
  PREFLIGHT_MAX_HUMAN_LINES,
  renderPreflightText,
} from "./preflight-text.js";
export {
  daemonCell,
  isProjectGroupsListData,
  renderProjectGroupsText,
  renderProjectsText,
} from "./projects-text.js";
export { renderPushText } from "./push-text.js";
export { isReposListData, renderReposText } from "./repos-text.js";
