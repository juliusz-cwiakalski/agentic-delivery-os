/**
 * The workflow fold and the next-step projection (GH-436 F-4; DEC-09, DEC-11,
 * DEC-15; AC-09, AC-20).
 *
 * The change's state is the fold over its events alone: a `phase.transition`
 * event records a state's completion or a reopen, and the current state is the
 * first state of the shape's order that has not completed. A step's position
 * comes from the same fold: the first declared step without a `step.done` event
 * in front of it. Nothing here reads a ledger, a clock or the filesystem.
 */
import {
  type CapsuleEvent,
  CONTRACT_DEFAULT_EXECUTOR,
  type ContractDocument,
  WORKFLOW_DELIVERY_FACTS,
  WORKFLOW_GUARD_FACTS,
  WORKFLOW_SCHEMA_ID,
  WORKFLOW_SHAPE_STATES,
  WORKFLOW_STATE_AGENTS,
  WORKFLOW_STATES,
  type WorkflowDeliveryFact,
  type WorkflowFactSource,
  type WorkflowFactSourceMap,
  type WorkflowGuardFact,
  type WorkflowGuardFactObservation,
  type WorkflowNext,
  type WorkflowShape,
  type WorkflowState,
  type WorkflowStateSource,
  type WorkflowStateSourceMap,
  type WorkflowStatusProjection,
  type WorkflowTransitionSource,
} from "#contracts";
import { capsulePhaseEventKey } from "./capsule.js";
import {
  definitionOfDoneOf,
  type DefinitionOfDoneObligation,
  type DefinitionOfDoneObligationView,
} from "./change-brief.js";
import { foldStepState, isStepId } from "./step-state.js";

/** The one operation a workflow transition records. */
export const WORKFLOW_OPERATIONS = ["complete", "reopen"] as const;

/** One recorded workflow transition. */
export type WorkflowTransition = {
  readonly phaseId: string;
  readonly operation: (typeof WORKFLOW_OPERATIONS)[number];
};

/** The lifecycle phase each shipped nine-state name stands for (12). */
export const WORKFLOW_LIFECYCLE_PHASE_STATES = {
  clarify_scope: "intake",
  specification: "contract",
  test_planning: "contract",
  delivery_planning: "contract",
  dor_check: "pre_code_read",
  delivery: "delivery",
  system_spec_update: "delivery",
  review_fix: "review",
  quality_gates: "gates",
  dod_check: "dod",
  pr_creation: "pr",
} as const satisfies Readonly<Record<string, WorkflowState>>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const text = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;

/** The nine-state name a phase identifier stands for, or `undefined`. */
export const workflowStateOf = (phaseId: string): WorkflowState | undefined => {
  if ((WORKFLOW_STATES as readonly string[]).includes(phaseId)) return phaseId as WorkflowState;
  return (WORKFLOW_LIFECYCLE_PHASE_STATES as Readonly<Record<string, WorkflowState>>)[phaseId];
};

/**
 * Read the workflow transitions from the change's events alone.
 *
 * A `phase.transition` event whose `phaseId` is a nine-state name (or one of the
 * delivered lifecycle phase names it maps from) is a state transition. An event
 * whose `phaseId` is a step identifier is a step reopen and belongs to the step
 * fold, never to the state fold.
 */
export const workflowTransitionsOf = (
  events: readonly CapsuleEvent[],
): readonly WorkflowTransition[] =>
  events.flatMap((event) => {
    if (event.kind !== "phase.transition" || !isRecord(event.payload)) return [];
    const phaseId = text(event.payload.phaseId);
    const operation = text(event.payload.operation);
    if (phaseId === undefined || operation === undefined) return [];
    if (isStepId(phaseId)) return [];
    if (!(WORKFLOW_OPERATIONS as readonly string[]).includes(operation)) return [];
    return workflowStateOf(phaseId) === undefined
      ? []
      : [{ phaseId, operation: operation as WorkflowTransition["operation"] }];
  });

/** The merged fold inputs: the transitions, the whole-read source and the per-state map. */
export type WorkflowTransitionMerge = {
  readonly transitions: readonly WorkflowTransition[];
  readonly stateSource: WorkflowStateSource;
  /** Present only on a mixed read: the source of each contributing state. */
  readonly stateSources?: WorkflowStateSourceMap;
};

/** Group transitions by their folded nine-state name, preserving each group's order. */
const transitionsByState = (
  transitions: readonly WorkflowTransition[],
): ReadonlyMap<WorkflowState, readonly WorkflowTransition[]> => {
  const grouped = new Map<WorkflowState, WorkflowTransition[]>();
  for (const transition of transitions) {
    const state = workflowStateOf(transition.phaseId);
    if (state === undefined) continue;
    const list = grouped.get(state);
    if (list === undefined) grouped.set(state, [transition]);
    else list.push(transition);
  }
  return grouped;
};

/**
 * Merge the legacy registry transitions with the capsule's own (GH-436 AC-09,
 * AC-45; DEC-37).
 *
 * Capsule precedence is per state: a state the capsule records (a completion, a
 * reopen, or both) takes the capsule's transitions and ignores the registry's
 * for that state, while a state the capsule does not record keeps the registry's
 * history. The order is deterministic — the declared nine-state order, and each
 * state's own recorded order within it — which is the order the fold reads, so a
 * registry-only change reports `registry`, an events-only change `events`, and a
 * read whose precedence used both `mixed` with the per-state map disclosed.
 * A `workflow reopen` in the capsule therefore retains the other states'
 * completions and makes the reopened state current instead of collapsing the
 * change to `intake`.
 */
export const mergeWorkflowTransitions = (
  registryTransitions: readonly WorkflowTransition[],
  eventTransitions: readonly WorkflowTransition[],
): WorkflowTransitionMerge => {
  const registryByState = transitionsByState(registryTransitions);
  const eventsByState = transitionsByState(eventTransitions);
  const transitions: WorkflowTransition[] = [];
  const stateSources: Partial<Record<WorkflowState, WorkflowTransitionSource>> = {};
  let usedEvents = false;
  let usedRegistry = false;
  for (const state of WORKFLOW_STATES) {
    const fromEvents = eventsByState.get(state);
    if (fromEvents !== undefined && fromEvents.length > 0) {
      transitions.push(...fromEvents);
      stateSources[state] = "events";
      usedEvents = true;
      continue;
    }
    const fromRegistry = registryByState.get(state);
    if (fromRegistry !== undefined && fromRegistry.length > 0) {
      transitions.push(...fromRegistry);
      stateSources[state] = "registry";
      usedRegistry = true;
    }
  }
  const stateSource: WorkflowStateSource =
    usedEvents && usedRegistry ? "mixed" : usedRegistry ? "registry" : "events";
  return {
    transitions,
    stateSource,
    ...(stateSource === "mixed" ? { stateSources } : {}),
  };
};

/** The phase count at which a change is phased, three or more (AC-01). */
const WORKFLOW_PHASED_PHASE_COUNT = 3;

/** Whether a stored decision carries the record it needed (AC-01). */
const decisionNeedsRecord = (document: ContractDocument): boolean =>
  document.decisions.taken.some(
    (decision) => typeof decision.record === "string" && decision.record.length > 0,
  );

/**
 * The shape a contract implies (15 part 3, AC-01): three or more phases first,
 * then an active flag, then a decision whose stored entry carries a record —
 * which needs the pre-code reading — and light otherwise.
 */
export const deriveWorkflowShape = (document: ContractDocument): WorkflowShape =>
  document.work.phases.length >= WORKFLOW_PHASED_PHASE_COUNT
    ? "phased"
    : document.flags.active.length > 0
      ? "flagged"
      : decisionNeedsRecord(document)
        ? "phased"
        : "light";

/** The folded workflow state and the states it records as completed. */
export type WorkflowFold = {
  readonly state: WorkflowState;
  readonly completed: readonly WorkflowState[];
};

/**
 * Fold the state over the recorded transitions.
 *
 * `complete` marks a state completed; `reopen` clears it, so the first
 * not-completed state of the shape's order is the state the change is in. A
 * shape that runs no `pre_code_read` skips it, and the last state stands when
 * every state has completed.
 */
export const foldWorkflowState = (
  shape: WorkflowShape,
  transitions: readonly WorkflowTransition[],
): WorkflowFold => {
  const order = WORKFLOW_SHAPE_STATES[shape];
  const completed = new Set<WorkflowState>();
  for (const transition of transitions) {
    const state = workflowStateOf(transition.phaseId);
    if (state === undefined) continue;
    if (transition.operation === "complete") completed.add(state);
    else completed.delete(state);
  }
  const state = order.find((entry) => !completed.has(entry)) ?? (order.at(-1) as WorkflowState);
  return { state, completed: [...completed] };
};

/**
 * How many completed transitions one state already records (the ordinal).
 *
 * A state counted through the fold's own transition reader, including a
 * lifecycle name that projects onto it, so a re-completion after a reopen
 * carries a distinct ordinal and never replays the earlier event key.
 */
export const completionCountOf = (events: readonly CapsuleEvent[], state: WorkflowState): number =>
  events.filter((event) => {
    if (event.kind !== "phase.transition" || !isRecord(event.payload)) return false;
    if (event.payload.operation !== "complete") return false;
    const phaseId = text(event.payload.phaseId);
    return phaseId !== undefined && workflowStateOf(phaseId) === state;
  }).length;

/** The one completion decision: append when the guard passes and the state is not complete. */
export type WorkflowCompletionPlan = {
  readonly state: WorkflowState;
  readonly evaluation: WorkflowGuardEvaluation;
  readonly ordinal: number;
  readonly alreadyComplete: boolean;
  readonly append: boolean;
};

/**
 * Plan the one completion the producer may record for the folded state.
 *
 * The rule is uniform: a guard that passes on a state the fold has not already
 * completed appends exactly one completion; a state already complete, and a red
 * or unknown guard, append nothing. The plan is pure; the caller owns the one
 * write path.
 */
export const planWorkflowCompletion = (input: {
  readonly state: WorkflowState;
  readonly completed: readonly WorkflowState[];
  readonly events: readonly CapsuleEvent[];
  readonly facts: WorkflowGuardFacts;
}): WorkflowCompletionPlan => {
  const evaluation = evaluateWorkflowGuard(input.state, input.facts);
  const alreadyComplete = input.completed.includes(input.state);
  return {
    state: input.state,
    evaluation,
    ordinal: completionCountOf(input.events, input.state),
    alreadyComplete,
    append: evaluation.verdict === "pass" && !alreadyComplete,
  };
};

/** The one append a passing guard records; nothing else is written here. */
export type WorkflowCompletionAppend = {
  readonly changeRef: string;
  readonly kind: "phase.transition";
  readonly writer: "phase";
  readonly eventKey: string;
  readonly payload: {
    readonly phaseId: string;
    readonly operation: "complete";
    readonly outcome: "landed";
  };
};

/**
 * Build the one `phase.transition` completion append for a passing guard
 * (AC-44). The payload carries the delivered v3 fields; the event time is never
 * set here, so the capsule runtime stamps it from the tool clock.
 */
export const buildWorkflowCompletionEvent = (input: {
  readonly changeRef: string;
  readonly state: WorkflowState;
  readonly ordinal: number;
}): WorkflowCompletionAppend => ({
  changeRef: input.changeRef,
  kind: "phase.transition",
  writer: "phase",
  eventKey: capsulePhaseEventKey({
    changeRef: input.changeRef,
    phaseId: input.state,
    operation: "complete",
    transitionId: `workflow-complete:${input.ordinal}`,
  }),
  payload: { phaseId: input.state, operation: "complete", outcome: "landed" },
});

/** One late flag confirmation's deterministic preflight reopen (GH-517 API-1). */
export type LateFlagConfirmationReopen = {
  readonly confirmationEventKey: string;
  readonly eventKey: string;
  readonly ordinal: number;
};

/**
 * The flags a revision-carrying `contract classify` confirmation names.
 *
 * A revision-less `change.classified` is the owner's gate signature
 * (`blockers answer --flag`): it closes a gate and signs the flag, and never
 * reopens preflight (GH-517 RFIND-12).
 */
const classifiedFlagsOf = (event: CapsuleEvent): readonly string[] => {
  if (event.kind !== "change.classified" || !isRecord(event.payload)) return [];
  if (typeof event.payload.revision !== "number") return [];
  const flags = event.payload.flags;
  if (Array.isArray(flags)) {
    return flags.filter((flag): flag is string => typeof flag === "string");
  }
  const flag = event.payload.flag;
  return typeof flag === "string" && flag.length > 0 ? [flag] : [];
};

/**
 * Plan the one preflight reopen a confirmation that landed after a recorded
 * preflight completion owes (GH-517 API-1, DEC-03).
 *
 * The delivered capsule payload is the only bytes written, and the event key is
 * derived from the confirmation's own event key, so a replay appends nothing.
 * The reason is carried by the landing commit body, never by the payload.
 */
export const planLateFlagConfirmationReopen = (input: {
  readonly changeRef: string;
  readonly events: readonly CapsuleEvent[];
}): LateFlagConfirmationReopen | undefined => {
  let completionIndex = -1;
  for (let index = input.events.length - 1; index >= 0; index -= 1) {
    const event = input.events[index];
    if (event === undefined || event.kind !== "phase.transition" || !isRecord(event.payload)) {
      continue;
    }
    if (event.payload.phaseId === "preflight" && event.payload.operation === "complete") {
      completionIndex = index;
      break;
    }
  }
  if (completionIndex < 0) return undefined;
  const late = input.events
    .slice(completionIndex + 1)
    .filter((event) => classifiedFlagsOf(event).length > 0);
  const confirmation = late.at(-1);
  if (confirmation === undefined) return undefined;
  const eventKey = capsulePhaseEventKey({
    changeRef: input.changeRef,
    phaseId: "preflight",
    operation: "reopen",
    transitionId: `flag-confirmed:${confirmation.eventKey}`,
  });
  if (input.events.some((event) => event.eventKey === eventKey)) return undefined;
  const ordinal = input.events.filter(
    (event) =>
      event.kind === "phase.transition" &&
      isRecord(event.payload) &&
      event.payload.phaseId === "preflight" &&
      event.payload.operation === "reopen",
  ).length;
  return { confirmationEventKey: confirmation.eventKey, eventKey, ordinal };
};

/** The one preflight reopen append the plan writes; nothing else is written. */
export const buildWorkflowReopenEvent = (input: {
  readonly changeRef: string;
  readonly eventKey: string;
}): {
  readonly changeRef: string;
  readonly kind: "phase.transition";
  readonly writer: "phase";
  readonly eventKey: string;
  readonly payload: {
    readonly phaseId: "preflight";
    readonly operation: "reopen";
    readonly outcome: "landed";
  };
} => ({
  changeRef: input.changeRef,
  kind: "phase.transition",
  writer: "phase",
  eventKey: input.eventKey,
  payload: { phaseId: "preflight", operation: "reopen", outcome: "landed" },
});

/** The phase and step the change stands on, with the executor that runs it. */
export type WorkflowStepPosition = {
  readonly phase: string;
  readonly step: string;
  readonly agent: string;
};

/** The first declared step with no landing, in contract order. */
export const nextWorkflowStep = (
  document: ContractDocument,
  done: readonly string[],
): WorkflowStepPosition | undefined => {
  const landed = new Set(done);
  for (const phase of document.work.phases) {
    for (const step of phase.steps) {
      if (landed.has(step.id)) continue;
      return { phase: phase.id, step: step.id, agent: phase.executor ?? CONTRACT_DEFAULT_EXECUTOR };
    }
  }
  return undefined;
};

/** The phase the next step belongs to, or the last declared phase. */
export const workflowPhaseOf = (
  document: ContractDocument,
  done: readonly string[],
): string | undefined => nextWorkflowStep(document, done)?.phase ?? document.work.phases.at(-1)?.id;

/** The guards a state's exit owes (12, the state table). */
export const WORKFLOW_STATE_GUARDS = {
  intake: [
    "a ticket is bound to the lane",
    "the diagnosis is recorded and the flags are confirmed",
  ],
  contract: ["the contract is validated and `lint change` passes"],
  preflight: [
    "every cited path, version, command and gate checks out",
    "every criterion, and every check of the ticket's typed block, has an obligation",
  ],
  pre_code_read: ["no material finding stands, or the PM or the CEO decides past the ceiling"],
  delivery: [
    "admission: the preflight is green on the current base and no reader round is open",
    "every step of every phase is done, each handover is confirmed, and the documents in docs: are reconciled",
  ],
  review: [
    "the diff is complete for the change",
    "no material finding stands and no further round is allowed",
  ],
  gates: [
    "the review verdict stands on the candidate",
    "the gates are green on the merge candidate",
  ],
  dod: [
    "the gates are green",
    "every criterion has a recorded proof, docs: is reconciled, every finding is closed, withdrawn or accepted, and every owner add-on gate is cleared",
  ],
  pr: [
    "the definition of done is met",
    "the request is open with its goal, criteria and flags",
    "every owner add-on gate is cleared",
  ],
} as const satisfies Readonly<Record<WorkflowState, readonly string[]>>;

export type { WorkflowGuardFact };
/**
 * The guard facts a state's exit owes (AC-44; DEC-11). The vocabulary lives in
 * the contracts tier; a fact is `true` when the read surface observed the
 * condition met, `false` when it observed it unmet, and absent when it could not
 * observe it at all. The producer never assumes a fact: an absent one leaves the
 * guard unknown and nothing is recorded.
 */
export { WORKFLOW_GUARD_FACTS };

/**
 * The one declarative guard table (12, the state table).
 *
 * Each state's exit guard is the set of facts it requires. The table is data,
 * never a branch: the same evaluation walks whichever facts a state names, so
 * the producer applies one rule to every state.
 */
export const WORKFLOW_STATE_GUARD_FACTS = {
  intake: ["ticketBound", "diagnosisRecorded"],
  contract: ["contractValidated", "lintPasses"],
  preflight: ["preflightPassed", "flagsConfirmed"],
  pre_code_read: ["noMaterialFinding"],
  delivery: ["stepsComplete", "handoversConfirmed", "docsReconciled"],
  review: ["diffComplete", "noFurtherRound"],
  gates: ["reviewVerdictStands", "gatesGreen"],
  dod: ["gatesGreen", "criteriaProved", "docsReconciled", "findingsClosed", "ownerGatesCleared"],
  pr: ["definitionOfDoneMet", "requestOpen", "ownerGatesCleared"],
} as const satisfies Readonly<Record<WorkflowState, readonly WorkflowGuardFact[]>>;

/** The fact values a read surface supplies for one evaluation. */
export type WorkflowGuardFacts = Partial<Record<WorkflowGuardFact, boolean>>;

/** The three verdicts a guard evaluation returns. */
export type WorkflowGuardVerdict = "pass" | "red" | "unknown";

/** The evaluation: a verdict and the facts still pending an observation. */
export type WorkflowGuardEvaluation = {
  readonly verdict: WorkflowGuardVerdict;
  readonly pending: readonly WorkflowGuardFact[];
};

/**
 * Evaluate one state's exit guard over the supplied facts.
 *
 * The rule is the same for every state: any required fact observed `false` is
 * red, an observation missing from every required fact is unknown, and only a
 * complete set observed `true` passes. A red or unknown guard appends nothing.
 */
export const evaluateWorkflowGuard = (
  state: WorkflowState,
  facts: WorkflowGuardFacts,
): WorkflowGuardEvaluation => {
  let red = false;
  const pending: WorkflowGuardFact[] = [];
  for (const fact of WORKFLOW_STATE_GUARD_FACTS[state]) {
    const value = facts[fact];
    if (value === false) red = true;
    else if (value === undefined) pending.push(fact);
  }
  return {
    verdict: red ? "red" : pending.length > 0 ? "unknown" : "pass",
    pending,
  };
};

/** The dod guard's criteria-proved observation over recorded obligation proofs. */
export type WorkflowCriteriaProvedObservation = {
  readonly criteriaProved: boolean;
  readonly reason: string;
  readonly obligations: readonly DefinitionOfDoneObligationView[];
  readonly unprovenObligations: readonly string[];
};

/**
 * Evaluate the workflow dod guard's `criteriaProved` fact (GH-438 AC-07).
 *
 * Every criterion must carry a proof obligation and every required obligation
 * must be a fresh PASS on the current merge candidate, tree and environment
 * with an available vault body and an attempted base leg, or an authorized
 * unexpired WAIVED exception. Every unproven obligation discloses its id and
 * reason, including an unattempted base leg with its reason.
 */
export const workflowCriteriaProvedOf = (input: {
  readonly document: ContractDocument;
  readonly obligations: readonly DefinitionOfDoneObligation[];
  readonly nowMs?: number;
}): WorkflowCriteriaProvedObservation => {
  const dod = definitionOfDoneOf([], {
    obligations: input.obligations,
    ...(input.nowMs === undefined ? {} : { nowMs: input.nowMs }),
  });
  const obligations = dod.obligations ?? [];
  const withoutObligation = input.document.criteria.filter(
    (criterion) =>
      !input.document.proofs.obligations.some(
        (obligation) => obligation.criterion === criterion.id,
      ),
  );
  const unproven = obligations.filter((obligation) => obligation.requiredForMerge && !obligation.proven);
  const unprovenObligations = unproven.map((obligation) => obligation.id);
  const criteriaProved =
    input.document.criteria.length === 0
      ? true
      : withoutObligation.length === 0 && (dod.criteriaProved ?? false);
  const describe = (obligation: DefinitionOfDoneObligationView): string => {
    const base =
      obligation.baseLeg.attempted
        ? ""
        : ` [base leg unattempted: ${obligation.baseLeg.reason ?? "the base leg was not attempted"}]`;
    return `${obligation.id} ${obligation.status}${obligation.reason === undefined ? "" : `: ${obligation.reason}`}${base}`;
  };
  const reason =
    input.document.criteria.length === 0
      ? "the contract declares no criterion"
      : withoutObligation.length > 0
        ? `criterion(s) without a proof obligation: ${withoutObligation.map((criterion) => criterion.id).join(", ")}${unproven.length === 0 ? "" : `; unproven obligation(s): ${unproven.map(describe).join("; ")}`}`
        : unproven.length === 0
          ? `every required obligation (${obligations.filter((obligation) => obligation.requiredForMerge).length}) is a fresh PASS or an authorized unexpired WAIVED exception on the merge candidate`
          : `unproven obligation(s): ${unproven.map(describe).join("; ")}`;
  return { criteriaProved, reason, obligations, unprovenObligations };
};

/**
 * The one disclosure the three delivery facts share (AC-47).
 *
 * Each fact names the evidence it was read from; when all three agree the
 * envelope discloses that one source, and when they differ it discloses `mixed`
 * with the per-fact map so a reader sees which fact came from where.
 */
export const workflowFactSourceOf = (
  sources: Readonly<Partial<Record<WorkflowDeliveryFact, WorkflowFactSource>>>,
): { readonly factSource: WorkflowFactSource; readonly factSources?: WorkflowFactSourceMap } => {
  const observed = WORKFLOW_DELIVERY_FACTS.flatMap((fact) => {
    const source = sources[fact];
    return source === undefined ? [] : [source];
  });
  if (observed.length === 0) return { factSource: "events" };
  const distinct = new Set(observed);
  const factSource =
    distinct.size === 1 ? (observed[0] as WorkflowFactSource) : ("mixed" as WorkflowFactSource);
  return factSource === "mixed" ? { factSource, factSources: sources } : { factSource };
};

/** The declared bundle command a state's agent reads. */
export const workflowBundleOf = (input: {
  readonly state: WorkflowState;
  readonly changeRef: string;
  readonly agent: string;
  readonly phase: string | undefined;
  readonly binary: string;
}): string | undefined => {
  const bundle = `${input.binary} context bundle`;
  if (input.state === "contract") return `${bundle} --for contract-author --ref ${input.changeRef}`;
  if (input.state === "pre_code_read") {
    return `${bundle} --for pre-code-reader --ref ${input.changeRef}`;
  }
  if (input.state === "delivery") {
    return `${bundle} --for ${input.agent}${input.phase === undefined ? "" : ` --phase ${input.phase}`}`;
  }
  if (input.state === "review") return `${bundle} --for reviewer --ref ${input.changeRef}`;
  // At gates the fold completes only over an accepted lifecycle outcome, so the
  // command a reader runs is the recorder, not a bundle read (GH-517 API-1).
  if (input.state === "gates") {
    return `${input.binary} verify gates ${input.changeRef} --quality-gates`;
  }
  if (input.state === "dod") return `${input.binary} brief change ${input.changeRef}`;
  if (input.state === "pr") return `${bundle} --for pr-manager`;
  // intake reads the ticket; the preflight prints its findings and reads nothing.
  return undefined;
};

/** The judgment a state needs, when it needs one (AC-20). */
export type WorkflowJudgment = {
  readonly question: string;
  readonly options: readonly string[];
};

/** The judgment question and options a state carries, or `undefined`. */
export const workflowJudgmentOf = (
  state: WorkflowState,
  changeRef: string,
  binary: string,
): WorkflowJudgment | undefined => {
  if (state === "review") {
    return {
      question: "the reviewer's verdict closes the round; the PM decides a contested finding",
      options: [
        `${binary} context bundle --for reviewer --ref ${changeRef}`,
        `${binary} review verdict ${changeRef} --round <n> --verdict pass|fail`,
        `${binary} blockers publish ${changeRef} --question "..." --default "..."`,
      ],
    };
  }
  if (state === "dod") {
    return {
      question: "the PM's definition-of-done judgment when the evidence is ambiguous",
      options: [
        `${binary} brief change ${changeRef}`,
        `${binary} verify change ${changeRef}`,
        `${binary} review finding list ${changeRef}`,
      ],
    };
  }
  if (state === "pre_code_read") {
    return {
      question:
        "the reader's round: no material finding stands, or the PM or the CEO decides past the ceiling",
      options: [
        `${binary} context bundle --for pre-code-reader --ref ${changeRef}`,
        `${binary} review finding list ${changeRef}`,
        `${binary} review rounds allowed ${changeRef}`,
      ],
    };
  }
  return undefined;
};

/** The inputs the fold and the next projection consume. */
export type WorkflowInput = {
  readonly changeRef: string;
  readonly document: ContractDocument;
  readonly events: readonly CapsuleEvent[];
  readonly binary: string;
  /**
   * The transitions the caller already resolved, when it reads more than one
   * source (the delivered phase registry for a change in flight). Absent means
   * the fold reads the capsule events alone.
   */
  readonly transitions?: readonly WorkflowTransition[];
  /** The whole-read source the caller resolved; absent reads `events`. */
  readonly stateSource?: WorkflowStateSource;
  /** The per-state source, supplied only when the read is mixed. */
  readonly stateSources?: WorkflowStateSourceMap;
  /**
   * The source of the three delivery guard facts, disclosed beside stateSource
   * (GH-436 AC-47). Absent reads `events`.
   */
  readonly factSource?: WorkflowFactSource;
  /** The per-fact source, supplied additively only when the delivery facts differ. */
  readonly factSources?: WorkflowFactSourceMap;
  /**
   * The observation of each guard fact, supplied additively by the read surface
   * (AC-47). Absent leaves the folded state's guard facts disclosed as unknown.
   */
  readonly factObservations?: readonly WorkflowGuardFactObservation[];
};

/** Project `workflow next` from the fold (AC-20). */
export const buildWorkflowNext = (input: WorkflowInput): WorkflowNext => {
  const shape = deriveWorkflowShape(input.document);
  const fold = foldWorkflowState(shape, input.transitions ?? workflowTransitionsOf(input.events));
  const steps = foldStepState(input.events);
  const position = nextWorkflowStep(input.document, steps.done);
  const phase = workflowPhaseOf(input.document, steps.done);
  // The plan's executor leads only while the change is in delivery; every other
  // state hands control to the agent the state table names.
  const agent =
    fold.state === "delivery" && position !== undefined
      ? position.agent
      : WORKFLOW_STATE_AGENTS[fold.state];
  const judgment = workflowJudgmentOf(fold.state, input.changeRef, input.binary);
  // The folded state's own exit guard is disclosed fact by fact (AC-47): each
  // required fact carries the value the read surface observed and one bounded
  // reason naming its evidence; a fact it could not observe reads unknown.
  const observedFacts = new Map(
    (input.factObservations ?? []).map((entry) => [entry.id, entry] as const),
  );
  const facts = WORKFLOW_STATE_GUARD_FACTS[fold.state].map((id) => {
    const observed = observedFacts.get(id);
    if (observed !== undefined) return observed;
    return {
      id,
      met: "unknown" as const,
      source:
        input.factSource === "phase-commits" ? ("phase-commits" as const) : ("events" as const),
      reason: "no observation was supplied for this fact",
    };
  });
  // The phase and the step name the plan's position only in delivery; a review
  // or a definition-of-done round reads the state and the judgment instead.
  // A lane whose delivery facts come from phase commits holds no step event, so
  // its ledger projection would contradict those met facts; the unbackfilled
  // position is suppressed rather than printed beside them (AC-47).
  const positionFromUnbackfilledLedger =
    input.factSource === "phase-commits" && steps.done.length === 0;
  const phaseShown =
    fold.state === "delivery" && !positionFromUnbackfilledLedger
      ? (position?.phase ?? phase)
      : undefined;
  const stepShown =
    fold.state === "delivery" && position !== undefined && !positionFromUnbackfilledLedger
      ? position.step
      : undefined;
  // A preflight whose active flags are not all confirmed records nothing and
  // names the confirmation command instead of the reader bundle (GH-517 API-1).
  const flagsUnconfirmed =
    fold.state === "preflight" &&
    facts.some((fact) => fact.id === "flagsConfirmed" && fact.met === false);
  const bundle = flagsUnconfirmed
    ? `${input.binary} contract classify ${input.changeRef} --confirm`
    : workflowBundleOf({
        state: fold.state,
        changeRef: input.changeRef,
        agent,
        phase: fold.state === "delivery" ? position?.phase : undefined,
        binary: input.binary,
      });
  const base = {
    state: fold.state,
    ...(phaseShown === undefined ? {} : { phase: phaseShown }),
    ...(stepShown === undefined ? {} : { step: stepShown }),
    agent,
    ...(bundle === undefined ? {} : { bundle }),
    guards: WORKFLOW_STATE_GUARDS[fold.state],
    stateSource: input.stateSource ?? "events",
    ...(input.stateSources === undefined ? {} : { stateSources: input.stateSources }),
    factSource: input.factSource ?? "events",
    ...(input.factSources === undefined ? {} : { factSources: input.factSources }),
    facts,
  };
  return judgment === undefined
    ? base
    : {
        ...base,
        judgment: judgment.question,
        options: judgment.options,
      };
};

/** Project `workflow status` from the same fold (DEC-09). */
export const buildWorkflowStatus = (
  input: WorkflowInput & { readonly branch: string },
): WorkflowStatusProjection => {
  const shape = deriveWorkflowShape(input.document);
  const next = buildWorkflowNext(input);
  return {
    schemaVersion: WORKFLOW_SCHEMA_ID,
    changeRef: input.changeRef,
    title: input.document.title,
    shape,
    flags: input.document.flags.active,
    state: foldWorkflowState(shape, input.transitions ?? workflowTransitionsOf(input.events)).state,
    stateSource: input.stateSource ?? "events",
    ...(input.stateSources === undefined ? {} : { stateSources: input.stateSources }),
    factSource: input.factSource ?? "events",
    ...(input.factSources === undefined ? {} : { factSources: input.factSources }),
    ...(next.facts === undefined ? {} : { facts: next.facts }),
    branch: input.branch,
    next,
  };
};

/** The one reason prefix a reopen accepts (AC-23; decision 74). */
export const WORKFLOW_REOPEN_REASON = "^(RFIND|VFACT)-[0-9]{2}$" as const;

/** Whether a reopen reason is an `RFIND-` or a `VFACT-` reference. */
export const isWorkflowReopenReason = (value: string): boolean =>
  new RegExp(WORKFLOW_REOPEN_REASON, "u").test(value);
