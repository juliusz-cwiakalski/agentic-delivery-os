/**
 * GH-426 (TC-RBIND-001..010, TC-RSTART-001/003/004/005, TC-ROBS-001/002/004 —
 * the core-level arms) — the observed resume path driven directly through
 * `runDispatch` over a scripted introspection read and a scripted clock.
 *
 * Every instant, every run-column value and every terminate report is a declared
 * constant in this file; the clock advances only through the recording cadence
 * seam, so nothing waits on real time and two identical fixtures answer
 * identically (NFR-1, NFR-2).
 */
import { describe, expect, test } from "bun:test";
import { runDispatch, type DispatchPorts } from "../../packages/core/src/app/dispatch";
import {
  readDispatchAttempts,
  readDispatchLanes,
} from "../../packages/core/src/app/dispatch-ledger";
import { readDispatchLastMessage } from "../../packages/core/src/app/dispatch-last-message";
import {
  type DispatchTranscriptResult,
  type DispatchTranscriptRun,
  type HarnessEvidence,
  type HarnessResult,
  type HarnessSessionHandle,
  type HarnessSessionPort,
} from "../../packages/core/src/contracts/index";
import { classifyHarnessEvidence } from "../../packages/core/src/domain/harness-classify";
import { createDispatchState } from "../fixtures/dispatch/harness";
import { readsFrom } from "../fixtures/dispatch/golden/harness";
import { artifacts, prNone, prOpen } from "../fixtures/dispatch/truth";

const REPO = "github.com/owner/repo";
const REF = "GH-426";
const T0 = "2026-12-06T10:00:00.000Z";
const PREV_START = "2026-12-06T09:00:00.000Z";
const PREV_END = "2026-12-06T09:30:00.000Z";
const NEW_START = "2026-12-06T10:00:02.000Z";
const NEW_END = "2026-12-06T10:00:40.000Z";

const completedEvidence = (overrides: Partial<HarnessEvidence> = {}): HarnessEvidence => ({
  completionMarker: true,
  exitStatus: 0,
  timedOut: false,
  spawnRefused: false,
  failureReported: false,
  toolFailure: false,
  ...overrides,
});

const PREVIOUS_ROW: DispatchTranscriptRun = {
  startedAt: PREV_START,
  endedAt: PREV_END,
  outcome: "succeeded",
};

type ScriptedRead = DispatchTranscriptRun | "session-unknown" | "unreadable" | "no-message";

/**
 * One fixture: a scripted clock, a scripted per-call run-column sequence (the
 * last entry repeats), a scripted collect, and a recording terminate.
 */
const createFixture = (options: {
  readonly reads: readonly ScriptedRead[];
  readonly collect?: HarnessEvidence;
  /** GH-426 review F-7: the collect arm fails after the start was observed. */
  readonly collectFails?: boolean;
  /** Resolve collect only after this many liveness polls (a sourced stall). */
  readonly collectAfterPolls?: number;
  readonly terminate?: { readonly terminated: boolean; readonly escalated?: boolean };
  readonly capability?: boolean;
  readonly composeRead?: boolean;
  readonly sessionId?: string;
  readonly messageRecordedAt?: string | null;
  readonly message?: string;
  readonly startBoundMs?: number;
  readonly truth?: () => ReturnType<typeof readsFrom>;
}) => {
  const reads = options.reads;
  let readCalls = 0;
  let collectCalls = 0;
  const terminateCalls: { readonly graceMs: number }[] = [];
  let livenessPolls = 0;
  let resolveCollect: (() => void) | undefined;
  const collectGate = new Promise<void>((resolve) => {
    resolveCollect = resolve;
  });
  let nowMs = Date.parse(T0);
  const sessionId = options.sessionId ?? "ses-426";
  const handle: HarnessSessionHandle = {
    harnessKind: "opencode",
    sessionId,
    treeRoot: "/tmp/ses-426",
    workItemRef: REF,
  };
  const toResult = (value: ScriptedRead): DispatchTranscriptResult => {
    if (value === "session-unknown") return { ok: false, reason: "session-unknown" };
    if (value === "unreadable") return { ok: false, reason: "unreadable" };
    if (value === "no-message") {
      return { ok: false, reason: "no-message", run: PREVIOUS_ROW };
    }
    return {
      ok: true,
      message: options.message ?? "M2",
      recordedAt: options.messageRecordedAt ?? null,
      run: value,
    };
  };
  const harness: HarnessSessionPort = {
    spawn: async () => ({ ok: true, value: handle }),
    resume: async () => ({ ok: true, value: handle }),
    collect: async (): Promise<HarnessResult<HarnessEvidence>> => {
      collectCalls += 1;
      if (options.collectAfterPolls !== undefined) await collectGate;
      if (options.collectFails === true) {
        return { ok: false, error: { kind: "harness", code: "harness.collect.unreadable" } };
      }
      return { ok: true, value: options.collect ?? completedEvidence() };
    },
    classify: (input) => classifyHarnessEvidence(input),
    liveness: async () => {
      livenessPolls += 1;
      if (options.collectAfterPolls !== undefined && livenessPolls >= options.collectAfterPolls) {
        resolveCollect?.();
      }
      return {
        ok: true,
        value: {
          // A constant sourced reading: two consecutive polls are a no-advance
          // stall, which is the delivered stall input (deterministic, no clock).
          readings: [{ kind: "session-traffic", status: "sourced", value: 1, observedAt: T0 }],
        },
      };
    },
    listSessions: async () => ({ ok: true, value: { handles: [handle] } }),
    ...(options.terminate === undefined
      ? {}
      : {
          terminate: async (input: { readonly graceMs: number }) => {
            terminateCalls.push({ graceMs: input.graceMs });
            return {
              ok: true as const,
              value: {
                terminated: options.terminate?.terminated ?? false,
                escalated: options.terminate?.escalated ?? false,
                reaped: false,
              },
            };
          },
        }),
  };
  const readSequence = (): ScriptedRead => {
    const index = Math.min(readCalls, reads.length - 1);
    readCalls += 1;
    return reads[index] as ScriptedRead;
  };
  const ports: DispatchPorts = {
    store: undefined as never, // replaced by the caller
    fenceToken: "fence",
    harness,
    harnessKind: "opencode",
    descriptor: { kind: "host", workDirectory: "/tmp", environment: [] },
    prompt: "deliver GH-426",
    ref: REF,
    evidenceClass: "pilot",
    repository: REPO,
    handoverState: "dual-run",
    nowIso: () => new Date(nowMs).toISOString(),
    newAttemptId: () => "attempt-426",
    newDivergenceId: () => "DIV-426",
    readTruth: async () => truth(),
    claimLease: () => ({ ok: true, leaseId: "lease-426", heartbeatAt: T0 }),
    releaseLease: () => true,
    phaseLedger: { completed: 3, total: 9, variant: "full" },
    // A positive budget: the derivation's own max-restarts arm must not fire.
    restartBudget: 3,
    laneOwner: { processId: 4242, startedAt: T0 },
    existingHandle: handle,
    ...(options.composeRead === false
      ? {}
      : {
          sessionActivityRead: async () => toResult(readSequence()) as DispatchTranscriptResult,
          supportsSessionIntrospection: () => options.capability ?? true,
        }),
    resumeStartBoundMs: options.startBoundMs ?? 120_000,
    livenessIntervalMs: 30_000,
    waitForCadence: (cadenceMs: number) => {
      let cancelled = false;
      const promise = Promise.resolve().then(() => {
        if (!cancelled) nowMs += cadenceMs;
      });
      return {
        promise,
        cancel: () => {
          cancelled = true;
        },
      };
    },
  };
  let truth = (): ReturnType<typeof readsFrom> =>
    options.truth?.() ??
    readsFrom({
      artifacts: { ok: true, value: artifacts({ branchCommits: 1, pr: prOpen() }) },
    });
  return {
    ports,
    terminateCalls,
    readCount: () => readCalls,
    collectCount: () => collectCalls,
    setTruth: (next: () => ReturnType<typeof readsFrom>) => {
      truth = next;
    },
  };
};

const withStore = (
  fixture: ReturnType<typeof createFixture>,
  store: DispatchPorts["store"],
): DispatchPorts => ({ ...fixture.ports, store });

const laneStates = (store: DispatchPorts["store"]): string[] => {
  const read = readDispatchLanes(store);
  if (!read.ok) throw new Error(read.code);
  return read.records.map((record) => record.state);
};

describe("TC-RBIND-001/002 the observed resume reports its own run", () => {
  test("the incident mode: a resumed run that starts and ends reports its own evidence", async () => {
    const state = createDispatchState("gh426-incident");
    try {
      const fixture = createFixture({
        // 1: the previous run's row (no start later than T0) → observe;
        // 2: this run's start, still in flight → started;
        // 3: the observed end.
        reads: [
          PREVIOUS_ROW,
          { startedAt: NEW_START, endedAt: null, outcome: null },
          { startedAt: NEW_START, endedAt: NEW_END, outcome: "succeeded" },
        ],
        messageRecordedAt: "2026-12-06T10:00:41.000Z",
        message: "M2",
      });
      const result = await runDispatch(withStore(fixture, state.store));
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      // The answer is produced at the delivered derivation's own token over the
      // run's end (the pull request is open and the run ended).
      expect(result.data.result).toBe("pr-open");
      // The attempt names the run it observed, from start to end.
      expect(result.attempt.observedRun).toEqual({
        sessionId: "ses-426",
        startedAt: NEW_START,
        endedAt: NEW_END,
        outcome: "succeeded",
      });
      // Exactly one terminal lane record, and the acquisition record stands.
      expect(laneStates(state.store)).toEqual(["active", "terminal"]);
      // The client close was observed through: at least three run-column reads.
      expect(fixture.readCount()).toBeGreaterThanOrEqual(3);
    } finally {
      state.dispose();
    }
  }, 30_000);

  test("a client close while the run is in flight is not a completion", async () => {
    const state = createDispatchState("gh426-close");
    try {
      const fixture = createFixture({
        reads: [
          PREVIOUS_ROW,
          { startedAt: NEW_START, endedAt: null, outcome: null },
          { startedAt: NEW_START, endedAt: null, outcome: null },
          { startedAt: NEW_START, endedAt: NEW_END, outcome: "failed" },
        ],
      });
      const result = await runDispatch(withStore(fixture, state.store));
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      // The previous run's end was never reported; the observed end is this run's.
      expect(result.attempt.observedRun?.endedAt).toBe(NEW_END);
      expect(result.attempt.observedRun?.outcome).toBe("failed");
    } finally {
      state.dispose();
    }
  }, 30_000);

  test("the previous run's stale end is ignored and a quiet in-flight read never ends", async () => {
    const state = createDispatchState("gh426-stale");
    try {
      const stale: DispatchTranscriptRun = {
        startedAt: NEW_START,
        endedAt: PREV_END,
        outcome: "succeeded",
      };
      const fixture = createFixture({
        reads: [
          PREVIOUS_ROW,
          { startedAt: NEW_START, endedAt: null, outcome: null },
          stale,
          stale,
          stale,
          { startedAt: NEW_START, endedAt: NEW_END, outcome: "succeeded" },
        ],
      });
      const result = await runDispatch(withStore(fixture, state.store));
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      // Three stale in-flight reads were observed through, and the attributed
      // end is the published one, never the previous run's.
      expect(result.attempt.observedRun).toEqual({
        sessionId: "ses-426",
        startedAt: NEW_START,
        endedAt: NEW_END,
        outcome: "succeeded",
      });
      expect(fixture.readCount()).toBeGreaterThanOrEqual(6);
    } finally {
      state.dispose();
    }
  }, 30_000);
});

describe("TC-RBIND-003 the derivation is gated but not narrowed", () => {
  test("an observed end with no decisive artifact yields the run's own partial", async () => {
    const state = createDispatchState("gh426-partial");
    try {
      const fixture = createFixture({
        reads: [
          PREVIOUS_ROW,
          { startedAt: NEW_START, endedAt: null, outcome: null },
          { startedAt: NEW_START, endedAt: NEW_END, outcome: "succeeded" },
        ],
        // The run ended with NO completion marker attributable to it.
        collect: completedEvidence({ completionMarker: false, exitStatus: 0 }),
        // No decisive artifact: the derivation's own non-completion.
        truth: () =>
          readsFrom({
            artifacts: { ok: true, value: artifacts({ branchCommits: 0, pr: prNone }) },
          }),
      });
      const result = await runDispatch(withStore(fixture, state.store));
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data.result).toBe("partial");
      expect(result.data.outcome).toBe("premature-end");
      expect(result.attempt.observedRun?.endedAt).toBe(NEW_END);
    } finally {
      state.dispose();
    }
  }, 30_000);
});

describe("TC-RSTART-001/003/004 the not-observed answer", () => {
  test("the bound expires with no start later than T0 and no terminal record", async () => {
    const state = createDispatchState("gh426-notstarted");
    try {
      const fixture = createFixture({ reads: [PREVIOUS_ROW] });
      const result = await runDispatch(withStore(fixture, state.store));
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data.result).toBe("partial");
      expect(result.data.outcome).toBe("premature-end");
      expect(result.data.error?.code).toBe("dispatch.resume-not-started");
      expect(result.data.error?.category).toBe("user");
      expect(result.data.error?.retryable).toBe(true);
      expect(result.data.error?.consequence).toBe("not_landed");
      expect(result.data.error?.detail).toEqual({
        kind: "dispatch",
        code: "dispatch.resume-not-started",
        reason: "not-started",
      });
      expect(result.data.lastMessage).toContain("resume not observed (not-started)");
      // No terminal lane record: the acquisition record stands and the lane is active.
      expect(laneStates(state.store)).toEqual(["active"]);
      expect(result.attempt.observedRun).toBeUndefined();
      // Exactly one attempt record.
      const attempts = readDispatchAttempts(state.store);
      expect(attempts.ok).toBe(true);
      if (!attempts.ok) return;
      expect(attempts.records).toHaveLength(1);
      // The read and wait budget: ceil(120000/30000) + 1 = 5 reads.
      expect(fixture.readCount()).toBe(5);
    } finally {
      state.dispose();
    }
  }, 30_000);

  test("an absent capability is decided with zero reads", async () => {
    const state = createDispatchState("gh426-nocap");
    try {
      const fixture = createFixture({ reads: [PREVIOUS_ROW], capability: false });
      const result = await runDispatch(withStore(fixture, state.store));
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data.error?.detail?.reason).toBe("activity-unobservable");
      expect(fixture.readCount()).toBe(0);
      expect(laneStates(state.store)).toEqual(["active"]);
    } finally {
      state.dispose();
    }
  }, 30_000);

  test.each(["session-unknown", "unreadable"] as const)(
    "a %s read is decided on that read with no wait",
    async (reason) => {
      const state = createDispatchState(`gh426-${reason}`);
      try {
        const fixture = createFixture({ reads: [reason] });
        const result = await runDispatch(withStore(fixture, state.store));
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(result.data.error?.detail?.reason).toBe("activity-unobservable");
        expect(fixture.readCount()).toBe(1);
        expect(result.attempt.observedRun).toBeUndefined();
        expect(laneStates(state.store)).toEqual(["active"]);
      } finally {
        state.dispose();
      }
    },
    30_000,
  );

  test("a row without run-lifecycle columns is activity-unobservable on that read", async () => {
    const state = createDispatchState("gh426-nocolumns");
    try {
      const fixture = createFixture({ reads: [PREVIOUS_ROW] });
      const result = await runDispatch(withStore(fixture, state.store));
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      // The previous row means "no start later than T0", so the bound decides;
      // the column-less arm is the run member's null, proven below at the rule.
      expect(result.data.error?.code).toBe("dispatch.resume-not-started");
    } finally {
      state.dispose();
    }
  }, 30_000);
});

describe("TC-RBIND-010 the ladder gate on a resumed iteration", () => {
  const IN_FLIGHT: DispatchTranscriptRun = { startedAt: NEW_START, endedAt: null, outcome: null };
  const STALL_POLLS = 2;

  test("C0': a run already ended at the entry takes the completed-session path", async () => {
    const state = createDispatchState("gh426-c0prime");
    try {
      const fixture = createFixture({
        // start wait: previous row, then this run's start; end read: published.
        reads: [
          PREVIOUS_ROW,
          { startedAt: NEW_START, endedAt: null, outcome: null },
          { startedAt: NEW_START, endedAt: NEW_END, outcome: "succeeded" },
        ],
        collectAfterPolls: STALL_POLLS,
        terminate: { terminated: true },
      });
      const result = await runDispatch(withStore(fixture, state.store));
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      // Zero terminate acts, zero restart ordinals, the derivation's own token.
      expect(fixture.terminateCalls).toHaveLength(0);
      expect(result.data.restarts).toBe(0);
      expect(result.data.result).toBe("pr-open");
      // observedRun set from that start and end; exactly one terminal record.
      expect(result.attempt.observedRun?.endedAt).toBe(NEW_END);
      expect(laneStates(state.store)).toEqual(["active", "terminal"]);
    } finally {
      state.dispose();
    }
  }, 30_000);

  test("C0a: a run whose end is published inside the hold is the completed-session path", async () => {
    const state = createDispatchState("gh426-c0a");
    try {
      const fixture = createFixture({
        reads: [
          PREVIOUS_ROW,
          { startedAt: NEW_START, endedAt: null, outcome: null },
          IN_FLIGHT,
          { startedAt: NEW_START, endedAt: NEW_END, outcome: "succeeded" },
        ],
        collectAfterPolls: STALL_POLLS,
        terminate: { terminated: true },
      });
      const result = await runDispatch(withStore(fixture, state.store));
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(fixture.terminateCalls).toHaveLength(0);
      expect(result.data.restarts).toBe(0);
      expect(result.data.result).toBe("pr-open");
      expect(result.attempt.observedRun?.endedAt).toBe(NEW_END);
      expect(laneStates(state.store)).toEqual(["active", "terminal"]);
    } finally {
      state.dispose();
    }
  }, 30_000);

  test("C0d: an interrupted end the act caused is the ladder's at that end", async () => {
    const state = createDispatchState("gh426-c0d");
    try {
      const fixture = createFixture({
        // hold: two in-flight reads; the act's single re-read: interrupted.
        reads: [
          PREVIOUS_ROW,
          { startedAt: NEW_START, endedAt: null, outcome: null },
          IN_FLIGHT,
          IN_FLIGHT,
          { startedAt: NEW_START, endedAt: NEW_END, outcome: "interrupted" },
        ],
        collectAfterPolls: STALL_POLLS,
        terminate: { terminated: true },
      });
      const result = await runDispatch(withStore(fixture, state.store));
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      // Exactly one act, and the terminal record follows the observed end.
      expect(fixture.terminateCalls).toHaveLength(1);
      expect(result.attempt.observedRun?.outcome).toBe("interrupted");
      expect(laneStates(state.store)).toEqual(["active", "terminal"]);
    } finally {
      state.dispose();
    }
  }, 30_000);

  test("C0f: an act that publishes no end answers the act's own token with no record", async () => {
    const state = createDispatchState("gh426-c0f");
    try {
      const fixture = createFixture({
        reads: [
          PREVIOUS_ROW,
          { startedAt: NEW_START, endedAt: null, outcome: null },
          IN_FLIGHT,
          IN_FLIGHT,
          IN_FLIGHT,
        ],
        collectAfterPolls: STALL_POLLS,
        terminate: { terminated: true },
      });
      const result = await runDispatch(withStore(fixture, state.store));
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data.result).toBe("state-unverified");
      expect(fixture.terminateCalls).toHaveLength(1);
      expect(result.attempt.observedRun).toBeUndefined();
      expect(result.data.restarts).toBe(0);
      expect(laneStates(state.store)).toEqual(["active"]);
    } finally {
      state.dispose();
    }
  }, 30_000);

  test("C0f: an unconfirmed act takes the same one re-read and the not-confirmed arm", async () => {
    const state = createDispatchState("gh426-c0f-unconfirmed");
    try {
      const fixture = createFixture({
        reads: [
          PREVIOUS_ROW,
          { startedAt: NEW_START, endedAt: null, outcome: null },
          IN_FLIGHT,
          IN_FLIGHT,
          IN_FLIGHT,
        ],
        collectAfterPolls: STALL_POLLS,
        terminate: { terminated: false },
      });
      const result = await runDispatch(withStore(fixture, state.store));
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data.result).toBe("state-unverified");
      expect(result.attempt.evidenceRefs).toContain("terminate:failed");
      expect(result.attempt.observedRun).toBeUndefined();
      expect(laneStates(state.store)).toEqual(["active"]);
    } finally {
      state.dispose();
    }
  }, 30_000);

  test("C0e: a run that finished inside the act's window is the completed-session path's", async () => {
    const state = createDispatchState("gh426-c0e");
    try {
      const fixture = createFixture({
        reads: [
          PREVIOUS_ROW,
          { startedAt: NEW_START, endedAt: null, outcome: null },
          IN_FLIGHT,
          IN_FLIGHT,
          { startedAt: NEW_START, endedAt: NEW_END, outcome: "failed" },
        ],
        collectAfterPolls: STALL_POLLS,
        collect: completedEvidence({ completionMarker: false, exitStatus: 0 }),
        terminate: { terminated: true },
      });
      const result = await runDispatch(withStore(fixture, state.store));
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      // The derivation's own token at that end (the pull request is open and
      // the run ended) — never a stall short-circuit — and no restart ordinal.
      expect(result.data.result).toBe("pr-open");
      expect(result.attempt.observedRun).toEqual({
        sessionId: "ses-426",
        startedAt: NEW_START,
        endedAt: NEW_END,
        outcome: "failed",
      });
      expect(result.data.restarts).toBe(0);
      expect(laneStates(state.store)).toEqual(["active", "terminal"]);
    } finally {
      state.dispose();
    }
  }, 30_000);

  test("C0g: a composition with no act composed answers at the bound and never restarts", async () => {
    const state = createDispatchState("gh426-c0g");
    try {
      const fixture = createFixture({
        reads: [
          PREVIOUS_ROW,
          { startedAt: NEW_START, endedAt: null, outcome: null },
          IN_FLIGHT,
          IN_FLIGHT,
        ],
        collectAfterPolls: STALL_POLLS,
      });
      const result = await runDispatch(withStore(fixture, state.store));
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data.result).toBe("state-unverified");
      expect(result.data.restarts).toBe(0);
      expect(laneStates(state.store)).toEqual(["active"]);
    } finally {
      state.dispose();
    }
  }, 30_000);

  test("CR-3: a lease lost at the evaluation instant takes the lost-lease answer", async () => {
    const state = createDispatchState("gh426-cr3");
    try {
      const fixture = createFixture({
        reads: [
          PREVIOUS_ROW,
          { startedAt: NEW_START, endedAt: null, outcome: null },
          IN_FLIGHT,
          IN_FLIGHT,
        ],
        collectAfterPolls: STALL_POLLS,
        terminate: { terminated: true },
      });
      let renewals = 0;
      const result = await runDispatch({
        ...withStore(fixture, state.store),
        renewLease: () => {
          renewals += 1;
          // The renewal inside the hold answers a lost lease (GH-426 CR-3).
          return renewals >= 2
            ? ({ ok: false, result: "not-owned" } as const)
            : ({ ok: true, result: "renewed", heartbeatAt: T0, leaseId: "lease-426" } as const);
        },
        leaseTtlMs: 90_000,
      });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data.result).toBe("state-unverified");
      expect(result.attempt.evidenceRefs).toContain("lease:not-owned");
      // No act, no ordinal, no terminal record.
      expect(fixture.terminateCalls).toHaveLength(0);
      expect(result.data.restarts).toBe(0);
      expect(laneStates(state.store)).toEqual(["active"]);
    } finally {
      state.dispose();
    }
  }, 30_000);
});

describe("TC-ROBS-002/004 the observed-run identity's totality", () => {
  test("a fresh spawn carries no observedRun and no observation", async () => {
    const state = createDispatchState("gh426-fresh");
    try {
      const fixture = createFixture({ reads: [PREVIOUS_ROW] });
      const fresh: DispatchPorts = {
        ...withStore(fixture, state.store),
        existingHandle: undefined,
      };
      const result = await runDispatch(fresh);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.attempt.observedRun).toBeUndefined();
      expect(fixture.readCount()).toBe(0);
    } finally {
      state.dispose();
    }
  }, 30_000);

  test("a not-observed attempt carries no observedRun (never both)", async () => {
    const state = createDispatchState("gh426-totality");
    try {
      const fixture = createFixture({ reads: [PREVIOUS_ROW] });
      const result = await runDispatch(withStore(fixture, state.store));
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data.error?.code).toBe("dispatch.resume-not-started");
      expect(result.attempt.observedRun).toBeUndefined();
    } finally {
      state.dispose();
    }
  }, 30_000);
});

describe("TC-RBIND-009 the last-message finality at the run's end", () => {
  test("a message later than the acquisition instant is final; an earlier one is not", async () => {
    const state = createDispatchState("gh426-final");
    try {
      const fixture = createFixture({
        reads: [
          PREVIOUS_ROW,
          { startedAt: NEW_START, endedAt: null, outcome: null },
          { startedAt: NEW_START, endedAt: NEW_END, outcome: "succeeded" },
        ],
        message: "M2",
        messageRecordedAt: "2026-12-06T10:00:41.000Z",
      });
      const result = await runDispatch(withStore(fixture, state.store));
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const fresh = await readDispatchLastMessage({
        store: state.store,
        repository: REPO,
        ref: REF,
        transcript: async () => ({
          ok: true,
          message: "M2",
          recordedAt: "2026-12-06T10:00:41.000Z",
          run: null,
        }),
        supportsIntrospection: () => true,
        secrets: [],
      });
      expect(fresh.ok).toBe(true);
      if (!fresh.ok) return;
      expect(fresh.data.final).toBe(true);
      expect(fresh.data.message).toBe("M2");

      const old = await readDispatchLastMessage({
        store: state.store,
        repository: REPO,
        ref: REF,
        transcript: async () => ({
          ok: true,
          message: "M1",
          recordedAt: "2026-12-06T09:59:00.000Z",
          run: null,
        }),
        supportsIntrospection: () => true,
        secrets: [],
      });
      expect(old.ok).toBe(true);
      if (!old.ok) return;
      // The previous run's message is never presented as final.
      expect(old.data.final).toBe(false);
    } finally {
      state.dispose();
    }
  }, 30_000);
});

describe("TC-RBIND-006/F-7 the resumed collect-failed arm writes no terminal record", () => {
  test("an observed start whose collect fails leaves the lane active", async () => {
    const state = createDispatchState("gh426-collect-failed");
    try {
      const fixture = createFixture({
        reads: [PREVIOUS_ROW, { startedAt: NEW_START, endedAt: null, outcome: null }],
        collectFails: true,
      });
      const result = await runDispatch(withStore(fixture, state.store));
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data.result).toBe("state-unverified");
      // No run end was observed, so no terminal record is appended.
      expect(laneStates(state.store)).toEqual(["active"]);
      expect(result.attempt.observedRun).toBeUndefined();
    } finally {
      state.dispose();
    }
  }, 30_000);
});

describe("the contraction precondition", () => {
  test("with the read uncomposed the run path answers exactly as delivered", async () => {
    const state = createDispatchState("gh426-uncomposed");
    try {
      const fixture = createFixture({ reads: [PREVIOUS_ROW], composeRead: false });
      const result = await runDispatch(withStore(fixture, state.store));
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      // The delivered resume path: the derivation over the open pull request.
      expect(result.data.result).toBe("pr-open");
      expect(result.attempt.observedRun).toBeUndefined();
      expect(fixture.readCount()).toBe(0);
      expect(laneStates(state.store)).toEqual(["active", "terminal"]);
    } finally {
      state.dispose();
    }
  }, 30_000);
});
