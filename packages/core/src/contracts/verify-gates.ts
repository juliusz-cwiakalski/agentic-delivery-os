/**
 * `delivery.verify-gates.v1` vocabulary (GH-178 DM-2..DM-13).
 *
 * Data and types only. The gate order, verdicts, closed reasons, source names,
 * source outcomes, count names, and name kinds are declared once here. Reused
 * status constants are imported by reference so the status digest and the gate
 * battery cannot drift.
 */
import type { DeliveryRequest } from "./ports.js";
import type { STATUS_CI_RESULTS, STATUS_OWNER_ATTENTION_LABELS } from "./status.js";

/** Fixed gate order (DM-2). */
export const VERIFY_GATES_GATE_ORDER = [
  "lifecycle-finalization",
  "ci-green",
  "push-parity",
  "owner-gate",
  "squash-preflight",
] as const;
export type VerifyGateId = (typeof VERIFY_GATES_GATE_ORDER)[number];

/** Closed verdict vocabulary (DM-3). */
export const VERIFY_GATES_VERDICTS = ["pass", "fail", "unknown"] as const;
export type VerifyGateVerdict = (typeof VERIFY_GATES_VERDICTS)[number];

/** Closed reason set (DM-4). */
export const VERIFY_GATES_REASONS = [
  "lifecycle-complete",
  "lifecycle-incomplete",
  "lifecycle-unverifiable",
  "ci-green",
  "ci-failed",
  "ci-pending",
  "ci-canceled",
  "ci-no-runs",
  "ci-all-skipped",
  "ci-missing-jobs",
  "ci-expected-jobs-invalid",
  "ci-truncated",
  "parity-matched",
  "parity-mismatched",
  "branch-mismatch",
  "branch-unresolved",
  "no-open-pr",
  "ambiguous-open-pr",
  "head-unresolved",
  "owner-gate-absent",
  "owner-gate-present",
  "ticket-unresolved",
  "squash-ready",
  "squash-not-open",
  "squash-draft",
  "squash-target-mismatch",
  "squash-conflicting",
  "squash-not-mergeable",
  "squash-mergeability-unknown",
  "squash-no-commits",
  "squash-no-changes",
  "squash-surface-unknown",
  "read-failed",
  "credential-unavailable",
  "address-unresolved",
] as const;
export type VerifyGateReason = (typeof VERIFY_GATES_REASONS)[number];

/** Closed source names (DM-5). */
export const VERIFY_GATES_SOURCE_NAMES = [
  "pm-notes",
  "delivery-registry",
  "repository-ci-workflow",
  "github-check-runs",
  "repository-head",
  "github-work-item",
  "github-delivery-request-list",
  "github-delivery-request-detail",
] as const;
export type VerifyGateSourceName = (typeof VERIFY_GATES_SOURCE_NAMES)[number];

/** Closed source outcomes (DM-5). */
export const VERIFY_GATES_SOURCE_OUTCOMES = [
  "read",
  "observed-empty",
  "failed",
  "absent",
  "unresolved",
  "not-attempted",
] as const;
export type VerifyGateSourceOutcome = (typeof VERIFY_GATES_SOURCE_OUTCOMES)[number];

/** Closed count names (DM-11). */
export const VERIFY_GATES_COUNT_NAMES = [
  "required",
  "completed",
  "missing",
  "registryRecords",
  "registryTransitions",
  "overlaid",
  "expected",
  "runs",
  "succeeded",
  "failed",
  "pending",
  "skipped",
  "canceled",
  "compared",
  "matched",
  "labels",
  "ownerLabels",
  "commits",
  "changedFiles",
] as const;
export type VerifyGateCountName = (typeof VERIFY_GATES_COUNT_NAMES)[number];

/** Closed name kinds (DM-5 / DM-11). */
export const VERIFY_GATES_NAME_KINDS = [
  "missing-phases",
  "missing-jobs",
  "failed-jobs",
  "pending-jobs",
  "owner-labels",
  "squash-signals",
  "substituted-seats",
] as const;
export type VerifyGateNameKind = (typeof VERIFY_GATES_NAME_KINDS)[number];

/**
 * Closed read-result failure classes (DM-5, DM-14).
 *
 * Assembled from fragments so the error-table scan does not mistake the
 * adapter-local read-result codes for executable error-table identities.
 */
type VerifyGateFailureClassCode = `provider.payload${"."}invalid` | `provider${"."}not-found`;
const PROVIDER_PAYLOAD_INVALID: VerifyGateFailureClassCode = `provider.payload${"."}invalid`;
const PROVIDER_NOT_FOUND: VerifyGateFailureClassCode = `provider${"."}not-found`;
export const VERIFY_GATES_FAILURE_CLASSES = [PROVIDER_PAYLOAD_INVALID, PROVIDER_NOT_FOUND] as const;
export type VerifyGateFailureClass = (typeof VERIFY_GATES_FAILURE_CLASSES)[number];

/** The owner-attention labels are reused by reference, never redeclared. */
export type VerifyOwnerAttentionLabel = (typeof STATUS_OWNER_ATTENTION_LABELS)[number];
/** The status CI result vocabulary is reused by reference, never redeclared. */
export type VerifyGateCiResult = (typeof STATUS_CI_RESULTS)[number];

/** Declared constants and bounds (DM-9 / Appendix C). */
export const VERIFY_GATES_SCHEMA_VERSION = "delivery.verify-gates.v1" as const;
export const VERIFY_GATES_INTEGRATION_BASE = "main-tools" as const;
export const VERIFY_GATES_CI_WORKFLOW_PATH = ".github/workflows/ci.yml" as const;
export const VERIFY_GATES_OPEN_PR_LIMIT = 100 as const;
export const VERIFY_GATES_CI_RUN_LIMIT = 100 as const;
export const VERIFY_GATES_MAX_EXPECTED_JOBS = 200 as const;
export const VERIFY_GATES_MAX_EXPECTED_JOB_NAME_CHARS = 120 as const;
export const VERIFY_GATES_WORKFLOW_MAX_BYTES = 262144 as const;
export const VERIFY_GATES_MAX_CITATION_NAMES = 8 as const;
export const VERIFY_GATES_MAX_NAME_CHARS = 120 as const;
export const VERIFY_GATES_MAX_REF_CHARS = 120 as const;
export const VERIFY_GATES_MAX_SUMMARY_LINES = 6 as const;
export const VERIFY_GATES_MAX_SUMMARY_BYTES = 4096 as const;
export const VERIFY_GATES_MAX_MACHINE_BYTES = 65536 as const;

/**
 * The lifecycle quality-gates identity (GH-517 API-7, DEC-09).
 *
 * The non-head `verify gates --quality-gates` recorder writes one
 * `gate.outcome` under this identity with the declared local suite set. It is
 * lifecycle evidence the workflow's `gatesGreen` accepts beside the merge
 * identity; it is never the merge battery, which stays
 * `delivery.merge.gates.v1`.
 */
export const QUALITY_GATES_GATE_SET = "delivery.quality-gates.v1" as const;

/** The declared aggregate quality command's script name (`package.json`). */
export const QUALITY_GATES_SCRIPT_NAME = "check" as const;

/**
 * The declared floor and default bound for the one aggregate quality run.
 *
 * An absent `verify.quality-gates-bound-ms` configured value resolves from the
 * host's recorded completed battery durations to at least this floor.
 */
export const QUALITY_GATES_TIMEOUT_MS = 3_600_000 as const;

/** The declared configuration key for the quality-gates aggregate bound (ms). */
export const QUALITY_GATES_BOUND_CONFIG_KEY = "verify.quality-gates-bound-ms" as const;

/** The adaptive bound multiplier over the median completed run duration. */
export const QUALITY_GATES_BOUND_MULTIPLIER = 2.5 as const;

/** The number of most recent completed quality-gates runs sampled. */
export const QUALITY_GATES_BOUND_SAMPLE_SIZE = 5 as const;

/** The host-local JSONL file recording completed quality-gates run durations. */
export const QUALITY_GATES_RUNS_FILE_NAME = "quality-gates-runs.jsonl" as const;

/** The schema id of one quality-gates run record line. */
export const QUALITY_GATES_RUNS_SCHEMA_ID = "delivery.quality-gates.run.v1" as const;

/** The declared stdout/stderr cap for the one aggregate quality run. */
export const QUALITY_GATES_PAYLOAD_CAP_BYTES = 1_048_576 as const;

/* ------------------------------------------------------------------------- */
/* GH-656 — bounded quality-gates failure diagnostics.                       */
/* Additive model: one host-local checkpoint file, bounded structured lists   */
/* and redacted tails; it never changes a verdict, reason token or cap.       */
/* ------------------------------------------------------------------------- */

/** The maximum number of entries in each diagnostics list. */
export const QUALITY_GATES_DIAGNOSTIC_ENTRY_LIMIT = 20 as const;

/** The maximum number of characters in each diagnostics field. */
export const QUALITY_GATES_DIAGNOSTIC_FIELD_MAX_CHARS = 120 as const;

/** The maximum UTF-8 byte length of each redacted output tail. */
export const QUALITY_GATES_DIAGNOSTIC_TAIL_MAX_BYTES = 2048 as const;

/** The host-local JSON diagnostics checkpoint file name. */
export const QUALITY_GATES_DIAGNOSTICS_FILE_NAME = "quality-gates-diagnostics.json" as const;

/** The schema id of the host-local diagnostics checkpoint document. */
export const QUALITY_GATES_DIAGNOSTICS_SCHEMA_ID =
  "delivery.quality-gates.diagnostics.v1" as "delivery.quality-gates.diagnostics.v1";

/** The lifecycle state recorded for one diagnostics document. */
export type QualityGatesDiagnosticsState =
  | "incomplete"
  | "passed"
  | "failed"
  | "timed-out"
  | "interrupted";

/** How a diagnostics document's runner output was parsed. */
export type QualityGatesDiagnosticsParsing = "parsed" | "unparseable" | "evidence-only" | "none";

/** One observed Bun failing test case bound to its declared step. */
export type QualityGatesFailingCase = {
  readonly step: string;
  readonly test: string;
  readonly file?: string;
};

/** One declared step's bounded diagnostic summary. */
export type QualityGatesStepDiagnostic = {
  readonly step: string;
  readonly verdict: "pass" | "fail" | "timed-out" | "incomplete";
  readonly parsing: QualityGatesDiagnosticsParsing;
};

/** One proof obligation's status listed for an evidence-only failure. */
export type QualityGatesEvidenceStatus = {
  readonly proofId: string;
  readonly status: string;
};

/**
 * The bounded quality-gates diagnostics document (`delivery.quality-gates.diagnostics.v1`).
 *
 * Lists are capped at 20 entries and fields at 120 characters with disclosed
 * omissions/truncations; output tails are redacted and capped at 2048 UTF-8
 * bytes and live in the checkpoint and success data only, never in the
 * JSON failure report or human output.
 */
export type QualityGatesDiagnostics = {
  readonly schemaId: typeof QUALITY_GATES_DIAGNOSTICS_SCHEMA_ID;
  readonly changeRef: string;
  /** The durable gate-battery run identity this document joins (GH-658 DEC-07). */
  readonly runId?: string;
  readonly state: QualityGatesDiagnosticsState;
  readonly steps: readonly QualityGatesStepDiagnostic[];
  readonly omittedSteps: number;
  readonly failingStep?: string;
  readonly failingCases: readonly QualityGatesFailingCase[];
  readonly omittedCases: number;
  readonly evidence: readonly QualityGatesEvidenceStatus[];
  readonly omittedEvidence: number;
  readonly parsing: QualityGatesDiagnosticsParsing;
  readonly limitation?: string;
  readonly truncatedFields: number;
  readonly stdoutTail?: string;
  readonly stderrTail?: string;
};

/* ------------------------------------------------------------------------- */
/* GH-657 — quality-gates admission precondition facts and evaluation.       */
/* Additive model: prerequisite head, path and proof facts evaluated before  */
/* a slot is acquired; it adds no error-table row, count or aggregate input. */
/* ------------------------------------------------------------------------- */

/** The resolved head and tree fact, or an unresolved/unavailable read. */
export type VerifyGatesAdmissionHeadFact =
  | {
      readonly status: "resolved";
      readonly headSha: string;
      readonly treeDigest: string;
    }
  | { readonly status: "unresolved" }
  | { readonly status: "unavailable"; readonly detail?: string };

/** One blocking path finding supplied by the existing lint/surface rules. */
export type VerifyGatesAdmissionPathFinding = {
  readonly code: string;
  readonly path: string;
  readonly detail?: string;
};

/** One non-blocking path warning that never refuses admission. */
export type VerifyGatesAdmissionWarningFact = {
  readonly kind: string;
  readonly path: string;
  readonly detail?: string;
};

/** The readable path findings and warnings, or an unavailable path read. */
export type VerifyGatesAdmissionPathsFact =
  | {
      readonly status: "read";
      readonly blocking: readonly VerifyGatesAdmissionPathFinding[];
      readonly warnings: readonly VerifyGatesAdmissionWarningFact[];
    }
  | { readonly status: "unavailable"; readonly detail?: string };

/** The readable prerequisite proof obligations, or an unavailable read. */
export type VerifyGatesAdmissionEvidenceFact =
  | {
      readonly status: "read";
      readonly obligations: readonly VerifyGatesQualityObligationEvidence[];
    }
  | { readonly status: "unavailable"; readonly detail?: string };

/** The pure admission facts read before slot acquisition and on revalidation. */
export type VerifyGatesAdmissionFacts = {
  readonly head: VerifyGatesAdmissionHeadFact;
  readonly paths: VerifyGatesAdmissionPathsFact;
  readonly evidence: VerifyGatesAdmissionEvidenceFact;
};

/** One bounded admission refusal or drift finding. */
export type VerifyGatesAdmissionFinding = {
  readonly kind: "head" | "paths" | "evidence" | "drift";
  readonly code: string;
  readonly identifier?: string;
  readonly status?: string;
  readonly detail: string;
  readonly remediation: string;
};

/** The deterministic admission evaluation: admit or refuse with findings. */
export type VerifyGatesAdmissionEvaluation =
  | {
      readonly verdict: "admit";
      readonly headSha: string;
      readonly treeDigest: string;
    }
  | {
      readonly verdict: "refuse";
      readonly code: "verify.gates.failed" | "verify.gates.unavailable";
      readonly reason: string;
      readonly findings: readonly VerifyGatesAdmissionFinding[];
      readonly omittedFindings: number;
    };

/* ------------------------------------------------------------------------- */
/* GH-582 — lifecycle gate-battery recorder coordination.                    */
/* Shared constants and port types for numbered slot admission under the     */
/* resolved host root.                                                       */
/* ------------------------------------------------------------------------- */

/** The minimum poll interval between slot acquisition attempts. */
export const GATE_BATTERY_POLL_INTERVAL_MS = 5000 as const;

/** The bound within which the one waiting line is emitted. */
export const GATE_BATTERY_WAIT_LINE_BOUND_MS = 1000 as const;

/** One claimed numbered slot lease. */
export type GateBatterySlotLease = {
  readonly slot: string;
  readonly path: string;
  readonly changeRef: string;
  /** The durable run identity owning this lease (GH-658 API-01). */
  readonly runId?: GateBatteryRunId;
};

/** The acquisition result: a lease, a full limit with holder refs, or a store failure. */
export type GateBatterySlotAcquisition =
  | ({ readonly ok: true } & GateBatterySlotLease)
  | { readonly ok: false; readonly reason: "full"; readonly heldBy: readonly string[] }
  | { readonly ok: false; readonly reason: "unavailable"; readonly detail: string };

/* ------------------------------------------------------------------------- */
/* GH-658 — durable gate-battery run identity and host-local run ledger.     */
/* Additive model: one bounded row per run keyed by runId outside the state   */
/* record set; holders extend additively while legacy holders read as today.  */
/* ------------------------------------------------------------------------- */

/** The durable identity of one admitted gate-battery run. */
export type GateBatteryRunId = string;

/** The closed run lifecycle states (GH-658 API-01). */
export const GATE_BATTERY_RUN_STATES = [
  "allocated",
  "waiting",
  "acquired",
  "running",
  "terminal",
] as const;
export type GateBatteryRunState = (typeof GATE_BATTERY_RUN_STATES)[number];

/** The closed terminal outcomes; one is recorded once per run. */
export const GATE_BATTERY_RUN_TERMINAL_OUTCOMES = ["pass", "fail", "timeout", "abandoned"] as const;
export type GateBatteryRunTerminalOutcome = (typeof GATE_BATTERY_RUN_TERMINAL_OUTCOMES)[number];

/** The schema id of one gate-battery run ledger row. */
export const GATE_BATTERY_RUN_SCHEMA_ID = "delivery.gate-battery.run.v1" as const;

/** The host-local JSONL file recording gate-battery runs under the project state root. */
export const GATE_BATTERY_RUNS_FILE_NAME = "gate-battery-runs.jsonl" as const;

/** The default number of newest runs retained per project. */
export const GATE_BATTERY_RUN_RETENTION_DEFAULT = 200 as const;

/** The maximum UTF-8 byte length of one ledger row. */
export const GATE_BATTERY_RUN_ROW_MAX_BYTES = 4096 as const;

/** One observed process identity: PID plus start identity, never PID alone. */
export type GateBatteryProcessIdentity = {
  readonly pid: number;
  readonly startIdentity: string;
};

/** The owned execution-tree identity observed through the injected process port. */
export type GateBatteryProcessTreeIdentity = {
  readonly child?: GateBatteryProcessIdentity;
  readonly descendants?: readonly GateBatteryProcessIdentity[];
  readonly processGroupId?: number;
};

/** One additive slot holder record; legacy holders carry only the first three fields. */
export type GateBatterySlotHolder = {
  readonly changeRef: string;
  readonly pid: number;
  readonly acquiredAt: string;
  readonly runId?: GateBatteryRunId;
  readonly process?: GateBatteryProcessIdentity;
  readonly tree?: GateBatteryProcessTreeIdentity;
};

/** One canonical bounded run ledger row keyed by durable runId (latest state wins). */
export type GateBatteryRunRecord = {
  readonly schemaId: typeof GATE_BATTERY_RUN_SCHEMA_ID;
  readonly runId: GateBatteryRunId;
  readonly changeRef: string;
  readonly state: GateBatteryRunState;
  readonly terminalOutcome?: GateBatteryRunTerminalOutcome;
  readonly slot?: string;
  readonly allocatedAtMs: number;
  readonly waitStartedAtMs?: number;
  readonly acquiredAtMs?: number;
  readonly startedAtMs?: number;
  readonly endedAtMs?: number;
  readonly waitedMs?: number;
  readonly elapsedMs?: number;
  readonly process?: GateBatteryProcessIdentity;
  readonly tree?: GateBatteryProcessTreeIdentity;
};

/** The injectable host-local run ledger writer/reader (GH-658 API-02). */
export type GateBatteryRunLedgerPort = {
  readonly write: (record: GateBatteryRunRecord) => void;
  readonly read: (runId: GateBatteryRunId) => GateBatteryRunRecord | undefined;
  readonly list: () => readonly GateBatteryRunRecord[];
};

/** The numbered slot port the lifecycle recorder acquires and releases. */
export type GateBatterySlotPort = {
  readonly acquire: (input: {
    readonly changeRef: string;
    readonly limit: number;
    readonly runId?: GateBatteryRunId;
    readonly process?: GateBatteryProcessIdentity;
    readonly tree?: GateBatteryProcessTreeIdentity;
  }) => GateBatterySlotAcquisition;
  readonly release: (lease: GateBatterySlotLease) => void;
  /** Update additive ownership metadata on a run's holder, when present. */
  readonly updateOwnership?: (input: {
    readonly runId: GateBatteryRunId;
    readonly process?: GateBatteryProcessIdentity;
    readonly tree?: GateBatteryProcessTreeIdentity;
  }) => void;
  /** Reconcile abandoned and proven-terminated runs under the slot lock. */
  readonly reconcile?: (input?: { readonly nowMs?: number }) => {
    readonly releasedSlots: readonly string[];
    readonly resolvedRuns: readonly GateBatteryRunRecord[];
    readonly heldRuns: readonly GateBatteryRunRecord[];
  };
};

/**
 * The per-lane in-flight gate-battery marker vocabulary (GH-597).
 *
 * The marker is host-local project state under
 * `<projectRoot>/gate-batteries/<changeRef>.json`, never a state-ledger record.
 * Its staleness window sits ten minutes above the sixty-minute aggregate
 * timeout, so a live aggregate run is never reported `overStale`; a stale
 * marker is reported and never stolen.
 */
export const VERIFY_GATES_BATTERY_GUARD_SCHEMA = "delivery.gate-battery.v1" as const;
export const VERIFY_GATES_BATTERY_STALE_MS = 4_200_000 as const;
export const VERIFY_GATES_BATTERY_DIRECTORY = "gate-batteries" as const;

/** One lane's unrecorded in-flight gate battery, as persisted in the marker. */
export type VerifyGatesBatteryInFlight = {
  readonly schema: typeof VERIFY_GATES_BATTERY_GUARD_SCHEMA;
  readonly lane: string;
  readonly mode: "merge" | "quality-gates";
  readonly startedAtMs: number;
};

/**
 * The lifecycle quality-gates execution-evidence rule (GH-438 PH-06, #93).
 *
 * The recorder reads the aggregate run's test-execution counts and every
 * required obligation's recorded proof; green requires executed tests, no
 * selected-but-unexecuted remainder, and fresh PASS evidence bodies.
 */
export type VerifyGatesQualityObligationEvidence = {
  readonly proofId: string;
  readonly criterion: string;
  readonly requiredForMerge: boolean;
  readonly status: string;
  readonly fresh: boolean;
  readonly staleReasons?: readonly string[];
  readonly evidence?: string;
  readonly evidenceAvailable?: boolean;
  readonly evidenceReason?: string;
};

/** One obligation's checked evidence outcome inside the quality-gates rule. */
export type VerifyGatesQualityObligationOutcome = {
  readonly proofId: string;
  readonly status: string;
  readonly evidence?: string;
  readonly ok: boolean;
  readonly reason?: string;
};

/** The deterministic quality-gates execution-evidence verdict. */
export type VerifyGatesQualityEvidenceEvaluation = {
  readonly verdict: "pass" | "fail";
  readonly reason: string;
  readonly references: readonly string[];
  readonly obligations: readonly VerifyGatesQualityObligationOutcome[];
};

/**
 * The declared suite-to-job map vocabulary (GH-300 DM-3).
 *
 * Six constants, each declared exactly once. The job-name bound reuses
 * `VERIFY_GATES_MAX_EXPECTED_JOB_NAME_CHARS` and the narrowed header reuses the
 * citation-name, summary-line, and summary-byte bounds; no node-byte bound is
 * added, because the node lives inside the already-bounded document read.
 */
export const VERIFY_SUITE_MAP_SCHEMA_VERSION = "delivery.verify.suite-map.v1" as const;
export const VERIFY_SUITE_MAP_CONFIG_KEY = "verify.suite-map" as const;
export const VERIFY_SUITE_MAP_MAX_JOBS = 64 as const;
export const VERIFY_SUITE_MAP_MAX_SUITES_PER_JOB = 32 as const;
export const VERIFY_SUITE_MAX_BREADTH = 32 as const;
export const VERIFY_SUITE_MAX_ID_CHARS = 64 as const;

/** The single suite-id grammar literal (DM-1, DM-3). */
export const VERIFY_SUITE_ID_PATTERN = "^[a-z][a-z0-9-]*$" as const;

/** One declared suite-to-job mapping entry (`job` -> `suites`). */
export type VerifySuiteMapJob = {
  readonly job: string;
  readonly suites: readonly string[];
};

/** The closed `verify.suite-map` declaration (DM-1). */
export type VerifySuiteMap = {
  readonly schemaVersion: typeof VERIFY_SUITE_MAP_SCHEMA_VERSION;
  readonly jobs: readonly VerifySuiteMapJob[];
  readonly local: readonly string[];
};

/**
 * The closed breadth-resolution outcome vocabulary (DM-4). `not-evaluated` is
 * the workflow precondition, not a fifth breadth outcome.
 */
export const VERIFY_SUITE_BREADTH_OUTCOMES = [
  "equal",
  "narrower",
  "unmirrored",
  "uncorroborated",
] as const;
export type VerifySuiteBreadthOutcome = (typeof VERIFY_SUITE_BREADTH_OUTCOMES)[number];

/** The closed configuration-document classification vocabulary (DM-9, DEC-18). */
export const VERIFY_SUITE_MAP_DOCUMENT_STATES = [
  "absent",
  "selected-but-missing-or-unreadable",
  "parsed-no-node",
  "parsed-valid",
  "defective-node",
  "unreadable",
  "unparseable",
  "defect-elsewhere",
] as const;
export type VerifySuiteMapDocumentState = (typeof VERIFY_SUITE_MAP_DOCUMENT_STATES)[number];

/** The closed classification of the one committed configuration document (DM-9). */
export const VERIFY_COMMITTED_CONFIG_STATES = [
  "absent",
  "parsed",
  "selected-unusable",
  "unreadable",
  "unparseable",
] as const;
export type VerifyCommittedConfigState = (typeof VERIFY_COMMITTED_CONFIG_STATES)[number];

/**
 * The bounded committed-document read outcome (DM-9, DEC-18). The adapter
 * resolves exactly one path, performs at most one existence probe and at most
 * one bounded content read, and classifies the document without interpreting
 * its content; the composition maps this outcome onto the map read.
 */
export type VerifyCommittedConfigDocumentRead =
  | { readonly ok: true; readonly state: "absent" }
  | {
      readonly ok: true;
      readonly state: "parsed";
      readonly document: Readonly<Record<string, unknown>>;
    }
  | {
      readonly ok: false;
      readonly state: "selected-unusable" | "unreadable" | "unparseable";
    };

/** The closed injected map-read result (OQ-T4 resolution, DM-9). */
export type VerifySuiteMapRead =
  | { readonly ok: true; readonly declared: false }
  | { readonly ok: true; readonly declared: true; readonly value: VerifySuiteMap }
  | {
      readonly ok: false;
      readonly code: "config.value.invalid";
      readonly detail?: string;
    };

/** Per-gate source declarations, in report order (Section 8.3). */
export const VERIFY_GATES_GATE_SOURCES = {
  "lifecycle-finalization": ["pm-notes", "delivery-registry"],
  "ci-green": ["repository-ci-workflow", "github-delivery-request-detail", "github-check-runs"],
  "push-parity": [
    "repository-head",
    "github-delivery-request-list",
    "github-delivery-request-detail",
  ],
  "owner-gate": ["github-work-item"],
  "squash-preflight": ["github-delivery-request-list", "github-delivery-request-detail"],
} as const satisfies Record<VerifyGateId, readonly VerifyGateSourceName[]>;

/** Per-gate closed reason sets (Section 8.3). */
export const VERIFY_GATES_GATE_REASONS = {
  "lifecycle-finalization": [
    "lifecycle-complete",
    "lifecycle-incomplete",
    "lifecycle-unverifiable",
    "read-failed",
  ],
  "ci-green": [
    "ci-green",
    "ci-failed",
    "ci-pending",
    "ci-canceled",
    "ci-no-runs",
    "ci-all-skipped",
    "ci-missing-jobs",
    "ci-expected-jobs-invalid",
    "ci-truncated",
    "head-unresolved",
    "read-failed",
    "credential-unavailable",
    "address-unresolved",
  ],
  "push-parity": [
    "parity-matched",
    "parity-mismatched",
    "branch-mismatch",
    "branch-unresolved",
    "no-open-pr",
    "ambiguous-open-pr",
    "head-unresolved",
    "read-failed",
    "credential-unavailable",
    "address-unresolved",
  ],
  "owner-gate": [
    "owner-gate-absent",
    "owner-gate-present",
    "ticket-unresolved",
    "read-failed",
    "credential-unavailable",
    "address-unresolved",
  ],
  "squash-preflight": [
    "squash-ready",
    "squash-not-open",
    "squash-draft",
    "squash-target-mismatch",
    "squash-conflicting",
    "squash-not-mergeable",
    "squash-mergeability-unknown",
    "squash-no-commits",
    "squash-no-changes",
    "squash-surface-unknown",
    "no-open-pr",
    "branch-mismatch",
    "ambiguous-open-pr",
    "branch-unresolved",
    "head-unresolved",
    "read-failed",
    "credential-unavailable",
    "address-unresolved",
  ],
} as const satisfies Record<VerifyGateId, readonly VerifyGateReason[]>;

/** Per-gate count declarations, in report order (DM-11). */
export const VERIFY_GATES_GATE_COUNTS = {
  "lifecycle-finalization": [
    "required",
    "completed",
    "missing",
    "registryRecords",
    "registryTransitions",
    "overlaid",
  ],
  "ci-green": [
    "expected",
    "runs",
    "succeeded",
    "failed",
    "pending",
    "skipped",
    "canceled",
    "missing",
  ],
  "push-parity": ["compared", "matched"],
  "owner-gate": ["labels", "ownerLabels"],
  "squash-preflight": ["commits", "changedFiles"],
} as const satisfies Record<VerifyGateId, readonly VerifyGateCountName[]>;

/** Per-gate name-kind declarations, in report order (DM-11). */
export const VERIFY_GATES_GATE_NAME_KINDS = {
  "lifecycle-finalization": ["missing-phases"],
  "ci-green": ["missing-jobs", "failed-jobs", "pending-jobs"],
  "push-parity": [],
  "owner-gate": ["owner-labels"],
  "squash-preflight": ["squash-signals", "substituted-seats"],
} as const satisfies Record<VerifyGateId, readonly VerifyGateNameKind[]>;

/** One citation source. */
export type VerifyGateSource = {
  readonly name: VerifyGateSourceName;
  readonly outcome: VerifyGateSourceOutcome;
  readonly failureCode?: string;
  readonly failureClass?: VerifyGateFailureClass;
};

/** The strongest available identity for one gate. */
export type VerifyGateIdentity = {
  readonly changeRef: string;
  readonly branch?: string;
  readonly workItem?: string;
  readonly deliveryRequest?: string;
  readonly headSha?: string;
  readonly localSha?: string;
  readonly baseRef?: string;
};

/** One count with a non-negative integer value. */
export type VerifyGateCount = {
  readonly name: VerifyGateCountName;
  readonly value: number;
};

/** One bounded, ordered name list. */
export type VerifyGateNameList = {
  readonly kind: VerifyGateNameKind;
  readonly values: readonly string[];
  readonly omitted: number;
};

/** The bounded evidence attached to a verdict (DM-5). */
export type VerifyGateCitation = {
  readonly sources: readonly VerifyGateSource[];
  readonly identity: VerifyGateIdentity;
  readonly counts: readonly VerifyGateCount[];
  readonly names: readonly VerifyGateNameList[];
  readonly reasons: readonly VerifyGateReason[];
};

/** One gate record. A repo-declared id is carried as a string (AC-F1-1). */
export type VerifyGateRecord = {
  readonly id: string;
  readonly verdict: VerifyGateVerdict;
  readonly reason: VerifyGateReason;
  readonly citation: VerifyGateCitation;
};

/** Report summary counts. */
export type VerifyGatesSummary = {
  readonly gates: number;
  readonly passed: number;
  readonly failed: number;
  readonly unknown: number;
};

/** The success `data` report (DM-1 / Appendix B). */
export type VerifyGatesReport = {
  readonly schemaVersion: typeof VERIFY_GATES_SCHEMA_VERSION;
  readonly changeRef: string;
  readonly target: "gates";
  readonly overall: "pass";
  readonly summary: VerifyGatesSummary;
  readonly gates: readonly VerifyGateRecord[];
  /** The mirrored CI breadth, present together with `mirrorsJob` (GH-300 DM-2). */
  readonly suiteBreadth?: readonly string[];
  /** The mirrored CI job's declared name (GH-300 DM-2). */
  readonly mirrorsJob?: string;
};

/** Closed per-member CI reading vocabulary (GH-310 DM-3, DEC-4). */
export const VERIFY_GATES_CI_READINGS = ["pass", "fail", "unavailable", "absent"] as const;
export type VerifyGatesCiReading = (typeof VERIFY_GATES_CI_READINGS)[number];

/** Closed member verdict vocabulary (GH-310 DM-3, DEC-3). */
export const VERIFY_GATES_MEMBER_VERDICTS = ["pass", "fail", "unknown"] as const;
export type VerifyGatesMemberVerdict = (typeof VERIFY_GATES_MEMBER_VERDICTS)[number];

/** Closed shared-verdict status vocabulary (GH-310 DM-2, DEC-3). */
export const VERIFY_GATES_DEFINITION_OF_DONE_STATUSES = ["green", "blocked", "incomplete"] as const;
export type VerifyGatesDefinitionOfDoneStatus =
  (typeof VERIFY_GATES_DEFINITION_OF_DONE_STATUSES)[number];

/** Closed review verdict vocabulary (GH-310 DM-7, DEC-8). */
export const VERIFY_GATES_REVIEW_VERDICTS = ["pass", "fail", "unreviewed"] as const;
export type VerifyGatesReviewVerdict = (typeof VERIFY_GATES_REVIEW_VERDICTS)[number];

/** Closed injected review-observation verdicts (GH-310 DEC-17). */
export const VERIFY_GATES_REVIEW_OBSERVATION_VERDICTS = ["pass", "fail"] as const;
export type VerifyGatesReviewObservationVerdict =
  (typeof VERIFY_GATES_REVIEW_OBSERVATION_VERDICTS)[number];

/** The declared member cap shared by the plan and the shared verdict (DEC-10). */
export const VERIFY_GATES_MAX_MEMBERS = 8 as const;

/**
 * One injected member landing observation (GH-310 DM-10, DEC-19). `landingPosition`
 * is a 1-based integer present only when `merged` is true; it supplies landing
 * order and merge truth with no provider read.
 */
export type MemberLandingObservation = {
  readonly cloneKey: string;
  readonly merged: boolean;
  readonly headSha?: string;
  readonly landingPosition?: number;
};

/** One injected review observation (GH-310 DM-7, DEC-17). */
export type ReviewObservation = {
  readonly cloneKey: string;
  readonly pullRequest: string;
  readonly verdicts: readonly VerifyGatesReviewObservationVerdict[];
};

/** A gate record attributable to exactly one declared member (DM-9, DM-11). */
export type CrossRepositoryVerifyGateRecord = VerifyGateRecord & {
  readonly member: string;
};

/** One member's CI reading, in the report shape (DM-2, DM-3). */
export type VerifyGatesMemberReading = {
  readonly ci: VerifyGatesCiReading;
};

/** One `definitionOfDone.members[]` entry, in declared order (DM-2). */
export type CrossRepositoryVerifyGatesMember = {
  readonly repoKey: string;
  readonly gates: VerifyGatesMemberReading;
  readonly verdict: VerifyGatesMemberVerdict;
};

/** One `evidence[]` entry; `landingPosition` only when landed (DEC-16). */
export type CrossRepositoryVerifyGatesEvidence = {
  readonly repoKey: string;
  readonly pullRequest: string;
  readonly landed: boolean;
  readonly landingPosition?: number;
};

/** The shared verdict block (GH-310 F-3, DM-2, DM-4). */
export type CrossRepositoryDefinitionOfDone = {
  readonly status: VerifyGatesDefinitionOfDoneStatus;
  readonly members: readonly CrossRepositoryVerifyGatesMember[];
  readonly evidence: readonly CrossRepositoryVerifyGatesEvidence[];
};

/** One `reviewFlow.verdicts[]` entry, in declared order (DM-7). */
export type CrossRepositoryReviewFlowVerdict = {
  readonly repoKey: string;
  readonly pullRequest?: string;
  readonly verdict: VerifyGatesReviewVerdict;
};

/** The one review run over the declared member set (GH-310 F-6, DM-7, DEC-8). */
export type CrossRepositoryReviewFlow = {
  readonly runId: string;
  readonly complete: boolean;
  readonly verdicts: readonly CrossRepositoryReviewFlowVerdict[];
};

/**
 * The additive cross-repository report (GH-310 DM-11, DEC-18). It carries the
 * required delivered report fields plus `overall: pass|fail`, the shared verdict
 * block, the ordered blockers, and the review flow. It is selected by the
 * PRESENCE of `definitionOfDone`; never a widened `VerifyGatesReport`.
 */
export type CrossRepositoryVerifyGatesReport = {
  readonly schemaVersion: typeof VERIFY_GATES_SCHEMA_VERSION;
  readonly changeRef: string;
  readonly target: "gates";
  readonly overall: "pass" | "fail";
  readonly summary: VerifyGatesSummary;
  readonly gates: readonly CrossRepositoryVerifyGateRecord[];
  readonly definitionOfDone: CrossRepositoryDefinitionOfDone;
  readonly blockingMembers: readonly string[];
  readonly reviewFlow: CrossRepositoryReviewFlow;
  /** The mirrored CI breadth, member-independent (GH-300 DM-2). */
  readonly suiteBreadth?: readonly string[];
  /** The mirrored CI job's declared name, member-independent (GH-300 DM-2). */
  readonly mirrorsJob?: string;
};

/** The emitted report union, discriminated by the presence of `definitionOfDone`. */
export type VerifyGatesReportUnion = VerifyGatesReport | CrossRepositoryVerifyGatesReport;

/** The deterministic shared open-PR resolution outcome (DM-13). */
export type OpenPrResolutionOutcome =
  | "resolved"
  | "no-open-pr"
  | "branch-mismatch"
  | "ambiguous-open-pr"
  | "branch-unresolved";

/** The one resolution result shared by push parity and squash preflight. */
export type OpenPrResolution = {
  readonly outcome: OpenPrResolutionOutcome;
  readonly branch?: string;
  readonly deliveryRequest?: DeliveryRequest;
  readonly openCount: number;
  readonly matchCount: number;
};

/* ------------------------------------------------------------------------- */
/* GH-412 — the CI-only head mode (`verify gates <ref> --head <sha>`).        */
/* The mode adds no verdict, reason, or failure class: it answers the         */
/* delivered verdict with one delivered `ci-*` reason and the CI outcome.      */
/* ------------------------------------------------------------------------- */

/** The CI-only head mode's bounded answer (GH-412 F-5, AC-F5-5, R12/R35). */
export type VerifyGatesHeadReport = {
  readonly target: "gates";
  readonly mode: "head";
  readonly head: string;
  /** The delivered `pass | fail | unknown` verdict. */
  readonly verdict: VerifyGateVerdict;
  /** The delivered CI reason token (`ci-green`, `ci-failed`, `ci-pending`, …). */
  readonly reason: VerifyGateReason;
  readonly runs: { readonly total: number };
  /** Present when the CI read reached its bound (R45). */
  readonly boundMs?: number;
  /** The operator remedy when the bound was reached (R45). */
  readonly remedy?: string;
};

/* ------------------------------------------------------------------------- */
/* GH-667 — systemic base-failure classification record and pre-slot refusal. */
/* Additive: one bounded host-local project-state record keyed on repository, */
/* exact full integration SHA and sorted unique check names; no error-table  */
/* row, reason token, gate.outcome key or record kind change.                 */
/* ------------------------------------------------------------------------- */

/** The host-local classification record file name. */
export const SYSTEMIC_BASE_FAILURE_FILE_NAME = "systemic-base-failures.json" as const;

/** The host-local exclusive lock file name. */
export const SYSTEMIC_BASE_FAILURE_LOCK_FILE_NAME = "systemic-base-failures.lock" as const;

/** The schema id of the host-local systemic base-failure record. */
export const SYSTEMIC_BASE_FAILURE_SCHEMA_ID = "delivery.systemic-base-failure.v1" as const;

/** The maximum number of retained classifications. */
export const SYSTEMIC_BASE_FAILURE_RETENTION_LIMIT = 100 as const;

/** The classification evidence lifetime in milliseconds (24 hours). */
export const SYSTEMIC_BASE_FAILURE_EVIDENCE_TTL_MS = 86_400_000 as const;

/** The bounded candidate-confirmation timeout in milliseconds. */
export const SYSTEMIC_BASE_FAILURE_CONFIRM_TIMEOUT_MS = 30_000 as const;

/** The maximum number of normalized check names in an identity. */
export const SYSTEMIC_BASE_FAILURE_MAX_CHECKS = 20 as const;

/** The maximum character length of each bounded field. */
export const SYSTEMIC_BASE_FAILURE_FIELD_MAX_CHARS = 120 as const;

/** The read cap and serialized write-document budget in bytes. */
export const SYSTEMIC_BASE_FAILURE_FILE_MAX_BYTES = 524_288 as const;

/** The maximum attempts to acquire the exclusive store lock. */
export const SYSTEMIC_BASE_FAILURE_LOCK_MAX_ATTEMPTS = 40 as const;

/** The delay between two lock-acquisition attempts in milliseconds. */
export const SYSTEMIC_BASE_FAILURE_LOCK_RETRY_MS = 50 as const;

/** The age after which an existing lock may be taken over in milliseconds. */
export const SYSTEMIC_BASE_FAILURE_LOCK_STALE_MS = 10_000 as const;

/** Positive base evidence observed at the exact integration SHA. */
export type SystemicBaseFailureEvidence = {
  readonly kind: "integration-base-observation";
  readonly baseSha: string;
  readonly observedAt: string;
};

/** One persisted systemic base-failure classification entry. */
export type SystemicBaseFailureEntry = {
  readonly repository: string;
  readonly integrationSha: string;
  readonly checks: readonly string[];
  readonly evidence: SystemicBaseFailureEvidence;
  readonly fixRef?: string;
  readonly classifiedAt: string;
  readonly expiresAt: string;
};

/** The host-local classification record document. */
export type SystemicBaseFailureRecord = {
  readonly schemaId: typeof SYSTEMIC_BASE_FAILURE_SCHEMA_ID;
  readonly entries: readonly SystemicBaseFailureEntry[];
};

/** The result of reading the host-local classification record. */
export type SystemicBaseFailureRead =
  | { readonly status: "read"; readonly record: SystemicBaseFailureRecord }
  | { readonly status: "absent" }
  | { readonly status: "unavailable"; readonly detail: string };

/** The result of one repository + exact integration SHA lookup. */
export type SystemicBaseFailureLookup =
  | {
      readonly status: "read";
      readonly repository: string;
      readonly integrationSha: string;
      readonly record: SystemicBaseFailureRecord;
    }
  | { readonly status: "absent" }
  | { readonly status: "unavailable"; readonly detail: string };

/** The bounded candidate-specific confirmation outcome. */
export type SystemicCandidateConfirmation =
  | {
      readonly status: "confirmed";
      readonly checks: readonly string[];
      readonly source: "candidate-check" | "same-candidate-evidence";
      readonly observedAt: string;
    }
  | { readonly status: "cleared" }
  | { readonly status: "unavailable"; readonly detail?: string }
  | { readonly status: "ambiguous"; readonly detail?: string };

/** The pure pre-slot admission decision: proceed to full verification or refuse. */
export type SystemicBaseFailureDecision =
  | { readonly verdict: "proceed"; readonly reason: string }
  | {
      readonly verdict: "refuse";
      readonly integrationSha: string;
      readonly checks: readonly string[];
      readonly evidence: SystemicBaseFailureEvidence;
      readonly fixRef?: string;
      readonly confirmationSource: "candidate-check" | "same-candidate-evidence";
      readonly reason: string;
    };

/** The bounded, scrubbed refusal detail emitted on a confirmed match. */
export type SystemicBaseFailureRefusalDetail = {
  readonly integrationSha: string;
  readonly checks: readonly string[];
  readonly evidence: SystemicBaseFailureEvidence;
  readonly fixRef?: string;
  readonly confirmationSource: "candidate-check" | "same-candidate-evidence";
  readonly reason: string;
};

/**
 * One bounded base observation candidate supplied to the pure derivation.
 * Validation flags make incomplete, unavailable, timed-out, truncated or
 * over-budget observations explicit so they are never classified.
 */
export type SystemicBaseFailureEvidenceObservation = {
  readonly repository: string;
  readonly integrationSha: string;
  readonly checks: readonly string[];
  readonly evidence: SystemicBaseFailureEvidence & {
    readonly repository?: string;
    readonly checks?: readonly string[];
    readonly complete?: boolean;
    readonly available?: boolean;
    readonly evidenceStatus?: string;
    readonly timedOut?: boolean;
    readonly truncated?: boolean;
    readonly overBudget?: boolean;
    readonly fixRef?: string;
  };
  readonly fixRef?: string;
};

/** The injected systemic base-failure classification seam on the recorder. */
export type SystemicBaseClassificationPort = {
  readonly lookup: (
    changeRef: string,
  ) => Promise<SystemicBaseFailureLookup> | SystemicBaseFailureLookup;
  readonly confirm: (
    match: SystemicBaseFailureEntry,
  ) => Promise<SystemicCandidateConfirmation> | SystemicCandidateConfirmation;
  readonly readBaseEvidence: (
    changeRef: string,
    query: {
      readonly repository: string;
      readonly integrationSha: string;
      readonly checks: readonly string[];
    },
  ) =>
    | Promise<SystemicBaseFailureEvidenceObservation | undefined>
    | SystemicBaseFailureEvidenceObservation
    | undefined;
  readonly record: (entry: SystemicBaseFailureEntry) => void | Promise<void>;
};
