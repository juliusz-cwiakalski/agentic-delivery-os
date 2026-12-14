/**
 * `state apply` — one operations list applied as one transaction (GH-436 F-7;
 * DEC-05, DEC-06; AC-18).
 *
 * Every operation is one delivered command with its flags as fields and the role
 * that owns it: `review finding add` and `contract add`. The whole list is
 * validated before anything is written; a failing operation applies none of
 * them. The finding identifiers are allocated from the next free number in
 * operation order, then the contract operation is applied through the delivered
 * write transaction, then every event is appended and one commit lands with the
 * derived subject `docs(<ref>): apply <n> operations`.
 *
 * Pure by construction: every read, append and commit is an injected port, so
 * the ordering below is the only thing this module owns.
 */
import {
  COMMIT_TYPES,
  type CapsuleEvent,
  type ContractDocument,
  type MessageMeta,
} from "#contracts";
import {
  buildMessageContext,
  composeMessage,
  contractWrittenPayload,
  messageMetaOf,
  renderedCommitBody,
  reviewFindingsRaisedPayload,
} from "../messages/index.js";
import { deriveChangeIdempotencyKey } from "./change-open-items.js";
import type { ContractWriteRequest } from "./contract-write.js";
import {
  type FindingRaiseInput,
  type ReviewEventRequest,
  buildFindingRaise,
} from "./finding-lifecycle.js";

/** The two delivered commands an operation may name. */
export const STATE_APPLY_COMMANDS = ["review finding add", "contract add"] as const;
export type StateApplyCommand = (typeof STATE_APPLY_COMMANDS)[number];

/** One parsed operation: the command, the owning role and the command's flags as fields. */
export type StateApplyOperation = {
  readonly command: StateApplyCommand;
  readonly role: string;
  readonly fields: Readonly<Record<string, unknown>>;
};

/** The operations file parse outcome. */
export type StateApplyParseResult =
  | { readonly ok: true; readonly operations: readonly StateApplyOperation[] }
  | { readonly ok: false; readonly code: string; readonly detail: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.length > 0 ? value : undefined;

const integer = (value: unknown): number | undefined => {
  if (typeof value === "number" && Number.isInteger(value)) return value;
  if (typeof value === "string" && /^[0-9]+$/u.test(value)) return Number.parseInt(value, 10);
  return undefined;
};

const stringList = (value: unknown): readonly string[] | undefined => {
  if (Array.isArray(value)) {
    const values = value.filter((entry): entry is string => typeof entry === "string");
    return values.length === value.length ? values : undefined;
  }
  if (typeof value === "string") {
    return value
      .split(",")
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0);
  }
  return undefined;
};

const refusal = (code: string, detail: string): StateApplyParseResult => ({
  ok: false,
  code,
  detail,
});

/**
 * Parse the operations document: a mapping with a non-empty `operations` list,
 * each entry a delivered command with a declared role. The command's own flags
 * stay in `fields` and are checked by the command that owns them.
 */
export const parseStateApplyOperations = (value: unknown): StateApplyParseResult => {
  if (!isRecord(value)) {
    return refusal(
      "change.schema.invalid",
      "the operations file is a mapping with an `operations` list",
    );
  }
  const raw = value.operations;
  if (!Array.isArray(raw) || raw.length === 0) {
    return refusal("change.schema.invalid", "`operations` is a non-empty list");
  }
  const operations: StateApplyOperation[] = [];
  for (const [index, entry] of raw.entries()) {
    if (!isRecord(entry)) {
      return refusal("change.schema.invalid", `operations[${String(index)}] is a mapping`);
    }
    const command = text(entry.command);
    if (command === undefined || !(STATE_APPLY_COMMANDS as readonly string[]).includes(command)) {
      return refusal(
        "change.schema.invalid",
        `operations[${String(index)}].command is one of ${STATE_APPLY_COMMANDS.join(", ")}`,
      );
    }
    const role = text(entry.role);
    if (role === undefined) {
      return refusal(
        "change.schema.invalid",
        `operations[${String(index)}].role names the role that owns the command`,
      );
    }
    const { command: _command, role: _role, ...fields } = entry;
    operations.push({ command: command as StateApplyCommand, role, fields });
  }
  return { ok: true, operations };
};

/** One operation's derived body line: the identifier it added, its command and its role. */
export type StateApplyMessageEntry = {
  readonly id: string;
  readonly command: string;
  readonly role: string;
};

/** Derive the apply commit message: one subject and one body line per operation. */
export const deriveStateApplyMessage = (
  changeRef: string,
  entries: readonly StateApplyMessageEntry[],
  facts: {
    readonly title?: string;
    readonly changeType?: ContractDocument["changeType"];
    readonly revision?: number;
    readonly at?: string;
    readonly meta?: MessageMeta;
  } = {},
): { readonly subject: string; readonly body: string } => {
  const changeType =
    facts.changeType !== undefined &&
    (COMMIT_TYPES as readonly string[]).includes(facts.changeType)
      ? facts.changeType
      : "feat";
  const revision = facts.revision ?? 0;
  const message = buildMessageContext({
    change: {
      ref: changeRef,
      title: facts.title ?? changeRef,
      changeType,
      ...(facts.revision === undefined ? {} : { revision: facts.revision }),
    },
    operation: { kind: "contract.written", actor: "pm", domain: "contract", at: facts.at ?? "" },
    payload: contractWrittenPayload({
      verb: "add",
      sections: [],
      storedIds: entries.map((entry) => entry.id),
      allocations: [],
      revision,
    }),
    references: { changeRef },
    meta: facts.meta ?? messageMetaOf({ toolName: "", toolVersion: "0.0.0" }),
  });
  const rendered = composeMessage({ context: message });
  return rendered.ok
    ? { subject: rendered.subject, body: renderedCommitBody(rendered) }
    : { subject: rendered.code, body: rendered.summary };
};

/** The reader a finding batch records: the operations' own raised-by, else the reviewer. */
const findingReader = (operations: readonly StateApplyOperation[]): string => {
  for (const operation of operations) {
    if (operation.command !== "review finding add") continue;
    const raisedBy = text(operation.fields.raisedBy) ?? text(operation.fields["raised-by"]);
    if (raisedBy !== undefined) return raisedBy;
  }
  return "reviewer";
};

/** The round a finding batch records: the operations' own round, else the first round. */
const findingRound = (operations: readonly StateApplyOperation[]): number => {
  for (const operation of operations) {
    if (operation.command !== "review finding add") continue;
    const round = integer(operation.fields.round);
    if (round !== undefined && round > 0) return round;
  }
  return 1;
};

/** The finding raise input one operation's fields carry, or the declared refusal. */
const findingInputOf = (
  operation: StateApplyOperation,
  changeRef: string,
):
  | { readonly ok: true; readonly input: FindingRaiseInput }
  | { readonly ok: false; readonly code: string; readonly detail: string } => {
  const fields = operation.fields;
  const category = text(fields.category);
  const summary = text(fields.summary);
  const raisedBy = text(fields.raisedBy) ?? text(fields["raised-by"]) ?? operation.role;
  if (category === undefined) {
    return {
      ok: false,
      code: "change.schema.invalid",
      detail: "a finding operation declares a category",
    };
  }
  if (summary === undefined) {
    return {
      ok: false,
      code: "change.schema.invalid",
      detail: "a finding operation declares a summary",
    };
  }
  const nonMaterialReason = text(fields.nonMaterialReason) ?? text(fields["non-material-reason"]);
  const path = text(fields.path);
  const ticket = text(fields.ticket);
  const checkableBy = text(fields.checkableBy) ?? text(fields["checkable-by"]);
  const materiality = text(fields.materiality);
  const line = integer(fields.line);
  const round = integer(fields.round);
  const cites = stringList(fields.cites);
  return {
    ok: true,
    input: {
      changeRef,
      category: category as FindingRaiseInput["category"],
      raisedBy: raisedBy as FindingRaiseInput["raisedBy"],
      summary,
      ...(materiality === undefined
        ? {}
        : { materiality: materiality as NonNullable<FindingRaiseInput["materiality"]> }),
      ...(nonMaterialReason === undefined ? {} : { nonMaterialReason }),
      ...(path === undefined ? {} : { path }),
      ...(line === undefined ? {} : { line }),
      ...(round === undefined ? {} : { round }),
      ...(cites === undefined ? {} : { cites }),
      ...(ticket === undefined ? {} : { ticket }),
      ...(checkableBy === undefined
        ? {}
        : { checkableBy: checkableBy as NonNullable<FindingRaiseInput["checkableBy"]> }),
    },
  };
};

const STEP_FIELDS = ["id", "action", "cites", "paths", "verify"] as const;

/** The step fields an operation inlines when it adds a step to an existing phase. */
const inlineStepOf = (fields: Readonly<Record<string, unknown>>): Record<string, unknown> => {
  const step: Record<string, unknown> = {};
  for (const key of STEP_FIELDS) {
    if (fields[key] !== undefined) step[key] = fields[key];
  }
  return step;
};

/**
 * The delivered `contract add` request one operation names. A `work` operation
 * that names a `phase` and inlines step fields adds one step to that phase by
 * replacing the phase with the same record plus the new step; a `work`
 * operation that carries `item` adds it verbatim; every other section requires
 * `item`.
 */
const contractRequestOf = (
  operation: StateApplyOperation,
  changeRef: string,
  index: number,
  storedValue: unknown,
  generatedBy: string,
):
  | { readonly ok: true; readonly request: ContractWriteRequest }
  | { readonly ok: false; readonly code: string; readonly detail: string } => {
  const fields = operation.fields;
  const section = text(fields.section);
  if (section === undefined) {
    return {
      ok: false,
      code: "change.schema.invalid",
      detail: "a contract operation declares a section",
    };
  }
  const inlineId = text(fields.id);
  let item = fields.item;
  let itemId: string | undefined;
  if (section === "work" && item === undefined) {
    const phaseId = text(fields.phase);
    if (phaseId === undefined) {
      return {
        ok: false,
        code: "change.schema.invalid",
        detail: "a work operation declares `phase` or carries `item`",
      };
    }
    const phases =
      isRecord(storedValue) && isRecord(storedValue.work) && Array.isArray(storedValue.work.phases)
        ? storedValue.work.phases
        : [];
    const phase = phases.find(
      (entry): entry is Record<string, unknown> => isRecord(entry) && entry.id === phaseId,
    );
    if (phase === undefined) {
      return {
        ok: false,
        code: "change.ref.unresolved",
        detail: `the phase ${phaseId} is not declared`,
      };
    }
    const steps = Array.isArray(phase.steps) ? (phase.steps as unknown[]) : [];
    item = { ...phase, steps: [...steps, inlineStepOf(fields)] };
    itemId = phaseId;
  } else if (item !== undefined && inlineId !== undefined) {
    itemId = inlineId;
  }
  const idempotencyKey = deriveChangeIdempotencyKey([
    "state",
    "apply",
    changeRef,
    String(index),
    operation.command,
    JSON.stringify(fields),
  ]);
  return {
    ok: true,
    request: {
      changeRef,
      role: operation.role as ContractWriteRequest["role"],
      verb: "add",
      idempotencyKey,
      generatedBy,
      section,
      ...(itemId === undefined ? {} : { itemId }),
      form: {
        section,
        ...(item === undefined ? {} : { item }),
      },
    },
  };
};

/** The gating capsule append one event needs. */
export type StateApplyAppendRequest = {
  readonly changeRef: string;
  readonly kind: string;
  readonly writer: "review" | "contract";
  readonly eventKey: string;
  readonly payload: Readonly<Record<string, unknown>>;
};

/** The recorded contract write's result: the file, the event and the allocation. */
export type StateApplyContractResult =
  | {
      readonly ok: true;
      readonly file: string;
      readonly document: ContractDocument;
      readonly allocations: readonly { readonly prefix: string; readonly id: string }[];
      readonly event?: {
        readonly kind: string;
        readonly eventKey: string;
        readonly payload: Readonly<Record<string, unknown>>;
      };
    }
  | { readonly ok: false; readonly code: string; readonly detail: string; readonly field?: string };

/** The capsule rollback point the transaction restores on a refusal. */
export type StateApplyCapsuleSnapshot = {
  readonly folder: string;
  readonly bytes: string | undefined;
};

/** Everything the apply transaction reads or writes; all I/O is injected. */
export type StateApplyRuntime = {
  readonly parseYaml: (
    text: string,
  ) => { readonly ok: true; readonly value: unknown } | { readonly ok: false };
  readonly readEvents: (changeRef: string) =>
    | {
        readonly ok: true;
        readonly events: readonly CapsuleEvent[];
        readonly folder: string;
        readonly file: string;
      }
    | { readonly ok: false; readonly code: string; readonly detail: string };
  readonly readContract: (
    changeRef: string,
  ) =>
    | { readonly ok: true; readonly document: ContractDocument }
    | { readonly ok: false; readonly code: string; readonly detail: string };
  readonly contractBytes: (changeRef: string) => string | undefined;
  readonly restoreContract: (changeRef: string, bytes: string | undefined) => void;
  /** The delivered contract write in recording mode: validates and writes, never commits. */
  readonly applyContract: (request: ContractWriteRequest) => Promise<StateApplyContractResult>;
  readonly append: (
    request: StateApplyAppendRequest,
  ) =>
    | { readonly ok: true; readonly appended: boolean }
    | { readonly ok: false; readonly code: string; readonly detail: string };
  readonly snapshot: (folder: string) => StateApplyCapsuleSnapshot;
  readonly restore: (snapshot: StateApplyCapsuleSnapshot) => void;
  readonly commit: (request: {
    readonly files: readonly string[];
    readonly subject: string;
    readonly body?: string;
  }) => Promise<
    | { readonly ok: true; readonly sha: string }
    | { readonly ok: false; readonly code: string; readonly detail: string }
  >;
  readonly generatedBy: string;
  /** The tool identity the apply message context carries; absent reads the product default. */
  readonly messageMeta?: () => MessageMeta;
  /** The operation timestamp the apply message context carries; absent leaves it unset. */
  readonly nowIso?: () => string;
};

/** The request `state apply` hands the transaction. */
export type StateApplyRequest = {
  readonly changeRef: string;
  readonly text: string;
  /**
   * A batch verb's already-parsed operations. Present skips the text parse; the
   * same validation and the same one-commit transaction run.
   */
  readonly operations?: readonly StateApplyOperation[];
  /**
   * The batch verb's operation kind. Absent reads the operations: a list of
   * findings only raises a finding round; any contract write records a contract
   * write.
   */
  readonly messageKind?: "review.findings.raised" | "contract.written";
};

/** The applied report. */
export type StateApplyReport = {
  readonly changeRef: string;
  readonly operations: number;
  readonly events: number;
  readonly commitSha?: string;
  readonly contractRevision?: number;
  readonly allocations: readonly { readonly prefix: string; readonly id: string }[];
};

/** The transaction's outcome. */
export type StateApplyOutcome =
  | { readonly ok: true; readonly report: StateApplyReport }
  | {
      readonly ok: false;
      readonly code: string;
      readonly detail: string;
      readonly field?: string;
    };

const failure = (code: string, detail: string, field?: string): StateApplyOutcome => ({
  ok: false,
  code,
  detail,
  ...(field === undefined ? {} : { field }),
});

const syntheticFindingEvent = (request: ReviewEventRequest): CapsuleEvent =>
  ({ kind: "review.finding", payload: request.payload }) as unknown as CapsuleEvent;

/**
 * Validate the whole list, then apply it as one transaction: every event is
 * appended, one commit lands, and a failure restores the capsule and the
 * contract bytes so ten findings never land as six.
 */
export const runStateApply = async (
  runtime: StateApplyRuntime,
  request: StateApplyRequest,
): Promise<StateApplyOutcome> => {
  const parsedYaml = runtime.parseYaml(request.text);
  if (request.operations === undefined && !parsedYaml.ok) {
    return failure("change.schema.invalid", "the operations file does not parse");
  }
  const parsed =
    request.operations === undefined
      ? parseStateApplyOperations(parsedYaml.ok ? parsedYaml.value : undefined)
      : ({ ok: true, operations: request.operations } as const);
  if (!parsed.ok) return failure(parsed.code, parsed.detail);
  const events = runtime.readEvents(request.changeRef);
  if (!events.ok) return failure(events.code, events.detail);
  const contract = runtime.readContract(request.changeRef);
  if (!contract.ok) return failure(contract.code, contract.detail);
  const priorBytes = runtime.contractBytes(request.changeRef);
  const stored = priorBytes === undefined ? undefined : runtime.parseYaml(priorBytes);
  if (stored === undefined || !stored.ok) {
    return failure("change.schema.invalid", "the stored contract does not parse");
  }

  // 1) Validate and build every operation before anything is written. The
  //    finding identifiers come from the next free number in operation order.
  type Append = { readonly index: number; readonly request: StateApplyAppendRequest };
  type MessageEntry = {
    readonly index: number;
    readonly id: string;
    readonly command: string;
    readonly role: string;
  };
  const appends: Append[] = [];
  const messageEntries: MessageEntry[] = [];
  const contractOps: {
    readonly index: number;
    readonly command: string;
    readonly request: ContractWriteRequest;
  }[] = [];
  let rolling: readonly CapsuleEvent[] = events.events;
  for (const [index, operation] of parsed.operations.entries()) {
    if (operation.command === "review finding add") {
      const input = findingInputOf(operation, request.changeRef);
      if (!input.ok) return failure(input.code, input.detail, `operations[${String(index)}]`);
      const built = buildFindingRaise(input.input, rolling);
      if (!built.ok) return failure(built.code, built.detail, `operations[${String(index)}]`);
      const id = String(built.request.payload.id ?? "");
      appends.push({
        index,
        request: {
          changeRef: request.changeRef,
          kind: built.request.kind,
          writer: "review",
          eventKey: built.request.eventKey,
          payload: built.request.payload,
        },
      });
      messageEntries.push({ index, id, command: operation.command, role: operation.role });
      rolling = [...rolling, syntheticFindingEvent(built.request)];
      continue;
    }
    const mapped = contractRequestOf(
      operation,
      request.changeRef,
      index,
      stored.value,
      runtime.generatedBy,
    );
    if (!mapped.ok) return failure(mapped.code, mapped.detail, `operations[${String(index)}]`);
    contractOps.push({ index, command: operation.command, request: mapped.request });
  }

  // 2) Apply the contract operations through the delivered write (recording
  //    mode). A refusal restores the contract bytes; nothing has been appended.
  let contractFile: string | undefined;
  let contractRevision: number | undefined;
  const allocations: { readonly prefix: string; readonly id: string }[] = [];
  for (const operation of contractOps) {
    const applied = await runtime.applyContract(operation.request);
    if (!applied.ok) {
      runtime.restoreContract(request.changeRef, priorBytes);
      return failure(applied.code, applied.detail, `operations[${String(operation.index)}]`);
    }
    contractFile = applied.file;
    contractRevision = applied.document.revision;
    allocations.push(...applied.allocations);
    const allocated = applied.allocations[0];
    messageEntries.push({
      index: operation.index,
      id: allocated?.id ?? operation.request.itemId ?? "contract",
      command: operation.command,
      role: operation.request.role,
    });
    if (applied.event !== undefined) {
      appends.push({
        index: operation.index,
        request: {
          changeRef: request.changeRef,
          kind: applied.event.kind,
          writer: "contract",
          eventKey: applied.event.eventKey,
          payload: applied.event.payload,
        },
      });
    }
  }

  appends.sort((left, right) => left.index - right.index);
  messageEntries.sort((left, right) => left.index - right.index);

  // 3) Append every event and commit once.
  const snapshot = runtime.snapshot(events.folder);
  for (const append of appends) {
    const appended = runtime.append(append.request);
    if (!appended.ok) {
      runtime.restore(snapshot);
      runtime.restoreContract(request.changeRef, priorBytes);
      return failure(appended.code, appended.detail, `operations[${String(append.index)}]`);
    }
  }
  const messageKind =
    request.messageKind ??
    (parsed.operations.every((operation) => operation.command === "review finding add")
      ? "review.findings.raised"
      : "contract.written");
  const resultingRevision = contractRevision ?? contract.document.revision;
  const storedChangeType =
    contract.document.changeType !== undefined &&
    (COMMIT_TYPES as readonly string[]).includes(contract.document.changeType)
      ? contract.document.changeType
      : "feat";
  const messageContext = buildMessageContext({
    change: {
      ref: request.changeRef,
      title: contract.document.title,
      changeType: storedChangeType,
      ...(resultingRevision === undefined ? {} : { revision: resultingRevision }),
    },
    operation: {
      kind: messageKind,
      actor: parsed.operations[0]?.role ?? "pm",
      domain: messageKind === "review.findings.raised" ? "review" : "contract",
      command: `state apply ${request.changeRef}`,
      at: runtime.nowIso?.() ?? "",
    },
    payload:
      messageKind === "review.findings.raised"
        ? reviewFindingsRaisedPayload({
            reader: findingReader(parsed.operations),
            round: findingRound(parsed.operations),
            findings: messageEntries
              .filter((entry) => entry.command === "review finding add")
              .map((entry) => {
                const fields = parsed.operations[entry.index]?.fields ?? {};
                return {
                  id: entry.id,
                  category: String(fields.category ?? "code"),
                  materiality: String(fields.materiality ?? "useful"),
                  summary: String(fields.summary ?? entry.id),
                  ...(typeof fields.path === "string" ? { path: fields.path } : {}),
                  ...(typeof fields.line === "number" ? { line: fields.line } : {}),
                };
              }),
          })
        : contractWrittenPayload({
            verb: "add",
            sections: [
              ...new Set(
                parsed.operations
                  .map((operation) => operation.fields.section)
                  .filter((section): section is string => typeof section === "string"),
              ),
            ],
            storedIds: messageEntries.map((entry) => entry.id),
            allocations: allocations.map((allocation) => allocation.id),
            revision: resultingRevision ?? 0,
          }),
    references: {
      changeRef: request.changeRef,
      ...(messageKind === "review.findings.raised"
        ? { findings: messageEntries.map((entry) => entry.id) }
        : {}),
    },
    meta:
      runtime.messageMeta?.() ?? messageMetaOf({ toolName: "", toolVersion: "0.0.0" }),
  });
  const rendered = composeMessage({ context: messageContext });
  if (!rendered.ok) {
    runtime.restore(snapshot);
    runtime.restoreContract(request.changeRef, priorBytes);
    return failure(rendered.code, rendered.summary);
  }
  const files = [...(contractFile === undefined ? [] : [contractFile]), events.file].filter(
    (entry, index, list) => list.indexOf(entry) === index,
  );
  const committed = await runtime.commit({
    files,
    subject: rendered.subject,
    body: renderedCommitBody(rendered),
  });
  if (!committed.ok) {
    runtime.restore(snapshot);
    runtime.restoreContract(request.changeRef, priorBytes);
    return failure(committed.code, committed.detail);
  }
  return {
    ok: true,
    report: {
      changeRef: request.changeRef,
      operations: parsed.operations.length,
      events: appends.length,
      commitSha: committed.sha,
      ...(contractRevision === undefined ? {} : { contractRevision }),
      allocations,
    },
  };
};
