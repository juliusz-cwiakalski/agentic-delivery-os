/**
 * TC-ID-002 — a temporary alias maps to identifiers inside one atomic write and
 * never survives it; no alias syntax appears in a stored file.
 */
import { describe, expect, test } from "bun:test";
import { allocateIdentifiers } from "../../packages/core/src/domain/contract-identifiers";
import { GRAMMAR } from "../fixtures/contract/migrate/grammar";

describe("TC-ID-002 a temporary alias maps inside one write and never survives it", () => {
  test("two creations that reference each other share one mapping", () => {
    const result = allocateIdentifiers({
      grammar: GRAMMAR,
      existing: [],
      creations: [
        { prefix: "AC", alias: "criterion" },
        { prefix: "VFACT", alias: "fact" },
      ],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.mapping.aliases).toEqual({ criterion: "AC-01", fact: "VFACT-01" });
    // No stored identifier carries the alias syntax.
    for (const allocation of result.mapping.allocations) {
      expect(allocation.id.startsWith("@")).toBe(false);
      expect(allocation.id).not.toContain(":");
    }
  });

  test("a failed write returns no mapping, so no alias is published", () => {
    const result = allocateIdentifiers({
      grammar: GRAMMAR,
      existing: [],
      creations: [
        { prefix: "AC", alias: "criterion" },
        { prefix: "NOT_A_PREFIX", alias: "bad" },
      ],
    });
    expect(result.ok).toBe(false);
  });

  test("a temporary alias declared twice in one write is refused", () => {
    const result = allocateIdentifiers({
      grammar: GRAMMAR,
      existing: [],
      creations: [
        { prefix: "AC", alias: "same" },
        { prefix: "VFACT", alias: "same" },
      ],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures[0]?.field).toBe("creations[1].alias");
  });
});
