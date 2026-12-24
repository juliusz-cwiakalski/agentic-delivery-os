/**
 * TC-SURFACE-001 — no provider-native type crosses a provider subpath surface.
 *
 * Each subpath's `index.ts` exports exactly the client factory, its core-built
 * input/return types, and the `AdapterContract`. Native payload shapes, `any`
 * escapes, and parallel view types are rejected by name.
 */
import { describe, expect, test } from "bun:test";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import ts from "typescript";
import {
  createGitHubClient,
  GITHUB_ADAPTER_CONTRACT,
} from "../../packages/adapters/src/github/index";
import { ADAPTER_OPERATIONS, type CredentialPort } from "../../packages/core/src/contracts/index";

const ROOT = process.cwd();
const PROVIDERS = ["jira", "gitlab", "github"] as const;
type Provider = (typeof PROVIDERS)[number];

const EXPECTED_SURFACE: Readonly<Record<Provider, readonly string[]>> = {
  jira: [
    "createJiraClient",
    "JIRA_ADAPTER_CONTRACT",
    "JiraClient",
    "JiraClientOptions",
    "createJiraMcpTransport",
    "probeJiraMcp",
    "resolveJiraTransportSelection",
    "JIRA_MCP_REFUSAL_CODES",
    "JIRA_MCP_PROTOCOL_VERSION",
    "JIRA_MCP_TOOL_MAP",
    "JIRA_MCP_SERVER_COMMAND",
    "JIRA_MCP_SERVER_ARGS",
    "JIRA_TRANSPORT_POLICIES",
    "JiraChildRunner",
    "JiraChildRunnerResult",
    "JiraMcpProbeResult",
    "JiraMcpRefusalCode",
    "JiraMcpTransportOptions",
    "JiraTransportPolicy",
    "JiraTransportSelection",
    "planJiraTransition",
    "JiraTransitionCurrentRead",
    "JiraTransitionPlan",
  ],
  gitlab: [
    "GITLAB_ADAPTER_CONTRACT",
    "GITLAB_CLI_MAX_OUTPUT_BYTES",
    "GITLAB_CLI_REFUSAL_CODES",
    "GITLAB_CLI_VERSION_WINDOW",
    "GITLAB_LOG_EXCERPT_MAX_BYTES",
    "GITLAB_TRANSPORT_MATRIX",
    "GITLAB_TRANSPORT_POLICIES",
    "GitLabClient",
    "GitLabClientOptions",
    "GitLabDeliveryRequestWriteInput",
    "GitLabLogExcerpt",
    "GitLabLogExcerptOptions",
    "GitLabLogExcerptReader",
    "GitLabResolveThreadInput",
    "GitlabChildRunner",
    "GitlabChildRunnerResult",
    "GitlabCliProbeResult",
    "GitlabCliRefusalCode",
    "GitlabCliTransportOptions",
    "GitlabTransportPolicy",
    "GitlabTransportPreference",
    "GitlabTransportSelection",
    "boundGitLabLogExcerpt",
    "createGitLabClient",
    "createGitLabLogExcerptReader",
    "createGitLabNativeTransport",
    "createGitlabCliTransport",
    "probeGitlabCli",
    "resolveGitlabCliConfigDirectory",
    "resolveGitlabTransportSelection",
  ],
  github: [
    "createGitHubClient",
    "createGithubCliTransport",
    "createGithubNativeTransport",
    "createGitHubDeployTraceReader",
    "DeployTraceRepository",
    "GITHUB_ADAPTER_CONTRACT",
    "GITHUB_CLI_MAX_OUTPUT_BYTES",
    "GITHUB_LOG_EXCERPT_MAX_BYTES",
    "GITHUB_THREAD_DISCUSSION_MAX_BODY_BYTES",
    "GITHUB_THREAD_DISCUSSION_MAX_COMMENTS",
    "GITHUB_CLI_REFUSAL_CODES",
    "GITHUB_CLI_VERSION_WINDOW",
    "GITHUB_TRANSPORT_MATRIX",
    "GithubChildRunner",
    "GithubChildRunnerResult",
    "GithubClient",
    "GithubClientOptions",
    "GithubCliProbeResult",
    "GithubCliRefusalCode",
    "GithubCliTransportOptions",
    "GithubDeployArtifact",
    "GithubDeployStep",
    "GithubDeployTrace",
    "GithubDeployTraceOptions",
    "GithubDeployTraceReader",
    "GithubLogExcerpt",
    "GithubLogExcerptOptions",
    "GithubLogExcerptReader",
    "GithubRepositoryRef",
    "GithubThreadComment",
    "GithubThreadDiscussion",
    "GithubThreadDiscussionOptions",
    "GithubThreadDiscussionReader",
    "LogExcerptRepository",
    "GithubTransportPolicy",
    "GithubTransportPreference",
    "GithubTransportSelection",
    "GITHUB_WORKFLOW_MAP_SEED",
    "boundLogExcerpt",
    "createGitHubLogExcerptReader",
    "createGitHubThreadDiscussionReader",
    "githubCliHostname",
    "normalizeDeployTrace",
    "normalizeThreadDiscussion",
    "probeGithubCli",
    "resolveGithubCliConfigDirectory",
    "resolveTransportSelection",
  ],
};

const NATIVE_SHAPE = /^(GitLabMR|JiraIssue|OctokitResponse|Octokit.*|.*Payload|.*Response|.*Raw)$/;
const PARALLEL_VIEW = /.*(View|Augmented)$/;

const exportedNames = (root: string, relative: string): string[] => {
  const source = ts.createSourceFile(
    relative,
    readFileSync(join(root, relative), "utf8"),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const names = new Set<string>();
  for (const statement of source.statements) {
    const exported = ((statement as { modifiers?: readonly ts.Modifier[] }).modifiers ?? []).some(
      (modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword,
    );
    if (ts.isTypeAliasDeclaration(statement) || ts.isInterfaceDeclaration(statement)) {
      if (exported) names.add(statement.name.text);
    } else if (ts.isFunctionDeclaration(statement)) {
      if (exported && statement.name !== undefined) names.add(statement.name.text);
    } else if (ts.isVariableStatement(statement) && exported) {
      for (const declaration of statement.declarationList.declarations) {
        if (ts.isIdentifier(declaration.name)) names.add(declaration.name.text);
      }
    } else if (ts.isExportDeclaration(statement) && statement.exportClause !== undefined) {
      if (ts.isNamedExports(statement.exportClause)) {
        for (const element of statement.exportClause.elements) names.add(element.name.text);
      }
    }
  }
  return [...names].sort();
};

const providerFiles = (root: string, provider: Provider): string[] => {
  const relative = `packages/adapters/src/${provider}`;
  const directory = join(root, relative);
  const files: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = `${relative}/${entry.name}`;
    if (entry.isDirectory()) {
      for (const nested of readdirSync(join(root, path), { withFileTypes: true })) {
        if (nested.name.endsWith(".ts")) files.push(`${path}/${nested.name}`);
      }
    } else if (entry.name.endsWith(".ts")) {
      files.push(path);
    }
  }
  return files.sort();
};

const anyKeywordViolations = (root: string, provider: Provider): string[] => {
  const violations: string[] = [];
  for (const relative of providerFiles(root, provider)) {
    const source = ts.createSourceFile(
      relative,
      readFileSync(join(root, relative), "utf8"),
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TS,
    );
    const visit = (node: ts.Node): void => {
      if (node.kind === ts.SyntaxKind.AnyKeyword) {
        violations.push(`${relative}: exported source contains an \`any\` escape`);
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return violations;
};

/** Validate one provider's public surface (also used against a temp mutation copy). */
export const surfaceFailures = (root: string, provider: Provider): string[] => {
  const failures: string[] = [];
  const index = `packages/adapters/src/${provider}/index.ts`;
  const actual = exportedNames(root, index);
  const expected = [...EXPECTED_SURFACE[provider]].sort();
  for (const name of expected.filter((entry) => !actual.includes(entry))) {
    failures.push(`${provider}: missing surface export ${name}`);
  }
  for (const name of actual.filter((entry) => !expected.includes(entry))) {
    failures.push(`${provider}: undeclared surface export ${name}`);
  }
  for (const relative of providerFiles(root, provider)) {
    for (const name of exportedNames(root, relative)) {
      if (NATIVE_SHAPE.test(name)) failures.push(`${relative}: provider-native export ${name}`);
      if (PARALLEL_VIEW.test(name)) failures.push(`${relative}: parallel view export ${name}`);
    }
  }
  failures.push(...anyKeywordViolations(root, provider));
  return failures;
};

const makeProviderCopy = (provider: Provider, extra: string): string => {
  const root = mkdtempSync(join(tmpdir(), "provider-surface-"));
  const target = join(root, "packages/adapters/src", provider);
  mkdirSync(dirname(target), { recursive: true });
  cpSync(join(ROOT, "packages/adapters/src", provider), target, { recursive: true });
  writeFileSync(
    join(target, "index.ts"),
    `${readFileSync(join(target, "index.ts"), "utf8")}${extra}`,
  );
  return root;
};

describe("TC-STATUS-022 unchanged operation set and collection-read surface", () => {
  test("collection reads stay query-shaped under the unchanged operation set", () => {
    expect(GITHUB_ADAPTER_CONTRACT.capabilities.supportedOperations).toEqual([
      "read-work-item",
      "read-delivery-request",
      "read-pipeline-run",
      "write-work-item",
      "transition-work-item",
      "resolve-delivery-thread",
      "merge-delivery-request",
      "write-comment",
      "write-delivery-request",
      "close-milestone",
      "archive-tag",
    ]);
    expect(ADAPTER_OPERATIONS.filter((operation) => operation.startsWith("list-"))).toEqual([]);
    const credentials: CredentialPort = {
      resolve: () => ({
        ok: false,
        code: "config.credential.missing",
        domainKind: "config",
        category: "user",
        retryable: false,
        consequence: "not_landed",
        projectionClass: "user-validation",
      }),
    };
    const client = createGitHubClient({
      instance: {
        instanceName: "vcs-github",
        systemKind: "vcs",
        baseUrl: "https://api.github.example.com",
        authMethod: { mechanism: "anonymous" },
      },
      credentials,
      repository: { owner: "owner", name: "name" },
      transport: { send: async () => ({ status: 200, body: [] }) },
    });
    expect(Object.keys(client).sort()).toEqual([
      "archiveTag",
      "closeMilestone",
      "findMergedDeliveryRequest",
      "listBlockedByDependents",
      "listDeliveryRequests",
      "listLandedRequestsSince",
      "listWorkItems",
      "mergeDeliveryRequest",
      "readDeliveryRequest",
      "readMilestone",
      "readPipelineRun",
      "readWorkItem",
      "readWorkItemObservation",
      "readWorkflowRunEvidence",
      "resolveDeliveryThread",
      "transitionWorkItem",
      "writeComment",
      "writeDeliveryRequest",
      "writeWorkItem",
    ]);
  });
});

describe("TC-SURFACE-001 provider export surface", () => {
  test("each provider subpath exports only factory, contract, and input/view types", () => {
    for (const provider of PROVIDERS) {
      expect(surfaceFailures(ROOT, provider), provider).toEqual([]);
    }
  });

  test("a provider-native type added to a subpath fails by name", () => {
    const root = makeProviderCopy(
      "jira",
      "\nexport type JiraIssue = { readonly fields: unknown };\n",
    );
    try {
      const failures = surfaceFailures(root, "jira");
      expect(failures.some((message) => message.includes("JiraIssue"))).toBe(true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("a parallel view type added to a subpath fails by name", () => {
    const root = makeProviderCopy(
      "gitlab",
      "\nexport type DeliveryRequestView = { readonly value: string };\n",
    );
    try {
      const failures = surfaceFailures(root, "gitlab");
      expect(failures.some((message) => message.includes("DeliveryRequestView"))).toBe(true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

import { createHash } from "node:crypto";

/**
 * TC-PROFILE-033/058 (NG-6, GAP-T3, T-RSK-4) — the legacy bash hook is the
 * authoritative current spawn-surface executor and stays byte-unchanged while
 * M1-S9/M1-S20 own surface rewiring. The hashes pin the branch bytes.
 *
 * Sanctioned exception (GH-418): the hook and its regression suite stay
 * byte-unchanged for the surface-rewiring work; this change's definition-path
 * move, `.opencode/agent/` to `.opencode/agents/`, is the one recorded
 * exception, and the hashes below pin the bytes it delivered.
 */
const LEGACY_HOOK_FILES: Readonly<Record<string, string>> = {
  "scripts/ceo-loop.sh": "a22114281a021163aa50938957e83e5d38f07311e0d1717477942d232a44cf22",
  "scripts/.tests/test-hook-regression.sh":
    "a5f10f717a6bd879a82384081de2b9d3eac714770f9683e0f19b68a16e877314",
};

describe("TC-PROFILE-033 legacy hook boundary", () => {
  test("the legacy hook and its regression suite are byte-unchanged", () => {
    for (const [relative, expected] of Object.entries(LEGACY_HOOK_FILES)) {
      const digest = createHash("sha256")
        .update(readFileSync(join(ROOT, relative)))
        .digest("hex");
      expect(digest, relative).toBe(expected);
    }
  });

  test("the legacy hook remains the ADOS_HOOK_ENV_V1 data-contract executor", () => {
    const hook = readFileSync(join(ROOT, "scripts/ceo-loop.sh"), "utf8");
    expect(hook).toContain("ADOS_HOOK_ENV_V1");
    expect(hook).toContain("OC_ADOS_AGENT_");
  });
});
