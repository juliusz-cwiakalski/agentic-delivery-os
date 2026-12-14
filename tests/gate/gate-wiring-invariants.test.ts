/**
 * TC-GWIRE-001..005, TC-GHYG-001, and the source/import scans owned by phase 4
 * (TC-RENDER-005's source scan, TC-RENDER-006's import scan).
 *
 * Every case reads the current tree read-only: the root manifest, the lockfile,
 * the CI workflow, the tool source, the four re-pinned suites, `.gitignore`, and
 * `bunfig.toml`. No case asserts a diff against a moving base.
 */
import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import {
  FAST_TIER_STEP_IDS,
  GATE_CHAIN_STEP_IDS,
  GATE_STEP_TABLE,
} from "../../packages/core/src/contracts/index";
import { gateTierPlan, resolveVerifyTiers } from "../../packages/core/src/domain/index";
import {
  ALTERNATE_AGGREGATES,
  NAMED_CHECKS,
  validate as validateScriptSurface,
} from "../../scripts/checks/script-surface";
import {
  DATA_FILE_RELATIVE,
  declareAffected,
  renderTable,
  TIMING_FLAGS,
  TIMING_PATH_RELATIVE,
} from "../../scripts/gate/battery-durations";

const ROOT = process.cwd();
const TOOL_PATH = "scripts/gate/battery-durations.ts";
const TOOL_INVOCATION = "bun run scripts/gate/battery-durations.ts run";
const AFFECTED_DECLARATION = "bun run scripts/gate/battery-durations.ts affected";
const AFFECTED_RUN = "bun run scripts/gate/battery-durations.ts run-affected";
const CI = ".github/workflows/ci.yml";

const read = (relativePath: string): string => readFileSync(join(ROOT, relativePath), "utf8");

type Manifest = {
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
};

const manifest = (): Manifest => JSON.parse(read("package.json")) as Manifest;
const scripts = (): Record<string, string> => manifest().scripts ?? {};

const DELIVERED_DEV_DEPENDENCIES: readonly string[] = [
  "@arethetypeswrong/cli",
  "@biomejs/biome",
  "@changesets/cli",
  "@commitlint/cli",
  "@commitlint/config-conventional",
  "@commitlint/lint",
  "@commitlint/load",
  "@delivery-os/adapters",
  "@delivery-os/cli",
  "@delivery-os/core",
  "@delivery-os/mcp",
  "@delivery-os/opencode",
  "@delivery-os/testkit",
  "@types/bun",
  "dependency-cruiser",
  "husky",
  "publint",
  "typescript",
  "yaml",
];

const DELIVERED_IMPORTERS: readonly string[] = [
  ".",
  "packages/adapters",
  "packages/cli",
  "packages/core",
  "packages/mcp",
  "packages/opencode",
  "packages/testkit",
];

const BYPASS_TOKENS: readonly string[] = ["|| true", "--passWithNoTests", "--filter", "--bail"];

const sorted = (values: readonly string[]): string[] =>
  [...values].sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));

const sourceOfTool = (): string => read(TOOL_PATH);

const importSpecifiers = (source: string): string[] =>
  [...source.matchAll(/(?:from|import)\s+"([^"]+)"/g)].map((match) => match[1] ?? "");

describe("TC-GWIRE-001 scripts.test invokes the tool over the whole tree", () => {
  test("the test script is the tool invocation with no bypass and no narrowed path", () => {
    const testScript = scripts().test;
    expect(testScript).toBe(TOOL_INVOCATION);
    expect(testScript?.length).toBeGreaterThan(0);
    expect(testScript).toContain(TOOL_PATH);
    for (const bypass of BYPASS_TOKENS) expect(testScript).not.toContain(bypass);
    expect(testScript).not.toContain("--no-verify");
    expect(testScript).not.toContain("tests/");
    expect(testScript).not.toContain("--changed");
  });

  test("pretest still builds and the script names no suite or aggregate", () => {
    expect(scripts().pretest).toBe("pnpm build");
    expect(scripts().test).not.toContain("pnpm check");
    expect(scripts().test).not.toContain("tests/");
    expect(sourceOfTool().length).toBeGreaterThan(0);
  });
});

describe("TC-GWIRE-002 the aggregate check keeps its pins and script-surface is green", () => {
  test("the aggregate keeps the literal pnpm test and the five named checks in order", () => {
    const aggregate = scripts().check ?? "";
    expect(aggregate.length).toBeGreaterThan(0);
    expect(aggregate).toContain("pnpm test");
    expect(aggregate).toContain("pnpm check:boundaries");
    const steps = aggregate.split(" && ");
    // The twenty-one-step aggregate is the repository's (GH-435 inserted the
    // contract-example check before exports-parity; GH-436 inserted the
    // retired-phase-callers check before exports-parity; GH-437 inserted the
    // surface-map check between the contract examples and the retired-phase
    // callers); the pre-check step sits between typecheck and the test step. The
    // first-five slice is superseded by an order assertion because the pre-check
    // step is not one of the five named checks and would break a positional
    // slice.
    expect(steps.length).toBe(21);
    const PRECHECK_STEP = "bun run scripts/checks/changeset-precheck.ts";
    expect(steps.filter((step) => step === PRECHECK_STEP)).toHaveLength(1);
    expect(steps.indexOf(PRECHECK_STEP)).toBeLessThan(steps.indexOf("pnpm test"));
    let cursor = -1;
    for (const name of NAMED_CHECKS) {
      const index = steps.findIndex((step, at) => at > cursor && step.includes(name));
      expect(index, name).toBeGreaterThan(cursor);
      cursor = index;
    }
    expect(aggregate).not.toContain("scripts/gate/");
  });

  test("script-surface validates and the aggregate pins hold", () => {
    expect(validateScriptSurface(ROOT)).toEqual([]);
    for (const alternate of ALTERNATE_AGGREGATES) expect(scripts()[alternate]).toBeUndefined();
    const ci = read(CI);
    expect(ci).toContain("pnpm check");
    expect(ci).toContain("bun test tests/structure");
  });

  test("the two affected entry points are additive", () => {
    expect(scripts()["test:affected"]).toBe(AFFECTED_DECLARATION);
    expect(scripts()["test:affected:run"]).toBe(AFFECTED_RUN);
    const aggregate = scripts().check ?? "";
    expect(aggregate).not.toContain("test:affected");
    expect(validateScriptSurface(ROOT)).toEqual([]);
  });

  test("the selective run builds first through an additive pretest hook", () => {
    expect(scripts()["pretest:affected:run"]).toBe("pnpm build");
    expect(scripts()["test:affected:run"]).toBe(AFFECTED_RUN);
    expect(scripts().pretest).toBe("pnpm build");
    expect(scripts().test).toBe(TOOL_INVOCATION);
    expect(scripts().check ?? "").not.toContain("pretest:affected:run");
    expect(validateScriptSurface(ROOT)).toEqual([]);
  });
});

/** The preserved property identifiers, each bound to the suite that asserts it. */
const REPIN_PROPERTIES: ReadonlyArray<{
  readonly id: string;
  readonly files: readonly string[];
  readonly markers: readonly string[];
}> = [
  {
    id: "test-script-is-tool-invocation",
    files: [
      "tests/checks/privacy-ci-wiring.test.ts",
      "tests/checks/parity-gate-wiring.test.ts",
      "tests/checks/milestone-gate.test.ts",
      "tests/checks/merge-suite-discovery.test.ts",
    ],
    markers: ["battery-durations.ts run"],
  },
  {
    id: "no-bypass-token",
    files: ["tests/checks/privacy-ci-wiring.test.ts"],
    markers: ['"--bail"', '"--passWithNoTests"', '"--filter"', '"|| true"'],
  },
  {
    id: "no-narrowed-path",
    files: ["tests/checks/privacy-ci-wiring.test.ts", "tests/checks/parity-gate-wiring.test.ts"],
    markers: ["--changed"],
  },
  {
    id: "discovery-root-dot",
    files: ["tests/checks/merge-suite-discovery.test.ts"],
    markers: ['root = "."'],
  },
  {
    id: "ci-runs-pnpm-test",
    files: [
      "tests/checks/merge-suite-discovery.test.ts",
      "tests/checks/parity-gate-wiring.test.ts",
    ],
    markers: ["pnpm test"],
  },
  {
    id: "no-suite-named-in-manifest",
    files: ["tests/checks/milestone-gate.test.ts"],
    markers: ['not.toContain("tests/checks")'],
  },
];

describe("TC-GWIRE-003 the four scripts.test pins are re-pinned with intent preserved", () => {
  test("each suite still asserts the test script and its preserved properties", () => {
    expect(REPIN_PROPERTIES.length).toBe(6);
    for (const property of REPIN_PROPERTIES) {
      for (const file of property.files) {
        const source = read(file);
        expect(
          source.includes("scripts.test") || source.includes("scripts?.test"),
          property.id,
        ).toBe(true);
        expect(source.includes("expect("), property.id).toBe(true);
        for (const marker of property.markers) {
          expect(source, `${property.id} in ${file}`).toContain(marker);
        }
      }
    }
  });

  test("the parity test name no longer claims the script is exactly `bun test`", () => {
    const source = read("tests/checks/parity-gate-wiring.test.ts");
    expect(source).not.toContain("and the script is exactly `bun test`");
    expect(source).toContain("the test step runs Bun's runner over the whole tree");
  });

  test("no fifth suite pins scripts.test to the bare runner", () => {
    const files = readdirSync(join(ROOT, "tests/checks")).filter((name) =>
      name.endsWith(".test.ts"),
    );
    expect(files.length).toBeGreaterThan(0);
    for (const name of files) {
      const source = read(`tests/checks/${name}`);
      const pinsBareRunner = source.includes("scripts.test") && source.includes('"bun test"');
      expect(pinsBareRunner, name).toBe(false);
    }
  });

  test("the current tree carries the tool invocation, the discovery root, and CI pnpm test", () => {
    expect(scripts().test).toBe(TOOL_INVOCATION);
    expect(read("bunfig.toml")).toContain('root = "."');
    expect(read(CI)).toContain("pnpm test");
    for (const token of BYPASS_TOKENS) {
      expect(scripts().test).not.toContain(token);
      expect(scripts().check).not.toContain(token);
      for (const file of REPIN_PROPERTIES.find((entry) => entry.id === "no-bypass-token")?.files ??
        []) {
        expect(read(file), file).not.toContain(`scripts.test).toContain("${token}")`);
      }
    }
  });
});

describe("TC-GWIRE-004 the new entry points are additive and name no suite", () => {
  test("both entries invoke the right subcommand, name no suite, and add no aggregate", () => {
    expect(scripts()["test:affected"]).toContain("affected");
    expect(scripts()["test:affected:run"]).toContain("run-affected");
    for (const name of ["test:affected", "test:affected:run"]) {
      const value = scripts()[name] ?? "";
      expect(value.length).toBeGreaterThan(0);
      expect(value).not.toContain("tests/");
      for (const bypass of BYPASS_TOKENS) expect(value).not.toContain(bypass);
      expect(scripts().check).not.toContain(name);
    }
    const serialized = JSON.stringify(scripts());
    expect(serialized).not.toContain("milestone");
    expect(serialized).not.toContain(".github/workflows/");
  });
});

describe("TC-GWIRE-005 no new dependency and `yaml` is the one non-builtin import", () => {
  test("root dependencies and the lockfile importer set are unchanged", () => {
    expect(sorted(Object.keys(manifest().devDependencies ?? {}))).toEqual(
      sorted(DELIVERED_DEV_DEPENDENCIES),
    );
    expect(manifest().dependencies).toBeUndefined();
    const lock = parseYaml(read("pnpm-lock.yaml")) as {
      importers?: Record<string, { devDependencies?: Record<string, unknown> }>;
    };
    const importers = lock.importers ?? {};
    expect(sorted(Object.keys(importers))).toEqual(sorted(DELIVERED_IMPORTERS));
    expect(sorted(Object.keys(importers["."]?.devDependencies ?? {}))).toEqual(
      sorted(DELIVERED_DEV_DEPENDENCIES),
    );
    expect(manifest().devDependencies?.yaml).toBe("2.9.1");
  });

  test("the tool imports only node builtins and the existing `yaml`", () => {
    const specifiers = importSpecifiers(sourceOfTool());
    expect(specifiers.length).toBeGreaterThan(0);
    const nonBuiltin = specifiers.filter((specifier) => !specifier.startsWith("node:"));
    expect(sorted(nonBuiltin)).toEqual(["yaml"]);
    for (const forbidden of ["junit", "xml", "fast-xml", "xml2js", "jest", "vitest"]) {
      expect(
        specifiers.some((specifier) => specifier.toLowerCase().includes(forbidden)),
        forbidden,
      ).toBe(false);
    }
  });

  test("the timing document is JSON and the map is YAML; no hand-rolled second parser", () => {
    const source = sourceOfTool();
    expect(source).toContain("JSON.parse(");
    expect(source).toContain('from "yaml"');
    expect(source).toContain("parseYaml(source.text)");
    expect(importSpecifiers(source).filter((specifier) => specifier === "yaml").length).toBe(1);
    expect(source).not.toContain("node:readline");
  });
});

describe("TC-RENDER-005 source scan: no clock, no locale, no Intl", () => {
  test("the tool source carries no time or locale formatting", () => {
    const source = sourceOfTool();
    expect(source).not.toContain("Date.now");
    expect(source).not.toContain("new Date(");
    expect(source).not.toContain("toLocaleString");
    expect(source).not.toContain("Intl.");
  });
});

describe("TC-RENDER-006 import scan: no process surface in the renderer path", () => {
  test("the tool imports no network, credential, or alternate-runner surface", () => {
    const specifiers = importSpecifiers(sourceOfTool());
    for (const forbidden of ["node:http", "node:https", "node:net", "node:tls"]) {
      expect(specifiers).not.toContain(forbidden);
    }
    expect(sourceOfTool()).not.toContain("fetch(");
    expect(specifiers).toContain("node:child_process");
  });
});

describe("TC-GHYG-001 the scratch file is ignored and every emitted byte is relative", () => {
  test("the scratch path is git-ignored, untracked, and excluded from discovery", () => {
    const ignored = spawnSync("git", ["check-ignore", "-q", TIMING_PATH_RELATIVE], { cwd: ROOT });
    expect(ignored.status).toBe(0);
    const tracked = spawnSync("git", ["ls-files", "tmp/"], { cwd: ROOT, encoding: "utf8" });
    expect(tracked.status).toBe(0);
    expect((tracked.stdout ?? "").trim()).toBe("");
    const bunfig = read("bunfig.toml");
    expect(bunfig).toContain('"tmp/**"');
    expect(TIMING_FLAGS.length).toBe(2);
  });

  test("the rendered table and a declaration output carry no absolute path or secret shape", () => {
    const rendered = renderTable({
      timing: { version: 1, files: { "tests/behaviour/example-a.test.ts": 124000 } },
      budgetMs: 300000,
    }).table;
    const declarationLines: string[] = [];
    declareAffected({
      base: "refs/heads/example-base",
      git: (arguments_) => {
        const target = arguments_[2] ?? "";
        return {
          status: 0,
          stdout: target.endsWith("...HEAD") ? "doc/example.md\n" : "",
        };
      },
      loadMap: () => read(DATA_FILE_RELATIVE),
      write: (line) => declarationLines.push(line),
      writeDiagnostic: () => undefined,
    });
    const emitted = [rendered, ...declarationLines].join("\n").split("\n");
    const root = process.cwd();
    for (const line of emitted) {
      expect(line.startsWith("/")).toBe(false);
      expect(line).not.toContain(root);
      expect(line).not.toContain("~");
      expect(line).not.toContain("://");
      expect(line).not.toMatch(/\d{4}-\d{2}-\d{2}T/);
      expect(line).not.toMatch(/ghp_[A-Za-z0-9]{10,}/);
      expect(line).not.toContain("BEGIN PRIVATE KEY");
    }
  });

  test("the data file holds only repository-relative prefixes and suite filters", () => {
    const lock = parseYaml(read(DATA_FILE_RELATIVE)) as {
      entries?: Array<{ prefix?: string; suites?: string[] }>;
    };
    for (const entry of lock.entries ?? []) {
      for (const value of [entry.prefix ?? "", ...(entry.suites ?? [])]) {
        expect(value.startsWith("/"), value).toBe(false);
        expect(value.includes(".."), value).toBe(false);
        expect(value).not.toContain("~");
        expect(value).not.toContain("://");
      }
    }
  });
});

const TIER_CONFIG = (): unknown => parseYaml(read(".jaiship/config.yaml"));

const declaredTierNode = (tier: "fast" | "full"): unknown => {
  const document = TIER_CONFIG();
  if (typeof document !== "object" || document === null || Array.isArray(document))
    return undefined;
  const verify = (document as Readonly<Record<string, unknown>>).verify;
  if (typeof verify !== "object" || verify === null || Array.isArray(verify)) return undefined;
  const raw = (verify as Readonly<Record<string, unknown>>).tiers;
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
  return (raw as Readonly<Record<string, unknown>>)[tier];
};

describe("TC-07 the declared fast tier is a subset of the unchanged aggregate chain", () => {
  const tiers = resolveVerifyTiers({
    fast: declaredTierNode("fast"),
    full: declaredTierNode("full"),
  });

  test("the declared tiers resolve and check:fast runs the shared projection", () => {
    expect(tiers.ok).toBe(true);
    expect(scripts()["check:fast"]).toBe("bun run scripts/gate/tier.ts fast");
    expect(read("scripts/gate/tier.ts")).toContain("gateTierPlan");
  });

  test("the aggregate chain keeps its twenty-one declared argv vectors in order", () => {
    const chain = scripts().check?.split(" && ") ?? [];
    expect(chain).toEqual(GATE_CHAIN_STEP_IDS.map((id) => GATE_STEP_TABLE[id].argv.join(" ")));
    expect(chain.length).toBe(21);
    expect(scripts().check?.includes("check:fast")).toBe(false);
    expect(scripts().check?.includes("scripts/gate/tier.ts")).toBe(false);
  });

  test("the fast tier projects ten steps including the structure step and no chain member is added", () => {
    expect(tiers.ok).toBe(true);
    if (!tiers.ok || !tiers.declared) return;
    const fast = gateTierPlan(tiers.value, "fast");
    expect(fast.ok).toBe(true);
    if (!fast.ok) return;
    expect(fast.plan.map((step) => step.identifier)).toEqual([...FAST_TIER_STEP_IDS]);
    expect(fast.plan).toHaveLength(10);
    expect(fast.plan.map((step) => step.identifier)).toContain("test-structure");
    for (const step of fast.plan) {
      const declaration = GATE_STEP_TABLE[step.identifier];
      const refines = declaration.refines ?? step.identifier;
      expect(GATE_CHAIN_STEP_IDS).toContain(refines);
      expect(step.argv).toEqual(declaration.argv);
    }
    const full = gateTierPlan(tiers.value, "full");
    expect(full.ok).toBe(true);
    if (full.ok) expect(full.plan.map((step) => step.identifier)).toEqual([...GATE_CHAIN_STEP_IDS]);
  });

  test("every declared step's input paths avoid every declared evidence prefix", () => {
    const document = TIER_CONFIG() as Readonly<Record<string, unknown>>;
    const verify = document.verify as Readonly<Record<string, unknown>>;
    const evidencePaths = (verify["evidence-paths"] as readonly string[] | undefined) ?? [];
    for (const evidencePath of evidencePaths) {
      const prefix = evidencePath.replace(/\/$/u, "");
      for (const declaration of Object.values(GATE_STEP_TABLE)) {
        for (const inputPath of declaration.inputPaths) {
          const input = inputPath.replace(/\/$/u, "");
          const overlaps =
            prefix === input || prefix.startsWith(`${input}/`) || input.startsWith(`${prefix}/`);
          expect(overlaps, `${evidencePath} vs ${inputPath}`).toBe(false);
        }
      }
    }
  });
});
