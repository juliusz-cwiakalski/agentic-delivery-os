/**
 * The step-state contract (GH-436 F-2; DEC-12, DEC-13; design pack 03-schemas,
 * 12-deterministic-core).
 *
 * Runtime-neutral by construction: types plus `as const` data only. A step's
 * done state is an event over the step identifier `PH-<nn>-S<nn>`; the contract
 * file is never edited for progress. The wire payload shape is declared once in
 * `./capsule.ts` (`step.done`); this module declares the step identity, the
 * executor roles and the evidence references a step carries.
 */
import type { CapsuleStepDonePayload } from "./capsule.js";

/** The step identifier grammar: `PH-<nn>-S<nn>` (DM-3, AC-F3-4). */
export const STEP_ID_PATTERN = "^PH-[0-9]{2}-S[0-9]{2}$" as const;

/** The phase prefix a step identifier carries (DM-3). */
export const STEP_PHASE_PREFIX = "PH-" as const;

/** The three roles a step may record; the phase-level executor vocabulary (DEC-18). */
export const STEP_ROLES = ["coder", "doc-syncer", "acceptance-author"] as const;

/** One role a step records. */
export type StepRole = (typeof STEP_ROLES)[number];

/** The folded step status: a step is pending until a `step.done` event lands. */
export const STEP_STATUSES = ["pending", "done"] as const;

/** One folded step status. */
export type StepStatus = (typeof STEP_STATUSES)[number];

/** The reference kinds a step's evidence may name (03-schemas, handover evidence). */
export const STEP_EVIDENCE_KINDS = ["test", "command", "file", "run", "review"] as const;

/** One evidence reference kind. */
export type StepEvidenceKind = (typeof STEP_EVIDENCE_KINDS)[number];

/** One bounded evidence reference: a digest, a size and a one-line summary. */
export type StepEvidenceReference = {
  readonly kind: StepEvidenceKind;
  readonly digest: string;
  readonly bytes: number;
  readonly runId: string;
  readonly summary: string;
};

/** The `step.done` event payload, declared once in the capsule contract. */
export type StepDonePayload = CapsuleStepDonePayload;

/** The folded step state a step view reads: the step, its phase and its status. */
export type StepState = {
  readonly step: string;
  readonly phase: string;
  readonly status: StepStatus;
  readonly role?: StepRole;
};

/** The host-local command telemetry schema identifier (GH-543 API-1, API-3). */
export const COMMAND_TELEMETRY_SCHEMA_ID = "delivery.command.telemetry.v1" as const;

/** The eight declared duration parts of one command telemetry record, in order. */
export const COMMAND_TELEMETRY_PARTS = [
  "admissionMs",
  "stepRecordMs",
  "stateWriteMs",
  "commitHooksMs",
  "commitLintMs",
  "signingMs",
  "remainderMs",
  "telemetryRecordMs",
] as const;

/** One command telemetry duration part. */
export type CommandTelemetryPart = (typeof COMMAND_TELEMETRY_PARTS)[number];

/** The eight non-negative integer duration parts of one command telemetry record. */
export type CommandTelemetryParts = Readonly<Record<CommandTelemetryPart, number>>;

/** The declared per-part step done latency bounds in milliseconds (GH-543 DEC-02). */
export const STEP_DONE_PART_BOUNDS_MS = {
  admissionMs: 2000,
  stepRecordMs: 2000,
  stateWriteMs: 6000,
  commitHooksMs: 0,
  commitLintMs: 15000,
  signingMs: 0,
  remainderMs: 3000,
  telemetryRecordMs: 1000,
} as const satisfies CommandTelemetryParts;

/** The declared total step done latency bound: the sum of the eight parts, below 30000 ms. */
export const STEP_DONE_TOTAL_BOUND_MS = 29000 as const;

/** The per-acquisition step done fence wait bound within the state write bound. */
export const STEP_DONE_FENCE_WAIT_MS = 2500 as const;

/** One `delivery.command.telemetry.v1` record: the eight parts, bounds and breaches. */
export type CommandTelemetryRecord = {
  readonly schemaId: typeof COMMAND_TELEMETRY_SCHEMA_ID;
  readonly command: string;
  readonly changeRef: string;
  readonly step: string;
  readonly phase: string;
  readonly recordedAt: string;
  readonly totalMs: number;
  readonly parts: CommandTelemetryParts;
  readonly bounds: CommandTelemetryParts & { readonly totalMs: number };
  readonly breaches: readonly string[];
};
