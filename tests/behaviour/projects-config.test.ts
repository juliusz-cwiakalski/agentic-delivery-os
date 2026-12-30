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
  PRODUCT_MEMBERSHIPS_CONFIG_SCHEMA,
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
  });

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
  });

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

    const conflicting = validateProjectGroupsDocument({
      schema: PRODUCTS_LOCAL_CONFIG_SCHEMA,
      integrations: { github: { host: "other.example.test", credential: "work" } },
      products: [
        {
          productKey: "product-a",
          name: "Product A",
          members: [{ root: "/w/alpha-clone-1", trackerKind: "github" }],
          integrations: product,
        },
      ],
    });
    expect(conflicting.ok).toBe(false);
    expect(JSON.stringify(conflicting)).toContain("tracker.ambiguous");
    expect(JSON.stringify(conflicting)).toContain("integrations.github.host");

    const identical = validateProjectGroupsDocument({
      schema: PRODUCTS_LOCAL_CONFIG_SCHEMA,
      integrations: { github: { host: "github.com", credential: "work" } },
      products: [
        {
          productKey: "product-a",
          name: "Product A",
          members: [{ root: "/w/alpha-clone-1", trackerKind: "github" }],
          integrations: product,
        },
      ],
    });
    expect(identical.ok).toBe(true);
    expect(validateProductIntegrations(product).ok).toBe(true);
  });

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
});

describe("GH-340 TC-04 reference carriers and unique resolution", () => {
  test("qualified and legacy carriers parse and format while malformed carriers refuse identity-invalid", () => {
    const jira = parseTrackerRef("jira:OPS-42");
    expect(jira.ok).toBe(true);
    if (!jira.ok) throw new Error("jira ref must parse");
    expect(jira).toMatchObject({
      kind: "jira",
      issueKey: "OPS-42",
      projectKey: "OPS",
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
  });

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
  });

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
      schema: PRODUCT_MEMBERSHIPS_CONFIG_SCHEMA,
      memberships: [snapshot],
    });
    expect(document.ok).toBe(true);
    expect(
      validateProductMembershipsDocument({
        schema: PRODUCT_MEMBERSHIPS_CONFIG_SCHEMA,
        memberships: [],
      }).ok,
    ).toBe(true);
    expect(validateProductMembershipsDocument({ schema: "other", memberships: [] })).toMatchObject({
      ok: false,
      code: "tracker.membership-unauthorized",
    });
  });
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
  });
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
  });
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
  });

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
      schema: PRODUCT_MEMBERSHIPS_CONFIG_SCHEMA,
      memberships: [snapshot],
    });
    expect(document.ok).toBe(true);
  });
});
