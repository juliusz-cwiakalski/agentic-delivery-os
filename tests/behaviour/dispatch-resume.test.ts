/**
 * TC-RESUME-001 (phase 5) — a resume prompt resumes the existing lane, records
 * the resume mode and prefill acknowledgement, and skips completed phases
 * without a fresh spawn.
 */
import { describe, expect, test } from "bun:test";
import { readOperatorStatus } from "../../packages/core/src/app/dispatch-lane-view";
import {
  appendDispatchLane,
  isDispatchLaneRecord,
  readDispatchAttempts,
  readDispatchLanes,
} from "../../packages/core/src/app/dispatch-ledger";
import {
  BLOCKER_QUESTION_TYPES,
  type CapsuleEvent,
  DISPATCH_LANE_PAYLOAD_SCHEMA,
  type DispatchLaneRecord,
  type HarnessEvidence,
  type HarnessLivenessReport,
  type HarnessSessionHandle,
  type HarnessSessionPort,
  QUALITY_GATES_GATE_SET,
} from "../../packages/core/src/contracts/index";
import { classifyHarnessEvidence } from "../../packages/core/src/domain/harness-classify";
import * as dispatchResumeModule from "../../packages/core/src/domain/dispatch-resume";
import type { RecordedGateOutcome } from "../../packages/core/src/domain/gate-reuse";
import { readBlockerLedger, readEconomicsRecords } from "../../packages/core/src/state/index";
import { createCommandScenario, readsFrom } from "../fixtures/dispatch/golden/harness";
import { COMPLETED_EVIDENCE, createDispatchState } from "../fixtures/dispatch/harness";
import { artifacts, readOk } from "../fixtures/dispatch/truth";

describe("TC-RESUME-001 resume records re-entry mode and skips completed phases", () => {
  test("an adapter without resume injection records resume-prompt-reentry", async () => {
    const scenario = createCommandScenario({
      evidence: COMPLETED_EVIDENCE,
      lane: {
        completedPhases: ["clarify_scope", "specification", "test_planning", "delivery_planning"],
        adapterSupportsResumeInjection: false,
        restartCount: 0,
        prefillCost: 100,
        uniqueProgress: 200,
      },
    });
    try {
      const run = await scenario.invoke([
        "dispatch",
        "GH-301",
        "--resume-prompt",
        "plan tier: full",
        "--json",
      ]);
      expect(run.exit).toBe(0);
      expect(run.envelope?.data?.result).toBe("pr-open");
      expect(scenario.scripted.calls).toContain("resume");
      expect(scenario.scripted.calls).not.toContain("spawn");
      const read = readDispatchAttempts(scenario.state.store);
      expect(read.ok).toBe(true);
      if (!read.ok) return;
      expect(read.records).toHaveLength(1);
      expect(read.records[0]?.resumeMode).toBe("resume-prompt-reentry");
      expect(read.records[0]?.prefillCostAcknowledged).toBe(true);
    } finally {
      scenario.dispose();
    }
  }, 30_000);

  test("an adapter with resume injection attaches and continues without re-entry cost", async () => {
    const scenario = createCommandScenario({
      evidence: COMPLETED_EVIDENCE,
      lane: {
        completedPhases: ["clarify_scope"],
        adapterSupportsResumeInjection: true,
        restartCount: 0,
      },
    });
    try {
      const run = await scenario.invoke([
        "dispatch",
        "GH-301",
        "--resume-prompt",
        "continue",
        "--json",
      ]);
      expect(run.exit).toBe(0);
      const read = readDispatchAttempts(scenario.state.store);
      expect(read.ok && read.records[0]?.resumeMode).toBe("attach-continue");
      expect(read.ok && read.records[0]?.prefillCostAcknowledged).toBe(false);
    } finally {
      scenario.dispose();
    }
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* GH-596 — environmental gate stop red tests (TC-01, TC-03..05, TC-15..17,  */
/* TC-22, TC-24). The new cases are red until PH-02 implements the exception. */
/* ------------------------------------------------------------------------- */

const REPOSITORY = "github.com/owner/repo";
const REF = "GH-301";
const NOW = "2026-11-08T10:00:00.000Z";
const STOP_RECORDED_AT = "2026-11-08T10:00:01.000Z";
const COOL_DOWN_UNTIL = "2026-11-08T10:05:00.000Z";
const LANE_OWNER = { processId: 1, startedAt: NOW } as const;
const HEAD_SHA = "a".repeat(40);

type StopLaneRecord = DispatchLaneRecord & {
  readonly stopCause?: string;
  readonly parkReason?: string;
  readonly eligibleAt?: {
    readonly hostLoadBelow: number;
    readonly coolDownUntil: string;
  };
  readonly readmissionCount?: number;
};

type GateStopFact = {
  readonly outcome: RecordedGateOutcome;
  readonly recordedAt: string;
  readonly workflowState: "gates";
};

const stopView = (record: DispatchLaneRecord): StopLaneRecord => record as StopLaneRecord;

const hasOwn = (record: object, name: string): boolean =>
  Object.prototype.hasOwnProperty.call(record, name);

const laneOutcome = (reason: string, verdict = "fail"): RecordedGateOutcome => ({
  gateSet: `${QUALITY_GATES_GATE_SET}:acceptance`,
  headSha: HEAD_SHA,
  gates: [{ gateId: "acceptance", verdict, reason }],
});

const environmentalFact = (recordedAt: string = STOP_RECORDED_AT): GateStopFact => ({
  outcome: laneOutcome("aggregate-check-timed-out"),
  recordedAt,
  workflowState: "gates",
});

const nonEnvironmentalFact = (recordedAt: string = STOP_RECORDED_AT): GateStopFact => ({
  outcome: laneOutcome("aggregate-check-failed"),
  recordedAt,
  workflowState: "gates",
});

const passFact = (recordedAt: string = STOP_RECORDED_AT): GateStopFact => ({
  outcome: laneOutcome("aggregate-check-passed", "pass"),
  recordedAt,
  workflowState: "gates",
});

const lanesOf = (
  scenario: ReturnType<typeof createCommandScenario>,
): readonly DispatchLaneRecord[] => {
  const read = readDispatchLanes(scenario.state.store);
  if (!read.ok) throw new Error(`lane read failed: ${read.code}`);
  return read.records;
};

const attemptsOf = (scenario: ReturnType<typeof createCommandScenario>) => {
  const read = readDispatchAttempts(scenario.state.store);
  if (!read.ok) throw new Error(`attempt read failed: ${read.code}`);
  return read.records;
};

const terminalRecordsOf = (records: readonly DispatchLaneRecord[]): readonly StopLaneRecord[] =>
  records.map(stopView).filter((record) => record.state === "terminal");

const activeStopRecordsOf = (records: readonly DispatchLaneRecord[]): readonly StopLaneRecord[] =>
  records
    .map(stopView)
    .filter((record) => record.state === "active" && record.stopCause !== undefined);

const acquisitionRecordsOf = (records: readonly DispatchLaneRecord[]): readonly StopLaneRecord[] =>
  records
    .map(stopView)
    .filter((record) => record.state === "active" && record.stopCause === undefined);

const blockersOf = (scenario: ReturnType<typeof createCommandScenario>) => {
  const read = readBlockerLedger(scenario.state.store);
  if (!read.ok) throw new Error(`blocker read failed: ${read.code}`);
  return read.value.questions;
};

const economicsOf = (scenario: ReturnType<typeof createCommandScenario>) => {
  const read = readEconomicsRecords(scenario.state.store, REF);
  if (!read.ok) throw new Error(`economics read failed: ${read.code}`);
  return read;
};

const seedLaneRecord = (overrides: Record<string, unknown> = {}): DispatchLaneRecord =>
  ({
    schema: DISPATCH_LANE_PAYLOAD_SCHEMA,
    ref: REF,
    repository: REPOSITORY,
    attemptId: "attempt-seed",
    sessionId: "session-seed",
    harnessKind: "opencode",
    owner: LANE_OWNER,
    iterationOrdinal: 1,
    restartsConsumed: 0,
    state: "active",
    recordedAt: NOW,
    ...overrides,
  }) as unknown as DispatchLaneRecord;

const dispatchResumeExports = dispatchResumeModule as unknown as Readonly<Record<string, unknown>>;

const selectGateStop = (input: {
  readonly events: readonly CapsuleEvent[];
  readonly headSha: string;
  readonly referenceInstant?: string;
}): GateStopFact | undefined => {
  const fn = dispatchResumeExports["selectGateStop"];
  if (typeof fn !== "function") {
    throw new Error("selectGateStop is not exported by domain/dispatch-resume");
  }
  return (fn as (value: typeof input) => GateStopFact | undefined)(input);
};

const capsuleGateEvent = (occurredAt: string): CapsuleEvent => ({
  schemaId: "delivery.capsule.event.v4",
  sequence: 1,
  eventKey: "gate-1",
  workItemRef: "GH-596",
  runId: "run-1",
  kind: "gate.outcome",
  writer: "verify",
  occurredAt,
  payload: {
    gateSet: `${QUALITY_GATES_GATE_SET}:acceptance`,
    headSha: HEAD_SHA,
    gates: [{ gateId: "acceptance", verdict: "fail", reason: "aggregate-check-timed-out" }],
  },
});

describe("TC-01 GH-596 environmental versus non-environmental gate stop records", () => {
  test("an environmental stop is an active record with typed cause, reason and eligibleAt", async () => {
    const scenario = createCommandScenario({
      label: "gh596-tc01-env",
      evidence: COMPLETED_EVIDENCE,
      nowIso: () => NOW,
      laneOwner: LANE_OWNER,
      hostLoad: 0,
      gateStop: ({ harnessCalls }) => (harnessCalls === 1 ? environmentalFact() : undefined),
    });
    try {
      const run = await scenario.invoke(["dispatch", REF, "--json"]);
      expect(run.exit).toBe(0);
      const records = lanesOf(scenario);
      const stops = activeStopRecordsOf(records);
      expect(stops).toHaveLength(1);
      const stop = stops[0];
      expect(stop?.state).toBe("active");
      expect(stop?.stopCause).toBe("environmental");
      expect(stop?.parkReason).toBe("environmental");
      expect(stop?.parkReason?.startsWith("parked:")).toBe(false);
      expect(stop?.eligibleAt).toEqual({
        hostLoadBelow: 4,
        coolDownUntil: COOL_DOWN_UNTIL,
      });
      expect(stop?.readmissionCount).toBe(1);
      expect(hasOwn(stop ?? {}, "lastToken")).toBe(false);
      expect(hasOwn(stop ?? {}, "lastOutcome")).toBe(false);
      expect(scenario.calls.resumePrompts).toHaveLength(1);
    } finally {
      scenario.dispose();
    }
  }, 30_000);

  test("the declared threshold and cool-down overrides shape eligibleAt", async () => {
    const scenario = createCommandScenario({
      label: "gh596-tc01-override",
      evidence: COMPLETED_EVIDENCE,
      nowIso: () => NOW,
      laneOwner: LANE_OWNER,
      hostLoad: 5,
      environmentalLoadThreshold: 7,
      environmentalCoolDownMs: 60_000,
      gateStop: ({ harnessCalls }) => (harnessCalls === 1 ? environmentalFact() : undefined),
    });
    try {
      const run = await scenario.invoke(["dispatch", REF, "--json"]);
      expect(run.exit).toBe(0);
      const stop = activeStopRecordsOf(lanesOf(scenario))[0];
      expect(stop?.eligibleAt).toEqual({
        hostLoadBelow: 7,
        coolDownUntil: "2026-11-08T10:01:00.000Z",
      });
    } finally {
      scenario.dispose();
    }
  }, 30_000);

  test("a non-environmental stop ends with a terminal record carrying no eligibleAt", async () => {
    const scenario = createCommandScenario({
      label: "gh596-tc01-non-env",
      evidence: COMPLETED_EVIDENCE,
      nowIso: () => NOW,
      laneOwner: LANE_OWNER,
      hostLoad: 0,
      gateStop: () => nonEnvironmentalFact(),
    });
    try {
      const run = await scenario.invoke(["dispatch", REF, "--json"]);
      expect(run.exit).toBe(0);
      const records = lanesOf(scenario);
      expect(activeStopRecordsOf(records)).toHaveLength(0);
      const terminals = terminalRecordsOf(records);
      expect(terminals).toHaveLength(1);
      const terminal = terminals[0];
      expect(terminal?.stopCause).toBe("non-environmental");
      expect(terminal?.parkReason).toBe("non-environmental");
      expect(terminal?.parkReason?.startsWith("parked:")).toBe(false);
      expect(terminal?.readmissionCount).toBe(0);
      expect(hasOwn(terminal ?? {}, "eligibleAt")).toBe(false);
      expect(scenario.calls.resumePrompts).toHaveLength(0);
    } finally {
      scenario.dispose();
    }
  }, 30_000);

  test("a pass or absent outcome records no stop fields and no re-admission", async () => {
    for (const variant of ["absent", "pass"] as const) {
      const scenario = createCommandScenario({
        label: `gh596-tc01-${variant}`,
        evidence: COMPLETED_EVIDENCE,
        nowIso: () => NOW,
        laneOwner: LANE_OWNER,
        hostLoad: 0,
        ...(variant === "pass" ? { gateStop: () => passFact() } : {}),
      });
      try {
        const run = await scenario.invoke(["dispatch", REF, "--json"]);
        expect(run.exit).toBe(0);
        const records = lanesOf(scenario);
        expect(activeStopRecordsOf(records)).toHaveLength(0);
        const terminals = terminalRecordsOf(records);
        expect(terminals).toHaveLength(1);
        const terminal = terminals[0];
        expect(hasOwn(terminal ?? {}, "stopCause")).toBe(false);
        expect(hasOwn(terminal ?? {}, "parkReason")).toBe(false);
        expect(hasOwn(terminal ?? {}, "eligibleAt")).toBe(false);
        expect(scenario.calls.resumePrompts).toHaveLength(0);
      } finally {
        scenario.dispose();
      }
    }
  }, 30_000);
});

describe("TC-03 GH-596 eligible-at gating, two re-admissions and the third-stop blocker", () => {
  test("no resume while ineligible, lease renewal during wait, then the cool-down arm resumes with the lifecycle prompt", async () => {
    let clockMs = Date.parse(NOW);
    const waitResumeCounts: number[] = [];
    const waitTimes: number[] = [];
    const renewalTimes: number[] = [];
    let scenario: ReturnType<typeof createCommandScenario> | undefined;
    scenario = createCommandScenario({
      label: "gh596-tc03-cooldown",
      evidence: COMPLETED_EVIDENCE,
      nowIso: () => new Date(clockMs).toISOString(),
      laneOwner: LANE_OWNER,
      hostLoad: 8,
      prompt: (ref) => `lifecycle prompt for ${ref}`,
      gateStop: ({ harnessCalls }) => (harnessCalls === 1 ? environmentalFact() : undefined),
      livenessIntervalMs: 30_000,
      leaseTtlMs: 90_000,
      claim: { ok: true, leaseId: "lease-1", heartbeatAt: NOW },
      renewLease: ({ expectedHeartbeatAt }) => {
        renewalTimes.push(Date.parse(new Date(clockMs).toISOString()));
        expect(expectedHeartbeatAt.length).toBeGreaterThan(0);
        return {
          ok: true,
          result: "renewed",
          heartbeatAt: new Date(clockMs).toISOString(),
          leaseId: "lease-1",
        };
      },
      waitForCadence: (ms) => {
        waitTimes.push(clockMs);
        waitResumeCounts.push(scenario?.calls.resumePrompts.length ?? 0);
        clockMs += ms;
        return { promise: Promise.resolve(), cancel: () => {} };
      },
    });
    try {
      const run = await scenario.invoke([
        "dispatch",
        REF,
        "--resume-prompt",
        "operator resume text",
        "--json",
      ]);
      expect(run.exit).toBe(0);
      expect(run.envelope?.data?.result).toBe("pr-open");
      expect(waitTimes.length).toBeGreaterThan(0);
      expect(waitResumeCounts.every((count) => count === 0)).toBe(true);
      expect(clockMs).toBeGreaterThanOrEqual(Date.parse(COOL_DOWN_UNTIL));
      expect(renewalTimes.length).toBeGreaterThanOrEqual(1);
      expect(Math.min(...renewalTimes)).toBeLessThan(Date.parse(COOL_DOWN_UNTIL));
      expect(scenario.calls.spawnPrompts).toEqual(["operator resume text"]);
      expect(scenario.calls.resumePrompts).toEqual(["lifecycle prompt for GH-301"]);
      const stop = activeStopRecordsOf(lanesOf(scenario))[0];
      expect(stop?.eligibleAt?.coolDownUntil).toBe(COOL_DOWN_UNTIL);
      expect(stop?.readmissionCount).toBe(1);
    } finally {
      scenario?.dispose();
    }
  }, 30_000);

  test("host load strictly below the threshold re-admits before the cool-down elapses", async () => {
    let clockMs = Date.parse(NOW);
    let load = 8;
    let waits = 0;
    const scenario = createCommandScenario({
      label: "gh596-tc03-lowload",
      evidence: COMPLETED_EVIDENCE,
      nowIso: () => new Date(clockMs).toISOString(),
      laneOwner: LANE_OWNER,
      hostLoad: () => load,
      prompt: () => "lifecycle prompt",
      gateStop: ({ harnessCalls }) => (harnessCalls === 1 ? environmentalFact() : undefined),
      livenessIntervalMs: 30_000,
      leaseTtlMs: 90_000,
      waitForCadence: (ms) => {
        waits += 1;
        load = 3;
        clockMs += Math.min(ms, 1_000);
        return { promise: Promise.resolve(), cancel: () => {} };
      },
    });
    try {
      const run = await scenario.invoke(["dispatch", REF, "--json"]);
      expect(run.exit).toBe(0);
      expect(waits).toBe(1);
      expect(clockMs).toBeLessThan(Date.parse(COOL_DOWN_UNTIL));
      expect(scenario.calls.resumePrompts).toEqual(["lifecycle prompt"]);
      expect(activeStopRecordsOf(lanesOf(scenario))[0]?.readmissionCount).toBe(1);
    } finally {
      scenario.dispose();
    }
  }, 30_000);

  test("a lease lost during the wait ends dispatch.state-unverified with no resume and no terminal record", async () => {
    let clockMs = Date.parse(NOW);
    const scenario = createCommandScenario({
      label: "gh596-tc03-leaseloss",
      evidence: COMPLETED_EVIDENCE,
      nowIso: () => new Date(clockMs).toISOString(),
      laneOwner: LANE_OWNER,
      hostLoad: 8,
      gateStop: () => environmentalFact(),
      livenessIntervalMs: 30_000,
      leaseTtlMs: 90_000,
      claim: { ok: true, leaseId: "lease-1", heartbeatAt: NOW },
      renewLease: () => ({ ok: false, result: "not-owned" }),
      waitForCadence: (ms) => {
        clockMs += ms;
        return { promise: Promise.resolve(), cancel: () => {} };
      },
    });
    try {
      const run = await scenario.invoke(["dispatch", REF, "--json"]);
      expect(run.exit).toBe(2);
      expect(run.envelope?.data?.result).toBe("state-unverified");
      expect(run.envelope?.data?.error?.code).toBe("dispatch.state-unverified");
      expect(scenario.calls.resumePrompts).toHaveLength(0);
      expect(scenario.calls.renewals.length).toBeGreaterThanOrEqual(1);
      const records = lanesOf(scenario);
      expect(terminalRecordsOf(records)).toHaveLength(0);
      expect(activeStopRecordsOf(records)).toHaveLength(1);
      const attempts = attemptsOf(scenario);
      expect(attempts).toHaveLength(1);
      expect(attempts[0]?.evidenceRefs).toContain("lease:not-owned");
      expect(blockersOf(scenario)).toHaveLength(0);
    } finally {
      scenario.dispose();
    }
  }, 30_000);

  test("at most two re-admissions, active stop records carry 1 then 2, and the third stop publishes one blocker with no third resume", async () => {
    const scenario = createCommandScenario({
      label: "gh596-tc03-bound",
      evidence: COMPLETED_EVIDENCE,
      nowIso: () => NOW,
      laneOwner: LANE_OWNER,
      hostLoad: 0,
      prompt: () => "lifecycle prompt",
      publishBlocker: true,
      gateStop: () => environmentalFact(),
    });
    try {
      const run = await scenario.invoke(["dispatch", REF, "--json"]);
      expect(run.exit).toBe(0);
      expect(scenario.calls.spawnPrompts).toHaveLength(1);
      expect(scenario.calls.resumePrompts).toHaveLength(2);
      const records = lanesOf(scenario);
      const stops = activeStopRecordsOf(records);
      expect(stops).toHaveLength(2);
      expect(stops.map((stop) => stop.readmissionCount)).toEqual([1, 2]);
      for (const stop of stops) {
        expect(stop.stopCause).toBe("environmental");
        expect(stop.parkReason).toBe("environmental");
        expect(stop.eligibleAt).toEqual({
          hostLoadBelow: 4,
          coolDownUntil: COOL_DOWN_UNTIL,
        });
        expect(hasOwn(stop, "lastToken")).toBe(false);
        expect(hasOwn(stop, "lastOutcome")).toBe(false);
      }
      const acquisitions = acquisitionRecordsOf(records);
      const acquisitionCounts = acquisitions.map((record) => record.readmissionCount);
      expect(acquisitionCounts.slice(-2)).toEqual([1, 2]);
      expect(acquisitionCounts[0] === undefined || acquisitionCounts[0] === 0).toBe(true);
      expect(acquisitions.map((record) => record.iterationOrdinal)).toEqual([1, 2, 3]);
      const terminals = terminalRecordsOf(records);
      expect(terminals).toHaveLength(1);
      expect(terminals[0]?.readmissionCount).toBe(2);
      expect(terminals[0]?.lastToken).toBeDefined();
      expect(terminals[0]?.lastOutcome).toBeDefined();
      expect(blockersOf(scenario)).toHaveLength(1);
      const question = blockersOf(scenario)[0];
      expect(question?.ref).toBe(REF);
      expect(BLOCKER_QUESTION_TYPES).toContain(question?.type);
      expect(question?.question.length).toBeGreaterThan(0);
      expect(scenario.calls.blockers).toHaveLength(1);
    } finally {
      scenario.dispose();
    }
  }, 30_000);

  test("a prompt resume continues a prior readmissionCount 1 at 2 without reset", async () => {
    const scenario = createCommandScenario({
      label: "gh596-tc03-prior-count",
      evidence: COMPLETED_EVIDENCE,
      nowIso: () => NOW,
      laneOwner: LANE_OWNER,
      hostLoad: 0,
      prompt: () => "lifecycle prompt",
      publishBlocker: true,
      lane: {
        completedPhases: [],
        adapterSupportsResumeInjection: true,
        restartCount: 0,
      },
      gateStop: ({ harnessCalls }) => (harnessCalls === 1 ? environmentalFact() : undefined),
    });
    try {
      const seed = seedLaneRecord({
        stopCause: "environmental",
        parkReason: "environmental",
        eligibleAt: { hostLoadBelow: 4, coolDownUntil: COOL_DOWN_UNTIL },
        readmissionCount: 1,
        iterationOrdinal: 1,
      });
      expect(isDispatchLaneRecord(seed)).toBe(true);
      const appended = appendDispatchLane(scenario.state.store, scenario.state.fenceToken, seed);
      expect(appended.ok).toBe(true);
      const run = await scenario.invoke([
        "dispatch",
        REF,
        "--resume-prompt",
        "operator continuation",
        "--json",
      ]);
      expect(run.exit).toBe(0);
      expect(scenario.calls.resumePrompts).toHaveLength(2);
      expect(scenario.calls.resumePrompts[0]).toBe("operator continuation");
      expect(scenario.calls.resumePrompts[1]).toBe("lifecycle prompt");
      const records = lanesOf(scenario);
      const stops = activeStopRecordsOf(records.slice(1));
      expect(stops).toHaveLength(1);
      expect(stops[0]?.readmissionCount).toBe(2);
      expect(terminalRecordsOf(records)[0]?.readmissionCount).toBe(2);
    } finally {
      scenario.dispose();
    }
  }, 30_000);
});

describe("TC-04 GH-596 typed stop records, counts and the additive status gateStop fact", () => {
  test("one environmental and one non-environmental stop record typed cause and reason", async () => {
    const env = createCommandScenario({
      label: "gh596-tc04-env",
      evidence: COMPLETED_EVIDENCE,
      nowIso: () => NOW,
      laneOwner: LANE_OWNER,
      hostLoad: 0,
      gateStop: ({ harnessCalls }) => (harnessCalls === 1 ? environmentalFact() : undefined),
    });
    try {
      const run = await env.invoke(["dispatch", REF, "--json"]);
      expect(run.exit).toBe(0);
      const records = lanesOf(env);
      const stop = activeStopRecordsOf(records)[0];
      expect(stop?.stopCause).toBe("environmental");
      expect(stop?.parkReason).toBe("environmental");
      expect(stop?.eligibleAt).toBeDefined();
      expect(stop?.readmissionCount).toBe(1);
      expect(terminalRecordsOf(records)[0]?.readmissionCount).toBe(1);
    } finally {
      env.dispose();
    }

    const nonEnv = createCommandScenario({
      label: "gh596-tc04-non-env",
      evidence: COMPLETED_EVIDENCE,
      nowIso: () => NOW,
      laneOwner: LANE_OWNER,
      hostLoad: 0,
      gateStop: () => nonEnvironmentalFact(),
    });
    try {
      const run = await nonEnv.invoke(["dispatch", REF, "--json"]);
      expect(run.exit).toBe(0);
      const records = lanesOf(nonEnv);
      expect(activeStopRecordsOf(records)).toHaveLength(0);
      const terminal = terminalRecordsOf(records)[0];
      expect(terminal?.stopCause).toBe("non-environmental");
      expect(terminal?.parkReason).toBe("non-environmental");
      expect(terminal?.readmissionCount).toBe(0);
      expect(hasOwn(terminal ?? {}, "eligibleAt")).toBe(false);
    } finally {
      nonEnv.dispose();
    }
  }, 30_000);

  test("dispatch status exposes the additive gateStop fact from the newest lane record and omits it for a pre-change record", async () => {
    const state = createDispatchState("gh596-tc04-status");
    try {
      const envStop = seedLaneRecord({
        stopCause: "environmental",
        parkReason: "environmental",
        eligibleAt: { hostLoadBelow: 4, coolDownUntil: COOL_DOWN_UNTIL },
        readmissionCount: 1,
      });
      expect(appendDispatchLane(state.store, state.fenceToken, envStop).ok).toBe(true);
      const envStatus = await readOperatorStatus({
        store: state.store,
        repository: REPOSITORY,
        ref: REF,
        probe: () => "live",
      });
      expect(envStatus.ok).toBe(true);
      if (!envStatus.ok) return;
      expect((envStatus.data as unknown as { readonly gateStop?: unknown }).gateStop).toEqual({
        cause: "environmental",
        parkReason: "environmental",
        eligibleAt: { hostLoadBelow: 4, coolDownUntil: COOL_DOWN_UNTIL },
        readmissionCount: 1,
      });
    } finally {
      state.dispose();
    }

    const nonEnvState = createDispatchState("gh596-tc04-status-non-env");
    try {
      const nonEnvTerminal = seedLaneRecord({
        state: "terminal",
        lastToken: "pr-open",
        lastOutcome: "completed",
        stopCause: "non-environmental",
        parkReason: "non-environmental",
        readmissionCount: 0,
      });
      expect(appendDispatchLane(nonEnvState.store, nonEnvState.fenceToken, nonEnvTerminal).ok).toBe(
        true,
      );
      const status = await readOperatorStatus({
        store: nonEnvState.store,
        repository: REPOSITORY,
        ref: REF,
        probe: () => "live",
      });
      expect(status.ok).toBe(true);
      if (!status.ok) return;
      const fact = (status.data as unknown as { readonly gateStop?: Record<string, unknown> })
        .gateStop;
      expect(fact).toEqual({
        cause: "non-environmental",
        parkReason: "non-environmental",
        readmissionCount: 0,
      });
      expect(hasOwn(fact ?? {}, "eligibleAt")).toBe(false);
    } finally {
      nonEnvState.dispose();
    }

    const preChangeState = createDispatchState("gh596-tc04-status-pre");
    try {
      const preChange = seedLaneRecord({
        state: "terminal",
        lastToken: "pr-open",
        lastOutcome: "completed",
      });
      expect(
        appendDispatchLane(preChangeState.store, preChangeState.fenceToken, preChange).ok,
      ).toBe(true);
      const status = await readOperatorStatus({
        store: preChangeState.store,
        repository: REPOSITORY,
        ref: REF,
        probe: () => "live",
      });
      expect(status.ok).toBe(true);
      if (!status.ok) return;
      expect((status.data as unknown as { readonly gateStop?: unknown }).gateStop).toBeUndefined();
    } finally {
      preChangeState.dispose();
    }
  }, 30_000);
});

describe("TC-15 GH-596 re-admission is not a restart", () => {
  const variants = [
    { label: "restartBudget-0", restartBudget: 0, restartCount: 0, expectedRestarts: 0 },
    { label: "persisted-at-bound", restartBudget: 3, restartCount: 3, expectedRestarts: 3 },
  ] as const;

  for (const variant of variants) {
    test(`two re-admissions with ${variant.label} leave zero economics.restart, unchanged restarts and readmissionCount 1 then 2`, async () => {
      const scenario = createCommandScenario({
        label: `gh596-tc15-${variant.label}`,
        evidence: COMPLETED_EVIDENCE,
        nowIso: () => NOW,
        laneOwner: LANE_OWNER,
        hostLoad: 0,
        restartBudget: variant.restartBudget,
        restartCount: variant.restartCount,
        publishBlocker: true,
        gateStop: () => environmentalFact(),
      });
      try {
        const run = await scenario.invoke(["dispatch", REF, "--json"]);
        expect(run.exit).toBe(0);
        expect(scenario.calls.resumePrompts).toHaveLength(2);
        expect(run.envelope?.data?.restarts).toBe(variant.expectedRestarts);
        expect(scenario.calls.restarts).toHaveLength(0);
        expect(scenario.calls.exhaustions).toHaveLength(0);
        const economics = economicsOf(scenario);
        expect(economics.restarts).toHaveLength(0);
        expect(economics.terminal).toBeUndefined();
        const records = lanesOf(scenario);
        expect(records.every((record) => record.restartsConsumed === 0)).toBe(true);
        expect(activeStopRecordsOf(records).map((stop) => stop.readmissionCount)).toEqual([1, 2]);
        expect(terminalRecordsOf(records)[0]?.readmissionCount).toBe(2);
      } finally {
        scenario.dispose();
      }
    }, 30_000);
  }
});

describe("TC-16 GH-596 record cardinality", () => {
  test("one attempt at terminal classification, one active stop per continuing stop and one terminal lane record", async () => {
    const scenario = createCommandScenario({
      label: "gh596-tc16",
      evidence: COMPLETED_EVIDENCE,
      nowIso: () => NOW,
      laneOwner: LANE_OWNER,
      hostLoad: 0,
      publishBlocker: true,
      gateStop: () => environmentalFact(),
    });
    try {
      const run = await scenario.invoke(["dispatch", REF, "--json"]);
      expect(run.exit).toBe(0);
      expect(attemptsOf(scenario)).toHaveLength(1);
      const records = lanesOf(scenario);
      expect(records).toHaveLength(6);
      expect(acquisitionRecordsOf(records)).toHaveLength(3);
      expect(activeStopRecordsOf(records)).toHaveLength(2);
      expect(terminalRecordsOf(records)).toHaveLength(1);
      for (const record of records) {
        if (record.state === "active") {
          expect(hasOwn(record, "lastToken")).toBe(false);
          expect(hasOwn(record, "lastOutcome")).toBe(false);
        }
      }
      const terminal = terminalRecordsOf(records)[0];
      expect(terminal?.state).toBe("terminal");
      expect(terminal?.lastToken).toBeDefined();
      expect(terminal?.lastOutcome).toBeDefined();
    } finally {
      scenario.dispose();
    }
  }, 30_000);
});

describe("TC-17 GH-596 a stall inside a re-admitted iteration consumes one ordinal", () => {
  const handle: HarnessSessionHandle = {
    harnessKind: "opencode",
    sessionId: "session-gh596",
    treeRoot: "/tmp/session-gh596",
    workItemRef: REF,
  };

  const createStallingReadmittedPort = () => {
    let collectCalls = 0;
    let spawnCalls = 0;
    let resumeCalls = 0;
    let pollsInCollect = 0;
    let resolveCollect: (() => void) | undefined;
    const port: HarnessSessionPort = {
      spawn: async () => {
        spawnCalls += 1;
        return { ok: true, value: handle };
      },
      resume: async () => {
        resumeCalls += 1;
        return { ok: true, value: handle };
      },
      collect: async () => {
        collectCalls += 1;
        pollsInCollect = 0;
        if (collectCalls === 1 || collectCalls >= 3) {
          return { ok: true, value: COMPLETED_EVIDENCE };
        }
        return new Promise((resolve) => {
          resolveCollect = () => resolve({ ok: true, value: COMPLETED_EVIDENCE });
        });
      },
      classify: (evidence: HarnessEvidence) => classifyHarnessEvidence(evidence),
      liveness: async () => {
        pollsInCollect += 1;
        if (collectCalls === 2 && pollsInCollect >= 3) {
          resolveCollect?.();
          resolveCollect = undefined;
        }
        const value = collectCalls === 2 ? 5 : pollsInCollect;
        const report: HarnessLivenessReport = {
          readings: [
            { kind: "session-traffic", status: "sourced", value, observedAt: NOW },
            { kind: "process", status: "sourced", value, observedAt: NOW },
          ],
        };
        return { ok: true, value: report };
      },
      listSessions: async () => ({ ok: true, value: { handles: [handle] } }),
    };
    return {
      port,
      spawnCalls: () => spawnCalls,
      resumeCalls: () => resumeCalls,
    };
  };

  test("a corroborated stall inside the re-admitted iteration appends one watchdog.liveness-stalled restart, keeps readmissionCount at 1 and gives the next iteration a fresh gate-stop reference instant", async () => {
    let clockMs = Date.parse(NOW);
    const custom = createStallingReadmittedPort();
    const scenario = createCommandScenario({
      label: "gh596-tc17",
      evidence: COMPLETED_EVIDENCE,
      nowIso: () => new Date(clockMs).toISOString(),
      laneOwner: LANE_OWNER,
      hostLoad: 0,
      harnessPort: custom.port,
      livenessIntervalMs: 30_000,
      restartBudget: 3,
      restartCount: 0,
      reads: readsFrom({
        artifacts: readOk(artifacts({ branchCommits: 2, pmNotes: "complete" })),
      }),
      gateStop: environmentalFact(),
      runObservationRead: async () => {
        const startedAt = new Date(clockMs + 1_000).toISOString();
        const inFlight = custom.resumeCalls() === 1;
        return {
          ok: true,
          message: "",
          recordedAt: null,
          run: {
            startedAt,
            endedAt: inFlight ? null : new Date(clockMs + 2_000).toISOString(),
            outcome: inFlight ? null : "succeeded",
          },
        };
      },
      waitForCadence: (ms) => {
        clockMs += ms;
        return { promise: Promise.resolve(), cancel: () => {} };
      },
    });
    try {
      const run = await scenario.invoke(["dispatch", REF, "--json"]);
      expect(run.exit).toBe(0);
      expect(custom.spawnCalls()).toBe(1);
      expect(custom.resumeCalls()).toBe(2);
      expect(scenario.calls.restarts).toEqual([
        { ordinal: 1, reason: "watchdog.liveness-stalled" },
      ]);
      const economics = economicsOf(scenario);
      expect(economics.restarts).toHaveLength(1);
      expect(economics.restarts[0]?.reason).toBe("watchdog.liveness-stalled");
      expect(economics.restarts[0]?.ordinal).toBe(1);
      const records = lanesOf(scenario);
      expect(activeStopRecordsOf(records)).toHaveLength(1);
      expect(activeStopRecordsOf(records)[0]?.readmissionCount).toBe(1);
      expect(records.some((record) => stopView(record).readmissionCount === 2)).toBe(false);
      const terminal = terminalRecordsOf(records)[0];
      expect(terminal?.readmissionCount).toBe(1);
      expect(terminal?.restartsConsumed).toBe(1);
    } finally {
      scenario.dispose();
    }
  }, 30_000);
});

describe("TC-22 GH-596 gate-stop reference-instant negative", () => {
  test("only a failed outcome at or before the iteration's gate-stop reference instant yields no re-admission", async () => {
    for (const recordedAt of ["2026-11-08T09:59:59.000Z", NOW]) {
      const scenario = createCommandScenario({
        label: `gh596-tc22-stale-${recordedAt}`,
        evidence: COMPLETED_EVIDENCE,
        nowIso: () => NOW,
        laneOwner: LANE_OWNER,
        hostLoad: 0,
        gateStop: () => environmentalFact(recordedAt),
      });
      try {
        const run = await scenario.invoke(["dispatch", REF, "--json"]);
        expect(run.exit).toBe(0);
        expect(scenario.calls.resumePrompts).toHaveLength(0);
        const records = lanesOf(scenario);
        expect(
          records.filter(
            (record) => record.state === "active" && stopView(record).stopCause === "environmental",
          ),
        ).toHaveLength(0);
        const terminals = terminalRecordsOf(records);
        expect(terminals).toHaveLength(1);
        expect(terminals[0]?.stopCause).not.toBe("environmental");
        expect(hasOwn(terminals[0] ?? {}, "eligibleAt")).toBe(false);
      } finally {
        scenario.dispose();
      }
    }
  }, 30_000);

  test("a re-admitted run capturing its own gate-stop reference instant with no new failed outcome is not re-admitted again", async () => {
    let clockMs = Date.parse(NOW);
    let load = 8;
    let waits = 0;
    const scenario = createCommandScenario({
      label: "gh596-tc22-readmitted-none",
      evidence: COMPLETED_EVIDENCE,
      nowIso: () => new Date(clockMs).toISOString(),
      laneOwner: LANE_OWNER,
      hostLoad: () => load,
      gateStop: () => environmentalFact(STOP_RECORDED_AT),
      livenessIntervalMs: 30_000,
      leaseTtlMs: 90_000,
      waitForCadence: (ms) => {
        waits += 1;
        clockMs += ms;
        load = 3;
        return { promise: Promise.resolve(), cancel: () => {} };
      },
    });
    try {
      const run = await scenario.invoke(["dispatch", REF, "--json"]);
      expect(run.exit).toBe(0);
      expect(waits).toBe(1);
      expect(clockMs).toBeGreaterThan(Date.parse(STOP_RECORDED_AT));
      expect(scenario.calls.resumePrompts).toHaveLength(1);
      const records = lanesOf(scenario);
      expect(activeStopRecordsOf(records)).toHaveLength(1);
      expect(terminalRecordsOf(records)).toHaveLength(1);
      expect(blockersOf(scenario)).toHaveLength(0);
    } finally {
      scenario.dispose();
    }
  }, 30_000);
});

describe("TC-24 GH-596 fresh-spawn first gate stop binding", () => {
  test("a fresh-spawn iteration selects an outcome recorded after its own gate-stop reference instant", async () => {
    const scenario = createCommandScenario({
      label: "gh596-tc24-after",
      evidence: COMPLETED_EVIDENCE,
      nowIso: () => NOW,
      laneOwner: LANE_OWNER,
      hostLoad: 0,
      gateStop: ({ harnessCalls }) => (harnessCalls === 1 ? environmentalFact() : undefined),
    });
    try {
      const run = await scenario.invoke(["dispatch", REF, "--json"]);
      expect(run.exit).toBe(0);
      expect(scenario.calls.spawnPrompts).toHaveLength(1);
      expect(scenario.calls.resumePrompts).toHaveLength(1);
      const records = lanesOf(scenario);
      expect(activeStopRecordsOf(records)).toHaveLength(1);
      expect(terminalRecordsOf(records)).toHaveLength(1);
    } finally {
      scenario.dispose();
    }
  }, 30_000);

  test("a fresh-spawn iteration ignores a failed outcome at or before its gate-stop reference instant", async () => {
    for (const recordedAt of [NOW, "2026-11-08T09:59:59.000Z"]) {
      const scenario = createCommandScenario({
        label: `gh596-tc24-before-${recordedAt}`,
        evidence: COMPLETED_EVIDENCE,
        nowIso: () => NOW,
        laneOwner: LANE_OWNER,
        hostLoad: 0,
        gateStop: () => environmentalFact(recordedAt),
      });
      try {
        const run = await scenario.invoke(["dispatch", REF, "--json"]);
        expect(run.exit).toBe(0);
        expect(scenario.calls.spawnPrompts).toHaveLength(1);
        expect(scenario.calls.resumePrompts).toHaveLength(0);
        const records = lanesOf(scenario);
        expect(activeStopRecordsOf(records)).toHaveLength(0);
        expect(terminalRecordsOf(records)).toHaveLength(1);
      } finally {
        scenario.dispose();
      }
    }
  }, 30_000);

  test("selectGateStop selects none when no gate-stop reference instant is supplied", () => {
    const events = [capsuleGateEvent(STOP_RECORDED_AT)];
    expect(selectGateStop({ events, headSha: HEAD_SHA })).toBeUndefined();
    expect(
      selectGateStop({ events, headSha: HEAD_SHA, referenceInstant: undefined }),
    ).toBeUndefined();
    const selected = selectGateStop({
      events,
      headSha: HEAD_SHA,
      referenceInstant: NOW,
    });
    expect(selected?.recordedAt).toBe(STOP_RECORDED_AT);
    expect(selected?.workflowState).toBe("gates");
  }, 30_000);
});
