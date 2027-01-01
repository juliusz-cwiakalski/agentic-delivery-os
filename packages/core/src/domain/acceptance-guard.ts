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

/** One declared path entry: a stored object or the compact surface form. */
export type AcceptancePathDeclaration = { readonly path: string } | string;

/** One declared step the ordering guards read. */
export type AcceptancePhaseOrderStep = { readonly id: string };

/** One phase the ordering guards read. */
export type AcceptancePhaseOrderPhase = {
  readonly id: string;
  readonly executor?: string | undefined;
  readonly dependsOn?: readonly string[] | undefined;
  readonly paths?: readonly AcceptancePathDeclaration[] | undefined;
  readonly steps?: readonly AcceptancePhaseOrderStep[] | undefined;
};

/** The flags, phases and pins the ordering and declaration guards read. */
export type AcceptancePhaseOrderInput = {
  readonly activeFlags: readonly string[];
  readonly phases: readonly AcceptancePhaseOrderPhase[];
  readonly proofTestPaths?: readonly string[] | undefined;
};

/** One ordering violation, naming the offending phase and its field. */
export type AcceptancePhaseOrderViolation = {
  readonly field: string;
  readonly phaseId: string;
  readonly detail: string;
};

/** One acceptance-test path declaration violation, naming the phase and field. */
export type AcceptanceTestPathViolation = {
  readonly field: string;
  readonly phaseId: string;
  readonly detail: string;
};

/** One step-order violation, naming the acceptance-author phase and its open step. */
export type AcceptanceStepOrderViolation = {
  readonly phaseId: string;
  readonly openStepId: string;
  readonly detail: string;
};

/** The structural document slices the guards read; every contract fits. */
export type AcceptancePhaseOrderDocument = {
  readonly flags: { readonly active: readonly string[] };
  readonly proofs?: { readonly tests?: readonly { readonly path: string }[] } | undefined;
  readonly work: { readonly phases: readonly AcceptancePhaseOrderPhase[] };
};

/** Project a contract document onto the ordering and declaration guards' input. */
export const acceptancePhaseOrderInputOf = (
  document: AcceptancePhaseOrderDocument,
): AcceptancePhaseOrderInput => ({
  activeFlags: document.flags.active,
  phases: document.work.phases.map((phase) => ({
    id: phase.id,
    ...(phase.executor === undefined ? {} : { executor: phase.executor }),
    ...(phase.dependsOn === undefined ? {} : { dependsOn: phase.dependsOn }),
    ...(phase.paths === undefined ? {} : { paths: phase.paths }),
    ...(phase.steps === undefined ? {} : { steps: phase.steps.map((step) => ({ id: step.id })) }),
  })),
  ...(document.proofs?.tests === undefined
    ? {}
    : { proofTestPaths: document.proofs.tests.map((test) => test.path) }),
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

/** The acceptance test path pattern: a proofs test under `tests/acceptance/`. */
const ACCEPTANCE_TEST_PATH_PATTERN = /(?:^|\/)tests\/acceptance\//u;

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
  const proofTests = [
    ...new Set(
      (document.proofs?.tests ?? [])
        .map((test) => normalizeGuardPath(test.path))
        .filter((path) => path.length > 0),
    ),
  ];
  const pinned = phasePaths.filter((path) =>
    proofTests.some((proof) => path === proof || acceptancePathMatches(path, proof)),
  );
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

/* -------------------- acceptance-test path declaration --------------------- */

const normalizedPathOf = (path: string): string => normalizeGuardPath(path).replace(/\/+$/u, "");

/**
 * The acceptance-test-path declaration guard (GH-469 AC-04, AC-05).
 *
 * Only `security` and `data` changes are governed. A governed change must
 * declare every acceptance proof test path (a `proofs.tests` path under
 * `tests/acceptance/` or pinned by an acceptance-author phase) in an
 * acceptance-author phase's paths, and at least one acceptance test path must be
 * pinned in `proofs.tests` by an acceptance-author phase.
 */
export const acceptanceTestPathViolation = (
  input: AcceptancePhaseOrderInput,
): AcceptanceTestPathViolation | undefined => {
  const governed = ACCEPTANCE_PHASE_ORDER_FLAGS.some((flag) => input.activeFlags.includes(flag));
  if (!governed) return undefined;
  const acceptancePhases = input.phases.filter(
    (phase) => effectiveExecutorOf(phase) === "acceptance-author",
  );
  const firstAcceptance = acceptancePhases[0];
  const phasePaths = acceptancePhases
    .flatMap((phase) => (phase.paths ?? []).map((declaration) => pathOfDeclaration(declaration)))
    .map(normalizedPathOf)
    .filter((path) => path.length > 0);
  const proofPaths = (input.proofTestPaths ?? [])
    .map(normalizedPathOf)
    .filter((path) => path.length > 0);
  const acceptanceProofPaths = proofPaths.filter(
    (path) => ACCEPTANCE_TEST_PATH_PATTERN.test(path) || phasePaths.includes(path),
  );
  for (const proofPath of acceptanceProofPaths) {
    const covered = phasePaths.some(
      (declared) => declared === proofPath || acceptancePathMatches(declared, proofPath),
    );
    if (!covered) {
      // The coverage match never expands globs; name the unsupported form so a
      // wildcard declaration is refused for what it is, never as a missing path.
      const glob = phasePaths.find((declared) => /[*?]/u.test(declared));
      return {
        field:
          firstAcceptance === undefined
            ? "proofs.tests"
            : `work.phases.${firstAcceptance.id}.paths`,
        phaseId: firstAcceptance?.id ?? "acceptance-author",
        detail:
          glob !== undefined
            ? `${firstAcceptance === undefined ? "an acceptance-author phase" : `the acceptance-author phase ${firstAcceptance.id}`} declares the glob ${glob} for the acceptance test path ${proofPath}; glob declarations are unsupported and not expanded, declare the exact acceptance test path or its folder`
            : firstAcceptance === undefined
              ? `the acceptance test path ${proofPath} is not declared by any acceptance-author phase`
              : `the acceptance-author phase ${firstAcceptance.id} does not declare the acceptance test path ${proofPath}`,
      };
    }
  }
  const pinned = phasePaths.some((declared) =>
    proofPaths.some(
      (proofPath) => declared === proofPath || acceptancePathMatches(declared, proofPath),
    ),
  );
  if (!pinned) {
    return {
      field:
        firstAcceptance === undefined ? "work.phases" : `work.phases.${firstAcceptance.id}.paths`,
      phaseId: firstAcceptance?.id ?? "acceptance-author",
      detail:
        firstAcceptance === undefined
          ? "the security/data change has no acceptance-author phase declaring an acceptance test path pinned in proofs.tests"
          : `the acceptance-author phase ${firstAcceptance.id} declares no acceptance test path pinned in proofs.tests`,
    };
  }
  return undefined;
};

/* --------------------- acceptance-author-before-coder ---------------------- */

/** The step a landing names and the done steps the step guard reads. */
export type AcceptanceStepOrderTarget = {
  readonly phaseId: string;
  readonly stepId: string;
  readonly doneSteps: readonly string[];
};

/**
 * The step-order arm (GH-469 AC-06).
 *
 * Only `security` and `data` changes are governed. A coder-phase step landing
 * is refused while any step of a preceding acceptance-author phase is still
 * open, naming the acceptance-author phase and the open step. The acceptance
 * author's own phase step landing is admitted.
 */
export const acceptanceStepOrderViolation = (
  input: AcceptancePhaseOrderInput,
  target: AcceptanceStepOrderTarget,
): AcceptanceStepOrderViolation | undefined => {
  const governed = ACCEPTANCE_PHASE_ORDER_FLAGS.some((flag) => input.activeFlags.includes(flag));
  if (!governed) return undefined;
  const phases = input.phases;
  const targetIndex = phases.findIndex((phase) => phase.id === target.phaseId);
  if (targetIndex < 0) return undefined;
  const targetPhase = phases[targetIndex];
  if (targetPhase === undefined) return undefined;
  if (effectiveExecutorOf(targetPhase) === "acceptance-author") return undefined;
  const done = new Set(target.doneSteps);
  for (let index = 0; index < targetIndex; index += 1) {
    const phase = phases[index];
    if (phase === undefined) continue;
    if (effectiveExecutorOf(phase) !== "acceptance-author") continue;
    if (!idPrecedes(phase.id, target.phaseId)) continue;
    const openStep = (phase.steps ?? []).find((step) => !done.has(step.id));
    if (openStep !== undefined) {
      return {
        phaseId: phase.id,
        openStepId: openStep.id,
        detail: `the acceptance-author phase ${phase.id} still has the open step ${openStep.id}; the coder step ${target.stepId} may not land until every step of ${phase.id} is done`,
      };
    }
  }
  return undefined;
};

/** One projected commit-context phase scope the commit-order arm reads. */
export type AcceptanceCommitPhase = {
  readonly phaseId: string;
  readonly declaredScopePaths: readonly string[];
};

/**
 * Resolve the acceptance-author phase identifier from the projected phase
 * scopes: the phase whose declared scope covers a declared acceptance test path.
 */
export const acceptanceAuthorPhaseId = (
  phases: readonly AcceptanceCommitPhase[],
  acceptancePaths: readonly string[],
): string | undefined => {
  const paths = acceptancePaths.map(normalizedPathOf).filter((path) => path.length > 0);
  if (paths.length === 0) return undefined;
  for (const phase of phases) {
    const scopes = phase.declaredScopePaths
      .map(normalizedPathOf)
      .filter((scope) => scope.length > 0);
    const covers = paths.some((path) =>
      scopes.some((scope) => scope === path || acceptancePathMatches(scope, path)),
    );
    if (covers) return phase.phaseId;
  }
  return undefined;
};

/** The facts the commit-order guard evaluates. */
export type AcceptanceCommitOrderInput = {
  readonly identity?: string | undefined;
  readonly acceptancePaths: readonly string[];
  readonly acceptancePhaseId?: string | undefined;
  readonly doneSteps?: readonly string[] | undefined;
};

/** One commit-order violation, naming the acceptance-author phase. */
export type AcceptanceCommitOrderViolation = {
  readonly phaseId: string;
  readonly identity: string;
  readonly detail: string;
};

/**
 * The commit-order arm (GH-469 AC-09).
 *
 * Only the exact `acceptance-author` identity is admitted while the
 * acceptance-author phase records no done step. Every other identity (including
 * the default coder) is refused naming the acceptance-author phase while that
 * phase's steps are open, keyed only on the acceptance-path guard facts, the
 * projected phase scopes and the phase's recorded done steps.
 */
export const acceptanceCommitOrderViolation = (
  input: AcceptanceCommitOrderInput,
): AcceptanceCommitOrderViolation | undefined => {
  const identity = input.identity?.trim() || "coder";
  if (identity === ACCEPTANCE_AUTHOR_IDENTITY) return undefined;
  const acceptancePaths = input.acceptancePaths
    .map(normalizedPathOf)
    .filter((path) => path.length > 0);
  if (acceptancePaths.length === 0) return undefined;
  const phaseId = input.acceptancePhaseId;
  if (phaseId === undefined) return undefined;
  if ((input.doneSteps ?? []).length > 0) return undefined;
  return {
    phaseId,
    identity,
    detail: `the acceptance-author phase ${phaseId} records no done step; its steps are open, so the ${identity} commit is refused until the acceptance-author step lands`,
  };
};
