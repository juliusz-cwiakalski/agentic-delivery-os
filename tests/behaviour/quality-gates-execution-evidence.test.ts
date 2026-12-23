/**
 * AC-13 (GH-438, #93) — quality gates consume test-execution evidence counts
 * and refuse green when nothing or less than selected executed, evidence is
 * missing or stale, or a required obligation is not PASS.
 */
import { describe, expect, test } from "bun:test";
import {
  QUALITY_GATES_DIAGNOSTIC_ENTRY_LIMIT,
  QUALITY_GATES_DIAGNOSTIC_FIELD_MAX_CHARS,
  QUALITY_GATES_DIAGNOSTIC_TAIL_MAX_BYTES,
  QUALITY_GATES_DIAGNOSTICS_FILE_NAME,
  QUALITY_GATES_DIAGNOSTICS_SCHEMA_ID,
  type VerifyGatesQualityObligationEvidence,
} from "../../packages/core/src/contracts/index";
import { parseObligationCounts } from "../../packages/core/src/domain/obligation-run";
import {
  buildQualityGatesDiagnostics,
  evaluateQualityGateEvidence,
  isSafeQualityGatesDiagnosticPath,
  parseQualityGatesDiagnostics,
  parseQualityGatesRunDurations,
  qualityGatesDiagnosticTail,
  resolveQualityGatesBoundMs,
  serializeQualityGatesDiagnostics,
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

describe("GH-656 bounded quality-gates failure diagnostics model", () => {
  test("constants and file/schema identifiers match the declared caps", () => {
    expect(QUALITY_GATES_DIAGNOSTIC_ENTRY_LIMIT).toBe(20);
    expect(QUALITY_GATES_DIAGNOSTIC_FIELD_MAX_CHARS).toBe(120);
    expect(QUALITY_GATES_DIAGNOSTIC_TAIL_MAX_BYTES).toBe(2048);
    expect(QUALITY_GATES_DIAGNOSTICS_FILE_NAME).toBe("quality-gates-diagnostics.json");
    expect(QUALITY_GATES_DIAGNOSTICS_SCHEMA_ID).toBe("delivery.quality-gates.diagnostics.v1");
  });

  test("the redactor runs before truncation and byte tailing, and a canary at the tail boundary never leaks", () => {
    const redact = (text: string) => text.split("SECRET").join("[redacted]");
    const longName = `${"a".repeat(115)}SECRET`;
    const boundaryStdout = `${"a".repeat(10)}SECRET${"b".repeat(2044)}`;
    const stdout = [
      "tests/behaviour/with-secret.test.ts:",
      `(fail) suite > ${longName} [1.20ms]`,
      boundaryStdout,
    ].join("\n");
    const diagnostics = buildQualityGatesDiagnostics({
      changeRef: "GH-656",
      state: "failed",
      steps: [{ step: "scripts.check", verdict: "fail" }],
      stdout,
      redact,
    });
    expect(diagnostics.parsing).toBe("parsed");
    expect(diagnostics.failingCases).toHaveLength(1);
    const first = diagnostics.failingCases[0];
    expect(first?.test).not.toContain("SECRET");
    expect(first?.test).not.toContain("SECRE");
    expect([...(first?.test ?? "")].length).toBeLessThanOrEqual(120);
    expect(first?.file).toBe("tests/behaviour/with-secret.test.ts");
    expect(diagnostics.truncatedFields).toBeGreaterThan(0);
    expect(diagnostics.stdoutTail).toBeDefined();
    expect(diagnostics.stdoutTail).not.toContain("SECRET");
    expect(diagnostics.stdoutTail).not.toContain("CRET");
    expect(new TextEncoder().encode(diagnostics.stdoutTail ?? "").length).toBeLessThanOrEqual(
      QUALITY_GATES_DIAGNOSTIC_TAIL_MAX_BYTES,
    );
    const serialized = serializeQualityGatesDiagnostics(diagnostics);
    expect(serialized).not.toContain("SECRET");
    expect(serialized).not.toContain("CRET");
  });

  test("output tails are capped at 2048 UTF-8 bytes without splitting a multi-byte character", () => {
    const text = "é".repeat(2000);
    const tail = qualityGatesDiagnosticTail(text);
    expect(tail).toBe("é".repeat(1024));
    expect(new TextEncoder().encode(tail).length).toBe(2048);
    const diagnostics = buildQualityGatesDiagnostics({
      changeRef: "GH-656",
      state: "failed",
      steps: [{ step: "scripts.check", verdict: "fail" }],
      stdout: `${"x".repeat(20)}\n(fail) case [1ms]\n${text}`,
      stderr: "尾".repeat(1500),
    });
    expect(new TextEncoder().encode(diagnostics.stdoutTail ?? "").length).toBeLessThanOrEqual(
      QUALITY_GATES_DIAGNOSTIC_TAIL_MAX_BYTES,
    );
    expect(new TextEncoder().encode(diagnostics.stderrTail ?? "").length).toBeLessThanOrEqual(
      QUALITY_GATES_DIAGNOSTIC_TAIL_MAX_BYTES,
    );
  });

  test("unsafe paths are omitted from failing cases while a safe repository-relative path is kept", () => {
    const unsafeHeaders = [
      "/home/user/project/tests/abs.test.ts:",
      "~/project/tests/home.test.ts:",
      "../tests/parent.test.ts:",
      "https://example.com/tests/url.test.ts:",
      "tests/[redacted]/marker.test.ts:",
      "tests/README:",
      "C:\\project\\tests\\drive.test.ts:",
    ];
    const lines: string[] = [];
    for (const [index, header] of unsafeHeaders.entries()) {
      lines.push(header);
      lines.push(`(fail) unsafe ${String(index)} > case ${String(index)} [1.00ms]`);
    }
    lines.push("tests/behaviour/safe.test.ts:");
    lines.push("\u001b[31m(fail) safe suite > safe case [0.50ms]\u001b[39m");
    const diagnostics = buildQualityGatesDiagnostics({
      changeRef: "GH-656",
      state: "failed",
      steps: [{ step: "scripts.check", verdict: "fail" }],
      stdout: lines.join("\n"),
    });
    expect(diagnostics.parsing).toBe("parsed");
    expect(diagnostics.failingCases).toHaveLength(unsafeHeaders.length + 1);
    for (const entry of diagnostics.failingCases.slice(0, unsafeHeaders.length)) {
      expect(entry.file).toBeUndefined();
    }
    const last = diagnostics.failingCases[unsafeHeaders.length];
    expect(last?.file).toBe("tests/behaviour/safe.test.ts");
    expect(last?.test).toBe("safe suite > safe case");
    expect(isSafeQualityGatesDiagnosticPath("/abs.ts")).toBe(false);
    expect(isSafeQualityGatesDiagnosticPath("~/home.ts")).toBe(false);
    expect(isSafeQualityGatesDiagnosticPath("../parent.ts")).toBe(false);
    expect(isSafeQualityGatesDiagnosticPath("https://example.com/a.ts")).toBe(false);
    expect(isSafeQualityGatesDiagnosticPath("tests/[redacted]/a.ts")).toBe(false);
    expect(isSafeQualityGatesDiagnosticPath("tests/README")).toBe(false);
    expect(isSafeQualityGatesDiagnosticPath("tests/safe.test.ts")).toBe(true);
  });

  test("every list caps at 20 entries and every field at 120 chars with disclosed omissions and truncations", () => {
    const longStep = "s".repeat(130);
    const steps = Array.from({ length: 25 }, (_, index) => ({
      step: index === 0 ? longStep : `step-${String(index)}`,
      verdict: "pass" as const,
    }));
    const cases = Array.from(
      { length: 22 },
      (_, index) =>
        `(fail) suite > ${index === 0 ? "t".repeat(130) : `case-${String(index)}`} [1ms]`,
    );
    const evidence = Array.from({ length: 25 }, (_, index) => ({
      proofId: index === 0 ? `PROOF-${"9".repeat(130)}` : `PROOF-${String(index).padStart(2, "0")}`,
      status: "FAIL",
    }));
    const diagnostics = buildQualityGatesDiagnostics({
      changeRef: "GH-656",
      state: "failed",
      steps,
      failingStep: longStep,
      stdout: ["tests/behaviour/cap.test.ts:", ...cases].join("\n"),
      evidence,
    });
    expect(diagnostics.steps).toHaveLength(20);
    expect(diagnostics.omittedSteps).toBe(5);
    expect(diagnostics.failingCases).toHaveLength(20);
    expect(diagnostics.omittedCases).toBe(2);
    expect(diagnostics.evidence).toHaveLength(20);
    expect(diagnostics.omittedEvidence).toBe(5);
    expect(diagnostics.truncatedFields).toBeGreaterThan(0);
    const fields = [
      diagnostics.changeRef,
      diagnostics.failingStep ?? "",
      ...diagnostics.steps.flatMap((entry) => [entry.step]),
      ...diagnostics.failingCases.flatMap((entry) => [entry.step, entry.test, entry.file ?? ""]),
      ...diagnostics.evidence.flatMap((entry) => [entry.proofId, entry.status]),
    ];
    for (const field of fields) {
      expect([...field].length).toBeLessThanOrEqual(120);
    }
    expect(diagnostics.failingCases[0]?.test).toBe(
      [...`suite > ${"t".repeat(130)}`].slice(0, 120).join(""),
    );
  });

  test("malformed or unrecognized runner output yields unparseable with a bounded limitation and no invented case", () => {
    const diagnostics = buildQualityGatesDiagnostics({
      changeRef: "GH-656",
      state: "failed",
      steps: [
        { step: "check-lint", verdict: "pass" },
        { step: "check-tests", verdict: "fail" },
      ],
      stdout: "\u001b[31mnot bun output\n[unterminated",
      stderr: "another malformed fragment",
    });
    expect(diagnostics.parsing).toBe("unparseable");
    expect(diagnostics.failingCases).toEqual([]);
    expect(diagnostics.omittedCases).toBe(0);
    expect(diagnostics.failingStep).toBe("check-tests");
    expect(diagnostics.limitation).toBeDefined();
    expect([...(diagnostics.limitation ?? "")].length).toBeLessThanOrEqual(120);
    expect(diagnostics.steps[1]?.parsing).toBe("unparseable");
  });

  test("malformed output with evidence obligations supplied still yields unparseable with a bounded limitation", () => {
    const diagnostics = buildQualityGatesDiagnostics({
      changeRef: "GH-656",
      state: "failed",
      steps: [{ step: "check-tests", verdict: "fail" }],
      stdout: "\u001b[31mnot bun output\n[unterminated",
      stderr: "another malformed fragment",
      evidence: [{ proofId: "PROOF-01", status: "FAIL" }],
    });
    expect(diagnostics.parsing).toBe("unparseable");
    expect(diagnostics.failingCases).toEqual([]);
    expect(diagnostics.failingStep).toBe("check-tests");
    expect(diagnostics.limitation).toBeDefined();
    expect([...(diagnostics.limitation ?? "")].length).toBeLessThanOrEqual(120);
    expect(diagnostics.evidence).toEqual([{ proofId: "PROOF-01", status: "FAIL" }]);
  });

  test("evidence-only failures list proof IDs and statuses capped at 20 with no fictional case", () => {
    const evidence = Array.from({ length: 23 }, (_, index) => ({
      proofId: `PROOF-${String(index + 1).padStart(2, "0")}`,
      status: index === 0 ? "FAIL" : "PASS",
    }));
    const diagnostics = buildQualityGatesDiagnostics({
      changeRef: "GH-656",
      state: "failed",
      steps: [{ step: "scripts.check", verdict: "pass" }],
      stdout: "4 pass\n0 fail\nRan 4 tests across 1 file.\n",
      evidence,
      parsing: "evidence-only",
    });
    expect(diagnostics.parsing).toBe("evidence-only");
    expect(diagnostics.failingCases).toEqual([]);
    expect(diagnostics.failingStep).toBeUndefined();
    expect(diagnostics.evidence).toHaveLength(20);
    expect(diagnostics.omittedEvidence).toBe(3);
    expect(diagnostics.evidence[0]).toEqual({ proofId: "PROOF-01", status: "FAIL" });
    const auto = buildQualityGatesDiagnostics({
      changeRef: "GH-656",
      state: "failed",
      steps: [{ step: "scripts.check", verdict: "pass" }],
      stdout: "4 pass\n0 fail\nRan 4 tests across 1 file.\n",
      evidence,
    });
    expect(auto.parsing).toBe("evidence-only");
    expect(auto.failingCases).toEqual([]);
  });

  test("the checkpoint serializer round-trips through the parser and malformed or wrong-schema documents return undefined", () => {
    const diagnostics = buildQualityGatesDiagnostics({
      changeRef: "GH-656",
      state: "timed-out",
      steps: [{ step: "scripts.check", verdict: "timed-out" }],
      stdout: "tests/behaviour/x.test.ts:\n(fail) suite > case [3ms]\n",
      stderr: "warning",
      evidence: [{ proofId: "PROOF-01", status: "PASS" }],
    });
    const serialized = serializeQualityGatesDiagnostics(diagnostics);
    expect(parseQualityGatesDiagnostics(serialized)).toEqual(diagnostics);
    expect(parseQualityGatesDiagnostics("{not json")).toBeUndefined();
    expect(
      parseQualityGatesDiagnostics(JSON.stringify({ schemaId: "other", changeRef: "GH-656" })),
    ).toBeUndefined();
  });
});
