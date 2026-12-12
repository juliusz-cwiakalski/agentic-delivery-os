/**
 * The typed working-state contract (GH-434 F-1, F-2, F-3, F-4, F-5, F-6; DM-1..DM-4).
 *
 * Runtime-neutral by construction: types plus `as const` data only. The store
 * is the tool-written `chg-<ref>-open-items.yaml` in the change folder, the
 * identifier grammar is an injected value (DEC-17), and the generation token is
 * derived from the capsule tail and the stored artifacts (DM-4).
 */

/** The open-items document schema name, the stable part of its identity (DM-1). */
export const CHANGE_OPEN_ITEMS_SCHEMA_NAME = "change.open-items" as const;

/** The open-items document schema version, additive over its name (DM-1). */
export const CHANGE_OPEN_ITEMS_SCHEMA_VERSION = "v1" as const;

/** The open-items document schema identifier carried by every write (DM-1). */
export const CHANGE_OPEN_ITEMS_SCHEMA_ID =
  `${CHANGE_OPEN_ITEMS_SCHEMA_NAME}.${CHANGE_OPEN_ITEMS_SCHEMA_VERSION}` as const;

/** The change-folder store file suffix: `chg-<ref>-open-items.yaml` (F-1). */
export const CHANGE_OPEN_ITEMS_FILE_SUFFIX = "-open-items.yaml" as const;

/** The change-folder store name pattern for one ref (F-1). */
export const CHANGE_OPEN_ITEMS_FILE_PATTERN = "^chg-[A-Za-z]+-[0-9]+-open-items\\.yaml$" as const;

/** The closed header key set of the open-items document (DM-1, DM-3). */
export const CHANGE_OPEN_ITEMS_HEADER_KEYS = [
  "schemaVersion",
  "changeRef",
  "revision",
  "generatedBy",
  "receipt",
] as const;

/** The three open-item list names, in ranked order (DM-1). */
export const CHANGE_OPEN_ITEMS_LISTS = ["blockers", "questions", "decisions"] as const;

/** A blocker record's closed field set (DM-2). */
export const CHANGE_BLOCKER_FIELDS = {
  required: ["ref", "text", "owner", "due", "raisedAt"],
  optional: [],
} as const;

/**
 * A question record's closed field set (DM-2).
 *
 * `default` and `expires` are present together on a question and absent
 * together on an owner gate: the gate has no default and cannot expire.
 */
export const CHANGE_QUESTION_FIELDS = {
  required: ["ref", "text", "owner", "askedAt"],
  optional: ["oq", "expires", "default", "answer", "answeredAt"],
} as const;

/** A decision record's closed field set (DM-2). */
export const CHANGE_DECISION_FIELDS = {
  required: ["ref", "text", "owner", "due", "raisedAt"],
  optional: ["cites"],
} as const;

/** The per-list record field sets, keyed by list name (DM-2). */
export const CHANGE_OPEN_ITEM_FIELDS = {
  blockers: CHANGE_BLOCKER_FIELDS,
  questions: CHANGE_QUESTION_FIELDS,
  decisions: CHANGE_DECISION_FIELDS,
} as const;

/** One open-items list name. */
export type ChangeOpenItemsList = (typeof CHANGE_OPEN_ITEMS_LISTS)[number];

/** The receipt's closed key set: the last applied key and its bounded result (DM-3). */
export const CHANGE_RECEIPT_KEYS = ["key", "outcome"] as const;

/** The closed receipt outcomes a replay returns (DM-3). */
export const CHANGE_RECEIPT_OUTCOMES = ["applied"] as const;

/** The `gen-<n>` state-generation shape (DM-4, appendix B). */
export const CHANGE_GENERATION_PATTERN = "^gen-[a-f0-9]{16}$" as const;

/** The generation token prefix (DM-4). */
export const CHANGE_GENERATION_PREFIX = "gen-" as const;

/** The idempotency-key shape: `idem-` plus a bounded hex digest (DEC-5). */
export const CHANGE_IDEMPOTENCY_KEY_PATTERN = "^idem-[a-f0-9]{16,64}$" as const;

/** The per-change lock retry budget: 8 attempts at 25 ms (DEC-3, NFR-2). */
export const CHANGE_LOCK_MAX_ATTEMPTS = 8 as const;
export const CHANGE_LOCK_RETRY_MS = 25 as const;

/** A lock older than this window is reported with its age, never stolen (DEC-3). */
export const CHANGE_LOCK_STALENESS_MS = 10 * 60 * 1000;

/** The open-items byte cap (AC-F1-3, NFR-1). */
export const CHANGE_OPEN_ITEMS_MAX_BYTES = 128 * 1024;

/** The closed repair-outcome vocabulary (F-5, DEC-13). */
export const CHANGE_REPAIR_OUTCOMES = [
  "canonical",
  "formatting-only",
  "value-change",
  "unparseable",
] as const;

/** The reference kinds the open items may cite (PH- due dates, DEC- decisions). */
export const CHANGE_REFERENCE_PREFIXES = ["PH", "DEC"] as const;

/** The eight `change` refusal codes (spec §8.5). */
export const CHANGE_ERROR_CODES = [
  "change.file.diverges",
  "change.canonical.diverges",
  "change.schema.invalid",
  "change.revision.stale",
  "change.generation.stale",
  "change.lock.busy",
  "change.repair.unsafe",
  "change.repair.not-needed",
] as const;

/** One declared `change` refusal code. */
export type ChangeErrorCode = (typeof CHANGE_ERROR_CODES)[number];

/** One repair outcome. */
export type ChangeRepairOutcome = (typeof CHANGE_REPAIR_OUTCOMES)[number];

/** The `--open-items` lint target's two verdict codes (F-5). */
export const CHANGE_OPEN_ITEMS_LINT_CODES = [
  "change.schema.invalid",
  "change.canonical.diverges",
] as const;

/** One open-items lint verdict code. */
export type ChangeOpenItemsLintCode = (typeof CHANGE_OPEN_ITEMS_LINT_CODES)[number];

/**
 * One register row projected into the injected grammar value (DEC-17, F-6).
 *
 * The delivered register loader parses the register document once and hands
 * these row facts to the CLI edge, which maps them to this value. The pure
 * domain validates against it and performs no I/O and no second parse.
 */
export type ChangeRegisterGrammarRow = {
  readonly prefix: string;
  readonly bodyStyle: "slug" | "numeric";
  readonly widths: readonly number[];
  readonly scoped: boolean;
  /**
   * The row's declared homes. Allocation reads the scope values from here; the
   * register remains the only source (DEC-17, AC-F3-1).
   */
  readonly homes?: readonly { readonly scope: string; readonly allocator: string }[];
  /** The declared allocation width; absent reads the smallest accepted width. */
  readonly allocationWidth?: number;
  /** The row's register status; absent reads `active`. */
  readonly status?: string;
  /** Whether the tool may mint this prefix; absent reads true. */
  readonly allocatable?: boolean;
};

/** The injected identifier-grammar contract value (DEC-17). */
export type ChangeRegisterGrammar = {
  readonly schemaVersion: string;
  readonly separator: string;
  readonly prefixPattern: string;
  readonly segmentPattern: string;
  readonly numericPattern: string;
  readonly casePolicy: string;
  readonly rows: readonly ChangeRegisterGrammarRow[];
};

/** One blocker record (DM-2). */
export type ChangeBlockerItem = {
  readonly ref: number;
  readonly text: string;
  readonly owner: string;
  readonly due: string;
  readonly raisedAt: string;
};

/** One question or owner-gate record (DM-2). */
export type ChangeQuestionItem = {
  readonly ref: number;
  readonly text: string;
  readonly owner: string;
  readonly askedAt: string;
  readonly oq?: string;
  readonly expires?: string;
  readonly default?: string;
  readonly answer?: string;
  readonly answeredAt?: string;
};

/** One decision record (DM-2). */
export type ChangeDecisionItem = {
  readonly ref: number;
  readonly text: string;
  readonly owner: string;
  readonly due: string;
  readonly raisedAt: string;
  readonly cites?: readonly string[];
};

/** The bounded write receipt carried in the header (DM-3). */
export type ChangeReceipt = {
  readonly key: string;
  readonly outcome: (typeof CHANGE_RECEIPT_OUTCOMES)[number];
};

/** The parsed open-items document (DM-1). */
export type ChangeOpenItemsDocument = {
  readonly schemaVersion: typeof CHANGE_OPEN_ITEMS_SCHEMA_ID;
  readonly changeRef: string;
  readonly revision: number;
  readonly generatedBy: string;
  readonly receipt?: ChangeReceipt;
  readonly blockers: readonly ChangeBlockerItem[];
  readonly questions: readonly ChangeQuestionItem[];
  readonly decisions: readonly ChangeDecisionItem[];
};

/**
 * The canonical rename target the transaction writes (F-4).
 *
 * A same-directory temporary is renamed over it, so the rename is the only
 * visibility step and a refusal leaves every byte unchanged.
 */
export type ChangeStoreTarget = {
  readonly changeRef: string;
  readonly folder: string;
  readonly file: string;
};

/** The parsed-artifact digest set the generation folds (DM-4). */
export type ChangeGenerationInput = {
  readonly changeRef: string;
  readonly eventCount: number;
  readonly tailEventKey?: string;
  readonly artifacts: readonly { readonly name: string; readonly contentHash: string }[];
};

/** The successful typed-write report (spec §10). */
export type ChangeWriteReport = {
  readonly changeRef: string;
  readonly file: string;
  /**
   * The landed commit identity. Absent on an idempotency replay: the receipt
   * records `{key, outcome}`, and the replay derives the revision and generation
   * from the unchanged file; the commit identity is not part of the receipt
   * (DM-3).
   */
  readonly commitSha?: string;
  readonly revisionBefore: number;
  readonly revisionAfter: number;
  readonly generationBefore: string;
  readonly generationAfter: string;
  readonly idempotencyKey: string;
  readonly lintVerdict: "clean";
  readonly replayed: boolean;
};

/** One worker role a classified write records (DEC-2, AC-F2-3, AC-F2-6). */
export const CHANGE_WRITER_ROLES = [
  "pm",
  "owner",
  "coder",
  "contract-author",
  "acceptance-author",
] as const;

/** One declared writer role. */
export type ChangeWriterRole = (typeof CHANGE_WRITER_ROLES)[number];

/** The `change.classified` payload key set (EVT-CHANGE-CLASSIFIED). */
export const CHANGE_CLASSIFIED_PAYLOAD_FIELDS = {
  required: ["flag", "reason"],
  optional: ["reference", "changeRef", "flags", "revision"],
} as const;

/** The `contract.written` payload key set (EVT-CONTRACT-WRITTEN). */
export const CONTRACT_WRITTEN_PAYLOAD_FIELDS = {
  required: ["revision", "sections", "reason", "throughCommand"],
  optional: ["allocations", "aliases", "deliveryMetadata", "storedIds"],
} as const;
