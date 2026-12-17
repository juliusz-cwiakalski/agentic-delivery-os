/**
 * AC-13 (GH-438, #93) — quality gates consume test-execution evidence counts
 * and refuse green when nothing or less than selected executed, evidence is
 * missing or stale, or a required obligation is not PASS.
 */
import { describe, expect, test } from "bun:test";
import type { VerifyGatesQualityObligationEvidence } from "../../packages/core/src/contracts/index";
import { parseObligationCounts } from "../../packages/core/src/domain/obligation-run";
import { evaluateQualityGateEvidence } from "../../packages/core/src/domain/verify-gates";

const obligation = (
  overrides: Partial<VerifyGatesQualityObligationEvidence> = {},
): VerifyGatesQualityObligationEvidence => ({
  proofId: "PROOF-01",
  criterion: "AC-01",
  requiredForMerge: true,
  status: "PASS",
  fresh: true,
  staleReasons: [],
  evidence: "ev-0123456789abcdef",
  evidenceAvailable: true,
  ...overrides,
});

const countsOf = (text: string) => {
  const counts = parseObligationCounts(text);
  if (counts === undefined) throw new Error("the fixture output must carry counts");
  return counts;
};

describe("evaluateQualityGateEvidence (GH-438 AC-13)", () => {
  test("green with executed tests, fresh PASS evidence and a cited reference", () => {
    const evaluation = evaluateQualityGateEvidence({
      status: 0,
      timedOut: false,
      counts: countsOf("2 pass\n0 fail\n\nRan 2 tests across 1 file.\n"),
      obligations: [obligation()],
    });
    expect(evaluation.verdict).toBe("pass");
    expect(evaluation.reason.toLowerCase()).toContain("evidence");
    expect(evaluation.reason).toContain("ev-0123456789abcdef");
    expect(evaluation.references).toEqual(["PROOF-01=ev-0123456789abcdef"]);
    expect(evaluation.obligations[0]?.ok).toBe(true);
  });

  test("refuses green on zero executed tests and cites zero/evidence", () => {
    const evaluation = evaluateQualityGateEvidence({
      status: 0,
      timedOut: false,
      counts: countsOf("0 pass\n0 fail\n\nRan 0 tests across 1 file.\n"),
      obligations: [obligation()],
    });
    expect(evaluation.verdict).toBe("fail");
    const text = evaluation.reason.toLowerCase();
    expect(text).toMatch(/zero|executed/u);
    expect(text).toContain("evidence");
  });

  test("refuses green when more tests were selected than executed", () => {
    const evaluation = evaluateQualityGateEvidence({
      status: 0,
      timedOut: false,
      counts: countsOf("4 pass\n1 skip\n0 fail\n\nRan 5 tests across 1 file.\n"),
      obligations: [obligation()],
    });
    expect(evaluation.verdict).toBe("fail");
    const text = evaluation.reason.toLowerCase();
    expect(text).toContain("selected 5");
    expect(text).toContain("executed 4");
    expect(text).toContain("skipped 1");
    expect(text).toContain("evidence");
  });

  test("refuses green when the evidence body is missing, citing the proof id", () => {
    const evaluation = evaluateQualityGateEvidence({
      status: 0,
      timedOut: false,
      counts: countsOf("2 pass\n0 fail\n\nRan 2 tests across 1 file.\n"),
      obligations: [
        obligation({
          evidenceAvailable: false,
          evidenceReason: "the evidence body is missing or absent",
        }),
      ],
    });
    expect(evaluation.verdict).toBe("fail");
    const text = evaluation.reason.toLowerCase();
    expect(text).toContain("proof-01");
    expect(text).toMatch(/missing|absent|body/u);
    expect(text).toContain("evidence");
  });

  test("refuses green when the evidence is stale, citing the proof id", () => {
    const evaluation = evaluateQualityGateEvidence({
      status: 0,
      timedOut: false,
      counts: countsOf("2 pass\n0 fail\n\nRan 2 tests across 1 file.\n"),
      obligations: [
        obligation({
          fresh: false,
          staleReasons: ["the candidate changed", "the tree changed"],
        }),
      ],
    });
    expect(evaluation.verdict).toBe("fail");
    const text = evaluation.reason.toLowerCase();
    expect(text).toContain("proof-01");
    expect(text).toContain("stale");
    expect(text).toContain("evidence");
  });

  test("refuses green when a required obligation is not PASS", () => {
    const evaluation = evaluateQualityGateEvidence({
      status: 0,
      timedOut: false,
      counts: countsOf("2 pass\n0 fail\n\nRan 2 tests across 1 file.\n"),
      obligations: [obligation({ status: "FAIL" })],
    });
    expect(evaluation.verdict).toBe("fail");
    const text = evaluation.reason.toLowerCase();
    expect(text).toContain("proof-01");
    expect(text).toContain("fail");
    expect(text).toContain("evidence");
  });

  test("refuses green when the aggregate command failed or timed out", () => {
    const failed = evaluateQualityGateEvidence({
      status: 1,
      timedOut: false,
      counts: countsOf("2 pass\n0 fail\n\nRan 2 tests across 1 file.\n"),
      obligations: [obligation()],
    });
    expect(failed.verdict).toBe("fail");
    expect(failed.reason.toLowerCase()).toContain("failed");

    const timedOut = evaluateQualityGateEvidence({
      status: 0,
      timedOut: true,
      counts: countsOf("2 pass\n0 fail\n\nRan 2 tests across 1 file.\n"),
      obligations: [obligation()],
    });
    expect(timedOut.verdict).toBe("fail");
    expect(timedOut.reason.toLowerCase()).toContain("timed out");
  });
});
