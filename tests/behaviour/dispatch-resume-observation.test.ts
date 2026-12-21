/**
 * GH-426 TC-RBIND-001/002/003/008/009 and TC-RBIND-010's injected rows — the
 * resume binding over the COMPOSED production program.
 *
 * Every instant and every run-column value is a declared constant here, and the
 * clock advances only through the home's injected cadence seam and recording
 * delay, so no wall clock participates and two identical fixtures answer
 * identically (NFR-1, NFR-2).
 */
import { describe, expect, test } from "bun:test";
import type {
  DispatchTranscriptRead,
  DispatchTranscriptRun,
} from "../../packages/core/src/contracts/index";
import { DISPATCH_NOW } from "../fixtures/dispatch/harness";
import { createParityHarness } from "../fixtures/dispatch/parity/harness";
import { seedDispatchLane } from "../fixtures/dispatch/parity/lane";

const REF = "GH-426";
const T0_MS = Date.parse(DISPATCH_NOW);
const at = (offsetMs: number): string => new Date(T0_MS + offsetMs).toISOString();

const PREVIOUS: DispatchTranscriptRun = {
  startedAt: at(-3_600_000),
  endedAt: at(-1_800_000),
  outcome: "succeeded",
};
const IN_FLIGHT = (): DispatchTranscriptRun => ({
  startedAt: at(1_000),
  endedAt: null,
  outcome: null,
});
const ENDED = (outcome: "succeeded" | "failed" | "interrupted"): DispatchTranscriptRun => ({
  startedAt: at(1_000),
  endedAt: at(9_000),
  outcome,
});

/** The recorded finished lane every cell resumes. */
const seedFinishedLane = (harness: ReturnType<typeof createParityHarness>): void => {
  seedDispatchLane(harness.store, {
    ref: REF,
    sessionId: "ses-426",
    state: "terminal",
    lastToken: "pr-open",
  });
};

/**
 * One scripted observation sequence (the last entry repeats). The clock the
 * home advances is the reference instant's source, so a run whose start is one
 * second after T0 is always later than the reference instant, whatever the
 * waits spent.
 */
const observe = (reads: readonly (DispatchTranscriptRun | null)[]): DispatchTranscriptRead => {
  let calls = 0;
  return () => {
    const value = reads[Math.min(calls, reads.length - 1)] ?? null;
    calls += 1;
    return { ok: true as const, message: "M2", recordedAt: at(9_500), run: value };
  };
};

describe("TC-RBIND-001/008 the incident mode and its normal-mode pair", () => {
  test("a resumed run reports its own evidence and carries observedRun", async () => {
    const harness = createParityHarness({
      label: "gh426-incident",
      ref: REF,
      runObservationRead: observe([PREVIOUS, IN_FLIGHT(), ENDED("succeeded"), ENDED("succeeded")]),
    });
    try {
      seedFinishedLane(harness);
      const run = await harness.run(["dispatch", REF, "--resume-prompt", "continue", "--json"]);
      expect(run.exit).toBe(0);
      const observation = harness.observe();
      const attempt = observation.attempts[0];
      expect(attempt?.observedRun).toMatchObject({
        startedAt: at(1_000),
        endedAt: at(9_000),
        outcome: "succeeded",
      });
      // The run's start is distinct from the previous run's.
      expect(attempt?.observedRun?.startedAt).not.toBe(PREVIOUS.startedAt);
      // Exactly one terminal lane record beside the acquisition record.
      // The seeded terminal record precedes the run's own acquisition and terminal
      // records: the tail is this invocation's.
      expect(
        observation.lanes
          .filter((lane) => lane.ref === REF)
          .map((lane) => lane.state)
          .slice(-2),
      ).toEqual(["active", "terminal"]);
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

describe("TC-RBIND-002 a client close is not a completion", () => {
  test("the invocation observes past collection and reports this run's end", async () => {
    const harness = createParityHarness({
      label: "gh426-close",
      ref: REF,
      runObservationRead: observe([
        PREVIOUS,
        IN_FLIGHT(),
        IN_FLIGHT(),
        ENDED("failed"),
        ENDED("failed"),
      ]),
    });
    try {
      seedFinishedLane(harness);
      const run = await harness.run(["dispatch", REF, "--resume-prompt", "continue", "--json"]);
      expect(run.exit).toBe(0);
      const attempt = harness.observe().attempts[0];
      expect(attempt?.observedRun?.endedAt).toBe(at(9_000));
      expect(attempt?.observedRun?.outcome).toBe("failed");
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

describe("TC-RBIND-003 the non-vacuity twin", () => {
  test("an observed end carries an observed run and appends exactly one attempt", async () => {
    const harness = createParityHarness({
      label: "gh426-twin",
      ref: REF,
      runObservationRead: observe([PREVIOUS, IN_FLIGHT(), ENDED("succeeded"), ENDED("succeeded")]),
    });
    try {
      seedFinishedLane(harness);
      await harness.run(["dispatch", REF, "--resume-prompt", "continue", "--json"]);
      const observation = harness.observe();
      expect(observation.attempts).toHaveLength(1);
      expect(observation.attempts[0]?.observedRun).toBeDefined();
      expect(observation.attempts[0]?.falseSuccess).toBe(false);
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

describe("TC-RBIND-010 the ladder gate over the composed program", () => {
  test("the shipped composition sources no ladder input, so the gate is zero change", async () => {
    const harness = createParityHarness({
      label: "gh426-gate",
      ref: REF,
      runObservationRead: observe([PREVIOUS, IN_FLIGHT(), ENDED("succeeded"), ENDED("succeeded")]),
    });
    try {
      seedFinishedLane(harness);
      const run = await harness.run(["dispatch", REF, "--resume-prompt", "continue", "--json"]);
      expect(run.exit).toBe(0);
      const observation = harness.observe();
      expect(observation.economicsRestarts).toBe(0);
      expect(observation.attempts[0]?.observedRun).toBeDefined();
      // The seeded terminal record precedes the run's own acquisition and terminal
      // records: the tail is this invocation's.
      expect(
        observation.lanes
          .filter((lane) => lane.ref === REF)
          .map((lane) => lane.state)
          .slice(-2),
      ).toEqual(["active", "terminal"]);
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

describe("TC-ROBS-002 an unobservable source mints no run identity", () => {
  test("a row without run columns answers the named outcome with no observedRun", async () => {
    const harness = createParityHarness({
      label: "gh426-unobservable",
      ref: REF,
      runObservationRead: observe([null]),
    });
    try {
      seedFinishedLane(harness);
      const run = await harness.run(["dispatch", REF, "--resume-prompt", "continue", "--json"]);
      expect(run.exit).toBe(1);
      const observation = harness.observe();
      expect(observation.attempts[0]?.observedRun).toBeUndefined();
      // The lane stays active: no terminal record was appended.
      expect(
        observation.lanes
          .filter((lane) => lane.ref === REF)
          .map((lane) => lane.state)
          .slice(-1),
      ).toEqual(["active"]);
    } finally {
      harness.dispose();
    }
  }, 30_000);
});
