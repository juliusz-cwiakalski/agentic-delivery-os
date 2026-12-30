/**
 * TC-PEAK-001 — the dispatch-owned watch and the daemon watch take the same
 * decision over the same profile and instant through the delivered decision
 * functions (GH-413 F-1, AC-F1-1, NFR-5, RSK-8).
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { observeDispatchPeak } from "../../packages/core/src/app/dispatch-peak-pause";
import type { QueueParkRecord } from "../../packages/core/src/contracts/index";
import { decidePeakStops, decidePeakWatch } from "../../packages/core/src/domain/daemon-peak-pause";
import { atUtcHour, SINGLE_WINDOW_RULES } from "../fixtures/provider/profile/gh413-rules";

const rulesFor = (profile: string) => (profile === "delivery" ? SINGLE_WINDOW_RULES : undefined);

const observe = async (nowMs: number) => {
  const parks: QueueParkRecord[] = [];
  const observed = await observeDispatchPeak({
    ref: "GH-413",
    sessionId: "session-1",
    providerProfile: "delivery",
    rulesFor,
    nowMs,
    nowIso: () => new Date(nowMs).toISOString(),
    killGraceMs: 20_000,
    parks: () => parks,
    newEpisodeId: () => "episode-parity",
    stop: async () => "preserved",
    appendPark: (record) => {
      parks.push(record);
      return true;
    },
  });
  return { observed, parks };
};

describe("TC-PEAK-001 dispatch and daemon decisions agree", () => {
  test("inside the window both decide the same stop, grace deadline, and effective end", async () => {
    const nowMs = atUtcHour(7);
    const daemon = decidePeakStops({
      lanes: [{ ref: "GH-413", sessionId: "session-1", providerProfile: "delivery" }],
      rulesFor,
      nowMs,
      parkedRefs: [],
      newEpisodeId: () => "episode-daemon",
    });
    expect(daemon).toHaveLength(1);
    const { observed, parks } = await observe(nowMs);
    expect(observed.outcome).toBe("parked");
    const park = parks[0];
    expect(park?.providerProfile).toBe(daemon[0]?.providerProfile);
    expect(park?.graceDeadline).toBe(daemon[0]?.graceDeadline);
    expect(park?.windowEnd).toBe(daemon[0]?.windowEnd);
    expect(park?.until).toBe(daemon[0]?.windowEnd);
  });

  test("outside the window both decide no stop", async () => {
    const nowMs = atUtcHour(11);
    const daemon = decidePeakStops({
      lanes: [{ ref: "GH-413", sessionId: "session-1", providerProfile: "delivery" }],
      rulesFor,
      nowMs,
      parkedRefs: [],
      newEpisodeId: () => "episode-daemon",
    });
    expect(daemon).toHaveLength(0);
    const { observed } = await observe(nowMs);
    expect(observed.outcome).toBe("none");
  });

  test("the dispatch watch composes the delivered decision layer and derives no window rule", () => {
    const source = readFileSync(
      join(process.cwd(), "packages/core/src/app/dispatch-peak-pause.ts"),
      "utf8",
    );
    expect(source).toContain("decidePeakStops");
    expect(source).toContain("decidePeakWatch");
    expect(source).toContain("runPeakWatch");
    expect(source).not.toContain("startSecondsOfDay");
    expect(source).not.toContain("3_600");
  });
});

describe("GH-421 dispatch and daemon agree on no-eligible quota-exhausted and balance-below-floor parks", () => {
  test("both watches decide the same condition cause, mapping, and until", async () => {
    const nowMs = atUtcHour(11, 30);
    const RESET = "2026-11-12T13:00:00.000Z";
    const seats = [
      {
        seat: "pm",
        provider: "coding-plan",
        model: "coding-plan/claude-opus",
        profile: "delivery",
      },
    ];
    const quotaLookup = ({ profile }: { readonly profile?: string }) =>
      profile === "delivery" ? ({ kind: "quota-exhausted", resetAt: RESET } as const) : undefined;
    const daemonQuota = decidePeakWatch({
      lanes: [{ ref: "GH-413", sessionId: "session-1", providerProfile: "delivery", seats }],
      rulesFor,
      nowMs,
      parkedRefs: [],
      newEpisodeId: () => "episode-daemon-quota",
      conditionsFor: quotaLookup,
      seatSubstitute: () => undefined,
    });
    expect(daemonQuota.stops).toHaveLength(1);
    expect(daemonQuota.stops[0]).toMatchObject({
      cause: "quota-exhausted",
      conditionType: "provider-window",
      until: RESET,
      windowEnd: RESET,
    });
    const quotaParks: QueueParkRecord[] = [];
    const observedQuota = await observeDispatchPeak({
      ref: "GH-413",
      sessionId: "session-1",
      providerProfile: "delivery",
      rulesFor,
      nowMs,
      nowIso: () => new Date(nowMs).toISOString(),
      killGraceMs: 20_000,
      parks: () => quotaParks,
      newEpisodeId: () => "episode-dispatch-quota",
      conditionsFor: quotaLookup,
      seats,
      seatSubstitute: () => undefined,
      stop: async () => "preserved",
      appendPark: (record) => {
        quotaParks.push(record);
        return true;
      },
    });
    expect(observedQuota.outcome).toBe("parked");
    expect(quotaParks[0]).toMatchObject({
      cause: daemonQuota.stops[0]?.cause,
      conditionType: daemonQuota.stops[0]?.conditionType,
      until: daemonQuota.stops[0]?.until,
      windowEnd: daemonQuota.stops[0]?.windowEnd,
    });

    const balanceLookup = ({ profile }: { readonly profile?: string }) =>
      profile === "delivery" ? ({ kind: "balance-below-floor" } as const) : undefined;
    const daemonBalance = decidePeakWatch({
      lanes: [{ ref: "GH-413", sessionId: "session-1", providerProfile: "delivery", seats }],
      rulesFor,
      nowMs,
      parkedRefs: [],
      newEpisodeId: () => "episode-daemon-balance",
      conditionsFor: balanceLookup,
      seatSubstitute: () => undefined,
    });
    expect(daemonBalance.stops).toHaveLength(1);
    expect(daemonBalance.stops[0]).toMatchObject({
      cause: "balance-below-floor",
      conditionType: "provider-quota",
    });
    expect(daemonBalance.stops[0]?.until).toBeUndefined();
    const balanceParks: QueueParkRecord[] = [];
    const observedBalance = await observeDispatchPeak({
      ref: "GH-413",
      sessionId: "session-1",
      providerProfile: "delivery",
      rulesFor,
      nowMs,
      nowIso: () => new Date(nowMs).toISOString(),
      killGraceMs: 20_000,
      parks: () => balanceParks,
      newEpisodeId: () => "episode-dispatch-balance",
      conditionsFor: balanceLookup,
      seats,
      seatSubstitute: () => undefined,
      stop: async () => "preserved",
      appendPark: (record) => {
        balanceParks.push(record);
        return true;
      },
    });
    expect(observedBalance.outcome).toBe("parked");
    expect(balanceParks[0]?.cause).toBe(daemonBalance.stops[0]?.cause);
    expect(balanceParks[0]?.conditionType).toBe(daemonBalance.stops[0]?.conditionType);
    expect(balanceParks[0]?.until).toBeUndefined();
  });
});

describe("GH-421 TC-PEAK-001 dispatch and daemon share the switch-or-park decision layer", () => {
  test("both watches choose the same seat switch when a later eligible profile exists and park only when none is", async () => {
    const nowMs = atUtcHour(7);
    const seats = [
      {
        seat: "pm",
        provider: "coding-plan",
        model: "coding-plan/claude-opus",
        profile: "delivery",
      },
    ];
    const substitute = () => ({
      seat: "pm",
      toProvider: "deepseek",
      toModel: "deepseek/deepseek-reasoner",
      toProfile: "backup",
      cause: "peak-window" as const,
    });
    const daemon = decidePeakWatch({
      lanes: [{ ref: "GH-413", sessionId: "session-1", providerProfile: "delivery", seats }],
      rulesFor,
      nowMs,
      parkedRefs: [],
      newEpisodeId: () => "episode-daemon",
      nowIso: () => new Date(nowMs).toISOString(),
      seatSubstitute: substitute,
      newSwitchId: ({ ref, seat }) => `switch-${ref}-${seat}`,
    });
    expect(daemon.stops).toEqual([]);
    expect(daemon.switches).toHaveLength(1);
    let graceSeen: number | undefined;
    const observed = await observeDispatchPeak({
      ref: "GH-413",
      sessionId: "session-1",
      providerProfile: "delivery",
      seats,
      seatSubstitute: substitute,
      newSwitchId: ({ ref, seat }) => `switch-${ref}-${seat}`,
      rulesFor,
      nowMs,
      nowIso: () => new Date(nowMs).toISOString(),
      killGraceMs: 20_000,
      parks: () => [],
      newEpisodeId: () => "episode-dispatch",
      stop: async ({ graceMs }) => {
        graceSeen = graceMs;
        return "preserved";
      },
      appendPark: () => true,
    });
    expect(observed.outcome).toBe("switched");
    if (observed.outcome !== "switched") return;
    expect(graceSeen).toBe(20_000);
    expect(observed.switches[0]).toMatchObject({
      seat: daemon.switches[0]?.seat,
      fromProvider: daemon.switches[0]?.fromProvider,
      toProvider: daemon.switches[0]?.toProvider,
      toModel: daemon.switches[0]?.toModel,
      toProfile: daemon.switches[0]?.toProfile,
      cause: daemon.switches[0]?.cause,
      graceDeadline: daemon.switches[0]?.graceDeadline,
      windowEnd: daemon.switches[0]?.windowEnd,
    });
    // With no substitute, both fall back to the park/stop decision.
    const parkedDaemon = decidePeakWatch({
      lanes: [{ ref: "GH-413", sessionId: "session-1", providerProfile: "delivery", seats }],
      rulesFor,
      nowMs,
      parkedRefs: [],
      newEpisodeId: () => "episode-daemon-park",
    });
    expect(parkedDaemon.switches).toEqual([]);
    expect(parkedDaemon.stops).toHaveLength(1);
  });
});
