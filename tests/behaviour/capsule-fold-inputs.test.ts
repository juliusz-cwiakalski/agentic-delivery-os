/** TC-CAPS-002 — the ten-kind declaration, its name mappings and the two-producer kind (AC-F10-2). */
import { describe, expect, test } from "bun:test";
import {
  CAPSULE_CHANGE_CLASSIFIED_PRODUCERS,
  CAPSULE_FOLD_INPUT_NAMES,
  CAPSULE_FOLD_INPUTS,
  CAPSULE_FOLD_NAME_MAPPINGS,
  type CapsuleEvent,
} from "../../packages/core/src/contracts/index";
import {
  foldInputOfKind,
  foldKindOf,
  readCapsuleFoldInputs,
} from "../../packages/core/src/domain/capsule-fold";

describe("TC-CAPS-002 the fold input set", () => {
  test("ten inputs are declared once, in order, with nine capsule inputs and the cost record", () => {
    expect([...CAPSULE_FOLD_INPUT_NAMES]).toHaveLength(10);
    expect(new Set(CAPSULE_FOLD_INPUT_NAMES).size).toBe(10);
    const capsule = CAPSULE_FOLD_INPUTS.filter((entry) => entry.store === "capsule");
    const log = CAPSULE_FOLD_INPUTS.filter((entry) => entry.store === "measurement-log");
    expect(capsule).toHaveLength(9);
    expect(log.map((entry) => entry.input)).toEqual(["cost.record"]);
    expect(log[0]?.producers).toEqual(["closeout"]);
  });

  test("the delivered names map on the read side only", () => {
    expect(CAPSULE_FOLD_NAME_MAPPINGS).toEqual({
      "gate.outcome": "gate-run",
      "gate.run": "gate-run",
      "review.verdict": "round-decision",
    });
    expect(foldInputOfKind("gate.outcome")).toBe("gate-run");
    expect(foldInputOfKind("gate.run")).toBe("gate-run");
    expect(foldInputOfKind("review.verdict")).toBe("round-decision");
    expect(foldInputOfKind("commit.landed")).toBe("commit.landed");
    expect(foldKindOf("gate-run")).toBe("gate.outcome");
  });

  test("both gate.outcome and gate.run count toward the gate-run fold input", () => {
    const fold = readCapsuleFoldInputs([
      { kind: "gate.outcome" } as unknown as CapsuleEvent,
      { kind: "gate.run" } as unknown as CapsuleEvent,
    ]);
    expect(fold.inputs.find((entry) => entry.input === "gate-run")).toMatchObject({
      present: true,
      count: 2,
      verifiedEmpty: false,
    });
  });

  test("change.classified has exactly two declared producers and one kind", () => {
    expect([...CAPSULE_CHANGE_CLASSIFIED_PRODUCERS]).toHaveLength(2);
    const declared = CAPSULE_FOLD_INPUTS.find((entry) => entry.input === "change.classified");
    expect(declared?.kind).toBe("change.classified");
    expect(declared?.producers).toEqual([...CAPSULE_CHANGE_CLASSIFIED_PRODUCERS]);
  });

  test("the two v3 inputs are delivered producers, not T3-only", () => {
    for (const input of ["step.done", "review.finding"]) {
      const declared = CAPSULE_FOLD_INPUTS.find((entry) => entry.input === input);
      expect(declared, input).toBeDefined();
      expect(declared?.t3Only, input).toBeUndefined();
      expect((declared?.producers ?? []).length, input).toBeGreaterThan(0);
    }
    // Delivered means a matching event counts: the fold no longer zeroes them.
    const present = readCapsuleFoldInputs([
      { kind: "step.done" } as unknown as CapsuleEvent,
      { kind: "review.finding" } as unknown as CapsuleEvent,
    ]);
    expect(present.inputs.find((entry) => entry.input === "step.done")).toMatchObject({
      present: true,
      count: 1,
      verifiedEmpty: false,
      t3Only: false,
    });
    expect(present.inputs.find((entry) => entry.input === "review.finding")).toMatchObject({
      present: true,
      count: 1,
      verifiedEmpty: false,
      t3Only: false,
    });
    const empty = readCapsuleFoldInputs([]);
    expect(empty.inputs.find((entry) => entry.input === "step.done")?.verifiedEmpty).toBe(true);
    expect(empty.inputs.find((entry) => entry.input === "review.finding")?.verifiedEmpty).toBe(
      true,
    );
    expect(empty.inputs.find((entry) => entry.input === "cost.record")?.store).toBe(
      "measurement-log",
    );
  });
});
