/**
 * GH-350 TC-MOUNT-004..007 — the mount's structural truth: the declarative set
 * is exactly 44 with the tail declared and `archive` last, the composition filter
 * drops an extra family and keeps the declared keys, the pin set is derived from
 * the fixture, every listed file carries a 44 pin, the tails shift one place, and
 * the stale-detector class is widened to `2[3-9]|3[0-9]|4[0-3]` (AC-F8-4, AC-F8-5;
 * TDR-0063).
 */
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  PROMPT_REQUIRED_COMMANDS,
  selectPromptRequiredProgram,
} from "../../packages/cli/src/entrypoint";
import { allHelpEntries, renderRootHelp } from "../../packages/cli/src/help";
import { resolveBrandIdentity } from "../../packages/core/src/branding";
import { MOUNTED_FAMILIES, PINNING_FILES } from "../fixtures/metrics/mounting";

const ROOT = process.cwd();

const brandOf = (workingName: string) => {
  const resolved = resolveBrandIdentity({ workingName });
  if (!resolved.ok) throw new Error(`the resolver rejected ${workingName}`);
  return resolved.value;
};

const familyRows = (text: string): readonly string[] => {
  const rows: string[] = [];
  for (const line of text.split("\n")) {
    const match = /^ {2}([a-z][a-z0-9-]*) {2}\S/u.exec(line);
    if (match?.[1] !== undefined) rows.push(match[1]);
  }
  return rows;
};

describe("TC-MOUNT-005 the declarative set is exactly 44 with archive last", () => {
  test("the set equals the mounted fixture element for element", () => {
    expect(MOUNTED_FAMILIES).toHaveLength(44);
    expect([...PROMPT_REQUIRED_COMMANDS]).toEqual([...MOUNTED_FAMILIES]);
    expect(PROMPT_REQUIRED_COMMANDS).toHaveLength(44);
  });

  test("archive is last, doctor 43rd, evidence 42nd, message 41st, obligation 40th, review 39th, workflow 38th, step 37th, context 36th, sync 35th, preflight 34th, contract 33rd, decisions 32nd, state 31st, push 30th, provider 29th, loop 28th, install 27th and supervise 24th by index", () => {
    expect(PROMPT_REQUIRED_COMMANDS.at(-1)).toBe("archive");
    expect(PROMPT_REQUIRED_COMMANDS.at(-2)).toBe("doctor");
    expect(PROMPT_REQUIRED_COMMANDS.at(-3)).toBe("evidence");
    expect(PROMPT_REQUIRED_COMMANDS.at(-4)).toBe("message");
    expect(PROMPT_REQUIRED_COMMANDS.at(-5)).toBe("obligation");
    expect(PROMPT_REQUIRED_COMMANDS.at(-6)).toBe("review");
    expect(PROMPT_REQUIRED_COMMANDS.at(-7)).toBe("workflow");
    expect(PROMPT_REQUIRED_COMMANDS.at(-8)).toBe("step");
    expect(PROMPT_REQUIRED_COMMANDS.at(-9)).toBe("context");
    expect(PROMPT_REQUIRED_COMMANDS.at(-10)).toBe("sync");
    expect(PROMPT_REQUIRED_COMMANDS.at(-11)).toBe("preflight");
    expect(PROMPT_REQUIRED_COMMANDS.at(-12)).toBe("contract");
    expect(PROMPT_REQUIRED_COMMANDS.at(-13)).toBe("decisions");
    expect(PROMPT_REQUIRED_COMMANDS.at(-14)).toBe("state");
    expect(PROMPT_REQUIRED_COMMANDS.at(-15)).toBe("push");
    expect(PROMPT_REQUIRED_COMMANDS.at(-16)).toBe("provider");
    expect(PROMPT_REQUIRED_COMMANDS.at(-17)).toBe("loop");
    expect(PROMPT_REQUIRED_COMMANDS.at(-18)).toBe("install");
    expect(PROMPT_REQUIRED_COMMANDS.at(-21)).toBe("supervise");
    expect(PROMPT_REQUIRED_COMMANDS.indexOf("provider")).toBe(28);
    expect(PROMPT_REQUIRED_COMMANDS.indexOf("loop")).toBe(27);
    expect(PROMPT_REQUIRED_COMMANDS.indexOf("install")).toBe(26);
    expect(PROMPT_REQUIRED_COMMANDS.indexOf("supervise")).toBe(23);
    expect(PROMPT_REQUIRED_COMMANDS.filter((name) => name === "provider")).toHaveLength(1);
  });

  test("both bins render the same 44 family rows in the same order", () => {
    const alias = familyRows(renderRootHelp(brandOf("delivery-os")));
    const primary = familyRows(renderRootHelp(brandOf("jaiship")));
    expect(alias).toHaveLength(44);
    expect(primary).toEqual(alias);
    expect(alias.at(-17)).toBe("loop");
    expect(alias.at(-16)).toBe("provider");
    expect(alias.at(-15)).toBe("push");
    expect(alias.at(-14)).toBe("state");
    expect(alias.at(-13)).toBe("decisions");
    expect(alias.at(-12)).toBe("contract");
    expect(alias.at(-11)).toBe("preflight");
    expect(alias.at(-10)).toBe("sync");
    expect(alias.at(-9)).toBe("context");
    expect(alias.at(-8)).toBe("step");
    expect(alias.at(-7)).toBe("workflow");
    expect(alias.at(-6)).toBe("review");
    expect(alias.at(-5)).toBe("obligation");
    expect(alias.at(-4)).toBe("message");
    expect(alias.at(-3)).toBe("evidence");
    expect(alias.at(-2)).toBe("doctor");
    expect(alias.at(-1)).toBe("archive");
  });
});

describe("TC-MOUNT-004 the composition guard only advertises the declared set", () => {
  const synthesise = (extra: readonly string[]) => {
    const commands: Record<string, { handler: () => { data: Record<string, never> } }> = {};
    for (const name of [...PROMPT_REQUIRED_COMMANDS, ...extra]) {
      commands[name] = { handler: () => ({ data: {} }) };
    }
    return { commands };
  };

  test("an extra synthetic family is dropped and the selected keys equal the declared set", () => {
    const selected = selectPromptRequiredProgram(synthesise(["synthetic-extra", "config"]));
    expect(Object.keys(selected.commands)).toEqual([...PROMPT_REQUIRED_COMMANDS]);
    expect(Object.keys(selected.commands)).not.toContain("synthetic-extra");
    expect(Object.keys(selected.commands)).not.toContain("config");
    expect(Object.keys(selected.commands)).toHaveLength(44);
  });

  test("a missing declared family throws by name instead of shipping a partial surface", () => {
    const partial = synthesise([]);
    const withoutProvider = Object.fromEntries(
      Object.entries(partial.commands).filter(([name]) => name !== "provider"),
    );
    expect(() => selectPromptRequiredProgram({ commands: withoutProvider })).toThrow(
      /prompt-required command "provider" is not composed/u,
    );
  });
});

describe("TC-MOUNT-006 every PINNING_FILES entry reads 44 and the set is derived", () => {
  const countPins = (path: string): string[] => {
    const text = readFileSync(join(ROOT, path), "utf8");
    const findings: string[] = [];
    const current = text
      .split("\n")
      .filter(
        (line) =>
          !line.includes("MOUNTED_FAMILIES") &&
          !line.includes("DELIVERED_FAMILIES") &&
          !line.includes("BASE_FAMILIES") &&
          !line.includes("STEER_MOUNTED_FAMILIES") &&
          !line.includes("-> 28") &&
          !line.includes("→ 28") &&
          !line.includes("2[3-9]") &&
          !line.includes("3[0-3]") &&
          !line.includes("toHaveLength\\("),
      )
      .join("\n");
    if (!/toHaveLength\(44\)|\.toBe\(\s*44\s*,?\s*\)/su.test(text)) {
      findings.push(`${path}: no family-count pin 44`);
    }
    if (
      /toHaveLength\((?:2[3-9]|3[0-9]|4[0-3])\)|\.toBe\(\s*(?:2[3-9]|3[0-9]|4[0-3])\s*,?\s*\)/su.test(
        current,
      )
    ) {
      findings.push(`${path}: current-value pin 23-43 survives`);
    }
    return findings;
  };

  test("the fixture's pin set is exactly the declared seventeen", () => {
    expect(PINNING_FILES).toHaveLength(17);
    for (const expected of [
      "tests/structure/supervision-mounting.test.ts",
      "tests/structure/install-conformance.test.ts",
      "tests/behaviour/install-family-surface.test.ts",
      "tests/behaviour/entrypoint-two-bins.test.ts",
      "tests/behaviour/ceremony-cli.test.ts",
    ]) {
      expect(PINNING_FILES).toContain(expected);
    }
  });

  test("every listed file exists and carries a 44 pin with no current 23-43", () => {
    const findings: string[] = [];
    for (const path of PINNING_FILES) {
      if (!existsSync(join(ROOT, path))) findings.push(`${path}: listed file does not exist`);
      findings.push(...countPins(path));
    }
    expect(findings).toEqual([]);
  });

  test("dropping a listed suite from the fixture is visible to the membership check", () => {
    const derived = PINNING_FILES.filter((path) => path !== "tests/behaviour/ceremony-cli.test.ts");
    expect(PINNING_FILES).toContain("tests/behaviour/ceremony-cli.test.ts");
    expect(derived).not.toContain("tests/behaviour/ceremony-cli.test.ts");
    expect(derived).toHaveLength(16);
  });
});

describe("TC-MOUNT-007 the tails shift one place and the stale class widens", () => {
  const read = (path: string): string => readFileSync(join(ROOT, path), "utf8");

  test("no pinning suite asserts install as the last family", () => {
    const failures: string[] = [];
    for (const path of PINNING_FILES) {
      const text = read(path);
      if (/\.at\(-1\)\)\.toBe\("install"\)/u.test(text)) {
        failures.push(`${path}: asserts install last`);
      }
      if (/families\.at\(-1\)[^\n]*startsWith\("install/u.test(text)) {
        failures.push(`${path}: asserts install last family line`);
      }
    }
    expect(failures).toEqual([]);
  });

  test("operators, metrics (index 22 of 44), loop, install, provider, push, state, decisions, contract, preflight, sync, context, step, workflow, review, message, doctor and archive hold the shifted tail", () => {
    expect(read("tests/structure/supervision-mounting.test.ts")).toContain("among 44 families");
    expect(read("tests/structure/metrics-mounting.test.ts")).toContain(
      "metrics mounts at index 22 of 44",
    );
    expect(read("tests/structure/install-conformance.test.ts")).toContain(
      'expect(PROMPT_REQUIRED_COMMANDS.at(-6)).toBe("review")',
    );
    expect(read("tests/structure/install-conformance.test.ts")).toContain(
      'expect(PROMPT_REQUIRED_COMMANDS.at(-5)).toBe("obligation")',
    );
    expect(read("tests/structure/install-conformance.test.ts")).toContain(
      'expect(PROMPT_REQUIRED_COMMANDS.at(-4)).toBe("message")',
    );
    expect(read("tests/structure/install-conformance.test.ts")).toContain(
      'expect(PROMPT_REQUIRED_COMMANDS.at(-3)).toBe("evidence")',
    );
    expect(read("tests/structure/install-conformance.test.ts")).toContain(
      'expect(PROMPT_REQUIRED_COMMANDS.at(-2)).toBe("doctor")',
    );
    expect(read("tests/structure/install-conformance.test.ts")).toContain(
      'expect(PROMPT_REQUIRED_COMMANDS.at(-1)).toBe("archive")',
    );
    expect(read("tests/behaviour/install-family-surface.test.ts")).toContain(
      'expect(families.at(-15)).toBe("push")',
    );
    expect(read("tests/behaviour/install-family-surface.test.ts")).toContain(
      'expect(families.at(-6)).toBe("review")',
    );
    expect(read("tests/behaviour/install-family-surface.test.ts")).toContain(
      'expect(families.at(-5)).toBe("obligation")',
    );
    expect(read("tests/behaviour/install-family-surface.test.ts")).toContain(
      'expect(families.at(-4)).toBe("message")',
    );
    expect(read("tests/behaviour/install-family-surface.test.ts")).toContain(
      'expect(families.at(-3)).toBe("evidence")',
    );
    expect(read("tests/behaviour/install-family-surface.test.ts")).toContain(
      'expect(families.at(-2)).toBe("doctor")',
    );
    expect(read("tests/behaviour/install-family-surface.test.ts")).toContain(
      'expect(families.at(-1)).toBe("archive")',
    );
    expect(read("tests/structure/install-conformance.test.ts")).toContain(
      'expect(PROMPT_REQUIRED_COMMANDS.at(-15)).toBe("push")',
    );
  });

  test("every suite that carried a stale detector names the widened 23 to 43 set", () => {
    const failures: string[] = [];
    for (const path of PINNING_FILES) {
      const text = read(path);
      const normalized = text
        .replace(/\s+/gu, " ")
        .replace(/\[\s+/gu, "[")
        .replace(/,\s*\]/gu, "]");
      if (text.includes("2[3456789]")) failures.push(`${path}: stale class is not widened`);
      if (text.includes("toHaveLength\\(2[")) {
        if (!text.includes("2[3-9]") || !text.includes("3[0-9]") || !text.includes("4[0-3]")) {
          failures.push(`${path}: stale class is not the widened 23 to 43`);
        }
      }
      if (
        text.includes("stale family-count pin") &&
        !(
          (text.includes("2[3-9]") && text.includes("3[0-9]") && text.includes("4[0-3]")) ||
          normalized.includes(
            "[23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43]",
          )
        )
      ) {
        failures.push(`${path}: stale detector does not cover 23 to 43`);
      }
    }
    expect(failures).toEqual([]);
  });

  test("the provider family and its eight members are in the static inventory", () => {
    const paths = allHelpEntries()
      .filter((entry) => entry.path[0] === "provider")
      .map((entry) => entry.path.join(" "));
    expect(paths).toEqual([
      "provider",
      "provider resolve",
      "provider quota",
      "provider parks list",
      "provider profile resolve",
      "provider watch status",
      "provider explain",
      "provider simulate",
      "provider migrate legacy",
    ]);
  });
});
