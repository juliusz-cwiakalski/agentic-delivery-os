import { describe, expect, test } from "bun:test";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import {
  catalogPaths,
  evidencePathViolations,
  FAST_TIER_STEP_IDS,
  GATE_CHAIN_STEP_IDS,
  GATE_SET_FAST,
  GATE_SET_FULL,
  GATE_STEP_TABLE,
  gateTierPlan,
  generateConfigSchema,
  PRODUCTION_CATALOG,
  resolveConfig,
  resolveVerifyEvidencePaths,
  resolveVerifyTiers,
} from "@delivery-os/core";
import { fileFacts } from "../fixtures/config/facts";

describe("TC-CONFIG-023 pure root API and unchanged composition declaration", () => {
  test("root exports the one production resolver and canonical schema without a public config subpath", () => {
    expect(typeof resolveConfig).toBe("function");
    expect(typeof generateConfigSchema).toBe("function");
    expect(Object.keys(PRODUCTION_CATALOG)).toEqual([
      "provider",
      "commit",
      "merge",
      "landing",
      "harness",
      // GH-394 DM-5: the declarable tracker credential reference.
      "github",
      // GH-336 DEC-01: the Jira credential reference and per-prefix workflow map.
      "jira",
      "verify",
      // GH-435 DM-6: the command policy's per-repository allowlist.
      "commandPolicy",
      "metrics",
      // GH-521 PH-03: the declarative message template override layers.
      "message",
      // GH-437 DEC-01: the per-repository surface map.
      "surfaceMap",
      // GH-439 DEC-01: the per-repository path lock-class table.
      "lockClasses",
      "lane",
      "queue",
      "daemon",
      "coordinator",
      "poll",
      // GH-546: the archive tag config branch before compaction.
      "archive",
      "compaction",
      "resources",
      // GH-396: the additive host-only credential layer branches.
      "credentials",
      "bindings",
      "integrations",
    ]);
    expect(PRODUCTION_CATALOG.provider.type).toBe("object");
    expect(PRODUCTION_CATALOG.commit.type).toBe("object");
    const manifest = JSON.parse(
      readFileSync(join(process.cwd(), "packages/core/package.json"), "utf8"),
    ) as { exports: Record<string, unknown> };
    expect(Object.keys(manifest.exports)).not.toContain("./config");
    const root = readFileSync(join(process.cwd(), "packages/core/src/index.ts"), "utf8");
    expect(root).toContain("export declare function createRuntime");
  });

  test("repeated pure resolution neither reads environment nor alters injected facts", () => {
    const environment = Object.freeze({ SOME_HOST_VALUE: "not a config input" });
    const options = Object.freeze({ environment });
    const first = resolveConfig(options);
    for (let i = 0; i < 20; i++) expect(resolveConfig(options)).toEqual(first);
    expect(environment).toEqual({ SOME_HOST_VALUE: "not a config input" });
  });
});

const GITHUB_SOURCE = "packages/adapters/src/github";
const FORBIDDEN_CONFIG_SURFACES = [
  "process.env",
  "github.workflow",
  "PRODUCTION_CATALOG",
  "ConfigErrorCode",
  "settingsType",
];

const listSourceFiles = (relative: string): string[] => {
  const entries = readdirSync(join(process.cwd(), relative), { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const next = `${relative}/${entry.name}`;
    if (entry.isDirectory()) files.push(...listSourceFiles(next));
    else if (entry.name.endsWith(".ts")) files.push(next);
  }
  return files;
};

/** The construction-data scan: also used against a mutated temp copy. */
export const githubConfigSurfaceFailures = (root: string): string[] => {
  const failures: string[] = [];
  const directory = join(root, GITHUB_SOURCE);
  const walk = (relative: string): string[] => {
    const entries = readdirSync(join(root, relative), { withFileTypes: true });
    const files: string[] = [];
    for (const entry of entries) {
      const next = `${relative}/${entry.name}`;
      if (entry.isDirectory()) files.push(...walk(next));
      else if (entry.name.endsWith(".ts")) files.push(next);
    }
    return files;
  };
  for (const relative of walk(GITHUB_SOURCE)) {
    const text = readFileSync(join(root, relative), "utf8");
    for (const forbidden of FORBIDDEN_CONFIG_SURFACES) {
      if (text.includes(forbidden)) {
        failures.push(`${relative}: forbidden configuration surface ${forbidden}`);
      }
    }
  }
  if (!existsSync(directory)) failures.push(`${GITHUB_SOURCE}: directory is missing`);
  return failures;
};

describe("TC-BACKLOG-009 no configuration surface is added for the mapping or the transport", () => {
  test("the config contract's declared key inventory is unchanged", () => {
    expect(Object.keys(PRODUCTION_CATALOG)).toEqual([
      "provider",
      "commit",
      "merge",
      "landing",
      "harness",
      // GH-394 DM-5: the declarable tracker credential reference. The branch
      // carries the credential source key only — no adapter surface.
      "github",
      // GH-336 DEC-01: the Jira credential reference and per-prefix workflow map.
      "jira",
      "verify",
      // GH-435 DM-6: the command policy's per-repository allowlist.
      "commandPolicy",
      "metrics",
      // GH-521 PH-03: the declarative message template override layers.
      "message",
      // GH-437 DEC-01: the per-repository surface map.
      "surfaceMap",
      // GH-439 DEC-01: the per-repository path lock-class table.
      "lockClasses",
      "lane",
      "queue",
      "daemon",
      "coordinator",
      "poll",
      // GH-546: the archive tag config branch before compaction.
      "archive",
      "compaction",
      "resources",
      // GH-396: the additive host-only credential layer branches.
      "credentials",
      "bindings",
      "integrations",
    ]);
    expect(Object.keys(PRODUCTION_CATALOG).filter((key) => /adapter/iu.test(key))).toEqual([]);
  });

  test("the GitHub subpath carries the map and the policy as construction data only", () => {
    expect(githubConfigSurfaceFailures(process.cwd())).toEqual([]);
    const client = readFileSync(join(process.cwd(), `${GITHUB_SOURCE}/client.ts`), "utf8");
    expect(client).toContain("readonly workflowMap?: WorkflowMap");
    expect(listSourceFiles(GITHUB_SOURCE).some((file) => file.endsWith("workflow-map.ts"))).toBe(
      true,
    );
  });

  test("a github-named configuration node fails the scan naming the file", () => {
    mkdirSync(join(process.cwd(), "tmp", "tmpdir"), { recursive: true });
    const root = mkdtempSync(join(process.cwd(), "tmp", "tmpdir", "github-config-"));
    try {
      cpSync(join(process.cwd(), GITHUB_SOURCE), join(root, GITHUB_SOURCE), { recursive: true });
      writeFileSync(
        join(root, GITHUB_SOURCE, "config.ts"),
        'export const anyConfig = { "github.workflow": "mapped" };\n',
      );
      const failures = githubConfigSurfaceFailures(root);
      expect(failures.some((message) => message.includes("github.workflow"))).toBe(true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

const TIERS = {
  fast: [
    "lint",
    "format:check",
    "typecheck",
    "test-structure",
    "check:boundaries",
    "prompt-conformance",
    "help-guide-coverage",
    "contract-schema-examples",
    "exports-parity",
    "check:namespace-tree",
  ],
  full: [
    "lint",
    "format:check",
    "typecheck",
    "changeset-precheck",
    "test",
    "check:boundaries",
    "allowlist-tripwire",
    "check:memory",
    "check:forbidden-literals",
    "new-code-naming",
    "check:vocabulary-prose",
    "check:namespace-tree",
    "id-prefix-register",
    "harness-seat-binding",
    "prompt-conformance",
    "v1-frontmatter",
    "help-guide-coverage",
    "contract-schema-examples",
    "surface-map",
    "retired-phase-callers",
    "exports-parity",
  ],
} as const;

const EVIDENCE_TREE = new Set(["doc/archive/"]);

const evidenceContext = {
  isCommittedDirectory: (prefix: string): boolean => EVIDENCE_TREE.has(prefix),
};

describe("TC-02 the typed tiers and evidence-path declarations refuse every illegal value", () => {
  test("the catalog declares the two keys beside suite-map", () => {
    const fields = PRODUCTION_CATALOG.verify.fields ?? {};
    expect(Object.keys(fields)).toContain("tiers");
    expect(Object.keys(fields)).toContain("evidence-paths");
    expect(fields.tiers?.type).toBe("object");
    expect(fields["evidence-paths"]?.type).toBe("array");
  });

  test("the declared tiers resolve and an absent branch keeps the delivered behaviour", () => {
    const read = resolveVerifyTiers(TIERS);
    expect(read.ok).toBe(true);
    if (read.ok) {
      expect(read.declared).toBe(true);
      if (read.declared) expect(read.value).toEqual({ fast: TIERS.fast, full: TIERS.full });
    }
    expect(resolveVerifyTiers(undefined)).toEqual({ ok: true, declared: false });
  });

  test("an unknown step, a duplicate, an incomplete full tier, a membership breach and a fast omission are refused config.value.invalid", () => {
    const cases: readonly unknown[] = [
      { fast: [...TIERS.fast], full: [...TIERS.full, "not-a-step"] },
      { fast: ["lint", "lint"], full: TIERS.full },
      { fast: TIERS.fast, full: TIERS.full.slice(0, -1) },
      { fast: [...TIERS.fast, "surface-map"], full: TIERS.full },
      { fast: TIERS.fast.slice(0, -1), full: TIERS.full },
      { fast: TIERS.fast, full: [...TIERS.full].reverse() },
    ];
    for (const candidate of cases) {
      const read = resolveVerifyTiers(candidate);
      expect(read.ok).toBe(false);
      if (!read.ok) expect(read.code).toBe("config.value.invalid");
    }
  });

  test("the full tier is exactly the twenty-one-step chain and the fast tier is its subset or declared refinement", () => {
    expect(GATE_CHAIN_STEP_IDS.length).toBe(21);
    expect(FAST_TIER_STEP_IDS.length).toBe(10);
    const fullPlan = gateTierPlan(TIERS, "full");
    expect(fullPlan.ok).toBe(true);
    if (fullPlan.ok) {
      expect(fullPlan.plan.map((step) => step.identifier)).toEqual([...GATE_CHAIN_STEP_IDS]);
      for (const step of fullPlan.plan)
        expect(step.argv).toEqual(GATE_STEP_TABLE[step.identifier].argv);
    }
    const fastPlan = gateTierPlan(TIERS, "fast");
    expect(fastPlan.ok).toBe(true);
    if (fastPlan.ok) {
      expect(fastPlan.plan.map((step) => step.identifier)).toEqual([...TIERS.fast]);
      expect(fastPlan.plan.map((step) => step.identifier)).toContain("test-structure");
      for (const step of fastPlan.plan) {
        expect(step.argv).toEqual(GATE_STEP_TABLE[step.identifier].argv);
        const refines = GATE_STEP_TABLE[step.identifier].refines ?? step.identifier;
        expect(GATE_CHAIN_STEP_IDS).toContain(refines);
      }
    }
    expect(GATE_STEP_TABLE["test-structure"].refines).toBe("test");
  });

  test("the two tiers record under their declared gate set identities", () => {
    expect(GATE_SET_FULL).toBe("delivery.merge.gates.v1");
    expect(GATE_SET_FAST).toBe("delivery.gate.fast.v1");
    expect(GATE_SET_FAST).not.toBe(GATE_SET_FULL);
  });

  test("a legal evidence prefix is accepted and an absent or empty declaration adds nothing", () => {
    expect(resolveVerifyEvidencePaths(undefined, evidenceContext)).toEqual({
      ok: true,
      declared: false,
    });
    expect(resolveVerifyEvidencePaths([], evidenceContext)).toEqual({
      ok: true,
      declared: true,
      value: [],
    });
    expect(resolveVerifyEvidencePaths(["doc/archive/"], evidenceContext)).toEqual({
      ok: true,
      declared: true,
      value: ["doc/archive/"],
    });
  });

  test("an empty, absolute, single-segment, unterminated, whole-tree or non-existent prefix is refused config.value.invalid", () => {
    const illegal = ["", "/", ".", "./", "doc", "doc/archive", "/doc/archive/", "doc/nowhere/"];
    for (const entry of illegal) {
      const read = resolveVerifyEvidencePaths([entry], evidenceContext);
      expect(read.ok).toBe(false);
      if (!read.ok) expect(read.code).toBe("config.value.invalid");
    }
    expect(evidencePathViolations("doc/archive").length).toBeGreaterThan(0);
  });

  test("a prefix a declared step reads and a product prefix are refused config.value.invalid", () => {
    for (const entry of ["packages/core/", ".opencode/", "doc/changes/", "tests/structure/"]) {
      const read = resolveVerifyEvidencePaths([entry], {
        isCommittedDirectory: () => true,
      });
      expect(read.ok).toBe(false);
      if (!read.ok) expect(read.code).toBe("config.value.invalid");
    }
    expect(evidencePathViolations("doc/changes/").length).toBeGreaterThan(0);
  });
});

describe("GH-546 archive config branch contract", () => {
  test("the archive branch declares boolean enabled and sign keys and sits before compaction", () => {
    const keys = Object.keys(PRODUCTION_CATALOG);
    expect(keys.indexOf("archive")).toBeGreaterThan(-1);
    expect(keys.indexOf("archive")).toBeLessThan(keys.indexOf("compaction"));
    expect(keys.indexOf("compaction")).toBeLessThan(keys.indexOf("resources"));
    expect(keys.indexOf("resources")).toBeLessThan(keys.indexOf("credentials"));
    expect(Object.keys(PRODUCTION_CATALOG).slice(-4)).toEqual([
      "resources",
      "credentials",
      "bindings",
      "integrations",
    ]);
    const branch = PRODUCTION_CATALOG.archive;
    expect(branch.type).toBe("object");
    if (branch.type !== "object") return;
    expect(Object.keys(branch.fields)).toEqual(["enabled", "sign"]);
    expect(branch.fields.enabled?.type).toBe("boolean");
    expect(branch.fields.sign?.type).toBe("boolean");
    const resolved = resolveConfig();
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(resolved.value.values.archive).toEqual({ enabled: true, sign: false });
  });
});

describe("GH-568 PH-02-S00 characterization: delivered merge configuration branch", () => {
  test("the pre-change merge branch carries gate-freshness with its 1800s default and shipped gates and deploy-expectations nodes", () => {
    const merge = PRODUCTION_CATALOG.merge;
    expect(merge.type).toBe("object");
    if (merge.type !== "object") return;
    const keys = Object.keys(merge.fields as Record<string, unknown>);
    expect(keys).toEqual(
      expect.arrayContaining(["gate-freshness", "gates", "deploy-expectations"]),
    );
    const resolved = resolveConfig();
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    const values = resolved.value.values.merge as Record<string, unknown>;
    expect(values["gate-freshness"]).toBe(1800);
    expect(values.gates).toBeUndefined();
    expect(values["deploy-expectations"]).toBeUndefined();
    // GH-568 PH-02-S01: the delivered keys stay unchanged before the additive
    // held-landing budget key, which defaults to 1800 seconds.
    expect(values["held-landing-budget"]).toBe(1800);
  });
});

describe("GH-565 PH-02 characterization: landing.engine-owned configuration baseline", () => {
  test("landing.engine-owned is a typed boolean defaulting false, invalid values refuse config.value.invalid and the key count is 169", () => {
    expect(catalogPaths(PRODUCTION_CATALOG).length).toBe(169);
    expect(Object.keys(PRODUCTION_CATALOG)).toContain("landing");
    const landing = PRODUCTION_CATALOG.landing;
    expect(landing.type).toBe("object");
    if (landing.type !== "object") return;
    expect(Object.keys(landing.fields)).toEqual(["engine-owned"]);
    expect(landing.fields["engine-owned"]?.type).toBe("boolean");

    const resolved = resolveConfig();
    expect(resolved.ok).toBe(true);
    if (resolved.ok) {
      expect((resolved.value.values.landing as Record<string, unknown>)["engine-owned"]).toBe(
        false,
      );
      expect(resolved.value.origins["landing.engine-owned"]).toMatchObject({ layer: "defaults" });
    }
    for (const value of [true, false] as const) {
      const read = resolveConfig({
        sources: [fileFacts("system", { landing: { "engine-owned": value } }, 3)],
      });
      expect(read.ok).toBe(true);
      if (read.ok) {
        expect((read.value.values.landing as Record<string, unknown>)["engine-owned"]).toBe(value);
      }
    }
    for (const invalid of ["true", 1, null]) {
      const refused = resolveConfig({
        sources: [fileFacts("system", { landing: { "engine-owned": invalid } }, 3)],
      });
      expect(refused.ok, String(invalid)).toBe(false);
      if (!refused.ok) {
        expect(refused.error.code).toBe("config.value.invalid");
        expect(refused.error).not.toHaveProperty("key");
      }
    }
  });
});
