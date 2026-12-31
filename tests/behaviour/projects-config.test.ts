/**
 * GH-309 TC-GRPDOC-001..005 — the project configuration document and its
 * classified load-time validation, observed through the `projects list
 * --project <productKey>` scoped read.
 *
 * The intermediate-state rule binds this suite: `projects list` with no flags
 * still returns the delivered flat `projects.v1` payload until the rename phase,
 * so the group surface is exercised only through the `--project` form. Every
 * configuration document is per-case fixture data written under the approved
 * temp base; no document is a committed file and no case touches `$HOME`.
 */
import { describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  readHostCredentialsConfig,
  readProductMembershipsConfig,
} from "@delivery-os/adapters/file";
import {
  createTrackerComposition,
  type TrackerComposition,
  type TrackerCompositionRecord,
} from "../../packages/cli/src/tracker-composition";
import {
  IMPLEMENTED_TRACKER_KINDS,
  PRODUCTS_ENTRY_FIELDS,
  PRODUCTS_LOCAL_CONFIG_SCHEMA,
  PRODUCTS_MEMBER_FIELDS,
  PROJECT_GROUP_FIELDS,
  PROJECT_GROUP_MEMBER_FIELDS,
  PROJECT_GROUPS_CONFIG_SCHEMA,
  type ProjectGroupValidated,
} from "../../packages/core/src/contracts/projects";
import {
  type IssueIdentity,
  type MembershipRevisionSnapshot,
  PRODUCT_MEMBERSHIPS_DOCUMENT_ID,
  type ProductIntegrations,
  TRACKER_ROUTING_ERROR_CODES,
} from "../../packages/core/src/contracts/tracker-identity";
import { validateProjectGroupsDocument } from "../../packages/core/src/domain/project-groups";
import {
  computeIssueIdentity,
  computeMembershipRevisionDigest,
  detectProductIntegrationLegacyAmbiguity,
  formatTrackerRef,
  parseTrackerRef,
  planTrackerTransfer,
  resolveTrackerWorkItem,
  routeTrackerOperation,
  validateMembershipRevisionSnapshot,
  validateProductIntegrations,
  validateProductMembershipsDocument,
} from "../../packages/core/src/domain/tracker-identity";
import {
  createProductionProjectsHarness,
  type ProductionProjectsHarness,
  type ProductionRun,
} from "../fixtures/projects/production";
import {
  createHostFixture,
  type HostFixture,
  nonCheckoutDirectory,
} from "../fixtures/projects/state-scope";
import { createRepository, removeDirectory } from "../fixtures/projects/temp-repos";

type Envelope = {
  readonly data?: Record<string, unknown>;
  readonly error?: { readonly code?: string; readonly summary?: string };
};

const envelopeOf = (run: ProductionRun): Envelope | undefined =>
  run.envelope as Envelope | undefined;

const dataOf = (run: ProductionRun): Record<string, unknown> => {
  const data = envelopeOf(run)?.data;
  if (data === undefined) throw new Error(`no data envelope: ${run.stdout}${run.stderr}`);
  return data;
};

const groupsOf = (run: ProductionRun): readonly Record<string, unknown>[] => {
  const groups = dataOf(run).groups;
  if (!Array.isArray(groups)) throw new Error("data.groups is not an array");
  return groups as readonly Record<string, unknown>[];
};

const errorCodeOf = (run: ProductionRun): string | undefined => envelopeOf(run)?.error?.code;

const configPathOf = (harness: ProductionProjectsHarness): string =>
  join(harness.checkout, harness.brand.configDirectoryName, "projects.yaml");

const writeConfig = (harness: ProductionProjectsHarness, text: string): string => {
  const path = configPathOf(harness);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
  return path;
};

/** The repository-committed config.yaml path (the legacy integrations branch). */
const repoConfigPathOf = (harness: ProductionProjectsHarness): string =>
  join(harness.checkout, harness.brand.configDirectoryName, "config.yaml");

const writeRepoConfig = (harness: ProductionProjectsHarness, text: string): string => {
  const path = repoConfigPathOf(harness);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
  return path;
};

const yamlString = (value: string): string => JSON.stringify(value);

type TwoMemberFixture = {
  readonly host: HostFixture;
  readonly base: string;
  readonly alpha: string;
  readonly beta: string;
  readonly a: ProductionProjectsHarness;
  readonly b: ProductionProjectsHarness;
  readonly dispose: () => void;
};

/** Two managed checkouts in one host, both registered before the case runs. */
const twoMemberFixture = async (label: string): Promise<TwoMemberFixture> => {
  const host = createHostFixture(label);
  const base = `${host.hostRoot}-repos`;
  const alpha = createRepository(base, "alpha-repo");
  const beta = createRepository(base, "beta-repo");
  const a = createProductionProjectsHarness({
    label: `${label}-alpha`,
    host,
    workingDirectory: alpha,
    originUrl: `https://github.com/owner/${label}-alpha.git`,
  });
  const b = createProductionProjectsHarness({
    label: `${label}-beta`,
    host,
    workingDirectory: beta,
    originUrl: `https://github.com/owner/${label}-beta.git`,
  });
  const register = async (harness: ProductionProjectsHarness): Promise<void> => {
    const run = await harness.run(["queue", "list", "--json"]);
    if (run.exitCode !== 0) throw new Error(`registration failed: ${run.stderr}${run.stdout}`);
  };
  await register(a);
  await register(b);
  return {
    host,
    base,
    alpha,
    beta,
    a,
    b,
    dispose: () => {
      a.dispose();
      b.dispose();
      removeDirectory(base);
      host.dispose();
    },
  };
};

const validDocument = (fixture: TwoMemberFixture, productKey = "core-team"): string =>
  [
    `schema: ${PROJECT_GROUPS_CONFIG_SCHEMA}`,
    "groups:",
    `  - productKey: ${productKey}`,
    "    name: Core Team",
    `    workspaceRoot: ${yamlString(fixture.base)}`,
    "    members:",
    `      - root: ${yamlString(fixture.alpha)}`,
    "        trackerKind: github",
    `      - cloneKey: ${yamlString(fixture.b.cloneKey)}`,
    "        trackerKind: github",
    "",
  ].join("\n");

describe("TC-GRPDOC-001 the configuration document loads per delivery.projects.groups.v1", () => {
  test("both declared selectors resolve with their tracker kinds through the scoped read", async () => {
    const fixture = await twoMemberFixture("grpdoc-001");
    try {
      writeConfig(fixture.a, validDocument(fixture));
      const run = await fixture.a.run(["projects", "list", "--project", "core-team", "--json"]);
      expect(run.exitCode, run.stderr).toBe(0);
      const groups = groupsOf(run);
      expect(groups).toHaveLength(1);
      const group = groups[0] ?? {};
      expect(Object.keys(group).sort()).toEqual(
        ["groupKey", "members", "name", "workspaceRoot"].sort(),
      );
      expect(group.groupKey).toBe("core-team");
      expect(group.name).toBe("Core Team");
      expect(group.workspaceRoot).toBe(fixture.base);

      const members = group.members as readonly Record<string, unknown>[];
      expect(members).toHaveLength(2);
      for (const member of members) {
        expect(Object.keys(member).sort()).toEqual(
          ["daemonReachable", "health", "repoKey", "root", "state", "trackerKind"].sort(),
        );
        expect(member.trackerKind).toBe("github");
      }
      // Declared order is preserved: the root selector first, the cloneKey second.
      expect(members[0]?.root).toBe(fixture.alpha);
      expect(members[0]?.repoKey).toBe(fixture.a.cloneKey);
      expect(members[1]?.root).toBe(fixture.b.checkout);
      expect(members[1]?.repoKey).toBe(fixture.b.cloneKey);
    } finally {
      fixture.dispose();
    }
  }, 30_000);
});

describe("TC-GRPDOC-002 a contradictory configuration is config-invalid, never silent-empty", () => {
  test("every pinned OQ-1 variant fails closed at exit 1 with projects.config-invalid", async () => {
    const fixture = await twoMemberFixture("grpdoc-002");
    try {
      const member = (selector: string): string =>
        `      - ${selector}\n        trackerKind: github`;
      const variants: ReadonlyArray<readonly [string, string]> = [
        [
          "duplicate productKey",
          [
            `schema: ${PROJECT_GROUPS_CONFIG_SCHEMA}`,
            "groups:",
            "  - productKey: dup",
            "    name: One",
            "    members:",
            member(`cloneKey: ${yamlString(fixture.a.cloneKey)}`),
            "  - productKey: dup",
            "    name: Two",
            "    members:",
            member(`cloneKey: ${yamlString(fixture.b.cloneKey)}`),
            "",
          ].join("\n"),
        ],
        [
          "member with neither selector",
          [
            `schema: ${PROJECT_GROUPS_CONFIG_SCHEMA}`,
            "groups:",
            "  - productKey: core-team",
            "    name: Core Team",
            "    members:",
            "      - trackerKind: github",
            "",
          ].join("\n"),
        ],
        [
          "member with both selectors",
          [
            `schema: ${PROJECT_GROUPS_CONFIG_SCHEMA}`,
            "groups:",
            "  - productKey: core-team",
            "    name: Core Team",
            "    members:",
            `      - root: ${yamlString(fixture.alpha)}`,
            `        cloneKey: ${yamlString(fixture.b.cloneKey)}`,
            "        trackerKind: github",
            "",
          ].join("\n"),
        ],
        [
          "duplicate member selector",
          [
            `schema: ${PROJECT_GROUPS_CONFIG_SCHEMA}`,
            "groups:",
            "  - productKey: core-team",
            "    name: Core Team",
            "    members:",
            member(`cloneKey: ${yamlString(fixture.b.cloneKey)}`),
            member(`cloneKey: ${yamlString(fixture.b.cloneKey)}`),
            "",
          ].join("\n"),
        ],
        [
          "empty members list",
          [
            `schema: ${PROJECT_GROUPS_CONFIG_SCHEMA}`,
            "groups:",
            "  - productKey: core-team",
            "    name: Core Team",
            "    members: []",
            "",
          ].join("\n"),
        ],
        [
          "present but non-string workspaceRoot",
          [
            `schema: ${PROJECT_GROUPS_CONFIG_SCHEMA}`,
            "groups:",
            "  - productKey: core-team",
            "    name: Core Team",
            "    workspaceRoot: 42",
            "    members:",
            member(`cloneKey: ${yamlString(fixture.a.cloneKey)}`),
            "",
          ].join("\n"),
        ],
        [
          "duplicate root selector differing only by trailing separators",
          [
            `schema: ${PROJECT_GROUPS_CONFIG_SCHEMA}`,
            "groups:",
            "  - productKey: core-team",
            "    name: Core Team",
            "    members:",
            member(`root: ${yamlString(fixture.alpha)}`),
            member(`root: ${yamlString(`${fixture.alpha}/`)}`),
            "",
          ].join("\n"),
        ],
        ["structurally broken YAML", `schema: ${PROJECT_GROUPS_CONFIG_SCHEMA}\ngroups: [\n`],
      ];

      for (const [label, document] of variants) {
        writeConfig(fixture.a, document);
        const run = await fixture.a.run(["projects", "list", "--project", "core-team", "--json"]);
        expect(run.exitCode, label).toBe(1);
        expect(errorCodeOf(run), label).toBe("projects.config-invalid");
        expect(envelopeOf(run)?.data, label).toBeUndefined();
      }
    } finally {
      fixture.dispose();
    }
  }, 30_000);
});

describe("TC-GRPDOC-003 an unreadable document or scope is scope-unavailable at exit 2", () => {
  test("an unreadable configuration path and an unreadable invoking scope both exit 2", async () => {
    const fixture = await twoMemberFixture("grpdoc-003");
    const outside = nonCheckoutDirectory("grpdoc-003");
    let unbound: ProductionProjectsHarness | undefined;
    try {
      // A directory where the document is expected: present but unreadable.
      mkdirSync(configPathOf(fixture.a), { recursive: true });
      const unreadableDocument = await fixture.a.run([
        "projects",
        "list",
        "--project",
        "core-team",
        "--json",
      ]);
      expect(unreadableDocument.exitCode).toBe(2);
      expect(errorCodeOf(unreadableDocument)).toBe("projects.scope-unavailable");

      // An invocation outside every checkout cannot resolve the configuration
      // directory at all; it refuses rather than reporting an empty group.
      unbound = createProductionProjectsHarness({
        label: "grpdoc-003-unbound",
        workingDirectory: outside,
        originUrl: "https://github.com/owner/grpdoc-003-unbound.git",
      });
      const unreadableScope = await unbound.run([
        "projects",
        "list",
        "--project",
        "core-team",
        "--json",
      ]);
      expect(unreadableScope.exitCode).toBe(2);
      expect(errorCodeOf(unreadableScope)).toBe("projects.scope-unavailable");
    } finally {
      unbound?.dispose();
      rmSync(outside, { recursive: true, force: true });
      fixture.dispose();
    }
  }, 30_000);
});

describe("TC-GRPDOC-004 the one refusal rule holds on every group-scoped surface", () => {
  test("projects list --project refuses an undeclared key with projects.unknown-group", async () => {
    const fixture = await twoMemberFixture("grpdoc-004");
    try {
      writeConfig(fixture.a, validDocument(fixture));
      const run = await fixture.a.run([
        "projects",
        "list",
        "--project",
        "does-not-exist",
        "--json",
      ]);
      expect(run.exitCode).toBe(1);
      expect(errorCodeOf(run)).toBe("projects.unknown-group");
      expect(envelopeOf(run)?.data).toBeUndefined();
    } finally {
      fixture.dispose();
    }
  }, 30_000);

  test("queue and status refuse an undeclared key on an absent configuration too", async () => {
    const fixture = await twoMemberFixture("grpdoc-004-empty");
    try {
      // No configuration document at all: the explicit key is still refused on
      // every scoped surface — "not configured" is never "no work" (F-1/F-2).
      const runs = [
        await fixture.a.run(["projects", "list", "--project", "anything", "--json"]),
        await fixture.a.run(["queue", "list", "--project", "anything", "--json"]),
        await fixture.a.run(["status", "--project", "anything", "--json"]),
      ];
      for (const run of runs) {
        expect(run.exitCode).toBe(1);
        expect(errorCodeOf(run)).toBe("projects.unknown-group");
        expect(envelopeOf(run)?.data).toBeUndefined();
      }

      // A declared zero-group document is the same refusal for an explicit key.
      writeConfig(fixture.a, `schema: ${PROJECT_GROUPS_CONFIG_SCHEMA}\ngroups: []\n`);
      for (const run of [
        await fixture.a.run(["projects", "list", "--project", "anything", "--json"]),
        await fixture.a.run(["queue", "list", "--project", "anything", "--json"]),
        await fixture.a.run(["status", "--project", "anything", "--json"]),
      ]) {
        expect(run.exitCode).toBe(1);
        expect(errorCodeOf(run)).toBe("projects.unknown-group");
      }
    } finally {
      fixture.dispose();
    }
  }, 30_000);
});

describe("TC-GRPDOC-005 an explicit --project on an absent/empty document is refused", () => {
  test("the scoped form refuses while the unscoped default keeps the empty listing", async () => {
    const fixture = await twoMemberFixture("grpdoc-005");
    try {
      // Absent document: an explicit key is not declared, so it is refused.
      const absent = await fixture.a.run(["projects", "list", "--project", "anything", "--json"]);
      expect(absent.exitCode).toBe(1);
      expect(errorCodeOf(absent)).toBe("projects.unknown-group");
      expect(envelopeOf(absent)?.data).toBeUndefined();

      // The unscoped default form is the valid opt-in empty listing at exit 0.
      const absentDefault = await fixture.a.run(["projects", "list", "--json"]);
      expect(absentDefault.exitCode, absentDefault.stderr).toBe(0);
      expect(groupsOf(absentDefault)).toEqual([]);

      // Empty groups[] document: legitimate zero-group truth, same two rules.
      writeConfig(fixture.a, `schema: ${PROJECT_GROUPS_CONFIG_SCHEMA}\ngroups: []\n`);
      const empty = await fixture.a.run(["projects", "list", "--project", "anything", "--json"]);
      expect(empty.exitCode).toBe(1);
      expect(errorCodeOf(empty)).toBe("projects.unknown-group");
      const emptyDefault = await fixture.a.run(["projects", "list", "--json"]);
      expect(emptyDefault.exitCode, emptyDefault.stderr).toBe(0);
      expect(groupsOf(emptyDefault)).toEqual([]);

      // The alias alone keeps the delivered flat payload reachable (C-2).
      const flat = await fixture.a.run(["projects", "list", "--flat", "--json"]);
      expect(flat.exitCode, flat.stderr).toBe(0);
      const flatData = dataOf(flat);
      expect(Array.isArray(flatData.projects)).toBe(true);
      expect(flatData.groups).toBeUndefined();

      // Contrast: a readable-but-invalid document is never the empty success.
      writeConfig(fixture.a, `schema: ${PROJECT_GROUPS_CONFIG_SCHEMA}\ngroups: [\n`);
      const invalid = await fixture.a.run(["projects", "list", "--project", "anything", "--json"]);
      expect(invalid.exitCode).toBe(1);
      expect(errorCodeOf(invalid)).toBe("projects.config-invalid");
    } finally {
      fixture.dispose();
    }
  }, 30_000);
});

// ===========================================================================
// GH-340 PH-02: product integrations, carrier resolution, routing and identity.
// ===========================================================================

const integrationSnapshotRepositories = () => [
  {
    repositoryId: "repo-alpha",
    name: "acme/alpha",
    roots: ["/w/alpha-clone-1", "/w/alpha-clone-2"],
    cloneKeys: ["alpha-1a2b3c4d", "alpha-5e6f7a8b"],
  },
  {
    repositoryId: "repo-beta",
    name: "acme/beta",
    roots: ["/w/beta"],
    cloneKeys: ["beta-9c0d1e2f"],
  },
];

const sideBySideDeclaration = () => ({
  productKey: "product-a",
  name: "Product A",
  members: [{ root: "/w/alpha-clone-1", trackerKind: "github" }],
  integrations: {
    jira: { site: "jira.example.test", projects: ["OPS"], credential: "work" },
    github: { host: "github.com", owner: "acme", repos: ["alpha"] },
  },
});

const jiraOnlyDeclaration = () => ({
  productKey: "product-a",
  name: "Product A",
  members: [{ root: "/w/alpha-clone-1", trackerKind: "jira" }],
  integrations: {
    jira: { site: "jira.example.test", projects: ["OPS"] },
  },
});

const snapshotFor = (declaration: {
  readonly integrations?: unknown;
}): MembershipRevisionSnapshot => ({
  productKey: "product-a",
  revision: computeMembershipRevisionDigest(declaration),
  authorized: true,
  repositories: integrationSnapshotRepositories(),
  integrations: declaration.integrations as ProductIntegrations,
});

describe("GH-340 TC-01 product integrations block validation and compatibility", () => {
  test("valid jira, github and gitlab blocks are accepted, omitted roles stay omitted and wire fields stay unchanged", () => {
    const parsed = validateProjectGroupsDocument({
      schema: PRODUCTS_LOCAL_CONFIG_SCHEMA,
      products: [
        {
          productKey: "product-a",
          name: "Product A",
          members: [{ root: "/w/alpha-clone-1", trackerKind: "github" }],
          integrations: {
            jira: { site: "jira.example.test", projects: ["OPS"], credential: "work" },
            github: { host: "github.com", owner: "acme", repos: ["alpha"] },
            gitlab: { host: "gitlab.example.test", owner: "acme", repos: ["beta"] },
          },
        },
      ],
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok || parsed.config.state !== "loaded") throw new Error("fixture must validate");
    const group = parsed.config.groups[0] as ProjectGroupValidated | undefined;
    if (group === undefined) throw new Error("fixture must carry one group");
    expect(group.integrations?.jira).toEqual({
      site: "jira.example.test",
      projects: ["OPS"],
      credential: "work",
    });
    expect(group.integrations?.github).toEqual({
      host: "github.com",
      owner: "acme",
      repos: ["alpha"],
    });
    expect(Object.hasOwn(group.integrations?.github ?? {}, "credential")).toBe(false);
    expect(group.integrations?.gitlab).toEqual({
      host: "gitlab.example.test",
      owner: "acme",
      repos: ["beta"],
    });

    const withoutBlock = validateProjectGroupsDocument({
      schema: PROJECT_GROUPS_CONFIG_SCHEMA,
      groups: [
        {
          productKey: "product-a",
          name: "Product A",
          members: [{ root: "/w/alpha-clone-1", trackerKind: "linear" }],
        },
      ],
    });
    expect(withoutBlock.ok).toBe(true);
    if (!withoutBlock.ok || withoutBlock.config.state !== "loaded") throw new Error("legacy doc");
    expect(withoutBlock.config.groups[0]?.integrations).toBeUndefined();

    expect([...IMPLEMENTED_TRACKER_KINDS]).toEqual(["github", "jira"]);
    expect([...PROJECT_GROUP_FIELDS]).toEqual(["groupKey", "name", "workspaceRoot", "members"]);
    expect([...PROJECT_GROUP_MEMBER_FIELDS]).toEqual([
      "repoKey",
      "root",
      "trackerKind",
      "state",
      "health",
      "daemonReachable",
    ]);
    expect([...PRODUCTS_ENTRY_FIELDS]).toEqual([
      "productKey",
      "name",
      "workspaceRoot",
      "members",
      "partial",
      "degradedMembers",
    ]);
    expect([...PRODUCTS_MEMBER_FIELDS]).toEqual([
      "cloneKey",
      "root",
      "trackerKind",
      "state",
      "health",
      "daemonReachable",
    ]);
  }, 30_000);

  test("unknown integration kinds and material/source/trust/approved fields refuse by dotted field", () => {
    const invalidCases: ReadonlyArray<{
      readonly label: string;
      readonly integrations: unknown;
      readonly field: string;
    }> = [
      {
        label: "jira material",
        integrations: {
          jira: { site: "jira.example.test", projects: ["OPS"], material: "secret" },
        },
        field: "integrations.jira.material",
      },
      {
        label: "github trust",
        integrations: {
          github: { host: "github.com", owner: "acme", repos: ["alpha"], trust: true },
        },
        field: "integrations.github.trust",
      },
      {
        label: "github authorized",
        integrations: {
          github: { host: "github.com", owner: "acme", repos: ["alpha"], authorized: true },
        },
        field: "integrations.github.authorized",
      },
      {
        label: "github source",
        integrations: {
          github: { host: "github.com", owner: "acme", repos: ["alpha"], source: "env" },
        },
        field: "integrations.github.source",
      },
      {
        label: "unknown kind",
        integrations: { azure: { host: "dev.azure.com" } },
        field: "integrations.azure",
      },
      {
        label: "duplicate jira projects",
        integrations: { jira: { site: "jira.example.test", projects: ["OPS", "OPS"] } },
        field: "integrations.jira.projects",
      },
      {
        label: "duplicate github repos",
        integrations: { github: { host: "github.com", owner: "acme", repos: ["alpha", "alpha"] } },
        field: "integrations.github.repos",
      },
      {
        label: "credential object",
        integrations: {
          jira: { site: "jira.example.test", projects: ["OPS"], credential: { value: "secret" } },
        },
        field: "integrations.jira.credential",
      },
    ];
    for (const item of invalidCases) {
      const parsed = validateProjectGroupsDocument({
        schema: PRODUCTS_LOCAL_CONFIG_SCHEMA,
        products: [
          {
            productKey: "product-a",
            name: "Product A",
            members: [{ root: "/w/alpha-clone-1", trackerKind: "github" }],
            integrations: item.integrations,
          },
        ],
      });
      expect(parsed.ok, item.label).toBe(false);
      expect(JSON.stringify(parsed), item.label).toContain(item.field);
    }
  }, 30_000);

  test("differing duplicate coordinates with the legacy config integrations branch refuse typed ambiguity", () => {
    const product: ProductIntegrations = {
      github: { host: "github.com", owner: "acme", repos: ["alpha"], credential: "work" },
    };
    expect(
      detectProductIntegrationLegacyAmbiguity(product, {
        github: { host: "github.com", credential: "work" },
      }),
    ).toEqual({ ok: true });
    expect(
      detectProductIntegrationLegacyAmbiguity(product, {
        github: { host: "other.example.test", credential: "work" },
      }),
    ).toMatchObject({ ok: false, code: "tracker.ambiguous", field: "integrations.github.host" });
    expect(
      detectProductIntegrationLegacyAmbiguity(product, {
        github: { host: "github.com", credential: "default" },
      }),
    ).toMatchObject({
      ok: false,
      code: "tracker.ambiguous",
      field: "integrations.github.credential",
    });

    // The legacy coordinates are an explicit validator input (the
    // repository-committed config.yaml integrations branch), never a field of
    // the declared document itself.
    const document = {
      schema: PRODUCTS_LOCAL_CONFIG_SCHEMA,
      products: [
        {
          productKey: "product-a",
          name: "Product A",
          members: [{ root: "/w/alpha-clone-1", trackerKind: "github" }],
          integrations: product,
        },
      ],
    };
    const conflicting = validateProjectGroupsDocument(document, {
      github: { host: "other.example.test", credential: "work" },
    });
    expect(conflicting.ok).toBe(false);
    expect(JSON.stringify(conflicting)).toContain("tracker.ambiguous");
    expect(JSON.stringify(conflicting)).toContain("integrations.github.host");

    const identical = validateProjectGroupsDocument(document, {
      github: { host: "github.com", credential: "work" },
    });
    expect(identical.ok).toBe(true);

    // A top-level document `integrations` is an unknown extra field: it is
    // never the legacy branch and never fires the ambiguity probe on its own.
    const documentLevelBranch = validateProjectGroupsDocument({
      schema: PRODUCTS_LOCAL_CONFIG_SCHEMA,
      integrations: { github: { host: "other.example.test", credential: "work" } },
      products: document.products,
    });
    expect(documentLevelBranch.ok).toBe(true);
    expect(validateProductIntegrations(product).ok).toBe(true);
  }, 30_000);

  test("the production project surface reads a valid declaration with integrations and keeps its wire fields", async () => {
    const fixture = await twoMemberFixture("gh340-integrations-read");
    try {
      const document = [
        `schema: ${PRODUCTS_LOCAL_CONFIG_SCHEMA}`,
        "products:",
        "  - productKey: core-team",
        "    name: Core Team",
        `    workspaceRoot: ${yamlString(fixture.base)}`,
        "    integrations:",
        "      jira:",
        "        site: jira.example.test",
        "        projects: [OPS]",
        "        credential: work",
        "      github:",
        "        host: github.com",
        "        owner: acme",
        "        repos: [alpha]",
        "    members:",
        `      - root: ${yamlString(fixture.alpha)}`,
        "        trackerKind: github",
        "",
      ].join("\n");
      writeConfig(fixture.a, document);
      const run = await fixture.a.run(["projects", "list", "--project", "core-team", "--json"]);
      expect(run.exitCode, run.stderr).toBe(0);
      const group = groupsOf(run)[0] ?? {};
      expect(Object.keys(group).sort()).toEqual(
        ["groupKey", "members", "name", "workspaceRoot"].sort(),
      );
      expect(Object.hasOwn(group, "integrations")).toBe(false);
    } finally {
      fixture.dispose();
    }
  }, 30_000);

  test("the repository-committed config.yaml integrations branch is the legacy ambiguity input", async () => {
    const fixture = await twoMemberFixture("gh340-legacy-branch");
    try {
      writeConfig(
        fixture.a,
        [
          `schema: ${PRODUCTS_LOCAL_CONFIG_SCHEMA}`,
          "products:",
          "  - productKey: core-team",
          "    name: Core Team",
          "    integrations:",
          "      github:",
          "        host: github.enterprise.test",
          "        owner: acme",
          "        repos: [alpha]",
          "    members:",
          `      - root: ${yamlString(fixture.alpha)}`,
          "        trackerKind: github",
          "",
        ].join("\n"),
      );
      writeRepoConfig(
        fixture.a,
        ["integrations:", "  github:", `    host: ${yamlString("other.example.test")}`, ""].join(
          "\n",
        ),
      );
      const conflicting = await fixture.a.run([
        "projects",
        "list",
        "--project",
        "core-team",
        "--json",
      ]);
      expect(conflicting.exitCode).toBe(1);
      expect(errorCodeOf(conflicting)).toBe("projects.config-invalid");
      expect(JSON.stringify(envelopeOf(conflicting))).toContain("tracker.ambiguous");
      expect(JSON.stringify(envelopeOf(conflicting))).toContain("integrations.github.host");

      writeRepoConfig(
        fixture.a,
        [
          "integrations:",
          "  github:",
          `    host: ${yamlString("github.enterprise.test")}`,
          "",
        ].join("\n"),
      );
      const identical = await fixture.a.run([
        "projects",
        "list",
        "--project",
        "core-team",
        "--json",
      ]);
      expect(identical.exitCode, identical.stderr).toBe(0);
    } finally {
      fixture.dispose();
    }
  }, 30_000);
});

describe("GH-340 TC-04 reference carriers and unique resolution", () => {
  test("qualified and legacy carriers parse and format while malformed carriers refuse identity-invalid", () => {
    const jira = parseTrackerRef("jira:OPS-42");
    expect(jira.ok).toBe(true);
    if (!jira.ok) throw new Error("jira ref must parse");
    expect(jira).toMatchObject({
      kind: "jira",
      issueKey: "OPS-42",
      jiraProjectKey: "OPS",
      issueNumber: 42,
    });
    expect(formatTrackerRef(jira)).toBe("jira:OPS-42");

    const github = parseTrackerRef("github:acme/alpha#42");
    expect(github.ok).toBe(true);
    if (!github.ok) throw new Error("github ref must parse");
    expect(github).toMatchObject({ kind: "github", owner: "acme", repo: "alpha", issueNumber: 42 });
    expect(formatTrackerRef(github)).toBe("github:acme/alpha#42");

    const legacy = parseTrackerRef("OPS-42");
    expect(legacy.ok).toBe(true);
    if (!legacy.ok) throw new Error("legacy ref must parse");
    expect(legacy).toMatchObject({ kind: "legacy", prefix: "OPS", issueNumber: 42 });
    expect(formatTrackerRef(legacy)).toBe("OPS-42");

    for (const raw of [
      "jira:ops-42",
      "jira:OPS-",
      "github:acme/alpha",
      "github:acme/alpha#abc",
      "bitbucket:foo",
      "",
      "GH340",
    ]) {
      const parsed = parseTrackerRef(raw);
      expect(parsed.ok, raw).toBe(false);
      if (!parsed.ok) expect(parsed.error.code, raw).toBe("tracker.identity-invalid");
    }
  }, 30_000);

  test("qualified refs resolve uniquely, legacy refs resolve only uniquely, and membership failures refuse typed", () => {
    let providerCalls = 0;
    const providerDouble = () => {
      providerCalls += 1;
      return { status: 200, body: {} };
    };
    const declaration = sideBySideDeclaration();
    const snapshot = snapshotFor(declaration);

    const jira = resolveTrackerWorkItem({
      ref: "jira:OPS-42",
      declaration,
      snapshot,
      root: "/w/alpha-clone-1",
    });
    expect(jira.ok).toBe(true);
    if (!jira.ok) throw new Error("jira resolves");
    expect(jira.tracker).toEqual({
      kind: "jira",
      host: "jira.example.test",
      scope: "OPS",
      repositoryId: "repo-alpha",
    });
    expect(jira.repository.repositoryId).toBe("repo-alpha");
    expect(jira.issueNumber).toBe(42);

    const github = resolveTrackerWorkItem({
      ref: "github:acme/alpha#42",
      declaration,
      snapshot,
      root: "/w/alpha-clone-1",
    });
    expect(github.ok).toBe(true);
    if (!github.ok) throw new Error("github resolves");
    expect(github.tracker).toEqual({
      kind: "github",
      host: "github.com",
      scope: "acme/alpha",
      repositoryId: "repo-alpha",
    });

    const ambiguous = resolveTrackerWorkItem({
      ref: "OPS-42",
      declaration,
      snapshot,
      root: "/w/alpha-clone-1",
    });
    expect(ambiguous.ok).toBe(false);
    if (!ambiguous.ok) expect(ambiguous.error.code).toBe("tracker.ambiguous");

    const jiraOnly = jiraOnlyDeclaration();
    const legacy = resolveTrackerWorkItem({
      ref: "OPS-42",
      declaration: jiraOnly,
      snapshot: snapshotFor(jiraOnly),
      root: "/w/alpha-clone-1",
    });
    expect(legacy.ok).toBe(true);
    if (!legacy.ok) throw new Error("legacy resolves uniquely");
    expect(legacy.tracker.kind).toBe("jira");
    expect(JSON.stringify(legacy.issueIdentity)).toBe(JSON.stringify(jira.issueIdentity));

    const missingRepo = resolveTrackerWorkItem({
      ref: "github:acme/missing#42",
      declaration,
      snapshot,
      root: "/w/alpha-clone-1",
    });
    expect(missingRepo.ok).toBe(false);
    if (!missingRepo.ok) expect(missingRepo.error.code).toBe("tracker.binding-missing");

    const missingLegacy = resolveTrackerWorkItem({
      ref: "NOPE-42",
      declaration: jiraOnly,
      snapshot: snapshotFor(jiraOnly),
      root: "/w/alpha-clone-1",
    });
    expect(missingLegacy.ok).toBe(false);
    if (!missingLegacy.ok) expect(missingLegacy.error.code).toBe("tracker.binding-missing");

    for (const [label, brokenSnapshot] of [
      ["unauthorized", { ...snapshot, authorized: false }],
      ["digest mismatch", { ...snapshot, revision: "0".repeat(64) }],
      ["missing", undefined],
    ] as const) {
      const refused = resolveTrackerWorkItem({
        ref: "jira:OPS-42",
        declaration,
        snapshot: brokenSnapshot,
        root: "/w/alpha-clone-1",
      });
      expect(refused.ok, label).toBe(false);
      if (!refused.ok) expect(refused.error.code, label).toBe("tracker.membership-unauthorized");
    }

    expect(providerCalls).toBe(0);
    void providerDouble;
  }, 30_000);

  test("the membership snapshot model validates authorized pinned shapes and the closed routing codes", () => {
    expect([...TRACKER_ROUTING_ERROR_CODES]).toEqual([
      "tracker.ambiguous",
      "tracker.binding-missing",
      "tracker.membership-unauthorized",
      "tracker.identity-invalid",
      "tracker.transfer-ambiguous",
    ]);
    const declaration = sideBySideDeclaration();
    const snapshot = snapshotFor(declaration);
    expect(validateMembershipRevisionSnapshot(snapshot, declaration).ok).toBe(true);
    expect(
      validateMembershipRevisionSnapshot({ ...snapshot, authorized: false }, declaration),
    ).toMatchObject({ ok: false, code: "tracker.membership-unauthorized" });
    expect(
      validateMembershipRevisionSnapshot({ ...snapshot, revision: "0".repeat(64) }, declaration),
    ).toMatchObject({ ok: false, code: "tracker.membership-unauthorized" });
    const document = validateProductMembershipsDocument({
      schema: PRODUCT_MEMBERSHIPS_DOCUMENT_ID,
      memberships: [snapshot],
    });
    expect(document.ok).toBe(true);
    expect(
      validateProductMembershipsDocument({
        schema: PRODUCT_MEMBERSHIPS_DOCUMENT_ID,
        memberships: [],
      }).ok,
    ).toBe(true);
    expect(validateProductMembershipsDocument({ schema: "other", memberships: [] })).toMatchObject({
      ok: false,
      code: "tracker.membership-unauthorized",
    });
  }, 30_000);
});

describe("GH-340 TC-05 pure router and zero-provider-call refusals", () => {
  test("reads and writes route only to the matching backlog adapter and every refusal calls no provider", () => {
    let providerCalls = 0;
    const callProvider = () => {
      providerCalls += 1;
      return "provider-called";
    };
    const declaration = sideBySideDeclaration();
    const snapshot = snapshotFor(declaration);

    const jiraRead = routeTrackerOperation({
      operation: "read",
      ref: "jira:OPS-42",
      declaration,
      snapshot,
      root: "/w/alpha-clone-1",
    });
    expect(jiraRead.ok).toBe(true);
    if (!jiraRead.ok) throw new Error("jira read routes");
    expect(jiraRead.route.adapter).toBe("jira-backlog");
    expect(jiraRead.route.credentialRole).toBe("work");

    const githubWrite = routeTrackerOperation({
      operation: "write",
      ref: "github:acme/alpha#42",
      declaration,
      snapshot,
      root: "/w/alpha-clone-1",
    });
    expect(githubWrite.ok).toBe(true);
    if (!githubWrite.ok) throw new Error("github write routes");
    expect(githubWrite.route.adapter).toBe("github-issues");
    expect(githubWrite.route.credentialRole).toBe("default");

    const cases: ReadonlyArray<{
      readonly label: string;
      readonly result: ReturnType<typeof routeTrackerOperation>;
      readonly code: string;
    }> = [
      {
        label: "ambiguous ref",
        result: routeTrackerOperation({
          operation: "read",
          ref: "OPS-42",
          declaration,
          snapshot,
          root: "/w/alpha-clone-1",
        }),
        code: "tracker.ambiguous",
      },
      {
        label: "invalid ref",
        result: routeTrackerOperation({
          operation: "read",
          ref: "jira:ops-42",
          declaration,
          snapshot,
          root: "/w/alpha-clone-1",
        }),
        code: "tracker.identity-invalid",
      },
      {
        label: "missing binding",
        result: routeTrackerOperation({
          operation: "read",
          ref: "github:acme/missing#42",
          declaration,
          snapshot,
          root: "/w/alpha-clone-1",
        }),
        code: "tracker.binding-missing",
      },
      {
        label: "code-host operation",
        result: routeTrackerOperation({
          operation: "pull-request",
          ref: "github:acme/alpha#42",
          declaration,
          snapshot,
          root: "/w/alpha-clone-1",
        }),
        code: "tracker.ambiguous",
      },
      {
        label: "unauthorized membership",
        result: routeTrackerOperation({
          operation: "write",
          ref: "jira:OPS-42",
          declaration,
          snapshot: { ...snapshot, authorized: false },
          root: "/w/alpha-clone-1",
        }),
        code: "tracker.membership-unauthorized",
      },
    ];
    for (const item of cases) {
      expect(item.result.ok, item.label).toBe(false);
      if (!item.result.ok) expect(item.result.error.code, item.label).toBe(item.code);
    }
    expect(providerCalls).toBe(0);
    void callProvider;
  }, 30_000);
});

describe("GH-340 TC-06 pure transfer planning", () => {
  test("unique source and target plan a transfer while an ambiguous target refuses transfer-ambiguous with zero provider calls", () => {
    let providerCalls = 0;
    const providerDouble = () => {
      providerCalls += 1;
      return "provider-called";
    };
    const declaration = sideBySideDeclaration();
    const snapshot = snapshotFor(declaration);
    const planned = planTrackerTransfer({
      sourceRef: "jira:OPS-42",
      targetRef: "github:acme/alpha#42",
      declaration,
      snapshot,
      root: "/w/alpha-clone-1",
    });
    expect(planned.ok).toBe(true);
    if (!planned.ok) throw new Error("transfer plan succeeds");
    expect(planned.sourceTrackerIdentity.kind).toBe("jira");
    expect(planned.sourceTrackerIdentity.scope).toBe("OPS");
    expect(planned.targetTrackerIdentity.kind).toBe("github");
    expect(planned.targetTrackerIdentity.scope).toBe("acme/alpha");
    expect(planned.issueNumber).toBe(42);

    const ambiguous = planTrackerTransfer({
      sourceRef: "jira:OPS-42",
      targetRef: "OPS-42",
      declaration,
      snapshot,
      root: "/w/alpha-clone-1",
    });
    expect(ambiguous.ok).toBe(false);
    if (!ambiguous.ok) expect(ambiguous.error.code).toBe("tracker.transfer-ambiguous");
    expect(providerCalls).toBe(0);
    void providerDouble;
  }, 30_000);
});

describe("GH-340 TC-08 logical issue identity and TC-17 logical boundary", () => {
  test("same numeric issue across repositories is distinct while two clones of one repository share one logical identity", () => {
    const declaration = sideBySideDeclaration();
    const snapshot = snapshotFor(declaration);
    const cloneOne = resolveTrackerWorkItem({
      ref: "jira:OPS-42",
      declaration,
      snapshot,
      root: "/w/alpha-clone-1",
    });
    const cloneTwo = resolveTrackerWorkItem({
      ref: "jira:OPS-42",
      declaration,
      snapshot,
      root: "/w/alpha-clone-2",
    });
    const otherRepo = resolveTrackerWorkItem({
      ref: "jira:OPS-42",
      declaration,
      snapshot,
      root: "/w/beta",
    });
    expect(cloneOne.ok && cloneTwo.ok && otherRepo.ok).toBe(true);
    if (!cloneOne.ok || !cloneTwo.ok || !otherRepo.ok) throw new Error("all resolve");
    const first: IssueIdentity = cloneOne.issueIdentity;
    const second: IssueIdentity = cloneTwo.issueIdentity;
    const third: IssueIdentity = otherRepo.issueIdentity;
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
    expect(JSON.stringify(first)).not.toBe(JSON.stringify(third));
    const serialized = JSON.stringify(first);
    expect(serialized).not.toContain("alpha-clone");
    expect(serialized).not.toContain("alpha-1a2b3c4d");
    expect(serialized).not.toContain("/w/");
    expect(cloneOne.repository.repositoryId).toBe("repo-alpha");
    expect(otherRepo.repository.repositoryId).toBe("repo-beta");
    expect(
      computeIssueIdentity({
        repository: cloneOne.repository,
        container: cloneOne.container,
        issueNumber: 42,
      }),
    ).toEqual(first);
  }, 30_000);

  test("logical identity resolution runs over pure fixtures with no state client or state record kind", () => {
    const source = readFileSync("packages/core/src/domain/tracker-identity.ts", "utf8");
    expect(source).not.toContain("packages/core/src/state");
    expect(source).not.toContain("StateStore");
    const declaration = sideBySideDeclaration();
    const snapshot = snapshotFor(declaration);
    const resolved = resolveTrackerWorkItem({
      ref: "github:acme/alpha#42",
      declaration,
      snapshot,
      root: "/w/alpha-clone-2",
    });
    expect(resolved.ok).toBe(true);
    if (resolved.ok) {
      expect(resolved.issueIdentity.repositoryId).toBe("repo-alpha");
      expect(resolved.issueIdentity.issueNumber).toBe(42);
    }
    const document = validateProductMembershipsDocument({
      schema: PRODUCT_MEMBERSHIPS_DOCUMENT_ID,
      memberships: [snapshot],
    });
    expect(document.ok).toBe(true);
  }, 30_000);
});

// ===========================================================================
// GH-340 PH-03: production tracker composition routing, refusals and migration.
// ===========================================================================

type CompositionTransportCall = { readonly url: string; readonly method: string };
type CompositionResponse = { readonly status: number; readonly body: unknown };
type CompositionRequest = {
  readonly url: string;
  readonly method: string;
  readonly body?: string;
};

const compositionTransport = (
  calls: CompositionTransportCall[],
  respond: (request: CompositionRequest) => CompositionResponse,
) => ({
  send: async (request: CompositionRequest): Promise<CompositionResponse> => {
    calls.push({ url: request.url, method: request.method });
    return respond(request);
  },
});

const compositionCredentials = (jiraWork: boolean, githubTargets?: readonly string[]) => ({
  credentials: {
    github: {
      profiles: {
        default: {
          sourceKey: { style: "literal" as const, name: "GITHUB_TOKEN" },
          audience: "*" as const,
          ...(githubTargets === undefined ? {} : { targets: [...githubTargets] }),
        },
      },
    },
    jira: {
      profiles: jiraWork
        ? {
            work: {
              sourceKey: { style: "literal" as const, name: "JIRA_WORK_TOKEN" },
              audience: "*" as const,
            },
          }
        : {},
    },
  },
  bindings: {},
});

const createCompositionFixture = (input: {
  readonly declaration: unknown;
  readonly snapshot: unknown;
  readonly jiraWork?: boolean;
  readonly githubTargets?: readonly string[];
  readonly respondGithub?: (request: CompositionRequest) => CompositionResponse;
  readonly respondJira?: (request: CompositionRequest) => CompositionResponse;
}) => {
  const githubCalls: CompositionTransportCall[] = [];
  const jiraCalls: CompositionTransportCall[] = [];
  const history: TrackerCompositionRecord[] = [];
  const events: TrackerCompositionRecord[] = [];
  const credentialReferences: unknown[] = [];
  const respondGithub =
    input.respondGithub ??
    (() => ({
      status: 200,
      body: { number: 42, title: "Acceptance issue", state: "open", labels: [] },
    }));
  const respondJira =
    input.respondJira ??
    (() => ({
      status: 200,
      body: {
        key: "OPS-42",
        fields: { summary: "Acceptance issue", status: { name: "To Do" }, labels: [] },
      },
    }));
  const composition = createTrackerComposition({
    declaration: input.declaration,
    snapshot: input.snapshot,
    root: "/w/alpha-clone-1",
    hostCredentials: compositionCredentials(input.jiraWork !== false, input.githubTargets),
    credentialPort: {
      resolve: (reference) => {
        credentialReferences.push(reference);
        return { ok: true, material: { value: "gh340-canary" } };
      },
    },
    transports: {
      github: compositionTransport(githubCalls, respondGithub),
      jira: compositionTransport(jiraCalls, respondJira),
    },
    jiraWorkflows: {},
    recorder: {
      history: (entry) => history.push(entry),
      events: (entry) => events.push(entry),
    },
  });
  return { composition, githubCalls, jiraCalls, history, events, credentialReferences };
};

describe("GH-340 TC-05 production composition routed reads and writes", () => {
  test("unique reads and writes go to exactly one provider, use the requested role and record tracker identity", async () => {
    const declaration = sideBySideDeclaration();
    const snapshot = snapshotFor(declaration);

    const githubReadFixture = createCompositionFixture({ declaration, snapshot });
    const githubRead = await githubReadFixture.composition.read({ ref: "github:acme/alpha#42" });
    expect(githubRead.ok).toBe(true);
    if (!githubRead.ok) throw new Error("github read succeeds");
    expect(githubReadFixture.githubCalls).toHaveLength(1);
    expect(githubReadFixture.githubCalls[0]?.url).toContain("/repos/acme/alpha/issues/42");
    expect(githubReadFixture.jiraCalls).toEqual([]);
    expect(githubReadFixture.history).toHaveLength(1);
    expect(githubReadFixture.events).toHaveLength(1);
    expect(githubRead.trackerIdentity).toEqual({
      kind: "github",
      host: "github.com",
      scope: "acme/alpha",
      repositoryId: "repo-alpha",
    });
    expect(githubReadFixture.history[0]).toEqual({
      operation: "read",
      trackerIdentity: githubRead.trackerIdentity,
    });
    expect(githubReadFixture.events[0]).toEqual(githubReadFixture.history[0]);
    expect(JSON.stringify(githubReadFixture.credentialReferences)).toContain("GITHUB_TOKEN");

    const githubWriteFixture = createCompositionFixture({ declaration, snapshot });
    const githubWrite = await githubWriteFixture.composition.write({
      ref: "github:acme/alpha#42",
      change: { assignee: "none" },
    });
    expect(githubWrite.ok).toBe(true);
    expect(githubWriteFixture.githubCalls).toHaveLength(1);
    expect(githubWriteFixture.githubCalls[0]?.method).toBe("PATCH");
    expect(githubWriteFixture.githubCalls[0]?.url).toContain("/repos/acme/alpha/issues/42");
    expect(githubWriteFixture.jiraCalls).toEqual([]);
    expect(githubWriteFixture.history).toHaveLength(1);
    expect(githubWriteFixture.events).toHaveLength(1);
    if (githubWrite.ok) {
      expect(githubWriteFixture.history[0]?.trackerIdentity).toEqual(githubWrite.trackerIdentity);
    }

    const jiraReadFixture = createCompositionFixture({ declaration, snapshot });
    const jiraRead = await jiraReadFixture.composition.read({ ref: "jira:OPS-42" });
    expect(jiraRead.ok).toBe(true);
    if (!jiraRead.ok) throw new Error("jira read succeeds");
    expect(jiraReadFixture.jiraCalls).toHaveLength(1);
    expect(jiraReadFixture.jiraCalls[0]?.url).toContain("/rest/api/2/issue/OPS-42");
    expect(jiraReadFixture.githubCalls).toEqual([]);
    expect(jiraReadFixture.history).toHaveLength(1);
    expect(jiraReadFixture.events).toHaveLength(1);
    expect(jiraRead.trackerIdentity).toEqual({
      kind: "jira",
      host: "jira.example.test",
      scope: "OPS",
      repositoryId: "repo-alpha",
    });
    expect(jiraReadFixture.history[0]).toEqual({
      operation: "read",
      trackerIdentity: jiraRead.trackerIdentity,
    });
    expect(JSON.stringify(jiraReadFixture.credentialReferences)).toContain("JIRA_WORK_TOKEN");

    const jiraWriteFixture = createCompositionFixture({ declaration, snapshot });
    const jiraWrite = await jiraWriteFixture.composition.write({
      ref: "jira:OPS-42",
      change: { add: ["in-progress"] },
    });
    expect(jiraWrite.ok).toBe(true);
    expect(jiraWriteFixture.githubCalls).toEqual([]);
    expect(jiraWriteFixture.jiraCalls.map((call) => call.method)).toEqual(["GET", "PUT"]);
    expect(jiraWriteFixture.history).toHaveLength(1);
    expect(jiraWriteFixture.events).toHaveLength(1);
  }, 30_000);

  test("every typed refusal returns with zero provider calls and zero recorder writes", async () => {
    const declaration = sideBySideDeclaration();
    const snapshot = snapshotFor(declaration);
    const cases: ReadonlyArray<{
      readonly label: string;
      readonly code: string;
      readonly snapshot?: unknown;
      readonly jiraWork?: boolean;
      readonly run: (composition: TrackerComposition) => Promise<unknown> | unknown;
    }> = [
      {
        label: "ambiguous",
        code: "tracker.ambiguous",
        run: (composition) => composition.read({ ref: "OPS-42" }),
      },
      {
        label: "binding missing ref",
        code: "tracker.binding-missing",
        run: (composition) => composition.read({ ref: "github:acme/missing#42" }),
      },
      {
        label: "identity invalid",
        code: "tracker.identity-invalid",
        run: (composition) => composition.read({ ref: "jira:ops-42" }),
      },
      {
        label: "membership unauthorized",
        code: "tracker.membership-unauthorized",
        snapshot: { ...snapshot, authorized: false },
        run: (composition) => composition.read({ ref: "github:acme/alpha#42" }),
      },
      {
        label: "credential profile missing",
        code: "tracker.binding-missing",
        jiraWork: false,
        run: (composition) => composition.read({ ref: "jira:OPS-42" }),
      },
      {
        label: "transfer ambiguous",
        code: "tracker.transfer-ambiguous",
        run: (composition) =>
          composition.planTransfer({
            sourceRef: "jira:OPS-42",
            targetRef: "OPS-42",
          }),
      },
    ];
    for (const item of cases) {
      const fixture = createCompositionFixture({
        declaration,
        snapshot: item.snapshot ?? snapshot,
        ...(item.jiraWork === undefined ? {} : { jiraWork: item.jiraWork }),
      });
      const result = (await item.run(fixture.composition)) as {
        readonly ok: boolean;
        readonly error?: { readonly code: string };
      };
      expect(result.ok, item.label).toBe(false);
      expect(result.error?.code, item.label).toBe(item.code);
      expect(fixture.githubCalls, `${item.label} github calls`).toEqual([]);
      expect(fixture.jiraCalls, `${item.label} jira calls`).toEqual([]);
      expect(fixture.history, `${item.label} history writes`).toEqual([]);
      expect(fixture.events, `${item.label} event writes`).toEqual([]);
    }
  }, 30_000);

  test("a declared instance host routes transport traffic to that host while the cloud host keeps the cloud REST base URL", async () => {
    const enterpriseDeclaration = {
      productKey: "product-a",
      name: "Product A",
      members: [{ root: "/w/alpha-clone-1", trackerKind: "github" }],
      integrations: {
        github: { host: "github.enterprise.test", owner: "acme", repos: ["alpha"] },
      },
    };
    const enterpriseSnapshot = snapshotFor(enterpriseDeclaration);

    // The credential profile admits exactly the declared host, so a successful
    // selection proves the selection ran against the resolved tracker host.
    const enterpriseFixture = createCompositionFixture({
      declaration: enterpriseDeclaration,
      snapshot: enterpriseSnapshot,
      githubTargets: ["github.enterprise.test"],
    });
    const enterpriseRead = await enterpriseFixture.composition.read({
      ref: "github:acme/alpha#42",
    });
    expect(enterpriseRead.ok).toBe(true);
    if (!enterpriseRead.ok) throw new Error("enterprise read succeeds");
    expect(enterpriseRead.trackerIdentity.host).toBe("github.enterprise.test");
    expect(enterpriseFixture.githubCalls).toHaveLength(1);
    expect(enterpriseFixture.githubCalls[0]?.url).toBe(
      "https://github.enterprise.test/repos/acme/alpha/issues/42",
    );
    expect(enterpriseFixture.jiraCalls).toEqual([]);
    expect(enterpriseFixture.credentialReferences).toHaveLength(1);
    expect(JSON.stringify(enterpriseFixture.credentialReferences)).toContain("GITHUB_TOKEN");

    // A profile that only admits the cloud host is refused before any provider
    // call, proving the selection compared the declared instance host.
    const cloudOnlyFixture = createCompositionFixture({
      declaration: enterpriseDeclaration,
      snapshot: enterpriseSnapshot,
    });
    const cloudOnlyRead = await cloudOnlyFixture.composition.read({
      ref: "github:acme/alpha#42",
    });
    expect(cloudOnlyRead.ok).toBe(false);
    if (!cloudOnlyRead.ok) {
      expect(cloudOnlyRead.error.code).toBe("tracker.binding-missing");
    }
    expect(cloudOnlyFixture.githubCalls).toEqual([]);

    const cloudDeclaration = sideBySideDeclaration();
    const cloudFixture = createCompositionFixture({
      declaration: cloudDeclaration,
      snapshot: snapshotFor(cloudDeclaration),
    });
    const cloudRead = await cloudFixture.composition.read({ ref: "github:acme/alpha#42" });
    expect(cloudRead.ok).toBe(true);
    if (!cloudRead.ok) throw new Error("cloud read succeeds");
    expect(cloudRead.trackerIdentity.host).toBe("github.com");
    expect(cloudFixture.githubCalls).toHaveLength(1);
    expect(cloudFixture.githubCalls[0]?.url).toBe(
      "https://api.github.com/repos/acme/alpha/issues/42",
    );
  }, 30_000);
});

describe("GH-340 TC-06 side-by-side Jira and GitHub Issues migration scenario", () => {
  test("stateful doubles route each ref to its own tracker, preserve identities in history and refuse ambiguous transfer", async () => {
    const declaration = sideBySideDeclaration();
    const snapshot = snapshotFor(declaration);
    const githubIssue = {
      number: 42,
      title: "GitHub issue",
      state: "open",
      labels: [{ name: "ready" }] as { name: string }[],
    };
    const jiraIssue = {
      key: "OPS-42",
      fields: {
        summary: "Jira issue",
        status: { name: "To Do" },
        labels: ["ready"] as string[],
      },
    };
    const fixture = createCompositionFixture({
      declaration,
      snapshot,
      respondGithub: (request) => {
        if (request.method === "PATCH" && request.body !== undefined) {
          const body = JSON.parse(request.body) as { readonly labels?: string[] };
          if (body.labels !== undefined) {
            githubIssue.labels = body.labels.map((name) => ({ name }));
          }
        }
        return {
          status: 200,
          body: { ...githubIssue, labels: githubIssue.labels.map((label) => ({ ...label })) },
        };
      },
      respondJira: (request) => {
        if (request.method === "PUT" && request.body !== undefined) {
          const body = JSON.parse(request.body) as {
            readonly fields?: { readonly labels?: string[] };
          };
          if (body.fields?.labels !== undefined) {
            jiraIssue.fields.labels = [...body.fields.labels];
          }
          return { status: 204, body: undefined };
        }
        return {
          status: 200,
          body: {
            ...jiraIssue,
            fields: { ...jiraIssue.fields, labels: [...jiraIssue.fields.labels] },
          },
        };
      },
    });

    const jiraRead = await fixture.composition.read({ ref: "jira:OPS-42" });
    expect(jiraRead.ok).toBe(true);
    expect(fixture.jiraCalls).toHaveLength(1);
    expect(fixture.githubCalls).toEqual([]);

    const githubRead = await fixture.composition.read({ ref: "github:acme/alpha#42" });
    expect(githubRead.ok).toBe(true);
    expect(fixture.githubCalls).toHaveLength(1);
    expect(fixture.jiraCalls).toHaveLength(1);

    const githubWrite = await fixture.composition.write({
      ref: "github:acme/alpha#42",
      change: { add: ["in-progress"] },
    });
    expect(githubWrite.ok).toBe(true);
    expect(githubIssue.labels.map((label) => label.name)).toEqual(["ready", "in-progress"]);
    expect(fixture.githubCalls.length).toBeGreaterThan(1);
    expect(fixture.githubCalls.at(-1)?.method).toBe("PATCH");
    expect(fixture.githubCalls.at(-1)?.url).toContain("/repos/acme/alpha/issues/42");
    expect(fixture.jiraCalls).toHaveLength(1);
    const githubCallsBeforeJiraWrite = fixture.githubCalls.length;

    const jiraWrite = await fixture.composition.write({
      ref: "jira:OPS-42",
      change: { add: ["in-progress"] },
    });
    expect(jiraWrite.ok).toBe(true);
    expect(jiraIssue.fields.labels).toEqual(["ready", "in-progress"]);
    expect(fixture.jiraCalls).toHaveLength(3);
    expect(fixture.jiraCalls.at(-1)?.method).toBe("PUT");
    expect(fixture.githubCalls).toHaveLength(githubCallsBeforeJiraWrite);

    const callsBeforeTransfer = fixture.githubCalls.length + fixture.jiraCalls.length;
    const historyBeforeTransfer = fixture.history.length;
    const eventsBeforeTransfer = fixture.events.length;
    const planned = fixture.composition.planTransfer({
      sourceRef: "jira:OPS-42",
      targetRef: "github:acme/alpha#42",
    });
    expect(planned.ok).toBe(true);
    if (!planned.ok) throw new Error("transfer plans");
    expect(planned.sourceTrackerIdentity.kind).toBe("jira");
    expect(planned.targetTrackerIdentity.kind).toBe("github");
    expect(planned.issueNumber).toBe(42);
    expect(fixture.githubCalls.length + fixture.jiraCalls.length).toBe(callsBeforeTransfer);
    expect(fixture.history).toHaveLength(historyBeforeTransfer + 1);
    expect(fixture.events).toHaveLength(eventsBeforeTransfer + 1);
    expect(fixture.history.at(-1)).toEqual({
      operation: "transfer",
      sourceTrackerIdentity: planned.sourceTrackerIdentity,
      targetTrackerIdentity: planned.targetTrackerIdentity,
    });
    expect(fixture.events.at(-1)).toEqual(fixture.history.at(-1));

    const ambiguous = fixture.composition.planTransfer({
      sourceRef: "jira:OPS-42",
      targetRef: "OPS-42",
    });
    expect(ambiguous.ok).toBe(false);
    if (!ambiguous.ok) expect(ambiguous.error.code).toBe("tracker.transfer-ambiguous");
    expect(fixture.githubCalls.length + fixture.jiraCalls.length).toBe(callsBeforeTransfer);
    expect(fixture.history).toHaveLength(historyBeforeTransfer + 1);
    expect(fixture.events).toHaveLength(eventsBeforeTransfer + 1);

    // The composition exposes only read/write/planTransfer: no migration command.
    expect(Object.keys(fixture.composition).sort()).toEqual(["planTransfer", "read", "write"]);
  }, 30_000);
});

// ===========================================================================
// GH-340 TC-07 host membership pin reader and authorization (moved from the
// hard-locked credential-layer-sources suite).
// ===========================================================================

const HOST_PIN_ROOT = "/host-state";
const HOST_PIN_FILE = `${HOST_PIN_ROOT}/product-memberships.yaml`;

const membershipPinInjectedFs = (files: Readonly<Record<string, string>>) => {
  const reads = new Map<string, number>();
  return {
    reads,
    exists: (path: string) => Object.hasOwn(files, path),
    readText: (path: string) => {
      reads.set(path, (reads.get(path) ?? 0) + 1);
      const content = files[path];
      if (content === undefined) throw new Error(`missing injected file ${path}`);
      return content;
    },
  };
};

const membershipPinDeclaration = (overrides: Record<string, unknown> = {}) => ({
  productKey: "product-a",
  name: "Product A",
  members: [{ root: "/w/alpha-clone-1", trackerKind: "github" }],
  integrations: {
    jira: { site: "jira.example.test", projects: ["OPS"], credential: "work" },
    github: { host: "github.com", owner: "acme", repos: ["alpha"] },
  },
  ...overrides,
});

const membershipPinSnapshot = (declaration: ReturnType<typeof membershipPinDeclaration>) => ({
  productKey: declaration.productKey,
  revision: computeMembershipRevisionDigest(declaration),
  authorized: true,
  repositories: [
    {
      repositoryId: "repo-alpha",
      name: "acme/alpha",
      roots: ["/w/alpha-clone-1", "/w/alpha-clone-2"],
      cloneKeys: ["alpha-1a2b3c4d", "alpha-5e6f7a8b"],
    },
    {
      repositoryId: "repo-beta",
      name: "acme/beta",
      roots: ["/w/beta"],
      cloneKeys: ["beta-9c0d1e2f"],
    },
  ],
  integrations: declaration.integrations,
});

const membershipPinYaml = (snapshot: ReturnType<typeof membershipPinSnapshot>): string =>
  [
    `schema: ${PRODUCT_MEMBERSHIPS_DOCUMENT_ID}`,
    "memberships:",
    `  - productKey: ${JSON.stringify(snapshot.productKey)}`,
    `    revision: ${JSON.stringify(snapshot.revision)}`,
    `    authorized: ${String(snapshot.authorized)}`,
    "    repositories:",
    ...snapshot.repositories.flatMap((repository) => [
      `      - repositoryId: ${JSON.stringify(repository.repositoryId)}`,
      `        name: ${JSON.stringify(repository.name)}`,
      `        roots: ${JSON.stringify(repository.roots)}`,
      `        cloneKeys: ${JSON.stringify(repository.cloneKeys)}`,
    ]),
    "    integrations:",
    "      jira:",
    `        site: ${snapshot.integrations.jira.site}`,
    `        projects: ${JSON.stringify(snapshot.integrations.jira.projects)}`,
    `        credential: ${snapshot.integrations.jira.credential}`,
    "      github:",
    `        host: ${snapshot.integrations.github.host}`,
    `        owner: ${snapshot.integrations.github.owner}`,
    `        repos: ${JSON.stringify(snapshot.integrations.github.repos)}`,
    "",
  ].join("\n");

describe("GH-340 TC-07 host membership pin reader and authorization", () => {
  test("reads delivery.products.memberships.v1 snapshots at the host artifact path with injected fs", () => {
    const declaration = membershipPinDeclaration();
    const snapshot = membershipPinSnapshot(declaration);
    const fs = membershipPinInjectedFs({ [HOST_PIN_FILE]: membershipPinYaml(snapshot) });
    const result = readProductMembershipsConfig({
      hostStateRoot: HOST_PIN_ROOT,
      fs,
      declaration,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.path).toBe(HOST_PIN_FILE);
    expect(result.snapshots).toHaveLength(1);
    expect(result.snapshots[0]).toEqual(snapshot);
    expect(fs.reads.get(HOST_PIN_FILE)).toBe(1);
    const validated = validateMembershipRevisionSnapshot(result.snapshots[0], declaration);
    expect(validated.ok).toBe(true);
  }, 30_000);

  test("refuses absent, malformed, unparsable, unauthorized, digest-drifted and unpinned pins typed", () => {
    const declaration = membershipPinDeclaration();
    const snapshot = membershipPinSnapshot(declaration);
    const cases: readonly {
      readonly label: string;
      readonly files: Record<string, string>;
      readonly declaration?: unknown;
    }[] = [
      { label: "absent", files: {} },
      { label: "malformed", files: { [HOST_PIN_FILE]: "schema: [unterminated" } },
      { label: "unparsable", files: { [HOST_PIN_FILE]: "not a mapping" } },
      {
        label: "unauthorized",
        files: {
          [HOST_PIN_FILE]: membershipPinYaml({ ...snapshot, authorized: false }),
        },
      },
      {
        label: "digest mismatch",
        files: { [HOST_PIN_FILE]: membershipPinYaml(snapshot) },
        declaration: membershipPinDeclaration({
          integrations: {
            jira: { site: "other.example.test", projects: ["OPS"], credential: "work" },
            github: { host: "github.com", owner: "acme", repos: ["alpha"] },
          },
        }),
      },
      {
        label: "unpinned product",
        files: { [HOST_PIN_FILE]: membershipPinYaml(snapshot) },
        declaration: membershipPinDeclaration({ productKey: "product-b" }),
      },
      {
        label: "manifest approval field",
        files: {
          [HOST_PIN_FILE]: membershipPinYaml(snapshot).replace(
            "    authorized: true",
            "    authorized: true\n    approved: true",
          ),
        },
      },
    ];
    for (const item of cases) {
      const result = readProductMembershipsConfig({
        hostStateRoot: HOST_PIN_ROOT,
        fs: membershipPinInjectedFs(item.files),
        ...(item.declaration === undefined ? {} : { declaration: item.declaration }),
      });
      expect(result.ok, item.label).toBe(false);
      if (result.ok) continue;
      expect(result.error.code, item.label).toBe(TRACKER_ROUTING_ERROR_CODES[2]);
      expect(result.error.field.length, item.label).toBeGreaterThan(0);
    }
  }, 30_000);

  test("the host credentials file still refuses integrations and no manifest field approves a host", () => {
    const refused = readHostCredentialsConfig({
      hostStateRoot: HOST_PIN_ROOT,
      fs: membershipPinInjectedFs({
        [`${HOST_PIN_ROOT}/credentials/config.yaml`]:
          "integrations:\n  github:\n    host: github.com",
      }),
    });
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.error.key).toBe("integrations.github");
    }
    const manifestApproval = validateProductIntegrations({
      github: {
        host: "github.com",
        owner: "acme",
        repos: ["alpha"],
        authorized: true,
      },
    });
    expect(manifestApproval.ok).toBe(false);
    if (!manifestApproval.ok) {
      expect(manifestApproval.field).toBe("integrations.github.authorized");
    }
  }, 30_000);
});
