/**
 * TC-ID-001 / TC-ID-003 — a creation carries no durable identifier and the tool
 * allocates it in the same atomic result; a failed validation returns no mapping;
 * an idempotent retry returns the same allocation and a stale identifier lists
 * what exists.
 */
import { describe, expect, test } from "bun:test";
import { allocateIdentifiers } from "../../packages/core/src/domain/contract-identifiers";
import { GRAMMAR } from "../fixtures/contract/migrate/grammar";

describe("TC-ID-001 a creation carries no durable identifier and a failed write returns no mapping", () => {
  test("the tool allocates in the same atomic result and returns one mapping", () => {
    const result = allocateIdentifiers({
      grammar: GRAMMAR,
      existing: [],
      creations: [{ prefix: "AC", alias: "first" }, { prefix: "VFACT" }, { prefix: "RFIND" }],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.mapping.allocations.map((allocation) => allocation.id)).toEqual([
      "AC-01",
      "VFACT-01",
      "RFIND-01",
    ]);
    expect(result.mapping.aliases).toEqual({ first: "AC-01" });
  });

  test("a request that fails validation returns no mapping at all", () => {
    const result = allocateIdentifiers({
      grammar: GRAMMAR,
      existing: [],
      creations: [{ prefix: "AC", scope: "repo-local" }],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures[0]?.code).toBe("change.schema.invalid");
    expect(result.failures[0]?.field).toBe("creations[0].scope");
  });

  test("an unregistered prefix is refused by field", () => {
    const result = allocateIdentifiers({
      grammar: GRAMMAR,
      existing: [],
      creations: [{ prefix: "XYZ" }],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures[0]?.field).toBe("creations[0].prefix");
  });

  test("an update names an existing identifier and is never renumbered", () => {
    const result = allocateIdentifiers({
      grammar: GRAMMAR,
      existing: ["AC-01", "AC-02"],
      creations: [],
      updates: ["AC-01"],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.mapping.allocations).toEqual([]);
  });
});

describe("TC-ID-003 an idempotent retry returns the same allocation and a stale id lists what exists", () => {
  test("the same idempotency key returns the same allocation", () => {
    const first = allocateIdentifiers({
      grammar: GRAMMAR,
      existing: ["AC-01"],
      creations: [{ prefix: "AC" }],
      idempotencyKey: "idem-aaaaaaaaaaaaaaaa",
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const previous = new Map([[first.mapping.idempotencyKey, first.mapping]]);
    const retry = allocateIdentifiers({
      grammar: GRAMMAR,
      existing: ["AC-01"],
      creations: [{ prefix: "AC" }],
      idempotencyKey: "idem-aaaaaaaaaaaaaaaa",
      previous,
    });
    expect(retry.ok).toBe(true);
    if (!retry.ok) return;
    expect(retry.mapping).toEqual(first.mapping);
    expect(retry.mapping.allocations[0]?.id).toBe("AC-02");
  });

  test("a stale identifier fails with the identifiers that exist", () => {
    const result = allocateIdentifiers({
      grammar: GRAMMAR,
      existing: ["AC-01", "AC-02"],
      creations: [],
      updates: ["AC-09"],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    const failure = result.failures[0];
    expect(failure?.code).toBe("change.ref.unresolved");
    expect(failure?.detail).toContain("AC-01, AC-02");
  });
});
