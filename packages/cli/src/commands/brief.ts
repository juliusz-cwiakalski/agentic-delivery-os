/**
 * The read-only `brief` command definition (GH-228 F-1, D6; GH-436 F-3).
 *
 * The handler owns no stream writes and chooses no exit code. The portfolio
 * form reuses `collectStatusFacts` so one invocation performs exactly the same
 * read set as one status invocation; every source is injected through the same
 * runtime. The additive `change <ref>` form serves the PM's brief as state plus
 * typed open items and reads no ledger (DEC-07, AC-07).
 */
import {
  type BundleReadReport,
  type ChangeBriefDefinitionOfDone,
  type ChangeBriefOpenPause,
  type ChangeBriefPayload,
  changeBriefProjection,
  type OwnerAddOnReport,
  projectBrief,
  renderBriefHuman,
} from "@delivery-os/core";
import {
  type BrandIdentity,
  type BriefPayload,
  type ChangeOpenItemsDocument,
  type ContractDocument,
  FALLBACK_INVOCATION_CODE,
  type WorkflowState,
} from "@delivery-os/core/contracts";
import type { CommandDefinition } from "../index.js";
import { renderChangeBriefText } from "../output/change-brief-text.js";
import { collectStatusFacts, type StatusCommandRuntime } from "./status.js";

/** The brief runtime is the status runtime: the same injected reader set. */
export type BriefCommandRuntime = StatusCommandRuntime;

/** One stored contract read; the same shape the contract and context families consume. */
export type BriefChangeContractRead =
  | { readonly ok: true; readonly ref: string; readonly document: ContractDocument }
  | {
      readonly ok: false;
      readonly code: string;
      readonly detail: string;
      readonly remediationHint?: string;
    };

/** One typed open-items read: the document, a verified absence, or a refusal. */
export type BriefChangeOpenItemsRead =
  | { readonly ok: true; readonly document?: ChangeOpenItemsDocument }
  | { readonly ok: false; readonly code: string; readonly detail: string };

/** The handover summary the brief serves, or its classified absence. */
export type BriefChangeHandoverSummary = {
  readonly phase: string;
  readonly done: readonly string[];
  readonly deviations: readonly string[];
};

/** One substituted review round reported by brief change (GH-599 DEC-04). */
export type BriefSubstitutedRound = {
  readonly round: number;
  readonly role: string;
  readonly seat: string;
  readonly provider: string;
  readonly model: string;
  readonly profile: string;
  readonly substituted: boolean;
  readonly independent: boolean;
  readonly nonIndependent: boolean;
  readonly independentReview: "satisfied" | "unsatisfied";
  readonly replacedSeat?: {
    readonly profile: string;
    readonly seat: string;
    readonly provider: string;
    readonly model: string;
  };
};

/** The shared review-seat read result brief change consumes (GH-599). */
export type BriefReviewSeatsRead =
  | { readonly ok: true; readonly rounds: readonly BriefSubstitutedRound[] }
  | { readonly ok: false; readonly reason?: string };

/** One additive same-repository conflict verdict entry (GH-439 AC-06). */
export type BriefConflictEntry = NonNullable<ChangeBriefPayload["conflicts"]>[number];

/** Everything the `brief change` handler reads; all I/O is injected. */
export type ChangeBriefRuntime = {
  readonly read: (changeRef: string) => BriefChangeContractRead;
  /** The typed open-items store; an absent file is a verified-empty document. */
  readonly openItems: (changeRef: string) => BriefChangeOpenItemsRead;
  /** The last confirmed handover entry, when one is stored. */
  readonly handover: (changeRef: string) => BriefChangeHandoverSummary | undefined;
  /** The folded lifecycle state, injected by the composition. */
  readonly state: (changeRef: string) => WorkflowState;
  /** The host-local read measures (DEC-17, AC-32); absent adds no line. */
  readonly readTelemetry?: (changeRef: string) => BundleReadReport | undefined;
  /** The one pure owner add-on rule (GH-517 API-4); absent keeps position-met. */
  readonly ownerAddOns?: (
    changeRef: string,
  ) => Promise<OwnerAddOnReport | undefined> | OwnerAddOnReport | undefined;
  /** The definition-of-done obligation proof view (GH-438 AC-07); absent adds no lines. */
  readonly readDefinitionOfDone?: (
    changeRef: string,
  ) => Promise<ChangeBriefDefinitionOfDone | undefined> | ChangeBriefDefinitionOfDone | undefined;
  /** The shared review-seat reader; absent reports no substituted rounds (GH-599). */
  readonly readReviewSeats?: (changeRef: string) => BriefReviewSeatsRead;
  /** The additive same-repository conflict verdicts concerning the change (GH-439); absent adds nothing. */
  readonly readConflicts?: (
    changeRef: string,
  ) =>
    | Promise<readonly BriefConflictEntry[] | undefined>
    | readonly BriefConflictEntry[]
    | undefined;
  /** The open pause read from the change's own capsule frames (GH-557); absent adds nothing. */
  readonly readOpenPause?: (
    changeRef: string,
  ) => ChangeBriefOpenPause | undefined;
};

const CHANGE_REF = /^[A-Z][A-Z0-9]*-[0-9]+$/u;

const isChangeRef = (value: string | undefined): value is string =>
  value !== undefined && CHANGE_REF.test(value);

const invocationFailure = (summary: string) => ({
  error: { kind: "fallback", code: FALLBACK_INVOCATION_CODE, summary },
});

const changeFailure = (code: string, detail: string, remediationHint?: string) => ({
  error: {
    kind: "change",
    code,
    summary: remediationHint === undefined ? detail : `${detail} ${remediationHint}`,
    ...(remediationHint === undefined ? {} : { remediationHint }),
  },
});

/** The additive `change` verb: the PM brief as state plus typed open items (DEC-07). */
const changeHandler = async (
  runtime: ChangeBriefRuntime,
  positionals: readonly string[],
): Promise<Record<string, unknown>> => {
  const ref = positionals[1];
  if (!isChangeRef(ref)) {
    return invocationFailure("brief change requires: change <ref>");
  }
  const read = runtime.read(ref);
  if (!read.ok) return changeFailure(read.code, read.detail, read.remediationHint);
  const openItems = runtime.openItems(ref);
  if (!openItems.ok) return changeFailure(openItems.code, openItems.detail);
  const handover = runtime.handover(ref);
  const readTelemetry = runtime.readTelemetry?.(ref);
  const ownerAddOns = await runtime.ownerAddOns?.(ref);
  const definitionOfDone = await runtime.readDefinitionOfDone?.(ref);
  const reviewSeats = runtime.readReviewSeats?.(ref);
  const substitutedRounds = reviewSeats !== undefined && reviewSeats.ok ? reviewSeats.rounds : [];
  const conflicts = await runtime.readConflicts?.(ref);
  const openPause = runtime.readOpenPause?.(ref);
  return {
    data: changeBriefProjection({
      document: read.document,
      state: runtime.state(ref),
      ...(openItems.document === undefined ? {} : { openItems: openItems.document }),
      ...(handover === undefined ? {} : { handover }),
      ...(readTelemetry === undefined ? {} : { readTelemetry }),
      ...(ownerAddOns === undefined ? {} : { ownerAddOns }),
      ...(definitionOfDone === undefined ? {} : { definitionOfDone }),
      ...(substitutedRounds.length === 0 ? {} : { substitutedRounds }),
      ...(conflicts === undefined || conflicts.length === 0 ? {} : { conflicts }),
      ...(openPause === undefined ? {} : { openPause }),
    }),
  };
};

/** Build the `brief` command definition over the injected status and change readers. */
export const createBriefCommandDefinition = (
  runtime: BriefCommandRuntime,
  change?: ChangeBriefRuntime,
): CommandDefinition => ({
  flags: [],
  positionals: { max: 2 },
  humanText: (data: unknown, brand: BrandIdentity): string => {
    const changeText = renderChangeBriefText(data, brand);
    if (changeText !== undefined) return changeText;
    return renderBriefHuman(data as BriefPayload, brand);
  },
  handler: async ({ positionals }) => {
    if (positionals[0] === "change") {
      if (change === undefined) {
        return invocationFailure("the brief change runtime is not configured");
      }
      return await changeHandler(change, positionals);
    }
    if (positionals.length > 0) {
      return invocationFailure("brief requires no positional, or: brief change <ref>");
    }
    return { data: projectBrief(await collectStatusFacts(runtime)) };
  },
});
