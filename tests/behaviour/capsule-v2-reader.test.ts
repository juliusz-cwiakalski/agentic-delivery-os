/** TC-CAPS-004 — the new kinds parse and fold, and a not-yet-produced kind is verified-empty. */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseCapsuleEvents } from "../../packages/core/src/domain/capsule";
import { readCapsuleFoldInputs } from "../../packages/core/src/domain/capsule-fold";

const ROOT = process.cwd();

describe("TC-CAPS-004 the v2 read", () => {
  test("a v2 fixture with both kinds parses and folds", () => {
    const text = readFileSync(join(ROOT, "tests/fixtures/capsule/v2/both-kinds.jsonl"), "utf8");
    const read = parseCapsuleEvents(text);
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.events.map((event) => event.kind)).toEqual([
      "capsule.opened",
      "change.classified",
      "contract.written",
    ]);
    const fold = readCapsuleFoldInputs(read.events);
    expect(fold.inputs.find((entry) => entry.input === "change.classified")?.count).toBe(1);
    expect(fold.inputs.find((entry) => entry.input === "contract.written")?.count).toBe(1);
  });

  test("a capsule without the new kinds folds to empty, never damage", () => {
    const read = parseCapsuleEvents(
      readFileSync(join(ROOT, "tests/fixtures/capsule/v1-corpus/legacy-events.jsonl"), "utf8"),
    );
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    const fold = readCapsuleFoldInputs(read.events);
    expect(fold.absentKinds).toContain("change.classified");
    expect(fold.absentKinds).toContain("contract.written");
    expect(fold.absentKinds).toContain("step.done");
    expect(fold.presentKinds).toContain("capsule.opened");
  });
});
