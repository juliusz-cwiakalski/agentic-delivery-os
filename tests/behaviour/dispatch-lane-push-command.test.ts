/**
 * GH-416 — the `push <ref>` command's grammar, answer, ordering, and bounds
 * (TC-LCMD-001, TC-LCMD-002, TC-LBND-001, TC-LBND-002).
 *
 * Every case drives the composed production program over injected seams: the
 * scripted push runner is the transport, the git runner answers the branch and
 * checkout reads, and the store is the delivered temporary state store. No real
 * child process starts for the act and no network is touched.
 */
import { describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { GitPushRunnerResult } from "../../packages/adapters/src/git/index";
import type { StateStorePort } from "../../packages/core/src/contracts/index";
import { appendPhaseTransition } from "../../packages/core/src/state/index";
import { createPushCommandDefinition } from "../../packages/cli/src/commands/push";
import {
  createParityHarness,
  type ParityHarness,
  type ParityObservation,
  type ParityTransport,
  readableParityTransport,
} from "../fixtures/dispatch/parity/harness";
import { createGuardedRunner } from "../fixtures/dispatch/parity/process-runner";

const REF = "GH-347";
const BRANCH = "feat/GH-347/parity";
/** The push remote the harness checkout declares (`[remote "origin"]`). */
const REMOTE_NAME = "origin";
const HEAD = "0123456789abcdef0123456789abcdef01234567";

const accepted = (): GitPushRunnerResult => ({
  stdout: "",
  stderr: "",
  status: 0,
  timedOut: false,
});
const rejected = (stderr: string): GitPushRunnerResult => ({
  stdout: "",
  stderr,
  status: 1,
  timedOut: false,
});

type PushRun = {
  readonly exit: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly data: Record<string, unknown> | undefined;
  readonly errorCode: string | undefined;
  readonly observation: ParityObservation;
  readonly lanePushRecords: readonly unknown[];
  readonly pushInvocations: readonly (readonly string[])[];
  readonly gitVerbs: readonly string[];
};

const runPush = async (input: {
  readonly argv?: readonly string[];
  readonly push?: () => GitPushRunnerResult;
  readonly branch?: string;
  readonly pmNotesBranch?: string;
  readonly storeWrap?: (store: StateStorePort) => StateStorePort;
  readonly order?: string[];
}): Promise<PushRun> => {
  const guarded = createGuardedRunner({
    head: HEAD,
    ...(input.branch === undefined ? {} : { branch: input.branch }),
    ...(input.push === undefined
      ? {}
      : {
          push: () => {
            input.order?.push("act");
            return (input.push as () => GitPushRunnerResult)();
          },
        }),
  });
  const harness: ParityHarness = createParityHarness({
    label: "lane-push-command",
    localHead: HEAD,
    guarded,
    transport: readableParityTransport(),
    ...(input.pmNotesBranch === undefined ? {} : { pmNotesBranch: input.pmNotesBranch }),
    ...(input.storeWrap === undefined ? {} : { storeWrap: input.storeWrap }),
  });
  try {
    const run = await harness.run(input.argv ?? ["push", REF, "--json"]);
    const records = harness.store.readRecords();
    const lanePushRecords =
      records.ok === true
        ? records.value.records.filter((record) => record.kind === "dispatch.lane-push")
        : [];
    return {
      exit: run.exit,
      stdout: run.stdout,
      stderr: run.stderr,
      data: run.envelope?.data as Record<string, unknown> | undefined,
      errorCode: (run.envelope?.error as { readonly code?: string } | undefined)?.code,
      observation: harness.observe(),
      lanePushRecords,
      pushInvocations: harness.guarded.records
        .filter((record) => record.seam === "push")
        .map((record) => record.args),
      gitVerbs: harness.guarded.records
        .filter((record) => record.seam === "git")
        .map((record) => record.args[0] ?? ""),
    };
  } finally {
    harness.dispose();
  }
};

const lanePushOf = (data: Record<string, unknown> | undefined): Record<string, unknown> => {
  const lanePush = data?.lanePush;
  if (typeof lanePush !== "object" || lanePush === null) return {};
  return lanePush as Record<string, unknown>;
};

describe("GH-416 TC-LCMD-001 the push answer and exits", () => {
  test("an accepted act answers pushed with the declared members and exit 0", async () => {
    const run = await runPush({ push: accepted });
    expect(run.exit).toBe(0);
    expect(run.data?.ref).toBe(REF);
    expect(typeof run.data?.repository).toBe("string");
    const lanePush = lanePushOf(run.data);
    expect(lanePush).toEqual({
      verdict: "pushed",
      branch: BRANCH,
      head: HEAD,
      recorded: true,
      recordedAt: expect.any(String),
    });
    expect(lanePush.cause).toBeUndefined();
  });

  test("exactly one push invocation carries the delivered argv shape", async () => {
    const run = await runPush({ push: accepted });
    expect(run.pushInvocations).toHaveLength(1);
    expect(run.pushInvocations[0]).toEqual(["push", REMOTE_NAME, `HEAD:refs/heads/${BRANCH}`]);
    expect(run.observation.violations).toEqual([]);
  });

  test("a refused act is a data-bearing answer at exit 1 with no error identity", async () => {
    const run = await runPush({ push: () => rejected("! [rejected] (non-fast-forward)") });
    expect(run.exit).toBe(1);
    expect(run.errorCode).toBeUndefined();
    const lanePush = lanePushOf(run.data);
    expect(lanePush.verdict).toBe("failed");
    expect(lanePush.cause).toBe("non-fast-forward");
    expect(lanePush.recorded).toBe(true);
  });

  test("the human form is one bounded key=value block in the declared order", async () => {
    const run = await runPush({ push: accepted, argv: ["push", REF] });
    expect(run.exit).toBe(0);
    const lines = run.stdout.trimEnd().split("\n");
    expect(lines[0]).toBe(`ref=${REF}`);
    expect(lines[1]?.startsWith("repository=")).toBe(true);
    expect(lines[1]?.length).toBeGreaterThan("repository=".length);
    expect(lines.slice(2, 5)).toEqual(["lanePush=pushed", `branch=${BRANCH}`, `head=${HEAD}`]);
    expect(lines[5]).toBe("recorded=true");
    expect(lines).toHaveLength(7);
    expect(lines[6]?.startsWith("recordedAt=")).toBe(true);
    expect(lines.join("\n")).not.toContain("cause=");
  });

  test("grammar refusals are input refusals before any act or append", async () => {
    const missing = await runPush({ argv: ["push", "--json"] });
    expect(missing.exit).toBe(1);
    expect(missing.errorCode).toBe("input.value.rejected");
    expect(missing.pushInvocations).toHaveLength(0);
    expect(missing.lanePushRecords).toHaveLength(0);

    const malformed = await runPush({ argv: ["push", "gh-347", "--json"] });
    expect(malformed.exit).toBe(1);
    expect(malformed.errorCode).toBe("input.value.rejected");
    expect(malformed.pushInvocations).toHaveLength(0);

    const undeclared = await runPush({ argv: ["push", REF, "--nope", "--json"] });
    expect(undeclared.exit).toBe(1);
    expect(undeclared.errorCode).toBe("fallback.invocation");
    expect(undeclared.pushInvocations).toHaveLength(0);
  });
});

describe("GH-416 TC-LCMD-002 act first, append second", () => {
  const failingAppend = (store: StateStorePort): StateStorePort => ({
    ...store,
    append: (_handle, request) =>
      request.kind === "dispatch.lane-push"
        ? {
            ok: false as const,
            error: {
              kind: "state" as const,
              code: "state.write.failed" as const,
              consequence: "not_landed" as const,
              location: { path: "dispatch.lane-pushes" },
            },
          }
        : store.append(_handle, request),
  });

  test("a failed append discloses recorded: false with one act and no record", async () => {
    const run = await runPush({ push: accepted, storeWrap: failingAppend });
    expect(run.exit).toBe(0);
    const lanePush = lanePushOf(run.data);
    expect(lanePush.verdict).toBe("pushed");
    expect(lanePush.recorded).toBe(false);
    expect(lanePush.recordedAt).toBeUndefined();
    expect(lanePush.branch).toBe(BRANCH);
    expect(lanePush.head).toBe(HEAD);
    // The answer keeps its declared members when the record did not land: no
    // `recordedAt`, no cause, and no second act or retry after the failure.
    expect(Object.keys(lanePush).sort()).toEqual(["branch", "head", "recorded", "verdict"]);
    expect(run.pushInvocations).toHaveLength(1);
    expect(run.lanePushRecords).toHaveLength(0);
  });

  test("an oversize record is refused by the validator and disclosed, never written", async () => {
    // The production payload measures 439 of the 512-byte bound with a
    // 65-character attempt id; a long branch name crosses it. The act still
    // lands, so the answer is `pushed` with `recorded: false`.
    const longBranch = `feat/GH-347/${"x".repeat(420)}`;
    const run = await runPush({ push: accepted, branch: longBranch });
    expect(run.exit).toBe(0);
    const lanePush = lanePushOf(run.data);
    expect(lanePush.verdict).toBe("pushed");
    expect(lanePush.branch).toBe(longBranch);
    expect(lanePush.recorded).toBe(false);
    expect(lanePush.recordedAt).toBeUndefined();
    expect(run.pushInvocations).toHaveLength(1);
    expect(run.lanePushRecords).toHaveLength(0);
  });

  test("the append is observed after the act", async () => {
    const order: string[] = [];
    const recordingAppend = (store: StateStorePort): StateStorePort => ({
      ...store,
      append: (handle, request) => {
        if (request.kind === "dispatch.lane-push") order.push("append");
        return store.append(handle, request);
      },
    });
    const run = await runPush({ push: accepted, storeWrap: recordingAppend, order });
    expect(run.exit).toBe(0);
    expect(order).toEqual(["act", "append"]);
  });

  test("a re-invocation performs another act and appends another record", async () => {
    const guarded = createGuardedRunner({ head: HEAD, push: accepted });
    const harness = createParityHarness({
      label: "lane-push-reinvoke",
      localHead: HEAD,
      guarded,
      transport: readableParityTransport(),
    });
    try {
      const first = await harness.run(["push", REF, "--json"]);
      expect(first.exit).toBe(0);
      harness.clock.advanceMs(1000);
      const second = await harness.run(["push", REF, "--json"]);
      expect(second.exit).toBe(0);
      expect(second.envelope?.error).toBeUndefined();
      const records = harness.store.readRecords();
      const lanePush =
        records.ok === true
          ? records.value.records.filter((record) => record.kind === "dispatch.lane-push")
          : [];
      // Append-only, latest wins: two invocations, two records.
      expect(lanePush).toHaveLength(2);
      expect(guarded.pushes).toBe(2);
    } finally {
      harness.dispose();
    }
  });
});

describe("GH-416 TC-LBND-001 the act is bounded and non-shell", () => {
  test("one child per invocation, the fixed argv, the 60 000 ms default, no shell", async () => {
    const guarded = createGuardedRunner({ head: HEAD, push: accepted });
    const harness = createParityHarness({
      label: "lane-push-bounds",
      localHead: HEAD,
      guarded,
      transport: readableParityTransport(),
    });
    try {
      const run = await harness.run(["push", REF, "--json"]);
      expect(run.exit).toBe(0);
      const pushRecords = harness.guarded.records.filter((record) => record.seam === "push");
      expect(pushRecords).toHaveLength(1);
      expect(pushRecords[0]?.args).toEqual(["push", REMOTE_NAME, `HEAD:refs/heads/${BRANCH}`]);
      expect(pushRecords[0]?.timeout).toBe(60_000);
      expect(harness.guarded.violations).toEqual([]);
      expect(harness.guarded.realChildStarts).toBe(0);
    } finally {
      harness.dispose();
    }
  });

  test("a pre-act refusal starts no child", async () => {
    const guarded = createGuardedRunner({
      head: HEAD,
      git: ({ args }) => {
        const [verb, sub] = args;
        if (verb === "for-each-ref") {
          return { stdout: "", stderr: "", status: 0, timedOut: false };
        }
        if (verb === "rev-parse" && sub === "--abbrev-ref") {
          return { stdout: `${BRANCH}\n`, stderr: "", status: 0, timedOut: false };
        }
        if (verb === "rev-parse") {
          return { stdout: `${HEAD}\n`, stderr: "", status: 0, timedOut: false };
        }
        return { stdout: "", stderr: "unexpected", status: 1, timedOut: false };
      },
      push: accepted,
    });
    const harness = createParityHarness({
      label: "lane-push-pre-act",
      localHead: HEAD,
      guarded,
      transport: readableParityTransport(),
    });
    try {
      const run = await harness.run(["push", REF, "--json"]);
      expect(run.exit).toBe(1);
      expect(harness.guarded.pushes).toBe(0);
    } finally {
      harness.dispose();
    }
  });
});

describe("GH-416 TC-LBND-002 the per-invocation cost bound", () => {
  test("one branch read, one checkout read, one push, one append per invocation", async () => {
    const run = await runPush({ push: accepted });
    expect(run.pushInvocations).toHaveLength(1);
    expect(run.gitVerbs.filter((verb) => verb === "for-each-ref")).toHaveLength(1);
    expect(run.gitVerbs.filter((verb) => verb === "rev-parse")).toHaveLength(2);
    expect(run.lanePushRecords).toHaveLength(1);
  });

  test("re-invocation repeats every part once more with no lane-push read on the write path", async () => {
    const guarded = createGuardedRunner({ head: HEAD, push: accepted });
    const harness = createParityHarness({
      label: "lane-push-cost",
      localHead: HEAD,
      guarded,
      transport: readableParityTransport(),
    });
    try {
      await harness.run(["push", REF, "--json"]);
      harness.clock.advanceMs(1000);
      await harness.run(["push", REF, "--json"]);
      const gitRecords = harness.guarded.records.filter((record) => record.seam === "git");
      expect(gitRecords.filter((record) => record.args[0] === "for-each-ref")).toHaveLength(2);
      expect(gitRecords.filter((record) => record.args[0] === "rev-parse")).toHaveLength(4);
      expect(guarded.pushes).toBe(2);
      const records = harness.store.readRecords();
      const lanePush =
        records.ok === true
          ? records.value.records.filter((record) => record.kind === "dispatch.lane-push")
          : [];
      expect(lanePush).toHaveLength(2);
    } finally {
      harness.dispose();
    }
  });
});

const rewritePushConfig = (
  harness: ParityHarness,
  ciWaitMs: number,
  budgetSeconds: number,
): void => {
  const path = join(harness.checkout, harness.brand.configDirectoryName, "config.yaml");
  const current = readFileSync(path, "utf8");
  const rewritten = current.replace(
    /lane:\n  disable-worktrees: true\n/u,
    [
      "lane:",
      "  disable-worktrees: true",
      `  ci-wait: ${String(ciWaitMs)}`,
      "merge:",
      `  held-landing-budget: ${String(budgetSeconds)}`,
      "",
    ].join("\n"),
  );
  expect(rewritten).toContain(`ci-wait: ${String(ciWaitMs)}`);
  writeFileSync(path, rewritten, "utf8");
};

const fixtureContractText = (ref: string): string =>
  [
    'schemaVersion: "change.contract.v1"',
    `changeRef: "${ref}"`,
    "revision: 1",
    'generatedBy: "contract set@0.1.0"',
    `title: "Push fixture ${ref}"`,
    'kind: "feature"',
    "milestone: none",
    "goal:",
    '  statement: "Push tail fixture contract."',
    "  docs: none",
    "  scope:",
    "    in:",
    '      - "One push tail fixture."',
    "    interfaces: []",
    "  nonGoals: []",
    "criteria:",
    '  - { id: "AC-01", type: "property", statement: "The fixture parses." }',
    "facts: []",
    "decisions:",
    "  taken: []",
    "  openQuestions: []",
    "proofs:",
    "  obligations: []",
    "  tests: []",
    "work:",
    "  phases:",
    '    - id: "PH-01"',
    '      title: "Fixture phase"',
    '      goal: "One fixture phase."',
    '      criteria: ["AC-01"]',
    "      paths:",
    '        - "a.ts"',
    "      steps:",
    '        - id: "PH-01-S01"',
    '          action: "Assert the fixture parses."',
    '          verify: [{ gate: "bun test" }]',
    '      verify: [{ gate: "bun test" }]',
    "      dependsOn: []",
    "      handover:",
    "        required: false",
    "        nextInputs: []",
    "flags:",
    "  active: []",
    "  removed: []",
    "  risks: []",
    "",
  ].join("\n");

const seedPrWorkflow = (harness: ParityHarness, ref: string, baseMs: number): void => {
  const folder = join(harness.checkout, "doc/changes/2026-11/2026-11-19--GH-347--parity-fixture");
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, `chg-${ref}-contract.yaml`), fixtureContractText(ref), "utf8");
  const states = [
    "intake",
    "contract",
    "preflight",
    "pre_code_read",
    "delivery",
    "review",
    "gates",
    "dod",
    "pr",
  ] as const;
  for (let index = 0; index < states.length; index += 1) {
    const state = states[index] as string;
    const appended = appendPhaseTransition(harness.store as never, {
      changeRef: ref,
      phaseId: state,
      operation: "complete",
      timestamp: new Date(baseMs + index * 1000).toISOString(),
      fenceToken: `dispatch-pr-state-${ref}-${String(index)}`,
    });
    if (!appended.ok) throw new Error(`pr transition seed refused: ${appended.error.code}`);
  }
};

const pushTailTransport = (options: {
  readonly headSha: string;
  readonly pendingReads: number;
}): ParityTransport => {
  let checkRunReads = 0;
  return {
    send: async (request) => {
      const url = request.url;
      const respond = (status: number, body: unknown) => ({ status, body });
      if (url.includes("/actions/runs")) {
        const path = url.split("?")[0] ?? url;
        if (
          /\/actions\/runs\/\d+\/attempts\/\d+\/jobs$/u.test(path) ||
          /\/actions\/runs\/\d+\/jobs$/u.test(path)
        ) {
          return respond(200, { total_count: 0, jobs: [] });
        }
        if (/\/actions\/runs\/\d+\/attempts$/u.test(path)) {
          return respond(200, { total_count: 0, workflow_runs: [] });
        }
        return respond(200, { total_count: 0, workflow_runs: [] });
      }
      if (url.includes("/check-runs")) {
        checkRunReads += 1;
        if (checkRunReads <= options.pendingReads) {
          return respond(200, {
            total_count: 1,
            check_runs: [{ id: 8301, name: "CI / test", status: "in_progress", conclusion: null }],
          });
        }
        if (!url.includes(options.headSha)) {
          return respond(200, {
            total_count: 1,
            check_runs: [
              { id: 8302, name: "CI / test", status: "completed", conclusion: "success" },
            ],
          });
        }
        return respond(200, {
          total_count: 1,
          check_runs: [{ id: 8301, name: "CI / test", status: "completed", conclusion: "failure" }],
        });
      }
      if (url.includes("/issues/")) {
        const number = Number(/\/issues\/(\d+)/u.exec(url)?.[1] ?? 347);
        return respond(200, {
          number,
          title: "Parity held tail",
          state: "open",
          labels: [],
          updated_at: "2026-11-19T00:00:00Z",
        });
      }
      if (url.includes("/pulls?")) {
        return respond(200, [
          {
            number: 347,
            state: "open",
            head: { ref: "feat/GH-347/parity", sha: options.headSha },
            base: { ref: "main-tools" },
            commits: 1,
            changed_files: 1,
          },
        ]);
      }
      if (url.includes("/pulls/")) {
        return respond(200, {
          number: 347,
          state: "open",
          draft: false,
          head: { ref: "feat/GH-347/parity", sha: options.headSha },
          base: { ref: "main-tools" },
          commits: 1,
          changed_files: 1,
          mergeable: true,
          mergeable_state: "clean",
        });
      }
      if (url.includes("/commits/")) return respond(200, { sha: options.headSha });
      if (url.includes("/git/ref") || url.includes("/branches/")) {
        return respond(200, { object: { sha: "b".repeat(40) } });
      }
      return respond(200, { items: [] });
    },
  };
};

const heldPayloadsOf = (harness: ParityHarness): readonly Record<string, unknown>[] => {
  const records = harness.store.readRecords("merge.held-landing:");
  if (records.ok !== true) return [];
  return records.value.records
    .filter((record) => record.kind === "merge.held-landing")
    .map((record) => {
      const payload = record.payload;
      if (typeof payload !== "object" || payload === null) return {};
      return payload as Record<string, unknown>;
    });
};

describe("GH-416 bounded push warnings", () => {
  test("warnings returned by the push runtime ride the success result", async () => {
    const warning =
      "landing.engine-owned: outcome=failed; condition=merge.landing-unverified; state=landing-unverified";
    const definition = createPushCommandDefinition({
      run: () => ({
        kind: "answered",
        data: {
          lanePush: { verdict: "pushed", branch: BRANCH, head: HEAD, recorded: true },
        } as never,
        warnings: [warning],
      }),
    });
    const result = (await definition.handler({
      command: "push",
      flags: {},
      argv: [],
      positionals: [REF],
      brand: { binaryName: "jaiship" } as never,
    })) as Record<string, unknown>;
    expect(result.error).toBeUndefined();
    expect(result.warnings).toEqual([warning]);
    expect(result.data).toMatchObject({ lanePush: { verdict: "pushed" } });
  });
});

describe("GH-568 PR-tail push bounded wait timeline", () => {
  test("polls within lane.ci-wait, evaluates once terminal, then waits through the budget at the refresh cadence without changing the pushed verdict", async () => {
    const guarded = createGuardedRunner({ head: HEAD, push: accepted });
    const harness = createParityHarness({
      label: "lane-push-held-wait",
      localHead: HEAD,
      guarded,
      transport: pushTailTransport({ headSha: HEAD, pendingReads: 1 }),
    });
    try {
      rewritePushConfig(harness, 20_000, 600);
      seedPrWorkflow(harness, REF, harness.clock.nowMs() - 60_000);
      const run = await harness.run(["push", REF, "--json"]);
      expect(run.exit, run.stderr).toBe(0);
      const lanePush = lanePushOf(run.envelope?.data as Record<string, unknown> | undefined);
      expect(lanePush.verdict).toBe("pushed");
      expect(lanePush.head).toBe(HEAD);
      expect(harness.waits).toEqual([
        { ms: 10_000, reason: "terminate-grace" },
        { ms: 300_000, reason: "terminate-grace" },
        { ms: 300_000, reason: "terminate-grace" },
      ]);
      const held = heldPayloadsOf(harness);
      expect(held).toHaveLength(2);
      const latestHeld = held.at(-1) ?? {};
      expect(latestHeld).toMatchObject({
        changeRef: REF,
        headSha: HEAD,
        status: "held",
        failureClass: "own",
        failingChecks: ["CI / test"],
      });
      const wake = latestHeld.wake as Record<string, unknown> | undefined;
      expect(wake?.questionId).toBe(`q-held-${REF}-${HEAD.slice(0, 12)}`);
    } finally {
      harness.dispose();
    }
  });

  test("a non-terminal pushed head stops at lane.ci-wait, appends nothing and keeps the pushed verdict", async () => {
    const guarded = createGuardedRunner({ head: HEAD, push: accepted });
    const harness = createParityHarness({
      label: "lane-push-still-pending",
      localHead: HEAD,
      guarded,
      transport: pushTailTransport({ headSha: HEAD, pendingReads: 99 }),
    });
    try {
      rewritePushConfig(harness, 20_000, 600);
      seedPrWorkflow(harness, REF, harness.clock.nowMs() - 60_000);
      const run = await harness.run(["push", REF, "--json"]);
      expect(run.exit, run.stderr).toBe(0);
      const lanePush = lanePushOf(run.envelope?.data as Record<string, unknown> | undefined);
      expect(lanePush.verdict).toBe("pushed");
      expect(lanePush.head).toBe(HEAD);
      expect(harness.waits).toEqual([
        { ms: 10_000, reason: "terminate-grace" },
        { ms: 10_000, reason: "terminate-grace" },
      ]);
      expect(heldPayloadsOf(harness)).toHaveLength(0);
    } finally {
      harness.dispose();
    }
  });
});
