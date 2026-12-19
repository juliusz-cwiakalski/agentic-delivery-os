/**
 * The `blockers` command definition (GH-230 F-7, DEC-1/DEC-3/DEC-9).
 *
 * The handler owns no stream writes and chooses no exit code. Every dependency
 * is injected through `BlockersCommandRuntime`; the handler validates, guards,
 * reads once, appends once, and returns data or one classified failure. The CLI
 * edge is the only writer and the only chooser of the exit projection.
 */

import {
  addOpenItem,
  blockersAnsweredPayload,
  buildObligationWaiverGateRunPayload,
  blockersPublishedPayload,
  buildBlockerAnswerData,
  buildBlockerListData,
  buildBlockerPublishData,
  buildMessageContext,
  composeMessage,
  type ChangeTransactionOutcome,
  deriveChangeIdempotencyKey,
  evaluateBlockerGuard,
  formatBlockerQuestionId,
  highestRef,
  messageMetaOf,
  type OwnerAddOnReport,
  projectBlockerLaneResume,
  rankBlockerQuestions,
  type RankedOpenItem,
  rankedOpenItems,
  obligationWaiverEventKey,
  removeOpenItem,
  renderBlockerAnswerHuman,
  renderBlockerPublishHuman,
  renderBlockersHuman,
  resolveAnsweringAudience,
  resolveBlockerDelegation,
  validateBlockerAnswer,
  validateBlockerPublish,
  validateObligationWaiver,
} from "@delivery-os/core";
import {
  type BlockerAnswerData,
  type BlockerAnswerRecord,
  type BlockerAudience,
  type BlockerCapabilityFact,
  type BlockerDelegationPolicy,
  type BlockerListData,
  type BlockerPublishData,
  type BlockerQuestionRecord,
  type BrandIdentity,
  type CapsuleAppendResult,
  type CapsuleProducerRequest,
  type ChangeOpenItemsDocument,
  COMMIT_MAX_BODY_CHARS,
  DOMAIN_KINDS,
  FALLBACK_INVOCATION_CODE,
  type MessageContext,
  type MessageMeta,
  type StateResult,
} from "@delivery-os/core/contracts";
import type { BlockerLedgerRead, BlockerRecordAppendOutcome } from "@delivery-os/core/state";
import type { CommandDefinition } from "../index.js";

/** The change-arm read: the tool-written document or a classified refusal. */
export type ChangeArmRead =
  | { readonly ok: true; readonly document: ChangeOpenItemsDocument }
  | { readonly ok: false; readonly code: string; readonly detail: string };

/** One change-arm write the command asks the transaction for. */
export type ChangeArmWrite = {
  readonly changeRef: string;
  readonly role: "pm" | "owner" | "coder";
  readonly idempotencyKey: string;
  readonly generatedBy: string;
  readonly expectedRevision?: number;
  readonly mutate: (current: ChangeOpenItemsDocument) => ChangeOpenItemsDocument;
  /**
   * The message the write lands: a typed context (rendered by the composition)
   * or the delivered answer body, whose shape the GH-434 suites pin.
   */
  readonly message: MessageContext | { readonly subject: string; readonly body?: string };
  readonly stateEvent?: {
    readonly kind: "change.classified";
    readonly eventKey: string;
    readonly payload: Readonly<Record<string, unknown>>;
  };
};

/** The change-folder arm behind the `blockers` family (AC-F2-1..AC-F2-3). */
export type ChangeArmRuntime = {
  readonly clockIso: () => string;
  readonly read: (changeRef: string) => ChangeArmRead;
  readonly apply: (request: ChangeArmWrite) => Promise<ChangeTransactionOutcome>;
  /** The tool identity a context carries; absent reads the product default. */
  readonly messageMeta?: () => MessageMeta;
  /** The one pure owner add-on rule over the change's signatures (GH-517 API-4). */
  readonly readOwnerAddOns?: (
    changeRef: string,
  ) => Promise<OwnerAddOnReport | undefined> | OwnerAddOnReport | undefined;
  /**
   * The watchlist-derived owner gates a sync materializes (GH-438 PH-05; AC-05,
   * DEC-06): one no-default owner gate per CI workflow or test configuration
   * touch, naming the touched path and its owner.
   */
  readonly readWatchlistOwnerGates?: (
    changeRef: string,
  ) =>
    | Promise<readonly WatchlistOwnerGate[] | undefined>
    | readonly WatchlistOwnerGate[]
    | undefined;
  /**
   * The capsule append seam for audited gate.run waiver events (GH-438 PH-05;
   * AC-04, DEC-03/DEC-07): writer verify, kind gate.run.
   */
  readonly appendCapsule?: (request: CapsuleProducerRequest) => CapsuleAppendResult;
};

/** One watchlist-derived owner gate a sync materializes. */
export type WatchlistOwnerGate = {
  readonly key: string;
  readonly text: string;
  readonly path?: string;
  readonly owner?: string;
};

/** The optional session port: recorded only, never called by this change (v0). */
export type BlockerSessionPort = {
  readonly spawn: (...args: readonly unknown[]) => unknown;
  readonly attach: (...args: readonly unknown[]) => unknown;
  readonly resume: (...args: readonly unknown[]) => unknown;
  readonly steer: (...args: readonly unknown[]) => unknown;
};

/** Everything the blockers handler reads or writes, injected at the edge. */
export type BlockersCommandRuntime = {
  readonly brand: BrandIdentity;
  readonly clock: { readonly nowMs: () => number; readonly nowIso: () => string };
  readonly newQuestionSuffix: () => string;
  readonly newFenceToken: () => string;
  readonly readBlockers: () => StateResult<BlockerLedgerRead>;
  readonly appendQuestion: (
    record: BlockerQuestionRecord,
    current?: BlockerLedgerRead,
  ) => StateResult<BlockerRecordAppendOutcome>;
  readonly appendAnswer: (
    record: BlockerAnswerRecord,
    current?: BlockerLedgerRead,
  ) => StateResult<BlockerRecordAppendOutcome>;
  readonly callerAudienceFact: string | undefined;
  readonly capability: BlockerCapabilityFact | undefined;
  readonly delegationPolicy: BlockerDelegationPolicy;
  readonly secrets: readonly string[];
  readonly session?: BlockerSessionPort;
  /** The change-folder arm; absent means the family composes the lane arm only. */
  readonly change?: ChangeArmRuntime;
};

type BlockerSuccess = {
  readonly data: BlockerPublishData | BlockerAnswerData | BlockerListData | Record<string, unknown>;
};
type BlockerFailure = {
  readonly error: {
    readonly kind: string;
    readonly code: string;
    readonly summary?: string;
  };
};

const failure = (kind: string, code: string, summary?: string): BlockerFailure => ({
  error: { kind, code, ...(summary === undefined ? {} : { summary }) },
});

const invocationFailure = (summary: string): BlockerFailure =>
  failure("fallback", FALLBACK_INVOCATION_CODE, summary);

/** Project a validation code onto its declared domain kind. */
const validationFailure = (code: string, summary: string): BlockerFailure =>
  failure(code.startsWith("blockers.") ? "blockers" : "input", code, summary);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const stringFlag = (
  flags: Readonly<Record<string, string | true>>,
  name: string,
): string | undefined => {
  const value = flags[name];
  return typeof value === "string" ? value : undefined;
};

const stateFailure = (error: { readonly kind: string; readonly code: string }): BlockerFailure =>
  failure(error.kind, error.code);

const readOnce = (runtime: BlockersCommandRuntime): BlockerFailure | BlockerLedgerRead => {
  const read = runtime.readBlockers();
  return read.ok ? read.value : stateFailure(read.error);
};

const listHandler = (
  runtime: BlockersCommandRuntime,
  flags: Readonly<Record<string, string | true>>,
  positionals: readonly string[],
): BlockerSuccess | BlockerFailure => {
  if (positionals.length !== 1) {
    return invocationFailure("blockers list takes no positional arguments");
  }
  const read = readOnce(runtime);
  if ("error" in read) return read;
  return {
    data: buildBlockerListData(read.questions, read.answers, runtime.clock.nowMs(), {
      openOnly: flags["--open"] === true,
    }),
  };
};

const publishHandler = (
  runtime: BlockersCommandRuntime,
  flags: Readonly<Record<string, string | true>>,
  positionals: readonly string[],
): BlockerSuccess | BlockerFailure => {
  if (positionals.length !== 3) {
    return invocationFailure('blockers publish requires: publish <type> --lane <id> "<question>"');
  }
  const type = positionals[1] as string;
  const question = positionals[2] as string;
  const lane = stringFlag(flags, "--lane");
  if (lane === undefined) return invocationFailure("blockers publish requires --lane <id>");
  const rawOptions = stringFlag(flags, "--options");
  const audience = stringFlag(flags, "--audience");
  const validated = validateBlockerPublish({
    type,
    ...(audience === undefined ? {} : { audience }),
    lane,
    question,
    ...(rawOptions === undefined ? {} : { options: rawOptions.split(",") }),
  });
  if (!validated.ok) return validationFailure(validated.code, validated.summary);
  const guarded = evaluateBlockerGuard({
    type: validated.value.type,
    question: validated.value.question,
    options: validated.value.options,
    lane: validated.value.lane,
    ref: validated.value.ref,
    secrets: runtime.secrets,
  });
  if (!guarded.ok) return failure("blockers", guarded.code, guarded.summary);
  const record: BlockerQuestionRecord = {
    schemaId: "delivery.blocker.question.v1",
    id: formatBlockerQuestionId(runtime.newQuestionSuffix()),
    type: validated.value.type,
    audience: validated.value.audience,
    lane: validated.value.lane,
    ref: validated.value.ref,
    question: validated.value.question,
    options: validated.value.options,
    askedAt: runtime.clock.nowIso(),
  };
  const appended = runtime.appendQuestion(record);
  if (!appended.ok) return stateFailure(appended.error);
  return { data: buildBlockerPublishData(record) };
};

const answerHandler = (
  runtime: BlockersCommandRuntime,
  flags: Readonly<Record<string, string | true>>,
  positionals: readonly string[],
): BlockerSuccess | BlockerFailure => {
  if (positionals.length !== 2) {
    return invocationFailure("blockers answer requires exactly one question id");
  }
  const questionId = positionals[1] as string;
  const choice = stringFlag(flags, "--choice");
  const text = stringFlag(flags, "--text");
  // The answer text is a content path, so the guard runs before any state read.
  if (text !== undefined) {
    const early = evaluateBlockerGuard({ answerText: text, secrets: runtime.secrets });
    if (!early.ok) return failure("blockers", early.code, early.summary);
  }
  const read = readOnce(runtime);
  if ("error" in read) return read;
  const question = read.questions.find((candidate) => candidate.id === questionId);
  if (question === undefined) {
    return failure(
      "blockers",
      "blockers.unknown-id",
      `question ${questionId} does not exist in this store`,
    );
  }
  const guarded = evaluateBlockerGuard({
    question: question.question,
    options: question.options,
    ...(text === undefined ? {} : { answerText: text }),
    lane: question.lane,
    ref: question.ref,
    secrets: runtime.secrets,
  });
  if (!guarded.ok) return failure("blockers", guarded.code, guarded.summary);

  const answeringAudience: BlockerAudience = resolveAnsweringAudience(runtime.callerAudienceFact);
  const delegation = resolveBlockerDelegation(
    runtime.delegationPolicy,
    question.audience,
    answeringAudience,
  );
  if (!delegation.allowed) {
    return failure(
      "blockers",
      "blockers.audience-mismatch",
      `question ${question.id} is addressed to audience ${question.audience}; delegation policy: ${delegation.policy}`,
    );
  }

  const validated = validateBlockerAnswer(
    question,
    {
      questionId,
      ...(choice === undefined ? {} : { choice }),
      ...(text === undefined ? {} : { text }),
    },
    read.answers.some((answer) => answer.questionId === questionId),
  );
  if (!validated.ok) return validationFailure(validated.code, validated.summary);

  const record: BlockerAnswerRecord = {
    schemaId: "delivery.blocker.answer.v1",
    questionId,
    answeringAudience,
    ...(validated.value.choice === undefined ? {} : { choice: validated.value.choice }),
    ...(validated.value.text === undefined ? {} : { text: validated.value.text }),
    answeredAt: runtime.clock.nowIso(),
    applied: false,
    laneResume: projectBlockerLaneResume(runtime.capability),
  };
  const appended = runtime.appendAnswer(record, read);
  if (!appended.ok) return stateFailure(appended.error);
  return { data: buildBlockerAnswerData(record) };
};

const humanText = (data: unknown, brand: BrandIdentity): string | undefined => {
  if (!isRecord(data)) return undefined;
  if (data.arm === "change") {
    if (typeof data.revision === "number") {
      return `${brand.binaryName} blockers (change arm) ${String(data.ref)} revision ${String(data.revision)}`;
    }
    if (Array.isArray(data.ranked)) {
      return `${brand.binaryName} blockers (change arm) ${String(data.ref)}: ${String(data.ranked.length)} open`;
    }
    return `${brand.binaryName} blockers (change arm) ${String(data.ref)}`;
  }
  if (Array.isArray(data.questions)) return renderBlockersHuman(data as BlockerListData, brand);
  if (typeof data.answered === "string")
    return renderBlockerAnswerHuman(data as BlockerAnswerData, brand);
  if (isRecord(data.question)) return renderBlockerPublishHuman(data as BlockerPublishData, brand);
  return undefined;
};

/** Build the `blockers` command definition over the injected runtime. */
export const createBlockersCommandDefinition = (
  runtime: BlockersCommandRuntime,
): CommandDefinition => ({
  flags: ["--open", "--no-default", "--waiver"],
  requiresValue: [
    "--lane",
    "--options",
    "--audience",
    "--choice",
    "--text",
    "--owner",
    "--due",
    "--expires",
    "--default",
    "--flag",
    "--reason",
    "--role",
  ],
  positionals: { max: 4 },
  humanText,
  handler: async (invocation) => {
    const positionals = invocation.positionals;
    const flags = invocation.flags;
    const subcommand = positionals[0];
    // The change arm is selected by a resolved change ref with no `--lane`
    // (AC-F2-1, DEC-2); the lane arm keeps its delivered grammar untouched.
    const laneSelected = typeof flags["--lane"] === "string";
    if (!laneSelected && runtime.change !== undefined) {
      if (subcommand === "add") return changeAddHandler(runtime, flags, positionals);
      if (subcommand === "clear") return changeClearHandler(runtime, positionals);
      if (subcommand === "list" && positionals.length === 2 && isChangeRef(positionals[1])) {
        return changeListHandler(runtime, positionals[1] as string);
      }
      if (subcommand === "publish" && isChangeRef(positionals[2])) {
        return changePublishHandler(runtime, flags, positionals);
      }
      if (subcommand === "answer" && positionals.length === 3 && isChangeRef(positionals[1])) {
        return changeAnswerHandler(runtime, flags, positionals);
      }
      if (subcommand === "sync" && positionals.length === 2 && isChangeRef(positionals[1])) {
        return changeSyncHandler(runtime, positionals);
      }
    }
    if (subcommand === "list") return listHandler(runtime, flags, positionals);
    if (subcommand === "answer") return answerHandler(runtime, flags, positionals);
    if (subcommand === "publish") return publishHandler(runtime, flags, positionals);
    return invocationFailure(
      "blockers requires one of: list, answer, publish (lane) or add, clear, list, publish, answer, sync (change)",
    );
  },
});

/** The canonical tracker ref grammar that selects the change arm (AC-F2-1). */
const CHANGE_REF = /^[A-Z][A-Z0-9]*-[0-9]+$/u;

const isChangeRef = (value: string | undefined): value is string =>
  value !== undefined && CHANGE_REF.test(value);

/**
 * The declared kind of one change-arm refusal code (API-02).
 *
 * The code's first segment names the family when it is a member of
 * `DOMAIN_KINDS`; every other code keeps the change arm's own kind, so a code
 * with no declared row stays contained by the delivered classifier.
 */
const declaredKindOf = (code: string): string => {
  const [prefix = ""] = code.split(".");
  return (DOMAIN_KINDS as readonly string[]).includes(prefix) ? prefix : "change";
};

const changeFailure = (code: string, summary: string): BlockerFailure => ({
  error: { kind: declaredKindOf(code), code, summary },
});

/** The declared truncation marker line (API-01). */
const ANSWER_TRUNCATION_MARKER = "[answer truncated at the 1200-character body cap]";

/** The owner's signature when an answer carries no text. */
const OWNER_SIGNATURE = "signed by the owner";

/** Collapse every whitespace run so no blank line and no double space survives. */
const normalizeAnswer = (answer: string): string => answer.replace(/\s+/gu, " ").trim();

/**
 * The longest prefix whose answer frame leaves room for the marker line.
 *
 * The fit is measured on the frame the message builder wraps, so a hard split
 * and its newlines are accounted for deterministically.
 */
const largestFittingAnswerPrefix = (
  itemRef: number,
  answer: string,
  maxFrameChars: number,
): number => {
  if (answer.length === 0) return 0;
  let low = 0;
  let high = answer.length - 1;
  const passes = Math.ceil(Math.log2(answer.length + 1));
  for (let pass = 0; pass < passes && low < high; pass += 1) {
    const mid = Math.ceil((low + high) / 2);
    const frame = blockersAnsweredPayload({
      itemRef,
      answer: answer.slice(0, mid),
      marker: ANSWER_TRUNCATION_MARKER,
    }).frame;
    if (frame.length <= maxFrameChars) low = mid;
    else high = mid - 1;
  }
  return low;
};

const changeRead = (
  runtime: BlockersCommandRuntime,
  ref: string,
):
  | { readonly ok: true; readonly document: ChangeOpenItemsDocument }
  | { readonly ok: false; readonly failure: BlockerFailure } => {
  const arm = runtime.change;
  if (arm === undefined) {
    return { ok: false, failure: invocationFailure("the change arm is not composed") };
  }
  const read = arm.read(ref);
  return read.ok
    ? { ok: true, document: read.document }
    : { ok: false, failure: changeFailure(read.code, read.detail) };
};

const changeItemRef = (value: string | undefined): number | undefined => {
  if (value === undefined || !/^[0-9]+$/u.test(value)) return undefined;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
};

const changeMutation = async (
  runtime: BlockersCommandRuntime,
  ref: string,
  verb: string,
  mutate: (current: ChangeOpenItemsDocument) => ChangeOpenItemsDocument,
  extras: {
    readonly role: "pm" | "owner" | "coder";
    readonly expectedRevision?: number;
    readonly stateEvent?: ChangeArmWrite["stateEvent"];
    readonly keyParts: readonly (string | number)[];
    readonly item?: { readonly ref: string; readonly question: string };
    readonly items?: readonly { readonly ref: string; readonly question: string }[];
    /** The producer-built context; absent renders the publication context. */
    readonly message?: MessageContext;
  },
): Promise<BlockerSuccess | BlockerFailure> => {
  const arm = runtime.change;
  if (arm === undefined) return invocationFailure("the change arm is not composed");
  const message =
    extras.message ??
    buildMessageContext({
      change: { ref, title: ref, changeType: "feat" },
      operation: {
        kind: "blockers.published",
        actor: extras.role,
        domain: "change",
        command: `blockers ${verb} ${ref}`,
        at: runtime.clock.nowIso(),
      },
      payload: blockersPublishedPayload({
        items: extras.items ?? (extras.item === undefined ? [] : [extras.item]),
      }),
      references: { changeRef: ref },
      meta: arm.messageMeta?.() ?? messageMetaOf({ toolName: "", toolVersion: "0.0.0" }),
    });
  const outcome = await arm.apply({
    changeRef: ref,
    role: extras.role,
    idempotencyKey: deriveChangeIdempotencyKey([verb, ref, ...extras.keyParts]),
    generatedBy: `blockers ${verb}@0.1.0`,
    ...(extras.expectedRevision === undefined ? {} : { expectedRevision: extras.expectedRevision }),
    mutate: (current) => {
      const next = mutate(current);
      return {
        ...next,
        receipt: {
          key: deriveChangeIdempotencyKey([verb, ref, ...extras.keyParts]),
          outcome: "applied",
        },
      };
    },
    message,
    ...(extras.stateEvent === undefined ? {} : { stateEvent: extras.stateEvent }),
  });
  if (!outcome.ok) return changeFailure(outcome.code, outcome.detail);
  return {
    data: {
      arm: "change",
      ref,
      revision: outcome.report.revisionAfter,
      generation: outcome.report.generationAfter,
      replayed: outcome.report.replayed,
    },
  };
};

const changeAddHandler = async (
  runtime: BlockersCommandRuntime,
  flags: Readonly<Record<string, string | true>>,
  positionals: readonly string[],
): Promise<BlockerSuccess | BlockerFailure> => {
  const ref = positionals[1];
  const text = positionals[2];
  if (!isChangeRef(ref) || text === undefined) {
    return invocationFailure(
      'blockers add requires: add <ref> "<text>" --owner <owner> --due <PH-id>',
    );
  }
  const owner = stringFlag(flags, "--owner");
  const due = stringFlag(flags, "--due");
  if (owner === undefined || due === undefined) {
    return invocationFailure("blockers add requires --owner and --due");
  }
  const arm = runtime.change;
  if (arm === undefined) return invocationFailure("the change arm is not composed");
  const read = arm.read(ref);
  if (!read.ok) return changeFailure(read.code, read.detail);
  const itemRef = highestRef(read.document) + 1;
  return changeMutation(
    runtime,
    ref,
    "add",
    (current) =>
      addOpenItem({ ...current, generatedBy: "blockers add@0.1.0" }, "blockers", {
        ref: itemRef,
        text,
        owner,
        due,
        raisedAt: arm.clockIso(),
      }),
    { role: "pm", keyParts: [text, owner, due], item: { ref: String(itemRef), question: text } },
  );
};

const changeListHandler = (
  runtime: BlockersCommandRuntime,
  ref: string,
): BlockerSuccess | BlockerFailure => {
  const read = changeRead(runtime, ref);
  if (!read.ok) return read.failure;
  const ranked = rankedOpenItems(read.document);
  const ledger = runtime.readBlockers();
  const typedQuestions = ledger.ok
    ? rankBlockerQuestions(
        ledger.value.questions,
        ledger.value.answers,
        runtime.clock.nowMs(),
      ).open.filter(
        (question) => question.ref === ref || (question.ref === null && question.lane === ref),
      )
    : [];
  return {
    data: {
      arm: "change",
      ref,
      revision: read.document.revision,
      blockers: read.document.blockers,
      questions: read.document.questions,
      decisions: read.document.decisions,
      ...(typedQuestions.length === 0 ? {} : { typedQuestions }),
      ranked: ranked.map((entry: RankedOpenItem) => ({
        list: entry.list,
        ref: entry.item.ref,
      })),
    },
  };
};

const changeClearHandler = async (
  runtime: BlockersCommandRuntime,
  positionals: readonly string[],
): Promise<BlockerSuccess | BlockerFailure> => {
  const ref = positionals[1];
  const itemRef = changeItemRef(positionals[2]);
  if (!isChangeRef(ref) || itemRef === undefined) {
    return invocationFailure("blockers clear requires: clear <ref> <item-ref>");
  }
  return changeMutation(
    runtime,
    ref,
    "clear",
    (current) => removeOpenItem(current, "blockers", itemRef),
    {
      role: "pm",
      keyParts: [itemRef],
      item: { ref: String(itemRef), question: `clear ${String(itemRef)}` },
    },
  );
};

const changePublishHandler = async (
  runtime: BlockersCommandRuntime,
  flags: Readonly<Record<string, string | true>>,
  positionals: readonly string[],
): Promise<BlockerSuccess | BlockerFailure> => {
  const type = positionals[1] as string | undefined;
  const ref = positionals[2];
  const text = positionals[3];
  if ((type !== "question" && type !== "owner-gate") || !isChangeRef(ref) || text === undefined) {
    return invocationFailure(
      'blockers publish requires: publish <question|owner-gate> <ref> "<text>" --owner <owner>',
    );
  }
  const owner = stringFlag(flags, "--owner");
  if (owner === undefined) return invocationFailure("blockers publish requires --owner");
  const expiry = stringFlag(flags, "--expires");
  const fallback = stringFlag(flags, "--default");
  if (type === "question" && (fallback === undefined || expiry === undefined)) {
    return invocationFailure("a question requires --default and --expires");
  }
  if (type === "owner-gate" && (fallback !== undefined || expiry !== undefined)) {
    return invocationFailure("an owner gate carries --no-default and cannot expire");
  }
  const arm = runtime.change;
  if (arm === undefined) return invocationFailure("the change arm is not composed");
  const read = arm.read(ref);
  if (!read.ok) return changeFailure(read.code, read.detail);
  const itemRef = highestRef(read.document) + 1;
  return changeMutation(
    runtime,
    ref,
    "publish",
    (current) =>
      addOpenItem({ ...current, generatedBy: "blockers publish@0.1.0" }, "questions", {
        ref: itemRef,
        text,
        owner,
        askedAt: arm.clockIso(),
        ...(fallback === undefined ? {} : { default: fallback }),
        ...(expiry === undefined ? {} : { expires: expiry }),
      }),
    {
      role: "pm",
      keyParts: [type, text, owner, fallback ?? "", expiry ?? ""],
      item: { ref: String(itemRef), question: text },
    },
  );
};

/**
 * `blockers sync <ref>` — materialize exactly the applicable unmet
 * owner-signable add-ons as typed owner gates (GH-517 API-3, DEC-04).
 *
 * One owner gate per missing add-on, with deterministic text and key, written
 * through the one change-arm transaction; a re-run finds the stored gates and
 * writes nothing.
 */
const changeSyncHandler = async (
  runtime: BlockersCommandRuntime,
  positionals: readonly string[],
): Promise<BlockerSuccess | BlockerFailure> => {
  const ref = positionals[1];
  if (!isChangeRef(ref) || positionals.length !== 2) {
    return invocationFailure("blockers sync requires: sync <ref>");
  }
  const arm = runtime.change;
  if (arm === undefined) return invocationFailure("the change arm is not composed");
  const report = await arm.readOwnerAddOns?.(ref);
  const watchlistGates = (await arm.readWatchlistOwnerGates?.(ref)) ?? [];
  if (report === undefined && arm.readWatchlistOwnerGates === undefined) {
    return invocationFailure("the owner add-on read is not composed or is unreadable");
  }
  const missing = [
    ...(report?.missing ?? []).map((addOn) => ({ key: addOn.key, text: addOn.text })),
    ...watchlistGates.map((gate) => ({ key: gate.key, text: gate.text })),
  ];
  if (missing.length === 0) {
    return { data: { arm: "change", ref, added: [], missing: [] } };
  }
  const read = arm.read(ref);
  if (!read.ok) return changeFailure(read.code, read.detail);
  const existingTexts = new Set(read.document.questions.map((question) => question.text));
  const pending = missing.filter((addOn) => !existingTexts.has(addOn.text));
  if (pending.length === 0) {
    return { data: { arm: "change", ref, added: [], missing: [] } };
  }
  const added: number[] = [];
  const result = await changeMutation(
    runtime,
    ref,
    "sync",
    (current) => {
      let next = { ...current, generatedBy: "blockers sync@0.1.0" };
      const texts = new Set(next.questions.map((question) => question.text));
      for (const addOn of pending) {
        if (texts.has(addOn.text)) continue;
        const itemRef = highestRef(next) + 1;
        next = addOpenItem(next, "questions", {
          ref: itemRef,
          text: addOn.text,
          owner: "owner",
          askedAt: arm.clockIso(),
        });
        texts.add(addOn.text);
        added.push(itemRef);
      }
      return next;
    },
    {
      role: "pm",
      keyParts: pending.map((addOn) => addOn.key),
      items: pending.map((addOn, index) => ({
        ref: String(highestRef(read.document) + index + 1),
        question: addOn.text,
      })),
    },
  );
  if ("error" in result) return result;
  return { data: { ...result.data, added, missing: pending.map((addOn) => addOn.key) } };
};

const waiverAnswerHandler = (
  runtime: BlockersCommandRuntime,
  flags: Readonly<Record<string, string | true>>,
  ref: string,
  obligationId: string,
): BlockerSuccess | BlockerFailure => {
  const validated = validateObligationWaiver({
    obligationId,
    reason: stringFlag(flags, "--reason"),
    expiresAt: stringFlag(flags, "--expires"),
    approvedBy: stringFlag(flags, "--role"),
  });
  if (!validated.ok) return validationFailure(validated.code, validated.summary);
  const arm = runtime.change;
  if (arm === undefined) return invocationFailure("the change arm is not composed");
  if (arm.appendCapsule === undefined) {
    return invocationFailure("the capsule append seam is not composed for waiver recording");
  }
  const payload = buildObligationWaiverGateRunPayload({
    changeRef: ref,
    waiver: validated.value,
  });
  const eventKey = obligationWaiverEventKey({ changeRef: ref, waiver: validated.value });
  const appended = arm.appendCapsule({
    changeRef: ref,
    writer: "verify",
    kind: "gate.run",
    eventKey,
    payload: payload as unknown as Readonly<Record<string, unknown>>,
  });
  if (!appended.ok) return changeFailure(appended.code, appended.detail);
  return {
    data: {
      arm: "change",
      ref,
      obligation: validated.value.obligationId,
      status: "WAIVED",
      waiver: {
        reason: validated.value.reason,
        expiresAt: validated.value.expiresAt,
        approvedBy: validated.value.approvedBy,
      },
      eventKey: appended.eventKey,
      appended: appended.appended,
    },
  };
};

const changeAnswerHandler = async (
  runtime: BlockersCommandRuntime,
  flags: Readonly<Record<string, string | true>>,
  positionals: readonly string[],
): Promise<BlockerSuccess | BlockerFailure> => {
  const ref = positionals[1];
  const rawItemRef = positionals[2];
  if (!isChangeRef(ref) || rawItemRef === undefined) {
    return invocationFailure("blockers answer requires: answer <ref> <item-ref> [--text <answer>]");
  }
  if (flags["--waiver"] === true) {
    return waiverAnswerHandler(runtime, flags, ref, rawItemRef);
  }
  const itemRef = changeItemRef(rawItemRef);
  if (itemRef === undefined) {
    return invocationFailure("blockers answer requires: answer <ref> <item-ref> [--text <answer>]");
  }
  const answer = stringFlag(flags, "--text");
  const flag = stringFlag(flags, "--flag");
  const arm = runtime.change;
  if (arm === undefined) return invocationFailure("the change arm is not composed");
  const read = arm.read(ref);
  if (!read.ok) return changeFailure(read.code, read.detail);
  const item = read.document.questions.find((candidate) => candidate.ref === itemRef);
  if (item === undefined) {
    return changeFailure("blockers.unknown-id", `question ${String(itemRef)} is not open`);
  }
  const rawAnswer = answer ?? OWNER_SIGNATURE;
  const normalized = normalizeAnswer(rawAnswer);
  const meta = arm.messageMeta?.() ?? messageMetaOf({ toolName: "", toolVersion: "0.0.0" });
  const contextOf = (payload: ReturnType<typeof blockersAnsweredPayload>): MessageContext =>
    buildMessageContext({
      change: { ref, title: ref, changeType: "feat" },
      operation: {
        kind: "blockers.answered",
        actor: "owner",
        domain: "change",
        command: `blockers answer ${ref} ${String(itemRef)}`,
        at: runtime.clock.nowIso(),
      },
      payload,
      references: { changeRef: ref },
      meta,
    });
  const baseline = composeMessage({
    context: contextOf(blockersAnsweredPayload({ itemRef, answer: "x" })),
  });
  if (!baseline.ok) return changeFailure(baseline.code, baseline.summary);
  const trailerChars = baseline.trailerLines.join("\n").length;
  const maxFrameChars = COMMIT_MAX_BODY_CHARS - 2 - trailerChars;
  const fullFrame = blockersAnsweredPayload({ itemRef, answer: normalized });
  const context =
    fullFrame.frame.length <= maxFrameChars
      ? contextOf(fullFrame)
      : (() => {
          const fitted = largestFittingAnswerPrefix(itemRef, normalized, maxFrameChars);
          const boundary = normalized.lastIndexOf(" ", fitted);
          const cut = boundary > 0 ? boundary : fitted;
          const prefix = normalized.slice(0, cut).replace(/\s+$/u, "");
          return contextOf(
            blockersAnsweredPayload({
              itemRef,
              answer: prefix,
              marker: ANSWER_TRUNCATION_MARKER,
            }),
          );
        })();
  const rendered = composeMessage({ context });
  if (!rendered.ok) return changeFailure(rendered.code, rendered.summary);
  if (rendered.body.length + 2 + rendered.trailerLines.join("\n").length > COMMIT_MAX_BODY_CHARS) {
    return changeFailure(
      "message.body.too-long",
      `the answer body exceeds the ${String(COMMIT_MAX_BODY_CHARS)}-character cap`,
    );
  }
  return changeMutation(
    runtime,
    ref,
    "answer",
    (current) => removeOpenItem(current, "questions", itemRef),
    {
      role: "owner",
      keyParts: [itemRef, answer ?? "signature"],
      item: { ref: String(itemRef), question: rawAnswer },
      message: context,
      ...(flag === undefined
        ? item.default === undefined && item.expires === undefined
          ? {
              stateEvent: {
                kind: "change.classified" as const,
                eventKey: `change.classified:${ref}:owner-gate:${String(itemRef)}`,
                payload: {
                  flag: "owner-gate",
                  reason: rawAnswer,
                  changeRef: ref,
                  reference: item.text,
                },
              },
            }
          : {}
        : {
            stateEvent: {
              kind: "change.classified",
              eventKey: `change.classified:${ref}:${flag}`,
              payload: {
                flag,
                reason: rawAnswer,
                changeRef: ref,
              },
            },
          }),
    },
  );
};
