/**
 * The read-only `status` command definition (GH-175 F-1, D4).
 *
 * The handler owns no stream writes and chooses no exit code. Every source is
 * injected through `StatusCommandRuntime`; failures become digest evidence, not
 * command failures.
 */
import { aggregateStatus, renderStatusHuman } from "@delivery-os/core";
import {
  type BrandIdentity,
  type OwnerHoldFact,
  type SpendDigestSection,
  STATUS_SOURCE_ITEM_LIMIT,
  STATUS_SOURCE_PIPELINE_LIMIT,
  type StatusBlockersRead,
  type StatusDeliveryRequestRead,
  type StatusDigest,
  type StatusFacts,
  type StatusLanePark,
  type StatusLocalContextRead,
  type StatusParkRead,
  type StatusPipelineRunRead,
  type StatusProviderConfigRead,
  type StatusRepositoryFacts,
  type StatusRepositoryTarget,
  type StatusWorkItemRead,
} from "@delivery-os/core/contracts";
import type { CommandDefinition } from "../index.js";
import {
  isProductScopedWorkData,
  type ProjectGroupWorkRead,
  renderProductScopedWorkText,
} from "./projects.js";

/** One substituted review round reported by status (GH-599 DEC-04). */
export type StatusReviewSubstitution = {
  readonly round: number;
  readonly role: string;
  readonly seat: string;
  readonly provider: string;
  readonly model: string;
  readonly profile: string;
  readonly substituted: boolean;
  readonly independent: boolean;
  readonly nonIndependent: boolean;
  readonly independentReview: "satisfied" | "unsatisfied";
  readonly replacedSeat?: {
    readonly profile: string;
    readonly seat: string;
    readonly provider: string;
    readonly model: string;
  };
};

/** The shared review-seat read result status consumes (GH-599). */
export type StatusReviewSeatsRead =
  | { readonly ok: true; readonly rounds: readonly StatusReviewSubstitution[] }
  | { readonly ok: false; readonly reason?: string };

/** Everything the status handler reads, injected at the edge. */
export type StatusCommandRuntime = {
  readonly readRepository: () => StatusRepositoryFacts;
  readonly readWorkItems: (
    target: StatusRepositoryTarget,
    limit: number,
  ) => Promise<StatusWorkItemRead>;
  readonly readDeliveryRequests: (
    target: StatusRepositoryTarget,
    limit: number,
  ) => Promise<StatusDeliveryRequestRead>;
  readonly readPipelineRuns: (sha: string, limit?: number) => Promise<StatusPipelineRunRead>;
  readonly readProviderConfig: () => StatusProviderConfigRead;
  readonly readProviderParks: (nowMs: number) => StatusParkRead;
  /** The open lane park episodes' park fields, read in the same pass (GH-294 NFR-8); absent stays truthful. */
  readonly readLaneParks?: (nowMs: number) => readonly StatusLanePark[];
  readonly readLocalContext: () => StatusLocalContextRead;
  readonly readBlockers: () => StatusBlockersRead;
  readonly readSpend?: () => SpendDigestSection;
  /**
   * The declared truth-read reference, present only when the source is admitted.
   * Names only, never material.
   */
  readonly readCredentialPrerequisite?: () =>
    | { readonly referenceName: string; readonly sourceKey: string }
    | undefined;
  /** The injected owner hold; absent leaves the delivered digest unchanged. */
  readonly readOwnerHold?: () => OwnerHoldFact;
  /**
   * The group-scoped work read behind `status --project <productKey>`
   * (GH-309 F-5, F-6). Absent means group scoping is not composed.
   */
  readonly readProjectGroup?: (
    productKey: string,
  ) => ProjectGroupWorkRead | Promise<ProjectGroupWorkRead>;
  /** The shared review-seat reader for the active change; absent reports none (GH-599). */
  readonly readReviewSeats?: (changeRef: string) => StatusReviewSeatsRead;
  readonly nowIso: () => string;
  readonly nowMs: () => number;
};

const unavailableRead = {
  ok: false,
  reason: "not-configured",
} as const;

/**
 * Collect the delivered status facts once. Two independent read gates:
 * issues/pulls read whenever the binding is observed; check-runs read only when
 * the binding is observed and the checkout HEAD SHA is resolved.
 */
export const collectStatusFacts = async (runtime: StatusCommandRuntime): Promise<StatusFacts> => {
  const repository = runtime.readRepository();
  let tracker: StatusWorkItemRead;
  let changes: StatusDeliveryRequestRead;
  let ci: StatusPipelineRunRead;
  if (repository.binding.state !== "observed") {
    tracker = unavailableRead;
    changes = unavailableRead;
    ci = unavailableRead;
  } else {
    const target: StatusRepositoryTarget = {
      owner: repository.binding.owner,
      name: repository.binding.name,
    };
    tracker = await runtime.readWorkItems(target, STATUS_SOURCE_ITEM_LIMIT);
    changes = await runtime.readDeliveryRequests(target, STATUS_SOURCE_ITEM_LIMIT);
    ci =
      repository.head.sha === undefined
        ? { ok: false, reason: "commit-unresolved" }
        : await runtime.readPipelineRuns(repository.head.sha, STATUS_SOURCE_PIPELINE_LIMIT);
  }
  const nowMs = runtime.nowMs();
  const credentialPrerequisite = runtime.readCredentialPrerequisite?.();
  const ownerHold = runtime.readOwnerHold?.();
  return {
    nowIso: runtime.nowIso(),
    nowMs,
    repository,
    tracker,
    changes,
    ci,
    providers: {
      config: runtime.readProviderConfig(),
      parks: runtime.readProviderParks(nowMs),
      ...(ownerHold === undefined ? {} : { ownerHold }),
    },
    ...(runtime.readLaneParks === undefined ? {} : { laneParks: runtime.readLaneParks(nowMs) }),
    localContext: runtime.readLocalContext(),
    blockers: runtime.readBlockers(),
    spend: runtime.readSpend?.() ?? { state: "observed", captured: false },
    ...(credentialPrerequisite === undefined ? {} : { credentialPrerequisite }),
  };
};

/** Build the `status` command definition over injected readers. */
export const createStatusCommandDefinition = (
  runtime: StatusCommandRuntime,
): CommandDefinition => ({
  flags: ["--project", "--product"],
  requiresValue: ["--project", "--product"],
  positionals: { max: 0 },
  humanText: (data: unknown, brand: BrandIdentity): string =>
    isProductScopedWorkData(data)
      ? renderProductScopedWorkText(data)
      : renderStatusHuman(data as StatusDigest, brand),
  handler: async (invocation) => {
    // The additive group form (GH-309 F-5, F-6): `status --project <productKey>`
    // applies the one aggregation clause; the unscoped digest is untouched.
    if (
      typeof invocation.flags["--project"] === "string" &&
      typeof invocation.flags["--product"] === "string"
    ) {
      return {
        error: {
          kind: "input",
          code: "input.value.rejected",
          summary: "--product and --project are mutually exclusive; choose one",
        },
      };
    }
    const productKey =
      typeof invocation.flags["--product"] === "string"
        ? invocation.flags["--product"]
        : invocation.flags["--project"];
    if (productKey !== undefined) {
      if (typeof productKey !== "string" || runtime.readProjectGroup === undefined) {
        return {
          error: {
            kind: "fallback",
            code: "fallback.invocation",
            summary: "result=refused; reason=project-scope-unavailable",
          },
        };
      }
      const scoped = await runtime.readProjectGroup(productKey);
      if (!scoped.ok) {
        return {
          error: {
            kind: "projects",
            code: scoped.code,
            ...(scoped.summary === undefined ? {} : { summary: scoped.summary }),
          },
        };
      }
      return { data: scoped.data };
    }
    const facts = await collectStatusFacts(runtime);
    const digest = aggregateStatus(facts);
    const activeRef = facts.localContext.ok
      ? facts.localContext.context.activeChange?.workItemRef
      : undefined;
    const reviewSeats =
      activeRef !== undefined && runtime.readReviewSeats !== undefined
        ? runtime.readReviewSeats(activeRef)
        : undefined;
    const reviewSubstitutions =
      reviewSeats !== undefined && reviewSeats.ok ? reviewSeats.rounds : [];
    if (reviewSubstitutions.length === 0) return { data: digest };
    return { data: { ...digest, reviewSubstitutions } };
  },
});
