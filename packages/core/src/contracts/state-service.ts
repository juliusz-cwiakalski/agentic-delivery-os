/**
 * The resident state-service vocabulary — `state.protocol.v1` (GH-489 F-1,
 * F-8; TDR-0090; DEC-01..DEC-09).
 *
 * Runtime-neutral: constants and types only. The length-prefixed codec and the
 * in-memory shard live in the core state tier; the process, the socket
 * transport and the client live at the adapters and CLI edges. No clock,
 * randomness, environment, filesystem or network call exists in this module.
 */
import type { QueueLeaseRecord, QueueParkRecord } from "./queue.js";
import type { PhaseStateProjection } from "./registry.js";
import type { StateAppendRequest, StateJsonValue, StateRecord } from "./state.js";

/* ------------------------------- version --------------------------------- */

/** The one current protocol version name. */
export const STATE_PROTOCOL_VERSION = "state.protocol.v1" as const;

export type StateProtocolVersion = typeof STATE_PROTOCOL_VERSION;

/** The offered versions, ascending by ordinal. */
export const STATE_PROTOCOL_OFFERED_VERSIONS = [STATE_PROTOCOL_VERSION] as const;

/** The ordinal of every offered version; negotiation compares ordinals. */
export const STATE_PROTOCOL_VERSION_RANKS = {
  "state.protocol.v1": 1,
} as const satisfies Readonly<Record<StateProtocolVersion, number>>;

/* -------------------------------- bounds --------------------------------- */

/**
 * The frame bound. A state read may legitimately carry a large record set, so
 * the bound sits far above control protocol v1's 65,536 bytes.
 */
export const STATE_SERVICE_MAX_FRAME_BYTES = 16_777_216 as const;

/** The big-endian length prefix width in bytes. */
export const STATE_SERVICE_LENGTH_PREFIX_BYTES = 4 as const;

/** The snapshot cadence (DEC-03): whichever of the three bounds comes first. */
export const STATE_SERVICE_SNAPSHOT_CADENCE_FRAMES = 10_000 as const;
export const STATE_SERVICE_SNAPSHOT_CADENCE_BYTES = 16_777_216 as const;
export const STATE_SERVICE_SNAPSHOT_CADENCE_MS = 60_000 as const;

/**
 * The paged `readRecords` bounds (GH-531 API-7): one page carries at most this
 * many bytes of encoded records payload and this many records.
 */
export const STATE_SERVICE_READ_RECORDS_PAGE_MAX_BYTES = 8_388_608 as const;
export const STATE_SERVICE_READ_RECORDS_PAGE_MAX_RECORDS = 1_000 as const;

/* ------------------------------ operations ------------------------------- */

/** Every declared operation; `hello` is the handshake, the rest are requests. */
export const STATE_SERVICE_OPERATIONS = [
  "hello",
  "read",
  "readRecords",
  "append",
  "appendBatch",
  "fence",
  "readStoreArtifact",
  "ensureStoreArtifact",
  "replaceDocument",
  "checkIntegrity",
  "repairTornTail",
  "salvage",
  "salvagePreview",
  "recoverFence",
  "status",
  "stats",
  "verify",
  "fold",
] as const;

export type StateServiceOperation = (typeof STATE_SERVICE_OPERATIONS)[number];

/* ------------------------------- refusals -------------------------------- */

/**
 * The declared protocol refusal reasons a peer may receive. These are the wire
 * reasons, not surface envelope codes: the composition maps each reason to its
 * classified state-service identity where a surface needs one.
 */
export const STATE_SERVICE_REFUSAL_REASONS = [
  "version-unknown",
  "at-seq-too-old",
  "at-seq-too-new",
  "service-unavailable",
  "frame-malformed",
  "frame-oversize",
] as const;

export type StateServiceRefusalReason = (typeof STATE_SERVICE_REFUSAL_REASONS)[number];

/** A refusal: a declared protocol reason and a safe one-line detail. */
export type StateServiceRefusal = {
  readonly reason: StateServiceRefusalReason;
  readonly detail: string;
};

/** The tier's result envelope for a step that may refuse. */
export type StateServiceResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: StateServiceRefusal };

/* ---------------------------- client identity ---------------------------- */

/**
 * The client instance identity the handshake carries. `pid` and
 * `processStartMs` name the process instance; `buildId` names the client
 * build; `changeRef` and `laneId` are supplied only when the caller runs
 * inside a change or a lane.
 */
export type StateServiceClientIdentity = {
  readonly pid: number;
  readonly processStartMs: number;
  readonly buildId: string;
  readonly changeRef?: string;
  readonly laneId?: string;
};

/** One shard the service serves: its resolved root and its last applied seq. */
export type StateServiceShardDescriptor = {
  readonly root: string;
  readonly seq: number;
  /** The shard key this descriptor names (GH-487); absent on a pre-shard reply. */
  readonly shard?: string;
};

/* ------------------------------- handshake ------------------------------- */

/** The client's version offer and identity (hello request). */
export type StateServiceHelloRequest = {
  readonly minVersion: string;
  readonly maxVersion: string;
  readonly client: StateServiceClientIdentity;
};

/** The negotiated version, the service build and the served shards. */
export type StateServiceHelloReply = {
  readonly version: StateProtocolVersion;
  readonly buildId: string;
  readonly shards: readonly StateServiceShardDescriptor[];
};

/** The hello frame: the first frame on a connection. */
export type StateServiceHelloFrame = {
  readonly frame: "hello";
  readonly requestId: number;
} & StateServiceHelloRequest;

/** The hello reply frame: the connection is usable only after it. */
export type StateServiceHelloReplyFrame = {
  readonly frame: "hello-reply";
  readonly requestId: number;
  readonly reply: StateServiceHelloReply;
};

/** A negotiation outcome: the chosen version or a declared refusal. */
export type StateServiceHelloNegotiation =
  | { readonly ok: true; readonly version: StateProtocolVersion }
  | { readonly ok: false; readonly error: StateServiceRefusal };

/* ------------------------------ read shapes ------------------------------ */

/**
 * A consistent read pinned to a shard sequence (AC-10). The caller names the
 * keys, a key prefix, or both; nothing is answered from a newer sequence.
 */
export type StateServicePinnedRead = {
  readonly atSeq: number;
  readonly keys?: readonly string[];
  readonly keyPrefix?: string;
};

/**
 * A pinned record read, optionally scoped to one key family and optionally
 * paginated (GH-531 API-1). Pagination is active whenever `cursor` or `limit`
 * is present; omitting both keeps the delivered unpaginated full-list shape.
 * `cursor` is a canonical positive decimal integer string naming the last
 * returned record's sequence; `limit` is a positive integer capped at 1,000.
 */
export type StateServicePinnedRecordsRead = {
  readonly atSeq: number;
  readonly keyPrefix?: string;
  readonly cursor?: string;
  readonly limit?: number;
};

/** The pinned read result: the requested values and the keys that were absent. */
export type StateServiceReadOutcome = {
  readonly seq: number;
  readonly values: Readonly<Record<string, StateJsonValue>>;
  readonly missing: readonly string[];
};

/**
 * The pinned record read result: matching records in sequence order, and on a
 * paginated read the canonical sequence token of the next page while more
 * matching records remain at `seq`.
 */
export type StateServiceRecordsOutcome = {
  readonly seq: number;
  readonly records: readonly StateRecord[];
  readonly nextCursor?: string;
};

/* ----------------------------- write shapes ------------------------------ */

/** One append's observable outcome; `replayed` marks a digest match. */
export type StateServiceAppendOutcome = {
  readonly sequence: number;
  readonly checksum: string;
  /** The shard key the acknowledgement names (GH-487 AC-12). */
  readonly shard?: string;
  readonly replayed: boolean;
};

/** One append's shape: the delivered `(kind, recordKey, payload)` request. */
export type StateServiceAppend = StateAppendRequest;

/** One batch append: an ordered list of append requests. */
export type StateServiceAppendBatch = {
  readonly requests: readonly StateServiceAppend[];
};

/* -------------------------------- folds ---------------------------------- */

/**
 * The named folds the service computes over the shard records at a pinned
 * sequence (API-7, AC-15). The client asks for a fold and never folds it.
 *
 * - `workflow` — the per-change phase-state projection (`phase.transition` fold).
 * - `queue`    — the queue ready set: entry refs still present after removals.
 * - `leases`   — the latest `queue.lease` record per repository/ref, released
 *                operations dropped, ordered deterministically.
 * - `parks`    — the latest `queue.park` record per ref, the withdrawn
 *                (`released`) marker dropped, ordered by ref.
 */
export const STATE_SERVICE_FOLD_KINDS = ["workflow", "queue", "leases", "parks"] as const;

export type StateServiceFoldKind = (typeof STATE_SERVICE_FOLD_KINDS)[number];

/** One fold request pinned to a shard sequence. */
export type StateServiceFoldRequest = {
  readonly atSeq: number;
  readonly fold: StateServiceFoldKind;
};

/** The workflow-state fold: one phase-state projection per change. */
export type StateServiceWorkflowFold = {
  readonly changes: readonly PhaseStateProjection[];
};

/** The queue ready set: the entry refs present after their removals. */
export type StateServiceQueueFold = {
  readonly refs: readonly string[];
};

/** The lease fold: the latest non-released lease record per repository/ref. */
export type StateServiceLeaseFold = {
  readonly leases: readonly QueueLeaseRecord[];
};

/** The park fold: the latest non-withdrawn park record per ref. */
export type StateServiceParkFold = {
  readonly parks: readonly QueueParkRecord[];
};

/** The pinned fold result, discriminated by fold kind. */
export type StateServiceFoldOutcome =
  | { readonly seq: number; readonly fold: "workflow"; readonly value: StateServiceWorkflowFold }
  | { readonly seq: number; readonly fold: "queue"; readonly value: StateServiceQueueFold }
  | { readonly seq: number; readonly fold: "leases"; readonly value: StateServiceLeaseFold }
  | { readonly seq: number; readonly fold: "parks"; readonly value: StateServiceParkFold };

/* ------------------------------ admin shapes ----------------------------- */

/** One shard target for an admin operation. */
export type StateServiceShardTarget = {
  readonly root: string;
  /** The shard key a selector carries (GH-487); absent means the group store. */
  readonly shard?: string;
};

/** One fence request or fence recovery request. */
export type StateServiceFenceRequest = {
  readonly root: string;
  readonly token?: string;
  readonly handle?: string;
};

/** One store-artifact read or get-or-create request. */
export type StateServiceArtifactRequest = {
  readonly root: string;
  readonly name: string;
};

/** One derived-document replace request. */
export type StateServiceDocumentRequest = {
  readonly root: string;
  readonly name: string;
  readonly content: StateJsonValue;
};

/* ------------------------------ request union ---------------------------- */

/**
 * One request body, discriminated by operation. The four shapes PH-01 needs
 * are fully typed; the admin operations carry their target and are refined by
 * the phase that serves them.
 */
export type StateServiceOperationRequest =
  | { readonly operation: "read"; readonly read: StateServicePinnedRead }
  | { readonly operation: "readRecords"; readonly readRecords: StateServicePinnedRecordsRead }
  | { readonly operation: "append"; readonly append: StateServiceAppend }
  | { readonly operation: "appendBatch"; readonly appendBatch: StateServiceAppendBatch }
  | { readonly operation: "fence"; readonly fence: StateServiceFenceRequest }
  | { readonly operation: "readStoreArtifact"; readonly artifact: StateServiceArtifactRequest }
  | { readonly operation: "ensureStoreArtifact"; readonly artifact: StateServiceArtifactRequest }
  | { readonly operation: "replaceDocument"; readonly document: StateServiceDocumentRequest }
  | { readonly operation: "checkIntegrity"; readonly shard: StateServiceShardTarget }
  | { readonly operation: "repairTornTail"; readonly shard: StateServiceShardTarget }
  | { readonly operation: "salvage"; readonly shard: StateServiceShardTarget }
  | { readonly operation: "salvagePreview"; readonly shard: StateServiceShardTarget }
  | { readonly operation: "recoverFence"; readonly fence: StateServiceFenceRequest }
  | { readonly operation: "status" }
  | { readonly operation: "stats" }
  | { readonly operation: "verify"; readonly shard: StateServiceShardTarget }
  | { readonly operation: "fold"; readonly fold: StateServiceFoldRequest };

/**
 * A request frame. `requestId` is the per-connection monotone id; the client
 * increments it once per request and the service echoes it in the reply.
 */
export type StateServiceRequestFrame = {
  readonly frame: "request";
  readonly requestId: number;
  /** The shard selector (GH-487); absent means the primary group store. */
  readonly shard?: StateServiceShardTarget;
} & StateServiceOperationRequest;

/**
 * A response frame. The body is the operation's JSON result; the client
 * narrows it by the echoed `operation`, and the typed outcome shapes above
 * declare what each operation returns.
 */
export type StateServiceResponseFrame = {
  readonly frame: "response";
  readonly requestId: number;
  readonly operation: StateServiceOperation;
  readonly body: StateJsonValue;
};

/** A refusal frame: the echoed request id and a declared refusal identity. */
export type StateServiceRefusalFrame = {
  readonly frame: "refusal";
  readonly requestId: number;
  readonly refusal: StateServiceRefusal;
};

/** Every frame `state.protocol.v1` puts on the wire. */
export type StateServiceFrame =
  | StateServiceHelloFrame
  | StateServiceHelloReplyFrame
  | StateServiceRequestFrame
  | StateServiceResponseFrame
  | StateServiceRefusalFrame;

/* ------------------------------- snapshots ------------------------------- */

/**
 * A rebuildable snapshot (DEC-03): the shard's last sequence, its ledger byte
 * length and last checksum, the full record projection, the folded latest value
 * per key and the key-family index. The record projection keeps `readRecords`
 * and the workflow/queue/lease/park folds correct across a restart; the byte
 * length and last checksum are the cheap freshness anchor. Replay resumes from
 * `byteLength`; the ledger stays sole truth, and the projection is always
 * rebuildable from it.
 */
export type StateServiceSnapshot = {
  readonly schemaVersion: string;
  readonly seq: number;
  /** The ledger byte length the snapshot covers (the freshness anchor). */
  readonly byteLength: number;
  readonly lastChecksum: string;
  /** Every record the shard indexed, in ascending sequence order. */
  readonly records: readonly StateRecord[];
  readonly values: Readonly<Record<string, StateJsonValue>>;
  readonly indexByPrefix: Readonly<Record<string, readonly string[]>>;
};

/** The named write-path telemetry (AC-11). */
export type StateServiceTelemetrySnapshot = {
  readonly queueDepth: number;
  readonly fsyncLatencyMs: number;
  readonly appendRatePerSec: number;
  readonly clientWaitMs: number;
  readonly snapshotCadenceFrames: number;
  /**
   * The per-shard outbox lag (GH-490 API-5): one entry per served shard, the
   * group store and every change shard, computed by one fold over that shard's
   * intents. An unloaded or unreadable shard is `unknown` and never counted as
   * zero.
   */
  readonly outbox?: readonly StateServiceShardOutboxLag[];
};

/** One served shard's outbox lag; `unknown` carries no counts. */
export type StateServiceShardOutboxLag = {
  readonly shard: string;
  readonly state: "known" | "unknown";
  readonly pending?: number;
  readonly inFlight?: number;
  readonly applied?: number;
  readonly deadLettered?: number;
  readonly dropped?: number;
  readonly oldestAgeMs?: number;
};

/** The `status` reply: the shard identity and its applied position. */
export type StateServiceStatusSnapshot = {
  readonly root: string;
  readonly seq: number;
  readonly byteOffset: number;
  readonly lastChecksum: string;
  readonly records: number;
};

/** The self-describing snapshot document schema identifier (DEC-03). */
export const STATE_SERVICE_SNAPSHOT_SCHEMA_VERSION = "delivery.state.snapshot.v1" as const;

/** The migration marker document schema identifier (DEC-07, DEC-09). */
export const STATE_SERVICE_MIGRATION_SCHEMA = "delivery.state.migration.v1" as const;

/** The migration marker file name prefix (`migration.<workspace>.json`, DEC-07). */
export const STATE_SERVICE_MIGRATION_PREFIX = "migration." as const;

/**
 * The sidecar migration marker (DEC-07, DEC-09): migration evidence without a
 * new ledger record kind. `sourceDigest` is the FNV-1a 64-bit digest of the
 * verified ledger bytes; `byteCount` and `recordCount` are the verified extent;
 * `perRootCounts` names the one served root's record count.
 */
export type StateServiceMigrationMarker = {
  readonly schema: typeof STATE_SERVICE_MIGRATION_SCHEMA;
  readonly sourceDigest: string;
  readonly byteCount: number;
  readonly recordCount: number;
  readonly perRootCounts: Readonly<Record<string, number>>;
  readonly completedAt: string;
  /** The extent-named backup's relative file name (GH-542 D-2.5). */
  readonly backupPath?: string;
  /** The source digest the backup file still hashes to (GH-542 D-2.5). */
  readonly backupDigest?: string;
};

/* --------------------------- composition names --------------------------- */

/** The socket file name inside the verified host root (DEC-02). */
export const STATE_SERVICE_SOCKET_NAME = "state-service.sock" as const;

/** The single-instance lock file name inside the verified host root (DEC-02). */
export const STATE_SERVICE_LOCK_NAME = "state-service.lock" as const;

/** The snapshot file name prefix (`snapshot.<workspace>.json`, DEC-03). */
export const STATE_SERVICE_SNAPSHOT_PREFIX = "snapshot." as const;

/** The append-only telemetry artifact prefix (AC-11). */
export const STATE_SERVICE_TELEMETRY_PREFIX = "service-telemetry." as const;

/** The append-only identity audit artifact prefix (AC-13). */
export const STATE_SERVICE_AUDIT_PREFIX = "service-audit." as const;

/* -------------------------- injected I/O edge ----------------------------- */

/**
 * The file and process edge the service tier runs over. Every runtime call is
 * injected: the positioned append, the flush, the tail read, the atomic
 * snapshot temp+rename, the exclusive lock create and the process liveness
 * probe. No core module opens a file, calls `fsync`, or reads `process`.
 *
 * `readText` returns `undefined` for an absent file (never throws);
 * every other method owns its failure semantics at the adapter edge.
 */
export type StateServiceEdgePort = {
  readonly exists: (path: string) => boolean;
  readonly readText: (path: string) => string | undefined;
  readonly byteSize: (path: string) => number;
  /** Read the bytes from `offset` to the end; empty when absent. */
  readonly readFrom: (path: string, offset: number) => Uint8Array;
  /** One positioned write of all bytes at `offset`; creates the file. */
  readonly writeAt: (path: string, offset: number, bytes: Uint8Array) => void;
  /** Flush the named file to stable storage. */
  readonly sync: (path: string) => void;
  /** Truncate the file to `length` bytes. */
  readonly truncateTo: (path: string, length: number) => void;
  /** Exclusive create (`wx`); false when the path already exists. */
  readonly tryCreate: (path: string, text: string) => boolean;
  readonly remove: (path: string) => void;
  /** One atomic same-directory temp + flush + 0600 rename over `path`. */
  readonly writeSnapshotAtomically: (path: string, text: string) => void;
  /** Append one line and flush; the adapter applies the 0600 mode. */
  readonly appendLine: (path: string, line: string) => void;
  /** The directory mode bits, or `undefined` when absent. */
  readonly directoryMode: (path: string) => number | undefined;
  /** Create the directory (recursively) with the 0700 creation matrix. */
  readonly ensurePrivateDirectory: (path: string) => void;
  /** Whether a process id names a live process. */
  readonly isProcessAlive: (pid: number) => boolean;
  /**
   * The host's process start instant in milliseconds for a live pid, or
   * `undefined` when the capability cannot observe it (TDR-0095 D-1.8).
   * Optional: an edge lacking it reads a live lock as unidentified rather than
   * asserting its staleness.
   */
  readonly processStartTimeMs?: (pid: number) => number | undefined;
  /** This process's id and start instant, injected so core reads neither. */
  readonly processId: () => number;
  readonly processStartMs: () => number;
  /** Signal one process; true when the signal was delivered. */
  readonly signalProcess: (pid: number, signal: "SIGTERM" | "SIGINT") => boolean;
  /** Resolve on the next SIGTERM/SIGINT; the adapter owns the subscription. */
  readonly waitForStopSignal: () => Promise<void>;
  /** The injected clock. */
  readonly now: () => number;
};

/** One connection over the injected service transport (a raw byte pipe). */
export type StateServiceConnectionPort = {
  readonly id: string;
  readonly write: (bytes: Uint8Array) => void;
  readonly onBytes: (handler: (bytes: Uint8Array) => void) => void;
  readonly onClose: (handler: () => void) => void;
  readonly close: () => void;
};

/** The local-only socket transport the server listens on and clients connect to. */
export type StateServiceTransportPort = {
  readonly listen: (
    onConnection: (connection: StateServiceConnectionPort) => void,
  ) => Promise<void>;
  readonly connect: () => Promise<StateServiceConnectionPort>;
  readonly close: () => Promise<void>;
};

/** The single-instance lock record (liveness-first, DEC-02). */
export type StateServiceLockRecord = {
  readonly token: string;
  readonly pid: number;
  readonly processStartMs: number;
  readonly buildId: string;
  readonly acquiredAtMs: number;
  /** The scope digest of the project root the holder serves (TDR-0095 D-1.8). */
  readonly scope?: string;
};

/** One identity record written for a gating write (AC-13). */
export type StateServiceAuditEntry = {
  readonly atMs: number;
  readonly operation: StateServiceOperation;
  readonly root: string;
  readonly requestId: number;
  readonly client: StateServiceClientIdentity;
};

/* -------------------------- client transport ----------------------------- */

/**
 * One synchronous client exchange (GH-489 API-4): the caller hands the
 * length-prefixed `hello` frame and the `request` frame, both already encoded by
 * the core codec, and receives the two reply frame buffers in order
 * (`hello-reply`, then the request's response or refusal).
 *
 * The adapter edge owns the connection; the core client owns the codec, the
 * hello negotiation and the monotone ids. A transport that loses an
 * acknowledgement throws, so the client can retry an append with the SAME
 * (client instance, request id).
 */
export type StateServiceClientExchange = {
  readonly hello: Uint8Array;
  readonly request: Uint8Array;
};

/** The injected synchronous local client transport. */
export type StateServiceClientTransportPort = {
  readonly exchange: (input: StateServiceClientExchange) => readonly Uint8Array[];
};
