/**
 * The lock-class rules (GH-439 PH-01; AC-01, DEC-01).
 *
 * The table itself is declared in `.#contracts` (`delivery.lock-classes.v1`);
 * this module is the pure matcher over it and the merge-base read fallback:
 *
 * - a hard pattern match wins over a soft match;
 * - a path no pattern matches resolves hard;
 * - a declared glob or folder is conservatively hard unless only soft can
 *   match every path it covers;
 * - an absent or unreadable merge-base table resolves every declared path hard
 *   with a non-gating warning rather than silently soft.
 *
 * Nothing here reads a file, a clock, an environment variable or a subprocess:
 * the composition reads the merge-base revision and hands the table in.
 */
import type { LockClass, LockClasses } from "#contracts";
import { matchesSurfacePattern } from "./flag-proposal.js";
import { patternCovers } from "./surface-map.js";

/** The repository path the lock-class table is declared in. */
export const LOCK_CLASSES_DECLARATION_PATH = ".jaiship/config.yaml" as const;

/** One merge-base table revision: the ref it was read at and its table, if any. */
export type LockClassesRevision = {
  readonly ref: string;
  /** Absent when the revision declares no lock-class table. */
  readonly table?: LockClasses;
};

/**
 * The merge-base read: a readable base revision or an unreadable read. The
 * working tree is never read, so a working-tree edit to the declaration
 * changes no resolved class.
 */
export type LockClassesRead =
  | { readonly status: "read"; readonly base: LockClassesRevision }
  | { readonly status: "unreadable"; readonly detail: string };

/** The resolved table read: the effective table (when readable), the all-hard flag and its warning. */
export type LockClassesResolution = {
  readonly status: "read" | "absent" | "unreadable";
  /** Present only when a readable merge-base revision declares a table. */
  readonly table?: LockClasses;
  readonly allHard: boolean;
  /** A non-gating warning when the fallback applied; absent when the table was read. */
  readonly warning?: string;
};

const normalizePath = (value: string): string => {
  let path = value.trim().replaceAll("\\", "/");
  while (path.startsWith("./")) path = path.slice(2);
  return path.replace(/\/+/g, "/");
};

const isConcreteDeclaration = (declared: string): boolean =>
  !declared.includes("*") && !declared.includes("?") && !declared.endsWith("/");

const segmentCouldOverlap = (left: string, right: string): boolean => {
  if (left === right) return true;
  if (left.includes("*") || right.includes("*")) return true;
  return false;
};

/** Conservative prefix test: two patterns that differ on a literal segment cannot overlap. */
const patternsCouldOverlap = (left: string, right: string): boolean => {
  const leftSegments = left.split("/");
  const rightSegments = right.split("/");
  const shared = Math.min(leftSegments.length, rightSegments.length);
  for (let index = 0; index < shared; index += 1) {
    const leftSegment = leftSegments[index] ?? "";
    const rightSegment = rightSegments[index] ?? "";
    if (leftSegment === "**" || rightSegment === "**") return true;
    if (!segmentCouldOverlap(leftSegment, rightSegment)) return false;
  }
  return true;
};

/** Resolve one repository-relative concrete path: hard match wins, else soft, else hard. */
export const effectiveLockClass = (path: string, table: LockClasses | undefined): LockClass => {
  if (table === undefined) return "hard";
  const normalized = normalizePath(path);
  if (table.hard.some((pattern) => matchesSurfacePattern(pattern, normalized))) return "hard";
  if (table.soft.some((pattern) => matchesSurfacePattern(pattern, normalized))) return "soft";
  return "hard";
};

/**
 * Resolve one declared contract path. A concrete path uses the matcher above;
 * a glob or folder is conservatively hard unless a soft pattern covers every
 * path it can match and no hard pattern could overlap it.
 */
export const effectiveLockClassOfDeclaration = (
  declared: string,
  table: LockClasses | undefined,
): LockClass => {
  if (table === undefined) return "hard";
  const normalized = normalizePath(declared);
  if (isConcreteDeclaration(normalized)) return effectiveLockClass(normalized, table);
  const pattern = normalized.endsWith("/") ? `${normalized}**` : normalized;
  const softCovers = table.soft.some((candidate) => patternCovers(candidate, pattern));
  if (!softCovers) return "hard";
  if (table.hard.some((candidate) => patternsCouldOverlap(candidate, pattern))) return "hard";
  return "soft";
};

/** Resolve a merge-base table read: absent or unreadable falls back to all-hard with a warning. */
export const resolveLockClassesRead = (
  read: LockClassesRead | undefined,
): LockClassesResolution => {
  if (read === undefined) {
    return {
      status: "absent",
      allHard: true,
      warning:
        "the lock-class table at the merge base was not read; every declared path resolves hard",
    };
  }
  if (read.status === "unreadable") {
    return {
      status: "unreadable",
      allHard: true,
      warning: `the lock-class table at the merge base is unreadable (${read.detail}); every declared path resolves hard`,
    };
  }
  if (read.base.table === undefined) {
    return {
      status: "absent",
      allHard: true,
      warning: `the merge-base revision ${read.base.ref} declares no lock-class table; every declared path resolves hard`,
    };
  }
  return { status: "read", table: read.base.table, allHard: false };
};

/** Resolve one declared path against a merge-base read, applying the all-hard fallback. */
export const lockClassInRead = (declared: string, read: LockClassesRead | undefined): LockClass => {
  const resolution = resolveLockClassesRead(read);
  return effectiveLockClassOfDeclaration(declared, resolution.table);
};
