/**
 * GH-408 TC-LOCALDECL-001..007 — the local product declaration reader.
 *
 * The reader tries `products.local.yaml` (`delivery.products.local.v1`) first
 * and `projects.yaml` (`delivery.projects.groups.v1`) second; it accepts either
 * schema id at either path, maps the product-level live and legacy spellings and
 * the member-level live and legacy spellings to one internal product and clone key,
 * refuses a document that carries both spellings on one entry, and names the
 * ignored legacy file on stderr at exit `0` when both files exist. Nothing is
 * ever written.
 */
import { describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  PRODUCTS_LOCAL_CONFIG_ARTIFACT_NAME,
  PRODUCTS_LOCAL_CONFIG_SCHEMA,
  PROJECT_GROUP_FIELDS,
  PROJECT_GROUP_MEMBER_FIELDS,
  PROJECT_GROUPS_CONFIG_SCHEMA,
} from "../../packages/core/src/contracts/projects";
import { selectCredentialProfile } from "../../packages/core/src/domain/credential-layers";
import { validateProductIntegrations } from "../../packages/core/src/domain/tracker-identity";
import { createMemberCheckout, type MemberCheckout } from "../fixtures/projects/groups";
import {
  createProductionProjectsHarness,
  type ProductionProjectsHarness,
  type ProductionRun,
} from "../fixtures/projects/production";
import { createHostFixture, type HostFixture } from "../fixtures/projects/state-scope";
import { createRepository, removeDirectory } from "../fixtures/projects/temp-repos";

type Envelope = {
  readonly data?: Record<string, unknown>;
  readonly error?: { readonly code?: string; readonly summary?: string };
};

const envelopeOf = (run: ProductionRun): Envelope => (run.envelope ?? {}) as Envelope;

const dataOf = (run: ProductionRun): Record<string, unknown> => {
  const data = envelopeOf(run).data;
  if (data === undefined) throw new Error(`no data envelope: ${run.stdout}${run.stderr}`);
  return data;
};

const errorCodeOf = (run: ProductionRun): string | undefined => envelopeOf(run).error?.code;

const configDirectoryOf = (harness: ProductionProjectsHarness): string =>
  join(harness.checkout, harness.brand.configDirectoryName);

const writeFile = (harness: ProductionProjectsHarness, name: string, text: string): string => {
  const path = join(configDirectoryOf(harness), name);
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, text);
  return path;
};

type Fixture = {
  readonly host: HostFixture;
  readonly members: readonly MemberCheckout[];
  readonly harness: ProductionProjectsHarness;
  readonly dispose: () => void;
};

const createFixture = (label: string): Fixture => {
  const host = createHostFixture(label);
  const workspace = `${host.hostRoot}-workspace`;
  mkdirSync(workspace, { recursive: true });
  const a = createMemberCheckout(workspace, "member-a", host);
  const b = createMemberCheckout(workspace, "member-b", host);
  const controller = createRepository(`${host.hostRoot}-controller`, "controller");
  const harness = createProductionProjectsHarness({
    label: `${label}-controller`,
    host,
    workingDirectory: controller,
  });
  return {
    host,
    members: [a, b],
    harness,
    dispose: () => {
      harness.dispose();
      removeDirectory(workspace);
      removeDirectory(`${host.hostRoot}-controller`);
      host.dispose();
    },
  };
};

const liveDocument = (
  fixture: Fixture,
  input: {
    readonly schema?: string;
    readonly arrayKey?: "products" | "groups";
    readonly productKeyField?: "productKey" | "legacy-product";
    readonly memberKeyField?: "cloneKey" | "legacy-clone";
    readonly productKey?: string;
    readonly extra?: readonly string[];
  } = {},
): string => {
  const a = fixture.members[0];
  const b = fixture.members[1];
  if (a === undefined || b === undefined) throw new Error("fixture misses a member");
  const arrayKey = input.arrayKey ?? "products";
  const productKeyField =
    input.productKeyField === "legacy-product"
      ? PROJECT_GROUP_FIELDS[0]
      : (input.productKeyField ?? "productKey");
  const memberKeyField =
    input.memberKeyField === "legacy-clone"
      ? PROJECT_GROUP_MEMBER_FIELDS[0]
      : (input.memberKeyField ?? "cloneKey");
  const key = input.productKey ?? "platform";
  const doc = [
    `schema: ${input.schema ?? PRODUCTS_LOCAL_CONFIG_SCHEMA}`,
    `${arrayKey}:`,
    `  - ${productKeyField}: ${key}`,
    "    name: Fixture Product",
    ...(input.extra ?? []),
    "    members:",
    `      - root: ${JSON.stringify(a.root)}`,
    "        trackerKind: github",
    `      - ${memberKeyField}: ${JSON.stringify(b.cloneKey)}`,
    "        trackerKind: github",
    "",
  ].join("\n");
  return doc;
};

describe("TC-LOCALDECL-001 the preferred declaration is read first", () => {
  test("products.local.yaml is the source for a live and a legacy schema id", async () => {
    for (const schema of [PRODUCTS_LOCAL_CONFIG_SCHEMA, PROJECT_GROUPS_CONFIG_SCHEMA]) {
      const fixture = createFixture(
        `localdecl-preferred-${schema === PRODUCTS_LOCAL_CONFIG_SCHEMA ? "live" : "legacy"}`,
      );
      try {
        writeFile(
          fixture.harness,
          PRODUCTS_LOCAL_CONFIG_ARTIFACT_NAME,
          liveDocument(fixture, { schema }),
        );
        const run = await fixture.harness.run(["products", "list", "--json"]);
        expect(run.exitCode, `${schema}: ${run.stderr}`).toBe(0);
        const products = dataOf(run).products as readonly Record<string, unknown>[];
        expect(products[0]?.productKey).toBe("platform");
      } finally {
        fixture.dispose();
      }
    }
  }, 30_000);
});

describe("TC-LOCALDECL-002 the legacy declaration keeps loading", () => {
  test("projects.yaml with the legacy product and member spellings maps to one product and clone key", async () => {
    const fixture = createFixture("localdecl-legacy");
    try {
      writeFile(
        fixture.harness,
        "projects.yaml",
        liveDocument(fixture, {
          schema: PROJECT_GROUPS_CONFIG_SCHEMA,
          arrayKey: "groups",
          productKeyField: "legacy-product",
          memberKeyField: "legacy-clone",
        }),
      );
      const live = await fixture.harness.run(["products", "list", "--json"]);
      expect(live.exitCode, live.stderr).toBe(0);
      const product = (dataOf(live).products as readonly Record<string, unknown>[])[0];
      expect(product?.productKey).toBe("platform");
      const members = product?.members as readonly Record<string, unknown>[];
      expect(members.map((member) => member.cloneKey)).toEqual([
        fixture.members[0]?.cloneKey,
        fixture.members[1]?.cloneKey,
      ]);
      const alias = await fixture.harness.run(["projects", "list", "--json"]);
      expect(alias.exitCode, alias.stderr).toBe(0);
      const group = (dataOf(alias).groups as readonly Record<string, unknown>[])[0];
      expect(group?.[PROJECT_GROUP_FIELDS[0]]).toBe("platform");
    } finally {
      fixture.dispose();
    }
  }, 30_000);
});

describe("TC-LOCALDECL-003 both spellings on one entry are refused", () => {
  test("a member carrying both locator spellings is projects.config-invalid", async () => {
    const fixture = createFixture("localdecl-member-both");
    try {
      const a = fixture.members[0];
      const b = fixture.members[1];
      if (a === undefined || b === undefined) throw new Error("fixture misses a member");
      writeFile(
        fixture.harness,
        PRODUCTS_LOCAL_CONFIG_ARTIFACT_NAME,
        [
          `schema: ${PRODUCTS_LOCAL_CONFIG_SCHEMA}`,
          "products:",
          "  - productKey: platform",
          "    name: Fixture Product",
          "    members:",
          `      - root: ${JSON.stringify(a.root)}`,
          `        cloneKey: ${JSON.stringify(b.cloneKey)}`,
          `        ${PROJECT_GROUP_MEMBER_FIELDS[0]}: ${JSON.stringify(b.cloneKey)}`,
          "        trackerKind: github",
          "",
        ].join("\n"),
      );
      const run = await fixture.harness.run(["products", "list", "--json"]);
      expect(run.exitCode).toBe(1);
      expect(errorCodeOf(run)).toBe("projects.config-invalid");
    } finally {
      fixture.dispose();
    }
  }, 30_000);

  test("a product carrying both key spellings is projects.config-invalid", async () => {
    const fixture = createFixture("localdecl-product-both");
    try {
      writeFile(
        fixture.harness,
        PRODUCTS_LOCAL_CONFIG_ARTIFACT_NAME,
        liveDocument(fixture, { extra: [`    ${PROJECT_GROUP_FIELDS[0]}: platform`] }),
      );
      const run = await fixture.harness.run(["products", "list", "--json"]);
      expect(run.exitCode).toBe(1);
      expect(errorCodeOf(run)).toBe("projects.config-invalid");
    } finally {
      fixture.dispose();
    }
  }, 30_000);
});

describe("TC-LOCALDECL-004 both files: preferred wins and the ignored path is a stderr warning", () => {
  test("exit 0, the warning names the legacy path, and no payload carries it", async () => {
    const fixture = createFixture("localdecl-both-files");
    try {
      writeFile(fixture.harness, PRODUCTS_LOCAL_CONFIG_ARTIFACT_NAME, liveDocument(fixture));
      writeFile(
        fixture.harness,
        "projects.yaml",
        liveDocument(fixture, {
          schema: PROJECT_GROUPS_CONFIG_SCHEMA,
          arrayKey: "groups",
          productKeyField: "legacy-product",
          memberKeyField: "legacy-clone",
          productKey: "legacy-only",
        }),
      );
      const live = await fixture.harness.run(["products", "list", "--json"]);
      expect(live.exitCode, live.stderr).toBe(0);
      expect(dataOf(live).products).toHaveLength(1);
      expect(live.stderr).toContain("projects.yaml");
      expect(live.stderr).toContain("ignored");
      const serialized = JSON.stringify(dataOf(live));
      expect(serialized).not.toContain("projects.yaml");
      expect(serialized).not.toContain("warnings");
      const alias = await fixture.harness.run(["projects", "list", "--json"]);
      expect(alias.exitCode, alias.stderr).toBe(0);
      expect(JSON.stringify(alias.envelope?.data)).not.toContain("projects.yaml");
      expect(alias.envelope?.data).not.toHaveProperty("warnings");
    } finally {
      fixture.dispose();
    }
  }, 30_000);
});

describe("TC-LOCALDECL-005 the declaration is never written", () => {
  test("the file bytes are unchanged after a read", async () => {
    const fixture = createFixture("localdecl-write-free");
    try {
      const path = writeFile(
        fixture.harness,
        PRODUCTS_LOCAL_CONFIG_ARTIFACT_NAME,
        liveDocument(fixture),
      );
      const before = readFileSync(path);
      const run = await fixture.harness.run(["products", "list", "--json"]);
      expect(run.exitCode, run.stderr).toBe(0);
      expect(readFileSync(path).equals(before)).toBe(true);
    } finally {
      fixture.dispose();
    }
  }, 30_000);
});

describe("TC-LOCALDECL-006 an absent declaration is the empty listing", () => {
  test("no file yields an empty products payload at exit 0", async () => {
    const fixture = createFixture("localdecl-absent");
    try {
      const run = await fixture.harness.run(["products", "list", "--json"]);
      expect(run.exitCode, run.stderr).toBe(0);
      expect(dataOf(run).products).toEqual([]);
    } finally {
      fixture.dispose();
    }
  }, 30_000);
});

describe("TC-LOCALDECL-007 a malformed declaration is projects.config-invalid", () => {
  test("a document with neither schema id and a broken structure is refused", async () => {
    const fixture = createFixture("localdecl-malformed");
    try {
      writeFile(
        fixture.harness,
        PRODUCTS_LOCAL_CONFIG_ARTIFACT_NAME,
        "schema: other.v1\nproducts: [\n",
      );
      const run = await fixture.harness.run(["products", "list", "--json"]);
      expect(run.exitCode).toBe(1);
      expect(errorCodeOf(run)).toBe("projects.config-invalid");
    } finally {
      fixture.dispose();
    }
  }, 30_000);
});

// ===========================================================================
// GH-340 TC-02 product declarations carry the optional integrations block.
// ===========================================================================

const validIntegrationLines = [
  "    integrations:",
  "      jira:",
  "        site: jira.example.test",
  "        projects: [OPS]",
  "        credential: work",
  "      github:",
  "        host: github.com",
  "        owner: acme",
  "        repos: [alpha]",
];

describe("GH-340 TC-02 live and legacy declarations carry per-product integrations", () => {
  test("products.local.yaml with integrations loads and refuses malformed shapes as projects.config-invalid", async () => {
    const fixture = createFixture("gh340-localdec-live");
    try {
      writeFile(
        fixture.harness,
        PRODUCTS_LOCAL_CONFIG_ARTIFACT_NAME,
        liveDocument(fixture, { extra: validIntegrationLines }),
      );
      const valid = await fixture.harness.run(["products", "list", "--json"]);
      expect(valid.exitCode, valid.stderr).toBe(0);
      const product = (dataOf(valid).products as readonly Record<string, unknown>[])[0];
      expect(product?.productKey).toBe("platform");
      expect(JSON.stringify(product)).not.toContain("integrations");

      writeFile(
        fixture.harness,
        PRODUCTS_LOCAL_CONFIG_ARTIFACT_NAME,
        liveDocument(fixture, {
          extra: [
            "    integrations:",
            "      github:",
            "        host: github.com",
            "        owner: acme",
            "        repos: [alpha]",
            "        authorized: true",
          ],
        }),
      );
      const refused = await fixture.harness.run(["products", "list", "--json"]);
      expect(refused.exitCode).toBe(1);
      expect(errorCodeOf(refused)).toBe("projects.config-invalid");
    } finally {
      fixture.dispose();
    }
  }, 30_000);

  test("legacy projects.yaml with integrations loads when live is absent while live preference never merges", async () => {
    const fixture = createFixture("gh340-localdec-legacy");
    try {
      writeFile(
        fixture.harness,
        "projects.yaml",
        liveDocument(fixture, {
          schema: PROJECT_GROUPS_CONFIG_SCHEMA,
          arrayKey: "groups",
          productKeyField: "legacy-product",
          memberKeyField: "legacy-clone",
          productKey: "legacy-product",
          extra: validIntegrationLines,
        }),
      );
      const legacy = await fixture.harness.run(["products", "list", "--json"]);
      expect(legacy.exitCode, legacy.stderr).toBe(0);
      const legacyProduct = (dataOf(legacy).products as readonly Record<string, unknown>[])[0];
      expect(legacyProduct?.productKey).toBe("legacy-product");

      writeFile(
        fixture.harness,
        PRODUCTS_LOCAL_CONFIG_ARTIFACT_NAME,
        liveDocument(fixture, { productKey: "live-product", extra: validIntegrationLines }),
      );
      writeFile(
        fixture.harness,
        "projects.yaml",
        liveDocument(fixture, {
          schema: PROJECT_GROUPS_CONFIG_SCHEMA,
          arrayKey: "groups",
          productKeyField: "legacy-product",
          memberKeyField: "legacy-clone",
          productKey: "ignored-legacy",
          extra: [
            "    integrations:",
            "      github: { host: other.example.test, owner: x, repos: [y] }",
          ],
        }),
      );
      const live = await fixture.harness.run(["products", "list", "--json"]);
      expect(live.exitCode, live.stderr).toBe(0);
      const products = dataOf(live).products as readonly Record<string, unknown>[];
      expect(products.map((entry) => entry.productKey)).toEqual(["live-product"]);
      expect(live.stderr).toContain("ignored");
      expect(JSON.stringify(products)).not.toContain("ignored-legacy");
    } finally {
      fixture.dispose();
    }
  }, 30_000);
});

// ===========================================================================
// GH-340 TC-03 product integration credential role selection.
// ===========================================================================

const literalCredentialProfile = (name: string) =>
  ({ sourceKey: { style: "literal", name } }) as const;

describe("GH-340 TC-03 product integration credential role resolves through profile selection", () => {
  const profiles = {
    default: literalCredentialProfile("JIRA_DEFAULT_TOKEN"),
    work: {
      audience: ["product-a"],
      targets: ["jira.example.test"],
      sourceKey: { style: "literal", name: "JIRA_WORK_TOKEN" },
    },
    hostRole: {
      audience: ["other-product"],
      targets: ["jira.example.test"],
      sourceKey: { style: "literal", name: "JIRA_HOST_TOKEN" },
    },
  } as const;
  const manifest = {
    jira: { site: "jira.example.test", projects: ["OPS"], credential: "work" },
    github: { host: "github.com", owner: "acme", repos: ["alpha"] },
  };

  test("declared role selects the host profile with request provenance and omitted role selects default", () => {
    const validated = validateProductIntegrations(manifest);
    expect(validated.ok).toBe(true);
    if (!validated.ok) throw new Error("manifest integrations must validate");
    expect(validated.value.jira?.credential).toBe("work");
    expect(validated.value.github?.credential).toBeUndefined();
    expect(Object.hasOwn(validated.value.jira ?? {}, "sourceKey")).toBe(false);
    expect(Object.hasOwn(validated.value.jira ?? {}, "material")).toBe(false);

    const requested = selectCredentialProfile({
      integration: "jira",
      kind: "jira",
      productKey: "product-a",
      profiles,
      bindings: {},
      host: "jira.example.test",
      ...(validated.value.jira?.credential === undefined
        ? {}
        : { request: validated.value.jira.credential }),
    });
    expect(requested.ok).toBe(true);
    if (requested.ok) {
      expect(requested.role).toBe("work");
      expect(requested.binding).toBe("request");
      expect(requested.sourceKey).toEqual({ style: "literal", name: "JIRA_WORK_TOKEN" });
    }

    const defaulted = selectCredentialProfile({
      integration: "github",
      kind: "github",
      productKey: "product-a",
      profiles: { default: literalCredentialProfile("GITHUB_TOKEN"), work: profiles.work },
      bindings: {},
      host: "github.com",
      ...(validated.value.github?.credential === undefined
        ? {}
        : { request: validated.value.github.credential }),
    });
    expect(defaulted.ok).toBe(true);
    if (defaulted.ok) {
      expect(defaulted.role).toBe("default");
      expect(defaulted.binding).toBe("default");
      expect(defaulted.sourceKey).toEqual({ style: "literal", name: "GITHUB_TOKEN" });
    }
  }, 30_000);

  test("host bindings still win and request audience checks still refuse an unadmitted product", () => {
    const bound = selectCredentialProfile({
      integration: "jira",
      kind: "jira",
      productKey: "product-a",
      profiles,
      bindings: { "product-a": { jira: "hostRole" } },
      host: "jira.example.test",
      request: "work",
    });
    expect(bound.ok).toBe(true);
    if (bound.ok) {
      expect(bound.role).toBe("hostRole");
      expect(bound.binding).toBe("host");
    }

    const refused = selectCredentialProfile({
      integration: "jira",
      kind: "jira",
      productKey: "product-b",
      profiles: {
        ...profiles,
        work: {
          audience: ["product-a"],
          targets: ["jira.example.test"],
          sourceKey: { style: "literal", name: "JIRA_WORK_TOKEN" },
        },
      },
      bindings: {},
      host: "jira.example.test",
      request: "work",
    });
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.reason).toBe("audience-refused");
  }, 30_000);

  test("the manifest never supplies credential material or a source key", () => {
    for (const integrations of [
      { jira: { site: "jira.example.test", projects: ["OPS"], source: "environment" } },
      { jira: { site: "jira.example.test", projects: ["OPS"], material: "secret" } },
      {
        github: {
          host: "github.com",
          owner: "acme",
          repos: ["alpha"],
          sourceKey: { style: "literal", name: "X" },
        },
      },
      {
        jira: {
          site: "jira.example.test",
          projects: ["OPS"],
          credential: { sourceKey: { style: "literal", name: "X" } },
        },
      },
    ]) {
      expect(validateProductIntegrations(integrations).ok).toBe(false);
    }
  }, 30_000);
});
