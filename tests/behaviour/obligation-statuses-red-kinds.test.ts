/**
 * AC-03 — the closed obligation status and red-kind vocabularies, and the
 * deterministic classification that keeps a harness error, a zero-execution
 * run and a flaky retry out of the green set.
 */
import { describe, expect, test } from "bun:test";
import {
  classifyObligationRun,
  isGreenObligationStatus,
  isRedObligationKind,
  OBLIGATION_RED_KINDS,
  OBLIGATION_STATUSES,
} from "@delivery-os/core";

const passing = [{ outcome: "passed" as const }];
const failed = [{ outcome: "failed" as const }];

describe("AC-03 obligation statuses and red kinds", () => {
  test("the status and red-kind vocabularies are closed", () => {
    expect([...OBLIGATION_STATUSES]).toEqual([
      "PASS",
      "FAIL",
      "ERROR",
      "FLAKY",
      "SKIPPED",
      "NOT_APPLICABLE",
      "STALE",
      "WAIVED",
    ]);
    expect([...OBLIGATION_RED_KINDS]).toEqual([
      "assertion-failure",
      "missing-symbol",
      "unresolved-import",
      "harness-error",
      "environment",
    ]);
    for (const kind of OBLIGATION_RED_KINDS) {
      expect(isRedObligationKind(kind)).toBe(kind === "assertion-failure");
    }
    for (const status of OBLIGATION_STATUSES) {
      expect(isGreenObligationStatus(status)).toBe(status === "PASS");
    }
  });

  test("selected greater than executed is an ERROR harness-error, not green", () => {
    const classification = classifyObligationRun({
      selected: 5,
      executed: 4,
      passed: 4,
      failed: 0,
      skipped: 1,
      attempts: passing,
    });
    expect(classification.status).toBe("ERROR");
    expect(classification.redKind).toBe("harness-error");
    expect(classification.unexecuted).toBe(1);
    expect(classification.reason ?? "").toContain("1 selected test");
  });

  test("zero selected and zero executed is SKIPPED with a zero-execution reason", () => {
    const classification = classifyObligationRun({
      selected: 0,
      executed: 0,
      passed: 0,
      failed: 0,
      skipped: 0,
      attempts: [],
    });
    expect(classification.status).toBe("SKIPPED");
    expect(classification.reason ?? "").toContain("zero");
    expect(classification.reason ?? "").toContain("executed");
  });

  test("a failure followed by a passing retry is FLAKY and keeps the earlier failure", () => {
    const classification = classifyObligationRun({
      selected: 1,
      executed: 1,
      passed: 1,
      failed: 0,
      skipped: 0,
      attempts: [{ outcome: "failed" }, { outcome: "passed" }],
    });
    expect(classification.status).toBe("FLAKY");
    expect(classification.retainedAttempts).toEqual([{ outcome: "failed" }, { outcome: "passed" }]);
    expect(classification.reason ?? "").toContain("earlier failure");
  });

  test("an assertion failure is the only red and a complete pass is PASS", () => {
    const failure = classifyObligationRun({
      selected: 1,
      executed: 1,
      passed: 0,
      failed: 1,
      skipped: 0,
      attempts: failed,
    });
    expect(failure.status).toBe("FAIL");
    expect(failure.redKind).toBe("assertion-failure");

    const error = classifyObligationRun({
      selected: 1,
      executed: 1,
      passed: 0,
      failed: 0,
      skipped: 0,
      attempts: [{ outcome: "error", redKind: "missing-symbol" }],
    });
    expect(error.status).toBe("ERROR");
    expect(error.redKind).toBe("missing-symbol");

    const green = classifyObligationRun({
      selected: 1,
      executed: 1,
      passed: 1,
      failed: 0,
      skipped: 0,
      attempts: passing,
    });
    expect(green.status).toBe("PASS");
    expect(green.redKind).toBeUndefined();
  });
});
