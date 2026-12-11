/**
 * TC-07 (AC-07, PROOF-07): a light change's coder bundle carries the ticket and
 * the card, and a card that leaves a ticket check without an obligation refuses
 * the bundle, naming the uncovered check.
 */
import { describe, expect, test } from "bun:test";
import {
  CONTEXT_BUNDLE_MANDATORY_SECTIONS,
  type ContractDocument,
  WORKFLOW_SHAPE_STATES,
} from "../../packages/core/src/contracts/index";
import {
  buildContextBundle,
  type ContextBundleTicketCheck,
  contextSectionValues,
} from "../../packages/core/src/domain/context-bundle";

const CHECK_COVERED: ContextBundleTicketCheck = {
  id: "CHK-01",
  statement: "The export command prints one JSON document with --json.",
};
const CHECK_UNCOVERED: ContextBundleTicketCheck = {
  id: "CHK-02",
  statement: "The import command takes the same --json flag.",
};

/**
 * A light card: one phase, no flag, no decision that needs a record. Its single
 * obligation covers CHK-01 and leaves CHK-02 to the caller.
 */
const lightCard = (): ContractDocument => ({
  schemaVersion: "change.contract.v1",
  changeRef: "GH-801",
  revision: 3,
  generatedBy: "test",
  title: "A light card",
  kind: "fix",
  goal: {
    statement: "The export command prints one JSON document with --json.",
    docs: "none",
    scope: { in: ["a --json flag"], interfaces: [] },
    nonGoals: [],
  },
  criteria: [
    { id: "AC-01", type: "example", statement: "the export prints one JSON document" },
    { id: "AC-02", type: "example", statement: "the import takes the same flag" },
  ],
  facts: [],
  decisions: { taken: [], openQuestions: [] },
  proofs: {
    obligations: [
      {
        id: "PROOF-01",
        criterion: "AC-01",
        establishes: `the ticket check ${CHECK_COVERED.id} is covered`,
        observable: "the printed document",
        predicate: "one JSON document",
        method: "test",
        notProven: "nothing",
        test: "TC-07",
        expectedOnBase: "green",
        requiredForMerge: true,
      },
    ],
    tests: [{ id: "TC-07", path: "tests/x.test.ts", case: "the light coder bundle" }],
  },
  work: {
    phases: [
      {
        id: "PH-01",
        title: "Add the JSON output",
        goal: "the export prints JSON",
        criteria: ["AC-01", "AC-02"],
        paths: ["src/export.ts"],
        steps: [
          {
            id: "PH-01-S01",
            action: "print one JSON document",
            verify: [{ gate: "pnpm check" }],
          },
        ],
        verify: [{ gate: "pnpm check" }],
        dependsOn: [],
        handover: { required: false, nextInputs: [] },
      },
    ],
  },
  flags: { active: [], removed: [], risks: [] },
});

const lightCoderBundle = (checks: readonly ContextBundleTicketCheck[]) =>
  buildContextBundle({
    document: lightCard(),
    role: "coder",
    state: "delivery",
    phase: "PH-01",
    ticket: {
      title: "GH-801: add a JSON output to the export command",
      body: "A script parses progress lines.",
      checks,
    },
  });

describe("TC-07 the light coder bundle", () => {
  test("carries the ticket and the card", () => {
    const bundle = lightCoderBundle([CHECK_COVERED]);
    expect(bundle.header.shape).toBe("light");
    expect(bundle.refusal).toBeUndefined();
    expect(bundle.sections).toEqual(CONTEXT_BUNDLE_MANDATORY_SECTIONS.coder);
    expect(bundle.missing.map((entry) => entry.section)).toEqual(["handover"]);
    const values = contextSectionValues({
      document: lightCard(),
      role: "coder",
      state: "delivery",
      phase: "PH-01",
      ticket: { title: "GH-801", body: "A script parses progress lines.", checks: [CHECK_COVERED] },
    });
    // The card is the contract's own seven sections; the ticket is the tracker's.
    expect(values.ticket).toMatchObject({ checks: [CHECK_COVERED] });
    expect(values.goal).toBeDefined();
    expect(values.criteria).toBeDefined();
    expect(values.proofs).toBeDefined();
    expect(values.work).toBeDefined();
    expect(values.flags).toBeDefined();
  });

  test("the light shape runs no pre_code_read", () => {
    expect(WORKFLOW_SHAPE_STATES.light as readonly string[]).not.toContain("pre_code_read");
  });

  test("a card that leaves a ticket check uncovered refuses the bundle and names the check", () => {
    const bundle = lightCoderBundle([CHECK_COVERED, CHECK_UNCOVERED]);
    expect(bundle.refusal?.code).toBe("change.coverage.missing");
    expect(bundle.refusal?.check).toBe(CHECK_UNCOVERED.id);
    expect(bundle.refusal?.detail).toContain(CHECK_UNCOVERED.id);
    expect(bundle.sections).toEqual([]);
    expect(bundle.missing).toEqual([]);
  });

  test("a covered card serves every mandatory section without a refusal", () => {
    const bundle = lightCoderBundle([CHECK_COVERED]);
    expect(bundle.refusal).toBeUndefined();
    expect(bundle.sections.length).toBeGreaterThan(0);
  });
});
