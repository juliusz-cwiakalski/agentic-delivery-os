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
 * wire bytes), asserts the result is identical on both paths AND asserts the
 * NORMALIZED VALUE the case pins (`expected`, written from the documented shape
 * under the declared adapter rules). Parity alone is not a shape guard: a
 * normalizer that drops a documented thread or mis-maps a documented job state
 * passes parity and fails its `expected`. No hand-built `ProviderResponse`
 * enters this suite.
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
  readonly rejects: boolean;
  readonly argument: unknown;
  readonly requests: readonly ShapeRequest[];
  readonly expected: unknown;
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
    rejects: record.transport === "rejects",
    argument: record.argument,
    requests: requests.map(requestOf),
    expected: record.expected,
  };
};

const sectionOf = (key: string): readonly ShapeCase[] =>
  (Array.isArray(doc[key]) ? doc[key] : []).map((entry) => caseOf(entry, key));

const CASES: readonly ShapeCase[] = [...sectionOf("reads"), ...sectionOf("writes")];

/**
 * A scripted global `fetch` answering the case's wire bytes. The native arm uses
 * the PRODUCTION native transport over it, so the body decision (the raw text
 * under a `text/plain` request, JSON when it parses otherwise, and an empty
 * response as an absent body) is the delivered one rather than this suite's. A
 * `transport: "rejects"` case rejects after recording one attempt.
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
    if (shape.rejects) throw new Error("scripted transport failure");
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

/**
 * The `-i` block for one wire answer, rendered in the layout the pinned binary
 * prints: a status line and its LF, header lines each ending in CRLF, then the
 * bare CRLF of the empty header terminator. The block is SYNTHETIC (its status
 * reason and header set are this suite's), but the layout is the binary's; the
 * binary's own bytes are the committed loopback capture, replayed in
 * gitlab-cli-transport.test.ts.
 */
const statusBlockFor = (match: ShapeRequest): string => {
  const headers = `HTTP/2.0 ${match.status} X\ncontent-type: ${
    match.text ? "text/plain" : "application/json"
  }\r\n\r\n`;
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
    if (shape.rejects) throw new Error("scripted spawn failure");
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
    case "readDeliveryRequestNotFound":
    case "readDeliveryRequestOtherNon2xx":
    case "readDeliveryRequestMalformed":
    case "readDeliveryRequestTransportFailure":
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
    case "mergeDeliveryRequestRefusedUnmerged":
      return await client.mergeDeliveryRequest(
        shape.argument as Parameters<GitLabClient["mergeDeliveryRequest"]>[0],
      );
    default:
      throw new Error(`shape case names no known production surface: ${shape.name}`);
  }
};

/** The thread ids a read result carries, for the value control that names them. */
const threadIdsOf = (result: unknown): readonly string[] => {
  const value = requireRecord(requireRecord(result, "read result").value, "read value");
  const threads = Array.isArray(value.threads) ? value.threads : [];
  return threads.map((thread) => String(requireRecord(thread, "thread").threadId));
};

/** `<jobName>:<jobState>` per job of a pipeline read, for the control that names them. */
const jobStatesOf = (result: unknown): readonly string[] => {
  const runs = Array.isArray(requireRecord(result, "run result").value)
    ? (requireRecord(result, "run result").value as unknown[])
    : [];
  return runs.flatMap((run) => {
    const jobs = Array.isArray(requireRecord(run, "run").jobs)
      ? (requireRecord(run, "run").jobs as unknown[])
      : [];
    return jobs.map((job) => {
      const entry = requireRecord(job, "job");
      return `${String(entry.jobName)}:${String(entry.jobState)}`;
    });
  });
};

describe("the shape guards: documented reads and writes through both production transports", () => {
  test("every case carries a documented provenance and a pinned expected value", () => {
    expect(CASES.length).toBeGreaterThan(0);
    for (const shape of CASES) {
      expect(shape.provenance.length, shape.name).toBeGreaterThan(20);
      // A case without `expected` fails here rather than passing on parity.
      expect(shape.expected, shape.name).toBeDefined();
    }
    expect(CASES.map((shape) => shape.name)).toEqual([
      "readDeliveryRequest",
      "readPipelineRun",
      "readLogExcerpt",
      "readLogExcerptJsonObject",
      "readLogExcerptJsonNumber",
      "readLogExcerptJsonBoolean",
      "readLogExcerptJsonArray",
      "readLogExcerptJsonString",
      "readLogExcerptEnvelopeBytes",
      "readLogExcerptOverCap",
      "readDeliveryRequestNotFound",
      "readDeliveryRequestOtherNon2xx",
      "readDeliveryRequestMalformed",
      "readDeliveryRequestTransportFailure",
      "writeDeliveryRequestCreate",
      "writeDeliveryRequestUpdate",
      "resolveDeliveryThread",
      "mergeDeliveryRequestMerged",
      "mergeDeliveryRequestAlreadyMergedRefusal",
      "mergeDeliveryRequestRefusedUnmerged",
    ]);
    expect(CASES.filter((shape) => shape.reader).map((shape) => shape.name)).toEqual([
      "readLogExcerpt",
      "readLogExcerptJsonObject",
      "readLogExcerptJsonNumber",
      "readLogExcerptJsonBoolean",
      "readLogExcerptJsonArray",
      "readLogExcerptJsonString",
      "readLogExcerptEnvelopeBytes",
      "readLogExcerptOverCap",
    ]);
  });

  for (const shape of CASES) {
    test(`${shape.name} answers its pinned value identically across the native and CLI transports`, async () => {
      const network = scriptedFetchFor(shape);
      try {
        const cli = cliTransportFor(shape);
        const viaNative = await invoke(shape, createGitLabNativeTransport());
        const viaCli = await invoke(shape, cli.transport);
        // The parity arm still proves cross-transport identity ...
        expect(viaCli, `${shape.name} parity`).toEqual(viaNative);
        // Two named value controls make the reviewer's mutations fail by name:
        // a dropped discussion is an empty thread set, and a mis-mapped job
        // state names the job and the state it should have.
        if (shape.name === "readDeliveryRequest") {
          expect(threadIdsOf(viaNative), "readDeliveryRequest thread ids").toEqual([
            "discussion-placeholder",
          ]);
          expect(threadIdsOf(viaCli), "readDeliveryRequest thread ids (cli)").toEqual([
            "discussion-placeholder",
          ]);
        }
        if (shape.name === "readPipelineRun") {
          expect(jobStatesOf(viaNative), "readPipelineRun job states").toEqual([
            "build:succeeded",
            "unit:failed",
          ]);
          expect(jobStatesOf(viaCli), "readPipelineRun job states (cli)").toEqual([
            "build:succeeded",
            "unit:failed",
          ]);
        }
        // ... and the value pins are what make the guard a shape guard.
        expect(viaNative, `${shape.name} native`).toEqual(shape.expected);
        expect(viaCli, `${shape.name} cli`).toEqual(shape.expected);
        // One attempt per declared request on each path, whatever the case: no
        // retry, no pagination difference, and a refusing transport is not
        // retried on the other one.
        const attempts = shape.rejects ? 1 : shape.requests.length;
        expect(network.calls, `${shape.name} native attempts`).toHaveLength(attempts);
        expect(cli.calls, `${shape.name} cli attempts`).toHaveLength(attempts);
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
      "archiveTag",
      "listLandedRequestsSince",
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
