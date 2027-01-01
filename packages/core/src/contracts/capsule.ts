/**
 * The change-capsule contract (GH-240 F-1, F-4, F-5, F-6, F-8, F-9, F-11, F-12).
 *
 * Runtime-neutral by construction: types plus `as const` data only. The capsule
 * is the existing change folder; it adds an append-only `events.jsonl` and a
 * `candidates/` directory in place. Every vocabulary that the specification
 * pins is declared here exactly once and consumed everywhere else.
 */
import type { TrackerIdentity } from "./tracker-identity.js";

/** The machine schema identifier of one capsule event line (EVT-1, DM-1; GH-546 advances to v5). */
export const CAPSULE_SCHEMA_ID = "delivery.capsule.event.v5" as const;

/**
 * The first delivered v1 envelope identifier, still readable by the v3 reader
 * (EVT-CAPSULE-V3: a v1 capsule is never rewritten and no content is dropped).
 */
export const CAPSULE_LEGACY_SCHEMA_ID = "delivery.capsule.event.v1" as const;

/**
 * The delivered v2 envelope identifier, still readable by the v3 reader
 * (EVT-CAPSULE-V3: a v2 capsule is never rewritten and no content is dropped).
 */
export const CAPSULE_V2_SCHEMA_ID = "delivery.capsule.event.v2" as const;

/**
 * The delivered v3 envelope identifier, still readable by the v5 reader
 * (EVT-CAPSULE-V4: a v3 capsule is never rewritten and no content is dropped).
 */
export const CAPSULE_V3_SCHEMA_ID = "delivery.capsule.event.v3" as const;

/**
 * The delivered v4 envelope identifier, still readable by the v5 reader
 * (GH-546: a v4 capsule is never rewritten and no content is dropped).
 */
export const CAPSULE_V4_SCHEMA_ID = "delivery.capsule.event.v4" as const;

/**
 * The GH-557 additive v6 envelope identifier (AC-06): the pause and resume
 * frames stamp v6 while `CAPSULE_SCHEMA_ID` stays the delivered v5 write
 * identity, so every delivered writer keeps its envelope and the reader
 * accepts v1–v6 with no migration.
 */
export const CAPSULE_V6_SCHEMA_ID = "delivery.capsule.event.v6" as const;

/** The envelope identifiers the v5 reader accepts (EVT-CAPSULE-V4; GH-546; GH-557 adds v6). */
export const CAPSULE_ACCEPTED_SCHEMA_IDS = [
  CAPSULE_LEGACY_SCHEMA_ID,
  CAPSULE_V2_SCHEMA_ID,
  CAPSULE_V3_SCHEMA_ID,
  CAPSULE_V4_SCHEMA_ID,
  CAPSULE_SCHEMA_ID,
  CAPSULE_V6_SCHEMA_ID,
] as const;

/** The capsule contract version carried by the opening event (F-1). */
export const CAPSULE_CONTRACT_VERSION = "delivery.capsule.v1" as const;

/** The append-only event file name inside the change folder (F-1). */
export const CAPSULE_EVENTS_FILE = "events.jsonl" as const;

/** The one-file-per-candidate directory inside the change folder (F-1). */
export const CAPSULE_CANDIDATES_DIRECTORY = "candidates" as const;

/** The exact envelope key set of one capsule event line (DM-1, TC-CAP-002). */
export const CAPSULE_ENVELOPE_KEYS = [
  "schemaId",
  "sequence",
  "eventKey",
  "workItemRef",
  "runId",
  "kind",
  "writer",
  "occurredAt",
  "payload",
] as const;

/** The closed seventeen-kind event vocabulary (Appendix C, DEC-11, DEC-12, GH-438, GH-546). */
export const CAPSULE_EVENT_KINDS = [
  "capsule.opened",
  "phase.transition",
  "commit.landed",
  "gate.outcome",
  "review.verdict",
  "closeout.step",
  "capsule.promotion",
  "capsule.retro-coverage",
  "capsule.compaction-checkpoint",
  "capsule.backfill-gap",
  "capsule.closed",
  // GH-434 appends the two v2 kinds in their declared order (DEC-11, DM-5).
  "change.classified",
  "contract.written",
  // GH-436 appends the two v3 kinds in their declared order (DEC-12, DM-5).
  "step.done",
  "review.finding",
  // GH-438 appends the one v4 kind in its declared position (AC-02, DEC-03).
  "gate.run",
  // GH-546 appends the one v5 kind in its declared position (DEC-02/05).
  "archive.created",
  // GH-557 appends the two v6 kinds in their declared position (AC-06): one
  // lane park episode's pause frame and its resume closure.
  "delivery.paused",
  "delivery.resumed",
] as const;

/** The closed nine-writer vocabulary (Appendix C; GH-434 adds `contract`; GH-436 adds `step` and `review`; GH-546 adds `archive`; GH-557 adds `dispatch`). */
export const CAPSULE_WRITERS = [
  "phase",
  "commit",
  "verify",
  "closeout",
  "contract",
  "step",
  "review",
  "archive",
  // GH-557 adds the ninth writer: the operator stop/resume pause frames.
  "dispatch",
] as const;

/** The declared per-kind payload field sets; unknown keys are invalid (TC-CAP-002). */
export const CAPSULE_PAYLOAD_FIELDS = {
  "capsule.opened": {
    required: ["contractVersion", "workItemRef"],
    optional: [],
  },
  "phase.transition": {
    required: ["phaseId", "operation", "outcome"],
    optional: ["commitIntent", "commitSha"],
  },
  "commit.landed": {
    required: ["commitSha"],
    optional: ["parentSha", "messageSource", "changeRef"],
  },
  "gate.outcome": {
    required: ["gateSet", "headSha", "gates"],
    // GH-520 DEC-01: the declared provenance keys stay optional, so a delivered
    // three-key payload parses unchanged and an undeclared key is still refused.
    // GH-614: elapsedMs and steps are optional lifecycle quality-gates recorder
    // keys, outside the five provenance keys.
    // GH-582 DEC-04: waitSeconds is the sixth optional wait-record key, outside
    // the five provenance keys.
    optional: [
      "tier",
      "productTreeHash",
      "baseTreeHash",
      "toolchainHash",
      "reusedFromSha",
      "elapsedMs",
      "steps",
      "waitSeconds",
    ],
  },
  "review.verdict": {
    required: ["iteration", "verdict"],
    optional: ["artifact"],
  },
  "closeout.step": {
    required: ["stepId", "outcome"],
    optional: ["detail", "filePath", "lineHash", "markerKind", "workItemRef", "trackerIdentity"],
  },
  "capsule.promotion": {
    required: ["id", "class", "decision"],
    optional: ["mode", "home", "reason", "supersedes"],
  },
  "capsule.retro-coverage": {
    required: ["level", "state"],
    optional: ["runId"],
  },
  "capsule.compaction-checkpoint": {
    required: [
      "sessions",
      "sessionCount",
      "workingStateFlushed",
      "eventLogFlushed",
      "unresolvedQuestions",
      "lastVerifiedCommit",
    ],
    optional: ["sessionTruncation", "gap"],
  },
  "capsule.backfill-gap": {
    required: ["state"],
    optional: ["detail"],
  },
  "capsule.closed": {
    required: ["decisionCounts", "eventCount", "digest"],
    optional: [],
  },
  "change.classified": {
    required: ["flag", "reason"],
    optional: ["reference", "changeRef", "flags", "revision"],
  },
  "contract.written": {
    required: ["revision", "sections", "reason", "throughCommand"],
    optional: ["allocations", "aliases", "deliveryMetadata", "storedIds"],
  },
  // GH-436 appends the two v3 payload shapes (DEC-12). `step.done` records the
  // step and its phase; the handover reference names the one committed file.
  "step.done": {
    required: ["step", "phase", "role"],
    optional: ["session", "evidence", "handover", "trackerIdentity"],
  },
  // `review.finding` carries the finding record across its five-status life
  // cycle; the tool allocates the identifier in the event log (03-schemas).
  "review.finding": {
    required: ["id", "status"],
    optional: [
      "category",
      "materiality",
      "nonMaterialReason",
      "path",
      "line",
      "round",
      "raisedBy",
      "summary",
      "cites",
      "ticket",
      "addressed",
      "acceptance",
      "checkableBy",
    ],
  },
  // GH-438 appends the v4 gate.run shape (DEC-03, API-6): every obligation run
  // and mutation leg carries its status, counts, tree, environment and
  // evidence reference, with waiver provenance when a waiver is recorded.
  "gate.run": {
    required: [
      "subject",
      "leg",
      "tree",
      "command",
      "status",
      "counts",
      "durationMs",
      "environment",
      "evidence",
    ],
    optional: [
      "candidate",
      "redKind",
      "mergeBase",
      "obligationDigest",
      "watchlistDigest",
      "origin",
      "result",
      "decisionId",
      "waiverReason",
      "waiverExpiresAt",
      "waiverApprovedBy",
      "reason",
      "faultSet",
      "removal",
    ],
  },
  // GH-546 appends the v5 archive.created shape (DEC-02/05): the archive merge
  // step records one typed outcome with its tag, layer and refusal details.
  "archive.created": {
    required: ["outcome"],
    optional: ["tagName", "targetSha", "layer", "findingClass", "path", "reason", "commitCount"],
  },
  // GH-557 appends the two v6 pause shapes (AC-06): one frame per lane park
  // episode and its operator/window-end/daemon-recovery closure.
  "delivery.paused": {
    required: ["cause", "startedAt", "episodeId"],
    optional: ["until"],
  },
  "delivery.resumed": {
    required: ["episodeId", "endedAt", "resumedBy"],
    optional: ["preservation"],
  },
} as const;

/**
 * The closed lane-episode park causes whose park episodes produce exactly one
 * `delivery.paused` frame (GH-557 AC-06): `liveness-stall` and a queue-entry
 * condition park are deliberately outside the set and write nothing.
 */
export const CAPSULE_PAUSE_EPISODE_CAUSES = [
  "peak-window",
  "quota-exhausted",
  "balance-below-floor",
  "owner-hold",
  "maintenance",
] as const;

export type CapsulePauseEpisodeCause = (typeof CAPSULE_PAUSE_EPISODE_CAUSES)[number];

/** The closed resumed-by vocabulary of the `delivery.resumed` frame (GH-557 AC-04/05). */
export const CAPSULE_PAUSE_RESUMED_BY = ["operator", "window-end", "daemon-recovery"] as const;

export type CapsulePauseResumedBy = (typeof CAPSULE_PAUSE_RESUMED_BY)[number];

/** The capsule caps (NFR-2, D-2). Values live here once; tests read them. */
export const CAPSULE_MAX_EVENTS = 2_000 as const;
export const CAPSULE_MAX_BYTES = 2 * 1024 * 1024;
export const CAPSULE_MAX_EVENT_PAYLOAD_BYTES = 4 * 1024;
export const CAPSULE_MAX_CANDIDATES = 100;
export const CAPSULE_MAX_CANDIDATE_BYTES = 8 * 1024;
export const CAPSULE_MAX_INDEX_LINES = 200;
export const CAPSULE_MAX_RESIDUE_ITEMS = 50;
export const CAPSULE_MAX_DIFF_BYTES = 1024 * 1024;
export const CAPSULE_MAX_DIFF_FILES = 500;
export const CAPSULE_MAX_DIFF_HITS = 200;
export const CAPSULE_MAX_HUMAN_THREADS = 100;
export const CAPSULE_MAX_SESSIONS = 64;
export const CAPSULE_MAX_SESSION_ID_BYTES = 200;
export const CAPSULE_MAX_RESIDUE_FIELD_BYTES = 512;

/** The closed candidate class vocabulary (Appendix C). */
export const CAPSULE_CANDIDATE_CLASSES = [
  "fact",
  "decision",
  "lesson",
  "tacit",
  "preference",
  "workflow",
  "norm",
  "fleet",
] as const;

/** The closed candidate scope vocabulary (F-4). */
export const CAPSULE_CANDIDATE_SCOPES = ["change", "component", "repo", "fleet"] as const;

/** The three candidate status values (Appendix C). */
export const CAPSULE_CANDIDATE_STATUSES = ["candidate", "authoritative", "superseded"] as const;

/** The closed trust vocabulary (F-4). */
export const CAPSULE_CANDIDATE_TRUST = ["T0", "T1", "T2", "T3", "T4", "T5"] as const;

/** The five capture-bar bases (Appendix C). */
export const CAPSULE_CAPTURE_BAR_BASES = [
  "repeat-occurrence",
  "review-catch",
  "human-correction",
  "verified-outcome",
  "repeated-workflow",
] as const;

/** The five evidence-link prefixes (Appendix C). */
export const CAPSULE_EVIDENCE_PREFIXES = [
  "review-verdict:",
  "ci-verdict:",
  "human-correction:",
  "merged-pr:",
  "test:",
] as const;

/** The candidate required keys (F-4, DM-2). */
export const CAPSULE_CANDIDATE_REQUIRED_KEYS = [
  "id",
  "class",
  "scope",
  "statement",
  "evidence",
  "basis",
  "source",
  "trust",
  "status",
  "created_by",
  "created",
] as const;

/** The candidate optional keys (F-4, DM-2). */
export const CAPSULE_CANDIDATE_OPTIONAL_KEYS = [
  "rationale",
  "applies_when",
  "supersedes",
  "contradicts",
  "hint",
] as const;

/** The stable slug shape an id or record name must satisfy (F-4, §21). */
export const CAPSULE_SLUG_PATTERN = "^[a-z0-9][a-z0-9-]{2,63}$" as const;

/** The closed eight-reason rejection vocabulary (Appendix C). */
export const CAPSULE_REJECTION_REASONS = [
  "capture-bar-unmet",
  "evidence-missing",
  "duplicate:<existing-id>",
  "contradiction-requires-supersession",
  "supersedes-unknown",
  "home-not-implemented",
  "owner-approval-required",
  "index-budget-exceeded",
] as const;

/** The closed eight-kind residue vocabulary in declared order (Appendix C). */
export const CAPSULE_RESIDUE_KINDS = [
  "unresolved-human-thread",
  "ambiguous-flip-hit",
  "capsule-event-gap",
  "review-verdict-unreadable",
  "retro-coverage-unavailable",
  "worktree-retained",
  "session-attribution-gap",
  "capsule-cap-reached",
  "milestone-sync-withheld",
] as const;

/** The four merged-diff marker kinds (Appendix C). */
export const CAPSULE_DIFF_MARKER_KINDS = [
  "todo-marker",
  "when-merges-note",
  "feature-flag",
  "class-string",
] as const;

/** The four closed merged-diff action tokens (Appendix C). */
export const CAPSULE_DIFF_ACTIONS = [
  "remove-guard",
  "retire-flag",
  "rename-class",
  "close-todo",
] as const;

/** The fixed marker-kind to action mapping (Appendix C). */
export const CAPSULE_MARKER_ACTION_BY_KIND = {
  "todo-marker": "close-todo",
  "when-merges-note": "remove-guard",
  "feature-flag": "retire-flag",
  "class-string": "rename-class",
} as const;

/**
 * The declared merged-diff marker data (D-4, DM-6, OQ-1).
 *
 * Patterns are delivery-bound reviewed data: adding or changing one is a
 * contract-data change with tests, never a test-only widening. Each entry
 * declares the action token its kind carries.
 */
export const CLOSEOUT_DIFF_MARKERS = [
  {
    kind: "todo-marker",
    action: "close-todo",
    pattern: "(?:TODO|FIXME)[^\\n]*",
    attribution: "work-item-ref",
  },
  {
    kind: "when-merges-note",
    action: "remove-guard",
    pattern: "when[^\\n]*merges[^\\n]*",
    attribution: "work-item-ref",
  },
  {
    kind: "feature-flag",
    action: "retire-flag",
    pattern: "feature[_-]?flag[^\\n]*",
    attribution: "work-item-ref",
  },
  {
    kind: "class-string",
    action: "rename-class",
    pattern: "class[_-]?string[^\\n]*",
    attribution: "work-item-ref",
  },
] as const;

/** The capsule lock bounds (NFR-11, D-2). */
export const CAPSULE_LOCK_MAX_ATTEMPTS = 8 as const;
export const CAPSULE_LOCK_RETRY_MS = 25 as const;

/** A capsule event kind. */
export type CapsuleEventKind = (typeof CAPSULE_EVENT_KINDS)[number];

/** A capsule writer identity. */
export type CapsuleWriter = (typeof CAPSULE_WRITERS)[number];

/** A candidate class. */
export type CapsuleCandidateClass = (typeof CAPSULE_CANDIDATE_CLASSES)[number];

/** A candidate scope. */
export type CapsuleCandidateScope = (typeof CAPSULE_CANDIDATE_SCOPES)[number];

/** A candidate status. */
export type CapsuleCandidateStatus = (typeof CAPSULE_CANDIDATE_STATUSES)[number];

/** A candidate trust level. */
export type CapsuleCandidateTrust = (typeof CAPSULE_CANDIDATE_TRUST)[number];

/** A capture-bar basis. */
export type CapsuleCaptureBasis = (typeof CAPSULE_CAPTURE_BAR_BASES)[number];

/** A residue kind. */
export type CapsuleResidueKind = (typeof CAPSULE_RESIDUE_KINDS)[number];

/** A merged-diff marker kind. */
export type CapsuleDiffMarkerKind = (typeof CAPSULE_DIFF_MARKER_KINDS)[number];

/** A merged-diff action token. */
export type CapsuleDiffAction = (typeof CAPSULE_DIFF_ACTIONS)[number];

/** One bounded capsule payload; key sets are declared in CAPSULE_PAYLOAD_FIELDS. */
export type CapsulePayload = Readonly<Record<string, unknown>>;

/** One accepted envelope identifier. */
export type CapsuleEventSchemaId = (typeof CAPSULE_ACCEPTED_SCHEMA_IDS)[number];

/** One parsed capsule event line (DM-1, EVT-1). */
export type CapsuleEvent = {
  readonly schemaId: CapsuleEventSchemaId;
  readonly sequence: number;
  readonly eventKey: string;
  readonly workItemRef: string;
  readonly runId: string;
  readonly kind: CapsuleEventKind;
  readonly writer: CapsuleWriter;
  readonly occurredAt: string;
  readonly payload: CapsulePayload;
};

/** The opening event payload (F-1). */
export type CapsuleOpenedPayload = {
  readonly contractVersion: string;
  readonly workItemRef: string;
};

/** The phase-transition event payload (F-2). */
export type CapsulePhaseTransitionPayload = {
  readonly phaseId: string;
  readonly operation: string;
  readonly outcome: string;
  readonly commitIntent?: string;
  readonly commitSha?: string;
};

/** The landed-commit event payload (F-2, NFR-9). */
export type CapsuleCommitPayload = {
  readonly commitSha: string;
  readonly parentSha?: string;
  readonly messageSource?: string;
  readonly changeRef?: string;
};

/** The gate-outcome event payload (F-2; GH-520 DEC-01 provenance). */
export type CapsuleGatePayload = {
  readonly gateSet: string;
  readonly headSha: string;
  readonly gates: readonly Readonly<Record<string, unknown>>[];
  /** The tier the outcome decided, when provenance is recorded. */
  readonly tier?: "fast" | "full";
  /** The product tree identity the outcome was decided on. */
  readonly productTreeHash?: string;
  /** The merge-base identity the outcome was decided on. */
  readonly baseTreeHash?: string;
  /** The toolchain identity the outcome was decided on. */
  readonly toolchainHash?: string;
  /** The recorded head whose outcome a reuse appended. */
  readonly reusedFromSha?: string;
  /** The elapsed duration of the aggregate quality-gates run in milliseconds (GH-614). */
  readonly elapsedMs?: number;
  /** The finished declared aggregate quality-gates steps and their verdicts (GH-614). */
  readonly steps?: readonly {
    readonly step: string;
    readonly verdict: "pass" | "fail";
  }[];
  /** The lifecycle recorder's wait rounded to whole seconds (GH-582). */
  readonly waitSeconds?: number;
};

/** The review-verdict event payload (F-3). */
export type CapsuleReviewPayload = {
  readonly iteration: number;
  readonly verdict: string;
  readonly artifact?: string;
};

/** The durable promotion-decision payload (EVT-2, DM-3). */
export type CapsulePromotionPayload = {
  readonly id: string;
  readonly class: CapsuleCandidateClass;
  readonly decision: "promoted" | "rejected";
  readonly mode?: "home-write" | "handoff";
  readonly home?: string;
  readonly reason?: string;
  readonly supersedes?: readonly string[];
};

/** The applied `capsule.candidates[]` output projection (DM-5). */
export type CapsuleCandidateProjection = {
  readonly id: string;
  readonly decision: "promoted" | "rejected";
  readonly home?: string;
  readonly reason?: string;
};

/** The retro-coverage payload (EVT-4, DM-9). */
export type CapsuleRetroCoveragePayload = {
  readonly level: "change";
  readonly state: "collected" | "pending";
  readonly runId?: string;
};

/** The compaction-checkpoint payload (EVT-3, DM-8). */
export type CapsuleCompactionPayload = {
  readonly sessions: readonly string[];
  readonly sessionCount: number;
  readonly workingStateFlushed: boolean;
  readonly eventLogFlushed: boolean;
  readonly unresolvedQuestions: number;
  readonly lastVerifiedCommit: string;
  readonly sessionTruncation?: { readonly truncated: boolean; readonly omitted: number };
  readonly gap?: string;
};

/** The terminal close payload (F-3). */
export type CapsuleClosedPayload = {
  readonly decisionCounts: {
    readonly promoted: number;
    readonly rejected: number;
  };
  readonly eventCount: number;
  readonly digest: string;
};

/** The change-classification payload (EVT-CHANGE-CLASSIFIED, DM-5). */
export type CapsuleChangeClassifiedPayload = {
  readonly flag: string;
  readonly reason: string;
  readonly reference?: string;
  readonly changeRef?: string;
};

/** The contract-write payload (EVT-CONTRACT-WRITTEN, DM-5). */
export type CapsuleContractWrittenPayload = {
  readonly revision: number;
  readonly sections: readonly string[];
  readonly reason: string;
  readonly throughCommand: string;
  /**
   * Whether the creation write declared the delivery metadata (GH-496): a
   * contract created after this change records `declared`; an earlier contract
   * carries no marker and stays valid.
   */
  readonly deliveryMetadata?: "declared";
  /**
   * The identifiers this revision adds to the change's history (S-3, NFR-12,
   * RSK-4, T-3): the revision's stored identifiers minus the ones this event's
   * `allocations` already carry and the ones an earlier applied event already
   * named. The reader unions the events, so the no-reuse history is the
   * document's, not only the tool's allocations, and the payload stays
   * proportional to the write instead of growing with the whole document.
   */
  readonly storedIds?: readonly string[];
};

/** The `step.done` event payload (DEC-12, 03-schemas; GH-340 additive tracker identity). */
export type CapsuleStepDonePayload = {
  readonly step: string;
  readonly phase: string;
  readonly role: string;
  readonly session?: string;
  readonly evidence?: readonly Readonly<Record<string, unknown>>[];
  readonly handover?: string;
  readonly trackerIdentity?: TrackerIdentity;
};

/** The `archive.created` event payload (GH-546 DEC-05). */
export type CapsuleArchiveCreatedPayload = {
  readonly outcome: string;
  readonly tagName?: string;
  readonly targetSha?: string;
  readonly layer?: string;
  readonly findingClass?: string;
  readonly path?: string;
  readonly reason?: string;
  readonly commitCount?: number;
};

/** The `review.finding` event payload (DEC-12, 03-schemas). */
export type CapsuleReviewFindingPayload = {
  readonly id: string;
  readonly status: string;
  readonly category?: string;
  readonly materiality?: string;
  readonly nonMaterialReason?: string;
  readonly path?: string;
  readonly line?: number;
  readonly round?: number;
  readonly raisedBy?: string;
  readonly summary?: string;
  readonly cites?: readonly string[];
  readonly ticket?: string;
  readonly addressed?: Readonly<Record<string, unknown>>;
  readonly acceptance?: Readonly<Record<string, unknown>>;
  readonly checkableBy?: string;
};

/** The parsed candidate model (F-4, DM-2). */
export type CapsuleCandidate = {
  readonly id: string;
  readonly class: CapsuleCandidateClass;
  readonly scope: CapsuleCandidateScope;
  readonly statement: string;
  readonly evidence: string;
  readonly basis: CapsuleCaptureBasis;
  readonly source: string;
  readonly trust: CapsuleCandidateTrust;
  readonly status: CapsuleCandidateStatus;
  readonly created_by: string;
  readonly created: string;
  readonly rationale?: string;
  readonly applies_when?: string;
  readonly supersedes?: readonly string[];
  readonly contradicts?: readonly string[];
  readonly hint?: string;
};

/** One candidate document read at the edge (F-4). */
export type CapsuleCandidateDocument = {
  readonly file: string;
  readonly value: unknown;
};

/** One existing lesson/tacit record observed under the memory root (F-4). */
export type CapsuleMemoryRecord = {
  readonly id: string;
  readonly class: "lesson" | "tacit";
  readonly statement: string;
  readonly status: string;
  readonly path: string;
};

/** The memory facts the promotion evaluator consumes (F-4, NFR-2). */
export type CapsuleMemoryFacts = {
  readonly records: readonly CapsuleMemoryRecord[];
  readonly indexLines: number;
};

/** One home write the promotion stage must apply (F-4, DEC-6). */
export type CapsulePromotionWrite = {
  readonly candidateId: string;
  readonly class: "lesson" | "tacit";
  readonly recordId: string;
  readonly path: string;
  readonly content: string;
  readonly indexRow: string;
  readonly supersedes?: readonly string[];
};

/** One durable promotion decision (EVT-2, DM-3). */
export type CapsuleCandidateDecision =
  | {
      readonly id: string;
      readonly class: CapsuleCandidateClass;
      readonly decision: "promoted";
      readonly mode: "home-write" | "handoff";
      readonly home: string;
      readonly supersedes?: readonly string[];
    }
  | {
      readonly id: string;
      readonly class: CapsuleCandidateClass;
      readonly decision: "rejected";
      readonly reason: string;
    };

/** The pure promotion evaluation result (F-4). */
export type CapsuleCandidateEvaluation = {
  readonly decisions: readonly CapsuleCandidateDecision[];
  readonly schemaFailures: readonly { readonly id: string; readonly detail: string }[];
  readonly writes: readonly CapsulePromotionWrite[];
};

/** The injected promotion runtime (edge I/O; the evaluator stays pure). */
export type CloseoutPromotionRuntime = {
  readonly candidates: readonly CapsuleCandidateDocument[];
  readonly memory: CapsuleMemoryFacts;
  readonly write: (
    write: CapsulePromotionWrite,
  ) =>
    | { readonly ok: true; readonly wrote: boolean }
    | { readonly ok: false; readonly code: string; readonly detail: string };
  /** Resolve-only confinement check used by plan mode (no writes). */
  readonly preflight?: (
    writes: readonly CapsulePromotionWrite[],
  ) =>
    | { readonly ok: true }
    | { readonly ok: false; readonly code: string; readonly detail: string };
};

/** The applied capsule output object (DM-5). */
export type CloseoutCapsuleData = {
  readonly closed: boolean;
  readonly events: number;
  readonly candidates: readonly CapsuleCandidateProjection[];
};

/** One merged-diff hit classification (F-5, DM-6). */
export type CloseoutDiffHit = {
  readonly kind: CapsuleDiffMarkerKind;
  readonly action: string;
  readonly filePath: string;
  readonly line: number;
  readonly text: string;
  /** Lowercase SHA-256 of the trimmed added line content (content identity). */
  readonly contentHash: string;
  readonly resolved: boolean;
  readonly reason?: string;
};

/** The bounded merged-diff sweep result (F-5, NFR-3). */
export type CloseoutDiffSweepResult = {
  readonly status: "scanned" | "unavailable";
  readonly reason?: "merged-diff-unavailable";
  readonly hits: readonly CloseoutDiffHit[];
  readonly bytes: number;
  readonly files: number;
  readonly truncated: boolean;
  readonly omitted: number;
};

/** The bounded diff read the sweep consumes (F-5). */
export type CloseoutDiffRead = {
  readonly text: string;
  readonly files: number;
  readonly squashSha: string;
  readonly parentSha: string;
};

/** One unresolved thread's authorship fact (F-6, DEC-9). */
export type CloseoutThreadAuthorKind = "human" | "non-human" | "unknown";

/** One unresolved thread fact read from the provider (F-6). */
export type CloseoutThreadAuthorFact = {
  readonly threadId: string;
  readonly authorPrincipal: string;
  readonly authorKind: CloseoutThreadAuthorKind;
};

/** The bounded thread policy result (F-6, NFR-4). */
export type CloseoutThreadPolicyResult = {
  readonly resolved: readonly string[];
  readonly residue: readonly CloseoutResidueItem[];
  readonly omitted: number;
};

/** One bounded judgment-residue item (F-11, DM-4). */
export type CloseoutResidueItem = {
  readonly item: string;
  readonly kind: CapsuleResidueKind;
  readonly location: string;
};

/** The declared capsule refusal codes returned by the file runtime. */
export type CapsuleRefusalCode =
  | "capsule.folder-absent"
  | "capsule.folder-ambiguous"
  | "capsule.torn-tail"
  | "capsule.malformed-line"
  | "capsule.sequence-gap"
  | "capsule.duplicate-key"
  | "capsule.post-close"
  | "capsule.event-cap"
  | "capsule.byte-cap"
  | "capsule.payload-cap"
  | "capsule.invalid-vocabulary"
  | "capsule.candidate-invalid"
  | "capsule.candidate-cap"
  | "capsule.write-failed"
  | "capsule.lock-not-acquired"
  | "capsule.already-closed"
  | "state.lock.busy";

/** The outcome of resolving the unique change folder (F-1, DEC-1). */
export type CapsuleLocation =
  | {
      readonly ok: true;
      readonly folder: string;
      readonly month: string;
      readonly name: string;
    }
  | {
      readonly ok: false;
      readonly code: "capsule.folder-absent" | "capsule.folder-ambiguous";
      readonly detail: string;
    };

/** The outcome of reading and validating `events.jsonl` (F-1, AC-F1-2). */
export type CapsuleReadResult =
  | {
      readonly ok: true;
      readonly events: readonly CapsuleEvent[];
      readonly bytes: number;
    }
  | {
      readonly ok: false;
      readonly code: CapsuleRefusalCode;
      readonly detail: string;
      readonly line?: number;
    };

/** The outcome of one append (F-1, AC-F1-1, NFR-6). */
export type CapsuleAppendResult =
  | {
      readonly ok: true;
      readonly appended: boolean;
      readonly sequence: number;
      readonly eventKey: string;
      readonly reason?: "duplicate" | "already-closed";
    }
  | {
      readonly ok: false;
      readonly code: CapsuleRefusalCode;
      readonly detail: string;
      readonly cap?: number;
      readonly refused?: number;
      readonly retryable?: boolean;
    };

/** The injected filesystem seam the capsule file runtime consumes (F-1). */
export type CapsuleFileSystemFacts = {
  readonly exists: (path: string) => boolean;
  readonly readText: (path: string) => string;
  readonly appendFile: (path: string, text: string) => void;
  readonly writeFile: (path: string, text: string) => void;
  readonly ensureDirectory: (path: string) => void;
  readonly listDirectory: (path: string) => readonly string[];
  readonly statSize: (path: string) => number;
  readonly removeFile?: (path: string) => void;
  /** Atomically create a file; returns false when it already exists. */
  readonly createExclusive?: (path: string) => boolean;
};

/** The injected lock scheduler the capsule runtime consumes (NFR-11). */
export type CapsuleLockScheduler = {
  readonly sleep: (milliseconds: number) => void;
  readonly maxAttempts: number;
  readonly retryMs: number;
};

/**
 * The pure capsule rules injected into the file runtime.
 *
 * Adapters consume core contracts only, so the domain-tier validation is
 * supplied by the runtime-aware edge (and by tests) through this seam.
 */
export type CapsuleRules = {
  readonly parse: (text: string) => CapsuleReadResult;
  readonly serialize: (event: CapsuleEvent) => string;
  readonly payloadFieldViolations: (kind: CapsuleEventKind, payload: unknown) => readonly string[];
  readonly deriveEventKey: (parts: readonly (string | number | undefined)[]) => string;
};

/** One candidate file observed under `candidates/` (F-1, NFR-2). */
export type CapsuleCandidateFile = {
  readonly name: string;
  readonly bytes: number;
};

/** The outcome of reading the candidate directory (F-1, NFR-2). */
export type CapsuleCandidatesReadResult =
  | { readonly ok: true; readonly candidates: readonly CapsuleCandidateFile[] }
  | {
      readonly ok: false;
      readonly code: CapsuleRefusalCode;
      readonly detail: string;
      readonly cap?: number;
      readonly refused?: number;
    };

/** One review-verdict artifact observed under `code-review/` (F-3). */
export type CapsuleReviewArtifact = {
  readonly name: string;
  readonly text: string;
  readonly readable: boolean;
};

/** One candidate file read at the edge, parsed when possible (F-4). */
export type CapsuleCandidateDocumentRead = {
  readonly file: string;
  readonly value: unknown;
  readonly parseError?: string;
};

/** The outcome of reading the candidate directory documents (F-4). */
export type CapsuleCandidateDocumentsReadResult =
  | { readonly ok: true; readonly documents: readonly CapsuleCandidateDocumentRead[] }
  | { readonly ok: false; readonly code: CapsuleRefusalCode; readonly detail: string };

/** The outcome of reading the review-verdict artifacts (F-3). */
export type CapsuleReviewArtifactsReadResult =
  | { readonly ok: true; readonly artifacts: readonly CapsuleReviewArtifact[] }
  | {
      readonly ok: false;
      readonly code: CapsuleRefusalCode;
      readonly detail: string;
    };

/** The one append request against one change ref's capsule (F-2, F-3). */
export type CapsuleAppendRequest = {
  readonly changeRef: string;
  readonly workspaceChangesDirectory: string;
  readonly writer: CapsuleWriter;
  readonly kind: CapsuleEventKind;
  readonly eventKey: string;
  readonly payload: CapsulePayload;
  readonly runId: string;
  readonly occurredAt?: string;
  readonly requireExisting?: boolean;
  /**
   * The envelope the frame stamps (GH-557): absent keeps the delivered v5
   * write identity, the pause frames declare v6.
   */
  readonly schemaId?: CapsuleEventSchemaId;
};

/** One non-gating capsule append requested by an owning command (F-2). */
export type CapsuleProducerRequest = {
  readonly changeRef: string;
  readonly writer: CapsuleWriter;
  readonly kind: CapsuleEventKind;
  readonly eventKey: string;
  readonly payload: CapsulePayload;
  readonly runId?: string;
  readonly occurredAt?: string;
  /**
   * The envelope the frame stamps (GH-557): absent keeps the delivered v5
   * write identity, the pause frames declare v6.
   */
  readonly schemaId?: CapsuleEventSchemaId;
};

/** The bounded disclosure a producer returns without changing its outcome (F-2). */
export type CapsuleDisclosure = {
  readonly appended: boolean;
  readonly eventKey: string;
  readonly code?: string;
  readonly retryable?: boolean;
  readonly detail?: string;
};

/** The injected capsule producer port the phase/commit/verify edges consume. */
export type CapsuleProducerPort = {
  readonly append: (request: CapsuleProducerRequest) => CapsuleAppendResult;
};

/** The capsule file runtime capability set the appenders and closeout consume. */
export type CapsuleFileRuntime = {
  readonly resolve: (changeRef: string) => CapsuleLocation;
  readonly read: (changeRef: string) => CapsuleReadResult;
  readonly append: (request: CapsuleAppendRequest) => CapsuleAppendResult;
  readonly close: (
    request: Omit<CapsuleAppendRequest, "kind"> & { readonly payload: CapsulePayload },
  ) => CapsuleAppendResult;
  readonly ensureCandidates: (changeRef: string) => CapsuleLocation;
  readonly readCandidates: (changeRef: string) => CapsuleCandidatesReadResult;
  readonly listReviewArtifacts: (changeRef: string) => CapsuleReviewArtifactsReadResult;
  readonly readCandidateDocuments: (changeRef: string) => CapsuleCandidateDocumentsReadResult;
};

const SHA256_ROUND_CONSTANTS = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
] as const;

const sha256RotateRight = (value: number, bits: number): number =>
  ((value >>> bits) | (value << (32 - bits))) >>> 0;

const sha256Hex8 = (value: number): string => value.toString(16).padStart(8, "0");

const sha256Utf8Bytes = (input: string): number[] => {
  const bytes: number[] = [];
  for (const character of input) {
    const code = character.codePointAt(0);
    if (code === undefined) continue;
    if (code <= 0x7f) {
      bytes.push(code);
    } else if (code <= 0x7ff) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code <= 0xffff) {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    }
  }
  return bytes;
};

/** Return the lowercase 64-hex SHA-256 digest of the UTF-8 input string. */
export const sha256Hex = (input: string): string => {
  const bytes = sha256Utf8Bytes(input);
  const bitLength = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0x00);
  const high = Math.floor(bitLength / 0x100000000);
  const low = bitLength >>> 0;
  for (let shift = 24; shift >= 0; shift -= 8) bytes.push((high >>> shift) & 0xff);
  for (let shift = 24; shift >= 0; shift -= 8) bytes.push((low >>> shift) & 0xff);

  const state: number[] = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ];
  const schedule = Array<number>(64).fill(0);

  for (let offset = 0; offset < bytes.length; offset += 64) {
    for (let index = 0; index < 16; index += 1) {
      const base = offset + index * 4;
      schedule[index] =
        (((bytes[base] ?? 0) << 24) |
          ((bytes[base + 1] ?? 0) << 16) |
          ((bytes[base + 2] ?? 0) << 8) |
          (bytes[base + 3] ?? 0)) >>>
        0;
    }
    for (let index = 16; index < 64; index += 1) {
      const prior15 = schedule[index - 15] ?? 0;
      const prior2 = schedule[index - 2] ?? 0;
      const sigma0 =
        sha256RotateRight(prior15, 7) ^ sha256RotateRight(prior15, 18) ^ (prior15 >>> 3);
      const sigma1 =
        sha256RotateRight(prior2, 17) ^ sha256RotateRight(prior2, 19) ^ (prior2 >>> 10);
      schedule[index] =
        ((schedule[index - 16] ?? 0) + sigma0 + (schedule[index - 7] ?? 0) + sigma1) >>> 0;
    }

    let a = state[0] ?? 0;
    let b = state[1] ?? 0;
    let c = state[2] ?? 0;
    let d = state[3] ?? 0;
    let e = state[4] ?? 0;
    let f = state[5] ?? 0;
    let g = state[6] ?? 0;
    let h = state[7] ?? 0;

    for (let index = 0; index < 64; index += 1) {
      const sigma1 = sha256RotateRight(e, 6) ^ sha256RotateRight(e, 11) ^ sha256RotateRight(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 =
        (h + sigma1 + ch + (SHA256_ROUND_CONSTANTS[index] ?? 0) + (schedule[index] ?? 0)) >>> 0;
      const sigma0 = sha256RotateRight(a, 2) ^ sha256RotateRight(a, 13) ^ sha256RotateRight(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (sigma0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    state[0] = ((state[0] ?? 0) + a) >>> 0;
    state[1] = ((state[1] ?? 0) + b) >>> 0;
    state[2] = ((state[2] ?? 0) + c) >>> 0;
    state[3] = ((state[3] ?? 0) + d) >>> 0;
    state[4] = ((state[4] ?? 0) + e) >>> 0;
    state[5] = ((state[5] ?? 0) + f) >>> 0;
    state[6] = ((state[6] ?? 0) + g) >>> 0;
    state[7] = ((state[7] ?? 0) + h) >>> 0;
  }

  return state.map(sha256Hex8).join("");
};

/** Derive a deterministic event key from identity parts. */
export const deriveCapsuleEventKey = (parts: readonly (string | number | undefined)[]): string =>
  sha256Hex(parts.map((part) => (part === undefined ? "" : String(part))).join("\u0000"));
