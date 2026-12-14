/**
 * The workflow contract (GH-436 F-4; DEC-09, DEC-11, DEC-15, DEC-23;
 * design pack 12-deterministic-core).
 *
 * Runtime-neutral by construction: types plus `as const` data only. The state is
 * a fold over the change's events; a transition is recorded only when its guard
 * passes and is never typed by an agent. `workflow next` prints the folded state,
 * the phase and step, the agent, the bundle command and the guards.
 */

/** The workflow projection schema name, the stable part of its identity (DEC-09). */
export const WORKFLOW_SCHEMA_NAME = "delivery.workflow" as const;

/** The workflow projection schema version (DEC-09). */
export const WORKFLOW_SCHEMA_VERSION = "v1" as const;

/** The workflow projection schema identifier (DEC-09). */
export const WORKFLOW_SCHEMA_ID = `${WORKFLOW_SCHEMA_NAME}.${WORKFLOW_SCHEMA_VERSION}` as const;

/** The nine shipped lifecycle states, in declared order (12). */
export const WORKFLOW_STATES = [
  "intake",
  "contract",
  "preflight",
  "pre_code_read",
  "delivery",
  "review",
  "gates",
  "dod",
  "pr",
] as const;

/** One lifecycle state. */
export type WorkflowState = (typeof WORKFLOW_STATES)[number];

/** The agent each state hands control to (12). */
export const WORKFLOW_STATE_AGENTS = {
  intake: "pm",
  contract: "contract-author",
  preflight: "runner",
  pre_code_read: "readiness-reviewer",
  delivery: "coder",
  review: "reviewer",
  gates: "runner",
  dod: "pm",
  pr: "pr-manager",
} as const satisfies Readonly<Record<WorkflowState, string>>;

/**
 * The two recorded sources a state transition can come from (GH-436 AC-09,
 * AC-45; DEC-37): a capsule `phase.transition` event, or the delivered phase
 * registry a change in flight still carries. Capsule precedence is per state.
 */
export const WORKFLOW_TRANSITION_SOURCES = ["events", "registry"] as const;

/** One recorded transition source. */
export type WorkflowTransitionSource = (typeof WORKFLOW_TRANSITION_SOURCES)[number];

/**
 * The source a whole read discloses: one recorded source, or `mixed` when the
 * fold whose precedence merged both. The per-state map discloses each state's
 * source additively when the read is mixed.
 */
export type WorkflowStateSource = WorkflowTransitionSource | "mixed";

/** The per-state source of a mixed read, for the states that contribute. */
export type WorkflowStateSourceMap = Readonly<
  Partial<Record<WorkflowState, WorkflowTransitionSource>>
>;

/**
 * The two evidence kinds a delivery guard fact is read from (GH-436 AC-46,
 * AC-47; DEC-40): the lane's own step and handover events, or the authoritative
 * phase-level evidence — the pm-notes completion entry, its verified phase
 * commit, the declared path in the change's diff and the recorded
 * `system_spec_update` completion. A whole read discloses `mixed` when the three
 * delivery facts do not share one source.
 */
export const WORKFLOW_FACT_SOURCES = ["events", "phase-commits"] as const;

/** One evidence kind a delivery fact is read from, or `mixed`. */
export type WorkflowFactSource = (typeof WORKFLOW_FACT_SOURCES)[number] | "mixed";

/** The three delivery guard facts whose evidence source the envelope discloses. */
export const WORKFLOW_DELIVERY_FACTS = [
  "stepsComplete",
  "handoversConfirmed",
  "docsReconciled",
] as const;

/** One delivery guard fact. */
export type WorkflowDeliveryFact = (typeof WORKFLOW_DELIVERY_FACTS)[number];

/** The per-fact source of the three delivery facts, disclosed only where they differ. */
export type WorkflowFactSourceMap = Readonly<
  Partial<Record<WorkflowDeliveryFact, WorkflowFactSource>>
>;

/**
 * The guard facts a state's exit owes, named so one read surface can supply each
 * (AC-44; DEC-11). A fact is `true` when the read surface observed the condition
 * met, `false` when it observed it unmet, and absent when it could not observe
 * it at all. The producer never assumes a fact: an absent one leaves the guard
 * unknown and nothing is recorded.
 */
export const WORKFLOW_GUARD_FACTS = [
  "ticketBound",
  "diagnosisRecorded",
  "contractValidated",
  "lintPasses",
  "preflightPassed",
  "flagsConfirmed",
  "noMaterialFinding",
  "stepsComplete",
  "handoversConfirmed",
  "docsReconciled",
  "diffComplete",
  "noFurtherRound",
  "reviewVerdictStands",
  "gatesGreen",
  "criteriaProved",
  "findingsClosed",
  "ownerGatesCleared",
  "definitionOfDoneMet",
  "requestOpen",
] as const;

/** One guard fact a read surface supplies. */
export type WorkflowGuardFact = (typeof WORKFLOW_GUARD_FACTS)[number];

/**
 * The evidence surface one guard fact was read from (AC-47 additive disclosure):
 * the lane's events, the phase-level evidence (`phase-commits`) or a `mixed` read
 * of the two, the tracker, the contract, the change's diff, or the pm-notes
 * register.
 */
export type WorkflowGuardFactSource =
  | "events"
  | "phase-commits"
  | "mixed"
  | "tracker"
  | "contract"
  | "git"
  | "notes";

/**
 * One guard fact's observed value and the evidence it was read from (AC-47).
 * `reason` is one bounded line naming that evidence — the phase whose evidence is
 * missing, the path absent from the diff — never prose.
 */
export type WorkflowGuardFactObservation = {
  readonly id: WorkflowGuardFact;
  readonly met: boolean | "unknown";
  readonly source: WorkflowGuardFactSource;
  readonly reason: string;
};

/** The three shapes that parameterize the state set (15 part 3). */
export const WORKFLOW_SHAPES = ["light", "flagged", "phased"] as const;

/** One change shape. */
export type WorkflowShape = (typeof WORKFLOW_SHAPES)[number];

/**
 * The states a shape without the pre-code reading runs: the declared nine-state
 * order minus `pre_code_read`, derived so light can never transcribe a second
 * order or drift from it (AC-01).
 */
const WORKFLOW_STATES_WITHOUT_PRE_CODE_READ: readonly WorkflowState[] = WORKFLOW_STATES.filter(
  (state) => state !== "pre_code_read",
);

/**
 * The states each shape runs, in declared order (12, AC-01).
 *
 * The order is data, never a branch: light omits `pre_code_read`, so its coder
 * is the first reader; flagged and phased include it and stop there before
 * delivery.
 */
export const WORKFLOW_SHAPE_STATES = {
  light: WORKFLOW_STATES_WITHOUT_PRE_CODE_READ,
  flagged: WORKFLOW_STATES,
  phased: WORKFLOW_STATES,
} as const satisfies Readonly<Record<WorkflowShape, readonly WorkflowState[]>>;

/** The one tracker column each state mirrors (12). */
export const WORKFLOW_TRACKER_COLUMNS = {
  intake: "Planning",
  contract: "Planning",
  preflight: "Planning",
  pre_code_read: "Planning",
  delivery: "Delivery",
  review: "Review",
  gates: "Review",
  dod: "Review",
  pr: "Request open",
} as const satisfies Readonly<Record<WorkflowState, string>>;

/** The two reopen-reason prefixes a recorded reopen accepts (AC-23). */
export const WORKFLOW_REOPEN_REASON_PREFIXES = ["RFIND", "VFACT"] as const;

/** One accepted reopen-reason prefix. */
export type WorkflowReopenReasonPrefix = (typeof WORKFLOW_REOPEN_REASON_PREFIXES)[number];

/** The fields `workflow next` prints when the state needs no judgment (AC-20). */
export const WORKFLOW_NEXT_FIELDS = [
  "state",
  "phase",
  "step",
  "agent",
  "bundle",
  "guards",
] as const;

/** One field `workflow next` prints. */
export type WorkflowNextField = (typeof WORKFLOW_NEXT_FIELDS)[number];

/** The folded workflow status projection (12). */
export type WorkflowStatusProjection = {
  readonly schemaVersion: typeof WORKFLOW_SCHEMA_ID;
  readonly changeRef: string;
  readonly title: string;
  readonly shape: WorkflowShape;
  readonly flags: readonly string[];
  readonly state: WorkflowState;
  /** Where the fold read its transitions: `events`, `registry` or `mixed`. */
  readonly stateSource: WorkflowStateSource;
  /** The per-state source, present additively only on a mixed read. */
  readonly stateSources?: WorkflowStateSourceMap;
  /** Where the three delivery guard facts were read: `events`, `phase-commits` or `mixed`. */
  readonly factSource: WorkflowFactSource;
  /** The per-fact source, present additively only where the delivery facts differ. */
  readonly factSources?: WorkflowFactSourceMap;
  /** Each guard fact of the folded state's exit guard, with its evidence (AC-47, additive). */
  readonly facts?: readonly WorkflowGuardFactObservation[];
  readonly branch: string;
  readonly next: WorkflowNext;
};

/** The next-step answer; a judgment state names its question and options. */
export type WorkflowNext = {
  readonly state: WorkflowState;
  readonly phase?: string;
  readonly step?: string;
  readonly agent: string;
  readonly bundle?: string;
  readonly guards: readonly string[];
  /** Where the fold read its transitions: `events`, `registry` or `mixed`. */
  readonly stateSource: WorkflowStateSource;
  /** The per-state source, present additively only on a mixed read. */
  readonly stateSources?: WorkflowStateSourceMap;
  /** Where the three delivery guard facts were read: `events`, `phase-commits` or `mixed`. */
  readonly factSource: WorkflowFactSource;
  /** The per-fact source, present additively only where the delivery facts differ. */
  readonly factSources?: WorkflowFactSourceMap;
  /** Each guard fact of the folded state's exit guard, with its evidence (AC-47, additive). */
  readonly facts?: readonly WorkflowGuardFactObservation[];
  readonly judgment?: string;
  readonly options?: readonly string[];
};
