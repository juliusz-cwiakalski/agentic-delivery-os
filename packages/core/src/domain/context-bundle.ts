/**
 * The just-in-time context-bundle builder (GH-436 F-1; DEC-01, DEC-02, DEC-16,
 * DEC-21, DEC-22; AC-01, AC-03, AC-04, AC-05, AC-21).
 *
 * Pure by construction: a bundle is a deterministic projection of one change's
 * parsed contract for one role at one moment. The builder holds the mandatory
 * set per role, lets a phase widen it through `contextFor` and never lets it
 * remove a mandatory section (DEC-02). The hash is a sha256 over the emitted
 * body, so two builds from the same five inputs are byte-identical and carry
 * the same hash (DEC-22, AC-04).
 */
import {
  CONTEXT_BUNDLE_MANDATORY_SECTIONS,
  CONTEXT_BUNDLE_SCHEMA_ID,
  CONTEXT_BUNDLE_SECTION_ORDER,
  type ContextBundleDocument,
  type ContextBundleMissingItem,
  type ContextBundleRole,
  type ContextBundleSection,
  type ContextBundleShape,
  type ContextBundleWatchlist,
  type ContractDocument,
  type ContractWorkPhase,
} from "#contracts";
import type { ContextBundleScopes } from "../contracts/context-bundle.js";
import {
  type BundleSectionValues,
  bundleSectionLines,
  computeBundleMeasures,
  warningForBundle,
} from "./bundle-measures.js";
import { sha256Hex } from "./sha256.js";
import { deriveWorkflowShape } from "./workflow-state.js";

/** The ticket input a bundle carries, when the tracker was read (AC-01). */
export type ContextBundleTicket = {
  readonly title?: string;
  readonly body?: string;
  /** The ticket's typed block: the checks the card must leave with obligations (AC-07). */
  readonly checks?: readonly ContextBundleTicketCheck[];
};

/** One check a ticket's typed block names, as the preflight reads it (AC-07). */
export type ContextBundleTicketCheck = {
  readonly id: string;
  readonly statement: string;
};

/** The five declared bundle inputs plus the optional beside-the-contract facts. */
export type ContextBundleBuildInput = {
  /** One: the parsed contract. */
  readonly document: ContractDocument;
  /** Two: the role the bundle is served to. */
  readonly role: ContextBundleRole;
  /** Three: the role's current state. */
  readonly state: string;
  /** Four: the phase, when the role anchors on one. */
  readonly phase?: string;
  /** Five: the active flags (defaults to the contract's active flags). */
  readonly flags?: readonly string[];
  /** The ticket section, when the tracker read happened. */
  readonly ticket?: ContextBundleTicket;
  /** The handover section, when one was committed. */
  readonly handover?: unknown;
  /** A shape override; otherwise derived from the phases and the flags. */
  readonly shape?: ContextBundleShape;
  /**
   * The reviewer watchlist projection over the change diff (GH-438 PH-05,
   * AC-05): only supplied when a changed-path read happened.
   */
  readonly watchlist?: ContextBundleWatchlist;
  /**
   * The three resolved local-state scopes (GH-567), present only when the
   * caller supplies them.
   */
  readonly scopes?: ContextBundleScopes;
};

/**
 * The shape of a bundle: the contract's shape, with the served flags as the
 * input. The served set is intersected with the contract's declared flags, so
 * the derivation reads typed flag names and the header still prints what the
 * caller served.
 */
export const contextBundleShapeOf = (
  document: ContractDocument,
  flags: readonly string[],
): ContextBundleShape =>
  deriveWorkflowShape({
    ...document,
    flags: {
      ...document.flags,
      active: document.flags.active.filter((flag) => flags.includes(flag)),
    },
  });

const phaseOf = (
  document: ContractDocument,
  phaseId: string | undefined,
): ContractWorkPhase | undefined =>
  phaseId === undefined ? undefined : document.work.phases.find((phase) => phase.id === phaseId);

/**
 * Whether the card covers one ticket check (AC-07).
 *
 * The join is the preflight's declared textual one: the check's identifier or
 * statement appears in an obligation's establishing text, observable, predicate
 * or test, in a criterion's statement, or in a fact's statement. It is a join
 * over typed values, never a model call.
 */
const cardCoversCheck = (document: ContractDocument, check: ContextBundleTicketCheck): boolean => {
  const haystack = [
    ...document.proofs.obligations.flatMap((obligation) => [
      obligation.establishes,
      obligation.observable,
      obligation.predicate,
      obligation.test ?? "",
    ]),
    ...document.criteria.map((criterion) => criterion.statement),
    ...document.facts.map((fact) => fact.statement),
  ];
  return haystack.some((text) => text.includes(check.id) || text.includes(check.statement));
};

/** The first ticket check the card leaves without an obligation, if any. */
const uncoveredCheckOf = (
  document: ContractDocument,
  checks: readonly ContextBundleTicketCheck[] | undefined,
): ContextBundleTicketCheck | undefined =>
  checks === undefined ? undefined : checks.find((check) => !cardCoversCheck(document, check));

/**
 * The ordered section set for a role at a phase.
 *
 * A `contextFor` add-on may only widen the mandatory set; an exclusion that
 * names a mandatory section is ignored, so a phase never removes one (DEC-02).
 */
export const selectBundleSections = (
  role: ContextBundleRole,
  document: ContractDocument,
  phaseId?: string,
): readonly ContextBundleSection[] => {
  const mandatory = CONTEXT_BUNDLE_MANDATORY_SECTIONS[role];
  const mandatorySet = new Set<ContextBundleSection>(mandatory);
  const addOn = phaseOf(document, phaseId)?.contextFor?.[role];
  const selected = new Set<ContextBundleSection>(mandatory);
  for (const section of addOn?.include ?? []) selected.add(section);
  for (const section of addOn?.exclude ?? []) {
    if (!mandatorySet.has(section)) selected.delete(section);
  }
  return CONTEXT_BUNDLE_SECTION_ORDER.filter((section) => selected.has(section));
};

/**
 * The content of every section a bundle could carry. A section the builder
 * cannot produce is absent from the result and becomes a `missing` entry when
 * it is in the selected set.
 */
export const contextSectionValues = (input: ContextBundleBuildInput): BundleSectionValues => {
  const document = input.document;
  const phase = phaseOf(document, input.phase);
  return {
    ...(input.ticket === undefined ? {} : { ticket: input.ticket }),
    goal: document.goal,
    facts: document.facts,
    criteria: document.criteria,
    decisions: document.decisions,
    proofs: document.proofs,
    work:
      phase === undefined
        ? document.work
        : {
            phases: [phase],
            ...(document.work.commands === undefined ? {} : { commands: document.work.commands }),
          },
    flags: document.flags,
    ...(() => {
      const notes = (document.notes ?? []).filter(
        (note) => note.archived !== true && (note.readBy ?? []).includes(input.role),
      );
      return notes.length === 0 ? {} : { notes };
    })(),
    ...(input.handover === undefined ? {} : { handover: input.handover }),
    state: { state: input.state, ...(input.phase === undefined ? {} : { phase: input.phase }) },
  };
};

const missingReasonOf = (section: ContextBundleSection): string =>
  section === "ticket"
    ? "the tracker read was not supplied"
    : section === "handover"
      ? "no handover was committed for that phase"
      : `the contract carries no ${section} section`;

/** Build a bundle: the ordered section ids, the missing list, the measures and the hash. */
export const buildContextBundle = (input: ContextBundleBuildInput): ContextBundleDocument => {
  const flags = input.flags ?? input.document.flags.active;
  const shape = input.shape ?? contextBundleShapeOf(input.document, flags);
  const sections = selectBundleSections(input.role, input.document, input.phase);
  const values = contextSectionValues(input);
  const uncovered =
    shape === "light" && input.role === "coder"
      ? uncoveredCheckOf(input.document, input.ticket?.checks)
      : undefined;
  const served = uncovered === undefined ? sections : [];
  const missing: ContextBundleMissingItem[] = served
    .filter((section) => values[section] === undefined)
    .map((section) => ({ section, reason: missingReasonOf(section) }));
  const contentLines = Object.fromEntries(
    served
      .filter((section) => values[section] !== undefined)
      .map((section) => [section, bundleSectionLines(section, values[section])]),
  );
  const measures = computeBundleMeasures(contentLines, input.document.criteria);
  const warning = warningForBundle(measures, shape, contentLines);
  const refusal =
    uncovered === undefined
      ? undefined
      : {
          code: "change.coverage.missing" as const,
          check: uncovered.id,
          detail: `the card leaves the ticket check ${uncovered.id} without an obligation`,
        };
  const headerWithoutHash = {
    shape,
    flags,
    role: input.role,
    ...(input.phase === undefined ? {} : { phase: input.phase }),
    state: input.state,
    revision: input.document.revision,
  };
  const bundle = `sha256:${sha256Hex(
    JSON.stringify({
      header: headerWithoutHash,
      sections: served,
      missing,
      measures,
      ...(refusal === undefined ? {} : { refusal }),
      ...(input.watchlist === undefined ? {} : { watchlist: input.watchlist }),
      ...(input.scopes === undefined ? {} : { scopes: input.scopes }),
    }),
  )}`;
  return {
    schemaVersion: CONTEXT_BUNDLE_SCHEMA_ID,
    header: { ...headerWithoutHash, bundle },
    sections: served,
    missing,
    measures,
    ...(warning === undefined ? {} : { warning }),
    ...(refusal === undefined ? {} : { refusal }),
    ...(input.watchlist === undefined ? {} : { watchlist: input.watchlist }),
    ...(input.scopes === undefined ? {} : { scopes: input.scopes }),
  };
};

/** One resolved on-demand section. */
export type ContextSectionRead =
  | {
      readonly ok: true;
      readonly section: ContextBundleSection;
      readonly itemId?: string;
      readonly value: unknown;
    }
  | { readonly ok: false; readonly reason: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const itemWithin = (value: unknown, itemId: string): unknown => {
  // A handover is addressed by the phase it belongs to: `handover.PH-05` resolves
  // the entry whose `phase` is PH-05, never a key of that name (DEC-03, AC-11).
  if (Array.isArray(value)) {
    return value.find(
      (entry) => isRecord(entry) && (entry.id === itemId || entry.phase === itemId),
    );
  }
  if (isRecord(value)) {
    if (value.phase === itemId) return value;
    for (const key of ["phases", "taken", "openQuestions", "obligations", "tests"]) {
      const nested = value[key];
      if (!Array.isArray(nested)) continue;
      const found = nested.find((entry) => isRecord(entry) && entry.id === itemId);
      if (found !== undefined) return found;
    }
    return value[itemId];
  }
  return undefined;
};

/**
 * Resolve a section identifier (`criteria`, `criteria.AC-02`, `work.PH-03`) from
 * the section values a bundle could carry. The section name is the same
 * vocabulary a bundle prints (DEC-01).
 */
export const readContextSection = (values: BundleSectionValues, id: string): ContextSectionRead => {
  const [sectionName, itemId] = id.split(".", 2) as [string, string | undefined];
  if (!(CONTEXT_BUNDLE_SECTION_ORDER as readonly string[]).includes(sectionName)) {
    return { ok: false, reason: `the section ${sectionName} is not a declared bundle section` };
  }
  const section = sectionName as ContextBundleSection;
  const value = values[section];
  if (value === undefined) {
    return { ok: false, reason: `the ${section} section is not served in this bundle` };
  }
  if (itemId === undefined) return { ok: true, section, value };
  const item = itemWithin(value, itemId);
  if (item === undefined) {
    return { ok: false, reason: `the ${section} section carries no item ${itemId}` };
  }
  return { ok: true, section, itemId, value: item };
};
