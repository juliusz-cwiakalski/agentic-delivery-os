/**
 * `@delivery-os/adapters/jira` — Jira backlog adapter subpath (GH-188 F-3;
 * GH-336 DEC-02..DEC-05).
 *
 * The public surface is the client factory, the MCP transport/probe/selection
 * factories, the zero-I/O transition planner, the declared constants, its
 * core-built input/return types, and the adapter contract. Provider-native
 * payload shapes never cross this boundary.
 */

export { JIRA_ADAPTER_CONTRACT } from "./capabilities.js";
export { createJiraClient, type JiraClient, type JiraClientOptions } from "./client.js";
export {
  createJiraMcpTransport,
  JIRA_MCP_PROTOCOL_VERSION,
  JIRA_MCP_REFUSAL_CODES,
  JIRA_MCP_SERVER_ARGS,
  JIRA_MCP_SERVER_COMMAND,
  JIRA_MCP_TOOL_MAP,
  JIRA_TRANSPORT_POLICIES,
  type JiraChildRunner,
  type JiraChildRunnerResult,
  type JiraMcpProbeResult,
  type JiraMcpRefusalCode,
  type JiraMcpTransportOptions,
  type JiraTransportPolicy,
  type JiraTransportSelection,
  probeJiraMcp,
  resolveJiraTransportSelection,
} from "./mcp-transport.js";
export {
  planJiraTransition,
  type JiraTransitionCurrentRead,
  type JiraTransitionPlan,
} from "./workflow-map.js";
