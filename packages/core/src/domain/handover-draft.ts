/**
 * The cross-phase handover draft and store (GH-436 F-5; DEC-03, DEC-13;
 * AC-10, AC-11, AC-25).
 *
 * Pure by construction: the draft is a deterministic projection of one phase's
 * events and the phase's declared `nextInputs`; the entry parser, the canonical
 * emission and the bounds are total functions of their inputs. The tool drafts
 * the four fields from the events and the executor confirms them; the event log
 * never carries the prose, and the one committed file `chg-<ref>-handovers.yaml`
 * carries one entry per phase under `change.handover.v1` (DEC-03).
 */
import {
  type CapsuleEvent,
  type ContractDocument,
  HANDOVER_ENTRY_MAX_BYTES,
  HANDOVER_ENTRY_KEYS,
  HANDOVER_EVIDENCE_KINDS,
  HANDOVER_HEADER_KEYS,
  HANDOVER_MAX_BYTES,
  HANDOVER_SCHEMA_ID,
  type HandoverDocument,
  type HandoverEntry,
  type HandoverEvidence,
  type HandoverEvidenceKind,
} from "#contracts";
import { sha256Hex } from "./sha256.js";
import { foldStepState } from "./step-state.js";

/** The phase identifier a handover entry names: `PH-<nn>`. */
const HANDOVER_PHASE = /^PH-[0-9]{2}$/u;

/** Whether a value is a handover phase identifier. */
export const isHandoverPhase = (value: string): boolean => HANDOVER_PHASE.test(value);

/** The tool's event-time grammar: UTC RFC 3339 with millisecond precision (DEC-13). */
const TOOL_EVENT_TIME =
  /^[0-9]{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12][0-9]|3[01])T(?:[01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]\.[0-9]{3}Z$/u;

/** Whether a value is a tool event time in RFC 3339 with milliseconds (AC-25). */
export const isToolEventTime = (value: unknown): boolean =>
  typeof value === "string" && TOOL_EVENT_TIME.test(value);

/** The gate statuses that are not an open risk. */
const PASSING_GATE_STATUSES = new Set(["pass", "passed", "green", "ok", "clean"]);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const text = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;

const utf8Length = (value: string): number => new TextEncoder().encode(value).length;

/** The one reason a phase's `phase.transition` event reopened a step, when it is one. */
const reopenedPhaseOf = (event: CapsuleEvent): string | undefined => {
  if (event.kind !== "phase.transition") return undefined;
  if (!isRecord(event.payload)) return undefined;
  if (event.payload.operation !== "reopen") return undefined;
  const phaseId = text(event.payload.phaseId);
  return phaseId === undefined ? undefined : phaseId;
};

/** The gate failures a `gate.outcome` event records, as one bounded line each. */
const gateFailuresOf = (event: CapsuleEvent): readonly string[] => {
  if (event.kind !== "gate.outcome" || !isRecord(event.payload)) return [];
  const gates = Array.isArray(event.payload.gates) ? event.payload.gates : [];
  const failures: string[] = [];
  for (const gate of gates) {
    if (!isRecord(gate)) continue;
    const status = text(gate.status) ?? text(gate.outcome);
    if (status === undefined || PASSING_GATE_STATUSES.has(status.toLowerCase())) continue;
    const name = text(gate.gate) ?? text(gate.name) ?? text(gate.id) ?? "gate";
    failures.push(`${name}: ${status}`);
  }
  return failures;
};

/** The unique run identities one phase's `step.done` events recorded (AC-25 evidence). */
const phaseRuns = (
  events: readonly CapsuleEvent[],
  steps: readonly string[],
): readonly string[] => {
  const declared = new Set(steps);
  const runs: string[] = [];
  for (const event of events) {
    if (event.kind !== "step.done" || !isRecord(event.payload)) continue;
    const step = text(event.payload.step);
    if (step === undefined || !declared.has(step)) continue;
    if (!runs.includes(event.runId)) runs.push(event.runId);
  }
  return runs;
};

/**
 * Draft the four confirmable fields plus the tool-only evidence from one phase's
 * events (PH-05-S01).
 *
 * `done` names each landed step with the action the contract declares;
 * `deviations` names each step the events reopened; `openRisks` names each gate
 * failure recorded between the phase's first and last `step.done`; `nextInputs`
 * is the phase's declared input list. The entry is a skeleton the executor
 * confirms, not a transcript: no event body, time or token count travels.
 */
export const draftHandover = (input: {
  readonly document: ContractDocument;
  readonly phase: string;
  readonly events: readonly CapsuleEvent[];
}): HandoverEntry | undefined => {
  const phase = input.document.work.phases.find((entry) => entry.id === input.phase);
  if (phase === undefined) return undefined;
  const steps = phase.steps.map((step) => step.id);
  const stepSet = new Set(steps);
  const done = new Set(foldStepState(input.events).done);
  const landed = phase.steps
    .filter((step) => done.has(step.id))
    .map((step) => `${step.id}: ${step.action}`);
  const deviations: string[] = [];
  let firstDone = -1;
  let lastDone = -1;
  for (const [index, event] of input.events.entries()) {
    const reopened = reopenedPhaseOf(event);
    if (reopened !== undefined && stepSet.has(reopened)) {
      deviations.push(`reopened ${reopened}`);
    }
    if (event.kind === "step.done" && isRecord(event.payload)) {
      const step = text(event.payload.step);
      if (step !== undefined && stepSet.has(step)) {
        if (firstDone === -1) firstDone = index;
        lastDone = index;
      }
    }
  }
  const openRisks: string[] = [];
  if (firstDone !== -1) {
    for (const [index, event] of input.events.entries()) {
      if (index < firstDone || index > lastDone) continue;
      for (const failure of gateFailuresOf(event)) {
        if (!openRisks.includes(failure)) openRisks.push(failure);
      }
    }
  }
  const evidence: HandoverEvidence[] = phaseRuns(input.events, steps).map((runId) => {
    const payloads = input.events
      .filter(
        (event) =>
          event.kind === "step.done" &&
          isRecord(event.payload) &&
          event.runId === runId &&
          typeof event.payload.step === "string" &&
          stepSet.has(event.payload.step),
      )
      .map((event) => event.payload);
    return {
      kind: "run" as HandoverEvidenceKind,
      digest: sha256Hex(`${phase.id}\u0000${runId}\u0000${steps.join(",")}`),
      bytes: utf8Length(JSON.stringify(payloads)),
      runId,
      summary: `${String(payloads.length)} step event(s) recorded in ${phase.id}`,
    } satisfies HandoverEvidence;
  });
  return {
    phase: phase.id,
    done: landed,
    deviations,
    openRisks,
    nextInputs: [...phase.handsOver.nextInputs],
    evidence,
  };
};

/** The `evidence` run identities the event log did not record (AC-10, DEC-13). */
export const unrecordedEvidenceRuns = (
  entry: HandoverEntry,
  events: readonly CapsuleEvent[],
): readonly string[] => {
  const recorded = new Set(events.map((event) => event.runId));
  return entry.evidence.filter((item) => !recorded.has(item.runId)).map((item) => item.runId);
};

/** The phase a bundle for `phase` serves: the declared phase before it, if any. */
export const previousPhaseOf = (
  document: ContractDocument,
  phaseId: string,
): string | undefined => {
  const index = document.work.phases.findIndex((entry) => entry.id === phaseId);
  return index <= 0 ? undefined : document.work.phases[index - 1]?.id;
};

/** The stored entry for one phase, when the document carries it. */
export const handoverEntryOf = (
  document: HandoverDocument | undefined,
  phaseId: string,
): HandoverEntry | undefined => document?.handovers.find((entry) => entry.phase === phaseId);

/** The unique, in-order `kind` vocabulary of one evidence reference. */
export const isHandoverEvidenceKind = (value: unknown): value is HandoverEvidenceKind =>
  typeof value === "string" && (HANDOVER_EVIDENCE_KINDS as readonly string[]).includes(value);

/** One parse issue, the field it names and its detail. */
export type HandoverIssue = { readonly field: string; readonly detail: string };

/** One parsed entry or the issues that refuse it. */
export type HandoverEntryParse =
  | { readonly ok: true; readonly entry: HandoverEntry }
  | { readonly ok: false; readonly issues: readonly HandoverIssue[] };

/** One parsed document or the issues that refuse it. */
export type HandoverDocumentParse =
  | { readonly ok: true; readonly document: HandoverDocument }
  | { readonly ok: false; readonly issues: readonly HandoverIssue[] };

const oneLine = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0 && !value.includes("\n");

const stringList = (value: unknown): readonly string[] | undefined => {
  if (!Array.isArray(value) || !value.every(oneLine)) return undefined;
  return value as readonly string[];
};

const evidenceOf = (value: unknown): HandoverEvidence | undefined => {
  if (!isRecord(value)) return undefined;
  const kind = value.kind;
  const digest = text(value.digest);
  const runId = text(value.runId);
  const summary = text(value.summary);
  const bytes = value.bytes;
  if (!isHandoverEvidenceKind(kind)) return undefined;
  if (digest === undefined || digest.length === 0) return undefined;
  if (runId === undefined || runId.length === 0) return undefined;
  if (summary === undefined || summary.length === 0) return undefined;
  if (typeof bytes !== "number" || !Number.isInteger(bytes) || bytes < 0) return undefined;
  return { kind, digest, bytes, runId, summary };
};

/** Parse and validate one handover entry (DEC-03, 03-schemas). */
export const parseHandoverEntryValue = (value: unknown): HandoverEntryParse => {
  if (!isRecord(value))
    return { ok: false, issues: [{ field: "<entry>", detail: "not an object" }] };
  const issues: HandoverIssue[] = [];
  // The entry keys are a closed set: an undeclared key (an agent-typed time, a
  // transcript line) is refused, never carried (DEC-03, AC-25).
  for (const key of Object.keys(value)) {
    if (!(HANDOVER_ENTRY_KEYS as readonly string[]).includes(key)) {
      issues.push({ field: key, detail: "undeclared entry key" });
    }
  }
  const phase = text(value.phase);
  if (phase === undefined || !isHandoverPhase(phase)) {
    issues.push({ field: "phase", detail: "not a PH-<nn> identifier" });
  }
  const done = stringList(value.done);
  if (done === undefined) issues.push({ field: "done", detail: "not a list of one-line items" });
  const deviations = stringList(value.deviations);
  if (deviations === undefined) {
    issues.push({ field: "deviations", detail: "not a list of one-line items" });
  }
  const openRisks = stringList(value.openRisks);
  if (openRisks === undefined) {
    issues.push({ field: "openRisks", detail: "not a list of one-line items" });
  }
  const nextInputs = stringList(value.nextInputs);
  if (nextInputs === undefined) {
    issues.push({ field: "nextInputs", detail: "not a list of one-line items" });
  }
  const rawEvidence = Array.isArray(value.evidence) ? value.evidence : [];
  const evidence: HandoverEvidence[] = [];
  for (const [index, item] of rawEvidence.entries()) {
    const parsed = evidenceOf(item);
    if (parsed === undefined) {
      issues.push({ field: `evidence[${String(index)}]`, detail: "not a declared reference" });
      continue;
    }
    evidence.push(parsed);
  }
  if (issues.length > 0) return { ok: false, issues };
  return {
    ok: true,
    entry: {
      phase: phase as string,
      done: done as readonly string[],
      deviations: deviations as readonly string[],
      openRisks: openRisks as readonly string[],
      nextInputs: nextInputs as readonly string[],
      evidence,
    },
  };
};

/** Parse and validate one stored handover document (DEC-03). */
export const parseHandoverValue = (value: unknown): HandoverDocumentParse => {
  if (!isRecord(value)) {
    return { ok: false, issues: [{ field: "<document>", detail: "not an object" }] };
  }
  const issues: HandoverIssue[] = [];
  for (const key of Object.keys(value)) {
    if (!(HANDOVER_HEADER_KEYS as readonly string[]).includes(key) && key !== "handovers") {
      issues.push({ field: key, detail: "undeclared document key" });
    }
  }
  if (value.schemaVersion !== HANDOVER_SCHEMA_ID) {
    issues.push({ field: "schemaVersion", detail: `not ${HANDOVER_SCHEMA_ID}` });
  }
  const changeRef = text(value.changeRef);
  if (changeRef === undefined || changeRef.length === 0) {
    issues.push({ field: "changeRef", detail: "missing" });
  }
  const revision = value.revision;
  if (typeof revision !== "number" || !Number.isInteger(revision) || revision < 0) {
    issues.push({ field: "revision", detail: "not a non-negative integer" });
  }
  const generatedBy = text(value.generatedBy);
  if (generatedBy === undefined || generatedBy.length === 0) {
    issues.push({ field: "generatedBy", detail: "missing" });
  }
  const rawHandovers = Array.isArray(value.handovers) ? value.handovers : [];
  if (!Array.isArray(value.handovers)) {
    issues.push({ field: "handovers", detail: "not a list" });
  }
  const handovers: HandoverEntry[] = [];
  const seen = new Set<string>();
  for (const [index, item] of rawHandovers.entries()) {
    const parsed = parseHandoverEntryValue(item);
    if (!parsed.ok) {
      for (const issue of parsed.issues) {
        issues.push({ field: `handovers[${String(index)}].${issue.field}`, detail: issue.detail });
      }
      continue;
    }
    if (seen.has(parsed.entry.phase)) {
      issues.push({
        field: `handovers[${String(index)}].phase`,
        detail: `duplicate entry for ${parsed.entry.phase}`,
      });
      continue;
    }
    seen.add(parsed.entry.phase);
    handovers.push(parsed.entry);
  }
  if (issues.length > 0) return { ok: false, issues };
  return {
    ok: true,
    document: {
      schemaVersion: HANDOVER_SCHEMA_ID,
      changeRef: changeRef as string,
      revision: revision as number,
      generatedBy: generatedBy as string,
      handovers,
    },
  };
};

const quote = (value: string): string => JSON.stringify(value);

const emitList = (
  lines: string[],
  name: string,
  values: readonly string[],
  indent: string,
): void => {
  if (values.length === 0) {
    lines.push(`${indent}${name}: []`);
    return;
  }
  lines.push(`${indent}${name}:`);
  for (const value of values) lines.push(`${indent}  - ${quote(value)}`);
};

const emitEntry = (lines: string[], entry: HandoverEntry): void => {
  lines.push(`  - phase: ${quote(entry.phase)}`);
  emitList(lines, "done", entry.done, "    ");
  emitList(lines, "deviations", entry.deviations, "    ");
  emitList(lines, "openRisks", entry.openRisks, "    ");
  emitList(lines, "nextInputs", entry.nextInputs, "    ");
  if (entry.evidence.length === 0) {
    lines.push("    evidence: []");
    return;
  }
  lines.push("    evidence:");
  for (const evidence of entry.evidence) {
    lines.push(`      - kind: ${quote(evidence.kind)}`);
    lines.push(`        digest: ${quote(evidence.digest)}`);
    lines.push(`        bytes: ${String(evidence.bytes)}`);
    lines.push(`        runId: ${quote(evidence.runId)}`);
    lines.push(`        summary: ${quote(evidence.summary)}`);
  }
};

/** The canonical emission of one handover entry, at its persisted indent (DEC-03). */
export const emitHandoverEntry = (entry: HandoverEntry): string => {
  const lines: string[] = [];
  emitEntry(lines, entry);
  return `${lines.join("\n")}\n`;
};

/** The canonical emission of the stored handover document (DEC-03). */
export const emitHandoverDocument = (document: HandoverDocument): string => {
  const lines: string[] = [
    `schemaVersion: ${quote(document.schemaVersion)}`,
    `changeRef: ${quote(document.changeRef)}`,
    `revision: ${String(document.revision)}`,
    `generatedBy: ${quote(document.generatedBy)}`,
  ];
  if (document.handovers.length === 0) {
    lines.push("handovers: []");
  } else {
    lines.push("handovers:");
    for (const entry of document.handovers) emitEntry(lines, entry);
  }
  return `${lines.join("\n")}\n`;
};

/** The UTF-8 bytes one persisted entry occupies (the 1 KB bound, DEC-03). */
export const handoverEntryBytes = (entry: HandoverEntry): number =>
  utf8Length(emitHandoverEntry(entry));

/** The UTF-8 bytes the whole persisted document occupies (the 64 KiB bound). */
export const handoverDocumentBytes = (document: HandoverDocument): number =>
  utf8Length(emitHandoverDocument(document));

/** Whether an entry is over its 1 KB bound. */
export const handoverEntryOverBound = (entry: HandoverEntry): boolean =>
  handoverEntryBytes(entry) > HANDOVER_ENTRY_MAX_BYTES;

/** Whether the document is over its whole-file bound. */
export const handoverDocumentOverBound = (document: HandoverDocument): boolean =>
  handoverDocumentBytes(document) > HANDOVER_MAX_BYTES;

/** The verified-empty handover document for one change. */
export const emptyHandoverDocument = (
  changeRef: string,
  generatedBy: string,
): HandoverDocument => ({
  schemaVersion: HANDOVER_SCHEMA_ID,
  changeRef,
  revision: 0,
  generatedBy,
  handovers: [],
});

/**
 * The next document carrying the confirmed entry: the phase's entry is replaced
 * and every other entry stays, so a re-landed phase never duplicates its entry.
 */
export const withHandoverEntry = (
  document: HandoverDocument,
  entry: HandoverEntry,
): HandoverDocument => {
  const index = document.handovers.findIndex((item) => item.phase === entry.phase);
  const handovers =
    index === -1
      ? [...document.handovers, entry]
      : document.handovers.map((item, position) => (position === index ? entry : item));
  return { ...document, revision: document.revision + 1, handovers };
};
