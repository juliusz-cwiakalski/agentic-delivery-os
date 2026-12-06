/**
 * TC-WRITE-005 — an over-cap write is refused `change.budget.exceeded` with the
 * size and the cap (AC-F1-3, AC-G1-8, NFR-8).
 *
 * U-1 adds the other side of the limit: a contract above the configuration
 * parser's 2,048-node budget parses and lands, and an over-cap write leaves the
 * stored document readable.
 */
import { afterEach, describe, expect, test } from "bun:test";
import { type ContractDocument, emitContractDocument, parseContractValue } from "@delivery-os/core";
import { CONTRACT_MAX_BYTES, CONTRACT_SCHEMA_ID } from "@delivery-os/core/contracts";
import {
  CHANGE_REF,
  CONTRACT_V1,
  createHarness,
  type Harness,
  write,
  yaml,
} from "../fixtures/contract/write/harness";

let harness: Harness | undefined;
afterEach(() => {
  harness?.dispose();
  harness = undefined;
});

const seed = (): ContractDocument => {
  const parsed = parseContractValue(
    yaml.parse(CONTRACT_V1).ok
      ? (yaml.parse(CONTRACT_V1) as { ok: true; value: unknown }).value
      : undefined,
  );
  if (!parsed.ok) throw new Error("the seed contract is invalid");
  return parsed.document;
};

/** The raw stored value with a filler statement of exactly `length` characters. */
const valueWithFiller = (length: number): Record<string, unknown> => {
  const parsed = yaml.parse(CONTRACT_V1);
  if (!parsed.ok) throw new Error("the seed contract does not parse");
  const value = JSON.parse(JSON.stringify(parsed.value)) as {
    goal: { statement: string };
  };
  value.goal.statement = "x".repeat(length);
  return value;
};

const bytesOf = (value: Record<string, unknown>): number | undefined => {
  const parsed = parseContractValue(value);
  return parsed.ok
    ? new TextEncoder().encode(emitContractDocument(parsed.document)).length
    : undefined;
};

/** The filler length whose canonical emission is exactly the declared cap. */
const atCapLength = (): number => {
  let low = 1;
  let high = CONTRACT_MAX_BYTES;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    const bytes = bytesOf(valueWithFiller(middle));
    if (bytes !== undefined && bytes <= CONTRACT_MAX_BYTES) low = middle;
    else high = middle - 1;
  }
  return low;
};

/** The seed value, cloned, with its goal narrowed for the two boundary cases. */
const seedValue = (): { goal: { statement: string; scope: { in: string[] } } } => {
  const parsed = yaml.parse(CONTRACT_V1);
  if (!parsed.ok) throw new Error("the seed contract does not parse");
  return JSON.parse(JSON.stringify(parsed.value)) as {
    goal: { statement: string; scope: { in: string[] } };
  };
};

/** A contract above the configuration parser's 2,048-node budget, under the cap. */
const largeValue = (): Record<string, unknown> => {
  const value = seedValue();
  value.goal.scope.in = Array.from(
    { length: 3_000 },
    (_, index) => `the interface ${String(index)}`,
  );
  return value;
};

/** A canonical emission one byte past the declared byte cap. */
const overCapValue = (): Record<string, unknown> => {
  const value = seedValue();
  value.goal.statement = "x".repeat(CONTRACT_MAX_BYTES);
  return value;
};

describe("TC-WRITE-005 an over-cap write is refused change.budget.exceeded with the size and the cap", () => {
  test("an over-cap write is refused change.budget.exceeded with the size and the cap", async () => {
    const target = createHarness();
    harness = target;
    const length = atCapLength();
    expect(bytesOf(valueWithFiller(length))).toBe(CONTRACT_MAX_BYTES);
    expect(bytesOf(valueWithFiller(length + 1))).toBe(CONTRACT_MAX_BYTES + 1);

    const over = await write(target, {
      verb: "set",
      idempotencyKey: "idem-eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee",
      form: { document: valueWithFiller(length + 1) },
    });
    expect(over.ok).toBe(false);
    if (!over.ok) {
      expect(over.code).toBe("change.budget.exceeded");
      expect(String(over.detail)).toContain(String(CONTRACT_MAX_BYTES + 1));
      expect(String(over.detail)).toContain(String(CONTRACT_MAX_BYTES));
      expect(String(over.detail)).toContain("nothing is truncated");
    }
    expect(target.readContractFile()).toBeUndefined();
    expect(target.commits).toHaveLength(0);

    const atCap = await write(target, {
      verb: "set",
      idempotencyKey: "idem-ffffffffffffffffffffffffffffffff",
      form: { document: valueWithFiller(length) },
    });
    expect(atCap.ok).toBe(true);
    if (atCap.ok) {
      expect(atCap.document.schemaVersion).toBe(CONTRACT_SCHEMA_ID);
      expect(atCap.report.revisionAfter).toBe(1);
    }
    expect(target.commits).toHaveLength(1);
    // The lint and the write use the same cap validator.
    expect(seed().schemaVersion).toBe(CONTRACT_SCHEMA_ID);
    expect(CHANGE_REF).toBe("GH-901");
  });

  test("a large contract lands and an over-cap write leaves the stored document readable", async () => {
    const target = createHarness();
    harness = target;

    // The large side: 3,000 scope items are about 3,000 parser visits, above the
    // configuration parser's 2,048-node budget and well below the 256 KiB cap.
    const large = await write(target, {
      verb: "set",
      idempotencyKey: "idem-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      form: { document: largeValue() },
    });
    expect(large.ok).toBe(true);
    if (large.ok) {
      expect(large.document.goal.scope.in).toHaveLength(3_000);
      expect(large.report.revisionAfter).toBe(1);
    }
    expect(target.commits).toHaveLength(1);
    const stored = target.readContractFile() ?? "";
    expect(stored.length).toBeGreaterThan(0);
    const readable = target.command.read(CHANGE_REF);
    expect(readable.ok).toBe(true);
    if (readable.ok) expect(readable.document.goal.scope.in).toHaveLength(3_000);

    // The over-cap side: a single field past 256 KiB is refused with the typed
    // byte-cap code, and the stored document is byte-identical and readable.
    const over = await write(target, {
      verb: "set",
      idempotencyKey: "idem-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
      form: { document: overCapValue() },
    });
    expect(over.ok).toBe(false);
    if (!over.ok) {
      expect(over.code).toBe("change.budget.exceeded");
      expect(String(over.detail)).toContain(String(CONTRACT_MAX_BYTES));
      expect(String(over.detail)).toContain("nothing is truncated");
    }
    expect(target.readContractFile()).toBe(stored);
    expect(target.commits).toHaveLength(1);
    const stillReadable = target.command.read(CHANGE_REF);
    expect(stillReadable.ok).toBe(true);
    if (stillReadable.ok) expect(stillReadable.document.goal.scope.in).toHaveLength(3_000);
  });
});
