/**
 * TC-SPEND-011 — 10 000 captured records fold within the retained budget,
 * measured with a load-robust method (TDR-0096; NFR-9).
 *
 * Method:
 * - Deterministic event-examination bound on one instrumented fold: the
 *   event list is wrapped in a numeric-index-counting Proxy whose counter
 *   starts at zero for that fold, and the fold must read at most
 *   8 x (records + events) = 160 000 event indices (8 * (10 000 + 10 000)).
 *   The Proxy throws above the bound; the base quadratic per-record rescan
 *   trips it after about 16 records. The fold must also report
 *   join.basis.attributed === 10 000.
 * - Process CPU-time budget over 20 uninstrumented folds at 10 000 records:
 *   no Proxy is applied to the timed folds; each collects process.cpuUsage()
 *   and performance.now(), and the nearest-rank p95 at index 18
 *   (ceil(0.95 * 20) - 1) must satisfy process CPU-time p95 <= 2 000 ms
 *   (2000 ms budget).
 * - Wall-clock p95 over the 20 uninstrumented samples is printed as a
 *   non-gated reference only; wall clock is never asserted.
 * - Explicit 60 000 ms timeout for the test.
 * - Documented concurrent gate-battery reference load: sibling bun test and
 *   pnpm typecheck gate batteries on the shared 16-CPU host at load average
 *   about 11-23 (~11-23). The examination count is deterministic and
 *   load-independent; process CPU time is load-robust, not load-independent.
 */
import { describe, expect, test } from "bun:test";
import { joinSpendByRunId } from "../../packages/core/src/domain/spend-join";
import { phaseEvent, record } from "../fixtures/spend/join-fixtures";

const SAMPLES = 20;
const CPU_P95_BUDGET_MS = 2_000;
const TEST_TIMEOUT_MS = 60_000;

const nearestRankP95 = (samples: readonly number[]): number => {
  const sorted = [...samples].sort((left, right) => left - right);
  const index = Math.ceil(0.95 * sorted.length) - 1;
  return sorted[index] ?? 0;
};

describe("TC-SPEND-011 performance", () => {
  test(
    "10 000 records fold within a per-fold deterministic event-examination bound on one instrumented fold and CPU-time p95 <= 2000 ms over 20 uninstrumented samples with wall-clock p95 reference, timeout and documented reference-load header",
    { timeout: TEST_TIMEOUT_MS },
    () => {
      const records = Array.from({ length: 10_000 }, (_, index) => record(`r${index}`));
      const events = records.map((entry, index) => phaseEvent(entry.runId, `p${index % 10}`));
      const maxExaminations = 8 * (records.length + events.length);
      expect(maxExaminations).toBe(160_000);

      // One instrumented fold with a fresh counter starting at zero for this fold.
      let numericIndexReads = 0;
      const instrumentedEvents = new Proxy(events, {
        get(target, property, receiver) {
          if (typeof property === "string" && /^(?:0|[1-9]\d*)$/.test(property)) {
            numericIndexReads += 1;
            if (numericIndexReads > maxExaminations) {
              throw new Error(
                `deterministic event-examination bound exceeded: ${String(numericIndexReads)} > ${String(maxExaminations)}`,
              );
            }
          }
          return Reflect.get(target, property, receiver);
        },
      });
      const instrumented = joinSpendByRunId({ ref: "GH-591", records, events: instrumentedEvents });
      expect(instrumented.basis.attributed).toBe(10_000);
      expect(numericIndexReads).toBeLessThanOrEqual(maxExaminations);

      // Twenty uninstrumented folds: no Proxy on the timed event list.
      const cpuSamplesMs: number[] = [];
      const wallSamplesMs: number[] = [];
      for (let run = 0; run < SAMPLES; run += 1) {
        const cpuBefore = process.cpuUsage();
        const wallBefore = performance.now();
        const join = joinSpendByRunId({ ref: "GH-591", records, events });
        const wallElapsedMs = performance.now() - wallBefore;
        const cpuDelta = process.cpuUsage(cpuBefore);
        const cpuElapsedMs = (cpuDelta.user + cpuDelta.system) / 1000;
        cpuSamplesMs.push(cpuElapsedMs);
        wallSamplesMs.push(wallElapsedMs);
        expect(join.basis.attributed).toBe(10_000);
      }
      expect(cpuSamplesMs).toHaveLength(SAMPLES);
      expect(wallSamplesMs).toHaveLength(SAMPLES);

      const cpuP95 = nearestRankP95(cpuSamplesMs);
      const wallP95 = nearestRankP95(wallSamplesMs);
      console.log(
        `TC-SPEND-011 samples=${String(SAMPLES)} examinations=${String(numericIndexReads)}/${String(maxExaminations)} observed CPU-time p95=${cpuP95.toFixed(2)}ms wall-clock p95 (non-gated reference)=${wallP95.toFixed(2)}ms budget=${String(CPU_P95_BUDGET_MS)}ms`,
      );
      expect(
        cpuP95,
        `observed CPU-time p95=${cpuP95.toFixed(2)}ms wall-clock p95=${wallP95.toFixed(2)}ms samples=${String(SAMPLES)} budget=${String(CPU_P95_BUDGET_MS)}ms`,
      ).toBeLessThanOrEqual(CPU_P95_BUDGET_MS);
    },
  );
});
