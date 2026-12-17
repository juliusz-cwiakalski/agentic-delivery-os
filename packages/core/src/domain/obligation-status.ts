/**
 * The obligation status, red-kind and guard rules (GH-438 PH-02; AC-01, AC-03,
 * DEC-01, DEC-02).
 *
 * Runtime-neutral by construction: constants, types and pure decision
 * functions only. The parser, the contract write, `lint change`, `preflight`
 * and the later obligation runner all read one vocabulary and one guard here.
 */
import {
  type ContractFailure,
  OBLIGATION_EXPECTED_ON_BASE,
  OBLIGATION_METHODS,
  type ObligationExpectedOnBase,
  type ObligationMethod,
  type ObligationRedKind,
  type ObligationStatus,
} from "#contracts";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isNonEmptyLine = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && !value.includes("\n");

/** One refusal the obligation guard raises, naming its field and identifier. */
export type ObligationGuardIssue = ContractFailure & {
  readonly code: "change.schema.invalid" | "change.obligation.unpinned";
  readonly identifier: string;
};

const guardIssue = (
  field: string,
  identifier: string,
  detail: string,
  code: ObligationGuardIssue["code"] = "change.obligation.unpinned",
): ObligationGuardIssue => ({
  code,
  field,
  identifier,
  detail: `the obligation ${identifier} field ${field.split(".").pop() ?? field} ${detail}`,
});

/**
 * Validate one proof obligation against the AC-01 guard.
 *
 * Names the offending field and the obligation identifier on every refusal.
 * A method `test` requires its `test` reference, a method `command` requires
 * its `command` slot, and a bare test reference with no method-matching slot
 * or without the required proof fields is refused.
 */
export const obligationGuardIssues = (
  value: unknown,
  field: string,
): readonly ObligationGuardIssue[] => {
  if (!isRecord(value))
    return [guardIssue(field, "<unknown>", "must be an object", "change.schema.invalid")];
  const rawId = value.id;
  const identifier = isNonEmptyLine(rawId) ? rawId : "<unknown>";
  const issues: ObligationGuardIssue[] = [];
  const absent = (key: string): boolean => !(key in value) || value[key] === undefined;
  const requiredLine = (key: string): void => {
    if (absent(key)) {
      issues.push(guardIssue(`${field}.${key}`, identifier, "is missing", "change.schema.invalid"));
      return;
    }
    const item = value[key];
    if (item === "") {
      issues.push(guardIssue(`${field}.${key}`, identifier, "is empty"));
      return;
    }
    if (!isNonEmptyLine(item)) {
      issues.push(guardIssue(`${field}.${key}`, identifier, "must be a non-empty one-line string"));
    }
  };
  for (const key of ["id", "criterion", "establishes", "observable", "predicate", "notProven"]) {
    requiredLine(key);
  }
  if (absent("method")) {
    issues.push(guardIssue(`${field}.method`, identifier, "is missing", "change.schema.invalid"));
  } else if (value.method === "") {
    issues.push(guardIssue(`${field}.method`, identifier, "is empty"));
  } else if (
    typeof value.method !== "string" ||
    !(OBLIGATION_METHODS as readonly string[]).includes(value.method)
  ) {
    issues.push(
      guardIssue(`${field}.method`, identifier, `must be one of ${OBLIGATION_METHODS.join(", ")}`),
    );
  }
  if (absent("expectedOnBase")) {
    issues.push(
      guardIssue(`${field}.expectedOnBase`, identifier, "is missing", "change.schema.invalid"),
    );
  } else if (value.expectedOnBase === "") {
    issues.push(guardIssue(`${field}.expectedOnBase`, identifier, "is empty"));
  } else if (
    typeof value.expectedOnBase !== "string" ||
    !(OBLIGATION_EXPECTED_ON_BASE as readonly string[]).includes(value.expectedOnBase)
  ) {
    issues.push(
      guardIssue(
        `${field}.expectedOnBase`,
        identifier,
        `must be one of ${OBLIGATION_EXPECTED_ON_BASE.join(", ")}`,
      ),
    );
  }
  if (absent("requiredForMerge")) {
    issues.push(
      guardIssue(`${field}.requiredForMerge`, identifier, "is missing", "change.schema.invalid"),
    );
  } else if (typeof value.requiredForMerge !== "boolean") {
    issues.push(
      guardIssue(
        `${field}.requiredForMerge`,
        identifier,
        value.requiredForMerge === "" ? "is empty" : "must be a boolean",
      ),
    );
  }
  if (typeof value.method === "string" && value.method.length > 0) {
    if (value.method === "test") {
      if (absent("test") || value.test === null) {
        issues.push(
          guardIssue(
            `${field}.test`,
            identifier,
            "is missing for method test (a test reference alone is not a proof)",
          ),
        );
      } else if (!isNonEmptyLine(value.test)) {
        issues.push(
          guardIssue(`${field}.test`, identifier, "must be a non-empty one-line test reference"),
        );
      }
    } else if (value.method === "command") {
      if (absent("command") || value.command === null) {
        issues.push(guardIssue(`${field}.command`, identifier, "is missing for method command"));
      } else if (!isRecord(value.command) && typeof value.command !== "string") {
        issues.push(guardIssue(`${field}.command`, identifier, "must be a command slot"));
      }
    }
  }
  return issues;
};

/** One attempt's outcome, retained in the record across retries (AC-03). */
export type ObligationAttemptResult = {
  readonly outcome: "passed" | "failed" | "error" | "skipped";
  readonly redKind?: ObligationRedKind;
  readonly exitCode?: number;
};

/** The run facts the closed status classifier reads. */
export type ObligationRunFacts = {
  readonly selected: number;
  readonly executed: number;
  readonly passed: number;
  readonly failed: number;
  readonly skipped: number;
  readonly attempts: readonly ObligationAttemptResult[];
};

/** One deterministic classification of a recorded run. */
export type ObligationClassification = {
  readonly status: ObligationStatus;
  readonly redKind?: ObligationRedKind;
  readonly reason?: string;
  readonly unexecuted?: number;
  readonly retainedAttempts: readonly ObligationAttemptResult[];
};

/** Only an assertion failure is red; every other red kind is recorded and not red. */
export const isRedObligationKind = (kind: ObligationRedKind): boolean =>
  kind === "assertion-failure";

/** Whether a status is a green pass; waived, stale and not-applicable are never green. */
export const isGreenObligationStatus = (status: ObligationStatus): boolean => status === "PASS";

/**
 * Map one recorded run deterministically to the closed status vocabulary.
 *
 * Order: zero selected and zero executed is SKIPPED; selected greater than
 * executed is ERROR with harness-error; an error attempt keeps its red kind
 * (default harness-error); an assertion failure is FAIL with
 * assertion-failure; a passing retry after a failed attempt is FLAKY and keeps
 * the earlier attempts; only a complete passing run is PASS.
 */
export const classifyObligationRun = (facts: ObligationRunFacts): ObligationClassification => {
  const retainedAttempts = [...facts.attempts];
  const withStatus = (
    status: ObligationStatus,
    extra: Omit<ObligationClassification, "status" | "retainedAttempts"> = {},
  ): ObligationClassification => ({ status, retainedAttempts, ...extra });

  if (facts.selected === 0 && facts.executed === 0) {
    return withStatus("SKIPPED", {
      reason: "zero tests selected and zero executed (zero-execution run)",
    });
  }
  if (facts.selected > facts.executed) {
    const unexecuted = facts.selected - facts.executed;
    return withStatus("ERROR", {
      redKind: "harness-error",
      unexecuted,
      reason: `${String(unexecuted)} selected test(s) were not executed (selected ${String(facts.selected)}, executed ${String(facts.executed)})`,
    });
  }
  const errorAttempt = [...facts.attempts].reverse().find((attempt) => attempt.outcome === "error");
  if (errorAttempt !== undefined) {
    return withStatus("ERROR", {
      redKind: errorAttempt.redKind ?? "harness-error",
      reason: `an attempt failed before an assertion (${errorAttempt.redKind ?? "harness-error"})`,
    });
  }
  const failedAttempt = facts.attempts.find((attempt) => attempt.outcome === "failed");
  const last = facts.attempts[facts.attempts.length - 1];
  if (failedAttempt !== undefined) {
    if (last?.outcome === "passed") {
      return withStatus("FLAKY", {
        reason: "an earlier attempt failed and a passing retry never erases the earlier failure",
      });
    }
    return withStatus("FAIL", {
      redKind: "assertion-failure",
      reason: "the assertion failed",
    });
  }
  if (facts.failed > 0) {
    return withStatus("FAIL", {
      redKind: "assertion-failure",
      reason: "the assertion failed",
    });
  }
  if (
    facts.selected === facts.executed &&
    facts.executed > 0 &&
    facts.passed === facts.executed &&
    facts.failed === 0
  ) {
    return withStatus("PASS");
  }
  return withStatus("ERROR", {
    redKind: "harness-error",
    reason: "the run counts do not resolve to a complete passing run",
  });
};

/** The parsed method and expectedOnBase vocabularies, re-exported for consumers. */
export const obligationMethodOf = (value: unknown): ObligationMethod | undefined =>
  typeof value === "string" && (OBLIGATION_METHODS as readonly string[]).includes(value)
    ? (value as ObligationMethod)
    : undefined;

/** The parsed expectedOnBase value, or undefined when it is outside the closed set. */
export const obligationExpectedOnBaseOf = (value: unknown): ObligationExpectedOnBase | undefined =>
  typeof value === "string" && (OBLIGATION_EXPECTED_ON_BASE as readonly string[]).includes(value)
    ? (value as ObligationExpectedOnBase)
    : undefined;
