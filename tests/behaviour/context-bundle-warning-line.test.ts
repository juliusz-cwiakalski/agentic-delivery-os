/**
 * TC-03 (AC-03, PROOF-03): a bundle over its shape's warning line is still
 * served whole with one warning naming the measure and the sections carrying
 * the excess.
 */
import { describe, expect, test } from "bun:test";
import {
  CONTEXT_BUNDLE_WARNING_LINES,
  type ContractDocument,
  type ContractCriterion,
  type ContractWorkPhase,
} from "../../packages/core/src/contracts/index";
import { buildContextBundle } from "../../packages/core/src/domain/context-bundle";

const phase: ContractWorkPhase = {
  id: "PH-02",
  title: "Build the bundle",
  goal: "serve the bundle",
  criteria: ["AC-01"],
  paths: [],
  steps: [],
  verify: [],
  dependsOn: [],
  handsOver: { required: false, nextInputs: [] },
};

const criteria = (count: number): readonly ContractCriterion[] =>
  Array.from({ length: count }, (_, index) => ({
    id: `AC-${String(index + 1).padStart(2, "0")}`,
    type: "example" as const,
    statement: `criterion number ${String(index + 1)} states one observable behaviour`,
  }));

const makeDocument = (count: number): ContractDocument => ({
  schemaVersion: "change.contract.v1",
  changeRef: "GH-436",
  revision: 7,
  generatedBy: "test",
  title: "A test change",
  kind: "feature",
  goal: {
    statement: "Serve a bundle to each role",
    docs: "none",
    scope: { in: ["a bundle"], interfaces: [] },
    nonGoals: [],
  },
  criteria: criteria(count),
  facts: [],
  decisions: { taken: [], openQuestions: [] },
  proofs: { obligations: [], tests: [] },
  work: { phases: [phase], commands: [] },
  flags: { active: [], removed: [], risks: [] },
});

describe("TC-03 an over-line bundle warns and is served whole", () => {
  test("a light bundle over 200 lines carries a shape-line warning", () => {
    const document = makeDocument(CONTEXT_BUNDLE_WARNING_LINES.light + 50);
    const bundle = buildContextBundle({
      document,
      role: "coder",
      state: "delivery",
      phase: "PH-02",
      flags: [],
    });
    expect(bundle.measures.lines).toBeGreaterThan(CONTEXT_BUNDLE_WARNING_LINES.light);
    expect(bundle.warning?.measure).toBe("shape-line");
    expect(bundle.warning?.sections).toContain("criteria");
    // Nothing is dropped: every mandatory section is still served.
    expect(bundle.sections).toContain("criteria");
    expect(bundle.sections).toContain("work");
  });

  test("a bundle under its line carries no warning", () => {
    const bundle = buildContextBundle({
      document: makeDocument(2),
      role: "coder",
      state: "delivery",
      phase: "PH-02",
      flags: [],
    });
    expect(bundle.measures.lines).toBeLessThanOrEqual(CONTEXT_BUNDLE_WARNING_LINES.light);
    expect(bundle.warning).toBeUndefined();
  });
});
