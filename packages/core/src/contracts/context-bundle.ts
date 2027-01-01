/**
 * The just-in-time context-bundle contract (GH-436 F-1; DEC-01, DEC-02, DEC-16,
 * DEC-22; design pack 05-context-bundles).
 *
 * Runtime-neutral by construction: types plus `as const` data only. A bundle is
 * a deterministic projection of one change's contract for one role at one
 * moment: an ordered set of sections, a missing list, and a header naming the
 * shape, the flags, the role, the phase, the state, the contract revision and
 * the bundle hash. The tool holds the mandatory set per role; a phase may widen
 * it through `contextFor` and may never narrow it (DEC-02).
 */

/** The bundle envelope schema name, the stable part of its identity (DEC-01). */
export const CONTEXT_BUNDLE_SCHEMA_NAME = "delivery.context-bundle" as const;

/** The bundle envelope schema version, additive over its name (DEC-01). */
export const CONTEXT_BUNDLE_SCHEMA_VERSION = "v1" as const;

/** The bundle envelope schema identifier carried by every build (DEC-01). */
export const CONTEXT_BUNDLE_SCHEMA_ID =
  `${CONTEXT_BUNDLE_SCHEMA_NAME}.${CONTEXT_BUNDLE_SCHEMA_VERSION}` as const;

/** The ten roles a bundle is served to; the CEO reads the brief instead (05). */
export const CONTEXT_BUNDLE_ROLES = [
  "pm",
  "contract-author",
  "acceptance-author",
  "coder",
  "pre-code-reader",
  "reviewer",
  "doc-syncer",
  "runner",
  "pr-manager",
  "retrospective",
] as const;

/** One role a bundle is served to. */
export type ContextBundleRole = (typeof CONTEXT_BUNDLE_ROLES)[number];

/** The declared order in which sections are emitted (05, step 6). */
export const CONTEXT_BUNDLE_SECTION_ORDER = [
  "ticket",
  "goal",
  "facts",
  "criteria",
  "decisions",
  "proofs",
  "work",
  "flags",
  "notes",
  "handover",
  "state",
] as const;

/** One bundle section identifier; the same name is the on-demand fetch id. */
export type ContextBundleSection = (typeof CONTEXT_BUNDLE_SECTION_ORDER)[number];

/**
 * The mandatory section set per role, held by the tool (DEC-02, 05).
 *
 * A phase may widen a role's set through `contextFor` and may never remove a
 * mandatory section; an exclusion naming a mandatory section is ignored and
 * disclosed.
 */
export const CONTEXT_BUNDLE_MANDATORY_SECTIONS = {
  pm: ["ticket", "decisions", "flags", "handover", "state", "notes"],
  "contract-author": ["ticket", "facts", "criteria", "decisions", "flags"],
  "acceptance-author": ["ticket", "goal", "criteria", "proofs"],
  coder: ["ticket", "goal", "criteria", "proofs", "work", "flags", "handover"],
  "pre-code-reader": [
    "ticket",
    "goal",
    "facts",
    "criteria",
    "decisions",
    "proofs",
    "work",
    "flags",
  ],
  reviewer: ["ticket", "goal", "criteria", "proofs", "decisions", "flags", "handover"],
  "doc-syncer": ["ticket", "goal", "criteria"],
  runner: ["proofs", "work"],
  "pr-manager": ["ticket", "goal", "criteria", "proofs", "flags"],
  retrospective: ["facts", "criteria", "proofs", "work", "flags", "handover", "state"],
} as const satisfies Readonly<Record<ContextBundleRole, readonly ContextBundleSection[]>>;

/** The bundle shapes, parameterized by the flags and the phase count (05). */
export const CONTEXT_BUNDLE_SHAPES = ["light", "flagged", "phased"] as const;

/** One bundle shape. */
export type ContextBundleShape = (typeof CONTEXT_BUNDLE_SHAPES)[number];

/** The header keys, in declared order (DEC-01). */
export const CONTEXT_BUNDLE_HEADER_KEYS = [
  "shape",
  "flags",
  "role",
  "phase",
  "state",
  "revision",
  "bundle",
] as const;

/** The duplicate-line-share warning target, in percent (DEC-16). */
export const CONTEXT_BUNDLE_DUPLICATE_LINE_SHARE_TARGET = 10 as const;

/** The free-text-words-per-criterion warning target (DEC-16). */
export const CONTEXT_BUNDLE_MAX_WORDS_PER_CRITERION = 40 as const;

/** The warning line per shape, in lines (DEC-16). */
export const CONTEXT_BUNDLE_WARNING_LINES = {
  light: 200,
  flagged: 400,
  phased: 700,
} as const satisfies Readonly<Record<ContextBundleShape, number>>;

/** The bundle identity digest algorithm (DEC-22). */
export const CONTEXT_BUNDLE_HASH_ALGORITHM = "sha256" as const;

/** The `contextFor` field keys a phase may declare (DEC-21). */
export const CONTEXT_BUNDLE_CONTEXT_FOR_KEYS = ["include", "exclude"] as const;

/** The one-block header a bundle carries (DEC-01). */
export type ContextBundleHeader = {
  readonly shape: ContextBundleShape;
  readonly flags: readonly string[];
  readonly role: ContextBundleRole;
  readonly phase?: string;
  readonly state: string;
  readonly revision: number;
  readonly bundle: string;
};

/** One section the role's bundle could not produce, with its reason. */
export type ContextBundleMissingItem = {
  readonly section: ContextBundleSection;
  readonly reason: string;
};

/** The measures computed for every bundle (DEC-16). */
export type ContextBundleMeasures = {
  readonly bytes: number;
  readonly lines: number;
  readonly duplicateLineShare: number;
  readonly wordsPerCriterion: number;
};

/** The warning a bundle over its shape's line carries, and is still served. */
export type ContextBundleWarning = {
  readonly measure: "duplicate-line-share" | "words-per-criterion" | "shape-line";
  readonly sections: readonly ContextBundleSection[];
};

/** The watchlist touch classes a reviewer report carries (GH-438 PH-05, AC-05). */
export const CONTEXT_BUNDLE_WATCHLIST_CATEGORIES = [
  "test",
  "import",
  "test-config",
  "ci-workflow",
  "command",
] as const;

/** One watchlist touch class. */
export type ContextBundleWatchlistCategory = (typeof CONTEXT_BUNDLE_WATCHLIST_CATEGORIES)[number];

/** One changed watchlist path and the obligations it affects (AC-05). */
export type ContextBundleWatchlistTouch = {
  readonly path: string;
  readonly category: ContextBundleWatchlistCategory;
  readonly obligationIds: readonly string[];
};

/** The reviewer bundle's watchlist projection (GH-438 PH-05, AC-05). */
export type ContextBundleWatchlist = {
  readonly touches: readonly ContextBundleWatchlistTouch[];
  readonly ownerGateRequired: boolean;
  readonly ownerGatePaths: readonly string[];
};

/** The three resolved local-state scopes a bundle names for its role (GH-567). */
export type ContextBundleScopes = {
  readonly workstation: string;
  readonly repositoryShared: string;
  readonly changeLocal: string;
};

/** One built bundle: the header, the ordered sections, the missing list and measures. */
export type ContextBundleDocument = {
  readonly schemaVersion: typeof CONTEXT_BUNDLE_SCHEMA_ID;
  readonly header: ContextBundleHeader;
  readonly sections: readonly ContextBundleSection[];
  readonly missing: readonly ContextBundleMissingItem[];
  readonly measures: ContextBundleMeasures;
  readonly warning?: ContextBundleWarning;
  /**
   * The three resolved local-state scopes (GH-567), present only when the
   * build received them: workstation, repository-shared local and the
   * per-change local scratch `<changeFolder>/.local`.
   */
  readonly scopes?: ContextBundleScopes;
  /**
   * The refusal a light coder bundle carries when the card leaves a ticket check
   * without an obligation (AC-07): the uncovered check it names, and no sections
   * are served beside it. Absent on every bundle that covers its ticket.
   */
  readonly refusal?: {
    readonly code: "change.coverage.missing";
    readonly check: string;
    readonly detail: string;
  };
  /**
   * The reviewer watchlist projection (GH-438 PH-05, AC-05): the changed
   * watchlist paths and affected obligations, absent when no diff was read.
   */
  readonly watchlist?: ContextBundleWatchlist;
};
