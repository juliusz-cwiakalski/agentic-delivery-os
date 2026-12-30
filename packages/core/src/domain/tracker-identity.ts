/**
 * Pure tracker identity, integrations and routing model (GH-340 API-1).
 *
 * Runtime-neutral: no I/O, clock, randomness, provider call or state client.
 * Every refusal is typed from TRACKER_ROUTING_ERROR_CODES and resolves before
 * any adapter or provider could be called.
 */
import { DEFAULT_CREDENTIAL_PROFILE_ROLE } from "../contracts/credentials.js";
import {
  type CodeHostProductIntegration,
  type IssueIdentity,
  JIRA_PROJECT_KEY_PATTERN,
  type JiraProductIntegration,
  LEGACY_WORK_ITEM_REF_PATTERN,
  type LegacyIntegrationCoordinates,
  MEMBERSHIP_REVISION_DIGEST_PATTERN,
  type MembershipDocumentValidation,
  type MembershipRevisionSnapshot,
  type ParsedTrackerRef,
  PRODUCT_INTEGRATION_KINDS,
  PRODUCT_MEMBERSHIPS_CONFIG_SCHEMA,
  type ProductIntegrationAmbiguity,
  type ProductIntegrations,
  type ProductIntegrationValidation,
  type ProductIntegrationValidationFailure,
  QUALIFIED_GITHUB_REF_PATTERN,
  QUALIFIED_JIRA_REF_PATTERN,
  type RepositoryIdentity,
  TRACKER_BACKLOG_OPERATIONS,
  type TrackerContainer,
  type TrackerIdentity,
  type TrackerOperationResult,
  type TrackerRefParseResult,
  type TrackerRoutingError,
  type TrackerTransferPlan,
  type TrackerWorkItemResolution,
} from "../contracts/tracker-identity.js";
import { sha256Hex } from "./sha256.js";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const nonEmpty = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;

const normalizeRoot = (root: string): string => root.replace(/[\\/]+$/u, "");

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
  if (document.schema !== PRODUCT_MEMBERSHIPS_CONFIG_SCHEMA) {
    return membershipFailure("schema", `schema must be ${PRODUCT_MEMBERSHIPS_CONFIG_SCHEMA}`);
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

const identityError = (message: string, field = "ref"): TrackerRoutingError => ({
  code: "tracker.identity-invalid",
  field,
  message,
});

/** Parse one additive qualified carrier or unchanged legacy PREFIX-N reference. */
export const parseTrackerRef = (ref: unknown): TrackerRefParseResult => {
  if (typeof ref !== "string" || ref.length === 0) {
    return {
      ok: false,
      error: identityError("the work-item reference must be a non-empty string"),
    };
  }
  if (ref.startsWith("jira:")) {
    const match = QUALIFIED_JIRA_REF_PATTERN.exec(ref);
    if (match === null) {
      return { ok: false, error: identityError(`malformed or unsupported jira carrier "${ref}"`) };
    }
    const issueKey = match[1] ?? "";
    const projectKey = issueKey.slice(0, issueKey.lastIndexOf("-"));
    const issueNumber = Number(issueKey.slice(issueKey.lastIndexOf("-") + 1));
    if (!Number.isSafeInteger(issueNumber) || issueNumber <= 0) {
      return {
        ok: false,
        error: identityError(`the jira carrier "${ref}" carries no positive issue number`),
      };
    }
    return { ok: true, kind: "jira", issueKey, projectKey, issueNumber };
  }
  if (ref.startsWith("github:")) {
    const match = QUALIFIED_GITHUB_REF_PATTERN.exec(ref);
    if (match === null) {
      return { ok: false, error: identityError(`malformed github carrier "${ref}"`) };
    }
    const issueNumber = Number(match[3]);
    if (!Number.isSafeInteger(issueNumber) || issueNumber <= 0) {
      return {
        ok: false,
        error: identityError(`the github carrier "${ref}" carries no positive issue number`),
      };
    }
    return { ok: true, kind: "github", owner: match[1] ?? "", repo: match[2] ?? "", issueNumber };
  }
  if (/^[A-Za-z][A-Za-z0-9_-]*:/u.test(ref)) {
    return { ok: false, error: identityError(`unsupported tracker carrier "${ref}"`) };
  }
  const legacy = LEGACY_WORK_ITEM_REF_PATTERN.exec(ref);
  if (legacy === null) {
    return { ok: false, error: identityError(`malformed work-item reference "${ref}"`) };
  }
  const issueNumber = Number(legacy[2]);
  if (!Number.isSafeInteger(issueNumber) || issueNumber <= 0) {
    return {
      ok: false,
      error: identityError(`the legacy reference "${ref}" carries no positive issue number`),
    };
  }
  const prefix = legacy[1] ?? "";
  return { ok: true, kind: "legacy", issueKey: `${prefix}-${issueNumber}`, prefix, issueNumber };
};

/** Format one parsed reference back into its canonical carrier string. */
export const formatTrackerRef = (ref: ParsedTrackerRef): string => {
  if (ref.kind === "jira") return `jira:${ref.issueKey}`;
  if (ref.kind === "github") return `github:${ref.owner}/${ref.repo}#${ref.issueNumber}`;
  return `${ref.prefix}-${ref.issueNumber}`;
};

/** Logical issue identity excludes clone identity: repository + container + numeric ID. */
export const computeIssueIdentity = (input: {
  readonly repository: RepositoryIdentity;
  readonly container: TrackerContainer;
  readonly issueNumber: number;
}): IssueIdentity => ({
  repositoryId: input.repository.repositoryId,
  container: {
    kind: input.container.kind,
    host: input.container.host,
    scope: input.container.scope,
  },
  issueNumber: input.issueNumber,
});

const bindingError = (field: string, message: string): TrackerRoutingError => ({
  code: "tracker.binding-missing",
  field,
  message,
});

const ambiguousError = (field: string, message: string): TrackerRoutingError => ({
  code: "tracker.ambiguous",
  field,
  message,
});

const repositoryForRoot = (
  snapshot: MembershipRevisionSnapshot,
  root: unknown,
):
  | { readonly ok: true; readonly repository: RepositoryIdentity }
  | { readonly ok: false; readonly error: TrackerRoutingError } => {
  if (typeof root !== "string" || root.length === 0) {
    return {
      ok: false,
      error: bindingError("root", "a resolved root is required to bind the repository identity"),
    };
  }
  const wanted = normalizeRoot(root);
  const matches = snapshot.repositories.filter((repository) =>
    repository.roots.some((candidate) => normalizeRoot(candidate) === wanted),
  );
  if (matches.length === 0) {
    return {
      ok: false,
      error: bindingError("root", `no pinned membership repository covers root "${root}"`),
    };
  }
  if (matches.length > 1) {
    return {
      ok: false,
      error: ambiguousError("root", `root "${root}" resolves to more than one pinned repository`),
    };
  }
  const repository = matches[0];
  if (repository === undefined) {
    return {
      ok: false,
      error: bindingError("root", `no pinned membership repository covers root "${root}"`),
    };
  }
  return { ok: true, repository };
};

/**
 * Pure resolution: parse the carrier, verify the pinned authorized membership
 * revision digest, bind the repository from the root, and select exactly one
 * tracker container. Zero provider calls; every refusal is typed.
 */
export const resolveTrackerWorkItem = (input: {
  readonly ref: unknown;
  readonly declaration: unknown;
  readonly snapshot: unknown;
  readonly root: unknown;
}): TrackerWorkItemResolution => {
  const parsed = parseTrackerRef(input.ref);
  if (!parsed.ok) return parsed;

  const snapshot = validateMembershipRevisionSnapshot(input.snapshot, input.declaration);
  if (!snapshot.ok) {
    return {
      ok: false,
      error: {
        code: "tracker.membership-unauthorized",
        field: snapshot.field,
        message: snapshot.message,
      },
    };
  }
  const pinned = snapshot.value;
  const repo = repositoryForRoot(pinned, input.root);
  if (!repo.ok) return repo;
  const repository = repo.repository;
  const integrations = pinned.integrations;

  let container: TrackerContainer | undefined;
  if (parsed.kind === "jira") {
    const jira = integrations.jira;
    if (jira === undefined || !jira.projects.includes(parsed.projectKey)) {
      return {
        ok: false,
        error: bindingError(
          "integrations.jira.projects",
          `project "${parsed.projectKey}" is not declared in the pinned Jira integration`,
        ),
      };
    }
    container = { kind: "jira", host: jira.site, scope: parsed.projectKey };
  } else if (parsed.kind === "github") {
    const github = integrations.github;
    if (
      github === undefined ||
      github.owner !== parsed.owner ||
      !github.repos.includes(parsed.repo)
    ) {
      return {
        ok: false,
        error: bindingError(
          "integrations.github.repos",
          `repository "${parsed.owner}/${parsed.repo}" is not declared in the pinned GitHub integration`,
        ),
      };
    }
    container = { kind: "github", host: github.host, scope: `${github.owner}/${parsed.repo}` };
  } else {
    const candidates: TrackerContainer[] = [];
    if (integrations.jira?.projects.includes(parsed.prefix) === true) {
      candidates.push({
        kind: "jira",
        host: integrations.jira.site,
        scope: parsed.prefix,
      });
    }
    if (integrations.github !== undefined) {
      for (const repoName of integrations.github.repos) {
        candidates.push({
          kind: "github",
          host: integrations.github.host,
          scope: `${integrations.github.owner}/${repoName}`,
        });
      }
    }
    if (candidates.length === 0) {
      return {
        ok: false,
        error: bindingError(
          "integrations",
          `legacy reference "${parsed.issueKey}" matches no declared tracker container`,
        ),
      };
    }
    if (candidates.length > 1) {
      return {
        ok: false,
        error: ambiguousError(
          "integrations",
          `legacy reference "${parsed.issueKey}" matches ${candidates.length} declared tracker containers`,
        ),
      };
    }
    container = candidates[0];
  }
  if (container === undefined) {
    return { ok: false, error: bindingError("integrations", "no tracker container resolved") };
  }
  const issueIdentity = computeIssueIdentity({
    repository,
    container,
    issueNumber: parsed.issueNumber,
  });
  const tracker: TrackerIdentity = {
    kind: container.kind,
    host: container.host,
    scope: container.scope,
    repositoryId: repository.repositoryId,
  };
  const role =
    container.kind === "jira" ? integrations.jira?.credential : integrations.github?.credential;
  return {
    ok: true,
    tracker,
    repository,
    container,
    issueNumber: parsed.issueNumber,
    issueIdentity,
    credentialRole: role ?? DEFAULT_CREDENTIAL_PROFILE_ROLE,
  };
};

const transferRefusal = (error: TrackerRoutingError): TrackerRoutingError =>
  error.code === "tracker.ambiguous"
    ? {
        code: "tracker.transfer-ambiguous",
        field: error.field,
        message: `ambiguous transfer: ${error.message}`,
      }
    : error;

/** Plan an explicit transfer between two unique tracker containers (zero provider calls). */
export const planTrackerTransfer = (input: {
  readonly sourceRef: unknown;
  readonly targetRef: unknown;
  readonly declaration: unknown;
  readonly snapshot: unknown;
  readonly root: unknown;
}): TrackerTransferPlan => {
  const source = resolveTrackerWorkItem({
    ref: input.sourceRef,
    declaration: input.declaration,
    snapshot: input.snapshot,
    root: input.root,
  });
  if (!source.ok) return { ok: false, error: transferRefusal(source.error) };
  const target = resolveTrackerWorkItem({
    ref: input.targetRef,
    declaration: input.declaration,
    snapshot: input.snapshot,
    root: input.root,
  });
  if (!target.ok) return { ok: false, error: transferRefusal(target.error) };
  if (
    source.container.kind === target.container.kind &&
    source.container.host === target.container.host &&
    source.container.scope === target.container.scope
  ) {
    return {
      ok: false,
      error: {
        code: "tracker.transfer-ambiguous",
        field: "targetRef",
        message: "source and target resolve to the same tracker container",
      },
    };
  }
  return {
    ok: true,
    sourceTrackerIdentity: source.tracker,
    targetTrackerIdentity: target.tracker,
    issueNumber: target.issueNumber,
  };
};

/**
 * Pure read/write routing decision: resolves the tracker identity and selects
 * only the matching backlog adapter. Non-backlog (code-host) operations never
 * route to a backlog tracker.
 */
export const routeTrackerOperation = (input: {
  readonly operation: string;
  readonly ref: unknown;
  readonly declaration: unknown;
  readonly snapshot: unknown;
  readonly root: unknown;
}): TrackerOperationResult => {
  if (!(TRACKER_BACKLOG_OPERATIONS as readonly string[]).includes(input.operation)) {
    return {
      ok: false,
      error: {
        code: "tracker.ambiguous",
        field: "operation",
        message: `operation "${input.operation}" does not route to a backlog tracker`,
      },
    };
  }
  const resolved = resolveTrackerWorkItem({
    ref: input.ref,
    declaration: input.declaration,
    snapshot: input.snapshot,
    root: input.root,
  });
  if (!resolved.ok) return resolved;
  const operation = input.operation === "write" ? "write" : "read";
  return {
    ok: true,
    route: {
      adapter: resolved.container.kind === "github" ? "github-issues" : "jira-backlog",
      operation,
      tracker: resolved.tracker,
      repository: resolved.repository,
      container: resolved.container,
      issueNumber: resolved.issueNumber,
      issueIdentity: resolved.issueIdentity,
      credentialRole: resolved.credentialRole,
    },
  };
};
