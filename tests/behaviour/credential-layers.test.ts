/**
 * TC-02 (PROOF-04, PROOF-05) — the pure credential-layer model: every-layer
 * placement, four-style profile/audience/target validation, command hostname
 * refusal, origin grammar, selection precedence/provenance/audience checking,
 * profile-missing and duplicate-binding refusals, declared product keys and
 * no-declared-product default behavior.
 */
import { describe, expect, test } from "bun:test";
import {
  CREDENTIAL_TARGET_DEFAULTS,
  credentialDefaultsOrigin,
  credentialFileOrigin,
  credentialHostConfigPath,
  credentialOriginLabel,
  credentialProfileTargets,
  DEFAULT_CREDENTIAL_PROFILE_ROLE,
  duplicateBindingRefusal,
  HOST_CREDENTIAL_LAYER,
  HOST_CREDENTIALS_CONFIG_RELATIVE_PATH,
  selectCredentialProfile,
  validateCredentialBindings,
  validateCredentialCredentials,
  validateCredentialIntegrations,
  validateCredentialPlacement,
  validateCredentialProfile,
  validateDeclaredProductKeys,
} from "../../packages/core/src/domain/credential-layers";

const literalProfile = (name: string) => ({ sourceKey: { style: "literal", name } }) as const;

describe("TC-02 every-layer credential placement", () => {
  const credentials = {
    github: { profiles: { default: literalProfile("GITHUB_TOKEN") } },
  };
  const bindings = { "product-a": { github: "default" } };
  const integrations = {
    integrations: { github: { host: "github.com", credential: "default" } },
  };
  const legacyProvider = {
    provider: { credentials: { zai: literalProfile("ZAI_API_KEY") } },
  };
  const legacyGithub = { github: { credential: literalProfile("GITHUB_TOKEN") } };
  const legacyJira = { jira: { credential: literalProfile("JIRA_TOKEN") } };
  const legacy = { ...legacyProvider, ...legacyGithub, ...legacyJira };

  test("credentials and bindings are accepted only from the host layer", () => {
    expect(
      validateCredentialPlacement({ layer: "host", values: { credentials, bindings } }),
    ).toEqual({ ok: true });
    expect(validateCredentialPlacement({ layer: "defaults", values: { credentials } })).toEqual({
      ok: true,
    });
    for (const layer of [
      "repository-committed",
      "repository-local",
      "user-global",
      "system",
      "environment",
      "cli",
    ] as const) {
      for (const [values, expectedKey] of [
        [{ credentials }, "credentials.github"],
        [{ bindings }, "bindings.product-a"],
      ] as const) {
        const refused = validateCredentialPlacement({ layer, values });
        expect(refused.ok).toBe(false);
        if (refused.ok) continue;
        expect(refused.code).toBe("config.value.invalid");
        expect(refused.layer).toBe(layer);
        expect(refused.key).toBe(expectedKey);
        expect(refused.message).toContain("credentials/config.yaml");
      }
    }
  });

  test("integrations and legacy credential references are accepted only from repository-committed", () => {
    expect(
      validateCredentialPlacement({
        layer: "repository-committed",
        values: { ...integrations, ...legacy },
      }),
    ).toEqual({ ok: true });

    for (const layer of ["host", "repository-local", "user-global", "system"] as const) {
      const refusedIntegrations = validateCredentialPlacement({ layer, values: integrations });
      expect(refusedIntegrations.ok).toBe(false);
      if (!refusedIntegrations.ok) {
        expect(refusedIntegrations.key).toBe("integrations.github");
        expect(refusedIntegrations.message).toContain("credentials/config.yaml");
      }
      for (const [values, expectedKey] of [
        [legacyProvider, "provider.credentials.zai"],
        [legacyGithub, "github.credential.sourceKey"],
        [legacyJira, "jira.credential.sourceKey"],
      ] as const) {
        const refused = validateCredentialPlacement({ layer, values });
        expect(refused.ok).toBe(false);
        if (refused.ok) continue;
        expect(refused.key).toBe(expectedKey);
        expect(refused.message).toContain("credentials/config.yaml");
      }
    }
  });

  test("a host file accepts only credentials and bindings while committed refusals stay dotted", () => {
    const refused = validateCredentialPlacement({
      layer: "host",
      values: { integrations: { github: { host: "github.com" } } },
    });
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.key).toBe("integrations.github");
      expect(refused.message).toContain("credentials/config.yaml");
    }
    for (const layer of ["repository-committed"] as const) {
      for (const values of [integrations, legacyProvider, legacyGithub, legacyJira]) {
        expect(validateCredentialPlacement({ layer, values })).toEqual({ ok: true });
      }
    }
  });
});

describe("TC-02 profile validation, audience, targets and origins", () => {
  const path = "credentials.github.profiles";

  test("the closed four-style vocabulary accepts each valid profile shape", () => {
    const literal = validateCredentialProfile(`${path}.default`, literalProfile("GITHUB_TOKEN"));
    expect(literal.ok).toBe(true);

    const env = validateCredentialProfile(`${path}.ci`, {
      audience: "*",
      sourceKey: { style: "environment-prefixed", suffix: "_GITHUB_TOKEN" },
    });
    expect(env.ok).toBe(true);

    const command = validateCredentialProfile(`${path}.work`, {
      audience: ["product-a"],
      sourceKey: { style: "command", program: "/usr/bin/gh", args: ["auth", "token"] },
    });
    expect(command.ok).toBe(true);

    const store = validateCredentialProfile(`${path}.store`, {
      audience: ["product-a", "product-b"],
      sourceKey: { style: "harness-store", harness: "opencode", integrationId: "deepseek" },
    });
    expect(store.ok).toBe(true);
  });

  test("style-wrong fields, unknown styles and malformed source keys refuse by path", () => {
    const wrongField = validateCredentialProfile(`${path}.work`, {
      audience: ["product-a"],
      sourceKey: { style: "literal", name: "GITHUB_TOKEN", program: "/usr/bin/gh" },
    });
    expect(wrongField.ok).toBe(false);
    if (!wrongField.ok) {
      expect(wrongField.code).toBe("config.value.invalid");
      expect(wrongField.key).toContain(".sourceKey.program");
      expect(wrongField.message).toContain("literal");
    }

    const unknownStyle = validateCredentialProfile(`${path}.work`, {
      audience: ["product-a"],
      sourceKey: { style: "vault", name: "GITHUB_TOKEN" },
    });
    expect(unknownStyle.ok).toBe(false);
    if (!unknownStyle.ok) expect(unknownStyle.message).toContain("literal");

    const unknownProfileField = validateCredentialProfile(`${path}.work`, {
      audience: ["product-a"],
      sourceKey: { style: "literal", name: "GITHUB_TOKEN" },
      extra: true,
    });
    expect(unknownProfileField.ok).toBe(false);
    if (!unknownProfileField.ok) expect(unknownProfileField.key).toContain(".extra");
  });

  test("prototype-named styles refuse as unknown styles without throwing", () => {
    for (const style of ["constructor", "toString", "__proto__", "hasOwnProperty"]) {
      const refused = validateCredentialProfile(`${path}.work`, {
        audience: ["product-a"],
        sourceKey: { style, name: "GITHUB_TOKEN" },
      });
      expect(refused.ok).toBe(false);
      if (!refused.ok) {
        expect(refused.code).toBe("config.value.invalid");
        expect(refused.key).toBe(`${path}.work.sourceKey.style`);
        expect(refused.message).toContain("literal");
      }
    }
  });

  test("command profiles supplying --hostname or --hostname=... are refused", () => {
    for (const args of [
      ["auth", "token", "--hostname", "example.com"],
      ["auth", "token", "--hostname=example.com"],
    ]) {
      const refused = validateCredentialProfile(`${path}.work`, {
        audience: ["product-a"],
        sourceKey: { style: "command", program: "/usr/bin/gh", args },
      });
      expect(refused.ok).toBe(false);
      if (!refused.ok) {
        expect(refused.key).toContain(".sourceKey.args");
        expect(refused.message).toMatch(/hostname|host/);
      }
    }
  });

  test("audience is implicit only for the default role and explicit valid keys otherwise", () => {
    const defaultImplicit = validateCredentialProfile(
      `${path}.default`,
      literalProfile("GITHUB_TOKEN"),
    );
    expect(defaultImplicit.ok).toBe(true);

    for (const audience of [undefined, [], ["Bad_Key"], ["unbound"], ["alpha-0123abcd"]]) {
      const refused = validateCredentialProfile(`${path}.work`, {
        ...(audience === undefined ? {} : { audience }),
        sourceKey: { style: "literal", name: "WORK_TOKEN" },
      });
      expect(refused.ok).toBe(false);
      if (!refused.ok) {
        expect(refused.code).toBe("config.value.invalid");
        expect(refused.key).toContain("audience");
      }
    }

    const wildcard = validateCredentialProfile(`${path}.work`, {
      audience: "*",
      sourceKey: { style: "literal", name: "WORK_TOKEN" },
    });
    expect(wildcard.ok).toBe(true);
    const union = validateCredentialProfile(`${path}.work`, {
      audience: ["product-a", "product-b"],
      sourceKey: { style: "literal", name: "WORK_TOKEN" },
    });
    expect(union.ok).toBe(true);
    if (union.ok) expect(union.profile.audience).toEqual(["product-a", "product-b"]);
  });

  test("targets default by kind while Jira environment-family requires an explicit host", () => {
    const github = validateCredentialProfile(`${path}.default`, literalProfile("GITHUB_TOKEN"));
    expect(github.ok).toBe(true);
    if (github.ok) {
      expect(credentialProfileTargets("github", github.profile)).toEqual(["github.com"]);
      expect(credentialProfileTargets("gitlab", github.profile)).toEqual(["gitlab.com"]);
      expect(credentialProfileTargets("jira", github.profile)).toEqual([]);
    }
    expect(CREDENTIAL_TARGET_DEFAULTS).toEqual({ github: "github.com", gitlab: "gitlab.com" });

    const explicit = validateCredentialProfile(`${path}.work`, {
      audience: ["product-a"],
      targets: ["ghe.example.com"],
      sourceKey: { style: "environment-prefixed", suffix: "_TOKEN" },
    });
    expect(explicit.ok).toBe(true);
    if (explicit.ok) {
      expect(credentialProfileTargets("github", explicit.profile)).toEqual(["ghe.example.com"]);
      expect(explicit.profile.targets).toEqual(["ghe.example.com"]);
    }

    const jiraMissing = validateCredentialProfile(
      "credentials.jira.profiles.default",
      literalProfile("JIRA_TOKEN"),
    );
    expect(jiraMissing.ok).toBe(false);
    if (!jiraMissing.ok) {
      expect(jiraMissing.key).toContain("targets");
      expect(jiraMissing.message).toMatch(/jira|target/);
    }

    const jiraExplicit = validateCredentialProfile("credentials.jira.profiles.default", {
      targets: ["jira.example.com"],
      sourceKey: { style: "literal", name: "JIRA_TOKEN" },
    });
    expect(jiraExplicit.ok).toBe(true);
    const jiraCommand = validateCredentialProfile("credentials.jira.profiles.default", {
      sourceKey: {
        style: "command",
        program: "/usr/bin/opencode",
        args: ["auth", "export", "jira"],
      },
    });
    expect(jiraCommand.ok).toBe(true);

    for (const targets of [[], ["bad_host!"]] as const) {
      const refused = validateCredentialProfile(`${path}.work`, {
        audience: ["product-a"],
        targets,
        sourceKey: { style: "literal", name: "WORK_TOKEN" },
      });
      expect(refused.ok).toBe(false);
      if (!refused.ok) expect(refused.key).toContain("targets");
    }
  });

  test("credentials, bindings and integrations maps validate through the shared model", () => {
    expect(
      validateCredentialCredentials({ github: { profiles: { default: literalProfile("K") } } }).ok,
    ).toBe(true);
    const refusedCredentials = validateCredentialCredentials({
      github: { profiles: { work: literalProfile("K") } },
    });
    expect(refusedCredentials.ok).toBe(false);
    if (!refusedCredentials.ok) expect(refusedCredentials.key).toContain("audience");

    expect(validateCredentialBindings({ "product-a": { github: "default" } }).ok).toBe(true);
    const refusedBinding = validateCredentialBindings({ Bad_Key: { github: "default" } });
    expect(refusedBinding.ok).toBe(false);
    if (!refusedBinding.ok) {
      expect(refusedBinding.key).toBe("bindings.Bad_Key");
      expect(refusedBinding.message).toContain("Bad_Key");
    }

    expect(
      validateCredentialIntegrations({
        github: { host: "github.com", credential: "default" },
      }).ok,
    ).toBe(true);
    for (const [value, expectedKey] of [
      [{ github: { host: "bad_host!" } }, "integrations.github.host"],
      [{ github: { host: "github.com", extra: "x" } }, "integrations.github.extra"],
    ] as const) {
      const refused = validateCredentialIntegrations(value);
      expect(refused.ok).toBe(false);
      if (!refused.ok) expect(refused.key).toBe(expectedKey);
    }
  });

  test("origin grammar renders layer, file and line for file layers and no file for defaults", () => {
    expect(HOST_CREDENTIAL_LAYER).toBe("host");
    expect(DEFAULT_CREDENTIAL_PROFILE_ROLE).toBe("default");
    expect(HOST_CREDENTIALS_CONFIG_RELATIVE_PATH).toBe("credentials/config.yaml");
    expect(credentialHostConfigPath("/host-state/")).toBe("/host-state/credentials/config.yaml");

    const defaults = credentialDefaultsOrigin();
    expect(defaults).toEqual({ layer: "defaults" });
    expect(credentialOriginLabel(defaults)).toBe("layer=defaults");
    expect(credentialOriginLabel(defaults)).not.toContain("file=");
    expect(credentialOriginLabel(defaults)).not.toContain("line=");

    const hostOrigin = credentialFileOrigin("host", "/host-state/credentials/config.yaml", 4);
    expect(credentialOriginLabel(hostOrigin)).toBe(
      "layer=host file=/host-state/credentials/config.yaml line=4",
    );
    const committedOrigin = credentialFileOrigin(
      "repository-committed",
      "/repo/.jaiship/config.yaml",
      11,
    );
    expect(credentialOriginLabel(committedOrigin)).toBe(
      "layer=repository-committed file=/repo/.jaiship/config.yaml line=11",
    );
  });
});

describe("TC-02 selection, audience, provenance and refusal", () => {
  const profiles = {
    default: literalProfile("GITHUB_TOKEN"),
    work: {
      audience: ["product-a"],
      sourceKey: { style: "literal", name: "WORK_TOKEN" },
    },
    requested: {
      audience: ["product-a"],
      sourceKey: { style: "literal", name: "REQUEST_TOKEN" },
    },
  } as const;
  const base = {
    integration: "github",
    kind: "github",
    productKey: "product-a",
    profiles,
    bindings: {},
    host: "github.com",
  } as const;

  test("host binding wins over the product request, which wins over default, with provenance", () => {
    const host = selectCredentialProfile({
      ...base,
      bindings: { "product-a": { github: "work" } },
      request: "requested",
    });
    expect(host.ok).toBe(true);
    if (host.ok) {
      expect(host.role).toBe("work");
      expect(host.binding).toBe("host");
      expect(host.sourceKey).toEqual({ style: "literal", name: "WORK_TOKEN" });
    }

    const request = selectCredentialProfile({ ...base, request: "requested" });
    expect(request.ok).toBe(true);
    if (request.ok) {
      expect(request.role).toBe("requested");
      expect(request.binding).toBe("request");
    }

    const fallback = selectCredentialProfile(base);
    expect(fallback.ok).toBe(true);
    if (fallback.ok) {
      expect(fallback.role).toBe("default");
      expect(fallback.binding).toBe("default");
      expect(fallback.sourceKey).toEqual({ style: "literal", name: "GITHUB_TOKEN" });
    }
  });

  test("a host binding is its own audience, admits only that product and never widens the profile", () => {
    const narrow = {
      default: literalProfile("GITHUB_TOKEN"),
      work: {
        audience: ["other-product"],
        sourceKey: { style: "literal", name: "WORK_TOKEN" },
      },
    } as const;
    const viaBinding = selectCredentialProfile({
      ...base,
      profiles: narrow,
      bindings: { "product-a": { github: "work" } },
      request: "default",
    });
    expect(viaBinding.ok).toBe(true);
    if (viaBinding.ok) {
      expect(viaBinding.role).toBe("work");
      expect(viaBinding.binding).toBe("host");
    }

    const widened = selectCredentialProfile({
      ...base,
      productKey: "product-b",
      profiles: narrow,
      bindings: { "product-a": { github: "work" } },
      request: "work",
    });
    expect(widened.ok).toBe(false);
    if (!widened.ok) {
      expect(widened.reason).toBe("audience-refused");
      expect(widened.key).toContain("audience");
      expect(widened.message).toContain("product-b");
    }

    const otherRequested = selectCredentialProfile({
      ...base,
      productKey: "other-product",
      profiles: narrow,
      request: "work",
    });
    expect(otherRequested.ok).toBe(true);
    if (otherRequested.ok) {
      expect(otherRequested.binding).toBe("request");
      expect(otherRequested.role).toBe("work");
    }
  });

  test("a missing bound role or unset default yields profile-missing without fallback", () => {
    const missingRole = selectCredentialProfile({
      ...base,
      bindings: { "product-a": { github: "missing-role" } },
    });
    expect(missingRole.ok).toBe(false);
    if (!missingRole.ok) {
      expect(missingRole.reason).toBe("profile-missing");
      expect(missingRole.role).toBe("missing-role");
      expect(missingRole.message).toContain("missing-role");
    }

    const unsetDefault = selectCredentialProfile({
      ...base,
      profiles: { work: profiles.work },
      request: "default",
      productKey: "product-a",
    });
    expect(unsetDefault.ok).toBe(false);
    if (!unsetDefault.ok) {
      expect(unsetDefault.reason).toBe("profile-missing");
      expect(unsetDefault.message).toContain("default");
    }

    const noDefault = selectCredentialProfile({
      ...base,
      productKey: undefined,
      profiles: { work: profiles.work },
    });
    expect(noDefault.ok).toBe(false);
    if (!noDefault.ok) {
      expect(noDefault.reason).toBe("profile-missing");
      expect(noDefault.role).toBe("default");
      expect(noDefault.message).toContain("default");
    }
  });

  test("duplicate binding ambiguity names the key, product and integration", () => {
    const refusal = duplicateBindingRefusal("product-a", "github");
    expect(refusal.ok).toBe(false);
    expect(refusal.reason).toBe("duplicate-binding");
    expect(refusal.key).toBe("bindings.product-a.github");
    expect(refusal.message).toContain("product-a");
    expect(refusal.message).toContain("github");
    expect(refusal.message).toContain("ambiguous");
  });

  test("environment-family target checks refuse a changed integration host on every resolution", () => {
    const targeted = {
      default: {
        targets: ["github.com"],
        sourceKey: { style: "literal", name: "GITHUB_TOKEN" },
      },
    } as const;
    const admitted = selectCredentialProfile({ ...base, profiles: targeted, host: "github.com" });
    expect(admitted.ok).toBe(true);

    const changed = selectCredentialProfile({
      ...base,
      profiles: targeted,
      host: "ghe.example.com",
    });
    expect(changed.ok).toBe(false);
    if (!changed.ok) {
      expect(changed.reason).toBe("host-target-mismatch");
      expect(changed.key).toContain("targets");
      expect(changed.message).toContain("ghe.example.com");
      expect(changed.message).toContain("github.com");
    }

    const wrongDefault = selectCredentialProfile({ ...base, profiles, host: "gitlab.com" });
    expect(wrongDefault.ok).toBe(false);
    if (!wrongDefault.ok) expect(wrongDefault.reason).toBe("host-target-mismatch");

    const jira = selectCredentialProfile({
      integration: "jira",
      kind: "jira",
      productKey: "product-a",
      host: "other.example.com",
      profiles: {
        default: {
          targets: ["jira.example.com"],
          sourceKey: { style: "literal", name: "JIRA_TOKEN" },
        },
      },
      bindings: {},
    });
    expect(jira.ok).toBe(false);
    if (!jira.ok) {
      expect(jira.reason).toBe("host-target-mismatch");
      expect(jira.message).toContain("jira.example.com");
    }
  });

  test("invalid product and binding keys refuse product-key-invalid", () => {
    const invalidProduct = selectCredentialProfile({ ...base, productKey: "Bad_Key" });
    expect(invalidProduct.ok).toBe(false);
    if (!invalidProduct.ok) {
      expect(invalidProduct.reason).toBe("product-key-invalid");
      expect(invalidProduct.key).toBe("productKey");
      expect(invalidProduct.message).toContain("Bad_Key");
    }

    const invalidBinding = selectCredentialProfile({
      ...base,
      productKey: undefined,
      bindings: { Bad_Key: { github: "work" } },
    });
    expect(invalidBinding.ok).toBe(false);
    if (!invalidBinding.ok) {
      expect(invalidBinding.reason).toBe("product-key-invalid");
      expect(invalidBinding.key).toBe("bindings.Bad_Key");
    }
  });

  test("no declared product resolves no binding and uses only the default profile", () => {
    const result = selectCredentialProfile({
      ...base,
      productKey: undefined,
      bindings: { "product-a": { github: "work" } },
      request: "requested",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.role).toBe("default");
      expect(result.binding).toBe("default");
      expect(result.sourceKey).toEqual({ style: "literal", name: "GITHUB_TOKEN" });
    }
  });

  test("a no-product clone refuses a default profile with an explicit restricted audience unless implicit or wildcard", () => {
    const restricted = selectCredentialProfile({
      ...base,
      productKey: undefined,
      profiles: {
        default: {
          audience: ["product-a"],
          sourceKey: { style: "literal", name: "GITHUB_TOKEN" },
        },
      },
      bindings: { "product-a": { github: "work" } },
      request: "work",
    });
    expect(restricted.ok).toBe(false);
    if (!restricted.ok) {
      expect(restricted.reason).toBe("audience-refused");
      expect(restricted.role).toBe("default");
      expect(restricted.key).toBe("credentials.github.profiles.default.audience");
      expect(restricted.message ?? "").toMatch(/audience|product/);
    }

    for (const audience of [undefined, "*"] as const) {
      const admitted = selectCredentialProfile({
        ...base,
        productKey: undefined,
        profiles: {
          default: {
            ...(audience === undefined ? {} : { audience }),
            sourceKey: { style: "literal", name: "GITHUB_TOKEN" },
          },
        },
        bindings: {},
      });
      expect(admitted.ok).toBe(true);
      if (admitted.ok) {
        expect(admitted.role).toBe("default");
        expect(admitted.binding).toBe("default");
      }
    }
  });

  test("declared product keys validate grammar, reserved names, uniqueness and clone exclusion", () => {
    expect(
      validateDeclaredProductKeys([
        { productKey: "product-a", product: "Alpha" },
        { productKey: "product-b", product: "Beta" },
      ]),
    ).toEqual({ ok: true });

    const duplicate = validateDeclaredProductKeys([
      { productKey: "product-a", product: "Alpha" },
      { productKey: "product-a", product: "Beta" },
    ]);
    expect(duplicate.ok).toBe(false);
    if (!duplicate.ok) {
      expect(duplicate.code).toBe("declared-product-key.duplicate");
      expect(duplicate.key).toBe("product-a");
      expect(duplicate.message).toContain("Alpha");
      expect(duplicate.message).toContain("Beta");
    }

    for (const key of ["Bad_Key", "unbound", "projects"]) {
      const invalid = validateDeclaredProductKeys([{ productKey: key, product: "Bad" }]);
      expect(invalid.ok).toBe(false);
      if (!invalid.ok) expect(invalid.code).toBe("declared-product-key.invalid");
    }

    const cloneKey = validateDeclaredProductKeys([
      { productKey: "alpha-0123abcd", product: "Clone-shaped" },
    ]);
    expect(cloneKey.ok).toBe(false);
    if (!cloneKey.ok) {
      expect(cloneKey.code).toBe("declared-product-key.clone-identity");
      expect(cloneKey.key).toBe("alpha-0123abcd");
    }
  });
});
