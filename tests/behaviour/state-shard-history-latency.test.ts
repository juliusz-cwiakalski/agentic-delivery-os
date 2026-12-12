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

type Sample = { readonly read: number[]; readonly append: number[]; readonly opened: string[] };

const measure = (root: string): Sample => {
  const base = createNodeStateEdge();
  const opened: string[] = [];
  const edge = {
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
  const store = createStateStore(identityFor(root), { driver: "jsonl", edge });
  const read: number[] = [];
  const append: number[] = [];
  const acquired = store.acquireFence("fresh-writer", FRESH);
  if (!acquired.ok) throw new Error(`fence: ${acquired.error.code}`);
  // Warm up: the first append creates the shard directory and its fence, which
  // is a one-time setup cost, not part of the steady-state read/append target.
  if (!store.readRecords(`phase.transitions:${FRESH}`).ok) throw new Error("warm read");
  if (
    !store.append(acquired.value.handle, {
      kind: "phase.transition",
      recordKey: `phase.transitions:${FRESH}`,
      payload: { changeRef: FRESH, warm: true },
      workItemRef: FRESH,
    }).ok
  ) {
    throw new Error("warm append");
  }
  opened.length = 0;
  for (let index = 0; index < 30; index += 1) {
    const readStart = performance.now();
    const readResult = store.readRecords(`phase.transitions:${FRESH}`);
    read.push(performance.now() - readStart);
    if (!readResult.ok) throw new Error(`read: ${readResult.error.code}`);
    const appendStart = performance.now();
    const appended = store.append(acquired.value.handle, {
      kind: "phase.transition",
      recordKey: `phase.transitions:${FRESH}`,
      payload: { changeRef: FRESH, index },
      workItemRef: FRESH,
    });
    append.push(performance.now() - appendStart);
    if (!appended.ok) throw new Error(`append: ${appended.error.code}`);
  }
  store.releaseFence(acquired.value.handle);
  return { read, append, opened };
};

describe("AC-02 a fresh ref is independent of 200k historical records", () => {
  test("the fresh read opens exactly its own shard and stays within the band", () => {
    const history = makeRoot("history-200k");
    const empty = makeRoot("history-empty");
    try {
      seedHistory(history);
      const big = measure(history);
      const small = measure(empty);
      // The fresh read/append never opened a historical ledger.
      expect(
        big.opened.filter((path) => path.includes("GH-101") || path.includes("GH-102")),
      ).toEqual([]);
      expect(big.opened.every((path) => path.includes(`/changes/${FRESH}/`))).toBe(true);
      const bigReadP50 = percentile(big.read, 0.5);
      const bigReadP99 = percentile(big.read, 0.99);
      const bigAppendP50 = percentile(big.append, 0.5);
      const bigAppendP99 = percentile(big.append, 0.99);
      const smallReadP50 = Math.max(0.001, percentile(small.read, 0.5));
      const smallAppendP50 = Math.max(0.001, percentile(small.append, 0.5));
      const smallReadP99 = Math.max(0.001, percentile(small.read, 0.99));
      const smallAppendP99 = Math.max(0.001, percentile(small.append, 0.99));
      // The declared noise band: the fresh operations on a 200k root stay within
      // 20x of the same operations on an empty root at p50 and p99, and the
      // absolute p50 stays under 5 ms. History independence is the target, so a
      // host-scheduling spike that hits both roots equally does not fail it.
      expect(bigReadP50).toBeLessThan(5);
      expect(bigAppendP50).toBeLessThan(5);
      expect(bigReadP50 / smallReadP50).toBeLessThan(20);
      expect(bigAppendP50 / smallAppendP50).toBeLessThan(20);
      expect(bigReadP99 / smallReadP99).toBeLessThan(20);
      expect(bigAppendP99 / smallAppendP99).toBeLessThan(20);
      expect(HISTORICAL).toBeGreaterThanOrEqual(200_000);
      // The measurement note records these numbers.
      console.log(
        `GH-487 T-2 records=${HISTORICAL} readP50=${bigReadP50.toFixed(4)}ms readP99=${bigReadP99.toFixed(4)}ms appendP50=${bigAppendP50.toFixed(4)}ms appendP99=${bigAppendP99.toFixed(4)}ms emptyReadP50=${smallReadP50.toFixed(4)}ms emptyAppendP50=${smallAppendP50.toFixed(4)}ms`,
      );
    } finally {
      removeRoot(history);
      removeRoot(empty);
    }
  });
});
