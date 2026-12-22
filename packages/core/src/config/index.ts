/**
 * `@delivery-os/core` config tier — schema, defaults, layered merge.
 * Pure resolution and trusted schema; acquisition is supplied as plain facts.
 */

export {
  BOOTSTRAP_DESCRIPTOR,
  type CatalogField,
  COMPACTION_BRANCH,
  COORDINATOR_BRANCH,
  type CompactionScope,
  type CompactionScopeOverride,
  type CompactionSettings,
  type ConfigCatalog,
  type CoordinatorSettings,
  catalogPaths,
  configEnvironmentNames,
  DAEMON_BRANCH,
  LANE_BRANCH,
  LANE_DEFAULTS,
  type LaneSettings,
  POLL_BRANCH,
  PRODUCTION_CATALOG,
  QUEUE_BRANCH,
  type QueueSettings,
  resolveCompactionSettings,
  resolveCoordinatorSettings,
  resolveDaemonSettings,
  resolveLaneSettings,
  resolvePollSettings,
  resolveQueueSettings,
} from "./catalog.js";
export { defaultsFor, PRODUCTION_DEFAULTS } from "./defaults.js";
export {
  type HarnessEnvironmentSetting,
  type HarnessSettings,
  resolveHarnessSettings,
} from "./harness.js";
export { type JiraSettings, resolveJiraSettings } from "./jira.js";
export { originLabel } from "./provenance.js";
export {
  type DefaultPositionManifest,
  type ResolveConfigInput,
  type ResolvedConfig,
  resolveConfig,
} from "./resolver.js";
export {
  compileTrustedSchema,
  generateConfigSchema,
  PRODUCTION_SCHEMA,
  serializeProductionSchema,
} from "./schema.js";
