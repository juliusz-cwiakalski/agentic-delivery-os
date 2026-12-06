/**
 * GH-426 TC-ROBS-001/002/003/004 — the observed-run attempt identity over the
 * composed production program: presence, totality, bounds, and the per-iteration
 * rule.
 */
import { describe, expect, test } from "bun:test";
import type { DispatchTranscriptRead, DispatchTranscriptRun } from "../../packages/core/src/contracts/index";
import { DISPATCH_NOW } from "../fixtures/dispatch/harness";
import { createParityHarness } from "../fixtures/dispatch/parity/harness";
import { seedDispatchLane } from "../fixtures/dispatch/parity/lane";

const REF = "GH-426";
const T0_MS = Date.parse(DISPATCH_NOW);
const at = (offsetMs: number): string => new Date(T0_MS + offsetMs).toISOString();

const seedFinishedLane = (harness: ReturnType<typeof createParityHarness>): void => {
  seedDispatchLane(harness.store, {
    ref: REF,
    sessionId: "ses-426",
    state: "terminal",
    lastToken: "pr-open",
  });
};

const sequence = (reads: readonly (DispatchTranscriptRun | null)[]): DispatchTranscriptRead => {
  let calls = 0;
  return () => {
    const value = reads[Math.min(calls, reads.length - 1)] ?? null;
    calls += 1;
    return { ok: true as const, message: "", recordedAt: null, run: value };
  };
};

const IN_FLIGHT: DispatchTranscriptRun = {
  startedAt: at(1_000),
  endedAt: null,
  outcome: null,
};
const ENDED: DispatchTranscriptRun = {
  startedAt: at(1_000),
  endedAt: at(9_000),
  outcome: "succeeded",
};

/** One resumed run over the composed program, with its attempt. */
const resumedAttempt = async (
  label: string,
  read: DispatchTranscriptRead,
): Promise<{
  readonly exit: number;
  readonly attempt:
    | {
        readonly observedRun?: {
          readonly sessionId: string;
          readonly startedAt: string;
          readonly endedAt: string;
          readonly outcome: string;
        };
        readonly evidenceRefs: readonly string[];
      }
    | undefined;
}> => {
  const harness = createParityHarness({ label, ref: REF, runObservationRead: read });
  try {
    seedFinishedLane(harness);
    const run = await harness.run(["dispatch", REF, "--resume-prompt", "continue", "--json"]);
    return { exit: run.exit, attempt: harness.observe().attempts[0] };
  } finally {
    harness.dispose();
  }
};

describe("TC-ROBS-001 the observed-run identity is present exactly on an observed resume", () => {
  test("the record names the recorded session and the run's own start and end", async () => {
    const { attempt } = await resumedAttempt(
      "gh426-robs-001",
      sequence([IN_FLIGHT, ENDED, ENDED]),
    );
    expect(attempt?.observedRun).toEqual({
      sessionId: "ses-426",
      startedAt: at(1_000),
      endedAt: at(9_000),
      outcome: "succeeded",
    });
  });
});

describe("TC-ROBS-002 identity totality per attempt", () => {
  test("a not-observed attempt carries no observedRun (never both)", async () => {
    const { exit, attempt } = await resumedAttempt("gh426-robs-002", sequence([null]));
    expect(exit).toBe(1);
    expect(attempt?.observedRun).toBeUndefined();
  });
});

describe("TC-ROBS-003 the record's bounds and content", () => {
  test("the identity holds identifiers, instants and one closed token, single line", async () => {
    const { attempt } = await resumedAttempt(
      "gh426-robs-003",
      sequence([IN_FLIGHT, ENDED, ENDED]),
    );
    const observed = attempt?.observedRun;
    expect(observed).toBeDefined();
    if (observed === undefined) return;
    expect(Object.keys(observed).sort()).toEqual(["endedAt", "outcome", "sessionId", "startedAt"]);
    expect(observed.outcome).toBe("succeeded");
    for (const value of [observed.sessionId, observed.startedAt, observed.endedAt]) {
      expect(value).not.toContain("\n");
      expect(value.trim()).toBe(value);
    }
    // No planted canary and no message text rides the identity.
    expect(JSON.stringify(observed)).not.toContain("PRIVACY-CANARY");
    expect(JSON.stringify(observed)).not.toContain("M2");
  });
});

describe("TC-ROBS-004 the identity is the terminal iteration's run", () => {
  test("the observed run is the one the answer is about, never an earlier iteration's", async () => {
    const later: DispatchTranscriptRun = {
      startedAt: at(5_000),
      endedAt: at(12_000),
      outcome: "failed",
    };
    const { attempt } = await resumedAttempt(
      "gh426-robs-004",
      sequence([IN_FLIGHT, later, later]),
    );
    // The start is the one this iteration observed; the end is the published
    // one (the end columns are rewritten at the run's end, the start is not).
    expect(attempt?.observedRun?.startedAt).toBe(at(1_000));
    expect(attempt?.observedRun?.endedAt).toBe(at(12_000));
    expect(attempt?.observedRun?.outcome).toBe("failed");
  });
});
