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
  GATE_SET_BY_TIER,
  type GateTierId,
  type ToolchainPins,
  type TreeReadPort,
} from "#contracts";
import {
  capsuleGateIdentityEventKey,
  decideGateReuse,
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
  productTreeIdentity,
  toolchainIdentity,
} from "../domain/product-tree.js";

/** One step's spawn outcome; the argv always comes from the declared table. */
export type GateStepSpawnResult = {
  readonly exitCode: number;
};

/** Everything the orchestration reads or writes; all effects arrive injected. */
export type GateRunPorts = {
  readonly readHead: () => string | undefined;
  readonly readMergeBase: () => string | undefined;
  readonly readTree: TreeReadPort;
  readonly readToolchainPins: () => ToolchainPins | undefined;
  readonly readDirty: () => boolean;
  readonly readRecordedOutcomes: (changeRef: string) => readonly RecordedGateOutcome[];
  /** The raw `verify.tiers` node; validation happens in this orchestration. */
  readonly readTiers: () => unknown;
  /** The raw `verify.evidence-paths` node. */
  readonly readEvidencePaths: () => unknown;
  readonly isCommittedDirectory: (prefix: string) => boolean;
  readonly changeFolderOf: (changeRef: string) => string | undefined;
  readonly appendOutcome: CapsuleProducerPort;
  readonly spawnStep: (argv: readonly string[]) => GateStepSpawnResult;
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
    };

const refusal = (code: string, summary: string, retryable?: boolean): GateRunOutcome => ({
  ok: false,
  code,
  summary,
  ...(retryable === undefined ? {} : { retryable }),
});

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
  const decision = decideGateReuse({
    tier: request.tier,
    headSha: head,
    identity,
    dirty: ports.readDirty(),
    recorded: ports.readRecordedOutcomes(request.changeRef),
  });

  if (decision.kind === "reuse" && !decision.append) {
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
        overall: "pass",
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
        overall: "pass",
        steps: [],
      }),
    };
  }

  const steps: { identifier: string; exitCode: number }[] = [];
  const gates: Readonly<Record<string, unknown>>[] = [];
  let overall: "pass" | "fail" = "pass";
  for (const step of plan.plan) {
    const spawned = ports.spawnStep(step.argv);
    steps.push({ identifier: step.identifier, exitCode: spawned.exitCode });
    gates.push({ gate: step.identifier, verdict: spawned.exitCode === 0 ? "green" : "red" });
    if (spawned.exitCode !== 0) {
      overall = "fail";
      break;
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
  if (overall === "fail") {
    return refusal("verify.gates.failed", `${request.tier} tier failed`);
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
