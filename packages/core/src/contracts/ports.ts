/**
 * The v1 primitive port contracts (F-1, DM-1–DM-8).
 *
 * Runtime-neutral by construction: this module declares types only — no
 * functions, I/O, ambient environment, clock, or randomness. The contracts are
 * keyed by the primitive catalogue's globally unique PascalCase names; no
 * numeric identifiers and no provider-specific behaviour enter this tier.
 *
 * Selection is bounded to the catalogue's adapter-interaction rows typed at M0.
 * Primitives outside that set (harness, queue/scheduling, state/audit, and the
 * non-adapter context rows) belong to their owning stories.
 */
import type { AdapterCapabilityDeclaration } from "./adapter-capabilities.js";
import type { CredentialReference } from "./credentials.js";
import type { ProductTreeEntry } from "./product-tree.js";

/** The provider class an external system instance represents (DM-1). */
export type ExternalSystemKind = "tracker" | "vcs" | "ci";

/**
 * How an adapter authenticates against an external system.
 *
 * A credential-bearing method references a declared credential reference; it
 * never carries inline secret material.
 */
export type ExternalSystemAuthMethod =
  | { readonly mechanism: "credential-reference"; readonly reference: CredentialReference }
  | { readonly mechanism: "anonymous" };

/** A configured tracker, VCS, or CI instance (DM-1). */
export type ExternalSystemInstance = {
  readonly instanceName: string;
  readonly systemKind: ExternalSystemKind;
  readonly baseUrl: string;
  readonly authMethod: ExternalSystemAuthMethod;
};

/** An adapter's typed declaration shell (DM-2). */
export type AdapterContract = {
  readonly adapterName: string;
  readonly systemKind: ExternalSystemKind;
  readonly capabilities: AdapterCapabilityDeclaration;
};

/** A provider-qualified entity identity: the provider's name plus its own id. */
export type ProviderQualifiedIdentity = {
  readonly systemName: string;
  readonly entityId: string;
};

/** The delivery-state alias a native workflow status maps onto (DM-4). */
export type DeliveryStateAlias =
  | "backlog"
  | "ready"
  | "in-progress"
  | "in-review"
  | "done"
  | "canceled";

/** How a transition is performed on the provider (DM-4). */
export type WorkflowTransitionMechanism =
  | "api-transition"
  | "field-update"
  | "label-swap"
  | "manual";

/** One native-status to delivery-state mapping (DM-4). */
export type WorkflowStateMapping = {
  readonly nativeStatus: string;
  readonly deliveryState: DeliveryStateAlias;
  readonly transitionMechanism: WorkflowTransitionMechanism;
};

/** The provider's native status to delivery-state alias map (DM-4). */
export type WorkflowMap = {
  readonly systemName: string;
  readonly states: readonly WorkflowStateMapping[];
};

/** The closed set of typed work-item relation kinds (DM-5). */
export type WorkItemRelationKind = "parent" | "child" | "blocks" | "blocked-by" | "relates-to";

/** One typed work-item relation (DM-5). */
export type WorkItemRelation = {
  readonly relationKind: WorkItemRelationKind;
  readonly target: ProviderQualifiedIdentity;
};

/** A normalized work-item status (DM-3). */
export type WorkItemStatus = {
  readonly nativeStatus: string;
  readonly deliveryState: DeliveryStateAlias;
};

/** A normalized work-item comment (DM-3). */
export type WorkItemComment = {
  readonly commentId: string;
  readonly authorAccount: string;
  readonly body: string;
};

/**
 * A normalized ticket (DM-3).
 *
 * Absence semantics are uniform across the optional fields (ADR-0004,
 * ADR-0006): an absent field means the provider did not supply the signal, so
 * the value is unknown — it is never derived, fabricated, or collapsed into an
 * empty set.
 */
export type WorkItem = {
  readonly identity: ProviderQualifiedIdentity;
  readonly title: string;
  readonly status: WorkItemStatus;
  readonly labels: readonly string[];
  readonly assignee?: string;
  readonly relations: readonly WorkItemRelation[];
  /**
   * The provider-asserted comment set. Absent = the comment set is unknown
   * (omitted by the provider for permission/paging causes, or not fetched);
   * present — including an explicitly empty array — = the provider-asserted set
   * (ADR-0006).
   */
  readonly comments?: readonly WorkItemComment[];
  /**
   * The provider-native milestone title copied verbatim. Absent = the provider
   * did not supply a milestone (unknown), never fabricated (DM-13, DEC-14).
   */
  readonly milestone?: string;
  /**
   * The provider-native last-modified timestamp, copied verbatim as an
   * ISO-8601 UTC string. Absent = activity is unknown, never "no activity"
   * (ADR-0004; GH-188 OQ-E).
   */
  readonly updatedAt?: string;
};

/** A delivery request's review state (DM-6). */
export type DeliveryRequestReviewState =
  | "draft"
  | "open"
  | "changes-requested"
  | "approved"
  | "merged"
  | "closed";

/** One review thread on a delivery request (DM-6). */
export type DeliveryThread = {
  readonly threadId: string;
  readonly resolved: boolean;
  readonly commentCount: number;
  /** The root comment author's login when the provider exposes it. */
  readonly authorLogin?: string;
  /** The normalized root-author kind; absent means unknown (fail closed). */
  readonly authorKind?: "human" | "non-human" | "unknown";
  /** The provider's author-association value when exposed. */
  readonly authorAssociation?: string;
};

/** A delivery request's deterministic mergeability state (GH-178 DM-7). */
export type DeliveryRequestMergeableState =
  | "mergeable"
  | "conflicting"
  | "not-mergeable"
  | "unknown";

/**
 * A delivery request (PR/MR) view (DM-6).
 *
 * The four gate facts are additive and optional. Absence means unknown: it is
 * never mergeable, never zero, and never a non-empty change surface.
 */
export type DeliveryRequest = {
  readonly identity: ProviderQualifiedIdentity;
  readonly sourceRef: string;
  readonly targetRef: string;
  readonly reviewState: DeliveryRequestReviewState;
  readonly threads: readonly DeliveryThread[];
  /**
   * The provider-resolved merged head commit, copied verbatim. Absent = the
   * provider did not supply the signal (unknown), never an empty or derived
   * value (DM-8, ADR-0004).
   */
  readonly headSha?: string;
  /** The full source-ref commit SHA at read time; absent means unknown. */
  /** The full source-ref commit SHA at read time; absent means unknown. */
  readonly sourceHeadSha?: string;
  /** The provider-asserted mergeability; absent/null means unknown. */
  readonly mergeableState?: DeliveryRequestMergeableState;
  /** The provider-asserted commit count; absent/non-finite/negative means unknown. */
  readonly commitCount?: number;
  /** The provider-asserted changed-file count; absent/non-finite/negative means unknown. */
  readonly changedFileCount?: number;
  /**
   * The provider-asserted request title, copied verbatim (DM-1).
   *
   * One additive optional field: absent means unknown and is never derived from
   * a ref, an identity, or any other signal. It participates only in the
   * crafted landing subject.
   */
  readonly title?: string;
  /** The provider-asserted request URL, copied verbatim when supplied. */
  readonly requestUrl?: string;
  /** The provider-asserted merge instant, copied verbatim when supplied. */
  readonly mergedAt?: string;
  /** The provider-asserted base commit SHA, copied verbatim when supplied. */
  readonly baseSha?: string;
  /** The provider-asserted landing commit SHA, copied verbatim when supplied. */
  readonly mergeCommitSha?: string;
};

/** A pipeline job state (DM-7). */
export type PipelineJobState =
  | "queued"
  | "running"
  | "succeeded"
  | "failed"
  | "canceled"
  | "skipped";

/** One pipeline job (DM-7). */
export type PipelineJob = {
  readonly jobName: string;
  readonly jobState: PipelineJobState;
  /**
   * The provider-asserted start timestamp, copied verbatim. Absent = the
   * provider did not assert it (unknown), never derived or defaulted (DM-2).
   */
  readonly startedAt?: string;
  /**
   * The provider-asserted completion timestamp, copied verbatim. Absent = the
   * run has not completed or the provider omitted it; never derived (DM-2).
   */
  readonly completedAt?: string;
};

/** A pointer to pipeline trace evidence — never a bare status colour (DM-7). */
export type TraceEvidenceRef = {
  readonly evidenceName: string;
  readonly location: string;
};

/** Pipeline, job, and trace evidence (DM-7). */
export type PipelineRun = {
  readonly identity: ProviderQualifiedIdentity;
  readonly pipelineName: string;
  readonly jobs: readonly PipelineJob[];
  readonly traceEvidence: readonly TraceEvidenceRef[];
};

/** A bounded retry backoff strategy (DM-8). */
export type RetryBackoff = "none" | "linear" | "exponential";

/**
 * A retry policy for a known-safe operation (DM-8).
 *
 * Only known-safe retries are representable: an unsafe write carries no retry
 * policy at all rather than an empty or permissive one.
 */
export type RetryPolicy = {
  readonly maxAttempts: number;
  readonly backoff: RetryBackoff;
};

/** A key that makes an external write safely retryable (DM-8). */
export type IdempotencyKey = {
  readonly keyValue: string;
  readonly scope: string;
};

/**
 * The closed landing strategy set (DM-1).
 *
 * Squash is the only representable strategy: force, branch-protection bypass,
 * auto-merge, merge queues, rebase, and merge-commit strategies are absent from
 * the type rather than rejected at runtime.
 */
export type DeliveryRequestLandingStrategy = "squash";

/** The canonical argument shape of the `merge-delivery-request` operation (DM-1). */
export type MergeDeliveryRequestInput = {
  /** The delivery request to land (the provider's request identity). */
  readonly deliveryRequest: ProviderQualifiedIdentity;
  readonly strategy: DeliveryRequestLandingStrategy;
  /** The crafted squash commit title, transmitted verbatim when supplied. */
  readonly commitTitle?: string;
  /** The crafted squash commit message, transmitted verbatim when supplied. */
  readonly commitMessage?: string;
  /** The optional expected-head guard; a mismatch refuses the landing. */
  readonly expectedHeadSha?: string;
};

/**
 * The landing outcome (DM-1).
 *
 * The landing commit identity is present only when the provider supplied it:
 * absence is unknown, never derived from a local commit or a branch head.
 */
export type MergeDeliveryRequestOutcome = {
  readonly merged: true;
  readonly mergeCommitSha?: string;
};

/**
 * The status class of a parsed provider landing response (GH-493 API-03).
 *
 * `definite` is a 4xx response (401/403 keep their separate credential
 * identity at the seam); `indeterminate` is every other class — a 2xx without
 * merged truth, a 5xx, or no status at all — and is recorded as
 * `landing-unverified`.
 */
export type MergeLandingStatusClass = "definite" | "indeterminate";

/**
 * The observed milestone record state (GH-349 DM-9, API-4).
 *
 * `unknown` is the provider asserting no state: it is never coerced to `open`
 * and never to `closed` (NFR-5).
 */
export type MilestoneState = "open" | "closed" | "unknown";

/** One item attached to a milestone, with its normalized delivery state. */
export type MilestoneAttachedItem = {
  readonly identity: ProviderQualifiedIdentity;
  readonly deliveryState: DeliveryStateAlias;
};

/**
 * The bounded provider-neutral milestone observation (GH-349 API-4, DM-9).
 *
 * The attached set is ONE provider page at the declared page size; the
 * truncation marker is the decisive fact that the full set was not observed.
 * Its absence means the page was complete. `cap` is the page size the page was
 * read at, and `omitted` counts the attached items the provider reported beyond
 * that page.
 */
export type MilestoneObservationTruncation = {
  readonly truncated: boolean;
  readonly omitted: number;
  readonly cap: number;
};

/** The provider-neutral milestone record the bounded read returns (DM-9). */
export type MilestoneRecord = {
  readonly identity: ProviderQualifiedIdentity;
  /** The provider-asserted title, verbatim; absent means unknown. */
  readonly title?: string;
  readonly state: MilestoneState;
  /** The attached items observed in the one bounded page. */
  readonly attachedItems: readonly MilestoneAttachedItem[];
  /** Present only when the one page could not observe the whole set. */
  readonly truncation?: MilestoneObservationTruncation;
};

/**
 * The bounded milestone read outcome (GH-349 API-4).
 *
 * Absent surface is not this type: an adapter that has no milestone read simply
 * does not compose one. `unavailable` means the surface exists but the read did
 * not answer; it is never an empty observed set (NFR-5).
 */
export type MilestoneReadObservation =
  | { readonly observation: "observed"; readonly value: MilestoneRecord }
  | { readonly observation: "unavailable" }
  | { readonly observation: "invalid"; readonly detail: string };

/**
 * The resolved change-folder target of one typed write (GH-434 F-4, DM-1).
 *
 * Resolution is one month scan of the changes root: the folder and the
 * open-items file it owns. A refusal is classified, never a created folder.
 */
export type ChangeStoreLocation =
  | { readonly ok: true; readonly folder: string; readonly file: string }
  | {
      readonly ok: false;
      readonly code: "capsule.folder-absent" | "capsule.folder-ambiguous";
      readonly detail: string;
    };

/**
 * The change-store seam the write transaction consumes (GH-434 F-4).
 *
 * `writeAtomic` writes a same-directory temporary and renames it over the
 * target, so the rename is the only visibility step; `restore` puts the previous
 * bytes back when the optional state event or the commit refuses.
 */
export type ChangeStorePort = {
  readonly resolve: (changeRef: string) => ChangeStoreLocation;
  readonly read: (file: string) => string | undefined;
  readonly committedBlob: (file: string) => string | undefined;
  readonly writeAtomic: (file: string, bytes: string) => void;
  readonly restore: (file: string, bytes: string | undefined) => void;
};

/**
 * The contract file store: the store port plus the folder listing the legacy
 * check and the classification's replay read need (GH-435 AC-F7-4).
 */
export type ContractFileStore = ChangeStorePort & {
  readonly listFolder: (folder: string) => readonly string[];
};

/** The per-change lock seam; the lock lives outside the change folder (DEC-3). */ export type ChangeLockPort =
  {
    /** Atomically create the lock file; false when another writer holds it. */
    readonly tryAcquire: (path: string) => boolean;
    /** The held lock's age in milliseconds, or undefined when it is absent. */
    readonly ageMs: (path: string) => number | undefined;
    readonly release: (path: string) => void;
  };

/** The commit the transaction hands the delivered primitive (AC-F4-1). */
export type ChangeCommitRequest = {
  readonly files: readonly string[];
  readonly subject: string;
  readonly body?: string;
};

/** The repository seam: the delivered commit primitive, never a shell-out. */
export type ChangeRepositoryPort = {
  readonly commit: (
    request: ChangeCommitRequest,
  ) => Promise<
    | { readonly ok: true; readonly sha: string }
    | { readonly ok: false; readonly code: string; readonly detail: string }
  >;
};

/** The injected clock the transaction stamps writes with. */
export type ChangeClockPort = {
  readonly nowIso: () => string;
};

/** The closed tree-read refusal codes (GH-520 PH-02, API-2). */
export const TREE_READ_REFUSAL_CODES = [
  "tree.invalid-commit",
  "tree.read-failed",
  "tree.oversized",
  "tree.malformed",
] as const;

/** One tree-read refusal code. */
export type TreeReadRefusalCode = (typeof TREE_READ_REFUSAL_CODES)[number];

/** One bounded tree-read request: one commit, no path filter and no walk. */
export type TreeReadRequest = {
  readonly commitSha: string;
};

/** The bounded tree read: the entries or one classified refusal. */
export type TreeReadResult =
  | {
      readonly ok: true;
      readonly entries: readonly ProductTreeEntry[];
      readonly truncated: false;
    }
  | {
      readonly ok: false;
      readonly code: TreeReadRefusalCode;
      readonly detail: string;
    };

/** The injected tree read port: one bounded committed-tree read per request. */
export type TreeReadPort = {
  readonly readTree: (request: TreeReadRequest) => Promise<TreeReadResult>;
};

/** One tagger identity for an annotated archive tag (GH-546 DEC-04). */
export type ArchiveTagTagger = {
  readonly name: string;
  readonly email: string;
  readonly date?: string;
};

/** The canonical input of the closed `archive-tag` adapter operation (GH-546). */
export type ArchiveTagInput = {
  readonly tagName: string;
  readonly targetSha: string;
  readonly message: string;
  readonly tagger: ArchiveTagTagger;
};

/** The closed archive-tag read-back outcomes (GH-546 DEC-04). */
export const ARCHIVE_TAG_OUTCOMES = ["created", "already-present", "conflict"] as const;
export type ArchiveTagOutcome = (typeof ARCHIVE_TAG_OUTCOMES)[number];

/** One verified archive-tag outcome. */
export type ArchiveTagResult = {
  readonly outcome: ArchiveTagOutcome;
  readonly tagName: string;
  readonly targetSha: string;
  readonly tagObjectSha?: string;
  readonly message?: string;
};

/**
 * The bounded backfill discovery page size (GH-546 DEC-07, GH-672 DEC-01).
 *
 * 25 requests per page over at most 40 pages preserves the 1000-item
 * discovery window (25 * 40) while keeping each closed pull-request page
 * under the GitHub CLI transport response cap `GITHUB_CLI_MAX_OUTPUT_BYTES`
 * (1 MiB, 1,048,576 bytes): the worst measured 100-item page (2,688,964
 * bytes) scales to about 672,241 bytes at 25 per page.
 */
export const ARCHIVE_BACKFILL_PAGE_SIZE = 25 as const;

/** The bounded backfill discovery page cap: at most forty pages / 1000 items. */
export const ARCHIVE_BACKFILL_MAX_PAGES = 40 as const;

/** One provider-neutral landed request returned by backfill discovery. */
export type LandedRequest = {
  readonly changeRef?: string;
  readonly requestId?: string;
  readonly requestUrl?: string;
  readonly mergedHeadSha?: string;
  readonly mergedAt: string;
  readonly baseRef?: string;
  readonly baseSha?: string;
  readonly sourceBranch?: string;
  readonly title?: string;
  readonly mergeCommitSha?: string;
  readonly commitCount?: number;
};

/** One bounded page of landed requests. */
export type LandedRequestPage = {
  readonly items: readonly LandedRequest[];
  readonly page: number;
  readonly nextPage?: number;
  readonly truncated: boolean;
};

/** One bounded discovery query. */
export type LandedRequestDiscoveryQuery = {
  readonly since: string;
  readonly page: number;
  readonly perPage: number;
};

/** The non-closed discovery result envelope. */
export type LandedRequestDiscoveryResult =
  | { readonly ok: true; readonly value: LandedRequestPage }
  | { readonly ok: false; readonly code: string; readonly detail: string };

/**
 * The non-closed host discovery seam for `archive backfill` (GH-546 DEC-07).
 * It is deliberately outside ADAPTER_OPERATIONS.
 */
export type LandedRequestDiscoveryPort = {
  readonly listLandedRequestsSince: (
    query: LandedRequestDiscoveryQuery,
  ) => Promise<LandedRequestDiscoveryResult>;
};

/**
 * The bounded landed-diff read query (GH-442 DEC-03): one name-status
 * changed-path read over the landed range from `base` to `head`.
 */
export type LandedDiffQuery = {
  readonly base: string;
  readonly head: string;
};

/**
 * The non-closed landed-diff read envelope (GH-442 DEC-03): the listed changed
 * paths beside the counted omission beyond
 * `RETRO_CONFLICT_AUDIT_MAX_DIFF_PATHS`. An unresolvable range is the
 * classified refusal, never a fabricated empty set.
 */
export type LandedDiffRead =
  | {
      readonly ok: true;
      readonly paths: readonly string[];
      readonly diffPathsOmitted: number;
    }
  | { readonly ok: false; readonly code: string; readonly detail: string };

/**
 * The non-closed host landed-diff read seam for the conflict audit (GH-442
 * DEC-03). It is deliberately outside ADAPTER_OPERATIONS and lists at most
 * `RETRO_CONFLICT_AUDIT_MAX_DIFF_PATHS` paths per read.
 */
export type LandedDiffReadPort = {
  readonly readLandedDiff: (query: LandedDiffQuery) => Promise<LandedDiffRead>;
};
