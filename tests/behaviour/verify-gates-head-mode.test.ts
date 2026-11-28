/**
 * GH-412 TC-SYNCTAIL-013 — the CI-only head mode `verify gates <ref> --head
 * <sha>`: it resolves no pull request, evaluates no lifecycle or pull-request
 * gate, appends nothing, answers the delivered verdict with the delivered
 * `ci-*` tokens, and is refused on `verify change` and `verify deploy` before
 * any read.
 */
import { describe, expect, test } from "bun:test";
import { createVerifyCommandDefinition } from "../../packages/cli/src/commands/verify";
import { createVerifyGatesHeadHandler } from "../../packages/cli/src/commands/verify-gates";
import type { CommandInvocation } from "../../packages/cli/src/index";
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
    readWorkItem: async () => ({ ok: false as const, reason: "not-attempted" as const, detail: "" }),
    readBattery: () => undefined,
    readConfigDocument: () => undefined,
    readSuiteMap: () => undefined,
  };
  return { calls, runtime };
};

const evaluate = async (jobs: readonly string[]) => {
  const { calls, runtime } = runPage(jobs);
  const handler = createVerifyGatesHeadHandler(runtime as never);
  const result = (await handler(invocation({ head: HEAD }))) as {
    data?: Record<string, unknown>;
    error?: Record<string, unknown>;
  };
  return { calls, result };
};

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
  });

  test("a failed job answers fail with ci-failed", async () => {
    const { result } = await evaluate(["succeeded", "failed"]);
    expect(result.data).toMatchObject({ verdict: "fail", reason: "ci-failed" });
  });

  test("a running job answers unknown with ci-pending", async () => {
    const { result } = await evaluate(["running"]);
    expect(result.data).toMatchObject({ verdict: "unknown", reason: "ci-pending" });
  });

  test("a run with no jobs answers unknown with ci-missing-jobs", async () => {
    const { result } = await evaluate([]);
    expect(result.data).toMatchObject({ verdict: "unknown", reason: "ci-missing-jobs" });
  });

  test("a malformed head is input.value.rejected before any read", async () => {
    const { calls, result } = await evaluate(["succeeded"]);
    expect(result.data).toBeDefined();
    const handler = createVerifyGatesHeadHandler({} as never);
    const refused = (await handler(invocation({ head: "abc" }))) as {
      error?: { code?: string };
    };
    expect(refused.error?.code).toBe("input.value.rejected");
    expect(calls.openPr).toBe(0);
  });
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
      ...invocation({ head: HEAD }),
      positionals: ["change", "GH-412"],
    };
    const result = (await definition.handler(invocationChange)) as {
      error?: { code?: string };
    };
    expect(result.error?.code).toBe("input.value.rejected");
  });

  test("verify deploy --head is refused before any read", async () => {
    const definition = createVerifyCommandDefinition(runtime as never);
    const invocationDeploy = {
      ...invocation({ head: HEAD }),
      positionals: ["deploy", "GH-412"],
    };
    const result = (await definition.handler(invocationDeploy)) as {
      error?: { code?: string };
    };
    expect(result.error?.code).toBe("input.value.rejected");
  });
});
