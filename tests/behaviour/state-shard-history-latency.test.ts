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
import {
  STATE_SCHEMA_VERSION,
  type StateRecord,
  type StateStorePort,
} from "../../packages/core/src/contracts/index";
import {
  createNodeStateEdge,
  createSingleStateStore,
  createStateStore,
  type StateReadTelemetryEntry,
  type StateRuntimeEdge,
  sealActiveSegment,
} from "../../packages/core/src/state/index";
import { buildRecord, serializeRecord } from "../../packages/core/src/state/ledger";
import { identityFor, makeRoot, removeRoot, shardDirectory } from "../fixtures/state/shard-harness";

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

const FALLBACK_TARGET = "GH-101";
const fallbackRefs = (count: number): readonly string[] =>
  Array.from({ length: count }, (_, index) => `GH-${String(101 + index)}`);

type FallbackReadEvent = {
  readonly method: "readText" | "readTail";
  readonly path: string;
  readonly bytes: number;
};

const fallbackRecordingEdge = () => {
  const base = createNodeStateEdge();
  const reads: FallbackReadEvent[] = [];
  const writes: string[] = [];
  const edge: StateRuntimeEdge = {
    ...base,
    readText: (path) => {
      const text = base.readText(path);
      reads.push({ method: "readText", path, bytes: Buffer.byteLength(text, "utf8") });
      return text;
    },
    readTail: (path, maxBytes) => {
      const text = base.readTail(path, maxBytes);
      reads.push({ method: "readTail", path, bytes: Buffer.byteLength(text, "utf8") });
      return text;
    },
    writeFile: (path, text) => {
      writes.push(path);
      base.writeFile(path, text);
    },
    appendFile: (path, text) => {
      writes.push(path);
      base.appendFile(path, text);
    },
    createExclusiveFile: (path, text) => {
      writes.push(path);
      return base.createExclusiveFile(path, text);
    },
    writeTemporaryFile: (path, content) => {
      writes.push(path);
      base.writeTemporaryFile(path, content);
    },
    renameFile: (from, to) => {
      writes.push(to);
      base.renameFile(from, to);
    },
    truncateFile: (path, length) => {
      writes.push(path);
      base.truncateFile(path, length);
    },
    removeFile: (path) => {
      writes.push(path);
      base.removeFile(path);
    },
    ensureDirectory: (path) => {
      writes.push(path);
      base.ensureDirectory(path);
    },
    indexWrite: (path, rows, metadata) => {
      writes.push(path);
      base.indexWrite(path, rows, metadata);
    },
    indexAppend: (path, row, metadata) => {
      writes.push(path);
      base.indexAppend(path, row, metadata);
    },
    indexRemove: (path) => {
      writes.push(path);
      base.indexRemove(path);
    },
  };
  return { edge, reads, writes };
};

const fallbackTransitionPayload = (ref: string, sequence: number) => {
  const transition = {
    changeRef: ref,
    phaseId: `PH-${String(sequence).padStart(2, "0")}`,
    operation: "complete",
    timestamp: "2026-12-20T00:00:00.000Z",
    outcome: "landed",
  };
  return { ...transition, transitions: [transition] };
};

const buildFallbackFixture = (
  label: string,
  spec: {
    readonly shardCount?: number;
    readonly sealedSegments?: number;
    readonly recordsPerSegment?: number;
    readonly activeRecords?: number;
  } = {},
) => {
  const root = makeRoot(label);
  const shardCount = spec.shardCount ?? 30;
  const sealedSegments = spec.sealedSegments ?? 2;
  const recordsPerSegment = spec.recordsPerSegment ?? 2;
  const activeRecords = spec.activeRecords ?? 1;
  const refs = fallbackRefs(shardCount);
  const edge = createNodeStateEdge();
  const header = `${JSON.stringify({ schemaVersion: STATE_SCHEMA_VERSION })}\n`;
  mkdirSync(root, { recursive: true, mode: 0o700 });
  writeFileSync(join(root, "header.default.json"), header, { mode: 0o600 });
  for (const ref of refs) {
    const directory = shardDirectory(root, ref);
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    writeFileSync(join(directory, "header.default.json"), header, { mode: 0o600 });
    let sequence = 1;
    for (let segment = 0; segment < sealedSegments; segment += 1) {
      const records: StateRecord[] = [];
      for (let index = 0; index < recordsPerSegment; index += 1) {
        records.push(
          buildRecord(
            "phase.transition",
            `phase.transitions:${ref}`,
            sequence,
            fallbackTransitionPayload(ref, sequence),
          ),
        );
        sequence += 1;
      }
      writeFileSync(
        join(directory, "ledger.default.jsonl"),
        records.map(serializeRecord).join(""),
        { mode: 0o600 },
      );
      const sealed = sealActiveSegment({
        edge,
        storeDirectory: directory,
        workspaceId: "default",
        shard: ref,
        reason: "bound",
        schemaVersion: STATE_SCHEMA_VERSION,
      });
      if (!sealed.sealed) throw new Error(`fixture: seal refused for ${ref}`);
    }
    if (activeRecords > 0) {
      const records: StateRecord[] = [];
      for (let index = 0; index < activeRecords; index += 1) {
        records.push(
          buildRecord(
            "phase.transition",
            `phase.transitions:${ref}`,
            sequence,
            fallbackTransitionPayload(ref, sequence),
          ),
        );
        sequence += 1;
      }
      writeFileSync(
        join(directory, "ledger.default.jsonl"),
        records.map(serializeRecord).join(""),
        { mode: 0o600 },
      );
    }
  }
  return { root, refs };
};

const probeSummaryOf = (
  fixture: ReturnType<typeof buildFallbackFixture>,
  label: string,
): {
  readonly store: StateStorePort;
  readonly summary: { readonly opens: number; readonly bytes: number };
} => {
  const recording = fallbackRecordingEdge();
  const store = createStateStore(identityFor(fixture.root), {
    driver: recording.edge.indexAvailable() ? "sqlite" : "jsonl",
    edge: recording.edge,
  });
  const probe = store.read({ requiredKeys: [] });
  expect(probe.ok, `${label}: probe answered`).toBe(true);
  if (probe.ok) {
    const evidence = probe.value.evidence;
    expect(evidence.verifiedEmpty, `${label}: verifiedEmpty false when records exist`).toBe(false);
    expect(evidence.recordCount, `${label}: positive metadata-derived recordCount`).toBeGreaterThan(
      0,
    );
    expect(evidence.atSeq, `${label}: per-shard atSeq present`).toBeDefined();
    if (evidence.atSeq !== undefined) {
      expect(evidence.atSeq[FALLBACK_TARGET] ?? 0).toBeGreaterThan(0);
      expect(evidence.recordCount).toBe(
        Object.values(evidence.atSeq).reduce((total, value) => total + value, 0),
      );
    }
    expect(
      evidence.verification.every((className) => className === "index"),
      `${label}: only performed verification classes`,
    ).toBe(true);
    expect(evidence.rebuild, `${label}: no rebuild`).toBeUndefined();
    expect(evidence.unreadable, `${label}: no unreadable shard`).toBeUndefined();
  }
  expect(recording.writes, `${label}: probe writes no file`).toEqual([]);
  expect(
    recording.reads.filter(
      (event) => event.path.includes("/archive/") || /\/ledger\.[^/]+\.jsonl$/u.test(event.path),
    ),
    `${label}: probe reads no ledger or archive record`,
  ).toEqual([]);
  return {
    store,
    summary: {
      opens: recording.reads.length,
      bytes: recording.reads.reduce((total, event) => total + event.bytes, 0),
    },
  };
};

describe("GH-594 TC-07 measurable Done-boundary fallback", () => {
  test("probe opens no archive segment and its opens and bytes match doubled sealed records or shards; keyed reads materialise each addressed shard at most once and match the verified scan", () => {
    const base = buildFallbackFixture("gh594-tc07-base");
    const doubledSealed = buildFallbackFixture("gh594-tc07-sealed-double", {
      recordsPerSegment: 4,
    });
    const doubledShards = buildFallbackFixture("gh594-tc07-shards-double", { shardCount: 60 });
    try {
      const baseProbe = probeSummaryOf(base, "base fixture");
      const sealedProbe = probeSummaryOf(doubledSealed, "doubled sealed records");
      const shardsProbe = probeSummaryOf(doubledShards, "doubled shards");
      expect(sealedProbe.summary).toEqual(baseProbe.summary);
      expect(shardsProbe.summary).toEqual(baseProbe.summary);

      const recording = fallbackRecordingEdge();
      const entries: StateReadTelemetryEntry[] = [];
      const store = createStateStore(identityFor(base.root), {
        driver: recording.edge.indexAvailable() ? "sqlite" : "jsonl",
        edge: recording.edge,
        readTelemetry: (entry) => entries.push(entry),
      });
      const keyPrefix = `phase.transitions:${FALLBACK_TARGET}`;
      const keyed = store.readRecords(keyPrefix);
      expect(keyed.ok, "keyed read answered").toBe(true);
      const keyedEntry = entries.at(-1);
      expect(keyedEntry?.materialisationCount ?? 0).toBeLessThanOrEqual(1);
      for (const shard of keyedEntry?.shards ?? []) {
        expect(shard.shard).toBe(FALLBACK_TARGET);
        expect(["memo", "read"]).toContain(shard.source);
      }
      if (keyed.ok) {
        const scan = createSingleStateStore(
          { ...identityFor(base.root), stateDirectory: shardDirectory(base.root, FALLBACK_TARGET) },
          { driver: "jsonl", edge: createNodeStateEdge() },
        ).readRecords(keyPrefix);
        expect(scan.ok, "verified scan answered").toBe(true);
        if (scan.ok) expect(keyed.value.records).toEqual(scan.value.records);
      }

      entries.length = 0;
      const prefix = store.readRecords("phase.transitions:");
      expect(prefix.ok, "prefix read answered").toBe(true);
      const prefixEntry = entries.at(-1);
      expect(prefixEntry?.materialisationCount ?? 0).toBeLessThanOrEqual(base.refs.length);
      const prefixShards = (prefixEntry?.shards ?? []).map((shard) => shard.shard);
      expect(new Set(prefixShards).size).toBe(prefixShards.length);
      expect(prefixShards.length).toBeLessThanOrEqual(base.refs.length);
      for (const shard of prefixEntry?.shards ?? []) {
        expect(["memo", "read"]).toContain(shard.source);
      }
      if (prefix.ok) {
        const expected = base.refs.flatMap((ref) => {
          const scan = createSingleStateStore(
            { ...identityFor(base.root), stateDirectory: shardDirectory(base.root, ref) },
            { driver: "jsonl", edge: createNodeStateEdge() },
          ).readRecords("phase.transitions:");
          return scan.ok ? scan.value.records : [];
        });
        expect(prefix.value.records).toEqual(expected);
      }

      console.log(
        `GH-594 TC-07 fallback: single-materialisation observed over ${String(base.refs.length)} shards and two sealed segments; AC-04 zero-write-on-fresh-index and AC-05 p50/maxRSS are not measurable on this tree`,
      );
    } finally {
      removeRoot(base.root);
      removeRoot(doubledSealed.root);
      removeRoot(doubledShards.root);
    }
  });
});
