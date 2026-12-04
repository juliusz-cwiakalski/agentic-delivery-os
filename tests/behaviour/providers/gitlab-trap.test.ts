/**
 * TC-GITLAB-001..003 — the GitLab trap catalog replayed offline.
 *
 * The merge-status table is exercised through the production resolver; the
 * mutation controls build a corrupted resolver (async → terminal, fallback
 * before detailed) and must fail naming the trap entry.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { TRACKER_ERROR_CLASS_IDS, TRACKER_FAMILY_OUTCOMES } from "@delivery-os/testkit";
import { createEnvironmentCredentialPort } from "../../../packages/adapters/src/credentials/index";
import {
  createGitLabClient,
  type GitLabClient,
} from "../../../packages/adapters/src/gitlab/client";
import { createGitLabLogExcerptReader } from "../../../packages/adapters/src/gitlab/log-excerpt";
import {
  createGitLabReviewStateResolver,
  GITLAB_MERGE_STATUS_RULES,
  type GitLabMergeStatusInput,
  type GitLabMergeStatusResolution,
  resolveGitLabReviewState,
} from "../../../packages/adapters/src/gitlab/merge-status";
import {
  type GitLabNormalizationContext,
  normalizePipelines,
} from "../../../packages/adapters/src/gitlab/normalize";
import type {
  DeliveryRequest,
  ExternalSystemInstance,
  PipelineRun,
} from "../../../packages/core/src/contracts/index";
import { fixtureBrand } from "../../fixtures/credentials/cases";
import {
  arrayField,
  createFixtureTransport,
  type FixtureRoute,
  installThrowingFetchGuard,
  readJson,
  requireRecord,
  requireValue,
  stringField,
} from "./support";
import {
  runTrapCatalog,
  type TrapAssertions,
  type TrapRun,
  type TrapRunOptions,
} from "./trap-harness";

const FIXTURES = "tests/fixtures/providers/gitlab";
const TRAPS = "tests/fixtures/providers/traps";
const MERGE_REQUESTS = `${FIXTURES}/merge-requests.json`;
const DISCUSSIONS = `${FIXTURES}/discussions.json`;
const PIPELINES = `${FIXTURES}/pipelines-per-commit.json`;
const MERGE_ASYNC = `${FIXTURES}/merge-status-async.json`;
const MERGE_MULTIVALUED = `${FIXTURES}/merge-status-multivalued.json`;
const PROJECT_PATH = "group-placeholder/project-placeholder";
const ENCODED_PROJECT = encodeURIComponent(PROJECT_PATH);

const instance: ExternalSystemInstance = {
  instanceName: "vcs-primary",
  systemKind: "vcs",
  baseUrl: "https://gitlab.example.com",
  authMethod: {
    mechanism: "credential-reference",
    reference: {
      referenceName: "gitlab-read",
      sourceKey: { style: "literal", name: "FIXTURE_GITLAB_TOKEN" },
    },
  },
};

const credentials = createEnvironmentCredentialPort({
  environment: { FIXTURE_GITLAB_TOKEN: "canary-gitlab-read-token" },
  brand: fixtureBrand,
});

const context: GitLabNormalizationContext = { systemName: instance.instanceName };

const mergeRequestUrl = (iid: number): string =>
  `${instance.baseUrl}/api/v4/projects/${ENCODED_PROJECT}/merge_requests/${iid}`;

const pipelinesUrl = (sha: string): string =>
  `${instance.baseUrl}/api/v4/projects/${ENCODED_PROJECT}/pipelines?sha=${encodeURIComponent(sha)}&per_page=20`;

const jobsUrl = (pipelineId: string | number): string =>
  `${instance.baseUrl}/api/v4/projects/${ENCODED_PROJECT}/pipelines/${encodeURIComponent(String(pipelineId))}/jobs`;

const discussionsUrl = (iid: number): string =>
  `${instance.baseUrl}/api/v4/projects/${ENCODED_PROJECT}/merge_requests/${iid}/discussions?per_page=100`;

const clientFor = (routes: readonly FixtureRoute[]): GitLabClient =>
  createGitLabClient({
    instance,
    credentials,
    projectPath: PROJECT_PATH,
    transport: createFixtureTransport(routes),
  });

const mergeRequests = arrayField(readJson(MERGE_REQUESTS), "merge_requests");
const discussions = arrayField(readJson(DISCUSSIONS), "read");
const pipelineFixture = readJson(PIPELINES);
const pipelines = arrayField(pipelineFixture, "pipelines");
const pipelineSha = stringField(pipelineFixture, "sha");

const itemAt = <T>(items: readonly T[], index: number): T => {
  const item = items[index];
  if (item === undefined) throw new Error(`fixture item ${index} is missing`);
  return item;
};

const mergeInput = (value: unknown): GitLabMergeStatusInput => {
  const record = requireRecord(value, "merge-status fixture");
  const mrState = stringField(record, "state");
  if (mrState === undefined) throw new Error("merge-status fixture has no state");
  const mergeStatus = stringField(record, "merge_status");
  const detailedMergeStatus = stringField(record, "detailed_merge_status");
  return {
    mrState,
    draft: record.draft === true,
    approvals: typeof record.approvals === "number" ? record.approvals : 0,
    ...(mergeStatus !== undefined ? { mergeStatus } : {}),
    ...(detailedMergeStatus !== undefined ? { detailedMergeStatus } : {}),
  };
};

// --- TC-GITLAB-001: MR reads ------------------------------------------------

const mergedRequestView = async (iid: number, body: unknown): Promise<DeliveryRequest> => {
  const client = clientFor([
    { url: mergeRequestUrl(iid), body },
    { url: discussionsUrl(iid), body: discussions },
  ]);
  return requireValue(await client.readDeliveryRequest(iid), `MR !${iid}`);
};

describe("TC-GITLAB-001 MR reads normalize to DeliveryRequest", () => {
  test("identity, refs, review state, and threads normalize truthfully", async () => {
    const view = await mergedRequestView(42, itemAt(mergeRequests, 0));
    expect(view.identity).toEqual({ systemName: instance.instanceName, entityId: "42" });
    expect(view.sourceRef).toBe("feat/GH-188/client-seeds-trap-catalogs");
    expect(view.targetRef).toBe("main-tools");
    expect(view.reviewState).toBe("approved");
    // Threads come from the discussion surface; only resolvable discussions
    // become threads, the count is the provider's, and the author facts are
    // asserted where the provider asserts them.
    expect(view.threads).toEqual([
      {
        threadId: "thread-1",
        resolved: true,
        commentCount: 3,
        authorLogin: "owner-placeholder",
        authorKind: "human",
      },
      {
        threadId: "thread-2",
        resolved: false,
        commentCount: 1,
        authorLogin: "reviewer-placeholder",
        authorKind: "human",
      },
      { threadId: "thread-4", resolved: true, commentCount: 1 },
    ]);
    expect(view.title).toBe("Client seeds with trap catalogs");
  });

  test("a draft MR stays draft and no provider-native field leaks", async () => {
    const view = await mergedRequestView(43, itemAt(mergeRequests, 1));
    expect(view.reviewState).toBe("draft");
    expect(Object.keys(view).sort()).toEqual(
      ["identity", "reviewState", "sourceRef", "targetRef", "threads", "title"].sort(),
    );
    expect(view.title).toBe("follow-up seed");
    const serialized = JSON.stringify(view);
    for (const native of ["detailed_merge_status", "source_branch", "web_url", "iid"]) {
      expect(serialized).not.toContain(native);
    }
  });

  test("replay is deterministic", async () => {
    const first = await mergedRequestView(42, itemAt(mergeRequests, 0));
    const second = await mergedRequestView(42, itemAt(mergeRequests, 0));
    expect(second).toEqual(first);
  });
});

// --- TC-GITLAB-002: pipeline multiplicity -----------------------------------

const pipelineCheck = async (
  read: (sha: string) => Promise<readonly PipelineRun[]>,
): Promise<void> => {
  if (pipelineSha === undefined) throw new Error("pipeline fixture has no sha");
  const runs = await read(pipelineSha);
  const identities = runs.map((run) => run.identity.entityId).sort();
  expect(identities).toEqual(["501", "502"]);
  for (const run of runs) {
    expect(run.identity.systemName).toBe(instance.instanceName);
    expect(run.jobs.length).toBeGreaterThan(0);
    for (const job of run.jobs) {
      expect(["queued", "running", "succeeded", "failed", "canceled", "skipped"]).toContain(
        job.jobState,
      );
    }
    expect(run.traceEvidence.length).toBeGreaterThan(0);
  }
  // Order-insensitive: the same set from a reversed payload, with the fetched
  // job pages mapped by pipeline identity.
  const jobsByPipeline = new Map<string, unknown>();
  for (const pipeline of pipelines) {
    const record = requireRecord(pipeline, "pipeline");
    jobsByPipeline.set(String(record.id), record.jobs);
  }
  const reversed = normalizePipelines(
    { pipelines: [...pipelines].reverse() },
    context,
    pipelineSha,
    { jobsByPipeline },
  );
  const reversedRuns = requireValue(reversed, "reversed pipelines");
  expect(reversedRuns.map((run) => run.identity.entityId).sort()).toEqual(identities);
};

const pipelineJobsRoute = (pipeline: unknown, sha: string, baseUrl = pipelinesUrl(sha)) => {
  const record = requireRecord(pipeline, "pipeline");
  const id = record.id;
  if (typeof id !== "number" && typeof id !== "string") throw new Error("pipeline has no id");
  return {
    url: baseUrl.endsWith("per_page=20") ? jobsUrl(id) : jobsUrl(id),
    body: record.jobs,
  };
};

const defaultPipelineReader = async (sha: string): Promise<readonly PipelineRun[]> => {
  const client = clientFor([
    { url: pipelinesUrl(sha), body: pipelineFixture },
    ...pipelines.map((pipeline) => pipelineJobsRoute(pipeline, sha)),
  ]);
  return requireValue(await client.readPipelineRun(sha), PIPELINES);
};

const dropOnePipelineReader = async (sha: string): Promise<readonly PipelineRun[]> => {
  const client = clientFor([
    {
      url: pipelinesUrl(sha),
      body: { provenance: "mutation-control", sha, pipelines: pipelines.slice(0, 1) },
    },
    ...pipelines.slice(0, 1).map((pipeline) => pipelineJobsRoute(pipeline, sha)),
  ]);
  return requireValue(await client.readPipelineRun(sha), "dropped pipeline control");
};

describe("TC-GITLAB-002 pipeline multiplicity per commit", () => {
  test("every reported pipeline is present with jobs and trace evidence", async () => {
    await pipelineCheck(defaultPipelineReader);
  });

  test("fixture reports distinct jobs and traces per pipeline", () => {
    expect(pipelines.length).toBe(2);
    expect(pipelines[0]).not.toEqual(pipelines[1]);
  });
});

// --- TC-GITLAB-003: merge status --------------------------------------------

type Resolver = (input: GitLabMergeStatusInput) => GitLabMergeStatusResolution;

const mergeAsyncCheck = (resolve: Resolver): void => {
  const input = mergeInput(readJson(MERGE_ASYNC));
  const resolution = resolve(input);
  expect(resolution.ok).toBe(true);
  if (!resolution.ok) return;
  expect(["merged", "closed"]).not.toContain(resolution.reviewState);
  expect(resolution.terminal).toBe(false);
  expect(resolution.reviewState).toBe("open");
  for (const native of [input.mergeStatus, input.detailedMergeStatus]) {
    if (native === undefined) continue;
    expect(
      GITLAB_MERGE_STATUS_RULES.some((rule) => rule.nativeValue === native),
      `${native} must be in the declared mapping`,
    ).toBe(true);
  }
};

const mergeMultivaluedCheck = (resolve: Resolver): void => {
  const input = mergeInput(readJson(MERGE_MULTIVALUED));
  const resolution = resolve(input);
  expect(resolution.ok).toBe(true);
  if (!resolution.ok) return;
  // detailed_merge_status ("mergeable") is authoritative over merge_status.
  expect(resolution.reviewState).toBe("open");
  expect(resolution.terminal).toBe(false);
  const unknown = resolve({
    mrState: input.mrState,
    draft: input.draft,
    approvals: input.approvals,
    detailedMergeStatus: "some_future_value",
  });
  expect(unknown.ok).toBe(false);
  if (!unknown.ok) expect(unknown.detail).toContain("some_future_value");
};

const asyncAsTerminalResolver = createGitLabReviewStateResolver(
  GITLAB_MERGE_STATUS_RULES.map((rule) =>
    rule.nativeValue === "checking" || rule.nativeValue === "unchecked"
      ? { ...rule, terminal: true, reviewStateWhenOpen: "merged" as const }
      : rule,
  ),
);

/** A corrupted precedence rule: merge_status wins over detailed_merge_status. */
const fallbackFirstResolver: Resolver = (input) => {
  const native = input.mergeStatus ?? input.detailedMergeStatus;
  if (input.mrState === "merged") return { ok: true, reviewState: "merged", terminal: true };
  if (input.mrState === "closed") return { ok: true, reviewState: "closed", terminal: true };
  if (input.draft) return { ok: true, reviewState: "draft", terminal: false };
  const rule = GITLAB_MERGE_STATUS_RULES.find((candidate) => candidate.nativeValue === native);
  if (rule === undefined) return { ok: false, detail: "unmapped" };
  return { ok: true, reviewState: rule.reviewStateWhenOpen, terminal: rule.terminal };
};

describe("TC-GITLAB-003 merge-status normalization", () => {
  test("the declared table covers the fixture value set", () => {
    const values = new Set<string>();
    for (const value of [readJson(MERGE_ASYNC), readJson(MERGE_MULTIVALUED)]) {
      const record = requireRecord(value, "merge-status fixture");
      const mergeStatus = stringField(record, "merge_status");
      const detailed = stringField(record, "detailed_merge_status");
      if (mergeStatus !== undefined) values.add(mergeStatus);
      if (detailed !== undefined) values.add(detailed);
    }
    for (const value of values) {
      expect(
        GITLAB_MERGE_STATUS_RULES.some((rule) => rule.nativeValue === value),
        `mapping is missing ${value}`,
      ).toBe(true);
    }
  });

  test("async values are non-terminal and multivalued values use the detailed field", () => {
    mergeAsyncCheck(resolveGitLabReviewState);
    mergeMultivaluedCheck(resolveGitLabReviewState);
  });
});

// --- The catalog ------------------------------------------------------------

const familyFixture = (family: string): void => {
  const document = requireRecord(
    readJson(`tests/fixtures/providers/gitlab/families/${family}.json`),
    `${family} fixture`,
  );
  if (document.provenance !== "hand-authored-synthetic 2026-11-18") {
    throw new Error(`${family}: provenance marker is missing`);
  }
  const expected = requireRecord(document.expected, `${family} expected`);
  const outcome = TRACKER_FAMILY_OUTCOMES[family as keyof typeof TRACKER_FAMILY_OUTCOMES];
  if (outcome === undefined) throw new Error(`${family}: family is not declared`);
  const classification = expected.classification;
  const valid =
    classification === "bounded-observation" ||
    (TRACKER_ERROR_CLASS_IDS as readonly string[]).includes(String(classification));
  if (!valid)
    throw new Error(`${family}: classification ${String(classification)} is not declared`);
};

const discussionPage = arrayField(readJson(DISCUSSIONS), "read");

const writeClient = (routes: readonly FixtureRoute[]): GitLabClient =>
  createGitLabClient({
    instance,
    credentials,
    projectPath: PROJECT_PATH,
    transport: createFixtureTransport(routes),
  });

const draftCheck = async (): Promise<void> => {
  const client = writeClient([
    {
      url: `${instance.baseUrl}/api/v4/projects/${ENCODED_PROJECT}/merge_requests`,
      method: "POST",
      status: 201,
      body: {
        iid: 43,
        id: 4300,
        title: "Draft: Crafted follow-up",
        state: "opened",
        draft: true,
        source_branch: "feat/x",
        target_branch: "main-tools",
        detailed_merge_status: "draft_status",
      },
    },
  ]);
  const created = requireValue(
    await client.writeDeliveryRequest({
      kind: "create",
      sourceRef: "feat/x",
      targetRef: "main-tools",
      title: "Crafted follow-up",
      body: "Body",
      draft: true,
    }),
    "draft create",
  );
  expect(created.reviewState).toBe("draft");
  expect(created.title).toBe("Crafted follow-up");
};

const landingCheck = async (): Promise<void> => {
  const transport = createFixtureTransport([
    {
      url: `${instance.baseUrl}/api/v4/projects/${ENCODED_PROJECT}/merge_requests/42/merge`,
      method: "PUT",
      body: { iid: 42, state: "merged", squash_commit_sha: "c".repeat(40) },
    },
  ]);
  const client = createGitLabClient({
    instance,
    credentials,
    projectPath: PROJECT_PATH,
    transport,
  });
  requireValue(
    await client.mergeDeliveryRequest({
      deliveryRequest: { systemName: instance.instanceName, entityId: "42" },
      strategy: "squash",
      commitTitle: "Subject",
      commitMessage: "Body",
    }),
    "landing",
  );
  const body = JSON.parse(String(transport.requests[0]?.body)) as Record<string, unknown>;
  expect(body.squash_commit_message).toBe("Subject\n\nBody");
  expect(body.squash).toBe(true);
};

const resolutionCheck = async (): Promise<void> => {
  const url = `${instance.baseUrl}/api/v4/projects/${ENCODED_PROJECT}/merge_requests/42/discussions/thread-1?resolved=true`;
  const client = writeClient([
    {
      url,
      method: "PUT",
      body: {
        id: "thread-1",
        notes: [{ id: 1, resolvable: true, resolved: true }],
      },
    },
  ]);
  const thread = requireValue(
    await client.resolveDeliveryThread({
      deliveryRequest: { systemName: instance.instanceName, entityId: "42" },
      threadId: "thread-1",
    }),
    "resolution",
  );
  expect(thread.resolved).toBe(true);
  const notFound = await writeClient([
    { url, method: "PUT", status: 404, body: { message: "gone" } },
  ]).resolveDeliveryThread({
    deliveryRequest: { systemName: instance.instanceName, entityId: "42" },
    threadId: "thread-1",
  });
  expect(notFound.ok).toBe(false);
  if (!notFound.ok) expect(notFound.httpStatus).toBe(404);
};

const jobsCompositionCheck = async (): Promise<void> => {
  const depth = requireRecord(
    readJson("tests/fixtures/providers/gitlab/pipelines-jobs.json"),
    "depth",
  );
  const sha = String(depth.sha);
  const listing = requireRecord(depth.listing, "listing");
  const jobPages = requireRecord(depth.jobs, "jobs");
  const transport = createFixtureTransport([
    {
      url: `${instance.baseUrl}/api/v4/projects/${ENCODED_PROJECT}/pipelines?sha=${encodeURIComponent(sha)}&per_page=20`,
      body: listing,
    },
    ...Object.entries(jobPages).map(([id, body]) => ({
      url: `${instance.baseUrl}/api/v4/projects/${ENCODED_PROJECT}/pipelines/${id}/jobs`,
      body,
    })),
  ]);
  const client = createGitLabClient({
    instance,
    credentials,
    projectPath: PROJECT_PATH,
    transport,
  });
  const runs = requireValue(await client.readPipelineRun(sha), "pipelines");
  expect(transport.requests).toHaveLength(3);
  expect(runs.flatMap((run) => run.jobs).some((job) => job.jobState === "failed")).toBe(true);
};

const excerptBoundCheck = async (): Promise<void> => {
  const trace = readFileSync("tests/fixtures/providers/gitlab/log-traces/over-cap.txt", "utf8");
  const reader = createGitLabLogExcerptReader({
    instance,
    credentials,
    repositoryPath: PROJECT_PATH,
    transport: createFixtureTransport([
      {
        url: `${instance.baseUrl}/api/v4/projects/${ENCODED_PROJECT}/jobs/9102/trace`,
        body: trace,
      },
    ]),
  });
  const excerpt = requireValue(await reader.readLogExcerpt("9102"), "excerpt");
  expect(excerpt.truncated).toBe(true);
  expect(excerpt.byteLength).toBe(8192);
};

const defaultAssertions: TrapAssertions = {
  "GITLAB-DISCUSSION-THREADS": async () => {
    const client = clientFor([
      { url: mergeRequestUrl(42), body: itemAt(mergeRequests, 0) },
      { url: discussionsUrl(42), body: discussionPage },
    ]);
    const view = requireValue(await client.readDeliveryRequest(42), "threads");
    expect(view.threads.map((thread) => thread.threadId)).toEqual([
      "thread-1",
      "thread-2",
      "thread-4",
    ]);
    const full = clientFor([
      { url: mergeRequestUrl(42), body: itemAt(mergeRequests, 0) },
      {
        url: discussionsUrl(42),
        body: arrayField(readJson(DISCUSSIONS), "atBound"),
      },
    ]);
    const failed = await full.readDeliveryRequest(42);
    expect(failed.ok).toBe(false);
  },
  "GITLAB-CONTENT-WRITE-DRAFT": draftCheck,
  "GITLAB-SQUASH-LANDING": landingCheck,
  "GITLAB-DISCUSSION-RESOLUTION": resolutionCheck,
  "GITLAB-PIPELINE-JOBS-1N": jobsCompositionCheck,
  "GITLAB-LOG-EXCERPT-BOUND": excerptBoundCheck,

  "GL-PIPELINE-MULTIPLICITY": () => pipelineCheck(defaultPipelineReader),
  "GL-MERGE-STATUS-ASYNC": () => {
    mergeAsyncCheck(resolveGitLabReviewState);
  },
  "GL-MERGE-STATUS-MULTIVALUED": () => {
    mergeMultivaluedCheck(resolveGitLabReviewState);
  },
  "GL339-AUTH-SHAPE": () => familyFixture("auth-shape"),
  "GL339-TRANSPORT-FAILURE": () => familyFixture("transport-failure"),
  "GL339-RATE-LIMIT": () => familyFixture("rate-limit"),
  "GL339-PAYLOAD-SHAPE": () => familyFixture("payload-shape"),
  "GL339-PAGINATION-TRUNCATION": () => familyFixture("pagination-truncation"),
};

const runWithGuard = async (options: Omit<TrapRunOptions, "provider">): Promise<TrapRun> => {
  const guard = installThrowingFetchGuard();
  try {
    const run = await runTrapCatalog({ ...options, provider: "gitlab" });
    expect(guard.calls).toEqual([]);
    return run;
  } finally {
    guard.restore();
  }
};

describe("TC-TRAP-002 GitLab trap catalog replays offline", () => {
  test("every GitLab trap entry passes", async () => {
    const run = await runWithGuard({ catalogRoot: TRAPS, assertions: defaultAssertions });
    expect(run.failures).toEqual([]);
    expect(run.results.map((result) => result.trapName)).toEqual([
      "GL-PIPELINE-MULTIPLICITY",
      "GL-MERGE-STATUS-ASYNC",
      "GL-MERGE-STATUS-MULTIVALUED",
      "GL339-AUTH-SHAPE",
      "GL339-TRANSPORT-FAILURE",
      "GL339-RATE-LIMIT",
      "GL339-PAYLOAD-SHAPE",
      "GL339-PAGINATION-TRUNCATION",
      "GITLAB-DISCUSSION-THREADS",
      "GITLAB-CONTENT-WRITE-DRAFT",
      "GITLAB-SQUASH-LANDING",
      "GITLAB-DISCUSSION-RESOLUTION",
      "GITLAB-PIPELINE-JOBS-1N",
      "GITLAB-LOG-EXCERPT-BOUND",
    ]);
  });

  test("double replay is identical", async () => {
    const first = await runWithGuard({ catalogRoot: TRAPS, assertions: defaultAssertions });
    const second = await runWithGuard({ catalogRoot: TRAPS, assertions: defaultAssertions });
    expect(second.results).toEqual(first.results);
  });

  test("mutated normalization fails naming the trap entry and fixture", async () => {
    const mutations: Array<{ trapName: string; assertion: () => Promise<void> | void }> = [
      {
        trapName: "GL-PIPELINE-MULTIPLICITY",
        assertion: () => pipelineCheck(dropOnePipelineReader),
      },
      {
        trapName: "GL-MERGE-STATUS-ASYNC",
        assertion: () => {
          mergeAsyncCheck(asyncAsTerminalResolver);
        },
      },
      {
        trapName: "GL-MERGE-STATUS-MULTIVALUED",
        assertion: () => {
          mergeMultivaluedCheck(fallbackFirstResolver);
        },
      },
    ];
    for (const mutation of mutations) {
      const run = await runWithGuard({
        catalogRoot: TRAPS,
        assertions: { ...defaultAssertions, [mutation.trapName]: mutation.assertion },
      });
      const failure = run.failures.find((message) => message.startsWith(mutation.trapName));
      expect(failure, `${mutation.trapName} mutation must fail`).toBeDefined();
      expect(failure).toContain("tests/fixtures/providers/gitlab/");
    }
  });

  test("an unfixtured pipeline path fails loudly", async () => {
    const transport = createFixtureTransport([]);
    const client = createGitLabClient({
      instance,
      credentials,
      projectPath: PROJECT_PATH,
      transport,
    });
    const guard = installThrowingFetchGuard();
    try {
      const result = await client.readPipelineRun("deadbeef");
      expect(result.ok).toBe(false);
      expect(guard.calls).toEqual([]);
      await expect(
        transport.send({ url: pipelinesUrl("deadbeef"), method: "GET", headers: {} }),
      ).rejects.toThrow(/unfixtured provider request/);
    } finally {
      guard.restore();
    }
  });
});
