/**
 * GH-426 TC-RSTART-001/002/003/004/005/006 — the bounded start wait, the named
 * not-observed outcome and its cost, over the composed production program.
 *
 * The clock advances only through this home's injected cadence seam, so the wait
 * equals the declared bound exactly and two identical fixtures answer
 * identically (NFR-1, NFR-2). The one raised-bound arm is proven at rule level in
 * dispatch-resume-observation-rules.test.ts (the formula is the same code).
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

const seedFinishedLane = (harness: ReturnType<typeof createParityHarness>): void => {
  seedDispatchLane(harness.store, {
    ref: REF,
    sessionId: "ses-426",
    state: "terminal",
    lastToken: "pr-open",
  });
};

const countingRead = (
  value: DispatchTranscriptRun | null,
): { readonly read: DispatchTranscriptRead; readonly calls: () => number } => {
  let calls = 0;
  return {
    read: () => {
      calls += 1;
      return { ok: true as const, message: "", recordedAt: null, run: value };
    },
    calls: () => calls,
  };
};

const resume = (harness: ReturnType<typeof createParityHarness>) =>
  harness.run(["dispatch", REF, "--resume-prompt", "continue", "--json"]);

describe("TC-RSTART-001/005 the bound expires and the answer is the named outcome", () => {
  test("no start later than T0 answers partial / premature-end / resume-not-started", async () => {
    const counting = countingRead(PREVIOUS);
    const harness = createParityHarness({
      label: "gh426-bound",
      ref: REF,
      runObservationRead: counting.read,
    });
    try {
      seedFinishedLane(harness);
      const run = await resume(harness);
      expect(run.exit).toBe(1);
      const data = run.envelope?.data as
        | {
            readonly result?: string;
            readonly outcome?: string;
            readonly lastMessage?: string;
            readonly error?: {
              readonly code?: string;
              readonly detail?: { readonly reason?: string };
            };
          }
        | undefined;
      expect(data?.result).toBe("partial");
      expect(data?.outcome).toBe("premature-end");
      expect(data?.error?.code).toBe("dispatch.resume-not-started");
      expect(data?.error?.detail?.reason).toBe("not-started");
      expect(data?.lastMessage).toContain("resume not observed (not-started)");
      const observation = harness.observe();
      expect(observation.attempts).toHaveLength(1);
      expect(observation.attempts[0]?.observedRun).toBeUndefined();
      // No terminal lane record: the lane stays active.
      expect(
        observation.lanes
          .filter((lane) => lane.ref === REF)
          .map((lane) => lane.state)
          .slice(-1),
      ).toEqual(["active"]);
      // The read budget: ceil(120000 / 30000) + 1 = 5 reads at the defaults.
      expect(counting.calls()).toBe(5);
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

describe("TC-RSTART-002 two identical fixtures answer identically", () => {
  test("the same injected clock and the same scripted reads yield the same answer", async () => {
    const answers: string[] = [];
    for (const label of ["gh426-pair-a", "gh426-pair-b"]) {
      const harness = createParityHarness({
        label,
        ref: REF,
        runObservationRead: countingRead(PREVIOUS).read,
      });
      try {
        seedFinishedLane(harness);
        const run = await resume(harness);
        answers.push(JSON.stringify(run.envelope?.data ?? {}));
      } finally {
        harness.dispose();
      }
    }
    expect(answers[0]).toBe(answers[1]);
  }, 30_000);
});

describe("TC-RSTART-003/004 the unobservable sources and their declared costs", () => {
  test("an undeclared capability is decided with zero reads", async () => {
    const counting = countingRead(PREVIOUS);
    const harness = createParityHarness({
      label: "gh426-nocap",
      ref: REF,
      runObservationRead: counting.read,
      runObservationCapability: () => false,
    });
    try {
      seedFinishedLane(harness);
      const run = await resume(harness);
      expect(run.exit).toBe(1);
      const data = run.envelope?.data as
        | { readonly error?: { readonly detail?: { readonly reason?: string } } }
        | undefined;
      expect(data?.error?.detail?.reason).toBe("activity-unobservable");
      expect(counting.calls()).toBe(0);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("a row without run columns is decided on that read with no wait", async () => {
    const counting = countingRead(null);
    const harness = createParityHarness({
      label: "gh426-nocolumns",
      ref: REF,
      runObservationRead: counting.read,
    });
    try {
      seedFinishedLane(harness);
      const run = await resume(harness);
      expect(run.exit).toBe(1);
      const data = run.envelope?.data as
        | { readonly error?: { readonly detail?: { readonly reason?: string } } }
        | undefined;
      expect(data?.error?.detail?.reason).toBe("activity-unobservable");
      expect(counting.calls()).toBe(1);
    } finally {
      harness.dispose();
    }
  }, 30_000);
});
