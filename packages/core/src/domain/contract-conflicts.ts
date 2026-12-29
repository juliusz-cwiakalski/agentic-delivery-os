/**
 * The compiled contract scope and the pure same-repository conflict evaluator
 * (GH-439 PH-01; DEC-03, DEC-04, AC-02, AC-03, AC-04).
 *
 * Pure by construction: the Work section, the merge-base lock table, the
 * caller-supplied repository identity and the stored-write ordering fact
 * arrive as values. No I/O, clock, randomness or environment access lives
 * here. The evaluator is symmetric, so argument order never changes verdict,
 * class, paths, reason or order.
 */
import {
  CONTRACT_CONFLICTS_SCHEMA_VERSION,
  type CompiledContractScope,
  type CompiledScopePath,
  type ContractConflictClass,
  type ContractConflictLockClass,
  type ContractConflictPayload,
  type ContractPath,
  type LockClass,
  type LockClasses,
} from "#contracts";
import { effectiveLockClassOfDeclaration } from "./lock-classes.js";

/** One work phase as the compiler reads it: its own paths, else its steps' paths. */
export type ContractConflictPhase = {
  readonly id?: string;
  readonly paths?: readonly ContractPath[];
  readonly steps?: readonly { readonly paths?: readonly ContractPath[] }[];
};

/** Everything the compiler reads to produce one compiled scope. */
export type CompileContractScopeInput = {
  readonly ref: string;
  readonly revision?: number;
  readonly work: { readonly phases: readonly ContractConflictPhase[] };
  /** The merge-base lock table; absent resolves every non-escalated path hard. */
  readonly lockClasses?: LockClasses;
  /** Caller-supplied repository identity; never stored in the contract document. */
  readonly repository?: string;
  /** Caller-supplied stored contract write ordering fact (ISO timestamp). */
  readonly storedWriteAt?: string;
};

const compareText = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0;

const normalizeRepository = (value: string | undefined): string | undefined =>
  typeof value === "string" && value.length > 0 ? value : undefined;

const effectivePathsOf = (phase: ContractConflictPhase): readonly ContractPath[] => {
  if (phase.paths !== undefined && phase.paths.length > 0) return phase.paths;
  return (phase.steps ?? []).flatMap((step) => step.paths ?? []);
};

const effectiveLockOf = (entry: ContractPath, table: LockClasses | undefined): LockClass =>
  entry.lock === "hard" ? "hard" : effectiveLockClassOfDeclaration(entry.path, table);

/**
 * Compile a contract's Work section into one deduplicated path list carrying
 * write-if-any access, edit, effective lock class and the caller-supplied
 * repository identity (an optional string or absence).
 */
export const compileContractScope = (input: CompileContractScopeInput): CompiledContractScope => {
  const paths: CompiledScopePath[] = [];
  const indexByPath = new Map<string, number>();
  for (const phase of input.work.phases) {
    for (const entry of effectivePathsOf(phase)) {
      const lockClass = effectiveLockOf(entry, input.lockClasses);
      const existingIndex = indexByPath.get(entry.path);
      if (existingIndex === undefined) {
        indexByPath.set(entry.path, paths.length);
        paths.push({
          path: entry.path,
          access: entry.access === "write" ? "write" : "read",
          edit: entry.edit,
          lockClass,
        });
        continue;
      }
      const existing = paths[existingIndex];
      if (existing === undefined) continue;
      paths[existingIndex] = {
        path: existing.path,
        access: existing.access === "write" || entry.access === "write" ? "write" : "read",
        edit: existing.edit,
        lockClass: existing.lockClass === "hard" || lockClass === "hard" ? "hard" : "soft",
      };
    }
  }
  const repository = normalizeRepository(input.repository);
  return {
    ref: input.ref,
    ...(input.revision === undefined ? {} : { revision: input.revision }),
    ...(repository === undefined ? {} : { repository }),
    ...(input.storedWriteAt === undefined ? {} : { storedWriteAt: input.storedWriteAt }),
    paths,
  };
};

const compareScopeOrder = (left: CompiledContractScope, right: CompiledContractScope): number => {
  const leftAt = left.storedWriteAt;
  const rightAt = right.storedWriteAt;
  if (leftAt !== undefined && rightAt !== undefined && leftAt !== rightAt) {
    return compareText(leftAt, rightAt);
  }
  if (leftAt !== undefined && rightAt === undefined) return -1;
  if (leftAt === undefined && rightAt !== undefined) return 1;
  const byRef = compareText(left.ref, right.ref);
  if (byRef !== 0) return byRef;
  return (left.revision ?? 0) - (right.revision ?? 0);
};

const LOCKFILE_NAMES = new Set([
  "pnpm-lock.yaml",
  "package-lock.json",
  "yarn.lock",
  "bun.lock",
  "bun.lockb",
  "cargo.lock",
  "poetry.lock",
  "uv.lock",
  "gemfile.lock",
  "composer.lock",
]);

const isGeneratedOrLockfile = (path: string): boolean => {
  const normalized = path.trim().replaceAll("\\", "/");
  const basename = (normalized.split("/").at(-1) ?? "").toLowerCase();
  if (LOCKFILE_NAMES.has(basename)) return true;
  if (basename.endsWith(".lock") || basename.endsWith(".lockb") || basename.endsWith(".snap")) {
    return true;
  }
  if (/(^|[-_.])inventory\.json$/.test(basename)) return true;
  return /(^|[-_.])generated\./.test(basename);
};

const isTestPath = (path: string): boolean => {
  const normalized = path.trim().replaceAll("\\", "/");
  return normalized.startsWith("tests/") || normalized.includes("/tests/");
};

const classifyWritePath = (path: string): ContractConflictClass => {
  if (isGeneratedOrLockfile(path)) return "generated-or-lockfile";
  if (isTestPath(path)) return "test-overlap";
  return "write-overlap";
};

const strongestWriteClass = (paths: readonly string[]): ContractConflictClass => {
  const classes = paths.map(classifyWritePath);
  if (classes.includes("generated-or-lockfile")) return "generated-or-lockfile";
  if (classes.includes("test-overlap")) return "test-overlap";
  return "write-overlap";
};

const payloadOf = (
  verdict: ContractConflictPayload["verdict"],
  conflictClass: ContractConflictClass,
  lockClass: ContractConflictLockClass,
  overlappingPaths: readonly string[],
  reason: ContractConflictPayload["reason"],
  order: readonly string[],
): ContractConflictPayload => ({
  schemaVersion: CONTRACT_CONFLICTS_SCHEMA_VERSION,
  verdict,
  conflictClass,
  lockClass,
  overlappingPaths,
  reason,
  order,
});

/**
 * Evaluate the conflict verdict between two compiled scopes. Two different
 * non-empty repository identities never conflict; absent or equal identities
 * compare conservatively as the same repository. The result is symmetric.
 */
export const evaluateContractConflict = (
  left: CompiledContractScope,
  right: CompiledContractScope,
): ContractConflictPayload => {
  const [first, second] = compareScopeOrder(left, right) <= 0 ? [left, right] : [right, left];
  const order = [first.ref, second.ref];

  if (
    first.repository !== undefined &&
    second.repository !== undefined &&
    first.repository !== second.repository
  ) {
    return payloadOf("parallel", "disjoint", "none", [], "different-repository", order);
  }

  const firstByPath = new Map(first.paths.map((entry) => [entry.path, entry]));
  const secondByPath = new Map(second.paths.map((entry) => [entry.path, entry]));
  const shared = [...firstByPath.keys()].filter((path) => secondByPath.has(path)).sort(compareText);
  if (shared.length === 0) {
    return payloadOf("parallel", "disjoint", "none", [], "no-overlap", order);
  }

  const writeOverlap = shared.filter((path) => {
    const a = firstByPath.get(path);
    const b = secondByPath.get(path);
    return a !== undefined && b !== undefined && (a.access === "write" || b.access === "write");
  });
  if (writeOverlap.length === 0) {
    return payloadOf("parallel", "disjoint", "none", [], "no-overlap", order);
  }

  const hasHard = writeOverlap.some((path) => {
    const a = firstByPath.get(path);
    const b = secondByPath.get(path);
    return a?.lockClass === "hard" || b?.lockClass === "hard";
  });
  if (hasHard) {
    return payloadOf(
      "serialize",
      strongestWriteClass(writeOverlap),
      "hard",
      shared,
      "hard-lock",
      order,
    );
  }

  const bothWrite = writeOverlap.filter((path) => {
    const a = firstByPath.get(path);
    const b = secondByPath.get(path);
    return a?.access === "write" && b?.access === "write";
  });
  if (bothWrite.length > 0) {
    return payloadOf(
      "parallel",
      strongestWriteClass(bothWrite),
      "soft",
      shared,
      "soft-overlap",
      order,
    );
  }
  return payloadOf("parallel", "read-only-overlap", "soft", shared, "read-only-overlap", order);
};
