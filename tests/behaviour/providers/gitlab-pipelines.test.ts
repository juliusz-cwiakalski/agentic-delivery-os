/**
 * TC-GLB-PIPE-001..006 — pipelines-as-checks over GitLab, over the provider's
 * documented shapes.
 *
 * One bounded listing (the provider's BARE ARRAY) plus at most one job listing
 * per pipeline returned, each job page carrying the declared `per_page` and
 * failing the read when its returned length reaches that size; a listing page
 * that reaches its own declared size fails the read; multiplicity is preserved;
 * every documented native job state normalizes and an unknown one fails
 * visibly; the two provider timestamps are copied verbatim beside the
 * provider's own duration fields; and each job's trace address derives from the
 * provider's job id and is the address the excerpt read consumes.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { ADAPTER_OPERATIONS } from "../../../packages/core/src/contracts/index";
import { classifyPipelineRuns } from "../../../packages/core/src/domain/ci-result";
import { createEnvironmentCredentialPort } from "../../../packages/adapters/src/credentials/index";
import {
  createGitLabClient,
  GITLAB_JOB_PAGE_SIZE,
  type GitLabClient,
} from "../../../packages/adapters/src/gitlab/client";
import { createGitLabLogExcerptReader } from "../../../packages/adapters/src/gitlab/log-excerpt";
import { GITLAB_JOB_STATES } from "../../../packages/adapters/src/gitlab/normalize";
import { fixtureBrand } from "../../fixtures/credentials/cases";
import {
  createFixtureTransport,
  installThrowingFetchGuard,
  readJson,
  requireRecord,
  requireValue,
  type FixtureRoute,
} from "./support";

const REPO_SLUG = "group-placeholder/project-placeholder";
const BASE = "https://gitlab.example.com";
const API_ROOT = `/api/v4/projects/${encodeURIComponent(REPO_SLUG)}`;
const REPOSITORY_API_ROOT = `${BASE}${API_ROOT}`;

const doc = requireRecord(readJson("tests/fixtures/providers/gitlab/pipelines-jobs.json"), "depth");
const SHA = String(doc.sha);
const listing = doc.listing;
if (!Array.isArray(listing)) throw new Error("the provider's listing is a bare array");
const jobs = requireRecord(doc.jobs, "jobs");
const unknownStateJobs = doc.unknownStateJobs;
const undocumentedQueuedJob = doc.undocumentedQueuedJob;
const missingIdJob = doc.missingIdJob;
const documentedStateJobs = doc.documentedStateJobs;
const jobPageAtSize = doc.jobPageAtSize;
const jobPageShort = doc.jobPageShort;

const pipelinesUrl = (sha: string, perPage = 20): string =>
  `${BASE}${API_ROOT}/pipelines?sha=${encodeURIComponent(sha)}&per_page=${perPage}`;
const jobsUrl = (id: string | number): string =>
  `${BASE}${API_ROOT}/pipelines/${id}/jobs?per_page=${GITLAB_JOB_PAGE_SIZE}`;
const traceUrl = (jobId: string | number): string => `${BASE}${API_ROOT}/jobs/${jobId}/trace`;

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

const pipelinePage = (count: number): Record<string, unknown>[] =>
  Array.from({ length: count }, (_unused, index) => ({
    id: 700 + index,
    iid: 100 + index,
    status: "success",
    source: "push",
    ref: "main-tools",
    sha: SHA,
    created_at: "2026-12-04T09:00:00.000Z",
    updated_at: "2026-12-04T09:20:00.000Z",
  }));

const pageRoutes = (count: number): FixtureRoute[] => [
  { url: pipelinesUrl(SHA), method: "GET", body: pipelinePage(count) },
  ...Array.from({ length: count }, (_unused, index) => ({
    url: jobsUrl(700 + index),
    method: "GET" as const,
    body: [],
  })),
];

describe("TC-GLB-PIPE-001 multiplicity within a non-full listing page", () => {
  test("every pipeline the provider reports is returned with its own identity and job set", async () => {
    const { client, requests } = clientWith(defaultRoutes());
    const runs = requireValue(await client.readPipelineRun(SHA), "pipelines");
    expect(runs.map((run) => run.identity.entityId)).toEqual(["601", "602", "603"]);
    expect(runs[0]?.jobs.map((job) => job.jobName)).toEqual(["build", "unit"]);
    expect(runs[1]?.jobs.map((job) => job.jobName)).toEqual(["deploy"]);
    expect(runs[2]?.jobs.map((job) => job.jobName)).toEqual(["lint"]);
    // Order follows the provider's listing order and nothing collapses.
    expect(new Set(runs.map((run) => run.identity.entityId)).size).toBe(3);
    expect(requests).toHaveLength(4);
  });

  test("a listing page at the declared size fails; one shorter succeeds", async () => {
    const full = clientWith([{ url: pipelinesUrl(SHA), method: "GET", body: pipelinePage(20) }]);
    const failed = await full.client.readPipelineRun(SHA);
    expect(failed.ok).toBe(false);
    if (!failed.ok) {
      expect(failed.code).toBe("provider.payload.invalid");
      expect(failed.httpStatus).toBe(200);
      expect("detail" in failed ? failed.detail : "").toContain("returned 20");
      expect("detail" in failed ? failed.detail : "").toContain("20");
    }

    const shorter = clientWith(pageRoutes(19));
    const runs = requireValue(await shorter.client.readPipelineRun(SHA), "19 pipelines");
    expect(runs).toHaveLength(19);
    expect(runs.map((run) => run.identity.entityId)[0]).toBe("700");
  });

  test("neither arm requests a follow-up page and no count is read", async () => {
    const shorter = clientWith(pageRoutes(19));
    await shorter.client.readPipelineRun(SHA);
    expect(
      shorter.requests.filter((request) => request.url.startsWith(pipelinesUrl(SHA))),
    ).toHaveLength(1);
    for (const request of shorter.requests) {
      const url = new URL(request.url);
      expect(url.searchParams.has("page")).toBe(false);
      expect(url.searchParams.has("total")).toBe(false);
    }
  });
});

describe("TC-GLB-PIPE-002 the documented job-state vocabulary", () => {
  test("the table's native key set is exactly the provider's thirteen documented values", () => {
    expect(Object.keys(GITLAB_JOB_STATES).sort()).toEqual(
      [
        "canceled",
        "canceling",
        "created",
        "failed",
        "manual",
        "pending",
        "preparing",
        "running",
        "scheduled",
        "skipped",
        "success",
        "waiting_for_callback",
        "waiting_for_resource",
      ].sort(),
    );
    expect(Object.keys(GITLAB_JOB_STATES)).toHaveLength(13);
    const closed = ["queued", "running", "succeeded", "failed", "canceled", "skipped"];
    for (const state of Object.values(GITLAB_JOB_STATES)) {
      expect(closed).toContain(state);
    }
    // The undocumented native `queued` has no row.
    expect(Object.hasOwn(GITLAB_JOB_STATES, "queued")).toBe(false);
  });

  for (const arm of [
    { name: "an unknown native status", jobs: unknownStateJobs, expected: "sideways" },
    { name: "the undocumented native queued", jobs: undocumentedQueuedJob, expected: "queued" },
  ] as const) {
    test(`${arm.name} fails visibly, naming the state and the pipeline`, async () => {
      const { client } = clientWith([
        { url: pipelinesUrl(SHA), method: "GET", body: [{ id: 601, sha: SHA }] },
        { url: jobsUrl(601), method: "GET", body: arm.jobs },
      ]);
      const result = await client.readPipelineRun(SHA);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.code).toBe("provider.payload.invalid");
        expect("detail" in result ? result.detail : "").toContain("601");
        expect("detail" in result ? result.detail : "").toContain("unknown job state");
        expect("detail" in result ? result.detail : "").toContain(arm.expected);
      }
    });
  }

  test("one arm per documented state normalizes as the table declares", async () => {
    const { client } = clientWith([
      { url: pipelinesUrl(SHA), method: "GET", body: [{ id: 601, sha: SHA }] },
      { url: jobsUrl(601), method: "GET", body: documentedStateJobs },
    ]);
    const runs = requireValue(await client.readPipelineRun(SHA), "documented states");
    const declared = Object.fromEntries(
      (documentedStateJobs as readonly Record<string, unknown>[]).map((job) => [
        String(job.name),
        GITLAB_JOB_STATES[String(job.status)],
      ]),
    );
    for (const job of runs[0]?.jobs ?? []) {
      expect(job.jobState).toBe(declared[job.jobName] as string);
    }
    expect(runs[0]?.jobs).toHaveLength(13);
  });
});

describe("TC-GLB-PIPE-003 provider timestamps are verbatim and no duration is derived", () => {
  test("the two timestamps are copied verbatim, absence stays absent, and the contract is unchanged", async () => {
    const { client } = clientWith(defaultRoutes());
    const runs = requireValue(await client.readPipelineRun(SHA), "pipelines");
    const [build, unit] = runs[0]?.jobs ?? [];
    // The provider-shaped job objects carry `duration` and `queued_duration`;
    // neither reaches the normalized job, and nothing is derived from the span.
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

describe("TC-GLB-PIPE-004 the bounded 1+N composition and the trace address", () => {
  test("one listing plus one job listing per pipeline, each with the declared per_page", async () => {
    const { client, requests } = clientWith(defaultRoutes());
    const runs = requireValue(await client.readPipelineRun(SHA), "pipelines");
    expect(requests.map((request) => request.method)).toEqual(["GET", "GET", "GET", "GET"]);
    expect(requests[0]?.url).toBe(pipelinesUrl(SHA));
    expect(requests.slice(1).map((request) => request.url)).toEqual([
      jobsUrl(601),
      jobsUrl(602),
      jobsUrl(603),
    ]);
    for (const request of requests) {
      const url = new URL(request.url);
      expect(url.searchParams.has("page")).toBe(false);
    }
    for (const request of requests.slice(1)) {
      expect(new URL(request.url).searchParams.get("per_page")).toBe(String(GITLAB_JOB_PAGE_SIZE));
    }
    // No request addresses a single job, and nothing is retried.
    expect(new Set(requests.map((request) => request.url)).size).toBe(requests.length);
    const failed = runs.flatMap((run) => run.jobs).filter((job) => job.jobState === "failed");
    expect(failed.map((job) => job.jobName)).toEqual(["unit"]);
  });

  test("one trace address per job, in the provider's job order, derived from the job id", async () => {
    const { client } = clientWith(defaultRoutes());
    const runs = requireValue(await client.readPipelineRun(SHA), "pipelines");
    expect(runs[0]?.jobs.map((job) => job.jobName)).toEqual(["build", "unit"]);
    expect(runs[0]?.traceEvidence).toEqual([
      { evidenceName: "job-log", location: traceUrl(9101) },
      { evidenceName: "job-log", location: traceUrl(9102) },
    ]);
    expect(runs[1]?.traceEvidence).toEqual([{ evidenceName: "job-log", location: traceUrl(9103) }]);
    expect(runs[2]?.traceEvidence).toEqual([{ evidenceName: "job-log", location: traceUrl(9104) }]);
    // The address never comes from a `trace` object the provider does not send.
    expect(JSON.stringify(runs)).not.toContain('"trace":');
  });

  test("the failed job's address is the URL the excerpt read requests, end to end", async () => {
    const { client } = clientWith(defaultRoutes());
    const runs = requireValue(await client.readPipelineRun(SHA), "pipelines");
    const unitIndex = runs[0]?.jobs.findIndex((job) => job.jobName === "unit") ?? -1;
    expect(unitIndex).toBeGreaterThanOrEqual(0);
    const address = runs[0]?.traceEvidence[unitIndex]?.location;
    expect(typeof address).toBe("string");
    const transport = createFixtureTransport([
      { url: String(address), method: "GET", body: "unit job log\n" },
    ]);
    const reader = createGitLabLogExcerptReader({
      instance,
      credentials,
      ...({ ["repositoryPath"]: REPO_SLUG } as Record<"repositoryPath", string>),
      transport,
    });
    const excerpt = requireValue(await reader.readLogExcerpt("9102"), "excerpt");
    expect(transport.requests).toHaveLength(1);
    expect(transport.requests[0]?.url).toBe(address);
    expect(excerpt.jobId).toBe("9102");
  });

  test("a job page at the declared size fails the read; one shorter succeeds", async () => {
    const full = clientWith([
      { url: pipelinesUrl(SHA), method: "GET", body: [{ id: 601, sha: SHA }] },
      { url: jobsUrl(601), method: "GET", body: jobPageAtSize },
    ]);
    const failed = await full.client.readPipelineRun(SHA);
    expect(failed.ok).toBe(false);
    if (!failed.ok) {
      expect(failed.code).toBe("provider.payload.invalid");
      expect(failed.httpStatus).toBe(200);
      expect("detail" in failed ? failed.detail : "").toContain(
        `returned ${(jobPageAtSize as unknown[]).length}`,
      );
      expect("detail" in failed ? failed.detail : "").toContain(String(GITLAB_JOB_PAGE_SIZE));
    }
    expect(full.requests).toHaveLength(2);

    const short = clientWith([
      { url: pipelinesUrl(SHA), method: "GET", body: [{ id: 601, sha: SHA }] },
      { url: jobsUrl(601), method: "GET", body: jobPageShort },
    ]);
    const runs = requireValue(await short.client.readPipelineRun(SHA), "short job page");
    expect(runs[0]?.jobs).toHaveLength((jobPageShort as unknown[]).length);
    expect(short.requests).toHaveLength(2);
  });

  test("a job entry without the provider's id fails the read visibly", async () => {
    const { client } = clientWith([
      { url: pipelinesUrl(SHA), method: "GET", body: [{ id: 601, sha: SHA }] },
      { url: jobsUrl(601), method: "GET", body: missingIdJob },
    ]);
    const result = await client.readPipelineRun(SHA);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect("detail" in result ? result.detail : "").toContain("601");
      expect("detail" in result ? result.detail : "").toContain("no provider id");
    }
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
      if (!result.ok) {
        expect(result.code).toBe("provider.payload.invalid");
        expect(result.httpStatus).toBe(status);
      }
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

  test("the provider's empty bare array is an observed empty success; a wrapper object is not", async () => {
    const empty = clientWith([{ url: pipelinesUrl(SHA), method: "GET", body: [] }]);
    expect(requireValue(await empty.client.readPipelineRun(SHA), "empty")).toEqual([]);

    for (const wrapper of [
      { pipelines: [] },
      { sha: SHA, pipelines: [] },
      { unexpected: "shape" },
      " \n",
    ]) {
      const refused = clientWith([{ url: pipelinesUrl(SHA), method: "GET", body: wrapper }]);
      const result = await refused.client.readPipelineRun(SHA);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.code).toBe("provider.payload.invalid");
        expect(result.httpStatus).toBe(200);
        expect("detail" in result ? result.detail : "").toContain("not an array");
      }
    }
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
