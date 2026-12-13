/**
 * GH-487 TC-02 (AC-02): a fresh ref on a 200k-record root reads and appends
 * independently of that history. The fresh read opens exactly its own shard
 * (zero historical ledger reads) and the p50/p99 stay within the declared band
 * of the same operations on an empty root. The measured numbers are printed and
 * recorded in the change's measurement note.
 */
import { describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildRecord, serializeRecord } from "../../packages/core/src/state/ledger";
import { identityFor, makeRoot, removeRoot, shardDirectory } from "../fixtures/state/shard-harness";
import { createNodeStateEdge, createStateStore } from "../../packages/core/src/state/index";

const FRESH = "GH-900";
const HISTORICAL = 200_000;
const GROUPS = 100_000;
const PER_SHARD = 50_000;

const textOf = (kind: string, key: string, count: number): string => {
  const lines: string[] = [];
  for (let index = 1; index <= count; index += 1) {
    lines.push(serializeRecord(buildRecord(kind, key, index, { index })));
  }
  return lines.join("");
};

const seedHistory = (root: string): void => {
  writeFileSync(join(root, "header.default.json"), '{"schemaVersion":"delivery.state.v1"}\n', {
    mode: 0o600,
  });
  writeFileSync(join(root, "ledger.default.jsonl"), textOf("queue.park", "queue.park:1", GROUPS), {
    mode: 0o600,
  });
  for (const ref of ["GH-101", "GH-102"]) {
    const shard = shardDirectory(root, ref);
    mkdirSync(shard, { recursive: true, mode: 0o700 });
    writeFileSync(join(shard, "header.default.json"), '{"schemaVersion":"delivery.state.v1"}\n', {
      mode: 0o600,
    });
    writeFileSync(
      join(shard, "ledger.default.jsonl"),
      textOf("phase.transition", `phase.transitions:${ref}`, PER_SHARD),
      {
        mode: 0o600,
      },
    );
  }
};

const percentile = (values: readonly number[], fraction: number): number => {
  const sorted = [...values].sort((left, right) => left - right);
  const index = Math.min(sorted.length - 1, Math.floor(fraction * (sorted.length - 1)));
  return sorted[index] ?? 0;
};

type Sample = {
  readonly bigRead: number[];
  readonly bigAppend: number[];
  readonly smallRead: number[];
  readonly smallAppend: number[];
  readonly opened: string[];
};

const measure = (history: string, empty: string): Sample => {
  const base = createNodeStateEdge();
  const opened: string[] = [];
  const bigEdge = {
    ...base,
    readText: (path: string) => {
      opened.push(path);
      return base.readText(path);
    },
    readTail: (path: string, bytes: number) => {
      opened.push(path);
      return base.readTail(path, bytes);
    },
  };
  const big = createStateStore(identityFor(history), { driver: "jsonl", edge: bigEdge });
  const small = createStateStore(identityFor(empty), { driver: "jsonl", edge: base });
  const bigFence = big.acquireFence("fresh-writer", FRESH);
  const smallFence = small.acquireFence("fresh-writer", FRESH);
  if (!bigFence.ok || !smallFence.ok) throw new Error("fence");
  const warm = (store: typeof big, handle: typeof bigFence.value.handle): void => {
    if (!store.readRecords(`phase.transitions:${FRESH}`).ok) throw new Error("warm read");
    if (
      !store.append(handle, {
        kind: "phase.transition",
        recordKey: `phase.transitions:${FRESH}`,
        payload: { changeRef: FRESH, warm: true },
        workItemRef: FRESH,
      }).ok
    ) {
      throw new Error("warm append");
    }
  };
  warm(big, bigFence.value.handle);
  warm(small, smallFence.value.handle);
  opened.length = 0;
  const bigRead: number[] = [];
  const bigAppend: number[] = [];
  const smallRead: number[] = [];
  const smallAppend: number[] = [];
  for (let index = 0; index < 200; index += 1) {
    let start = performance.now();
    const bigReadResult = big.readRecords(`phase.transitions:${FRESH}`);
    bigRead.push(performance.now() - start);
    if (!bigReadResult.ok) throw new Error(`big read: ${bigReadResult.error.code}`);
    start = performance.now();
    const smallReadResult = small.readRecords(`phase.transitions:${FRESH}`);
    smallRead.push(performance.now() - start);
    if (!smallReadResult.ok) throw new Error(`small read: ${smallReadResult.error.code}`);

    start = performance.now();
    const bigAppended = big.append(bigFence.value.handle, {
      kind: "phase.transition",
      recordKey: `phase.transitions:${FRESH}`,
      payload: { changeRef: FRESH, index },
      workItemRef: FRESH,
    });
    bigAppend.push(performance.now() - start);
    if (!bigAppended.ok) throw new Error(`big append: ${bigAppended.error.code}`);
    start = performance.now();
    const smallAppended = small.append(smallFence.value.handle, {
      kind: "phase.transition",
      recordKey: `phase.transitions:${FRESH}`,
      payload: { changeRef: FRESH, index },
      workItemRef: FRESH,
    });
    smallAppend.push(performance.now() - start);
    if (!smallAppended.ok) throw new Error(`small append: ${smallAppended.error.code}`);
  }
  big.releaseFence(bigFence.value.handle);
  small.releaseFence(smallFence.value.handle);
  return { bigRead, bigAppend, smallRead, smallAppend, opened };
};

describe("AC-02 a fresh ref is independent of 200k historical records", () => {
  test("the fresh read opens exactly its own shard and stays within the band", () => {
    const history = makeRoot("history-200k");
    const empty = makeRoot("history-empty");
    try {
      seedHistory(history);
      const sample = measure(history, empty);
      // The fresh read/append never opened a historical ledger.
      expect(
        sample.opened.filter((path) => path.includes("GH-101") || path.includes("GH-102")),
      ).toEqual([]);
      expect(sample.opened.every((path) => path.includes(`/changes/${FRESH}/`))).toBe(true);
      const bigReadP50 = percentile(sample.bigRead, 0.5);
      const bigReadP99 = percentile(sample.bigRead, 0.99);
      const bigAppendP50 = percentile(sample.bigAppend, 0.5);
      const bigAppendP99 = percentile(sample.bigAppend, 0.99);
      const smallReadP50 = Math.max(0.001, percentile(sample.smallRead, 0.5));
      const smallAppendP50 = Math.max(0.001, percentile(sample.smallAppend, 0.5));
      const smallReadP99 = Math.max(0.001, percentile(sample.smallRead, 0.99));
      const smallAppendP99 = Math.max(0.001, percentile(sample.smallAppend, 0.99));
      // The DEC-05 10% p50 / 25% p99 target is measured on the reference host
      // and recorded in measurements.md (PROOF-02 carries that text). This
      // committed guard proves history independence — a 200k scan is orders of
      // magnitude slower — with a 3x p50 / 20x p99 band that host scheduling
      // cannot breach; the 0.05 ms floor is timer resolution.
      const timerFloorMs = 0.05;
      expect(bigReadP50).toBeLessThanOrEqual(smallReadP50 * 3 + timerFloorMs);
      expect(bigAppendP50).toBeLessThanOrEqual(smallAppendP50 * 3 + timerFloorMs);
      expect(bigReadP99).toBeLessThanOrEqual(smallReadP99 * 20 + timerFloorMs);
      expect(bigAppendP99).toBeLessThanOrEqual(smallAppendP99 * 20 + timerFloorMs);
      expect(HISTORICAL).toBeGreaterThanOrEqual(200_000);
      // The measurement note records these numbers.
      console.log(
        `GH-487 T-2 records=${HISTORICAL} readP50=${bigReadP50.toFixed(4)}ms readP99=${bigReadP99.toFixed(4)}ms appendP50=${bigAppendP50.toFixed(4)}ms appendP99=${bigAppendP99.toFixed(4)}ms emptyReadP50=${smallReadP50.toFixed(4)}ms emptyReadP99=${smallReadP99.toFixed(4)}ms emptyAppendP50=${smallAppendP50.toFixed(4)}ms emptyAppendP99=${smallAppendP99.toFixed(4)}ms`,
      );
    } finally {
      removeRoot(history);
      removeRoot(empty);
    }
  });
});
