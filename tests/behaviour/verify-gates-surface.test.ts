/** TC-VGATES-008..010, 069 — grammar before reads and five-record reporting. */
import { describe, expect, test } from "bun:test";
import {
  type CapsuleProducerRequest,
  FAST_TIER_STEP_CEILING_MS,
  FAST_TIER_STEP_IDS,
  GATE_CHAIN_STEP_IDS,
  GATE_SET_FULL,
  GATE_STEP_TABLE,
  type TreeReadPort,
} from "../../packages/core/src/contracts/index";
import {
  capsuleGateIdentityEventKey,
  decideGateReuse,
  GATE_RUN_OUTPUT_TAIL_CHARS,
  type GateRunPorts,
  type ProductTreeEntry,
  productTreeIdentity,
  type RecordedGateOutcome,
  recordedGateOutcomeOf,
  runGateRun,
  toolchainIdentity,
} from "../../packages/core/src/index";
import { baseFacts, clone, EXPECTED_JOBS, run } from "../fixtures/verify-gates/cases/facts";
import {
  combinedRuntime,
  runVerify,
  throwingRuntime,
} from "../fixtures/verify-gates/cases/harness";

const errorCode = (result: { envelope?: Record<string, unknown> }): unknown =>
  (result.envelope?.error as { code?: unknown } | undefined)?.code;

describe("TC-VGATES-008 grammar is rejected before any read", () => {
  const cases: Array<[readonly string[], string]> = [
    [["gates"], "input.value.rejected"],
    [["gates", ""], "input.value.rejected"],
    [["wat", "GH-178"], "input.value.rejected"],
  ];
  for (const [args, code] of cases) {
    test(`rejects ${args.join(" ")} with ${code}`, async () => {
      const result = await runVerify(throwingRuntime(), args);
      expect(result.exitCode).toBe(1);
      expect(errorCode(result)).toBe(code);
      expect(result.envelope?.data).toBeUndefined();
    });
  }

  test("a third positional and an unknown flag are parser failures", async () => {
    for (const args of [
      ["gates", "GH-178", "extra"],
      ["gates", "GH-178", "--gate", "ci-green"],
    ]) {
      const result = await runVerify(throwingRuntime(), args);
      expect(result.exitCode).toBe(1);
      expect(errorCode(result)).toBe("fallback.invocation");
    }
  });

  test("plain verify is handler grammar; valid gates still reads", async () => {
    expect(errorCode(await runVerify(throwingRuntime(), []))).toBe("input.value.rejected");
    const accepted = await runVerify(combinedRuntime(), ["gates", "GH-178"]);
    expect(accepted.exitCode).toBe(0);
  });
});

describe("TC-VGATES-009 accepted grammar and five records", () => {
  test("gates accepts one ref and returns the delivery.verify-gates.v1 report", async () => {
    const result = await runVerify(combinedRuntime(), ["gates", "GH-178"]);
    expect(result.exitCode).toBe(0);
    const data = result.envelope?.data as Record<string, unknown>;
    expect(data).toMatchObject({
      schemaVersion: "delivery.verify-gates.v1",
      changeRef: "GH-178",
      target: "gates",
      overall: "pass",
      summary: { gates: 5, passed: 5, failed: 0, unknown: 0 },
    });
    expect((data.gates as unknown[]).length).toBe(5);
    expect(result.envelope?.error).toBeUndefined();
  });

  test("human mode prints exactly six lines", async () => {
    const result = await runVerify(combinedRuntime(), ["gates", "GH-178"], { json: false });
    const lines = result.stdout.trimEnd().split("\n");
    expect(lines).toHaveLength(6);
    expect(lines[0]).toContain("verify gates GH-178");
    expect(lines[0]).toContain("pass");
  });

  test("change still accepts its grammar", async () => {
    const result = await runVerify(combinedRuntime(), ["change", "GH-178"]);
    expect(result.exitCode).toBe(0);
    expect((result.envelope?.data as { target?: string } | undefined)?.target).toBe("change");
  });
});

describe("TC-VGATES-010 failure preserves five records as five summary lines", () => {
  test("a red CI page fails overall with all five gate lines and no data", async () => {
    const facts = clone(baseFacts());
    facts.checkRuns = {
      ok: true,
      value: {
        items: EXPECTED_JOBS.map((name) =>
          run(name, name === EXPECTED_JOBS[0] ? "failed" : "succeeded"),
        ),
        pageItemCount: 23,
      },
    };
    const result = await runVerify(combinedRuntime({ facts }), ["gates", "GH-178"]);
    expect(result.exitCode).toBe(1);
    expect(errorCode(result)).toBe("verify.gates.failed");
    expect(result.envelope?.data).toBeUndefined();
    const summary = (result.envelope?.error as { summary?: string } | undefined)?.summary ?? "";
    const lines = summary.split("\n");
    expect(lines).toHaveLength(6);
    expect(lines[0]).toContain("result=fail");
    expect(lines[1]).toContain("lifecycle-finalization");
    expect(lines[2]).toContain("ci-green");
    expect(lines[3]).toContain("push-parity");
    expect(lines[4]).toContain("owner-gate");
    expect(lines[5]).toContain("squash-preflight");
  });
});

describe("TC-SPAR-005 the grammar is unchanged by the suite map", () => {
  const throwingMapRuntime = () => {
    const base = combinedRuntime();
    const gates = base.gates;
    if (gates === undefined) throw new Error("missing gates runtime");
    return {
      ...base,
      gates: {
        ...gates,
        readSuiteMap: (): never => {
          throw new Error("the map must not be resolved before grammar acceptance");
        },
      },
    };
  };

  test("a third positional or unknown flag rejects before any map resolution", async () => {
    for (const args of [
      ["gates", "GH-300", "extra"],
      ["gates", "GH-300", "--gate", "ci-green"],
    ]) {
      const result = await runVerify(throwingMapRuntime(), args);
      expect(result.exitCode).toBe(1);
      expect(errorCode(result)).toBe("fallback.invocation");
      expect(result.envelope?.data).toBeUndefined();
    }
  });

  test("the accepted grammar runs normally with the map read", async () => {
    const result = await runVerify(combinedRuntime({ facts: clone(baseFacts()) }), [
      "gates",
      "GH-178",
    ]);
    expect(result.exitCode).toBe(0);
    const name = EXPECTED_JOBS[0] as string;
    expect(name.length).toBeGreaterThan(0);
  });

  test("the command definition declares two positionals and the three verify flags", async () => {
    const { createVerifyCommandDefinition } = await import(
      "../../packages/cli/src/commands/verify"
    );
    const definition = createVerifyCommandDefinition(combinedRuntime());
    expect(definition.positionals?.max).toBe(2);
    // GH-412 R40: `--head` is scoped to `gates` and `gate-run` by the handler;
    // GH-517 API-2 adds the boolean `--quality-gates` recorder flag on `gates`;
    // GH-520 API-4 adds the `--tier` value-taking flag on `gate-run`.
    expect(definition.flags ?? []).toEqual(["--head", "--tier", "--quality-gates"]);
    expect(definition.requiresValue ?? []).toEqual(["--head", "--tier"]);
  });
});

const GATE_RUN_HEAD = "a".repeat(40);
const GATE_RUN_BASE = "b".repeat(40);
const GATE_RUN_PREVIOUS = "c".repeat(40);
const GATE_RUN_FOLDER =
  "doc/changes/2026-12/2026-12-13--GH-520--gate-outcome-reuse-fast-tier-ci-dedupe";
const GATE_RUN_PINS = {
  bunVersion: "1.4.4",
  packageManager: "pnpm@10.0.0",
  lockfileSha: "f".repeat(64),
};
const TIER_DECLARATION = {
  fast: [...FAST_TIER_STEP_IDS],
  full: [...GATE_CHAIN_STEP_IDS],
};

const treeEntry = (path: string): ProductTreeEntry => ({
  path,
  mode: "100644",
  type: "blob",
  blobSha: "d".repeat(40),
});

const HEAD_TREE = [
  treeEntry(`${GATE_RUN_FOLDER}/chg-GH-520-contract.yaml`),
  treeEntry("packages/core/src/index.ts"),
  treeEntry("package.json"),
];
const BASE_TREE = HEAD_TREE;

const currentIdentity = (head = HEAD_TREE, base = BASE_TREE) => ({
  productTreeHash: productTreeIdentity({
    entries: head,
    changeFolder: GATE_RUN_FOLDER,
    changeRef: "GH-520",
  }).digest,
  baseTreeHash: productTreeIdentity({
    entries: base,
    changeFolder: GATE_RUN_FOLDER,
    changeRef: "GH-520",
  }).digest,
  toolchainHash: toolchainIdentity(GATE_RUN_PINS).digest,
});

const gateRunHarness = (recorded: RecordedGateOutcome[]) => {
  const appended: CapsuleProducerRequest[] = [];
  const spawned: (readonly string[])[] = [];
  const outcomes = [...recorded];
  const port: TreeReadPort = {
    readTree: async ({ commitSha }) => {
      const entries =
        commitSha === GATE_RUN_HEAD
          ? HEAD_TREE
          : commitSha === GATE_RUN_BASE
            ? BASE_TREE
            : undefined;
      return entries === undefined
        ? { ok: false, code: "tree.invalid-commit", detail: "absent" }
        : { ok: true, entries, truncated: false };
    },
  };
  const ports: GateRunPorts = {
    readHead: () => GATE_RUN_HEAD,
    readMergeBase: () => GATE_RUN_BASE,
    readTree: port,
    readToolchainPins: () => GATE_RUN_PINS,
    readDirtyPaths: () => [],
    readRecordedOutcomes: () => outcomes,
    readTiers: () => TIER_DECLARATION,
    readEvidencePaths: () => [],
    isCommittedDirectory: () => true,
    changeFolderOf: () => GATE_RUN_FOLDER,
    appendOutcome: {
      append: (request) => {
        appended.push(request);
        const outcome = recordedGateOutcomeOf(request.payload);
        if (outcome !== undefined) outcomes.push(outcome);
        return { ok: true, appended: true, sequence: appended.length, eventKey: request.eventKey };
      },
    },
    spawnStep: (argv) => {
      spawned.push(argv);
      return { exitCode: 0 };
    },
  };
  return { ports, appended, spawned };
};

const greenRecord = (head: string, tier: "fast" | "full", gateSet: string) => ({
  gateSet,
  headSha: head,
  gates: [{ gate: "ts-aggregate", verdict: "pass" as const }],
  tier,
  ...currentIdentity(),
});

describe("TC-05 verify gate-run reuses a green full-tier outcome and appends nothing on a re-run", () => {
  test("an evidence-only head appends exactly one identity-scoped outcome and spawns no step", async () => {
    const harness = gateRunHarness([greenRecord(GATE_RUN_PREVIOUS, "full", GATE_SET_FULL)]);
    const first = await runGateRun({ changeRef: "GH-520", tier: "full" }, harness.ports);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.data.mode).toBe("reuse");
    expect(first.data.appended).toBe(true);
    expect(first.data.reusedFromSha).toBe(GATE_RUN_PREVIOUS);
    expect(first.data.gateSet).toBe(GATE_SET_FULL);
    expect(first.data.productTreeHash).toBe(currentIdentity().productTreeHash);
    expect(harness.spawned).toEqual([]);
    expect(harness.appended).toHaveLength(1);
    const request = harness.appended[0];
    expect(request?.eventKey).toBe(
      capsuleGateIdentityEventKey(GATE_SET_FULL, GATE_RUN_HEAD, currentIdentity()),
    );
    expect(request?.payload).toMatchObject({ tier: "full", reusedFromSha: GATE_RUN_PREVIOUS });

    const second = await runGateRun({ changeRef: "GH-520", tier: "full" }, harness.ports);
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.data.appended).toBe(false);
    expect(harness.appended).toHaveLength(1);
    expect(harness.spawned).toEqual([]);
  });

  test("the mounted grammar accepts gate-run and refuses an unknown tier or a stray --tier", async () => {
    const harness = gateRunHarness([greenRecord(GATE_RUN_PREVIOUS, "full", GATE_SET_FULL)]);
    const runtime = {
      ...combinedRuntime(),
      gateRun: { runGateRun: (request) => runGateRun(request, harness.ports) },
    };
    const accepted = await runVerify(runtime, ["gate-run", "GH-520"]);
    expect(accepted.exitCode).toBe(0);
    const acceptedData = accepted.envelope?.data as { target?: string } | undefined;
    expect(acceptedData?.target).toBe("gate-run");
    const unknownTier = await runVerify(runtime, ["gate-run", "GH-520", "--tier", "slow"]);
    expect(errorCode(unknownTier)).toBe("input.value.rejected");
    const strayTier = await runVerify(runtime, ["gates", "GH-178", "--tier", "fast"]);
    expect(errorCode(strayTier)).toBe("input.value.rejected");
  });
});

describe("TC-05/RFIND-27 a failed tier names the first failing step and appends no green outcome", () => {
  const FAILING_STEP = "check:boundaries";
  const HOST_PATH = "/srv/build/project/worktree";
  const failingPorts = (base: ReturnType<typeof gateRunHarness>): GateRunPorts => {
    const longOutput = `${HOST_PATH}/build.log: first line\n${"x".repeat(3000)}\nEND-OF-TAIL`;
    return {
      ...base.ports,
      spawnStep: (argv) => {
        const declared = GATE_CHAIN_STEP_IDS.find(
          (id) => GATE_STEP_TABLE[id].argv.join(" ") === argv.join(" "),
        );
        return declared === FAILING_STEP ? { exitCode: 3, output: longOutput } : { exitCode: 0 };
      },
    };
  };

  test("the failure report names the step, its argv, its exit and a bounded redacted tail", async () => {
    const base = gateRunHarness([]);
    const ports = failingPorts(base);
    const result = await runGateRun({ changeRef: "GH-520", tier: "full" }, ports);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe("verify.gates.failed");
    expect(result.failingStep?.id).toBe(FAILING_STEP);
    expect(result.failingStep?.argv).toEqual([...GATE_STEP_TABLE[FAILING_STEP].argv]);
    expect(result.failingStep?.exitCode).toBe(3);
    expect(result.failingStep?.outputTail.length).toBeLessThanOrEqual(GATE_RUN_OUTPUT_TAIL_CHARS);
    expect(result.failingStep?.outputTruncated).toBe(true);
    expect(result.failingStep?.outputTail).toContain("END-OF-TAIL");
    expect(result.failingStep?.outputTail).not.toContain(HOST_PATH);
    expect(result.summary).toContain(`step ${FAILING_STEP} exit=3`);
    expect(base.appended).toHaveLength(1);
    const appended = base.appended[0]?.payload.gates as readonly { verdict?: string }[];
    expect(appended.at(-1)?.verdict).toBe("fail");
    expect(appended.at(-1)?.gate).toBe(FAILING_STEP);
    expect(appended.every((gate) => gate.verdict === "pass" || gate.verdict === "fail")).toBe(true);
    expect(appended.every((gate) => gate.verdict === "pass")).toBe(false);
  });

  test("the machine envelope carries the same failing step under error.detail", async () => {
    const runtime = {
      ...combinedRuntime(),
      gateRun: {
        runGateRun: (request: Parameters<typeof runGateRun>[0]) =>
          runGateRun(request, failingPorts(gateRunHarness([]))),
      },
    };
    const result = await runVerify(runtime, ["gate-run", "GH-520"]);
    expect(result.exitCode).toBe(1);
    const envelope = result.envelope as
      | {
          detail?: {
            report?: { failingStep?: { id?: string; exitCode?: number; outputTail?: string } };
          };
        }
      | undefined;
    const error = result.envelope?.error as { code?: string; summary?: string } | undefined;
    // TDR-0027 DP-3: the record-shaped detail is the envelope's declared
    // top-level member; the bounded `report` member carries the failing step.
    expect(error?.code).toBe("verify.gates.failed");
    expect(error?.summary).toContain(`step ${FAILING_STEP} exit=3`);
    expect(envelope?.detail?.report?.failingStep?.id).toBe(FAILING_STEP);
    expect(envelope?.detail?.report?.failingStep?.exitCode).toBe(3);
    expect(envelope?.detail?.report?.failingStep?.outputTail ?? "").not.toContain(HOST_PATH);
  });
});

describe("RFIND-28 a recorded red outcome at the current head is never a false green", () => {
  const redAtHead = {
    ...greenRecord(GATE_RUN_HEAD, "full", GATE_SET_FULL),
    gates: [{ gate: "ts-aggregate", verdict: "fail" }],
  };

  test("the decision answers red and the orchestration reports overall=fail with no spawn or append", async () => {
    const harness = gateRunHarness([redAtHead]);
    const result = await runGateRun({ changeRef: "GH-520", tier: "full" }, harness.ports);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.mode).toBe("reuse");
    expect(result.data.overall).toBe("fail");
    expect(result.data.appended).toBe(false);
    expect(harness.spawned).toEqual([]);
    expect(harness.appended).toEqual([]);
    expect(
      decideGateReuse({
        tier: "full",
        headSha: GATE_RUN_HEAD,
        identity: currentIdentity(),
        dirty: false,
        recorded: [redAtHead],
      }).kind,
    ).toBe("red");
  });

  test("the machine envelope carries the red report at exit 1", async () => {
    const runtime = {
      ...combinedRuntime(),
      gateRun: {
        runGateRun: (request: Parameters<typeof runGateRun>[0]) =>
          runGateRun(request, gateRunHarness([redAtHead]).ports),
      },
    };
    const result = await runVerify(runtime, ["gate-run", "GH-520"]);
    expect(result.exitCode).toBe(1);
    expect((result.envelope?.data as { overall?: string } | undefined)?.overall).toBe("fail");
  });
});

describe("RFIND-30 only product-identity paths make the tree dirty for reuse", () => {
  test("an evidence-only modification in the change folder still reuses", async () => {
    const harness = gateRunHarness([greenRecord(GATE_RUN_PREVIOUS, "full", GATE_SET_FULL)]);
    const ports: GateRunPorts = {
      ...harness.ports,
      readDirtyPaths: () => [`${GATE_RUN_FOLDER}/events.jsonl`],
    };
    const result = await runGateRun({ changeRef: "GH-520", tier: "full" }, ports);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.mode).toBe("reuse");
    expect(result.data.appended).toBe(true);
    expect(harness.spawned).toEqual([]);
  });

  test("a product-identity path makes the tree dirty and runs the tier", async () => {
    const harness = gateRunHarness([greenRecord(GATE_RUN_PREVIOUS, "full", GATE_SET_FULL)]);
    const ports: GateRunPorts = {
      ...harness.ports,
      readDirtyPaths: () => ["packages/core/src/index.ts"],
    };
    const result = await runGateRun({ changeRef: "GH-520", tier: "full" }, ports);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.mode).toBe("run");
    expect(harness.spawned).toHaveLength(GATE_CHAIN_STEP_IDS.length);
  });
});

describe("RFIND-32 the spawn port captures stdout and stderr into the bounded tail", () => {
  const failingPortsWithOutput = (output: string): GateRunPorts => {
    const base = gateRunHarness([]);
    return {
      ...base.ports,
      spawnStep: (argv) => {
        const declared = GATE_CHAIN_STEP_IDS.find(
          (id) => GATE_STEP_TABLE[id].argv.join(" ") === argv.join(" "),
        );
        return declared === "check:boundaries" ? { exitCode: 2, output } : { exitCode: 0 };
      },
    };
  };

  test("a step writing to stdout and stderr surfaces a non-empty bounded tail", async () => {
    const result = await runGateRun(
      { changeRef: "GH-520", tier: "full" },
      failingPortsWithOutput("stdout line\nstderr line\n"),
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    const tail = result.failingStep?.outputTail ?? "";
    expect(tail).toContain("stdout line");
    expect(tail).toContain("stderr line");
    expect(tail.length).toBeLessThanOrEqual(GATE_RUN_OUTPUT_TAIL_CHARS);
  });

  test("a silent failing step reports an empty tail without crashing", async () => {
    const result = await runGateRun(
      { changeRef: "GH-520", tier: "full" },
      failingPortsWithOutput(""),
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failingStep?.outputTail).toBe("");
    expect(result.summary).toContain("(no output)");
  });
});

describe("RFIND-35 the step spawn bound is tier-aware", () => {
  test("fast tier passes the 120 s per-step ceiling and full tier passes no 15-min kill", async () => {
    const seen: { readonly tier: string; readonly timeoutMs: number | undefined }[] = [];
    const base = gateRunHarness([]);
    const ports: GateRunPorts = {
      ...base.ports,
      spawnStep: (_argv, context) => {
        seen.push(context);
        return { exitCode: 0 };
      },
    };
    const fast = await runGateRun({ changeRef: "GH-520", tier: "fast" }, ports);
    expect(fast.ok).toBe(true);
    expect(seen.length).toBe(FAST_TIER_STEP_IDS.length);
    expect(FAST_TIER_STEP_CEILING_MS).toBe(120_000);
    for (const context of seen) {
      expect(context.tier).toBe("fast");
      expect(context.timeoutMs).toBe(FAST_TIER_STEP_CEILING_MS);
    }
    seen.length = 0;
    const full = await runGateRun({ changeRef: "GH-520", tier: "full" }, ports);
    expect(full.ok).toBe(true);
    expect(seen.length).toBe(GATE_CHAIN_STEP_IDS.length);
    for (const context of seen) {
      expect(context.tier).toBe("full");
      expect(context.timeoutMs).toBeUndefined();
      expect(context.timeoutMs).not.toBe(15 * 60 * 1000);
    }
  });
});

describe("RFIND-38 a green gate-run outcome records pass verdicts the workflow guard accepts", () => {
  test("all recorded gates carry pass, and a failing run carries fail on the failing step", async () => {
    const base = gateRunHarness([]);
    const result = await runGateRun({ changeRef: "GH-520", tier: "full" }, base.ports);
    expect(result.ok).toBe(true);
    const appended = base.appended[0]?.payload.gates as readonly {
      readonly gate?: string;
      readonly verdict?: string;
    }[];
    expect(appended.length).toBe(GATE_CHAIN_STEP_IDS.length);
    expect(appended.every((gate) => gate.verdict === "pass")).toBe(true);

    const failing = gateRunHarness([]);
    const failed = await runGateRun(
      { changeRef: "GH-520", tier: "full" },
      {
        ...failing.ports,
        spawnStep: (argv) => {
          const declared = GATE_CHAIN_STEP_IDS.find(
            (id) => GATE_STEP_TABLE[id].argv.join(" ") === argv.join(" "),
          );
          return declared === "typecheck" ? { exitCode: 1 } : { exitCode: 0 };
        },
      },
    );
    expect(failed.ok).toBe(false);
    const failedGates = failing.appended[0]?.payload.gates as readonly {
      readonly gate?: string;
      readonly verdict?: string;
    }[];
    const failingGate = failedGates.find((gate) => gate.gate === "typecheck");
    expect(failingGate?.verdict).toBe("fail");
    expect(
      failedGates.filter((gate) => gate.gate !== "typecheck").every((g) => g.verdict === "pass"),
    ).toBe(true);
  });
});
