/**
 * TC-CHGSET-050..058 — the pre-check wired ahead of the battery.
 *
 * TC-050..054 prove the runner's pre-spawn seam and the production wiring on the
 * `run` command path: zero test-process spawns on `missing-changeset` and
 * `cannot-classify`, exactly one on `satisfied`, and the battery's own verdict
 * unchanged. TC-055..058 (aggregate position and stop semantics, the aggregate
 * re-pins, and CI topology) live in this suite too and are authored by the
 * phase that lands the aggregate step.
 *
 * The production pre-check is never imported here or by the runner: TC-054
 * observes it at process level through a child side effect and the pre-spawn
 * timing file.
 */
import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { parse as parseYaml } from "yaml";
import { GATE_CHAIN_STEP_IDS, GATE_STEP_TABLE } from "../../packages/core/src/contracts/index";
import { BASH_JOBS, TS_JOBS } from "../../scripts/checks/ci-topology";
import {
  ALTERNATE_AGGREGATES,
  NAMED_CHECKS,
  validate as validateScriptSurface,
} from "../../scripts/checks/script-surface";
import {
  batteryIgnorePatterns,
  type ChildRunner,
  DATA_FILE_RELATIVE,
  DEFAULT_TEST_PARALLEL_WORKERS,
  EMPTY_TIMING_DOCUMENT,
  PARALLEL_ISOLATED_SUITES,
  PATH_IGNORE_PATTERNS_FLAG,
  type PreCheckAnswer,
  runBattery,
  TIMING_FLAGS,
  TIMING_PATH_RELATIVE,
  WALL_CLOCK_BUDGET_SUITES,
} from "../../scripts/gate/battery-durations";
import { createReleaseRepo, PRECHECK_PATH } from "../checks/changeset-support";
import { childGreen } from "../fixtures/gate/scripts/child-green";
import { GH664_RECORDED_OUTCOME as GH664_OUTCOME } from "../structure/build-artifact-entry-support";

const ROOT = process.cwd();
const DECLARED_MAP = "version: 1\nbudgetMs: 300000\nentries: []\n";
const RUNNER_PATH = "scripts/gate/battery-durations.ts";

const loadMapOf =
  (text: string | undefined) =>
  (path: string): string | undefined =>
    path === DATA_FILE_RELATIVE ? text : undefined;

const scratchRoot = (): string => mkdtempSync(join(ROOT, "tmp/tmpdir/gate-423-wire-"));

const recording =
  (calls: string[][], delegate: ChildRunner): ChildRunner =>
  (input) => {
    calls.push([...input.arguments]);
    return delegate(input);
  };

const ans = (
  verdict: PreCheckAnswer["verdict"],
  exitCode: PreCheckAnswer["exitCode"],
  message: string,
): PreCheckAnswer => ({
  verdict,
  exitCode,
  message,
});

describe("TC-CHGSET-050..053 the runner's pre-spawn seam", () => {
  test("TC-CHGSET-050 a missing changeset spawns no test process, prints no table, writes no timing file", async () => {
    const root = scratchRoot();
    try {
      const calls: string[][] = [];
      const message = "missing changeset: probe message for TC-050";
      const outcome = await runBattery({
        root,
        pathExists: () => true,
        preCheck: () => ans("missing-changeset", 1, message),
        childRunner: recording(calls, childGreen(EMPTY_TIMING_DOCUMENT)),
        loadMap: loadMapOf(DECLARED_MAP),
        write: () => undefined,
        writeDiagnostic: () => undefined,
      });
      expect(calls).toHaveLength(0);
      expect(outcome.exitCode).toBe(1);
      expect(outcome.diagnostic).toBe(message);
      expect(outcome.table).toBeUndefined();
      expect(existsSync(join(root, TIMING_PATH_RELATIVE))).toBe(false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);

  test("TC-CHGSET-051 cannot-classify spawns no test process and is never coerced to 0", async () => {
    const root = scratchRoot();
    try {
      const calls: string[][] = [];
      const message = "cannot-classify: the base could not be resolved; fetch the base branch";
      const outcome = await runBattery({
        root,
        pathExists: () => true,
        preCheck: () => ans("cannot-classify", 2, message),
        childRunner: recording(calls, childGreen(EMPTY_TIMING_DOCUMENT)),
        loadMap: loadMapOf(DECLARED_MAP),
        write: () => undefined,
        writeDiagnostic: () => undefined,
      });
      expect(calls).toHaveLength(0);
      expect(outcome.exitCode).toBe(2);
      expect(outcome.exitCode).not.toBe(0);
      expect(outcome.diagnostic).toContain("cannot-classify");
      expect(outcome.table).toBeUndefined();
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);

  test("TC-CHGSET-052 a satisfied pre-check spawns the main and final children with the declared arguments", async () => {
    const root = scratchRoot();
    try {
      const calls: string[][] = [];
      const outcome = await runBattery({
        root,
        pathExists: () => true,
        preCheck: () => ans("satisfied", 0, "satisfied"),
        childRunner: recording(calls, childGreen(EMPTY_TIMING_DOCUMENT)),
        loadMap: loadMapOf(DECLARED_MAP),
        write: () => undefined,
        writeDiagnostic: () => undefined,
      });
      expect(calls).toHaveLength(3);
      expect(calls[0]).toEqual([
        "test",
        `--parallel=${DEFAULT_TEST_PARALLEL_WORKERS}`,
        `${TIMING_FLAGS[0]}=${TIMING_PATH_RELATIVE}`,
        TIMING_FLAGS[1],
        ...batteryIgnorePatterns().map((pattern) => `${PATH_IGNORE_PATTERNS_FLAG}=${pattern}`),
      ]);
      expect(calls[1]).toEqual([
        "test",
        "--max-concurrency=1",
        `${TIMING_FLAGS[0]}=${TIMING_PATH_RELATIVE}`,
        TIMING_FLAGS[1],
        ...PARALLEL_ISOLATED_SUITES,
      ]);
      expect(calls[1]).not.toContain("--parallel");
      expect(calls[2]).toEqual([
        "test",
        "--max-concurrency=1",
        `${TIMING_FLAGS[0]}=${TIMING_PATH_RELATIVE}`,
        TIMING_FLAGS[1],
        ...WALL_CLOCK_BUDGET_SUITES,
      ]);
      expect(calls[2]).not.toContain("--parallel");
      expect(outcome.exitCode).toBe(0);
      expect(outcome.table).toBeDefined();
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);

  test("TC-CHGSET-053 a satisfied pre-check keeps a red child red and still prints the table", async () => {
    for (const code of [1, 2] as const) {
      const root = scratchRoot();
      try {
        const calls: string[][] = [];
        const failing: ChildRunner = (input) => {
          const absolute = join(input.root, input.timingPath);
          mkdirSync(dirname(absolute), { recursive: true });
          writeFileSync(absolute, EMPTY_TIMING_DOCUMENT, "utf8");
          return { code };
        };
        const outcome = await runBattery({
          root,
          pathExists: () => true,
          preCheck: () => ans("satisfied", 0, "satisfied"),
          childRunner: recording(calls, failing),
          loadMap: loadMapOf(DECLARED_MAP),
          write: () => undefined,
          writeDiagnostic: () => undefined,
        });
        expect(calls, String(code)).toHaveLength(3);
        expect(outcome.exitCode).toBe(code);
        expect(outcome.table).toBeDefined();
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    }
  }, 30_000);
});

describe("TC-CHGSET-054 process level: the real run command spawns nothing on a missing changeset", () => {
  test("the real entry resolves the production anchor, spawns nothing on a missing changeset, and spawns the main and final children when satisfied", {
    timeout: 30_000,
  }, () => {
    const valid = [
      "---",
      '"@delivery-os/core": minor',
      '"@delivery-os/adapters": minor',
      '"@delivery-os/cli": minor',
      '"@delivery-os/mcp": minor',
      '"@delivery-os/opencode": minor',
      "---",
      "",
      "note",
      "",
    ].join("\n");
    const repo = createReleaseRepo({
      committed: {
        "package.json": "{}\n",
        "sentinel.test.ts":
          'import { appendFileSync } from "node:fs";\nimport { test, expect } from "bun:test";\nappendFileSync(new URL("./sentinel-ran.txt", import.meta.url), "ran\\n");\ntest("sentinel", () => { expect(1).toBe(1); });\n',
        "tests/behaviour/daemon-foreground-stop-latency.test.ts":
          'import { test, expect } from "bun:test";\ntest("daemon latency sentinel", () => { expect(1).toBe(1); });\n',
        "tests/behaviour/projects-performance.test.ts":
          'import { test, expect } from "bun:test";\ntest("projects performance sentinel", () => { expect(1).toBe(1); });\n',
        "tests/conformance/dispatch/dispatch-parity-battery.test.ts":
          'import { test, expect } from "bun:test";\ntest("dispatch parity sentinel", () => { expect(1).toBe(1); });\n',
        "tests/checks/forbidden-literals.test.ts":
          'import { test, expect } from "bun:test";\ntest("forbidden literals sentinel", () => { expect(1).toBe(1); });\n',
        "tests/checks/privacy-release.test.ts":
          'import { test, expect } from "bun:test";\ntest("privacy release sentinel", () => { expect(1).toBe(1); });\n',
        "tests/checks/namespace-gate-binding.test.ts":
          'import { test, expect } from "bun:test";\ntest("namespace gate binding sentinel", () => { expect(1).toBe(1); });\n',
      },
      branchChanges: { "packages/core/src/added.ts": "export const added = 1;\n" },
      remoteBase: true,
    });
    try {
      const spawn = (): ReturnType<typeof spawnSync> =>
        spawnSync(process.execPath, [join(ROOT, RUNNER_PATH), "run"], {
          cwd: repo.root,
          encoding: "utf8",
          env: process.env,
        });

      const missing = spawn();
      expect(missing.status).toBe(1);
      expect(`${missing.stdout ?? ""}${missing.stderr ?? ""}`).toContain("missing changeset");
      expect(existsSync(join(repo.root, "sentinel-ran.txt"))).toBe(false);
      expect(existsSync(join(repo.root, TIMING_PATH_RELATIVE))).toBe(false);

      // Satisfied arm: add a changeset, re-run, observe the main child run the
      // sentinel in tests/ while the final child runs the declared suites.
      repo.write(".changeset/gh-423-minor.md", valid);
      repo.git(["add", "-A"]);
      repo.git(["commit", "-qm", "add changeset"]);
      const satisfied = spawn();
      expect(satisfied.status).toBe(0);
      expect(readFileSync(join(repo.root, "sentinel-ran.txt"), "utf8").trim()).toBe("ran");
      // Step 6, the non-vacuity guard: the satisfied arm must write a parseable
      // timing document, otherwise the earlier absence assertion proves nothing.
      const timingPath = join(repo.root, TIMING_PATH_RELATIVE);
      expect(existsSync(timingPath)).toBe(true);
      const timing = JSON.parse(readFileSync(timingPath, "utf8")) as {
        version?: unknown;
        files?: unknown;
      };
      expect(typeof timing.version).toBe("number");
      expect(timing.files).not.toBeNull();
      expect(typeof timing.files).toBe("object");
      expect(Object.keys(timing.files as Record<string, unknown>).length).toBeGreaterThan(0);
    } finally {
      repo.cleanup();
    }
  });
});

describe("TC-CHGSET-080 the manifest half: no new dependency and an unchanged lockfile", () => {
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

  const sorted = (values: readonly string[]): string[] => [...values].sort();

  test("devDependencies are unchanged, dependencies stays undefined, and the lockfile importers are unchanged", () => {
    const manifest = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    expect(manifest.dependencies).toBeUndefined();
    expect(sorted(Object.keys(manifest.devDependencies ?? {}))).toEqual(
      sorted(DELIVERED_DEV_DEPENDENCIES),
    );
    const lock = parseYaml(readFileSync(join(ROOT, "pnpm-lock.yaml"), "utf8")) as {
      importers?: Record<string, { devDependencies?: Record<string, unknown> }>;
    };
    expect(sorted(Object.keys(lock.importers ?? {}))).toEqual(sorted(DELIVERED_IMPORTERS));
    // The root importer's declared devDependency set is the lockfile half of the
    // same pin: a new dependency cannot slip in through the lock alone.
    const rootImporter = (lock.importers ?? {})["."] ?? {};
    expect(sorted(Object.keys(rootImporter.devDependencies ?? {}))).toEqual(
      sorted(DELIVERED_DEV_DEPENDENCIES),
    );
  }, 30_000);
});

const PRECHECK_COMMAND = "bun run scripts/checks/changeset-precheck.ts";
const MEMBER = "bun run scripts/checks/harness-seat-binding.ts";

const manifestScripts = (): Record<string, string> =>
  (
    JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as {
      scripts?: Record<string, string>;
    }
  ).scripts ?? {};

const aggregateSteps = (): string[] => (manifestScripts().check ?? "").split(" && ");

const orderHolds = (steps: string[]): boolean => {
  if (steps.filter((step) => step === PRECHECK_COMMAND).length !== 1) return false;
  if (!(steps.indexOf(PRECHECK_COMMAND) < steps.indexOf("pnpm test"))) return false;
  let cursor = -1;
  for (const name of NAMED_CHECKS) {
    const index = steps.findIndex((step, at) => at > cursor && step.includes(name));
    if (index <= cursor) return false;
    cursor = index;
  }
  return true;
};

const importSpecifiers = (source: string): string[] =>
  [...source.matchAll(/(?:from|import)\s+"([^"]+)"/g)].map((match) => match[1] ?? "");

describe("TC-CHGSET-055 the aggregate runs the pre-check before the test step", () => {
  test("exactly one pre-check step sits immediately before the test step and the invariants survive", () => {
    const steps = aggregateSteps();
    expect(steps.filter((step) => step === PRECHECK_COMMAND)).toHaveLength(1);
    expect(steps.indexOf(PRECHECK_COMMAND)).toBe(3);
    expect(steps.indexOf(PRECHECK_COMMAND)).toBeLessThan(steps.indexOf("pnpm test"));
    expect(steps.length).toBe(21);
    expect(orderHolds(steps)).toBe(true);
    const aggregate = manifestScripts().check ?? "";
    for (const bypass of ["|| true", "--no-verify", "--passWithNoTests", "--filter", "--bail"]) {
      expect(aggregate).not.toContain(bypass);
    }
    expect(aggregate).not.toContain("scripts/gate/");
    expect(aggregate).toContain("scripts/checks/exports-parity.ts");
  }, 30_000);
});

describe("TC-CHGSET-056 the aggregate stops at the failing pre-check step", () => {
  test("the chain-prefix execution stops at the pre-check with its own code and never reaches the sentinel", () => {
    const repo = createReleaseRepo({
      committed: { "package.json": "{}\n" },
      branchChanges: { "packages/core/src/added.ts": "export const added = 1;\n" },
      remoteBase: true,
    });
    try {
      const stubDirectory = mkdtempSync(join(ROOT, "tmp/tmpdir/gate-423-pnpmstub-"));
      try {
        const recorder = join(stubDirectory, "recorder.txt");
        const stub = join(stubDirectory, "pnpm");
        writeFileSync(stub, `#!/bin/sh\nprintf '%s %s\\n' "pnpm" "$*" >> "${recorder}"\nexit 0\n`);
        chmodSync(stub, 0o755);

        const marker = join(repo.root, "sentinel-marker.txt");
        const steps = aggregateSteps();
        const precheckIndex = steps.indexOf(PRECHECK_COMMAND);
        const executedPrefix = steps
          .slice(0, precheckIndex + 1)
          .join(" && ")
          .replace(PRECHECK_COMMAND, `bun run ${join(ROOT, PRECHECK_PATH)}`);
        const command = `${executedPrefix} && printf done > '${marker}'`;
        const result = spawnSync("sh", ["-c", command], {
          cwd: repo.root,
          encoding: "utf8",
          env: { ...process.env, PATH: `${stubDirectory}:${process.env.PATH ?? ""}` },
        });
        expect(result.status).toBe(1);
        expect(`${result.stdout ?? ""}${result.stderr ?? ""}`).toContain("missing changeset");
        expect(existsSync(marker)).toBe(false);
        const recorded = existsSync(recorder) ? readFileSync(recorder, "utf8") : "";
        expect(recorded.split("\n").filter((line) => line.length > 0)).toEqual([
          "pnpm lint",
          "pnpm format:check",
          "pnpm typecheck",
        ]);
      } finally {
        rmSync(stubDirectory, { recursive: true, force: true });
      }
    } finally {
      repo.cleanup();
    }
  }, 30_000);
});

describe("TC-CHGSET-057 the six assertion groups in five suites are re-pinned with intent preserved", () => {
  test("the equality literals are identical and equal to the manifest", () => {
    const aggregate = manifestScripts().check ?? "";
    for (const relative of [
      "tests/checks/privacy-ci-wiring.test.ts",
      "tests/checks/ci-checks.test.ts",
      "tests/checks/license-ci-binding.test.ts",
    ]) {
      const source = readFileSync(join(ROOT, relative), "utf8");
      expect(source, relative).toContain(aggregate);
    }
  }, 30_000);

  test("the structural pins moved together and the count assertions were replaced, not deleted", () => {
    const gateWiring = readFileSync(
      join(ROOT, "tests/gate/gate-wiring-invariants.test.ts"),
      "utf8",
    );
    const milestone = readFileSync(join(ROOT, "tests/checks/milestone-gate.test.ts"), "utf8");
    expect(gateWiring).toContain("steps.length).toBe(21)");
    expect(milestone).toContain("parts.length).toBe(");
    // The milestone group's tripwire and memory indices move together with the
    // count; asserting the expressions keeps a one-sided edit from passing here.
    expect(milestone).toContain("NAMED_CHECKS.length + 1");
    expect(milestone).toContain("NAMED_CHECKS.length + 2");
    expect(milestone).toContain("allowlist-tripwire");
    for (const source of [gateWiring, milestone]) {
      expect(source).toContain("scripts/gate/");
      expect(source).toContain(PRECHECK_COMMAND);
      expect(source).toContain("pnpm test");
    }
    // The GH-422 `without` list carries 20 entries with the pre-check at index 3
    // (GH-435 inserted the contract-example check before exports-parity; GH-436
    // inserted the retired-phase-callers check before exports-parity; GH-437
    // inserted the surface-map check between the contract examples and the
    // retired-phase callers).
    const without = aggregateSteps().filter((step) => step !== MEMBER);
    expect(without).toHaveLength(20);
    expect(without.indexOf(PRECHECK_COMMAND)).toBe(3);
  }, 30_000);

  test("the import pin is unchanged and script-surface validates", () => {
    const toolSource = readFileSync(join(ROOT, RUNNER_PATH), "utf8");
    const nonBuiltin = importSpecifiers(toolSource).filter(
      (specifier) => !specifier.startsWith("node:"),
    );
    expect(nonBuiltin).toEqual(["yaml", "./resource-spans"]);
    expect(validateScriptSurface(ROOT)).toEqual([]);
    for (const alternate of ALTERNATE_AGGREGATES) {
      expect(manifestScripts()[alternate]).toBeUndefined();
    }
  }, 30_000);

  test("mutations that remove the step, move it after the test step, or import the pre-check are caught", () => {
    const steps = aggregateSteps();
    expect(orderHolds(steps)).toBe(true);
    expect(orderHolds(steps.filter((step) => step !== PRECHECK_COMMAND))).toBe(false);
    const moved = steps.filter((step) => step !== PRECHECK_COMMAND);
    moved.splice(moved.indexOf("pnpm test") + 1, 0, PRECHECK_COMMAND);
    expect(orderHolds(moved)).toBe(false);

    const toolSource = `${readFileSync(join(ROOT, RUNNER_PATH), "utf8")}\nimport { BASE_ANCHOR } from "../checks/changeset/classification";\n`;
    const mutatedNonBuiltin = importSpecifiers(toolSource).filter(
      (specifier) => !specifier.startsWith("node:"),
    );
    expect(mutatedNonBuiltin.sort()).not.toEqual(["yaml"]);
  }, 30_000);
});

describe("TC-CHGSET-058 no CI job changes and both pre-check jobs still fetch the base", () => {
  const CI_PATH = ".github/workflows/ci.yml";

  const jobBlock = (text: string, jobId: string): string => {
    const lines = text.split("\n");
    const start = lines.findIndex((line) => line === `  ${jobId}:`);
    if (start < 0) return "";
    let end = lines.length;
    for (let index = start + 1; index < lines.length; index += 1) {
      if (/^ {2}[a-z0-9-]+:\s*$/.test(lines[index] as string)) {
        end = index;
        break;
      }
    }
    return lines.slice(start, end).join("\n");
  };

  test("the job set is unchanged and both pre-check jobs fetch the base", () => {
    const text = readFileSync(join(ROOT, CI_PATH), "utf8");
    const workflow = parseYaml(text) as { jobs?: Record<string, unknown> };
    expect(Object.keys(workflow.jobs ?? {}).sort()).toEqual([...TS_JOBS, ...BASH_JOBS].sort());
    const aggregate = jobBlock(text, "ts-aggregate");
    expect(aggregate).toContain("pnpm check");
    expect(aggregate).toContain("git fetch --no-tags origin main-tools");
    const test = jobBlock(text, "ts-test");
    expect(test).toContain("git fetch --no-tags origin main-tools");
    for (const job of [aggregate, test]) {
      expect(job).not.toContain("continue-on-error");
      expect(job).not.toContain("|| true");
    }
  }, 30_000);
});

describe("GH-664 build-once wiring and real root pnpm lifecycle", () => {
  const packageBuildScripts: Readonly<Record<string, string>> = {
    core: "bun run ../../scripts/gate/build-once.ts run --package . -- sh -c 'tsc -p tsconfig.json && bun run ../../scripts/checks/exports-parity.ts --generate-config-artifacts'",
    cli: "bun run ../../scripts/gate/build-once.ts run --package . -- tsc -p tsconfig.json",
    adapters: "bun run ../../scripts/gate/build-once.ts run --package . -- tsc -p tsconfig.json",
    mcp: "bun run ../../scripts/gate/build-once.ts run --package . -- tsc -p tsconfig.json",
    opencode: "bun run ../../scripts/gate/build-once.ts run --package . -- tsc -p tsconfig.json",
    testkit: "bun run ../../scripts/gate/build-once.ts run --package . -- tsc -p tsconfig.json",
  };

  const directPackageBuildScripts: Readonly<Record<string, string>> = {
    core: "tsc -p tsconfig.json && bun run ../../scripts/checks/exports-parity.ts --generate-config-artifacts",
    cli: "tsc -p tsconfig.json",
    adapters: "tsc -p tsconfig.json",
    mcp: "tsc -p tsconfig.json",
    opencode: "tsc -p tsconfig.json",
    testkit: "tsc -p tsconfig.json",
  };

  const manifestScriptsOf = (relativePath: string): Record<string, string> =>
    (
      JSON.parse(readFileSync(join(ROOT, relativePath), "utf8")) as {
        scripts?: Record<string, string>;
      }
    ).scripts ?? {};

  test("TC-04 root check stays the exact 21-step chain, root build/pre-hooks stay unchanged, and precheck/postcheck match the delivered outcome", () => {
    const scripts = manifestScriptsOf("package.json");
    expect(scripts.build).toBe("pnpm -r build");
    expect(scripts.pretypecheck).toBe("pnpm build");
    expect(scripts.pretest).toBe("pnpm build");
    expect(scripts["pretest:affected:run"]).toBe("pnpm build");
    expect(scripts.precheck).toBeUndefined();
    expect(scripts.check ?? "").toContain("scripts/checks/changeset-precheck.ts");
    if (GH664_OUTCOME === "keep") {
      expect(scripts.postcheck).toBe("bun run scripts/gate/build-once.ts close");
    } else {
      expect(scripts.postcheck).toBeUndefined();
      expect(existsSync(join(ROOT, "scripts/gate/build-once.ts"))).toBe(false);
    }
    expect((scripts.check ?? "").split(" && ")).toEqual(
      GATE_CHAIN_STEP_IDS.map((id) => GATE_STEP_TABLE[id].argv.join(" ")),
    );
    expect(GATE_CHAIN_STEP_IDS).toHaveLength(21);
    for (const alternate of ALTERNATE_AGGREGATES) {
      expect(scripts[alternate], alternate).toBeUndefined();
    }
    expect(validateScriptSurface(ROOT)).toEqual([]);
  }, 30_000);

  test("TC-04 the six package build scripts match the delivered outcome preserving each original build command", () => {
    if (GH664_OUTCOME === "revert") {
      expect(existsSync(join(ROOT, "scripts/gate/build-once.ts"))).toBe(false);
      for (const [packageName, expected] of Object.entries(directPackageBuildScripts)) {
        const scripts = manifestScriptsOf(`packages/${packageName}/package.json`);
        expect(scripts.build, packageName).toBe(expected);
        expect(scripts.build, packageName).not.toContain("build-once.ts");
      }
      return;
    }
    for (const [packageName, expected] of Object.entries(packageBuildScripts)) {
      const scripts = manifestScriptsOf(`packages/${packageName}/package.json`);
      expect(scripts.build, packageName).toBe(expected);
      expect(scripts.build, packageName).toContain("scripts/gate/build-once.ts run");
    }
    expect(packageBuildScripts.core).toContain("tsc -p tsconfig.json");
    expect(packageBuildScripts.core).toContain(
      "bun run ../../scripts/checks/exports-parity.ts --generate-config-artifacts",
    );
    for (const packageName of ["cli", "adapters", "mcp", "opencode", "testkit"]) {
      expect(packageBuildScripts[packageName]).toContain("-- tsc -p tsconfig.json");
    }
  }, 30_000);

  test("TC-04 a real pnpm check fixture matches the delivered outcome for owner/reuse or direct builds", () => {
    if (GH664_OUTCOME === "revert") {
      const root = mkdtempSync(join(ROOT, "tmp/tmpdir/gh664-lifecycle-direct-"));
      try {
        mkdirSync(join(root, "packages/core/src"), { recursive: true });
        mkdirSync(join(root, "packages/cli/src"), { recursive: true });
        writeFileSync(join(root, ".gitignore"), "tmp/\n", "utf8");
        writeFileSync(join(root, "pnpm-workspace.yaml"), 'packages:\n  - "packages/*"\n', "utf8");
        writeFileSync(
          join(root, "package.json"),
          `${JSON.stringify(
            {
              name: "gh664-lifecycle-direct-root",
              version: "0.0.0",
              private: true,
              scripts: { check: "pnpm -r build && pnpm -r build" },
            },
            null,
            2,
          )}\n`,
          "utf8",
        );
        const buildScript = (label: string): string =>
          [
            'import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";',
            'import { join } from "node:path";',
            "const dir = import.meta.dir;",
            `const label = ${JSON.stringify(label)};`,
            'const counts = join(dir, "../../tmp/counts");',
            "mkdirSync(counts, { recursive: true });",
            'appendFileSync(join(counts, `${label}.txt`), "1\\n");',
            'const source = readFileSync(join(dir, "src/index.ts"), "utf8");',
            'mkdirSync(join(dir, "dist"), { recursive: true });',
            'writeFileSync(join(dir, "dist/index.js"), source);',
            "",
          ].join("\n");
        for (const [label, name] of [
          ["core", "@delivery-os/core"],
          ["cli", "@delivery-os/cli"],
        ] as const) {
          const dir = join(root, "packages", label);
          writeFileSync(
            join(dir, "package.json"),
            `${JSON.stringify(
              {
                name,
                version: "0.0.0",
                private: true,
                scripts: { build: "bun run build.ts" },
              },
              null,
              2,
            )}\n`,
            "utf8",
          );
          writeFileSync(join(dir, "build.ts"), buildScript(label), "utf8");
          writeFileSync(join(dir, "src/index.ts"), 'export const value = "v1";\n', "utf8");
        }
        const env: NodeJS.ProcessEnv = { ...process.env };
        delete env.JAISHIP_BUILD_INVOCATION_TOKEN;
        const result = spawnSync("pnpm", ["check"], { cwd: root, encoding: "utf8", env });
        expect(result.status, `${result.stdout}\n${result.stderr}`).toBe(0);
        for (const label of ["core", "cli"]) {
          const countPath = join(root, "tmp/counts", `${label}.txt`);
          const count = readFileSync(countPath, "utf8")
            .split("\n")
            .filter((line) => line.length > 0).length;
          expect(count, label).toBe(2);
        }
        for (const candidateBase of [
          join(root, "tmp/tmpdir/build-once-invocations"),
          join(root, ".git/jaiship-build-once-invocations"),
        ]) {
          expect(existsSync(candidateBase), candidateBase).toBe(false);
        }
        expect(existsSync(join(ROOT, "scripts/gate/build-once.ts"))).toBe(false);
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
      return;
    }
    const root = mkdtempSync(join(ROOT, "tmp/tmpdir/gh664-lifecycle-"));
    const helper = join(ROOT, "scripts/gate/build-once.ts");
    try {
      mkdirSync(join(root, "packages/core/src"), { recursive: true });
      mkdirSync(join(root, "packages/cli/src"), { recursive: true });
      mkdirSync(join(root, "scripts/checks"), { recursive: true });
      writeFileSync(join(root, ".gitignore"), "tmp/\n", "utf8");
      writeFileSync(join(root, "pnpm-workspace.yaml"), 'packages:\n  - "packages/*"\n', "utf8");
      writeFileSync(
        join(root, "scripts/checks/changeset-precheck.ts"),
        "process.exit(0);\n",
        "utf8",
      );
      writeFileSync(
        join(root, "package.json"),
        `${JSON.stringify(
          {
            name: "gh664-lifecycle-root",
            version: "0.0.0",
            private: true,
            scripts: {
              check:
                "bun run scripts/checks/changeset-precheck.ts && pnpm -r build && pnpm -r build",
              postcheck: `bun run ${helper} close`,
            },
          },
          null,
          2,
        )}\n`,
        "utf8",
      );
      const buildScript = (label: string): string =>
        [
          'import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";',
          'import { join } from "node:path";',
          "const dir = import.meta.dir;",
          `const label = ${JSON.stringify(label)};`,
          'const counts = join(dir, "../../tmp/counts");',
          "mkdirSync(counts, { recursive: true });",
          'appendFileSync(join(counts, `${label}.txt`), "1\\n");',
          'const invocations = join(dir, "../../tmp/tmpdir/build-once-invocations/invocations");',
          "if (existsSync(invocations)) {",
          "  for (const entry of readdirSync(invocations)) {",
          "    try {",
          '      const marker = JSON.parse(readFileSync(join(invocations, entry, "marker.json"), "utf8")) as { ownerPid: number; ownerStartedMs: number; token: string; kind: string };',
          '      let cmdline = "";',
          '      try { cmdline = readFileSync(`/proc/${marker.ownerPid}/cmdline`, "utf8").split("\\0").join(" ").trim(); } catch {}',
          '      appendFileSync(join(dir, "../../tmp/markers.txt"), `${label}\\t${JSON.stringify(marker)}\\t${cmdline}\\n`);',
          "    } catch {}",
          "  }",
          "}",
          'const source = readFileSync(join(dir, "src/index.ts"), "utf8");',
          'mkdirSync(join(dir, "dist"), { recursive: true });',
          'writeFileSync(join(dir, "dist/index.js"), source);',
          "",
        ].join("\n");
      for (const [label, name] of [
        ["core", "@delivery-os/core"],
        ["cli", "@delivery-os/cli"],
      ] as const) {
        const dir = join(root, "packages", label);
        writeFileSync(
          join(dir, "package.json"),
          `${JSON.stringify(
            {
              name,
              version: "0.0.0",
              private: true,
              scripts: {
                build: `bun run ${helper} run --package . -- bun run build.ts`,
              },
            },
            null,
            2,
          )}\n`,
          "utf8",
        );
        writeFileSync(join(dir, "build.ts"), buildScript(label), "utf8");
        writeFileSync(join(dir, "src/index.ts"), 'export const value = "v1";\n', "utf8");
      }
      const env: NodeJS.ProcessEnv = { ...process.env };
      delete env.JAISHIP_BUILD_INVOCATION_TOKEN;
      const result = spawnSync("pnpm", ["check"], { cwd: root, encoding: "utf8", env });
      expect(result.status, `${result.stdout}\n${result.stderr}`).toBe(0);
      for (const label of ["core", "cli"]) {
        const countPath = join(root, "tmp/counts", `${label}.txt`);
        const count = readFileSync(countPath, "utf8")
          .split("\n")
          .filter((line) => line.length > 0).length;
        expect(count, label).toBe(1);
      }
      const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
      expect(output).toContain("build-once: reuse packages/core");
      expect(output).toContain("build-once: reuse packages/cli");
      const markerLog = join(root, "tmp/markers.txt");
      expect(existsSync(markerLog)).toBe(true);
      const markerRows = readFileSync(markerLog, "utf8")
        .split("\n")
        .filter((line) => line.length > 0)
        .map((line) => {
          const [pkg, markerJson, cmdline] = line.split("\t");
          return {
            pkg,
            marker: JSON.parse(markerJson ?? "{}") as {
              readonly ownerPid: number;
              readonly ownerStartedMs: number;
              readonly token: string;
              readonly kind: string;
            },
            cmdline: cmdline ?? "",
          };
        });
      // The root marker opens lazily under the invoking pnpm check process and
      // the same owner/token serves both package build hooks.
      expect(new Set(markerRows.map((row) => row.pkg))).toEqual(new Set(["core", "cli"]));
      expect(new Set(markerRows.map((row) => row.marker.ownerPid)).size).toBe(1);
      expect(new Set(markerRows.map((row) => row.marker.ownerStartedMs)).size).toBe(1);
      expect(new Set(markerRows.map((row) => row.marker.token)).size).toBe(1);
      for (const row of markerRows) {
        expect(row.marker.kind).toBe("root");
        expect(row.marker.ownerPid).not.toBe(process.pid);
        expect(row.cmdline).toContain("check");
      }
      const invocations = join(root, "tmp/tmpdir/build-once-invocations/invocations");
      const leftovers = existsSync(invocations) ? readdirSync(invocations) : [];
      expect(leftovers).toEqual([]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 120_000);
});

describe("GH-664 TC-04 production split-step recorder marker composition", () => {
  const productionSource = (): string =>
    readFileSync(join(ROOT, "packages/cli/src/production.ts"), "utf8");

  test("production.ts matches the delivered outcome for recorder split steps without changing order or first-failure semantics", () => {
    const source = productionSource();
    expect(source).not.toContain("node:child_process");
    expect(source).not.toContain("spawnSync");
    if (GH664_OUTCOME === "revert") {
      expect(source).not.toContain("JAISHIP_BUILD_INVOCATION_TOKEN");
      expect(source).not.toContain("createRecorderBuildInvocation");
      expect(source).not.toContain("releaseRecorderBuildInvocation");
      expect(source).not.toContain('kind: "recorder"');
      expect(source).toContain("if (command.steps === undefined || command.steps.length === 0)");
      expect(source).toContain("for (const step of parsedSteps)");
      expect(source).toContain("if (result.timedOut)");
      expect(source).toContain("if (result.status !== 0)");
      return;
    }
    expect(source).toContain(
      'const BUILD_INVOCATION_TOKEN_ENV = "JAISHIP_BUILD_INVOCATION_TOKEN";',
    );
    expect(source).toContain(
      'const BUILD_INVOCATION_SCRATCH = "tmp/tmpdir/build-once-invocations";',
    );
    expect(source).toContain('"jaiship-build-once-invocations"');
    expect(source).toContain("randomBytes(24)");
    expect(source).toContain('kind: "recorder"');
    expect(source).toContain("readCheckoutIdentity");
    expect(source).toContain("nodeRepositoryIo");
    expect(source).toContain("recorderScratchIgnored");
    expect(source).toContain("ownerPid: process.pid");
    expect(source).toContain("mode: 0o700");
    expect(source).toContain("mode: 0o600");
    expect(source).toContain("const buildInvocation = createRecorderBuildInvocation(command.cwd);");
    expect(source).toContain("[BUILD_INVOCATION_TOKEN_ENV]: buildInvocation.token");
    expect(source).toContain("releaseRecorderBuildInvocation(buildInvocation)");
    expect((source.match(/JAISHIP_BUILD_INVOCATION_TOKEN/gu) ?? []).length).toBe(1);

    const parsedStepsAt = source.indexOf("const parsedSteps:");
    const singleFallbackAt = source.indexOf("return runSingle();", parsedStepsAt);
    const mintAt = source.indexOf(
      "const buildInvocation = createRecorderBuildInvocation(command.cwd);",
    );
    const splitSpawnAt = source.indexOf("const spawnSplitTracked =");
    const loopAt = source.indexOf("for (const step of parsedSteps)", mintAt);
    const splitCallAt = source.indexOf(
      "result = await spawnSplitTracked(step.file, step.args, command.cwd, remainingMs);",
    );
    const timedOutAt = source.indexOf("if (result.timedOut)", splitCallAt);
    const nonzeroAt = source.indexOf("if (result.status !== 0)", splitCallAt);
    const finallyAt = source.indexOf("} finally {", loopAt);
    const releaseAt = source.indexOf("releaseRecorderBuildInvocation(buildInvocation)", finallyAt);
    expect(parsedStepsAt).toBeGreaterThan(0);
    expect(singleFallbackAt).toBeGreaterThan(parsedStepsAt);
    expect(singleFallbackAt).toBeLessThan(mintAt);
    expect(mintAt).toBeLessThan(splitSpawnAt);
    expect(splitSpawnAt).toBeLessThan(loopAt);
    expect(loopAt).toBeLessThan(splitCallAt);
    expect(splitCallAt).toBeLessThan(timedOutAt);
    expect(splitCallAt).toBeLessThan(nonzeroAt);
    expect(loopAt).toBeLessThan(finallyAt);
    expect(finallyAt).toBeLessThan(releaseAt);
    expect(source.slice(finallyAt, releaseAt + 120)).toContain(
      "if (buildInvocation !== undefined) releaseRecorderBuildInvocation(buildInvocation);",
    );
  }, 30_000);
});
