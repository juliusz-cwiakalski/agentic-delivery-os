/**
 * Provider configuration parsing and semantic validation (GH-182 F-1, F-2).
 *
 * Pure: consumes already-resolved configuration values and returns typed data or
 * a classified failure. No credential resolution, quota fetch, or state write
 * occurs here (TC-PROV-002 step 4).
 */
import {
  type ConfigValue,
  type CredentialSourceKey,
  PACING_CLASSES,
  PACING_GOAL_PRIORITIES,
  type PacingClass,
  type PacingGoalPriority,
  PROFILE_CAPABILITIES,
  PROVIDER_BUDGET_BASES,
  PROVIDER_BUDGET_SCOPES,
  PROVIDER_COST_CLASSES,
  PROVIDER_DEFAULT_ZONE,
  PROVIDER_QUOTA_DEFAULTS,
  PROVIDER_WATCH_MAPPING_KINDS,
  type ProfileCapability,
  type ProviderBudgetBasis,
  type ProviderBudgetDeclaration,
  type ProviderBudgetScope,
  type ProviderChain,
  type ProviderConfiguration,
  type ProviderCredentialDeclaration,
  type ProviderDescriptor,
  type ProviderEnvRecordPolicy,
  type ProviderErrorCode,
  type ProviderPacingConfiguration,
  type ProviderPacingRung,
  type ProviderPeakDefaults,
  type ProviderPeakWindow,
  type ProviderPreferenceChain,
  type ProviderProfile,
  type ProviderProfileConfiguration,
  type ProviderProfileSeat,
  type ProviderProfileTier,
  type ProviderQuotaPolicy,
  type ProviderWatchMappingKind,
  type ProviderWatchTarget,
} from "#contracts";
import { isZoneNameGrammar, normaliseZoneName, parsePeakDays } from "./peak.js";
import {
  parseProfilePeakPolicy,
  parseProfilePeakWindows,
  resolveEffectivePeakPolicy,
} from "./peak-rules.js";

export type ProviderValidationError = {
  readonly code: Extract<ProviderErrorCode, "provider.chain.invalid" | "provider.chain.empty">;
  readonly detail: string;
  readonly chainName?: string;
  readonly entries?: readonly string[];
};

export type ProviderConfigResult =
  | { readonly ok: true; readonly config: ProviderConfiguration }
  | { readonly ok: false; readonly error: ProviderValidationError };

export type ProviderChainSelection =
  | { readonly ok: true; readonly chain: ProviderChain }
  | { readonly ok: false; readonly error: ProviderValidationError };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * Structural name bounds (NFR-8, remediation 10.4): profile, provider, and
 * seat names are routing data that feed bounded event evidence, so an
 * unbounded name is a validation failure rather than an overflow.
 */
const PROFILE_NAME_MAX_LENGTH = 64;

const invalid = (
  detail: string,
  extra: { readonly chainName?: string; readonly entries?: readonly string[] } = {},
): { readonly ok: false; readonly error: ProviderValidationError } => ({
  ok: false,
  error: {
    code: "provider.chain.invalid",
    detail,
    ...(extra.chainName === undefined ? {} : { chainName: extra.chainName }),
    ...(extra.entries === undefined ? {} : { entries: extra.entries }),
  },
});

const integer = (value: unknown, fallback?: number): number | undefined => {
  if (value === undefined) return fallback;
  return typeof value === "number" && Number.isInteger(value) ? value : undefined;
};

const boolean = (value: unknown, fallback: boolean): boolean | undefined =>
  value === undefined ? fallback : typeof value === "boolean" ? value : undefined;

const string = (value: unknown): string | undefined =>
  typeof value === "string" && value.length > 0 ? value : undefined;

const parsePeak = (value: unknown): ProviderPeakWindow | string => {
  if (!isRecord(value)) return "peak";
  const rawTimezone = value.timezone === undefined ? PROVIDER_DEFAULT_ZONE : value.timezone;
  if (!isZoneNameGrammar(rawTimezone)) return "peak.timezone";
  const timezone = normaliseZoneName(rawTimezone);
  const start = integer(value.startSecondsOfDay);
  const end = integer(value.endSecondsOfDay);
  const buffer = integer(value.bufferSeconds, 0);
  if (start === undefined || start < 0 || start > 86399) return "peak.startSecondsOfDay";
  if (end === undefined || end < 1 || end > 86399) return "peak.endSecondsOfDay";
  if (end <= start) return "peak.endSecondsOfDay";
  if (buffer === undefined || buffer < 0) return "peak.bufferSeconds";
  const days = value.days === undefined ? undefined : parsePeakDays(value.days);
  if (value.days !== undefined && days === undefined) return "peak.days";
  return {
    timezone,
    startSecondsOfDay: start,
    endSecondsOfDay: end,
    bufferSeconds: buffer,
    ...(days === undefined ? {} : { days }),
  };
};

const parseQuota = (value: unknown): ProviderQuotaPolicy | string => {
  if (!isRecord(value)) return "quota";
  const enabled = boolean(value.enabled, true);
  if (enabled === undefined) return "quota.enabled";
  if (!enabled) {
    return {
      enabled: false,
      endpoint: string(value.endpoint) ?? "",
      credentialRef: string(value.credentialRef) ?? "",
      timeoutMs: PROVIDER_QUOTA_DEFAULTS.timeoutMs,
      thresholdPercent: PROVIDER_QUOTA_DEFAULTS.thresholdPercent,
      maxSleepLoops: PROVIDER_QUOTA_DEFAULTS.maxSleepLoops,
      outageParkTtlSeconds: PROVIDER_QUOTA_DEFAULTS.outageParkTtlSeconds,
      credentialParkTtlSeconds: PROVIDER_QUOTA_DEFAULTS.credentialParkTtlSeconds,
      capParkTtlSeconds: PROVIDER_QUOTA_DEFAULTS.capParkTtlSeconds,
    };
  }
  const endpoint = string(value.endpoint);
  const credentialRef = string(value.credentialRef);
  if (endpoint === undefined) return "quota.endpoint";
  if (credentialRef === undefined) return "quota.credentialRef";
  const timeoutMs = integer(value.timeoutMs, PROVIDER_QUOTA_DEFAULTS.timeoutMs);
  const thresholdPercent = integer(
    value.thresholdPercent,
    PROVIDER_QUOTA_DEFAULTS.thresholdPercent,
  );
  const maxSleepLoops = integer(value.maxSleepLoops, PROVIDER_QUOTA_DEFAULTS.maxSleepLoops);
  const outageParkTtlSeconds = integer(
    value.outageParkTtlSeconds,
    PROVIDER_QUOTA_DEFAULTS.outageParkTtlSeconds,
  );
  const credentialParkTtlSeconds = integer(
    value.credentialParkTtlSeconds,
    PROVIDER_QUOTA_DEFAULTS.credentialParkTtlSeconds,
  );
  const capParkTtlSeconds = integer(
    value.capParkTtlSeconds,
    PROVIDER_QUOTA_DEFAULTS.capParkTtlSeconds,
  );
  if (timeoutMs === undefined || timeoutMs < 1) return "quota.timeoutMs";
  if (thresholdPercent === undefined || thresholdPercent < 0 || thresholdPercent > 100)
    return "quota.thresholdPercent";
  if (maxSleepLoops === undefined || maxSleepLoops < 1) return "quota.maxSleepLoops";
  if (outageParkTtlSeconds === undefined || outageParkTtlSeconds < 1)
    return "quota.outageParkTtlSeconds";
  if (credentialParkTtlSeconds === undefined || credentialParkTtlSeconds < 1)
    return "quota.credentialParkTtlSeconds";
  if (capParkTtlSeconds === undefined || capParkTtlSeconds < 1) return "quota.capParkTtlSeconds";
  return {
    enabled,
    endpoint,
    credentialRef,
    timeoutMs,
    thresholdPercent,
    maxSleepLoops,
    outageParkTtlSeconds,
    credentialParkTtlSeconds,
    capParkTtlSeconds,
  };
};

const endpointAllowed = (endpoint: string): boolean => {
  const match = /^https:\/\/([^/?#]+)(?:[/?#]|$)/.exec(endpoint);
  if (match === null) return false;
  const authority = match[1] ?? "";
  return authority.length > 0 && !authority.includes("@") && !/\s/.test(endpoint);
};

const parseEntry = (name: string, value: unknown): ProviderDescriptor | string => {
  if (!isRecord(value)) return `${name}`;
  const costClass = value.class;
  if (
    typeof costClass !== "string" ||
    !(PROVIDER_COST_CLASSES as readonly string[]).includes(costClass)
  )
    return `entries.${name}.class`;
  const enabled = boolean(value.enabled, true);
  if (enabled === undefined) return `entries.${name}.enabled`;
  const peak = value.peak === undefined ? undefined : parsePeak(value.peak);
  if (typeof peak === "string") return `entries.${name}.${peak}`;
  const quota = value.quota === undefined ? undefined : parseQuota(value.quota);
  if (typeof quota === "string") return `entries.${name}.${quota}`;
  return {
    name,
    class: costClass as ProviderDescriptor["class"],
    enabled,
    ...(peak === undefined ? {} : { peak }),
    ...(quota === undefined ? {} : { quota }),
  };
};

/**
 * The load-time credential slot bounds (plan constants, spec OQ-4): the RFC
 * 1035 FQDN upper bound for a `<host>` slot and the declared integration-id
 * bound, plus the per-execution hard bound a declared timeout may not exceed.
 * The suites pin these values through the named constants, never literals.
 */
export const CREDENTIAL_HOST_SLOT_MAX_LENGTH = 253 as const;
export const CREDENTIAL_INTEGRATION_ID_MAX_LENGTH = 64 as const;
export const CREDENTIAL_COMMAND_TIMEOUT_MAX_MS = 30_000 as const;

const CREDENTIAL_HOST_SLOT_PATTERN = /^[A-Za-z0-9.-]+$/;
const CREDENTIAL_INTEGRATION_ID_PATTERN = /^[a-z0-9][a-z0-9_-]*$/;

/** One load-time slot refusal: names the offending slot and the violated rule. */
const credentialSlotRefusal = (
  path: string,
  slot: "host" | "integrationId",
  detail: string,
): string => `${path}.${slot}: ${detail}`;

const validateCredentialSlot = (
  path: string,
  slot: "host" | "integrationId",
  value: string,
): string | undefined => {
  if (value.length === 0) return credentialSlotRefusal(path, slot, "the slot is empty");
  if (value.startsWith("-")) {
    return credentialSlotRefusal(path, slot, "the slot must not start with '-'");
  }
  const bound =
    slot === "host" ? CREDENTIAL_HOST_SLOT_MAX_LENGTH : CREDENTIAL_INTEGRATION_ID_MAX_LENGTH;
  if (value.length > bound) {
    return credentialSlotRefusal(path, slot, `the slot exceeds ${bound} characters`);
  }
  const pattern =
    slot === "host" ? CREDENTIAL_HOST_SLOT_PATTERN : CREDENTIAL_INTEGRATION_ID_PATTERN;
  if (!pattern.test(value)) {
    return credentialSlotRefusal(
      path,
      slot,
      slot === "host"
        ? "the slot allows only [A-Za-z0-9.-]"
        : "the slot allows only [a-z0-9][a-z0-9_-]*",
    );
  }
  return undefined;
};

/**
 * The closed per-style key sets (DM-1): the fields each style requires and the
 * superset it admits, beyond the `style` discriminant itself. `command`'s
 * allowed set adds its one optional field, `timeoutMs`.
 */
const CREDENTIAL_STYLE_KEYS: Readonly<
  Record<string, { readonly required: readonly string[]; readonly allowed: readonly string[] }>
> = {
  literal: { required: ["name"], allowed: ["name"] },
  "environment-prefixed": { required: ["suffix"], allowed: ["suffix"] },
  command: { required: ["program", "args"], allowed: ["program", "args", "timeoutMs"] },
  "harness-store": {
    required: ["harness", "integrationId"],
    allowed: ["harness", "integrationId"],
  },
};

/** Every known source-key field across the four styles (DM-1's vocabulary). */
const CREDENTIAL_SOURCE_KEY_VOCABULARY: readonly string[] = Object.values(
  CREDENTIAL_STYLE_KEYS,
).flatMap((keys) => keys.allowed);

/**
 * The shared source-key validator (DM-1): one validator for the provider
 * credential map and the declarable tracker reference. An unknown style, a
 * missing required field, or a slot-grammar violation refuses by path,
 * failing closed at configuration load. A known source-key field declared on
 * a style that does not admit it refuses by name here at load — it never
 * parses and never silently drops — with the one exemption the DM-5
 * default-merge mechanism requires: `name`, the default declaration's
 * synthesized member, rides every restyled sourceKey. Keys outside the
 * vocabulary stay the config layer's refusal (the raw layer ignores them,
 * GH-374 TC-POL-SEC-002's pinned two-layer semantic).
 */
export const parseCredentialSourceKey = (
  path: string,
  value: unknown,
): CredentialSourceKey | string => {
  if (!isRecord(value)) return `${path}.style`;
  const style = value.style;
  const keys = typeof style === "string" ? CREDENTIAL_STYLE_KEYS[style] : undefined;
  if (keys === undefined) return `${path}.style`;
  for (const key of Object.keys(value)) {
    // `name` is exempt from the wrong-style refusal: it is the one member the
    // delivered configuration layer synthesizes onto a declared sourceKey —
    // the DM-5 default declaration (defaults.ts: the literal tracker and
    // credential defaults) deep-merges with every user restyling at the same
    // path, so a declared command/harness-store sourceKey legitimately carries
    // the default's `name` beside its own keys (TC-COMP-001 / AC-F1-1 resolve
    // exactly that merged shape through the real composition). Refusing it
    // would refuse every restyled declaration, not an operator error. Flagged
    // for review: the cleaner long-term semantic — origins-aware trimming at
    // the composition edge, or replace-on-style-change merge in the config
    // layer — is outside this phase's declared scope.
    if (key === "style" || key === "name" || !CREDENTIAL_SOURCE_KEY_VOCABULARY.includes(key)) {
      continue;
    }
    if (!keys.allowed.includes(key)) {
      return `${path}.${key}: the ${style} style does not admit ${key}`;
    }
  }
  for (const requiredField of keys.required) {
    if (value[requiredField] === undefined) return `${path}.${requiredField}`;
  }
  if (style === "literal") {
    const keyName = string(value.name);
    if (keyName === undefined) return `${path}.name`;
    return { style: "literal", name: keyName };
  }
  if (style === "environment-prefixed") {
    const suffix = string(value.suffix);
    if (suffix === undefined) return `${path}.suffix`;
    return { style: "environment-prefixed", suffix };
  }
  if (style === "command") {
    const program = string(value.program);
    if (program === undefined) return `${path}.program`;
    if (!program.startsWith("/")) {
      return `${path}.program: the program path must be absolute`;
    }
    const rawArgs = value.args;
    if (!Array.isArray(rawArgs) || rawArgs.length === 0) return `${path}.args`;
    const args: string[] = [];
    for (const arg of rawArgs) {
      if (typeof arg !== "string") return `${path}.args`;
      args.push(arg);
    }
    // The host slot grammar is closed at load, table-independently: a
    // `--hostname` flag's value must satisfy the host grammar wherever it
    // appears in the declared argv.
    for (const [index, arg] of args.entries()) {
      if (arg !== "--hostname") continue;
      const host = args[index + 1];
      if (host === undefined) return credentialSlotRefusal(path, "host", "the slot is empty");
      const slotFailure = validateCredentialSlot(path, "host", host);
      if (slotFailure !== undefined) return slotFailure;
    }
    let timeoutMs: number | undefined;
    if (value.timeoutMs !== undefined) {
      const requested = integer(value.timeoutMs);
      if (requested === undefined || requested <= 0) return `${path}.timeoutMs`;
      if (requested > CREDENTIAL_COMMAND_TIMEOUT_MAX_MS) {
        return `${path}.timeoutMs: the declared timeout exceeds the ${CREDENTIAL_COMMAND_TIMEOUT_MAX_MS} ms hard bound`;
      }
      timeoutMs = requested;
    }
    return {
      style: "command",
      program,
      args,
      ...(timeoutMs === undefined ? {} : { timeoutMs }),
    };
  }
  const harness = string(value.harness);
  if (harness === undefined) return `${path}.harness`;
  const integrationId = string(value.integrationId);
  if (integrationId === undefined) return `${path}.integrationId`;
  const slotFailure = validateCredentialSlot(path, "integrationId", integrationId);
  if (slotFailure !== undefined) return slotFailure;
  return { style: "harness-store", harness, integrationId };
};

const parseCredential = (name: string, value: unknown): ProviderCredentialDeclaration | string => {
  if (!isRecord(value) || !isRecord(value.sourceKey)) return `credentials.${name}.sourceKey`;
  const sourceKey = parseCredentialSourceKey(`credentials.${name}.sourceKey`, value.sourceKey);
  if (typeof sourceKey === "string") return sourceKey;
  return { sourceKey };
};

const parseChain = (name: string, value: unknown): ProviderChain | string => {
  if (!isRecord(value)) return `chains.${name}`;
  const entries = value.entries;
  if (!Array.isArray(entries)) return `chains.${name}.entries`;
  const names: string[] = [];
  for (const entry of entries) {
    if (typeof entry !== "string" || entry.length === 0) return `chains.${name}.entries`;
    names.push(entry);
  }
  const allowPaidFallback = boolean(value.allowPaidFallback, false);
  if (allowPaidFallback === undefined) return `chains.${name}.allowPaidFallback`;
  return { name, entries: names, allowPaidFallback };
};

const PROVIDER_BUDGET_KEYS = [
  "enabled",
  "scope",
  "basis",
  "ceiling",
  "windowSeconds",
  "entries",
] as const;

/**
 * Parse and semantically validate the declared `provider.budgets` record map
 * (GH-350 F-2, DM-2, AC-F2-1). Fail-closed and field-naming: an unknown scope or
 * basis, a non-positive ceiling or window, a `windowSeconds` on a ticket scope
 * (or its absence on a window scope), an undeclared or empty `entries` list, or
 * an unknown child key returns the offending field path. No partial evaluation
 * escapes because the caller turns the path into `provider.chain.invalid`.
 */
export const parseProviderBudgets = (
  value: unknown,
  entries: Readonly<Record<string, ProviderDescriptor>>,
): Record<string, ProviderBudgetDeclaration> | string => {
  if (!isRecord(value)) return "provider.budgets";
  const budgets: Record<string, ProviderBudgetDeclaration> = Object.create(null);
  for (const [name, raw] of Object.entries(value)) {
    const path = `provider.budgets.${name}`;
    if (name.length === 0) return "provider.budgets";
    if (!isRecord(raw)) return path;
    for (const key of Object.keys(raw)) {
      if (!(PROVIDER_BUDGET_KEYS as readonly string[]).includes(key)) return `${path}.${key}`;
    }
    const enabled = boolean(raw.enabled, true);
    if (enabled === undefined) return `${path}.enabled`;
    if (
      typeof raw.scope !== "string" ||
      !(PROVIDER_BUDGET_SCOPES as readonly string[]).includes(raw.scope)
    ) {
      return `${path}.scope`;
    }
    if (
      typeof raw.basis !== "string" ||
      !(PROVIDER_BUDGET_BASES as readonly string[]).includes(raw.basis)
    ) {
      return `${path}.basis`;
    }
    if (typeof raw.ceiling !== "number" || !Number.isFinite(raw.ceiling) || raw.ceiling <= 0) {
      return `${path}.ceiling`;
    }
    const scope = raw.scope as ProviderBudgetScope;
    let windowSeconds: number | undefined;
    if (scope === "window") {
      if (
        typeof raw.windowSeconds !== "number" ||
        !Number.isInteger(raw.windowSeconds) ||
        raw.windowSeconds <= 0
      ) {
        return `${path}.windowSeconds`;
      }
      windowSeconds = raw.windowSeconds;
    } else if (raw.windowSeconds !== undefined) {
      return `${path}.windowSeconds`;
    }
    let governedEntries: readonly string[] | undefined;
    if (raw.entries !== undefined) {
      if (!Array.isArray(raw.entries) || raw.entries.length === 0) return `${path}.entries`;
      const names: string[] = [];
      for (const entry of raw.entries) {
        if (typeof entry !== "string" || entry.length === 0 || entries[entry] === undefined) {
          return `${path}.entries`;
        }
        names.push(entry);
      }
      governedEntries = names;
    }
    budgets[name] = {
      enabled,
      scope,
      basis: raw.basis as ProviderBudgetBasis,
      ceiling: raw.ceiling,
      ...(windowSeconds === undefined ? {} : { windowSeconds }),
      ...(governedEntries === undefined ? {} : { entries: governedEntries }),
    };
  }
  return budgets;
};

/** Parse a resolved `provider` branch into typed configuration. */
export const parseProviderConfiguration = (values: unknown): ProviderConfigResult => {
  if (values === undefined || values === null) {
    return { ok: true, config: { credentials: {}, entries: {}, chains: {} } };
  }
  if (!isRecord(values)) return invalid("provider");
  const provider = values.provider;
  if (provider === undefined) {
    return { ok: true, config: { credentials: {}, entries: {}, chains: {} } };
  }
  if (!isRecord(provider)) return invalid("provider");
  const credentials: Record<string, ProviderCredentialDeclaration> = {};
  if (provider.credentials !== undefined) {
    if (!isRecord(provider.credentials)) return invalid("provider.credentials");
    for (const [name, value] of Object.entries(provider.credentials)) {
      const parsed = parseCredential(name, value);
      if (typeof parsed === "string") return invalid(parsed);
      credentials[name] = parsed;
    }
  }
  const entries: Record<string, ProviderDescriptor> = {};
  if (provider.entries !== undefined) {
    if (!isRecord(provider.entries)) return invalid("provider.entries");
    for (const [name, value] of Object.entries(provider.entries)) {
      const parsed = parseEntry(name, value);
      if (typeof parsed === "string") return invalid(parsed);
      entries[name] = parsed;
    }
  }
  const chains: Record<string, ProviderChain> = {};
  if (provider.chains !== undefined) {
    if (!isRecord(provider.chains)) return invalid("provider.chains");
    for (const [name, value] of Object.entries(provider.chains)) {
      const parsed = parseChain(name, value);
      if (typeof parsed === "string") return invalid(parsed);
      chains[name] = parsed;
    }
  }
  const defaultChain =
    provider.defaultChain === undefined ? undefined : string(provider.defaultChain);
  if (provider.defaultChain !== undefined && defaultChain === undefined)
    return invalid("provider.defaultChain");
  let budgets: Record<string, ProviderBudgetDeclaration> | undefined;
  if (provider.budgets !== undefined) {
    const parsedBudgets = parseProviderBudgets(provider.budgets, entries);
    if (typeof parsedBudgets === "string") return invalid(parsedBudgets);
    budgets = parsedBudgets;
  }
  let peakDefaults: Record<string, ProviderPeakDefaults> | undefined;
  if (provider.peakDefaults !== undefined) {
    if (!isRecord(provider.peakDefaults)) return invalid("provider.peakDefaults");
    peakDefaults = {};
    for (const [name, value] of Object.entries(provider.peakDefaults)) {
      if (name.length === 0) return invalid("peakDefaults");
      const parsed = parseProfilePeakWindows(value, `peakDefaults.${name}`);
      if (!parsed.ok) return invalid(parsed.failure.field);
      peakDefaults[name] = {
        graceSeconds: parsed.rules.graceSecondsDefault,
        windows: parsed.rules.windows,
      };
    }
  }
  return {
    ok: true,
    config: {
      ...(defaultChain === undefined ? {} : { defaultChain }),
      credentials,
      entries,
      chains,
      ...(budgets === undefined ? {} : { budgets }),
      ...(peakDefaults === undefined ? {} : { peakDefaults }),
    },
  };
};

const checkEntryRelations = (
  chain: ProviderChain,
  entries: Readonly<Record<string, ProviderDescriptor>>,
): ProviderValidationError | undefined => {
  const seen = new Set<string>();
  let paidSeen = false;
  const offending: string[] = [];
  for (const name of chain.entries) {
    const descriptor = entries[name];
    if (descriptor === undefined) {
      return {
        code: "provider.chain.invalid",
        detail: `chain ${chain.name} references unknown provider ${name}`,
        chainName: chain.name,
        entries: [name],
      };
    }
    if (seen.has(name)) {
      return {
        code: "provider.chain.invalid",
        detail: `chain ${chain.name} lists provider ${name} more than once`,
        chainName: chain.name,
        entries: [name],
      };
    }
    seen.add(name);
    if (descriptor.class === "pay-per-token") paidSeen = true;
    else if (paidSeen) offending.push(name);
  }
  if (offending.length > 0) {
    return {
      code: "provider.chain.invalid",
      detail: `chain ${chain.name} places subscription entries after pay-per-token entries`,
      chainName: chain.name,
      entries: offending,
    };
  }
  return undefined;
};

const checkDescriptorRelations = (
  descriptor: ProviderDescriptor,
  credentials: Readonly<Record<string, ProviderCredentialDeclaration>>,
): ProviderValidationError | undefined => {
  const quota = descriptor.quota;
  if (quota === undefined) return undefined;
  // A disabled quota policy is inert: both endpoint and credential-reference
  // relational checks are skipped, so `quota.enabled: false` never fails with
  // the misleading "references unknown credential" detail (review R4).
  if (!quota.enabled) return undefined;
  if (credentials[quota.credentialRef] === undefined) {
    return {
      code: "provider.chain.invalid",
      detail: `provider ${descriptor.name} references unknown credential ${quota.credentialRef}`,
      entries: [descriptor.name],
    };
  }
  if (!endpointAllowed(quota.endpoint)) {
    return {
      code: "provider.chain.invalid",
      detail: `provider ${descriptor.name} quota endpoint must be HTTPS without userinfo`,
      entries: [descriptor.name],
    };
  }
  return undefined;
};

const checkBudgetRelations = (
  config: ProviderConfiguration,
): ProviderValidationError | undefined => {
  for (const [name, budget] of Object.entries(config.budgets ?? {})) {
    const path = `provider.budgets.${name}`;
    if (!(PROVIDER_BUDGET_SCOPES as readonly string[]).includes(budget.scope)) {
      return invalid(`${path}.scope`).error;
    }
    if (!(PROVIDER_BUDGET_BASES as readonly string[]).includes(budget.basis)) {
      return invalid(`${path}.basis`).error;
    }
    if (
      typeof budget.ceiling !== "number" ||
      !Number.isFinite(budget.ceiling) ||
      budget.ceiling <= 0
    ) {
      return invalid(`${path}.ceiling`).error;
    }
    if (budget.scope === "window") {
      if (
        typeof budget.windowSeconds !== "number" ||
        !Number.isInteger(budget.windowSeconds) ||
        budget.windowSeconds <= 0
      ) {
        return invalid(`${path}.windowSeconds`).error;
      }
    } else if (budget.windowSeconds !== undefined) {
      return invalid(`${path}.windowSeconds`).error;
    }
    if (budget.entries !== undefined) {
      if (budget.entries.length === 0) return invalid(`${path}.entries`).error;
      for (const entry of budget.entries) {
        if (config.entries[entry] === undefined) return invalid(`${path}.entries`).error;
      }
    }
  }
  return undefined;
};

/** Validate every relational rule the schema cannot express (TC-PROV-002). */
export const validateProviderConfiguration = (
  config: ProviderConfiguration,
): ProviderValidationError | undefined => {
  const budgetFailure = checkBudgetRelations(config);
  if (budgetFailure !== undefined) return budgetFailure;
  for (const descriptor of Object.values(config.entries)) {
    const failure = checkDescriptorRelations(descriptor, config.credentials);
    if (failure !== undefined) return failure;
  }
  for (const chain of Object.values(config.chains)) {
    if (chain.entries.length === 0) {
      return {
        code: "provider.chain.empty",
        detail: `chain ${chain.name} has no entries`,
        chainName: chain.name,
      };
    }
    const failure = checkEntryRelations(chain, config.entries);
    if (failure !== undefined) return failure;
  }
  if (config.defaultChain !== undefined && config.chains[config.defaultChain] === undefined) {
    return {
      code: "provider.chain.invalid",
      detail: `default chain ${config.defaultChain} is not declared`,
      chainName: config.defaultChain,
    };
  }
  return undefined;
};

/** Validate then select the requested (or default) chain. */
export const selectProviderChain = (
  config: ProviderConfiguration,
  requested?: string,
): ProviderChainSelection => {
  const validation = validateProviderConfiguration(config);
  if (validation !== undefined) return { ok: false, error: validation };
  const name = requested ?? config.defaultChain;
  if (name === undefined) {
    return {
      ok: false,
      error: {
        code: "provider.chain.empty",
        detail: "--chain is required because no provider.defaultChain is declared",
      },
    };
  }
  const chain = config.chains[name];
  if (chain === undefined) {
    return {
      ok: false,
      error: {
        code: "provider.chain.empty",
        detail: `provider chain ${name} is not declared`,
        chainName: name,
      },
    };
  }
  if (chain.entries.length === 0) {
    return {
      ok: false,
      error: {
        code: "provider.chain.empty",
        detail: `provider chain ${name} has no entries`,
        chainName: name,
      },
    };
  }
  return { ok: true, chain };
};

/** A convenience wrapper for resolved `ConfigValue` trees. */
export const parseAndValidateProviderConfiguration = (
  values: ConfigValue | undefined,
): ProviderConfigResult => {
  const parsed = parseProviderConfiguration(values);
  if (!parsed.ok) return parsed;
  const failure = validateProviderConfiguration(parsed.config);
  return failure === undefined ? parsed : { ok: false, error: failure };
};

/* ------------------------------------------------------------------------- *
 * GH-234 — the typed `provider.profiles` branch (F-1, DM-1..DM-5).
 *
 * Pure: parsing and validation perform no credential resolution, probe, or
 * state write. Every failure is a classified configuration identity naming the
 * offending field, profile, tier, or chain entry; no partial decision escapes.
 * ------------------------------------------------------------------------- */

export type ProfileValidationErrorCode = "provider.profile.absent" | "provider.profile.invalid";

export type ProfileValidationError = {
  readonly code: ProfileValidationErrorCode;
  readonly detail: string;
  readonly field?: string;
};

export type ProfileConfigResult =
  | { readonly ok: true; readonly config: ProviderProfileConfiguration }
  | { readonly ok: false; readonly error: ProfileValidationError };

const profileInvalid = (detail: string, field?: string): ProfileConfigResult => ({
  ok: false,
  error: {
    code: "provider.profile.invalid",
    detail,
    ...(field === undefined ? {} : { field }),
  },
});

const exactKeys = (
  value: Readonly<Record<string, unknown>>,
  allowed: readonly string[],
  path: string,
): ProfileConfigResult | undefined => {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) return profileInvalid(`${path}.${key} is not declared`, path);
  }
  return undefined;
};

const nonEmptyString = (value: unknown): string | undefined =>
  typeof value === "string" && value.length > 0 ? value : undefined;

const finitePercentage = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100
    ? value
    : undefined;

const positiveInteger = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isInteger(value) && value > 0 ? value : undefined;

const parseTier = (name: string, value: unknown): ProviderProfileTier | ProfileConfigResult => {
  if (name.length === 0) return profileInvalid("provider.profiles.tiers name is empty");
  if (!isRecord(value)) return profileInvalid(`tiers.${name} must be an object`, name);
  const extra = exactKeys(value, ["description"], `tiers.${name}`);
  if (extra !== undefined) return extra;
  const description =
    value.description === undefined ? undefined : nonEmptyString(value.description);
  if (value.description !== undefined && description === undefined) {
    return profileInvalid(`tiers.${name}.description must be a non-empty string`, `tiers.${name}`);
  }
  return { name, ...(description === undefined ? {} : { description }) };
};

const parseSeat = (name: string, value: unknown): ProviderProfileSeat | ProfileConfigResult => {
  if (name.length === 0) return profileInvalid("provider.profiles.seats name is empty");
  if (name.length > PROFILE_NAME_MAX_LENGTH) {
    return profileInvalid(
      `provider.profiles.seats name exceeds ${PROFILE_NAME_MAX_LENGTH} characters`,
    );
  }
  if (!isRecord(value)) return profileInvalid(`seat ${name} must be an object`, name);
  const extra = exactKeys(
    value,
    ["model", "pacingClass", "capability", "envName"],
    `seats.${name}`,
  );
  if (extra !== undefined) return extra;
  const model = nonEmptyString(value.model);
  if (model === undefined) return profileInvalid(`seats.${name}.model is required`, name);
  const pacingClass = value.pacingClass;
  if (
    typeof pacingClass !== "string" ||
    !(PACING_CLASSES as readonly string[]).includes(pacingClass)
  ) {
    return profileInvalid(`seats.${name}.pacingClass must be judgment or execution`, name);
  }
  const capability = value.capability;
  if (
    typeof capability !== "string" ||
    !(PROFILE_CAPABILITIES as readonly string[]).includes(capability)
  ) {
    return profileInvalid(`seats.${name}.capability must be vision-capable or text-only`, name);
  }
  const envName = value.envName === undefined ? undefined : nonEmptyString(value.envName);
  if (value.envName !== undefined && envName === undefined) {
    return profileInvalid(`seats.${name}.envName must be a non-empty string`, name);
  }
  return {
    model,
    pacingClass: pacingClass as PacingClass,
    capability: capability as ProfileCapability,
    ...(envName === undefined ? {} : { envName }),
  };
};

const parseProfile = (name: string, value: unknown): ProviderProfile | ProfileConfigResult => {
  if (name.length === 0) return profileInvalid("provider.profiles.profiles name is empty");
  if (name.length > PROFILE_NAME_MAX_LENGTH) {
    return profileInvalid(
      `provider.profiles.profiles name exceeds ${PROFILE_NAME_MAX_LENGTH} characters`,
    );
  }
  if (!isRecord(value)) return profileInvalid(`profiles.${name} must be an object`, name);
  const extra = exactKeys(
    value,
    ["tier", "providers", "seats", "agentOverrides", "peakWindows", "peakPolicy"],
    `profiles.${name}`,
  );
  if (extra !== undefined) return extra;
  const tier = nonEmptyString(value.tier);
  if (tier === undefined) return profileInvalid(`profiles.${name}.tier is required`, name);
  if (!Array.isArray(value.providers)) {
    return profileInvalid(`profiles.${name}.providers must be a list`, name);
  }
  const providers: string[] = [];
  for (const providerName of value.providers) {
    if (typeof providerName !== "string" || providerName.length === 0) {
      return profileInvalid(`profiles.${name}.providers has an invalid entry`, name);
    }
    if (providerName.length > PROFILE_NAME_MAX_LENGTH) {
      return profileInvalid(
        `profiles.${name}.providers entry exceeds ${PROFILE_NAME_MAX_LENGTH} characters`,
        name,
      );
    }
    providers.push(providerName);
  }
  if (providers.length === 0) {
    return profileInvalid(`profiles.${name}.providers must not be empty`, name);
  }
  if (!isRecord(value.seats)) return profileInvalid(`profiles.${name}.seats is required`, name);
  const seats: Record<string, ProviderProfileSeat> = {};
  for (const [seatName, seatValue] of Object.entries(value.seats)) {
    const seat = parseSeat(seatName, seatValue);
    if ("ok" in seat) return seat;
    seats[seatName] = seat;
  }
  if (Object.keys(seats).length === 0) {
    return profileInvalid(`profiles.${name}.seats must not be empty`, name);
  }
  const agentOverrides: Record<string, string> = {};
  if (value.agentOverrides !== undefined) {
    if (!isRecord(value.agentOverrides)) {
      return profileInvalid(`profiles.${name}.agentOverrides must be a record`, name);
    }
    for (const [agent, seatName] of Object.entries(value.agentOverrides)) {
      if (typeof seatName !== "string" || seats[seatName] === undefined) {
        return profileInvalid(
          `profiles.${name}.agentOverrides.${agent} references unknown seat ${String(seatName)}`,
          name,
        );
      }
      agentOverrides[agent] = seatName;
    }
  }
  // GH-529 DEC-02: the declared profile peak policy parses fail-closed; an
  // override is a full replacement for inherited defaults, while legacy
  // `peakWindows` stays accepted and refused alongside an override.
  const peakPolicyParsed =
    value.peakPolicy === undefined
      ? undefined
      : parseProfilePeakPolicy(value.peakPolicy, `profiles.${name}.peakPolicy`);
  if (peakPolicyParsed !== undefined && !peakPolicyParsed.ok) {
    return profileInvalid(peakPolicyParsed.failure.detail, peakPolicyParsed.failure.field);
  }
  const peakPolicy = peakPolicyParsed?.ok === true ? peakPolicyParsed.policy : undefined;
  if (peakPolicy?.override !== undefined && value.peakWindows !== undefined) {
    return profileInvalid(
      `profiles.${name}.peakPolicy cannot declare both override and peakWindows`,
      `profiles.${name}.peakPolicy`,
    );
  }
  // GH-294 F-2/DM-3: declared peak-window rules parse and validate fail-closed
  // here, so an invalid rule set can never reach the window watcher; a profile
  // without the branch keeps the delivered shape (no peak enforcement).
  const peakWindows =
    value.peakWindows === undefined ? undefined : parseProfilePeakWindows(value.peakWindows);
  if (peakWindows !== undefined && !peakWindows.ok) {
    return profileInvalid(peakWindows.failure.detail, peakWindows.failure.field);
  }
  const rules = peakWindows?.ok === true ? peakWindows.rules : undefined;
  return {
    name,
    tier,
    providers,
    seats,
    agentOverrides,
    ...(rules === undefined ? {} : { peakWindows: rules }),
    ...(peakPolicy === undefined ? {} : { peakPolicy }),
  };
};

const parsePreferenceChain = (value: unknown): ProviderPreferenceChain | ProfileConfigResult => {
  if (!isRecord(value))
    return profileInvalid("preferenceChain must be an object", "preferenceChain");
  const extra = exactKeys(value, ["base", "fallbacks"], "preferenceChain");
  if (extra !== undefined) return extra;
  const base = nonEmptyString(value.base);
  if (base === undefined)
    return profileInvalid("preferenceChain.base is required", "preferenceChain");
  const fallbacks: string[] = [];
  if (value.fallbacks !== undefined) {
    if (!Array.isArray(value.fallbacks)) {
      return profileInvalid("preferenceChain.fallbacks must be a list", "preferenceChain");
    }
    for (const entry of value.fallbacks) {
      if (typeof entry !== "string" || entry.length === 0) {
        return profileInvalid("preferenceChain.fallbacks has an invalid entry", "preferenceChain");
      }
      fallbacks.push(entry);
    }
  }
  const order = [base, ...fallbacks];
  if (new Set(order).size !== order.length) {
    return profileInvalid("preferenceChain contains a duplicate profile", "preferenceChain");
  }
  return { base, fallbacks, order };
};

const parseRung = (name: string, value: unknown): ProviderPacingRung | ProfileConfigResult => {
  if (name.length === 0) return profileInvalid("provider.profiles.pacing.rungs name is empty");
  if (!isRecord(value)) return profileInvalid(`pacing.rungs.${name} must be an object`, name);
  const extra = exactKeys(value, ["thresholdPercent", "executionModel"], `pacing.rungs.${name}`);
  if (extra !== undefined) return extra;
  const thresholdPercent = finitePercentage(value.thresholdPercent);
  if (thresholdPercent === undefined) {
    return profileInvalid(`pacing.rungs.${name}.thresholdPercent must be 0..100`, name);
  }
  const executionModel = nonEmptyString(value.executionModel);
  if (executionModel === undefined) {
    return profileInvalid(`pacing.rungs.${name}.executionModel is required`, name);
  }
  return { name, thresholdPercent, executionModel };
};

const parsePacing = (value: unknown): ProviderPacingConfiguration | ProfileConfigResult => {
  if (!isRecord(value)) return profileInvalid("pacing must be an object", "pacing");
  const extra = exactKeys(value, ["goalPriorities", "tailThresholdPercent", "rungs"], "pacing");
  if (extra !== undefined) return extra;
  const goalPriorities: PacingGoalPriority[] = [];
  if (value.goalPriorities !== undefined) {
    if (!Array.isArray(value.goalPriorities)) {
      return profileInvalid("pacing.goalPriorities must be a list", "pacing");
    }
    for (const entry of value.goalPriorities) {
      if (
        typeof entry !== "string" ||
        !(PACING_GOAL_PRIORITIES as readonly string[]).includes(entry)
      ) {
        return profileInvalid(
          `pacing.goalPriorities contains unknown priority ${String(entry)}`,
          "pacing",
        );
      }
      goalPriorities.push(entry as PacingGoalPriority);
    }
    if (new Set(goalPriorities).size !== goalPriorities.length) {
      return profileInvalid("pacing.goalPriorities contains a duplicate priority", "pacing");
    }
  }
  const tailThresholdPercent =
    value.tailThresholdPercent === undefined ? 100 : finitePercentage(value.tailThresholdPercent);
  if (tailThresholdPercent === undefined) {
    return profileInvalid("pacing.tailThresholdPercent must be 0..100", "pacing");
  }
  const rungs: Record<string, ProviderPacingRung> = {};
  if (value.rungs !== undefined) {
    if (!isRecord(value.rungs)) return profileInvalid("pacing.rungs must be a record", "pacing");
    for (const [name, rungValue] of Object.entries(value.rungs)) {
      const rung = parseRung(name, rungValue);
      if ("ok" in rung) return rung;
      rungs[name] = rung;
    }
  }
  return { goalPriorities, tailThresholdPercent, rungs };
};

const parseWatchTarget = (
  name: string,
  value: unknown,
): ProviderWatchTarget | ProfileConfigResult => {
  if (!isRecord(value)) return profileInvalid(`watch.${name} must be an object`, name);
  const extra = exactKeys(
    value,
    [
      "mapping",
      "endpoint",
      "credentialRef",
      "floor",
      "thresholdPercent",
      "maxAgeSeconds",
      "currency",
      "headroomPercent",
      "expirePercent",
      "burnWindowSeconds",
    ],
    `watch.${name}`,
  );
  if (extra !== undefined) return extra;
  const mapping = value.mapping;
  if (
    typeof mapping !== "string" ||
    !(PROVIDER_WATCH_MAPPING_KINDS as readonly string[]).includes(mapping)
  ) {
    return profileInvalid(`watch.${name}.mapping is not a declared mapping kind`, name);
  }
  const endpoint = nonEmptyString(value.endpoint);
  if (endpoint === undefined) return profileInvalid(`watch.${name}.endpoint is required`, name);
  if (!endpointAllowed(endpoint)) {
    return profileInvalid(`watch.${name}.endpoint must be HTTPS without userinfo`, name);
  }
  const credentialRef = nonEmptyString(value.credentialRef);
  if (credentialRef === undefined) {
    return profileInvalid(`watch.${name}.credentialRef is required`, name);
  }
  const floor = value.floor === undefined ? undefined : value.floor;
  if (floor !== undefined && (typeof floor !== "number" || !Number.isFinite(floor) || floor < 0)) {
    return profileInvalid(`watch.${name}.floor must be a non-negative number`, name);
  }
  const thresholdPercent =
    value.thresholdPercent === undefined ? undefined : finitePercentage(value.thresholdPercent);
  if (value.thresholdPercent !== undefined && thresholdPercent === undefined) {
    return profileInvalid(`watch.${name}.thresholdPercent must be 0..100`, name);
  }
  // The freshness bound is carried, never interpreted here (GH-350 F-7): the
  // configuration schema owns its type and the watch producer owns its value
  // rules, so this parser neither defaults nor refuses it. The structural
  // narrowing keeps a non-number off the typed target; a string is already
  // refused by the configuration schema before this parser runs.
  const maxAgeSeconds = typeof value.maxAgeSeconds === "number" ? value.maxAgeSeconds : undefined;
  const headroomPercent =
    value.headroomPercent === undefined ? undefined : integer(value.headroomPercent);
  if (
    value.headroomPercent !== undefined &&
    (headroomPercent === undefined || headroomPercent < 1 || headroomPercent > 99)
  ) {
    return profileInvalid(
      `provider.profiles.watch.${name}.headroomPercent must be an integer 1..99`,
      `watch.${name}.headroomPercent`,
    );
  }
  const effectiveHeadroomPercent = headroomPercent ?? 80;
  const expirePercent =
    value.expirePercent === undefined ? undefined : integer(value.expirePercent);
  const invalidExplicitExpire =
    value.expirePercent !== undefined &&
    (expirePercent === undefined ||
      expirePercent < 0 ||
      expirePercent > 99 ||
      expirePercent > effectiveHeadroomPercent);
  const defaultExpireExceedsHeadroom =
    value.expirePercent === undefined && 50 > effectiveHeadroomPercent;
  if (invalidExplicitExpire || defaultExpireExceedsHeadroom) {
    return profileInvalid(
      `provider.profiles.watch.${name}.expirePercent must be an integer 0..99 and <= headroomPercent (${effectiveHeadroomPercent})`,
      `watch.${name}.expirePercent`,
    );
  }
  const burnWindowSeconds =
    value.burnWindowSeconds === undefined ? undefined : positiveInteger(value.burnWindowSeconds);
  if (value.burnWindowSeconds !== undefined && burnWindowSeconds === undefined) {
    return profileInvalid(
      `provider.profiles.watch.${name}.burnWindowSeconds must be a positive integer`,
      `watch.${name}.burnWindowSeconds`,
    );
  }
  const currency = value.currency === undefined ? undefined : nonEmptyString(value.currency);
  if (value.currency !== undefined && (currency === undefined || !/^[A-Z]{3}$/.test(currency))) {
    return profileInvalid(
      `watch.${name}.currency must be a 3-letter uppercase code`,
      `watch.${name}.currency`,
    );
  }
  return {
    mapping: mapping as ProviderWatchMappingKind,
    endpoint,
    credentialRef,
    ...(floor === undefined ? {} : { floor }),
    ...(thresholdPercent === undefined ? {} : { thresholdPercent }),
    ...(maxAgeSeconds === undefined ? {} : { maxAgeSeconds }),
    ...(headroomPercent === undefined ? {} : { headroomPercent }),
    ...(expirePercent === undefined ? {} : { expirePercent }),
    ...(burnWindowSeconds === undefined ? {} : { burnWindowSeconds }),
    ...(currency === undefined ? {} : { currency }),
  };
};

const parseEnvRecordPolicy = (value: unknown): ProviderEnvRecordPolicy | ProfileConfigResult => {
  if (!isRecord(value)) return profileInvalid("envRecord must be an object", "envRecord");
  const extra = exactKeys(
    value,
    ["header", "namePattern", "maxBytes", "maxLineBytes", "maxRecords"],
    "envRecord",
  );
  if (extra !== undefined) return extra;
  const header = value.header === undefined ? undefined : nonEmptyString(value.header);
  if (value.header !== undefined && header === undefined) {
    return profileInvalid("envRecord.header must be a non-empty string", "envRecord");
  }
  if (header !== undefined && /[\r\n\0]/.test(header)) {
    return profileInvalid("envRecord.header must not contain LF, CR, or NUL", "envRecord");
  }
  const namePattern =
    value.namePattern === undefined ? undefined : nonEmptyString(value.namePattern);
  if (value.namePattern !== undefined && namePattern === undefined) {
    return profileInvalid("envRecord.namePattern must be a non-empty string", "envRecord");
  }
  if (namePattern !== undefined) {
    try {
      new RegExp(namePattern);
    } catch {
      return profileInvalid("envRecord.namePattern is not a valid regular expression", "envRecord");
    }
  }
  const positive = (field: "maxBytes" | "maxLineBytes" | "maxRecords"): number | undefined => {
    const raw = value[field];
    return raw === undefined ? undefined : positiveInteger(raw);
  };
  const maxBytes = positive("maxBytes");
  const maxLineBytes = positive("maxLineBytes");
  const maxRecords = positive("maxRecords");
  if (value.maxBytes !== undefined && maxBytes === undefined) {
    return profileInvalid("envRecord.maxBytes must be a positive integer", "envRecord");
  }
  if (value.maxLineBytes !== undefined && maxLineBytes === undefined) {
    return profileInvalid("envRecord.maxLineBytes must be a positive integer", "envRecord");
  }
  if (value.maxRecords !== undefined && maxRecords === undefined) {
    return profileInvalid("envRecord.maxRecords must be a positive integer", "envRecord");
  }
  return {
    ...(header === undefined ? {} : { header }),
    ...(namePattern === undefined ? {} : { namePattern }),
    ...(maxBytes === undefined ? {} : { maxBytes }),
    ...(maxLineBytes === undefined ? {} : { maxLineBytes }),
    ...(maxRecords === undefined ? {} : { maxRecords }),
  };
};

/**
 * Parse the resolved `provider.profiles` branch. Unknown keys, malformed
 * shapes, and closed-set violations fail closed; the empty branch parses to an
 * empty configuration and is refused later by `validateProfileConfiguration`.
 */
export const parseProfileConfiguration = (values: unknown): ProfileConfigResult => {
  const empty: ProviderProfileConfiguration = {
    tiers: {},
    profiles: {},
  };
  const branch =
    isRecord(values) && isRecord(values.provider) ? values.provider.profiles : undefined;
  if (branch === undefined || branch === null) return { ok: true, config: empty };
  if (!isRecord(branch)) return profileInvalid("provider.profiles must be an object", "profiles");
  const extra = exactKeys(
    branch,
    ["tiers", "profiles", "preferenceChain", "pacing", "watch", "envRecord"],
    "profiles",
  );
  if (extra !== undefined) return extra;

  const tiers: Record<string, ProviderProfileTier> = {};
  if (branch.tiers !== undefined) {
    if (!isRecord(branch.tiers)) return profileInvalid("profiles.tiers must be a record", "tiers");
    for (const [name, tierValue] of Object.entries(branch.tiers)) {
      const tier = parseTier(name, tierValue);
      if ("ok" in tier) return tier;
      tiers[name] = tier;
    }
  }
  const profiles: Record<string, ProviderProfile> = {};
  if (branch.profiles !== undefined) {
    if (!isRecord(branch.profiles)) {
      return profileInvalid("profiles.profiles must be a record", "profiles");
    }
    for (const [name, profileValue] of Object.entries(branch.profiles)) {
      const profile = parseProfile(name, profileValue);
      if ("ok" in profile) return profile;
      profiles[name] = profile;
    }
  }
  const preferenceChain =
    branch.preferenceChain === undefined ? undefined : parsePreferenceChain(branch.preferenceChain);
  if (preferenceChain !== undefined && "ok" in preferenceChain) return preferenceChain;
  const pacing = branch.pacing === undefined ? undefined : parsePacing(branch.pacing);
  if (pacing !== undefined && "ok" in pacing) return pacing;
  const watch: Record<string, ProviderWatchTarget> = {};
  if (branch.watch !== undefined) {
    if (!isRecord(branch.watch)) return profileInvalid("profiles.watch must be a record", "watch");
    for (const [name, targetValue] of Object.entries(branch.watch)) {
      const target = parseWatchTarget(name, targetValue);
      if ("ok" in target) return target;
      watch[name] = target;
    }
  }
  const envRecord =
    branch.envRecord === undefined ? undefined : parseEnvRecordPolicy(branch.envRecord);
  if (envRecord !== undefined && "ok" in envRecord) return envRecord;
  return {
    ok: true,
    config: {
      tiers,
      profiles,
      ...(preferenceChain === undefined ? {} : { preferenceChain }),
      ...(pacing === undefined ? {} : { pacing }),
      ...(Object.keys(watch).length === 0 ? {} : { watch }),
      ...(envRecord === undefined ? {} : { envRecord }),
    },
  };
};

/**
 * Validate the relational rules the schema cannot express (F-1, DM-4, DM-5):
 * unknown references, duplicate names, an empty or ordering-violating chain,
 * and watch credential references. Pure; no I/O.
 */
export const validateProfileConfiguration = (
  config: ProviderProfileConfiguration,
  providers: ProviderConfiguration,
): ProfileValidationError | undefined => {
  const absent = Object.keys(config.profiles).length === 0 && config.preferenceChain === undefined;
  if (absent) {
    return {
      code: "provider.profile.absent",
      detail: "no provider profile or preference chain is declared",
      field: "provider.profiles",
    };
  }
  for (const [name, profile] of Object.entries(config.profiles)) {
    if (config.tiers[profile.tier] === undefined) {
      return {
        code: "provider.profile.invalid",
        detail: `profile ${name} references unknown tier ${profile.tier}`,
        field: `profiles.${name}.tier`,
      };
    }
    for (const providerName of profile.providers) {
      if (providers.entries[providerName] === undefined) {
        return {
          code: "provider.profile.invalid",
          detail: `profile ${name} references unknown provider ${providerName}`,
          field: `profiles.${name}.providers`,
        };
      }
    }
    const resolution = resolveEffectivePeakPolicy(profile, providers);
    if (!resolution.ok) {
      return {
        code: resolution.failure.code,
        detail: resolution.failure.detail,
        field: resolution.failure.field,
      };
    }
  }
  const chain = config.preferenceChain;
  if (chain === undefined) {
    return {
      code: "provider.profile.absent",
      detail: "no provider preference chain is declared",
      field: "provider.profiles.preferenceChain",
    };
  }
  for (const name of chain.order) {
    if (config.profiles[name] === undefined) {
      return {
        code: "provider.profile.invalid",
        detail: `preference chain references unknown profile ${name}`,
        field: "preferenceChain",
      };
    }
  }
  if (config.pacing !== undefined) {
    for (const rungName of Object.keys(config.pacing.rungs)) {
      if (rungName.length === 0) {
        return {
          code: "provider.profile.invalid",
          detail: "pacing rung name is empty",
          field: "pacing.rungs",
        };
      }
    }
  }
  for (const [name, target] of Object.entries(config.watch ?? {})) {
    if (providers.entries[name] === undefined) {
      return {
        code: "provider.profile.invalid",
        detail: `watch target ${name} does not name a declared provider`,
        field: `watch.${name}`,
      };
    }
    if (providers.credentials[target.credentialRef] === undefined) {
      return {
        code: "provider.profile.invalid",
        detail: `watch target ${name} references unknown credential ${target.credentialRef}`,
        field: `watch.${name}.credentialRef`,
      };
    }
  }
  return undefined;
};

/** Parse then validate the profile branch against the provider branch. */
export const parseAndValidateProfileConfiguration = (
  values: unknown,
  providers: ProviderConfiguration,
): ProfileConfigResult => {
  const parsed = parseProfileConfiguration(values);
  if (!parsed.ok) return parsed;
  const failure = validateProfileConfiguration(parsed.config, providers);
  if (failure !== undefined) return { ok: false, error: failure };
  const resolvedProfiles: Record<string, ProviderProfile> = {};
  for (const [name, profile] of Object.entries(parsed.config.profiles)) {
    const resolution = resolveEffectivePeakPolicy(profile, providers);
    if (!resolution.ok) {
      return {
        ok: false,
        error: {
          code: resolution.failure.code,
          detail: resolution.failure.detail,
          field: resolution.failure.field,
        },
      };
    }
    resolvedProfiles[name] = { ...profile, effectivePeakPolicy: resolution.policy };
  }
  return {
    ok: true,
    config: { ...parsed.config, profiles: resolvedProfiles },
  };
};

/** Classify the shipped-empty profile branch (DEC-9) without inventing a model. */
export const emptyProfileConfiguration = (): ProviderProfileConfiguration => ({
  tiers: {},
  profiles: {},
});
