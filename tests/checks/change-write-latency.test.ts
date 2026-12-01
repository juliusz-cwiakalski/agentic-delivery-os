/**
 * TC-STATE-019 — the retry and latency budget: a p95 typed write completes in
 * ≤ 500 ms on the reference tree, and a failure names the observed value
 * (NFR-2).
 */
import { describe, expect, test } from "bun:test";
import {
  type ChangeWriteRequest,
  runChangeWrite,
} from "../../packages/core/src/domain/change-write-transaction";
import {
  blockerItem,
  makeTxnHarness,
  seededDocument,
  TXN_REF,
} from "../fixtures/change-txn/harness";

const BUDGET_MS = 500;
const SAMPLES = 50;

const request = (index: number): ChangeWriteRequest => ({
  changeRef: TXN_REF,
  role: "pm",
  idempotencyKey: `idem-${String(index).padStart(32, "0")}`,
  generatedBy: "blockers add@0.1.0",
  mutate: (current) => ({
    ...current,
    revision: current.revision + 1,
    blockers: [...current.blockers, blockerItem(index + 2)],
    receipt: { key: `idem-${String(index).padStart(32, "0")}`, outcome: "applied" },
  }),
  message: { subject: "feat(GH-434): add" },
});

describe("TC-STATE-019 the typed-write latency budget", () => {
  test("p50 and p95 are measured and p95 is inside the budget", async () => {
    const harness = makeTxnHarness();
    harness.seed(seededDocument());
    const samples: number[] = [];
    for (let index = 0; index < SAMPLES; index += 1) {
      const start = performance.now();
      const outcome = await runChangeWrite(harness.runtime, request(index));
      const elapsed = performance.now() - start;
      expect(outcome.ok).toBe(true);
      samples.push(elapsed);
    }
    const sorted = [...samples].sort((left, right) => left - right);
    const p50 = sorted[Math.floor(sorted.length * 0.5)] ?? 0;
    const p95 = sorted[Math.floor(sorted.length * 0.95)] ?? 0;
    expect(
      p95,
      `observed p50=${p50.toFixed(2)}ms p95=${p95.toFixed(2)}ms budget=${String(BUDGET_MS)}ms`,
    ).toBeLessThanOrEqual(BUDGET_MS);
  });

  test("the retry budget is bounded: a busy lock spends at most 7 sleeps", async () => {
    const harness = makeTxnHarness({ lockHeld: true });
    harness.seed(seededDocument());
    const outcome = await runChangeWrite(harness.runtime, request(0));
    expect(outcome.ok).toBe(false);
    expect(harness.sleepCalls).toHaveLength(7);
    expect(harness.sleepCalls.every((milliseconds) => milliseconds === 25)).toBe(true);
  });
});
