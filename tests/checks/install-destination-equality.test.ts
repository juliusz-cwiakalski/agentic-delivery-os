/**
 * GH-415 TC-GH415-DEST-005 and TC-GH415-DEST-006.
 *
 * One destination derivation on three surfaces: the lifecycle, the shell
 * installer's seed root, and the shell uninstaller's removal root resolve the
 * same root with the override unset and set, and no surface reads
 * `XDG_CONFIG_HOME`.
 */
import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { definitionsDestinationOf } from "../../packages/core/src/domain/install-definitions";

const ROOT = process.cwd();
const INSTALLER = join(ROOT, "scripts/install.sh");
const UNINSTALLER = join(ROOT, "scripts/uninstall.sh");

/** One shell surface's resolved root, in a fresh shell with the env applied. */
const resolveShellRoot = (
  script: string,
  environment: Readonly<Record<string, string | undefined>>,
): string => {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(environment)) {
    if (value !== undefined) env[key] = value;
  }
  const result = spawnSync(
    "bash",
    ["-c", `source ${JSON.stringify(script)}; printf '%s' "\${OPENCODE_GLOBAL_DIR}"`],
    { encoding: "utf8", env: { ...process.env, ...env } },
  );
  if (result.status !== 0) {
    throw new Error(`resolving the root from ${script} failed: ${result.stderr}`);
  }
  return result.stdout;
};

const scratchHome = (label: string): { readonly home: string; dispose: () => void } => {
  const base = mkdtempSync(join(ROOT, `tmp/tmpdir/gh415-dest-${label}-`));
  const home = join(base, "home");
  mkdirSync(home, { recursive: true });
  return { home, dispose: () => rmSync(base, { recursive: true, force: true }) };
};

describe("TC-GH415-DEST-005 with the override unset, all three surfaces resolve the home default", () => {
  test("the lifecycle, the seed and the removal resolve one root with agents and commands", () => {
    const scratch = scratchHome("005");
    try {
      const lifecycle = definitionsDestinationOf({
        homeDirectory: scratch.home,
        environment: { HOME: scratch.home },
      });
      const seed = resolveShellRoot(INSTALLER, {
        HOME: scratch.home,
        OPENCODE_GLOBAL_DIR: undefined,
        ADOS_HOME: join(scratch.home, ".ados"),
        ADOS_REPO_DIR: join(scratch.home, ".ados/repo"),
      });
      const removal = resolveShellRoot(UNINSTALLER, {
        HOME: scratch.home,
        OPENCODE_GLOBAL_DIR: undefined,
        ADOS_HOME: join(scratch.home, ".ados"),
      });
      const expected = `${scratch.home}/.config/opencode`;
      expect(lifecycle.root).toBe(expected);
      expect(lifecycle.agentsDirectory).toBe(`${expected}/agents`);
      expect(lifecycle.commandsDirectory).toBe(`${expected}/commands`);
      expect(seed).toBe(expected);
      expect(removal).toBe(expected);
      expect(new Set([lifecycle.root, seed, removal]).size).toBe(1);
    } finally {
      scratch.dispose();
    }
  }, 30_000);
});

describe("TC-GH415-DEST-006 with the override set all three resolve it and none reads XDG", () => {
  test("one override governs all three, and XDG is neither read nor written", () => {
    const scratch = scratchHome("006");
    try {
      const override = `${scratch.home}/.config/opencode-override`;
      const xdg = `${scratch.home}/xdg-third-root`;
      const lifecycle = definitionsDestinationOf({
        homeDirectory: scratch.home,
        environment: { HOME: scratch.home, OPENCODE_GLOBAL_DIR: override, XDG_CONFIG_HOME: xdg },
      });
      const seed = resolveShellRoot(INSTALLER, {
        HOME: scratch.home,
        OPENCODE_GLOBAL_DIR: override,
        XDG_CONFIG_HOME: xdg,
        ADOS_HOME: join(scratch.home, ".ados"),
        ADOS_REPO_DIR: join(scratch.home, ".ados/repo"),
      });
      const removal = resolveShellRoot(UNINSTALLER, {
        HOME: scratch.home,
        OPENCODE_GLOBAL_DIR: override,
        XDG_CONFIG_HOME: xdg,
        ADOS_HOME: join(scratch.home, ".ados"),
      });
      expect(lifecycle.root).toBe(override);
      expect(seed).toBe(override);
      expect(removal).toBe(override);
      // Nothing is written under the XDG directory by the derivation itself.
      expect(existsSync(xdg)).toBe(false);
      // No surface reads XDG_CONFIG_HOME.
      const lifecycleSources = [
        "packages/cli/src/commands/install.ts",
        "packages/core/src/domain/install-definitions.ts",
      ];
      for (const path of lifecycleSources) {
        expect({
          path,
          xdg: readFileSync(join(ROOT, path), "utf8").includes("XDG_CONFIG_HOME"),
        }).toEqual({ path, xdg: false });
      }
      // The composition's install block derives no destination from XDG either.
      const production = readFileSync(join(ROOT, "packages/cli/src/production.ts"), "utf8");
      const block = production.slice(
        production.indexOf("const installRuntime: InstallRuntime"),
        production.indexOf("const installProgram"),
      );
      expect(block.includes("XDG_CONFIG_HOME")).toBe(false);
      for (const script of [INSTALLER, UNINSTALLER]) {
        expect({ script, xdg: readFileSync(script, "utf8").includes("XDG_CONFIG_HOME") }).toEqual({
          script,
          xdg: false,
        });
      }
    } finally {
      scratch.dispose();
    }
  }, 30_000);

  test("an override outside the home is admitted and named by the derivation", () => {
    const scratch = scratchHome("006-outside");
    try {
      const outside = `${scratch.home}/../elsewhere-opencode`;
      const lifecycle = definitionsDestinationOf({
        homeDirectory: scratch.home,
        environment: { HOME: scratch.home, OPENCODE_GLOBAL_DIR: outside },
      });
      expect(lifecycle.root).toBe(outside);
      expect(lifecycle.outsideHome).toBe(true);
    } finally {
      scratch.dispose();
    }
  }, 30_000);
});
