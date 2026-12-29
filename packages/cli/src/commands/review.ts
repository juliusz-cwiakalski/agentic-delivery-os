/**
 * The `review` family (GH-436 F-6; DEC-10, DEC-12, DEC-23;
 * AC-14, AC-15, AC-16, AC-17).
 *
 * A finding is one `review.finding` event over `RFIND-<nn>`; `add` raises it,
 * `resolve` claims the fix with a step or a note, `accept` settles it with an
 * authority, a reason and an expiry, and `withdraw` retires it. `list` serves
 * the folded findings and the definition of done's open-finding rule. `rounds
 * allowed` decides the earned round, and `verdict` records the delivered
 * `review.verdict` event and closes the resolved findings. A round decision
 * rides the delivered `review.verdict` kind: no wire kind is added. Nothing is
 * interactive, every write is gating, and a refusal lands nothing.
 */

import {
  buildCompactionTelemetryRecord,
  buildFindingRaise,
  buildFindingTransition,
  buildMessageContext,
  buildReviewVerdict,
  buildVerdictClosures,
  classifyLaunchRefusal,
  classifyReviewSeatRound,
  definitionOfDoneOf,
  deriveCapsuleEventKey,
  evaluateCompactionPolicy,
  findFinding,
  foldFindings,
  isCompactionPolicyActive,
  isLargeChange,
  isReviewFindingId,
  isReviewReader,
  type LaunchFailureClass,
  messageMetaOf,
  normalizeCompactionUsageObservation,
  type ObligationWatchlistReport,
  parseReviewSeatRecord,
  REVIEW_READERS,
  type ReviewSeatRecord,
  reviewFindingsRaisedPayload,
  reviewFindingsTransitionedPayload,
  reviewRoundAllowedPayload,
  reviewRoundsAllowed,
  reviewVerdictPayload,
  type StateApplyOperation,
  type StateApplyOutcome,
  type StateApplyRequest,
} from "@delivery-os/core";
import {
  type BrandIdentity,
  type CapsuleAppendResult,
  type CapsuleEvent,
  type CompactionBoundaryReason,
  type CompactionBoundarySeam,
  type CompactionDirective,
  type CompactionPolicySettings,
  type CompactionPort,
  type CompactionPortInvocation,
  type CompactionScope,
  type CompactionTelemetryRecord,
  type CompactionTelemetrySink,
  type CompactionUsageInput,
  type CompactionUsageObservation,
  type ContractDocument,
  FALLBACK_INVOCATION_CODE,
  type MessageContext,
  type MessageMeta,
  type ProviderParkRecord,
  type ReviewFindingAcceptor,
  type ReviewFindingCategory,
  type ReviewFindingCheckableBy,
  type ReviewFindingMateriality,
  type ReviewFindingRaisedBy,
} from "@delivery-os/core/contracts";
import type { CommandDefinition } from "../index.js";
import {
  renderReviewFindingListText,
  renderReviewRoundsText,
  renderReviewVerdictText,
  renderReviewWriteText,
} from "../output/review-text.js";

/** One stored contract read; the same shape the contract and context families consume. */
export type ReviewContractRead =
  | { readonly ok: true; readonly ref: string; readonly document: ContractDocument }
  | { readonly ok: false; readonly code: string; readonly detail: string };

/** One capsule read plus the events file a write commits. */
export type ReviewEventsRead =
  | {
      readonly ok: true;
      readonly events: readonly CapsuleEvent[];
      readonly folder: string;
      readonly file: string;
    }
  | { readonly ok: false; readonly code: string; readonly detail: string };

/** The capsule bytes a refused write restores. */
export type ReviewCapsuleSnapshot = {
  readonly folder: string;
  readonly bytes: string | undefined;
};

/** The one append the review family builds; the time is never caller-supplied. */
export type ReviewAppendRequest = {
  readonly changeRef: string;
  readonly kind: "review.finding" | "review.verdict";
  readonly writer: "review";
  readonly eventKey: string;
  readonly payload: Readonly<Record<string, unknown>>;
};

/** One mapped surface the contract does not flag for a finding's path (AC-06, AC-08). */
export type ReviewUnflaggedSurface = {
  readonly path: string;
  readonly flag: string;
};

/** Everything the `review` handlers read or write; all I/O is injected. */
export type ReviewCommandRuntime = {
  readonly read: (changeRef: string) => ReviewContractRead;
  readonly events: (changeRef: string) => ReviewEventsRead;
  /** The gating capsule append; a refusal is the command's refusal. */
  readonly append: (request: ReviewAppendRequest) => CapsuleAppendResult;
  /**
   * The mapped surfaces the contract does not flag for these paths, or
   * `undefined` when the surface map is unreadable (AC-08, DEC-08). Absent: the
   * composition supplies no read, and the answer says so instead of claiming
   * that no surface is missed.
   */
  readonly unflaggedSurfaces?: (
    changeRef: string,
    paths: readonly string[],
  ) => Promise<readonly ReviewUnflaggedSurface[] | undefined>;
  readonly snapshot?: (folder: string) => ReviewCapsuleSnapshot;
  readonly restore?: (snapshot: ReviewCapsuleSnapshot) => void;
  readonly commit: (
    files: readonly string[],
    message: string | MessageContext,
    body?: string,
  ) => Promise<
    | { readonly ok: true; readonly sha: string }
    | { readonly ok: false; readonly code: string; readonly detail: string }
  >;
  readonly nowIso: () => string;
  readonly runId: string;
  /** The tool identity the context carries; absent reads the product default. */
  readonly messageMeta?: () => MessageMeta;
  /** `review finding add-batch`: the delivered `state apply` transaction over one round. */
  readonly applyBatch?: (request: StateApplyRequest) => Promise<StateApplyOutcome>;
  /** The findings file read the batch verb consumes. */
  readonly readTextFile?: (path: string) => string | undefined;
  readonly parseYaml?: (
    text: string,
  ) => { readonly ok: true; readonly value: unknown } | { readonly ok: false };
  /** The optional compaction boundary seam; absence preserves base behavior. */
  readonly compaction?: CompactionBoundarySeam;
  /**
   * The reviewer watchlist report over the change diff (GH-438 PH-05, AC-05,
   * DEC-06): the touched watchlist paths with their affected obligations and
   * any CI workflow or test configuration owner gate. Absent reports none.
   */
  readonly watchlist?: (
    changeRef: string,
    document: ContractDocument,
  ) => Promise<ObligationWatchlistReport | undefined> | ObligationWatchlistReport | undefined;
  /** GH-599: the reviewer-seat resolution port `review round-start` consumes. */
  readonly resolveReviewerSeat?: (
    input: ReviewSeatResolveInput,
  ) => ReviewSeatResolutionOutcome | Promise<ReviewSeatResolutionOutcome>;
  /** GH-599: the change-local file write port for the receipt and review artifact. */
  readonly writeTextFile?: (path: string, text: string) => boolean;
  /** GH-599: the change-local file removal port used when a write must be rolled back. */
  readonly removeTextFile?: (path: string) => boolean;
  /** GH-599: the state park-record port `review launch-refused` persists through. */
  readonly recordProviderPark?: (
    park: ProviderParkRecord,
  ) => ProviderParkRecordOutcome | Promise<ProviderParkRecordOutcome>;
};

/** The outcome of persisting one classified launch-refusal provider park. */
export type ProviderParkRecordOutcome =
  | { readonly ok: true; readonly recorded: boolean; readonly park: ProviderParkRecord }
  | { readonly ok: false; readonly code: string; readonly detail: string };

/** The input of one round-start reviewer-seat resolution (GH-599). */
export type ReviewSeatResolveInput = {
  readonly changeRef: string;
  readonly round: number;
  readonly role: string;
};

/** The resolver outcome: the additive seat record plus the resolved model, or a refusal. */
export type ReviewSeatResolutionOutcome =
  | {
      readonly ok: true;
      readonly resolution: ReviewSeatRecord;
      readonly resolvedModel: string;
    }
  | { readonly ok: false; readonly code: string; readonly summary: string };

const CHANGE_REF = /^[A-Z][A-Z0-9]*-[0-9]+$/u;

const isChangeRef = (value: string | undefined): value is string =>
  value !== undefined && CHANGE_REF.test(value);

const stringFlag = (
  flags: Readonly<Record<string, string | true>>,
  name: string,
): string | undefined => {
  const value = flags[name];
  return typeof value === "string" ? value : undefined;
};

const invocationFailure = (summary: string) => ({
  error: { kind: "fallback", code: FALLBACK_INVOCATION_CODE, summary },
});

const kindOf = (code: string): "change" | "state" | "commit" | "provider" =>
  code.startsWith("state.")
    ? "state"
    : code.startsWith("commit.")
      ? "commit"
      : code.startsWith("provider.")
        ? "provider"
        : "change";

const refusalOf = (code: string, summary: string) => ({
  error: { kind: kindOf(code), code, summary },
});

/** The tool identity: the composition's brand, else the product default. */
const metaOf = (runtime: ReviewCommandRuntime): MessageMeta =>
  runtime.messageMeta?.() ?? messageMetaOf({ toolName: "", toolVersion: "0.0.0" });

/** The change facts every review context carries. */
const changeOf = (document: ContractDocument) => ({
  ref: document.changeRef,
  title: document.title,
  changeType: document.changeType ?? "feat",
  revision: document.revision,
  ...(document.milestone === undefined ? {} : { milestone: document.milestone }),
});

const required = (
  flags: Readonly<Record<string, string | true>>,
  name: string,
): string | undefined => stringFlag(flags, name);

const numberFlag = (
  flags: Readonly<Record<string, string | true>>,
  name: string,
): number | undefined => {
  const value = stringFlag(flags, name);
  if (value === undefined) return undefined;
  const parsed = Number(value);
  return Number.isInteger(parsed) ? parsed : undefined;
};

const listFlag = (
  flags: Readonly<Record<string, string | true>>,
  name: string,
): readonly string[] | undefined => {
  const value = stringFlag(flags, name);
  if (value === undefined) return undefined;
  return value
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
};

/** The one landing: every append gating, the event log committed once. */
type Landing =
  | {
      readonly ok: true;
      readonly appended: number;
      readonly commitSha: string;
      readonly events: readonly CapsuleEvent[];
    }
  | { readonly ok: false; readonly code: string; readonly detail: string };

const restoreWrittenFile = (
  runtime: ReviewCommandRuntime,
  path: string,
  previous: string | undefined,
): void => {
  if (previous === undefined) {
    runtime.removeTextFile?.(path);
    return;
  }
  runtime.writeTextFile?.(path, previous);
};

const land = async (
  runtime: ReviewCommandRuntime,
  changeRef: string,
  requests: readonly ReviewAppendRequest[],
  message: MessageContext,
  extraFiles: readonly string[] = [],
  onRollback?: () => void,
): Promise<Landing> => {
  const before = runtime.events(changeRef);
  if (!before.ok) return { ok: false, code: before.code, detail: before.detail };
  const snapshot = runtime.snapshot?.(before.folder);
  const rollback = (): void => {
    if (snapshot !== undefined) runtime.restore?.(snapshot);
    onRollback?.();
  };
  for (const request of requests) {
    const landed = runtime.append(request);
    if (!landed.ok) {
      rollback();
      return {
        ok: false,
        code: landed.code,
        detail: `${landed.detail}${landed.retryable === true ? " (retryable)" : ""}`,
      };
    }
  }
  const after = runtime.events(changeRef);
  if (!after.ok) {
    rollback();
    return { ok: false, code: after.code, detail: after.detail };
  }
  const committed = await runtime.commit([after.file, ...extraFiles], message);
  if (!committed.ok) {
    rollback();
    return { ok: false, code: committed.code, detail: committed.detail };
  }
  return {
    ok: true,
    appended: after.events.length - before.events.length,
    commitSha: committed.sha,
    events: after.events,
  };
};

const readInputs = (
  runtime: ReviewCommandRuntime,
  changeRef: string,
):
  | {
      readonly ok: true;
      readonly document: ContractDocument;
      readonly events: readonly CapsuleEvent[];
      readonly folder: string;
    }
  | { readonly ok: false; readonly code: string; readonly detail: string } => {
  const read = runtime.read(changeRef);
  if (!read.ok) return { ok: false, code: read.code, detail: read.detail };
  const events = runtime.events(changeRef);
  if (!events.ok) return { ok: false, code: events.code, detail: events.detail };
  return { ok: true, document: read.document, events: events.events, folder: events.folder };
};

/** The process-finding read: the unflagged surfaces, or why the read could not run. */
type ProcessRead = {
  readonly context: { readonly unflaggedSurfaces?: readonly ReviewUnflaggedSurface[] };
  readonly report?: { readonly status: "unreadable"; readonly detail: string };
};

/**
 * Read the mapped surfaces the contract does not flag for one path (AC-08).
 *
 * Only a material code finding carries the process-finding rule, and only one
 * that names a path; the read runs for that pair alone. A composition that
 * supplies no read, and a map that does not resolve, are both reported as
 * unreadable, never as "no surface is missed".
 */
const readProcessSurfaces = async (
  runtime: ReviewCommandRuntime,
  changeRef: string,
  category: string,
  materiality: string | undefined,
  path: string | undefined,
): Promise<ProcessRead> => {
  if (category !== "code" || materiality !== "material" || path === undefined) {
    return { context: {} };
  }
  if (runtime.unflaggedSurfaces === undefined) {
    return {
      context: {},
      report: {
        status: "unreadable",
        detail:
          "the composition supplies no unflagged-surface read; no process finding is recorded",
      },
    };
  }
  const read = await runtime.unflaggedSurfaces(changeRef, [path]);
  if (read === undefined) {
    return {
      context: {},
      report: {
        status: "unreadable",
        detail: "the surface map is unreadable; no process finding is recorded",
      },
    };
  }
  return { context: { unflaggedSurfaces: read } };
};

const addHandler = async (
  runtime: ReviewCommandRuntime,
  flags: Readonly<Record<string, string | true>>,
  changeRef: string,
): Promise<Record<string, unknown>> => {
  const inputs = readInputs(runtime, changeRef);
  if (!inputs.ok) return refusalOf(inputs.code, inputs.detail);
  const category = required(flags, "--category");
  const raisedBy = required(flags, "--raised-by");
  const summary = required(flags, "--summary");
  if (category === undefined || raisedBy === undefined || summary === undefined) {
    return invocationFailure(
      "review finding add requires: finding add <ref> --category <category> --raised-by <role> --summary <text>",
    );
  }
  const materiality = required(flags, "--materiality");
  const lines = numberFlag(flags, "--line");
  const round = numberFlag(flags, "--round");
  const cites = listFlag(flags, "--cites");
  const built = buildFindingRaise(
    {
      changeRef,
      category: category as ReviewFindingCategory,
      raisedBy: raisedBy as ReviewFindingRaisedBy,
      summary,
      ...(materiality === undefined
        ? {}
        : { materiality: materiality as ReviewFindingMateriality }),
      ...(required(flags, "--non-material-reason") === undefined
        ? {}
        : { nonMaterialReason: required(flags, "--non-material-reason") as string }),
      ...(required(flags, "--path") === undefined
        ? {}
        : { path: required(flags, "--path") as string }),
      ...(lines === undefined ? {} : { line: lines }),
      ...(round === undefined ? {} : { round }),
      ...(cites === undefined ? {} : { cites }),
      ...(required(flags, "--ticket") === undefined
        ? {}
        : { ticket: required(flags, "--ticket") as string }),
      ...(required(flags, "--checkable-by") === undefined
        ? {}
        : { checkableBy: required(flags, "--checkable-by") as ReviewFindingCheckableBy }),
    },
    inputs.events,
  );
  if (!built.ok) return refusalOf(built.code, built.detail);
  const id = String(built.request.payload.id ?? "");
  const landing = await land(
    runtime,
    changeRef,
    [built.request],
    buildMessageContext({
      change: changeOf(inputs.document),
      operation: {
        kind: "review.findings.raised",
        actor: raisedBy,
        domain: "review",
        command: `review finding add ${changeRef} --summary ${summary}`,
        at: runtime.nowIso(),
      },
      payload: reviewFindingsRaisedPayload({
        reader: raisedBy,
        round: round ?? 1,
        findings: [
          {
            id,
            category,
            materiality: materiality ?? "useful",
            summary,
            ...(required(flags, "--path") === undefined
              ? {}
              : { path: required(flags, "--path") as string }),
            ...(lines === undefined ? {} : { line: lines }),
          },
        ],
      }),
      references: { changeRef, findings: [id] },
      meta: metaOf(runtime),
    }),
  );
  if (!landing.ok) return refusalOf(landing.code, landing.detail);
  const readProcess = await readProcessSurfaces(
    runtime,
    changeRef,
    category,
    materiality,
    required(flags, "--path"),
  );
  const finding = findFinding(landing.events, id, readProcess.context);
  // The escalation and the process finding are reported, never written by this
  // read (AC-08): the answer names the flag, its add-ons and the command, and
  // the finding is the one event the write landed.
  const escalation = finding?.escalation;
  const processFinding = finding?.processFinding;
  return {
    data: {
      arm: "review-finding-add",
      changeRef,
      finding,
      ...(escalation === undefined ? {} : { escalation }),
      ...(processFinding === undefined ? {} : { processFinding }),
      ...(readProcess.report === undefined ? {} : { processRead: readProcess.report }),
      commitSha: landing.commitSha,
      nextCommand:
        escalation?.command ?? processFinding?.command ?? `review finding list ${changeRef}`,
    },
  };
};

const isRecordValue = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const yamlKeyText = (key: string): string =>
  /^[A-Za-z_][A-Za-z0-9_.-]*$/u.test(key) ? key : JSON.stringify(key);

const yamlScalarText = (value: unknown): string | undefined => {
  if (value === null) return "null";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : undefined;
  if (typeof value === "string") {
    if (value.length === 0) return '""';
    if (/^(?:true|false|null|yes|no|on|off|~)$/iu.test(value)) return JSON.stringify(value);
    if (/^[A-Za-z_][A-Za-z0-9_./-]*$/u.test(value)) return value;
    return JSON.stringify(value);
  }
  return undefined;
};

const serializeYamlLines = (value: unknown, indent: number): readonly string[] => {
  const pad = "  ".repeat(indent);
  if (Array.isArray(value)) {
    if (value.length === 0) return [`${pad}[]`];
    return value.flatMap((entry) => {
      const scalar = yamlScalarText(entry);
      if (scalar !== undefined) return [`${pad}- ${scalar}`];
      const nested = serializeYamlLines(entry, indent + 1);
      const first = nested[0] ?? "";
      const stripped = first.startsWith(`${pad}  `)
        ? first.slice(pad.length + 2)
        : first.trimStart();
      return [`${pad}- ${stripped}`, ...nested.slice(1)];
    });
  }
  if (isRecordValue(value)) {
    const entries = Object.entries(value).filter(([, entry]) => entry !== undefined);
    if (entries.length === 0) return [`${pad}{}`];
    const lines: string[] = [];
    for (const [key, entry] of entries) {
      const scalar = yamlScalarText(entry);
      if (scalar !== undefined) {
        lines.push(`${pad}${yamlKeyText(key)}: ${scalar}`);
        continue;
      }
      if (Array.isArray(entry) && entry.length === 0) {
        lines.push(`${pad}${yamlKeyText(key)}: []`);
        continue;
      }
      if (isRecordValue(entry) && Object.keys(entry).length === 0) {
        lines.push(`${pad}${yamlKeyText(key)}: {}`);
        continue;
      }
      lines.push(`${pad}${yamlKeyText(key)}:`);
      lines.push(...serializeYamlLines(entry, indent + 1));
    }
    return lines;
  }
  const scalar = yamlScalarText(value);
  return scalar === undefined ? [`${pad}null`] : [`${pad}${scalar}`];
};

const serializeReviewYaml = (value: unknown): string =>
  `${serializeYamlLines(value, 0).join("\n")}\n`;

/**
 * `review finding add-batch <ref> --round <n> --reader <reader> --from-file K`
 * (GH-521 PH-05, API-8; AC-16). One call, one `review.findings.raised` context
 * carrying every finding, one commit; a failing operation applies none.
 */
const addBatchHandler = async (
  runtime: ReviewCommandRuntime,
  flags: Readonly<Record<string, string | true>>,
  changeRef: string,
): Promise<Record<string, unknown>> => {
  const round = numberFlag(flags, "--round");
  const reader = required(flags, "--reader");
  const file = required(flags, "--from-file");
  if (round === undefined || reader === undefined || file === undefined) {
    return invocationFailure(
      "review finding add-batch requires: add-batch <ref> --round <n> --reader <reader> --from-file <findings.yaml>",
    );
  }
  if (!isReviewReader(reader)) {
    return invocationFailure(`the reader is not one of ${REVIEW_READERS.join("|")}`);
  }
  const text = runtime.readTextFile?.(file);
  if (text === undefined) {
    return invocationFailure(`the findings file ${file} is unreadable`);
  }
  const parsedYaml = runtime.parseYaml?.(text);
  if (parsedYaml === undefined || !parsedYaml.ok) {
    return refusalOf("change.schema.invalid", "the findings file does not parse");
  }
  const list = Array.isArray(parsedYaml.value)
    ? parsedYaml.value
    : isRecordValue(parsedYaml.value) && Array.isArray(parsedYaml.value.findings)
      ? parsedYaml.value.findings
      : undefined;
  if (list === undefined || list.length === 0) {
    return refusalOf(
      "change.schema.invalid",
      "the findings file carries a non-empty `findings` list",
    );
  }
  const operations: StateApplyOperation[] = [];
  for (const [index, entry] of list.entries()) {
    if (!isRecordValue(entry)) {
      return refusalOf("change.schema.invalid", `findings[${String(index)}] is a mapping`);
    }
    operations.push({
      command: "review finding add",
      role: reader,
      fields: { ...entry, round, raisedBy: reader },
    });
  }
  const outcome = await runtime.applyBatch?.({
    changeRef,
    text: "",
    operations,
    messageKind: "review.findings.raised",
  });
  if (outcome === undefined) {
    return invocationFailure("the state apply runtime is not composed");
  }
  if (!outcome.ok) return refusalOf(outcome.code, outcome.detail);
  return {
    data: {
      arm: "review-finding-add-batch",
      changeRef,
      reader,
      round,
      operations: outcome.report.operations,
      commitSha: outcome.report.commitSha,
      nextCommand: `review finding list ${changeRef}`,
    },
  };
};

const transitionHandler = async (
  runtime: ReviewCommandRuntime,
  flags: Readonly<Record<string, string | true>>,
  changeRef: string,
  id: string,
  verb: "resolve" | "accept" | "withdraw",
): Promise<Record<string, unknown>> => {
  if (!isReviewFindingId(id)) {
    return invocationFailure(`the finding ${id} is not a RFIND-<nn> identifier`);
  }
  const inputs = readInputs(runtime, changeRef);
  if (!inputs.ok) return refusalOf(inputs.code, inputs.detail);
  const by = required(flags, "--by");
  if (by === undefined) {
    return invocationFailure(`review finding ${verb} requires --by <role>`);
  }
  const built =
    verb === "accept"
      ? buildFindingTransition(
          {
            verb,
            changeRef,
            id,
            by: by as ReviewFindingAcceptor,
            reason: required(flags, "--reason") ?? "",
            expires: required(flags, "--expires") ?? "",
          },
          inputs.events,
        )
      : buildFindingTransition(
          {
            verb,
            changeRef,
            id,
            by,
            ...(required(flags, "--step") === undefined
              ? {}
              : { step: required(flags, "--step") as string }),
            ...(required(flags, "--note") === undefined
              ? {}
              : { note: required(flags, "--note") as string }),
          },
          inputs.events,
        );
  if (!built.ok) return refusalOf(built.code, built.detail);
  const landing = await land(
    runtime,
    changeRef,
    [built.request],
    buildMessageContext({
      change: changeOf(inputs.document),
      operation: {
        kind: "review.findings.transitioned",
        actor: by,
        domain: "review",
        command: `review finding ${verb} ${changeRef} ${id} --by ${by}`,
        at: runtime.nowIso(),
      },
      payload: reviewFindingsTransitionedPayload({
        verb,
        by,
        findings: [
          {
            id,
            ...(required(flags, "--note") === undefined
              ? {}
              : { note: required(flags, "--note") as string }),
          },
        ],
        ...(required(flags, "--reason") === undefined
          ? {}
          : { reason: required(flags, "--reason") as string }),
        ...(required(flags, "--expires") === undefined
          ? {}
          : { expires: required(flags, "--expires") as string }),
      }),
      references: { changeRef, findings: [id] },
      meta: metaOf(runtime),
    }),
  );
  if (!landing.ok) return refusalOf(landing.code, landing.detail);
  return {
    data: {
      arm: "review-finding-write",
      verb,
      changeRef,
      finding: findFinding(landing.events, id),
      commitSha: landing.commitSha,
      nextCommand: `review finding list ${changeRef}`,
    },
  };
};

/**
 * The reviewer round a further verdict would record: one past the latest round
 * the reviewer has a verdict on, or the first round when none is recorded.
 *
 * The verdict payload keeps its declared fields (DEC-18), so the reader is read
 * from the event identity the verdict builder keys — never from a payload field
 * that would be a second, drifting source of the round.
 */
const nextReviewerRound = (events: readonly CapsuleEvent[], changeRef: string): number => {
  const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value);
  const verdictKeyOf = (round: number, verdict: string): string =>
    deriveCapsuleEventKey([
      changeRef,
      "review.verdict",
      "reviewer",
      "round",
      String(round),
      verdict,
    ]);
  let latest = 0;
  for (const event of events) {
    if (event.kind !== "review.verdict" || !isRecord(event.payload)) continue;
    const round = event.payload.iteration;
    if (typeof round !== "number" || !Number.isInteger(round) || round < 1) continue;
    if (
      event.eventKey === verdictKeyOf(round, "pass") ||
      event.eventKey === verdictKeyOf(round, "fail")
    ) {
      latest = Math.max(latest, round);
    }
  }
  return latest + 1;
};

/** One obligation waiver projected from the change's gate.run events (AC-04). */
type WaiverProjection = {
  readonly obligation: string;
  readonly status: "WAIVED";
  readonly reason?: string;
  readonly expiresAt?: string;
  readonly approvedBy?: string;
  readonly open: boolean;
  readonly eventKey: string;
};

const waiverExpiryEndMs = (expiresAt: string): number | undefined => {
  const parsed = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/u.test(expiresAt)
    ? Date.parse(`${expiresAt}T23:59:59.999Z`)
    : Date.parse(expiresAt);
  return Number.isFinite(parsed) ? parsed : undefined;
};

/**
 * Project recorded WAIVED gate.run events for the DoD view (AC-04, DEC-07).
 *
 * WAIVED is never printed PASS; the view carries the reason, expiry and
 * approver and reports whether the exception is still open at the clock.
 */
const waiversOf = (
  events: readonly CapsuleEvent[],
  nowIso: () => string,
): readonly WaiverProjection[] => {
  const now = Date.parse(nowIso());
  const waivers: WaiverProjection[] = [];
  for (const event of events) {
    if (event.kind !== "gate.run") continue;
    const payload = event.payload;
    if (payload.status !== "WAIVED") continue;
    const expiresAt =
      typeof payload.waiverExpiresAt === "string" ? payload.waiverExpiresAt : undefined;
    const reason =
      typeof payload.waiverReason === "string"
        ? payload.waiverReason
        : typeof payload.reason === "string"
          ? payload.reason
          : undefined;
    const approvedBy =
      typeof payload.waiverApprovedBy === "string" ? payload.waiverApprovedBy : undefined;
    const end = expiresAt === undefined ? undefined : waiverExpiryEndMs(expiresAt);
    const open = end === undefined ? true : Number.isFinite(now) ? now <= end : true;
    waivers.push({
      obligation: typeof payload.subject === "string" ? payload.subject : "<unknown>",
      status: "WAIVED",
      ...(reason === undefined ? {} : { reason }),
      ...(expiresAt === undefined ? {} : { expiresAt }),
      ...(approvedBy === undefined ? {} : { approvedBy }),
      open,
      eventKey: event.eventKey,
    });
  }
  return waivers;
};

const listHandler = async (
  runtime: ReviewCommandRuntime,
  changeRef: string,
): Promise<Record<string, unknown>> => {
  const inputs = readInputs(runtime, changeRef);
  if (!inputs.ok) return refusalOf(inputs.code, inputs.detail);
  const findings = foldFindings(inputs.events);
  const waivers = waiversOf(inputs.events, runtime.nowIso);
  const watchlist = await runtime.watchlist?.(changeRef, inputs.document);
  return {
    data: {
      arm: "review-finding-list",
      changeRef,
      findings,
      definitionOfDone: definitionOfDoneOf(
        findings.map((finding) => ({
          id: finding.id,
          status: finding.status,
          ...(finding.route === undefined ? {} : { route: finding.route }),
        })),
      ),
      waivers,
      openExceptions: waivers.filter((waiver) => waiver.open),
      ...(watchlist === undefined ? {} : { watchlist }),
      nextCommand: `review verdict ${changeRef} --reader reviewer --round ${String(nextReviewerRound(inputs.events, changeRef))} --verdict pass`,
    },
  };
};

const roundsHandler = async (
  runtime: ReviewCommandRuntime,
  flags: Readonly<Record<string, string | true>>,
  changeRef: string,
): Promise<Record<string, unknown>> => {
  const reader = required(flags, "--reader");
  const round = numberFlag(flags, "--round");
  if (reader === undefined || !isReviewReader(reader) || round === undefined) {
    return invocationFailure(
      `review rounds allowed requires: rounds allowed <ref> --reader <${REVIEW_READERS.join("|")}> --round <n>`,
    );
  }
  const inputs = readInputs(runtime, changeRef);
  if (!inputs.ok) return refusalOf(inputs.code, inputs.detail);
  const findings = foldFindings(inputs.events);
  const answer = reviewRoundsAnswerOf(inputs.document, findings, changeRef, reader, round, flags);
  // The answer names the request that produced it and the raise that lifts a
  // refusal, so a reader asks the tool before a further round (AC-12).
  if (flags["--allow"] === undefined) {
    return { data: { arm: "review-rounds", changeRef, ...answer, recorded: false } };
  }
  const reason = required(flags, "--reason");
  if (reason === undefined || reason.trim().length === 0) {
    return invocationFailure("review rounds allowed --allow requires a non-empty --reason");
  }
  const built = buildReviewVerdict({
    changeRef,
    reader,
    round,
    verdict: "pass",
    artifact: `ceiling-raised: ${reason}`,
  });
  if (!built.ok) return refusalOf(built.code, built.detail);
  const landing = await land(
    runtime,
    changeRef,
    [built.request],
    buildMessageContext({
      change: changeOf(inputs.document),
      operation: {
        kind: "review.round.allowed",
        actor: reader,
        domain: "review",
        command: `review rounds allowed ${changeRef} --reader ${reader} --round ${String(round)}`,
        at: runtime.nowIso(),
      },
      payload: reviewRoundAllowedPayload({ reader, round, reason }),
      references: { changeRef },
      meta: metaOf(runtime),
    }),
  );
  if (!landing.ok) return refusalOf(landing.code, landing.detail);
  return {
    data: {
      arm: "review-rounds",
      changeRef,
      ...answer,
      allowed: true,
      reason: `the ceiling was raised: ${reason}`,
      recorded: true,
      commitSha: landing.commitSha,
    },
  };
};

/** The rounds answer over one document and its folded findings. */
const reviewRoundsAnswerOf = (
  document: ContractDocument,
  findings: ReturnType<typeof foldFindings>,
  changeRef: string,
  reader: string,
  round: number,
  flags: Readonly<Record<string, string | true>>,
) => {
  const largeChange = isLargeChange(document);
  // GH-704: the reviewer seat earns its next round only from reviewer-raised
  // findings, so a closed pre-code-reader material finding never earns it.
  // Pre-code-reader queries keep their existing finding scope.
  const scoped =
    reader === "reviewer"
      ? findings.filter((finding) => finding.raisedBy === "reviewer")
      : findings;
  return reviewRoundsAllowed({
    reader: reader as never,
    round,
    changeRef,
    largeChange,
    goalChanged: flags["--goal-changed"] === true || flags["--goal-changed"] === "true",
    findings: scoped.map((finding) => ({
      ...(finding.materiality === undefined ? {} : { materiality: finding.materiality }),
      ...(finding.category === undefined ? {} : { category: finding.category }),
      ...(finding.round === undefined ? {} : { round: finding.round }),
    })),
  });
};

const seamScopeOf = (
  seam: CompactionBoundarySeam | undefined,
): { readonly profile?: string; readonly model?: string } => ({
  ...(seam?.scope?.profile === undefined ? {} : { profile: seam.scope.profile }),
  ...(seam?.scope?.model === undefined ? {} : { model: seam.scope.model }),
});

const resolveCompactionPolicyFor = (
  seam: CompactionBoundarySeam | undefined,
  scope: CompactionScope,
):
  | { readonly ok: true; readonly policy?: CompactionPolicySettings }
  | { readonly ok: false; readonly code: string; readonly summary: string } => {
  if (seam === undefined) return { ok: true };
  try {
    const resolved = seam.resolvePolicy(scope);
    if (!resolved.ok) {
      return {
        ok: false,
        code: resolved.error.code,
        summary: resolved.error.key ?? "the compaction policy refused this scope",
      };
    }
    return { ok: true, policy: resolved.value };
  } catch {
    return {
      ok: false,
      code: "config.value.invalid",
      summary: "the compaction policy resolver failed",
    };
  }
};

const observeCompactionUsageFor = async (
  seam: CompactionBoundarySeam,
  input: CompactionUsageInput,
): Promise<CompactionUsageObservation> => {
  const observer = seam.observeUsage;
  if (observer === undefined) return { observed: false };
  try {
    const raw =
      typeof observer === "function" ? await observer(input) : await observer.observe(input);
    return normalizeCompactionUsageObservation(raw);
  } catch {
    return { observed: false };
  }
};

const invokeCompactionPortFor = async (
  port: CompactionPort,
  invocation: CompactionPortInvocation,
): Promise<void> => {
  try {
    if (typeof port === "function") await port(invocation);
    else await port.invoke(invocation);
  } catch {
    // A port failure is non-gating: the boundary command outcome stands.
  }
};

const emitCompactionTelemetryFor = async (
  sink: CompactionTelemetrySink,
  record: CompactionTelemetryRecord,
): Promise<void> => {
  try {
    if (typeof sink === "function") await sink(record);
    else await sink.append(record);
  } catch {
    // A telemetry append failure is non-gating: the command outcome stands.
  }
};

const evaluateCompactionBoundaryFor = async (options: {
  readonly seam: CompactionBoundarySeam | undefined;
  readonly policy: CompactionPolicySettings | undefined;
  readonly changeRef: string;
  readonly boundary: CompactionBoundaryReason;
  readonly scope: CompactionScope;
  readonly nowIso: () => string;
}): Promise<CompactionDirective | undefined> => {
  const { seam, policy, changeRef, boundary, scope, nowIso } = options;
  if (seam === undefined || policy === undefined) return undefined;
  if (!isCompactionPolicyActive(policy, boundary)) return undefined;
  const observation = await observeCompactionUsageFor(seam, {
    changeRef,
    boundary,
    scope,
    softLimitTokens: policy.softLimitTokens,
  });
  const decision = evaluateCompactionPolicy({
    changeRef,
    policy,
    boundary,
    scope,
    observation,
    portAttached: seam.port !== undefined,
  });
  if (!decision.triggered) return undefined;
  if (decision.outcome === "port-invoked") {
    if (seam.port !== undefined) await invokeCompactionPortFor(seam.port, decision.invocation);
  }
  if (seam.telemetry !== undefined) {
    const record = buildCompactionTelemetryRecord({
      changeRef,
      reason: boundary,
      outcome: decision.outcome,
      currentTokens: decision.currentTokens,
      softLimit: decision.softLimit,
      scope,
      occurredAt: nowIso(),
    });
    await emitCompactionTelemetryFor(seam.telemetry, record);
  }
  return decision.outcome === "directive" ? decision.directive : undefined;
};

const roundStartHandler = async (
  runtime: ReviewCommandRuntime,
  flags: Readonly<Record<string, string | true>>,
  changeRef: string,
): Promise<Record<string, unknown>> => {
  const round = numberFlag(flags, "--round");
  if (round === undefined || round < 1) {
    return invocationFailure(
      "review round-start requires: round-start <ref> --round <n> [--role <role>]",
    );
  }
  const roleFlag = required(flags, "--role");
  const role = roleFlag === undefined ? "reviewer" : roleFlag.trim();
  if (role.length === 0) {
    return invocationFailure("review round-start --role must be a non-empty role");
  }
  const resolver = runtime.resolveReviewerSeat;
  if (resolver === undefined) {
    return invocationFailure("the review seat resolver is not composed");
  }
  const inputs = readInputs(runtime, changeRef);
  if (!inputs.ok) return refusalOf(inputs.code, inputs.detail);
  const resolved = await resolver({ changeRef, round, role });
  if (!resolved.ok) return refusalOf(resolved.code, resolved.summary);
  const record = parseReviewSeatRecord(resolved.resolution);
  if (record === undefined) {
    return refusalOf(
      "change.schema.invalid",
      "the reviewer seat resolver answered an invalid review_seat record",
    );
  }
  if (runtime.writeTextFile === undefined) {
    return invocationFailure("the review file write port is not composed");
  }
  const receiptPath = `${inputs.folder}/code-review/round-start-${round}.yaml`;
  const previousReceipt = runtime.readTextFile?.(receiptPath);
  const written = runtime.writeTextFile(receiptPath, serializeReviewYaml({ review_seat: record }));
  if (written === false) {
    return refusalOf(
      "state.write.failed",
      `the round-start receipt ${receiptPath} could not be written`,
    );
  }
  const committed = await runtime.commit(
    [receiptPath],
    `chore(review): record round-start receipt round ${round}`,
    `Refs: ${changeRef}`,
  );
  if (!committed.ok) {
    restoreWrittenFile(runtime, receiptPath, previousReceipt);
    return refusalOf(committed.code, committed.detail);
  }
  return {
    data: {
      arm: "review-round-start",
      changeRef,
      round,
      role,
      reviewSeat: record,
      resolvedModel: resolved.resolvedModel,
      receipt: receiptPath,
      commitSha: committed.sha,
      nextCommand: `review verdict ${changeRef} --reader reviewer --round ${round} --verdict pass`,
    },
  };
};

const isLaunchFailureClass = (value: string): value is LaunchFailureClass =>
  value === "quota" || value === "availability";

const launchRefusedHandler = async (
  runtime: ReviewCommandRuntime,
  flags: Readonly<Record<string, string | true>>,
  changeRef: string,
): Promise<Record<string, unknown>> => {
  const round = numberFlag(flags, "--round");
  const providerName = required(flags, "--provider")?.trim();
  const failureClass = required(flags, "--failure-class");
  if (
    round === undefined ||
    round < 1 ||
    providerName === undefined ||
    providerName.length === 0 ||
    failureClass === undefined ||
    !isLaunchFailureClass(failureClass)
  ) {
    return invocationFailure(
      "review launch-refused requires: launch-refused <ref> --round <n> --provider <name> --failure-class <quota|availability> [--wait-seconds <n>]",
    );
  }
  const waitFlag = required(flags, "--wait-seconds");
  const waitSeconds = waitFlag === undefined ? undefined : Number(waitFlag);
  if (
    waitFlag !== undefined &&
    (waitSeconds === undefined || !Number.isInteger(waitSeconds) || waitSeconds < 1)
  ) {
    return invocationFailure("review launch-refused --wait-seconds must be a positive integer");
  }
  const port = runtime.recordProviderPark;
  if (port === undefined) {
    return invocationFailure("the provider park record port is not composed");
  }
  const parsedNow = Date.parse(runtime.nowIso());
  const nowMs = Number.isFinite(parsedNow) ? parsedNow : Date.now();
  const park = classifyLaunchRefusal({
    providerName,
    failureClass,
    nowMs,
    ...(waitSeconds === undefined ? {} : { waitSeconds }),
  });
  const recorded = await port(park);
  if (!recorded.ok) return refusalOf(recorded.code, recorded.detail);
  return {
    data: {
      arm: "review-launch-refused",
      changeRef,
      round,
      provider: park.subjectName,
      failureClass,
      cause: park.cause,
      waitSeconds: park.evidence.waitSeconds,
      park,
      recorded: recorded.recorded,
      nextCommand: `review round-start ${changeRef} --round ${String(round)} --role reviewer`,
    },
  };
};

const verdictHandler = async (
  runtime: ReviewCommandRuntime,
  flags: Readonly<Record<string, string | true>>,
  changeRef: string,
): Promise<Record<string, unknown>> => {
  const reader = required(flags, "--reader");
  const round = numberFlag(flags, "--round");
  const verdict = required(flags, "--verdict");
  if (
    reader === undefined ||
    !isReviewReader(reader) ||
    round === undefined ||
    (verdict !== "pass" && verdict !== "fail")
  ) {
    return invocationFailure(
      `review verdict requires: verdict <ref> --reader <${REVIEW_READERS.join("|")}> --round <n> --verdict <pass|fail>`,
    );
  }
  const inputs = readInputs(runtime, changeRef);
  if (!inputs.ok) return refusalOf(inputs.code, inputs.detail);
  const findings = foldFindings(inputs.events);
  const answer = reviewRoundsAnswerOf(inputs.document, findings, changeRef, reader, round, flags);
  const built = buildReviewVerdict({ changeRef, reader, round, verdict });
  if (!built.ok) return refusalOf(built.code, built.detail);
  const compactionSeam = runtime.compaction;
  const compactionScope: CompactionScope = { role: reader, ...seamScopeOf(compactionSeam) };
  const compactionResolved = resolveCompactionPolicyFor(compactionSeam, compactionScope);
  if (!compactionResolved.ok) {
    return refusalOf(compactionResolved.code, compactionResolved.summary);
  }
  // GH-599: read the change-local round-start receipt when one exists and merge
  // its additive `review_seat` block into the round artifact. Legacy records
  // without a receipt or block are left untouched and unwritten.
  const receiptPath = `${inputs.folder}/code-review/round-start-${round}.yaml`;
  let seatRecord: ReviewSeatRecord | undefined;
  const receiptText = runtime.readTextFile?.(receiptPath);
  if (receiptText !== undefined) {
    const parsedReceipt = runtime.parseYaml?.(receiptText);
    if (parsedReceipt?.ok) {
      const value = parsedReceipt.value;
      const block = isRecordValue(value) && "review_seat" in value ? value.review_seat : value;
      seatRecord = parseReviewSeatRecord(block);
    }
  }
  const seatClassification =
    seatRecord === undefined ? undefined : classifyReviewSeatRound(seatRecord);
  let artifactPath: string | undefined;
  let artifactRollback: (() => void) | undefined;
  if (seatRecord !== undefined) {
    const path = `${inputs.folder}/code-review/review-iter-${round}.yaml`;
    artifactPath = path;
    const existingText = runtime.readTextFile?.(path);
    let base: Record<string, unknown> = {
      iteration: round,
      status: verdict === "pass" ? "PASS" : "FAIL",
    };
    if (existingText !== undefined) {
      const parsedArtifact = runtime.parseYaml?.(existingText);
      if (
        parsedArtifact === undefined ||
        !parsedArtifact.ok ||
        !isRecordValue(parsedArtifact.value)
      ) {
        return refusalOf("change.schema.invalid", `the review artifact ${path} does not parse`);
      }
      base = parsedArtifact.value;
    }
    if (runtime.writeTextFile === undefined) {
      return invocationFailure("the review file write port is not composed");
    }
    const merged = { ...base, review_seat: seatRecord };
    const written = runtime.writeTextFile(path, serializeReviewYaml(merged));
    if (written === false) {
      return refusalOf("state.write.failed", `the review artifact ${path} could not be written`);
    }
    artifactRollback = () => restoreWrittenFile(runtime, path, existingText);
  }
  const closures = buildVerdictClosures(changeRef, inputs.events);
  const roundFindings = findings.filter(
    (finding) => finding.round === undefined || finding.round === round,
  );
  const countOf = (materiality: ReviewFindingMateriality): number =>
    roundFindings.filter((finding) => finding.materiality === materiality).length;
  const closedIds = closures.map((closure) => String(closure.payload.id ?? ""));
  const landing = await land(
    runtime,
    changeRef,
    [built.request, ...closures],
    buildMessageContext({
      change: changeOf(inputs.document),
      operation: {
        kind: "review.verdict",
        actor: reader,
        domain: "review",
        command: `review verdict ${changeRef} --reader ${reader} --round ${String(round)} --verdict ${verdict}`,
        at: runtime.nowIso(),
      },
      payload: reviewVerdictPayload({
        reader,
        round,
        verdict,
        counts: {
          total: roundFindings.length,
          material: countOf("material"),
          useful: countOf("useful"),
          cosmetic: countOf("cosmetic"),
        },
      }),
      references: {
        changeRef,
        ...(closedIds.length === 0 ? {} : { findings: closedIds }),
      },
      meta: metaOf(runtime),
    }),
    artifactPath === undefined ? [] : [artifactPath],
    artifactRollback,
  );
  if (!landing.ok) {
    artifactRollback?.();
    return refusalOf(landing.code, landing.detail);
  }
  const compactionDirective = await evaluateCompactionBoundaryFor({
    seam: compactionSeam,
    policy: compactionResolved.policy,
    changeRef,
    boundary: "review-boundary",
    scope: compactionScope,
    nowIso: runtime.nowIso,
  });
  return {
    data: {
      arm: "review-verdict",
      changeRef,
      reader,
      round,
      verdict,
      roundEarned: answer.allowed,
      roundReason: answer.reason,
      // The refusal is kept in the answer, and the reviewer's request for the
      // next round rides it, so a further round is asked for, never assumed.
      request: answer.nextRequest,
      closed: closures.map((closure) => String(closure.payload.id ?? "")),
      appended: landing.appended,
      commitSha: landing.commitSha,
      ...(seatRecord === undefined
        ? {}
        : {
            reviewSeat: seatRecord,
            ...(seatClassification === undefined
              ? {}
              : { reviewSeatClassification: seatClassification }),
          }),
      ...(compactionDirective === undefined ? {} : { compaction: compactionDirective }),
      nextCommand: `review finding list ${changeRef}`,
    },
  };
};

const VERBS = ["finding", "round-start", "launch-refused", "rounds", "verdict"] as const;

/** Build the `review` command definition over the injected runtime. */
export const createReviewCommandDefinition = (
  runtime: ReviewCommandRuntime,
): CommandDefinition => ({
  flags: [
    "--category",
    "--materiality",
    "--raised-by",
    "--summary",
    "--path",
    "--line",
    "--round",
    "--non-material-reason",
    "--cites",
    "--ticket",
    "--checkable-by",
    "--by",
    "--step",
    "--note",
    "--reason",
    "--expires",
    "--reader",
    "--verdict",
    "--allow",
    "--goal-changed",
    "--from-file",
    "--role",
    "--provider",
    "--failure-class",
    "--wait-seconds",
  ],
  requiresValue: [
    "--category",
    "--materiality",
    "--raised-by",
    "--summary",
    "--path",
    "--line",
    "--round",
    "--non-material-reason",
    "--cites",
    "--ticket",
    "--checkable-by",
    "--by",
    "--step",
    "--note",
    "--reason",
    "--expires",
    "--reader",
    "--verdict",
    "--from-file",
    "--role",
    "--provider",
    "--failure-class",
    "--wait-seconds",
  ],
  positionals: { max: 4 },
  humanSuccess: true,
  humanText: (data: unknown, brand: BrandIdentity) =>
    renderReviewWriteText(data) ??
    renderReviewFindingListText(data) ??
    renderReviewRoundsText(data) ??
    renderReviewVerdictText(data, brand),
  handler: async ({ flags, positionals }) => {
    const verb = positionals[0];
    if (verb === "round-start") {
      const changeRef = positionals[1];
      if (!isChangeRef(changeRef)) {
        return invocationFailure(
          "review round-start requires: round-start <ref> --round <n> [--role <role>]",
        );
      }
      return roundStartHandler(runtime, flags, changeRef);
    }
    if (verb === "launch-refused") {
      const changeRef = positionals[1];
      if (!isChangeRef(changeRef)) {
        return invocationFailure(
          "review launch-refused requires: launch-refused <ref> --round <n> --provider <name> --failure-class <quota|availability> [--wait-seconds <n>]",
        );
      }
      return launchRefusedHandler(runtime, flags, changeRef);
    }
    if (verb === "finding") {
      const action = positionals[1];
      const changeRef = positionals[2];
      if (!isChangeRef(changeRef)) {
        return invocationFailure(`review finding ${String(action)} requires a change ref`);
      }
      if (action === "add") return addHandler(runtime, flags, changeRef);
      if (action === "add-batch") return addBatchHandler(runtime, flags, changeRef);
      if (action === "list") return listHandler(runtime, changeRef);
      const id = positionals[3];
      if (id === undefined) {
        return invocationFailure(`review finding ${String(action)} requires a RFIND-<nn>`);
      }
      if (action === "resolve") {
        return transitionHandler(runtime, flags, changeRef, id, "resolve");
      }
      if (action === "accept") {
        return transitionHandler(runtime, flags, changeRef, id, "accept");
      }
      if (action === "withdraw") {
        return transitionHandler(runtime, flags, changeRef, id, "withdraw");
      }
      return invocationFailure(
        "review finding requires one of: add, resolve, accept, withdraw, list",
      );
    }
    if (verb === "rounds") {
      const changeRef = positionals[2];
      if (positionals[1] !== "allowed" || !isChangeRef(changeRef)) {
        return invocationFailure(
          "review rounds requires: rounds allowed <ref> --reader <r> --round <n>",
        );
      }
      return roundsHandler(runtime, flags, changeRef);
    }
    if (verb === "verdict") {
      const changeRef = positionals[1];
      if (!isChangeRef(changeRef)) {
        return invocationFailure(
          "review verdict requires: verdict <ref> --reader <r> --round <n> --verdict <pass|fail>",
        );
      }
      return verdictHandler(runtime, flags, changeRef);
    }
    return invocationFailure(`review requires one of: ${VERBS.join(", ")}`);
  },
});
