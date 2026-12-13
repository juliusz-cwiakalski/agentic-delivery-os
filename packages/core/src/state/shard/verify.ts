/**
 * One store directory's verification, active segment and sealed segments
 * together (GH-487 API-06, TDR-0092 D-5).
 *
 * Verifies every sealed segment in sequence order at the base its name derives,
 * checks segment-to-segment continuity, checks each manifest digest against the
 * segment bytes it sealed, then verifies the active segment at the derived
 * base. A gap, a reordered range, a renumbered sequence or a digest mismatch is
 * refused with the delivered identity and record position; nothing is repaired.
 */
import { STATE_SCHEMA_VERSION, type StateRecord, type StateShardVerifyEntry } from "#contracts";
import type { StateRuntimeEdge } from "../edge.js";
import { verifyLedger } from "../ledger.js";
import {
  activeLedgerPath,
  derivedSegmentBase,
  listSealedSegments,
  type SealedSegment,
} from "./layout.js";
import { isShardClosed, readSegmentManifest, segmentDigest } from "./retention.js";

export type ShardVerificationFailure = {
  readonly code: "state.store.torn" | "state.schema.mismatch";
  readonly path: string;
  readonly record: number;
  readonly detail: string;
};

export type ShardVerification =
  | {
      readonly ok: true;
      readonly entry: StateShardVerifyEntry;
      readonly records: readonly StateRecord[];
      /**
       * The active ledger's verified byte offset (GH-518 API-4): the bytes a
       * snapshot's freshness triple and a migration's engine are built over,
       * measured on the active segment only, never on the sealed archive.
       */
      readonly activeOffset: number;
      /** The active ledger's own text, as the verdict read it. */
      readonly activeText: string;
    }
  | { readonly ok: false; readonly failure: ShardVerificationFailure };

const verifySegmentText = (
  edge: StateRuntimeEdge,
  segment: SealedSegment,
  schemaVersion: string,
): ShardVerificationFailure | { readonly records: readonly StateRecord[] } => {
  const text = edge.readText(segment.path);
  const verification = verifyLedger(text, schemaVersion, segment.from);
  if (verification.status === "verified") {
    const manifest = readSegmentManifest(edge, segment);
    if (manifest !== undefined) {
      const digest = segmentDigest(edge, text);
      if (
        manifest.digestSha256 !== digest ||
        manifest.fromSeq !== segment.from ||
        manifest.toSeq !== segment.to ||
        manifest.records !== verification.records.length
      ) {
        return {
          code: "state.store.torn",
          path: segment.path,
          record: 1,
          detail: "the archive manifest digest disagrees with the segment bytes",
        };
      }
    }
    return { records: verification.records };
  }
  if (verification.status === "schema") {
    return {
      code: "state.schema.mismatch",
      path: segment.path,
      record: verification.position,
      detail: `the segment schema ${verification.version} is not ${schemaVersion}`,
    };
  }
  if (verification.status === "empty") return { records: [] };
  return {
    code: "state.store.torn",
    path: segment.path,
    record: verification.position,
    detail: `the sealed segment does not verify (${verification.status})`,
  };
};

/** The inputs one store-directory verification reads. */
export type ShardVerificationInput = {
  readonly edge: StateRuntimeEdge;
  readonly storeDirectory: string;
  readonly workspaceId: string;
  readonly shard: string;
  readonly schemaVersion?: string;
  readonly reportClosure?: boolean;
};

/** Verify one store directory (a shard or the group store). */
export const verifyStoreDirectory = (input: ShardVerificationInput): ShardVerification => {
  const { edge, storeDirectory, workspaceId, shard } = input;
  const schemaVersion = input.schemaVersion ?? STATE_SCHEMA_VERSION;
  const segments = listSealedSegments(edge, storeDirectory);
  const records: StateRecord[] = [];
  let expectedFrom = 1;
  for (const segment of segments) {
    if (segment.from !== expectedFrom) {
      return {
        ok: false,
        failure: {
          code: "state.store.torn",
          path: segment.path,
          record: expectedFrom,
          detail: `a sealed segment gap: expected a segment from ${expectedFrom}`,
        },
      };
    }
    const verified = verifySegmentText(edge, segment, schemaVersion);
    if ("code" in verified) {
      // The verdict's position is 1-based inside its own segment; the composed
      // truth's position is absolute, so a gap names its true record (GH-518
      // AC-05) instead of a segment-relative 1.
      return {
        ok: false,
        failure: { ...verified, record: segment.from + verified.record - 1 },
      };
    }
    records.push(...verified.records);
    expectedFrom = segment.to + 1;
  }
  const base = derivedSegmentBase(segments);
  const activePath = activeLedgerPath(storeDirectory, workspaceId);
  let activeText = "";
  let activeOffset = 0;
  if (edge.exists(activePath) && edge.byteSize(activePath) > 0) {
    activeText = edge.readText(activePath);
    const verification = verifyLedger(activeText, schemaVersion, base);
    // The active segment verifies at its own base, so its positions are 1-based
    // inside the segment; every reported position is composed-absolute.
    const absolute = (position: number): number => base + position - 1;
    if (verification.status === "schema") {
      return {
        ok: false,
        failure: {
          code: "state.schema.mismatch",
          path: activePath,
          record: absolute(verification.position),
          detail: `the active segment schema ${verification.version} is not ${schemaVersion}`,
        },
      };
    }
    if (verification.status === "torn") {
      return {
        ok: false,
        failure: {
          code: "state.store.torn",
          path: activePath,
          record: absolute(verification.position),
          detail: `the active segment does not verify (${verification.variant})`,
        },
      };
    }
    if (verification.status === "empty") {
      // A zero-byte active segment holds no record; the shard is sealed-only.
    } else if (verification.status === "verified") {
      const first = verification.records[0];
      if (first !== undefined && first.sequence !== base) {
        return {
          ok: false,
          failure: {
            code: "state.store.torn",
            path: activePath,
            record: base,
            detail: `the active segment starts at ${first.sequence}, not the derived base ${base}`,
          },
        };
      }
      records.push(...verification.records);
      activeOffset = edge.byteSize(activePath);
    }
  }
  const closed = input.reportClosure === true ? isShardClosed(records) : undefined;
  return {
    ok: true,
    records,
    activeOffset,
    activeText,
    entry: {
      shard,
      base,
      records: records.length,
      segments: segments.length,
      ...(closed === undefined ? {} : { closed }),
    },
  };
};

/**
 * The declared bounded stable observation (GH-518 DEC-01): five observations at
 * a 10 ms base plus 0-10 ms deterministic jitter.
 */
export const STABLE_OBSERVATION_ATTEMPTS = 5;
export const STABLE_OBSERVATION_BASE_MS = 10;
const STABLE_OBSERVATION_JITTER_MS = 10;

/** Deterministic 0-10 ms jitter for one observation attempt (no ambient RNG). */
export const stableObservationJitter = (attempt: number): number =>
  (attempt * 2_654_435_761) % (STABLE_OBSERVATION_JITTER_MS + 1);

/** One instant's view of a store directory: sealed segments and active bytes. */
export type StoreObservation = {
  readonly segments: readonly SealedSegment[];
  readonly segmentBytes: readonly number[];
  readonly activeBytes: number;
};

/** Observe the sealed segment list and the active ledger's byte size. */
export const observeStoreDirectory = (input: {
  readonly edge: StateRuntimeEdge;
  readonly storeDirectory: string;
  readonly workspaceId: string;
}): StoreObservation => {
  const segments = listSealedSegments(input.edge, input.storeDirectory);
  const activePath = activeLedgerPath(input.storeDirectory, input.workspaceId);
  return {
    segments,
    segmentBytes: segments.map((segment) => input.edge.byteSize(segment.path)),
    activeBytes: input.edge.exists(activePath) ? input.edge.byteSize(activePath) : 0,
  };
};

/** Whether two observations saw the same bytes (so a verdict cannot be stale). */
export const sameStoreObservation = (left: StoreObservation, right: StoreObservation): boolean =>
  left.activeBytes === right.activeBytes &&
  left.segments.length === right.segments.length &&
  left.segments.every((segment, index) => {
    const other = right.segments[index];
    return (
      other !== undefined &&
      segment.path === other.path &&
      segment.from === other.from &&
      segment.to === other.to &&
      left.segmentBytes[index] === right.segmentBytes[index]
    );
  });

/**
 * The one bounded stable observation every production verify path uses (GH-518
 * DEC-01, RFIND-11): observe, verify through `verifyStoreDirectory`, re-observe,
 * and retry a torn verdict while the observation moved or a live non-stale fence
 * is held. A torn verdict is reported only when two consecutive observations are
 * identical with no live fence, or at the declared attempt bound.
 *
 * An unreadable active ledger is a torn verdict at its first record; a failure
 * anywhere else is not swallowed (RFIND-18).
 */
export const verifyStoreDirectoryStable = (
  input: ShardVerificationInput,
  options: {
    readonly liveFence: () => boolean;
    readonly sleep: (milliseconds: number) => void;
  },
): ShardVerification => {
  const activePath = activeLedgerPath(input.storeDirectory, input.workspaceId);
  for (let attempt = 1; ; attempt += 1) {
    const before = observeStoreDirectory(input);
    let verified: ShardVerification;
    try {
      verified = verifyStoreDirectory(input);
    } catch (error) {
      let readable = true;
      try {
        if (input.edge.exists(activePath)) input.edge.readText(activePath);
      } catch {
        readable = false;
      }
      if (readable) throw error;
      return {
        ok: false,
        failure: {
          code: "state.store.torn",
          path: activePath,
          record: 1,
          detail: "the active ledger cannot be read",
        },
      };
    }
    if (verified.ok) return verified;
    if (verified.failure.code === "state.schema.mismatch") return verified;
    const after = observeStoreDirectory(input);
    if (sameStoreObservation(before, after) && !options.liveFence()) return verified;
    if (attempt >= STABLE_OBSERVATION_ATTEMPTS) return verified;
    options.sleep(STABLE_OBSERVATION_BASE_MS + stableObservationJitter(attempt));
  }
};
