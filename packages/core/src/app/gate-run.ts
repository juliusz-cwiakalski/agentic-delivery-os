/**
 * The gate-run orchestration (GH-520 PH-03; DEC-03, DEC-04, API-4).
 *
 * Evaluates the current product, merge-base and toolchain identities, asks the
 * pure reuse decision, then either appends one reuse at the current head under
 * the identity-scoped event key or runs the declared tier step by step and
 * records one outcome under that tier's gate set identity. Every read is
 * injected: the tree, the pins, the clean-tree fact, the recorded outcomes, the
 * tier declaration, the capsule append and the step spawn.
 */
import {
  type CapsuleProducerPort,
  FAST_TIER_STEP_CEILING_MS,
  GATE_SET_BY_TIER,
  type GateTierId,
  type ResourceSpanRecord,
  type ToolchainPins,
  type TreeReadPort,
} from "#contracts";
import {
  capsuleGateIdentityEventKey,
  decideGateReuse,
  isGreenGateOutcome,
  type GateIdentity,
  type RecordedGateOutcome,
  type RecordedGateOutcome as RecordedOutcome,
} from "../domain/gate-reuse.js";
import {
  gateTierPlan,
  resolveVerifyEvidencePaths,
  resolveVerifyTiers,
} from "../domain/gate-tier.js";
import {
  mergeBaseProductTreeIdentity,
  productTreeDirtyPaths,
  productTreeExcludedPrefixes,
  productTreeIdentity,
  toolchainIdentity,
} from "../domain/product-tree.js";
import { buildResourceSpanRecord } from "../domain/resources.js";

/** The declared cap on a failing step's output tail, in characters. */
export const GATE_RUN_OUTPUT_TAIL_CHARS = 512 as const;

/** One step's spawn outcome; the argv always comes from the declared table. */
export type GateStepSpawnResult = {
  readonly exitCode: number;
  /** The step's captured output; only a bounded, redacted tail reaches a report. */
  readonly output?: string;
};

/** The first failing step, named with its argv, exit code and bounded output tail. */
export type GateRunFailingStep = {
  readonly id: string;
  readonly argv: readonly string[];
  readonly exitCode: number;
  readonly outputTail: string;
  readonly outputTruncated: boolean;
};

/** The input of one recorder-open gate or step span. */
export type GateRunResourceSpanBeginInput = {
  readonly kind: "gate" | "gate-step";
  readonly changeRef: string;
  readonly gateId: string;
  readonly headSha?: string;
  readonly tier?: string;
  readonly parentSpanId?: string;
  readonly stepId?: string;
  readonly startedAtMs?: number;
};

/** One open span handle; finish records the observed end or an unclosed span. */
export type GateRunResourceSpanHandle = {
  readonly spanId?: string;
  readonly finish: (endedAtMs?: number | null) => void;
};

/** The optional non-gating gate/step resource span recorder seam (GH-593). */
export type GateRunResourceRecorder = {
  readonly nowMs: () => number;
  readonly record: (span: ResourceSpanRecord) => unknown;
  readonly newSpanId?: (input: {
    readonly kind: "gate" | "gate-step";
    readonly changeRef: string;
    readonly gateId: string;
    readonly stepId?: string;
  }) => string;
  /** Optional active-span begin; absent keeps the retroactive record path. */
  readonly begin?: (input: GateRunResourceSpanBeginInput) => GateRunResourceSpanHandle | undefined;
};

/** Everything the orchestration reads or writes; all effects arrive injected. */
export type GateRunPorts = {
  readonly readHead: () => string | undefined;
  readonly readMergeBase: () => string | undefined;
  readonly readTree: TreeReadPort;
  readonly readToolchainPins: () => ToolchainPins | undefined;
  /** The working tree's reported paths; only identity paths make it dirty. */
  readonly readDirtyPaths: () => readonly string[];
  readonly readRecordedOutcomes: (changeRef: string) => readonly RecordedGateOutcome[];
  /** The raw `verify.tiers` node; validation happens in this orchestration. */
  readonly readTiers: () => unknown;
  /** The raw `verify.evidence-paths` node. */
  readonly readEvidencePaths: () => unknown;
  readonly isCommittedDirectory: (prefix: string) => boolean;
  readonly changeFolderOf: (changeRef: string) => string | undefined;
  readonly appendOutcome: CapsuleProducerPort;
  readonly spawnStep: (
    argv: readonly string[],
    context: { readonly tier: GateTierId; readonly timeoutMs: number | undefined },
  ) => GateStepSpawnResult | Promise<GateStepSpawnResult>;
  /** Redact host roots and secrets before the tail is bounded; optional at the seam. */
  readonly redactOutput?: (text: string) => string;
  /** Optional non-gating gate/step resource span recorder (GH-593). */
  readonly resourceRecorder?: GateRunResourceRecorder;
};

/** One gate-run request as the CLI parser serves it. */
export type GateRunRequest = {
  readonly changeRef: string;
  readonly tier: GateTierId;
  readonly headSha?: string;
};

/** The successful gate-run report appended at the current head. */
export type GateRunReport = {
  readonly schemaVersion: "delivery.gate-run.v1";
  readonly target: "gate-run";
  readonly changeRef: string;
  readonly tier: GateTierId;
  readonly head: string;
  readonly mode: "reuse" | "run";
  readonly gateSet: string;
  readonly productTreeHash: string;
  readonly baseTreeHash: string;
  readonly toolchainHash: string;
  readonly reusedFromSha?: string;
  readonly appended: boolean;
  readonly overall: "pass" | "fail";
  readonly steps: readonly {
    readonly identifier: string;
    readonly exitCode: number;
  }[];
};

/** The gate-run result: the report or one classified refusal. */
export type GateRunOutcome =
  | { readonly ok: true; readonly data: GateRunReport }
  | {
      readonly ok: false;
      readonly code: string;
      readonly summary: string;
      readonly retryable?: boolean;
      readonly failingStep?: GateRunFailingStep;
    };

const GATE_RUN_RESOURCE_GATE_ID = "gate-run" as const;

const safeResourceNow = (recorder: GateRunResourceRecorder): number | undefined => {
  try {
    const now = recorder.nowMs();
    return Number.isFinite(now) ? now : undefined;
  } catch {
    return undefined;
  }
};

const safeResourceSpanId = (
  recorder: GateRunResourceRecorder,
  input: {
    readonly kind: "gate" | "gate-step";
    readonly changeRef: string;
    readonly gateId: string;
    readonly stepId?: string;
  },
): string => {
  const fallback = `${input.changeRef}:${input.kind}:${input.gateId}${input.stepId === undefined ? "" : `:${input.stepId}`}`;
  try {
    const generated = recorder.newSpanId?.(input);
    return typeof generated === "string" && generated.length > 0 ? generated : fallback;
  } catch {
    return fallback;
  }
};

const safeRecordSpan = (recorder: GateRunResourceRecorder, span: ResourceSpanRecord): void => {
  try {
    recorder.record(span);
  } catch {
    // Resource observation is non-gating and never changes a gate outcome.
  }
};

const safeBeginResourceSpan = (
  recorder: GateRunResourceRecorder,
  input: GateRunResourceSpanBeginInput,
): GateRunResourceSpanHandle | undefined => {
  if (recorder.begin === undefined) return undefined;
  try {
    return recorder.begin(input);
  } catch {
    return undefined;
  }
};

const safeFinishResourceSpan = (
  handle: GateRunResourceSpanHandle,
  endedAtMs: number | undefined,
): void => {
  try {
    handle.finish(endedAtMs === undefined ? null : endedAtMs);
  } catch {
    // Resource observation is non-gating and never changes a gate outcome.
  }
};

const refusal = (
  code: string,
  summary: string,
  retryable?: boolean,
  failingStep?: GateRunFailingStep,
): GateRunOutcome => ({
  ok: false,
  code,
  summary,
  ...(retryable === undefined ? {} : { retryable }),
  ...(failingStep === undefined ? {} : { failingStep }),
});

/**
 * Scrub absolute host paths from one output tail. A path token that starts at
 * an output boundary and carries at least two segments is replaced; ordinary
 * words and relative paths stay readable.
 */
export const scrubGateRunOutputTail = (text: string): string =>
  text.replace(/(^|[\s("'=:])\/(?:[A-Za-z0-9._-]+\/)+[A-Za-z0-9._-]+/gu, "$1<path>");

/** The bounded, redacted tail of one failing step's output. */
export const gateRunOutputTail = (
  output: string,
  redact?: (text: string) => string,
): { readonly outputTail: string; readonly outputTruncated: boolean } => {
  const redacted = redact === undefined ? output : redact(output);
  const scrubbed = scrubGateRunOutputTail(redacted);
  if (scrubbed.length <= GATE_RUN_OUTPUT_TAIL_CHARS) {
    return { outputTail: scrubbed, outputTruncated: false };
  }
  return {
    outputTail: scrubbed.slice(scrubbed.length - GATE_RUN_OUTPUT_TAIL_CHARS),
    outputTruncated: true,
  };
};

const SAFE_SHA = /^[0-9a-f]{7,64}$/u;

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isToolchainPins = (value: unknown): value is ToolchainPins =>
  isRecord(value) &&
  typeof value.bunVersion === "string" &&
  typeof value.packageManager === "string" &&
  typeof value.lockfileSha === "string";

/** The identity-scoped payload both the reuse and the run record. */
const outcomePayload = (input: {
  readonly gateSet: string;
  readonly head: string;
  readonly gates: readonly Readonly<Record<string, unknown>>[];
  readonly tier: GateTierId;
  readonly identity: GateIdentity;
  readonly reusedFromSha?: string;
}): Readonly<Record<string, unknown>> => ({
  gateSet: input.gateSet,
  headSha: input.head,
  gates: input.gates,
  tier: input.tier,
  productTreeHash: input.identity.productTreeHash,
  baseTreeHash: input.identity.baseTreeHash,
  toolchainHash: input.identity.toolchainHash,
  ...(input.reusedFromSha === undefined ? {} : { reusedFromSha: input.reusedFromSha }),
});

/**
 * Evaluate, reuse or run the declared tier and record exactly one outcome.
 * A same-head same-identity re-run appends nothing and spawns no step.
 */
export const runGateRun = async (
  request: GateRunRequest,
  ports: GateRunPorts,
): Promise<GateRunOutcome> => {
  const head = request.headSha ?? ports.readHead();
  if (head === undefined || !SAFE_SHA.test(head)) {
    return refusal("input.value.rejected", "a resolved commit sha is required");
  }
  const folder = ports.changeFolderOf(request.changeRef);
  if (folder === undefined) return refusal("input.value.rejected", "the change folder is absent");
  const tiersRead = resolveVerifyTiers(ports.readTiers());
  if (!tiersRead.ok) return refusal("config.value.invalid", tiersRead.detail);
  if (!tiersRead.declared) return refusal("config.value.invalid", "tiers.absent");
  const plan = gateTierPlan(tiersRead.value, request.tier);
  if (!plan.ok) return refusal("config.value.invalid", plan.detail);
  const evidenceRead = resolveVerifyEvidencePaths(ports.readEvidencePaths(), {
    isCommittedDirectory: ports.isCommittedDirectory,
  });
  if (!evidenceRead.ok) return refusal("config.value.invalid", evidenceRead.detail);
  const evidencePaths = evidenceRead.declared ? evidenceRead.value : [];

  const tree = await ports.readTree.readTree({ commitSha: head });
  if (!tree.ok) return refusal("verify.gates.unavailable", tree.detail);
  const mergeBase = ports.readMergeBase();
  if (mergeBase === undefined || !SAFE_SHA.test(mergeBase)) {
    return refusal("verify.gates.unavailable", "the declared integration base has no merge base");
  }
  const baseTree = await ports.readTree.readTree({ commitSha: mergeBase });
  if (!baseTree.ok) return refusal("verify.gates.unavailable", baseTree.detail);
  const pins = ports.readToolchainPins();
  if (!isToolchainPins(pins)) {
    return refusal("verify.gates.unavailable", "the declared toolchain pins are unreadable");
  }
  const identity: GateIdentity = {
    productTreeHash: productTreeIdentity({
      entries: tree.entries,
      changeFolder: folder,
      changeRef: request.changeRef,
      evidencePaths,
    }).digest,
    baseTreeHash: mergeBaseProductTreeIdentity({
      entries: baseTree.entries,
      changeFolder: folder,
      changeRef: request.changeRef,
      evidencePaths,
    }).digest,
    toolchainHash: toolchainIdentity(pins).digest,
  };
  const excludedPrefixes = productTreeExcludedPrefixes({
    changeFolder: folder,
    changeRef: request.changeRef,
    evidencePaths,
  });
  const dirtyPaths = productTreeDirtyPaths(ports.readDirtyPaths(), excludedPrefixes);
  const decision = decideGateReuse({
    tier: request.tier,
    headSha: head,
    identity,
    dirty: dirtyPaths.length > 0,
    recorded: ports.readRecordedOutcomes(request.changeRef),
  });

  if (decision.kind === "red") {
    // A red outcome already recorded at this head and identity is surfaced as
    // the red verdict it carries; nothing is spawned and nothing is appended.
    return {
      ok: true,
      data: reportOf({
        request,
        head,
        mode: "reuse",
        gateSet: decision.outcome.gateSet,
        identity,
        gates: decision.outcome.gates,
        appended: false,
        overall: "fail",
        steps: [],
      }),
    };
  }

  if (decision.kind === "reuse" && !decision.append) {
    const outcomeOverall = isGreenGateOutcome(decision.outcome) ? "pass" : "fail";
    return {
      ok: true,
      data: reportOf({
        request,
        head,
        mode: "reuse",
        gateSet: decision.outcome.gateSet,
        identity,
        gates: decision.outcome.gates,
        reusedFromSha: decision.recordedHeadSha,
        appended: false,
        overall: outcomeOverall,
        steps: [],
      }),
    };
  }

  if (decision.kind === "reuse") {
    const gateSet = decision.outcome.gateSet;
    const appended = ports.appendOutcome.append({
      changeRef: request.changeRef,
      writer: "verify",
      kind: "gate.outcome",
      eventKey: capsuleGateIdentityEventKey(gateSet, head, identity),
      payload: outcomePayload({
        gateSet,
        head,
        gates: decision.outcome.gates,
        tier: request.tier,
        identity,
        reusedFromSha: decision.recordedHeadSha,
      }),
    });
    if (!appended.ok) return refusal(appended.code, appended.detail, appended.retryable);
    return {
      ok: true,
      data: reportOf({
        request,
        head,
        mode: "reuse",
        gateSet,
        identity,
        gates: decision.outcome.gates,
        reusedFromSha: decision.recordedHeadSha,
        appended: true,
        overall: isGreenGateOutcome(decision.outcome) ? "pass" : "fail",
        steps: [],
      }),
    };
  }

  const steps: { identifier: string; exitCode: number }[] = [];
  const gates: Readonly<Record<string, unknown>>[] = [];
  let overall: "pass" | "fail" = "pass";
  let failingStep: GateRunFailingStep | undefined;
  // DEC-04: the fast tier bounds each step at 120 s; the full tier's steps may
  // legitimately run the whole battery, so they carry no per-step kill.
  const stepTimeoutMs = request.tier === "fast" ? FAST_TIER_STEP_CEILING_MS : undefined;
  const recorder = ports.resourceRecorder;
  const gateStartedAtMs = recorder === undefined ? undefined : safeResourceNow(recorder);
  const gateSpanId =
    recorder === undefined || gateStartedAtMs === undefined
      ? undefined
      : safeResourceSpanId(recorder, {
          kind: "gate",
          changeRef: request.changeRef,
          gateId: GATE_RUN_RESOURCE_GATE_ID,
        });
  const gateHandle =
    recorder === undefined || gateStartedAtMs === undefined
      ? undefined
      : safeBeginResourceSpan(recorder, {
          kind: "gate",
          changeRef: request.changeRef,
          gateId: GATE_RUN_RESOURCE_GATE_ID,
          headSha: head,
          tier: request.tier,
          startedAtMs: gateStartedAtMs,
        });
  const effectiveGateSpanId = gateHandle?.spanId ?? gateSpanId;
  const recordStepSpan = (
    stepId: string,
    startedAtMs: number | undefined,
    endedAtMs: number | undefined,
  ): void => {
    if (recorder === undefined || effectiveGateSpanId === undefined) return;
    const start = startedAtMs ?? gateStartedAtMs;
    if (start === undefined) return;
    const span = buildResourceSpanRecord({
      spanId: safeResourceSpanId(recorder, {
        kind: "gate-step",
        changeRef: request.changeRef,
        gateId: GATE_RUN_RESOURCE_GATE_ID,
        stepId,
      }),
      kind: "gate-step",
      changeRef: request.changeRef,
      gateId: GATE_RUN_RESOURCE_GATE_ID,
      headSha: head,
      tier: request.tier,
      parentSpanId: effectiveGateSpanId,
      stepId,
      startedAtMs: start,
      ...(endedAtMs === undefined ? {} : { endedAtMs }),
      status: endedAtMs === undefined ? "unclosed" : "closed",
    });
    safeRecordSpan(recorder, span);
  };
  for (const step of plan.plan) {
    const stepStartedAtMs = recorder === undefined ? undefined : safeResourceNow(recorder);
    const stepHandle =
      recorder === undefined || stepStartedAtMs === undefined
        ? undefined
        : safeBeginResourceSpan(recorder, {
            kind: "gate-step",
            changeRef: request.changeRef,
            gateId: GATE_RUN_RESOURCE_GATE_ID,
            headSha: head,
            tier: request.tier,
            ...(effectiveGateSpanId === undefined ? {} : { parentSpanId: effectiveGateSpanId }),
            stepId: step.identifier,
            startedAtMs: stepStartedAtMs,
          });
    const spawned = await ports.spawnStep(step.argv, {
      tier: request.tier,
      timeoutMs: stepTimeoutMs,
    });
    const stepEndedAtMs = recorder === undefined ? undefined : safeResourceNow(recorder);
    if (stepHandle !== undefined) {
      safeFinishResourceSpan(stepHandle, stepEndedAtMs);
    } else {
      recordStepSpan(step.identifier, stepStartedAtMs, stepEndedAtMs);
    }
    steps.push({ identifier: step.identifier, exitCode: spawned.exitCode });
    gates.push({ gate: step.identifier, verdict: spawned.exitCode === 0 ? "pass" : "fail" });
    if (spawned.exitCode !== 0) {
      overall = "fail";
      const tail = gateRunOutputTail(spawned.output ?? "", ports.redactOutput);
      failingStep = {
        id: step.identifier,
        argv: step.argv,
        exitCode: spawned.exitCode,
        outputTail: tail.outputTail,
        outputTruncated: tail.outputTruncated,
      };
      break;
    }
  }
  if (recorder !== undefined && gateStartedAtMs !== undefined) {
    const gateEndedAtMs = safeResourceNow(recorder);
    if (gateHandle !== undefined) {
      safeFinishResourceSpan(gateHandle, gateEndedAtMs);
    } else if (gateSpanId !== undefined) {
      const span = buildResourceSpanRecord({
        spanId: gateSpanId,
        kind: "gate",
        changeRef: request.changeRef,
        gateId: GATE_RUN_RESOURCE_GATE_ID,
        headSha: head,
        tier: request.tier,
        startedAtMs: gateStartedAtMs,
        ...(gateEndedAtMs === undefined ? {} : { endedAtMs: gateEndedAtMs }),
        status: gateEndedAtMs === undefined ? "unclosed" : "closed",
      });
      safeRecordSpan(recorder, span);
    }
  }
  const gateSet = GATE_SET_BY_TIER[request.tier];
  const appended = ports.appendOutcome.append({
    changeRef: request.changeRef,
    writer: "verify",
    kind: "gate.outcome",
    eventKey: capsuleGateIdentityEventKey(gateSet, head, identity),
    payload: outcomePayload({ gateSet, head, gates, tier: request.tier, identity }),
  });
  if (!appended.ok) return refusal(appended.code, appended.detail, appended.retryable);
  const data = reportOf({
    request,
    head,
    mode: "run",
    gateSet,
    identity,
    gates,
    appended: true,
    overall,
    steps,
  });
  if (overall === "fail" && failingStep !== undefined) {
    const summary = [
      `${request.tier} tier failed at step ${failingStep.id} exit=${String(failingStep.exitCode)}`,
      `argv: ${failingStep.argv.join(" ")}`,
      `output tail${failingStep.outputTruncated ? " (truncated)" : ""}:`,
      failingStep.outputTail.length === 0 ? "(no output)" : failingStep.outputTail,
    ].join("\n");
    return refusal("verify.gates.failed", summary, false, failingStep);
  }
  return { ok: true, data };
};

const reportOf = (input: {
  readonly request: GateRunRequest;
  readonly head: string;
  readonly mode: "reuse" | "run";
  readonly gateSet: string;
  readonly identity: GateIdentity;
  readonly gates: readonly Readonly<Record<string, unknown>>[];
  readonly reusedFromSha?: string;
  readonly appended: boolean;
  readonly overall: "pass" | "fail";
  readonly steps: readonly { readonly identifier: string; readonly exitCode: number }[];
}): GateRunReport => ({
  schemaVersion: "delivery.gate-run.v1",
  target: "gate-run",
  changeRef: input.request.changeRef,
  tier: input.request.tier,
  head: input.head,
  mode: input.mode,
  gateSet: input.gateSet,
  productTreeHash: input.identity.productTreeHash,
  baseTreeHash: input.identity.baseTreeHash,
  toolchainHash: input.identity.toolchainHash,
  ...(input.reusedFromSha === undefined ? {} : { reusedFromSha: input.reusedFromSha }),
  appended: input.appended,
  overall: input.overall,
  steps: input.steps,
});

/** Re-exported so the CLI and tests can name the recorded shape without a second module. */
export type { RecordedOutcome };
