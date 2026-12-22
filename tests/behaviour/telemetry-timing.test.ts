/**
 * TC-TELEMETRY-009 — per-phase timing summaries derive from the delivered
 * `phase.transition` history and the delivered economics restart records;
 * nothing is re-estimated where a delivered record exists (AC-F3-1, DM-2).
 */
import { afterEach, describe, expect, test } from "bun:test";
import {
  buildResourceSampleRecord,
  buildResourceSpanRecord,
  joinResourceSamples,
} from "../../packages/core/src/domain/resources";
import {
  foldTelemetryStore,
  makeRestartRecord,
  makeStepRecord,
  removeRoot,
  T0,
  T1,
  T2,
  T3,
  T4,
  tokens,
} from "../fixtures/telemetry";

const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) removeRoot(root);
});

const seeded = () => {
  const seededCase = foldTelemetryStore(
    {
      steps: [
        makeStepRecord({ sessionId: "ses_t1", finishedAt: T1, tokens: tokens({ input: 10 }) }),
        makeStepRecord({ sessionId: "ses_t2", finishedAt: T2, tokens: tokens({ input: 20 }) }),
        makeStepRecord({ sessionId: "ses_t3", finishedAt: T3, tokens: tokens({ input: 30 }) }),
      ],
      transitions: [
        { phaseId: "clarify_scope", operation: "complete", timestamp: T0 },
        { phaseId: "specification", operation: "complete", timestamp: T1 },
        { phaseId: "test_planning", operation: "complete", timestamp: T2 },
      ],
      restarts: [
        // Stamped inside the first window (08:05) and the second (08:15): a
        // record exactly on a transition belongs to the phase it opened.
        makeRestartRecord({
          ordinal: 1,
          reason: "watchdog.liveness-stalled",
          recordedAt: "2026-11-12T08:05:00.000Z",
        }),
        makeRestartRecord({
          ordinal: 2,
          reason: "session-interrupted",
          recordedAt: "2026-11-12T08:15:00.000Z",
        }),
      ],
    },
    "timing",
  );
  roots.push(seededCase.root);
  return seededCase;
};

describe("TC-TELEMETRY-009 timing from delivered records", () => {
  test("each phase entry carries the hand-computed start, end, and duration", () => {
    const { fold } = seeded();
    expect(fold?.ok).toBe(true);
    if (fold === undefined || !fold.ok) return;
    const timing = fold.data.phaseTiming;
    expect(timing.map((entry) => entry.phase)).toEqual([
      "clarify_scope",
      "specification",
      "test_planning",
    ]);
    expect(timing[0]?.start).toBe(T0);
    expect(timing[0]?.end).toBe(T1);
    // T0 -> T1 is ten minutes.
    expect(timing[0]?.durationMs).toBe(600_000);
    expect(timing[1]?.start).toBe(T1);
    expect(timing[1]?.end).toBe(T2);
    expect(timing[1]?.durationMs).toBe(900_000);
    // The last transitioned phase has no closing record: no invented end.
    expect(timing[2]?.start).toBe(T2);
    expect(timing[2]?.end).toBeNull();
    expect(timing[2]?.durationMs).toBeNull();
  }, 30_000);

  test("stall and restart counts reflect the seeded economics records", () => {
    const { fold } = seeded();
    if (fold === undefined || !fold.ok) return;
    const first = fold.data.phaseTiming[0];
    expect(first?.stalls).toBe(1);
    expect(first?.restarts).toBe(1);
    const second = fold.data.phaseTiming[1];
    expect(second?.stalls).toBe(0);
    expect(second?.restarts).toBe(1);
    expect(fold.data.phaseTiming[2]?.restarts).toBe(0);
  }, 30_000);

  test("a store with no transition history declares no fabricated phase timing", () => {
    const noHistory = foldTelemetryStore(
      { steps: [makeStepRecord({ finishedAt: T4 })] },
      "timing-none",
    );
    roots.push(noHistory.root);
    if (noHistory.fold === undefined || !noHistory.fold.ok) return;
    expect(noHistory.fold.data.phaseTiming).toEqual([]);
    // The single v1 per-phase entry still names the `unknown` window.
    expect(noHistory.fold.data.perPhase[0]?.phase).toBe("unknown");
  }, 30_000);

  test("phase timing is deterministic across renders", () => {
    const first = seeded();
    if (first.fold === undefined || !first.fold.ok) return;
    const { fold } = seeded();
    if (fold === undefined || !fold.ok) return;
    expect(fold.data.phaseTiming).toEqual(first.fold.data.phaseTiming);
  }, 30_000);
});

describe("GH-593 TC-07 resource coverage vectors", () => {
  const span = (overrides: Record<string, unknown> = {}) =>
    buildResourceSpanRecord({
      spanId: "span-a",
      kind: "worker",
      changeRef: "GH-593",
      startedAtMs: 0,
      endedAtMs: 1000,
      ...overrides,
    });
  const sample = (start: number, end: number, cpu = 0, memory = 0) =>
    buildResourceSampleRecord({
      intervalStartMs: start,
      intervalEndMs: end,
      cpuTimeDeltaMs: cpu,
      memoryUsedBytes: memory,
    });

  test("empty samples over one closed span yield none/unknown with absent facts", () => {
    const [joined] = joinResourceSamples([span()], []);
    expect(joined?.coverage).toBe("none");
    expect(joined?.status).toBe("unknown");
    expect(joined?.facts).toBeUndefined();
  }, 30_000);

  test("a covering sample with zero CPU and memory yields complete/zero with zero facts", () => {
    const [joined] = joinResourceSamples([span()], [sample(0, 1000)]);
    expect(joined?.coverage).toBe("complete");
    expect(joined?.status).toBe("zero");
    expect(joined?.facts).toEqual({ cpuTimeDeltaMs: 0, memoryUsedBytes: 0 });
  }, 30_000);

  test("a gap or unclosed or incomplete boundary yields partial/partial", () => {
    const gap = joinResourceSamples(
      [span({ endedAtMs: 3000 })],
      [sample(0, 1000), sample(2000, 3000)],
    );
    expect(gap[0]?.coverage).toBe("partial");
    expect(gap[0]?.status).toBe("partial");
    const unclosed = joinResourceSamples([span({ endedAtMs: undefined })], [sample(0, 1000)]);
    expect(unclosed[0]?.coverage).toBe("partial");
    expect(unclosed[0]?.status).toBe("partial");
    const incomplete = joinResourceSamples([span({ endedAtMs: 2000 })], [sample(0, 1000)]);
    expect(incomplete[0]?.coverage).toBe("partial");
    expect(incomplete[0]?.status).toBe("partial");
  }, 30_000);

  test("an interval overlapping two active spans yields shared with no per-span value", () => {
    const joined = joinResourceSamples(
      [span(), span({ spanId: "span-b" })],
      [sample(500, 1500, 4, 40)],
    );
    expect(joined).toHaveLength(2);
    for (const entry of joined) {
      expect(entry.coverage).toBe("shared");
      expect(entry.status).toBe("shared");
      expect(entry.facts).toBeUndefined();
    }
  }, 30_000);
});
