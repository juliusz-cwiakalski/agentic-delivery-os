/**
 * GH-426 — the parity family's resume-observation fixture (test plan §6).
 *
 * The per-observation run-column sequence and its one construction helper. Every
 * value is a declared constant; `run(...)` refuses an end older than its start at
 * construction time, so a fixture cannot assert an impossible row (test plan
 * R-5). This module composes no scenario of its own beyond the one registry row.
 */
import type {
  DispatchTranscriptRead,
  DispatchTranscriptRun,
} from "../../../../packages/core/src/contracts/index";
import type { ParityObservation } from "./harness";
import { createParityHarness } from "./harness";
import { seedDispatchLane } from "./lane";

/** One run row, with its start/end ordering asserted at construction. */
export const run = (
  startedAt: string,
  endedAt: string | null,
  outcome: DispatchTranscriptRun["outcome"],
): DispatchTranscriptRun => {
  if (endedAt !== null && Date.parse(endedAt) < Date.parse(startedAt)) {
    throw new Error(`run: end ${endedAt} precedes start ${startedAt}`);
  }
  return { startedAt, endedAt, outcome };
};

/** A per-observation sequence of run rows; the last entry repeats. */
export const observationSequence = (
  rows: readonly DispatchTranscriptRun[],
  recordedAt: string | null = null,
): DispatchTranscriptRead => {
  let calls = 0;
  return () => {
    const value = rows[Math.min(calls, rows.length - 1)];
    calls += 1;
    return { ok: true as const, message: "", recordedAt, run: value };
  };
};

/** The parity lane's reference ref (the harness default). */
const PARITY_REF = "GH-347";

/**
 * The registry row: a recorded `pr-open` lane whose resumed run is observed from
 * its start to its end, so the answer is produced at that end and the attempt
 * carries `observedRun`. The observed-run sequence is scripted explicitly; the
 * default seam is never relied on (PM ruling P-2 constraint 2).
 */
export const resumeObservedRun = async (): Promise<ParityObservation> => {
  const base = Date.parse("2026-11-08T10:00:00.000Z");
  const at = (offsetMs: number): string => new Date(base + offsetMs).toISOString();
  const h = createParityHarness({
    label: "resume-observed-run",
    runObservationRead: observationSequence([
      run(at(-3_600_000), at(-1_800_000), "succeeded"),
      run(at(1_000), null, null),
      run(at(1_000), at(9_000), "succeeded"),
    ]),
  });
  try {
    seedDispatchLane(h.store, {
      ref: PARITY_REF,
      sessionId: "ses-347",
      state: "terminal",
      lastToken: "pr-open",
      lastOutcome: "completed",
    });
    await h.run(["dispatch", PARITY_REF, "--resume-prompt", "continue", "--json"]);
    return h.observe();
  } finally {
    h.dispose();
  }
};
