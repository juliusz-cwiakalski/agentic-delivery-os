/**
 * The step-state fold and the step write seam (GH-436 F-2; DEC-12, DEC-13;
 * AC-08, AC-26).
 *
 * A step's progress is an event over the stable identifier `PH-<nn>-S<nn>`,
 * never an edit of the change contract. A `step.done` event marks the step done;
 * a `phase.transition` event over the same identifier with operation `reopen`
 * marks it pending again, so the identifier is stable across the cycle. The
 * module is pure: events in, state out, and the caller supplies the clock
 * through the append request the tool stamps.
 */
import {
  type CapsuleEvent,
  type CapsuleEventKind,
  type CapsulePayload,
  type CapsuleStepDonePayload,
  type CapsuleWriter,
  COMMAND_TELEMETRY_PARTS,
  COMMAND_TELEMETRY_SCHEMA_ID,
  type CommandTelemetryParts,
  type CommandTelemetryRecord,
  STEP_DONE_PART_BOUNDS_MS,
  STEP_DONE_TOTAL_BOUND_MS,
  STEP_ID_PATTERN,
  STEP_ROLES,
  type StepRole,
} from "#contracts";
import { callerTimeRefusal, deriveCapsuleEventKey } from "./capsule.js";

/** The step identifier grammar, compiled once. */
const STEP_ID = new RegExp(STEP_ID_PATTERN, "u");

/** Whether a token is a step identifier (DM-3). */
export const isStepId = (value: string): boolean => STEP_ID.test(value);

/** The phase prefix a step identifier carries: `PH-01-S03` -> `PH-01`. */
export const phaseOfStep = (step: string): string => step.slice(0, step.indexOf("-S"));

/** The step identifiers a contract declares, in declaration order. */
export const declaredStepIds = (
  phases: readonly { readonly steps: readonly { readonly id: string }[] }[],
): readonly string[] => phases.flatMap((phase) => phase.steps.map((step) => step.id));

/** One folded step: its phase, its status and the role that recorded the landing. */
export type StepFoldEntry = {
  readonly step: string;
  readonly phase: string;
  readonly status: "pending" | "done";
  readonly role?: StepRole;
};

/** The folded step set over one change's events. */
export type StepFold = {
  readonly steps: readonly StepFoldEntry[];
  readonly done: readonly string[];
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const text = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;

/** The step identifier a `phase.transition` event reopens, when it names one. */
const reopenedStepOf = (event: CapsuleEvent): string | undefined => {
  if (event.kind !== "phase.transition") return undefined;
  if (!isRecord(event.payload)) return undefined;
  if (event.payload.operation !== "reopen") return undefined;
  const phaseId = text(event.payload.phaseId);
  return phaseId !== undefined && isStepId(phaseId) ? phaseId : undefined;
};

/**
 * Fold the step state over the change's events alone (AC-08, AC-09).
 *
 * Events are read in log order, so a reopen after a done leaves the step
 * pending and a later done marks it done again. The output is sorted by the
 * step identifier, which is stable across the cycle.
 */
export const foldStepState = (events: readonly CapsuleEvent[]): StepFold => {
  const status = new Map<string, StepFoldEntry>();
  const touch = (step: string): StepFoldEntry => {
    const existing = status.get(step);
    if (existing !== undefined) return existing;
    const created: StepFoldEntry = { step, phase: phaseOfStep(step), status: "pending" };
    status.set(step, created);
    return created;
  };
  for (const event of events) {
    if (event.kind === "step.done" && isRecord(event.payload)) {
      const step = text(event.payload.step);
      if (step === undefined || !isStepId(step)) continue;
      const role = text(event.payload.role);
      const entry = touch(step);
      status.set(step, {
        step,
        phase: text(event.payload.phase) ?? entry.phase,
        status: "done",
        ...(role !== undefined && (STEP_ROLES as readonly string[]).includes(role)
          ? { role: role as StepRole }
          : {}),
      });
      continue;
    }
    const reopened = reopenedStepOf(event);
    if (reopened !== undefined) {
      const entry = touch(reopened);
      status.set(reopened, { step: reopened, phase: entry.phase, status: "pending" });
    }
  }
  const steps = [...status.values()].sort((left, right) =>
    left.step < right.step ? -1 : left.step > right.step ? 1 : 0,
  );
  return {
    steps,
    done: steps.filter((entry) => entry.status === "done").map((entry) => entry.step),
  };
};

/** How many `done` events one step already carries (the event-key ordinal). */
export const doneCountOf = (events: readonly CapsuleEvent[], step: string): number =>
  events.filter(
    (event) => event.kind === "step.done" && isRecord(event.payload) && event.payload.step === step,
  ).length;

/** How many reopen events one step already carries (the event-key ordinal). */
export const reopenCountOf = (events: readonly CapsuleEvent[], step: string): number =>
  events.filter((event) => reopenedStepOf(event) === step).length;

/** One append the step family builds; the time is never caller-supplied. */
export type StepEventRequest = {
  readonly changeRef: string;
  readonly kind: CapsuleEventKind;
  readonly writer: CapsuleWriter;
  readonly eventKey: string;
  readonly payload: CapsulePayload;
  /** A time from outside the tool; refused by `buildStepEvent`. */
  readonly occurredAt?: string;
};

/** The built append, or the declared refusal. */
export type StepEventBuild =
  | { readonly ok: true; readonly request: StepEventRequest }
  | { readonly ok: false; readonly code: string; readonly detail: string };

/** Build the `step.done` append for one landing. */
export const buildStepDoneEvent = (input: {
  readonly changeRef: string;
  readonly step: string;
  readonly role: StepRole;
  readonly session?: string;
  readonly events: readonly CapsuleEvent[];
  readonly occurredAt?: string;
}): StepEventBuild => {
  const refused = callerTimeRefusal(input.occurredAt);
  if (refused !== undefined) return { ok: false, code: refused.code, detail: refused.detail };
  if (!isStepId(input.step)) {
    return {
      ok: false,
      code: "change.schema.invalid",
      detail: `the step ${input.step} is not a PH-<nn>-S<nn> identifier`,
    };
  }
  const payload: CapsuleStepDonePayload = {
    step: input.step,
    phase: phaseOfStep(input.step),
    role: input.role,
    ...(input.session === undefined ? {} : { session: input.session }),
  };
  return {
    ok: true,
    request: {
      changeRef: input.changeRef,
      kind: "step.done",
      writer: "step",
      eventKey: deriveCapsuleEventKey([
        input.changeRef,
        "step.done",
        input.step,
        String(doneCountOf(input.events, input.step)),
      ]),
      payload,
    },
  };
};

/** Build the `step.reopen` append: a `phase.transition` over the step identifier. */
export const buildStepReopenEvent = (input: {
  readonly changeRef: string;
  readonly step: string;
  readonly events: readonly CapsuleEvent[];
  readonly occurredAt?: string;
}): StepEventBuild => {
  const refused = callerTimeRefusal(input.occurredAt);
  if (refused !== undefined) return { ok: false, code: refused.code, detail: refused.detail };
  if (!isStepId(input.step)) {
    return {
      ok: false,
      code: "change.schema.invalid",
      detail: `the step ${input.step} is not a PH-<nn>-S<nn> identifier`,
    };
  }
  return {
    ok: true,
    request: {
      changeRef: input.changeRef,
      kind: "phase.transition",
      writer: "phase",
      eventKey: deriveCapsuleEventKey([
        input.changeRef,
        "step.reopen",
        input.step,
        String(reopenCountOf(input.events, input.step)),
      ]),
      payload: { phaseId: input.step, operation: "reopen", outcome: "landed" },
    },
  };
};

/** One command telemetry record build: the eight parts and the identity fields. */
export type CommandTelemetryRecordInput = {
  readonly command: string;
  readonly changeRef: string;
  readonly step: string;
  readonly phase: string;
  readonly recordedAt: string;
  readonly parts: CommandTelemetryParts;
};

/**
 * Evaluate the declared step done bounds over a parts split and its total.
 *
 * Every part over its declared bound is listed in declaration order, and
 * `totalMs` is listed last when it exceeds the declared total bound.
 */
export const evaluateCommandTelemetryBreaches = (
  parts: CommandTelemetryParts,
  totalMs: number,
): readonly string[] => {
  const breaches: string[] = [];
  for (const part of COMMAND_TELEMETRY_PARTS) {
    if (parts[part] > STEP_DONE_PART_BOUNDS_MS[part]) breaches.push(part);
  }
  if (totalMs > STEP_DONE_TOTAL_BOUND_MS) breaches.push("totalMs");
  return breaches;
};

/** Build one pure `delivery.command.telemetry.v1` record from its parts. */
export const buildCommandTelemetryRecord = (
  input: CommandTelemetryRecordInput,
): CommandTelemetryRecord => {
  const totalMs = COMMAND_TELEMETRY_PARTS.reduce((sum, part) => sum + input.parts[part], 0);
  return {
    schemaId: COMMAND_TELEMETRY_SCHEMA_ID,
    command: input.command,
    changeRef: input.changeRef,
    step: input.step,
    phase: input.phase,
    recordedAt: input.recordedAt,
    totalMs,
    parts: input.parts,
    bounds: { ...STEP_DONE_PART_BOUNDS_MS, totalMs: STEP_DONE_TOTAL_BOUND_MS },
    breaches: evaluateCommandTelemetryBreaches(input.parts, totalMs),
  };
};
