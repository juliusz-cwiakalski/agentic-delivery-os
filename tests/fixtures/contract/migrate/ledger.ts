/**
 * The earlier-shape pm-notes ledger fixtures `state migrate` reads (GH-435 F-10,
 * Q-3).
 *
 * The ledger is the migration's milestone source. `LEDGER_MILESTONE` carries a
 * real milestone so a case can prove the production runtime places it verbatim
 * instead of applying the synthetic "the ticket carries no milestone" rule.
 */

/** A ledger with no milestone: the suite's default earlier shape. */
export const LEDGER = 'variant: "full"\n';

/** A ledger that carries a real milestone (Q-3). */
export const LEDGER_MILESTONE = 'variant: "full"\nmilestone: "M4: test milestone"\n';

/**
 * A ledger whose milestone is the literal `none` exemption (S-2, DEC-21,
 * AC-F1-1): the ticket carries no milestone, so an unreadable tracker must
 * apply no rule and the literal is never read as a milestone title.
 */
export const LEDGER_NONE = 'variant: "full"\nmilestone: "none"\n';
