/**
 * TC-SUP-096 — supervise is the twenty-fifth prompt-required family, composed
 * unconditionally and advertised, with every family-count pin moved in the same
 * commit and no stale pin left (GH-295 AC-F1-1, F-1; test plan §4.3 mounting).
 *
 * GH-299 landed `metrics` as the twenty-fourth family first, so the merged
 * mounted set is the captured 23-entry base plus `metrics` and `supervise`.
 */
import { describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { allHelpEntries, helpEntryFor, renderRootHelp } from "../../packages/cli/src/help";
import { PROMPT_REQUIRED_COMMANDS } from "../../packages/cli/src/help/prompt-required-commands";
import {
  createProductionProjectsHarness,
  makeBaseDirectory,
  removeDirectoryTree,
} from "../fixtures/projects/production";
import { createRepository } from "../fixtures/projects/temp-repos";
import { BASE_FAMILIES, MOUNTED_FAMILIES } from "../fixtures/supervise/mounting";
import { SYNTHETIC_BRAND } from "../golden/helpers";

const ROOT = process.cwd();

const PINNING_FILES = [
  "tests/structure/entrypoint-bin.test.ts",
  "tests/structure/board-mounting.test.ts",
  "tests/structure/events-production-composition.test.ts",
  "tests/structure/dispatch-attempts-composition.test.ts",
  "tests/structure/daemon-production-composition.test.ts",
  "tests/structure/steer-mounting.test.ts",
  "tests/structure/metrics-mounting.test.ts",
  "tests/behaviour/repos-help.test.ts",
  "tests/behaviour/board-help.test.ts",
  "tests/behaviour/events-mount-help.test.ts",
  "tests/behaviour/entrypoint-two-bins.test.ts",
  "tests/behaviour/ceremony-cli.test.ts",
] as const;

const familyLines = (help: string): readonly string[] =>
  help.split("\n").filter((line) => /^ {2}[a-z][a-z0-9-]* {2}/u.test(line));

describe("TC-SUP-096 supervise is the twenty-fifth prompt-required family", () => {
  test("the mounted set is the captured 22-entry base plus every appended family, count 43", () => {
    expect(BASE_FAMILIES).toHaveLength(22);
    expect(MOUNTED_FAMILIES).toEqual([
      ...BASE_FAMILIES,
      "metrics",
      "supervise",
      "products",
      "clones",
      "install",
      "loop",
      "provider",
      "push",
      "state",
      "decisions",
      "contract",
      "preflight",
      "sync",
      "context",
      "step",
      "workflow",
      "review",
      "obligation",
      "message",
      "evidence",
      "doctor",
    ]);
    expect([...PROMPT_REQUIRED_COMMANDS]).toEqual([...MOUNTED_FAMILIES]);
    expect(PROMPT_REQUIRED_COMMANDS).toHaveLength(43);
    expect(PROMPT_REQUIRED_COMMANDS.filter((name) => name === "supervise")).toHaveLength(1);
    expect(PROMPT_REQUIRED_COMMANDS.at(-20)).toBe("supervise");
    expect(PROMPT_REQUIRED_COMMANDS.at(-17)).toBe("install");
    expect(PROMPT_REQUIRED_COMMANDS.at(-16)).toBe("loop");
    expect(PROMPT_REQUIRED_COMMANDS.at(-15)).toBe("provider");
    expect(PROMPT_REQUIRED_COMMANDS.at(-14)).toBe("push");
    expect(PROMPT_REQUIRED_COMMANDS.at(-13)).toBe("state");
    expect(PROMPT_REQUIRED_COMMANDS.at(-11)).toBe("contract");
    expect(PROMPT_REQUIRED_COMMANDS.at(-10)).toBe("preflight");
    expect(PROMPT_REQUIRED_COMMANDS.at(-9)).toBe("sync");
    expect(PROMPT_REQUIRED_COMMANDS.at(-8)).toBe("context");
    expect(PROMPT_REQUIRED_COMMANDS.at(-7)).toBe("step");
    expect(PROMPT_REQUIRED_COMMANDS.at(-5)).toBe("review");
    expect(PROMPT_REQUIRED_COMMANDS.at(-4)).toBe("obligation");
    expect(PROMPT_REQUIRED_COMMANDS.at(-3)).toBe("message");
    expect(PROMPT_REQUIRED_COMMANDS.at(-2)).toBe("evidence");
    expect(PROMPT_REQUIRED_COMMANDS.at(-1)).toBe("doctor");
  }, 30_000);

  test("root --help lists the declared tail among 43 families and supervise still the twenty-fourth", () => {
    const help = renderRootHelp(SYNTHETIC_BRAND);
    const families = familyLines(help);
    expect(families).toHaveLength(43);
    expect(families.at(-21)?.trimStart().startsWith("metrics  ")).toBe(true);
    expect(families.at(-20)?.trimStart().startsWith("supervise  ")).toBe(true);
    expect(families.at(-17)?.trimStart().startsWith("install  ")).toBe(true);
    expect(families.at(-16)?.trimStart().startsWith("loop  ")).toBe(true);
    expect(families.at(-15)?.trimStart().startsWith("provider  ")).toBe(true);
    expect(families.at(-14)?.trimStart().startsWith("push  ")).toBe(true);
    expect(families.at(-13)?.trimStart().startsWith("state  ")).toBe(true);
    expect(families.at(-11)?.trimStart().startsWith("contract  ")).toBe(true);
    expect(families.at(-10)?.trimStart().startsWith("preflight  ")).toBe(true);
    expect(families.at(-9)?.trimStart().startsWith("sync  ")).toBe(true);
    expect(families.at(-8)?.trimStart().startsWith("context  ")).toBe(true);
    expect(families.at(-7)?.trimStart().startsWith("step  ")).toBe(true);
    expect(families.at(-5)?.trimStart().startsWith("review  ")).toBe(true);
    expect(families.at(-4)?.trimStart().startsWith("obligation  ")).toBe(true);
    expect(families.at(-3)?.trimStart().startsWith("message  ")).toBe(true);
    expect(families.at(-2)?.trimStart().startsWith("evidence  ")).toBe(true);
    expect(families.at(-1)?.trimStart().startsWith("doctor  ")).toBe(true);
    for (const family of BASE_FAMILIES) {
      expect(families.some((line) => line.trimStart().startsWith(`${family}  `))).toBe(true);
    }
  }, 30_000);

  test("every family-count pin reads 43 and no stale 23 to 42 remains", () => {
    const failures: string[] = [];
    for (const file of PINNING_FILES) {
      const text = readFileSync(join(ROOT, file), "utf8");
      // The captured base constants live in the mounting fixtures, not a pin file.
      const withoutMountingFixture = text
        .split("\n")
        .filter((line) => !line.includes("BASE_FAMILIES") && !line.includes("MOUNTED_FAMILIES"))
        .join("\n");
      if (/toHaveLength\((?:2[3-9]|3[0-9]|4[0-2])\)/u.test(withoutMountingFixture)) {
        failures.push(`${file}: stale family-count pin 23 to 42`);
      }
      if (!/toHaveLength\(43\)|.toBe\(\s*43\s*,?\s*\)/su.test(text)) {
        failures.push(`${file}: no family-count pin 43`);
      }
    }
    expect(failures).toEqual([]);
  }, 30_000);

  test("the production composer produces a supervise handler that answers over an empty store", async () => {
    const base = makeBaseDirectory("supervise-mounting");
    const checkout = createRepository(base, "mounting-checkout");
    mkdirSync(join(checkout, ".ai/local"), { recursive: true });
    const harness = createProductionProjectsHarness({
      label: "supervise-mounting",
      workingDirectory: checkout,
    });
    try {
      const run = await harness.run(["supervise", "--json"]);
      expect(run.exitCode).toBe(0);
      const data = run.envelope?.data as Record<string, unknown> | undefined;
      expect(data?.schemaVersion).toBe("delivery.supervision.v1");
      expect(data?.lanes).toEqual([]);
      expect(data?.supervisors).toEqual([]);
    } finally {
      harness.dispose();
      removeDirectoryTree(base);
      rmSync(base, { recursive: true, force: true });
    }
  }, 30_000);
});

describe("TC-SUP-096 the mount changes no other family", () => {
  test("every delivered family keeps its help entry and order, with supervise appended", () => {
    for (const family of MOUNTED_FAMILIES) {
      expect(helpEntryFor([family])).toBeDefined();
    }
    const families = allHelpEntries()
      .filter((entry) => entry.path.length === 1)
      .map((entry) => entry.path[0])
      .filter((name) => name !== "phase");
    expect([...families].sort()).toEqual([...MOUNTED_FAMILIES].sort());
    expect(PROMPT_REQUIRED_COMMANDS.at(-14)).toBe("push");
    expect(PROMPT_REQUIRED_COMMANDS.at(-9)).toBe("sync");
    expect(PROMPT_REQUIRED_COMMANDS.at(-8)).toBe("context");
    expect(PROMPT_REQUIRED_COMMANDS.at(-7)).toBe("step");
    expect(PROMPT_REQUIRED_COMMANDS.at(-5)).toBe("review");
    expect(PROMPT_REQUIRED_COMMANDS.at(-4)).toBe("obligation");
    expect(PROMPT_REQUIRED_COMMANDS.at(-3)).toBe("message");
    expect(PROMPT_REQUIRED_COMMANDS.at(-2)).toBe("evidence");
    expect(PROMPT_REQUIRED_COMMANDS.at(-1)).toBe("doctor");
  }, 30_000);

  test("the delivered families' help text carries no supervision line", () => {
    for (const entry of allHelpEntries()) {
      if (entry.path[0] === "supervise") continue;
      const text = JSON.stringify(entry);
      expect(text).not.toContain("supervisor battery");
    }
  }, 30_000);
});
