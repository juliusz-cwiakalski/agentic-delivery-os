/**
 * The dispatch lane resolver (GH-347 F-3, API-3; DEC-3; TDR-0049).
 *
 * One function resolves "the lane for this ref": the newest recorded lane that
 * carries a session identity, among the dispatch-owned `dispatch.lane` records
 * (any state — a recorded `pr-open` attempt is resumable) and the daemon lanes
 * in the delivered resumable states (`delivering`, `detached`, `preempted`).
 *
 * The daemon family never reads or writes the dispatch lane; this module only
 * reads both kinds through their delivered readers. A ref with no lane resolves
 * `undefined` — the classified "no lane" state, never a fabricated one.
 */
import {
  type DispatchDelay,
  type DispatchLaneFacts,
  type DispatchLaneRecord,
  HARNESS_KINDS,
  type HarnessKind,
  QUEUE_DEFAULT_LEASE_TTL_MS,
  type StateFailureCode,
  type StateStorePort,
} from "#contracts";
import { readDaemonLanes } from "./daemon.js";
import { latestDispatchLaneFor, readDispatchLanes } from "./dispatch-ledger.js";

/** The delivered daemon states a resume may attach to (DEC-3). */
export const DISPATCH_RESUMABLE_DAEMON_STATES = ["delivering", "detached", "preempted"] as const;

export type DispatchLaneResolutionInput = {
  readonly ref: string;
  /** The harness kind a daemon lane defaults to when it records none. */
  readonly defaultHarnessKind: HarnessKind;
  /** The checkout root a resolved handle carries. */
  readonly treeRoot: string;
  /** The completed phase identifiers (the resume position), injected as data. */
  readonly completedPhases: (ref: string) => readonly string[];
  /** The persisted restart total for the ref, read at resolution time. */
  readonly restartCount: (ref: string) => number;
  /** The adapter's declared resume-injection capability, injected as data. */
  readonly supportsResumeInjection: (kind: HarnessKind) => boolean;
  /** GH-585: the one injected claim-fence delay for bounded ledger-read retry. */
  readonly delay?: DispatchDelay;
  /** GH-585: the retry budget; defaults to the queue lease TTL (90 000 ms). */
  readonly ttlMs?: number;
};

const isRetryableLaneReadCode = (
  code: StateFailureCode,
): code is "state.store.torn" | "state.lock.busy" =>
  code === "state.store.torn" || code === "state.lock.busy";

type Candidate = {
  readonly sessionId: string;
  readonly harnessKind: HarnessKind;
  readonly recordedAt: string;
  /** The dispatch-owned lane wins a recordedAt tie (append-latest semantics). */
  readonly dispatchOwned: boolean;
};

const newer = (left: Candidate, right: Candidate): Candidate => {
  const leftAt = Date.parse(left.recordedAt);
  const rightAt = Date.parse(right.recordedAt);
  if (Number.isNaN(leftAt) || Number.isNaN(rightAt)) return left;
  if (leftAt !== rightAt) return leftAt > rightAt ? left : right;
  return left.dispatchOwned ? left : right;
};

const dispatchCandidate = (record: DispatchLaneRecord): Candidate => ({
  sessionId: record.sessionId,
  harnessKind: record.harnessKind,
  recordedAt: record.recordedAt,
  dispatchOwned: true,
});

/**
 * Resolve the lane for a ref, or the classified absence.
 *
 * The two readers are consulted independently; a non-retryable unreadable
 * ledger still resolves `undefined` (the same "no lane" outcome) so a resume
 * never fabricates a session from a partial read. GH-585: a transient
 * `state.store.torn` or `state.lock.busy` read is retried through the injected
 * `claim-fence` delay within the queue lease TTL; a tear outliving the budget
 * returns a typed `state.*` failure, never the "no lane" answer.
 */
export const resolveDispatchLane = async (
  store: StateStorePort,
  input: DispatchLaneResolutionInput,
): Promise<
  | DispatchLaneFacts
  | undefined
  | {
      readonly ok: false;
      readonly kind: "state";
      readonly code: "state.store.torn" | "state.lock.busy";
      readonly summary: string;
    }
> => {
  const candidates: Candidate[] = [];
  const budgetMs = input.ttlMs ?? QUEUE_DEFAULT_LEASE_TTL_MS;
  let waitedMs = 0;
  const readWithRetry = async <T>(
    read: () =>
      | { readonly ok: true; readonly records: readonly T[] }
      | { readonly ok: false; readonly code: StateFailureCode },
  ): Promise<
    | { readonly ok: true; readonly records: readonly T[] }
    | { readonly ok: false; readonly ignored: true }
    | {
        readonly ok: false;
        readonly failed: true;
        readonly code: "state.store.torn" | "state.lock.busy";
      }
  > => {
    for (;;) {
      const result = read();
      if (result.ok) return result;
      if (!isRetryableLaneReadCode(result.code)) return { ok: false, ignored: true };
      const remaining = budgetMs - waitedMs;
      if (remaining <= 0) return { ok: false, failed: true, code: result.code };
      const step = Math.min(1_000, remaining);
      await (input.delay === undefined
        ? Promise.resolve()
        : input.delay(step, "claim-fence"));
      waitedMs += step;
    }
  };

  const dispatchLanes = await readWithRetry(() => readDispatchLanes(store));
  if (!dispatchLanes.ok) {
    if ("failed" in dispatchLanes) {
      return {
        ok: false,
        kind: "state",
        code: dispatchLanes.code,
        summary: `state failure (${dispatchLanes.code})`,
      };
    }
  } else {
    const latest = latestDispatchLaneFor(dispatchLanes.records, input.ref);
    if (latest !== undefined) candidates.push(dispatchCandidate(latest));
  }

  const daemonLanes = await readWithRetry(() => readDaemonLanes(store));
  if (!daemonLanes.ok) {
    if ("failed" in daemonLanes) {
      return {
        ok: false,
        kind: "state",
        code: daemonLanes.code,
        summary: `state failure (${daemonLanes.code})`,
      };
    }
  } else {
    const resumable = [...daemonLanes.records]
      .reverse()
      .find(
        (lane) =>
          lane.ref === input.ref &&
          lane.sessionId !== undefined &&
          (DISPATCH_RESUMABLE_DAEMON_STATES as readonly string[]).includes(lane.state),
      );
    if (resumable?.sessionId !== undefined) {
      const kind: HarnessKind =
        resumable.harnessKind !== undefined &&
        (HARNESS_KINDS as readonly string[]).includes(resumable.harnessKind)
          ? (resumable.harnessKind as HarnessKind)
          : input.defaultHarnessKind;
      candidates.push({
        sessionId: resumable.sessionId,
        harnessKind: kind,
        recordedAt: resumable.recordedAt,
        dispatchOwned: false,
      });
    }
  }

  const selected = candidates.reduce<Candidate | undefined>(
    (best, candidate) => (best === undefined ? candidate : newer(candidate, best)),
    undefined,
  );
  if (selected === undefined) return undefined;

  return {
    handle: {
      harnessKind: selected.harnessKind,
      sessionId: selected.sessionId,
      treeRoot: input.treeRoot,
      workItemRef: input.ref,
    },
    completedPhases: [...input.completedPhases(input.ref)],
    adapterSupportsResumeInjection: input.supportsResumeInjection(selected.harnessKind),
    restartCount: input.restartCount(input.ref),
  };
};
