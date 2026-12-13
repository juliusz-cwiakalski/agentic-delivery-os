/**
 * The PM brief as state plus typed open items (GH-436 F-3; DEC-07; AC-07).
 *
 * Pure by construction: the projection and the renderer are total functions of
 * their inputs, with no clock, no filesystem and no ambient environment. The
 * brief answers the PM's question — what is the state, and what is still open —
 * and never becomes a second ledger: no timestamp, duration, token count or
 * retrospective note is projected, by type and by construction.
 *
 * The state arrives from the caller (the workflow fold once it ships); the open
 * items arrive as the delivered `change.open-items.v1` document; the flags and
 * the accepted decisions arrive from the one change contract.
 */
import {
  type ChangeBlockerItem,
  type ChangeDecisionItem,
  type ChangeOpenItemsDocument,
  type ChangeQuestionItem,
  type ContractDocument,
  type ContractFlag,
  WORKFLOW_STATES,
  type WorkflowState,
} from "#contracts";
import type { BundleReadReport } from "./bundle-measures.js";
import { rankedOpenItems } from "./change-open-items.js";

/** The change-brief payload schema identifier (DEC-07). */
export const CHANGE_BRIEF_SCHEMA_ID = "delivery.change-brief.v1" as const;

/** One open item as the brief carries it: identity and text, never a time. */
export type ChangeBriefOpenItem = {
  readonly list: "blockers" | "questions" | "decisions";
  readonly ref: number;
  readonly text: string;
  readonly owner: string;
  /** The phase the item is due by, when it declares one. */
  readonly due?: string;
  /** A question's default; an owner gate carries none. */
  readonly default?: string;
};

/** One add-on a flag owes, the state it is due by and whether the fold has reached it. */
export type ChangeBriefAddOn = {
  readonly name: string;
  readonly due: WorkflowState;
  readonly met: boolean;
};

/** One active flag with its add-ons. */
export type ChangeBriefFlag = {
  readonly flag: ContractFlag;
  readonly addOns: readonly ChangeBriefAddOn[];
};

/** One accepted decision, as one line. */
export type ChangeBriefDecision = {
  readonly id: string;
  readonly choice: string;
};

/** The last confirmed handover's summary, or its classified absence. */
export type ChangeBriefHandover =
  | {
      readonly state: "present";
      readonly phase: string;
      readonly done: readonly string[];
      readonly deviations: readonly string[];
    }
  | { readonly state: "absent" };

/** The complete `delivery.change-brief.v1` payload (DEC-07). */
export type ChangeBriefPayload = {
  readonly schemaVersion: typeof CHANGE_BRIEF_SCHEMA_ID;
  readonly changeRef: string;
  readonly title: string;
  readonly revision: number;
  /** The folded lifecycle state; the brief reads it and never writes it. */
  readonly state: WorkflowState;
  readonly openItems: readonly ChangeBriefOpenItem[];
  readonly flags: readonly ChangeBriefFlag[];
  readonly decisions: readonly ChangeBriefDecision[];
  readonly handover: ChangeBriefHandover;
  /**
   * The host-local read measures (DEC-17, AC-32): the fetch rate per role and
   * phase against its reported 10 percent target, and the served-read
   * amplification against its reported 5x target. Both are signals, never a
   * gate, and neither carries a time.
   */
  readonly readTelemetry?: BundleReadReport;
  /** The sections the brief could not read; never silence (DEC-07). */
  readonly missing: readonly string[];
};

/** The handover summary a caller supplies when one is stored. */
export type ChangeBriefHandoverInput = {
  readonly phase: string;
  readonly done: readonly string[];
  readonly deviations: readonly string[];
};

/** One finding the definition of done reads: its identity, status and route. */
export type DefinitionOfDoneFinding = {
  readonly id: string;
  readonly status: string;
  readonly route?: string;
};

/** The definition of done rule over the change's findings (DEC-23, AC-17). */
export type DefinitionOfDone = {
  readonly met: boolean;
  readonly openFindings: readonly string[];
  readonly findings: readonly {
    readonly id: string;
    readonly status: string;
    readonly open: boolean;
    readonly route?: string;
  }[];
};

/** The statuses that close a finding for the definition of done (AC-17). */
const SETTLED_FINDING_STATUSES = new Set(["closed", "withdrawn", "accepted"]);

/**
 * The definition of done view's open-finding rule (DEC-23, AC-17).
 *
 * A finding is settled only when it is closed, withdrawn or accepted; any other
 * status is open and the definition of done is not met. The view is a pure
 * projection of the folded `review.finding` records and carries no time.
 */
export const definitionOfDoneOf = (
  findings: readonly DefinitionOfDoneFinding[],
): DefinitionOfDone => {
  const projected = findings.map((finding) => ({
    id: finding.id,
    status: finding.status,
    open: !SETTLED_FINDING_STATUSES.has(finding.status),
    ...(finding.route === undefined ? {} : { route: finding.route }),
  }));
  const openFindings = projected.filter((finding) => finding.open).map((finding) => finding.id);
  return { met: openFindings.length === 0, openFindings, findings: projected };
};

/** The inputs the projection consumes; every one is injected. */
export type ChangeBriefInput = {
  readonly document: ContractDocument;
  readonly state: WorkflowState;
  /** The typed open-items store; absent means the verified-empty document. */
  readonly openItems?: ChangeOpenItemsDocument;
  /** The last confirmed handover entry; absent is a classified absence. */
  readonly handover?: ChangeBriefHandoverInput;
  /** The host-local read measures, folded from the store; absent adds no line. */
  readonly readTelemetry?: BundleReadReport;
  /** The one pure owner add-on rule's answer; absent falls back to position-met. */
  readonly ownerAddOns?: OwnerAddOnReport;
};

/**
 * The add-on each flag owes, with the state the add-on is due by (15 part 2).
 *
 * The state is the fold's own vocabulary: an add-on is met when the lifecycle
 * has reached the state that guarantees it, so the brief reads the same truth
 * `workflow next` prints instead of judging a second time.
 */
export const CHANGE_BRIEF_FLAG_ADD_ONS = {
  security: [
    { name: "a security-aimed review", due: "review" },
    { name: "acceptance tests written first", due: "delivery" },
  ],
  data: [
    { name: "the pre-code reader", due: "delivery" },
    { name: "a concurrency rehearsal", due: "delivery" },
    { name: "acceptance tests written first", due: "delivery" },
  ],
  contract: [
    { name: "the pre-code reader", due: "delivery" },
    { name: "a consumer check", due: "gates" },
  ],
  irreversible: [
    { name: "a rollback plan", due: "delivery" },
    { name: "sign-off", due: "pr" },
  ],
  "environment-bound": [
    { name: "the exact CI job battery", due: "gates" },
    { name: "a check of the integration branch after merge", due: "pr" },
    { name: "a mutation battery", due: "gates" },
  ],
  "first-of-a-kind": [{ name: "the pre-code reader", due: "delivery" }],
  "thin-coverage": [{ name: "characterization tests first", due: "delivery" }],
  "protected-path": [
    { name: "a deep review", due: "review" },
    { name: "an owner gate when the change touches the map", due: "pr" },
  ],
} as const satisfies Readonly<
  Record<ContractFlag, readonly { name: string; due: WorkflowState }[]>
>;

/** The position of a state in the declared nine-state order. */
const stateIndex = (state: WorkflowState): number =>
  WORKFLOW_STATES.indexOf(state) === -1 ? 0 : WORKFLOW_STATES.indexOf(state);

/** Whether the fold has reached the state an add-on is due by. */
export const addOnMet = (state: WorkflowState, due: WorkflowState): boolean =>
  stateIndex(state) >= stateIndex(due);

/** The owner-signable add-on names, declared once (GH-517 API-4, DEC-04). */
const OWNER_SIGN_OFF_FLAG = "irreversible" as const;
const OWNER_SIGN_OFF_NAME = "sign-off" as const;
const PROTECTED_TOUCH_FLAG = "protected-path" as const;
const PROTECTED_TOUCH_NAME = "an owner gate when the change touches the map" as const;

/** One add-on's derived met-ness (GH-517 API-4). */
export type OwnerAddOnEntry = {
  readonly flag: ContractFlag;
  readonly name: string;
  readonly due: WorkflowState;
  readonly ownerSignable: boolean;
  readonly applicable: boolean;
  readonly met: boolean;
  /** The deterministic key and text a stored owner gate is materialized with. */
  readonly key: string;
  readonly text: string;
};

/** The one pure owner add-on rule's answer (GH-517 API-4). */
export type OwnerAddOnReport = {
  readonly addOns: readonly OwnerAddOnEntry[];
  /** The applicable, owner-signable, unmet add-ons a sync materializes. */
  readonly missing: readonly OwnerAddOnEntry[];
  readonly ownerGatesCleared: boolean;
};

const ownerGateTextOf = (flag: ContractFlag, name: string): string =>
  `owner gate: ${flag} requires ${name}`;

/**
 * Derive every active flag's add-on met-ness and `ownerGatesCleared` (GH-517
 * API-4, DEC-04).
 *
 * Position-met is the delivered rule for every add-on except the two the owner
 * signs: `irreversible` sign-off is met only by an `irreversible` signature, and
 * the `protected-path` owner gate is applicable only when the change touches the
 * map and met only by a `protected-path` signature. The function reads no clock,
 * file, environment or event store; the caller supplies the flags, the folded
 * state, the recorded signatures and the touch fact.
 */
export const ownerAddOnsOf = (input: {
  readonly activeFlags: readonly ContractFlag[];
  readonly state: WorkflowState;
  readonly signedFlags: readonly string[];
  readonly touchesMap: boolean;
}): OwnerAddOnReport => {
  const signed = new Set(input.signedFlags);
  const addOns: OwnerAddOnEntry[] = [];
  for (const flag of input.activeFlags) {
    for (const addOn of CHANGE_BRIEF_FLAG_ADD_ONS[flag]) {
      const signOff = flag === OWNER_SIGN_OFF_FLAG && addOn.name === OWNER_SIGN_OFF_NAME;
      const protectedTouch =
        flag === PROTECTED_TOUCH_FLAG && addOn.name === PROTECTED_TOUCH_NAME;
      const ownerSignable = signOff || protectedTouch;
      const applicable = protectedTouch ? input.touchesMap : true;
      const met = signOff
        ? signed.has(OWNER_SIGN_OFF_FLAG)
        : protectedTouch
          ? !input.touchesMap || signed.has(PROTECTED_TOUCH_FLAG)
          : addOnMet(input.state, addOn.due);
      addOns.push({
        flag,
        name: addOn.name,
        due: addOn.due,
        ownerSignable,
        applicable,
        met,
        key: `${flag}:${addOn.name}`,
        text: ownerGateTextOf(flag, addOn.name),
      });
    }
  }
  const missing = addOns.filter((addOn) => addOn.ownerSignable && addOn.applicable && !addOn.met);
  return {
    addOns,
    missing,
    ownerGatesCleared: missing.length === 0,
  };
};

/** Project one active flag and its add-ons. */
const flagOf = (
  flag: ContractFlag,
  state: WorkflowState,
  report: OwnerAddOnReport | undefined,
): ChangeBriefFlag => {
  const derived = new Map(
    (report?.addOns ?? [])
      .filter((addOn) => addOn.flag === flag)
      .map((addOn) => [addOn.name, addOn.met] as const),
  );
  return {
    flag,
    addOns: CHANGE_BRIEF_FLAG_ADD_ONS[flag].map((addOn) => ({
      name: addOn.name,
      due: addOn.due,
      met: derived.get(addOn.name) ?? addOnMet(state, addOn.due),
    })),
  };
};

/** Project one ranked open item without any time value (DEC-07, AC-07). */
const openItemOf = (ranked: ReturnType<typeof rankedOpenItems>[number]): ChangeBriefOpenItem => {
  if (ranked.list === "questions") {
    const question = ranked.item as ChangeQuestionItem;
    return {
      list: "questions",
      ref: question.ref,
      text: question.text,
      owner: question.owner,
      ...(question.default === undefined ? {} : { default: question.default }),
    };
  }
  const item = ranked.item as ChangeBlockerItem | ChangeDecisionItem;
  return {
    list: ranked.list,
    ref: item.ref,
    text: item.text,
    owner: item.owner,
    due: item.due,
  };
};

/**
 * Project the PM brief from the contract, the folded state, the typed open
 * items and the last handover.
 *
 * The projection is total and deterministic: identical inputs produce identical
 * bytes, and no field can carry a timestamp, a duration, a token count or a
 * retrospective note because the payload type declares none.
 */
export const changeBriefProjection = (input: ChangeBriefInput): ChangeBriefPayload => {
  const document = input.document;
  const openItems =
    input.openItems === undefined ? [] : rankedOpenItems(input.openItems).map(openItemOf);
  const decisions = document.decisions.taken
    .filter((decision) => decision.status === "accepted")
    .map((decision) => ({ id: decision.id, choice: decision.choice }));
  const missing: string[] = [];
  if (input.openItems === undefined) missing.push("open-items");
  if (input.handover === undefined) missing.push("handover");
  return {
    schemaVersion: CHANGE_BRIEF_SCHEMA_ID,
    changeRef: document.changeRef,
    title: document.title,
    revision: document.revision,
    state: input.state,
    openItems,
    flags: document.flags.active.map((flag) => flagOf(flag, input.state, input.ownerAddOns)),
    decisions,
    handover:
      input.handover === undefined
        ? { state: "absent" }
        : {
            state: "present",
            phase: input.handover.phase,
            done: input.handover.done,
            deviations: input.handover.deviations,
          },
    ...(input.readTelemetry === undefined ? {} : { readTelemetry: input.readTelemetry }),
    missing,
  };
};

/** The next allowed command after reading the brief: the one state read. */
export const changeBriefNextCommand = (changeRef: string): string => `workflow next ${changeRef}`;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const listText = (values: readonly string[]): string =>
  values.length === 0 ? "none" : values.join(", ");

/** Render one open item as one ranked line, with no time in it. */
const openItemLine = (item: ChangeBriefOpenItem): string => {
  const due = item.due === undefined ? "" : ` due=${item.due}`;
  const def = item.default === undefined ? "" : ` default=${item.default}`;
  return `${item.list}#${String(item.ref)} ${item.text} owner=${item.owner}${due}${def}`;
};

/** Render one flag's unmet add-ons, or `met`. */
const flagLine = (flag: ChangeBriefFlag): string => {
  const unmet = flag.addOns.filter((addOn) => !addOn.met).map((addOn) => addOn.name);
  return unmet.length === 0 ? `${flag.flag}  met` : `${flag.flag}  unmet: ${unmet.join(", ")}`;
};

/**
 * Render the change brief deterministically for a person.
 *
 * The renderer reads the payload only; the binary name is the injected brand.
 */
export const renderChangeBriefHuman = (payload: ChangeBriefPayload, binaryName: string): string => {
  const out: string[] = [
    `${binaryName} brief change ${payload.changeRef}`,
    `title  ${payload.title}`,
    `state  ${payload.state}  revision ${String(payload.revision)}`,
    "flags:",
  ];
  if (payload.flags.length === 0) out.push("  none");
  for (const flag of payload.flags) out.push(`  ${flagLine(flag)}`);
  out.push("open items:");
  if (payload.openItems.length === 0) out.push("  none");
  for (const item of payload.openItems) out.push(`  ${openItemLine(item)}`);
  out.push("decisions:");
  if (payload.decisions.length === 0) out.push("  none accepted");
  for (const decision of payload.decisions) out.push(`  ${decision.id}  ${decision.choice}`);
  out.push(
    payload.handover.state === "absent"
      ? "handover  absent"
      : `handover  ${payload.handover.phase}  done: ${listText(payload.handover.done)}  deviations: ${listText(payload.handover.deviations)}`,
  );
  if (payload.readTelemetry !== undefined) {
    const read = payload.readTelemetry;
    out.push("read telemetry:");
    out.push(
      `  rate  ${String(read.ratePercent)}%  target ${String(read.targetPercent)}%  ${read.withinTarget ? "within" : "over"}`,
    );
    for (const scope of read.scopes) {
      out.push(
        `  ${scope.role}${scope.phase === undefined ? "" : `/${scope.phase}`}  ${String(scope.ratePercent)}%  (${String(scope.bundles)} bundles, ${String(scope.fetches)} fetches)`,
      );
    }
    out.push(
      read.amplification === null
        ? "  amplification  absent"
        : `  amplification  ${read.amplification.toFixed(2)}x  target <= ${String(read.amplificationTarget)}x`,
    );
  }
  out.push(`missing  ${listText(payload.missing)}`);
  out.push(`next  ${changeBriefNextCommand(payload.changeRef)}`);
  return out.join("\n");
};

/** Whether a value is a projected change brief (the human-render guard). */
export const isChangeBriefPayload = (value: unknown): value is ChangeBriefPayload =>
  isRecord(value) &&
  value.schemaVersion === CHANGE_BRIEF_SCHEMA_ID &&
  typeof value.changeRef === "string" &&
  typeof value.state === "string";
