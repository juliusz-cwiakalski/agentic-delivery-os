/**
 * The pure bounded held-landing evaluator pass (GH-568 AC-01, AC-02, API-01,
 * API-02, API-03, API-07, API-10).
 *
 * No I/O, clock, randomness or environment access lives here: every store,
 * provider, workflow-state and clock fact is injected. One pass selects the
 * evaluated head from the open request, applies the same-head observation
 * cache, derives the bounded CI evidence bundle in the declared fixed order
 * (at most 4 base, 3 peer and 9 workflow-run/attempt/job requests of the
 * 16-request pass budget), classifies it through the shared pure classifier,
 * and appends at most one held-landing record (first red, unchanged red
 * appends nothing, new head starts an episode, green clears once, unavailable
 * or truncated evidence appends nothing and never clears).
 */
import {
  BLOCKER_MAX_QUESTION_CHARS,
  BLOCKER_QUESTION_PAYLOAD_SCHEMA,
  CI_EVIDENCE_PEER_PR_LIMIT,
  HELD_EVIDENCE_REFRESH_MS,
  MERGE_EVIDENCE_MAX_REQUESTS,
  MERGE_EVIDENCE_WORKFLOW_REQUEST_BUDGET,
  MERGE_HELD_LANDING_SCHEMA,
  MERGE_MAX_EVIDENCE_NAMES,
  MERGE_MAX_EVIDENCE_NAME_CHARS,
  VERIFY_GATES_CI_RUN_LIMIT,
  type BlockerQuestionRecord,
  type CiFailureClass,
  type MergeHeldLandingRecord,
  type MergeHeldLandingWake,
  type MergeWorkflowRunEvidence,
} from "#contracts";
import { branchConvention } from "../domain/closeout.js";
import {
  classifyCiFailure,
  heldLandingAgeMs,
  heldLandingWakeQuestionId,
  isHeldBudgetDue,
  isHeldEvidenceFresh,
  type CiFailureEvidenceBundle,
} from "../domain/merge-held-landing.js";

/** The minimal check-run page shape the evaluator consumes. */
export type HeldLandingCheckRunPage = {
  readonly items: readonly {
    readonly pipelineName?: string;
    readonly jobs: readonly {
      readonly jobName: string;
      readonly jobState: string;
    }[];
  }[];
  readonly pageItemCount: number;
};

/** The minimal open-request view the evaluator consumes. */
export type HeldLandingOpenRequest = {
  readonly entityId?: string;
  readonly sourceRef?: string;
  readonly sourceHeadSha?: string;
};

export type HeldLandingOpenRequestsRead =
  | { readonly ok: true; readonly items: readonly HeldLandingOpenRequest[] }
  | { readonly ok: false; readonly code?: string };

export type HeldLandingCheckRunsRead =
  | { readonly ok: true; readonly value: HeldLandingCheckRunPage }
  | { readonly ok: false; readonly code?: string };

export type HeldLandingWorkflowEvidenceRead =
  | { readonly ok: true; readonly value: MergeWorkflowRunEvidence }
  | { readonly ok: false; readonly code?: string };

export type HeldLandingRecordsRead =
  | { readonly ok: true; readonly records: readonly MergeHeldLandingRecord[] }
  | { readonly ok: false; readonly code?: string };

export type HeldLandingAppendResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly code?: string };

/** Every fact and write seam the pure pass consumes; all I/O is injected. */
export type HeldLandingEvaluationPorts = {
  readonly readWorkflowState: () => string | Promise<string>;
  readonly readOpenRequests: () =>
    | HeldLandingOpenRequestsRead
    | Promise<HeldLandingOpenRequestsRead>;
  readonly readHeldRecords: () =>
    | HeldLandingRecordsRead
    | Promise<HeldLandingRecordsRead>;
  readonly appendHeldRecord: (
    record: MergeHeldLandingRecord,
  ) => HeldLandingAppendResult | Promise<HeldLandingAppendResult>;
  /** Append the deterministic owner wake question once; an existing id is success. */
  readonly appendWakeQuestion?: (
    question: BlockerQuestionRecord,
  ) => HeldLandingAppendResult | Promise<HeldLandingAppendResult>;
  readonly readCheckRuns: (
    sha: string,
  ) => HeldLandingCheckRunsRead | Promise<HeldLandingCheckRunsRead>;
  readonly readIntegrationHead: () => string | undefined | Promise<string | undefined>;
  readonly readWorkflowRunEvidence: (
    sha: string,
    options: { readonly failingChecks: readonly string[] },
  ) => HeldLandingWorkflowEvidenceRead | Promise<HeldLandingWorkflowEvidenceRead>;
};

export type HeldLandingEvaluationInput = {
  readonly changeRef: string;
  readonly nowMs: number;
  readonly nowIso: string;
  readonly budgetSeconds: number;
  /** At the PR tail: the pushed dispatch.lane-push head, confirmed equal to sourceHeadSha. */
  readonly pushedHead?: string;
  /** Merge path trigger: a recorded ci-green failure at the request head was observed. */
  readonly recordedCiGreenFailure?: boolean;
};

export type HeldLandingEvaluationOutcome =
  | "not-eligible"
  | "ineligible-head"
  | "cache-fresh"
  | "unavailable"
  | "not-terminal"
  | "unchanged"
  | "held"
  | "cleared";

/** The bounded pass answer: one outcome plus the observed episode facts. */
export type HeldLandingEvaluationResult = {
  readonly outcome: HeldLandingEvaluationOutcome;
  readonly record?: MergeHeldLandingRecord;
  readonly heldSince?: string;
  readonly ageMs?: number;
  readonly failureClass?: CiFailureClass;
  readonly evidenceRead?: boolean;
};

const FULL_HEX = /^[0-9a-f]{40}$/iu;

const isFullHex = (value: string | undefined): value is string =>
  typeof value === "string" && FULL_HEX.test(value);

const boundNames = (values: readonly string[]): readonly string[] => {
  const seen = new Set<string>();
  const bounded: string[] = [];
  for (const raw of values) {
    const name = raw.trim();
    if (name.length === 0) continue;
    const clamped =
      name.length > MERGE_MAX_EVIDENCE_NAME_CHARS
        ? name.slice(0, MERGE_MAX_EVIDENCE_NAME_CHARS)
        : name;
    if (seen.has(clamped)) continue;
    seen.add(clamped);
    if (bounded.length < MERGE_MAX_EVIDENCE_NAMES) bounded.push(clamped);
  }
  return bounded;
};

/** Failing check names from one normalized check-run page (bounded). */
export const failingChecksOfPage = (page: HeldLandingCheckRunPage): readonly string[] => {
  const names: string[] = [];
  for (const run of page.items) {
    for (const job of run.jobs) {
      if (job.jobState !== "failed") continue;
      const name = job.jobName.trim().length > 0 ? job.jobName : (run.pipelineName ?? "");
      if (name.trim().length > 0) names.push(name);
    }
  }
  return boundNames(names);
};

/** True when the page holds at least one completed green job and no failure/pending. */
export const isGreenCheckRunPage = (page: HeldLandingCheckRunPage): boolean => {
  let sawJob = false;
  for (const run of page.items) {
    for (const job of run.jobs) {
      sawJob = true;
      if (job.jobState !== "succeeded" && job.jobState !== "skipped") return false;
    }
  }
  return sawJob;
};

const ownRequestOf = (
  changeRef: string,
  items: readonly HeldLandingOpenRequest[],
): HeldLandingOpenRequest | undefined => {
  const pattern = branchConvention(changeRef);
  return items.find(
    (item) => typeof item.sourceRef === "string" && pattern.test(item.sourceRef),
  );
};

const peerHeadsOf = (
  items: readonly HeldLandingOpenRequest[],
  own: HeldLandingOpenRequest | undefined,
  head: string,
): readonly string[] => {
  const heads: string[] = [];
  for (const item of items) {
    if (own !== undefined && item.entityId !== undefined && item.entityId === own.entityId) {
      continue;
    }
    const sha = item.sourceHeadSha;
    if (!isFullHex(sha)) continue;
    if (sha === head) continue;
    if (!heads.includes(sha)) heads.push(sha);
  }
  return heads;
};

const latestForHead = (
  records: readonly MergeHeldLandingRecord[],
  head: string,
): MergeHeldLandingRecord | undefined => {
  let found: MergeHeldLandingRecord | undefined;
  for (const record of records) {
    if (record.headSha === head) found = record;
  }
  return found;
};

/** The derived bounded evidence bundle and observed classification facts. */
export type HeldLandingEvidenceDerivation = {
  readonly failingChecks: readonly string[];
  readonly bundle: CiFailureEvidenceBundle;
  readonly requestsUsed: number;
  readonly observedRed: boolean;
  readonly observedGreen: boolean;
};

const deriveBeforeHead = async (
  input: { readonly recordedCiGreenFailure?: boolean },
  ports: HeldLandingEvaluationPorts,
  head: string,
  items: readonly HeldLandingOpenRequest[],
  own: HeldLandingOpenRequest | undefined,
): Promise<
  | { readonly ok: true; readonly value: HeldLandingEvidenceDerivation }
  | { readonly ok: false }
> => {
  const headPage = await ports.readCheckRuns(head);
  if (!headPage.ok) return { ok: false };
  if (headPage.value.pageItemCount >= VERIFY_GATES_CI_RUN_LIMIT) return { ok: false };
  const headFailing = failingChecksOfPage(headPage.value);
  const integrationHead = await ports.readIntegrationHead();
  if (!isFullHex(integrationHead)) return { ok: false };
  let baseRequests = 0;
  let baseFailing: readonly string[] = [];
  if (integrationHead !== head) {
    const basePage = await ports.readCheckRuns(integrationHead);
    if (!basePage.ok) return { ok: false };
    if (basePage.value.pageItemCount >= VERIFY_GATES_CI_RUN_LIMIT) return { ok: false };
    baseRequests = 1;
    baseFailing = failingChecksOfPage(basePage.value);
  }
  const peerHeads = peerHeadsOf(items, own, head).slice(0, CI_EVIDENCE_PEER_PR_LIMIT);
  const peerFailing: string[] = [];
  let peerRequests = 0;
  for (const peer of peerHeads) {
    const page = await ports.readCheckRuns(peer);
    if (!page.ok) return { ok: false };
    if (page.value.pageItemCount >= VERIFY_GATES_CI_RUN_LIMIT) return { ok: false };
    peerRequests += 1;
    peerFailing.push(...failingChecksOfPage(page.value));
  }
  const workflow = await ports.readWorkflowRunEvidence(head, {
    failingChecks: headFailing,
  });
  if (!workflow.ok) return { ok: false };
  const evidence = workflow.value;
  if (evidence.truncated) return { ok: false };
  if (evidence.requestsUsed > MERGE_EVIDENCE_WORKFLOW_REQUEST_BUDGET) return { ok: false };
  const totalRequests = 1 + 1 + baseRequests + peerRequests + evidence.requestsUsed;
  if (totalRequests > MERGE_EVIDENCE_MAX_REQUESTS) return { ok: false };
  const workflowStartNames = evidence.startupFailureWorkflows.map(
    (name) => `workflow-start:${name}`,
  );
  const failingChecks = boundNames([...headFailing, ...workflowStartNames]);
  const workflowStartFailed =
    evidence.workflowStartFailed || evidence.startupFailureWorkflows.length > 0;
  const observedRed = failingChecks.length > 0 || workflowStartFailed;
  const observedGreen = !observedRed && isGreenCheckRunPage(headPage.value);
  const bundle: CiFailureEvidenceBundle = {
    failingChecks,
    sameFailuresOnIntegrationBranch: boundNames(baseFailing),
    sameFailuresOnOtherOpenPrs: boundNames(peerFailing),
    rerunPassedChecks: boundNames(evidence.rerunPassedChecks),
    workflowStartFailed,
    requestsUsed: totalRequests,
  };
  if (input.recordedCiGreenFailure === true && !observedRed && !observedGreen) {
    return { ok: false };
  }
  return {
    ok: true,
    value: {
      failingChecks,
      bundle,
      requestsUsed: totalRequests,
      observedRed,
      observedGreen,
    },
  };
};

/** The ordered owner options the budget wake offers (each <= 60 chars). */
const HELD_WAKE_OPTIONS = [
  "resume lane with CI result",
  "waive with fix ticket as reference",
  "wait for named fix",
] as const;

const boundQuestionText = (
  changeRef: string,
  failureClass: CiFailureClass,
  failingChecks: readonly string[],
): string => {
  const prefix = `${changeRef} held (${failureClass}): `;
  const names =
    failingChecks.length === 0
      ? ["CI red"]
      : failingChecks.map((name) => (name.length > 48 ? `${name.slice(0, 47)}…` : name));
  for (let count = Math.min(2, names.length); count >= 1; count -= 1) {
    const omitted = names.length - count;
    const suffix = omitted > 0 ? ` (+${String(omitted)} more)` : "";
    const candidate = `${prefix}${names.slice(0, count).join(", ")}${suffix}`;
    if (Array.from(candidate).length <= BLOCKER_MAX_QUESTION_CHARS) return candidate;
  }
  const suffix = names.length > 1 ? ` (+${String(names.length - 1)} more)` : "";
  const room = Math.max(
    1,
    BLOCKER_MAX_QUESTION_CHARS - Array.from(prefix).length - Array.from(suffix).length,
  );
  return `${prefix}${Array.from(names[0] ?? "CI red").slice(0, room).join("")}${suffix}`;
};

const wakeQuestionFor = (input: {
  readonly changeRef: string;
  readonly headSha: string;
  readonly nowIso: string;
  readonly failureClass: CiFailureClass;
  readonly failingChecks: readonly string[];
}): BlockerQuestionRecord => ({
  schemaId: BLOCKER_QUESTION_PAYLOAD_SCHEMA,
  id: heldLandingWakeQuestionId(input.changeRef, input.headSha),
  type: "decision-needed",
  audience: "owner",
  lane: input.changeRef,
  ref: input.changeRef,
  question: boundQuestionText(input.changeRef, input.failureClass, input.failingChecks),
  options: [...HELD_WAKE_OPTIONS],
  askedAt: input.nowIso,
});

const existingWakeOf = (
  record: MergeHeldLandingRecord,
): MergeHeldLandingWake | undefined => {
  if (record.wake !== undefined) return record.wake;
  const questionId = record.wakeQuestionId;
  if (questionId === undefined) return undefined;
  return { questionId, wokenAt: record.wokenAt ?? record.recordedAt };
};

const wakeFields = (
  wake: MergeHeldLandingWake | undefined,
): Pick<MergeHeldLandingRecord, "wake" | "wakeQuestionId" | "wokenAt"> =>
  wake === undefined ? {} : { wake };

const appendWakeOnce = async (
  input: HeldLandingEvaluationInput,
  ports: HeldLandingEvaluationPorts,
  record: MergeHeldLandingRecord,
  _observedAt: string,
  ageMs: number,
): Promise<
  | { readonly ok: true; readonly record: MergeHeldLandingRecord; readonly wake?: MergeHeldLandingWake }
  | { readonly ok: false }
> => {
  const existing = existingWakeOf(record);
  if (existing !== undefined) {
    return { ok: true, record: { ...record, wake: existing }, wake: existing };
  }
  if (ports.appendWakeQuestion === undefined) return { ok: false };
  const question = wakeQuestionFor({
    changeRef: input.changeRef,
    headSha: record.headSha,
    nowIso: input.nowIso,
    failureClass: record.failureClass,
    failingChecks: record.failingChecks,
  });
  const appendedQuestion = await ports.appendWakeQuestion(question);
  if (!appendedQuestion.ok) return { ok: false };
  const wake: MergeHeldLandingWake = {
    questionId: question.id,
    wokenAt: input.nowIso,
  };
  const updated: MergeHeldLandingRecord = {
    ...record,
    // The wake update is not a new evidence observation: keep observedAt so
    // the same-head evidence cache expiry is unchanged.
    observedAt: record.observedAt,
    ageMs,
    budgetSeconds: input.budgetSeconds,
    recordedAt: input.nowIso,
    wake,
  };
  const appended = await ports.appendHeldRecord(updated);
  if (!appended.ok) {
    return { ok: true, record: { ...record, wake }, wake };
  }
  return { ok: true, record: updated, wake };
};

/**
 * The one pure bounded held-landing evaluator pass. Returns the outcome; no
 * write occurs when the workflow state is not pr, no open request matches the
 * evaluated head, the cache is fresh, evidence is unavailable/incomplete, or an
 * unchanged red observation is made.
 */
export const evaluateHeldLanding = async (
  input: HeldLandingEvaluationInput,
  ports: HeldLandingEvaluationPorts,
): Promise<HeldLandingEvaluationResult> => {
  const workflowState = await ports.readWorkflowState();
  if (workflowState !== "pr") return { outcome: "not-eligible" };
  const openRequests = await ports.readOpenRequests();
  if (!openRequests.ok) return { outcome: "unavailable" };
  const own = ownRequestOf(input.changeRef, openRequests.items);
  let evaluatedHead: string | undefined;
  if (input.pushedHead !== undefined) {
    if (!isFullHex(input.pushedHead)) return { outcome: "ineligible-head" };
    const ownAtPushed =
      own !== undefined && own.sourceHeadSha === input.pushedHead
        ? own
        : openRequests.items.find(
            (item) =>
              item.sourceHeadSha === input.pushedHead &&
              typeof item.sourceRef === "string" &&
              branchConvention(input.changeRef).test(item.sourceRef),
          );
    if (ownAtPushed === undefined) return { outcome: "ineligible-head" };
    evaluatedHead = input.pushedHead;
  } else {
    if (own === undefined || !isFullHex(own.sourceHeadSha)) {
      return { outcome: "not-eligible" };
    }
    evaluatedHead = own.sourceHeadSha;
  }
  const head = evaluatedHead;
  const heldRead = await ports.readHeldRecords();
  if (!heldRead.ok) return { outcome: "unavailable", evidenceRead: false };
  const sameHeadRecord = latestForHead(heldRead.records, head);
  if (
    sameHeadRecord !== undefined &&
    isHeldEvidenceFresh(sameHeadRecord.observedAt, input.nowMs, HELD_EVIDENCE_REFRESH_MS)
  ) {
    const ageMs = heldLandingAgeMs(sameHeadRecord.heldSince, input.nowMs) ?? sameHeadRecord.ageMs;
    let record = sameHeadRecord;
    if (
      sameHeadRecord.status === "held" &&
      isHeldBudgetDue(ageMs, input.budgetSeconds) &&
      existingWakeOf(sameHeadRecord) === undefined
    ) {
      const woken = await appendWakeOnce(
        input,
        ports,
        sameHeadRecord,
        sameHeadRecord.observedAt,
        ageMs,
      );
      if (woken.ok) record = woken.record;
    }
    return {
      outcome: "cache-fresh",
      record,
      heldSince: sameHeadRecord.heldSince,
      ageMs,
      failureClass: sameHeadRecord.failureClass,
      evidenceRead: false,
    };
  }
  const latestChangeRecord = heldRead.records.at(-1);
  const activeEpisode =
    latestChangeRecord !== undefined &&
    latestChangeRecord.headSha === head &&
    latestChangeRecord.status === "held"
      ? latestChangeRecord
      : undefined;
  const derived = await deriveBeforeHead(input, ports, head, openRequests.items, own);
  if (!derived.ok) {
    return {
      outcome: "unavailable",
      evidenceRead: true,
      ...(activeEpisode === undefined
        ? {}
        : {
            record: activeEpisode,
            heldSince: activeEpisode.heldSince,
            ageMs: heldLandingAgeMs(activeEpisode.heldSince, input.nowMs) ?? activeEpisode.ageMs,
            failureClass: activeEpisode.failureClass,
          }),
    };
  }
  const evidence = derived.value;
  if (!evidence.observedRed && !evidence.observedGreen) {
    return {
      outcome: "not-terminal",
      evidenceRead: true,
      ...(activeEpisode === undefined
        ? {}
        : {
            record: activeEpisode,
            heldSince: activeEpisode.heldSince,
            ageMs: heldLandingAgeMs(activeEpisode.heldSince, input.nowMs) ?? activeEpisode.ageMs,
            failureClass: activeEpisode.failureClass,
          }),
    };
  }
  if (evidence.observedGreen) {
    if (activeEpisode === undefined) {
      return { outcome: "unchanged", evidenceRead: true };
    }
    const heldSince = activeEpisode.heldSince;
    const ageMs = heldLandingAgeMs(heldSince, input.nowMs) ?? activeEpisode.ageMs;
    const cleared: MergeHeldLandingRecord = {
      schema: MERGE_HELD_LANDING_SCHEMA,
      changeRef: input.changeRef,
      headSha: head,
      heldSince,
      observedAt: input.nowIso,
      ageMs,
      budgetSeconds: input.budgetSeconds,
      failingChecks: activeEpisode.failingChecks,
      failureClass: activeEpisode.failureClass,
      classificationBasis: activeEpisode.classificationBasis,
      status: "cleared",
      recordedAt: input.nowIso,
      ...wakeFields(existingWakeOf(activeEpisode)),
    };
    const appended = await ports.appendHeldRecord(cleared);
    if (!appended.ok) {
      return {
        outcome: "unavailable",
        evidenceRead: true,
        record: activeEpisode,
        heldSince,
        ageMs,
        failureClass: activeEpisode.failureClass,
      };
    }
    return {
      outcome: "cleared",
      record: cleared,
      heldSince,
      ageMs,
      failureClass: activeEpisode.failureClass,
      evidenceRead: true,
    };
  }
  // Observed red: classify through the shared pure classifier.
  const classification = classifyCiFailure(evidence.bundle);
  if (classification.basis === "unavailable-own") {
    return {
      outcome: "unavailable",
      evidenceRead: true,
      ...(activeEpisode === undefined
        ? {}
        : {
            record: activeEpisode,
            heldSince: activeEpisode.heldSince,
            ageMs: heldLandingAgeMs(activeEpisode.heldSince, input.nowMs) ?? activeEpisode.ageMs,
            failureClass: activeEpisode.failureClass,
          }),
    };
  }
  if (activeEpisode !== undefined) {
    const ageMs = heldLandingAgeMs(activeEpisode.heldSince, input.nowMs) ?? activeEpisode.ageMs;
    // An unchanged red observation at the same head appends nothing unless
    // the episode is at or beyond the budget and has not yet carried a wake.
    if (isHeldBudgetDue(ageMs, input.budgetSeconds) && existingWakeOf(activeEpisode) === undefined) {
      const woken = await appendWakeOnce(input, ports, activeEpisode, input.nowIso, ageMs);
      const record = woken.ok ? woken.record : activeEpisode;
      return {
        outcome: "unchanged",
        record,
        heldSince: activeEpisode.heldSince,
        ageMs,
        failureClass: activeEpisode.failureClass,
        evidenceRead: true,
      };
    }
    return {
      outcome: "unchanged",
      record: activeEpisode,
      heldSince: activeEpisode.heldSince,
      ageMs,
      failureClass: activeEpisode.failureClass,
      evidenceRead: true,
    };
  }
  const heldSince = input.nowIso;
  const ageMs = 0;
  const baseRecord: MergeHeldLandingRecord = {
    schema: MERGE_HELD_LANDING_SCHEMA,
    changeRef: input.changeRef,
    headSha: head,
    heldSince,
    observedAt: input.nowIso,
    ageMs,
    budgetSeconds: input.budgetSeconds,
    failingChecks: evidence.failingChecks,
    failureClass: classification.failureClass,
    classificationBasis: classification.basis,
    status: "held",
    recordedAt: input.nowIso,
  };
  if (isHeldBudgetDue(ageMs, input.budgetSeconds)) {
    const woken = await appendWakeOnce(input, ports, baseRecord, input.nowIso, ageMs);
    if (woken.ok) {
      return {
        outcome: "held",
        record: woken.record,
        heldSince,
        ageMs,
        failureClass: classification.failureClass,
        evidenceRead: true,
      };
    }
  }
  const appended = await ports.appendHeldRecord(baseRecord);
  if (!appended.ok) {
    return {
      outcome: "unavailable",
      evidenceRead: true,
      heldSince,
      ageMs,
      failureClass: classification.failureClass,
    };
  }
  return {
    outcome: "held",
    record: baseRecord,
    heldSince,
    ageMs,
    failureClass: classification.failureClass,
    evidenceRead: true,
  };
};

/**
 * Expose the bounded evidence derivation for the explicit CI-failure waiver
 * classifier (one fresh read per invocation within the same 16-request cap).
 */
export const deriveCiFailureEvidence = async (input: {
  readonly changeRef: string;
  readonly nowIso: string;
  readonly nowMs: number;
  readonly ports: HeldLandingEvaluationPorts;
}): Promise<
  | {
      readonly ok: true;
      readonly failingChecks: readonly string[];
      readonly failureClass: CiFailureClass;
      readonly classificationBasis: "observed" | "unavailable-own";
      readonly bundle: CiFailureEvidenceBundle;
      readonly requestsUsed: number;
    }
  | { readonly ok: false; readonly reason: "not-eligible" | "unavailable" }
> => {
  const openRequests = await input.ports.readOpenRequests();
  if (!openRequests.ok) return { ok: false, reason: "unavailable" };
  const own = ownRequestOf(input.changeRef, openRequests.items);
  if (own === undefined || !isFullHex(own.sourceHeadSha)) {
    return { ok: false, reason: "not-eligible" };
  }
  const head = own.sourceHeadSha;
  const derived = await deriveBeforeHead(
    {},
    input.ports,
    head,
    openRequests.items,
    own,
  );
  if (!derived.ok) return { ok: false, reason: "unavailable" };
  const evidence = derived.value;
  const classification = classifyCiFailure(evidence.bundle);
  return {
    ok: true,
    failingChecks: evidence.failingChecks,
    failureClass: classification.failureClass,
    classificationBasis: classification.basis,
    bundle: evidence.bundle,
    requestsUsed: evidence.requestsUsed,
  };
};

