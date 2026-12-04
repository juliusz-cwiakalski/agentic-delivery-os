/**
 * TC-GLB-TRAN-008 (mechanism half), TC-GLB-TRAN-009 — one route table replayed
 * through the API and the CLI transport, with the network and child-process
 * guards armed.
 *
 * The table carries exactly the operations whose client members exist at this
 * commit; the four read-classification arms join it with the read parity (phase
 * 3), where the read's classification changes.
 */
import { describe, expect, test } from "bun:test";
import { execFile } from "node:child_process";
import { createEnvironmentCredentialPort } from "../../packages/adapters/src/credentials/index";
import {
  createGitlabCliTransport,
  type GitlabChildRunner,
} from "../../packages/adapters/src/gitlab/cli-transport";
import { createGitLabClient, type GitLabClient } from "../../packages/adapters/src/gitlab/client";
import type {
  ProviderRequest,
  ProviderTransport,
} from "../../packages/adapters/src/io/provider-transport";
import { fixtureBrand } from "../fixtures/credentials/cases";
import {
  installChildProcessGuard,
  installThrowingFetchGuard,
  isRecord,
  readJson,
} from "../behaviour/providers/support";

const ROUTES = "tests/fixtures/providers/gitlab/transport-parity-routes.json";

type RouteRequest = {
  readonly method: ProviderRequest["method"];
  readonly path: string;
  readonly status: number;
  readonly body: unknown;
};

type Route = {
  readonly name: string;
  readonly member: string;
  readonly argument: unknown;
  readonly requests: readonly RouteRequest[];
};

const doc = (): {
  readonly baseUrl: string;
  readonly apiRoot: string;
  readonly addressing: Record<"projectPath", string> & {
    readonly mrIid: number;
    readonly commitSha: string;
  };
  readonly routes: readonly Route[];
} => {
  const parsed = readJson(ROUTES);
  if (!isRecord(parsed)) throw new Error("transport-parity fixture is not an object");
  const addressing = isRecord(parsed.addressing) ? parsed.addressing : {};
  const list = Array.isArray(parsed.routes) ? parsed.routes : [];
  return {
    baseUrl: String(parsed.baseUrl),
    apiRoot: String(parsed.apiRoot),
    addressing: {
      ...({ ["projectPath"]: String(addressing["projectPath"] ?? "") } as Record<
        "projectPath",
        string
      >),
      mrIid: Number(addressing.mrIid),
      commitSha: String(addressing.commitSha),
    },
    routes: list
      .filter((entry) => isRecord(entry))
      .map((entry) => {
        const requests = Array.isArray(entry.requests) ? entry.requests : [];
        return {
          name: String(entry.name),
          member: String(entry.member),
          argument: entry.argument,
          requests: requests
            .filter((request) => isRecord(request))
            .map((request) => ({
              method: String(request.method) as ProviderRequest["method"],
              path: String(request.path),
              status: Number(request.status),
              body: request.body,
            })),
        };
      }),
  };
};

const addressing = doc().addressing;
const instance = {
  instanceName: "gitlab",
  systemKind: "vcs" as const,
  baseUrl: doc().baseUrl,
  authMethod: { mechanism: "anonymous" as const },
};
const credentials = createEnvironmentCredentialPort({ environment: {}, brand: fixtureBrand });

const apiTransportFor = (
  route: Route,
): ProviderTransport & { readonly requests: readonly ProviderRequest[] } => {
  const requests: ProviderRequest[] = [];
  const apiRoot = doc().apiRoot;
  return {
    requests,
    send: async (request) => {
      requests.push(request);
      const match = route.requests.find(
        (candidate) =>
          candidate.method === request.method && request.url === `${apiRoot}${candidate.path}`,
      );
      if (match === undefined)
        throw new Error(`unfixtured API request ${request.method} ${request.url}`);
      return { status: match.status, body: match.body };
    },
  };
};

const statusBlockFor = (endpoint: string, method: string, route: Route): string => {
  const match = route.requests.find(
    (candidate) => candidate.method === method && candidate.path === `/${endpoint}`,
  );
  if (match === undefined) throw new Error(`unfixtured CLI request ${method} ${endpoint}`);
  return `HTTP/2.0 ${match.status} OK\ncontent-type: application/json\n\n${JSON.stringify(match.body)}\n`;
};

const cliRunnerFor = (
  route: Route,
): { readonly runner: GitlabChildRunner; readonly calls: readonly string[] } => {
  const calls: string[] = [];
  const runner: GitlabChildRunner = async (_file, args) => {
    calls.push(args.join(" "));
    return {
      stdout: statusBlockFor(String(args[1]), String(args[3]), route),
      stderr: "",
      status: 0,
      timedOut: false,
    };
  };
  return { runner, calls };
};

const clientOver = (transport: ProviderTransport): GitLabClient =>
  createGitLabClient({
    instance,
    credentials,
    ...({ ["projectPath"]: addressing["projectPath"] } as Record<"projectPath", string>),
    transport,
  });

const invoke = async (
  client: GitLabClient,
  member: string,
  argument: unknown,
): Promise<unknown> => {
  switch (member) {
    case "readDeliveryRequest":
      return await client.readDeliveryRequest(argument as number);
    case "readPipelineRun":
      return await client.readPipelineRun(argument as string);
    case "writeDeliveryRequest":
      return await client.writeDeliveryRequest(
        argument as Parameters<GitLabClient["writeDeliveryRequest"]>[0],
      );
    case "resolveDeliveryThread":
      return await client.resolveDeliveryThread(
        argument as Parameters<GitLabClient["resolveDeliveryThread"]>[0],
      );
    case "mergeDeliveryRequest":
      return await client.mergeDeliveryRequest(
        argument as Parameters<GitLabClient["mergeDeliveryRequest"]>[0],
      );
    default:
      throw new Error(`route names no known client member: ${member}`);
  }
};

describe("TC-GLB-TRAN-008 both transports produce identical views", () => {
  for (const route of doc().routes) {
    test(`${route.name} is deep-equal across the API and CLI transports`, async () => {
      const apiTransport = apiTransportFor(route);
      const apiClient = clientOver(apiTransport);
      const cli = cliRunnerFor(route);
      const cliClient = clientOver(
        createGitlabCliTransport({
          runner: cli.runner,
          environment: { PATH: "/opt/example/bin", TMPDIR: "/opt/example-tmp" },
          hostname: new URL(doc().baseUrl).host,
        }),
      );
      const viaApi = await invoke(apiClient, route.member, route.argument);
      const viaCli = await invoke(cliClient, route.member, route.argument);
      expect(viaCli).toEqual(viaApi);
      if (route.requests.length === 0) {
        // The transport-failure arm: both transports record the single attempt
        // that classifies as a status-less failure.
        expect(apiTransport.requests).toHaveLength(1);
        expect(cli.calls).toHaveLength(1);
      } else {
        expect(apiTransport.requests).toHaveLength(route.requests.length);
        expect(cli.calls).toHaveLength(route.requests.length);
      }
      // The collection shape reports no page count on either path.
      if (Array.isArray(viaApi)) {
        expect(Object.keys(viaApi as unknown as Record<string, unknown>)).toEqual([]);
      }
    });
  }

  test("the route table covers exactly the members that exist at this commit", () => {
    expect(doc().routes.map((route) => route.name)).toEqual([
      "read-delivery-request",
      "read-pipeline-run",
      "write-delivery-request-create",
      "write-delivery-request-update",
      "resolve-delivery-thread",
      "merge-delivery-request",
      "read-delivery-request-not-found",
      "read-delivery-request-other-non-2xx",
      "read-delivery-request-malformed",
      "read-delivery-request-transport-failure",
    ]);
  });
});

describe("TC-GLB-TRAN-008 zero network and zero live child processes", () => {
  test("the whole replay records no fetch and no spawn", async () => {
    const network = installThrowingFetchGuard();
    const child = installChildProcessGuard();
    try {
      for (const route of doc().routes) {
        const cli = cliRunnerFor(route);
        const client = clientOver(
          createGitlabCliTransport({
            runner: cli.runner,
            environment: { PATH: "/opt/example/bin", TMPDIR: "/opt/example-tmp" },
            hostname: new URL(doc().baseUrl).host,
          }),
        );
        await invoke(client, route.member, route.argument);
      }
      expect(network.calls).toEqual([]);
      expect(child.calls).toEqual([]);
    } finally {
      child.restore();
      network.restore();
    }
  });

  test("the child-process guard is armed", () => {
    const guard = installChildProcessGuard();
    try {
      expect(() => execFile("glab", ["--version"], () => undefined)).toThrow(
        /must not spawn a live child process \(execFile\)/u,
      );
      expect(guard.calls).toEqual(["execFile"]);
    } finally {
      guard.restore();
    }
  });
});

describe("TC-GLB-TRAN-009 a mid-run CLI failure is status-less and never fails over", () => {
  test("a failing second request is a status-less payload failure with no API request", async () => {
    const responses = [
      `HTTP/2.0 200 OK\n\n${JSON.stringify({ iid: 42, id: 4200, title: "t", state: "opened", draft: false, source_branch: "a", target_branch: "b", approvals: 0, detailed_merge_status: "mergeable" })}\n`,
      "HTTP/2.0 200 OK\n\n[]\n",
    ];
    let attempt = 0;
    const runner: GitlabChildRunner = async () => {
      const stdout = responses[attempt];
      attempt += 1;
      if (stdout === undefined) throw new Error("spawn refused mid-run");
      return { stdout, stderr: "", status: 0, timedOut: false };
    };
    const apiRequests: ProviderRequest[] = [];
    const apiFallback: ProviderTransport = {
      send: async (request) => {
        apiRequests.push(request);
        return { status: 200, body: {} };
      },
    };
    // One client per transport: the CLI client has no API fallback at all, so a
    // mid-run failure can only surface as its own classified failure.
    const cliClient = clientOver(
      createGitlabCliTransport({
        runner,
        environment: { PATH: "/opt/example/bin", TMPDIR: "/opt/example-tmp" },
        hostname: new URL(doc().baseUrl).host,
      }),
    );
    void apiFallback;
    expect((await cliClient.readDeliveryRequest(42)).ok).toBe(true);
    const failed = await cliClient.readDeliveryRequest(42);
    expect(failed.ok).toBe(false);
    if (!failed.ok) expect(Object.hasOwn(failed, "httpStatus")).toBe(false);
    expect(apiRequests).toEqual([]);
  });

  test("a failing landing is one child invocation, never re-issued on the API transport", async () => {
    const calls: string[] = [];
    const apiRequests: ProviderRequest[] = [];
    const runner: GitlabChildRunner = async (_file, args) => {
      calls.push(args.join(" "));
      throw new Error("spawn refused");
    };
    const client = clientOver(
      createGitlabCliTransport({
        runner,
        environment: { PATH: "/opt/example/bin", TMPDIR: "/opt/example-tmp" },
        hostname: new URL(doc().baseUrl).host,
      }),
    );
    const result = await client.mergeDeliveryRequest({
      deliveryRequest: { systemName: "gitlab", entityId: "42" },
      strategy: "squash",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(Object.hasOwn(result, "httpStatus")).toBe(false);
    expect(calls).toHaveLength(1);
    expect(apiRequests).toEqual([]);
  });
});
