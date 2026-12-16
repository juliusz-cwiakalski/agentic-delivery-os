/**
 * AC-07 (GH-438) — the definition of done reads recorded obligation proof
 * statuses, evidence availability, waivers and the base leg.
 */
import { describe, expect, test } from "bun:test";
import { parseDocument } from "yaml";
import type { ContractDocument, ContractYamlPort } from "../../packages/core/src/contracts/index";
import {
  definitionOfDoneOf,
  type DefinitionOfDoneObligation,
} from "../../packages/core/src/domain/change-brief";
import { parseContractDocument } from "../../packages/core/src/domain/contract-document";
import { workflowCriteriaProvedOf } from "../../packages/core/src/domain/workflow-state";

const port: ContractYamlPort = {
  parse: (text) => {
    const document = parseDocument(text, {
      schema: "core",
      uniqueKeys: true,
      prettyErrors: false,
    });
    if (document.errors.length > 0) return { ok: false, reason: "parse" };
    return { ok: true, value: document.toJS() };
  },
};

const CONTRACT = `schemaVersion: "change.contract.v1"
changeRef: "GH-999"
revision: 2
generatedBy: "contract set@0.1.0"
title: "Obligation proof fixture"
kind: "feature"
goal:
  statement: "The fixture carries one proof obligation."
  docs: none
  scope: { in: ["One fixture."], interfaces: [] }
  nonGoals: []
criteria:
  - { id: "AC-01", type: "property", statement: "The fixture proves itself." }
facts: []
decisions: { taken: [], openQuestions: [] }
proofs:
  obligations:
    - {
        id: "PROOF-01",
        criterion: "AC-01",
        establishes: "the probe passes",
        observable: "the probe test result",
        predicate: "it exits zero",
        method: "test",
        notProven: "an unrun probe",
        test: "TC-01",
        expectedOnBase: "red",
        requiredForMerge: true,
      }
  tests:
    - { id: "TC-01", path: "tests/behaviour/probe.test.ts", case: "the probe passes" }
work:
  phases:
    - id: "PH-01"
      title: "Prove the fixture"
      goal: "One phase."
      criteria: ["AC-01"]
      paths: ["tests/fixtures/contract/valid/minimal.yaml"]
      steps:
        - { id: "PH-01-S01", action: "First step.", verify: [{ gate: "pnpm check" }] }
      verify: [{ gate: "pnpm check" }]
      dependsOn: []
      handover: { required: false, nextInputs: [] }
flags: { active: [], removed: [], risks: [] }
`;

const documentOf = (): ContractDocument => {
  const parsed = parseContractDocument(CONTRACT, port, { milestone: { required: false } });
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.failures));
  return parsed.document;
};

const NOW_MS = Date.parse("2026-12-15T12:00:00.000Z");

const passing = (
  overrides: Partial<DefinitionOfDoneObligation> = {},
): DefinitionOfDoneObligation => ({
  id: "PROOF-01",
  criterion: "AC-01",
  requiredForMerge: true,
  expectedOnBase: "red",
  status: "PASS",
  fresh: true,
  staleReasons: [],
  evidence: "ev-0123456789abcdef",
  evidenceAvailable: true,
  baseLeg: { attempted: true, status: "FAIL", stale: false, reason: "expected red on base" },
  ...overrides,
});

describe("definitionOfDoneOf obligation proof readings (GH-438 AC-07)", () => {
  test("a fresh PASS with an available body and an attempted base leg proves the criterion", () => {
    const dod = definitionOfDoneOf([], { obligations: [passing()], nowMs: NOW_MS });
    expect(dod.criteriaProved).toBe(true);
    expect(dod.unprovenObligations).toEqual([]);
    expect(dod.met).toBe(true);
    expect(dod.obligations?.[0]).toMatchObject({
      id: "PROOF-01",
      proven: true,
      status: "PASS",
      evidence: "ev-0123456789abcdef",
      baseLeg: { attempted: true, status: "FAIL" },
    });
  });

  test("every non-PASS status leaves criteriaProved false with the obligation id and reason", () => {
    for (const status of ["FAIL", "ERROR", "SKIPPED", "UNATTEMPTED"]) {
      const dod = definitionOfDoneOf([], {
        obligations: [passing({ status, reason: `recorded ${status.toLowerCase()}` })],
        nowMs: NOW_MS,
      });
      expect(dod.criteriaProved).toBe(false);
      expect(dod.met).toBe(false);
      expect(dod.unprovenObligations).toEqual(["PROOF-01"]);
      const view = dod.obligations?.[0];
      expect(view?.proven).toBe(false);
      expect(view?.reason?.toLowerCase()).toContain(status.toLowerCase());
    }
  });

  test("a non-PASS candidate status still discloses a stale or unattempted base leg", () => {
    const staleBase = definitionOfDoneOf([], {
      obligations: [
        passing({
          status: "UNATTEMPTED",
          fresh: false,
          baseLeg: {
            attempted: true,
            status: "STALE",
            stale: true,
            reason: "the merge base moved",
          },
        }),
      ],
      nowMs: NOW_MS,
    });
    expect(staleBase.criteriaProved).toBe(false);
    const staleView = staleBase.obligations?.[0];
    expect(staleView?.reason?.toLowerCase()).toContain("unattempted");
    expect(staleView?.reason?.toLowerCase()).toContain("base leg stale");
    expect(staleView?.reason).toContain("the merge base moved");

    const missingBase = definitionOfDoneOf([], {
      obligations: [
        passing({
          status: "FAIL",
          baseLeg: {
            attempted: false,
            status: "UNATTEMPTED",
            reason: "the merge-base could not be resolved",
          },
        }),
      ],
      nowMs: NOW_MS,
    });
    expect(missingBase.criteriaProved).toBe(false);
    expect(missingBase.obligations?.[0]?.reason?.toLowerCase()).toContain("base leg unattempted");
  });

  test("a missing evidence body leaves the criterion unproven and names the absence", () => {
    const dod = definitionOfDoneOf([], {
      obligations: [
        passing({
          evidenceAvailable: false,
          evidenceReason: "the evidence body is missing",
        }),
      ],
      nowMs: NOW_MS,
    });
    expect(dod.criteriaProved).toBe(false);
    expect(dod.obligations?.[0]?.proven).toBe(false);
    expect(dod.obligations?.[0]?.reason?.toLowerCase()).toMatch(/missing|absent/u);
  });

  test("a stale candidate or tree leaves the criterion unproven and names staleness", () => {
    const dod = definitionOfDoneOf([], {
      obligations: [
        passing({
          fresh: false,
          staleReasons: ["the candidate changed", "the tree changed"],
        }),
      ],
      nowMs: NOW_MS,
    });
    expect(dod.criteriaProved).toBe(false);
    expect(dod.obligations?.[0]?.status).toBe("STALE");
    expect(dod.obligations?.[0]?.reason?.toLowerCase()).toContain("stale");
    expect(dod.obligations?.[0]?.reason?.toLowerCase()).toContain("candidate");
  });

  test("an unattempted base leg leaves the criterion unproven and shows its reason", () => {
    const dod = definitionOfDoneOf([], {
      obligations: [
        passing({
          baseLeg: {
            attempted: false,
            status: "UNATTEMPTED",
            reason: "the merge-base could not be resolved",
          },
        }),
      ],
      nowMs: NOW_MS,
    });
    expect(dod.criteriaProved).toBe(false);
    const view = dod.obligations?.[0];
    expect(view?.proven).toBe(false);
    expect(view?.baseLeg).toMatchObject({
      attempted: false,
      status: "UNATTEMPTED",
      reason: "the merge-base could not be resolved",
    });
    expect(view?.reason?.toLowerCase()).toMatch(/unattempted|base/u);
  });

  test("an authorized unexpired WAIVED exception proves the criterion and an expired one does not", () => {
    const open = definitionOfDoneOf([], {
      obligations: [
        passing({
          status: "WAIVED",
          waiver: {
            reason: "accepted by the owner",
            expiresAt: "2026-12-31",
            approvedBy: "owner",
          },
        }),
      ],
      nowMs: NOW_MS,
    });
    expect(open.criteriaProved).toBe(true);
    expect(open.obligations?.[0]?.proven).toBe(true);

    const expired = definitionOfDoneOf([], {
      obligations: [
        passing({
          status: "WAIVED",
          waiver: {
            reason: "accepted by the owner",
            expiresAt: "2026-12-01",
            approvedBy: "owner",
          },
        }),
      ],
      nowMs: NOW_MS,
    });
    expect(expired.criteriaProved).toBe(false);
    expect(expired.obligations?.[0]?.reason?.toLowerCase()).toContain("expired");
  });

  test("an unauthorized or incomplete waiver never proves the criterion", () => {
    const dod = definitionOfDoneOf([], {
      obligations: [
        passing({
          status: "WAIVED",
          waiver: { reason: "self granted", expiresAt: "2026-12-31", approvedBy: "coder" },
        }),
      ],
      nowMs: NOW_MS,
    });
    expect(dod.criteriaProved).toBe(false);
    expect(dod.obligations?.[0]?.reason?.toLowerCase()).toContain("authorized");
  });
});

describe("workflowCriteriaProvedOf reads proof statuses for the dod guard (GH-438 AC-07)", () => {
  const document = documentOf();

  test("marks criteriaProved only for a fresh PASS or an authorized open waiver", () => {
    const proved = workflowCriteriaProvedOf({
      document,
      obligations: [passing()],
      nowMs: NOW_MS,
    });
    expect(proved.criteriaProved).toBe(true);
    expect(proved.unprovenObligations).toEqual([]);

    const waived = workflowCriteriaProvedOf({
      document,
      obligations: [
        passing({
          status: "WAIVED",
          waiver: { reason: "owner accepted", expiresAt: "2026-12-31", approvedBy: "owner" },
        }),
      ],
      nowMs: NOW_MS,
    });
    expect(waived.criteriaProved).toBe(true);
  });

  test("names every unproven obligation and the unattempted base leg in the guard reason", () => {
    const observation = workflowCriteriaProvedOf({
      document,
      obligations: [
        passing({
          status: "SKIPPED",
          reason: "zero tests executed",
          baseLeg: {
            attempted: false,
            status: "UNATTEMPTED",
            reason: "the merge-base could not be resolved",
          },
        }),
      ],
      nowMs: NOW_MS,
    });
    expect(observation.criteriaProved).toBe(false);
    expect(observation.unprovenObligations).toEqual(["PROOF-01"]);
    expect(observation.reason).toContain("PROOF-01");
    expect(observation.reason.toLowerCase()).toContain("skipped");
    expect(observation.reason.toLowerCase()).toMatch(/unattempted|base/u);
  });
});
