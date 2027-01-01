/**
 * Retro evidence-pipeline vocabulary (GH-232 F-1..F-10, DM-1..DM-9).
 *
 * Runtime-neutral and I/O-free: types and `as const` data only. The module is
 * the single home of the retro level declarations, evidence record shape,
 * keyed-chain constants, registry record kinds, report/export schema
 * identities, and the data-only ports the state and domain tiers consume. No
 * clock, randomness, environment, or filesystem access lives here.
 */
import type { AuditReadOutcome, AuditReadQuery, AuditReadResult } from "./audit.js";
import type { CompactionTelemetryRecord } from "./compaction.js";
import type { ContextBundleRole } from "./context-bundle.js";
import type { HarnessKind, HarnessSeatBinding } from "./harness.js";
import type { Result } from "./index.js";
import type { LockClasses } from "./lock-classes.js";
import type { LandedDiffQuery, LandedDiffRead, LandedRequest } from "./ports.js";
import type { RetroConflictAuditPayload } from "./retro-conflict-audit.js";
import type {
  CiFailureClass,
  LandingAction,
  LandingClass,
  MergeHeldLandingStatus,
} from "./merge.js";
import type { PhaseTransitionRecord } from "./registry.js";
import type { SpendTokenTotals } from "./spend.js";
import type {
  StateAppendOutcome,
  StateArtifactBoundaryDeclaration,
  StateArtifactRecord,
  StateFailureCode,
  StateJsonValue,
  StateReadEvidence,
  StateResult,
  StateSafeLocation,
} from "./state.js";

/* ------------------------------- levels ---------------------------------- */

/** The six declared retro levels in concepts-document order (DM-1). */
export const RETRO_LEVEL_IDS = ["R1", "R2", "R3", "R4", "R5", "R6"] as const;

export type RetroLevelId = (typeof RETRO_LEVEL_IDS)[number];

/** The closed level-name vocabulary: the only accepted `--level` names. */
export const RETRO_LEVEL_NAMES = [
  "change",
  "session",
  "incident",
  "window",
  "project",
  "fleet",
] as const;

export type RetroLevelName = (typeof RETRO_LEVEL_NAMES)[number];

/** The closed implementation-status vocabulary (DM-1, F-8). */
export const RETRO_LEVEL_STATUSES = ["implemented", "declared"] as const;

export type RetroLevelStatus = (typeof RETRO_LEVEL_STATUSES)[number];

/** The scope kinds the level declarations name (concepts hybrid model). */
export const RETRO_SCOPE_KINDS = [
  "change",
  "session",
  "incident",
  "window",
  "project",
  "fleet",
] as const;

export type RetroScopeKind = (typeof RETRO_SCOPE_KINDS)[number];

/** The hybrid trigger vocabulary: schedule, event, or lifecycle (DM-1). */
export const RETRO_TRIGGER_KINDS = ["schedule", "event", "lifecycle"] as const;

export type RetroTriggerKind = (typeof RETRO_TRIGGER_KINDS)[number];

/** One declared trigger rule; cadence is data, never a scheduler input here. */
export type RetroTriggerDeclaration = {
  readonly kind: RetroTriggerKind;
  readonly cadence?: string;
  readonly event?: string;
  readonly lifecycle?: string;
};

/** One declared level entry (DM-1). */
export type RetroLevelDeclaration = {
  readonly id: RetroLevelId;
  readonly name: RetroLevelName;
  readonly scopeKind: RetroScopeKind;
  readonly trigger: RetroTriggerDeclaration;
  readonly status: RetroLevelStatus;
};

/**
 * R1-R6 as declared registry data. Only `change` (R1) is implemented in
 * M1-S8; the remaining levels are declared-only and refuse with an
 * owning-story hint.
 */
export const RETRO_LEVELS: readonly RetroLevelDeclaration[] = [
  {
    id: "R1",
    name: "change",
    scopeKind: "change",
    trigger: { kind: "lifecycle", lifecycle: "change-closeout" },
    status: "implemented",
  },
  {
    id: "R2",
    name: "session",
    scopeKind: "session",
    trigger: { kind: "event", event: "session-end" },
    status: "declared",
  },
  {
    id: "R3",
    name: "incident",
    scopeKind: "incident",
    trigger: { kind: "event", event: "incident-severity" },
    status: "declared",
  },
  {
    id: "R4",
    name: "window",
    scopeKind: "window",
    trigger: { kind: "schedule", cadence: "daily" },
    status: "declared",
  },
  {
    id: "R5",
    name: "project",
    scopeKind: "project",
    trigger: { kind: "lifecycle", lifecycle: "milestone-end" },
    status: "declared",
  },
  {
    id: "R6",
    name: "fleet",
    scopeKind: "fleet",
    trigger: { kind: "schedule", cadence: "fleet-cadence" },
    status: "declared",
  },
];

/** The levels implemented in this change (only `change`/R1). */
export const RETRO_IMPLEMENTED_LEVELS = ["change"] as const satisfies readonly RetroLevelName[];

/** The owning story behind each declared-only level (PIN-6). */
export const RETRO_LEVEL_OWNING_STORIES = {
  change: "M1-S8 (retro pipeline)",
  session: "M2-S3 (ceremony runner)",
  incident: "M2-S3 (ceremony runner)",
  window: "M2-S3 (ceremony runner)",
  project: "M2-S3 (ceremony runner)",
  fleet: "post-M4 fleet retro (unscheduled)",
} as const satisfies Readonly<Record<RetroLevelName, string>>;

/** The default level when `--level` is omitted (DEC-5). */
export const RETRO_DEFAULT_LEVEL = "change" as const satisfies RetroLevelName;

/* ------------------------------ vocabulary -------------------------------- */

/** The two retro modes (DM-5, EVT-2). */
export const RETRO_MODES = ["collect", "report"] as const;

export type RetroMode = (typeof RETRO_MODES)[number];

/** The closed finding-kind vocabulary (PIN-10). */
export const RETRO_FINDING_KINDS = [
  "retro-note",
  "collector-finding",
  "truth-check",
  "tamper-flag",
  "malformed-entry",
  "verified-empty",
] as const;

export type RetroFindingKind = (typeof RETRO_FINDING_KINDS)[number];

/** The closed follow-through verdict vocabulary (PIN-10). */
export const RETRO_FOLLOW_THROUGH_VERDICTS = ["verified", "unverified", "unknown"] as const;

export type RetroFollowThroughVerdict = (typeof RETRO_FOLLOW_THROUGH_VERDICTS)[number];

/** The delivered collector sources (GET-only in M1-S8). */
export const RETRO_EVIDENCE_SOURCES = [
  "audit-ledger",
  "phase-transitions",
  "closeout-outcomes",
  "commit-telemetry",
  "pm-notes",
  "memory-audit",
  // GH-291: the spend telemetry figures join as collected evidence.
  "spend-telemetry",
  // GH-556: read-only context trace joins as the eighth evidence source.
  "context-trace",
  // GH-566: host-local compaction telemetry joins as the ninth evidence source.
  "compaction-telemetry",
] as const;

export type RetroEvidenceSource = (typeof RETRO_EVIDENCE_SOURCES)[number];

/** The truth-check identifiers; C-04 carries the a/b predicates (DEC-6). */
export const RETRO_TRUTH_CHECKS = ["C-01", "C-02", "C-03", "C-04", "C-05"] as const;

export type RetroTruthCheckId = (typeof RETRO_TRUTH_CHECKS)[number];

/** The explicit collect outcomes; `no-target` is a success (DEC-14). */
export const RETRO_COLLECT_OUTCOMES = ["collected", "no-target"] as const;

export type RetroCollectOutcome = (typeof RETRO_COLLECT_OUTCOMES)[number];

export const RETRO_NO_TARGET_REASON =
  "every completed change is already collected at this level" as const;

/** The four retro error identities (DEC-11, DM-8). */
export const RETRO_ERROR_CODES = [
  "retro.evidence.malformed-entry",
  "retro.evidence.tamper-flagged",
  "retro.truth.vacuous-run",
  "retro.evidence.denied",
] as const;

export type RetroErrorCode = (typeof RETRO_ERROR_CODES)[number];

/** The four registry boundary verdicts (DM-4, AC-F8-1). */
export const RETRO_REGISTRY_VERDICTS = ["valid", "verified-empty", "torn", "unknown"] as const;

export type RetroRegistryVerdict = (typeof RETRO_REGISTRY_VERDICTS)[number];

/* ------------------------------- sidecar --------------------------------- */

/** The evidence record kind in the sidecar artifact family (EVT-1). */
export const RETRO_EVIDENCE_RECORD_KIND = "retro.evidence" as const;

/** The self-describing payload schema of an evidence record (DM-2). */
export const RETRO_EVIDENCE_PAYLOAD_SCHEMA = "delivery.retro.evidence.v1" as const;

/** The sidecar ledger artifact family (`retro-evidence.<workspace>.jsonl`). */
export const RETRO_EVIDENCE_ARTIFACT_PREFIX = "retro-evidence." as const;
export const RETRO_EVIDENCE_ARTIFACT_SUFFIX = ".jsonl" as const;

/** The collector fence file beside the sidecar (DEC-13). */
export const RETRO_EVIDENCE_LOCK_NAME = "retro-evidence.lock" as const;

/** The chain anchor a sidecar's first record links from (PIN-2). */
export const RETRO_CHAIN_ANCHOR = ["retro", "chain", "anchor", "v1"].join(".");

/** The payload schema of the durable sidecar chaining-key artifact (PIN-3). */
export const RETRO_CHAIN_KEY_PAYLOAD_SCHEMA = "delivery.retro.chain-key.v1" as const;

/** The distinct store-layout key artifact family (`chain-key.retro.<ws>.json`). */
export const RETRO_CHAIN_KEY_ARTIFACT_PREFIX = "chain-key.retro." as const;
export const RETRO_CHAIN_KEY_ARTIFACT_SUFFIX = ".json" as const;

/** Key material width in bytes (32 random bytes, 64 hex characters). */
export const RETRO_CHAIN_KEY_BYTES = 32 as const;

/** The fixed hex width of an HMAC-SHA-256 chain value (PIN-1). */
export const RETRO_CHAIN_VALUE_HEX_LENGTH = 64 as const;

/** The canonical field order feeding the chain link (PIN-2). */
export const RETRO_CANONICAL_FIELD_ORDER = [
  "schemaId",
  "traceId",
  "level",
  "source",
  "windowStart",
  "windowEnd",
  "collectedAt",
  "collectorIdentity",
  "payloadRefs",
  "payloadSchemaId",
] as const;

/** The complete stored evidence field set (the chain value is appended last). */
export const RETRO_EVIDENCE_FIELDS = [...RETRO_CANONICAL_FIELD_ORDER, "chainValue"] as const;

/** The source payload schema identities carried by evidence records (DM-2). */
export const RETRO_PAYLOAD_SCHEMAS = {
  phaseTransition: "delivery.retro.phase-transition.v1",
  closeoutOutcome: "delivery.retro.closeout-outcome.v1",
  commitTelemetry: "delivery.retro.commit-telemetry.v1",
  retroNote: "delivery.retro.retro-note.v1",
  finding: "delivery.retro.finding.v1",
  verifiedEmpty: "delivery.retro.verified-empty.v1",
  auditOrphan: "delivery.retro.audit-orphan.v1",
  auditChain: "delivery.retro.audit-chain.v1",
  followThrough: "delivery.retro.follow-through.v1",
  memoryAudit: "delivery.retro.memory-audit.v1",
  spendTelemetry: "delivery.retro.spend-telemetry.v1",
  // GH-556: additive context-trace summary and classified absence schemas.
  contextTrace: "delivery.retro.context-trace.v1",
  contextTraceAbsent: "delivery.retro.context-trace-absent.v1",
  // GH-566: additive compaction-telemetry summary and classified absence schemas.
  compactionTelemetry: "delivery.retro.compaction-telemetry.v1",
  compactionTelemetryAbsent: "delivery.retro.compaction-telemetry-absent.v1",
} as const;

/** The declared payload schema ids an evidence record may carry (E-02). */
export const RETRO_EVIDENCE_PAYLOAD_SCHEMA_IDS = [
  RETRO_EVIDENCE_PAYLOAD_SCHEMA,
  "delivery.audit.invocation.v1",
  ...Object.values(RETRO_PAYLOAD_SCHEMAS),
] as const;

/** The store-layout evidence artifact name for a workspace. */
export const retroEvidenceArtifactName = (workspaceId: string): string =>
  `${RETRO_EVIDENCE_ARTIFACT_PREFIX}${encodeURIComponent(workspaceId)}${RETRO_EVIDENCE_ARTIFACT_SUFFIX}`;

/** The distinct store-layout chaining-key artifact name for a workspace. */
export const retroChainKeyArtifactName = (workspaceId: string): string =>
  `${RETRO_CHAIN_KEY_ARTIFACT_PREFIX}${encodeURIComponent(workspaceId)}${RETRO_CHAIN_KEY_ARTIFACT_SUFFIX}`;

/** The sidecar evidence path inside a state directory. */
export const retroEvidencePath = (stateDirectory: string, workspaceId: string): string =>
  `${stateDirectory}/${retroEvidenceArtifactName(workspaceId)}`;

/** The sidecar chaining-key path inside a state directory. */
export const retroChainKeyPath = (stateDirectory: string, workspaceId: string): string =>
  `${stateDirectory}/${retroChainKeyArtifactName(workspaceId)}`;

/** The collector fence path inside a state directory. */
export const retroEvidenceLockPath = (stateDirectory: string, workspaceId: string): string =>
  `${stateDirectory}/${RETRO_EVIDENCE_LOCK_NAME.replace(".lock", `.${encodeURIComponent(workspaceId)}.lock`)}`;

/* ---------------------- compaction telemetry (GH-566) --------------------- */

/** The compaction-telemetry summary schema identity carried in payload refs. */
export const RETRO_COMPACTION_TELEMETRY_SUMMARY_SCHEMA = "compaction-telemetry.v1" as const;

/** The closed absence reasons in declared order. */
export const RETRO_COMPACTION_ABSENT_REASONS = [
  "state-root-missing",
  "no-records",
  "unreadable",
] as const;

export type RetroCompactionAbsentReason = (typeof RETRO_COMPACTION_ABSENT_REASONS)[number];

/** The classified absence code every compaction-telemetry-absent record carries. */
export const RETRO_COMPACTION_ABSENT_CODE = "compaction.telemetry-absent" as const;

/** One compaction-telemetry read: present records or one classified absence. */
export type RetroCompactionTelemetryRead =
  | { readonly state: "present"; readonly records: readonly CompactionTelemetryRecord[] }
  | { readonly state: "absent"; readonly reason: RetroCompactionAbsentReason };

/* ------------------------- context trace (GH-556) ------------------------- */

/** The context-trace summary schema identity carried in payload refs. */
export const RETRO_CONTEXT_TRACE_SUMMARY_SCHEMA = "context-trace.v1" as const;

/** Bounds on one context-trace summary: read paths, top paths, turns, shares. */
export const RETRO_CONTEXT_TRACE_MAX_READ_PATHS = 50 as const;
export const RETRO_CONTEXT_TRACE_TOP_PATHS = 5 as const;
export const RETRO_CONTEXT_TRACE_MAX_TURNS = 512 as const;
export const RETRO_CONTEXT_TRACE_SHARE_DECIMALS = 4 as const;

/** The five closed path classes context evidence may name. */
export const RETRO_CONTEXT_PATH_CLASSES = [
  "repository-file",
  "change-folder",
  "documentation",
  "configuration",
  "outside-declared-directories",
] as const;

export type RetroContextPathClass = (typeof RETRO_CONTEXT_PATH_CLASSES)[number];

/** The four closed absence reasons in declared priority order. */
export const RETRO_CONTEXT_ABSENT_REASONS = [
  "no-session-identity",
  "no-readable-store",
  "unreadable-store",
  "no-tool-source",
] as const;

export type RetroContextAbsentReason = (typeof RETRO_CONTEXT_ABSENT_REASONS)[number];

/** The classified absence code every trace-absent record carries. */
export const RETRO_CONTEXT_ABSENT_CODE = "context.trace-absent" as const;

/** The closed repository roster agent-to-role mapping (same-named roles). */
export const RETRO_CONTEXT_ROLE_BY_AGENT = {
  "acceptance-author": "acceptance-author",
  bootstrapper: "bootstrapper",
  ceo: "ceo",
  "ceo-assistant": "ceo-assistant",
  coder: "coder",
  committer: "committer",
  "contract-author": "contract-author",
  "decision-advisor": "decision-advisor",
  "decision-critic": "decision-critic",
  designer: "designer",
  "doc-syncer": "doc-syncer",
  editor: "editor",
  "external-researcher": "external-researcher",
  fixer: "fixer",
  "image-generator": "image-generator",
  "image-reviewer": "image-reviewer",
  "meeting-organizer": "meeting-organizer",
  pm: "pm",
  "pr-manager": "pr-manager",
  "readiness-reviewer": "readiness-reviewer",
  "review-feedback-applier": "review-feedback-applier",
  reviewer: "reviewer",
  runner: "runner",
  toolsmith: "toolsmith",
} as const;

/** The closed agent-to-bundle-role mapping; readiness-reviewer reads pre-code-reader. */
export const RETRO_CONTEXT_BUNDLE_ROLE_BY_AGENT = {
  pm: "pm",
  "contract-author": "contract-author",
  "acceptance-author": "acceptance-author",
  coder: "coder",
  "pre-code-reader": "pre-code-reader",
  reviewer: "reviewer",
  "doc-syncer": "doc-syncer",
  runner: "runner",
  "pr-manager": "pr-manager",
  retrospective: "retrospective",
  "readiness-reviewer": "pre-code-reader",
} as const satisfies Readonly<Record<ContextBundleRole | "readiness-reviewer", string>>;

/** One read entry aggregated by path class and optional repository-relative path. */
export type RetroContextReadEntry = {
  readonly pathClass: RetroContextPathClass;
  readonly path?: string;
  readonly count: number;
};

/** One edit entry carrying structural line sizes, never content. */
export type RetroContextEditEntry = {
  readonly pathClass: RetroContextPathClass;
  readonly path?: string;
  readonly added: number;
  readonly removed: number;
};

/** One tool call count by tool name. */
export type RetroContextToolCount = {
  readonly tool: string;
  readonly calls: number;
};

/** One discovered session's structural trace as an adapter returns it. */
export type RetroContextSessionTrace = {
  readonly sessionId: string;
  readonly harness: HarnessKind;
  readonly agent: string | null;
  readonly model: string | null;
  readonly sessionStartedAt: number | null;
  readonly turns: number;
  readonly firstWriteTurn: number | null;
  readonly readsTotal: number;
  readonly reads: readonly RetroContextReadEntry[];
  readonly readPathsOmitted: number;
  readonly searches: number;
  readonly unclassified: number;
  readonly trackerReads: readonly string[];
  readonly edits: readonly RetroContextEditEntry[];
  readonly tools: readonly RetroContextToolCount[];
};

/** The closed data-only context-trace summary shapes (DEC-02, AC-09). */
export type RetroContextTraceSummary = {
  readonly sessionId: string;
  readonly changeRef: string;
  readonly harness: HarnessKind;
  readonly role: string;
  readonly model: string;
  readonly turns: number;
  readonly firstWriteTurn: number | null;
  readonly sessionStartedAt: number | null;
  readonly readsTotal: number;
  readonly reads: readonly RetroContextReadEntry[];
  readonly readPathsOmitted: number;
  readonly searches: number;
  readonly unclassified: number;
  readonly trackerReads: readonly string[];
  readonly edits: readonly RetroContextEditEntry[];
  readonly tools: readonly RetroContextToolCount[];
};

/** One classified absence summary shape (DEC-06, AC-09). */
export type RetroContextTraceAbsent = {
  readonly state: "absent";
  readonly code: typeof RETRO_CONTEXT_ABSENT_CODE;
  readonly reason: RetroContextAbsentReason;
  readonly harness: HarnessKind;
  readonly sessions: number;
};

/** One harness's classified absence as an adapter returns it. */
export type RetroContextAbsence = {
  readonly reason: RetroContextAbsentReason;
  readonly harness: HarnessKind;
  readonly sessions: number;
};

/** One adapter context-trace extraction: discovered sessions or one absence. */
export type RetroContextHarnessCapture = {
  readonly harness: HarnessKind;
  readonly sessions: readonly RetroContextSessionTrace[];
  readonly absence?: RetroContextAbsence;
};

/** The collector seam's combined context read across harnesses. */
export type RetroContextRead = {
  readonly sessions: readonly RetroContextSessionTrace[];
  readonly absences: readonly RetroContextAbsence[];
  /** The recorded per-session seat bindings used for role/model attribution. */
  readonly bindings?: Readonly<Record<string, HarnessSeatBinding>>;
};

/** A context read result: values or a classified failure. */
export type RetroContextReadResult =
  | { readonly ok: true; readonly value: RetroContextRead }
  | { readonly ok: false; readonly error: RetroFailure };

/** The injected report seam returning the served path list of a role bundle. */
export type RetroContextBundlePathsRead = (
  changeRef: string,
  role: string,
) => readonly string[] | undefined;

/** One role's folded context report row (DEC-07). */
export type RetroContextRoleReport = {
  readonly role: string;
  readonly sessions: number;
  readonly turnsBeforeFirstWrite: number | null;
  readonly mostReadPaths: readonly RetroContextReadEntry[];
  readonly readsTotal: number;
  readonly searches: number;
  readonly searchShare: number;
  readonly edits: readonly RetroContextEditEntry[];
  readonly repeatSessions: number;
  readonly repeatSessionReads: number;
  readonly alreadyReadReads: number;
  readonly alreadyReadShare: number;
  readonly bundleComparison: "available" | "unavailable";
  readonly unservedPaths: readonly string[];
};

/** The optional additive context report section (DEC-07, DEC-09). */
export type RetroContextReport = {
  readonly roles: readonly RetroContextRoleReport[];
  readonly absent: readonly RetroContextTraceAbsent[];
  readonly changes?: readonly string[];
};

/* --------------------------- sidecar data types --------------------------- */

/** A claimed collector identity: verbatim value plus the claimed marker. */
export type RetroClaimedIdentity = {
  readonly kind: "claimed";
  readonly value: string;
};

/** One evidence append request: the consumer computes the chain value. */
export type RetroEvidenceDraft = {
  readonly traceId: string;
  readonly level: RetroLevelName;
  readonly source: RetroEvidenceSource;
  readonly windowStart: number;
  readonly windowEnd: number;
  readonly collectedAt: number;
  readonly collectorIdentity?: RetroClaimedIdentity;
  readonly payloadRefs: readonly string[];
  readonly payloadSchemaId: string;
};

/** One append-only evidence record (DM-2, EVT-1). */
export type RetroEvidenceRecord = {
  readonly schemaId: typeof RETRO_EVIDENCE_PAYLOAD_SCHEMA;
  readonly traceId: string;
  readonly level: RetroLevelName;
  readonly source: RetroEvidenceSource;
  readonly windowStart: number;
  readonly windowEnd: number;
  readonly collectedAt: number;
  readonly collectorIdentity?: RetroClaimedIdentity;
  readonly payloadRefs: readonly string[];
  readonly payloadSchemaId: string;
  readonly chainValue: string;
};

/** One chain break: a position and trace id only (DM-4). */
export type RetroChainBreak = {
  readonly position: number;
  readonly traceId: string;
};

/** The full chain verdict carried on every read (DM-4). */
export type RetroChainVerdict = {
  readonly verified: boolean;
  readonly records: number;
  readonly breaks: readonly RetroChainBreak[];
  readonly anchor: string;
  readonly affectedDomain: "retro" | "audit";
  readonly storePath: string;
};

/** One entry-level malformation: position and, when present, trace id (F-4). */
export type RetroEntryMalformation = {
  readonly position: number;
  readonly traceId?: string;
};

/** A verified sidecar read with entry-level malformations reported in band. */
export type RetroSidecarRead = {
  readonly records: readonly RetroEvidenceRecord[];
  readonly malformed: readonly RetroEntryMalformation[];
  readonly chain: RetroChainVerdict;
};

/* --------------------------- registry data types -------------------------- */

export const RETRO_LEVEL_RECORD_KIND = "retro.level" as const;
export const RETRO_LEVEL_PAYLOAD_SCHEMA = "delivery.retro.level.v1" as const;
export const RETRO_LEVEL_RECORD_KEY_PREFIX = "retro.levels" as const;

export const RETRO_RUN_RECORD_KIND = "retro.run" as const;
export const RETRO_RUN_PAYLOAD_SCHEMA = "delivery.retro.run.v1" as const;
export const RETRO_RUN_RECORD_KEY_PREFIX = "retro.runs" as const;

export const RETRO_TRIGGER_RECORD_KIND = "retro.trigger" as const;
export const RETRO_TRIGGER_PAYLOAD_SCHEMA = "delivery.retro.trigger.v1" as const;
export const RETRO_TRIGGER_RECORD_KEY_PREFIX = "retro.triggers" as const;

/** The fence namespace the registry consumer uses (PIN-4). */
export const RETRO_REGISTRY_FENCE_NAMESPACE = "retro-registry" as const;

/** The periodic memory-audit trigger identity and declared cadence (PIN-9). */
export const RETRO_MEMORY_AUDIT_TRIGGER_NAME = "memory-audit" as const;
export const RETRO_MEMORY_AUDIT_TRIGGER_CADENCE = "weekly" as const;

/** The registry records' exact identity fields. */
export const RETRO_LEVEL_IDENTITY_FIELD = "name" as const;
export const RETRO_RUN_IDENTITY_FIELD = "runId" as const;
export const RETRO_TRIGGER_IDENTITY_FIELD = "name" as const;

/** One validated level registry record (DM-1). */
export type RetroLevelRecord = {
  readonly schemaId: typeof RETRO_LEVEL_PAYLOAD_SCHEMA;
  readonly name: RetroLevelName;
  readonly levelId: RetroLevelId;
  readonly scopeKind: RetroScopeKind;
  readonly trigger: RetroTriggerDeclaration;
  readonly status: RetroLevelStatus;
};

/** One trigger registry record (DM-9). */
export type RetroTriggerRecord = {
  readonly schemaId: typeof RETRO_TRIGGER_PAYLOAD_SCHEMA;
  readonly name: string;
  readonly kind: RetroTriggerKind;
  readonly cadence: string;
  readonly owningBinding: string;
};

/** Counts carried by one collection run (EVT-2, DM-5). */
export type RetroRunCounts = {
  readonly collected: number;
  readonly malformed: number;
  readonly skippedSource: number;
};

/** One consumed source's verdict (EVT-2). */
export type RetroConsumedVerdict = {
  readonly source: RetroEvidenceSource;
  readonly verified: boolean;
  readonly records: number;
  readonly truncated: boolean;
};

/** One truth check's outcome (DEC-6). */
export type RetroTruthCheckOutcome = {
  readonly id: RetroTruthCheckId;
  readonly outcome: "passed" | "finding" | "verified-empty" | "blocked";
  readonly findings: readonly string[];
  readonly evidenceRefs: readonly string[];
};

/** The pipeline-truth verdict of one run (EVT-2). */
export type RetroTruthVerdict = {
  readonly clean: boolean;
  readonly blocking: RetroErrorCode | null;
  readonly checks: readonly RetroTruthCheckOutcome[];
};

/** One validated run registry record (DM-5, EVT-2). */
export type RetroRunRecord = {
  readonly schemaId: typeof RETRO_RUN_PAYLOAD_SCHEMA;
  readonly runId: string;
  readonly level: RetroLevelName;
  readonly mode: RetroMode;
  readonly scope: string;
  readonly counts: RetroRunCounts;
  readonly consumed: readonly RetroConsumedVerdict[];
  readonly truth: RetroTruthVerdict;
};

/** A verified registry read with entry-level malformations in band. */
export type RetroRegistryRead = {
  readonly verdict: "valid" | "verified-empty";
  readonly artifacts: readonly StateArtifactRecord[];
  readonly malformed: readonly RetroEntryMalformation[];
  readonly evidence: StateReadEvidence;
};

/** The sidecar port the domain engine consumes (implemented in the state tier). */
export type RetroSidecarPort = {
  readonly evidencePath: string;
  readonly keyPath: string;
  readonly lockPath: string;
  append(
    draft: RetroEvidenceDraft,
    options?: { readonly fenceToken?: string },
  ): RetroResult<RetroEvidenceRecord>;
  /**
   * Append a run's evidence under one collector fence: one verified read, all
   * link computations in memory, and one append (DEC-13's run-level fence).
   */
  appendBatch(
    drafts: readonly RetroEvidenceDraft[],
    options?: { readonly fenceToken?: string },
  ): RetroResult<readonly RetroEvidenceRecord[]>;
  read(options?: { readonly reportedRemovals?: readonly number[] }): RetroResult<RetroSidecarRead>;
  verify(options?: {
    readonly reportedRemovals?: readonly number[];
  }): RetroResult<RetroChainVerdict>;
};

/** The registry port the domain engine consumes (implemented in the state tier). */
export type RetroRegistryPort = {
  read(): RetroResult<RetroRegistryRead>;
  runs(read: RetroRegistryRead): readonly RetroRunRecord[];
  recordRun(run: RetroRunRecord, fenceToken: string): StateResult<StateAppendOutcome>;
  seed(fenceToken: string): StateResult<readonly StateAppendOutcome[]>;
};

/**
 * The retro registry's declared artifact boundary: exactly three additive
 * validated record kinds (DM-1, DM-5, DM-9; PIN-4).
 */
export const RETRO_REGISTRY_BOUNDARY_DECLARATION: StateArtifactBoundaryDeclaration = {
  recordKeyPrefix: "retro.",
  kinds: [
    {
      kind: RETRO_LEVEL_RECORD_KIND,
      payloadSchema: RETRO_LEVEL_PAYLOAD_SCHEMA,
      identityField: RETRO_LEVEL_IDENTITY_FIELD,
      fields: [
        { name: "schemaId", type: "string", required: true },
        { name: "name", type: "string", required: true },
        { name: "levelId", type: "string", required: true },
        { name: "scopeKind", type: "string", required: true },
        { name: "trigger", type: "object", required: true },
        { name: "status", type: "string", required: true },
      ],
      vocabularies: [
        { field: "name", values: RETRO_LEVEL_NAMES },
        { field: "levelId", values: RETRO_LEVEL_IDS },
        { field: "scopeKind", values: RETRO_SCOPE_KINDS },
        { field: "status", values: RETRO_LEVEL_STATUSES },
      ],
    },
    {
      kind: RETRO_RUN_RECORD_KIND,
      payloadSchema: RETRO_RUN_PAYLOAD_SCHEMA,
      identityField: RETRO_RUN_IDENTITY_FIELD,
      fields: [
        { name: "schemaId", type: "string", required: true },
        { name: "runId", type: "string", required: true },
        { name: "level", type: "string", required: true },
        { name: "mode", type: "string", required: true },
        { name: "scope", type: "string", required: true },
        { name: "counts", type: "object", required: true },
        { name: "consumed", type: "array", required: true },
        { name: "truth", type: "object", required: true },
      ],
      vocabularies: [
        { field: "level", values: RETRO_LEVEL_NAMES },
        { field: "mode", values: RETRO_MODES },
      ],
    },
    {
      kind: RETRO_TRIGGER_RECORD_KIND,
      payloadSchema: RETRO_TRIGGER_PAYLOAD_SCHEMA,
      identityField: RETRO_TRIGGER_IDENTITY_FIELD,
      fields: [
        { name: "schemaId", type: "string", required: true },
        { name: "name", type: "string", required: true },
        { name: "kind", type: "string", required: true },
        { name: "cadence", type: "string", required: true },
        { name: "owningBinding", type: "string", required: true },
      ],
      vocabularies: [{ field: "kind", values: RETRO_TRIGGER_KINDS }],
    },
  ],
};

/* ------------------------------ report/export ----------------------------- */

/** The report schema identity: a contract constant, never an in-data field. */
export const RETRO_REPORT_SCHEMA = "delivery.retro.report.v1" as const;

/** The export bundle schema identity (DM-7). */
export const RETRO_EXPORT_SCHEMA = "delivery.retro.export.v1" as const;

/** One mechanically folded finding (DM-6). */
export type RetroFinding = {
  readonly kind: RetroFindingKind;
  readonly text: string;
  readonly evidenceRefs: readonly string[];
};

/** The provenance of one folded follow-through entry (GH-287 DEC-10). */
export const RETRO_FOLLOW_THROUGH_PROVENANCE = ["evidence", "registry"] as const;

export type RetroFollowThroughProvenance = (typeof RETRO_FOLLOW_THROUGH_PROVENANCE)[number];

/** One recorded follow-through entry (DM-6). */
export type RetroFollowThroughEntry = {
  readonly action: string;
  readonly verdict: RetroFollowThroughVerdict;
  readonly artifactRef?: string;
  /** Registry-sourced entries carry their provenance inside the delivered fold. */
  readonly provenance?: RetroFollowThroughProvenance;
};

/** One registry action the follow-through reader exposes to the fold (DEC-10). */
export type RetroFollowThroughRegistryEntry = {
  readonly action: string;
  readonly artifactRef?: string;
};

/** One bounded held-landing episode listed by the window report (GH-568 AC-09). */
export type RetroHeldLandingEntry = {
  readonly ref: string;
  readonly headSha: string;
  readonly heldSince: string;
  readonly ageMs: number;
  readonly failureClass: CiFailureClass;
  readonly failingChecks: readonly string[];
  readonly status: MergeHeldLandingStatus;
  readonly wakeQuestionId?: string;
};

/** The four-key report data shape (DM-6, AC-F5-1) plus the window listings. */
export type RetroReportData = {
  readonly level: RetroLevelName;
  readonly findings: readonly RetroFinding[];
  readonly followThrough: readonly RetroFollowThroughEntry[];
  readonly evidenceRefs: readonly string[];
  /** The cited spend figures and disclosure (GH-291 AC-F8-1). */
  readonly spend?: RetroSpendEvidence;
  /** Window-level bounded held-landing listing (GH-568 AC-09). */
  readonly heldLandings?: readonly RetroHeldLandingEntry[];
  /** Episodes beyond the bounded window listing cap (GH-568 AC-09). */
  readonly heldLandingsOmitted?: number;
  /** Window-level bounded landing-shadow comparison listing (GH-565 AC-08). */
  readonly landingShadow?: readonly {
    readonly ref: string;
    readonly headSha: string;
    readonly class: LandingClass;
    readonly engineAction: LandingAction;
    readonly ceoDecision: "landed" | "signed" | "waived" | "bounced" | "held" | "unobserved";
    readonly agreement: "agree" | "disagree" | "unobserved";
  }[];
  /** Shadow decisions beyond the bounded window listing cap (GH-565 AC-08). */
  readonly landingShadowOmitted?: number;
  /** Agreement counts across the bounded landing-shadow listing (GH-565 AC-08). */
  readonly landingShadowCounts?: {
    readonly agree: number;
    readonly disagree: number;
    readonly unobserved: number;
  };
  /** The optional additive per-role context report (GH-556 DEC-07). */
  readonly context?: RetroContextReport;
};

/** The bounded export bundle (DM-7). */
export type RetroExportBundle = {
  readonly schemaId: typeof RETRO_EXPORT_SCHEMA;
  readonly level: RetroLevelName;
  readonly limit: number;
  readonly truncated: boolean;
  readonly chain: RetroChainVerdict;
  readonly records: readonly RetroEvidenceRecord[];
};

/* ------------------------------- collect ---------------------------------- */

/** One completed change selected as a collection target (DEC-5). */
export type RetroTargetSelection = {
  readonly state: "selected" | "empty";
  readonly changeRef?: string;
  readonly completedAt?: string;
  readonly reason?: string;
};

/** The bounded collection summary returned as `data` (F-1, DEC-14). */
export type RetroCollectSummary = {
  readonly level: RetroLevelName;
  readonly outcome: RetroCollectOutcome;
  readonly selection: RetroTargetSelection;
  readonly runId?: string;
  readonly counts: RetroRunCounts;
  readonly truth?: RetroTruthVerdict;
};

/* ------------------------------ failure types ----------------------------- */

/** A safe failure location: paths, positions, and bounded counts only. */
export type RetroFailureLocation = {
  readonly path?: string;
  readonly position?: number;
  readonly traceId?: string;
  readonly entriesProcessed?: number;
  readonly entriesPreserved?: number;
  readonly firstFlaggedPosition?: number;
};

/** The classified failure union the retro surfaces return. */
export type RetroFailure =
  | {
      readonly kind: "retro";
      readonly code: RetroErrorCode;
      readonly consequence: "not_landed";
      readonly location?: RetroFailureLocation;
      readonly summary?: string;
    }
  | {
      readonly kind: "state";
      readonly code: StateFailureCode;
      readonly consequence: "not_landed";
      readonly location: StateSafeLocation;
    }
  | {
      readonly kind: "input";
      readonly code: "input.value.rejected";
      readonly consequence: "not_landed";
      readonly location?: RetroFailureLocation;
      readonly summary?: string;
    };

export type RetroResult<T> = Result<T, RetroFailure>;

/* -------------------------------- ports ----------------------------------- */

/**
 * The sidecar's runtime-edge port: file primitives, permission checks,
 * randomness, and the keyed hash. Production implements it in
 * `state/driver/runtime-edge.ts`; tests inject byte-level fakes.
 */
export type RetroSidecarIo = {
  readonly stateDirectory: string;
  readonly workspaceId: string;
  readonly readTimeoutMs: number;
  readonly appendTimeoutMs: number;
  exists(path: string): boolean;
  readText(path: string): string;
  createExclusive(path: string, text: string): boolean;
  writeText(path: string, text: string): void;
  appendText(path: string, text: string): void;
  removeFile(path: string): void;
  ensureDirectory(path: string): void;
  verifyPermissions(path: string, kind: "file" | "directory"): boolean;
  applyPermissions(path: string, kind: "file" | "directory"): void;
  randomHex(bytes: number): string;
  keyedHash(keyHex: string, previousLink: string, content: string): string;
};

/** One delivered state record family read for a change (F-1). */
export type RetroStateFamilies = {
  readonly transitions: readonly PhaseTransitionRecord[];
  readonly closeouts: readonly StateJsonValue[];
  readonly telemetry: readonly StateJsonValue[];
};

/** The pm-notes typed retro notes read for a change (F-1). */
export type RetroNotesRead = {
  readonly retroNotes: readonly string[];
};

/**
 * The spend telemetry evidence one collection cites (GH-291 AC-F8-1).
 *
 * `present` carries the collector-truth figures: totals, per-role and per-model
 * numbers, timing summaries, and the reconciliation disclosure. `absent` is the
 * classified absence — never zeros.
 */
export type RetroSpendEvidence =
  | {
      readonly state: "present";
      readonly tokensByClass: SpendTokenTotals;
      readonly roles: readonly { readonly role: string; readonly tokens: number }[];
      readonly models: readonly { readonly model: string; readonly tokens: number }[];
      readonly timing: readonly { readonly phase: string; readonly durationMs: number | null }[];
      readonly reconciliation?: {
        readonly verdict: string;
        readonly tolerance: number;
        readonly basis: string;
      };
    }
  | { readonly state: "absent" };

/** A state-family read result: values or a classified failure. */
export type RetroStateFamiliesRead =
  | { readonly ok: true; readonly value: RetroStateFamilies }
  | { readonly ok: false; readonly error: RetroFailure };

/** A retro-notes read result: values or a classified failure. */
export type RetroNotesReadResult =
  | { readonly ok: true; readonly value: RetroNotesRead }
  | { readonly ok: false; readonly error: RetroFailure };

/** The collector's GET-only read seam; every function is injected. */
export type RetroCollectorRead = {
  readAuditLedger(query: AuditReadQuery): AuditReadResult<AuditReadOutcome>;
  readStateFamilies(changeRef: string): RetroStateFamiliesRead;
  readNotes(changeRef: string): RetroNotesReadResult;
  /**
   * The additive spend telemetry read (GH-291). `undefined` means no evidence
   * could be produced (an unreadable store); absence is the explicit
   * `{ state: "absent" }` value, never a damage re-projection.
   */
  readSpend?(changeRef: string): RetroSpendEvidence | undefined;
  /**
   * The additive context-trace read (GH-556). Optional: when undefined the
   * context-trace source is absent and no context record is appended.
   */
  readContext?(changeRef: string): RetroContextReadResult;
  /**
   * The additive compaction-telemetry read (GH-566). Optional: when undefined
   * the compaction-telemetry source is absent and no compaction record is
   * appended.
   */
  readCompactionTelemetry?(changeRef: string): RetroCompactionTelemetryRead;
};

/** A completed-change fact used for automatic target selection (DEC-5). */
export type RetroChangeFacts = {
  readonly changeRef: string;
  readonly completedAt?: string;
  readonly transitions: readonly PhaseTransitionRecord[];
};

/** The data-only command runtime the CLI edge composes. */
export type RetroCommandData = RetroCollectSummary | RetroReportData;

export type RetroCommandOutcome =
  | { readonly ok: true; readonly data: RetroCommandData }
  | {
      readonly ok: false;
      readonly error: RetroFailure;
      readonly partial?: string;
    };

export type RetroCommandRuntime = {
  collect(input: {
    readonly level: RetroLevelName;
    readonly changeRef?: string;
  }): RetroCommandOutcome | Promise<RetroCommandOutcome>;
  report(input: {
    readonly level: RetroLevelName;
  }): RetroCommandOutcome | Promise<RetroCommandOutcome>;
  /**
   * The read-only conflict audit (GH-442 DEC-01): one invocation audits one
   * landed change. Optional: a composition without the audit's injected facts
   * refuses the verb at the command grammar, never inside the runtime.
   */
  readonly conflicts?: RetroConflictAuditRuntime;
};

/* --------------------- conflict audit (GH-442 DEC-01..04) ------------------ */

/** One stored-contract blob read at a landed head (GH-442 DEC-04). */
export type RetroAuditStoredContractRead =
  | { readonly ok: true; readonly text: string }
  | {
      readonly ok: false;
      readonly reason: "record-missing" | "read-failed" | "over-cap";
      readonly detail?: string;
    };

/** The bounded landed-request discovery read the audit reuses (GH-442 DEC-03). */
export type RetroAuditDiscoveryRead =
  | {
      readonly ok: true;
      readonly items: readonly LandedRequest[];
      readonly truncated: boolean;
    }
  | { readonly ok: false; readonly code: string; readonly detail: string };

/**
 * The conflict audit's injected facts (GH-442 DEC-01..DEC-04): the
 * stored-contract read, the landed-request discovery, the landed-diff read
 * port, the base commit-date resolution, the merge-base lock table and the
 * single current invocation repository identity. Every fact arrives through
 * this seam; the composition itself stays read-only and writes nothing.
 */
export type RetroConflictAuditDeps = {
  /** The bounded landed-request discovery since the base commit date (counted truncation). */
  readonly landedRequestsSince: (sinceIso: string) => Promise<RetroAuditDiscoveryRead>;
  /** One stored-contract blob read at a landed head. */
  readonly readStoredContractAt: (input: {
    readonly headSha: string;
    readonly changeRef: string;
  }) => Promise<RetroAuditStoredContractRead>;
  /** The bounded landed-diff read port (DEC-03): at most the declared 500 paths. */
  readonly readLandedDiff: (query: LandedDiffQuery) => Promise<LandedDiffRead>;
  /** The base ref's commit date (ISO 8601); an unresolvable base refuses the invocation. */
  readonly resolveCommitDate: (ref: string) => string | undefined;
  /** The merge-base lock table, read once like the delivered conflict context. */
  readonly lockTable?: () => LockClasses | undefined | Promise<LockClasses | undefined>;
  /** The single current invocation repository identity. */
  readonly repository?: string;
};

/** One audit invocation's outcome: the payload or the typed refusal. */
export type RetroConflictAuditOutcome =
  | { readonly ok: true; readonly payload: RetroConflictAuditPayload }
  | { readonly ok: false; readonly code: string; readonly summary: string };

/** The read-only `retro conflicts <ref> [--base <base>]` runtime (GH-442 DEC-01, DEC-05): `--base` is the documented fallback when the audited landed record carries no resolvable recorded base facts. */
export type RetroConflictAuditRuntime = (input: {
  readonly ref: string;
  readonly base?: string;
}) => Promise<RetroConflictAuditOutcome>;

/* -------------------------------- bounds ---------------------------------- */

/** The declared audit-ledger read bound used by the collector (NFR-5). */
export const RETRO_AUDIT_READ_LIMIT = 1000 as const;

/** The declared read budget referenced at the admitted I/O seam (PIN-7). */
export const RETRO_READ_TIMEOUT_MS = 10000 as const;

/** The declared append budget referenced at the admitted I/O seam (PIN-7). */
export const RETRO_APPEND_TIMEOUT_MS = 30000 as const;

/** The export bound: no unbounded export path exists (PIN-8). */
export const RETRO_EXPORT_MAX_LIMIT = 1000 as const;

/** The one declared target ordering: completion DESC, then change ref ASC. */
export const RETRO_TARGET_ORDER = "completion-desc-ref-asc" as const;

/** The one declared not-landed consequence for every retro failure. */
export const RETRO_FAILURE_CONSEQUENCE = "not_landed" as const;
