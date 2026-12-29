/**
 * GH-419 TC-WSHAPE-001..009/020/021 (DeepSeek arms) — the live balance shape:
 * `is_available` plus `balance_infos[]` decimal strings, the declared-currency
 * exact match and the sum fallback, the account-unavailable refusal, decimal
 * comparison versus two-digit display, and bounded met-field evidence.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ProviderWatchNormalization } from "../../packages/core/src/contracts/index";
import {
  DEEPSEEK_DOCUMENTED_FIELDS,
  normalizeDeepseekBalance,
} from "../../packages/adapters/src/provider-quota/index";

const ROOT = process.cwd();

const fixture = (relative: string): string =>
  readFileSync(join(ROOT, "tests/fixtures/provider/watch", relative), "utf8");

const normalize = (
  fileOrBody: string,
  options: { readonly floor?: number; readonly currency?: string; readonly inline?: boolean } = {},
): ProviderWatchNormalization =>
  normalizeDeepseekBalance({
    status: 200,
    bodyText: options.inline === true ? fileOrBody : fixture(fileOrBody),
    floor: options.floor ?? 5,
    ...(options.currency === undefined ? {} : { currency: options.currency }),
  });

const clearSnapshot = (result: ProviderWatchNormalization) => {
  if (result.status !== "clear") throw new Error(`expected clear, got ${result.status}`);
  return result.snapshot;
};

const failure = (result: ProviderWatchNormalization) => {
  if (result.status !== "failed") throw new Error(`expected failed, got ${result.status}`);
  return result;
};

const body = (value: unknown): string => JSON.stringify(value);

const oneEntry = (overrides: Readonly<Record<string, unknown>> = {}) => ({
  is_available: true,
  balance_infos: [{ currency: "USD", total_balance: "12.50", ...overrides }],
});

describe("TC-WSHAPE-001 the DeepSeek live clear shape", () => {
  test("the live envelope resolves clear with amount, basis, and floor", () => {
    const snapshot = clearSnapshot(normalize("deepseek/live-clear.json", { currency: "USD" }));
    expect(snapshot.mapping).toBe("deepseek-balance");
    expect(Object.keys(snapshot)).toEqual([
      "mapping",
      "limits",
      "sourceSummary",
      "balance",
      "basis",
      "floor",
    ]);
    expect(snapshot.limits).toEqual([]);
    expect(snapshot.sourceSummary).toContain("12.50");
    expect(snapshot.sourceSummary).toContain("USD");
    expect(snapshot.sourceSummary).toContain("5.00");
    expect(snapshot.balance).toBe(12.5);
    expect(snapshot.basis).toBe("USD");
    expect(snapshot.floor).toBe(5);
  });

  test("the snapshot carries normalized values only, never the vendor body", () => {
    const serialized = JSON.stringify(
      clearSnapshot(normalize("deepseek/live-clear.json", { currency: "USD" })),
    );
    for (const vendorToken of [
      "is_available",
      "balance_infos",
      "granted_balance",
      "topped_up_balance",
      '"12.50"',
    ]) {
      expect(serialized, vendorToken).not.toContain(vendorToken);
    }
  });

  test("at the floor is clear and below the floor is the delivered refusal", () => {
    expect(normalize("deepseek/live-at-floor.json").status).toBe("clear");
    const below = failure(normalize("deepseek/live-below-floor.json"));
    expect(below.errorCode).toBe("provider.quota.exceeded");
    expect(below.announcementCode).toBe("provider.quota.reset_missing");
    expect(below.failureClass).toBe("below-floor:top-up");
    expect("snapshot" in below).toBe(false);
  });
});

describe("TC-WSHAPE-002 a declared currency selects the matching entry", () => {
  test("EUR fails below the floor while USD clears, and neither is the sum", () => {
    const eur = failure(normalize("deepseek/live-multi-currency.json", { currency: "EUR" }));
    expect(eur.failureClass).toBe("below-floor:top-up");
    expect(JSON.stringify(eur)).not.toContain("15.50");
    const usd = clearSnapshot(normalize("deepseek/live-multi-currency.json", { currency: "USD" }));
    expect(usd.sourceSummary).toContain("12.50");
    expect(usd.sourceSummary).toContain("USD");
    expect(usd.sourceSummary).not.toContain("15.50");
  });

  test("the match is case-sensitive", () => {
    const absent = failure(normalize("deepseek/live-multi-currency.json", { currency: "usd" }));
    expect(absent.announcementCode).toBe("provider.quota.malformed");
    expect(absent.failureClass).toMatch(/currency[_-]absent/u);
  });
});

describe("TC-WSHAPE-003 an absent declared currency fails loudly, never a sum", () => {
  test("the failure names the declared code and the codes that were met", () => {
    const absent = failure(normalize("deepseek/live-currency-absent.json", { currency: "JPY" }));
    expect(absent.announcementCode).toBe("provider.quota.malformed");
    expect(absent.failureClass).toMatch(/currency[_-]absent/u);
    expect(absent.failureClass).toContain("JPY");
    expect(absent.failureClass).toContain("USD");
    expect(absent.failureClass).toContain("EUR");
    expect(JSON.stringify(absent)).not.toContain("15.50");
  });

  test("an empty or differently cased declaration takes the same absent class", () => {
    for (const currency of ["", "gbp", "Usd"]) {
      const result = failure(normalize("deepseek/live-multi-currency.json", { currency }));
      expect(result.failureClass, currency).toMatch(/currency[_-]absent/u);
      expect(result.status, currency).toBe("failed");
    }
  });
});

describe("TC-WSHAPE-004 a duplicate declared currency fails; the sum fallback stays defined", () => {
  test("two matching entries are malformed and report no amount", () => {
    const duplicate = failure(
      normalize("deepseek/live-duplicate-currency.json", { currency: "USD" }),
    );
    expect(duplicate.announcementCode).toBe("provider.quota.malformed");
    expect(duplicate.failureClass).toMatch(/duplicate[_-]currency/u);
    expect(duplicate.failureClass).toContain("USD");
    const serialized = JSON.stringify(duplicate);
    for (const amount of ["12.50", "1.00", "13.50"]) {
      expect(serialized, amount).not.toContain(amount);
    }
  });

  test("without a declaration the same body sums both entries", () => {
    const summed = clearSnapshot(normalize("deepseek/live-duplicate-currency.json", { floor: 5 }));
    expect(summed.sourceSummary).toContain("13.50");
    expect(summed.sourceSummary).toContain("sum of 2 currencies");
  });
});

describe("TC-WSHAPE-005 no declared currency sums every total_balance", () => {
  test("the sum is disclosed and genuinely compared", () => {
    const summed = clearSnapshot(normalize("deepseek/live-multi-currency.json", { floor: 5 }));
    expect(summed.sourceSummary).toContain("15.50");
    expect(summed.sourceSummary).toContain("sum of 2 currencies");
    expect(normalize("deepseek/live-multi-currency.json", { floor: 20 }).status).toBe("failed");
  });

  test("decimal strings sum exactly without a float artefact", () => {
    const bodyText = body({
      is_available: true,
      balance_infos: [
        { currency: "USD", total_balance: "0.10" },
        { currency: "EUR", total_balance: "0.20" },
      ],
    });
    const summed = clearSnapshot(normalize(bodyText, { inline: true, floor: 0.3 }));
    expect(summed.sourceSummary).toContain("0.30");
    expect(summed.sourceSummary).not.toContain("0.30000000000000004");
  });
});

describe("TC-WSHAPE-006 comparison uses the parsed value, display rounds to two digits", () => {
  test("2.004 clears a floor of 2 and displays 2.00", () => {
    const snapshot = clearSnapshot(normalize("deepseek/live-rounding-boundary.json", { floor: 2 }));
    expect(snapshot.sourceSummary).toContain("2.00");
    expect(snapshot.sourceSummary).not.toContain("2.004");
  });

  test("1.999 refuses a floor of 2 even though it would display as 2.00", () => {
    expect(normalize("deepseek/live-rounds-up-below-floor.json", { floor: 2 }).status).toBe(
      "failed",
    );
  });

  test("the boundary follows the parsed decimal, not the display rounding", () => {
    const bodyText = (total: string) => body(oneEntry({ total_balance: total }));
    expect(normalize(bodyText("1.994"), { inline: true, floor: 1.995 }).status).toBe("failed");
    expect(normalize(bodyText("1.996"), { inline: true, floor: 1.995 }).status).toBe("clear");
  });
});

describe("TC-WSHAPE-007 invalid balances and currencies are malformed with evidence", () => {
  const inlineVariants: readonly [string, unknown][] = [
    ["non-numeric", oneEntry({ total_balance: "abc" })],
    ["comma decimal", oneEntry({ total_balance: "12,50" })],
    ["negative", oneEntry({ total_balance: "-1.00" })],
    ["absent total", oneEntry({ total_balance: undefined })],
    ["numeric total", oneEntry({ total_balance: 12.5 })],
    ["null total", oneEntry({ total_balance: null })],
    ["absent currency", oneEntry({ currency: undefined })],
    ["numeric currency", oneEntry({ currency: 840 })],
    ["null currency", oneEntry({ currency: null })],
  ];

  for (const [label, value] of inlineVariants) {
    test(`${label} is malformed, never clear`, () => {
      const result = failure(normalize(body(value), { inline: true }));
      expect(result.errorCode).toBe("provider.outage");
      expect(result.announcementCode).toBe("provider.quota.malformed");
      expect(JSON.stringify(result)).not.toContain("12.50");
    });
  }

  test("a mistyped but present field is still a met field", () => {
    const numeric = failure(normalize("malformed/deepseek-partial-shape.json"));
    expect(numeric.observedFields).toEqual([
      "balance_infos",
      "balance_infos[].currency",
      "balance_infos[].total_balance",
      "is_available",
    ]);
  });

  test("a missing currency is absent from the met-field list", () => {
    const missing = failure(normalize(body(oneEntry({ currency: undefined })), { inline: true }));
    expect(missing.observedFields).toContain("balance_infos");
    expect(missing.observedFields).toContain("balance_infos[].total_balance");
    expect(missing.observedFields).not.toContain("balance_infos[].currency");
  });
});

describe("TC-WSHAPE-008 granted and topped-up balances are tolerated, never gating", () => {
  test("an entry with only currency and total_balance clears unchanged", () => {
    const snapshot = clearSnapshot(
      normalize("deepseek/live-missing-optional-balances.json", { currency: "USD" }),
    );
    expect(snapshot.sourceSummary).toContain("12.50");
  });

  test("a wrongly typed optional balance neither fails nor changes the verdict", () => {
    const result = normalizeDeepseekBalance({
      status: 200,
      bodyText: body({
        is_available: true,
        balance_infos: [{ currency: "USD", total_balance: "12.50", granted_balance: 5 }],
      }),
      floor: 5,
      currency: "USD",
    });
    expect(result.status).toBe("clear");
  });

  test("both documented optional paths stay pinned in the allowlist", () => {
    expect(DEEPSEEK_DOCUMENTED_FIELDS).toContain("balance_infos[].granted_balance");
    expect(DEEPSEEK_DOCUMENTED_FIELDS).toContain("balance_infos[].topped_up_balance");
  });
});

describe("TC-WSHAPE-009 an empty balance list with is_available true is malformed", () => {
  test("the empty list is a shape failure, not the unknown shape", () => {
    const empty = failure(
      normalize(body({ is_available: true, balance_infos: [] }), {
        inline: true,
      }),
    );
    expect(empty.announcementCode).toBe("provider.quota.malformed");
    expect(empty.failureClass).not.toBe("unknown_shape");
    expect(empty.observedFields).toEqual(["balance_infos", "is_available"]);
  });

  test("a null or non-array list behaves the same way with its own met fields", () => {
    for (const balanceInfos of [null, {}]) {
      const result = failure(
        normalize(body({ is_available: true, balance_infos: balanceInfos }), { inline: true }),
      );
      expect(result.observedFields).toEqual(["balance_infos", "is_available"]);
    }
  });
});

describe("TC-WSHAPE-021 is_available absent or non-boolean is the unknown shape", () => {
  const variants: readonly [string, unknown][] = [
    ["absent", {}],
    ["string true", { is_available: "true" }],
    ["numeric one", { is_available: 1 }],
    ["null", { is_available: null }],
  ];

  for (const [label, value] of variants) {
    test(`${label} is malformed and never the refusal`, () => {
      const result = failure(
        normalize(
          body({
            ...value,
            balance_infos: [{ currency: "USD", total_balance: "12.50" }],
          }),
          { inline: true },
        ),
      );
      expect(result.announcementCode).toBe("provider.quota.malformed");
      expect(result.failureClass).toBe("unknown_shape");
      expect(result.errorCode).not.toBe("provider.quota.exceeded");
      expect(result.failureClass).not.toMatch(/account[_-]unavailable/u);
    });
  }

  test("the met list names is_available only when it is present but mistyped", () => {
    const absent = failure(
      normalize(body({ balance_infos: [{ currency: "USD", total_balance: "12.50" }] }), {
        inline: true,
      }),
    );
    expect(absent.observedFields ?? []).not.toContain("is_available");
    const mistyped = failure(
      normalize(
        body({
          is_available: "true",
          balance_infos: [{ currency: "USD", total_balance: "12.50" }],
        }),
        { inline: true },
      ),
    );
    expect(mistyped.observedFields ?? []).toContain("is_available");
  });
});

describe("TC-WSHAPE-020 the maximum documented DeepSeek shape stays bounded", () => {
  test("all six documented paths are met, sorted and within the caps", () => {
    const result = failure(normalize("malformed/deepseek-partial-shape.json"));
    const fields = result.observedFields ?? [];
    expect(fields.length).toBeLessThanOrEqual(6);
    expect(fields).toEqual([...fields].sort());
    expect(
      fields.every((name) => (DEEPSEEK_DOCUMENTED_FIELDS as readonly string[]).includes(name)),
    ).toBe(true);
    expect(JSON.stringify(fields).length).toBeLessThanOrEqual(256);
  });
});

describe("GH-420 TC-WSHAPE-022 floor evidence on clear and below-floor results", () => {
  test("a clear balance carries exact balance, basis and declared floor alongside the summary", () => {
    const usd = clearSnapshot(normalize("deepseek/live-clear.json", { floor: 5, currency: "USD" }));
    expect(usd.balance).toBe(12.5);
    expect(usd.basis).toBe("USD");
    expect(usd.floor).toBe(5);
    expect(usd.sourceSummary).toBe("balance 12.50 USD vs floor 5.00");

    const summed = clearSnapshot(
      normalize("deepseek/live-multi-currency.json", { floor: 5 }),
    );
    expect(summed.balance).toBe(15.5);
    expect(summed.basis).toBe("sum of 2 currencies");
    expect(summed.floor).toBe(5);
    expect(summed.sourceSummary).toContain("balance 15.50 (sum of 2 currencies) vs floor 5.00");
  });

  test("below the floor keeps the refusal identity and names balance, basis and floor", () => {
    const below = failure(normalize("deepseek/live-below-floor.json", { floor: 5 }));
    expect(below.errorCode).toBe("provider.quota.exceeded");
    expect(below.announcementCode).toBe("provider.quota.reset_missing");
    expect(below.failureClass).toBe("below-floor:top-up");
    expect(below.balance).toBeLessThan(5);
    expect(below.floor).toBe(5);
    expect(typeof below.basis).toBe("string");
    expect(below.sourceSummary).toContain("5.00");
    expect(below.sourceSummary).toContain(String(below.balance));
    expect("snapshot" in below).toBe(false);

    const eur = failure(
      normalize("deepseek/live-multi-currency.json", { floor: 5, currency: "EUR" }),
    );
    expect(eur.failureClass).toBe("below-floor:top-up");
    expect(eur.balance).toBe(3);
    expect(eur.basis).toBe("EUR");
    expect(eur.floor).toBe(5);
    expect(eur.sourceSummary).toBe("balance 3.00 EUR vs floor 5.00");
    expect(JSON.stringify(eur)).not.toContain("15.50");
  });

  test("is_available false stays the account-unavailable top-up refusal without floor fields", () => {
    const unavailable = failure(normalize("deepseek/live-unavailable.json", { floor: 5 }));
    expect(unavailable.errorCode).toBe("provider.quota.exceeded");
    expect(unavailable.announcementCode).toBe("provider.quota.reset_missing");
    expect(unavailable.failureClass).toBe("account-unavailable:top-up");
    expect(unavailable.sourceSummary).toBeUndefined();
    expect(unavailable.balance).toBeUndefined();
    expect(unavailable.basis).toBeUndefined();
    expect(unavailable.floor).toBeUndefined();
  });
});
