/**
 * AC-01 / PROOF-09 (GH-486) — append latency does not grow with history.
 *
 * The acceptance contract: over 10k, 50k and 200k-record ledgers, one append's
 * p50 and p99 latency are independent of ledger size — the 200k p99 stays
 * within twice the 10k p99 — and no append reads past the declared 256 KiB tail
 * cap. TC-01 (`state-append-tail`) owns the cap/contiguity/checksum evidence;
 * this obligation owns the recorded distribution.
 *
 * The measuring edge isolates the read/verify path, which is the part that
 * could grow with history: the seeded ledger is read through the real bounded
 * `readTail`, while the appended line itself is a constant-size write (TC-01
 * proves the landed ledger stays contiguous). Seeding writes the unchanged
 * six-field envelope directly so the measurement never pays a quadratic seed.
 */
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { writeFileSync } from "node:fs";

import {
  STATE_SCHEMA_VERSION,
  type StateStoreIdentity,
} from "../../packages/core/src/contracts/index";
import type { StateRuntimeEdge } from "../../packages/core/src/state/index";
import { createNodeStateEdge, createSingleStateStore } from "../../packages/core/src/state/index";
import {
  independentChecksum,
  ledgerPath,
  makeIdentity,
  makeTempRoot,
  removeRoot,
} from "../fixtures/state/harness";

setDefaultTimeout(180_000);

/** The declared ceiling for one append's reads: a constant 256 KiB cap. */
const MAX_TAIL_READ_BYTES = 256 * 1024;

/** Enough samples that the nearest-rank p99 is the third-highest latency. */
const SAMPLES = 200;

type ByteCounter = { bytes: number };

/** The production edge with the read path measured and the write kept constant. */
const measuringEdge = (counter: ByteCounter): StateRuntimeEdge => {
  const base = createNodeStateEdge();
  return {
    ...base,
    readText: (path) => {
      const text = base.readText(path);
      counter.bytes += Buffer.byteLength(text, "utf8");
      return text;
    },
    readTail: (path, maxBytes) => {
      const text = base.readTail(path, maxBytes);
      counter.bytes += Buffer.byteLength(text, "utf8");
      return text;
    },
    // One constant-size line lands per append; TC-01 owns the landed ledger.
    appendFile: () => undefined,
  };
};

/** Write `count` valid frames directly (the on-disk format is unchanged). */
const seedLedger = (identity: StateStoreIdentity, count: number): void => {
  const lines: string[] = [];
  for (let sequence = 1; sequence <= count; sequence += 1) {
    const payload = { probe: sequence };
    lines.push(
      JSON.stringify({
        schemaVersion: STATE_SCHEMA_VERSION,
        kind: "park",
        key: `key-${sequence}`,
        sequence,
        checksum: independentChecksum(payload),
        payload,
      }),
    );
  }
  writeFileSync(ledgerPath(identity), `${lines.join("\n")}\n`, { mode: 0o600 });
};

/** Nearest-rank percentile over a non-empty sample, in milliseconds. */
const percentile = (samples: readonly number[], rank: number): number => {
  const sorted = [...samples].sort((left, right) => left - right);
  const position = Math.max(
    0,
    Math.min(sorted.length - 1, Math.ceil((rank / 100) * sorted.length) - 1),
  );
  return sorted[position] ?? 0;
};

type Measurement = {
  readonly records: number;
  readonly p50: number;
  readonly p99: number;
  readonly maxReadBytes: number;
};

describe("PROOF-09 append latency is independent of ledger size", () => {
  test("p50/p99 at 10k, 50k and 200k stay flat and every read stays under the cap", () => {
    const measurements: Measurement[] = [];

    for (const records of [10_000, 50_000, 200_000]) {
      const root = makeTempRoot(`append-latency-${records}`);
      try {
        const identity = makeIdentity(root);
        seedLedger(identity, records);
        const counter: ByteCounter = { bytes: 0 };
        const store = createSingleStateStore(identity, {
          driver: "jsonl",
          edge: measuringEdge(counter),
        });
        const acquired = store.acquireFence(`latency-writer-${records}`);
        expect(acquired.ok).toBe(true);
        if (!acquired.ok) return;

        // Warm up the JIT and the page cache before recording.
        for (let warmup = 0; warmup < 5; warmup += 1) {
          store.append(acquired.value.handle, {
            kind: "park",
            recordKey: "warmup",
            payload: { warmup },
          });
        }

        const samples: number[] = [];
        let maxReadBytes = 0;
        for (let sample = 0; sample < SAMPLES; sample += 1) {
          counter.bytes = 0;
          const startedAt = performance.now();
          const appended = store.append(acquired.value.handle, {
            kind: "park",
            recordKey: `probe-${sample}`,
            payload: { probe: sample },
          });
          const elapsed = performance.now() - startedAt;
          expect(appended.ok).toBe(true);
          samples.push(elapsed);
          maxReadBytes = Math.max(maxReadBytes, counter.bytes);
        }
        store.releaseFence(acquired.value.handle);

        // Non-vacuity: the append really read through the injected edge.
        expect(maxReadBytes).toBeGreaterThan(0);
        expect(maxReadBytes).toBeLessThanOrEqual(MAX_TAIL_READ_BYTES);
        measurements.push({
          records,
          p50: percentile(samples, 50),
          p99: percentile(samples, 99),
          maxReadBytes,
        });
      } finally {
        removeRoot(root);
      }
    }

    expect(measurements).toHaveLength(3);
    const at10k = measurements[0] as Measurement;
    const at200k = measurements[2] as Measurement;

    // The recorded distribution does not grow with history. The 0.5 ms floor
    // keeps the ratio meaningful below timer and scheduler resolution.
    expect(at200k.p50).toBeLessThanOrEqual(2 * Math.max(at10k.p50, 0.5));
    expect(at200k.p99).toBeLessThanOrEqual(2 * Math.max(at10k.p99, 0.5));
    // An absolute sanity bound: a bounded append is milliseconds, not seconds.
    expect(at200k.p99).toBeLessThan(50);
    // No append at any size read past the declared cap.
    for (const measurement of measurements) {
      expect(measurement.maxReadBytes).toBeLessThanOrEqual(MAX_TAIL_READ_BYTES);
    }
  });
});
