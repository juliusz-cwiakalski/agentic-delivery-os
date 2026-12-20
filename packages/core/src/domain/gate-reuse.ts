/**
 * The gate-outcome reuse decision (GH-520 PH-03; DEC-03, API-3).
 *
 * Pure domain code. It reads recorded `gate.outcome` payloads and the current
 * product, merge-base and toolchain identities and answers reuse or run with a
 * closed reason. It accepts only a green full-tier outcome whose three
 * identities equal the current ones, refuses a fast-tier outcome for a
 * full-tier question, refuses reuse on a dirty working tree, and appends
 * nothing when the current head already carries the same identity.
 *
 * No clock, no I/O and no ambient read: the capture, the clean-tree check and
 * the identity computation arrive as values.
 */
import { type CapsuleEvent, GATE_SET_FAST, GATE_SET_FULL, type GateTierId } from "#contracts";
import { deriveCapsuleEventKey } from "./capsule.js";

/** The closed run reasons the decision answers. */
export const GATE_REUSE_RUN_REASONS = [
  "fast-tier-not-reusable",
  "dirty-tree",
  "no-recorded-outcome",
  "fast-tier-outcome-never-full",
  "product-tree-mismatch",
  "base-tree-mismatch",
  "toolchain-mismatch",
  "no-green-full-tier-outcome",
] as const;

/** One closed run reason. */
export type GateReuseRunReason = (typeof GATE_REUSE_RUN_REASONS)[number];

/** The three identities one outcome is decided on. */
export type GateIdentity = {
  readonly productTreeHash: string;
  readonly baseTreeHash: string;
  readonly toolchainHash: string;
};

/** One recorded `gate.outcome` payload the decision reads. */
export type RecordedGateOutcome = {
  readonly gateSet: string;
  readonly headSha: string;
  readonly gates: readonly Readonly<Record<string, unknown>>[];
  readonly tier?: "fast" | "full";
  readonly productTreeHash?: string;
  readonly baseTreeHash?: string;
  readonly toolchainHash?: string;
  readonly reusedFromSha?: string;
};

/** The decision input: the requested tier, the current head and the recorded list. */
export type GateReuseInput = {
  readonly tier: GateTierId;
  readonly headSha: string;
  readonly identity: GateIdentity;
  readonly dirty: boolean;
  readonly recorded: readonly RecordedGateOutcome[];
};

/** The decision answer: one reuse (with or without an append) or one run. */
export type GateReuseDecision =
  | {
      readonly kind: "reuse";
      readonly recordedHeadSha: string;
      readonly append: boolean;
      readonly outcome: RecordedGateOutcome;
    }
  | { readonly kind: "red"; readonly outcome: RecordedGateOutcome }
  | { readonly kind: "run"; readonly reason: GateReuseRunReason };

/** The gate-outcome tier of one recorded payload; an absent tier is not inferred. */
export const recordedGateTier = (outcome: RecordedGateOutcome): "fast" | "full" | undefined =>
  outcome.tier;

/** True when every recorded gate carries a green verdict and at least one exists. */
export const isGreenGateOutcome = (outcome: RecordedGateOutcome): boolean =>
  outcome.gates.length > 0 &&
  outcome.gates.every((gate) => gate.verdict === "pass" || gate.verdict === "green");

/** True when the recorded outcome carries the current three identities. */
export const sameGateIdentity = (outcome: RecordedGateOutcome, identity: GateIdentity): boolean =>
  outcome.productTreeHash === identity.productTreeHash &&
  outcome.baseTreeHash === identity.baseTreeHash &&
  outcome.toolchainHash === identity.toolchainHash;

/**
 * The identity-scoped event key: the gate set, the head and the three hashes.
 * The delivered head-bound key stays the derivation for a payload without
 * provenance, so a delivered event keeps its key.
 */
export const capsuleGateIdentityEventKey = (
  gateSet: string,
  headSha: string,
  identity: GateIdentity,
): string =>
  deriveCapsuleEventKey([
    gateSet,
    headSha,
    identity.productTreeHash,
    identity.baseTreeHash,
    identity.toolchainHash,
  ]);

/**
 * Decide whether the requested tier reuses a recorded outcome. Reuse is only a
 * full-tier answer over a green full-tier outcome; every other shape answers
 * run with the first mismatch reason in the closed order.
 */
export const decideGateReuse = (input: GateReuseInput): GateReuseDecision => {
  if (input.tier !== "full") return { kind: "run", reason: "fast-tier-not-reusable" };
  if (input.dirty) return { kind: "run", reason: "dirty-tree" };
  const fullOutcomes = input.recorded.filter(
    (outcome) => outcome.gateSet === GATE_SET_FULL && outcome.tier === "full",
  );
  const existing = fullOutcomes.find(
    (outcome) => outcome.headSha === input.headSha && sameGateIdentity(outcome, input.identity),
  );
  if (existing !== undefined) {
    // An outcome already recorded at this head and identity is answered as the
    // verdict it carries: a red record is never answered as a pass and is never
    // silently re-run into one.
    return isGreenGateOutcome(existing)
      ? {
          kind: "reuse",
          recordedHeadSha: existing.headSha,
          append: false,
          outcome: existing,
        }
      : { kind: "red", outcome: existing };
  }
  const candidate = fullOutcomes.find(
    (outcome) => isGreenGateOutcome(outcome) && sameGateIdentity(outcome, input.identity),
  );
  if (candidate !== undefined) {
    return {
      kind: "reuse",
      recordedHeadSha: candidate.headSha,
      append: true,
      outcome: candidate,
    };
  }
  const greenFull = fullOutcomes.filter(isGreenGateOutcome);
  if (greenFull.length === 0) {
    const sawFast = input.recorded.some(
      (outcome) => outcome.gateSet === GATE_SET_FAST || outcome.tier === "fast",
    );
    return {
      kind: "run",
      reason: sawFast ? "fast-tier-outcome-never-full" : "no-recorded-outcome",
    };
  }
  if (!greenFull.some((outcome) => outcome.productTreeHash === input.identity.productTreeHash)) {
    return { kind: "run", reason: "product-tree-mismatch" };
  }
  if (!greenFull.some((outcome) => outcome.baseTreeHash === input.identity.baseTreeHash)) {
    return { kind: "run", reason: "base-tree-mismatch" };
  }
  if (!greenFull.some((outcome) => outcome.toolchainHash === input.identity.toolchainHash)) {
    return { kind: "run", reason: "toolchain-mismatch" };
  }
  return { kind: "run", reason: "no-green-full-tier-outcome" };
};

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The closed classification of the latest recorded lint gate outcome. */
export type RecordedPathOnlyLintStatus =
  | "absent"
  | "malformed"
  | "green"
  | "non-path"
  | "path-only";

/** What the latest recorded lint outcome says about the path-only trigger. */
export type RecordedPathOnlyLintOutcome = {
  readonly status: RecordedPathOnlyLintStatus;
  readonly headSha?: string;
  readonly blockingCode?: string;
  readonly blockingGateId?: string;
  /** True when a contract.written event follows the latest lint outcome. */
  readonly contractWrittenAfter: boolean;
};

/**
 * Read the latest recorded lint gate outcome and report whether step `paths`
 * is its only non-passing gate (a verdict outside `pass` and `skipped`) with
 * one of the injected path reason codes.
 *
 * Leaf helper shared by the contract write and admission domains; the gate set
 * and reason vocabulary arrive as arguments so this module imports neither.
 */
export const recordedPathOnlyLintOutcome = (input: {
  readonly events: readonly CapsuleEvent[];
  readonly gateSet: string;
  readonly pathReasons: readonly string[];
}): RecordedPathOnlyLintOutcome => {
  let latest: { readonly outcome: RecordedGateOutcome; readonly index: number } | undefined;
  let malformedIndex = -1;
  for (const [index, event] of input.events.entries()) {
    if (event.kind !== "gate.outcome") continue;
    const payload: unknown = event.payload;
    if (!isRecord(payload)) continue;
    if (payload.gateSet !== input.gateSet) continue;
    const outcome = recordedGateOutcomeOf(payload);
    if (outcome === undefined || outcome.gateSet !== input.gateSet) {
      latest = undefined;
      malformedIndex = index;
      continue;
    }
    latest = { outcome, index };
    malformedIndex = -1;
  }
  if (malformedIndex >= 0) return { status: "malformed", contractWrittenAfter: false };
  if (latest === undefined) return { status: "absent", contractWrittenAfter: false };
  const contractWrittenAfter = input.events
    .slice(latest.index + 1)
    .some((event) => event.kind === "contract.written");
  const nonPassing = latest.outcome.gates.filter(
    (gate) => gate.verdict !== "pass" && gate.verdict !== "skipped",
  );
  if (nonPassing.length === 0) {
    return { status: "green", headSha: latest.outcome.headSha, contractWrittenAfter };
  }
  const describe = (
    gate: Readonly<Record<string, unknown>> | undefined,
  ): {
    readonly gateId: string;
    readonly reason: string;
  } => ({
    gateId: typeof gate?.gateId === "string" && gate.gateId.length > 0 ? gate.gateId : "gate",
    reason:
      typeof gate?.reason === "string" && gate.reason.length > 0
        ? gate.reason
        : typeof gate?.verdict === "string"
          ? gate.verdict
          : "non-passing verdict",
  });
  const isPathOnly = (gate: Readonly<Record<string, unknown>> | undefined): boolean => {
    const described = describe(gate);
    return described.gateId === "paths" && input.pathReasons.includes(described.reason);
  };
  const single = nonPassing.length === 1 ? nonPassing[0] : undefined;
  if (isPathOnly(single)) {
    const described = describe(single);
    return {
      status: "path-only",
      headSha: latest.outcome.headSha,
      blockingCode: described.reason,
      blockingGateId: described.gateId,
      contractWrittenAfter,
    };
  }
  const blocking = nonPassing.find((gate) => !isPathOnly(gate)) ?? nonPassing[0];
  const described = describe(blocking);
  return {
    status: "non-path",
    headSha: latest.outcome.headSha,
    blockingCode: described.reason,
    blockingGateId: described.gateId,
    contractWrittenAfter,
  };
};

/** Map one raw capsule payload onto the recorded outcome the decision reads. */
export const recordedGateOutcomeOf = (payload: unknown): RecordedGateOutcome | undefined => {
  if (!isRecord(payload)) return undefined;
  const gateSet = payload.gateSet;
  const headSha = payload.headSha;
  const gates = payload.gates;
  if (typeof gateSet !== "string" || typeof headSha !== "string" || !Array.isArray(gates)) {
    return undefined;
  }
  // RFIND-34: a gates array that mixes entries and non-records is malformed,
  // not a filtered subset; refusing it keeps admission fail-closed.
  if (!gates.every(isRecord)) return undefined;
  const tier = payload.tier === "fast" ? "fast" : payload.tier === "full" ? "full" : undefined;
  const productTreeHash = payload.productTreeHash;
  const baseTreeHash = payload.baseTreeHash;
  const toolchainHash = payload.toolchainHash;
  const hasProvenance =
    typeof productTreeHash === "string" &&
    typeof baseTreeHash === "string" &&
    typeof toolchainHash === "string";
  if (!hasProvenance) {
    return {
      gateSet,
      headSha,
      gates: gates as readonly Readonly<Record<string, unknown>>[],
      ...(tier === undefined ? {} : { tier }),
    };
  }
  return {
    gateSet,
    headSha,
    gates: gates as readonly Readonly<Record<string, unknown>>[],
    ...(tier === undefined ? {} : { tier }),
    productTreeHash,
    baseTreeHash,
    toolchainHash,
    ...(typeof payload.reusedFromSha === "string" ? { reusedFromSha: payload.reusedFromSha } : {}),
  };
};
