/**
 * AC-02 / PROOF-02 (GH-486) — a 50k-record ledger with a current index serves
 * the hot read commands under 100 ms without reading the whole ledger file.
 *
 * `workflow status` and `brief change` both read the change's lifecycle state
 * through `readChangeTransitionsTolerant`: a probe freshness read plus a
 * key-prefix `readRecords("phase.transitions:")` scoped to the registry family.
 * This suite measures exactly that state read over a 50k ledger whose index is
 * already current, and counts the bytes the injected edge hands back. One full
 * rebuild is paid once (the cold index); the measured reads are warm.
 */
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { statSync, writeFileSync } from "node:fs";

import {
  STATE_SCHEMA_VERSION,
  type StateStoreIdentity,
} from "../../packages/core/src/contracts/index";
import {
  createNodeStateEdge,
  createStateStore,
  readChangeTransitionsTolerant,
  type StateRuntimeEdge,
} from "../../packages/core/src/state/index";
import {
  independentChecksum,
  ledgerPath,
  makeIdentity,
  makeTempRoot,
  removeRoot,
} from "../fixtures/state/harness";

setDefaultTimeout(180_000);

const RECORD_COUNT = 50_000;
const LATENCY_BOUND_MS = 100;
const CHANGE_REF = "GH-486";

type ByteCounter = { bytes: number };

const utf8Bytes = (value: unknown): number => {
  if (typeof value === "string") return Buffer.byteLength(value, "utf8");
  if (value instanceof Uint8Array) return value.byteLength;
  return 0;
};

/** Count every byte a read method handed back, whatever its return shape is. */
const countReturnedBytes = (value: unknown, counter: ByteCounter, depth = 0): void => {
  counter.bytes += utf8Bytes(value);
  if (depth >= 3 || value === null || typeof value !== "object") return;
  if (value instanceof Uint8Array) return;
  if (Array.isArray(value)) {
    for (const item of value) countReturnedBytes(item, counter, depth + 1);
    return;
  }
  for (const item of Object.values(value as Record<string, unknown>)) {
    countReturnedBytes(item, counter, depth + 1);
  }
};

/** The production edge with every read's returned bytes accounted for. */
const countingEdge = (counter: ByteCounter): StateRuntimeEdge => {
  const base = createNodeStateEdge();
  return new Proxy(base, {
    get(target, property, receiver) {
      const original = Reflect.get(target, property, receiver) as unknown;
      if (typeof original !== "function") return original;
      return (...args: unknown[]) => {
        const result = (original as (...params: unknown[]) => unknown).apply(target, args);
        countReturnedBytes(result, counter);
        return result;
      };
    },
  });
};

/** One valid `phase.transition` record payload carrying its folded history. */
const transitionLine = (sequence: number): string => {
  const transition = {
    changeRef: CHANGE_REF,
    phaseId: "delivery",
    operation: "complete",
    timestamp: "2026-12-10T00:00:00.000Z",
    outcome: "landed",
  };
  const payload = { ...transition, transitions: [transition] };
  return JSON.stringify({
    schemaVersion: STATE_SCHEMA_VERSION,
    kind: "phase.transition",
    key: `phase.transitions:${CHANGE_REF}`,
    sequence,
    checksum: independentChecksum(payload),
    payload,
  });
};

/**
 * Write 50k valid frames directly (the on-disk format is unchanged). Every
 * record but one is a `park` key, so the registry family stays small and a
 * key-prefix read over it is the intended O(result) hot path.
 */
const seedLedger = (identity: StateStoreIdentity): number => {
  const lines: string[] = [];
  const transitionAt = Math.floor(RECORD_COUNT / 2);
  for (let sequence = 1; sequence <= RECORD_COUNT; sequence += 1) {
    if (sequence === transitionAt) {
      lines.push(transitionLine(sequence));
      continue;
    }
    const payload = { n: sequence };
    lines.push(
      JSON.stringify({
        schemaVersion: STATE_SCHEMA_VERSION,
        kind: "park",
        key: `park.key-${sequence}`,
        sequence,
        checksum: independentChecksum(payload),
        payload,
      }),
    );
  }
  const text = `${lines.join("\n")}\n`;
  writeFileSync(ledgerPath(identity), text, { mode: 0o600 });
  return Buffer.byteLength(text, "utf8");
};

/** One measured hot read: elapsed milliseconds and bytes handed back. */
type Sample = {
  readonly elapsedMs: number;
  readonly bytes: number;
  readonly read: ReturnType<typeof readChangeTransitionsTolerant>;
};

const sampleRead = (store: ReturnType<typeof createStateStore>, counter: ByteCounter): Sample => {
  counter.bytes = 0;
  const started = performance.now();
  const read = readChangeTransitionsTolerant(store, CHANGE_REF);
  return { elapsedMs: performance.now() - started, bytes: counter.bytes, read };
};

describe("AC-02 a current index serves the hot reads under 100 ms without the ledger", () => {
  test("workflow status and brief change each complete in under 100 ms and read fewer bytes than the ledger", () => {
    const root = makeTempRoot("read-latency");
    try {
      const identity = makeIdentity(root);
      const ledgerBytes = seedLedger(identity);
      const counter: ByteCounter = { bytes: 0 };
      const store = createStateStore(identity, {
        driver: "sqlite",
        edge: countingEdge(counter),
      });

      // Cold index: the first read pays the one full rebuild from verified truth.
      const warmup = store.read({ requiredKeys: [] });
      expect(warmup.ok).toBe(true);

      // Both commands read the change state through this exact function.
      const samples: ReadonlyArray<readonly [string, Sample]> = [
        ["workflow status", sampleRead(store, counter)],
        ["brief change", sampleRead(store, counter)],
      ];

      for (const [label, sample] of samples) {
        expect(sample.read.ok, label).toBe(true);
        if (sample.read.ok) {
          expect(sample.read.value.present, label).toBe(true);
          expect(sample.read.value.transitions.length, label).toBeGreaterThan(0);
          expect(sample.read.value.evidence.rebuild, label).toBeUndefined();
        }
        // Non-vacuity: the read really handed bytes back through the edge.
        expect(sample.bytes, label).toBeGreaterThan(0);
        // The bound: under 100 ms and strictly fewer bytes than the whole ledger.
        expect(sample.elapsedMs, label).toBeLessThan(LATENCY_BOUND_MS);
        expect(sample.bytes, label).toBeLessThan(ledgerBytes);
        expect(sample.bytes, label).toBeLessThan(statSync(ledgerPath(identity)).size);
      }

      // The ledger itself is untouched: the warm reads are read-only.
      expect(statSync(ledgerPath(identity)).size).toBe(ledgerBytes);
    } finally {
      removeRoot(root);
    }
  });
});
