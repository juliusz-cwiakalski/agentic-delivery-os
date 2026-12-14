/**
 * AC-04 / PROOF-10 (GH-486) — the optional open-time flag runs the full
 * verification at construction.
 *
 * The acceptance contract: a torn ledger refuses at construction when the flag
 * is present; a healthy ledger constructs without reading every record when the
 * flag is absent, and with the full verify when it is present. TC-04
 * (`state-verify`) owns the explicit `state verify`/`checkIntegrity` refusals
 * and the pre-change open; this obligation owns the construction-time timing.
 *
 * The count is observed through the injected edge: every `readText` of the
 * ledger is one whole-ledger read. Construction over a seeded ledger reads no
 * record unless the flag is set, and a captured tear is never re-read by the
 * first operation.
 */
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { readFileSync, writeFileSync } from "node:fs";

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

setDefaultTimeout(120_000);

type ReadCounter = { ledger: number };

/** The production edge, counting whole-ledger reads made through `readText`. */
const countingEdge = (identity: StateStoreIdentity, counter: ReadCounter): StateRuntimeEdge => {
  const base = createNodeStateEdge();
  const ledger = ledgerPath(identity);
  return {
    ...base,
    readText: (path) => {
      if (path === ledger) counter.ledger += 1;
      return base.readText(path);
    },
  };
};

/** Seed `count` valid frames directly (the on-disk format is unchanged). */
const seedRecords = (identity: StateStoreIdentity, count: number): void => {
  const lines: string[] = [];
  for (let sequence = 1; sequence <= count; sequence += 1) {
    const payload = { probe: `record-${sequence}` };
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

/** Rewrite one frame in place without recomputing its checksum (same length). */
const tamperChecksumAt = (identity: StateStoreIdentity, position: number): void => {
  const lines = readFileSync(ledgerPath(identity), "utf8").slice(0, -1).split("\n");
  const record = JSON.parse(lines[position - 1] as string) as {
    payload: { probe?: string };
  };
  if (typeof record.payload.probe !== "string") throw new Error("fixture payload is not a string");
  record.payload.probe = `${record.payload.probe.slice(0, -1)}x`;
  lines[position - 1] = JSON.stringify(record);
  writeFileSync(ledgerPath(identity), `${lines.join("\n")}\n`);
};

describe("PROOF-10 the open-time flag verifies at construction", () => {
  test("a healthy ledger constructs without reading a record when the flag is absent and with the full verify when present", () => {
    const root = makeTempRoot("open-verify-healthy");
    try {
      const identity = makeIdentity(root);
      seedRecords(identity, 5);

      // Flag absent: construction reads no record; the first explicit read does.
      const eager: ReadCounter = { ledger: 0 };
      const lazy = createSingleStateStore(identity, {
        driver: "jsonl",
        edge: countingEdge(identity, eager),
      });
      expect(eager.ledger).toBe(0);
      const read = lazy.read({ requiredKeys: ["key-1", "key-5"] });
      expect(read.ok).toBe(true);
      if (read.ok) {
        expect(read.value.values["key-1"]).toEqual({ probe: "record-1" });
        expect(read.value.values["key-5"]).toEqual({ probe: "record-5" });
      }
      expect(eager.ledger).toBe(1);

      // Flag present: the full verification runs at construction, once.
      const verified: ReadCounter = { ledger: 0 };
      const eagerStore = createSingleStateStore(identity, {
        driver: "jsonl",
        edge: countingEdge(identity, verified),
        verifyOnOpen: true,
      });
      expect(verified.ledger).toBe(1);
      const again = eagerStore.read({ requiredKeys: ["key-1"] });
      expect(again.ok).toBe(true);
      if (again.ok) expect(again.value.values["key-1"]).toEqual({ probe: "record-1" });
    } finally {
      removeRoot(root);
    }
  });

  test("a tampered mid-file checksum refuses at construction and is not re-read by the first operation", () => {
    const root = makeTempRoot("open-verify-tampered");
    try {
      const identity = makeIdentity(root);
      seedRecords(identity, 5);
      tamperChecksumAt(identity, 3);
      const before = readFileSync(ledgerPath(identity));

      const counter: ReadCounter = { ledger: 0 };
      const store = createSingleStateStore(identity, {
        driver: "jsonl",
        edge: countingEdge(identity, counter),
        verifyOnOpen: true,
      });
      // The full verify ran at construction, and captured the tear.
      expect(counter.ledger).toBe(1);

      const integrity = store.checkIntegrity();
      expect(integrity.ok).toBe(false);
      if (!integrity.ok) {
        expect(integrity.error.code).toBe("state.store.torn");
        expect(integrity.error.location.record).toBe(3);
      }
      // The captured failure short-circuits: the first operation re-reads nothing.
      expect(counter.ledger).toBe(1);

      const read = store.read({ requiredKeys: [] });
      expect(read.ok).toBe(false);
      if (!read.ok) expect(read.error.code).toBe("state.store.torn");
      expect(counter.ledger).toBe(1);

      expect(readFileSync(ledgerPath(identity)).equals(before)).toBe(true);
    } finally {
      removeRoot(root);
    }
  });

  test("a truncated tail refuses at construction", () => {
    const root = makeTempRoot("open-verify-truncated");
    try {
      const identity = makeIdentity(root);
      seedRecords(identity, 5);
      const bytes = readFileSync(ledgerPath(identity));
      writeFileSync(ledgerPath(identity), bytes.subarray(0, bytes.length - 8), { mode: 0o600 });
      const before = readFileSync(ledgerPath(identity));

      const counter: ReadCounter = { ledger: 0 };
      const store = createSingleStateStore(identity, {
        driver: "jsonl",
        edge: countingEdge(identity, counter),
        verifyOnOpen: true,
      });
      expect(counter.ledger).toBe(1);

      const integrity = store.checkIntegrity();
      expect(integrity.ok).toBe(false);
      if (!integrity.ok) {
        expect(integrity.error.code).toBe("state.store.torn");
        const position = integrity.error.location.record;
        expect(typeof position).toBe("number");
        expect(position ?? 0).toBeGreaterThanOrEqual(5);
      }
      expect(readFileSync(ledgerPath(identity)).equals(before)).toBe(true);
    } finally {
      removeRoot(root);
    }
  });

  test("the flag's control: without it the same tear is read on the first operation", () => {
    const root = makeTempRoot("open-verify-control");
    try {
      const identity = makeIdentity(root);
      seedRecords(identity, 5);
      tamperChecksumAt(identity, 3);

      const counter: ReadCounter = { ledger: 0 };
      const store = createSingleStateStore(identity, {
        driver: "jsonl",
        edge: countingEdge(identity, counter),
      });
      expect(counter.ledger).toBe(0);

      const integrity = store.checkIntegrity();
      expect(integrity.ok).toBe(false);
      if (!integrity.ok) expect(integrity.error.code).toBe("state.store.torn");
      expect(counter.ledger).toBe(1);
    } finally {
      removeRoot(root);
    }
  });
});
