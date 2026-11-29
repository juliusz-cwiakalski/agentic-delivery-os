/**
 * GH-419 TC-WPARK-001/002 — the complete Appendix B truth table with park
 * bounds asserted on every row, the millisecond boundary around a reset, and
 * the same table through the delivered core evaluation.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ProviderWatchNormalization } from "../../packages/core/src/contracts/index";
import { normalizeCodingPlanWindows } from "../../packages/adapters/src/provider-quota/index";
import {
  evaluateQuotaResponse,
  evaluateQuotaSnapshot,
  normalizeQuotaEnvelopeResult,
} from "../../packages/core/src/provider/quota";

const ROOT = process.cwd();
const NOW = 1_700_000_000_000;

const fixture = (relative: string): string =>
  readFileSync(join(ROOT, "tests/fixtures/provider/watch", relative), "utf8");

const body = (value: unknown): string => JSON.stringify(value);

const watch = (bodyText: string, nowMs = NOW): ProviderWatchNormalization =>
  normalizeCodingPlanWindows({ status: 200, bodyText, nowMs, thresholdPercent: 100 });

const crossed = (percentage: number, reset?: number | null) => ({
  type: "TOKENS_LIMIT",
  percentage,
  ...(reset === undefined ? {} : { nextResetTime: reset }),
});

const envelopeOf = (limits: unknown[]) =>
  body({ code: 200, msg: "ok", success: true, data: { limits } });

type Row = {
  readonly name: string;
  readonly bodyText: string;
  readonly expected: "clear" | "parked" | "failed";
  readonly expiresAtMs?: number;
};

const rows: readonly Row[] = [
  { name: "empty crossed set", bodyText: fixture("coding-plan/live-clear.json"), expected: "clear" },
  {
    name: "one crossed with one future reset",
    bodyText: fixture("coding-plan/live-crossed-single.json"),
    expected: "parked",
    expiresAtMs: NOW + 600_000,
  },
  {
    name: "two crossed with two future resets",
    bodyText: fixture("coding-plan/live-two-crossed.json"),
    expected: "parked",
    expiresAtMs: NOW + 600_000,
  },
  {
    name: "all crossed resets past and valid",
    bodyText: fixture("coding-plan/live-all-past.json"),
    expected: "clear",
  },
  {
    name: "mixed past and absent",
    bodyText: fixture("coding-plan/live-mixed-past-absent.json"),
    expected: "failed",
  },
  {
    name: "reset exactly equal to now",
    bodyText: fixture("coding-plan/live-reset-equals-now.json"),
    expected: "clear",
  },
  {
    name: "one past and one future",
    bodyText: fixture("coding-plan/live-past-and-future.json"),
    expected: "parked",
    expiresAtMs: NOW + 600_000,
  },
];

describe("TC-WPARK-001 the Appendix B truth table", () => {
  test("every row reaches its verdict", () => {
    for (const row of rows) {
      const result = watch(row.bodyText);
      expect(result.status, row.name).toBe(row.expected);
    }
  });

  test("every park carries a strictly future expiry and the ceiling wait", () => {
    for (const row of rows) {
      const result = watch(row.bodyText);
      if (result.status !== "parked") continue;
      expect(result.expiresAtMs, row.name).toBeGreaterThan(NOW);
      expect(result.waitSeconds, row.name).toBe(
        Math.ceil((result.expiresAtMs - NOW) / 1_000),
      );
      expect(result.expiresAtMs, row.name).toBe(row.expiresAtMs as number);
    }
  });

  test("no clear or failed row carries an expiry", () => {
    for (const row of rows) {
      const result = watch(row.bodyText);
      if (result.status === "clear" || result.status === "failed") {
        expect("expiresAtMs" in result, row.name).toBe(false);
      }
    }
  });

  test("the mixed row fails provider.quota.exceeded with reset_missing", () => {
    const mixed = watch(fixture("coding-plan/live-mixed-past-absent.json"));
    expect(mixed.status).toBe("failed");
    if (mixed.status !== "failed") return;
    expect(mixed.errorCode).toBe("provider.quota.exceeded");
    expect(mixed.announcementCode).toBe("provider.quota.reset_missing");
    expect(mixed.failureClass).toBe("reset_missing");
  });

  test("the table is non-vacuous and names every verdict class", () => {
    const classes = new Set(rows.map((row) => row.expected));
    expect(classes.size).toBe(3);
    expect(rows.every((row) => row.bodyText.length > 0)).toBe(true);
  });

  test("the same table through the delivered core evaluation", () => {
    for (const row of rows) {
      const normalized = normalizeQuotaEnvelopeResult({ status: 200, bodyText: row.bodyText });
      if (!("limits" in normalized)) throw new Error(`${row.name}: core normalization failed`);
      const core = evaluateQuotaSnapshot(normalized, 100, NOW);
      expect(core.status, row.name).toBe(row.expected);
      if (core.status === "parked") {
        expect(core.expiresAtMs, row.name).toBe(row.expiresAtMs as number);
      }
    }
  });

  test("two injected instants flip a reset between parked and past", () => {
    const bodyText = fixture("coding-plan/live-crossed-single.json");
    const early = watch(bodyText, NOW);
    const late = watch(bodyText, NOW + 600_001);
    expect(early.status).toBe("parked");
    expect(late.status).toBe("clear");
  });
});

describe("TC-WPARK-002 the park arithmetic at the millisecond boundary", () => {
  const singleAt = (reset: number) => envelopeOf([crossed(100, reset)]);

  test("the wait is the ceiling of the millisecond difference", () => {
    const cells: readonly [number, number][] = [
      [1, 1],
      [1_000, 1],
      [1_001, 2],
      [600_000, 600],
    ];
    for (const [offset, expected] of cells) {
      const result = watch(singleAt(NOW + offset));
      expect(result.status, String(offset)).toBe("parked");
      if (result.status !== "parked") continue;
      expect(result.waitSeconds, String(offset)).toBe(expected);
      expect(result.expiresAtMs, String(offset)).toBe(NOW + offset);
    }
  });

  test("nowMs itself is past; one millisecond in the future parks", () => {
    expect(watch(singleAt(NOW)).status).toBe("clear");
    const smallest = watch(singleAt(NOW + 1));
    expect(smallest.status).toBe("parked");
    if (smallest.status !== "parked") return;
    expect(smallest.expiresAtMs).toBeGreaterThan(NOW);
    expect(smallest.waitSeconds).toBe(1);
  });

  test("one millisecond in the past cannot park", () => {
    expect(watch(singleAt(NOW - 1)).status).toBe("clear");
  });

  test("the same four numbers hold on the delivered core evaluation", () => {
    for (const [offset, expected] of [
      [1, 1],
      [1_000, 1],
      [1_001, 2],
      [600_000, 600],
    ] as const) {
      const normalized = normalizeQuotaEnvelopeResult({
        status: 200,
        bodyText: singleAt(NOW + offset),
      });
      if (!("limits" in normalized)) throw new Error("core normalization failed");
      const core = evaluateQuotaSnapshot(normalized, 100, NOW);
      expect(core.status, String(offset)).toBe("parked");
      if (core.status !== "parked") continue;
      expect(core.waitSeconds, String(offset)).toBe(expected);
    }
  });

  test("the delivered evaluateQuotaResponse agrees on the equality boundary", () => {
    expect(evaluateQuotaResponse({ status: 200, bodyText: singleAt(NOW) }, 100, NOW).status).toBe(
      "clear",
    );
  });
});
