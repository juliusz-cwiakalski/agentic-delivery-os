/**
 * TC-11 (GH-436, AC-11) — the PH-06 bundle carries the PH-05 handover only.
 *
 * A confirmed handover for PH-05 is served to the PH-06 bundle: the `handover`
 * section is present and not missing, it carries the four confirmed fields and
 * the tool-only evidence, and `handover.PH-05` resolves the entry by its phase.
 * No transcript and no step history of PH-05 travel with it.
 */
import { describe, expect, test } from "bun:test";
import { parseDocument } from "yaml";
import type {
  ContractDocument,
  ContractYamlPort,
  HandoverEntry,
} from "../../packages/core/src/contracts/index";
import { parseContractDocument } from "../../packages/core/src/domain/contract-document";
import {
  buildContextBundle,
  contextSectionValues,
  readContextSection,
} from "../../packages/core/src/domain/context-bundle";
import { previousPhaseOf } from "../../packages/core/src/domain/handover-draft";

const port: ContractYamlPort = {
  parse: (text) => {
    const document = parseDocument(text, { schema: "core", uniqueKeys: true, prettyErrors: false });
    if (document.errors.length > 0) return { ok: false, reason: "parse" };
    return { ok: true, value: document.toJS() };
  },
};

const CONTRACT = `schemaVersion: "change.contract.v1"
changeRef: "GH-999"
revision: 3
generatedBy: "contract set@0.1.0"
title: "Fixture contract"
kind: "feature"
goal:
  statement: "The fixture is a valid stored contract."
  docs: none
  scope: { in: ["One fixture."], interfaces: [] }
  nonGoals: []
criteria:
  - { id: "AC-01", type: "property", statement: "The fixture parses." }
facts: []
decisions: { taken: [], openQuestions: [] }
proofs: { obligations: [], tests: [] }
work:
  phases:
    - id: "PH-05"
      title: "Compose the handover"
      goal: "One phase."
      criteria: ["AC-01"]
      paths: ["tests/fixtures/contract/valid/minimal.yaml"]
      steps:
        - { id: "PH-05-S01", action: "Draft it.", verify: [{ gate: "pnpm check" }] }
      verify: [{ gate: "pnpm check" }]
      dependsOn: []
      handover: { required: false, nextInputs: [] }
    - id: "PH-06"
      title: "Consume the handover"
      goal: "The next phase."
      criteria: ["AC-01"]
      paths: ["tests/fixtures/contract/valid/minimal.yaml"]
      steps:
        - { id: "PH-06-S01", action: "Consume it.", verify: [{ gate: "pnpm check" }] }
      verify: [{ gate: "pnpm check" }]
      dependsOn: ["PH-05"]
      handover: { required: false, nextInputs: [] }
flags: { active: [], removed: [], risks: [] }
`;

const documentOf = (): ContractDocument => {
  const parsed = parseContractDocument(CONTRACT, port, { milestone: { required: false } });
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.failures));
  return parsed.document;
};

const ENTRY: HandoverEntry = {
  phase: "PH-05",
  done: ["PH-05-S01: Draft it."],
  deviations: ["the contract revision moved once"],
  openRisks: ["the handover store is new"],
  nextInputs: ["the finding records the reviewer bundle reads"],
  evidence: [
    {
      kind: "run",
      digest: "c".repeat(64),
      bytes: 32,
      runId: "step-write",
      summary: "1 step event(s) recorded in PH-05",
    },
  ],
};

describe("TC-11 the PH-06 bundle carries the PH-05 handover only", () => {
  test("the previous phase is resolved from the declared order", () => {
    const document = documentOf();
    expect(previousPhaseOf(document, "PH-06")).toBe("PH-05");
    expect(previousPhaseOf(document, "PH-05")).toBeUndefined();
  });

  test("the PH-06 bundle serves the PH-05 handover and names no missing handover", () => {
    const document = documentOf();
    const bundle = buildContextBundle({
      document,
      role: "coder",
      state: "delivery",
      phase: "PH-06",
      flags: [],
      handover: ENTRY,
    });
    expect(bundle.sections).toContain("handover");
    expect(bundle.missing.map((item) => item.section)).not.toContain("handover");
  });

  test("handover.PH-05 resolves the PH-05 entry and carries no transcript", () => {
    const document = documentOf();
    const values = contextSectionValues({
      document,
      role: "coder",
      state: "delivery",
      phase: "PH-06",
      handover: ENTRY,
    });
    const read = readContextSection(values, "handover.PH-05");
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.value).toEqual(ENTRY);
    const serialized = JSON.stringify(read.value);
    expect(serialized).not.toContain("step.done");
    expect(serialized).not.toContain("transcript");
    expect(serialized).not.toContain("events.jsonl");
    expect(Object.keys(read.value as Record<string, unknown>).sort()).toEqual(
      ["deviations", "done", "evidence", "nextInputs", "openRisks", "phase"].sort(),
    );
  });

  test("a bundle without a committed handover names it missing", () => {
    const document = documentOf();
    const bundle = buildContextBundle({
      document,
      role: "coder",
      state: "delivery",
      phase: "PH-06",
      flags: [],
    });
    expect(bundle.missing.map((item) => item.section)).toContain("handover");
  });
});
