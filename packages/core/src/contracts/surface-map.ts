/**
 * `delivery.surface-map.v1` — the per-repository surface map (GH-437 PH-01;
 * DEC-01, AC-05): one repository-relative path pattern list per risk flag, the
 * protected list that supplies `protected-path` and the owner gate, and the
 * thin-coverage threshold.
 *
 * Data and types only; the module's one executable export is the pure parser
 * below, which reads no clock, environment, I/O, or module-scope call
 * expression. The catalog branch constrains whole-document validity; the
 * parser owns the grammar, the non-empty lists, the closed flag set and the
 * threshold bound.
 */
import { CONTRACT_FLAGS } from "./contract.js";

/** The served surface-map schema identity. */
export const SURFACE_MAP_SCHEMA_VERSION = "delivery.surface-map.v1" as const;

/** The configuration branch the map is declared under. */
export const SURFACE_MAP_CONFIG_KEY = "surfaceMap" as const;

/** The closed top-level key set. */
export const SURFACE_MAP_KEYS = [
  "schemaVersion",
  "flags",
  "protected",
  "thinCoverageBelow",
] as const;

/** The eight declared risk flags, reused verbatim from the change contract. */
export const SURFACE_MAP_FLAG_KEYS = CONTRACT_FLAGS;

/**
 * The seven flags whose pattern lists live under `flags`. `protected-path` is
 * not declared there: its source is the `protected` list, which also opens the
 * owner gate for a map-touching change.
 */
export const SURFACE_MAP_PATTERN_FLAGS = [
  "contract",
  "environment-bound",
  "first-of-a-kind",
  "thin-coverage",
  "security",
  "data",
  "irreversible",
] as const;

/** One flag whose pattern list lives under `flags`. */
export type SurfaceMapPatternFlag = (typeof SURFACE_MAP_PATTERN_FLAGS)[number];

/** The flag the `protected` list derives. */
export const SURFACE_MAP_PROTECTED_FLAG = "protected-path" as const;

/** The effective threshold when the repository declares none (OQ-01). */
export const SURFACE_MAP_DEFAULT_THIN_COVERAGE_BELOW = 0.6 as const;

/** The lowest accepted threshold: no touched code is thin. */
export const SURFACE_MAP_MIN_THIN_COVERAGE_BELOW = 0 as const;

/** The highest accepted threshold: every touched line below full coverage is thin. */
export const SURFACE_MAP_MAX_THIN_COVERAGE_BELOW = 1 as const;

/** The longest accepted pattern, in characters. */
export const SURFACE_MAP_MAX_PATTERN_CHARS = 512 as const;

/**
 * The pattern grammar. A pattern is a repository-relative POSIX path: one or
 * more `/`-separated segments with no leading or trailing `/`, no empty, `.`
 * or `..` segment and no backslash. A whole `**` segment matches zero or more
 * segments; `*` matches a run of characters inside one segment.
 */
export const SURFACE_MAP_PATTERN_GRAMMAR =
  "A repository-relative POSIX path pattern: one or more '/'-separated segments, no leading or trailing '/', no empty, '.' or '..' segment and no backslash; a whole '**' segment matches zero or more segments and '*' matches a run of characters inside one segment." as const;

/** The per-flag pattern lists a map declares; an omitted flag is absent. */
export type SurfaceMapFlags = Readonly<Partial<Record<SurfaceMapPatternFlag, readonly string[]>>>;

/** A parsed surface map: the identity, the flag lists, the protected list and the effective threshold. */
export type SurfaceMap = {
  readonly schemaVersion: typeof SURFACE_MAP_SCHEMA_VERSION;
  readonly flags: SurfaceMapFlags;
  readonly protected: readonly string[];
  readonly thinCoverageBelow: number;
};

/** One refused field of a candidate map. */
export type SurfaceMapFailure = {
  readonly field: string;
  readonly detail: string;
};

/** The parser's declared verdict. */
export type SurfaceMapParseResult =
  | { readonly ok: true; readonly map: SurfaceMap }
  | { readonly ok: false; readonly failures: readonly SurfaceMapFailure[] };

const isPlainRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isPatternFlag = (value: string): value is SurfaceMapPatternFlag =>
  SURFACE_MAP_PATTERN_FLAGS.some((flag) => flag === value);

const isPatternSegment = (segment: string): boolean => segment === "**" || !segment.includes("**");

const isSurfacePattern = (value: unknown): value is string => {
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
  failures: SurfaceMapFailure[],
): readonly string[] | undefined => {
  if (!Array.isArray(value) || value.length === 0) {
    failures.push({
      field,
      detail: "a pattern list must be a non-empty array of repository-relative patterns",
    });
    return undefined;
  }
  const entries: readonly unknown[] = value;
  const patterns: string[] = [];
  const before = failures.length;
  for (const [index, entry] of entries.entries()) {
    if (!isSurfacePattern(entry)) {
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

const readThreshold = (value: unknown, failures: SurfaceMapFailure[]): number | undefined => {
  if (value === undefined) return SURFACE_MAP_DEFAULT_THIN_COVERAGE_BELOW;
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < SURFACE_MAP_MIN_THIN_COVERAGE_BELOW ||
    value > SURFACE_MAP_MAX_THIN_COVERAGE_BELOW
  ) {
    failures.push({
      field: "thinCoverageBelow",
      detail: `must be a finite number between ${String(SURFACE_MAP_MIN_THIN_COVERAGE_BELOW)} and ${String(SURFACE_MAP_MAX_THIN_COVERAGE_BELOW)}`,
    });
    return undefined;
  }
  return value;
};

/** Parse one candidate `surfaceMap` value, applying the effective threshold default. */
export const parseSurfaceMap = (value: unknown): SurfaceMapParseResult => {
  if (!isPlainRecord(value)) {
    return {
      ok: false,
      failures: [{ field: "surfaceMap", detail: "must be an object" }],
    };
  }
  const failures: SurfaceMapFailure[] = [];
  for (const key of Object.keys(value)) {
    if (!SURFACE_MAP_KEYS.some((declared) => declared === key)) {
      failures.push({ field: key, detail: "is not a declared surface-map key" });
    }
  }
  const schemaVersion = value.schemaVersion;
  if (schemaVersion !== undefined && schemaVersion !== SURFACE_MAP_SCHEMA_VERSION) {
    failures.push({
      field: "schemaVersion",
      detail: `must be ${SURFACE_MAP_SCHEMA_VERSION}`,
    });
  }
  const flags: { -readonly [K in SurfaceMapPatternFlag]?: readonly string[] } = {};
  const flagsValue = value.flags;
  if (!isPlainRecord(flagsValue)) {
    failures.push({ field: "flags", detail: "must be an object keyed by risk flag" });
  } else {
    for (const [flag, rawList] of Object.entries(flagsValue)) {
      if (!isPatternFlag(flag)) {
        failures.push({
          field: `flags.${flag}`,
          detail: "is not a pattern flag; protected-path is declared by the protected list",
        });
        continue;
      }
      const list = readPatternList(rawList, `flags.${flag}`, failures);
      if (list !== undefined) flags[flag] = list;
    }
  }
  const protectedList = readPatternList(value.protected, "protected", failures);
  const threshold = readThreshold(value.thinCoverageBelow, failures);
  if (failures.length > 0 || protectedList === undefined || threshold === undefined) {
    return { ok: false, failures };
  }
  return {
    ok: true,
    map: {
      schemaVersion: SURFACE_MAP_SCHEMA_VERSION,
      flags,
      protected: protectedList,
      thinCoverageBelow: threshold,
    },
  };
};
