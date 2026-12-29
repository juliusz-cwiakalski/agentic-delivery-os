/**
 * The credential-resolution port contract (F-3, DM-9).
 *
 * Runtime-neutral by construction: types only. The environment-backed
 * implementation lives outside this tier in `@delivery-os/adapters/credentials`.
 *
 * ## Sidecar adoption path (documented constraint)
 *
 * The port exposes one operation and nothing else. A future credential sidecar
 * becomes the port's second implementation: adapters forward their operations
 * to the sidecar over local transport instead of executing locally with
 * credentials, and the port interface does not change. No sidecar or forwarded
 * execution code exists in this change.
 */
import { CLONE_KEY_PATTERN, isDeclaredProductKey } from "./projects.js";

/**
 * How a declared reference names its source key.
 *
 * Four closed styles, each carrying its own explicit keys: the two environment
 * styles name an environment variable, `command` names an allowlisted program
 * pair with its declared argv, and `harness-store` names the harness identity
 * and the integration id handed to the export's target selector. Nothing is
 * discovered by matching a label, an account name, or a provider's name; no
 * style has a fallback and no declaration admits a chain.
 */
export type CredentialSourceKey =
  | { readonly style: "literal"; readonly name: string }
  | { readonly style: "environment-prefixed"; readonly suffix: string }
  | {
      readonly style: "command";
      /** The allowlisted absolute program path, validated against the shipped table. */
      readonly program: string;
      /** The declared argv: the pinned subcommand prefix plus its permitted parameters. */
      readonly args: readonly string[];
      /** Optional per-execution timeout, bounded by the declared hard bound. */
      readonly timeoutMs?: number;
    }
  | {
      readonly style: "harness-store";
      /** The harness identity whose export reads the store; must match the active harness. */
      readonly harness: string;
      /** The declared integration id handed to the export's target selector. */
      readonly integrationId: string;
    };

/**
 * A declared credential reference (DM-9).
 *
 * The reference carries its own explicit source-key mapping; the mapping is
 * declarative data, never derived from an external system's name and never an
 * ambient environment read.
 */
export type CredentialReference = {
  readonly referenceName: string;
  readonly sourceKey: CredentialSourceKey;
};

/** Resolved secret material, returned exactly once through the port result. */
export type SecretMaterial = { readonly value: string };

/** The classified identity of an unresolvable credential (F-6, DM-9). */
export type CredentialFailureCode = "config.credential.missing";

/**
 * The closed ten-member failure reason set (DM-3).
 *
 * `resolution-pending` is reserved: it is declared so the resident composition
 * specified forward can return it without reshaping this union. No shipped
 * caller observes it — one-shot commands resolve before returning, and the
 * shipped daemon resolves nothing.
 */
export const CREDENTIAL_FAILURE_REASONS = [
  "program-unavailable",
  "timeout",
  "non-zero-exit",
  "empty-output",
  "shape-drift",
  "ambiguous-account",
  "oauth-excluded",
  "source-not-supported",
  "variable-absent",
  "resolution-pending",
] as const;
export type CredentialFailureReason = (typeof CREDENTIAL_FAILURE_REASONS)[number];

/**
 * The credential failure projection (DEC-14): the three optional fields as
 * they ride classified read results and refusals at the reconstruction sites.
 * Projection data on the reified failure — never park-record or error-table
 * columns.
 */
export type CredentialFailureProjection = {
  /** Style plus source identity, e.g. `literal:NAME`, `command:<program>`. */
  readonly source?: string;
  /** One token from the closed reason set. */
  readonly reason?: CredentialFailureReason;
  /** The fixed `(reason, style)`-keyed remedy text. */
  readonly remedy?: string;
};

/**
 * The reified `config.credential.missing` failure (F-6).
 *
 * The required fields mirror the machine-readable error-table row exactly; the
 * delivery suite binds the two so drift fails by name. The three optional
 * projection fields (`source`, `reason`, `remedy`) are additive data on the
 * variant, never columns on the bound row: `source` names the style plus source
 * identity of the reference being resolved, `reason` is one closed token, and
 * `remedy` is fixed table text naming the one operator act that helps — never
 * interpolated from configuration or child output.
 */
export type CredentialResolutionFailure = {
  readonly ok: false;
  readonly code: CredentialFailureCode;
  readonly domainKind: "config";
  readonly category: "user";
  readonly retryable: false;
  readonly consequence: "not_landed";
  readonly projectionClass: "user-validation";
  readonly source?: string;
  readonly reason?: CredentialFailureReason;
  readonly remedy?: string;
};

/** A resolved credential: the material or the classified failure (DM-9). */
export type CredentialResolution =
  | { readonly ok: true; readonly material: SecretMaterial }
  | CredentialResolutionFailure;

/**
 * The credential-resolution port (DM-9).
 *
 * Callers hand in a declared reference and receive either the material or the
 * classified failure. There is no diagnostic channel on the port: resolved
 * material never enters logs, errors, or diagnostics.
 */
export type CredentialPort = {
  readonly resolve: (reference: CredentialReference) => CredentialResolution;
};

/**
 * The additive host-layer credential profile contract (GH-396 API-1).
 *
 * Profiles live only in the host credentials file; `sourceKey` uses the closed
 * four-style source-key vocabulary and `audience`/`targets` carry the declared
 * product-key grant and optional target host list.
 */
export type CredentialProfileAudience = "*" | readonly string[];

export type CredentialProfile = {
  readonly sourceKey: CredentialSourceKey;
  readonly audience?: CredentialProfileAudience;
  readonly targets?: readonly string[];
};

export type CredentialProfiles = Readonly<Record<string, CredentialProfile>>;

export type CredentialIntegrationProfiles = {
  readonly profiles: CredentialProfiles;
};

export type CredentialCredentials = Readonly<Record<string, CredentialIntegrationProfiles>>;

/** `bindings.<productKey>.<integration>: <role>` declarations (host file only). */
export type CredentialBindings = Readonly<Record<string, Readonly<Record<string, string>>>>;

/** `integrations.<kind>.host` plus the optional `credential` role request. */
export type CredentialIntegrationCoordinate = {
  readonly host: string;
  readonly credential?: string;
};
export type CredentialIntegrations = Readonly<Record<string, CredentialIntegrationCoordinate>>;

/** The declared layer vocabulary for credential declarations and their origins. */
export type CredentialPlacementLayer =
  | "defaults"
  | "host"
  | "system"
  | "user-global"
  | "repository-committed"
  | "repository-local"
  | "environment"
  | "cli";

/** Credential origin vocabulary: file-backed layers and the shipped defaults. */
export type CredentialOriginLayer = "defaults" | "host" | "repository-committed";
export type CredentialOrigin =
  | { readonly layer: "defaults" }
  | {
      readonly layer: "host" | "repository-committed";
      readonly file: string;
      readonly line: number;
    };

export type CredentialPlacementInput = {
  readonly layer: CredentialPlacementLayer;
  readonly values: Readonly<Record<string, unknown>>;
  readonly hostStateRoot?: string;
};

export type CredentialPlacementFailure = {
  readonly ok: false;
  readonly code: "config.value.invalid";
  readonly key: string;
  readonly message: string;
  readonly layer: CredentialPlacementLayer;
};
export type CredentialPlacementValidation = { readonly ok: true } | CredentialPlacementFailure;

export type CredentialValidationFailure = {
  readonly ok: false;
  readonly code: "config.value.invalid";
  readonly key: string;
  readonly message: string;
};

export type CredentialProfileParseOptions = {
  readonly kind?: string;
  readonly role?: string;
};
export type CredentialProfileParseResult =
  | { readonly ok: true; readonly profile: CredentialProfile }
  | CredentialValidationFailure;
export type CredentialCredentialsValidation =
  | { readonly ok: true; readonly value: CredentialCredentials }
  | CredentialValidationFailure;
export type CredentialBindingsValidation =
  | { readonly ok: true; readonly value: CredentialBindings }
  | CredentialValidationFailure;
export type CredentialIntegrationsValidation =
  | { readonly ok: true; readonly value: CredentialIntegrations }
  | CredentialValidationFailure;

export type CredentialSelectionBinding = "host" | "request" | "default";
export type CredentialSelectionRefusalReason =
  | "profile-missing"
  | "audience-refused"
  | "product-key-invalid"
  | "host-target-mismatch"
  | "invalid-profile"
  | "duplicate-binding";
export type CredentialSelectionSuccess = {
  readonly ok: true;
  readonly role: string;
  readonly sourceKey: CredentialSourceKey;
  readonly binding: CredentialSelectionBinding;
};
export type CredentialSelectionFailure = {
  readonly ok: false;
  readonly reason: CredentialSelectionRefusalReason;
  readonly role?: string;
  readonly key?: string;
  readonly message?: string;
};
export type CredentialSelection = CredentialSelectionSuccess | CredentialSelectionFailure;
export type CredentialSelectionInput = {
  readonly integration: string;
  readonly kind: string;
  readonly productKey?: string;
  readonly profiles: CredentialProfiles;
  readonly bindings: CredentialBindings;
  readonly request?: string;
  readonly host?: string;
};

export type DeclaredProductReference = {
  readonly productKey: string;
  readonly product: string;
};
export type DeclaredProductKeyFailure = {
  readonly ok: false;
  readonly code:
    | "declared-product-key.invalid"
    | "declared-product-key.duplicate"
    | "declared-product-key.clone-identity";
  readonly key: string;
  readonly message: string;
  /** Mirrors the failure under `error` for the uniform failure-envelope reader. */
  readonly error: {
    readonly kind: "config";
    readonly code:
      | "declared-product-key.invalid"
      | "declared-product-key.duplicate"
      | "declared-product-key.clone-identity";
    readonly key: string;
    readonly message: string;
  };
};
export type DeclaredProductKeyValidation = { readonly ok: true } | DeclaredProductKeyFailure;

/** The relative path below the host state root that owns profiles and bindings. */
export const HOST_CREDENTIALS_CONFIG_RELATIVE_PATH = "credentials/config.yaml" as const;
export const HOST_CREDENTIAL_LAYER = "host" as const;
export const DEFAULT_CREDENTIAL_PROFILE_ROLE = "default" as const;
export const CREDENTIAL_TARGET_DEFAULTS = {
  github: "github.com",
  gitlab: "gitlab.com",
} as const;

const FIXED_HOST_LAYER_MESSAGE =
  "credential declarations are accepted only from the host layer <hostStateRoot>/credentials/config.yaml; integrations and legacy credential references are accepted only from the repository-committed manifest";

const CREDENTIAL_HOST_RECORD_POINTER = "credentials/config.yaml";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0;

const trimTrailingSeparators = (path: string): string => path.replace(/[\\/]+$/u, "");

/** Resolve the host-layer credentials file path from the host state root. */
export const credentialHostConfigPath = (hostStateRoot: string): string =>
  `${trimTrailingSeparators(hostStateRoot)}/${HOST_CREDENTIALS_CONFIG_RELATIVE_PATH}`;

/** Render a credential origin; defaults carry no file or line. */
export const credentialOriginLabel = (origin: CredentialOrigin): string =>
  origin.layer === "defaults"
    ? "layer=defaults"
    : `layer=${origin.layer} file=${origin.file} line=${origin.line}`;

/** Build a file-backed credential origin for a host or committed declaration. */
export const credentialFileOrigin = (
  layer: "host" | "repository-committed",
  file: string,
  line: number,
): CredentialOrigin => ({ layer, file, line });

/** Build the shipped-defaults origin (no admitted file or line). */
export const credentialDefaultsOrigin = (): CredentialOrigin => ({ layer: "defaults" });

const firstChildPath = (path: string, value: unknown): string => {
  if (!isRecord(value)) return path;
  const key = Object.keys(value)[0];
  return key === undefined ? path : `${path}.${key}`;
};

const hasNested = (
  values: Readonly<Record<string, unknown>>,
  root: string,
  child: string,
): unknown => {
  const branch = values[root];
  if (!isRecord(branch) || !Object.hasOwn(branch, child)) return undefined;
  return branch[child];
};

const placementFailure = (
  layer: CredentialPlacementInput["layer"],
  key: string,
  message: string = FIXED_HOST_LAYER_MESSAGE,
): CredentialPlacementValidation => ({
  ok: false,
  code: "config.value.invalid",
  key,
  message,
  layer,
});

/**
 * The pure every-layer placement validator (AC-01, AC-06).
 *
 * `credentials` and `bindings` are accepted only from the host credentials
 * file; `integrations` plus the legacy `provider.credentials`,
 * `github.credential` and `jira.credential` references are accepted only from
 * the repository-committed manifest. Defaults stay in the binary; every other
 * layer refuses by dotted field with the fixed host-layer message.
 */
export const validateCredentialPlacement = (
  input: CredentialPlacementInput,
): CredentialPlacementValidation => {
  const { layer, values } = input;
  if (layer === "defaults") return { ok: true };

  const hasCredentials = Object.hasOwn(values, "credentials") && values.credentials !== undefined;
  const hasBindings = Object.hasOwn(values, "bindings") && values.bindings !== undefined;
  const hasIntegrations =
    Object.hasOwn(values, "integrations") && values.integrations !== undefined;
  const providerCredentials = hasNested(values, "provider", "credentials");
  const githubCredential = hasNested(values, "github", "credential");
  const jiraCredential = hasNested(values, "jira", "credential");

  if (layer === "host") {
    if (hasIntegrations) {
      return placementFailure(
        layer,
        firstChildPath("integrations", values.integrations),
        `${FIXED_HOST_LAYER_MESSAGE}; ${CREDENTIAL_HOST_RECORD_POINTER} accepts only credentials and bindings`,
      );
    }
    if (providerCredentials !== undefined) {
      return placementFailure(layer, firstChildPath("provider.credentials", providerCredentials));
    }
    if (githubCredential !== undefined) {
      return placementFailure(layer, firstChildPath("github.credential", githubCredential));
    }
    if (jiraCredential !== undefined) {
      return placementFailure(layer, firstChildPath("jira.credential", jiraCredential));
    }
    return { ok: true };
  }

  if (layer === "repository-committed") {
    if (hasCredentials) {
      return placementFailure(layer, firstChildPath("credentials", values.credentials));
    }
    if (hasBindings) {
      return placementFailure(layer, firstChildPath("bindings", values.bindings));
    }
    return { ok: true };
  }

  // system, user-global, repository-local, environment and cli: no credential
  // declaration of any supported or legacy branch is accepted.
  if (hasCredentials) {
    return placementFailure(layer, firstChildPath("credentials", values.credentials));
  }
  if (hasBindings) {
    return placementFailure(layer, firstChildPath("bindings", values.bindings));
  }
  if (hasIntegrations) {
    return placementFailure(layer, firstChildPath("integrations", values.integrations));
  }
  if (providerCredentials !== undefined) {
    return placementFailure(layer, firstChildPath("provider.credentials", providerCredentials));
  }
  if (githubCredential !== undefined) {
    return placementFailure(layer, firstChildPath("github.credential", githubCredential));
  }
  if (jiraCredential !== undefined) {
    return placementFailure(layer, firstChildPath("jira.credential", jiraCredential));
  }
  return { ok: true };
};

const failure = (key: string, message: string): CredentialValidationFailure => ({
  ok: false,
  code: "config.value.invalid",
  key,
  message,
});

type StyleRule = {
  readonly required: readonly string[];
  readonly allowed: readonly string[];
};

const CREDENTIAL_STYLE_RULES: Readonly<Record<string, StyleRule>> = {
  literal: { required: ["name"], allowed: ["name"] },
  "environment-prefixed": { required: ["suffix"], allowed: ["suffix"] },
  command: { required: ["program", "args"], allowed: ["program", "args", "timeoutMs"] },
  "harness-store": {
    required: ["harness", "integrationId"],
    allowed: ["harness", "integrationId"],
  },
};

const CREDENTIAL_HOST_SLOT_MAX_LENGTH = 253;
const CREDENTIAL_INTEGRATION_ID_MAX_LENGTH = 64;
const CREDENTIAL_COMMAND_TIMEOUT_MAX_MS = 30_000;
const CREDENTIAL_HOST_SLOT_PATTERN = /^[A-Za-z0-9.-]+$/u;
const CREDENTIAL_INTEGRATION_ID_PATTERN = /^[a-z0-9][a-z0-9_-]*$/u;

const validHostSlot = (value: string): boolean =>
  value.length > 0 &&
  !value.startsWith("-") &&
  value.length <= CREDENTIAL_HOST_SLOT_MAX_LENGTH &&
  CREDENTIAL_HOST_SLOT_PATTERN.test(value);

const validIntegrationId = (value: string): boolean =>
  value.length > 0 &&
  !value.startsWith("-") &&
  value.length <= CREDENTIAL_INTEGRATION_ID_MAX_LENGTH &&
  CREDENTIAL_INTEGRATION_ID_PATTERN.test(value);

const validateSourceKey = (
  path: string,
  value: unknown,
): { readonly ok: true; readonly sourceKey: CredentialSourceKey } | CredentialValidationFailure => {
  if (!isRecord(value))
    return failure(`${path}.style`, `${path} must be a declared source key object`);
  const style = value.style;
  const rule = typeof style === "string" ? CREDENTIAL_STYLE_RULES[style] : undefined;
  if (rule === undefined) {
    return failure(
      `${path}.style`,
      `${path}.style must be one of literal, environment-prefixed, command or harness-store`,
    );
  }
  for (const key of Object.keys(value)) {
    if (key === "style") continue;
    if (!rule.allowed.includes(key)) {
      return failure(`${path}.${key}`, `${path}.${key}: the ${style} style does not admit ${key}`);
    }
  }
  for (const required of rule.required) {
    if (value[required] === undefined) {
      return failure(
        `${path}.${required}`,
        `${path}.${required} is required by the ${style} style`,
      );
    }
  }
  if (style === "literal") {
    const name = value.name;
    if (!isNonEmptyString(name)) return failure(`${path}.name`, `${path}.name must be non-empty`);
    return { ok: true, sourceKey: { style: "literal", name } };
  }
  if (style === "environment-prefixed") {
    const suffix = value.suffix;
    if (!isNonEmptyString(suffix)) {
      return failure(`${path}.suffix`, `${path}.suffix must be non-empty`);
    }
    return { ok: true, sourceKey: { style: "environment-prefixed", suffix } };
  }
  if (style === "command") {
    const program = value.program;
    if (!isNonEmptyString(program))
      return failure(`${path}.program`, `${path}.program must be non-empty`);
    if (!program.startsWith("/")) {
      return failure(`${path}.program`, `${path}.program must be an absolute program path`);
    }
    const rawArgs = value.args;
    if (!Array.isArray(rawArgs) || rawArgs.length === 0) {
      return failure(`${path}.args`, `${path}.args must be a non-empty argument list`);
    }
    const args: string[] = [];
    for (const arg of rawArgs) {
      if (typeof arg !== "string")
        return failure(`${path}.args`, `${path}.args accepts strings only`);
      if (arg === "--hostname" || arg.startsWith("--hostname=")) {
        return failure(
          `${path}.args`,
          `${path}.args: a command profile may not declare --hostname or --hostname=...; the host slot is binding-supplied from integrations.<kind>.host`,
        );
      }
      args.push(arg);
    }
    let timeoutMs: number | undefined;
    if (value.timeoutMs !== undefined) {
      const requested = value.timeoutMs;
      if (typeof requested !== "number" || !Number.isInteger(requested) || requested <= 0) {
        return failure(`${path}.timeoutMs`, `${path}.timeoutMs must be a positive integer`);
      }
      if (requested > CREDENTIAL_COMMAND_TIMEOUT_MAX_MS) {
        return failure(
          `${path}.timeoutMs`,
          `${path}.timeoutMs exceeds the ${CREDENTIAL_COMMAND_TIMEOUT_MAX_MS} ms hard bound`,
        );
      }
      timeoutMs = requested;
    }
    return {
      ok: true,
      sourceKey: {
        style: "command",
        program,
        args,
        ...(timeoutMs === undefined ? {} : { timeoutMs }),
      },
    };
  }
  const harness = value.harness;
  if (!isNonEmptyString(harness))
    return failure(`${path}.harness`, `${path}.harness must be non-empty`);
  const integrationId = value.integrationId;
  if (!isNonEmptyString(integrationId)) {
    return failure(`${path}.integrationId`, `${path}.integrationId must be non-empty`);
  }
  if (!validIntegrationId(integrationId)) {
    return failure(
      `${path}.integrationId`,
      `${path}.integrationId allows only [a-z0-9][a-z0-9_-]* up to ${CREDENTIAL_INTEGRATION_ID_MAX_LENGTH} characters`,
    );
  }
  return { ok: true, sourceKey: { style: "harness-store", harness, integrationId } };
};

const roleFromProfilePath = (path: string): string => {
  const marker = ".profiles.";
  const index = path.lastIndexOf(marker);
  return index === -1 ? "" : path.slice(index + marker.length);
};

const kindFromProfilePath = (path: string): string => {
  const match = /^credentials\.([^.]+)\.profiles\./u.exec(path);
  return match?.[1] ?? "";
};

const productKeyDetail = (key: string): string | undefined => {
  if (!isNonEmptyString(key)) return "is empty";
  const verdict = isDeclaredProductKey(key);
  if (!verdict.valid) return `violates ${verdict.rejection}`;
  if (CLONE_KEY_PATTERN.test(key)) return "is a clone key, which is never a credential key";
  return undefined;
};

const validateAudience = (
  path: string,
  role: string,
  audience: unknown,
):
  | { readonly ok: true; readonly audience?: CredentialProfileAudience }
  | CredentialValidationFailure => {
  if (audience === undefined) {
    if (role === DEFAULT_CREDENTIAL_PROFILE_ROLE) return { ok: true };
    return failure(
      `${path}.audience`,
      `${path}.audience is required for non-default profile "${role}": use "*" or a non-empty list of declared product keys`,
    );
  }
  if (audience === "*") return { ok: true, audience: "*" };
  if (!Array.isArray(audience) || audience.length === 0) {
    return failure(
      `${path}.audience`,
      `${path}.audience must be "*" or a non-empty list of declared product keys`,
    );
  }
  const keys: string[] = [];
  for (const entry of audience) {
    if (!isNonEmptyString(entry)) {
      return failure(
        `${path}.audience`,
        `${path}.audience entries must be non-empty declared product keys`,
      );
    }
    const detail = productKeyDetail(entry);
    if (detail !== undefined) {
      return failure(
        `${path}.audience`,
        `${path}.audience entry "${entry}" is not a valid declared product key: ${detail}`,
      );
    }
    keys.push(entry);
  }
  return { ok: true, audience: keys };
};

const validateTargets = (
  path: string,
  targets: unknown,
): { readonly ok: true; readonly targets?: readonly string[] } | CredentialValidationFailure => {
  if (targets === undefined) return { ok: true };
  if (!Array.isArray(targets) || targets.length === 0) {
    return failure(`${path}.targets`, `${path}.targets must be a non-empty list of target hosts`);
  }
  const hosts: string[] = [];
  for (const target of targets) {
    if (!isNonEmptyString(target) || !validHostSlot(target)) {
      return failure(
        `${path}.targets`,
        `${path}.targets entry "${String(target)}" is not a valid target host`,
      );
    }
    hosts.push(target);
  }
  return { ok: true, targets: hosts };
};

/** Resolve a profile's target hosts: explicit targets, else the kind's default. */
export const credentialProfileTargets = (
  kind: string,
  profile: CredentialProfile,
): readonly string[] => {
  if (profile.targets !== undefined) return profile.targets;
  if (kind === "github") return [CREDENTIAL_TARGET_DEFAULTS.github];
  if (kind === "gitlab") return [CREDENTIAL_TARGET_DEFAULTS.gitlab];
  return [];
};

const isEnvironmentFamily = (sourceKey: CredentialSourceKey): boolean =>
  sourceKey.style === "literal" || sourceKey.style === "environment-prefixed";

/**
 * Validate one credential profile by the closed four-style vocabulary plus the
 * audience, target and command-hostname rules (AC-03).
 */
export const validateCredentialProfile = (
  path: string,
  value: unknown,
  options: CredentialProfileParseOptions = {},
): CredentialProfileParseResult => {
  if (!isRecord(value)) return failure(path, `${path} must be a credential profile object`);
  for (const key of Object.keys(value)) {
    if (key !== "sourceKey" && key !== "audience" && key !== "targets") {
      return failure(`${path}.${key}`, `${path}.${key} is not a declared credential profile field`);
    }
  }
  if (value.sourceKey === undefined) {
    return failure(`${path}.sourceKey`, `${path}.sourceKey is required`);
  }
  const source = validateSourceKey(`${path}.sourceKey`, value.sourceKey);
  if (!source.ok) return source;
  const role = options.role ?? roleFromProfilePath(path);
  const kind = options.kind ?? kindFromProfilePath(path);
  const audience = validateAudience(path, role, value.audience);
  if (!audience.ok) return audience;
  const targets = validateTargets(path, value.targets);
  if (!targets.ok) return targets;
  const profile: CredentialProfile = {
    sourceKey: source.sourceKey,
    ...(audience.audience === undefined ? {} : { audience: audience.audience }),
    ...(targets.targets === undefined ? {} : { targets: targets.targets }),
  };
  const resolvedTargets = credentialProfileTargets(kind, profile);
  if (kind === "jira" && resolvedTargets.length === 0 && isEnvironmentFamily(source.sourceKey)) {
    return failure(
      `${path}.targets`,
      `${path}.targets: a jira environment-family profile requires an explicit target host`,
    );
  }
  return { ok: true, profile };
};

/** Validate the host-layer `credentials.<integration>.profiles.<role>` map. */
export const validateCredentialCredentials = (value: unknown): CredentialCredentialsValidation => {
  if (!isRecord(value))
    return failure("credentials", "credentials must be a mapping of integrations");
  const credentials: Record<string, { readonly profiles: CredentialProfiles }> = {};
  for (const [integration, raw] of Object.entries(value)) {
    const integrationPath = `credentials.${integration}`;
    if (!isNonEmptyString(integration)) {
      return failure("credentials", "credential integration names must be non-empty");
    }
    if (!isRecord(raw)) {
      return failure(integrationPath, `${integrationPath} must be an object declaring profiles`);
    }
    for (const key of Object.keys(raw)) {
      if (key !== "profiles") {
        return failure(
          `${integrationPath}.${key}`,
          `${integrationPath}.${key} is not a declared field`,
        );
      }
    }
    if (!isRecord(raw.profiles)) {
      return failure(
        `${integrationPath}.profiles`,
        `${integrationPath}.profiles must be a mapping of roles`,
      );
    }
    const profiles: Record<string, CredentialProfile> = {};
    for (const [role, rawProfile] of Object.entries(raw.profiles)) {
      const profilePath = `${integrationPath}.profiles.${role}`;
      if (!isNonEmptyString(role)) {
        return failure(profilePath, "credential profile roles must be non-empty");
      }
      const parsed = validateCredentialProfile(profilePath, rawProfile, {
        kind: integration,
        role,
      });
      if (!parsed.ok) return parsed;
      profiles[role] = parsed.profile;
    }
    credentials[integration] = { profiles };
  }
  return { ok: true, value: credentials };
};

/** Validate the host-layer `bindings.<productKey>.<integration>: <role>` map. */
export const validateCredentialBindings = (value: unknown): CredentialBindingsValidation => {
  if (!isRecord(value))
    return failure("bindings", "bindings must be a mapping of declared product keys");
  const bindings: Record<string, Record<string, string>> = {};
  for (const [productKey, raw] of Object.entries(value)) {
    const productPath = `bindings.${productKey}`;
    const detail = productKeyDetail(productKey);
    if (detail !== undefined) {
      return failure(productPath, `${productPath}: "${productKey}" ${detail}`);
    }
    if (!isRecord(raw)) {
      return failure(productPath, `${productPath} must map integrations to profile roles`);
    }
    const integrations: Record<string, string> = {};
    for (const [integration, role] of Object.entries(raw)) {
      const path = `${productPath}.${integration}`;
      if (!isNonEmptyString(integration)) {
        return failure(productPath, "binding integration names must be non-empty");
      }
      if (!isNonEmptyString(role)) {
        return failure(path, `${path} must name a non-empty profile role`);
      }
      integrations[integration] = role;
    }
    bindings[productKey] = integrations;
  }
  return { ok: true, value: bindings };
};

/** Validate committed `integrations.<kind>.host` and `integrations.<kind>.credential` coordinates. */
export const validateCredentialIntegrations = (
  value: unknown,
): CredentialIntegrationsValidation => {
  if (!isRecord(value)) {
    return failure("integrations", "integrations must be a mapping of integration kinds");
  }
  const integrations: Record<string, CredentialIntegrationCoordinate> = {};
  for (const [kind, raw] of Object.entries(value)) {
    const path = `integrations.${kind}`;
    if (!isNonEmptyString(kind) || !validIntegrationId(kind)) {
      return failure(path, `${path}: integration kind "${kind}" is not a valid kind name`);
    }
    if (!isRecord(raw)) {
      return failure(path, `${path} must declare host and optional credential`);
    }
    for (const key of Object.keys(raw)) {
      if (key !== "host" && key !== "credential") {
        return failure(`${path}.${key}`, `${path}.${key} is not a declared field`);
      }
    }
    const host = raw.host;
    if (!isNonEmptyString(host) || !validHostSlot(host)) {
      return failure(`${path}.host`, `${path}.host must be a valid integration host`);
    }
    if (raw.credential !== undefined && !isNonEmptyString(raw.credential)) {
      return failure(`${path}.credential`, `${path}.credential must be a non-empty profile role`);
    }
    integrations[kind] = {
      host,
      ...(raw.credential === undefined ? {} : { credential: raw.credential }),
    };
  }
  return { ok: true, value: integrations };
};

/** The duplicate-binding ambiguity refusal naming the pair. */
export const duplicateBindingRefusal = (
  productKey: string,
  integration: string,
): CredentialSelectionFailure => ({
  ok: false,
  reason: "duplicate-binding",
  key: `bindings.${productKey}.${integration}`,
  message: `duplicate binding for product "${productKey}" and integration "${integration}" is ambiguous`,
});

/**
 * Validate declared product keys at first use: grammar, reserved segments,
 * clone-key exclusion and uniqueness naming the key and both products.
 */
export const validateDeclaredProductKeys = (
  products: readonly DeclaredProductReference[],
): DeclaredProductKeyValidation => {
  const declaredFailure = (
    code: DeclaredProductKeyFailure["code"],
    key: string,
    message: string,
  ): DeclaredProductKeyFailure => ({
    ok: false,
    code,
    key,
    message,
    error: { kind: "config", code, key, message },
  });
  if (!Array.isArray(products)) {
    return declaredFailure("declared-product-key.invalid", "", "declared products must be a list");
  }
  const seen = new Map<string, string>();
  for (const item of products) {
    if (!isRecord(item) || !isNonEmptyString(item.productKey) || !isNonEmptyString(item.product)) {
      const key = isRecord(item) && typeof item.productKey === "string" ? item.productKey : "";
      return declaredFailure(
        "declared-product-key.invalid",
        key,
        "each declared product requires a non-empty productKey and product name",
      );
    }
    const key = item.productKey;
    const product = item.product;
    const detail = productKeyDetail(key);
    if (detail !== undefined) {
      const code = CLONE_KEY_PATTERN.test(key)
        ? "declared-product-key.clone-identity"
        : "declared-product-key.invalid";
      return declaredFailure(code, key, `declared product key "${key}" ${detail}`);
    }
    const existing = seen.get(key);
    if (existing !== undefined) {
      return declaredFailure(
        "declared-product-key.duplicate",
        key,
        `declared product key "${key}" is declared by both ${existing} and ${product}`,
      );
    }
    seen.set(key, product);
  }
  return { ok: true };
};

const profileAdmitsProduct = (
  role: string,
  profile: CredentialProfile,
  productKey: string,
): boolean => {
  const audience = profile.audience;
  if (audience === undefined) return role === DEFAULT_CREDENTIAL_PROFILE_ROLE;
  if (audience === "*") return true;
  return audience.includes(productKey);
};

const targetRefusal = (
  integration: string,
  kind: string,
  role: string,
  profile: CredentialProfile,
  host: string | undefined,
): CredentialSelectionFailure | undefined => {
  const targets = credentialProfileTargets(kind, profile);
  if (targets.length === 0 && kind === "jira" && isEnvironmentFamily(profile.sourceKey)) {
    return {
      ok: false,
      reason: "host-target-mismatch",
      role,
      key: `credentials.${integration}.profiles.${role}.targets`,
      message: `a jira environment-family profile requires an explicit target host`,
    };
  }
  if (host !== undefined && targets.length > 0 && !targets.includes(host)) {
    return {
      ok: false,
      reason: "host-target-mismatch",
      role,
      key: `credentials.${integration}.profiles.${role}.targets`,
      message: `profile "${role}" target host list [${targets.join(", ")}] does not admit host "${host}"`,
    };
  }
  return undefined;
};

/**
 * Select one credential profile by the declared order: host binding, then the
 * product request, then the default role. Every candidate is audience-checked
 * except a host binding, which is itself the audience for that profile/product
 * pair; provenance reports binding=host|request|default.
 */
export const selectCredentialProfile = (input: CredentialSelectionInput): CredentialSelection => {
  const { integration, kind, profiles, bindings } = input;
  const rawProductKey = input.productKey;
  const hasProduct = rawProductKey !== undefined;
  if (hasProduct) {
    const detail =
      typeof rawProductKey === "string" ? productKeyDetail(rawProductKey) : "is not a string";
    if (detail !== undefined) {
      return {
        ok: false,
        reason: "product-key-invalid",
        key: "productKey",
        message: `credential product key "${String(rawProductKey)}" ${detail}`,
      };
    }
  }
  if (isRecord(bindings)) {
    for (const bindingKey of Object.keys(bindings)) {
      const detail = productKeyDetail(bindingKey);
      if (detail !== undefined) {
        return {
          ok: false,
          reason: "product-key-invalid",
          key: `bindings.${bindingKey}`,
          message: `credential binding product key "${bindingKey}" ${detail}`,
        };
      }
    }
  }

  const selectRole = (
    role: string,
    binding: CredentialSelectionBinding,
    checkAudience: boolean,
  ): CredentialSelection => {
    const profile = Object.hasOwn(profiles, role) ? profiles[role] : undefined;
    if (profile === undefined) {
      const key = `credentials.${integration}.profiles.${role}`;
      const message =
        binding === "default"
          ? `profile-missing: the default profile role is not defined for integration "${integration}"`
          : `profile-missing: the ${binding} declaration names role "${role}" which is not defined for integration "${integration}"`;
      return { ok: false, reason: "profile-missing", role, key, message };
    }
    if (!isRecord(profile.sourceKey)) {
      return {
        ok: false,
        reason: "invalid-profile",
        role,
        key: `credentials.${integration}.profiles.${role}.sourceKey`,
        message: `profile "${role}" has no declared sourceKey`,
      };
    }
    if (checkAudience && hasProduct && typeof rawProductKey === "string") {
      if (!profileAdmitsProduct(role, profile, rawProductKey)) {
        return {
          ok: false,
          reason: "audience-refused",
          role,
          key: `credentials.${integration}.profiles.${role}.audience`,
          message: `profile "${role}" audience does not admit declared product "${rawProductKey}"`,
        };
      }
    }
    const refusal = targetRefusal(integration, kind, role, profile, input.host);
    if (refusal !== undefined) return refusal;
    return { ok: true, role, sourceKey: profile.sourceKey, binding };
  };

  if (!hasProduct || typeof rawProductKey !== "string") {
    return selectRole(DEFAULT_CREDENTIAL_PROFILE_ROLE, "default", false);
  }

  const productBindings =
    isRecord(bindings) && isRecord(bindings[rawProductKey]) ? bindings[rawProductKey] : undefined;
  const boundRole = productBindings?.[integration];
  if (typeof boundRole === "string" && boundRole.length > 0) {
    return selectRole(boundRole, "host", false);
  }

  const requested = isNonEmptyString(input.request) ? input.request : undefined;
  if (requested !== undefined) {
    return selectRole(requested, "request", true);
  }
  return selectRole(DEFAULT_CREDENTIAL_PROFILE_ROLE, "default", true);
};
