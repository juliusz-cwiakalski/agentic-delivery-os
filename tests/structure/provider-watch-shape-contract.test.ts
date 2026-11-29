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

describe("AC-F9-1 the canonical live-shape fixtures pin the exact documented keys and types", () => {
  const canonical = (relative: string): Record<string, unknown> =>
    JSON.parse(
      readFileSync(join(ROOT, "tests/fixtures/provider/watch", relative), "utf8"),
    ) as Record<string, unknown>;

  const entriesOf = (value: unknown): readonly Record<string, unknown>[] => {
    if (!Array.isArray(value)) throw new Error("expected an array");
    return value.map((entry) => {
      if (typeof entry !== "object" || entry === null || Array.isArray(entry)) {
        throw new Error("expected an object entry");
      }
      return entry as Record<string, unknown>;
    });
  };

  test("the DeepSeek canonical fixture carries exactly the documented keys and types", () => {
    const body = canonical("deepseek/live-clear.json");
    expect(Object.keys(body).sort()).toEqual(["balance_infos", "is_available"]);
    expect(typeof body.is_available).toBe("boolean");
    const entries = entriesOf(body.balance_infos);
    expect(entries.length).toBeGreaterThan(0);
    for (const entry of entries) {
      expect(Object.keys(entry).sort()).toEqual([
        "currency",
        "granted_balance",
        "topped_up_balance",
        "total_balance",
      ]);
      for (const name of ["currency", "granted_balance", "topped_up_balance", "total_balance"]) {
        expect(typeof entry[name], name).toBe("string");
      }
    }
  });

  test("the coding-plan canonical fixture carries exactly the documented keys and types", () => {
    const body = canonical("coding-plan/live-clear.json");
    expect(Object.keys(body).sort()).toEqual(["code", "data", "msg", "success"]);
    expect(typeof body.code).toBe("number");
    expect(typeof body.success).toBe("boolean");
    expect(typeof body.msg).toBe("string");
    if (typeof body.data !== "object" || body.data === null || Array.isArray(body.data)) {
      throw new Error("expected an object data");
    }
    const data = body.data as Record<string, unknown>;
    expect(Object.keys(data).sort()).toEqual(["limits"]);
    const limits = entriesOf(data.limits);
    expect(limits.length).toBeGreaterThan(0);
    for (const entry of limits) {
      expect(Object.keys(entry).sort()).toEqual([
        "nextResetTime",
        "number",
        "percentage",
        "type",
        "unit",
      ]);
      expect(typeof entry.type).toBe("string");
      expect(typeof entry.unit).toBe("string");
      expect(typeof entry.number).toBe("number");
      expect(typeof entry.percentage).toBe("number");
      expect(typeof entry.nextResetTime).toBe("number");
    }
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
