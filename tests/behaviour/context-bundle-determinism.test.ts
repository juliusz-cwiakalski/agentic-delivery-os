/**
 * TC-04 (AC-04, PROOF-04): for one change ref, contract revision, role, state and
 * phase, two bundle builds are byte-identical and carry the same bundle hash.
 */
import { describe, expect, test } from "bun:test";
import type { ContractDocument, ContractWorkPhase } from "../../packages/core/src/contracts/index";
import { buildContextBundle } from "../../packages/core/src/domain/context-bundle";

const phase: ContractWorkPhase = {
  id: "PH-02",
  title: "Build the bundle",
  goal: "serve the bundle",
  criteria: ["AC-01", "AC-04"],
  paths: [],
  steps: [],
  verify: [],
  dependsOn: [],
  handsOver: { required: false, nextInputs: [] },
};

const document: ContractDocument = {
  schemaVersion: "change.contract.v1",
  changeRef: "GH-436",
  revision: 11,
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
    { id: "AC-04", type: "property", statement: "two builds are equal" },
  ],
  facts: [],
  decisions: { taken: [], openQuestions: [] },
  proofs: { obligations: [], tests: [] },
  work: { phases: [phase], commands: [] },
  flags: { active: [], removed: [], risks: [] },
};

describe("TC-04 a bundle is deterministic", () => {
  test("two builds from the same five inputs are byte-identical with the same hash", () => {
    const input = {
      document,
      role: "coder" as const,
      state: "delivery",
      phase: "PH-02",
      flags: [] as const,
      ticket: { title: "GH-436", body: "read by bundle" },
    };
    const first = buildContextBundle(input);
    const second = buildContextBundle(input);
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
    expect(second.header.bundle).toBe(first.header.bundle);
    expect(first.header.bundle).toMatch(/^sha256:[0-9a-f]{64}$/u);
  });

  test("a different revision produces a different hash", () => {
    const first = buildContextBundle({
      document,
      role: "coder",
      state: "delivery",
      phase: "PH-02",
      flags: [],
    });
    const second = buildContextBundle({
      document: { ...document, revision: document.revision + 1 },
      role: "coder",
      state: "delivery",
      phase: "PH-02",
      flags: [],
    });
    expect(second.header.bundle).not.toBe(first.header.bundle);
  });
});
