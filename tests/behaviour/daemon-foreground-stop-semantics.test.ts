/**
 * GH-661 local companion for TC-DAEMON-121 deterministic semantics.
 *
 * The latency predicate measures wall-clock cancellation inside 250 ms and stop
 * inside 1 000 ms. This companion keeps the deterministic cancellation and
 * durable release semantics local when that predicate transfers to a dedicated
 * CI job, and carries a planted regression control naming the regressed case.
 */
import { describe, expect, test } from "bun:test";
import {
  DETERMINISTIC_STOP_CASE_ID,
  type DeterministicStopSummary,
  deterministicStopViolations,
  runDeterministicForegroundStops,
} from "../fixtures/daemon/foreground-stop-semantics";

const conformingSummary = (): DeterministicStopSummary => ({
  samples: 5,
  failed: false,
  failureCode: undefined,
  cancelledObserved: true,
  terminalOperations: ["released", "released", "released", "released", "released"],
  releaseReasons: ["drain", "drain", "drain", "drain", "drain"],
  detachedLanes: 5,
  signalsRegisteredAfter: 0,
});

describe("TC-DAEMON-121 deterministic daemon cancellation/release semantics (local companion)", () => {
  test("five deterministic foreground stops observe cancellation and durable release records", async () => {
    const observed = await runDeterministicForegroundStops(5);
    expect(deterministicStopViolations(observed)).toEqual([]);
    expect(observed.terminalOperations).toEqual([
      "released",
      "released",
      "released",
      "released",
      "released",
    ]);
    expect(observed.detachedLanes).toBe(5);
  }, 30_000);

  test("a planted release regression fails naming the regressed case", () => {
    const planted: DeterministicStopSummary = {
      ...conformingSummary(),
      terminalOperations: ["released", "released", "released", "released", "immediate-stop"],
    };
    const violations = deterministicStopViolations(planted);
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain(DETERMINISTIC_STOP_CASE_ID);
    expect(violations[0]).toContain("durable release records were");
    expect(violations[0]).toContain("immediate-stop");
  }, 30_000);
});
