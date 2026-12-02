/** TC-CAPS-002 — the ten-kind declaration, its name mappings and the two-producer kind (AC-F10-2). */
import { describe, expect, test } from "bun:test";
import {
  CAPSULE_CHANGE_CLASSIFIED_PRODUCERS,
  CAPSULE_FOLD_INPUT_NAMES,
  CAPSULE_FOLD_INPUTS,
  CAPSULE_FOLD_NAME_MAPPINGS,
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

  test("the two delivered names map on the read side only", () => {
    expect(CAPSULE_FOLD_NAME_MAPPINGS).toEqual({
      "gate.outcome": "gate-run",
      "review.verdict": "round-decision",
    });
    expect(foldInputOfKind("gate.outcome")).toBe("gate-run");
    expect(foldInputOfKind("review.verdict")).toBe("round-decision");
    expect(foldInputOfKind("commit.landed")).toBe("commit.landed");
    expect(foldKindOf("gate-run")).toBe("gate.outcome");
  });

  test("change.classified has exactly two declared producers and one kind", () => {
    expect([...CAPSULE_CHANGE_CLASSIFIED_PRODUCERS]).toHaveLength(2);
    const declared = CAPSULE_FOLD_INPUTS.find((entry) => entry.input === "change.classified");
    expect(declared?.kind).toBe("change.classified");
    expect(declared?.producers).toEqual([...CAPSULE_CHANGE_CLASSIFIED_PRODUCERS]);
  });

  test("the two T3-only inputs are declared and verified-empty", () => {
    for (const input of ["step.done", "review.finding"]) {
      const declared = CAPSULE_FOLD_INPUTS.find((entry) => entry.input === input);
      expect(declared?.t3Only).toBe(true);
    }
    const read = readCapsuleFoldInputs([]);
    expect(read.inputs.find((entry) => entry.input === "step.done")?.verifiedEmpty).toBe(true);
    expect(read.inputs.find((entry) => entry.input === "review.finding")?.verifiedEmpty).toBe(true);
    expect(read.inputs.find((entry) => entry.input === "cost.record")?.store).toBe(
      "measurement-log",
    );
  });
});
