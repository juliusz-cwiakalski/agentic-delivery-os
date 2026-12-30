/**
 * `delivery.lock-classes.v1` — the per-repository path lock-class table
 * (GH-439 PH-01; DEC-01, AC-01).
 *
 * One repository-relative POSIX pattern list per lock class (`hard` and
 * `soft`). Data and types only; the module's one executable export is the pure
 * parser below, which reads no clock, environment, I/O, or module-scope call
 * expression. The catalog branch constrains whole-document validity; the
 * parser owns the pattern grammar, the schema identity and the closed keys.
 */
import { SURFACE_MAP_MAX_PATTERN_CHARS, SURFACE_MAP_PATTERN_GRAMMAR } from "./surface-map.js";

/** The served lock-class schema identity. */
export const LOCK_CLASSES_SCHEMA_VERSION = "delivery.lock-classes.v1" as const;

/** The configuration branch the table is declared under. */
export const LOCK_CLASSES_CONFIG_KEY = "lockClasses" as const;

/** The closed top-level key set. */
export const LOCK_CLASSES_KEYS = ["schemaVersion", "hard", "soft"] as const;

/** The two declared lock classes. */
export const LOCK_CLASS_VALUES = ["hard", "soft"] as const;

/** One declared lock class. */
export type LockClass = (typeof LOCK_CLASS_VALUES)[number];

/** The pattern grammar shared with the surface map. */
export const LOCK_CLASSES_PATTERN_GRAMMAR = SURFACE_MAP_PATTERN_GRAMMAR;

/** A parsed lock-class table: the identity and both pattern lists. */
export type LockClasses = {
  readonly schemaVersion: typeof LOCK_CLASSES_SCHEMA_VERSION;
  readonly hard: readonly string[];
  readonly soft: readonly string[];
};

/** One refused field of a candidate lock-class table. */
export type LockClassesFailure = {
  readonly field: string;
  readonly detail: string;
};

/** The parser's declared verdict. */
export type LockClassesParseResult =
  | { readonly ok: true; readonly lockClasses: LockClasses }
  | { readonly ok: false; readonly failures: readonly LockClassesFailure[] };

const isPlainRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isPatternSegment = (segment: string): boolean => segment === "**" || !segment.includes("**");

const isLockPattern = (value: unknown): value is string => {
  if (typeof value !== "string") return false;
  if (value.length === 0 || value.length > SURFACE_MAP_MAX_PATTERN_CHARS) return false;
  if (value.startsWith("/") || value.endsWith("/") || value.includes("\\")) return false;
  return value
    .split("/")
    .every(
      (segment) =>
        segment.length > 0 && segment !== "." && segment !== ".." && isPatternSegment(segment),
    );
};

const readPatternList = (
  value: unknown,
  field: string,
  failures: LockClassesFailure[],
): readonly string[] | undefined => {
  if (!Array.isArray(value)) {
    failures.push({
      field,
      detail: "a lock-class pattern list must be an array of repository-relative patterns",
    });
    return undefined;
  }
  const entries: readonly unknown[] = value;
  const patterns: string[] = [];
  const before = failures.length;
  for (const [index, entry] of entries.entries()) {
    if (!isLockPattern(entry)) {
      failures.push({
        field: `${field}[${String(index)}]`,
        detail: "the pattern is not a repository-relative path pattern",
      });
      continue;
    }
    patterns.push(entry);
  }
  return failures.length === before ? patterns : undefined;
};

/** Parse one candidate `lockClasses` value, validating identity, closed keys and patterns. */
export const parseLockClasses = (value: unknown): LockClassesParseResult => {
  if (!isPlainRecord(value)) {
    return {
      ok: false,
      failures: [{ field: "lockClasses", detail: "must be an object" }],
    };
  }
  const failures: LockClassesFailure[] = [];
  for (const key of Object.keys(value)) {
    if (!LOCK_CLASSES_KEYS.some((declared) => declared === key)) {
      failures.push({ field: key, detail: "is not a declared lock-classes key" });
    }
  }
  if (value.schemaVersion !== LOCK_CLASSES_SCHEMA_VERSION) {
    failures.push({
      field: "schemaVersion",
      detail: `must be ${LOCK_CLASSES_SCHEMA_VERSION}`,
    });
  }
  const hard = readPatternList(value.hard, "hard", failures);
  const soft = readPatternList(value.soft, "soft", failures);
  if (failures.length > 0 || hard === undefined || soft === undefined) {
    return { ok: false, failures };
  }
  return {
    ok: true,
    lockClasses: {
      schemaVersion: LOCK_CLASSES_SCHEMA_VERSION,
      hard,
      soft,
    },
  };
};
