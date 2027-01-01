/**
 * The operator lane-view read (GH-354 F-1, F-3; API-1, API-3, API-6, API-10,
 * API-11; DM-1, DM-7; DEC-2, DEC-5, DEC-7).
 *
 * ONE bounded retained-window read of the delivered `dispatch.lane` ledger,
 * filtered to the resolved repository BEFORE the newest-per-ref fold, joined
 * with the injected advisory probe. Nothing is appended, repaired, or cleared,
 * and a failed store read keeps the store's own typed `state.*` identity so the
 * query can never fabricate `absent` or `false`.
 *
 * The composition edge resolves the checkout identity with persistence
 * DISABLED, so no checkout marker is created here.
 */
import type {
  DispatchDeliveringData,
  DispatchLaneRecord,
  DispatchOwnerProbe,
  DispatchProbeVerdict,
  DispatchSeatFactsPort,
  DispatchStatusData,
  DispatchTranscriptRead,
  DispatchStatusLanePushFact,
  DispatchStatusParkFact,
  QueueParkRecord,
  StateStorePort,
} from "#contracts";
import { lanePushFactOf, newestLanePushForAttempt } from "../domain/dispatch-lane-push.js";
import {
  buildRefDeliveringData,
  buildRepositoryDeliveringData,
  buildStatusData,
  operatorLaneFor,
  operatorLanesInRepository,
  sessionActivityOf,
} from "../domain/dispatch-operator-view.js";
import { runObservationOf } from "../domain/dispatch-resume-observation.js";
import { readDispatchLanePushes, readDispatchLanes } from "./dispatch-ledger.js";
import { readQueueParks } from "./queue.js";

/** The store-read failure the query refuses with: the store's own identity. */
export type OperatorLaneReadFailure = {
  readonly ok: false;
  readonly code: string;
  readonly path: string;
};

/**
 * The ref-keyed worktree-path join source (GH-404 F-7, DM-1; TC-SURFACES-002):
 * the NEWEST dispatch.lane record per (repository, ref) — the store is
 * project-scoped, so the repository dimension is the store's own — folded over
 * the bounded retained-window read this module already owns. A context-less
 * record (pre-change, disable-worktrees — DEC-8) contributes nothing: absence
 * is the join's classified absence, and the join contributes paths to EXISTING
 * surface rows only, never mints rows. The path value is the record's own
 * field, carried verbatim (one bound, reused).
 */
const dispatchLaneJoinKey = (repository: string, ref: string): string => `${repository}|${ref}`;

export const newestDispatchLaneWorktreePaths = (
  records: readonly DispatchLaneRecord[],
): Readonly<Record<string, string>> => {
  const paths: Record<string, string> = {};
  for (const record of records) {
    const key = dispatchLaneJoinKey(record.repository, record.ref);
    // The NEWEST record decides (review F-7): a newer context-less record
    // supersedes an older path.
    if (record.worktreePath === undefined) delete paths[key];
    else paths[key] = record.worktreePath;
  }
  return paths;
};

export type OperatorStatusRead =
  | { readonly ok: true; readonly data: DispatchStatusData }
  | OperatorLaneReadFailure;

export type OperatorDeliveringRead =
  | { readonly ok: true; readonly data: DispatchDeliveringData }
  | OperatorLaneReadFailure;

/** The probe verdict for one record, or `undefined` when there is no record. */
const probed = (
  probe: DispatchOwnerProbe,
  record: DispatchLaneRecord | undefined,
): DispatchProbeVerdict | undefined => (record === undefined ? undefined : probe(record.owner));

/** The lane park causes the status surface reports (GH-421 AC-09 extends peak-window). */
const STATUS_PARK_FACT_CAUSES: readonly string[] = [
  "peak-window",
  "quota-exhausted",
  "balance-below-floor",
  // GH-557 AC-02: the stop causes render beside the delivered ones with none
  // removed; an owner-hold park's absent `until` stays an honest absence.
  "owner-hold",
  "maintenance",
];

/** The latest open park for the ref, projected as the additive fact. */
export const dispatchStatusParkFact = (
  parks: readonly QueueParkRecord[],
  ref: string,
): DispatchStatusParkFact | undefined => {
  for (let index = parks.length - 1; index >= 0; index -= 1) {
    const park = parks[index];
    if (park === undefined || park.ref !== ref || !STATUS_PARK_FACT_CAUSES.includes(park.cause)) {
      continue;
    }
    if (park.recoveryState !== "parked" && park.recoveryState !== "clear-observed") {
      return undefined;
    }
    return {
      cause: park.cause,
      ...(park.until === undefined ? {} : { until: park.until }),
      ...(park.stoppedAt === undefined ? {} : { stoppedAt: park.stoppedAt }),
      ...(park.preservation === undefined ? {} : { preservation: park.preservation }),
    };
  }
  return undefined;
};

/**
 * `dispatch status <ref>` — one bounded lane read, one bounded park read, one
 * additional bounded lane-push read (NFR-3, DEC-3), then the fold.
 */
export const readOperatorStatus = async (input: {
  readonly store: StateStorePort;
  readonly repository: string;
  readonly ref: string;
  readonly probe: DispatchOwnerProbe;
  /** GH-412: the bounded behind resolver, over the already-read lane records. */
  readonly readBehind?: (input: {
    readonly records: readonly DispatchLaneRecord[];
    readonly record: DispatchLaneRecord;
  }) => Promise<boolean | undefined>;
  /**
   * GH-422 DM-8, DEC-8: the live seat read, computed at read time over one
   * bounded identity-only projection and appended nowhere. Supplied by the
   * composition, which owns the store projection, the current configuration and
   * the clock; absent keeps every delivered answer byte-identical.
   */
  readonly seatFacts?: DispatchSeatFactsPort;
  /**
   * GH-426 DM-2, DEC-6: the run-lifecycle read over the delivered
   * `session-introspection` family. Taken only when the addressed lane carries a
   * session identity AND the harness declares the capability — the gate
   * precedes the read, so an absent member keeps every delivered answer
   * byte-identical and costs zero reads.
   */
  readonly sessionActivityRead?: DispatchTranscriptRead;
  /** GH-426: the adapter's declared `session-introspection` support, as data. */
  readonly supportsSessionIntrospection?: (kind: DispatchLaneRecord["harnessKind"]) => boolean;
}): Promise<OperatorStatusRead> => {
  const read = readDispatchLanes(input.store);
  if (!read.ok) return { ok: false, code: read.code, path: read.path };
  const record = operatorLaneFor(read.records, input.repository, input.ref);
  const seatFacts = input.seatFacts?.({ record });
  const parks = readQueueParks(input.store);
  const park = parks.ok
    ? dispatchStatusParkFact(
        parks.records.filter(
          (candidate) =>
            candidate.repository === undefined || candidate.repository === input.repository,
        ),
        input.ref,
      )
    : undefined;
  // The lane's own push fact (GH-416 DM-3): one additional bounded read of the
  // lane-push family, matched on the addressed lane's exact attempt identity.
  // An unreadable family, no lane, and a foreign attempt each answer absence.
  const lanePushes = readDispatchLanePushes(input.store);
  const lanePushRecord =
    lanePushes.ok && record !== undefined
      ? newestLanePushForAttempt(lanePushes.records, input.repository, record.attemptId)
      : undefined;
  const lanePush: DispatchStatusLanePushFact | undefined =
    lanePushRecord === undefined ? undefined : lanePushFactOf(lanePushRecord);
  const behind =
    input.readBehind === undefined || record === undefined
      ? undefined
      : await input.readBehind({ records: read.records, record });
  // GH-426 DM-2: one gated bounded read of the recorded session's run columns.
  // The gate (an identity and a declared capability) is evaluated BEFORE any
  // read; the fact is absent when either fails, and `unknown` when the read
  // cannot answer. The state-store read budget is untouched: this is the
  // introspection seam, not a state-store read.
  const sessionActivityRead = input.sessionActivityRead;
  // An uncomposed capability FAILS CLOSED: the fact is produced only when the
  // composition declares the capability for this lane's harness (the posture
  // battery's zero-transcript-call pin depends on it).
  const capabilityDeclared =
    record === undefined
      ? false
      : input.supportsSessionIntrospection?.(record.harnessKind) === true;
  const sessionActivity =
    record === undefined ||
    record.sessionId.length === 0 ||
    sessionActivityRead === undefined ||
    !capabilityDeclared
      ? undefined
      : await (async () => {
          try {
            const result = await sessionActivityRead({
              harnessKind: record.harnessKind,
              sessionId: record.sessionId,
              ref: input.ref,
            });
            const observation = runObservationOf(result);
            return sessionActivityOf({
              sessionId: record.sessionId,
              readable: observation.readable,
              run: observation.readable ? observation.run : null,
              ...(observation.readable && observation.neverStarted === true
                ? { neverStarted: true }
                : {}),
            });
          } catch {
            return sessionActivityOf({
              sessionId: record.sessionId,
              readable: false,
              run: null,
            });
          }
        })();
  return {
    ok: true,
    data: buildStatusData({
      ref: input.ref,
      repository: input.repository,
      record,
      probe: probed(input.probe, record),
      ...(park === undefined ? {} : { park }),
      ...(lanePush === undefined ? {} : { lanePush }),
      ...(behind === undefined ? {} : { behind }),
      ...(seatFacts?.seats === undefined ? {} : { seats: seatFacts.seats }),
      ...(seatFacts?.seatVerification === undefined
        ? {}
        : { seatVerification: seatFacts.seatVerification }),
      ...(sessionActivity === undefined ? {} : { sessionActivity }),
    }),
  };
};

/**
 * `dispatch is-delivering [<ref>]` — both admissible forms over the same single
 * bounded read. The ref-less form lists only active, non-stale refs of the
 * resolved repository, in a deterministic ref order.
 */
export const readOperatorDelivering = (input: {
  readonly store: StateStorePort;
  readonly repository: string;
  readonly ref?: string;
  readonly probe: DispatchOwnerProbe;
}): OperatorDeliveringRead => {
  const read = readDispatchLanes(input.store);
  if (!read.ok) return { ok: false, code: read.code, path: read.path };
  if (input.ref !== undefined) {
    const record = operatorLaneFor(read.records, input.repository, input.ref);
    return {
      ok: true,
      data: buildRefDeliveringData({
        ref: input.ref,
        repository: input.repository,
        record,
        probe: probed(input.probe, record),
      }),
    };
  }
  const refs: string[] = [];
  for (const record of operatorLanesInRepository(read.records, input.repository)) {
    if (record.state !== "active") continue;
    if (input.probe(record.owner) === "dead") continue;
    refs.push(record.ref);
  }
  return { ok: true, data: buildRepositoryDeliveringData({ repository: input.repository, refs }) };
};
