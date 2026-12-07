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
