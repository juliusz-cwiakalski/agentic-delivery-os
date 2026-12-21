/** TC-CLOSE-010/011/015/016/040/052/056/067 — end-to-end transaction flows. */
import { describe, expect, setDefaultTimeout, test } from "bun:test";

setDefaultTimeout(120_000);

import { mkdirSync, mkdtempSync } from "node:fs";
import { join } from "node:path";
import { createEnvironmentCredentialPort } from "../../packages/adapters/src/credentials/index";
import { createGitLabClient } from "../../packages/adapters/src/gitlab/client";
import { createCloseoutCommandDefinition } from "../../packages/cli/src/commands/closeout";
import {
  type CloseoutComposition,
  createCloseoutCommandRuntime,
  createCloseoutComposition,
  createConfigProgram,
} from "../../packages/cli/src/edge";
import type { CliDependencies } from "../../packages/cli/src/index";
import { runCli } from "../../packages/cli/src/index";
import type { ExternalSystemInstance } from "../../packages/core/src/contracts/index";
import { CLOSEOUT_INTEGRATION_BASE } from "../../packages/core/src/contracts/index";
import { readCloseoutHistory } from "../../packages/core/src/state/index";
import { GITLAB_CLOSEOUT_CAPABILITIES } from "../fixtures/closeout/capabilities";
import { closeoutData, errorOf, runCloseoutCli } from "../fixtures/closeout/cli";
import {
  blockersUrl,
  dependenciesUrl,
  githubBlockersFixture,
  githubIssueFixture,
  githubReviewThreadsFixture,
  graphqlUrl,
  issueUrl,
  makeGithubClient,
  pullsUrl,
} from "../fixtures/closeout/github-client";
import {
  CLOSEOUT_TIMESTAMP,
  makeFacts,
  makeGit,
  makeMergedRequest,
  makeProvider,
  makeState,
  makeWorkItem,
  observed,
  SYNTHETIC_BRAND,
  WORK_ITEM_REF,
} from "../fixtures/closeout/harness";
import { fakeInvalidPayload, fakeNotFound } from "../fixtures/closeout/read-observation";
import { createTempRepo, type TempRepo } from "../fixtures/closeout/temp-git";
import { fixtureBrand } from "../fixtures/credentials/cases";
import { makeIdentity, openStore, removeRoot } from "../fixtures/state/harness";
import { bufferSink } from "../golden/helpers";
import { createFixtureTransport, readJson } from "./providers/support";

describe("TC-CLOSE-010/011 dry-run and apply happy path", () => {
  test("plan performs no mutation and apply executes the seven-step order", async () => {
    const planRun = await runCloseoutCli(["closeout", WORK_ITEM_REF, "--json"]);
    expect(planRun.exitCode).toBe(0);
    expect(planRun.provider.calls).toEqual([]);
    expect(planRun.git.calls).toEqual([]);
    expect(planRun.state.fence.appends).toBe(0);

    const applyRun = await runCloseoutCli(["closeout", WORK_ITEM_REF, "--apply", "--json"]);
    expect(applyRun.exitCode).toBe(0);
    const kinds = applyRun.provider.calls.map((call) => call.kind);
    expect(kinds[0]).toBe("transitionWorkItem");
    expect(kinds).toContain("resolveDeliveryThread");
    expect(kinds.indexOf("transitionWorkItem")).toBeLessThan(kinds.indexOf("writeWorkItem"));
    expect(applyRun.git.calls.map((call) => call.kind)).toEqual([
      "restoreCheckout",
      "deleteBranch",
    ]);
    expect(closeoutData(applyRun.envelope).mode).toBe("applied");
  }, 30_000);

  test("a re-run in a fresh composition performs zero duplicate effects", async () => {
    const state = makeState();
    const first = await runCloseoutCli(["closeout", WORK_ITEM_REF, "--apply", "--json"], {
      state,
    });
    expect(first.exitCode).toBe(0);
    const records = state.records.length;
    const second = await runCloseoutCli(["closeout", WORK_ITEM_REF, "--apply", "--json"], {
      state,
    });
    expect(second.exitCode).toBe(0);
    expect(second.provider.calls).toEqual([]);
    expect(second.git.calls).toEqual([]);
    expect(state.records.length).toBe(records);
  }, 30_000);
});

describe("TC-CLOSE-056 declared-gap transaction", () => {
  test("a GitLab-style declaration succeeds with gaps and falls back to the integration base", async () => {
    const run = await runCloseoutCli(["closeout", WORK_ITEM_REF, "--apply", "--json"], {
      facts: makeFacts({
        observedWorkItem: { observation: "unavailable" },
        mergedRequest: observed(makeMergedRequest()),
        provider: { systemName: "gitlab", capabilities: GITLAB_CLOSEOUT_CAPABILITIES },
      }),
    });
    expect(run.exitCode).toBe(0);
    const data = closeoutData(run.envelope);
    expect(data.baseRef).toBe(CLOSEOUT_INTEGRATION_BASE);
    expect(data.steps.find((step) => step.stepId === "ticket-to-done")?.outcome).toBe(
      "skipped-gap",
    );
    // The declaration now supports `resolve-delivery-thread`, so the thread step
    // is composed instead of skipped; the remaining gaps still skip.
    expect(data.steps.find((step) => step.stepId === "comment-resolution")?.outcome).toBe(
      "applied",
    );
    expect(data.steps.find((step) => step.stepId === "ticket-to-done")?.outcome).toBe(
      "skipped-gap",
    );
    for (const stepId of ["lifecycle-label-sweep", "unassign", "owed-flip-sweep"]) {
      expect(["skipped-gap", "skipped-noop"]).toContain(
        data.steps.find((step) => step.stepId === stepId)?.outcome as string,
      );
    }
  }, 30_000);
});

describe("TC-CLOSE-052 provider failure and local restore", () => {
  test("apply restores the checkout, retains the branch, and converges on re-run", async () => {
    const state = makeState();
    const failing = makeProvider({
      writeWorkItem: { ok: false, code: "closeout.write.failed", detail: "synthetic" },
    });
    const first = await runCloseoutCli(["closeout", WORK_ITEM_REF, "--apply", "--json"], {
      state,
      provider: failing,
    });
    expect(first.exitCode).toBe(2);
    expect(errorOf(first.envelope).code).toBe("closeout.write.failed");
    expect(first.git.calls.map((call) => call.kind)).toContain("restoreCheckout");
    expect(first.git.calls.map((call) => call.kind)).not.toContain("deleteBranch");

    const healed = await runCloseoutCli(["closeout", WORK_ITEM_REF, "--apply", "--json"], {
      state,
    });
    expect(healed.exitCode).toBe(0);
    expect(healed.git.calls.map((call) => call.kind)).toContain("deleteBranch");
  }, 30_000);
});

describe("TC-CLOSE-067 not-found versus malformed target", () => {
  test("not-found exits 1 with zero writes; invalid exits 2 as provider.payload.invalid", async () => {
    const notFound = await runCloseoutCli(["closeout", WORK_ITEM_REF, "--apply", "--json"], {
      facts: makeFacts({ observedWorkItem: fakeNotFound() }),
    });
    expect(notFound.exitCode).toBe(1);
    expect(errorOf(notFound.envelope).code).toBe("closeout.target.unobserved");
    expect(notFound.state.fence.acquired).toBe(0);
    const invalid = await runCloseoutCli(["closeout", WORK_ITEM_REF, "--json"], {
      facts: makeFacts({ observedWorkItem: fakeInvalidPayload() }),
    });
    expect(invalid.exitCode).toBe(2);
    expect(errorOf(invalid.envelope).code).toBe("provider.payload.invalid");
  }, 30_000);
});

describe("TC-CLOSE-040 thread write failure and retry", () => {
  test("a thread failure is closeout.write.failed and a retry converges", async () => {
    const state = makeState();
    const failing = makeProvider({
      resolveDeliveryThread: { ok: false, code: "closeout.write.failed", detail: "thread" },
    });
    const first = await runCloseoutCli(["closeout", WORK_ITEM_REF, "--apply", "--json"], {
      state,
      provider: failing,
    });
    expect(first.exitCode).toBe(2);
    const second = await runCloseoutCli(["closeout", WORK_ITEM_REF, "--apply", "--json"], {
      state,
    });
    expect(second.exitCode).toBe(0);
    expect(second.provider.calls.some((call) => call.kind === "resolveDeliveryThread")).toBe(true);
  }, 30_000);
});

describe("TC-CLOSE-006 absent merged head refuses deletion", () => {
  test("without a merged head the branch is retained", async () => {
    const run = await runCloseoutCli(["closeout", WORK_ITEM_REF, "--apply", "--json"], {
      facts: makeFacts({
        observedWorkItem: observed(makeWorkItem()),
        mergedRequest: observed(makeMergedRequest({ headSha: undefined })),
      }),
    });
    expect(run.exitCode).toBe(1);
    expect(errorOf(run.envelope).code).toBe("closeout.branch.unsafe");
    expect(run.git.calls.map((call) => call.kind)).not.toContain("deleteBranch");
  }, 30_000);
});

describe("TC-CLOSE-010/011 production composition over the real git seam", () => {
  test("the registered closeout command drives plan and apply end to end", async () => {
    const repo: TempRepo = createTempRepo();
    const stateRoot = (() => {
      const base = join(process.cwd(), "tmp", "tmpdir");
      mkdirSync(base, { recursive: true });
      return mkdtempSync(join(base, "gh183-composition-"));
    })();
    try {
      const identity = makeIdentity(stateRoot);
      const { store } = openStore(identity);
      const mergedPull = {
        number: 504,
        state: "closed",
        merged_at: "2026-10-31T18:42:11Z",
        draft: false,
        reviewDecision: "APPROVED",
        head: { ref: repo.deliveryBranch, sha: repo.deliveryHead },
        base: { ref: repo.baseRef },
      };
      const { client } = makeGithubClient([
        { method: "GET", url: issueUrl(183), body: githubIssueFixture() },
        { method: "PATCH", url: issueUrl(183), body: { number: 183, state: "closed" } },
        { method: "GET", url: pullsUrl(20), body: [mergedPull] },
        { method: "GET", url: blockersUrl(183, 200), body: githubBlockersFixture(183) },
        { method: "GET", url: dependenciesUrl(183, 200), body: [] },
        {
          method: "POST",
          url: graphqlUrl,
          requestBodyContains: "reviewThreads",
          body: githubReviewThreadsFixture(),
        },
        {
          method: "POST",
          url: graphqlUrl,
          requestBodyContains: "resolveReviewThread",
          body: readJson("tests/fixtures/providers/github/graphql-resolve-thread.json"),
        },
      ]);
      const composition = createCloseoutComposition({
        workspaceId: "workspace-a",
        provider: { kind: "github", client },
        git: { cwd: repo.directory, timeoutMs: 10_000 },
        store,
        nowIso: () => CLOSEOUT_TIMESTAMP,
        newFenceToken: () => "fence-production",
        retro: { available: true, collected: false },
        sessions: { available: true, sessionIds: [] },
      });
      const built = createConfigProgram({
        workingName: "synthetic",
        environment: {},
        cwd: repo.directory,
        homeDirectory: repo.directory,
        platform: "linux",
        fs: { exists: () => false, readText: () => "" },
        repositoryIo: { exists: () => false, isFile: () => false, readText: () => "" },
        closeout: composition,
      });
      expect(built.ok).toBe(true);
      if (!built.ok) return;
      const deps: CliDependencies = {
        brand: built.brand,
        clock: { now: () => 1 },
        newRunId: () => "run-production-closeout",
        secrets: [],
        program: built.program,
      };

      const planOut = bufferSink();
      const planErr = bufferSink();
      const planExit = await runCli(
        ["closeout", "GH-183", "--json"],
        { stdout: planOut, stderr: planErr },
        deps,
      );
      expect(planExit).toBe(0);
      expect(repo.run(["branch", "--list", repo.deliveryBranch])).not.toBe("");

      const applyOut = bufferSink();
      const applyErr = bufferSink();
      const applyExit = await runCli(
        ["closeout", "GH-183", "--apply", "--json"],
        { stdout: applyOut, stderr: applyErr },
        deps,
      );
      expect(applyExit).toBe(0);
      const envelope = JSON.parse(applyOut.value) as Record<string, unknown>;
      expect(closeoutData(envelope).mode).toBe("applied");
      expect(closeoutData(envelope).steps.some((step) => step.outcome === "applied")).toBe(true);
      expect(repo.run(["branch", "--list", repo.deliveryBranch])).toBe("");
      const history = readCloseoutHistory(store, WORK_ITEM_REF);
      expect(history.ok).toBe(true);
      if (history.ok) expect(history.value.length).toBeGreaterThan(0);
    } finally {
      repo.remove();
      removeRoot(stateRoot);
    }
  }, 30_000);
});

// --- TC-GLB-THREAD-006: the flipped declaration's one delivered consumer -----

const gitlabInstance: ExternalSystemInstance = {
  instanceName: "gitlab",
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

const GITLAB_PROJECT = "group-placeholder/project-placeholder";
const GITLAB_THREAD_ID = "PRRT_2";
const gitlabDiscussionUrl = (): string =>
  `https://gitlab.example.com/api/v4/projects/${encodeURIComponent(GITLAB_PROJECT)}/merge_requests/42/discussions/${GITLAB_THREAD_ID}?resolved=true`;

const gitlabDiscussionBody = (): Record<string, unknown> => ({
  id: GITLAB_THREAD_ID,
  notes: [
    {
      id: 9001,
      resolvable: true,
      resolved: true,
      author: { username: "dependabot-placeholder", bot: true },
    },
  ],
});

const gitlabFacts = () =>
  makeFacts({
    provider: { systemName: "gitlab", capabilities: GITLAB_CLOSEOUT_CAPABILITIES },
    mergedRequest: observed(
      makeMergedRequest({ identity: { systemName: "gitlab", entityId: "42" } }),
    ),
  });

type GitlabCloseoutRun = {
  readonly exitCode: number;
  readonly envelope: Record<string, unknown>;
  readonly requests: readonly { readonly method: string; readonly url: string }[];
  readonly records: ReturnType<typeof makeState>["records"];
};

const runGitlabCloseout = async (input: {
  readonly routes: readonly Parameters<typeof createFixtureTransport>[0][number][];
  readonly apply: boolean;
  readonly restoreCompositionRefusal?: boolean;
}): Promise<GitlabCloseoutRun> => {
  const stateRoot = mkdtempSync(join(process.cwd(), "tmp", "tmpdir", "gh337-thread-"));
  try {
    const identity = makeIdentity(stateRoot);
    const { store } = openStore(identity);
    const transport = createFixtureTransport(input.routes);
    const client = createGitLabClient({
      instance: gitlabInstance,
      credentials: createEnvironmentCredentialPort({
        environment: { FIXTURE_GITLAB_TOKEN: "canary-gitlab-token" },
        brand: fixtureBrand,
      }),
      projectPath: GITLAB_PROJECT,
      transport,
    });
    const produced = createCloseoutComposition({
      workspaceId: "workspace-a",
      provider: { kind: "gitlab", client },
      git: makeGit().runtime,
      store,
      nowIso: () => CLOSEOUT_TIMESTAMP,
      newFenceToken: () => "fence-gitlab-thread",
    });
    const providerRuntime =
      input.restoreCompositionRefusal === true
        ? {
            ...produced.provider,
            resolveDeliveryThread: async () => ({
              ok: false as const,
              code: "provider.payload.invalid",
              detail: "GitLab has no delivery-thread surface",
            }),
          }
        : produced.provider;
    const state = makeState();
    const facts = gitlabFacts();
    const composition: CloseoutComposition = {
      planFacts: async () => facts,
      provider: providerRuntime,
      git: makeGit().runtime,
      state: state.runtime,
      nowIso: () => CLOSEOUT_TIMESTAMP,
      newFenceToken: () => "fence-gitlab-thread",
      ...(facts.retro === undefined ? {} : { retro: facts.retro }),
      ...(facts.sessions === undefined ? {} : { sessions: facts.sessions }),
    };
    const runtime = createCloseoutCommandRuntime(composition);
    const deps: CliDependencies = {
      brand: SYNTHETIC_BRAND,
      clock: { now: () => 1 },
      newRunId: () => "run-gitlab-thread",
      secrets: [],
      program: { commands: { closeout: createCloseoutCommandDefinition(runtime) } },
    };
    const stdout = bufferSink();
    const stderr = bufferSink();
    const argv = input.apply
      ? ["closeout", WORK_ITEM_REF, "--apply", "--json"]
      : ["closeout", WORK_ITEM_REF, "--json"];
    const exitCode = await runCli(argv, { stdout, stderr }, deps);
    const text = stdout.value.trim();
    const envelope: Record<string, unknown> =
      text.length === 0 ? {} : (JSON.parse(text) as Record<string, unknown>);
    return { exitCode, envelope, requests: transport.requests, records: state.records };
  } finally {
    removeRoot(stateRoot);
  }
};

describe("TC-GLB-THREAD-006 the flipped declaration and its one delivered consumer agree", () => {
  test("the plan composes the thread step and keeps the remaining gaps", async () => {
    const run = await runGitlabCloseout({ routes: [], apply: false });
    expect(run.exitCode).toBe(0);
    const steps = closeoutData(run.envelope).steps;
    expect(steps.find((step) => step.stepId === "comment-resolution")?.outcome).not.toBe(
      "skipped-gap",
    );
    expect(steps.find((step) => step.stepId === "ticket-to-done")?.outcome).toBe("skipped-gap");
    expect(run.requests).toEqual([]);
  }, 30_000);

  test("a successful application resolves through the adapter and keeps exit 0", async () => {
    const run = await runGitlabCloseout({
      routes: [{ url: gitlabDiscussionUrl(), method: "PUT", body: gitlabDiscussionBody() }],
      apply: true,
    });
    expect(run.exitCode).toBe(0);
    const resolutionWrites = run.requests.filter(
      (request) => request.method === "PUT" && request.url === gitlabDiscussionUrl(),
    );
    expect(resolutionWrites).toHaveLength(1);
    expect(
      closeoutData(run.envelope).steps.find((step) => step.stepId === "comment-resolution")
        ?.outcome,
    ).toBe("applied");
    for (const step of closeoutData(run.envelope).steps) {
      expect(step.outcome).not.toBe("failed");
    }
  }, 30_000);

  test("a provider refusal is a failed step at exit 2 carrying the provider's own code", async () => {
    const run = await runGitlabCloseout({
      routes: [
        {
          url: gitlabDiscussionUrl(),
          method: "PUT",
          status: 403,
          body: { message: "forbidden" },
        },
      ],
      apply: true,
    });
    expect(run.exitCode).toBe(2);
    expect(errorOf(run.envelope).code).toBe("closeout.write.failed");
    const failed = run.records.find(
      (record) => record.operation === "resolve-delivery-thread" && record.outcome === "failed",
    );
    expect(failed).toBeDefined();
    expect(failed?.reason).toBe("provider.payload.invalid");
    expect(
      run.requests.filter(
        (request) => request.method === "PUT" && request.url === gitlabDiscussionUrl(),
      ),
    ).toHaveLength(1);
  }, 30_000);

  test("a restored composition-invented refusal fails by name and reaches no adapter write", async () => {
    const run = await runGitlabCloseout({
      routes: [{ url: gitlabDiscussionUrl(), method: "PUT", body: gitlabDiscussionBody() }],
      apply: true,
      restoreCompositionRefusal: true,
    });
    expect(run.exitCode).not.toBe(0);
    expect(errorOf(run.envelope).code).toBe("closeout.write.failed");
    expect(
      run.requests.filter(
        (request) => request.method === "PUT" && request.url === gitlabDiscussionUrl(),
      ),
    ).toEqual([]);
    const failed = run.records.find(
      (record) => record.operation === "resolve-delivery-thread" && record.outcome === "failed",
    );
    expect(failed?.reason).toBe("provider.payload.invalid");
  }, 30_000);
});
