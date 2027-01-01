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
  acceptancePhaseOrderInputOf,
  acceptanceStepOrderViolation,
  buildCommandTelemetryRecord,
  buildCompactionTelemetryRecord,
  buildMessageContext,
  buildStepDoneEvent,
  buildStepReopenEvent,
  draftHandover,
  emitHandoverDocument,
  emptyHandoverDocument,
  evaluateCompactionPolicy,
  foldStepState,
  handoverDocumentBytes,
  handoverDocumentOverBound,
  handoverEntryBytes,
  handoverEntryOf,
  handoverEntryOverBound,
  isCompactionPolicyActive,
  isHandoverPhase,
  isStepId,
  messageMetaOf,
  nextWorkflowStep,
  normalizeCompactionUsageObservation,
  parseHandoverEntryValue,
  stepDonePayload,
  unrecordedEvidenceRuns,
  withHandoverEntry,
  workflowTransitionPayload,
} from "@delivery-os/core";
import type {
  CommandTelemetryParts,
  CommandTelemetryRecord,
  CompactionBoundaryReason,
  CompactionBoundarySeam,
  CompactionDirective,
  CompactionPolicySettings,
  CompactionPort,
  CompactionPortInvocation,
  CompactionScope,
  CompactionTelemetryRecord,
  CompactionTelemetrySink,
  CompactionUsageInput,
  CompactionUsageObservation,
  MessageContext,
  MessageMeta,
} from "@delivery-os/core/contracts";
import {
  type CapsuleAppendResult,
  type CapsuleEvent,
  CONTRACT_DEFAULT_EXECUTOR,
  type ContractDocument,
  FALLBACK_INVOCATION_CODE,
  HANDOVER_ENTRY_MAX_BYTES,
  type HandoverDocument,
  type HandoverEntry,
  STEP_ROLES,
  type StateSafeLocation,
  type StepRole,
} from "@delivery-os/core/contracts";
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

/** One stored handover read: the file, its committed bytes and the parsed document. */
export type StepHandoverRead =
  | {
      readonly ok: true;
      readonly folder: string;
      readonly file: string;
      readonly bytes?: string;
      readonly document?: HandoverDocument;
    }
  | { readonly ok: false; readonly code: string; readonly detail: string };

/** The confirmed entry file the executor writes and `step done --handover` reads. */
export type StepHandoverEntryRead =
  | { readonly ok: true; readonly value: unknown }
  | { readonly ok: false; readonly code: string; readonly detail: string };

/** One handover-store write or its declared refusal. */
export type StepHandoverWriteResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly code: string; readonly detail: string };

/** The handover store the `step` family reads and lands through (DEC-03). */
export type StepHandoverStore = {
  readonly read: (changeRef: string) => StepHandoverRead;
  /** Read and parse the confirmed entry file the executor names with `--handover`. */
  readonly readEntry: (path: string) => StepHandoverEntryRead;
  /** Write the document atomically under the change folder. */
  readonly write: (input: {
    readonly file: string;
    readonly bytes: string;
  }) => StepHandoverWriteResult;
  /** Restore a document's pre-write bytes (deleting it when it did not exist). */
  readonly restore: (input: { readonly file: string; readonly bytes: string | undefined }) => void;
};

/** The host-local command telemetry recorder the production composition injects. */
export type StepCommandTelemetryRecorder = {
  readonly append: (record: CommandTelemetryRecord) =>
    | { readonly ok: true; readonly path?: string }
    | {
        readonly ok: false;
        readonly code?: string;
        readonly detail: string;
        readonly path?: string;
      };
};

/** Timing facts a commit passes back to the step done latency split. */
export type StepCommitTiming = {
  readonly stateWriteMs?: number;
  readonly commitLintMs?: number;
};

/** Per-call commit options: step done defers commit telemetry and observes timings. */
export type StepCommitOptions = {
  readonly deferTelemetry?: boolean;
  readonly observeTiming?: (timing: StepCommitTiming) => void;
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
  /** The handover store the last step's entry lands in (DEC-03); absent = uncomposed. */
  readonly handover?: StepHandoverStore;
  /**
   * The delivery guard (GH-436 DEC-15, AC-22): the first step write refuses
   * while the admission preflight is red. Absent admits.
   */
  readonly admission?: (changeRef: string) =>
    | Promise<
        | { readonly ok: true }
        | {
            readonly ok: false;
            readonly code: string;
            readonly detail: string;
            readonly finding?: string;
          }
      >
    | { readonly ok: true }
    | {
        readonly ok: false;
        readonly code: string;
        readonly detail: string;
        readonly finding?: string;
      };
  readonly commit: (
    files: readonly string[],
    message: string | MessageContext,
    body?: string,
    options?: StepCommitOptions,
  ) => Promise<
    | { readonly ok: true; readonly sha: string }
    | {
        readonly ok: false;
        readonly code: string;
        readonly detail: string;
        readonly location?: StateSafeLocation;
      }
  >;
  readonly nowIso: () => string;
  /** Optional millisecond clock for the command telemetry split; absent yields zero. */
  readonly nowMs?: () => number;
  /** Optional host-local command telemetry recorder; absent discloses recorded false. */
  readonly commandTelemetry?: StepCommandTelemetryRecorder;
  readonly runId: string;
  /** The tool identity the context carries; absent reads the product default. */
  readonly messageMeta?: () => MessageMeta;
  /** The optional compaction boundary seam; absence preserves base behavior. */
  readonly compaction?: CompactionBoundarySeam;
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

const refusalOf = (code: string, summary: string, location?: StateSafeLocation) => ({
  error: {
    kind: kindOf(code),
    code,
    summary,
    ...(location === undefined ? {} : { location }),
  },
});

/** The tool identity: the composition's brand, else the product default. */
const metaOf = (runtime: StepCommandRuntime): MessageMeta =>
  runtime.messageMeta?.() ?? messageMetaOf({ toolName: "", toolVersion: "0.0.0" });

/** The change facts every step context carries. */
const changeOf = (document: ContractDocument) => ({
  ref: document.changeRef,
  title: document.title,
  changeType: document.changeType ?? "feat",
  revision: document.revision,
  ...(document.milestone === undefined ? {} : { milestone: document.milestone }),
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

const seamScopeOf = (
  seam: CompactionBoundarySeam | undefined,
): { readonly profile?: string; readonly model?: string } => ({
  ...(seam?.scope?.profile === undefined ? {} : { profile: seam.scope.profile }),
  ...(seam?.scope?.model === undefined ? {} : { model: seam.scope.model }),
});

const resolveCompactionPolicyFor = (
  seam: CompactionBoundarySeam | undefined,
  scope: CompactionScope,
):
  | { readonly ok: true; readonly policy?: CompactionPolicySettings }
  | { readonly ok: false; readonly code: string; readonly summary: string } => {
  if (seam === undefined) return { ok: true };
  try {
    const resolved = seam.resolvePolicy(scope);
    if (!resolved.ok) {
      return {
        ok: false,
        code: resolved.error.code,
        summary: resolved.error.key ?? "the compaction policy refused this scope",
      };
    }
    return { ok: true, policy: resolved.value };
  } catch {
    return {
      ok: false,
      code: "config.value.invalid",
      summary: "the compaction policy resolver failed",
    };
  }
};

const observeCompactionUsageFor = async (
  seam: CompactionBoundarySeam,
  input: CompactionUsageInput,
): Promise<CompactionUsageObservation> => {
  const observer = seam.observeUsage;
  if (observer === undefined) return { observed: false };
  try {
    const raw =
      typeof observer === "function" ? await observer(input) : await observer.observe(input);
    return normalizeCompactionUsageObservation(raw);
  } catch {
    return { observed: false };
  }
};

const invokeCompactionPortFor = async (
  port: CompactionPort,
  invocation: CompactionPortInvocation,
): Promise<void> => {
  try {
    if (typeof port === "function") await port(invocation);
    else await port.invoke(invocation);
  } catch {
    // A port failure is non-gating: the boundary command outcome stands.
  }
};

const emitCompactionTelemetryFor = async (
  sink: CompactionTelemetrySink,
  record: CompactionTelemetryRecord,
): Promise<void> => {
  try {
    if (typeof sink === "function") await sink(record);
    else await sink.append(record);
  } catch {
    // A telemetry append failure is non-gating: the command outcome stands.
  }
};

const evaluateCompactionBoundaryFor = async (options: {
  readonly seam: CompactionBoundarySeam | undefined;
  readonly policy: CompactionPolicySettings | undefined;
  readonly changeRef: string;
  readonly boundary: CompactionBoundaryReason;
  readonly scope: CompactionScope;
  readonly nowIso: () => string;
}): Promise<CompactionDirective | undefined> => {
  const { seam, policy, changeRef, boundary, scope, nowIso } = options;
  if (seam === undefined || policy === undefined) return undefined;
  if (!isCompactionPolicyActive(policy, boundary)) return undefined;
  const observation = await observeCompactionUsageFor(seam, {
    changeRef,
    boundary,
    scope,
    softLimitTokens: policy.softLimitTokens,
  });
  const decision = evaluateCompactionPolicy({
    changeRef,
    policy,
    boundary,
    scope,
    observation,
    portAttached: seam.port !== undefined,
  });
  if (!decision.triggered) return undefined;
  if (decision.outcome === "port-invoked") {
    if (seam.port !== undefined) await invokeCompactionPortFor(seam.port, decision.invocation);
  }
  if (seam.telemetry !== undefined) {
    const record = buildCompactionTelemetryRecord({
      changeRef,
      reason: boundary,
      outcome: decision.outcome,
      currentTokens: decision.currentTokens,
      softLimit: decision.softLimit,
      scope,
      occurredAt: nowIso(),
    });
    await emitCompactionTelemetryFor(seam.telemetry, record);
  }
  return decision.outcome === "directive" ? decision.directive : undefined;
};

const readClockMs = (runtime: StepCommandRuntime): number => {
  const value = runtime.nowMs?.();
  return value !== undefined && Number.isFinite(value) ? Math.trunc(value) : 0;
};

const elapsedMsBetween = (start: number, end: number): number => {
  const elapsed = end - start;
  return Number.isFinite(elapsed) && elapsed > 0 ? Math.trunc(elapsed) : 0;
};

const appendCommandTelemetry = (
  runtime: StepCommandRuntime,
  record: CommandTelemetryRecord,
): { readonly recorded: boolean; readonly disclosure?: string } => {
  const recorder = runtime.commandTelemetry;
  if (recorder === undefined) {
    return {
      recorded: false,
      disclosure: "command telemetry record was not written: recorder not configured",
    };
  }
  try {
    const appended = recorder.append(record);
    if (appended.ok) return { recorded: true };
    return {
      recorded: false,
      disclosure: `command telemetry record was not written: ${appended.code ?? "command.telemetry.invalid"}`,
    };
  } catch {
    return {
      recorded: false,
      disclosure: "command telemetry record was not written: unexpected failure",
    };
  }
};

/** The additive response telemetry object: the record plus recorded/disclosure. */
const telemetryResponseOf = (
  record: CommandTelemetryRecord,
  recorded: { readonly recorded: boolean; readonly disclosure?: string },
): Record<string, unknown> => ({
  ...record,
  recorded: recorded.recorded,
  ...(recorded.disclosure === undefined ? {} : { disclosure: recorded.disclosure }),
});

const doneHandler = async (
  runtime: StepCommandRuntime,
  flags: Readonly<Record<string, string | true>>,
  positionals: readonly string[],
): Promise<Record<string, unknown>> => {
  const startedAt = readClockMs(runtime);
  /**
   * Build the eight-part record after the totalMs snapshot and append it
   * best-effort. telemetryRecordMs measures assembly and serialization; the
   * append itself is dispatched after the snapshot and excluded from totalMs.
   */
  const commandTelemetryOf = (
    changeRef: string,
    step: string,
    phaseId: string,
    input: {
      readonly admissionMs: number;
      readonly stepRecordMs: number;
      readonly stateWriteMs: number;
      readonly commitLintMs: number;
    },
  ): Record<string, unknown> => {
    const totalElapsedMs = elapsedMsBetween(startedAt, readClockMs(runtime));
    const namedMs =
      input.admissionMs + input.stepRecordMs + input.stateWriteMs + input.commitLintMs;
    const remainder = totalElapsedMs - namedMs;
    const remainderMs = remainder > 0 ? Math.trunc(remainder) : 0;
    const telemetryStartedAt = readClockMs(runtime);
    const recordedAt = runtime.nowIso();
    const baseParts: CommandTelemetryParts = {
      admissionMs: input.admissionMs,
      stepRecordMs: input.stepRecordMs,
      stateWriteMs: input.stateWriteMs,
      commitHooksMs: 0,
      commitLintMs: input.commitLintMs,
      signingMs: 0,
      remainderMs,
      telemetryRecordMs: 0,
    };
    const draftRecord = buildCommandTelemetryRecord({
      command: `step done ${changeRef} ${step}`,
      changeRef,
      step,
      phase: phaseId,
      recordedAt,
      parts: baseParts,
    });
    JSON.stringify(draftRecord);
    const telemetryRecordMs = elapsedMsBetween(telemetryStartedAt, readClockMs(runtime));
    const parts: CommandTelemetryParts = { ...baseParts, telemetryRecordMs };
    const record = buildCommandTelemetryRecord({
      command: `step done ${changeRef} ${step}`,
      changeRef,
      step,
      phase: phaseId,
      recordedAt,
      parts,
    });
    const recorded = appendCommandTelemetry(runtime, record);
    return telemetryResponseOf(record, recorded);
  };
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
    const telemetry = commandTelemetryOf(changeRef, step, phaseId, {
      admissionMs: 0,
      stepRecordMs: 0,
      stateWriteMs: 0,
      commitLintMs: 0,
    });
    return {
      data: {
        arm: "step",
        changeRef,
        step,
        phase: phaseId,
        status: "done",
        appended: false,
        alreadyDone: true,
        telemetry,
        nextCommand: nextAfter(changeRef, foldStepState(before.events).done, read.document),
      },
    };
  }
  // GH-469 AC-06: a security/data change refuses a coder-phase step landing
  // while any step of a preceding acceptance-author phase is still open.
  const acceptanceStepOrder = acceptanceStepOrderViolation(
    acceptancePhaseOrderInputOf(read.document),
    { phaseId, stepId: step, doneSteps: foldStepState(before.events).done },
  );
  if (acceptanceStepOrder !== undefined) {
    return refusalOf("change.schema.invalid", acceptanceStepOrder.detail);
  }
  // GH-543 DEC-01: an open step is admitted from the latest recorded
  // preflight gate outcome; a red or absent outcome refuses before any write
  // and executes no cited command. An already-done step returned above.
  if (runtime.admission !== undefined) {
    const admitted = await runtime.admission(changeRef);
    if (!admitted.ok) {
      const finding = admitted.finding === undefined ? "" : `; finding ${admitted.finding}`;
      return refusalOf(admitted.code, `${admitted.detail}${finding}`);
    }
  }
  const admissionEndedAt = readClockMs(runtime);
  const admissionMs = elapsedMsBetween(startedAt, admissionEndedAt);
  const doneBefore = foldStepState(before.events).done;
  const doneSet = new Set(doneBefore);
  const phase = read.document.work.phases.find((entry) => entry.id === phaseId);
  const handoverPath = stringFlag(flags, "--handover");
  let handoverStore: Extract<StepHandoverRead, { readonly ok: true }> | undefined;
  let handoverEntry: HandoverEntry | undefined;
  if (handoverPath !== undefined) {
    if (runtime.handover === undefined) {
      return refusalOf(
        "change.schema.invalid",
        `the handover store is not configured; next: step handover ${changeRef} --phase ${phaseId}`,
      );
    }
    const entryRead = runtime.handover.readEntry(handoverPath);
    if (!entryRead.ok) return refusalOf(entryRead.code, entryRead.detail);
    const parsed = parseHandoverEntryValue(entryRead.value);
    if (!parsed.ok) {
      const first = parsed.issues[0];
      return refusalOf(
        "change.schema.invalid",
        `the confirmed handover is invalid: ${first?.field ?? "<entry>"} ${first?.detail ?? ""}`,
      );
    }
    handoverEntry = parsed.entry;
    if (handoverEntry.phase !== phaseId) {
      return refusalOf(
        "change.schema.invalid",
        `the handover entry names ${handoverEntry.phase}, not the step's phase ${phaseId}`,
      );
    }
    // A handover lands with the last step of its phase: while a step of the
    // phase is open, the phase has not finished and nothing is written (AC-10).
    const openStep = phase?.steps.find(
      (declared) => declared.id !== step && !doneSet.has(declared.id),
    );
    if (openStep !== undefined) {
      return refusalOf(
        "change.schema.invalid",
        `the handover lands with the last step of ${phaseId}; ${openStep.id} is still open`,
      );
    }
    if (handoverEntryOverBound(handoverEntry)) {
      return refusalOf(
        "change.budget.exceeded",
        `the handover entry is ${String(handoverEntryBytes(handoverEntry))} bytes; the cap is ${String(HANDOVER_ENTRY_MAX_BYTES)} (nothing is truncated)`,
      );
    }
    // Evidence names a run the tool recorded; a line claiming a run the log does
    // not carry is refused before anything lands (DEC-13).
    const unrecorded = unrecordedEvidenceRuns(handoverEntry, before.events);
    if (unrecorded.length > 0) {
      return refusalOf(
        "change.schema.invalid",
        `the handover claims run ${unrecorded[0] ?? ""}, which the tool did not record`,
      );
    }
    const storeRead = runtime.handover.read(changeRef);
    if (!storeRead.ok) return refusalOf(storeRead.code, storeRead.detail);
    handoverStore = storeRead;
  } else if (runtime.handover !== undefined && phase !== undefined) {
    const lastOpen = phase.steps
      .filter((declared) => declared.id !== step)
      .every((declared) => doneSet.has(declared.id));
    if (lastOpen && phase.handsOver.required) {
      const storeRead = runtime.handover.read(changeRef);
      if (!storeRead.ok) return refusalOf(storeRead.code, storeRead.detail);
      if (handoverEntryOf(storeRead.document, phaseId) === undefined) {
        return refusalOf(
          "change.schema.invalid",
          `the last step of ${phaseId} requires its handover; next: step handover ${changeRef} --phase ${phaseId}, then step done ${changeRef} ${step} --handover <file>`,
        );
      }
    }
  }
  const isFinalDeclaredStep = phase?.steps.at(-1)?.id === step;
  const compactionSeam = isFinalDeclaredStep ? runtime.compaction : undefined;
  const compactionScope: CompactionScope = { role, ...seamScopeOf(compactionSeam) };
  const compactionResolved = resolveCompactionPolicyFor(compactionSeam, compactionScope);
  if (!compactionResolved.ok) {
    return refusalOf(compactionResolved.code, compactionResolved.summary);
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
  const handoverFileName =
    handoverStore === undefined
      ? undefined
      : (handoverStore.file.split("/").pop() ?? handoverStore.file);
  const eventPayload =
    handoverFileName === undefined
      ? built.request.payload
      : { ...built.request.payload, handover: handoverFileName };
  const snapshot = runtime.snapshot?.(before.folder);
  const handoverBefore =
    handoverStore === undefined
      ? undefined
      : { file: handoverStore.file, bytes: handoverStore.bytes };
  const rollback = (): void => {
    if (handoverBefore !== undefined) runtime.handover?.restore(handoverBefore);
    if (snapshot !== undefined) runtime.restore?.(snapshot);
  };
  if (handoverStore !== undefined && handoverEntry !== undefined) {
    const base = handoverStore.document ?? emptyHandoverDocument(changeRef, "step handover");
    const next = withHandoverEntry(base, handoverEntry);
    if (handoverDocumentOverBound(next)) {
      return refusalOf(
        "change.budget.exceeded",
        `the handover file is ${String(handoverDocumentBytes(next))} bytes; the cap is 65536 (nothing is truncated)`,
      );
    }
    const writeHandover = runtime.handover?.write;
    const written = writeHandover?.({
      file: handoverStore.file,
      bytes: emitHandoverDocument(next),
    });
    if (written !== undefined && !written.ok) {
      rollback();
      return refusalOf(written.code, written.detail);
    }
  }
  const landed = runtime.append({
    changeRef,
    kind: "step.done",
    writer: "step",
    eventKey: built.request.eventKey,
    payload: eventPayload,
  });
  if (!landed.ok) {
    rollback();
    return landingFailure(landed);
  }
  const after = runtime.events(changeRef);
  if (!after.ok) {
    rollback();
    return refusalOf(after.code, after.detail);
  }
  const declaredStep = phase?.steps.find((entry) => entry.id === step);
  const verify = (declaredStep?.verify ?? []).map((slot) => ({
    gate: slot.kind === "spec" ? slot.spec.argv.join(" ") : slot.name,
    verdict: "pass" as const,
  }));
  const handoverFacts =
    handoverEntry === undefined
      ? undefined
      : { done: handoverEntry.done, deviations: handoverEntry.deviations };
  const message = buildMessageContext({
    change: changeOf(read.document),
    operation: {
      kind: "step.done",
      actor: role,
      domain: "commit",
      command: `step done ${changeRef} ${step}`,
      at: runtime.nowIso(),
    },
    payload: stepDonePayload({
      step,
      phase: phaseId,
      role,
      action: declaredStep?.action ?? phaseId,
      ...(phase?.title === undefined ? {} : { phaseTitle: phase.title }),
      verify,
      ...(handoverFacts === undefined ? {} : { handover: handoverFacts }),
    }),
    references: { changeRef },
    evidence: {
      verify,
      ...(handoverFacts === undefined ? {} : { handover: handoverFacts }),
    },
    meta: metaOf(runtime),
  });
  const stepRecordEndedAt = readClockMs(runtime);
  const stepRecordMs = elapsedMsBetween(admissionEndedAt, stepRecordEndedAt);
  let stateWriteMs = 0;
  let commitLintMs = 0;
  const committed = await runtime.commit(
    handoverStore === undefined ? [after.file] : [handoverStore.file, after.file],
    message,
    undefined,
    {
      deferTelemetry: true,
      observeTiming: (timing) => {
        if (timing.stateWriteMs !== undefined && Number.isFinite(timing.stateWriteMs)) {
          stateWriteMs = Math.max(0, Math.trunc(timing.stateWriteMs));
        }
        if (timing.commitLintMs !== undefined && Number.isFinite(timing.commitLintMs)) {
          commitLintMs = Math.max(0, Math.trunc(timing.commitLintMs));
        }
      },
    },
  );
  if (!committed.ok) {
    rollback();
    return refusalOf(committed.code, committed.detail, committed.location);
  }
  const compactionDirective = await evaluateCompactionBoundaryFor({
    seam: compactionSeam,
    policy: compactionResolved.policy,
    changeRef,
    boundary: "phase-boundary",
    scope: compactionScope,
    nowIso: runtime.nowIso,
  });
  const done = foldStepState(after.events).done;
  const telemetry = commandTelemetryOf(changeRef, step, phaseId, {
    admissionMs,
    stepRecordMs,
    stateWriteMs,
    commitLintMs,
  });
  return {
    data: {
      arm: "step",
      changeRef,
      step,
      phase: phaseId,
      status: "done",
      appended: landed.appended,
      commitSha: committed.sha,
      ...(handoverStore === undefined ? {} : { handover: phaseId }),
      ...(compactionDirective === undefined ? {} : { compaction: compactionDirective }),
      telemetry,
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
  const message = buildMessageContext({
    change: changeOf(read.document),
    operation: {
      kind: "workflow.transition",
      actor: "coder",
      domain: "workflow",
      command: `step reopen ${changeRef} ${step}`,
      at: runtime.nowIso(),
    },
    payload: workflowTransitionPayload({
      state: phaseId,
      operation: "reopen",
      reason: `step ${step}: ${reason}`,
    }),
    references: { changeRef },
    meta: metaOf(runtime),
  });
  const committed = await runtime.commit([after.file], message);
  if (!committed.ok) {
    if (snapshot !== undefined) runtime.restore?.(snapshot);
    return refusalOf(committed.code, committed.detail, committed.location);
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

/** Render the drafted handover for a person: four confirmable fields and the bounds. */
const renderHandoverDraft = (data: unknown): string | undefined => {
  if (typeof data !== "object" || data === null) return undefined;
  const record = data as Record<string, unknown>;
  if (record.arm !== "step-handover" || typeof record.draft !== "object" || record.draft === null) {
    return undefined;
  }
  const draft = record.draft as Record<string, unknown>;
  const lines = (value: unknown): readonly string[] =>
    Array.isArray(value) ? value.map((entry) => String(entry)) : [];
  const field = (name: string): readonly string[] => {
    const values = lines(draft[name]);
    return values.length === 0 ? ["  none"] : values.map((value) => `  - ${value}`);
  };
  return [
    `step handover ${String(record.changeRef ?? "")} ${String(record.phase ?? "")}`,
    `bytes=${String(record.bytes ?? 0)} cap=${String(HANDOVER_ENTRY_MAX_BYTES)}`,
    "done:",
    ...field("done"),
    "deviations:",
    ...field("deviations"),
    "openRisks:",
    ...field("openRisks"),
    "nextInputs:",
    ...field("nextInputs"),
    `next ${String(record.nextCommand ?? "")}`,
  ].join("\n");
};

/** Draft the four handover fields from the phase's events and print them (PH-05-S01). */
const handoverHandler = (
  runtime: StepCommandRuntime,
  flags: Readonly<Record<string, string | true>>,
  positionals: readonly string[],
): Record<string, unknown> => {
  const changeRef = positionals[1];
  const phase = stringFlag(flags, "--phase");
  if (!isChangeRef(changeRef) || phase === undefined || !isHandoverPhase(phase)) {
    return invocationFailure("step handover requires: handover <ref> --phase <PH-nn>");
  }
  const read = runtime.read(changeRef);
  if (!read.ok) return refusalOf(read.code, read.detail);
  const events = runtime.events(changeRef);
  if (!events.ok) return refusalOf(events.code, events.detail);
  const draft = draftHandover({
    document: read.document,
    phase,
    events: events.events,
  });
  if (draft === undefined) {
    return refusalOf("change.schema.invalid", `the phase ${phase} is not declared by ${changeRef}`);
  }
  const bytes = handoverEntryBytes(draft);
  const lastStep = read.document.work.phases.find((entry) => entry.id === phase)?.steps.at(-1)?.id;
  return {
    data: {
      arm: "step-handover",
      changeRef,
      phase,
      draft,
      bytes,
      overBound: bytes > HANDOVER_ENTRY_MAX_BYTES,
      nextCommand: `step done ${changeRef} ${lastStep ?? "<step>"} --handover <file>`,
    },
  };
};

const VERBS = ["done", "reopen", "handover"] as const;

/** Build the `step` command definition over the injected runtime. */
export const createStepCommandDefinition = (runtime: StepCommandRuntime): CommandDefinition => ({
  flags: ["--role", "--reason", "--session", "--phase", "--handover"],
  requiresValue: ["--role", "--reason", "--session", "--phase", "--handover"],
  positionals: { max: 3 },
  humanSuccess: true,
  humanText: (data) =>
    renderStepDoneText(data) ?? renderStepReopenText(data) ?? renderHandoverDraft(data),
  handler: ({ flags, positionals }) => {
    const verb = positionals[0];
    if (verb === "done") return doneHandler(runtime, flags, positionals);
    if (verb === "reopen") return reopenHandler(runtime, flags, positionals);
    if (verb === "handover") return handoverHandler(runtime, flags, positionals);
    return invocationFailure(`step requires one of: ${VERBS.join(", ")}`);
  },
});
