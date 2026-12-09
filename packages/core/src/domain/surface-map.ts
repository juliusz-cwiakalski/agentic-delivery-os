/**
 * The surface-map rules (GH-437 PH-03; AC-04, AC-05, AC-06, AC-13; DEC-06).
 *
 * The map itself is declared in `.#contracts` (`delivery.surface-map.v1`); this
 * module is the read and the two rules the map raises:
 *
 * - a *protected touch*: the diff touches the map declaration or a path in the
 *   map's `protected` list, and `protected-path` is not active with the owner's
 *   sign-off (`change.map.protected`);
 * - a *narrowing*: the change's map removes a pattern that no remaining pattern
 *   for the same flag covers (`change.map.narrowed`);
 * - an *unflagged surface*: a changed path matches a map pattern whose flag the
 *   contract does not carry, which is the aggregate check's read (AC-06).
 *
 * The read is the merge-base read, never the working tree (AC-04): the map
 * revisions arrive as values and an unresolvable read is reported unreadable,
 * never empty. Nothing here reads a file, a clock, an environment variable or a
 * child process; the composition reads the two revisions and hands them in.
 */
import { SURFACE_MAP_PATTERN_FLAGS, SURFACE_MAP_PROTECTED_FLAG, type SurfaceMap } from "#contracts";
import { matchesSurfacePattern } from "./flag-proposal.js";

/** The repository path the surface map is declared in. */
export const SURFACE_MAP_DECLARATION_PATH = ".jaiship/config.yaml" as const;

/** The two codes the map rules raise. */
export const SURFACE_MAP_RULE_CODES = ["change.map.protected", "change.map.narrowed"] as const;

/** One code the map rules raise. */
export type SurfaceMapRuleCode = (typeof SURFACE_MAP_RULE_CODES)[number];

/** One map revision: the ref it was read at and the map it declares, if any. */
export type SurfaceMapRevision = {
  readonly ref: string;
  /** Absent when the revision declares no map; never an empty stand-in map. */
  readonly map?: SurfaceMap;
};

/**
 * The two revisions the rules compare. `base` is the merge base and `head` is
 * the change's committed tip; a working-tree edit to the declaration changes
 * neither, so it changes no verdict.
 */
export type SurfaceMapRead =
  | {
      readonly status: "read";
      readonly base: SurfaceMapRevision;
      readonly head: SurfaceMapRevision;
    }
  | { readonly status: "unreadable"; readonly detail: string };

/** The report block `lint change` echoes beside its verdict. */
export type SurfaceMapReport = {
  readonly status: "read" | "unreadable";
  readonly codes: readonly string[];
  /** The version of the map the rules read, when one is readable. */
  readonly version?: string;
  readonly baseRef?: string;
  readonly headRef?: string;
  /** Why the map is unreadable; never a claim that it is empty. */
  readonly detail?: string;
};

/** One finding a map rule raises; `lint change` adopts it verbatim. */
export type SurfaceMapFinding = {
  readonly code: SurfaceMapRuleCode;
  readonly field: string;
  readonly identifier?: string;
  readonly detail: string;
};

/** One mapped surface a diff touches. */
export type SurfaceMapTouch = {
  readonly path: string;
  readonly flag: string;
  readonly pattern: string;
};

const digestOf = (text: string): string => {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
};

/** The canonical serialization the version digests: declared flag order, then the lists. */
const canonicalSurfaceMap = (map: SurfaceMap): string => {
  const flags = SURFACE_MAP_PATTERN_FLAGS.filter((flag) => map.flags[flag] !== undefined).map(
    (flag) => [flag, [...(map.flags[flag] ?? [])]],
  );
  return JSON.stringify({
    schemaVersion: map.schemaVersion,
    flags,
    protected: [...map.protected],
    thinCoverageBelow: map.thinCoverageBelow,
  });
};

/** The map's version: its schema identity plus a stable digest of its content. */
export const surfaceMapVersion = (map: SurfaceMap): string =>
  `${map.schemaVersion}#${digestOf(canonicalSurfaceMap(map))}`;

/**
 * The report block for one map read. Absent is unreadable, never empty
 * (AC-04): a lint with no map read applies no map rule and says so.
 */
export const surfaceMapReport = (
  read: SurfaceMapRead | undefined,
  codes: readonly string[],
): SurfaceMapReport => {
  if (read === undefined) {
    return {
      status: "unreadable",
      codes: [...codes],
      detail: "the surface map was not read; the map is unreadable, not empty",
    };
  }
  if (read.status === "unreadable") {
    return {
      status: "unreadable",
      codes: [...codes],
      detail: `the surface map is unreadable: ${read.detail}`,
    };
  }
  const versionOf = read.base.map ?? read.head.map;
  return {
    status: "read",
    codes: [...codes],
    ...(versionOf === undefined ? {} : { version: surfaceMapVersion(versionOf) }),
    baseRef: read.base.ref,
    headRef: read.head.ref,
  };
};

const firstMatch = (patterns: readonly string[], path: string): string | undefined =>
  patterns.find((pattern) => matchesSurfacePattern(pattern, path));

/**
 * Every mapped surface the paths touch: the map declaration itself as
 * `protected-path`, then each flag list and the protected list in declared
 * order, one touch per (path, flag).
 */
export const mappedSurfaces = (
  map: SurfaceMap,
  changedPaths: readonly string[],
): readonly SurfaceMapTouch[] => {
  const touches: SurfaceMapTouch[] = [];
  for (const path of changedPaths) {
    if (path === SURFACE_MAP_DECLARATION_PATH) {
      touches.push({
        path,
        flag: SURFACE_MAP_PROTECTED_FLAG,
        pattern: SURFACE_MAP_DECLARATION_PATH,
      });
    }
    for (const flag of SURFACE_MAP_PATTERN_FLAGS) {
      const pattern = firstMatch(map.flags[flag] ?? [], path);
      if (pattern !== undefined) touches.push({ path, flag, pattern });
    }
    const protectedPattern = firstMatch(map.protected, path);
    if (protectedPattern !== undefined) {
      touches.push({ path, flag: SURFACE_MAP_PROTECTED_FLAG, pattern: protectedPattern });
    }
  }
  return touches;
};

/**
 * The protected touches (AC-05): the map declaration and the protected list,
 * never the flag lists. A map touch opens the owner gate even when the base
 * declares no map, because the change introduces the map.
 */
export const protectedTouches = (
  map: SurfaceMap | undefined,
  changedPaths: readonly string[],
): readonly SurfaceMapTouch[] => {
  const touches: SurfaceMapTouch[] = [];
  for (const path of changedPaths) {
    if (path === SURFACE_MAP_DECLARATION_PATH) {
      touches.push({
        path,
        flag: SURFACE_MAP_PROTECTED_FLAG,
        pattern: SURFACE_MAP_DECLARATION_PATH,
      });
      continue;
    }
    const pattern = firstMatch(map?.protected ?? [], path);
    if (pattern !== undefined) {
      touches.push({ path, flag: SURFACE_MAP_PROTECTED_FLAG, pattern });
    }
  }
  return touches;
};

/**
 * The mapped surfaces a contract does not flag (AC-06): a changed path that
 * matches a map pattern whose flag the contract does not declare active.
 */
export const unflaggedSurfaces = (
  map: SurfaceMap,
  changedPaths: readonly string[],
  activeFlags: readonly string[],
): readonly SurfaceMapTouch[] =>
  mappedSurfaces(map, changedPaths).filter((touch) => !activeFlags.includes(touch.flag));

const SEGMENT_GLOBSTAR = "**";

/** Whether one segment glob covers every string the other segment glob matches. */
const segmentCovers = (broader: string, narrower: string): boolean => {
  if (broader === narrower) return true;
  if (broader === "*") return true;
  if (narrower === "*") return false;
  if (!narrower.includes("*")) return matchesSurfacePattern(broader, narrower);
  // Both sides carry `*`. A one-star broader segment covers a narrower segment
  // whose literal head and tail extend the broader head and tail; any other
  // shape is reported uncovered rather than guessed.
  const broaderParts = broader.split("*");
  if (broaderParts.length !== 2) return false;
  const head = broaderParts[0] ?? "";
  const tail = broaderParts[1] ?? "";
  const narrowerParts = narrower.split("*");
  const narrowerHead = narrowerParts[0] ?? "";
  const narrowerTail = narrowerParts[narrowerParts.length - 1] ?? "";
  if (head.length > 0) {
    if (narrower.startsWith("*")) return false;
    if (!narrowerHead.startsWith(head)) return false;
  }
  if (tail.length > 0) {
    if (narrower.endsWith("*")) return false;
    if (!narrowerTail.endsWith(tail)) return false;
  }
  return true;
};

const segmentsCover = (broader: string, narrower: string): boolean => {
  const broad = broader.split("/");
  const narrow = narrower.split("/");
  const memo = new Map<string, boolean>();
  const visit = (broadIndex: number, narrowIndex: number): boolean => {
    const key = `${String(broadIndex)}:${String(narrowIndex)}`;
    const known = memo.get(key);
    if (known !== undefined) return known;
    const broadSegment = broad[broadIndex];
    const narrowSegment = narrow[narrowIndex];
    let covered: boolean;
    if (broadSegment === undefined) {
      covered = narrowSegment === undefined;
    } else if (broadSegment === SEGMENT_GLOBSTAR) {
      covered = visit(broadIndex + 1, narrowIndex);
      if (!covered && narrowSegment !== undefined) covered = visit(broadIndex, narrowIndex + 1);
    } else if (narrowSegment === undefined) {
      covered = false;
    } else if (narrowSegment === SEGMENT_GLOBSTAR) {
      covered = false;
    } else {
      covered =
        segmentCovers(broadSegment, narrowSegment) && visit(broadIndex + 1, narrowIndex + 1);
    }
    memo.set(key, covered);
    return covered;
  };
  return visit(0, 0);
};

/**
 * Whether a remaining pattern covers every path a removed pattern covered.
 *
 * The rule is deliberately a proof, never a guess: an equal pattern; a removed
 * pattern with no `**` where a remaining pattern covers each of its segments and
 * its own `**` absorbs the extra depth; or one `**` on each side where the
 * remaining pattern's fixed prefix covers the removed pattern's prefix and its
 * fixed suffix covers the removed pattern's suffix. A pattern this rule cannot
 * prove covered is reported narrowed, so a narrowing is refused rather than
 * missed.
 */
export const patternCovers = (broader: string, narrower: string): boolean => {
  if (broader === narrower) return true;
  const broad = broader.split("/");
  const narrow = narrower.split("/");
  const narrowGlobstar = narrow.indexOf(SEGMENT_GLOBSTAR);
  const broadGlobstar = broad.indexOf(SEGMENT_GLOBSTAR);
  if (narrowGlobstar === -1) return segmentsCover(broader, narrower);
  if (broadGlobstar === -1) return false;
  if (narrow.indexOf(SEGMENT_GLOBSTAR, narrowGlobstar + 1) !== -1) return false;
  if (broad.indexOf(SEGMENT_GLOBSTAR, broadGlobstar + 1) !== -1) return false;
  const broadPrefix = broad.slice(0, broadGlobstar);
  const broadSuffix = broad.slice(broadGlobstar + 1);
  const narrowPrefix = narrow.slice(0, narrowGlobstar);
  const narrowSuffix = narrow.slice(narrowGlobstar + 1);
  if (broadPrefix.length > narrowPrefix.length) return false;
  for (const [index, prefixSegment] of broadPrefix.entries()) {
    const narrowSegment = narrowPrefix[index];
    if (narrowSegment === undefined) return false;
    if (!segmentCovers(prefixSegment, narrowSegment)) return false;
  }
  if (broadSuffix.length > narrowSuffix.length) return false;
  const offset = narrowSuffix.length - broadSuffix.length;
  for (const [index, suffixSegment] of broadSuffix.entries()) {
    const narrowSegment = narrowSuffix[offset + index];
    if (narrowSegment === undefined) return false;
    if (!segmentCovers(suffixSegment, narrowSegment)) return false;
  }
  return true;
};

/** One removed pattern no remaining pattern for the same list covers. */
export type SurfaceMapNarrowing = {
  readonly flag: string;
  readonly field: string;
  readonly pattern: string;
};

const listNarrowings = (
  flag: string,
  field: string,
  before: readonly string[],
  after: readonly string[],
): readonly SurfaceMapNarrowing[] =>
  before
    .filter((pattern) => !after.includes(pattern))
    .filter((pattern) => !after.some((candidate) => patternCovers(candidate, pattern)))
    .map((pattern) => ({ flag, field, pattern }));

/**
 * Every pattern the change's map removes that no remaining pattern for the same
 * list covers (AC-05, DEC-06). An absent revision declares no patterns, so a
 * removed map narrows every pattern it held.
 */
export const narrowedPatterns = (
  before: SurfaceMap | undefined,
  after: SurfaceMap | undefined,
): readonly SurfaceMapNarrowing[] => {
  if (before === undefined) return [];
  const narrowings: SurfaceMapNarrowing[] = [
    ...listNarrowings(
      SURFACE_MAP_PROTECTED_FLAG,
      "protected",
      before.protected,
      after?.protected ?? [],
    ),
  ];
  for (const flag of SURFACE_MAP_PATTERN_FLAGS) {
    narrowings.push(
      ...listNarrowings(flag, `flags.${flag}`, before.flags[flag] ?? [], after?.flags[flag] ?? []),
    );
  }
  return narrowings;
};

/** Everything the two map rules read, as values. */
export type SurfaceMapRuleInput = {
  readonly read: SurfaceMapRead | undefined;
  readonly changedPaths: readonly string[];
  readonly activeFlags: readonly string[];
  /** The flags a delivered `change.classified` signature names (VFACT-23). */
  readonly signedFlags: readonly string[];
};

/** The two rules' answer: the findings and the report block. */
export type SurfaceMapRuleVerdict = {
  readonly findings: readonly SurfaceMapFinding[];
  readonly report: SurfaceMapReport;
};

const signatureDetail = (path: string): string =>
  `the diff touches ${path}, which the surface map protects; record the owner's sign-off with \`blockers answer <ref> <item-ref> --flag ${SURFACE_MAP_PROTECTED_FLAG}\`, then declare the flag, and the owner gate opens until both are in place`;

/**
 * Run the two map rules (AC-05). `change.map.protected` fires on a protected
 * touch unless `protected-path` is active and the owner's signature names it;
 * `change.map.narrowed` fires on a removal no remaining pattern covers. An
 * unreadable read raises nothing and reports itself unreadable.
 */
export const checkSurfaceMap = (input: SurfaceMapRuleInput): SurfaceMapRuleVerdict => {
  const report = surfaceMapReport(input.read, [...SURFACE_MAP_RULE_CODES]);
  const read = input.read;
  if (read === undefined || read.status !== "read") return { findings: [], report };
  const findings: SurfaceMapFinding[] = [];
  const signed =
    input.activeFlags.includes(SURFACE_MAP_PROTECTED_FLAG) &&
    input.signedFlags.includes(SURFACE_MAP_PROTECTED_FLAG);
  if (!signed) {
    for (const touch of protectedTouches(read.base.map, input.changedPaths)) {
      findings.push({
        code: "change.map.protected",
        field: touch.path,
        identifier: touch.pattern,
        detail: signatureDetail(touch.path),
      });
    }
  }
  for (const narrowing of narrowedPatterns(read.base.map, read.head.map)) {
    findings.push({
      code: "change.map.narrowed",
      field: narrowing.field,
      identifier: narrowing.pattern,
      detail: `the change's map removes the pattern ${narrowing.pattern} for ${narrowing.flag} and no remaining pattern for that list covers every path it covered`,
    });
  }
  return { findings, report };
};
