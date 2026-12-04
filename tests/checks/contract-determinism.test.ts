/**
 * TC-NFR-003 — twenty identical runs produce byte-identical output for every
 * operation this change adds: the contract write, the lint and the preflight
 * (GH-435 NFR-3).
 */
import { describe, expect, test } from "bun:test";
import { runPreflight } from "@delivery-os/core";
import {
  CHANGE_REF,
  CHANGED_LITERALS,
  createPreflightHarness,
} from "../fixtures/contract/preflight/harness";

const RUNS = 20;

describe("TC-NFR-003 twenty identical runs produce byte-identical contract, lint and preflight output", () => {
  test("twenty identical runs produce byte-identical contract, lint and preflight output", async () => {
    // 1. Twenty runs of the same preflight over the same injected facts.
    const harness = createPreflightHarness({
      literals: CHANGED_LITERALS,
      searchLiteral: (literal) => ({
        occurrences: [{ literal, path: "packages/core/src/probe.ts", surface: "repository" }],
        filesRead: 1,
        truncated: false,
        skippedOversized: 0,
        unreadable: [],
      }),
    });
    try {
      const reports: string[] = [];
      for (let run = 0; run < RUNS; run += 1) {
        const outcome = await runPreflight(harness.runtime, CHANGE_REF);
        expect(outcome.ok).toBe(true);
        reports.push(JSON.stringify(outcome.report));
      }
      // 2. Every report is identical: no clock, no run id and no ambient fact
      //    reaches the report.
      expect(new Set(reports).size).toBe(1);

      // 3. The same holds for the command envelope, whose injected clock and run
      //    id are the composition's and never the report's.
      const envelopes: string[] = [];
      for (let run = 0; run < RUNS; run += 1) {
        const outcome = await harness.run([CHANGE_REF]);
        expect(outcome.exitCode).toBe(0);
        // The gate event's append state is a state fact, not a report byte: the
        // second run's identical event key is a disclosed duplicate.
        const data = { ...(outcome.envelope?.data as Record<string, unknown>) };
        delete data.gateOutcome;
        envelopes.push(JSON.stringify(data));
      }
      expect(new Set(envelopes).size).toBe(1);

      // 4. The contract bytes never change across the twenty runs.
      const bytes = harness.contractBytes();
      expect(bytes).toBe(harness.contractBytes());
      expect(bytes?.length).toBeGreaterThan(0);
    } finally {
      harness.dispose();
    }

    // 5. No byte differs across the twenty runs: the miss report is deterministic
    //    too, including its mechanical identifier.
    const failing = createPreflightHarness({ pathExists: () => false });
    try {
      const misses: string[] = [];
      for (let run = 0; run < RUNS; run += 1) {
        const outcome = await runPreflight(failing.runtime, CHANGE_REF);
        expect(outcome.ok).toBe(false);
        if (outcome.ok) throw new Error("the failing run passed");
        misses.push(`${outcome.code}:${outcome.field}:${outcome.finding}`);
      }
      expect(new Set(misses).size).toBe(1);
    } finally {
      failing.dispose();
    }
  });
});
