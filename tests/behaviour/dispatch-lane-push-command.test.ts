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
import { createPushCommandDefinition } from "../../packages/cli/src/commands/push";
import { appendDispatchLanePush, declareQueueEntry } from "../../packages/core/src/app/index";
import {
  DISPATCH_LANE_PUSH_PAYLOAD_SCHEMA,
  MERGE_GATE_VERIFICATION_SCHEMA,
  MERGE_TRANSACTION_SCHEMA,
  type StateStorePort,
} from "../../packages/core/src/contracts/index";
import {
  appendMergeGateVerification,
  appendMergeTransaction,
  appendPhaseTransition,
} from "../../packages/core/src/state/index";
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
  readonly recordKinds: readonly string[];
};

const runPush = async (input: {
  readonly argv?: readonly string[];
  readonly push?: () => GitPushRunnerResult;
  readonly branch?: string;
  readonly pmNotesBranch?: string;
  readonly storeWrap?: (store: StateStorePort) => StateStorePort;
  readonly order?: string[];
  readonly transport?: ParityTransport;
  readonly extraRefs?: readonly string[];
  readonly git?: (invocation: {
    readonly seam: "git";
    readonly file: string;
    readonly args: readonly string[];
  }) => {
    readonly stdout: string;
    readonly stderr: string;
    readonly status: number;
    readonly timedOut: boolean;
  };
  readonly setup?: (harness: ParityHarness) => void;
  readonly inspect?: (harness: ParityHarness) => void;
}): Promise<PushRun> => {
  const guarded = createGuardedRunner({
    head: HEAD,
    ...(input.branch === undefined ? {} : { branch: input.branch }),
    ...(input.git === undefined ? {} : { git: input.git }),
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
    transport: input.transport ?? readableParityTransport(),
    ...(input.pmNotesBranch === undefined ? {} : { pmNotesBranch: input.pmNotesBranch }),
    ...(input.extraRefs === undefined ? {} : { extraRefs: input.extraRefs }),
    ...(input.storeWrap === undefined ? {} : { storeWrap: input.storeWrap }),
  });
  input.setup?.(harness);
  try {
    const run = await harness.run(input.argv ?? ["push", REF, "--json"]);
    const records = harness.store.readRecords();
    const allRecords = records.ok === true ? records.value.records : [];
    const lanePushRecords = allRecords.filter((record) => record.kind === "dispatch.lane-push");
    input.inspect?.(harness);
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
      recordKinds: allRecords.map((record) => record.kind),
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
    // GH-659: the additive machine fields ride beside the unchanged lanePush.
    expect(run.data?.prOutcome).toEqual({
      kind: "create-or-link",
      repository: run.data?.repository,
      target: "main-tools",
      deliveryBranch: BRANCH,
      head: HEAD,
    });
    expect(Object.keys(run.data?.timing as Record<string, unknown>).sort()).toEqual([
      "ciExecution",
      "publicationToPrCreation",
      "recorded",
      "terminalCiToMerge",
    ]);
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
    expect(lines[6]?.startsWith("recordedAt=")).toBe(true);
    // GH-659 additive lines follow the unchanged base order, within 16 lines / 2 KiB.
    expect(lines.length).toBeGreaterThan(7);
    expect(lines.length).toBeLessThanOrEqual(16);
    expect(
      lines.slice(7).every((line) => line.startsWith("prOutcome=") || line.startsWith("timing.")),
    ).toBe(true);
    expect(Buffer.byteLength(run.stdout, "utf8")).toBeLessThanOrEqual(2048);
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
    /lane:\n {2}disable-worktrees: true\n/u,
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

const fixtureContractText = (ref: string, path = "a.ts"): string =>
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
    `        - ${JSON.stringify(path)}`,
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

describe("GH-568 PR-tail push bounded wait timeline (GH-659 zero waits)", () => {
  test("returns one red observation with zero waits, evaluates held state once and keeps the pushed verdict", async () => {
    const guarded = createGuardedRunner({ head: HEAD, push: accepted });
    const harness = createParityHarness({
      label: "lane-push-held-wait",
      localHead: HEAD,
      guarded,
      transport: pushTailTransport({ headSha: HEAD, pendingReads: 0 }),
    });
    try {
      rewritePushConfig(harness, 20_000, 0);
      seedPrWorkflow(harness, REF, harness.clock.nowMs() - 60_000);
      const run = await harness.run(["push", REF, "--json"]);
      expect(run.exit, run.stderr).toBe(0);
      const data = run.envelope?.data as Record<string, unknown> | undefined;
      const lanePush = lanePushOf(data);
      expect(lanePush.verdict).toBe("pushed");
      expect(lanePush.head).toBe(HEAD);
      expect(harness.waits).toEqual([]);
      expect(data?.prOutcome).toMatchObject({
        kind: "observed",
        head: HEAD,
        status: "red",
        failingCheckNames: ["CI / test"],
      });
      const held = heldPayloadsOf(harness);
      expect(held.length).toBeGreaterThanOrEqual(1);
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

  test("a non-terminal pushed head returns one pending observation with zero waits, appends nothing and keeps the pushed verdict", async () => {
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
      const data = run.envelope?.data as Record<string, unknown> | undefined;
      const lanePush = lanePushOf(data);
      expect(lanePush.verdict).toBe("pushed");
      expect(lanePush.head).toBe(HEAD);
      expect(harness.waits).toEqual([]);
      expect(data?.prOutcome).toMatchObject({
        kind: "observed",
        head: HEAD,
        status: "pending",
      });
      expect(heldPayloadsOf(harness)).toHaveLength(0);
    } finally {
      harness.dispose();
    }
  });
});

/* ------------------------------------------------------------------------- */
/* GH-659 — typed PR-create outcome, stale/unknown handling, single bounded  */
/* observation, recorded-timestamp timing and bounded additive output.       */
/* ------------------------------------------------------------------------- */

type OpenRequestFixture = {
  readonly number: number;
  readonly branch: string;
  readonly target: string;
  readonly head?: string;
};

const pullFixtureJson = (fixture: OpenRequestFixture): Record<string, unknown> => ({
  number: fixture.number,
  state: "open",
  head: {
    ref: fixture.branch,
    ...(fixture.head === undefined ? {} : { sha: fixture.head }),
  },
  base: { ref: fixture.target },
  commits: 1,
  changed_files: 1,
});

type OutcomeTransportMode = {
  readonly openRequests: () => readonly OpenRequestFixture[];
  readonly listStatus?: number;
  readonly saturated?: boolean;
  readonly checkRuns?: "red" | "pending" | "green" | "fail" | "partial" | readonly string[];
  readonly failingNames?: readonly string[];
  readonly checkRunReads?: { count: number };
};

const outcomeTransport = (mode: OutcomeTransportMode): ParityTransport => ({
  send: async (request) => {
    const url = request.url;
    const respond = (status: number, body: unknown) => ({ status, body });
    if (url.includes("/pulls?") && url.includes("state=open")) {
      if (mode.listStatus !== undefined) {
        return respond(mode.listStatus, { message: "synthetic open-request failure" });
      }
      if (mode.saturated === true) {
        const entries = [...mode.openRequests()];
        while (entries.length < 100) {
          entries.push({
            number: 1000 + entries.length,
            branch: `chore/GH-347/padding-${String(entries.length)}`,
            target: "main-tools",
            head: HEAD,
          });
        }
        return respond(
          200,
          entries.map((entry) => pullFixtureJson(entry)),
        );
      }
      return respond(
        200,
        mode.openRequests().map((entry) => pullFixtureJson(entry)),
      );
    }
    if (url.includes("/check-runs")) {
      if (mode.checkRunReads !== undefined) mode.checkRunReads.count += 1;
      const spec = mode.checkRuns ?? "green";
      if (spec === "fail") return respond(500, { message: "synthetic check-run failure" });
      if (spec === "partial") {
        return respond(200, {
          total_count: 100,
          check_runs: Array.from({ length: 100 }, (_, index) => ({
            id: 9000 + index,
            name: `check-${String(index)}`,
            status: "completed",
            conclusion: "success",
          })),
        });
      }
      if (spec === "red" || Array.isArray(spec)) {
        const names = mode.failingNames ?? (Array.isArray(spec) ? spec : ["CI / test"]);
        return respond(200, {
          total_count: names.length,
          check_runs: names.map((name, index) => ({
            id: 9100 + index,
            name,
            status: "completed",
            conclusion: "failure",
          })),
        });
      }
      if (spec === "pending") {
        return respond(200, {
          total_count: 1,
          check_runs: [{ id: 9200, name: "CI / test", status: "in_progress", conclusion: null }],
        });
      }
      return respond(200, {
        total_count: 1,
        check_runs: [{ id: 9300, name: "CI / test", status: "completed", conclusion: "success" }],
      });
    }
    if (url.includes("/actions/runs")) {
      return respond(200, { total_count: 0, workflow_runs: [] });
    }
    if (url.includes("/issues/")) {
      const number = Number(/\/issues\/(\d+)/u.exec(url)?.[1] ?? 347);
      return respond(200, {
        number,
        title: "Parity push outcome fixture",
        state: "open",
        labels: [],
        updated_at: "2026-11-08T00:00:00Z",
      });
    }
    if (url.includes("/pulls?")) return respond(200, []);
    if (url.includes("/commits/")) return respond(200, { sha: HEAD });
    if (url.includes("/git/ref") || url.includes("/branches/")) {
      return respond(200, { object: { sha: "b".repeat(40) } });
    }
    return respond(404, {});
  },
});

const capsuleTimelineLine = (
  sequence: number,
  kind: string,
  writer: string,
  occurredAt: string,
  payload: Record<string, unknown>,
): string =>
  JSON.stringify({
    schemaId: "delivery.capsule.event.v5",
    sequence,
    eventKey: `gh659-timeline-${String(sequence)}`,
    workItemRef: REF,
    runId: "gh659-timeline",
    kind,
    writer,
    occurredAt,
    payload,
  });

const writeCapsuleTimeline = (harness: ParityHarness, prOccurredAt?: string): void => {
  const folder = join(harness.checkout, "doc/changes/2026-11/2026-11-19--GH-347--parity-fixture");
  mkdirSync(folder, { recursive: true });
  const lines = [
    capsuleTimelineLine(1, "capsule.opened", "contract", "2026-11-08T07:00:00.000Z", {
      contractVersion: "delivery.capsule.v1",
      workItemRef: REF,
    }),
  ];
  if (prOccurredAt !== undefined) {
    lines.push(
      capsuleTimelineLine(2, "phase.transition", "phase", prOccurredAt, {
        phaseId: "pr",
        operation: "complete",
        outcome: "landed",
      }),
    );
  }
  writeFileSync(join(folder, "events.jsonl"), `${lines.join("\n")}\n`, "utf8");
};

const seedLanePushRecord = (harness: ParityHarness, recordedAt: string): void => {
  const appended = appendDispatchLanePush(harness.store, `gh659-seed-push-${recordedAt}`, {
    schema: DISPATCH_LANE_PUSH_PAYLOAD_SCHEMA,
    ref: REF,
    repository: "github.com/owner/repo",
    branch: BRANCH,
    head: HEAD,
    verdict: "pushed",
    recordedAt,
  });
  if (!appended.ok) throw new Error(`lane-push seed refused: ${appended.error.code}`);
};

const seedVerificationRecord = (
  harness: ParityHarness,
  verifiedAt: string,
  headSha = HEAD,
): void => {
  const appended = appendMergeGateVerification(harness.store, {
    record: {
      schema: MERGE_GATE_VERIFICATION_SCHEMA,
      changeRef: REF,
      headSha,
      verifiedAt,
      gateSet: { schemaVersion: "delivery.merge.gates.v1", ids: [] },
      gates: [],
      trackerPosture: { labels: [], ownerLabels: [] },
    },
    fenceToken: `gh659-seed-verification-${verifiedAt}`,
  });
  if (!appended.ok) throw new Error(`verification seed refused: ${appended.error.code}`);
};

const seedTransactionRecord = (harness: ParityHarness, recordedAt: string): void => {
  const appended = appendMergeTransaction(harness.store, {
    record: {
      schema: MERGE_TRANSACTION_SCHEMA,
      changeRef: REF,
      result: "merged",
      replayed: false,
      landing: { shaOnBase: true, requestState: "merged" },
      refresh: { attempts: 0, outcome: "not-attempted" },
      waiverRefs: [],
      postLanding: [],
      recordedAt,
    },
    fenceToken: `gh659-seed-transaction-${recordedAt}`,
  });
  if (!appended.ok) throw new Error(`transaction seed refused: ${appended.error.code}`);
};

const timingOf = (data: Record<string, unknown> | undefined): Record<string, unknown> => {
  const timing = data?.timing;
  if (typeof timing !== "object" || timing === null) return {};
  return timing as Record<string, unknown>;
};

describe("GH-659 AC-01 confirmed absence returns create-or-link and reuses a racing create", () => {
  test("an absent open-request listing returns create-or-link with zero waits and zero check-run reads", async () => {
    const reads = { count: 0 };
    const run = await runPush({
      push: accepted,
      transport: outcomeTransport({ openRequests: () => [], checkRunReads: reads }),
    });
    expect(run.exit, run.stderr).toBe(0);
    expect(lanePushOf(run.data).verdict).toBe("pushed");
    expect(run.observation.waits).toEqual([]);
    expect(reads.count).toBe(0);
    expect(run.data?.prOutcome).toEqual({
      kind: "create-or-link",
      repository: run.data?.repository,
      target: "main-tools",
      deliveryBranch: BRANCH,
      head: HEAD,
    });
    // An absent-PR response carries absent future durations, never zero.
    const timing = timingOf(run.data);
    expect(timing.publicationToPrCreation).toEqual({
      status: "absent",
      reason: "missing-event",
    });
    expect(timing.ciExecution).toEqual({ status: "absent", reason: "missing-event" });
    expect(timing.terminalCiToMerge).toEqual({ status: "absent", reason: "missing-event" });
  });

  test("a racing create returns a second answer carrying the existing request identity and no second create action", async () => {
    let openRequests: OpenRequestFixture[] = [];
    const reads = { count: 0 };
    const harness = createParityHarness({
      label: "lane-push-racing-create",
      localHead: HEAD,
      guarded: createGuardedRunner({ head: HEAD, push: accepted }),
      transport: outcomeTransport({
        openRequests: () => openRequests,
        checkRuns: "green",
        checkRunReads: reads,
      }),
    });
    try {
      const first = await harness.run(["push", REF, "--json"]);
      expect(first.exit, first.stderr).toBe(0);
      const firstData = (first.envelope ?? {}).data as Record<string, unknown> | undefined;
      expect(firstData?.prOutcome).toMatchObject({
        kind: "create-or-link",
        head: HEAD,
      });
      expect(reads.count).toBe(0);
      openRequests = [{ number: 401, branch: BRANCH, target: "main-tools", head: HEAD }];
      harness.clock.advanceMs(1000);
      const second = await harness.run(["push", REF, "--json"]);
      expect(second.exit, second.stderr).toBe(0);
      const secondData = (second.envelope ?? {}).data as Record<string, unknown> | undefined;
      const prOutcome = secondData?.prOutcome as Record<string, unknown>;
      expect(prOutcome.kind).toBe("observed");
      expect(prOutcome.request).toMatchObject({
        entityId: "401",
        sourceRef: BRANCH,
        targetRef: "main-tools",
        sourceHeadSha: HEAD,
      });
      expect(harness.waits).toEqual([]);
      expect(reads.count).toBe(1);
    } finally {
      harness.dispose();
    }
  });
});

describe("GH-659 AC-02 stale and unknown listings never suggest a second PR", () => {
  test("a branch-matching request with a differing or absent source head returns stale identity", async () => {
    for (const head of ["f".repeat(40), undefined] as const) {
      const reads = { count: 0 };
      const run = await runPush({
        push: accepted,
        transport: outcomeTransport({
          openRequests: () => [
            {
              number: 402,
              branch: BRANCH,
              target: "main-tools",
              ...(head === undefined ? {} : { head }),
            },
          ],
          checkRunReads: reads,
        }),
      });
      expect(run.exit, run.stderr).toBe(0);
      expect(run.observation.waits).toEqual([]);
      expect(reads.count).toBe(0);
      const prOutcome = run.data?.prOutcome as Record<string, unknown>;
      expect(prOutcome.kind).toBe("stale");
      expect(prOutcome.head).toBe(HEAD);
      expect(prOutcome.status).toBe("stale");
      expect(prOutcome.request).toEqual({
        entityId: "402",
        sourceRef: BRANCH,
        targetRef: "main-tools",
        ...(head === undefined ? {} : { sourceHeadSha: head }),
      });
      expect(prOutcome.kind).not.toBe("create-or-link");
    }
  });

  test("a failed listing read returns unknown read-failed with zero check polls and zero waits", async () => {
    const reads = { count: 0 };
    const run = await runPush({
      push: accepted,
      transport: outcomeTransport({
        openRequests: () => [],
        listStatus: 500,
        checkRunReads: reads,
      }),
    });
    expect(run.exit, run.stderr).toBe(0);
    expect(run.observation.waits).toEqual([]);
    expect(reads.count).toBe(0);
    expect(run.data?.prOutcome).toEqual({ kind: "unknown", reason: "read-failed" });
  });

  test("a page-saturated listing returns unknown partial with zero check polls and zero waits", async () => {
    const reads = { count: 0 };
    const run = await runPush({
      push: accepted,
      transport: outcomeTransport({
        openRequests: () => [],
        saturated: true,
        checkRunReads: reads,
      }),
    });
    expect(run.exit, run.stderr).toBe(0);
    expect(run.observation.waits).toEqual([]);
    expect(reads.count).toBe(0);
    expect(run.data?.prOutcome).toEqual({ kind: "unknown", reason: "partial" });
  });

  test("two branch-matching requests return unknown ambiguous with zero check polls and zero waits", async () => {
    const reads = { count: 0 };
    const run = await runPush({
      push: accepted,
      transport: outcomeTransport({
        openRequests: () => [
          { number: 403, branch: BRANCH, target: "main-tools", head: HEAD },
          { number: 404, branch: "feat/GH-347/other", target: "main-tools", head: HEAD },
        ],
        checkRunReads: reads,
      }),
    });
    expect(run.exit, run.stderr).toBe(0);
    expect(run.observation.waits).toEqual([]);
    expect(reads.count).toBe(0);
    expect(run.data?.prOutcome).toEqual({ kind: "unknown", reason: "ambiguous" });
  });
});

describe("GH-659 AC-03 matching-head single bounded observation", () => {
  const matchingHeadRun = (
    mode: Partial<OutcomeTransportMode> & { readonly checkRuns: OutcomeTransportMode["checkRuns"] },
  ) => {
    const reads = { count: 0 };
    return runPush({
      push: accepted,
      transport: outcomeTransport({
        openRequests: () => [{ number: 405, branch: BRANCH, target: "main-tools", head: HEAD }],
        checkRunReads: reads,
        ...mode,
      }),
    }).then((run) => ({ run, reads }));
  };

  test("a failing check page returns one red observation with failing names and one check page read", async () => {
    const { run, reads } = await matchingHeadRun({ checkRuns: "red" });
    expect(run.exit, run.stderr).toBe(0);
    expect(lanePushOf(run.data).verdict).toBe("pushed");
    expect(run.observation.waits).toEqual([]);
    expect(reads.count).toBe(1);
    expect(run.data?.prOutcome).toMatchObject({
      kind: "observed",
      head: HEAD,
      status: "red",
      failingCheckNames: ["CI / test"],
      request: { entityId: "405", sourceRef: BRANCH, targetRef: "main-tools", sourceHeadSha: HEAD },
    });
  });

  test("a pending check page returns one pending observation with one check page read", async () => {
    const { run, reads } = await matchingHeadRun({ checkRuns: "pending" });
    expect(run.exit, run.stderr).toBe(0);
    expect(run.observation.waits).toEqual([]);
    expect(reads.count).toBe(1);
    expect(run.data?.prOutcome).toMatchObject({ kind: "observed", status: "pending", head: HEAD });
  });

  test("a green check page returns one green observation with one check page read", async () => {
    const { run, reads } = await matchingHeadRun({ checkRuns: "green" });
    expect(run.exit, run.stderr).toBe(0);
    expect(run.observation.waits).toEqual([]);
    expect(reads.count).toBe(1);
    expect(run.data?.prOutcome).toMatchObject({ kind: "observed", status: "green", head: HEAD });
  });

  test("a failed or saturated check-run read returns unknown status with one check page read", async () => {
    const failed = await matchingHeadRun({ checkRuns: "fail" });
    expect(failed.run.exit, failed.run.stderr).toBe(0);
    expect(failed.run.observation.waits).toEqual([]);
    expect(failed.reads.count).toBe(1);
    expect(failed.run.data?.prOutcome).toMatchObject({ kind: "observed", status: "unknown" });

    const saturated = await matchingHeadRun({ checkRuns: "partial" });
    expect(saturated.run.exit, saturated.run.stderr).toBe(0);
    expect(saturated.run.observation.waits).toEqual([]);
    expect(saturated.reads.count).toBe(1);
    expect(saturated.run.data?.prOutcome).toMatchObject({ kind: "observed", status: "unknown" });
  });

  test("failing check names are bounded at eight and carry no provider payload", async () => {
    const names = Array.from({ length: 10 }, (_, index) => `ci-check-${String(index)}`);
    const { run, reads } = await matchingHeadRun({ checkRuns: names, failingNames: names });
    expect(run.exit, run.stderr).toBe(0);
    expect(reads.count).toBe(1);
    const prOutcome = run.data?.prOutcome as Record<string, unknown>;
    expect(prOutcome.kind).toBe("observed");
    expect(prOutcome.status).toBe("red");
    expect(prOutcome.failingCheckNames).toEqual(names.slice(0, 8));
  });
});

describe("GH-659 AC-04 recorded-timestamp timing projection", () => {
  test("projects three separate measured durations and anchors publication at the newest pre-PR lane-push", async () => {
    const run = await runPush({
      push: accepted,
      setup: (harness) => {
        writeCapsuleTimeline(harness, "2026-11-08T09:00:00.000Z");
        seedLanePushRecord(harness, "2026-11-08T08:00:00.000Z");
        seedLanePushRecord(harness, "2026-11-08T09:30:00.000Z");
        seedVerificationRecord(harness, "2026-11-08T11:00:00.000Z");
        seedTransactionRecord(harness, "2026-11-08T12:00:00.000Z");
      },
    });
    expect(run.exit, run.stderr).toBe(0);
    const timing = timingOf(run.data);
    expect(timing.recorded).toEqual({
      publicationRecordedAt: "2026-11-08T08:00:00.000Z",
      prCreationRecordedAt: "2026-11-08T09:00:00.000Z",
      ciTerminalRecordedAt: "2026-11-08T11:00:00.000Z",
      mergeRecordedAt: "2026-11-08T12:00:00.000Z",
    });
    expect(timing.publicationToPrCreation).toEqual({
      status: "measured",
      fromRecordedAt: "2026-11-08T08:00:00.000Z",
      toRecordedAt: "2026-11-08T09:00:00.000Z",
      durationMs: 3_600_000,
    });
    expect(timing.ciExecution).toEqual({
      status: "measured",
      fromRecordedAt: "2026-11-08T09:00:00.000Z",
      toRecordedAt: "2026-11-08T11:00:00.000Z",
      durationMs: 7_200_000,
    });
    expect(timing.terminalCiToMerge).toEqual({
      status: "measured",
      fromRecordedAt: "2026-11-08T11:00:00.000Z",
      toRecordedAt: "2026-11-08T12:00:00.000Z",
      durationMs: 3_600_000,
    });
  });

  test("a post-PR push with no pre-PR publication yields publicationToPrCreation absent missing-event, never zero", async () => {
    const run = await runPush({
      push: accepted,
      setup: (harness) => {
        writeCapsuleTimeline(harness, "2026-11-08T09:00:00.000Z");
        seedLanePushRecord(harness, "2026-11-08T09:30:00.000Z");
        seedVerificationRecord(harness, "2026-11-08T11:00:00.000Z");
        seedTransactionRecord(harness, "2026-11-08T12:00:00.000Z");
      },
    });
    expect(run.exit, run.stderr).toBe(0);
    const timing = timingOf(run.data);
    const recorded = timing.recorded as Record<string, unknown>;
    expect(recorded.publicationRecordedAt).toBeUndefined();
    const publication = timing.publicationToPrCreation as Record<string, unknown>;
    expect(publication).toEqual({ status: "absent", reason: "missing-event" });
    expect("durationMs" in publication).toBe(false);
    expect(timing.ciExecution).toMatchObject({ status: "measured", durationMs: 7_200_000 });
    expect(timing.terminalCiToMerge).toMatchObject({ status: "measured", durationMs: 3_600_000 });
  });

  test("an invalid PR-creation timestamp yields absent invalid-timestamp with no durationMs", async () => {
    const run = await runPush({
      push: accepted,
      setup: (harness) => {
        writeCapsuleTimeline(harness, "not-a-date");
        seedLanePushRecord(harness, "2026-11-08T08:00:00.000Z");
      },
    });
    expect(run.exit, run.stderr).toBe(0);
    const timing = timingOf(run.data);
    for (const key of ["publicationToPrCreation", "ciExecution"] as const) {
      const arm = timing[key] as Record<string, unknown>;
      expect(arm).toEqual({ status: "absent", reason: "invalid-timestamp" });
      expect("durationMs" in arm).toBe(false);
    }
  });

  test("an out-of-order pair yields absent out-of-order with no durationMs while the other arms measure", async () => {
    const run = await runPush({
      push: accepted,
      setup: (harness) => {
        writeCapsuleTimeline(harness, "2026-11-08T09:00:00.000Z");
        seedLanePushRecord(harness, "2026-11-08T08:00:00.000Z");
        seedVerificationRecord(harness, "2026-11-08T08:30:00.000Z");
        seedTransactionRecord(harness, "2026-11-08T12:00:00.000Z");
      },
    });
    expect(run.exit, run.stderr).toBe(0);
    const timing = timingOf(run.data);
    expect(timing.publicationToPrCreation).toMatchObject({
      status: "measured",
      durationMs: 3_600_000,
    });
    const ciExecution = timing.ciExecution as Record<string, unknown>;
    expect(ciExecution).toEqual({ status: "absent", reason: "out-of-order" });
    expect("durationMs" in ciExecution).toBe(false);
    expect(timing.terminalCiToMerge).toMatchObject({ status: "measured", durationMs: 12_600_000 });
  });
});

describe("GH-659 AC-05 additive answer and bounded private human output", () => {
  test("accepted human output keeps the base order and appends bounded single-line additive lines within 16 lines and 2 KiB", async () => {
    const reads = { count: 0 };
    let hostPath = "";
    const run = await runPush({
      argv: ["push", REF],
      push: accepted,
      transport: outcomeTransport({
        openRequests: () => [{ number: 406, branch: BRANCH, target: "main-tools", head: HEAD }],
        checkRuns: "red",
        checkRunReads: reads,
      }),
      setup: (harness) => {
        hostPath = harness.checkout;
        writeCapsuleTimeline(harness, "2026-11-08T09:00:00.000Z");
        seedLanePushRecord(harness, "2026-11-08T08:00:00.000Z");
        seedVerificationRecord(harness, "2026-11-08T11:00:00.000Z");
        seedTransactionRecord(harness, "2026-11-08T12:00:00.000Z");
      },
    });
    expect(run.exit, run.stderr).toBe(0);
    expect(reads.count).toBe(1);
    const lines = run.stdout.trimEnd().split("\n");
    expect(lines[0]).toBe(`ref=${REF}`);
    expect(lines[1]?.startsWith("repository=")).toBe(true);
    expect(lines.slice(2, 5)).toEqual(["lanePush=pushed", `branch=${BRANCH}`, `head=${HEAD}`]);
    expect(lines[5]).toBe("recorded=true");
    expect(lines[6]?.startsWith("recordedAt=")).toBe(true);
    expect(lines.length).toBeLessThanOrEqual(16);
    expect(Buffer.byteLength(run.stdout, "utf8")).toBeLessThanOrEqual(2048);
    expect(lines.some((line) => line.startsWith("prOutcome=observed"))).toBe(true);
    expect(run.stdout).toContain("status=red");
    expect(run.stdout).toContain("failingCheckNames=CI / test");
    expect(run.stdout).toContain("timing.publicationToPrCreation=measured");
    expect(run.stdout).toContain("durationMs=3600000");
    expect(run.stdout).not.toContain("planted-gh347-parity-canary");
    expect(run.stdout).not.toContain("Authorization");
    expect(run.stdout).not.toContain("Bearer");
    if (hostPath.length > 0) expect(run.stdout).not.toContain(hostPath);
  });

  test("malformed or absent additive fields leave the base human block unchanged", async () => {
    const baseData = {
      ref: REF,
      repository: "github.com/owner/repo",
      lanePush: {
        verdict: "pushed",
        branch: BRANCH,
        head: HEAD,
        recorded: true,
        recordedAt: "2026-11-08T10:00:00.000Z",
      },
    };
    const definition = createPushCommandDefinition({
      run: () => ({ kind: "answered", data: baseData as never }),
    });
    const brand = { binaryName: "jaiship" } as never;
    const baseRendered = definition.humanText?.(baseData, brand);
    expect(baseRendered).toBeDefined();
    expect(baseRendered?.trimEnd().split("\n")).toHaveLength(7);
    const malformed = {
      ...baseData,
      prOutcome: { kind: "unknown-shape" },
      timing: { publicationToPrCreation: { status: "measured" } },
    };
    expect(definition.humanText?.(malformed, brand)).toBe(baseRendered);
  });
});

/* ------------------------------------------------------------------------- */
/* GH-439 AC-07 — push recomputes same-repository conflict verdicts.         */
/* ------------------------------------------------------------------------- */

const writeContractFile = (
  harness: ParityHarness,
  ref: string,
  path: string,
  slug: string,
): { readonly folder: string; readonly file: string } => {
  const folder = join(harness.checkout, "doc", "changes", "2026-11", `2026-11-19--${ref}--${slug}`);
  mkdirSync(folder, { recursive: true });
  const file = join(folder, `chg-${ref}-contract.yaml`);
  writeFileSync(file, fixtureContractText(ref, path), "utf8");
  return { folder, file };
};

const softLockTableGit = (invocation: { readonly args: readonly string[] }) => {
  const ok = (stdout: string) => ({ stdout, stderr: "", status: 0, timedOut: false });
  const verb = invocation.args[0];
  if (verb === "merge-base") return ok("abc1234\n");
  if (verb === "show") {
    const target = invocation.args[1] ?? "";
    if (target.endsWith(":.jaiship/config.yaml")) {
      return ok(
        [
          "lockClasses:",
          "  schemaVersion: delivery.lock-classes.v1",
          "  hard: []",
          "  soft:",
          "    - packages/cli/src/production.ts",
          "",
        ].join("\n"),
      );
    }
    return { stdout: "", stderr: "unexpected show target", status: 1, timedOut: false };
  }
  if (verb === "for-each-ref") return ok(`${BRANCH} ${HEAD}\n`);
  if (verb === "rev-parse") {
    return ok(invocation.args[1] === "--abbrev-ref" ? `${BRANCH}\n` : `${HEAD}\n`);
  }
  return { stdout: "", stderr: `unexpected git argv ${String(verb)}`, status: 1, timedOut: false };
};

describe("GH-439 AC-07 push recomputes same-repository conflict verdicts", () => {
  const SHARED = "packages/core/src/shared-push.ts";
  const SOFT_SHARED = "packages/cli/src/production.ts";

  test("a same-repository live hard conflict is reported additively with order and writes no extra state or contract", async () => {
    let contractBefore:
      | { readonly folder: string; readonly file: string; readonly text: string }
      | undefined;
    let contractAfter: string | undefined;
    let eventsExistsAfter: boolean | undefined;
    const baseline = await runPush({
      push: accepted,
      extraRefs: ["GH-348"],
      setup: (harness) => {
        harness.seedLease({ ref: "GH-348", holder: "dispatch" });
      },
    });
    const run = await runPush({
      push: accepted,
      extraRefs: ["GH-348"],
      setup: (harness) => {
        const current = writeContractFile(harness, REF, SHARED, "parity-fixture");
        writeContractFile(harness, "GH-348", SHARED, "other");
        contractBefore = {
          folder: current.folder,
          file: current.file,
          text: readFileSync(current.file, "utf8"),
        };
        harness.seedLease({ ref: "GH-348", holder: "dispatch" });
      },
      inspect: (_harness) => {
        if (contractBefore !== undefined) contractAfter = readFileSync(contractBefore.file, "utf8");
        eventsExistsAfter = (() => {
          try {
            readFileSync(join(contractBefore?.folder ?? "", "events.jsonl"), "utf8");
            return true;
          } catch {
            return false;
          }
        })();
      },
    });
    expect(run.exit, run.stderr).toBe(0);
    expect(lanePushOf(run.data).verdict).toBe("pushed");
    expect(run.data?.prOutcome).toBeDefined();
    expect(run.data?.timing).toBeDefined();
    const conflicts = run.data?.conflicts as readonly Record<string, unknown>[];
    expect(conflicts).toEqual([
      {
        ref: "GH-348",
        refs: ["GH-347", "GH-348"],
        verdict: "serialize",
        conflictClass: "write-overlap",
        lockClass: "hard",
        overlappingPaths: [SHARED],
        reason: "hard-lock",
        order: ["GH-347", "GH-348"],
      },
    ]);
    // The conflict recomputation wrote no state record beyond the delivered push record.
    expect(run.recordKinds).toEqual(baseline.recordKinds);
    expect(contractAfter).toBe(contractBefore?.text);
    expect(eventsExistsAfter).toBe(false);

    const human = await runPush({
      push: accepted,
      argv: ["push", REF],
      extraRefs: ["GH-348"],
      setup: (harness) => {
        writeContractFile(harness, REF, SHARED, "parity-fixture");
        writeContractFile(harness, "GH-348", SHARED, "other");
        harness.seedLease({ ref: "GH-348", holder: "dispatch" });
      },
    });
    expect(human.exit).toBe(0);
    const lines = human.stdout.trimEnd().split("\n");
    expect(lines.length).toBeLessThanOrEqual(16);
    expect(Buffer.byteLength(human.stdout, "utf8")).toBeLessThanOrEqual(2048);
    expect(human.stdout).toContain(
      "conflict ref=GH-348 verdict=serialize class=write-overlap lock=hard",
    );
    expect(human.stdout).toContain(`paths=${SHARED}`);
    expect(human.stdout).toContain("order=GH-347,GH-348");
  }, 30_000);

  test("a same-repository soft overlap is disclosed as parallel with lockClass soft", async () => {
    const run = await runPush({
      push: accepted,
      extraRefs: ["GH-350"],
      git: softLockTableGit,
      setup: (harness) => {
        writeContractFile(harness, REF, SOFT_SHARED, "parity-fixture");
        writeContractFile(harness, "GH-350", SOFT_SHARED, "other");
        harness.seedLease({ ref: "GH-350", holder: "dispatch" });
      },
    });
    expect(run.exit, run.stderr).toBe(0);
    const conflicts = run.data?.conflicts as readonly Record<string, unknown>[];
    expect(conflicts).toEqual([
      {
        ref: "GH-350",
        refs: ["GH-347", "GH-350"],
        verdict: "parallel",
        conflictClass: "write-overlap",
        lockClass: "soft",
        overlappingPaths: [SOFT_SHARED],
        reason: "soft-overlap",
        order: ["GH-347", "GH-350"],
      },
    ]);
    const human = await runPush({
      push: accepted,
      argv: ["push", REF],
      extraRefs: ["GH-350"],
      git: softLockTableGit,
      setup: (harness) => {
        writeContractFile(harness, REF, SOFT_SHARED, "parity-fixture");
        writeContractFile(harness, "GH-350", SOFT_SHARED, "other");
        harness.seedLease({ ref: "GH-350", holder: "dispatch" });
      },
    });
    expect(human.exit).toBe(0);
    expect(human.stdout).toContain("conflict ref=GH-350 verdict=parallel");
    expect(human.stdout).toContain("lock=soft");
    expect(human.stdout).toContain("reason=soft-overlap");
  }, 30_000);

  test("an other-repository lane and ready change are omitted from the push answer and human output", async () => {
    const run = await runPush({
      push: accepted,
      setup: (harness) => {
        writeContractFile(harness, REF, SHARED, "parity-fixture");
        writeContractFile(harness, "GH-351", SHARED, "other-repo");
        const seeded = declareQueueEntry(harness.store, {
          ref: "GH-351",
          repository: "github.com/owner/other",
          repositoryRoot: "/other",
          priority: 1,
          recordedAt: new Date(harness.clock.nowMs()).toISOString(),
          fenceToken: "seed-other-repo",
        });
        expect(seeded.ok).toBe(true);
      },
    });
    expect(run.exit, run.stderr).toBe(0);
    expect(lanePushOf(run.data).verdict).toBe("pushed");
    expect(run.data).not.toHaveProperty("conflicts");
    expect(run.data?.prOutcome).toBeDefined();
    expect(run.data?.timing).toBeDefined();

    const human = await runPush({
      push: accepted,
      argv: ["push", REF],
      setup: (harness) => {
        writeContractFile(harness, REF, SHARED, "parity-fixture");
        writeContractFile(harness, "GH-351", SHARED, "other-repo");
        const seeded = declareQueueEntry(harness.store, {
          ref: "GH-351",
          repository: "github.com/owner/other",
          repositoryRoot: "/other",
          priority: 1,
          recordedAt: new Date(harness.clock.nowMs()).toISOString(),
          fenceToken: "seed-other-repo",
        });
        expect(seeded.ok).toBe(true);
      },
    });
    expect(human.exit).toBe(0);
    expect(human.stdout).not.toContain("conflict");
  }, 30_000);
});
