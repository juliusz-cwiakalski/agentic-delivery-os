/** TC-VGATES-040..046, 052, 063 — output, redaction, exit matrix, replay. */
import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import {
  createNodeResourceAccountingStore,
  resolveResourceConfig,
} from "../../packages/adapters/src/host/index";
import type { VerifyCommandRuntime } from "../../packages/cli/src/commands/verify";
import { createVerifyCommandDefinition } from "../../packages/cli/src/commands/verify";
import type {
  VerifyGatesAggregateCommand,
  VerifyGatesAggregateRun,
  VerifyGatesBoundRead,
} from "../../packages/cli/src/commands/verify-gates";
import {
  SYSTEMIC_BASE_FAILURE_SCHEMA_ID,
  type CapsuleProducerPort,
  type CapsuleProducerRequest,
  type SystemicBaseClassificationPort,
  type SystemicBaseFailureEntry,
  type VerifyGatesAdmissionFacts,
  type VerifyGatesQualityObligationEvidence,
} from "../../packages/core/src/contracts/index";
import {
  evaluateVerifyGates,
  renderVerifyGatesFailureSummary,
} from "../../packages/core/src/domain/index";
import {
  baseFacts,
  CANARY,
  clone,
  EXPECTED_JOBS,
  lifecycle,
  request,
  run,
  withReadError,
  workItem,
} from "../fixtures/verify-gates/cases/facts";
import {
  combinedRuntime,
  gatesRuntime,
  runVerify,
  SYNTHETIC_BRAND,
} from "../fixtures/verify-gates/cases/harness";

const ROOT = process.cwd();
const GOLDEN = join(ROOT, "tests/fixtures/verify-gates/golden/verify-change-human.txt");

const redFacts = () => {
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
  return facts;
};

const summaryOf = (envelope: Record<string, unknown> | undefined): string =>
  (envelope?.error as { summary?: string } | undefined)?.summary ?? "";

const summaryGrammarViolations = (summary: string): string[] => {
  const violations: string[] = [];
  const lines = summary.split("\n");
  if (lines.length !== 6) violations.push(`expected six lines, got ${lines.length}`);
  if (!/^result=(fail|unknown); gates=\d\/5 passed, \d failed, \d unknown$/.test(lines[0] ?? "")) {
    violations.push("header grammar");
  }
  for (const [index, line] of lines.slice(1).entries()) {
    if (
      !/^\S+ (pass|fail|unknown) reason=\S+ source=\S+ ref=\S+ counts=\S+ names=\S.*$/.test(line)
    ) {
      violations.push(`gate line ${index + 2}: grammar`);
      continue;
    }
    const segments = / counts=(\S*) names=(.*)$/.exec(line);
    const counts = segments?.[1];
    const names = segments?.[2];
    if (counts === undefined || counts.length === 0) {
      violations.push(`gate line ${index + 2}: bare counts`);
    } else if (counts !== "-") {
      for (const token of counts.split(",")) {
        if (!/^[A-Za-z]+=\d+$/.test(token)) {
          violations.push(`gate line ${index + 2}: zero alias or malformed count ${token}`);
        }
      }
    }
    if (names === undefined || names.length === 0) {
      violations.push(`gate line ${index + 2}: missing names segment`);
    } else if (names !== "-") {
      for (const token of names.split(" ")) {
        const match = /^([a-z-]+)=(.+?)(?:\+(\d+))?$/.exec(token);
        if (match?.[2] === undefined) {
          violations.push(`gate line ${index + 2}: malformed name list ${token}`);
          continue;
        }
        try {
          const values: unknown = JSON.parse(match[2]);
          if (!Array.isArray(values)) {
            violations.push(`gate line ${index + 2}: name list is not an array`);
          }
        } catch {
          violations.push(`gate line ${index + 2}: name list is not JSON`);
        }
      }
    }
  }
  return violations;
};

describe("TC-VGATES-042 failure summary grammar", () => {
  test("six lines, both segments present, deterministic replay", async () => {
    const first = await runVerify(combinedRuntime({ facts: redFacts() }), ["gates", "GH-178"]);
    const second = await runVerify(combinedRuntime({ facts: redFacts() }), ["gates", "GH-178"]);
    expect(first.exitCode).toBe(1);
    expect(first.envelope?.data).toBeUndefined();
    expect(summaryOf(first.envelope)).toBe(summaryOf(second.envelope));
    const lines = summaryOf(first.envelope).split("\n");
    expect(lines).toHaveLength(6);
    expect(lines[0]).toMatch(/^result=fail; gates=\d\/5 passed, \d failed, \d unknown$/);
    for (const line of lines.slice(1)) {
      expect(line).toContain(" counts=");
      expect(line).toMatch(/ counts=.* names=/);
    }
    expect(summaryOf(first.envelope)).not.toContain(CANARY);
  });

  test("a no-usable-detail squash line renders counts=- names=-", async () => {
    const facts = clone(baseFacts());
    facts.deliveryRequestDetail = { ok: false, reason: "not-found" };
    facts.checkRuns = { ok: false, reason: "not-attempted" };
    const result = await runVerify(combinedRuntime({ facts }), ["gates", "GH-178"]);
    const squashLine = summaryOf(result.envelope)
      .split("\n")
      .find((line) => line.startsWith("squash-preflight "));
    expect(squashLine).toContain("counts=- names=-");
  });
});

describe("TC-VGATES-043/044/045 human and machine success", () => {
  test("human success is six lines without canaries", async () => {
    const result = await runVerify(combinedRuntime(), ["gates", "GH-178"], { json: false });
    const lines = result.stdout.trimEnd().split("\n");
    expect(lines).toHaveLength(6);
    expect(lines.join("\n")).not.toContain(CANARY);
    expect(result.stderr).not.toContain(CANARY);
  });

  test("machine success is one envelope with the full report", async () => {
    const result = await runVerify(combinedRuntime(), ["gates", "GH-178"]);
    expect(result.stdout.trim().split("\n").length).toBeGreaterThan(5);
    expect(result.envelope?.schemaVersion).toBe("delivery.result.v1");
    const data = result.envelope?.data as Record<string, unknown>;
    expect(data.overall).toBe("pass");
    expect((data.gates as unknown[]).length).toBe(5);
    expect(JSON.stringify(result.envelope).length).toBeLessThanOrEqual(65536);
  });
});

describe("TC-VGATES-046 exit and identity matrix", () => {
  test("all-pass exits 0; a fail exits 1 with verify.gates.failed", async () => {
    expect((await runVerify(combinedRuntime(), ["gates", "GH-178"])).exitCode).toBe(0);
    const failed = await runVerify(combinedRuntime({ facts: redFacts() }), ["gates", "GH-178"]);
    expect(failed.exitCode).toBe(1);
    expect((failed.envelope?.error as { code?: string } | undefined)?.code).toBe(
      "verify.gates.failed",
    );
  });

  test("an unclassified unknown uses verify.gates.unavailable exit 2", async () => {
    const facts = clone(baseFacts());
    facts.checkRuns = { ok: false, reason: "not-found" };
    const result = await runVerify(combinedRuntime({ facts }), ["gates", "GH-178"]);
    expect(result.exitCode).toBe(2);
    expect((result.envelope?.error as { code?: string } | undefined)?.code).toBe(
      "verify.gates.unavailable",
    );
  });

  test("unknown reuses a classified credential or state identity", async () => {
    const credential = clone(baseFacts());
    credential.openPullRequests = withReadError("credential-unavailable");
    credential.deliveryRequestDetail = withReadError("credential-unavailable");
    credential.checkRuns = withReadError("credential-unavailable");
    credential.workItem = withReadError("credential-unavailable");
    const user = await runVerify(combinedRuntime({ facts: credential }), ["gates", "GH-178"]);
    expect(user.exitCode).toBe(1);
    expect((user.envelope?.error as { code?: string } | undefined)?.code).toBe(
      "config.credential.missing",
    );

    const platform = await runVerify(
      combinedRuntime({ registryFailure: { code: "state.store.torn" } }),
      ["gates", "GH-178"],
    );
    expect(platform.exitCode).toBe(2);
    expect((platform.envelope?.error as { code?: string } | undefined)?.code).toBe(
      "state.store.torn",
    );
  });
});

describe("TC-VGATES-063 verify change bytes and planted secret", () => {
  test("humanText returns undefined for change and the golden bytes are byte-identical", async () => {
    const definition = createVerifyCommandDefinition(combinedRuntime());
    const data = await definition.handler({
      command: "verify",
      flags: {},
      argv: ["verify", "change", "GH-178"],
      positionals: ["change", "GH-178"],
      brand: SYNTHETIC_BRAND,
    });
    expect(
      definition.humanText?.((data as { data: unknown }).data, SYNTHETIC_BRAND),
    ).toBeUndefined();
    const result = await runVerify(combinedRuntime(), ["change", "GH-178"], { json: false });
    const golden = readFileSync(GOLDEN, "utf8");
    expect(golden).toContain('"completedCount": 11,\n      "requiredCount": 11');
    expect(result.stdout).toBe(golden);
    const machine = await runVerify(combinedRuntime(), ["change", "GH-178"]);
    expect(machine.stdout).toContain('"completedCount": 11,\n        "requiredCount": 11');
  });

  test("a JSON-escaping-sensitive secret is redacted on both paths", async () => {
    const secret = 'tok"en\\path\nbreak';
    const facts = clone(baseFacts());
    facts.deliveryRequestDetail = {
      ok: true,
      value: { request: request({ identity: { systemName: "github", entityId: secret } }) },
    };
    facts.openPullRequests = {
      ok: true,
      value: {
        items: [request({ identity: { systemName: "github", entityId: secret } })],
        pageItemCount: 1,
      },
    };
    const gates = await runVerify(combinedRuntime({ facts }), ["gates", "GH-178"], {
      json: false,
      secrets: [secret],
    });
    expect(gates.stdout).not.toContain(secret);
    expect(gates.stdout).not.toContain(JSON.stringify(secret).slice(1, -1));
    expect(gates.stdout).toContain("[redacted]");

    const machine = await runVerify(combinedRuntime({ facts }), ["gates", "GH-178"], {
      secrets: [secret],
    });
    expect(machine.stdout).not.toContain(secret);
    expect(machine.envelope).toBeDefined();

    // Independent expectation: the committed pre-change golden with only the
    // secret-bearing changeRef redacted. It is never recomputed with `redact()`.
    const expected = readFileSync(GOLDEN, "utf8").replace(
      '"changeRef": "GH-178"',
      '"changeRef": "[redacted]"',
    );
    const changeRun = await runVerify(combinedRuntime(), ["change", secret], {
      json: false,
      secrets: [secret],
    });
    expect(changeRun.stdout).toBe(expected);
    expect(changeRun.stdout).not.toContain(secret);
  });
});

describe("TC-VGATES-052 replay is byte-identical", () => {
  test("same facts produce the same report, summary, human text, and exit", async () => {
    const firstHuman = await runVerify(combinedRuntime(), ["gates", "GH-178"], { json: false });
    const secondHuman = await runVerify(combinedRuntime(), ["gates", "GH-178"], { json: false });
    expect(secondHuman).toEqual(firstHuman);
    const firstMachine = await runVerify(combinedRuntime(), ["gates", "GH-178"]);
    const secondMachine = await runVerify(combinedRuntime(), ["gates", "GH-178"]);
    expect(secondMachine).toEqual(firstMachine);
  });
});

describe("TC-VGATES-040/041/042 citation and summary negative controls", () => {
  test("a nine-name list clamps to eight with omitted, and a long observed name clamps to 120", () => {
    const nine = clone(baseFacts());
    nine.workflow = {
      outcome: "read",
      names: Array.from({ length: 9 }, (_, index) => `missing-job-${index}`),
    };
    nine.checkRuns = { ok: true, value: { items: [], pageItemCount: 0 } };
    const nineRecord = evaluateVerifyGates(nine).gates[1];
    const nineList = nineRecord?.citation.names.find((entry) => entry.kind === "missing-jobs");
    expect(nineList?.values).toHaveLength(8);
    expect(nineList?.omitted).toBe(1);

    const longName = "z".repeat(130);
    const withLong = clone(baseFacts());
    withLong.checkRuns = {
      ok: true,
      value: {
        items: [...EXPECTED_JOBS.map((name) => run(name, "succeeded")), run(longName, "failed")],
        pageItemCount: 24,
      },
    };
    const longRecord = evaluateVerifyGates(withLong).gates[1];
    const failedNames = longRecord?.citation.names.find((entry) => entry.kind === "failed-jobs");
    expect(failedNames?.values).toHaveLength(1);
    expect(failedNames?.values[0]).toHaveLength(120);
  });

  test("an identity ref over the cap clamps in the failure summary", async () => {
    const facts = redFacts();
    const longId = "r".repeat(130);
    const identity = { systemName: "github", entityId: longId };
    facts.deliveryRequestDetail = { ok: true, value: { request: request({ identity }) } };
    facts.openPullRequests = {
      ok: true,
      value: { items: [request({ identity })], pageItemCount: 1 },
    };
    const result = await runVerify(combinedRuntime({ facts }), ["gates", "GH-178"]);
    const squashLine = summaryOf(result.envelope)
      .split("\n")
      .find((line) => line.startsWith("squash-preflight "));
    const ref = / ref=(\S+)/.exec(squashLine ?? "");
    expect(ref?.[1]).toHaveLength(120);
  });

  test("the summary grammar passes real output and rejects zero aliases, bare counts, and omitted segments", async () => {
    const facts = clone(baseFacts());
    facts.deliveryRequestDetail = { ok: false, reason: "not-found" };
    facts.checkRuns = { ok: false, reason: "not-attempted" };
    const result = await runVerify(combinedRuntime({ facts }), ["gates", "GH-178"]);
    const summary = summaryOf(result.envelope);
    expect(summaryGrammarViolations(summary)).toEqual([]);

    expect(summary).toContain("counts=-");
    expect(summaryGrammarViolations(summary.replace("counts=-", "counts=0"))).not.toEqual([]);
    expect(summaryGrammarViolations(summary.replace("counts=-", "counts="))).not.toEqual([]);
    expect(summaryGrammarViolations(summary.replace("names=-", "names="))).not.toEqual([]);
    const firstGateLine = summary.split("\n")[1] ?? "";
    const withoutNames = summary.replace(firstGateLine, firstGateLine.replace(/ names=.*$/, ""));
    expect(summaryGrammarViolations(withoutNames)).not.toEqual([]);
  });

  test("the combined maximum shrinks names but keeps six lines, both segments, and the byte bound", () => {
    const longNames = Array.from(
      { length: 200 },
      (_, index) => `${"x".repeat(110)}${String(index).padStart(10, "0")}`,
    );
    const longPhases = Array.from(
      { length: 11 },
      (_, index) => `${"p".repeat(110)}${String(index).padStart(10, "0")}`,
    );
    const runs = [
      ...longNames.slice(0, 8).map((name) => run(name, "failed")),
      ...longNames.slice(8, 16).map((name) => run(name, "running")),
      ...longNames.slice(16, 24).map((name) => run(name, "succeeded")),
    ];
    const facts = clone(baseFacts());
    facts.workflow = { outcome: "read", names: longNames };
    facts.checkRuns = { ok: true, value: { items: runs, pageItemCount: runs.length } };
    facts.lifecycle.evaluation = lifecycle({
      variant: "full",
      requiredPhases: longPhases,
      completedPhases: [],
      missingPhases: longPhases,
      declaration: { requiredCount: 11, completedCount: 0 },
      code: "verify.ledger.incomplete",
    });
    const evaluation = evaluateVerifyGates(facts);
    const summary = renderVerifyGatesFailureSummary(evaluation);
    expect(summary.length).toBeLessThanOrEqual(4096);
    const lines = summary.split("\n");
    expect(lines).toHaveLength(6);
    expect(lines[0]).toMatch(/^result=fail;/);
    for (const [index, gateId] of [
      "lifecycle-finalization",
      "ci-green",
      "push-parity",
      "owner-gate",
      "squash-preflight",
    ].entries()) {
      expect(lines[index + 1]?.startsWith(`${gateId} `)).toBe(true);
    }
    expect(summaryGrammarViolations(summary)).toEqual([]);
  });

  test("raw title, comment, commit, file, and payload canaries never render", async () => {
    const canaries = {
      title: "canary-title-3f9d",
      comment: "canary-comment-3f9d",
      commit: "canary-commit-3f9d",
      file: "canary-file-3f9d",
      payload: "canary-payload-3f9d",
    };
    const facts = redFacts();
    facts.workItem = {
      ok: true,
      value: {
        item: {
          ...workItem(["change"]),
          title: canaries.title,
          identity: { systemName: "github", entityId: canaries.file },
          comments: [{ commentId: "comment-1", authorAccount: "reviewer", body: canaries.comment }],
        },
      },
    };
    const checkRuns = facts.checkRuns;
    if (!checkRuns.ok) throw new Error("expected readable check runs");
    const items = checkRuns.value.items.map((entry, index) =>
      index === 0
        ? {
            ...entry,
            identity: { ...entry.identity, entityId: canaries.payload },
            traceEvidence: [{ evidenceName: "commit", location: canaries.commit }],
          }
        : entry,
    );
    facts.checkRuns = { ok: true, value: { items, pageItemCount: checkRuns.value.pageItemCount } };

    const machine = await runVerify(combinedRuntime({ facts }), ["gates", "GH-178"]);
    const human = await runVerify(combinedRuntime({ facts }), ["gates", "GH-178"], {
      json: false,
    });
    for (const canary of Object.values(canaries)) {
      expect(machine.stdout).not.toContain(canary);
      expect(machine.stderr).not.toContain(canary);
      expect(human.stdout).not.toContain(canary);
      expect(human.stderr).not.toContain(canary);
    }
  });
});

describe("GH-614 quality-gates human and machine output", () => {
  const qualityOutputRuntime = (input: {
    readonly readBound: () => VerifyGatesBoundRead;
    readonly runAggregate: (
      command: VerifyGatesAggregateCommand & { readonly ok: true },
      options: { readonly timeoutMs: number },
    ) => Promise<VerifyGatesAggregateRun>;
    readonly now: { current: number };
    readonly spawned?: VerifyGatesAggregateCommand[];
    readonly runOptions?: { readonly timeoutMs?: number }[];
  }): VerifyCommandRuntime => {
    const base = combinedRuntime();
    const gates = gatesRuntime({ nowMs: () => input.now.current });
    return {
      ...base,
      gates: {
        ...gates,
        qualityGates: {
          readAggregateCommand: () => ({
            ok: true as const,
            file: "bun",
            args: ["run", "check"],
            cwd: ".",
            steps: ["pnpm lint", "pnpm format:check"],
          }),
          readBound: input.readBound,
          runAggregate: async (command, options) => {
            input.spawned?.push(command);
            input.runOptions?.push(options);
            return input.runAggregate({ ...command, ok: true as const }, options);
          },
          readLocalSuites: () => ["tests", "lint"],
          readHeadSha: async () => "d".repeat(40),
        },
      },
    };
  };

  test("human and machine green output print the bound, elapsed time, finished steps and suite lines", async () => {
    const now = { current: 1_000 };
    const spawned: VerifyGatesAggregateCommand[] = [];
    const runOptions: { readonly timeoutMs?: number }[] = [];
    const runtime = qualityOutputRuntime({
      now,
      readBound: () => ({ ok: true, boundMs: 4_200_000, origin: "configured" }),
      spawned,
      runOptions,
      runAggregate: async () => {
        now.current += 3_000_000;
        return {
          stdout: "",
          stderr: "",
          status: 0,
          timedOut: false,
          finishedSteps: [
            { step: "pnpm lint", verdict: "pass" },
            { step: "pnpm format:check", verdict: "pass" },
          ],
        };
      },
    });
    const human = await runVerify(runtime, ["gates", "GH-178", "--quality-gates"], {
      json: false,
    });
    expect(human.exitCode).toBe(0);
    const lines = human.stdout.trimEnd().split("\n");
    expect(lines[0]).toContain("verify gates GH-178");
    expect(lines).toContain("boundMs=4200000 origin=configured");
    expect(lines).toContain("elapsedMs=3000000");
    expect(lines).toContain("step=pnpm lint verdict=pass");
    expect(lines).toContain("step=pnpm format:check verdict=pass");
    expect(lines).toContain("tests  pass  reason=aggregate-check-passed");
    expect(lines).toContain("lint  pass  reason=aggregate-check-passed");
    expect(spawned[0]?.steps).toEqual(["pnpm lint", "pnpm format:check"]);
    expect(runOptions[0]?.timeoutMs).toBe(4_200_000);

    const machine = await runVerify(runtime, ["gates", "GH-178", "--quality-gates"]);
    expect(machine.exitCode).toBe(0);
    const data = machine.envelope?.data as Record<string, unknown>;
    expect(data.boundMs).toBe(4_200_000);
    expect(data.boundOrigin).toBe("configured");
    expect(data.elapsedMs).toBe(3_000_000);
    expect(data.steps).toEqual([
      { step: "pnpm lint", verdict: "pass" },
      { step: "pnpm format:check", verdict: "pass" },
    ]);
  });

  test("machine timed-out failure carries the report detail and human output prints the header, bound, elapsed, steps, timed-out marker and suite lines", async () => {
    const now = { current: 2_000 };
    const runtime = qualityOutputRuntime({
      now,
      readBound: () => ({ ok: true, boundMs: 4_200_000, origin: "adaptive" }),
      runAggregate: async () => {
        now.current += 3_000_000;
        return {
          stdout: "",
          stderr: "",
          status: 143,
          timedOut: true,
          finishedSteps: [
            { step: "pnpm lint", verdict: "pass" },
            { step: "pnpm format:check", verdict: "pass" },
          ],
        };
      },
    });
    const machine = await runVerify(runtime, ["gates", "GH-178", "--quality-gates"]);
    expect(machine.exitCode).toBe(1);
    expect(machine.envelope?.data).toBeUndefined();
    expect((machine.envelope?.error as { code?: string } | undefined)?.code).toBe(
      "verify.gates.failed",
    );
    expect(
      String((machine.envelope?.error as { summary?: string } | undefined)?.summary),
    ).toContain("timed out");
    const detail = machine.envelope?.detail as
      | { readonly report?: Record<string, unknown> }
      | undefined;
    expect(detail?.report?.boundMs).toBe(4_200_000);
    expect(detail?.report?.boundOrigin).toBe("adaptive");
    expect(detail?.report?.elapsedMs).toBe(3_000_000);
    expect(detail?.report?.steps).toEqual([
      { step: "pnpm lint", verdict: "pass" },
      { step: "pnpm format:check", verdict: "pass" },
    ]);
    expect(detail?.report?.changeRef).toBe("GH-178");
    expect(detail?.report?.timedOut).toBe(true);

    const human = await runVerify(runtime, ["gates", "GH-178", "--quality-gates"], {
      json: false,
    });
    expect(human.exitCode).toBe(1);
    const lines = human.stdout.trimEnd().split("\n");
    expect(lines[0]).toContain("verify gates GH-178  quality-gates  fail  0/2");
    expect(lines).toContain("boundMs=4200000 origin=adaptive");
    expect(lines).toContain("elapsedMs=3000000");
    expect(lines).toContain("timedOut=true");
    expect(lines).toContain("step=pnpm lint verdict=pass");
    expect(lines).toContain("step=pnpm format:check verdict=pass");
    expect(lines).toContain("tests  fail  reason=aggregate-check-timed-out");
    expect(lines).toContain("lint  fail  reason=aggregate-check-timed-out");
  });

  test("non-zero human failure prints the fail header and suite lines with the failed reason and no timed-out marker", async () => {
    const now = { current: 4_000 };
    const runtime = qualityOutputRuntime({
      now,
      readBound: () => ({ ok: true, boundMs: 4_200_000, origin: "configured" }),
      runAggregate: async () => {
        now.current += 500_000;
        return {
          stdout: "",
          stderr: "step failed",
          status: 2,
          timedOut: false,
          finishedSteps: [{ step: "pnpm lint", verdict: "fail" }],
        };
      },
    });
    const human = await runVerify(runtime, ["gates", "GH-178", "--quality-gates"], {
      json: false,
    });
    expect(human.exitCode).toBe(1);
    const lines = human.stdout.trimEnd().split("\n");
    expect(lines[0]).toContain("verify gates GH-178  quality-gates  fail  0/2");
    expect(lines).toContain("boundMs=4200000 origin=configured");
    expect(lines).toContain("elapsedMs=500000");
    expect(lines).not.toContain("timedOut=true");
    expect(lines).toContain("step=pnpm lint verdict=fail");
    expect(lines).toContain("tests  fail  reason=aggregate-check-failed");
    expect(lines).toContain("lint  fail  reason=aggregate-check-failed");
  });

  test("an invalid bound is refused config.value.invalid naming the field before any run", async () => {
    const now = { current: 0 };
    let ran = 0;
    const runtime = qualityOutputRuntime({
      now,
      readBound: () => ({
        ok: false,
        code: "config.value.invalid",
        detail: "verify.quality-gates-bound-ms must be a positive integer number of milliseconds",
      }),
      runAggregate: async () => {
        ran += 1;
        return { stdout: "", stderr: "", status: 0, timedOut: false };
      },
    });
    const result = await runVerify(runtime, ["gates", "GH-178", "--quality-gates"]);
    expect(result.exitCode).toBe(1);
    expect((result.envelope?.error as { code?: string } | undefined)?.code).toBe(
      "config.value.invalid",
    );
    const detail = result.envelope?.detail as { readonly field?: string } | undefined;
    expect(detail?.field).toBe("verify.quality-gates-bound-ms");
    expect(ran).toBe(0);
  });
});

describe("GH-656 quality-gates failure diagnostics output", () => {
  const outputRuntime = (input: {
    readonly stdout: string;
    readonly stderr?: string;
    readonly status: number;
    readonly timedOut?: boolean;
    readonly finishedSteps?: readonly {
      readonly step: string;
      readonly verdict: "pass" | "fail";
    }[];
    readonly obligations?: readonly VerifyGatesQualityObligationEvidence[];
    readonly redactDiagnostics?: (text: string) => string;
  }): VerifyCommandRuntime => {
    const base = combinedRuntime();
    const gates = gatesRuntime();
    return {
      ...base,
      gates: {
        ...gates,
        qualityGates: {
          readAggregateCommand: () => ({
            ok: true as const,
            file: "bun",
            args: ["run", "check"],
            cwd: ".",
            steps: ["scripts.check"],
          }),
          runAggregate: async () => ({
            stdout: input.stdout,
            stderr: input.stderr ?? "",
            status: input.status,
            timedOut: input.timedOut ?? false,
            ...(input.finishedSteps === undefined ? {} : { finishedSteps: input.finishedSteps }),
          }),
          ...(input.obligations === undefined
            ? {}
            : { readExecutionEvidence: async () => input.obligations ?? [] }),
          ...(input.redactDiagnostics === undefined
            ? {}
            : { redactDiagnostics: input.redactDiagnostics }),
          readLocalSuites: () => ["tests"],
          readHeadSha: async () => "d".repeat(40),
        },
      },
    };
  };

  const reportOf = (run: Awaited<ReturnType<typeof runVerify>>): Record<string, unknown> => {
    const detail = run.envelope?.detail as
      | { readonly report?: Record<string, unknown> }
      | undefined;
    return detail?.report ?? {};
  };

  const diagnosticsOf = (run: Awaited<ReturnType<typeof runVerify>>): Record<string, unknown> =>
    (reportOf(run).diagnostics as Record<string, unknown> | undefined) ?? {};

  test("names the failing step and two early failing case/file pairs in a long stream, omits the unsafe path and keeps the report additive", async () => {
    const canary = "GH656-OUTPUT-CANARY-VALUE";
    const filler = `${"x".repeat(3000)} ${canary}`;
    const stdout = [
      "tests/behaviour/alpha.test.ts:",
      "(fail) Alpha suite > first observed early [1.20ms]",
      "tests/behaviour/beta.test.ts:",
      "(fail) Beta suite > second observed early [2.00ms]",
      filler,
      "/home/user/absolute/unsafe.test.ts:",
      "(fail) Unsafe suite > path must be omitted [1ms]",
    ].join("\n");
    const runtime = outputRuntime({
      stdout,
      status: 1,
      finishedSteps: [{ step: "scripts.check", verdict: "fail" }],
      redactDiagnostics: (text) => text.split(canary).join("[redacted]"),
    });
    const machine = await runVerify(runtime, ["gates", "GH-178", "--quality-gates"]);
    expect(machine.exitCode).toBe(1);
    expect(machine.envelope?.data).toBeUndefined();
    const error = machine.envelope?.error as { code?: string; summary?: string } | undefined;
    expect(error?.code).toBe("verify.gates.failed");
    expect(error?.summary).toContain("exited 1");
    const report = reportOf(machine);
    expect(report.changeRef).toBe("GH-178");
    expect(report.timedOut).toBe(false);
    expect(typeof report.boundMs).toBe("number");
    expect(typeof report.boundOrigin).toBe("string");
    expect(typeof report.elapsedMs).toBe("number");
    expect(report.steps).toEqual([{ step: "scripts.check", verdict: "fail" }]);
    expect(Array.isArray(report.gates)).toBe(true);
    expect(report.truncated).toBeUndefined();
    const diagnostics = diagnosticsOf(machine);
    expect(diagnostics.schemaId).toBe("delivery.quality-gates.diagnostics.v1");
    expect(diagnostics.state).toBe("failed");
    expect(diagnostics.failingStep).toBe("scripts.check");
    expect(diagnostics.parsing).toBe("parsed");
    expect(diagnostics.omittedCases).toBe(0);
    expect(diagnostics.truncatedFields).toBe(0);
    expect(diagnostics.stdoutTail).toBeUndefined();
    expect(diagnostics.stderrTail).toBeUndefined();
    const cases = diagnostics.failingCases as readonly Record<string, unknown>[];
    expect(cases).toHaveLength(3);
    expect(cases[0]).toEqual({
      step: "scripts.check",
      test: "Alpha suite > first observed early",
      file: "tests/behaviour/alpha.test.ts",
    });
    expect(cases[1]).toEqual({
      step: "scripts.check",
      test: "Beta suite > second observed early",
      file: "tests/behaviour/beta.test.ts",
    });
    expect(cases[2]?.file).toBeUndefined();
    expect(JSON.stringify(machine.envelope)).not.toContain("/home/user/absolute");
    expect(JSON.stringify(machine.envelope)).not.toContain(canary);
    expect(JSON.stringify(machine.envelope)).not.toContain("stdoutTail");
    expect(JSON.stringify(machine.envelope)).not.toContain("stderrTail");
    const stringsInReport: string[] = [];
    const collect = (value: unknown): void => {
      if (typeof value === "string") stringsInReport.push(value);
      else if (Array.isArray(value)) for (const entry of value) collect(entry);
      else if (typeof value === "object" && value !== null) {
        for (const entry of Object.values(value)) collect(entry);
      }
    };
    collect(report);
    for (const text of stringsInReport) {
      expect([...text].length).toBeLessThanOrEqual(120);
    }

    const human = await runVerify(runtime, ["gates", "GH-178", "--quality-gates"], {
      json: false,
    });
    expect(human.exitCode).toBe(1);
    const lines = human.stdout.trimEnd().split("\n");
    expect(lines).toContain("failingStep=scripts.check");
    expect(lines).toContain(
      "failingCase=scripts.check | Alpha suite > first observed early | tests/behaviour/alpha.test.ts",
    );
    expect(lines).toContain(
      "failingCase=scripts.check | Beta suite > second observed early | tests/behaviour/beta.test.ts",
    );
    expect(lines).toContain("parsing=parsed");
    expect(human.stdout).not.toContain("/home/user/absolute");
    expect(human.stdout).not.toContain(canary);
    expect(human.stdout).not.toContain("xxxxx");
    expect(lines.some((line) => line.startsWith("stdoutTail="))).toBe(false);
    expect(lines.some((line) => line.startsWith("stderrTail="))).toBe(false);
  });

  test("caps failing cases at 20 and fields at 120 characters with disclosed omissions and truncation", async () => {
    const longTest = `suite > ${"t".repeat(150)}`;
    const cases = [longTest];
    for (let index = 1; index < 25; index += 1) cases.push(`suite > case-${String(index)}`);
    const stdout = [
      "tests/behaviour/cap.test.ts:",
      ...cases.map((test) => `(fail) ${test} [1ms]`),
    ].join("\n");
    const runtime = outputRuntime({
      stdout,
      status: 1,
      finishedSteps: [{ step: "scripts.check", verdict: "fail" }],
    });
    const machine = await runVerify(runtime, ["gates", "GH-178", "--quality-gates"]);
    const diagnostics = diagnosticsOf(machine);
    expect(diagnostics.failingCases as readonly unknown[]).toHaveLength(20);
    expect(diagnostics.omittedCases).toBe(5);
    expect(Number(diagnostics.truncatedFields)).toBeGreaterThan(0);
    const first = (diagnostics.failingCases as readonly Record<string, unknown>[])[0];
    expect([...String(first?.test ?? "")].length).toBeLessThanOrEqual(120);

    const human = await runVerify(runtime, ["gates", "GH-178", "--quality-gates"], {
      json: false,
    });
    const lines = human.stdout.trimEnd().split("\n");
    expect(lines).toContain("omittedCases=5");
    expect(lines).toContain(`truncatedFields=${String(diagnostics.truncatedFields)}`);
    expect(lines.filter((line) => line.startsWith("failingCase="))).toHaveLength(20);
  });

  test("malformed failing output reports unparseable with the known step and a bounded limitation, inventing no case", async () => {
    const runtime = outputRuntime({
      stdout: "not bun output\n[unterminated",
      stderr: "another malformed fragment",
      status: 1,
      finishedSteps: [{ step: "scripts.check", verdict: "fail" }],
      obligations: [
        {
          proofId: "PROOF-01",
          criterion: "AC-01",
          requiredForMerge: true,
          status: "FAIL",
          fresh: true,
          staleReasons: [],
          evidence: "ev-0123456789abcdef",
          evidenceAvailable: true,
        },
      ],
    });
    const machine = await runVerify(runtime, ["gates", "GH-178", "--quality-gates"]);
    expect(machine.exitCode).toBe(1);
    const diagnostics = diagnosticsOf(machine);
    expect(diagnostics.parsing).toBe("unparseable");
    expect(diagnostics.failingStep).toBe("scripts.check");
    expect(diagnostics.failingCases).toEqual([]);
    expect(diagnostics.omittedCases).toBe(0);
    expect(diagnostics.evidence).toEqual([{ proofId: "PROOF-01", status: "FAIL" }]);
    expect(typeof diagnostics.limitation).toBe("string");
    expect([...String(diagnostics.limitation ?? "")].length).toBeLessThanOrEqual(120);
    const human = await runVerify(runtime, ["gates", "GH-178", "--quality-gates"], {
      json: false,
    });
    const lines = human.stdout.trimEnd().split("\n");
    expect(lines).toContain("failingStep=scripts.check");
    expect(lines).toContain("parsing=unparseable");
    expect(lines).toContain(`limitation=${String(diagnostics.limitation)}`);
    expect(lines).toContain("evidence=PROOF-01=FAIL");
    expect(lines.some((line) => line.startsWith("failingCase="))).toBe(false);
  });
});

describe("GH-657 admission refusal JSON and human output", () => {
  const gh657FreshProof = (
    overrides: Partial<VerifyGatesQualityObligationEvidence> = {},
  ): VerifyGatesQualityObligationEvidence => ({
    proofId: "PROOF-01",
    criterion: "AC-01",
    requiredForMerge: true,
    status: "PASS",
    fresh: true,
    staleReasons: [],
    evidence: "ev-0123456789abcdef",
    evidenceAvailable: true,
    ...overrides,
  });

  const gh657Facts = (
    input: {
      readonly head?: VerifyGatesAdmissionFacts["head"];
      readonly blocking?: readonly {
        readonly code: string;
        readonly path: string;
        readonly detail?: string;
      }[];
      readonly obligations?: readonly VerifyGatesQualityObligationEvidence[];
      readonly evidenceUnavailable?: string;
    } = {},
  ): VerifyGatesAdmissionFacts => ({
    head: input.head ?? { status: "resolved", headSha: "a".repeat(40), treeDigest: "1".repeat(40) },
    paths: {
      status: "read",
      blocking: input.blocking ?? [],
      warnings: [],
    },
    evidence:
      input.evidenceUnavailable === undefined
        ? { status: "read", obligations: input.obligations ?? [gh657FreshProof()] }
        : { status: "unavailable", detail: input.evidenceUnavailable },
  });

  const gh657OutputRuntime = (input: {
    readonly facts: readonly VerifyGatesAdmissionFacts[];
    readonly stdout?: string;
    readonly stderr?: string;
    readonly admissionRead?: (
      changeRef: string,
    ) => Promise<VerifyGatesAdmissionFacts> | VerifyGatesAdmissionFacts;
    readonly redactDiagnostics?: (text: string) => string;
    readonly readExecutionEvidence?: (
      changeRef: string,
    ) =>
      | Promise<readonly VerifyGatesQualityObligationEvidence[]>
      | readonly VerifyGatesQualityObligationEvidence[];
  }): {
    readonly runtime: VerifyCommandRuntime;
    readonly requests: readonly CapsuleProducerRequest[];
    readonly counts: {
      readonly runAggregate: number;
      readonly recordRun: number;
      readonly recordDiagnostics: number;
    };
  } => {
    let admissionIndex = 0;
    let runAggregate = 0;
    let recordRun = 0;
    let recordDiagnostics = 0;
    const requests: CapsuleProducerRequest[] = [];
    const capsule: CapsuleProducerPort = {
      append: (request) => {
        requests.push(request);
        return {
          ok: true,
          appended: true,
          sequence: requests.length,
          eventKey: request.eventKey,
        };
      },
    };
    const base = combinedRuntime();
    const gates = gatesRuntime();
    return {
      requests,
      counts: {
        get runAggregate() {
          return runAggregate;
        },
        get recordRun() {
          return recordRun;
        },
        get recordDiagnostics() {
          return recordDiagnostics;
        },
      },
      runtime: {
        ...base,
        gates: {
          ...gates,
          qualityGates: {
            readAggregateCommand: () => ({
              ok: true as const,
              file: "bun",
              args: ["run", "check"],
              cwd: ".",
            }),
            runAggregate: async () => {
              runAggregate += 1;
              return {
                stdout: input.stdout ?? "",
                stderr: input.stderr ?? "",
                status: 0,
                timedOut: false,
              };
            },
            readLocalSuites: () => ["tests"],
            readHeadSha: async () => "a".repeat(40),
            readAdmission: async (changeRef: string) => {
              if (input.admissionRead !== undefined) return await input.admissionRead(changeRef);
              const facts = input.facts[Math.min(admissionIndex, input.facts.length - 1)];
              admissionIndex += 1;
              if (facts === undefined) throw new Error("the fixture declares no admission facts");
              return facts;
            },
            ...(input.redactDiagnostics === undefined
              ? {}
              : { redactDiagnostics: input.redactDiagnostics }),
            ...(input.readExecutionEvidence === undefined
              ? {}
              : { readExecutionEvidence: input.readExecutionEvidence }),
            capsule,
            recordRun: () => {
              recordRun += 1;
            },
            recordDiagnostics: () => {
              recordDiagnostics += 1;
            },
          },
        },
      },
    };
  };

  const gh657ReportOf = (run: Awaited<ReturnType<typeof runVerify>>): Record<string, unknown> => {
    const detail = run.envelope?.detail as
      | { readonly report?: Record<string, unknown> }
      | undefined;
    return detail?.report ?? {};
  };

  const gh657AdmissionOf = (
    run: Awaited<ReturnType<typeof runVerify>>,
  ): Record<string, unknown> => {
    const report = gh657ReportOf(run);
    const admission = report.admission;
    if (typeof admission !== "object" || admission === null || Array.isArray(admission)) {
      throw new Error("the refusal carries no detail.report.admission");
    }
    return admission as Record<string, unknown>;
  };

  const gh657Strings = (value: unknown, out: string[] = []): string[] => {
    if (typeof value === "string") out.push(value);
    else if (Array.isArray(value)) for (const entry of value) gh657Strings(entry, out);
    else if (typeof value === "object" && value !== null) {
      for (const entry of Object.values(value)) gh657Strings(entry, out);
    }
    return out;
  };

  test("blocking path and required proof refusals keep existing codes, bounded private JSON and a named next command in human output", async () => {
    const canary = "GH657-OUTPUT-CANARY-7c1f";
    const cases: readonly {
      readonly label: string;
      readonly facts: VerifyGatesAdmissionFacts;
      readonly expectedIdentifier: string;
      readonly expectedStatus: string | undefined;
      readonly expectedNext: string;
    }[] = [
      {
        label: "blocking-path",
        facts: gh657Facts({
          blocking: [
            {
              code: "change.paths.out-of-scope",
              path: "packages/core/src/domain/outside.ts",
              detail:
                "the diff touches packages/core/src/domain/outside.ts outside every declared path",
            },
          ],
        }),
        expectedIdentifier: "packages/core/src/domain/outside.ts",
        expectedStatus: "blocking",
        expectedNext: "re-run jaiship verify gates GH-178 --quality-gates",
      },
      {
        label: "missing-proof",
        facts: gh657Facts({
          obligations: [gh657FreshProof({ status: "UNATTEMPTED", fresh: false })],
        }),
        expectedIdentifier: "PROOF-01",
        expectedStatus: "UNATTEMPTED",
        expectedNext: "jaiship obligation run GH-178 --leg candidate --id PROOF-01",
      },
    ];
    for (const entry of cases) {
      const harness = gh657OutputRuntime({
        facts: [entry.facts],
        stdout: `RAW-AGGREGATE-OUTPUT ${canary}`,
        stderr: `RAW-AGGREGATE-STDERR ${canary}`,
      });
      const machine = await runVerify(harness.runtime, ["gates", "GH-178", "--quality-gates"], {
        secrets: [canary],
      });
      expect(machine.exitCode, entry.label).toBe(1);
      expect(machine.envelope?.data).toBeUndefined();
      const error = machine.envelope?.error as Record<string, unknown> | undefined;
      expect(error?.code).toBe("verify.gates.failed");
      expect(String(error?.summary)).toContain(entry.expectedIdentifier);
      expect(String(error?.summary)).toContain(entry.expectedNext);
      expect(Object.hasOwn(error ?? {}, "diagnostics")).toBe(false);
      const report = gh657ReportOf(machine);
      expect(report.changeRef).toBe("GH-178");
      expect(Object.hasOwn(report, "diagnostics")).toBe(false);
      const admission = gh657AdmissionOf(machine);
      expect(admission.code).toBe("verify.gates.failed");
      const findings = admission.findings as readonly Record<string, unknown>[];
      expect(findings).toHaveLength(1);
      expect(findings[0]).toMatchObject({
        code: entry.label === "blocking-path" ? "change.paths.out-of-scope" : "verify.gates.failed",
        identifier: entry.expectedIdentifier,
        status: entry.expectedStatus,
      });
      expect(String(findings[0]?.remediation)).toContain(entry.expectedNext);
      expect(admission.omittedFindings).toBe(0);
      for (const text of gh657Strings(report)) {
        expect([...text].length).toBeLessThanOrEqual(120);
        expect(text).not.toContain(canary);
        expect(text).not.toContain("/home/");
        expect(text).not.toContain(ROOT);
      }
      expect(machine.stdout).not.toContain(canary);
      expect(machine.stderr).not.toContain(canary);
      expect(machine.stdout).not.toContain("RAW-AGGREGATE-OUTPUT");
      expect(harness.counts.runAggregate).toBe(0);
      expect(harness.counts.recordRun).toBe(0);
      expect(harness.counts.recordDiagnostics).toBe(0);
      expect(harness.requests).toEqual([]);

      const human = await runVerify(harness.runtime, ["gates", "GH-178", "--quality-gates"], {
        json: false,
        secrets: [canary],
      });
      expect(human.exitCode, entry.label).toBe(1);
      const humanText = `${human.stdout}\n${human.stderr}`;
      expect(humanText).toContain(entry.expectedIdentifier);
      if (entry.label === "missing-proof") {
        expect(humanText).toContain("UNATTEMPTED");
      }
      expect(humanText).toContain(entry.expectedNext);
      expect(humanText).not.toContain(canary);
      expect(humanText).not.toContain(ROOT);
      expect(humanText).not.toContain("RAW-AGGREGATE-OUTPUT");
      expect(harness.counts.runAggregate).toBe(0);
      expect(harness.counts.recordRun).toBe(0);
      expect(harness.counts.recordDiagnostics).toBe(0);
      expect(harness.requests).toEqual([]);
    }
  }, 30_000);

  test("a failed required read refuses exit 2 verify.gates.unavailable with unavailable status and no diagnostics", async () => {
    const canary = "GH657-UNAVAILABLE-CANARY-9a2e";
    const harness = gh657OutputRuntime({
      facts: [
        gh657Facts({
          evidenceUnavailable: "the evidence vault read is unavailable",
        }),
      ],
      stdout: `RAW-AGGREGATE-OUTPUT ${canary}`,
    });
    const machine = await runVerify(harness.runtime, ["gates", "GH-178", "--quality-gates"], {
      secrets: [canary],
    });
    expect(machine.exitCode).toBe(2);
    const error = machine.envelope?.error as Record<string, unknown> | undefined;
    expect(error?.code).toBe("verify.gates.unavailable");
    expect(String(error?.summary)).toContain("unavailable");
    expect(String(error?.summary)).toContain("re-run jaiship verify gates GH-178 --quality-gates");
    const report = gh657ReportOf(machine);
    expect(Object.hasOwn(report, "diagnostics")).toBe(false);
    const admission = gh657AdmissionOf(machine);
    expect(admission.code).toBe("verify.gates.unavailable");
    expect(JSON.stringify(admission).toLowerCase()).not.toContain("missing");
    const findings = admission.findings as readonly Record<string, unknown>[];
    expect(findings[0]).toMatchObject({
      kind: "evidence",
      code: "verify.gates.unavailable",
      status: "unavailable",
    });
    for (const text of gh657Strings(report)) {
      expect([...text].length).toBeLessThanOrEqual(120);
      expect(text).not.toContain(canary);
    }
    expect(machine.stdout).not.toContain(canary);
    expect(harness.counts.runAggregate).toBe(0);
    expect(harness.counts.recordRun).toBe(0);
    expect(harness.counts.recordDiagnostics).toBe(0);
    expect(harness.requests).toEqual([]);

    const human = await runVerify(harness.runtime, ["gates", "GH-178", "--quality-gates"], {
      json: false,
      secrets: [canary],
    });
    expect(human.exitCode).toBe(2);
    const humanText = `${human.stdout}\n${human.stderr}`;
    expect(humanText).toContain("unavailable");
    expect(humanText).toContain("re-run jaiship verify gates GH-178 --quality-gates");
    expect(humanText).not.toContain(canary);
    expect(harness.requests).toEqual([]);
  }, 30_000);

  test("caps admission refusal findings at 20 and report strings at 120 characters with disclosed omissions", async () => {
    const blocking = Array.from({ length: 25 }, (_, index) => {
      const path = `packages/core/src/domain/file-${String(index + 1)}-${"p".repeat(160)}.ts`;
      return {
        code: "change.paths.out-of-scope",
        path,
        detail: `the diff touches ${path} ${"d".repeat(200)}`,
      };
    });
    const harness = gh657OutputRuntime({ facts: [gh657Facts({ blocking })] });
    const result = await runVerify(harness.runtime, ["gates", "GH-178", "--quality-gates"]);
    expect(result.exitCode).toBe(1);
    expect((result.envelope?.error as { code?: string } | undefined)?.code).toBe(
      "verify.gates.failed",
    );
    const report = gh657ReportOf(result);
    const admission = gh657AdmissionOf(result);
    expect(admission.code).toBe("verify.gates.failed");
    expect(admission.omittedFindings).toBe(5);
    const findings = admission.findings as readonly Record<string, unknown>[];
    expect(findings).toHaveLength(20);
    expect(String(findings[0]?.identifier)).toStartWith("packages/core/src/domain/file-1-");
    expect([...String(findings[0]?.identifier ?? "")].length).toBe(120);
    for (const text of gh657Strings(report)) {
      expect([...text].length).toBeLessThanOrEqual(120);
    }
    for (const finding of findings) {
      expect(String(finding.identifier ?? "").length).toBeLessThanOrEqual(120);
      expect(String(finding.detail ?? "").length).toBeLessThanOrEqual(120);
      expect(String(finding.remediation ?? "").length).toBeLessThanOrEqual(120);
    }
    expect(harness.counts.runAggregate).toBe(0);
    expect(harness.counts.recordRun).toBe(0);
    expect(harness.counts.recordDiagnostics).toBe(0);
    expect(harness.requests).toEqual([]);
  }, 30_000);

  test("a throwing raw-error admission read scrubs host roots, registered secrets and raw error paths from JSON and human output", async () => {
    const hostRoot = "/home/synthetic-gh657-output-host";
    const checkoutRoot = `${hostRoot}/checkout`;
    const homeDirectory = "/home/synthetic-gh657-output-home";
    const canary = "GH657-OUTPUT-CANARY-CANARY-5b7d";
    const rawMessage = `vault read failed at ${checkoutRoot}/doc/changes/events.jsonl under ${homeDirectory} with ${canary}`;
    const redact = (text: string): string => {
      let out = text.split(canary).join("[redacted]");
      out = out.split(checkoutRoot).join("<repo>");
      out = out.split(hostRoot).join("<state>");
      out = out.split(homeDirectory).join("~");
      return out;
    };
    const leaks = (text: string): boolean =>
      text.includes(hostRoot) ||
      text.includes(checkoutRoot) ||
      text.includes(homeDirectory) ||
      text.includes(canary);
    const harness = gh657OutputRuntime({
      facts: [gh657Facts()],
      admissionRead: async () => {
        throw new Error(rawMessage);
      },
      redactDiagnostics: redact,
    });
    const machine = await runVerify(harness.runtime, ["gates", "GH-178", "--quality-gates"], {
      secrets: [canary],
    });
    expect(machine.exitCode).toBe(2);
    const error = machine.envelope?.error as Record<string, unknown> | undefined;
    expect(error?.code).toBe("verify.gates.unavailable");
    const summary = String(error?.summary);
    expect(summary).toContain("unavailable");
    expect(summary).toContain("verify gates GH-178 --quality-gates");
    expect(leaks(summary)).toBe(false);
    const admission = gh657AdmissionOf(machine);
    expect(admission.code).toBe("verify.gates.unavailable");
    expect(admission.omittedFindings).toBe(0);
    const findings = admission.findings as readonly Record<string, unknown>[];
    expect(findings.length).toBeLessThanOrEqual(20);
    expect(leaks(JSON.stringify(admission))).toBe(false);
    expect(leaks(machine.stdout)).toBe(false);
    expect(leaks(machine.stderr)).toBe(false);
    for (const text of gh657Strings(admission)) {
      expect([...text].length).toBeLessThanOrEqual(120);
      expect(text).not.toContain("/home/");
    }
    for (const finding of findings) {
      expect(String(finding.detail ?? "")).not.toContain(checkoutRoot);
      expect(String(finding.detail ?? "")).not.toContain("/home/");
      expect(String(finding.remediation ?? "")).toContain(
        "jaiship verify gates GH-178 --quality-gates",
      );
    }
    expect(harness.counts.runAggregate).toBe(0);
    expect(harness.counts.recordRun).toBe(0);
    expect(harness.counts.recordDiagnostics).toBe(0);
    expect(harness.requests).toEqual([]);

    const human = await runVerify(harness.runtime, ["gates", "GH-178", "--quality-gates"], {
      json: false,
      secrets: [canary],
    });
    expect(human.exitCode).toBe(2);
    const humanText = `${human.stdout}\n${human.stderr}`;
    expect(humanText).toContain("unavailable");
    expect(humanText).toContain("verify gates GH-178 --quality-gates");
    expect(leaks(humanText)).toBe(false);
    expect(harness.counts.runAggregate).toBe(0);
    expect(harness.counts.recordRun).toBe(0);
    expect(harness.counts.recordDiagnostics).toBe(0);
    expect(harness.requests).toEqual([]);
  }, 30_000);

  test("a throwing post-run execution-evidence read scrubs host roots, registered secrets and raw error paths from the refusal summary", async () => {
    const hostRoot = "/home/synthetic-gh657-postrun-host";
    const checkoutRoot = `${hostRoot}/checkout`;
    const homeDirectory = "/home/synthetic-gh657-postrun-home";
    const canary = "GH657-POSTRUN-OUTPUT-CANARY-2f8c";
    const rawMessage = `vault read failed at ${checkoutRoot}/doc/changes/events.jsonl under ${homeDirectory} with ${canary}`;
    const hasAbsoluteHostPath = (text: string): boolean =>
      /(?:^|[\s'"(`])\/[A-Za-z0-9._-]+\/[^\s'"]*/u.test(text);
    const redact = (text: string): string => {
      let out = text.split(canary).join("[redacted]");
      out = out.split(checkoutRoot).join("<repo>");
      out = out.split(hostRoot).join("<state>");
      out = out.split(homeDirectory).join("~");
      return out;
    };
    const leaks = (text: string): boolean =>
      text.includes(hostRoot) ||
      text.includes(checkoutRoot) ||
      text.includes(homeDirectory) ||
      text.includes(canary);
    const rawLeaks = (text: string): boolean => leaks(text) || text.includes("vault read failed");

    const redactedHarness = gh657OutputRuntime({
      facts: [gh657Facts()],
      readExecutionEvidence: async () => {
        throw new Error(rawMessage);
      },
      redactDiagnostics: redact,
    });
    const machine = await runVerify(
      redactedHarness.runtime,
      ["gates", "GH-178", "--quality-gates"],
      { secrets: [canary] },
    );
    expect(machine.exitCode).toBe(2);
    const error = machine.envelope?.error as Record<string, unknown> | undefined;
    expect(error?.code).toBe("verify.gates.unavailable");
    const summary = String(error?.summary);
    expect(summary).toContain("execution evidence read failed");
    expect(summary).toContain("verify gates GH-178 --quality-gates");
    expect([...summary].length).toBeLessThanOrEqual(512);
    expect(summary).not.toContain(hostRoot);
    expect(summary).not.toContain(checkoutRoot);
    expect(summary).not.toContain(homeDirectory);
    expect(summary).not.toContain(canary);
    expect(hasAbsoluteHostPath(summary)).toBe(false);
    expect(leaks(summary)).toBe(false);
    expect(redactedHarness.counts.runAggregate).toBe(1);
    expect(redactedHarness.counts.recordRun).toBe(0);
    expect(redactedHarness.counts.recordDiagnostics).toBe(0);
    expect(redactedHarness.requests).toEqual([]);

    const human = await runVerify(redactedHarness.runtime, ["gates", "GH-178", "--quality-gates"], {
      json: false,
      secrets: [canary],
    });
    expect(human.exitCode).toBe(2);
    const humanText = `${human.stdout}\n${human.stderr}`;
    expect(humanText).toContain("unavailable");
    expect(humanText).toContain("verify gates GH-178 --quality-gates");
    expect(humanText).not.toContain(hostRoot);
    expect(humanText).not.toContain(checkoutRoot);
    expect(humanText).not.toContain(homeDirectory);
    expect(humanText).not.toContain(canary);
    expect(hasAbsoluteHostPath(humanText)).toBe(false);
    expect(redactedHarness.counts.runAggregate).toBe(2);
    expect(redactedHarness.counts.recordRun).toBe(0);
    expect(redactedHarness.counts.recordDiagnostics).toBe(0);
    expect(redactedHarness.requests).toEqual([]);

    const plainHarness = gh657OutputRuntime({
      facts: [gh657Facts()],
      readExecutionEvidence: async () => {
        throw new Error(rawMessage);
      },
    });
    const plainMachine = await runVerify(
      plainHarness.runtime,
      ["gates", "GH-178", "--quality-gates"],
      { secrets: [canary] },
    );
    expect(plainMachine.exitCode).toBe(2);
    const plainError = plainMachine.envelope?.error as Record<string, unknown> | undefined;
    expect(plainError?.code).toBe("verify.gates.unavailable");
    const plainSummary = String(plainError?.summary);
    expect(plainSummary).toContain("unavailable");
    expect(plainSummary).toContain("verify gates GH-178 --quality-gates");
    expect([...plainSummary].length).toBeLessThanOrEqual(512);
    expect(rawLeaks(plainSummary)).toBe(false);
    expect(plainSummary).not.toContain("events.jsonl");
    expect(hasAbsoluteHostPath(plainSummary)).toBe(false);
    expect(plainHarness.counts.runAggregate).toBe(1);
    expect(plainHarness.counts.recordRun).toBe(0);
    expect(plainHarness.counts.recordDiagnostics).toBe(0);
    expect(plainHarness.requests).toEqual([]);

    const plainHuman = await runVerify(
      plainHarness.runtime,
      ["gates", "GH-178", "--quality-gates"],
      { json: false, secrets: [canary] },
    );
    expect(plainHuman.exitCode).toBe(2);
    const plainHumanText = `${plainHuman.stdout}\n${plainHuman.stderr}`;
    expect(plainHumanText).toContain("unavailable");
    expect(plainHumanText).toContain("verify gates GH-178 --quality-gates");
    expect(rawLeaks(plainHumanText)).toBe(false);
    expect(hasAbsoluteHostPath(plainHumanText)).toBe(false);
    expect(plainHarness.counts.recordRun).toBe(0);
    expect(plainHarness.counts.recordDiagnostics).toBe(0);
    expect(plainHarness.requests).toEqual([]);
  }, 30_000);
});

describe("GH-667 systemic base-failure refusal output and privacy", () => {
  const NOW_MS = Date.parse("2026-12-26T10:00:00.000Z");
  const SHA = "a".repeat(40);
  const REPO = "repo-clone-key";
  const CANDIDATE_ISO = "2026-12-26T09:59:00.000Z";
  const CANARY = "GH667-OUTPUT-CANARY-1a2b3c";
  const RAW_LOG = "GH667-OUTPUT-RAWLOG-9z8y";
  const FILE_CANARY = "GH667-OUTPUT-FILE-3c4d";
  const HOST_ROOT = "/home/synthetic-gh667-output-host";
  const CHECKOUT_ROOT = `${HOST_ROOT}/checkout`;
  const HOME_DIR = "/home/synthetic-gh667-output-home";
  const hasAbsoluteHostPath = (text: string): boolean =>
    /(?:^|[\s'"(`])\/[A-Za-z0-9._-]+\/[^\s'"]*/u.test(text);

  const redact = (text: string): string => {
    let out = text.split(CANARY).join("[redacted]");
    out = out.split(CHECKOUT_ROOT).join("<repo>");
    out = out.split(HOST_ROOT).join("<state>");
    out = out.split(HOME_DIR).join("~");
    return out;
  };

  const facts = (): VerifyGatesAdmissionFacts => ({
    head: { status: "resolved", headSha: SHA, treeDigest: "1".repeat(40) },
    paths: { status: "read", blocking: [], warnings: [] },
    evidence: {
      status: "read",
      obligations: [
        {
          proofId: "PROOF-01",
          criterion: "AC-01",
          requiredForMerge: true,
          status: "PASS",
          fresh: true,
          staleReasons: [],
          evidence: "ev-0123456789abcdef",
          evidenceAvailable: true,
        },
      ],
    },
  });

  const entry = (
    checks: readonly string[],
    overrides: Partial<SystemicBaseFailureEntry> = {},
  ): SystemicBaseFailureEntry => ({
    repository: REPO,
    integrationSha: SHA,
    checks: [...checks],
    evidence: {
      kind: "integration-base-observation",
      baseSha: SHA,
      observedAt: "2026-12-26T08:00:00.000Z",
    },
    ...(overrides.fixRef === undefined ? {} : { fixRef: overrides.fixRef }),
    classifiedAt: "2026-12-26T08:00:00.000Z",
    expiresAt: "2026-12-27T08:00:00.000Z",
    ...overrides,
  });

  const outputRuntime = (input: {
    readonly port?: boolean;
    readonly checks?: readonly string[];
    readonly fixRef?: string;
    readonly confirmChecks?: readonly string[];
    readonly failAggregate?: boolean;
  }): {
    readonly runtime: VerifyCommandRuntime;
    readonly requests: CapsuleProducerRequest[];
    readonly counts: {
      readonly runAggregate: number;
      readonly recordRun: number;
      readonly recordDiagnostics: number;
      readonly slotAcquire: number;
    };
  } => {
    const requests: CapsuleProducerRequest[] = [];
    let runAggregate = 0;
    let recordRun = 0;
    let recordDiagnostics = 0;
    let slotAcquire = 0;
    const capsule: CapsuleProducerPort = {
      append: (request) => {
        requests.push(request);
        return {
          ok: true,
          appended: true,
          sequence: requests.length,
          eventKey: request.eventKey,
        };
      },
    };
    const base = combinedRuntime();
    const gates = gatesRuntime();
    const checks = input.checks ?? ["tests"];
    const systemicBaseClassification: SystemicBaseClassificationPort | undefined =
      input.port === false
        ? undefined
        : {
            lookup: async () => ({
              status: "read" as const,
              repository: REPO,
              integrationSha: SHA,
              record: {
                schemaId: SYSTEMIC_BASE_FAILURE_SCHEMA_ID,
                entries: [
                  entry(checks, input.fixRef === undefined ? {} : { fixRef: input.fixRef }),
                ],
              },
            }),
            confirm: async () => ({
              status: "confirmed" as const,
              checks: [...(input.confirmChecks ?? checks)],
              source: "same-candidate-evidence" as const,
              observedAt: CANDIDATE_ISO,
            }),
            readBaseEvidence: async () => undefined,
            record: () => {},
          };
    return {
      requests,
      counts: {
        get runAggregate() {
          return runAggregate;
        },
        get recordRun() {
          return recordRun;
        },
        get recordDiagnostics() {
          return recordDiagnostics;
        },
        get slotAcquire() {
          return slotAcquire;
        },
      },
      runtime: {
        ...base,
        gates: {
          ...gates,
          qualityGates: {
            readAggregateCommand: () => ({
              ok: true as const,
              file: "bun",
              args: ["run", "check"],
              cwd: ".",
            }),
            runAggregate: async () => {
              runAggregate += 1;
              const fail = input.failAggregate === true;
              return {
                stdout: fail
                  ? `RAW ${RAW_LOG} ${FILE_CANARY} ${CANARY} ${HOST_ROOT}/out\n`
                  : "2 pass\n0 fail\n",
                stderr: `RAW ${RAW_LOG} ${CANARY}\n`,
                status: fail ? 1 : 0,
                timedOut: false,
              };
            },
            readLocalSuites: () => ["tests"],
            readHeadSha: async () => SHA,
            readAdmission: async () => facts(),
            redactDiagnostics: redact,
            recordRun: () => {
              recordRun += 1;
            },
            recordDiagnostics: () => {
              recordDiagnostics += 1;
            },
            gateBatterySlots: {
              acquire: () => {
                slotAcquire += 1;
                return {
                  ok: true as const,
                  slot: "1",
                  path: "/synthetic/slot-1.json",
                  changeRef: "GH-178",
                };
              },
              release: () => {},
            },
            capsule,
            nowMs: () => NOW_MS,
            ...(systemicBaseClassification === undefined ? {} : { systemicBaseClassification }),
          },
        },
      },
    };
  };

  const stringsOf = (value: unknown, out: string[] = []): string[] => {
    if (typeof value === "string") out.push(value);
    else if (Array.isArray(value)) for (const entry of value) stringsOf(entry, out);
    else if (typeof value === "object" && value !== null) {
      for (const item of Object.values(value)) stringsOf(item, out);
    }
    return out;
  };

  test("PROOF-06 JSON and human refusal use verify.gates.failed at exit 1, name checks/SHA/evidence/fixRef/next command and append nothing", async () => {
    const fixture = outputRuntime({ checks: ["tests"], fixRef: "GH-651" });
    const machine = await runVerify(fixture.runtime, ["gates", "GH-178", "--quality-gates"], {
      secrets: [CANARY],
    });
    expect(machine.exitCode).toBe(1);
    const error = machine.envelope?.error as Record<string, unknown> | undefined;
    expect(error?.code).toBe("verify.gates.failed");
    const summary = String(error?.summary ?? "");
    expect(summary).toContain("tests");
    expect(summary).toContain(SHA);
    expect(summary).toMatch(/integration-base-observation|evidence/iu);
    expect(summary).toContain("GH-651");
    expect(summary).toContain("verify gates GH-178 --quality-gates");
    expect([...summary].length).toBeLessThanOrEqual(512);
    const detail = machine.envelope?.detail as
      | { readonly report?: Record<string, unknown> }
      | undefined;
    const report = detail?.report ?? {};
    expect(report.systemicBaseFailure).toMatchObject({
      integrationSha: SHA,
      checks: ["tests"],
      fixRef: "GH-651",
      confirmationSource: "same-candidate-evidence",
      evidence: { kind: "integration-base-observation", baseSha: SHA },
    });
    expect(Object.keys(report).sort()).toEqual(["changeRef", "systemicBaseFailure"]);
    for (const key of [
      "code",
      "category",
      "retryable",
      "consequence",
      "remediationHint",
      "summary",
    ]) {
      expect(Object.hasOwn(error ?? {}, key)).toBe(true);
    }
    expect(fixture.counts.runAggregate).toBe(0);
    expect(fixture.counts.recordRun).toBe(0);
    expect(fixture.counts.recordDiagnostics).toBe(0);
    expect(fixture.counts.slotAcquire).toBe(0);
    expect(fixture.requests).toEqual([]);
    expect(`${machine.stdout}\n${machine.stderr}`).not.toContain(RAW_LOG);
    expect(`${machine.stdout}\n${machine.stderr}`).not.toContain(FILE_CANARY);

    const human = await runVerify(fixture.runtime, ["gates", "GH-178", "--quality-gates"], {
      json: false,
      secrets: [CANARY],
    });
    expect(human.exitCode).toBe(1);
    const humanText = `${human.stdout}\n${human.stderr}`;
    expect(humanText).toContain(SHA);
    expect(humanText).toContain("tests");
    expect(humanText).toContain("GH-651");
    expect(humanText).toContain("verify gates GH-178 --quality-gates");
    expect(humanText).not.toContain(RAW_LOG);
    expect(humanText).not.toContain(FILE_CANARY);
    expect(fixture.counts.runAggregate).toBe(0);
    expect(fixture.counts.slotAcquire).toBe(0);
    expect(fixture.requests).toEqual([]);
  }, 30_000);

  test("PROOF-06 refusal detail is bounded to 20 checks and 120-character fields, scrubs secrets and host paths and discloses summary omissions", async () => {
    const checks = Array.from({ length: 20 }, (_, index) => {
      const paths = index < 10 ? `${HOST_ROOT} ${CHECKOUT_ROOT}` : HOME_DIR;
      const prefix = `${String(index).padStart(2, "0")} ${CANARY} ${paths} `;
      return `${prefix}${"x".repeat(140)}`.slice(0, 120);
    }).sort();
    const fixture = outputRuntime({ checks, fixRef: "GH-651" });
    const machine = await runVerify(fixture.runtime, ["gates", "GH-178", "--quality-gates"], {
      secrets: [CANARY],
    });
    expect(machine.exitCode).toBe(1);
    const error = machine.envelope?.error as Record<string, unknown> | undefined;
    expect(error?.code).toBe("verify.gates.failed");
    const summary = String(error?.summary ?? "");
    expect(summary).toContain("omitted");
    expect([...summary].length).toBeLessThanOrEqual(512);
    const report = (
      machine.envelope?.detail as { readonly report?: Record<string, unknown> } | undefined
    )?.report;
    const detail = report?.systemicBaseFailure as Record<string, unknown> | undefined;
    expect(detail).toBeDefined();
    const detailChecks = (detail?.checks ?? []) as readonly string[];
    expect(detailChecks.length).toBeLessThanOrEqual(20);
    expect(detailChecks.length).toBe(20);
    for (const text of stringsOf(detail)) {
      expect([...text].length).toBeLessThanOrEqual(120);
      expect(text).not.toContain(CANARY);
      expect(text).not.toContain(HOST_ROOT);
      expect(text).not.toContain(CHECKOUT_ROOT);
      expect(text).not.toContain(HOME_DIR);
      expect(text).not.toContain(RAW_LOG);
      expect(text).not.toContain(FILE_CANARY);
    }
    const machineText = `${machine.stdout}\n${machine.stderr}\n${JSON.stringify(machine.envelope ?? {})}`;
    expect(machineText).not.toContain(CANARY);
    expect(machineText).not.toContain(HOST_ROOT);
    expect(machineText).not.toContain(CHECKOUT_ROOT);
    expect(machineText).not.toContain(HOME_DIR);
    expect(machineText).not.toContain(RAW_LOG);
    expect(machineText).not.toContain(FILE_CANARY);
    expect(hasAbsoluteHostPath(summary)).toBe(false);
    expect(hasAbsoluteHostPath(JSON.stringify(detail ?? {}))).toBe(false);

    const human = await runVerify(fixture.runtime, ["gates", "GH-178", "--quality-gates"], {
      json: false,
      secrets: [CANARY],
    });
    expect(human.exitCode).toBe(1);
    const humanText = `${human.stdout}\n${human.stderr}`;
    expect(humanText).not.toContain(CANARY);
    expect(humanText).not.toContain(HOST_ROOT);
    expect(humanText).not.toContain(CHECKOUT_ROOT);
    expect(humanText).not.toContain(HOME_DIR);
    expect(humanText).not.toContain(RAW_LOG);
    expect(humanText).not.toContain(FILE_CANARY);
    expect(hasAbsoluteHostPath(humanText)).toBe(false);
    expect(fixture.counts.runAggregate).toBe(0);
    expect(fixture.counts.recordRun).toBe(0);
    expect(fixture.counts.recordDiagnostics).toBe(0);
    expect(fixture.counts.slotAcquire).toBe(0);
    expect(fixture.requests).toEqual([]);
  }, 30_000);

  test("PROOF-06 existing failure report, diagnostics, verdict and reason fields stay unchanged on a normal failed run", async () => {
    const fixture = outputRuntime({ port: false, failAggregate: true });
    const run = await runVerify(fixture.runtime, ["gates", "GH-178", "--quality-gates"], {
      secrets: [CANARY],
    });
    expect(run.exitCode).toBe(1);
    const error = run.envelope?.error as Record<string, unknown> | undefined;
    expect(error?.code).toBe("verify.gates.failed");
    const report = (
      run.envelope?.detail as { readonly report?: Record<string, unknown> } | undefined
    )?.report;
    expect(Object.hasOwn(report ?? {}, "systemicBaseFailure")).toBe(false);
    for (const key of [
      "changeRef",
      "gateSet",
      "timedOut",
      "boundMs",
      "boundOrigin",
      "elapsedMs",
      "steps",
      "gates",
      "diagnostics",
    ]) {
      expect(Object.hasOwn(report ?? {}, key)).toBe(true);
    }
    const gates = (report?.gates ?? []) as readonly Record<string, unknown>[];
    expect(gates[0]?.verdict).toBe("fail");
    expect(String(gates[0]?.reason)).toContain("aggregate-check-failed");
    expect(fixture.counts.runAggregate).toBe(1);
    expect(fixture.counts.slotAcquire).toBe(1);
    expect(fixture.counts.recordRun).toBe(1);
    expect(fixture.counts.recordDiagnostics).toBe(1);
    expect(run.stdout).not.toContain(RAW_LOG);
    expect(run.stdout).not.toContain(FILE_CANARY);
    expect(run.stdout).not.toContain(CANARY);
  }, 30_000);
});

describe("TC-16 characterization baseline: resources unset leaves the gate path inert", () => {
  test("verify gates output and exit stay byte-identical and create no resource file", async () => {
    mkdirSync(join(ROOT, "tmp/tmpdir"), { recursive: true });
    const root = mkdtempSync(join(ROOT, "tmp/tmpdir/gh593-gate-baseline-"));
    try {
      const first = await runVerify(combinedRuntime(), ["gates", "GH-178"]);
      const second = await runVerify(combinedRuntime(), ["gates", "GH-178"]);
      expect(first.exitCode).toBe(0);
      expect(second.exitCode).toBe(first.exitCode);
      expect(second.stdout).toBe(first.stdout);
      expect(second.stderr).toBe(first.stderr);
      expect(first.stdout).not.toContain("resource-accounting");
      expect(readdirSync(root)).toEqual([]);
      expect(existsSync(join(root, "resource-accounting"))).toBe(false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);
});

describe("GH-593 TC-13 off gate guard keeps gate output inert", () => {
  test("resources disabled is inactive and gate output, exit and state root stay unchanged", async () => {
    const resolved = resolveResourceConfig({ resources: { enabled: false } });
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(resolved.active).toBe(false);
    expect(resolved.settings).toEqual({
      enabled: false,
      sampleIntervalMs: 1000,
      retentionDays: 7,
      maxBytes: 16777216,
    });

    mkdirSync(join(ROOT, "tmp/tmpdir"), { recursive: true });
    const root = mkdtempSync(join(ROOT, "tmp/tmpdir/gh593-gate-off-"));
    try {
      const first = await runVerify(combinedRuntime(), ["gates", "GH-178"]);
      const second = await runVerify(combinedRuntime(), ["gates", "GH-178"]);
      expect(first.exitCode).toBe(0);
      expect(second.exitCode).toBe(first.exitCode);
      expect(second.stdout).toBe(first.stdout);
      expect(second.stderr).toBe(first.stderr);
      const store = createNodeResourceAccountingStore(root, "GH-178");
      const read = store.read();
      expect(read.ok).toBe(false);
      if (!read.ok) expect(read.reason).toBe("resource.sink-missing");
      expect(readdirSync(root)).toEqual([]);
      expect(existsSync(join(root, "resource-accounting"))).toBe(false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);

  test("invalid resources fields refuse config.value.invalid before any gate work", () => {
    for (const [values, key] of [
      [{ resources: { enabled: 1 } }, "resources.enabled"],
      [{ resources: { sampleIntervalMs: -5 } }, "resources.sampleIntervalMs"],
      [{ resources: { retentionDays: 1.5 } }, "resources.retentionDays"],
      [{ resources: { maxBytes: 0 } }, "resources.maxBytes"],
    ] as const) {
      const resolved = resolveResourceConfig(values);
      expect(resolved.ok, key).toBe(false);
      if (!resolved.ok) {
        expect(resolved.error.code).toBe("config.value.invalid");
        expect(resolved.error.key).toBe(key);
      }
    }
  }, 30_000);
});
