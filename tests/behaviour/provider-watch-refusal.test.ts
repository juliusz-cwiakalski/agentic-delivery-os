/**
 * GH-419 TC-WREFUSE-001/002 — `is_available: false` is the delivered
 * exhaustion-class refusal with a distinct account-unavailable top-up class,
 * evaluated before any balance parsing, and never a transport outage.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createProviderWatchMappings } from "../../packages/adapters/src/provider-quota/index";
import type {
  CredentialPort,
  ProviderConfiguration,
  ProviderWatchTarget,
  QuotaTransport,
} from "../../packages/core/src/contracts/index";
import { createProviderWatchStatus } from "../../packages/core/src/provider/index";

const ROOT = process.cwd();
const NOW = 1_700_000_000_000;

const fixture = (relative: string): string =>
  readFileSync(join(ROOT, "tests/fixtures/provider/watch", relative), "utf8");

const body = (value: unknown): string => JSON.stringify(value);

const normalize = (bodyText: string) =>
  createProviderWatchMappings().normalize({
    mapping: "deepseek-balance",
    bodyText,
    status: 200,
    nowMs: NOW,
    floor: 5,
  });

const failure = (bodyText: string) => {
  const result = normalize(bodyText);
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

describe("TC-WREFUSE-001 is_available false is the account-unavailable refusal", () => {
  test("the identity, announcement, and distinct class are all the exhaustion family", () => {
    const refused = failure(fixture("deepseek/live-unavailable.json"));
    expect(refused.errorCode).toBe("provider.quota.exceeded");
    expect(refused.announcementCode).toBe("provider.quota.reset_missing");
    expect(refused.failureClass).toMatch(/account[_-]unavailable/u);
    expect(refused.failureClass).not.toBe("below-floor:top-up");
    expect(refused.failureClass).not.toBe("unknown_shape");
    expect(refused.errorCode).not.toBe("provider.outage");
  });

  test("the reader projects quota-exhausted, never provider-outage", async () => {
    const result = await readerOver(fixture("deepseek/live-unavailable.json")).status({
      targets: { deepseek: target },
      credentials,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.providers[0]?.condition).toBe("quota-exhausted");
    expect(result.providers[0]?.condition).not.toBe("provider-outage");
  });

  test("the healthy balance beside the flag changed nothing", () => {
    expect(
      normalize(
        body({
          is_available: true,
          balance_infos: [{ currency: "USD", total_balance: "12.50" }],
        }),
      ).status,
    ).toBe("clear");
  });
});

describe("TC-WREFUSE-002 the flag is evaluated before any balance parsing", () => {
  const arms: readonly [string, unknown][] = [
    [
      "healthy balance far above the floor",
      { balance_infos: [{ currency: "USD", total_balance: "999.99" }] },
    ],
    ["empty list", { balance_infos: [] }],
    ["invalid total", { balance_infos: [{ currency: "USD", total_balance: "abc" }] }],
    ["missing list", {}],
  ];

  for (const [label, rest] of arms) {
    test(`${label} still yields the refusal`, () => {
      const refused = failure(body({ is_available: false, ...rest }));
      expect(refused.errorCode, label).toBe("provider.quota.exceeded");
      expect(refused.failureClass, label).toMatch(/account[_-]unavailable/u);
      expect(refused.announcementCode, label).toBe("provider.quota.reset_missing");
    });
  }

  test("only a non-boolean flag is the malformed shape, not the refusal", () => {
    const malformed = failure(
      body({
        is_available: "false",
        balance_infos: [{ currency: "USD", total_balance: "12.50" }],
      }),
    );
    expect(malformed.errorCode).toBe("provider.outage");
    expect(malformed.failureClass).toBe("unknown_shape");
  });
});
