/** The measurement fixtures (GH-434 phase 6): a v2 document, a cost block and a join. */
import { joinSpendByRunId } from "../../../packages/core/src/domain/spend-join";

/** A minimal v2 log with one spine row and one metric row. */
export const v2Document = () => ({
  schema_version: 2,
  artifact: "fixture",
  source_commit: "abc",
  window: { start: "2026-01-01T00:00:00Z", end: "2026-02-01T00:00:00Z" },
  changes: [
    {
      ref: "GH-1",
      pm_notes: "doc/changes/2026-01/2026-01-01--GH-1--x/chg-GH-1-pm-notes.yaml",
      included: true,
      excluded_reason: null,
      phase_pairs_included: 4,
      cycle_time_h: 3.5,
      ceremony_duration_h: 1.2,
      total_phase_duration_h: 4.0,
    },
    { ref: "GH-2", pm_notes: "bare-pm-notes.yaml", included: false, excluded_reason: "date_only" },
  ],
  metrics: [
    {
      id: "MET-CEREMONY-SHARE",
      name: "Ceremony share",
      status: "PARTIAL",
      measurement_kind: "duration_ratio_proxy",
      unit: "ratio",
      direction: "lower is better",
      definition: "fixture",
      limitation: "fixture",
      value: 0.3,
      sample: {},
    },
  ],
});

/** One join with a phase and a gate. */
export const fixtureJoin = () =>
  joinSpendByRunId({
    ref: "GH-434",
    records: [
      {
        runId: "p1",
        tokensByClass: { input: 1, output: 10, reasoning: 0, cacheRead: 0, cacheWrite: 0 },
        sessions: 1,
        minutes: 2,
      },
      {
        runId: "g1",
        tokensByClass: { input: 0, output: 5, reasoning: 0, cacheRead: 0, cacheWrite: 0 },
        sessions: 0,
        minutes: 1,
      },
    ],
    events: [
      { kind: "phase.transition", runId: "p1", phase: "delivery" },
      {
        kind: "gate.outcome",
        runId: "g1",
        gateSet: "ts",
        rounds: 2,
        findingsByCategory: { correctness: 1 },
        materiality: { major: 1 },
        phase: "verify",
      },
    ],
  });
