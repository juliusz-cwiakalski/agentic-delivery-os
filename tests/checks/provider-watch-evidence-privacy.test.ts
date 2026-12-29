/**
 * GH-419 TC-WHERM-003 — a malformed or healthy watch read cannot leak the body
 * it failed to parse: no credential value, authorization header shape, or raw
 * vendor value appears in a snapshot, source, view, observed field, golden, or
 * committed fixture.
 */
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  CODING_PLAN_DOCUMENTED_FIELDS,
  createProviderWatchMappings,
  DEEPSEEK_DOCUMENTED_FIELDS,
} from "../../packages/adapters/src/provider-quota/index";
import type {
  CredentialPort,
  ProviderConfiguration,
  ProviderWatchTarget,
  QuotaTransport,
} from "../../packages/core/src/contracts/index";
import { createProviderWatchStatus } from "../../packages/core/src/provider/quota";

const ROOT = process.cwd();
const NOW = 1_700_000_000_000;
const CANARY = "CANARY-WATCH-451-SECRET";

const body = (value: unknown): string => JSON.stringify(value);

const filesUnder = (relative: string): string[] => {
  const absolute = join(ROOT, relative);
  const entries = readdirSync(absolute, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const child = `${relative}/${entry.name}`;
    if (entry.isDirectory()) files.push(...filesUnder(child));
    else files.push(child);
  }
  return files;
};

const forbidden = (text: string): string[] => {
  const failures: string[] = [];
  if (text.includes(CANARY)) failures.push("canary");
  if (/authorization/iu.test(text)) failures.push("authorization");
  if (/bearer /iu.test(text)) failures.push("bearer");
  return failures;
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
};

const credentials: ProviderConfiguration["credentials"] = {
  ds: { sourceKey: { style: "literal", name: "DS_KEY" } },
  cp: { sourceKey: { style: "literal", name: "CP_KEY" } },
};

const healthyDeepseek = body({
  is_available: true,
  balance_infos: [{ currency: "USD", total_balance: "12.50" }],
  authorization: `Bearer ${CANARY}`,
});

const healthyCodingPlan = body({
  code: 200,
  msg: CANARY,
  success: true,
  authorization: `Bearer ${CANARY}`,
  data: { limits: [{ type: "TOKENS_LIMIT", percentage: 12 }] },
});

const malformedDeepseek = body({
  is_available: true,
  balance_infos: [{ currency: "USD", total_balance: CANARY }],
});

const malformedCodingPlan = body({
  code: 200,
  success: true,
  data: { limits: [{ type: "TOKENS_LIMIT", percentage: CANARY }] },
});

const mappings = createProviderWatchMappings();

describe("TC-WHERM-003 mapped evidence is secret-free", () => {
  test("a canary in a value never enters the normalization", () => {
    for (const [mapping, bodyText, allowlist] of [
      ["deepseek-balance", malformedDeepseek, DEEPSEEK_DOCUMENTED_FIELDS],
      ["coding-plan-windows", malformedCodingPlan, CODING_PLAN_DOCUMENTED_FIELDS],
    ] as const) {
      const result = mappings.normalize({
        mapping,
        bodyText,
        status: 200,
        nowMs: NOW,
        floor: 5,
        thresholdPercent: 100,
      });
      const serialized = JSON.stringify(result);
      expect(forbidden(serialized), mapping).toEqual([]);
      if (result.status === "failed" && result.observedFields !== undefined) {
        for (const name of result.observedFields) {
          expect((allowlist as readonly string[]).includes(name), `${mapping}: ${name}`).toBe(true);
        }
      }
    }
  });

  test("a canary in a vendor message or header-shaped field never surfaces", () => {
    for (const [mapping, bodyText] of [
      ["deepseek-balance", healthyDeepseek],
      ["coding-plan-windows", healthyCodingPlan],
    ] as const) {
      const result = mappings.normalize({
        mapping,
        bodyText,
        status: 200,
        nowMs: NOW,
        floor: 5,
        thresholdPercent: 100,
      });
      expect(result.status, mapping).toBe("clear");
      expect(forbidden(JSON.stringify(result)), mapping).toEqual([]);
      if (result.status === "clear") {
        expect(forbidden(JSON.stringify(result.snapshot)), mapping).toEqual([]);
      }
    }
  });

  test("the reader surfaces no canary in any view, source, or observed field", async () => {
    const bodies: Readonly<Record<string, string>> = {
      "https://deepseek.example/balance": healthyDeepseek,
      "https://coding-plan.example/quota": malformedCodingPlan,
    };
    const credentialPort: CredentialPort = {
      resolve: () => ({ ok: true, material: { value: CANARY } }),
    };
    const transport: QuotaTransport = {
      send: async (request) => ({
        status: 200,
        bodyText: bodies[request.endpoint] ?? "",
      }),
    };
    const result = await createProviderWatchStatus({
      clock: { nowMs: () => NOW },
      credentialPort,
      transport,
      mappings,
    }).status({ targets, credentials });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(forbidden(JSON.stringify(result))).toEqual([]);
    const broken = result.providers.find((view) => view.name === "coding-plan");
    expect(broken?.condition).toBe("provider-outage");
    expect(broken?.source).toBe("malformed: limit_shape_invalid");
    expect(broken?.observedFields).toEqual([
      "code",
      "data",
      "data.limits",
      "data.limits[].percentage",
      "data.limits[].type",
      "success",
    ]);
  });

  test("GH-420 below-floor failure evidence carries no canary or authorization shape", () => {
    const below = mappings.normalize({
      mapping: "deepseek-balance",
      bodyText: healthyDeepseek,
      status: 200,
      nowMs: NOW,
      floor: 20,
      currency: "USD",
    });
    expect(below.status).toBe("failed");
    if (below.status !== "failed") return;
    expect(below.failureClass).toBe("below-floor:top-up");
    expect(below.balance).toBe(12.5);
    expect(below.basis).toBe("USD");
    expect(below.floor).toBe(20);
    expect(below.sourceSummary).toBe("balance 12.50 USD vs floor 20.00");
    expect(forbidden(JSON.stringify(below))).toEqual([]);
  });

  test("the goldens carry no canary and no authorization shape", () => {
    for (const relative of [
      "tests/fixtures/provider/profile/golden/watch-status.json",
      "tests/fixtures/provider/profile/golden/watch-status.txt",
    ]) {
      expect(forbidden(readFileSync(join(ROOT, relative), "utf8")), relative).toEqual([]);
    }
  });

  test("every committed watch fixture is neutral", () => {
    for (const relative of filesUnder("tests/fixtures/provider/watch")) {
      expect(forbidden(readFileSync(join(ROOT, relative), "utf8")), relative).toEqual([]);
    }
  });
});
