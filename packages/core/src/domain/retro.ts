/**
 * The retro learning-plane engine (GH-232 F-1, F-5, F-6, F-7, F-9).
 *
 * Pure over injected ports and readers: collection selects the target, folds
 * the delivered GET-only sources into evidence drafts, runs the five
 * pipeline-truth checks, appends through the sidecar seam, and records one run
 * record. Reporting folds verified evidence and registry runs into the four-key
 * report data. Export is a bounded deterministic bundle. No model call, ambient
 * clock, environment, or filesystem access lives here.
 */
import {
  AUDIT_INVOCATION_PAYLOAD_SCHEMA,
  type AuditReadFailure,
  type AuditReadOutcome,
  COMPACTION_BOUNDARY_REASONS,
  type CompactionTelemetryRecord,
  HARNESS_KINDS,
  type HarnessKind,
  type HarnessSeatBinding,
  type MergeHeldLandingRecord,
  RETRO_AUDIT_READ_LIMIT,
  RETRO_CHAIN_ANCHOR,
  RETRO_COMPACTION_ABSENT_CODE,
  RETRO_COMPACTION_ABSENT_REASONS,
  RETRO_COMPACTION_TELEMETRY_SUMMARY_SCHEMA,
  RETRO_CONTEXT_ABSENT_CODE,
  RETRO_CONTEXT_ABSENT_REASONS,
  RETRO_CONTEXT_PATH_CLASSES,
  RETRO_CONTEXT_ROLE_BY_AGENT,
  RETRO_CONTEXT_TRACE_MAX_READ_PATHS,
  RETRO_CONTEXT_TRACE_MAX_TURNS,
  RETRO_CONTEXT_TRACE_SHARE_DECIMALS,
  RETRO_CONTEXT_TRACE_SUMMARY_SCHEMA,
  RETRO_CONTEXT_TRACE_TOP_PATHS,
  RETRO_DEFAULT_LEVEL,
  RETRO_EVIDENCE_PAYLOAD_SCHEMA,
  RETRO_EXPORT_MAX_LIMIT,
  RETRO_EXPORT_SCHEMA,
  RETRO_FINDING_KINDS,
  RETRO_LEVEL_NAMES,
  RETRO_LEVEL_OWNING_STORIES,
  RETRO_MAX_HELD_EPISODES,
  RETRO_MAX_LANDING_SHADOWS,
  RETRO_NO_TARGET_REASON,
  RETRO_PAYLOAD_SCHEMAS,
  RETRO_REPORT_SCHEMA,
  RETRO_TARGET_ORDER,
  RETRO_TRUTH_CHECKS,
  type RetroChangeFacts,
  type RetroClaimedIdentity,
  type RetroCollectorRead,
  type RetroCollectSummary,
  type RetroCommandOutcome,
  type RetroCompactionAbsentReason,
  type RetroCompactionTelemetryRead,
  type RetroConsumedVerdict,
  type RetroContextAbsence,
  type RetroContextAbsentReason,
  type RetroContextBundlePathsRead,
  type RetroContextEditEntry,
  type RetroContextPathClass,
  type RetroContextRead,
  type RetroContextReadEntry,
  type RetroContextReport,
  type RetroContextRoleReport,
  type RetroContextSessionTrace,
  type RetroContextToolCount,
  type RetroContextTraceAbsent,
  type RetroContextTraceSummary,
  type RetroEvidenceDraft,
  type RetroEvidenceRecord,
  type RetroEvidenceSource,
  type RetroExportBundle,
  type RetroFailure,
  type RetroFinding,
  type RetroFollowThroughEntry,
  type RetroFollowThroughRegistryEntry,
  type RetroHeldLandingEntry,
  type RetroLevelName,
  type RetroRegistryPort,
  type RetroReportData,
  type RetroResult,
  type RetroRunCounts,
  type RetroRunRecord,
  type RetroSidecarPort,
  type RetroSpendEvidence,
  type RetroTargetSelection,
  type RetroTruthCheckId,
  type RetroTruthCheckOutcome,
  type RetroTruthVerdict,
  type BlockerAnswerRecord,
  type BlockerQuestionRecord,
  type MergeLandingDecisionRecord,
  type MergeTransactionRecord,
  type MergeWaiverRecord,
  type StateFailureCode,
} from "#contracts";
import { globToRegExp } from "./plan-paths.js";

/** The injected seams for one collection run. */
export type RetroCollectDeps = {
  readonly sidecar: RetroSidecarPort;
  readonly registry: RetroRegistryPort;
  readonly collectors: RetroCollectorRead;
  readonly readChanges: () => readonly RetroChangeFacts[];
  readonly clock: { readonly nowMs: () => number };
  readonly newTraceId: () => string;
  readonly newRunId: () => string;
  readonly newFenceToken: () => string;
  readonly level: RetroLevelName;
  readonly target?: string;
  readonly identity?: RetroClaimedIdentity;
  readonly sources?: readonly RetroEvidenceSource[];
  readonly context?: "collector" | "delivery-agent";
  readonly redact?: (text: string) => string;
  /** Optional checkout root used to normalize absolute context paths. */
  readonly workspaceRoot?: string;
  readonly readFollowThrough?: (
    changeRef: string,
  ) => readonly { readonly action: string; readonly artifactRef?: string }[];
  readonly verifyArtifact?: (artifactRef: string) => boolean;
};

/** The injected seams for one report fold. */
export type RetroReportDeps = {
  readonly sidecar: RetroSidecarPort;
  readonly registry: RetroRegistryPort;
  readonly level: RetroLevelName;
  readonly verifyArtifact?: (artifactRef: string) => boolean;
  readonly extraReferencedTraceIds?: readonly string[];
  /**
   * The production fold reader (GH-287 DEC-10): recorded registry actions the
   * report folds as `verified`/`unverified`/`unknown` entries with provenance.
   * The delivered injected-reader contract is preserved: absence reads as no
   * registry entry, never an invented one.
   */
  readonly readFollowThrough?: (
    level: RetroLevelName,
  ) => readonly RetroFollowThroughRegistryEntry[];
  /** The window report's bounded injected held-landing record read (GH-568 AC-09). */
  readonly readHeldLandings?: () =>
    | { readonly ok: true; readonly records: readonly MergeHeldLandingRecord[] }
    | { readonly ok: false; readonly code?: string };
  /** The window report's bounded injected landing-shadow evidence read (GH-565 AC-08). */
  readonly readLandingShadow?: () => RetroLandingShadowEvidenceRead;
  /** The injected clock instant used to age open held episodes (GH-568 AC-09). */
  readonly nowMs?: number;
  /** The injected served-path reader for context bundle comparison (GH-556). */
  readonly readContextBundlePaths?: RetroContextBundlePathsRead;
};

/** The delivered records the window landing-shadow fold compares (GH-565 AC-08). */
export type RetroLandingShadowEvidenceRead =
  | {
      readonly ok: true;
      readonly decisions: readonly MergeLandingDecisionRecord[];
      readonly transactions: readonly MergeTransactionRecord[];
      readonly waivers: readonly MergeWaiverRecord[];
      readonly questions: readonly BlockerQuestionRecord[];
      readonly answers: readonly BlockerAnswerRecord[];
      readonly heldLandings: readonly MergeHeldLandingRecord[];
    }
  | { readonly ok: false; readonly code?: string };

/** The injected seams for the export engine surface. */
export type RetroExportDeps = {
  readonly sidecar: RetroSidecarPort;
  readonly level: RetroLevelName;
  readonly destination: string;
  readonly limit: number;
  readonly write: (destination: string, content: string) => void;
  readonly redact?: (text: string) => string;
};

const failure = (error: RetroFailure): { readonly ok: false; readonly error: RetroFailure } => ({
  ok: false,
  error,
});

/** The delivered state failure vocabulary an audit read surface may produce. */
const STATE_FAILURE_CODES = [
  "state.store.torn",
  "state.schema.mismatch",
  "state.keys.missing",
  "state.lock.busy",
  "state.permission.denied",
  "state.write.failed",
  "state.level.unsupported",
  "state.storage.exhausted",
  "state.store.unknown",
] as const satisfies readonly StateFailureCode[];

const isStateFailureCode = (code: string): code is StateFailureCode =>
  (STATE_FAILURE_CODES as readonly string[]).includes(code);

const inputFailure = (summary: string): { readonly ok: false; readonly error: RetroFailure } =>
  failure({ kind: "input", code: "input.value.rejected", consequence: "not_landed", summary });

const fromAuditFailure = (audit: AuditReadFailure): RetroFailure => {
  if (audit.kind === "input") {
    return { kind: "input", code: "input.value.rejected", consequence: "not_landed" };
  }
  return {
    kind: "state",
    code: isStateFailureCode(audit.code) ? audit.code : "state.store.unknown",
    consequence: "not_landed",
    location: audit.location,
  };
};

/** The owning-story hint for a declared-but-unimplemented level (AC-F1-3). */
export const retroLevelRefusalHint = (level: string): string =>
  `Level "${level}" is declared but not implemented in this change; owning story: ${RETRO_LEVEL_OWNING_STORIES[level as RetroLevelName] ?? "unknown"}.`;

/** Whether a level name is declared and implemented. */
export const isImplementedRetroLevel = (level: string): boolean =>
  level === "change" && (RETRO_LEVEL_NAMES as readonly string[]).includes(level);

const validateLevel = (
  level: string,
): { readonly ok: true } | { readonly ok: false; readonly error: RetroFailure } => {
  if ((RETRO_LEVEL_NAMES as readonly string[]).includes(level)) {
    if (isImplementedRetroLevel(level)) return { ok: true };
    return {
      ok: false,
      error: {
        kind: "input",
        code: "input.value.rejected",
        consequence: "not_landed",
        summary: retroLevelRefusalHint(level),
      },
    };
  }
  return {
    ok: false,
    error: {
      kind: "input",
      code: "input.value.rejected",
      consequence: "not_landed",
      summary: `Unknown retro level "${level}"; declared levels: ${RETRO_LEVEL_NAMES.join(", ")}.`,
    },
  };
};

const validateReportLevel = (
  level: string,
): { readonly ok: true } | { readonly ok: false; readonly error: RetroFailure } => {
  if (level === "window") return { ok: true };
  return validateLevel(level);
};

const heldLandingEntryOf = (
  record: MergeHeldLandingRecord,
  nowMs: number | undefined,
): RetroHeldLandingEntry => {
  const heldSinceMs = Date.parse(record.heldSince);
  const ageMs =
    record.status === "cleared"
      ? record.ageMs
      : nowMs !== undefined && Number.isFinite(heldSinceMs)
        ? Math.max(0, nowMs - heldSinceMs)
        : record.ageMs;
  const wakeQuestionId = record.wakeQuestionId ?? record.wake?.questionId;
  return {
    ref: record.changeRef,
    headSha: record.headSha,
    heldSince: record.heldSince,
    ageMs,
    failureClass: record.failureClass,
    failingChecks: [...record.failingChecks],
    status: record.status,
    ...(wakeQuestionId === undefined ? {} : { wakeQuestionId }),
  };
};

type LandingShadowEntry = NonNullable<RetroReportData["landingShadow"]>[number];
type LandingShadowCeoDecision = LandingShadowEntry["ceoDecision"];
type LandingShadowAgreement = LandingShadowEntry["agreement"];

const GATE_QUESTION_CHOICES: Readonly<Record<string, LandingShadowCeoDecision>> = {
  "sign the owner gate": "signed",
  "waive with recorded reason": "waived",
  "bounce with resume prompt": "bounced",
};

const HELD_QUESTION_CHOICES: Readonly<Record<string, LandingShadowCeoDecision>> = {
  "resume lane with CI result": "bounced",
  "waive with fix ticket as reference": "waived",
  "wait for named fix": "held",
};

const timestampAtOrAfter = (timestamp: string | undefined, entryAt: string): boolean => {
  if (timestamp === undefined) return false;
  const value = Date.parse(timestamp);
  const threshold = Date.parse(entryAt);
  if (Number.isFinite(value) && Number.isFinite(threshold)) return value >= threshold;
  return timestamp >= entryAt;
};

const agreementOf = (
  landingClass: LandingShadowEntry["class"],
  platformAction: LandingShadowEntry["engineAction"],
  ceoDecision: LandingShadowCeoDecision,
): LandingShadowAgreement => {
  if (ceoDecision === "unobserved") return "unobserved";
  if (landingClass === "ready" && platformAction === "land") {
    return ceoDecision === "landed" ? "agree" : "disagree";
  }
  if (landingClass === "gate" && platformAction === "wake") {
    return ceoDecision === "held" ? "disagree" : "agree";
  }
  if (landingClass === "held" && platformAction === "hold") {
    return ceoDecision === "held" ? "agree" : "disagree";
  }
  return "disagree";
};

const compareLandingShadows = (
  left: MergeLandingDecisionRecord,
  right: MergeLandingDecisionRecord,
): number => {
  const leftMs = Date.parse(left.recordedAt);
  const rightMs = Date.parse(right.recordedAt);
  if (Number.isFinite(leftMs) && Number.isFinite(rightMs) && leftMs !== rightMs) {
    return rightMs - leftMs;
  }
  if (left.recordedAt !== right.recordedAt) return left.recordedAt < right.recordedAt ? 1 : -1;
  return left.changeRef < right.changeRef ? -1 : left.changeRef > right.changeRef ? 1 : 0;
};

const deriveCeoDecision = (
  decision: MergeLandingDecisionRecord,
  evidence: Extract<RetroLandingShadowEvidenceRead, { readonly ok: true }>,
  questionsById: ReadonlyMap<string, BlockerQuestionRecord>,
  answersByQuestion: ReadonlyMap<string, BlockerAnswerRecord>,
): LandingShadowCeoDecision => {
  const headPrefix = decision.headSha.slice(0, 12);
  const merged = evidence.transactions.some(
    (transaction) =>
      transaction.changeRef === decision.changeRef &&
      transaction.result === "merged" &&
      timestampAtOrAfter(transaction.recordedAt, decision.recordedAt),
  );
  if (merged) return "landed";
  const waiver = evidence.waivers.some(
    (record) =>
      record.changeRef === decision.changeRef &&
      timestampAtOrAfter(record.authorizedAt, decision.recordedAt),
  );
  if (waiver) return "waived";
  const answeredChoice = (questionId: string): string | undefined => {
    if (!questionsById.has(questionId)) return undefined;
    return answersByQuestion.get(questionId)?.choice;
  };
  const gateChoice = answeredChoice(`q-landing-${decision.changeRef}-${headPrefix}`);
  if (gateChoice !== undefined) {
    const mapped = GATE_QUESTION_CHOICES[gateChoice];
    if (mapped !== undefined) return mapped;
  }
  const heldChoice = answeredChoice(`q-held-${decision.changeRef}-${headPrefix}`);
  if (heldChoice !== undefined) {
    const mapped = HELD_QUESTION_CHOICES[heldChoice];
    if (mapped !== undefined) return mapped;
  }
  const held = evidence.heldLandings.some(
    (record) =>
      record.changeRef === decision.changeRef &&
      record.headSha === decision.headSha &&
      record.status === "held",
  );
  if (held) return "held";
  return "unobserved";
};

const windowHeldLandingsReport = (deps: RetroReportDeps): RetroCommandOutcome => {
  const sidecar = deps.sidecar.read();
  if (!sidecar.ok) return { ok: false, error: sidecar.error };
  if (sidecar.value.malformed.length > 0) {
    const first = sidecar.value.malformed[0];
    return {
      ok: false,
      error: {
        kind: "retro",
        code: "retro.evidence.malformed-entry",
        consequence: "not_landed",
        location: {
          ...(first === undefined ? {} : { position: first.position }),
          entriesProcessed: sidecar.value.chain.records,
          entriesPreserved: sidecar.value.records.length,
          ...(first === undefined ? {} : { firstFlaggedPosition: first.position }),
        },
        summary: "an evidence entry is malformed; valid entries were preserved",
      },
      partial: `preserved evidence records: ${sidecar.value.records.map((record) => record.traceId).join(", ")}`,
    };
  }
  if (!sidecar.value.chain.verified) {
    const first = sidecar.value.chain.breaks[0];
    return {
      ok: false,
      error: {
        kind: "retro",
        code: "retro.evidence.tamper-flagged",
        consequence: "not_landed",
        location: first === undefined ? {} : { position: first.position, traceId: first.traceId },
        summary: "the evidence sidecar chain failed verification",
      },
      partial: `preserved evidence records: ${sidecar.value.records.map((record) => record.traceId).join(", ")}`,
    };
  }
  const registry = deps.registry.read();
  if (!registry.ok) return { ok: false, error: registry.error };
  if (registry.value.malformed.length > 0) {
    const first = registry.value.malformed[0];
    return {
      ok: false,
      error: {
        kind: "retro",
        code: "retro.evidence.malformed-entry",
        consequence: "not_landed",
        location: {
          ...(first === undefined ? {} : { position: first.position }),
          entriesProcessed: registry.value.artifacts.length + registry.value.malformed.length,
          entriesPreserved: registry.value.artifacts.length,
          ...(first === undefined ? {} : { firstFlaggedPosition: first.position }),
        },
        summary: "a retro registry entry is malformed; valid entries were preserved",
      },
    };
  }
  const read = deps.readHeldLandings?.();
  const evidenceRefs: string[] = [];
  let heldLandings: readonly RetroHeldLandingEntry[] = [];
  let heldLandingsOmitted = 0;
  if (read === undefined || !read.ok) {
    evidenceRefs.push("held-landings:unreadable");
  } else {
    // Group episodes by ref/headSha/heldSince; the newest ledger sequence wins.
    const latest = new Map<string, MergeHeldLandingRecord>();
    for (const record of read.records) {
      latest.set(`${record.changeRef}|${record.headSha}|${record.heldSince}`, record);
    }
    const entries = [...latest.values()]
      .map((record) => heldLandingEntryOf(record, deps.nowMs))
      .sort((left, right) => {
        const leftMs = Date.parse(left.heldSince);
        const rightMs = Date.parse(right.heldSince);
        if (Number.isFinite(leftMs) && Number.isFinite(rightMs) && leftMs !== rightMs) {
          return rightMs - leftMs;
        }
        if (left.heldSince !== right.heldSince) return left.heldSince < right.heldSince ? 1 : -1;
        return left.ref < right.ref ? -1 : left.ref > right.ref ? 1 : 0;
      });
    heldLandings = entries.slice(0, RETRO_MAX_HELD_EPISODES);
    heldLandingsOmitted = Math.max(0, entries.length - heldLandings.length);
  }

  const landingRead = deps.readLandingShadow?.();
  let landingShadow: readonly LandingShadowEntry[] = [];
  let landingShadowOmitted = 0;
  const landingShadowCounts = { agree: 0, disagree: 0, unobserved: 0 };
  if (landingRead === undefined || !landingRead.ok) {
    evidenceRefs.push("landing-shadow:unreadable");
  } else {
    const sorted = [...landingRead.decisions].sort(compareLandingShadows);
    const kept = sorted.slice(0, RETRO_MAX_LANDING_SHADOWS);
    landingShadowOmitted = Math.max(0, sorted.length - kept.length);
    const questionsById = new Map(landingRead.questions.map((question) => [question.id, question]));
    const answersByQuestion = new Map(
      landingRead.answers.map((answer) => [answer.questionId, answer]),
    );
    const entries: LandingShadowEntry[] = kept.map((decision) => {
      const ceoDecision = deriveCeoDecision(
        decision,
        landingRead,
        questionsById,
        answersByQuestion,
      );
      const agreement = agreementOf(decision.class, decision.action, ceoDecision);
      if (agreement === "agree") landingShadowCounts.agree += 1;
      else if (agreement === "disagree") landingShadowCounts.disagree += 1;
      else landingShadowCounts.unobserved += 1;
      return {
        ref: decision.changeRef,
        headSha: decision.headSha,
        class: decision.class,
        engineAction: decision.action,
        ceoDecision,
        agreement,
      };
    });
    landingShadow = entries;
  }

  const windowContext = windowContextReportOf({
    runs: deps.registry.runs(registry.value),
    records: sidecar.value.records,
    readContextBundlePaths: deps.readContextBundlePaths,
  });
  const context = windowContext.context;
  if (context !== undefined) {
    evidenceRefs.push(...windowContext.contextTraceIds);
  }
  return {
    ok: true,
    data: {
      level: deps.level,
      findings: [],
      followThrough: [],
      evidenceRefs,
      heldLandings,
      heldLandingsOmitted,
      landingShadow,
      landingShadowOmitted,
      landingShadowCounts,
      ...(context === undefined ? {} : { context }),
    },
  };
};
const completedChanges = (changes: readonly RetroChangeFacts[]): readonly RetroChangeFacts[] =>
  changes.filter((change) => change.completedAt !== undefined);

const collectibleFor = (
  changes: readonly RetroChangeFacts[],
  runs: readonly RetroRunRecord[],
  level: RetroLevelName,
): readonly RetroChangeFacts[] => {
  const collected = new Set(runs.filter((run) => run.level === level).map((run) => run.scope));
  return completedChanges(changes).filter((change) => !collected.has(change.changeRef));
};

/** Deterministic target ordering: completion DESC, then change ref ASC (PIN-5). */
export const selectRetroTarget = (
  changes: readonly RetroChangeFacts[],
  runs: readonly RetroRunRecord[],
  level: RetroLevelName,
): RetroChangeFacts | undefined =>
  [...collectibleFor(changes, runs, level)].sort((left, right) => {
    const leftAt = left.completedAt ?? "";
    const rightAt = right.completedAt ?? "";
    if (leftAt !== rightAt) return leftAt < rightAt ? 1 : -1;
    return left.changeRef < right.changeRef ? -1 : left.changeRef > right.changeRef ? 1 : 0;
  })[0];

const selectionOf = (change: RetroChangeFacts | undefined): RetroTargetSelection =>
  change === undefined
    ? { state: "empty", reason: RETRO_NO_TARGET_REASON }
    : {
        state: "selected",
        changeRef: change.changeRef,
        ...(change.completedAt === undefined ? {} : { completedAt: change.completedAt }),
      };

const windowFor = (change: RetroChangeFacts, nowMs: number): { start: number; end: number } => {
  if (change.completedAt !== undefined) {
    const parsed = Date.parse(change.completedAt);
    if (Number.isFinite(parsed)) return { start: parsed, end: nowMs };
  }
  return { start: nowMs - 3_600_000, end: nowMs };
};

const draftFor = (
  runId: string,
  level: RetroLevelName,
  source: RetroEvidenceSource,
  payloadSchemaId: string,
  payloadRefs: readonly string[],
  window: { readonly start: number; readonly end: number },
  collectedAt: number,
  identity: RetroClaimedIdentity | undefined,
): RetroEvidenceDraft => ({
  traceId: "",
  level,
  source,
  windowStart: window.start,
  windowEnd: window.end,
  collectedAt,
  ...(identity === undefined ? {} : { collectorIdentity: identity }),
  payloadRefs: [`run:${runId}`, ...payloadRefs],
  payloadSchemaId,
});

/** The five pipeline-truth checks' input facts (DEC-6). */
export type RetroTruthCheckInput = {
  readonly audit?: AuditReadOutcome;
  readonly collected: number;
  readonly completed: boolean;
  readonly hasCloseout: boolean;
  readonly orphanEvidenceRefs?: readonly string[];
  readonly danglingRefs?: readonly string[];
  readonly auditChainEvidenceRef?: string;
};

export type RetroTruthCheckOptions = {
  readonly disabled?: readonly RetroTruthCheckId[];
};

const checkOutcome = (
  id: RetroTruthCheckId,
  outcome: RetroTruthCheckOutcome["outcome"],
  findings: readonly string[],
  evidenceRefs: readonly string[],
): RetroTruthCheckOutcome => ({ id, outcome, findings, evidenceRefs });

/** Evaluate the five mechanical checks; each is individually disableable. */
export const evaluateRetroTruthChecks = (
  input: RetroTruthCheckInput,
  options: RetroTruthCheckOptions = {},
): RetroTruthVerdict => {
  const disabled = new Set(options.disabled ?? []);
  const checks: RetroTruthCheckOutcome[] = [];
  const isDisabled = (id: RetroTruthCheckId): boolean => disabled.has(id);

  const orphans = input.audit?.chain.orphans ?? [];
  checks.push(
    isDisabled("C-01")
      ? checkOutcome("C-01", "passed", [], [])
      : orphans.length === 0
        ? checkOutcome("C-01", "passed", [], [])
        : checkOutcome(
            "C-01",
            "finding",
            orphans.map(
              (orphan) =>
                `skipped audit ordinal ${String(orphan.auditSeq)} (run ${orphan.runId}, position ${String(orphan.position)})`,
            ),
            input.orphanEvidenceRefs ?? [],
          ),
  );

  const auditVerified = input.audit?.chain.verified ?? true;
  checks.push(
    isDisabled("C-02")
      ? checkOutcome("C-02", "passed", [], [])
      : input.audit !== undefined && !auditVerified
        ? checkOutcome(
            "C-02",
            "blocked",
            ["consumed audit-ledger chain failed verification (audit domain)"],
            input.auditChainEvidenceRef === undefined ? [] : [input.auditChainEvidenceRef],
          )
        : checkOutcome("C-02", "passed", [], []),
  );

  const dangling = input.danglingRefs ?? [];
  checks.push(
    isDisabled("C-03")
      ? checkOutcome("C-03", "passed", [], [])
      : dangling.length === 0
        ? checkOutcome("C-03", "passed", [], [])
        : checkOutcome(
            "C-03",
            "finding",
            dangling.map((ref) => `dangling evidence ref ${ref}`),
            [],
          ),
  );

  if (!input.completed) {
    checks.push(checkOutcome("C-04", "verified-empty", [], []));
  } else {
    const auditRecords = input.audit?.records.length ?? 0;
    const findings: string[] = [];
    if (auditRecords === 0) {
      findings.push("expected activity absent: no audit invocations in the collection window");
    }
    if (!input.hasCloseout) {
      findings.push("expected activity absent: no closeout outcome record");
    }
    checks.push(
      isDisabled("C-04")
        ? checkOutcome("C-04", "passed", [], [])
        : findings.length === 0
          ? checkOutcome("C-04", "passed", [], [])
          : checkOutcome("C-04", "finding", findings, []),
    );
  }

  checks.push(
    isDisabled("C-05")
      ? checkOutcome("C-05", "passed", [], [])
      : input.collected === 0
        ? checkOutcome(
            "C-05",
            "blocked",
            ["collection run executed and produced zero collector records"],
            [],
          )
        : checkOutcome("C-05", "passed", [], []),
  );

  const blockingCheck =
    checks.find((check) => check.id === "C-02" && check.outcome === "blocked") ??
    checks.find((check) => check.id === "C-05" && check.outcome === "blocked");
  const blocking =
    blockingCheck?.id === "C-02"
      ? "retro.evidence.tamper-flagged"
      : blockingCheck?.id === "C-05"
        ? "retro.truth.vacuous-run"
        : null;
  const clean = checks.every(
    (check) => check.outcome === "passed" || check.outcome === "verified-empty",
  );
  return { clean, blocking, checks };
};

const CONTEXT_CONFIG_BASENAMES = new Set([
  "Dockerfile",
  "Makefile",
  "bunfig.toml",
  "biome.json",
  "biome.jsonc",
  "justfile",
  "package.json",
  "tsconfig.json",
  "tsconfig.base.json",
  ".editorconfig",
  ".gitignore",
  ".npmrc",
  ".nvmrc",
]);

const CONTEXT_TRACKER_REF_PATTERN = /^[A-Z][A-Z0-9]*-\d+$/u;

/** One classified context path: repository-relative when in-checkout. */
export type RetroContextPathClassification = {
  readonly pathClass: RetroContextPathClass;
  readonly path?: string;
};

const CONTEXT_OUTSIDE: RetroContextPathClassification = {
  pathClass: "outside-declared-directories",
};

/**
 * Classify one context path into the five closed classes (GH-556 DEC-04):
 * in-checkout absolute paths normalize repository-relative, while outside,
 * tilde and escaping paths reduce to the pathless outside class.
 */
export const classifyRetroContextPath = (
  rawPath: string | undefined,
  workspaceRoot?: string,
): RetroContextPathClassification => {
  if (rawPath === undefined) return CONTEXT_OUTSIDE;
  const trimmed = rawPath.trim();
  if (trimmed.length === 0) return CONTEXT_OUTSIDE;
  let path = trimmed.replace(/\\/gu, "/");
  if (path.startsWith("~")) return CONTEXT_OUTSIDE;
  const absolute = path.startsWith("/") || /^[A-Za-z]:\//u.test(path);
  if (absolute) {
    if (workspaceRoot === undefined || workspaceRoot.trim().length === 0) return CONTEXT_OUTSIDE;
    const root = workspaceRoot.trim().replace(/\\/gu, "/").replace(/\/+$/u, "");
    if (root.length === 0) return CONTEXT_OUTSIDE;
    if (path === root || !path.startsWith(`${root}/`)) return CONTEXT_OUTSIDE;
    path = path.slice(root.length + 1);
  }
  const parts: string[] = [];
  for (const segment of path.split("/")) {
    if (segment === "" || segment === ".") continue;
    if (segment === "..") {
      if (parts.length === 0) return CONTEXT_OUTSIDE;
      parts.pop();
      continue;
    }
    parts.push(segment);
  }
  if (parts.length === 0) return CONTEXT_OUTSIDE;
  const relative = parts.join("/");
  if (relative.startsWith("doc/changes/")) {
    return { pathClass: "change-folder", path: relative };
  }
  if (relative.startsWith("doc/")) {
    return { pathClass: "documentation", path: relative };
  }
  if (!relative.includes("/") && /\.md$/iu.test(relative)) {
    return { pathClass: "documentation", path: relative };
  }
  const base = parts[parts.length - 1] ?? relative;
  if (
    relative.startsWith(".jaiship/") ||
    relative.startsWith(".github/") ||
    relative.startsWith(".changeset/") ||
    relative.startsWith("schemas/") ||
    /\.(?:json|ya?ml|toml|ini)$/iu.test(base) ||
    CONTEXT_CONFIG_BASENAMES.has(base)
  ) {
    return { pathClass: "configuration", path: relative };
  }
  return { pathClass: "repository-file", path: relative };
};

const classifyContextEntryPath = (
  declaredClass: string,
  path: string | undefined,
  workspaceRoot: string | undefined,
): RetroContextPathClassification => {
  if (declaredClass === "outside-declared-directories") return CONTEXT_OUTSIDE;
  if (path === undefined || path.trim().length === 0) {
    return (RETRO_CONTEXT_PATH_CLASSES as readonly string[]).includes(declaredClass)
      ? { pathClass: declaredClass as RetroContextPathClass }
      : CONTEXT_OUTSIDE;
  }
  return classifyRetroContextPath(path, workspaceRoot);
};

const compareContextText = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0;

const nonNegativeInt = (value: number): number =>
  Number.isFinite(value) && value > 0 ? Math.trunc(value) : 0;

const compareContextReads = (left: RetroContextReadEntry, right: RetroContextReadEntry): number => {
  if (right.count !== left.count) return right.count - left.count;
  const byClass = compareContextText(left.pathClass, right.pathClass);
  if (byClass !== 0) return byClass;
  return compareContextText(left.path ?? "", right.path ?? "");
};

const foldContextReads = (
  trace: RetroContextSessionTrace,
  workspaceRoot: string | undefined,
): {
  readonly reads: readonly RetroContextReadEntry[];
  readonly readsTotal: number;
  readonly readPathsOmitted: number;
} => {
  const aggregated = new Map<string, RetroContextReadEntry>();
  const entries = Array.isArray(trace.reads) ? trace.reads : [];
  for (const entry of entries) {
    const count = nonNegativeInt(entry.count);
    if (count === 0) continue;
    const classified = classifyContextEntryPath(String(entry.pathClass), entry.path, workspaceRoot);
    const key = `${classified.pathClass}\u0000${classified.path ?? ""}`;
    const existing = aggregated.get(key);
    aggregated.set(key, {
      pathClass: classified.pathClass,
      ...(classified.path === undefined ? {} : { path: classified.path }),
      count: (existing?.count ?? 0) + count,
    });
  }
  const sorted = [...aggregated.values()].sort(compareContextReads);
  const kept = sorted.slice(0, RETRO_CONTEXT_TRACE_MAX_READ_PATHS);
  const entriesTotal = sorted.reduce((sum, entry) => sum + entry.count, 0);
  return {
    reads: kept,
    readsTotal: Math.max(nonNegativeInt(trace.readsTotal), entriesTotal),
    readPathsOmitted: Math.max(nonNegativeInt(trace.readPathsOmitted), sorted.length - kept.length),
  };
};

const compareContextEdits = (left: RetroContextEditEntry, right: RetroContextEditEntry): number => {
  const byClass = compareContextText(left.pathClass, right.pathClass);
  if (byClass !== 0) return byClass;
  return compareContextText(left.path ?? "", right.path ?? "");
};

const foldContextEdits = (
  trace: RetroContextSessionTrace,
  workspaceRoot: string | undefined,
): readonly RetroContextEditEntry[] => {
  const entries = Array.isArray(trace.edits) ? trace.edits : [];
  const edits: RetroContextEditEntry[] = [];
  for (const entry of entries) {
    const classified = classifyContextEntryPath(String(entry.pathClass), entry.path, workspaceRoot);
    edits.push({
      pathClass: classified.pathClass,
      ...(classified.path === undefined ? {} : { path: classified.path }),
      added: nonNegativeInt(entry.added),
      removed: nonNegativeInt(entry.removed),
    });
  }
  return edits.sort(compareContextEdits);
};

const foldContextTrackerReads = (trace: RetroContextSessionTrace): readonly string[] => {
  const entries = Array.isArray(trace.trackerReads) ? trace.trackerReads : [];
  const refs = new Set<string>();
  for (const ref of entries) {
    if (typeof ref === "string" && CONTEXT_TRACKER_REF_PATTERN.test(ref)) refs.add(ref);
  }
  return [...refs].sort(compareContextText);
};

const foldContextTools = (trace: RetroContextSessionTrace): readonly RetroContextToolCount[] => {
  const entries = Array.isArray(trace.tools) ? trace.tools : [];
  const calls = new Map<string, number>();
  for (const entry of entries) {
    if (typeof entry.tool !== "string" || entry.tool.length === 0) continue;
    const count = nonNegativeInt(entry.calls);
    if (count === 0) continue;
    calls.set(entry.tool, (calls.get(entry.tool) ?? 0) + count);
  }
  return [...calls.entries()]
    .map(([tool, count]) => ({ tool, calls: count }))
    .sort((left, right) => compareContextText(left.tool, right.tool));
};

const contextRoleOf = (
  trace: RetroContextSessionTrace,
  bindings: RetroContextRead["bindings"],
): string => {
  const binding = bindings?.[trace.sessionId];
  if (binding !== undefined && binding.seat.length > 0) return binding.seat;
  const agent = trace.agent;
  if (typeof agent === "string" && agent.length > 0) {
    const roleByAgent: Readonly<Record<string, string>> = RETRO_CONTEXT_ROLE_BY_AGENT;
    const mapped = roleByAgent[agent];
    if (mapped !== undefined) return mapped;
  }
  return "unattributed";
};

const contextModelOf = (
  trace: RetroContextSessionTrace,
  binding: HarnessSeatBinding | undefined,
): string => {
  if (binding !== undefined && binding.resolvedModel.length > 0) return binding.resolvedModel;
  const observed = trace.model;
  if (typeof observed === "string" && observed.trim().length > 0) return observed.trim();
  return "unattributed";
};

const summarizeContextSession = (input: {
  readonly trace: RetroContextSessionTrace;
  readonly changeRef: string;
  readonly bindings: RetroContextRead["bindings"];
  readonly workspaceRoot: string | undefined;
}): RetroContextTraceSummary => {
  const { trace, changeRef, bindings, workspaceRoot } = input;
  const reads = foldContextReads(trace, workspaceRoot);
  const rawFirst = trace.firstWriteTurn;
  const firstWriteTurn =
    typeof rawFirst === "number" && Number.isInteger(rawFirst) && rawFirst >= 1 ? rawFirst : null;
  const rawStart = trace.sessionStartedAt;
  const sessionStartedAt =
    typeof rawStart === "number" && Number.isFinite(rawStart) ? Math.trunc(rawStart) : null;
  const binding = bindings?.[trace.sessionId];
  return {
    sessionId: trace.sessionId,
    changeRef,
    harness: trace.harness,
    role: contextRoleOf(trace, bindings),
    model: contextModelOf(trace, binding),
    turns: Math.min(nonNegativeInt(trace.turns), RETRO_CONTEXT_TRACE_MAX_TURNS),
    firstWriteTurn,
    sessionStartedAt,
    readsTotal: reads.readsTotal,
    reads: reads.reads,
    readPathsOmitted: reads.readPathsOmitted,
    searches: nonNegativeInt(trace.searches),
    unclassified: nonNegativeInt(trace.unclassified),
    trackerReads: foldContextTrackerReads(trace),
    edits: foldContextEdits(trace, workspaceRoot),
    tools: foldContextTools(trace),
  };
};

const encodeContextRef = (value: string): string => encodeURIComponent(value);

const contextSummaryRefs = (summary: RetroContextTraceSummary): readonly string[] => [
  `context:schema:${RETRO_CONTEXT_TRACE_SUMMARY_SCHEMA}`,
  `context:session:${encodeContextRef(summary.sessionId)}`,
  `context:harness:${encodeContextRef(summary.harness)}`,
  `context:role:${encodeContextRef(summary.role)}`,
  `context:model:${encodeContextRef(summary.model)}`,
  `context:turns:${String(summary.turns)}`,
  `context:first-write-turn:${summary.firstWriteTurn === null ? "none" : String(summary.firstWriteTurn)}`,
  `context:session-start:${summary.sessionStartedAt === null ? "unknown" : String(summary.sessionStartedAt)}`,
  `context:reads-total:${String(summary.readsTotal)}`,
  ...summary.reads.map(
    (entry) =>
      `context:read:${entry.pathClass}:${String(entry.count)}${
        entry.path === undefined ? "" : `:${encodeContextRef(entry.path)}`
      }`,
  ),
  `context:read-paths-omitted:${String(summary.readPathsOmitted)}`,
  `context:searches:${String(summary.searches)}`,
  `context:unclassified:${String(summary.unclassified)}`,
  ...summary.trackerReads.map((ref) => `context:tracker-read:${encodeContextRef(ref)}`),
  ...summary.edits.map(
    (entry) =>
      `context:edit:${entry.pathClass}:${String(entry.added)}:${String(entry.removed)}${
        entry.path === undefined ? "" : `:${encodeContextRef(entry.path)}`
      }`,
  ),
  ...summary.tools.map(
    (entry) => `context:tool:${encodeContextRef(entry.tool)}:${String(entry.calls)}`,
  ),
];

const contextAbsentRefs = (absence: RetroContextAbsence): readonly string[] => [
  "context:state:absent",
  `context:code:${RETRO_CONTEXT_ABSENT_CODE}`,
  `context:reason:${encodeContextRef(absence.reason)}`,
  `context:harness:${encodeContextRef(absence.harness)}`,
  `context:sessions:${String(nonNegativeInt(absence.sessions))}`,
];

const contextRecords = (
  context: RetroContextRead,
  changeRef: string,
  runId: string,
  level: RetroLevelName,
  window: { readonly start: number; readonly end: number },
  collectedAt: number,
  identity: RetroClaimedIdentity | undefined,
  workspaceRoot: string | undefined,
): {
  readonly drafts: readonly RetroEvidenceDraft[];
  readonly consumed: RetroConsumedVerdict;
} => {
  const drafts: RetroEvidenceDraft[] = [];
  const sessionHarnesses = new Set<string>();
  const sessions = Array.isArray(context.sessions) ? context.sessions : [];
  for (const trace of sessions) {
    const summary = summarizeContextSession({
      trace,
      changeRef,
      bindings: context.bindings,
      workspaceRoot,
    });
    sessionHarnesses.add(summary.harness);
    drafts.push(
      draftFor(
        runId,
        level,
        "context-trace",
        RETRO_PAYLOAD_SCHEMAS.contextTrace,
        contextSummaryRefs(summary),
        window,
        collectedAt,
        identity,
      ),
    );
  }
  const absences = new Map<string, RetroContextAbsence>();
  const declaredAbsences = Array.isArray(context.absences) ? context.absences : [];
  for (const absence of declaredAbsences) {
    if (!(RETRO_CONTEXT_ABSENT_REASONS as readonly string[]).includes(absence.reason)) continue;
    if (sessionHarnesses.has(absence.harness)) continue;
    const key = `${absence.harness}\u0000${absence.reason}`;
    const existing = absences.get(key);
    absences.set(key, {
      reason: absence.reason,
      harness: absence.harness,
      sessions: (existing?.sessions ?? 0) + nonNegativeInt(absence.sessions),
    });
  }
  const reasonPriority = (reason: RetroContextAbsentReason): number =>
    RETRO_CONTEXT_ABSENT_REASONS.indexOf(reason);
  const sortedAbsences = [...absences.values()].sort((left, right) => {
    const byHarness = compareContextText(left.harness, right.harness);
    if (byHarness !== 0) return byHarness;
    return reasonPriority(left.reason) - reasonPriority(right.reason);
  });
  for (const absence of sortedAbsences) {
    drafts.push(
      draftFor(
        runId,
        level,
        "context-trace",
        RETRO_PAYLOAD_SCHEMAS.contextTraceAbsent,
        contextAbsentRefs(absence),
        window,
        collectedAt,
        identity,
      ),
    );
  }
  return {
    drafts,
    consumed: {
      source: "context-trace",
      verified: true,
      records: drafts.length,
      truncated: false,
    },
  };
};

const compactionSummaryRefs = (
  records: readonly CompactionTelemetryRecord[],
): readonly string[] => {
  const totals = new Map<string, { evaluated: number; directives: number; invocations: number }>();
  for (const reason of COMPACTION_BOUNDARY_REASONS) {
    totals.set(reason, { evaluated: 0, directives: 0, invocations: 0 });
  }
  let directives = 0;
  let invocations = 0;
  for (const record of records) {
    const boundary = totals.get(record.reason);
    if (boundary === undefined) continue;
    boundary.evaluated += 1;
    if (record.outcome === "directive") {
      boundary.directives += 1;
      directives += 1;
    } else if (record.outcome === "port-invoked") {
      boundary.invocations += 1;
      invocations += 1;
    }
  }
  return [
    `compaction:schema:${RETRO_COMPACTION_TELEMETRY_SUMMARY_SCHEMA}`,
    `compaction:records:${String(records.length)}`,
    `compaction:total:evaluated:${String(records.length)}:directives:${String(directives)}:invocations:${String(invocations)}`,
    ...COMPACTION_BOUNDARY_REASONS.map((reason) => {
      const boundary = totals.get(reason) ?? { evaluated: 0, directives: 0, invocations: 0 };
      return `compaction:boundary:${reason}:evaluated:${String(boundary.evaluated)}:directives:${String(boundary.directives)}:invocations:${String(boundary.invocations)}`;
    }),
  ];
};

const compactionAbsentRefs = (reason: RetroCompactionAbsentReason): readonly string[] => [
  "compaction:state:absent",
  `compaction:code:${RETRO_COMPACTION_ABSENT_CODE}`,
  `compaction:reason:${reason}`,
];

const compactionRecords = (
  read: RetroCompactionTelemetryRead,
  runId: string,
  level: RetroLevelName,
  window: { readonly start: number; readonly end: number },
  collectedAt: number,
  identity: RetroClaimedIdentity | undefined,
): {
  readonly drafts: readonly RetroEvidenceDraft[];
  readonly consumed: RetroConsumedVerdict;
} => {
  if (read.state === "present") {
    return {
      drafts: [
        draftFor(
          runId,
          level,
          "compaction-telemetry",
          RETRO_PAYLOAD_SCHEMAS.compactionTelemetry,
          compactionSummaryRefs(read.records),
          window,
          collectedAt,
          identity,
        ),
      ],
      consumed: {
        source: "compaction-telemetry",
        verified: true,
        records: 1,
        truncated: false,
      },
    };
  }
  const reason = (RETRO_COMPACTION_ABSENT_REASONS as readonly string[]).includes(read.reason)
    ? read.reason
    : "unreadable";
  return {
    drafts: [
      draftFor(
        runId,
        level,
        "compaction-telemetry",
        RETRO_PAYLOAD_SCHEMAS.compactionTelemetryAbsent,
        compactionAbsentRefs(reason),
        window,
        collectedAt,
        identity,
      ),
    ],
    consumed: {
      source: "compaction-telemetry",
      verified: true,
      records: 1,
      truncated: false,
    },
  };
};

const CONTEXT_OUTSIDE_PATH_CLASS: RetroContextPathClass = "outside-declared-directories";

const isContextPathClass = (value: string): value is RetroContextPathClass =>
  (RETRO_CONTEXT_PATH_CLASSES as readonly string[]).includes(value);

const isContextAbsentReason = (value: string): value is RetroContextAbsentReason =>
  (RETRO_CONTEXT_ABSENT_REASONS as readonly string[]).includes(value);

const isHarnessKind = (value: string): value is HarnessKind =>
  (HARNESS_KINDS as readonly string[]).includes(value);

const decodeContextRef = (value: string): string => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

const contextRefInt = (refs: readonly string[], prefix: string, fallback: number): number => {
  const raw = payloadRefValue(refs, prefix);
  if (raw === undefined) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.trunc(parsed) : fallback;
};

type ParsedContextSession = {
  readonly sessionId: string;
  readonly role: string;
  readonly sessionStartedAt: number | null;
  readonly firstWriteTurn: number | null;
  readonly readsTotal: number;
  readonly reads: readonly RetroContextReadEntry[];
  readonly searches: number;
  readonly edits: readonly RetroContextEditEntry[];
};

type ParsedContextAbsence = {
  readonly reason: RetroContextAbsentReason;
  readonly harness: HarnessKind;
  readonly code: typeof RETRO_CONTEXT_ABSENT_CODE;
  readonly sessions: number;
};

const parseContextSummaryRecord = (
  record: RetroEvidenceRecord,
): ParsedContextSession | undefined => {
  const refs = record.payloadRefs;
  const rawSessionId = payloadRefValue(refs, "context:session:");
  const rawRole = payloadRefValue(refs, "context:role:");
  if (rawSessionId === undefined || rawRole === undefined) return undefined;
  const reads: RetroContextReadEntry[] = [];
  const edits: RetroContextEditEntry[] = [];
  for (const ref of refs) {
    if (ref.startsWith("context:read:")) {
      const parts = ref.slice("context:read:".length).split(":");
      const classRaw = parts[0];
      const countRaw = parts[1];
      if (classRaw === undefined || countRaw === undefined) continue;
      if (!isContextPathClass(classRaw)) continue;
      const countValue = Number(countRaw);
      if (!Number.isFinite(countValue) || countValue < 0) continue;
      const path =
        classRaw !== CONTEXT_OUTSIDE_PATH_CLASS && parts.length > 2
          ? decodeContextRef(parts.slice(2).join(":"))
          : undefined;
      reads.push({
        pathClass: classRaw,
        ...(path === undefined ? {} : { path }),
        count: Math.trunc(countValue),
      });
      continue;
    }
    if (ref.startsWith("context:edit:")) {
      const parts = ref.slice("context:edit:".length).split(":");
      const classRaw = parts[0];
      const addedRaw = parts[1];
      const removedRaw = parts[2];
      if (classRaw === undefined || addedRaw === undefined || removedRaw === undefined) continue;
      if (!isContextPathClass(classRaw)) continue;
      const addedValue = Number(addedRaw);
      const removedValue = Number(removedRaw);
      if (
        !Number.isFinite(addedValue) ||
        addedValue < 0 ||
        !Number.isFinite(removedValue) ||
        removedValue < 0
      ) {
        continue;
      }
      const path =
        classRaw !== CONTEXT_OUTSIDE_PATH_CLASS && parts.length > 3
          ? decodeContextRef(parts.slice(3).join(":"))
          : undefined;
      edits.push({
        pathClass: classRaw,
        ...(path === undefined ? {} : { path }),
        added: Math.trunc(addedValue),
        removed: Math.trunc(removedValue),
      });
    }
  }
  const rawStart = payloadRefValue(refs, "context:session-start:");
  let sessionStartedAt: number | null = null;
  if (rawStart !== undefined && rawStart !== "unknown") {
    const parsed = Number(rawStart);
    if (Number.isFinite(parsed)) sessionStartedAt = Math.trunc(parsed);
  }
  const rawFirstWrite = payloadRefValue(refs, "context:first-write-turn:");
  let firstWriteTurn: number | null = null;
  if (rawFirstWrite !== undefined && rawFirstWrite !== "none") {
    const parsed = Number(rawFirstWrite);
    if (Number.isInteger(parsed) && parsed >= 1) firstWriteTurn = parsed;
  }
  return {
    sessionId: decodeContextRef(rawSessionId),
    role: decodeContextRef(rawRole),
    sessionStartedAt,
    firstWriteTurn,
    readsTotal: contextRefInt(refs, "context:reads-total:", 0),
    reads,
    searches: contextRefInt(refs, "context:searches:", 0),
    edits,
  };
};

const parseContextAbsentRecord = (
  record: RetroEvidenceRecord,
): ParsedContextAbsence | undefined => {
  const refs = record.payloadRefs;
  const rawReason = payloadRefValue(refs, "context:reason:");
  const rawHarness = payloadRefValue(refs, "context:harness:");
  if (rawReason === undefined || rawHarness === undefined) return undefined;
  const reason = decodeContextRef(rawReason);
  const harness = decodeContextRef(rawHarness);
  if (!isContextAbsentReason(reason) || !isHarnessKind(harness)) return undefined;
  const codeRaw = payloadRefValue(refs, "context:code:");
  if (codeRaw !== undefined && codeRaw !== RETRO_CONTEXT_ABSENT_CODE) return undefined;
  return {
    reason,
    harness,
    code: RETRO_CONTEXT_ABSENT_CODE,
    sessions: contextRefInt(refs, "context:sessions:", 0),
  };
};

type ParsedContextRecords = {
  readonly sessions: readonly ParsedContextSession[];
  readonly absents: readonly ParsedContextAbsence[];
  readonly contextRecords: readonly RetroEvidenceRecord[];
};

const parseContextRecords = (records: readonly RetroEvidenceRecord[]): ParsedContextRecords => {
  const sessions: ParsedContextSession[] = [];
  const absents: ParsedContextAbsence[] = [];
  const contextRecords: RetroEvidenceRecord[] = [];
  for (const record of records) {
    if (record.payloadSchemaId === RETRO_PAYLOAD_SCHEMAS.contextTrace) {
      contextRecords.push(record);
      const parsed = parseContextSummaryRecord(record);
      if (parsed !== undefined) sessions.push(parsed);
    } else if (record.payloadSchemaId === RETRO_PAYLOAD_SCHEMAS.contextTraceAbsent) {
      contextRecords.push(record);
      const parsed = parseContextAbsentRecord(record);
      if (parsed !== undefined) absents.push(parsed);
    }
  }
  return { sessions, absents, contextRecords };
};

const roundContextShare = (numerator: number, denominator: number): number => {
  if (
    !Number.isFinite(numerator) ||
    !Number.isFinite(denominator) ||
    denominator <= 0 ||
    numerator <= 0
  ) {
    return 0;
  }
  const factor = 10 ** RETRO_CONTEXT_TRACE_SHARE_DECIMALS;
  return Math.round((numerator / denominator) * factor) / factor;
};

const aggregateContextReadPaths = (
  sessions: readonly ParsedContextSession[],
): readonly RetroContextReadEntry[] => {
  const aggregated = new Map<string, RetroContextReadEntry>();
  for (const session of sessions) {
    for (const entry of session.reads) {
      if (entry.pathClass === CONTEXT_OUTSIDE_PATH_CLASS) continue;
      if (entry.count <= 0) continue;
      const key = `${entry.pathClass}\u0000${entry.path ?? ""}`;
      const existing = aggregated.get(key);
      aggregated.set(key, {
        pathClass: entry.pathClass,
        ...(entry.path === undefined ? {} : { path: entry.path }),
        count: (existing?.count ?? 0) + entry.count,
      });
    }
  }
  return [...aggregated.values()].sort(compareContextReads).slice(0, RETRO_CONTEXT_TRACE_TOP_PATHS);
};

const aggregateContextEdits = (
  sessions: readonly ParsedContextSession[],
): readonly RetroContextEditEntry[] => {
  const aggregated = new Map<string, RetroContextEditEntry>();
  for (const session of sessions) {
    for (const entry of session.edits) {
      const key = `${entry.pathClass}\u0000${entry.path ?? ""}`;
      const existing = aggregated.get(key);
      aggregated.set(key, {
        pathClass: entry.pathClass,
        ...(entry.path === undefined ? {} : { path: entry.path }),
        added: (existing?.added ?? 0) + entry.added,
        removed: (existing?.removed ?? 0) + entry.removed,
      });
    }
  }
  return [...aggregated.values()].sort(compareContextEdits);
};

const turnsBeforeFirstWriteOf = (sessions: readonly ParsedContextSession[]): number | null => {
  let minimum: number | null = null;
  for (const session of sessions) {
    if (session.firstWriteTurn === null) continue;
    if (minimum === null || session.firstWriteTurn < minimum) minimum = session.firstWriteTurn;
  }
  return minimum === null ? null : Math.max(0, minimum - 1);
};

const compareContextSessions = (
  left: ParsedContextSession,
  right: ParsedContextSession,
): number => {
  const leftStart = left.sessionStartedAt ?? 0;
  const rightStart = right.sessionStartedAt ?? 0;
  if (leftStart !== rightStart) return leftStart - rightStart;
  return compareContextText(left.sessionId, right.sessionId);
};

type ContextRepeatMetrics = {
  readonly repeatSessions: number;
  readonly repeatSessionReads: number;
  readonly alreadyReadReads: number;
  readonly alreadyReadShare: number;
};

const contextRepeatMetricsOf = (
  sessions: readonly ParsedContextSession[],
): ContextRepeatMetrics => {
  const ordered = [...sessions].sort(compareContextSessions);
  const repeat = ordered.slice(1);
  const repeatSessionReads = repeat.reduce((total, session) => total + session.readsTotal, 0);
  const seen = new Set<string>();
  let alreadyReadReads = 0;
  for (let index = 0; index < ordered.length; index += 1) {
    const session = ordered[index];
    if (session === undefined) continue;
    if (index > 0) {
      for (const entry of session.reads) {
        if (entry.pathClass === CONTEXT_OUTSIDE_PATH_CLASS) continue;
        const key = `${entry.pathClass}\u0000${entry.path ?? ""}`;
        if (seen.has(key)) alreadyReadReads += entry.count;
      }
    }
    for (const entry of session.reads) {
      if (entry.pathClass === CONTEXT_OUTSIDE_PATH_CLASS) continue;
      seen.add(`${entry.pathClass}\u0000${entry.path ?? ""}`);
    }
  }
  return {
    repeatSessions: Math.max(0, ordered.length - 1),
    repeatSessionReads,
    alreadyReadReads,
    alreadyReadShare: roundContextShare(alreadyReadReads, repeatSessionReads),
  };
};

const contextPathServed = (path: string, served: readonly string[]): boolean => {
  for (const entry of served) {
    if (entry === path) return true;
    if (entry.endsWith("/") && path.startsWith(entry)) return true;
    if ((entry.includes("*") || entry.includes("?")) && globToRegExp(entry).test(path)) {
      return true;
    }
  }
  return false;
};

const contextUnservedPathsOf = (
  mostReadPaths: readonly RetroContextReadEntry[],
  served: readonly string[],
): readonly string[] =>
  mostReadPaths
    .map((entry) => entry.path)
    .filter(
      (path): path is string =>
        path !== undefined && path.length > 0 && !contextPathServed(path, served),
    )
    .sort(compareContextText);

const contextBundleComparisonOf = (
  role: string,
  mostReadPaths: readonly RetroContextReadEntry[],
  served: readonly string[] | undefined,
): {
  readonly bundleComparison: "available" | "unavailable";
  readonly unservedPaths: readonly string[];
} => {
  if (role === "unattributed" || served === undefined) {
    return { bundleComparison: "unavailable", unservedPaths: [] };
  }
  return {
    bundleComparison: "available",
    unservedPaths: contextUnservedPathsOf(mostReadPaths, served),
  };
};

const foldContextAbsents = (
  absents: readonly ParsedContextAbsence[],
): readonly RetroContextTraceAbsent[] => {
  const aggregated = new Map<string, RetroContextTraceAbsent>();
  for (const entry of absents) {
    const key = `${entry.harness}\u0000${entry.reason}\u0000${entry.code}`;
    const existing = aggregated.get(key);
    aggregated.set(key, {
      state: "absent",
      code: entry.code,
      reason: entry.reason,
      harness: entry.harness,
      sessions: (existing?.sessions ?? 0) + entry.sessions,
    });
  }
  return [...aggregated.values()].sort((left, right) => {
    const byHarness = compareContextText(left.harness, right.harness);
    if (byHarness !== 0) return byHarness;
    return compareContextText(left.reason, right.reason);
  });
};

const contextRoleReportOf = (input: {
  readonly role: string;
  readonly sessions: readonly ParsedContextSession[];
  readonly changeRef: string;
  readonly readContextBundlePaths: RetroContextBundlePathsRead | undefined;
}): RetroContextRoleReport => {
  const { role, sessions, changeRef, readContextBundlePaths } = input;
  const mostReadPaths = aggregateContextReadPaths(sessions);
  const readsTotal = sessions.reduce((total, session) => total + session.readsTotal, 0);
  const searches = sessions.reduce((total, session) => total + session.searches, 0);
  const served =
    role === "unattributed" || readContextBundlePaths === undefined
      ? undefined
      : readContextBundlePaths(changeRef, role);
  return {
    role,
    sessions: sessions.length,
    turnsBeforeFirstWrite: turnsBeforeFirstWriteOf(sessions),
    mostReadPaths,
    readsTotal,
    searches,
    searchShare: roundContextShare(searches, readsTotal + searches),
    edits: aggregateContextEdits(sessions),
    ...contextRepeatMetricsOf(sessions),
    ...contextBundleComparisonOf(role, mostReadPaths, served),
  };
};

const changeContextReportOf = (
  selected: readonly RetroEvidenceRecord[],
  changeRef: string,
  readContextBundlePaths: RetroContextBundlePathsRead | undefined,
): RetroContextReport | undefined => {
  const parsed = parseContextRecords(selected);
  if (parsed.contextRecords.length === 0) return undefined;
  const byRole = new Map<string, ParsedContextSession[]>();
  for (const session of parsed.sessions) {
    const sessions = byRole.get(session.role) ?? [];
    sessions.push(session);
    byRole.set(session.role, sessions);
  }
  const roles = [...byRole.entries()]
    .sort(([left], [right]) => compareContextText(left, right))
    .map(([role, sessions]) =>
      contextRoleReportOf({
        role,
        sessions,
        changeRef,
        readContextBundlePaths,
      }),
    );
  return { roles, absent: foldContextAbsents(parsed.absents) };
};

const windowContextRoleReportOf = (input: {
  readonly role: string;
  readonly sessionsByChange: readonly {
    readonly changeRef: string;
    readonly sessions: readonly ParsedContextSession[];
  }[];
  readonly readContextBundlePaths: RetroContextBundlePathsRead | undefined;
}): RetroContextRoleReport => {
  const allSessions = input.sessionsByChange.flatMap((entry) => entry.sessions);
  const mostReadPaths = aggregateContextReadPaths(allSessions);
  const readsTotal = allSessions.reduce((total, session) => total + session.readsTotal, 0);
  const searches = allSessions.reduce((total, session) => total + session.searches, 0);
  const metrics = input.sessionsByChange.map((entry) => contextRepeatMetricsOf(entry.sessions));
  const repeatSessions = metrics.reduce((total, entry) => total + entry.repeatSessions, 0);
  const repeatSessionReads = metrics.reduce((total, entry) => total + entry.repeatSessionReads, 0);
  const alreadyReadReads = metrics.reduce((total, entry) => total + entry.alreadyReadReads, 0);
  let bundleComparison: "available" | "unavailable" = "unavailable";
  let unservedPaths: readonly string[] = [];
  if (input.role !== "unattributed" && input.readContextBundlePaths !== undefined) {
    const servedLists: (readonly string[])[] = [];
    let available = true;
    for (const entry of input.sessionsByChange) {
      const served = input.readContextBundlePaths(entry.changeRef, input.role);
      if (served === undefined) {
        available = false;
        break;
      }
      servedLists.push(served);
    }
    if (available) {
      const union = new Set<string>();
      for (const list of servedLists) {
        for (const value of list) union.add(value);
      }
      bundleComparison = "available";
      unservedPaths = contextUnservedPathsOf(mostReadPaths, [...union]);
    }
  }
  return {
    role: input.role,
    sessions: allSessions.length,
    turnsBeforeFirstWrite: turnsBeforeFirstWriteOf(allSessions),
    mostReadPaths,
    readsTotal,
    searches,
    searchShare: roundContextShare(searches, readsTotal + searches),
    edits: aggregateContextEdits(allSessions),
    repeatSessions,
    repeatSessionReads,
    alreadyReadReads,
    alreadyReadShare: roundContextShare(alreadyReadReads, repeatSessionReads),
    bundleComparison,
    unservedPaths,
  };
};

const windowContextReportOf = (input: {
  readonly runs: readonly RetroRunRecord[];
  readonly records: readonly RetroEvidenceRecord[];
  readonly readContextBundlePaths: RetroContextBundlePathsRead | undefined;
}): {
  readonly context?: RetroContextReport;
  readonly contextTraceIds: readonly string[];
} => {
  const latestByScope = new Map<string, RetroRunRecord>();
  for (const run of input.runs) {
    if (run.level !== "change" || run.mode !== "collect") continue;
    latestByScope.set(run.scope, run);
  }
  const contributors: {
    readonly changeRef: string;
    readonly runId: string;
    readonly parsed: ParsedContextRecords;
  }[] = [];
  for (const [changeRef, run] of [...latestByScope.entries()].sort(([left], [right]) =>
    compareContextText(left, right),
  )) {
    const parsed = parseContextRecords(recordsForRun(input.records, run.runId));
    if (parsed.contextRecords.length === 0) continue;
    contributors.push({ changeRef, runId: run.runId, parsed });
  }
  if (contributors.length === 0) return { contextTraceIds: [] };
  const contributingRunIds = new Set(contributors.map((contributor) => contributor.runId));
  const contextTraceIds = input.records
    .filter((record) => {
      if (
        record.payloadSchemaId !== RETRO_PAYLOAD_SCHEMAS.contextTrace &&
        record.payloadSchemaId !== RETRO_PAYLOAD_SCHEMAS.contextTraceAbsent
      ) {
        return false;
      }
      return record.payloadRefs.some(
        (ref) => ref.startsWith("run:") && contributingRunIds.has(ref.slice("run:".length)),
      );
    })
    .map((record) => record.traceId);
  const roleSessions = new Map<
    string,
    { readonly changeRef: string; readonly sessions: readonly ParsedContextSession[] }[]
  >();
  const absents: ParsedContextAbsence[] = [];
  for (const contributor of contributors) {
    absents.push(...contributor.parsed.absents);
    const byRole = new Map<string, ParsedContextSession[]>();
    for (const session of contributor.parsed.sessions) {
      const sessions = byRole.get(session.role) ?? [];
      sessions.push(session);
      byRole.set(session.role, sessions);
    }
    for (const [role, sessions] of byRole) {
      const entries = roleSessions.get(role) ?? [];
      entries.push({ changeRef: contributor.changeRef, sessions });
      roleSessions.set(role, entries);
    }
  }
  const roles = [...roleSessions.entries()]
    .sort(([left], [right]) => compareContextText(left, right))
    .map(([role, sessionsByChange]) =>
      windowContextRoleReportOf({
        role,
        sessionsByChange,
        readContextBundlePaths: input.readContextBundlePaths,
      }),
    );
  return {
    context: {
      roles,
      absent: foldContextAbsents(absents),
      changes: contributors.map((contributor) => contributor.changeRef).sort(compareContextText),
    },
    contextTraceIds,
  };
};

const collectorRecords = (
  audit: AuditReadOutcome,
  families: {
    readonly transitions: readonly {
      readonly phaseId: string;
      readonly operation: string;
      readonly timestamp: string;
    }[];
    readonly closeouts: readonly unknown[];
    readonly telemetry: readonly unknown[];
  },
  notes: readonly string[],
  spend: RetroSpendEvidence | undefined,
  runId: string,
  level: RetroLevelName,
  window: { readonly start: number; readonly end: number },
  collectedAt: number,
  identity: RetroClaimedIdentity | undefined,
): {
  readonly drafts: readonly RetroEvidenceDraft[];
  readonly consumed: readonly RetroConsumedVerdict[];
} => {
  const drafts: RetroEvidenceDraft[] = [];
  const consumed: RetroConsumedVerdict[] = [];

  for (const record of audit.records) {
    drafts.push(
      draftFor(
        runId,
        level,
        "audit-ledger",
        AUDIT_INVOCATION_PAYLOAD_SCHEMA,
        [`run-id:${record.runId}`, `audit-seq:${String(record.auditSeq)}`],
        window,
        collectedAt,
        identity,
      ),
    );
  }
  for (const orphan of audit.chain.orphans) {
    drafts.push(
      draftFor(
        runId,
        level,
        "audit-ledger",
        RETRO_PAYLOAD_SCHEMAS.auditOrphan,
        [
          `audit-seq:${String(orphan.auditSeq)}`,
          `orphan-run:${orphan.runId}`,
          `position:${String(orphan.position)}`,
        ],
        window,
        collectedAt,
        identity,
      ),
    );
  }
  drafts.push(
    draftFor(
      runId,
      level,
      "audit-ledger",
      RETRO_PAYLOAD_SCHEMAS.auditChain,
      [
        `verified:${String(audit.chain.verified)}`,
        `records:${String(audit.chain.records)}`,
        ...audit.chain.breaks.map(
          (entry) => `break:${String(entry.position)}:${String(entry.auditSeq)}`,
        ),
        ...audit.chain.orphans.map(
          (entry) => `orphan:${String(entry.auditSeq)}:${entry.runId}:${String(entry.position)}`,
        ),
      ],
      window,
      collectedAt,
      identity,
    ),
  );
  consumed.push({
    source: "audit-ledger",
    verified: audit.chain.verified,
    records: audit.records.length,
    truncated: audit.truncated,
  });
  if (audit.records.length === 0) {
    drafts.push(
      draftFor(
        runId,
        level,
        "audit-ledger",
        RETRO_PAYLOAD_SCHEMAS.verifiedEmpty,
        ["check:C-04", "source:audit-ledger"],
        window,
        collectedAt,
        identity,
      ),
    );
  }

  for (const transition of families.transitions) {
    drafts.push(
      draftFor(
        runId,
        level,
        "phase-transitions",
        RETRO_PAYLOAD_SCHEMAS.phaseTransition,
        [
          `phase:${transition.phaseId}`,
          `operation:${transition.operation}`,
          `at:${transition.timestamp}`,
        ],
        window,
        collectedAt,
        identity,
      ),
    );
  }
  consumed.push({
    source: "phase-transitions",
    verified: true,
    records: families.transitions.length,
    truncated: false,
  });
  if (families.transitions.length === 0) {
    drafts.push(
      draftFor(
        runId,
        level,
        "phase-transitions",
        RETRO_PAYLOAD_SCHEMAS.verifiedEmpty,
        ["check:C-04", "source:phase-transitions"],
        window,
        collectedAt,
        identity,
      ),
    );
  }

  for (const [index, value] of families.closeouts.entries()) {
    drafts.push(
      draftFor(
        runId,
        level,
        "closeout-outcomes",
        RETRO_PAYLOAD_SCHEMAS.closeoutOutcome,
        [`closeout:${String(index)}`, `evidence:${JSON.stringify(value)}`],
        window,
        collectedAt,
        identity,
      ),
    );
  }
  consumed.push({
    source: "closeout-outcomes",
    verified: true,
    records: families.closeouts.length,
    truncated: false,
  });
  if (families.closeouts.length === 0) {
    drafts.push(
      draftFor(
        runId,
        level,
        "closeout-outcomes",
        RETRO_PAYLOAD_SCHEMAS.verifiedEmpty,
        ["check:C-04", "source:closeout-outcomes"],
        window,
        collectedAt,
        identity,
      ),
    );
  }

  for (const [index, value] of families.telemetry.entries()) {
    drafts.push(
      draftFor(
        runId,
        level,
        "commit-telemetry",
        RETRO_PAYLOAD_SCHEMAS.commitTelemetry,
        [`telemetry:${String(index)}`, `evidence:${JSON.stringify(value)}`],
        window,
        collectedAt,
        identity,
      ),
    );
  }
  consumed.push({
    source: "commit-telemetry",
    verified: true,
    records: families.telemetry.length,
    truncated: false,
  });
  if (families.telemetry.length === 0) {
    drafts.push(
      draftFor(
        runId,
        level,
        "commit-telemetry",
        RETRO_PAYLOAD_SCHEMAS.verifiedEmpty,
        ["check:C-04", "source:commit-telemetry"],
        window,
        collectedAt,
        identity,
      ),
    );
  }

  for (const [index, note] of notes.entries()) {
    drafts.push(
      draftFor(
        runId,
        level,
        "pm-notes",
        RETRO_PAYLOAD_SCHEMAS.retroNote,
        [`note:${String(index)}`, `text:${note}`],
        window,
        collectedAt,
        identity,
      ),
    );
  }
  consumed.push({
    source: "pm-notes",
    verified: true,
    records: notes.length,
    truncated: false,
  });
  if (notes.length === 0) {
    drafts.push(
      draftFor(
        runId,
        level,
        "pm-notes",
        RETRO_PAYLOAD_SCHEMAS.verifiedEmpty,
        ["check:C-03", "source:pm-notes"],
        window,
        collectedAt,
        identity,
      ),
    );
  }

  // GH-291: the spend telemetry figures are collected evidence, cited in the
  // report. Absence is recorded as the classified absence, never as zeros.
  if (spend !== undefined) {
    if (spend.state === "absent") {
      drafts.push(
        draftFor(
          runId,
          level,
          "spend-telemetry",
          RETRO_PAYLOAD_SCHEMAS.spendTelemetry,
          ["spend:state:absent", "spend:code:spend.telemetry-absent"],
          window,
          collectedAt,
          identity,
        ),
      );
    } else {
      const tokens = spend.tokensByClass;
      drafts.push(
        draftFor(
          runId,
          level,
          "spend-telemetry",
          RETRO_PAYLOAD_SCHEMAS.spendTelemetry,
          [
            "spend:state:present",
            `spend:input:${String(tokens.input)}`,
            `spend:output:${String(tokens.output)}`,
            `spend:reasoning:${String(tokens.reasoning)}`,
            `spend:cacheRead:${String(tokens.cacheRead)}`,
            `spend:cacheWrite:${String(tokens.cacheWrite)}`,
          ],
          window,
          collectedAt,
          identity,
        ),
      );
      for (const entry of spend.roles) {
        drafts.push(
          draftFor(
            runId,
            level,
            "spend-telemetry",
            RETRO_PAYLOAD_SCHEMAS.spendTelemetry,
            [`spend:role:${entry.role}:${String(entry.tokens)}`],
            window,
            collectedAt,
            identity,
          ),
        );
      }
      for (const entry of spend.models) {
        drafts.push(
          draftFor(
            runId,
            level,
            "spend-telemetry",
            RETRO_PAYLOAD_SCHEMAS.spendTelemetry,
            [`spend:model:${entry.model}:${String(entry.tokens)}`],
            window,
            collectedAt,
            identity,
          ),
        );
      }
      for (const entry of spend.timing) {
        drafts.push(
          draftFor(
            runId,
            level,
            "spend-telemetry",
            RETRO_PAYLOAD_SCHEMAS.spendTelemetry,
            [
              `spend:timing:${entry.phase}:${entry.durationMs === null ? "open" : String(entry.durationMs)}`,
            ],
            window,
            collectedAt,
            identity,
          ),
        );
      }
      if (spend.reconciliation !== undefined) {
        drafts.push(
          draftFor(
            runId,
            level,
            "spend-telemetry",
            RETRO_PAYLOAD_SCHEMAS.spendTelemetry,
            [
              `spend:verdict:${spend.reconciliation.verdict}`,
              `spend:tolerance:${String(spend.reconciliation.tolerance)}`,
              `spend:basis:${spend.reconciliation.basis}`,
            ],
            window,
            collectedAt,
            identity,
          ),
        );
      }
    }
    consumed.push({ source: "spend-telemetry", verified: true, records: 1, truncated: false });
  }

  return { drafts, consumed };
};

const appendAll = (
  deps: RetroCollectDeps,
  drafts: readonly RetroEvidenceDraft[],
  level: RetroLevelName,
  window: { readonly start: number; readonly end: number },
  collectedAt: number,
): {
  readonly records: readonly RetroEvidenceRecord[];
  readonly error?: RetroFailure;
} => {
  const prepared = drafts.map((draft) => ({
    ...draft,
    traceId: deps.newTraceId(),
    level,
    windowStart: window.start,
    windowEnd: window.end,
    collectedAt,
  }));
  const appended = deps.sidecar.appendBatch(prepared, {
    fenceToken: deps.newFenceToken(),
  });
  if (!appended.ok) {
    return { records: [], error: appended.error };
  }
  return { records: appended.value };
};

const findingDrafts = (
  runId: string,
  draftId: (overrides: Partial<RetroEvidenceDraft>) => RetroEvidenceDraft,
  truth: RetroTruthVerdict,
  window: { readonly start: number; readonly end: number },
  collectedAt: number,
): readonly RetroEvidenceDraft[] =>
  truth.checks.flatMap((check) =>
    check.outcome !== "finding"
      ? []
      : check.findings.map((text) =>
          draftId({
            source: "pm-notes",
            payloadSchemaId: RETRO_PAYLOAD_SCHEMAS.finding,
            payloadRefs: [
              `run:${runId}`,
              "finding:truth-check",
              `text:${text}`,
              ...check.evidenceRefs.map((ref) => `ref:${ref}`),
            ],
            windowStart: window.start,
            windowEnd: window.end,
            collectedAt,
          }),
        ),
  );

/** One collection run over the implemented `change` level. */
export const collectRetro = (deps: RetroCollectDeps): RetroCommandOutcome => {
  const levelValidation = validateLevel(deps.level);
  if (!levelValidation.ok) return { ok: false, error: levelValidation.error };
  if (deps.context === "delivery-agent") {
    return {
      ok: false,
      error: {
        kind: "retro",
        code: "retro.evidence.denied",
        consequence: "not_landed",
        summary:
          "evidence writes are collector-owned; this delivery-agent context has no collector write authority",
      },
    };
  }

  const read = deps.registry.read();
  if (!read.ok) return { ok: false, error: read.error };
  if (read.value.malformed.length > 0) {
    const first = read.value.malformed[0];
    return {
      ok: false,
      error: {
        kind: "retro",
        code: "retro.evidence.malformed-entry",
        consequence: "not_landed",
        location: {
          ...(first === undefined ? {} : { position: first.position }),
          entriesProcessed: read.value.artifacts.length + read.value.malformed.length,
          entriesPreserved: read.value.artifacts.length,
          ...(first === undefined ? {} : { firstFlaggedPosition: first.position }),
        },
        summary: "a retro registry entry is malformed; valid entries were preserved",
      },
    };
  }
  const runs = deps.registry.runs(read.value);
  const changes = deps.readChanges();
  const explicit =
    deps.target === undefined
      ? undefined
      : changes.find((change) => change.changeRef === deps.target);
  if (deps.target !== undefined && explicit === undefined) {
    return { ok: false, error: inputFailure(`No change named "${deps.target}".`).error };
  }
  const target = explicit ?? selectRetroTarget(changes, runs, deps.level);
  if (target === undefined) {
    const summary: RetroCollectSummary = {
      level: deps.level,
      outcome: "no-target",
      selection: selectionOf(undefined),
      counts: { collected: 0, malformed: 0, skippedSource: 0 },
    };
    return { ok: true, data: summary };
  }

  const seeded = deps.registry.seed(deps.newFenceToken());
  if (!seeded.ok) return { ok: false, error: seeded.error };

  const nowMs = deps.clock.nowMs();
  const window = windowFor(target, nowMs);
  const sources = deps.sources ?? [
    "audit-ledger",
    "phase-transitions",
    "closeout-outcomes",
    "commit-telemetry",
    "pm-notes",
    "spend-telemetry",
    ...(deps.collectors.readContext === undefined ? [] : (["context-trace"] as const)),
    ...(deps.collectors.readCompactionTelemetry === undefined
      ? []
      : (["compaction-telemetry"] as const)),
  ];
  const runId = deps.newRunId();
  const collectedAt = nowMs;

  const auditRead = sources.includes("audit-ledger")
    ? deps.collectors.readAuditLedger({
        limit: RETRO_AUDIT_READ_LIMIT,
        from: window.start,
        to: window.end,
      })
    : undefined;
  if (auditRead !== undefined && !auditRead.ok) {
    return { ok: false, error: fromAuditFailure(auditRead.error) };
  }
  const audit = auditRead?.ok === true ? auditRead.value : undefined;
  const needsFamilies =
    sources.includes("phase-transitions") ||
    sources.includes("closeout-outcomes") ||
    sources.includes("commit-telemetry");
  const familiesRead = needsFamilies
    ? deps.collectors.readStateFamilies(target.changeRef)
    : { ok: true as const, value: { transitions: [], closeouts: [], telemetry: [] } };
  if (!familiesRead.ok) return { ok: false, error: familiesRead.error };
  const families = familiesRead.value;
  const notesRead = sources.includes("pm-notes")
    ? deps.collectors.readNotes(target.changeRef)
    : { ok: true as const, value: { retroNotes: [] } };
  if (!notesRead.ok) return { ok: false, error: notesRead.error };
  const notes = notesRead.value;
  const spend =
    deps.collectors.readSpend === undefined || !sources.includes("spend-telemetry")
      ? undefined
      : deps.collectors.readSpend(target.changeRef);
  const contextRead =
    deps.collectors.readContext === undefined || !sources.includes("context-trace")
      ? undefined
      : deps.collectors.readContext(target.changeRef);
  if (contextRead !== undefined && !contextRead.ok) {
    return { ok: false, error: contextRead.error };
  }
  const context = contextRead?.ok === true ? contextRead.value : undefined;
  const compactionRead =
    deps.collectors.readCompactionTelemetry === undefined ||
    !sources.includes("compaction-telemetry")
      ? undefined
      : deps.collectors.readCompactionTelemetry(target.changeRef);

  const collectedBase = collectorRecords(
    audit ??
      ({
        verifiedEmpty: true,
        records: [],
        matched: 0,
        truncated: false,
        chain: {
          verified: true,
          records: 0,
          breaks: [],
          orphans: [],
          storePath: deps.sidecar.evidencePath,
        },
        storePath: deps.sidecar.evidencePath,
      } satisfies AuditReadOutcome),
    families,
    notes.retroNotes,
    spend,
    runId,
    deps.level,
    window,
    collectedAt,
    deps.identity,
  );
  const contextDrafts =
    context === undefined
      ? undefined
      : contextRecords(
          context,
          target.changeRef,
          runId,
          deps.level,
          window,
          collectedAt,
          deps.identity,
          deps.workspaceRoot,
        );
  const compactionDrafts =
    compactionRead === undefined
      ? undefined
      : compactionRecords(
          compactionRead,
          runId,
          deps.level,
          window,
          collectedAt,
          deps.identity,
        );
  const baseDrafts =
    contextDrafts === undefined && compactionDrafts === undefined
      ? collectedBase
      : {
          drafts: [
            ...collectedBase.drafts,
            ...(contextDrafts?.drafts ?? []),
            ...(compactionDrafts?.drafts ?? []),
          ],
          consumed: [
            ...collectedBase.consumed,
            ...(contextDrafts === undefined ? [] : [contextDrafts.consumed]),
            ...(compactionDrafts === undefined ? [] : [compactionDrafts.consumed]),
          ],
        };
  const metadataSchemas: ReadonlySet<string> = new Set([
    RETRO_PAYLOAD_SCHEMAS.auditChain,
    RETRO_PAYLOAD_SCHEMAS.verifiedEmpty,
    RETRO_PAYLOAD_SCHEMAS.finding,
  ]);
  const collectedItems = baseDrafts.drafts.filter(
    (draft) => !metadataSchemas.has(draft.payloadSchemaId),
  ).length;

  const truth = evaluateRetroTruthChecks({
    ...(audit === undefined ? {} : { audit }),
    collected: collectedItems,
    completed: true,
    hasCloseout: families.closeouts.length > 0,
  });

  const followThroughDrafts =
    deps.readFollowThrough === undefined
      ? []
      : deps
          .readFollowThrough(target.changeRef)
          .map((entry) =>
            draftFor(
              runId,
              deps.level,
              "pm-notes",
              RETRO_PAYLOAD_SCHEMAS.followThrough,
              [
                `action:${entry.action}`,
                ...(entry.artifactRef === undefined ? [] : [`artifact:${entry.artifactRef}`]),
              ],
              { start: window.start, end: window.end },
              collectedAt,
              deps.identity,
            ),
          );

  const allDrafts = [
    ...baseDrafts.drafts,
    ...followThroughDrafts,
    ...findingDrafts(
      runId,
      (overrides) =>
        draftFor(
          runId,
          deps.level,
          overrides.source ?? "pm-notes",
          overrides.payloadSchemaId ?? RETRO_PAYLOAD_SCHEMAS.finding,
          overrides.payloadRefs ?? [],
          { start: window.start, end: window.end },
          collectedAt,
          deps.identity,
        ),
      truth,
      window,
      collectedAt,
    ),
  ];
  const appended = appendAll(
    deps,
    allDrafts.map((draft) =>
      deps.redact === undefined
        ? draft
        : { ...draft, payloadRefs: draft.payloadRefs.map((ref) => deps.redact?.(ref) ?? ref) },
    ),
    deps.level,
    window,
    collectedAt,
  );
  if (appended.error !== undefined) {
    return { ok: false, error: appended.error };
  }

  const counts: RetroRunCounts = {
    collected: collectedItems,
    malformed: 0,
    skippedSource: 0,
  };
  const run: RetroRunRecord = {
    schemaId: "delivery.retro.run.v1",
    runId,
    level: deps.level,
    mode: "collect",
    scope: target.changeRef,
    counts,
    consumed: baseDrafts.consumed,
    truth,
  };
  const recorded = deps.registry.recordRun(run, deps.newFenceToken());
  if (!recorded.ok) return { ok: false, error: recorded.error };

  const partial = `preserved evidence records: ${appended.records.map((record) => record.traceId).join(", ")}`;
  if (truth.blocking === "retro.evidence.tamper-flagged") {
    return {
      ok: false,
      error: {
        kind: "retro",
        code: "retro.evidence.tamper-flagged",
        consequence: "not_landed",
        summary: "the consumed audit-ledger chain failed verification (audit domain)",
      },
      partial,
    };
  }
  if (truth.blocking === "retro.truth.vacuous-run") {
    return {
      ok: false,
      error: {
        kind: "retro",
        code: "retro.truth.vacuous-run",
        consequence: "not_landed",
        summary: "the collection run executed and produced zero collector records",
      },
      partial,
    };
  }

  return {
    ok: true,
    data: {
      level: deps.level,
      outcome: "collected",
      selection: selectionOf(target),
      runId,
      counts,
      truth,
    },
  };
};

const payloadRefValue = (refs: readonly string[], prefix: string): string | undefined => {
  const found = refs.find((ref) => ref.startsWith(prefix));
  return found === undefined ? undefined : found.slice(prefix.length);
};

const recordsForRun = (
  records: readonly RetroEvidenceRecord[],
  runId: string,
): readonly RetroEvidenceRecord[] =>
  records.filter((record) => record.payloadRefs.includes(`run:${runId}`));

const findingsOf = (records: readonly RetroEvidenceRecord[]): readonly RetroFinding[] => {
  const findings: RetroFinding[] = [];
  for (const record of records) {
    if (record.payloadSchemaId === RETRO_PAYLOAD_SCHEMAS.retroNote) {
      const text = payloadRefValue(record.payloadRefs, "text:");
      if (text !== undefined) {
        findings.push({ kind: "retro-note", text, evidenceRefs: [record.traceId] });
      }
      continue;
    }
    if (record.payloadSchemaId !== RETRO_PAYLOAD_SCHEMAS.finding) continue;
    const kind = payloadRefValue(record.payloadRefs, "finding:");
    const text = payloadRefValue(record.payloadRefs, "text:");
    if (kind === undefined || text === undefined) continue;
    if (!(RETRO_FINDING_KINDS as readonly string[]).includes(kind)) continue;
    const refs = record.payloadRefs
      .filter((ref) => ref.startsWith("ref:"))
      .map((ref) => ref.slice("ref:".length));
    findings.push({
      kind: kind as RetroFinding["kind"],
      text,
      evidenceRefs: [record.traceId, ...refs],
    });
  }
  return findings;
};

const followThroughOf = (
  records: readonly RetroEvidenceRecord[],
  verifyArtifact: ((ref: string) => boolean) | undefined,
): readonly RetroFollowThroughEntry[] => {
  const entries: RetroFollowThroughEntry[] = [];
  for (const record of records) {
    if (record.payloadSchemaId !== RETRO_PAYLOAD_SCHEMAS.followThrough) continue;
    const action = payloadRefValue(record.payloadRefs, "action:");
    if (action === undefined) continue;
    const artifactRef = payloadRefValue(record.payloadRefs, "artifact:");
    if (artifactRef === undefined) {
      entries.push({ action, verdict: "unknown" });
      continue;
    }
    const verified = verifyArtifact?.(artifactRef) === true;
    entries.push({
      action,
      verdict: verified ? "verified" : "unverified",
      artifactRef,
    });
  }
  return entries;
};

/** Reconstruct the cited spend evidence from the collected payload refs. */
const spendCitationOf = (
  records: readonly RetroEvidenceRecord[],
): RetroSpendEvidence | undefined => {
  const refs = records
    .filter((record) => record.payloadSchemaId === RETRO_PAYLOAD_SCHEMAS.spendTelemetry)
    .flatMap((record) => record.payloadRefs);
  if (refs.length === 0) return undefined;
  if (refs.includes("spend:state:absent")) return { state: "absent" };
  const numeric = (prefix: string): number => {
    const value = payloadRefValue(refs, prefix);
    const parsed = value === undefined ? Number.NaN : Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  };
  const tokensByClass = {
    input: numeric("spend:input:"),
    output: numeric("spend:output:"),
    reasoning: numeric("spend:reasoning:"),
    cacheRead: numeric("spend:cacheRead:"),
    cacheWrite: numeric("spend:cacheWrite:"),
  };
  const roles = refs.flatMap((ref) => {
    if (!ref.startsWith("spend:role:")) return [];
    const [, , role, tokens] = ref.split(":");
    if (role === undefined || tokens === undefined) return [];
    return [{ role, tokens: Number(tokens) }];
  });
  const models = refs.flatMap((ref) => {
    if (!ref.startsWith("spend:model:")) return [];
    const [, , model, tokens] = ref.split(":");
    if (model === undefined || tokens === undefined) return [];
    return [{ model, tokens: Number(tokens) }];
  });
  const timing = refs.flatMap((ref) => {
    if (!ref.startsWith("spend:timing:")) return [];
    const [, , phase, duration] = ref.split(":");
    if (phase === undefined || duration === undefined) return [];
    return [{ phase, durationMs: duration === "open" ? null : Number(duration) }];
  });
  const verdict = payloadRefValue(refs, "spend:verdict:");
  const tolerance = payloadRefValue(refs, "spend:tolerance:");
  const basis = payloadRefValue(refs, "spend:basis:");
  const reconciliation =
    verdict === undefined || tolerance === undefined || basis === undefined
      ? undefined
      : { verdict, tolerance: Number(tolerance), basis };
  return {
    state: "present",
    tokensByClass,
    roles,
    models,
    timing,
    ...(reconciliation === undefined ? {} : { reconciliation }),
  };
};

const emptyReport = (level: RetroLevelName): RetroReportData => ({
  level,
  findings: [],
  followThrough: [],
  evidenceRefs: [],
});

/**
 * Fold the recorded registry actions into the delivered `followThrough[]`
 * entries (DEC-10): the verdict is the artifact oracle's, an action without an
 * artifact is `unknown`, and every entry carries registry provenance.
 */
const registryFollowThroughOf = (
  level: RetroLevelName,
  readFollowThrough: RetroReportDeps["readFollowThrough"],
  verifyArtifact: ((ref: string) => boolean) | undefined,
): readonly RetroFollowThroughEntry[] => {
  if (readFollowThrough === undefined) return [];
  return readFollowThrough(level).map((entry) => {
    if (entry.artifactRef === undefined) {
      return { action: entry.action, verdict: "unknown" as const, provenance: "registry" as const };
    }
    return {
      action: entry.action,
      verdict:
        verifyArtifact?.(entry.artifactRef) === true
          ? ("verified" as const)
          : ("unverified" as const),
      artifactRef: entry.artifactRef,
      provenance: "registry" as const,
    };
  });
};

/** Merge the evidence-derived and registry-derived entries, one per action. */
const mergeFollowThrough = (
  evidence: readonly RetroFollowThroughEntry[],
  registry: readonly RetroFollowThroughEntry[],
): readonly RetroFollowThroughEntry[] => {
  const byAction = new Map<string, RetroFollowThroughEntry>();
  for (const entry of evidence) if (!byAction.has(entry.action)) byAction.set(entry.action, entry);
  for (const entry of registry) byAction.set(entry.action, entry);
  return [...byAction.values()].sort((left, right) =>
    left.action < right.action ? -1 : left.action > right.action ? 1 : 0,
  );
};

/** Fold verified evidence and registry runs into the four-key report data. */
export const reportRetro = (deps: RetroReportDeps): RetroCommandOutcome => {
  const levelValidation = validateReportLevel(deps.level);
  if (!levelValidation.ok) return { ok: false, error: levelValidation.error };
  if (deps.level === "window") return windowHeldLandingsReport(deps);
  const sidecar = deps.sidecar.read();
  if (!sidecar.ok) return { ok: false, error: sidecar.error };
  if (sidecar.value.malformed.length > 0) {
    const first = sidecar.value.malformed[0];
    return {
      ok: false,
      error: {
        kind: "retro",
        code: "retro.evidence.malformed-entry",
        consequence: "not_landed",
        location: {
          ...(first === undefined ? {} : { position: first.position }),
          entriesProcessed: sidecar.value.chain.records,
          entriesPreserved: sidecar.value.records.length,
          ...(first === undefined ? {} : { firstFlaggedPosition: first.position }),
        },
        summary: "an evidence entry is malformed; valid entries were preserved",
      },
      partial: `preserved evidence records: ${sidecar.value.records.map((record) => record.traceId).join(", ")}`,
    };
  }
  if (!sidecar.value.chain.verified) {
    const first = sidecar.value.chain.breaks[0];
    return {
      ok: false,
      error: {
        kind: "retro",
        code: "retro.evidence.tamper-flagged",
        consequence: "not_landed",
        location: first === undefined ? {} : { position: first.position, traceId: first.traceId },
        summary: "the evidence sidecar chain failed verification",
      },
      partial: `preserved evidence records: ${sidecar.value.records.map((record) => record.traceId).join(", ")}`,
    };
  }

  const registry = deps.registry.read();
  if (!registry.ok) return { ok: false, error: registry.error };
  if (registry.value.malformed.length > 0) {
    const first = registry.value.malformed[0];
    return {
      ok: false,
      error: {
        kind: "retro",
        code: "retro.evidence.malformed-entry",
        consequence: "not_landed",
        location: {
          ...(first === undefined ? {} : { position: first.position }),
          entriesProcessed: registry.value.artifacts.length + registry.value.malformed.length,
          entriesPreserved: registry.value.artifacts.length,
          ...(first === undefined ? {} : { firstFlaggedPosition: first.position }),
        },
        summary: "a retro registry entry is malformed; valid entries were preserved",
      },
    };
  }
  const runs = deps.registry.runs(registry.value).filter((run) => run.level === deps.level);
  const run = runs[runs.length - 1];
  const registryEntries = registryFollowThroughOf(
    deps.level,
    deps.readFollowThrough,
    deps.verifyArtifact,
  );
  if (run === undefined) {
    if (registryEntries.length === 0) return { ok: true, data: emptyReport(deps.level) };
    return {
      ok: true,
      data: {
        level: deps.level,
        findings: [],
        followThrough: mergeFollowThrough([], registryEntries),
        evidenceRefs: [],
      },
    };
  }

  const selected = recordsForRun(sidecar.value.records, run.runId);
  const findings = findingsOf(selected);
  const known = new Set(sidecar.value.records.map((record) => record.traceId));
  // C-03 is live on the production fold: every folded finding's evidence refs
  // must resolve to a known trace id; consumer-declared refs are checked too.
  const referenced = new Set<string>();
  for (const ref of deps.extraReferencedTraceIds ?? []) referenced.add(ref);
  for (const finding of findings) for (const ref of finding.evidenceRefs) referenced.add(ref);
  const dangling = [...referenced].filter((ref) => !known.has(ref));
  const withDangling =
    dangling.length === 0
      ? findings
      : [
          ...findings,
          ...dangling.map((ref) => ({
            kind: "truth-check" as const,
            text: `dangling evidence ref ${ref}`,
            evidenceRefs: [],
          })),
        ];
  const sortedFindings = [...withDangling].sort((left, right) =>
    left.kind === right.kind
      ? left.text < right.text
        ? -1
        : left.text > right.text
          ? 1
          : 0
      : left.kind < right.kind
        ? -1
        : 1,
  );
  const followThrough = mergeFollowThrough(
    followThroughOf(selected, deps.verifyArtifact),
    registryEntries,
  );
  const evidenceRefs = selected.map((record) => record.traceId);
  const spend = spendCitationOf(selected);
  const context = changeContextReportOf(selected, run.scope, deps.readContextBundlePaths);
  const data: RetroReportData = {
    level: deps.level,
    findings: sortedFindings,
    followThrough,
    evidenceRefs,
    ...(spend === undefined ? {} : { spend }),
    ...(context === undefined ? {} : { context }),
  };
  return { ok: true, data };
};

/** One export outcome: the bundle, or a classified refusal before any write. */
export type RetroExportOutcome =
  | { readonly ok: true; readonly bundle: RetroExportBundle; readonly content: string }
  | { readonly ok: false; readonly error: RetroFailure };

/** The bounded deterministic export engine surface (library only). */
export const exportRetroEvidence = (deps: RetroExportDeps): RetroExportOutcome => {
  if (typeof deps.destination !== "string" || deps.destination.length === 0) {
    return { ok: false, error: inputFailure("an explicit export destination is required").error };
  }
  if (!Number.isInteger(deps.limit) || deps.limit < 1 || deps.limit > RETRO_EXPORT_MAX_LIMIT) {
    return {
      ok: false,
      error: inputFailure(
        `export limit must be an integer between 1 and ${String(RETRO_EXPORT_MAX_LIMIT)}`,
      ).error,
    };
  }
  const read = deps.sidecar.read();
  if (!read.ok) return { ok: false, error: read.error };
  if (read.value.malformed.length > 0) {
    const first = read.value.malformed[0];
    return {
      ok: false,
      error: {
        kind: "retro",
        code: "retro.evidence.malformed-entry",
        consequence: "not_landed",
        location: {
          ...(first === undefined ? {} : { position: first.position }),
          entriesProcessed: read.value.chain.records,
          entriesPreserved: read.value.records.length,
        },
        summary: "an evidence entry is malformed; valid entries were preserved",
      },
    };
  }
  if (!read.value.chain.verified) {
    const first = read.value.chain.breaks[0];
    return {
      ok: false,
      error: {
        kind: "retro",
        code: "retro.evidence.tamper-flagged",
        consequence: "not_landed",
        location: first === undefined ? {} : { position: first.position, traceId: first.traceId },
        summary: "the evidence sidecar chain failed verification",
      },
    };
  }
  const truncated = read.value.records.length > deps.limit;
  const records = read.value.records.slice(0, deps.limit);
  const bundle: RetroExportBundle = {
    schemaId: RETRO_EXPORT_SCHEMA,
    level: deps.level,
    limit: deps.limit,
    truncated,
    chain: read.value.chain,
    records,
  };
  const serialized = JSON.stringify(bundle);
  const content = deps.redact === undefined ? serialized : deps.redact(serialized);
  try {
    deps.write(deps.destination, content);
  } catch {
    return {
      ok: false,
      error: {
        kind: "state",
        code: "state.write.failed",
        consequence: "not_landed",
        location: { path: deps.destination },
      },
    };
  }
  return { ok: true, bundle, content };
};

/** Structural refusal for a write attempted outside the collector seam. */
export const attemptOutOfSeamEvidenceWrite = (): {
  readonly ok: false;
  readonly error: RetroFailure;
} => ({
  ok: false,
  error: {
    kind: "retro",
    code: "retro.evidence.denied",
    consequence: "not_landed",
    summary:
      "evidence writes are collector-owned; a write outside the collector seam is refused (write-path ownership, claimed identity marking — not authentication)",
  },
});

/** Record a memory-audit run through the collector seam as evidence (F-9). */
export const recordMemoryAuditRun = (
  deps: {
    readonly sidecar: RetroSidecarPort;
    readonly newTraceId: () => string;
    readonly newFenceToken: () => string;
    readonly clock: { readonly nowMs: () => number };
    readonly level: RetroLevelName;
  },
  input: {
    readonly triggerIdentity: string;
    readonly windowStart: number;
    readonly windowEnd: number;
    readonly outcomeRefs: readonly string[];
    readonly identity?: RetroClaimedIdentity;
    readonly runId?: string;
  },
): RetroResult<readonly RetroEvidenceRecord[]> => {
  const collectedAt = deps.clock.nowMs();
  const drafts: RetroEvidenceDraft[] = input.outcomeRefs.map((outcomeRef) => ({
    traceId: deps.newTraceId(),
    level: deps.level,
    source: "memory-audit",
    windowStart: input.windowStart,
    windowEnd: input.windowEnd,
    collectedAt,
    ...(input.identity === undefined ? {} : { collectorIdentity: input.identity }),
    payloadRefs: [
      ...(input.runId === undefined ? [] : [`run:${input.runId}`]),
      `trigger:${input.triggerIdentity}`,
      `outcome:${outcomeRef}`,
    ],
    payloadSchemaId: RETRO_PAYLOAD_SCHEMAS.memoryAudit,
  }));
  return deps.sidecar.appendBatch(drafts, { fenceToken: deps.newFenceToken() });
};

/** The declared target ordering constant (asserted by contract tests). */
export const RETRO_TARGET_SELECTION_ORDER = RETRO_TARGET_ORDER;

/** The report schema identity re-exported for engine consumers. */
export const RETRO_ENGINE_REPORT_SCHEMA = RETRO_REPORT_SCHEMA;

/** The default level re-exported for engine consumers. */
export const RETRO_ENGINE_DEFAULT_LEVEL = RETRO_DEFAULT_LEVEL;

/** The chain anchor re-exported for engine consumers. */
export const RETRO_ENGINE_CHAIN_ANCHOR = RETRO_CHAIN_ANCHOR;

/** The evidence schema re-exported for engine consumers. */
export const RETRO_ENGINE_EVIDENCE_SCHEMA = RETRO_EVIDENCE_PAYLOAD_SCHEMA;

/** The declared truth checks re-exported for engine consumers. */
export const RETRO_ENGINE_TRUTH_CHECKS = RETRO_TRUTH_CHECKS;
