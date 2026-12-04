/**
 * The provider shape guards (phase 8; re-proves TC-GLB-TRAN-002, TC-GLB-TRAN-007,
 * TC-GLB-TRAN-008, TC-GLB-PIPE-001, TC-GLB-PIPE-002, TC-GLB-PIPE-004,
 * TC-GLB-EXCERPT-003, TC-GLB-EXCERPT-004, TC-GLB-LAND-002, TC-GLB-LAND-004,
 * TC-GLB-WRITE-002, TC-GLB-WRITE-004 and TC-GLB-READ-001; no new case id).
 *
 * Every read and write shape here is the GitLab REST reference's documented
 * response shape, carried by
 * `tests/fixtures/providers/gitlab/provider-documented-shapes.json` with its
 * `provenance`, and the probe's version text is the committed capture of the
 * real binary. Each case drives the PRODUCTION client member — and the bounded
 * excerpt reader for the trace, which is not a client member — through the
 * production native transport (a scripted `fetch`) AND through the production
 * CLI parser (an injected runner answering an `-i` block built from the SAME
 * wire bytes), then asserts the result is identical on both paths. No
 * hand-built `ProviderResponse` enters this suite.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { createEnvironmentCredentialPort } from "../../../packages/adapters/src/credentials/index";
import {
  createGitlabCliTransport,
  type GitlabChildRunner,
  probeGitlabCli,
} from "../../../packages/adapters/src/gitlab/cli-transport";
import {
  createGitLabClient,
  createGitLabNativeTransport,
  type GitLabClient,
} from "../../../packages/adapters/src/gitlab/client";
import {
  createGitLabLogExcerptReader,
  type GitLabLogExcerptReader,
} from "../../../packages/adapters/src/gitlab/log-excerpt";
import type { ProviderTransport } from "../../../packages/adapters/src/io/provider-transport";
import { fixtureBrand } from "../../fixtures/credentials/cases";
import { readJson, requireRecord } from "./support";

const SHAPES_FIXTURE = "tests/fixtures/providers/gitlab/provider-documented-shapes.json";
const CAPTURE_FIXTURE = "tests/fixtures/providers/gitlab/glab-version-capture.json";
const BASE = "https://gitlab.example.com";
const API_ROOT = `${BASE}/api/v4`;
const HOSTNAME = "gitlab.example.com";

type ShapeRequest = {
  readonly method: string;
  readonly path: string;
  readonly status: number;
  readonly body: unknown;
  readonly text: boolean;
  readonly noBody: boolean;
};

type ShapeCase = {
  readonly name: string;
  readonly provenance: string;
  readonly reader: boolean;
  readonly argument: unknown;
  readonly requests: readonly ShapeRequest[];
};

const doc = requireRecord(readJson(SHAPES_FIXTURE), "provider-documented-shapes");
const addressing = requireRecord(doc.addressing, "addressing");
const REPOSITORY_SLUG = String(addressing["projectPath"]);
const instance = {
  instanceName: "gitlab",
  systemKind: "vcs" as const,
  baseUrl: BASE,
  authMethod: { mechanism: "anonymous" as const },
};
const credentials = createEnvironmentCredentialPort({ environment: {}, brand: fixtureBrand });

const resolvedBody = (request: Record<string, unknown>): unknown => {
  const bodyFile = request.bodyFile;
  if (typeof bodyFile === "string") return readFileSync(bodyFile, "utf8");
  return request.body;
};

const requestOf = (value: unknown): ShapeRequest => {
  const record = requireRecord(value, "shape request");
  const body = resolvedBody(record);
  return {
    method: String(record.method),
    path: String(record.path),
    status: Number(record.status),
    body,
    text: typeof body === "string",
    noBody: body === undefined,
  };
};

const caseOf = (value: unknown, section: string): ShapeCase => {
  const record = requireRecord(value, `${section} case`);
  const requests = Array.isArray(record.requests) ? record.requests : [];
  return {
    name: String(record.case),
    provenance: String(record.provenance),
    reader: record.reader === true,
    argument: record.argument,
    requests: requests.map(requestOf),
  };
};

const sectionOf = (key: string): readonly ShapeCase[] =>
  (Array.isArray(doc[key]) ? doc[key] : []).map((entry) => caseOf(entry, key));

const CASES: readonly ShapeCase[] = [...sectionOf("reads"), ...sectionOf("writes")];

/**
 * A scripted global `fetch` answering the case's wire bytes. The native arm uses
 * the PRODUCTION native transport over it, so the body decision (JSON when it
 * parses, otherwise the exact text, and an empty response as an absent body) is
 * the delivered one rather than this suite's.
 */
const scriptedFetchFor = (
  shape: ShapeCase,
): { readonly calls: string[]; readonly restore: () => void } => {
  const original = globalThis.fetch;
  const calls: string[] = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url =
      typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const method = init?.method ?? "GET";
    calls.push(`${method} ${url}`);
    const match = shape.requests.find(
      (candidate) => candidate.method === method && url === `${API_ROOT}${candidate.path}`,
    );
    if (match === undefined) throw new Error(`unfixtured native request ${method} ${url}`);
    const wire =
      match.body === undefined
        ? ""
        : typeof match.body === "string"
          ? match.body
          : JSON.stringify(match.body);
    return new Response(wire, { status: match.status });
  }) as typeof fetch;
  return {
    calls,
    restore: () => {
      globalThis.fetch = original;
    },
  };
};

/** The `-i` block the pinned binary prints for one wire answer, byte-for-byte. */
const statusBlockFor = (match: ShapeRequest): string => {
  const headers = `HTTP/2.0 ${match.status} OK\ncontent-type: ${
    match.text ? "text/plain" : "application/json"
  }\n\n`;
  if (match.noBody) return headers;
  return `${headers}${match.text ? String(match.body) : JSON.stringify(match.body)}`;
};

/** The production CLI transport over a runner replaying the same wire bytes. */
const cliTransportFor = (
  shape: ShapeCase,
): { readonly transport: ProviderTransport; readonly calls: string[] } => {
  const calls: string[] = [];
  const runner: GitlabChildRunner = async (_file, args) => {
    const endpoint = String(args[1]);
    const method = String(args[3]);
    calls.push(`${method} ${endpoint}`);
    const match = shape.requests.find(
      (candidate) => candidate.method === method && candidate.path.replace(/^\//u, "") === endpoint,
    );
    if (match === undefined) throw new Error(`unfixtured CLI request ${method} ${endpoint}`);
    return { stdout: statusBlockFor(match), stderr: "", status: 0, timedOut: false };
  };
  return {
    calls,
    transport: createGitlabCliTransport({
      runner,
      environment: { PATH: "/opt/example/bin", TMPDIR: "/opt/example-tmp" },
      hostname: HOSTNAME,
    }),
  };
};

const clientOver = (transport: ProviderTransport): GitLabClient =>
  createGitLabClient({
    instance,
    credentials,
    ...({ ["projectPath"]: REPOSITORY_SLUG } as Record<"projectPath", string>),
    transport,
  });

const readerOver = (transport: ProviderTransport): GitLabLogExcerptReader =>
  createGitLabLogExcerptReader({
    instance,
    credentials,
    ...({ ["repositoryPath"]: REPOSITORY_SLUG } as Record<"repositoryPath", string>),
    transport,
  });

/** Drive the production surface the case names; the reader is not a client member. */
const invoke = async (shape: ShapeCase, transport: ProviderTransport): Promise<unknown> => {
  if (shape.reader) return await readerOver(transport).readLogExcerpt(String(shape.argument));
  const client = clientOver(transport);
  switch (shape.name) {
    case "readDeliveryRequest":
      return await client.readDeliveryRequest(Number(shape.argument));
    case "readPipelineRun":
      return await client.readPipelineRun(String(shape.argument));
    case "writeDeliveryRequestCreate":
    case "writeDeliveryRequestUpdate":
      return await client.writeDeliveryRequest(
        shape.argument as Parameters<GitLabClient["writeDeliveryRequest"]>[0],
      );
    case "resolveDeliveryThread":
      return await client.resolveDeliveryThread(
        shape.argument as Parameters<GitLabClient["resolveDeliveryThread"]>[0],
      );
    case "mergeDeliveryRequestMerged":
    case "mergeDeliveryRequestAlreadyMergedRefusal":
      return await client.mergeDeliveryRequest(
        shape.argument as Parameters<GitLabClient["mergeDeliveryRequest"]>[0],
      );
    default:
      throw new Error(`shape case names no known production surface: ${shape.name}`);
  }
};

describe("the shape guards: documented reads and writes through both production transports", () => {
  test("every case carries a documented provenance, and no case body was written by this suite", () => {
    expect(CASES.length).toBeGreaterThan(0);
    for (const shape of CASES) {
      expect(shape.provenance.length, shape.name).toBeGreaterThan(20);
      expect(shape.requests.length, shape.name).toBeGreaterThan(0);
    }
    expect(CASES.filter((shape) => shape.reader).map((shape) => shape.name)).toEqual([
      "readLogExcerpt",
    ]);
  });

  for (const shape of CASES) {
    test(`${shape.name} is identical across the native and CLI transports`, async () => {
      const network = scriptedFetchFor(shape);
      try {
        const cli = cliTransportFor(shape);
        const viaNative = await invoke(shape, createGitLabNativeTransport());
        const viaCli = await invoke(shape, cli.transport);
        expect(viaCli).toEqual(viaNative);
        // Both paths issue the case's own requests — no pagination difference.
        expect(network.calls).toHaveLength(shape.requests.length);
        expect(cli.calls).toHaveLength(shape.requests.length);
      } finally {
        network.restore();
      }
    });
  }
});

describe("the captured version is what the production probe accepts", () => {
  const capture = requireRecord(readJson(CAPTURE_FIXTURE), "glab-version-capture");

  test("the capture records its command, build, date and provenance", () => {
    expect(String(capture.command)).toBe("glab --version");
    expect(String(capture.build).length).toBeGreaterThan(0);
    expect(String(capture.capturedAt)).toMatch(/^\d{4}-\d{2}-\d{2}$/u);
    expect(String(capture.provenance).length).toBeGreaterThan(20);
    expect(String(capture.package).length).toBeGreaterThan(0);
  });

  test("the production probe parses the committed bytes and answers the captured version", async () => {
    const runner: GitlabChildRunner = async () => ({
      stdout: String(capture.stdout),
      stderr: String(capture.stderr),
      status: Number(capture.exitCode),
      timedOut: false,
    });
    const probe = await probeGitlabCli({
      runner,
      environment: { PATH: "/opt/example/bin", TMPDIR: "/opt/example-tmp" },
      hostname: HOSTNAME,
    });
    expect(probe).toEqual({ ok: true, version: String(capture.expectedVersion) });
  });

  test("a capture the parser cannot read is refused rather than defaulted into the window", async () => {
    const runner: GitlabChildRunner = async () => ({
      stdout: "glab: unknown command\n",
      stderr: "",
      status: 0,
      timedOut: false,
    });
    expect(
      await probeGitlabCli({
        runner,
        environment: { PATH: "/opt/example/bin", TMPDIR: "/opt/example-tmp" },
        hostname: HOSTNAME,
      }),
    ).toEqual({ ok: false, code: "provider.cli.capability-unsupported" });
  });
});

describe("the client's member set is unchanged by the shape guards", () => {
  test("the excerpt reader stays outside the client", () => {
    expect(
      Object.keys(clientOver({ send: async () => ({ status: 200, body: {} }) })).sort(),
    ).toEqual([
      "mergeDeliveryRequest",
      "readDeliveryRequest",
      "readPipelineRun",
      "resolveDeliveryThread",
      "writeDeliveryRequest",
    ]);
    expect(Object.keys(readerOver({ send: async () => ({ status: 200, body: "" }) }))).toEqual([
      "readLogExcerpt",
    ]);
  });
});
