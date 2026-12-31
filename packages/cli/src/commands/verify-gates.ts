/**
 * `verify gates` handler (GH-178 F-1..F-10).
 *
 * The handler orchestrates already-injected reads, feeds one frozen fact bundle
 * to the pure evaluator, and returns data or one classified error. It never
 * writes a stream or chooses an exit code; grammar validation happens before any
 * call. `verify change` remains on its own untouched handler path.
 */

import type { MergeEffectiveGateSet } from "@delivery-os/core";
import {
  buildQualityGatesDiagnostics,
  buildResourceSpanRecord,
  capsuleDisclosureOf,
  capsuleGateEventKey,
  classifyVerifyDocument,
  deriveSystemicBaseFailureEntry,
  EvaluateVerifyChange,
  evaluateCrossRepositoryGates,
  evaluateDeclaredBattery,
  evaluateHeadCi,
  evaluateQualityGateEvidence,
  evaluateQualityGatesAdmission,
  evaluateSystemicBaseFailureAdmission,
  formatGateBatteryWaitLine,
  gateBatteryWaitSeconds,
  isFullHexSha,
  LANE_DEFAULTS,
  normalizeSystemicFailureChecks,
  ownerAttentionLabels,
  parseObligationCounts,
  qualityGatesDiagnosticTail,
  renderSuiteMapCauseLine,
  renderVerifyGatesFailureSummary,
  renderVerifyGatesNarrowedFailureSummary,
  resolveOpenPr,
  resolveVerifySuiteBreadth,
  suiteBreadthCitationOf,
  systemicBaseFailureRefusalDetail,
  type VerifyGatesCheckRunPage,
  type VerifyGatesDetail,
  type VerifyGatesFacts,
  type VerifyGatesMemberReads,
  type VerifyGatesOpenPrPage,
  type VerifyGatesReadResult,
  type VerifyGatesRepositoryFacts,
  type VerifyGatesWorkflowFacts,
  type VerifyGatesWorkItem,
  type VerifySuiteBreadthCitation,
  type VerifySuiteBreadthEvaluation,
  validateGateBatteryLimit,
  verifyGatesUnknownIdentity,
} from "@delivery-os/core";
import {
  CAPSULE_MAX_EVENT_PAYLOAD_BYTES,
  type CapsuleDisclosure,
  type CapsuleProducerPort,
  type CrossRepositoryVerifyGatesReport,
  GATE_BATTERY_POLL_INTERVAL_MS,
  GATE_BATTERY_RUN_SCHEMA_ID,
  type GateBatteryProcessTreeIdentity,
  type GateBatteryRunId,
  type GateBatteryRunLedgerPort,
  type GateBatteryRunRecord,
  type GateBatteryRunTerminalOutcome,
  type GateBatterySlotAcquisition,
  type GateBatterySlotLease,
  type GateBatterySlotPort,
  MERGE_GATE_VERIFICATION_SCHEMA,
  type MemberLandingObservation,
  type MergeGateVerificationRecord,
  type PhaseTransitionRecord,
  type PlanMemberDeclaration,
  type PmNotesParseFailure,
  QUALITY_GATES_BOUND_CONFIG_KEY,
  QUALITY_GATES_DIAGNOSTIC_FIELD_MAX_CHARS,
  QUALITY_GATES_GATE_SET,
  QUALITY_GATES_TIMEOUT_MS,
  type QualityGatesDiagnostics,
  type ResourceSpanRecord,
  type ReviewObservation,
  type StateFailure,
  type SystemicBaseClassificationPort,
  type SystemicBaseFailureDecision,
  type SystemicBaseFailureEntry,
  type SystemicBaseFailureEvidenceObservation,
  type SystemicBaseFailureLookup,
  type SystemicCandidateConfirmation,
  VERIFY_GATES_CI_RUN_LIMIT,
  VERIFY_GATES_MAX_MEMBERS,
  VERIFY_GATES_MAX_NAME_CHARS,
  VERIFY_GATES_OPEN_PR_LIMIT,
  VERIFY_GATES_SCHEMA_VERSION,
  type VerifyGatesAdmissionEvaluation,
  type VerifyGatesAdmissionFacts,
  type VerifyGatesAdmissionFinding,
  type VerifyGatesQualityEvidenceEvaluation,
  type VerifyGatesQualityObligationEvidence,
  type VerifySuiteMap,
  type VerifySuiteMapRead,
  type WorkflowShape,
} from "@delivery-os/core/contracts";
import type { CommandHandler } from "../index.js";

/** A pm-notes target read at the edge: values, absence, or a safe parse failure. */
export type VerifyGatesPmNotesRead =
  | { readonly ok: true; readonly file: string; readonly text: string; readonly value: unknown }
  | { readonly ok: false; readonly reason: "missing" }
  | {
      readonly ok: false;
      readonly reason: "malformed";
      readonly file: string;
      readonly parseFailure: PmNotesParseFailure;
    };

/** A presence-tolerant verified registry read: evidence, or a state failure. */
export type VerifyGatesRegistryRead =
  | {
      readonly ok: true;
      readonly present: boolean;
      readonly verifiedEmpty: boolean;
      readonly transitions: readonly PhaseTransitionRecord[];
      readonly recordCount: number;
    }
  | { readonly ok: false; readonly error: StateFailure };

/** One member's injected reads, bounded to the delivered provider shapes. */
export type VerifyGatesMemberReadsInput = VerifyGatesMemberReads;

/**
 * The additive cross-repository composition seam (GH-310 F-3, F-6, DEC-17,
 * DEC-19). Absent, the delivered single-target handler runs unchanged and the
 * member-less bytes stay identical. Present, the handler performs exactly one
 * bounded read per declared member (one open-PR page, one detail read, one
 * check-run page inside the supplied read), with no retry and no pagination,
 * and landing/review truth arrive only as injected observations.
 */
export type VerifyGatesMemberRuntime = {
  /** The declared member set for the change (one bounded local plan read). */
  readonly readMembers: (changeRef: string) => readonly PlanMemberDeclaration[] | undefined;
  /** One bounded read bundle per declared member. */
  readonly readMemberReads: (
    member: PlanMemberDeclaration,
  ) => Promise<VerifyGatesMemberReadsInput> | VerifyGatesMemberReadsInput;
  /** The injected landing observations, one per declared member (DM-10). */
  readonly readLandingObservations?: (changeRef: string) => readonly MemberLandingObservation[];
  /** The injected review observations (DEC-17). */
  readonly readReviewObservations?: (changeRef: string) => readonly ReviewObservation[];
};

/** One finished declared aggregate step and its verdict (GH-614 API-2). */
export type VerifyGatesFinishedStep = {
  readonly step: string;
  readonly verdict: "pass" | "fail";
};

/**
 * GH-667: deterministic vocabulary between declared local suite identifiers
 * and failing aggregate steps. Suite identifiers are lower-case hyphenated
 * tokens; a step matches a suite when the suite id (or a singular variant for
 * tests/boundaries) appears as a bounded token.
 */
const systemicSuiteIdVariants = (suiteId: string): readonly string[] => {
  const lower = suiteId.toLowerCase();
  const variants = new Set<string>([lower]);
  if (lower.endsWith("ies") && lower.length > 3) {
    variants.add(`${lower.slice(0, -3)}y`);
  }
  if (lower.endsWith("s") && !lower.endsWith("ss") && lower.length > 1) {
    variants.add(lower.slice(0, -1));
  }
  return [...variants];
};

const systemicPatternChar = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");

const systemicTextHasBoundedToken = (textLower: string, token: string): boolean =>
  new RegExp(`(?:^|[^a-z0-9])${systemicPatternChar(token)}(?:$|[^a-z0-9])`, "u").test(textLower);

/** Map one declared local aggregate step string to the local suites it names. */
const localSuitesForSystemicStep = (text: string, localSuites: readonly string[]): string[] => {
  const lower = text.toLowerCase();
  if (lower.trim().length === 0) return [];
  const matched: string[] = [];
  for (const suite of localSuites) {
    if (
      systemicSuiteIdVariants(suite).some((variant) => systemicTextHasBoundedToken(lower, variant))
    ) {
      matched.push(suite);
    }
  }
  return [...new Set(matched)].sort();
};

/**
 * Derive the bounded local failure-identity checks from actual failing finished
 * steps when present, otherwise from the literal declared aggregate command,
 * otherwise from the declared local suite set.
 */
const deriveLocalSystemicFailureChecks = (input: {
  readonly failingSteps: readonly string[];
  readonly declaredCommand?: string;
  readonly localSuites: readonly string[];
}): string[] | undefined => {
  const { failingSteps, declaredCommand, localSuites } = input;
  if (failingSteps.length > 0) {
    const collected = new Set<string>();
    for (const step of failingSteps) {
      const mapped = localSuitesForSystemicStep(step, localSuites);
      if (mapped.length > 0) {
        for (const suite of mapped) collected.add(suite);
      } else {
        const raw = step.trim();
        if (raw.length > 0) collected.add(raw);
      }
    }
    if (collected.size > 0) return normalizeSystemicFailureChecks([...collected]);
  }
  if (declaredCommand !== undefined && declaredCommand.trim().length > 0) {
    const mapped = localSuitesForSystemicStep(declaredCommand, localSuites);
    if (mapped.length > 0) return normalizeSystemicFailureChecks(mapped);
  }
  return normalizeSystemicFailureChecks(localSuites);
};

/** The resolved aggregate quality command the lifecycle recorder runs once. */
export type VerifyGatesAggregateCommand =
  | {
      readonly ok: true;
      readonly file: string;
      readonly args: readonly string[];
      readonly cwd: string;
      /** The declared ordered `scripts.check` steps when derivable (GH-614). */
      readonly steps?: readonly string[];
      /** The literal declared `scripts.check` command for failure-identity mapping. */
      readonly declaredCommand?: string;
    }
  | { readonly ok: false; readonly code: string; readonly detail?: string };

/** One bounded aggregate quality run, as the recorder consumes it. */
export type VerifyGatesAggregateRun = {
  readonly stdout: string;
  readonly stderr: string;
  readonly status: number;
  readonly timedOut: boolean;
  /** Finished declared steps in execution order (GH-614 API-2). */
  readonly finishedSteps?: readonly VerifyGatesFinishedStep[];
};

/** The resolved quality-gates bound or its classified refusal (GH-614 API-2). */
export type VerifyGatesBoundRead =
  | {
      readonly ok: true;
      readonly boundMs: number;
      readonly origin: "configured" | "adaptive" | "default";
    }
  | {
      readonly ok: false;
      readonly code: string;
      readonly detail?: string;
      readonly field?: string;
    };

/** The largest timeout a Node/Bun timer can represent without overflowing (2^31 - 1). */
const QUALITY_GATES_MAX_TIMER_MS = 2_147_483_647;

/** One completed quality-gates run record supplied to the host-local store. */
export type VerifyGatesQualityRunRecord = {
  readonly changeRef: string;
  readonly elapsedMs: number;
  readonly timedOut: boolean;
  readonly verdict: "pass" | "fail";
};

/**
 * The lifecycle quality-gates recorder's injected seam (GH-517 API-2, DEC-09).
 *
 * It resolves the repository's declared aggregate command, runs it once through
 * the delivered bounded spawn, and supplies the declared local suite set and the
 * recorded head. It reads no contract command-policy allowlist, no pm-notes
 * ledger and no CI.
 */
export type VerifyGatesQualityRuntime = {
  readonly readAggregateCommand: () => VerifyGatesAggregateCommand;
  readonly runAggregate: (
    command: {
      readonly file: string;
      readonly args: readonly string[];
      readonly cwd: string;
      readonly steps?: readonly string[];
    },
    options: {
      readonly timeoutMs: number;
      readonly changeRef?: string;
      readonly runId?: string;
      /** The foreground child's owned execution-tree identity, once observed. */
      readonly onOwnedTree?: (tree: GateBatteryProcessTreeIdentity) => void;
    },
  ) => Promise<VerifyGatesAggregateRun>;
  /**
   * The resolved aggregate bound (GH-614 API-2). Absent keeps the delivered
   * 3_600_000 ms floor with origin default.
   */
  readonly readBound?: () => VerifyGatesBoundRead;
  /**
   * The non-gating host-local run-record append point (GH-614 DEC-02). A throw
   * never changes the gate verdict.
   */
  readonly recordRun?: (record: VerifyGatesQualityRunRecord) => void;
  /**
   * The diagnostics redactor (GH-656 DEC-05). Runs before any field
   * truncation, byte tailing, checkpoint write or emitted tail.
   */
  readonly redactDiagnostics?: (text: string) => string;
  /**
   * The non-gating host-local diagnostics checkpoint write point (GH-656
   * DEC-02). A throw never changes the gate verdict, exit code or report.
   */
  readonly recordDiagnostics?: (diagnostics: QualityGatesDiagnostics) => void;
  readonly readLocalSuites: () => readonly string[];
  readonly readHeadSha: () => Promise<string | undefined>;
  /** The non-gating `gate.outcome` append point; absent appends no event. */
  readonly capsule?: CapsuleProducerPort;
  /**
   * The recorded required-obligation proof readings for the change (GH-438
   * PH-06, #93). Absent keeps the delivered aggregate-only recorder; present
   * forces the execution-evidence rule over the aggregate counts and every
   * required obligation's candidate proof.
   */
  readonly readExecutionEvidence?: (
    changeRef: string,
  ) =>
    | Promise<readonly VerifyGatesQualityObligationEvidence[]>
    | readonly VerifyGatesQualityObligationEvidence[];
  /**
   * The prerequisite admission facts reader (GH-657 DEC-02/DEC-03). Absent
   * keeps the delivered recorder order; present evaluates admission before the
   * per-lane marker and slot and revalidates after the slot wait and before
   * recording green.
   */
  readonly readAdmission?: (
    changeRef: string,
  ) => Promise<VerifyGatesAdmissionFacts> | VerifyGatesAdmissionFacts;
  /**
   * The systemic base-failure pre-slot classification seam (GH-667 DEC-04).
   * Absent keeps the delivered handler behavior; present evaluates one lookup
   * and optional confirmation after the delivered admission precheck and
   * before the marker and slot acquisition.
   */
  readonly systemicBaseClassification?: SystemicBaseClassificationPort;
  /** The resolved lifecycle recorder limit; absent keeps the default limit. */
  readonly maxConcurrentGateBatteries?: number;
  /** The numbered slot port; absent keeps the uncoordinated recorder path. */
  readonly gateBatterySlots?: GateBatterySlotPort;
  /** The host-local run ledger; absent keeps the delivered recorder path. */
  readonly gateBatteryRunLedger?: GateBatteryRunLedgerPort;
  /** Allocates one durable run ID for an admitted attempt; absent uses a random UUID. */
  readonly newRunId?: () => string;
  /** The one waiting-line sink; absent emits no visible line. */
  readonly writeWaitLine?: (line: string) => void;
  /** The injected clock in epoch milliseconds for the wait measurement. */
  readonly nowMs?: () => number;
  /** The injected wait between slot acquisition attempts. */
  readonly sleep?: (ms: number) => Promise<void>;
};

/** One lane's refused in-flight gate-battery marker admission (GH-597). */
export type VerifyGatesBatteryGuardRefusal =
  | {
      readonly ok: false;
      readonly condition: "held";
      readonly lane: string;
      readonly markerPath: string;
      readonly mode: "merge" | "quality-gates";
      readonly startedAtMs: number;
      readonly ageMs: number;
      readonly overStale: boolean;
    }
  | {
      readonly ok: false;
      readonly condition: "io" | "corrupt";
      readonly lane: string;
      readonly markerPath: string;
      readonly detail: string;
    };

/** The admission outcome of the per-lane in-flight gate-battery marker (GH-597). */
export type VerifyGatesBatteryGuardAcquisition =
  | { readonly ok: true; readonly release: () => void }
  | VerifyGatesBatteryGuardRefusal;

/** The optional per-lane in-flight gate-battery admission/release seam (GH-597). */
export type VerifyGatesBatteryGuard = {
  readonly acquire: (input: {
    readonly lane: string;
    readonly mode: "merge" | "quality-gates";
  }) => VerifyGatesBatteryGuardAcquisition;
};

/** The input of one recorder-open gate or step span. */
export type VerifyGatesResourceSpanBeginInput = {
  readonly kind: "gate" | "gate-step";
  readonly changeRef: string;
  readonly gateId: string;
  readonly headSha?: string;
  readonly tier?: string;
  readonly parentSpanId?: string;
  readonly stepId?: string;
  readonly startedAtMs?: number;
};

/** One open span handle; finish records the observed end or an unclosed span. */
export type VerifyGatesResourceSpanHandle = {
  readonly spanId?: string;
  readonly finish: (
    endedAtMs?: number | null,
    meta?: { readonly headSha?: string; readonly tier?: string },
  ) => void;
};

/** The optional non-gating gate/step resource span recorder seam (GH-593). */
export type VerifyGatesResourceSpanRecorder = {
  readonly record: (span: ResourceSpanRecord) => unknown;
  readonly nowMs?: () => number;
  readonly newSpanId?: (input: {
    readonly kind: "gate" | "gate-step";
    readonly changeRef: string;
    readonly gateId: string;
    readonly stepId?: string;
  }) => string;
  /** Optional active-span begin; absent keeps the retroactive record path. */
  readonly begin?: (
    input: VerifyGatesResourceSpanBeginInput,
  ) => VerifyGatesResourceSpanHandle | undefined;
};

/** Every gates read, injected; all I/O and provider access stays at the edge. */
export type VerifyGatesCommandRuntime = {
  readonly readLifecycle: (changeRef: string) => {
    readonly document: VerifyGatesPmNotesRead;
    readonly registry: VerifyGatesRegistryRead;
  };
  readonly readRepository: () => VerifyGatesRepositoryFacts;
  readonly readWorkflow: () => VerifyGatesWorkflowFacts;
  readonly readOpenPullRequests: (
    limit: number,
  ) => Promise<VerifyGatesReadResult<VerifyGatesOpenPrPage>>;
  readonly readDeliveryRequestDetail: (
    pullNumber: string,
  ) => Promise<VerifyGatesReadResult<VerifyGatesDetail>>;
  readonly readCheckRuns: (
    sha: string,
    limit: number,
  ) => Promise<VerifyGatesReadResult<VerifyGatesCheckRunPage>>;
  readonly readWorkItem: (changeRef: string) => Promise<VerifyGatesReadResult<VerifyGatesWorkItem>>;
  /**
   * The contract shape of the change, when the composition can read it (AC-16).
   * It decides the lifecycle required phase set only when the pm-notes declares
   * no variant; absent keeps the delivered `full` fallback.
   */
  readonly readShape?: (changeRef: string) => WorkflowShape | undefined;
  /**
   * The bounded substituted-seat report entries read from lane switch records
   * with the injected clock (GH-421 AC-11); absent adds no name list.
   */
  readonly readSubstitutedSeats?: (
    changeRef: string,
  ) => NonNullable<VerifyGatesFacts["substitutedSeats"]>;
  /** R45: the injected clock and the `lane.ci-wait` bound for the head mode. */
  readonly sleep?: (ms: number) => Promise<void>;
  readonly ciWaitMs?: () => number;
  /** The additive cross-repository seam; absent keeps the delivered path. */
  readonly members?: VerifyGatesMemberRuntime;
  /**
   * The one bounded configuration-document read (GH-300 DM-9): absent means
   * undeclared. It performs no I/O of its own; the composition memoizes the
   * single resolution attempt and serves this seam.
   */
  readonly readSuiteMap?: () => VerifySuiteMapRead;
  /** The resolved declared gate set (or a classified configuration failure). */
  readonly readGateSet: () =>
    | { readonly ok: true; readonly value: MergeEffectiveGateSet }
    | { readonly ok: false; readonly code: string; readonly detail?: string };
  /** Append exactly one fenced verification record (EVT-1). */
  readonly appendVerification: (
    record: MergeGateVerificationRecord,
  ) => { readonly ok: true } | { readonly ok: false; readonly code: string };
  /** The injected clock in epoch milliseconds (EVT-1 verification time). */
  readonly nowMs: () => number;
  /** The non-gating capsule append point (GH-240 F-2, DEC-2). */
  readonly capsule?: CapsuleProducerPort;
  /** The lifecycle quality-gates recorder seam; absent means not composed. */
  readonly qualityGates?: VerifyGatesQualityRuntime;
  /**
   * The optional per-lane in-flight gate-battery admission seam (GH-597).
   * Absent means no guard keeps every existing runtime literal valid.
   */
  readonly batteryGuard?: VerifyGatesBatteryGuard;
  /**
   * The non-gating post-evaluation held-landing hook (GH-568): invoked once
   * after the battery verification record is appended, on every outcome. A
   * hook failure never changes the verify-gates outcome.
   */
  readonly afterBatteryEvaluation?: (input: {
    readonly changeRef: string;
    readonly headSha: string;
    readonly overall: string;
  }) => Promise<readonly string[] | void> | readonly string[] | void;
  /** Optional non-gating gate/step resource span recorder (GH-593). */
  readonly resourceRecorder?: VerifyGatesResourceSpanRecorder;
};

const SHARED_GATE_REASON = "shared: see first gate";

const utf8JsonBytes = (value: unknown): number =>
  new TextEncoder().encode(JSON.stringify(value)).length;

/** Clamp finished step labels to the declared name bound and normalize verdicts. */
const boundedFinishedSteps = (
  steps: readonly VerifyGatesFinishedStep[] | undefined,
): readonly VerifyGatesFinishedStep[] =>
  (steps ?? []).map((entry) => ({
    step:
      entry.step.length > VERIFY_GATES_MAX_NAME_CHARS
        ? entry.step.slice(0, VERIFY_GATES_MAX_NAME_CHARS)
        : entry.step,
    verdict: entry.verdict === "pass" ? "pass" : "fail",
  }));

/**
 * Bound a `gate.outcome` payload under the capsule event cap while keeping
 * `gateSet`, `headSha`, one entry per gate with its id and verdict, and
 * `elapsedMs`. When repeating the same detailed reason per gate would breach
 * the cap, the first gate carries the detailed reason and the remaining gates
 * share a marker; when even one copy is too large, the first reason is
 * truncated, then the remaining reasons are spent. If the finished step entries
 * still breach the cap, steps are dropped from the end to the longest prefix
 * that fits. A payload already within the cap is returned unchanged.
 */
const boundedGatePayload = (input: {
  readonly gateSet: string;
  readonly headSha: string;
  readonly gates: readonly {
    readonly id: string;
    readonly verdict: string;
    readonly reason: string;
  }[];
  readonly elapsedMs?: number;
  readonly steps?: readonly VerifyGatesFinishedStep[];
  readonly waitSeconds?: number;
}): {
  readonly gateSet: string;
  readonly headSha: string;
  readonly gates: readonly Readonly<Record<string, unknown>>[];
  readonly elapsedMs?: number;
  readonly steps?: readonly VerifyGatesFinishedStep[];
  readonly waitSeconds?: number;
} => {
  const gateList = input.gates;
  const normalizedSteps = input.steps === undefined ? undefined : boundedFinishedSteps(input.steps);
  const payloadOf = (
    reasons: readonly string[],
    steps: readonly VerifyGatesFinishedStep[] | undefined = normalizedSteps,
  ): {
    readonly gateSet: string;
    readonly headSha: string;
    readonly gates: readonly Readonly<Record<string, unknown>>[];
    readonly elapsedMs?: number;
    readonly steps?: readonly VerifyGatesFinishedStep[];
    readonly waitSeconds?: number;
  } => ({
    gateSet: input.gateSet,
    headSha: input.headSha,
    gates: gateList.map((gate, index) => ({
      gateId: gate.id,
      verdict: gate.verdict,
      reason: reasons[index] ?? "",
    })),
    ...(input.elapsedMs === undefined ? {} : { elapsedMs: input.elapsedMs }),
    ...(normalizedSteps === undefined || steps === undefined ? {} : { steps }),
    ...(input.waitSeconds === undefined ? {} : { waitSeconds: input.waitSeconds }),
  });
  const fits = (payload: ReturnType<typeof payloadOf>): boolean =>
    utf8JsonBytes(payload) <= CAPSULE_MAX_EVENT_PAYLOAD_BYTES;
  const full = payloadOf(gateList.map((gate) => gate.reason));
  if (fits(full)) return full;
  const reasonsWithShared = (firstReason: string): readonly string[] =>
    gateList.map((_, index) => (index === 0 ? firstReason : SHARED_GATE_REASON));
  const firstReason = gateList[0]?.reason ?? "";
  const shared = payloadOf(reasonsWithShared(firstReason));
  if (fits(shared)) return shared;
  const emptyReasons = gateList.map(() => "");
  const noFirstReason = payloadOf(reasonsWithShared(""));
  if (fits(noFirstReason)) {
    let low = 0;
    let high = firstReason.length - 1;
    let best = noFirstReason;
    while (low <= high) {
      const mid = Math.floor((low + high) / 2);
      const candidate = payloadOf(reasonsWithShared(firstReason.slice(0, mid)));
      if (fits(candidate)) {
        best = candidate;
        low = mid + 1;
      } else {
        high = mid - 1;
      }
    }
    return best;
  }
  const reasonsSpent = payloadOf(emptyReasons);
  if (fits(reasonsSpent)) return reasonsSpent;
  if (normalizedSteps === undefined || normalizedSteps.length === 0) return reasonsSpent;
  let low = 0;
  let high = normalizedSteps.length - 1;
  let best = payloadOf(emptyReasons, []);
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const candidate = payloadOf(emptyReasons, normalizedSteps.slice(0, mid));
    if (fits(candidate)) {
      best = candidate;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return best;
};

/** Append one `gate.outcome` event; never changes the primary outcome (F-2). */
const appendGateCapsule = (
  capsule: CapsuleProducerPort | undefined,
  input: {
    readonly changeRef: string;
    readonly gateSet: string;
    readonly headSha: string;
    readonly gates: readonly {
      readonly id: string;
      readonly verdict: string;
      readonly reason: string;
    }[];
    readonly elapsedMs?: number;
    readonly steps?: readonly VerifyGatesFinishedStep[];
    /** The recorder's per-verdict key; absent keeps the shared merge-path key. */
    readonly eventKey?: string;
    /** The lifecycle recorder's wait rounded to whole seconds (GH-582). */
    readonly waitSeconds?: number;
  },
): CapsuleDisclosure | undefined => {
  if (capsule === undefined) return undefined;
  const eventKey = input.eventKey ?? capsuleGateEventKey(input.gateSet, input.headSha);
  try {
    return capsuleDisclosureOf(
      capsule.append({
        changeRef: input.changeRef,
        writer: "verify",
        kind: "gate.outcome",
        eventKey,
        payload: boundedGatePayload({
          gateSet: input.gateSet,
          headSha: input.headSha,
          gates: input.gates,
          ...(input.elapsedMs === undefined ? {} : { elapsedMs: input.elapsedMs }),
          ...(input.steps === undefined ? {} : { steps: input.steps }),
          ...(input.waitSeconds === undefined ? {} : { waitSeconds: input.waitSeconds }),
        }),
      }),
      eventKey,
    );
  } catch {
    return {
      appended: false,
      eventKey,
      code: "capsule.append-failed",
      detail: "the capsule append threw",
    };
  }
};

const safeResourceSpanNow = (clock: () => number): number | undefined => {
  try {
    const now = clock();
    return Number.isFinite(now) ? now : undefined;
  } catch {
    return undefined;
  }
};

const safeResourceSpanId = (
  recorder: VerifyGatesResourceSpanRecorder,
  input: {
    readonly kind: "gate" | "gate-step";
    readonly changeRef: string;
    readonly gateId: string;
    readonly stepId?: string;
  },
): string => {
  const fallback = `${input.changeRef}:${input.kind}:${input.gateId}${input.stepId === undefined ? "" : `:${input.stepId}`}`;
  try {
    const generated = recorder.newSpanId?.(input);
    return typeof generated === "string" && generated.length > 0 ? generated : fallback;
  } catch {
    return fallback;
  }
};

const safeAppendResourceSpan = (
  recorder: VerifyGatesResourceSpanRecorder,
  span: ResourceSpanRecord,
): void => {
  try {
    recorder.record(span);
  } catch {
    // Resource observation is non-gating and never changes a gate outcome.
  }
};

const safeBeginResourceSpan = (
  recorder: VerifyGatesResourceSpanRecorder,
  input: VerifyGatesResourceSpanBeginInput,
): VerifyGatesResourceSpanHandle | undefined => {
  if (recorder.begin === undefined) return undefined;
  try {
    return recorder.begin(input);
  } catch {
    return undefined;
  }
};

const safeFinishResourceSpan = (
  handle: VerifyGatesResourceSpanHandle,
  endedAtMs: number | undefined,
  meta?: { readonly headSha?: string; readonly tier?: string },
): boolean => {
  try {
    handle.finish(endedAtMs === undefined ? null : endedAtMs, meta);
    return true;
  } catch {
    return false;
  }
};

const recordGateStepSpans = (input: {
  readonly recorder: VerifyGatesResourceSpanRecorder | undefined;
  readonly changeRef: string;
  readonly gateId: string;
  readonly headSha: string;
  readonly tier?: string;
  readonly stepIds: readonly string[];
  readonly startedAtMs: number | undefined;
  readonly endedAtMs: number | undefined;
  /** Set when a begun gate handle already recorded the gate span. */
  readonly skipGate?: boolean;
  /** The begun gate span id used as the children's parent. */
  readonly gateSpanId?: string;
  /**
   * Record zero-length children at this instant when no per-step timings were
   * observed, so retroactive child rows never overlap the gate's samples.
   */
  readonly zeroLengthStepStartMs?: number;
}): void => {
  const recorder = input.recorder;
  if (recorder === undefined) return;
  try {
    const startedAtMs = input.startedAtMs;
    if (startedAtMs === undefined) return;
    const endedAtMs = input.endedAtMs;
    const headSha = input.headSha.length > 0 ? input.headSha : undefined;
    const gateSpanId =
      input.gateSpanId ??
      safeResourceSpanId(recorder, {
        kind: "gate",
        changeRef: input.changeRef,
        gateId: input.gateId,
      });
    if (input.skipGate !== true) {
      const gateSpan = buildResourceSpanRecord({
        spanId: gateSpanId,
        kind: "gate",
        changeRef: input.changeRef,
        gateId: input.gateId,
        ...(headSha === undefined ? {} : { headSha }),
        ...(input.tier === undefined ? {} : { tier: input.tier }),
        startedAtMs,
        ...(endedAtMs === undefined ? {} : { endedAtMs }),
        status: endedAtMs === undefined ? "unclosed" : "closed",
      });
      safeAppendResourceSpan(recorder, gateSpan);
    }
    const zeroLength = input.zeroLengthStepStartMs;
    const childStartedAtMs = zeroLength !== undefined ? zeroLength : startedAtMs;
    const childEndedAtMs = zeroLength !== undefined ? zeroLength : endedAtMs;
    for (const stepId of input.stepIds) {
      if (stepId.trim().length === 0) continue;
      const stepSpan = buildResourceSpanRecord({
        spanId: safeResourceSpanId(recorder, {
          kind: "gate-step",
          changeRef: input.changeRef,
          gateId: input.gateId,
          stepId,
        }),
        kind: "gate-step",
        changeRef: input.changeRef,
        gateId: input.gateId,
        ...(headSha === undefined ? {} : { headSha }),
        ...(input.tier === undefined ? {} : { tier: input.tier }),
        parentSpanId: gateSpanId,
        stepId,
        startedAtMs: childStartedAtMs,
        ...(childEndedAtMs === undefined ? {} : { endedAtMs: childEndedAtMs }),
        status: childEndedAtMs === undefined ? "unclosed" : "closed",
      });
      safeAppendResourceSpan(recorder, stepSpan);
    }
  } catch {
    // Resource observation is non-gating and never changes a gate outcome.
  }
};

type VerifyGatesFailure = {
  readonly ok: false;
  readonly error: Record<string, unknown>;
  readonly warnings?: readonly string[];
};
type VerifyGatesSuccess = {
  readonly ok: true;
  readonly data: Record<string, unknown>;
  readonly warnings?: readonly string[];
};

const GRAMMAR_SUMMARY = "result=failed; variant=unknown; missing=-";

const failure = (
  kind: string,
  code: string,
  summary?: string,
  extra: {
    readonly cause?: string;
    readonly detail?: Readonly<Record<string, unknown>>;
    readonly remediationHint?: string;
  } = {},
): VerifyGatesFailure => ({
  ok: false,
  error: {
    kind,
    code,
    ...(summary === undefined ? {} : { summary }),
    ...(extra.cause === undefined ? {} : { cause: extra.cause }),
    ...(extra.detail === undefined ? {} : { detail: extra.detail }),
    ...(extra.remediationHint === undefined ? {} : { remediationHint: extra.remediationHint }),
  },
});

/** Collapse marker text to one bounded line for the refusal envelope. */
const markerLine = (text: string, max: number): string => {
  const line = text.replace(/\s+/gu, " ").trim();
  return line.length <= max ? line : `${line.slice(0, max - 3)}...`;
};

type AdmissionFactKind = "head" | "paths" | "evidence";

/**
 * Derive the failing admission fact kind from a thrown readAdmission failure
 * (GH-657 PH-04 RFIND-09): head, paths or evidence; a contract read maps to
 * paths, and an untagged failure falls back to evidence.
 */
const admissionFailureFactKindOf = (error: unknown): AdmissionFactKind => {
  if (typeof error === "object" && error !== null) {
    const record = error as Record<string, unknown>;
    for (const key of [
      "factKind",
      "admissionFact",
      "admissionKind",
      "failingFact",
      "fact",
      "kind",
      "code",
    ]) {
      const raw = record[key];
      if (typeof raw !== "string") continue;
      const normalized = raw.trim().toLowerCase();
      if (normalized === "head") return "head";
      if (normalized === "paths" || normalized === "path" || normalized === "contract") {
        return "paths";
      }
      if (normalized === "evidence" || normalized === "proof" || normalized === "proofs") {
        return "evidence";
      }
    }
  }
  return "evidence";
};

/** Build the bounded refusal for a known blocking or unavailable admission fact. */
const admissionRefusal = (
  changeRef: string,
  evaluation: Extract<VerifyGatesAdmissionEvaluation, { readonly verdict: "refuse" }>,
  redact?: (text: string) => string,
): VerifyGatesFailure => {
  const redactText = (text: string): string => (redact === undefined ? text : redact(text));
  const bounded = (text: string, max: number): string => markerLine(redactText(text), max);
  const findings: readonly VerifyGatesAdmissionFinding[] = evaluation.findings.map((finding) => ({
    kind: finding.kind,
    code: bounded(finding.code, QUALITY_GATES_DIAGNOSTIC_FIELD_MAX_CHARS),
    ...(finding.identifier === undefined
      ? {}
      : { identifier: bounded(finding.identifier, QUALITY_GATES_DIAGNOSTIC_FIELD_MAX_CHARS) }),
    ...(finding.status === undefined
      ? {}
      : { status: bounded(finding.status, QUALITY_GATES_DIAGNOSTIC_FIELD_MAX_CHARS) }),
    detail: bounded(finding.detail, QUALITY_GATES_DIAGNOSTIC_FIELD_MAX_CHARS),
    remediation: bounded(finding.remediation, QUALITY_GATES_DIAGNOSTIC_FIELD_MAX_CHARS),
  }));
  const reason = bounded(evaluation.reason, QUALITY_GATES_DIAGNOSTIC_FIELD_MAX_CHARS);
  const next = findings.find((finding) => finding.remediation.length > 0)?.remediation;
  const summary = markerLine(
    redactText(
      `admission refused (${evaluation.code}): ${reason}${next === undefined ? "" : `; next: ${next}`}`,
    ),
    512,
  );
  return {
    ok: false,
    error: {
      kind: "verify",
      code: evaluation.code,
      summary,
      detail: {
        report: {
          changeRef,
          admission: {
            code: evaluation.code,
            reason,
            findings,
            omittedFindings: evaluation.omittedFindings,
          },
        },
      },
    },
  };
};

/**
 * Build the bounded refusal when the admission facts read itself throws.
 * Raw thrown text is included only after the runtime diagnostics redactor
 * scrubs it; without a redactor the finding carries a bounded fact-kind phrase
 * and never the raw thrown text.
 */
const admissionReadFailureRefusal = (
  changeRef: string,
  error: unknown,
  redact?: (text: string) => string,
): VerifyGatesFailure => {
  const failingFact = admissionFailureFactKindOf(error);
  const rawDetail = error instanceof Error ? error.message : "a non-error value was thrown";
  const detailText =
    redact === undefined
      ? `the ${failingFact} admission fact read is unavailable`
      : `admission facts read is unavailable: ${redact(rawDetail)}`;
  const safeDetail = detailText.replace(/\bmissing\b/giu, "unavailable");
  const boundedDetail = markerLine(safeDetail, QUALITY_GATES_DIAGNOSTIC_FIELD_MAX_CHARS);
  const boundedReason = markerLine(
    `admission refused: ${boundedDetail}`,
    QUALITY_GATES_DIAGNOSTIC_FIELD_MAX_CHARS,
  );
  const boundedRemediation = markerLine(
    `restore the prerequisite read then re-run jaiship verify gates ${changeRef} --quality-gates`,
    QUALITY_GATES_DIAGNOSTIC_FIELD_MAX_CHARS,
  );
  const finding: VerifyGatesAdmissionFinding = {
    kind: failingFact,
    code: "verify.gates.unavailable",
    status: "unavailable",
    detail: boundedDetail,
    remediation: boundedRemediation,
  };
  return admissionRefusal(
    changeRef,
    {
      verdict: "refuse",
      code: "verify.gates.unavailable",
      reason: boundedReason,
      findings: [finding],
      omittedFindings: 0,
    },
    redact,
  );
};

/**
 * Build the bounded, scrubbed systemic base-failure refusal (GH-667 DEC-06).
 * Reuses `verify.gates.failed` exactly; no new error row or reason token.
 */
const systemicAdmissionRefusal = (
  changeRef: string,
  decision: Extract<SystemicBaseFailureDecision, { readonly verdict: "refuse" }>,
  redact?: (text: string) => string,
): VerifyGatesFailure => {
  const detail = systemicBaseFailureRefusalDetail(decision, redact);
  let omittedSummaryChecks = Math.max(0, decision.checks.length - detail.checks.length);
  const summaryChecks: string[] = [];
  let usedChars = 0;
  for (const check of detail.checks) {
    if (summaryChecks.length === 0 || usedChars + check.length + 2 <= 160) {
      summaryChecks.push(check);
      usedChars += check.length + 2;
    } else {
      omittedSummaryChecks += 1;
    }
  }
  const checksText =
    summaryChecks.length === 0
      ? "-"
      : `${summaryChecks.join(", ")}${omittedSummaryChecks > 0 ? ` (+${String(omittedSummaryChecks)} omitted)` : ""}`;
  const composed = [
    "systemic integration-base failure confirmed",
    `evidence=${detail.evidence.kind}`,
    `integrationSha=${detail.integrationSha}`,
    `checks=${checksText}`,
    ...(detail.fixRef === undefined ? [] : [`fixRef=${detail.fixRef}`]),
    `confirmationSource=${detail.confirmationSource}`,
    `reason=${detail.reason}`,
    `fix the integration base then re-run jaiship verify gates ${changeRef} --quality-gates`,
  ].join("; ");
  const summary = markerLine(redact === undefined ? composed : redact(composed), 512);
  return {
    ok: false,
    error: {
      kind: "verify",
      code: "verify.gates.failed",
      summary,
      detail: {
        report: {
          changeRef,
          systemicBaseFailure: detail,
        },
      },
    },
  };
};

/** Build the fail-closed `verify.gates.unavailable` refusal for a marker (GH-597). */
const batteryGuardRefusal = (refusal: VerifyGatesBatteryGuardRefusal): VerifyGatesFailure => {
  const lane = markerLine(refusal.lane, 120);
  const markerPath = markerLine(refusal.markerPath, 240);
  if (refusal.condition === "held") {
    const summary = markerLine(
      `lane ${lane} already has an unrecorded gate battery (mode=${refusal.mode}; startedAtMs=${String(refusal.startedAtMs)}; ageMs=${String(refusal.ageMs)}; overStale=${String(refusal.overStale)}; marker=${markerPath})`,
      512,
    );
    const remediationHint = refusal.overStale
      ? `Confirm no gate battery is still running for lane ${lane}, then remove the stale marker file ${markerPath} and re-run \`verify gates ${lane}\`.`
      : `Wait for the unrecorded gate battery for lane ${lane} to finish, then re-run \`verify gates ${lane}\`.`;
    return failure("verify", "verify.gates.unavailable", summary, { remediationHint });
  }
  const detail = markerLine(refusal.detail, 200);
  if (refusal.condition === "corrupt") {
    const summary = markerLine(
      `lane ${lane} has a corrupt or unreadable gate-battery marker (marker=${markerPath}; condition=${detail})`,
      512,
    );
    const remediationHint = `Confirm no gate battery is still running for lane ${lane}, remove the corrupt marker file ${markerPath}, and re-run \`verify gates ${lane}\`.`;
    return failure("verify", "verify.gates.unavailable", summary, { remediationHint });
  }
  const summary = markerLine(
    `lane ${lane} could not acquire its gate-battery marker (marker=${markerPath}; condition=${detail})`,
    512,
  );
  const remediationHint = `Fix the gate-battery marker condition at ${markerPath} for lane ${lane} (${detail}), then re-run \`verify gates ${lane}\`.`;
  return failure("verify", "verify.gates.unavailable", summary, { remediationHint });
};

type BatteryAdmission = { readonly ok: true; readonly release: () => void } | VerifyGatesFailure;

/** Acquire the optional per-lane battery marker; absent seam admits unguarded. */
const admitBattery = (
  runtime: VerifyGatesCommandRuntime,
  lane: string,
  mode: "merge" | "quality-gates",
): BatteryAdmission => {
  const guard = runtime.batteryGuard;
  if (guard === undefined) return { ok: true, release: () => {} };
  let acquired: VerifyGatesBatteryGuardAcquisition;
  try {
    acquired = guard.acquire({ lane, mode });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "a non-error value was thrown";
    return batteryGuardRefusal({
      ok: false,
      condition: "io",
      lane,
      markerPath: "-",
      detail: `the marker guard threw: ${detail}`,
    });
  }
  if (!acquired.ok) return batteryGuardRefusal(acquired);
  return { ok: true, release: acquired.release };
};

/** Release the marker without changing the battery outcome (GH-597). */
const releaseBattery = (release: () => void): void => {
  try {
    release();
  } catch {
    // A release failure leaves the marker for the next call to report stale.
  }
};

/** Refuse a map-side breadth contradiction with the table's own config prose. */
const mapRefusal = (
  map: VerifySuiteMap,
  outcome: VerifySuiteBreadthEvaluation,
): VerifyGatesFailure => {
  const cause = renderSuiteMapCauseLine(outcome, map.local);
  return failure("config", "config.value.invalid", undefined, cause === undefined ? {} : { cause });
};

/** The narrowed-scope refusal, shared by both report paths. */
const narrowedRefusal = (map: VerifySuiteMap, summary: string): VerifyGatesFailure =>
  failure("verify", "verify.narrowed-scope", summary, { detail: { suiteBreadth: [...map.local] } });

const breadthCitation = (
  outcome: VerifySuiteBreadthEvaluation | undefined,
): VerifySuiteBreadthCitation | undefined =>
  outcome === undefined ? undefined : suiteBreadthCitationOf(outcome);

/** The report fields appended after every delivered report key (DM-2). */
const breadthFields = (
  citation: VerifySuiteBreadthCitation | undefined,
): Record<string, unknown> =>
  citation === undefined
    ? {}
    : { suiteBreadth: [...citation.suiteBreadth], mirrorsJob: citation.mirrorsJob };

const notAttempted = <T>(
  reason: "address-unresolved" | "not-attempted",
): VerifyGatesReadResult<T> =>
  reason === "not-attempted"
    ? { ok: false, reason: "not-attempted" }
    : { ok: false, reason: "address-unresolved" };

const lifecycleEvaluation = (
  runtime: VerifyGatesCommandRuntime,
  changeRef: string,
): VerifyGatesFacts["lifecycle"]["evaluation"] => {
  const read = runtime.readLifecycle(changeRef);
  const shape = runtime.readShape?.(changeRef);
  const document = read.document.ok
    ? classifyVerifyDocument(
        { ok: true, value: read.document.value },
        shape === undefined ? {} : { shape },
      )
    : read.document.reason === "missing"
      ? {
          ok: false as const,
          kind: "lint" as const,
          code: "lint.target.missing",
          summary: GRAMMAR_SUMMARY,
        }
      : classifyVerifyDocument(
          {
            ok: false,
            parseFailure: read.document.parseFailure,
          },
          shape === undefined ? {} : { shape },
        );
  return EvaluateVerifyChange({
    changeRef,
    document,
    registry: read.registry,
  });
};

const readProviderFacts = async (
  runtime: VerifyGatesCommandRuntime,
  changeRef: string,
  repository: VerifyGatesRepositoryFacts,
): Promise<{
  readonly openPullRequests: VerifyGatesReadResult<VerifyGatesOpenPrPage>;
  readonly deliveryRequestDetail: VerifyGatesReadResult<VerifyGatesDetail>;
  readonly checkRuns: VerifyGatesReadResult<VerifyGatesCheckRunPage>;
  readonly workItem: VerifyGatesReadResult<VerifyGatesWorkItem>;
}> => {
  if (repository.binding !== "resolved") {
    return {
      openPullRequests: notAttempted<VerifyGatesOpenPrPage>("address-unresolved"),
      deliveryRequestDetail: notAttempted<VerifyGatesDetail>("address-unresolved"),
      checkRuns: notAttempted<VerifyGatesCheckRunPage>("address-unresolved"),
      workItem: notAttempted<VerifyGatesWorkItem>("address-unresolved"),
    };
  }
  if (repository.head.detached || repository.head.branch === undefined) {
    return {
      openPullRequests: notAttempted<VerifyGatesOpenPrPage>("not-attempted"),
      deliveryRequestDetail: notAttempted<VerifyGatesDetail>("not-attempted"),
      checkRuns: notAttempted<VerifyGatesCheckRunPage>("not-attempted"),
      workItem: await runtime.readWorkItem(changeRef),
    };
  }
  const openPullRequests = await runtime.readOpenPullRequests(VERIFY_GATES_OPEN_PR_LIMIT);
  if (!openPullRequests.ok) {
    return {
      openPullRequests,
      deliveryRequestDetail: notAttempted<VerifyGatesDetail>("not-attempted"),
      checkRuns: notAttempted<VerifyGatesCheckRunPage>("not-attempted"),
      workItem: await runtime.readWorkItem(changeRef),
    };
  }
  const resolution = resolveOpenPr({
    branch: repository.head.branch,
    detached: false,
    pageItemCount: openPullRequests.value.pageItemCount,
    items: openPullRequests.value.items,
  });
  if (resolution.outcome !== "resolved" || resolution.deliveryRequest === undefined) {
    return {
      openPullRequests,
      deliveryRequestDetail: notAttempted<VerifyGatesDetail>("not-attempted"),
      checkRuns: notAttempted<VerifyGatesCheckRunPage>("not-attempted"),
      workItem: await runtime.readWorkItem(changeRef),
    };
  }
  const deliveryRequestDetail = await runtime.readDeliveryRequestDetail(
    resolution.deliveryRequest.identity.entityId,
  );
  if (
    !deliveryRequestDetail.ok ||
    !isFullHexSha(deliveryRequestDetail.value.request.sourceHeadSha)
  ) {
    return {
      openPullRequests,
      deliveryRequestDetail,
      checkRuns: notAttempted<VerifyGatesCheckRunPage>("not-attempted"),
      workItem: await runtime.readWorkItem(changeRef),
    };
  }
  const checkRuns = await runtime.readCheckRuns(
    deliveryRequestDetail.value.request.sourceHeadSha,
    VERIFY_GATES_CI_RUN_LIMIT,
  );
  return {
    openPullRequests,
    deliveryRequestDetail,
    checkRuns,
    workItem: await runtime.readWorkItem(changeRef),
  };
};

/**
 * Evaluate one change over its declared member set (GH-310 F-3, F-6).
 *
 * One bounded read bundle per declared member; no retry, no pagination, and no
 * read outside the declared set. The report is data-bearing on every status and
 * `overall: "fail"` is the sole carrier of the delivered `verify.gates.failed`
 * classification; no error envelope is produced for a negative verdict.
 */
/**
 * The change-level tracker posture of the appended record (DEC-22): the
 * delivered derivation reads the change's own work item through the declared
 * `owner-gate` entry, so a member-declaring run reports the change's own
 * attention labels rather than whichever member happens to hold the first
 * `owner-gate` record.
 */
const changeLevelOwnerLabels = (
  workItem: VerifyGatesReadResult<VerifyGatesWorkItem>,
  batteryEntries: MergeEffectiveGateSet["batteryEntries"],
): readonly string[] => {
  if (!batteryEntries.some((entry) => entry.id === "owner-gate")) return [];
  return workItem.ok ? ownerAttentionLabels(workItem.value.item.labels) : [];
};

const crossRepositoryEvaluation = async (
  runtime: VerifyGatesCommandRuntime,
  members: VerifyGatesMemberRuntime,
  changeRef: string,
  declared: readonly PlanMemberDeclaration[],
  gateSet: MergeEffectiveGateSet,
  map: VerifySuiteMap | undefined,
  workflow: VerifyGatesWorkflowFacts,
): Promise<VerifyGatesSuccess | VerifyGatesFailure> => {
  // The breadth decision precedes every per-member read bundle and the
  // repository read (DEC-6, AC-F3-6): a narrowed declaration appends nothing.
  const breadth = map === undefined ? undefined : resolveVerifySuiteBreadth({ map, workflow });
  if (breadth?.kind === "narrower") {
    const summary = renderVerifyGatesNarrowedFailureSummary(
      { overall: "pass", summary: { gates: 0, passed: 0, failed: 0, unknown: 0 }, gates: [] },
      { mirrorsJob: breadth.mirrorsJob, mirrorBreadth: breadth.mirrorBreadth },
    );
    return narrowedRefusal(map as VerifySuiteMap, summary);
  }
  if (breadth?.kind === "unmirrored" || breadth?.kind === "uncorroborated") {
    return mapRefusal(map as VerifySuiteMap, breadth);
  }
  const citation = breadthCitation(breadth);
  const recorder = runtime.resourceRecorder;
  const spanClock = recorder?.nowMs ?? runtime.nowMs;
  const spanStartedAtMs = recorder === undefined ? undefined : safeResourceSpanNow(spanClock);
  const gateHandle =
    recorder !== undefined && spanStartedAtMs !== undefined
      ? safeBeginResourceSpan(recorder, {
          kind: "gate",
          changeRef,
          gateId: "verify-gates",
          startedAtMs: spanStartedAtMs,
        })
      : undefined;
  const repository = runtime.readRepository();
  const evaluation = lifecycleEvaluation(runtime, changeRef);
  const workItem = await runtime.readWorkItem(changeRef);
  const substitutedSeats = runtime.readSubstitutedSeats?.(changeRef) ?? [];
  const readings: { readonly member: PlanMemberDeclaration; readonly facts: VerifyGatesFacts }[] =
    [];
  for (const member of declared.slice(0, VERIFY_GATES_MAX_MEMBERS)) {
    const reads = await members.readMemberReads(member);
    readings.push({
      member,
      facts: {
        changeRef,
        lifecycle: { evaluation },
        repository: reads.repository,
        workflow,
        openPullRequests: reads.openPullRequests,
        deliveryRequestDetail: reads.deliveryRequestDetail,
        checkRuns: reads.checkRuns,
        workItem,
        ...(substitutedSeats.length === 0 ? {} : { substitutedSeats }),
      },
    });
  }
  const report: CrossRepositoryVerifyGatesReport = evaluateCrossRepositoryGates({
    changeRef,
    readings,
    batteryEntries: gateSet.batteryEntries,
    landings: members.readLandingObservations?.(changeRef) ?? [],
    reviews: members.readReviewObservations?.(changeRef) ?? [],
    ...(citation === undefined ? {} : { breadth: citation }),
  });
  // DEC-22: the durable ledger never carries the report's `member` discriminator.
  // Each member record is projected to the delivered record shape, preserving
  // `id`, `verdict`, `reason`, and `citation` in record order and count.
  const ledgerGates = report.gates.map(({ id, verdict, reason, citation: gateCitation }) => ({
    id,
    verdict,
    reason,
    citation: gateCitation,
  }));
  const record: MergeGateVerificationRecord = {
    schema: MERGE_GATE_VERIFICATION_SCHEMA,
    changeRef,
    headSha: repository.head.sha ?? "",
    verifiedAt: new Date(runtime.nowMs()).toISOString(),
    gateSet: { schemaVersion: gateSet.schemaVersion, ids: gateSet.ids },
    gates: ledgerGates,
    trackerPosture: {
      labels: [],
      ownerLabels: changeLevelOwnerLabels(workItem, gateSet.batteryEntries),
    },
  };
  const spanEndedAtMs = recorder === undefined ? undefined : safeResourceSpanNow(spanClock);
  const gateRecorded =
    gateHandle !== undefined &&
    safeFinishResourceSpan(gateHandle, spanEndedAtMs, { headSha: record.headSha });
  recordGateStepSpans({
    recorder,
    changeRef,
    gateId: "verify-gates",
    headSha: record.headSha,
    stepIds: gateSet.batteryEntries.map((entry) => entry.id),
    startedAtMs: spanStartedAtMs,
    endedAtMs: spanEndedAtMs,
    ...(gateHandle?.spanId === undefined ? {} : { gateSpanId: gateHandle.spanId }),
    ...(gateRecorded ? { skipGate: true } : {}),
    ...(gateRecorded && spanEndedAtMs !== undefined
      ? { zeroLengthStepStartMs: spanEndedAtMs }
      : {}),
  });
  const appended = runtime.appendVerification(record);
  if (!appended.ok) {
    return failure("state", appended.code, `result=error; condition=${appended.code}`);
  }
  const capsule = appendGateCapsule(runtime.capsule, {
    changeRef,
    gateSet: `${gateSet.schemaVersion}:${gateSet.ids.join(",")}`,
    headSha: record.headSha,
    gates: report.gates,
  });
  const data: Record<string, unknown> = {
    ...report,
    ...(capsule === undefined ? {} : { capsule }),
  };
  return { ok: true, data } satisfies VerifyGatesSuccess;
};

/** Build the gates handler over the injected read seam. */
export const createVerifyGatesHandler = (runtime: VerifyGatesCommandRuntime): CommandHandler => {
  return async (invocation) => {
    const ref = invocation.positionals[1];
    if (
      invocation.positionals.length !== 2 ||
      invocation.positionals[0] !== "gates" ||
      ref === undefined ||
      ref.length === 0
    ) {
      return failure("input", "input.value.rejected", GRAMMAR_SUMMARY);
    }
    // The one bounded configuration-document classification precedes every
    // gates source read (DM-9, DEC-18, AC-F1-4).
    const mapRead = runtime.readSuiteMap?.() ?? { ok: true, declared: false };
    if (!mapRead.ok) return failure("config", mapRead.code);
    const map = mapRead.declared ? mapRead.value : undefined;
    const gateSet = runtime.readGateSet();
    if (!gateSet.ok) {
      return failure(
        "config",
        gateSet.code,
        `result=failed; condition=${gateSet.code}${gateSet.detail === undefined ? "" : `; evidence=${gateSet.detail}`}`,
      );
    }
    // GH-597: acquire the per-lane marker after configuration/suite-map/gate-set
    // validation and before the first battery read or spawn.
    const admission = admitBattery(runtime, ref, "merge");
    if (!admission.ok) return admission;
    try {
      const recorder = runtime.resourceRecorder;
      const spanClock = recorder?.nowMs ?? runtime.nowMs;
      const spanStartedAtMs = recorder === undefined ? undefined : safeResourceSpanNow(spanClock);
      const members = runtime.members;
      const declared = members?.readMembers(ref);
      if (members !== undefined && declared !== undefined && declared.length > 0) {
        // The one workflow read is hoisted above the breadth decision on this
        // path and feeds corroboration and every member's CI gate (NFR-4).
        const workflow = runtime.readWorkflow();
        return await crossRepositoryEvaluation(
          runtime,
          members,
          ref,
          declared,
          gateSet.value,
          map,
          workflow,
        );
      }
      const repository = runtime.readRepository();
      const evaluation = lifecycleEvaluation(runtime, ref);
      const workflow = runtime.readWorkflow();
      const breadth = map === undefined ? undefined : resolveVerifySuiteBreadth({ map, workflow });
      if (breadth?.kind === "unmirrored" || breadth?.kind === "uncorroborated") {
        return mapRefusal(map as VerifySuiteMap, breadth);
      }
      const gateHandle =
        recorder !== undefined && spanStartedAtMs !== undefined
          ? safeBeginResourceSpan(recorder, {
              kind: "gate",
              changeRef: ref,
              gateId: "verify-gates",
              startedAtMs: spanStartedAtMs,
            })
          : undefined;
      const provider = await readProviderFacts(runtime, ref, repository);
      const substitutedSeats = runtime.readSubstitutedSeats?.(ref) ?? [];
      const facts: VerifyGatesFacts = {
        changeRef: ref,
        lifecycle: { evaluation },
        repository,
        workflow,
        ...provider,
        ...(substitutedSeats.length === 0 ? {} : { substitutedSeats }),
      };
      const evaluated = evaluateDeclaredBattery(facts, gateSet.value.batteryEntries);
      // The narrowed refusal precedes the verdict projection, the classified
      // unknown reuse, and both appends (DEC-6, DEC-7).
      if (breadth?.kind === "narrower") {
        if (gateHandle !== undefined) {
          safeFinishResourceSpan(
            gateHandle,
            recorder === undefined ? undefined : safeResourceSpanNow(spanClock),
          );
        }
        const summary = renderVerifyGatesNarrowedFailureSummary(evaluated, {
          mirrorsJob: breadth.mirrorsJob,
          mirrorBreadth: breadth.mirrorBreadth,
        });
        return narrowedRefusal(map as VerifySuiteMap, summary);
      }
      const citation = breadthCitation(breadth);
      const ownerGate = evaluated.gates.find((gate) => gate.id === "owner-gate");
      const ownerNames = ownerGate?.citation.names.find((list) => list.kind === "owner-labels");
      // GH-493 API-05: bind the appended record head to the resolved single-request
      // detail's asserted full-hex source head when it resolves; otherwise the
      // local checkout head is the record head.
      const assertedSourceHead =
        provider.deliveryRequestDetail.ok &&
        isFullHexSha(provider.deliveryRequestDetail.value.request.sourceHeadSha)
          ? provider.deliveryRequestDetail.value.request.sourceHeadSha
          : undefined;
      const record: MergeGateVerificationRecord = {
        schema: MERGE_GATE_VERIFICATION_SCHEMA,
        changeRef: ref,
        headSha: assertedSourceHead ?? repository.head.sha ?? "",
        verifiedAt: new Date(runtime.nowMs()).toISOString(),
        gateSet: { schemaVersion: gateSet.value.schemaVersion, ids: gateSet.value.ids },
        gates: evaluated.gates,
        trackerPosture: {
          labels: [],
          ownerLabels: ownerNames?.values ?? [],
        },
      };
      const spanEndedAtMs = recorder === undefined ? undefined : safeResourceSpanNow(spanClock);
      const gateRecorded =
        gateHandle !== undefined &&
        safeFinishResourceSpan(gateHandle, spanEndedAtMs, { headSha: record.headSha });
      recordGateStepSpans({
        recorder,
        changeRef: ref,
        gateId: "verify-gates",
        headSha: record.headSha,
        stepIds: gateSet.value.batteryEntries.map((entry) => entry.id),
        startedAtMs: spanStartedAtMs,
        endedAtMs: spanEndedAtMs,
        ...(gateHandle?.spanId === undefined ? {} : { gateSpanId: gateHandle.spanId }),
        ...(gateRecorded ? { skipGate: true } : {}),
        ...(gateRecorded && spanEndedAtMs !== undefined
          ? { zeroLengthStepStartMs: spanEndedAtMs }
          : {}),
      });
      const appended = runtime.appendVerification(record);
      if (!appended.ok) {
        return failure("state", appended.code, `result=error; condition=${appended.code}`);
      }
      const gateSetIdentity = `${gateSet.value.schemaVersion}:${gateSet.value.ids.join(",")}`;
      const capsule = appendGateCapsule(runtime.capsule, {
        changeRef: ref,
        gateSet: gateSetIdentity,
        headSha: record.headSha,
        gates: evaluated.gates,
      });
      let landingWarnings: readonly string[] = [];
      if (runtime.afterBatteryEvaluation !== undefined) {
        try {
          const hook = await runtime.afterBatteryEvaluation({
            changeRef: ref,
            headSha: record.headSha,
            overall: evaluated.overall,
          });
          if (Array.isArray(hook)) {
            landingWarnings = hook.filter((entry): entry is string => typeof entry === "string");
          }
        } catch {
          // The held-landing evaluator is non-gating on the verify outcome.
        }
      }
      if (evaluated.overall === "pass") {
        const data: Record<string, unknown> = {
          schemaVersion: VERIFY_GATES_SCHEMA_VERSION,
          changeRef: ref,
          target: "gates",
          overall: "pass",
          summary: evaluated.summary,
          gates: evaluated.gates,
          ...breadthFields(citation),
          ...(capsule === undefined ? {} : { capsule }),
        };
        return {
          ok: true,
          data,
          ...(landingWarnings.length === 0 ? {} : { warnings: landingWarnings }),
        } satisfies VerifyGatesSuccess;
      }
      const summary = renderVerifyGatesFailureSummary(evaluated);
      const failed = (kind: string, code: string): VerifyGatesFailure => ({
        ok: false,
        error: {
          kind,
          code,
          summary,
          ...(capsule === undefined ? {} : { capsule }),
        },
        ...(landingWarnings.length === 0 ? {} : { warnings: landingWarnings }),
      });
      if (evaluated.overall === "fail") {
        return failed("verify", "verify.gates.failed");
      }
      const identity = verifyGatesUnknownIdentity(evaluated);
      return identity === undefined
        ? failed("verify", "verify.gates.unavailable")
        : failed(identity.domainKind, identity.code);
    } finally {
      releaseBattery(admission.release);
    }
  };
};

/**
 * The lifecycle quality-gates recorder (`verify gates <ref> --quality-gates`,
 * GH-517 API-2, DEC-09).
 *
 * It resolves the repository's declared aggregate quality command, runs it once,
 * and appends exactly one `gate.outcome` under
 * `delivery.quality-gates.v1:<local suite ids>` with one gate entry per declared
 * local suite carrying the aggregate exit verdict. It writes no
 * `merge.gate-verification` record and reads no pm-notes ledger and no CI.
 */
export const createVerifyGatesQualityHandler = (
  runtime: VerifyGatesCommandRuntime,
): CommandHandler => {
  return async (invocation) => {
    const ref = invocation.positionals[1];
    if (
      invocation.positionals.length !== 2 ||
      invocation.positionals[0] !== "gates" ||
      ref === undefined ||
      ref.length === 0
    ) {
      return failure("input", "input.value.rejected", GRAMMAR_SUMMARY);
    }
    const quality = runtime.qualityGates;
    if (quality === undefined) {
      return failure("input", "input.value.rejected", GRAMMAR_SUMMARY);
    }
    const limitValidation = validateGateBatteryLimit(quality.maxConcurrentGateBatteries ?? 2);
    if (!limitValidation.ok) {
      return failure(
        "config",
        limitValidation.code,
        `result=failed; condition=${limitValidation.code}; key=${limitValidation.key}`,
        { cause: limitValidation.detail, detail: { field: limitValidation.key } },
      );
    }
    const limit = limitValidation.value;
    const boundedError = (error: unknown): string => {
      const text = error instanceof Error ? error.message : "a non-error value was thrown";
      return text.length > 200 ? `${text.slice(0, 197)}...` : text;
    };
    /**
     * GH-657 PH-06 (DEC-10): every quality-gates unavailable summary scrubs
     * thrown error text through the runtime diagnostics redactor before
     * bounding. Without a redactor the raw thrown text is omitted in favour of
     * a bounded fact-kind phrase, so no path or secret can leak.
     */
    const unavailableErrorText = (error: unknown): string => {
      if (quality.redactDiagnostics === undefined) return "unavailable";
      const raw = error instanceof Error ? error.message : "a non-error value was thrown";
      const safe = quality.redactDiagnostics(raw).replace(/\bmissing\b/giu, "unavailable");
      return safe.length > 200 ? `${safe.slice(0, 197)}...` : safe;
    };
    const unavailable = (stage: string, error: unknown): VerifyGatesFailure =>
      failure(
        "verify",
        "verify.gates.unavailable",
        markerLine(
          `the aggregate quality-gates ${stage} failed: ${unavailableErrorText(error)}; re-run jaiship verify gates ${ref} --quality-gates`,
          512,
        ),
      );
    let command: VerifyGatesAggregateCommand;
    try {
      command = quality.readAggregateCommand();
    } catch (error) {
      return failure("config", "config.value.invalid", undefined, {
        detail: { cause: boundedError(error) },
      });
    }
    if (!command.ok) {
      return failure("config", command.code, undefined, {
        ...(command.detail === undefined ? {} : { detail: { cause: command.detail } }),
      });
    }
    let suites: readonly string[];
    try {
      suites = [...quality.readLocalSuites()];
    } catch (error) {
      return unavailable("local suite read", error);
    }
    if (suites.length === 0) {
      return failure("config", "config.value.invalid", undefined, {
        detail: { cause: "the declared local suite set is empty, so no gate can be recorded" },
      });
    }
    const readAdmission = quality.readAdmission;
    const admissionAt = async (
      previous?: VerifyGatesAdmissionFacts,
    ): Promise<
      | { readonly ok: true; readonly facts: VerifyGatesAdmissionFacts }
      | { readonly ok: false; readonly failure: VerifyGatesFailure }
    > => {
      if (readAdmission === undefined) {
        return {
          ok: false,
          failure: failure(
            "verify",
            "verify.gates.unavailable",
            "admission facts read is unavailable",
          ),
        };
      }
      let facts: VerifyGatesAdmissionFacts;
      try {
        facts = await readAdmission(ref);
      } catch (error) {
        return {
          ok: false,
          failure: admissionReadFailureRefusal(ref, error, quality.redactDiagnostics),
        };
      }
      const evaluation = evaluateQualityGatesAdmission({
        facts,
        changeRef: ref,
        ...(previous === undefined ? {} : { previous }),
      });
      if (evaluation.verdict === "refuse") {
        return {
          ok: false,
          failure: admissionRefusal(ref, evaluation, quality.redactDiagnostics),
        };
      }
      return { ok: true, facts };
    };
    // GH-657 DEC-03: evaluate admission before the per-lane marker and slot.
    let baselineFacts: VerifyGatesAdmissionFacts | undefined;
    if (readAdmission !== undefined) {
      const initial = await admissionAt();
      if (!initial.ok) return initial.failure;
      baselineFacts = initial.facts;
    }
    const nowMs = quality.nowMs ?? runtime.nowMs;
    const systemic = quality.systemicBaseClassification;
    let systemicIdentity:
      | { readonly repository: string; readonly integrationSha: string }
      | undefined;
    if (systemic !== undefined) {
      let lookup: SystemicBaseFailureLookup | undefined;
      try {
        lookup = await systemic.lookup(ref);
      } catch {
        lookup = undefined;
      }
      if (
        lookup !== undefined &&
        lookup.status === "read" &&
        Array.isArray(lookup.record?.entries)
      ) {
        systemicIdentity = {
          repository: lookup.repository,
          integrationSha: lookup.integrationSha,
        };
        const now = nowMs();
        const ordered = lookup.record.entries
          .filter(
            (entry) =>
              entry.repository === lookup.repository &&
              entry.integrationSha === lookup.integrationSha,
          )
          .sort((left, right) => {
            const leftMs = Date.parse(left.classifiedAt);
            const rightMs = Date.parse(right.classifiedAt);
            return (
              (Number.isFinite(rightMs) ? rightMs : Number.NEGATIVE_INFINITY) -
              (Number.isFinite(leftMs) ? leftMs : Number.NEGATIVE_INFINITY)
            );
          });
        let match: SystemicBaseFailureEntry | undefined;
        for (const entry of ordered) {
          if (!Array.isArray(entry.checks)) continue;
          const probeDecision = evaluateSystemicBaseFailureAdmission({
            repository: lookup.repository,
            integrationSha: lookup.integrationSha,
            checks: entry.checks,
            nowMs: now,
            lookup,
          });
          if (
            probeDecision.verdict === "proceed" &&
            probeDecision.reason === "confirmation-unavailable"
          ) {
            match = entry;
            break;
          }
        }
        if (match !== undefined) {
          let confirmation: SystemicCandidateConfirmation;
          try {
            confirmation = await systemic.confirm(match);
          } catch {
            confirmation = { status: "unavailable" };
          }
          if (confirmation.status === "confirmed") {
            const decision = evaluateSystemicBaseFailureAdmission({
              repository: lookup.repository,
              integrationSha: lookup.integrationSha,
              checks: confirmation.checks,
              nowMs: now,
              lookup,
              confirmation,
            });
            if (decision.verdict === "refuse") {
              return systemicAdmissionRefusal(ref, decision, quality.redactDiagnostics);
            }
          }
        }
      }
    }
    // GH-597: acquire the per-lane marker after aggregate-command/local-suite
    // validation and before the aggregate battery spawns.
    const admission = admitBattery(runtime, ref, "quality-gates");
    if (!admission.ok) return admission;
    let gateLease: GateBatterySlotLease | undefined;
    try {
      let boundMs: number = QUALITY_GATES_TIMEOUT_MS;
      let boundOrigin: "configured" | "adaptive" | "default" = "default";
      if (quality.readBound !== undefined) {
        let bound: VerifyGatesBoundRead;
        try {
          bound = quality.readBound();
        } catch (error) {
          return failure("config", "config.value.invalid", undefined, {
            cause: boundedError(error),
            detail: { field: QUALITY_GATES_BOUND_CONFIG_KEY },
          });
        }
        if (!bound.ok) {
          return failure("config", "config.value.invalid", undefined, {
            ...(bound.detail === undefined ? {} : { cause: bound.detail }),
            detail: {
              field: bound.field === undefined ? QUALITY_GATES_BOUND_CONFIG_KEY : bound.field,
            },
          });
        }
        if (
          typeof bound.boundMs !== "number" ||
          !Number.isFinite(bound.boundMs) ||
          !Number.isInteger(bound.boundMs) ||
          bound.boundMs <= 0 ||
          bound.boundMs > QUALITY_GATES_MAX_TIMER_MS
        ) {
          return failure("config", "config.value.invalid", undefined, {
            cause: `${QUALITY_GATES_BOUND_CONFIG_KEY} must be a positive integer number of milliseconds no greater than ${String(QUALITY_GATES_MAX_TIMER_MS)}`,
            detail: { field: QUALITY_GATES_BOUND_CONFIG_KEY },
          });
        }
        boundMs = bound.boundMs;
        boundOrigin = bound.origin;
      }
      const gateBatterySlots: GateBatterySlotPort | undefined = quality.gateBatterySlots;
      const runLedger = quality.gateBatteryRunLedger;
      const nowMs = quality.nowMs ?? runtime.nowMs;
      const sleep =
        quality.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
      // The run identity exists only when a durable identity seam is composed
      // (a slot port, the run ledger or the injected generator); the legacy
      // uncoordinated recorder path keeps its delivered diagnostics unchanged.
      const hasRunIdentity =
        quality.newRunId !== undefined || gateBatterySlots !== undefined || runLedger !== undefined;
      const runId: GateBatteryRunId | undefined = hasRunIdentity
        ? (quality.newRunId?.() ?? globalThis.crypto.randomUUID())
        : undefined;
      const allocatedAtMs = nowMs();
      const runBaseRecord:
        | Pick<
            GateBatteryRunRecord,
            "schemaId" | "runId" | "changeRef" | "allocatedAtMs" | "waitStartedAtMs"
          >
        | undefined =
        runId === undefined
          ? undefined
          : {
              schemaId: GATE_BATTERY_RUN_SCHEMA_ID,
              runId,
              changeRef: ref,
              allocatedAtMs,
              waitStartedAtMs: allocatedAtMs,
            };
      const recorder = runtime.resourceRecorder;
      const spanClock = recorder?.nowMs ?? quality.nowMs ?? runtime.nowMs;
      const spanStartedAtMs = recorder === undefined ? undefined : safeResourceSpanNow(spanClock);
      let waitedMs = 0;
      let slotName: string | undefined;
      let acquiredAtMs: number | undefined;
      let startedAtMs: number | undefined;
      let runStartedAt: number;
      let run: VerifyGatesAggregateRun | undefined;
      let terminalRecorded = false;
      let ownedTree: GateBatteryProcessTreeIdentity | undefined;
      let ownershipWriteError: unknown;
      const writeRunRecord = (record: GateBatteryRunRecord): void => {
        if (runLedger === undefined) return;
        const writeLedgerRow = runLedger.write;
        writeLedgerRow(record);
      };
      const recordOwnedTree = (tree: GateBatteryProcessTreeIdentity): void => {
        if (terminalRecorded) return;
        ownedTree = ownedTree === undefined ? tree : { ...ownedTree, ...tree };
        if (runBaseRecord === undefined) return;
        const treeStartedAtMs = startedAtMs ?? nowMs();
        const record: GateBatteryRunRecord = {
          ...runBaseRecord,
          state: "running",
          ...(slotName === undefined ? {} : { slot: slotName }),
          ...(acquiredAtMs === undefined ? {} : { acquiredAtMs }),
          waitedMs,
          startedAtMs: treeStartedAtMs,
          tree: ownedTree,
        };
        try {
          if (runLedger !== undefined) {
            writeRunRecord(record);
            const persisted = runLedger.read(runBaseRecord.runId);
            if (persisted === undefined || persisted.tree === undefined) {
              throw new Error("the run ownership tree could not be verified");
            }
          }
          gateBatterySlots?.updateOwnership?.({ runId: runBaseRecord.runId, tree: ownedTree });
        } catch (error) {
          ownershipWriteError = error;
        }
      };
      const writeTerminalRun = (
        outcome: GateBatteryRunTerminalOutcome,
        endedAtMs: number,
        elapsedMsValue: number | undefined,
      ): void => {
        if (terminalRecorded || runBaseRecord === undefined) return;
        writeRunRecord({
          ...runBaseRecord,
          state: "terminal",
          terminalOutcome: outcome,
          ...(slotName === undefined ? {} : { slot: slotName }),
          ...(acquiredAtMs === undefined ? {} : { acquiredAtMs }),
          ...(startedAtMs === undefined ? {} : { startedAtMs }),
          ...(ownedTree === undefined ? {} : { tree: ownedTree }),
          waitedMs,
          endedAtMs,
          ...(elapsedMsValue === undefined ? {} : { elapsedMs: elapsedMsValue }),
        });
        terminalRecorded = true;
      };
      const verifyTerminalRun = (outcome: GateBatteryRunTerminalOutcome): boolean => {
        if (runLedger === undefined || runBaseRecord === undefined) return true;
        try {
          const persisted = runLedger.read(runBaseRecord.runId);
          return (
            persisted !== undefined &&
            persisted.runId === runBaseRecord.runId &&
            persisted.state === "terminal" &&
            persisted.terminalOutcome === outcome
          );
        } catch {
          return false;
        }
      };
      let gateHandle: VerifyGatesResourceSpanHandle | undefined;
      try {
        if (gateBatterySlots?.reconcile !== undefined) {
          try {
            gateBatterySlots.reconcile({ nowMs: nowMs() });
          } catch (error) {
            return unavailable("slot store", error);
          }
        }
        // GH-658 DEC-02/DEC-03: the initial ownership row is written and
        // verified before any slot acquisition or child spawn; a failed write
        // fails closed with zero spawns.
        if (runLedger !== undefined && runBaseRecord !== undefined) {
          try {
            writeRunRecord({ ...runBaseRecord, state: "waiting" });
            const persisted = runLedger.read(runBaseRecord.runId);
            if (
              persisted === undefined ||
              persisted.runId !== runBaseRecord.runId ||
              persisted.state !== "waiting"
            ) {
              throw new Error("the initial run ownership row could not be verified");
            }
          } catch (error) {
            return unavailable("run ledger", error);
          }
        }
        if (gateBatterySlots !== undefined) {
          const firstAttemptAt = nowMs();
          let waitLineEmitted = false;
          for (;;) {
            let acquisition: GateBatterySlotAcquisition;
            try {
              acquisition = gateBatterySlots.acquire({
                changeRef: ref,
                limit,
                ...(runId === undefined ? {} : { runId }),
              });
            } catch (error) {
              return unavailable("slot store", error);
            }
            if (acquisition.ok) {
              gateLease = acquisition;
              waitedMs = nowMs() - firstAttemptAt;
              slotName = acquisition.slot;
              acquiredAtMs = nowMs();
              if (runLedger !== undefined && runBaseRecord !== undefined) {
                try {
                  writeRunRecord({
                    ...runBaseRecord,
                    state: "acquired",
                    slot: slotName,
                    acquiredAtMs,
                    waitedMs,
                  });
                } catch (error) {
                  return unavailable("run ledger", error);
                }
              }
              break;
            }
            if (acquisition.reason === "unavailable") {
              return unavailable("slot store", new Error(acquisition.detail));
            }
            if (!waitLineEmitted) {
              try {
                quality.writeWaitLine?.(formatGateBatteryWaitLine(limit, acquisition.heldBy));
              } catch {
                // The waiting line is advisory; never change the outcome.
              }
              waitLineEmitted = true;
            }
            try {
              await sleep(GATE_BATTERY_POLL_INTERVAL_MS);
            } catch (error) {
              return unavailable("slot wait", error);
            }
          }
        }
        // GH-657 DEC-03: revalidate head, tree and proof facts after the slot
        // acquisition (after any wait) and before spawning the aggregate.
        if (baselineFacts !== undefined) {
          const revalidated = await admissionAt(baselineFacts);
          if (!revalidated.ok) {
            if (runLedger !== undefined) {
              try {
                writeTerminalRun("fail", nowMs(), undefined);
              } catch {
                // The refusal outcome already fails closed.
              }
            }
            return revalidated.failure;
          }
        }
        runStartedAt = runtime.nowMs();
        startedAtMs = nowMs();
        if (runLedger !== undefined && runBaseRecord !== undefined) {
          try {
            writeRunRecord({
              ...runBaseRecord,
              state: "running",
              ...(slotName === undefined ? {} : { slot: slotName }),
              ...(acquiredAtMs === undefined ? {} : { acquiredAtMs }),
              waitedMs,
              startedAtMs,
            });
          } catch (error) {
            return unavailable("run ledger", error);
          }
        }
        if (recorder !== undefined && spanStartedAtMs !== undefined) {
          gateHandle = safeBeginResourceSpan(recorder, {
            kind: "gate",
            changeRef: ref,
            gateId: "quality-gates",
            startedAtMs: spanStartedAtMs,
          });
        }
        run = await quality.runAggregate(
          {
            file: command.file,
            args: command.args,
            cwd: command.cwd,
            ...(command.steps === undefined ? {} : { steps: command.steps }),
          },
          {
            timeoutMs: boundMs,
            changeRef: ref,
            ...(runId === undefined ? {} : { runId }),
            onOwnedTree: recordOwnedTree,
          },
        );
      } catch (error) {
        if (runLedger !== undefined && startedAtMs !== undefined) {
          try {
            writeTerminalRun("fail", nowMs(), undefined);
          } catch {
            // The unavailable outcome already fails closed.
          }
        }
        if (gateHandle !== undefined) {
          safeFinishResourceSpan(
            gateHandle,
            recorder === undefined ? undefined : safeResourceSpanNow(spanClock),
          );
        }
        return unavailable("run", error);
      }
      if (run === undefined) {
        if (runLedger !== undefined) {
          try {
            writeTerminalRun("fail", nowMs(), undefined);
          } catch {
            // The unavailable outcome already fails closed.
          }
        }
        if (gateHandle !== undefined) {
          safeFinishResourceSpan(
            gateHandle,
            recorder === undefined ? undefined : safeResourceSpanNow(spanClock),
          );
        }
        return unavailable("run", new Error("the aggregate returned no result"));
      }
      if (ownershipWriteError !== undefined) {
        try {
          writeTerminalRun("fail", nowMs(), undefined);
        } catch {
          // The ownership-write failure is already non-green.
        }
        if (gateHandle !== undefined) {
          safeFinishResourceSpan(
            gateHandle,
            recorder === undefined ? undefined : safeResourceSpanNow(spanClock),
          );
        }
        return unavailable("run ledger", ownershipWriteError);
      }
      const runEndedAt = runtime.nowMs();
      const elapsedMs =
        Number.isFinite(runStartedAt) && Number.isFinite(runEndedAt)
          ? Math.max(0, Math.trunc(runEndedAt - runStartedAt))
          : 0;
      const finishedSteps = boundedFinishedSteps(run.finishedSteps);
      let evidenceEvaluation: VerifyGatesQualityEvidenceEvaluation | undefined;
      if (quality.readExecutionEvidence !== undefined) {
        let readings: readonly VerifyGatesQualityObligationEvidence[];
        try {
          readings = await quality.readExecutionEvidence(ref);
        } catch (error) {
          if (runLedger !== undefined) {
            try {
              writeTerminalRun("fail", nowMs(), elapsedMs);
            } catch {
              // The unavailable outcome already fails closed.
            }
          }
          if (gateHandle !== undefined) {
            safeFinishResourceSpan(
              gateHandle,
              recorder === undefined ? undefined : safeResourceSpanNow(spanClock),
            );
          }
          return unavailable("execution evidence read", error);
        }
        const counts = parseObligationCounts(`${run.stdout}\n${run.stderr}`);
        evidenceEvaluation = evaluateQualityGateEvidence({
          status: run.status,
          timedOut: run.timedOut,
          ...(counts === undefined ? {} : { counts }),
          obligations: readings,
        });
      }
      const verdict =
        evidenceEvaluation === undefined
          ? run.status === 0 && !run.timedOut
            ? "pass"
            : "fail"
          : evidenceEvaluation.verdict;
      // GH-657 DEC-03: revalidate head, tree and proof freshness after the run
      // and before recording the run, checkpoint, capsule or green outcome.
      if (baselineFacts !== undefined) {
        const revalidated = await admissionAt(baselineFacts);
        if (!revalidated.ok) {
          if (runLedger !== undefined) {
            try {
              writeTerminalRun("fail", nowMs(), elapsedMs);
            } catch {
              // The refusal outcome already fails closed.
            }
          }
          if (gateHandle !== undefined) {
            safeFinishResourceSpan(
              gateHandle,
              recorder === undefined ? undefined : safeResourceSpanNow(spanClock),
            );
          }
          return revalidated.failure;
        }
      }
      const endedAtMs = nowMs();
      const terminalOutcome: GateBatteryRunTerminalOutcome = run.timedOut
        ? "timeout"
        : verdict === "pass"
          ? "pass"
          : "fail";
      if (runLedger !== undefined) {
        try {
          writeTerminalRun(terminalOutcome, endedAtMs, elapsedMs);
        } catch (error) {
          if (gateHandle !== undefined) {
            safeFinishResourceSpan(
              gateHandle,
              recorder === undefined ? undefined : safeResourceSpanNow(spanClock),
            );
          }
          return unavailable("run ledger", error);
        }
        // GH-658 DEC-03: loss of terminal evidence can never produce a green
        // outcome or a terminal pass.
        if (!verifyTerminalRun(terminalOutcome)) {
          if (gateHandle !== undefined) {
            safeFinishResourceSpan(
              gateHandle,
              recorder === undefined ? undefined : safeResourceSpanNow(spanClock),
            );
          }
          return unavailable("run ledger", new Error("the terminal run row could not be verified"));
        }
      }
      if (verdict === "fail" && systemic !== undefined) {
        const checks = deriveLocalSystemicFailureChecks({
          failingSteps: (run.finishedSteps ?? [])
            .filter((entry) => entry.verdict === "fail")
            .map((entry) => entry.step),
          ...(command.declaredCommand === undefined
            ? {}
            : { declaredCommand: command.declaredCommand }),
          localSuites: suites,
        });
        if (checks !== undefined) {
          let observation: SystemicBaseFailureEvidenceObservation | undefined;
          try {
            observation = await systemic.readBaseEvidence(ref, {
              repository: systemicIdentity?.repository ?? "",
              integrationSha: systemicIdentity?.integrationSha ?? "",
              checks,
            });
          } catch {
            observation = undefined;
          }
          if (observation !== undefined) {
            const entry = deriveSystemicBaseFailureEntry({
              ...observation,
              classifiedAt: new Date(nowMs()).toISOString(),
            });
            if (entry !== undefined) {
              try {
                await systemic.record(entry);
              } catch {
                // A classification write refusal is non-gating (GH-667 DEC-04).
              }
            }
          }
        }
      }
      if (quality.recordRun !== undefined) {
        try {
          quality.recordRun({
            changeRef: ref,
            elapsedMs,
            timedOut: run.timedOut,
            verdict,
          });
        } catch {
          // The host-local run record is non-gating (GH-614 DEC-02).
        }
      }
      const evidenceOnlyFailure =
        evidenceEvaluation !== undefined &&
        evidenceEvaluation.verdict === "fail" &&
        run.status === 0 &&
        !run.timedOut;
      const failingStepHint =
        verdict === "pass" || evidenceOnlyFailure
          ? undefined
          : (finishedSteps.find((entry) => entry.verdict === "fail")?.step ??
            (command.steps !== undefined && finishedSteps.length < command.steps.length
              ? command.steps[finishedSteps.length]
              : undefined) ??
            finishedSteps[finishedSteps.length - 1]?.step);
      const diagnosticEvidence =
        evidenceEvaluation === undefined
          ? []
          : evidenceEvaluation.obligations.map((obligation) => ({
              proofId: obligation.proofId,
              status: obligation.status,
            }));
      const diagnostics = buildQualityGatesDiagnostics({
        changeRef: ref,
        ...(runId === undefined ? {} : { runId }),
        state: verdict === "pass" ? "passed" : run.timedOut ? "timed-out" : "failed",
        steps: finishedSteps,
        ...(failingStepHint === undefined ? {} : { failingStep: failingStepHint }),
        stdout: run.stdout,
        stderr: run.stderr,
        ...(verdict === "pass"
          ? { parsing: "none" as const }
          : {
              parsing: evidenceOnlyFailure ? ("evidence-only" as const) : ("unparseable" as const),
              evidence: diagnosticEvidence,
            }),
        ...(quality.redactDiagnostics === undefined ? {} : { redact: quality.redactDiagnostics }),
      });
      if (quality.recordDiagnostics !== undefined) {
        try {
          quality.recordDiagnostics(diagnostics);
        } catch {
          // The host-local diagnostics checkpoint is non-gating (GH-656 DEC-02).
        }
      }
      const reportDiagnostics = {
        schemaId: diagnostics.schemaId,
        changeRef: diagnostics.changeRef,
        ...(diagnostics.runId === undefined ? {} : { runId: diagnostics.runId }),
        state: diagnostics.state,
        steps: diagnostics.steps,
        omittedSteps: diagnostics.omittedSteps,
        ...(diagnostics.failingStep === undefined ? {} : { failingStep: diagnostics.failingStep }),
        failingCases: diagnostics.failingCases,
        omittedCases: diagnostics.omittedCases,
        evidence: diagnostics.evidence,
        omittedEvidence: diagnostics.omittedEvidence,
        parsing: diagnostics.parsing,
        ...(diagnostics.limitation === undefined ? {} : { limitation: diagnostics.limitation }),
        truncatedFields: diagnostics.truncatedFields,
      };
      const reason =
        evidenceEvaluation === undefined
          ? verdict === "pass"
            ? "aggregate-check-passed"
            : run.timedOut
              ? "aggregate-check-timed-out"
              : "aggregate-check-failed"
          : evidenceEvaluation.reason;
      const gates = suites.map((suite) => ({ id: suite, verdict, reason }));
      const gateSet = `${QUALITY_GATES_GATE_SET}:${suites.join(",")}`;
      let headSha: string;
      try {
        headSha = (await quality.readHeadSha()) ?? "";
      } catch (error) {
        if (gateHandle !== undefined) {
          safeFinishResourceSpan(
            gateHandle,
            recorder === undefined ? undefined : safeResourceSpanNow(spanClock),
          );
        }
        return unavailable("head read", error);
      }
      const spanEndedAtMs = recorder === undefined ? undefined : safeResourceSpanNow(spanClock);
      const declaredStepIds =
        finishedSteps.length > 0 ? finishedSteps.map((entry) => entry.step) : (command.steps ?? []);
      const gateRecorded =
        gateHandle !== undefined && safeFinishResourceSpan(gateHandle, spanEndedAtMs, { headSha });
      recordGateStepSpans({
        recorder,
        changeRef: ref,
        gateId: "quality-gates",
        headSha,
        stepIds: declaredStepIds,
        startedAtMs: spanStartedAtMs,
        endedAtMs: spanEndedAtMs,
        ...(gateHandle?.spanId === undefined ? {} : { gateSpanId: gateHandle.spanId }),
        ...(gateRecorded ? { skipGate: true } : {}),
        ...(gateRecorded && spanEndedAtMs !== undefined
          ? { zeroLengthStepStartMs: spanEndedAtMs }
          : {}),
      });
      let capsule: CapsuleDisclosure | undefined;
      try {
        capsule =
          quality.capsule === undefined
            ? undefined
            : appendGateCapsule(quality.capsule, {
                changeRef: ref,
                gateSet,
                headSha,
                gates,
                elapsedMs,
                steps: finishedSteps,
                // A later verdict at the same head supersedes the earlier one;
                // the same verdict at the same head keeps one idempotent key.
                eventKey: capsuleGateEventKey(`${gateSet}:${verdict}`, headSha),
                waitSeconds: gateBatteryWaitSeconds(waitedMs),
              });
      } catch (error) {
        // The capsule is non-gating: a throwing append is one bounded disclosure.
        capsule = {
          appended: false,
          eventKey: "",
          code: "capsule.append-failed",
          detail: boundedError(error),
        };
      }
      const stderrTail =
        run.stderr.length === 0
          ? undefined
          : qualityGatesDiagnosticTail(run.stderr, quality.redactDiagnostics);
      const data: Record<string, unknown> = {
        schemaVersion: VERIFY_GATES_SCHEMA_VERSION,
        changeRef: ref,
        target: "gates",
        mode: "quality-gates",
        gateSet,
        headSha,
        command: [command.file, ...command.args].join(" "),
        status: run.status,
        timedOut: run.timedOut,
        boundMs,
        boundOrigin,
        elapsedMs,
        steps: finishedSteps,
        summary: {
          gates: gates.length,
          passed: verdict === "pass" ? gates.length : 0,
          failed: verdict === "pass" ? 0 : gates.length,
          unknown: 0,
        },
        gates,
        ...(evidenceEvaluation === undefined
          ? {}
          : {
              evidence: {
                verdict: evidenceEvaluation.verdict,
                reason: evidenceEvaluation.reason,
                references: [...evidenceEvaluation.references],
                obligations: evidenceEvaluation.obligations,
              },
            }),
        ...(capsule === undefined ? {} : { capsule }),
        ...(stderrTail === undefined ? {} : { stderrTail }),
      };
      if (verdict === "pass") return { ok: true, data };
      return {
        ok: false,
        error: {
          kind: "verify",
          code: "verify.gates.failed",
          summary:
            evidenceEvaluation === undefined
              ? `the aggregate quality command exited ${String(run.status)}${run.timedOut ? " (timed out)" : ""}`
              : evidenceEvaluation.reason,
          ...(capsule === undefined ? {} : { capsule }),
          detail: {
            report: {
              changeRef: ref,
              gateSet,
              timedOut: run.timedOut,
              boundMs,
              boundOrigin,
              elapsedMs,
              steps: finishedSteps,
              gates,
              diagnostics: reportDiagnostics,
            },
          },
        },
      };
    } finally {
      if (gateLease !== undefined) {
        try {
          quality.gateBatterySlots?.release(gateLease);
        } catch {
          // Release is best-effort; a stale live file is reaped after exit.
        }
      }
      releaseBattery(admission.release);
    }
  };
};
/** The bounded minimum interval between check-run reads in the head window. */
export const VERIFY_GATES_CI_POLL_MS = 10_000 as const;

/**
 * The CI-only head mode (GH-412 F-5, AC-F5-5, R12/R35/R40/R62): one bounded
 * local repository read, then one bounded check-run read for the named pushed
 * head, with no pull-request resolution, no lifecycle or pull-request gate
 * evaluation, and no append. It answers the delivered verdict with one
 * delivered `ci-*` reason; the tail derives its own decision label from that
 * answer.
 */
export const createVerifyGatesHeadHandler = (
  runtime: VerifyGatesCommandRuntime,
): CommandHandler => {
  return async (invocation) => {
    const head = invocation.flags["--head"];
    if (typeof head !== "string" || !isFullHexSha(head)) {
      return {
        error: {
          kind: "input",
          code: "input.value.rejected",
          summary: "--head requires exactly one full-hex SHA",
        },
      };
    }
    // R62: the edge's repository target is assigned only by this bounded local
    // read; without it every check-run read answers address-unresolved. It is
    // one local read, resolved before the first provider read, and matches the
    // non-head handler's order.
    runtime.readRepository();
    // R45: the lane.ci-wait window over the injected clock. `0` means one read
    // and report the observed verdict; a definitive verdict returns at once.
    const boundMs = runtime.ciWaitMs?.() ?? LANE_DEFAULTS.ciWaitMs;
    const nowMs = runtime.nowMs;
    const sleep =
      runtime.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
    const startedAt = nowMs();
    for (;;) {
      const page = await runtime.readCheckRuns(head, VERIFY_GATES_CI_RUN_LIMIT);
      if (!page.ok) {
        return {
          error: {
            kind: "verify",
            code: "verify.gates.unavailable",
            summary: `the required checks of ${head} could not be read`,
          },
        };
      }
      // R50: honour the declared expected-job set, when the workflow read
      // supplies one; an absent/unreadable workflow adds no constraint.
      const workflow = runtime.readWorkflow();
      const expectedJobs = workflow.outcome === "read" ? workflow.names : undefined;
      const evaluation = evaluateHeadCi(page.value, {
        ...(expectedJobs === undefined ? {} : { expectedJobs }),
        // R55: the delivered truncation fact.
        ...(page.value.pageItemCount >= VERIFY_GATES_CI_RUN_LIMIT ? { truncated: true } : {}),
      });
      if (evaluation.verdict === "pass" || evaluation.verdict === "fail") {
        return {
          data: {
            target: "gates",
            mode: "head",
            head,
            verdict: evaluation.verdict,
            reason: evaluation.reason,
            runs: { total: evaluation.total },
          },
        };
      }
      const elapsed = nowMs() - startedAt;
      if (boundMs === 0 || elapsed >= boundMs) {
        return {
          data: {
            target: "gates",
            mode: "head",
            head,
            verdict: evaluation.verdict,
            reason: evaluation.reason,
            runs: { total: evaluation.total },
            boundMs,
            remedy: "raise lane.ci-wait and re-run the tail; the lane is not re-synced",
          },
        };
      }
      await sleep(Math.min(VERIFY_GATES_CI_POLL_MS, boundMs - elapsed));
    }
  };
};
