/**
 * `dispatch stop` — the operator-requested bounded-grace stop (GH-413 F-9,
 * F-10; DEC-15, DEC-21; DM-8; TDR-0077).
 *
 * Grammar runs in the command definition; this module owns the running
 * predicate, the one delivered terminate call, and the complete watcher-shaped
 * episode frame written only after a confirmed terminate. It never signals
 * itself, never appends a second park, and answers the delivered
 * unmet-precondition identity when the lane is not running.
 *
 * GH-557 widens the cause to the closed operator set: `peak-window` keeps the
 * delivered expiry-carrying park, `owner-hold` parks on the delivered
 * no-expiry preemption condition, and `maintenance` parks on the
 * expiry-carrying provider-window condition at the declared end. After each
 * confirmed park of a lane-episode cause the shared pause-frame producer
 * appends exactly one `delivery.paused` frame to the parked ref's own capsule;
 * the append is non-gating and its disclosure rides beside the unchanged stop
 * outcome. Nothing is appended for a queue-entry condition park.
 */
import type {
  CapsuleDisclosure,
  CapsuleProducerPort,
  DispatchLaneRecord,
  DispatchOperatorStopCause,
  DispatchStopData,
  HarnessKind,
  HarnessSessionHandle,
  QueueParkPreservation,
  QueueParkRecord,
} from "#contracts";
import { buildCapsulePauseFrame, isCapsulePauseEpisodeCause } from "../domain/capsule.js";

/** The injected stop seams; every I/O edge is a port. */
export type DispatchStopPorts = {
  readonly resolveRepository: (ref: string) => string | undefined;
  readonly lanes: () => readonly DispatchLaneRecord[];
  readonly parks: () => readonly QueueParkRecord[];
  readonly terminate: (input: {
    readonly handle: HarnessSessionHandle;
    readonly graceMs: number;
  }) => Promise<{
    readonly ok: boolean;
    readonly terminated: boolean;
    readonly escalated?: boolean;
    readonly reaped?: boolean;
  }>;
  readonly appendPark: (record: QueueParkRecord) => boolean;
  readonly newEpisodeId: (ref: string, cause: DispatchOperatorStopCause) => string;
  /** The nominated profile's declared grace default, when the profile declares windows. */
  readonly profileGraceMsFor: (profile: string | undefined) => number | undefined;
  readonly killGraceMs: number;
  readonly mainCheckout: string;
  /**
   * The shared pause-frame producer (GH-557 AC-06): absent ports skip the
   * capsule frame with no effect on the stop outcome.
   */
  readonly capsule?: CapsuleProducerPort;
};

/** One stop outcome: the success data or the delivered classified refusal. */
export type DispatchStopOutcome =
  | { readonly ok: true; readonly data: DispatchStopData }
  | {
      readonly ok: false;
      readonly kind: "queue" | "state" | "input";
      readonly code: string;
      readonly summary?: string;
    };

/** Whether the cause parks with an operator-declared end. */
const untilCarrying = (cause: DispatchOperatorStopCause): boolean =>
  cause === "peak-window" || cause === "maintenance";

/** The newest lane record for one (repository, ref), or `undefined`. */
const newestLaneFor = (
  records: readonly DispatchLaneRecord[],
  repository: string,
  ref: string,
): DispatchLaneRecord | undefined => {
  for (let index = records.length - 1; index >= 0; index -= 1) {
    const record = records[index];
    if (record !== undefined && record.ref === ref && record.repository === repository) {
      return record;
    }
  }
  return undefined;
};

/** The latest park for one ref, or `undefined`. */
const newestParkFor = (
  records: readonly QueueParkRecord[],
  ref: string,
): QueueParkRecord | undefined => {
  for (let index = records.length - 1; index >= 0; index -= 1) {
    const record = records[index];
    if (record !== undefined && record.ref === ref) return record;
  }
  return undefined;
};

/**
 * Execute one `dispatch stop` request.
 *
 * Running means the newest lane record is `active`, carries a session identity,
 * and no open park of any cause stands for the ref (the delivered duplicate
 * invariant counts every cause). A terminal, absent, session-less, already
 * parked, or unconfirmed-terminate lane is the delivered
 * `queue.precondition.unmet` refusal; nothing is written.
 */
export const executeDispatchStop = async (
  ports: DispatchStopPorts,
  request: {
    readonly ref: string;
    readonly cause: DispatchOperatorStopCause;
    readonly until?: string;
    readonly nowIso: string;
    readonly nowMs: number;
    /**
     * The instant `--until` is validated against on an `--all` enumeration
     * (GH-557 AC-03): every lane validates the same declared end against the
     * decision instant while each lane's park is stamped from its own `nowIso`
     * / `nowMs` (RFIND-18). Absent validates against `nowMs`.
     */
    readonly validationNowMs?: number;
  },
): Promise<DispatchStopOutcome> => {
  const repository = ports.resolveRepository(request.ref);
  if (repository === undefined) {
    return {
      ok: false,
      kind: "input",
      code: "input.value.rejected",
      summary: "the repository identity is unresolvable",
    };
  }
  let normalizedUntil: string | undefined;
  if (!untilCarrying(request.cause)) {
    // The no-expiry cause refuses a declared end and never synthesizes one;
    // the grammar refuses it first, the engine keeps the same classification.
    if (request.until !== undefined) {
      return {
        ok: false,
        kind: "input",
        code: "input.value.rejected",
        summary: "until-unsupported",
      };
    }
  } else {
    const declaredEnd = request.until;
    if (typeof declaredEnd !== "string" || declaredEnd.length === 0) {
      return {
        ok: false,
        kind: "input",
        code: "input.value.rejected",
        summary: "until-required",
      };
    }
    const untilMs = Date.parse(declaredEnd);
    const canonical = Number.isFinite(untilMs) ? new Date(untilMs).toISOString() : undefined;
    const acceptedUntil =
      canonical !== undefined &&
      (declaredEnd === canonical || declaredEnd === `${canonical.slice(0, 19)}Z`);
    if (!acceptedUntil) {
      return {
        ok: false,
        kind: "input",
        code: "input.value.rejected",
        summary: "the declared end is not a canonical instant",
      };
    }
    if (untilMs <= (request.validationNowMs ?? request.nowMs)) {
      return {
        ok: false,
        kind: "input",
        code: "input.value.rejected",
        summary: "the declared end must be after the request instant",
      };
    }
    normalizedUntil = canonical;
  }
  const lane = newestLaneFor(ports.lanes(), repository, request.ref);
  if (lane === undefined) {
    return {
      ok: false,
      kind: "queue",
      code: "queue.precondition.unmet",
      summary: `ref=${request.ref}; state=absent; a stop request needs a running lane`,
    };
  }
  if (lane.state !== "active") {
    return {
      ok: false,
      kind: "queue",
      code: "queue.precondition.unmet",
      summary: `ref=${request.ref}; state=terminal; a stop request needs a running lane`,
    };
  }
  if (lane.sessionId.length === 0) {
    return {
      ok: false,
      kind: "queue",
      code: "queue.precondition.unmet",
      summary: `ref=${request.ref}; state=active-without-session; a stop request needs a running lane`,
    };
  }
  const park = newestParkFor(ports.parks(), request.ref);
  if (
    park !== undefined &&
    (park.recoveryState === "parked" || park.recoveryState === "clear-observed")
  ) {
    return {
      ok: false,
      kind: "queue",
      code: "queue.precondition.unmet",
      summary: `ref=${request.ref}; state=already-parked; cause=${park.cause}; a stop request never appends a second park`,
    };
  }
  const remainingMs =
    normalizedUntil === undefined
      ? Number.POSITIVE_INFINITY
      : Math.max(0, Date.parse(normalizedUntil) - request.nowMs);
  const profileGraceMs = ports.profileGraceMsFor(lane.providerProfile);
  const graceMs = Math.max(
    0,
    Math.min(profileGraceMs ?? ports.killGraceMs, ports.killGraceMs, remainingMs),
  );
  const handle: HarnessSessionHandle = {
    harnessKind: lane.harnessKind as HarnessKind,
    sessionId: lane.sessionId,
    treeRoot: lane.worktreePath ?? ports.mainCheckout,
    workItemRef: request.ref,
  };
  const terminated = await ports.terminate({ handle, graceMs });
  if (!terminated.ok || !terminated.terminated) {
    return {
      ok: false,
      kind: "queue",
      code: "queue.precondition.unmet",
      summary: `ref=${request.ref}; state=unconfirmed-terminate; no live exact identity matched`,
    };
  }
  // F-8: an escalated stop (TERM survived, KILLed) is not a preserved session.
  const preservation: QueueParkPreservation =
    terminated.escalated === true ? "session-state-not-preserved" : "preserved";
  const episodeId = ports.newEpisodeId(request.ref, request.cause);
  // `normalizedUntil` is declared exactly on the expiry-carrying causes, so it
  // decides the condition type without a second widening.
  const record: QueueParkRecord = {
    schema: "delivery.queue.park.v1",
    ref: request.ref,
    repository,
    cause: request.cause,
    conditionType: normalizedUntil === undefined ? "preemption" : "provider-window",
    condition:
      normalizedUntil === undefined
        ? { type: "preemption" }
        : { type: "provider-window", expiresAt: normalizedUntil },
    recheckMs: 60_000,
    evaluatedAt: request.nowIso,
    recoveryState: "parked",
    ...(lane.providerProfile === undefined ? {} : { providerProfile: lane.providerProfile }),
    ...(normalizedUntil === undefined ? {} : { until: normalizedUntil }),
    ...(normalizedUntil === undefined
      ? {}
      : { graceDeadline: new Date(request.nowMs + (profileGraceMs ?? graceMs)).toISOString() }),
    ...(normalizedUntil === undefined ? {} : { windowEnd: normalizedUntil }),
    stoppedAt: request.nowIso,
    preservation,
    episodeId,
    recordedAt: request.nowIso,
  };
  if (!ports.appendPark(record)) {
    return {
      ok: false,
      kind: "state",
      code: "state.write.failed",
      summary: "the park record could not be appended",
    };
  }
  // GH-557 AC-06: after the confirmed park of a lane-episode cause, the shared
  // pause-frame producer appends exactly one `delivery.paused` frame to the
  // parked ref's own capsule. The append never changes the stop outcome: a
  // failure discloses beside it, including the classified `capsule.folder-absent`
  // absence for a ref with no change folder.
  let capsuleDisclosure: CapsuleDisclosure | undefined;
  if (ports.capsule !== undefined && isCapsulePauseEpisodeCause(request.cause)) {
    const frame = buildCapsulePauseFrame({
      workItemRef: request.ref,
      runId: `dispatch-stop-${request.ref}-${episodeId}`,
      occurredAt: request.nowIso,
      cause: request.cause,
      startedAt: request.nowIso,
      episodeId,
      ...(normalizedUntil === undefined ? {} : { until: normalizedUntil }),
    });
    const appended = ports.capsule.append({
      changeRef: request.ref,
      writer: frame.writer,
      kind: frame.kind,
      eventKey: frame.eventKey,
      payload: frame.payload,
      runId: frame.runId,
      occurredAt: frame.occurredAt,
      schemaId: frame.schemaId,
    });
    capsuleDisclosure = appended.ok
      ? {
          appended: appended.appended,
          eventKey: frame.eventKey,
          ...(appended.reason === undefined ? {} : { detail: appended.reason }),
        }
      : {
          appended: false,
          eventKey: frame.eventKey,
          code: appended.code,
          ...(appended.retryable === undefined ? {} : { retryable: appended.retryable }),
          detail: appended.detail,
        };
  }
  return {
    ok: true,
    data: {
      query: "stop",
      ref: request.ref,
      cause: request.cause,
      ...(normalizedUntil === undefined ? {} : { until: normalizedUntil }),
      episodeId,
      preservation,
      ...(capsuleDisclosure === undefined ? {} : { capsule: capsuleDisclosure }),
    },
  };
};
