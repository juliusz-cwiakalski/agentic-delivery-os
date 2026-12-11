/**
 * The earned-round rule (GH-436 F-6; DEC-10; 15-classification-and-rounds part 6).
 *
 * Pure by construction: whether a further round is allowed is a deterministic
 * function of the typed findings, the reader, the round and whether the change is
 * large. A round is earned only by a material finding in the round before; the
 * ceiling is two rounds, three for a large change, and a large change's third
 * round also needs the goal or a decision to have changed.
 */
import {
  type ContractDocument,
  REVIEW_FINDING_NON_MATERIAL_REASON_CATEGORIES,
  REVIEW_ROUND_CEILINGS,
} from "#contracts";

/** The two readers that earn rounds (DEC-10). */
export const REVIEW_READERS = ["pre-code-reader", "reviewer"] as const;

/** One reader that earns rounds. */
export type ReviewReader = (typeof REVIEW_READERS)[number];

/** Whether a token is a declared reader. */
export const isReviewReader = (value: string): value is ReviewReader =>
  (REVIEW_READERS as readonly string[]).includes(value);

/** One typed finding's round facts, as the fold serves them. */
export type ReviewRoundFinding = {
  readonly materiality?: string;
  readonly category?: string;
  readonly round?: number;
};

/** The round ceiling for one reader and change size (DEC-10). */
export const reviewRoundCeiling = (reader: ReviewReader, largeChange: boolean): number =>
  REVIEW_ROUND_CEILINGS[reader][largeChange ? "large" : "default"];

/**
 * Whether a change is large: three phases, or two active flags (15 part 6).
 *
 * The line tripwire is a contract measure the command does not read here; the
 * two observable facts are the phase count and the active flags.
 */
export const isLargeChange = (document: ContractDocument): boolean =>
  document.work.phases.length >= 3 || document.flags.active.length >= 2;

/** The answer `review rounds allowed` serves (DEC-10). */
export type ReviewRoundsAnswer = {
  readonly reader: ReviewReader;
  readonly round: number;
  readonly materialFindings: number;
  readonly largeChange: boolean;
  readonly ceiling: number;
  readonly allowed: boolean;
  readonly escalation: boolean;
  readonly reason: string;
  /** The request that answers this round; absent when the caller names no change. */
  readonly request?: string;
  /** The request that answers the next round, which a reader makes before it (AC-12). */
  readonly nextRequest?: string;
};

/** The request a reader makes to learn whether a round is allowed (AC-12). */
const roundsRequestOf = (changeRef: string, reader: ReviewReader, round: number): string =>
  `review rounds allowed ${changeRef} --reader ${reader} --round ${String(round)}`;

/** Whether a material finding in one of the four categories escalates the change. */
const escalates = (findings: readonly ReviewRoundFinding[]): boolean =>
  findings.some(
    (finding) =>
      finding.materiality === "material" &&
      finding.category !== undefined &&
      (REVIEW_FINDING_NON_MATERIAL_REASON_CATEGORIES as readonly string[]).includes(
        finding.category,
      ),
  );

/**
 * Decide whether a further round is allowed (PH-06-S02).
 *
 * Round 1 runs for every flagged or phased change. A later round is earned only
 * by a material finding in the round before, never past the ceiling, and the
 * third round of a large change also needs the goal or a decision to have
 * changed in between. Escalation is reported, never written here; a caller that
 * names the change gets the request that answers this round and the next one.
 */
export const reviewRoundsAllowed = (input: {
  readonly reader: ReviewReader;
  readonly round: number;
  readonly findings: readonly ReviewRoundFinding[];
  readonly largeChange: boolean;
  readonly goalChanged?: boolean;
  /** The change the answer names, so the answer can carry the request; optional. */
  readonly changeRef?: string;
}): ReviewRoundsAnswer => {
  const ceiling = reviewRoundCeiling(input.reader, input.largeChange);
  const materialFindings = input.findings.filter(
    (finding) => finding.round === input.round - 1 && finding.materiality === "material",
  ).length;
  const requested = (round: number): string | undefined =>
    input.changeRef === undefined
      ? undefined
      : roundsRequestOf(input.changeRef, input.reader, round);
  const request = requested(input.round);
  const nextRequest = requested(input.round + 1);
  const answer = (allowed: boolean, reason: string): ReviewRoundsAnswer => ({
    reader: input.reader,
    round: input.round,
    materialFindings,
    largeChange: input.largeChange,
    ceiling,
    allowed,
    escalation: escalates(input.findings),
    reason,
    ...(request === undefined ? {} : { request }),
    ...(nextRequest === undefined ? {} : { nextRequest }),
  });
  if (!Number.isInteger(input.round) || input.round < 1) {
    return answer(false, "a round is an integer from 1");
  }
  if (input.round === 1) {
    return answer(true, "round 1 runs for every flagged or phased change");
  }
  if (input.round > ceiling) {
    return answer(
      false,
      `round ${String(input.round)} is past the ceiling of ${String(ceiling)}; the PM or the CEO decides between the positions, or raises the ceiling with a recorded reason`,
    );
  }
  if (materialFindings === 0) {
    return answer(
      false,
      `round ${String(input.round)} is not earned: the round before carries no material finding`,
    );
  }
  if (input.round === 3 && input.goalChanged !== true) {
    return answer(
      false,
      "the third round of a large change needs the goal or a decision to have changed in between",
    );
  }
  return answer(true, `round ${String(input.round)} is earned by a material finding`);
};
