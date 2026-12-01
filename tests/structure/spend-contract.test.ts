/** TC-SPEND-014 — the additive identities are declared once and the delivered one is unchanged. */
import { describe, expect, test } from "bun:test";
import {
  SPEND_CHANGE_BREAKDOWNS,
  SPEND_CHANGE_FIGURES,
  SPEND_CHANGE_FLAGS,
  SPEND_CHANGE_SCHEMA_ID,
  SPEND_DATA_SCHEMA_ID,
  SPEND_JOIN_DIMENSIONS,
  SPEND_JOIN_SCHEMA_ID,
} from "../../packages/core/src/contracts/index";

describe("TC-SPEND-014 the contract identities", () => {
  test("the delivered identity is byte-unchanged and the additive ones are declared", () => {
    expect(SPEND_DATA_SCHEMA_ID).toBe("delivery.spend.v1");
    expect(SPEND_JOIN_SCHEMA_ID).toBe("delivery.spend.join.v1");
    expect(SPEND_CHANGE_SCHEMA_ID).toBe("delivery.spend.change.v1");
    expect([...SPEND_CHANGE_FIGURES]).toEqual([
      "MET-TOKENS-PHASE",
      "MET-TOKENS-GATE",
      "MET-CATCHES-GATE",
      "MET-ROUNDS-GATE",
    ]);
    expect([...SPEND_CHANGE_BREAKDOWNS]).toEqual(["role", "phase", "gate"]);
    expect([...SPEND_JOIN_DIMENSIONS]).toEqual(["phase", "gate"]);
    expect([...SPEND_CHANGE_FLAGS]).toEqual(["--ref", "--phase", "--by"]);
  });
});
