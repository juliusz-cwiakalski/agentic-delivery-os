/**
 * The pure engine-owned landing-class evaluator (GH-565 AC-01, API-01).
 *
 * Runtime-neutral by construction: no I/O, clock, randomness, or environment.
 * Every fact is injected. A change at folded state `pr` classifies into one
 * closed class and action: an open owner gate wins first (`gate` / `wake`),
 * then unavailable verdict, CI or gate facts (`held` / `evidence-unavailable`),
 * an unsettled finding (`held` / `finding-open`), non-green CI (`held` /
 * `ci-not-green`), a verdict refusal (`held` / `verdict-not-ready`), and only
 * all-green facts yield `ready` / `land`. A change not at `pr` records no class
 * and takes no action (`skip-not-pr`).
 */
import {
  type ContractFlag,
  LANDING_SKIP_REASON_NOT_PR,
  type LandingAction,
  type LandingClass,
  type LandingHeldReason,
  type MergeGateSetIdentity,
  type MergeLandingVerdict,
  type WorkflowState,
} from "#contracts";
import { definitionOfDoneOf, ownerAddOnsOf } from "./change-brief.js";
import { ownerAttentionLabels } from "./merge-probe.js";

/** The verdict read facts the evaluator consumes. */
export type LandingVerdictFact =
  | {
      readonly ok: true;
      readonly ready: boolean;
      readonly result: string;
      readonly verifiedAt: string;
      readonly headSha: string;
      readonly gateSet: MergeGateSetIdentity;
      readonly refusalCode?: string;
      readonly failingGateIds?: readonly string[];
      readonly failingGateReasons?: readonly string[];
    }
  | {
      readonly ok: false;
      readonly code?: string;
    };

/** The delivered CI-green evaluation fact at the resolved head. */
export type LandingCiFact =
  | {
      readonly ok: true;
      readonly green: boolean;
      readonly failingChecks?: readonly string[];
      readonly reason?: string;
    }
  | { readonly ok: false; readonly code?: string };

/** One finding fact from the delivered finding projection. */
export type LandingFindingFact = {
  readonly id: string;
  readonly status: string;
};

/** The delivered finding projection read fact. */
export type LandingFindingsFact =
  | { readonly ok: true; readonly findings: readonly LandingFindingFact[] }
  | { readonly ok: false; readonly code?: string };

/** A recorded owner-gate waiver fact; `authorized` is the policy verdict. */
export type LandingOwnerGateWaiverFact = {
  readonly gateId: string;
  readonly authorizer: string;
  readonly authorizedAt?: string;
  readonly authorized: boolean;
  readonly reason?: string;
};

/** The open-owner-gate source facts the evaluator consumes. */
export type LandingOwnerGateFacts = {
  readonly ok: boolean;
  readonly openItemsOwnerGate?: boolean;
  readonly activeFlags?: readonly ContractFlag[];
  readonly signedFlags?: readonly string[];
  readonly touchesMap?: boolean;
  readonly trackerLabels?: readonly string[];
  readonly waiver?: LandingOwnerGateWaiverFact;
};

/** The complete pure evaluation input. */
export type LandingEvaluationInput = {
  readonly changeRef: string;
  readonly workflowState: string;
  readonly headSha: string;
  readonly nowIso: string;
  /** The resolved effective gate-set identity when the verdict is unavailable. */
  readonly gateSet: MergeGateSetIdentity;
  readonly verdict: LandingVerdictFact;
  readonly ci: LandingCiFact;
  readonly findings: LandingFindingsFact;
  readonly ownerGates: LandingOwnerGateFacts;
};

/** The pure classification result: a skip or one closed class with facts. */
export type LandingClassification =
  | {
      readonly kind: "skipped";
      readonly reason: typeof LANDING_SKIP_REASON_NOT_PR;
    }
  | {
      readonly kind: "classified";
      readonly class: LandingClass;
      readonly reason?: LandingHeldReason;
      readonly action: LandingAction;
      readonly headSha: string;
      readonly verdict: MergeLandingVerdict;
      /** Open owner-gate sources when the class is gate. */
      readonly ownerGates: readonly string[];
      /** Failing gate ids (verdict refusal) when applicable. */
      readonly failingGateIds: readonly string[];
      /** Failing gate reasons parallel to the failing gate ids. */
      readonly failingGateReasons: readonly string[];
      /** Non-green check names when CI is not green. */
      readonly failingChecks: readonly string[];
      /** Unsettled finding ids when finding-open. */
      readonly findings: readonly string[];
    };

const OWNER_GATE_ID = "owner-gate" as const;

const verdictOf = (input: LandingEvaluationInput): MergeLandingVerdict =>
  input.verdict.ok
    ? {
        gateSet: input.verdict.gateSet,
        verifiedAt: input.verdict.verifiedAt,
        headSha: input.verdict.headSha,
        result: input.verdict.result,
      }
    : {
        gateSet: input.gateSet,
        verifiedAt: input.nowIso,
        headSha: input.headSha,
        result: "unavailable",
      };

/**
 * Classify one change at folded state `pr` from injected facts. Pure and
 * total: every fact is read from the input and no side effect exists.
 */
export const evaluateLandingClass = (
  input: LandingEvaluationInput,
): LandingClassification => {
  if (input.workflowState !== "pr") {
    return { kind: "skipped", reason: LANDING_SKIP_REASON_NOT_PR };
  }
  const verdict = verdictOf(input);
  const failingGateIds = input.verdict.ok ? [...(input.verdict.failingGateIds ?? [])] : [];
  const failingGateReasons = input.verdict.ok ? [...(input.verdict.failingGateReasons ?? [])] : [];
  const failingChecks = input.ci.ok ? [...(input.ci.failingChecks ?? [])] : [];
  const held = (
    reason: LandingHeldReason,
    extra: {
      readonly ownerGates?: readonly string[];
      readonly findings?: readonly string[];
    } = {},
  ): LandingClassification => ({
    kind: "classified",
    class: "held",
    reason,
    action: "hold",
    headSha: input.headSha,
    verdict,
    ownerGates: extra.ownerGates ?? [],
    failingGateIds,
    failingGateReasons,
    failingChecks,
    findings: extra.findings ?? [],
  });

  if (!input.ownerGates.ok) {
    return held("evidence-unavailable");
  }
  const ownerGateSources: string[] = [];
  if (input.ownerGates.openItemsOwnerGate === true) ownerGateSources.push("open-items");
  const addOns = ownerAddOnsOf({
    activeFlags: input.ownerGates.activeFlags ?? [],
    state: "pr" as WorkflowState,
    signedFlags: input.ownerGates.signedFlags ?? [],
    touchesMap: input.ownerGates.touchesMap === true,
  });
  for (const addOn of addOns.missing) ownerGateSources.push(`owner-addon:${addOn.key}`);
  for (const label of ownerAttentionLabels(input.ownerGates.trackerLabels ?? [])) {
    ownerGateSources.push(`tracker-label:${label}`);
  }
  const waiver = input.ownerGates.waiver;
  const waiverClears =
    waiver !== undefined && waiver.authorized && waiver.gateId === OWNER_GATE_ID;
  if (ownerGateSources.length > 0 && !waiverClears) {
    const gateIds = [...failingGateIds];
    const gateReasons = [...failingGateReasons];
    if (!gateIds.includes(OWNER_GATE_ID)) gateIds.push(OWNER_GATE_ID);
    for (const source of ownerGateSources) {
      if (!gateReasons.includes(source)) gateReasons.push(source);
    }
    return {
      kind: "classified",
      class: "gate",
      action: "wake",
      headSha: input.headSha,
      verdict,
      ownerGates: ownerGateSources,
      failingGateIds: gateIds,
      failingGateReasons: gateReasons,
      failingChecks,
      findings: [],
    };
  }
  if (!input.verdict.ok || !input.ci.ok || !input.findings.ok) {
    return held("evidence-unavailable");
  }
  const openFindings = definitionOfDoneOf(input.findings.findings).openFindings;
  if (openFindings.length > 0) {
    return held("finding-open", { findings: openFindings });
  }
  if (!input.ci.green) {
    return held("ci-not-green");
  }
  if (!input.verdict.ready) {
    return held("verdict-not-ready");
  }
  return {
    kind: "classified",
    class: "ready",
    action: "land",
    headSha: input.verdict.headSha,
    verdict,
    ownerGates: [],
    failingGateIds: [],
    failingGateReasons: [],
    failingChecks: [],
    findings: [],
  };
};
