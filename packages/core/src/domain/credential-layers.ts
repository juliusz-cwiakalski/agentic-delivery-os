/**
 * The pure credential-layer model (GH-396 API-1).
 *
 * Re-exported from the shared contracts tier so the adapter config source and
 * host reader consume one copy of the placement, profile, selection and origin
 * rules. Runtime-neutral: no I/O, clock, randomness or ambient reads.
 */
import {
  CREDENTIAL_TARGET_DEFAULTS,
  type CredentialBindingsValidation,
  type CredentialCredentialsValidation,
  type CredentialIntegrationCoordinate,
  type CredentialIntegrationsValidation,
  type CredentialOrigin,
  type CredentialPlacementInput,
  type CredentialPlacementValidation,
  type CredentialProfile,
  type CredentialProfileAudience,
  type CredentialProfileParseOptions,
  type CredentialProfileParseResult,
  type CredentialProfiles,
  type CredentialSelection,
  type CredentialSelectionBinding,
  type CredentialSelectionFailure,
  type CredentialSelectionInput,
  type CredentialSourceKey,
  type CredentialValidationFailure,
  DEFAULT_CREDENTIAL_PROFILE_ROLE,
  type DeclaredProductKeyFailure,
  type DeclaredProductKeyValidation,
  type DeclaredProductReference,
  HOST_CREDENTIAL_LAYER,
  HOST_CREDENTIALS_CONFIG_RELATIVE_PATH,
} from "../contracts/credentials.js";
import { CLONE_KEY_PATTERN, isDeclaredProductKey } from "../contracts/projects.js";

export {
  CREDENTIAL_TARGET_DEFAULTS,
  DEFAULT_CREDENTIAL_PROFILE_ROLE,
  HOST_CREDENTIAL_LAYER,
  HOST_CREDENTIALS_CONFIG_RELATIVE_PATH,
};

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
  const rule =
    typeof style === "string" && Object.hasOwn(CREDENTIAL_STYLE_RULES, style)
      ? CREDENTIAL_STYLE_RULES[style]
      : undefined;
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
    if (checkAudience) {
      const declaredProduct =
        hasProduct && typeof rawProductKey === "string" ? rawProductKey : undefined;
      const admitted =
        declaredProduct !== undefined
          ? profileAdmitsProduct(role, profile, declaredProduct)
          : profile.audience === undefined || profile.audience === "*";
      if (!admitted) {
        return {
          ok: false,
          reason: "audience-refused",
          role,
          key: `credentials.${integration}.profiles.${role}.audience`,
          message:
            declaredProduct !== undefined
              ? `profile "${role}" audience does not admit declared product "${declaredProduct}"`
              : `profile "${role}" declares an explicit restricted audience and is not admitted without a declared product key`,
        };
      }
    }
    const refusal = targetRefusal(integration, kind, role, profile, input.host);
    if (refusal !== undefined) return refusal;
    return { ok: true, role, sourceKey: profile.sourceKey, binding };
  };

  if (!hasProduct || typeof rawProductKey !== "string") {
    return selectRole(DEFAULT_CREDENTIAL_PROFILE_ROLE, "default", true);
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
