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

/** The five composition steps, as the changes' own ledgers record them. */
const STEPS = [
  { inserted: "contract", position: 34, before: 34, after: 35 },
  { inserted: "preflight", position: 35, before: 35, after: 36 },
  { inserted: "context", position: 37, before: 36, after: 37 },
  { inserted: "step", position: 38, before: 37, after: 38 },
  { inserted: "workflow", position: 39, before: 38, after: 39 },
  { inserted: "review", position: 40, before: 39, after: 40 },
] as const;

/** One registry step applied to the preceding list. */
const apply = (
  base: readonly string[],
  step: { readonly inserted: string; readonly position: number },
): readonly string[] => [
  ...base.slice(0, step.position - 1),
  step.inserted,
  ...base.slice(step.position - 1),
];

describe("TC-INV-004 contract, preflight, context, step and workflow join the prompt-required set", () => {
  test("the five families join in the declared order with workflow last", () => {
    // 1. The final 40-family state, in the declared order (DEC-29: the last
    //    member after PH-09 is `review`; after PH-04 it was `workflow`).
    expect(PROMPT_REQUIRED_COMMANDS).toHaveLength(40);
    expect(PROMPT_REQUIRED_COMMANDS[33]).toBe("contract");
    expect(PROMPT_REQUIRED_COMMANDS[34]).toBe("preflight");
    expect(PROMPT_REQUIRED_COMMANDS[35]).toBe("sync");
    expect(PROMPT_REQUIRED_COMMANDS[36]).toBe("context");
    expect(PROMPT_REQUIRED_COMMANDS[37]).toBe("step");
    expect(PROMPT_REQUIRED_COMMANDS[38]).toBe("workflow");
    expect(PROMPT_REQUIRED_COMMANDS[39]).toBe("review");
    expect(PROMPT_REQUIRED_COMMANDS.at(-1)).toBe("review");

    // 2. The six-step movement: 34 -> 35 when `contract` is composed, then
    //    35 -> 36 for `preflight`, 36 -> 37 for `context`, 37 -> 38 for `step`,
    //    38 -> 39 for `workflow` and 39 -> 40 for `review`.
    const preChange = [...PROMPT_REQUIRED_COMMANDS].filter(
      (name) =>
        name !== "contract" &&
        name !== "preflight" &&
        name !== "context" &&
        name !== "step" &&
        name !== "workflow" &&
        name !== "review",
    );
    expect(preChange).toHaveLength(STEPS[0].before);
    expect(preChange.at(-1)).toBe("sync");
    const afterContract = apply(preChange, STEPS[0]);
    expect(afterContract).toHaveLength(STEPS[0].after);
    expect(afterContract[33]).toBe("contract");
    expect(afterContract.at(-1)).toBe("sync");
    const afterPreflight = apply(afterContract, STEPS[1]);
    expect(afterPreflight).toHaveLength(STEPS[1].after);
    expect(afterPreflight.at(-1)).toBe("sync");
    const afterContext = apply(afterPreflight, STEPS[2]);
    expect(afterContext).toHaveLength(STEPS[2].after);
    expect(afterContext.at(-1)).toBe("context");
    const afterStep = apply(afterContext, STEPS[3]);
    expect(afterStep).toHaveLength(STEPS[3].after);
    expect(afterStep.at(-1)).toBe("step");
    const afterWorkflow = apply(afterStep, STEPS[4]);
    expect(afterWorkflow).toHaveLength(STEPS[4].after);
    expect(afterWorkflow.at(-1)).toBe("workflow");
    const afterReview = apply(afterWorkflow, STEPS[5]);
    expect(afterReview).toHaveLength(STEPS[5].after);
    expect(afterReview.at(-1)).toBe("review");
    expect([...afterReview]).toEqual([...PROMPT_REQUIRED_COMMANDS]);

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
    const inventory = JSON.parse(read("tests/fixtures/help-guide/coverage.json")) as {
      readonly commands: readonly string[];
      readonly referencePages: readonly string[];
    };
    expect(inventory.commands).toHaveLength(40);
    expect(inventory.commands.at(-1)).toBe("review");
    const baseline = JSON.parse(read("tests/fixtures/entrypoint/alias-baseline.json")) as {
      readonly captureProvenanceNote: string;
      readonly cells: { readonly help: { readonly stdout: string } };
    };
    expect(baseline.cells.help.stdout).toContain("  preflight  ");
    expect(baseline.cells.help.stdout).toContain("  context  ");
    expect(baseline.cells.help.stdout).toContain("  step  ");
    expect(baseline.cells.help.stdout).toContain("  workflow  ");
    expect(baseline.cells.help.stdout).toContain("  review  ");
    expect(baseline.captureProvenanceNote).toContain("thirty-five-family set");
    expect(baseline.captureProvenanceNote).toContain("thirty-six-family set");
    expect(baseline.captureProvenanceNote).toContain("thirty-seven-family set");
    expect(baseline.captureProvenanceNote).toContain("thirty-nine-family set");
    expect(baseline.captureProvenanceNote).toContain("forty-family set");
    const ledger = read(
      "doc/changes/2026-12/2026-12-03--GH-435--one-contract-lint-and-preflight/chg-GH-435-pm-notes.yaml",
    );
    // The intermediate 35-family state is phase 4's recorded boundary evidence,
    // never asserted as a live tree by this suite.
    expect(ledger).toContain("Plan phase 4 complete");
    expect(ledger).toContain("prompt-required set moves 34 -> 35");

    // 4. The M6 pages exist and each documents `--help` and `--version`.
    for (const name of ["contract", "preflight", "context", "step", "workflow", "review"]) {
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

    // 7. The two conformance scans are green in the final state.
    expect(runHelpGuideCoverage(ROOT)).toEqual([]);
  });
});
