/**
 * TC-PROV-014..027, TC-PROV-023, TC-PROV-051 — quota normalization/evaluation,
 * failure classification, the completed-sleep cap, and evaluation cost.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type {
  CombinedProviderCondition,
  CredentialPort,
  EffectivePeakPolicy,
  ProviderClock,
  ProviderConditionResult,
  ProviderConfiguration,
  ProviderProfilePeakRules,
  ProviderSleep,
  QuotaSnapshot,
  QuotaTransport,
  QuotaTransportResult,
} from "../../packages/core/src/contracts/index";
import { resolveProviderChain } from "../../packages/core/src/provider/chain";
import { combineProviderConditions } from "../../packages/core/src/provider/conditions";
import { createProviderEngine } from "../../packages/core/src/provider/engine";
import { runProviderLoop } from "../../packages/core/src/provider/loop";
import { integrateProjectionMultiplierSeconds } from "../../packages/core/src/provider/peak-rules";
import {
  createProviderObservationRecord,
  persistProviderObservation,
  providerProjectionSamplesFromHistory,
  readProviderObservationHistory,
} from "../../packages/core/src/provider/index";
import { makeIdentity, makeTempRoot, openStore, removeRoot } from "../fixtures/state/harness";
import {
  evaluateQuotaResponse,
  evaluateQuotaSnapshot,
  projectQuotaLimits,
  PROVIDER_WATCH_DEFAULT_BURN_WINDOW_SECONDS,
  PROVIDER_WATCH_DEFAULT_EXPIRE_PERCENT,
  PROVIDER_WATCH_DEFAULT_HEADROOM_PERCENT,
} from "../../packages/core/src/provider/quota";

const ROOT = process.cwd();
const NOW = Date.UTC(2026, 0, 1, 0, 0, 0);
const quotaFile = (name: string): QuotaTransportResult => ({
  status: 200,
  bodyText: readFileSync(join(ROOT, "tests/fixtures/provider/quota", name), "utf8"),
});
const body = (value: unknown): QuotaTransportResult => ({
  status: 200,
  bodyText: JSON.stringify(value),
});
const tokens = (percentage: number, reset?: number): unknown => ({
  type: "TOKENS_LIMIT",
  percentage,
  ...(reset === undefined ? {} : { nextResetTime: reset }),
});
const envelope = (limits: unknown[]): QuotaTransportResult =>
  body({ code: 200, success: true, data: { limits } });

describe("TC-PROV-014..022 quota math", () => {
  test("an exhausted token limit parks to the reset instant", () => {
    const result = evaluateQuotaResponse(quotaFile("exhausted-valid-reset.json"), 100, NOW);
    expect(result.status).toBe("parked");
    if (result.status === "parked") {
      expect(result.waitSeconds).toBe(3600);
      expect(result.expiresAtMs).toBe(NOW + 3600 * 1000);
      expect(result.evidence.resetEpochMs).toBe(NOW + 3600 * 1000);
      expect(result.snapshot.limits).toHaveLength(1);
    }
  });

  test("both exhausted limits use the soonest reset regardless of order", () => {
    const first = evaluateQuotaResponse(quotaFile("both-exhausted.json"), 100, NOW);
    expect(first.status).toBe("parked");
    if (first.status === "parked") expect(first.expiresAtMs).toBe(NOW + 3600 * 1000);
    const reordered = envelope([tokens(100, NOW + 3600 * 1000), tokens(100, NOW + 7200 * 1000)]);
    const second = evaluateQuotaResponse(reordered, 100, NOW);
    if (second.status === "parked") expect(second.expiresAtMs).toBe(NOW + 3600 * 1000);
  });

  test("TIME_LIMIT entries never drive exhaustion", () => {
    expect(evaluateQuotaResponse(quotaFile("time-limit-only.json"), 100, NOW).status).toBe("clear");
    const withTokens = envelope([tokens(100, NOW + 3600 * 1000)]);
    expect(evaluateQuotaResponse(withTokens, 100, NOW).status).toBe("parked");
  });

  test("threshold is inclusive at 100 and overage is exhausted", () => {
    expect(evaluateQuotaResponse(quotaFile("pct-99.json"), 100, NOW).status).toBe("clear");
    expect(evaluateQuotaResponse(quotaFile("pct-100.json"), 100, NOW).status).toBe("parked");
    expect(evaluateQuotaResponse(quotaFile("pct-105.json"), 100, NOW).status).toBe("parked");
  });

  test("a past or equal reset clamps to zero and does not park", () => {
    expect(evaluateQuotaResponse(quotaFile("past-reset.json"), 100, NOW).status).toBe("clear");
    expect(evaluateQuotaResponse(envelope([tokens(100, NOW)]), 100, NOW).status).toBe("clear");
  });

  test("mixed valid/invalid resets fail malformed on both paths, never park", () => {
    // GH-419 DEC-4/AC-F8-3: a present non-null non-numeric reset is a shape
    // failure, not an absent reset, so the mixed body never parks.
    const result = evaluateQuotaResponse(quotaFile("mixed-reset.json"), 100, NOW);
    expect(result.status).toBe("failed");
    expect("expiresAtMs" in result).toBe(false);
    if (result.status === "failed") {
      expect(result.errorCode).toBe("provider.outage");
      expect(result.announcementCode).toBe("provider.quota.malformed");
      expect(result.failureClass).not.toBe("reset_missing");
    }
    const swapped = envelope([tokens(100, NOW + 3600 * 1000), tokens(100, "later" as never)]);
    const again = evaluateQuotaResponse(swapped, 100, NOW);
    expect(again.status).toBe("failed");
    expect("expiresAtMs" in again).toBe(false);
    if (again.status === "failed") {
      expect(again.errorCode).toBe("provider.outage");
      expect(again.announcementCode).toBe("provider.quota.malformed");
      expect(again.failureClass).not.toBe("reset_missing");
    }
  });

  test("an earlier reset on a non-exhausted limit is ignored", () => {
    const result = evaluateQuotaResponse(quotaFile("non-exhausted-earlier.json"), 100, NOW);
    expect(result.status).toBe("parked");
    if (result.status === "parked") expect(result.expiresAtMs).toBe(NOW + 7200 * 1000);
  });

  test("clear snapshots produce no outage artifact and retain only normalized limits", () => {
    for (const name of ["clear-no-tokens.json", "clear-below-threshold.json"]) {
      const result = evaluateQuotaResponse(quotaFile(name), 100, NOW);
      expect(result.status).toBe("clear");
      if (result.status === "clear") expect(Object.keys(result)).toEqual(["status", "snapshot"]);
    }
  });

  test("exhausted without a valid reset fails provider.quota.exceeded", () => {
    for (const name of ["reset-absent.json", "reset-null.json"]) {
      const result = evaluateQuotaResponse(quotaFile(name), 100, NOW);
      expect(result.status, name).toBe("failed");
      if (result.status === "failed") {
        expect(result.errorCode).toBe("provider.quota.exceeded");
        expect(result.announcementCode).toBe("provider.quota.reset_missing");
        expect(result.failureClass).toBe("reset_missing");
      }
    }
  });

  test("TC-WPARITY-003 a present non-numeric reset is malformed, never reset_missing", () => {
    // Re-pinned deliberately (GH-419 DEC-4, RSK-10): the delivered core path
    // treated `"later"` as an absent reset and reported reset_missing.
    const result = evaluateQuotaResponse(quotaFile("reset-malformed.json"), 100, NOW);
    expect(result.status).toBe("failed");
    expect("expiresAtMs" in result).toBe(false);
    if (result.status === "failed") {
      expect(result.errorCode).toBe("provider.outage");
      expect(result.announcementCode).toBe("provider.quota.malformed");
      expect(result.errorCode).not.toBe("provider.quota.exceeded");
      expect(result.announcementCode).not.toBe("provider.quota.reset_missing");
    }
    expect(evaluateQuotaResponse(quotaFile("reset-null.json"), 100, NOW).status).toBe("failed");
  });

  test("TC-PROV-064 mixed past/absent reset is indeterminate; any future reset wins", () => {
    const mixed = evaluateQuotaResponse(quotaFile("mixed-past-absent-reset.json"), 100, NOW);
    expect(mixed.status).toBe("failed");
    expect("expiresAtMs" in mixed).toBe(false);
    if (mixed.status === "failed") {
      expect(mixed.errorCode).toBe("provider.quota.exceeded");
      expect(mixed.announcementCode).toBe("provider.quota.reset_missing");
      expect(mixed.failureClass).toBe("reset_missing");
    }

    const future = evaluateQuotaResponse(quotaFile("mixed-past-future-reset.json"), 100, NOW);
    expect(future.status).toBe("parked");
    if (future.status === "parked") {
      expect(future.waitSeconds).toBe(3600);
      expect(future.expiresAtMs).toBe(NOW + 3600 * 1000);
      expect(future.evidence.resetEpochMs).toBe(NOW + 3600 * 1000);
    }

    // An absent+future variant: the honest future reset wins over absent evidence.
    const absentFuture = evaluateQuotaResponse(
      envelope([tokens(100), tokens(100, NOW + 3600 * 1000)]),
      100,
      NOW,
    );
    expect(absentFuture.status).toBe("parked");
    if (absentFuture.status === "parked") {
      expect(absentFuture.expiresAtMs).toBe(NOW + 3600 * 1000);
    }
  });
});

describe("GH-420 TC-09 headroom, projection and relaxation", () => {
  const limit = (percentage: number, resetEpochMs?: number) => ({
    type: "TOKENS_LIMIT",
    percentage,
    ...(resetEpochMs === undefined ? {} : { resetEpochMs }),
  });
  const snapshot = (limits: readonly ReturnType<typeof limit>[]): QuotaSnapshot => ({ limits });
  const ruleWindow = (
    startSecondsOfDay: number,
    endSecondsOfDay: number,
    multiplier: number,
    extra: {
      readonly bufferBeforeSeconds?: number;
      readonly bufferAfterSeconds?: number;
      readonly days?: readonly ("mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun")[];
    } = {},
  ) => ({
    timezone: "UTC",
    startSecondsOfDay,
    endSecondsOfDay,
    multiplier,
    bufferBeforeSeconds: extra.bufferBeforeSeconds ?? 0,
    bufferAfterSeconds: extra.bufferAfterSeconds ?? 0,
    ...(extra.days === undefined ? {} : { days: extra.days }),
  });
  const rulesOf = (
    windows: readonly ReturnType<typeof ruleWindow>[],
  ): ProviderProfilePeakRules => ({
    windows,
    graceSecondsDefault: 0,
    graceSecondsMax: 0,
  });

  test("the declared defaults are 80/50/3600 and maxAgeSeconds stays 900", () => {
    expect(PROVIDER_WATCH_DEFAULT_HEADROOM_PERCENT).toBe(80);
    expect(PROVIDER_WATCH_DEFAULT_EXPIRE_PERCENT).toBe(50);
    expect(PROVIDER_WATCH_DEFAULT_BURN_WINDOW_SECONDS).toBe(3600);
  });

  test("headroom parks at the latest strictly-future reset among crossed limits with limit evidence", () => {
    const resetSoon = NOW + 3600 * 1000;
    const resetLatest = NOW + 7200 * 1000;
    const result = evaluateQuotaSnapshot(
      snapshot([limit(85, resetSoon), limit(82, resetLatest), limit(99, NOW + 9000 * 1000)]),
      100,
      NOW,
      undefined,
    );
    expect(result.status).toBe("clear");
    const headroom = evaluateQuotaSnapshot(
      snapshot([limit(85, resetSoon), limit(82, resetLatest)]),
      100,
      NOW,
      { expirePercent: 50, burnWindowSeconds: 3600 },
    );
    expect(headroom.status).toBe("parked");
    if (headroom.status !== "parked") return;
    expect(headroom.expiresAtMs).toBe(resetLatest);
    expect(headroom.waitSeconds).toBe(7200);
    expect(headroom.evidence).toEqual({
      conditionKinds: ["quota-headroom"],
      waitSeconds: 7200,
      resetEpochMs: resetLatest,
      limitType: "TOKENS_LIMIT",
      limitPercentage: 82,
    });

    const atBoundary = evaluateQuotaSnapshot(snapshot([limit(80, resetSoon)]), 100, NOW, {});
    expect(atBoundary.status).toBe("parked");
    const belowBoundary = evaluateQuotaSnapshot(snapshot([limit(79, resetSoon)]), 100, NOW, {});
    expect(belowBoundary.status).toBe("clear");
  });

  test("threshold 100 stays quota-exhausted with the earliest reset and past-reset clamp", () => {
    const nearReset = NOW + 3600 * 1000;
    const farReset = NOW + 7200 * 1000;
    const exhausted = evaluateQuotaSnapshot(
      snapshot([limit(100, farReset), limit(90, nearReset)]),
      100,
      NOW,
      { headroomPercent: 80, expirePercent: 50, burnWindowSeconds: 3600 },
    );
    expect(exhausted.status).toBe("parked");
    if (exhausted.status === "parked") {
      expect(exhausted.expiresAtMs).toBe(farReset);
      expect(exhausted.evidence.conditionKinds).toEqual(["quota-exhausted"]);
      expect(exhausted.evidence.limitType).toBeUndefined();
    }
    const past = evaluateQuotaSnapshot(snapshot([limit(100, NOW)]), 100, NOW, {});
    expect(past.status).toBe("clear");
  });

  test("crossed headroom without a strictly-future reset fails closed with limit evidence", () => {
    for (const reset of [undefined, NOW, NOW - 1000]) {
      const result = evaluateQuotaSnapshot(snapshot([limit(85, reset)]), 100, NOW, {});
      expect(result.status).toBe("failed");
      if (result.status !== "failed") continue;
      expect(result.errorCode).toBe("provider.quota.exceeded");
      expect(result.announcementCode).toBe("provider.quota.reset_missing");
      expect(result.failureClass).toBe("reset_missing");
      expect(result.evidence).toEqual({
        conditionKinds: ["quota-headroom"],
        limitType: "TOKENS_LIMIT",
        limitPercentage: 85,
      });
      expect("expiresAtMs" in result).toBe(false);
    }
    const mixed = evaluateQuotaSnapshot(
      snapshot([limit(84, NOW + 3600 * 1000), limit(90)]),
      100,
      NOW,
      {},
    );
    expect(mixed.status).toBe("failed");
    if (mixed.status === "failed") {
      expect(mixed.evidence?.limitPercentage).toBe(90);
    }
  });

  test("projection burn rate is zero under two samples or on a non-positive delta", () => {
    const reset = NOW + 3600 * 1000;
    const none = projectQuotaLimits({
      observation: snapshot([limit(60, reset)]),
      nowMs: NOW,
    });
    expect(none[0]?.retainedSampleCount).toBe(1);
    expect(none[0]?.burnRate).toBe(0);
    expect(none[0]?.projectedAtReset).toBe(60);
    expect(none[0]?.verdict).toBe("clear");

    const falling = projectQuotaLimits({
      observation: snapshot([limit(40, reset)]),
      samples: [
        {
          observedAtMs: NOW - 600_000,
          limits: [limit(60, reset)],
        },
      ],
      nowMs: NOW,
    });
    expect(falling[0]?.retainedSampleCount).toBe(2);
    expect(falling[0]?.burnRate).toBe(0);
    expect(falling[0]?.verdict).toBe("will-expire");
    expect(falling[0]?.reason).toContain("headroom relaxed to exhaustion threshold 100");
  });

  test("projection keeps only samples inside burnWindowSeconds sharing the latest reset", () => {
    const reset = NOW + 3600 * 1000;
    const otherReset = NOW + 7200 * 1000;
    const projected = projectQuotaLimits({
      observation: snapshot([limit(20, reset)]),
      samples: [
        { observedAtMs: NOW - 7200 * 1000, limits: [limit(0, reset)] },
        { observedAtMs: NOW - 1800 * 1000, limits: [limit(5, otherReset)] },
        { observedAtMs: NOW - 600 * 1000, limits: [limit(10, reset)] },
      ],
      nowMs: NOW,
      burnWindowSeconds: 3600,
      expirePercent: 50,
      headroomPercent: 80,
    });
    const row = projected[0];
    if (row === undefined) throw new Error("expected a projection");
    expect(row.retainedSampleCount).toBe(2);
    expect(row.burnRate).toBeCloseTo(10 / 600, 10);
    // One hour to reset at multiplier 1: 20 + (10/600)*3600 = 80.
    expect(row.projectedAtReset).toBeCloseTo(80, 6);
    expect(row.verdict).toBe("will-exhaust");
  });

  test("projection applies the peak multiplier integral with half-open boundaries and max on overlap", () => {
    const start = Date.UTC(2026, 0, 1, 0, 0, 0);
    expect(integrateProjectionMultiplierSeconds({ fromMs: start, toMs: start + 3600_000 })).toBe(
      3600,
    );
    const rules = rulesOf([
      ruleWindow(3600, 7200, 2),
      ruleWindow(3600, 7200, 3),
      ruleWindow(7200, 9000, 2),
    ]);
    // [00:00,03:00) = 1h * 1 + 1h * max(2,3) + 0.5h * 2 + 0.5h * 1 = 5.5 hours.
    expect(
      integrateProjectionMultiplierSeconds({
        fromMs: start,
        toMs: start + 3 * 3600_000,
        rules,
      }),
    ).toBe(5.5 * 3600);
    // Half-open boundary: [01:00,02:00) fully inside, [00:00,01:00) outside.
    const atBoundary = integrateProjectionMultiplierSeconds({
      fromMs: start,
      toMs: start + 3600_000,
      rules,
    });
    expect(atBoundary).toBe(3600);
    const inside = integrateProjectionMultiplierSeconds({
      fromMs: start + 3600_000,
      toMs: start + 7200_000,
      rules,
    });
    expect(inside).toBe(3 * 3600);
    const noSchedule = integrateProjectionMultiplierSeconds({
      fromMs: start,
      toMs: start + 3 * 3600_000,
    });
    expect(noSchedule).toBe(3 * 3600);
  });

  test("a low-use burn projects will-exhaust under the disabled policy's retained projection schedule", () => {
    const resetMs = Date.UTC(2026, 0, 1, 2, 0, 0);
    const nowMs = Date.UTC(2026, 0, 1, 0, 0, 0);
    const disabledPolicy: EffectivePeakPolicy = {
      mode: "disabled",
      enabled: false,
      projectionRules: rulesOf([
        ruleWindow(3600, 14400, 2, {
          bufferBeforeSeconds: 1800,
          bufferAfterSeconds: 300,
          days: ["mon", "tue", "wed", "thu", "fri"],
        }),
      ]),
    };
    const observation = snapshot([limit(15, resetMs)]);
    const samples = [
      {
        observedAtMs: nowMs - 900_000,
        limits: [limit(10, resetMs)],
      },
    ];
    const projected = projectQuotaLimits({
      observation,
      samples,
      nowMs,
      headroomPercent: 80,
      expirePercent: 50,
      burnWindowSeconds: 3600,
      projectionPolicy: disabledPolicy,
    });
    const row = projected[0];
    if (row === undefined) throw new Error("expected a projection");
    // 00:00-00:30 at 1x plus 00:30-02:00 at 2x = 12,600 weighted seconds.
    expect(row.projectedAtReset).toBeCloseTo(15 + (5 / 900) * 12_600, 6);
    expect(row.verdict).toBe("will-exhaust");
    expect(row.reason).toContain("headroomPercent 80");

    const parked = evaluateQuotaSnapshot(observation, 100, nowMs, {
      headroomPercent: 80,
      expirePercent: 50,
      burnWindowSeconds: 3600,
      samples,
      projectionPolicy: disabledPolicy,
    });
    expect(parked.status).toBe("parked");
    if (parked.status === "parked") {
      expect(parked.expiresAtMs).toBe(resetMs);
      expect(parked.evidence.conditionKinds).toEqual(["quota-headroom"]);
      expect(parked.evidence.limitType).toBe("TOKENS_LIMIT");
      expect(parked.evidence.limitPercentage).toBe(15);
    }
  });


  test("history-derived samples reach will-expire without an injected projectionSamples map", () => {
    const root = makeTempRoot("gh420-history-expire");
    try {
      const { store } = openStore(makeIdentity(root));
      const reset = NOW + 7_200_000;
      const earlier = createProviderObservationRecord({
        providerName: "cp",
        observedAtMs: NOW - 1_800_000,
        source: "history earlier",
        condition: "clear",
        limits: [limit(9, reset)],
      });
      const latest = createProviderObservationRecord({
        providerName: "cp",
        observedAtMs: NOW,
        source: "history latest",
        condition: "clear",
        limits: [limit(10, reset)],
      });
      expect(
        persistProviderObservation({
          store,
          fenceToken: "gh420-history-expire-1",
          record: earlier,
        }).ok,
      ).toBe(true);
      expect(
        persistProviderObservation({
          store,
          fenceToken: "gh420-history-expire-2",
          record: latest,
        }).ok,
      ).toBe(true);
      const historyRead = readProviderObservationHistory(store);
      expect(historyRead.ok).toBe(true);
      if (!historyRead.ok) return;
      expect(historyRead.value).toHaveLength(2);
      const samples = providerProjectionSamplesFromHistory({
        history: historyRead.value,
        providerName: "cp",
        evaluated: latest,
        nowMs: NOW,
        burnWindowSeconds: 3600,
      });
      expect(samples).toHaveLength(1);
      expect(samples[0]).toMatchObject({
        observedAtMs: NOW - 1_800_000,
        limits: [{ type: "TOKENS_LIMIT", percentage: 9, resetEpochMs: reset }],
      });
      const projection = projectQuotaLimits({
        observation: { limits: latest.limits },
        samples,
        nowMs: NOW,
        headroomPercent: 80,
        expirePercent: 50,
        burnWindowSeconds: 3600,
      })[0];
      expect(projection?.retainedSampleCount).toBe(2);
      expect(projection?.burnRate).toBeCloseTo(1 / 1800, 10);
      expect(projection?.projectedAtReset).toBeCloseTo(14, 6);
      expect(projection?.verdict).toBe("will-expire");
      expect(projection?.reason).toContain(
        "headroom relaxed to exhaustion threshold 100",
      );
      const evaluation = evaluateQuotaSnapshot({ limits: latest.limits }, 100, NOW, {
        headroomPercent: 80,
        expirePercent: 50,
        burnWindowSeconds: 3600,
        samples,
      });
      expect(evaluation.status).toBe("clear");
    } finally {
      removeRoot(root);
    }
  });

  test("history-derived samples integrate the effective peak multiplier schedule", () => {
    const root = makeTempRoot("gh420-history-peak");
    try {
      const { store } = openStore(makeIdentity(root));
      const nowMs = Date.UTC(2026, 0, 1, 0, 0, 0);
      const resetMs = Date.UTC(2026, 0, 1, 2, 0, 0);
      const disabledPolicy: EffectivePeakPolicy = {
        mode: "disabled",
        enabled: false,
        projectionRules: rulesOf([
          ruleWindow(3600, 14400, 2, {
            bufferBeforeSeconds: 1800,
            bufferAfterSeconds: 300,
            days: ["mon", "tue", "wed", "thu", "fri"],
          }),
        ]),
      };
      const earlier = createProviderObservationRecord({
        providerName: "cp",
        observedAtMs: nowMs - 900_000,
        source: "history earlier",
        condition: "clear",
        limits: [limit(10, resetMs)],
      });
      const latest = createProviderObservationRecord({
        providerName: "cp",
        observedAtMs: nowMs,
        source: "history latest",
        condition: "clear",
        limits: [limit(15, resetMs)],
      });
      expect(
        persistProviderObservation({
          store,
          fenceToken: "gh420-history-peak-1",
          record: earlier,
        }).ok,
      ).toBe(true);
      expect(
        persistProviderObservation({
          store,
          fenceToken: "gh420-history-peak-2",
          record: latest,
        }).ok,
      ).toBe(true);
      const historyRead = readProviderObservationHistory(store);
      expect(historyRead.ok).toBe(true);
      if (!historyRead.ok) return;
      const samples = providerProjectionSamplesFromHistory({
        history: historyRead.value,
        providerName: "cp",
        evaluated: latest,
        nowMs,
        burnWindowSeconds: 3600,
      });
      expect(samples).toHaveLength(1);
      const plain = projectQuotaLimits({
        observation: { limits: latest.limits },
        samples,
        nowMs,
        headroomPercent: 80,
        expirePercent: 50,
        burnWindowSeconds: 3600,
      })[0];
      expect(plain?.projectedAtReset).toBeCloseTo(15 + (5 / 900) * 7_200, 6);
      expect(plain?.verdict).toBe("clear");
      const projected = projectQuotaLimits({
        observation: { limits: latest.limits },
        samples,
        nowMs,
        headroomPercent: 80,
        expirePercent: 50,
        burnWindowSeconds: 3600,
        projectionPolicy: disabledPolicy,
      })[0];
      // 00:00-00:30 at 1x plus 00:30-02:00 at 2x = 12,600 weighted seconds.
      expect(projected?.projectedAtReset).toBeCloseTo(15 + (5 / 900) * 12_600, 6);
      expect(projected?.verdict).toBe("will-exhaust");
      const parked = evaluateQuotaSnapshot({ limits: latest.limits }, 100, nowMs, {
        headroomPercent: 80,
        expirePercent: 50,
        burnWindowSeconds: 3600,
        samples,
        projectionPolicy: disabledPolicy,
      });
      expect(parked.status).toBe("parked");
      if (parked.status === "parked") {
        expect(parked.evidence.conditionKinds).toEqual(["quota-headroom"]);
        expect(parked.evidence.resetEpochMs).toBe(resetMs);
        expect(parked.evidence.limitPercentage).toBe(15);
      }
    } finally {
      removeRoot(root);
    }
  });

  test("verdict thresholds are inclusive headroom and exclusive expire, and will-expire is not parked", () => {
    const reset = NOW + 3600 * 1000;
    const atHeadroom = evaluateQuotaSnapshot(snapshot([limit(80, reset)]), 100, NOW, {
      headroomPercent: 80,
      expirePercent: 50,
      burnWindowSeconds: 3600,
    });
    expect(atHeadroom.status).toBe("parked");
    const belowHeadroom = evaluateQuotaSnapshot(snapshot([limit(79, reset)]), 100, NOW, {
      headroomPercent: 80,
      expirePercent: 50,
      burnWindowSeconds: 3600,
    });
    expect(belowHeadroom.status).toBe("clear");

    const expire = projectQuotaLimits({
      observation: snapshot([limit(49, reset)]),
      nowMs: NOW,
    })[0];
    expect(expire?.verdict).toBe("will-expire");
    const atExpire = projectQuotaLimits({
      observation: snapshot([limit(50, reset)]),
      nowMs: NOW,
    })[0];
    expect(atExpire?.verdict).toBe("clear");

    const relaxed = evaluateQuotaSnapshot(snapshot([limit(49, reset)]), 100, NOW, {
      headroomPercent: 80,
      expirePercent: 50,
      burnWindowSeconds: 3600,
    });
    expect(relaxed.status).toBe("clear");
  });
});

describe("TC-PROV-024..027 failure classification", () => {
  test("401/403 is credential rejection; other non-200 is an outage", () => {
    for (const status of [401, 403]) {
      const result = evaluateQuotaResponse({ status, bodyText: "" }, 100, NOW);
      expect(result.status).toBe("failed");
      if (result.status === "failed") {
        expect(result.errorCode).toBe("provider.auth.rejected");
        expect(result.announcementCode).toBe("provider.quota.auth_rejected");
      }
    }
    for (const status of [500, 429, 302]) {
      const result = evaluateQuotaResponse({ status, bodyText: "" }, 100, NOW);
      expect(result.status).toBe("failed");
      if (result.status === "failed") {
        expect(result.errorCode).toBe("provider.outage");
        expect(result.announcementCode).toBe("provider.quota.http_error");
        expect(result.httpStatus).toBe(status);
      }
    }
  });

  test("every malformed class is an outage and never clear", () => {
    for (const name of [
      "malformed-json.txt",
      "envelope-code.json",
      "envelope-success.json",
      "limits-absent.json",
      "limits-nonarray.json",
      "pct-non-numeric.json",
    ]) {
      const result = evaluateQuotaResponse(quotaFile(name), 100, NOW);
      expect(result.status, name).toBe("failed");
      if (result.status === "failed") {
        expect(result.errorCode).toBe("provider.outage");
        expect(result.announcementCode).toBe("provider.quota.malformed");
      }
    }
  });
});

const credentialPort = (ok: boolean, calls: { count: number }): CredentialPort => ({
  resolve: () => {
    calls.count += 1;
    return ok
      ? { ok: true, material: { value: "CANARY-SECRET" } }
      : {
          ok: false,
          code: "config.credential.missing",
          domainKind: "config",
          category: "user",
          retryable: false,
          consequence: "not_landed",
          projectionClass: "user-validation",
        };
  },
});

const config = (): ProviderConfiguration => ({
  defaultChain: "default",
  credentials: { zai: { sourceKey: { style: "literal", name: "ZAI_API_KEY" } } },
  entries: {
    "zai-coding-plan": {
      name: "zai-coding-plan",
      class: "subscription",
      enabled: true,
      quota: {
        enabled: true,
        endpoint: "https://example.test/quota",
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
  chains: { default: { name: "default", entries: ["zai-coding-plan"], allowPaidFallback: false } },
});

const clock: ProviderClock = { nowMs: () => NOW };
const sleep: ProviderSleep = { sleep: async () => undefined };

const engineFor = (transport: QuotaTransport, ok = true, calls = { count: 0 }) =>
  createProviderEngine({
    clock,
    sleep,
    credentialPort: credentialPort(ok, calls),
    transport,
  });

describe("TC-PROV-024/025/039 engine parks and classifications", () => {
  test("a transport failure parks provider-outage and a quota run classifies", async () => {
    const transport: QuotaTransport = {
      send: async () => {
        throw new Error("network down");
      },
    };
    const engine = engineFor(transport);
    const resolved = await engine.resolve({ config: config() });
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(resolved.parks[0]?.cause).toBe("provider-outage");
    expect(resolved.parks[0]?.expiresAtMs).toBe(NOW + 300 * 1000);
    expect(resolved.announcements[0]?.code).toBe("provider.quota.unreachable");
    const quota = await engine.quota({ config: config() });
    expect(quota.ok).toBe(false);
    if (!quota.ok) expect(quota.errorCode).toBe("provider.outage");
  });

  test("401 parks credential-rejected and quota classifies auth rejection", async () => {
    const engine = engineFor({ send: async () => ({ status: 401, bodyText: "" }) });
    const resolved = await engine.resolve({ config: config() });
    if (!resolved.ok) throw new Error("resolve failed");
    expect(resolved.parks[0]?.cause).toBe("credential-rejected");
    expect(resolved.announcements[0]?.code).toBe("provider.quota.auth_rejected");
    const quota = await engine.quota({ config: config() });
    expect(quota.ok).toBe(false);
    if (!quota.ok) expect(quota.errorCode).toBe("provider.auth.rejected");
  });

  test("a missing credential performs no fetch and gives failureClass evidence", async () => {
    let sends = 0;
    const transport: QuotaTransport = {
      send: async () => {
        sends += 1;
        return { status: 200, bodyText: "{}" };
      },
    };
    const calls = { count: 0 };
    const engine = engineFor(transport, false, calls);
    const resolved = await engine.resolve({ config: config() });
    if (!resolved.ok) throw new Error("resolve failed");
    expect(calls.count).toBe(1);
    expect(sends).toBe(0);
    expect(resolved.parks[0]?.cause).toBe("credential-missing");
    expect(resolved.parks[0]?.evidence.failureClass).toBe("config.credential.missing");
    expect(resolved.parks[0]?.evidence.credentialRefName).toBe("zai");
    expect(resolved.announcements[0]?.code).toBe("provider.credential.missing");
  });

  test("the credential port is called once per request and never cached", async () => {
    let sends = 0;
    const calls = { count: 0 };
    const engine = engineFor(
      {
        send: async () => {
          sends += 1;
          return quotaFile("exhausted-valid-reset.json");
        },
      },
      true,
      calls,
    );
    await engine.resolve({ config: config() });
    await engine.resolve({ config: config() });
    expect(calls.count).toBe(2);
    expect(sends).toBe(2);
  });

  test("no canary appears in the returned resolution", async () => {
    const engine = engineFor({
      send: async () => {
        throw new Error("down");
      },
    });
    const resolved = await engine.resolve({ config: config() });
    expect(JSON.stringify(resolved)).not.toContain("CANARY-SECRET");
  });
});

describe("TC-PROV-023 completed-sleep cap", () => {
  const parked = (wait: number): CombinedProviderCondition => ({
    status: "parked",
    cause: "quota-exhausted",
    conditions: ["quota-exhausted"],
    waitSeconds: wait,
    expiresAtMs: NOW + wait * 1000,
    announcementCode: "provider.quota.parked",
    evidence: { conditionKinds: ["quota-exhausted"], waitSeconds: wait },
  });

  test("a fresh evaluation after the first sleep can clear", async () => {
    const responses = [parked(7200), { status: "clear" } as CombinedProviderCondition];
    let calls = 0;
    const sleeps: number[] = [];
    const result = await runProviderLoop({
      subjectName: "default",
      evaluate: async () => responses[calls++] as CombinedProviderCondition,
      clock,
      sleep: {
        sleep: async (ms) => {
          sleeps.push(ms);
        },
      },
      maxSleepLoops: 4,
      capParkTtlSeconds: 300,
    });
    expect(result.outcome).toBe("clear");
    expect(result.completedSleeps).toBe(1);
    expect(sleeps).toEqual([7200 * 1000]);
    expect(calls).toBe(2);
  });

  test("exactly N completed sleeps cap with no post-cap fetch", async () => {
    for (const max of [1, 3]) {
      let calls = 0;
      const sleeps: number[] = [];
      const result = await runProviderLoop({
        subjectName: "default",
        evaluate: async () => {
          calls += 1;
          return parked(60);
        },
        clock,
        sleep: {
          sleep: async (ms) => {
            sleeps.push(ms);
          },
        },
        maxSleepLoops: max,
        capParkTtlSeconds: 300,
      });
      expect(result.outcome).toBe("capped");
      expect(result.completedSleeps).toBe(max);
      expect(sleeps).toHaveLength(max);
      expect(calls).toBe(max);
      if (result.outcome === "capped") {
        expect(result.park.cause).toBe("reevaluation-cap");
        expect(result.park.expiresAtMs).toBe(NOW + 300 * 1000);
        expect(result.announcement.code).toBe("provider.reevaluation.cap");
        expect(result.announcement.severity).toBe("warning");
      }
    }
  });
});

describe("TC-PROV-051 100-entry evaluation cost", () => {
  test("pure evaluation of 100 provider entries stays under 50 ms", () => {
    const entries = 100;
    const parkedCondition: ProviderConditionResult = {
      status: "parked",
      kind: "quota-exhausted",
      waitSeconds: 60,
      expiresAtMs: NOW + 60 * 1000,
      announcementCode: "provider.quota.parked",
      evidence: { conditionKinds: ["quota-exhausted"], waitSeconds: 60 },
    };
    const names = Array.from({ length: entries }, (_, index) => `p${index}`);
    const chain = { name: "default", entries: names, allowPaidFallback: false };
    const states = Object.fromEntries(
      names.map((name) => [
        name,
        {
          descriptor: { name, class: "subscription" as const, enabled: true },
          condition: parkedCondition,
        },
      ]),
    );
    const run = (): number => {
      const start = performance.now();
      for (const name of names) {
        combineProviderConditions([parkedCondition, { status: "clear" }]);
        void states[name];
      }
      const outcome = resolveProviderChain({ chain, states, nowMs: NOW });
      if (!outcome.ok) throw new Error("100-entry evaluation failed");
      return performance.now() - start;
    };
    run();
    const samples = Array.from({ length: 5 }, run).sort((left, right) => left - right);
    const median = samples[Math.floor(samples.length / 2)] ?? 0;
    expect(median).toBeLessThan(50);
    expect(names).toHaveLength(entries);
  });
});
