/**
 * GH-419 TC-WCURR-001/002 — the additive watch-target `currency` key: the
 * 3-letter uppercase grammar is refused by name with no partial target, an
 * absent key leaves every existing configuration exactly as it was, and no
 * other `currency`-shaped key joins the catalog.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import type { CatalogField } from "../../packages/core/src/config/catalog";
import { PRODUCTION_CATALOG } from "../../packages/core/src/config/catalog";
import {
  parseAndValidateProfileConfiguration,
  parseProviderConfiguration,
} from "../../packages/core/src/provider/validate";

const ROOT = process.cwd();

type WatchOverrides = Readonly<Record<string, unknown>>;

const configurationValues = (watch: WatchOverrides = {}) => ({
  provider: {
    credentials: {
      deepseek: { sourceKey: { style: "literal", name: "DEEPSEEK_API_KEY" } },
    },
    entries: {
      deepseek: { class: "pay-per-token" },
    },
    profiles: {
      tiers: { regular: {} },
      profiles: {
        "deepseek-only": {
          tier: "regular",
          providers: ["deepseek"],
          seats: {
            pm: { model: "deepseek-reasoner", pacingClass: "judgment", capability: "text-only" },
          },
        },
      },
      preferenceChain: { base: "deepseek-only" },
      watch: {
        deepseek: {
          mapping: "deepseek-balance",
          endpoint: "https://deepseek.test/balance",
          credentialRef: "deepseek",
          floor: 5,
          ...watch,
        },
      },
    },
  },
});

const validate = (watch: WatchOverrides = {}) => {
  const values = configurationValues(watch);
  const provider = parseProviderConfiguration(values);
  if (!provider.ok) throw new Error(`provider branch did not parse: ${provider.error.detail}`);
  return parseAndValidateProfileConfiguration(values, provider.config);
};

/** Every catalog path whose final segment is `currency`, records included. */
const currencyPaths = (catalog: typeof PRODUCTION_CATALOG): string[] => {
  const paths: string[] = [];
  const walk = (field: CatalogField, path: string): void => {
    if (path.endsWith(".currency")) paths.push(path);
    if (field.type === "object") {
      for (const [name, child] of Object.entries(field.fields)) walk(child, `${path}.${name}`);
    }
    if (field.type === "record") walk(field.value, `${path}.<name>`);
    if (field.type === "array") walk(field.items, `${path}[]`);
  };
  const provider = catalog.provider;
  if (provider.type === "object") walk(provider, "provider");
  return paths.sort();
};

describe("TC-WCURR-001 the currency grammar is refused by name with no partial target", () => {
  test("every value outside three uppercase letters is refused naming the key", () => {
    for (const invalid of ["usd", "US", "USDD", "US$", "", 42, null]) {
      const result = validate({ currency: invalid });
      expect(result.ok, String(invalid)).toBe(false);
      if (result.ok) continue;
      expect(result.error.code, String(invalid)).toBe("provider.profile.invalid");
      expect(result.error.detail, String(invalid)).toContain("watch.deepseek.currency");
      expect(result.error.field, String(invalid)).toBe("watch.deepseek.currency");
      expect("config" in result, String(invalid)).toBe(false);
    }
  });

  test("a valid code is accepted and preserved verbatim", () => {
    const result = validate({ currency: "USD" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.config.watch?.deepseek?.currency).toBe("USD");
  });

  test("the exact-key allowlist grew by exactly one key", () => {
    const result = validate({ currencies: "USD" });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.detail).toContain("watch.deepseek.currencies is not declared");
  });

  test("the catalog declares currency on the watch target and nowhere else", () => {
    expect(currencyPaths(PRODUCTION_CATALOG)).toEqual([
      "provider.profiles.watch.<name>.currency",
    ]);
  });
});

describe("TC-WCURR-002 a target without currency validates and loads unchanged", () => {
  test("the parsed target carries no currency key at all", () => {
    const result = validate();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const target = result.config.watch?.deepseek;
    if (target === undefined) throw new Error("deepseek watch target missing");
    expect("currency" in target).toBe(false);
  });

  test("the committed repository configuration validates with no currency key", () => {
    const values = parse(readFileSync(join(ROOT, ".jaiship/config.yaml"), "utf8"));
    const provider = parseProviderConfiguration(values);
    expect(provider.ok).toBe(true);
    if (!provider.ok) return;
    const result = parseAndValidateProfileConfiguration(values, provider.config);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    for (const target of Object.values(result.config.watch ?? {})) {
      expect("currency" in target).toBe(false);
    }
  });
});
