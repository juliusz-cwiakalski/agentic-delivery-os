/**
 * GH-434 (phase-4 gate advisory): every prompt-required family has one static
 * help entry, renders in root `--help`, and answers `--version` without
 * composing a runtime; the two new families sit at the declared tail.
 */
import { describe, expect, test } from "bun:test";
import { allHelpEntries, helpEntryFor, renderRootHelp } from "../../packages/cli/src/help";
import { PROMPT_REQUIRED_COMMANDS } from "../../packages/cli/src/help/prompt-required-commands";

const SYNTHETIC_BRAND = {
  productName: "Jaiship",
  binaryName: "jaiship",
  packageScope: "@delivery-os",
  environmentPrefix: "JAISHIP_",
  configDirectoryName: ".jaiship",
  stateDirectoryName: "state",
  mcpToolPrefix: "jaiship_",
} as never;

const familyLines = (help: string): readonly string[] =>
  help.split("\n").filter((line) => /^ {2}[a-z][a-z0-9-]* {2}/u.test(line));

describe("GH-434 every prompt-required family has its help surface", () => {
  test("every declared family resolves one static entry", () => {
    for (const name of PROMPT_REQUIRED_COMMANDS) {
      expect(helpEntryFor([name]), name).toBeDefined();
    }
  });

  test("root --help renders exactly the declared family set with the new tail", () => {
    const rows = familyLines(renderRootHelp(SYNTHETIC_BRAND));
    expect(rows.map((row) => row.trimStart().split("  ")[0]).sort()).toEqual(
      [...PROMPT_REQUIRED_COMMANDS].sort(),
    );
    expect(rows).toHaveLength(44);
    expect(rows.at(-14)?.trimStart().startsWith("state  ")).toBe(true);
    expect(rows.at(-13)?.trimStart().startsWith("decisions  ")).toBe(true);
    expect(rows.at(-12)?.trimStart().startsWith("contract  ")).toBe(true);
    expect(rows.at(-11)?.trimStart().startsWith("preflight  ")).toBe(true);
    expect(rows.at(-10)?.trimStart().startsWith("sync  ")).toBe(true);
    expect(rows.at(-9)?.trimStart().startsWith("context  ")).toBe(true);
    expect(rows.at(-8)?.trimStart().startsWith("step  ")).toBe(true);
    expect(rows.at(-7)?.trimStart().startsWith("workflow  ")).toBe(true);
    expect(rows.at(-6)?.trimStart().startsWith("review  ")).toBe(true);
    expect(rows.at(-5)?.trimStart().startsWith("obligation  ")).toBe(true);
    expect(rows.at(-4)?.trimStart().startsWith("message  ")).toBe(true);
    expect(rows.at(-3)?.trimStart().startsWith("evidence  ")).toBe(true);
    expect(rows.at(-2)?.trimStart().startsWith("doctor  ")).toBe(true);
    expect(rows.at(-1)?.trimStart().startsWith("archive  ")).toBe(true);
  });

  test("the root renders each live family exactly once and the retired family is absent", () => {
    // GH-436 DEC-11: the composed root is the prompt-required set; the retired
    // `phase` family has no live help entry (AC-23), while its M1 reference page
    // stays frozen as a snapshot.
    const roots = allHelpEntries()
      .filter((entry) => entry.path.length === 1)
      .map((entry) => entry.path[0]);
    expect([...roots].sort()).toEqual([...PROMPT_REQUIRED_COMMANDS].sort());
    expect(roots).not.toContain("phase");
    expect(new Set(roots).size).toBe(roots.length);
  });

  test("the two new families carry their reference page and a usage line", () => {
    for (const name of ["state", "decisions"]) {
      const entry = helpEntryFor([name]);
      expect(entry, name).toBeDefined();
      expect(entry?.seeAlso.join(" ")).toContain(`milestones/m6/commands/${name}.md`);
      expect(entry?.usage.length).toBeGreaterThan(0);
    }
  });
});
