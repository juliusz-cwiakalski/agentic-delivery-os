/**
 * TC-01 (AC-01, PROOF-01): a role's bundle carries its mandatory sections in the
 * declared order, the missing list, the contract revision and the bundle hash.
 */
import { describe, expect, test } from "bun:test";
import {
  CONTEXT_BUNDLE_MANDATORY_SECTIONS,
  CONTEXT_BUNDLE_SCHEMA_ID,
  CONTEXT_BUNDLE_SECTION_ORDER,
  type ContractDocument,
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

export const makeDocument = (overrides: Partial<ContractDocument> = {}): ContractDocument => ({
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
  criteria: [
    { id: "AC-01", type: "example", statement: "the bundle is served" },
    { id: "AC-02", type: "example", statement: "the section is fetched" },
  ],
  facts: [
    {
      id: "VFACT-01",
      statement: "the contract exists",
      check: { kind: "read", target: "x", observed: "yes" },
    },
  ],
  decisions: {
    taken: [
      {
        id: "DEC-01",
        question: "q",
        choice: "c",
        why: "w",
        consequences: [],
        status: "accepted",
      },
    ],
    openQuestions: [],
  },
  proofs: {
    obligations: [
      {
        id: "PROOF-01",
        criterion: "AC-01",
        establishes: "e",
        observable: "o",
        predicate: "p",
        method: "test",
        notProven: "n",
        test: "TC-01",
        expectedOnBase: "red",
        requiredForMerge: true,
      },
    ],
    tests: [{ id: "TC-01", path: "tests/x.test.ts", case: "c" }],
  },
  work: { phases: [phase], commands: [] },
  flags: { active: [], removed: [], risks: [] },
  ...overrides,
});

describe("TC-01 the bundle envelope", () => {
  test("serves every mandatory section in order with the missing list", () => {
    const bundle = buildContextBundle({
      document: makeDocument(),
      role: "coder",
      state: "delivery",
      phase: "PH-02",
      ticket: { title: "GH-436", body: "read by bundle" },
      handover: { phase: "PH-01", summary: "done" },
      flags: [],
    });
    const expected = CONTEXT_BUNDLE_SECTION_ORDER.filter((section) =>
      (CONTEXT_BUNDLE_MANDATORY_SECTIONS.coder as readonly string[]).includes(section),
    );
    expect(bundle.schemaVersion).toBe(CONTEXT_BUNDLE_SCHEMA_ID);
    expect(bundle.sections).toEqual(expected);
    expect(bundle.missing).toEqual([]);
    expect(bundle.header).toMatchObject({
      role: "coder",
      phase: "PH-02",
      state: "delivery",
      revision: 7,
      shape: "light",
    });
    expect(bundle.header.bundle).toMatch(/^sha256:[0-9a-f]{64}$/u);
    expect(bundle.measures.bytes).toBeGreaterThan(0);
    expect(bundle.measures.lines).toBeGreaterThan(0);
  });

  test("a section the builder cannot produce is named in the missing list", () => {
    const bundle = buildContextBundle({
      document: makeDocument(),
      role: "coder",
      state: "delivery",
      phase: "PH-02",
      flags: [],
    });
    expect(bundle.missing.map((entry) => entry.section).sort()).toEqual(["handover", "ticket"]);
  });

  test("the header shape follows the contract's own derivation", () => {
    const phaseAt = (index: number): ContractWorkPhase => ({
      ...phase,
      id: `PH-0${String(index)}`,
    });
    const bundleFor = (document: ContractDocument) =>
      buildContextBundle({ document, role: "coder", state: "delivery" });
    const onePhase = bundleFor(makeDocument());
    expect(onePhase.header.shape).toBe("light");

    const twoPhases = bundleFor({
      ...makeDocument(),
      work: { phases: [phaseAt(1), phaseAt(2)], commands: [] },
    });
    // Two phases stay below the phased threshold; only three or more phase it.
    expect(twoPhases.header.shape).toBe("light");

    const threePhases = bundleFor({
      ...makeDocument(),
      work: { phases: [phaseAt(1), phaseAt(2), phaseAt(3)], commands: [] },
    });
    expect(threePhases.header.shape).toBe("phased");

    const flagged = bundleFor({
      ...makeDocument(),
      flags: { active: ["security"], removed: [], risks: [] },
    });
    expect(flagged.header.shape).toBe("flagged");

    const decided = bundleFor({
      ...makeDocument(),
      decisions: {
        taken: [
          {
            id: "DEC-01",
            question: "q",
            choice: "c",
            why: "w",
            consequences: [],
            status: "accepted",
            record: "ADR-0007",
          },
        ],
        openQuestions: [],
      },
    });
    // A decision that needed a record reads phased, so the ordering holds.
    expect(decided.header.shape).toBe("phased");
  });
});
