/**
 * TC-ID-004 — every change-local number has two digits; a step is `PH-01-S02`
 * with parent and group as fields; `VFACT-` and `RFIND-` are allocated against
 * the register.
 */
import { describe, expect, test } from "bun:test";
import {
  allocateIdentifiers,
  formatStepIdentifier,
  parseStepIdentifier,
} from "../../packages/core/src/domain/contract-identifiers";
import { GRAMMAR } from "../fixtures/contract/migrate/grammar";

describe("TC-ID-004 two digits, scoped steps and the two tool-only spaces", () => {
  test("every allocated number is two digits", () => {
    const result = allocateIdentifiers({
      grammar: GRAMMAR,
      existing: [],
      creations: [{ prefix: "AC" }, { prefix: "VFACT" }, { prefix: "RFIND" }],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    for (const allocation of result.mapping.allocations) {
      expect(/^[A-Z]+-[0-9]{2}$/u.test(allocation.id), allocation.id).toBe(true);
    }
  });

  test("a step is PH-01-S02 with parent and group as fields", () => {
    const id = formatStepIdentifier("PH-01", 2, 2);
    expect(id).toBe("PH-01-S02");
    expect(parseStepIdentifier(id)).toEqual({ parent: "PH-01", group: 2 });
    expect(parseStepIdentifier("PH-01")).toBeUndefined();
  });

  test("the allocator mints a step under an existing or newly allocated parent", () => {
    const result = allocateIdentifiers({
      grammar: GRAMMAR,
      existing: [],
      creations: [{ prefix: "PH" }],
      steps: [{ parent: "PH-01", group: 2 }],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const step = result.mapping.allocations.find(
      (allocation) => allocation.prefix === "PH" && allocation.group === 2,
    );
    expect(step).toMatchObject({ id: "PH-01-S02", parent: "PH-01", group: 2 });
  });

  test("a step under a parent that does not exist is refused", () => {
    const result = allocateIdentifiers({
      grammar: GRAMMAR,
      existing: [],
      creations: [],
      steps: [{ parent: "PH-09", group: 1 }],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures[0]?.code).toBe("change.ref.unresolved");
  });
});
