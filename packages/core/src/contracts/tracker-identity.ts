/**
 * Multi-tracker composition and identity vocabulary (GH-340 API-1).
 *
 * Runtime-neutral by construction: constants, closed vocabularies and types
 * only. The per-product `integrations` block is data only — a credential role
 * string, never credential material, a source key or a host approval — and the
 * work-item carrier grammar is additive beside legacy PREFIX-N references. No
 * state record kind, schema id or payload schema constant is declared here.
 */

/** The closed product integration kinds a product may declare. */
export const PRODUCT_INTEGRATION_KINDS = ["jira", "github", "gitlab"] as const;
export type ProductIntegrationKind = (typeof PRODUCT_INTEGRATION_KINDS)[number];

/** The closed work-item tracker kinds (code-host `gitlab` is not a backlog tracker). */
export const TRACKER_KINDS = ["github", "jira"] as const;
export type TrackerKind = (typeof TRACKER_KINDS)[number];

/** The closed routing and identity refusal codes (zero provider calls on every refusal). */
export const TRACKER_ROUTING_ERROR_CODES = [
  "tracker.ambiguous",
  "tracker.binding-missing",
  "tracker.membership-unauthorized",
  "tracker.identity-invalid",
  "tracker.transfer-ambiguous",
] as const;
export type TrackerRoutingErrorCode = (typeof TRACKER_ROUTING_ERROR_CODES)[number];

/** The closed backlog operation vocabulary reads and writes route over. */
export const TRACKER_BACKLOG_OPERATIONS = ["read", "write"] as const;
export type TrackerBacklogOperation = (typeof TRACKER_BACKLOG_OPERATIONS)[number];

/** One declared Jira integration coordinate: site, projects and optional role request. */
export type JiraProductIntegration = {
  readonly site: string;
  readonly projects: readonly string[];
  readonly credential?: string;
};

/** One declared code-host integration coordinate (GitHub and GitLab). */
export type CodeHostProductIntegration = {
  readonly host: string;
  readonly owner: string;
  readonly repos: readonly string[];
  readonly credential?: string;
};

export type GitHubProductIntegration = CodeHostProductIntegration;
export type GitLabProductIntegration = CodeHostProductIntegration;

/** The optional per-product integrations block. Composition is per product, never per member. */
export type ProductIntegrations = {
  readonly jira?: JiraProductIntegration;
  readonly github?: GitHubProductIntegration;
  readonly gitlab?: GitLabProductIntegration;
};

/** One pure integration-validation refusal naming the dotted field. */
export type ProductIntegrationValidationFailure = {
  readonly ok: false;
  readonly code: "projects.config-invalid";
  readonly field: string;
  readonly message: string;
};

export type ProductIntegrationValidation =
  | { readonly ok: true; readonly value: ProductIntegrations }
  | ProductIntegrationValidationFailure;

/** A duplicate product/legacy-config coordinate refusal is a typed ambiguity. */
export type ProductIntegrationAmbiguity =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly code: "tracker.ambiguous";
      readonly field: string;
      readonly message: string;
    };

/** The legacy repository-committed `integrations.<kind>` coordinate shape. */
export type LegacyIntegrationCoordinate = {
  readonly host: string;
  readonly credential?: string;
};
export type LegacyIntegrationCoordinates = Readonly<Record<string, LegacyIntegrationCoordinate>>;

/** The host-layer pinned membership document schema and artifact name. */
export const PRODUCT_MEMBERSHIPS_CONFIG_SCHEMA = "delivery.products.memberships.v1" as const;
export const PRODUCT_MEMBERSHIPS_CONFIG_ARTIFACT_NAME = "product-memberships.yaml" as const;
export const MEMBERSHIP_REVISION_DIGEST_PATTERN = /^[0-9a-f]{64}$/u;

/** The additive work-item reference carrier patterns. */
export const QUALIFIED_JIRA_REF_PATTERN = /^jira:([A-Z][A-Z0-9]*-[0-9]+)$/u;
export const QUALIFIED_GITHUB_REF_PATTERN =
  /^github:([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)#([0-9]+)$/u;
export const LEGACY_WORK_ITEM_REF_PATTERN = /^([A-Z][A-Z0-9]*)-([0-9]+)$/u;
export const JIRA_PROJECT_KEY_PATTERN = /^[A-Z][A-Z0-9]*$/u;

/** One tracker container coordinate: kind, host/site and scope (project key or owner/repo). */
export type TrackerContainer = {
  readonly kind: TrackerKind;
  readonly host: string;
  readonly scope: string;
};

/** One logical repository identity from the pinned membership revision (never clone identity). */
export type RepositoryIdentity = {
  readonly repositoryId: string;
  readonly name: string;
  readonly roots: readonly string[];
  readonly cloneKeys: readonly string[];
};

/** One pinned authorized membership revision snapshot for one product. */
export type MembershipRevisionSnapshot = {
  readonly productKey: string;
  readonly revision: string;
  readonly authorized: boolean;
  readonly repositories: readonly RepositoryIdentity[];
  readonly integrations: ProductIntegrations;
};

/** The logical issue identity: repository identity + tracker container + numeric issue ID. */
export type IssueIdentity = {
  readonly repositoryId: string;
  readonly container: TrackerContainer;
  readonly issueNumber: number;
};

/** The resolved tracker identity recorded additively on events and history. */
export type TrackerIdentity = {
  readonly kind: TrackerKind;
  readonly host: string;
  readonly scope: string;
  readonly repositoryId: string;
};

/** One parsed work-item reference carrier. */
export type ParsedTrackerRef =
  | {
      readonly ok: true;
      readonly kind: "jira";
      readonly issueKey: string;
      readonly projectKey: string;
      readonly issueNumber: number;
    }
  | {
      readonly ok: true;
      readonly kind: "github";
      readonly owner: string;
      readonly repo: string;
      readonly issueNumber: number;
    }
  | {
      readonly ok: true;
      readonly kind: "legacy";
      readonly issueKey: string;
      readonly prefix: string;
      readonly issueNumber: number;
    };

export type TrackerRoutingError = {
  readonly code: TrackerRoutingErrorCode;
  readonly field: string;
  readonly message: string;
};

export type TrackerRefParseResult =
  | ParsedTrackerRef
  | { readonly ok: false; readonly error: TrackerRoutingError };

export type TrackerWorkItemResolution =
  | {
      readonly ok: true;
      readonly tracker: TrackerIdentity;
      readonly repository: RepositoryIdentity;
      readonly container: TrackerContainer;
      readonly issueNumber: number;
      readonly issueIdentity: IssueIdentity;
      readonly credentialRole: string;
    }
  | { readonly ok: false; readonly error: TrackerRoutingError };

export type TrackerTransferPlan =
  | {
      readonly ok: true;
      readonly sourceTrackerIdentity: TrackerIdentity;
      readonly targetTrackerIdentity: TrackerIdentity;
      readonly issueNumber: number;
    }
  | { readonly ok: false; readonly error: TrackerRoutingError };

export type TrackerOperationRoute = {
  readonly adapter: "github-issues" | "jira-backlog";
  readonly operation: TrackerBacklogOperation;
  readonly tracker: TrackerIdentity;
  readonly repository: RepositoryIdentity;
  readonly container: TrackerContainer;
  readonly issueNumber: number;
  readonly issueIdentity: IssueIdentity;
  readonly credentialRole: string;
};

export type TrackerOperationResult =
  | { readonly ok: true; readonly route: TrackerOperationRoute }
  | { readonly ok: false; readonly error: TrackerRoutingError };

export type MembershipDocumentValidation =
  | { readonly ok: true; readonly value: readonly MembershipRevisionSnapshot[] }
  | {
      readonly ok: false;
      readonly code: "tracker.membership-unauthorized";
      readonly field: string;
      readonly message: string;
    };
