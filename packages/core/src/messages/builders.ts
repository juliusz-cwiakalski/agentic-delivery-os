/**
 * The producer-facing context builders (GH-521 PH-05; AC-01, AC-08, AC-09).
 *
 * Every producer assembles its `delivery.message.context.v1` object here, at
 * the command boundary, from facts it already holds. The builders are pure:
 * the clock reading, the tool identity and the change facts are supplied by
 * the caller, so the same facts always build the same context.
 */
import {
  type BlockersAnsweredPayload,
  type BlockersPublishedPayload,
  type CommitPhasePayload,
  type CommitStandalonePayload,
  type ContractClassifiedPayload,
  type ContractWrittenPayload,
  type DecisionRecordedPayload,
  type MessageAreas,
  type MessageChange,
  type MessageContext,
  type MessageEvidence,
  type MessageFinding,
  type MessageMeta,
  type MessageOperation,
  type MessageOperationPayload,
  type MessageReferences,
  type ReviewFindingsRaisedPayload,
  type ReviewFindingsTransitionedPayload,
  type ReviewRoundAllowedPayload,
  type ReviewVerdictPayload,
  type StateRepairPayload,
  type StepDoneMessagePayload,
  type WorkflowTransitionPayload,
} from "#contracts";
import { createMessageContext } from "./context.js";

/** The tool identity a context carries; `generatedBy` is derived from the name and version. */
export const messageMetaOf = (input: {
  readonly toolName: string;
  readonly toolVersion: string;
  readonly templateVersion?: string;
  readonly coAuthors?: readonly string[];
}): MessageMeta => {
  const templateVersion = input.templateVersion ?? "1";
  return {
    tool: { name: input.toolName, version: input.toolVersion },
    templateVersion,
    generatedBy: `${input.toolName}/${input.toolVersion}+templates/${templateVersion}`,
    ...(input.coAuthors === undefined ? {} : { coAuthors: input.coAuthors }),
  };
};

/** Every fact one builder needs; the change ref is carried once in `change`. */
export type MessageContextInput = {
  readonly change: MessageChange;
  readonly operation: MessageOperation;
  readonly payload: MessageOperationPayload;
  readonly meta: MessageMeta;
  readonly references?: Omit<MessageReferences, "changeRef"> & { readonly changeRef?: string };
  readonly areas?: MessageAreas;
  readonly evidence?: MessageEvidence;
};

/** Build one context; the schema and the change ref are supplied from the change block. */
export const buildMessageContext = (input: MessageContextInput): MessageContext =>
  createMessageContext({
    change: input.change,
    operation: input.operation,
    payload: input.payload,
    references: { changeRef: input.references?.changeRef ?? input.change.ref, ...input.references },
    meta: input.meta,
    ...(input.areas === undefined ? {} : { areas: input.areas }),
    ...(input.evidence === undefined ? {} : { evidence: input.evidence }),
  });

/** One step's `step.done` payload. The action's one trailing period is dropped:
 * the header grammar refuses a subject ending in a period, and the action is the
 * subject's first summary source. */
export const stepDonePayload = (input: {
  readonly step: string;
  readonly phase: string;
  readonly role: string;
  readonly action: string;
  readonly phaseTitle?: string;
  readonly phaseGoal?: string;
  readonly verify: StepDoneMessagePayload["verify"];
  readonly handover?: StepDoneMessagePayload["handover"];
}): StepDoneMessagePayload => ({
  step: input.step,
  phase: input.phase,
  role: input.role,
  action: input.action.replace(/[.]\s*$/u, ""),
  ...(input.phaseTitle === undefined ? {} : { phaseTitle: input.phaseTitle }),
  ...(input.phaseGoal === undefined ? {} : { phaseGoal: input.phaseGoal }),
  verify: input.verify,
  ...(input.handover === undefined ? {} : { handover: input.handover }),
});

/** One workflow completion or reopen payload. */
export const workflowTransitionPayload = (input: {
  readonly state: string;
  readonly operation: WorkflowTransitionPayload["operation"];
  readonly guards?: WorkflowTransitionPayload["guards"];
  readonly reason?: string;
  readonly finding?: string;
}): WorkflowTransitionPayload => ({
  state: input.state,
  operation: input.operation,
  ...(input.guards === undefined ? {} : { guards: input.guards }),
  ...(input.reason === undefined ? {} : { reason: input.reason }),
  ...(input.finding === undefined ? {} : { finding: input.finding }),
});

/** One contract write payload. */
export const contractWrittenPayload = (input: {
  readonly verb: ContractWrittenPayload["verb"];
  readonly sections?: readonly string[];
  readonly storedIds?: readonly string[];
  readonly allocations?: readonly string[];
  readonly reason?: string;
  readonly revision: number;
}): ContractWrittenPayload => ({
  verb: input.verb,
  sections: input.sections ?? [],
  storedIds: input.storedIds ?? [],
  allocations: input.allocations ?? [],
  ...(input.reason === undefined ? {} : { reason: input.reason }),
  revision: input.revision,
});

/** One contract classification payload. */
export const contractClassifiedPayload = (input: {
  readonly flagsActive: readonly string[];
  readonly flagsProposed?: readonly string[];
  readonly roles?: readonly string[];
}): ContractClassifiedPayload => ({
  flagsActive: input.flagsActive,
  flagsProposed: input.flagsProposed ?? [],
  roles: input.roles ?? [],
});

/** One raised-findings payload; the identifiers are the ones the round recorded. */
export const reviewFindingsRaisedPayload = (input: {
  readonly reader: string;
  readonly round: number;
  readonly findings: readonly MessageFinding[];
}): ReviewFindingsRaisedPayload => ({
  reader: input.reader,
  round: input.round,
  findings: input.findings,
});

/** One finding transition payload. */
export const reviewFindingsTransitionedPayload = (input: {
  readonly verb: string;
  readonly by: string;
  readonly findings: readonly { readonly id: string; readonly note?: string }[];
  readonly reason?: string;
  readonly expires?: string;
}): ReviewFindingsTransitionedPayload => ({
  verb: input.verb,
  by: input.by,
  findings: input.findings,
  ...(input.reason === undefined ? {} : { reason: input.reason }),
  ...(input.expires === undefined ? {} : { expires: input.expires }),
});

/** One review verdict payload. */
export const reviewVerdictPayload = (input: {
  readonly reader: string;
  readonly round: number;
  readonly verdict: string;
  readonly counts: ReviewVerdictPayload["counts"];
  readonly summary?: string;
}): ReviewVerdictPayload => ({
  reader: input.reader,
  round: input.round,
  verdict: input.verdict,
  counts: input.counts,
  ...(input.summary === undefined ? {} : { summary: input.summary }),
});

/** One allowed-round payload. */
export const reviewRoundAllowedPayload = (input: {
  readonly reader: string;
  readonly round: number;
  readonly reason: string;
}): ReviewRoundAllowedPayload => input;

/** One blockers payload. */
export const blockersPublishedPayload = (input: {
  readonly items: BlockersPublishedPayload["items"];
}): BlockersPublishedPayload => ({ items: input.items });

/** The line width the renderer enforces; the answer's first line is narrower. */
const ANSWER_LINE_MAX = 72;
const ANSWER_PREFIX = "Answer: ";

/** Wrap one normalized answer at `width`, hard-splitting a word that overruns it. */
const wrapAnswer = (answer: string, width: number): readonly string[] => {
  const lines: string[] = [];
  let line = "";
  let capacity = width - ANSWER_PREFIX.length;
  const flush = (): void => {
    lines.push(line);
    line = "";
    capacity = width;
  };
  const place = (word: string): void => {
    if (line.length > 0) {
      if (line.length + 1 + word.length <= capacity) {
        line = `${line} ${word}`;
        return;
      }
      flush();
    }
    if (word.length <= capacity) {
      line = word;
      return;
    }
    line = word.slice(0, capacity);
    const rest = word.slice(capacity);
    flush();
    place(rest);
  };
  for (const word of answer.split(" ")) place(word);
  if (line.length > 0 || lines.length === 0) lines.push(line);
  return lines;
};

/** One blockers answer payload: the frame is authored here, inside the message module. */
export const blockersAnsweredPayload = (input: {
  readonly itemRef: string | number;
  readonly answer: string;
  readonly marker?: string;
}): BlockersAnsweredPayload => {
  const itemRef = String(input.itemRef);
  const answer = input.answer.replace(/\s+/gu, " ").trim();
  const lines = wrapAnswer(answer, ANSWER_LINE_MAX);
  const frame = [
    `Question: ${itemRef}`,
    `${ANSWER_PREFIX}${lines[0] ?? ""}`,
    ...lines.slice(1),
    ...(input.marker === undefined ? [] : [input.marker]),
  ].join("\n");
  return { itemRef, answer, frame };
};

/** One state repair payload. */
export const stateRepairPayload = (input: {
  readonly file: string;
  readonly repairedBy: string;
  readonly summary?: string;
}): StateRepairPayload => ({
  file: input.file,
  repairedBy: input.repairedBy,
  summary:
    input.summary ??
    "The open-items file re-emitted its canonical bytes; every parsed value is preserved.",
});

/** One decision payload. */
export const decisionRecordedPayload = (input: {
  readonly id: string;
  readonly decision: string;
  readonly record?: string;
}): DecisionRecordedPayload => ({
  id: input.id,
  decision: input.decision,
  ...(input.record === undefined ? {} : { record: input.record }),
});

/** One standalone commit payload. */
export const commitStandalonePayload = (input: {
  readonly stagedPaths: readonly string[];
  readonly planPhase?: string;
  readonly phaseTitle?: string;
  readonly stepAction?: string;
}): CommitStandalonePayload => ({
  stagedPaths: input.stagedPaths,
  ...(input.planPhase === undefined ? {} : { planPhase: input.planPhase }),
  ...(input.phaseTitle === undefined ? {} : { phaseTitle: input.phaseTitle }),
  ...(input.stepAction === undefined ? {} : { stepAction: input.stepAction }),
});

/** One phase commit payload. */
export const commitPhasePayload = (input: {
  readonly phase: string;
  readonly title: string;
  readonly criteria: readonly string[];
  readonly steps: readonly string[];
  readonly handover: CommitPhasePayload["handover"];
}): CommitPhasePayload => ({
  phase: input.phase,
  title: input.title,
  criteria: input.criteria,
  steps: input.steps,
  handover: input.handover,
});
