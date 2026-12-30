/**
 * Multi-tracker composition and identity vocabulary (GH-340 API-1).
 *
 * Runtime-neutral by construction: constants, closed vocabularies, types and
 * the pure integration/membership validation and digest model. The per-product
 * `integrations` block is data only — a credential role string, never
 * credential material, a source key or a host approval — and the work-item
 * carrier grammar is additive beside legacy PREFIX-N references. No state
 * record kind, schema id or payload schema constant is declared here.
 */
import { sha256Hex } from "./capsule.js";
import { DEFAULT_CREDENTIAL_PROFILE_ROLE } from "./credentials.js";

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

/** The host-layer pinned membership document id and artifact name. */
export const PRODUCT_MEMBERSHIPS_DOCUMENT_ID = "delivery.products.memberships.v1" as const;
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
      readonly jiraProjectKey: string;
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

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const nonEmpty = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;

const canonicalJson = (value: unknown): string => {
  if (value === null) return "null";
  if (Array.isArray(value)) return `[${value.map((entry) => canonicalJson(entry)).join(",")}]`;
  if (isRecord(value)) {
    const keys = Object.keys(value)
      .filter((key) => value[key] !== undefined)
      .sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(",")}}`;
  }
  if (value === undefined) return "null";
  return JSON.stringify(value) ?? "null";
};

const integrationFailure = (
  field: string,
  message: string,
): ProductIntegrationValidationFailure => ({
  ok: false,
  code: "projects.config-invalid",
  field,
  message,
});

const validateStringList = (
  value: unknown,
  field: string,
  pattern?: RegExp,
):
  | { readonly ok: true; readonly value: string[] }
  | { readonly ok: false; readonly message: string } => {
  if (!Array.isArray(value) || value.length === 0) {
    return { ok: false, message: `${field} must be a non-empty list` };
  }
  const seen = new Set<string>();
  const items: string[] = [];
  for (const entry of value) {
    if (!nonEmpty(entry))
      return { ok: false, message: `${field} entries must be non-empty strings` };
    if (pattern !== undefined && !pattern.test(entry)) {
      return {
        ok: false,
        message: `${field} entry "${entry}" does not match the declared grammar`,
      };
    }
    if (seen.has(entry))
      return { ok: false, message: `${field} declares duplicate entry "${entry}"` };
    seen.add(entry);
    items.push(entry);
  }
  return { ok: true, value: items };
};

const validateUnknownFields = (
  raw: Record<string, unknown>,
  allowed: readonly string[],
  path: string,
): ProductIntegrationValidationFailure | undefined => {
  for (const key of Object.keys(raw)) {
    if (!allowed.includes(key)) {
      return integrationFailure(`${path}.${key}`, `${path}.${key} is not a declared field`);
    }
  }
  return undefined;
};

const validateJiraIntegration = (
  raw: unknown,
  path: string,
):
  | { readonly ok: true; readonly value: JiraProductIntegration }
  | ProductIntegrationValidationFailure => {
  if (!isRecord(raw)) return integrationFailure(path, `${path} must be a mapping`);
  const unknown = validateUnknownFields(raw, ["site", "projects", "credential"], path);
  if (unknown !== undefined) return unknown;
  const site = raw.site;
  if (!nonEmpty(site))
    return integrationFailure(`${path}.site`, `${path}.site must be a non-empty site`);
  const projects = validateStringList(raw.projects, `${path}.projects`, JIRA_PROJECT_KEY_PATTERN);
  if (!projects.ok) return integrationFailure(`${path}.projects`, projects.message);
  const credential = raw.credential;
  if (credential !== undefined && !nonEmpty(credential)) {
    return integrationFailure(
      `${path}.credential`,
      `${path}.credential must be a non-empty profile role`,
    );
  }
  return {
    ok: true,
    value: {
      site,
      projects: projects.value,
      ...(credential === undefined ? {} : { credential }),
    },
  };
};

const validateCodeHostIntegration = (
  raw: unknown,
  path: string,
):
  | { readonly ok: true; readonly value: CodeHostProductIntegration }
  | ProductIntegrationValidationFailure => {
  if (!isRecord(raw)) return integrationFailure(path, `${path} must be a mapping`);
  const unknown = validateUnknownFields(raw, ["host", "owner", "repos", "credential"], path);
  if (unknown !== undefined) return unknown;
  const host = raw.host;
  if (!nonEmpty(host))
    return integrationFailure(`${path}.host`, `${path}.host must be a non-empty host`);
  const owner = raw.owner;
  if (!nonEmpty(owner))
    return integrationFailure(`${path}.owner`, `${path}.owner must be non-empty`);
  const repos = validateStringList(raw.repos, `${path}.repos`);
  if (!repos.ok) return integrationFailure(`${path}.repos`, repos.message);
  const credential = raw.credential;
  if (credential !== undefined && !nonEmpty(credential)) {
    return integrationFailure(
      `${path}.credential`,
      `${path}.credential must be a non-empty profile role`,
    );
  }
  return {
    ok: true,
    value: {
      host,
      owner,
      repos: repos.value,
      ...(credential === undefined ? {} : { credential }),
    },
  };
};

/**
 * Validate the optional per-product `integrations` block strictly: closed
 * kinds and fields only, non-empty coordinates, unique projects/repos, and a
 * credential role string that never carries material, a source or approval.
 */
export const validateProductIntegrations = (
  value: unknown,
  pathPrefix = "integrations",
): ProductIntegrationValidation => {
  if (value === undefined) return { ok: true, value: {} };
  if (!isRecord(value)) return integrationFailure(pathPrefix, `${pathPrefix} must be a mapping`);
  for (const kind of Object.keys(value)) {
    if (!(PRODUCT_INTEGRATION_KINDS as readonly string[]).includes(kind)) {
      return integrationFailure(
        `${pathPrefix}.${kind}`,
        `${pathPrefix}.${kind} is not a declared integration kind`,
      );
    }
  }
  const result: {
    jira?: JiraProductIntegration;
    github?: CodeHostProductIntegration;
    gitlab?: CodeHostProductIntegration;
  } = {};
  if (Object.hasOwn(value, "jira")) {
    const jira = validateJiraIntegration(value.jira, `${pathPrefix}.jira`);
    if (!jira.ok) return jira;
    result.jira = jira.value;
  }
  for (const kind of ["github", "gitlab"] as const) {
    if (!Object.hasOwn(value, kind)) continue;
    const codeHost = validateCodeHostIntegration(value[kind], `${pathPrefix}.${kind}`);
    if (!codeHost.ok) return codeHost;
    if (kind === "github") result.github = codeHost.value;
    else result.gitlab = codeHost.value;
  }
  return { ok: true, value: result };
};

/**
 * Refuse a differing duplicate coordinate or role between the per-product
 * manifest integrations and the legacy `integrations.<kind>` config branch.
 */
export const detectProductIntegrationLegacyAmbiguity = (
  product: ProductIntegrations,
  legacy: LegacyIntegrationCoordinates,
): ProductIntegrationAmbiguity => {
  const ambiguous = (field: string, message: string): ProductIntegrationAmbiguity => ({
    ok: false,
    code: "tracker.ambiguous",
    field,
    message,
  });
  for (const kind of PRODUCT_INTEGRATION_KINDS) {
    const legacyCoordinate = legacy[kind];
    if (legacyCoordinate === undefined) continue;
    const productHost =
      kind === "jira"
        ? product.jira?.site
        : kind === "github"
          ? product.github?.host
          : product.gitlab?.host;
    if (productHost === undefined) continue;
    if (productHost !== legacyCoordinate.host) {
      const field = kind === "jira" ? "integrations.jira.site" : `integrations.${kind}.host`;
      return ambiguous(
        field,
        `${field} conflicts with the legacy config integrations branch host "${legacyCoordinate.host}"`,
      );
    }
    const productRole =
      kind === "jira"
        ? product.jira?.credential
        : kind === "github"
          ? product.github?.credential
          : product.gitlab?.credential;
    if (
      (productRole ?? DEFAULT_CREDENTIAL_PROFILE_ROLE) !==
      (legacyCoordinate.credential ?? DEFAULT_CREDENTIAL_PROFILE_ROLE)
    ) {
      return ambiguous(
        `integrations.${kind}.credential`,
        `integrations.${kind}.credential conflicts with the legacy config integrations branch role`,
      );
    }
  }
  return { ok: true };
};

const membershipFailure = (
  field: string,
  message: string,
): {
  readonly ok: false;
  readonly code: "tracker.membership-unauthorized";
  readonly field: string;
  readonly message: string;
} => ({
  ok: false,
  code: "tracker.membership-unauthorized",
  field,
  message,
});

const parseRepositoryIdentity = (
  raw: unknown,
  path: string,
):
  | { readonly ok: true; readonly value: RepositoryIdentity }
  | { readonly ok: false; readonly message: string } => {
  if (!isRecord(raw)) return { ok: false, message: `${path} must be a mapping` };
  for (const key of Object.keys(raw)) {
    if (!["repositoryId", "name", "roots", "cloneKeys"].includes(key)) {
      return { ok: false, message: `${path}.${key} is not a declared field` };
    }
  }
  if (!nonEmpty(raw.repositoryId))
    return { ok: false, message: `${path}.repositoryId must be non-empty` };
  if (!nonEmpty(raw.name)) return { ok: false, message: `${path}.name must be non-empty` };
  const rootsRaw = raw.roots ?? [];
  if (!Array.isArray(rootsRaw) || !rootsRaw.every((entry) => nonEmpty(entry))) {
    return { ok: false, message: `${path}.roots must be a list of non-empty paths` };
  }
  const cloneKeysRaw = raw.cloneKeys ?? [];
  if (!Array.isArray(cloneKeysRaw) || !cloneKeysRaw.every((entry) => nonEmpty(entry))) {
    return { ok: false, message: `${path}.cloneKeys must be a list of non-empty clone keys` };
  }
  return {
    ok: true,
    value: {
      repositoryId: raw.repositoryId,
      name: raw.name,
      roots: rootsRaw,
      cloneKeys: cloneKeysRaw,
    },
  };
};

const parseSnapshotShape = (
  raw: unknown,
  path: string,
):
  | { readonly ok: true; readonly value: MembershipRevisionSnapshot }
  | { readonly ok: false; readonly field: string; readonly message: string } => {
  if (!isRecord(raw)) return { ok: false, field: path, message: `${path} must be a mapping` };
  for (const key of Object.keys(raw)) {
    if (!["productKey", "revision", "authorized", "repositories", "integrations"].includes(key)) {
      return {
        ok: false,
        field: `${path}.${key}`,
        message: `${path}.${key} is not a declared field`,
      };
    }
  }
  if (!nonEmpty(raw.productKey))
    return {
      ok: false,
      field: `${path}.productKey`,
      message: `${path}.productKey must be non-empty`,
    };
  if (typeof raw.revision !== "string" || !MEMBERSHIP_REVISION_DIGEST_PATTERN.test(raw.revision)) {
    return {
      ok: false,
      field: `${path}.revision`,
      message: `${path}.revision must be a 64-hex revision digest`,
    };
  }
  if (raw.authorized !== true) {
    return {
      ok: false,
      field: `${path}.authorized`,
      message: `${path}.authorized must be true: a membership revision is usable only when the worker authorized it`,
    };
  }
  if (!Array.isArray(raw.repositories)) {
    return {
      ok: false,
      field: `${path}.repositories`,
      message: `${path}.repositories must be a list`,
    };
  }
  const repositories: RepositoryIdentity[] = [];
  for (let index = 0; index < raw.repositories.length; index += 1) {
    const parsed = parseRepositoryIdentity(
      raw.repositories[index],
      `${path}.repositories[${index}]`,
    );
    if (!parsed.ok) return { ok: false, field: `${path}.repositories`, message: parsed.message };
    repositories.push(parsed.value);
  }
  const integrations = validateProductIntegrations(raw.integrations, `${path}.integrations`);
  if (!integrations.ok)
    return { ok: false, field: integrations.field, message: integrations.message };
  return {
    ok: true,
    value: {
      productKey: raw.productKey,
      revision: raw.revision,
      authorized: true,
      repositories,
      integrations: integrations.value,
    },
  };
};

/** Validate the host-layer `delivery.products.memberships.v1` document. */
export const validateProductMembershipsDocument = (
  document: unknown,
): MembershipDocumentValidation => {
  if (!isRecord(document))
    return membershipFailure("document", "the membership document is not a mapping");
  for (const key of Object.keys(document)) {
    if (key !== "schema" && key !== "memberships") {
      return membershipFailure(`document.${key}`, `document.${key} is not a declared field`);
    }
  }
  if (document.schema !== PRODUCT_MEMBERSHIPS_DOCUMENT_ID) {
    return membershipFailure("schema", `schema must be ${PRODUCT_MEMBERSHIPS_DOCUMENT_ID}`);
  }
  if (!Array.isArray(document.memberships)) {
    return membershipFailure("memberships", "memberships must be a list of pinned snapshots");
  }
  const snapshots: MembershipRevisionSnapshot[] = [];
  for (let index = 0; index < document.memberships.length; index += 1) {
    const parsed = parseSnapshotShape(document.memberships[index], `memberships[${index}]`);
    if (!parsed.ok) return membershipFailure(parsed.field, parsed.message);
    snapshots.push(parsed.value);
  }
  return { ok: true, value: snapshots };
};

/** Validate one pinned snapshot and, when a declaration is supplied, its digest and product key. */
export const validateMembershipRevisionSnapshot = (
  snapshot: unknown,
  declaration?: unknown,
):
  | {
      readonly ok: true;
      readonly value: MembershipRevisionSnapshot;
    }
  | {
      readonly ok: false;
      readonly code: "tracker.membership-unauthorized";
      readonly field: string;
      readonly message: string;
    } => {
  const parsed = parseSnapshotShape(snapshot, "snapshot");
  if (!parsed.ok) return membershipFailure(parsed.field, parsed.message);
  if (declaration === undefined) return { ok: true, value: parsed.value };
  if (!isRecord(declaration)) {
    return membershipFailure("declaration", "the product declaration is not a mapping");
  }
  if (
    typeof declaration.productKey === "string" &&
    declaration.productKey !== parsed.value.productKey
  ) {
    return membershipFailure(
      "snapshot.productKey",
      "the pinned membership snapshot productKey does not match the product declaration",
    );
  }
  const expected = computeMembershipRevisionDigest(declaration);
  if (parsed.value.revision !== expected) {
    return membershipFailure(
      "snapshot.revision",
      "the pinned membership revision digest does not match the product declaration",
    );
  }
  return { ok: true, value: parsed.value };
};

/** Canonical deterministic SHA-256 digest of the product declaration. */
export const computeMembershipRevisionDigest = (declaration: unknown): string =>
  sha256Hex(canonicalJson(declaration));
