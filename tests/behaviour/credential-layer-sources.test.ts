/**
 * TC-03 (PROOF-06) — host-layer credential sources: the host credentials
 * reader at <hostStateRoot>/credentials/config.yaml over injected filesystem
 * facts, host-layer origin reporting, declared product-key grammar and
 * uniqueness naming the key and both products, clone-key exclusion and the
 * no-declared-product default-only resolution.
 */
import { describe, expect, test } from "bun:test";
import {
  type HostCredentialsFileSystem,
  readHostCredentialsConfig,
} from "@delivery-os/adapters/file";
import {
  DECLARED_PRODUCT_KEY_PATTERN,
  isDeclaredProductKey,
} from "../../packages/core/src/contracts/projects";
import {
  selectCredentialProfile,
  validateCredentialBindings,
  validateDeclaredProductKeys,
} from "../../packages/core/src/domain/credential-layers";

const HOST_STATE_ROOT = "/host-state";
const HOST_FILE = `${HOST_STATE_ROOT}/credentials/config.yaml`;

type InjectedFs = HostCredentialsFileSystem & { readonly reads: Map<string, number> };

const injectedFs = (files: Readonly<Record<string, string>>): InjectedFs => {
  const reads = new Map<string, number>();
  return {
    reads,
    exists: (path) => Object.hasOwn(files, path),
    readText: (path) => {
      reads.set(path, (reads.get(path) ?? 0) + 1);
      const content = files[path];
      if (content === undefined) throw new Error("missing injected file");
      return content;
    },
  };
};

const hostYaml = (lines: readonly string[]): string => lines.join("\n");

const validHostText = hostYaml([
  "credentials:",
  "  github:",
  "    profiles:",
  "      default:",
  "        sourceKey:",
  "          style: literal",
  "          name: GITHUB_TOKEN",
  "      work:",
  "        audience: [product-a]",
  "        sourceKey:",
  "          style: command",
  "          program: /usr/bin/gh",
  '          args: ["auth", "token"]',
  "bindings:",
  "  product-a:",
  "    github: work",
]);

describe("TC-03 host-layer credentials reader", () => {
  test("an absent host file is the valid empty layer and performs no content read", () => {
    const fs = injectedFs({});
    const result = readHostCredentialsConfig({ hostStateRoot: HOST_STATE_ROOT, fs });
    expect(result).toEqual({
      ok: true,
      path: HOST_FILE,
      credentials: {},
      bindings: {},
      origins: {},
    });
    expect(fs.reads.size).toBe(0);
  });

  test("reads profiles and bindings and reports host-layer origins", () => {
    const fs = injectedFs({ [HOST_FILE]: validHostText });
    const result = readHostCredentialsConfig({ hostStateRoot: HOST_STATE_ROOT, fs });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.path).toBe(HOST_FILE);
    expect(result.credentials.github?.profiles.default?.sourceKey).toEqual({
      style: "literal",
      name: "GITHUB_TOKEN",
    });
    expect(result.credentials.github?.profiles.work?.sourceKey).toEqual({
      style: "command",
      program: "/usr/bin/gh",
      args: ["auth", "token"],
    });
    expect(result.bindings["product-a"]?.github).toBe("work");
    const origins = Object.entries(result.origins);
    expect(origins.length).toBeGreaterThan(0);
    for (const [, label] of origins) {
      expect(label).toMatch(/^layer=host file=\/host-state\/credentials\/config\.yaml line=\d+$/);
    }
    expect(
      origins.some(
        ([configPath, label]) =>
          configPath === "credentials.github.profiles.default.sourceKey.name" &&
          label.endsWith("line=7"),
      ),
    ).toBe(true);
    expect(fs.reads.get(HOST_FILE)).toBe(1);
  });

  test("refuses every branch the host file does not own by dotted field with the host-layer pointer", () => {
    for (const [text, expectedKey] of [
      [hostYaml(["integrations:", "  github:", "    host: github.com"]), "integrations.github"],
      [
        hostYaml([
          "provider:",
          "  credentials:",
          "    zai:",
          "      sourceKey:",
          "        style: literal",
          "        name: ZAI_API_KEY",
        ]),
        "provider.credentials.zai",
      ],
      [
        hostYaml([
          "github:",
          "  credential:",
          "    sourceKey:",
          "      style: literal",
          "      name: GITHUB_TOKEN",
        ]),
        "github.credential.sourceKey",
      ],
      [
        hostYaml([
          "jira:",
          "  credential:",
          "    sourceKey:",
          "      style: literal",
          "      name: JIRA_TOKEN",
        ]),
        "jira.credential.sourceKey",
      ],
      [hostYaml(["verify:", "  cap: 1"]), "verify"],
    ] as const) {
      const result = readHostCredentialsConfig({
        hostStateRoot: HOST_STATE_ROOT,
        fs: injectedFs({ [HOST_FILE]: text }),
      });
      expect(result.ok).toBe(false);
      if (result.ok) continue;
      expect(result.error.kind).toBe("config");
      expect(result.error.code).toBe("config.value.invalid");
      expect(result.error.key).toBe(expectedKey);
      expect(result.error.file).toBe(HOST_FILE);
      expect(result.error.message ?? "").toMatch(
        /credentials\/config\.yaml|credentials and bindings/,
      );
    }
  });

  test("validates profiles and bindings through the shared model", () => {
    const cases = [
      hostYaml([
        "credentials:",
        "  github:",
        "    profiles:",
        "      work:",
        "        sourceKey:",
        "          style: literal",
        "          name: WORK_TOKEN",
      ]),
      hostYaml([
        "credentials:",
        "  github:",
        "    profiles:",
        "      default:",
        "        sourceKey:",
        "          style: command",
        "          program: /usr/bin/gh",
        '          args: ["auth", "token", "--hostname", "example.com"]',
      ]),
      hostYaml([
        "credentials:",
        "  github:",
        "    profiles:",
        "      default:",
        "        targets: []",
        "        sourceKey:",
        "          style: literal",
        "          name: GITHUB_TOKEN",
      ]),
      hostYaml([
        "credentials:",
        "  jira:",
        "    profiles:",
        "      default:",
        "        sourceKey:",
        "          style: literal",
        "          name: JIRA_TOKEN",
      ]),
      hostYaml(["bindings:", "  Bad_Key:", "    github: default"]),
      hostYaml(["bindings:", "  alpha-0123abcd:", "    github: default"]),
    ];
    for (const text of cases) {
      const result = readHostCredentialsConfig({
        hostStateRoot: HOST_STATE_ROOT,
        fs: injectedFs({ [HOST_FILE]: text }),
      });
      expect(result.ok).toBe(false);
      if (result.ok) continue;
      expect(result.error.code).toBe("config.value.invalid");
      expect(result.error.key ?? "").not.toBe("");
    }
  });

  test("prototype-named styles refuse as typed config.value.invalid without throwing", () => {
    for (const style of ["constructor", "toString", "__proto__", "hasOwnProperty"]) {
      const text = hostYaml([
        "credentials:",
        "  github:",
        "    profiles:",
        "      default:",
        "        sourceKey:",
        `          style: ${style}`,
        "          name: GITHUB_TOKEN",
      ]);
      const result = readHostCredentialsConfig({
        hostStateRoot: HOST_STATE_ROOT,
        fs: injectedFs({ [HOST_FILE]: text }),
      });
      expect(result.ok).toBe(false);
      if (result.ok) continue;
      expect(result.error.kind).toBe("config");
      expect(result.error.code).toBe("config.value.invalid");
      expect(result.error.key).toBe("credentials.github.profiles.default.sourceKey.style");
      expect(result.error.file).toBe(HOST_FILE);
      expect(result.error.message ?? "").toContain("literal");
    }
  });

  test("duplicate binding keys refuse as config.value.invalid naming the duplicated key", () => {
    const text = hostYaml(["bindings:", "  product-a:", "    github: work", "    github: default"]);
    const result = readHostCredentialsConfig({
      hostStateRoot: HOST_STATE_ROOT,
      fs: injectedFs({ [HOST_FILE]: text }),
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("config.value.invalid");
    expect(`${result.error.key ?? ""} ${result.error.message ?? ""}`).toMatch(/github|bindings/);
  });
});

describe("TC-03 declared product keys and no-declared-product default", () => {
  test("the declared product-key predicate accepts valid keys and refuses invalid or reserved keys", () => {
    expect(DECLARED_PRODUCT_KEY_PATTERN).toBe("^[a-z0-9][a-z0-9-]{0,62}[a-z0-9]$");
    for (const key of ["ab", "product-a", "product-1", "projects-x", "my-unbound"]) {
      expect(isDeclaredProductKey(key), key).toEqual({ valid: true });
    }
    expect(isDeclaredProductKey("a")).toEqual({ valid: false, rejection: "length" });
    expect(isDeclaredProductKey("Bad_Key")).toEqual({ valid: false, rejection: "charset" });
    expect(isDeclaredProductKey("-ab")).toEqual({ valid: false, rejection: "hyphen-position" });
    expect(isDeclaredProductKey("ab-")).toEqual({ valid: false, rejection: "hyphen-position" });
    expect(isDeclaredProductKey("unbound")).toEqual({
      valid: false,
      rejection: "reserved-segment",
    });
    expect(isDeclaredProductKey("projects")).toEqual({
      valid: false,
      rejection: "reserved-segment",
    });
  });

  test("duplicate declared product keys refuse naming the key and both products", () => {
    const duplicate = validateDeclaredProductKeys([
      { productKey: "product-a", product: "Alpha" },
      { productKey: "product-b", product: "Beta" },
      { productKey: "product-a", product: "Gamma" },
    ]);
    expect(duplicate.ok).toBe(false);
    if (!duplicate.ok) {
      expect(duplicate.code).toBe("declared-product-key.duplicate");
      expect(duplicate.key).toBe("product-a");
      expect(duplicate.message).toContain("product-a");
      expect(duplicate.message).toContain("Alpha");
      expect(duplicate.message).toContain("Gamma");
    }
    expect(
      validateDeclaredProductKeys([
        { productKey: "product-a", product: "Alpha" },
        { productKey: "product-b", product: "Beta" },
      ]),
    ).toEqual({ ok: true });
    expect(validateDeclaredProductKeys([])).toEqual({ ok: true });
  });

  test("the clone identity is never a credential binding key", () => {
    const cloneKey = "alpha-0123abcd";
    const binding = validateCredentialBindings({ [cloneKey]: { github: "default" } });
    expect(binding.ok).toBe(false);
    if (!binding.ok) {
      expect(binding.key).toBe(`bindings.${cloneKey}`);
      expect(binding.message).toContain(cloneKey);
      expect(binding.message).toContain("clone key");
    }

    const selection = selectCredentialProfile({
      integration: "github",
      kind: "github",
      productKey: cloneKey,
      profiles: {
        default: { sourceKey: { style: "literal", name: "GITHUB_TOKEN" } },
      },
      bindings: {},
      host: "github.com",
    });
    expect(selection.ok).toBe(false);
    if (!selection.ok) {
      expect(selection.reason).toBe("product-key-invalid");
      expect(selection.message).toContain(cloneKey);
    }

    const declared = validateDeclaredProductKeys([{ productKey: cloneKey, product: "Clone" }]);
    expect(declared.ok).toBe(false);
    if (!declared.ok) {
      expect(declared.code).toBe("declared-product-key.clone-identity");
      expect(declared.key).toBe(cloneKey);
    }
  });

  test("a no-product clone refuses an explicit restricted default audience while implicit or wildcard default stays admitted", () => {
    const restrictedText = hostYaml([
      "credentials:",
      "  github:",
      "    profiles:",
      "      default:",
      "        audience: [product-a]",
      "        sourceKey:",
      "          style: literal",
      "          name: GITHUB_TOKEN",
    ]);
    const restricted = readHostCredentialsConfig({
      hostStateRoot: HOST_STATE_ROOT,
      fs: injectedFs({ [HOST_FILE]: restrictedText }),
    });
    expect(restricted.ok).toBe(true);
    if (!restricted.ok) return;
    const restrictedGithub = restricted.credentials.github;
    expect(restrictedGithub).toBeDefined();
    if (restrictedGithub === undefined) return;
    const refused = selectCredentialProfile({
      integration: "github",
      kind: "github",
      productKey: undefined,
      profiles: restrictedGithub.profiles,
      bindings: restricted.bindings,
      host: "github.com",
    });
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.reason).toBe("audience-refused");
      expect(refused.role).toBe("default");
      expect(refused.key).toBe("credentials.github.profiles.default.audience");
    }

    for (const audienceLine of [[], ['        audience: "*"']]) {
      const read = readHostCredentialsConfig({
        hostStateRoot: HOST_STATE_ROOT,
        fs: injectedFs({
          [HOST_FILE]: hostYaml([
            "credentials:",
            "  github:",
            "    profiles:",
            "      default:",
            ...audienceLine,
            "        sourceKey:",
            "          style: literal",
            "          name: GITHUB_TOKEN",
          ]),
        }),
      });
      expect(read.ok).toBe(true);
      if (!read.ok) continue;
      const profiles = read.credentials.github?.profiles;
      expect(profiles).toBeDefined();
      if (profiles === undefined) continue;
      const admitted = selectCredentialProfile({
        integration: "github",
        kind: "github",
        productKey: undefined,
        profiles,
        bindings: {},
        host: "github.com",
      });
      expect(admitted.ok).toBe(true);
      if (admitted.ok) {
        expect(admitted.role).toBe("default");
        expect(admitted.binding).toBe("default");
      }
    }
  });

  test("a clone with no declared product resolves no binding and uses only the default profile", () => {
    const read = readHostCredentialsConfig({
      hostStateRoot: HOST_STATE_ROOT,
      fs: injectedFs({ [HOST_FILE]: validHostText }),
    });
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    const github = read.credentials.github;
    expect(github).toBeDefined();
    if (github === undefined) return;

    const defaultOnly = selectCredentialProfile({
      integration: "github",
      kind: "github",
      productKey: undefined,
      profiles: github.profiles,
      bindings: read.bindings,
      request: "work",
      host: "github.com",
    });
    expect(defaultOnly.ok).toBe(true);
    if (defaultOnly.ok) {
      expect(defaultOnly.role).toBe("default");
      expect(defaultOnly.binding).toBe("default");
      expect(defaultOnly.sourceKey).toEqual({ style: "literal", name: "GITHUB_TOKEN" });
    }

    const bound = selectCredentialProfile({
      integration: "github",
      kind: "github",
      productKey: "product-a",
      profiles: github.profiles,
      bindings: read.bindings,
      host: "github.com",
    });
    expect(bound.ok).toBe(true);
    if (bound.ok) {
      expect(bound.role).toBe("work");
      expect(bound.binding).toBe("host");
      expect(bound.sourceKey).toEqual({
        style: "command",
        program: "/usr/bin/gh",
        args: ["auth", "token"],
      });
    }
  });
});
