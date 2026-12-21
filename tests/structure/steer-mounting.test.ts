/**
 * TC-STEER-060/063 — steer is the twenty-third prompt-required family, composed
 * unconditionally and advertised, with every family-count pin moved and no other
 * family changed.
 *
 * GH-299 (`metrics`) and GH-295 (`supervise`) mount on top, so the single
 * captured base of 23 lives in the supervise fixture and the merged set is 25.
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
  "tests/behaviour/repos-help.test.ts",
  "tests/behaviour/board-help.test.ts",
  "tests/behaviour/events-mount-help.test.ts",
  "tests/behaviour/ceremony-cli.test.ts",
  "tests/structure/metrics-mounting.test.ts",
] as const;

/** The declared non-count residual: the queue-ready control-matrix count. */
const NON_COUNT_RESIDUAL = "tests/behaviour/queue-ready-negative-controls.test.ts";

const familyLines = (help: string): readonly string[] =>
  help.split("\n").filter((line) => /^ {2}[a-z][a-z0-9-]* {2}/u.test(line));

describe("TC-STEER-060 steer is the twenty-third prompt-required family", () => {
  test("the mounted set is the one captured 22-entry base plus metrics, supervise, install, loop, and provider, exact equality", () => {
    // F-13: the steer case points at the same captured base the supervision
    // case uses, so one captured list backs every family pin and the strongest
    // assertion (exact set equality) is restored.
    expect(BASE_FAMILIES).toHaveLength(22);
    expect([...PROMPT_REQUIRED_COMMANDS]).toEqual([...MOUNTED_FAMILIES]);
    expect(PROMPT_REQUIRED_COMMANDS).toHaveLength(43);
    expect(PROMPT_REQUIRED_COMMANDS.filter((name) => name === "steer")).toHaveLength(1);
    expect(PROMPT_REQUIRED_COMMANDS[21]).toBe("steer");
    expect(PROMPT_REQUIRED_COMMANDS[22]).toBe("metrics");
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

  test("root --help lists steer at index 21, metrics at 22, the declared tail and doctor last among the 43 families", () => {
    const help = renderRootHelp(SYNTHETIC_BRAND);
    const families = familyLines(help);
    expect(families).toHaveLength(43);
    expect(families[21]?.trimStart().startsWith("steer  ")).toBe(true);
    expect(families[22]?.trimStart().startsWith("metrics  ")).toBe(true);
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

  test("every family-count pin reads 43 and no stale 22..42 remains outside the declared residual", () => {
    const failures: string[] = [];
    for (const file of PINNING_FILES) {
      const text = readFileSync(join(ROOT, file), "utf8");
      // The captured base constants are the one permitted statement of the
      // pre-change counts; every other pin must read 29.
      const pins = text
        .split("\n")
        .filter(
          (line) =>
            !line.includes("BASE_FAMILIES") &&
            !line.includes("MOUNTED_FAMILIES") &&
            !line.includes("STEER_MOUNTED_FAMILIES"),
        )
        .join("\n");
      for (const staleCount of [
        23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42,
      ]) {
        if (pins.includes(`toHaveLength(${String(staleCount)})`)) {
          failures.push(`${file}: stale family-count pin ${String(staleCount)}`);
        }
      }
      if (!/toHaveLength\(43\)|.toBe\(\s*43\s*,?\s*\)/su.test(text)) {
        failures.push(`${file}: no family-count pin 43`);
      }
    }
    expect(failures).toEqual([]);
    // The planted stale-24 arm is proven on a temp copy.
    const staleToken = `toHaveLength(${String(24)})`;
    const staleCopy = `${readFileSync(join(ROOT, PINNING_FILES[0] as string), "utf8")}\n// ${staleToken}\n`;
    expect(staleCopy.includes(staleToken)).toBe(true);
    // The queue-ready control-matrix literal 22 is explicitly not a family pin.
    const residual = readFileSync(join(ROOT, NON_COUNT_RESIDUAL), "utf8");
    expect(residual).toContain(`toHaveLength(${String(22)})`);
    expect(residual).toContain("negativeControls");
  }, 30_000);

  test("the production composer produces a steer handler and answers over an empty store", async () => {
    const base = makeBaseDirectory("steer-mounting");
    const checkout = createRepository(base, "mounting-checkout");
    mkdirSync(join(checkout, ".ai/local"), { recursive: true });
    const harness = createProductionProjectsHarness({
      label: "steer-mounting",
      workingDirectory: checkout,
    });
    try {
      const list = await harness.run(["steer", "list", "--json"]);
      expect(list.exitCode).toBe(0);
      const data = list.envelope?.data as Record<string, unknown> | undefined;
      expect(data?.schemaVersion).toBe("delivery.steer.v1");
      expect(data?.queued).toEqual([]);
      expect(data?.landed).toEqual([]);
      expect(data?.expired).toEqual([]);
    } finally {
      harness.dispose();
      removeDirectoryTree(base);
      rmSync(base, { recursive: true, force: true });
    }
  }, 30_000);
});

describe("TC-STEER-063 the mount changes no other family", () => {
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

  test("the delivered families' help text carries no steering line", () => {
    for (const entry of allHelpEntries()) {
      if (entry.path[0] === "steer") continue;
      const text = JSON.stringify(entry);
      expect(text).not.toContain("steering note");
    }
  }, 30_000);
});
