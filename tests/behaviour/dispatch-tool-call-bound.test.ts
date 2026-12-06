/**
 * AC-02 / PROOF-02 / TC-02 — a running tool call older than
 * `lane.tool-call-bound` ends the run as the classified `timed-out` outcome
 * carrying the `max-restarts` token, after exactly one capability-gated
 * terminate, with no restart ordinal consumed.
 *
 * The acceptance seam this suite pins (the coder implements it to this shape):
 *
 * - `DispatchPorts.toolCallBoundMs` — the resolved `lane.tool-call-bound`, in
 *   milliseconds; `0` disables the bound.
 * - `DispatchPorts.runningToolCallRead` — one bounded read of the session's
 *   persisted running tool call:
 *     `{ ok: true, value: { tool, startedAt, commandLine } | null }`
 *     `{ ok: false, reason }`
 *   `value: null` is "no running call"; `ok: false` is "the store could not
 *   answer" and leaves the bound absent (never a fabricated call).
 * - `DispatchEnvelopeData.detail.commandLine` — the additive machine-envelope
 *   detail carrying the bounded command line; the human summary
 *   (`data.lastMessage`) carries the same bounded text. No new delivery token
 *   or error identity is added: `result` stays `max-restarts` and `outcome`
 *   stays `timed-out`.
 * - An unanswered read discloses itself as an attempt evidence reference in the
 *   `tool-call-bound:` family (for example `tool-call-bound:unreadable`).
 *
 * The fixture injects the clock, the running-call read and a recording
 * terminate double over the real `runDispatch` path. It never reads a live
 * harness store.
 */
import { describe, expect, test } from "bun:test";
import {
  type DispatchPorts,
  type DispatchRunResult,
  runDispatch,
} from "../../packages/core/src/app/dispatch";
import type {
  HarnessCapabilityDeclaration,
  HarnessEvidence,
  HarnessSessionPort,
  HarnessTerminateInput,
} from "../../packages/core/src/contracts/index";
import { DISPATCH_MAX_LAST_MESSAGE_CHARS } from "../../packages/core/src/contracts/index";
import { readsFrom } from "../fixtures/dispatch/golden/harness";
import {
  COMPLETED_EVIDENCE,
  createDispatchClock,
  createDispatchState,
  createScriptedHarness,
  DISPATCH_NOW,
  PREMATURE_END_EVIDENCE,
} from "../fixtures/dispatch/harness";
import { artifacts, readOk } from "../fixtures/dispatch/truth";

type RunningToolCall = {
  readonly tool: string;
  readonly startedAt: string;
  readonly commandLine: string;
};

type RunningToolCallReadResult =
  | { readonly ok: true; readonly value: RunningToolCall | null }
  | { readonly ok: false; readonly reason: "session-unknown" | "unreadable" };

type RunningToolCallRead = () => Promise<RunningToolCallReadResult>;

const CAPABILITIES_WITH_TERMINATE: HarnessCapabilityDeclaration = {
  supportedOperations: ["spawn", "deliver", "resume", "collect", "session-list", "terminate"],
  lifecycleCapabilities: ["session-introspection"],
  livenessSources: ["session-traffic", "worktree-activity", "process"],
  declaredGaps: [],
};

const CAPABILITIES_WITHOUT_TERMINATE: HarnessCapabilityDeclaration = {
  supportedOperations: ["spawn", "deliver", "resume", "collect", "session-list"],
  lifecycleCapabilities: ["session-introspection"],
  livenessSources: ["session-traffic", "worktree-activity", "process"],
  declaredGaps: [],
};

type ScenarioOptions = {
  readonly label: string;
  readonly boundMs: number;
  /** The running call's age at the first observation; `null` means no call. */
  readonly callAgeMs: number | null;
  readonly evidence: HarnessEvidence;
  readonly collectAfterPolls: number;
  readonly commandLine?: string;
  readonly killGraceMs?: number;
  readonly withTerminateCapability?: boolean;
  /** Advance the injected clock by each cadence wait; `false` keeps it static. */
  readonly advanceClock?: boolean;
  readonly read?: RunningToolCallRead;
};

type ScenarioResult = {
  readonly result: DispatchRunResult;
  readonly terminateCalls: readonly HarnessTerminateInput[];
  readonly restartCalls: readonly string[];
  readonly elapsedMs: number;
};

const runScenario = async (options: ScenarioOptions): Promise<ScenarioResult> => {
  const state = createDispatchState(options.label);
  const clock = createDispatchClock(DISPATCH_NOW);
  const terminateCalls: HarnessTerminateInput[] = [];
  const restartCalls: string[] = [];
  try {
    const scripted = createScriptedHarness({
      evidence: options.evidence,
      collectAfterPolls: options.collectAfterPolls,
      livenessOf: (poll) => ({
        readings: [
          {
            kind: "session-traffic",
            status: "sourced",
            value: poll,
            observedAt: clock.nowIso(),
          },
          { kind: "process", status: "sourced", value: poll, observedAt: clock.nowIso() },
        ],
      }),
    });
    const withTerminate = options.withTerminateCapability ?? true;
    const harness: HarnessSessionPort = {
      ...scripted.port,
      capabilities: withTerminate ? CAPABILITIES_WITH_TERMINATE : CAPABILITIES_WITHOUT_TERMINATE,
      ...(withTerminate
        ? {
            terminate: async (input: HarnessTerminateInput) => {
              terminateCalls.push(input);
              // A real terminate ends the session; the scripted collect resolves
              // on that end so the run path is never left awaiting a dead call.
              scripted.finishCollect();
              return {
                ok: true as const,
                value: { terminated: true, escalated: false, reaped: false },
              };
            },
          }
        : {}),
    };
    const startedAt =
      options.callAgeMs === null
        ? null
        : new Date(Date.parse(DISPATCH_NOW) - options.callAgeMs).toISOString();
    const runningToolCallRead: RunningToolCallRead =
      options.read ??
      (async () => ({
        ok: true as const,
        value:
          startedAt === null
            ? null
            : {
                tool: "bash",
                startedAt,
                commandLine: options.commandLine ?? "npm test",
              },
      }));
    const appendRestart: NonNullable<DispatchPorts["appendRestart"]> = (input) => {
      restartCalls.push(input.reason);
      return true;
    };
    const ports = {
      store: state.store,
      fenceToken: state.fenceToken,
      harness,
      harnessKind: "opencode" as const,
      descriptor: { kind: "host" as const, workDirectory: state.root, environment: [] },
      prompt: "deliver GH-427",
      ref: "GH-427",
      evidenceClass: "pilot" as const,
      repository: "github.com/owner/repo",
      handoverState: "dual-run" as const,
      nowIso: clock.nowIso,
      newAttemptId: () => "attempt-gh427",
      newDivergenceId: () => "DIV-GH427",
      readTruth: async () =>
        readsFrom({
          artifacts: readOk(artifacts({ branchCommits: 2, pmNotes: "complete" })),
        }),
      claimLease: () => ({
        ok: true as const,
        leaseId: "lease-1",
        heartbeatAt: DISPATCH_NOW,
      }),
      releaseLease: () => true,
      phaseLedger: { completed: 3, total: 9, variant: "full" as const },
      livenessIntervalMs: 30_000,
      waitForCadence: (ms: number) => {
        if (options.advanceClock ?? true) clock.advanceMs(ms);
        return { promise: Promise.resolve(), cancel: () => {} };
      },
      killGraceMs: options.killGraceMs ?? 20_000,
      initialRestarts: 0,
      appendRestart,
      toolCallBoundMs: options.boundMs,
      runningToolCallRead,
    };
    const result = await runDispatch(ports);
    return {
      result,
      terminateCalls,
      restartCalls,
      elapsedMs: clock.value() - Date.parse(DISPATCH_NOW),
    };
  } finally {
    state.dispose();
  }
};

const dataOf = (result: DispatchRunResult) => {
  if (!result.ok) throw new Error(`dispatch refused with ${result.error.code}`);
  return result.data;
};

const evidenceRefsOf = (result: DispatchRunResult): readonly string[] => {
  if (!result.ok) throw new Error(`dispatch refused with ${result.error.code}`);
  return result.attempt.evidenceRefs;
};

describe("AC-02 an over-bound running tool call ends the run as a classified timeout", () => {
  test("the run is timed-out/max-restarts, terminates once, and carries the command line", async () => {
    const command = "npm test -- --watch";
    const { result, terminateCalls, restartCalls } = await runScenario({
      label: "over-bound",
      boundMs: 1_000,
      callAgeMs: 1_001,
      evidence: PREMATURE_END_EVIDENCE,
      collectAfterPolls: 2,
      commandLine: command,
      killGraceMs: 12_345,
      advanceClock: false,
    });
    const data = dataOf(result);
    expect(data.result).toBe("max-restarts");
    expect(data.outcome).toBe("timed-out");
    expect(data.detail?.commandLine).toBe(command);
    expect(data.lastMessage).toContain(command);
    expect(terminateCalls).toHaveLength(1);
    expect(terminateCalls[0]?.graceMs).toBe(12_345);
    // The over-bound arm is terminal: no restart ordinal is consumed.
    expect(data.restarts).toBe(0);
    expect(restartCalls).toEqual([]);
    expect(evidenceRefsOf(result)).not.toContain("economics:restart");
  });

  test("a call under the bound continues and makes no terminate", async () => {
    const { result, terminateCalls } = await runScenario({
      label: "under-bound",
      boundMs: 1_000,
      callAgeMs: 500,
      evidence: COMPLETED_EVIDENCE,
      collectAfterPolls: 2,
      advanceClock: false,
    });
    const data = dataOf(result);
    expect(data.result).toBe("finished");
    expect(data.outcome).not.toBe("timed-out");
    expect(terminateCalls).toEqual([]);
  });

  test("a long session with no running call continues: the bound is per call, not per session", async () => {
    const boundMs = 60_000;
    const { result, terminateCalls, elapsedMs } = await runScenario({
      label: "no-running-call",
      boundMs,
      callAgeMs: null,
      evidence: COMPLETED_EVIDENCE,
      collectAfterPolls: 5,
      advanceClock: true,
    });
    // The session outlived the bound (120 s of injected cadence) with no call
    // running, so the bound cannot be a whole-session deadline.
    expect(elapsedMs).toBeGreaterThan(boundMs);
    const data = dataOf(result);
    expect(data.result).toBe("finished");
    expect(terminateCalls).toEqual([]);
  });
});

describe("AC-02 boundary vectors the bound must carry", () => {
  test("exactly at the bound does not fire (strictly older fires)", async () => {
    const { result, terminateCalls } = await runScenario({
      label: "exactly-at-bound",
      boundMs: 1_000,
      callAgeMs: 1_000,
      evidence: COMPLETED_EVIDENCE,
      collectAfterPolls: 2,
      advanceClock: false,
    });
    const data = dataOf(result);
    expect(data.result).toBe("finished");
    expect(terminateCalls).toEqual([]);
  });

  test("one millisecond over the bound fires", async () => {
    const { result, terminateCalls } = await runScenario({
      label: "one-ms-over",
      boundMs: 1_000,
      callAgeMs: 1_001,
      evidence: PREMATURE_END_EVIDENCE,
      collectAfterPolls: 2,
      advanceClock: false,
    });
    const data = dataOf(result);
    expect(data.result).toBe("max-restarts");
    expect(data.outcome).toBe("timed-out");
    expect(terminateCalls).toHaveLength(1);
  });

  test("a configured 0 disables the bound and never fires", async () => {
    const { result, terminateCalls, elapsedMs } = await runScenario({
      label: "disabled-bound",
      boundMs: 0,
      callAgeMs: 10_000_000,
      evidence: COMPLETED_EVIDENCE,
      collectAfterPolls: 3,
      advanceClock: true,
    });
    expect(elapsedMs).toBeGreaterThan(0);
    const data = dataOf(result);
    expect(data.result).toBe("finished");
    expect(terminateCalls).toEqual([]);
  });
});

describe("AC-02 the command line, the capability gate and an unanswered read", () => {
  test("a very long command line is bounded in the carried detail, never echoed whole", async () => {
    const command = "x".repeat(10_000);
    const { result } = await runScenario({
      label: "long-command-line",
      boundMs: 1_000,
      callAgeMs: 1_001,
      evidence: PREMATURE_END_EVIDENCE,
      collectAfterPolls: 2,
      commandLine: command,
      advanceClock: false,
    });
    const data = dataOf(result);
    const carried = data.detail?.commandLine;
    expect(carried).toBeString();
    expect(carried?.length ?? 0).toBeGreaterThan(0);
    expect(carried?.length ?? 0).toBeLessThanOrEqual(DISPATCH_MAX_LAST_MESSAGE_CHARS);
    expect(carried).not.toBe(command);
    expect(command.startsWith(carried ?? "\u0000")).toBe(true);
    expect(data.lastMessage.length).toBeLessThanOrEqual(DISPATCH_MAX_LAST_MESSAGE_CHARS);
  });

  test("a terminate-incapable composition composes no bound", async () => {
    const { result, terminateCalls } = await runScenario({
      label: "no-terminate-capability",
      boundMs: 1_000,
      callAgeMs: 5_000,
      evidence: COMPLETED_EVIDENCE,
      collectAfterPolls: 2,
      withTerminateCapability: false,
      advanceClock: false,
    });
    const data = dataOf(result);
    expect(data.result).toBe("finished");
    expect(terminateCalls).toEqual([]);
  });

  test("an unanswered running-call read leaves the bound absent and disclosed", async () => {
    const boundMs = 1_000;
    const read: RunningToolCallRead = async () => ({ ok: false, reason: "unreadable" });
    const { result, terminateCalls, elapsedMs } = await runScenario({
      label: "unanswered-read",
      boundMs,
      callAgeMs: null,
      evidence: COMPLETED_EVIDENCE,
      collectAfterPolls: 4,
      advanceClock: true,
      read,
    });
    // The session outlived the bound while the store could not answer: nothing
    // is fabricated, so the run continues.
    expect(elapsedMs).toBeGreaterThan(boundMs);
    const data = dataOf(result);
    expect(data.result).toBe("finished");
    expect(terminateCalls).toEqual([]);
    expect(evidenceRefsOf(result).some((ref) => ref.startsWith("tool-call-bound:"))).toBe(true);
  });
});
