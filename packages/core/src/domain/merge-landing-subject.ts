/**
 * The pure landing-subject decision (GH-445 F-1..F-5, DM-1..DM-3).
 *
 * One provider-asserted title is evaluated against the repository's
 * Conventional Commit header contract. Two lines are derived from that one
 * title: the **asserted title** (the provider's bytes, used for the
 * byte-identity decision and, when it is transmitted, for its exact bytes) and
 * the **whitespace-normalized candidate** (the asserted title with its edges
 * trimmed and every internal run of Unicode whitespace collapsed to one
 * U+0020 space, used ONLY for header detection and normalization).
 *
 * The split is deliberate: header detection on the asserted bytes would route a
 * leading space or a newline to the fallback, while compliance on the candidate
 * alone would rewrite a compliant internal double space, transmit an
 * over-length asserted line that only collapses under the bound, or transmit a
 * multi-line title as compliant. Compliance is always measured on the asserted
 * line; the candidate is only the repair input.
 *
 * Runtime-neutral by construction: no clock, randomness, locale oracle,
 * environment, filesystem, network, or spawned process. One linear pass over
 * the title, so the same inputs always produce the same subject or refusal.
 */
import {
  COMMIT_TYPES,
  MERGE_LANDING_SUBJECT_REFUSAL_REASONS,
  type MergeLandingSubjectRefusalReason,
} from "#contracts";

/**
 * The closed header-relevant rule set of the repository's installed
 * `@commitlint/config-conventional` (GH-445 DEC-1, AS-11): the eight rules that
 * can fire on a single-line header, plus the one landing-subject requirement
 * the engine does not have (a landing subject is one line).
 *
 * The values are the engine's exact semantics, not a literal reading of the
 * rule names: `subject-case` short-circuits unless the description begins with
 * a cased letter and strips quoted content only after that guard,
 * `subject-full-stop` exempts a header whose last three characters are `...`
 * and a header that ends at its own colon separator, and an empty scope is a
 * scope the parser reads as absent.
 */
export const LANDING_SUBJECT_CONTRACT = {
  /** `header-max-length`: maximum whole-header length in UTF-16 code units. */
  headerMaxLength: 100,
  /** `header-trim`: the asserted title must equal its own trimmed form. */
  headerTrim: "always",
  /** `subject-case`: forbidden case transforms, or an empty result/digit lead. */
  subjectCase: {
    when: "never",
    value: ["sentence-case", "start-case", "pascal-case", "upper-case"],
  },
  /** `subject-empty`: never empty. */
  subjectEmpty: "never",
  /** `subject-full-stop`: never a single trailing full stop. */
  subjectFullStop: { when: "never", value: "." },
  /** `type-case`: always lower case. */
  typeCase: { when: "always", value: "lower-case" },
  /** `type-empty`: never empty. */
  typeEmpty: "never",
  /** `type-enum`: the one production vocabulary, never a second list. */
  typeEnum: COMMIT_TYPES,
  /** The landing-subject requirement the engine does not have (DM-1). */
  oneLine: "always",
} as const;

/** One rule a landing subject can violate, named as the engine names it. */
export type LandingSubjectViolation =
  | "header-max-length"
  | "header-trim"
  | "one-line"
  | "subject-case"
  | "subject-empty"
  | "subject-full-stop"
  | "type-case"
  | "type-empty"
  | "type-enum";

/** The parsed parts of a contract header. */
export type LandingHeader = {
  readonly type: string;
  /** Absent when the line carries no parenthesized scope, including `()`. */
  readonly scope: string | undefined;
  readonly breaking: boolean;
  readonly description: string;
};

/**
 * The outcome of the two-line evaluation, without the fallback bytes:
 * `unchanged` (the asserted bytes are compliant), `normalized` (the repaired
 * candidate), `fallback` (no usable title or no contract header), or `refused`
 * with one closed reason. `violations` names what the asserted line broke.
 */
export type LandingSubjectEvaluation =
  | {
      readonly kind: "unchanged";
      readonly subject: string;
      readonly violations: readonly LandingSubjectViolation[];
    }
  | {
      readonly kind: "normalized";
      readonly subject: string;
      readonly violations: readonly LandingSubjectViolation[];
    }
  | { readonly kind: "fallback"; readonly violations: readonly [] }
  | {
      readonly kind: "refused";
      readonly reason: MergeLandingSubjectRefusalReason;
      readonly violations: readonly LandingSubjectViolation[];
    };

/** The decided landing subject or the closed refusal reason. */
export type LandingSubjectDecision =
  | { readonly kind: "unchanged"; readonly subject: string }
  | { readonly kind: "normalized"; readonly subject: string }
  | { readonly kind: "fallback"; readonly subject: string }
  | { readonly kind: "refused"; readonly reason: MergeLandingSubjectRefusalReason };

/** The engine-compatible header grammar: the shared parse plus an empty scope. */
const LANDING_HEADER = /^([a-z]+)(?:\(([^)]*)\))?(!)?: (.+)$/u;
const CASED_START = /^[\p{Ll}\p{Lu}\p{Lt}]/u;
const QUOTED_SPANS = /`.*?`|".*?"|'.*?'/gu;
const WHITESPACE_RUN = /\s+/gu;
const DASH_LOOKALIKE = /[\u2013\u2014]/gu;
const TRAILING_PUNCTUATION = /[,:-]+$/u;
const DIGIT_START = /^\d/u;

const isCommitType = (value: string): boolean =>
  (COMMIT_TYPES as readonly string[]).includes(value);

/**
 * The engine-compatible header parse (GH-445 DEC-11, AS-12).
 *
 * Its only delta from the shared `parseHeader` grammar in
 * `commit-message.ts` is that the scope may be empty, so `feat(): x` is type
 * `feat`, no scope, description `x`. The shared parser is not edited: it serves
 * the commit primitive's different job, where the scope must equal the resolved
 * ref. A type outside the eleven declared values or an uppercase type yields no
 * contract header (the fallback case), never a refusal.
 */
export const parseLandingHeader = (candidate: string): LandingHeader | undefined => {
  const match = LANDING_HEADER.exec(candidate);
  if (match === null) return undefined;
  const type = match[1] ?? "";
  if (!isCommitType(type)) return undefined;
  const rawScope = match[2];
  return {
    type,
    scope: rawScope === undefined || rawScope.length === 0 ? undefined : rawScope,
    breaking: match[3] === "!",
    description: match[4] ?? "",
  };
};

/** Uppercase the first character, matching the engine's `upperFirst`. */
const upperFirst = (value: string): string =>
  value.length === 0 ? "" : `${value.charAt(0).toUpperCase()}${value.slice(1)}`;

/** The engine's word splitter, used only for `start-case` and `pascal-case`. */
const wordsOf = (value: string): readonly string[] =>
  value.match(/[A-Z]?[a-z]+|[A-Z]+(?![a-z])|\d+/gu) ?? [];

/** The engine's `start-case` transform. */
const startCase = (value: string): string =>
  wordsOf(value)
    .map((word) => upperFirst(word.toLowerCase()))
    .join(" ");

/** The engine's `camelCase` transform. */
const camelCase = (value: string): string =>
  wordsOf(value)
    .map((word, index) => (index === 0 ? word.toLowerCase() : upperFirst(word.toLowerCase())))
    .join("");

/** The engine's `pascal-case` transform: `upperFirst(camelCase(input))`. */
const pascalCase = (value: string): string => upperFirst(camelCase(value));

/**
 * Whether `ensureCase` reports the description as written in `transform`.
 * An empty transform or one that begins with a digit is the engine's
 * short-circuit (the rule cannot fire on a description it cannot case).
 */
const matchesCase = (remainder: string, transform: (value: string) => string): boolean => {
  const transformed = transform(remainder);
  if (transformed === "" || DIGIT_START.test(transformed)) return true;
  return transformed === remainder;
};

/**
 * `subject-case` over one description, with the engine's exact order: the guard
 * applies only when the description begins with a cased Unicode letter, and
 * quoted content (backtick, double-quote and single-quote spans) is stripped
 * only after that guard.
 */
const subjectCasePasses = (description: string): boolean => {
  if (!CASED_START.test(description)) return true;
  const remainder = description.replace(QUOTED_SPANS, "").trim();
  return !(
    matchesCase(remainder, upperFirst) ||
    matchesCase(remainder, startCase) ||
    matchesCase(remainder, pascalCase) ||
    matchesCase(remainder, (value) => value.toUpperCase())
  );
};

/**
 * `subject-full-stop` over the whole header, with the engine's exact
 * exemptions: a header ending at its own colon separator, and a header whose
 * last three characters are `...`, do not carry a full stop.
 */
const subjectFullStopPasses = (header: string): boolean => {
  const colonIndex = header.indexOf(":");
  if (colonIndex > 0 && colonIndex === header.length - 1) return true;
  let hasStop = header.length > 0 && header.charAt(header.length - 1) === ".";
  if (header.slice(-3) === "...") hasStop = false;
  return !hasStop;
};

/**
 * The rule names a line breaks when it does not parse as a contract header.
 * Each name is the engine's own, so a routing cell can state what the engine
 * rejects without the predicate claiming a rule set for a line it never
 * evaluates.
 */
const shapeViolations = (asserted: string): readonly LandingSubjectViolation[] => {
  const separator = asserted.indexOf(": ");
  if (separator < 0) return ["type-empty", "subject-empty"];
  const rawType = /^([A-Za-z]+)/u.exec(asserted)?.[1];
  if (rawType === undefined) return ["type-empty", "subject-empty"];
  const violations: LandingSubjectViolation[] = [];
  if (rawType !== rawType.toLowerCase()) violations.push("type-case");
  if (!isCommitType(rawType.toLowerCase())) violations.push("type-enum");
  if (asserted.slice(separator + 2).length === 0) violations.push("subject-empty");
  return violations;
};

/**
 * The five-condition compliance check, measured on the asserted line: no line
 * break, trim-clean, its own header matching the grammar, its own header at
 * most 100 UTF-16 code units before any collapsing, and its own description
 * passing the exact rules.
 */
const assertedViolations = (
  asserted: string,
  parsed: LandingHeader | undefined,
): readonly LandingSubjectViolation[] => {
  // A landing subject is one line by construction (DM-1), whatever the engine
  // accepts as a multi-line message; the one-line rule subsumes every other
  // reading of a line that is not a single header.
  if (/[\r\n]/u.test(asserted)) return ["one-line"];
  const violations: LandingSubjectViolation[] = [];
  if (asserted !== asserted.trim()) violations.push("header-trim");
  if (parsed === undefined) {
    violations.push(...shapeViolations(asserted));
    return violations;
  }
  if (asserted.length > LANDING_SUBJECT_CONTRACT.headerMaxLength) {
    violations.push("header-max-length");
  }
  if (!isCommitType(parsed.type)) violations.push("type-enum");
  if (parsed.description.length === 0) violations.push("subject-empty");
  if (!subjectCasePasses(parsed.description)) violations.push("subject-case");
  if (!subjectFullStopPasses(asserted)) violations.push("subject-full-stop");
  return violations;
};

/** The whitespace-normalized candidate: edges trimmed, every run one U+0020. */
export const normalizeLandingWhitespace = (value: string): string =>
  value.replace(WHITESPACE_RUN, " ").trim();

/** Lowercase the first code point, locale-independently (`toLowerCase`). */
const lowerFirst = (value: string): string => {
  const [first = "", ...rest] = [...value];
  return `${first.toLowerCase()}${rest.join("")}`;
};

type NormalizationResult =
  | { readonly kind: "normalized"; readonly subject: string }
  | { readonly kind: "refused"; readonly reason: MergeLandingSubjectRefusalReason };

/**
 * Normalize one candidate header (DEC-2 step 5): preserve the `type(scope)!:`
 * prefix byte-for-byte, replace only em/en dashes in the description, lowercase
 * its first code point, collapse its whitespace, and cut at the last word
 * boundary inside 100 code units while stripping a trailing `,`, `:` or `-`.
 */
const normalizeCandidate = (candidate: string, header: LandingHeader): NormalizationResult => {
  const prefix = candidate.slice(0, candidate.length - header.description.length);
  if (prefix.length >= LANDING_SUBJECT_CONTRACT.headerMaxLength) {
    return { kind: "refused", reason: "prefix-over-budget" };
  }
  const description = lowerFirst(header.description.replace(DASH_LOOKALIKE, "-"))
    .replace(WHITESPACE_RUN, " ")
    .trim();
  if (description.length === 0) {
    return { kind: "refused", reason: "description-unfittable" };
  }
  const headerText = `${prefix}${description}`;
  if (headerText.length <= LANDING_SUBJECT_CONTRACT.headerMaxLength) {
    return { kind: "normalized", subject: headerText };
  }
  const window = headerText.slice(0, LANDING_SUBJECT_CONTRACT.headerMaxLength + 1);
  let cut = -1;
  for (let index = window.length - 1; index >= prefix.length; index -= 1) {
    if (/\s/u.test(window.charAt(index))) {
      cut = index;
      break;
    }
  }
  if (cut <= prefix.length) {
    return { kind: "refused", reason: "description-unfittable" };
  }
  const truncated = headerText.slice(0, cut).replace(TRAILING_PUNCTUATION, "");
  if (truncated.length <= prefix.length) {
    return { kind: "refused", reason: "description-unfittable" };
  }
  return { kind: "normalized", subject: truncated };
};

/**
 * The two-line landing-subject decision.
 *
 * Order (F-1, DEC-2): (1) absent, empty, or whitespace-only → `fallback`;
 * (2) build the candidate; (3) detect a contract header on the candidate — no
 * header shape, an uppercase type, or a type outside the eleven is `fallback`;
 * (4) evaluate the asserted line for compliance (the five conditions);
 * (5) a compliant asserted title is returned byte-identically; (6) otherwise
 * normalize the candidate and re-evaluate it with the same conditions, refusing
 * only when the result is still non-conforming.
 */
export const evaluateLandingSubject = (
  assertedTitle: string | undefined,
): LandingSubjectEvaluation => {
  if (assertedTitle === undefined || assertedTitle.trim().length === 0) {
    return { kind: "fallback", violations: [] };
  }
  const candidate = normalizeLandingWhitespace(assertedTitle);
  const candidateHeader = parseLandingHeader(candidate);
  if (candidateHeader === undefined) {
    return { kind: "fallback", violations: [] };
  }
  const violations = assertedViolations(assertedTitle, parseLandingHeader(assertedTitle));
  if (violations.length === 0) {
    return { kind: "unchanged", subject: assertedTitle, violations };
  }
  const normalized = normalizeCandidate(candidate, candidateHeader);
  if (normalized.kind === "refused") {
    return { kind: "refused", reason: normalized.reason, violations };
  }
  const normalizedViolations = assertedViolations(
    normalized.subject,
    parseLandingHeader(normalized.subject),
  );
  if (normalizedViolations.length === 0) {
    return { kind: "normalized", subject: normalized.subject, violations };
  }
  return { kind: "refused", reason: "residual-non-conforming", violations };
};

/**
 * Decide the landing subject for one invocation.
 *
 * The delivered fallback `merge(<changeRef>): squash <sourceRef>` is returned
 * byte-for-byte for an absent, empty, or whitespace-only title and for a title
 * whose candidate carries no contract header. The fallback is not normalized
 * and not re-evaluated (DEC-7): its type is outside `type-enum`, which is the
 * change's declared residual, not a claim that it conforms.
 */
export const decideLandingSubject = (input: {
  readonly changeRef: string;
  readonly sourceRef: string;
  readonly title?: string;
}): LandingSubjectDecision => {
  const evaluation = evaluateLandingSubject(input.title);
  switch (evaluation.kind) {
    case "unchanged":
      return { kind: "unchanged", subject: evaluation.subject };
    case "normalized":
      return { kind: "normalized", subject: evaluation.subject };
    case "refused":
      return { kind: "refused", reason: evaluation.reason };
    case "fallback":
      return {
        kind: "fallback",
        subject: `merge(${input.changeRef}): squash ${input.sourceRef}`,
      };
  }
};

/**
 * Validate one `landingSubjectReason` token at the rendering site, mirroring
 * `assertMergeRefusalOperation`: a declared token is returned, an
 * out-of-vocabulary token throws a rendering failure, and an absent token stays
 * absent. The value never reaches `error.summary` unchecked.
 */
export const assertLandingSubjectReason = (
  token: string | undefined,
): MergeLandingSubjectRefusalReason | undefined => {
  if (token === undefined) return undefined;
  const member = MERGE_LANDING_SUBJECT_REFUSAL_REASONS.find((candidate) => candidate === token);
  if (member !== undefined) return member;
  throw new Error(
    `merge refusal rendering: landing-subject reason "${token}" is outside the closed vocabulary`,
  );
};
