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
import { decideLandingSubject, normalizeLandingWhitespace } from "./merge-landing-subject.js";

/** The three delivery header values the merge reads from the contract. */
export type MergeContractMetadata = {
  readonly changeType?: ContractChangeType;
  readonly deliveryRequest?: ContractDeliveryRequest;
  readonly squash?: ContractSquash;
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
 * Decide the landing pair for one request.
 *
 * A declared `squash.commitTitle` is validated through the one landing header
 * evaluator; a declared title that yields the evaluator's fallback (no contract
 * header shape) is itself unusable, so it refuses with `residual-non-conforming`
 * rather than silently landing the fallback text. A provider-asserted title that
 * differs from the declared `deliveryRequest.title` after the landing subject's
 * own whitespace normalization refuses `title-mismatch` and rewrites nothing.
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

  if (squash !== undefined) {
    const decision = decideLandingSubject({
      changeRef: input.changeRef,
      sourceRef: input.sourceRef,
      title: squash.commitTitle,
    });
    if (decision.kind === "refused") {
      return {
        kind: "refused",
        code: "merge.landing-subject-unusable",
        reason: decision.reason,
      };
    }
    if (decision.kind === "fallback") {
      return {
        kind: "refused",
        code: "merge.landing-subject-unusable",
        reason: "residual-non-conforming",
      };
    }
    return {
      kind: "derived",
      subject: decision.subject,
      message: squash.commitMessage,
      source: "squash",
    };
  }

  if (deliveryRequest !== undefined) {
    return {
      kind: "derived",
      subject: deliveryRequest.title,
      message: deliveryRequest.description,
      source: "delivery-request",
    };
  }

  return providerSubject(input);
};
