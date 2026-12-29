/**
 * Pure pairwise plan overlap (GH-226 F-10, F-2, F-5; DEC-1, DEC-5).
 *
 * A sequence verdict names every overlapping descriptor that is present in both
 * declared scopes, orders a declared producer first, and is stable across
 * argument order and replay. No I/O, clock, randomness, or environment access.
 */
import {
  type CompiledContractScope,
  type ContractConflictPayload,
  DELIVERY_CONFLICT_FLAGS,
  DELIVERY_ORDER_FINDING_CODES,
  type DeliveryConflictFlag,
  type DeliveryConflictFlagRow,
  type DeliveryDeclarationState,
  type DeliveryMatrixRow,
  type DeliveryOrderEntry,
  type DeliveryOrderFinding,
  type DeliveryOrderStep,
  type DeliveryOrderWave,
  type DeliverySharedFile,
  type LockClasses,
  PLAN_MAX_OVERLAPPING_PATHS,
  PLAN_SCHEMA_VERSION,
  type PlanDocument,
  type PlanInteraction,
  type PlanOverlapData,
  type PlanOverlapReason,
  type PlanScope,
  QUEUE_OVERLAP_MAX_MATRIX_ROWS,
  QUEUE_OVERLAP_MAX_SHARED_FILES,
  QUEUE_OVERLAP_SCHEMA_VERSION,
  type QueueOverlapData,
} from "#contracts";
import { evaluateContractConflict } from "./contract-conflicts.js";
import { effectiveLockClassOfDeclaration } from "./lock-classes.js";
import { globToRegExp, normalizeRepoPath, packageCovers, staticPrefix } from "./plan-paths.js";

/** The injected pair. */
export type PlanOverlapInput = {
  readonly refA: string;
  readonly planA: PlanDocument;
  readonly refB: string;
  readonly planB: PlanDocument;
};

const compareText = (left: string, right: string): number => {
  const a = Array.from(left);
  const b = Array.from(right);
  const length = Math.min(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    const leftPoint = a[index]?.codePointAt(0) ?? 0;
    const rightPoint = b[index]?.codePointAt(0) ?? 0;
    if (leftPoint !== rightPoint) return leftPoint < rightPoint ? -1 : 1;
  }
  return a.length === b.length ? 0 : a.length < b.length ? -1 : 1;
};

type Descriptor = {
  readonly kind: "file" | "folder" | "package";
  readonly value: string;
};

const descriptors = (scope: PlanScope): readonly Descriptor[] => [
  ...(scope.files ?? []).map((value) => ({ kind: "file" as const, value })),
  ...(scope.folders ?? []).map((value) => ({ kind: "folder" as const, value })),
  ...(scope.packages ?? []).map((value) => ({ kind: "package" as const, value })),
];

const folderCovers = (folder: string, target: string): boolean =>
  target === folder || target.startsWith(`${folder}/`);

const moreSpecificFolder = (left: string, right: string): string | undefined => {
  if (left === right) return left;
  if (folderCovers(left, right)) return right;
  if (folderCovers(right, left)) return left;
  return undefined;
};

const packagePairOverlap = (left: string, right: string): string | undefined => {
  if (left === right) return left;
  const leftPrefix = staticPrefix(left);
  const rightPrefix = staticPrefix(right);
  if (leftPrefix === rightPrefix) return compareText(left, right) <= 0 ? left : right;
  if (rightPrefix === "" || (leftPrefix !== "" && leftPrefix.startsWith(`${rightPrefix}/`))) {
    return left;
  }
  if (leftPrefix === "" || (rightPrefix !== "" && rightPrefix.startsWith(`${leftPrefix}/`))) {
    return right;
  }
  return undefined;
};

/** The most concrete shared descriptor for one declared pair, if any. */
const pairOverlap = (left: Descriptor, right: Descriptor): string | undefined => {
  const leftValue = normalizeRepoPath(left.value);
  const rightValue = normalizeRepoPath(right.value);
  if (left.kind === "file" && right.kind === "file") {
    return leftValue === rightValue ? leftValue : undefined;
  }
  if (left.kind === "file") {
    if (right.kind === "folder" && folderCovers(rightValue, leftValue)) return leftValue;
    if (right.kind === "package" && packageCovers(rightValue, leftValue)) return leftValue;
    return undefined;
  }
  if (right.kind === "file") {
    if (left.kind === "folder" && folderCovers(leftValue, rightValue)) return rightValue;
    if (left.kind === "package" && packageCovers(leftValue, rightValue)) return rightValue;
    return undefined;
  }
  if (left.kind === "folder" && right.kind === "folder") {
    return moreSpecificFolder(leftValue, rightValue);
  }
  if (left.kind === "folder") {
    if (packageCovers(rightValue, leftValue)) return leftValue;
    const prefix = staticPrefix(rightValue);
    if (prefix.length > 0 && folderCovers(leftValue, prefix)) return rightValue;
    return undefined;
  }
  if (right.kind === "folder") {
    if (packageCovers(leftValue, rightValue)) return rightValue;
    const prefix = staticPrefix(leftValue);
    if (prefix.length > 0 && folderCovers(rightValue, prefix)) return leftValue;
    return undefined;
  }
  return packagePairOverlap(leftValue, rightValue);
};

const scopeDescriptors = (document: PlanDocument): readonly Descriptor[] =>
  document.phases.flatMap((phase) => descriptors(phase.scope));

const interactions = (
  ref: string,
  document: PlanDocument,
): readonly { readonly ref: string; readonly interaction: PlanInteraction }[] =>
  document.phases.flatMap((phase) =>
    (phase.interactions ?? []).map((interaction) => ({ ref, interaction })),
  );

const interactionOrder = (
  refA: string,
  planA: PlanDocument,
  refB: string,
  planB: PlanDocument,
): { readonly first: string; readonly reason: PlanOverlapReason } | undefined => {
  const left = interactions(refA, planA);
  const right = interactions(refB, planB);
  for (const l of left) {
    for (const r of right) {
      if (normalizeRepoPath(l.interaction.target) !== normalizeRepoPath(r.interaction.target)) {
        continue;
      }
      if (l.interaction.role === "producer" && r.interaction.role === "consumer") {
        return { first: l.ref, reason: "shared-contract-files" };
      }
      if (r.interaction.role === "producer" && l.interaction.role === "consumer") {
        return { first: r.ref, reason: "shared-contract-files" };
      }
    }
  }
  return undefined;
};

const declaredProduction = (document: PlanDocument, overlapping: readonly string[]): boolean =>
  document.phases.some((phase) =>
    (phase.interactions ?? []).some(
      (interaction) =>
        interaction.role === "producer" &&
        overlapping.some((path) => {
          const target = normalizeRepoPath(interaction.target);
          const candidate = normalizeRepoPath(path);
          return (
            target === candidate ||
            packageCovers(candidate, target) ||
            globToRegExp(candidate).test(target)
          );
        }),
    ),
  );

/** Compute the pairwise overlap verdict. */
export const computePlanOverlap = (input: PlanOverlapInput): PlanOverlapData => {
  const leftDescriptors = scopeDescriptors(input.planA);
  const rightDescriptors = scopeDescriptors(input.planB);
  const found = new Set<string>();
  for (const left of leftDescriptors) {
    for (const right of rightDescriptors) {
      const overlap = pairOverlap(left, right);
      if (overlap !== undefined) found.add(overlap);
    }
  }
  const sorted = [...found].sort(compareText);
  const total = sorted.length;
  const overlappingPaths = sorted.slice(0, PLAN_MAX_OVERLAPPING_PATHS);
  if (total === 0) {
    return {
      verdict: "parallel",
      planA: input.refA,
      planB: input.refB,
      overlappingPaths: [],
      truncated: false,
      totalOverlappingPaths: 0,
    };
  }

  const interaction = interactionOrder(input.refA, input.planA, input.refB, input.planB);
  let first: string;
  if (interaction !== undefined) {
    first = interaction.first;
  } else if (
    declaredProduction(input.planA, overlappingPaths) &&
    !declaredProduction(input.planB, overlappingPaths)
  ) {
    first = input.refA;
  } else if (
    declaredProduction(input.planB, overlappingPaths) &&
    !declaredProduction(input.planA, overlappingPaths)
  ) {
    first = input.refB;
  } else {
    first = compareText(input.refA, input.refB) <= 0 ? input.refA : input.refB;
  }
  const second = first === input.refA ? input.refB : input.refA;
  return {
    verdict: "run-in-sequence",
    planA: input.refA,
    planB: input.refB,
    overlappingPaths,
    truncated: sorted.length > overlappingPaths.length,
    totalOverlappingPaths: total,
    ordering: `${first}-before-${second}`,
    reason: interaction?.reason ?? "shared-paths",
  };
};

/* --------------------- the declared-path delivery order --------------------- */

/**
 * One ref the order covers (GH-497 AC-01..AC-03).
 *
 * `declaration` is the observation the composition made: `declared` when a
 * contract or plan names at least one path, `missing` when neither exists or
 * the declaration is empty, and `unreadable` when an artifact exists but could
 * not be served. `contractFlags` are the conflict-prone classes the contract's
 * own active flags already carry.
 */
export type DeliveryOrderEntryInput = {
  readonly ref: string;
  readonly declaration: DeliveryDeclarationState;
  readonly scope: PlanScope;
  readonly contractFlags?: readonly DeliveryConflictFlag[];
  /** The caller-compiled scope carrying access, edit, effective lock class and repository. */
  readonly compiledScope?: CompiledContractScope;
  /** The recorded repository identity of this ref; absent compares conservatively same. */
  readonly repository?: string;
  /** The first stored contract write instant for deterministic conflict order. */
  readonly storedWriteAt?: string;
};

/** The repository patterns the conflict-prone classes are classified against. */
export type DeliveryOrderPatterns = {
  readonly protected?: readonly string[];
  readonly contract?: readonly string[];
};

/** The pure input of one overlap read. */
export type DeliveryOrderInput = {
  readonly entries: readonly DeliveryOrderEntryInput[];
  readonly laneCap: number;
  readonly patterns?: DeliveryOrderPatterns;
  /** The surface-map read the patterns came from; an absent read is `unreadable`. */
  readonly surfaceMap?: "read" | "unreadable";
  /** The merge-base lock-class table; absent resolves every declared path hard. */
  readonly lockClasses?: LockClasses;
  /** The caller's repository identity; a per-entry value takes precedence. */
  readonly repository?: string;
};

/** Map a contract's active flags onto the conflict-prone classes (GH-497 DEC-01). */
export const contractConflictFlagsOf = (
  active: readonly string[],
): readonly DeliveryConflictFlag[] => {
  const flags = new Set<DeliveryConflictFlag>();
  for (const flag of active) {
    if (flag === "protected-path") flags.add("protected-path");
    else if (flag === "environment-bound") flags.add("config");
    else if (flag === "contract") flags.add("shared-contract");
  }
  return DELIVERY_CONFLICT_FLAGS.filter((flag) => flags.has(flag));
};

/** Every concrete path a declared scope names, normalized and de-duplicated. */
export const declaredPathsOfScope = (scope: PlanScope): readonly string[] => {
  const paths = new Set<string>();
  for (const file of scope.files ?? []) paths.add(normalizeRepoPath(file));
  for (const folder of scope.folders ?? []) paths.add(normalizeRepoPath(folder));
  for (const entry of scope.packages ?? []) paths.add(normalizeRepoPath(entry));
  return [...paths].sort(compareText);
};

const scopeIsEmpty = (scope: PlanScope): boolean =>
  (scope.files ?? []).length === 0 &&
  (scope.packages ?? []).length === 0 &&
  (scope.folders ?? []).length === 0;

const scopePlan = (ref: string, scope: PlanScope): PlanDocument => ({
  schemaVersion: PLAN_SCHEMA_VERSION,
  workItemRef: ref,
  tier: { name: "lite" },
  phases: [{ id: 1, title: ref, kind: "delivery", scope }],
});

/** Build a compiled contract scope from one PlanScope descriptor set. */
const compiledScopeFromPlanScope = (
  ref: string,
  scope: PlanScope,
  lockClasses: LockClasses | undefined,
  repository: string | undefined,
): CompiledContractScope => {
  const descriptors = [...(scope.files ?? []), ...(scope.folders ?? []), ...(scope.packages ?? [])];
  const seen = new Set<string>();
  const paths = [];
  for (const descriptor of descriptors) {
    const path = normalizeRepoPath(descriptor);
    if (seen.has(path)) continue;
    seen.add(path);
    paths.push({
      path,
      access: "write" as const,
      edit: "modify" as const,
      lockClass: effectiveLockClassOfDeclaration(path, lockClasses),
    });
  }
  return {
    ref,
    ...(repository === undefined ? {} : { repository }),
    paths,
  };
};

const compiledScopeOfEntry = (
  entry: DeliveryOrderEntryInput,
  input: DeliveryOrderInput,
): CompiledContractScope => {
  const base =
    entry.compiledScope ??
    compiledScopeFromPlanScope(
      entry.ref,
      entry.scope,
      input.lockClasses,
      entry.repository ?? input.repository,
    );
  const repository = base.repository ?? entry.repository ?? input.repository;
  const storedWriteAt = base.storedWriteAt ?? entry.storedWriteAt;
  return {
    ...base,
    ref: entry.ref,
    ...(repository === undefined ? {} : { repository }),
    ...(storedWriteAt === undefined ? {} : { storedWriteAt }),
  };
};

const matchesAny = (patterns: readonly string[] | undefined, path: string): boolean => {
  if (patterns === undefined || patterns.length === 0) return false;
  const normalized = normalizeRepoPath(path);
  return patterns.some((pattern) => globToRegExp(normalizeRepoPath(pattern)).test(normalized));
};

/** True when a path is the repository configuration the ticket names as conflict-prone. */
const isConfigPath = (path: string): boolean =>
  normalizeRepoPath(path) === ".jaiship/config.yaml" ||
  normalizeRepoPath(path).startsWith(".jaiship/");

const pairKey = (a: string, b: string): string =>
  compareText(a, b) <= 0 ? `${a}\u0000${b}` : `${b}\u0000${a}`;

/** Parse the engine's `a-before-b` ordering into a directed edge. */
const sequenceEdge = (
  row: DeliveryMatrixRow,
): { readonly first: string; readonly second: string } | undefined => {
  if (row.verdict !== "run-in-sequence" || row.ordering === undefined) return undefined;
  const marker = "-before-";
  const at = row.ordering.indexOf(marker);
  if (at <= 0) return undefined;
  const first = row.ordering.slice(0, at);
  const second = row.ordering.slice(at + marker.length);
  if (first === second) return undefined;
  return { first, second };
};

/** Kahn's algorithm over the sequence edges, ties broken by canonical ref text. */
const topologicalOrder = (
  refs: readonly string[],
  rows: readonly DeliveryMatrixRow[],
): readonly string[] => {
  const indegree = new Map<string, number>(refs.map((ref) => [ref, 0]));
  const out = new Map<string, string[]>(refs.map((ref) => [ref, []]));
  for (const row of rows) {
    const edge = sequenceEdge(row);
    if (edge === undefined) continue;
    if (!indegree.has(edge.first) || !indegree.has(edge.second)) continue;
    out.get(edge.first)?.push(edge.second);
    indegree.set(edge.second, (indegree.get(edge.second) ?? 0) + 1);
  }
  const ready = refs.filter((ref) => (indegree.get(ref) ?? 0) === 0).sort(compareText);
  const ordered: string[] = [];
  while (ready.length > 0) {
    const ref = ready.shift() as string;
    ordered.push(ref);
    for (const next of out.get(ref) ?? []) {
      const remaining = (indegree.get(next) ?? 0) - 1;
      indegree.set(next, remaining);
      if (remaining === 0) {
        ready.push(next);
        ready.sort(compareText);
      }
    }
  }
  // A cycle the pairwise engine cannot separate: keep every ref, stable by text.
  const orderedSet = new Set(ordered);
  for (const ref of refs) if (!orderedSet.has(ref)) ordered.push(ref);
  return ordered;
};

const normalizeCap = (value: number): number => (Number.isInteger(value) && value >= 1 ? value : 1);

/**
 * Compute the declared-path overlap read, the delivery order and the suggested
 * concurrency waves (GH-497 AC-01..AC-04, DEC-01..DEC-03).
 *
 * A pair is `parallel` only when both declarations are readable and the
 * delivered pairwise engine finds no shared path. A missing or unreadable
 * declaration is `unknown` against every ref and is ordered last in a wave of
 * its own with a finding: absence of a declaration never proves independence.
 * Pure: no I/O, clock, randomness or environment access.
 */
export const computeDeliveryOrder = (input: DeliveryOrderInput): QueueOverlapData => {
  const laneCap = normalizeCap(input.laneCap);
  const seen = new Set<string>();
  const entries = [...input.entries]
    .filter((entry) => {
      if (seen.has(entry.ref)) return false;
      seen.add(entry.ref);
      return true;
    })
    .sort((left, right) => compareText(left.ref, right.ref));

  const declared = entries.filter(
    (entry) => entry.declaration === "declared" && !scopeIsEmpty(entry.scope),
  );
  const undeclared = entries.filter((entry) => !declared.includes(entry));

  const rows: DeliveryMatrixRow[] = [];
  const verdicts = new Map<string, "parallel" | "run-in-sequence" | "unknown">();
  const sharedByRef = new Map<string, Set<string>>();
  for (const entry of entries) sharedByRef.set(entry.ref, new Set());
  let truncated = false;
  for (let index = 0; index < entries.length; index += 1) {
    for (let other = index + 1; other < entries.length; other += 1) {
      const left = entries[index] as DeliveryOrderEntryInput;
      const right = entries[other] as DeliveryOrderEntryInput;
      const leftDeclared = declared.includes(left);
      const rightDeclared = declared.includes(right);
      let row: DeliveryMatrixRow;
      if (!leftDeclared || !rightDeclared) {
        row = { a: left.ref, b: right.ref, verdict: "unknown", sharedPaths: [] };
      } else {
        const overlap: PlanOverlapData = computePlanOverlap({
          refA: left.ref,
          planA: scopePlan(left.ref, left.scope),
          refB: right.ref,
          planB: scopePlan(right.ref, right.scope),
        });
        const conflict: ContractConflictPayload = evaluateContractConflict(
          compiledScopeOfEntry(left, input),
          compiledScopeOfEntry(right, input),
        );
        const differentRepository = conflict.reason === "different-repository";
        const softOverlap =
          conflict.reason === "soft-overlap" || conflict.reason === "read-only-overlap";
        row = differentRepository
          ? {
              a: left.ref,
              b: right.ref,
              verdict: "parallel",
              sharedPaths: [],
              conflictVerdict: conflict.verdict,
              conflictClass: conflict.conflictClass,
              lockClass: conflict.lockClass,
              conflictReason: conflict.reason,
              order: conflict.order,
            }
          : {
              a: left.ref,
              b: right.ref,
              verdict: softOverlap ? "parallel" : overlap.verdict,
              sharedPaths: softOverlap ? conflict.overlappingPaths : overlap.overlappingPaths,
              ...(softOverlap || overlap.ordering === undefined
                ? {}
                : { ordering: overlap.ordering }),
              ...(softOverlap || overlap.reason === undefined ? {} : { reason: overlap.reason }),
              conflictVerdict: conflict.verdict,
              conflictClass: conflict.conflictClass,
              lockClass: conflict.lockClass,
              conflictReason: conflict.reason,
              order: conflict.order,
            };
        if (!differentRepository) {
          for (const path of row.sharedPaths) {
            sharedByRef.get(left.ref)?.add(path);
            sharedByRef.get(right.ref)?.add(path);
          }
        }
      }
      verdicts.set(pairKey(left.ref, right.ref), row.verdict);
      if (rows.length < QUEUE_OVERLAP_MAX_MATRIX_ROWS) rows.push(row);
      else truncated = true;
    }
  }

  const sharedFiles: DeliverySharedFile[] = (() => {
    const byPath = new Map<string, string[]>();
    for (const [ref, paths] of sharedByRef) {
      for (const path of paths) {
        const refs = byPath.get(path) ?? [];
        refs.push(ref);
        byPath.set(path, refs);
      }
    }
    const rowsOut = [...byPath.entries()]
      .map(([path, refs]) => ({ path, refs: [...refs].sort(compareText) }))
      .sort((left, right) => compareText(left.path, right.path));
    if (rowsOut.length > QUEUE_OVERLAP_MAX_SHARED_FILES) truncated = true;
    return rowsOut.slice(0, QUEUE_OVERLAP_MAX_SHARED_FILES);
  })();

  // Conflict-prone flags: the contract's own classes, the protected class, the
  // repository configuration path, and a shared path that is a shared contract.
  const flagPaths = new Map<DeliveryConflictFlag, Map<string, Set<string>>>();
  const raise = (flag: DeliveryConflictFlag, ref: string, path?: string): void => {
    const byRef = flagPaths.get(flag) ?? new Map<string, Set<string>>();
    const paths = byRef.get(ref) ?? new Set<string>();
    if (path !== undefined) paths.add(path);
    byRef.set(ref, paths);
    flagPaths.set(flag, byRef);
  };
  const entryOutput: DeliveryOrderEntry[] = entries.map((entry) => {
    const effectiveDeclaration: DeliveryDeclarationState =
      entry.declaration === "declared" && scopeIsEmpty(entry.scope) ? "missing" : entry.declaration;
    const declaredPaths =
      effectiveDeclaration === "declared" ? declaredPathsOfScope(entry.scope) : [];
    const flags = new Set<DeliveryConflictFlag>(entry.contractFlags ?? []);
    for (const flag of entry.contractFlags ?? []) raise(flag, entry.ref);
    for (const path of declaredPaths) {
      if (matchesAny(input.patterns?.protected, path)) {
        flags.add("protected-path");
        raise("protected-path", entry.ref, path);
      }
      if (isConfigPath(path)) {
        flags.add("config");
        raise("config", entry.ref, path);
      }
      if (matchesAny(input.patterns?.contract, path)) {
        flags.add("shared-contract");
        raise("shared-contract", entry.ref, path);
      }
    }
    return {
      ref: entry.ref,
      declaration: effectiveDeclaration,
      declaredPaths,
      flags: DELIVERY_CONFLICT_FLAGS.filter((flag) => flags.has(flag)),
    };
  });
  for (const shared of sharedFiles) {
    if (!matchesAny(input.patterns?.contract, shared.path)) continue;
    for (const ref of shared.refs) raise("shared-contract", ref, shared.path);
  }
  for (const entry of entryOutput) {
    if (!(entry.flags as readonly string[]).includes("shared-contract")) continue;
    if ((flagPaths.get("shared-contract")?.get(entry.ref)?.size ?? 0) > 0) continue;
    raise("shared-contract", entry.ref);
  }
  const conflictFlags: DeliveryConflictFlagRow[] = DELIVERY_CONFLICT_FLAGS.flatMap((flag) => {
    const byRef = flagPaths.get(flag);
    if (byRef === undefined || byRef.size === 0) return [];
    const refs = [...byRef.keys()].sort(compareText);
    const paths = [...new Set([...byRef.values()].flatMap((set) => [...set]))].sort(compareText);
    return [{ flag, refs, paths }];
  });

  const conflict = (a: string, b: string): boolean =>
    verdicts.get(pairKey(a, b)) === "run-in-sequence";

  const declaredRefs = declared.map((entry) => entry.ref);
  const orderedDeclared = topologicalOrder(declaredRefs, rows);
  const waveRefs: { refs: string[]; reason: DeliveryOrderWave["reason"] }[] = [];
  const steps: DeliveryOrderStep[] = [];
  for (const ref of orderedDeclared) {
    const conflictingEarlier: string[] = [];
    let placed = false;
    for (let index = 0; index < waveRefs.length; index += 1) {
      const wave = waveRefs[index] as { refs: string[]; reason: DeliveryOrderWave["reason"] };
      const conflicts = wave.refs.filter((member) => conflict(member, ref));
      if (conflicts.length > 0) {
        conflictingEarlier.push(...conflicts);
        continue;
      }
      if (wave.refs.length >= laneCap) continue;
      wave.refs.push(ref);
      steps.push({
        ref,
        wave: index,
        reason: conflictingEarlier.length > 0 ? "serialized-after" : "independent",
        after: [...new Set(conflictingEarlier)].sort(compareText),
      });
      placed = true;
      break;
    }
    if (placed) continue;
    waveRefs.push({ refs: [ref], reason: "independent" });
    steps.push({
      ref,
      wave: waveRefs.length - 1,
      reason: conflictingEarlier.length > 0 ? "serialized-after" : "independent",
      after: [...new Set(conflictingEarlier)].sort(compareText),
    });
  }
  const findings: DeliveryOrderFinding[] = [];
  for (const entry of undeclared) {
    const reason = entry.declaration === "unreadable" ? "unreadable" : "undeclared";
    waveRefs.push({ refs: [entry.ref], reason });
    steps.push({ ref: entry.ref, wave: waveRefs.length - 1, reason, after: [] });
    findings.push({
      code:
        reason === "unreadable" ? DELIVERY_ORDER_FINDING_CODES[1] : DELIVERY_ORDER_FINDING_CODES[0],
      ref: entry.ref,
      detail:
        reason === "unreadable"
          ? "the contract or plan exists but could not be served; the ref is never treated as disjoint"
          : "no contract or plan declares a path for this ref; an empty declaration is not no-overlap",
    });
  }
  const declaredRefSet = new Set(declared.map((entry) => entry.ref));
  const stepsWithConflict: DeliveryOrderStep[] = steps.map((step) => {
    if (!declaredRefSet.has(step.ref)) return step;
    const incident = rows.filter(
      (row) =>
        (row.a === step.ref || row.b === step.ref) &&
        row.conflictVerdict !== undefined &&
        row.conflictReason !== "different-repository",
    );
    const serializing = incident.find((row) => row.conflictVerdict === "serialize");
    const soft = incident.find(
      (row) => row.lockClass === "soft" && row.conflictReason === "soft-overlap",
    );
    const chosen = serializing ?? soft;
    if (chosen !== undefined) {
      return {
        ...step,
        ...(chosen.conflictVerdict === undefined
          ? {}
          : { conflictVerdict: chosen.conflictVerdict }),
        ...(chosen.conflictClass === undefined ? {} : { conflictClass: chosen.conflictClass }),
        ...(chosen.lockClass === undefined ? {} : { lockClass: chosen.lockClass }),
        ...(chosen.order === undefined ? {} : { order: chosen.order }),
      };
    }
    return {
      ...step,
      conflictVerdict: "parallel",
      conflictClass: "disjoint",
      lockClass: "none",
      order: [step.ref],
    };
  });
  const reasonOfRef = new Map(stepsWithConflict.map((step) => [step.ref, step.reason]));
  const waves: DeliveryOrderWave[] = waveRefs.map((wave, index) => {
    const refs = [...wave.refs].sort(compareText);
    if (wave.reason !== "independent") return { index, refs, reason: wave.reason };
    const serialized = refs
      .map((ref) => reasonOfRef.get(ref))
      .find((reason) => reason === "serialized-after");
    return { index, refs, reason: serialized ?? "independent" };
  });
  const firstDeclared = waves.find((wave) => wave.reason === "independent");

  return {
    schemaVersion: QUEUE_OVERLAP_SCHEMA_VERSION,
    laneCap,
    entries: entryOutput,
    matrix: rows,
    sharedFiles,
    conflictFlags,
    order: stepsWithConflict,
    waves,
    findings,
    nextWave: firstDeclared === undefined ? [] : [...firstDeclared.refs],
    surfaceMap: input.surfaceMap ?? "unreadable",
    truncated,
  };
};
