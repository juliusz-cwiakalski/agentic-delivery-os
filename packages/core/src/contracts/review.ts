/**
 * The review-finding and round contract (GH-436 F-6; DEC-10, DEC-12, DEC-23;
 * design pack 03-schemas, 15-classification-and-rounds).
 *
 * Runtime-neutral by construction: types plus `as const` data only. A finding
 * is one event over `RFIND-<nn>`; its status is one of the five declared lives,
 * and its route follows its category. The `review.verdict` event is reused for
 * a round decision, so no new wire kind is declared for it (DEC-12).
 */
import type { CapsuleReviewFindingPayload } from "./capsule.js";

/** The finding identifier prefix the tool allocates (03-schemas). */
export const REVIEW_FINDING_PREFIX = "RFIND-" as const;

/** The ten finding categories (03-schemas, DEC-10). */
export const REVIEW_FINDING_CATEGORIES = [
  "design",
  "contract",
  "security",
  "data",
  "code",
  "coverage",
  "fact",
  "environment",
  "format",
  "process",
] as const;

/** One finding category. */
export type ReviewFindingCategory = (typeof REVIEW_FINDING_CATEGORIES)[number];

/** The three finding materialities (03-schemas, DEC-10). */
export const REVIEW_FINDING_MATERIALITIES = ["material", "useful", "cosmetic"] as const;

/** One finding materiality. */
export type ReviewFindingMateriality = (typeof REVIEW_FINDING_MATERIALITIES)[number];

/** The five finding statuses, the declared life cycle (03-schemas). */
export const REVIEW_FINDING_STATUSES = [
  "raised",
  "resolved",
  "closed",
  "withdrawn",
  "accepted",
] as const;

/** One finding status. */
export type ReviewFindingStatus = (typeof REVIEW_FINDING_STATUSES)[number];

/** The five roles that may raise a finding (03-schemas). */
export const REVIEW_FINDING_RAISED_BY = [
  "pre-code-reader",
  "reviewer",
  "coder",
  "lint",
  "preflight",
] as const;

/** One role that may raise a finding. */
export type ReviewFindingRaisedBy = (typeof REVIEW_FINDING_RAISED_BY)[number];

/** The two checkers that can confirm a fix (03-schemas). */
export const REVIEW_FINDING_CHECKABLE_BY = ["lint", "reader"] as const;

/** One checker that can confirm a fix. */
export type ReviewFindingCheckableBy = (typeof REVIEW_FINDING_CHECKABLE_BY)[number];

/** The two roles that may accept a finding; a material one only by the CEO. */
export const REVIEW_FINDING_ACCEPTORS = ["pm", "ceo"] as const;

/** One role that may accept a finding. */
export type ReviewFindingAcceptor = (typeof REVIEW_FINDING_ACCEPTORS)[number];

/** The four categories that require a non-material reason when not material. */
export const REVIEW_FINDING_NON_MATERIAL_REASON_CATEGORIES = [
  "design",
  "contract",
  "security",
  "data",
] as const satisfies readonly ReviewFindingCategory[];

/** The three route homes a finding may return to (DEC-10). */
export const REVIEW_FINDING_ROUTE_HOMES = ["coder", "contract-author", "pm"] as const;

/** One finding route home. */
export type ReviewFindingRouteHome = (typeof REVIEW_FINDING_ROUTE_HOMES)[number];

/** The declared category-to-route mapping (DEC-10, 15 part 6). */
export const REVIEW_FINDING_ROUTE = {
  code: "coder",
  coverage: "coder",
  security: "coder",
  data: "coder",
  environment: "coder",
  design: "contract-author",
  contract: "contract-author",
  fact: "contract-author",
  process: "pm",
  format: "pm",
} as const satisfies Readonly<Record<ReviewFindingCategory, ReviewFindingRouteHome>>;

/** The round ceiling per reader, default and large change (15 part 6). */
export const REVIEW_ROUND_CEILINGS = {
  "pre-code-reader": { default: 2, large: 3 },
  reviewer: { default: 1, large: 3 },
} as const;

/** The two verdicts a recorded round decision carries (DEC-12). */
export const REVIEW_ROUND_DECISION_VERDICTS = ["pass", "fail"] as const;

/** One recorded round-decision verdict. */
export type ReviewRoundDecisionVerdict = (typeof REVIEW_ROUND_DECISION_VERDICTS)[number];

/** The claim of what addresses a resolved or closed finding (03-schemas). */
export type ReviewFindingAddressed = {
  readonly by: string;
  readonly step?: string;
  readonly note?: string;
};

/** The reason, expiry and authority an accepted finding carries (03-schemas). */
export type ReviewFindingAcceptance = {
  readonly by: ReviewFindingAcceptor;
  readonly reason: string;
  readonly expires: string;
};

/** The full finding record a review event carries (03-schemas). */
export type ReviewFindingRecord = {
  readonly id: string;
  readonly category: ReviewFindingCategory;
  readonly materiality?: ReviewFindingMateriality;
  readonly nonMaterialReason?: string;
  readonly path?: string;
  readonly line?: number;
  readonly round?: number;
  readonly raisedBy: ReviewFindingRaisedBy;
  readonly summary: string;
  readonly cites?: readonly string[];
  readonly ticket?: string;
  readonly status: ReviewFindingStatus;
  readonly addressed?: ReviewFindingAddressed;
  readonly acceptance?: ReviewFindingAcceptance;
  readonly checkableBy?: ReviewFindingCheckableBy;
};

/** The `review.finding` event payload, declared once in the capsule contract. */
export type ReviewFindingPayload = CapsuleReviewFindingPayload;
