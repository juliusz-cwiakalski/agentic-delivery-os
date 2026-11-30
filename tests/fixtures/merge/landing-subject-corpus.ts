/**
 * The canonical landing-subject corpus and constants (GH-445 AC-NFR-6-1).
 *
 * One case per declared header rule plus the named cells of the specification:
 * the exact `2e00eb268` subject, the 100/101-code-unit boundary pair, the
 * raw-101/candidate-100 split, the leading-space, trailing-space and newline
 * cells, the empty scope, the engine exceptions, one rejected and one uppercase
 * type, and one case per declared type. The floor is a floor (`>= 25`), never an
 * equality, so adding a case never breaks the contract.
 *
 * Each case carries the raw asserted line, its whitespace-normalized candidate,
 * a mode, the predicate's declared outcome, and the engine verdict the case is
 * compared against. The engine is the oracle; these expectations are its record.
 */

/** The exact failing subject of `2e00eb268` (121 UTF-16 code units). */
export const ASSERTED_FAILING_SUBJECT =
  "feat(GH-412): M4-S41 parallel lanes — a lease per lane, a per-repository cap, admission, and sync before the pull request";

/** Its declared normalized form (97 UTF-16 code units). */
export const NORMALIZED_SUBJECT =
  "feat(GH-412): m4-S41 parallel lanes - a lease per lane, a per-repository cap, admission, and sync";

/** The one fixed landing message (never changed by this contract). */
export const FIXED_LANDING_MESSAGE = "Landed by the delivery lifecycle merge primitive.";

/** The in-process harness fallback for `GH-301`. */
export const HARNESS_FALLBACK_SUBJECT = "merge(GH-301): squash feat/GH-301/merge";

/** The production-composition fallback for `GH-293`. */
export const PRODUCTION_FALLBACK_SUBJECT =
  "merge(GH-293): squash feat/GH-293/engine-first-operations";

/** The new refusal identity. */
export const LANDING_SUBJECT_UNUSABLE = "merge.landing-subject-unusable";

/** The closed three-token refusal reason vocabulary. */
export const REFUSAL_REASON_TOKENS = [
  "prefix-over-budget",
  "description-unfittable",
  "residual-non-conforming",
] as const;

/** The shared prefix of the boundary and truncation fixtures (12 code units). */
export const CORPUS_PREFIX = "feat(GH-1): ";

/** The whitespace-normalized candidate of one asserted title. */
export const candidateOf = (asserted: string): string => asserted.replace(/\s+/gu, " ").trim();

export type CorpusMode = "agreement" | "routing" | "predicate-only";

export type CorpusPredicateKind = "unchanged" | "normalized" | "fallback" | "refused";

export type CorpusEngineVerdict = {
  readonly valid: boolean;
  readonly rules: readonly string[];
};

export type LandingSubjectCorpusCase = {
  readonly id: string;
  readonly note: string;
  readonly asserted: string;
  readonly candidate: string;
  readonly mode: CorpusMode;
  readonly predicate: {
    readonly kind: CorpusPredicateKind;
    readonly violations: readonly string[];
    readonly reason?: string;
    /** The expected normalized subject when the predicate repairs the title. */
    readonly subject?: string;
  };
  /** The engine verdict the mode compares against (candidate for agreement). */
  readonly engine: CorpusEngineVerdict;
  /**
   * The engine verdict on the raw asserted line, for the candidate-versus-
   * asserted cells and the routing cells (which have no predicate rule set).
   */
  readonly engineAsserted?: CorpusEngineVerdict;
};

const agreementCase = (
  id: string,
  note: string,
  asserted: string,
  predicate: LandingSubjectCorpusCase["predicate"],
  engine: CorpusEngineVerdict,
): LandingSubjectCorpusCase => ({
  id,
  note,
  asserted,
  candidate: candidateOf(asserted),
  mode: "agreement",
  predicate,
  engine,
});

const valid = { valid: true, rules: [] as const };
const invalid = (...rules: readonly string[]): CorpusEngineVerdict => ({ valid: false, rules });

/** Boundary members `feat(GH-1): ` + 88 / 89 lowercase characters. */
export const BOUNDARY_100 = `${CORPUS_PREFIX}${"a".repeat(88)}`;
export const BOUNDARY_101 = `${CORPUS_PREFIX}${"a".repeat(89)}`;

/** The raw-101/candidate-100 split: a two-character whitespace run. */
export const SPLIT_DOUBLE_SPACE = `${CORPUS_PREFIX}${"a".repeat(43)}  ${"b".repeat(44)}`;
export const SPLIT_TWO_TAB = `${CORPUS_PREFIX}${"a".repeat(43)}\t\t${"b".repeat(44)}`;
export const SPLIT_CANDIDATE = `${CORPUS_PREFIX}${"a".repeat(43)} ${"b".repeat(44)}`;

export const LANDING_SUBJECT_CORPUS: readonly LandingSubjectCorpusCase[] = [
  agreementCase(
    "exact-2e00eb268",
    "the exact failing subject: over the bound and sentence-case",
    ASSERTED_FAILING_SUBJECT,
    {
      kind: "normalized",
      violations: ["header-max-length", "subject-case"],
    },
    invalid("header-max-length", "subject-case"),
  ),
  agreementCase(
    "boundary-100",
    "exactly 100 code units is compliant",
    BOUNDARY_100,
    { kind: "unchanged", violations: [] },
    valid,
  ),
  agreementCase(
    "boundary-101",
    "101 code units is over the bound",
    BOUNDARY_101,
    {
      kind: "refused",
      violations: ["header-max-length"],
      reason: "description-unfittable",
    },
    invalid("header-max-length"),
  ),
  agreementCase(
    "digit-leading",
    "a description that begins with a digit is not case-checked",
    "feat(GH-1): 2 lanes renamed",
    { kind: "unchanged", violations: [] },
    valid,
  ),
  agreementCase(
    "ellipsis",
    "a trailing ... is exempt from subject-full-stop",
    "feat(GH-1): done...",
    { kind: "unchanged", violations: [] },
    valid,
  ),
  agreementCase(
    "ellipsis-sentence",
    "a trailing ... does not exempt subject-case",
    "feat(GH-1): Done...",
    { kind: "normalized", violations: ["subject-case"] },
    invalid("subject-case"),
  ),
  agreementCase(
    "trailing-colon",
    "a description ending in : is not a full stop",
    "feat(GH-1): x:",
    { kind: "unchanged", violations: [] },
    valid,
  ),
  agreementCase(
    "quoted-lead",
    "quoted content is not case-checked before the guard",
    'feat(GH-1): "Start" rest',
    { kind: "unchanged", violations: [] },
    valid,
  ),
  agreementCase(
    "cased-with-quotes",
    "quoted content is stripped only after the cased-letter guard",
    'feat(GH-1): Start "x"',
    { kind: "normalized", violations: ["subject-case"] },
    invalid("subject-case"),
  ),
  agreementCase(
    "trailing-full-stop",
    "a single trailing full stop is refused",
    "feat(GH-1): ends with a full stop.",
    { kind: "refused", violations: ["subject-full-stop"], reason: "residual-non-conforming" },
    invalid("subject-full-stop"),
  ),
  agreementCase(
    "single-full-stop",
    "the spec's x. cell",
    "feat(GH-1): x.",
    { kind: "refused", violations: ["subject-full-stop"], reason: "residual-non-conforming" },
    invalid("subject-full-stop"),
  ),
  agreementCase(
    "empty-scope",
    "an empty scope is a contract header",
    "feat(): x",
    { kind: "unchanged", violations: [] },
    valid,
  ),
  agreementCase(
    "internal-double-space",
    "a compliant internal double space is not header-trim",
    "feat(GH-349): crafted  subject",
    { kind: "unchanged", violations: [] },
    valid,
  ),
  agreementCase(
    "uppercase-scope",
    "there is no scope-case rule",
    "feat(GH-349): keep GH-349 upper case",
    { kind: "unchanged", violations: [] },
    valid,
  ),
  agreementCase(
    "breaking-lowercase",
    "a breaking header is parsed with the preset parserOpts",
    "feat(GH-1)!: breaking change",
    { kind: "unchanged", violations: [] },
    valid,
  ),
  agreementCase(
    "breaking-uppercase",
    "the breaking marker does not exempt subject-case",
    "feat(GH-1)!: Breaking change",
    { kind: "normalized", violations: ["subject-case"] },
    invalid("subject-case"),
  ),
  agreementCase(
    "type-build",
    "one case per declared type: build",
    "build: x",
    { kind: "unchanged", violations: [] },
    valid,
  ),
  agreementCase(
    "type-chore",
    "one case per declared type: chore",
    "chore: x",
    { kind: "unchanged", violations: [] },
    valid,
  ),
  agreementCase(
    "type-ci",
    "one case per declared type: ci",
    "ci: x",
    { kind: "unchanged", violations: [] },
    valid,
  ),
  agreementCase(
    "type-docs",
    "one case per declared type: docs",
    "docs: x",
    { kind: "unchanged", violations: [] },
    valid,
  ),
  agreementCase(
    "type-feat",
    "one case per declared type: feat",
    "feat: x",
    { kind: "unchanged", violations: [] },
    valid,
  ),
  agreementCase(
    "type-fix",
    "one case per declared type: fix",
    "fix: x",
    { kind: "unchanged", violations: [] },
    valid,
  ),
  agreementCase(
    "type-perf",
    "one case per declared type: perf",
    "perf: x",
    { kind: "unchanged", violations: [] },
    valid,
  ),
  agreementCase(
    "type-refactor",
    "one case per declared type: refactor",
    "refactor: x",
    { kind: "unchanged", violations: [] },
    valid,
  ),
  agreementCase(
    "type-revert",
    "one case per declared type: revert",
    "revert: x",
    { kind: "unchanged", violations: [] },
    valid,
  ),
  agreementCase(
    "type-style",
    "one case per declared type: style",
    "style: x",
    { kind: "unchanged", violations: [] },
    valid,
  ),
  agreementCase(
    "type-test",
    "one case per declared type: test",
    "test: x",
    { kind: "unchanged", violations: [] },
    valid,
  ),
  {
    id: "routing-uppercase-type",
    note: "an uppercase type is no contract header; the engine rejects the raw line",
    asserted: "Feat(GH-1): x",
    candidate: candidateOf("Feat(GH-1): x"),
    mode: "routing",
    predicate: { kind: "fallback", violations: [] },
    engine: invalid("type-case", "type-enum"),
    engineAsserted: invalid("type-case", "type-enum"),
  },
  {
    id: "routing-non-contract-type",
    note: "a type outside the eleven is no contract header",
    asserted: "feature(GH-1): x",
    candidate: candidateOf("feature(GH-1): x"),
    mode: "routing",
    predicate: { kind: "fallback", violations: [] },
    engine: invalid("type-enum"),
    engineAsserted: invalid("type-enum"),
  },
  {
    id: "routing-plain-sentence",
    note: "no header shape is no contract header",
    asserted: "a plain sentence about the change",
    candidate: candidateOf("a plain sentence about the change"),
    mode: "routing",
    predicate: { kind: "fallback", violations: [] },
    engine: invalid("subject-empty", "type-empty"),
    engineAsserted: invalid("subject-empty", "type-empty"),
  },
  {
    id: "split-double-space",
    note: "raw 101 / candidate 100: the asserted line is over the bound",
    asserted: SPLIT_DOUBLE_SPACE,
    candidate: SPLIT_CANDIDATE,
    mode: "predicate-only",
    predicate: { kind: "normalized", violations: ["header-max-length"] },
    engine: valid,
    engineAsserted: invalid("header-max-length"),
  },
  {
    id: "split-two-tab",
    note: "raw 101 / candidate 100 with tabs",
    asserted: SPLIT_TWO_TAB,
    candidate: SPLIT_CANDIDATE,
    mode: "predicate-only",
    predicate: { kind: "normalized", violations: ["header-max-length"] },
    engine: valid,
    engineAsserted: invalid("header-max-length"),
  },
  {
    id: "leading-space",
    note: "detected on the candidate, non-compliant as asserted, repaired",
    asserted: " feat(GH-349): leading space",
    candidate: "feat(GH-349): leading space",
    mode: "predicate-only",
    predicate: { kind: "normalized", violations: ["header-trim", "type-empty", "subject-empty"] },
    engine: valid,
    engineAsserted: invalid("header-trim", "subject-empty", "type-empty"),
  },
  {
    id: "trailing-space",
    note: "header-trim is decided on the asserted line",
    asserted: "feat(GH-349): trailing space ",
    candidate: "feat(GH-349): trailing space",
    mode: "predicate-only",
    predicate: { kind: "normalized", violations: ["header-trim"] },
    engine: valid,
    engineAsserted: invalid("header-trim"),
  },
  {
    id: "newline-capitalised",
    note: "the engine accepts the message; the landing subject is one line",
    asserted: "feat(GH-1): Repair\nthe parser",
    candidate: "feat(GH-1): Repair the parser",
    mode: "predicate-only",
    predicate: {
      kind: "normalized",
      violations: ["one-line"],
      subject: "feat(GH-1): repair the parser",
    },
    engine: invalid("subject-case"),
    engineAsserted: invalid("subject-case"),
  },
  {
    id: "newline-lowercase",
    note: "only the one-line rule catches this title; the engine accepts the message",
    asserted: "feat(GH-1): repair\nthe parser",
    candidate: "feat(GH-1): repair the parser",
    mode: "predicate-only",
    predicate: {
      kind: "normalized",
      violations: ["one-line"],
      subject: "feat(GH-1): repair the parser",
    },
    engine: valid,
    engineAsserted: valid,
  },
];
