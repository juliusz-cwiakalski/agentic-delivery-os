/**
 * GH-419 TC-WSHAPE-015..020 — unknown, partial, renamed, extra, non-object, and
 * over-bound shapes fail loudly with bounded documented-field evidence, never
 * clear. The DeepSeek arms land here; the coding-plan arms join in phase 3.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createProviderWatchMappings } from "../../packages/adapters/src/provider-quota/index";
import type {
  CredentialPort,
  ProviderConfiguration,
  ProviderWatchMappingKind,
  ProviderWatchTarget,
  QuotaTransport,
} from "../../packages/core/src/contracts/index";
import { createProviderWatchStatus } from "../../packages/core/src/provider/index";

const ROOT = process.cwd();
const NOW = 1_700_000_000_000;

const fixture = (relative: string): string =>
  readFileSync(join(ROOT, "tests/fixtures/provider/watch", relative), "utf8");

const body = (value: unknown): string => JSON.stringify(value);

const normalize = (
  bodyText: string,
  mapping: ProviderWatchMappingKind = "deepseek-balance",
) =>
  createProviderWatchMappings().normalize({
    mapping,
    bodyText,
    status: 200,
    nowMs: NOW,
    floor: 5,
  });

const failure = (bodyText: string, mapping: ProviderWatchMappingKind = "deepseek-balance") => {
  const result = normalize(bodyText, mapping);
  if (result.status !== "failed") throw new Error(`expected failed, got ${result.status}`);
  return result;
};

const target: ProviderWatchTarget = {
  mapping: "deepseek-balance",
  endpoint: "https://deepseek.example/balance",
  credentialRef: "ds",
  floor: 5,
};

const credentials: ProviderConfiguration["credentials"] = {
  ds: { sourceKey: { style: "literal", name: "DS_KEY" } },
};

const readerOver = (bodyText: string) => {
  const credentialPort: CredentialPort = {
    resolve: () => ({ ok: true, material: { value: "CANARY-WATCH-SECRET" } }),
  };
  const transport: QuotaTransport = { send: async () => ({ status: 200, bodyText }) };
  return createProviderWatchStatus({
    clock: { nowMs: () => NOW },
    credentialPort,
    transport,
    mappings: createProviderWatchMappings(),
  });
};

describe("TC-WSHAPE-015 a response with none of the documented fields", () => {
  test("the empty object is malformed, unknown-shape, with an empty met list", () => {
    const empty = failure(fixture("malformed/deepseek-unknown-shape.json"));
    expect(empty.announcementCode).toBe("provider.quota.malformed");
    expect(empty.errorCode).toBe("provider.outage");
    expect(empty.failureClass).toBe("unknown_shape");
    expect(empty.observedFields).toEqual([]);
    expect("snapshot" in empty).toBe(false);
  });

  test("the reader reports provider-outage and never clear", async () => {
    const result = await readerOver(fixture("malformed/deepseek-unknown-shape.json")).status({
      targets: { deepseek: target },
      credentials,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.providers[0]?.condition).toBe("provider-outage");
    expect(result.providers[0]?.source).toContain("unknown_shape");
    expect(result.providers[0]?.condition).not.toBe("clear");
  });

  test("a plausible vendor error envelope is also the unknown shape", () => {
    const error = failure(body({ error: "invalid_token", message: "unauthorized" }));
    expect(error.failureClass).toBe("unknown_shape");
    expect(error.observedFields).toEqual([]);
    expect(error.errorCode).not.toBe("provider.auth.rejected");
  });
});

describe("TC-WSHAPE-016 a partial shape lists exactly the documented paths present", () => {
  test("the met list is sorted, de-duplicated, and value-free", () => {
    const partial = failure(fixture("malformed/deepseek-partial-shape.json"));
    expect(partial.observedFields).toEqual([
      "balance_infos",
      "balance_infos[].currency",
      "balance_infos[].total_balance",
      "is_available",
    ]);
    expect(partial.observedFields).toEqual([...(partial.observedFields ?? [])].sort());
    expect(JSON.stringify(partial)).not.toContain("12.5");
  });

  test("a non-allowlisted lookalike never enters the list", () => {
    const lookalike = failure(
      body({
        isAvailable: true,
        limitsTotal: 2,
        balance_infos: [{ currency: "USD", total_balance: 12.5 }],
      }),
    );
    expect(lookalike.observedFields ?? []).not.toContain("isAvailable");
    expect(lookalike.observedFields ?? []).not.toContain("limitsTotal");
  });

  test("a canary value never enters the met list", () => {
    const canary = failure(
      body({
        is_available: "CANARY-WATCH-451-SECRET",
        balance_infos: [{ currency: "USD", total_balance: "CANARY-WATCH-451-SECRET" }],
      }),
    );
    expect(JSON.stringify(canary.observedFields)).not.toContain("CANARY");
  });
});

describe("TC-WSHAPE-017 extra undocumented fields are ignored", () => {
  test("the snapshot is byte-identical to the documented fixture", () => {
    const documented = normalize(fixture("deepseek/live-clear.json"));
    const extra = normalize(fixture("deepseek/live-extra-fields.json"));
    expect(documented.status).toBe("clear");
    expect(extra.status).toBe("clear");
    if (documented.status !== "clear" || extra.status !== "clear") return;
    expect(JSON.stringify(extra.snapshot)).toBe(JSON.stringify(documented.snapshot));
    const serialized = JSON.stringify(extra.snapshot);
    for (const key of ["updated_at", "credit_limit"]) {
      expect(serialized, key).not.toContain(key);
    }
  });
});

describe("TC-WSHAPE-018 a renamed documented field is the unknown shape", () => {
  test("the rename is visible as exactly one surviving met field", () => {
    const renamed = failure(fixture("malformed/deepseek-renamed-field.json"));
    expect(renamed.failureClass).toBe("unknown_shape");
    expect(renamed.observedFields).toEqual(["is_available"]);
    expect("snapshot" in renamed).toBe(false);
  });
});

describe("TC-WSHAPE-019 non-JSON and non-object bodies carry no observedFields member", () => {
  test("the committed non-JSON and non-object fixtures", () => {
    for (const relative of ["malformed/non-json.txt", "malformed/non-object.json"]) {
      const result = failure(fixture(relative));
      expect(result.announcementCode, relative).toBe("provider.quota.malformed");
      expect("observedFields" in result, relative).toBe(false);
    }
  });

  test("null, a number, and a string behave the same way", () => {
    for (const value of [null, 42, "ok"]) {
      const result = failure(body(value));
      expect("observedFields" in result, String(value)).toBe(false);
    }
  });

  test("the view for such a failure carries no observedFields member", async () => {
    const result = await readerOver(fixture("malformed/non-object.json")).status({
      targets: { deepseek: target },
      credentials,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect("observedFields" in (result.providers[0] ?? {})).toBe(false);
  });
});

describe("TC-WSHAPE-020 the maximum documented shape stays bounded", () => {
  test("the maximum DeepSeek shape is sorted, allowlisted, and within the caps", () => {
    const maximum = failure(fixture("malformed/deepseek-partial-shape.json"));
    const fields = maximum.observedFields ?? [];
    expect(fields.length).toBe(4);
    expect(fields).toEqual([...fields].sort());
    expect(fields.every((name) => name.length <= 64)).toBe(true);
    expect(JSON.stringify(fields).length).toBeLessThanOrEqual(256);
  });

  test("padding with long undocumented keys leaves the evidence unchanged", () => {
    const padded = body({
      is_available: true,
      balance_infos: [{ currency: "USD", total_balance: 12.5 }],
      ["x".repeat(100)]: "ignored",
      balanceDetails: [{ currency: "USD", total_balance: "12.50" }],
    });
    const maximum = failure(fixture("malformed/deepseek-partial-shape.json"));
    expect(failure(padded).observedFields).toEqual(maximum.observedFields);
  });
});

describe("TC-WHERM-004 normalization is deterministic and order-independent", () => {
  test("fifty runs are byte-identical for clear and unknown-shape results", () => {
    const clear = fixture("deepseek/live-clear.json");
    const unknown = fixture("malformed/deepseek-partial-shape.json");
    const clearRun = JSON.stringify(normalize(clear));
    const unknownRun = JSON.stringify(normalize(unknown));
    for (let index = 0; index < 50; index += 1) {
      expect(JSON.stringify(normalize(clear))).toBe(clearRun);
      expect(JSON.stringify(normalize(unknown))).toBe(unknownRun);
    }
  });

  test("the documented fields produce the same list in any key order", () => {
    const forward = body({
      is_available: true,
      balance_infos: [{ currency: "USD", total_balance: 12.5 }],
    });
    const reverse = body({
      balance_infos: [{ total_balance: 12.5, currency: "USD" }],
      is_available: true,
    });
    expect(failure(reverse).observedFields).toEqual(failure(forward).observedFields);
  });
});

describe("TC-WSHAPE-015/016/018 coding-plan unknown, partial, and renamed shapes", () => {
  const codingPlan = "coding-plan-windows" as const;

  test("an empty object is the unknown shape with an empty met list", () => {
    const empty = failure(fixture("malformed/coding-plan-unknown-shape.json"), codingPlan);
    expect(empty.failureClass).toBe("unknown_shape");
    expect(empty.announcementCode).toBe("provider.quota.malformed");
    expect(empty.observedFields).toEqual([]);
  });

  test("the partial envelope lists the intermediate data path", () => {
    const partial = failure(fixture("malformed/coding-plan-partial.json"), codingPlan);
    expect(partial.observedFields).toEqual(["code", "data", "success"]);
  });

  test("the renamed limits parent leaves the surviving envelope fields", () => {
    const renamed = failure(fixture("malformed/coding-plan-renamed-field.json"), codingPlan);
    expect(renamed.failureClass).toBe("unknown_shape");
    expect(renamed.observedFields).toEqual(["code", "data", "msg", "success"]);
    expect(renamed.observedFields ?? []).not.toContain("data.limits");
  });

  test("non-JSON and non-object bodies carry no observedFields for the coding plan", () => {
    for (const relative of ["malformed/non-json.txt", "malformed/non-object.json"]) {
      const result = failure(fixture(relative), codingPlan);
      expect("observedFields" in result, relative).toBe(false);
    }
  });

  test("the reader reports provider-outage for the coding-plan unknown shape", async () => {
    const codingTarget: ProviderWatchTarget = {
      mapping: "coding-plan-windows",
      endpoint: "https://coding-plan.example/quota",
      credentialRef: "cp",
      thresholdPercent: 100,
    };
    const credentialPort: CredentialPort = {
      resolve: () => ({ ok: true, material: { value: "CANARY-WATCH-SECRET" } }),
    };
    const transport: QuotaTransport = {
      send: async () => ({
        status: 200,
        bodyText: fixture("malformed/coding-plan-unknown-shape.json"),
      }),
    };
    const result = await createProviderWatchStatus({
      clock: { nowMs: () => NOW },
      credentialPort,
      transport,
      mappings: createProviderWatchMappings(),
    }).status({
      targets: { cp: codingTarget },
      credentials: { cp: { sourceKey: { style: "literal", name: "CP_KEY" } } },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.providers[0]?.condition).toBe("provider-outage");
    expect(result.providers[0]?.source).toContain("unknown_shape");
  });
});

describe("TC-WSHAPE-020 the maximum coding-plan shape stays bounded", () => {
  test("a fully documented but mistyped envelope lists all ten paths", () => {
    const mistyped = failure(
      body({
        code: "200",
        msg: "ok",
        success: true,
        data: {
          limits: [
            {
              type: "TOKENS_LIMIT",
              unit: "tokens",
              number: 1000,
              percentage: "12",
              nextResetTime: 1700000600000,
            },
          ],
        },
      }),
      "coding-plan-windows",
    );
    expect(mistyped.observedFields).toEqual([
      "code",
      "data",
      "data.limits",
      "data.limits[].nextResetTime",
      "data.limits[].number",
      "data.limits[].percentage",
      "data.limits[].type",
      "data.limits[].unit",
      "msg",
      "success",
    ]);
    expect(JSON.stringify(mistyped.observedFields).length).toBeLessThanOrEqual(256);
  });

  test("an allowlist-shaped but mis-nested key does not enter the list", () => {
    const misNested = failure(
      body({
        code: 200,
        success: true,
        data: { nextResetTime: 1700000600000 },
      }),
      "coding-plan-windows",
    );
    expect(misNested.observedFields ?? []).not.toContain("nextResetTime");
    expect(misNested.observedFields ?? []).not.toContain("data.limits[].nextResetTime");
  });
});
