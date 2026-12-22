/**
 * GH-426 TC-SACT-001/002/003/005 — the `sessionActivity` fact over the composed
 * operator program: `working`, `idle`, `unknown` and the counted posture.
 *
 * The recorded transcript seam publishes the run facts per session, so every
 * case declares what the store holds; the clock is the home's fixed clock.
 */
import { describe, expect, test } from "bun:test";
import { createOperatorHarness, OPERATOR_REF } from "../fixtures/dispatch/operator/harness";
import { createTranscriptDouble } from "../fixtures/dispatch/operator/transcript";

type Activity = { readonly state?: string; readonly lastActivityAt?: string | null } | undefined;

const statusActivity = async (input: {
  readonly label: string;
  readonly run: {
    readonly startedAt: string;
    readonly endedAt: string | null;
    readonly outcome: "succeeded" | "failed" | "interrupted" | null;
  } | null;
  readonly capability?: boolean;
  /** GH-426 review F-6: the row has the columns and has never started a run. */
  readonly neverStarted?: boolean;
}): Promise<{ readonly activity: Activity; readonly transcriptCalls: number }> => {
  const transcript = createTranscriptDouble({
    messages: { "ses-426": "done" },
    ...(input.run === null ? {} : { runs: { "ses-426": input.run } }),
    ...(input.neverStarted === true ? { neverStarted: ["ses-426"] } : {}),
  });
  const harness = createOperatorHarness({
    label: input.label,
    transcriptRead: transcript.read,
    ...(input.capability === false
      ? { supportsIntrospection: () => false }
      : { supportsIntrospection: () => true }),
  });
  try {
    harness.seedLane({ ref: OPERATOR_REF, state: "terminal", sessionId: "ses-426" });
    const result = await harness.run(["dispatch", "status", OPERATOR_REF, "--json"]);
    const data = result.envelope?.data as { readonly sessionActivity?: Activity } | undefined;
    return { activity: data?.sessionActivity, transcriptCalls: transcript.calls.length };
  } finally {
    harness.dispose();
  }
};

describe("TC-SACT-001 working: a run in flight is working without its wrapper", () => {
  test("a terminal record whose session shows a run in flight answers working", async () => {
    const { activity } = await statusActivity({
      label: "gh426-sact-001",
      run: {
        startedAt: "2026-12-06T10:00:02.000Z",
        endedAt: "2026-12-06T09:00:00.000Z",
        outcome: "failed",
      },
    });
    expect(activity).toEqual({
      state: "working",
      lastActivityAt: "2026-12-06T10:00:02.000Z",
    });
  }, 30_000);
});

describe("TC-SACT-002 idle: a settled run is idle with its published end", () => {
  test("a completed run answers idle with the published end as lastActivityAt", async () => {
    const { activity } = await statusActivity({
      label: "gh426-sact-002",
      run: {
        startedAt: "2026-12-06T10:00:02.000Z",
        endedAt: "2026-12-06T10:00:40.000Z",
        outcome: "succeeded",
      },
    });
    expect(activity).toEqual({ state: "idle", lastActivityAt: "2026-12-06T10:00:40.000Z" });
  }, 30_000);

  test("an end equal to the start is idle (the exact boundary)", async () => {
    const { activity } = await statusActivity({
      label: "gh426-sact-002b",
      run: {
        startedAt: "2026-12-06T10:00:02.000Z",
        endedAt: "2026-12-06T10:00:02.000Z",
        outcome: "failed",
      },
    });
    expect(activity).toEqual({ state: "idle", lastActivityAt: "2026-12-06T10:00:02.000Z" });
  }, 30_000);
});

describe("TC-SACT-003 unknown: the declared sources answer a null instant", () => {
  test("a row without run columns answers unknown with a null instant", async () => {
    const { activity } = await statusActivity({
      label: "gh426-sact-003",
      run: null,
    });
    expect(activity).toEqual({ state: "unknown", lastActivityAt: null });
  }, 30_000);

  test("a row that HAS the columns and never started a run answers idle with a null instant", async () => {
    // Review F-6 / F-4: a readable row with no run in flight because no run has
    // started is `idle`, not `unknown`.
    const { activity } = await statusActivity({
      label: "gh426-sact-003-never",
      run: null,
      neverStarted: true,
    });
    expect(activity).toEqual({ state: "idle", lastActivityAt: null });
  }, 30_000);

  test("an undeclared capability fails closed with zero transcript calls", async () => {
    const { activity, transcriptCalls } = await statusActivity({
      label: "gh426-sact-003b",
      run: { startedAt: "2026-12-06T10:00:02.000Z", endedAt: null, outcome: null },
      capability: false,
    });
    expect(activity).toBeUndefined();
    expect(transcriptCalls).toBe(0);
  }, 30_000);
});

describe("TC-SACT-005 the counted posture under the gate", () => {
  test("one gated read when the identity and the capability both pass", async () => {
    const { transcriptCalls } = await statusActivity({
      label: "gh426-sact-005",
      run: { startedAt: "2026-12-06T10:00:02.000Z", endedAt: null, outcome: null },
    });
    expect(transcriptCalls).toBe(1);
  }, 30_000);
});
