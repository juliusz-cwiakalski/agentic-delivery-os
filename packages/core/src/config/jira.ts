/**
 * The typed `jira` configuration branch (GH-336 DEC-01).
 *
 * `jira.credential.sourceKey` defaulting to literal `JIRA_TOKEN` and
 * `jira.workflows` keyed by non-empty issue-key prefix. The schema has already
 * rejected wrong types and unknown keys; this resolver enforces the prefix,
 * state-row and closed-vocabulary domains and returns typed settings or a
 * classified `config.value.invalid` failure naming the prefix field.
 */
import type {
  ConfigFailure,
  ConfigNodeOrigins,
  ConfigOrigin,
  ConfigValue,
  CredentialSourceKey,
  DeliveryStateAlias,
  Result,
  WorkflowMap,
  WorkflowStateMapping,
  WorkflowTransitionMechanism,
} from "#contracts";

/** The resolved Jira settings (GH-336 API-01). */
export type JiraSettings = {
  readonly credentialSourceKey: CredentialSourceKey;
  readonly workflows: Readonly<Record<string, WorkflowMap>>;
};

const DELIVERY_STATES: readonly DeliveryStateAlias[] = [
  "backlog",
  "ready",
  "in-progress",
  "in-review",
  "done",
  "canceled",
];

const TRANSITION_MECHANISMS: readonly WorkflowTransitionMechanism[] = [
  "api-transition",
  "field-update",
  "label-swap",
  "manual",
];

const isDeliveryStateAlias = (value: unknown): value is DeliveryStateAlias =>
  typeof value === "string" && (DELIVERY_STATES as readonly string[]).includes(value);

const isTransitionMechanism = (value: unknown): value is WorkflowTransitionMechanism =>
  typeof value === "string" && (TRANSITION_MECHANISMS as readonly string[]).includes(value);

const JIRA_DEFAULT_CREDENTIAL_SOURCE_KEY: CredentialSourceKey = {
  style: "literal",
  name: "JIRA_TOKEN",
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const nonEmptyString = (value: unknown): string | undefined =>
  typeof value === "string" && value.length > 0 ? value : undefined;

/**
 * Find the nearest origin for a failure key. File-derived keys carry exact
 * leaf origins; a missing leaf falls back up the dotted path so the failure
 * still names its layer (and file/line when file-derived).
 */
const originFor = (origins: ConfigNodeOrigins, key: string): ConfigOrigin | undefined => {
  let candidate = key;
  while (candidate.length > 0) {
    const found = origins[candidate];
    if (found !== undefined) return found;
    const withoutIndex = candidate.replace(/\[\d+\]$/u, "");
    const dot = withoutIndex.lastIndexOf(".");
    if (dot < 0) break;
    candidate = withoutIndex.slice(0, dot);
  }
  return origins.jira;
};

const jiraFailure = (origins: ConfigNodeOrigins, key: string): Result<never, ConfigFailure> => {
  const origin = originFor(origins, key);
  return {
    ok: false,
    error: {
      kind: "config",
      code: "config.value.invalid",
      key,
      ...(origin === undefined
        ? {}
        : origin.layer === "environment" || origin.layer === "cli"
          ? { layer: origin.layer }
          : { layer: origin.layer, file: origin.file, line: origin.line }),
    },
  };
};

const parseCredentialSourceKey = (value: unknown): CredentialSourceKey | string => {
  if (!isRecord(value)) return "jira.credential.sourceKey";
  const style = value.style;
  if (style === "literal") {
    const name = nonEmptyString(value.name);
    return name === undefined ? "jira.credential.sourceKey.name" : { style: "literal", name };
  }
  if (style === "environment-prefixed") {
    const suffix = nonEmptyString(value.suffix);
    return suffix === undefined
      ? "jira.credential.sourceKey.suffix"
      : { style: "environment-prefixed", suffix };
  }
  if (style === "command") {
    const program = nonEmptyString(value.program);
    const rawArgs = value.args;
    if (program === undefined) return "jira.credential.sourceKey.program";
    if (!Array.isArray(rawArgs) || rawArgs.length === 0) return "jira.credential.sourceKey.args";
    const args: string[] = [];
    for (const arg of rawArgs) {
      if (typeof arg !== "string") return "jira.credential.sourceKey.args";
      args.push(arg);
    }
    const timeoutMs =
      typeof value.timeoutMs === "number" && Number.isFinite(value.timeoutMs)
        ? value.timeoutMs
        : undefined;
    return {
      style: "command",
      program,
      args,
      ...(timeoutMs === undefined ? {} : { timeoutMs }),
    };
  }
  if (style === "harness-store") {
    const harness = nonEmptyString(value.harness);
    const integrationId = nonEmptyString(value.integrationId);
    if (harness === undefined) return "jira.credential.sourceKey.harness";
    if (integrationId === undefined) return "jira.credential.sourceKey.integrationId";
    return { style: "harness-store", harness, integrationId };
  }
  return "jira.credential.sourceKey.style";
};

/**
 * Validate the resolved `jira` branch and project it into typed settings.
 *
 * Each `jira.workflows` entry is keyed by a non-empty issue-key prefix and
 * carries a non-empty `states` list with unique `nativeStatus` and
 * `deliveryState` over the closed six aliases and four mechanisms plus a
 * `done` row. An absent prefix leaves the delivered workflow-map fallback and
 * is never an error.
 */
export const resolveJiraSettings = (
  values: Readonly<Record<string, ConfigValue>>,
  origins: ConfigNodeOrigins = {},
): Result<JiraSettings, ConfigFailure> => {
  const branch = values.jira;
  if (!isRecord(branch)) return jiraFailure(origins, "jira");
  const credential = branch.credential;
  if (credential !== undefined && !isRecord(credential)) {
    return jiraFailure(origins, "jira.credential");
  }
  const rawSourceKey = isRecord(credential) ? credential.sourceKey : undefined;
  const sourceKey =
    rawSourceKey === undefined
      ? JIRA_DEFAULT_CREDENTIAL_SOURCE_KEY
      : parseCredentialSourceKey(rawSourceKey);
  if (typeof sourceKey === "string") return jiraFailure(origins, sourceKey);

  const rawWorkflows = branch.workflows ?? {};
  if (!isRecord(rawWorkflows)) return jiraFailure(origins, "jira.workflows");
  const workflows: Record<string, WorkflowMap> = {};
  for (const [prefix, rawEntry] of Object.entries(rawWorkflows)) {
    const base = `jira.workflows.${prefix}`;
    if (prefix.trim().length === 0) return jiraFailure(origins, base);
    if (!isRecord(rawEntry)) return jiraFailure(origins, base);
    const rawStates = rawEntry.states;
    if (!Array.isArray(rawStates) || rawStates.length === 0) {
      return jiraFailure(origins, `${base}.states`);
    }
    const states: WorkflowStateMapping[] = [];
    const seenNative = new Set<string>();
    const seenDelivery = new Set<string>();
    for (const [index, rawState] of rawStates.entries()) {
      const stateBase = `${base}.states[${index}]`;
      if (!isRecord(rawState)) return jiraFailure(origins, stateBase);
      const nativeStatus = nonEmptyString(rawState.nativeStatus);
      if (nativeStatus === undefined || seenNative.has(nativeStatus)) {
        return jiraFailure(origins, `${stateBase}.nativeStatus`);
      }
      seenNative.add(nativeStatus);
      const rawDelivery = rawState.deliveryState;
      if (!isDeliveryStateAlias(rawDelivery) || seenDelivery.has(rawDelivery)) {
        return jiraFailure(origins, `${stateBase}.deliveryState`);
      }
      seenDelivery.add(rawDelivery);
      const rawMechanism = rawState.transitionMechanism;
      if (!isTransitionMechanism(rawMechanism)) {
        return jiraFailure(origins, `${stateBase}.transitionMechanism`);
      }
      states.push({
        nativeStatus,
        deliveryState: rawDelivery,
        transitionMechanism: rawMechanism,
      });
    }
    if (!states.some((state) => state.deliveryState === "done")) {
      return jiraFailure(origins, `${base}.states`);
    }
    workflows[prefix] = { systemName: "jira", states };
  }
  return { ok: true, value: { credentialSourceKey: sourceKey, workflows } };
};
