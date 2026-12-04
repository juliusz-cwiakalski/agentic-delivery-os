/**
 * TC-GLB-PIPE-001..006 — pipelines-as-checks over GitLab.
 *
 * One bounded listing plus at most one job-listing request per pipeline; a
 * listing page whose returned length reaches the declared size fails the read as
 * possibly truncated; multiplicity is preserved; an unknown native job state
 * fails visibly; the two provider timestamps are copied verbatim.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { ADAPTER_OPERATIONS } from "../../../packages/core/src/contracts/index";
import { classifyPipelineRuns } from "../../../packages/core/src/domain/ci-result";
import { createEnvironmentCredentialPort } from "../../../packages/adapters/src/credentials/index";
import {
  createGitLabClient,
  type GitLabClient,
} from "../../../packages/adapters/src/gitlab/client";
import { fixtureBrand } from "../../fixtures/credentials/cases";
import {
  createFixtureTransport,
  installThrowingFetchGuard,
  requireRecord,
  requireValue,
  readJson,
  type FixtureRoute,
} from "./support";

const REPO_SLUG = "group-placeholder/project-placeholder";
const BASE = "https://gitlab.example.com";
const API_ROOT = `/api/v4/projects/${encodeURIComponent(REPO_SLUG)}`;

const doc = requireRecord(readJson("tests/fixtures/providers/gitlab/pipelines-jobs.json"), "depth");
const SHA = String(doc.sha);
const listing = requireRecord(doc.listing, "listing");
const jobs = requireRecord(doc.jobs, "jobs");
const unknownStateJobs = doc.unknownStateJobs;

const pipelinesUrl = (sha: string, perPage = 20): string =>
  `${BASE}${API_ROOT}/pipelines?sha=${encodeURIComponent(sha)}&per_page=${perPage}`;
const jobsUrl = (id: string | number): string => `${BASE}${API_ROOT}/pipelines/${id}/jobs`;

const instance = {
  instanceName: "gitlab",
  systemKind: "vcs" as const,
  baseUrl: BASE,
  authMethod: { mechanism: "anonymous" as const },
};
const credentials = createEnvironmentCredentialPort({ environment: {}, brand: fixtureBrand });

const clientWith = (
  routes: readonly FixtureRoute[],
): {
  readonly client: GitLabClient;
  readonly requests: ReturnType<typeof createFixtureTransport>["requests"];
} => {
  const transport = createFixtureTransport(routes);
  return {
    client: createGitLabClient({
      instance,
      credentials,
      ...({ ["projectPath"]: REPO_SLUG } as Record<"projectPath", string>),
      transport,
    }),
    requests: transport.requests,
  };
};

const defaultRoutes = (): FixtureRoute[] => {
  const routes: FixtureRoute[] = [{ url: pipelinesUrl(SHA), method: "GET", body: listing }];
  for (const [id, body] of Object.entries(jobs)) {
    routes.push({ url: jobsUrl(id), method: "GET", body });
  }
  return routes;
};

const pageOf = (count: number): Record<string, unknown> => ({
  sha: SHA,
  pipelines: Array.from({ length: count }, (_unused, index) => ({ id: 700 + index, sha: SHA })),
});

describe("TC-GLB-PIPE-001 multiplicity within a non-full listing page", () => {
  test("every pipeline is returned with its own identity and job set", async () => {
    const { client, requests } = clientWith(defaultRoutes());
    const runs = requireValue(await client.readPipelineRun(SHA), "pipelines");
    expect(runs.map((run) => run.identity.entityId)).toEqual(["601", "602"]);
    expect(runs[0]?.jobs.map((job) => job.jobName)).toEqual(["build", "unit"]);
    expect(runs[1]?.jobs.map((job) => job.jobName)).toEqual(["deploy"]);
    expect(requests).toHaveLength(3);
  });

  test("a listing page at the declared size fails; one shorter succeeds", async () => {
    const full = clientWith([{ url: pipelinesUrl(SHA), method: "GET", body: pageOf(20) }]);
    const failed = await full.client.readPipelineRun(SHA);
    expect(failed.ok).toBe(false);
    if (!failed.ok) {
      expect(failed.code).toBe("provider.payload.invalid");
      expect(failed.httpStatus).toBe(200);
      expect("detail" in failed ? failed.detail : "").toContain("returned 20");
    }

    const shortRoutes: FixtureRoute[] = [
      { url: pipelinesUrl(SHA), method: "GET", body: pageOf(19) },
      ...Array.from({ length: 19 }, (_unused, index) => ({
        url: jobsUrl(700 + index),
        method: "GET" as const,
        body: [],
      })),
    ];
    const shorter = clientWith(shortRoutes);
    const runs = requireValue(await shorter.client.readPipelineRun(SHA), "19 pipelines");
    expect(runs).toHaveLength(19);
  });
});

describe("TC-GLB-PIPE-002 a native job state outside the closed table fails visibly", () => {
  test("the failure names the pipeline and the unknown state", async () => {
    const { client } = clientWith([
      {
        url: pipelinesUrl(SHA),
        method: "GET",
        body: { sha: SHA, pipelines: [{ id: 601, sha: SHA }] },
      },
      { url: jobsUrl(601), method: "GET", body: unknownStateJobs },
    ]);
    const result = await client.readPipelineRun(SHA);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("provider.payload.invalid");
      expect("detail" in result ? result.detail : "").toContain("601");
      expect("detail" in result ? result.detail : "").toContain("unknown job state");
    }
  });
});

describe("TC-GLB-PIPE-003 provider timestamps are verbatim and no duration is derived", () => {
  test("the two timestamps are copied verbatim, absence stays absent, and the contract is unchanged", async () => {
    const { client } = clientWith(defaultRoutes());
    const runs = requireValue(await client.readPipelineRun(SHA), "pipelines");
    const [build, unit] = runs[0]?.jobs ?? [];
    expect(build).toEqual({
      jobName: "build",
      jobState: "succeeded",
      startedAt: "2026-12-04T10:00:00.123Z",
      completedAt: "2026-12-04T10:05:00.456Z",
    });
    expect(unit).toEqual({
      jobName: "unit",
      jobState: "failed",
      startedAt: "2026-12-04T10:05:01Z",
    });
    expect(Object.keys(build ?? {})).not.toContain("durationMs");
    expect(JSON.stringify(runs)).not.toContain("duration");
    const inventory = readFileSync("tests/fixtures/ports/v1-contract-inventory.json", "utf8");
    expect(inventory).toContain("PipelineRun");
    expect(inventory).not.toContain("durationMs");
  });
});

describe("TC-GLB-PIPE-004 the 1+N bounded composition", () => {
  test("one listing plus one job listing per pipeline, a failed job and its trace address", async () => {
    const { client, requests } = clientWith(defaultRoutes());
    const runs = requireValue(await client.readPipelineRun(SHA), "pipelines");
    expect(requests.map((request) => request.method)).toEqual(["GET", "GET", "GET"]);
    expect(requests[0]?.url).toBe(pipelinesUrl(SHA));
    expect(requests.slice(1).map((request) => request.url)).toEqual([jobsUrl(601), jobsUrl(602)]);
    for (const request of requests) {
      expect(new URL(request.url).searchParams.has("page")).toBe(false);
    }
    const failed = runs.flatMap((run) => run.jobs).filter((job) => job.jobState === "failed");
    expect(failed.map((job) => job.jobName)).toEqual(["unit"]);
    expect(runs[0]?.traceEvidence.map((trace) => trace.location)).toEqual([
      "https://gitlab.example.com/group-placeholder/project-placeholder/-/jobs/9101/trace",
      "https://gitlab.example.com/group-placeholder/project-placeholder/-/jobs/9102/trace",
    ]);
  });
});

describe("TC-GLB-PIPE-005 the pipeline classification matrix", () => {
  test("404 is not-found; other non-2xx carries its status; a transport failure has none", async () => {
    const notFound = clientWith([
      { url: pipelinesUrl(SHA), method: "GET", status: 404, body: { message: "none" } },
    ]);
    const first = await notFound.client.readPipelineRun(SHA);
    expect(first.ok).toBe(false);
    if (!first.ok) {
      expect(first.code).toBe("provider.not-found");
      expect(first.httpStatus).toBe(404);
    }
    for (const status of [403, 500] as const) {
      const refused = clientWith([
        { url: pipelinesUrl(SHA), method: "GET", status, body: { message: "no" } },
      ]);
      const result = await refused.client.readPipelineRun(SHA);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.httpStatus).toBe(status);
    }
    const transport = clientWith([]);
    const guard = installThrowingFetchGuard();
    try {
      const result = await transport.client.readPipelineRun(SHA);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(Object.hasOwn(result, "httpStatus")).toBe(false);
      expect(guard.calls).toEqual([]);
    } finally {
      guard.restore();
    }
  });

  test("a provider-asserted empty pipeline set is an observed empty success", async () => {
    const { client } = clientWith([
      { url: pipelinesUrl(SHA), method: "GET", body: { sha: SHA, pipelines: [] } },
    ]);
    const runs = requireValue(await client.readPipelineRun(SHA), "empty");
    expect(runs).toEqual([]);
  });
});

describe("TC-GLB-PIPE-006 pipeline checks map to the reference result classes", () => {
  test("failed, pending, succeeded and none follow the delivered classifier", () => {
    const run = (states: readonly ("succeeded" | "failed" | "running" | "skipped")[]) => [
      {
        identity: { systemName: "gitlab", entityId: "601" },
        pipelineName: "pipeline-601",
        jobs: states.map((state, index) => ({ jobName: `job-${index}`, jobState: state })),
        traceEvidence: [],
      },
    ];
    expect(classifyPipelineRuns(run(["succeeded", "skipped"]))).toBe("succeeded");
    expect(classifyPipelineRuns(run(["succeeded", "failed"]))).toBe("failed");
    expect(classifyPipelineRuns(run(["running"]))).toBe("pending");
    expect(classifyPipelineRuns(run([]))).toBe("none");
    expect([...ADAPTER_OPERATIONS]).toHaveLength(10);
  });
});
