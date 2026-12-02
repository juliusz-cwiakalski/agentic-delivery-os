/**
 * GH-422 F-4, DEC-5, DEC-14 — the binding-coverage predicate.
 *
 * Pure over the binding set: it returns the unbound roster agents in roster
 * order and the bound/required counts, and renders nothing. The bounded
 * summary's grammar and its 64-character rule live in the cli composition
 * (`packages/cli/src/production.ts`), which the dependency matrix forbids this
 * package from importing.
 */
import type { SeatBindingSet } from "#contracts";

export type SeatBindingCoverage = {
  /** Roster agents the nominated profile binds a seat for. */
  readonly bound: number;
  /** Roster agents the refusal requires (the whole roster). */
  readonly required: number;
  /** Unbound roster agents, in the binding set's roster order. */
  readonly unbound: readonly string[];
};

/** Evaluate coverage over one complete binding set. */
export const evaluateSeatBindingCoverage = (set: SeatBindingSet): SeatBindingCoverage => {
  const unbound = set.entries.filter((entry) => entry.seat === null).map((entry) => entry.agent);
  return {
    bound: set.entries.length - unbound.length,
    required: set.entries.length,
    unbound,
  };
};
