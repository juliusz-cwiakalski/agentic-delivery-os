/**
 * GH-521 characterization — the PRESENT output of the delivered sanitizer
 * (`stripInventedRefs`) and its two callers (`sanitizeCommitMessage`,
 * `validateCommitMessage`) in `packages/core/src/domain/commit-message.ts`.
 *
 * This suite records what the base tree does today, byte for byte. It PASSES on
 * the base tree by construction: every expected string below is the observed
 * output of the shipped function, captured before PH-04 changes it. PH-04
 * replaces `stripInventedRefs` with the newline-preserving normalizer and owns
 * this file; its diff must show exactly the assertions that move and no others.
 *
 * The cases are the evidence strings from the ticket (design section 1) —
 * `Step: PH-05-S04`, `Finding: RFIND-01`, `Refs: AC-01, TC-02`, `TDR-0091` —
 * plus the phase and step identifiers they corrupt and the whitespace rule that
 * does the corrupting, so the change is measured against the reported damage and
 * not against an assumption about it.
 */
import { describe, expect, test } from "bun:test";
import type { CommitSkeleton } from "../../packages/core/src/contracts/index";
import {
  sanitizeCommitMessage,
  stripInventedRefs,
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

describe("characterization: stripInventedRefs on the evidence strings", () => {
  test("`Step: PH-05-S04` loses the ref and keeps the orphaned step fragment", () => {
    expect(stripInventedRefs("Step: PH-05-S04\nPhase: PH-05\nRole: doc-syncer", REF)).toBe(
      "Step: -S04\nPhase: Role: doc-syncer",
    );
  });

  test("`Finding: RFIND-01` loses the id and keeps the newline", () => {
    expect(stripInventedRefs("Finding: RFIND-01\nCategory: code\nRaised by: reviewer", REF)).toBe(
      "Finding: Category: code\nRaised by: reviewer",
    );
  });

  test("`Refs: AC-01, TC-02` leaves an empty comma list", () => {
    expect(stripInventedRefs("Refs: AC-01, TC-02", REF)).toBe("Refs: ,");
  });

  test("`TDR-0091` is stripped from an admitted message body", () => {
    expect(stripInventedRefs("Decision: TDR-0091", REF)).toBe("Decision:");
  });

  test("proofs, facts, risks and open questions are stripped by the same rule", () => {
    expect(stripInventedRefs("Proof: PROOF-01 verified by VFACT-01", REF)).toBe(
      "Proof: verified by",
    );
    expect(stripInventedRefs("Risk RSK-01 and open question OQ-01", REF)).toBe(
      "Risk and open question",
    );
  });
});

describe("characterization: phase and step identifiers", () => {
  test("the change ref survives and every other tracker-shaped token does not", () => {
    expect(stripInventedRefs("Refs: GH-487", REF)).toBe("Refs: GH-487");
    expect(stripInventedRefs("Refs: GH-487, AC-01", REF)).toBe("Refs: GH-487,");
  });

  test("a step identifier in a subject becomes a bare `-S01` fragment", () => {
    expect(stripInventedRefs("feat(GH-487): step done PH-01-S01", REF)).toBe(
      "feat(GH-487): step done -S01",
    );
  });

  test("a bare phase identifier is the whole match and leaves nothing behind", () => {
    expect(stripInventedRefs("Phase: PH-05", REF)).toBe("Phase:");
  });
});

describe("characterization: whitespace and newline handling", () => {
  test("a single newline between two non-space characters survives", () => {
    expect(stripInventedRefs("Step: PH-05-S04\nPhase: PH-05", REF)).toBe("Step: -S04\nPhase:");
  });

  test("two or more whitespace characters, including blank lines, collapse to one space", () => {
    expect(stripInventedRefs("Step: PH-05-S04\n\n\nRole: coder", REF)).toBe(
      "Step: -S04 Role: coder",
    );
  });

  test("leading and trailing whitespace is trimmed", () => {
    expect(stripInventedRefs("   leading and trailing   ", REF)).toBe("leading and trailing");
  });

  test("a newline followed by indentation collapses, which is the GH-487 damage", () => {
    expect(stripInventedRefs("Step: done\n    Role: coder", REF)).toBe("Step: done Role: coder");
  });
});

describe("characterization: sanitizeCommitMessage on the same strings", () => {
  test("the subject's newlines become spaces before the refs are stripped", () => {
    expect(
      sanitizeCommitMessage(
        { subject: "chore(GH-487): step done\nPH-01-S01", breaking: false },
        SKELETON,
      ),
    ).toEqual({ subject: "chore(GH-487): step done -S01", breaking: false });
  });

  test("the body's blank lines collapse to one line because the ref strip runs first", () => {
    expect(
      sanitizeCommitMessage(
        {
          subject: `chore(${REF}): step done`,
          body: "Step: PH-05-S04\n\n\nPhase: PH-05",
          breaking: false,
        },
        SKELETON,
      ),
    ).toEqual({ subject: `chore(${REF}): step done`, body: "Step: -S04 Phase:", breaking: false });
  });

  test("a body whose lines are single-spaced keeps its newlines and loses its finding id", () => {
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
      body: "Finding: Category: code\nRaised by: reviewer",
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

describe("characterization: validateCommitMessage refuses the identifiers", () => {
  test("a decision id in the subject is an invented tracker reference", () => {
    expect(
      validateCommitMessage({
        draft: { subject: `chore(${REF}): note TDR-0091`, breaking: false },
        skeleton: SKELETON,
        requiresBody: false,
      }),
    ).toEqual({
      valid: false,
      errors: ["invented tracker references are not allowed: TDR-0091"],
    });
  });

  test("a phase id in the subject is refused too, named as the bare phase", () => {
    expect(
      validateCommitMessage({
        draft: { subject: `chore(${REF}): step done PH-01-S01`, breaking: false },
        skeleton: SKELETON,
        requiresBody: false,
      }),
    ).toEqual({ valid: false, errors: ["invented tracker references are not allowed: PH-01"] });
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
