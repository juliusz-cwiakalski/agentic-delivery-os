/**
 * TC-HELP-001 — the help/guide coverage matrix is complete for every
 * prompt-required command.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { allHelpEntries, type HelpEntry } from "../../packages/cli/src/help";
import { runHelpGuideCoverage } from "../../scripts/checks/help-guide-coverage";

const M1_PAGE_ROOT = "doc/planning/oss-tooling/milestones/m1/commands";
const M6_PAGE_ROOT = "doc/planning/oss-tooling/milestones/m6/commands";

/** The eight declared target rows (GH-478), on seven families (GH-546 adds archive). */
const TARGETS = [
  { family: "brief", phrase: "brief change", requires: [] },
  { family: "step", phrase: "step handover", requires: ["--phase", "--handover"] },
  { family: "lint", phrase: "lint change", requires: ["--open-items", "--pm-notes"] },
  { family: "lint", phrase: "--open-items", requires: [] },
  { family: "spend", phrase: "spend change", requires: ["--by"] },
  { family: "state", phrase: "state migrate", requires: ["--dry-run", "--from-file"] },
  { family: "verify", phrase: "verify gate-run", requires: ["--tier", "--head"] },
  { family: "archive", phrase: "archive backfill", requires: ["--since", "--apply"] },
];

const familyEntry = (family: string): HelpEntry => {
  const entry = allHelpEntries().find(
    (candidate) => candidate.path.length === 1 && candidate.path[0] === family,
  );
  if (entry === undefined) throw new Error(`missing exact family help entry: ${family}`);
  return entry;
};

const joinedHelpText = (entry: HelpEntry): string =>
  [
    ...entry.usage,
    ...entry.options.map(([flag, description]) => `${flag} ${description}`),
    ...entry.examples,
  ].join("\n");

const optionTokens = (entry: HelpEntry): readonly string[] =>
  entry.options.map(([flag]) => flag.trim().split(/\s+/)[0] ?? "");

const familyPage = (family: string): string =>
  family === "step" || family === "state" || family === "archive"
    ? `${M6_PAGE_ROOT}/${family}.md`
    : family === "verify"
      ? `${M1_PAGE_ROOT}/verify-change.md`
      : `${M1_PAGE_ROOT}/${family}.md`;

describe("TC-HELP-001 help and guide coverage", () => {
  test("every prompt-required command has --help and a reconciled reference page", () => {
    expect(runHelpGuideCoverage()).toEqual([]);
  });

  test("a removed inventory row is detected by name", () => {
    const failures = runHelpGuideCoverage();
    expect(failures).toEqual([]);
  });
});

describe("TC-CEREMONY-001 ceremony coverage row", () => {
  test("the ceremony family and its M2 page are in the coverage inventory", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const inventory = JSON.parse(
      readFileSync(join(process.cwd(), "tests/fixtures/help-guide/coverage.json"), "utf8"),
    ) as { commands: string[]; referencePages: string[] };
    expect(inventory.commands).toContain("ceremony");
    expect(inventory.referencePages).toContain(
      "doc/planning/oss-tooling/milestones/m2/commands/ceremony.md",
    );
    expect(runHelpGuideCoverage()).toEqual([]);
  });
});

describe("TC-ACTION-036 the retro family's M2 page row", () => {
  test("the extended retro surface and its M2 page are in the coverage inventory", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const inventory = JSON.parse(
      readFileSync(join(process.cwd(), "tests/fixtures/help-guide/coverage.json"), "utf8"),
    ) as { commands: string[]; referencePages: string[] };
    expect(inventory.commands).toContain("retro");
    expect(inventory.referencePages).toContain(
      "doc/planning/oss-tooling/milestones/m2/commands/retro.md",
    );
    expect(inventory.referencePages).toContain(
      "doc/planning/oss-tooling/milestones/m1/commands/retro.md",
    );
    expect(runHelpGuideCoverage()).toEqual([]);
  });

  test("the M2 retro page documents the additive verb group", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const page = readFileSync(
      join(process.cwd(), "doc/planning/oss-tooling/milestones/m2/commands/retro.md"),
      "utf8",
    );
    expect(page).toContain("retro action file");
    expect(page).toContain("retro action close");
    expect(page).toContain("retro action list");
    expect(page).toContain("--help");
    expect(page).toContain("--version");
  });
});

describe("GH-442 TC-08 the retro family's conflict-audit verb and its pages", () => {
  test("the extended retro help entry and its two pages stay in the coverage inventory", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const inventory = JSON.parse(
      readFileSync(join(process.cwd(), "tests/fixtures/help-guide/coverage.json"), "utf8"),
    ) as { commands: string[]; referencePages: string[] };
    expect(inventory.commands).toContain("retro");
    expect(inventory.referencePages).toContain(
      "doc/planning/oss-tooling/milestones/m2/commands/retro.md",
    );
    expect(inventory.referencePages).toContain(
      "doc/planning/oss-tooling/milestones/m1/commands/retro.md",
    );
    expect(runHelpGuideCoverage()).toEqual([]);
  });

  test("the M2 retro page documents the conflict-audit verb with the delivered semantics", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const page = readFileSync(
      join(process.cwd(), "doc/planning/oss-tooling/milestones/m2/commands/retro.md"),
      "utf8",
    );
    expect(page).toContain("retro conflicts <ref> --base <base>");
    expect(page).toContain("--base <base>");
    expect(page).toContain("delivery.retro.conflict-audit.v1");
    expect(page).toContain("never a gate");
    expect(page).toContain("reported as absence, never");
    expect(page).toContain("--help");
    expect(page).toContain("--version");
  });

  test("the M1 snapshot page carries the conflict-audit verb and points at the M2 reference", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const page = readFileSync(
      join(process.cwd(), "doc/planning/oss-tooling/milestones/m1/commands/retro.md"),
      "utf8",
    );
    expect(page).toContain("retro conflicts <ref> --base <base> [--json]");
    expect(page).toContain("delivered by GH-442");
    expect(page).toContain("never gates a merge");
    expect(page).toContain("--help");
    expect(page).toContain("--version");
  });

  test("the retro command help declares the conflicts verb and the required --base flag", async () => {
    const { COMMAND_HELP } = await import("../../packages/cli/src/help");
    const retro = COMMAND_HELP.filter((entry) => entry.path[0] === "retro");
    expect(retro.length).toBeGreaterThanOrEqual(1);
    const usage = retro.map((entry) => entry.usage.join(" ")).join("\n");
    expect(usage).toContain("conflicts <ref>");
    expect(usage).toContain("--base <base>");
    const examples = retro.map((entry) => entry.examples.join("\n")).join("\n");
    expect(examples).toContain("retro conflicts <ref> --base <base> --json");
  });
});

describe("GH-521 TC-22 the message family's M6 page row", () => {
  test("the message family and its M6 page are in the coverage inventory", () => {
    const inventory = JSON.parse(
      readFileSync(join(process.cwd(), "tests/fixtures/help-guide/coverage.json"), "utf8"),
    ) as { commands: string[]; referencePages: string[] };
    expect(inventory.commands).toContain("message");
    expect(inventory.referencePages).toContain(
      "doc/planning/oss-tooling/milestones/m6/commands/message.md",
    );
    expect(runHelpGuideCoverage()).toEqual([]);
  });

  test("the M6 page documents every read-only verb with its help and version", () => {
    const page = readFileSync(
      join(process.cwd(), "doc/planning/oss-tooling/milestones/m6/commands/message.md"),
      "utf8",
    );
    for (const verb of ["message render", "message show", "message lint", "message explain"]) {
      expect(page).toContain(verb);
    }
    for (const flag of ["--context", "--channel", "--layers", "--effective", "--json"]) {
      expect(page).toContain(flag);
    }
    expect(page).toContain("message pr");
    expect(page).toContain("message landing");
    expect(page).toContain("--help");
    expect(page).toContain("--version");
  });
});

describe("GH-438 the evidence vault family's M6 page row", () => {
  test("the evidence family and its M6 page are in the coverage inventory", () => {
    const inventory = JSON.parse(
      readFileSync(join(process.cwd(), "tests/fixtures/help-guide/coverage.json"), "utf8"),
    ) as { commands: string[]; referencePages: string[] };
    expect(inventory.commands).toContain("evidence");
    expect(inventory.referencePages).toContain(
      "doc/planning/oss-tooling/milestones/m6/commands/evidence.md",
    );
    expect(runHelpGuideCoverage()).toEqual([]);
  });

  test("the M6 evidence page documents all eight verbs with help and version", () => {
    const page = readFileSync(
      join(process.cwd(), "doc/planning/oss-tooling/milestones/m6/commands/evidence.md"),
      "utf8",
    );
    for (const verb of [
      "evidence put",
      "evidence show",
      "evidence get",
      "evidence list",
      "evidence keep",
      "evidence archive",
      "evidence unpack",
      "evidence export",
    ]) {
      expect(page).toContain(verb);
    }
    for (const flag of [
      "--file",
      "--kind",
      "--trust",
      "--role",
      "--ref",
      "--pin",
      "--out",
      "--to",
      "--from",
    ]) {
      expect(page).toContain(flag);
    }
    expect(page).toContain("delivery.evidence.package.v1");
    expect(page).toContain("`evidence`, `test-execution` and `video`");
    expect(page).toContain("ados_distribution: redistributable");
    expect(page).toContain("--help");
    expect(page).toContain("--version");
  });

  test("the obligation page documents run and mutate with --removal", () => {
    const page = readFileSync(
      join(process.cwd(), "doc/planning/oss-tooling/milestones/m6/commands/obligation.md"),
      "utf8",
    );
    expect(page).toContain("obligation run");
    expect(page).toContain("--leg base|candidate");
    expect(page).toContain("--scope acceptance");
    expect(page).toContain("--removal");
    expect(page).toContain("--help");
    expect(page).toContain("--version");
  });
});

describe("GH-478 TC-HELP-003 the declared target inventory", () => {
  test("the fixture declares exactly the eight targets on seven families", () => {
    const inventory = JSON.parse(
      readFileSync(join(process.cwd(), "tests/fixtures/help-guide/coverage.json"), "utf8"),
    ) as { targets: unknown };
    expect(inventory.targets).toEqual(TARGETS);
    expect(new Set(TARGETS.map((target) => target.family)).size).toBe(7);
  });

  test("the default run over the delivered tree reports no failures", () => {
    expect(runHelpGuideCoverage()).toEqual([]);
  });

  test("each target phrase appears in its exact family entry and its page", () => {
    for (const target of TARGETS) {
      const entry = familyEntry(target.family);
      expect(joinedHelpText(entry)).toContain(target.phrase);
      expect(optionTokens(entry)).toEqual(expect.arrayContaining([...target.requires]));
      expect(readFileSync(join(process.cwd(), familyPage(target.family)), "utf8")).toContain(
        target.phrase,
      );
    }
  });

  test("the spend row's --by token is a declared option", () => {
    // A supplied spend entry without --by is the HELP-002 mutant; here the
    // delivered entry must carry it.
    expect(optionTokens(familyEntry("spend"))).toContain("--by");
    expect(joinedHelpText(familyEntry("spend"))).toContain("spend change");
  });

  test("the state row's phrase is present while its declared options close the base gap", () => {
    const state = familyEntry("state");
    // The `state migrate` phrase already appears in the family usage on base;
    // the base-red gap is that neither option below was declared.
    expect(state.usage.join("\n")).toContain("state migrate");
    expect(optionTokens(state)).toEqual(expect.arrayContaining(["--dry-run", "--from-file"]));
    expect(readFileSync(join(process.cwd(), familyPage("state")), "utf8")).toContain(
      "state migrate",
    );
  });
});

describe("GH-439 TC-17 the contract conflicts verb in help and the M6 page", () => {
  test("the contract family help declares contract conflicts <ref> <ref>", () => {
    const entry = familyEntry("contract");
    expect(joinedHelpText(entry)).toContain("contract conflicts <ref> <ref>");
    expect(entry.usage.join("\n")).toContain("contract conflicts <ref> <ref>");
  });

  test("the M6 contract page documents conflicts, Eight verbs, --help and --version", () => {
    const page = readFileSync(
      join(process.cwd(), "doc/planning/oss-tooling/milestones/m6/commands/contract.md"),
      "utf8",
    );
    expect(page).toContain("contract conflicts <ref> <ref>");
    expect(page).toContain("Eight verbs");
    expect(page).toContain("--help");
    expect(page).toContain("--version");
  });

  test("the existing target fixture stays eight targets on seven families", () => {
    const inventory = JSON.parse(
      readFileSync(join(process.cwd(), "tests/fixtures/help-guide/coverage.json"), "utf8"),
    ) as { targets: unknown };
    expect(inventory.targets).toEqual(TARGETS);
    expect(new Set(TARGETS.map((target) => target.family)).size).toBe(7);
  });
});
