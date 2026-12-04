/**
 * TC-LINT-002 — the proof join raises coverage, obligation and phase-title
 * codes with the field and the identifier, and the schema refuses the four
 * required proof fields by name (AC-F4-2, AC-G1-3, AC-G1-7, DM-2).
 *
 * Pure domain: typed documents are built from the one parser, so a blank field
 * that the stored form could not carry is still exercised against the rule.
 */
import { describe, expect, test } from "bun:test";
import { joinProofs, parseContractValue } from "@delivery-os/core";
import type { ContractDocument } from "@delivery-os/core/contracts";
import { baseValue, documentOf } from "../fixtures/contract/lint/harness";

const document = (): ContractDocument => documentOf(baseValue());

const withObligation = (patch: Record<string, unknown>): ContractDocument => {
  const base = document();
  const obligation = base.proofs.obligations[0];
  if (obligation === undefined) throw new Error("the fixture declares no obligation");
  return {
    ...base,
    proofs: { ...base.proofs, obligations: [{ ...obligation, ...patch }] },
  };
};

const withoutKey = (key: string): unknown => {
  const value = baseValue();
  const proofs = value.proofs as {
    obligations: Record<string, unknown>[];
    tests: readonly unknown[];
  };
  const obligation = { ...proofs.obligations[0] };
  delete obligation[key];
  return { ...value, proofs: { ...proofs, obligations: [obligation] } };
};

describe("TC-LINT-002 the proof join raises coverage, obligation and phase-title codes with field and identifier", () => {
  test("the proof join raises coverage, obligation and phase-title codes with field and identifier", () => {
    // 1. A criterion with no obligation.
    const base = document();
    const unproven: ContractDocument = {
      ...base,
      proofs: { obligations: [], tests: base.proofs.tests },
    };
    const coverage = joinProofs(unproven);
    expect(
      coverage.some(
        (finding) =>
          finding.code === "change.coverage.missing" &&
          finding.field === "criteria[0]" &&
          finding.identifier === "AC-01",
      ),
    ).toBe(true);

    // 2. An obligation with no observable.
    const noObservable = joinProofs(withObligation({ observable: "" }));
    expect(noObservable).toContainEqual({
      code: "change.obligation.unpinned",
      field: "proofs.obligations[0].observable",
      identifier: "PROOF-01",
      detail: "the obligation PROOF-01 names no observable",
    });

    // 3. An obligation with no predicate.
    const noPredicate = joinProofs(withObligation({ predicate: "" }));
    expect(noPredicate).toContainEqual({
      code: "change.obligation.unpinned",
      field: "proofs.obligations[0].predicate",
      identifier: "PROOF-01",
      detail: "the obligation PROOF-01 names no predicate",
    });

    // 4. A phase titled as a noun phrase.
    const phase = base.work.phases[0];
    if (phase === undefined) throw new Error("the fixture declares no phase");
    const titled: ContractDocument = {
      ...base,
      work: { ...base.work, phases: [{ ...phase, title: "the contract work" }] },
    };
    const title = joinProofs(titled);
    expect(
      title.some(
        (finding) =>
          finding.code === "change.phase.title.invalid" &&
          finding.field === "work.phases[0].title" &&
          finding.identifier === "PH-01",
      ),
    ).toBe(true);
    // F-21: a capitalised noun phrase is not a verb phrase with an object.
    const nounPhrase: ContractDocument = {
      ...base,
      work: {
        ...base.work,
        phases: [{ ...phase, title: "Database migration and index cleanup" }],
      },
    };
    expect(
      joinProofs(nounPhrase).some(
        (finding) =>
          finding.code === "change.phase.title.invalid" && finding.field === "work.phases[0].title",
      ),
    ).toBe(true);

    // 5. A proof missing one of its four required fields is the schema's refusal.
    for (const key of ["establishes", "notProven", "expectedOnBase", "requiredForMerge"]) {
      const parsed = parseContractValue(withoutKey(key), { milestone: { required: false } });
      expect(parsed.ok).toBe(false);
      if (parsed.ok) continue;
      expect(
        parsed.failures.some(
          (failure) =>
            failure.code === "change.schema.invalid" &&
            failure.field === `proofs.obligations[0].${key}`,
        ),
      ).toBe(true);
    }

    // 6. The paired controls pass: a verb-phrase title and a fully pinned proof.
    expect(joinProofs(base)).toEqual([]);

    // 7. Every diagnostic carries both the field and the identifier.
    for (const finding of [...coverage, ...noObservable, ...noPredicate, ...title]) {
      expect(finding.field.length).toBeGreaterThan(0);
      expect(finding.identifier).toBeDefined();
    }
  });
});
