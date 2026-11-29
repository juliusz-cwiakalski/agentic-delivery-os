/**
 * GH-419 TC-WSHAPE-020 (planted bound) and TC-WSTRUCT-003 — the two documented
 * field allowlists are the Appendix A names in one declared home, the one pure
 * bounding helper enforces the NFR-5 defensive maxima, and an inventory pin
 * moves only for the new source module (never for a fixture).
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  boundObservedFields,
  CODING_PLAN_DOCUMENTED_FIELDS,
  DEEPSEEK_DOCUMENTED_FIELDS,
} from "../../packages/adapters/src/provider-quota/index";

const ROOT = process.cwd();
const INVENTORY = JSON.parse(
  readFileSync(join(ROOT, "tests/structure/inventory.json"), "utf8"),
) as Record<string, string[]>;

describe("the documented-field allowlists are the Appendix A names", () => {
  test("DeepSeek declares exactly the six documented paths", () => {
    expect([...DEEPSEEK_DOCUMENTED_FIELDS]).toEqual([
      "is_available",
      "balance_infos",
      "balance_infos[].currency",
      "balance_infos[].total_balance",
      "balance_infos[].granted_balance",
      "balance_infos[].topped_up_balance",
    ]);
  });

  test("the coding plan declares exactly the ten documented paths", () => {
    expect([...CODING_PLAN_DOCUMENTED_FIELDS]).toEqual([
      "code",
      "msg",
      "success",
      "data",
      "data.limits",
      "data.limits[].type",
      "data.limits[].unit",
      "data.limits[].number",
      "data.limits[].percentage",
      "data.limits[].nextResetTime",
    ]);
  });
});

describe("TC-WSHAPE-020 the bounding helper enforces the defensive maxima", () => {
  test("an object-element path counts once regardless of element count", () => {
    const fields = boundObservedFields(
      { balance_infos: [{ currency: "USD" }, { currency: "EUR" }] },
      DEEPSEEK_DOCUMENTED_FIELDS,
    );
    expect(fields.filter((name) => name === "balance_infos[].currency")).toHaveLength(1);
  });

  test("the intermediate data path counts when the object is present", () => {
    expect(boundObservedFields({ data: {} }, CODING_PLAN_DOCUMENTED_FIELDS)).toEqual(["data"]);
    expect(boundObservedFields({ data: {} }, DEEPSEEK_DOCUMENTED_FIELDS)).toEqual([]);
  });

  test("a non-object body yields an empty list", () => {
    for (const value of [null, 42, "ok", ["is_available", true]]) {
      expect(boundObservedFields(value, DEEPSEEK_DOCUMENTED_FIELDS)).toEqual([]);
    }
  });

  test("a planted over-bound allowlist is capped and still sorted", () => {
    const planted = Array.from(
      { length: 20 },
      (_value, index) => `field_${String(index).padStart(2, "0")}`,
    );
    planted.push("x".repeat(100));
    const result = boundObservedFields(
      Object.fromEntries(planted.map((name) => [name, true])),
      planted,
    );
    expect(result.length).toBeLessThanOrEqual(16);
    expect(result.every((name) => name.length <= 64)).toBe(true);
    expect(JSON.stringify(result).length).toBeLessThanOrEqual(256);
    expect(result).toEqual([...result].sort());
    expect(result).not.toContain("x".repeat(100));
  });

  test("the helper returns names only, never a value", () => {
    const result = boundObservedFields(
      { is_available: "CANARY-WATCH-451-SECRET", balance_infos: "CANARY-WATCH-451-SECRET" },
      DEEPSEEK_DOCUMENTED_FIELDS,
    );
    expect(JSON.stringify(result)).not.toContain("CANARY");
    expect(result).toEqual(["balance_infos", "is_available"]);
  });

  test("exactly sixteen legal names are returned whole", () => {
    const planted = Array.from(
      { length: 16 },
      (_value, index) => `f${String(index).padStart(2, "0")}`,
    );
    const result = boundObservedFields(
      Object.fromEntries(planted.map((name) => [name, true])),
      planted,
    );
    expect(result).toEqual([...planted].sort());
  });

  test("the production maximum shapes are the non-vacuous floor", () => {
    const deepseek = boundObservedFields(
      {
        is_available: true,
        balance_infos: [
          {
            currency: "USD",
            total_balance: "12.50",
            granted_balance: "0.00",
            topped_up_balance: "12.50",
          },
        ],
      },
      DEEPSEEK_DOCUMENTED_FIELDS,
    );
    expect(deepseek).toEqual([...DEEPSEEK_DOCUMENTED_FIELDS].sort());
    const codingPlan = boundObservedFields(
      {
        code: 200,
        msg: "ok",
        success: true,
        data: {
          limits: [
            {
              type: "TOKENS_LIMIT",
              unit: "tokens",
              number: 1000,
              percentage: 12,
              nextResetTime: 1700000600000,
            },
          ],
        },
      },
      CODING_PLAN_DOCUMENTED_FIELDS,
    );
    expect(codingPlan).toEqual([...CODING_PLAN_DOCUMENTED_FIELDS].sort());
  });
});

describe("TC-WSTRUCT-003 an inventory pin moves only for the new source module", () => {
  test("the adapters inventory registers the new module and no fixture path", () => {
    const adapters = INVENTORY.adapters ?? [];
    expect(adapters).toContain("src/provider-quota/evidence.ts");
    expect(adapters.filter((path) => path.startsWith("src/provider-quota/"))).toHaveLength(5);
    for (const paths of Object.values(INVENTORY)) {
      expect(paths.some((path) => path.includes("fixtures"))).toBe(false);
    }
  });

  test("the contract inventory pins no fixture path either", () => {
    const contractInventory = readFileSync(
      join(ROOT, "tests/fixtures/ports/v1-contract-inventory.json"),
      "utf8",
    );
    expect(contractInventory).not.toContain("tests/fixtures/provider/watch");
    expect(contractInventory).not.toContain("fixtures/provider/profile/golden");
  });
});
