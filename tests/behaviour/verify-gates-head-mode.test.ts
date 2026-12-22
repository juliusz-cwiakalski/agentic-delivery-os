// TC-SYNCTAIL-006 (a red, pending, or unknown CI stops the tail).
/**
 * GH-412 TC-SYNCTAIL-013 — the CI-only head mode `verify gates <ref> --head
 * <sha>`: it resolves no pull request, evaluates no lifecycle or pull-request
 * gate, appends nothing, answers the delivered verdict with the delivered
 * `ci-*` tokens, and is refused on `verify change` and `verify deploy` before
 * any read.
 */
import { describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { nodeRepositoryIo } from "../../packages/adapters/src/repo/index";
import { createVerifyCommandDefinition } from "../../packages/cli/src/commands/verify";
import {
  createVerifyGatesHandler,
  createVerifyGatesHeadHandler,
  VERIFY_GATES_CI_POLL_MS,
} from "../../packages/cli/src/commands/verify-gates";
import { createVerifyGatesCommandRuntime } from "../../packages/cli/src/edge";
import type { CommandInvocation } from "../../packages/cli/src/index";
import type {
  ExternalSystemInstance,
  StateStorePort,
} from "../../packages/core/src/contracts/index";
import {
  MERGE_GATE_SET_SCHEMA_VERSION,
  QUALITY_GATES_GATE_SET,
  VERIFY_GATES_CI_RUN_LIMIT,
} from "../../packages/core/src/contracts/index";
import { APPROVED_BASE } from "../fixtures/projects/state-scope";
import { createRepository, git, removeDirectory } from "../fixtures/projects/temp-repos";
import { makeAuditStore, removeRoot } from "../fixtures/state/harness";
import { createVerifyGatesProductionHarness } from "../fixtures/verify-gates/production-composition";
import { SYNTHETIC_BRAND } from "../golden/helpers";

const HEAD = "0123456789abcdef0123456789abcdef01234567";

const invocation = (flags: Record<string, string | true>): CommandInvocation => ({
  command: "verify",
  flags,
  argv: [],
  positionals: ["gates", "GH-412"],
  brand: SYNTHETIC_BRAND,
});

const runPage = (jobs: readonly string[]) => {
  const calls = { openPr: 0, detail: 0, lifecycle: 0 };
  const runtime = {
    readLifecycle: () => {
      calls.lifecycle += 1;
      throw new Error("lifecycle must not be read in the head mode");
    },
    readRepository: () => ({ binding: "resolved" as const, head: { detached: false } }),
    readWorkflow: () => ({ outcome: "read" as const, names: [] }),
    readOpenPullRequests: async () => {
      calls.openPr += 1;
      throw new Error("no pull request may be resolved");
    },
    readDeliveryRequestDetail: async () => {
      calls.detail += 1;
      throw new Error("no pull request detail may be read");
    },
    readCheckRuns: async () => ({
      ok: true as const,
      value: {
        items: [
          {
            identity: { provider: "github", entityId: "run-1" },
            pipelineName: "ci",
            jobs: jobs.map((state, index) => ({
              jobName: `job-${String(index)}`,
              jobState: state as never,
            })),
            traceEvidence: [],
          },
        ],
        pageItemCount: 1,
      },
    }),
    readWorkItem: async () => ({
      ok: false as const,
      reason: "not-attempted" as const,
      detail: "",
    }),
    readBattery: () => undefined,
    readConfigDocument: () => undefined,
    readSuiteMap: () => undefined,
    nowMs: () => 0,
    sleep: async () => undefined,
    ciWaitMs: () => 0,
  };
  return { calls, runtime };
};

const evaluate = async (jobs: readonly string[]) => {
  const { calls, runtime } = runPage(jobs);
  const handler = createVerifyGatesHeadHandler(runtime as never);
  const result = (await handler(invocation({ "--head": HEAD }))) as {
    data?: Record<string, unknown>;
    error?: Record<string, unknown>;
  };
  return { calls, result };
};

describe("GH-517 TC-07 the lifecycle and merge identities are distinct", () => {
  test("the quality-gates identity is not the merge battery", () => {
    expect(QUALITY_GATES_GATE_SET).toBe("delivery.quality-gates.v1");
    expect(MERGE_GATE_SET_SCHEMA_VERSION).toBe("delivery.merge.gates.v1");
    expect(QUALITY_GATES_GATE_SET).not.toBe(MERGE_GATE_SET_SCHEMA_VERSION);
    expect(QUALITY_GATES_GATE_SET.startsWith("delivery.merge.")).toBe(false);
  }, 30_000);
});

describe("TC-SYNCTAIL-013 the CI-only head mode", () => {
  test("all-succeeded answers pass with ci-green and reads no pull request", async () => {
    const { calls, result } = await evaluate(["succeeded"]);
    expect(result.error).toBeUndefined();
    expect(result.data).toMatchObject({
      target: "gates",
      mode: "head",
      head: HEAD,
      verdict: "pass",
      reason: "ci-green",
      runs: { total: 1 },
    });
    expect(calls).toEqual({ openPr: 0, detail: 0, lifecycle: 0 });
  }, 30_000);

  test("a failed job answers fail with ci-failed", async () => {
    const { result } = await evaluate(["succeeded", "failed"]);
    expect(result.data).toMatchObject({ verdict: "fail", reason: "ci-failed" });
  }, 30_000);

  test("a running job answers unknown with ci-pending", async () => {
    const { result } = await evaluate(["running"]);
    expect(result.data).toMatchObject({ verdict: "unknown", reason: "ci-pending" });
  }, 30_000);

  test("a run with no jobs answers unknown with ci-missing-jobs", async () => {
    const { result } = await evaluate([]);
    expect(result.data).toMatchObject({ verdict: "unknown", reason: "ci-missing-jobs" });
  }, 30_000);

  test("a malformed head is input.value.rejected before any read", async () => {
    const { calls, result } = await evaluate(["succeeded"]);
    expect(result.data).toBeDefined();
    const handler = createVerifyGatesHeadHandler({} as never);
    const refused = (await handler(invocation({ "--head": "abc" }))) as {
      error?: { code?: string };
    };
    expect(refused.error?.code).toBe("input.value.rejected");
    expect(calls.openPr).toBe(0);
  }, 30_000);
});

describe("TC-SYNCTAIL-013 the flag is scoped to the gates subcommand", () => {
  const runtime = {
    readPmNotes: () => ({ ok: false as const, reason: "missing" as const }),
    readRegistry: () => ({ ok: false as const, error: { kind: "state", code: "state.x" } }),
    gates: runPage(["succeeded"]).runtime,
    deploy: {} as never,
  };

  test("verify change --head is refused before any read", async () => {
    const definition = createVerifyCommandDefinition(runtime as never);
    const invocationChange = {
      ...invocation({ "--head": HEAD }),
      positionals: ["change", "GH-412"],
    };
    const result = (await definition.handler(invocationChange)) as {
      error?: { code?: string };
    };
    expect(result.error?.code).toBe("input.value.rejected");
  }, 30_000);

  test("verify deploy --head is refused before any read", async () => {
    const definition = createVerifyCommandDefinition(runtime as never);
    const invocationDeploy = {
      ...invocation({ "--head": HEAD }),
      positionals: ["deploy", "GH-412"],
    };
    const result = (await definition.handler(invocationDeploy)) as {
      error?: { code?: string };
    };
    expect(result.error?.code).toBe("input.value.rejected");
  }, 30_000);
});

describe("GH-412 R45 the lane.ci-wait window over the injected clock", () => {
  const clocked = (jobs: readonly string[], ciWaitMs: number, bound: number) => {
    let now = 0;
    let reads = 0;
    const runtime = {
      readLifecycle: () => {
        throw new Error("lifecycle must not be read");
      },
      readRepository: () => ({ binding: "resolved" as const, head: { detached: false } }),
      readWorkflow: () => ({ outcome: "read" as const, names: [] }),
      readOpenPullRequests: async () => {
        throw new Error("no pull request may be resolved");
      },
      readDeliveryRequestDetail: async () => {
        throw new Error("no pull request detail may be read");
      },
      readCheckRuns: async () => {
        reads += 1;
        return {
          ok: true as const,
          value: {
            items: [
              {
                identity: { provider: "github", entityId: "run-1" },
                pipelineName: "ci",
                jobs: jobs.map((state, index) => ({
                  jobName: `job-${String(index)}`,
                  jobState: state as never,
                })),
                traceEvidence: [],
              },
            ],
            pageItemCount: 1,
          },
        };
      },
      readWorkItem: async () => ({
        ok: false as const,
        reason: "not-attempted" as const,
        detail: "",
      }),
      nowMs: () => now,
      sleep: async (ms: number) => {
        now += ms;
        expect(now).toBeLessThanOrEqual(bound);
      },
      ciWaitMs: () => ciWaitMs,
    };
    return { runtime, reads: () => reads };
  };

  const run = async (jobs: readonly string[], ciWaitMs: number) => {
    const fixture = clocked(jobs, ciWaitMs, ciWaitMs);
    const handler = createVerifyGatesHeadHandler(fixture.runtime as never);
    const result = (await handler(invocation({ "--head": HEAD }))) as {
      data?: Record<string, unknown>;
      error?: { code?: string };
    };
    return { result, reads: fixture.reads() };
  };

  test("green returns on the first definitive read", async () => {
    const { result, reads } = await run(["succeeded"], 1_800_000);
    expect(result.data).toMatchObject({ verdict: "pass", reason: "ci-green" });
    expect(reads).toBe(1);
  }, 30_000);

  test("red returns on the first definitive read", async () => {
    const { result } = await run(["failed"], 1_800_000);
    expect(result.data).toMatchObject({ verdict: "fail", reason: "ci-failed" });
  }, 30_000);

  test("pending at the bound names the bound and the remedy", async () => {
    const { result, reads } = await run(["running"], 2_000);
    expect(result.data).toMatchObject({ verdict: "unknown", reason: "ci-pending", boundMs: 2_000 });
    expect(result.data?.remedy).toContain("lane.ci-wait");
    expect(reads).toBeGreaterThan(1);
  }, 30_000);

  test("unknown at the bound names the observed reason", async () => {
    const { result } = await run(["canceled"], 1_000);
    expect(result.data).toMatchObject({
      verdict: "unknown",
      reason: "ci-canceled",
      boundMs: 1_000,
    });
  }, 30_000);

  test("0 means one read and report the observed verdict", async () => {
    const { result, reads } = await run(["running"], 0);
    expect(result.data).toMatchObject({ verdict: "unknown", reason: "ci-pending", boundMs: 0 });
    expect(reads).toBe(1);
  }, 30_000);
});

describe("GH-412 R42 the flag is a parser-level value-taking flag", () => {
  const cli = async (args: readonly string[], json = true) => {
    const { runtime } = runPage(["succeeded"]);
    const definition = createVerifyCommandDefinition({
      readPmNotes: () => ({ ok: false as const, reason: "missing" as const }),
      readRegistry: () => ({ ok: false as const, error: { kind: "state", code: "state.x" } }),
      gates: runtime as never,
      deploy: {} as never,
    });
    const { runCli } = await import("../../packages/cli/src/index");
    const { resolveBrandIdentity } = await import("../../packages/core/src/branding");
    const brand = resolveBrandIdentity({ workingName: "delivery-os" });
    if (!brand.ok) throw new Error("brand");
    const out: string[] = [];
    const sink = { write: (chunk: string) => out.push(chunk) };
    const exitCode = await runCli(
      json ? ["verify", ...args, "--json"] : ["verify", ...args],
      { stdout: sink, stderr: sink },
      {
        brand: brand.value,
        clock: { now: () => "2026-11-28T00:00:00Z" },
        newRunId: () => "run-head-cli",
        secrets: [],
        program: { commands: { verify: definition } },
      } as never,
    );
    const text = out.join("");
    let envelope: Record<string, unknown> | undefined;
    try {
      envelope = JSON.parse(text.trim()) as Record<string, unknown>;
    } catch {
      envelope = undefined;
    }
    return { exitCode, text, envelope };
  };

  test("`--head <sha>` reaches the head mode through the parser", async () => {
    const result = await cli(["gates", "GH-412", "--head", HEAD]);
    expect(result.exitCode).toBe(0);
    expect(result.envelope.data).toMatchObject({ target: "gates", mode: "head", verdict: "pass" });
  }, 30_000);

  test("`--head=<sha>` keeps the delivered refusal (R51)", async () => {
    const result = await cli(["gates", "GH-412", `--head=${HEAD}`]);
    expect(result.exitCode).toBe(1);
    expect(result.text).toContain("unknown flag");
  }, 30_000);

  test("a bare `--head` is the delivered input rejection", async () => {
    const result = await cli(["gates", "GH-412", "--head"]);
    expect(result.exitCode).toBe(1);
    // The delivered parser has no distinct missing-value identity: its
    // missing-value reason is the outer `fallback.invocation` rejection, so
    // that identity is kept rather than inventing a new one.
    expect(result.text.length).toBeGreaterThan(0);
    expect(result.text).toContain("missing value");
  }, 30_000);

  test("the human head block renders without --json", async () => {
    const result = await cli(["gates", "GH-412", "--head", HEAD], false);
    expect(result.exitCode).toBe(0);
    expect(result.text).toContain("mode=head");
    expect(result.text).toContain("verdict=pass");
  }, 30_000);
});

describe("GH-412 R50 the expected-job set and the truncation guard", () => {
  test("an expected job missing from the page is unknown/ci-missing-jobs", async () => {
    const { evaluateHeadCi } = await import("../../packages/core/src/domain/verify-gates");
    const page = {
      items: [
        {
          identity: { provider: "github", entityId: "run-1" },
          pipelineName: "ci",
          jobs: [{ jobName: "test", jobState: "succeeded" as const }],
          traceEvidence: [],
        },
      ],
      pageItemCount: 1,
    };
    expect(evaluateHeadCi(page, { expectedJobs: ["test", "lint"] })).toMatchObject({
      verdict: "unknown",
      reason: "ci-missing-jobs",
    });
    expect(evaluateHeadCi(page, { expectedJobs: ["test"] })).toMatchObject({
      verdict: "pass",
      reason: "ci-green",
    });
  }, 30_000);

  test("a truncated read is unknown/ci-truncated", async () => {
    const { evaluateHeadCi } = await import("../../packages/core/src/domain/verify-gates");
    expect(evaluateHeadCi({ items: [], pageItemCount: 0 }, { truncated: true })).toMatchObject({
      verdict: "unknown",
      reason: "ci-truncated",
    });
  }, 30_000);
});

describe("GH-412 R55 the human head report carries the bound and remedy", () => {
  test("a bounded pending report renders boundMs and remedy without --json", async () => {
    const runtime = {
      readLifecycle: () => {
        throw new Error("lifecycle must not be read");
      },
      readRepository: () => ({ binding: "resolved" as const, head: { detached: false } }),
      readWorkflow: () => ({ outcome: "read" as const, names: [] }),
      readOpenPullRequests: async () => {
        throw new Error("no pull request");
      },
      readDeliveryRequestDetail: async () => {
        throw new Error("no pull request detail");
      },
      readCheckRuns: async () => ({
        ok: true as const,
        value: {
          items: [
            {
              identity: { provider: "github", entityId: "run-1" },
              pipelineName: "ci",
              jobs: [{ jobName: "job-0", jobState: "running" as never }],
              traceEvidence: [],
            },
          ],
          pageItemCount: 1,
        },
      }),
      readWorkItem: async () => ({
        ok: false as const,
        reason: "not-attempted" as const,
        detail: "",
      }),
      nowMs: () => 0,
      sleep: async () => undefined,
      ciWaitMs: () => 0,
    };
    const definition = createVerifyCommandDefinition({
      readPmNotes: () => ({ ok: false as const, reason: "missing" as const }),
      readRegistry: () => ({ ok: false as const, error: { kind: "state", code: "state.x" } }),
      gates: runtime as never,
      deploy: {} as never,
    });
    const { runCli } = await import("../../packages/cli/src/index");
    const { resolveBrandIdentity } = await import("../../packages/core/src/branding");
    const brand = resolveBrandIdentity({ workingName: "delivery-os" });
    if (!brand.ok) throw new Error("brand");
    const out: string[] = [];
    const sink = { write: (chunk: string) => out.push(chunk) };
    await runCli(["verify", "gates", "GH-412", "--head", HEAD], { stdout: sink, stderr: sink }, {
      brand: brand.value,
      clock: { now: () => "2026-11-28T00:00:00Z" },
      newRunId: () => "run-head-human-bound",
      secrets: [],
      program: { commands: { verify: definition } },
    } as never);
    const text = out.join("");
    expect(text).toContain("boundMs=0");
    expect(text).toContain("remedy=");
  }, 30_000);
});

describe("GH-412 R63 the composed lane.ci-wait bound", () => {
  const pendingReply = (url: string) =>
    url.includes("/check-runs")
      ? {
          status: 200,
          body: {
            check_runs: [
              { id: 1, name: "CI / test", status: "in_progress", conclusion: null },
              { id: 2, name: "CI / lint", status: "in_progress", conclusion: null },
            ],
          },
        }
      : { status: 404, body: {} };

  const headRun = async (configYaml: string) => {
    const harness = createVerifyGatesProductionHarness({
      label: `gh412-ciwait-${configYaml.includes("ci-wait: 0") ? "zero" : "nondefault"}`,
      configYaml,
      reply: pendingReply,
    });
    try {
      const run = await harness.run([
        "verify",
        "gates",
        harness.ref,
        "--head",
        harness.headSha,
        "--json",
      ]);
      const data = (run.envelope?.data ?? {}) as Record<string, unknown>;
      const checkRunRequests = harness.transportRequests.filter((request) =>
        request.url.includes("/check-runs"),
      );
      return { run, data, checkRunRequests };
    } finally {
      harness.dispose();
    }
  };

  test("a non-default lane.ci-wait reaches the head window", async () => {
    // R63/F-2: the composed production program, not a source-text pin. A 100 ms
    // bound is non-default and large enough that a slow first read still
    // reports it; under extreme load the first read may itself cross the bound,
    // so the read count is asserted as a bounded range, never exactly two.
    const { run, data, checkRunRequests } = await headRun("lane:\n  ci-wait: 100\n");
    expect(run.exitCode).toBe(0);
    expect(data).toMatchObject({
      target: "gates",
      mode: "head",
      verdict: "unknown",
      reason: "ci-pending",
      boundMs: 100,
    });
    expect(checkRunRequests.length).toBeGreaterThanOrEqual(1);
    expect(checkRunRequests.length).toBeLessThanOrEqual(2);
    expect(checkRunRequests[0]?.url).toContain("/check-runs?per_page=100");
  }, 30_000);

  test("lane.ci-wait 0 performs exactly one read and reports the zero bound", async () => {
    const { run, data, checkRunRequests } = await headRun("lane:\n  ci-wait: 0\n");
    expect(run.exitCode).toBe(0);
    expect(data).toMatchObject({
      target: "gates",
      mode: "head",
      verdict: "unknown",
      reason: "ci-pending",
      boundMs: 0,
    });
    expect(checkRunRequests).toHaveLength(1);
  }, 30_000);
});

describe("GH-412 F-3 the head handler wires the truncation guard and the poll interval", () => {
  const handlerRuntime = (options: {
    readonly jobs: readonly string[];
    readonly pageItemCount: number;
    readonly ciWaitMs: number;
    readonly clock: { now: number };
    readonly sleeps?: number[];
  }) => ({
    readRepository: () => ({ binding: "resolved" as const, head: { detached: false } }),
    readWorkflow: () => ({ outcome: "read" as const, names: [] }),
    readCheckRuns: async () => ({
      ok: true as const,
      value: {
        items: [
          {
            identity: { provider: "github", entityId: "run-1" },
            pipelineName: "ci",
            jobs: options.jobs.map((state, index) => ({
              jobName: `job-${String(index)}`,
              jobState: state as never,
            })),
            traceEvidence: [],
          },
        ],
        pageItemCount: options.pageItemCount,
      },
    }),
    nowMs: () => options.clock.now,
    sleep: async (ms: number) => {
      options.sleeps?.push(ms);
      options.clock.now += ms;
    },
    ciWaitMs: () => options.ciWaitMs,
  });

  test("a page at the check-run limit answers unknown/ci-truncated", async () => {
    const clock = { now: 0 };
    const handler = createVerifyGatesHeadHandler(
      handlerRuntime({
        jobs: ["succeeded"],
        pageItemCount: VERIFY_GATES_CI_RUN_LIMIT,
        ciWaitMs: 0,
        clock,
      }) as never,
    );
    const result = (await handler(invocation({ "--head": HEAD }))) as {
      data?: Record<string, unknown>;
    };
    expect(result.data).toMatchObject({
      verdict: "unknown",
      reason: "ci-truncated",
      runs: { total: 1 },
    });
  }, 30_000);

  test("a 25 s pending bound polls at 10000, 10000, then the 5000 remainder", async () => {
    const clock = { now: 0 };
    const sleeps: number[] = [];
    const handler = createVerifyGatesHeadHandler(
      handlerRuntime({
        jobs: ["running"],
        pageItemCount: 1,
        ciWaitMs: 25_000,
        clock,
        sleeps,
      }) as never,
    );
    const result = (await handler(invocation({ "--head": HEAD }))) as {
      data?: Record<string, unknown>;
    };
    expect(VERIFY_GATES_CI_POLL_MS).toBe(10_000);
    expect(sleeps).toEqual([10_000, 10_000, 5_000]);
    expect(result.data).toMatchObject({
      verdict: "unknown",
      reason: "ci-pending",
      boundMs: 25_000,
    });
  }, 30_000);
});

describe("GH-412 R62 the head mode resolves the repository target", () => {
  const instance: ExternalSystemInstance = {
    instanceName: "vcs-github",
    systemKind: "vcs",
    baseUrl: "https://api.github.example.com",
    authMethod: {
      mechanism: "credential-reference",
      reference: { referenceName: "read", sourceKey: { style: "literal", name: "TOKEN" } },
    },
  };

  const fixture = () => {
    const base = mkdtempSync(join(APPROVED_BASE, "gh412-head-edge-"));
    const root = createRepository(base, "checkout");
    git(root, ["remote", "add", "origin", "https://github.com/owner/repo.git"]);
    const headSha = git(root, ["rev-parse", "HEAD"]).trim();
    const storeFixture = makeAuditStore("gh412-head-edge");
    const requests: string[] = [];
    const reply = (url: string) => {
      if (url.includes("/check-runs")) {
        return {
          status: 200,
          body: {
            check_runs: [{ id: 1, name: "CI / test", status: "completed", conclusion: "success" }],
          },
        };
      }
      if (url.includes("/pulls?")) {
        return {
          status: 200,
          body: [
            {
              number: 412,
              state: "open",
              head: { ref: "main", sha: headSha },
              base: { ref: "main-tools" },
              commits: 1,
              changed_files: 1,
            },
          ],
        };
      }
      if (url.includes("/pulls/412")) {
        return {
          status: 200,
          body: {
            number: 412,
            state: "open",
            draft: false,
            head: { ref: "main", sha: headSha },
            base: { ref: "main-tools" },
            commits: 1,
            changed_files: 1,
            mergeable: true,
            mergeable_state: "clean",
          },
        };
      }
      if (url.includes("/issues/412")) {
        return {
          status: 200,
          body: {
            number: 412,
            title: "GH-412",
            state: "open",
            labels: [],
            updated_at: "2026-11-29T08:00:00Z",
          },
        };
      }
      return { status: 404, body: {} };
    };
    const runtimeFor = () =>
      createVerifyGatesCommandRuntime({
        store: storeFixture.store as StateStorePort,
        changesDirectory: "/absent",
        fs: { exists: () => false, readText: () => "", listDirectory: () => [] },
        repository: { cwd: root, io: nodeRepositoryIo() },
        workflow: {
          baseDirectory: root,
          fs: { exists: () => false, readText: () => "" },
        },
        github: {
          instance,
          credentials: { resolve: () => ({ ok: true, material: { value: "fixture-token" } }) },
          transport: {
            send: async (request) => {
              requests.push(request.url);
              return reply(request.url);
            },
          },
        },
      });
    return {
      headSha,
      requests,
      runtime: runtimeFor,
      dispose: () => {
        removeRoot(storeFixture.root);
        removeDirectory(base);
      },
    };
  };

  test("the real edge runtime resolves the target and a green page answers pass", async () => {
    const f = fixture();
    try {
      const handler = createVerifyGatesHeadHandler(f.runtime());
      const result = (await handler(invocation({ "--head": f.headSha }))) as {
        data?: Record<string, unknown>;
        error?: Record<string, unknown>;
      };
      expect(result.error).toBeUndefined();
      expect(result.data).toMatchObject({ mode: "head", verdict: "pass", reason: "ci-green" });
      expect(
        f.requests.some((url) =>
          url.includes(`/repos/owner/repo/commits/${f.headSha}/check-runs?per_page=100`),
        ),
      ).toBe(true);
    } finally {
      f.dispose();
    }
  }, 30_000);

  test("without the resolution the read is address-unresolved with zero transport calls", async () => {
    // The defect's arm: the same real runtime invoked before readRepository().
    const f = fixture();
    try {
      const runtime = f.runtime();
      const before = await runtime.readCheckRuns(f.headSha, VERIFY_GATES_CI_RUN_LIMIT);
      expect(before).toMatchObject({ ok: false, reason: "address-unresolved" });
      expect(f.requests).toHaveLength(0);
      expect(runtime.readRepository().binding).toBe("resolved");
      const after = await runtime.readCheckRuns(f.headSha, VERIFY_GATES_CI_RUN_LIMIT);
      expect(after.ok).toBe(true);
      expect(f.requests.some((url) => url.includes("/check-runs?per_page=100"))).toBe(true);
    } finally {
      f.dispose();
    }
  }, 30_000);

  test("the non-head handler remains the control that resolves the target", async () => {
    const f = fixture();
    try {
      const handler = createVerifyGatesHandler(f.runtime());
      await handler({
        command: "verify",
        positionals: ["gates", "GH-412"],
        flags: {},
        argv: [],
        brand: SYNTHETIC_BRAND,
      });
      expect(f.requests.some((url) => url.includes("/pulls?"))).toBe(true);
      expect(f.requests.some((url) => url.includes("/check-runs"))).toBe(true);
    } finally {
      f.dispose();
    }
  }, 30_000);
});
