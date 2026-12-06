/**
 * TC-LIFE-001 — the eleven lifecycle phase names and the `phase` family are
 * byte-identical (GH-435 G-10, NG-6, AC-G1-12).
 *
 * A permanent tree invariant, not a diff against a moving base: the eleven names
 * are pinned here as the delivered list, the `phase` family's help paths are the
 * delivered four, and no document in this change claims a rename or a
 * supersession. The contract write satisfies `specification`, `test_planning` and
 * `delivery_planning` without renaming them. The planted-rename control proves
 * the comparison is not vacuous.
 */
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { CANONICAL_PHASE_IDS } from "@delivery-os/core/contracts";
import { allHelpEntries } from "../../packages/cli/src/help";

const ROOT = process.cwd();
const LIFECYCLE_PAGE = "doc/spec/features/feature-delivery-lifecycle.md";
const LIFECYCLE_GUIDE = "doc/guides/change-lifecycle.md";
const CHANGE_FOLDER = "doc/changes/2026-12";
const CHANGE_MARKER = "--GH-435--";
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
/** The delivered `phase` family: the command and its three verbs, nothing more. */
const DELIVERED_PHASE_PATHS = ["phase", "phase list", "phase complete", "phase reopen"] as const;
/** The three artifact-creation states the contract write satisfies unchanged. */
const ARTIFACT_CREATION_PHASES = ["specification", "test_planning", "delivery_planning"] as const;

const read = (relative: string): string => readFileSync(join(ROOT, relative), "utf8");

/** Every way a phase-name list can diverge from the delivered one. */
const phaseNameViolations = (names: readonly string[]): readonly string[] => {
  const failures: string[] = [];
  if (names.length !== DELIVERED_PHASE_NAMES.length) {
    failures.push(`expected ${DELIVERED_PHASE_NAMES.length} phase names, found ${names.length}`);
  }
  DELIVERED_PHASE_NAMES.forEach((name, index) => {
    if (names[index] !== name)
      failures.push(`phase ${index + 1} is "${names[index] ?? ""}", not "${name}"`);
  });
  for (const name of names) {
    if (!(DELIVERED_PHASE_NAMES as readonly string[]).includes(name)) {
      failures.push(`undeclared phase "${name}"`);
    }
  }
  return failures;
};

/** A document claims a rename or a supersession of the phase family. */
const RENAME_CLAIM = /\b(renam\w*|supersed\w*)\s+(the\s+)?(eleven\s+)?(lifecycle\s+)?phase/iu;

const changeDocuments = (): readonly string[] => {
  const folders = readdirSync(join(ROOT, CHANGE_FOLDER)).filter((entry) =>
    entry.includes(CHANGE_MARKER),
  );
  return folders.flatMap((folder) =>
    readdirSync(join(ROOT, CHANGE_FOLDER, folder))
      .filter(
        (entry) => entry.endsWith(".md") || entry.endsWith(".yaml") || entry.endsWith(".jsonl"),
      )
      .map((entry) => `${CHANGE_FOLDER}/${folder}/${entry}`),
  );
};

describe("TC-LIFE-001 the eleven lifecycle phase names and the phase family are byte-identical", () => {
  test("the eleven lifecycle phase names and the phase family are byte-identical", () => {
    // 1. The vocabulary the product compiles against is the delivered eleven.
    expect([...CANONICAL_PHASE_IDS]).toEqual([...DELIVERED_PHASE_NAMES]);

    // 2. The `phase` family's verbs are unchanged and are the only ones.
    const phasePaths = allHelpEntries()
      .map((entry) => entry.path.join(" "))
      .filter((path) => path === "phase" || path.startsWith("phase "))
      .sort();
    expect(phasePaths).toEqual([...DELIVERED_PHASE_PATHS].sort());

    // 3. No document in this change claims a rename or a supersession.
    const documents = changeDocuments();
    expect(documents.length).toBeGreaterThan(0);
    const claims = [...documents, LIFECYCLE_PAGE].filter((path) => RENAME_CLAIM.test(read(path)));
    expect(claims).toEqual([]);
    expect(RENAME_CLAIM.test("This change renames the phase family to stages.")).toBe(true);
    expect(RENAME_CLAIM.test("The eleven phase names are unchanged; no rename happens here.")).toBe(
      false,
    );

    // 4. The contract write satisfies the three artifact-creation states without
    //    renaming them: the guide and the page keep the ids and their order.
    const guide = read(LIFECYCLE_GUIDE);
    const page = read(LIFECYCLE_PAGE);
    const ordered = ARTIFACT_CREATION_PHASES.map((phase) => guide.indexOf(`\`${phase}\``));
    expect(ordered.every((index) => index >= 0)).toBe(true);
    expect([...ordered].sort((a, b) => a - b)).toEqual(ordered);
    for (const phase of DELIVERED_PHASE_NAMES) expect(page, phase).toContain(`\`${phase}\``);
    expect(guide).toContain("chg-<workItemRef>-contract.yaml");

    // 5. A planted rename fails the comparison.
    expect(phaseNameViolations([...DELIVERED_PHASE_NAMES])).toEqual([]);
    const renamed: string[] = [...DELIVERED_PHASE_NAMES];
    renamed[1] = "specification_gate";
    expect(phaseNameViolations(renamed)).toContain(
      'phase 2 is "specification_gate", not "specification"',
    );
    expect(phaseNameViolations([...DELIVERED_PHASE_NAMES].reverse())).not.toEqual([]);
  });
});
