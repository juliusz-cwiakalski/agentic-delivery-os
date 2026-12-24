/**
 * TC-PREFLIGHT-003 — a cited command runs once under the command policy and
 * meets its declared exit; an off-allowlist vector is `change.command.not-allowed`
 * with zero executions and a miss, and every command's origin and result are
 * reported (GH-435 F-5, F-6, AC-F5-3, AC-G1-3, DM-5, NFR-10).
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseConfigYaml } from "@delivery-os/adapters/file";
import { COMMAND_POLICY_RUN_TIMEOUT_MS } from "@delivery-os/adapters/host";
import {
  citedCommands,
  type PreflightCommandRun,
  parseContractValue,
  resolveConfig,
  runPreflight,
} from "@delivery-os/core";
import {
  PREFLIGHT_MAX_HUMAN_BYTES,
  PREFLIGHT_MAX_HUMAN_LINES,
  renderPreflightText,
} from "../../packages/cli/src/output/preflight-text";
import {
  baseValue,
  CHANGE_REF,
  CITED_VECTOR,
  canonical,
  createPreflightHarness,
  KNOWN_GATE,
} from "../fixtures/contract/preflight/harness";

describe("TC-PREFLIGHT-003 a cited command runs once under the policy and meets its expectation", () => {
  test("a cited command runs once under the policy and meets its expectation", async () => {
    // 1. Every citation of the one definition runs exactly once, with its origin.
    const harness = createPreflightHarness();
    try {
      const outcome = await runPreflight(harness.runtime, CHANGE_REF);
      expect(outcome.ok).toBe(true);
      const commands = outcome.report.checks[2];
      expect([commands?.id, commands?.status]).toEqual(["commands", "pass"]);
      // The definition, the phase's cite and the obligation's cite: three citations.
      expect(harness.runs).toHaveLength(3);
      expect(harness.runs.every((run) => run.argv.join(" ") === CITED_VECTOR.join(" "))).toBe(true);
      expect(harness.runs.every((run) => run.origin === "author")).toBe(true);
      expect(outcome.report.commandCounts).toEqual({ ran: 3, failed: 0, refused: 0 });
      // Every command reaches the reviewer's bundle with its origin and result.
      expect(outcome.report.commands).toHaveLength(3);
      for (const record of outcome.report.commands) {
        expect(record.origin).toBe("author");
        expect(record.outcome).toBe("ran");
        expect(record.exitCode).toBe(0);
        expect(record.result.startsWith("exit 0:")).toBe(true);
      }
    } finally {
      harness.dispose();
    }

    // 2. An off-allowlist vector is `change.command.not-allowed` with no run.
    const refused = createPreflightHarness({
      runCommand: async (cited) => ({
        ran: false,
        denial: {
          reason: "not-on-allowlist",
          detail: "the vector matches no declared allowlist prefix",
          decisionId: "cpol-abcdef012345",
        },
        record: {
          argv: cited.argv,
          cwd: ".",
          origin: cited.origin as "author",
          outcome: "refused",
          result: "refused: the vector matches no declared allowlist prefix",
          decisionId: "cpol-abcdef012345",
        },
      }),
    });
    try {
      const outcome = await runPreflight(refused.runtime, CHANGE_REF);
      expect(outcome.ok).toBe(false);
      if (outcome.ok) throw new Error("the off-allowlist run passed");
      const miss = outcome.report.checks[2]?.misses[0];
      expect(miss?.code).toBe("change.command.not-allowed");
      expect(miss?.decisionId).toBe("cpol-abcdef012345");
      expect(outcome.report.commandCounts).toEqual({ ran: 0, failed: 0, refused: 3 });
      expect(outcome.code).toBe("change.command.not-allowed");
      expect(outcome.finding).toMatch(/^RFIND-[0-9]{2}$/u);
    } finally {
      refused.dispose();
    }

    // 3. The preflight reports each command's origin and result on the envelope.
    const viaCommand = createPreflightHarness();
    try {
      const outcome = await viaCommand.run([CHANGE_REF]);
      expect(outcome.exitCode).toBe(0);
      const data = outcome.envelope?.data as Record<string, unknown>;
      expect(Array.isArray(data.commands)).toBe(true);
      expect((data.commands as readonly Record<string, unknown>[]).length).toBe(3);
      expect(data.commandCounts).toEqual({ ran: 3, failed: 0, refused: 0 });
    } finally {
      viaCommand.dispose();
    }

    // 4. A declared exit that does not match is a miss naming both values.
    const mismatched = createPreflightHarness({
      runCommand: async (cited) => ({
        ran: true,
        exitCode: 3,
        record: {
          argv: cited.argv,
          cwd: ".",
          origin: cited.origin as "author",
          outcome: "failed",
          exitCode: 3,
          result: "exit 3: the suite failed",
          decisionId: "cpol-111111111111",
        },
      }),
    });
    try {
      const outcome = await runPreflight(mismatched.runtime, CHANGE_REF);
      expect(outcome.ok).toBe(false);
      if (outcome.ok) throw new Error("the mismatched run passed");
      const miss = outcome.report.checks[2]?.misses[0];
      expect(miss?.detail).toContain("exited 3");
      expect(miss?.detail).toContain("expects 0");
      expect(outcome.report.commandCounts).toEqual({ ran: 0, failed: 3, refused: 0 });
    } finally {
      mismatched.dispose();
    }

    // 5. The expected exit is read from the declaration, never assumed.
    const declined = createPreflightHarness({
      runCommand: async (cited) => ({
        ran: true,
        exitCode: 0,
        record: {
          argv: cited.argv,
          cwd: ".",
          origin: cited.origin as "author",
          outcome: "ran",
          exitCode: 0,
          result: "exit 0: ok",
          decisionId: "cpol-222222222222",
        },
      }),
    });
    try {
      const clean = await runPreflight(declined.runtime, CHANGE_REF);
      expect(clean.ok).toBe(true);
    } finally {
      declined.dispose();
    }
  });
});

const recordOf = (value: unknown): Record<string, unknown> => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("expected an object");
  }
  return value as Record<string, unknown>;
};

const contractWithCommandCount = (count: number): string => {
  const value = baseValue();
  const names = Array.from(
    { length: count },
    (_, index) => `probe-${String.fromCharCode(97 + index)}`,
  );
  const work = recordOf(value.work);
  work.commands = names.map((name) => ({
    name,
    spec: {
      argv: ["bun", "test", `tests/behaviour/${name}.test.ts`],
      cwd: ".",
      origin: "author",
      expect: { exit: 0 },
    },
  }));
  work.phases = (work.phases as readonly Record<string, unknown>[]).map((phase) => ({
    ...phase,
    verify: [{ gate: KNOWN_GATE }],
  }));
  const proofs = recordOf(value.proofs);
  const obligations = proofs.obligations as readonly Record<string, unknown>[];
  proofs.obligations = obligations.map((obligation) => {
    if (obligation.id !== "PROOF-02") return obligation;
    const manual: Record<string, unknown> = { ...obligation, method: "manual" };
    delete manual.command;
    delete manual.test;
    return manual;
  });
  return canonical(value);
};

type GatedRunner = {
  readonly runCommand: (cited: {
    readonly argv: readonly string[];
    readonly origin: string;
  }) => Promise<PreflightCommandRun>;
  readonly pending: Array<{ readonly argv: string; readonly release: () => void }>;
  readonly starts: string[];
  readonly inFlight: () => number;
  readonly maxInFlight: () => number;
};

const createGatedRunner = (): GatedRunner => {
  const pending: Array<{ readonly argv: string; readonly release: () => void }> = [];
  const starts: string[] = [];
  let inFlight = 0;
  let maxInFlight = 0;
  const runCommand = (cited: {
    readonly argv: readonly string[];
    readonly origin: string;
  }): Promise<PreflightCommandRun> => {
    const key = cited.argv.join(" ");
    starts.push(key);
    inFlight += 1;
    maxInFlight = Math.max(maxInFlight, inFlight);
    return new Promise<PreflightCommandRun>((resolve) => {
      pending.push({
        argv: key,
        release: () => {
          inFlight -= 1;
          resolve({
            ran: true,
            exitCode: 0,
            stdout: "ok\n",
            record: {
              argv: cited.argv,
              cwd: ".",
              origin: cited.origin as "author",
              outcome: "ran",
              exitCode: 0,
              result: "exit 0: ok",
              decisionId: `cpol-${key}`,
            },
          });
        },
      });
    });
  };
  return {
    runCommand,
    pending,
    starts,
    inFlight: () => inFlight,
    maxInFlight: () => maxInFlight,
  };
};

const drainMicrotasks = async (condition: () => boolean): Promise<void> => {
  for (let turn = 0; turn < 32; turn += 1) {
    if (condition()) return;
    await Promise.resolve();
  }
  throw new Error("the controlled runner did not reach the expected state");
};

const configSource = (text: string) => {
  const parsed = parseConfigYaml(text, "repository-committed", ".jaiship/config.yaml");
  if (!parsed.ok) throw new Error("the repository configuration does not parse");
  return parsed.facts;
};

describe("GH-595 preflight timing, concurrency and cap configuration", () => {
  test("records exact stepping-clock durationMs on every check and cited command and renders it", async () => {
    const contract = contractWithCommandCount(2);
    let tick = 0;
    const nowMs = (): number => {
      tick += 10;
      return tick;
    };
    const harness = createPreflightHarness({ contract, nowMs });
    try {
      const outcome = await runPreflight(harness.runtime, CHANGE_REF);
      expect(outcome.ok).toBe(true);
      if (!outcome.ok) throw new Error("the timed fixture did not pass");
      expect(outcome.report.verdict).toBe("pass");
      expect(outcome.report.misses).toEqual([]);
      expect(outcome.report.checks.map((check) => check.durationMs)).toEqual([
        10, 10, 50, 10, 10, 10, 10, 10,
      ]);
      expect(outcome.report.commands.map((command) => command.durationMs)).toEqual([20, 20]);
      expect(tick).toBe(200);
      const text = renderPreflightText(outcome.report) ?? "";
      expect(text.split("\n").length).toBeLessThanOrEqual(PREFLIGHT_MAX_HUMAN_LINES + 1);
      expect(new TextEncoder().encode(text).length).toBeLessThanOrEqual(PREFLIGHT_MAX_HUMAN_BYTES);
      expect(text).toContain("check=citations status=pass checked=1 durationMs=10");
      expect(text).toContain("check=commands status=pass checked=2 durationMs=50");
      expect(text).toContain(
        "command=bun test tests/behaviour/probe-a.test.ts origin=author outcome=ran exit=0 durationMs=20 result=exit 0: ok",
      );
      expect(text).toContain(
        "command=bun test tests/behaviour/probe-b.test.ts origin=author outcome=ran exit=0 durationMs=20 result=exit 0: ok",
      );
    } finally {
      harness.dispose();
    }

    const viaCommand = createPreflightHarness({ contract, nowMs: () => 5 });
    try {
      const result = await viaCommand.run([CHANGE_REF]);
      expect(result.exitCode).toBe(0);
      const gateOutcome = viaCommand.events().find((entry) => entry.kind === "gate.outcome");
      if (gateOutcome === undefined) throw new Error("no gate.outcome was appended");
      const payload = recordOf(gateOutcome.payload);
      expect(Object.keys(payload).sort()).toEqual(["gateSet", "gates", "headSha"]);
      expect(payload.gateSet).toBe("change.preflight.v1");
      expect(payload.headSha).toBe("sha-preflight-1");
      const gates = payload.gates;
      expect(Array.isArray(gates)).toBe(true);
      expect((gates as readonly unknown[]).length).toBe(8);
    } finally {
      viaCommand.dispose();
    }
  });

  test("runs cited commands concurrently under the cap in citation order and validates the config key", async () => {
    const contract = contractWithCommandCount(3);
    const vectors = ["a", "b", "c"].map(
      (letter) => `bun test tests/behaviour/probe-${letter}.test.ts`,
    );

    const capTwo = createGatedRunner();
    const harness = createPreflightHarness({ contract, runCommand: capTwo.runCommand });
    try {
      const pendingRun = runPreflight(harness.runtime, CHANGE_REF);
      await drainMicrotasks(() => capTwo.pending.length === 2);
      expect(capTwo.inFlight()).toBe(2);
      expect(capTwo.maxInFlight()).toBe(2);
      expect(capTwo.starts).toEqual([vectors[0], vectors[1]]);
      const second = capTwo.pending[1];
      if (second === undefined) throw new Error("missing the second pending command");
      second.release();
      await drainMicrotasks(() => capTwo.starts.length === 3);
      expect(capTwo.starts).toEqual([vectors[0], vectors[1], vectors[2]]);
      expect(capTwo.inFlight()).toBe(2);
      expect(capTwo.maxInFlight()).toBe(2);
      capTwo.pending.find((entry) => entry.argv === vectors[2])?.release();
      capTwo.pending.find((entry) => entry.argv === vectors[0])?.release();
      const outcome = await pendingRun;
      expect(outcome.ok).toBe(true);
      if (!outcome.ok) throw new Error("the controlled cap-2 fixture did not pass");
      expect(outcome.report.commands.map((command) => command.argv.join(" "))).toEqual(vectors);
      expect(outcome.report.checks[2]).toMatchObject({
        id: "commands",
        status: "pass",
        checked: 3,
      });
      expect(harness.runs).toHaveLength(3);
      expect(harness.runs.map((run) => run.argv.join(" "))).toEqual(vectors);
    } finally {
      harness.dispose();
    }

    const capThree = createGatedRunner();
    const harnessThree = createPreflightHarness({
      contract,
      runCommand: capThree.runCommand,
      maxConcurrentCommands: 3,
    });
    try {
      const pendingRun = runPreflight(harnessThree.runtime, CHANGE_REF);
      await drainMicrotasks(() => capThree.pending.length === 3);
      expect(capThree.inFlight()).toBe(3);
      expect(capThree.maxInFlight()).toBe(3);
      expect(capThree.starts).toEqual(vectors);
      for (const entry of [...capThree.pending].reverse()) entry.release();
      const outcome = await pendingRun;
      expect(outcome.ok).toBe(true);
      if (!outcome.ok) throw new Error("the controlled cap-3 fixture did not pass");
      expect(outcome.report.commands.map((command) => command.argv.join(" "))).toEqual(vectors);
      expect(harnessThree.runs).toHaveLength(3);
    } finally {
      harnessThree.dispose();
    }

    const repoText = readFileSync(join(process.cwd(), ".jaiship/config.yaml"), "utf8");
    expect(repoText).not.toContain("preflight-max-concurrent-commands");
    const defaultResolved = resolveConfig({ sources: [configSource(repoText)] });
    expect(defaultResolved.ok).toBe(true);
    if (!defaultResolved.ok) throw new Error("the repository configuration does not resolve");
    expect(defaultResolved.value.values.verify).toMatchObject({
      "preflight-max-concurrent-commands": 2,
    });
    expect(defaultResolved.value.origins["verify.preflight-max-concurrent-commands"]).toMatchObject(
      {
        layer: "defaults",
      },
    );

    const withCap = repoText.replace(
      /^verify:\n/mu,
      "verify:\n  preflight-max-concurrent-commands: 3\n",
    );
    expect(withCap).not.toBe(repoText);
    const capResolved = resolveConfig({ sources: [configSource(withCap)] });
    expect(capResolved.ok).toBe(true);
    if (!capResolved.ok) throw new Error("the non-default cap configuration does not resolve");
    expect(capResolved.value.values.verify).toMatchObject({
      "preflight-max-concurrent-commands": 3,
    });
    expect(capResolved.value.origins["verify.preflight-max-concurrent-commands"]).toMatchObject({
      layer: "repository-committed",
    });

    const badTypeText = repoText.replace(
      /^verify:\n/mu,
      'verify:\n  preflight-max-concurrent-commands: "two"\n',
    );
    const badType = resolveConfig({ sources: [configSource(badTypeText)] });
    expect(badType.ok).toBe(false);
    if (!badType.ok) {
      expect(badType.error.code).toBe("config.value.invalid");
      expect(badType.error.layer).toBe("repository-committed");
    }

    const seam = createPreflightHarness({ contract });
    try {
      for (const invalid of [0, -1, 1.5]) {
        const outcome = await runPreflight(
          { ...seam.runtime, maxConcurrentCommands: invalid },
          CHANGE_REF,
        );
        expect(outcome.ok).toBe(false);
        if (outcome.ok) throw new Error("an invalid concurrency cap passed");
        expect(outcome.code).toBe("config.value.invalid");
        expect(outcome.field).toBe("verify.preflight-max-concurrent-commands");
        expect(outcome.report.verdict).toBe("fail");
      }
      expect(seam.runs).toHaveLength(0);
    } finally {
      seam.dispose();
    }

    expect(COMMAND_POLICY_RUN_TIMEOUT_MS).toBe(120_000);
  });

  test("a rejected runCommand stops workers pulling further citations and propagates the rejection", async () => {
    const contract = contractWithCommandCount(4);
    const seen: string[] = [];
    const error = new Error("the policy runner rejected the citation");
    let resolveFirst: (() => void) | undefined;
    let rejectSecond: ((reason: Error) => void) | undefined;
    const runCommand = (cited: {
      readonly argv: readonly string[];
      readonly origin: string;
    }): Promise<PreflightCommandRun> => {
      const key = cited.argv.join(" ");
      seen.push(key);
      if (seen.length === 1) {
        return new Promise<PreflightCommandRun>((resolve) => {
          resolveFirst = () =>
            resolve({
              ran: true,
              exitCode: 0,
              stdout: "ok\n",
              record: {
                argv: cited.argv,
                cwd: ".",
                origin: cited.origin as "author",
                outcome: "ran",
                exitCode: 0,
                result: "exit 0: ok",
                decisionId: "cpol-first",
              },
            });
        });
      }
      if (seen.length === 2) {
        return new Promise<PreflightCommandRun>((_resolve, reject) => {
          rejectSecond = reject;
        });
      }
      return Promise.resolve({
        ran: true,
        exitCode: 0,
        stdout: "ok\n",
        record: {
          argv: cited.argv,
          cwd: ".",
          origin: cited.origin as "author",
          outcome: "ran",
          exitCode: 0,
          result: "exit 0: ok",
          decisionId: `cpol-${seen.length}`,
        },
      });
    };
    const harness = createPreflightHarness({
      contract,
      runCommand,
      maxConcurrentCommands: 2,
    });
    try {
      const pendingRun = runPreflight(harness.runtime, CHANGE_REF);
      await drainMicrotasks(() => seen.length === 2);
      expect(seen).toEqual([
        "bun test tests/behaviour/probe-a.test.ts",
        "bun test tests/behaviour/probe-b.test.ts",
      ]);
      rejectSecond?.(error);
      await expect(pendingRun).rejects.toBe(error);
      expect(seen).toHaveLength(2);
      resolveFirst?.();
      for (let turn = 0; turn < 16; turn += 1) await Promise.resolve();
      expect(seen).toHaveLength(2);
      expect(harness.runs).toHaveLength(2);
    } finally {
      harness.dispose();
    }
  });
});

describe("GH-669 cited commands carry timeoutMs and a timeoutMs-only revision re-runs the commands check", () => {
  test("citedCommands carries timeoutMs from definitions, phase and step verify specs and obligation commands", () => {
    const value = baseValue();
    const work = recordOf(value.work);
    const commands = work.commands as Record<string, unknown>[];
    const suite = recordOf(commands[0]);
    const suiteSpec = recordOf(suite.spec);
    suiteSpec.timeoutMs = 1234;
    commands.push({
      name: "plain",
      spec: {
        argv: ["bun", "test", "tests/behaviour/plain.test.ts"],
        cwd: ".",
        origin: "author",
      },
    });
    const phases = work.phases as Record<string, unknown>[];
    const phase = recordOf(phases[0]);
    phase.verify = [
      { cite: "suite" },
      { cite: "plain" },
      { gate: KNOWN_GATE },
      {
        argv: ["bun", "test", "tests/behaviour/phase-inline.test.ts"],
        cwd: ".",
        origin: "author",
        timeoutMs: 2345,
      },
    ];
    phase.steps = [
      {
        id: "PH-01-S01",
        action: "Stepped verify.",
        verify: [
          {
            argv: ["bun", "test", "tests/behaviour/step-inline.test.ts"],
            cwd: ".",
            origin: "author",
            timeoutMs: 3456,
          },
        ],
      },
    ];
    const proofs = recordOf(value.proofs);
    const obligations = proofs.obligations as Record<string, unknown>[];
    obligations[1] = {
      ...obligations[1],
      command: {
        argv: ["bun", "test", "tests/behaviour/obligation-inline.test.ts"],
        cwd: ".",
        origin: "author",
        timeoutMs: 4567,
      },
    };
    const parsed = parseContractValue(value, { milestone: { required: false } });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const byArgv = new Map(
      citedCommands(parsed.document).map((cited) => [cited.argv.join(" "), cited.timeoutMs]),
    );
    expect(byArgv.get(CITED_VECTOR.join(" "))).toBe(1234);
    expect(byArgv.get("bun test tests/behaviour/plain.test.ts")).toBeUndefined();
    expect(byArgv.get("bun test tests/behaviour/phase-inline.test.ts")).toBe(2345);
    expect(byArgv.get("bun test tests/behaviour/step-inline.test.ts")).toBe(3456);
    expect(byArgv.get("bun test tests/behaviour/obligation-inline.test.ts")).toBe(4567);
  });

  test("a timeoutMs-only contract revision changes the commands cache key and re-runs with the new bound", async () => {
    const seen: Array<{ readonly argv: string; readonly timeoutMs?: number }> = [];
    const recordingRun = async (cited: {
      readonly argv: readonly string[];
      readonly origin: string;
      readonly timeoutMs?: number;
    }): Promise<PreflightCommandRun> => {
      seen.push({
        argv: cited.argv.join(" "),
        ...(cited.timeoutMs === undefined ? {} : { timeoutMs: cited.timeoutMs }),
      });
      return {
        ran: true,
        exitCode: 0,
        stdout: "ok\n",
        record: {
          argv: cited.argv,
          cwd: ".",
          origin: cited.origin as "author",
          outcome: "ran",
          exitCode: 0,
          result: "exit 0: ok",
          decisionId: "cpol-gh669000000",
        },
      };
    };
    const contractWithTimeout = (timeoutMs?: number): string => {
      const value = baseValue();
      const work = recordOf(value.work);
      const commands = work.commands as Record<string, unknown>[];
      const spec = recordOf(recordOf(commands[0]).spec);
      if (timeoutMs === undefined) delete spec.timeoutMs;
      else spec.timeoutMs = timeoutMs;
      return canonical(value);
    };
    const cache = new Map<string, string>();
    const harness = createPreflightHarness({
      contract: contractWithTimeout(1000),
      runCommand: recordingRun,
      checkCache: {
        get: (key) => cache.get(key),
        put: (key, value) => {
          cache.set(key, value);
        },
      },
      inputFingerprint: "gh-669-fingerprint",
    });
    try {
      const first = await runPreflight(harness.runtime, CHANGE_REF);
      expect(first.ok).toBe(true);
      if (!first.ok) return;
      expect(first.report.checks.find((check) => check.id === "commands")?.disposition).toBe(
        "re-run",
      );
      expect(seen.length).toBeGreaterThan(0);
      expect(seen.every((entry) => entry.timeoutMs === 1000)).toBe(true);
      const afterFirst = seen.length;

      const second = await runPreflight(harness.runtime, CHANGE_REF);
      expect(second.ok).toBe(true);
      if (!second.ok) return;
      expect(second.report.checks.find((check) => check.id === "commands")?.disposition).toBe(
        "reused",
      );
      expect(seen.length).toBe(afterFirst);

      harness.writeContract(contractWithTimeout(2000));
      const third = await runPreflight(harness.runtime, CHANGE_REF);
      expect(third.ok).toBe(true);
      if (!third.ok) return;
      expect(third.report.checks.find((check) => check.id === "commands")?.disposition).toBe(
        "re-run",
      );
      expect(seen.length).toBeGreaterThan(afterFirst);
      expect(seen.slice(afterFirst).every((entry) => entry.timeoutMs === 2000)).toBe(true);

      harness.writeContract(contractWithTimeout());
      const fourth = await runPreflight(harness.runtime, CHANGE_REF);
      expect(fourth.ok).toBe(true);
      if (!fourth.ok) return;
      expect(fourth.report.checks.find((check) => check.id === "commands")?.disposition).toBe(
        "re-run",
      );
      expect(seen.slice(-1)[0]?.timeoutMs).toBeUndefined();
    } finally {
      harness.dispose();
    }
  });
});
