/**
 * The interim light-card rule (GH-435 F-11; AC-F11-1, AC-F11-2; DEC-15).
 *
 * Until T4's classification lands, the PM writes the light card only when the
 * ticket carries a typed block or a complete diagnosis and the change is
 * expected to fit one phase. Otherwise the PM invokes the contract author. The
 * rule is a decision over declared inputs — never a model call, never a guess —
 * and it names the recorded role the author's first write carries.
 *
 * The recorded role is the commit primitive's `Role:` trailer value
 * `contract-author`; the `contract.written` payload is a closed key set and
 * carries no role, so the trailer is where "the author" is read from.
 */
import { CHANGE_WRITER_ROLES, type ChangeWriterRole } from "#contracts";

/**
 * The recording channel the author's identity rides (never the event payload).
 *
 * Both values live here as module constants, not exported string constants: the
 * branding seam forbids an exported literal that could shadow a derived name, so
 * a caller reads them through `decideLightCard`.
 */
const ROLE_CHANNEL = "commit-role-trailer" as const;
const AUTHOR_ROLE: ChangeWriterRole = "contract-author";

/** The ticket's declared facts the rule decides over. */
export type LightCardTicket = {
  /** Whether the ticket carries a typed block of checks. */
  readonly typedBlock: "present" | "absent" | "malformed";
  /** Whether the ticket carries a complete diagnosis of the mechanism. */
  readonly diagnosis: "complete" | "incomplete" | "absent";
  /** How many phases the change is expected to need. */
  readonly expectedPhases: number;
};

/** Which author writes the card, and why. */
export type LightCardDecision = {
  readonly shape: "light-card" | "contract";
  readonly author: "pm" | "contract-author";
  readonly reason: string;
  readonly recordedRole: ChangeWriterRole;
  readonly roleChannel: typeof ROLE_CHANNEL;
  /** The readiness gate keeps running on every shape until T4. */
  readonly readinessGate: "every-shape-until-T4";
  /** The rule is a decision over declared inputs: it makes no model call. */
  readonly modelCall: false;
};

/** Whether the declared role exists in the delivered writer-role vocabulary. */
const isWriterRole = (value: string): value is ChangeWriterRole =>
  (CHANGE_WRITER_ROLES as readonly string[]).includes(value);

/**
 * Decide who writes the change's card.
 *
 * The PM writes only under both declared conditions: a typed block or a
 * complete diagnosis, and one expected phase. Anything else routes to the
 * contract author, whose first write records `contract-author` on the commit
 * trailer.
 */
export const decideLightCard = (ticket: LightCardTicket): LightCardDecision => {
  const diagnosed = ticket.typedBlock === "present" || ticket.diagnosis === "complete";
  const onePhase = ticket.expectedPhases === 1;
  if (!isWriterRole(AUTHOR_ROLE)) {
    throw new Error("the recorded contract-author role is not part of the role vocabulary");
  }
  if (!diagnosed) {
    return {
      shape: "contract",
      author: "contract-author",
      reason:
        "the ticket carries neither a typed block nor a complete diagnosis, so the PM may not write a card",
      recordedRole: AUTHOR_ROLE,
      roleChannel: ROLE_CHANNEL,
      readinessGate: "every-shape-until-T4",
      modelCall: false,
    };
  }
  if (!onePhase) {
    return {
      shape: "contract",
      author: "contract-author",
      reason: `the change is expected to need ${String(ticket.expectedPhases)} phases, so it does not fit the light card`,
      recordedRole: AUTHOR_ROLE,
      roleChannel: ROLE_CHANNEL,
      readinessGate: "every-shape-until-T4",
      modelCall: false,
    };
  }
  return {
    shape: "light-card",
    author: "pm",
    reason:
      ticket.typedBlock === "present"
        ? "the ticket carries a typed block and the change fits one phase"
        : "the ticket carries a complete diagnosis and the change fits one phase",
    recordedRole: AUTHOR_ROLE,
    roleChannel: ROLE_CHANNEL,
    readinessGate: "every-shape-until-T4",
    modelCall: false,
  };
};
