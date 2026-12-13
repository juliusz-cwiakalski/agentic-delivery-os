/**
 * The declared gate tiers' read, projection and evidence-path grammar
 * (GH-520 PH-01; DEC-02, DEC-04, DEC-05, API-5).
 *
 * Pure domain code. The typed `verify.tiers` declaration is validated against
 * the closed step table (unknown identifier, duplicate, tier membership and the
 * full tier's exact chain order), then projected into the ordered plan both the
 * CLI and `pnpm check:fast` consume. The subset and refinement relation to the
 * aggregate chain is declared in the table; the chain itself is read only by
 * the gate-wiring test that reads `package.json`.
 *
 * The evidence-path grammar validates identifiers and values only. Commit-tree
 * membership arrives through the injected directory predicate; nothing here
 * reads a file, a clock, an environment variable or a child process.
 */
import {
  FAST_TIER_STEP_IDS,
  GATE_CHAIN_STEP_IDS,
  GATE_EVIDENCE_PATH_MAX_CHARS,
  GATE_STEP_TABLE,
  GATE_TIER_STEP_IDS,
  type GatePlanStep,
  type GateStepDeclaration,
  type GateStepIdentifier,
  type GateTierId,
  type VerifyTiersDeclaration,
} from "#contracts";

const INVALID = "config.value.invalid" as const;

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const invalid = (
  detail: string,
): { readonly ok: false; readonly code: typeof INVALID; readonly detail: string } => ({
  ok: false,
  code: INVALID,
  detail,
});

/** The declared entry of one known identifier, widened past the literal tuple union. */
const stepDeclarationOf = (identifier: GateStepIdentifier): GateStepDeclaration =>
  GATE_STEP_TABLE[identifier];

/** The read outcome of one raw `verify.tiers` node. */
export type VerifyTiersConfigRead =
  | { readonly ok: true; readonly declared: false }
  | { readonly ok: true; readonly declared: true; readonly value: VerifyTiersDeclaration }
  | { readonly ok: false; readonly code: typeof INVALID; readonly detail: string };

/** The read outcome of one raw `verify.evidence-paths` node. */
export type VerifyEvidencePathsRead =
  | { readonly ok: true; readonly declared: false }
  | { readonly ok: true; readonly declared: true; readonly value: readonly string[] }
  | { readonly ok: false; readonly code: typeof INVALID; readonly detail: string };

/** The projected ordered plan, or the refusal that stopped the projection. */
export type GatePlanRead =
  | { readonly ok: true; readonly plan: readonly GatePlanStep[] }
  | { readonly ok: false; readonly code: typeof INVALID; readonly detail: string };

/** The injected facts the evidence-path grammar needs; nothing is read here. */
export type GateEvidencePathContext = {
  /** True when the prefix is a directory in the committed tree. */
  readonly isCommittedDirectory: (prefix: string) => boolean;
};

/** The declared identifiers of one tier, validated as known and membership-bearing. */
const tierIdentifiersOf = (
  tier: GateTierId,
  value: unknown,
):
  | { readonly ok: true; readonly value: readonly string[] }
  | { readonly ok: false; readonly detail: string } => {
  if (!Array.isArray(value) || value.length === 0) {
    return { ok: false, detail: `tiers.${tier}.empty-or-not-a-list` };
  }
  const seen = new Set<string>();
  const identifiers: string[] = [];
  for (const entry of value) {
    if (!isGateStepIdentifier(entry)) return { ok: false, detail: `tiers.${tier}.unknown-step` };
    if (seen.has(entry)) return { ok: false, detail: `tiers.${tier}.duplicate-step` };
    if (!stepDeclarationOf(entry).tiers.includes(tier)) {
      return { ok: false, detail: `tiers.${tier}.step-outside-membership` };
    }
    seen.add(entry);
    identifiers.push(entry);
  }
  return { ok: true, value: identifiers };
};

/** True for one identifier the closed step table declares. */
export const isGateStepIdentifier = (value: unknown): value is GateStepIdentifier =>
  typeof value === "string" && Object.hasOwn(GATE_STEP_TABLE, value);

/**
 * Validate one raw `verify.tiers` node. Absent is never a defect. An unknown
 * identifier, a duplicate, a step outside the tier's declared membership, a
 * full tier that is not the exact chain order, or a fast tier that omits or
 * adds a declared fast step is `config.value.invalid`; no default tier is
 * invented.
 */
export const resolveVerifyTiers = (raw: unknown): VerifyTiersConfigRead => {
  if (raw === undefined) return { ok: true, declared: false };
  if (!isRecord(raw)) return invalid("tiers.not-an-object");
  const keys = Object.keys(raw).sort();
  if (keys.length !== 2 || keys[0] !== "fast" || keys[1] !== "full") {
    return invalid("tiers.undeclared-or-missing-key");
  }
  const fast = tierIdentifiersOf("fast", raw.fast);
  if (!fast.ok) return invalid(fast.detail);
  const full = tierIdentifiersOf("full", raw.full);
  if (!full.ok) return invalid(full.detail);
  if (full.value.length !== GATE_CHAIN_STEP_IDS.length) {
    return invalid("tiers.full.incomplete-chain");
  }
  for (const [index, identifier] of GATE_CHAIN_STEP_IDS.entries()) {
    if (full.value[index] !== identifier) return invalid("tiers.full.chain-order");
  }
  if (
    fast.value.length !== FAST_TIER_STEP_IDS.length ||
    FAST_TIER_STEP_IDS.some((identifier) => !fast.value.includes(identifier))
  ) {
    return invalid("tiers.fast.membership-mismatch");
  }
  for (const identifier of fast.value) {
    if (!isGateStepIdentifier(identifier)) return invalid("tiers.fast.unknown-step");
    const declaration = stepDeclarationOf(identifier);
    const refines = declaration.refines;
    const target = refines ?? identifier;
    if (!GATE_CHAIN_STEP_IDS.some((chainStep) => chainStep === target)) {
      return invalid("tiers.fast.undeclared-refinement");
    }
    if (refines !== undefined && !full.value.includes(refines)) {
      return invalid("tiers.fast.refinement-outside-full");
    }
  }
  return { ok: true, declared: true, value: { fast: fast.value, full: full.value } };
};

/**
 * Project one declared tier into its ordered plan. The declaration is validated
 * first, then each identifier resolves to its table argv vector and input
 * paths; an absent declaration projects nothing and is refused.
 */
export const gateTierPlan = (
  tiers: VerifyTiersDeclaration | undefined,
  tier: GateTierId,
): GatePlanRead => {
  const read = resolveVerifyTiers(tiers);
  if (!read.ok) return { ok: false, code: read.code, detail: read.detail };
  if (!read.declared) return { ok: false, code: INVALID, detail: "tiers.absent" };
  const identifiers = read.value[tier];
  const plan: GatePlanStep[] = [];
  for (const identifier of identifiers) {
    if (!isGateStepIdentifier(identifier)) {
      return { ok: false, code: INVALID, detail: "tiers.unknown-step" };
    }
    const declaration = stepDeclarationOf(identifier);
    plan.push({ identifier, argv: declaration.argv, inputPaths: declaration.inputPaths });
  }
  return { ok: true, plan };
};

/** The ordered membership of one declared tier, or an empty list when absent. */
export const declaredTierSteps = (tier: GateTierId): readonly GateStepIdentifier[] =>
  GATE_TIER_STEP_IDS[tier];

/** Strip one trailing slash and a leading `./`; the comparison form of one path. */
const comparisonPath = (value: string): string => {
  const withoutTrailing = value.endsWith("/") ? value.slice(0, -1) : value;
  return withoutTrailing.startsWith("./") ? withoutTrailing.slice(2) : withoutTrailing;
};

/** True when one prefix equals or contains the other at a segment boundary. */
const prefixesOverlap = (left: string, right: string): boolean => {
  const a = comparisonPath(left);
  const b = comparisonPath(right);
  return a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);
};

/** True when the character is an ASCII control or a Unicode format control. */
const hasControlCharacter = (value: string): boolean => {
  for (const character of value) {
    const point = character.codePointAt(0) ?? 0;
    if (point <= 0x1f || (point >= 0x7f && point <= 0x9f)) return true;
    if (point === 0x2028 || point === 0x2029) return true;
    if (/\p{Cf}/u.test(character)) return true;
  }
  return false;
};

/**
 * Every closed-grammar and exclusion-rule violation of one candidate entry.
 * The exclusion rule refuses a prefix a declared step reads in a way that can
 * change its verdict; the caller supplies no permission to except one.
 */
export const evidencePathViolations = (
  entry: unknown,
  steps: typeof GATE_STEP_TABLE = GATE_STEP_TABLE,
): readonly string[] => {
  if (typeof entry !== "string") return ["evidence-path.not-a-string"];
  const violations: string[] = [];
  if (entry.length === 0) violations.push("evidence-path.empty");
  if (entry.length > GATE_EVIDENCE_PATH_MAX_CHARS) violations.push("evidence-path.too-long");
  if (hasControlCharacter(entry)) violations.push("evidence-path.control-character");
  if (entry.includes("\\")) violations.push("evidence-path.backslash");
  if (entry.startsWith("/")) violations.push("evidence-path.absolute");
  if (!entry.endsWith("/")) violations.push("evidence-path.unterminated");
  const stripped = entry.endsWith("/") ? entry.slice(0, -1) : entry;
  if (stripped === "" || stripped === "." || stripped === "..") {
    violations.push("evidence-path.whole-tree");
    return violations;
  }
  const segments = stripped.split("/");
  if (segments.length < 2) violations.push("evidence-path.single-segment");
  if (segments.some((segment) => segment.length === 0 || segment === "." || segment === "..")) {
    violations.push("evidence-path.segment");
  }
  if (segments.some((segment) => /[*?[\]]/u.test(segment))) {
    violations.push("evidence-path.wildcard");
  }
  for (const [identifier, declaration] of Object.entries(steps)) {
    for (const inputPath of declaration.inputPaths) {
      if (prefixesOverlap(entry, inputPath)) {
        violations.push(`evidence-path.read-by-step:${identifier}`);
      }
    }
  }
  return violations;
};

/**
 * Validate one raw `verify.evidence-paths` node. Absent is never a defect; an
 * empty list declares no extra prefix. Each entry must satisfy the closed
 * grammar, be unique, and name a directory the injected committed-tree read
 * reports; otherwise the node is `config.value.invalid` before any reuse is
 * computed.
 */
export const resolveVerifyEvidencePaths = (
  raw: unknown,
  context: GateEvidencePathContext,
): VerifyEvidencePathsRead => {
  if (raw === undefined) return { ok: true, declared: false };
  if (!Array.isArray(raw)) return invalid("evidence-paths.not-a-list");
  const seen = new Set<string>();
  const value: string[] = [];
  for (const entry of raw) {
    if (typeof entry !== "string") return invalid("evidence-paths.not-a-string");
    const violations = evidencePathViolations(entry);
    if (violations.length > 0) return invalid(violations.join(";"));
    if (seen.has(entry)) return invalid("evidence-paths.duplicate");
    if (!context.isCommittedDirectory(entry)) {
      return invalid("evidence-paths.not-a-directory");
    }
    seen.add(entry);
    value.push(entry);
  }
  return { ok: true, declared: true, value };
};
