/**
 * `delivery.retro.conflict-audit.v1` — the closed conflict-audit vocabulary and
 * payload types (GH-442 PH-01; DEC-02, AC-02, AC-03, AC-05).
 *
 * Data and types only: the pure deterministic audit fold lives in the domain
 * (`domain/retro-conflict-audit.ts`) and reuses the delivered conflict engine
 * as its only verdict source. The vocabularies are closed. The audit is a
 * report-only learning signal: it never gates a merge and it writes nothing.
 */
import type {
  ContractConflictClass,
  ContractConflictLockClass,
  ContractConflictReason,
  ContractConflictVerdict,
} from "./contract-conflicts.js";

/** The served conflict-audit schema identity. */
export const RETRO_CONFLICT_AUDIT_SCHEMA_VERSION = "delivery.retro.conflict-audit.v1" as const;

/** The maximum number of changed paths one landed-diff read returns. */
export const RETRO_CONFLICT_AUDIT_MAX_DIFF_PATHS = 500 as const;

/**
 * The closed absence-reason set. Missing or unavailable data is reported as
 * absence with exactly one reason, never rendered as zero and never silently
 * omitted (AC-02). `empty-diff` marks a resolvable bounded read that yielded
 * no changed paths (DEC-03): the range resolved but the diff is empty, which
 * is absence data, never a fabricated zero-collision outcome.
 */
export const RETRO_CONFLICT_AUDIT_ABSENCE_REASONS = [
  "contract-unreadable",
  "diff-unavailable",
  "empty-diff",
  "landed-head-unavailable",
  "store-unreadable",
] as const;

/** The closed row-outcome set for one peer verdict row. */
export const RETRO_CONFLICT_AUDIT_ROW_OUTCOMES = ["confirmed", "mispredicted", "absence"] as const;

/** One closed absence reason. */
export type RetroConflictAuditAbsenceReason = (typeof RETRO_CONFLICT_AUDIT_ABSENCE_REASONS)[number];

/** One closed peer-row outcome. */
export type RetroConflictAuditRowOutcome = (typeof RETRO_CONFLICT_AUDIT_ROW_OUTCOMES)[number];

/**
 * One landed change's declared-path audit: the drift between the landed diff
 * and the stored contract's declared paths. `undeclared` lists changed paths
 * no declared path covers; `unmodifiedDeclared` lists declared-modify paths
 * the diff does not touch.
 */
export type RetroConflictDeclaredPathAudit = {
  readonly undeclared: readonly string[];
  readonly unmodifiedDeclared: readonly string[];
};

/**
 * The recorded T6 prediction one peer row audits: exactly what
 * `evaluateContractConflict` returns for the two stored contracts, reduced to
 * its verdict, class, lock class and reason.
 */
export type RetroConflictAuditPrediction = {
  readonly verdict: ContractConflictVerdict;
  readonly conflictClass: ContractConflictClass;
  readonly lockClass: ContractConflictLockClass;
  readonly reason: ContractConflictReason;
};

/**
 * One peer verdict row in the audit set. A row carries complete data (the
 * recorded prediction beside the actual shared paths) or exactly one closed
 * absence reason — never a fabricated empty set (AC-02, AC-04).
 */
export type RetroConflictAuditPeerRow =
  | {
      readonly outcome: "confirmed" | "mispredicted";
      readonly ref: string;
      readonly prediction: RetroConflictAuditPrediction;
      readonly actualSharedPaths: readonly string[];
    }
  | {
      readonly outcome: "absence";
      readonly ref: string;
      readonly absenceReason: RetroConflictAuditAbsenceReason;
    };

/**
 * The invocation's coverage census (AC-02): every discovered landed change is
 * classified exactly once — a verdict carrier (complete data or one absence
 * reason), a readable contract with zero declared paths (`withoutVerdict`, no
 * row), or an absence classification. `truncated` carries the counted
 * discovery truncation. `refLessRecords` counts discovered landed records
 * that carry no resolvable change ref (RFIND-14): they are counted here,
 * never silently dropped, and they classify into no row because no ref names
 * them.
 */
export type RetroConflictAuditCoverage = {
  readonly discovered: number;
  readonly carriers: number;
  readonly withoutVerdict: number;
  readonly absenceRows: number;
  readonly truncated: number;
  readonly refLessRecords?: number;
};

/**
 * One false-parallel pair in the report-only learning signal: the peer whose
 * recorded prediction said no shared path while the two landed diffs share the
 * named paths (DEC-02).
 */
export type RetroConflictFalseParallelPair = {
  readonly peer: string;
  readonly sharedPaths: readonly string[];
};

/** The payload `retro conflicts <ref> --base <base>` returns (DEC-02, AC-05). */
export type RetroConflictAuditPayload = {
  readonly schemaVersion: typeof RETRO_CONFLICT_AUDIT_SCHEMA_VERSION;
  /** The audited change: its ref, the effective diff base (its recorded base facts when resolvable, else the invocation `--base` fallback), its landed head and stored contract revision. */
  readonly audited: {
    readonly ref: string;
    readonly base: string;
    readonly landedHead: string;
    readonly contractRevision?: number;
  };
  /** The audited change's declared-path audit; absent only when the unit is an absence. */
  readonly declaredPathAudit?: RetroConflictDeclaredPathAudit;
  /** The audited unit's absence reason when its own data is unavailable. */
  readonly auditedAbsenceReason?: RetroConflictAuditAbsenceReason;
  /** One row per classified peer, in the fold's fixed evaluation order. */
  readonly rows: readonly RetroConflictAuditPeerRow[];
  readonly coverage: RetroConflictAuditCoverage;
  /** Predicted serialize rows whose actual diffs share no modified path, counted outside the rate. */
  readonly falseSerialize: number;
  /** The counted diff-path omission total across the invocation's diff reads. */
  readonly diffPathsOmitted: number;
  /** `(undeclaredDriftUnits + falseParallelRows) / (declarationUnits + rowsWithCompleteData)` rounded to 4 decimals; `null` on a zero denominator (absence, never zero). */
  readonly mispredictionRate: number | null;
  /** True exactly when the rate numerator is nonzero (DEC-02). */
  readonly mispredicted: boolean;
  /** The report-only learning signal the retrospective reads; the command writes nothing from it. */
  readonly learningSignal: {
    readonly collisionPaths: readonly string[];
    readonly falseParallelPairs: readonly RetroConflictFalseParallelPair[];
  };
};
