/**
 * GH-422 F-3, DM-6, DEC-4 — the declared binding entries, derived from the
 * binding set and never authored as a second list.
 *
 * One record-only variable entry per binding entry, named by the agent-keyed
 * name the binding set computed, so the allowlist is exactly as wide as the
 * product's own computation and cannot drift. The values a lane supplies are
 * the binding set's models, keyed by the same names.
 */
import type { HarnessEnvironmentVariable, SeatBindingSet } from "#contracts";

/** One record-only declared entry per binding entry, in the set's order. */
export const declaredBindingEntries = (
  set: SeatBindingSet,
): readonly HarnessEnvironmentVariable[] =>
  set.entries.map((entry) => ({
    kind: "variable" as const,
    name: entry.variable,
    valueFrom: "record" as const,
  }));

/** The values the session record carries for those entries (unbound omitted). */
export const seatBindingRecordValues = (
  set: SeatBindingSet,
): Readonly<Record<string, string>> => {
  const values: Record<string, string> = {};
  for (const entry of set.entries) {
    if (entry.model !== null) values[entry.variable] = entry.model;
  }
  return values;
};
