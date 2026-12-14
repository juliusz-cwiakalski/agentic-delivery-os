/**
 * AC-01 (GH-486) — an append is bounded by a constant tail window, never by the
 * ledger's history.
 *
 * The acceptance contract: for a 10k, 50k and 200k-record ledger, one append
 * reads at most a bounded tail whose byte extent does not grow with the ledger,
 * the tail verifier checks the last frame's checksum and its link to the
 * previous sequence, and the landed ledger has contiguous sequences and valid
 * checksums throughout.
 *
 * The byte extent is observed through a counting edge: every value the append
 * reads back from the injected runtime edge contributes its UTF-8 byte length,
 * whichever read method the bounded-tail implementation uses. The fixtures are
 * written directly as the unchanged six-field envelope (`VFACT-08`) so the
 * measurement never pays the quadratic cost of seeding through the store.
 */
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import {
  STATE_SCHEMA_VERSION,
  STATE_SHARD_LIVE_BOUND_BYTES,
  type StateFenceHandle,
  type StateStoreIdentity,
  type StateStorePort,
} from "../../packages/core/src/contracts/index";
import type { StateRuntimeEdge } from "../../packages/core/src/state/index";
import { createNodeStateEdge, createSingleStateStore } from "../../packages/core/src/state/index";
import { verifyLedger } from "../../packages/core/src/state/ledger";
import {
  independentChecksum,
  ledgerPath,
  makeIdentity,
  makeTempRoot,
  openStore,
  removeRoot,
} from "../fixtures/state/harness";

setDefaultTimeout(180_000);

/** The declared ceiling for one append's tail read: a constant 256 KiB cap. */
const MAX_TAIL_READ_BYTES = 256 * 1024;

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

/** Write `count` valid ledger frames directly (the on-disk format is unchanged). */
const seedLedger = (identity: StateStoreIdentity, count: number): number => {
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
  const text = `${lines.join("\n")}\n`;
  writeFileSync(ledgerPath(identity), text, { mode: 0o600 });
  return Buffer.byteLength(text, "utf8");
};

/** The first integrity break of a ledger, or undefined when the whole body is valid. */
const firstLedgerBreak = (text: string): string | undefined => {
  if (!text.endsWith("\n")) return "the ledger has no terminal newline";
  const lines = text.slice(0, -1).split("\n");
  for (let index = 0; index < lines.length; index += 1) {
    const record = JSON.parse(lines[index] as string) as {
      sequence: number;
      checksum: string;
      payload: unknown;
    };
    if (record.sequence !== index + 1) {
      return `sequence ${record.sequence} at record position ${index + 1}`;
    }
    if (record.checksum !== independentChecksum(record.payload)) {
      return `checksum mismatch at record position ${index + 1}`;
    }
  }
  return undefined;
};

const loadLedger = (identity: StateStoreIdentity): string =>
  readFileSync(ledgerPath(identity), "utf8");

/** Rewrite the last frame of a valid ledger, leaving it invalid. */
const rewriteLastFrame = (
  identity: StateStoreIdentity,
  mutate: (record: Record<string, unknown>) => void,
): void => {
  const text = loadLedger(identity);
  const lines = text.slice(0, -1).split("\n");
  const last = JSON.parse(lines[lines.length - 1] as string) as Record<string, unknown>;
  mutate(last);
  lines[lines.length - 1] = JSON.stringify(last);
  writeFileSync(ledgerPath(identity), `${lines.join("\n")}\n`, { mode: 0o600 });
};

/** Run `body` under an acquired fence and return the body's own result. */
const underFence = <T>(
  store: StateStorePort,
  token: string,
  body: (handle: StateFenceHandle) => T,
): T => {
  const acquired = store.acquireFence(token);
  if (!acquired.ok) throw new Error(`acquire failed: ${acquired.error.code}`);
  try {
    return body(acquired.value.handle);
  } finally {
    store.releaseFence(acquired.value.handle);
  }
};

describe("AC-01 one append reads a bounded tail at 10k, 50k and 200k records", () => {
  test("the tail read does not grow with the ledger and every append lands one valid record", () => {
    const measurements: { readonly records: number; readonly readBytes: number }[] = [];

    for (const records of [10_000, 50_000, 200_000]) {
      const root = makeTempRoot(`append-tail-${records}`);
      try {
        const identity = makeIdentity(root);
        const ledgerBytes = seedLedger(identity, records);
        const counter: ByteCounter = { bytes: 0 };
        const store = createSingleStateStore(identity, {
          driver: "jsonl",
          edge: countingEdge(counter),
        });

        const acquired = store.acquireFence("append-tail-writer");
        expect(acquired.ok).toBe(true);
        if (!acquired.ok) return;
        counter.bytes = 0;
        const appended = store.append(acquired.value.handle, {
          kind: "park",
          recordKey: "tail-probe",
          payload: { probe: records + 1 },
        });
        const firstReadBytes = counter.bytes;
        expect(appended.ok).toBe(true);
        if (appended.ok) expect(appended.value.sequence).toBe(records + 1);

        // GH-487: a ledger already past the 16 MiB live bound seals before the
        // next append, so that one append reads the whole active segment once.
        // The bounded-tail property is then measured on the next append, which
        // reads only the fresh segment's window.
        const sealsFirst = ledgerBytes > STATE_SHARD_LIVE_BOUND_BYTES;
        let readBytes = firstReadBytes;
        if (sealsFirst) {
          expect(firstReadBytes).toBeGreaterThan(MAX_TAIL_READ_BYTES);
          const archive = join(root, "archive");
          expect(existsSync(archive)).toBe(true);
          expect(readdirSync(archive).filter((name) => name.endsWith(".jsonl"))).toHaveLength(1);
          counter.bytes = 0;
          const second = store.append(acquired.value.handle, {
            kind: "park",
            recordKey: "tail-probe-2",
            payload: { probe: records + 2 },
          });
          readBytes = counter.bytes;
          expect(second.ok).toBe(true);
          if (second.ok) expect(second.value.sequence).toBe(records + 2);
        }
        store.releaseFence(acquired.value.handle);

        // Non-vacuity: the append really read through the injected edge.
        expect(readBytes).toBeGreaterThan(0);
        expect(readBytes).toBeLessThanOrEqual(MAX_TAIL_READ_BYTES);
        if (!sealsFirst) expect(readBytes).toBeLessThan(ledgerBytes);
        measurements.push({ records, readBytes });

        if (!sealsFirst) {
          const after = loadLedger(identity);
          expect(after.length).toBeGreaterThan(ledgerBytes);
          expect(firstLedgerBreak(after)).toBeUndefined();
        } else {
          // The sealed segment and the fresh active segment each verify; the
          // active starts at the derived base.
          const archive = join(root, "archive");
          const segment = readdirSync(archive).find((name) => name.endsWith(".jsonl"));
          expect(segment).toBeDefined();
          if (segment !== undefined) {
            expect(verifyLedger(readFileSync(join(archive, segment), "utf8")).status).toBe(
              "verified",
            );
          }
          const active = verifyLedger(loadLedger(identity), STATE_SCHEMA_VERSION, records + 1);
          expect(active.status).toBe("verified");
          if (active.status === "verified") {
            expect(active.records.map((record) => record.sequence)).toEqual([
              records + 1,
              records + 2,
            ]);
          }
        }
      } finally {
        removeRoot(root);
      }
    }

    expect(measurements).toHaveLength(3);
    const at10k = measurements[0]?.readBytes ?? 0;
    const at200k = measurements[2]?.readBytes ?? Number.POSITIVE_INFINITY;
    // The extent is a constant window, not a fraction of the ledger.
    expect(at200k).toBeLessThanOrEqual(at10k + 4096);
    expect(at200k).toBeLessThanOrEqual(MAX_TAIL_READ_BYTES);
  });
});

/** One serialized frame whose payload is `payload`; the on-disk format is unchanged. */
const frameLine = (sequence: number, key: string, payload: unknown): string =>
  JSON.stringify({
    schemaVersion: STATE_SCHEMA_VERSION,
    kind: "park",
    key,
    sequence,
    checksum: independentChecksum(payload),
    payload,
  });

/** The declared window; a single record larger than this exceeds it. */
const TAIL_WINDOW_BYTES = 256 * 1024 - 4 * 1024;

describe("AC-01 a healthy ledger whose last frame exceeds the window never reads torn", () => {
  test("a single record larger than the window appends and a warm indexed read serves it", () => {
    const root = makeTempRoot("append-tail-huge-record");
    try {
      const identity = makeIdentity(root);
      // One record whose serialized line is larger than the tail window: the
      // bounded read must grow to the last frame instead of mistaking its
      // leading fragment for a previous frame and reporting a torn ledger.
      const hugePayload = { text: "h".repeat(TAIL_WINDOW_BYTES + 40_000) };
      const hugeLine = frameLine(1, "huge", hugePayload);
      expect(Buffer.byteLength(hugeLine, "utf8")).toBeGreaterThan(TAIL_WINDOW_BYTES);
      writeFileSync(ledgerPath(identity), `${hugeLine}\n`, { mode: 0o600 });

      // The append must derive sequence 2 from the huge last frame, not refuse.
      const { store } = openStore(identity);
      const appended = underFence(store, "huge-writer", (handle) =>
        store.append(handle, { kind: "park", recordKey: "after", payload: { n: 2 } }),
      );
      expect(appended.ok).toBe(true);
      if (appended.ok) expect(appended.value.sequence).toBe(2);

      // A warm indexed read must serve the huge record: the first read rebuilds
      // the index from verified truth, the second is served size-fresh.
      const indexed = openStore(identity, { driver: "sqlite" }).store;
      const rebuilt = indexed.read({ requiredKeys: ["huge"] });
      expect(rebuilt.ok).toBe(true);
      if (rebuilt.ok) {
        expect(rebuilt.value.values.huge).toEqual(hugePayload);
      }
      const warm = indexed.read({ requiredKeys: ["huge"] });
      expect(warm.ok).toBe(true);
      if (warm.ok) {
        expect(warm.value.values.huge).toEqual(hugePayload);
        expect(warm.value.evidence.rebuild).toBeUndefined();
      }
    } finally {
      removeRoot(root);
    }
  });

  test("a huge truncated tail still refuses state.store.torn with the position", () => {
    const root = makeTempRoot("append-tail-huge-torn");
    try {
      const identity = makeIdentity(root);
      const first = frameLine(1, "small", { n: 1 });
      // A huge partial frame after a valid one: no terminal newline, larger
      // than the window, so the verifier must grow past it to locate record 1.
      const partial = `{"schemaVersion":"${STATE_SCHEMA_VERSION}","kind":"park","key":"broken","sequence":2,"checksum":"0000000000000000","payload":"${"x".repeat(TAIL_WINDOW_BYTES + 40_000)}`;
      writeFileSync(ledgerPath(identity), `${first}\n${partial}`, { mode: 0o600 });
      const before = loadLedger(identity);
      const { store } = openStore(identity);

      const outcome = underFence(store, "huge-torn-writer", (handle) =>
        store.append(handle, { kind: "park", recordKey: "appended", payload: 1 }),
      );
      expect(outcome.ok).toBe(false);
      if (!outcome.ok) {
        expect(outcome.error.code).toBe("state.store.torn");
        expect(outcome.error.location.record).toBe(2);
      }
      expect(loadLedger(identity)).toBe(before);
    } finally {
      removeRoot(root);
    }
  });
});

describe("AC-01 the tail verifier checks the last frame's checksum and its sequence link", () => {
  test("a last frame whose checksum does not verify refuses the append with state.store.torn", () => {
    const root = makeTempRoot("append-tail-bad-checksum");
    try {
      const identity = makeIdentity(root);
      seedLedger(identity, 50);
      rewriteLastFrame(identity, (record) => {
        record.checksum = "0000000000000000";
      });
      const before = loadLedger(identity);
      const { store } = openStore(identity);

      const outcome = underFence(store, "writer", (handle) =>
        store.append(handle, { kind: "park", recordKey: "appended", payload: 1 }),
      );
      expect(outcome.ok).toBe(false);
      if (!outcome.ok) {
        expect(outcome.error.code).toBe("state.store.torn");
        expect(outcome.error.location.record).toBe(50);
      }
      expect(loadLedger(identity)).toBe(before);
    } finally {
      removeRoot(root);
    }
  });

  test("a last frame that does not link to the previous sequence refuses the append", () => {
    const root = makeTempRoot("append-tail-bad-link");
    try {
      const identity = makeIdentity(root);
      seedLedger(identity, 50);
      rewriteLastFrame(identity, (record) => {
        record.sequence = 500;
      });
      const before = loadLedger(identity);
      const { store } = openStore(identity);

      const outcome = underFence(store, "writer", (handle) =>
        store.append(handle, { kind: "park", recordKey: "appended", payload: 1 }),
      );
      expect(outcome.ok).toBe(false);
      if (!outcome.ok) {
        expect(outcome.error.code).toBe("state.store.torn");
        expect(outcome.error.location.record).toBe(50);
      }
      expect(loadLedger(identity)).toBe(before);
    } finally {
      removeRoot(root);
    }
  });

  test("the tamper control proves the seeded ledger was valid before the mutation", () => {
    const root = makeTempRoot("append-tail-controls");
    try {
      const identity = makeIdentity(root);
      seedLedger(identity, 50);
      expect(firstLedgerBreak(loadLedger(identity))).toBeUndefined();
      rewriteLastFrame(identity, (record) => {
        record.checksum = "0000000000000000";
      });
      expect(firstLedgerBreak(loadLedger(identity))).toBe(
        "checksum mismatch at record position 50",
      );
    } finally {
      removeRoot(root);
    }
  });
});
