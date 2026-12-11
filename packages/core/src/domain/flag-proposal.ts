/**
 * The stateless flag proposal (GH-437 PH-02; AC-02, AC-03, AC-15; DEC-03,
 * DEC-04).
 *
 * A proposal is a read: the surface map, the change's selected paths and the
 * observation sources arrive as plain values, and the function answers each
 * proposed flag with the one fact that proposes it. No I/O, no clock, no child
 * process and no filesystem lives here: the composition reads the map at the
 * merge base, the delivered change contracts and the coverage run, and hands
 * them in.
 *
 * The three sources:
 * - `path` reads the change's paths against the surface map's per-flag lists and
 *   its protected list.
 * - `history` reads the declared paths of the repository's own delivered change
 *   contracts; a path no delivered change declared is `first-of-a-kind`, and a
 *   path a delivered change declared proposes the flags that change carried.
 * - `coverage` reads per-file line coverage and proposes `thin-coverage` when a
 *   touched file is below the map's declared threshold.
 */
import {
  type ContractFlag,
  SURFACE_MAP_PATTERN_FLAGS,
  SURFACE_MAP_PROTECTED_FLAG,
  type SurfaceMap,
} from "#contracts";

/** The closed set of sources a proposal names. */
export const FLAG_PROPOSAL_SOURCES = ["path", "history", "coverage"] as const;

/** One source that can propose a flag. */
export type FlagProposalSource = (typeof FLAG_PROPOSAL_SOURCES)[number];

/** One proposed flag and the fact that proposed it. */
export type FlagProposal = {
  readonly flag: ContractFlag;
  readonly source: FlagProposalSource;
  /** The pattern, delivered change or coverage fact, ready to print. */
  readonly fact: string;
  /** The selected path the fact is about, when the source is a path. */
  readonly path?: string;
};

/** One delivered change's declared paths and active flags. */
export type DeliveredChangeFact = {
  readonly changeRef: string;
  readonly flags: readonly ContractFlag[];
  readonly declaredPaths: readonly string[];
};

/** One file's line coverage from a coverage run. */
export type CoverageFileFact = {
  readonly path: string;
  readonly coveredLines: number;
  readonly totalLines: number;
};

/** Everything the proposal reads, as values. */
export type FlagProposalInput = {
  readonly map: SurfaceMap;
  readonly declaredPaths: readonly string[];
  readonly delivered?: readonly DeliveredChangeFact[];
  readonly coverage?: readonly CoverageFileFact[];
  /**
   * The stored contract's active flags. When present, a path-source proposal
   * whose flag is not active is an escalation input; absent leaves the
   * escalation list empty (an intake read with no contract yet).
   */
  readonly activeFlags?: readonly ContractFlag[];
};

/** The proposal read's answer. */
export type FlagProposalOutcome = {
  readonly proposals: readonly FlagProposal[];
  /** Mapped paths whose flag the stored contract does not carry (AC-15). */
  readonly escalationInputs: readonly FlagProposal[];
};

/**
 * Match one repository-relative path against one surface-map pattern, where a
 * whole `**` segment matches zero or more segments and `*` matches a run of
 * characters inside one segment. Total over any strings: an invalid or empty
 * input matches nothing it should not.
 */
export const matchesSurfacePattern = (pattern: string, path: string): boolean => {
  if (pattern.length === 0) return false;
  const patternSegments = pattern.split("/");
  const pathSegments = path.split("/");
  const memo = new Map<string, boolean>();
  const visit = (patternIndex: number, pathIndex: number): boolean => {
    const key = `${String(patternIndex)}:${String(pathIndex)}`;
    const known = memo.get(key);
    if (known !== undefined) return known;
    const segment = patternSegments[patternIndex];
    let matched: boolean;
    if (segment === undefined) {
      matched = pathIndex === pathSegments.length;
    } else if (segment === "**") {
      matched =
        visit(patternIndex + 1, pathIndex) ||
        (pathIndex < pathSegments.length && visit(patternIndex, pathIndex + 1));
    } else {
      matched =
        pathIndex < pathSegments.length &&
        matchesSegment(segment, pathSegments[pathIndex] ?? "") &&
        visit(patternIndex + 1, pathIndex + 1);
    }
    memo.set(key, matched);
    return matched;
  };
  return visit(0, 0);
};

/** Match one path segment against one pattern segment (`*` is the only wildcard). */
const matchesSegment = (pattern: string, segment: string): boolean => {
  let patternIndex = 0;
  let segmentIndex = 0;
  let starIndex = -1;
  let resumeAt = 0;
  while (segmentIndex < segment.length) {
    const character = pattern[patternIndex];
    if (character !== undefined && (character === "*" || character === segment[segmentIndex])) {
      if (character === "*") {
        starIndex = patternIndex;
        resumeAt = segmentIndex;
        patternIndex += 1;
      } else {
        patternIndex += 1;
        segmentIndex += 1;
      }
    } else if (starIndex !== -1) {
      patternIndex = starIndex + 1;
      resumeAt += 1;
      segmentIndex = resumeAt;
    } else {
      return false;
    }
  }
  while (pattern[patternIndex] === "*") patternIndex += 1;
  return patternIndex === pattern.length;
};

const normalizedPaths = (paths: readonly string[]): readonly string[] => {
  const seen = new Set<string>();
  for (const path of paths) {
    const trimmed = path.trim();
    if (trimmed.length > 0) seen.add(trimmed);
  }
  return [...seen];
};

const appendOnce = (proposals: FlagProposal[], proposal: FlagProposal): void => {
  // Dedupe within one source only: a coverage-sourced thinning fact survives
  // beside a path-sourced pattern match for the same flag (PH-02-S01), so a
  // file below the threshold names its coverage fact even when a blanket map
  // pattern also matches it.
  if (
    proposals.some(
      (existing) => existing.flag === proposal.flag && existing.source === proposal.source,
    )
  ) {
    return;
  }
  proposals.push(proposal);
};

const pathProposals = (input: FlagProposalInput, paths: readonly string[]): FlagProposal[] => {
  const proposals: FlagProposal[] = [];
  for (const path of paths) {
    for (const flag of SURFACE_MAP_PATTERN_FLAGS) {
      const patterns = input.map.flags[flag];
      if (patterns === undefined) continue;
      const pattern = patterns.find((candidate) => matchesSurfacePattern(candidate, path));
      if (pattern === undefined) continue;
      appendOnce(proposals, {
        flag,
        source: "path",
        fact: `${path} matches ${flag} pattern ${pattern}`,
        path,
      });
    }
    const protectedPattern = input.map.protected.find((candidate) =>
      matchesSurfacePattern(candidate, path),
    );
    if (protectedPattern !== undefined) {
      appendOnce(proposals, {
        flag: SURFACE_MAP_PROTECTED_FLAG,
        source: "path",
        fact: `${path} matches protected pattern ${protectedPattern}`,
        path,
      });
    }
  }
  return proposals;
};

/**
 * The delivered changes that declared one path: exact declarations and declared
 * patterns both cover it, so a contract that declared a directory surface still
 * recognises a later file beneath it.
 */
const deliveredDeclarations = (
  delivered: readonly DeliveredChangeFact[],
  path: string,
): readonly DeliveredChangeFact[] =>
  delivered.filter((change) =>
    change.declaredPaths.some(
      (declared) => declared === path || matchesSurfacePattern(declared, path),
    ),
  );

const historyProposals = (
  delivered: readonly DeliveredChangeFact[],
  paths: readonly string[],
  proposals: FlagProposal[],
): void => {
  for (const path of paths) {
    const declarations = deliveredDeclarations(delivered, path);
    if (declarations.length === 0) {
      appendOnce(proposals, {
        flag: "first-of-a-kind",
        source: "history",
        fact: `no delivered change declared ${path}`,
        path,
      });
      continue;
    }
    for (const change of declarations) {
      for (const flag of change.flags) {
        appendOnce(proposals, {
          flag,
          source: "history",
          fact: `${path} was declared by delivered change ${change.changeRef}, which carried ${flag}`,
          path,
        });
      }
    }
  }
};

const coverageProposals = (
  input: FlagProposalInput,
  paths: readonly string[],
  proposals: FlagProposal[],
): void => {
  const touched = new Set(paths);
  for (const fact of input.coverage ?? []) {
    if (!touched.has(fact.path)) continue;
    if (fact.totalLines <= 0) continue;
    const ratio = fact.coveredLines / fact.totalLines;
    if (ratio >= input.map.thinCoverageBelow) continue;
    const percent = Math.round(ratio * 100);
    appendOnce(proposals, {
      flag: "thin-coverage",
      source: "coverage",
      fact: `${fact.path} coverage ${String(percent)}% (${String(fact.coveredLines)}/${String(fact.totalLines)} lines) is below the declared ${String(input.map.thinCoverageBelow)}`,
      path: fact.path,
    });
  }
};

/** Compute the proposal read over the map, the paths and the injected sources. */
export const proposeFlags = (input: FlagProposalInput): FlagProposalOutcome => {
  const paths = normalizedPaths(input.declaredPaths);
  const proposals: FlagProposal[] = [];
  for (const proposal of pathProposals(input, paths)) appendOnce(proposals, proposal);
  historyProposals(input.delivered ?? [], paths, proposals);
  coverageProposals(input, paths, proposals);
  const active = input.activeFlags;
  const escalationInputs =
    active === undefined
      ? []
      : proposals.filter(
          (proposal) => proposal.source === "path" && !active.includes(proposal.flag),
        );
  return { proposals, escalationInputs };
};

/**
 * Parse one lcov report into per-file line coverage. Records that carry no
 * `LF`/`LH` pair (a branch-only or function-only record) are skipped, and a
 * path outside the selected set is still reported: the caller filters.
 */
export const parseLcovCoverage = (text: string): readonly CoverageFileFact[] => {
  const facts: CoverageFileFact[] = [];
  let current: { path?: string; total?: number; covered?: number } = {};
  const flush = (): void => {
    if (
      current.path !== undefined &&
      current.total !== undefined &&
      current.covered !== undefined
    ) {
      facts.push({ path: current.path, coveredLines: current.covered, totalLines: current.total });
    }
    current = {};
  };
  for (const rawLine of text.split("\n")) {
    const line = rawLine.trim();
    if (line === "end_of_record") {
      flush();
      continue;
    }
    if (line.startsWith("SF:")) {
      current = { path: line.slice(3) };
      continue;
    }
    if (line.startsWith("LF:")) {
      const value = Number.parseInt(line.slice(3), 10);
      if (Number.isFinite(value)) current = { ...current, total: value };
      continue;
    }
    if (line.startsWith("LH:")) {
      const value = Number.parseInt(line.slice(3), 10);
      if (Number.isFinite(value)) current = { ...current, covered: value };
    }
  }
  flush();
  return facts;
};
