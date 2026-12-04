/**
 * `@delivery-os/adapters/gitlab` — the GitLab code-host slice (GH-337).
 *
 * The public surface is the client factory, its input/return types, and the
 * adapter contract. Provider-native payload shapes never cross this boundary.
 */

export { GITLAB_ADAPTER_CONTRACT } from "./capabilities.js";
export {
  createGitLabClient,
  createGitLabNativeTransport,
  type GitLabClient,
  type GitLabClientOptions,
  type GitLabDeliveryRequestWriteInput,
  type GitLabResolveThreadInput,
} from "./client.js";
export {
  boundGitLabLogExcerpt,
  createGitLabLogExcerptReader,
  GITLAB_LOG_EXCERPT_MAX_BYTES,
  type GitLabLogExcerpt,
  type GitLabLogExcerptOptions,
  type GitLabLogExcerptReader,
} from "./log-excerpt.js";
export {
  createGitlabCliTransport,
  GITLAB_CLI_MAX_OUTPUT_BYTES,
  GITLAB_CLI_REFUSAL_CODES,
  GITLAB_CLI_VERSION_WINDOW,
  GITLAB_TRANSPORT_MATRIX,
  GITLAB_TRANSPORT_POLICIES,
  type GitlabChildRunner,
  type GitlabChildRunnerResult,
  type GitlabCliProbeResult,
  type GitlabCliRefusalCode,
  type GitlabCliTransportOptions,
  type GitlabTransportPolicy,
  type GitlabTransportPreference,
  type GitlabTransportSelection,
  probeGitlabCli,
  resolveGitlabCliConfigDirectory,
  resolveGitlabTransportSelection,
} from "./cli-transport.js";
