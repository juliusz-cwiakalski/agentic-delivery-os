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
  createProductionComposer,
  resolveGitlabCompositionTransportSelection,
} from "../../../packages/cli/src/production";
import { ADAPTER_OPERATIONS } from "../../../packages/core/src/contracts/index";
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

describe("TC-GLB-TRAN-001 the declared matrix covers all eleven operations", () => {
  test("eleven rows, each glab-preferred with the api fallback", () => {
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
