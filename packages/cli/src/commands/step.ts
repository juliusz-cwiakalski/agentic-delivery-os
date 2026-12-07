/**
 * The `step` family (GH-436 F-2; DEC-12, DEC-13; AC-08, AC-19, AC-26).
 *
 * `done` and `reopen` are the two verbs. A step's progress is an event over the
 * stable identifier `PH-<nn>-S<nn>`: the contract file is never edited, and the
 * append is gating (a refused append is the command's refusal, with the capsule
 * bytes restored so nothing survives a retry). Every landing commits the event
 * log through the delivered commit primitive and prints the folded state and the
 * next allowed command. Nothing is interactive.
 */

import {
  type CapsuleAppendResult,
  type CapsuleEvent,
  CONTRACT_DEFAULT_EXECUTOR,
  type ContractDocument,
  FALLBACK_INVOCATION_CODE,
  STEP_ROLES,
  type StepRole,
} from "@delivery-os/core/contracts";
import {
  buildStepDoneEvent,
  buildStepReopenEvent,
  foldStepState,
  isStepId,
  nextWorkflowStep,
} from "@delivery-os/core/state";
import type { CommandDefinition } from "../index.js";
import { renderStepDoneText, renderStepReopenText } from "../output/step-text.js";

/** One stored contract read; the same shape the contract and context families consume. */
export type StepContractRead =
  | { readonly ok: true; readonly ref: string; readonly document: ContractDocument }
  | { readonly ok: false; readonly code: string; readonly detail: string };

/** One capsule read plus the events file the landing commits. */
export type StepEventsRead =
  | {
      readonly ok: true;
      readonly events: readonly CapsuleEvent[];
      readonly folder: string;
      readonly file: string;
    }
  | { readonly ok: false; readonly code: string; readonly detail: string };

/** The capsule bytes a refused landing restores. */
export type StepCapsuleSnapshot = {
  readonly folder: string;
  readonly bytes: string | undefined;
};

/** Everything the `step` handlers read or write; all I/O is injected. */
export type StepCommandRuntime = {
  readonly read: (changeRef: string) => StepContractRead;
  readonly events: (changeRef: string) => StepEventsRead;
  /** The gating capsule append; a refusal is the command's refusal. */
  readonly append: (request: {
    readonly changeRef: string;
    readonly kind: "step.done" | "phase.transition";
    readonly writer: "step" | "phase";
    readonly eventKey: string;
    readonly payload: Readonly<Record<string, unknown>>;
  }) => CapsuleAppendResult;
  readonly snapshot?: (folder: string) => StepCapsuleSnapshot;
  readonly restore?: (snapshot: StepCapsuleSnapshot) => void;
  readonly commit: (
    files: readonly string[],
    subject: string,
    body?: string,
  ) => Promise<
    | { readonly ok: true; readonly sha: string }
    | { readonly ok: false; readonly code: string; readonly detail: string }
  >;
  readonly nowIso: () => string;
  readonly runId: string;
};

const CHANGE_REF = /^[A-Z][A-Z0-9]*-[0-9]+$/u;

const isChangeRef = (value: string | undefined): value is string =>
  value !== undefined && CHANGE_REF.test(value);

const stringFlag = (
  flags: Readonly<Record<string, string | true>>,
  name: string,
): string | undefined => {
  const value = flags[name];
  return typeof value === "string" ? value : undefined;
};

const invocationFailure = (summary: string) => ({
  error: { kind: "fallback", code: FALLBACK_INVOCATION_CODE, summary },
});

/** The domain kind a declared code belongs to, so the envelope classifies it. */
const kindOf = (code: string): "change" | "state" | "commit" =>
  code.startsWith("state.") ? "state" : code.startsWith("commit.") ? "commit" : "change";

const refusalOf = (code: string, summary: string) => ({
  error: { kind: kindOf(code), code, summary },
});

/** The next allowed command after a landing. */
const nextAfter = (
  changeRef: string,
  done: readonly string[],
  document: ContractDocument,
): string => {
  const position = nextWorkflowStep(document, done);
  return position === undefined
    ? `workflow next ${changeRef}`
    : `step done ${changeRef} ${position.step}`;
};

/** The phase a step belongs to, when the contract declares the step. */
const phaseOfDeclaredStep = (document: ContractDocument, step: string): string | undefined =>
  document.work.phases.find((phase) => phase.steps.some((entry) => entry.id === step))?.id;

/** The role a landing records: the flag, else the phase's executor, else the coder. */
const roleOf = (
  flags: Readonly<Record<string, string | true>>,
  document: ContractDocument,
  phaseId: string,
): StepRole | undefined => {
  const explicit = stringFlag(flags, "--role");
  if (explicit !== undefined) {
    return (STEP_ROLES as readonly string[]).includes(explicit)
      ? (explicit as StepRole)
      : undefined;
  }
  const phase = document.work.phases.find((entry) => entry.id === phaseId);
  const executor = phase?.executor ?? CONTRACT_DEFAULT_EXECUTOR;
  return (STEP_ROLES as readonly string[]).includes(executor) ? (executor as StepRole) : undefined;
};

/** One landing's outcome, appended only when the write is whole. */
const landingFailure = (result: Extract<CapsuleAppendResult, { readonly ok: false }>) =>
  refusalOf(result.code, `${result.detail}${result.retryable === true ? " (retryable)" : ""}`);

const doneHandler = async (
  runtime: StepCommandRuntime,
  flags: Readonly<Record<string, string | true>>,
  positionals: readonly string[],
): Promise<Record<string, unknown>> => {
  const changeRef = positionals[1];
  const step = positionals[2];
  if (!isChangeRef(changeRef) || step === undefined || !isStepId(step)) {
    return invocationFailure("step done requires: done <ref> <PH-nn-Snn> [--role <role>]");
  }
  const read = runtime.read(changeRef);
  if (!read.ok) return refusalOf(read.code, read.detail);
  const phaseId = phaseOfDeclaredStep(read.document, step);
  if (phaseId === undefined) {
    return refusalOf("change.schema.invalid", `the step ${step} is not declared by ${changeRef}`);
  }
  const role = roleOf(flags, read.document, phaseId);
  if (role === undefined) {
    return refusalOf(
      "change.schema.invalid",
      `the role is not one of ${STEP_ROLES.join(", ")}; next: step done ${changeRef} ${step} --role coder`,
    );
  }
  const before = runtime.events(changeRef);
  if (!before.ok) return refusalOf(before.code, before.detail);
  if (foldStepState(before.events).done.includes(step)) {
    return {
      data: {
        arm: "step",
        changeRef,
        step,
        phase: phaseId,
        status: "done",
        appended: false,
        alreadyDone: true,
        nextCommand: nextAfter(changeRef, foldStepState(before.events).done, read.document),
      },
    };
  }
  const built = buildStepDoneEvent({
    changeRef,
    step,
    role,
    events: before.events,
    ...(stringFlag(flags, "--session") === undefined
      ? {}
      : { session: stringFlag(flags, "--session") as string }),
  });
  if (!built.ok) return refusalOf(built.code, built.detail);
  const snapshot = runtime.snapshot?.(before.folder);
  const landed = runtime.append({
    changeRef,
    kind: "step.done",
    writer: "step",
    eventKey: built.request.eventKey,
    payload: built.request.payload,
  });
  if (!landed.ok) {
    if (snapshot !== undefined) runtime.restore?.(snapshot);
    return landingFailure(landed);
  }
  const after = runtime.events(changeRef);
  if (!after.ok) return refusalOf(after.code, after.detail);
  const committed = await runtime.commit(
    [after.file],
    `chore(${changeRef}): step done ${step}`,
    `Step: ${step}\nPhase: ${phaseId}\nRole: ${role}`,
  );
  if (!committed.ok) {
    if (snapshot !== undefined) runtime.restore?.(snapshot);
    return refusalOf(committed.code, committed.detail);
  }
  const done = foldStepState(after.events).done;
  return {
    data: {
      arm: "step",
      changeRef,
      step,
      phase: phaseId,
      status: "done",
      appended: landed.appended,
      commitSha: committed.sha,
      nextCommand: nextAfter(changeRef, done, read.document),
    },
  };
};

const reopenHandler = async (
  runtime: StepCommandRuntime,
  flags: Readonly<Record<string, string | true>>,
  positionals: readonly string[],
): Promise<Record<string, unknown>> => {
  const changeRef = positionals[1];
  const step = positionals[2];
  const reason = stringFlag(flags, "--reason");
  if (!isChangeRef(changeRef) || step === undefined || !isStepId(step)) {
    return invocationFailure("step reopen requires: reopen <ref> <PH-nn-Snn> --reason <text>");
  }
  if (reason === undefined || reason.trim().length === 0) {
    return invocationFailure("step reopen requires a non-empty --reason");
  }
  const read = runtime.read(changeRef);
  if (!read.ok) return refusalOf(read.code, read.detail);
  const phaseId = phaseOfDeclaredStep(read.document, step);
  if (phaseId === undefined) {
    return refusalOf("change.schema.invalid", `the step ${step} is not declared by ${changeRef}`);
  }
  const before = runtime.events(changeRef);
  if (!before.ok) return refusalOf(before.code, before.detail);
  if (!foldStepState(before.events).done.includes(step)) {
    return refusalOf(
      "change.schema.invalid",
      `the step ${step} is not done; next: step done ${changeRef} ${step}`,
    );
  }
  const built = buildStepReopenEvent({ changeRef, step, events: before.events });
  if (!built.ok) return refusalOf(built.code, built.detail);
  const snapshot = runtime.snapshot?.(before.folder);
  const landed = runtime.append({
    changeRef,
    kind: "phase.transition",
    writer: "phase",
    eventKey: built.request.eventKey,
    payload: built.request.payload,
  });
  if (!landed.ok) {
    if (snapshot !== undefined) runtime.restore?.(snapshot);
    return landingFailure(landed);
  }
  const after = runtime.events(changeRef);
  if (!after.ok) return refusalOf(after.code, after.detail);
  const committed = await runtime.commit(
    [after.file],
    `chore(${changeRef}): step reopen ${step}`,
    `Step: ${step}\nReason: ${reason}`,
  );
  if (!committed.ok) {
    if (snapshot !== undefined) runtime.restore?.(snapshot);
    return refusalOf(committed.code, committed.detail);
  }
  return {
    data: {
      arm: "step",
      changeRef,
      step,
      phase: phaseId,
      status: "pending",
      appended: landed.appended,
      commitSha: committed.sha,
      reason,
      nextCommand: `step done ${changeRef} ${step}`,
    },
  };
};

const VERBS = ["done", "reopen"] as const;

/** Build the `step` command definition over the injected runtime. */
export const createStepCommandDefinition = (runtime: StepCommandRuntime): CommandDefinition => ({
  flags: ["--role", "--reason", "--session"],
  requiresValue: ["--role", "--reason", "--session"],
  positionals: { max: 3 },
  humanSuccess: true,
  humanText: (data) => renderStepDoneText(data) ?? renderStepReopenText(data),
  handler: ({ flags, positionals }) => {
    const verb = positionals[0];
    if (verb === "done") return doneHandler(runtime, flags, positionals);
    if (verb === "reopen") return reopenHandler(runtime, flags, positionals);
    return invocationFailure(`step requires one of: ${VERBS.join(", ")}`);
  },
});
