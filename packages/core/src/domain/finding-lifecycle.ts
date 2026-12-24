/**
 * The finding life cycle (GH-436 F-6, GH-437 PH-05; DEC-08, DEC-10, DEC-12,
 * DEC-23; AC-08, AC-14, AC-15, AC-16, AC-17).
 *
 * Pure by construction: a finding is one `review.finding` event over
 * `RFIND-<nn>`, and its current state is the fold over the change's events. The
 * five statuses and the five transitions between them are declared once; an
 * illegal transition appends nothing. The tool allocates the identifier in the
 * event log, and the acceptance rule is authority plus a reason plus an expiry.
 *
 * The fold also reports what a finding earns: the escalation a material finding
 * in `design`, `contract`, `security` or `data` carries (the flag, the add-ons
 * that flag owes and the `contract classify` command that declares them), and
 * the `process` finding a material `code` finding on a surface the contract
 * does not flag is filed as. Both are projections: no escalation is written.
 */
import {
  type CapsuleEvent,
  CONTRACT_FLAGS,
  CONTRACT_OWNER_FLAGS,
  type ContractFlag,
  REVIEW_FINDING_ACCEPTORS,
  REVIEW_FINDING_CATEGORIES,
  REVIEW_FINDING_CHECKABLE_BY,
  REVIEW_FINDING_MATERIALITIES,
  REVIEW_FINDING_NON_MATERIAL_REASON_CATEGORIES,
  REVIEW_FINDING_PREFIX,
  REVIEW_FINDING_RAISED_BY,
  REVIEW_FINDING_ROUTE,
  REVIEW_FINDING_STATUSES,
  type ReviewFindingAcceptance,
  type ReviewFindingAcceptor,
  type ReviewFindingAddressed,
  type ReviewFindingCategory,
  type ReviewFindingCheckableBy,
  type ReviewFindingMateriality,
  type ReviewFindingRaisedBy,
  type ReviewFindingRouteHome,
  type ReviewFindingStatus,
  type WorkflowState,
} from "#contracts";
import { deriveCapsuleEventKey } from "./capsule.js";
import { CHANGE_BRIEF_FLAG_ADD_ONS } from "./change-brief.js";
import { isStepId } from "./step-state.js";

/** One add-on the flag an escalation declares owes, and the state it is due by (15 part 2). */
export type FindingEscalationAddOn = {
  readonly name: string;
  readonly due: WorkflowState;
};

/**
 * The escalation a material finding earns (DEC-08, AC-08): the flag its category
 * names, the add-ons that flag carries and the classify command that declares
 * them. A severity word never produces one; only the category and the
 * materiality are read.
 */
export type FindingEscalation = {
  readonly category: ReviewFindingCategory;
  readonly flag: ContractFlag;
  readonly role: "pm" | "owner";
  readonly addOns: readonly FindingEscalationAddOn[];
  readonly command: string;
};

/**
 * The `process` finding a material `code` finding is filed as when it shows a
 * surface the contract does not flag (DEC-08, AC-08): a misclassification, not a
 * code defect, and the classify command that corrects it.
 */
export type FindingProcessRecord = {
  readonly category: "process";
  readonly flag: ContractFlag;
  readonly role: "pm" | "owner";
  readonly summary: string;
  readonly command: string;
};

/** One mapped surface the change touched that the contract does not flag (AC-06). */
export type UnflaggedSurfaceFact = {
  readonly path: string;
  readonly flag: string;
};

/**
 * The outside facts the fold may read. Absent is not empty: a context with no
 * unflagged-surface read records no process finding and claims none.
 */
export type FindingFoldContext = {
  readonly unflaggedSurfaces?: readonly UnflaggedSurfaceFact[];
};

/** One folded finding: the record plus its open flag and route (DEC-10). */
export type FoldedFinding = {
  readonly id: string;
  readonly status: ReviewFindingStatus;
  readonly category?: ReviewFindingCategory;
  readonly materiality?: ReviewFindingMateriality;
  readonly nonMaterialReason?: string;
  readonly path?: string;
  readonly line?: number;
  readonly round?: number;
  readonly raisedBy?: ReviewFindingRaisedBy;
  readonly summary?: string;
  readonly cites?: readonly string[];
  readonly ticket?: string;
  readonly addressed?: ReviewFindingAddressed;
  readonly acceptance?: ReviewFindingAcceptance;
  readonly checkableBy?: ReviewFindingCheckableBy;
  readonly route?: ReviewFindingRouteHome;
  /** What a material finding earns: its escalating flag and that flag's ask. */
  readonly escalation?: FindingEscalation;
  /** The misclassification a material code finding on a missed surface names. */
  readonly processFinding?: FindingProcessRecord;
  readonly open: boolean;
};

/** The statuses a finding may still move from. */
export const FINDING_OPEN_STATUSES = ["raised", "resolved"] as const;

/** Whether a status is closed, withdrawn or accepted (the DoD rule, AC-17). */
export const isFindingSettled = (status: ReviewFindingStatus): boolean =>
  status === "closed" || status === "withdrawn" || status === "accepted";

/** Whether a status is open (raised or resolved). */
export const isFindingOpen = (status: ReviewFindingStatus): boolean => !isFindingSettled(status);

const REVIEW_FINDING_ID = /^RFIND-[0-9]{2}$/u;

/** Whether a token is a finding identifier (03-schemas). */
export const isReviewFindingId = (value: string): boolean => REVIEW_FINDING_ID.test(value);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const text = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;

const oneLine = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0 && !value.includes("\n");

const isCategory = (value: unknown): value is ReviewFindingCategory =>
  typeof value === "string" && (REVIEW_FINDING_CATEGORIES as readonly string[]).includes(value);

const isMateriality = (value: unknown): value is ReviewFindingMateriality =>
  typeof value === "string" && (REVIEW_FINDING_MATERIALITIES as readonly string[]).includes(value);

const isRaisedBy = (value: unknown): value is ReviewFindingRaisedBy =>
  typeof value === "string" && (REVIEW_FINDING_RAISED_BY as readonly string[]).includes(value);

const isStatus = (value: unknown): value is ReviewFindingStatus =>
  typeof value === "string" && (REVIEW_FINDING_STATUSES as readonly string[]).includes(value);

const isCheckableBy = (value: unknown): value is ReviewFindingCheckableBy =>
  typeof value === "string" && (REVIEW_FINDING_CHECKABLE_BY as readonly string[]).includes(value);

const isAcceptor = (value: unknown): value is ReviewFindingAcceptor =>
  typeof value === "string" && (REVIEW_FINDING_ACCEPTORS as readonly string[]).includes(value);

const stringList = (value: unknown): readonly string[] | undefined =>
  Array.isArray(value) && value.every((item) => typeof item === "string")
    ? (value as readonly string[])
    : undefined;

const addressedOf = (value: unknown): ReviewFindingAddressed | undefined => {
  if (!isRecord(value)) return undefined;
  const by = text(value.by);
  if (by === undefined || by.length === 0) return undefined;
  const step = text(value.step);
  const note = text(value.note);
  if (step !== undefined && !isStepId(step)) return undefined;
  return {
    by,
    ...(step === undefined ? {} : { step }),
    ...(note === undefined ? {} : { note }),
  };
};

const acceptanceOf = (value: unknown): ReviewFindingAcceptance | undefined => {
  if (!isRecord(value)) return undefined;
  const by = value.by;
  const reason = text(value.reason);
  const expires = text(value.expires);
  if (!isAcceptor(by)) return undefined;
  if (reason === undefined || reason.length === 0) return undefined;
  if (expires === undefined) return undefined;
  return { by, reason, expires };
};

/** The route a finding follows by its category (DEC-10). */
export const findingRouteOf = (
  category: ReviewFindingCategory | undefined,
): ReviewFindingRouteHome | undefined =>
  category === undefined ? undefined : REVIEW_FINDING_ROUTE[category];

/**
 * The flag a material finding's category earns (DEC-08; 15 part 6). The four
 * categories that require a non-material reason are the four that escalate; a
 * `code`, `coverage`, `fact`, `environment`, `format` or `process` finding names
 * no flag however severe its summary reads.
 */
const FINDING_ESCALATION_FLAGS: Readonly<Partial<Record<ReviewFindingCategory, ContractFlag>>> = {
  design: "contract",
  contract: "contract",
  security: "security",
  data: "data",
};

const CHANGE_REF = /^[A-Z][A-Z0-9]*-[0-9]+$/u;

const isContractFlag = (value: string): value is ContractFlag =>
  (CONTRACT_FLAGS as readonly string[]).includes(value);

/** The role that declares a flag: the owner's for the four owner-only flags (VFACT-05). */
const declaringRole = (flag: ContractFlag): "pm" | "owner" =>
  (CONTRACT_OWNER_FLAGS as readonly string[]).includes(flag) ? "owner" : "pm";

/** The classify command that declares one flag, in the delivered `contract classify` shape. */
const classifyCommandOf = (changeRef: string, flag: ContractFlag): string =>
  `contract classify ${changeRef} --confirm ${flag} --role ${declaringRole(flag)}`;

/** The escalation one finding earns, or none: category and materiality only (AC-08). */
const escalationOf = (finding: FoldedFinding, changeRef: string): FindingEscalation | undefined => {
  if (finding.materiality !== "material" || finding.category === undefined) return undefined;
  const flag = FINDING_ESCALATION_FLAGS[finding.category];
  if (flag === undefined || !CHANGE_REF.test(changeRef)) return undefined;
  return {
    category: finding.category,
    flag,
    role: declaringRole(flag),
    addOns: CHANGE_BRIEF_FLAG_ADD_ONS[flag].map((addOn) => ({
      name: addOn.name,
      due: addOn.due,
    })),
    command: classifyCommandOf(changeRef, flag),
  };
};

/** The process finding one material code finding is filed as, or none (AC-08). */
const processFindingOf = (
  finding: FoldedFinding,
  changeRef: string,
  unflagged: readonly UnflaggedSurfaceFact[] | undefined,
): FindingProcessRecord | undefined => {
  if (finding.materiality !== "material" || finding.category !== "code") return undefined;
  if (finding.path === undefined || unflagged === undefined) return undefined;
  const touch = unflagged.find((surface) => surface.path === finding.path);
  if (touch === undefined || !isContractFlag(touch.flag) || !CHANGE_REF.test(changeRef)) {
    return undefined;
  }
  return {
    category: "process",
    flag: touch.flag,
    role: declaringRole(touch.flag),
    summary: `the contract does not flag the ${touch.flag} surface ${touch.path}; this is a contract misclassification, not a code defect`,
    command: classifyCommandOf(changeRef, touch.flag),
  };
};

/**
 * The findings a change's events record, folded by identifier in log order.
 *
 * `context` supplies only outside facts: the mapped surfaces the contract does
 * not flag, which decide whether a material code finding is a process finding.
 * An absent read records no process finding and claims none.
 */
export const foldFindings = (
  events: readonly CapsuleEvent[],
  context: FindingFoldContext = {},
): readonly FoldedFinding[] => {
  const folded = new Map<string, FoldedFinding>();
  let changeRef = "";
  for (const event of events) {
    if (event.kind !== "review.finding" || !isRecord(event.payload)) continue;
    const id = text(event.payload.id);
    const status = event.payload.status;
    if (id === undefined || !isReviewFindingId(id) || !isStatus(status)) continue;
    if (changeRef.length === 0) changeRef = event.workItemRef;
    const previous = folded.get(id);
    const category = isCategory(event.payload.category)
      ? event.payload.category
      : previous?.category;
    const route = findingRouteOf(category);
    const materiality = isMateriality(event.payload.materiality)
      ? event.payload.materiality
      : previous?.materiality;
    const raisedBy = isRaisedBy(event.payload.raisedBy)
      ? event.payload.raisedBy
      : previous?.raisedBy;
    const checkableBy = isCheckableBy(event.payload.checkableBy)
      ? event.payload.checkableBy
      : previous?.checkableBy;
    const addressed = addressedOf(event.payload.addressed) ?? previous?.addressed;
    const acceptance = acceptanceOf(event.payload.acceptance) ?? previous?.acceptance;
    const summary = text(event.payload.summary) ?? previous?.summary;
    const nonMaterialReason = text(event.payload.nonMaterialReason) ?? previous?.nonMaterialReason;
    const path = text(event.payload.path) ?? previous?.path;
    const line = typeof event.payload.line === "number" ? event.payload.line : previous?.line;
    const round = typeof event.payload.round === "number" ? event.payload.round : previous?.round;
    const cites = stringList(event.payload.cites) ?? previous?.cites;
    const ticket = text(event.payload.ticket) ?? previous?.ticket;
    folded.set(id, {
      id,
      status,
      open: isFindingOpen(status),
      ...(category === undefined ? {} : { category }),
      ...(materiality === undefined ? {} : { materiality }),
      ...(nonMaterialReason === undefined ? {} : { nonMaterialReason }),
      ...(path === undefined ? {} : { path }),
      ...(line === undefined ? {} : { line }),
      ...(round === undefined ? {} : { round }),
      ...(raisedBy === undefined ? {} : { raisedBy }),
      ...(summary === undefined ? {} : { summary }),
      ...(cites === undefined ? {} : { cites }),
      ...(ticket === undefined ? {} : { ticket }),
      ...(addressed === undefined ? {} : { addressed }),
      ...(acceptance === undefined ? {} : { acceptance }),
      ...(checkableBy === undefined ? {} : { checkableBy }),
      ...(route === undefined ? {} : { route }),
    });
  }
  return [...folded.values()]
    .sort((left, right) => left.id.localeCompare(right.id))
    .map((finding) => {
      const escalation = escalationOf(finding, changeRef);
      const processFinding = processFindingOf(finding, changeRef, context.unflaggedSurfaces);
      return {
        ...finding,
        ...(escalation === undefined ? {} : { escalation }),
        ...(processFinding === undefined ? {} : { processFinding }),
      };
    });
};

/** One folded finding by identifier, or `undefined` when it is not recorded. */
export const findFinding = (
  events: readonly CapsuleEvent[],
  id: string,
  context: FindingFoldContext = {},
): FoldedFinding | undefined => foldFindings(events, context).find((finding) => finding.id === id);

/** The next free `RFIND-<nn>` identity; the tool alone allocates it. */
export const nextFindingId = (events: readonly CapsuleEvent[]): string => {
  let highest = 0;
  for (const event of events) {
    if (event.kind !== "review.finding" || !isRecord(event.payload)) continue;
    const id = text(event.payload.id);
    if (id === undefined || !isReviewFindingId(id)) continue;
    const value = Number(id.slice(REVIEW_FINDING_PREFIX.length));
    if (Number.isInteger(value) && value > highest) highest = value;
  }
  return `${REVIEW_FINDING_PREFIX}${String(highest + 1).padStart(2, "0")}`;
};

/** One built append, or the declared refusal. */
export type ReviewEventRequest = {
  readonly changeRef: string;
  readonly kind: "review.finding" | "review.verdict";
  readonly writer: "review";
  readonly eventKey: string;
  readonly payload: Readonly<Record<string, unknown>>;
};

/** The build outcome: one gating append or a declared refusal. */
export type ReviewEventBuild =
  | { readonly ok: true; readonly request: ReviewEventRequest }
  | { readonly ok: false; readonly code: string; readonly detail: string };

const refusal = (code: string, detail: string): ReviewEventBuild => ({ ok: false, code, detail });

/** How many `review.finding` events one identifier already carries. */
const findingEventCount = (events: readonly CapsuleEvent[], id: string): number =>
  events.filter(
    (event) =>
      event.kind === "review.finding" && isRecord(event.payload) && event.payload.id === id,
  ).length;

/** The raise input a reader, a coder, the lint or the preflight supplies. */
export type FindingRaiseInput = {
  readonly changeRef: string;
  readonly category: ReviewFindingCategory;
  readonly materiality?: ReviewFindingMateriality;
  readonly nonMaterialReason?: string;
  readonly path?: string;
  readonly line?: number;
  readonly round?: number;
  readonly raisedBy: ReviewFindingRaisedBy;
  readonly summary: string;
  readonly cites?: readonly string[];
  readonly ticket?: string;
  readonly checkableBy?: ReviewFindingCheckableBy;
};

/** Whether a raiser is mechanical: the lint and the preflight, never a reader. */
export const isMechanicalRaiser = (raisedBy: ReviewFindingRaisedBy): boolean =>
  raisedBy === "lint" || raisedBy === "preflight";

/**
 * Build the `finding add` append (DEC-10, AC-16).
 *
 * A reader records a category, a materiality and the round it raised in; a
 * mechanical finding carries neither a materiality nor a round and never earns
 * one. A non-material finding in design, contract, security or data carries the
 * reason it is not material.
 */
export const buildFindingRaise = (
  input: FindingRaiseInput,
  events: readonly CapsuleEvent[],
): ReviewEventBuild => {
  if (!isCategory(input.category)) {
    return refusal(
      "change.schema.invalid",
      `the category ${String(input.category)} is not declared`,
    );
  }
  if (!isRaisedBy(input.raisedBy)) {
    return refusal(
      "change.schema.invalid",
      `the raiser ${String(input.raisedBy)} is not one of ${REVIEW_FINDING_RAISED_BY.join(", ")}`,
    );
  }
  if (!oneLine(input.summary)) {
    return refusal("change.schema.invalid", "the summary is not a non-empty one-line string");
  }
  const mechanical = isMechanicalRaiser(input.raisedBy);
  if (mechanical) {
    if (input.materiality !== undefined || input.round !== undefined) {
      return refusal(
        "change.schema.invalid",
        "a mechanical finding carries no materiality and no round; it never earns one",
      );
    }
  } else {
    if (input.materiality === undefined || !isMateriality(input.materiality)) {
      return refusal(
        "change.schema.invalid",
        `a reader's finding declares a materiality: ${REVIEW_FINDING_MATERIALITIES.join(", ")}`,
      );
    }
    if (input.round === undefined || !Number.isInteger(input.round) || input.round < 1) {
      return refusal("change.schema.invalid", "a reader's finding declares the round it raised in");
    }
  }
  const nonMaterialReason =
    input.nonMaterialReason !== undefined && oneLine(input.nonMaterialReason)
      ? input.nonMaterialReason
      : undefined;
  if (
    input.materiality !== "material" &&
    (REVIEW_FINDING_NON_MATERIAL_REASON_CATEGORIES as readonly string[]).includes(input.category) &&
    nonMaterialReason === undefined
  ) {
    return refusal(
      "change.schema.invalid",
      `a non-material ${input.category} finding carries what would make it material`,
    );
  }
  if (input.materiality === "material" && input.nonMaterialReason !== undefined) {
    return refusal("change.schema.invalid", "a material finding carries no non-material reason");
  }
  if (input.line !== undefined && (!Number.isInteger(input.line) || input.line < 1)) {
    return refusal("change.schema.invalid", "the line is not a positive integer");
  }
  const checkableBy = input.checkableBy ?? (mechanical ? "lint" : "reader");
  if (!isCheckableBy(checkableBy)) {
    return refusal(
      "change.schema.invalid",
      `the checker is not one of ${REVIEW_FINDING_CHECKABLE_BY.join(", ")}`,
    );
  }
  const id = nextFindingId(events);
  const payload: Record<string, unknown> = {
    id,
    status: "raised",
    category: input.category,
    raisedBy: input.raisedBy,
    summary: input.summary,
    checkableBy,
    ...(input.materiality === undefined ? {} : { materiality: input.materiality }),
    ...(nonMaterialReason === undefined ? {} : { nonMaterialReason }),
    ...(input.path === undefined ? {} : { path: input.path }),
    ...(input.line === undefined ? {} : { line: input.line }),
    ...(input.round === undefined ? {} : { round: input.round }),
    ...(input.cites === undefined ? {} : { cites: input.cites }),
    ...(input.ticket === undefined ? {} : { ticket: input.ticket }),
  };
  return {
    ok: true,
    request: {
      changeRef: input.changeRef,
      kind: "review.finding",
      writer: "review",
      eventKey: deriveCapsuleEventKey([input.changeRef, "review.finding", "add", id]),
      payload,
    },
  };
};

/** The three transitions a finding may take from `raised` (DEC-10, AC-16). */
export type FindingTransitionInput =
  | {
      readonly verb: "resolve";
      readonly changeRef: string;
      readonly id: string;
      readonly by: string;
      readonly step?: string;
      readonly note?: string;
    }
  | {
      readonly verb: "accept";
      readonly changeRef: string;
      readonly id: string;
      readonly by: ReviewFindingAcceptor;
      readonly reason: string;
      readonly expires: string;
    }
  | {
      readonly verb: "withdraw";
      readonly changeRef: string;
      readonly id: string;
      readonly by: string;
    };

const DATE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/u;

/** Build one transition append; an illegal transition appends nothing (AC-16). */
export const buildFindingTransition = (
  input: FindingTransitionInput,
  events: readonly CapsuleEvent[],
): ReviewEventBuild => {
  const finding = foldFindings(events).find((entry) => entry.id === input.id);
  if (finding === undefined) {
    return refusal("change.ref.unresolved", `the finding ${input.id} is not recorded`);
  }
  const ordinal = String(findingEventCount(events, input.id));
  if (input.verb === "resolve") {
    if (finding.status !== "raised") {
      return refusal(
        "change.schema.invalid",
        `only a raised finding resolves; ${input.id} is ${finding.status}`,
      );
    }
    if (!oneLine(input.by))
      return refusal("change.schema.invalid", "the addressing role is missing");
    const step = input.step;
    const note = input.note;
    if (step !== undefined && !isStepId(step)) {
      return refusal("change.schema.invalid", `the step ${step} is not a PH-<nn>-S<nn> identifier`);
    }
    if (step === undefined && !oneLine(note)) {
      return refusal("change.schema.invalid", "a resolution names the step or a note");
    }
    return {
      ok: true,
      request: {
        changeRef: input.changeRef,
        kind: "review.finding",
        writer: "review",
        eventKey: deriveCapsuleEventKey([
          input.changeRef,
          "review.finding",
          "resolve",
          input.id,
          ordinal,
        ]),
        payload: {
          id: input.id,
          status: "resolved",
          addressed: {
            by: input.by,
            ...(step === undefined ? {} : { step }),
            ...(note === undefined ? {} : { note }),
          },
        },
      },
    };
  }
  if (input.verb === "accept") {
    if (finding.status !== "raised") {
      return refusal(
        "change.schema.invalid",
        `only a raised finding is accepted; ${input.id} is ${finding.status}`,
      );
    }
    if (!isAcceptor(input.by)) {
      return refusal(
        "change.schema.invalid",
        `the accepting role is not one of ${REVIEW_FINDING_ACCEPTORS.join(", ")}`,
      );
    }
    // A material finding is accepted only by the CEO; the PM accepts a useful or
    // cosmetic one (AC-15).
    if (finding.materiality === "material" && input.by !== "ceo") {
      return refusal(
        "change.role.forbidden",
        `a material finding is accepted only by the ceo; ${input.id} is material`,
      );
    }
    if (!oneLine(input.reason)) {
      return refusal("change.schema.invalid", "an acceptance carries a non-empty reason");
    }
    if (!DATE.test(input.expires)) {
      return refusal("change.schema.invalid", "an acceptance carries an expiry date (YYYY-MM-DD)");
    }
    return {
      ok: true,
      request: {
        changeRef: input.changeRef,
        kind: "review.finding",
        writer: "review",
        eventKey: deriveCapsuleEventKey([
          input.changeRef,
          "review.finding",
          "accept",
          input.id,
          ordinal,
        ]),
        payload: {
          id: input.id,
          status: "accepted",
          acceptance: { by: input.by, reason: input.reason, expires: input.expires },
        },
      },
    };
  }
  if (finding.status !== "raised") {
    return refusal(
      "change.schema.invalid",
      `only a raised finding is withdrawn; ${input.id} is ${finding.status}`,
    );
  }
  if (!oneLine(input.by))
    return refusal("change.schema.invalid", "the withdrawing role is missing");
  if (finding.raisedBy !== undefined && finding.raisedBy !== input.by) {
    return refusal(
      "change.role.forbidden",
      `only ${finding.raisedBy} withdraws ${input.id}; it was raised by that role`,
    );
  }
  return {
    ok: true,
    request: {
      changeRef: input.changeRef,
      kind: "review.finding",
      writer: "review",
      eventKey: deriveCapsuleEventKey([
        input.changeRef,
        "review.finding",
        "withdraw",
        input.id,
        ordinal,
      ]),
      payload: { id: input.id, status: "withdrawn" },
    },
  };
};

/**
 * The closures a recorded verdict lands (AC-14).
 *
 * A resolution is a claim; the next verdict moves every resolved finding to
 * `closed`, carrying the addressing step forward. Closed, withdrawn and
 * accepted findings are terminal and never move again.
 */
export const buildVerdictClosures = (
  changeRef: string,
  events: readonly CapsuleEvent[],
): readonly ReviewEventRequest[] =>
  foldFindings(events)
    .filter((finding) => finding.status === "resolved")
    .map((finding) => ({
      changeRef,
      kind: "review.finding" as const,
      writer: "review" as const,
      eventKey: deriveCapsuleEventKey([
        changeRef,
        "review.finding",
        "close",
        finding.id,
        String(findingEventCount(events, finding.id)),
      ]),
      payload: {
        id: finding.id,
        status: "closed",
        ...(finding.addressed === undefined ? {} : { addressed: finding.addressed }),
      },
    }));

/** The selected base profile's reviewer seat identity a round substitution replaced (GH-599). */
export type ReviewSeatReplacedIdentity = {
  readonly profile: string;
  readonly seat: string;
  readonly provider: string;
  readonly model: string;
};

/** The additive optional `review_seat` block a review round carries (GH-599). */
export type ReviewSeatRecord = {
  readonly seat: string;
  readonly role: string;
  readonly provider: string;
  readonly model: string;
  readonly profile: string;
  readonly substituted: boolean;
  readonly replacedSeat?: ReviewSeatReplacedIdentity;
};

/** How a recorded review seat classifies one round (GH-599, DEC-04). */
export type ReviewSeatRoundClassification = {
  readonly substituted: boolean;
  readonly independent: boolean;
  readonly nonIndependent: boolean;
};

const REVIEW_SEAT_KEYS: ReadonlySet<string> = new Set([
  "seat",
  "role",
  "provider",
  "model",
  "profile",
  "substituted",
  "replacedSeat",
]);
const REVIEW_SEAT_REPLACED_KEYS: ReadonlySet<string> = new Set([
  "profile",
  "seat",
  "provider",
  "model",
]);

const nonEmptyText = (value: unknown): string | undefined => {
  const parsed = text(value);
  return parsed === undefined || parsed.trim().length === 0 ? undefined : parsed;
};

const replacedSeatOf = (value: unknown): ReviewSeatReplacedIdentity | undefined => {
  if (!isRecord(value)) return undefined;
  if (Object.keys(value).some((key) => !REVIEW_SEAT_REPLACED_KEYS.has(key))) return undefined;
  const profile = nonEmptyText(value.profile);
  const seat = nonEmptyText(value.seat);
  const provider = nonEmptyText(value.provider);
  const model = nonEmptyText(value.model);
  if (
    profile === undefined ||
    seat === undefined ||
    provider === undefined ||
    model === undefined
  ) {
    return undefined;
  }
  return { profile, seat, provider, model };
};

/**
 * Parse one recorded `review_seat` block (GH-599, AC-01).
 *
 * The block owns exact keys `seat`, `role`, `provider`, `model`, `profile`,
 * `substituted` and the optional `replacedSeat` identity; a missing or malformed
 * block parses to `undefined`, so legacy records read unchanged.
 */
export const parseReviewSeatRecord = (value: unknown): ReviewSeatRecord | undefined => {
  if (!isRecord(value)) return undefined;
  if (Object.keys(value).some((key) => !REVIEW_SEAT_KEYS.has(key))) return undefined;
  const seat = nonEmptyText(value.seat);
  const role = nonEmptyText(value.role);
  const provider = nonEmptyText(value.provider);
  const model = nonEmptyText(value.model);
  const profile = nonEmptyText(value.profile);
  if (
    seat === undefined ||
    role === undefined ||
    provider === undefined ||
    model === undefined ||
    profile === undefined ||
    typeof value.substituted !== "boolean"
  ) {
    return undefined;
  }
  if (value.replacedSeat !== undefined) {
    if (!value.substituted) return undefined;
    const replacedSeat = replacedSeatOf(value.replacedSeat);
    if (replacedSeat === undefined) return undefined;
    return { seat, role, provider, model, profile, substituted: true, replacedSeat };
  }
  if (value.substituted) return undefined;
  return { seat, role, provider, model, profile, substituted: false };
};

/**
 * Classify a recorded review seat round (GH-599, DEC-04).
 *
 * A round whose recorded role or seat is not the reviewer seat is a
 * non-independent substitution; a reviewer-seat substitution from a later
 * profile stays substituted and independent.
 */
export const classifyReviewSeatRound = (
  record: ReviewSeatRecord,
): ReviewSeatRoundClassification => {
  const independent = record.role === "reviewer" && record.seat === "reviewer";
  return {
    substituted: record.substituted || !independent,
    independent,
    nonIndependent: !independent,
  };
};

/**
 * The `review verdict` append: the delivered `review.verdict` kind (DEC-12).
 *
 * The event identity carries the reader, the round and the verdict (DEC-18), so
 * two readers' verdicts at one round never collide and a re-run with the same
 * reader, round and verdict is an idempotent replay. The payload keeps its
 * declared fields; only the identity grows.
 */
export const buildReviewVerdict = (input: {
  readonly changeRef: string;
  readonly reader: string;
  readonly round: number;
  readonly verdict: "pass" | "fail";
  readonly artifact?: string;
}): ReviewEventBuild => {
  const reader = input.reader.trim();
  if (reader.length === 0) {
    return refusal("change.schema.invalid", "a verdict names its reader");
  }
  if (!Number.isInteger(input.round) || input.round < 1) {
    return refusal("change.schema.invalid", "a verdict names its round (an integer from 1)");
  }
  if (input.verdict !== "pass" && input.verdict !== "fail") {
    return refusal("change.schema.invalid", "the verdict is pass or fail");
  }
  return {
    ok: true,
    request: {
      changeRef: input.changeRef,
      kind: "review.verdict",
      writer: "review",
      eventKey: deriveCapsuleEventKey([
        input.changeRef,
        "review.verdict",
        reader,
        "round",
        String(input.round),
        input.verdict,
      ]),
      payload: {
        iteration: input.round,
        verdict: input.verdict,
        ...(input.artifact === undefined ? {} : { artifact: input.artifact }),
      },
    },
  };
};
