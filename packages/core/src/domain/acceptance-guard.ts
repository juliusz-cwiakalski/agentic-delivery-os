/**
 * The security/data acceptance phase-order guard (GH-438 PH-02; AC-08,
 * DEC-08, DEC-15).
 *
 * Pure and runtime-neutral: plan validation, contract write, `lint change` and
 * `preflight` all call the one helper so a `security` or `data` change whose
 * acceptance-author phase does not precede every coder phase in array order, id
 * order and declared dependencies is refused with the offending phase named.
 */
export const ACCEPTANCE_PHASE_ORDER_FLAGS = ["security", "data"] as const;

/** One phase the ordering guard reads. */
export type AcceptancePhaseOrderPhase = {
  readonly id: string;
  readonly executor?: string | undefined;
  readonly dependsOn?: readonly string[] | undefined;
};

/** The flags and phases the ordering guard reads. */
export type AcceptancePhaseOrderInput = {
  readonly activeFlags: readonly string[];
  readonly phases: readonly AcceptancePhaseOrderPhase[];
};

/** One ordering violation, naming the offending phase and its field. */
export type AcceptancePhaseOrderViolation = {
  readonly field: string;
  readonly phaseId: string;
  readonly detail: string;
};

/** The structural document slices the guard reads; every contract fits. */
export type AcceptancePhaseOrderDocument = {
  readonly flags: { readonly active: readonly string[] };
  readonly work: { readonly phases: readonly AcceptancePhaseOrderPhase[] };
};

/** Project a contract document onto the ordering guard's input. */
export const acceptancePhaseOrderInputOf = (
  document: AcceptancePhaseOrderDocument,
): AcceptancePhaseOrderInput => ({
  activeFlags: document.flags.active,
  phases: document.work.phases.map((phase) => ({
    id: phase.id,
    ...(phase.executor === undefined ? {} : { executor: phase.executor }),
    ...(phase.dependsOn === undefined ? {} : { dependsOn: phase.dependsOn }),
  })),
});

const effectiveExecutorOf = (phase: AcceptancePhaseOrderPhase): string => phase.executor ?? "coder";

const phaseNumber = (id: string): number | undefined => {
  const match = /^PH-(\d+)$/u.exec(id.trim());
  if (match === null) return undefined;
  const value = Number.parseInt(match[1] as string, 10);
  return Number.isInteger(value) ? value : undefined;
};

const idPrecedes = (left: string, right: string): boolean => {
  const leftNumber = phaseNumber(left);
  const rightNumber = phaseNumber(right);
  if (leftNumber !== undefined && rightNumber !== undefined) return leftNumber < rightNumber;
  return left.localeCompare(right) < 0;
};

const dependsTransitivelyOn = (
  phaseId: string,
  targetIds: readonly string[],
  byId: ReadonlyMap<string, AcceptancePhaseOrderPhase>,
): boolean => {
  const seen = new Set<string>();
  const queue = [...(byId.get(phaseId)?.dependsOn ?? [])];
  while (queue.length > 0) {
    const current = queue.shift();
    if (current === undefined || seen.has(current)) continue;
    seen.add(current);
    if (targetIds.includes(current)) return true;
    const dependency = byId.get(current);
    if (dependency !== undefined) queue.push(...(dependency.dependsOn ?? []));
  }
  return false;
};

/**
 * The one pure guard.
 *
 * Only `security` and `data` changes are governed. For every coder phase, an
 * acceptance-author phase must precede it in array order and id order, and the
 * coder phase must depend on that acceptance-author phase directly or through
 * its declared dependencies. A phase with no executor is a coder phase.
 */
export const acceptancePhaseOrderViolation = (
  input: AcceptancePhaseOrderInput,
): AcceptancePhaseOrderViolation | undefined => {
  const governed = ACCEPTANCE_PHASE_ORDER_FLAGS.some((flag) => input.activeFlags.includes(flag));
  if (!governed) return undefined;
  const phases = input.phases;
  const acceptance = phases
    .map((phase, index) => ({ phase, index }))
    .filter(({ phase }) => effectiveExecutorOf(phase) === "acceptance-author");
  const coders = phases
    .map((phase, index) => ({ phase, index }))
    .filter(({ phase }) => effectiveExecutorOf(phase) === "coder");
  if (coders.length === 0) return undefined;

  const byId = new Map(phases.map((phase) => [phase.id, phase]));
  for (const { phase: coder } of coders) {
    const preceding = acceptance.filter(
      ({ phase, index }) => index < phases.indexOf(coder) && idPrecedes(phase.id, coder.id),
    );
    if (preceding.length === 0) {
      const late = acceptance[0]?.phase;
      return {
        field: `work.phases.${coder.id}.executor`,
        phaseId: coder.id,
        detail:
          late === undefined
            ? `the security/data change has no acceptance-author phase preceding the coder phase ${coder.id}`
            : `the acceptance-author phase ${late.id} does not precede the coder phase ${coder.id} in array and id order for a security/data change`,
      };
    }
    const targetIds = preceding.map(({ phase }) => phase.id);
    if (!dependsTransitivelyOn(coder.id, targetIds, byId)) {
      return {
        field: `work.phases.${coder.id}.dependsOn`,
        phaseId: coder.id,
        detail: `the coder phase ${coder.id} does not depend on the acceptance-author phase ${targetIds[0] ?? ""} for a security/data change`,
      };
    }
  }
  return undefined;
};
