/**
 * TC-NFR-006 — the observed p50/p95 are recorded with the reference-runner
 * fingerprint, and the deterministic structural halves are exact assertions that
 * never depend on host timing (GH-435 NFR-7, RSK-5).
 */
import { describe, expect, test } from "bun:test";
import { deriveChangedLiterals, runPreflight } from "@delivery-os/core";
import { CHANGE_REF, createPreflightHarness } from "../fixtures/contract/preflight/harness";

const SAMPLES = 200;
const PREFLIGHT_BUDGET_MS = 60_000;

/** The reference runner's fingerprint: named, never assumed. */
const fingerprint = (): string =>
  [
    `bun ${Bun.version}`,
    `node ${process.versions.node}`,
    `cpus ${String(navigator.hardwareConcurrency)}`,
    `platform ${process.platform}`,
  ].join("; ");

const percentile = (samples: readonly number[], fraction: number): number => {
  const sorted = [...samples].sort((left, right) => left - right);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(fraction * sorted.length) - 1));
  return sorted[index] ?? 0;
};

describe("TC-NFR-006 the observed p95 is recorded with its environment and the structural halves are exact", () => {
  test("the observed p95 is recorded with its environment and the structural halves are exact", async () => {
    const literals = deriveChangedLiterals({
      declaredPaths: ["packages/core/src/domain/preflight.ts"],
      diff: ["tests/behaviour/preflight-pass.test.ts", "doc/spec/features/feature-capsule.md"],
    });
    // R-3: the literal search reads one file per literal, and the walk count is
    // exact: one search per literal, never a no-op placeholder.
    let walks = 0;
    const harness = createPreflightHarness({
      literals,
      searchLiteral: () => {
        walks += 1;
        return {
          occurrences: [],
          filesRead: 1,
          truncated: false,
          skippedOversized: 0,
          unreadable: [],
        };
      },
    });
    try {
      // A warm-up run precedes the measurement.
      await runPreflight(harness.runtime, CHANGE_REF);

      // 1. The observed p50/p95 over the reference tree.
      const samples: number[] = [];
      for (let run = 0; run < SAMPLES; run += 1) {
        const started = performance.now();
        const outcome = await runPreflight(harness.runtime, CHANGE_REF);
        samples.push(performance.now() - started);
        expect(outcome.ok).toBe(true);
      }
      const p50 = percentile(samples, 0.5);
      const p95 = percentile(samples, 0.95);
      // eslint-disable-next-line no-console -- the observation is the artifact
      console.log(
        `preflight: samples=${String(SAMPLES)} p50=${p50.toFixed(2)}ms p95=${p95.toFixed(2)}ms budget=${String(PREFLIGHT_BUDGET_MS)}ms runner=${fingerprint()}`,
      );
      expect(samples).toHaveLength(SAMPLES);

      // 2. The structural halves are exact, and they pass whatever the host time.
      walks = 0;
      const outcome = await runPreflight(harness.runtime, CHANGE_REF);
      expect(outcome.ok).toBe(true);
      const checks = outcome.report.checks;
      expect(checks.map((check) => check.id)).toEqual([
        "citations",
        "versions",
        "commands",
        "literals",
        "gates",
        "obligations",
        "impact",
        "typed-block",
      ]);
      // One path and one anchor, one version, three cited commands, two literals,
      // one gate, two criteria and no typed block (declared absent).
      expect(checks[0]?.checked).toBe(1);
      expect(checks[1]?.checked).toBe(1);
      expect(checks[2]?.checked).toBe(3);
      // The literal count is the derived set's size, whatever it derives, and
      // one literal is exactly one injected file read (R-3).
      expect(checks[3]?.checked).toBe(literals.length);
      expect(walks).toBe(literals.length);
      expect(checks[4]?.checked).toBe(1);
      expect(checks[5]?.checked).toBe(2);
      expect(checks[6]?.id).toBe("impact");
      expect(checks[6]?.status).toBe("skipped");
      expect(checks[7]?.id).toBe("typed-block");
      expect(checks[7]?.status).toBe("skipped");
      expect(outcome.report.counts.checked).toBe(
        checks.reduce((sum, check) => sum + check.checked, 0),
      );
      expect(outcome.report.counts.misses).toBe(0);

      // 3. A wall-clock breach is a recorded observation, never a failure and
      //    never a skip: the budget comparison is reported, not asserted.
      if (p95 > PREFLIGHT_BUDGET_MS) {
        // eslint-disable-next-line no-console -- a breach names the runner
        console.log(
          `preflight p95 breach: observed=${p95.toFixed(2)}ms budget=${String(PREFLIGHT_BUDGET_MS)}ms runner=${fingerprint()}`,
        );
      }
      expect(typeof p95).toBe("number");
    } finally {
      harness.dispose();
    }
  });
});
