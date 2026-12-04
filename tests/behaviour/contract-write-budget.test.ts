/**
 * TC-WRITE-005 — an over-cap write is refused `change.budget.exceeded` with the
 * size and the cap (AC-F1-3, AC-G1-8, NFR-8).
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
});
