/**
 * `@delivery-os/core/state` — the driver-neutral store facade (GH-174 F-1..F-7).
 *
 * One public port over injected identity and an injected runtime edge. The
 * driver kind selects only the read/index strategy; no operation or result on
 * the port discriminates by kind. Runtime APIs live in `./driver/runtime-edge`.
 */
import {
  isCanonicalChangeRef,
  STATE_SCHEMA_VERSION,
  STATE_SHARD_LIVE_BOUND_BYTES,
  type StateAppendOutcome,
  type StateAppendRequest,
  type StateDocumentReplaceRequest,
  type StateDocumentReport,
  type StateDriverKind,
  type StateFailure,
  type StateFailureCode,
  type StateFenceAcquisition,
  type StateFenceHandle,
  type StateFenceRecoveryReport,
  type StateFenceReleaseReport,
  type StateFenceStatus,
  type StateIndexRebuildReport,
  type StateIntegrityOutcome,
  type StateJsonValue,
  type StateReadEvidence,
  type StateReadOutcome,
  type StateReadRequest,
  type StateRecord,
  type StateRepairOutcome,
  type StateResult,
  type StateSafeLocation,
  type StateSalvageOutcome,
  type StateSalvagePlan,
  type StateShardVerifyEntry,
  type StateShardVerifyOutcome,
  type StateStoreArtifact,
  type StateStoreArtifactReadRequest,
  type StateStoreArtifactRequest,
  type StateStoreIdentity,
  type StateStorePort,
} from "#contracts";
import {
  createJsonlStrategy,
  createSqliteStrategy,
  type StateIndexStrategy,
  type StateReadStrategy,
} from "./driver/strategy.js";
import type { StateIndexMetadata, StateIndexRow, StateRuntimeEdge } from "./edge.js";
import {
  analyzeTear,
  buildRecord,
  buildSalvageRecord,
  checksumOfPayload,
  type LedgerTearAnalysis,
  parseRecordLine,
  serializeRecord,
  type TornTailVariant,
  valuesFromRecords,
  verifyLedger,
} from "./ledger.js";
import { createShardedStateStore } from "./shard/composition.js";
import {
  activeLedgerPath,
  derivedSegmentBase,
  listSealedSegments,
  shardDirectory,
} from "./shard/layout.js";
import { isShardClosed, sealActiveSegment } from "./shard/retention.js";
import { verifyStoreDirectory, verifyStoreDirectoryStable } from "./shard/verify.js";
import { isStorageExhaustion } from "./storage-error.js";

export {
  canonicalChangeRefValue,
  isCanonicalChangeRef,
  STATE_ALL_SHARDS_KEY,
  STATE_CHANGE_SHARD_KINDS,
  STATE_DRIVER_KINDS,
  STATE_GROUP_DOCUMENTS,
  STATE_GROUP_SHARD_KEY,
  STATE_GROUP_SHARD_KINDS,
  STATE_LEVELS,
  STATE_ROUTED_KIND_COUNT,
  STATE_ROUTED_KINDS,
  STATE_SCHEMA_VERSION,
  STATE_SHARD_ARCHIVE_FORMAT,
  STATE_SHARD_LIVE_BOUND_BYTES,
  STATE_SPLIT_MARKER_FORMAT,
  type StateDriverKind,
  type StateShardArchiveManifest,
  type StateShardDivergence,
  type StateShardDualRunReport,
  type StateShardSplitMarker,
  type StateShardTarget,
  type StateShardVerifyEntry,
  type StateShardVerifyOutcome,
  type StateShardVerifySelector,
} from "#contracts";
export { createArtifactBoundary, type StateArtifactBoundary } from "./artifact-boundary.js";
export {
  type AuditAppendOutcome,
  appendAuditInvocation,
  assembleAuditInvocation,
  assembleAuditReservation,
  auditChainValue,
  createAuditBoundary,
  ensureAuditChainKey,
  readAuditChainKey,
  readAuditLedger,
  readAuditRecords,
  verifyAuditChain,
} from "./audit.js";
export {
  appendBlockerAnswer,
  appendBlockerQuestion,
  BLOCKER_ANSWER_RECORD_KEY_PREFIX,
  BLOCKER_QUESTION_RECORD_KEY_PREFIX,
  BLOCKERS_ARTIFACT_BOUNDARY,
  BLOCKERS_RECORD_KEY_PREFIX,
  type BlockerLedgerRead,
  type BlockerRecordAppendOutcome,
  blockerAnswerRecordKey,
  blockerQuestionRecordKey,
  readBlockerLedger,
} from "./blockers.js";
export {
  appendCloseoutOutcome,
  CLOSEOUT_OPERATION_RECORD_KEY_PREFIX,
  closeoutOperationRecordKey,
  foldCloseoutHistory,
  readCloseoutHistory,
} from "./closeout.js";
export {
  appendCommitTelemetry,
  commitTelemetryRecordKey,
  readCommitTelemetry,
} from "./commit-telemetry.js";
export {
  appendCoordinatorExhaustion,
  appendCoordinatorFence,
  appendCoordinatorIteration,
  appendCoordinatorPayload,
  appendCoordinatorRestart,
  appendCoordinatorStuck,
  appendCoordinatorWake,
  COORDINATOR_STATE_ERROR_IDENTITIES,
  type CoordinatorAppendOutcome,
  type CoordinatorRecordsRead,
  coordinatorExhaustionKey,
  coordinatorFenceKey,
  coordinatorIterationKey,
  coordinatorKeyFor,
  coordinatorRestartKey,
  coordinatorStuckKey,
  coordinatorWakeKey,
  foldCoordinatorDecision,
  foldCoordinatorStuck,
  foldCoordinatorWake,
  readCoordinatorRecords,
} from "./coordinator.js";
export { createNodeRetroSidecarIo, createNodeStateEdge } from "./driver/runtime-edge.js";
export {
  appendEconomicsRestartEvent,
  createEconomicsResumeStorePort,
  type EconomicsResumeStorePortOptions,
  economicsRecordKey,
  ensureEconomicsExhaustionRecord,
  readEconomicsRecords,
} from "./economics.js";
export type {
  StateEdgeFaultPoint,
  StateIndexMetadata,
  StateIndexRow,
  StatePathKind,
  StatePlatform,
  StateRuntimeEdge,
} from "./edge.js";
export {
  appendHarnessCaptureOutcome,
  appendHarnessTelemetry,
  harnessTelemetryCaptureKey,
  harnessTelemetryRecordKey,
  readHarnessCaptureOutcome,
  readHarnessCaptureOutcomes,
  readHarnessTelemetry,
} from "./harness-telemetry.js";
export {
  appendLoopSession,
  appendLoopStop,
  foldLoopSession,
  LOOP_RECORD_KINDS,
  type LoopAppendOutcome,
  type LoopRecordsRead,
  loopSessionKey,
  loopStopKey,
  readLoopRecords,
} from "./loop.js";
export {
  appendMergeGateVerification,
  appendMergeHeldLanding,
  appendMergeLandingDecision,
  appendMergeTransaction,
  appendMergeWaiver,
  MERGE_GATE_VERIFICATION_RECORD_KEY_PREFIX,
  MERGE_HELD_LANDING_RECORD_KEY_PREFIX,
  MERGE_LANDING_DECISION_RECORD_KEY_PREFIX,
  MERGE_TRANSACTION_RECORD_KEY_PREFIX,
  MERGE_WAIVER_RECORD_KEY_PREFIX,
  type MergeStateAppend,
  type MergeStateRead,
  type MergeStateReadReason,
  mergeGateVerificationRecordKey,
  mergeHeldLandingRecordKey,
  mergeLandingDecisionRecordKey,
  mergeTransactionRecordKey,
  mergeWaiverRecordKey,
  readAllMergeHeldLandings,
  readAllMergeLandingDecisions,
  readAllMergeWaivers,
  readMergeGateVerifications,
  readMergeHeldLandings,
  readMergeLandingDecisions,
  readMergeTransactions,
  readMergeWaivers,
} from "./merge.js";
export {
  type MetricsLedgerComposition,
  type MetricsLedgerEvidence,
  readMetricsLedger,
} from "./metrics-reads.js";
export {
  appendOwnerGateSlaDecision,
  OWNER_GATE_SLA_DECISION_RECORD_KEY_PREFIX,
  type OwnerGateSlaDecisionAppendOutcome,
  type OwnerGateSlaDecisionsRead,
  ownerGateSlaDecisionRecordKey,
  readOwnerGateSlaDecisions,
} from "./owner-gate-sla.js";
export {
  appendPhaseTransition,
  foldPhaseState,
  PHASE_TRANSITION_RECORD_KEY_PREFIX,
  type PhaseProjectionOutcome,
  type PhaseProjectionRebuildOutcome,
  type PhaseTransitionAppendOutcome,
  type PhaseTransitionRequest,
  type PhaseTransitionsRead,
  type PhaseTransitionsTolerantRead,
  phaseStateDocumentName,
  phaseTransitionRecordKey,
  type RegistryWorkflowTransition,
  readChangeTransitions,
  readChangeTransitionsTolerant,
  rebuildPhaseProjection,
  replacePhaseProjection,
  workflowTransitionsFromRegistry,
} from "./registry.js";
export {
  appendRetroRegistryRecord,
  type RetroRegistryRead,
  readRetroLevels,
  readRetroRegistry,
  readRetroRuns,
  readRetroTriggers,
  recordRetroRun,
  seedRetroRegistry,
} from "./retro-registry.js";
export { createRetroSidecar, type RetroSidecar } from "./retro-sidecar.js";
export { createShardedStateStore, type SingleStoreFactory } from "./shard/composition.js";
export {
  DOCUMENT_RECORD_KEY_PREFIX,
  type DocumentShardResolution,
  documentNameOfRecordKey,
  documentRecordKey,
  resolveDocumentFamily,
} from "./shard/documents.js";
export { compareShard, dualRunReport } from "./shard/dual-run.js";
export {
  activeLedgerPath,
  archiveDirectory,
  changesDirectory,
  derivedSegmentBase,
  documentsDirectory,
  groupStoreDirectory,
  listSealedSegments,
  manifestFileName,
  parseSegmentName,
  type SealedSegment,
  segmentFileName,
  shardDirectory,
} from "./shard/layout.js";
export { type RestoreOutcome, restoredBase, restoreShard } from "./shard/restore.js";
export { isShardClosed, sealActiveSegment, segmentDigest } from "./shard/retention.js";
export {
  isChangeShardKind,
  isGroupShardKind,
  routeReadKey,
  routeReadPrefix,
  routeRecord,
  type ShardReadTarget,
} from "./shard/routing.js";
export {
  type RollbackOutcome,
  rollbackSplit,
  type SplitOutcome,
  splitStateRoot,
} from "./shard/split.js";
export {
  observeStoreDirectory,
  sameStoreObservation,
  verifyStoreDirectory,
  verifyStoreDirectoryStable,
} from "./shard/verify.js";
export { readSpendLedger } from "./spend-reads.js";
export {
  appendTelemetryBaseline,
  appendTelemetryCaptureOutcome,
  appendTelemetryStep,
  captureTelemetryBaseline,
  readTelemetryBaselines,
  readTelemetryCaptureOutcomes,
  readTelemetryFamilies,
  readTelemetrySteps,
  readTelemetryStepsAtVersion,
  TELEMETRY_STORAGE_NEXT_VERSION,
  TELEMETRY_STORAGE_READ_VERSIONS,
  type TelemetryFamiliesRead,
  type TelemetrySessionTotalsRead,
  type TelemetryStepRecordAtVersion,
  type TelemetryStorageReadVersion,
  telemetryBaselineKey,
  telemetryCaptureKey,
  telemetryStepAtVersion,
  telemetryStepKey,
} from "./telemetry.js";

/**
 * One per-command timing observation (GH-486 AC-07, DEC-06).
 *
 * The store measures the fence wait, the fence hold and the appended-record
 * time and hands them to an injected sink. It is telemetry only: never a ledger
 * record, and the writer's failure never changes a command outcome.
 */
export type StateTelemetryEntry = {
  /** Milliseconds spent waiting for the fence (attempts through the sleeper). */
  readonly fenceWaitMs: number;
  /** Milliseconds the fence was held, from acquisition to release. */
  readonly fenceHoldMs: number;
  /** Milliseconds spent inside the landed append writes. */
  readonly appendMs: number;
  /** How many records landed through the append path. */
  readonly appendCount: number;
  /** How many bounded attempts the successful acquisition made. */
  readonly attempts: number;
};

/**
 * One state read observation (GH-594 DEC-03): the shard materialisation count
 * and whether each shard came from the per-process memo or a fresh read.
 *
 * Type-only: the injected sink is optional, absent by default, and never
 * changes evidence, on-disk artifacts or a command outcome.
 */
export type StateReadTelemetryEntry = {
  readonly materialisationCount: number;
  readonly shards: readonly {
    readonly shard: string;
    readonly source: "memo" | "read";
  }[];
};

/** Options for opening a store: the driver kind and the injected edge. */
export type StateStoreOptions = {
  readonly driver: StateDriverKind;
  readonly edge: StateRuntimeEdge;
  /** Injected staleness window for fences; never read from a wall clock. */
  readonly staleFenceMs?: number;
  /**
   * Run the whole-ledger verification once at construction (GH-486 AC-04,
   * PROOF-10). Absent by default: construction reads no record, and full
   * verification stays explicit (`checkIntegrity`, `state verify`). A torn or
   * schema-mismatched ledger then refuses at construction.
   */
  readonly verifyOnOpen?: boolean;
  /**
   * The resolved fence wait bound in milliseconds (GH-486 AC-06, GH-518 DEC-03).
   *
   * Absent uses the declared 8,000 ms default; a resolved value is clamped to
   * the 30,000 ms cap. `0` makes exactly one attempt (the `--no-wait` form); a
   * positive value bounds the total wait (the `--wait-ms <n>` form). Pacing is
   * 25 ms doubling to a 500 ms per-delay cap plus 0-10 ms jitter, with each
   * delay clipped to the remaining bound. The value arrives through the
   * entrypoint invocation fact, never an ambient read; the CLI always passes
   * the resolved bound, and an embedder that omits the option gets the default.
   */
  readonly fenceWaitMs?: number;
  /**
   * The injected host-local telemetry sink (GH-486 AC-07, DEC-06). The store
   * measures fence wait, fence hold and append durations and hands one entry
   * per append-bearing fence to the sink. Core stays I/O-free: the sink's write
   * is the composition's, and a throw is swallowed so an unwritable artifact
   * never changes a command's outcome.
   */
  readonly telemetry?: (entry: StateTelemetryEntry) => void;
  /**
   * The optional injected state read telemetry sink (GH-594 DEC-03). The store
   * emits one entry per read path call naming the shard materialisation count
   * and each shard's memo or read source. Absent by default: no file and no
   * write; a throw is swallowed so it never changes a read outcome.
   */
  readonly readTelemetry?: (entry: StateReadTelemetryEntry) => void;
};

const DEFAULT_STALE_FENCE_MS = 30_000;

/**
 * The declared default fence wait (GH-518 API-3, DEC-03): 8,000 ms, clamped by
 * the composition to the 30,000 ms cap, which equals the declared staleness
 * window. The bound is reported in the busy envelope; no wall clock is read in
 * core.
 */
export const STATE_DEFAULT_FENCE_WAIT_MS = 8_000;

/** The declared cap of the resolved fence wait (GH-518 API-3, DEC-03). */
export const STATE_FENCE_WAIT_CAP_MS = 30_000;

const DEFAULT_FENCE_ATTEMPTS = 40;
const DEFAULT_FENCE_WAIT_MS = STATE_DEFAULT_FENCE_WAIT_MS;
const FENCE_RETRY_BASE_MS = 25;
const FENCE_RETRY_JITTER_MS = 10;
/**
 * The per-delay ceiling of the bounded fence pacing (GH-518 DEC-03): the delay
 * doubles from 25 ms to this 500 ms cap, so a released fence is noticed within
 * the cap and the elapsed wait is clipped to the remaining bound.
 */
const FENCE_RETRY_CAP_MS = 500;

/**
 * Deterministic jitter for one attempt (GH-486 DEC-04): derived from the fence
 * token and the attempt ordinal so the core reads no ambient randomness and a
 * test can assert the delays vary without controlling a random source.
 */
const fenceJitter = (token: string, attempt: number): number => {
  let hash = 2_166_136_261;
  for (let index = 0; index < token.length; index += 1) {
    hash = (hash ^ token.charCodeAt(index)) >>> 0;
    hash = (hash * 16_777_619) >>> 0;
  }
  hash = (hash ^ (attempt * 2_654_435_761)) >>> 0;
  return hash % (FENCE_RETRY_JITTER_MS + 1);
};

/**
 * The declared ceiling for the bytes one append reads back (AC-01, DEC-02):
 * 256 KiB. The append reads a suffix of the ledger, never the whole body.
 */
const APPEND_READ_CAP_BYTES = 256 * 1024;

/**
 * The tail window an append reads. It sits a small reserve below the declared
 * cap so the in-flight fence/header reads that accompany the append still keep
 * the whole operation within the 256 KiB ceiling; the window itself is constant
 * and independent of ledger size.
 */
const APPEND_TAIL_WINDOW_BYTES = APPEND_READ_CAP_BYTES - 4 * 1024;

/**
 * The bounded tail an indexed read re-verifies on top of the size-fresh check
 * (GH-486 DEC-01/DEC-03): a fresh index still confirms the ledger's last frame
 * checksums and links to its predecessor, and that the tail's last sequence
 * matches the index's recorded record count. This is a constant window, never
 * the whole ledger; a same-size mid-file tamper stays explicit verify's concern.
 */
const INDEX_TAIL_PROBE_BYTES = APPEND_TAIL_WINDOW_BYTES;

/**
 * The declared constant window for a recent-record read (GH-543 RFIND-17): a
 * bounded tail scan used by commit-effect closures so they never read the whole
 * ledger body. The extent is independent of ledger history, matching the
 * append tail cap.
 */
const RECENT_READ_DEFAULT_MAX_BYTES = 256 * 1024;

/** Parse one projected row payload; undefined when the row is malformed. */
const payloadOfRow = (row: StateIndexRow): StateJsonValue | undefined => {
  try {
    return JSON.parse(row.payload) as StateJsonValue;
  } catch {
    return undefined;
  }
};

/** Latest-value projection of derived rows (a later sequence wins per key). */
const valuesFromRows = (
  rows: readonly StateIndexRow[],
): Record<string, StateJsonValue> | undefined => {
  const values: Record<string, StateJsonValue> = {};
  for (const row of rows) {
    const payload = payloadOfRow(row);
    if (payload === undefined) return undefined;
    values[row.key] = payload;
  }
  return values;
};

/** Reconstruct ledger records from derived rows; undefined on a malformed row. */
const recordsFromRows = (
  rows: readonly StateIndexRow[],
  schemaVersion: string,
): readonly StateRecord[] | undefined => {
  const records: StateRecord[] = [];
  for (const row of rows) {
    const payload = payloadOfRow(row);
    if (payload === undefined) return undefined;
    records.push({
      schemaVersion,
      kind: row.kind,
      key: row.key,
      sequence: row.sequence,
      checksum: row.checksum,
      payload,
    });
  }
  return records;
};

/** Pick the requested keys from a values map, preserving request order. */
const pickValues = (
  values: Readonly<Record<string, StateJsonValue>>,
  keys: readonly string[],
): Record<string, StateJsonValue> => {
  const picked: Record<string, StateJsonValue> = {};
  for (const key of keys) {
    const value = values[key];
    if (value !== undefined) picked[key] = value;
  }
  return picked;
};

const filterByPrefix = (
  records: readonly StateRecord[],
  prefix: string | undefined,
): readonly StateRecord[] =>
  prefix === undefined ? records : records.filter((record) => record.key.startsWith(prefix));

const ok = <T>(value: T): StateResult<T> => ({ ok: true, value });

const fail = (code: StateFailureCode, location: StateSafeLocation): StateResult<never> => ({
  ok: false,
  error: { kind: "state", code, consequence: "not_landed", location },
});

const torn = (path: string, record: number): StateResult<never> =>
  fail("state.store.torn", { path, record });

/** A failed write is exhaustion (fail-closed full disk) or a generic write error. */
const writeFailure = (error: unknown, path: string, record?: number): StateResult<never> => {
  const location: StateSafeLocation = record === undefined ? { path } : { path, record };
  return isStorageExhaustion(error)
    ? fail("state.storage.exhausted", location)
    : fail("state.write.failed", location);
};

/**
 * The verdict of a bounded-tail verification (GH-486 DEC-02): the tail carries
 * only the facts an append needs. The last frame must frame, checksum and link
 * to its immediately preceding sequence; earlier corruption is explicit verify's
 * concern. `position` is the 1-based absolute record position of the last frame.
 */
type TailVerification =
  | { readonly status: "empty" }
  | { readonly status: "verified"; readonly lastSequence: number }
  | { readonly status: "torn"; readonly variant: TornTailVariant; readonly position: number }
  | { readonly status: "schema"; readonly position: number; readonly version: string };

/** The last parseable frame's recorded sequence in a run of complete lines. */
const lastParsedSequence = (lines: readonly string[]): number => {
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const record = parseRecordLine(lines[index] as string);
    if (record !== undefined) return record.sequence;
  }
  return 0;
};

/** The number of LF terminators in a byte slice read from the ledger's end. */
const newlineCount = (text: string): number => {
  let count = 0;
  for (let index = 0; index < text.length; index += 1) {
    if (text.charCodeAt(index) === 10) count += 1;
  }
  return count;
};

/**
 * The minimum newline count that leaves the last frame and its immediate
 * predecessor complete after a possible leading partial line is discarded.
 * A complete read needs three LF terminators (partial line, predecessor, last
 * frame); a truncated read needs two (partial line, last complete frame).
 */
const requiredTailNewlines = (endsWithNewline: boolean): number => (endsWithNewline ? 3 : 2);

/**
 * Read the ledger's tail with an extent bounded by what the verifier needs
 * (GH-486 AC-01, DEC-02): start at the declared window and grow only while the
 * slice cannot frame the last record and its link. The extent therefore grows
 * at most with the size of the last frame(s) at the tail, never with ledger
 * history: the first window already proves the tail for any ledger whose recent
 * records are smaller than it.
 */
const readVerifiableTail = (
  readEdge: StateRuntimeEdge,
  path: string,
  initialWindow: number,
): { readonly text: string; readonly atStart: boolean } => {
  const size = readEdge.byteSize(path);
  if (size === 0) return { text: "", atStart: true };
  let window = Math.min(initialWindow, size);
  let text = readEdge.readTail(path, window);
  let atStart = window >= size;
  const satisfied = (): boolean => {
    if (atStart) return true;
    return newlineCount(text) >= requiredTailNewlines(text.endsWith("\n"));
  };
  while (!satisfied()) {
    window = Math.min(window * 2, size);
    text = readEdge.readTail(path, window);
    atStart = window >= size;
  }
  return { text, atStart };
};

/**
 * Verify the bounded tail of the ledger (GH-486 AC-01, DEC-02).
 *
 * The window may begin mid-frame, so the leading partial line is discarded when
 * the slice does not reach the file's start; the last complete line is the frame
 * the next sequence derives from and the one before it carries the link target.
 * A missing terminal newline refuses as a truncated tail; a bad checksum or a
 * broken sequence link refuses as torn, with the absolute record position.
 */
const verifyLedgerTail = (
  tail: string,
  schemaVersion: string,
  atStart: boolean,
  base = 1,
): TailVerification => {
  if (tail.length === 0) return { status: "empty" };
  if (!tail.endsWith("\n")) {
    const lastNewline = tail.lastIndexOf("\n");
    const complete = lastNewline < 0 ? "" : tail.slice(0, lastNewline + 1);
    const segments = complete.length === 0 ? [] : complete.slice(0, -1).split("\n");
    const lines = atStart ? segments : segments.slice(1);
    return { status: "torn", variant: "truncated-tail", position: lastParsedSequence(lines) + 1 };
  }
  const segments = tail.slice(0, -1).split("\n");
  const lines = atStart ? segments : segments.slice(1);
  const lastLine = lines[lines.length - 1];
  const last = lastLine === undefined ? undefined : parseRecordLine(lastLine);
  if (last === undefined) {
    return {
      status: "torn",
      variant: "framing",
      position: lastParsedSequence(lines.slice(0, -1)) + 1,
    };
  }
  // The immediately preceding complete frame carries the link target. Its
  // absence is only valid for the first recorded frame (sequence 1).
  const previousLine = lines.length >= 2 ? lines[lines.length - 2] : undefined;
  const previous = previousLine === undefined ? undefined : parseRecordLine(previousLine);
  const position = previous === undefined ? last.sequence : previous.sequence + 1;
  if (last.schemaVersion !== schemaVersion) {
    return { status: "schema", position, version: last.schemaVersion };
  }
  if (last.checksum !== checksumOfPayload(last.payload)) {
    return { status: "torn", variant: "checksum", position };
  }
  if (previous !== undefined) {
    if (last.sequence !== previous.sequence + 1) {
      return { status: "torn", variant: "sequence-gap", position };
    }
  } else if (last.sequence !== base) {
    return { status: "torn", variant: "sequence-gap", position: last.sequence };
  }
  return { status: "verified", lastSequence: last.sequence };
};

const encodeSegment = (value: string): string => encodeURIComponent(value);

const strategyFor = (driver: StateDriverKind): StateReadStrategy =>
  driver === "sqlite" ? createSqliteStrategy() : createJsonlStrategy();

const isSafeDocumentName = (name: string): boolean =>
  /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name) && name !== "." && name !== "..";

const isLockContent = (
  value: unknown,
): value is { namespace?: unknown; token?: unknown; acquiredAtMs?: unknown } =>
  typeof value === "object" && value !== null;

/**
 * Create a store over an injected identity. Construction performs the open checks
 * (level, schema version, existing permissions) and no write; an open failure is
 * reported by every operation of the returned port.
 */
export const createSingleStateStore = (
  identity: StateStoreIdentity,
  options: StateStoreOptions,
): StateStorePort => {
  const edge = options.edge;
  const strategy = strategyFor(options.driver);
  const staleFenceMs = options.staleFenceMs ?? DEFAULT_STALE_FENCE_MS;
  const workspace = encodeSegment(identity.workspaceId);
  const stateDirectory = identity.stateDirectory;
  const ledgerPath = `${stateDirectory}/ledger.${workspace}.jsonl`;
  const headerPath = `${stateDirectory}/header.${workspace}.json`;
  const indexPath = `${stateDirectory}/index.${workspace}.sqlite`;
  const fencePath = `${stateDirectory}/fence.${workspace}.lock`;
  // The recovery mutex (GH-472 AC-01/AC-08): one writer at a time may observe,
  // re-read and remove a stale fence, so no second recoverer can interleave
  // between another's re-read and its removal. Its name carries no `/fence.`
  // segment, so the fence artifacts stay exactly the one lock file.
  const fenceRecoveryPath = `${stateDirectory}/fence-recovery.${workspace}.lock`;
  const documentsDirectory = `${stateDirectory}/documents.${workspace}`;
  // Quarantine artifacts live outside the documents and index namespaces and
  // are never served as content (GH-222 DM-2).
  const quarantineDirectory = `${stateDirectory}/quarantine.${workspace}`;

  const activeHandles = new Set<StateFenceHandle>();
  const cleanedTemporaries: string[] = [];

  // Per-command telemetry (GH-486 AC-07, DEC-06): accumulated on the store,
  // emitted once at the first append-bearing fence release. A refused or
  // read-only command emits nothing.
  const telemetrySink = options.telemetry;
  let telemetryWaitMs = 0;
  let telemetryHoldStartMs: number | undefined;
  let telemetryAppendMs = 0;
  let telemetryAppendCount = 0;
  let telemetryAttempts = 0;
  let telemetryEmitted = false;

  const emitTelemetry = (): void => {
    if (telemetrySink === undefined || telemetryEmitted || telemetryAppendCount === 0) return;
    telemetryEmitted = true;
    const holdMs =
      telemetryHoldStartMs === undefined ? 0 : Math.max(0, edge.now() - telemetryHoldStartMs);
    try {
      telemetrySink({
        fenceWaitMs: telemetryWaitMs,
        fenceHoldMs: holdMs,
        appendMs: telemetryAppendMs,
        appendCount: telemetryAppendCount,
        attempts: telemetryAttempts,
      });
    } catch {
      // Best effort: telemetry never changes a command's exit code or payload.
    }
  };

  const openFailure = (): StateFailure | undefined => {
    if (identity.level !== "local") {
      return {
        kind: "state",
        code: "state.level.unsupported",
        consequence: "not_landed",
        location: { path: stateDirectory },
      };
    }
    if (identity.schemaVersion !== STATE_SCHEMA_VERSION) {
      return {
        kind: "state",
        code: "state.schema.mismatch",
        consequence: "not_landed",
        location: { path: stateDirectory },
      };
    }
    if (!edge.exists(stateDirectory)) return undefined;
    const directoryOk = edge.verifyPermissions(stateDirectory, "directory");
    if (!directoryOk) {
      return {
        kind: "state",
        code: "state.permission.denied",
        consequence: "not_landed",
        location: { path: stateDirectory },
      };
    }
    for (const path of [ledgerPath, headerPath, fencePath, indexPath]) {
      if (edge.exists(path) && !edge.verifyPermissions(path, "file")) {
        return {
          kind: "state",
          code: "state.permission.denied",
          consequence: "not_landed",
          location: { path },
        };
      }
    }
    for (const directory of [documentsDirectory]) {
      if (!edge.exists(directory)) continue;
      if (!edge.verifyPermissions(directory, "directory")) {
        return {
          kind: "state",
          code: "state.permission.denied",
          consequence: "not_landed",
          location: { path: directory },
        };
      }
      for (const name of edge.listDirectory(directory)) {
        const path = `${directory}/${name}`;
        if (name.endsWith(".tmp")) {
          edge.removeFile(path);
          cleanedTemporaries.push(path);
          continue;
        }
        if (!edge.verifyPermissions(path, "file")) {
          return {
            kind: "state",
            code: "state.permission.denied",
            consequence: "not_landed",
            location: { path },
          };
        }
      }
    }
    if (edge.exists(`${indexPath}.tmp`)) {
      edge.removeFile(`${indexPath}.tmp`);
      cleanedTemporaries.push(`${indexPath}.tmp`);
    }
    if (edge.exists(quarantineDirectory)) {
      if (!edge.verifyPermissions(quarantineDirectory, "directory")) {
        return {
          kind: "state",
          code: "state.permission.denied",
          consequence: "not_landed",
          location: { path: quarantineDirectory },
        };
      }
      for (const name of edge.listDirectory(quarantineDirectory)) {
        const path = `${quarantineDirectory}/${name}`;
        if (!edge.verifyPermissions(path, "file")) {
          return {
            kind: "state",
            code: "state.permission.denied",
            consequence: "not_landed",
            location: { path },
          };
        }
      }
    }
    return undefined;
  };

  let failure = openFailure();

  const baseEvidence = (records: readonly StateRecord[]): StateReadEvidence => ({
    storePath: ledgerPath,
    verification: strategy.verification,
    verifiedEmpty: records.length === 0,
    recordCount: records.length,
    ...(cleanedTemporaries.length > 0 ? { cleanedTemporaries: [...cleanedTemporaries] } : {}),
  });

  const readHeader = (): StateResult<undefined> => {
    if (!edge.exists(headerPath)) return ok(undefined);
    let parsed: unknown;
    try {
      parsed = JSON.parse(edge.readText(headerPath));
    } catch {
      return torn(headerPath, 0);
    }
    const version =
      typeof parsed === "object" && parsed !== null
        ? (parsed as { schemaVersion?: unknown }).schemaVersion
        : undefined;
    if (version !== identity.schemaVersion) {
      return fail("state.schema.mismatch", { path: headerPath, record: 0 });
    }
    return ok(undefined);
  };

  /**
   * The observed fence. `stale` is the delivered refusal predicate: an
   * unreadable fence is treated as held and stale. `recorded` says the
   * staleness comes from a parsed fence's recorded acquisition beyond
   * `staleFenceMs`; a fence caught mid-creation (created exclusively and written
   * just after) is unreadable and therefore never removed by an acquiring
   * writer, so a live fence is never stolen (GH-472 AC-01, AC-08).
   */
  const lockState = (): { held: boolean; stale: boolean; recorded: boolean; token?: string } => {
    if (!edge.exists(fencePath)) return { held: false, stale: false, recorded: false };
    let parsed: unknown;
    try {
      parsed = JSON.parse(edge.readText(fencePath));
    } catch {
      return { held: true, stale: true, recorded: false };
    }
    if (!isLockContent(parsed)) return { held: true, stale: true, recorded: false };
    const token = typeof parsed.token === "string" ? parsed.token : undefined;
    const acquiredAtMs = Number(parsed.acquiredAtMs);
    const recorded = Number.isFinite(acquiredAtMs);
    const age = edge.now() - acquiredAtMs;
    const stale = !recorded || age > staleFenceMs;
    return { held: true, stale, recorded, ...(token !== undefined ? { token } : {}) };
  };

  const verifiedState = (): StateResult<{
    readonly records: readonly StateRecord[];
    readonly evidence: StateReadEvidence;
  }> => {
    const header = readHeader();
    if (!header.ok) return header;
    if (!edge.exists(ledgerPath)) {
      return ok({ records: [], evidence: baseEvidence([]) });
    }
    let text: string;
    try {
      text = edge.readText(ledgerPath);
    } catch {
      return torn(ledgerPath, 1);
    }
    const verification = verifyLedger(text, identity.schemaVersion);
    if (verification.status === "empty") {
      return ok({ records: [], evidence: baseEvidence([]) });
    }
    if (verification.status === "schema") {
      return fail("state.schema.mismatch", { path: ledgerPath, record: verification.position });
    }
    if (verification.status === "torn") {
      return torn(ledgerPath, verification.position);
    }
    return ok({ records: verification.records, evidence: baseEvidence(verification.records) });
  };

  /** A live (non-stale) writer fence: the signal that bytes are landing. */
  const liveFenceHeld = (): boolean => {
    const lock = lockState();
    return lock.held && !lock.stale;
  };

  /**
   * Verify every segment a shard holds: the sealed archive in sequence order at
   * each segment's derived base, then the active segment at the base its sealed
   * names derive (GH-487 API-08, TDR-0092 D-3). With no sealed segment this is
   * exactly the delivered whole-ledger verification.
   *
   * The composition itself is `verifyStoreDirectory`'s, the one owner (GH-518
   * DEC-05). This read takes no fence and wraps that verification in one bounded
   * stable observation (DEC-01): a torn verdict is reported only when two
   * consecutive observations are identical and no live fence is held; otherwise
   * the read re-observes up to the declared bound, so a partial in-flight frame
   * is never served or reported as a tear.
   */
  const verifiedAllState = (): StateResult<{
    readonly records: readonly StateRecord[];
    readonly evidence: StateReadEvidence;
  }> => {
    const header = readHeader();
    if (!header.ok) return header;
    const verified = verifyStoreDirectoryStable(
      {
        edge,
        storeDirectory: stateDirectory,
        workspaceId: identity.workspaceId,
        shard: "group",
      },
      { liveFence: liveFenceHeld, sleep: (milliseconds) => edge.sleep(milliseconds) },
    );
    if (verified.ok) {
      return ok({
        records: verified.records,
        evidence: baseEvidence(verified.records),
      });
    }
    if (verified.failure.code === "state.schema.mismatch") {
      return fail("state.schema.mismatch", {
        path: verified.failure.path,
        record: verified.failure.record,
      });
    }
    return torn(verified.failure.path, verified.failure.record);
  };

  // The optional open-time verify (GH-486 AC-04, PROOF-10): a torn or
  // schema-mismatched ledger refuses at construction, never on the first read.
  // Absent, construction reads no record.
  if (failure === undefined && options.verifyOnOpen === true) {
    const opened = verifiedAllState();
    if (!opened.ok) failure = opened.error;
  }

  /** Evidence for a read served from a size-fresh index (no whole-ledger verify). */
  const freshEvidence = (metadata: StateIndexMetadata): StateReadEvidence => ({
    storePath: ledgerPath,
    verification: ["index"],
    verifiedEmpty: metadata.recordCount === 0,
    recordCount: metadata.recordCount,
    ...(cleanedTemporaries.length > 0 ? { cleanedTemporaries: [...cleanedTemporaries] } : {}),
  });

  /**
   * The freshness verdict (GH-486 DEC-03): fresh when the index records the
   * current ledger byte size and header schema and the bounded tail still ends
   * where the index says it does; otherwise a rebuild is required.
   */
  type IndexResolution =
    | { readonly status: "empty" }
    | { readonly status: "fresh"; readonly metadata: StateIndexMetadata }
    | { readonly status: "rebuild"; readonly reason: StateIndexRebuildReport["reason"] }
    | { readonly status: "failure"; readonly error: StateFailure };

  const resolveIndexed = (): IndexResolution => {
    const header = readHeader();
    if (!header.ok) return { status: "failure", error: header.error };
    // A sealed segment moves the active base; the disposable index does not
    // model segments, so a shard with an archive rebuilds from truth.
    if (listSealedSegments(edge, stateDirectory).length > 0) {
      return { status: "rebuild", reason: "divergent" };
    }
    if (!edge.exists(ledgerPath)) {
      // An absent ledger is an empty store: no index is created by a read.
      return { status: "empty" };
    }
    const ledgerBytes = edge.byteSize(ledgerPath);
    const metadata = edge.indexMetadataRead(indexPath);
    if (metadata === undefined) {
      return { status: "rebuild", reason: edge.exists(indexPath) ? "corrupt" : "missing" };
    }
    if (metadata.ledgerBytes !== ledgerBytes || metadata.schemaVersion !== identity.schemaVersion) {
      return { status: "rebuild", reason: "divergent" };
    }
    const { text: tail, atStart } = readVerifiableTail(edge, ledgerPath, INDEX_TAIL_PROBE_BYTES);
    const verification = verifyLedgerTail(tail, identity.schemaVersion, atStart);
    if (verification.status === "schema") {
      return {
        status: "failure",
        error: {
          kind: "state",
          code: "state.schema.mismatch",
          consequence: "not_landed",
          location: { path: ledgerPath, record: verification.position },
        },
      };
    }
    if (verification.status === "torn") {
      return {
        status: "failure",
        error: {
          kind: "state",
          code: "state.store.torn",
          consequence: "not_landed",
          location: { path: ledgerPath, record: verification.position },
        },
      };
    }
    if (verification.status === "empty") {
      return metadata.recordCount === 0
        ? { status: "fresh", metadata }
        : { status: "rebuild", reason: "divergent" };
    }
    return verification.lastSequence === metadata.recordCount
      ? { status: "fresh", metadata }
      : { status: "rebuild", reason: "divergent" };
  };

  /** Rebuild the index once from a verified ledger read and report it (DEC-03). */
  const rebuildIndex = (
    strategy: StateIndexStrategy,
    reason: StateIndexRebuildReport["reason"],
  ): StateResult<{
    readonly records: readonly StateRecord[];
    readonly evidence: StateReadEvidence;
  }> => {
    const verified = verifiedAllState();
    if (!verified.ok) return verified;
    const metadata: StateIndexMetadata = {
      ledgerBytes: edge.exists(ledgerPath) ? edge.byteSize(ledgerPath) : 0,
      schemaVersion: identity.schemaVersion,
      recordCount: verified.value.records.length,
    };
    try {
      strategy.rebuild(indexPath, verified.value.records, metadata, edge);
    } catch {
      // A failed rebuild never serves a stale read (AC-F3-1).
      return {
        ok: false,
        error: {
          kind: "state",
          code: "state.write.failed",
          consequence: "not_landed",
          location: { path: indexPath },
        },
      };
    }
    return ok({
      records: verified.value.records,
      evidence: {
        ...verified.value.evidence,
        rebuild: { reason, records: metadata.recordCount, path: indexPath },
      },
    });
  };

  /** Serve a `read` from fully verified records (rebuild and scan paths). */
  const serveReadFromRecords = (
    records: readonly StateRecord[],
    requiredKeys: readonly string[],
    evidence: StateReadEvidence,
  ): StateResult<StateReadOutcome> => {
    const values = valuesFromRecords(records);
    const missing = requiredKeys.filter((key) => !Object.hasOwn(values, key));
    if (missing.length > 0) {
      return fail("state.keys.missing", {
        path: ledgerPath,
        record: records.length,
        missingKeys: missing,
      });
    }
    return ok({ values: pickValues(values, requiredKeys), evidence });
  };

  /** Serve `read` from a size-fresh index in O(result), rebuilding only when needed. */
  const indexedRead = (
    strategy: StateIndexStrategy,
    request: StateReadRequest,
  ): StateResult<StateReadOutcome> => {
    const resolution = resolveIndexed();
    if (resolution.status === "failure") return { ok: false, error: resolution.error };
    if (resolution.status === "empty") {
      return serveReadFromRecords([], request.requiredKeys, baseEvidence([]));
    }
    if (resolution.status === "fresh") {
      if (request.requiredKeys.length === 0) {
        return ok({ values: {}, evidence: freshEvidence(resolution.metadata) });
      }
      const rows = strategy.readKeys(indexPath, request.requiredKeys, edge);
      const values = rows === undefined ? undefined : valuesFromRows(rows);
      if (values === undefined) {
        const rebuilt = rebuildIndex(strategy, "corrupt");
        if (!rebuilt.ok) return rebuilt;
        return serveReadFromRecords(
          rebuilt.value.records,
          request.requiredKeys,
          rebuilt.value.evidence,
        );
      }
      const missing = request.requiredKeys.filter((key) => !Object.hasOwn(values, key));
      if (missing.length > 0) {
        return fail("state.keys.missing", {
          path: ledgerPath,
          record: resolution.metadata.recordCount,
          missingKeys: missing,
        });
      }
      return ok({
        values: pickValues(values, request.requiredKeys),
        evidence: freshEvidence(resolution.metadata),
      });
    }
    const rebuilt = rebuildIndex(strategy, resolution.reason);
    if (!rebuilt.ok) return rebuilt;
    return serveReadFromRecords(
      rebuilt.value.records,
      request.requiredKeys,
      rebuilt.value.evidence,
    );
  };

  /** Serve `readRecords(prefix)` from a size-fresh index, scoped to the key family. */
  const indexedReadRecords = (
    strategy: StateIndexStrategy,
    prefix: string | undefined,
  ): StateResult<{
    readonly records: readonly StateRecord[];
    readonly evidence: StateReadEvidence;
  }> => {
    const resolution = resolveIndexed();
    if (resolution.status === "failure") return { ok: false, error: resolution.error };
    if (resolution.status === "empty") {
      return ok({ records: [], evidence: baseEvidence([]) });
    }
    if (resolution.status === "fresh") {
      const rows = strategy.readRows(indexPath, prefix, edge);
      const records =
        rows === undefined ? undefined : recordsFromRows(rows, identity.schemaVersion);
      if (records === undefined) {
        const rebuilt = rebuildIndex(strategy, "corrupt");
        if (!rebuilt.ok) return rebuilt;
        return ok({
          records: filterByPrefix(rebuilt.value.records, prefix),
          evidence: rebuilt.value.evidence,
        });
      }
      return ok({
        records: filterByPrefix(records, prefix),
        evidence: freshEvidence(resolution.metadata),
      });
    }
    const rebuilt = rebuildIndex(strategy, resolution.reason);
    if (!rebuilt.ok) return rebuilt;
    return ok({
      records: filterByPrefix(rebuilt.value.records, prefix),
      evidence: rebuilt.value.evidence,
    });
  };

  const ensureRoot = (): void => {
    if (!edge.exists(stateDirectory)) edge.ensureDirectory(stateDirectory);
    if (!edge.exists(headerPath)) {
      edge.writeFile(headerPath, `${JSON.stringify({ schemaVersion: identity.schemaVersion })}\n`);
    }
  };

  const requireFence = (handle: StateFenceHandle): StateResult<undefined> => {
    if (!activeHandles.has(handle)) return fail("state.lock.busy", { path: fencePath });
    const lock = lockState();
    if (!lock.held || lock.token !== handle.token) {
      return fail("state.lock.busy", { path: fencePath });
    }
    return ok(undefined);
  };

  const appendRecord = (
    handle: StateFenceHandle,
    kind: string,
    key: string,
    payload: StateJsonValue,
  ): StateResult<StateRecord> => {
    const fence = requireFence(handle);
    if (!fence.ok) return fence;
    const header = readHeader();
    if (!header.ok) return header;
    // GH-486 AC-01/DEC-02: derive the next sequence from a bounded tail, never
    // the whole ledger. GH-487: the base is derived from the sealed segment
    // names, so a post-seal active segment starts at base, not 1.
    const sealed = listSealedSegments(edge, stateDirectory);
    const base = derivedSegmentBase(sealed);
    const { text: tail, atStart } = edge.exists(ledgerPath)
      ? readVerifiableTail(edge, ledgerPath, APPEND_TAIL_WINDOW_BYTES)
      : { text: "", atStart: true };
    const verification = verifyLedgerTail(tail, identity.schemaVersion, atStart, base);
    if (verification.status === "schema") {
      return fail("state.schema.mismatch", { path: ledgerPath, record: verification.position });
    }
    if (verification.status === "torn") {
      return torn(ledgerPath, verification.position);
    }
    let sequence = verification.status === "empty" ? base : verification.lastSequence + 1;
    let record = buildRecord(kind, key, sequence, payload, identity.schemaVersion);
    let line = serializeRecord(record);
    let lineBytes = new TextEncoder().encode(line).length;
    const preAppendBytes = edge.exists(ledgerPath) ? edge.byteSize(ledgerPath) : 0;
    // The seal-versus-frame boundary (GH-487 AC-20): an over-bound line is
    // refused before any byte lands; a line that would cross the live bound
    // seals the shard first and is written whole into the fresh segment.
    if (lineBytes > STATE_SHARD_LIVE_BOUND_BYTES) {
      return fail("state.write.failed", {
        path: ledgerPath,
        record: sequence,
        encodedSize: lineBytes,
      });
    }
    if (preAppendBytes > 0 && preAppendBytes + lineBytes > STATE_SHARD_LIVE_BOUND_BYTES) {
      const sealedNow = sealActiveSegment({
        edge,
        storeDirectory: stateDirectory,
        workspaceId: identity.workspaceId,
        shard: stateDirectory.split("/").at(-1) ?? stateDirectory,
        reason: "bound",
        schemaVersion: identity.schemaVersion,
        ...(atStart ? { verifiedText: tail } : {}),
      });
      if ("refused" in sealedNow) {
        return fail("state.write.failed", { path: ledgerPath, record: sequence });
      }
      if (sealedNow.sealed) {
        sequence = sealedNow.segment.to + 1;
        record = buildRecord(kind, key, sequence, payload, identity.schemaVersion);
        line = serializeRecord(record);
        lineBytes = new TextEncoder().encode(line).length;
      }
    }
    const appendStartedAt = telemetrySink === undefined ? 0 : edge.now();
    try {
      ensureRoot();
      edge.raiseFault("append-before-flush");
      edge.appendFile(ledgerPath, line);
    } catch (error) {
      return writeFailure(error, ledgerPath, sequence);
    }
    if (telemetrySink !== undefined) {
      telemetryAppendMs += Math.max(0, edge.now() - appendStartedAt);
      telemetryAppendCount += 1;
    }
    // Crash barrier: the record has landed and is fsynced. An injected fault
    // here simulates a writer dying before the fence is released (TC-015), so
    // it must escape rather than be reported as `not_landed`.
    edge.raiseFault("append-after-flush");
    // The landed record alone is what the append may project: the scan kind
    // needs no projection, and the indexed kind maintains its index
    // incrementally, seeding it from an empty ledger and otherwise leaving a
    // stale index for the next read to rebuild (GH-486 DEC-03).
    if (strategy.kind === "indexed") {
      strategy.afterAppend(
        {
          indexPath,
          schemaVersion: identity.schemaVersion,
          sequence: record.sequence,
          preAppendBytes,
          postAppendBytes: edge.exists(ledgerPath) ? edge.byteSize(ledgerPath) : 0,
          row: {
            sequence: record.sequence,
            key: record.key,
            kind: record.kind,
            checksum: record.checksum,
            payload: JSON.stringify(record.payload),
          },
        },
        edge,
      );
    } else {
      strategy.afterAppend();
    }
    // A terminal closeout seals the change shard (GH-487 AC-21/AC-34): the
    // fold, not the invocation, decides closure; a later record opens a new
    // active segment at the derived base and leaves the sealed one immutable.
    if (kind === "closeout.operation") {
      const all = verifiedAllState();
      if (all.ok && isShardClosed(all.value.records)) {
        sealActiveSegment({
          edge,
          storeDirectory: stateDirectory,
          workspaceId: identity.workspaceId,
          shard: stateDirectory.split("/").at(-1) ?? stateDirectory,
          reason: "closeout",
          schemaVersion: identity.schemaVersion,
        });
      }
    }
    return ok(record);
  };

  const createHandle = (token: string): StateFenceHandle =>
    // The brand is compile-time only (a unique type-level symbol), so the
    // runtime handle is the token plus its store-scoped identity fields.
    ({
      token,
      workspaceId: identity.workspaceId,
      fenceNamespace: identity.fenceNamespace,
    }) as StateFenceHandle;

  /** The recovery mutex content: the holder token and its acquisition time. */
  const recoveryMutexContent = (token: string): string =>
    `${JSON.stringify({ namespace: identity.fenceNamespace, token, acquiredAtMs: edge.now() })}\n`;

  /**
   * Take the recovery mutex (GH-472 AC-01/AC-08): `acquired` when this writer
   * may run the observe -> re-read -> remove sequence, `busy` while another
   * does. Only a PARSEABLE mutex older than the fence staleness window is aged
   * out — a mutex caught mid-creation is never mistaken for a dead recoverer,
   * because two recoverers in that sequence is exactly what hands one of them a
   * fresh fence to remove.
   */
  const acquireRecoveryMutex = (token: string): "acquired" | "busy" => {
    try {
      if (!edge.exists(stateDirectory)) edge.ensureDirectory(stateDirectory);
      if (edge.createExclusiveFile(fenceRecoveryPath, recoveryMutexContent(token))) {
        return "acquired";
      }
      let acquiredAtMs = Number.NaN;
      try {
        const parsed: unknown = JSON.parse(edge.readText(fenceRecoveryPath));
        acquiredAtMs =
          isLockContent(parsed) && typeof parsed.acquiredAtMs === "number"
            ? parsed.acquiredAtMs
            : Number.NaN;
      } catch {
        return "busy";
      }
      if (!(edge.now() - acquiredAtMs > staleFenceMs)) return "busy";
      edge.removeFile(fenceRecoveryPath);
      return edge.createExclusiveFile(fenceRecoveryPath, recoveryMutexContent(token))
        ? "acquired"
        : "busy";
    } catch {
      return "busy";
    }
  };

  const releaseRecoveryMutex = (): void => {
    try {
      edge.removeFile(fenceRecoveryPath);
    } catch {
      // Best effort: a leftover mutex ages out at the next stale recovery.
    }
  };

  const artifactPathFor = (name: string): string => `${stateDirectory}/${name}`;

  const readArtifactFile = (name: string): StateResult<{ path: string; content: string }> => {
    const path = artifactPathFor(name);
    if (!isSafeDocumentName(name)) return fail("state.write.failed", { path });
    if (!edge.exists(path)) return fail("state.keys.missing", { path });
    if (!edge.verifyPermissions(path, "file")) {
      return fail("state.permission.denied", { path });
    }
    try {
      return ok({ path, content: edge.readText(path) });
    } catch {
      return torn(path, 0);
    }
  };

  const ensureArtifact = (request: StateStoreArtifactRequest): StateResult<StateStoreArtifact> => {
    if (failure !== undefined) return { ok: false, error: failure };
    const path = artifactPathFor(request.name);
    if (!isSafeDocumentName(request.name)) return fail("state.write.failed", { path });
    if (edge.exists(path)) {
      const existing = readArtifactFile(request.name);
      if (!existing.ok) return existing;
      return ok({
        name: request.name,
        path,
        created: false,
        content: existing.value.content,
      });
    }
    // An artifact absent while the store already carries guarded records is a
    // non-first open: the key must never be silently regenerated.
    const verified = verifiedAllState();
    if (!verified.ok) return verified;
    if (verified.value.records.some((record) => request.guardKinds.includes(record.kind))) {
      return fail("state.keys.missing", { path });
    }
    const content = request.create(edge.randomHex(request.randomBytes));
    let created: boolean;
    try {
      if (!edge.exists(stateDirectory)) edge.ensureDirectory(stateDirectory);
      created = edge.createExclusiveFile(path, content);
    } catch (error) {
      return writeFailure(error, path);
    }
    if (!created) {
      const existing = readArtifactFile(request.name);
      if (!existing.ok) return existing;
      return ok({
        name: request.name,
        path,
        created: false,
        content: existing.value.content,
      });
    }
    if (!edge.verifyPermissions(path, "file")) {
      return fail("state.permission.denied", { path });
    }
    return ok({ name: request.name, path, created: true, content });
  };

  /**
   * Append several requests under the already-held fence (GH-486 AC-05, API-3).
   * The delivered port-surface invariant enumerates the store's own keys and
   * predates the additive batch method, so it is attached non-enumerably after
   * construction: the method is callable, and the pinned surface (which lists
   * only the delivered operations) stays unchanged. It is additive, never a
   * destructive surface.
   */
  const appendBatch = (
    handle: StateFenceHandle,
    requests: readonly StateAppendRequest[],
  ): StateResult<readonly StateAppendOutcome[]> => {
    if (failure !== undefined) return { ok: false, error: failure };
    // One fence covers the whole batch: the caller has already acquired it. A
    // batch is atomic: every record is built and validated before any byte
    // lands, and the whole run is written in one append call, so a refused
    // batch leaves no partial record in the ledger.
    const fence = requireFence(handle);
    if (!fence.ok) return fence;
    if (requests.length === 0) return ok([]);
    const header = readHeader();
    if (!header.ok) return header;
    const sealed = listSealedSegments(edge, stateDirectory);
    const base = derivedSegmentBase(sealed);
    const { text: tail, atStart } = edge.exists(ledgerPath)
      ? readVerifiableTail(edge, ledgerPath, APPEND_TAIL_WINDOW_BYTES)
      : { text: "", atStart: true };
    const verification = verifyLedgerTail(tail, identity.schemaVersion, atStart, base);
    if (verification.status === "schema") {
      return fail("state.schema.mismatch", { path: ledgerPath, record: verification.position });
    }
    if (verification.status === "torn") {
      return torn(ledgerPath, verification.position);
    }
    let sequence = verification.status === "empty" ? base : verification.lastSequence + 1;
    const encoder = new TextEncoder();
    const buildPlanned = () =>
      requests.map((request, offset) => {
        const record = buildRecord(
          request.kind,
          request.recordKey,
          sequence + offset,
          request.payload,
          identity.schemaVersion,
        );
        const line = serializeRecord(record);
        return { record, line, bytes: encoder.encode(line).length };
      });
    let planned = buildPlanned();
    const oversized = planned.find((entry) => entry.bytes > STATE_SHARD_LIVE_BOUND_BYTES);
    if (oversized !== undefined) {
      return fail("state.write.failed", {
        path: ledgerPath,
        record: oversized.record.sequence,
        encodedSize: oversized.bytes,
      });
    }
    let totalBytes = planned.reduce((sum, entry) => sum + entry.bytes, 0);
    if (totalBytes > STATE_SHARD_LIVE_BOUND_BYTES) {
      return fail("state.write.failed", {
        path: ledgerPath,
        record: sequence,
        encodedSize: totalBytes,
      });
    }
    let activePreAppendBytes = edge.exists(ledgerPath) ? edge.byteSize(ledgerPath) : 0;
    if (
      activePreAppendBytes > 0 &&
      activePreAppendBytes + totalBytes > STATE_SHARD_LIVE_BOUND_BYTES
    ) {
      // Seal the current active segment before writing so the whole batch
      // lands together in one fresh segment and no partial batch can cross.
      const sealedNow = sealActiveSegment({
        edge,
        storeDirectory: stateDirectory,
        workspaceId: identity.workspaceId,
        shard: stateDirectory.split("/").at(-1) ?? stateDirectory,
        reason: "bound",
        schemaVersion: identity.schemaVersion,
        ...(atStart ? { verifiedText: tail } : {}),
      });
      if ("refused" in sealedNow) {
        return fail("state.write.failed", { path: ledgerPath, record: sequence });
      }
      if (sealedNow.sealed) {
        sequence = sealedNow.segment.to + 1;
        planned = buildPlanned();
        const afterSealOversized = planned.find(
          (entry) => entry.bytes > STATE_SHARD_LIVE_BOUND_BYTES,
        );
        if (afterSealOversized !== undefined) {
          return fail("state.write.failed", {
            path: ledgerPath,
            record: afterSealOversized.record.sequence,
            encodedSize: afterSealOversized.bytes,
          });
        }
        totalBytes = planned.reduce((sum, entry) => sum + entry.bytes, 0);
        activePreAppendBytes = 0;
      }
    }
    const combined = planned.map((entry) => entry.line).join("");
    const appendStartedAt = telemetrySink === undefined ? 0 : edge.now();
    try {
      ensureRoot();
      edge.raiseFault("append-before-flush");
      edge.appendFile(ledgerPath, combined);
    } catch (error) {
      return writeFailure(error, ledgerPath, sequence);
    }
    if (telemetrySink !== undefined) {
      telemetryAppendMs += Math.max(0, edge.now() - appendStartedAt);
      telemetryAppendCount += planned.length;
    }
    edge.raiseFault("append-after-flush");
    let cursor = activePreAppendBytes;
    for (const entry of planned) {
      const postAppendBytes = cursor + entry.bytes;
      if (strategy.kind === "indexed") {
        strategy.afterAppend(
          {
            indexPath,
            schemaVersion: identity.schemaVersion,
            sequence: entry.record.sequence,
            preAppendBytes: cursor,
            postAppendBytes,
            row: {
              sequence: entry.record.sequence,
              key: entry.record.key,
              kind: entry.record.kind,
              checksum: entry.record.checksum,
              payload: JSON.stringify(entry.record.payload),
            },
          },
          edge,
        );
      } else {
        strategy.afterAppend();
      }
      cursor = postAppendBytes;
    }
    if (requests.some((request) => request.kind === "closeout.operation")) {
      const all = verifiedAllState();
      if (all.ok && isShardClosed(all.value.records)) {
        sealActiveSegment({
          edge,
          storeDirectory: stateDirectory,
          workspaceId: identity.workspaceId,
          shard: stateDirectory.split("/").at(-1) ?? stateDirectory,
          reason: "closeout",
          schemaVersion: identity.schemaVersion,
        });
      }
    }
    return ok(
      planned.map((entry) => ({
        sequence: entry.record.sequence,
        checksum: entry.record.checksum,
        path: ledgerPath,
      })),
    );
  };

  /**
   * One base-aware salvage classification over the composed store (GH-518
   * DEC-02): the sealed archive plus the active ledger verified through the one
   * composition owner, then the tear's geometry measured over the composed
   * bytes. One classification serves the dry run and the apply, so both agree on
   * a compacted store; the active ledger's own byte offset is what a truncation
   * keeps and the tear's composed record position is what it reports.
   */
  type ComposedSalvage =
    | { readonly status: "no-op"; readonly records: number; readonly evidence: StateReadEvidence }
    | {
        readonly status: "salvageable";
        readonly position: number;
        readonly keptRecords: number;
        readonly truncationOffset: number;
        readonly removedBytes: number;
        readonly removedRecords: number;
        readonly tear: LedgerTearAnalysis;
        readonly tailText: string;
        readonly activeText: string;
      };

  const utf8Bytes = (text: string): number => new TextEncoder().encode(text).length;

  const classifySalvage = (): StateResult<ComposedSalvage> => {
    // A store-version verdict precedes any destructive step: salvage must not
    // truncate bytes and then report the store as unsupported.
    const header = readHeader();
    if (!header.ok) return header;
    const composed = verifyStoreDirectory({
      edge,
      storeDirectory: stateDirectory,
      workspaceId: identity.workspaceId,
      shard: "group",
    });
    if (composed.ok) {
      // Nothing to salvage: a reported no-op, never a destructive step.
      return ok({
        status: "no-op",
        records: composed.records.length,
        evidence: baseEvidence(composed.records),
      });
    }
    if (composed.failure.code === "state.schema.mismatch") {
      return fail("state.schema.mismatch", {
        path: composed.failure.path,
        record: composed.failure.record,
      });
    }
    const segments = listSealedSegments(edge, stateDirectory);
    let sealedText = "";
    for (const segment of segments) sealedText += edge.readText(segment.path);
    const activeText = edge.exists(ledgerPath) ? edge.readText(ledgerPath) : "";
    const composedText = `${sealedText}${activeText}`;
    const tear = analyzeTear(composedText, identity.schemaVersion);
    if (tear === undefined) return torn(composed.failure.path, composed.failure.record);
    const sealedCharacters = sealedText.length;
    if (tear.validPrefixCharacters < sealedCharacters) {
      // A sealed segment is immutable truth: its tear is never truncated through
      // the active ledger, so the refusal names the segment and changes nothing.
      const holder = segments.find((segment) => tear.position <= segment.to) ?? segments.at(-1);
      return torn(holder?.path ?? composed.failure.path, tear.position);
    }
    if (tear.topology === "mid-record") {
      // DEC-2: a non-terminal break refuses with zero byte mutation.
      return torn(ledgerPath, tear.position);
    }
    const activePrefixCharacters = tear.validPrefixCharacters - sealedCharacters;
    const activePrefixText = activeText.slice(0, activePrefixCharacters);
    const truncationOffset = utf8Bytes(activePrefixText);
    const tailText = activeText.slice(activePrefixCharacters);
    const removedBytes = utf8Bytes(tailText);
    const activeTear: LedgerTearAnalysis = {
      ...tear,
      validPrefixBytes: truncationOffset,
      validPrefixCharacters: activePrefixCharacters,
      tailBytes: removedBytes,
    };
    return ok({
      status: "salvageable",
      position: tear.position,
      keptRecords: tear.position - 1,
      truncationOffset,
      removedBytes,
      removedRecords: tear.discardedFrames,
      tear: activeTear,
      tailText,
      activeText,
      evidence: baseEvidence([]),
    });
  };

  /**
   * GH-543 RFIND-17: read verified records from a constant-size tail window of
   * the active ledger whose key starts with `prefix`. The tail is checked for
   * framing, terminal newline, sequence continuity within the window and
   * checksums; corruption outside the window remains explicit verify's concern.
   */
  const readRecentRecordsOfLedger = (
    prefix: string | undefined,
    maxBytes?: number,
  ): StateResult<{
    readonly records: readonly StateRecord[];
    readonly evidence: StateReadEvidence;
  }> => {
    if (failure !== undefined) return { ok: false, error: failure };
    const header = readHeader();
    if (!header.ok) return header;
    const limit =
      maxBytes !== undefined && Number.isFinite(maxBytes) && maxBytes > 0
        ? Math.trunc(maxBytes)
        : RECENT_READ_DEFAULT_MAX_BYTES;
    if (!edge.exists(ledgerPath) || edge.byteSize(ledgerPath) === 0) {
      return ok({ records: [], evidence: baseEvidence([]) });
    }
    let tail: { readonly text: string; readonly atStart: boolean };
    try {
      tail = readVerifiableTail(edge, ledgerPath, limit);
    } catch {
      return torn(ledgerPath, 1);
    }
    if (tail.text.length === 0) return ok({ records: [], evidence: baseEvidence([]) });
    if (!tail.text.endsWith("\n")) return torn(ledgerPath, 1);
    const rawLines = tail.text.slice(0, -1).split("\n");
    const lines = tail.atStart ? rawLines : rawLines.slice(1);
    const matched: StateRecord[] = [];
    let previousSequence: number | undefined;
    for (const line of lines) {
      const record = parseRecordLine(line);
      if (record === undefined) {
        return torn(ledgerPath, (previousSequence ?? 0) + 1);
      }
      if (record.schemaVersion !== identity.schemaVersion) {
        return fail("state.schema.mismatch", {
          path: ledgerPath,
          record: record.sequence,
        });
      }
      if (previousSequence !== undefined && record.sequence !== previousSequence + 1) {
        return torn(ledgerPath, previousSequence + 1);
      }
      if (record.checksum !== checksumOfPayload(record.payload)) {
        return torn(ledgerPath, record.sequence);
      }
      previousSequence = record.sequence;
      if (prefix === undefined || record.key.startsWith(prefix)) matched.push(record);
    }
    return ok({
      records: matched,
      evidence: {
        storePath: ledgerPath,
        verification: ["framing", "terminal", "sequence", "checksum"],
        verifiedEmpty: matched.length === 0,
        recordCount: matched.length,
      },
    });
  };

  const port: StateStorePort = {
    identity,
    read(request: StateReadRequest): StateResult<StateReadOutcome> {
      if (failure !== undefined) return { ok: false, error: failure };
      if (strategy.kind === "indexed") return indexedRead(strategy, request);
      const verified = verifiedAllState();
      if (!verified.ok) return verified;
      return serveReadFromRecords(
        verified.value.records,
        request.requiredKeys,
        verified.value.evidence,
      );
    },

    readRecords(prefix?: string): StateResult<{
      readonly records: readonly StateRecord[];
      readonly evidence: StateReadEvidence;
    }> {
      if (failure !== undefined) return { ok: false, error: failure };
      if (strategy.kind === "indexed") return indexedReadRecords(strategy, prefix);
      const verified = verifiedAllState();
      if (!verified.ok) return verified;
      return ok({
        records: filterByPrefix(verified.value.records, prefix),
        evidence: verified.value.evidence,
      });
    },

    append(handle: StateFenceHandle, request: StateAppendRequest): StateResult<StateAppendOutcome> {
      if (failure !== undefined) return { ok: false, error: failure };
      const record = appendRecord(handle, request.kind, request.recordKey, request.payload);
      if (!record.ok) return record;
      return ok({
        sequence: record.value.sequence,
        checksum: record.value.checksum,
        path: ledgerPath,
      });
    },

    replaceDocument(
      handle: StateFenceHandle,
      request: StateDocumentReplaceRequest,
    ): StateResult<StateDocumentReport> {
      if (failure !== undefined) return { ok: false, error: failure };
      const target = `${documentsDirectory}/${request.name}`;
      if (!isSafeDocumentName(request.name)) {
        return fail("state.write.failed", { path: documentsDirectory });
      }
      const fence = requireFence(handle);
      if (!fence.ok) return fence;
      const record = appendRecord(handle, "document", `document:${request.name}`, request.content);
      if (!record.ok) return record;
      try {
        if (!edge.exists(documentsDirectory)) edge.ensureDirectory(documentsDirectory);
        const temporary = `${target}.tmp`;
        edge.raiseFault("replace-before-temp");
        edge.writeTemporaryFile(temporary, `${JSON.stringify(request.content)}\n`);
        edge.raiseFault("replace-after-temp-write");
        edge.raiseFault("replace-rename");
        edge.renameFile(temporary, target);
      } catch (error) {
        // The target is still the previous version; the document replace did
        // not land even though its intent record did (DEC-8).
        return writeFailure(error, target, record.value.sequence);
      }
      // Crash barrier: the rename already made the new version visible.
      edge.raiseFault("replace-after-rename");
      return ok({ name: request.name, path: target, sequence: record.value.sequence });
    },

    acquireFence(token: string): StateResult<StateFenceAcquisition> {
      if (failure !== undefined) return { ok: false, error: failure };
      // The resolved bound (GH-486 DEC-04): absent uses the delivered default,
      // `0` is the single-attempt `--no-wait` form, and a positive value bounds
      // the total wait. Every delay goes through the injected sleeper.
      const requestedWaitMs = options.fenceWaitMs;
      const boundMs = requestedWaitMs ?? DEFAULT_FENCE_WAIT_MS;
      const maxAttempts =
        requestedWaitMs === undefined
          ? DEFAULT_FENCE_ATTEMPTS
          : requestedWaitMs <= 0
            ? 1
            : Math.max(2, Math.ceil(requestedWaitMs / FENCE_RETRY_BASE_MS) + 1);
      const waitStartedAt = edge.now();
      // A holderless stale fence is recovered at most once per call, inside the
      // same bounded acquire (GH-472 AC-01, PROOF-01): the removal is guarded by
      // an immediate `lockState` re-read so a fence that became fresh between
      // the observation and the removal is never removed. After the removal the
      // call falls through to its own create attempt, so a single-attempt
      // (`--no-wait`) call performs one recovery and one acquire.
      let recoveryAttempted = false;
      for (let attempts = 1; ; attempts += 1) {
        const lock = lockState();
        let held = lock.held;
        if (held && lock.stale && lock.recorded && !recoveryAttempted) {
          recoveryAttempted = true;
          // The recovery mutex: exactly one writer runs the observe -> re-read ->
          // remove sequence. A mutex left by a crashed recoverer is itself
          // aged out by the same staleness window, and is never mistaken for the
          // fence.
          const mutex = acquireRecoveryMutex(token);
          if (mutex === "acquired") {
            try {
              const beforeRemoval = lockState();
              if (beforeRemoval.held && beforeRemoval.stale && beforeRemoval.recorded) {
                try {
                  edge.removeFile(fencePath);
                } catch {
                  return fail("state.write.failed", { path: fencePath });
                }
                // Crash barrier: the stale fence is gone; the writer killed here
                // leaves an acquired-looking store to the next writer's recovery.
                edge.raiseFault("fence-after-recovery");
                held = false;
              } else {
                held = beforeRemoval.held;
              }
            } finally {
              releaseRecoveryMutex();
            }
          }
        }
        if (!held) {
          try {
            if (!edge.exists(stateDirectory)) edge.ensureDirectory(stateDirectory);
            const created = edge.createExclusiveFile(
              fencePath,
              `${JSON.stringify({
                namespace: identity.fenceNamespace,
                token,
                acquiredAtMs: edge.now(),
              })}\n`,
            );
            if (created) {
              const handle = createHandle(token);
              activeHandles.add(handle);
              // The acquisition is the one telemetry anchor: wait and hold
              // start here, and the refusal below records nothing.
              telemetryWaitMs = Math.max(0, edge.now() - waitStartedAt);
              telemetryHoldStartMs = edge.now();
              telemetryAttempts = attempts;
              // Crash barrier: the fence is held; the writer never returned a handle.
              edge.raiseFault("fence-after-acquire");
              return ok({ handle, token });
            }
          } catch {
            return fail("state.write.failed", { path: fencePath });
          }
        }
        // Busy: retry with bounded exponential pacing and jitter until the
        // attempt count or the time bound is spent, then refuse with the
        // additive attempt, bound and elapsed facts (GH-518 DEC-03). Every delay
        // is clipped to the remaining bound, so the elapsed wait never overshoots
        // the resolved bound by more than one final attempt.
        const elapsedMs = edge.now() - waitStartedAt;
        if (requestedWaitMs !== 0 && attempts < maxAttempts && elapsedMs < boundMs) {
          const pacing = Math.min(
            FENCE_RETRY_CAP_MS,
            FENCE_RETRY_BASE_MS * 2 ** Math.min(attempts - 1, 16),
          );
          const remainingMs = boundMs - elapsedMs;
          const delayMs = Math.max(0, Math.min(pacing + fenceJitter(token, attempts), remainingMs));
          // Handoff-aware wait (RFIND-37): the edge returns as soon as the
          // fence is released while preserving the declared pacing ceiling;
          // an edge without the seam sleeps the full delay unchanged.
          if (edge.waitForFenceRelease !== undefined) {
            edge.waitForFenceRelease(fencePath, delayMs);
          } else {
            edge.sleep(delayMs);
          }
          continue;
        }
        // Self-healing mutex: a recoverer that died between the mutex's create
        // and its write leaves an unreadable marker, and every later recovery
        // would stay busy. Removing it here is best effort and never touches a
        // parseable (live) mutex.
        if (recoveryAttempted) {
          try {
            const parsed: unknown = JSON.parse(edge.readText(fenceRecoveryPath));
            void parsed;
          } catch {
            try {
              if (edge.exists(fenceRecoveryPath)) edge.removeFile(fenceRecoveryPath);
            } catch {
              // Best effort only.
            }
          }
        }
        return fail("state.lock.busy", {
          path: fencePath,
          attempts,
          bound: boundMs,
          maxWaitMs: STATE_FENCE_WAIT_CAP_MS,
          elapsedMs: Math.max(0, edge.now() - waitStartedAt),
        });
      }
    },

    releaseFence(handle: StateFenceHandle): StateResult<StateFenceReleaseReport> {
      if (failure !== undefined) return { ok: false, error: failure };
      if (!activeHandles.has(handle)) return fail("state.lock.busy", { path: fencePath });
      const lock = lockState();
      if (!lock.held || lock.token !== handle.token) {
        return fail("state.lock.busy", { path: fencePath });
      }
      try {
        edge.removeFile(fencePath);
      } catch {
        return fail("state.write.failed", { path: fencePath });
      }
      activeHandles.delete(handle);
      // The first append-bearing fence release is the command's one telemetry
      // entry; the write is best effort and never alters the release result.
      emitTelemetry();
      return ok({ token: handle.token, released: true });
    },

    fenceStatus(): StateFenceStatus {
      const lock = lockState();
      return {
        held: lock.held,
        stale: lock.stale,
        ...(lock.token !== undefined ? { token: lock.token } : {}),
      };
    },

    recoverFence(token: string): StateResult<StateFenceRecoveryReport> {
      if (failure !== undefined) return { ok: false, error: failure };
      const observed = lockState();
      if (!observed.held || !observed.stale) return fail("state.lock.busy", { path: fencePath });
      // The operator recovery runs the SAME guarded sequence as acquire-time
      // recovery (GH-472 AC-01/AC-02, RFIND-21): take the transient recovery
      // mutex (try-only), re-read under it, and remove only a fence that is
      // still held AND still stale. A concurrent acquire-time recoverer and the
      // CLI can therefore never both remove, and this path never unlinks the
      // fresh fence a writer acquired between observation and removal.
      if (acquireRecoveryMutex(token) !== "acquired") {
        return fail("state.lock.busy", { path: fencePath });
      }
      try {
        const lock = lockState();
        if (!lock.held || !lock.stale) return fail("state.lock.busy", { path: fencePath });
        const recoveredAtMs = edge.now();
        try {
          // Explicit recovery clears the stale lock and reports it; the next
          // writer acquires normally. Nothing is stolen silently.
          edge.removeFile(fencePath);
        } catch {
          return fail("state.write.failed", { path: fencePath });
        }
        activeHandles.clear();
        edge.raiseFault("fence-after-recovery");
        return ok({
          token,
          staleToken: lock.token ?? "",
          recoveredAtMs,
          path: fencePath,
        });
      } finally {
        releaseRecoveryMutex();
      }
    },

    checkIntegrity(): StateResult<StateIntegrityOutcome> {
      if (failure !== undefined) return { ok: false, error: failure };
      const verified = verifiedAllState();
      if (!verified.ok) return verified;
      return ok({ evidence: verified.value.evidence });
    },

    /**
     * Verify the selected shards of this store's root (GH-487 API-06, GH-518
     * API-2): `all` composes the group store and every change shard, `group`
     * the group store alone, and one canonical ref that change shard. Each
     * selected store is verified by the one composition owner
     * (`verifyStoreDirectory`), so the offline CLI can answer `state verify
     * --shard` without a service.
     */
    verifyShards(selector?: string): StateResult<StateShardVerifyOutcome> {
      if (failure !== undefined) return { ok: false, error: failure };
      const resolved = selector === undefined || selector === "" ? "all" : selector;
      const selected: { readonly directory: string; readonly shard: string }[] = [];
      if (resolved === "all") {
        selected.push({ directory: stateDirectory, shard: "group" });
        const changes = `${stateDirectory}/changes`;
        if (edge.exists(changes)) {
          for (const name of edge.listDirectory(changes)) {
            if (isCanonicalChangeRef(name)) {
              selected.push({ directory: shardDirectory(stateDirectory, name), shard: name });
            }
          }
        }
      } else if (resolved === "group") {
        selected.push({ directory: stateDirectory, shard: "group" });
      } else if (isCanonicalChangeRef(resolved)) {
        selected.push({ directory: shardDirectory(stateDirectory, resolved), shard: resolved });
      } else {
        return fail("state.store.unknown", { path: stateDirectory });
      }
      const entries: StateShardVerifyEntry[] = [];
      let records = 0;
      let singleClosed: boolean | undefined;
      for (const item of selected) {
        const verified = verifyStoreDirectoryStable(
          {
            edge,
            storeDirectory: item.directory,
            workspaceId: identity.workspaceId,
            shard: item.shard,
            reportClosure: item.shard !== "group",
          },
          { liveFence: liveFenceHeld, sleep: (milliseconds) => edge.sleep(milliseconds) },
        );
        if (!verified.ok) {
          return fail(verified.failure.code, {
            path: verified.failure.path,
            record: verified.failure.record,
          });
        }
        entries.push(verified.entry);
        records += verified.entry.records;
        if (item.shard !== "group") singleClosed = verified.entry.closed === true;
      }
      const onlyOne = selected.length === 1 ? selected[0] : undefined;
      return ok({
        selector: resolved,
        entries,
        records,
        storePath:
          onlyOne === undefined
            ? activeLedgerPath(stateDirectory, identity.workspaceId)
            : activeLedgerPath(onlyOne.directory, identity.workspaceId),
        ...(onlyOne !== undefined && onlyOne.shard !== "group" && singleClosed !== undefined
          ? { closed: singleClosed }
          : {}),
      });
    },

    repairTornTail(): StateResult<StateRepairOutcome> {
      if (failure !== undefined) return { ok: false, error: failure };
      // A store-version verdict precedes any destructive step: repair must not
      // truncate bytes and then report the store as unsupported.
      const header = readHeader();
      if (!header.ok) return header;
      if (!edge.exists(ledgerPath)) {
        return fail("state.store.torn", { path: ledgerPath, record: 1 });
      }
      const text = edge.readText(ledgerPath);
      const verification = verifyLedger(text, identity.schemaVersion);
      if (verification.status === "verified" || verification.status === "empty") {
        return ok({
          repaired: false,
          report: { removedBytes: 0, removedRecords: 0, path: ledgerPath },
          evidence: baseEvidence(verification.status === "verified" ? verification.records : []),
        });
      }
      if (verification.status === "schema") {
        return fail("state.schema.mismatch", { path: ledgerPath, record: verification.position });
      }
      if (verification.status !== "torn" || verification.variant !== "truncated-tail") {
        return torn(ledgerPath, verification.position);
      }
      // A terminal tail is repairable only when every complete line before it
      // verifies: a break among those lines survives any truncation at the last
      // newline, so repair refuses here with zero byte mutation as well.
      const tear = analyzeTear(text, identity.schemaVersion);
      if (tear === undefined || tear.topology === "mid-record") {
        return torn(ledgerPath, tear?.position ?? verification.position);
      }
      const kept = tear.validPrefixCharacters;
      const removedBytes = text.length - kept;
      try {
        edge.truncateFile(ledgerPath, kept);
      } catch {
        return fail("state.write.failed", { path: ledgerPath, record: verification.position });
      }
      const after = verifiedState();
      if (!after.ok) return after;
      return ok({
        repaired: true,
        report: { removedBytes, removedRecords: removedBytes > 0 ? 1 : 0, path: ledgerPath },
        evidence: after.value.evidence,
      });
    },

    salvagePreview(): StateResult<StateSalvagePlan> {
      if (failure !== undefined) return { ok: false, error: failure };
      const classified = classifySalvage();
      if (!classified.ok) return classified;
      const plan = classified.value;
      if (plan.status === "no-op") {
        return ok({ status: "no-op", records: plan.records, evidence: plan.evidence });
      }
      return ok({
        status: "salvageable",
        position: plan.position,
        keptRecords: plan.keptRecords,
        truncationOffset: plan.truncationOffset,
        removedBytes: plan.removedBytes,
        removedRecords: plan.removedRecords,
        quarantinedBytes: plan.removedBytes,
      });
    },

    salvage(handle: StateFenceHandle): StateResult<StateSalvageOutcome> {
      if (failure !== undefined) return { ok: false, error: failure };
      const fence = requireFence(handle);
      if (!fence.ok) return fence;
      // The one base-aware classification: the apply reads the same verdict the
      // dry run reported, so the two modes cannot disagree.
      const classified = classifySalvage();
      if (!classified.ok) return classified;
      const plan = classified.value;
      if (plan.status === "no-op") {
        return ok({ salvaged: false, evidence: plan.evidence });
      }
      const { tear, tailText, activeText } = plan;
      const quarantineName = `tail-${tear.position}-${tear.validPrefixBytes}-${tear.tailBytes}.bytes`;
      const quarantinePath = `${quarantineDirectory}/${quarantineName}`;
      let createdQuarantine = false;
      const removeQuarantineQuietly = (): void => {
        try {
          edge.removeFile(quarantinePath);
        } catch {
          // Best effort: the ledger is the truth and it stays unchanged.
        }
      };
      try {
        if (!edge.exists(quarantineDirectory)) edge.ensureDirectory(quarantineDirectory);
        edge.raiseFault("salvage-quarantine-write");
        const existing = edge.exists(quarantinePath) ? edge.readText(quarantinePath) : undefined;
        if (existing === undefined) {
          edge.writeFile(quarantinePath, tailText);
          createdQuarantine = true;
          edge.applyPermissions(quarantinePath, "file");
        } else if (existing !== tailText) {
          // Never overwrite preserved evidence with a different extent.
          return fail("state.write.failed", { path: quarantinePath });
        }
        if (!edge.verifyPermissions(quarantinePath, "file")) {
          if (createdQuarantine) removeQuarantineQuietly();
          return fail("state.permission.denied", { path: quarantinePath });
        }
      } catch (error) {
        if (createdQuarantine) removeQuarantineQuietly();
        return writeFailure(error, quarantinePath);
      }

      const record = buildSalvageRecord(
        plan.keptRecords + 1,
        tear,
        quarantinePath,
        identity.schemaVersion,
      );
      try {
        // Pre-commit seam: the truncate-and-append commit has not started.
        edge.raiseFault("salvage-ledger-write");
        edge.truncateFile(ledgerPath, plan.truncationOffset);
        edge.appendFile(ledgerPath, serializeRecord(record));
      } catch (error) {
        if (createdQuarantine) removeQuarantineQuietly();
        // Nothing landed: restore the pre-salvage ledger bytes (TR-2).
        try {
          edge.writeFile(ledgerPath, activeText);
        } catch {
          // Best effort under a storage fault; the classified failure still
          // reports `not_landed`.
        }
        return writeFailure(error, ledgerPath, record.sequence);
      }

      // The index is never truth here: salvage does not read or mutate it, and
      // the next indexed read rebuilds from the salvaged ledger (F-4). The
      // post-check is the composed read, so a compacted store verifies at its
      // derived base.
      const after = verifiedAllState();
      if (!after.ok) return after;
      return ok({
        salvaged: true,
        report: {
          ledgerPath,
          truncationOffset: plan.truncationOffset,
          quarantinedBytes: plan.removedBytes,
          quarantinePath,
          keptRecords: plan.keptRecords,
          discardedFrames: plan.removedRecords,
          sequence: record.sequence,
        },
        evidence: after.value.evidence,
      });
    },

    readStoreArtifact(request: StateStoreArtifactReadRequest): StateResult<StateStoreArtifact> {
      if (failure !== undefined) return { ok: false, error: failure };
      const read = readArtifactFile(request.name);
      if (!read.ok) return read;
      return ok({
        name: request.name,
        path: read.value.path,
        created: false,
        content: read.value.content,
      });
    },

    ensureStoreArtifact(request: StateStoreArtifactRequest): StateResult<StateStoreArtifact> {
      return ensureArtifact(request);
    },
  };
  Object.defineProperty(port, "appendBatch", {
    value: appendBatch,
    enumerable: false,
    writable: true,
    configurable: true,
  });
  Object.defineProperty(port, "readRecentRecords", {
    value: readRecentRecordsOfLedger,
    enumerable: false,
    writable: true,
    configurable: true,
  });
  return port;
};

/**
 * Create the shard-aware store over one repository state root (GH-487 API-01).
 *
 * Every write resolves its shard from the record kind (and a document's
 * family); the group store is the root itself. A store rooted inside a shard
 * directory (the composition's delegated single store) is the delivered
 * single-ledger store unchanged.
 */
export const createStateStore = (
  identity: StateStoreIdentity,
  options: StateStoreOptions,
): StateStorePort => createShardedStateStore(identity, options, createSingleStateStore);

/** The retro action registry's validated boundary (GH-287 F-1/F-2, DEC-7). */
export {
  type ActionRegistryMalformation,
  type ActionRegistryRead,
  appendActionClosureRecord,
  appendActionRecord,
  createRetroActionRegistryPort,
  readActionRegistry,
} from "./action-registry.js";
export {
  appendCeremonyRun,
  appendCeremonyStep,
  type CeremonyLifecycleTransition,
  type CeremonyStatePartition,
  ceremonyRunDurationMs,
  ceremonyRunIdentityKey,
  ceremonyRunRecordKey,
  ceremonyStepRecordKey,
  createCeremonyRecordPort,
  findCeremonyRunByIdentity,
  foldCeremonyPhaseDurations,
  foldCeremonyRunVerdict,
  readCeremonyRuns,
  readCeremonyState,
  readCeremonySteps,
} from "./ceremony.js";
/** The daemon-owned lock artifact (GH-238 F-2), distinct from the state fence. */
export { createDaemonLockPort } from "./daemon-lock.js";
/** The three additive steering record kinds (GH-298 DM-2, NFR-5). */
export {
  appendSteeringCompletion,
  appendSteeringMessage,
  appendSteeringOutcome,
  appendSteeringOutcomes,
  readSteeringQueue,
  STEERING_ARTIFACT_BOUNDARY,
  STEERING_COMPLETION_RECORD_KEY_PREFIX,
  STEERING_MESSAGE_RECORD_KEY_PREFIX,
  STEERING_OUTCOME_RECORD_KEY_PREFIX,
  STEERING_RECORD_KEY_PREFIX,
  type SteeringAppendOutcome,
  type SteeringBatchAppendOutcome,
  type SteeringQueueRead,
  steeringCompletionRecordKey,
  steeringMessageRecordKey,
  steeringOutcomeRecordKey,
} from "./steering.js";
