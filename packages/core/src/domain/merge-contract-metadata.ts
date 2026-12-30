/**
 * The merge landing-metadata decision (GH-496; DEC-04; AC-04, AC-05, AC-06,
 * AC-09).
 *
 * Pure by construction: the contract read, the provider-asserted title and the
 * resolved refs arrive as values. The decision order is the declared one —
 * `squash`, else `deliveryRequest`, else today's provider-asserted subject with
 * the fixed message — and every refusal is decided here, before any landing
 * call. The one header evaluator is `decideLandingSubject`; this module never
 * forks its rules.
 */
import type {
  ContractChangeType,
  ContractDeliveryRequest,
  ContractSquash,
  MergeDeliveryMetadataUnreadableReason,
  MergeLandingMetadataDivergentReason,
  MergeLandingSubjectRefusalReason,
} from "#contracts";
import type { MessageSubstitutedSeat } from "../messages/delivery-text.js";
import { buildLandingText } from "../messages/index.js";
import { decideLandingSubject, normalizeLandingWhitespace } from "./merge-landing-subject.js";

/** The delivery header values the merge reads from the contract. */
export type MergeContractMetadata = {
  readonly changeType?: ContractChangeType;
  readonly deliveryRequest?: ContractDeliveryRequest;
  readonly squash?: ContractSquash;
  /** The tool identity the landing `Generated-by` trailer carries (GH-521). */
  readonly generatedBy?: string;
  /** The `Areas` trailer values supplied by the landing facts (GH-521). */
  readonly areas?: readonly string[];
  /** The `Co-authored-by` trailer values supplied by the landing facts (GH-521). */
  readonly coAuthors?: readonly string[];
  /** The bounded evidence entries the landing tail renders (GH-521). */
  readonly evidence?: readonly string[];
  /** The resolved pull request, so a declared close renders `Closes: #<n>` (GH-521). */
  readonly pullRequest?: { readonly number: number; readonly url: string };
  /** The bounded substituted-seat report entries the landing text renders (GH-421). */
  readonly substitutedSeats?: readonly MessageSubstitutedSeat[];
};

/**
 * One contract read at the request's asserted head, classified by the edge:
 * absent is the compatibility path, unreadable is the closed refusal, declared
 * carries the three optional keys.
 */
export type MergeContractMetadataRead =
  | { readonly kind: "absent" }
  | { readonly kind: "unreadable"; readonly reason: MergeDeliveryMetadataUnreadableReason }
  | { readonly kind: "declared"; readonly contract: MergeContractMetadata };

/** One landing-metadata decision input: the read, the refs and the asserted title. */
export type MergeLandingMetadataInput = {
  readonly changeRef: string;
  readonly sourceRef: string;
  readonly providerTitle?: string;
  readonly read: MergeContractMetadataRead;
};

/**
 * The derived landing pair, the compatibility path, or one of the three closed
 * refusals. `compat` carries only the provider-asserted subject; the caller
 * keeps the fixed message. `derived` carries both the title and the message.
 */
export type MergeLandingMetadataDecision =
  | { readonly kind: "compat"; readonly subject: string }
  | {
      readonly kind: "derived";
      readonly subject: string;
      readonly message: string;
      readonly source: "squash" | "delivery-request";
    }
  | {
      readonly kind: "refused";
      readonly code: "merge.delivery-metadata-unreadable";
      readonly reason: MergeDeliveryMetadataUnreadableReason;
    }
  | {
      readonly kind: "refused";
      readonly code: "merge.landing-metadata-divergent";
      readonly reason: MergeLandingMetadataDivergentReason;
    }
  | {
      readonly kind: "refused";
      readonly code: "merge.landing-subject-unusable";
      readonly reason: MergeLandingSubjectRefusalReason;
    };

const providerSubject = (input: MergeLandingMetadataInput): MergeLandingMetadataDecision => {
  const decision = decideLandingSubject({
    changeRef: input.changeRef,
    sourceRef: input.sourceRef,
    ...(input.providerTitle === undefined ? {} : { title: input.providerTitle }),
  });
  if (decision.kind === "refused") {
    return {
      kind: "refused",
      code: "merge.landing-subject-unusable",
      reason: decision.reason,
    };
  }
  return { kind: "compat", subject: decision.subject };
};

/**
 * The declared subject is landed byte-identically: the one evaluator must read
 * it `unchanged`. A value it would normalize, fall back from, or refuse is
 * never rewritten — a declared source that cannot land verbatim refuses with
 * the evaluator's own closed reason, or `residual-non-conforming` when the
 * evaluator would have normalized or fallen back.
 */
const declaredSubject = (
  decision: ReturnType<typeof decideLandingSubject>,
):
  | { readonly ok: true; readonly subject: string }
  | { readonly ok: false; readonly reason: MergeLandingSubjectRefusalReason } => {
  if (decision.kind === "refused") return { ok: false, reason: decision.reason };
  if (decision.kind !== "unchanged") {
    return { ok: false, reason: "residual-non-conforming" };
  }
  return { ok: true, subject: decision.subject };
};

/**
 * Render the declared landing pair through the one message composer (GH-521):
 * the subject is the declared squash title else the delivery request title, and
 * the body is the authored squash text (else the description) followed by the
 * bounded evidence tail and the trailers. The authored bytes are never
 * truncated; a value the composer refuses is `residual-non-conforming`. The
 * merge transaction transmits the rendered body, so the landed squash equals
 * what `jaiship message landing` prints.
 */
const renderLanding = (
  input: MergeLandingMetadataInput,
  contract: MergeContractMetadata,
  deliveryRequest: ContractDeliveryRequest,
  squash: ContractSquash | undefined,
): MergeLandingMetadataDecision => {
  const rendered = buildLandingText({
    changeRef: input.changeRef,
    deliveryRequest: {
      title: deliveryRequest.title,
      description: deliveryRequest.description,
      ...(deliveryRequest.closes === true ? { closes: true } : {}),
    },
    closes: deliveryRequest.closes === true,
    generatedBy: contract.generatedBy ?? "",
    ...(contract.pullRequest === undefined ? {} : { pullRequest: contract.pullRequest }),
    ...(contract.areas === undefined ? {} : { areas: contract.areas }),
    ...(contract.coAuthors === undefined ? {} : { coAuthors: contract.coAuthors }),
    evidence: contract.evidence ?? [],
    ...(squash === undefined ? {} : { squash }),
    ...(contract.substitutedSeats === undefined
      ? {}
      : { substitutedSeats: contract.substitutedSeats }),
  });
  if (!rendered.ok) {
    return {
      kind: "refused",
      code: "merge.landing-subject-unusable",
      reason: "residual-non-conforming",
    };
  }
  return {
    kind: "derived",
    subject: rendered.title,
    message: rendered.body,
    source: squash === undefined ? "delivery-request" : "squash",
  };
};

/**
 * Decide the landing pair for one request.
 *
 * A declared `squash.commitTitle` and a declared `deliveryRequest.title` are
 * validated through the one landing header evaluator and must read `unchanged`,
 * so every declared source lands byte-identically: a value the evaluator would
 * rewrite refuses `merge.landing-subject-unusable` (`residual-non-conforming`)
 * instead. A provider-asserted title that differs from the declared
 * `deliveryRequest.title` after the landing subject's own whitespace
 * normalization refuses `title-mismatch` and rewrites nothing. The compatibility
 * arm keeps today's normalization and fallback.
 */
export const decideLandingMetadata = (
  input: MergeLandingMetadataInput,
): MergeLandingMetadataDecision => {
  if (input.read.kind === "unreadable") {
    return {
      kind: "refused",
      code: "merge.delivery-metadata-unreadable",
      reason: input.read.reason,
    };
  }
  if (input.read.kind === "absent") return providerSubject(input);

  const contract = input.read.contract;
  const deliveryRequest = contract.deliveryRequest;
  const squash = contract.squash;

  if (deliveryRequest !== undefined && input.providerTitle !== undefined) {
    const asserted = normalizeLandingWhitespace(input.providerTitle);
    if (asserted.length > 0 && asserted !== normalizeLandingWhitespace(deliveryRequest.title)) {
      return {
        kind: "refused",
        code: "merge.landing-metadata-divergent",
        reason: "title-mismatch",
      };
    }
  }

  if (squash !== undefined && deliveryRequest !== undefined) {
    const decision = decideLandingSubject({
      changeRef: input.changeRef,
      sourceRef: input.sourceRef,
      title: squash.commitTitle,
    });
    const declared = declaredSubject(decision);
    if (!declared.ok) {
      return {
        kind: "refused",
        code: "merge.landing-subject-unusable",
        reason: declared.reason,
      };
    }
    return renderLanding(input, contract, deliveryRequest, squash);
  }

  if (deliveryRequest !== undefined) {
    const decision = decideLandingSubject({
      changeRef: input.changeRef,
      sourceRef: input.sourceRef,
      title: deliveryRequest.title,
    });
    const declared = declaredSubject(decision);
    if (!declared.ok) {
      return {
        kind: "refused",
        code: "merge.landing-subject-unusable",
        reason: declared.reason,
      };
    }
    return renderLanding(input, contract, deliveryRequest, undefined);
  }

  return providerSubject(input);
};
