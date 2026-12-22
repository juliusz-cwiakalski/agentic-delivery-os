/**
 * The bounded engine-owned landing pass (GH-565 AC-01, AC-03, API-01..API-04).
 *
 * Serialized per change over the injected seams: reads the folded workflow
 * state, the resolved head, the configuration policy, the delivered verdict,
 * CI-green, finding and open-owner-gate facts, classifies through the pure
 * evaluator, and appends one closed `merge.landing-decision` record when no
 * record with the same outcome exists for the change and head. With
 * `landing.engine-owned` false the record is shadow-only (`applied: false`,
 * `engineOwned: false`) and no landing or wake occurs. All I/O is injected.
 */
import {
  MERGE_LANDING_DECISION_SCHEMA,
  type BlockerQuestionRecord,
  type MergeGateSetIdentity,
  type MergeLandingDecisionRecord,
  type MergeLandingFailure,
  type MergeLandingReference,
  type MergeLandingWake,
} from "#contracts";
import {
  evaluateLandingClass,
  type LandingCiFact,
  type LandingClassification,
  type LandingFindingsFact,
  type LandingOwnerGateFacts,
  type LandingVerdictFact,
} from "../domain/merge-landing-decision.js";

/** The verified landing-decision read result. */
export type LandingDecisionRecordsRead =
  | { readonly ok: true; readonly records: readonly MergeLandingDecisionRecord[] }
  | { readonly ok: false; readonly code?: string };

/** One bounded append result. */
export type LandingAppendResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly code?: string };

/** The resolved configuration policy and effective gate-set identity. */
export type LandingConfigRead =
  | {
      readonly ok: true;
      readonly engineOwned: boolean;
      readonly gateSet: MergeGateSetIdentity;
    }
  | { readonly ok: false; readonly code?: string };

/** The resolved open-request head read. */
export type LandingHeadRead =
  | { readonly ok: true; readonly headSha?: string }
  | { readonly ok: false; readonly code?: string };

/** The PH-04 action seams (landing, wake, failure reporting). */
export type LandingActionOutcome = {
  readonly applied: boolean;
  readonly engineOwned: boolean;
  readonly wake?: MergeLandingWake;
  readonly landing?: MergeLandingReference;
  readonly failure?: MergeLandingFailure;
  readonly reportedCode?: string;
  readonly reportedOutcome?: string;
};

/** Every fact and write seam the pure pass consumes; all I/O is injected. */
export type LandingEvaluationPorts = {
  readonly readWorkflowState: () => string | Promise<string>;
  readonly readConfig: () => LandingConfigRead | Promise<LandingConfigRead>;
  readonly readHead: (changeRef: string) => LandingHeadRead | Promise<LandingHeadRead>;
  readonly readVerdict: (input: {
    readonly changeRef: string;
    readonly headSha: string;
    readonly nowIso: string;
    readonly nowMs: number;
  }) => LandingVerdictFact | Promise<LandingVerdictFact>;
  readonly readCi: (input: {
    readonly changeRef: string;
    readonly headSha: string;
  }) => LandingCiFact | Promise<LandingCiFact>;
  readonly readFindings: (changeRef: string) => LandingFindingsFact | Promise<LandingFindingsFact>;
  readonly readOwnerGates: (
    changeRef: string,
  ) => LandingOwnerGateFacts | Promise<LandingOwnerGateFacts>;
  readonly readLandingDecisions: (
    changeRef: string,
  ) => LandingDecisionRecordsRead | Promise<LandingDecisionRecordsRead>;
  readonly appendLandingDecision: (
    record: MergeLandingDecisionRecord,
  ) => LandingAppendResult | Promise<LandingAppendResult>;
  /** The per-change serialization scope; absent falls back to the change ref. */
  readonly serializationKey?: (changeRef: string) => string;
  /** Append a deterministic owner-audience wake question once (GH-565 API-04). */
  readonly appendWakeQuestion?: (
    question: BlockerQuestionRecord,
  ) => LandingAppendResult | Promise<LandingAppendResult>;
  /** The delivered engine-owned action seam (landing, wake, failure) for PH-04. */
  readonly performAction?: (input: {
    readonly changeRef: string;
    readonly headSha: string;
    readonly nowIso: string;
    readonly nowMs: number;
    readonly classification: LandingClassification;
    readonly engineOwned: boolean;
  }) => LandingActionOutcome | Promise<LandingActionOutcome>;
};

/** The bounded pass input. */
export type MergeLandingEvaluationInput = {
  readonly changeRef: string;
  readonly nowMs: number;
  readonly nowIso: string;
  /** An explicit resolved head (daemon duty / PR-tail push); absent resolves open request. */
  readonly headSha?: string;
};

/** The bounded pass outcome vocabulary. */
export type MergeLandingEvaluationOutcome =
  | "not-eligible"
  | "unavailable"
  | "recorded"
  | "unchanged";

/** The bounded pass answer. */
export type MergeLandingEvaluationResult = {
  readonly outcome: MergeLandingEvaluationOutcome;
  readonly changeRef: string;
  readonly headSha?: string;
  readonly classification?: LandingClassification;
  readonly record?: MergeLandingDecisionRecord;
  readonly appended?: boolean;
  readonly code?: string;
  readonly engineOwned?: boolean;
};

const landingPassQueues = new Map<string, Promise<void>>();

const serializeLandingPass = async <T>(key: string, run: () => Promise<T>): Promise<T> => {
  const previous = landingPassQueues.get(key) ?? Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const tail = previous.then(() => gate);
  landingPassQueues.set(key, tail);
  await previous.catch(() => undefined);
  try {
    return await run();
  } finally {
    release();
    if (landingPassQueues.get(key) === tail) landingPassQueues.delete(key);
  }
};

const unavailable = (changeRef: string, code?: string): MergeLandingEvaluationResult => ({
  outcome: "unavailable",
  changeRef,
  ...(code === undefined ? {} : { code }),
});

/** True when an existing decision carries the same change/head outcome. */
export const landingDecisionMatches = (
  existing: MergeLandingDecisionRecord,
  candidate: MergeLandingDecisionRecord,
): boolean =>
  existing.changeRef === candidate.changeRef &&
  existing.headSha === candidate.headSha &&
  existing.class === candidate.class &&
  existing.reason === candidate.reason &&
  existing.action === candidate.action &&
  existing.applied === candidate.applied &&
  existing.engineOwned === candidate.engineOwned &&
  existing.failure?.code === candidate.failure?.code;

/** True when an existing decision already covers this classification mode. */
const landingDecisionCovers = (
  existing: MergeLandingDecisionRecord,
  input: {
    readonly changeRef: string;
    readonly headSha: string;
    readonly classification: LandingClassification & { readonly kind: "classified" };
    readonly engineOwned: boolean;
  },
): boolean =>
  existing.changeRef === input.changeRef &&
  existing.headSha === input.headSha &&
  existing.class === input.classification.class &&
  existing.reason === input.classification.reason &&
  existing.action === input.classification.action &&
  existing.engineOwned === input.engineOwned &&
  (input.classification.class !== "gate" ||
    input.classification.action !== "wake" ||
    existing.wake !== undefined);

/** The closed shadow record for one classification at one head. */
export const landingShadowRecord = (input: {
  readonly changeRef: string;
  readonly headSha: string;
  readonly classification: LandingClassification & { readonly kind: "classified" };
  readonly engineOwned: boolean;
  readonly recordedAt: string;
}): MergeLandingDecisionRecord => ({
  schema: MERGE_LANDING_DECISION_SCHEMA,
  changeRef: input.changeRef,
  headSha: input.headSha,
  class: input.classification.class,
  ...(input.classification.reason === undefined ? {} : { reason: input.classification.reason }),
  action: input.classification.action,
  applied: false,
  engineOwned: input.engineOwned,
  verdict: input.classification.verdict,
  recordedAt: input.recordedAt,
});

/**
 * One bounded landing evaluation pass. The pass is serialized per change over
 * the injected seams; it writes nothing when the change is not at `pr`, no head
 * resolves, the configuration or facts read unavailable, or an identical
 * decision is already recorded for the change and head.
 */
export const evaluateMergeLanding = async (
  input: MergeLandingEvaluationInput,
  ports: LandingEvaluationPorts,
): Promise<MergeLandingEvaluationResult> => {
  const state = await ports.readWorkflowState();
  if (state !== "pr") {
    return { outcome: "not-eligible", changeRef: input.changeRef };
  }
  const key = ports.serializationKey?.(input.changeRef) ?? input.changeRef;
  return serializeLandingPass(key, async () => {
    const config = await ports.readConfig();
    if (!config.ok) return unavailable(input.changeRef, config.code);
    let headSha = input.headSha;
    if (headSha === undefined || headSha.length === 0) {
      const headRead = await ports.readHead(input.changeRef);
      if (!headRead.ok) return unavailable(input.changeRef, headRead.code);
      if (headRead.headSha === undefined || headRead.headSha.length === 0) {
        return { outcome: "not-eligible", changeRef: input.changeRef };
      }
      headSha = headRead.headSha;
    }
    const existingRead = await ports.readLandingDecisions(input.changeRef);
    if (!existingRead.ok) return unavailable(input.changeRef, existingRead.code);
    const verdict = await ports.readVerdict({
      changeRef: input.changeRef,
      headSha,
      nowIso: input.nowIso,
      nowMs: input.nowMs,
    });
    const ci = await ports.readCi({ changeRef: input.changeRef, headSha });
    const findings = await ports.readFindings(input.changeRef);
    const ownerGates = await ports.readOwnerGates(input.changeRef);
    const classification = evaluateLandingClass({
      changeRef: input.changeRef,
      workflowState: state,
      headSha,
      nowIso: input.nowIso,
      gateSet: config.gateSet,
      verdict,
      ci,
      findings,
      ownerGates,
    });
    if (classification.kind === "skipped") {
      return {
        outcome: "not-eligible",
        changeRef: input.changeRef,
        headSha,
        classification,
        engineOwned: config.engineOwned,
      };
    }
    const existing = existingRead.records.find((record) =>
      landingDecisionCovers(record, {
        changeRef: input.changeRef,
        headSha,
        classification,
        engineOwned: config.engineOwned,
      }),
    );
    if (existing !== undefined) {
      return {
        outcome: "unchanged",
        changeRef: input.changeRef,
        headSha,
        classification,
        record: existing,
        appended: false,
        engineOwned: config.engineOwned,
      };
    }
    let action: LandingActionOutcome | undefined;
    if (config.engineOwned && ports.performAction !== undefined) {
      action = await ports.performAction({
        changeRef: input.changeRef,
        headSha,
        nowIso: input.nowIso,
        nowMs: input.nowMs,
        classification,
        engineOwned: config.engineOwned,
      });
    }
    const candidate: MergeLandingDecisionRecord = config.engineOwned
      ? {
          schema: MERGE_LANDING_DECISION_SCHEMA,
          changeRef: input.changeRef,
          headSha,
          class: classification.class,
          ...(classification.reason === undefined ? {} : { reason: classification.reason }),
          action: classification.action,
          applied:
            classification.class === "ready" && classification.action === "land"
              ? action?.applied === true
              : false,
          engineOwned: true,
          verdict: classification.verdict,
          ...(action?.wake === undefined ? {} : { wake: action.wake }),
          ...(action?.landing === undefined ? {} : { landing: action.landing }),
          ...(action?.failure === undefined ? {} : { failure: action.failure }),
          recordedAt: input.nowIso,
        }
      : landingShadowRecord({
          changeRef: input.changeRef,
          headSha,
          classification,
          engineOwned: false,
          recordedAt: input.nowIso,
        });
    const appended = await ports.appendLandingDecision(candidate);
    if (!appended.ok) return unavailable(input.changeRef, appended.code);
    return {
      outcome: "recorded",
      changeRef: input.changeRef,
      headSha,
      classification,
      record: candidate,
      appended: true,
      engineOwned: config.engineOwned,
    };
  });
};
