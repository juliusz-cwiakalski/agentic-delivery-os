/**
 * The `workflow` family (GH-436 F-4; DEC-09, DEC-11, DEC-23; AC-09, AC-19,
 * AC-20, AC-23).
 *
 * `status` and `next` are pure projections of the fold over the change's events;
 * `reopen` records one transition with its reason and commits the event log. The
 * state is never typed by an agent: a transition lands only through this family,
 * and the fold reads the change's own events (the delivered phase registry is a
 * read-side source for a change delivered under the retired family). Nothing is
 * interactive, and every write prints the state and the next allowed command.
 */

import {
  type BrandIdentity,
  type CapsuleAppendResult,
  type CapsuleEvent,
  type ContractDocument,
  FALLBACK_INVOCATION_CODE,
  type PhaseTransitionRecord,
  WORKFLOW_STATES,
} from "@delivery-os/core/contracts";
import {
  buildWorkflowNext,
  buildWorkflowStatus,
  isWorkflowReopenReason,
  type WorkflowTransition,
  workflowStateOf,
  workflowTransitionsFromRegistry,
  workflowTransitionsOf,
} from "@delivery-os/core/state";
import type { CommandDefinition } from "../index.js";
import {
  renderWorkflowNextText,
  renderWorkflowReopenText,
  renderWorkflowStatusText,
} from "../output/workflow-text.js";

/** One stored contract read; the same shape the contract and context families consume. */
export type WorkflowContractRead =
  | { readonly ok: true; readonly ref: string; readonly document: ContractDocument }
  | { readonly ok: false; readonly code: string; readonly detail: string };

/** One capsule read plus the events file a reopen commits. */
export type WorkflowEventsRead =
  | {
      readonly ok: true;
      readonly events: readonly CapsuleEvent[];
      readonly folder: string;
      readonly file: string;
    }
  | { readonly ok: false; readonly code: string; readonly detail: string };

/** The capsule bytes a refused reopen restores. */
export type WorkflowCapsuleSnapshot = {
  readonly folder: string;
  readonly bytes: string | undefined;
};

/** The admission verdict: a green preflight or the miss that blocks delivery. */
export type WorkflowAdmission =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly code: string;
      readonly detail: string;
      readonly finding?: string;
    };

/** Everything the `workflow` handlers read or write; all I/O is injected. */
export type WorkflowCommandRuntime = {
  readonly read: (changeRef: string) => WorkflowContractRead;
  readonly events: (changeRef: string) => WorkflowEventsRead;
  /** The delivered phase ledger, read only when the capsule carries no transition. */
  readonly legacyTransitions?: (changeRef: string) => readonly PhaseTransitionRecord[];
  readonly branch: () => Promise<string> | string;
  /**
   * The delivery guard (GH-436 DEC-15, AC-22): `workflow next` evaluates the
   * preflight again on the current base before it reports the delivery state,
   * and a miss blocks the transition with its `RFIND-`. Absent admits.
   */
  readonly admission?: (changeRef: string) => Promise<WorkflowAdmission> | WorkflowAdmission;
  /** The gating capsule append; a refusal is the command's refusal. */
  readonly append: (request: {
    readonly changeRef: string;
    readonly kind: "phase.transition";
    readonly writer: "phase";
    readonly eventKey: string;
    readonly payload: Readonly<Record<string, unknown>>;
  }) => CapsuleAppendResult;
  readonly snapshot?: (folder: string) => WorkflowCapsuleSnapshot;
  readonly restore?: (snapshot: WorkflowCapsuleSnapshot) => void;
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

const invocationFailure = (summary: string) => ({
  error: { kind: "fallback", code: FALLBACK_INVOCATION_CODE, summary },
});

const kindOf = (code: string): "change" | "state" | "commit" =>
  code.startsWith("state.") ? "state" : code.startsWith("commit.") ? "commit" : "change";

const refusalOf = (code: string, summary: string) => ({
  error: { kind: kindOf(code), code, summary },
});

/** The transitions the fold reads: the capsule's own, else the delivered registry's. */
const transitionsOf = (
  runtime: WorkflowCommandRuntime,
  changeRef: string,
  events: readonly CapsuleEvent[],
) => {
  const fromEvents = workflowTransitionsOf(events);
  if (fromEvents.length > 0 || runtime.legacyTransitions === undefined) return fromEvents;
  return workflowTransitionsFromRegistry(runtime.legacyTransitions(changeRef));
};

type Folded = {
  readonly read: Extract<WorkflowContractRead, { readonly ok: true }>;
  readonly events: Extract<WorkflowEventsRead, { readonly ok: true }>;
};

const foldInputs = (
  runtime: WorkflowCommandRuntime,
  changeRef: string,
):
  | {
      readonly ok: true;
      readonly value: Folded;
      readonly transitions: readonly WorkflowTransition[];
    }
  | { readonly ok: false; readonly code: string; readonly detail: string } => {
  const read = runtime.read(changeRef);
  if (!read.ok) return { ok: false, code: read.code, detail: read.detail };
  const events = runtime.events(changeRef);
  if (!events.ok) return { ok: false, code: events.code, detail: events.detail };
  return {
    ok: true,
    value: { read, events },
    transitions: transitionsOf(runtime, changeRef, events.events),
  };
};

const statusHandler = async (
  runtime: WorkflowCommandRuntime,
  positionals: readonly string[],
  brand: BrandIdentity,
): Promise<Record<string, unknown>> => {
  const changeRef = positionals[1];
  if (!isChangeRef(changeRef)) return invocationFailure("workflow status requires: status <ref>");
  const inputs = foldInputs(runtime, changeRef);
  if (!inputs.ok) return refusalOf(inputs.code, inputs.detail);
  const branch = await runtime.branch();
  const projection = buildWorkflowStatus({
    changeRef,
    document: inputs.value.read.document,
    events: inputs.value.events.events,
    binary: brand.binaryName,
    transitions: inputs.transitions,
    branch,
  });
  return {
    data: { arm: "workflow-status", ...projection, nextCommand: `workflow next ${changeRef}` },
  };
};

const nextHandler = async (
  runtime: WorkflowCommandRuntime,
  positionals: readonly string[],
  brand: BrandIdentity,
): Promise<Record<string, unknown>> => {
  const changeRef = positionals[1];
  if (!isChangeRef(changeRef)) {
    return invocationFailure("workflow next requires: next <ref>");
  }
  const inputs = foldInputs(runtime, changeRef);
  if (!inputs.ok) return refusalOf(inputs.code, inputs.detail);
  const next = buildWorkflowNext({
    changeRef,
    document: inputs.value.read.document,
    events: inputs.value.events.events,
    binary: brand.binaryName,
    transitions: inputs.transitions,
  });
  // The admission guard runs again before the delivery state is reported
  // (GH-436 DEC-15): a green preflight writes no artifact byte, a miss blocks
  // the transition with its RFIND-.
  if (next.state === "preflight" && runtime.admission !== undefined) {
    const admitted = await runtime.admission(changeRef);
    if (!admitted.ok) {
      const finding =
        admitted.finding === undefined ? "" : `; finding ${admitted.finding}`;
      return refusalOf(admitted.code, `${admitted.detail}${finding}`);
    }
  }
  return {
    data: {
      arm: "workflow-next",
      changeRef,
      ...next,
      nextCommand: `workflow status ${changeRef}`,
    },
  };
};

const reopenHandler = async (
  runtime: WorkflowCommandRuntime,
  positionals: readonly string[],
  flags: Readonly<Record<string, string | true>>,
): Promise<Record<string, unknown>> => {
  const changeRef = positionals[1];
  const state = positionals[2];
  if (!isChangeRef(changeRef) || state === undefined) {
    return invocationFailure(
      "workflow reopen requires: reopen <ref> <state> --reason RFIND-<nn>|VFACT-<nn>",
    );
  }
  const reason = typeof flags["--reason"] === "string" ? flags["--reason"] : undefined;
  if (reason === undefined || !isWorkflowReopenReason(reason)) {
    return invocationFailure(
      `the reopen reason is not an RFIND- or a VFACT- reference; next: workflow reopen ${changeRef} ${state} --reason RFIND-01`,
    );
  }
  const folded = workflowStateOf(state);
  if (folded === undefined || !(WORKFLOW_STATES as readonly string[]).includes(folded)) {
    return refusalOf(
      "change.schema.invalid",
      `the state ${state} is not one of ${WORKFLOW_STATES.join(", ")}`,
    );
  }
  const inputs = foldInputs(runtime, changeRef);
  if (!inputs.ok) return refusalOf(inputs.code, inputs.detail);
  const snapshot = runtime.snapshot?.(inputs.value.events.folder);
  const eventKey = `workflow-reopen:${changeRef}:${folded}:${reason}`;
  const landed = runtime.append({
    changeRef,
    kind: "phase.transition",
    writer: "phase",
    eventKey,
    payload: { phaseId: folded, operation: "reopen", outcome: "landed" },
  });
  if (!landed.ok) {
    if (snapshot !== undefined) runtime.restore?.(snapshot);
    return refusalOf(
      landed.code,
      `${landed.detail}${landed.retryable === true ? " (retryable)" : ""}`,
    );
  }
  const after = runtime.events(changeRef);
  if (!after.ok) return refusalOf(after.code, after.detail);
  const committed = await runtime.commit(
    [after.file],
    `chore(${changeRef}): reopen ${folded}`,
    `State: ${folded}\nReason: ${reason}`,
  );
  if (!committed.ok) {
    if (snapshot !== undefined) runtime.restore?.(snapshot);
    return refusalOf(committed.code, committed.detail);
  }
  return {
    data: {
      arm: "workflow-reopen",
      changeRef,
      state: folded,
      reason,
      appended: landed.appended,
      commitSha: committed.sha,
      nextCommand: `workflow next ${changeRef}`,
    },
  };
};

const VERBS = ["status", "next", "reopen"] as const;

/** Build the `workflow` command definition over the injected runtime. */
export const createWorkflowCommandDefinition = (
  runtime: WorkflowCommandRuntime,
): CommandDefinition => ({
  flags: ["--reason"],
  requiresValue: ["--reason"],
  positionals: { max: 3 },
  humanSuccess: true,
  humanText: (data) => {
    // The shape is read from the payload, so one family renders three verbs.
    const record =
      typeof data === "object" && data !== null ? (data as Record<string, unknown>) : {};
    return (
      renderWorkflowStatusText(data) ??
      renderWorkflowNextText(data) ??
      (record.arm === "workflow-reopen" ? renderWorkflowReopenText(data) : undefined)
    );
  },
  handler: ({ flags, positionals, brand }) => {
    const verb = positionals[0];
    if (verb === "status") return statusHandler(runtime, positionals, brand);
    if (verb === "next") return nextHandler(runtime, positionals, brand);
    if (verb === "reopen") return reopenHandler(runtime, positionals, flags);
    return invocationFailure(`workflow requires one of: ${VERBS.join(", ")}`);
  },
});
