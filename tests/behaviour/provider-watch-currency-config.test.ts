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
import type {
  CredentialPort,
  ProviderConfiguration,
  ProviderWatchMappingPort,
  ProviderWatchTarget,
  QuotaTransport,
} from "../../packages/core/src/contracts/index";
import { createProviderWatchStatus } from "../../packages/core/src/provider/index";
import { createProviderWatchMappings } from "../../packages/adapters/src/provider-quota/index";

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
    expect(currencyPaths(PRODUCTION_CATALOG)).toEqual(["provider.profiles.watch.<name>.currency"]);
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

const multiCurrency = readFileSync(
  join(ROOT, "tests/fixtures/provider/watch/deepseek/live-multi-currency.json"),
  "utf8",
);

const credentials: ProviderConfiguration["credentials"] = {
  ds: { sourceKey: { style: "literal", name: "DS_KEY" } },
};

const recordingMappings = () => {
  const inputs: Parameters<ProviderWatchMappingPort["normalize"]>[0][] = [];
  const real = createProviderWatchMappings();
  const port: ProviderWatchMappingPort = {
    normalize: (input) => {
      inputs.push(input);
      return real.normalize(input);
    },
  };
  return { port, inputs };
};

const countingSeams = (bodyText: string) => {
  const credentialReferences: string[] = [];
  const endpoints: string[] = [];
  const credentialPort: CredentialPort = {
    resolve: (reference) => {
      credentialReferences.push(reference.referenceName);
      return { ok: true, material: { value: "CANARY-WATCH-SECRET" } };
    },
  };
  const transport: QuotaTransport = {
    send: async (request) => {
      endpoints.push(request.endpoint);
      return { status: 200, bodyText };
    },
  };
  return { credentialPort, transport, credentialReferences, endpoints };
};

describe("TC-WCURR-003 the declared currency is threaded to the mapping port", () => {
  test("the port receives the declared code and no key for a target that declares none", async () => {
    const { port, inputs } = recordingMappings();
    const { credentialPort, transport } = countingSeams(multiCurrency);
    const targets: Readonly<Record<string, ProviderWatchTarget>> = {
      eur: {
        mapping: "deepseek-balance",
        endpoint: "https://deepseek.example/eur",
        credentialRef: "ds",
        floor: 2,
        currency: "EUR",
      },
      summed: {
        mapping: "deepseek-balance",
        endpoint: "https://deepseek.example/sum",
        credentialRef: "ds",
        floor: 2,
      },
    };
    const result = await createProviderWatchStatus({
      clock: { nowMs: () => 1_700_000_000_000 },
      credentialPort,
      transport,
      mappings: port,
    }).status({ targets, credentials });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const eur = inputs.find((input) => input.mapping === "deepseek-balance" && input.currency);
    expect(eur?.currency).toBe("EUR");
    const summed = inputs.filter((input) => input.currency === undefined);
    expect(summed).toHaveLength(1);
    expect("currency" in (summed[0] ?? {})).toBe(false);
    expect(result.providers.find((view) => view.name === "eur")?.source).toContain("EUR");
    expect(result.providers.find((view) => view.name === "eur")?.source).toContain("3.00");
    expect(result.providers.find((view) => view.name === "summed")?.source).toContain("15.50");
  });

  test("the real mapping forwards the value and omitting it keeps the sum basis", () => {
    const mappings = createProviderWatchMappings();
    const declared = mappings.normalize({
      mapping: "deepseek-balance",
      bodyText: multiCurrency,
      status: 200,
      nowMs: 1_700_000_000_000,
      floor: 2,
      currency: "EUR",
    });
    expect(declared.status).toBe("clear");
    if (declared.status === "clear") {
      expect(declared.snapshot.sourceSummary).toContain("3.00 EUR");
      expect(declared.snapshot.balance).toBe(3);
      expect(declared.snapshot.basis).toBe("EUR");
      expect(declared.snapshot.floor).toBe(2);
    }
    const summed = createProviderWatchMappings().normalize({
      mapping: "deepseek-balance",
      bodyText: multiCurrency,
      status: 200,
      nowMs: 1_700_000_000_000,
      floor: 2,
    });
    expect(summed.status).toBe("clear");
    if (summed.status === "clear") {
      expect(summed.snapshot.sourceSummary).toContain("15.50");
      expect(summed.snapshot.sourceSummary).toContain("sum of 2 currencies");
      expect(summed.snapshot.balance).toBe(15.5);
      expect(summed.snapshot.basis).toBe("sum of 2 currencies");
      expect(summed.snapshot.floor).toBe(2);
    }
  });

  test("threading the basis adds no credential or transport read", async () => {
    const withCurrency = countingSeams(multiCurrency);
    const withoutCurrency = countingSeams(multiCurrency);
    const base: ProviderWatchTarget = {
      mapping: "deepseek-balance",
      endpoint: "https://deepseek.example/balance",
      credentialRef: "ds",
      floor: 2,
    };
    await createProviderWatchStatus({
      clock: { nowMs: () => 1_700_000_000_000 },
      credentialPort: withCurrency.credentialPort,
      transport: withCurrency.transport,
      mappings: createProviderWatchMappings(),
    }).status({ targets: { p: { ...base, currency: "EUR" } }, credentials });
    await createProviderWatchStatus({
      clock: { nowMs: () => 1_700_000_000_000 },
      credentialPort: withoutCurrency.credentialPort,
      transport: withoutCurrency.transport,
      mappings: createProviderWatchMappings(),
    }).status({ targets: { p: base }, credentials });
    expect(withCurrency.credentialReferences).toHaveLength(1);
    expect(withCurrency.endpoints).toHaveLength(1);
    expect(withoutCurrency.credentialReferences).toHaveLength(1);
    expect(withoutCurrency.endpoints).toHaveLength(1);
  });
});
