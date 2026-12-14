/**
 * The derived phase commit message (GH-436 F-8; DEC-05; GH-521 PH-04).
 *
 * The subject is the phase title with its first word lower-cased and truncated
 * at a word boundary at the subject cap. The full authored title opens the
 * body, followed by the criteria, the landed steps and the handover. A title
 * that is not a verb phrase with an object is refused
 * `change.phase.title.invalid` before anything is staged.
 *
 * The derivation is total and pure: no model call and no transport.
 */
import type { CommitMessageDraft } from "#contracts";
import { phaseTitleViolation } from "./lint-change.js";

/** The body is a summary, not an essay: fourteen 72-column lines. */
export const PHASE_COMMIT_BODY_MAX_LINES = 14;
export const PHASE_COMMIT_BODY_MAX_COLUMNS = 72;
export const PHASE_COMMIT_SUBJECT_MAX = 72;

/** The structured facts a phase commit is derived from (read in one call). */
export type PhaseCommitFacts = {
  readonly changeRef: string;
  readonly phaseId: string;
  readonly title: string;
  readonly criteria: readonly string[];
  /** The landed steps, when the reader supplies them. */
  readonly steps?: readonly string[];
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

/** Cut at a word boundary at `max`, never leaving a dangling separator. */
export const truncatePhaseText = (value: string, max: number): string => {
  if (value.length <= max) return value;
  const candidate = value.slice(0, Math.max(0, max));
  const boundary = candidate.lastIndexOf(" ");
  return (boundary > 0 ? candidate.slice(0, boundary) : candidate).replace(/[\s:;,.-]+$/u, "");
};

/** Wrap one authored line at the declared column width. */
const wrapLine = (value: string, width: number): readonly string[] => {
  const words = oneLine(value).split(" ").filter((word) => word.length > 0);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if (current.length === 0) current = word;
    else if (`${current} ${word}`.length <= width) current = `${current} ${word}`;
    else {
      lines.push(current);
      current = word;
    }
  }
  if (current.length > 0) lines.push(current);
  return lines;
};

/** The body lines: the full title, criteria, steps and the handover, bounded. */
export const phaseCommitBodyLines = (facts: PhaseCommitFacts): readonly string[] => {
  const lines: string[] = [];
  lines.push(...wrapLine(facts.title, PHASE_COMMIT_BODY_MAX_COLUMNS));
  if (facts.criteria.length > 0) {
    // The body carries the criterion identifiers, not their prose statements:
    // a statement may name another change's ref, which the single-change-ref
    // rule refuses.
    const ids = facts.criteria.map((criterion) => criterion.split(":")[0]?.trim() ?? criterion);
    lines.push(...wrapLine(`Criteria: ${ids.join(", ")}`, PHASE_COMMIT_BODY_MAX_COLUMNS));
  }
  const steps = facts.steps ?? [];
  if (steps.length > 0) {
    const first = steps[0] as string;
    const last = steps[steps.length - 1] as string;
    lines.push(
      ...wrapLine(`Steps: ${first}..${last} (${steps.length} landed).`, PHASE_COMMIT_BODY_MAX_COLUMNS),
    );
  }
  for (const done of facts.handover.done) {
    lines.push(...wrapLine(`Done: ${done}`, PHASE_COMMIT_BODY_MAX_COLUMNS));
  }
  for (const deviation of facts.handover.deviations) {
    lines.push(...wrapLine(`Deviations: ${deviation}`, PHASE_COMMIT_BODY_MAX_COLUMNS));
  }
  return lines.filter((line) => line.length > 0).slice(0, PHASE_COMMIT_BODY_MAX_LINES);
};

/**
 * Derive the phase commit. The full title opens the body; the subject is the
 * title's lower-cased first word truncated at a word boundary at 72 characters.
 */
export const derivePhaseCommitMessage = (
  facts: PhaseCommitFacts,
  type = "feat",
): PhaseCommitDerivation => {
  const violation = phaseTitleViolation(facts.title);
  if (violation !== undefined) {
    return { ok: false, code: "change.phase.title.invalid", detail: violation };
  }
  const prefix = `${type}(${facts.changeRef}): `;
  const available = Math.max(1, PHASE_COMMIT_SUBJECT_MAX - prefix.length);
  const subject = `${prefix}${truncatePhaseText(lowerFirst(facts.title.trim()), available)}`;
  const lines = phaseCommitBodyLines(facts);
  return {
    ok: true,
    message: {
      subject,
      ...(lines.length === 0 ? {} : { body: lines.join("\n") }),
      breaking: false,
    },
  };
};
