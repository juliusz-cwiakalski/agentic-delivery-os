/**
 * GH-422 F-5, DM-7, DEC-6, DEC-8, DEC-16 — the one comparison.
 *
 * Pure over the binding set and the identity-only projection's groups: it
 * yields one closed verdict per recorded group, orders the entries by the
 * record's three sort keys, folds each `(attempt, session, agent)` identity
 * once by the ordered total rule, and builds EVT-1's closed payload. No store,
 * clock, environment or I/O enters it.
 */
import {
  type DispatchLaneSeats,
  type DispatchSeatBindingCounts,
  type DispatchSeatBindingEntry,
  type DispatchSeatBindingPayload,
  type DispatchSeatBindingSessionCap,
  type DispatchSeatBindingTruncation,
  type DispatchSeatBindingWalkTruncation,
  type QueueLaneSeatFacts,
  SEAT_BINDING_MAX_PAYLOAD_BYTES,
  SEAT_BINDING_MAX_RECORD_ENTRIES,
  SEAT_BINDING_UNOBSERVED_REASON,
  type SeatBindingBasis,
  type SeatBindingProjectionSession,
  type SeatBindingSet,
  type SeatBindingVerdict,
} from "#contracts";

const byteOrder = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0;

/** Count UTF-8 bytes without a runtime text-encoding API. */
const utf8Bytes = (text: string): number => {
  let bytes = 0;
  for (const character of text) {
    const code = character.codePointAt(0) ?? 0;
    bytes += code <= 0x7f ? 1 : code <= 0x7ff ? 2 : code <= 0xffff ? 3 : 4;
  }
  return bytes;
};

/** The comparison key for one model, dropping a variant the binding does not declare. */
const comparableModel = (recorded: string, binding: string): string => {
  if (!binding.includes("#")) {
    const variant = recorded.indexOf("#");
    return variant === -1 ? recorded : recorded.slice(0, variant);
  }
  return recorded;
};

export type SeatBindingComparisonInput = {
  readonly ref: string;
  readonly repository: string;
  readonly attemptId: string;
  readonly providerProfile: string;
  readonly verifiedAt: string;
  readonly set: SeatBindingSet;
  readonly sessions: readonly SeatBindingProjectionSession[];
  /**
   * The identity-only walk's counted cut, when the read that produced
   * `sessions` reached its bound (DEC-16's fourth boundary). Absent when the
   * whole tree was classified.
   */
  readonly walkTruncation?: DispatchSeatBindingWalkTruncation;
};

const verdictOf = (
  binding: SeatBindingSet["entries"][number] | undefined,
  recordedModel: string | null,
): SeatBindingVerdict => {
  // A binding entry the resolution could not bind states no seat and no model:
  // it is `unbound` (F-1's unbound state), never `unobserved` (review F-7).
  if (binding === undefined || binding.seat === null || binding.model === null) return "unbound";
  if (recordedModel === null) return "unobserved";
  return comparableModel(recordedModel, binding.model) === binding.model ? "matched" : "diverged";
};

/** The entries' per-verdict tally; the payload's `counts` describes the whole pass. */
const tallyOf = (entries: readonly DispatchSeatBindingEntry[]): DispatchSeatBindingCounts => {
  const counts: Record<SeatBindingVerdict, number> = {
    matched: 0,
    diverged: 0,
    unobserved: 0,
    unbound: 0,
  };
  for (const entry of entries) counts[entry.verdict] += 1;
  return counts;
};

/**
 * Shrink the payload to the declared byte bound (review F-8): the entry bound
 * alone does not imply the byte bound (64 entries of bounded strings can exceed
 * 16 KiB), so entries are dropped from the tail until the serialised payload
 * fits and the counted `truncation` states the omission. The comparison never
 * throws; a payload that cannot be represented at all is the caller's empty
 * state, not an engine failure.
 */
const fitPayload = (payload: DispatchSeatBindingPayload): DispatchSeatBindingPayload => {
  const render = (entries: readonly DispatchSeatBindingEntry[]): DispatchSeatBindingPayload => {
    const omitted = payload.entryCount - entries.length;
    return {
      ...payload,
      entries,
      // The counts describe the WHOLE pass (they sum to `entryCount`), so an
      // entry the cut removes from `entries` stays visible in the record.
      counts: payload.counts,
      ...(omitted > 0 ? { truncation: { omitted, cap: SEAT_BINDING_MAX_RECORD_ENTRIES } } : {}),
    };
  };
  let fitted = render(payload.entries);
  let length = fitted.entries.length;
  while (utf8Bytes(JSON.stringify(fitted)) > SEAT_BINDING_MAX_PAYLOAD_BYTES && length > 0) {
    length -= 1;
    fitted = render(fitted.entries.slice(0, length));
  }
  return fitted;
};

/** Build the closed payload for one pass. */
export const compareSeatBinding = (
  input: SeatBindingComparisonInput,
): DispatchSeatBindingPayload => {
  const roster = new Map(input.set.entries.map((entry, index) => [entry.agent, index]));
  const byAgent = new Map(input.set.entries.map((entry) => [entry.agent, entry]));
  const entries: DispatchSeatBindingEntry[] = [];
  let sessionCap: DispatchSeatBindingSessionCap | undefined;
  for (const session of input.sessions) {
    if (session.sessionCap !== undefined) {
      sessionCap =
        sessionCap === undefined
          ? { ...session.sessionCap }
          : {
              cap: session.sessionCap.cap,
              kept: sessionCap.kept + session.sessionCap.kept,
              omitted: sessionCap.omitted + session.sessionCap.omitted,
            };
    }
    for (const group of session.groups) {
      // The stated corner: a group with no recorded agent names no triple, so it
      // records no entry, counts in no verdict and is never reported matched.
      if (group.agent === null) continue;
      const binding = byAgent.get(group.agent);
      const verdict = verdictOf(binding, group.model);
      entries.push({
        sessionId: session.sessionId,
        agent: group.agent,
        seat: binding?.seat ?? null,
        bindingModel: binding?.model ?? null,
        recordedModel: group.model,
        verdict,
        ...(verdict === "unobserved" ? { reason: SEAT_BINDING_UNOBSERVED_REASON } : {}),
      });
    }
  }

  entries.sort((left, right) => {
    const leftRank = roster.get(left.agent) ?? Number.MAX_SAFE_INTEGER;
    const rightRank = roster.get(right.agent) ?? Number.MAX_SAFE_INTEGER;
    if (leftRank !== rightRank) return leftRank - rightRank;
    if (leftRank === Number.MAX_SAFE_INTEGER) {
      const byAgentOrder = byteOrder(left.agent, right.agent);
      if (byAgentOrder !== 0) return byAgentOrder;
    }
    const bySession = byteOrder(left.sessionId, right.sessionId);
    if (bySession !== 0) return bySession;
    return byteOrder(left.recordedModel ?? "", right.recordedModel ?? "");
  });

  const kept = entries.slice(0, SEAT_BINDING_MAX_RECORD_ENTRIES);
  const payload: DispatchSeatBindingPayload = {
    ref: input.ref,
    repository: input.repository,
    attemptId: input.attemptId,
    providerProfile: input.providerProfile,
    verifiedAt: input.verifiedAt,
    basis: "recorded",
    entryCount: entries.length,
    entries: kept,
    // The pass's own tally, over EVERY entry: the counts reconcile with
    // `entryCount` and never silently drop the entries the bound cut (DM-7;
    // review F-9).
    counts: tallyOf(entries),
    ...(entries.length > SEAT_BINDING_MAX_RECORD_ENTRIES
      ? {
          truncation: {
            omitted: entries.length - SEAT_BINDING_MAX_RECORD_ENTRIES,
            cap: SEAT_BINDING_MAX_RECORD_ENTRIES,
          },
        }
      : {}),
    ...(sessionCap === undefined ? {} : { sessionCap }),
    ...(input.walkTruncation === undefined
      ? {}
      : {
          walkTruncation: {
            bound: input.walkTruncation.bound,
            read: input.walkTruncation.read,
            omitted: input.walkTruncation.omitted,
          },
        }),
  };
  return fitPayload(payload);
};

export type SeatBindingFold = ReadonlyMap<string, SeatBindingVerdict>;

/**
 * Fold the entries to the ordered total rule (DM-7): `diverged` if any group
 * is; `unbound` if the recorded agent has no binding entry; otherwise
 * `unobserved` if any group is; otherwise `matched`. The folded fact carries
 * the identity's verdict and never a selected model.
 */
export const foldSeatBinding = (
  payload: Pick<DispatchSeatBindingPayload, "entries">,
): SeatBindingFold => {
  const groups = new Map<string, readonly DispatchSeatBindingEntry[]>();
  for (const entry of payload.entries) {
    const key = `${entry.sessionId}\u0000${entry.agent}`;
    groups.set(key, [...(groups.get(key) ?? []), entry]);
  }
  const fold = new Map<string, SeatBindingVerdict>();
  for (const [key, identityEntries] of groups) {
    const verdicts = new Set(identityEntries.map((entry) => entry.verdict));
    const verdict: SeatBindingVerdict = verdicts.has("unbound")
      ? "unbound"
      : verdicts.has("diverged")
        ? "diverged"
        : verdicts.has("unobserved")
          ? "unobserved"
          : "matched";
    fold.set(key, verdict);
  }
  return fold;
};

/** The per-verdict counts of the fold (the differing identities are diverged + unbound). */
export const foldCounts = (fold: SeatBindingFold): DispatchSeatBindingCounts => {
  const counts: Record<SeatBindingVerdict, number> = {
    matched: 0,
    diverged: 0,
    unobserved: 0,
    unbound: 0,
  };
  for (const verdict of fold.values()) counts[verdict] += 1;
  return counts;
};

/**
 * The append-on-change key: the entry set plus the pass's own totals. Order is
 * irrelevant. Including `entryCount` and `counts` keeps two passes that share
 * the kept prefix but differ beyond the entry bound unequal (review iteration 2 F-8); the
 * residual is stated: two passes whose kept entries, entry count AND counts all
 * coincide still compare equal, because the payload retains no identity for an
 * entry the bound cut.
 */
export const seatBindingEntryKey = (
  payload: Pick<DispatchSeatBindingPayload, "entries" | "entryCount" | "counts">,
): string =>
  JSON.stringify([
    payload.entryCount,
    payload.counts,
    payload.entries
      .map((entry) => [
        entry.sessionId,
        entry.agent,
        entry.seat,
        entry.bindingModel,
        entry.recordedModel,
        entry.verdict,
      ])
      .sort((left, right) => byteOrder(JSON.stringify(left), JSON.stringify(right))),
  ]);

/** The lane's differing identities: the fold's `diverged` plus `unbound`. */
export const differingIdentityCount = (fold: SeatBindingFold): number => {
  let differing = 0;
  for (const verdict of fold.values()) {
    if (verdict === "diverged" || verdict === "unbound") differing += 1;
  }
  return differing;
};

/**
 * The read-time verification view (GH-422 F-6, DM-8, DEC-8): the same
 * comparison the recorded pass makes, projected for a read surface with its
 * disclosed basis. Computed at read time, appended nowhere.
 */
export type SeatBindingVerificationView = {
  readonly basis: SeatBindingBasis;
  readonly verifiedAt?: string;
  readonly counts: DispatchSeatBindingCounts;
  readonly entries: readonly DispatchSeatBindingEntry[];
  readonly truncation?: DispatchSeatBindingTruncation;
  readonly walkTruncation?: DispatchSeatBindingWalkTruncation;
};

export const seatBindingVerificationView = (
  payload: Pick<
    DispatchSeatBindingPayload,
    "counts" | "entries" | "truncation" | "verifiedAt" | "walkTruncation"
  >,
  basis: SeatBindingBasis,
): SeatBindingVerificationView => ({
  basis,
  verifiedAt: payload.verifiedAt,
  counts: payload.counts,
  entries: payload.entries,
  ...(payload.truncation === undefined ? {} : { truncation: payload.truncation }),
  ...(payload.walkTruncation === undefined ? {} : { walkTruncation: payload.walkTruncation }),
});

/**
 * The per-lane seat facts a listing projects from the stored verification
 * records (GH-422 DM-9): `bound` is the seats the lane states, `diverged` the
 * stored fold's differing identities, `verifiedAt` the newest record's instant
 * (absent when none exists — the absence disclosure), and the newest record's
 * own bounded entries for the single-lane read.
 */
export const laneSeatFacts = (input: {
  readonly seats: DispatchLaneSeats | undefined;
  readonly newest: DispatchSeatBindingPayload | undefined;
}): QueueLaneSeatFacts | undefined => {
  if (input.seats === undefined && input.newest === undefined) return undefined;
  const fold = input.newest === undefined ? undefined : foldSeatBinding(input.newest);
  return {
    ...(input.seats === undefined ? {} : { seats: input.seats }),
    seatBounds: {
      bound:
        input.seats === undefined
          ? (input.newest?.entryCount ?? 0)
          : input.seats.entries.length + (input.seats.truncation?.omitted ?? 0),
      diverged: fold === undefined ? 0 : differingIdentityCount(fold),
      ...(input.newest === undefined ? {} : { verifiedAt: input.newest.verifiedAt }),
      // The fold above reads the KEPT entries, so when the entry bound cut the
      // record's entry set the differing-identity count is a lower bound. The
      // cut is disclosed here so a summary figure is never read as the whole
      // pass beside `counts` (DM-9, review iteration 2 F-7).
      ...(input.newest?.truncation === undefined
        ? {}
        : { entriesOmitted: input.newest.truncation.omitted }),
    },
    ...(input.newest === undefined
      ? {}
      : {
          seatVerification: {
            verifiedAt: input.newest.verifiedAt,
            counts: input.newest.counts,
            entries: input.newest.entries,
            ...(input.newest.truncation === undefined
              ? {}
              : { truncation: input.newest.truncation }),
            ...(input.newest.sessionCap === undefined
              ? {}
              : { sessionCap: input.newest.sessionCap }),
            ...(input.newest.walkTruncation === undefined
              ? {}
              : { walkTruncation: input.newest.walkTruncation }),
          },
        }),
  };
};
