/**
 * The contract-as-scope projection (GH-435 F-7/F-10, DM-10, DEC-22).
 *
 * A change delivered on a contract alone carries its declared scope in the
 * contract's `work` section. This module projects that section into the
 * `delivery.plan.v1` read model the delivered plan seam, the commit primitive,
 * `phase complete`, `lint plan` and the ceremony tier already consume, so the
 * contract is the plan source rather than a third source.
 *
 * The projection emits exactly the DM-10 table's fields and invents none:
 * `schemaVersion`, `workItemRef`, the pm-notes-variant `tier` with canonical
 * 1..11 `tier.phases`, and each phase's `id`, `title`, `kind: delivery`,
 * `leaseClass: lease-taking`, classified `scope`, `leases`, `weightClass` and
 * `doneArtifacts`. `summary`, `interactions`, `defaultLeases`,
 * `defaultWeightClass`, `members` and `tier.escalationTriggers` are omitted.
 *
 * Runtime-neutral: no I/O, clock, randomness or environment access. The
 * contract's own validation is the parser's; this module reads the already
 * validated value and never repairs one.
 */
import {
  CANONICAL_PHASE_IDS,
  type ContractAccess,
  type ContractEdit,
  PLAN_ARTIFACT_DEFAULT_ORIGIN,
  PLAN_SCHEMA_VERSION,
  type PlanArtifactOrigin,
  type PlanDocument,
  type PlanDoneArtifacts,
  type PlanLeaseClass,
  type PlanPhase,
  type PlanPhaseKind,
  type PlanScope,
  PM_NOTES_REQUIRED_PHASES_BY_VARIANT,
  type PmNotesVariant,
} from "#contracts";

/** The effective variant of an absent or unknown declaration (absence means full). */
export const effectiveVariantOf = (value: unknown): PmNotesVariant =>
  value === "lite" ? "lite" : "full";

/** The canonical 1..11 indices of a variant's pinned phase set, in canonical order. */
export const canonicalPhaseIndicesForVariant = (variant: PmNotesVariant): readonly number[] => {
  const required = PM_NOTES_REQUIRED_PHASES_BY_VARIANT[variant];
  return CANONICAL_PHASE_IDS.flatMap((phaseId, index) =>
    (required as readonly string[]).includes(phaseId) ? [index + 1] : [],
  );
};

/** One declared contract path as the projection reads it; defaults are the parser's. */
export type ContractScopePath = {
  readonly path: string;
  readonly access?: ContractAccess;
  readonly edit?: ContractEdit;
};

/** One declared work step; only its own paths contribute to the phase scope. */
export type ContractScopeStep = {
  readonly paths?: readonly ContractScopePath[];
};

/**
 * One declared work phase, structurally narrowed to the fields the projection
 * reads. The contract's own phase type is assignable to it, so the projection
 * never demands a field the contract does not declare.
 */
export type ContractScopePhase = {
  readonly id: string;
  readonly title: string;
  readonly paths?: readonly ContractScopePath[];
  readonly steps?: readonly ContractScopeStep[];
  readonly leases?: readonly string[];
  readonly weightClass?: string;
  readonly doneArtifacts?: PlanDoneArtifacts;
};

/** The declared work section, structurally narrowed. */
export type ContractScopeWork = {
  readonly phases: readonly ContractScopePhase[];
};

/** The projection input: a change ref, its declared work and its recorded variant. */
export type ContractScopeInput = {
  readonly changeRef: string;
  readonly work: ContractScopeWork;
  /** The change's pm-notes `variant`; absent or invalid reads `full`. */
  readonly variant?: unknown;
};

/** The projected artifact path: the plan `plan validate` echoes names its source. */
export const projectedPlanArtifactPath = (changeRef: string): string =>
  `chg-${changeRef}-contract.yaml`;

/**
 * Classify one declared path by shape: a glob is a package pattern, a trailing
 * slash marks a folder prefix, and every other path is an exact file path.
 */
const classifyPath = (declared: string): "files" | "packages" | "folders" => {
  const path = declared.trim();
  if (path.includes("*") || path.includes("?")) return "packages";
  return path.endsWith("/") ? "folders" : "files";
};

/** Normalize one declared path for the plan scope without touching the filesystem. */
const planPathOf = (declared: string): string => {
  let path = declared.trim().replaceAll("\\", "/");
  while (path.startsWith("./")) path = path.slice(2);
  path = path.replace(/\/+/g, "/");
  if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  return path;
};

/**
 * The phase's effective declared paths: its own when it declares any, else the
 * union of its steps' paths (the effective set AC-F1-7 defines). Paths that
 * live only on a step still project, so no projected phase is path-less.
 */
const effectivePathsOf = (phase: ContractScopePhase): readonly ContractScopePath[] => {
  if (phase.paths !== undefined && phase.paths.length > 0) return phase.paths;
  const union: ContractScopePath[] = [];
  const seen = new Set<string>();
  for (const step of phase.steps ?? []) {
    for (const declared of step.paths ?? []) {
      const path = planPathOf(declared.path);
      if (seen.has(path)) continue;
      seen.add(path);
      union.push(declared);
    }
  }
  return union;
};

/** Classify the effective path set into the plan's three scope keys. */
const scopeOfContractPhase = (phase: ContractScopePhase): PlanScope => {
  const files: string[] = [];
  const packages: string[] = [];
  const folders: string[] = [];
  for (const declared of effectivePathsOf(phase)) {
    const bucket = classifyPath(declared.path);
    const path = planPathOf(declared.path);
    if (bucket === "packages") packages.push(path);
    else if (bucket === "folders") folders.push(path);
    else files.push(path);
  }
  return {
    ...(files.length === 0 ? {} : { files }),
    ...(packages.length === 0 ? {} : { packages }),
    ...(folders.length === 0 ? {} : { folders }),
  };
};

/**
 * The `PH-<nn>` numeric part, or the phase's 1-based position when it is not
 * numeric (GH-526 DEC-01). A numeric `PH-00` projects as ordinal 0 instead of
 * falling back to the position, so it never silently collides with `PH-01`.
 */
const phaseOrdinalOf = (id: string, index: number): number => {
  const digits = /^PH-(\d+)$/.exec(id.trim());
  if (digits === null) return index + 1;
  const parsed = Number.parseInt(digits[1] as string, 10);
  return Number.isInteger(parsed) ? parsed : index + 1;
};

const PROJECTED_KIND: PlanPhaseKind = "delivery";
const PROJECTED_LEASE_CLASS: PlanLeaseClass = "lease-taking";

/** Project one work phase onto the plan's phase shape. */
const planPhaseOfContract = (phase: ContractScopePhase, index: number): PlanPhase => ({
  id: phaseOrdinalOf(phase.id, index),
  title: phase.title,
  kind: PROJECTED_KIND,
  leaseClass: PROJECTED_LEASE_CLASS,
  scope: scopeOfContractPhase(phase),
  leases: [...(phase.leases ?? [])],
  ...(phase.weightClass === undefined ? {} : { weightClass: phase.weightClass }),
  ...(phase.doneArtifacts === undefined ? {} : { doneArtifacts: phase.doneArtifacts }),
});

/**
 * Project the contract's `work` section onto the `delivery.plan.v1` model.
 *
 * `tier.name` is the recorded variant and `tier.phases` its canonical indices,
 * so a `lite` change reads `lite` with no `tier-mismatch`; more work phases
 * than the canonical eleven stay in `phases` and never enlarge `tier.phases`.
 */
export const deriveContractPlan = (input: ContractScopeInput): PlanDocument => {
  const variant = effectiveVariantOf(input.variant);
  return {
    schemaVersion: PLAN_SCHEMA_VERSION,
    workItemRef: input.changeRef,
    tier: { name: variant, phases: canonicalPhaseIndicesForVariant(variant) },
    phases: input.work.phases.map(planPhaseOfContract),
  };
};

/** One YAML flow scalar: the JSON quoting rule is a valid YAML 1.2 double-quoted scalar. */
const scalar = (value: string): string => JSON.stringify(value);

const emitScope = (scope: PlanScope): readonly string[] => {
  const lines: string[] = [];
  for (const key of ["files", "packages", "folders"] as const) {
    const values = scope[key];
    if (values === undefined || values.length === 0) continue;
    lines.push(`      ${key}:`);
    for (const value of values) lines.push(`        - ${scalar(value)}`);
  }
  return lines;
};

const emitDoneArtifacts = (doneArtifacts: PlanDoneArtifacts): readonly string[] => {
  const lines: string[] = ["    doneArtifacts:"];
  for (const slot of [
    "mergeRequestUrl",
    "pipelineId",
    "deployedEnvironment",
    "trackerTransition",
  ] as const) {
    const value = doneArtifacts[slot];
    if (value === undefined) continue;
    lines.push(`      ${slot}: ${scalar(value)}`);
  }
  return lines;
};

/**
 * Render the projected plan as the canonical synthesized plan text.
 *
 * Deterministic for identical input, block-style, and quoting every string with
 * the JSON quoting rule, so the delivered configuration parser reads back
 * exactly the projected values.
 */
export const emitProjectedPlan = (document: PlanDocument): string => {
  const lines: string[] = [
    `schemaVersion: ${scalar(document.schemaVersion)}`,
    ...(document.workItemRef === undefined ? [] : [`workItemRef: ${scalar(document.workItemRef)}`]),
    "tier:",
    `  name: ${scalar(document.tier.name)}`,
    `  phases: [${(document.tier.phases ?? []).join(", ")}]`,
    "phases:",
  ];
  for (const phase of document.phases) {
    lines.push(`  - id: ${String(phase.id)}`);
    lines.push(`    title: ${scalar(phase.title)}`);
    lines.push(`    kind: ${scalar(phase.kind)}`);
    if (phase.leaseClass !== undefined) lines.push(`    leaseClass: ${scalar(phase.leaseClass)}`);
    lines.push("    scope:");
    lines.push(...emitScope(phase.scope));
    lines.push(
      phase.leases === undefined || phase.leases.length === 0
        ? "    leases: []"
        : `    leases: [${phase.leases.map(scalar).join(", ")}]`,
    );
    if (phase.weightClass !== undefined)
      lines.push(`    weightClass: ${scalar(phase.weightClass)}`);
    if (phase.doneArtifacts !== undefined) lines.push(...emitDoneArtifacts(phase.doneArtifacts));
  }
  return `${lines.join("\n")}\n`;
};

/**
 * The origin a resolved plan carries: an absent `origin` reads `plan-artifact`,
 * so a read made before the projection keeps its meaning.
 */
export const planOriginOf = (origin: PlanArtifactOrigin | undefined): PlanArtifactOrigin =>
  origin === "contract-projection" ? "contract-projection" : PLAN_ARTIFACT_DEFAULT_ORIGIN;
