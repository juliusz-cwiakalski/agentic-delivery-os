/**
 * TC-INV-004 — the prompt-required family state after GH-435 and GH-436, the
 * `contract`/`preflight` movement (34 → 35 → 36), GH-436's `context` append
 * (36 → 37) and its `step`/`workflow` append (37 → 39), and every count, tail,
 * alias and page-registration pin moved with it (GH-435 F-9, F-12; GH-436 F-1,
 * F-4; AC-F9-4, AC-F12-2, AC-G1-11, NFR-16, DEC-5, DEC-29).
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { allHelpEntries } from "../../packages/cli/src/help";
import { PROMPT_REQUIRED_COMMANDS } from "../../packages/cli/src/help/prompt-required-commands";
import { runHelpGuideCoverage } from "../../scripts/checks/help-guide-coverage";

const ROOT = process.cwd();

const read = (relative: string): string => readFileSync(join(ROOT, relative), "utf8");

const M6_ROOT = "doc/planning/oss-tooling/milestones/m6/commands";

/** The six families this change appends or retires around the tail. */
const APPENDED_FAMILIES = [
  "contract",
  "preflight",
  "context",
  "step",
  "workflow",
  "review",
  "obligation",
  "message",
  "evidence",
  "doctor",
  "archive",
] as const;

describe("TC-INV-004 contract, preflight, context, step and workflow join the prompt-required set", () => {
  test("the five families join in the declared order and phase retires", () => {
    // 1. The final 39-family state, in the declared order (DEC-29: the last
    //    member after PH-09 is `review`; the retired phase family is absent).
    expect(PROMPT_REQUIRED_COMMANDS).toHaveLength(44);
    expect(PROMPT_REQUIRED_COMMANDS).not.toContain("phase");
    expect(PROMPT_REQUIRED_COMMANDS[32]).toBe("contract");
    expect(PROMPT_REQUIRED_COMMANDS[33]).toBe("preflight");
    expect(PROMPT_REQUIRED_COMMANDS[34]).toBe("sync");
    expect(PROMPT_REQUIRED_COMMANDS[35]).toBe("context");
    expect(PROMPT_REQUIRED_COMMANDS[36]).toBe("step");
    expect(PROMPT_REQUIRED_COMMANDS[37]).toBe("workflow");
    expect(PROMPT_REQUIRED_COMMANDS[38]).toBe("review");
    expect(PROMPT_REQUIRED_COMMANDS[39]).toBe("obligation");
    expect(PROMPT_REQUIRED_COMMANDS[40]).toBe("message");
    expect(PROMPT_REQUIRED_COMMANDS[41]).toBe("evidence");
    expect(PROMPT_REQUIRED_COMMANDS[42]).toBe("doctor");
    expect(PROMPT_REQUIRED_COMMANDS[43]).toBe("archive");
    expect(PROMPT_REQUIRED_COMMANDS.at(-6)).toBe("review");
    expect(PROMPT_REQUIRED_COMMANDS.at(-5)).toBe("obligation");
    expect(PROMPT_REQUIRED_COMMANDS.at(-4)).toBe("message");
    expect(PROMPT_REQUIRED_COMMANDS.at(-3)).toBe("evidence");
    expect(PROMPT_REQUIRED_COMMANDS.at(-2)).toBe("doctor");
    expect(PROMPT_REQUIRED_COMMANDS.at(-1)).toBe("archive");

    // 2. The pre-change set is the base less `phase` and the six appended
    //    families, and it still ends with `sync`.
    const preChange = [...PROMPT_REQUIRED_COMMANDS].filter(
      (name) => !(APPENDED_FAMILIES as readonly string[]).includes(name),
    );
    expect(preChange).toHaveLength(33);
    expect(preChange.at(-1)).toBe("sync");
    expect(preChange).not.toContain("phase");

    // 3. The pins moved for each step: the module, the inventory and the alias
    //    baseline all read the final state, and the intermediate states are
    //    ledger evidence.
    const source = read("packages/cli/src/help/prompt-required-commands.ts");
    expect(source).toContain('"contract",');
    expect(source).toContain('"preflight",');
    expect(source).toContain('"context",');
    expect(source).toContain('"step",');
    expect(source).toContain('"workflow",');
    expect(source).toContain('"review",');
    expect(source).toContain('"obligation",');
    expect(source).toContain('"message",');
    expect(source).toContain('"evidence",');
    expect(source).toContain('"doctor",');
    expect(source).toContain('"archive",');
    const inventory = JSON.parse(read("tests/fixtures/help-guide/coverage.json")) as {
      readonly commands: readonly string[];
      readonly referencePages: readonly string[];
    };
    expect(inventory.commands).toHaveLength(44);
    expect(inventory.commands.at(-5)).toBe("obligation");
    expect(inventory.commands.at(-4)).toBe("message");
    expect(inventory.commands.at(-3)).toBe("evidence");
    expect(inventory.commands.at(-2)).toBe("doctor");
    expect(inventory.commands.at(-1)).toBe("archive");
    const baseline = JSON.parse(read("tests/fixtures/entrypoint/alias-baseline.json")) as {
      readonly captureProvenanceNote: string;
      readonly cells: { readonly help: { readonly stdout: string } };
    };
    expect(baseline.cells.help.stdout).toContain("  preflight  ");
    expect(baseline.cells.help.stdout).toContain("  context  ");
    expect(baseline.cells.help.stdout).toContain("  step  ");
    expect(baseline.cells.help.stdout).toContain("  workflow  ");
    expect(baseline.cells.help.stdout).toContain("  review  ");
    expect(baseline.cells.help.stdout).toContain("  obligation  ");
    expect(baseline.cells.help.stdout).toContain("  message  ");
    expect(baseline.cells.help.stdout).toContain("  evidence  ");
    expect(baseline.cells.help.stdout).toContain("  doctor  ");
    expect(baseline.cells.help.stdout).toContain("  archive  ");
    expect(baseline.captureProvenanceNote).toContain("forty-two-family set");
    expect(baseline.captureProvenanceNote).toContain("`evidence` line");
    expect(baseline.captureProvenanceNote).toContain("forty-three-family set");
    expect(baseline.captureProvenanceNote).toContain("`doctor` line");
    expect(baseline.captureProvenanceNote).toContain("thirty-five-family set");
    expect(baseline.captureProvenanceNote).toContain("thirty-six-family set");
    expect(baseline.captureProvenanceNote).toContain("thirty-seven-family set");
    expect(baseline.captureProvenanceNote).toContain("thirty-nine-family set");
    expect(baseline.captureProvenanceNote).toContain("forty-family set");
    expect(baseline.captureProvenanceNote).toContain("obligation` line");
    expect(baseline.captureProvenanceNote).toContain("forty-one-family set");
    expect(baseline.captureProvenanceNote).toContain("message` line");
    expect(baseline.captureProvenanceNote).toContain("forty-two-family set");
    expect(baseline.captureProvenanceNote).toContain("doctor` line");
    expect(baseline.captureProvenanceNote).toContain("forty-four-family set");
    expect(baseline.captureProvenanceNote).toContain("archive` line");
    const ledger = read(
      "doc/changes/2026-12/2026-12-03--GH-435--one-contract-lint-and-preflight/chg-GH-435-pm-notes.yaml",
    );
    // The intermediate 35-family state is phase 4's recorded boundary evidence,
    // never asserted as a live tree by this suite.
    expect(ledger).toContain("Plan phase 4 complete");
    expect(ledger).toContain("prompt-required set moves 34 -> 35");

    // 4. The M6 pages exist and each documents `--help` and `--version`.
    for (const name of [
      "contract",
      "preflight",
      "context",
      "step",
      "workflow",
      "review",
      "obligation",
      "message",
      "evidence",
      "archive",
    ]) {
      const page = read(`${M6_ROOT}/${name}.md`);
      expect(page).toContain("--help");
      expect(page).toContain("--version");
    }

    // 5. The registry, the help-coverage row and the index row follow the page.
    const registry = read("scripts/checks/forbidden-literals.registry.json");
    expect(registry).toContain(`${M6_ROOT}/preflight.md`);
    expect(registry).toContain(`${M6_ROOT}/contract.md`);
    expect(inventory.referencePages).toContain(`${M6_ROOT}/preflight.md`);
    expect(inventory.referencePages).toContain(`${M6_ROOT}/contract.md`);
    expect(inventory.referencePages).toContain(`${M6_ROOT}/context.md`);
    expect(inventory.referencePages).toContain(`${M6_ROOT}/step.md`);
    expect(inventory.referencePages).toContain(`${M6_ROOT}/workflow.md`);
    expect(inventory.referencePages).toContain(`${M6_ROOT}/review.md`);
    expect(inventory.referencePages).toContain(`${M6_ROOT}/obligation.md`);
    expect(registry).toContain(`${M6_ROOT}/evidence.md`);
    expect(inventory.referencePages).toContain(`${M6_ROOT}/message.md`);
    expect(inventory.referencePages).toContain(`${M6_ROOT}/evidence.md`);
    expect(registry).toContain(`${M6_ROOT}/archive.md`);
    expect(inventory.referencePages).toContain(`${M6_ROOT}/archive.md`);
    expect(inventory.referencePages).toContain(
      "doc/planning/oss-tooling/milestones/m1/commands/doctor.md",
    );
    const index = read("doc/00-index.md");
    expect(index).toContain("forty-family prompt-required set");

    // 6. The help inventory lists the commands and the pages.
    const paths = allHelpEntries().map((entry) => entry.path.join(" "));
    expect(paths).toContain("contract");
    expect(paths).toContain("preflight");
    expect(paths).toContain("context");
    expect(paths).toContain("step");
    expect(paths).toContain("workflow");
    expect(paths).toContain("review");
    expect(paths).toContain("obligation");
    expect(paths).toContain("message");
    expect(paths).toContain("evidence");
    expect(paths).toContain("doctor");
    expect(paths).toContain("archive");
    const preflightEntry = allHelpEntries().find((entry) => entry.path.join(" ") === "preflight");
    expect(preflightEntry?.seeAlso).toEqual([`${M6_ROOT}/preflight.md`]);
    const contextEntry = allHelpEntries().find((entry) => entry.path.join(" ") === "context");
    expect(contextEntry?.seeAlso).toEqual([`${M6_ROOT}/context.md`]);
    const stepEntry = allHelpEntries().find((entry) => entry.path.join(" ") === "step");
    expect(stepEntry?.seeAlso).toEqual([`${M6_ROOT}/step.md`]);
    const workflowEntry = allHelpEntries().find((entry) => entry.path.join(" ") === "workflow");
    expect(workflowEntry?.seeAlso).toEqual([`${M6_ROOT}/workflow.md`]);
    const reviewEntry = allHelpEntries().find((entry) => entry.path.join(" ") === "review");
    expect(reviewEntry?.seeAlso).toEqual([`${M6_ROOT}/review.md`]);
    const obligationEntry = allHelpEntries().find((entry) => entry.path.join(" ") === "obligation");
    expect(obligationEntry?.seeAlso).toEqual([`${M6_ROOT}/obligation.md`]);
    const messageEntry = allHelpEntries().find((entry) => entry.path.join(" ") === "message");
    expect(messageEntry?.seeAlso).toEqual([`${M6_ROOT}/message.md`]);
    const evidenceEntry = allHelpEntries().find((entry) => entry.path.join(" ") === "evidence");
    expect(evidenceEntry?.seeAlso).toEqual([`${M6_ROOT}/evidence.md`]);
    const doctorEntry = allHelpEntries().find((entry) => entry.path.join(" ") === "doctor");
    expect(doctorEntry?.seeAlso).toEqual([
      "doc/planning/oss-tooling/milestones/m1/commands/doctor.md",
    ]);
    const archiveEntry = allHelpEntries().find((entry) => entry.path.join(" ") === "archive");
    expect(archiveEntry?.seeAlso).toEqual([`${M6_ROOT}/archive.md`]);

    // 7. The two conformance scans are green in the final state.
    expect(runHelpGuideCoverage(ROOT)).toEqual([]);
  });
});
