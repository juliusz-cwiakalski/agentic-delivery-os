/**
 * The lane observation fold (GH-237 F-11, DM-11, DEC-8, AC-F11-1, AC-F11-2).
 *
 * A lane is a pure projection over queue entries, leases, parks, and the
 * delivered economics fold. Identity is the canonical work-item ref: no lane
 * record kind exists and no lane state is stored. An idle lane always carries a
 * bounded reason from the closed vocabulary; an underivable restart count or
 * amplification is `null` with a warning, never a fabricated zero.
 */

import {
  type DaemonLaneRecord,
  type DispatchLaneRecord,
  type DispatchSeatSwitch,
  QUEUE_LANES_SCHEMA_VERSION,
  QUEUE_MAX_FINDINGS,
  QUEUE_MAX_HUMAN_BYTES,
  QUEUE_MAX_HUMAN_LINES,
  QUEUE_MAX_LANES,
  type CiFailureClass,
  type QueueDegradationReason,
  type QueueLane,
  type QueueLaneHeld,
  type QueueLaneIdleReason,
  type QueueLaneState,
  type QueueLanesData,
  type QueueParkedReason,
  type QueueWeightClass,
} from "#contracts";
import type { QueueLaneSeatFacts, QueuePeakEnforcement } from "../contracts/queue.js";
import { switchedFactOf } from "./dispatch-operator-view.js";
import type { QueueSchedule } from "./queue-precedence.js";

/** The delivered economics fold inputs a lane carries. */
export type QueueLaneEconomics = {
  readonly restarts: number | null;
  readonly amplification: number | null;
  readonly amplificationWarning?: string;
  readonly failedPastBudget?: boolean;
};

/** Everything the lane fold consumes. */
export type QueueLaneFoldInput = {
  readonly schedule: QueueSchedule;
  readonly economics: Readonly<Record<string, QueueLaneEconomics>>;
  readonly degraded: readonly QueueDegradationReason[];
  /** Daemon execution evidence folded beside the queue truth (F-9, DM-13). */
  readonly daemonLanes?: readonly DaemonLaneRecord[];
  /**
   * The dispatch lane records for the switched-fact join (GH-421 AC-08): the
   * newest record per ref decides. Absent keeps every row without a switched
   * fact and renders byte-identically.
   */
  readonly dispatchLanes?: readonly DispatchLaneRecord[];
  /**
   * The (repository, ref)-keyed worktree-path join source (GH-404 F-7, DM-1;
   * review F-7): the NEWEST dispatch.lane record per (repository, ref) decides
   * — a newer context-less record supersedes an older path. The join
   * CONTRIBUTES paths to existing rows only — it never mints rows — and a
   * context-less newest record renders the row exactly as today (DEC-8). The
   * path value is the record's own field, carried verbatim (one bound,
   * reused). Keys are `dispatchLaneJoinKey(repository, ref)`.
   */
  readonly dispatchWorktreePaths?: Readonly<Record<string, string>>;
  /**
   * The `repository|ref`-keyed behind join source (GH-412 DM-7): present on
   * existing rows only; absent renders exactly as today.
   */
  readonly behindByLane?: Readonly<Record<string, boolean>>;
  /**
   * The declared peak-enforcement state (GH-294 F-8, OQ-TP-6). Absent means
   * the delivered daemon-absent default: `iteration-start-gating` with
   * `parkClaimed: false` — the fold never claims a park that did not happen.
   */
  readonly peakEnforcement?: QueuePeakEnforcement;
  /**
   * The ref-keyed seat facts join (GH-422 DM-9): the bounded summary on both
   * forms, and the per-seat list with the stored verification entries, which
   * the `lanes show` form keeps and the list form strips (the form is decided
   * where the grammar is). The join contributes to existing rows only and
   * never mints one; a member-less lane renders exactly as today.
   */
  readonly seatFactsByLane?: Readonly<Record<string, QueueLaneSeatFacts>>;
  /**
   * The held-landing join source (GH-568 API-05): the newest held-landing
   * record per change ref from the repository's ledger, as a map or a list.
   * Only an active held record overrides an in-review or merge-ready lane;
   * failed, parked and delivering keep precedence, and a cleared record
   * contributes nothing.
   */
  readonly heldLandings?: Readonly<Record<string, unknown>> | readonly unknown[];
  /** Live clock used to recompute held age from heldSince when supplied. */
  readonly nowMs?: number;
};

const UNDERIVABLE_WARNING = "economics-underivable" as const;

const asIdleReason = (reason: string | undefined): QueueLaneIdleReason | QueueParkedReason => {
  if (reason?.startsWith("parked:")) {
    return reason as QueueParkedReason;
  }
  if (reason === undefined) return "not-ready";
  return reason as QueueLaneIdleReason;
};

const laneStateFor = (
  entry: QueueSchedule["entries"][number],
  leased: boolean,
  economics: QueueLaneEconomics | undefined,
): { state: QueueLaneState; reason?: QueueLaneIdleReason | QueueParkedReason } => {
  if (economics?.failedPastBudget === true) {
    return { state: "failed", reason: "restart-budget-exhausted" };
  }
  const parkCondition = entry.blocking.find((block) => block.reason === "park-condition-stuck");
  if (parkCondition !== undefined) {
    return { state: "idle-with-reason", reason: "park-condition-stuck" };
  }
  const parked = entry.blocking.find((block) => block.reason.startsWith("parked:"));
  if (parked !== undefined) {
    return { state: "parked", reason: asIdleReason(parked.reason) };
  }
  if (leased) {
    return { state: "delivering" };
  }
  if (entry.rankClass === "merge-ready") {
    return { state: "merge-ready" };
  }
  if (entry.rankClass === "in-review") {
    return { state: "in-review" };
  }
  if (entry.state === "ready") {
    return {
      state: "idle-with-reason",
      reason: entry.rankClass === "resume-parked" ? "resume-parked" : "new-start",
    };
  }
  return {
    state: "idle-with-reason",
    reason: asIdleReason(entry.blocking[0]?.reason),
  };
};

const weightClassOf = (entry: QueueSchedule["entries"][number]): QueueWeightClass =>
  entry.weightClass;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const HELD_JOIN_KEYS = [
  "heldLandings",
  "held",
  "heldLandingsByRef",
  "heldLandingsByLane",
  "heldLandingByRef",
  "heldLandingsByChangeRef",
  "heldByRef",
  "heldByLane",
  "heldByChangeRef",
  "heldRecords",
  "heldLandingRecords",
] as const;

type HeldJoinRecord = {
  readonly changeRef?: string;
  readonly ref?: string;
  readonly state?: string;
  readonly status?: string;
  readonly headSha?: string;
  readonly heldSince?: string;
  readonly ageMs?: number;
  readonly budgetSeconds?: number;
  readonly failingChecks?: readonly string[];
  readonly failureClass?: CiFailureClass;
  readonly wakeQuestionId?: string;
  readonly wake?: { readonly questionId?: string; readonly wokenAt?: string };
};

const normalizeHeldJoin = (input: QueueLaneFoldInput): Map<string, HeldJoinRecord> => {
  const rawInput = input as unknown as Record<string, unknown>;
  const raw = HELD_JOIN_KEYS.map((key) => rawInput[key]).find((value) => value !== undefined);
  const byRef = new Map<string, HeldJoinRecord>();
  const add = (keyHint: string | undefined, entry: unknown): void => {
    if (!isRecord(entry)) return;
    let record: Record<string, unknown> = entry;
    let hint = keyHint;
    if (isRecord(entry.record)) {
      hint = typeof entry.ref === "string" ? entry.ref : hint;
      record = entry.record;
    }
    const key =
      (typeof record.changeRef === "string" && record.changeRef.length > 0
        ? record.changeRef
        : undefined) ??
      (typeof record.ref === "string" && record.ref.length > 0 ? record.ref : undefined) ??
      hint;
    if (key === undefined || key.length === 0) return;
    const state = record.status ?? record.state ?? "held";
    if (state === "cleared" || state !== "held") {
      byRef.delete(key);
      return;
    }
    byRef.set(key, record as HeldJoinRecord);
  };
  if (Array.isArray(raw)) {
    for (const entry of raw) {
      const hint = isRecord(entry) && typeof entry.ref === "string" ? entry.ref : undefined;
      add(hint, entry);
    }
  } else if (isRecord(raw)) {
    for (const [key, entry] of Object.entries(raw)) add(key, entry);
  }
  return byRef;
};

const heldBlockOf = (
  record: HeldJoinRecord | undefined,
  nowMs: number | undefined,
): QueueLaneHeld | undefined => {
  if (record === undefined) return undefined;
  if (typeof record.headSha !== "string" || record.headSha.length === 0) return undefined;
  const heldSince = typeof record.heldSince === "string" ? record.heldSince : "";
  const parsed = Date.parse(heldSince);
  const ageMs =
    nowMs !== undefined && Number.isFinite(parsed)
      ? Math.max(0, nowMs - parsed)
      : Math.max(0, Math.trunc(typeof record.ageMs === "number" ? record.ageMs : 0));
  const failingChecks = Array.isArray(record.failingChecks)
    ? record.failingChecks.filter((check): check is string => typeof check === "string")
    : [];
  const failureClass: CiFailureClass =
    record.failureClass === "own" ||
    record.failureClass === "systemic" ||
    record.failureClass === "flaky" ||
    record.failureClass === "infrastructure"
      ? record.failureClass
      : "own";
  const wakeQuestionId =
    typeof record.wakeQuestionId === "string"
      ? record.wakeQuestionId
      : typeof record.wake?.questionId === "string"
        ? record.wake.questionId
        : undefined;
  return {
    headSha: record.headSha,
    heldSince,
    ageMs,
    budgetSeconds:
      typeof record.budgetSeconds === "number" && Number.isFinite(record.budgetSeconds)
        ? Math.max(0, Math.trunc(record.budgetSeconds))
        : 0,
    failingChecks,
    failureClass,
    ...(wakeQuestionId === undefined ? {} : { wakeQuestionId }),
  };
};

/**
 * Fold the schedule and economics into the bounded `lanes` payload. The lane
 * count is bounded at 200; every drop sets `truncated`.
 */
export const foldLanes = (input: QueueLaneFoldInput): QueueLanesData => {
  const entries = input.schedule.entries.slice(0, QUEUE_MAX_LANES);
  const heldByRef = normalizeHeldJoin(input);
  // GH-412 F-1/DM-1: the lease join keys per lane, so `leaseScope` and
  // `leaseHolder` are the lane's own. A pre-change store's one lease per
  // repository still matches its entry.
  const leaseByLane = new Map(
    input.schedule.leases.map((lease) => [`${lease.repository}\u0000${lease.ref}`, lease]),
  );
  const daemonByRef = new Map<string, DaemonLaneRecord>();
  for (const lane of input.daemonLanes ?? []) daemonByRef.set(lane.ref, lane);
  const dispatchByRef = new Map<string, DispatchLaneRecord>();
  for (const lane of input.dispatchLanes ?? []) dispatchByRef.set(lane.ref, lane);
  const hasOpenSwitch = (switches: readonly DispatchSeatSwitch[] | undefined): boolean =>
    (switches ?? []).some((entry) => entry.endedAt === undefined);
  // The active expiry-carrying park per lane (GH-295 DM-3): `until` is present
  // exactly when such a park stands, equal to the park's recorded re-entry
  // instant, and absent otherwise — never inferred, never defaulted.
  const activeParkByRef = new Map(
    (input.schedule.parks ?? [])
      .filter((park) => park.recoveryState === "parked")
      .map((park) => [park.ref, park] as const),
  );
  const lanes: QueueLane[] = entries.map((entry) => {
    const lease =
      entry.repository === undefined
        ? undefined
        : leaseByLane.get(`${entry.repository}\u0000${entry.ref}`);
    const economics = input.economics[entry.ref];
    const daemon = daemonByRef.get(entry.ref);
    const dispatchLane = dispatchByRef.get(entry.ref);
    // GH-421 AC-08: the newest dispatch.lane or daemon.lane record supplies
    // the open seat switches; the dispatch record wins when it carries one,
    // else the daemon record. Absent renders byte-identically.
    const dispatchSwitches = dispatchLane?.seatSwitches;
    const daemonSwitches = daemon?.seatSwitches;
    const chosenSwitches = hasOpenSwitch(dispatchSwitches)
      ? dispatchSwitches
      : hasOpenSwitch(daemonSwitches)
        ? daemonSwitches
        : undefined;
    const switched = switchedFactOf({
      ...(chosenSwitches === undefined ? {} : { seatSwitches: chosenSwitches }),
      ...(dispatchLane?.seats === undefined ? {} : { seats: dispatchLane.seats }),
    });
    const activePark = activeParkByRef.get(entry.ref);
    // GH-557 AC-08: the additive open-pause fact and the parked time,
    // projected from the same schedule parks the delivered fold already
    // carries — zero added reads, byte-identical without an active park.
    const openPause =
      activePark === undefined
        ? undefined
        : {
            cause: activePark.cause,
            startedAt: activePark.stoppedAt ?? activePark.lastEvaluatedAt,
            ...(activePark.expiresAt === undefined ? {} : { until: activePark.expiresAt }),
          };
    const parkedMs =
      openPause === undefined || input.nowMs === undefined || !Number.isFinite(input.nowMs)
        ? undefined
        : Number.isFinite(Date.parse(openPause.startedAt))
          ? Math.max(0, input.nowMs - Date.parse(openPause.startedAt))
          : undefined;
    const resolved = laneStateFor(entry, lease !== undefined, economics);
    if (daemon?.state === "failed") {
      resolved.state = "failed";
      resolved.reason = "restart-budget-exhausted";
    } else if (daemon?.state === "delivering") {
      resolved.state = "delivering";
      delete resolved.reason;
    } else if (daemon?.state === "preempted") {
      resolved.state = "parked";
      resolved.reason = "parked:preempted-for-close-item";
    }
    const candidateHeld = heldBlockOf(heldByRef.get(entry.ref), input.nowMs);
    const heldBlock =
      candidateHeld !== undefined &&
      (resolved.state === "in-review" || resolved.state === "merge-ready")
        ? candidateHeld
        : undefined;
    if (heldBlock !== undefined) {
      resolved.state = "held";
      delete resolved.reason;
    }
    const amplificationWarning =
      economics?.amplificationWarning ??
      (economics === undefined || economics.restarts === null || economics.amplification === null
        ? UNDERIVABLE_WARNING
        : undefined);
    return {
      id: entry.ref,
      ref: entry.ref,
      state: resolved.state,
      ...(resolved.reason === undefined ? {} : { reason: resolved.reason }),
      ...(heldBlock === undefined ? {} : { held: heldBlock }),
      ...(lease === undefined ? {} : { lease: lease.leaseId }),
      ...(lease === undefined ? {} : { leaseScope: lease.scope }),
      ...(lease === undefined ? {} : { leaseHolder: lease.holder }),
      ...(activePark?.expiresAt === undefined ? {} : { until: activePark.expiresAt }),
      ...(openPause === undefined ? {} : { openPause }),
      ...(parkedMs === undefined ? {} : { parkedMs }),
      // The (repository, ref)-keyed join (GH-404 F-7; review F-7): contributes
      // the path to the existing row only; a row without a dispatch-lane
      // worktree context renders exactly as today (DEC-8).
      ...(input.behindByLane === undefined || entry.repository === undefined
        ? {}
        : input.behindByLane[`${entry.repository}|${entry.ref}`] === undefined
          ? {}
          : { behind: input.behindByLane[`${entry.repository}|${entry.ref}`] }),
      ...(input.dispatchWorktreePaths === undefined
        ? {}
        : entry.repository === undefined
          ? {}
          : input.dispatchWorktreePaths[`${entry.repository}|${entry.ref}`] === undefined
            ? {}
            : {
                worktreePath: input.dispatchWorktreePaths[`${entry.repository}|${entry.ref}`],
              }),
      // The seat join (GH-422 DM-9): the bounded summary on every form; the
      // per-seat list and the stored entries ride the row and the command's
      // list form strips them, because only the grammar knows which form is
      // being answered.
      ...(() => {
        const facts = input.seatFactsByLane?.[entry.ref];
        if (facts === undefined) return {};
        return {
          seatBounds: facts.seatBounds,
          ...(facts.seats === undefined ? {} : { seats: facts.seats }),
          ...(facts.seatVerification === undefined
            ? {}
            : { seatVerification: facts.seatVerification }),
        };
      })(),
      ...(switched === undefined ? {} : { switched }),
      restarts: economics?.restarts ?? null,
      amplification: economics?.amplification ?? null,
      ...(amplificationWarning === undefined ? {} : { amplificationWarning }),
      weightClass: weightClassOf(entry),
    };
  });
  const findings = input.schedule.findings.slice(0, QUEUE_MAX_FINDINGS);
  const truncated =
    input.schedule.entries.length > QUEUE_MAX_LANES ||
    findings.length < input.schedule.findings.length;
  return {
    schemaVersion: QUEUE_LANES_SCHEMA_VERSION,
    lanes,
    findings,
    degraded: input.degraded,
    truncated,
    ...(truncated ? { truncationReason: "lane-cap" } : {}),
    counts: {
      lanes: lanes.length,
      delivering: lanes.filter((lane) => lane.state === "delivering").length,
      idle: lanes.filter((lane) => lane.state === "idle-with-reason").length,
      parked: lanes.filter((lane) => lane.state === "parked").length,
      failed: lanes.filter((lane) => lane.state === "failed").length,
      held: lanes.filter((lane) => lane.state === "held").length,
    },
    peakEnforcement: input.peakEnforcement ?? {
      mode: "iteration-start-gating",
      parkClaimed: false,
    },
  };
};

/** Select one lane by canonical ref, or `undefined` when it is unobserved. */
export const selectLane = (data: QueueLanesData, ref: string): QueueLane | undefined =>
  data.lanes.find((lane) => lane.ref === ref || lane.id === ref);

const utf8Length = (value: string): number => new TextEncoder().encode(value).length;

const truncateToBytes = (value: string, maxBytes: number): string => {
  if (maxBytes <= 0) return "";
  if (utf8Length(value) <= maxBytes) return value;
  const characters = Array.from(value);
  let low = 0;
  let high = characters.length;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (utf8Length(characters.slice(0, middle).join("")) <= maxBytes - 1) low = middle;
    else high = middle - 1;
  }
  return `${characters.slice(0, low).join("")}+`;
};

/**
 * The human verdict line's emission rank (GH-422 DM-9, review F-13): the
 * differing verdicts first (`diverged`, `unbound`), then `unobserved`, then
 * `matched`. Ties keep their recorded order.
 */
const verdictLineRank = (verdict: string): number =>
  verdict === "diverged" || verdict === "unbound" ? 0 : verdict === "unobserved" ? 1 : 2;

/**
 * Deterministic human text: one line per lane, bounded by the declared human
 * line and UTF-8 byte caps; every cut is marked `+more`.
 */
export const renderLanesHuman = (data: QueueLanesData): string => {
  const rowLines = data.lanes.map((lane) => {
    const heldPart =
      lane.held === undefined
        ? ""
        : ` held=${lane.held.headSha.slice(0, 12)} class=${lane.held.failureClass} age=${String(lane.held.ageMs)}ms checks=${lane.held.failingChecks.join(",") || "none"}`;
    const switchedPart =
      lane.switched === undefined
        ? ""
        : ` switched=true switchedSeats=${lane.switched.seats
            .map(
              (seat) =>
                `${seat.seat}:${seat.provider}:${seat.model}@${seat.profile}:substituted=${String(seat.substituted)}:bound=${seat.boundProvider}${seat.boundModel === undefined ? "" : `/${seat.boundModel}`}`,
            )
            .join(",")}`;
    const pausePart =
      lane.openPause === undefined
        ? ""
        : ` openPause=${lane.openPause.cause}@${lane.openPause.startedAt}${
            lane.openPause.until === undefined ? "" : ` until=${lane.openPause.until}`
          }`;
    const parkedPart = lane.parkedMs === undefined ? "" : ` parkedMs=${String(lane.parkedMs)}`;
    const head = `${lane.id} ${lane.state}${lane.reason === undefined ? "" : ` ${lane.reason}`}${
      lane.behind === undefined ? "" : ` behind=${String(lane.behind)}`
    }${heldPart}${switchedPart}${pausePart}${parkedPart}`;
    if (lane.seatBounds === undefined) return head;
    // GH-422 DM-9: the bounded summary rides the lane's own line; the per-seat
    // list and the stored entries never do — they are the single-lane detail.
    return `${head} seatBounds=bound:${lane.seatBounds.bound},diverged:${
      lane.seatBounds.diverged
    },verifiedAt:${lane.seatBounds.verifiedAt ?? "none"}${
      lane.seatBounds.entriesOmitted === undefined
        ? ""
        : `,entriesOmitted:${String(lane.seatBounds.entriesOmitted)}`
    }`;
  });
  // GH-422 DM-9: the per-seat list and the stored verification entries render
  // only on the single-lane form (the caller asks for the detail), each line
  // carrying the record's own counted truncation rather than a re-derivation.
  const detailLines = data.lanes.flatMap((lane) => {
    const detail: string[] = [];
    for (const entry of lane.seats?.entries ?? []) {
      detail.push(
        `seat ${lane.ref} agent=${entry.agent} name=${entry.seat ?? "none"} model=${
          entry.model ?? "none"
        } variable=${entry.variable}`,
      );
    }
    if (lane.seats?.truncation !== undefined) {
      detail.push(
        `seatsTruncation ${lane.ref} kept:${lane.seats.truncation.kept},omitted:${lane.seats.truncation.omitted}`,
      );
    }
    if (lane.seatVerification !== undefined) {
      detail.push(
        `seatVerification ${lane.ref} at=${lane.seatVerification.verifiedAt} counts=matched:${
          lane.seatVerification.counts.matched
        },diverged:${lane.seatVerification.counts.diverged},unobserved:${
          lane.seatVerification.counts.unobserved
        },unbound:${lane.seatVerification.counts.unbound}`,
      );
      // GH-422 DEC-16's fourth boundary: a walk that reached its bound says so
      // on the same bounded line, so a partial classification is never read as
      // the whole lane (review F-1).
      if (lane.seatVerification.walkTruncation !== undefined) {
        detail.push(
          `seatWalkTruncation ${lane.ref} bound:${
            lane.seatVerification.walkTruncation.bound
          },read:${lane.seatVerification.walkTruncation.read},omitted:${
            lane.seatVerification.walkTruncation.omitted
          }`,
        );
      }
      // GH-422 DM-9 (review F-13): inside the human line budget the differing
      // verdicts are emitted BEFORE the matched ones, in their recorded order,
      // so a late-roster divergence is never the line `+more` replaces.
      const ordered = lane.seatVerification.entries
        .map((entry, index) => ({ entry, index }))
        .sort(
          (left, right) =>
            verdictLineRank(left.entry.verdict) - verdictLineRank(right.entry.verdict) ||
            left.index - right.index,
        );
      for (const { entry } of ordered) {
        detail.push(
          `seatVerdict ${lane.ref} agent=${entry.agent} session=${entry.sessionId} recorded=${
            entry.recordedModel ?? "none"
          } binding=${entry.bindingModel ?? "none"} verdict=${entry.verdict}`,
        );
      }
    }
    return detail;
  });
  const header = `lanes ${data.counts.lanes}${data.truncated ? "+more" : ""}`;
  const kept: string[] = [];
  let bytes = utf8Length(header) + 1;
  let omitted = false;
  for (const line of [...rowLines, ...detailLines]) {
    const next = truncateToBytes(line, 512);
    // Leave room for the header and a possible "+more" marker line.
    if (kept.length >= QUEUE_MAX_HUMAN_LINES - 2) {
      omitted = true;
      break;
    }
    const nextBytes = utf8Length(next) + 1;
    if (bytes + nextBytes > QUEUE_MAX_HUMAN_BYTES) {
      omitted = true;
      break;
    }
    kept.push(next);
    bytes += nextBytes;
  }
  if (omitted) kept.push("+more");
  return `${[header, ...kept].join("\n")}\n`;
};
