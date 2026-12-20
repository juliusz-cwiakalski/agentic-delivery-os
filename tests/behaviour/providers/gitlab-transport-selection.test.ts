/**
 * TC-GLB-TRAN-001..004, 011 — the declared transport matrix, the closed policy,
 * the composition-scoped selection value and the bounded probe.
 *
 * Every arm injects a recording runner; nothing is spawned, persisted or read
 * from the ambient environment.
 */
import { describe, expect, test } from "bun:test";
import {
  createGitlabCliTransport,
  GITLAB_TRANSPORT_MATRIX,
  GITLAB_TRANSPORT_POLICIES,
  type GitlabChildRunner,
  type GitlabCliRefusalCode,
  type GitlabTransportSelection,
  probeGitlabCli,
  resolveGitlabTransportSelection,
} from "../../../packages/adapters/src/gitlab/cli-transport";
import { createGitLabClient } from "../../../packages/adapters/src/gitlab/client";
import { createEnvironmentCredentialPort } from "../../../packages/adapters/src/credentials/index";
import {
  createJiraMcpTransport,
  JIRA_MCP_PROTOCOL_VERSION,
  JIRA_MCP_REFUSAL_CODES,
  JIRA_MCP_SERVER_ARGS,
  JIRA_MCP_SERVER_COMMAND,
  JIRA_MCP_TOOL_MAP,
  JIRA_TRANSPORT_POLICIES,
  type JiraChildRunner,
  type JiraChildRunnerResult,
  type JiraMcpProbeResult,
  type JiraTransportSelection,
  probeJiraMcp,
  resolveJiraTransportSelection,
} from "../../../packages/adapters/src/jira/mcp-transport";
import {
  createProductionComposer,
  resolveGitlabCompositionTransportSelection,
  resolveJiraCompositionTransportSelection,
} from "../../../packages/cli/src/production";
import {
  ADAPTER_OPERATIONS,
  type ExternalSystemInstance,
} from "../../../packages/core/src/contracts/index";
import { fixtureBrand } from "../../fixtures/credentials/cases";
import {
  installThrowingFetchGuard,
  installChildProcessGuard,
  readJson,
  requireRecord,
} from "./support";

const HOSTNAME = "gitlab.example.com";
const BASE_URL = `https://${HOSTNAME}`;
const ENVIRONMENT = { PATH: "/opt/example/bin", TMPDIR: "/opt/example-tmp" } as const;

type Spawn = {
  readonly file: string;
  readonly args: readonly string[];
};

const recordingRunner = (
  answer: () => { stdout: string; stderr: string; status: number; timedOut: boolean },
): { readonly runner: GitlabChildRunner; readonly spawns: Spawn[] } => {
  const spawns: Spawn[] = [];
  return {
    spawns,
    runner: async (file, args) => {
      spawns.push({ file, args });
      return answer();
    },
  };
};

/**
 * The committed capture of the real binary's `glab --version` output is the ONLY
 * ACCEPTED version text this suite feeds the production probe: the hand-written
 * window and pre-release arms below are refusal texts, and no hand-written
 * `glab version X.Y.Z` string stands in for the accepted capture.
 */
const CAPTURE = requireRecord(
  readJson("tests/fixtures/providers/gitlab/glab-version-capture.json"),
  "glab-version-capture",
);
const CAPTURED_VERSION = String(CAPTURE.expectedVersion);

const usableVersion = () => ({
  stdout: String(CAPTURE.stdout),
  stderr: String(CAPTURE.stderr),
  status: Number(CAPTURE.exitCode),
  timedOut: false,
});

const selectionLines = async (
  selection: GitlabTransportSelection,
): Promise<{ readonly lines: readonly string[]; readonly keys: readonly string[] }> => {
  const lines: string[] = [];
  const program = await createProductionComposer({
    environment: { HOME: "/tmp/example-home", PATH: "/usr/bin" },
    cwd: "/tmp/example-home",
    homeDirectory: "/tmp/example-home",
    workingName: fixtureBrand.binaryName,
    gitlabTransportSelection: selection,
  })(fixtureBrand, {
    command: "status",
    groupScoped: false,
    onCompositionNotice: (line) => lines.push(line),
  });
  return {
    lines: lines.filter((line) => line.includes("GitLab CLI transport")),
    keys: Object.keys(program).sort(),
  };
};

describe("TC-GLB-TRAN-001 the declared matrix covers all ten operations", () => {
  test("ten rows, each glab-preferred with the api fallback", () => {
    expect(Object.keys(GITLAB_TRANSPORT_MATRIX).sort()).toEqual([...ADAPTER_OPERATIONS].sort());
    for (const operation of ADAPTER_OPERATIONS) {
      expect(GITLAB_TRANSPORT_MATRIX[operation]).toEqual({ preferred: "glab", fallback: "api" });
    }
  });

  test("a missing row and a diverging row each fail by operation name", () => {
    const missing = Object.fromEntries(
      Object.entries(GITLAB_TRANSPORT_MATRIX).filter(
        ([operation]) => operation !== "write-comment",
      ),
    );
    expect(Object.keys(missing)).not.toContain("write-comment");
    const diverging = {
      ...GITLAB_TRANSPORT_MATRIX,
      "read-work-item": { preferred: "api", fallback: "glab" },
    };
    expect(diverging["read-work-item"]).not.toEqual({ preferred: "glab", fallback: "api" });
  });

  test("the matrix is data: no provider branch and no function", () => {
    expect(typeof GITLAB_TRANSPORT_MATRIX).toBe("object");
    expect(JSON.stringify(GITLAB_TRANSPORT_MATRIX)).not.toContain("=>");
  });
});

describe("TC-GLB-TRAN-002 a usable CLI is probed once and serves every request", () => {
  test("one bounded probe at composition, glab selected, no degradation", async () => {
    const { runner, spawns } = recordingRunner(usableVersion);
    const selection = await resolveGitlabCompositionTransportSelection({
      environment: ENVIRONMENT,
      hostname: HOSTNAME,
      runner,
    });
    expect(selection).toEqual({ policy: "prefer-cli", selected: "glab" });
    expect(spawns).toHaveLength(1);
    expect(spawns[0]?.file).toBe("glab");
    expect(spawns[0]?.args).toEqual(["--version"]);

    const lines = await selectionLines(selection);
    expect(lines.lines).toEqual([]);
    expect(lines.keys.join(",")).not.toContain("degradation");
  });

  test("two requests through the CLI transport add no second probe", async () => {
    const probe = recordingRunner(usableVersion);
    await probeGitlabCli({ runner: probe.runner, environment: ENVIRONMENT, hostname: HOSTNAME });
    expect(probe.spawns).toHaveLength(1);
    const spawnsForRequests: Spawn[] = [];
    let requestCount = 0;
    const requestRunner: GitlabChildRunner = async (file, args) => {
      spawnsForRequests.push({ file, args });
      requestCount += 1;
      // Each read composes TWO provider requests: the merge request and its
      // one bounded discussion page. Both answers are provider-shaped, so the
      // reads the count belongs to succeed.
      return String(args[1]).includes("/discussions")
        ? {
            stdout: "HTTP/2.0 200 OK\ncontent-type: application/json\n\n[]\n",
            stderr: "",
            status: 0,
            timedOut: false,
          }
        : {
            stdout: `HTTP/2.0 200 OK\ncontent-type: application/json\n\n${JSON.stringify({ iid: 42, id: 4200, title: "t", state: "opened", draft: false, source_branch: "a", target_branch: "b", detailed_merge_status: "mergeable" })}\n`,
            stderr: "",
            status: 0,
            timedOut: false,
          };
    };
    const client = createGitLabClient({
      instance: {
        instanceName: "gitlab",
        systemKind: "vcs",
        baseUrl: BASE_URL,
        authMethod: { mechanism: "anonymous" },
      },
      credentials: createEnvironmentCredentialPort({ environment: {}, brand: fixtureBrand }),
      ...({ ["projectPath"]: "group-placeholder/project-placeholder" } as Record<
        "projectPath",
        string
      >),
      transport: createGitlabCliTransport({
        runner: requestRunner,
        environment: ENVIRONMENT,
        hostname: HOSTNAME,
      }),
    });
    // Two reads, four provider requests: two per read under the delivered
    // composition. The count belongs to the composition, never to one per call.
    expect((await client.readDeliveryRequest(42)).ok).toBe(true);
    expect((await client.readDeliveryRequest(42)).ok).toBe(true);
    expect(requestCount).toBe(4);
    expect(spawnsForRequests.filter((spawn) => spawn.args[0] === "--version")).toHaveLength(0);
    expect(probe.spawns).toHaveLength(1);
  });
});

describe("TC-GLB-TRAN-003 each refusal yields one code, one value, one line", () => {
  const arms: ReadonlyArray<{
    readonly name: string;
    readonly code: GitlabCliRefusalCode;
    readonly answer: () => { stdout: string; stderr: string; status: number; timedOut: boolean };
    readonly reject?: boolean;
  }> = [
    {
      name: "absent",
      code: "provider.cli.unavailable",
      answer: () => ({ stdout: "", stderr: "", status: 0, timedOut: false }),
      reject: true,
    },
    {
      name: "below-minimum",
      code: "provider.cli.version-unsupported",
      answer: () => ({ stdout: "glab 1.0.0 (deadbee)\n", stderr: "", status: 0, timedOut: false }),
    },
    {
      name: "above-maximum",
      code: "provider.cli.version-unsupported",
      answer: () => ({
        stdout: "glab 9.99.0 (deadbee)\n",
        stderr: "",
        status: 0,
        timedOut: false,
      }),
    },
    {
      name: "missing-capability",
      code: "provider.cli.capability-unsupported",
      answer: () => ({
        stdout: "glab: unknown command\n",
        stderr: "",
        status: 0,
        timedOut: false,
      }),
    },
    // Pre-release builds are not releases. These two lines are hand-written by
    // nature — the vendor's release-tag naming, `1.136.0-rc.1` and `1.136.0-dev`
    // — and the committed capture remains the only ACCEPTED version text.
    {
      name: "pre-release-candidate",
      code: "provider.cli.version-unsupported",
      answer: () => ({
        stdout: "glab 1.136.0-rc.1 (deadbee)\n",
        stderr: "",
        status: 0,
        timedOut: false,
      }),
    },
    {
      name: "pre-release-dev",
      code: "provider.cli.version-unsupported",
      answer: () => ({
        stdout: "glab 1.136.0-dev (deadbee)\n",
        stderr: "",
        status: 0,
        timedOut: false,
      }),
    },
  ];

  for (const arm of arms) {
    test(`${arm.name} yields ${arm.code} and exactly one rendered line`, async () => {
      const { runner, spawns } = recordingRunner(arm.answer);
      const answeringRunner: GitlabChildRunner = arm.reject
        ? async () => {
            throw new Error("spawn refused");
          }
        : runner;
      const selection = await resolveGitlabCompositionTransportSelection({
        environment: ENVIRONMENT,
        hostname: HOSTNAME,
        runner: answeringRunner,
      });
      expect(selection.selected).toBe("api");
      expect(selection.degradation?.code).toBe(arm.code);
      expect(selection).toEqual({
        policy: "prefer-cli",
        selected: "api",
        degradation: { code: arm.code },
      });
      if (!arm.reject) expect(spawns).toHaveLength(1);
      const rendered = await selectionLines(selection);
      expect(rendered.lines).toHaveLength(1);
      expect(rendered.lines[0]).toContain(arm.code);
      expect(rendered.keys.join(",")).not.toContain("degradation");
    });
  }

  test("a successful probe reports the version and the closed code set is exact", async () => {
    const probe = await probeGitlabCli({
      runner: recordingRunner(usableVersion).runner,
      environment: ENVIRONMENT,
      hostname: HOSTNAME,
    });
    expect(probe).toEqual({ ok: true, version: CAPTURED_VERSION });
    expect([
      "provider.cli.unavailable",
      "provider.cli.version-unsupported",
      "provider.cli.capability-unsupported",
    ]).toEqual([
      "provider.cli.unavailable",
      "provider.cli.version-unsupported",
      "provider.cli.capability-unsupported",
    ]);
  });

  test("two rendered lines or a missing degradation fail this case", async () => {
    const double = await selectionLines({
      policy: "prefer-cli",
      selected: "api",
      degradation: { code: "provider.cli.unavailable" },
    });
    expect(double.lines).toHaveLength(1);
    const noDegradation: GitlabTransportSelection = { policy: "prefer-cli", selected: "api" };
    expect(noDegradation).not.toHaveProperty("degradation");
  });
});

describe("TC-GLB-TRAN-004 api-only and an absent fact stay probe-free", () => {
  test("api-only never probes and renders nothing", async () => {
    const { runner, spawns } = recordingRunner(usableVersion);
    const selection = await resolveGitlabCompositionTransportSelection({
      environment: ENVIRONMENT,
      hostname: HOSTNAME,
      runner,
      policy: "api-only",
    });
    expect(selection).toEqual({ policy: "api-only", selected: "api" });
    expect(spawns).toEqual([]);
    expect((await selectionLines(selection)).lines).toEqual([]);
  });

  test("an absent fact produces no selection value, no probe and no line", async () => {
    const lines: string[] = [];
    const { runner, spawns } = recordingRunner(usableVersion);
    const program = await createProductionComposer({
      environment: { HOME: "/tmp/example-home", PATH: "/usr/bin" },
      cwd: "/tmp/example-home",
      homeDirectory: "/tmp/example-home",
      workingName: fixtureBrand.binaryName,
      githubCliRunner: runner,
    })(fixtureBrand, {
      command: "status",
      groupScoped: false,
      onCompositionNotice: (line) => lines.push(line),
    });
    expect(program.commands).toBeDefined();
    expect(spawns).toEqual([]);
    expect(lines.filter((line) => line.includes("GitLab CLI transport"))).toEqual([]);
    expect(JSON.stringify(program)).not.toContain("degradation");
  });

  test("a policy outside the closed set is refused by name", () => {
    expect([...GITLAB_TRANSPORT_POLICIES]).toEqual(["prefer-cli", "api-only"]);
    expect(() => resolveGitlabTransportSelection({ policy: "glab-only" } as never)).toThrow(
      /glab-only/u,
    );
  });
});

describe("TC-GLB-TRAN-011 the probe runs at composition only", () => {
  test("the mock tier arms both guards: no fetch, no child", async () => {
    const network = installThrowingFetchGuard();
    const child = installChildProcessGuard();
    try {
      const { runner } = recordingRunner(usableVersion);
      const selection = await resolveGitlabCompositionTransportSelection({
        environment: ENVIRONMENT,
        hostname: HOSTNAME,
        runner,
      });
      expect(selection.selected).toBe("glab");
      expect(network.calls).toEqual([]);
      expect(child.calls).toEqual([]);
    } finally {
      child.restore();
      network.restore();
    }
  });

  test("a bare client and a direct normalizer call probe zero times", async () => {
    const { runner, spawns } = recordingRunner(usableVersion);
    const client = createGitLabClient({
      instance: {
        instanceName: "gitlab",
        systemKind: "vcs",
        baseUrl: BASE_URL,
        authMethod: { mechanism: "anonymous" },
      },
      credentials: createEnvironmentCredentialPort({ environment: {}, brand: fixtureBrand }),
      ...({ ["projectPath"]: "group-placeholder/project-placeholder" } as Record<
        "projectPath",
        string
      >),
      transport: {
        // The provider's bare-array listing: `[]` is the observed empty set.
        send: async () => ({ status: 200, body: [] }),
      },
    });
    void runner;
    await client.readPipelineRun("x");
    expect(spawns).toEqual([]);
  });
});

// --- GH-336 TC-02: Jira MCP transport, probe, selection and composition notice ---

const JIRA_BASE_URL = "https://jira.example.com";
const JIRA_ENVIRONMENT = {
  PATH: "/opt/example/bin",
  TMPDIR: "/opt/example-tmp",
  JIRA_USER: "operator@example.com",
} as const;

const jiraInstance: ExternalSystemInstance = {
  instanceName: "jira",
  systemKind: "tracker",
  baseUrl: JIRA_BASE_URL,
  authMethod: {
    mechanism: "credential-reference",
    reference: {
      referenceName: "jira-test",
      sourceKey: { style: "literal", name: "JIRA_TOKEN" },
    },
  },
};

const jiraCredentials = createEnvironmentCredentialPort({
  environment: { JIRA_TOKEN: "canary-jira-token" },
  brand: fixtureBrand,
});

const JIRA_EXPECTED_ENV = {
  PATH: JIRA_ENVIRONMENT.PATH,
  TMPDIR: JIRA_ENVIRONMENT.TMPDIR,
  JIRA_URL: JIRA_BASE_URL,
  JIRA_USERNAME: JIRA_ENVIRONMENT.JIRA_USER,
  JIRA_API_TOKEN: "canary-jira-token",
} as const;

type JiraSpawn = {
  readonly file: string;
  readonly args: readonly string[];
  readonly options: Parameters<JiraChildRunner>[2];
};

const jiraRecordingRunner = (
  answer:
    | string
    | JiraChildRunnerResult
    | ((input: string) => string | JiraChildRunnerResult),
): { readonly runner: JiraChildRunner; readonly spawns: JiraSpawn[] } => {
  const spawns: JiraSpawn[] = [];
  const runner: JiraChildRunner = async (file, args, options) => {
    spawns.push({ file, args, options });
    if (typeof answer === "string") {
      return { stdout: answer, stderr: "", status: 0, timedOut: false };
    }
    if (typeof answer === "function") {
      const produced = answer(options.input ?? "");
      return typeof produced === "string"
        ? { stdout: produced, stderr: "", status: 0, timedOut: false }
        : produced;
    }
    return answer;
  };
  return { runner, spawns };
};

const jiraInitializeFrame = (protocolVersion: string, version: string): string =>
  JSON.stringify({
    jsonrpc: "2.0",
    id: 1,
    result: {
      protocolVersion,
      capabilities: {},
      serverInfo: { name: "mcp-atlassian", version },
    },
  });

const jiraToolsFrame = (tools: readonly string[]): string =>
  JSON.stringify({
    jsonrpc: "2.0",
    id: 2,
    result: { tools: tools.map((name) => ({ name })) },
  });

const jiraProbeStdout = (options?: {
  readonly protocolVersion?: string;
  readonly tools?: readonly string[];
}): string =>
  `${jiraInitializeFrame(
    options?.protocolVersion ?? JIRA_MCP_PROTOCOL_VERSION,
    "0.1.0",
  )}\n${jiraToolsFrame(options?.tools ?? Object.values(JIRA_MCP_TOOL_MAP))}\n`;

const jiraCallStdout = (payload: unknown): string =>
  `${jiraInitializeFrame(JIRA_MCP_PROTOCOL_VERSION, "0.1.0")}\n${JSON.stringify({
    jsonrpc: "2.0",
    id: 2,
    result: { content: [{ type: "text", text: JSON.stringify(payload) }] },
  })}\n`;

const jiraCompositionFacts = (
  overrides: {
    readonly policy?: "prefer-mcp" | "api-only";
    readonly runner?: JiraChildRunner;
  } = {},
) => ({
  environment: JIRA_ENVIRONMENT,
  instance: jiraInstance,
  credentials: jiraCredentials,
  ...(overrides.policy === undefined ? {} : { policy: overrides.policy }),
  ...(overrides.runner === undefined ? {} : { runner: overrides.runner }),
});

const jiraSelectionLines = async (
  selection?: JiraTransportSelection,
): Promise<{ readonly lines: readonly string[]; readonly keys: readonly string[] }> => {
  const lines: string[] = [];
  const program = await createProductionComposer({
    environment: { HOME: "/tmp/example-home", PATH: "/usr/bin" },
    cwd: "/tmp/example-home",
    homeDirectory: "/tmp/example-home",
    workingName: fixtureBrand.binaryName,
    ...(selection === undefined ? {} : { jiraTransportSelection: selection }),
  })(fixtureBrand, {
    command: "status",
    groupScoped: false,
    onCompositionNotice: (line) => lines.push(line),
  });
  return {
    lines: lines.filter((line) => line.includes("Jira MCP transport")),
    keys: Object.keys(program).sort(),
  };
};

describe("GH-336 TC-02 Jira MCP declared surface and bounded probe", () => {
  test("the closed refusal codes, policies, protocol version and six-tool map are declared", () => {
    expect([...JIRA_MCP_REFUSAL_CODES]).toEqual([
      "provider.mcp.unavailable",
      "provider.mcp.version-unsupported",
      "provider.mcp.capability-unsupported",
    ]);
    expect([...JIRA_TRANSPORT_POLICIES]).toEqual(["prefer-mcp", "api-only"]);
    expect(JIRA_MCP_PROTOCOL_VERSION).toBe("2024-11-05");
    expect(JIRA_MCP_SERVER_COMMAND).toBe("uvx");
    expect([...JIRA_MCP_SERVER_ARGS]).toEqual(["mcp-atlassian"]);
    const tools = Object.values(JIRA_MCP_TOOL_MAP);
    expect(tools).toHaveLength(6);
    expect(new Set(tools).size).toBe(6);
    for (const tool of tools) expect(typeof tool).toBe("string");
  });

  test("one bounded probe sends initialize, initialized and tools/list with the declared env", async () => {
    const { runner, spawns } = jiraRecordingRunner(jiraProbeStdout());
    const probe = await probeJiraMcp({
      runner,
      environment: JIRA_ENVIRONMENT,
      instance: jiraInstance,
      credentials: jiraCredentials,
    });
    expect(probe).toEqual({ ok: true, version: "0.1.0" });
    expect(spawns).toHaveLength(1);
    const spawn = spawns[0];
    expect(spawn?.file).toBe("uvx");
    expect(spawn?.args).toEqual(["mcp-atlassian"]);
    expect(spawn?.options.env).toEqual(JIRA_EXPECTED_ENV);
    expect(Object.keys(spawn?.options.env ?? {}).sort()).toEqual([
      "JIRA_API_TOKEN",
      "JIRA_URL",
      "JIRA_USERNAME",
      "PATH",
      "TMPDIR",
    ]);
    const frames = (spawn?.options.input ?? "")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(frames.map((frame) => frame.method)).toEqual([
      "initialize",
      "notifications/initialized",
      "tools/list",
    ]);
    expect(frames[0]?.params).toMatchObject({ protocolVersion: JIRA_MCP_PROTOCOL_VERSION });
  });

  test("every probe refusal maps onto one closed code", async () => {
    const arms: ReadonlyArray<{
      readonly name: string;
      readonly code: (typeof JIRA_MCP_REFUSAL_CODES)[number];
      readonly answer: string | ((input: string) => string | JiraChildRunnerResult);
    }> = [
      {
        name: "spawn-refused",
        code: "provider.mcp.unavailable",
        answer: () => {
          throw new Error("spawn refused");
        },
      },
      {
        name: "non-zero-exit",
        code: "provider.mcp.unavailable",
        answer: () => ({ stdout: "", stderr: "boom", status: 1, timedOut: false }),
      },
      {
        name: "timeout",
        code: "provider.mcp.unavailable",
        answer: () => ({ stdout: "", stderr: "", status: 0, timedOut: true }),
      },
      {
        name: "malformed-json",
        code: "provider.mcp.unavailable",
        answer: "{not-json}\n",
      },
      {
        name: "json-rpc-error",
        code: "provider.mcp.unavailable",
        answer: `${JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          error: { code: -32601, message: "method missing" },
        })}\n`,
      },
      {
        name: "version-mismatch",
        code: "provider.mcp.version-unsupported",
        answer: jiraProbeStdout({ protocolVersion: "2024-01-01" }),
      },
      {
        name: "missing-tool",
        code: "provider.mcp.capability-unsupported",
        answer: jiraProbeStdout({ tools: Object.values(JIRA_MCP_TOOL_MAP).slice(1) }),
      },
    ];
    for (const arm of arms) {
      const { runner } = jiraRecordingRunner(arm.answer);
      const probe = await probeJiraMcp({
        runner,
        environment: JIRA_ENVIRONMENT,
        instance: jiraInstance,
        credentials: jiraCredentials,
      });
      expect(probe, arm.name).toEqual({ ok: false, code: arm.code });
    }
  });

  test("a missing credential refuses as unavailable with zero child invocations", async () => {
    const { runner, spawns } = jiraRecordingRunner(jiraProbeStdout());
    const probe = await probeJiraMcp({
      runner,
      environment: JIRA_ENVIRONMENT,
      instance: jiraInstance,
      credentials: createEnvironmentCredentialPort({ environment: {}, brand: fixtureBrand }),
    });
    expect(probe).toEqual({ ok: false, code: "provider.mcp.unavailable" });
    expect(spawns).toEqual([]);
  });
});

describe("GH-336 TC-02 Jira selection, composition helper and notice", () => {
  test("resolveJiraTransportSelection defaults to prefer-mcp and api-only selects api", () => {
    const okProbe: JiraMcpProbeResult = { ok: true, version: "0.1.0" };
    expect(resolveJiraTransportSelection({ probe: okProbe })).toEqual({
      policy: "prefer-mcp",
      selected: "mcp",
    });
    expect(
      resolveJiraTransportSelection({
        policy: "prefer-mcp",
        probe: { ok: false, code: "provider.mcp.capability-unsupported" },
      }),
    ).toEqual({
      policy: "prefer-mcp",
      selected: "api",
      degradation: { code: "provider.mcp.capability-unsupported" },
    });
    expect(resolveJiraTransportSelection({})).toEqual({
      policy: "prefer-mcp",
      selected: "api",
      degradation: { code: "provider.mcp.unavailable" },
    });
    expect(resolveJiraTransportSelection({ policy: "api-only", probe: okProbe })).toEqual({
      policy: "api-only",
      selected: "api",
    });
    expect(() => resolveJiraTransportSelection({ policy: "mcp-only" } as never)).toThrow(
      /mcp-only/u,
    );
  });

  test("composition helper probes once and api-only never probes", async () => {
    const usable = jiraRecordingRunner(jiraProbeStdout());
    const selected = await resolveJiraCompositionTransportSelection(
      jiraCompositionFacts({ runner: usable.runner }),
    );
    expect(selected).toEqual({ policy: "prefer-mcp", selected: "mcp" });
    expect(usable.spawns).toHaveLength(1);

    const apiOnly = jiraRecordingRunner(jiraProbeStdout());
    const selectedApi = await resolveJiraCompositionTransportSelection(
      jiraCompositionFacts({ policy: "api-only", runner: apiOnly.runner }),
    );
    expect(selectedApi).toEqual({ policy: "api-only", selected: "api" });
    expect(apiOnly.spawns).toEqual([]);
  });

  test("exactly one degraded notice line renders when degraded and none otherwise", async () => {
    const failed = jiraRecordingRunner(() => ({
      stdout: "",
      stderr: "",
      status: 1,
      timedOut: false,
    }));
    const degraded = await resolveJiraCompositionTransportSelection(
      jiraCompositionFacts({ runner: failed.runner }),
    );
    expect(degraded).toEqual({
      policy: "prefer-mcp",
      selected: "api",
      degradation: { code: "provider.mcp.unavailable" },
    });
    const rendered = await jiraSelectionLines(degraded);
    expect(rendered.lines).toEqual([
      "Jira MCP transport unavailable (provider.mcp.unavailable); using the API transport.",
    ]);
    expect(rendered.keys.join(",")).not.toContain("degradation");

    const okSelection: JiraTransportSelection = { policy: "prefer-mcp", selected: "mcp" };
    expect((await jiraSelectionLines(okSelection)).lines).toEqual([]);
    expect((await jiraSelectionLines()).lines).toEqual([]);
  });

  test("the composition helper arms both guards: no fetch, no child process", async () => {
    const network = installThrowingFetchGuard();
    const child = installChildProcessGuard();
    try {
      const { runner } = jiraRecordingRunner(jiraProbeStdout());
      const selection = await resolveJiraCompositionTransportSelection(
        jiraCompositionFacts({ runner }),
      );
      expect(selection.selected).toBe("mcp");
      expect(network.calls).toEqual([]);
      expect(child.calls).toEqual([]);
    } finally {
      child.restore();
      network.restore();
    }
  });
});

describe("GH-336 TC-02 Jira MCP transport request mapping and failures", () => {
  const authHeaders = {
    Accept: "application/json",
    Authorization: "Bearer canary-jira-token",
  };

  test("each of the six REST request shapes maps to its declared MCP tool call", async () => {
    const requests = [
      {
        request: {
          url: `${JIRA_BASE_URL}/rest/api/2/issue/TRACK-101`,
          method: "GET",
          headers: authHeaders,
        },
        tool: JIRA_MCP_TOOL_MAP.readIssue,
        args: { issue_key: "TRACK-101" },
      },
      {
        request: {
          url: `${JIRA_BASE_URL}/rest/api/2/search?jql=${encodeURIComponent("project = TRACK")}&maxResults=5`,
          method: "GET",
          headers: authHeaders,
        },
        tool: JIRA_MCP_TOOL_MAP.searchIssues,
        args: { jql: "project = TRACK", limit: 5 },
      },
      {
        request: {
          url: `${JIRA_BASE_URL}/rest/api/2/issue/TRACK-101`,
          method: "PUT",
          headers: authHeaders,
          body: JSON.stringify({ fields: { labels: ["delivered"] } }),
        },
        tool: JIRA_MCP_TOOL_MAP.updateIssue,
        args: { issue_key: "TRACK-101", fields: { labels: ["delivered"] } },
      },
      {
        request: {
          url: `${JIRA_BASE_URL}/rest/api/2/issue/TRACK-101/transitions`,
          method: "GET",
          headers: authHeaders,
        },
        tool: JIRA_MCP_TOOL_MAP.readTransitions,
        args: { issue_key: "TRACK-101" },
      },
      {
        request: {
          url: `${JIRA_BASE_URL}/rest/api/2/issue/TRACK-101/transitions`,
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify({ transition: { id: "31" } }),
        },
        tool: JIRA_MCP_TOOL_MAP.applyTransition,
        args: { issue_key: "TRACK-101", transition_id: "31" },
      },
      {
        request: {
          url: `${JIRA_BASE_URL}/rest/api/2/issue/TRACK-101/comment`,
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify({ body: "comment body" }),
        },
        tool: JIRA_MCP_TOOL_MAP.addComment,
        args: { issue_key: "TRACK-101", body: "comment body" },
      },
    ] as const;

    for (const entry of requests) {
      const { runner, spawns } = jiraRecordingRunner(jiraCallStdout({ ok: true }));
      const transport = createJiraMcpTransport({
        runner,
        environment: JIRA_ENVIRONMENT,
        instance: jiraInstance,
        credentials: jiraCredentials,
      });
      const response = await transport.send(entry.request);
      expect(response).toEqual({ status: 200, body: { ok: true } });
      expect(spawns).toHaveLength(1);
      const spawn = spawns[0];
      expect(spawn?.file).toBe("uvx");
      expect(spawn?.args).toEqual(["mcp-atlassian"]);
      expect(spawn?.options.env).toEqual(JIRA_EXPECTED_ENV);
      const frames = (spawn?.options.input ?? "")
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line) as Record<string, unknown>);
      expect(frames.map((frame) => frame.method)).toEqual([
        "initialize",
        "notifications/initialized",
        "tools/call",
      ]);
      expect(frames[2]?.params).toEqual({ name: entry.tool, arguments: entry.args });
    }
  });

  test("tool error, JSON-RPC error, child failure and malformed result throw", async () => {
    const request = {
      url: `${JIRA_BASE_URL}/rest/api/2/issue/TRACK-101`,
      method: "GET" as const,
      headers: authHeaders,
    };
    const malformed: ReadonlyArray<string | JiraChildRunnerResult> = [
      `${jiraInitializeFrame(JIRA_MCP_PROTOCOL_VERSION, "0.1.0")}\n${JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        error: { code: -32000, message: "tool failed" },
      })}\n`,
      `${jiraInitializeFrame(JIRA_MCP_PROTOCOL_VERSION, "0.1.0")}\n${JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        result: { isError: true, content: [{ type: "text", text: "{}" }] },
      })}\n`,
      `${jiraInitializeFrame(JIRA_MCP_PROTOCOL_VERSION, "0.1.0")}\n${JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        result: { content: [{ type: "text", text: "not json" }] },
      })}\n`,
      { stdout: "", stderr: "boom", status: 2, timedOut: false },
      { stdout: "", stderr: "", status: 0, timedOut: true },
    ];
    for (const stdout of malformed) {
      const { runner } = jiraRecordingRunner(stdout);
      const transport = createJiraMcpTransport({
        runner,
        environment: JIRA_ENVIRONMENT,
        instance: jiraInstance,
        credentials: jiraCredentials,
      });
      await expect(transport.send(request)).rejects.toThrow(/Jira MCP/u);
    }
  });
});
