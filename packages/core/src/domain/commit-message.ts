/**
 * Message sanitization, deterministic validation, and the template fallback
 * (GH-227 F-3, DEC-4, DEC-2).
 *
 * Everything verifiable is checked deterministically: the ref in the message
 * matches the resolved ref, the type is computed and in the allowlist, and no
 * fabricated tracker reference survives. Repository commitlint rules win when
 * present; its errors are fed back into the one retry. The deterministic
 * template is `<type>(<ref>): <plan-phase summary or top-path summary>`.
 */
import {
  COMMIT_TRACKER_PREFIXES,
  COMMIT_MAX_BODY_CHARS,
  COMMIT_MAX_SUBJECT_CHARS,
  COMMIT_REPAIR_TRAILER_KEYS,
  COMMIT_TYPES,
  type CommitlintOutcome,
  type CommitMessageDraft,
  type CommitRepairTrailerFacts,
  type CommitSkeleton,
  type CommitType,
} from "#contracts";

const HEADER = /^([a-z]+)(\(([^)]+)\))?(!)?: (.+)$/;

const collapse = (value: string): string => value.replace(/\s+/g, " ").trim();

/** Trim a candidate message while preserving every internal newline and identifier. */
export const normalizeMessage = (text: string): string =>
  text.replace(/\r\n?/g, "\n").replace(/^\s+|\s+$/gu, "");

/** Sanitize a model draft in place-free fashion: never removes a typed identifier. */
export const sanitizeCommitMessage = (
  draft: CommitMessageDraft,
  _skeleton: CommitSkeleton,
): CommitMessageDraft => {
  const subject = collapse(normalizeMessage(draft.subject).replace(/\n+/g, " "));
  const body = draft.body === undefined ? undefined : normalizeMessage(draft.body);
  return {
    subject,
    ...(body === undefined || body.length === 0 ? {} : { body }),
    breaking: draft.breaking,
  };
};

/**
 * The tracker-reference pattern for the declared project prefixes. The grammar
 * is configuration, never `[A-Z]+-\d+`, so a decision or phase identifier is
 * not treated as a tracker reference.
 */
export const commitTrackerPattern = (
  prefixes: readonly string[] = COMMIT_TRACKER_PREFIXES,
): RegExp => {
  const escaped = prefixes
    .map((prefix) => prefix.trim().toUpperCase())
    .filter((prefix) => prefix.length > 0)
    .map((prefix) => prefix.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&"));
  return new RegExp(`\\b(?:${escaped.join("|")})-\\d+\\b`, "gu");
};

/** The parsed header parts, or a classified shape failure. */
type ParsedHeader = {
  readonly type: string;
  readonly scope: string | undefined;
  readonly breaking: boolean;
  readonly description: string;
};

const parseHeader = (subject: string): ParsedHeader | undefined => {
  const match = HEADER.exec(subject);
  if (match === null) return undefined;
  return {
    type: match[1] as string,
    scope: match[3],
    breaking: match[4] === "!",
    description: match[5] as string,
  };
};

/** One validation input: the draft, the computed skeleton, and lint facts. */
export type CommitMessageValidationInput = {
  readonly draft: CommitMessageDraft;
  readonly skeleton: CommitSkeleton;
  readonly requiresBody: boolean;
  readonly commitlint?: CommitlintOutcome;
  /** The declared tracker prefixes; absent reads the shipped `GH` set. */
  readonly trackerPrefixes?: readonly string[];
};

/** The deterministic validation result: errors are fed back to one retry. */
export type CommitMessageValidation = {
  readonly valid: boolean;
  readonly errors: readonly string[];
};

const isCommitType = (value: string): value is CommitType =>
  (COMMIT_TYPES as readonly string[]).includes(value);

/** Validate one candidate message against the computed skeleton and lint. */
export const validateCommitMessage = (
  input: CommitMessageValidationInput,
): CommitMessageValidation => {
  const errors: string[] = [];
  const { draft, skeleton } = input;
  const subject = collapse(draft.subject);
  if (subject.length === 0) errors.push("subject is empty");
  if (subject.length > COMMIT_MAX_SUBJECT_CHARS) {
    errors.push(`subject is ${subject.length} characters; the cap is ${COMMIT_MAX_SUBJECT_CHARS}`);
  }
  const header = parseHeader(subject);
  if (header === undefined) {
    errors.push("subject is not a conventional header `<type>(<scope>): <description>`");
  } else {
    if (!isCommitType(header.type)) errors.push(`type "${header.type}" is not in the allowed list`);
    if (header.type !== skeleton.type) {
      errors.push(`type must be the computed "${skeleton.type}", not "${header.type}"`);
    }
    if (header.scope !== skeleton.scope) {
      errors.push(
        `scope must be the resolved ref "${skeleton.scope}", not "${header.scope ?? ""}"`,
      );
    }
    if (header.breaking !== draft.breaking) {
      errors.push("breaking marker must match the message's breaking flag");
    }
    if (header.description.trim().length === 0) errors.push("subject description is empty");
  }
  if (draft.body !== undefined && draft.body.length > COMMIT_MAX_BODY_CHARS) {
    errors.push(`body is ${draft.body.length} characters; the cap is ${COMMIT_MAX_BODY_CHARS}`);
  }
  if (input.requiresBody && (draft.body === undefined || draft.body.trim().length === 0)) {
    errors.push("a body is required because the pending work spans more than one area");
  }
  const refs =
    `${subject}\n${draft.body ?? ""}`.match(commitTrackerPattern(input.trackerPrefixes)) ?? [];
  const invented = refs.filter((candidate) => candidate !== skeleton.ref);
  if (invented.length > 0) {
    errors.push(
      `invented tracker references are not allowed: ${[...new Set(invented)].join(", ")}`,
    );
  }
  if (input.commitlint?.status === "invalid") {
    errors.push(...input.commitlint.errors);
  }
  return { valid: errors.length === 0, errors };
};

/** Render the atomic message exactly as git receives it. */
export const renderCommitMessage = (draft: CommitMessageDraft): string =>
  draft.body === undefined || draft.body.length === 0
    ? draft.subject
    : `${draft.subject}\n\n${draft.body}`;

/** The deterministic template subject, capped at the subject limit. */
export const templateSubject = (skeleton: CommitSkeleton, summary: string): string => {
  const base = `${skeleton.type}(${skeleton.scope}): ${collapse(summary)}`;
  return base.length <= COMMIT_MAX_SUBJECT_CHARS
    ? base
    : `${base.slice(0, COMMIT_MAX_SUBJECT_CHARS - 1).trimEnd()}…`;
};

/** The deterministic template fallback: no body, breaking defaults false. */
export const templateCommitMessage = (input: {
  readonly skeleton: CommitSkeleton;
  readonly planSummary?: string;
  readonly topPath?: string;
}): CommitMessageDraft => ({
  subject: templateSubject(
    input.skeleton,
    input.planSummary ??
      (input.topPath === undefined ? "update the change workspace" : `update ${input.topPath}`),
  ),
  breaking: input.skeleton.breaking,
});

/**
 * Render the declared repair trailer lines (GH-434 AC-F5-3).
 *
 * The values are caller-supplied; an empty value is a contract failure rather
 * than an invented one, so the fallback names the field and never fabricates.
 */
export const repairTrailerLines = (facts: CommitRepairTrailerFacts): readonly string[] => [
  `Repaired-By: ${facts.repairedBy.trim()}`,
  `Repaired-File: ${facts.repairedFile.trim()}`,
];

/** Append trailer lines to a body, keeping each line intact and LF-framed. */
export const appendTrailerLines = (body: string | undefined, lines: readonly string[]): string => {
  const block = lines.join("\n");
  if (body === undefined || body.trim().length === 0) return block;
  return `${body.replace(/\s+$/u, "")}\n\n${block}`;
};

/** Whether a rendered message still carries both repair trailer lines intact. */
export const hasIntactRepairTrailers = (text: string): boolean =>
  COMMIT_REPAIR_TRAILER_KEYS.every((key) => new RegExp(`^${key}: \\S`, "mu").test(text));
