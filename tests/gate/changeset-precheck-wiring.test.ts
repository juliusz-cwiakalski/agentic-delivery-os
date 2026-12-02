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
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parse as parseYaml } from "yaml";
import {
  type ChildRunner,
  DATA_FILE_RELATIVE,
  EMPTY_TIMING_DOCUMENT,
  type PreCheckAnswer,
  runBattery,
  TIMING_FLAGS,
  TIMING_PATH_RELATIVE,
} from "../../scripts/gate/battery-durations";
import { createReleaseRepo } from "../checks/changeset-support";
import { childGreen } from "../fixtures/gate/scripts/child-green";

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
  });

  test("TC-CHGSET-051 cannot-classify spawns no test process and is never coerced to 0", async () => {
    const root = scratchRoot();
    try {
      const calls: string[][] = [];
      const message = "cannot-classify: the base could not be resolved; fetch the base branch";
      const outcome = await runBattery({
        root,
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
  });

  test("TC-CHGSET-052 a satisfied pre-check spawns exactly one green child with unchanged arguments", async () => {
    const root = scratchRoot();
    try {
      const calls: string[][] = [];
      const outcome = await runBattery({
        root,
        preCheck: () => ans("satisfied", 0, "satisfied"),
        childRunner: recording(calls, childGreen(EMPTY_TIMING_DOCUMENT)),
        loadMap: loadMapOf(DECLARED_MAP),
        write: () => undefined,
        writeDiagnostic: () => undefined,
      });
      expect(calls).toHaveLength(1);
      expect(calls[0]).toEqual([
        "test",
        `${TIMING_FLAGS[0]}=${TIMING_PATH_RELATIVE}`,
        TIMING_FLAGS[1],
      ]);
      expect(outcome.exitCode).toBe(0);
      expect(outcome.table).toBeDefined();
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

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
          preCheck: () => ans("satisfied", 0, "satisfied"),
          childRunner: recording(calls, failing),
          loadMap: loadMapOf(DECLARED_MAP),
          write: () => undefined,
          writeDiagnostic: () => undefined,
        });
        expect(calls, String(code)).toHaveLength(1);
        expect(outcome.exitCode).toBe(code);
        expect(outcome.table).toBeDefined();
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    }
  });
});

describe("TC-CHGSET-054 process level: the real run command spawns nothing on a missing changeset", () => {
  test("the real entry resolves the production anchor, spawns nothing on a missing changeset, and spawns once when satisfied", () => {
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

      // Satisfied arm: add a changeset, re-run, observe exactly one spawn.
      repo.write(".changeset/gh-423-minor.md", valid);
      repo.git(["add", "-A"]);
      repo.git(["commit", "-qm", "add changeset"]);
      const satisfied = spawn();
      expect(satisfied.status).toBe(0);
      expect(readFileSync(join(repo.root, "sentinel-ran.txt"), "utf8").trim()).toBe("ran");
      expect(existsSync(join(repo.root, TIMING_PATH_RELATIVE))).toBe(true);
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
      importers?: Record<string, unknown>;
    };
    expect(sorted(Object.keys(lock.importers ?? {}))).toEqual(sorted(DELIVERED_IMPORTERS));
  });
});
