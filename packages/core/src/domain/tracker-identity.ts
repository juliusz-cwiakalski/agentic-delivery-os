/**
 * Pure tracker identity, integrations and routing model (GH-340 API-1).
 *
 * Runtime-neutral: no I/O, clock, randomness, provider call or state client.
 * Every refusal is typed from TRACKER_ROUTING_ERROR_CODES and resolves before
 * any adapter or provider could be called.
 */
import { DEFAULT_CREDENTIAL_PROFILE_ROLE } from "../contracts/credentials.js";
import {
  computeMembershipRevisionDigest,
  detectProductIntegrationLegacyAmbiguity,
  type IssueIdentity,
  LEGACY_WORK_ITEM_REF_PATTERN,
  type MembershipRevisionSnapshot,
  type ParsedTrackerRef,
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
  validateMembershipRevisionSnapshot,
  validateProductIntegrations,
  validateProductMembershipsDocument,
} from "../contracts/tracker-identity.js";

export {
  computeMembershipRevisionDigest,
  detectProductIntegrationLegacyAmbiguity,
  validateMembershipRevisionSnapshot,
  validateProductIntegrations,
  validateProductMembershipsDocument,
};

const normalizeRoot = (root: string): string => root.replace(/[\\/]+$/u, "");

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
    const jiraProjectKey = issueKey.slice(0, issueKey.lastIndexOf("-"));
    const issueNumber = Number(issueKey.slice(issueKey.lastIndexOf("-") + 1));
    if (!Number.isSafeInteger(issueNumber) || issueNumber <= 0) {
      return {
        ok: false,
        error: identityError(`the jira carrier "${ref}" carries no positive issue number`),
      };
    }
    return { ok: true, kind: "jira", issueKey, jiraProjectKey, issueNumber };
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
    if (jira === undefined || !jira.projects.includes(parsed.jiraProjectKey)) {
      return {
        ok: false,
        error: bindingError(
          "integrations.jira.projects",
          `project "${parsed.jiraProjectKey}" is not declared in the pinned Jira integration`,
        ),
      };
    }
    container = { kind: "jira", host: jira.site, scope: parsed.jiraProjectKey };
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
