/**
 * GH-419 TC-WVIEW-001/002/003/005 — the additive watch view: `limits` for clear
 * and parked results, `observedFields` for a malformed object body, the
 * per-limit human lines, and the unchanged delivered members and states.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createProviderWatchMappings } from "../../packages/adapters/src/provider-quota/index";
import {
  createProviderCommandDefinition,
  type ProviderCommandRuntime,
} from "../../packages/cli/src/commands/provider";
import { type CliDependencies, runCli } from "../../packages/cli/src/index";
import type {
  CredentialPort,
  ProviderConfiguration,
  ProviderWatchTarget,
  QuotaTransport,
  QuotaTransportResult,
} from "../../packages/core/src/contracts/index";
import { createProviderWatchStatus } from "../../packages/core/src/provider/index";
import { SYNTHETIC_BRAND } from "../golden/helpers";

const ROOT = process.cwd();
const NOW = 1_700_000_000_000;

const fixture = (relative: string): string =>
  readFileSync(join(ROOT, "tests/fixtures/provider/watch", relative), "utf8");

const credentials: ProviderConfiguration["credentials"] = {
  ds: { sourceKey: { style: "literal", name: "DS_KEY" } },
  cp: { sourceKey: { style: "literal", name: "CP_KEY" } },
  broken: { sourceKey: { style: "literal", name: "BROKEN_KEY" } },
};

const targets: Readonly<Record<string, ProviderWatchTarget>> = {
  deepseek: {
    mapping: "deepseek-balance",
    endpoint: "https://deepseek.example/balance",
    credentialRef: "ds",
    floor: 5,
  },
  "coding-plan": {
    mapping: "coding-plan-windows",
    endpoint: "https://coding-plan.example/quota",
    credentialRef: "cp",
    thresholdPercent: 100,
  },
  broken: {
    mapping: "deepseek-balance",
    endpoint: "https://broken.example/balance",
    credentialRef: "broken",
    floor: 5,
  },
};

const bodies: Readonly<Record<string, string>> = {
  "https://deepseek.example/balance": fixture("deepseek/live-clear.json"),
  "https://coding-plan.example/quota": fixture("coding-plan/live-crossed-single.json"),
  "https://broken.example/balance": fixture("malformed/deepseek-unknown-shape.json"),
};

const readViews = async (
  options: {
    readonly observedAtMs?: number;
    readonly overrides?: Readonly<Record<string, QuotaTransportResult | "throw">>;
    readonly resolvable?: boolean;
  } = {},
) => {
  const credentialPort: CredentialPort = {
    resolve: () =>
      options.resolvable === false
        ? {
            ok: false,
            code: "config.credential.missing",
            domainKind: "config",
            category: "user",
            retryable: false,
            consequence: "not_landed",
            projectionClass: "user-validation",
          }
        : { ok: true, material: { value: "CANARY-WATCH-SECRET" } },
  };
  const transport: QuotaTransport = {
    send: async (request) => {
      const override = options.overrides?.[request.endpoint];
      if (override === "throw") throw new Error("transport failure");
      return override ?? { status: 200, bodyText: bodies[request.endpoint] ?? "" };
    },
  };
  const result = await createProviderWatchStatus({
    clock: { nowMs: () => NOW },
    credentialPort,
    transport,
    mappings: createProviderWatchMappings(),
  }).status({
    targets,
    credentials,
    ...(options.observedAtMs === undefined ? {} : { observedAtMs: options.observedAtMs }),
  });
  if (!result.ok) throw new Error(`${result.code}: ${result.summary}`);
  return result.providers;
};

const commandRuntime = (
  providers: Awaited<ReturnType<typeof readViews>>,
): ProviderCommandRuntime => ({
  resolve: async () => ({ ok: false, code: "provider.chain.empty", summary: "no chain" }),
  quota: async () => ({ ok: false, code: "provider.chain.empty", summary: "no chain" }),
  parks: () => ({ ok: true, value: [] }),
  watchStatus: async () => ({ ok: true, providers }),
});

const runHuman = async (providers: Awaited<ReturnType<typeof readViews>>): Promise<string> => {
  let stdout = "";
  let stderr = "";
  const deps: CliDependencies = {
    brand: SYNTHETIC_BRAND,
    clock: { now: () => NOW },
    newRunId: () => "run-provider-watch-view",
    secrets: [],
    program: { commands: { provider: createProviderCommandDefinition(commandRuntime(providers)) } },
  };
  const exitCode = await runCli(
    ["provider", "watch", "status"],
    {
      stdout: { write: (chunk) => (stdout += chunk) },
      stderr: { write: (chunk) => (stderr += chunk) },
    },
    deps,
  );
  if (exitCode !== 0) throw new Error(`human run failed: ${stderr}`);
  return stdout;
};

const viewOf = async (name: string) => {
  const providers = await readViews();
  const view = providers.find((entry) => entry.name === name);
  if (view === undefined) throw new Error(`missing view ${name}`);
  return view;
};

describe("TC-WVIEW-001 the machine view carries additive limits", () => {
  test("the parked view limits equal the snapshot limits", async () => {
    const view = await viewOf("coding-plan");
    expect(view.condition).toBe("quota-exhausted");
    expect(view.limits).toEqual([
      { type: "TIME_LIMIT", percentage: 100, resetEpochMs: 1700003600000 },
      { type: "TOKENS_LIMIT", percentage: 100, resetEpochMs: 1700000600000 },
    ]);
    expect(view.source).toBe("2 limits: 1 token, 1 count");
  });

  test("the DeepSeek view carries a present empty limits array", async () => {
    const view = await viewOf("deepseek");
    expect(view.limits).toEqual([]);
    expect("limits" in view).toBe(true);
  });

  test("the failed view carries no limits key at all", async () => {
    const view = await viewOf("broken");
    expect("limits" in view).toBe(false);
    expect(view.condition).toBe("provider-outage");
    expect(view.source).toBe("malformed: unknown_shape");
  });

  test("the delivered members are unchanged", async () => {
    const view = await viewOf("deepseek");
    expect(view.name).toBe("deepseek");
    expect(view.checkedAt).toBe("2023-11-14T22:13:20.000Z");
    expect(view.observedAt).toBe(view.checkedAt);
    expect(view.ageSeconds).toBe(0);
    expect(view.maxAgeSeconds).toBe(900);
  });
});

describe("TC-WVIEW-002 a malformed view surfaces its class and met fields", () => {
  test("the machine view carries observedFields and the human head names the class", async () => {
    const providers = await readViews();
    const broken = providers.find((entry) => entry.name === "broken");
    expect(broken?.observedFields).toEqual([]);
    const human = await runHuman(providers);
    expect(human).toContain("broken: provider-outage (malformed: unknown_shape)");
    expect(human).toContain("observed: none");
  });

  test("the human observed line names every met field", async () => {
    const providers = await readViews({
      overrides: {
        "https://broken.example/balance": {
          status: 200,
          bodyText: fixture("malformed/deepseek-partial-shape.json"),
        },
      },
    });
    const human = await runHuman(providers);
    expect(human).toContain(
      "observed: balance_infos, balance_infos[].currency, balance_infos[].total_balance, is_available",
    );
  });

  test("a non-object body also renders observed: none", async () => {
    const providers = await readViews({
      overrides: {
        "https://broken.example/balance": {
          status: 200,
          bodyText: fixture("malformed/non-object.json"),
        },
      },
    });
    const human = await runHuman(providers);
    expect(human).toContain("observed: none");
    const broken = providers.find((entry) => entry.name === "broken");
    expect("observedFields" in (broken ?? {})).toBe(false);
  });

  test("a transport outage is visually distinct from a malformed shape", async () => {
    const providers = await readViews({
      overrides: { "https://broken.example/balance": "throw" },
    });
    const human = await runHuman(providers);
    expect(human).toContain("broken: provider-outage (transport failure)");
    expect(human).not.toContain("unknown_shape");
    expect(human).not.toContain("observed:");
  });
});

describe("TC-WVIEW-003 one indented line per limit in UTC ISO-8601", () => {
  test("the clear coding-plan view prints type, percentage, and ISO reset", async () => {
    const providers = await readViews({
      overrides: {
        "https://coding-plan.example/quota": {
          status: 200,
          bodyText: fixture("coding-plan/live-clear.json"),
        },
      },
    });
    const human = await runHuman(providers);
    expect(human).toContain("coding-plan: clear (3 limits: 2 token, 1 count)");
    expect(human).toContain("  TIME_LIMIT 0% reset 2023-11-14T23:13:20.000Z");
    expect(human).toContain("  TOKENS_LIMIT 61% reset 2023-11-14T23:13:20.000Z");
    expect(human).toContain("  TOKENS_LIMIT 12% reset 2023-11-14T22:23:20.000Z");
    expect(human).not.toContain("1700003600000");
    expect(human).not.toContain("+01:00");
  });

  test("a limit with no reset renders none", async () => {
    const providers = await readViews({
      overrides: {
        "https://coding-plan.example/quota": {
          status: 200,
          bodyText: JSON.stringify({
            code: 200,
            success: true,
            data: { limits: [{ type: "TOKENS_LIMIT", percentage: 12 }] },
          }),
        },
      },
    });
    const human = await runHuman(providers);
    expect(human).toContain("  TOKENS_LIMIT 12% reset none");
  });
});

describe("TC-WVIEW-005 delivered view states stay unchanged", () => {
  test("a stale view keeps exactly its seven keys", async () => {
    const providers = await readViews({ observedAtMs: NOW - 1_200_000 });
    const stale = providers.find((entry) => entry.name === "deepseek");
    expect(stale?.condition).toBe("watch-stale");
    expect(Object.keys(stale ?? {})).toEqual([
      "name",
      "condition",
      "source",
      "checkedAt",
      "observedAt",
      "ageSeconds",
      "maxAgeSeconds",
    ]);
  });

  test("credential-missing and credential-rejected views carry no new member", async () => {
    const missing = await readViews({ resolvable: false });
    for (const view of missing) {
      expect(view.condition).toBe("credential-missing");
      expect("limits" in view).toBe(false);
      expect("observedFields" in view).toBe(false);
    }
    const rejected = await readViews({
      overrides: {
        "https://deepseek.example/balance": { status: 401, bodyText: "" },
        "https://coding-plan.example/quota": { status: 401, bodyText: "" },
        "https://broken.example/balance": { status: 401, bodyText: "" },
      },
    });
    for (const view of rejected) {
      expect(view.condition).toBe("credential-rejected");
      expect("limits" in view).toBe(false);
      expect("observedFields" in view).toBe(false);
    }
  });
});
