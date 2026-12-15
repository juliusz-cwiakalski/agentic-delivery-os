/**
 * AC-01 — the obligation guard refuses a missing or empty proof field or a
 * method without its matching slot, naming the field and the obligation
 * identifier, at parse, lint join and preflight.
 */
import { describe, expect, test } from "bun:test";
import { joinProofs, obligationGuardIssues, parseContractValue } from "@delivery-os/core";
import type { ContractDocument } from "@delivery-os/core/contracts";
import { baseValue, documentOf } from "../fixtures/contract/lint/harness";

const fullObligation = (): Record<string, unknown> => ({
  id: "PROOF-01",
  criterion: "AC-01",
  establishes: "the criterion holds",
  observable: "the test result",
  predicate: "it exits zero",
  method: "test",
  notProven: "an unrun probe",
  test: "TC-01",
  expectedOnBase: "red",
  requiredForMerge: true,
});

const documentOfValue = (obligation: Record<string, unknown>): ContractDocument => {
  const base = documentOf(baseValue());
  return {
    ...base,
    proofs: {
      ...base.proofs,
      obligations: [obligation as unknown as ContractDocument["proofs"]["obligations"][number]],
    },
  };
};

describe("AC-01 the obligation guard names the field and identifier", () => {
  const required = [
    "observable",
    "predicate",
    "method",
    "notProven",
    "expectedOnBase",
    "requiredForMerge",
  ] as const;

  test("a missing or empty required proof field is refused with field and identifier", () => {
    for (const field of required) {
      const absent = fullObligation();
      delete absent[field];
      const absentIssues = obligationGuardIssues(absent, "proofs.obligations[0]");
      expect(absentIssues.length, field).toBeGreaterThan(0);
      expect(absentIssues[0]?.field).toBe(`proofs.obligations[0].${field}`);
      expect(absentIssues[0]?.detail).toContain(field);
      expect(absentIssues[0]?.detail).toContain("PROOF-01");

      if (field === "requiredForMerge") continue;
      const empty = obligationGuardIssues(
        { ...fullObligation(), [field]: "" },
        "proofs.obligations[0]",
      );
      expect(empty.length, `${field} empty`).toBeGreaterThan(0);
      expect(empty[0]?.field).toBe(`proofs.obligations[0].${field}`);
      expect(empty[0]?.detail).toContain(field);
      expect(empty[0]?.detail).toContain("PROOF-01");
    }
  });

  test("a method test or command without its matching slot is refused", () => {
    const testMissing = fullObligation();
    delete testMissing.test;
    const testIssues = obligationGuardIssues(testMissing, "proofs.obligations[0]");
    expect(testIssues[0]?.field).toBe("proofs.obligations[0].test");
    expect(testIssues[0]?.detail).toContain("PROOF-01");

    const commandMissing = fullObligation();
    delete commandMissing.test;
    commandMissing.method = "command";
    const commandIssues = obligationGuardIssues(commandMissing, "proofs.obligations[0]");
    expect(commandIssues[0]?.field).toBe("proofs.obligations[0].command");
    expect(commandIssues[0]?.detail).toContain("PROOF-01");
  });

  test("parse, lint and preflight refuse a missing required proof field by name", () => {
    const unpinned = fullObligation();
    delete unpinned.requiredForMerge;
    const parsed = parseContractValue(
      { ...baseValue(), proofs: { obligations: [unpinned], tests: [] } },
      { milestone: { required: false } },
    );
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.failures[0]?.field).toBe("proofs.obligations[0].requiredForMerge");
      expect(parsed.failures[0]?.detail).toContain("PROOF-01");
    }
    const findings = joinProofs(documentOfValue(unpinned));
    expect(
      findings.some(
        (finding) =>
          finding.field === "proofs.obligations[0].requiredForMerge" &&
          finding.identifier === "PROOF-01" &&
          finding.detail.includes("requiredForMerge"),
      ),
    ).toBe(true);
  });

  test("a fully pinned obligation is accepted", () => {
    expect(obligationGuardIssues(fullObligation(), "proofs.obligations[0]")).toEqual([]);
    const parsed = parseContractValue(baseValue(), { milestone: { required: false } });
    expect(parsed.ok).toBe(true);
  });
});
