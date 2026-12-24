/**
 * TC-CLI-005 / TC-PARITY-006 — one route table replayed through both
 * transports, with the mock tier's network and child-process guards armed.
 *
 * The table is exactly the operations whose client members exist after plan
 * phase 1: the delivered reads, delivered thread resolution, and the landing
 * member. The comment-write and content-write routes join the SAME table and
 * the SAME suite in plan phase 3, when those members exist.
 */
import { describe, expect, test } from "bun:test";
import { execFile } from "node:child_process";
import { createEnvironmentCredentialPort } from "../../packages/adapters/src/credentials/index";
import {
  createGithubCliTransport,
  type GithubChildRunner,
} from "../../packages/adapters/src/github/cli-transport";
import { createGitHubClient, type GithubClient } from "../../packages/adapters/src/github/client";
import type {
  ProviderRequest,
  ProviderTransport,
} from "../../packages/adapters/src/io/provider-transport";
import {
  installChildProcessGuard,
  installThrowingFetchGuard,
  isRecord,
  readJson,
} from "../behaviour/providers/support";
import { fixtureBrand } from "../fixtures/credentials/cases";

const ROUTES = "tests/fixtures/providers/github/transport-parity-routes.json";
const BASE_URL = "https://api.github.example.com";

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

const routes = (): readonly Route[] => {
  const parsed = readJson(ROUTES);
  const list = (parsed as { readonly routes?: unknown }).routes;
  if (!Array.isArray(list)) throw new Error("transport-parity fixture has no routes");
  return list
    .filter((entry): entry is Record<string, unknown> => isRecord(entry))
    .map((entry) => {
      const requests = Array.isArray(entry.requests) ? entry.requests : [];
      return {
        name: String(entry.name),
        member: String(entry.member),
        argument: entry.argument,
        requests: requests
          .filter((request): request is Record<string, unknown> => isRecord(request))
          .map((request) => ({
            method: String(request.method) as ProviderRequest["method"],
            path: String(request.path),
            status: Number(request.status),
            body: request.body,
          })),
      };
    });
};

const instance = {
  instanceName: "github",
  systemKind: "vcs" as const,
  baseUrl: BASE_URL,
  authMethod: { mechanism: "anonymous" as const },
};

const credentials = createEnvironmentCredentialPort({ environment: {}, brand: fixtureBrand });

/** The API transport: exact method+path matching in fixture order, one recorded request list. */
const apiTransportFor = (
  route: Route,
): ProviderTransport & {
  readonly requests: readonly ProviderRequest[];
} => {
  const requests: ProviderRequest[] = [];
  const used = new Set<number>();
  return {
    requests,
    send: async (request) => {
      requests.push(request);
      const index = route.requests.findIndex(
        (candidate, candidateIndex) =>
          !used.has(candidateIndex) &&
          candidate.method === request.method &&
          request.url === `${BASE_URL}${candidate.path}`,
      );
      const match = index < 0 ? undefined : route.requests[index];
      if (match === undefined) {
        throw new Error(`unfixtured API request ${request.method} ${request.url}`);
      }
      used.add(index);
      return { status: match.status, body: match.body };
    },
  };
};

type CliRecordedRequest = {
  readonly method: ProviderRequest["method"];
  readonly path: string;
  readonly body?: string;
};

const cliRunnerFor = (
  route: Route,
): {
  readonly runner: GithubChildRunner;
  readonly calls: readonly string[];
  readonly requests: readonly CliRecordedRequest[];
} => {
  const calls: string[] = [];
  const requests: CliRecordedRequest[] = [];
  const used = new Set<number>();
  const runner: GithubChildRunner = async (_file, args, options) => {
    calls.push(args.join(" "));
    const path = args[1] ?? "";
    const method = (args[3] ?? "GET") as ProviderRequest["method"];
    requests.push({
      method,
      path,
      ...(options.input === undefined ? {} : { body: options.input }),
    });
    const index = route.requests.findIndex(
      (candidate, candidateIndex) =>
        !used.has(candidateIndex) && candidate.method === method && candidate.path === path,
    );
    const match = index < 0 ? undefined : route.requests[index];
    if (match === undefined) {
      throw new Error(`unfixtured CLI request ${method} ${path}`);
    }
    used.add(index);
    return {
      stdout: `HTTP/2.0 ${match.status} OK\ncontent-type: application/json\n\n${JSON.stringify(match.body)}\n`,
      stderr: "",
      status: 0,
      timedOut: false,
    };
  };
  return { runner, calls, requests };
};

const parsedRequestObject = (body: string | undefined): Record<string, unknown> => {
  if (body === undefined) throw new Error("expected a serialized tag-create request body");
  const parsed: unknown = JSON.parse(body);
  if (!isRecord(parsed)) throw new Error("expected a JSON object tag-create request body");
  return parsed;
};

const invoke = async (
  client: GithubClient,
  member: string,
  argument: unknown,
): Promise<unknown> => {
  switch (member) {
    case "readWorkItem":
      return await client.readWorkItem(argument as number);
    case "writeWorkItem":
      return await client.writeWorkItem(argument as Parameters<GithubClient["writeWorkItem"]>[0]);
    case "writeComment":
      return await client.writeComment(argument as Parameters<GithubClient["writeComment"]>[0]);
    case "writeDeliveryRequest":
      return await client.writeDeliveryRequest(
        argument as Parameters<GithubClient["writeDeliveryRequest"]>[0],
      );
    case "transitionWorkItem":
      return await client.transitionWorkItem(
        argument as Parameters<GithubClient["transitionWorkItem"]>[0],
      );
    case "readDeliveryRequest":
      return await client.readDeliveryRequest(argument as number);
    case "readPipelineRun":
      return await client.readPipelineRun(argument as string);
    case "resolveDeliveryThread":
      return await client.resolveDeliveryThread(
        argument as Parameters<GithubClient["resolveDeliveryThread"]>[0],
      );
    case "mergeDeliveryRequest":
      return await client.mergeDeliveryRequest(
        argument as Parameters<GithubClient["mergeDeliveryRequest"]>[0],
      );
    case "archiveTag":
      return await client.archiveTag(argument as Parameters<GithubClient["archiveTag"]>[0]);
    default:
      throw new Error(`route names no known client member: ${member}`);
  }
};

describe("TC-CLI-005 both transports produce identical views and failures", () => {
  for (const route of routes()) {
    test(`${route.name} is deep-equal across the API and CLI transports`, async () => {
      const apiTransport = apiTransportFor(route);
      const apiClient = createGitHubClient({
        instance,
        credentials,
        repository: { owner: "group-placeholder", name: "project-placeholder" },
        transport: apiTransport,
      });
      const cli = cliRunnerFor(route);
      const cliClient = createGitHubClient({
        instance,
        credentials,
        repository: { owner: "group-placeholder", name: "project-placeholder" },
        transport: createGithubCliTransport({
          runner: cli.runner,
          environment: { PATH: "/opt/example/bin", TMPDIR: "/tmp/example-tmp" },
          hostname: new URL(BASE_URL).host,
        }),
      });
      const viaApi = await invoke(apiClient, route.member, route.argument);
      const viaCli = await invoke(cliClient, route.member, route.argument);
      expect(viaCli).toEqual(viaApi);
      expect(apiTransport.requests).toHaveLength(route.requests.length);
      expect(cli.calls).toHaveLength(route.requests.length);
    }, 30_000);
  }

  test("the archive-tag route creates through the flat POST /git/tags body on both transports", async () => {
    const route = routes().find((candidate) => candidate.name === "archive-tag");
    expect(route).toBeDefined();
    if (route === undefined) return;
    expect(route.requests.map((request) => `${request.method} ${String(request.status)}`)).toEqual([
      "GET 404",
      "POST 201",
      "POST 201",
      "GET 200",
      "GET 200",
    ]);
    const apiTransport = apiTransportFor(route);
    const apiClient = createGitHubClient({
      instance,
      credentials,
      repository: { owner: "group-placeholder", name: "project-placeholder" },
      transport: apiTransport,
    });
    const cli = cliRunnerFor(route);
    const cliClient = createGitHubClient({
      instance,
      credentials,
      repository: { owner: "group-placeholder", name: "project-placeholder" },
      transport: createGithubCliTransport({
        runner: cli.runner,
        environment: { PATH: "/opt/example/bin", TMPDIR: "/tmp/example-tmp" },
        hostname: new URL(BASE_URL).host,
      }),
    });
    const viaApi = await invoke(apiClient, route.member, route.argument);
    const viaCli = await invoke(cliClient, route.member, route.argument);
    expect(viaCli).toEqual(viaApi);
    const result = viaApi as {
      readonly ok?: boolean;
      readonly value?: {
        readonly outcome?: string;
        readonly tagObjectSha?: string;
        readonly targetSha?: string;
      };
    };
    expect(result.ok).toBe(true);
    expect(result.value?.outcome).toBe("created");
    expect(result.value?.tagObjectSha).toBe("4444444444444444444444444444444444444444");
    expect(result.value?.targetSha).toBe("1111111111111111111111111111111111111111");

    const apiPost = apiTransport.requests.find(
      (request) => request.method === "POST" && request.url.endsWith("/git/tags"),
    );
    const cliPost = cli.requests.find(
      (request) => request.method === "POST" && request.path.endsWith("/git/tags"),
    );
    const apiBody = parsedRequestObject(apiPost?.body);
    const cliBody = parsedRequestObject(cliPost?.body);
    expect(cliBody).toEqual(apiBody);
    for (const body of [apiBody, cliBody]) {
      expect(body.tag).toBe("archive/2026-11-18/GH-188");
      expect(body.message).toBe("Transport parity archive tag");
      expect(typeof body.object).toBe("string");
      expect(body.object).toBe("1111111111111111111111111111111111111111");
      expect(isRecord(body.object)).toBe(false);
      expect(body.type).toBe("commit");
      expect(Object.hasOwn(body, "type")).toBe(true);
      expect(body.tagger).toMatchObject({
        name: "Conformance Bot",
        email: "tagger-placeholder",
        date: "2026-11-18T10:00:00Z",
      });
    }
  }, 30_000);

  test("the route table covers the operations whose members exist after the backlog phase", async () => {
    const members = routes().map((route) => route.name);
    expect(members).toEqual([
      "read-work-item",
      "write-work-item",
      "transition-work-item",
      "read-delivery-request",
      "read-pipeline-run",
      "resolve-delivery-thread",
      "merge-delivery-request",
      "write-comment",
      "write-delivery-request-create",
      "write-delivery-request-update",
      "archive-tag",
    ]);
  }, 30_000);
});

describe("TC-PARITY-006 zero network and zero live child processes", () => {
  test("the whole mock tier records zero fetch calls and zero spawns", async () => {
    const network = installThrowingFetchGuard();
    const child = installChildProcessGuard();
    try {
      for (const route of routes()) {
        const cli = cliRunnerFor(route);
        const client = createGitHubClient({
          instance,
          credentials,
          repository: { owner: "group-placeholder", name: "project-placeholder" },
          transport: createGithubCliTransport({
            runner: cli.runner,
            environment: { PATH: "/opt/example/bin", TMPDIR: "/tmp/example-tmp" },
            hostname: new URL(BASE_URL).host,
          }),
        });
        await invoke(client, route.member, route.argument);
      }
      expect(network.calls).toHaveLength(0);
      expect(child.calls).toEqual([]);
    } finally {
      child.restore();
      network.restore();
    }
  }, 30_000);

  test("the child-process guard is armed: a live spawn throws naming the call", () => {
    const guard = installChildProcessGuard();
    try {
      expect(() => execFile("gh", ["--version"], () => undefined)).toThrow(
        /must not spawn a live child process \(execFile\)/u,
      );
      expect(guard.calls).toEqual(["execFile"]);
    } finally {
      guard.restore();
    }
  }, 30_000);
});
