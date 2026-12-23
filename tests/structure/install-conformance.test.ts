/**
 * GH-346 TC-INST-100..103 — the declared conformance surface.
 *
 * The prompt-required set is exactly 44 by name and order with `archive` last, `doctor` before it,
 * `message` before that, `obligation` before that, `review` before that, `workflow` before that,
 * `step` before that, `context` before that, `sync` before that, `preflight` before that,
 * `contract` before that, `decisions` before that, `state` before that, and `install` seventeenth-from-last; every lifecycle entry has a full static help entry; the M4 reference page
 * exists and the page-root mapping resolves it; and the coverage inventory agrees
 * in both directions. A count is asserted exactly, never as a floor.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { allHelpEntries } from "../../packages/cli/src/help";
import { PROMPT_REQUIRED_COMMANDS } from "../../packages/cli/src/help/prompt-required-commands";
import { runHelpGuideCoverage } from "../../scripts/checks/help-guide-coverage";

const ROOT = process.cwd();
const M4_PAGE = "doc/planning/oss-tooling/milestones/m4/commands/install.md";
const INSTALL_ENTRIES = [
  "install",
  "install status",
  "install rollback",
  "install uninstall",
  "install purge",
] as const;

const coverage = JSON.parse(
  readFileSync(join(ROOT, "tests/fixtures/help-guide/coverage.json"), "utf8"),
) as { readonly commands: readonly string[]; readonly referencePages: readonly string[] };

describe("TC-INST-100 the composed set is exactly 44 by name and order", () => {
  test("archive is last, doctor, evidence, message and obligation before it, and review, workflow, step, context, sync, preflight, contract, decisions and state immediately before them, with install eighteenth-from-last", () => {
    expect(PROMPT_REQUIRED_COMMANDS).toHaveLength(44);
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
    expect(PROMPT_REQUIRED_COMMANDS.filter((name) => name === "install")).toHaveLength(1);
    expect([...PROMPT_REQUIRED_COMMANDS]).toEqual([
      "status",
      "brief",
      "queue",
      "lanes",
      "blockers",
      "commit",
      "lint",
      "plan",
      "verify",
      "merge",
      "closeout",
      "spend",
      "retro",
      "dispatch",
      "coordinator",
      "daemon",
      "projects",
      "repos",
      "events",
      "board",
      "ceremony",
      "steer",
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
      "archive",
    ]);
  });

  test("a missing family, an undeclared family, and a reordered tail fail by name", () => {
    const comparator = (actual: readonly string[]): string[] => {
      const failures: string[] = [];
      const expected = [...PROMPT_REQUIRED_COMMANDS];
      if (actual.length !== expected.length)
        failures.push(`count ${actual.length} != ${expected.length}`);
      for (const name of expected) if (!actual.includes(name)) failures.push(`missing ${name}`);
      for (const name of actual) if (!expected.includes(name)) failures.push(`undeclared ${name}`);
      if (actual.at(-1) !== "archive") failures.push("tail is not archive");
      if (actual.at(-2) !== "doctor") failures.push("tail is not doctor");
      if (actual.at(-3) !== "evidence") failures.push("tail is not evidence");
      if (actual.at(-4) !== "message") failures.push("tail is not message");
      if (actual.at(-5) !== "obligation") failures.push("tail is not obligation");
      if (actual.at(-6) !== "review") failures.push("tail is not review");
      if (actual.at(-7) !== "workflow") failures.push("tail is not workflow");
      if (actual.at(-8) !== "step") failures.push("step is not immediately before workflow");
      if (actual.at(-9) !== "context") failures.push("context is not immediately before step");
      if (actual.at(-10) !== "sync") failures.push("sync is not immediately before context");
      if (actual.at(-11) !== "preflight") failures.push("preflight is not immediately before sync");
      if (actual.at(-12) !== "contract")
        failures.push("contract is not immediately before preflight");
      if (actual.at(-13) !== "decisions")
        failures.push("decisions is not immediately before contract");
      if (actual.at(-14) !== "state") failures.push("state is not immediately before decisions");
      if (actual.at(-15) !== "push") failures.push("push is not immediately before state");
      if (actual.at(-16) !== "provider") failures.push("provider is not immediately before push");
      if (actual.at(-17) !== "loop") failures.push("loop is not immediately before provider");
      if (actual.at(-18) !== "install") failures.push("install is not immediately before loop");
      return failures;
    };
    expect(comparator([...PROMPT_REQUIRED_COMMANDS])).toEqual([]);
    expect(comparator(PROMPT_REQUIRED_COMMANDS.slice(0, 27))).toContain("missing provider");
    expect(comparator([...PROMPT_REQUIRED_COMMANDS, "config"])).toContain("undeclared config");
    expect(comparator([...PROMPT_REQUIRED_COMMANDS].reverse())).toContain("tail is not archive");
  });
});

describe("TC-INST-101 every lifecycle entry has a full static-inventory help entry", () => {
  test("the family and its four subcommands each carry the five declared sections", () => {
    for (const expected of INSTALL_ENTRIES) {
      const entry = allHelpEntries().find((candidate) => candidate.path.join(" ") === expected);
      expect({ expected, found: entry !== undefined }).toEqual({ expected, found: true });
      expect(entry?.usage.length).toBeGreaterThan(0);
      expect(entry?.examples.length).toBeGreaterThan(0);
      expect(entry?.seeAlso).toEqual([M4_PAGE]);
    }
    expect(allHelpEntries().filter((entry) => entry.path[0] === "install")).toHaveLength(6);
  });

  test("every example parses against its own definition", async () => {
    const { createInstallCommandDefinition } = await import(
      "../../packages/cli/src/commands/install"
    );
    const { resolveBrandIdentity } = await import("../../packages/core/src/branding");
    const brand = resolveBrandIdentity({ workingName: "jaiship" });
    if (!brand.ok) throw new Error("brand");
    const { createInstallRuntime, createInstallScratch } = await import("../fixtures/install/home");
    const scratch = createInstallScratch("conformance-examples");
    try {
      const definition = createInstallCommandDefinition(
        createInstallRuntime({ scratch, runningArtifactPath: "/nonexistent/artifact" }),
      );
      for (const entry of allHelpEntries().filter((candidate) => candidate.path[0] === "install")) {
        for (const example of entry.examples) {
          const tokens = example.split(" ").slice(1);
          expect(tokens[0]).toBe("install");
          for (const token of tokens) {
            if (token.startsWith("--") && token !== "--json") {
              expect(
                definition.flags?.includes(token) || definition.requiresValue?.includes(token),
              ).toBe(true);
            }
          }
        }
      }
      expect(definition.positionals).toEqual({ max: 1 });
      expect(definition.flags).toEqual([
        "--add-to-path",
        "--migrate",
        "--dry-run",
        "--stop-daemon",
        "--yes",
      ]);
      expect(definition.requiresValue).toEqual(["--shell-profile", "--backup-dir"]);
      expect(brand.value.binaryName).toBe("jaiship");
    } finally {
      scratch.dispose();
    }
  });
});

describe("TC-INST-102 the M4 reference page exists and the mapping resolves it", () => {
  test("the page carries both self-description flags and the mapping finds it", () => {
    const page = readFileSync(join(ROOT, M4_PAGE), "utf8");
    expect(page).toContain("--help");
    expect(page).toContain("--version");
    expect(page.toLowerCase()).toContain("install");
    expect(
      existsSync(join(ROOT, "doc/planning/oss-tooling/milestones/m1/commands/install.md")),
    ).toBe(false);
    expect(runHelpGuideCoverage(ROOT)).toEqual([]);
  });
});

describe("TC-INST-103 the coverage inventory agrees in both directions", () => {
  test("the command rows are exactly the prompt-required set and every page exists", () => {
    expect([...coverage.commands].sort()).toEqual([...PROMPT_REQUIRED_COMMANDS].sort());
    expect(coverage.referencePages).toContain(M4_PAGE);
    for (const page of coverage.referencePages) {
      expect({ page, exists: existsSync(join(ROOT, page)) }).toEqual({ page, exists: true });
    }
  });

  test("a non-prompt-required row and a missing page both fail", () => {
    const failures: string[] = [];
    const declared = new Set(coverage.commands);
    for (const name of PROMPT_REQUIRED_COMMANDS) {
      if (!declared.has(name)) failures.push(`missing command ${name}`);
    }
    for (const name of declared) {
      if (!(PROMPT_REQUIRED_COMMANDS as readonly string[]).includes(name)) {
        failures.push(`non-prompt-required ${name}`);
      }
    }
    if (!coverage.referencePages.includes(M4_PAGE)) failures.push(`missing page ${M4_PAGE}`);
    expect(failures).toEqual([]);
    expect(
      [...coverage.commands.filter((name) => name !== "install"), "config"].some(
        (name) => !(PROMPT_REQUIRED_COMMANDS as readonly string[]).includes(name),
      ),
    ).toBe(true);
  });
});

describe("TC-GH415-DOC-003 install and install status help state the step and the report", () => {
  test("the family entry states the definitions step, its destination and the no-delete rule", () => {
    const family = allHelpEntries().find((entry) => entry.path.join(" ") === "install");
    const summary = family?.summary ?? "";
    expect(summary).toContain("OpenCode agent and command definitions");
    expect(summary).toContain("OPENCODE_GLOBAL_DIR");
    expect(summary).toContain("<home>/.config/opencode");
    expect(summary).toContain("copying by name and deleting nothing");
    // No new usage line, option, or flag: the entry keeps its delivered shape.
    expect(family?.usage).toEqual([
      "<binary> install [--add-to-path] [--shell-profile <path>] [--dry-run] [--stop-daemon]",
      "<binary> install status [--json]",
      "<binary> install rollback [--dry-run] [--stop-daemon]",
      "<binary> install uninstall [--dry-run] [--stop-daemon]",
      "<binary> install purge [--dry-run] [--stop-daemon] [--yes]",
    ]);
    expect(family?.options.map(([flag]) => flag)).toEqual([
      "--add-to-path",
      "--shell-profile <path>",
      "--dry-run",
      "--stop-daemon",
      "--yes",
      "--json",
      "--verbose",
      "--pretty",
      "--no-service",
    ]);
  });

  test("the status entry states the five conditions, both revisions and the remedy", () => {
    const status = allHelpEntries().find((entry) => entry.path.join(" ") === "install status");
    const summary = status?.summary ?? "";
    expect(summary).toContain("definitions condition");
    for (const condition of ["current", "stale", "modified", "unknown", "absent"]) {
      expect(summary).toContain(condition);
    }
    expect(summary).toContain("recorded and running revisions");
    expect(summary).toContain("read-only");
    expect(status?.usage).toEqual(["<binary> install status [--json]"]);
  });
});
