/**
 * AC-13 (GH-438, #93) — quality gates consume test-execution evidence counts
 * and refuse green when nothing or less than selected executed, evidence is
 * missing or stale, or a required obligation is not PASS.
 */
import { describe, expect, test } from "bun:test";
import type { VerifyGatesQualityObligationEvidence } from "../../packages/core/src/contracts/index";
import { parseObligationCounts } from "../../packages/core/src/domain/obligation-run";
import {
  evaluateQualityGateEvidence,
  parseQualityGatesRunDurations,
  resolveQualityGatesBoundMs,
  serializeQualityGatesRunRecord,
} from "../../packages/core/src/domain/verify-gates";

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

describe("GH-614 quality-gates bound resolution and run-record parsing", () => {
  test("a configured positive integer wins as origin configured up to the timer ceiling", () => {
    expect(
      resolveQualityGatesBoundMs({ configured: 4_200_000, recordedDurationsMs: [2_000_000] }),
    ).toEqual({ ok: true, boundMs: 4_200_000, origin: "configured" });
    expect(resolveQualityGatesBoundMs({ configured: 2_147_483_647 })).toEqual({
      ok: true,
      boundMs: 2_147_483_647,
      origin: "configured",
    });
  });

  test("an absent configured value with completed durations resolves the 2.5x median of the last five", () => {
    const durations = [
      1_000_000, 2_000_000, 3_000_000, 4_000_000, 5_000_000, 8_000_000, 10_000_000,
    ];
    // Last five: 3, 4, 5, 8, 10 (millions); median 5M * 2.5 = 12.5M.
    expect(resolveQualityGatesBoundMs({ recordedDurationsMs: durations })).toEqual({
      ok: true,
      boundMs: 12_500_000,
      origin: "adaptive",
    });
    expect(resolveQualityGatesBoundMs({ recordedDurationsMs: [2_000_000, 3_000_000] })).toEqual({
      ok: true,
      boundMs: 6_250_000,
      origin: "adaptive",
    });
  });

  test("an absent configured value with no completed durations uses the floor and origin default", () => {
    expect(resolveQualityGatesBoundMs({ recordedDurationsMs: [] })).toEqual({
      ok: true,
      boundMs: 3_600_000,
      origin: "default",
    });
    expect(resolveQualityGatesBoundMs({ recordedDurationsMs: [1_000_000] })).toEqual({
      ok: true,
      boundMs: 3_600_000,
      origin: "adaptive",
    });
    expect(resolveQualityGatesBoundMs({ recordedDurationsMs: [1_000_000_000] })).toEqual({
      ok: true,
      boundMs: 2_147_483_647,
      origin: "adaptive",
    });
  });

  test("invalid configured values are refused config.value.invalid naming the key", () => {
    for (const configured of [
      0,
      -1,
      1.5,
      2_147_483_648,
      10_000_000_000,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      "5000",
      null,
    ]) {
      const resolved = resolveQualityGatesBoundMs({ configured });
      expect(resolved.ok).toBe(false);
      if (resolved.ok) continue;
      expect(resolved.code).toBe("config.value.invalid");
      expect(resolved.detail).toContain("verify.quality-gates-bound-ms");
    }
  });

  test("the parser reads only green verdict-pass non-timed-out run records and skips malformed, failed, legacy and torn lines", () => {
    const lines = [
      serializeQualityGatesRunRecord({
        changeRef: "GH-614",
        elapsedMs: 1_000_000,
        timedOut: false,
        verdict: "pass",
      }),
      serializeQualityGatesRunRecord({
        changeRef: "GH-614",
        elapsedMs: 2_000_000,
        timedOut: true,
        verdict: "fail",
      }),
      "{malformed",
      JSON.stringify({
        schemaId: "other.schema",
        changeRef: "GH-614",
        elapsedMs: 9,
        timedOut: false,
        verdict: "pass",
      }),
      JSON.stringify({
        schemaId: "delivery.quality-gates.run.v1",
        changeRef: "GH-614",
        elapsedMs: 9_000_000,
        timedOut: false,
      }),
      serializeQualityGatesRunRecord({
        changeRef: "GH-614",
        elapsedMs: 2_100_000,
        timedOut: false,
        verdict: "fail",
      }),
      serializeQualityGatesRunRecord({
        changeRef: "GH-614",
        elapsedMs: 3_000_000,
        timedOut: false,
        verdict: "pass",
      }),
      serializeQualityGatesRunRecord({
        changeRef: "GH-614",
        elapsedMs: 4_000_000,
        timedOut: false,
        verdict: "pass",
      }),
      serializeQualityGatesRunRecord({
        changeRef: "GH-614",
        elapsedMs: 5_000_000,
        timedOut: false,
        verdict: "pass",
      }),
      serializeQualityGatesRunRecord({
        changeRef: "GH-614",
        elapsedMs: 6_000_000,
        timedOut: false,
        verdict: "pass",
      }),
      serializeQualityGatesRunRecord({
        changeRef: "GH-614",
        elapsedMs: 7_000_000,
        timedOut: false,
        verdict: "pass",
      }),
      '{"schemaId":"delivery.quality-gates.run.v1","changeRef":"GH-614","elapsedMs":',
    ];
    expect(parseQualityGatesRunDurations(lines.join("\n"))).toEqual([
      3_000_000, 4_000_000, 5_000_000, 6_000_000, 7_000_000,
    ]);
  });

  test("the serializer emits one compact single-line JSONL record with a trailing newline and verdict", () => {
    const line = serializeQualityGatesRunRecord({
      changeRef: "GH-614",
      elapsedMs: 1234,
      timedOut: false,
      verdict: "pass",
    });
    expect(line.endsWith("\n")).toBe(true);
    expect(line.trimEnd().includes("\n")).toBe(false);
    expect(JSON.parse(line)).toEqual({
      schemaId: "delivery.quality-gates.run.v1",
      changeRef: "GH-614",
      elapsedMs: 1234,
      timedOut: false,
      verdict: "pass",
    });
  });
});
