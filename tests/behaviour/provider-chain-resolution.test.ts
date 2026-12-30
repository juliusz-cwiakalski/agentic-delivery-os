/**
 * TC-PROV-003 — shipped provider defaults, optional fields, and provenance.
 *
 * Phase 2 extends this suite with validation, cost ordering, skip precedence,
 * determinism, and the no-fabrication controls.
 */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parse, parseDocument } from "yaml";
import {
  createReviewCommandDefinition,
  type ReviewCommandRuntime,
  type ReviewSeatResolutionOutcome,
  type ReviewSeatResolveInput,
} from "../../packages/cli/src/commands/review";
import { createResolvedProviderProbe } from "../../packages/cli/src/edge";
import type { ConfigValue } from "../../packages/core/src/contracts/config";
import {
  PARK_CAUSES,
  PARK_EVIDENCE_FIELDS,
  PROVIDER_SKIP_REASONS,
} from "../../packages/core/src/contracts/provider";
import { parseContractDocument } from "../../packages/core/src/domain/contract-document";
import { resolveBinding } from "../../packages/core/src/domain/index";
import { classifyLaunchRefusal, resolveConfig } from "../../packages/core/src/index";
import { createProviderFactsProbe, selectProfile } from "../../packages/core/src/provider/index";
import { parkView } from "../../packages/core/src/provider/parks";
import { evaluatePeakWindow, UTC_ZONE_FACTS } from "../../packages/core/src/provider/peak";
import {
  parseAndValidateProviderConfiguration,
  parseProviderConfiguration,
} from "../../packages/core/src/provider/validate";
import {
  available,
  mixedChain,
  profile,
  seat,
} from "../fixtures/provider/profile/selection/fixtures";

const ROOT = process.cwd();
const fixture = (name: string): unknown =>
  parse(readFileSync(join(ROOT, "tests/fixtures/provider/config", name), "utf8"));

const shipped = (): ReturnType<typeof parseProviderConfiguration> => {
  const resolved = resolveConfig();
  if (!resolved.ok) throw new Error(`defaults failed: ${JSON.stringify(resolved.error)}`);
  return parseProviderConfiguration(resolved.value.values);
};

describe("TC-PROV-003 shipped defaults", () => {
  test("the descriptor and credential reference ship exactly once with no chain", () => {
    const parsed = shipped();
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(Object.keys(parsed.config.credentials)).toEqual(["zai"]);
    expect(Object.keys(parsed.config.entries)).toEqual(["zai-coding-plan"]);
    expect(parsed.config.entries["zai-coding-plan"]?.class).toBe("subscription");
    expect(parsed.config.entries["zai-coding-plan"]?.peak).toEqual({
      timezone: "UTC",
      startSecondsOfDay: 21600,
      endSecondsOfDay: 36000,
      bufferSeconds: 7200,
    });
    expect(Object.hasOwn(parsed.config.entries["zai-coding-plan"]?.peak ?? {}, "days")).toBe(false);
    expect(parsed.config.defaultChain).toBeUndefined();
    expect(parsed.config.chains).toEqual({});
  });

  test("TC-WDAY-017 the shipped default stays day-less and parks on all seven civil weekdays", () => {
    const resolved = resolveConfig();
    if (!resolved.ok) throw new Error(`defaults failed: ${JSON.stringify(resolved.error)}`);
    // No defaults-layer origin exists for a `days` path under the shipped
    // provider entries: the shipped entry peak is day-less and the defaults
    // layer never rewrites an absent declaration. GH-529 central
    // `provider.peakDefaults` carry their own day-scoped windows beside it.
    const dayOrigins = Object.keys(resolved.value.origins).filter(
      (path) =>
        path.startsWith("provider.entries.") && (path.endsWith(".days") || path.includes(".days[")),
    );
    expect(dayOrigins).toEqual([]);
    const parsed = shipped();
    if (!parsed.ok) throw new Error("defaults did not parse");
    const peak = parsed.config.entries["zai-coding-plan"]?.peak;
    if (peak === undefined) throw new Error("the shipped peak window is missing");
    for (let offset = 0; offset < 7; offset += 1) {
      const nowMs = Date.UTC(2026, 5, 1 + offset, 7, 0, 0);
      expect([offset, evaluatePeakWindow(peak, nowMs, UTC_ZONE_FACTS).status]).toEqual([
        offset,
        "parked",
      ]);
    }
  });

  test("optional defaults materialize exactly as Appendix B documents", () => {
    const parsed = shipped();
    if (!parsed.ok) throw new Error("defaults did not parse");
    const entry = parsed.config.entries["zai-coding-plan"];
    expect(entry?.enabled).toBe(true);
    expect(entry?.quota).toMatchObject({
      enabled: true,
      timeoutMs: 15000,
      thresholdPercent: 100,
      maxSleepLoops: 24,
      outageParkTtlSeconds: 300,
      credentialParkTtlSeconds: 900,
      capParkTtlSeconds: 300,
    });
    expect(entry?.quota?.endpoint).toBe("https://api.z.ai/api/monitor/usage/quota/limit");
    expect(entry?.quota?.credentialRef).toBe("zai");
    expect(parsed.config.credentials.zai?.sourceKey).toEqual({
      style: "literal",
      name: "ZAI_API_KEY",
    });
  });

  test("an omitted optional peak/quota block stays absent", () => {
    const config = fixture("optional-omitted.yaml") as ConfigValue;
    const parsed = parseAndValidateProviderConfiguration(config);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const entry = parsed.config.entries.minimal;
    expect(entry?.enabled).toBe(true);
    expect(entry === undefined ? "missing" : Object.hasOwn(entry, "peak")).toBe(false);
    expect(entry === undefined ? "missing" : Object.hasOwn(entry, "quota")).toBe(false);
  });

  test("the shipped descriptor appears exactly once; a temp-copy duplicate is detected", () => {
    const path = join(ROOT, "packages/core/src/config/defaults.ts");
    const text = readFileSync(path, "utf8");
    const count = (source: string): number => source.split('"zai-coding-plan"').length - 1;
    expect(count(text)).toBe(1);
    const root = mkdtempSync(join(tmpdir(), "provider-defaults-"));
    try {
      const copy = join(root, "defaults.ts");
      writeFileSync(copy, `${text}\n// "zai-coding-plan"\n`);
      expect(count(readFileSync(copy, "utf8"))).toBe(2);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("config debug provenance names the defaults layer for provider fields", () => {
    const resolved = resolveConfig();
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    for (const path of [
      "provider",
      "provider.entries.zai-coding-plan.class",
      "provider.entries.zai-coding-plan.peak.timezone",
      "provider.credentials.zai.sourceKey.name",
    ]) {
      expect(resolved.value.origins[path]?.layer, path).toBe("defaults");
    }
  });
});

import type {
  CombinedProviderCondition,
  ContractDocument,
  ContractYamlPort,
  CredentialPort,
  ProviderChain,
  ProviderClock,
  ProviderConditionKind,
  ProviderDescriptor,
  ProviderParkRecord,
  ProviderProfileConfiguration,
  ProviderSleep,
  QuotaTransport,
} from "../../packages/core/src/contracts/index";
import { resolveProviderChain } from "../../packages/core/src/provider/chain";
import { createProviderEngine } from "../../packages/core/src/provider/engine";
import {
  selectProviderChain,
  validateProviderConfiguration,
} from "../../packages/core/src/provider/validate";

const fixtureConfig = (name: string) => {
  const parsed = parseProviderConfiguration(
    parse(readFileSync(join(ROOT, "tests/fixtures/provider/config", name), "utf8")),
  );
  if (!parsed.ok) throw new Error(`${name}: ${parsed.error.detail}`);
  return parsed.config;
};

const clear: CombinedProviderCondition = { status: "clear" };
const announcementFor = (kind: ProviderConditionKind) => {
  if (kind === "peak-window") return "provider.peak.parked" as const;
  if (kind === "quota-exhausted") return "provider.quota.parked" as const;
  if (kind === "provider-outage") return "provider.quota.unreachable" as const;
  if (kind === "credential-missing") return "provider.credential.missing" as const;
  return "provider.quota.auth_rejected" as const;
};
const parked = (
  kind: ProviderConditionKind,
  waitSeconds: number,
  nowMs: number,
): CombinedProviderCondition => ({
  status: "parked",
  cause: kind,
  conditions: [kind],
  waitSeconds,
  expiresAtMs: nowMs + waitSeconds * 1000,
  announcementCode: announcementFor(kind),
  evidence: { conditionKinds: [kind], waitSeconds },
});
const descriptor = (
  name: string,
  costClass: ProviderDescriptor["class"] = "subscription",
  enabled = true,
): ProviderDescriptor => ({ name, class: costClass, enabled });
const NOW = Date.UTC(2026, 0, 1, 0, 0, 0);

describe("TC-PROV-002/004/005 provider validation", () => {
  test("cost order, duplicates, unknown references, and empty chains fail closed", () => {
    const paidFirst = validateProviderConfiguration(fixtureConfig("paid-before-subscription.yaml"));
    expect(paidFirst?.code).toBe("provider.chain.invalid");
    expect(paidFirst?.entries).toContain("zai-coding-plan");
    const duplicate = validateProviderConfiguration(fixtureConfig("duplicate-entries.yaml"));
    expect(duplicate?.code).toBe("provider.chain.invalid");
    const unknown = validateProviderConfiguration(fixtureConfig("unknown-reference.yaml"));
    expect(unknown?.code).toBe("provider.chain.invalid");
    const empty = validateProviderConfiguration(fixtureConfig("empty-chain.yaml"));
    expect(empty?.code).toBe("provider.chain.empty");
    expect(validateProviderConfiguration(fixtureConfig("valid-chain.yaml"))).toBeUndefined();
  });

  test("missing chain and missing default chain fail provider.chain.empty", () => {
    const noChain = fixtureConfig("no-chain.yaml");
    const selection = selectProviderChain(noChain);
    expect(selection.ok).toBe(false);
    if (!selection.ok) expect(selection.error.code).toBe("provider.chain.empty");
    const unknownChain = selectProviderChain(fixtureConfig("valid-chain.yaml"), "missing");
    expect(unknownChain.ok).toBe(false);
    if (!unknownChain.ok) expect(unknownChain.error.code).toBe("provider.chain.empty");
  });

  test("peak ranges, timezone, credential references, and endpoints are validated", () => {
    // GH-350: a grammar-valid but runtime-unknown zone (`Mars/Olympus` in the
    // re-purposed fixture) is an EDGE refusal (`provider.peak.zone-unknown`),
    // not a validation refusal; its arm lives in the phase-2 zone suite.
    for (const name of ["peak-end-before-start.yaml", "peak-out-of-range.yaml"]) {
      const parsed = parseAndValidateProviderConfiguration(
        parse(readFileSync(join(ROOT, "tests/fixtures/provider/config", name), "utf8")) as never,
      );
      expect(parsed.ok, name).toBe(false);
      if (!parsed.ok) expect(parsed.error.code, name).toBe("provider.chain.invalid");
    }
    for (const endpoint of ["http://example.test/q", "https://user:pw@example.test/q"]) {
      const parsed = parseProviderConfiguration({
        provider: {
          credentials: { zai: { sourceKey: { style: "literal", name: "KEY" } } },
          entries: {
            bad: { class: "subscription", quota: { endpoint, credentialRef: "zai" } },
          },
          chains: { default: { entries: ["bad"] } },
        },
      });
      if (!parsed.ok) throw new Error("endpoint fixture did not parse");
      expect(validateProviderConfiguration(parsed.config)?.code).toBe("provider.chain.invalid");
    }
    const unknownCredential = parseProviderConfiguration({
      provider: {
        entries: {
          bad: {
            class: "subscription",
            quota: { endpoint: "https://example.test/q", credentialRef: "nope" },
          },
        },
        chains: { default: { entries: ["bad"] } },
      },
    });
    if (!unknownCredential.ok) throw new Error("credential fixture did not parse");
    expect(validateProviderConfiguration(unknownCredential.config)?.code).toBe(
      "provider.chain.invalid",
    );
  });

  test("quota.enabled false skips both relational checks and validates", () => {
    const parsed = parseAndValidateProviderConfiguration(
      parse(
        readFileSync(join(ROOT, "tests/fixtures/provider/config/quota-disabled.yaml"), "utf8"),
      ) as never,
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const entry = parsed.config.entries["disabled-quota"];
    expect(entry?.quota?.enabled).toBe(false);
    expect(entry?.quota?.endpoint).toBe("");
    expect(entry?.quota?.credentialRef).toBe("");
  });
});

describe("TC-PROV-007/008/009/010 chain resolution", () => {
  const resolve = (
    chain: ProviderChain,
    states: Record<
      string,
      { descriptor: ProviderDescriptor; condition: CombinedProviderCondition }
    >,
  ) => resolveProviderChain({ chain, states, nowMs: NOW });

  test("declared order selects the first eligible subscription; paid is shadowed", () => {
    const chain: ProviderChain = {
      name: "default",
      entries: ["sub", "paid"],
      allowPaidFallback: true,
    };
    const outcome = resolve(chain, {
      sub: { descriptor: descriptor("sub"), condition: clear },
      paid: { descriptor: descriptor("paid", "pay-per-token"), condition: clear },
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.decision).toMatchObject({ kind: "selected", providerName: "sub" });
    expect(outcome.skipped).toEqual([{ providerName: "paid", reason: "shadowed" }]);
  });

  test("paid fallback disabled marks a later paid entry paid-fallback-not-allowed", () => {
    const chain: ProviderChain = {
      name: "default",
      entries: ["sub", "paid"],
      allowPaidFallback: false,
    };
    const outcome = resolve(chain, {
      sub: { descriptor: descriptor("sub"), condition: clear },
      paid: { descriptor: descriptor("paid", "pay-per-token"), condition: clear },
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.skipped).toEqual([
      { providerName: "paid", reason: "paid-fallback-not-allowed" },
    ]);
  });

  test("every closed reason is exercised with the pinned precedence", () => {
    const chain: ProviderChain = {
      name: "default",
      entries: ["disabled", "peak", "quota", "outage", "missing", "rejected", "eligible", "paid"],
      allowPaidFallback: true,
    };
    const outcome = resolve(chain, {
      disabled: {
        descriptor: descriptor("disabled", "subscription", false),
        condition: parked("peak-window", 10, NOW),
      },
      peak: { descriptor: descriptor("peak"), condition: parked("peak-window", 10, NOW) },
      quota: { descriptor: descriptor("quota"), condition: parked("quota-exhausted", 20, NOW) },
      outage: { descriptor: descriptor("outage"), condition: parked("provider-outage", 30, NOW) },
      missing: {
        descriptor: descriptor("missing"),
        condition: parked("credential-missing", 40, NOW),
      },
      rejected: {
        descriptor: descriptor("rejected"),
        condition: parked("credential-rejected", 50, NOW),
      },
      eligible: { descriptor: descriptor("eligible"), condition: clear },
      paid: { descriptor: descriptor("paid", "pay-per-token"), condition: clear },
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.decision).toMatchObject({ kind: "selected", providerName: "eligible" });
    expect(outcome.skipped.map((entry) => entry.reason)).toEqual([
      "disabled",
      "peak-window",
      "quota-exhausted",
      "provider-outage",
      "credential-missing",
      "credential-rejected",
      "shadowed",
    ]);
  });

  test("a peak-parked subscription never permits paid substitution", () => {
    const chain: ProviderChain = {
      name: "default",
      entries: ["sub", "paid"],
      allowPaidFallback: true,
    };
    const outcome = resolve(chain, {
      sub: { descriptor: descriptor("sub"), condition: parked("peak-window", 3600, NOW) },
      paid: { descriptor: descriptor("paid", "pay-per-token"), condition: clear },
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.decision.kind).toBe("parked");
    if (outcome.decision.kind !== "parked") return;
    expect(outcome.decision.park.name).toBe("chain:default");
    expect(outcome.decision.park.cause).toBe("chain-exhausted");
    expect(outcome.decision.park.expiresAtMs).toBe(NOW + 3600 * 1000);
    expect(outcome.skipped).toEqual([
      { providerName: "sub", reason: "peak-window" },
      { providerName: "paid", reason: "shadowed" },
    ]);
  });

  test("an all-parked chain uses the earliest provider expiry", () => {
    const chain: ProviderChain = { name: "default", entries: ["a", "b"], allowPaidFallback: false };
    const outcome = resolve(chain, {
      a: { descriptor: descriptor("a"), condition: parked("quota-exhausted", 900, NOW) },
      b: { descriptor: descriptor("b"), condition: parked("provider-outage", 300, NOW) },
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.decision.kind).toBe("parked");
    if (outcome.decision.kind !== "parked") return;
    expect(outcome.decision.park.expiresAtMs).toBe(NOW + 300 * 1000);
    expect(outcome.decision.park.conditions).toEqual(["quota-exhausted", "provider-outage"]);
    expect(outcome.skipped.map((entry) => entry.reason)).toEqual([
      "quota-exhausted",
      "provider-outage",
    ]);
  });

  test("identical facts produce deep-equal decisions", () => {
    const chain: ProviderChain = { name: "default", entries: ["a"], allowPaidFallback: false };
    const states = { a: { descriptor: descriptor("a"), condition: clear } };
    expect(resolve(chain, states)).toEqual(resolve(chain, states));
  });
});

describe("TC-PROV-063/AC-F2-6 failed entry skip-then-continue", () => {
  const failedCondition = (): CombinedProviderCondition => ({
    status: "failed",
    cause: "quota-exhausted",
    conditions: ["quota-exhausted"],
    errorCode: "provider.quota.exceeded",
    announcementCode: "provider.quota.reset_missing",
    evidence: {
      conditionKinds: ["quota-exhausted"],
      failureClass: "reset_missing",
      httpStatus: 200,
    },
  });
  const engineClock: ProviderClock = { nowMs: () => NOW };
  const engineSleep: ProviderSleep = { sleep: async () => undefined };
  const engineCredential: CredentialPort = {
    resolve: () => ({ ok: true, material: { value: "CANARY-SECRET" } }),
  };
  const quotaBody = (name: string): QuotaTransport => ({
    send: async () => ({
      status: 200,
      bodyText: readFileSync(join(ROOT, "tests/fixtures/provider/quota", name), "utf8"),
    }),
  });

  test("a failed entry is skipped as quota-exhausted; a later eligible entry is selected", () => {
    const chain: ProviderChain = {
      name: "default",
      entries: ["failed", "eligible"],
      allowPaidFallback: false,
    };
    const outcome = resolveProviderChain({
      chain,
      nowMs: NOW,
      states: {
        failed: { descriptor: descriptor("failed"), condition: failedCondition() },
        eligible: { descriptor: descriptor("eligible"), condition: clear },
      },
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.decision).toMatchObject({ kind: "selected", providerName: "eligible" });
    expect(outcome.skipped).toEqual([{ providerName: "failed", reason: "quota-exhausted" }]);
  });

  test("only-failed and all-failed chains fail loud with the classified identity", () => {
    for (const entries of [["failed"], ["failed", "failed-2"]] as const) {
      const states = Object.fromEntries(
        entries.map((name) => [
          name,
          { descriptor: descriptor(name), condition: failedCondition() },
        ]),
      );
      const outcome = resolveProviderChain({
        chain: { name: "default", entries, allowPaidFallback: false },
        states,
        nowMs: NOW,
      });
      expect(outcome.ok).toBe(false);
      if (outcome.ok) continue;
      expect(outcome.errorCode).toBe("provider.quota.exceeded");
      expect(outcome.announcementCode).toBe("provider.quota.reset_missing");
    }
  });

  test("a failed entry contributes no expiry, but another honest park still parks the chain", () => {
    const outcome = resolveProviderChain({
      chain: { name: "default", entries: ["failed", "parked"], allowPaidFallback: false },
      states: {
        failed: { descriptor: descriptor("failed"), condition: failedCondition() },
        parked: {
          descriptor: descriptor("parked"),
          condition: parked("quota-exhausted", 900, NOW),
        },
      },
      nowMs: NOW,
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.decision.kind).toBe("parked");
    if (outcome.decision.kind !== "parked") return;
    expect(outcome.decision.park.expiresAtMs).toBe(NOW + 900 * 1000);
    expect(outcome.skipped).toEqual([
      { providerName: "failed", reason: "quota-exhausted" },
      { providerName: "parked", reason: "quota-exhausted" },
    ]);
  });

  test("resolve keeps the reset_missing announcement while a later entry serves", async () => {
    let sends = 0;
    const bodyText = readFileSync(
      join(ROOT, "tests/fixtures/provider/quota/failed-then-eligible.json"),
      "utf8",
    );
    const engine = createProviderEngine({
      clock: engineClock,
      sleep: engineSleep,
      credentialPort: engineCredential,
      transport: {
        send: async () => {
          sends += 1;
          return { status: 200, bodyText };
        },
      },
    });
    const resolved = await engine.resolve({
      config: fixtureConfig("failed-then-eligible.yaml"),
    });
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(sends).toBe(1);
    expect(resolved.decision).toMatchObject({ kind: "selected", providerName: "eligible" });
    expect(resolved.skipped).toEqual([{ providerName: "quota-failed", reason: "quota-exhausted" }]);
    expect(resolved.parks.some((entry) => entry.name === "provider:quota-failed")).toBe(false);
    expect(resolved.announcements.map((entry) => entry.code)).toContain(
      "provider.quota.reset_missing",
    );
    expect(resolved.announcements.length).toBeGreaterThan(0);
  });

  test("resolve of an only-failed chain fails provider.quota.exceeded with no park", async () => {
    const engine = createProviderEngine({
      clock: engineClock,
      sleep: engineSleep,
      credentialPort: engineCredential,
      transport: quotaBody("failed-then-eligible.json"),
    });
    const resolved = await engine.resolve({ config: fixtureConfig("only-failed.yaml") });
    expect(resolved.ok).toBe(false);
    if (resolved.ok) return;
    expect(resolved.errorCode).toBe("provider.quota.exceeded");
    expect(resolved.announcementCode).toBe("provider.quota.reset_missing");
    expect(Object.hasOwn(resolved, "parks")).toBe(false);
  });

  test("a parkable quota verdict contributes an expiry instead of being skipped", async () => {
    const engine = createProviderEngine({
      clock: engineClock,
      sleep: engineSleep,
      credentialPort: engineCredential,
      transport: quotaBody("exhausted-valid-reset.json"),
    });
    const resolved = await engine.resolve({ config: fixtureConfig("only-failed.yaml") });
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(resolved.decision.kind).toBe("parked");
    if (resolved.decision.kind !== "parked") return;
    expect(resolved.decision.park.expiresAtMs).toBe(NOW + 3600 * 1000);
    expect(resolved.skipped).toEqual([{ providerName: "quota-failed", reason: "quota-exhausted" }]);
    expect(resolved.parks.map((entry) => entry.name)).toContain("provider:quota-failed");
  });
});

describe("GH-350 TC-BUD-012 the chain park unions budget-exhausted with the earliest expiry", () => {
  const parkedAt = (
    kind: ProviderConditionKind,
    expiryMs: number,
    evidence: Record<string, unknown>,
  ): CombinedProviderCondition => ({
    status: "parked",
    cause: kind,
    conditions: [kind],
    waitSeconds: Math.floor((expiryMs - NOW) / 1000),
    expiresAtMs: expiryMs,
    announcementCode: announcementFor(kind),
    evidence: { conditionKinds: [kind], ...evidence },
  });

  test("cause chain-exhausted, the union in tie order, the earliest contributing expiry", () => {
    const outcome = resolveProviderChain({
      chain: { name: "default", entries: ["peak", "budget", "quota"], allowPaidFallback: true },
      nowMs: NOW,
      states: {
        peak: {
          descriptor: descriptor("peak"),
          condition: parkedAt("peak-window", NOW + 3 * 3600 * 1000, { timezone: "UTC" }),
        },
        budget: {
          descriptor: descriptor("budget"),
          condition: parkedAt("budget-exhausted", NOW + 3600 * 1000, {
            budgetName: "daily",
            budgetScope: "window",
            budgetBasis: "cost",
            budgetMeasured: 40,
            budgetCeiling: 40,
          }),
        },
        quota: {
          descriptor: descriptor("quota"),
          condition: parkedAt("quota-exhausted", NOW + 2 * 3600 * 1000, { httpStatus: 200 }),
        },
      },
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.decision.kind).toBe("parked");
    if (outcome.decision.kind !== "parked") return;
    const park = outcome.decision.park;
    expect(park.cause).toBe("chain-exhausted");
    expect(park.conditions).toEqual(["peak-window", "quota-exhausted", "budget-exhausted"]);
    expect(park.conditions.length).toBe(new Set(park.conditions).size);
    expect(park.expiresAtMs).toBe(NOW + 3600 * 1000);
    expect(park.expiresAtMs).toBeGreaterThan(park.createdAtMs);
    // The only emitted object that can carry both a timezone and a budget field.
    expect(park.evidence.timezone).toBe("UTC");
    expect(park.evidence.budgetName).toBe("daily");
    expect(park.evidence.budgetMeasured).toBe(40);
  });
});

describe("GH-377 TC-PROFILE-085 chain resolution with no parks and the closed skip set are unchanged", () => {
  test("a park-free profile resolution adds no skip reason and no park object", () => {
    const result = selectProfile({
      profiles: mixedChain(),
      probe: createProviderFactsProbe({
        "coding-plan": available(),
        deepseek: available(),
      }),
      nowMs: 1_700_000_000_000,
    });
    expect(result.ok).toBe(true);
    expect("skipped" in result).toBe(false);
    expect("parks" in result).toBe(false);
  });

  test("the closed skip-reason and park-cause sets are exactly the delivered sets", () => {
    expect([...PROVIDER_SKIP_REASONS]).toEqual([
      "disabled",
      "peak-window",
      "quota-exhausted",
      "quota-headroom",
      "budget-exhausted",
      "provider-outage",
      "credential-missing",
      "credential-rejected",
      "paid-fallback-not-allowed",
      "shadowed",
    ]);
    expect([...PARK_CAUSES]).toEqual([
      "peak-window",
      "quota-exhausted",
      "quota-headroom",
      "budget-exhausted",
      "provider-outage",
      "credential-missing",
      "credential-rejected",
      "chain-exhausted",
      "reevaluation-cap",
    ]);
  });
});

/* ------------------------------ GH-382 day list ------------------------------ */

const peakConfig = (peak: Record<string, unknown>): Record<string, unknown> => ({
  provider: {
    credentials: { zai: { sourceKey: { style: "literal", name: "ZAI_API_KEY" } } },
    entries: { "provider-a": { class: "subscription", peak } },
    chains: { main: { entries: ["provider-a"], allowPaidFallback: false } },
  },
});

const origin = { layer: "repository-committed" as const, file: "config.yaml", line: 1 };
const originsOf = (value: unknown, prefix = "", out: Record<string, typeof origin> = {}) => {
  if (prefix) out[prefix] = origin;
  if (Array.isArray(value))
    value.forEach((child, index) => {
      originsOf(child, `${prefix}[${index}]`, out);
    });
  else if (value && typeof value === "object")
    for (const [key, child] of Object.entries(value))
      originsOf(child, prefix ? `${prefix}.${key}` : key, out);
  return out;
};

describe("TC-WDAY-014 a provider-entry days: [] is refused naming the field", () => {
  test("both the standalone and the validated entry paths refuse entries.provider-a.peak.days", () => {
    const values = peakConfig({
      timezone: "UTC",
      startSecondsOfDay: 21600,
      endSecondsOfDay: 36000,
      days: [],
    });
    for (const parse of [parseProviderConfiguration, parseAndValidateProviderConfiguration]) {
      const parsed = parse(values as never);
      expect(parsed.ok).toBe(false);
      if (parsed.ok) continue;
      expect(parsed.error.code).toBe("provider.chain.invalid");
      expect(parsed.error.detail).toBe("entries.provider-a.peak.days");
    }
  });
});

describe("TC-WDAY-015 provider-entry unknown and repeated tokens are refused naming the field", () => {
  test("unknown, upper-case, repeated and empty tokens refuse; a valid list parses", () => {
    for (const days of [["monday"], ["MON"], ["mon", "mon"], [""]]) {
      const parsed = parseProviderConfiguration(
        peakConfig({
          timezone: "UTC",
          startSecondsOfDay: 21600,
          endSecondsOfDay: 36000,
          days,
        }) as never,
      );
      expect([days, parsed.ok]).toEqual([days, false]);
      if (!parsed.ok) expect(parsed.error.detail).toBe("entries.provider-a.peak.days");
    }
    const valid = parseProviderConfiguration(
      peakConfig({
        timezone: "UTC",
        startSecondsOfDay: 21600,
        endSecondsOfDay: 36000,
        days: ["mon", "tue"],
      }) as never,
    );
    expect(valid.ok).toBe(true);
    if (valid.ok) expect(valid.config.entries["provider-a"]?.peak?.days).toEqual(["mon", "tue"]);
  });
});

describe("TC-WDAY-016 a non-list provider days is refused at the schema layer", () => {
  test("a non-list value refuses under config.value.invalid with no partial configuration", () => {
    for (const days of ["mon", { mon: true }]) {
      const values = peakConfig({
        timezone: "UTC",
        startSecondsOfDay: 21600,
        endSecondsOfDay: 36000,
        days,
      });
      const resolved = resolveConfig({
        sources: [
          { layer: "repository-committed", values: values as never, origins: originsOf(values) },
        ],
      });
      expect([days, resolved.ok]).toEqual([days, false]);
      if (!resolved.ok) expect(resolved.error.code).toBe("config.value.invalid");
    }
  });

  test("a non-string element is named by the parser, and weekdaysOnly is an unknown key", () => {
    const nonString = parseProviderConfiguration(
      peakConfig({
        timezone: "UTC",
        startSecondsOfDay: 21600,
        endSecondsOfDay: 36000,
        days: ["mon", 7],
      }) as never,
    );
    expect(nonString.ok).toBe(false);
    if (!nonString.ok) expect(nonString.error.detail).toBe("entries.provider-a.peak.days");

    const values = peakConfig({
      timezone: "UTC",
      startSecondsOfDay: 21600,
      endSecondsOfDay: 36000,
      weekdaysOnly: true,
    });
    const resolved = resolveConfig({
      sources: [
        { layer: "repository-committed", values: values as never, origins: originsOf(values) },
      ],
    });
    expect(resolved.ok).toBe(false);
    if (!resolved.ok) expect(resolved.error.code).toBe("config.key.unknown");
  });
});

/* ------------------------------ GH-599 TC-05 launch refusal to next round-start ------------------------------ */

const LAUNCH_CONTRACT = `schemaVersion: "change.contract.v1"
changeRef: "GH-599"
revision: 1
generatedBy: "contract set@0.1.0"
title: "Fixture contract"
kind: "feature"
goal:
  statement: "The fixture is a valid stored contract."
  docs: none
  scope: { in: ["One fixture."], interfaces: [] }
  nonGoals: []
criteria:
  - { id: "AC-01", type: "property", statement: "The fixture parses." }
facts: []
decisions: { taken: [], openQuestions: [] }
proofs: { obligations: [], tests: [] }
work:
  phases:
    - id: "PH-01"
      title: "Prove the fixture"
      goal: "One phase."
      criteria: ["AC-01"]
      paths: ["tests/fixtures/contract/valid/minimal.yaml"]
      steps:
        - { id: "PH-01-S01", action: "First step.", verify: [{ gate: "pnpm check" }] }
      verify: [{ gate: "pnpm check" }]
      dependsOn: []
      handover: { required: false, nextInputs: [] }
flags: { active: [], removed: [], risks: [] }
`;

const launchYamlPort: ContractYamlPort = {
  parse: (text) => {
    const document = parseDocument(text, { schema: "core", uniqueKeys: true, prettyErrors: false });
    if (document.errors.length > 0) return { ok: false, reason: "parse" };
    return { ok: true, value: document.toJS() };
  },
};

const launchDocument = (): ContractDocument => {
  const parsed = parseContractDocument(LAUNCH_CONTRACT, launchYamlPort, {
    milestone: { required: false },
  });
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.failures));
  return parsed.document;
};

const launchRefusalChain = (): ProviderProfileConfiguration => ({
  tiers: { regular: { name: "regular" }, fallback: { name: "fallback" } },
  profiles: {
    primary: profile({
      name: "primary",
      tier: "regular",
      providers: ["a"],
      seats: { reviewer: seat("parked/parked-model", "judgment", "text-only") },
    }),
    secondary: profile({
      name: "secondary",
      tier: "fallback",
      providers: ["b"],
      seats: { reviewer: seat("b/secondary-model", "judgment", "text-only") },
    }),
  },
  preferenceChain: { base: "primary", fallbacks: ["secondary"], order: ["primary", "secondary"] },
});

const launchEntries: Readonly<Record<string, ProviderDescriptor>> = {
  a: { name: "a", class: "subscription", enabled: true },
  b: { name: "b", class: "subscription", enabled: true },
  parked: { name: "parked", class: "subscription", enabled: true },
};

type LaunchRefusalHarness = {
  readonly runtime: ReviewCommandRuntime;
  readonly recordedParks: ProviderParkRecord[];
  readonly writes: { readonly path: string; readonly text: string }[];
  readonly commits: readonly string[][];
};

const launchRefusalHarness = (profiles: ProviderProfileConfiguration): LaunchRefusalHarness => {
  const recordedParks: ProviderParkRecord[] = [];
  const writes: { readonly path: string; readonly text: string }[] = [];
  const commits: string[][] = [];
  const resolveReviewerSeat = (input: ReviewSeatResolveInput): ReviewSeatResolutionOutcome => {
    const probe = createResolvedProviderProbe(launchEntries, NOW, undefined, {
      parks: { ok: true, value: recordedParks.map((park) => parkView(park, NOW)) },
    });
    const selection = selectProfile(
      { profiles, probe, nowMs: NOW, agent: "reviewer" },
      { reviewerSeat: { role: input.role } },
    );
    if (!selection.ok) return { ok: false, code: selection.code, summary: selection.summary };
    const resolution = selection.decision.reviewerSeatResolution;
    if (resolution === undefined) {
      return {
        ok: false,
        code: "provider.profile.unavailable",
        summary: "no reviewer seat was resolved",
      };
    }
    const selectedProfile = profiles.profiles[selection.decision.profile];
    if (selectedProfile === undefined) {
      return {
        ok: false,
        code: "provider.profile.invalid",
        summary: `selected profile ${selection.decision.profile} is not declared`,
      };
    }
    const binding = resolveBinding(
      { seats: selectedProfile.seats, agentOverrides: selectedProfile.agentOverrides },
      selection.decision,
      "reviewer",
    );
    if (binding.outcome !== "binding") {
      return {
        ok: false,
        code: "provider.profile.invalid",
        summary: `the reviewer seat did not bind in profile ${selection.decision.profile}`,
      };
    }
    return {
      ok: true,
      resolution: binding.binding.reviewerSeatResolution ?? resolution,
      resolvedModel: binding.binding.resolvedModel,
    };
  };
  const runtime: ReviewCommandRuntime = {
    read: () => ({ ok: true, ref: "GH-599", document: launchDocument() }),
    events: () => ({
      ok: true,
      events: [],
      folder: "/changes/2026-12/gh-599",
      file: "/changes/2026-12/gh-599/events.jsonl",
    }),
    append: (request) => ({ ok: true, appended: true, sequence: 1, eventKey: request.eventKey }),
    commit: async (paths) => {
      commits.push([...paths]);
      return { ok: true, sha: `launch-sha-${String(commits.length)}` };
    },
    nowIso: () => new Date(NOW).toISOString(),
    runId: "review-write",
    recordProviderPark: (park) => {
      recordedParks.push(park);
      return { ok: true, recorded: true, park };
    },
    writeTextFile: (path, text) => {
      writes.push({ path, text });
      return true;
    },
    resolveReviewerSeat,
  };
  return { runtime, recordedParks, writes, commits };
};

const runLaunchReview = async (
  h: LaunchRefusalHarness,
  argv: readonly string[],
  flags: Record<string, string> = {},
): Promise<Record<string, unknown>> => {
  const definition = createReviewCommandDefinition(h.runtime);
  return (await definition.handler({
    command: "review",
    flags,
    argv: [],
    positionals: [...argv],
    brand: { binaryName: "jaiship", workingName: "jaiship" } as never,
  })) as Record<string, unknown>;
};

describe("GH-599 RFIND-13 launch-refused echoes the port recorded boolean", () => {
  test("the answer reports recorded false when the park port reports nothing appended", async () => {
    const h = launchRefusalHarness(launchRefusalChain());
    Object.assign(h.runtime, {
      recordProviderPark: (park: ProviderParkRecord) => ({ ok: true, recorded: false, park }),
    });
    const refused = await runLaunchReview(h, ["launch-refused", "GH-599"], {
      "--round": "2",
      "--provider": "parked",
      "--failure-class": "quota",
      "--wait-seconds": "120",
    });
    expect(refused.error).toBeUndefined();
    const data = refused.data as Record<string, unknown>;
    expect(data.arm).toBe("review-launch-refused");
    expect(data.recorded).toBe(false);
  });
});

describe("GH-599 TC-05 launch refusal classification records a park so the next round-start substitutes", () => {
  for (const scenario of [
    { failureClass: "quota", cause: "quota-exhausted", waitArg: "120", waitSeconds: 120 },
    {
      failureClass: "availability",
      cause: "provider-outage",
      waitArg: undefined,
      waitSeconds: 300,
    },
  ] as const) {
    test(`${scenario.failureClass} refusal records an active provider park and the next round-start substitutes`, async () => {
      const h = launchRefusalHarness(launchRefusalChain());
      const refused = await runLaunchReview(h, ["launch-refused", "GH-599"], {
        "--round": "2",
        "--provider": "parked",
        "--failure-class": scenario.failureClass,
        ...(scenario.waitArg === undefined ? {} : { "--wait-seconds": scenario.waitArg }),
      });
      expect(refused.error).toBeUndefined();
      const data = refused.data as Record<string, unknown>;
      expect(data.arm).toBe("review-launch-refused");
      expect(data.cause).toBe(scenario.cause);
      expect(data.recorded).toBe(true);
      const park = data.park as ProviderParkRecord;
      expect(park.subjectKind).toBe("provider");
      expect(park.subjectName).toBe("parked");
      expect(park.state).toBe("active");
      expect(park.cause).toBe(scenario.cause);
      expect(park.conditions).toEqual([scenario.cause]);
      expect(park.createdAtMs).toBe(NOW);
      expect(park.expiresAtMs).toBe(NOW + scenario.waitSeconds * 1000);
      expect(park.evidence).toEqual({
        providerName: "parked",
        conditionKinds: [scenario.cause],
        waitSeconds: scenario.waitSeconds,
        failureClass: scenario.failureClass,
      });
      for (const key of Object.keys(park.evidence)) {
        expect(PARK_EVIDENCE_FIELDS as readonly string[]).toContain(key);
      }
      expect(h.recordedParks).toEqual([park]);
      expect(
        classifyLaunchRefusal({
          providerName: "parked",
          failureClass: scenario.failureClass,
          nowMs: NOW,
          waitSeconds: scenario.waitSeconds,
        }),
      ).toEqual(park);

      const started = await runLaunchReview(h, ["round-start", "GH-599"], {
        "--round": "2",
        "--role": "reviewer",
      });
      expect(started.error).toBeUndefined();
      const startData = started.data as Record<string, unknown>;
      expect(startData.arm).toBe("review-round-start");
      expect(startData.resolvedModel).toBe("b/secondary-model");
      expect(startData.reviewSeat).toEqual({
        seat: "reviewer",
        role: "reviewer",
        provider: "b",
        model: "secondary-model",
        profile: "secondary",
        substituted: true,
        replacedSeat: {
          profile: "primary",
          seat: "reviewer",
          provider: "parked",
          model: "parked-model",
        },
      });
      expect(h.recordedParks).toHaveLength(1);
      expect(h.writes.map((write) => write.path)).toEqual([
        "/changes/2026-12/gh-599/code-review/round-start-2.yaml",
      ]);
      expect(h.commits).toEqual([["/changes/2026-12/gh-599/code-review/round-start-2.yaml"]]);
    });
  }
});
