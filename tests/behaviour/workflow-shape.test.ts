/**
 * TC-01 (AC-01, PROOF-01): the shape reads three or more phases, else any active
 * flag, else a decision whose stored entry carries a record as phased, else
 * light; the shape's state order stays data and omits pre_code_read only for
 * light.
 */
import { describe, expect, test } from "bun:test";
import {
  type ContractDecisionTaken,
  type ContractDocument,
  type ContractWorkPhase,
  WORKFLOW_SHAPE_STATES,
  WORKFLOW_STATES,
  type WorkflowShape,
} from "../../packages/core/src/contracts/index";
import {
  deriveWorkflowShape,
  foldWorkflowState,
} from "../../packages/core/src/domain/workflow-state";

const phase = (index: number): ContractWorkPhase => ({
  id: `PH-0${String(index)}`,
  title: `Phase ${String(index)}`,
  goal: "one declared phase",
  criteria: ["AC-01"],
  paths: [],
  steps: [],
  verify: [],
  dependsOn: [],
  handover: { required: false, nextInputs: [] },
});

const decision = (record: string | undefined): ContractDecisionTaken => ({
  id: "DEC-01",
  question: "q",
  choice: "c",
  why: "w",
  consequences: [],
  status: "accepted",
  ...(record === undefined ? {} : { record }),
});

const documentOf = (input: {
  readonly phases: number;
  readonly flags?: readonly string[];
  readonly decisions?: readonly ContractDecisionTaken[];
}): ContractDocument => ({
  schemaVersion: "change.contract.v1",
  changeRef: "GH-437",
  revision: 1,
  generatedBy: "test",
  title: "A shape fixture",
  kind: "feature",
  goal: {
    statement: "The shape follows the phases, the flags and the decisions.",
    docs: "none",
    scope: { in: [], interfaces: [] },
    nonGoals: [],
  },
  criteria: [{ id: "AC-01", type: "example", statement: "the shape reads" }],
  facts: [],
  decisions: { taken: input.decisions ?? [], openQuestions: [] },
  proofs: { obligations: [], tests: [] },
  work: {
    phases: Array.from({ length: input.phases }, (_, index) => phase(index + 1)),
  },
  flags: { active: input.flags ?? [], removed: [], risks: [] },
});

const complete = (state: string) => ({ phaseId: state, operation: "complete" as const });

describe("TC-01 the shape derivation", () => {
  test("three phases read phased; two phases below three read light", () => {
    expect(deriveWorkflowShape(documentOf({ phases: 3 }))).toBe("phased");
    expect(deriveWorkflowShape(documentOf({ phases: 2 }))).toBe("light");
  });

  test("one flag below three phases reads flagged, and phases still lead", () => {
    expect(deriveWorkflowShape(documentOf({ phases: 1, flags: ["security"] }))).toBe("flagged");
    expect(deriveWorkflowShape(documentOf({ phases: 2, flags: ["security"] }))).toBe("flagged");
    expect(deriveWorkflowShape(documentOf({ phases: 3, flags: ["security"] }))).toBe("phased");
  });

  test("a decision whose stored entry carries a record reads phased", () => {
    expect(deriveWorkflowShape(documentOf({ phases: 1, decisions: [decision("ADR-0007")] }))).toBe(
      "phased",
    );
    expect(deriveWorkflowShape(documentOf({ phases: 1, decisions: [decision(undefined)] }))).toBe(
      "light",
    );
    expect(deriveWorkflowShape(documentOf({ phases: 1, decisions: [decision("")] }))).toBe("light");
  });

  test("the state order stays data: light omits pre_code_read, flagged and phased include it", () => {
    expect(WORKFLOW_SHAPE_STATES.light as readonly string[]).not.toContain("pre_code_read");
    expect(WORKFLOW_SHAPE_STATES.flagged as readonly string[]).toContain("pre_code_read");
    expect(WORKFLOW_SHAPE_STATES.phased as readonly string[]).toContain("pre_code_read");
    expect([...WORKFLOW_SHAPE_STATES.flagged]).toEqual([...WORKFLOW_STATES]);
    expect([...WORKFLOW_SHAPE_STATES.phased]).toEqual([...WORKFLOW_STATES]);
    expect([...WORKFLOW_SHAPE_STATES.light]).toEqual(
      WORKFLOW_STATES.filter((state) => state !== "pre_code_read"),
    );
  });
});

describe("TC-01 the fold follows the shape's order", () => {
  const beforePreCodeRead = [
    complete("intake"),
    complete("contract"),
    complete("preflight"),
  ] as const;

  test("a light change runs no pre_code_read", () => {
    expect(foldWorkflowState("light", [...beforePreCodeRead]).state).toBe("delivery");
  });

  test("flagged and phased stop at pre_code_read", () => {
    const shapes: readonly WorkflowShape[] = ["flagged", "phased"];
    for (const shape of shapes) {
      expect(foldWorkflowState(shape, [...beforePreCodeRead]).state).toBe("pre_code_read");
    }
  });

  test("a decision that needs a record moves a one-phase change to pre_code_read", () => {
    const document = documentOf({ phases: 1, decisions: [decision("ADR-0007")] });
    const shape = deriveWorkflowShape(document);
    expect(shape).toBe("phased");
    expect(foldWorkflowState(shape, [...beforePreCodeRead]).state).toBe("pre_code_read");
  });
});
