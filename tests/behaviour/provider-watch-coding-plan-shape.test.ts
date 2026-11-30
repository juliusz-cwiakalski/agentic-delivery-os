/**
 * GH-419 TC-WSHAPE-010..014 — the live coding-plan envelope: the delivered
 * `provider quota` gate, every limit carried as evidence, `TIME_LIMIT` inert,
 * the entry/reset typing rules, and count-limit evidence.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ProviderWatchNormalization } from "../../packages/core/src/contracts/index";
import { normalizeCodingPlanWindows } from "../../packages/adapters/src/provider-quota/index";

const ROOT = process.cwd();
const NOW = 1_700_000_000_000;

const fixture = (relative: string): string =>
  readFileSync(join(ROOT, "tests/fixtures/provider/watch", relative), "utf8");

const body = (value: unknown): string => JSON.stringify(value);

const normalize = (
  bodyText: string,
  options: { readonly thresholdPercent?: number; readonly inline?: boolean } = {},
): ProviderWatchNormalization =>
  normalizeCodingPlanWindows({
    status: 200,
    bodyText: options.inline === true ? bodyText : fixture(bodyText),
    nowMs: NOW,
    ...(options.thresholdPercent === undefined
      ? {}
      : { thresholdPercent: options.thresholdPercent }),
  });

const clearSnapshot = (result: ProviderWatchNormalization) => {
  if (result.status !== "clear") throw new Error(`expected clear, got ${result.status}`);
  return result.snapshot;
};

const failure = (result: ProviderWatchNormalization) => {
  if (result.status !== "failed") throw new Error(`expected failed, got ${result.status}`);
  return result;
};

const limit = (overrides: Readonly<Record<string, unknown>> = {}) => ({
  type: "TOKENS_LIMIT",
  unit: "tokens",
  number: 100000,
  percentage: 12,
  ...overrides,
});

const envelopeOf = (limits: unknown[]) =>
  body({ code: 200, msg: "ok", success: true, data: { limits } });

describe("TC-WSHAPE-010 the live clear shape carries every limit", () => {
  test("the snapshot limits are the declared entries with integer percentages", () => {
    const snapshot = clearSnapshot(normalize("coding-plan/live-clear.json"));
    expect(snapshot.mapping).toBe("coding-plan-windows");
    expect(snapshot.limits).toEqual([
      { type: "TIME_LIMIT", percentage: 0, resetEpochMs: 1700003600000 },
      { type: "TOKENS_LIMIT", percentage: 61, resetEpochMs: 1700003600000 },
      { type: "TOKENS_LIMIT", percentage: 12, resetEpochMs: 1700000600000 },
    ]);
  });

  test("the summary names both limit counts and the snapshot carries no vendor key", () => {
    const snapshot = clearSnapshot(normalize("coding-plan/live-clear.json"));
    expect(snapshot.sourceSummary).toBe("3 limits: 2 token, 1 count");
    const serialized = JSON.stringify(snapshot);
    for (const vendorToken of ["data.limits", "nextResetTime", "usedPercent", "success", "msg"]) {
      expect(serialized, vendorToken).not.toContain(vendorToken);
    }
  });
});

describe("TC-WSHAPE-011 a count limit at the threshold creates no park and is evidenced", () => {
  test("a count limit at 100 beside clear tokens stays clear", () => {
    const result = normalize(
      envelopeOf([
        { type: "TIME_LIMIT", percentage: 100, nextResetTime: NOW + 3_600_000 },
        limit({ percentage: 61 }),
        limit({ percentage: 12 }),
      ]),
      { inline: true, thresholdPercent: 100 },
    );
    expect(result.status).toBe("clear");
    if (result.status !== "clear") return;
    expect(result.snapshot.limits[0]).toEqual({
      type: "TIME_LIMIT",
      percentage: 100,
      resetEpochMs: NOW + 3_600_000,
    });
  });

  test("a count limit alone never parks", () => {
    const result = normalize(
      envelopeOf([{ type: "TIME_LIMIT", percentage: 100, nextResetTime: NOW + 3_600_000 }]),
      { inline: true, thresholdPercent: 100 },
    );
    expect(result.status).toBe("clear");
    if (result.status !== "clear") return;
    expect(result.snapshot.limits).toHaveLength(1);
  });

  test("the token threshold is inclusive at the configured value", () => {
    expect(
      normalize(envelopeOf([limit({ percentage: 99 })]), {
        inline: true,
        thresholdPercent: 100,
      }).status,
    ).toBe("clear");
    const parked = normalize(
      envelopeOf([limit({ percentage: 100, nextResetTime: NOW + 60_000 })]),
      { inline: true, thresholdPercent: 100 },
    );
    expect(parked.status).toBe("parked");
  });
});

describe("TC-WSHAPE-012 the envelope gate and the empty snapshot", () => {
  const malformedBodies: readonly [string, unknown][] = [
    ["code 500", { code: 500, success: true, data: { limits: [] } }],
    ["string code", { code: "200", success: true, data: { limits: [] } }],
    ["success false", { code: 200, success: false, data: { limits: [] } }],
    ["success absent", { code: 200, data: { limits: [] } }],
    ["data absent", { code: 200, success: true }],
    ["data array", { code: 200, success: true, data: [] }],
    ["limits absent", { code: 200, success: true, data: {} }],
    ["limits object", { code: 200, success: true, data: { limits: {} } }],
  ];

  for (const [label, value] of malformedBodies) {
    test(`${label} is malformed, never clear`, () => {
      const result = failure(normalize(body(value), { inline: true }));
      expect(result.announcementCode).toBe("provider.quota.malformed");
      expect(result.errorCode).toBe("provider.outage");
    });
  }

  test("the met list for an empty data object names code, data, and success", () => {
    const result = failure(
      normalize(body({ code: 200, success: true, data: {} }), { inline: true }),
    );
    expect(result.observedFields).toEqual(["code", "data", "success"]);
  });

  test("the committed partial and non-array fixtures are malformed", () => {
    for (const relative of [
      "malformed/coding-plan-partial.json",
      "malformed/coding-plan-limits-nonarray.json",
    ]) {
      expect(failure(normalize(relative)).announcementCode, relative).toBe(
        "provider.quota.malformed",
      );
    }
  });

  test("an empty limits array is a valid clear snapshot with zero limits", () => {
    const snapshot = clearSnapshot(normalize("coding-plan/live-empty-limits.json"));
    expect(snapshot.limits).toEqual([]);
    expect(snapshot.sourceSummary).toBe("0 limits: 0 token, 0 count");
  });

  test("401/403 stay credential classes and other non-200 stays the HTTP outage", () => {
    for (const status of [401, 403]) {
      const result = normalizeCodingPlanWindows({ status, bodyText: "", nowMs: NOW });
      expect(result.status === "failed" && result.errorCode).toBe("provider.auth.rejected");
    }
    const outage = normalizeCodingPlanWindows({ status: 500, bodyText: "", nowMs: NOW });
    expect(outage.status === "failed" && outage.errorCode).toBe("provider.outage");
    expect(outage.status === "failed" && outage.announcementCode).toBe("provider.quota.http_error");
  });
});

describe("TC-WSHAPE-013 limit-entry validation and reset typing", () => {
  const invalidEntries: readonly [string, unknown][] = [
    ["string element", "TOKENS_LIMIT"],
    ["numeric type", limit({ type: 200 })],
    ["absent type", limit({ type: undefined })],
    ["string percentage", limit({ percentage: "61" })],
    ["fractional percentage", limit({ percentage: 61.5 })],
    ["negative percentage", limit({ percentage: -1 })],
    ["absent percentage", limit({ percentage: undefined })],
  ];

  for (const [label, entry] of invalidEntries) {
    test(`${label} is malformed, never clear or parked`, () => {
      const result = failure(normalize(envelopeOf([entry]), { inline: true }));
      expect(result.announcementCode).toBe("provider.quota.malformed");
      expect(result.status).not.toBe("parked");
    });
  }

  test("a null reset means no reset and follows the truth table", () => {
    const crossed = failure(
      normalize(envelopeOf([limit({ percentage: 100, nextResetTime: null })]), {
        inline: true,
        thresholdPercent: 100,
      }),
    );
    expect(crossed.errorCode).toBe("provider.quota.exceeded");
    expect(crossed.announcementCode).toBe("provider.quota.reset_missing");
    const clear = clearSnapshot(
      normalize(envelopeOf([limit({ percentage: 12, nextResetTime: null })]), {
        inline: true,
        thresholdPercent: 100,
      }),
    );
    expect("resetEpochMs" in (clear.limits[0] ?? {})).toBe(false);
  });

  test("a present non-numeric reset is malformed regardless of threshold", () => {
    for (const percentage of [100, 12]) {
      const result = failure(
        normalize(envelopeOf([limit({ percentage, nextResetTime: "soon" })]), {
          inline: true,
          thresholdPercent: 100,
        }),
      );
      expect(result.announcementCode, String(percentage)).toBe("provider.quota.malformed");
      expect(result.announcementCode, String(percentage)).not.toBe("provider.quota.reset_missing");
      expect(result.status, String(percentage)).not.toBe("parked");
      expect(result.observedFields ?? [], String(percentage)).toContain(
        "data.limits[].nextResetTime",
      );
    }
  });

  test("the committed non-numeric reset fixture is malformed", () => {
    const result = failure(normalize("malformed/coding-plan-reset-non-numeric.json"));
    expect(result.announcementCode).toBe("provider.quota.malformed");
    expect("observedFields" in result).toBe(true);
  });

  test("a malformed entry carries no snapshot and normalizes identically twice", () => {
    const bodyText = envelopeOf([limit({ percentage: "61" })]);
    const first = normalize(bodyText, { inline: true });
    const second = normalize(bodyText, { inline: true });
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
    expect("snapshot" in first).toBe(false);
  });
});

describe("TC-WSHAPE-014 count limits are carried and inert", () => {
  test("the count entry survives beside the token entries", () => {
    const snapshot = clearSnapshot(normalize("coding-plan/live-clear.json"));
    expect(snapshot.limits.filter((entry) => entry.type === "TIME_LIMIT")).toHaveLength(1);
  });

  test("removing the count limit changes evidence only, not the token verdict", () => {
    const withCount = normalize("coding-plan/live-two-crossed.json", { thresholdPercent: 100 });
    const withoutCount = normalize(
      envelopeOf([
        limit({ percentage: 100, nextResetTime: NOW + 3_600_000 }),
        limit({ percentage: 100, nextResetTime: NOW + 600_000 }),
      ]),
      { inline: true, thresholdPercent: 100 },
    );
    expect(withCount.status).toBe("parked");
    expect(withoutCount.status).toBe("parked");
    if (withCount.status !== "parked" || withoutCount.status !== "parked") return;
    expect(withoutCount.expiresAtMs).toBe(withCount.expiresAtMs);
  });

  test("a percentage above 100 is accepted and still never parks as a count", () => {
    const result = normalize(
      envelopeOf([{ type: "TIME_LIMIT", percentage: 150, nextResetTime: NOW + 60_000 }]),
      { inline: true, thresholdPercent: 100 },
    );
    expect(result.status).toBe("clear");
  });
});

describe("TC-WSHAPE-017 extra coding-plan fields are ignored", () => {
  test("the snapshot is byte-identical to the documented fixture", () => {
    const documented = normalize("coding-plan/live-clear.json");
    const extra = normalize("coding-plan/live-extra-fields.json");
    expect(documented.status).toBe("clear");
    expect(extra.status).toBe("clear");
    if (documented.status !== "clear" || extra.status !== "clear") return;
    expect(JSON.stringify(extra.snapshot)).toBe(JSON.stringify(documented.snapshot));
    const serialized = JSON.stringify(extra.snapshot);
    for (const key of ["traceId", "remaining", '"id"']) {
      expect(serialized, key).not.toContain(key);
    }
  });
});
