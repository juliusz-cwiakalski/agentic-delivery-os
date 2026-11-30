/**
 * TC-PROV-048/062 (hermetic half) — the provider suite performs no live
 * network call, reads no ambient credential, and never sleeps on a real timer.
 */
import { describe, expect, spyOn, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  createProviderWatchMappings,
  normalizeCodingPlanWindows,
  normalizeDeepseekBalance,
} from "../../packages/adapters/src/provider-quota/index";
import type {
  CredentialPort,
  ProviderClock,
  ProviderSleep,
  QuotaTransport,
} from "../../packages/core/src/contracts/index";
import { createProviderEngine } from "../../packages/core/src/provider/engine";
import { runProviderLoop } from "../../packages/core/src/provider/loop";
import { createProviderWatchStatus } from "../../packages/core/src/provider/quota";

const ROOT = process.cwd();
const NOW = Date.UTC(2026, 0, 1, 0, 0, 0);
const clock: ProviderClock = { nowMs: () => NOW };

const providerTestFiles = (): string[] =>
  readdirSync(join(ROOT, "tests/behaviour"))
    .filter((entry) => entry.startsWith("provider-") && entry.endsWith(".test.ts"))
    .map((entry) => `tests/behaviour/${entry}`);

describe("TC-PROV-048 hermetic guarantees", () => {
  test("an evaluated resolve makes zero live fetch calls", async () => {
    const fetchSpy = spyOn(globalThis, "fetch");
    try {
      const transport: QuotaTransport = {
        send: async () => ({
          status: 200,
          bodyText: JSON.stringify({ code: 200, success: true, data: { limits: [] } }),
        }),
      };
      const credential: CredentialPort = {
        resolve: () => ({ ok: true, material: { value: "CANARY" } }),
      };
      const engine = createProviderEngine({
        clock,
        sleep: { sleep: async () => undefined },
        credentialPort: credential,
        transport,
      });
      await engine.resolve({
        config: {
          defaultChain: "default",
          credentials: { zai: { sourceKey: { style: "literal", name: "KEY" } } },
          entries: {
            p0: {
              name: "p0",
              class: "subscription",
              enabled: true,
              quota: {
                enabled: true,
                endpoint: "https://p0.test/quota",
                credentialRef: "zai",
                timeoutMs: 1000,
                thresholdPercent: 100,
                maxSleepLoops: 24,
                outageParkTtlSeconds: 300,
                credentialParkTtlSeconds: 900,
                capParkTtlSeconds: 300,
              },
            },
          },
          chains: { default: { name: "default", entries: ["p0"], allowPaidFallback: false } },
        },
      });
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
    }
  });

  test("the loop uses only the injected sleep seam", async () => {
    const timerSpy = spyOn(globalThis, "setTimeout");
    try {
      const sleeps: number[] = [];
      const sleep: ProviderSleep = {
        sleep: async (ms) => {
          sleeps.push(ms);
        },
      };
      const result = await runProviderLoop({
        subjectName: "default",
        evaluate: async () => ({
          status: "parked",
          cause: "quota-exhausted",
          conditions: ["quota-exhausted"],
          waitSeconds: 60,
          expiresAtMs: NOW + 60 * 1000,
          announcementCode: "provider.quota.parked",
          evidence: { conditionKinds: ["quota-exhausted"], waitSeconds: 60 },
        }),
        clock,
        sleep,
        maxSleepLoops: 2,
        capParkTtlSeconds: 300,
      });
      expect(result.outcome).toBe("capped");
      expect(sleeps).toEqual([60_000, 60_000]);
      expect(timerSpy).not.toHaveBeenCalled();
    } finally {
      timerSpy.mockRestore();
    }
  });

  test("provider tests reference no live endpoint and never execute the legacy battery", () => {
    for (const file of providerTestFiles()) {
      const text = readFileSync(join(ROOT, file), "utf8");
      expect(text, file).not.toContain("globalThis.fetch");
      expect(text, file).not.toMatch(/\bfetch\(/);
      expect(text, file).not.toContain("test-hook-zai-example.sh");
      expect(text, file).not.toContain("child_process");
    }
  });
});

/** The documented condition/park contract (TC-PROV-062 steps 2-4). */
export const guideFailures = (text: string): string[] => {
  const failures: string[] = [];
  for (const required of [
    "condition kinds",
    "park causes",
    "resume",
    "expiry",
    "fail-loud",
    "provider.peak.parked",
    "provider.quota.reset_missing",
    "provider.resumed",
  ]) {
    if (!text.toLowerCase().includes(required.toLowerCase())) failures.push(`missing ${required}`);
  }
  for (const forbidden of ["process.env", "ZAI_API_KEY", "legacy hook contract"]) {
    if (text.toLowerCase().includes(forbidden.toLowerCase()))
      failures.push(`forbidden ${forbidden}`);
  }
  return failures;
};

describe("TC-PROV-062 documentation contract", () => {
  const path = join(ROOT, "doc/guides/provider-conditions-and-parks.md");
  test("the guide documents the provider condition/park contract", () => {
    const text = readFileSync(path, "utf8");
    expect(guideFailures(text)).toEqual([]);
    expect(text).toContain("ados_distribution: redistributable");
    expect(text).not.toContain("test-hook-zai" + "-example.sh");
  });

  test("removing the condition/park section fails the guide contract", () => {
    const text = readFileSync(path, "utf8");
    const removed = text.replace(/## Condition kinds[\s\S]*## Configuration/, "## Configuration");
    expect(guideFailures(removed).length).toBeGreaterThan(0);
  });
});

/**
 * GH-350 TC-CONFORM-005 — the new zone edge is hermetic: no network, credential,
 * timer, or filesystem import, and the zone suites join the provider-tier scan.
 */
describe("GH-350 the zone edge is hermetic", () => {
  test("the time-zone adapter imports no network, credential, timer or filesystem module", () => {
    const text = readFileSync(join(ROOT, "packages/adapters/src/time-zone/index.ts"), "utf8");
    for (const forbidden of ["fetch(", "node:fs", "child_process", "setTimeout", "http"]) {
      expect(text, forbidden).not.toContain(forbidden);
    }
    expect(text).toContain("Intl");
  });

  test("the zone suites are covered by the provider-tier hermetic scan", () => {
    expect(providerTestFiles()).toContain("tests/behaviour/provider-peak-zone.test.ts");
  });
});

/**
 * GH-350 TC-CONFORM-005 — the budget gate's new pure modules are hermetic: no
 * network, timer, environment, filesystem, credential, or runtime-API import,
 * and their suites join the provider-tier scan.
 */
describe("GH-350 the budget tier is hermetic", () => {
  test("the budget module (evaluation and ref seam) imports no ambient capability", () => {
    for (const relative of ["packages/core/src/provider/budgets.ts"]) {
      const text = readFileSync(join(ROOT, relative), "utf8");
      for (const forbidden of [
        "fetch(",
        "node:",
        "child_process",
        "setTimeout",
        "process.env",
        "Intl",
        "Date.now",
      ]) {
        expect(text, `${relative}: ${forbidden}`).not.toContain(forbidden);
      }
    }
  });

  test("the budget suites are covered by the provider-tier hermetic scan", () => {
    expect(providerTestFiles()).toContain("tests/behaviour/provider-budgets.test.ts");
    expect(providerTestFiles()).toContain("tests/behaviour/provider-budget-ref.test.ts");
  });
});

/**
 * GH-350 TC-SIM-011 (hermetic half) — the simulation tier reads no ambient
 * clock, environment, zone data, network, credential, or filesystem capability,
 * and its suites join the provider-tier scan.
 */
describe("GH-350 the simulate tier is hermetic", () => {
  test("the simulate module and its fixture reader import no ambient capability", () => {
    for (const relative of [
      "packages/core/src/provider/simulate.ts",
      "packages/adapters/src/file/provider-simulate-fixture.ts",
    ]) {
      const text = readFileSync(join(ROOT, relative), "utf8");
      for (const forbidden of [
        "node:",
        "child_process",
        "setTimeout",
        "process.env",
        "Intl",
        "Date.now",
        "fetch(",
      ]) {
        expect(text, `${relative}: ${forbidden}`).not.toContain(forbidden);
      }
    }
  });

  test("the simulate suites are covered by the provider-tier hermetic scan", () => {
    expect(providerTestFiles()).toContain("tests/behaviour/provider-simulate.test.ts");
  });
});

/**
 * GH-350 TC-CONFORM-005 (hermetic half) — the migration tier reads no ambient
 * clock, environment, zone data, network, or child process, and its suite joins
 * the provider-tier scan.
 */
describe("GH-350 the migration tier is hermetic", () => {
  test("the migration module and its source reader import no ambient capability", () => {
    for (const relative of [
      "packages/core/src/provider/migrate.ts",
      "packages/adapters/src/file/provider-migrate-source.ts",
    ]) {
      const text = readFileSync(join(ROOT, relative), "utf8");
      for (const forbidden of [
        "node:child_process",
        "child_process",
        "setTimeout",
        "process.env",
        "Intl",
        "Date.now",
        "fetch(",
      ]) {
        expect(text, `${relative}: ${forbidden}`).not.toContain(forbidden);
      }
    }
  });

  test("the migration suite is covered by the provider-tier scan", () => {
    expect(providerTestFiles()).toContain("tests/behaviour/provider-migrate.test.ts");
  });
});

/**
 * GH-419 TC-WHERM-001/002 — every new watch suite joins the provider-tier scan,
 * the mappings and the reader make no live call under a throwing fetch spy, and
 * the mapping modules read no ambient environment.
 */
describe("GH-419 the live-shape watch tier is hermetic", () => {
  test("every new watch suite joins the provider-tier scan", () => {
    const files = providerTestFiles();
    for (const relative of [
      "tests/behaviour/provider-watch-deepseek-shape.test.ts",
      "tests/behaviour/provider-watch-refusal.test.ts",
      "tests/behaviour/provider-watch-unknown-shape.test.ts",
      "tests/behaviour/provider-watch-currency-config.test.ts",
      "tests/behaviour/provider-watch-coding-plan-shape.test.ts",
      "tests/behaviour/provider-watch-park-table.test.ts",
      "tests/behaviour/provider-watch-parity.test.ts",
      "tests/behaviour/provider-watch-view.test.ts",
    ]) {
      expect(files, relative).toContain(relative);
    }
  });

  test("a throwing fetch spy is never reached by the mappings or the reader", async () => {
    const fetchSpy = spyOn(globalThis, "fetch").mockImplementation(() => {
      throw new Error("network seam reached");
    });
    try {
      const deepseek = JSON.stringify({
        is_available: true,
        balance_infos: [{ currency: "USD", total_balance: "12.50" }],
      });
      const codingPlan = JSON.stringify({
        code: 200,
        success: true,
        data: { limits: [{ type: "TOKENS_LIMIT", percentage: 61 }] },
      });
      normalizeDeepseekBalance({ status: 200, bodyText: deepseek, floor: 5 });
      normalizeCodingPlanWindows({ status: 200, bodyText: codingPlan, nowMs: NOW });
      const reader = createProviderWatchStatus({
        clock,
        credentialPort: { resolve: () => ({ ok: true, material: { value: "CANARY" } }) },
        transport: {
          send: async (request) => ({
            status: 200,
            bodyText: request.endpoint.includes("balance") ? deepseek : codingPlan,
          }),
        },
        mappings: createProviderWatchMappings(),
      });
      const result = await reader.status({
        targets: {
          a: {
            mapping: "deepseek-balance",
            endpoint: "https://a.test/balance",
            credentialRef: "c",
            floor: 5,
          },
          b: {
            mapping: "coding-plan-windows",
            endpoint: "https://b.test/quota",
            credentialRef: "c",
            thresholdPercent: 100,
          },
        },
        credentials: { c: { sourceKey: { style: "literal", name: "WATCH_KEY" } } },
      });
      expect(result.ok).toBe(true);
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
    }
  });

  test("the watch mapping modules read no ambient environment or credential name", () => {
    for (const relative of [
      "packages/adapters/src/provider-quota/coding-plan.ts",
      "packages/adapters/src/provider-quota/deepseek.ts",
      "packages/adapters/src/provider-quota/evidence.ts",
      "packages/core/src/provider/quota.ts",
    ]) {
      const text = readFileSync(join(ROOT, relative), "utf8");
      for (const forbidden of ["process.env", "ZAI_API_KEY", "DEEPSEEK_API_KEY", "Bun."]) {
        expect(text, `${relative}: ${forbidden}`).not.toContain(forbidden);
      }
    }
  });
});
