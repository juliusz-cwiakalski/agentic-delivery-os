/**
 * Production tracker composition (GH-340).
 *
 * Resolves a work-item reference through the pure tracker router and the pinned
 * authorized membership revision before any adapter is constructed or provider
 * call is made. A resolved read or write routes to exactly one backlog adapter
 * — GitHub Issues or Jira — over the injected provider transports, using the
 * existing host credential profile selection with the product integration
 * credential role. Every refusal is typed from the closed routing code set and
 * performs zero provider calls and zero recorder writes. Successful operations
 * append the resolved tracker identity to both recorder sinks.
 */

import { createGitHubClient, type GithubClientOptions } from "@delivery-os/adapters/github";
import { createJiraClient, type JiraClientOptions } from "@delivery-os/adapters/jira";
import { planTrackerTransfer, routeTrackerOperation } from "@delivery-os/core";
import {
  type CredentialBindings,
  type CredentialCredentials,
  type CredentialPort,
  type CredentialReference,
  type ExternalSystemInstance,
  selectCredentialProfile,
  TRACKER_ROUTING_ERROR_CODES,
  type TrackerIdentity,
  type TrackerRoutingErrorCode,
  type WorkflowMap,
  type WorkItem,
} from "@delivery-os/core/contracts";

const ROUTING_CODE = {
  ambiguous: TRACKER_ROUTING_ERROR_CODES[0],
  bindingMissing: TRACKER_ROUTING_ERROR_CODES[1],
  membershipUnauthorized: TRACKER_ROUTING_ERROR_CODES[2],
  identityInvalid: TRACKER_ROUTING_ERROR_CODES[3],
  transferAmbiguous: TRACKER_ROUTING_ERROR_CODES[4],
} as const;

/** The closed write change carried by a routed tracker write. */
export type TrackerCompositionChange = {
  readonly add?: readonly string[];
  readonly remove?: readonly string[];
  readonly assignee?: "none";
};

/** One recorder entry appended on a successful routed operation. */
export type TrackerCompositionRecord =
  | {
      readonly operation: "read" | "write";
      readonly trackerIdentity: TrackerIdentity;
    }
  | {
      readonly operation: "transfer";
      readonly sourceTrackerIdentity: TrackerIdentity;
      readonly targetTrackerIdentity: TrackerIdentity;
    };

/** The two optional recorder sinks that observe successful operations only. */
export type TrackerCompositionRecorder = {
  readonly history?: (entry: TrackerCompositionRecord) => void;
  readonly events?: (entry: TrackerCompositionRecord) => void;
};

/** The injected provider transports; an omitted kind uses the adapter default. */
export type TrackerCompositionTransports = {
  readonly github?: GithubClientOptions["transport"];
  readonly jira?: JiraClientOptions["transport"];
};

/** Construction input for the resolved tracker composition. */
export type TrackerCompositionOptions = {
  readonly declaration: unknown;
  readonly snapshot: unknown;
  readonly root: string;
  readonly hostCredentials: {
    readonly credentials: CredentialCredentials;
    readonly bindings: CredentialBindings;
  };
  readonly credentialPort: CredentialPort;
  readonly transports: TrackerCompositionTransports;
  readonly jiraWorkflows?: Readonly<Record<string, WorkflowMap>>;
  readonly recorder?: TrackerCompositionRecorder;
};

/** The typed refusal projected by every pre-provider or provider failure. */
export type TrackerCompositionFailure = {
  readonly code: TrackerRoutingErrorCode | string;
  readonly field: string;
  readonly message: string;
};

export type TrackerCompositionReadResult =
  | {
      readonly ok: true;
      readonly value: WorkItem;
      readonly trackerIdentity: TrackerIdentity;
    }
  | { readonly ok: false; readonly error: TrackerCompositionFailure };

export type TrackerCompositionWriteResult =
  | {
      readonly ok: true;
      readonly value: unknown;
      readonly trackerIdentity: TrackerIdentity;
    }
  | { readonly ok: false; readonly error: TrackerCompositionFailure };

export type TrackerCompositionTransferResult =
  | {
      readonly ok: true;
      readonly sourceTrackerIdentity: TrackerIdentity;
      readonly targetTrackerIdentity: TrackerIdentity;
      readonly issueNumber: number;
    }
  | { readonly ok: false; readonly error: TrackerCompositionFailure };

/** The resolved tracker composition surface. */
export type TrackerComposition = {
  readonly read: (input: { readonly ref: unknown }) => Promise<TrackerCompositionReadResult>;
  readonly write: (input: {
    readonly ref: unknown;
    readonly change?: TrackerCompositionChange;
  }) => Promise<TrackerCompositionWriteResult>;
  readonly planTransfer: (input: {
    readonly sourceRef: unknown;
    readonly targetRef: unknown;
  }) => TrackerCompositionTransferResult;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const productKeyOf = (declaration: unknown, snapshot: unknown): string | undefined => {
  if (isRecord(declaration) && typeof declaration.productKey === "string") {
    return declaration.productKey;
  }
  if (isRecord(snapshot) && typeof snapshot.productKey === "string") {
    return snapshot.productKey;
  }
  return undefined;
};

const failureOfProvider = (result: {
  readonly code: string;
  readonly detail?: string;
}): TrackerCompositionFailure => ({
  code: result.code,
  field: "provider",
  message: result.detail ?? result.code,
});

/**
 * The GitHub REST base URL for one resolved tracker host: `github.com` (and its
 * `api.github.com` REST identity, if ever declared) is the one cloud host the
 * adapter documents, served by the cloud REST base URL; every other declared
 * host is an instance addressed by its own host identity.
 */
const githubBaseUrl = (host: string): string =>
  host === "github.com" || host === "api.github.com" ? "https://api.github.com" : `https://${host}`;

const githubInstance = (host: string, reference: CredentialReference): ExternalSystemInstance => ({
  instanceName: "vcs-github",
  systemKind: "vcs",
  baseUrl: githubBaseUrl(host),
  authMethod: { mechanism: "credential-reference", reference },
});

const jiraInstance = (host: string, reference: CredentialReference): ExternalSystemInstance => ({
  instanceName: "tracker-jira",
  systemKind: "tracker",
  baseUrl: `https://${host}`,
  authMethod: { mechanism: "credential-reference", reference },
});

/**
 * Build the resolved tracker composition over the injected transports,
 * credential port, host credential profiles and recorder sinks.
 */
export const createTrackerComposition = (
  options: TrackerCompositionOptions,
): TrackerComposition => {
  const productKey = productKeyOf(options.declaration, options.snapshot);
  const jiraWorkflows = options.jiraWorkflows ?? {};

  const record = (entry: TrackerCompositionRecord): void => {
    options.recorder?.history?.(entry);
    options.recorder?.events?.(entry);
  };

  const execute = async (
    operation: "read" | "write",
    input: { readonly ref: unknown; readonly change?: TrackerCompositionChange },
  ): Promise<TrackerCompositionReadResult | TrackerCompositionWriteResult> => {
    const routed = routeTrackerOperation({
      operation,
      ref: input.ref,
      declaration: options.declaration,
      snapshot: options.snapshot,
      root: options.root,
    });
    if (!routed.ok) {
      return { ok: false, error: routed.error };
    }
    const route = routed.route;
    const kind = route.tracker.kind;
    const profiles = options.hostCredentials.credentials[kind]?.profiles ?? {};
    // The pinned snapshot's integration site already fixes the Jira host;
    // explicit profile targets are still enforced by the selector, while the
    // tracker kind keeps a declarative Jira profile without a target list
    // selectable (the host-layer reader still requires explicit targets for an
    // operator-authored Jira environment-family profile).
    const profileKind = kind === "jira" ? "tracker" : kind;
    const selection = selectCredentialProfile({
      integration: kind,
      kind: profileKind,
      ...(productKey === undefined ? {} : { productKey }),
      profiles,
      bindings: options.hostCredentials.bindings,
      request: route.credentialRole,
      host: route.tracker.host,
    });
    if (!selection.ok) {
      return {
        ok: false,
        error: {
          code: ROUTING_CODE.bindingMissing,
          field: selection.key ?? `credentials.${kind}.profiles.${route.credentialRole}`,
          message: selection.message ?? selection.reason,
        },
      };
    }
    const reference: CredentialReference = {
      referenceName: `tracker-${kind}`,
      sourceKey: selection.sourceKey,
    };

    if (route.adapter === "github-issues") {
      const [owner, name] = route.container.scope.split("/");
      if (owner === undefined || owner.length === 0 || name === undefined || name.length === 0) {
        return {
          ok: false,
          error: {
            code: ROUTING_CODE.bindingMissing,
            field: "integrations.github",
            message: "the resolved GitHub container has no owner/repository scope",
          },
        };
      }
      const client = createGitHubClient({
        instance: githubInstance(route.tracker.host, reference),
        credentials: options.credentialPort,
        repository: { owner, name },
        ...(options.transports.github === undefined
          ? {}
          : { transport: options.transports.github }),
      });
      if (operation === "read") {
        const result = await client.readWorkItem(route.issueNumber);
        if (!result.ok) return { ok: false, error: failureOfProvider(result) };
        record({ operation, trackerIdentity: route.tracker });
        return { ok: true, value: result.value, trackerIdentity: route.tracker };
      }
      const change = input.change ?? {};
      const result = await client.writeWorkItem({
        entityId: String(route.issueNumber),
        ...(change.add === undefined ? {} : { add: change.add }),
        ...(change.remove === undefined ? {} : { remove: change.remove }),
        ...(change.assignee === undefined ? {} : { assignee: change.assignee }),
      });
      if (!result.ok) return { ok: false, error: failureOfProvider(result) };
      record({ operation, trackerIdentity: route.tracker });
      return { ok: true, value: result.value, trackerIdentity: route.tracker };
    }

    const issueKey = `${route.container.scope}-${route.issueNumber}`;
    const client = createJiraClient({
      instance: jiraInstance(route.tracker.host, reference),
      credentials: options.credentialPort,
      ...(options.transports.jira === undefined ? {} : { transport: options.transports.jira }),
      workflowMaps: jiraWorkflows,
    });
    if (operation === "read") {
      const result = await client.readWorkItem(issueKey);
      if (!result.ok) return { ok: false, error: failureOfProvider(result) };
      record({ operation, trackerIdentity: route.tracker });
      return { ok: true, value: result.value, trackerIdentity: route.tracker };
    }
    const change = input.change ?? {};
    const result = await client.writeWorkItem({
      issueKey,
      ...(change.add === undefined ? {} : { add: change.add }),
      ...(change.remove === undefined ? {} : { remove: change.remove }),
      ...(change.assignee === undefined ? {} : { assignee: change.assignee }),
    });
    if (!result.ok) return { ok: false, error: failureOfProvider(result) };
    record({ operation, trackerIdentity: route.tracker });
    return { ok: true, value: result.value, trackerIdentity: route.tracker };
  };

  return {
    read: async (input) => (await execute("read", input)) as TrackerCompositionReadResult,
    write: async (input) => (await execute("write", input)) as TrackerCompositionWriteResult,
    planTransfer: (input) => {
      const planned = planTrackerTransfer({
        sourceRef: input.sourceRef,
        targetRef: input.targetRef,
        declaration: options.declaration,
        snapshot: options.snapshot,
        root: options.root,
      });
      if (!planned.ok) return { ok: false, error: planned.error };
      record({
        operation: "transfer",
        sourceTrackerIdentity: planned.sourceTrackerIdentity,
        targetTrackerIdentity: planned.targetTrackerIdentity,
      });
      return {
        ok: true,
        sourceTrackerIdentity: planned.sourceTrackerIdentity,
        targetTrackerIdentity: planned.targetTrackerIdentity,
        issueNumber: planned.issueNumber,
      };
    },
  };
};
