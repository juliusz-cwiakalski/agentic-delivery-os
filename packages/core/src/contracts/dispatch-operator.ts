/**
 * The typed dispatch operator surface (GH-354 F-1..F-7, API-1..API-12,
 * DM-1..DM-7; TDR-0058).
 *
 * Four read queries over the delivered durable lane record plus the two new
 * read sources: the per-ref, per-stream harness-stdout artifact family and the
 * capability-gated transcript read. Types, closed vocabularies, and declared
 * bounds only — the queries themselves are pure functions in the app and
 * domain tiers, and every I/O edge is injected.
 */
import type {
  DispatchEligibleAt,
  DispatchLaneOwner,
  DispatchLanePushVerdict,
  DispatchLaneRecord,
  DispatchLaneSeats,
  DispatchLaneState,
  DispatchPushRecordableCause,
  DispatchStopCause,
  DispatchStopParkReason,
  DispatchSeatBindingCounts,
  DispatchSeatBindingEntry,
  DispatchSeatBindingTruncation,
  DispatchSeatBindingWalkTruncation,
  DispatchSwitchedFact,
  DispatchToken,
  SeatBindingBasis,
} from "./dispatch.js";
import type { HarnessKind, HarnessOutcome, HarnessVersionWindowOrigin } from "./harness.js";
import type { ProviderObservationSummary } from "./provider.js";
import type { CapsuleDisclosure } from "./capsule.js";

/* ------------------------------------------------------------------------- */
/* The query family.                                                         */
/* ------------------------------------------------------------------------- */

/** The four query discriminators, each a single `data.query` value (DM-5). */
export const DISPATCH_OPERATOR_QUERIES = [
  "status",
  "log",
  "is-delivering",
  "last-message",
] as const;

export type DispatchOperatorQuery = (typeof DISPATCH_OPERATOR_QUERIES)[number];

/** The operator-visible marker names derived from the lane state (DM-1). */
export const DISPATCH_OPERATOR_MARKERS = ["active", "terminal", "absent"] as const;

export type DispatchOperatorMarker = (typeof DISPATCH_OPERATOR_MARKERS)[number];

/** The closed advisory owner-probe verdicts (API-10, DM-4). */
export const DISPATCH_PROBE_VERDICTS = ["live", "dead", "unknown"] as const;

export type DispatchProbeVerdict = (typeof DISPATCH_PROBE_VERDICTS)[number];

/** The reported probe value: a verdict plus the absent-ref `not-applicable`. */
export const DISPATCH_OPERATOR_PROBE_VALUES = [
  ...DISPATCH_PROBE_VERDICTS,
  "not-applicable",
] as const;

export type DispatchOperatorProbe = (typeof DISPATCH_OPERATOR_PROBE_VALUES)[number];

/** The declared start-instant tolerance (the shell's own PID-reuse guard). */
export const DISPATCH_PROBE_TOLERANCE_MS = 5000 as const;

/** The declared bound on one ref-less `is-delivering` answer's ref list. */
export const DISPATCH_MAX_DELIVERING_REFS = 20 as const;

/* ------------------------------------------------------------------------- */
/* The declared bounds (DM-6, TDR-0058 C-1).                                 */
/* ------------------------------------------------------------------------- */

/** The tail default and the accepted canonical-decimal range. */
export const DISPATCH_LOG_TAIL_DEFAULT = 50 as const;
export const DISPATCH_LOG_TAIL_MIN = 1 as const;
export const DISPATCH_LOG_TAIL_MAX = 500 as const;
/** The canonical decimal form: no sign, no whitespace, no leading zero. */
export const DISPATCH_LOG_TAIL_PATTERN = "[1-9][0-9]*" as const;

/** The log output's own human bounds (never the attempts constants). */
export const DISPATCH_LOG_MAX_HUMAN_LINES = 200 as const;
export const DISPATCH_LOG_MAX_HUMAN_BYTES = 32768 as const;

/** The artifact family: one directory per ref, one file per stream segment. */
export const DISPATCH_LOG_DIRECTORY_PREFIX = "dispatch-logs" as const;
export const DISPATCH_LOG_FILE_CAP_BYTES = 1048576 as const;
export const DISPATCH_LOG_RETAINED_FILES = 2 as const;
export const DISPATCH_LOG_FAMILY_BYTES = DISPATCH_LOG_FILE_CAP_BYTES * DISPATCH_LOG_RETAINED_FILES;
/** The closed stream kinds a streaming adapter opens (API-8). */
export const DISPATCH_LOG_STREAM_KINDS = ["spawn", "resume", "deliver"] as const;
export type DispatchLogStreamKind = (typeof DISPATCH_LOG_STREAM_KINDS)[number];

/**
 * The declared stream ordinal of each stream kind.
 *
 * It is a property of the kind (not a shared counter), so two streams of one
 * attempt and iteration at one recorded instant cannot collide on one name and
 * lexical order still equals creation order.
 */
export const DISPATCH_LOG_STREAM_ORDINALS: Readonly<Record<DispatchLogStreamKind, number>> = {
  spawn: 1,
  resume: 2,
  deliver: 3,
};

/** Zero-padded width of the segment ordinal in a file name. */
export const DISPATCH_LOG_SEGMENT_WIDTH = 4 as const;
/** Zero-padded width of the per-stream ordinal in a file name. */
export const DISPATCH_LOG_STREAM_WIDTH = 2 as const;

/** The closed `log` absence reasons (DEC-5, DM-7). */
export const DISPATCH_LOG_REASONS = ["no-log", "unreadable"] as const;
export type DispatchLogReason = (typeof DISPATCH_LOG_REASONS)[number];

/** The closed `last-message` absence ladder, in its declared order (DEC-4). */
export const DISPATCH_MESSAGE_REASONS = [
  "no-lane",
  "capability-gap",
  "session-unknown",
  "no-message",
  "unreadable",
] as const;
export type DispatchMessageReason = (typeof DISPATCH_MESSAGE_REASONS)[number];

/** The transcript read's own storage bound (never the 512-character message bound). */
export const DISPATCH_TRANSCRIPT_READ_CAP_CHARS = 262144 as const;

/* ------------------------------------------------------------------------- */
/* The payloads (DM-5, API-1..API-4).                                        */
/* ------------------------------------------------------------------------- */

/** One truncation fact: exactly one per binding bound (API-2, NFR-3). */
export type DispatchOperatorTruncation = {
  readonly scope: "tail" | "bytes";
  readonly bound: number;
  readonly omittedLines: number;
};

/** One truncation fact over the bounded `is-delivering` ref list. */
export type DispatchOperatorRefsTruncation = {
  readonly bound: number;
  readonly omitted: number;
};

/** The lane facts a `status` answer carries; a projection, never a new record. */
export type DispatchOperatorLaneFacts = {
  readonly attemptId: string;
  readonly harness: HarnessKind;
  readonly iterationOrdinal: number;
  readonly restartsConsumed: number;
  readonly ownerStartedAt: string;
  readonly lastToken?: DispatchToken;
  readonly lastOutcome?: HarnessOutcome;
  readonly recordedAt: string;
};

/** The additive park fact on a `status` answer (GH-413 DM-3). */
export type DispatchStatusParkFact = {
  readonly cause: string;
  readonly until?: string;
  readonly stoppedAt?: string;
  readonly preservation?: string;
};

/**
 * The additive gate-stop fact on a `status` answer (GH-596 API-03, DEC-01):
 * projected from the newest lane record that carries a stop cause and stop
 * reason. `eligibleAt` is present only for an environmental stop; a pre-change
 * record yields no fact at all.
 */
export type DispatchStatusGateStopFact = {
  readonly cause: DispatchStopCause;
  readonly parkReason: DispatchStopParkReason;
  readonly eligibleAt?: DispatchEligibleAt;
  readonly readmissionCount: number;
};

/**
 * The additive lane-push fact on a `status` answer (GH-416 DM-3), carried
 * verbatim from the newest matching lane-push record: the verdict, branch, and
 * head the lane pushed, the instant it was recorded, and the closed cause when
 * the verdict is `failed`. A recorded snapshot, never a live equality claim.
 */
export type DispatchStatusLanePushFact = {
  readonly verdict: DispatchLanePushVerdict;
  readonly branch: string;
  readonly head: string;
  readonly cause?: DispatchPushRecordableCause;
  readonly recordedAt: string;
};

/**
 * The additive `sessionActivity` fact on a `status` answer (GH-426 DM-2,
 * DEC-6): the closed activity state derived from the recorded session row's
 * run-lifecycle columns, and the run instant the store published echoed
 * verbatim. `lastActivityAt` is the in-flight run's start when `working`, the
 * published end when `idle`, and `null` when `unknown` or when no run has
 * started. Identifiers, one closed token, and at most one instant only.
 */
export const DISPATCH_SESSION_ACTIVITY_STATES = ["working", "idle", "unknown"] as const;

export type DispatchSessionActivityState = (typeof DISPATCH_SESSION_ACTIVITY_STATES)[number];

export type DispatchSessionActivity = {
  readonly state: DispatchSessionActivityState;
  readonly lastActivityAt: string | null;
};

/**
 * The live verification a read surface answers (GH-422 DM-8, DEC-8): the same
 * comparison the recorded pass makes, computed at read time over the lane's
 * binding set (or the set resolved from the current configuration) and the one
 * declared identity-only projection. Nothing is appended, and the disclosed
 * `basis` says which source was compared against. The entries reuse EVT-1's
 * 64-entry bound and its counted `truncation`.
 */
export type DispatchSeatVerification = {
  readonly basis: SeatBindingBasis;
  readonly verifiedAt?: string;
  readonly counts: DispatchSeatBindingCounts;
  readonly entries: readonly DispatchSeatBindingEntry[];
  readonly truncation?: DispatchSeatBindingTruncation;
  /**
   * The identity-only walk's counted cut (GH-422 DEC-16's fourth boundary):
   * present only when the read that produced these entries reached its bound,
   * so a partial classification is never presented as the whole lane.
   */
  readonly walkTruncation?: DispatchSeatBindingWalkTruncation;
};

/**
 * One lane's seat facts for the operator read (GH-422 DM-8): the bounded seat
 * list and, when the comparison could be made, the live verification. A lane
 * with neither a recorded set nor a recorded nomination answers no fact at all.
 */
export type DispatchSeatFacts = {
  readonly seats?: DispatchLaneSeats;
  readonly seatVerification?: DispatchSeatVerification;
};

/**
 * The injected seat-facts resolver (GH-422 DM-8): one bounded projection read
 * computed at read time, zero appends. The composition supplies it because the
 * store projection, the current configuration and the clock are its facts.
 */
export type DispatchSeatFactsPort = (input: {
  readonly record: DispatchLaneRecord | undefined;
}) => DispatchSeatFacts | undefined;

/** `dispatch status <ref>` (API-1). */
export type DispatchStatusData = {
  readonly query: "status";
  readonly ref: string;
  readonly repository: string;
  readonly delivering: boolean;
  readonly stale: boolean;
  readonly marker: DispatchOperatorMarker;
  readonly probe: DispatchOperatorProbe;
  readonly pid: number | null;
  readonly sessionId: string | null;
  readonly lane: DispatchOperatorLaneFacts | null;
  /**
   * The lane's worktree path (GH-404 F-7, DM-1), carried additively from the
   * lane record's own field. Absent renders exactly as today — the
   * classified absence for pre-change records and disable-worktrees lanes
   * (DEC-8); no member is minted for a context-less lane.
   */
  readonly worktreePath?: string;
  /**
   * Whether the lane's branch is behind its comparison base (GH-412 DM-7):
   * present exactly when computable, absent and byte-identical otherwise.
   */
  readonly behind?: boolean;
  /** The nominated provider profile carried from the lane record (GH-420 API-09). */
  readonly providerProfile?: string;
  /** The additive bounded provider observation summary joined from the ledger (GH-420 API-09). */
  readonly providerObservation?: ProviderObservationSummary;
  /** The open park's additive fact (GH-413 DM-3); absent when no park stands. */
  readonly park?: DispatchStatusParkFact;
  /** GH-596: the newest lane record's additive gate-stop fact; absent pre-change. */
  readonly gateStop?: DispatchStatusGateStopFact;
  /** The lane's own push fact (GH-416 DM-3); absent when none stands. */
  readonly lanePush?: DispatchStatusLanePushFact;
  /**
   * The binding set the lane is read against (GH-422 DM-8): the record's own
   * set, or the set resolved from the current configuration for a pre-change
   * lane. Absent — never empty, never a zero count — when the lane carries
   * neither.
   */
  readonly seats?: DispatchLaneSeats;
  /** The live comparison (GH-422 DM-8); absent when no set could be compared. */
  readonly seatVerification?: DispatchSeatVerification;
  /**
   * The lane's session activity (GH-426 DM-2, DEC-6): the discriminator that
   * tells a lane working without its wrapper from one that has stopped. Absent
   * for an absent reference; present with `unknown` when the capability is
   * declared absent, the store is unreadable, the session is unknown, or the
   * row carries no run-lifecycle columns. `lastActivityAt` is the in-flight
   * run's start when `working`, the published end when `idle`, and `null` when
   * `unknown` or when no run has started. Additive and optional: every
   * delivered member and human line stays byte-identical when the fact is
   * absent or `unknown`.
   */
  readonly sessionActivity?: DispatchSessionActivity;
  /**
   * The effective version window the lane was admitted under and its origin
   * (GH-480; TDR-0091). Additive and optional: carried from the lane record,
   * absent on a pre-change lane and never an envelope member.
   */
  readonly versionWindow?: readonly string[];
  readonly versionWindowOrigin?: HarnessVersionWindowOrigin;
  /**
   * The additive switched fact (GH-421 AC-08): present exactly when the
   * newest lane record carries an open seat switch, naming the current
   * effective seats. Absent renders byte-identically to the pre-change output.
   */
  readonly switched?: DispatchSwitchedFact;
};

/** `dispatch log <ref> [--tail <n>]` (API-2). */
export type DispatchLogData = {
  readonly query: "log";
  readonly ref: string;
  readonly available: boolean;
  readonly reason?: DispatchLogReason;
  readonly tail: number;
  readonly lines: readonly string[];
  readonly truncation?: DispatchOperatorTruncation;
};

/** `dispatch is-delivering [<ref>]` (API-3). */
export type DispatchDeliveringData = {
  readonly query: "is-delivering";
  readonly delivering: boolean;
  readonly repository: string;
  readonly ref: string | null;
  readonly refs?: readonly string[];
  readonly truncation?: DispatchOperatorRefsTruncation;
};

/** `dispatch last-message <ref>` (API-4). */
export type DispatchLastMessageData = {
  readonly query: "last-message";
  readonly ref: string;
  readonly available: boolean;
  readonly final: boolean;
  readonly reason?: DispatchMessageReason;
  readonly message: string | null;
  readonly truncated: boolean;
  readonly recordedAt: string | null;
};

/**
 * The closed operator stop-cause set (GH-557 API-1): `peak-window` keeps the
 * delivered grammar (a required canonical declared end), `owner-hold` declares
 * no end and is released only by the operator's resume, and `maintenance`
 * requires the declared end. The GH-596 `DispatchStopCause` gate-stop union
 * stays separate; this is the `dispatch stop` command grammar's own vocabulary.
 */
export const DISPATCH_OPERATOR_STOP_CAUSES = ["peak-window", "owner-hold", "maintenance"] as const;

export type DispatchOperatorStopCause = (typeof DISPATCH_OPERATOR_STOP_CAUSES)[number];

/** `dispatch stop <ref> --cause <cause> [--until <iso>]` (GH-413 DM-8; GH-557 widens the cause). */
export type DispatchStopData = {
  readonly query: "stop";
  readonly ref: string;
  readonly cause: DispatchOperatorStopCause;
  /** The declared end; present exactly on the expiry-carrying causes. */
  readonly until?: string;
  readonly episodeId: string;
  readonly preservation: "preserved" | "session-state-not-preserved";
  /**
   * The non-gating disclosure of the pause-frame append (GH-557 AC-06);
   * present only when a producer port is wired and the park cause is a
   * lane-episode cause. Absent keeps every delivered member and render
   * unchanged.
   */
  readonly capsule?: CapsuleDisclosure;
};

/** The closed per-lane outcome set of one `--all` report (GH-557 AC-03). */
export const DISPATCH_STOP_ALL_LANE_OUTCOMES = [
  "parked",
  "commit-in-flight",
  "harness-cannot-preserve",
  "refused",
] as const;

export type DispatchStopAllLaneOutcome = (typeof DISPATCH_STOP_ALL_LANE_OUTCOMES)[number];

/** One live lane's decision in a `--all` report (GH-557 AC-03). */
export type DispatchStopAllLaneReport = {
  readonly ref: string;
  readonly outcome: DispatchStopAllLaneOutcome;
  /** The parked episode identity; present exactly on `parked`. */
  readonly episodeId?: string;
  /** The delivered refusal summary; present exactly on `refused`. */
  readonly detail?: string;
  /**
   * The non-gating pause-frame append disclosure (GH-557 AC-06), carried from
   * the stopped lane's outcome; absent when no frame producer ran.
   */
  readonly capsule?: CapsuleDisclosure;
};

/**
 * `dispatch stop --all --cause <cause> [--until <iso>]` (GH-557 AC-03): the
 * per-lane decision record. Decisions complete for every live lane before any
 * signal, so nothing is signalled that the report says is running.
 */
export type DispatchStopAllData = {
  readonly query: "stop";
  readonly all: true;
  readonly cause: DispatchOperatorStopCause;
  /** The declared end; present exactly on the expiry-carrying causes. */
  readonly until?: string;
  readonly lanes: readonly DispatchStopAllLaneReport[];
};

/** Any operator answer payload; the `query` member is the only discriminator. */
export type DispatchOperatorData =
  | DispatchStatusData
  | DispatchLogData
  | DispatchDeliveringData
  | DispatchLastMessageData
  | DispatchStopData
  | DispatchStopAllData;

/* ------------------------------------------------------------------------- */
/* The injected read seams (API-8, API-9, API-10).                            */
/* ------------------------------------------------------------------------- */

/** The advisory owner-liveness probe: one verdict per recorded owner (API-10). */
export type DispatchOwnerProbe = (owner: DispatchLaneOwner) => DispatchProbeVerdict;

/** The lane state a marker is derived from; `undefined` is `absent`. */
export type DispatchMarkerState = DispatchLaneState | undefined;

/** One artifact-family file-system entry name and its byte size. */
export type DispatchLogFileEntry = {
  readonly name: string;
  readonly sizeBytes: number;
};

/**
 * The injected artifact-family filesystem edge (DM-2, §6.2).
 *
 * Every call takes an absolute path; the edge records it and refuses a path
 * outside the addressed ref's directory. The writer half refuses to modify a
 * written byte (create only, append only, remove only for retention); the read
 * half is bounded by the caller.
 */
export type DispatchLogFileSystem = {
  /** Ensure the directory exists (recursively); `false` on failure. */
  readonly ensureDirectory: (directory: string) => boolean;
  /** Create one file `0600`; `false` when it already exists or fails. */
  readonly create: (path: string) => boolean;
  /** Append text to an existing file (one `O_APPEND` write); `false` on failure. */
  readonly append: (path: string, text: string) => boolean;
  /** Remove one file (retention only); `false` on failure. */
  readonly remove: (path: string) => boolean;
  /** The current byte size, or `undefined` when it cannot be read. */
  readonly size: (path: string) => number | undefined;
  /** The file mode, or `undefined` when it cannot be read. */
  readonly mode: (path: string) => number | undefined;
  /** The names inside one directory, or `undefined` when it cannot be listed. */
  readonly list: (directory: string) => readonly DispatchLogFileEntry[] | undefined;
  /** Whether a path exists (the `no-log` / `unreadable` distinction). */
  readonly exists: (path: string) => boolean;
  /** The file's text, or `undefined` when it cannot be read. */
  readonly read: (path: string) => string | undefined;
};
