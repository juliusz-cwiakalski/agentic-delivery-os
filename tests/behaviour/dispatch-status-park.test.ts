/**
 * TC-PEAK-011 — `dispatch status` reports the additive park fact and the three
 * parked-lane probe arms over the delivered `stale`/`delivering` derivation
 * (GH-413 F-6, AC-F6-1, AC-F6-5, DM-3, DEC-9, NFR-9).
 */
import { describe, expect, test } from "bun:test";
import { createDispatchOperatorRuntime } from "../../packages/cli/src/edge";
import { renderDispatchStatusText } from "../../packages/cli/src/output/dispatch-text";
import { readOperatorStatus } from "../../packages/core/src/app/dispatch-lane-view";
import type { StateRecord, StateStorePort } from "../../packages/core/src/contracts/index";

const REPOSITORY = "github.com/owner/repo";
const NOW = "2026-11-19T00:00:00.000Z";
const UNTIL = "2026-11-19T02:00:00.000Z";

const laneRecord = (overrides: Record<string, unknown> = {}): StateRecord => ({
  schemaVersion: "delivery.state.v1",
  kind: "dispatch.lane",
  key: "dispatch.lanes:GH-413",
  sequence: 1,
  checksum: "fixture",
  payload: {
    schema: "delivery.dispatch.lane.v1",
    ref: "GH-413",
    repository: REPOSITORY,
    attemptId: "attempt-1",
    sessionId: "ses-1",
    harnessKind: "opencode",
    owner: { processId: 4242, startedAt: NOW },
    iterationOrdinal: 1,
    restartsConsumed: 0,
    state: "active",
    recordedAt: NOW,
    ...overrides,
  } as never,
});

const parkRecord = (overrides: Record<string, unknown> = {}): StateRecord => ({
  schemaVersion: "delivery.state.v1",
  kind: "queue.park",
  key: "queue.parks:GH-413",
  sequence: 2,
  checksum: "fixture",
  payload: {
    schema: "delivery.queue.park.v1",
    ref: "GH-413",
    repository: REPOSITORY,
    cause: "peak-window",
    conditionType: "provider-window",
    condition: { type: "provider-window", expiresAt: UNTIL },
    recheckMs: 60_000,
    evaluatedAt: NOW,
    recoveryState: "parked",
    providerProfile: "delivery",
    until: UNTIL,
    graceDeadline: NOW,
    windowEnd: UNTIL,
    stoppedAt: NOW,
    preservation: "preserved",
    episodeId: "episode-1",
    recordedAt: NOW,
    ...overrides,
  } as never,
});

const storeOf = (records: readonly StateRecord[]) => {
  let reads = 0;
  const store = {
    readRecords: () => {
      reads += 1;
      return {
        ok: true as const,
        value: {
          records,
          evidence: {
            storePath: "state/ledger.jsonl",
            verification: ["framing", "terminal", "sequence", "checksum"],
            verifiedEmpty: records.length === 0,
            recordCount: records.length,
          },
        },
      };
    },
  } as unknown as StateStorePort;
  return { store, reads: () => reads };
};

const statusOf = async (probe: "live" | "unknown" | "dead", park = true) => {
  const fixture = storeOf(park ? [laneRecord(), parkRecord()] : [laneRecord()]);
  const result = await readOperatorStatus({
    store: fixture.store,
    repository: REPOSITORY,
    ref: "GH-413",
    probe: () => probe,
  });
  if (!result.ok) throw new Error(result.code);
  return { data: result.data, reads: fixture.reads() };
};

describe("TC-PEAK-011 the status park fact and the three probe arms", () => {
  test("the park fact carries the cause, end, stop instant, preservation, and refusal", async () => {
    const fixture = storeOf([laneRecord(), parkRecord()]);
    const result = await readOperatorStatus({
      store: fixture.store,
      repository: REPOSITORY,
      ref: "GH-413",
      probe: () => "live",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.park).toEqual({
      cause: "peak-window",
      until: UNTIL,
      stoppedAt: NOW,
      preservation: "preserved",
    });
    // One bounded lane read, one bounded park read, and one lane-push read.
    expect(fixture.reads()).toBe(3);
  });

  test("live and unknown report stale false with delivering true and the park fact present", async () => {
    for (const probe of ["live", "unknown"] as const) {
      const { data } = await statusOf(probe);
      expect(data.stale, probe).toBe(false);
      expect(data.delivering, probe).toBe(true);
      expect(data.park?.until, probe).toBe(UNTIL);
    }
  });

  test("dead reports stale true and delivering false with the recorded end visible", async () => {
    const { data } = await statusOf("dead");
    expect(data.stale).toBe(true);
    expect(data.delivering).toBe(false);
    expect(data.park?.until).toBe(UNTIL);
  });

  test("the park fact is absent, never null, when no park stands", async () => {
    const { data } = await statusOf("live", false);
    expect(Object.hasOwn(data, "park")).toBe(false);
  });
});

const OBSERVED_AT_MS = Date.parse("2026-11-18T23:58:00.000Z");
const NOW_MS = Date.parse(NOW);
const RESET_MS = Date.parse("2026-11-19T06:00:00.000Z");

const observationRecord = (overrides: Record<string, unknown> = {}, sequence = 3): StateRecord => ({
  schemaVersion: "delivery.state.v1",
  kind: "provider.observation",
  key: "provider.observations:zai-coding-plan",
  sequence,
  checksum: "fixture",
  payload: {
    schemaVersion: "delivery.provider.observation.v1",
    providerName: "zai-coding-plan",
    observedAtMs: OBSERVED_AT_MS,
    source: "watch-normalized",
    condition: "clear",
    limits: [
      { type: "TOKENS_LIMIT", percentage: 84, resetEpochMs: RESET_MS },
      { type: "TIME_LIMIT", percentage: 12 },
    ],
    ...overrides,
  } as never,
});

const providerRuntime = (records: readonly StateRecord[], nowMs = NOW_MS) => {
  const fixture = storeOf(records);
  const operator = createDispatchOperatorRuntime({
    store: fixture.store,
    resolveRepository: () => REPOSITORY,
    probe: () => "live",
    nowMs: () => nowMs,
  });
  return { operator, reads: fixture.reads };
};

const openSeatSwitch = {
  switchId: "switch-GH-413-pm-1",
  seat: "pm",
  fromProvider: "coding-plan",
  fromModel: "coding-plan/claude-opus",
  fromProfile: "delivery",
  toProvider: "deepseek",
  toModel: "deepseek/deepseek-reasoner",
  toProfile: "backup",
  cause: "peak-window" as const,
  switchedAt: NOW,
};

const balanceParkRecord = (): StateRecord => ({
  schemaVersion: "delivery.state.v1",
  kind: "queue.park",
  key: "queue.parks:GH-413",
  sequence: 2,
  checksum: "fixture",
  payload: {
    schema: "delivery.queue.park.v1",
    ref: "GH-413",
    repository: REPOSITORY,
    cause: "balance-below-floor",
    conditionType: "provider-quota",
    condition: { type: "provider-quota" },
    recheckMs: 300_000,
    evaluatedAt: NOW,
    recoveryState: "parked",
    providerProfile: "delivery",
    preservation: "preserved",
    recordedAt: NOW,
  } as never,
});

describe("GH-421 TC-08 switched seats and extended park causes on dispatch status", () => {
  test("an open seat switch renders switched true with the effective seats and bound fallback", async () => {
    const fixture = storeOf([
      laneRecord({
        providerProfile: "delivery",
        seats: {
          entries: [
            {
              agent: "pm",
              seat: "pm",
              model: "coding-plan/claude-opus",
              variable: "AGENT_PM_MODEL",
            },
          ],
        },
        seatSwitches: [openSeatSwitch],
      }),
    ]);
    const result = await readOperatorStatus({
      store: fixture.store,
      repository: REPOSITORY,
      ref: "GH-413",
      probe: () => "live",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.switched).toEqual({
      switched: true,
      seats: [
        {
          seat: "pm",
          provider: "deepseek",
          model: "deepseek/deepseek-reasoner",
          profile: "backup",
          substituted: true,
          boundProvider: "coding-plan",
          boundModel: "coding-plan/claude-opus",
        },
      ],
    });
    const human = renderDispatchStatusText(result.data);
    expect(human).toContain("switched=true");
    expect(human).toContain(
      "switchedSeat seat=pm provider=deepseek model=deepseek/deepseek-reasoner profile=backup substituted=true boundProvider=coding-plan boundModel=coding-plan/claude-opus",
    );
  });

  test("a closed switch or no switch omits the switched fact and renders byte-identically", async () => {
    const baseResult = await readOperatorStatus({
      store: storeOf([laneRecord()]).store,
      repository: REPOSITORY,
      ref: "GH-413",
      probe: () => "live",
    });
    const closedResult = await readOperatorStatus({
      store: storeOf([
        laneRecord({ seatSwitches: [{ ...openSeatSwitch, endedAt: NOW }] }),
      ]).store,
      repository: REPOSITORY,
      ref: "GH-413",
      probe: () => "live",
    });
    expect(baseResult.ok).toBe(true);
    expect(closedResult.ok).toBe(true);
    if (!baseResult.ok || !closedResult.ok) return;
    expect(Object.hasOwn(baseResult.data, "switched")).toBe(false);
    expect(Object.hasOwn(closedResult.data, "switched")).toBe(false);
    expect(renderDispatchStatusText(closedResult.data)).toBe(
      renderDispatchStatusText(baseResult.data),
    );
    expect(renderDispatchStatusText(closedResult.data)).not.toContain("switched=");
  });

  test("quota-exhausted reports its reset until and balance-below-floor reports no-expiry", async () => {
    const quota = await readOperatorStatus({
      store: storeOf([laneRecord(), parkRecord({ cause: "quota-exhausted" })]).store,
      repository: REPOSITORY,
      ref: "GH-413",
      probe: () => "live",
    });
    expect(quota.ok).toBe(true);
    if (!quota.ok) return;
    expect(quota.data.park?.cause).toBe("quota-exhausted");
    expect(quota.data.park?.until).toBe(UNTIL);
    const quotaHuman = renderDispatchStatusText(quota.data);
    expect(quotaHuman).toContain("park=quota-exhausted");
    expect(quotaHuman).toContain(`parkUntil=${UNTIL}`);

    const balance = await readOperatorStatus({
      store: storeOf([laneRecord(), balanceParkRecord()]).store,
      repository: REPOSITORY,
      ref: "GH-413",
      probe: () => "live",
    });
    expect(balance.ok).toBe(true);
    if (!balance.ok) return;
    expect(balance.data.park).toEqual({
      cause: "balance-below-floor",
      preservation: "preserved",
    });
    expect(Object.hasOwn(balance.data.park ?? {}, "until")).toBe(false);
    const balanceHuman = renderDispatchStatusText(balance.data);
    expect(balanceHuman).toContain("park=balance-below-floor");
    expect(balanceHuman).toContain("parkUntil=none");
  });
});

describe("GH-420 dispatch status provider profile and observation evidence", () => {
  test("lane providerProfile plus latest observation yields the additive summary in JSON and human output", async () => {
    const { operator } = providerRuntime([
      laneRecord({ providerProfile: "delivery" }),
      parkRecord(),
      observationRecord(),
    ]);
    const result = await operator.status.read({ ref: "GH-413" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.providerProfile).toBe("delivery");
    expect(result.data.providerObservation).toEqual({
      providerName: "zai-coding-plan",
      observedAtMs: OBSERVED_AT_MS,
      observedAt: "2026-11-18T23:58:00.000Z",
      ageSeconds: 120,
      maxAgeSeconds: 900,
      condition: "clear",
      source: "watch-normalized",
      limits: [
        { type: "TOKENS_LIMIT", percentage: 84, resetEpochMs: RESET_MS },
        { type: "TIME_LIMIT", percentage: 12 },
      ],
    });
    // Existing park facts stay intact beside the additive evidence.
    expect(result.data.park?.until).toBe(UNTIL);
    const human = renderDispatchStatusText(result.data);
    expect(human).toContain("providerProfile=delivery");
    expect(human).toContain("providerObservation=zai-coding-plan");
    expect(human).toContain("providerObservedAt=2026-11-18T23:58:00.000Z");
    expect(human).toContain("providerAgeSeconds=120");
    expect(human).toContain("providerMaxAgeSeconds=900");
    expect(human).toContain("providerCondition=clear");
    expect(human).toContain(
      "providerLimit type=TOKENS_LIMIT percentage=84 reset=2026-11-19T06:00:00.000Z",
    );
    expect(human).toContain("providerLimit type=TIME_LIMIT percentage=12 reset=none");
    expect(human).toContain(`parkUntil=${UNTIL}`);
  });

  test("age is computed from the injected nowMs and the latest ledger record wins", async () => {
    const newerObservedAtMs = Date.parse("2026-11-18T23:57:00.000Z");
    const { operator } = providerRuntime(
      [
        laneRecord({ providerProfile: "delivery" }),
        observationRecord({ observedAtMs: OBSERVED_AT_MS }, 3),
        observationRecord(
          {
            observedAtMs: newerObservedAtMs,
            condition: "quota-headroom",
            limits: [{ type: "TOKENS_LIMIT", percentage: 91, resetEpochMs: RESET_MS }],
          },
          4,
        ),
      ],
      NOW_MS + 180_000,
    );
    const result = await operator.status.read({ ref: "GH-413" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.providerObservation?.observedAtMs).toBe(newerObservedAtMs);
    expect(result.data.providerObservation?.ageSeconds).toBe(360);
    expect(result.data.providerObservation?.condition).toBe("quota-headroom");
    expect(result.data.providerObservation?.limits).toEqual([
      { type: "TOKENS_LIMIT", percentage: 91, resetEpochMs: RESET_MS },
    ]);
  });

  test("a pre-change lane omits providerProfile and providerObservation and keeps existing bytes", async () => {
    const { operator } = providerRuntime([laneRecord(), observationRecord()]);
    const result = await operator.status.read({ ref: "GH-413" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(Object.hasOwn(result.data, "providerProfile")).toBe(false);
    expect(Object.hasOwn(result.data, "providerObservation")).toBe(false);
    const human = renderDispatchStatusText(result.data);
    expect(human).not.toContain("providerProfile=");
    expect(human).not.toContain("providerObservation=");
    // The pre-change renderer output is the delivered key/value set.
    expect(human).toContain("query=status");
    expect(human).toContain("marker=active");
    expect(human).toContain("probe=live");
  });

  test("a lane with providerProfile and no observation keeps the profile and omits the summary", async () => {
    const { operator } = providerRuntime([laneRecord({ providerProfile: "delivery" })]);
    const result = await operator.status.read({ ref: "GH-413" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.providerProfile).toBe("delivery");
    expect(Object.hasOwn(result.data, "providerObservation")).toBe(false);
  });
});
