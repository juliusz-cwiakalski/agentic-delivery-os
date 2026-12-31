/**
 * Pull request and landing text (GH-521 PH-03, PH-06; AC-10, AC-11, AC-20).
 *
 * The pull request title is the authored delivery title verbatim; the body is
 * the authored description, then the Evidence section and at most three
 * declared Risk and rollback pairs. The landing title is the authored squash
 * title or the delivery title, validated through the landing header contract;
 * the body is the authored squash message or the description, then a bounded
 * evidence tail and the trailers.
 *
 * Authored bytes are never truncated or rewritten. An over-bound authored text
 * or a body shaped as a commit inventory is refused, naming the exceeded rule,
 * and no message is created.
 */
import { type DispatchSeatSwitchCause, MESSAGE_GLOBAL_LIMITS } from "#contracts";

/** One declared risk pair. */
export type MessageRiskPair = {
  readonly statement: string;
  readonly mitigation: string;
};

/** The bound on substituted-seat report entries (GH-421 AC-10/AC-11). */
export const MESSAGE_SUBSTITUTED_SEAT_MAX = 8 as const;

/** One substituted-seat report entry (GH-421 AC-10/AC-11). */
export type MessageSubstitutedSeat = {
  readonly seat: string;
  readonly fromProvider: string;
  readonly fromModel?: string;
  readonly toProvider: string;
  readonly toModel: string;
  readonly toProfile: string;
  readonly cause: DispatchSeatSwitchCause;
  readonly durationSeconds: number;
};

/** The facts both surfaces read. */
export type MessageDeliveryTextFacts = {
  readonly changeRef: string;
  readonly deliveryRequest: {
    readonly title: string;
    readonly description: string;
    readonly closes?: boolean;
  };
  readonly closes: boolean;
  readonly pullRequest?: { readonly number: number; readonly url: string };
  readonly areas?: readonly string[];
  readonly generatedBy: string;
  readonly coAuthors?: readonly string[];
  readonly evidence: readonly string[];
  readonly risks?: readonly MessageRiskPair[];
  readonly squash?: { readonly commitTitle?: string; readonly commitMessage?: string };
  readonly substitutedSeats?: readonly MessageSubstitutedSeat[];
};

/** A rendered pull request title and body, or one classified refusal. */
export type MessagePrText =
  | { readonly ok: true; readonly title: string; readonly body: string }
  | {
      readonly ok: false;
      readonly code: "message.authored.over-bound" | "message.squash.inventory";
      readonly summary: string;
    };

/** A rendered squash title and body. */
export type MessageLandingText = MessagePrText;

const INVENTORY_LINE = /^\* (?:feat|fix|docs|test|refactor|chore|build|ci|perf|style|revert)\(/mu;
const EVIDENCE_MAX = 10;
const EVIDENCE_LINE_MAX = MESSAGE_GLOBAL_LIMITS.trailerLineMax;

const oneLine = (value: string): string => value.replace(/\s+/gu, " ").trim();

const closeLine = (facts: MessageDeliveryTextFacts): string => {
  const number = facts.pullRequest?.number;
  if (number === undefined) return `Refs: ${facts.changeRef}`;
  return facts.closes ? `Closes #${number}` : `Refs #${number}`;
};

const boundedEvidence = (facts: MessageDeliveryTextFacts): readonly string[] =>
  facts.evidence
    .map(oneLine)
    .filter((line) => line.length > 0)
    .slice(0, EVIDENCE_MAX)
    .map((line) => line.slice(0, EVIDENCE_LINE_MAX));

const evidenceSection = (facts: MessageDeliveryTextFacts): string => {
  const lines = boundedEvidence(facts);
  return lines.length === 0 ? "" : `## Evidence\n\n${lines.map((line) => `- ${line}`).join("\n")}`;
};

const boundedSubstitutedSeats = (facts: MessageDeliveryTextFacts): readonly string[] =>
  (facts.substitutedSeats ?? []).slice(0, MESSAGE_SUBSTITUTED_SEAT_MAX).map((entry) => {
    const from =
      entry.fromModel === undefined
        ? entry.fromProvider
        : entry.fromModel.startsWith(`${entry.fromProvider}/`)
          ? entry.fromModel
          : `${entry.fromProvider}/${entry.fromModel}`;
    const to = entry.toModel.startsWith(`${entry.toProvider}/`)
      ? entry.toModel
      : `${entry.toProvider}/${entry.toModel}`;
    const seconds = Number.isFinite(entry.durationSeconds)
      ? Math.max(0, Math.trunc(entry.durationSeconds))
      : 0;
    return oneLine(
      `- ${entry.seat}: ${from} -> ${to} cause=${entry.cause} ${String(seconds)}s`,
    ).slice(0, MESSAGE_GLOBAL_LIMITS.trailerLineMax);
  });

const substitutedSeatsSection = (facts: MessageDeliveryTextFacts): string => {
  const lines = boundedSubstitutedSeats(facts);
  return lines.length === 0 ? "" : `## Substituted seats\n\n${lines.join("\n")}`;
};

/**
 * The landing subject is validated through the landing header contract by the
 * merge transaction's one evaluator (`decideLandingSubject`), which refuses a
 * value it would rewrite. This surface prints the declared bytes verbatim.
 */
const authoredBoundFailure = (authored: string): string | undefined => {
  const lines = authored.split("\n").length;
  if (lines > MESSAGE_GLOBAL_LIMITS.squashBodyMaxLines) {
    return `the authored squash message is ${lines} lines; the bound is ${MESSAGE_GLOBAL_LIMITS.squashBodyMaxLines}`;
  }
  if (authored.length > MESSAGE_GLOBAL_LIMITS.squashBodyMaxChars) {
    return `the authored squash message is ${authored.length} characters; the bound is ${MESSAGE_GLOBAL_LIMITS.squashBodyMaxChars}`;
  }
  return undefined;
};

/** Render the pull request title and body. */
export const buildPullRequestText = (facts: MessageDeliveryTextFacts): MessagePrText => {
  const description = facts.deliveryRequest.description;
  if (description.length > MESSAGE_GLOBAL_LIMITS.prDescriptionMaxChars) {
    return {
      ok: false,
      code: "message.authored.over-bound",
      summary: `the delivery request description is ${description.length} characters; the bound is ${MESSAGE_GLOBAL_LIMITS.prDescriptionMaxChars}`,
    };
  }
  const risks = (facts.risks ?? []).slice(0, 3);
  const riskSection =
    risks.length === 0
      ? ""
      : `\n\n## Risk and rollback\n\n${risks
          .map((risk) => `- ${risk.statement}: ${risk.mitigation}`)
          .join("\n")}`;
  const evidence = evidenceSection(facts);
  const substituted = substitutedSeatsSection(facts);
  const body = `${description}${evidence.length === 0 ? "" : `\n\n${evidence}`}${substituted.length === 0 ? "" : `\n\n${substituted}`}${riskSection}\n\n${closeLine(facts)}`;
  return { ok: true, title: facts.deliveryRequest.title, body };
};

/** Render the squash title and body. */
export const buildLandingText = (facts: MessageDeliveryTextFacts): MessageLandingText => {
  const title = facts.squash?.commitTitle ?? facts.deliveryRequest.title;
  const authored = facts.squash?.commitMessage ?? facts.deliveryRequest.description;
  const boundFailure = authoredBoundFailure(authored);
  if (boundFailure !== undefined) {
    return {
      ok: false,
      code: "message.authored.over-bound",
      summary: boundFailure,
    };
  }
  if (INVENTORY_LINE.test(authored)) {
    return {
      ok: false,
      code: "message.squash.inventory",
      summary: "the authored squash message is shaped as a commit inventory",
    };
  }
  const trailers = [`Refs: ${facts.changeRef}`];
  if (facts.areas !== undefined && facts.areas.length > 0) {
    trailers.push(`Areas: ${facts.areas.join(", ")}`);
  }
  if (facts.generatedBy.length > 0) trailers.push(`Generated-by: ${facts.generatedBy}`);
  if (facts.coAuthors !== undefined && facts.coAuthors.length > 0) {
    trailers.push(`Co-authored-by: ${facts.coAuthors.join(", ")}`);
  }
  const number = facts.pullRequest?.number;
  if (number !== undefined && facts.closes) trailers.push(`Closes: #${number}`);
  const evidence = boundedEvidence(facts);
  const substituted = boundedSubstitutedSeats(facts);
  const sections = [
    authored,
    ...(evidence.length === 0
      ? []
      : [`Evidence:\n\n${evidence.map((line) => `- ${line}`).join("\n")}`]),
    ...(substituted.length === 0 ? [] : [`Substituted seats:\n\n${substituted.join("\n")}`]),
    trailers.join("\n"),
  ];
  return { ok: true, title, body: sections.join("\n\n") };
};
