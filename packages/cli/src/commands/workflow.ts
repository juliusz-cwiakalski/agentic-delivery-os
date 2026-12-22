/**
 * The `workflow` family (GH-436 F-4; DEC-09, DEC-11, DEC-23; AC-09, AC-19,
 * AC-20, AC-23).
 *
 * `status` is a pure projection of the fold over the change's events, and `next`
 * is that same projection plus the one completion producer: when the folded
 * state's guard passes, `next` appends exactly one `phase.transition` completion
 * through the capsule write. `reopen` records one transition with its reason and
 * commits the event log. The state is never typed by an agent: a transition
 * lands only through this family, and the fold reads the change's own events (the
 * delivered phase registry is a read-side source for a change delivered under the
 * retired family). Nothing is interactive, and every write prints the state and
 * the next allowed command.
 */

import {
  buildCompactionTelemetryRecord,
  buildMessageContext,
  buildWorkflowCompletionEvent,
  buildWorkflowNext,
  buildWorkflowReopenEvent,
  buildWorkflowStatus,
  DELIVERY_STATIC_CHECK_BUDGET_MS,
  deriveWorkflowShape,
  evaluateCompactionPolicy,
  extractFirstFailingFile,
  failingDiagnosticExcerpt,
  foldWorkflowState,
  GATE_RUN_OUTPUT_TAIL_CHARS,
  gateRunOutputTail,
  isCompactionPolicyActive,
  isWorkflowReopenReason,
  mergeWorkflowTransitions,
  messageMetaOf,
  normalizeCompactionUsageObservation,
  planLateFlagConfirmationReopen,
  planWorkflowCompletion,
  resolveStaticChecks,
  type StaticCheckResolution,
  WORKFLOW_STATE_GUARDS,
  type WorkflowCompletionPlan,
  type WorkflowGuardFacts,
  type WorkflowTransitionMerge,
  workflowStateOf,
  workflowTransitionPayload,
  workflowTransitionsOf,
} from "@delivery-os/core";
import type {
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
  MessageChange,
  MessageContext,
  MessageMeta,
} from "@delivery-os/core/contracts";
import {
  type BrandIdentity,
  type CapsuleAppendResult,
  type CapsuleEvent,
  type ContractDocument,
  FALLBACK_INVOCATION_CODE,
  type PhaseTransitionRecord,
  WORKFLOW_STATES,
  type WorkflowFactSource,
  type WorkflowFactSourceMap,
  type WorkflowGuardFactObservation,
} from "@delivery-os/core/contracts";
import { workflowTransitionsFromRegistry } from "@delivery-os/core/state";
import type { CommandDefinition } from "../index.js";
import {
  renderWorkflowNextText,
  renderWorkflowReopenText,
  renderWorkflowStatusText,
} from "../output/workflow-text.js";

/** One stored contract read; the same shape the contract and context families consume. */
export type WorkflowContractRead =
  | { readonly ok: true; readonly ref: string; readonly document: ContractDocument }
  | {
      readonly ok: false;
      readonly code: string;
      readonly detail: string;
      readonly remediationHint?: string;
    };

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

/** The guard facts a read surface supplies and the evidence each delivery fact came from. */
type WorkflowGuardRead = {
  readonly facts: WorkflowGuardFacts;
  readonly observations: readonly WorkflowGuardFactObservation[];
  readonly factSource: WorkflowFactSource;
  readonly factSources?: WorkflowFactSourceMap;
};

/** One static-check spawn result as the delivery completion seam receives it. */
export type WorkflowStaticCheckRunResult = {
  readonly exitCode: number;
  readonly timedOut?: boolean;
  readonly stdout?: string;
  readonly stderr?: string;
  readonly output?: string;
};

/** The delivery static-check runner seam (GH-581); production spawns, tests record. */
export type WorkflowStaticCheckRunner = (
  check: StaticCheckResolution,
  context: { readonly timeoutMs: number },
) => WorkflowStaticCheckRunResult | Promise<WorkflowStaticCheckRunResult>;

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
    message: string | MessageContext,
    body?: string,
  ) => Promise<
    | { readonly ok: true; readonly sha: string }
    | { readonly ok: false; readonly code: string; readonly detail: string }
  >;
  readonly nowIso: () => string;
  /** The millisecond clock the static-check budget reads (GH-581); defaults to Date.now. */
  readonly nowMs?: () => number;
  /** The static-check budget seam (GH-581); production uses DELIVERY_STATIC_CHECK_BUDGET_MS. */
  readonly staticCheckBudgetMs?: number;
  readonly runId: string;
  /** The delivery static-check runner seam (GH-581); absent fails closed. */
  readonly staticCheckRunner?: WorkflowStaticCheckRunner;
  /** The tool identity the context carries; absent reads the product default. */
  readonly messageMeta?: () => MessageMeta;
  /**
   * The guard facts the one completion producer evaluates (GH-436 AC-44,
   * DEC-11): a read surface supplies what it observed of each state's exit
   * guard. A tracker or a git observation may be asynchronous, so the read
   * surface may answer a promise; absent means the producer records nothing and
   * `next` stays a read.
   */
  readonly guardFacts?: (
    changeRef: string,
    document: ContractDocument,
    events: readonly CapsuleEvent[],
  ) => WorkflowGuardRead | Promise<WorkflowGuardRead>;
  /** The optional compaction boundary seam; absence preserves base behavior. */
  readonly compaction?: CompactionBoundarySeam;
  /**
   * The non-gating held-landing evaluator hook (GH-568): invoked once after a
   * `workflow next` records the `pr` completion. A hook failure never changes
   * the command outcome.
   */
  readonly afterPrCompletion?: (
    changeRef: string,
  ) => Promise<readonly string[] | undefined> | readonly string[] | undefined;
};

const CHANGE_REF = /^[A-Z][A-Z0-9]*-[0-9]+$/u;

const isChangeRef = (value: string | undefined): value is string =>
  value !== undefined && CHANGE_REF.test(value);

const invocationFailure = (summary: string) => ({
  error: { kind: "fallback", code: FALLBACK_INVOCATION_CODE, summary },
});

const kindOf = (code: string): "change" | "state" | "commit" | "verify" =>
  code.startsWith("state.")
    ? "state"
    : code.startsWith("commit.")
      ? "commit"
      : code.startsWith("verify.")
        ? "verify"
        : "change";

const STATIC_CHECK_SPAWN_ERROR_EXIT_CODE = 1;

const staticCheckOutputOf = (result: WorkflowStaticCheckRunResult): string => {
  if (result.output !== undefined) return result.output;
  const parts = [result.stdout ?? "", result.stderr ?? ""].filter((part) => part.length > 0);
  return parts.join("\n");
};

const refusalOf = (code: string, detail: string, remediationHint?: string) => ({
  error: {
    kind: kindOf(code),
    code,
    summary: remediationHint === undefined ? detail : `${detail} ${remediationHint}`,
    ...(remediationHint === undefined ? {} : { remediationHint }),
  },
});

/**
 * The commit message one `workflow next` completion lands (GH-436 AC-44).
 *
 * The context carries the state, the operation and the state's guards; the
 * renderer supplies the subject, the body and the trailers.
 */
const workflowCompletionMessage = (facts: {
  readonly runtime: WorkflowCommandRuntime;
  readonly changeRef: string;
  readonly title: string;
  readonly changeType: MessageChange["changeType"];
  readonly revision?: number;
  readonly state: string;
  readonly guards: readonly string[];
}): MessageContext =>
  buildMessageContext({
    change: {
      ref: facts.changeRef,
      title: facts.title,
      changeType: facts.changeType,
      ...(facts.revision === undefined ? {} : { revision: facts.revision }),
    },
    operation: {
      kind: "workflow.transition",
      actor: "workflow",
      domain: "workflow",
      command: `workflow next ${facts.changeRef}`,
      at: facts.runtime.nowIso(),
    },
    payload: workflowTransitionPayload({
      state: facts.state,
      operation: "complete",
      guards: facts.guards.map((fact) => ({ fact, met: true })),
    }),
    references: { changeRef: facts.changeRef },
    meta: facts.runtime.messageMeta?.() ?? messageMetaOf({ toolName: "", toolVersion: "0.0.0" }),
  });

/**
 * The transitions the fold reads: the capsule's own merged with the delivered
 * registry's under capsule precedence per state (GH-436 AC-09, AC-45; DEC-37).
 * The registry is the legacy path only, so a change that records no capsule
 * transition still reports the registry's history and its `registry` source.
 */
const transitionsOf = (
  runtime: WorkflowCommandRuntime,
  changeRef: string,
  events: readonly CapsuleEvent[],
): WorkflowTransitionMerge => {
  const fromEvents = workflowTransitionsOf(events);
  const fromRegistry =
    runtime.legacyTransitions === undefined
      ? []
      : workflowTransitionsFromRegistry(runtime.legacyTransitions(changeRef), workflowStateOf);
  return mergeWorkflowTransitions(fromRegistry, fromEvents);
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
      readonly transitions: WorkflowTransitionMerge;
    }
  | {
      readonly ok: false;
      readonly code: string;
      readonly detail: string;
      readonly remediationHint?: string;
    } => {
  const read = runtime.read(changeRef);
  if (!read.ok) {
    return {
      ok: false,
      code: read.code,
      detail: read.detail,
      ...(read.remediationHint === undefined ? {} : { remediationHint: read.remediationHint }),
    };
  }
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
  if (!inputs.ok) return refusalOf(inputs.code, inputs.detail, inputs.remediationHint);
  const branch = await runtime.branch();
  const guardRead =
    runtime.guardFacts === undefined
      ? undefined
      : await runtime.guardFacts(changeRef, inputs.value.read.document, inputs.value.events.events);
  const projection = buildWorkflowStatus({
    changeRef,
    document: inputs.value.read.document,
    events: inputs.value.events.events,
    binary: brand.binaryName,
    transitions: inputs.transitions.transitions,
    stateSource: inputs.transitions.stateSource,
    ...(inputs.transitions.stateSources === undefined
      ? {}
      : { stateSources: inputs.transitions.stateSources }),
    ...(guardRead === undefined ? {} : { factSource: guardRead.factSource }),
    ...(guardRead === undefined ? {} : { factObservations: guardRead.observations }),
    ...(guardRead?.factSources === undefined ? {} : { factSources: guardRead.factSources }),
    branch,
  });
  return {
    data: { arm: "workflow-status", ...projection, nextCommand: `workflow next ${changeRef}` },
  };
};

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
  if (!inputs.ok) return refusalOf(inputs.code, inputs.detail, inputs.remediationHint);
  const document = inputs.value.read.document;
  const events = inputs.value.events.events;
  const fold = foldWorkflowState(deriveWorkflowShape(document), inputs.transitions.transitions);
  const compactionSeam = runtime.compaction;
  const compactionScope: CompactionScope = seamScopeOf(compactionSeam);
  const compactionResolved = resolveCompactionPolicyFor(compactionSeam, compactionScope);
  if (!compactionResolved.ok) {
    return refusalOf(compactionResolved.code, compactionResolved.summary);
  }
  // A completed preflight is durable and is completed over the recorded
  // preflight gate outcome the guard facts read; `workflow next` never re-runs
  // admission (GH-517 API-1, DEC-02). Only an explicit reopen clears a
  // completed state.
  // The read surface supplies the facts and, when the layer reads phase-level
  // evidence, the source of each delivery fact (GH-436 AC-47).
  const guardRead =
    runtime.guardFacts === undefined
      ? undefined
      : await runtime.guardFacts(changeRef, document, events);
  const next = buildWorkflowNext({
    changeRef,
    document,
    events,
    binary: brand.binaryName,
    transitions: inputs.transitions.transitions,
    stateSource: inputs.transitions.stateSource,
    ...(inputs.transitions.stateSources === undefined
      ? {}
      : { stateSources: inputs.transitions.stateSources }),
    ...(guardRead === undefined ? {} : { factSource: guardRead.factSource }),
    ...(guardRead === undefined ? {} : { factObservations: guardRead.observations }),
    ...(guardRead?.factSources === undefined ? {} : { factSources: guardRead.factSources }),
  });
  // A confirmation that landed after a recorded preflight completion reopens
  // preflight exactly once, with the delivered capsule payload and the
  // confirmation's own deterministic event key; the reason rides the landing
  // commit body (GH-517 API-1, DEC-03). A replay appends nothing.
  const reopen = planLateFlagConfirmationReopen({ changeRef, events });
  if (reopen !== undefined) {
    const snapshot = runtime.snapshot?.(inputs.value.events.folder);
    const landed = runtime.append(
      buildWorkflowReopenEvent({ changeRef, eventKey: reopen.eventKey }),
    );
    if (!landed.ok) {
      if (snapshot !== undefined) runtime.restore?.(snapshot);
      return refusalOf(
        landed.code,
        `${landed.detail}${landed.retryable === true ? " (retryable)" : ""}`,
      );
    }
    const after = runtime.events(changeRef);
    if (!after.ok) {
      if (snapshot !== undefined) runtime.restore?.(snapshot);
      return refusalOf(after.code, after.detail);
    }
    const message = buildMessageContext({
      change: {
        ref: changeRef,
        title: document.title,
        changeType: document.changeType ?? "feat",
        revision: document.revision,
      },
      operation: {
        kind: "workflow.transition",
        actor: "workflow",
        domain: "workflow",
        command: `workflow reopen ${changeRef} preflight`,
        at: runtime.nowIso(),
      },
      payload: workflowTransitionPayload({
        state: "preflight",
        operation: "reopen",
        reason: `flag-confirmed:${reopen.confirmationEventKey.slice(0, 16)}`,
        finding: `flag-confirmed:${reopen.confirmationEventKey.slice(0, 16)}`,
      }),
      references: { changeRef },
      meta: runtime.messageMeta?.() ?? messageMetaOf({ toolName: "", toolVersion: "0.0.0" }),
    });
    const committed = await runtime.commit([after.file], message);
    if (!committed.ok) {
      if (snapshot !== undefined) runtime.restore?.(snapshot);
      return refusalOf(committed.code, committed.detail);
    }
    const afterMerge = transitionsOf(runtime, changeRef, after.events);
    const projectedAfter = buildWorkflowNext({
      changeRef,
      document,
      events: after.events,
      binary: brand.binaryName,
      transitions: afterMerge.transitions,
      stateSource: afterMerge.stateSource,
      ...(afterMerge.stateSources === undefined ? {} : { stateSources: afterMerge.stateSources }),
      ...(guardRead === undefined ? {} : { factSource: guardRead.factSource }),
      ...(guardRead?.factSources === undefined ? {} : { factSources: guardRead.factSources }),
      ...(guardRead === undefined ? {} : { factObservations: guardRead.observations }),
    });
    const compactionDirective = await evaluateCompactionBoundaryFor({
      seam: compactionSeam,
      policy: compactionResolved.policy,
      changeRef,
      boundary: "workflow-boundary",
      scope: compactionScope,
      nowIso: runtime.nowIso,
    });
    return {
      data: {
        arm: "workflow-next",
        changeRef,
        ...projectedAfter,
        reopened: {
          state: "preflight",
          operation: "reopen",
          eventKey: reopen.eventKey,
          ordinal: reopen.ordinal,
        },
        ...(compactionDirective === undefined ? {} : { compaction: compactionDirective }),
      },
    };
  }
  // The ONE producer (GH-436 AC-44, DEC-11): evaluate the folded state's guard
  // with the facts the read surface supplied and, when it passes and the state
  // is not already complete, append exactly one completion through the capsule
  // write. A red or unknown guard, and a state already complete, append nothing.
  let recorded: WorkflowCompletionPlan | undefined;
  let projected = next;
  let afterPrCompletionWarnings: readonly string[] = [];
  if (guardRead !== undefined) {
    const plan = planWorkflowCompletion({
      state: fold.state,
      completed: fold.completed,
      events,
      facts: guardRead.facts,
    });
    if (plan.append) {
      if (fold.state === "delivery") {
        const runner = runtime.staticCheckRunner;
        if (runner === undefined) {
          return refusalOf(
            "verify.gates.unavailable",
            "delivery static checks unavailable: the static-check runner is not configured",
            "Configure the static-check runner and re-run workflow next.",
          );
        }
        const nowMs = runtime.nowMs ?? (() => Date.now());
        const budgetMs = runtime.staticCheckBudgetMs ?? DELIVERY_STATIC_CHECK_BUDGET_MS;
        const startedAtMs = nowMs();
        for (const check of resolveStaticChecks(document)) {
          const remainingMs = budgetMs - (nowMs() - startedAtMs);
          if (remainingMs <= 0) {
            return refusalOf(
              "verify.gates.failed",
              `static-check budget exhausted (${String(budgetMs)} ms) before ${check.id} ran`,
              "Fix the reported static-check failure and re-run workflow next.",
            );
          }
          let result: WorkflowStaticCheckRunResult;
          try {
            result = await runner(check, { timeoutMs: remainingMs });
          } catch (error) {
            result = {
              exitCode: STATIC_CHECK_SPAWN_ERROR_EXIT_CODE,
              timedOut: false,
              stderr: error instanceof Error ? error.message : String(error),
            };
          }
          if (result.timedOut === true || result.exitCode !== 0) {
            const output = staticCheckOutputOf(result);
            const failingFile = extractFirstFailingFile(output);
            const diagnosticExcerpt = failingDiagnosticExcerpt(output, GATE_RUN_OUTPUT_TAIL_CHARS);
            const tail = gateRunOutputTail(diagnosticExcerpt ?? output);
            const outcome =
              result.timedOut === true
                ? "timed out"
                : `failed with exit code ${String(result.exitCode)}`;
            const detail = [
              `static check ${check.id} ${outcome}`,
              ...(failingFile === undefined ? [] : [`failing file ${failingFile}`]),
              `output tail: ${tail.outputTail}`,
            ].join("; ");
            return refusalOf(
              "verify.gates.failed",
              detail,
              "Fix the reported static-check failure and re-run workflow next.",
            );
          }
        }
      }
      recorded = plan;
      const snapshot = runtime.snapshot?.(inputs.value.events.folder);
      const landed = runtime.append(
        buildWorkflowCompletionEvent({
          changeRef,
          state: fold.state,
          ordinal: plan.ordinal,
        }),
      );
      if (!landed.ok) {
        if (snapshot !== undefined) runtime.restore?.(snapshot);
        return refusalOf(
          landed.code,
          `${landed.detail}${landed.retryable === true ? " (retryable)" : ""}`,
        );
      }
      const after = runtime.events(changeRef);
      if (!after.ok) {
        if (snapshot !== undefined) runtime.restore?.(snapshot);
        return refusalOf(after.code, after.detail);
      }
      const message = workflowCompletionMessage({
        runtime,
        changeRef,
        title: document.title,
        changeType: document.changeType ?? "feat",
        revision: document.revision,
        state: fold.state,
        guards: WORKFLOW_STATE_GUARDS[fold.state],
      });
      const committed = await runtime.commit([after.file], message);
      if (!committed.ok) {
        if (snapshot !== undefined) runtime.restore?.(snapshot);
        return refusalOf(committed.code, committed.detail);
      }
      // The command prints the state that now stands: the appended completion
      // has advanced the fold, so the caller sees the next work, not the state
      // it just left.
      const afterMerge = transitionsOf(runtime, changeRef, after.events);
      projected = buildWorkflowNext({
        changeRef,
        document,
        events: after.events,
        binary: brand.binaryName,
        transitions: afterMerge.transitions,
        stateSource: afterMerge.stateSource,
        ...(afterMerge.stateSources === undefined ? {} : { stateSources: afterMerge.stateSources }),
        factSource: guardRead.factSource,
        ...(guardRead.factSources === undefined ? {} : { factSources: guardRead.factSources }),
        factObservations: guardRead.observations,
      });
      if (fold.state === "pr" && runtime.afterPrCompletion !== undefined) {
        try {
          const hooked = await runtime.afterPrCompletion(changeRef);
          if (Array.isArray(hooked)) {
            afterPrCompletionWarnings = hooked.filter(
              (entry): entry is string => typeof entry === "string",
            );
          }
        } catch {
          // The held-landing evaluator is non-gating on the completion.
        }
      }
    }
  }
  const compactionDirective = await evaluateCompactionBoundaryFor({
    seam: compactionSeam,
    policy: compactionResolved.policy,
    changeRef,
    boundary: "workflow-boundary",
    scope: compactionScope,
    nowIso: runtime.nowIso,
  });
  return {
    data: {
      arm: "workflow-next",
      changeRef,
      ...projected,
      ...(recorded === undefined
        ? {}
        : {
            completed: {
              state: recorded.state,
              verdict: recorded.evaluation.verdict,
              ordinal: recorded.ordinal,
            },
          }),
      ...(compactionDirective === undefined ? {} : { compaction: compactionDirective }),
      nextCommand: `workflow status ${changeRef}`,
    },
    ...(afterPrCompletionWarnings.length === 0 ? {} : { warnings: afterPrCompletionWarnings }),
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
  if (!inputs.ok) return refusalOf(inputs.code, inputs.detail, inputs.remediationHint);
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
  const message = buildMessageContext({
    change: {
      ref: changeRef,
      title: inputs.value.read.document.title,
      changeType: inputs.value.read.document.changeType ?? "feat",
      revision: inputs.value.read.document.revision,
    },
    operation: {
      kind: "workflow.transition",
      actor: "workflow",
      domain: "workflow",
      command: `workflow reopen ${changeRef} ${state}`,
      at: runtime.nowIso(),
    },
    payload: workflowTransitionPayload({
      state: folded,
      operation: "reopen",
      reason,
      finding: reason,
    }),
    references: { changeRef },
    meta: runtime.messageMeta?.() ?? messageMetaOf({ toolName: "", toolVersion: "0.0.0" }),
  });
  const committed = await runtime.commit([after.file], message);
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
