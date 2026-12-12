/**
 * The shard directory layout and the archive segment naming (GH-487 API-03,
 * TDR-0091 D-2/D-3).
 *
 * A change shard is `<root>/changes/<canonicalRef>/` composed of the delivered
 * store artifact names; the repository group store is `<root>` itself. Sealed
 * segments live in `<shard>/archive/<fromSeq>-<toSeq>.jsonl` with their
 * `<fromSeq>-<toSeq>.manifest.json` beside them. The active segment's base is
 * derived from the sealed segment names; the names are the authority.
 */
import type { StateRuntimeEdge } from "../edge.js";
import { STATE_SHARD_ARCHIVE_DIRECTORY } from "#contracts";

/** The `changes/` container under a repository root. */
export const changesDirectory = (root: string): string => `${root}/changes`;

/** One change shard's directory, keyed by the canonical ref. */
export const shardDirectory = (root: string, canonicalRef: string): string =>
  `${root}/changes/${canonicalRef}`;

/** The group store is the repository root itself. */
export const groupStoreDirectory = (root: string): string => root;

/** The archive directory inside one store (a shard or the group store). */
export const archiveDirectory = (storeDirectory: string): string =>
  `${storeDirectory}/${STATE_SHARD_ARCHIVE_DIRECTORY}`;

/** The active ledger path with the delivered artifact name. */
export const activeLedgerPath = (storeDirectory: string, workspaceId = "default"): string =>
  `${storeDirectory}/ledger.${encodeURIComponent(workspaceId)}.jsonl`;

/** The documents directory with the delivered artifact name. */
export const documentsDirectory = (storeDirectory: string, workspaceId = "default"): string =>
  `${storeDirectory}/documents.${encodeURIComponent(workspaceId)}`;

/** The byte size of the active ledger; 0 when it is absent. */
export const activeLedgerBytes = (edge: StateRuntimeEdge, path: string): number =>
  edge.exists(path) ? edge.byteSize(path) : 0;

/** One sealed segment: its path (from the archive directory) and sequence range. */
export type SealedSegment = {
  readonly path: string;
  readonly from: number;
  readonly to: number;
};

/** The segment file name for one sequence range. */
export const segmentFileName = (fromSeq: number, toSeq: number): string =>
  `${fromSeq}-${toSeq}.jsonl`;

/** The manifest file name beside one segment. */
export const manifestFileName = (fromSeq: number, toSeq: number): string =>
  `${fromSeq}-${toSeq}.manifest.json`;

const SEGMENT_NAME = /^([0-9]+)-([0-9]+)\.jsonl$/u;

/** Parse one archive directory entry; undefined when it is not a segment. */
export const parseSegmentName = (
  name: string,
): { readonly from: number; readonly to: number } | undefined => {
  const match = SEGMENT_NAME.exec(name);
  if (match === null) return undefined;
  const from = Number(match[1]);
  const to = Number(match[2]);
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to < from) return undefined;
  return { from, to };
};

/** Every sealed segment of one store, ordered by its `from` sequence. */
export const listSealedSegments = (
  edge: StateRuntimeEdge,
  storeDirectory: string,
): readonly SealedSegment[] => {
  const directory = archiveDirectory(storeDirectory);
  if (!edge.exists(directory)) return [];
  const segments: SealedSegment[] = [];
  for (const name of edge.listDirectory(directory)) {
    const parsed = parseSegmentName(name);
    if (parsed === undefined) continue;
    segments.push({ path: `${directory}/${name}`, from: parsed.from, to: parsed.to });
  }
  return segments.sort((left, right) => left.from - right.from);
};

/**
 * The active segment's sequence base: 1 when no segment is sealed, otherwise
 * the highest sealed `toSeq` plus one (TDR-0091 D-3). A cached base that
 * disagrees with the names is ignored because the names are the derivation.
 */
export const derivedSegmentBase = (segments: readonly SealedSegment[]): number => {
  const last = segments[segments.length - 1];
  return last === undefined ? 1 : last.to + 1;
};

/** The base a sealed segment verifies from: its own `from` sequence. */
export const segmentBaseOf = (segment: SealedSegment): number => segment.from;
