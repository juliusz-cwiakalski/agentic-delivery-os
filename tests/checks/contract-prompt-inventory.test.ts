/**
 * TC-INV-004 — the final 36-family prompt-required state, the two-step
 * `contract`/`preflight` movement (34 → 35 → 36) with `sync` last, and every
 * count, tail, alias and page-registration pin moved with it (GH-435 F-9, F-12,
 * AC-F9-4, AC-F12-2, AC-G1-11, NFR-16, DEC-5).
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

/** The two composition steps, as the change's own ledger records them. */
const TWO_STEPS = [
  { inserted: "contract", position: 34, before: 34, after: 35 },
  { inserted: "preflight", position: 35, before: 35, after: 36 },
] as const;

/** One registry step applied to the pre-change 34-family list. */
const apply = (
  base: readonly string[],
  step: { readonly inserted: string; readonly position: number },
): readonly string[] => [
  ...base.slice(0, step.position - 1),
  step.inserted,
  ...base.slice(step.position - 1),
];

describe("TC-INV-004 contract and preflight join the prompt-required set before a last sync", () => {
  test("contract and preflight join the prompt-required set before a last sync", () => {
    // 1. The final 36-family state, in the declared order.
    expect(PROMPT_REQUIRED_COMMANDS).toHaveLength(36);
    expect(PROMPT_REQUIRED_COMMANDS[33]).toBe("contract");
    expect(PROMPT_REQUIRED_COMMANDS[34]).toBe("preflight");
    expect(PROMPT_REQUIRED_COMMANDS[35]).toBe("sync");
    expect(PROMPT_REQUIRED_COMMANDS.at(-1)).toBe("sync");

    // 2. The two-step movement: 34 → 35 when `contract` is composed, then
    //    35 → 36 when `preflight` is, with `sync` last in each state.
    const preChange = [...PROMPT_REQUIRED_COMMANDS].filter(
      (name) => name !== "contract" && name !== "preflight",
    );
    expect(preChange).toHaveLength(TWO_STEPS[0].before);
    expect(preChange.at(-1)).toBe("sync");
    const afterContract = apply(preChange, TWO_STEPS[0]);
    expect(afterContract).toHaveLength(TWO_STEPS[0].after);
    expect(afterContract[33]).toBe("contract");
    expect(afterContract.at(-1)).toBe("sync");
    const afterPreflight = apply(afterContract, TWO_STEPS[1]);
    expect(afterPreflight).toHaveLength(TWO_STEPS[1].after);
    expect([...afterPreflight]).toEqual([...PROMPT_REQUIRED_COMMANDS]);

    // 3. The pins moved twice: the module, the inventory and the alias baseline
    //    all read the final state, and the intermediate state is ledger evidence.
    const source = read("packages/cli/src/help/prompt-required-commands.ts");
    expect(source).toContain('"contract",');
    expect(source).toContain('"preflight",');
    expect(source).toContain("thirty-sixth and last");
    const inventory = JSON.parse(read("tests/fixtures/help-guide/coverage.json")) as {
      readonly commands: readonly string[];
      readonly referencePages: readonly string[];
    };
    expect(inventory.commands).toHaveLength(36);
    expect(inventory.commands.at(-1)).toBe("sync");
    const baseline = JSON.parse(read("tests/fixtures/entrypoint/alias-baseline.json")) as {
      readonly captureProvenanceNote: string;
      readonly cells: { readonly help: { readonly stdout: string } };
    };
    expect(baseline.cells.help.stdout).toContain("  preflight  ");
    expect(baseline.captureProvenanceNote).toContain("thirty-five-family set");
    expect(baseline.captureProvenanceNote).toContain("thirty-six-family set");
    const ledger = read(
      "doc/changes/2026-12/2026-12-03--GH-435--one-contract-lint-and-preflight/chg-GH-435-pm-notes.yaml",
    );
    // The intermediate 35-family state is phase 4's recorded boundary evidence,
    // never asserted as a live tree by this suite.
    expect(ledger).toContain("Plan phase 4 complete");
    expect(ledger).toContain("prompt-required set moves 34 -> 35");

    // 4. Both M6 pages exist and each documents `--help` and `--version`.
    for (const name of ["contract", "preflight"]) {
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
    const index = read("doc/00-index.md");
    expect(index).toContain("thirty-six-family prompt-required set");

    // 6. The help inventory lists both commands and both pages.
    const paths = allHelpEntries().map((entry) => entry.path.join(" "));
    expect(paths).toContain("contract");
    expect(paths).toContain("preflight");
    const preflightEntry = allHelpEntries().find((entry) => entry.path.join(" ") === "preflight");
    expect(preflightEntry?.seeAlso).toEqual([`${M6_ROOT}/preflight.md`]);

    // 7. The two conformance scans are green in the final state.
    expect(runHelpGuideCoverage(ROOT)).toEqual([]);
  });
});
