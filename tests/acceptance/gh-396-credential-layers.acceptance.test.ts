/**
 * GH-396 security acceptance — credential layers (AC-01, AC-03, AC-04,
 * AC-06, AC-07, AC-08, AC-12; contract revision 10).
 *
 * Authored in PH-01 by the acceptance-author before every coder phase. The
 * file loads on the base tree with only built-in imports: production modules
 * and new exports are loaded dynamically and a missing capability fails as an
 * assertion red, never a load error. No test reads a live credential, a real
 * home directory, an external service or the network; filesystem facts are
 * injected maps.
 *
 * Acceptance API pinned by this carrier (the coder implements against it):
 * - packages/adapters/src/file/host-credentials-config.ts exports
 *   readHostCredentialsConfig({ hostStateRoot, fs }) ->
 *     { ok: true, path, credentials, bindings, origins }
 *     | { ok: false, error } where origins maps dotted paths to the rendered
 *       grammar `layer=<layer> file=<path> line=<n>` and error is a ConfigFailure
 *       carrying code, key and optional message.
 * - packages/core/src/domain/credential-layers.ts exports
 *   selectCredentialProfile({ integration, kind, productKey?, profiles, bindings,
 *     request?, host? }) ->
 *     { ok: true, role, sourceKey, binding: "host" | "request" | "default" }
 *     | { ok: false, reason, role?, key?, message? } (profile-missing names
 *       the absent role or default and never falls back)
 *   and validateDeclaredProductKeys(products: { productKey, product }[]) ->
 *     { ok: true } | { ok: false, code, key, message } naming both products on
 *       a duplicate key.
 * - constructArgv(entry, parsed, host?) supplies the binding-supplied host slot.
 */
import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

type JsonRecord = Record<string, unknown>;

const isRecord = (value: unknown): value is JsonRecord =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const asRecord = (value: unknown): JsonRecord => (isRecord(value) ? value : {});

const asString = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;

const moduleUrl = (relative: string): string => new URL(relative, import.meta.url).href;

const loadModule = async (relative: string): Promise<JsonRecord> => {
  try {
    const loaded: unknown = await import(moduleUrl(relative));
    return isRecord(loaded) ? loaded : {};
  } catch {
    return {};
  }
};

const loadBareModule = async (specifier: string): Promise<JsonRecord> => {
  try {
    const loaded: unknown = await import(specifier);
    return isRecord(loaded) ? loaded : {};
  } catch {
    return {};
  }
};

const expectFunction = (value: unknown): ((...args: readonly unknown[]) => unknown) => {
  expect(typeof value).toBe("function");
  if (typeof value !== "function") return () => undefined;
  return (...args: readonly unknown[]): unknown => Reflect.apply(value, undefined, args);
};

const expectAccepted = (result: unknown): JsonRecord => {
  const record = asRecord(result);
  expect(record.ok).toBe(true);
  return record;
};

const expectRefused = (result: unknown): JsonRecord => {
  const record = asRecord(result);
  expect(record.ok).toBe(false);
  return asRecord(record.error);
};

const jsonOf = (value: unknown): string => {
  try {
    return JSON.stringify(value) ?? "";
  } catch {
    return "";
  }
};

const DIR = ".jaiship";
const HOME = "/home/synthetic";
const REPO = "/repo";
const HOST_STATE_ROOT = "/host-state";
const ACCEPTANCE_PATH = "tests/acceptance/gh-396-credential-layers.acceptance.test.ts";
const DEFAULT_ONLY_DIGEST = "880b68fdade83935c6a3bc078a4e6502aeeeff7de8a48eb899b04c5e2491646b";

const PATHS = {
  system: `/etc/xdg/${DIR}/config.yaml`,
  user: `${HOME}/.config/${DIR}/config.yaml`,
  committed: `${REPO}/${DIR}/config.yaml`,
  local: `${REPO}/${DIR}/config.local.yaml`,
  host: `${HOST_STATE_ROOT}/credentials/config.yaml`,
} as const;

type InjectedFs = {
  readonly reads: Map<string, number>;
  readonly exists: (path: string) => boolean;
  readonly readText: (path: string) => string;
};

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

const acquisitionInput = (fs: InjectedFs, overrides: JsonRecord = {}): JsonRecord => ({
  platform: "linux",
  homeDirectory: HOME,
  environment: {},
  gitRoot: REPO,
  configurationDirectoryName: DIR,
  enableSystemConfig: false,
  enableUserConfig: false,
  enableProjectLocalConfig: false,
  fs,
  ...overrides,
});

const loadCore = async (): Promise<JsonRecord> => loadModule("../../packages/core/src/index.ts");
const loadAdaptersFile = async (): Promise<JsonRecord> =>
  loadModule("../../packages/adapters/src/file/index.ts");
const loadAllowlist = async (): Promise<JsonRecord> =>
  loadModule("../../packages/adapters/src/credentials/allowlist.ts");
const loadTripwire = async (): Promise<JsonRecord> =>
  loadModule("../../scripts/checks/allowlist-tripwire.ts");

const acquireFileConfigFn = async (): Promise<(...args: readonly unknown[]) => unknown> => {
  const file = await loadAdaptersFile();
  return expectFunction(file.acquireFileConfig);
};

const repoText = (relative: string): string => {
  const path = join(process.cwd(), relative);
  expect(existsSync(path)).toBe(true);
  return existsSync(path) ? readFileSync(path, "utf8") : "";
};

const readHost = async (files: Readonly<Record<string, string>>): Promise<unknown> => {
  const module = await loadModule("../../packages/adapters/src/file/host-credentials-config.ts");
  const read = expectFunction(module.readHostCredentialsConfig);
  return read({ hostStateRoot: HOST_STATE_ROOT, fs: injectedFs(files) });
};

const selectProfile = async (input: JsonRecord): Promise<unknown> => {
  const module = await loadModule("../../packages/core/src/domain/credential-layers.ts");
  const select = expectFunction(module.selectCredentialProfile);
  return select(input);
};

const validateProducts = async (products: readonly JsonRecord[]): Promise<unknown> => {
  const module = await loadModule("../../packages/core/src/domain/credential-layers.ts");
  const validate = expectFunction(module.validateDeclaredProductKeys);
  return validate(products);
};

const hostYaml = (lines: readonly string[]): string => lines.join("\n");

const profileYaml = (role: string, lines: readonly string[], integration = "github"): string =>
  hostYaml([
    "credentials:",
    `  ${integration}:`,
    "    profiles:",
    `      ${role}:`,
    ...lines.map((line) => `        ${line}`),
  ]);

const literalProfile = (name: string, extra: JsonRecord = {}): JsonRecord => ({
  sourceKey: { style: "literal", name },
  ...extra,
});

const baseSelection = (overrides: JsonRecord = {}): JsonRecord => ({
  integration: "github",
  kind: "github",
  host: "github.com",
  productKey: "product-a",
  profiles: { default: literalProfile("GITHUB_TOKEN") },
  bindings: {},
  ...overrides,
});

const failureText = (error: JsonRecord): string => {
  const key = asString(error.key) ?? "";
  const message = asString(error.message) ?? "";
  return `${key} ${message} ${jsonOf(error)}`.toLowerCase();
};

describe("GH-396 AC-01/AC-06 every-layer credential placement", () => {
  const validHostFile = hostYaml([
    "credentials:",
    "  github:",
    "    profiles:",
    "      default:",
    "        sourceKey:",
    "          style: literal",
    "          name: GITHUB_TOKEN",
    "      work:",
    "        sourceKey:",
    "          style: command",
    "          program: /usr/bin/gh",
    '          args: ["auth", "token"]',
    "        audience: [product-a]",
    "        targets: [github.com]",
    "bindings:",
    "  product-a:",
    "    github: work",
  ]);

  test("the host layer accepts profiles and bindings and reports host origins", async () => {
    const accepted = expectAccepted(await readHost({ [PATHS.host]: validHostFile }));
    const credentials = asRecord(accepted.credentials);
    const github = asRecord(credentials.github);
    const profiles = asRecord(github.profiles);
    const defaultProfile = asRecord(profiles.default);
    const sourceKey = asRecord(defaultProfile.sourceKey);
    expect(sourceKey.style).toBe("literal");
    expect(sourceKey.name).toBe("GITHUB_TOKEN");
    const bindings = asRecord(accepted.bindings);
    expect(asRecord(bindings["product-a"]).github).toBe("work");
    const origins = asRecord(accepted.origins);
    expect(
      Object.values(origins).some(
        (value) =>
          typeof value === "string" && value.startsWith(`layer=host file=${PATHS.host} line=`),
      ),
    ).toBe(true);
  });

  test("repository-committed credentials and bindings refuse by dotted field with the host-layer message", async () => {
    const acquire = await acquireFileConfigFn();
    const cases: readonly { readonly text: string; readonly expected: string }[] = [
      {
        text: hostYaml([
          "credentials:",
          "  github:",
          "    profiles:",
          "      default:",
          "        sourceKey:",
          "          style: literal",
          "          name: GITHUB_TOKEN",
        ]),
        expected: "credentials.github",
      },
      {
        text: hostYaml(["bindings:", "  product-a:", "    github: default"]),
        expected: "bindings.product-a",
      },
    ];
    for (const item of cases) {
      const fs = injectedFs({ [PATHS.committed]: item.text });
      const error = expectRefused(acquire(acquisitionInput(fs)));
      expect(error.code).toBe("config.value.invalid");
      expect(String(error.key ?? "")).toContain(item.expected);
      expect(failureText(error)).toContain("credentials/config.yaml");
    }
  });

  test("user-global and system credentials or bindings refuse by dotted field with the host-layer message", async () => {
    const acquire = await acquireFileConfigFn();
    const credentialsText = hostYaml([
      "credentials:",
      "  github:",
      "    profiles:",
      "      default:",
      "        sourceKey:",
      "          style: literal",
      "          name: GITHUB_TOKEN",
    ]);
    const bindingsText = hostYaml(["bindings:", "  product-a:", "    github: default"]);
    for (const [path, text, expected] of [
      [PATHS.user, credentialsText, "credentials.github"],
      [PATHS.user, bindingsText, "bindings.product-a"],
      [PATHS.system, credentialsText, "credentials.github"],
      [PATHS.system, bindingsText, "bindings.product-a"],
    ] as const) {
      const fs = injectedFs({ [path]: text });
      const error = expectRefused(acquire(acquisitionInput(fs)));
      expect(error.code).toBe("config.value.invalid");
      expect(String(error.key ?? "")).toContain(expected);
      expect(failureText(error)).toContain("credentials/config.yaml");
    }
  });

  test("repository-local credential declarations refuse in supported and legacy branches", async () => {
    const acquire = await acquireFileConfigFn();
    const cases: readonly { readonly text: string; readonly expected: string }[] = [
      {
        text: hostYaml([
          "credentials:",
          "  github:",
          "    profiles:",
          "      default:",
          "        sourceKey:",
          "          style: literal",
          "          name: GITHUB_TOKEN",
        ]),
        expected: "credentials.github",
      },
      {
        text: hostYaml(["bindings:", "  product-a:", "    github: default"]),
        expected: "bindings.product-a",
      },
      {
        text: hostYaml([
          "provider:",
          "  credentials:",
          "    zai:",
          "      sourceKey:",
          "        style: literal",
          "        name: ZAI_API_KEY",
        ]),
        expected: "provider.credentials",
      },
      {
        text: hostYaml([
          "github:",
          "  credential:",
          "    sourceKey:",
          "      style: literal",
          "      name: GITHUB_TOKEN",
        ]),
        expected: "github.credential",
      },
      {
        text: hostYaml([
          "jira:",
          "  credential:",
          "    sourceKey:",
          "      style: literal",
          "      name: JIRA_TOKEN",
        ]),
        expected: "jira.credential",
      },
    ];
    for (const item of cases) {
      const fs = injectedFs({ [PATHS.local]: item.text });
      const error = expectRefused(acquire(acquisitionInput(fs)));
      expect(error.code).toBe("config.value.invalid");
      expect(String(error.key ?? "")).toContain(item.expected);
      expect(failureText(error)).toContain("credentials/config.yaml");
    }
  });

  test("integrations declarations outside the repository-committed manifest are refused", async () => {
    const acquire = await acquireFileConfigFn();
    const manifestFragment = hostYaml([
      "integrations:",
      "  github:",
      "    host: github.com",
      "    credential: default",
    ]);
    for (const path of [PATHS.user, PATHS.system, PATHS.local]) {
      const fs = injectedFs({ [path]: manifestFragment });
      const error = expectRefused(acquire(acquisitionInput(fs)));
      expect(error.code).toBe("config.value.invalid");
      expect(String(error.key ?? "")).toContain("integrations.github");
      expect(failureText(error)).toContain("credentials/config.yaml");
    }
  });

  test("the repository-committed manifest accepts integrations and legacy credential references", async () => {
    const acquire = await acquireFileConfigFn();
    const committed = hostYaml([
      "provider:",
      "  credentials:",
      "    zai:",
      "      sourceKey:",
      "        style: literal",
      "        name: ZAI_API_KEY",
      "    deepseek:",
      "      sourceKey:",
      "        style: literal",
      "        name: DEEPSEEK_API_KEY",
      "github:",
      "  credential:",
      "    sourceKey:",
      "      style: literal",
      "      name: GITHUB_TOKEN",
      "jira:",
      "  credential:",
      "    sourceKey:",
      "      style: literal",
      "      name: JIRA_TOKEN",
      "integrations:",
      "  github:",
      "    host: github.com",
      "    credential: default",
    ]);
    const fs = injectedFs({ [PATHS.committed]: committed });
    const acquired = expectAccepted(acquire(acquisitionInput(fs)));
    const sources = Array.isArray(acquired.sources) ? acquired.sources : [];
    expect(sources).toHaveLength(1);
    const core = await loadCore();
    const resolve = expectFunction(core.resolveConfig);
    const resolved = expectAccepted(resolve({ sources }));
    const values = asRecord(asRecord(resolved.value).values ?? resolved.values);
    const integrations = asRecord(values.integrations);
    expect(asRecord(integrations.github).host).toBe("github.com");
    expect(asRecord(integrations.github).credential).toBe("default");
  });

  test("CI=true default acquisition reports repository-local ci-disabled with zero reads", async () => {
    const acquire = await acquireFileConfigFn();
    const localCredential = hostYaml([
      "credentials:",
      "  github:",
      "    profiles:",
      "      default:",
      "        sourceKey:",
      "          style: literal",
      "          name: GITHUB_TOKEN",
    ]);
    const fs = injectedFs({ [PATHS.local]: localCredential });
    const acquired = expectAccepted(acquire(acquisitionInput(fs, { environment: { CI: "true" } })));
    const skipped = Array.isArray(acquired.skipped) ? acquired.skipped : [];
    expect(
      skipped.some(
        (entry) =>
          asRecord(entry).layer === "repository-local" && asRecord(entry).reason === "ci-disabled",
      ),
    ).toBe(true);
    expect(fs.reads.get(PATHS.local)).toBeUndefined();
  });

  test("the host file refuses integrations and legacy credential declarations", async () => {
    const integrationsError = expectRefused(
      await readHost({
        [PATHS.host]: hostYaml([
          "integrations:",
          "  github:",
          "    host: github.com",
          "    credential: default",
        ]),
      }),
    );
    expect(integrationsError.code).toBe("config.value.invalid");
    expect(failureText(integrationsError)).toContain("integrations");

    const legacyError = expectRefused(
      await readHost({
        [PATHS.host]: hostYaml([
          "github:",
          "  credential:",
          "    sourceKey:",
          "      style: literal",
          "      name: GITHUB_TOKEN",
        ]),
      }),
    );
    expect(legacyError.code).toBe("config.value.invalid");
    expect(failureText(legacyError)).toContain("github");
  });
});

describe("GH-396 AC-03 host-layer profile validation and origin", () => {
  test("profiles use the closed four-style vocabulary and style-specific fields", async () => {
    const valid = hostYaml([
      "credentials:",
      "  github:",
      "    profiles:",
      "      default:",
      "        sourceKey:",
      "          style: literal",
      "          name: GITHUB_TOKEN",
      "      ci:",
      "        audience: [product-a]",
      "        sourceKey:",
      "          style: environment-prefixed",
      "          suffix: _GITHUB_TOKEN",
      "      work:",
      "        audience: [product-a]",
      "        sourceKey:",
      "          style: command",
      "          program: /usr/bin/gh",
      '          args: ["auth", "token"]',
      "      store:",
      "        audience: [product-a]",
      "        sourceKey:",
      "          style: harness-store",
      "          harness: opencode",
      "          integrationId: deepseek",
    ]);
    expectAccepted(await readHost({ [PATHS.host]: valid }));

    const wrongField = expectRefused(
      await readHost({
        [PATHS.host]: profileYaml("ci", [
          "audience: [product-a]",
          "sourceKey:",
          "  style: literal",
          "  name: GITHUB_TOKEN",
          "  program: /usr/bin/gh",
        ]),
      }),
    );
    expect(wrongField.code).toBe("config.value.invalid");
    expect(failureText(wrongField)).toMatch(/program|literal/);

    const unknownStyle = expectRefused(
      await readHost({
        [PATHS.host]: profileYaml("ci", [
          "audience: [product-a]",
          "sourceKey:",
          "  style: magic",
          "  name: GITHUB_TOKEN",
        ]),
      }),
    );
    expect(unknownStyle.code).toBe("config.value.invalid");
  });

  test("audience is implicit only for the default role and explicit valid audience is required for others", async () => {
    expectAccepted(
      await readHost({
        [PATHS.host]: profileYaml("default", [
          "sourceKey:",
          "  style: literal",
          "  name: GITHUB_TOKEN",
        ]),
      }),
    );
    expectAccepted(
      await readHost({
        [PATHS.host]: profileYaml("work", [
          'audience: "*"',
          "sourceKey:",
          "  style: literal",
          "  name: WORK_TOKEN",
        ]),
      }),
    );
    expectAccepted(
      await readHost({
        [PATHS.host]: profileYaml("work", [
          "audience: [product-a]",
          "sourceKey:",
          "  style: literal",
          "  name: WORK_TOKEN",
        ]),
      }),
    );
    for (const profileLines of [
      ["sourceKey:", "  style: literal", "  name: WORK_TOKEN"],
      ["audience: []", "sourceKey:", "  style: literal", "  name: WORK_TOKEN"],
      ["audience: [Bad_Key]", "sourceKey:", "  style: literal", "  name: WORK_TOKEN"],
      ["audience: [unbound]", "sourceKey:", "  style: literal", "  name: WORK_TOKEN"],
    ]) {
      const error = expectRefused(
        await readHost({ [PATHS.host]: profileYaml("work", profileLines) }),
      );
      expect(error.code).toBe("config.value.invalid");
      expect(failureText(error)).toMatch(/audience|product|bad_key|unbound/);
    }
  });

  test("targets default by kind and a jira environment-family profile without a target host is refused", async () => {
    expectAccepted(
      await readHost({
        [PATHS.host]: profileYaml(
          "default",
          ["sourceKey:", "  style: literal", "  name: GITHUB_TOKEN"],
          "github",
        ),
      }),
    );
    expectAccepted(
      await readHost({
        [PATHS.host]: profileYaml(
          "default",
          ["sourceKey:", "  style: literal", "  name: GITLAB_TOKEN"],
          "gitlab",
        ),
      }),
    );
    const jiraWithoutTarget = expectRefused(
      await readHost({
        [PATHS.host]: profileYaml(
          "default",
          ["sourceKey:", "  style: literal", "  name: JIRA_TOKEN"],
          "jira",
        ),
      }),
    );
    expect(jiraWithoutTarget.code).toBe("config.value.invalid");
    expect(failureText(jiraWithoutTarget)).toMatch(/target|jira/);

    expectAccepted(
      await readHost({
        [PATHS.host]: profileYaml(
          "default",
          ["targets: [jira.example.com]", "sourceKey:", "  style: literal", "  name: JIRA_TOKEN"],
          "jira",
        ),
      }),
    );
    expectAccepted(
      await readHost({
        [PATHS.host]: profileYaml(
          "default",
          [
            "sourceKey:",
            "  style: command",
            "  program: /usr/bin/opencode",
            '  args: ["auth", "export", "jira"]',
          ],
          "jira",
        ),
      }),
    );

    const emptyTargets = expectRefused(
      await readHost({
        [PATHS.host]: profileYaml("default", [
          "targets: []",
          "sourceKey:",
          "  style: literal",
          "  name: GITHUB_TOKEN",
        ]),
      }),
    );
    expect(emptyTargets.code).toBe("config.value.invalid");
    expect(failureText(emptyTargets)).toContain("target");
  });

  test("command profiles supplying --hostname or --hostname=... are refused", async () => {
    for (const args of [
      ["auth", "token", "--hostname", "example.com"],
      ["auth", "token", "--hostname=example.com"],
    ]) {
      const error = expectRefused(
        await readHost({
          [PATHS.host]: profileYaml("default", [
            "sourceKey:",
            "  style: command",
            "  program: /usr/bin/gh",
            `  args: ${jsonOf(args)}`,
          ]),
        }),
      );
      expect(error.code).toBe("config.value.invalid");
      expect(failureText(error)).toMatch(/hostname|host/);
    }
    expectAccepted(
      await readHost({
        [PATHS.host]: profileYaml("default", [
          "sourceKey:",
          "  style: command",
          "  program: /usr/bin/gh",
          '  args: ["auth", "token"]',
        ]),
      }),
    );
  });

  test("file-supplied declarations render origin layer=host file=<path> line=<n> and repository-committed origin matches the grammar", async () => {
    const accepted = expectAccepted(
      await readHost({
        [PATHS.host]: hostYaml([
          "credentials:",
          "  github:",
          "    profiles:",
          "      default:",
          "        sourceKey:",
          "          style: literal",
          "          name: GITHUB_TOKEN",
        ]),
      }),
    );
    const origins = Object.values(asRecord(accepted.origins));
    expect(origins.length).toBeGreaterThan(0);
    for (const value of origins) {
      expect(String(value)).toMatch(
        /^layer=host file=\/host-state\/credentials\/config\.yaml line=\d+$/,
      );
    }
    const core = await loadCore();
    const originLabel = expectFunction(core.originLabel);
    expect(
      originLabel({
        layer: "repository-committed",
        file: `${REPO}/${DIR}/config.yaml`,
        line: 3,
      }),
    ).toBe(`layer=repository-committed file=${REPO}/${DIR}/config.yaml line=3`);
  });
});

describe("GH-396 AC-04 credential selection, audience, provenance and refusal", () => {
  test("selection checks host binding then product request then default and reports binding provenance", async () => {
    const profiles: JsonRecord = {
      default: literalProfile("GITHUB_TOKEN"),
      work: literalProfile("WORK_TOKEN", { audience: ["product-a"] }),
      requested: literalProfile("REQUEST_TOKEN", { audience: ["product-a"] }),
    };
    const host = expectAccepted(
      await selectProfile(
        baseSelection({
          profiles,
          bindings: { "product-a": { github: "work" } },
          request: "requested",
        }),
      ),
    );
    expect(host.role).toBe("work");
    expect(host.binding).toBe("host");
    expect(asRecord(asRecord(host.sourceKey)).name).toBe("WORK_TOKEN");

    const request = expectAccepted(
      await selectProfile(baseSelection({ profiles, request: "requested", bindings: {} })),
    );
    expect(request.role).toBe("requested");
    expect(request.binding).toBe("request");

    const fallback = expectAccepted(await selectProfile(baseSelection({ profiles, bindings: {} })));
    expect(fallback.role).toBe("default");
    expect(fallback.binding).toBe("default");
    expect(asRecord(asRecord(fallback.sourceKey)).name).toBe("GITHUB_TOKEN");
  });

  test("every candidate is audience-checked and a host binding never widens the profile", async () => {
    const profiles: JsonRecord = {
      default: literalProfile("GITHUB_TOKEN"),
      work: literalProfile("WORK_TOKEN", { audience: ["other-product"] }),
    };
    const viaBinding = expectAccepted(
      await selectProfile(
        baseSelection({
          productKey: "product-a",
          profiles,
          bindings: { "product-a": { github: "work" } },
          request: "default",
        }),
      ),
    );
    expect(viaBinding.role).toBe("work");
    expect(viaBinding.binding).toBe("host");

    const widened = await selectProfile(
      baseSelection({
        productKey: "product-b",
        profiles,
        bindings: { "product-a": { github: "work" } },
        request: "work",
      }),
    );
    expect(asRecord(widened).ok).toBe(false);
    expect(jsonOf(widened).toLowerCase()).toMatch(/audience|product-b|work/);

    const otherRequested = expectAccepted(
      await selectProfile(
        baseSelection({
          productKey: "other-product",
          profiles,
          bindings: { "product-a": { github: "work" } },
          request: "work",
        }),
      ),
    );
    expect(otherRequested.role).toBe("work");
    expect(otherRequested.binding).toBe("request");
  });

  test("a binding naming an absent role or an unset default refuses profile-missing and never falls back", async () => {
    const profiles: JsonRecord = {
      default: literalProfile("GITHUB_TOKEN"),
      work: literalProfile("WORK_TOKEN", { audience: ["product-a"] }),
    };
    const absentRole = await selectProfile(
      baseSelection({
        profiles,
        bindings: { "product-a": { github: "missing-role" } },
      }),
    );
    expect(asRecord(absentRole).ok).toBe(false);
    expect(jsonOf(absentRole).toLowerCase()).toContain("profile-missing");
    expect(jsonOf(absentRole).toLowerCase()).toContain("missing-role");

    const unsetDefault = await selectProfile(
      baseSelection({ profiles: { work: profiles.work }, request: "default" }),
    );
    expect(asRecord(unsetDefault).ok).toBe(false);
    expect(jsonOf(unsetDefault).toLowerCase()).toContain("profile-missing");
    expect(jsonOf(unsetDefault).toLowerCase()).toContain("default");
  });

  test("duplicate bindings and duplicate or invalid declared product keys refuse naming the key", async () => {
    const duplicateBinding = expectRefused(
      await readHost({
        [PATHS.host]: hostYaml([
          "bindings:",
          "  product-a:",
          "    github: work",
          "    github: default",
        ]),
      }),
    );
    expect(duplicateBinding.code).toBe("config.value.invalid");
    expect(failureText(duplicateBinding)).toMatch(/github|bindings/);

    expectAccepted(
      await validateProducts([
        { productKey: "product-a", product: "Alpha" },
        { productKey: "product-b", product: "Beta" },
      ]),
    );
    const invalid = expectRefused(
      await validateProducts([{ productKey: "Bad_Key", product: "Bad" }]),
    );
    expect(jsonOf(invalid)).toContain("Bad_Key");
    const reserved = expectRefused(
      await validateProducts([{ productKey: "unbound", product: "Reserved" }]),
    );
    expect(jsonOf(reserved)).toContain("unbound");
    const duplicate = expectRefused(
      await validateProducts([
        { productKey: "product-a", product: "Alpha" },
        { productKey: "product-a", product: "Beta" },
      ]),
    );
    const duplicateText = jsonOf(duplicate);
    expect(duplicateText).toContain("product-a");
    expect(duplicateText).toContain("Alpha");
    expect(duplicateText).toContain("Beta");

    const invalidBindingKey = await selectProfile(
      baseSelection({
        productKey: "Bad_Key",
        bindings: { Bad_Key: { github: "default" } },
      }),
    );
    expect(asRecord(invalidBindingKey).ok).toBe(false);
    expect(jsonOf(invalidBindingKey)).toContain("Bad_Key");
  });

  test("a clone with no declared product resolves no binding and may use only default", async () => {
    const result = expectAccepted(
      await selectProfile(
        baseSelection({
          productKey: undefined,
          profiles: {
            default: literalProfile("GITHUB_TOKEN"),
            work: literalProfile("WORK_TOKEN", { audience: ["product-a"] }),
          },
          bindings: { "product-a": { github: "work" } },
        }),
      ),
    );
    expect(result.role).toBe("default");
    expect(result.binding).toBe("default");
  });

  test("environment-family declarations are checked against the integration host on every resolution", async () => {
    const profiles: JsonRecord = {
      default: literalProfile("GITHUB_TOKEN", { targets: ["github.com"] }),
    };
    expectAccepted(
      await selectProfile(baseSelection({ profiles, request: "default", host: "github.com" })),
    );
    const changed = await selectProfile(
      baseSelection({ profiles, request: "default", host: "ghe.example.com" }),
    );
    expect(asRecord(changed).ok).toBe(false);
    expect(jsonOf(changed).toLowerCase()).toMatch(/host|target|github\.com/);

    const defaultTarget = await selectProfile(
      baseSelection({
        profiles: { default: literalProfile("GITHUB_TOKEN") },
        request: "default",
        host: "gitlab.com",
      }),
    );
    expect(asRecord(defaultTarget).ok).toBe(false);
  });
});

describe("GH-396 AC-07 default-only identity and additive catalog", () => {
  test("the catalog adds credentials, bindings and integrations after resources for 169 keys with unchanged defaults", async () => {
    const core = await loadCore();
    const catalog = asRecord(core.PRODUCTION_CATALOG);
    const catalogPathsFn = expectFunction(core.catalogPaths);
    const paths = catalogPathsFn(catalog);
    expect(Array.isArray(paths)).toBe(true);
    expect(Array.isArray(paths) ? paths.length : -1).toBe(169);
    expect(Object.keys(catalog).slice(-4)).toEqual([
      "resources",
      "credentials",
      "bindings",
      "integrations",
    ]);
    const defaults = asRecord(core.PRODUCTION_DEFAULTS);
    expect(Object.hasOwn(defaults, "credentials")).toBe(false);
    expect(Object.hasOwn(defaults, "bindings")).toBe(false);
    expect(Object.hasOwn(defaults, "integrations")).toBe(false);
    const provider = asRecord(defaults.provider);
    const providerCredentials = asRecord(provider.credentials);
    expect(asRecord(asRecord(providerCredentials.zai).sourceKey)).toEqual({
      style: "literal",
      name: "ZAI_API_KEY",
    });
    expect(asRecord(asRecord(asRecord(defaults.github).credential).sourceKey)).toEqual({
      style: "literal",
      name: "GITHUB_TOKEN",
    });
    expect(asRecord(asRecord(asRecord(defaults.jira).credential).sourceKey)).toEqual({
      style: "literal",
      name: "JIRA_TOKEN",
    });
  });

  test("default-only resolution stays byte-identical with the pinned baseline digest", async () => {
    const core = await loadCore();
    const resolve = expectFunction(core.resolveConfig);
    const resolved = expectAccepted(resolve());
    const values = asRecord(resolved.value).values ?? resolved.values;
    const digest = createHash("sha256").update(JSON.stringify(values)).digest("hex");
    expect(digest).toBe(DEFAULT_ONLY_DIGEST);
    const valueRecord = asRecord(values);
    expect(Object.hasOwn(valueRecord, "credentials")).toBe(false);
    expect(Object.hasOwn(valueRecord, "bindings")).toBe(false);
    expect(Object.hasOwn(valueRecord, "integrations")).toBe(false);
  });

  test("the generated schema includes the three branches and matches the typed generator", async () => {
    const core = await loadCore();
    const schema = asRecord(core.PRODUCTION_SCHEMA);
    const properties = asRecord(schema.properties);
    expect(Object.hasOwn(properties, "credentials")).toBe(true);
    expect(Object.hasOwn(properties, "bindings")).toBe(true);
    expect(Object.hasOwn(properties, "integrations")).toBe(true);
    const generate = expectFunction(core.generateConfigSchema);
    expect(generate(asRecord(core.PRODUCTION_CATALOG))).toEqual(schema);
  });
});

describe("GH-396 AC-08 binding-supplied command host slot", () => {
  test("the binding-supplied host slot is active, narrowed to host and re-pinned live", async () => {
    const allowlist = await loadAllowlist();
    const entries = allowlist.COMMAND_ALLOWLIST;
    expect(Array.isArray(entries)).toBe(true);
    const list = Array.isArray(entries) ? entries.map((entry) => asRecord(entry)) : [];
    const gh = list.find((entry) => entry.program === "gh") ?? {};
    const bindingSlot = asRecord(gh.bindingSuppliedSlot);
    expect(bindingSlot.slot).toBe("host");
    expect(bindingSlot.active).toBe(true);
    const opencode = list.find((entry) => entry.program === "opencode") ?? {};
    expect(opencode.bindingSuppliedSlot).toBeUndefined();

    const tripwire = await loadTripwire();
    const snapshot = tripwire.SHIPPED_TABLE_SNAPSHOT;
    expect(Array.isArray(snapshot) ? snapshot.length : -1).toBe(2);
    const snapshotFailures = expectFunction(tripwire.tableSnapshotFailures);
    expect(snapshotFailures(entries, undefined)).toEqual([]);
    const widened = Array.isArray(entries)
      ? [...entries, { program: "pass", prefix: ["show"], hostAwareRefusal: false }]
      : [];
    const failures = asRecord({ value: snapshotFailures(widened, false) }).value;
    expect(Array.isArray(failures) ? failures.length : 0).toBeGreaterThan(0);
    expect(Array.isArray(failures) ? String(failures[0]) : "").toContain("allowlist-tripwire");
  });

  test("binding-supplied argv carries the declared host while profile-supplied --hostname is refused", async () => {
    const allowlist = await loadAllowlist();
    const matchFn = expectFunction(allowlist.matchCommandDeclaration);
    const argvFn = expectFunction(allowlist.constructArgv);

    const matched = asRecord(
      matchFn({
        style: "command",
        program: "/usr/bin/gh",
        args: ["auth", "token"],
      }),
    );
    expect(matched.ok).toBe(true);
    expect(argvFn(matched.entry, matched.parsed, "github.com")).toEqual([
      "auth",
      "token",
      "--hostname",
      "github.com",
    ]);

    for (const args of [
      ["auth", "token", "--hostname", "example.com"],
      ["auth", "token", "--hostname=example.com"],
    ]) {
      const refused = asRecord(
        matchFn({
          style: "command",
          program: "/usr/bin/gh",
          args,
        }),
      );
      expect(refused.ok).toBe(false);
    }
  });

  test("the tripwire refuses a committed declaration supplying the host slot and passes a clean tree", async () => {
    const allowlist = await loadAllowlist();
    const tripwire = await loadTripwire();
    const entries = allowlist.COMMAND_ALLOWLIST;
    const declarationCheck = expectFunction(tripwire.declarationFailures);
    const rawFailures = declarationCheck(
      [
        {
          path: "tests/fixtures/config/tripwire-fixture.yaml",
          configPath: "github.credential.sourceKey",
          sourceKey: {
            style: "command",
            program: "/usr/bin/gh",
            args: ["auth", "token", "--hostname", "example.com"],
          },
        },
      ],
      entries,
    );
    expect(Array.isArray(rawFailures) ? rawFailures.length : 0).toBeGreaterThan(0);
    expect(Array.isArray(rawFailures) ? String(rawFailures.join("\n")) : "").toMatch(
      /host|hostname|github\.credential/i,
    );

    const enumerate = expectFunction(tripwire.enumerateHostCoordinates);
    const enumerated = enumerate(["integrations.github.host"]);
    expect(enumerated).toEqual(["integrations.github.host"]);
    const runTripwireFn = expectFunction(tripwire.runTripwire);
    expect(
      runTripwireFn({
        liveTable: entries,
        committedDeclarations: [],
        declaredHostCoordinates: enumerated,
      }),
    ).toEqual([]);
  });
});

describe("GH-396 AC-12 acceptance-first ordering and guide/ADR/spec contract", () => {
  test("PH-01 is the first acceptance-author phase and every coder phase depends on it without claiming the carrier path", async () => {
    const contractText = repoText(
      "doc/changes/2026-12/2026-12-29--GH-396--credential-layers/chg-GH-396-contract.yaml",
    );
    const yaml = await loadBareModule("yaml");
    const parse = expectFunction(yaml.parse);
    const contract = asRecord(parse(contractText));
    const work = asRecord(contract.work);
    const rawPhases = Array.isArray(work.phases) ? work.phases : [];
    const phases = rawPhases.map((entry) => asRecord(entry));
    expect(phases.length).toBeGreaterThan(1);
    expect(phases[0]?.id).toBe("PH-01");
    expect(phases[0]?.executor).toBe("acceptance-author");

    const pathsOf = (phase: JsonRecord): readonly string[] => {
      const raw = phase.paths;
      if (!Array.isArray(raw)) return [];
      return raw
        .map((entry) =>
          typeof entry === "string" ? entry : (asString(asRecord(entry).path) ?? ""),
        )
        .filter((entry) => entry.length > 0);
    };
    expect(pathsOf(asRecord(phases[0]))).toEqual([ACCEPTANCE_PATH]);
    const ids = phases.map((phase) => asString(phase.id) ?? "");
    const depends = new Map<string, readonly string[]>();
    for (const phase of phases) {
      const id = asString(phase.id) ?? "";
      const raw = Array.isArray(phase.dependsOn) ? phase.dependsOn : [];
      depends.set(
        id,
        raw.map((entry) => asString(entry) ?? "").filter((entry) => entry.length > 0),
      );
    }
    const reaches = (from: string, target: string, seen = new Set<string>()): boolean => {
      if (seen.has(from)) return false;
      seen.add(from);
      for (const dependency of depends.get(from) ?? []) {
        if (dependency === target) return true;
        if (reaches(dependency, target, seen)) return true;
      }
      return false;
    };
    for (let index = 1; index < phases.length; index++) {
      const phase = asRecord(phases[index]);
      const id = ids[index] ?? "";
      expect(reaches(id, "PH-01")).toBe(true);
      expect(pathsOf(phase)).not.toContain(ACCEPTANCE_PATH);
    }
  });

  test("the redistributable credentials guide carries the six required sections, links and registry entry", () => {
    const guide = repoText("doc/guides/credentials.md");
    expect(guide.startsWith("---")).toBe(true);
    expect(guide).toMatch(/^ados_distribution:\s*redistributable\s*$/m);
    expect(guide.slice(0, 400)).not.toContain("Copyright");
    expect(guide).toMatch(/layers select the declaration/i);
    expect(guide).toMatch(/no project-local|project-local[^\n]*(refus|no layer|not exist)/i);
    expect(guide).toContain("credentials/config.yaml");
    expect(guide).toContain("ubiquitous-language.md#the-delivery-vocabulary");
    expect(guide).toMatch(/literal/);
    expect(guide).toMatch(/environment-prefixed/);
    expect(guide).toMatch(/harness-store/);
    expect(guide).toMatch(/cost/i);
    expect(guide).toMatch(/github/i);
    expect(guide).toMatch(/jira/i);
    expect(guide).toMatch(/gitlab/i);
    expect(guide).toMatch(/security/i);
    expect(guide).toMatch(/redact/i);
    expect(guide).toMatch(/auth list/);
    expect(guide).toMatch(/doctor/);
    expect(guide).toMatch(/troubleshoot/i);
    expect(guide).toMatch(/keyring/i);
    expect(guide).toMatch(/opencode/i);
    expect(guide).toMatch(/stale/i);
    expect(repoText("doc/00-index.md")).toContain("guides/credentials.md");
    expect(repoText("doc/documentation-handbook.md")).toContain("credentials.md");
    expect(repoText("scripts/checks/forbidden-literals.registry.json")).toContain(
      "doc/guides/credentials.md",
    );
  });

  test("ADR-0016 is Proposed, in the index and register, and ADR-0015 stays the batch-landing-policy record", () => {
    const adr = repoText("doc/decisions/ADR-0016-credential-layers.md");
    expect(adr).toMatch(/^status:\s*"?Proposed"?\s*$/m);
    expect(adr).toContain("ADR-0015");
    expect(adr).toMatch(/mismatch|citation|batch-landing-policy|does not exist|nonexistent/i);
    expect(adr).toMatch(/host-only/i);
    expect(adr).toMatch(/placement|every-layer/i);
    expect(adr).toMatch(/credentials\.|bindings\.|integrations\./i);
    expect(adr).toMatch(/binding=host|selection/i);
    expect(adr).toMatch(/binding-supplied|host slot/i);

    const index = repoText("doc/decisions/00-index.md");
    const indexLine = index.split("\n").find((line) => line.includes("ADR-0016"));
    expect(indexLine).toBeDefined();
    expect(indexLine ?? "").toContain("Proposed");
    expect(index).toMatch(/ADR-0015/);
    const register = repoText("doc/decisions/00-register.md");
    const registerLine = register.split("\n").find((line) => line.includes("ADR-0016"));
    expect(registerLine).toBeDefined();
    const adr15 = repoText("doc/decisions/ADR-0015-batch-landing-policy.md");
    expect(adr15).toMatch(/batch/i);
  });

  test("the six current-truth specs carry GH-396, 169 keys and the reconciled host-only credential model", () => {
    const specs = [
      "doc/spec/features/feature-config-layer.md",
      "doc/spec/features/feature-adapter-ports.md",
      "doc/spec/features/feature-projects.md",
      "doc/spec/features/feature-project-groups.md",
      "doc/spec/features/feature-vocabulary-conformance.md",
      "doc/spec/features/feature-adapter-reference-behavior.md",
    ] as const;
    for (const path of specs) {
      const text = repoText(path);
      expect(text).toContain("GH-396");
      expect(text).toContain("169");
      const expectedDate =
        path === "doc/spec/features/feature-vocabulary-conformance.md"
          ? "2026-12-29"
          : "2026-12-30";
      expect(text).toMatch(new RegExp(`last_updated:\\s*${expectedDate}`));
      expect(text).toMatch(/related_changes:[^\n]*GH-396/);
    }
    const configLayer = repoText("doc/spec/features/feature-config-layer.md");
    expect(configLayer).toMatch(/credentials/);
    expect(configLayer).toMatch(/bindings/);
    expect(configLayer).toMatch(/integrations/);
    expect(configLayer).toMatch(/no project-local|project-local/i);
    const adapterPorts = repoText("doc/spec/features/feature-adapter-ports.md");
    expect(adapterPorts).toContain("profile-missing");
    expect(adapterPorts).toContain("CREDENTIAL_FAILURE_REASONS");
    const projects = repoText("doc/spec/features/feature-projects.md");
    expect(projects).toMatch(/declared product key/i);
    const groups = repoText("doc/spec/features/feature-project-groups.md");
    expect(groups).toMatch(/declared product key|productKey/i);
    const vocabulary = repoText("doc/spec/features/feature-vocabulary-conformance.md");
    expect(vocabulary).toMatch(/product/i);
    const reference = repoText("doc/spec/features/feature-adapter-reference-behavior.md");
    expect(reference).toMatch(/169 configuration keys|169 keys/);
  });

  test("the five-package minor changeset declares the rollback body with testkit absent", () => {
    const changeset = repoText(".changeset/gh-396-credential-layers-minor.md");
    for (const pkg of [
      "@delivery-os/core",
      "@delivery-os/adapters",
      "@delivery-os/cli",
      "@delivery-os/mcp",
      "@delivery-os/opencode",
    ]) {
      expect(changeset).toContain(`"${pkg}": minor`);
    }
    expect(changeset).not.toContain("@delivery-os/testkit");
    const body = changeset.split("---").slice(2).join("---");
    expect(body.trim().length).toBeGreaterThan(0);
    expect(body).toMatch(/revert/i);
    expect(body).toMatch(/no schema|migration/i);
  });
});
