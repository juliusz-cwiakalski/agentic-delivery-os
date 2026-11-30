/**
 * GH-419 TC-WPARITY-001..003 — the coding-plan watch mapping and the delivered
 * `provider quota` path agree on token verdict and park expiry over the same
 * committed fixtures at the same threshold and instant, including the shared
 * malformed-reset classification.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type {
  ProviderWatchNormalization,
  QuotaEvaluation,
} from "../../packages/core/src/contracts/index";
import { normalizeCodingPlanWindows } from "../../packages/adapters/src/provider-quota/index";
import {
  evaluateQuotaResponse,
  evaluateQuotaSnapshot,
  normalizeQuotaEnvelopeResult,
} from "../../packages/core/src/provider/quota";

const ROOT = process.cwd();
const NOW = 1_700_000_000_000;
const THRESHOLD = 100;

const fixture = (relative: string): string =>
  readFileSync(join(ROOT, "tests/fixtures/provider/watch", relative), "utf8");

const body = (value: unknown): string => JSON.stringify(value);

const watch = (bodyText: string): ProviderWatchNormalization =>
  normalizeCodingPlanWindows({
    status: 200,
    bodyText,
    nowMs: NOW,
    thresholdPercent: THRESHOLD,
  });

const core = (bodyText: string): QuotaEvaluation => {
  const normalized = normalizeQuotaEnvelopeResult({ status: 200, bodyText });
  if (!("limits" in normalized)) throw new Error("core normalization failed");
  return evaluateQuotaSnapshot(normalized, THRESHOLD, NOW);
};

const watchTuple = (result: ProviderWatchNormalization) =>
  result.status === "failed"
    ? {
        status: "failed",
        errorCode: result.errorCode,
        announcementCode: result.announcementCode,
        failureClass: result.failureClass,
      }
    : result.status === "parked"
      ? { status: "parked", expiresAtMs: result.expiresAtMs, waitSeconds: result.waitSeconds }
      : { status: "clear" };

const coreTuple = (result: QuotaEvaluation) =>
  result.status === "failed"
    ? {
        status: "failed",
        errorCode: result.errorCode,
        announcementCode: result.announcementCode,
        failureClass: result.failureClass,
      }
    : result.status === "parked"
      ? { status: "parked", expiresAtMs: result.expiresAtMs, waitSeconds: result.waitSeconds }
      : { status: "clear" };

const sharedFixtures = [
  "coding-plan/live-clear.json",
  "coding-plan/live-crossed-single.json",
  "coding-plan/live-two-crossed.json",
  "coding-plan/live-past-and-future.json",
  "coding-plan/live-empty-limits.json",
] as const;

describe("TC-WPARITY-001 identical token verdicts and park expiries", () => {
  test("every shared fixture yields equal tuples", () => {
    let clear = 0;
    let parked = 0;
    for (const relative of sharedFixtures) {
      const left = watch(fixture(relative));
      const right = core(fixture(relative));
      expect(watchTuple(left), relative).toEqual(coreTuple(right));
      if (left.status === "clear") clear += 1;
      if (left.status === "parked") parked += 1;
    }
    expect(clear).toBeGreaterThan(0);
    expect(parked).toBeGreaterThan(0);
  });

  test("no fixture yields a clear-versus-failed or clear-versus-parked asymmetry", () => {
    for (const relative of sharedFixtures) {
      const left = watch(fixture(relative)).status;
      const right = core(fixture(relative)).status;
      if (left === "clear") expect(right, relative).toBe("clear");
      if (right === "clear") expect(left, relative).toBe("clear");
    }
  });

  test("the watch and core snapshots carry the same limit entries", () => {
    // Code truth: the delivered `provider quota` normalizer also carries every
    // limit type, count limits included, so the watch snapshot is not a
    // superset. The parity requirement is agreement, which this asserts.
    const result = watch(fixture("coding-plan/live-clear.json"));
    if (result.status !== "clear") throw new Error("expected clear");
    const normalized = normalizeQuotaEnvelopeResult({
      status: 200,
      bodyText: fixture("coding-plan/live-clear.json"),
    });
    if (!("limits" in normalized)) throw new Error("core normalization failed");
    expect(result.snapshot.limits).toEqual(normalized.limits);
    expect(result.snapshot.limits.some((limit) => limit.type === "TIME_LIMIT")).toBe(true);
    expect(normalized.limits.some((limit) => limit.type === "TIME_LIMIT")).toBe(true);
  });

  test("the same threshold reaches both sides", () => {
    const bodyText = body({
      code: 200,
      success: true,
      data: { limits: [{ type: "TOKENS_LIMIT", percentage: 100, nextResetTime: NOW + 60_000 }] },
    });
    expect(watch(bodyText).status).toBe("parked");
    expect(core(bodyText).status).toBe("parked");
  });
});

describe("TC-WPARITY-002 the shared past-reset arms agree", () => {
  test("all-past clears on both paths and neither carries an expiry", () => {
    const bodyText = fixture("coding-plan/live-all-past.json");
    const left = watch(bodyText);
    const right = core(bodyText);
    expect(left.status).toBe("clear");
    expect(right.status).toBe("clear");
    expect("expiresAtMs" in left).toBe(false);
    expect("expiresAtMs" in right).toBe(false);
  });

  test("mixed past/absent fails reset_missing on both paths", () => {
    const bodyText = fixture("coding-plan/live-mixed-past-absent.json");
    const left = watch(bodyText);
    const right = core(bodyText);
    expect(watchTuple(left)).toEqual(coreTuple(right));
    expect(left.status).toBe("failed");
    expect(right.status).toBe("failed");
    if (left.status === "failed") {
      expect(left.errorCode).toBe("provider.quota.exceeded");
      expect(left.announcementCode).toBe("provider.quota.reset_missing");
      expect(left.failureClass).toBe("reset_missing");
    }
    if (right.status === "failed") {
      expect(right.errorCode).toBe("provider.quota.exceeded");
      expect(right.announcementCode).toBe("provider.quota.reset_missing");
      expect(right.failureClass).toBe("reset_missing");
    }
  });

  test("a reset equal to now clears on both paths", () => {
    const bodyText = fixture("coding-plan/live-reset-equals-now.json");
    expect(watch(bodyText).status).toBe("clear");
    expect(core(bodyText).status).toBe("clear");
  });

  test("the other delivered past-reset verdicts keep their meaning", () => {
    const mixedFuture = fixture("coding-plan/live-past-and-future.json");
    expect(watch(mixedFuture).status).toBe("parked");
    expect(core(mixedFuture).status).toBe("parked");
    const absent = body({
      code: 200,
      success: true,
      data: { limits: [{ type: "TOKENS_LIMIT", percentage: 100 }] },
    });
    const left = watch(absent);
    const right = core(absent);
    expect(watchTuple(left)).toEqual(coreTuple(right));
    expect(left.status).toBe("failed");
  });
});

describe("TC-WPARITY-003 a present non-numeric reset is malformed on both paths", () => {
  const nonNumeric = (percentage: number) =>
    body({
      code: 200,
      success: true,
      data: {
        limits: [{ type: "TOKENS_LIMIT", percentage, nextResetTime: "soon" }],
      },
    });

  test("both paths are malformed, neither parks, neither reports reset_missing", () => {
    for (const percentage of [100, 12]) {
      const bodyText = nonNumeric(percentage);
      const left = watch(bodyText);
      const right = evaluateQuotaResponse({ status: 200, bodyText }, THRESHOLD, NOW);
      expect(left.status, String(percentage)).toBe("failed");
      expect(right.status, String(percentage)).toBe("failed");
      if (left.status === "failed") {
        expect(left.announcementCode).toBe("provider.quota.malformed");
        expect(left.announcementCode).not.toBe("provider.quota.reset_missing");
        expect(left.errorCode).not.toBe("provider.quota.exceeded");
        expect(left.failureClass).toBe("reset_shape_invalid");
        expect("expiresAtMs" in left).toBe(false);
      }
      if (right.status === "failed") {
        expect(right.announcementCode).toBe("provider.quota.malformed");
        expect(right.announcementCode).not.toBe("provider.quota.reset_missing");
        expect(right.errorCode).not.toBe("provider.quota.exceeded");
        expect(right.failureClass).toBe("reset_malformed");
        expect("expiresAtMs" in right).toBe(false);
      }
    }
  });

  test("the committed non-numeric fixture is malformed on both paths", () => {
    const bodyText = fixture("malformed/coding-plan-reset-non-numeric.json");
    const left = watch(bodyText);
    const right = evaluateQuotaResponse({ status: 200, bodyText }, THRESHOLD, NOW);
    expect(left.status === "failed" && left.announcementCode).toBe("provider.quota.malformed");
    expect(right.status === "failed" && right.announcementCode).toBe("provider.quota.malformed");
  });
});
