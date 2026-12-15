/**
 * GH-521 characterization — the PRESENT output of the delivered normalizer and
 * its two callers in `packages/core/src/domain/commit-message.ts`.
 *
 * The base tree stripped every tracker-shaped token and collapsed newlines; the
 * PH-04 fix preserves every identifier and every internal newline and moves the
 * reference check to the declared tracker grammar. This suite pins the fixed
 * behaviour over the evidence strings from the ticket.
 */
import { describe, expect, test } from "bun:test";
import type { CommitSkeleton } from "../../packages/core/src/contracts/index";
import {
  normalizeMessage,
  sanitizeCommitMessage,
  validateCommitMessage,
} from "../../packages/core/src/domain/commit-message";

const REF = "GH-487";

const SKELETON: CommitSkeleton = {
  ref: REF,
  refSource: "argument",
  type: "chore",
  scope: REF,
  breaking: false,
};

describe("the normalizer preserves identifiers and newlines", () => {
  test("`Step: PH-05-S04` and its phase and role lines survive unchanged", () => {
    expect(normalizeMessage("Step: PH-05-S04\nPhase: PH-05\nRole: doc-syncer")).toBe(
      "Step: PH-05-S04\nPhase: PH-05\nRole: doc-syncer",
    );
  });

  test("`Finding: RFIND-01` and the following lines survive unchanged", () => {
    expect(normalizeMessage("Finding: RFIND-01\nCategory: code\nRaised by: reviewer")).toBe(
      "Finding: RFIND-01\nCategory: code\nRaised by: reviewer",
    );
  });

  test("`Refs: AC-01, TC-02` keeps both identifiers", () => {
    expect(normalizeMessage("Refs: AC-01, TC-02")).toBe("Refs: AC-01, TC-02");
  });

  test("`Decision: TDR-0091` is admitted and unchanged", () => {
    expect(normalizeMessage("Decision: TDR-0091")).toBe("Decision: TDR-0091");
  });

  test("leading and trailing whitespace is trimmed while internal line breaks stay", () => {
    expect(normalizeMessage("   leading and trailing   ")).toBe("leading and trailing");
    expect(normalizeMessage("\n\nStep: done\n    Role: coder\n\n")).toBe(
      "Step: done\n    Role: coder",
    );
  });
});

describe("sanitizeCommitMessage keeps typed identifiers", () => {
  test("the subject's newlines become spaces and the step id survives", () => {
    expect(
      sanitizeCommitMessage(
        { subject: "chore(GH-487): step done\nPH-01-S01", breaking: false },
        SKELETON,
      ),
    ).toEqual({ subject: "chore(GH-487): step done PH-01-S01", breaking: false });
  });

  test("the body keeps its blank lines and its finding id", () => {
    expect(
      sanitizeCommitMessage(
        {
          subject: `chore(${REF}): step done`,
          body: "Step: PH-05-S04\n\n\nPhase: PH-05",
          breaking: false,
        },
        SKELETON,
      ),
    ).toEqual({
      subject: `chore(${REF}): step done`,
      body: "Step: PH-05-S04\n\n\nPhase: PH-05",
      breaking: false,
    });
  });

  test("a body whose lines are single-spaced keeps its newlines and its finding id", () => {
    expect(
      sanitizeCommitMessage(
        {
          subject: `chore(${REF}): review finding add`,
          body: "Finding: RFIND-01\nCategory: code\nRaised by: reviewer",
          breaking: false,
        },
        SKELETON,
      ),
    ).toEqual({
      subject: `chore(${REF}): review finding add`,
      body: "Finding: RFIND-01\nCategory: code\nRaised by: reviewer",
      breaking: false,
    });
  });

  test("an empty body is dropped", () => {
    expect(
      sanitizeCommitMessage(
        { subject: `chore(${REF}): x`, body: "   ", breaking: false },
        SKELETON,
      ),
    ).toEqual({ subject: `chore(${REF}): x`, breaking: false });
  });
});

describe("validateCommitMessage admits identifiers and refuses a foreign tracker ref", () => {
  test("a decision id in the subject is not a tracker reference", () => {
    expect(
      validateCommitMessage({
        draft: { subject: `chore(${REF}): note TDR-0091`, breaking: false },
        skeleton: SKELETON,
        requiresBody: false,
      }),
    ).toEqual({ valid: true, errors: [] });
  });

  test("a phase and step id in the subject are not tracker references", () => {
    expect(
      validateCommitMessage({
        draft: { subject: `chore(${REF}): step done PH-01-S01`, breaking: false },
        skeleton: SKELETON,
        requiresBody: false,
      }),
    ).toEqual({ valid: true, errors: [] });
  });

  test("criteria references in the body are admitted", () => {
    expect(
      validateCommitMessage({
        draft: {
          subject: `chore(${REF}): step done`,
          body: "Refs: AC-01, TC-02",
          breaking: false,
        },
        skeleton: SKELETON,
        requiresBody: false,
      }),
    ).toEqual({ valid: true, errors: [] });
  });

  test("a same-project foreign tracker reference is refused", () => {
    expect(
      validateCommitMessage({
        draft: { subject: `chore(${REF}): follow GH-999`, breaking: false },
        skeleton: SKELETON,
        requiresBody: false,
      }),
    ).toEqual({
      valid: false,
      errors: ["invented tracker references are not allowed: GH-999"],
    });
  });

  test("the change ref itself is admitted", () => {
    expect(
      validateCommitMessage({
        draft: { subject: `chore(${REF}): step done`, breaking: false },
        skeleton: SKELETON,
        requiresBody: false,
      }),
    ).toEqual({ valid: true, errors: [] });
  });
});
