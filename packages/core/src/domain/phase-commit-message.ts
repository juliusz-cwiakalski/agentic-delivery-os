/**
 * The derived phase commit message (GH-436 F-8; DEC-05; AC-12, AC-13).
 *
 * The subject is `feat(<ref>): <phase title with its first character
 * lowercased>` and the body carries the phase's acceptance criteria, then the
 * handover's `done` and `deviations` lines. The stored title stays capitalized:
 * only the subject's post-colon text starts lowercase, which is what satisfies
 * the repository's conventional-commit `subject-case` rule. The derivation is
 * total and pure: no model call and no transport, so the message cannot drift
 * from the phase it names. A title that is not a verb phrase with an object is
 * refused `change.phase.title.invalid` before anything is staged.
 */
import type { CommitMessageDraft } from "#contracts";
import { phaseTitleViolation } from "./contract-document.js";

/** The body is a summary, not an essay: ten lines at 72 columns. */
export const PHASE_COMMIT_BODY_MAX_LINES = 10;
export const PHASE_COMMIT_BODY_MAX_COLUMNS = 72;

/** The structured facts a phase commit is derived from (read in one call). */
export type PhaseCommitFacts = {
  readonly changeRef: string;
  readonly phaseId: string;
  readonly title: string;
  readonly criteria: readonly string[];
  readonly handover: {
    readonly done: readonly string[];
    readonly deviations: readonly string[];
  };
};

/** The derivation outcome. */
export type PhaseCommitDerivation =
  | { readonly ok: true; readonly message: CommitMessageDraft }
  | {
      readonly ok: false;
      readonly code: "change.phase.title.invalid";
      readonly detail: string;
    };

const oneLine = (value: string): string => value.replace(/\s+/gu, " ").trim();

/** Lowercase only the first character, so a proper-noun run keeps its shape. */
const lowerFirst = (value: string): string =>
  value.length === 0 ? value : `${value.charAt(0).toLowerCase()}${value.slice(1)}`;

const boundedLine = (value: string): string => {
  const line = oneLine(value);
  return line.length <= PHASE_COMMIT_BODY_MAX_COLUMNS
    ? line
    : `${line.slice(0, PHASE_COMMIT_BODY_MAX_COLUMNS - 3)}...`;
};

/** The body lines: criteria, then `Done:` and `Deviations:`, bounded. */
export const phaseCommitBodyLines = (facts: PhaseCommitFacts): readonly string[] => {
  const lines: string[] = [];
  for (const criterion of facts.criteria) lines.push(boundedLine(criterion));
  for (const done of facts.handover.done) lines.push(boundedLine(`Done: ${done}`));
  for (const deviation of facts.handover.deviations) {
    lines.push(boundedLine(`Deviations: ${deviation}`));
  }
  return lines.filter((line) => line.length > 0).slice(0, PHASE_COMMIT_BODY_MAX_LINES);
};

/**
 * Derive the phase commit. A title that is not a verb phrase is refused with
 * the delivered lint code; a valid title is never truncated. The subject starts
 * lowercase (the stored title's first character is lowercased in the subject
 * only) so it satisfies the repository's conventional-commit `subject-case`
 * rule while the artifact keeps its capitalized title. The type is the
 * skeleton's declared type (a lifecycle delivery phase is `feat`, a plan phase
 * with no mapping is the documented default), never a free choice.
 */
export const derivePhaseCommitMessage = (
  facts: PhaseCommitFacts,
  type = "feat",
): PhaseCommitDerivation => {
  const violation = phaseTitleViolation(facts.title);
  if (violation !== undefined) {
    return { ok: false, code: "change.phase.title.invalid", detail: violation };
  }
  const lines = phaseCommitBodyLines(facts);
  return {
    ok: true,
    message: {
      subject: `${type}(${facts.changeRef}): ${lowerFirst(facts.title.trim())}`,
      ...(lines.length === 0 ? {} : { body: lines.join("\n") }),
      breaking: false,
    },
  };
};
