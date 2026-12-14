/**
 * The `decisions` family (GH-434 F-3; AC-F3-1, AC-F3-2).
 *
 * `decisions add` appends one decision to the change-folder open-items store
 * through the typed write transaction; `decisions close` removes it, and the
 * commit is the record. No next-actions list is ever produced (NG-3, DEC-15).
 */
import {
  addOpenItem,
  buildMessageContext,
  decisionRecordedPayload,
  deriveChangeIdempotencyKey,
  highestRef,
  messageMetaOf,
  removeOpenItem,
} from "@delivery-os/core";
import {
  type ChangeOpenItemsDocument,
  FALLBACK_INVOCATION_CODE,
} from "@delivery-os/core/contracts";
import type { ChangeArmRuntime } from "./blockers.js";
import type { CommandDefinition } from "../index.js";

/** Everything the decisions handler reads or writes; all I/O is injected. */
export type DecisionsCommandRuntime = {
  readonly change: ChangeArmRuntime;
};

const CHANGE_REF = /^[A-Z][A-Z0-9]*-[0-9]+$/u;

const isChangeRef = (value: string | undefined): value is string =>
  value !== undefined && CHANGE_REF.test(value);

const invocationFailure = (summary: string) => ({
  error: { kind: "fallback", code: FALLBACK_INVOCATION_CODE, summary },
});

const changeFailure = (code: string, summary: string) => ({
  error: { kind: "change", code, summary },
});

const stringFlag = (
  flags: Readonly<Record<string, string | true>>,
  name: string,
): string | undefined => {
  const value = flags[name];
  return typeof value === "string" ? value : undefined;
};

const addHandler = async (
  runtime: DecisionsCommandRuntime,
  flags: Readonly<Record<string, string | true>>,
  positionals: readonly string[],
): Promise<Record<string, unknown>> => {
  const ref = positionals[1];
  const text = positionals[2];
  const owner = stringFlag(flags, "--owner");
  const due = stringFlag(flags, "--due");
  if (!isChangeRef(ref) || text === undefined || owner === undefined || due === undefined) {
    return invocationFailure(
      'decisions add requires: add <ref> "<text>" --owner <owner> --due <PH-id> [--cites a,b]',
    );
  }
  const cites = stringFlag(flags, "--cites")
    ?.split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
  const read = runtime.change.read(ref);
  if (!read.ok) return changeFailure(read.code, read.detail);
  const itemRef = highestRef(read.document) + 1;
  const key = deriveChangeIdempotencyKey([
    "decisions",
    "add",
    ref,
    text,
    owner,
    due,
    (cites ?? []).join(","),
  ]);
  const outcome = await runtime.change.apply({
    changeRef: ref,
    role: "pm",
    idempotencyKey: key,
    generatedBy: "decisions add@0.1.0",
    mutate: (current: ChangeOpenItemsDocument) => ({
      ...addOpenItem(current, "decisions", {
        ref: itemRef,
        text,
        owner,
        due,
        raisedAt: runtime.change.clockIso(),
        ...(cites === undefined ? {} : { cites }),
      }),
      receipt: { key, outcome: "applied" },
    }),
    message: buildMessageContext({
      change: { ref, title: ref, changeType: "feat" },
      operation: {
        kind: "decision.recorded",
        actor: "pm",
        domain: "change",
        command: `decisions add ${ref}`,
        at: runtime.change.clockIso(),
      },
      payload: decisionRecordedPayload({ id: String(itemRef), decision: text }),
      references: { changeRef: ref },
      meta:
        runtime.change.messageMeta?.() ??
        messageMetaOf({ toolName: "", toolVersion: "0.0.0" }),
    }),
  });
  if (!outcome.ok) return changeFailure(outcome.code, outcome.detail);
  return {
    arm: "change",
    ref,
    decision: itemRef,
    revision: outcome.report.revisionAfter,
    generation: outcome.report.generationAfter,
  };
};

const closeHandler = async (
  runtime: DecisionsCommandRuntime,
  positionals: readonly string[],
): Promise<Record<string, unknown>> => {
  const ref = positionals[1];
  const rawRef = positionals[2];
  const itemRef = rawRef !== undefined && /^[0-9]+$/u.test(rawRef) ? Number(rawRef) : NaN;
  if (!isChangeRef(ref) || !Number.isInteger(itemRef) || itemRef <= 0) {
    return invocationFailure("decisions close requires: close <ref> <item-ref>");
  }
  const read = runtime.change.read(ref);
  if (!read.ok) return changeFailure(read.code, read.detail);
  if (!read.document.decisions.some((item) => item.ref === itemRef)) {
    return changeFailure("change.decision.unknown", `decision ${String(itemRef)} is not open`);
  }
  const key = deriveChangeIdempotencyKey(["decisions", "close", ref, itemRef]);
  const outcome = await runtime.change.apply({
    changeRef: ref,
    role: "pm",
    idempotencyKey: key,
    generatedBy: "decisions close@0.1.0",
    mutate: (current: ChangeOpenItemsDocument) => ({
      ...removeOpenItem(current, "decisions", itemRef),
      receipt: { key, outcome: "applied" },
    }),
    message: buildMessageContext({
      change: { ref, title: ref, changeType: "feat" },
      operation: {
        kind: "decision.recorded",
        actor: "pm",
        domain: "change",
        command: `decisions close ${ref}`,
        at: runtime.change.clockIso(),
      },
      payload: decisionRecordedPayload({ id: String(itemRef), decision: `close decision ${String(itemRef)}` }),
      references: { changeRef: ref },
      meta:
        runtime.change.messageMeta?.() ??
        messageMetaOf({ toolName: "", toolVersion: "0.0.0" }),
    }),
  });
  if (!outcome.ok) return changeFailure(outcome.code, outcome.detail);
  return {
    arm: "change",
    ref,
    closed: itemRef,
    revision: outcome.report.revisionAfter,
    generation: outcome.report.generationAfter,
  };
};

/** Build the `decisions` command definition over the injected runtime. */
export const createDecisionsCommandDefinition = (
  runtime: DecisionsCommandRuntime,
): CommandDefinition => ({
  flags: [],
  requiresValue: ["--owner", "--due", "--cites"],
  positionals: { max: 3 },
  humanSuccess: true,
  humanText: (data) =>
    typeof data === "object" && data !== null && "arm" in data
      ? `decisions (change arm) ${String((data as { ref?: unknown }).ref ?? "")}`
      : undefined,
  handler: ({ flags, positionals }) => {
    if (positionals[0] === "add") return addHandler(runtime, flags, positionals);
    if (positionals[0] === "close") return closeHandler(runtime, positionals);
    return invocationFailure("decisions requires one of: add, close");
  },
});
