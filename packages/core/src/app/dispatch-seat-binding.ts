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
  type DispatchSeatBindingCounts,
  type DispatchSeatBindingEntry,
  type DispatchSeatBindingPayload,
  type DispatchSeatBindingSessionCap,
  SEAT_BINDING_MAX_PAYLOAD_BYTES,
  SEAT_BINDING_MAX_RECORD_ENTRIES,
  SEAT_BINDING_UNOBSERVED_REASON,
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
};

const verdictOf = (
  binding: SeatBindingSet["entries"][number] | undefined,
  recordedModel: string | null,
): SeatBindingVerdict => {
  if (binding === undefined) return "unbound";
  if (recordedModel === null) return "unobserved";
  if (binding.model === null) return "unobserved";
  return comparableModel(recordedModel, binding.model) === binding.model ? "matched" : "diverged";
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
  const counts: Record<SeatBindingVerdict, number> = {
    matched: 0,
    diverged: 0,
    unobserved: 0,
    unbound: 0,
  };
  for (const entry of kept) counts[entry.verdict] += 1;
  const payload: DispatchSeatBindingPayload = {
    ref: input.ref,
    repository: input.repository,
    attemptId: input.attemptId,
    providerProfile: input.providerProfile,
    verifiedAt: input.verifiedAt,
    basis: "recorded",
    entryCount: entries.length,
    entries: kept,
    counts,
    ...(entries.length > SEAT_BINDING_MAX_RECORD_ENTRIES
      ? {
          truncation: {
            omitted: entries.length - SEAT_BINDING_MAX_RECORD_ENTRIES,
            cap: SEAT_BINDING_MAX_RECORD_ENTRIES,
          },
        }
      : {}),
    ...(sessionCap === undefined ? {} : { sessionCap }),
  };
  if (utf8Bytes(JSON.stringify(payload)) > SEAT_BINDING_MAX_PAYLOAD_BYTES) {
    throw new Error("dispatch.seat-binding payload exceeds the declared payload bound");
  }
  return payload;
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

/** The append-on-change key: the entry set, independent of order. */
export const seatBindingEntryKey = (
  payload: Pick<DispatchSeatBindingPayload, "entries">,
): string =>
  JSON.stringify(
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
  );
