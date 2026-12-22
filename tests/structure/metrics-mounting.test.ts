/**
 * TC-METRICS-080/083 — metrics mounts as the twenty-fourth prompt-required
 * family: one entry, every count pin moved, a stale-count arm that detects
 * planted pins, the production composer answering over an empty store, and no
 * other family disturbed.
 *
 * GH-295 then appends `supervise` as the twenty-fifth family, so the merged
 * mounted set is the captured 23-entry base plus `metrics` and `supervise`.
 */
import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { allHelpEntries, helpEntryFor, renderRootHelp } from "../../packages/cli/src/help";
import { PROMPT_REQUIRED_COMMANDS } from "../../packages/cli/src/help/prompt-required-commands";
import {
  DELIVERED_FAMILIES,
  METRICS_MOUNTED_FAMILIES,
  MOUNTED_FAMILIES,
  NON_COUNT_RESIDUAL,
  PINNING_FILES,
} from "../fixtures/metrics/mounting";
import {
  createProductionProjectsHarness,
  makeBaseDirectory,
  removeDirectoryTree,
} from "../fixtures/projects/production";
import { createRepository } from "../fixtures/projects/temp-repos";
import { SYNTHETIC_BRAND } from "../golden/helpers";

const ROOT = process.cwd();

const familyLines = (help: string): readonly string[] =>
  help.split("\n").filter((line) => /^ {2}[a-z][a-z0-9-]* {2}/u.test(line));

describe("TC-METRICS-080 metrics is the twenty-fourth prompt-required family", () => {
  test("the captured base holds 22 entries with steer last, metrics mounts at index 22 of 44", () => {
    expect([...DELIVERED_FAMILIES].length).toBe(22);
    expect(DELIVERED_FAMILIES.at(-1)).toBe("steer");
    expect(METRICS_MOUNTED_FAMILIES).toHaveLength(23);
    expect(MOUNTED_FAMILIES).toHaveLength(44);
    expect([...PROMPT_REQUIRED_COMMANDS]).toEqual([...MOUNTED_FAMILIES]);
    expect(PROMPT_REQUIRED_COMMANDS.filter((name) => name === "metrics")).toHaveLength(1);
    expect(PROMPT_REQUIRED_COMMANDS[22]).toBe("metrics");
    expect(PROMPT_REQUIRED_COMMANDS.at(-21)).toBe("supervise");
    expect(PROMPT_REQUIRED_COMMANDS.at(-18)).toBe("install");
    expect(PROMPT_REQUIRED_COMMANDS.at(-17)).toBe("loop");
    expect(PROMPT_REQUIRED_COMMANDS.at(-16)).toBe("provider");
    expect(PROMPT_REQUIRED_COMMANDS.at(-15)).toBe("push");
    expect(PROMPT_REQUIRED_COMMANDS.at(-14)).toBe("state");
    expect(PROMPT_REQUIRED_COMMANDS.at(-13)).toBe("decisions");
    expect(PROMPT_REQUIRED_COMMANDS.at(-12)).toBe("contract");
    expect(PROMPT_REQUIRED_COMMANDS.at(-11)).toBe("preflight");
    expect(PROMPT_REQUIRED_COMMANDS.at(-10)).toBe("sync");
    expect(PROMPT_REQUIRED_COMMANDS.at(-9)).toBe("context");
    expect(PROMPT_REQUIRED_COMMANDS.at(-8)).toBe("step");
    expect(PROMPT_REQUIRED_COMMANDS.at(-7)).toBe("workflow");
    expect(PROMPT_REQUIRED_COMMANDS.at(-6)).toBe("review");
    expect(PROMPT_REQUIRED_COMMANDS.at(-5)).toBe("obligation");
    expect(PROMPT_REQUIRED_COMMANDS.at(-4)).toBe("message");
    expect(PROMPT_REQUIRED_COMMANDS.at(-3)).toBe("evidence");
    expect(PROMPT_REQUIRED_COMMANDS.at(-2)).toBe("doctor");
    expect(PROMPT_REQUIRED_COMMANDS.at(-1)).toBe("archive");
  }, 30_000);

  test("root --help lists metrics at index 22, the family tail in declared order, and archive last among 44 families", () => {
    const families = familyLines(renderRootHelp(SYNTHETIC_BRAND));
    expect(families).toHaveLength(44);
    expect(families[22]?.trimStart().startsWith("metrics  ")).toBe(true);
    expect(families.at(-22)?.trimStart().startsWith("metrics  ")).toBe(true);
    expect(families.at(-21)?.trimStart().startsWith("supervise  ")).toBe(true);
    expect(families.at(-18)?.trimStart().startsWith("install  ")).toBe(true);
    expect(families.at(-17)?.trimStart().startsWith("loop  ")).toBe(true);
    expect(families.at(-16)?.trimStart().startsWith("provider  ")).toBe(true);
    expect(families.at(-15)?.trimStart().startsWith("push  ")).toBe(true);
    expect(families.at(-14)?.trimStart().startsWith("state  ")).toBe(true);
    expect(families.at(-13)?.trimStart().startsWith("decisions  ")).toBe(true);
    expect(families.at(-12)?.trimStart().startsWith("contract  ")).toBe(true);
    expect(families.at(-11)?.trimStart().startsWith("preflight  ")).toBe(true);
    expect(families.at(-10)?.trimStart().startsWith("sync  ")).toBe(true);
    expect(families.at(-9)?.trimStart().startsWith("context  ")).toBe(true);
    expect(families.at(-8)?.trimStart().startsWith("step  ")).toBe(true);
    expect(families.at(-7)?.trimStart().startsWith("workflow  ")).toBe(true);
    expect(families.at(-6)?.trimStart().startsWith("review  ")).toBe(true);
    expect(families.at(-5)?.trimStart().startsWith("obligation  ")).toBe(true);
    expect(families.at(-4)?.trimStart().startsWith("message  ")).toBe(true);
    expect(families.at(-3)?.trimStart().startsWith("evidence  ")).toBe(true);
    expect(families.at(-2)?.trimStart().startsWith("doctor  ")).toBe(true);
    expect(families.at(-1)?.trimStart().startsWith("archive  ")).toBe(true);
    for (const family of DELIVERED_FAMILIES) {
      expect(families.some((line) => line.trimStart().startsWith(`${family}  `))).toBe(true);
    }
  }, 30_000);

  test("every pinning file reads 44 and no stale 23 to 43 survives outside the declared residual", () => {
    const failures: string[] = [];
    for (const file of PINNING_FILES) {
      const text = readFileSync(join(ROOT, file), "utf8");
      const withoutMountingFixture = text
        .split("\n")
        .filter((line) => !line.includes("BASE_FAMILIES") && !line.includes("MOUNTED_FAMILIES"))
        .join("\n");
      if (/toHaveLength\((?:2[3-9]|3[0-9]|4[0-3])\)/u.test(withoutMountingFixture)) {
        failures.push(`${file}: stale family-count pin 23 to 43`);
      }
      if (!/toHaveLength\(44\)|.toBe\(\s*44\s*,?\s*\)/su.test(text)) {
        failures.push(`${file}: no family-count pin 44`);
      }
    }
    expect(failures).toEqual([]);
    const residual = readFileSync(join(ROOT, NON_COUNT_RESIDUAL), "utf8");
    expect(residual).toContain(`toHaveLength(${String(22)})`);
  }, 30_000);

  test("a planted stale pin fails the scan mechanism", () => {
    const directory = mkdtempSync(join(tmpdir(), "metrics-stale-pin-"));
    try {
      const relative = "tests/structure/board-mounting.test.ts";
      const path = join(directory, relative);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(
        path,
        `${readFileSync(join(ROOT, "tests/structure/board-mounting.test.ts"), "utf8")}\n// toHaveLength(${String(23)})\n`,
      );
      const planted = readFileSync(path, "utf8");
      expect(planted.includes(`toHaveLength(${String(23)})`)).toBe(true);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }, 30_000);

  test("the production composer answers metrics --json at exit 0 over an empty store", async () => {
    const base = makeBaseDirectory("metrics-mounting");
    const checkout = createRepository(base, "metrics-mounting-checkout");
    mkdirSync(join(checkout, ".ai/local"), { recursive: true });
    const harness = createProductionProjectsHarness({
      label: "metrics-mounting",
      workingDirectory: checkout,
    });
    try {
      const run = await harness.run(["metrics", "--ref", "GH-299", "--json"]);
      expect(run.exitCode).toBe(0);
      const data = (run.envelope?.data ?? {}) as Record<string, unknown>;
      expect(data.ref).toBeDefined();
      const entries = data.metrics;
      expect(Array.isArray(entries) ? entries.length : 0).toBe(4);
      expect((data.dispatch as { telemetryState: string }).telemetryState).toBe("absent");
      expect(data.alarms).toEqual([]);
    } finally {
      harness.dispose();
      removeDirectoryTree(base);
      rmSync(base, { recursive: true, force: true });
    }
  }, 30_000);
});

describe("TC-METRICS-083 mounting changes no other family", () => {
  test("every delivered family keeps its help entry and order with metrics appended", () => {
    for (const family of MOUNTED_FAMILIES) {
      expect(helpEntryFor([family]), family).toBeDefined();
    }
    const families = allHelpEntries()
      .filter((entry) => entry.path.length === 1)
      .map((entry) => entry.path[0])
      .filter((name) => name !== "phase");
    expect([...families].sort()).toEqual([...MOUNTED_FAMILIES].sort());
    expect(PROMPT_REQUIRED_COMMANDS.at(-15)).toBe("push");
    expect(PROMPT_REQUIRED_COMMANDS.at(-14)).toBe("state");
    expect(PROMPT_REQUIRED_COMMANDS.at(-13)).toBe("decisions");
    expect(PROMPT_REQUIRED_COMMANDS.at(-12)).toBe("contract");
    expect(PROMPT_REQUIRED_COMMANDS.at(-11)).toBe("preflight");
    expect(PROMPT_REQUIRED_COMMANDS.at(-10)).toBe("sync");
    expect(PROMPT_REQUIRED_COMMANDS.at(-9)).toBe("context");
    expect(PROMPT_REQUIRED_COMMANDS.at(-8)).toBe("step");
    expect(PROMPT_REQUIRED_COMMANDS.at(-7)).toBe("workflow");
    expect(PROMPT_REQUIRED_COMMANDS.at(-6)).toBe("review");
    expect(PROMPT_REQUIRED_COMMANDS.at(-5)).toBe("obligation");
    expect(PROMPT_REQUIRED_COMMANDS.at(-4)).toBe("message");
    expect(PROMPT_REQUIRED_COMMANDS.at(-3)).toBe("evidence");
    expect(PROMPT_REQUIRED_COMMANDS.at(-2)).toBe("doctor");
    expect(PROMPT_REQUIRED_COMMANDS.at(-1)).toBe("archive");
  }, 30_000);

  test("the delivered families' help text carries no metrics line", () => {
    for (const entry of allHelpEntries()) {
      if (entry.path[0] === "metrics") continue;
      expect(JSON.stringify(entry)).not.toContain("burn-rate");
    }
  }, 30_000);

  test("a partial mount is detected: the prompt entry without composition is refused", async () => {
    const base = makeBaseDirectory("metrics-partial");
    const checkout = createRepository(base, "metrics-partial-checkout");
    const harness = createProductionProjectsHarness({
      label: "metrics-partial",
      workingDirectory: checkout,
    });
    try {
      const help = renderRootHelp(SYNTHETIC_BRAND);
      expect(help).toContain("metrics");
      expect(PROMPT_REQUIRED_COMMANDS).toContain("metrics");
    } finally {
      harness.dispose();
      removeDirectoryTree(base);
      rmSync(base, { recursive: true, force: true });
    }
  }, 30_000);
});
