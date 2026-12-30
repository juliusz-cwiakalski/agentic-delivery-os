/**
 * The typed change-contract identity (GH-435 F-1, F-2, F-3; DM-1, DM-2, DM-8).
 *
 * Runtime-neutral by construction: types plus `as const` data only. The stored
 * file is `chg-<ref>-contract.yaml` under the declared contract schema identity;
 * YAML arrives through an injected port in the pure domain, and the compact
 * stored form is a declared set of rules the lint composes in a later phase.
 */

import type { CommitType } from "./commit.js";
import type { ContextBundleRole, ContextBundleSection } from "./context-bundle.js";
import type { DeliveryStaticCheckId } from "./gate-tier.js";

/** The contract document schema name: the stable part of its identity (DM-1). */
export const CONTRACT_SCHEMA_NAME = "change.contract" as const;

/** The contract document schema version, additive over its name (DM-1). */
export const CONTRACT_SCHEMA_VERSION = "v1" as const;

/** The contract document schema identifier carried by every write (DM-1). */
export const CONTRACT_SCHEMA_ID = `${CONTRACT_SCHEMA_NAME}.${CONTRACT_SCHEMA_VERSION}` as const;

/** The change-folder store file suffix: `chg-<ref>-contract.yaml` (DM-1). */
export const CONTRACT_FILE_SUFFIX = "-contract.yaml" as const;

/** The change-folder store name pattern for one ref (DM-1). */
export const CONTRACT_FILE_PATTERN = "^chg-[A-Za-z]+-[0-9]+-contract\\.yaml$" as const;

/** The seven typed section names, in stored order (DM-2, Appendix B). */
export const CONTRACT_SECTIONS = [
  "goal",
  "criteria",
  "facts",
  "decisions",
  "proofs",
  "work",
  "flags",
] as const;

/** One typed section name. */
export type ContractSection = (typeof CONTRACT_SECTIONS)[number];

/** The declared header keys (DM-1). `milestone` is required only when the ticket carries one. */
export const CONTRACT_HEADER_KEYS = [
  "schemaVersion",
  "changeRef",
  "revision",
  "generatedBy",
  "title",
  "kind",
  "changeType",
  "deliveryRequest",
  "squash",
  "milestone",
] as const;

/** The header keys a canonical file always carries. */
export const CONTRACT_REQUIRED_HEADER_KEYS = [
  "schemaVersion",
  "changeRef",
  "revision",
  "generatedBy",
  "title",
  "kind",
] as const;

/** The closed root key set: header, the seven sections and the declared notes. */
export const CONTRACT_ROOT_KEYS = [...CONTRACT_HEADER_KEYS, ...CONTRACT_SECTIONS, "notes"] as const;

/** The six declared change kinds (DM-1). */
export const CONTRACT_KINDS = [
  "fix",
  "feature",
  "refactor",
  "behavior-change",
  "docs",
  "infra",
] as const;

/** One declared change kind. */
export type ContractKind = (typeof CONTRACT_KINDS)[number];

/**
 * The declared delivery change type: the conventional-commit vocabulary
 * `COMMIT_TYPES` reused once, never a second list (GH-496).
 */
export type ContractChangeType = CommitType;

/** The pull-request title and description the contract declares once (GH-496). */
export type ContractDeliveryRequest = {
  readonly title: string;
  readonly description: string;
  /**
   * The additive closing declaration (GH-521 API-6): `Closes` is emitted only
   * when this is `true`; the default is `false` and `Refs` is always present.
   */
  readonly closes?: boolean;
};

/** The squash landing title and message the contract declares once (GH-496). */
export type ContractSquash = {
  readonly commitTitle: string;
  readonly commitMessage: string;
};

/** The delivery-request title bound: 100 UTF-16 code units (GH-496). */
export const CONTRACT_DELIVERY_TITLE_MAX = 100 as const;

/** The description and squash-message bound: 16 384 UTF-16 code units (GH-496). */
export const CONTRACT_DELIVERY_TEXT_MAX = 16_384 as const;

/**
 * The delivery header keys a creation must declare once it records
 * `deliveryMetadata: declared` (GH-496, AC-11): `squash` stays optional.
 */
export const CONTRACT_REQUIRED_DELIVERY_KEYS = ["changeType", "deliveryRequest"] as const;

/** The eight enumerated flags (DM-2, Appendix B). */
export const CONTRACT_FLAGS = [
  "contract",
  "environment-bound",
  "first-of-a-kind",
  "thin-coverage",
  "security",
  "data",
  "irreversible",
  "protected-path",
] as const;

/** One declared flag. */
export type ContractFlag = (typeof CONTRACT_FLAGS)[number];

/** The four flags the PM removes only with a `VFACT-` (F-2). */
export const CONTRACT_PM_REMOVABLE_FLAGS = [
  "contract",
  "environment-bound",
  "first-of-a-kind",
  "thin-coverage",
] as const;

/** The four flags removed only after the owner's answer to a gate (F-2). */
export const CONTRACT_OWNER_FLAGS = ["security", "data", "irreversible", "protected-path"] as const;

/** The three fact check kinds (DM-2). */
export const CONTRACT_FACT_CHECK_KINDS = ["read", "command", "version"] as const;

/** One fact check kind. */
export type ContractFactCheckKind = (typeof CONTRACT_FACT_CHECK_KINDS)[number];

/** The closed work-phase executor enum; absent reads `coder` (AC-F1-11, DM-2). */
export const CONTRACT_EXECUTORS = ["coder", "doc-syncer", "acceptance-author"] as const;

/** One declared work-phase executor. */
export type ContractExecutor = (typeof CONTRACT_EXECUTORS)[number];

/** The effective executor of a phase that declares none (AC-F1-11). */
export const CONTRACT_DEFAULT_EXECUTOR = "coder" as const;

/** The contract byte cap: 256 KiB, refused and never truncated (AC-F1-3, NFR-8). */
export const CONTRACT_MAX_BYTES = 256 * 1024;

/** The delivered open-items cap, unchanged by this change (AC-F1-3, NFR-8). */
export const CONTRACT_OPEN_ITEMS_MAX_BYTES = 128 * 1024;

/** A contract holds at most three notes (DM-1, AC-F1-4). */
export const CONTRACT_MAX_NOTES = 3;

/** One path-sync list holds at most 32 entries (GH-526 DEC-03). */
export const CONTRACT_PATH_SYNC_MAX_ENTRIES = 32;

/** The lint's nine ordered steps (Appendix C, AC-F4-1). */
export const CONTRACT_LINT_STEP_IDS = [
  "parse-and-schema",
  "identifiers",
  "proof-join",
  "paths",
  "commands",
  "secrets",
  "shape",
  "provenance",
  "measures",
] as const;

/** One declared lint step. */
export type ContractLintStep = (typeof CONTRACT_LINT_STEP_IDS)[number];

/** The four compact stored-form rules of decision 43 (Appendix H, AC-G1-13). */
export const CONTRACT_COMPACT_RULE_IDS = [
  "path-one-line",
  "step-inherits-paths",
  "command-defined-once",
  "fact-and-decision-two-lines",
] as const;

/** One compact-form rule identifier. */
export type ContractCompactRule = (typeof CONTRACT_COMPACT_RULE_IDS)[number];

/** A path's access value (compact rule 1). */
export const CONTRACT_ACCESS_VALUES = ["read", "write"] as const;

/** A path's edit value (compact rule 1). */
export const CONTRACT_EDIT_VALUES = ["add", "modify", "delete"] as const;

/** The default access a bare path means (compact rule 1). */
export const CONTRACT_DEFAULT_ACCESS = "write" as const;

/** The default edit a bare path means (compact rule 1). */
export const CONTRACT_DEFAULT_EDIT = "modify" as const;

/** The only lock escalation a contract path may declare (GH-439 API-2, DEC-02). */
export const CONTRACT_PATH_LOCK_VALUES = ["hard"] as const;

/** One declared access value. */
export type ContractAccess = (typeof CONTRACT_ACCESS_VALUES)[number];

/** One declared edit value. */
export type ContractEdit = (typeof CONTRACT_EDIT_VALUES)[number];

/** The only declared lock escalation value: a contract never demotes to soft. */
export type ContractPathLock = (typeof CONTRACT_PATH_LOCK_VALUES)[number];

/** A command's declared origin (F-6). */
export const CONTRACT_COMMAND_ORIGINS = ["tracker", "author", "tool"] as const;

/**
 * The upper bound of a contract command's optional timeoutMs (GH-669): the
 * declaration is a positive integer in 1..600000 ms and absent leaves the
 * command-policy default of 120000 ms.
 */
export const CONTRACT_COMMAND_TIMEOUT_MS_MAX = 600_000 as const;

/** One declared command origin. */
export type ContractCommandOrigin = (typeof CONTRACT_COMMAND_ORIGINS)[number];

/** The prefix a criterion carries. */
export const CONTRACT_CRITERION_PREFIX = "AC-" as const;

/** The prefix a proof obligation carries. */
export const CONTRACT_PROOF_PREFIX = "PROOF-" as const;

/** The prefix a verified fact carries. */
export const CONTRACT_FACT_PREFIX = "VFACT-" as const;

/** The prefix a taken decision carries. */
export const CONTRACT_DECISION_PREFIX = "DEC-" as const;

/** The prefix an open question carries. */
export const CONTRACT_QUESTION_PREFIX = "OQ-" as const;

/** The prefix a risk carries. */
export const CONTRACT_RISK_PREFIX = "RSK-" as const;

/** The prefix a non-goal carries. */
export const CONTRACT_NON_GOAL_PREFIX = "NG-" as const;

/** The prefix an interface item carries. */
export const CONTRACT_INTERFACE_PREFIX = "API-" as const;

/** The prefix a work phase carries; a step is `PH-<nn>-S<nn>` (DM-3, AC-F3-4). */
export const CONTRACT_PHASE_PREFIX = "PH-" as const;

/** The literal a milestone takes only under the existing exemption (DEC-21). */
export const CONTRACT_MILESTONE_NONE = "none" as const;

/** A normalized path entry: the effective access and edit are always present. */
export type ContractPath = {
  readonly path: string;
  readonly access: ContractAccess;
  readonly edit: ContractEdit;
  /** Optional escalation to `hard`; absent inherits the configured class. */
  readonly lock?: ContractPathLock;
  /** Required non-empty reason whenever `lock` is declared. */
  readonly lockReason?: string;
};

/** A command specification a contract or a repository gate defines once (compact rule 3). */
export type ContractCommandSpec = {
  readonly argv: readonly string[];
  readonly cwd: string;
  readonly expect?: { readonly exit: number };
  readonly origin: ContractCommandOrigin;
  /** The CI job the command mirrors, by its name in the CI configuration (GH-438 API-5). */
  readonly mirrors?: string;
  /** Optional bounded command timeout in milliseconds (1..600000, GH-669). */
  readonly timeoutMs?: number;
};

/** A command slot: a definition, a citation of a contract definition, or a repository gate. */
export type ContractCommandSlot =
  | { readonly kind: "spec"; readonly spec: ContractCommandSpec }
  | { readonly kind: "cite"; readonly name: string }
  | { readonly kind: "gate"; readonly name: string };

/** A named contract command definition (compact rule 3). */
export type ContractCommandDefinition = {
  readonly name: string;
  readonly spec: ContractCommandSpec;
};

/** One non-goal. */
export type ContractNonGoal = {
  readonly id: string;
  readonly statement: string;
};

/** One interface item under `goal.scope.interfaces`. */
export type ContractInterfaceItem = {
  readonly id: string;
  readonly surface: string;
  readonly impact: "added" | "modified" | "removed";
  readonly contract: string;
};

/** The goal section (DM-2). */
export type ContractGoal = {
  readonly statement: string;
  readonly docs: readonly string[] | "none";
  readonly scope: {
    readonly in: readonly string[];
    readonly interfaces: readonly ContractInterfaceItem[];
  };
  readonly nonGoals: readonly ContractNonGoal[];
};

/** One table vector of a criterion. */
export type ContractCriterionVector = {
  readonly input: string;
  readonly expected: string;
};

/** One acceptance criterion (DM-2). */
export type ContractCriterion = {
  readonly id: string;
  readonly type: "example" | "property" | "table";
  readonly statement: string;
  readonly vectors?: readonly ContractCriterionVector[];
};

/** A verified fact's check (DM-2). */
export type ContractFactCheck = {
  readonly kind: ContractFactCheckKind;
  readonly target: string | readonly string[];
  readonly observed: string;
};

/** One verified fact (DM-2). */
export type ContractFact = {
  readonly id: string;
  readonly statement: string;
  readonly check: ContractFactCheck;
};

/** One taken decision (DM-2). */
export type ContractDecisionTaken = {
  readonly id: string;
  readonly question: string;
  readonly choice: string;
  readonly why: string;
  readonly consequences: readonly string[];
  readonly status: "accepted" | "superseded";
  readonly record?: string;
};

/** One open question (DM-2). */
export type ContractOpenQuestion = {
  readonly id: string;
  readonly question: string;
  readonly default: string;
  readonly answer?: string;
};

/** One proof obligation (DM-2). */
export type ContractProofObligation = {
  readonly id: string;
  readonly criterion: string;
  readonly establishes: string;
  readonly observable: string;
  readonly predicate: string;
  readonly method: "test" | "command" | "manual";
  readonly notProven: string;
  readonly test?: string;
  readonly command?: ContractCommandSlot;
  readonly expectedOnBase: "red" | "green" | "unknown";
  readonly requiredForMerge: boolean;
  readonly addedBy?: ContractFlag;
};

/** One cited test (DM-2). */
export type ContractProofTest = {
  readonly id: string;
  readonly path: string;
  readonly case: string;
  readonly suiteId?: string;
};

/** The proofs section (DM-2). */
export type ContractProofs = {
  readonly obligations: readonly ContractProofObligation[];
  readonly tests: readonly ContractProofTest[];
};

/** One role's `contextFor` add-on: sections a phase may add or exclude (DEC-21). */
export type ContractContextForRole = {
  readonly include?: readonly ContextBundleSection[];
  readonly exclude?: readonly ContextBundleSection[];
};

/** A phase's per-role `contextFor` add-on map (DEC-21, DEC-02). */
export type ContractContextFor = Readonly<
  Partial<Record<ContextBundleRole, ContractContextForRole>>
>;

/** One work phase (DM-2, DM-3). */
export type ContractWorkPhase = {
  readonly id: string;
  readonly title: string;
  readonly goal: string;
  readonly criteria: readonly string[];
  readonly paths: readonly ContractPath[];
  readonly steps: readonly ContractWorkStep[];
  readonly verify: readonly ContractCommandSlot[];
  readonly dependsOn: readonly string[];
  readonly handsOver: { readonly required: boolean; readonly nextInputs: readonly string[] };
  readonly executor?: ContractExecutor;
  readonly contextFor?: ContractContextFor;
};

/** One work step (DM-2, DM-3). */
export type ContractWorkStep = {
  readonly id: string;
  readonly action: string;
  readonly paths?: readonly ContractPath[];
  readonly verify: readonly ContractCommandSlot[];
  readonly cites?: readonly string[];
};

/** One explicit not-affected answer for a pinning path (GH-544 DEC-02). */
export type ContractImpactAnswer = {
  readonly path: string;
  readonly reason: string;
};

/** The work section (DM-2). */
export type ContractWork = {
  readonly phases: readonly ContractWorkPhase[];
  readonly commands?: readonly ContractCommandDefinition[];
  readonly impactAnswers?: readonly ContractImpactAnswer[];
  /**
   * The optional ordered subset of cheap static checks replacing the default
   * four at delivery completion (GH-581, API-1).
   */
  readonly staticChecks?: readonly DeliveryStaticCheckId[];
};

/** One removed flag proposal with its reason (DM-2). */
export type ContractRemovedFlag = {
  readonly flag: ContractFlag;
  readonly reason: string;
};

/** One risk (DM-2). */
export type ContractRisk = {
  readonly id: string;
  readonly statement: string;
  readonly mitigation: string;
};

/** The flags section (DM-2). */
export type ContractFlags = {
  readonly active: readonly ContractFlag[];
  readonly removed: readonly ContractRemovedFlag[];
  readonly risks: readonly ContractRisk[];
};

/** One declared note: free text with its declared reader or its archive marker (DM-1). */
export type ContractNote = {
  readonly name: string;
  readonly text: string;
  readonly readBy?: readonly string[];
  readonly archived?: true;
};

/** The parsed contract document (DM-1). */
export type ContractDocument = {
  readonly schemaVersion: typeof CONTRACT_SCHEMA_ID;
  readonly changeRef: string;
  readonly revision: number;
  readonly generatedBy: string;
  readonly title: string;
  readonly kind: ContractKind;
  readonly changeType?: ContractChangeType;
  readonly deliveryRequest?: ContractDeliveryRequest;
  readonly squash?: ContractSquash;
  readonly milestone?: string;
  readonly goal: ContractGoal;
  readonly criteria: readonly ContractCriterion[];
  readonly facts: readonly ContractFact[];
  readonly decisions: {
    readonly taken: readonly ContractDecisionTaken[];
    readonly openQuestions: readonly ContractOpenQuestion[];
  };
  readonly proofs: ContractProofs;
  readonly work: ContractWork;
  readonly flags: ContractFlags;
  readonly notes?: readonly ContractNote[];
};

/** The tracker/pm-notes milestone facts the header rule is checked against (AC-F1-1, DEC-21). */
export type ContractMilestoneExpectation = {
  readonly required: boolean;
  readonly expected?: string;
};

/** One typed refusal: a registry code and the field it names. */
export type ContractFailure = {
  readonly code:
    | "change.schema.invalid"
    | "change.budget.exceeded"
    | "change.ref.unresolved"
    | "change.coverage.missing"
    | "change.obligation.unpinned";
  readonly field: string;
  readonly detail: string;
  /** The identifier the refusal names, when the failure is about one item (AC-01). */
  readonly identifier?: string;
};

/** The parse result: the document, or the typed refusals, never a partial value. */
export type ContractParseResult =
  | { readonly ok: true; readonly document: ContractDocument }
  | { readonly ok: false; readonly failures: readonly ContractFailure[] };
