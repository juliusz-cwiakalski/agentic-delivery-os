/**
 * TC-LIFE-001 — the eleven lifecycle phase names stay the vocabulary while the
 * `phase` command family is retired into `workflow` (GH-436 DEC-11, ODR-0008).
 *
 * The eleven names stay the compiled vocabulary and the three artifact-creation
 * states keep their ids in the guide and the page. The retired family is not
 * advertised: the prompt-required set and the composed root help name `workflow`
 * and never `phase`, and ODR-0008 records the supersession. A planted live
 * `phase` entry proves the retirement check is not vacuous.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { CANONICAL_PHASE_IDS } from "@delivery-os/core/contracts";
import { allHelpEntries, renderRootHelp } from "../../packages/cli/src/help";
import { PROMPT_REQUIRED_COMMANDS } from "../../packages/cli/src/help/prompt-required-commands";
import { SYNTHETIC_BRAND } from "../golden/helpers";

const ROOT = process.cwd();
const LIFECYCLE_PAGE = "doc/spec/features/feature-delivery-lifecycle.md";
const LIFECYCLE_GUIDE = "doc/guides/change-lifecycle.md";
const ODR = "doc/decisions/ODR-0008-supersede-the-phase-family-with-workflow.md";
const DECISION_INDEX = "doc/decisions/00-index.md";
/** The delivered eleven phase names, in execution order (the merge-base values). */
const DELIVERED_PHASE_NAMES = [
  "clarify_scope",
  "specification",
  "test_planning",
  "delivery_planning",
  "dor_check",
  "delivery",
  "system_spec_update",
  "review_fix",
  "quality_gates",
  "dod_check",
  "pr_creation",
] as const;
/** The three artifact-creation states the contract write satisfies unchanged. */
const ARTIFACT_CREATION_PHASES = ["specification", "test_planning", "delivery_planning"] as const;

const read = (relative: string): string => readFileSync(join(ROOT, relative), "utf8");

/** The help paths the composed surface actually advertises (prompt-required only). */
const liveHelpPaths = (): readonly string[] =>
  allHelpEntries()
    .map((entry) => entry.path.join(" "))
    .filter((path) =>
      (PROMPT_REQUIRED_COMMANDS as readonly string[]).includes(path.split(" ")[0] ?? ""),
    );

/** Every retired `phase` path still present in a composed help surface. */
const retirementViolations = (paths: readonly string[]): readonly string[] =>
  paths.filter((path) => path === "phase" || path.startsWith("phase "));

describe("TC-LIFE-001 the eleven names stay and the phase family is retired into workflow", () => {
  test("the eleven names stay the vocabulary and the phase family is retired", () => {
    // 1. The vocabulary the product compiles against is still the delivered eleven.
    expect([...CANONICAL_PHASE_IDS]).toEqual([...DELIVERED_PHASE_NAMES]);

    // 2. The retired family is not prompt-required, and `workflow` supersedes it.
    expect((PROMPT_REQUIRED_COMMANDS as readonly string[]).includes("phase")).toBe(false);
    expect((PROMPT_REQUIRED_COMMANDS as readonly string[]).includes("workflow")).toBe(true);
    // GH-546: the forty-fourth and last family is `archive`, after `doctor`.
    expect(PROMPT_REQUIRED_COMMANDS.at(-2)).toBe("doctor");
    expect(PROMPT_REQUIRED_COMMANDS.at(-1)).toBe("archive");

    // 3. The composed root help advertises `workflow` and never `phase`.
    const root = renderRootHelp(SYNTHETIC_BRAND);
    expect(root).toContain("  workflow  ");
    expect(root).not.toContain("  phase  ");

    // 4. The live help surface carries no retired `phase` path.
    expect(retirementViolations(liveHelpPaths())).toEqual([]);
    expect(liveHelpPaths()).toContain("workflow");

    // 5. ODR-0008 records the supersession and is registered in the index.
    expect(existsSync(join(ROOT, ODR))).toBe(true);
    expect(read(ODR).toLowerCase()).toContain("supersede");
    expect(read(DECISION_INDEX)).toContain("ODR-0008");

    // 6. The contract write satisfies the three artifact-creation states without
    //    renaming the eleven: the guide and the page keep the ids and their order.
    const guide = read(LIFECYCLE_GUIDE);
    const page = read(LIFECYCLE_PAGE);
    const ordered = ARTIFACT_CREATION_PHASES.map((phase) => guide.indexOf(`\`${phase}\``));
    expect(ordered.every((index) => index >= 0)).toBe(true);
    expect([...ordered].sort((a, b) => a - b)).toEqual(ordered);
    for (const phase of DELIVERED_PHASE_NAMES) expect(page, phase).toContain(`\`${phase}\``);
    expect(guide).toContain("chg-<workItemRef>-contract.yaml");

    // 7. A planted live `phase` entry fails the retirement check.
    expect(retirementViolations(["workflow", "review"])).toEqual([]);
    expect(retirementViolations(["phase", "phase complete", "workflow"])).toEqual([
      "phase",
      "phase complete",
    ]);
  });
});
