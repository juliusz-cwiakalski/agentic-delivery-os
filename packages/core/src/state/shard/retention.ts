/**
 * Sealing a shard's active ledger into an immutable archive segment
 * (GH-487 API-08, TDR-0091 D-3/D-5).
 *
 * Under the shard's own fence: write the snapshot, rename the active ledger
 * into `archive/<fromSeq>-<toSeq>.jsonl` (a rename preserves every byte), write
 * its `delivery.state.archive.v1` manifest, and delete the disposable index so
 * the next read rebuilds from truth. The next append creates a new active
 * segment at base = toSeq + 1. A seal is only attempted on a verified active
 * segment, never mid-record.
 */
import {
  CLOSEOUT_OPERATION_NAMES,
  STATE_SCHEMA_VERSION,
  STATE_SHARD_ARCHIVE_FORMAT,
  type CloseoutApplyOutcome,
  type StateRecord,
  type StateShardArchiveManifest,
} from "#contracts";
import type { StateRuntimeEdge } from "../edge.js";
import { checksumOfPayload, parseRecordLine, verifyLedger } from "../ledger.js";
import {
  activeLedgerPath,
  archiveDirectory,
  derivedSegmentBase,
  listSealedSegments,
  manifestFileName,
  segmentFileName,
  type SealedSegment,
} from "./layout.js";

/** The six apply outcomes a closeout operation record admits. */
const TERMINAL_OUTCOMES: ReadonlySet<CloseoutApplyOutcome> = new Set([
  "applied",
  "satisfied",
  "skipped-gap",
  "skipped-noop",
  "failed",
  "refused",
]);

type CloseoutPayload = {
  readonly operation?: unknown;
  readonly operationId?: unknown;
  readonly outcome?: unknown;
};

const payloadOf = (record: StateRecord): CloseoutPayload =>
  typeof record.payload === "object" && record.payload !== null && !Array.isArray(record.payload)
    ? (record.payload as CloseoutPayload)
    : {};

/**
 * The closed test (GH-487 AC-21/AC-34): the folded closeout holds a terminal
 * outcome for all seven operation names, and the highest `closeout.operation`
 * sequence is greater than the highest `reopen` `phase.transition` sequence.
 */
export const isShardClosed = (records: readonly StateRecord[]): boolean => {
  const terminalByOperationId = new Map<string, CloseoutApplyOutcome>();
  let highestCloseout = 0;
  let highestReopen = 0;
  for (const record of records) {
    if (record.kind === "closeout.operation") {
      highestCloseout = Math.max(highestCloseout, record.sequence);
    } else if (record.kind === "phase.transition") {
      const payload = payloadOf(record) as { readonly operation?: unknown };
      if (payload.operation === "reopen") {
        highestReopen = Math.max(highestReopen, record.sequence);
      }
    }
  }
  if (highestCloseout <= highestReopen) return false;
  // The fold is first-terminal-wins per operation id, evaluated over the
  // records after the latest reopen: a reopen starts a new closeout cycle, so
  // the pre-reopen outcomes cannot satisfy the new cycle (TDR-0091 D-5).
  const applied = new Set<string>();
  for (const record of records) {
    if (record.kind !== "closeout.operation" || record.sequence <= highestReopen) continue;
    const payload = payloadOf(record);
    const operationId = typeof payload.operationId === "string" ? payload.operationId : undefined;
    const operation = typeof payload.operation === "string" ? payload.operation : undefined;
    const outcome = payload.outcome as CloseoutApplyOutcome | undefined;
    if (operationId === undefined || operation === undefined || outcome === undefined) continue;
    if (!TERMINAL_OUTCOMES.has(outcome)) continue;
    if (!terminalByOperationId.has(operationId)) {
      terminalByOperationId.set(operationId, outcome);
      applied.add(operation);
    }
  }
  return CLOSEOUT_OPERATION_NAMES.every((name) => applied.has(name));
};

/** The digest a manifest carries: SHA-256 when the edge offers it, else FNV-1a. */
export const segmentDigest = (edge: StateRuntimeEdge, text: string): string => {
  if (edge.digestSha256 !== undefined) return edge.digestSha256(text);
  let hash = 14695981039346656037n;
  for (const byte of new TextEncoder().encode(text)) {
    hash ^= BigInt(byte);
    hash = (hash * 1099511628211n) & 0xffffffffffffffffn;
  }
  return hash.toString(16).padStart(16, "0");
};

export type SealOutcome =
  | { readonly sealed: false }
  | {
      readonly sealed: true;
      readonly segment: SealedSegment;
      readonly manifest: StateShardArchiveManifest;
    }
  | { readonly sealed: false; readonly refused: string };

/**
 * Seal one store's active ledger. Returns `sealed: false` when there is nothing
 * to seal, and a refusal when the active segment does not verify.
 */
export const sealActiveSegment = (input: {
  readonly edge: StateRuntimeEdge;
  readonly storeDirectory: string;
  readonly workspaceId: string;
  readonly shard: string;
  readonly reason: "bound" | "closeout";
  readonly schemaVersion?: string;
  /**
   * The active segment's whole text when the caller already bounded-verified
   * it from its start (the append boundary's crossing case): the seal frames
   * the first and last lines and skips a second whole-segment checksum pass.
   */
  readonly verifiedText?: string;
}): SealOutcome => {
  const { edge, storeDirectory, workspaceId, shard, reason } = input;
  const schemaVersion = input.schemaVersion ?? STATE_SCHEMA_VERSION;
  const activePath = activeLedgerPath(storeDirectory, workspaceId);
  if (!edge.exists(activePath) || edge.byteSize(activePath) === 0) return { sealed: false };
  const segments = listSealedSegments(edge, storeDirectory);
  const base = derivedSegmentBase(segments);
  const text = input.verifiedText ?? edge.readText(activePath);
  const first = parseRecordLine(text.slice(0, -1).split("\n")[0] ?? "");
  const last = parseRecordLine(text.slice(0, -1).split("\n").at(-1) ?? "");
  if (first === undefined || last === undefined) {
    const verification = verifyLedger(text, schemaVersion, base);
    if (verification.status === "empty") return { sealed: false };
    return {
      sealed: false,
      refused: `the active segment does not verify (${verification.status})`,
    };
  }
  if (input.verifiedText === undefined) {
    const verification = verifyLedger(text, schemaVersion, base);
    if (verification.status === "empty") return { sealed: false };
    if (verification.status !== "verified") {
      return {
        sealed: false,
        refused: `the active segment does not verify (${verification.status})`,
      };
    }
  }
  const directory = archiveDirectory(storeDirectory);
  if (!edge.exists(directory)) edge.ensureDirectory(directory);
  const target = `${directory}/${segmentFileName(first.sequence, last.sequence)}`;
  const manifest: StateShardArchiveManifest = {
    schemaVersion: STATE_SHARD_ARCHIVE_FORMAT,
    shard,
    fromSeq: first.sequence,
    toSeq: last.sequence,
    records: text.endsWith("\n") ? text.slice(0, -1).split("\n").length : 1,
    bytes: edge.byteSize(activePath),
    digestSha256: segmentDigest(edge, text),
    firstChecksum: first.checksum,
    lastChecksum: last.checksum,
    sealedAt: new Date(edge.now()).toISOString(),
    reason,
  };
  edge.renameFile(activePath, target);
  edge.writeFile(
    `${directory}/${manifestFileName(first.sequence, last.sequence)}`,
    `${JSON.stringify(manifest, null, 2)}\n`,
  );
  edge.applyPermissions(target, "file");
  edge.applyPermissions(`${directory}/${manifestFileName(first.sequence, last.sequence)}`, "file");
  const indexPath = `${storeDirectory}/index.${encodeURIComponent(workspaceId)}.sqlite`;
  if (edge.exists(indexPath)) {
    try {
      edge.indexRemove(indexPath);
    } catch {
      // A disposable projection: the next read rebuilds it from truth.
    }
  }
  return {
    sealed: true,
    segment: { path: target, from: first.sequence, to: last.sequence },
    manifest,
  };
};

/** The manifest a segment's name implies, read from disk when present. */
export const readSegmentManifest = (
  edge: StateRuntimeEdge,
  segment: SealedSegment,
): StateShardArchiveManifest | undefined => {
  const path = segment.path.replace(/\.jsonl$/u, ".manifest.json");
  if (!edge.exists(path)) return undefined;
  try {
    const parsed = JSON.parse(edge.readText(path)) as StateShardArchiveManifest;
    return parsed.schemaVersion === STATE_SHARD_ARCHIVE_FORMAT ? parsed : undefined;
  } catch {
    return undefined;
  }
};

/** Recompute a record's checksum exactly as the delivered verifier does. */
export const checksumOf = (record: StateRecord): string => checksumOfPayload(record.payload);
