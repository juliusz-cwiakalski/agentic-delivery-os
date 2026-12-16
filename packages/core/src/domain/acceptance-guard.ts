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


/* ----------------------- acceptance-path immutability ---------------------- */

/** The exact agent identity admitted to write or commit acceptance tests. */
export const ACCEPTANCE_AUTHOR_IDENTITY = "acceptance-author" as const;

/** One declared path entry: a stored object or the compact surface form. */
export type AcceptancePathDeclaration =
  | { readonly path: string }
  | string;

/** The structural document slice the acceptance-path guard reads. */
export type AcceptancePathDocument = {
  readonly proofs?: {
    readonly tests?: readonly { readonly path: string }[];
  };
  readonly work?: {
    readonly phases?: readonly {
      readonly executor?: string | undefined;
      readonly paths?: readonly AcceptancePathDeclaration[];
    }[];
  };
};

/** The facts the acceptance-path guard evaluates. */
export type AcceptancePathGuardInput = {
  readonly identity?: string | undefined;
  readonly changedPaths: readonly string[];
  readonly acceptancePaths: readonly string[];
};

/** One acceptance-path violation, naming the path and the acting identity. */
export type AcceptancePathViolation = {
  readonly path: string;
  readonly identity: string;
  readonly detail: string;
};

const normalizeGuardPath = (path: string): string => {
  const parts: string[] = [];
  for (const segment of path.replace(/\\/gu, "/").split("/")) {
    if (segment.length === 0 || segment === ".") continue;
    if (segment === "..") {
      parts.pop();
      continue;
    }
    parts.push(segment);
  }
  return parts.join("/");
};

const pathOfDeclaration = (declaration: AcceptancePathDeclaration): string =>
  typeof declaration === "string" ? declaration : declaration.path;

/**
 * The declared acceptance test paths of a contract (DEC-08, AC-08).
 *
 * An acceptance path is declared under an `acceptance-author` phase and pinned
 * as a proof test; the intersection keeps a coder free to touch build files the
 * same phase may also declare while protecting the test itself.
 */
export const declaredAcceptanceTestPaths = (
  document: AcceptancePathDocument,
): readonly string[] => {
  const phasePaths = (document.work?.phases ?? [])
    .filter((phase) => phase.executor === "acceptance-author")
    .flatMap((phase) => (phase.paths ?? []).map(pathOfDeclaration))
    .map(normalizeGuardPath)
    .filter((path) => path.length > 0);
  if (phasePaths.length === 0) return [];
  const proofTests = new Set(
    (document.proofs?.tests ?? [])
      .map((test) => normalizeGuardPath(test.path))
      .filter((path) => path.length > 0),
  );
  const pinned = phasePaths.filter((path) => proofTests.has(path));
  const selected =
    pinned.length > 0
      ? pinned
      : phasePaths.filter((path) => /(?:^|\/)tests\/acceptance\//u.test(path));
  return [...new Set(selected)].sort();
};

const acceptancePathMatches = (declared: string, changed: string): boolean =>
  declared === changed ||
  (declared.endsWith("/") ? changed.startsWith(declared) : changed.startsWith(`${declared}/`));

/**
 * The one pure acceptance-path guard (AC-08, DEC-08).
 *
 * Only the exact `acceptance-author` identity may write or commit a declared
 * acceptance test path. Every other identity (including the default coder)
 * is refused naming the path and the acting identity.
 */
export const acceptancePathViolation = (
  input: AcceptancePathGuardInput,
): AcceptancePathViolation | undefined => {
  const identity = input.identity?.trim() || "coder";
  if (identity === ACCEPTANCE_AUTHOR_IDENTITY) return undefined;
  const acceptancePaths = [
    ...new Set(input.acceptancePaths.map(normalizeGuardPath).filter((path) => path.length > 0)),
  ].sort();
  if (acceptancePaths.length === 0) return undefined;
  const changedPaths = [...new Set(input.changedPaths.map(normalizeGuardPath))].sort();
  for (const changed of changedPaths) {
    if (changed.length === 0) continue;
    const matched = acceptancePaths.find((declared) => acceptancePathMatches(declared, changed));
    if (matched === undefined) continue;
    return {
      path: changed,
      identity,
      detail: `the acting identity ${identity} may not write or commit the declared acceptance test path ${changed}; only the ${ACCEPTANCE_AUTHOR_IDENTITY} may touch it`,
    };
  }
  return undefined;
};
