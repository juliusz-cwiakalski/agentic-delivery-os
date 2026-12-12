/**
 * TC-02 / AC-02 / PROOF-02 (GH-489 PH-01) — one thousand distinct reads over a
 * 50,000-record in-memory shard are served under a 10 ms p99. The measured p50
 * and p99 are recorded in the test output so the phase handover can cite them.
 */
import { describe, expect, test } from "bun:test";
import {
  buildShardRecords,
  createShardEngine,
  shardPayload,
} from "../fixtures/state/service-harness";

const SHARD_RECORDS = 50_000;
const READS = 1_000;
const P99_BOUND_MS = 10;

const percentile = (samples: readonly number[], p: number): number => {
  const sorted = [...samples].sort((left, right) => left - right);
  const index = Math.max(0, Math.ceil((p / 100) * sorted.length) - 1);
  const value = sorted[Math.min(index, sorted.length - 1)];
  return value ?? 0;
};

const shardOrdinal = (readIndex: number): number => ((readIndex * 47) % SHARD_RECORDS) + 1;

describe("TC-02 in-memory read latency", () => {
  test("a 50k in-memory shard serves 1,000 distinct reads under a 10 ms p99", () => {
    const engine = createShardEngine(buildShardRecords(SHARD_RECORDS));
    const atSeq = engine.currentSeq();
    expect(atSeq).toBe(SHARD_RECORDS);

    const durations: number[] = [];
    let answered = 0;
    for (let readIndex = 0; readIndex < READS; readIndex += 1) {
      const ordinal = shardOrdinal(readIndex);
      const key = `shard:${ordinal}`;
      const started = performance.now();
      const read = engine.readAt(atSeq, [key]);
      durations.push(performance.now() - started);
      if (read.ok && read.value.values[key] !== undefined) answered += 1;
    }

    expect(answered).toBe(READS);
    const p50 = percentile(durations, 50);
    const p99 = percentile(durations, 99);
    console.log(
      `TC-02 read latency: p50=${p50.toFixed(3)}ms p99=${p99.toFixed(3)}ms ` +
        `(records=${SHARD_RECORDS}, reads=${READS}, pinnedSeq=${atSeq})`,
    );

    expect(p50).toBeLessThan(P99_BOUND_MS);
    expect(p99).toBeLessThan(P99_BOUND_MS);

    // The shard's folded values still carry the last record's payload.
    expect(engine.foldValues()["shard:50000"]).toEqual(shardPayload(SHARD_RECORDS));
  });
});
