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
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, posix } from "node:path";
import ts from "typescript";
import { parse as parseYaml, stringify as stringifyYaml } from "yaml";
import { readCiWorkflowJobNames } from "../../packages/adapters/src/file/ci-workflow";
import {
  FAST_TIER_STEP_IDS,
  GATE_CHAIN_STEP_IDS,
  GATE_STEP_TABLE,
  RESOURCE_SAMPLE_SCHEMA_ID,
  RESOURCE_SPAN_SCHEMA_ID,
  type ResourceSampleRecord,
  type ResourceSpanRecord,
} from "../../packages/core/src/contracts/index";
import { resolveBrandIdentity } from "../../packages/core/src/branding/index";
import {
  buildResourceReport,
  buildResourceSampleRecord,
  buildResourceSpanRecord,
  evaluateVerifyGates,
  gateTierPlan,
  joinResourceSamples,
  resolveVerifyTiers,
} from "../../packages/core/src/domain/index";
import {
  ALTERNATE_AGGREGATES,
  NAMED_CHECKS,
  validate as validateScriptSurface,
} from "../../scripts/checks/script-surface";
import {
  BUNFIG_IGNORE_PATTERNS,
  batteryIgnorePatterns,
  DATA_FILE_RELATIVE,
  DEDICATED_CI_ONLY_SUITES,
  DEFAULT_TEST_PARALLEL_WORKERS,
  declareAffected,
  PARALLEL_ISOLATED_SUITES,
  PATH_IGNORE_PATTERNS_FLAG,
  renderTable,
  TIMING_FLAGS,
  TIMING_PATH_RELATIVE,
  WALL_CLOCK_BUDGET_SUITES,
  wallClockIgnorePatterns,
} from "../../scripts/gate/battery-durations";
import { AMBIENT_CASES, RULE_CASES } from "../boundaries/fixtures/cases";
import { runTier } from "../../scripts/gate/tier";
import { resolveProductionStateRoot } from "../../scripts/gate/resource-spans";
import {
  createNodeResourceAccountingStore,
  resourceAccountingDirectory,
  resourceAccountingFilePath,
} from "../../packages/adapters/src/host/index";
import {
  DETERMINISTIC_STOP_CASE_ID,
  type DeterministicStopSummary,
  deterministicStopViolations,
} from "../fixtures/daemon/foreground-stop-semantics";
import {
  assertImmutableInputUnchanged,
  copyImmutableToScratch,
  createPrivateScratch,
  disposeImmutableInputs,
  immutableInput,
  treeDigest,
} from "../fixtures/harness/private-scratch";
import {
  DETERMINISTIC_PROJECTS_CASE_ID,
  type ProjectsListMaintenanceObservation,
  projectsSemanticsViolations,
} from "../fixtures/projects/list-maintenance-semantics";
import { baseFacts, clone, request, run } from "../fixtures/verify-gates/cases/facts";
import {
  createVerifyGatesProductionHarness,
  VG_PROD_REF,
} from "../fixtures/verify-gates/production-composition";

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

const bunfigIgnorePatterns = (): string[] => {
  const match = /pathIgnorePatterns\s*=\s*\[([^\]]*)\]/u.exec(read("bunfig.toml"));
  if (match === null) throw new Error("bunfig.toml declares no pathIgnorePatterns");
  return [...(match[1] ?? "").matchAll(/"([^"]*)"/g)].map((entry) => entry[1] ?? "");
};

const runBatterySource = (): string => {
  const source = sourceOfTool();
  const start = source.indexOf("export const runBattery");
  const end = source.indexOf("export const renderBattery");
  if (start < 0 || end <= start) throw new Error("runBattery source not found");
  return source.slice(start, end);
};

const runAffectedSource = (): string => {
  const source = sourceOfTool();
  const start = source.indexOf("export const runAffected");
  const end = source.indexOf("export const parseBaseArguments");
  if (start < 0 || end <= start) throw new Error("runAffected source not found");
  return source.slice(start, end);
};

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
  }, 30_000);

  test("pretest still builds and the script names no suite or aggregate", () => {
    expect(scripts().pretest).toBe("pnpm build");
    expect(scripts().test).not.toContain("pnpm check");
    expect(scripts().test).not.toContain("tests/");
    expect(sourceOfTool().length).toBeGreaterThan(0);
  }, 30_000);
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
  }, 30_000);

  test("script-surface validates and the aggregate pins hold", () => {
    expect(validateScriptSurface(ROOT)).toEqual([]);
    for (const alternate of ALTERNATE_AGGREGATES) expect(scripts()[alternate]).toBeUndefined();
    const ci = read(CI);
    expect(ci).toContain("pnpm check");
    expect(ci).toContain("bun test tests/structure");
  }, 30_000);

  test("the two affected entry points are additive", () => {
    expect(scripts()["test:affected"]).toBe(AFFECTED_DECLARATION);
    expect(scripts()["test:affected:run"]).toBe(AFFECTED_RUN);
    const aggregate = scripts().check ?? "";
    expect(aggregate).not.toContain("test:affected");
    expect(validateScriptSurface(ROOT)).toEqual([]);
  }, 30_000);

  test("the selective run builds first through an additive pretest hook", () => {
    expect(scripts()["pretest:affected:run"]).toBe("pnpm build");
    expect(scripts()["test:affected:run"]).toBe(AFFECTED_RUN);
    expect(scripts().pretest).toBe("pnpm build");
    expect(scripts().test).toBe(TOOL_INVOCATION);
    expect(scripts().check ?? "").not.toContain("pretest:affected:run");
    expect(validateScriptSurface(ROOT)).toEqual([]);
  }, 30_000);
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
  }, 30_000);

  test("the parity test name no longer claims the script is exactly `bun test`", () => {
    const source = read("tests/checks/parity-gate-wiring.test.ts");
    expect(source).not.toContain("and the script is exactly `bun test`");
    expect(source).toContain("the test step runs Bun's runner over the whole tree");
  }, 30_000);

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
  }, 30_000);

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
  }, 30_000);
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
  }, 30_000);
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
  }, 30_000);

  test("the tool imports only node builtins and the existing `yaml`", () => {
    const specifiers = importSpecifiers(sourceOfTool());
    expect(specifiers.length).toBeGreaterThan(0);
    const nonBuiltin = specifiers.filter((specifier) => !specifier.startsWith("node:"));
    expect(sorted(nonBuiltin)).toEqual(["./resource-spans", "yaml"]);
    for (const forbidden of ["junit", "xml", "fast-xml", "xml2js", "jest", "vitest"]) {
      expect(
        specifiers.some((specifier) => specifier.toLowerCase().includes(forbidden)),
        forbidden,
      ).toBe(false);
    }
  }, 30_000);

  test("the timing document is JSON and the map is YAML; no hand-rolled second parser", () => {
    const source = sourceOfTool();
    expect(source).toContain("JSON.parse(");
    expect(source).toContain('from "yaml"');
    expect(source).toContain("parseYaml(source.text)");
    expect(importSpecifiers(source).filter((specifier) => specifier === "yaml").length).toBe(1);
    expect(source).not.toContain("node:readline");
  }, 30_000);
});

describe("TC-RENDER-005 source scan: no clock, no locale, no Intl", () => {
  test("the tool source carries no time or locale formatting", () => {
    const source = sourceOfTool();
    expect(source).not.toContain("Date.now");
    expect(source).not.toContain("new Date(");
    expect(source).not.toContain("toLocaleString");
    expect(source).not.toContain("Intl.");
  }, 30_000);
});

describe("TC-RENDER-006 import scan: no process surface in the renderer path", () => {
  test("the tool imports no network, credential, or alternate-runner surface", () => {
    const specifiers = importSpecifiers(sourceOfTool());
    for (const forbidden of ["node:http", "node:https", "node:net", "node:tls"]) {
      expect(specifiers).not.toContain(forbidden);
    }
    expect(sourceOfTool()).not.toContain("fetch(");
    expect(specifiers).toContain("node:child_process");
  }, 30_000);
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
  }, 30_000);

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
  }, 30_000);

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
  }, 30_000);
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
  }, 30_000);

  test("the aggregate chain keeps its twenty-one declared argv vectors in order", () => {
    const chain = scripts().check?.split(" && ") ?? [];
    expect(chain).toEqual(GATE_CHAIN_STEP_IDS.map((id) => GATE_STEP_TABLE[id].argv.join(" ")));
    expect(chain.length).toBe(21);
    expect(scripts().check?.includes("check:fast")).toBe(false);
    expect(scripts().check?.includes("scripts/gate/tier.ts")).toBe(false);
  }, 30_000);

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
  }, 30_000);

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
  }, 30_000);
});

/** The explicit per-test floor for a new process-spawning or build-invoking test. */
export const PROCESS_TIMEOUT_FLOOR_MS = 30_000;

/** The fixed declared baseline of preserved 20 000 ms test declarations. */
export const FIXED_SUB_FLOOR_BASELINE: ReadonlyArray<{
  readonly file: string;
  readonly declaration: string;
  readonly timeoutMs: number;
}> = [
  {
    file: "tests/checks/daemon-bounds.test.ts",
    declaration: "excess lanes are reported truncated, never silently dropped",
    timeoutMs: 20_000,
  },
  {
    file: "tests/golden/watchdog-output.test.ts",
    declaration: "${" + "entry.id} matches its committed golden",
    timeoutMs: 20_000,
  },
  {
    file: "tests/behaviour/watchdog-envelope.test.ts",
    declaration: "every grammar failure resolves to an existing identity and performs no lane read",
    timeoutMs: 20_000,
  },
  {
    file: "tests/behaviour/watchdog-envelope.test.ts",
    declaration: "all three probes classify input.value.rejected with no mutation",
    timeoutMs: 20_000,
  },
  {
    file: "tests/behaviour/dispatch-production-worktree.test.ts",
    declaration: "scenario 2 — resume after the lane created its delivery branch is accepted",
    timeoutMs: 20_000,
  },
  {
    file: "tests/behaviour/dispatch-production-worktree.test.ts",
    declaration:
      "scenario 7b — GH-528 AC-03 context scopes resolves linked worktrees and shared files survive closeout",
    timeoutMs: 20_000,
  },
  {
    file: "tests/behaviour/dispatch-production-worktree.test.ts",
    declaration: "scenario 8 — a second lane of the same ref sweeps again without wedging (F-18)",
    timeoutMs: 20_000,
  },
  {
    file: "tests/behaviour/watchdog-teardown.test.ts",
    declaration:
      "the checkout returns to base, residue is removed, and the delivered commit stays reachable",
    timeoutMs: 20_000,
  },
  {
    file: "tests/behaviour/watchdog-teardown.test.ts",
    declaration: "stray work is preserved-and-reported and the checkout returns to base",
    timeoutMs: 20_000,
  },
  {
    file: "tests/behaviour/watchdog-teardown.test.ts",
    declaration: "a stranded detached commit is preserved through the attributed ref and named",
    timeoutMs: 20_000,
  },
  {
    file: "tests/behaviour/watchdog-teardown.test.ts",
    declaration:
      "a clean checkout still reports nothing-to-restore with evidence and is idempotent",
    timeoutMs: 20_000,
  },
  {
    file: "tests/behaviour/watchdog-teardown.test.ts",
    declaration: "notes.local survives and is named",
    timeoutMs: 20_000,
  },
  {
    file: "tests/behaviour/watchdog-teardown.test.ts",
    declaration: "an injected restore failure exits 1 with one classified failure envelope",
    timeoutMs: 20_000,
  },
  {
    file: "tests/behaviour/watchdog-teardown.test.ts",
    declaration: "an unresolvable base exits non-zero with a classified identity",
    timeoutMs: 20_000,
  },
  {
    file: "tests/behaviour/watchdog-teardown.test.ts",
    declaration: "a swallow-and-exit-0 mutant is distinguishable from the delivered failure",
    timeoutMs: 20_000,
  },
  {
    file: "tests/conformance/daemon-mount/real-reentry.test.ts",
    declaration:
      "a bounded `#!/usr/bin/env bun` child reaches a durable acquired instance and is reaped",
    timeoutMs: 20_000,
  },
];

const SPAWN_OR_BUILD_NAMES: ReadonlySet<string> = new Set([
  "spawnSync",
  "spawn",
  "exec",
  "execSync",
  "execFileSync",
  "execFile",
  "fork",
  "compileArtifact",
  "captureBuildIdentity",
]);

const BUN_SPAWN_MEMBERS: ReadonlySet<string> = new Set(["spawnSync", "spawn", "$", "build"]);

export type TimeoutPolicyFinding = {
  readonly file: string;
  readonly testName: string;
  readonly line: number;
  readonly kind: "missing-timeout" | "sub-floor";
  readonly timeoutMs?: number;
};

export type TimeoutPolicyScan = {
  readonly scannedFiles: readonly string[];
  readonly reachedFiles: readonly string[];
  readonly findings: readonly TimeoutPolicyFinding[];
};

const isAllowedSupportPath = (relativePath: string): boolean =>
  relativePath.startsWith("tests/") ||
  relativePath.startsWith("packages/testkit/src/") ||
  relativePath === "scripts/build-binary.ts";

const sourceFileCache = new Map<string, ts.SourceFile>();

const sourceFileFor = (root: string, relativePath: string): ts.SourceFile | undefined => {
  const cacheKey = `${root}::${relativePath}`;
  const cached = sourceFileCache.get(cacheKey);
  if (cached !== undefined) return cached;
  const absolute = join(root, relativePath);
  if (!existsSync(absolute)) return undefined;
  const text = readFileSync(absolute, "utf8");
  const source = ts.createSourceFile(
    relativePath,
    text,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  sourceFileCache.set(cacheKey, source);
  return source;
};

const relativeSpecifiersOf = (source: ts.SourceFile): readonly string[] => {
  const specifiers = new Set<string>();
  const visit = (node: ts.Node): void => {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier !== undefined &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      specifiers.add(node.moduleSpecifier.text);
    } else if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments.length === 1
    ) {
      const argument = node.arguments[0];
      if (argument !== undefined && ts.isStringLiteralLike(argument)) {
        specifiers.add(argument.text);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return [...specifiers].filter((specifier) => specifier.startsWith("."));
};

const resolveRelativeImport = (
  root: string,
  importerRelative: string,
  specifier: string,
): string | undefined => {
  const base = posix.normalize(posix.join(posix.dirname(importerRelative), specifier));
  const candidates: string[] = [];
  if (/\.(?:js|mjs|cjs)$/u.test(base)) {
    candidates.push(base.replace(/\.(?:js|mjs|cjs)$/u, ".ts"));
  } else if (posix.extname(base).length > 0) {
    candidates.push(base);
  } else {
    candidates.push(`${base}.ts`, `${base}/index.ts`);
  }
  for (const candidate of candidates) {
    if (!isAllowedSupportPath(candidate)) continue;
    if (existsSync(join(root, candidate))) return candidate;
  }
  return undefined;
};

const childProcessExecBindings = (
  source: ts.SourceFile,
): { readonly namespaces: ReadonlySet<string>; readonly namedExec: ReadonlySet<string> } => {
  const namespaces = new Set<string>();
  const namedExec = new Set<string>();
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) {
      continue;
    }
    const moduleName = statement.moduleSpecifier.text;
    if (moduleName !== "node:child_process" && moduleName !== "child_process") continue;
    const clause = statement.importClause;
    if (clause?.name !== undefined) namespaces.add(clause.name.text);
    const bindings = clause?.namedBindings;
    if (bindings === undefined) continue;
    if (ts.isNamespaceImport(bindings)) {
      namespaces.add(bindings.name.text);
    } else {
      for (const element of bindings.elements) {
        const imported = element.propertyName?.text ?? element.name.text;
        if (imported === "exec") namedExec.add(element.name.text);
      }
    }
  }
  return { namespaces, namedExec };
};

const isChildProcessRequire = (node: ts.Expression): boolean =>
  ts.isCallExpression(node) &&
  ts.isIdentifier(node.expression) &&
  node.expression.text === "require" &&
  node.arguments.length === 1 &&
  ts.isStringLiteralLike(node.arguments[0]) &&
  (node.arguments[0].text === "node:child_process" || node.arguments[0].text === "child_process");

const namesSpawnOrBuild = (source: ts.SourceFile): boolean => {
  const execBindings = childProcessExecBindings(source);
  let found = false;
  const visit = (node: ts.Node): void => {
    if (found) return;
    if (
      ts.isPropertyAccessExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "Bun" &&
      BUN_SPAWN_MEMBERS.has(node.name.text)
    ) {
      found = true;
      return;
    }
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      if (ts.isIdentifier(callee) && SPAWN_OR_BUILD_NAMES.has(callee.text)) {
        if (callee.text !== "exec" || execBindings.namedExec.has(callee.text)) {
          found = true;
          return;
        }
      }
      if (ts.isPropertyAccessExpression(callee) && SPAWN_OR_BUILD_NAMES.has(callee.name.text)) {
        if (callee.name.text === "exec") {
          const receiver = callee.expression;
          const isNamespace =
            ts.isIdentifier(receiver) && execBindings.namespaces.has(receiver.text);
          if (isNamespace || isChildProcessRequire(receiver)) {
            found = true;
            return;
          }
        } else {
          found = true;
          return;
        }
      }
    }
    if (ts.isStringLiteral(node) && node.text === "--compile") {
      found = true;
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
};

const numericValueOf = (
  expression: ts.Expression,
  constants: ReadonlyMap<string, number>,
): number | undefined => {
  if (ts.isParenthesizedExpression(expression))
    return numericValueOf(expression.expression, constants);
  if (ts.isNumericLiteral(expression)) return Number(expression.text.replaceAll("_", ""));
  if (ts.isIdentifier(expression)) return constants.get(expression.text);
  if (ts.isPrefixUnaryExpression(expression) && expression.operator === ts.SyntaxKind.MinusToken) {
    const value = numericValueOf(expression.operand, constants);
    return value === undefined ? undefined : -value;
  }
  return undefined;
};

const numericConstantsOf = (source: ts.SourceFile): ReadonlyMap<string, number> => {
  const constants = new Map<string, number>();
  const visit = (node: ts.Node): void => {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.initializer !== undefined &&
      ts.isNumericLiteral(node.initializer)
    ) {
      constants.set(node.name.text, Number(node.initializer.text.replaceAll("_", "")));
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return constants;
};

const timeoutPropertyOf = (
  object: ts.ObjectLiteralExpression,
  constants: ReadonlyMap<string, number>,
): number | undefined => {
  for (const property of object.properties) {
    if (!ts.isPropertyAssignment(property)) continue;
    const name = property.name;
    const key = ts.isIdentifier(name)
      ? name.text
      : ts.isStringLiteral(name)
        ? name.text
        : undefined;
    if (key === "timeout") {
      return numericValueOf(property.initializer, constants);
    }
  }
  return undefined;
};

type TestDeclaration = {
  readonly name: string;
  readonly line: number;
  readonly timeoutMs: number | undefined;
};

const timeoutOfTestCall = (
  call: ts.CallExpression,
  constants: ReadonlyMap<string, number>,
): number | undefined => {
  const args = call.arguments;
  const second = args[1];
  if (second !== undefined && ts.isObjectLiteralExpression(second)) {
    const fromOptions = timeoutPropertyOf(second, constants);
    if (fromOptions !== undefined) return fromOptions;
  }
  if (args.length >= 3) {
    const third = args[2];
    if (third === undefined) return undefined;
    if (ts.isObjectLiteralExpression(third)) return timeoutPropertyOf(third, constants);
    return numericValueOf(third, constants);
  }
  return undefined;
};

const isTestDeclarationCall = (call: ts.CallExpression): boolean => {
  const callee = call.expression;
  if (ts.isIdentifier(callee)) return callee.text === "test" || callee.text === "it";
  if (ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.expression)) {
    const owner = callee.expression.text;
    const member = callee.name.text;
    if (owner === "test" || owner === "it") {
      return ["only", "skip", "todo", "concurrent", "failing"].includes(member);
    }
  }
  if (ts.isCallExpression(callee) && ts.isPropertyAccessExpression(callee.expression)) {
    const chain = callee.expression;
    return (
      ts.isIdentifier(chain.expression) &&
      (chain.expression.text === "test" || chain.expression.text === "it") &&
      ["each", "for", "skipIf", "if", "runIf"].includes(chain.name.text)
    );
  }
  return false;
};

const testNameOf = (source: ts.SourceFile, call: ts.CallExpression): string => {
  const first = call.arguments[0];
  if (first === undefined) return "<unnamed>";
  return first.getText(source).replace(/^["'`]|["'`]$/gu, "");
};

const testDeclarationsOf = (source: ts.SourceFile): readonly TestDeclaration[] => {
  const constants = numericConstantsOf(source);
  const declarations: TestDeclaration[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && isTestDeclarationCall(node)) {
      declarations.push({
        name: testNameOf(source, node),
        line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1,
        timeoutMs: timeoutOfTestCall(node, constants),
      });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return declarations;
};

const walkTestFiles = (root: string): string[] => {
  const found: string[] = [];
  const walk = (relativeDirectory: string): void => {
    const absoluteDirectory = join(root, relativeDirectory);
    if (!existsSync(absoluteDirectory)) return;
    for (const entry of readdirSync(absoluteDirectory, { withFileTypes: true })) {
      const child = posix.join(relativeDirectory, entry.name);
      if (entry.isDirectory()) {
        walk(child);
      } else if (entry.isFile() && entry.name.endsWith(".test.ts")) {
        found.push(child);
      }
    }
  };
  walk("tests");
  const packagesDirectory = join(root, "packages");
  if (existsSync(packagesDirectory)) {
    for (const entry of readdirSync(packagesDirectory, { withFileTypes: true })) {
      if (entry.isDirectory()) walk(`packages/${entry.name}/test`);
    }
  }
  return found.sort();
};

const baselineKey = (file: string, declaration: string, timeoutMs: number): string =>
  `${file}::${declaration}::${String(timeoutMs)}`;
const baselineKeys = new Set(
  FIXED_SUB_FLOOR_BASELINE.map((entry) =>
    baselineKey(entry.file, entry.declaration, entry.timeoutMs),
  ),
);

const reachesSpawnOrBuild = (root: string, testFile: string): boolean => {
  const pending = [testFile];
  const seen = new Set<string>();
  while (pending.length > 0) {
    const current = pending.pop();
    if (current === undefined || seen.has(current)) continue;
    seen.add(current);
    const source = sourceFileFor(root, current);
    if (source === undefined) continue;
    if (namesSpawnOrBuild(source)) return true;
    for (const specifier of relativeSpecifiersOf(source)) {
      const resolved = resolveRelativeImport(root, current, specifier);
      if (resolved !== undefined && !seen.has(resolved)) pending.push(resolved);
    }
  }
  return false;
};

export const scanTimeoutPolicy = (root: string): TimeoutPolicyScan => {
  const scannedFiles = walkTestFiles(root);
  const reachedFiles: string[] = [];
  const findings: TimeoutPolicyFinding[] = [];
  for (const testFile of scannedFiles) {
    if (!reachesSpawnOrBuild(root, testFile)) continue;
    reachedFiles.push(testFile);
    const source = sourceFileFor(root, testFile);
    if (source === undefined) continue;
    for (const declaration of testDeclarationsOf(source)) {
      if (declaration.timeoutMs === undefined || declaration.timeoutMs <= 0) {
        findings.push({
          file: testFile,
          testName: declaration.name,
          line: declaration.line,
          kind: "missing-timeout",
        });
        continue;
      }
      if (declaration.timeoutMs < PROCESS_TIMEOUT_FLOOR_MS) {
        const allowed = baselineKeys.has(
          baselineKey(testFile, declaration.name, declaration.timeoutMs),
        );
        if (!allowed) {
          findings.push({
            file: testFile,
            testName: declaration.name,
            line: declaration.line,
            kind: "sub-floor",
            timeoutMs: declaration.timeoutMs,
          });
        }
      }
    }
  }
  return { scannedFiles, reachedFiles, findings };
};

export const formatTimeoutFindings = (findings: readonly TimeoutPolicyFinding[]): string =>
  findings
    .map(
      (finding) =>
        `${finding.file}:${String(finding.line)} [${finding.kind}] ${finding.testName}${finding.timeoutMs === undefined ? "" : ` (${String(finding.timeoutMs)}ms)`}`,
    )
    .join("\n");

const writePlantedFile = (root: string, relativePath: string, text: string): void => {
  const absolute = join(root, relativePath);
  mkdirSync(dirname(absolute), { recursive: true });
  writeFileSync(absolute, text, "utf8");
};

describe("GH-615 the battery runner's declared wall-clock serial section", () => {
  test("the declared list holds the dispatch parity suite and the two transferred latency suites are dedicated-CI-only", () => {
    expect([...WALL_CLOCK_BUDGET_SUITES]).toEqual([
      "tests/conformance/dispatch/dispatch-parity-battery.test.ts",
    ]);
    expect([...DEDICATED_CI_ONLY_SUITES]).toEqual([
      "tests/behaviour/daemon-foreground-stop-latency.test.ts",
      "tests/behaviour/projects-performance.test.ts",
    ]);
    expect(WALL_CLOCK_BUDGET_SUITES).not.toContain("tests/behaviour/state-fence-wait.test.ts");
    expect(WALL_CLOCK_BUDGET_SUITES.length).toBe(1);
    for (const suite of WALL_CLOCK_BUDGET_SUITES) {
      expect(suite.endsWith(".test.ts"), suite).toBe(true);
    }
    for (const suite of DEDICATED_CI_ONLY_SUITES) {
      expect(suite.endsWith(".test.ts"), suite).toBe(true);
      expect([...WALL_CLOCK_BUDGET_SUITES]).not.toContain(suite);
    }
  }, 30_000);

  test("the main child restates bunfig's ignore patterns one glob per occurrence and excludes the declared suites", () => {
    expect(bunfigIgnorePatterns()).toEqual(["tmp/**", "node_modules/**", "**/dist/**"]);
    expect([...BUNFIG_IGNORE_PATTERNS]).toEqual(bunfigIgnorePatterns());
    expect(wallClockIgnorePatterns()).toEqual([
      ...bunfigIgnorePatterns(),
      ...WALL_CLOCK_BUDGET_SUITES,
      ...DEDICATED_CI_ONLY_SUITES,
    ]);
    expect(new Set(wallClockIgnorePatterns()).size).toBe(wallClockIgnorePatterns().length);
    const source = sourceOfTool();
    expect(PATH_IGNORE_PATTERNS_FLAG).toBe("--path-ignore-patterns");
    expect(source).toMatch(/PATH_IGNORE_PATTERNS_FLAG\}=\$\{pattern\}/u);
    expect(source).toContain("wallClockIgnorePatterns().map");
    expect(source).not.toMatch(/path-ignore-patterns[^\n]*join\(/u);
    const runSource = runBatterySource();
    expect(runSource).toContain("...pathIgnoreArguments(isolatedSuites)");
    expect(runSource).toMatch(
      /const childArguments = \[[\s\S]*?\.\.\.pathIgnoreArguments\(isolatedSuites\)/u,
    );
    // A join rule: a new elapsed-time budget suite added to the declaration joins
    // the main child's exclusions through wallClockIgnorePatterns without a second list.
    const marker = "tests/behaviour/new-elapsed-time-suite.test.ts";
    const simulated = [...wallClockIgnorePatterns(), marker];
    expect(simulated).toContain(marker);
    expect(simulated.slice(0, -1)).toEqual(wallClockIgnorePatterns());
    expect(runSource).toContain(`...pathIgnoreArguments(isolatedSuites)`);
    expect(source).toContain("...BUNFIG_IGNORE_PATTERNS,");
    expect(source).toContain("...WALL_CLOCK_BUDGET_SUITES,");
    expect(source).toContain("...DEDICATED_CI_ONLY_SUITES,");
    expect(source).toContain("export const wallClockIgnorePatterns =");
  }, 30_000);

  test("the existence seam is checked before the final serial child and a missing path is refused by name", () => {
    const source = sourceOfTool();
    const runSource = runBatterySource();
    expect(source).toContain("export type PathExists");
    expect(source).toContain("readonly pathExists?: PathExists");
    expect(source).toContain("options.pathExists ?? defaultPathExists(root)");
    expect(source).toContain("missingDeclaredSuites(WALL_CLOCK_BUDGET_SUITES, pathExists)");
    expect(source).toContain("missingDeclaredPathDiagnostic(missing)");
    expect(source).toContain("declared wall-clock budget suite path(s) missing:");
    expect(source).toContain('export const PATH_IGNORE_PATTERNS_FLAG = "--path-ignore-patterns"');
    expect(runSource).toContain('"--max-concurrency=1"');
    expect(runSource).toContain("...WALL_CLOCK_BUDGET_SUITES");
    const mainIndex = runSource.indexOf("const mainChild = await childRunner");
    const existsIndex = runSource.indexOf("const pathExists = options.pathExists");
    const finalArgsIndex = runSource.indexOf("const finalChildArguments =");
    const finalIndex = runSource.indexOf("const finalChild = await childRunner");
    expect(mainIndex).toBeGreaterThanOrEqual(0);
    expect(existsIndex).toBeGreaterThan(mainIndex);
    expect(finalArgsIndex).toBeGreaterThan(existsIndex);
    expect(finalIndex).toBeGreaterThan(finalArgsIndex);
    expect(runSource).toContain("mainChild.code !== 0");
    expect(runSource).toContain("isolatedChildCode !== 0");
    expect(runSource).toContain("finalChild.code");
  }, 30_000);

  test("one pre-check before any child, one timing truncation, merged report and observable declared order", () => {
    const runSource = runBatterySource();
    expect(runSource.split("options.preCheck({ root })").length - 1).toBe(1);
    expect(
      runSource.split("writeTimingText(timingAbsolute, EMPTY_TIMING_DOCUMENT)").length - 1,
    ).toBe(1);
    expect(runSource.indexOf("options.preCheck({ root })")).toBeLessThan(
      runSource.indexOf("const mainChild = await childRunner"),
    );
    expect(
      runSource.indexOf("writeTimingText(timingAbsolute, EMPTY_TIMING_DOCUMENT)"),
    ).toBeLessThan(runSource.indexOf("const mainChild = await childRunner"));
    expect(runSource).toContain("declared order, not Bun's sorted execution order");
    expect(runSource).toContain("WALL_CLOCK_BUDGET_SUITES.join(");
    expect(runSource).toMatch(/TIMING_FLAGS\[0\]\}=\$\{TIMING_PATH_RELATIVE\}/u);
    const source = sourceOfTool();
    expect(source).toContain(
      'const finalArguments = ["test", "--max-concurrency=1", ...budgetRemainder]',
    );
    expect(source).toContain("missingDeclaredSuites(budgetRemainder, pathExists)");
  }, 30_000);

  test("both run-affected arms route declared suites through the two-phase serial section", () => {
    const source = sourceOfTool();
    const affectedSource = runAffectedSource();
    expect(affectedSource).toMatch(
      /const childArguments = \[[\s\S]*?\.\.\.parallelArguments,[\s\S]*?\.\.\.pathIgnoreArguments\(isolatedSuites\),/u,
    );
    expect(affectedSource).toContain("missingDeclaredSuites(WALL_CLOCK_BUDGET_SUITES, pathExists)");
    expect(affectedSource).toContain("options.preCheck({ root })");
    const preCheckIndex = affectedSource.indexOf("options.preCheck({ root })");
    const mainIndex = affectedSource.indexOf("const mainChild = await childRunner");
    const existsIndex = affectedSource.indexOf(
      "missingDeclaredSuites(WALL_CLOCK_BUDGET_SUITES, pathExists)",
    );
    const finalIndex = affectedSource.indexOf("const finalChild = await childRunner");
    expect(preCheckIndex).toBeGreaterThanOrEqual(0);
    expect(mainIndex).toBeGreaterThan(preCheckIndex);
    expect(existsIndex).toBeGreaterThan(mainIndex);
    expect(finalIndex).toBeGreaterThan(existsIndex);
    expect(affectedSource).toContain("mainChild.code !== 0");
    expect(affectedSource).toContain("isolatedChildCode !== 0");
    expect(affectedSource).toContain("finalChild.code");
    expect(affectedSource).toMatch(
      /const stepOneArguments = \[[\s\S]*?\.\.\.pathIgnoreArguments\(isolatedSuites\)/u,
    );
    expect(affectedSource).toContain(
      "!(WALL_CLOCK_BUDGET_SUITES as readonly string[]).includes(suite)",
    );
    expect(affectedSource).toContain(
      "!(DEDICATED_CI_ONLY_SUITES as readonly string[]).includes(suite)",
    );
    expect(affectedSource).not.toContain("...DEDICATED_CI_ONLY_SUITES");
    expect(source).toContain(
      'const finalArguments = ["test", "--max-concurrency=1", ...budgetRemainder]',
    );
    expect(source).toContain("missingDeclaredSuites(budgetRemainder, pathExists)");
    expect(source).toContain("export const suiteSelectsWallClockBudgetTest");
    expect(source).toContain("export const selectedWallClockBudgetTests");
    expect(affectedSource).toContain("selectedWallClockBudgetTests({");
    expect(affectedSource).toContain("mapSuites: declared,");
    expect(affectedSource).toContain("changedPaths: evaluation.changedPaths,");
    expect(affectedSource).toMatch(
      /const stepTwoArguments = \[[\s\S]*?\.\.\.parallelArguments,[\s\S]*?\.\.\.pathIgnoreArguments\(isolatedSuites\),[\s\S]*?\.\.\.regularRemainder,/u,
    );
    expect(source).toMatch(
      /declared === normalized \|\| declared\.startsWith\(`\$\{normalized\}\//u,
    );
  }, 30_000);

  test("bunfig.toml is unchanged and the declared suites exist without a skip or widened budget", () => {
    const bunfig = read("bunfig.toml");
    expect(bunfig).toContain('pathIgnorePatterns = ["tmp/**", "node_modules/**", "**/dist/**"]');
    expect(bunfig).not.toContain("timeout");
    for (const suite of [...WALL_CLOCK_BUDGET_SUITES, ...DEDICATED_CI_ONLY_SUITES]) {
      expect(existsSync(join(ROOT, suite)), suite).toBe(true);
    }
    const daemon = read("tests/behaviour/daemon-foreground-stop-latency.test.ts");
    expect(daemon).toContain("toBeLessThanOrEqual(250)");
    expect(daemon).toContain("toBeLessThanOrEqual(1_000)");
    expect(daemon).not.toContain("test.skip");
    const projects = read("tests/behaviour/projects-performance.test.ts");
    expect(projects).toContain("toBeLessThanOrEqual(500)");
    expect(projects).toContain("toBeLessThanOrEqual(4_000)");
    expect(projects).toContain("toBeLessThanOrEqual(10)");
    expect(projects).not.toContain("test.skip");
    const parity = read("tests/conformance/dispatch/dispatch-parity-battery.test.ts");
    expect(parity).toContain("timeout: 60_000");
    expect(parity).not.toContain("test.skip");
  }, 30_000);
});

describe("GH-615 per-test process timeout declarations and tree scan", () => {
  test("TC-02/TC-06/TC-07 planted direct, helper (#.js and literal dynamic import), support-root and sub-floor controls fail by name while explicit siblings pass", async () => {
    const root = mkdtempSync(join(ROOT, "tmp/tmpdir/gate-615-timeout-"));
    try {
      writePlantedFile(
        root,
        "tests/behaviour/planted-helper.ts",
        'export const marker = () => import("node:child_process");\nimport { spawnSync } from "node:child_process";\nexport const run = () => spawnSync("true");\n',
      );
      writePlantedFile(
        root,
        "tests/behaviour/planted-js-helper.ts",
        'import { execFileSync } from "node:child_process";\nexport const runJs = () => execFileSync("true", []);\n',
      );
      writePlantedFile(
        root,
        "tests/behaviour/planted-dynamic-helper.ts",
        'import { spawn } from "node:child_process";\nexport const runDynamic = () => spawn("true", []);\n',
      );
      writePlantedFile(
        root,
        "tests/behaviour/planted-direct.test.ts",
        'import { spawnSync } from "node:child_process";\nimport { test } from "bun:test";\ntest("planted direct timeout-less", () => { spawnSync("true"); });\n',
      );
      writePlantedFile(
        root,
        "tests/behaviour/planted-helper.test.ts",
        'import { test } from "bun:test";\nimport { run } from "./planted-helper";\ntest("planted helper timeout-less", () => { run(); });\ntest("planted helper with positional timeout", () => { run(); }, 30_000);\n',
      );
      writePlantedFile(
        root,
        "tests/behaviour/planted-js.test.ts",
        'import { test } from "bun:test";\nimport { runJs } from "./planted-js-helper.js";\ntest("planted js-specifier timeout-less", () => { runJs(); });\ntest("planted js-specifier with option timeout", { timeout: 30_000 }, () => { runJs(); });\n',
      );
      writePlantedFile(
        root,
        "tests/behaviour/planted-dynamic.test.ts",
        'import { test } from "bun:test";\ntest("planted literal dynamic import timeout-less", async () => { await import("./planted-dynamic-helper"); });\ntest("planted literal dynamic import with timeout", async () => { await import("./planted-dynamic-helper"); }, 30_000);\n',
      );
      writePlantedFile(
        root,
        "tests/behaviour/planted-non-literal.test.ts",
        'import { test } from "bun:test";\nconst helperName = "./planted-helper";\ntest("computed dynamic import stays residue", async () => { await import(helperName); });\n',
      );
      writePlantedFile(
        root,
        "packages/testkit/src/commit/git-repo.ts",
        'import { execFileSync } from "node:child_process";\nexport const runGit = () => execFileSync("git", []);\n',
      );
      writePlantedFile(
        root,
        "packages/testkit/src/commit/index.ts",
        'export { runGit } from "./git-repo.js";\n',
      );
      writePlantedFile(
        root,
        "scripts/build-binary.ts",
        'import { execFileSync } from "node:child_process";\nexport const compile = () => execFileSync("bun", ["build"]);\n',
      );
      writePlantedFile(
        root,
        "tests/behaviour/planted-support-git.test.ts",
        'import { test } from "bun:test";\nimport { runGit } from "../../packages/testkit/src/commit";\ntest("planted testkit helper timeout-less", () => { runGit(); });\n',
      );
      writePlantedFile(
        root,
        "tests/behaviour/planted-support-build.test.ts",
        'import { test } from "bun:test";\nimport { compile } from "../../scripts/build-binary";\ntest("planted build entry timeout-less", () => { compile(); }, { timeout: 30_000 });\n',
      );
      writePlantedFile(
        root,
        "tests/behaviour/planted-subfloor.test.ts",
        'import { test } from "bun:test";\nimport { spawnSync } from "node:child_process";\ntest("planted sub-floor five seconds", () => { spawnSync("true"); }, 5_000);\ntest("planted sub-floor twenty seconds", () => { spawnSync("true"); }, 20_000);\n',
      );
      writePlantedFile(
        root,
        "tests/behaviour/planted-exec.test.ts",
        'import { exec } from "node:child_process";\nimport { test } from "bun:test";\ntest("planted exec timeout-less", () => { exec("true"); });\n',
      );
      writePlantedFile(
        root,
        "tests/behaviour/planted-timeout-ms.test.ts",
        'import { test } from "bun:test";\nimport { run } from "./planted-helper";\ntest("planted timeoutMs option is not a timeout", { timeoutMs: 30_000 }, () => { run(); });\ntest("planted timeoutMs declaration is not a timeout", () => { run(); }, { timeoutMs: 30_000 });\n',
      );
      writePlantedFile(
        root,
        "tests/behaviour/planted-conditional.test.ts",
        'import { test } from "bun:test";\nimport { run } from "./planted-helper";\ntest.skipIf(false)("planted skipIf timeout-less", () => { run(); });\ntest.if(false)("planted if timeout-less", () => { run(); });\ntest.runIf(true)("planted runIf timeout-less", () => { run(); });\ntest.skipIf(false)("planted skipIf with timeout", () => { run(); }, 30_000);\n',
      );

      const planted = scanTimeoutPolicy(root);
      const rendered = formatTimeoutFindings(planted.findings);
      expect(rendered).toContain(
        "tests/behaviour/planted-direct.test.ts:3 [missing-timeout] planted direct timeout-less",
      );
      expect(rendered).toContain(
        "tests/behaviour/planted-helper.test.ts:3 [missing-timeout] planted helper timeout-less",
      );
      expect(rendered).toContain(
        "tests/behaviour/planted-js.test.ts:3 [missing-timeout] planted js-specifier timeout-less",
      );
      expect(rendered).toContain(
        "tests/behaviour/planted-dynamic.test.ts:2 [missing-timeout] planted literal dynamic import timeout-less",
      );
      expect(rendered).toContain(
        "tests/behaviour/planted-support-git.test.ts:3 [missing-timeout] planted testkit helper timeout-less",
      );
      expect(rendered).toContain(
        "tests/behaviour/planted-subfloor.test.ts:3 [sub-floor] planted sub-floor five seconds (5000ms)",
      );
      expect(rendered).toContain(
        "tests/behaviour/planted-subfloor.test.ts:4 [sub-floor] planted sub-floor twenty seconds (20000ms)",
      );
      expect(rendered).toContain(
        "tests/behaviour/planted-exec.test.ts:3 [missing-timeout] planted exec timeout-less",
      );
      expect(rendered).toContain(
        "tests/behaviour/planted-timeout-ms.test.ts:3 [missing-timeout] planted timeoutMs option is not a timeout",
      );
      expect(rendered).toContain(
        "tests/behaviour/planted-timeout-ms.test.ts:4 [missing-timeout] planted timeoutMs declaration is not a timeout",
      );
      expect(rendered).toContain(
        "tests/behaviour/planted-conditional.test.ts:3 [missing-timeout] planted skipIf timeout-less",
      );
      expect(rendered).toContain(
        "tests/behaviour/planted-conditional.test.ts:4 [missing-timeout] planted if timeout-less",
      );
      expect(rendered).toContain(
        "tests/behaviour/planted-conditional.test.ts:5 [missing-timeout] planted runIf timeout-less",
      );
      expect(rendered).not.toContain("planted skipIf with timeout");
      expect(rendered).not.toContain("planted helper with positional timeout");
      expect(rendered).not.toContain("planted js-specifier with option timeout");
      expect(rendered).not.toContain("planted literal dynamic import with timeout");
      expect(rendered).not.toContain("planted-non-literal.test.ts");
      expect(rendered).not.toContain("planted-support-build.test.ts");
      expect(planted.reachedFiles).toContain("tests/behaviour/planted-direct.test.ts");
      expect(planted.reachedFiles).not.toContain("tests/behaviour/planted-non-literal.test.ts");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);

  test("TC-02/TC-06 the live tree scan reaches the test tree and support roots with zero findings", () => {
    expect(PROCESS_TIMEOUT_FLOOR_MS).toBe(30_000);
    const baselineFiles = new Set(FIXED_SUB_FLOOR_BASELINE.map((entry) => entry.file));
    expect([...baselineFiles].sort()).toEqual([
      "tests/behaviour/dispatch-production-worktree.test.ts",
      "tests/behaviour/watchdog-envelope.test.ts",
      "tests/behaviour/watchdog-teardown.test.ts",
      "tests/checks/daemon-bounds.test.ts",
      "tests/conformance/daemon-mount/real-reentry.test.ts",
      "tests/golden/watchdog-output.test.ts",
    ]);
    expect(FIXED_SUB_FLOOR_BASELINE.every((entry) => entry.timeoutMs === 20_000)).toBe(true);
    expect(FIXED_SUB_FLOOR_BASELINE.length).toBe(16);
    expect(
      FIXED_SUB_FLOOR_BASELINE.filter(
        (entry) => entry.file === "tests/conformance/daemon-mount/real-reentry.test.ts",
      ),
    ).toEqual([
      {
        file: "tests/conformance/daemon-mount/real-reentry.test.ts",
        declaration:
          "a bounded `#!/usr/bin/env bun` child reaches a durable acquired instance and is reaped",
        timeoutMs: 20_000,
      },
    ]);
    expect(read("tests/conformance/daemon-mount/real-reentry.test.ts")).toContain(
      "const HARD_TIMEOUT_MS = 20_000;",
    );
    const live = scanTimeoutPolicy(ROOT);
    expect(live.scannedFiles.length).toBeGreaterThan(1000);
    expect(live.reachedFiles.length).toBeGreaterThan(0);
    expect(live.reachedFiles).toContain("tests/gate/gate-wiring-invariants.test.ts");
    expect(live.reachedFiles).toContain("tests/checks/artifact-identity.test.ts");
    expect(live.reachedFiles).toContain("tests/golden/watchdog-output.test.ts");
    expect(formatTimeoutFindings(live.findings)).toBe("");
  }, 30_000);
});

describe("GH-639 the wrapper declares the parallel default and serial isolation without changing the scripts", () => {
  test("package.json scripts.test and scripts.check stay unchanged with pnpm test in the chain", () => {
    expect(scripts().test).toBe(TOOL_INVOCATION);
    expect(scripts().check ?? "").toContain("pnpm test");
    const steps = (scripts().check ?? "").split(" && ");
    expect(steps.length).toBe(21);
    expect(steps.filter((step) => step === "pnpm test")).toHaveLength(1);
    expect(scripts().check ?? "").not.toContain("scripts/gate/");
    for (const bypass of BYPASS_TOKENS) {
      expect(scripts().test).not.toContain(bypass);
      expect(scripts().check).not.toContain(bypass);
    }
  }, 30_000);

  test("DEFAULT_TEST_PARALLEL_WORKERS is 2 and PARALLEL_ISOLATED_SUITES names existing contention-sensitive suites", () => {
    expect(DEFAULT_TEST_PARALLEL_WORKERS).toBe(2);
    const isolated = [...PARALLEL_ISOLATED_SUITES];
    expect(isolated).toContain("tests/checks/forbidden-literals.test.ts");
    expect(isolated).toContain("tests/checks/privacy-release.test.ts");
    expect(isolated).toContain("tests/checks/namespace-gate-binding.test.ts");
    expect(isolated.length).toBeGreaterThanOrEqual(3);
    for (const suite of isolated) {
      expect(suite.endsWith(".test.ts"), suite).toBe(true);
      expect(suite.startsWith("/"), suite).toBe(false);
      expect(existsSync(join(ROOT, suite)), suite).toBe(true);
    }
    expect(batteryIgnorePatterns()).toEqual([
      ...wallClockIgnorePatterns(),
      ...PARALLEL_ISOLATED_SUITES,
    ]);
    expect(new Set(batteryIgnorePatterns()).size).toBe(batteryIgnorePatterns().length);
  }, 30_000);

  test("both run and both run-affected arms add the parallel token and isolate declared suites", () => {
    const source = sourceOfTool();
    expect(source).toContain("export const DEFAULT_TEST_PARALLEL_WORKERS = 2;");
    expect(source).toContain("export const PARALLEL_ISOLATED_SUITES = [");
    expect(source).toContain('"--passWithNoTests", "--filter", "--bail", "--shard"');
    expect(source).not.toContain("--no-isolate");
    const runSource = runBatterySource();
    expect(runSource).toContain("parallelArgumentsFor(forwarded)");
    expect(runSource).toContain("...parallelArguments,");
    expect(runSource).toContain("...pathIgnoreArguments(isolatedSuites)");
    expect(runSource).toContain("missingDeclaredSuites(isolatedSuites, pathExists)");
    expect(runSource).toContain("missingIsolatedPathDiagnostic");
    const finalBlock = runSource.slice(
      runSource.indexOf("const finalChildArguments ="),
      runSource.indexOf("const finalChild = await childRunner"),
    );
    expect(finalBlock).toContain("--max-concurrency=1");
    expect(finalBlock).not.toContain("--parallel");
    const affectedSource = runAffectedSource();
    expect(affectedSource).toContain("parallelArgumentsFor(forwarded)");
    expect(affectedSource).toContain("...parallelArguments,");
    expect(affectedSource).toContain("...pathIgnoreArguments(isolatedSuites)");
    expect(affectedSource).toContain("selectedDeclaredTests(isolatedSuites, {");
    expect(affectedSource).toContain("missingDeclaredSuites(isolatedSuites, pathExists)");
    expect(affectedSource).toContain("missingIsolatedPathDiagnostic");
    const affectedFinalStart = affectedSource.indexOf("const finalArguments =");
    const affectedFinalBlock = affectedSource.slice(
      affectedFinalStart,
      affectedSource.indexOf("const finalChild = await childRunner", affectedFinalStart),
    );
    expect(affectedFinalBlock).toContain('"test", "--max-concurrency=1", ...budgetRemainder');
    expect(affectedFinalBlock).not.toContain("--parallel");
  }, 30_000);
});

const DAEMON_LATENCY_SUITE = "tests/behaviour/daemon-foreground-stop-latency.test.ts";
const PROJECTS_PERFORMANCE_SUITE = "tests/behaviour/projects-performance.test.ts";
const PARITY_SUITE = "tests/conformance/dispatch/dispatch-parity-battery.test.ts";
const WATCHDOG_SUITE = "tests/behaviour/watchdog-checks-not-runner.test.ts";
const DAEMON_COMPANION_SUITE = "tests/behaviour/daemon-foreground-stop-semantics.test.ts";
const PROJECTS_COMPANION_SUITE = "tests/behaviour/projects-list-maintenance-semantics.test.ts";

/** Opens a diagnostic interpolation without embedding a literal template placeholder. */
const TEMPLATE_OPEN = "$" + "{";

export type Gh661LatencyAssertion = {
  readonly caseId: "TC-DAEMON-121" | "TC-PROJ-037";
  readonly suite: string;
  readonly metric:
    | "cancellation"
    | "stop"
    | "text-p95"
    | "json-p95"
    | "200-entry-list-p95"
    | "maintenance-p95";
  readonly budgetMs: number;
  readonly budgetLiteral: string;
  readonly samples: number;
  readonly timeoutMs: number;
  readonly timeoutName: string;
  readonly sampleRule: string;
  readonly diagnostic: string;
};

export const GH_661_LATENCY_ASSERTION_INVENTORY: readonly Gh661LatencyAssertion[] = [
  {
    caseId: "TC-DAEMON-121",
    suite: DAEMON_LATENCY_SUITE,
    metric: "cancellation",
    budgetMs: 250,
    budgetLiteral: "250",
    samples: 5,
    timeoutMs: 60_000,
    timeoutName: "DAEMON_STOP_LATENCY_TIMEOUT_MS",
    sampleRule: "maximum cancellation over five fresh-store samples on the delivered real clock",
    diagnostic: `measured maximum cancellation ${TEMPLATE_OPEN}cancellationMax.toFixed(2)} ms exceeds budget 250 ms (declared timeout ${TEMPLATE_OPEN}DAEMON_STOP_LATENCY_TIMEOUT_MS} ms)`,
  },
  {
    caseId: "TC-DAEMON-121",
    suite: DAEMON_LATENCY_SUITE,
    metric: "stop",
    budgetMs: 1_000,
    budgetLiteral: "1_000",
    samples: 5,
    timeoutMs: 60_000,
    timeoutName: "DAEMON_STOP_LATENCY_TIMEOUT_MS",
    sampleRule: "maximum stop over five fresh-store samples on the delivered real clock",
    diagnostic: `measured maximum stop ${TEMPLATE_OPEN}stopMax.toFixed(2)} ms exceeds budget 1_000 ms (declared timeout ${TEMPLATE_OPEN}DAEMON_STOP_LATENCY_TIMEOUT_MS} ms)`,
  },
  {
    caseId: "TC-PROJ-037",
    suite: PROJECTS_PERFORMANCE_SUITE,
    metric: "text-p95",
    budgetMs: 500,
    budgetLiteral: "500",
    samples: 10,
    timeoutMs: 120_000,
    timeoutName: "PROJECTS_PERFORMANCE_TIMEOUT_MS",
    sampleRule: "p95 over ten samples after one warm-up for the 25-project text listing",
    diagnostic: `measured p95 text ${TEMPLATE_OPEN}textP95.toFixed(2)} ms exceeds budget 500 ms (declared timeout ${TEMPLATE_OPEN}PROJECTS_PERFORMANCE_TIMEOUT_MS} ms)`,
  },
  {
    caseId: "TC-PROJ-037",
    suite: PROJECTS_PERFORMANCE_SUITE,
    metric: "json-p95",
    budgetMs: 500,
    budgetLiteral: "500",
    samples: 10,
    timeoutMs: 120_000,
    timeoutName: "PROJECTS_PERFORMANCE_TIMEOUT_MS",
    sampleRule: "p95 over ten samples after one warm-up for the 25-project json listing",
    diagnostic: `measured p95 json ${TEMPLATE_OPEN}jsonP95.toFixed(2)} ms exceeds budget 500 ms (declared timeout ${TEMPLATE_OPEN}PROJECTS_PERFORMANCE_TIMEOUT_MS} ms)`,
  },
  {
    caseId: "TC-PROJ-037",
    suite: PROJECTS_PERFORMANCE_SUITE,
    metric: "200-entry-list-p95",
    budgetMs: 4_000,
    budgetLiteral: "4_000",
    samples: 10,
    timeoutMs: 120_000,
    timeoutName: "PROJECTS_PERFORMANCE_TIMEOUT_MS",
    sampleRule: "p95 over ten samples for the seeded 200-entry json listing",
    diagnostic: `measured p95 200-entry list ${TEMPLATE_OPEN}samplesP95.toFixed(2)} ms exceeds budget 4_000 ms (declared timeout ${TEMPLATE_OPEN}PROJECTS_PERFORMANCE_TIMEOUT_MS} ms)`,
  },
  {
    caseId: "TC-PROJ-037",
    suite: PROJECTS_PERFORMANCE_SUITE,
    metric: "maintenance-p95",
    budgetMs: 10,
    budgetLiteral: "10",
    samples: 10,
    timeoutMs: 120_000,
    timeoutName: "PROJECTS_PERFORMANCE_TIMEOUT_MS",
    sampleRule: "p95 over ten samples for maintenance index read plus pure fold",
    diagnostic: `measured p95 maintenance ${TEMPLATE_OPEN}maintenanceP95.toFixed(2)} ms exceeds budget 10 ms (declared timeout ${TEMPLATE_OPEN}PROJECTS_PERFORMANCE_TIMEOUT_MS} ms)`,
  },
];

export type Gh661LocalParityInventoryEntry = {
  readonly caseId: string;
  readonly suite: string;
  readonly scope:
    | "dispatch-parity"
    | "watchdog"
    | "deterministic-daemon"
    | "deterministic-projects";
  readonly harnessTimeoutsMs: readonly number[];
  readonly guardsMs: readonly number[];
};

export const GH_661_LOCAL_PARITY_INVENTORY: readonly Gh661LocalParityInventoryEntry[] = [
  {
    caseId: "TC-PARITY-001",
    suite: PARITY_SUITE,
    scope: "dispatch-parity",
    harnessTimeoutsMs: [],
    guardsMs: [30_000, 30_000],
  },
  {
    caseId: "TC-PARITY-002",
    suite: PARITY_SUITE,
    scope: "dispatch-parity",
    harnessTimeoutsMs: [],
    guardsMs: [30_000, 30_000, 30_000],
  },
  {
    caseId: "TC-PARITY-003",
    suite: PARITY_SUITE,
    scope: "dispatch-parity",
    harnessTimeoutsMs: [60_000],
    guardsMs: [],
  },
  {
    caseId: "TC-PARITY-004",
    suite: PARITY_SUITE,
    scope: "dispatch-parity",
    harnessTimeoutsMs: [],
    guardsMs: [30_000, 30_000, 30_000],
  },
  {
    caseId: "TC-PARITY-005",
    suite: PARITY_SUITE,
    scope: "dispatch-parity",
    harnessTimeoutsMs: [60_000],
    guardsMs: [30_000],
  },
  {
    caseId: "TC-WATCHDOG-060",
    suite: WATCHDOG_SUITE,
    scope: "watchdog",
    harnessTimeoutsMs: [],
    guardsMs: [30_000, 30_000, 30_000, 30_000, 30_000],
  },
  {
    caseId: DETERMINISTIC_STOP_CASE_ID,
    suite: DAEMON_COMPANION_SUITE,
    scope: "deterministic-daemon",
    harnessTimeoutsMs: [],
    guardsMs: [30_000, 30_000],
  },
  {
    caseId: DETERMINISTIC_PROJECTS_CASE_ID,
    suite: PROJECTS_COMPANION_SUITE,
    scope: "deterministic-projects",
    harnessTimeoutsMs: [],
    guardsMs: [60_000, 30_000],
  },
];

const guardDeclarations = (source: string): readonly number[] =>
  [...source.matchAll(/\}, (\d+)_000\);/g)].map((match) => Number(match[1] ?? "0") * 1_000);

const SKIP_PATTERN = /test\.(skip|todo|only)|skipIf\(|\.skip\(/;

describe("GH-661 assertion inventory and preservation of TC-DAEMON-121 and TC-PROJ-037", () => {
  test("TC-01 inventories every real latency assertion by case ID with unchanged budgets, sample rules, harness timeouts and diagnostics", () => {
    const daemonEntries = GH_661_LATENCY_ASSERTION_INVENTORY.filter(
      (entry) => entry.caseId === "TC-DAEMON-121",
    );
    const projectsEntries = GH_661_LATENCY_ASSERTION_INVENTORY.filter(
      (entry) => entry.caseId === "TC-PROJ-037",
    );
    expect(
      daemonEntries.map((entry) => [
        entry.metric,
        entry.budgetMs,
        entry.samples,
        entry.timeoutMs,
        entry.suite,
      ]),
    ).toEqual([
      ["cancellation", 250, 5, 60_000, DAEMON_LATENCY_SUITE],
      ["stop", 1_000, 5, 60_000, DAEMON_LATENCY_SUITE],
    ]);
    expect(
      projectsEntries.map((entry) => [
        entry.metric,
        entry.budgetMs,
        entry.samples,
        entry.timeoutMs,
        entry.suite,
      ]),
    ).toEqual([
      ["text-p95", 500, 10, 120_000, PROJECTS_PERFORMANCE_SUITE],
      ["json-p95", 500, 10, 120_000, PROJECTS_PERFORMANCE_SUITE],
      ["200-entry-list-p95", 4_000, 10, 120_000, PROJECTS_PERFORMANCE_SUITE],
      ["maintenance-p95", 10, 10, 120_000, PROJECTS_PERFORMANCE_SUITE],
    ]);
    expect(GH_661_LATENCY_ASSERTION_INVENTORY).toHaveLength(6);

    const daemonSource = read(DAEMON_LATENCY_SUITE);
    expect(daemonSource).toContain("const DAEMON_STOP_LATENCY_TIMEOUT_MS = 60_000;");
    expect(daemonSource).toContain("for (let iteration = 0; iteration < 5; iteration += 1)");
    expect(daemonSource).toContain("createNodeClock()");
    expect(daemonSource).toContain(
      `createMountHarness({ label: \`stop-121-${TEMPLATE_OPEN}iteration}\` })`,
    );
    expect(daemonSource).toContain("samples: 5");
    expect(daemonSource).toContain("expect(cancellations).toHaveLength(5)");
    expect(daemonSource).toContain("expect(stops).toHaveLength(5)");
    expect(daemonSource).toContain('expect(terminalRecords).toEqual(["released", "released"');
    expect(daemonSource).toContain(
      "cancellations.push((observed ?? Number.POSITIVE_INFINITY) - t0)",
    );
    expect(daemonSource).toContain("stops.push(performance.now() - t0)");
    expect((daemonSource.match(/toBeLessThanOrEqual\(/g) ?? []).length).toBe(2);
    expect((daemonSource.match(/DAEMON_STOP_LATENCY_TIMEOUT_MS,/g) ?? []).length).toBe(1);
    expect((daemonSource.match(/test\(/g) ?? []).length).toBe(1);
    expect(daemonSource).not.toMatch(SKIP_PATTERN);
    for (const entry of daemonEntries) {
      expect(daemonSource).toContain(entry.diagnostic);
      expect(daemonSource).toContain(`toBeLessThanOrEqual(${entry.budgetLiteral})`);
      expect(entry.timeoutName).toBe("DAEMON_STOP_LATENCY_TIMEOUT_MS");
    }

    const projectsSource = read(PROJECTS_PERFORMANCE_SUITE);
    expect(projectsSource).toContain("const PROJECTS_PERFORMANCE_TIMEOUT_MS = 120_000;");
    expect(projectsSource).toContain("Math.ceil(sorted.length * 0.95) - 1");
    expect(
      (projectsSource.match(/for \(let sample = 0; sample < 10; sample \+= 1\)/g) ?? []).length,
    ).toBe(3);
    expect(projectsSource).toContain("// Warm-up, then ten samples of each projection.");
    expect(projectsSource).toContain("Array.from({ length: 200 }");
    expect(projectsSource).toContain("expect(hostIndexEntriesOf(host.hostRoot)).toHaveLength(25)");
    expect(projectsSource).toContain("expect(data.projects).toHaveLength(200)");
    expect(projectsSource).toContain("expect(data.hostIndexRevision).toBe(5)");
    expect(projectsSource).toContain("expect(hostIndexRevisionOf(host.hostRoot)).toBe(5)");
    expect(projectsSource).toContain(
      "expect(measured.value.next === undefined || measured.value.revision === 6).toBe(true)",
    );
    expect((projectsSource.match(/toBeLessThanOrEqual\(500\)/g) ?? []).length).toBe(2);
    expect((projectsSource.match(/toBeLessThanOrEqual\(4_000\)/g) ?? []).length).toBe(1);
    expect((projectsSource.match(/toBeLessThanOrEqual\(10\)/g) ?? []).length).toBe(1);
    // Four latency budgets plus the one functional maintenance write bound.
    expect((projectsSource.match(/toBeLessThanOrEqual\(/g) ?? []).length).toBe(5);
    expect((projectsSource.match(/PROJECTS_PERFORMANCE_TIMEOUT_MS,/g) ?? []).length).toBe(2);
    expect((projectsSource.match(/test\(/g) ?? []).length).toBe(2);
    expect(projectsSource).not.toMatch(SKIP_PATTERN);
    for (const entry of projectsEntries) {
      expect(projectsSource).toContain(entry.diagnostic);
      expect(projectsSource).toContain(`toBeLessThanOrEqual(${entry.budgetLiteral})`);
      expect(entry.timeoutName).toBe("PROJECTS_PERFORMANCE_TIMEOUT_MS");
    }
  }, 30_000);
});

describe("GH-661 local parity inventory keeps dispatch parity, watchdog and deterministic semantics local", () => {
  test("TC-02 lists every kept case ID and guard and a planted behaviour regression names the regressed case", () => {
    expect(
      GH_661_LOCAL_PARITY_INVENTORY.map((entry) => [
        entry.caseId,
        entry.scope,
        entry.guardsMs,
        entry.harnessTimeoutsMs,
      ]),
    ).toEqual([
      ["TC-PARITY-001", "dispatch-parity", [30_000, 30_000], []],
      ["TC-PARITY-002", "dispatch-parity", [30_000, 30_000, 30_000], []],
      ["TC-PARITY-003", "dispatch-parity", [], [60_000]],
      ["TC-PARITY-004", "dispatch-parity", [30_000, 30_000, 30_000], []],
      ["TC-PARITY-005", "dispatch-parity", [30_000], [60_000]],
      ["TC-WATCHDOG-060", "watchdog", [30_000, 30_000, 30_000, 30_000, 30_000], []],
      [DETERMINISTIC_STOP_CASE_ID, "deterministic-daemon", [30_000, 30_000], []],
      [DETERMINISTIC_PROJECTS_CASE_ID, "deterministic-projects", [60_000, 30_000], []],
    ]);
    for (const entry of GH_661_LOCAL_PARITY_INVENTORY) {
      expect(existsSync(join(ROOT, entry.suite)), entry.suite).toBe(true);
      expect(read(entry.suite)).toContain(entry.caseId);
      for (const guard of [...entry.guardsMs, ...entry.harnessTimeoutsMs]) {
        expect(guard).toBeGreaterThanOrEqual(30_000);
      }
    }

    const paritySource = read(PARITY_SUITE);
    expect(
      [...paritySource.matchAll(/describe\("(TC-PARITY-00[1-5]) /g)].map((match) => match[1] ?? ""),
    ).toEqual([
      "TC-PARITY-001",
      "TC-PARITY-002",
      "TC-PARITY-003",
      "TC-PARITY-004",
      "TC-PARITY-005",
    ]);
    const parityEntries = GH_661_LOCAL_PARITY_INVENTORY.filter(
      (entry) => entry.scope === "dispatch-parity",
    );
    expect(parityEntries.flatMap((entry) => entry.guardsMs)).toEqual(
      guardDeclarations(paritySource),
    );
    expect((paritySource.match(/timeout: 60_000/g) ?? []).length).toBe(2);
    expect(parityEntries.flatMap((entry) => entry.harnessTimeoutsMs)).toEqual([60_000, 60_000]);
    expect(paritySource).not.toMatch(SKIP_PATTERN);
    expect(paritySource).toContain('test("the planted controls fail by name"');
    expect(paritySource).toContain("proof boundary drift:");

    const watchdogSource = read(WATCHDOG_SUITE);
    expect(watchdogSource).toContain('describe("TC-WATCHDOG-060 ');
    expect(guardDeclarations(watchdogSource)).toEqual([30_000, 30_000, 30_000, 30_000, 30_000]);
    expect(watchdogSource).not.toMatch(SKIP_PATTERN);

    const daemonCompanion = read(DAEMON_COMPANION_SUITE);
    expect(daemonCompanion).toContain(
      "TC-DAEMON-121 deterministic daemon cancellation/release semantics",
    );
    expect(daemonCompanion).toContain(
      "a planted release regression fails naming the regressed case",
    );
    expect(daemonCompanion).not.toMatch(
      /performance\.now|Date\.now|setTimeout|toBeLessThanOrEqual/,
    );
    expect(daemonCompanion).not.toMatch(SKIP_PATTERN);
    expect(guardDeclarations(daemonCompanion)).toEqual([30_000, 30_000]);

    const projectsCompanion = read(PROJECTS_COMPANION_SUITE);
    expect(projectsCompanion).toContain(
      "TC-PROJ-037 deterministic projects list and maintenance semantics",
    );
    expect(projectsCompanion).toContain(
      "a planted projects regression fails naming the regressed case",
    );
    expect(projectsCompanion).not.toMatch(
      /performance\.now|Date\.now|setTimeout|toBeLessThanOrEqual/,
    );
    expect(projectsCompanion).not.toMatch(SKIP_PATTERN);
    expect(guardDeclarations(projectsCompanion)).toEqual([60_000, 30_000]);

    // The kept local suites stay in the local battery: never on a dedicated-CI-only
    // exclusion list when one exists, and the companion suites run in the main child.
    expect([...WALL_CLOCK_BUDGET_SUITES]).toContain(PARITY_SUITE);
    const toolSource = sourceOfTool();
    const dedicatedMatch =
      /export const DEDICATED_CI_ONLY_SUITES(?:\s*:\s*[^=]+)?\s*=\s*\[([\s\S]*?)\];/.exec(
        toolSource,
      );
    const dedicatedSuites =
      dedicatedMatch === null
        ? []
        : [...(dedicatedMatch[1] ?? "").matchAll(/"([^"]+)"/g)].map((match) => match[1] ?? "");
    for (const entry of GH_661_LOCAL_PARITY_INVENTORY) {
      expect(dedicatedSuites).not.toContain(entry.suite);
    }
    for (const companionSuite of [
      WATCHDOG_SUITE,
      DAEMON_COMPANION_SUITE,
      PROJECTS_COMPANION_SUITE,
    ]) {
      expect([...WALL_CLOCK_BUDGET_SUITES]).not.toContain(companionSuite);
      expect(dedicatedSuites).not.toContain(companionSuite);
    }

    const plantedStop: DeterministicStopSummary = {
      samples: 5,
      failed: false,
      failureCode: undefined,
      cancelledObserved: true,
      terminalOperations: ["released", "released", "released", "released", "immediate-stop"],
      releaseReasons: ["drain", "drain", "drain", "drain", "drain"],
      detachedLanes: 5,
      signalsRegisteredAfter: 0,
    };
    const stopViolations = deterministicStopViolations(plantedStop);
    expect(stopViolations).toHaveLength(1);
    expect(stopViolations[0]).toContain(DETERMINISTIC_STOP_CASE_ID);
    expect(stopViolations[0]).toContain("durable release records were");

    const plantedProjects: ProjectsListMaintenanceObservation = {
      allExitCodesZero: true,
      hostIndexEntries25: 25,
      projectsListed25: 25,
      seededProjectsListed: 199,
      seededRevision: 5,
      hostIndexRevision: 5,
      maintenanceNextDefined: false,
      maintenanceRevision: 6,
      queueListReads: 1,
      queueListWrites: 1,
      listWritesDelta: 1,
      foldSourceHasRuntimeIo: false,
    };
    const projectsViolations = projectsSemanticsViolations(plantedProjects);
    expect(
      projectsViolations.some((violation) =>
        violation.startsWith(`${DETERMINISTIC_PROJECTS_CASE_ID}: seeded projects listed`),
      ),
    ).toBe(true);
    expect(
      projectsViolations.some((violation) =>
        violation.startsWith(`${DETERMINISTIC_PROJECTS_CASE_ID}: list path maintenance writes`),
      ),
    ).toBe(true);
  }, 30_000);
});

const GH_661_WALL_CLOCK_JOB_ID = "ts-wall-clock-budgets";
const GH_661_WALL_CLOCK_DISPLAY_NAME = "TS wall-clock latency budgets";
const GH_661_EVIDENCE_PATH =
  "doc/changes/2026-12/2026-12-23--GH-661--required-ci-wall-clock-budgets/wall-clock-ci-evidence.md";
const GH_661_PIN_PATH = "tests/fixtures/pins/workflow-topology.json";
const GH_661_BRANCH_DECISION = /branch decision:\s*\(([ab])\)/i;

const gh661BranchDecision = (): "a" | "b" | undefined => {
  const match = GH_661_BRANCH_DECISION.exec(read(GH_661_EVIDENCE_PATH));
  const token = match?.[1]?.toLowerCase();
  return token === "a" || token === "b" ? token : undefined;
};

const gh661ExpectedJobNames = (): readonly string[] => {
  const result = readCiWorkflowJobNames({
    baseDirectory: ROOT,
    fs: {
      exists: (path) => existsSync(path),
      readText: (path) => readFileSync(path, "utf8"),
    },
  });
  expect(result.outcome).toBe("read");
  return result.names;
};

const gh661Facts = (
  runs: readonly ReturnType<typeof run>[],
  expected: readonly string[],
): ReturnType<typeof baseFacts> => {
  const facts = clone(baseFacts());
  facts.workflow = { outcome: "read", names: [...expected] };
  facts.checkRuns = { ok: true, value: { items: [...runs], pageItemCount: runs.length } };
  return facts;
};

const gh661CiGate = (facts: ReturnType<typeof baseFacts>) => evaluateVerifyGates(facts).gates[1];

describe("GH-661 landing fixtures for the dedicated wall-clock CI job", () => {
  const evidence = read(GH_661_EVIDENCE_PATH);
  const decision = gh661BranchDecision();
  const expected = gh661ExpectedJobNames();
  const dedicatedPresent = expected.includes(GH_661_WALL_CLOCK_DISPLAY_NAME);

  test("the evidence decision, job identity and ci.yml expected-name set agree", () => {
    expect(decision).toBeDefined();
    expect(evidence).toContain(GH_661_WALL_CLOCK_JOB_ID);
    expect(evidence).toContain(GH_661_WALL_CLOCK_DISPLAY_NAME);
    if (decision === "a") {
      expect(dedicatedPresent).toBe(true);
      const fanInPresent = expected.includes("TS required CI fan-in");
      expect(expected).toHaveLength(fanInPresent ? 27 : 26);
      expect(expected.filter((name) => name === GH_661_WALL_CLOCK_DISPLAY_NAME)).toHaveLength(1);
    } else {
      expect(decision).toBe("b");
      expect(dedicatedPresent).toBe(false);
      expect(expected).toHaveLength(25);
    }
  }, 30_000);

  test("when the dedicated job is present, red, absent, skipped, cancelled and stale or unresolved head runs block landing", () => {
    if (!dedicatedPresent) {
      const pin = JSON.parse(read(GH_661_PIN_PATH)) as {
        readonly workflows: Readonly<Record<string, { readonly jobs: readonly string[] }>>;
      };
      const ciDocument = parseYaml(read(CI)) as { jobs?: Record<string, unknown> };
      const liveIds = Object.keys(ciDocument.jobs ?? {}).sort();
      expect(liveIds).toHaveLength(25);
      expect(pin.workflows["ci.yml"]?.jobs).toHaveLength(25);
      expect([...(pin.workflows["ci.yml"]?.jobs ?? [])].sort()).toEqual(liveIds);
      expect(expected).not.toContain(GH_661_WALL_CLOCK_DISPLAY_NAME);
      const green = gh661CiGate(
        gh661Facts(
          expected.map((name) => run(name, "succeeded")),
          expected,
        ),
      );
      expect(green?.verdict).toBe("pass");
      expect(green?.reason).toBe("ci-green");
      return;
    }

    expect(decision).toBe("a");
    const greenRuns = expected.map((name) => run(name, "succeeded"));

    const green = gh661CiGate(gh661Facts(greenRuns, expected));
    expect(green?.verdict).toBe("pass");
    expect(green?.reason).toBe("ci-green");

    const redRuns = expected.map((name) =>
      run(name, name === GH_661_WALL_CLOCK_DISPLAY_NAME ? "failed" : "succeeded"),
    );
    const red = gh661CiGate(gh661Facts(redRuns, expected));
    expect(red?.verdict).toBe("fail");
    expect(red?.reason).toBe("ci-failed");
    expect(red?.citation.names.find((entry) => entry.kind === "failed-jobs")?.values).toContain(
      GH_661_WALL_CLOCK_DISPLAY_NAME,
    );

    const absentRuns = expected
      .filter((name) => name !== GH_661_WALL_CLOCK_DISPLAY_NAME)
      .map((name) => run(name, "succeeded"));
    const absent = gh661CiGate(gh661Facts(absentRuns, expected));
    expect(absent?.verdict).toBe("fail");
    expect(absent?.reason).toBe("ci-missing-jobs");
    expect(absent?.citation.names.find((entry) => entry.kind === "missing-jobs")?.values).toContain(
      GH_661_WALL_CLOCK_DISPLAY_NAME,
    );

    const skippedRuns = expected.map((name) => run(name, "skipped"));
    const skipped = gh661CiGate(gh661Facts(skippedRuns, expected));
    expect(skipped?.verdict).toBe("fail");
    expect(skipped?.reason).toBe("ci-all-skipped");

    const cancelledRuns = expected.map((name) =>
      run(name, name === GH_661_WALL_CLOCK_DISPLAY_NAME ? "canceled" : "succeeded"),
    );
    const cancelled = gh661CiGate(gh661Facts(cancelledRuns, expected));
    expect(cancelled?.verdict).toBe("fail");
    expect(cancelled?.reason).toBe("ci-canceled");

    const mismatched = gh661Facts(greenRuns, expected);
    mismatched.deliveryRequestDetail = {
      ok: true,
      value: { request: request({ sourceHeadSha: "2".repeat(40) }) },
    };
    const parityGate = evaluateVerifyGates(mismatched).gates[2];
    expect(parityGate?.verdict).toBe("fail");
    expect(parityGate?.reason).toBe("parity-mismatched");

    const unresolved = gh661Facts(greenRuns, expected);
    unresolved.deliveryRequestDetail = { ok: false, reason: "not-found" };
    unresolved.checkRuns = { ok: false, reason: "not-attempted" };
    const unresolvedGates = evaluateVerifyGates(unresolved).gates;
    expect(unresolvedGates[1]?.verdict).toBe("fail");
    expect(unresolvedGates[1]?.reason).toBe("head-unresolved");
    expect(unresolvedGates[2]?.verdict).toBe("fail");
    expect(unresolvedGates[2]?.reason).toBe("head-unresolved");
  }, 30_000);
});

describe("GH-661 pinned evidence and branch transfer checks", () => {
  test("wall-clock-ci-evidence.md carries the evaluated SHA, linked reference and seeded-delay runs and the branch decision", () => {
    const evidence = read(GH_661_EVIDENCE_PATH);
    expect(gh661BranchDecision()).toBe("a");
    expect(evidence).toContain("d035771a2dbe29f811ed8f66d171766fe6225833");
    expect(evidence).toContain("51460143007");
    expect(evidence).toContain(
      "https://github.com/juliusz-cwiakalski/agentic-delivery-os/actions/runs/51460143007",
    );
    expect(evidence).toContain("51463026710");
    expect(evidence).toContain(
      "https://github.com/juliusz-cwiakalski/agentic-delivery-os/actions/runs/51463026710",
    );
    expect(evidence).toContain("51465548763");
    expect(evidence).toContain(
      "https://github.com/juliusz-cwiakalski/agentic-delivery-os/actions/runs/51465548763",
    );
    expect(evidence).toContain(
      "measured maximum cancellation 635.33 ms exceeds budget 250 ms (declared timeout 60000 ms)",
    );
    expect(evidence).toContain("Branch decision: (a) Transfer");
    expect(evidence).toContain("Transfer decision: (a) transfer applied");
  }, 30_000);

  test("branch (a) runs, pins and local exclusion agree and the local kept guards stay local", () => {
    expect(gh661BranchDecision()).toBe("a");
    expect([...DEDICATED_CI_ONLY_SUITES]).toEqual([
      DAEMON_LATENCY_SUITE,
      PROJECTS_PERFORMANCE_SUITE,
    ]);
    expect([...WALL_CLOCK_BUDGET_SUITES]).toEqual([PARITY_SUITE]);
    expect([...wallClockIgnorePatterns()]).toEqual([
      ...BUNFIG_IGNORE_PATTERNS,
      ...WALL_CLOCK_BUDGET_SUITES,
      ...DEDICATED_CI_ONLY_SUITES,
    ]);
    expect([...batteryIgnorePatterns()]).toEqual([
      ...BUNFIG_IGNORE_PATTERNS,
      ...WALL_CLOCK_BUDGET_SUITES,
      ...DEDICATED_CI_ONLY_SUITES,
      ...PARALLEL_ISOLATED_SUITES,
    ]);
    const ignoreArguments = wallClockIgnorePatterns().map(
      (pattern) => `${PATH_IGNORE_PATTERNS_FLAG}=${pattern}`,
    );
    for (const suite of DEDICATED_CI_ONLY_SUITES) {
      expect(ignoreArguments).toContain(`${PATH_IGNORE_PATTERNS_FLAG}=${suite}`);
    }
    const runSource = runBatterySource();
    const finalBlock = runSource.slice(
      runSource.indexOf("const finalChildArguments ="),
      runSource.indexOf("const finalChild = await childRunner"),
    );
    expect(finalBlock).toContain("...WALL_CLOCK_BUDGET_SUITES");
    expect(finalBlock).not.toContain("DEDICATED_CI_ONLY_SUITES");
    const affectedSource = runAffectedSource();
    expect(affectedSource).toContain(
      "!(DEDICATED_CI_ONLY_SUITES as readonly string[]).includes(suite)",
    );
    const affectedFinalStart = affectedSource.indexOf("const finalArguments =");
    const affectedFinalBlock = affectedSource.slice(
      affectedFinalStart,
      affectedSource.indexOf("const finalChild = await childRunner", affectedFinalStart),
    );
    expect(affectedFinalBlock).toContain("...budgetRemainder");
    expect(affectedFinalBlock).not.toContain("DEDICATED_CI_ONLY_SUITES");

    const expected = gh661ExpectedJobNames();
    expect(expected).toContain(GH_661_WALL_CLOCK_DISPLAY_NAME);
    expect(expected).toHaveLength(expected.includes("TS required CI fan-in") ? 27 : 26);
    const ciDocument = parseYaml(read(CI)) as { jobs?: Record<string, unknown> };
    expect(Object.keys(ciDocument.jobs ?? {})).toContain(GH_661_WALL_CLOCK_JOB_ID);
    const pin = JSON.parse(read(GH_661_PIN_PATH)) as {
      readonly workflows: Readonly<Record<string, { readonly jobs: readonly string[] }>>;
    };
    expect(pin.workflows["ci.yml"]?.jobs).toHaveLength(
      pin.workflows["ci.yml"]?.jobs.includes("ts-fan-in") === true ? 27 : 26,
    );
    expect(pin.workflows["ci.yml"]?.jobs).toContain(GH_661_WALL_CLOCK_JOB_ID);

    expect([...WALL_CLOCK_BUDGET_SUITES]).toContain(PARITY_SUITE);
    for (const kept of [WATCHDOG_SUITE, DAEMON_COMPANION_SUITE, PROJECTS_COMPANION_SUITE]) {
      expect([...WALL_CLOCK_BUDGET_SUITES]).not.toContain(kept);
      expect([...DEDICATED_CI_ONLY_SUITES]).not.toContain(kept);
      expect([...batteryIgnorePatterns()]).not.toContain(kept);
    }
  }, 30_000);
});

describe("TC-16 characterization baseline: resources unset leaves the tier runner inert", () => {
  test("the tier runner usage output and exit stay unchanged and create no resource file", () => {
    mkdirSync(join(ROOT, "tmp/tmpdir"), { recursive: true });
    const root = mkdtempSync(join(ROOT, "tmp/tmpdir/gh593-tier-baseline-"));
    try {
      const result = spawnSync("bun", ["run", "scripts/gate/tier.ts"], {
        cwd: ROOT,
        encoding: "utf8",
        timeout: 30_000,
      });
      expect(result.status).toBe(1);
      expect(result.stderr).toBe("tier.ts: usage: bun run scripts/gate/tier.ts <fast|full>\n");
      expect(readdirSync(ROOT)).not.toContain("resource-accounting");
      expect(readdirSync(root)).toEqual([]);
      expect(existsSync(join(root, "resource-accounting"))).toBe(false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);
});

describe("GH-593 TC-14 exported tier seam records bounded gate and step spans", () => {
  const HEAD = "a".repeat(40);
  const FORBIDDEN_KEY =
    /^(?:pid|argv|args|command|env|environment|prompt|transcript|diff|credential|credentials)$/u;
  const tierDocument = (enabled: boolean): unknown => ({
    verify: {
      tiers: {
        fast: declaredTierNode("fast"),
        full: declaredTierNode("full"),
      },
    },
    resources: { enabled },
  });
  const harness = async (
    tier: "fast" | "full",
    enabled: boolean,
    options: {
      readonly failingSeams?: boolean;
      readonly failingClock?: boolean;
    } = {},
  ) => {
    const spans: ResourceSpanRecord[] = [];
    const sampler = { begin: 0, end: 0 };
    const spawned: { stepId: string; argv: readonly string[] }[] = [];
    const lines: string[] = [];
    let tick = 1000;
    const outcome = await runTier(tier, {
      configDocument: tierDocument(enabled),
      spawnStep: (input) => {
        spawned.push({ stepId: input.stepId, argv: input.argv });
        return { exitCode: 0 };
      },
      clock: () => {
        if (options.failingClock) throw new Error("clock failed");
        tick += 10;
        return tick;
      },
      sink: (record) => {
        if (options.failingSeams) throw new Error("sink append failed");
        if (record.schemaVersion === "delivery.resource.span.v1") spans.push(record);
      },
      sampler: {
        beginSpan: () => {
          if (options.failingSeams) throw new Error("sampler begin failed");
          sampler.begin += 1;
        },
        endSpan: () => {
          if (options.failingSeams) throw new Error("sampler end failed");
          sampler.end += 1;
        },
      },
      changeRef: "GH-593",
      headSha: HEAD,
      write: (line) => lines.push(line),
      writeError: () => undefined,
    });
    return { outcome, spans, sampler, spawned, lines };
  };

  test("fast and full runs each record one gate span plus one closed child per declared step with no raw argv", async () => {
    for (const [tier, expectedIds] of [
      ["fast", FAST_TIER_STEP_IDS],
      ["full", GATE_CHAIN_STEP_IDS],
    ] as const) {
      const { outcome, spans, sampler, spawned } = await harness(tier, true);
      expect(outcome.exitCode).toBe(0);
      expect(spawned.map((entry) => entry.stepId)).toEqual([...expectedIds]);
      const gate = spans.find((span) => span.kind === "gate");
      expect(gate).toBeDefined();
      if (gate === undefined) continue;
      expect(gate).toMatchObject({
        schemaVersion: "delivery.resource.span.v1",
        kind: "gate",
        gateId: "tier",
        changeRef: "GH-593",
        headSha: HEAD,
        tier,
        status: "closed",
      });
      expect(Number.isFinite(gate.startedAtMs)).toBe(true);
      expect(gate.endedAtMs).toBeGreaterThanOrEqual(gate.startedAtMs);
      const children = spans.filter((span) => span.kind === "gate-step");
      expect(children).toHaveLength(expectedIds.length);
      expect(children.map((child) => child.stepId)).toEqual([...expectedIds]);
      for (const child of children) {
        expect(child).toMatchObject({
          kind: "gate-step",
          gateId: "tier",
          changeRef: "GH-593",
          headSha: HEAD,
          tier,
          parentSpanId: gate.spanId,
          status: "closed",
        });
        expect(Number.isFinite(child.startedAtMs)).toBe(true);
        expect(child.endedAtMs).toBeGreaterThanOrEqual(child.startedAtMs);
        expect(Object.keys(child).some((key) => FORBIDDEN_KEY.test(key))).toBe(false);
      }
      expect(spans).toHaveLength(expectedIds.length + 1);
      expect(sampler).toEqual({ begin: expectedIds.length + 1, end: expectedIds.length + 1 });
      const serialized = JSON.stringify(spans);
      expect(serialized).not.toContain('"argv"');
      expect(serialized).not.toContain('"pid"');
      expect(serialized).not.toContain('"prompt"');
      expect(serialized).not.toContain("pnpm");
      expect(serialized).not.toContain("bun");
      expect(serialized).not.toContain("--max-concurrency");
    }
  }, 30_000);

  test("disabled config starts no sampler and keeps output/exit identical; clock or seam failure is non-gating", async () => {
    const baseline = await harness("fast", false);
    expect(baseline.outcome.exitCode).toBe(0);
    expect(baseline.spans).toEqual([]);
    expect(baseline.sampler).toEqual({ begin: 0, end: 0 });
    expect(baseline.lines).toHaveLength(11);

    const active = await harness("fast", true);
    expect(active.outcome.exitCode).toBe(0);
    expect(active.lines).toEqual(baseline.lines);

    const failedSeams = await harness("fast", true, { failingSeams: true });
    expect(failedSeams.outcome.exitCode).toBe(0);
    expect(failedSeams.outcome.steps).toEqual(active.outcome.steps);
    expect(failedSeams.lines).toEqual(baseline.lines);

    const failedClock = await harness("fast", true, { failingClock: true });
    expect(failedClock.outcome.exitCode).toBe(0);
    expect(failedClock.spans).toEqual([]);
    expect(failedClock.sampler).toEqual({ begin: 0, end: 0 });
    expect(failedClock.lines).toHaveLength(11);
  }, 30_000);
});

describe("GH-593 TC-14 production tier entry records real spans and samples with epoch instants", () => {
  const workingNameOfRepo = (): string => {
    const configDirectory = readdirSync(ROOT, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && existsSync(join(ROOT, entry.name, "config.yaml")))
      .map((entry) => entry.name)
      .sort()
      .find((name) => name.startsWith("."));
    return (configDirectory ?? ".jaiship").replace(/^\./u, "");
  };
  const withStateRoot = async <T>(stateHostRoot: string, body: () => Promise<T>): Promise<T> => {
    const brand = resolveBrandIdentity({ workingName: workingNameOfRepo() });
    if (!brand.ok) throw new Error("the repository identity did not resolve");
    const key = `${brand.value.environmentPrefix}STATE_DIR`;
    const previous = process.env[key];
    process.env[key] = stateHostRoot;
    try {
      return await body();
    } finally {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    }
  };

  test("enabled production run persists real spans and samples; disabled creates nothing", async () => {
    if (process.env.GH467_MUTATION_BATTERY === "1") return;
    mkdirSync(join(ROOT, "tmp/tmpdir"), { recursive: true });
    const stateRoot = mkdtempSync(join(ROOT, "tmp/tmpdir/gh593-tier-prod-state-"));
    const parsedConfig = parseYaml(read(".jaiship/config.yaml")) as Record<string, unknown>;
    try {
      const outcome = await withStateRoot(stateRoot, async () => {
        const resolvedStateRoot = resolveProductionStateRoot(ROOT);
        const enabledDocument = {
          ...parsedConfig,
          resources: { enabled: true, sampleIntervalMs: 10 },
        };
        const on = await runTier("fast", {
          cwd: ROOT,
          configDocument: enabledDocument,
          spawnStep: async () => {
            await new Promise((resolve) => setTimeout(resolve, 25));
            return { exitCode: 0 };
          },
          changeRef: "GH-593",
          headSha: "c".repeat(40),
          write: () => undefined,
          writeError: () => undefined,
        });
        expect(resolvedStateRoot).toBeDefined();
        if (resolvedStateRoot === undefined) return on;
        const sink = resourceAccountingFilePath(resolvedStateRoot, "GH-593");
        const text = readFileSync(sink, "utf8");
        const lines = text
          .trim()
          .split("\n")
          .map((line) => JSON.parse(line) as Record<string, unknown>);
        const spans = lines.filter(
          (line) => line.schemaVersion === RESOURCE_SPAN_SCHEMA_ID,
        ) as unknown as ResourceSpanRecord[];
        const samples = lines.filter((line) => line.schemaVersion === RESOURCE_SAMPLE_SCHEMA_ID);
        expect(spans).toHaveLength(FAST_TIER_STEP_IDS.length + 1);
        const gate = spans.find((span) => span.kind === "gate");
        expect(gate).toMatchObject({ gateId: "tier", tier: "fast", status: "closed" });
        expect(gate?.startedAtMs ?? 0).toBeGreaterThan(1_000_000_000_000);
        expect(gate?.endedAtMs ?? 0).toBeGreaterThanOrEqual(gate?.startedAtMs ?? 0);
        expect(samples.length).toBeGreaterThan(0);
        for (const sample of samples) {
          const start = sample.intervalStartMs as number;
          const end = sample.intervalEndMs as number;
          expect(start).toBeGreaterThan(1_000_000_000_000);
          expect(end).toBeGreaterThan(start);
        }
        const joined = joinResourceSamples(spans, samples as unknown as ResourceSampleRecord[]);
        const gateJoined = joined.find((entry) => entry.span.spanId === gate?.spanId);
        expect(gateJoined).toMatchObject({ coverage: "complete", status: "measured" });
        expect(gateJoined?.facts).toBeDefined();
        const children = spans.filter((span) => span.kind === "gate-step");
        let childCpuTotal = 0;
        for (const child of children) {
          const childJoined = joined.find((entry) => entry.span.spanId === child.spanId);
          expect(childJoined?.coverage).toBe("complete");
          expect(childJoined?.facts).toBeDefined();
          childCpuTotal += childJoined?.facts?.cpuTimeDeltaMs ?? 0;
        }
        expect(joined.some((entry) => entry.coverage === "shared")).toBe(false);
        expect(gateJoined?.facts?.cpuTimeDeltaMs ?? 0).toBeGreaterThanOrEqual(childCpuTotal);
        expect(statSync(sink).mode & 0o777).toBe(0o600);
        return on;
      });
      expect(outcome.exitCode).toBe(0);
      expect(outcome.steps).toHaveLength(FAST_TIER_STEP_IDS.length);

      const offStateRoot = mkdtempSync(join(ROOT, "tmp/tmpdir/gh593-tier-prod-off-"));
      try {
        await withStateRoot(offStateRoot, async () => {
          const offDocument = {
            ...parsedConfig,
            resources: { enabled: false },
          };
          const off = await runTier("fast", {
            cwd: ROOT,
            configDocument: offDocument,
            spawnStep: async () => ({ exitCode: 0 }),
            changeRef: "GH-593",
            write: () => undefined,
            writeError: () => undefined,
          });
          expect(off.exitCode).toBe(0);
          const files = readdirSync(offStateRoot, { recursive: true, withFileTypes: true }).filter(
            (entry) => entry.name.includes("resource-accounting"),
          );
          expect(files).toEqual([]);
        });
      } finally {
        rmSync(offStateRoot, { recursive: true, force: true });
      }
    } finally {
      rmSync(stateRoot, { recursive: true, force: true });
    }
  }, 30_000);
});

describe("GH-593 TC-14 nested gate and step spans, shared overlaps, cap-after-join and unclosed bounds", () => {
  const span = (overrides: Partial<Parameters<typeof buildResourceSpanRecord>[0]>) =>
    buildResourceSpanRecord({
      spanId: "span",
      kind: "gate-step",
      changeRef: "GH-593",
      gateId: "tier",
      startedAtMs: 0,
      endedAtMs: 1000,
      ...overrides,
    });
  const sample = (start: number, end: number, cpu: number, memory: number) =>
    buildResourceSampleRecord({
      intervalStartMs: start,
      intervalEndMs: end,
      cpuTimeDeltaMs: cpu,
      memoryUsedBytes: memory,
    });

  test("nested gate aggregate facts, shared non-ancestor overlaps, pre-cap shared and unclosed non-poisoning", () => {
    const gate = span({ spanId: "gate", kind: "gate", startedAtMs: 0, endedAtMs: 3000 });
    const first = span({
      spanId: "step-1",
      stepId: "lint",
      parentSpanId: "gate",
      startedAtMs: 0,
      endedAtMs: 1000,
    });
    const second = span({
      spanId: "step-2",
      stepId: "typecheck",
      parentSpanId: "gate",
      startedAtMs: 1000,
      endedAtMs: 2000,
    });
    const joined = joinResourceSamples(
      [gate, first, second],
      [sample(0, 1000, 1, 10), sample(1000, 2000, 2, 20), sample(2000, 3000, 3, 30)],
    );
    expect(joined.find((entry) => entry.span.spanId === "gate")).toMatchObject({
      coverage: "complete",
      status: "measured",
      facts: { cpuTimeDeltaMs: 6, memoryUsedBytes: 60 },
    });
    expect(joined.find((entry) => entry.span.spanId === "step-1")).toMatchObject({
      coverage: "complete",
      status: "measured",
      facts: { cpuTimeDeltaMs: 1, memoryUsedBytes: 10 },
    });
    expect(joined.find((entry) => entry.span.spanId === "step-2")).toMatchObject({
      coverage: "complete",
      status: "measured",
      facts: { cpuTimeDeltaMs: 2, memoryUsedBytes: 20 },
    });

    const overlapping = [
      span({ spanId: "sibling-a", startedAtMs: 0, endedAtMs: 2000 }),
      span({ spanId: "sibling-b", startedAtMs: 1000, endedAtMs: 3000 }),
      span({ spanId: "gate-b", kind: "gate", startedAtMs: 1000, endedAtMs: 3000 }),
      span({
        spanId: "worker",
        kind: "worker",
        gateId: undefined,
        startedAtMs: 0,
        endedAtMs: 2000,
      }),
    ];
    const shared = joinResourceSamples(overlapping, [sample(1200, 1800, 4, 40)]);
    for (const entry of shared) {
      expect(entry.coverage).toBe("shared");
      expect(entry.status).toBe("shared");
      expect(entry.facts).toBeUndefined();
    }

    const capped = [
      span({ spanId: "reported", startedAtMs: 0, endedAtMs: 500_000 }),
      ...Array.from({ length: 50 }, (_, index) =>
        span({
          spanId: `middle-${String(index)}`,
          startedAtMs: 1000 + index * 100,
          endedAtMs: 1005 + index * 100,
        }),
      ),
      span({ spanId: "hidden", startedAtMs: 100_000, endedAtMs: 101_000 }),
    ];
    const report = buildResourceReport({
      ref: "GH-593",
      spans: capped,
      samples: [sample(100_000, 101_000, 8, 80)],
    });
    expect(report.state).toBe("present");
    if (report.state !== "present") return;
    expect(report.rows).toHaveLength(50);
    expect(report.truncated).toBe(true);
    expect(report.rows.find((row) => row.spanId === "reported")).toMatchObject({
      coverage: "shared",
      status: "shared",
    });

    const unclosed = span({
      spanId: "unclosed",
      kind: "worker",
      gateId: undefined,
      startedAtMs: 0,
      endedAtMs: undefined,
      status: "unclosed",
    });
    const later = span({ spanId: "later", kind: "gate", startedAtMs: 5000, endedAtMs: 6000 });
    const bounded = joinResourceSamples(
      [unclosed, later],
      [sample(0, 1000, 1, 10), sample(5000, 6000, 2, 20)],
    );
    expect(bounded.find((entry) => entry.span.spanId === "unclosed")).toMatchObject({
      coverage: "partial",
      status: "partial",
      facts: { cpuTimeDeltaMs: 1, memoryUsedBytes: 10 },
    });
    expect(bounded.find((entry) => entry.span.spanId === "later")).toMatchObject({
      coverage: "complete",
      status: "measured",
      facts: { cpuTimeDeltaMs: 2, memoryUsedBytes: 20 },
    });
  }, 30_000);
});

const medianOf = (values: readonly number[]): number => {
  const ordered = [...values].sort((left, right) => left - right);
  const middle = Math.floor(ordered.length / 2);
  if (ordered.length === 0) return 0;
  return ordered.length % 2 === 1
    ? (ordered[middle] ?? 0)
    : ((ordered[middle - 1] ?? 0) + (ordered[middle] ?? 0)) / 2;
};

describe("GH-593 TC-17 real fast-tier off/on overhead and active-only sampling", () => {
  test("the real declared ten-step fast tier runs off and on repeatedly at one head against the real delivered store and production sampler with overhead below 1%", async () => {
    if (process.env.GH467_MUTATION_BATTERY === "1") return;
    mkdirSync(join(ROOT, "tmp/tmpdir"), { recursive: true });
    const configRoot = mkdtempSync(join(ROOT, "tmp/tmpdir/gh593-tier-overhead-"));
    const stateHostRoot = mkdtempSync(join(ROOT, "tmp/tmpdir/gh593-tier-overhead-state-"));
    const FORBIDDEN_KEY =
      /^(?:pid|argv|args|command|env|environment|prompt|transcript|diff|credential|credentials)$/u;
    const configDirectory = readdirSync(ROOT, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && existsSync(join(ROOT, entry.name, "config.yaml")))
      .map((entry) => entry.name)
      .sort()
      .find((name) => name.startsWith("."));
    const workingName = (configDirectory ?? ".jaiship").replace(/^\./u, "");
    const brand = resolveBrandIdentity({ workingName });
    if (!brand.ok) throw new Error("the repository identity did not resolve");
    const stateKey = `${brand.value.environmentPrefix}STATE_DIR`;
    const previousState = process.env[stateKey];
    process.env[stateKey] = stateHostRoot;
    try {
      const headResult = spawnSync("git", ["rev-parse", "HEAD"], {
        cwd: ROOT,
        encoding: "utf8",
      });
      expect(headResult.status).toBe(0);
      const headSha = (headResult.stdout ?? "").trim();
      expect(headSha).toMatch(/^[0-9a-f]{40}$/u);

      const parsedConfig = parseYaml(read(".jaiship/config.yaml")) as Record<string, unknown>;
      const existingResources =
        typeof parsedConfig.resources === "object" &&
        parsedConfig.resources !== null &&
        !Array.isArray(parsedConfig.resources)
          ? (parsedConfig.resources as Record<string, unknown>)
          : {};
      const offConfigPath = join(configRoot, "off.yaml");
      const onConfigPath = join(configRoot, "on.yaml");
      writeFileSync(
        offConfigPath,
        stringifyYaml({ ...parsedConfig, resources: { ...existingResources, enabled: false } }),
        "utf8",
      );
      writeFileSync(
        onConfigPath,
        stringifyYaml({ ...parsedConfig, resources: { ...existingResources, enabled: true } }),
        "utf8",
      );

      const resolvedStateRoot = resolveProductionStateRoot(ROOT);
      expect(resolvedStateRoot).toBeDefined();
      if (resolvedStateRoot === undefined) return;
      const sinkPath = resourceAccountingFilePath(resolvedStateRoot, "GH-593");
      const sinkDirectory = resourceAccountingDirectory(resolvedStateRoot, "GH-593");

      // Production failure is non-gating: an unwritable state location leaves
      // the tier outcome unchanged (real declared steps with an injected stub).
      const impossibleState = mkdtempSync(join(ROOT, "tmp/tmpdir/gh593-tier-unwritable-"));
      const impossibleFile = join(impossibleState, "not-a-directory");
      writeFileSync(impossibleFile, "occupied", "utf8");
      const priorForFailure = process.env[stateKey];
      process.env[stateKey] = join(impossibleFile, "state");
      try {
        const failingOutcome = await runTier("fast", {
          cwd: ROOT,
          configDocument: { ...parsedConfig, resources: { ...existingResources, enabled: true } },
          spawnStep: async () => ({ exitCode: 0 }),
          changeRef: "GH-593",
          headSha,
          write: () => undefined,
          writeError: () => undefined,
        });
        expect(failingOutcome.exitCode).toBe(0);
        expect(failingOutcome.steps).toHaveLength(FAST_TIER_STEP_IDS.length);
      } finally {
        process.env[stateKey] = priorForFailure ?? stateHostRoot;
        rmSync(impossibleState, { recursive: true, force: true });
      }

      const runTierOnce = (configPath: string) =>
        runTier("fast", {
          cwd: ROOT,
          configPath,
          changeRef: "GH-593",
          headSha,
          stepOutput: "ignore",
          write: () => undefined,
          writeError: () => undefined,
        });

      type CollectedSpan = {
        readonly schemaVersion: string;
        readonly spanId?: string;
        readonly kind?: string;
        readonly changeRef?: string;
        readonly gateId?: string;
        readonly headSha?: string;
        readonly tier?: string;
        readonly parentSpanId?: string;
        readonly stepId?: string;
        readonly startedAtMs?: number;
        readonly endedAtMs?: number;
        readonly status?: string;
      };
      type ParsedRecord = {
        readonly schemaVersion?: string;
        readonly intervalStartMs?: number;
        readonly intervalEndMs?: number;
        readonly spanId?: string;
        readonly kind?: string;
      };

      const readAppended = (fromByte: number): ParsedRecord[] => {
        if (!existsSync(sinkPath)) return [];
        const full = readFileSync(sinkPath);
        const appended = full.subarray(fromByte).toString("utf8");
        return appended
          .split("\n")
          .filter((line) => line.trim().length > 0)
          .map((line) => JSON.parse(line) as ParsedRecord);
      };

      // Fill the real delivered sink to its real default maxBytes bound (headroom
      // below one record); maxBytes is never lowered via config override.
      const maxBytes = 16_777_216;
      mkdirSync(sinkDirectory, { recursive: true, mode: 0o700 });
      const fillNow = Date.now();
      const fillLine = `${JSON.stringify(
        buildResourceSampleRecord({
          intervalStartMs: fillNow - 1000,
          intervalEndMs: fillNow - 500,
          cpuTimeDeltaMs: 0,
          memoryUsedBytes: 1,
        }),
      )}\n`;
      const fillBytes = Buffer.byteLength(fillLine, "utf8");
      const fillCount = Math.floor(maxBytes / fillBytes);
      writeFileSync(sinkPath, fillLine.repeat(fillCount), { encoding: "utf8", mode: 0o600 });
      const filledSize = statSync(sinkPath).size;
      expect(filledSize).toBeLessThanOrEqual(maxBytes);
      expect(maxBytes - filledSize).toBeGreaterThanOrEqual(0);
      expect(maxBytes - filledSize).toBeLessThan(fillBytes);
      const initialInode = statSync(sinkPath).ino;

      type SinkRecord = {
        readonly schemaVersion?: string;
        readonly intervalStartMs?: number;
        readonly intervalEndMs?: number;
        readonly spanId?: string;
        readonly kind?: string;
        readonly changeRef?: string;
        readonly gateId?: string;
        readonly headSha?: string;
        readonly tier?: string;
        readonly parentSpanId?: string;
        readonly stepId?: string;
        readonly startedAtMs?: number;
        readonly endedAtMs?: number;
        readonly status?: string;
      };
      const readSinkRecords = (): SinkRecord[] => {
        const full = readFileSync(sinkPath, "utf8");
        return full
          .split("\n")
          .filter((line) => line.trim().length > 0)
          .map((line) => JSON.parse(line) as SinkRecord);
      };

      const pairGapDeltas: number[] = [];
      const pairSpanWalls: number[] = [];
      let expectedSamples = 0;
      let appendOnlyInode: number | undefined;
      let previousOnSize = filledSize;
      for (let pair = 0; pair < 2; pair += 1) {
        const beforeOffSize = statSync(sinkPath).size;
        const beforeOffInode = statSync(sinkPath).ino;
        const offWallStart = performance.now();
        const offOutcome = await runTierOnce(offConfigPath);
        const offWallMs = performance.now() - offWallStart;
        expect(offOutcome.exitCode).toBe(0);
        expect(offOutcome.totalMs).toBeGreaterThan(0);
        expect(offOutcome.steps.map((step) => step.identifier)).toEqual([...FAST_TIER_STEP_IDS]);
        expect(statSync(sinkPath).size).toBe(beforeOffSize);
        expect(statSync(sinkPath).ino).toBe(beforeOffInode);
        // The disabled run's parent-side wall outside its recorded step
        // durations is the baseline overhead; it is isolated from child step
        // wall noise on a shared host.
        const offGapMs = Math.max(0, offWallMs - offOutcome.totalMs);

        const beforeOnEpoch = Date.now();
        const onWallStart = performance.now();
        const onOutcome = await runTierOnce(onConfigPath);
        const onWallMeasuredMs = performance.now() - onWallStart;
        expect(onOutcome.exitCode).toBe(0);
        expect(onOutcome.totalMs).toBeGreaterThan(0);
        expect(onOutcome.steps.map((step) => step.identifier)).toEqual([...FAST_TIER_STEP_IDS]);
        const sizeAfterOn = statSync(sinkPath).size;
        const inodeAfterOn = statSync(sinkPath).ino;
        expect(sizeAfterOn).toBeLessThanOrEqual(maxBytes);
        if (pair === 0) {
          // The at-bound run entered the real compaction path: the oldest batch
          // was retired and the file atomically replaced with free headroom.
          expect(sizeAfterOn).toBeLessThan(filledSize);
          expect(inodeAfterOn).not.toBe(initialInode);
          appendOnlyInode = inodeAfterOn;
        } else {
          // The following pair uses the amortized append-only path until the
          // retired batch headroom is spent: same inode, file grows in place.
          expect(inodeAfterOn).toBe(appendOnlyInode);
          expect(sizeAfterOn).toBeGreaterThan(previousOnSize);
        }
        previousOnSize = sizeAfterOn;

        const allRecords = readSinkRecords();
        const spans = allRecords.filter(
          (record) =>
            record.schemaVersion === RESOURCE_SPAN_SCHEMA_ID &&
            (record.startedAtMs ?? 0) >= beforeOnEpoch,
        ) as unknown as CollectedSpan[];
        const samples = allRecords.filter(
          (record) =>
            record.schemaVersion === RESOURCE_SAMPLE_SCHEMA_ID &&
            (record.intervalStartMs ?? 0) >= beforeOnEpoch,
        );
        const gateSpan = spans.find((span) => span.kind === "gate");
        expect(gateSpan).toBeDefined();
        if (gateSpan === undefined) continue;
        expect(gateSpan).toMatchObject({
          schemaVersion: "delivery.resource.span.v1",
          kind: "gate",
          gateId: "tier",
          changeRef: "GH-593",
          headSha,
          tier: "fast",
          status: "closed",
        });
        expect(gateSpan.startedAtMs ?? 0).toBeGreaterThan(1_000_000_000_000);
        expect(gateSpan.endedAtMs ?? 0).toBeGreaterThan(gateSpan.startedAtMs ?? 0);
        const children = spans.filter((span) => span.kind === "gate-step");
        expect(children.map((child) => child.stepId)).toEqual([...FAST_TIER_STEP_IDS]);
        for (const child of children) {
          expect(child).toMatchObject({
            kind: "gate-step",
            gateId: "tier",
            changeRef: "GH-593",
            headSha,
            tier: "fast",
            parentSpanId: gateSpan.spanId,
            status: "closed",
          });
          expect(child.startedAtMs ?? 0).toBeGreaterThan(1_000_000_000_000);
          expect(child.endedAtMs ?? 0).toBeGreaterThanOrEqual(child.startedAtMs ?? 0);
          expect(Object.keys(child).some((key) => FORBIDDEN_KEY.test(key))).toBe(false);
        }
        expect(spans).toHaveLength(FAST_TIER_STEP_IDS.length + 1);
        expectedSamples += samples.length;
        expect(samples.length).toBeGreaterThan(0);
        // Active-only sampling: every sample is inside the active gate span and
        // overlaps at least one recorded span.
        for (const sample of samples) {
          const start = sample.intervalStartMs ?? 0;
          const end = sample.intervalEndMs ?? 0;
          expect(end).toBeGreaterThan(start);
          expect(start).toBeGreaterThanOrEqual(gateSpan.startedAtMs ?? 0);
          expect(end).toBeLessThanOrEqual(gateSpan.endedAtMs ?? 0);
          const overlaps = spans.some(
            (span) =>
              end > (span.startedAtMs ?? 0) && start < (span.endedAtMs ?? span.startedAtMs ?? 0),
          );
          expect(overlaps).toBe(true);
        }
        // The real production sampler boundary-clips sequential step boundaries
        // so per-step and gate aggregate facts are reachable and not all shared.
        const joined = joinResourceSamples(
          spans as unknown as ResourceSpanRecord[],
          samples as unknown as ResourceSampleRecord[],
        );
        const gateJoined = joined.find((entry) => entry.span.spanId === gateSpan.spanId);
        expect(gateJoined).toMatchObject({ coverage: "complete", status: "measured" });
        expect(gateJoined?.facts).toBeDefined();
        let childCpuTotal = 0;
        for (const child of children) {
          const childJoined = joined.find((entry) => entry.span.spanId === child.spanId);
          expect(childJoined).toBeDefined();
          expect(childJoined?.coverage).toBe("complete");
          expect(childJoined?.facts).toBeDefined();
          childCpuTotal += childJoined?.facts?.cpuTimeDeltaMs ?? 0;
        }
        expect(joined.some((entry) => entry.coverage === "shared")).toBe(false);
        expect(gateJoined?.facts?.cpuTimeDeltaMs ?? 0).toBeGreaterThanOrEqual(childCpuTotal);
        const serialized = JSON.stringify(spans);
        expect(serialized).not.toContain('"argv"');
        expect(serialized).not.toContain('"pid"');
        expect(serialized).not.toContain("--max-concurrency");
        expect(serialized).not.toContain("scripts/gate/tier.ts");

        const spanWallMs = (gateSpan.endedAtMs ?? 0) - (gateSpan.startedAtMs ?? 0);
        expect(spanWallMs).toBeGreaterThan(0);
        const childSpanWallMs = children.reduce(
          (total, child) => total + ((child.endedAtMs ?? 0) - (child.startedAtMs ?? 0)),
          0,
        );
        // Resource accounting runs in the parent tier process (span boundaries,
        // synchronous appends and worker lifecycle); spawned child steps are
        // unchanged. The enabled parent-side wall is the recorded gate span
        // minus its recorded child step spans, so shared-host child step
        // variance (the dominant step alone varies by seconds) does not mask
        // the accounting overhead under the 1% span-wall bound.
        const onGapMs = Math.max(0, spanWallMs - childSpanWallMs);
        const rawDeltaMs = onOutcome.totalMs - offOutcome.totalMs;
        console.log(
          `GH-593 TC-17 pair=${String(pair + 1)} offMs=${String(offOutcome.totalMs)} onMs=${String(onOutcome.totalMs)} rawDeltaMs=${String(rawDeltaMs)} offGapMs=${offGapMs.toFixed(1)} onGapMs=${onGapMs.toFixed(1)} onWallMeasuredMs=${onWallMeasuredMs.toFixed(1)} spanWallMs=${String(spanWallMs)} samples=${String(samples.length)} sinkSize=${String(sizeAfterOn)} inode=${String(inodeAfterOn)}`,
        );
        pairGapDeltas.push(onGapMs - offGapMs);
        pairSpanWalls.push(spanWallMs);
      }
      expect(pairGapDeltas).toHaveLength(2);
      expect(pairSpanWalls).toHaveLength(2);
      expect(expectedSamples).toBeGreaterThan(0);
      // Robust repeated measurement over two real off/on pairs: the median
      // parent-side gap delta is the positive accounting overhead max(0,onMs-offMs),
      // compared with the enabled tier span wall time. The at-bound compaction
      // cost of the first pair is amortized over the retired batch and averaged
      // into the median across the repeated pairs.
      const overheadMs = Math.max(0, medianOf(pairGapDeltas));
      const spanWallMs = medianOf(pairSpanWalls);
      expect(spanWallMs).toBeGreaterThan(0);
      const ratio = overheadMs / spanWallMs;
      expect(ratio).toBeLessThan(0.01);
    } finally {
      if (previousState === undefined) delete process.env[stateKey];
      else process.env[stateKey] = previousState;
      rmSync(configRoot, { recursive: true, force: true });
      rmSync(stateHostRoot, { recursive: true, force: true });
    }
  }, 900_000);
});

describe("GH-593 RFIND-28 production CLI gate sampling through the real composed command", () => {
  test("the real composed verify gates command writes spans and active samples to the real sink; disabled writes nothing", async () => {
    const enabled = createVerifyGatesProductionHarness({
      label: "gh593-rfind28-gate-sampling",
      configYaml: "resources:\n  enabled: true\n  sampleIntervalMs: 10\n",
    });
    try {
      const run = await enabled.run(["--json", "verify", "gates", VG_PROD_REF]);
      expect(run.exitCode, run.stderr).toBe(0);
      const read = createNodeResourceAccountingStore(enabled.stateLocation, VG_PROD_REF).read();
      expect(read.ok).toBe(true);
      if (!read.ok) return;
      const spans = read.records.filter(
        (record) => record.schemaVersion === RESOURCE_SPAN_SCHEMA_ID,
      ) as unknown as ResourceSpanRecord[];
      const samples = read.records.filter(
        (record) => record.schemaVersion === RESOURCE_SAMPLE_SCHEMA_ID,
      ) as unknown as ResourceSampleRecord[];
      const gate = spans.find((span) => span.kind === "gate");
      expect(gate).toMatchObject({
        gateId: "verify-gates",
        changeRef: VG_PROD_REF,
        status: "closed",
      });
      expect(spans.filter((span) => span.kind === "gate-step").length).toBeGreaterThan(0);
      expect(samples.length).toBeGreaterThan(0);
      for (const sample of samples) {
        expect(sample.intervalStartMs).toBeGreaterThanOrEqual(gate?.startedAtMs ?? 0);
        expect(sample.intervalEndMs).toBeLessThanOrEqual(gate?.endedAtMs ?? 0);
        expect(sample.intervalEndMs).toBeGreaterThan(sample.intervalStartMs);
      }
      const joined = joinResourceSamples(spans, samples);
      expect(joined.find((entry) => entry.span.spanId === gate?.spanId)).toMatchObject({
        coverage: "complete",
        status: "measured",
      });
      expect(joined.some((entry) => entry.coverage === "shared")).toBe(false);
    } finally {
      enabled.dispose();
    }

    const disabled = createVerifyGatesProductionHarness({
      label: "gh593-rfind28-gate-off",
      configYaml: "resources:\n  enabled: false\n",
    });
    try {
      const run = await disabled.run(["--json", "verify", "gates", VG_PROD_REF]);
      expect(run.exitCode, run.stderr).toBe(0);
      expect(existsSync(join(disabled.stateLocation, "resource-accounting"))).toBe(false);
      const read = createNodeResourceAccountingStore(disabled.stateLocation, VG_PROD_REF).read();
      expect(read.ok).toBe(false);
      if (!read.ok) expect(read.reason).toBe("resource.sink-missing");
    } finally {
      disabled.dispose();
    }
  }, 120_000);
});

// GH-663 profile/benchmark validator helpers and slow-suite/shared-scratch invariants.
const GH_663_PROFILE_PATH =
  "doc/changes/2026-12/2026-12-25--GH-663--shorten-slow-test-suites/profile.md";
const GH_663_BENCHMARK_PATH =
  "doc/changes/2026-12/2026-12-25--GH-663--shorten-slow-test-suites/benchmark.md";
const GH_663_FIXED_BASE_SHA = "1cac7fca106e5626b5dd85eb672abb4f2b474e1d";
const GH_663_CONTROL_SHA = "bf9e4bea9f1d882efb9fcbb6d3cbdd31a179b4f5";
const GH_663_DELIVERED_CANDIDATE_SHA = "60cfcba9d00c5fa6e79109b1c3f1279f3d038ffa";
const GH_663_MEASURED_DETACHED_SHA = "229f2ae123787021215e689d4882b3e527987645";

type Gh663GitRead = { readonly status: number; readonly stdout: string };

const gh663GitRead = (args: readonly string[]): Gh663GitRead => {
  const result = spawnSync("git", args, { cwd: ROOT, encoding: "utf8" });
  return { status: result.status ?? -1, stdout: result.stdout ?? "" };
};

const GH_663_SHA_PATTERN = /^[0-9a-f]{7,40}$/u;

const gh663CommitResolves = (sha: string): boolean =>
  GH_663_SHA_PATTERN.test(sha) && gh663GitRead(["cat-file", "-e", `${sha}^{commit}`]).status === 0;

const gh663GitBlobAt = (rev: string, path: string): string | undefined => {
  const result = gh663GitRead(["show", `${rev}:${path}`]);
  return result.status === 0 ? result.stdout : undefined;
};

const GH_663_ALLOWED_BOOKKEEPING_PATHS: ReadonlySet<string> = new Set([
  "doc/changes/2026-12/2026-12-25--GH-663--shorten-slow-test-suites/chg-GH-663-pm-notes.yaml",
  "doc/changes/2026-12/2026-12-25--GH-663--shorten-slow-test-suites/events.jsonl",
]);

const gh663HeadSha = (): string | undefined => {
  const result = gh663GitRead(["rev-parse", "HEAD"]);
  const sha = result.stdout.trim();
  return result.status === 0 && GH_663_SHA_PATTERN.test(sha) ? sha : undefined;
};

type Gh663GitReader = {
  readonly resolvesCommit: (sha: string) => boolean;
  readonly isAncestor: (control: string, candidate: string) => boolean;
  readonly diffNameStatus: (control: string, candidate: string) => string | undefined;
  readonly workingTreeDiffNameStatus: (base: string) => string | undefined;
  readonly blobAt: (rev: string, path: string) => string | undefined;
  readonly headSha: () => string | undefined;
};

const GH_663_GIT_READER: Gh663GitReader = {
  resolvesCommit: gh663CommitResolves,
  isAncestor: (control, candidate) =>
    gh663GitRead(["merge-base", "--is-ancestor", control, candidate]).status === 0,
  diffNameStatus: (control, candidate) => {
    const result = gh663GitRead(["diff", "--no-renames", "--name-status", control, candidate]);
    return result.status === 0 ? result.stdout : undefined;
  },
  workingTreeDiffNameStatus: (base) => {
    const result = gh663GitRead(["diff", "--no-renames", "--name-status", base]);
    return result.status === 0 ? result.stdout : undefined;
  },
  blobAt: gh663GitBlobAt,
  headSha: gh663HeadSha,
};

const GH_663_ABSOLUTE_HOST_PATH =
  /(?:^|[\s`"'(])\/(?:home|Users|root|tmp|var|etc|opt|mnt|srv)\/|[A-Za-z]:\\|~\/|file:\/\//mu;

const gh663SectionText = (text: string, headingPrefix: string): string | undefined => {
  const lines = text.split("\n");
  const start = lines.findIndex((line) => line.startsWith(`## ${headingPrefix}`));
  if (start < 0) return undefined;
  const end = lines.findIndex((line, index) => index > start && line.startsWith("## "));
  return lines.slice(start, end < 0 ? lines.length : end).join("\n");
};

type Gh663ParsedTable = {
  readonly header: readonly string[];
  readonly rows: readonly Record<string, string>[];
};

const gh663ParseMarkdownTables = (block: string): readonly Gh663ParsedTable[] => {
  const tables: Gh663ParsedTable[] = [];
  const lines = block.split("\n");
  let index = 0;
  while (index < lines.length) {
    if (!(lines[index] ?? "").trim().startsWith("|")) {
      index += 1;
      continue;
    }
    const raw: string[] = [];
    while (index < lines.length && (lines[index] ?? "").trim().startsWith("|")) {
      raw.push(lines[index] ?? "");
      index += 1;
    }
    if (raw.length < 2) continue;
    const splitRow = (line: string): string[] =>
      line
        .trim()
        .replace(/^\|/u, "")
        .replace(/\|$/u, "")
        .split("|")
        .map((cell) => cell.trim());
    const header = splitRow(raw[0] ?? "");
    const separator = splitRow(raw[1] ?? "");
    if (!separator.every((cell) => /^:?-+:?$/u.test(cell))) continue;
    const rows: Record<string, string>[] = [];
    for (const line of raw.slice(2)) {
      const cells = splitRow(line);
      if (cells.length !== header.length) continue;
      const row: Record<string, string> = {};
      for (let column = 0; column < header.length; column += 1) {
        row[header[column] ?? ""] = cells[column] ?? "";
      }
      rows.push(row);
    }
    tables.push({ header, rows });
  }
  return tables;
};

const gh663CountCallSites = (text: string, identifier: string): number =>
  text.match(new RegExp(`\\b${identifier}\\s*\\(`, "gu"))?.length ?? 0;

type Gh663WorkCounts = {
  readonly mkdtempSync: number;
  readonly cpSync: number;
  readonly setup: number;
  readonly spawn: number;
  readonly spawnSync: number;
  readonly execFileSync: number;
  readonly execSync: number;
  readonly subprocess: number;
  readonly readFileSync: number;
  readonly readdirSync: number;
  readonly existsSync: number;
  readonly scan: number;
};

const gh663WorkCountsFor = (text: string): Gh663WorkCounts => {
  const mkdtempSync = gh663CountCallSites(text, "mkdtempSync");
  const cpSync = gh663CountCallSites(text, "cpSync");
  const spawn = gh663CountCallSites(text, "spawn");
  const spawnSync = gh663CountCallSites(text, "spawnSync");
  const execFileSync = gh663CountCallSites(text, "execFileSync");
  const execSync = gh663CountCallSites(text, "execSync");
  const readFileSync = gh663CountCallSites(text, "readFileSync");
  const readdirSync = gh663CountCallSites(text, "readdirSync");
  const existsSync = gh663CountCallSites(text, "existsSync");
  return {
    mkdtempSync,
    cpSync,
    setup: mkdtempSync + cpSync,
    spawn,
    spawnSync,
    execFileSync,
    execSync,
    subprocess: spawn + spawnSync + execFileSync + execSync,
    readFileSync,
    readdirSync,
    existsSync,
    scan: readFileSync + readdirSync + existsSync,
  };
};

const gh663AddCounts = (left: Gh663WorkCounts, right: Gh663WorkCounts): Gh663WorkCounts => {
  const mkdtempSync = left.mkdtempSync + right.mkdtempSync;
  const cpSync = left.cpSync + right.cpSync;
  const spawn = left.spawn + right.spawn;
  const spawnSync = left.spawnSync + right.spawnSync;
  const execFileSync = left.execFileSync + right.execFileSync;
  const execSync = left.execSync + right.execSync;
  const readFileSync = left.readFileSync + right.readFileSync;
  const readdirSync = left.readdirSync + right.readdirSync;
  const existsSync = left.existsSync + right.existsSync;
  return {
    mkdtempSync,
    cpSync,
    setup: mkdtempSync + cpSync,
    spawn,
    spawnSync,
    execFileSync,
    execSync,
    subprocess: spawn + spawnSync + execFileSync + execSync,
    readFileSync,
    readdirSync,
    existsSync,
    scan: readFileSync + readdirSync + existsSync,
  };
};

const GH_663_WORK_COLUMNS: readonly (readonly [keyof Gh663WorkCounts, string])[] = [
  ["mkdtempSync", "mkdtempSync"],
  ["cpSync", "cpSync"],
  ["setup", "Setup call sites"],
  ["spawn", "spawn"],
  ["spawnSync", "spawnSync"],
  ["execFileSync", "execFileSync"],
  ["execSync", "execSync"],
  ["subprocess", "Subprocess call sites"],
  ["readFileSync", "readFileSync"],
  ["readdirSync", "readdirSync"],
  ["existsSync", "existsSync"],
  ["scan", "Scan call sites"],
];

export const validateGh663ProfileReport = (
  text: string,
  git: Gh663GitReader = GH_663_GIT_READER,
): string[] => {
  const failures: string[] = [];
  if (GH_663_ABSOLUTE_HOST_PATH.test(text)) failures.push("profile carries an absolute host path");
  const baseMatch = /- Fixed base revision SHA:\s*`([0-9a-f]{7,40})`/u.exec(text);
  const baseSha = baseMatch?.[1];
  if (baseSha === undefined) {
    failures.push("missing fixed base revision SHA");
  } else if (!git.resolvesCommit(baseSha)) {
    failures.push(`fixed base revision ${baseSha} does not resolve as a commit`);
  }
  if (!/Host \(privacy-safe\):/u.test(text)) failures.push("missing privacy-safe host line");
  if (!/Method:/u.test(text) || !/two workers/u.test(text)) {
    failures.push("missing method or two-worker method text");
  }

  const contributor = /- Largest demonstrated contributor:\s*`([^`]+)`\s+—\s+(\d+)\s+ms/u.exec(
    text,
  );
  const selected = /- Selected first slice:\s*`([^`]+)`/u.exec(text);
  if (contributor === null) failures.push("missing largest demonstrated contributor line");
  if (selected === null) failures.push("missing selected first slice line");

  const timingSection = gh663SectionText(text, "Per-file timing table");
  const timingTables = timingSection === undefined ? [] : gh663ParseMarkdownTables(timingSection);
  const timingRows = timingTables[0]?.rows ?? [];
  let largest: { readonly path: string; readonly ms: number } | undefined;
  const timingByPath = new Map<string, number>();
  for (const row of timingRows) {
    const path = row["File"] ?? "";
    const msText = row["Elapsed ms"] ?? "";
    const secondsText = row["Elapsed s"] ?? "";
    if (path.length === 0 || !/^\d+$/u.test(msText) || !/^\d+\.\d{2}$/u.test(secondsText)) {
      failures.push(`malformed timing row: ${path || "<empty>"}`);
      continue;
    }
    const ms = Number(msText);
    if (Math.abs(ms / 1000 - Number(secondsText)) > 0.011) {
      failures.push(`timing seconds mismatch for ${path}`);
    }
    timingByPath.set(path, ms);
    if (largest === undefined || ms > largest.ms) largest = { path, ms };
  }
  if (timingRows.length === 0) failures.push("missing per-file timing table rows");
  for (const requiredPath of [
    "tests/checks/ci-checks.test.ts",
    "tests/boundaries/boundaries.test.ts",
  ]) {
    if (!timingByPath.has(requiredPath)) failures.push(`missing timing row ${requiredPath}`);
  }
  if (largest !== undefined) {
    if (contributor !== null) {
      if (contributor[1] !== largest.path) {
        failures.push(
          `largest contributor ${contributor[1]} is not the largest timing row ${largest.path}`,
        );
      }
      if (Number(contributor[2]) !== largest.ms) {
        failures.push("largest contributor milliseconds differ from the timing table");
      }
    }
    if (selected !== null && !selected[1]?.startsWith(largest.path)) {
      failures.push(
        `selected first slice ${selected[1] ?? ""} does not start with the largest row ${largest.path}`,
      );
    }
  }

  if (baseSha === undefined) return failures;
  const workSection = gh663SectionText(text, "Setup, subprocess and scan work counts");
  const workTables = workSection === undefined ? [] : gh663ParseMarkdownTables(workSection);
  const workTable =
    workTables.find((table) => table.header.includes("Setup call sites")) ?? workTables[0];
  if (workTable === undefined || workTable.rows.length === 0) {
    failures.push("missing work-count table");
  } else {
    const rowFor = (predicate: (file: string) => boolean): Record<string, string> | undefined =>
      workTable.rows.find((row) => predicate(row["File"] ?? ""));
    const checkRow = (
      label: string,
      row: Record<string, string> | undefined,
      expected: Gh663WorkCounts,
    ): void => {
      if (row === undefined) {
        failures.push(`missing work-count row ${label}`);
        return;
      }
      for (const [key, column] of GH_663_WORK_COLUMNS) {
        const raw = row[column] ?? "";
        if (!/^\d+$/u.test(raw)) {
          failures.push(`malformed work-count cell ${label} ${column}`);
          continue;
        }
        if (Number(raw) !== expected[key]) {
          failures.push(
            `work-count mismatch ${label} ${column}: report ${raw}, recomputed ${expected[key]}`,
          );
        }
      }
    };
    const ciText = git.blobAt(baseSha, "tests/checks/ci-checks.test.ts");
    const boundariesText = git.blobAt(baseSha, "tests/boundaries/boundaries.test.ts");
    const harnessText = git.blobAt(baseSha, "tests/boundaries/harness.ts");
    if (ciText === undefined || boundariesText === undefined || harnessText === undefined) {
      failures.push("base revision is missing a profiled source blob");
    } else {
      const ci = gh663WorkCountsFor(ciText);
      const boundaries = gh663WorkCountsFor(boundariesText);
      const harness = gh663WorkCountsFor(harnessText);
      checkRow(
        "tests/checks/ci-checks.test.ts",
        rowFor((file) => file === "tests/checks/ci-checks.test.ts"),
        ci,
      );
      checkRow(
        "tests/boundaries/boundaries.test.ts",
        rowFor((file) => file === "tests/boundaries/boundaries.test.ts"),
        boundaries,
      );
      checkRow(
        "tests/boundaries/harness.ts",
        rowFor((file) => file === "tests/boundaries/harness.ts"),
        harness,
      );
      checkRow(
        "boundaries suite total",
        rowFor((file) =>
          file.startsWith("tests/boundaries/boundaries.test.ts + tests/boundaries/harness.ts"),
        ),
        gh663AddCounts(boundaries, harness),
      );
    }
  }

  const fixtureBase = git.blobAt(baseSha, "tests/boundaries/fixtures/cases.ts");
  const fixtureCurrent = read("tests/boundaries/fixtures/cases.ts");
  if (fixtureBase !== fixtureCurrent) {
    failures.push("boundaries fixture blob differs from the fixed base revision");
  }
  const baseBoundaries = git.blobAt(baseSha, "tests/boundaries/boundaries.test.ts") ?? "";
  const testLines = baseBoundaries.split("\n").filter((line) => /^\s*test\(/u.test(line)).length;
  const loopCount =
    (baseBoundaries.match(/for \(const fixture of RULE_CASES\)/gu)?.length ?? 0) +
    (baseBoundaries.match(/for \(const fixture of AMBIENT_CASES\)/gu)?.length ?? 0);
  const directDeclarations = testLines - loopCount;
  const expectedRuleCases = RULE_CASES.length;
  const expectedAmbientCases = AMBIENT_CASES.length;
  const ruleMatch = /- `RULE_CASES`:\s*(\d+) entries/u.exec(text);
  const ambientMatch = /- `AMBIENT_CASES`:\s*(\d+) entries/u.exec(text);
  const fixtureLine =
    /- Fixture case total:\s*(\d+) loop cases; with the\s*(\d+) direct test declarations[^\n]*declares\s*(\d+) tests/u.exec(
      text,
    );
  if (ruleMatch === null || Number(ruleMatch[1]) !== expectedRuleCases) {
    failures.push(
      `RULE_CASES count mismatch: report ${ruleMatch?.[1] ?? "<missing>"}, recomputed ${expectedRuleCases}`,
    );
  }
  if (ambientMatch === null || Number(ambientMatch[1]) !== expectedAmbientCases) {
    failures.push(
      `AMBIENT_CASES count mismatch: report ${ambientMatch?.[1] ?? "<missing>"}, recomputed ${expectedAmbientCases}`,
    );
  }
  if (fixtureLine === null) {
    failures.push("missing fixture case total line");
  } else {
    const loopCases = Number(fixtureLine[1]);
    const direct = Number(fixtureLine[2]);
    const declared = Number(fixtureLine[3]);
    const expectedLoop = expectedRuleCases + expectedAmbientCases;
    const expectedDeclared = expectedLoop + directDeclarations;
    if (loopCases !== expectedLoop) {
      failures.push(`fixture loop total mismatch: report ${loopCases}, recomputed ${expectedLoop}`);
    }
    if (direct !== directDeclarations) {
      failures.push(
        `direct test count mismatch: report ${direct}, recomputed ${directDeclarations}`,
      );
    }
    if (declared !== expectedDeclared) {
      failures.push(
        `declared test count mismatch: report ${declared}, recomputed ${expectedDeclared}`,
      );
    }
  }
  return failures;
};

const gh663ParseNumber = (value: string | undefined): number | undefined => {
  if (value === undefined) return undefined;
  const clean = value.replace(/[,_]/gu, "");
  if (!/^-?\d+(?:\.\d+)?$/u.test(clean)) return undefined;
  return Number(clean);
};

const gh663LineAnchoredTestDeclarations = (text: string): number =>
  text.match(
    /^\s*(?:test|it)(?:\.(?:only|skip|todo|concurrent|failing|each|for|skipIf|if|runIf))?\s*\(/gmu,
  )?.length ?? 0;

const gh663CurrentTreeText = (path: string): string | undefined => {
  try {
    return read(path);
  } catch {
    return undefined;
  }
};

type Gh663ManifestEntry = { readonly path: string; readonly status: string };

const gh663ParseDiffManifest = (text: string): Gh663ManifestEntry[] => {
  const line = text
    .split("\n")
    .find((entry) => entry.startsWith("- Control..delivered-candidate diff:"));
  if (line === undefined) return [];
  const entries: Gh663ManifestEntry[] = [];
  const pattern = /`([^`]+)`\s*\(([A-Z][0-9]*)\)/gu;
  let match: RegExpExecArray | null = pattern.exec(line);
  while (match !== null) {
    entries.push({ path: match[1] ?? "", status: match[2] ?? "" });
    match = pattern.exec(line);
  }
  return entries;
};

export const validateGh663BenchmarkReport = (
  text: string,
  git: Gh663GitReader = GH_663_GIT_READER,
): string[] => {
  const failures: string[] = [];
  if (GH_663_ABSOLUTE_HOST_PATH.test(text))
    failures.push("benchmark carries an absolute host path");
  if (!/Host \(privacy-safe\):/u.test(text)) failures.push("missing privacy-safe host line");
  if (!/Method:/u.test(text)) failures.push("missing method line");
  const controlMatch = /^- Control SHA:\s*`([0-9a-f]{7,40})`/mu.exec(text);
  const aliasedCandidate = /^- Delivered candidate SHA:\s*`([0-9a-f]{7,40})`/mu.exec(text)?.[1];
  const plainCandidate = /^- Candidate SHA:\s*`([0-9a-f]{7,40})`/mu.exec(text)?.[1];
  const deliveredCandidate = aliasedCandidate ?? plainCandidate;
  const measuredLinePresent = /^- Measured detached/mu.test(text);
  const measuredMatch = /^- Measured detached[^\n:]*SHA:\s*`([0-9a-f]{7,40})`/mu.exec(text);
  const measuredDetached = measuredMatch?.[1];
  const control = controlMatch?.[1];
  if (measuredLinePresent && measuredDetached === undefined) {
    failures.push("malformed measured detached worktree SHA line");
  } else if (!measuredLinePresent) {
    failures.push("missing measured detached worktree SHA");
  }
  if (
    aliasedCandidate !== undefined &&
    plainCandidate !== undefined &&
    aliasedCandidate !== plainCandidate
  ) {
    failures.push("delivered candidate SHA and candidate SHA fields disagree");
  }
  if (control === undefined || deliveredCandidate === undefined) {
    failures.push("missing control or delivered candidate SHA");
  } else {
    if (control === deliveredCandidate) {
      failures.push("control and delivered candidate SHAs are equal");
    }
    if (control !== GH_663_CONTROL_SHA) {
      failures.push(
        `control SHA ${control} is substituted (not the recorded fixed provenance SHA ${GH_663_CONTROL_SHA})`,
      );
    }
    if (deliveredCandidate !== GH_663_DELIVERED_CANDIDATE_SHA) {
      failures.push(
        `delivered candidate SHA ${deliveredCandidate} is substituted (not the recorded fixed provenance SHA ${GH_663_DELIVERED_CANDIDATE_SHA})`,
      );
    }
    if (measuredDetached !== undefined) {
      if (measuredDetached !== GH_663_MEASURED_DETACHED_SHA) {
        failures.push(
          `measured detached worktree SHA ${measuredDetached} is substituted (not the recorded fixed provenance SHA ${GH_663_MEASURED_DETACHED_SHA})`,
        );
      }
      if (measuredDetached === control || measuredDetached === deliveredCandidate) {
        failures.push(
          "measured detached worktree SHA is not distinct from control or delivered candidate",
        );
      }
    }
  }

  const manifestEntries = gh663ParseDiffManifest(text);
  const manifestPaths = new Map<string, string>();
  if (manifestEntries.length === 0) {
    failures.push("missing recorded control..delivered-candidate diff manifest");
  } else {
    for (const entry of manifestEntries) {
      if (manifestPaths.has(entry.path)) {
        failures.push(`duplicate manifest path ${entry.path}`);
        continue;
      }
      manifestPaths.set(entry.path, entry.status);
      if (entry.status !== "M" && entry.status !== "A") {
        failures.push(
          `recorded diff manifest has unsupported status ${entry.status} for ${entry.path}`,
        );
        continue;
      }
      if (entry.path.startsWith("tests/")) {
        if (entry.status === "A" && entry.path.endsWith(".test.ts")) {
          failures.push(`recorded diff manifest adds new test file ${entry.path}`);
          continue;
        }
        const currentText = gh663CurrentTreeText(entry.path);
        if (currentText === undefined) {
          failures.push(`recorded diff manifest path ${entry.path} is missing from current tree`);
          continue;
        }
        const baseText = git.blobAt(GH_663_FIXED_BASE_SHA, entry.path);
        if (baseText === undefined) {
          if (entry.status !== "A") {
            failures.push(
              `recorded diff manifest status ${entry.status} for ${entry.path} but path is absent at fixed base revision`,
            );
          }
        } else {
          if (entry.status === "A") {
            failures.push(
              `recorded diff manifest status A for ${entry.path} but path exists at fixed base revision`,
            );
          }
          if (baseText === currentText) {
            failures.push(
              `recorded diff manifest optimization path ${entry.path} is unchanged at fixed base revision`,
            );
          }
        }
        if (entry.path.endsWith(".test.ts")) {
          if (baseText === undefined) {
            failures.push(`recorded diff manifest adds new test file ${entry.path}`);
          } else {
            const baseCount = gh663LineAnchoredTestDeclarations(baseText);
            const currentCount = gh663LineAnchoredTestDeclarations(currentText);
            if (baseCount !== currentCount) {
              failures.push(`test declaration count changed in ${entry.path}`);
            }
          }
        }
        continue;
      }
      if (GH_663_ALLOWED_BOOKKEEPING_PATHS.has(entry.path)) {
        if (entry.status !== "M") {
          failures.push(
            `recorded diff manifest has unsupported bookkeeping status ${entry.status} for ${entry.path}`,
          );
        }
        continue;
      }
      failures.push(`recorded diff manifest touches non-tests path ${entry.path}`);
    }
  }

  if (git.headSha() === undefined) {
    failures.push("branch HEAD could not be resolved");
  }
  const manifestDirs = new Set<string>();
  for (const path of manifestPaths.keys()) {
    const slash = path.lastIndexOf("/");
    if (slash > 0) manifestDirs.add(path.slice(0, slash + 1));
  }
  const treeDiff = git.workingTreeDiffNameStatus(GH_663_FIXED_BASE_SHA);
  if (treeDiff === undefined) {
    failures.push("fixed-base..tree diff could not be read");
  } else {
    for (const line of treeDiff.split("\n")) {
      const trimmed = line.trim();
      if (trimmed.length === 0) continue;
      const [status, path] = trimmed.split("\t");
      const candidatePath = path ?? "";
      if (status !== "A" || !candidatePath.endsWith(".test.ts")) continue;
      const manifestScoped =
        manifestPaths.has(candidatePath) ||
        [...manifestDirs].some((dir) => candidatePath.startsWith(dir));
      if (manifestScoped) {
        failures.push(`fixed-base..tree diff adds new test file ${candidatePath}`);
      }
    }
  }

  if (control !== undefined && deliveredCandidate !== undefined) {
    const controlResolves = git.resolvesCommit(control);
    const deliveredResolves = git.resolvesCommit(deliveredCandidate);
    if (controlResolves && deliveredResolves) {
      if (!git.isAncestor(control, deliveredCandidate)) {
        failures.push("control SHA is not an ancestor of delivered candidate SHA");
      } else {
        const diff = git.diffNameStatus(control, deliveredCandidate);
        if (diff === undefined) {
          failures.push("control..delivered-candidate diff could not be read");
        } else {
          const realEntries = new Map<string, string>();
          for (const line of diff.split("\n")) {
            const trimmed = line.trim();
            if (trimmed.length === 0) continue;
            const [status, path] = trimmed.split("\t");
            if (path === undefined) continue;
            realEntries.set(path, status ?? "");
            if (status === "A" && path.endsWith(".test.ts")) {
              failures.push(`control..delivered-candidate diff adds new test file ${path}`);
            }
            const manifestStatus = manifestPaths.get(path);
            if (manifestStatus === undefined) {
              failures.push(
                `real control..delivered-candidate diff touches path not in recorded manifest: ${path}`,
              );
            } else if (manifestStatus !== status) {
              failures.push(
                `real control..delivered-candidate diff status ${status ?? ""} for ${path} differs from recorded manifest status ${manifestStatus}`,
              );
            }
          }
          for (const path of manifestPaths.keys()) {
            if (!realEntries.has(path)) {
              failures.push(
                `recorded diff manifest path ${path} is absent from real control..delivered-candidate diff`,
              );
            }
          }
          if (
            measuredDetached !== undefined &&
            git.resolvesCommit(measuredDetached) &&
            deliveredResolves
          ) {
            for (const path of manifestPaths.keys()) {
              if (!path.startsWith("tests/")) continue;
              const measuredText = git.blobAt(measuredDetached, path);
              const deliveredText = git.blobAt(deliveredCandidate, path);
              if (measuredText === undefined || deliveredText === undefined) {
                failures.push(`measured detached worktree SHA lacks tests bytes for ${path}`);
              } else if (measuredText !== deliveredText) {
                failures.push(
                  `measured detached worktree SHA tests bytes differ from delivered candidate for ${path}`,
                );
              }
            }
          }
        }
      }
    }
  }

  const environment = /^- Environment fingerprint:\s*`([^`]+)`/mu.exec(text)?.[1];
  const workers = /^- Worker count:\s*`?(\d+)`?/mu.exec(text)?.[1];
  const inventory = /^- Case inventory:\s*`([^`]+)`/mu.exec(text)?.[1];
  if (environment === undefined) failures.push("missing environment fingerprint");
  if (workers !== "2") failures.push(`worker count must be 2, found ${workers ?? "<missing>"}`);
  if (inventory === undefined) failures.push("missing case inventory");
  const controlInventory = /^- Control case inventory:\s*`([^`]+)`/mu.exec(text)?.[1];
  const candidateInventory = /^- Candidate case inventory:\s*`([^`]+)`/mu.exec(text)?.[1];
  if (controlInventory === undefined || candidateInventory === undefined) {
    failures.push("missing control or candidate case inventory line");
  } else if (controlInventory !== candidateInventory) {
    failures.push("control and candidate case inventories differ");
  } else if (inventory !== undefined && controlInventory !== inventory) {
    failures.push("case inventory metadata disagrees with the side lines");
  }
  if (!/^- Case inventory identical:\s*yes\b/mu.test(text)) {
    failures.push("missing identical case inventory confirmation");
  }
  if (/[1-9]\d*\s+skipped/u.test(inventory ?? ""))
    failures.push("case inventory reports skipped tests");
  const outcomeLine = /^- Outcome:\s*(.+)$/mu.exec(text)?.[1]?.trim().toLowerCase();
  const outcome = outcomeLine?.split(/[\s(]/u)[0];
  const allowedOutcomes = new Set([
    "kept",
    "reverted",
    "noisy",
    "inconclusive",
    "noisy/inconclusive",
  ]);
  if (outcome === undefined || !allowedOutcomes.has(outcome)) {
    failures.push("missing kept/reverted/noisy outcome");
  }

  if (!/\b(?:about\s+)?90\s*s\b/iu.test(text)) failures.push("missing about 90 s target statement");
  if (!/report-only target/iu.test(text) || !/(?:never|not)\s+a\s+threshold/iu.test(text)) {
    failures.push("about 90 s is not stated as a report-only target and not a threshold");
  }
  if (/\bhard threshold\b|\bpass\/fail threshold\b|\bruns over 90\s*s fail\b/iu.test(text)) {
    failures.push("benchmark states a hard 90 s pass/fail threshold");
  }

  const pairedSection = gh663SectionText(text, "Paired full-path rows");
  const pairedTables = pairedSection === undefined ? [] : gh663ParseMarkdownTables(pairedSection);
  const pairedTable = pairedTables[0];
  const requiredPairedColumns = [
    "Condition",
    "Temperature",
    "Pair",
    "Workers",
    "Environment",
    "Case inventory",
    "Control elapsed s",
    "Candidate elapsed s",
    "Delta s",
    "Variation pct",
  ];
  const pairedKeys = new Set<string>();
  const byCondition = new Map<string, { control: number[]; candidate: number[] }>();
  const pairedRows: {
    condition: string;
    temperature: string;
    pair: string;
    control: number;
    candidate: number;
  }[] = [];
  if (pairedTable === undefined || pairedTable.rows.length === 0) {
    failures.push("missing paired full-path control/candidate rows");
  } else {
    for (const column of requiredPairedColumns) {
      if (!pairedTable.header.includes(column)) failures.push(`missing paired column ${column}`);
    }
    for (const row of pairedTable.rows) {
      const condition = row["Condition"] ?? "";
      const temperature = row["Temperature"] ?? "";
      const pair = row["Pair"] ?? "";
      if (!["idle", "shared-load"].includes(condition)) failures.push(`bad condition ${condition}`);
      if (!["cold", "warm"].includes(temperature)) {
        failures.push(`bad temperature ${temperature}`);
      }
      if (!/^\d+$/u.test(pair)) failures.push(`bad pair ${pair}`);
      if (row["Workers"] !== "2" || (workers !== undefined && row["Workers"] !== workers)) {
        failures.push(`paired row worker mismatch (${condition}/${temperature}/${pair})`);
      }
      if (row["Environment"] !== environment) {
        failures.push(`paired row environment mismatch (${condition}/${temperature}/${pair})`);
      }
      if (row["Case inventory"] !== inventory) {
        failures.push(`paired row case inventory mismatch (${condition}/${temperature}/${pair})`);
      }
      const controlElapsed = gh663ParseNumber(row["Control elapsed s"]);
      const candidateElapsed = gh663ParseNumber(row["Candidate elapsed s"]);
      const delta = gh663ParseNumber(row["Delta s"]);
      const variation = gh663ParseNumber(row["Variation pct"]);
      if (
        controlElapsed === undefined ||
        candidateElapsed === undefined ||
        controlElapsed <= 0 ||
        candidateElapsed <= 0
      ) {
        failures.push(`non-numeric elapsed row (${condition}/${temperature}/${pair})`);
        continue;
      }
      if (delta === undefined || Math.abs(delta - (candidateElapsed - controlElapsed)) > 0.2) {
        failures.push(`delta mismatch (${condition}/${temperature}/${pair})`);
      }
      const expectedVariation = ((candidateElapsed - controlElapsed) / controlElapsed) * 100;
      if (variation === undefined || Math.abs(variation - expectedVariation) > 0.3) {
        failures.push(`variation mismatch (${condition}/${temperature}/${pair})`);
      }
      pairedKeys.add(`${condition}:${temperature}:${pair}`);
      pairedRows.push({
        condition,
        temperature,
        pair,
        control: controlElapsed,
        candidate: candidateElapsed,
      });
      const bucket = byCondition.get(condition) ?? { control: [], candidate: [] };
      bucket.control.push(controlElapsed);
      bucket.candidate.push(candidateElapsed);
      byCondition.set(condition, bucket);
    }
    for (const condition of ["idle", "shared-load"]) {
      for (const temperature of ["cold", "warm"]) {
        const found = pairedTable.rows.some(
          (row) => row["Condition"] === condition && row["Temperature"] === temperature,
        );
        if (!found) failures.push(`missing paired row for ${condition}/${temperature}`);
      }
      const bucket = byCondition.get(condition);
      if (bucket === undefined || bucket.control.length < 2) {
        failures.push(`condition ${condition} is not repeated across cold and warm pairs`);
      }
    }
    if (outcome?.toLowerCase() === "kept") {
      const slowerRows = pairedRows.filter((row) => !(row.candidate < row.control));
      if (slowerRows.length > 0) {
        failures.push(
          `kept outcome has no repeatable full-path improvement for ${slowerRows
            .map((row) => `${row.condition}/${row.temperature}/${row.pair}`)
            .join(", ")}`,
        );
      }
    }
  }

  const loadSection = gh663SectionText(text, "Load snapshots");
  const loadTables = loadSection === undefined ? [] : gh663ParseMarkdownTables(loadSection);
  const loadTable = loadTables[0];
  const requiredLoadColumns = [
    "Run",
    "Condition",
    "Temperature",
    "Pair",
    "Side",
    "SHA",
    "Loadavg before",
    "Loadavg after",
    "MemAvailable MiB before",
    "MemAvailable MiB after",
    "Exit",
  ];
  if (loadTable === undefined || loadTable.rows.length === 0) {
    failures.push("missing load snapshot rows");
  } else {
    for (const column of requiredLoadColumns) {
      if (!loadTable.header.includes(column)) failures.push(`missing load column ${column}`);
    }
    for (const row of loadTable.rows) {
      if (!/^\d+\.\d+ \d+\.\d+ \d+\.\d+$/u.test(row["Loadavg before"] ?? "")) {
        failures.push(`bad before load snapshot ${row["Run"] ?? ""}`);
      }
      if (!/^\d+\.\d+ \d+\.\d+ \d+\.\d+$/u.test(row["Loadavg after"] ?? "")) {
        failures.push(`bad after load snapshot ${row["Run"] ?? ""}`);
      }
      if (gh663ParseNumber(row["MemAvailable MiB before"]) === undefined) {
        failures.push(`bad before memory snapshot ${row["Run"] ?? ""}`);
      }
      if (gh663ParseNumber(row["MemAvailable MiB after"]) === undefined) {
        failures.push(`bad after memory snapshot ${row["Run"] ?? ""}`);
      }
      if (gh663ParseNumber(row["Exit"]) === undefined) {
        failures.push(`bad exit code ${row["Run"] ?? ""}`);
      }
    }
    const acceptedCandidateSnapshotShas = new Set<string>();
    if (deliveredCandidate !== undefined) acceptedCandidateSnapshotShas.add(deliveredCandidate);
    if (measuredDetached !== undefined) acceptedCandidateSnapshotShas.add(measuredDetached);
    for (const key of pairedKeys) {
      const [condition, temperature, pair] = key.split(":");
      for (const side of ["control", "candidate"] as const) {
        const snapshot = loadTable.rows.find(
          (row) =>
            row["Condition"] === condition &&
            row["Temperature"] === temperature &&
            row["Pair"] === pair &&
            row["Side"] === side,
        );
        if (snapshot === undefined) {
          failures.push(`missing ${side} load snapshot for ${key}`);
        } else if (side === "control") {
          if (snapshot["SHA"] !== control) {
            failures.push(`load snapshot SHA mismatch for ${side} ${key}`);
          }
        } else if (!acceptedCandidateSnapshotShas.has(snapshot["SHA"] ?? "")) {
          failures.push(`load snapshot SHA mismatch for ${side} ${key}`);
        }
      }
    }
  }

  const perFileSection = gh663SectionText(text, "Per-file effect");
  const perFileTables =
    perFileSection === undefined ? [] : gh663ParseMarkdownTables(perFileSection);
  const perFileTable = perFileTables[0];
  if (perFileTable === undefined || perFileTable.rows.length === 0) {
    failures.push("missing per-file effect rows");
  } else {
    for (const column of ["File", "Control avg ms", "Candidate avg ms", "Delta ms", "Delta pct"]) {
      if (!perFileTable.header.includes(column)) failures.push(`missing per-file column ${column}`);
    }
    const boundaries = perFileTable.rows.find(
      (row) => row["File"] === "tests/boundaries/boundaries.test.ts",
    );
    if (boundaries === undefined) failures.push("missing per-file effect row for boundaries");
    for (const row of perFileTable.rows) {
      const controlMs = gh663ParseNumber(row["Control avg ms"]);
      const candidateMs = gh663ParseNumber(row["Candidate avg ms"]);
      const deltaMs = gh663ParseNumber(row["Delta ms"]);
      const deltaPct = gh663ParseNumber(row["Delta pct"]);
      if (controlMs === undefined || candidateMs === undefined || controlMs <= 0) {
        failures.push(`non-numeric per-file row ${row["File"] ?? ""}`);
        continue;
      }
      if (deltaMs === undefined || Math.abs(deltaMs - (candidateMs - controlMs)) > 0.3) {
        failures.push(`per-file delta mismatch ${row["File"] ?? ""}`);
      }
      const expectedPct = ((candidateMs - controlMs) / controlMs) * 100;
      if (deltaPct === undefined || Math.abs(deltaPct - expectedPct) > 0.3) {
        failures.push(`per-file pct mismatch ${row["File"] ?? ""}`);
      }
    }
  }
  return failures;
};

const gh663ProfileBaseSha = (): string => {
  const match = /- Fixed base revision SHA:\s*`([0-9a-f]{7,40})`/u.exec(read(GH_663_PROFILE_PATH));
  const sha = match?.[1];
  if (sha === undefined) throw new Error("profile.md has no fixed base revision SHA");
  return sha;
};

const gh663SourceFileFromText = (name: string, text: string): ts.SourceFile =>
  ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);

const GH_663_OPTIMIZED_SOURCE_PATHS = [
  "tests/boundaries/boundaries.test.ts",
  "tests/boundaries/harness.ts",
  "tests/fixtures/harness/private-scratch.ts",
] as const;

const GH_663_UNCHANGED_SLOW_SUITES = [
  "tests/checks/ci-checks.test.ts",
  "tests/acceptance/resident-state-service-lifecycle.acceptance.test.ts",
  "tests/checks/prior-identity-hermetic.test.ts",
  "tests/checks/install-launcher-installer.test.ts",
  "tests/behaviour/queue-reconcile-read-cost.test.ts",
  "tests/behaviour/queue-reconcile-bounds.test.ts",
  "tests/fixtures/queue/reconcile/harness.ts",
  "tests/fixtures/queue/cli/harness.ts",
  "tests/fixtures/queue/production/harness.ts",
  "tests/fixtures/projects/temp-repos.ts",
] as const;

const GH_663_FORBIDDEN_SOURCE_PATTERNS: readonly RegExp[] = [
  /\btest\.skip\s*\(/u,
  /\btest\.todo\s*\(/u,
  /\bdescribe\.skip\s*\(/u,
  /\bdescribe\.todo\s*\(/u,
  /\btest\.only\s*\(/u,
  /\bdescribe\.only\s*\(/u,
  /\bit\.skip\s*\(/u,
  /\bit\.todo\s*\(/u,
  /\bmock\s*\(/u,
  /\bmock\.module\s*\(/u,
  /\bspyOn\s*\(/u,
  /--no-isolate\b/u,
  /--bail\b/u,
  /--filter\b/u,
  /--shard\b/u,
  /--passWithNoTests\b/u,
  /--changed\b/u,
  /\|\|\s*true\b/u,
];

describe("GH-663 TC-06 profile report validator", () => {
  const profileText = read(GH_663_PROFILE_PATH);

  test("committed profile.md matches fixed-base timing, work-count, fixture and contributor evidence", () => {
    expect(validateGh663ProfileReport(profileText)).toEqual([]);
    expect(gh663ProfileBaseSha()).toBe(GH_663_FIXED_BASE_SHA);
  }, 30_000);

  test("planted stub, omitted timing/work-count rows, misstated counts and non-largest contributor are rejected", () => {
    expect(validateGh663ProfileReport("# stub").length).toBeGreaterThan(0);
    const missingTiming = profileText.replace(
      /^\| tests\/checks\/ci-checks\.test\.ts \| \d+ \| \d+\.\d{2} \|\n/mu,
      "",
    );
    expect(missingTiming).not.toBe(profileText);
    expect(
      validateGh663ProfileReport(missingTiming).some((failure) =>
        failure.includes("missing timing row tests/checks/ci-checks.test.ts"),
      ),
    ).toBe(true);
    const missingWorkRow = profileText.replace(/^\| tests\/boundaries\/harness\.ts \|.*\n/mu, "");
    expect(missingWorkRow).not.toBe(profileText);
    expect(
      validateGh663ProfileReport(missingWorkRow).some((failure) =>
        failure.includes("missing work-count row tests/boundaries/harness.ts"),
      ),
    ).toBe(true);
    const misstatedCount = profileText.replace(
      "| tests/checks/ci-checks.test.ts | 10 | 13 | 23 |",
      "| tests/checks/ci-checks.test.ts | 11 | 13 | 24 |",
    );
    expect(misstatedCount).not.toBe(profileText);
    expect(
      validateGh663ProfileReport(misstatedCount).some((failure) =>
        failure.includes("work-count mismatch tests/checks/ci-checks.test.ts mkdtempSync"),
      ),
    ).toBe(true);
    const nonLargest = profileText.replace(
      "Largest demonstrated contributor: `tests/boundaries/boundaries.test.ts`",
      "Largest demonstrated contributor: `tests/checks/ci-checks.test.ts`",
    );
    expect(nonLargest).not.toBe(profileText);
    expect(
      validateGh663ProfileReport(nonLargest).some((failure) =>
        failure.includes("is not the largest timing row"),
      ),
    ).toBe(true);
    const unknownBase = profileText.replace(
      GH_663_FIXED_BASE_SHA,
      "ffffffffffffffffffffffffffffffffffffffff",
    );
    expect(
      validateGh663ProfileReport(unknownBase).some((failure) =>
        failure.includes("does not resolve"),
      ),
    ).toBe(true);
  }, 30_000);
});

describe("GH-663 TC-07 paired benchmark report validator", () => {
  const benchmarkText = read(GH_663_BENCHMARK_PATH);
  const control = /^- Control SHA:\s*`([0-9a-f]{7,40})`/mu.exec(benchmarkText)?.[1] ?? "";
  const deliveredCandidate =
    /^- Delivered candidate SHA:\s*`([0-9a-f]{7,40})`/mu.exec(benchmarkText)?.[1] ??
    /^- Candidate SHA:\s*`([0-9a-f]{7,40})`/mu.exec(benchmarkText)?.[1] ??
    "";
  const measuredDetached =
    /^- Measured detached[^\n:]*SHA:\s*`([0-9a-f]{7,40})`/mu.exec(benchmarkText)?.[1] ?? "";

  test("committed benchmark.md proves reachable SHA discipline, tests-only diff, paired rows, load snapshots and outcome", () => {
    expect(control).toBe("bf9e4bea9f1d882efb9fcbb6d3cbdd31a179b4f5");
    expect(deliveredCandidate).toBe("60cfcba9d00c5fa6e79109b1c3f1279f3d038ffa");
    expect(measuredDetached).toBe("229f2ae123787021215e689d4882b3e527987645");
    expect(validateGh663BenchmarkReport(benchmarkText)).toEqual([]);
  }, 30_000);

  test("planted stub, missing rows, equal/substituted/non-ancestor SHA, manifest non-tests path, environment, worker, inventory and hard 90 s threshold controls are rejected", () => {
    expect(validateGh663BenchmarkReport("# stub").length).toBeGreaterThan(0);
    const missingPairs = benchmarkText.replace(/^\| (?:idle|shared-load) \|.*\n/gmu, "");
    expect(missingPairs).not.toBe(benchmarkText);
    expect(
      validateGh663BenchmarkReport(missingPairs).some((failure) =>
        failure.includes("missing paired full-path"),
      ),
    ).toBe(true);
    const equalSha = benchmarkText.replaceAll(deliveredCandidate, control);
    expect(
      validateGh663BenchmarkReport(equalSha).some((failure) =>
        failure.includes("control and delivered candidate SHAs are equal"),
      ),
    ).toBe(true);
    const substitutedControl = benchmarkText.replaceAll(
      control,
      "e480c8dd0431893bf1f0cf27fe7c7bd23b78f510",
    );
    expect(substitutedControl).not.toBe(benchmarkText);
    expect(
      validateGh663BenchmarkReport(substitutedControl).some((failure) =>
        failure.includes("substituted"),
      ),
    ).toBe(true);
    const nonAncestorReader: Gh663GitReader = {
      ...GH_663_GIT_READER,
      resolvesCommit: (sha) =>
        sha === control || sha === deliveredCandidate
          ? true
          : GH_663_GIT_READER.resolvesCommit(sha),
      isAncestor: (left, right) =>
        left === control && right === deliveredCandidate
          ? false
          : GH_663_GIT_READER.isAncestor(left, right),
    };
    expect(
      validateGh663BenchmarkReport(benchmarkText, nonAncestorReader).some((failure) =>
        failure.includes("not an ancestor"),
      ),
    ).toBe(true);
    const nonTestsManifest = benchmarkText.replace(
      /^(- Control\.\.delivered-candidate diff:[^\n]*)$/mu,
      "$1, `packages/core/src/index.ts` (M)",
    );
    expect(nonTestsManifest).not.toBe(benchmarkText);
    expect(
      validateGh663BenchmarkReport(nonTestsManifest).some((failure) =>
        failure.includes("non-tests path"),
      ),
    ).toBe(true);
    const envMutation = benchmarkText.replace(
      /^(- Environment fingerprint:\s*)`[^`]+`/mu,
      "$1`changed-environment`",
    );
    expect(envMutation).not.toBe(benchmarkText);
    expect(
      validateGh663BenchmarkReport(envMutation).some((failure) =>
        failure.includes("environment mismatch"),
      ),
    ).toBe(true);
    const workerMutation = benchmarkText.replace(
      /^- Worker count:\s*`?2`?/mu,
      "- Worker count: `3`",
    );
    expect(workerMutation).not.toBe(benchmarkText);
    expect(
      validateGh663BenchmarkReport(workerMutation).some((failure) =>
        failure.includes("worker count must be 2"),
      ),
    ).toBe(true);
    const inventoryMutation = benchmarkText.replace(
      /^(- Case inventory:\s*)`[^`]+`/mu,
      "$1`17000 tests / 1900 files / 0 skipped`",
    );
    expect(inventoryMutation).not.toBe(benchmarkText);
    expect(
      validateGh663BenchmarkReport(inventoryMutation).some((failure) =>
        failure.includes("case inventory metadata disagrees"),
      ),
    ).toBe(true);
    const wrongSnapshotSha = benchmarkText.replaceAll(
      `| candidate | ${measuredDetached} |`,
      `| candidate | ${control} |`,
    );
    expect(wrongSnapshotSha).not.toBe(benchmarkText);
    expect(
      validateGh663BenchmarkReport(wrongSnapshotSha).some((failure) =>
        failure.includes("load snapshot SHA mismatch"),
      ),
    ).toBe(true);
    const hardThreshold = `${benchmarkText}\n- 90 s is a hard threshold: runs over 90 s fail.\n`;
    expect(
      validateGh663BenchmarkReport(hardThreshold).some((failure) =>
        failure.includes("hard 90 s pass/fail threshold"),
      ),
    ).toBe(true);
  }, 30_000);

  test("a planted changed test-declaration count or GH-663-range added .test.ts is rejected while a later unrelated main-tools test file stays green", () => {
    const declaredCountReader: Gh663GitReader = {
      ...GH_663_GIT_READER,
      blobAt: (rev, path) => {
        if (rev === GH_663_FIXED_BASE_SHA && path === "tests/boundaries/boundaries.test.ts") {
          const original = GH_663_GIT_READER.blobAt(rev, path) ?? "";
          return `${original}\ntest("planted extra", () => {}, 30_000);\n`;
        }
        return GH_663_GIT_READER.blobAt(rev, path);
      },
    };
    expect(
      validateGh663BenchmarkReport(benchmarkText, declaredCountReader).some((failure) =>
        failure.includes("test declaration count changed"),
      ),
    ).toBe(true);
    const newManifestTest = benchmarkText.replace(
      /^(- Control\.\.delivered-candidate diff:[^\n]*)$/mu,
      "$1, `tests/boundaries/planted.test.ts` (A)",
    );
    expect(newManifestTest).not.toBe(benchmarkText);
    expect(
      validateGh663BenchmarkReport(newManifestTest).some((failure) =>
        failure.includes("adds new test file"),
      ),
    ).toBe(true);
    const inRangeTreeTestReader: Gh663GitReader = {
      ...GH_663_GIT_READER,
      workingTreeDiffNameStatus: (base) => {
        const real = GH_663_GIT_READER.workingTreeDiffNameStatus(base) ?? "";
        return `A\ttests/boundaries/later.test.ts\n${real}`;
      },
    };
    expect(
      validateGh663BenchmarkReport(benchmarkText, inRangeTreeTestReader).some((failure) =>
        failure.includes("fixed-base..tree diff adds new test file"),
      ),
    ).toBe(true);
    const realDiffNewTestReader: Gh663GitReader = {
      ...GH_663_GIT_READER,
      resolvesCommit: (sha) =>
        sha === control || sha === deliveredCandidate
          ? true
          : GH_663_GIT_READER.resolvesCommit(sha),
      isAncestor: (left, right) =>
        left === control && right === deliveredCandidate
          ? true
          : GH_663_GIT_READER.isAncestor(left, right),
      diffNameStatus: (left, right) => {
        const real = GH_663_GIT_READER.diffNameStatus(left, right) ?? "";
        return `A\ttests/boundaries/planted.test.ts\n${real}`;
      },
    };
    expect(
      validateGh663BenchmarkReport(benchmarkText, realDiffNewTestReader).some((failure) =>
        failure.includes("adds new test file"),
      ),
    ).toBe(true);
    const laterUnrelatedTestReader: Gh663GitReader = {
      ...GH_663_GIT_READER,
      workingTreeDiffNameStatus: (base) => {
        const real = GH_663_GIT_READER.workingTreeDiffNameStatus(base) ?? "";
        return `A\ttests/later/later.test.ts\n${real}`;
      },
    };
    expect(validateGh663BenchmarkReport(benchmarkText, laterUnrelatedTestReader)).toEqual([]);
  }, 30_000);

  test("validates in a fresh clone after squash landing where pre-squash commits do not resolve, even after a later main-tools commit adds a test file, and accepts either candidate SHA in load-snapshot rows", () => {
    const absentPreSquash = new Set([
      control,
      deliveredCandidate,
      measuredDetached,
      "e480c8dd0431893bf1f0cf27fe7c7bd23b78f510",
    ]);
    const postSquashReader: Gh663GitReader = {
      ...GH_663_GIT_READER,
      resolvesCommit: (sha) =>
        absentPreSquash.has(sha) ? false : GH_663_GIT_READER.resolvesCommit(sha),
      isAncestor: (left, right) => {
        if (absentPreSquash.has(left) || absentPreSquash.has(right)) {
          throw new Error("pre-squash ancestry must not be required after squash landing");
        }
        return GH_663_GIT_READER.isAncestor(left, right);
      },
      diffNameStatus: (left, right) => {
        if (absentPreSquash.has(left) || absentPreSquash.has(right)) {
          throw new Error("pre-squash diff must not be required after squash landing");
        }
        return GH_663_GIT_READER.diffNameStatus(left, right);
      },
      workingTreeDiffNameStatus: (base) => {
        const real = GH_663_GIT_READER.workingTreeDiffNameStatus(base) ?? "";
        return `A\ttests/later/later.test.ts\n${real}`;
      },
      blobAt: (rev, path) => {
        if (absentPreSquash.has(rev)) {
          throw new Error("pre-squash blob must not be required after squash landing");
        }
        return GH_663_GIT_READER.blobAt(rev, path);
      },
    };
    expect(validateGh663BenchmarkReport(benchmarkText, postSquashReader)).toEqual([]);
    const deliveredSnapshotText = benchmarkText.replaceAll(
      `| candidate | ${measuredDetached} |`,
      `| candidate | ${deliveredCandidate} |`,
    );
    expect(deliveredSnapshotText).not.toBe(benchmarkText);
    expect(validateGh663BenchmarkReport(deliveredSnapshotText, postSquashReader)).toEqual([]);
  }, 30_000);
});

describe("GH-663 TC-03 preserved boundary case inventory, planted controls and narrowing invariants", () => {
  test("the optimized boundaries suite preserves baseline case IDs, counts, planted controls and real boundaries", () => {
    const baseSha = gh663ProfileBaseSha();
    const ruleIds = RULE_CASES.map((entry) => entry.id);
    const ambientIds = AMBIENT_CASES.map((entry) => entry.id);
    expect(ruleIds).toHaveLength(106);
    expect(ambientIds).toHaveLength(41);
    const allIds = new Set([...ruleIds, ...ambientIds]);
    expect(allIds.size).toBe(147);
    expect(RULE_CASES.filter((entry) => entry.expect === "violation")).toHaveLength(68);
    expect(RULE_CASES.filter((entry) => entry.expect === "clean")).toHaveLength(38);
    expect(AMBIENT_CASES.filter((entry) => entry.expect === "violation")).toHaveLength(39);
    expect(AMBIENT_CASES.filter((entry) => entry.expect === "clean")).toHaveLength(2);
    for (const planted of [
      "matrix-cli-mcp",
      "matrix-control-adapters-core-contracts",
      "runtime-control-provider-github",
      "ambient-branding-process-env",
      "ambient-control-cli-surface",
    ]) {
      expect(allIds.has(planted), planted).toBe(true);
    }
    const fixtureText = read("tests/boundaries/fixtures/cases.ts");
    expect(gh663GitBlobAt(baseSha, "tests/boundaries/fixtures/cases.ts")).toBe(fixtureText);
    const boundariesText = read("tests/boundaries/boundaries.test.ts");
    const baseBoundariesText = gh663GitBlobAt(baseSha, "tests/boundaries/boundaries.test.ts") ?? "";
    expect(baseBoundariesText.length).toBeGreaterThan(0);
    const testCallLines = boundariesText.split("\n").filter((line) => /^\s*test\(/u.test(line));
    const baseTestCallLines = baseBoundariesText
      .split("\n")
      .filter((line) => /^\s*test\(/u.test(line));
    expect(baseTestCallLines).toHaveLength(9);
    expect(testCallLines).toHaveLength(9);
    expect(RULE_CASES.length + AMBIENT_CASES.length + (testCallLines.length - 2)).toBe(154);
    const currentDeclarations = testDeclarationsOf(
      gh663SourceFileFromText("tests/boundaries/boundaries.test.ts", boundariesText),
    ).map((entry) => ({ name: entry.name, timeoutMs: entry.timeoutMs ?? null }));
    const baseDeclarations = testDeclarationsOf(
      gh663SourceFileFromText("tests/boundaries/boundaries.test.ts", baseBoundariesText),
    ).map((entry) => ({ name: entry.name, timeoutMs: entry.timeoutMs ?? null }));
    expect(currentDeclarations).toEqual(baseDeclarations);
    expect(currentDeclarations.filter((entry) => entry.timeoutMs === 120_000)).toHaveLength(2);
    expect(currentDeclarations.every((entry) => (entry.timeoutMs ?? 0) >= 30_000)).toBe(true);
    expect(boundariesText).toContain('if (fixture.expect === "violation")');
    expect(boundariesText).toContain("cruiseCleanBaseline(fixture.packages, fixture.extraFiles)");
    expect(boundariesText).toContain(
      "expect(after.violations.map((violation) => violation.rule)).toContain",
    );
    expect(boundariesText).toContain('require("../../.dependency-cruiser.cjs")');
    expect(boundariesText).toContain('from "../../scripts/checks/ambient-globals"');
    const harnessText = read("tests/boundaries/harness.ts");
    expect(harnessText).toContain("node_modules/.bin/depcruise");
    expect(harnessText).toContain("spawnSync(DEPCRUISE");
    expect(harnessText).toContain("timeout: 120_000");
    expect(harnessText).toContain("symlinkSync(");
    expect(harnessText).toContain('"package.json"');
    const sharedSupport = read("tests/fixtures/harness/private-scratch.ts");
    expect(sharedSupport).toContain("copyFileSync(");
    expect(sharedSupport).toContain("symlinkSync(");
    expect(sharedSupport).toContain("assertImmutableInputUnchanged");
    for (const suite of GH_663_UNCHANGED_SLOW_SUITES) {
      const baseBlob = gh663GitBlobAt(baseSha, suite);
      const deliveredBlob = gh663GitBlobAt(GH_663_DELIVERED_CANDIDATE_SHA, suite);
      if (baseBlob !== undefined && deliveredBlob !== undefined) {
        expect(deliveredBlob, suite).toBe(baseBlob);
      }
    }
  }, 30_000);

  test("no narrowing, skip, mock-away or timeout relaxation was introduced and scripts/gate wiring stay unchanged", () => {
    for (const path of GH_663_OPTIMIZED_SOURCE_PATHS) {
      const text = read(path);
      for (const pattern of GH_663_FORBIDDEN_SOURCE_PATTERNS) {
        expect(pattern.test(text), `${path} matched ${String(pattern)}`).toBe(false);
      }
    }
    const toolSource = sourceOfTool();
    expect(toolSource).toContain("--passWithNoTests");
    expect(toolSource).toContain("--filter");
    expect(toolSource).toContain("--bail");
    expect(toolSource).toContain("--shard");
    expect(toolSource).toContain("--changed");
    expect(toolSource).not.toContain("--no-isolate");
    expect(scripts()["test"]).toBe(TOOL_INVOCATION);
    const steps = (scripts()["check"] ?? "").split(" && ");
    expect(steps).toHaveLength(21);
    expect(steps).toEqual(GATE_CHAIN_STEP_IDS.map((id) => GATE_STEP_TABLE[id].argv.join(" ")));
    expect([...PARALLEL_ISOLATED_SUITES]).toEqual([
      "tests/checks/forbidden-literals.test.ts",
      "tests/checks/privacy-release.test.ts",
      "tests/checks/namespace-gate-binding.test.ts",
    ]);
    expect(DEFAULT_TEST_PARALLEL_WORKERS).toBe(2);
    expect([...WALL_CLOCK_BUDGET_SUITES]).toEqual([
      "tests/conformance/dispatch/dispatch-parity-battery.test.ts",
    ]);
    expect([...DEDICATED_CI_ONLY_SUITES]).toEqual([
      "tests/behaviour/daemon-foreground-stop-latency.test.ts",
      "tests/behaviour/projects-performance.test.ts",
    ]);
    for (const bypass of BYPASS_TOKENS) {
      expect(scripts()["test"] ?? "").not.toContain(bypass);
      expect(scripts()["check"] ?? "").not.toContain(bypass);
    }
  }, 30_000);
});

describe("GH-663 TC-03 shared scratch and immutable input invariants", () => {
  test("two mutations receive distinct private scratch directories and immutable input bytes stay unchanged", () => {
    const scratchA = createPrivateScratch("gh663-gate-mutation-a");
    const scratchB = createPrivateScratch("gh663-gate-mutation-b");
    try {
      expect(scratchA.root).not.toBe(scratchB.root);
      expect(scratchA.root).toContain("gh663-private-scratch");
      expect(scratchB.root).toContain("gh663-private-scratch");
      const input = immutableInput("gh663-gate-invariants-shared-input", (root) => {
        mkdirSync(join(root, "nested"), { recursive: true });
        writeFileSync(join(root, "fixture.txt"), "immutable-bytes\n");
        writeFileSync(join(root, "nested", "data.txt"), "nested-bytes\n");
      });
      const digestBefore = input.digest;
      const treeBefore = treeDigest(input.root);
      const bytesBefore = readFileSync(join(input.root, "fixture.txt"), "utf8");
      copyImmutableToScratch(input, scratchA);
      copyImmutableToScratch(input, scratchB);
      writeFileSync(join(scratchA.root, "fixture.txt"), "mutation-a\n");
      writeFileSync(join(scratchB.root, "fixture.txt"), "mutation-b\n");
      expect(readFileSync(join(scratchA.root, "fixture.txt"), "utf8")).toBe("mutation-a\n");
      expect(readFileSync(join(scratchB.root, "fixture.txt"), "utf8")).toBe("mutation-b\n");
      expect(readFileSync(join(input.root, "fixture.txt"), "utf8")).toBe(bytesBefore);
      expect(treeDigest(input.root)).toBe(treeBefore);
      expect(input.digest).toBe(digestBefore);
      expect(() => assertImmutableInputUnchanged(input)).not.toThrow();
    } finally {
      scratchA.dispose();
      scratchB.dispose();
      disposeImmutableInputs();
    }
  }, 30_000);

  test("owned cleanup removes only its scratch and leaves sibling and live files untouched", () => {
    const owner = createPrivateScratch("gh663-gate-owner");
    const sibling = createPrivateScratch("gh663-gate-sibling");
    try {
      writeFileSync(join(owner.root, "owned.txt"), "owned\n");
      writeFileSync(join(sibling.root, "live.txt"), "live\n");
      owner.dispose();
      expect(existsSync(owner.root)).toBe(false);
      expect(existsSync(sibling.root)).toBe(true);
      expect(readFileSync(join(sibling.root, "live.txt"), "utf8")).toBe("live\n");
    } finally {
      owner.dispose();
      sibling.dispose();
    }
  }, 30_000);

  test("a planted write into the shared input is rejected or detected by the digest invariant", () => {
    try {
      const input = immutableInput("gh663-gate-invariants-planted-write", (root) => {
        writeFileSync(join(root, "fixture.txt"), "immutable-bytes\n");
      });
      const detectedByDigest = (candidate: ReturnType<typeof immutableInput>): boolean => {
        try {
          assertImmutableInputUnchanged(candidate);
          return false;
        } catch {
          return true;
        }
      };
      expect(detectedByDigest({ ...input, digest: "0".repeat(64) })).toBe(true);
      let writeRejected = false;
      try {
        writeFileSync(join(input.root, "planted-tamper.txt"), "tamper\n");
      } catch {
        writeRejected = true;
      }
      expect(writeRejected || detectedByDigest(input)).toBe(true);
    } finally {
      disposeImmutableInputs();
    }
  }, 30_000);

  test("the boundaries suite disposes shared input roots after all cases and sealed roots are removed", () => {
    const boundariesSource = read("tests/boundaries/boundaries.test.ts");
    expect(boundariesSource).toContain(
      'import { afterAll, describe, expect, test } from "bun:test";',
    );
    expect(boundariesSource).toMatch(
      /afterAll\(\(\)\s*=>\s*\{\s*disposeImmutableInputs\(\);\s*\}\)/u,
    );
    const sharedSupport = read("tests/fixtures/harness/private-scratch.ts");
    expect(sharedSupport).toContain("makeTreeWritable(root)");
    const input = immutableInput("gh663-gate-shared-root-disposal", (root) => {
      mkdirSync(join(root, "nested"), { recursive: true });
      writeFileSync(join(root, "fixture.txt"), "sealed-disposal\n");
    });
    const root = input.root;
    const sharedRoot = dirname(root);
    try {
      expect(existsSync(root)).toBe(true);
      disposeImmutableInputs();
      expect(existsSync(root)).toBe(false);
      expect(existsSync(sharedRoot)).toBe(false);
    } finally {
      disposeImmutableInputs();
    }
  }, 30_000);
});
